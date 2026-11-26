require('dotenv').config();
process.env.TZ = process.env.TZ || 'America/Phoenix';
const express = require('express');
const cors = require('cors');
const db = require('./database');
const cron = require('node-cron');
const { startScheduler, startStockScheduler, startSepaScheduler, startAgentHealthCheckScheduler, performCrawl, schedulePage, unschedulePage } = require('./scheduler');

const app = express();
app.use(cors());
app.use(express.json());

// ---- 登入認證（server/auth.js）：fail closed ----
// 未設 WEBTRACKER_PASSWORD_HASH／WEBTRACKER_AUTH_SECRET 就拒絕啟動，
// 避免對外 VM 在無保護狀態下跑起來；本機開發可用 WEBTRACKER_AUTH_DISABLED=true 跳過。
const { authConfigFromEnv, createAuthHandlers, requireAuth } = require('./auth');
const authConfig = authConfigFromEnv();
// enabled:false 有兩種意思：設定錯誤（拒絕啟動）與明確停用（正常啟動、
// 不強制登入）。只在真正缺設定時才擋；停用是明確的選擇，不是錯誤。
if (!authConfig.enabled && !authConfig.disabled) {
  console.error(`[AUTH] 拒絕啟動：${authConfig.reason}。請在 .env 設定 WEBTRACKER_PASSWORD_HASH 與 WEBTRACKER_AUTH_SECRET（用 node scripts/gen-password-hash.js --generate 產生），或本機開發時設 WEBTRACKER_AUTH_DISABLED=true。`);
  process.exit(1);
}
if (authConfig.disabled) {
  console.warn('[AUTH] 警告：認證已停用（WEBTRACKER_AUTH_DISABLED=true）——任何人都能直接存取本服務，不需登入！本機開發專用，絕對不要在對外的 VM 上開。');
}
const authHandlers = createAuthHandlers({ passwordHash: authConfig.passwordHash, secret: authConfig.secret, lockoutEnabled: authConfig.lockoutEnabled, disabled: authConfig.disabled });

// 公開的 auth 端點（登入／登出／登入狀態）
app.post('/api/auth/login', authHandlers.login);
app.post('/api/auth/logout', authHandlers.logout);
app.get('/api/auth/status', authHandlers.status);
// 其餘 /api 一律要登入，未登入回 401；認證停用時不裝此 middleware
if (!authConfig.disabled) app.use('/api', requireAuth(authConfig.secret));

// Start background task
startScheduler();
startStockScheduler();
startSepaScheduler();
startAgentHealthCheckScheduler();

// API: Get all pages
app.get('/api/pages', async (req, res) => {
  try {
    const { rows } = await db.query(`SELECT * FROM pages ORDER BY id ASC`);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// API: Add a new page to track
app.post('/api/pages', async (req, res) => {
  try {
    let { name, url, prompt, cron_expression, category } = req.body;
    if (!url) return res.status(400).json({ error: "URL is required" });

    if (!category || category.trim() === '') {
      category = 'Uncategorized';
    }
    if (!name) name = '';

    if (cron_expression && cron_expression.trim() !== '') {
      if (!cron.validate(cron_expression)) {
        return res.status(400).json({ error: "Invalid Cron Expression provided" });
      }
    } else {
      cron_expression = null; // empty string becomes null
    }

    const { rows } = await db.query(
      `INSERT INTO pages (name, url, prompt, cron_expression, category) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [name, url, prompt || "", cron_expression, category]
    );

    const newId = rows[0].id;
    if (cron_expression) {
      schedulePage(newId, url, prompt, cron_expression);
    }
    res.json({ id: newId, name, url, prompt, cron_expression, category });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// API: Delete a page
app.delete('/api/pages/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { rowCount } = await db.query(`DELETE FROM pages WHERE id = $1`, [id]);
    unschedulePage(id);
    res.json({ success: true, changes: rowCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// API: Update an existing page
app.put('/api/pages/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    let { name, url, prompt, cron_expression, category } = req.body;

    if (!url) return res.status(400).json({ error: "URL is required" });
    if (!category || category.trim() === '') category = 'Uncategorized';
    if (!name) name = '';

    if (cron_expression && cron_expression.trim() !== '') {
      if (!cron.validate(cron_expression)) {
        return res.status(400).json({ error: "Invalid Cron Expression provided" });
      }
    } else {
      cron_expression = null; // empty string becomes null
    }

    const { rowCount } = await db.query(
      `UPDATE pages SET name = $1, url = $2, prompt = $3, cron_expression = $4, category = $5 WHERE id = $6`,
      [name, url, prompt || "", cron_expression, category, id]
    );

    if (rowCount === 0) return res.status(404).json({ error: "Page not found" });

    // Reschedule
    unschedulePage(id);
    if (cron_expression) {
      schedulePage(id, url, prompt, cron_expression);
    }
    res.json({ id, name, url, prompt, cron_expression, category });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// API: Manually trigger a crawl for a page
app.post('/api/pages/:id/crawl', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { rows } = await db.query(`SELECT * FROM pages WHERE id = $1`, [id]);
    if (rows.length === 0) return res.status(404).json({ error: "Page not found" });

    const row = rows[0];
    // Non-blocking kick off
    performCrawl(row.id, row.url, row.prompt);
    res.json({ success: true, message: "Crawl triggered manually." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// API: Get results history
app.get('/api/results', async (req, res) => {
  try {
    const { rows } = await db.query(`
      SELECT r.id, r.html_length, r.llm_response, r.crawled_at, p.url, p.name, p.prompt 
      FROM results r 
      JOIN pages p ON r.page_id = p.id 
      ORDER BY r.crawled_at DESC 
      LIMIT 100
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// --- Financial Management API Endpoints ---

// 1. Get all financial accounts
app.get('/api/financials/accounts', async (req, res) => {
  try {
    const { rows } = await db.query('SELECT * FROM fin_accounts ORDER BY type ASC, subtype ASC, id ASC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Add a new account
app.post('/api/financials/accounts', async (req, res) => {
  try {
    const { name, institution, type, subtype, balance, currency, monthly_payment, interest_rate, ticker, shares, cost_price, stop_loss, target_price, tier } = req.body;
    if (!name || !type || !subtype) {
      return res.status(400).json({ error: "Name, type, and subtype are required." });
    }
    const { rows } = await db.query(
      `INSERT INTO fin_accounts (name, institution, type, subtype, balance, currency, monthly_payment, interest_rate, ticker, shares, cost_price, stop_loss, target_price, tier)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
      [name, institution || '', type, subtype, balance || 0, currency || 'TWD', monthly_payment || 0, interest_rate || 0, ticker || '', shares || 0, cost_price || 0, stop_loss || 0, target_price || 0, tier || '']
    );
    
    // Record initial history
    await db.query(
      `INSERT INTO fin_account_history (account_id, balance) VALUES ($1, $2)`,
      [rows[0].id, balance || 0]
    );

    res.json({ id: rows[0].id, name, institution, type, subtype, balance, currency, monthly_payment, interest_rate });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Update an existing account
app.put('/api/financials/accounts/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { name, institution, type, subtype, balance, currency, monthly_payment, interest_rate, ticker, shares, cost_price, stop_loss, target_price, tier } = req.body;
    const { rowCount } = await db.query(
      `UPDATE fin_accounts 
       SET name = $1, institution = $2, type = $3, subtype = $4, balance = $5, currency = $6, monthly_payment = $7, interest_rate = $8, ticker = $9, shares = $10, cost_price = $11, stop_loss = $12, target_price = $13, tier = $14
       WHERE id = $15`,
      [name, institution, type, subtype, balance, currency, monthly_payment, interest_rate, ticker || '', shares || 0, cost_price || 0, stop_loss || 0, target_price || 0, tier || '', id]
    );
    if (rowCount === 0) return res.status(404).json({ error: "Account not found" });

    // Record history on update (去重：餘額沒變不寫)
    await db.recordHistoryIfChanged(id, balance || 0);

    res.json({ id, name, institution, type, subtype, balance, currency, monthly_payment, interest_rate });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Batch update account balances (Weekly Maintenance)
app.put('/api/financials/accounts/batch/balances', async (req, res) => {
  try {
    const { balances } = req.body; // Expects an array: [{ id: 1, balance: 120000 }, ...]
    if (!Array.isArray(balances)) {
      return res.status(400).json({ error: "balances must be an array" });
    }
    for (const item of balances) {
      await db.query('UPDATE fin_accounts SET balance = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [item.balance, item.id]);
      
      // Record history on batch update (去重：餘額沒變不寫)
      await db.recordHistoryIfChanged(item.id, item.balance || 0);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.55. Add shares to a stock account (加碼買進): recalculates weighted average cost
app.post('/api/financials/accounts/:id/add-shares', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const addShares = Number(req.body.shares);
    const buyPrice = Number(req.body.price);
    if (!Number.isFinite(addShares) || addShares <= 0) {
      return res.status(400).json({ error: 'shares must be a positive number' });
    }
    if (!Number.isFinite(buyPrice) || buyPrice < 0) {
      return res.status(400).json({ error: 'price must be a non-negative number' });
    }
    const { rows } = await db.query('SELECT shares, cost_price FROM fin_accounts WHERE id = $1', [id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found' });
    const oldShares = Number(rows[0].shares || 0);
    const oldCost = Number(rows[0].cost_price || 0);
    const newShares = oldShares + addShares;
    const newCost = Math.round(((oldCost * oldShares + buyPrice * addShares) / newShares) * 100) / 100;
    await db.query(
      'UPDATE fin_accounts SET shares = $1, cost_price = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3',
      [newShares, newCost, id]
    );
    res.json({ id, shares: newShares, cost_price: newCost });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.56. Sell shares from a stock account (賣出): reduces shares, records realized P&L
app.post('/api/financials/accounts/:id/sell-shares', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const sellShares = Number(req.body.shares);
    const sellPrice = Number(req.body.price);
    if (!Number.isFinite(sellShares) || sellShares <= 0) {
      return res.status(400).json({ error: 'shares must be a positive number' });
    }
    if (!Number.isFinite(sellPrice) || sellPrice < 0) {
      return res.status(400).json({ error: 'price must be a non-negative number' });
    }
    const { rows } = await db.query('SELECT shares, cost_price FROM fin_accounts WHERE id = $1', [id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found' });
    const oldShares = Number(rows[0].shares || 0);
    const costBasis = Number(rows[0].cost_price || 0);
    if (sellShares > oldShares) {
      return res.status(400).json({ error: `cannot sell ${sellShares} shares, only ${oldShares} held` });
    }
    const newShares = Math.round((oldShares - sellShares) * 10000) / 10000;
    const realized = Math.round((sellPrice - costBasis) * sellShares * 100) / 100;
    await db.query(
      'UPDATE fin_accounts SET shares = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [newShares, id]
    );
    await db.query(
      `INSERT INTO fin_realized_pnl (account_id, shares_sold, sell_price, cost_basis, realized_pnl)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, sellShares, sellPrice, costBasis, realized]
    );
    res.json({ id, shares: newShares, realized_pnl: realized });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.57. Realized P&L history for a stock account
app.get('/api/financials/accounts/:id/realized', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { rows } = await db.query(
      `SELECT id, shares_sold, sell_price, cost_basis, realized_pnl, sold_at
       FROM fin_realized_pnl WHERE account_id = $1 ORDER BY sold_at DESC, id DESC`,
      [id]
    );
    const total = rows.reduce((sum, r) => sum + Number(r.realized_pnl || 0), 0);
    res.json({
      total_realized: Math.round(total * 100) / 100,
      count: rows.length,
      trades: rows.map(r => ({
        id: r.id,
        shares: Number(r.shares_sold),
        sell_price: Number(r.sell_price),
        cost_basis: Number(r.cost_basis),
        realized_pnl: Number(r.realized_pnl),
        sold_at: r.sold_at
      }))
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.58. Price alerts for a stock account (股價提醒，含 agent 診斷）
app.get('/api/financials/accounts/:id/alerts', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { rows } = await db.query(
      `SELECT id, alert_type, threshold, price_at_trigger, triggered_at, acknowledged, diagnosis, diagnosis_status
       FROM fin_price_alerts WHERE account_id = $1 ORDER BY triggered_at DESC, id DESC LIMIT 20`,
      [id]
    );
    const unacked = rows.filter(r => !r.acknowledged).length;
    res.json({
      unacknowledged: unacked,
      alerts: rows.map(r => ({
        id: r.id,
        alert_type: r.alert_type,
        threshold: Number(r.threshold),
        price_at_trigger: Number(r.price_at_trigger),
        triggered_at: r.triggered_at,
        acknowledged: !!r.acknowledged,
        diagnosis: r.diagnosis || null,
        diagnosis_status: r.diagnosis_status || 'pending'
      }))
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.59. Acknowledge a price alert
app.post('/api/financials/alerts/:id/acknowledge', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { rowCount } = await db.query(
      'UPDATE fin_price_alerts SET acknowledged = TRUE WHERE id = $1',
      [id]
    );
    if (rowCount === 0) return res.status(404).json({ error: 'Alert not found' });
    res.json({ id, acknowledged: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.60. Manually trigger SEPA daily check
app.post('/api/financials/sepa/check', async (req, res) => {
  try {
    const { runSepaCheck } = require('./sepa');
    const checked = await runSepaCheck();
    res.json({ success: true, checked });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.61. Latest SEPA check for a stock account
app.get('/api/financials/accounts/:id/sepa', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { rows } = await db.query(
      `SELECT check_date, close, ma50, ma150, ma200, wma10, high_52w, low_52w, rs_proxy, template
       FROM fin_sepa_checks WHERE account_id = $1 ORDER BY check_date DESC LIMIT 1`,
      [id]
    );
    if (rows.length === 0) return res.json({ checked: false });
    const r = rows[0];
    const template = typeof r.template === 'string' ? JSON.parse(r.template) : r.template;
    const score = ['t1','t2','t3','t4','t5','t6','t7','t8'].filter(k => template[k] === true).length;
    const dec = await db.query(
      `SELECT verdict_key, decision, check_date, decided_at FROM fin_sepa_decisions WHERE account_id = $1 ORDER BY decided_at DESC LIMIT 1`,
      [id]
    );
    const decision = dec.rows.length > 0 ? {
      verdict_key: dec.rows[0].verdict_key,
      decision: dec.rows[0].decision,
      check_date: dec.rows[0].check_date,
      decided_at: dec.rows[0].decided_at
    } : null;
    res.json({
      checked: true,
      check_date: r.check_date,
      close: Number(r.close), ma50: Number(r.ma50), ma150: Number(r.ma150),
      ma200: Number(r.ma200), wma10: Number(r.wma10),
      high_52w: Number(r.high_52w), low_52w: Number(r.low_52w),
      rs_proxy: r.rs_proxy == null ? null : Number(r.rs_proxy),
      template, score, decision
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.62. Record / clear my decision for a SEPA verdict
app.post('/api/financials/accounts/:id/sepa-decision', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { verdict_key, decision, check_date } = req.body;
    if (!verdict_key || !['hold', 'done', 'later'].includes(decision) || !check_date) {
      return res.status(400).json({ error: 'verdict_key, decision (hold/done/later), check_date are required' });
    }
    await db.query(
      `INSERT INTO fin_sepa_decisions (account_id, verdict_key, decision, check_date)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (account_id, verdict_key) DO UPDATE SET decision = EXCLUDED.decision, check_date = EXCLUDED.check_date, decided_at = CURRENT_TIMESTAMP`,
      [id, verdict_key, decision, check_date]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/financials/accounts/:id/sepa-decision', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    await db.query(`DELETE FROM fin_sepa_decisions WHERE account_id = $1`, [id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.63. 法人分析：已投資的上市台股＋各帳戶資料覆蓋範圍
app.get('/api/financials/flow/accounts', async (req, res) => {
  try {
    const { getTwAccounts, getFlowCoverage, backfillState } = require('./institutional');
    const accounts = await getTwAccounts(db);
    const coverage = await getFlowCoverage(db);
    res.json({
      accounts: accounts.map((a) => ({
        id: a.id, name: a.name, ticker: a.ticker, shares: Number(a.shares),
        coverage: coverage[a.id] || null,
      })),
      backfill: backfillState,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.64. 法人分析：某帳戶的三大法人買賣超明細（金額 = 股數 × 收盤價，單位：億元）
// 無資料時自動在背景補抓前 6 個月，前端輪詢 backfill 狀態即可
app.get('/api/financials/accounts/:id/flow', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { backfillFlow, backfillState } = require('./institutional');
    const { rows } = await db.query(
      `SELECT trade_date, close, foreign_net_shares, trust_net_shares, dealer_net_shares, total_net_shares
       FROM fin_institutional_flow WHERE account_id = $1 ORDER BY trade_date ASC`,
      [id]
    );
    let backfillStarted = false;
    if (rows.length === 0 && !backfillState.running) {
      await backfillFlow(db);
      backfillStarted = true;
    }
    const fmtDate = (d) => {
      const t = new Date(d);
      return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    };
    const data = rows.map((r) => {
      const close = r.close == null ? null : Number(r.close);
      const amt = (s) => (s == null || close == null) ? null : (Number(s) * close) / 1e8;
      const sh = (s) => (s == null ? null : Number(s));
      return {
        trade_date: fmtDate(r.trade_date),
        close,
        foreign_shares: sh(r.foreign_net_shares),
        trust_shares: sh(r.trust_net_shares),
        dealer_shares: sh(r.dealer_net_shares),
        total_shares: sh(r.total_net_shares),
        foreign_amt: amt(r.foreign_net_shares),
        trust_amt: amt(r.trust_net_shares),
        dealer_amt: amt(r.dealer_net_shares),
        total_amt: amt(r.total_net_shares),
      };
    });
    res.json({ rows: data, backfill: backfillState, backfillStarted });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.65. 法人分析：手動觸發背景補抓前 6 個月
// 預設只補缺（已有不重抓）；body { force: true } 時全部重抓重寫
app.post('/api/financials/flow/backfill', async (req, res) => {
  try {
    const { backfillFlow, backfillState } = require('./institutional');
    const force = req.body && req.body.force === true;
    const r = await backfillFlow(db, 6, force);
    res.json({ ...r, force, backfill: backfillState });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.66. 法人分析：單日強制刷新（只重抓該日 T86，覆寫該日所有持有標的）
// body { date: 'YYYY-MM-DD' }；無交易資料（假日／尚未公布）回 { status: 'nodata' }，不寫入
app.post('/api/financials/flow/refresh-day', async (req, res) => {
  try {
    const { refreshFlowDay, isValidIsoDate } = require('./institutional');
    const date = req.body && req.body.date;
    if (typeof date !== 'string' || !isValidIsoDate(date)) {
      return res.status(400).json({ error: 'date must be a valid YYYY-MM-DD' });
    }
    const status = await refreshFlowDay(db, date);
    res.json({ status, date });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.6. Manually trigger Yahoo stock price refresh
app.post('/api/financials/stocks/refresh', async (req, res) => {  try {
    const { updateStockPrices } = require('./stock');
    const updated = await updateStockPrices();
    res.json({ success: true, updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.5. Get account history
app.get('/api/financials/accounts/:id/history', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { rows } = await db.query('SELECT * FROM fin_account_history WHERE account_id = $1 ORDER BY recorded_at ASC', [id]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4.6. Get all history
app.get('/api/financials/history/all', async (req, res) => {
  try {
    const { rows } = await db.query(`
      SELECT h.id, h.account_id, h.balance, h.recorded_at, a.type, a.subtype 
      FROM fin_account_history h
      JOIN fin_accounts a ON h.account_id = a.id
      ORDER BY h.recorded_at ASC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Delete an account
app.delete('/api/financials/accounts/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    await db.query('DELETE FROM fin_accounts WHERE id = $1', [id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 6. Get cash demands
app.get('/api/financials/demands', async (req, res) => {
  try {
    const { rows } = await db.query('SELECT * FROM fin_cash_demands ORDER BY due_date ASC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 7. Add cash demand
app.post('/api/financials/demands', async (req, res) => {
  try {
    const { description, amount, due_date } = req.body;
    if (!description || !amount || !due_date) {
      return res.status(400).json({ error: "Description, amount, and due date are required." });
    }
    const { rows } = await db.query(
      'INSERT INTO fin_cash_demands (description, amount, due_date) VALUES ($1, $2, $3) RETURNING id',
      [description, amount, due_date]
    );
    res.json({ id: rows[0].id, description, amount, due_date });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8. Delete cash demand
app.delete('/api/financials/demands/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    await db.query('DELETE FROM fin_cash_demands WHERE id = $1', [id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 9. Get AI Reports history
app.get('/api/financials/reports', async (req, res) => {
  try {
    const { rows } = await db.query('SELECT * FROM fin_ai_reports ORDER BY created_at DESC LIMIT 50');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 10. Trigger Gemini AI Advisor analysis
app.post('/api/financials/advisor', async (req, res) => {
  try {
    const { generateAdvisorReport } = require('./agent');
    const advice = await generateAdvisorReport();
    res.json({ analysis: advice });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// --- Agent 總開關與白名單 API ---

// 11. Get agent settings (six switches + two money caps)
app.get('/api/agent/settings', async (req, res) => {
  try {
    const { getSettings, SETTING_LABELS, CAP_LABELS } = require('./agent');
    const settings = await getSettings();
    res.json({ settings, labels: SETTING_LABELS, capLabels: CAP_LABELS });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 12. Update agent settings (only known keys; switches boolean, money caps non-negative number; effective immediately)
app.put('/api/agent/settings', async (req, res) => {
  try {
    const { updateSettings } = require('./agent');
    const settings = await updateSettings(db, req.body || {});
    res.json({ settings });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 13. Agent audit log (latest 50, same pattern as fin_ai_reports)
app.get('/api/agent/audit', async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT id, created_at, action_type, account_id, ticker, page_id, alert_id,
              settings_snapshot, input_snapshot, model, output_summary, approved_by, result
       FROM agent_audit_log ORDER BY created_at DESC, id DESC LIMIT 50`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 13b. 當日已執行的動錢累計（供前端確認框前先檢查每日上限；server 端執行時會再算一次）
app.get('/api/agent/today-money-spent', async (req, res) => {
  try {
    const { getTodayMoneySpent } = require('./agent');
    const spent = await getTodayMoneySpent();
    res.json({ spent_today: spent });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 13c. 即時匯率（供前端台股紙上單預估總金額換算美元、再比對上限；server 端執行時會再算一次）
app.get('/api/agent/fx-rate', async (req, res) => {
  try {
    const { fetchFxRate } = require('./stock');
    const from = String(req.query.from || '').toUpperCase();
    const to = String(req.query.to || '').toUpperCase();
    if (!from || !to) return res.status(400).json({ error: 'from/to is required' });
    const rate = await fetchFxRate(from, to);
    if (rate == null) return res.status(502).json({ error: `無法取得 ${from} 兌 ${to} 匯率` });
    res.json({ from, to, rate });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 14. Execute a whitelisted agent action (server-side gate: C 級擋下、執行開關把關）
app.post('/api/agent/actions', async (req, res) => {
  try {
    const { executeAgentAction } = require('./agent');
    const { type, ...params } = req.body || {};
    if (!type) return res.status(400).json({ error: 'type is required' });
    const result = await executeAgentAction(type, params, 'user');
    if (result.blocked) return res.status(403).json({ error: result.error });
    if (result.disabled) return res.status(409).json({ error: result.reason });
    if (result.error) return res.status(500).json({ error: result.error });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 14b. Execute a D-level high-privilege action (server-side gate: 非 D 級／閘門／上限擋下；
// 動錢只接 mock，第 1 階段不碰真錢）
app.post('/api/agent/high-privilege-actions', async (req, res) => {
  try {
    const { executeHighPrivilegeAction } = require('./agent');
    const { type, ...params } = req.body || {};
    if (!type) return res.status(400).json({ error: 'type is required' });
    const result = await executeHighPrivilegeAction(type, params, 'user');
    if (result.blocked) return res.status(403).json({ error: result.error });
    if (result.cancelled) return res.status(409).json({ error: '執行中開關被關閉，已中止' });
    if (result.invalid) return res.status(400).json({ error: result.error });
    if (result.error) return res.status(500).json({ error: result.error });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 15. Manually trigger agent health check
app.post('/api/agent/health-check', async (req, res) => {
  try {
    const { runHealthCheck } = require('./agent');
    const result = await runHealthCheck();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


const PORT = process.env.BACKEND_PORT || 8888;
app.listen(PORT, () => {
  console.log(`Server API listening on http://localhost:${PORT}`);
});
