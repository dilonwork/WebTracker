import { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, BarChart, Bar, CartesianGrid } from 'recharts';
import './App.css';

interface TrackedPage {
  id: number;
  name?: string;
  url: string;
  prompt: string;
  cron_expression: string;
  category: string;
  last_crawled?: string;
}

interface CrawlResult {
  id: number;
  html_length: number;
  llm_response: string;
  crawled_at: string;
  name?: string;
  url: string;
  prompt: string;
}

interface FinancialAccount {
  id: number;
  name: string;
  institution: string;
  type: 'asset' | 'liability';
  subtype: 'cash' | 'deposit' | 'stock' | 'currency' | 'loan' | 'mortgage';
  balance: number;
  currency: string;
  monthly_payment: number;
  interest_rate: number;
  ticker: string;
  shares: number;
  cost_price: number;
  last_price: number;
  stop_loss: number;
  target_price: number;
  tier: string;
  updated_at: string;
}

interface CashDemand {
  id: number;
  description: string;
  amount: number;
  due_date: string;
  created_at: string;
}

interface AIReport {
  id: number;
  report_date: string;
  analysis: string;
  created_at: string;
}

const formatDateTime = (dateString: string) => {
  if (!dateString) return '';
  const cleanString = dateString.endsWith('Z') ? dateString : dateString + 'Z';
  const d = new Date(cleanString);
  if (isNaN(d.getTime())) return dateString;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'maintenance' | 'demands' | 'scraper' | 'flow' | 'settings'>('dashboard');

  // Database Data States
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [demands, setDemands] = useState<CashDemand[]>([]);
  const [reports, setReports] = useState<AIReport[]>([]);
  const [pages, setPages] = useState<TrackedPage[]>([]);
  const [results, setResults] = useState<CrawlResult[]>([]);
  const [historyRecords, setHistoryRecords] = useState<any[]>([]);
  const [chartData, setChartData] = useState<any[]>([]);

  // Loading States
  const [isAdvisorLoading, setIsAdvisorLoading] = useState(false);
  // V1 minimal dashboard: hero chart shows one metric at a time
  const [heroMetric, setHeroMetric] = useState<'netWorth' | 'liquidCash' | 'investments'>('netWorth');

  const HERO_META = {
    netWorth: { label: '淨資產 NET WORTH', color: '#60a5fa' },
    liquidCash: { label: '流動現金 LIQUID CASH', color: '#34d399' },
    investments: { label: '投資部位 INVESTMENTS', color: '#fbbf24' },
  } as const;

  // Form States - Account Maintenance
  const [editBalances, setEditBalances] = useState<Record<number, number>>({});
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [accEditingId, setAccEditingId] = useState<number | null>(null);
  const [accName, setAccName] = useState('');
  const [accInstitution, setAccInstitution] = useState('');
  const [accType, setAccType] = useState<'asset' | 'liability'>('asset');
  const [accSubtype, setAccSubtype] = useState<'cash' | 'deposit' | 'stock' | 'currency' | 'loan' | 'mortgage'>('cash');
  const [accBalance, setAccBalance] = useState('');
  const [accCurrency, setAccCurrency] = useState('TWD');
  const [accMonthlyPayment, setAccMonthlyPayment] = useState('');
  const [accInterestRate, setAccInterestRate] = useState('');
  const [accTicker, setAccTicker] = useState('');
  const [accShares, setAccShares] = useState('');
  const [accCostPrice, setAccCostPrice] = useState('');
  const [accStopLoss, setAccStopLoss] = useState('');
  const [accTargetPrice, setAccTargetPrice] = useState('');
  const [accTier, setAccTier] = useState('');
  // 股價提醒
  const [alertsCache, setAlertsCache] = useState<Record<number, { unacknowledged: number; alerts: any[] }>>({});
  // SEPA 每日體檢
  const [sepaCache, setSepaCache] = useState<Record<number, any>>({});
  // Agent 總開關與白名單
  const [agentSettings, setAgentSettings] = useState<Record<string, boolean | number> | null>(null);
  const [agentAudit, setAgentAudit] = useState<any[]>([]);
  const [refetchingId, setRefetchingId] = useState<number | null>(null);
  const [isHealthChecking, setIsHealthChecking] = useState(false);
  // D 級最高權限（動錢／改關鍵設定／對外下單）：金額、對象、上限輸入
  const [hpAmount, setHpAmount] = useState('');
  const [hpTarget, setHpTarget] = useState('');
  // 第 3a 階段紙上交易表單：標的、方向、數量、市價／限價、DAY／GTC
  const [poTicker, setPoTicker] = useState('');
  const [poSide, setPoSide] = useState('BUY');
  const [poQuantity, setPoQuantity] = useState('');
  const [poOrderType, setPoOrderType] = useState('MARKET');
  const [poLimitPrice, setPoLimitPrice] = useState('');
  const [poDuration, setPoDuration] = useState('DAY');
  const [capSingleInput, setCapSingleInput] = useState('');
  const [capDailyInput, setCapDailyInput] = useState('');
  const [isHpRunning, setIsHpRunning] = useState(false);

  // Form States - Cash Demands
  const [demandDesc, setDemandDesc] = useState('');
  const [demandAmount, setDemandAmount] = useState('');
  const [demandDueDate, setDemandDueDate] = useState('');

  // Form States - Web Scraper Pages
  const [isScraperModalOpen, setIsScraperModalOpen] = useState(false);
  const [scrapEditingId, setScrapEditingId] = useState<number | null>(null);
  const [scrapUrl, setScrapUrl] = useState('');
  const [scrapName, setScrapName] = useState('');
  const [scrapPrompt, setScrapPrompt] = useState('');
  const [scrapCron, setScrapCron] = useState('');
  const [scrapCategory, setScrapCategory] = useState('Finance');
  const [selectedCrawlResult, setSelectedCrawlResult] = useState<CrawlResult | null>(null);
  const [scraperFilterTab, setScraperFilterTab] = useState<string>('');
  const [selectedScraperResult, setSelectedScraperResult] = useState<CrawlResult | null>(null);
  const [showScraperConfig, setShowScraperConfig] = useState(false);

  // Load all data
  const fetchAccounts = () => fetch('/api/financials/accounts').then(res => res.json()).then(data => {
    setAccounts(data);
    const balanceMap: Record<number, number> = {};
    data.forEach((acc: FinancialAccount) => {
      balanceMap[acc.id] = acc.balance;
    });
    setEditBalances(balanceMap);
  }).catch(console.error);

  const fetchDemands = () => fetch('/api/financials/demands').then(res => res.json()).then(setDemands).catch(console.error);
  const fetchReports = () => fetch('/api/financials/reports').then(res => res.json()).then(setReports).catch(console.error);
  const fetchPages = () => fetch('/api/pages').then(res => res.json()).then(setPages).catch(console.error);
  const fetchResults = () => fetch('/api/results').then(res => res.json()).then(setResults).catch(console.error);
  const fetchHistoryAll = () => fetch('/api/financials/history/all').then(res => res.json()).then(setHistoryRecords).catch(console.error);
  const fetchAgentSettings = () => fetch('/api/agent/settings').then(res => res.json()).then(data => setAgentSettings(data.settings || null)).catch(console.error);
  const fetchAgentAudit = () => fetch('/api/agent/audit').then(res => res.json()).then(setAgentAudit).catch(console.error);

  // 登入檢查：session 過期或被登出時，API 會回 401，導回登入頁
  const checkAuth = async () => {
    try {
      const res = await fetch('/api/auth/status');
      const data = await res.json().catch(() => ({}));
      if (!data.authenticated) location.href = '/login.html';
    } catch (err) {
      console.error('登入狀態檢查失敗：', err);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      console.error('登出失敗：', err);
    } finally {
      location.href = '/login.html';
    }
  };

  useEffect(() => {
    checkAuth();
    fetchAccounts();
    fetchDemands();
    fetchReports();
    fetchPages();
    fetchResults();
    fetchHistoryAll();
    fetchAgentSettings();
    fetchAgentAudit();

    const interval = setInterval(() => {
      fetchResults();
    }, 15000);
    return () => clearInterval(interval);
  }, []);

  // Compute history chart data
  useEffect(() => {
    if (historyRecords.length === 0) return;
    
    const dateMap: Record<string, any[]> = {};
    const accountTypeMap: Record<number, { type: string, subtype: string }> = {};

    historyRecords.forEach(r => {
      accountTypeMap[r.account_id] = { type: r.type, subtype: r.subtype };
      const dString = r.recorded_at;
      const cleanString = dString.endsWith('Z') ? dString : dString + 'Z';
      const dateObj = new Date(cleanString);
      const dateKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
      
      if (!dateMap[dateKey]) dateMap[dateKey] = [];
      dateMap[dateKey].push(r);
    });

    const sortedDates = Object.keys(dateMap).sort();
    const finalChartData = [];
    const currentBalances: Record<number, number> = {};

    for (const date of sortedDates) {
      const records = dateMap[date];
      for (const r of records) {
        currentBalances[r.account_id] = Number(r.balance);
      }

      let netWorth = 0;
      let liquidCash = 0;
      let investments = 0;

      for (const accIdStr of Object.keys(currentBalances)) {
        const accId = parseInt(accIdStr, 10);
        const bal = currentBalances[accId];
        const { type, subtype } = accountTypeMap[accId];
        
        if (type === 'asset') netWorth += bal;
        if (type === 'liability') netWorth -= bal;
        if (type === 'asset' && (subtype === 'cash' || subtype === 'deposit')) liquidCash += bal;
        if (type === 'asset' && (subtype === 'stock' || subtype === 'currency')) investments += bal;
      }

      finalChartData.push({ date, netWorth, liquidCash, investments });
    }
    setChartData(finalChartData);
  }, [historyRecords]);

  // Compute stats
  const totalAssets = accounts.filter(a => a.type === 'asset').reduce((sum, a) => sum + Number(a.balance), 0);
  const totalLiabilities = accounts.filter(a => a.type === 'liability').reduce((sum, a) => sum + Number(a.balance), 0);
  const netWorth = totalAssets - totalLiabilities;

  // 資產類型篩選（點總資產卡展開分組，點類型篩選）
  const [assetSubtypeFilter, setAssetSubtypeFilter] = useState<string | null>(null);
  const [showAssetBreakdown, setShowAssetBreakdown] = useState(false);
  const [isSepaCheckingAll, setIsSepaCheckingAll] = useState(false);
  const ASSET_SUBTYPE_ORDER = ['cash', 'deposit', 'stock', 'currency'];
  const assetSubtypeTotals = ASSET_SUBTYPE_ORDER
    .map(st => {
      const list = accounts.filter(a => a.type === 'asset' && a.subtype === st);
      return { subtype: st, total: list.reduce((s, a) => s + Number(a.balance), 0), count: list.length };
    })
    .filter(x => x.count > 0);
  const handleSepaCheckAll = async () => {
    setIsSepaCheckingAll(true);
    try {
      // 白名單動作：重跑 SEPA 體檢（執行開關關著時按鈕已停用）
      await handleAgentAction('rerun_sepa_check', {}, (data) => {
        accounts.forEach(a => { if (a.subtype === 'stock' && a.ticker) { fetchAlerts(a.id); fetchSepa(a.id); } });
        alert(`體檢完成，共檢查 ${data.checked ?? ''} 個股票帳戶`.trim());
      });
    } finally {
      setIsSepaCheckingAll(false);
    }
  };

  const cashAssets = accounts.filter(a => a.type === 'asset' && a.subtype === 'cash').reduce((sum, a) => sum + Number(a.balance), 0);
  const depositAssets = accounts.filter(a => a.type === 'asset' && a.subtype === 'deposit').reduce((sum, a) => sum + Number(a.balance), 0);
  const stockAssets = accounts.filter(a => a.type === 'asset' && a.subtype === 'stock').reduce((sum, a) => sum + Number(a.balance), 0);
  const currencyAssets = accounts.filter(a => a.type === 'asset' && a.subtype === 'currency').reduce((sum, a) => sum + Number(a.balance), 0);
  
  const liquidCash = cashAssets + depositAssets;
  const totalMonthlyOutflow = accounts.filter(a => a.type === 'liability').reduce((sum, a) => sum + Number(a.monthly_payment), 0);
  const totalUpcomingDemands = demands.reduce((sum, d) => sum + Number(d.amount), 0);

  // ---- V1 minimal dashboard helpers ----
  const ACCT_STYLE: Record<string, { icon: string; bg: string }> = {
    cash: { icon: '🏦', bg: 'rgba(59,130,246,0.15)' },
    deposit: { icon: '💰', bg: 'rgba(16,185,129,0.15)' },
    stock: { icon: '📈', bg: 'rgba(245,158,11,0.15)' },
    currency: { icon: '💵', bg: 'rgba(139,92,246,0.15)' },
    loan: { icon: '💳', bg: 'rgba(239,68,68,0.15)' },
    mortgage: { icon: '🏠', bg: 'rgba(236,72,153,0.15)' },
  };

  const heroValue = heroMetric === 'netWorth' ? netWorth : heroMetric === 'liquidCash' ? liquidCash : (stockAssets + currencyAssets);

  const heroDelta = (() => {
    if (chartData.length < 2) return null;
    const first = Number(chartData[0][heroMetric]) || 0;
    const last = Number(chartData[chartData.length - 1][heroMetric]) || 0;
    if (!first) return null;
    const amt = last - first;
    return { amt, pct: (amt / Math.abs(first)) * 100, up: amt >= 0 };
  })();

  const v1Greeting = (() => {
    const h = new Date().getHours();
    if (h >= 5 && h < 11) return '早安';
    if (h >= 11 && h < 14) return '午安';
    if (h >= 14 && h < 18) return '下午好';
    return '晚上好';
  })();
  const v1DateStr = (() => {
    const d = new Date();
    const week = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
    return `${d.getMonth() + 1}月${d.getDate()}日 星期${week}`;
  })();

  const sortedDemands = [...demands].sort((a, b) => a.due_date.localeCompare(b.due_date));

  // Trigger AI Advisor（白名單動作：產生 advisor 報告）
  const handleGenerateAdvisor = async () => {
    setIsAdvisorLoading(true);
    try {
      await handleAgentAction('generate_advisor_report', {}, async () => {
        await fetchReports();
        alert('AI 理財報告已成功生成！');
      });
    } finally {
      setIsAdvisorLoading(false);
    }
  };

  // Balance Batch Updates
  const [expandedAccId, setExpandedAccId] = useState<number | null>(null);
  // 加碼買進 (weighted average cost)
  const [addingSharesId, setAddingSharesId] = useState<number | null>(null);
  const [addQty, setAddQty] = useState('');
  const [addPrice, setAddPrice] = useState('');
  // 賣出 (realized P&L)
  const [sellingSharesId, setSellingSharesId] = useState<number | null>(null);
  const [sellQty, setSellQty] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [realizedCache, setRealizedCache] = useState<Record<number, { total_realized: number; count: number; trades: any[] }>>({});

  const SUBTYPE_LABEL: Record<string, string> = {
    cash: '現金', deposit: '定存', stock: '股票', currency: '外幣', loan: '信貸', mortgage: '房貸',
  };

  // 告警類型中文標籤（含 SEPA 規則告警）
  const ALERT_LABEL: Record<string, { icon: string; text: string }> = {
    stop_loss: { icon: '⚠️', text: '跌破停損' },
    target: { icon: '🎯', text: '突破目標' },
    sepa_50ma_break: { icon: '⚠️', text: '收盤破 50 日線（SEPA 出場訊號）' },
    sepa_10w_break: { icon: '⚠️', text: '跌破 10 週線（第一級減半訊號）' },
    sepa_200ma_break: { icon: '⛔', text: '跌破 200 日線（出清訊號）' },
    sepa_stop_7pct: { icon: '🛑', text: '距成本 -7%（停損）' },
    sepa_overheat: { icon: '🔥', text: '過熱（距 50 日線 +20%）' },
  };

  // Agent 六個開關中文說明（與 server/agent.js SETTING_LABELS 對照）
  const AGENT_SETTING_META: { key: string; label: string; desc: string }[] = [
    { key: 'agent_master', label: '總開關', desc: '關掉就壓過下面全部，agent 診斷、健檢、待批准動作全部停' },
    { key: 'agent_diagnosis', label: '告警診斷', desc: '新告警產生時，用 Ollama 寫一段診斷附在告警旁邊' },
    { key: 'agent_health_check', label: '每日健檢', desc: '每天檢查資料庫、Ollama、SEPA 體檢新鮮度，正常不打擾' },
    { key: 'agent_execution', label: '批准動作執行', desc: '人點白名單按鈕才執行動作；關著時按鈕停用並講明原因' },
    { key: 'agent_notification', label: '對外通知', desc: '告警觸發時對外發送；v1 只有站內告警，推播路徑驗證通了再開' },
    { key: 'agent_high_privilege', label: '最高權限（動錢／改設定／對外下單）', desc: 'D 級總開關；關著時動錢、改關鍵設定、對外下單全部擋下，開著還要逐筆點頭＋二次確認' },
  ];

  // D 級動作（與 server/agent.js HIGH_PRIVILEGE_ACTIONS 對照）
  const HIGH_PRIVILEGE_ACTIONS = ['money_transfer', 'pay_invoice', 'fx_convert', 'place_external_order', 'update_high_setting'];
  // 動錢類動作（與 server/agent.js MONEY_ACTIONS 對照）：只有這四個要檢查金額上限
  const MONEY_ACTION_KEYS = ['money_transfer', 'pay_invoice', 'fx_convert', 'place_external_order'];
  const HIGH_PRIVILEGE_META: { key: string; label: string; desc: string }[] = [
    { key: 'money_transfer', label: '轉帳', desc: '第 1 階段只接 mock，不會真的轉帳' },
    { key: 'pay_invoice', label: '付發票', desc: '第 1 階段只接 mock，不會真的付款' },
    { key: 'fx_convert', label: '換匯', desc: '第 1 階段只接 mock，不會真的換匯' },
  ];
  // 紙上交易可下單的標的：持倉帳戶的 ticker（去重、大寫、排序）；沒有獨立關注清單表，先以持倉為準
  const allowedTickers = [...new Set(accounts.map(a => String(a.ticker || '').trim().toUpperCase()).filter(Boolean))].sort();
  const poEffectiveTicker = poTicker || allowedTickers[0] || '';
  const poSelectedAccount = accounts.find(a => String(a.ticker || '').trim().toUpperCase() === poEffectiveTicker);
  // 預估總金額：限價單用限價，市價單用該檔最新價（每小時 Yahoo 抓價）；抓不到就未知，server 端下單時再算
  // 金額幣別跟帳戶幣別走（台股帳戶為 TWD）；上限以美元計，確認框前先換算美元再比對（換不到匯率就不在前端預檢）
  const poCurrency = poSelectedAccount ? String(poSelectedAccount.currency || 'USD').toUpperCase() : 'USD';
  const poCurLabel = poCurrency === 'TWD' ? 'NT$' : '$';
  const poEstPrice = poOrderType === 'LIMIT' ? Number(poLimitPrice) : (poSelectedAccount ? Number(poSelectedAccount.last_price) : NaN);
  const poEstNotional = Number.isFinite(poEstPrice) && poEstPrice > 0 && Number(poQuantity) > 0
    ? Math.round(Number(poQuantity) * poEstPrice * 100) / 100
    : null;

  // 白名單按鈕停用原因（null 表示可執行；設定未載入前先停用）
  const agentDisabledReason = !agentSettings
    ? 'Agent 設定載入中…'
    : agentSettings.agent_master !== true
      ? '總開關已關閉'
      : agentSettings.agent_execution !== true
        ? '執行開關已關閉，請先開啟「批准動作執行」'
        : null;

  // D 級按鈕停用原因（null 表示可執行；D 級三道閘門是總開關＋最高權限開關＋逐筆點頭，不看執行開關）
  const highPrivilegeDisabledReason = !agentSettings
    ? 'Agent 設定載入中…'
    : agentSettings.agent_master !== true
      ? '總開關已關閉'
      : agentSettings.agent_high_privilege !== true
        ? '最高權限開關已關閉，請先開啟「最高權限（動錢／改設定／對外下單）」'
        : null;

  // Agent 白名單動作（server 端把關：C 級擋下、執行開關把關）
  const handleAgentAction = async (type: string, params: any, onOk?: (data: any) => void): Promise<boolean> => {
    try {
      const res = await fetch('/api/agent/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, ...params }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        fetchAgentAudit();
        if (onOk) onOk(data);
        return true;
      }
      alert(data.error || '執行動作失敗');
      return false;
    } catch (err: any) {
      alert('請求失敗：' + err.message);
      return false;
    }
  };

  const handleToggleAgentSetting = async (key: string, value: boolean) => {
    try {
      const res = await fetch('/api/agent/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: value }),
      });
      if (res.ok) {
        const data = await res.json();
        setAgentSettings(data.settings);
        fetchAgentAudit();
      } else {
        const data = await res.json().catch(() => ({}));
        alert('更新開關失敗：' + (data.error || res.statusText));
      }
    } catch (err: any) {
      alert('請求失敗：' + err.message);
    }
  };

  const handleAgentHealthCheck = async () => {
    setIsHealthChecking(true);
    try {
      const res = await fetch('/api/agent/health-check', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        fetchAgentAudit();
        alert(data.summary ? `健檢完成：${data.summary}` : '健檢完成');
      } else {
        alert('健檢失敗：' + (data.error || res.statusText));
      }
    } catch (err: any) {
      alert('請求失敗：' + err.message);
    } finally {
      setIsHealthChecking(false);
    }
  };

  // D 級最高權限動作：先出確認框（動作、金額、對象、上限、後果），按確認才送出；
  // 送出後顯示結果，不自動重試。server 端會再把關一次（閘門／上限）。
  const handleHighPrivilegeAction = async (type: string, label: string) => {
    const amount = Number(hpAmount);
    if (!agentSettings) { alert('Agent 設定載入中，請稍後再試'); return; }
    if (!Number.isFinite(amount) || amount <= 0) { alert('請先輸入有效金額（正數）'); return; }
    const capSingle = Number(agentSettings.agent_money_cap_single ?? 0);
    const capDaily = Number(agentSettings.agent_money_cap_daily ?? 0);
    const meta = HIGH_PRIVILEGE_META.find(m => m.key === type);
    // 步驟 7 修正：超上限先在前端擋下，不要跳確認框（server 端仍會再擋一次，雙重把關）。
    // 只對動錢類動作檢查上限；update_high_setting 沒有金額語意，照舊由 server 擋下。
    if (MONEY_ACTION_KEYS.includes(type)) {
      if (amount > capSingle) {
        alert(`已擋下，未執行：金額 $${amount} 超過單筆上限 $${capSingle}`);
        return;
      }
      try {
        const spentRes = await fetch('/api/agent/today-money-spent');
        if (spentRes.ok) {
          const spentData = await spentRes.json().catch(() => ({}));
          const spentToday = Number(spentData.spent_today ?? 0);
          if (spentToday + amount > capDaily) {
            alert(`已擋下，未執行：當日累計 $${spentToday}＋本筆 $${amount} 超過每日上限 $${capDaily}`);
            return;
          }
        }
        // 查不到當日累計時不擋，繼續走確認框；server 端執行時會再算一次，仍是最後一道防線。
      } catch (err) {
        console.error('查詢當日累計失敗，改由 server 端把關：', err);
      }
    }
    const ok = window.confirm(
      `確認執行 D 級動作：${label}\n` +
      `金額：$${amount}\n` +
      `對象：${hpTarget || '未指定對象'}\n` +
      `單筆上限：$${capSingle}　每日上限：$${capDaily}\n` +
      `後果：${meta ? meta.desc : ''}執行結果會寫進稽核紀錄。`
    );
    if (!ok) return;
    setIsHpRunning(true);
    try {
      const res = await fetch('/api/agent/high-privilege-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, amount, target: hpTarget }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        fetchAgentAudit();
        alert(data.summary || '已執行');
      } else {
        alert(data.error || '執行動作失敗');
      }
    } catch (err: any) {
      alert('請求失敗：' + err.message);
    } finally {
      setIsHpRunning(false);
    }
  };

  // 第 3a 階段紙上交易：表單驗證 → 前端預檢上限（有預估總金額時先擋，server 端再擋一次）
  // → 確認框（標的／方向／數量／價格／有效期／預估總金額／上限／後果）→ 送出，server 用 Yahoo 現價模擬成交。
  const handlePaperOrder = async () => {
    if (!agentSettings) { alert('Agent 設定載入中，請稍後再試'); return; }
    const ticker = poEffectiveTicker;
    const quantity = Number(poQuantity);
    if (!ticker) { alert('請先選擇標的（目前只有持倉標的可以紙上下單）'); return; }
    if (!allowedTickers.includes(ticker)) { alert(`標的 ${ticker} 不在持倉清單內`); return; }
    if (!Number.isInteger(quantity) || quantity <= 0) { alert('數量必須是正整數（整股）'); return; }
    if (poOrderType === 'LIMIT' && (!Number.isFinite(Number(poLimitPrice)) || Number(poLimitPrice) <= 0)) { alert('限價單請輸入有效的限價（正數）'); return; }
    const capSingle = Number(agentSettings.agent_money_cap_single ?? 0);
    const capDaily = Number(agentSettings.agent_money_cap_daily ?? 0);
    // 非交易時段先在前端擋下，不要跳確認框（server 端仍會再擋一次，雙重把關）；
    // 台股代碼（2330.TW 或裸代碼 2330）走台北時間 09:00–13:30，否則走美股美東時間 09:30–16:00
    const isTwTicker = /^\d{4,6}(\.TW)?$/i.test(ticker);
    if (isTwTicker) {
      const twNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Taipei' }));
      const twDay = twNow.getDay();
      const twMins = twNow.getHours() * 60 + twNow.getMinutes();
      if (!(twDay >= 1 && twDay <= 5 && twMins >= 9 * 60 && twMins < 13 * 60 + 30)) {
        alert('已擋下，未執行：目前不是台股一般交易時段（週一至週五 09:00–13:30 台北時間）');
        return;
      }
    } else {
      const nyNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
      const nyDay = nyNow.getDay();
      const nyMins = nyNow.getHours() * 60 + nyNow.getMinutes();
      if (!(nyDay >= 1 && nyDay <= 5 && nyMins >= 9 * 60 + 30 && nyMins < 16 * 60)) {
        alert('已擋下，未執行：目前不是美股一般交易時段（週一至週五 09:30–16:00 美東時間）');
        return;
      }
    }
    // 預估總金額換算美元再比對上限（台股為 TWD）；換不到匯率就不在前端預檢，server 端把關
    let poEstNotionalUsd: number | null = poEstNotional;
    if (poEstNotional != null && poCurrency !== 'USD') {
      try {
        const fxRes = await fetch(`/api/agent/fx-rate?from=${poCurrency}&to=USD`);
        if (fxRes.ok) {
          const fxData = await fxRes.json().catch(() => ({}));
          const rate = Number(fxData.rate);
          poEstNotionalUsd = Number.isFinite(rate) && rate > 0 ? Math.round(poEstNotional * rate * 100) / 100 : null;
        } else {
          poEstNotionalUsd = null;
        }
      } catch (err) {
        console.error('查詢匯率失敗，改由 server 端把關：', err);
        poEstNotionalUsd = null;
      }
    }
    if (poEstNotionalUsd != null) {
      if (poEstNotionalUsd > capSingle) {
        alert(`已擋下，未執行：預估總金額 ${poCurLabel}${poEstNotional}（折合 $${poEstNotionalUsd}）超過單筆上限 $${capSingle}`);
        return;
      }
      try {
        const spentRes = await fetch('/api/agent/today-money-spent');
        if (spentRes.ok) {
          const spentData = await spentRes.json().catch(() => ({}));
          const spentToday = Number(spentData.spent_today ?? 0);
          if (spentToday + poEstNotionalUsd > capDaily) {
            alert(`已擋下，未執行：當日累計 $${spentToday}＋本筆 $${poEstNotionalUsd} 超過每日上限 $${capDaily}`);
            return;
          }
        }
        // 查不到當日累計時不擋，繼續走確認框；server 端執行時會再算一次，仍是最後一道防線。
      } catch (err) {
        console.error('查詢當日累計失敗，改由 server 端把關：', err);
      }
    }
    const priceText = poOrderType === 'LIMIT' ? `限價 ${poCurLabel}${Number(poLimitPrice)}` : '市價';
    const estText = poEstNotional != null
      ? (poCurrency === 'USD' ? `$${poEstNotional}` : `${poCurLabel}${poEstNotional.toLocaleString('zh-TW')}${poEstNotionalUsd != null ? `（折合 $${poEstNotionalUsd}）` : ''}`)
      : '未知（以下單時 Yahoo 現價計）';
    const ok = window.confirm(
      `確認執行紙上下單（模擬成交，不會真的下單）：\n` +
      `標的：${ticker}\n` +
      `方向：${poSide === 'BUY' ? '買進' : '賣出'}\n` +
      `數量：${quantity} 股\n` +
      `價格：${priceText}\n` +
      `有效期：${poDuration === 'DAY' ? '當日有效' : '長期有效'}\n` +
      `預估總金額：${estText}\n` +
      `單筆上限：$${capSingle}　每日上限：$${capDaily}\n` +
      `後果：紙上交易，只寫稽核紀錄，不改持倉、不碰真錢。`
    );
    if (!ok) return;
    setIsHpRunning(true);
    try {
      const res = await fetch('/api/agent/high-privilege-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'place_external_order', ticker, side: poSide, quantity,
          order_type: poOrderType, duration: poDuration,
          limit_price: poOrderType === 'LIMIT' ? Number(poLimitPrice) : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        fetchAgentAudit();
        alert(data.summary || '已執行');
      } else {
        alert(data.error || '執行動作失敗');
      }
    } catch (err: any) {
      alert('請求失敗：' + err.message);
    } finally {
      setIsHpRunning(false);
    }
  };

  // 改金額上限本身也要二次確認
  const handleUpdateMoneyCap = async (key: string, label: string, rawValue: string) => {
    if (!rawValue || rawValue.trim() === '') { alert('請先輸入上限金額'); return; }
    const value = Number(rawValue);
    if (!Number.isFinite(value) || value < 0) { alert('上限必須是非負數字'); return; }
    const ok = window.confirm(`確認修改${label}為 $${value}？\n（0＝一律擋下。改完立即生效。）`);
    if (!ok) return;
    try {
      const res = await fetch('/api/agent/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: value }),
      });
      if (res.ok) {
        const data = await res.json();
        setAgentSettings(data.settings);
        fetchAgentAudit();
        alert(`${label}已改為 $${value}`);
      } else {
        const data = await res.json().catch(() => ({}));
        alert('更新上限失敗：' + (data.error || res.statusText));
      }
    } catch (err: any) {
      alert('請求失敗：' + err.message);
    }
  };

  // 單檔重抓 Yahoo 股價（白名單動作）
  const handleRefetchOneStock = async (acc: FinancialAccount) => {
    setRefetchingId(acc.id);
    try {
      await handleAgentAction('refetch_yahoo_price', { account_id: acc.id }, () => fetchAccounts());
    } finally {
      setRefetchingId(null);
    }
  };

  // SEPA 8 條趨勢模板中文標籤
  const SEPA_TEMPLATE_LABELS = [
    '股價 > 150/200 日線',
    '150 日線 > 200 日線',
    '200 日線上升中',
    '50 日線 > 150/200 日線',
    '股價 > 50 日線',
    '較 52 週低點 +30%',
    '距 52 週高點 25% 內',
    '相對強度轉強（參考）',
  ];

  const fmtNum = (v: any) => (v == null ? '—' : '$' + Number(v).toLocaleString('zh-TW'));

  // SEPA 行動建議：根據最新體檢數據＋持股分級算出當前最重要的行動（常駐狀態，非一次性告警）
  const TIER_LABEL: Record<string, string> = { t1: '第一級', t2: '第二級', trial: '試單' };
  type SepaVerdict = { icon: string; text: string; tone: string; key: string; action: string };
  const sepaVerdict = (sepa: any, costPrice: number, tier: string): SepaVerdict | null => {
    if (!sepa || !sepa.checked) return null;
    const c = Number(sepa.close);
    const ma50 = sepa.ma50 == null ? null : Number(sepa.ma50);
    const ma200 = sepa.ma200 == null ? null : Number(sepa.ma200);
    const wma10 = sepa.wma10 == null ? null : Number(sepa.wma10);
    const score = Number(sepa.score || 0);
    if (ma200 && c <= ma200) return { icon: '⛔', text: '跌破 200 日線：SEPA 出清訊號', tone: 'danger', key: 'exit_200ma', action: '出清' };
    if (tier === 't1' && wma10 && c <= wma10) return { icon: '⚠️', text: '跌破 10 週線：第一級減半訊號', tone: 'warn', key: 'halve_10w', action: '減半' };
    if (ma50 && c <= ma50)
      return (tier === 't2' || tier === 'trial')
        ? { icon: '⚠️', text: '收盤破 50 日線：出場訊號', tone: 'warn', key: 'exit_50ma', action: '出場' }
        : { icon: '⚠️', text: '收盤破 50 日線：轉弱', tone: 'warn', key: 'weaken_50ma', action: '' };
    if (wma10 && c <= wma10) return { icon: '⚠️', text: '跌破 10 週線：動能轉弱', tone: 'warn', key: 'weaken_10w', action: '' };
    if (costPrice > 0 && (c - costPrice) / costPrice <= -0.07)
      return { icon: '🛑', text: `距成本 ${(((c - costPrice) / costPrice) * 100).toFixed(1)}%：停損`, tone: 'danger', key: 'stop_loss', action: '停損' };
    if (ma50 && (c - ma50) / ma50 >= 0.20)
      return { icon: '🔥', text: `過熱（距 50 日線 +${(((c - ma50) / ma50) * 100).toFixed(0)}%）：考慮分批獲利`, tone: 'hot', key: 'overheat', action: '分批獲利' };
    if (score <= 4) return { icon: '👀', text: `模板轉弱（${score}/8）：提高警覺，不加碼`, tone: 'warn', key: 'weaken_template', action: '' };
    if (score >= 7) return { icon: '✅', text: `模板完整（${score}/8）：續抱`, tone: 'good', key: 'hold', action: '' };
    return { icon: '➖', text: `模板部分轉弱（${score}/8）：觀察`, tone: 'neutral', key: 'watch', action: '' };
  };
  // 我的決定：對當前訊號記錄暫緩／已執行／之後再說（訊號改變即失效；之後再說只靜音到下次體檢）
  const handleSepaDecision = async (acc: FinancialAccount, verdictKey: string, decision: string, checkDay: string) => {
    const res = await fetch(`/api/financials/accounts/${acc.id}/sepa-decision`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ verdict_key: verdictKey, decision, check_date: checkDay })
    });
    if (res.ok) fetchSepa(acc.id);
    else alert('儲存決定失敗');
  };
  const handleClearSepaDecision = async (acc: FinancialAccount) => {
    const res = await fetch(`/api/financials/accounts/${acc.id}/sepa-decision`, { method: 'DELETE' });
    if (res.ok) fetchSepa(acc.id);
    else alert('清除決定失敗');
  };

  const dirtyCount = accounts.filter(a => {
    // 自動股票由每小時排程維護水位，不列入手動未儲存
    if (a.subtype === 'stock' && a.ticker) return false;
    const cur = editBalances[a.id] !== undefined ? editBalances[a.id] : a.balance;
    return Number(cur) !== Number(a.balance);
  }).length;

  const [isRefreshingStocks, setIsRefreshingStocks] = useState(false);
  const handleRefreshStocks = async () => {
    setIsRefreshingStocks(true);
    try {
      const res = await fetch('/api/financials/stocks/refresh', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        alert(`股價更新完成，共更新 ${data.updated} 個帳戶`);
        fetchAccounts();
      } else {
        alert('更新失敗：' + (data.error || '未知錯誤'));
      }
    } catch (err: any) {
      alert('更新請求失敗: ' + err.message);
    } finally {
      setIsRefreshingStocks(false);
    }
  };

  const handleSaveOneBalance = async (id: number) => {
    const balance = Number(editBalances[id] !== undefined ? editBalances[id] : accounts.find(a => a.id === id)?.balance);
    try {
      const res = await fetch('/api/financials/accounts/batch/balances', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ balances: [{ id, balance }] })
      });
      if (res.ok) {
        fetchAccounts();
      } else {
        alert('更新失敗');
      }
    } catch (err: any) {
      alert('更新請求失敗: ' + err.message);
    }
  };

  // 加碼買進：後端重算加權平均成本
  const handleAddShares = async (acc: FinancialAccount) => {
    const qty = Number(addQty);
    const price = Number(addPrice);
    if (!qty || qty <= 0) { alert('請輸入加碼股數'); return; }
    if (!Number.isFinite(price) || price < 0) { alert('請輸入買進單價'); return; }
    try {
      const res = await fetch(`/api/financials/accounts/${acc.id}/add-shares`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shares: qty, price })
      });
      if (res.ok) {
        setAddingSharesId(null);
        setAddQty('');
        setAddPrice('');
        fetchAccounts();
      } else {
        const data = await res.json().catch(() => ({}));
        alert('加碼失敗：' + (data.error || res.statusText));
      }
    } catch (err: any) {
      alert('加碼請求失敗: ' + err.message);
    }
  };

  // 賣出：後端扣股數並記錄實現損益
  const fetchRealized = (id: number) => {
    fetch(`/api/financials/accounts/${id}/realized`)
      .then(res => res.json())
      .then(data => setRealizedCache(prev => ({ ...prev, [id]: data })))
      .catch(() => {});
  };

  // 股價提醒
  const fetchAlerts = (id: number) => {
    fetch(`/api/financials/accounts/${id}/alerts`)
      .then(res => res.json())
      .then(data => setAlertsCache(prev => ({ ...prev, [id]: data })))
      .catch(() => {});
  };

  const handleAcknowledgeAlert = async (accountId: number, alertId: number) => {
    // 白名單動作：確認告警（執行開關關著時按鈕已停用）
    await handleAgentAction('acknowledge_alert', { alert_id: alertId }, () => fetchAlerts(accountId));
  };

  // SEPA 每日體檢
  const [sepaCheckingId, setSepaCheckingId] = useState<number | null>(null);
  const fetchSepa = (id: number) => {
    fetch(`/api/financials/accounts/${id}/sepa`)
      .then(res => res.json())
      .then(data => setSepaCache(prev => ({ ...prev, [id]: data })))
      .catch(() => {});
  };
  const handleSepaCheckNow = async (acc: FinancialAccount) => {
    setSepaCheckingId(acc.id);
    try {
      // 白名單動作：重跑 SEPA 體檢（執行開關關著時按鈕已停用）
      await handleAgentAction('rerun_sepa_check', {}, () => {
        fetchSepa(acc.id);
        fetchAlerts(acc.id);
      });
    } finally {
      setSepaCheckingId(null);
    }
  };

  // 法人分析（三大法人買賣超，證交所 T86）
  interface FlowRow {
    trade_date: string; close: number | null;
    foreign_shares: number | null; trust_shares: number | null;
    dealer_shares: number | null; total_shares: number | null;
    foreign_amt: number | null; trust_amt: number | null;
    dealer_amt: number | null; total_amt: number | null;
  }
  interface FlowAccount {
    id: number; name: string; ticker: string; shares: number;
    coverage: { earliest: string; latest: string; count: number } | null;
  }
  const [flowAccounts, setFlowAccounts] = useState<FlowAccount[]>([]);
  const [flowAccountId, setFlowAccountId] = useState<number | null>(null);
  const [flowRows, setFlowRows] = useState<FlowRow[]>([]);
  const [flowBackfill, setFlowBackfill] = useState<any>(null);
  const [flowLoading, setFlowLoading] = useState(false);
  const [flowMode, setFlowMode] = useState<'day' | 'month'>('day');
  const [flowRefreshDate, setFlowRefreshDate] = useState('');
  const [flowRefreshMsg, setFlowRefreshMsg] = useState<string | null>(null);
  const [flowRefreshing, setFlowRefreshing] = useState(false);
  const fetchFlowAccounts = () => {
    fetch('/api/financials/flow/accounts')
      .then(res => res.json())
      .then(data => {
        const list: FlowAccount[] = data.accounts || [];
        setFlowAccounts(list);
        setFlowBackfill(data.backfill || null);
        if (list.length > 0) setFlowAccountId(prev => prev ?? list[0].id);
      })
      .catch(() => {});
  };
  const fetchFlowRows = (id: number, silent = false) => {
    if (!silent) setFlowLoading(true);
    fetch(`/api/financials/accounts/${id}/flow`)
      .then(res => res.json())
      .then(data => {
        setFlowRows(data.rows || []);
        setFlowBackfill(data.backfill || null);
        setFlowLoading(false);
      })
      .catch(() => setFlowLoading(false));
  };
  const handleFlowBackfill = async (force = false) => {
    await fetch('/api/financials/flow/backfill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force }),
    });
    if (flowAccountId != null) fetchFlowRows(flowAccountId);
    fetchFlowAccounts();
  };
  const handleFlowRefreshDay = async (date: string) => {
    if (!date || flowAccountId == null || flowRefreshing) return;
    setFlowRefreshing(true);
    setFlowRefreshMsg(null);
    try {
      const res = await fetch('/api/financials/flow/refresh-day', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date }),
      });
      const data = await res.json();
      if (!res.ok) { setFlowRefreshMsg('更新失敗，請稍後再試'); return; }
      if (data.status === 'stored') {
        setFlowRefreshMsg(`已更新 ${date}`);
        fetchFlowRows(flowAccountId, true);
        fetchFlowAccounts();
      } else if (data.status === 'nodata') {
        setFlowRefreshMsg('該日無交易資料');
      } else {
        setFlowRefreshMsg('更新失敗，請稍後再試');
      }
    } catch {
      setFlowRefreshMsg('更新失敗，請稍後再試');
    } finally {
      setFlowRefreshing(false);
    }
  };
  // 從水位維護的股票展開區點進來
  const openFlowFor = (accountId: number) => {
    fetchFlowAccounts();
    setFlowAccountId(accountId);
    setActiveTab('flow');
  };
  useEffect(() => {
    if (activeTab === 'flow' && flowAccounts.length === 0) fetchFlowAccounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);
  useEffect(() => {
    if (activeTab !== 'flow' || flowAccountId == null) return;
    setFlowRefreshDate('');
    setFlowRefreshMsg(null);
    fetchFlowRows(flowAccountId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, flowAccountId]);
  // 背景補抓進行中時每 10 秒輪詢，直到有資料或補抓結束
  useEffect(() => {
    if (activeTab !== 'flow' || !flowBackfill?.running || flowAccountId == null) return;
    const t = setInterval(() => fetchFlowRows(flowAccountId, true), 10000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, flowBackfill?.running, flowAccountId]);

  // 帳戶載入後，預抓各股票的未確認告警（列上徽章用）
  useEffect(() => {
    accounts.forEach(a => {
      if (a.subtype === 'stock' && a.ticker && alertsCache[a.id] === undefined) fetchAlerts(a.id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts]);

  const handleSellShares = async (acc: FinancialAccount) => {
    const qty = Number(sellQty);
    const price = Number(sellPrice);
    if (!qty || qty <= 0) { alert('請輸入賣出股數'); return; }
    if (qty > Number(acc.shares || 0)) { alert(`持有僅 ${Number(acc.shares || 0).toLocaleString('zh-TW')} 股`); return; }
    if (!Number.isFinite(price) || price < 0) { alert('請輸入賣出單價'); return; }
    try {
      const res = await fetch(`/api/financials/accounts/${acc.id}/sell-shares`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shares: qty, price })
      });
      if (res.ok) {
        setSellingSharesId(null);
        setSellQty('');
        setSellPrice('');
        fetchAccounts();
        fetchRealized(acc.id);
      } else {
        const data = await res.json().catch(() => ({}));
        alert('賣出失敗：' + (data.error || res.statusText));
      }
    } catch (err: any) {
      alert('賣出請求失敗: ' + err.message);
    }
  };

  const handleSaveBalances = async () => {
    // 自動股票的水位由排程維護，批次儲存時排除
    const autoIds = new Set(accounts.filter(a => a.subtype === 'stock' && a.ticker).map(a => a.id));
    const balancePayload = Object.entries(editBalances)
      .filter(([id]) => !autoIds.has(parseInt(id, 10)))
      .map(([id, balance]) => ({
        id: parseInt(id, 10),
        balance: Number(balance)
      }));
    try {
      const res = await fetch('/api/financials/accounts/batch/balances', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ balances: balancePayload })
      });
      if (res.ok) {
        alert('資產部位餘額已成功更新！');
        fetchAccounts();
      } else {
        alert('更新失敗');
      }
    } catch (err: any) {
      alert('更新請求失敗: ' + err.message);
    }
  };

  // Account CRUD
  const handleOpenAccountModal = (acc?: FinancialAccount) => {
    if (acc) {
      setAccEditingId(acc.id);
      setAccName(acc.name);
      setAccInstitution(acc.institution);
      setAccType(acc.type);
      setAccSubtype(acc.subtype);
      setAccBalance(acc.balance.toString());
      setAccCurrency(acc.currency);
      setAccMonthlyPayment(acc.monthly_payment.toString());
      setAccInterestRate(acc.interest_rate.toString());
      setAccTicker(acc.ticker || '');
      setAccShares(acc.shares ? acc.shares.toString() : '');
      setAccCostPrice(acc.cost_price ? acc.cost_price.toString() : '');
      setAccStopLoss(acc.stop_loss ? acc.stop_loss.toString() : '');
      setAccTargetPrice(acc.target_price ? acc.target_price.toString() : '');
      setAccTier(acc.tier || '');
    } else {
      setAccEditingId(null);
      setAccName('');
      setAccInstitution('');
      setAccType('asset');
      setAccSubtype('cash');
      setAccBalance('0');
      setAccCurrency('TWD');
      setAccMonthlyPayment('0');
      setAccInterestRate('0');
      setAccTicker('');
      setAccShares('');
      setAccCostPrice('');
      setAccStopLoss('');
      setAccTargetPrice('');
      setAccTier('');
    }
    setIsAccountModalOpen(true);
  };

  const handleSaveAccount = async () => {
    const payload = {
      name: accName,
      institution: accInstitution,
      type: accType,
      subtype: accSubtype,
      balance: Number(accBalance) || 0,
      currency: accCurrency,
      monthly_payment: Number(accMonthlyPayment) || 0,
      interest_rate: Number(accInterestRate) || 0,
      ticker: accTicker.trim().toUpperCase(),
      shares: Number(accShares) || 0,
      cost_price: Number(accCostPrice) || 0,
      stop_loss: Number(accStopLoss) || 0,
      target_price: Number(accTargetPrice) || 0,
      tier: accTier
    };

    const method = accEditingId ? 'PUT' : 'POST';
    const endpoint = accEditingId ? `/api/financials/accounts/${accEditingId}` : '/api/financials/accounts';

    const res = await fetch(endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      setIsAccountModalOpen(false);
      fetchAccounts();
    } else {
      const data = await res.json();
      alert('Error: ' + data.error);
    }
  };

  const handleDeleteAccount = async (id: number) => {
    if (window.confirm('確定要刪除此帳戶部位嗎？')) {
      await fetch(`/api/financials/accounts/${id}`, { method: 'DELETE' });
      fetchAccounts();
    }
  };

  // Demand CRUD
  const handleAddDemand = async () => {
    if (!demandDesc.trim() || !demandAmount || !demandDueDate) return;
    const res = await fetch('/api/financials/demands', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: demandDesc.trim(),
        amount: Number(demandAmount),
        due_date: demandDueDate
      })
    });
    if (res.ok) {
      setDemandDesc('');
      setDemandAmount('');
      setDemandDueDate('');
      fetchDemands();
    } else {
      alert('新增失敗');
    }
  };

  const handleDeleteDemand = async (id: number) => {
    await fetch(`/api/financials/demands/${id}`, { method: 'DELETE' });
    fetchDemands();
  };

  // Scraper CRUD
  const handleOpenScraperModal = (page?: TrackedPage) => {
    if (page) {
      setScrapEditingId(page.id);
      setScrapUrl(page.url);
      setScrapName(page.name || '');
      setScrapPrompt(page.prompt);
      setScrapCron(page.cron_expression || '');
      setScrapCategory(page.category || 'Finance');
    } else {
      setScrapEditingId(null);
      setScrapUrl('');
      setScrapName('');
      setScrapPrompt('');
      setScrapCron('');
      setScrapCategory('Finance');
    }
    setIsScraperModalOpen(true);
  };

  const handleSaveScraper = async () => {
    if (!scrapUrl.trim()) return;
    const method = scrapEditingId ? 'PUT' : 'POST';
    const endpoint = scrapEditingId ? `/api/pages/${scrapEditingId}` : '/api/pages';

    const res = await fetch(endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: scrapName.trim(),
        url: scrapUrl.trim(),
        prompt: scrapPrompt.trim(),
        cron_expression: scrapCron.trim(),
        category: scrapCategory.trim()
      })
    });

    if (res.ok) {
      setIsScraperModalOpen(false);
      fetchPages();
    } else {
      const data = await res.json();
      alert('Error: ' + data.error);
    }
  };

  const handleDeleteScraper = async (id: number) => {
    if (window.confirm('確定要刪除此追蹤網頁嗎？')) {
      await fetch(`/api/pages/${id}`, { method: 'DELETE' });
      fetchPages();
    }
  };

  const handleManualCrawl = async (id: number) => {
    // 白名單動作：單頁重跑爬取（執行開關關著時按鈕已停用）
    await handleAgentAction('rerun_page_crawl', { page_id: id }, () => {
      alert('爬蟲工作已送出，請稍後查看分析結果！');
      setTimeout(fetchResults, 3000);
    });
  };

  // Scraper results filter
  const scraperGroups = Array.from(new Set(results.map(r => r.name || r.url)));
  const scraperCurrentTab = scraperFilterTab && scraperGroups.includes(scraperFilterTab) 
    ? scraperFilterTab 
    : (scraperGroups.length > 0 ? scraperGroups[0] : '');
  const filteredScraperResults = results.filter(r => (r.name || r.url) === scraperCurrentTab);

  return (
    <div className="app-container">
      {/* Sidebar / Left Navigation */}
      <aside className="app-sidebar glass-panel">
        <div className="sidebar-logo">
          <span className="logo-icon">⚖️</span>
          <h2>AI 理財管理工具</h2>
        </div>
        <nav className="sidebar-nav">
          <button 
            className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            📊 總覽與 AI 診斷
          </button>
          <button 
            className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            🛠️ 設定
          </button>
          <button 
            className={`nav-item ${activeTab === 'maintenance' ? 'active' : ''}`}
            onClick={() => setActiveTab('maintenance')}
          >
            ⚙️ 帳戶水位維護
          </button>
          <button
            className={`nav-item ${activeTab === 'flow' ? 'active' : ''}`}
            onClick={() => setActiveTab('flow')}
          >
            🏦 法人分析
          </button>
          <button 
            className={`nav-item ${activeTab === 'demands' ? 'active' : ''}`}
            onClick={() => setActiveTab('demands')}
          >
            💧 每日現金需求
          </button>
          <button 
            className={`nav-item ${activeTab === 'scraper' ? 'active' : ''}`}
            onClick={() => setActiveTab('scraper')}
          >
            🔍 網頁追蹤監控
          </button>
          <button
            className="nav-item"
            onClick={handleLogout}
            title="登出 WebTracker"
          >
            🚪 登出
          </button>
        </nav>
      </aside>

      {/* Main Content Area */}
      <main className="app-main-content">
        
        {/* TAB 1: DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="tab-pane animate-fade-in v1-dash">
            {/* 問候 */}
            <div className="v1-greet">{v1DateStr} · {v1Greeting}，Dylan</div>

            {/* Hero：主指標 + 走勢 */}
            <div className="v1-hero glass-panel">
              <span className="v1-label">{HERO_META[heroMetric].label}</span>
              <h2 className="v1-big num">${heroValue.toLocaleString('zh-TW')}</h2>
              {heroDelta && (
                <div>
                  <span className={`v1-delta ${heroDelta.up ? 'up' : 'down'}`}>
                    {heroDelta.up ? '▲' : '▼'} ${Math.abs(Math.round(heroDelta.amt)).toLocaleString('zh-TW')} ({heroDelta.up ? '+' : ''}{heroDelta.pct.toFixed(1)}%) 走勢區間
                  </span>
                </div>
              )}
              <div className="v1-chart">
                {chartData.length > 1 ? (
                  <ResponsiveContainer width="100%" height={140}>
                    <AreaChart data={chartData} margin={{ top: 10, right: 6, left: 6, bottom: 0 }}>
                      <defs>
                        <linearGradient id="v1HeroGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={HERO_META[heroMetric].color} stopOpacity={0.35} />
                          <stop offset="100%" stopColor={HERO_META[heroMetric].color} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis
                        dataKey="date"
                        tick={{ fill: 'rgba(255,255,255,0.35)', fontSize: 10 }}
                        tickLine={false}
                        axisLine={false}
                        minTickGap={70}
                        tickFormatter={(d: string) => d.slice(5).replace('-', '/')}
                      />
                      <YAxis hide domain={['auto', 'auto']} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '10px', color: '#f8fafc', fontSize: 12 }}
                        formatter={(value) => [`$${Number(value).toLocaleString('zh-TW')}`, '']}
                        labelFormatter={(d) => String(d ?? '')}
                      />
                      <Area
                        type="monotone"
                        dataKey={heroMetric}
                        stroke={HERO_META[heroMetric].color}
                        strokeWidth={2.5}
                        fill="url(#v1HeroGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="v1-chart-empty">累積更多歷史資料後顯示走勢</div>
                )}
              </div>
              <div className="v1-seg">
                {(['netWorth', 'liquidCash', 'investments'] as const).map(m => (
                  <button key={m} className={heroMetric === m ? 'on' : ''} onClick={() => setHeroMetric(m)}>
                    {{ netWorth: '淨資產', liquidCash: '現金', investments: '投資' }[m]}
                  </button>
                ))}
              </div>
            </div>

            {/* 橫滑小卡 */}
            <div className="v1-stats">
              <div className="v1-stat glass-panel" onClick={() => setHeroMetric('liquidCash')}>
                <span className="v1-label">流動現金</span>
                <div className="v1-stat-v num">${liquidCash.toLocaleString('zh-TW')}</div>
                <span className="v1-stat-s">現金 + 定存</span>
              </div>
              <div className="v1-stat glass-panel" onClick={() => setHeroMetric('investments')}>
                <span className="v1-label">投資部位</span>
                <div className="v1-stat-v num">${(stockAssets + currencyAssets).toLocaleString('zh-TW')}</div>
                <span className="v1-stat-s">股票 + 外幣</span>
              </div>
              <div className="v1-stat glass-panel" onClick={() => setActiveTab('demands')}>
                <span className="v1-label">待繳需求</span>
                <div className="v1-stat-v num">${totalUpcomingDemands.toLocaleString('zh-TW')}</div>
                <span className="v1-stat-s">{demands.length} 筆待處理 ›</span>
              </div>
            </div>

            {/* 流動性狀態 */}
            <div className={`v1-banner ${liquidCash < totalUpcomingDemands ? 'warn' : 'ok'}`}>
              <span>{liquidCash < totalUpcomingDemands ? '⚠️' : '✅'}</span>
              <span>
                {liquidCash < totalUpcomingDemands
                  ? <><strong>流動性不足</strong>：現金水位低於未來開支需求 ${totalUpcomingDemands.toLocaleString('zh-TW')}</>
                  : <><strong>流動性充裕</strong>：現金水位可覆蓋未來開支需求</>}
              </span>
            </div>

            {/* 我的帳戶 */}
            <div className="v1-sec">
              <div className="v1-sec-h">
                <h3>我的帳戶</h3>
                <span onClick={() => setActiveTab('maintenance')}>全部 {accounts.length} ›</span>
              </div>
              {accounts.slice(0, 6).map(a => {
                const st = ACCT_STYLE[a.subtype] || ACCT_STYLE.cash;
                return (
                  <div key={a.id} className="v1-row glass-panel" onClick={() => setActiveTab('maintenance')}>
                    <div className="v1-ic" style={{ background: st.bg }}>{st.icon}</div>
                    <div>
                      <div className="v1-row-n">{a.name}</div>
                      <div className="v1-row-d">{a.institution}</div>
                    </div>
                    <div className="v1-row-b num">${Number(a.balance).toLocaleString('zh-TW')}</div>
                    <div className="v1-chev">›</div>
                  </div>
                );
              })}
              {accounts.length === 0 && <p className="no-data-hint">尚未建立任何帳戶。</p>}
            </div>

            {/* 近期待繳 */}
            <div className="v1-sec">
              <div className="v1-sec-h">
                <h3>近期待繳</h3>
                <span onClick={() => setActiveTab('demands')}>全部 ›</span>
              </div>
              {sortedDemands.slice(0, 4).map(d => (
                <div key={d.id} className="v1-bill" onClick={() => setActiveTab('demands')}>
                  <span className="v1-dot" />
                  <span className="v1-bill-n">{d.description}</span>
                  <span className="v1-bill-amt num">${Number(d.amount).toLocaleString('zh-TW')}</span>
                  <span className="v1-bill-due">{d.due_date.substring(0, 10).slice(5).replace('-', '/')}</span>
                </div>
              ))}
              {demands.length === 0 && <p className="no-data-hint">目前無登記未來開支需求。</p>}
            </div>

            {/* AI 診斷（收合） */}
            <div className="v1-sec">
              <div className="v1-sec-h">
                <h3>⚡ AI 理財診斷</h3>
                <button
                  className="btn btn-primary btn-spark v1-gen-btn"
                  onClick={handleGenerateAdvisor}
                  disabled={isAdvisorLoading || !!agentDisabledReason}
                  title={agentDisabledReason || ''}
                >
                  {isAdvisorLoading ? '分析中...' : '生成建議'}
                </button>
              </div>
              {reports.length > 0 ? (
                <details className="v1-details glass-panel">
                  <summary>最新報告 · {formatDateTime(reports[0].created_at)}</summary>
                  <div className="markdown-body select-text">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {reports[0].analysis}
                    </ReactMarkdown>
                  </div>
                </details>
              ) : (
                <p className="no-data-hint">尚無診斷報告，點擊「生成建議」讓 AI 分析您的財務水位。</p>
              )}
              {reports.length > 1 && (
                <details className="v1-details glass-panel">
                  <summary>歷史紀錄（{reports.length - 1}）</summary>
                  {reports.slice(1, 6).map(rep => (
                    <details key={rep.id} className="v1-details-inner">
                      <summary>{formatDateTime(rep.created_at)}</summary>
                      <div className="markdown-body select-text">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {rep.analysis}
                        </ReactMarkdown>
                      </div>
                    </details>
                  ))}
                </details>
              )}
            </div>
          </div>
        )}

        {/* TAB: SETTINGS */}
        {activeTab === 'settings' && (
          <div className="tab-pane animate-fade-in v1-dash">
            <div className="v1-maint-head">
              <h1>🛠️ 設定</h1>
              <p>Agent 總開關、白名單、最高權限與紙上交易設定。</p>
            </div>

            {/* Agent 總開關與白名單 */}
            <div className="v1-sec">
              <div className="v1-sec-h">
                <h3>🤖 Agent 總開關與白名單</h3>
                <button
                  className="btn btn-secondary"
                  onClick={handleAgentHealthCheck}
                  disabled={isHealthChecking}
                >
                  {isHealthChecking ? '健檢中…' : '🩺 立即健檢'}
                </button>
              </div>
              {agentSettings ? (
                <>
                  {AGENT_SETTING_META.map(m => (
                    <div key={m.key} className="v1-stock-row">
                      <span className="v1-label">{m.label}<span className="agent-setting-desc">（{m.desc}）</span></span>
                      <button
                        className={`btn ${agentSettings[m.key] ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => handleToggleAgentSetting(m.key, !agentSettings[m.key])}
                      >
                        {agentSettings[m.key] ? '開' : '關'}
                      </button>
                    </div>
                  ))}
                  {agentDisabledReason && (
                    <p className="no-data-hint">⚠️ 白名單動作已停用：{agentDisabledReason}</p>
                  )}
                  <p className="no-data-hint">白名單動作（人點一次、只做一次）：確認告警、重跑 SEPA 體檢、單檔重抓 Yahoo 股價、單頁重跑爬取、產生 advisor 報告。改停損／目標價／分級／成本／股數、靜音或刪除告警、改網址或排程、交易等動作 agent 永遠不做。</p>
                  {/* D 級最高權限（動錢／改關鍵設定／對外下單） */}
                  <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', marginTop: 12, paddingTop: 12 }}>
                    <h4 style={{ margin: '0 0 8px' }}>🔒 最高權限級（D 級）</h4>
                    {highPrivilegeDisabledReason && (
                      <p className="no-data-hint">⚠️ D 級動作已停用：{highPrivilegeDisabledReason}</p>
                    )}
                    <p className="no-data-hint">動錢、改關鍵設定都在這裡（第 1 階段只接 mock，不會真的轉帳、付款或換匯）；對外下單已升級為紙上交易（下方表單），模擬成交、不會真的下單；每筆都要在確認框點頭才執行。</p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
                      <span className="v1-label">單筆上限 $</span>
                      <input type="number" min="0" inputMode="decimal" className="url-input" style={{ width: 120 }} placeholder={String(agentSettings.agent_money_cap_single ?? 0)} value={capSingleInput} onChange={e => setCapSingleInput(e.target.value)} />
                      <button className="btn btn-secondary" onClick={() => handleUpdateMoneyCap('agent_money_cap_single', '單筆上限', capSingleInput)}>設定單筆上限</button>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
                      <span className="v1-label">每日上限 $</span>
                      <input type="number" min="0" inputMode="decimal" className="url-input" style={{ width: 120 }} placeholder={String(agentSettings.agent_money_cap_daily ?? 0)} value={capDailyInput} onChange={e => setCapDailyInput(e.target.value)} />
                      <button className="btn btn-secondary" onClick={() => handleUpdateMoneyCap('agent_money_cap_daily', '每日上限', capDailyInput)}>設定每日上限</button>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                      <input type="number" min="0" inputMode="decimal" className="url-input" style={{ width: 140 }} placeholder="金額（必填）" value={hpAmount} onChange={e => setHpAmount(e.target.value)} />
                      <input type="text" className="url-input" style={{ flex: 1, minWidth: 160 }} placeholder="對象（例如：測試對象）" value={hpTarget} onChange={e => setHpTarget(e.target.value)} />
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {HIGH_PRIVILEGE_META.map(m => (
                        <button
                          key={m.key}
                          className="btn btn-primary"
                          disabled={isHpRunning || !!highPrivilegeDisabledReason || !hpAmount || Number(hpAmount) <= 0}
                          title={highPrivilegeDisabledReason || m.desc}
                          onClick={() => handleHighPrivilegeAction(m.key, m.label)}
                        >
                          {m.label}
                        </button>
                      ))}
                      <button className="btn btn-secondary" disabled title="目前沒有開放以最高權限修改的設定">改關鍵設定（未開放）</button>
                    </div>
                    <p className="no-data-hint">目前單筆上限 ${Number(agentSettings.agent_money_cap_single ?? 0)}、每日上限 ${Number(agentSettings.agent_money_cap_daily ?? 0)}（0＝一律擋下）。改上限本身也要二次確認。</p>
                    {/* 第 3a 階段：紙上下單（模擬成交，不會真的下單） */}
                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', marginTop: 12, paddingTop: 12 }}>
                      <h4 style={{ margin: '0 0 8px' }}>📈 紙上下單（模擬成交，不會真的下單）</h4>
                      <p className="no-data-hint">流程照真的跑：D 級閘門＋逐筆確認＋單筆／每日上限；只在美股一般交易時段（週一至週五 09:30–16:00 美東時間）接受；只開放持倉標的；成交價用 Yahoo 現價模擬，不改持倉、不碰真錢。</p>
                      {allowedTickers.length === 0 ? (
                        <p className="no-data-hint">目前沒有持倉標的，請先新增持倉再紙上下單。</p>
                      ) : (
                        <>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                            <select className="url-input" style={{ width: 130 }} value={poEffectiveTicker} onChange={e => setPoTicker(e.target.value)} title="標的（只開放持倉標的）">
                              {allowedTickers.map(t => (<option key={t} value={t}>{t}</option>))}
                            </select>
                            <select className="url-input" style={{ width: 100 }} value={poSide} onChange={e => setPoSide(e.target.value)} title="買賣方向">
                              <option value="BUY">買進</option>
                              <option value="SELL">賣出</option>
                            </select>
                            <input type="number" min="1" step="1" inputMode="numeric" className="url-input" style={{ width: 120 }} placeholder="數量（股）" value={poQuantity} onChange={e => setPoQuantity(e.target.value)} />
                            <select className="url-input" style={{ width: 100 }} value={poOrderType} onChange={e => setPoOrderType(e.target.value)} title="價格類型">
                              <option value="MARKET">市價</option>
                              <option value="LIMIT">限價</option>
                            </select>
                            {poOrderType === 'LIMIT' && (
                              <input type="number" min="0" inputMode="decimal" className="url-input" style={{ width: 120 }} placeholder="限價" value={poLimitPrice} onChange={e => setPoLimitPrice(e.target.value)} />
                            )}
                            <select className="url-input" style={{ width: 130 }} value={poDuration} onChange={e => setPoDuration(e.target.value)} title="有效期">
                              <option value="DAY">當日有效</option>
                              <option value="GTC">長期有效</option>
                            </select>
                          </div>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                            <button
                              className="btn btn-primary"
                              disabled={isHpRunning || !!highPrivilegeDisabledReason || !Number.isInteger(Number(poQuantity)) || Number(poQuantity) <= 0 || (poOrderType === 'LIMIT' && !(Number(poLimitPrice) > 0))}
                              title={highPrivilegeDisabledReason || '紙上下單：模擬成交，不會真的下單'}
                              onClick={handlePaperOrder}
                            >
                              紙上下單
                            </button>
                            <span className="no-data-hint">預估總金額：{poEstNotional != null ? `${poCurLabel}${poEstNotional.toLocaleString('zh-TW')}` : '未知（市價單以下單時 Yahoo 現價計）'}</span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <p className="no-data-hint">Agent 設定載入中…</p>
              )}
              {agentAudit.length > 0 && (
                <details className="v1-details glass-panel">
                  <summary>稽核紀錄（最新 {agentAudit.length} 筆）</summary>
                  {agentAudit.map(log => (
                    <div key={log.id} className="agent-audit-row">
                      <span className="num">{formatDateTime(log.created_at)}</span>
                      <span>{HIGH_PRIVILEGE_ACTIONS.includes(log.action_type) ? <span className="agent-audit-dtag">D 級</span> : null}{log.action_type}</span>
                      <span>{log.result}</span>
                      <span>{log.approved_by || '—'}</span>
                      <span>{log.output_summary}</span>
                    </div>
                  ))}
                </details>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: MAINTENANCE */}
        {activeTab === 'maintenance' && (
          <div className="tab-pane animate-fade-in v1-dash">
            <div className="v1-maint-head">
              <h1>帳戶水位維護</h1>
              <p>點選帳戶展開，快速調整水位餘額。</p>
            </div>

            {/* 總覽小卡（點總資產展開類型分組） */}
            <div className="v1-stats">
              <div
                className={`v1-stat glass-panel${showAssetBreakdown ? ' active' : ''}`}
                onClick={() => setShowAssetBreakdown(v => !v)}
              >
                <span className="v1-label">總資產</span>
                <div className="v1-stat-v num" style={{ color: '#34d399' }}>${totalAssets.toLocaleString('zh-TW')}</div>
                <div className="v1-stat-s">{showAssetBreakdown ? '收合分組 ▴' : '點我展開分組 ▾'}</div>
              </div>
              <div className="v1-stat glass-panel">
                <span className="v1-label">總負債</span>
                <div className="v1-stat-v num" style={{ color: '#f87171' }}>${totalLiabilities.toLocaleString('zh-TW')}</div>
              </div>
              <div className="v1-stat glass-panel">
                <span className="v1-label">淨資產</span>
                <div className="v1-stat-v num">${netWorth.toLocaleString('zh-TW')}</div>
              </div>
            </div>

            {/* 資產類型分組（點類型篩選，再點取消） */}
            {showAssetBreakdown && (
              <div className="v1-breakdown glass-panel">
                {assetSubtypeTotals.map(({ subtype, total, count }) => (
                  <div
                    key={subtype}
                    className={`v1-breakdown-row${assetSubtypeFilter === subtype ? ' sel' : ''}`}
                    onClick={() => setAssetSubtypeFilter(f => (f === subtype ? null : subtype))}
                  >
                    <span>{ACCT_STYLE[subtype]?.icon} {SUBTYPE_LABEL[subtype] || subtype}（{count}）</span>
                    <span className="num v1-breakdown-amt">${total.toLocaleString('zh-TW')}</span>
                  </div>
                ))}
              </div>
            )}

            {/* 分級部位總覽 */}
            {(() => {
              const stockAccs = accounts.filter(a => a.type === 'asset' && a.subtype === 'stock');
              if (stockAccs.length === 0) return null;
              const sumOf = (list: FinancialAccount[]) => list.reduce((s, a) => s + Number(a.balance), 0);
              const pctOf = (v: number) => (totalAssets > 0 ? (v / totalAssets) * 100 : 0);
              const cashList = accounts.filter(a => a.type === 'asset' && a.subtype === 'cash');
              const rows: { key: string; label: string; list: FinancialAccount[]; color: string; cap?: number; capLabel?: string; note?: string; noteWarn?: boolean }[] = [
                { key: 't1', label: '第一級', list: stockAccs.filter(a => a.tier === 't1'), color: '#6366f1', cap: 70, capLabel: '上限 70%' },
                { key: 't2', label: '第二級', list: stockAccs.filter(a => a.tier === 't2'), color: '#10b981' },
                { key: 'trial', label: '試單', list: stockAccs.filter(a => a.tier === 'trial'), color: '#38bdf8' },
                { key: 'unset', label: '未分級', list: stockAccs.filter(a => !a.tier), color: '#64748b' },
              ];
              const t1 = rows[0];
              const t1Pct = pctOf(sumOf(t1.list));
              if (t1.list.length > 0 && t1Pct > 70) { t1.note = `⚠️ 超過 70% 上限 ${(t1Pct - 70).toFixed(0)} 個百分點`; t1.noteWarn = true; t1.color = '#f59e0b'; }
              if (rows[1].list.length === 0) rows[1].note = '尚無部位（目標 20–30%，等領導股買點）';
              if (rows[2].list.length === 0) rows[2].note = '尚無部位';
              const cashVal = sumOf(cashList);
              const cashPct = pctOf(cashVal);
              const cashNote = cashPct < 10 ? '⚠️ 低於平時 10% 目標' : undefined;
              const renderRow = (label: string, list: FinancialAccount[], value: number, color: string, cap?: number, capLabel?: string, note?: string, noteWarn?: boolean) => {
                const pct = pctOf(value);
                return (
                  <div className="v1-tier" key={label}>
                    <div className="v1-tier-head">
                      <span className="v1-tier-name">{label}{list.length > 0 && <span className="v1-tier-names">{list.map(a => a.name).join('、')}</span>}</span>
                      <span className="num v1-tier-amt">${Math.round(value).toLocaleString('zh-TW')}<span className="v1-tier-pct">{pct.toFixed(1)}%</span></span>
                    </div>
                    <div className={`v1-tier-barwrap${cap ? ' has-cap' : ''}`}>
                      <div className="v1-tier-bar" style={{ width: `${Math.min(100, pct)}%`, background: color }} />
                      {cap && <div className="v1-tier-cap" style={{ left: `${cap}%` }} />}
                      {cap && capLabel && <div className="v1-tier-caplab" style={{ left: `${cap}%` }}>{capLabel}</div>}
                    </div>
                    {note && <div className={`v1-tier-note${noteWarn ? ' warn' : ''}`}>{note}</div>}
                  </div>
                );
              };
              return (
                <div className="v1-tier-panel glass-panel">
                  <h3>📊 分級部位總覽</h3>
                  {rows.map(r => renderRow(r.label, r.list, sumOf(r.list), r.color, r.cap, r.capLabel, r.note, r.noteWarn))}
                  {renderRow('現金', cashList, cashVal, '#a855f7', 10, '目標 10%', cashNote, !!cashNote)}
                </div>
              );
            })()}

            <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
              <button className="btn btn-secondary v1-add-btn" style={{ marginTop: 0, flex: 1 }} onClick={() => handleOpenAccountModal()}>
                ➕ 新增帳戶部位
              </button>
              <button className="btn btn-secondary" style={{ borderRadius: '16px', padding: '0 18px', fontSize: '14px', whiteSpace: 'nowrap' }} onClick={handleRefreshStocks} disabled={isRefreshingStocks}>
                {isRefreshingStocks ? '⏳ 更新中' : '🔄 股價更新'}
              </button>
            </div>

            {/* 資產 / 負債分組 */}
            {([['asset', '💰 資產'], ['liability', '💳 負債']] as const).map(([type, title]) => {
              const list = accounts.filter(a => a.type === type && (type !== 'asset' || !assetSubtypeFilter || a.subtype === assetSubtypeFilter));
              if (list.length === 0) return null;
              return (
                <div className="v1-sec" key={type}>
                  <div className="v1-sec-h">
                    <h3>{title}（{list.length}）{type === 'asset' && assetSubtypeFilter && (
                      <span className="v1-filter-tag"> · 篩選：{SUBTYPE_LABEL[assetSubtypeFilter]}</span>
                    )}</h3>
                  </div>
                  {type === 'asset' && assetSubtypeFilter === 'stock' && (
                    <div className="v1-sepa-bar">
                      <span>📋 已選 {list.length} 檔股票</span>
                      <button className="btn btn-primary" disabled={isSepaCheckingAll || !!agentDisabledReason} title={agentDisabledReason || ''} onClick={handleSepaCheckAll}>
                        {isSepaCheckingAll ? '體檢中…' : '📋 全部體檢'}
                      </button>
                    </div>
                  )}
                  {list.map(acc => {
                    const st = ACCT_STYLE[acc.subtype] || ACCT_STYLE.cash;
                    const cur = editBalances[acc.id] !== undefined ? editBalances[acc.id] : acc.balance;
                    const dirty = Number(cur) !== Number(acc.balance);
                    const expanded = expandedAccId === acc.id;
                    // 自動股票：成本手動設、現價每小時抓；損益 = 市值 - 成本總額
                    const isAutoStock = acc.subtype === 'stock' && !!acc.ticker;
                    const stockCost = Number(acc.cost_price || 0) * Number(acc.shares || 0);
                    const stockPnl = Number(acc.balance) - stockCost;
                    const stockPnlPct = stockCost > 0 ? (stockPnl / stockCost) * 100 : 0;
                    return (
                      <div key={acc.id} className={`v1-mrow glass-panel${expanded ? ' open' : ''}${dirty ? ' dirty' : ''}`}>
                        <div className="v1-mrow-head" onClick={() => {
                          const next = expanded ? null : acc.id;
                          setExpandedAccId(next);
                          if (next != null && acc.subtype === 'stock' && acc.ticker) { fetchRealized(acc.id); fetchAlerts(acc.id); fetchSepa(acc.id); }
                        }}>
                          <div className="v1-ic" style={{ background: st.bg }}>{st.icon}</div>
                          <div className="v1-mrow-info">
                            <div className="v1-row-n">{acc.name}{dirty && <span className="v1-dirty-dot" />}</div>
                            <div className="v1-row-d">{acc.institution} · {SUBTYPE_LABEL[acc.subtype] || acc.subtype}{acc.currency !== 'TWD' ? ` · ${acc.currency}` : ''}{isAutoStock && stockCost > 0 && (
                              <span className={stockPnl >= 0 ? 'pnl-up' : 'pnl-down'}> · 損益 {stockPnl >= 0 ? '+' : ''}{stockPnlPct.toFixed(1)}%</span>
                            )}{isAutoStock && alertsCache[acc.id] && alertsCache[acc.id].unacknowledged > 0 && (
                              <span className="v1-alert-badge"> · ⚠️ {alertsCache[acc.id].unacknowledged} 則告警</span>
                            )}</div>
                          </div>
                          <div className={`v1-row-b num${dirty ? ' dirty-val' : ''}`}>${Number(cur).toLocaleString('zh-TW')}</div>
                          <div className={`v1-chev${expanded ? ' rot' : ''}`}>›</div>
                        </div>
                        {expanded && (
                          <div className="v1-mrow-body">
                            {isAutoStock ? (
                              <>
                                <div className="v1-stock-info">
                                  <div className="v1-stock-row">
                                    <span className="v1-label">現價（Yahoo）</span>
                                    <span className="num">${Number(acc.last_price || 0).toLocaleString('zh-TW')}</span>
                                  </div>
                                  <div className="v1-stock-row">
                                    <span className="v1-label">持有股數</span>
                                    <span className="num">{Number(acc.shares || 0).toLocaleString('zh-TW')} 股</span>
                                  </div>
                                  <div className="v1-stock-row">
                                    <span className="v1-label">每股成本</span>
                                    <span className="num">${Number(acc.cost_price || 0).toLocaleString('zh-TW')}</span>
                                  </div>
                                  <div className="v1-stock-row">
                                    <span className="v1-label">成本總額</span>
                                    <span className="num">${Math.round(Number(acc.cost_price || 0) * Number(acc.shares || 0)).toLocaleString('zh-TW')}</span>
                                  </div>
                                  <div className="v1-stock-row total">
                                    <span className="v1-label">損益</span>
                                    <span className={`num ${stockPnl >= 0 ? 'pnl-up' : 'pnl-down'}`}>
                                      {stockPnl >= 0 ? '+' : ''}${Math.round(stockPnl).toLocaleString('zh-TW')}（{stockPnlPct >= 0 ? '+' : ''}{stockPnlPct.toFixed(1)}%）
                                    </span>
                                  </div>
                                </div>
                                <p className="v1-auto-note">💡 市值每小時自動從 Yahoo 更新；成本請用 ✏️ 編輯。</p>
                                <div className="v1-stock-row">
                                  <span className="v1-label">🔄 現價重抓</span>
                                  <button
                                    className="btn btn-secondary"
                                    disabled={refetchingId === acc.id || !!agentDisabledReason}
                                    title={agentDisabledReason || ''}
                                    onClick={() => handleRefetchOneStock(acc)}
                                  >
                                    {refetchingId === acc.id ? '重抓中…' : '單檔重抓 Yahoo 股價'}
                                  </button>
                                </div>
                                {(Number(acc.stop_loss) > 0 || Number(acc.target_price) > 0) && (
                                  <div className="v1-stock-row">
                                    <span className="v1-label">🔔 告警設定</span>
                                    <span className="v1-alert-cfg">
                                      {Number(acc.stop_loss) > 0 && <span>停損 ${Number(acc.stop_loss).toLocaleString('zh-TW')}</span>}
                                      {Number(acc.target_price) > 0 && <span>目標 ${Number(acc.target_price).toLocaleString('zh-TW')}</span>}
                                    </span>
                                  </div>
                                )}
                                {alertsCache[acc.id] && alertsCache[acc.id].alerts.filter(a => !a.acknowledged).length > 0 && (
                                  <div className="v1-alerts">
                                    {alertsCache[acc.id].alerts.filter(a => !a.acknowledged).map(a => (
                                      <div key={a.id}>
                                        <div className={`v1-alert-row ${a.alert_type}`}>
                                          <span>
                                            {(ALERT_LABEL[a.alert_type]?.icon || '🔔') + ' ' + (ALERT_LABEL[a.alert_type]?.text || a.alert_type)}
                                            {' '}${Number(a.threshold).toLocaleString('zh-TW')}
                                            （觸發價 ${Number(a.price_at_trigger).toLocaleString('zh-TW')}）
                                          </span>
                                          <button className="btn btn-secondary v1-alert-ack" disabled={!!agentDisabledReason} title={agentDisabledReason || ''} onClick={() => handleAcknowledgeAlert(acc.id, a.id)}>知道了</button>
                                        </div>
                                        {a.diagnosis_status === 'done' && a.diagnosis && (
                                          <div className="v1-alert-diagnosis">🤖 {a.diagnosis}</div>
                                        )}
                                        {a.diagnosis_status === 'missing' && (
                                          <div className="v1-alert-diagnosis">🤖 診斷缺件（Ollama 異常）</div>
                                        )}
                                        {a.diagnosis_status === 'stale' && (
                                          <div className="v1-alert-diagnosis">🤖 資料過期，未產生診斷</div>
                                        )}
                                        {a.diagnosis_status === 'cancelled' && (
                                          <div className="v1-alert-diagnosis">🤖 診斷已取消（執行中開關被關閉）</div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {sepaCache[acc.id] && sepaCache[acc.id].checked ? (
                                  <div className="v1-sepa">
                                    {(() => {
                                      const sepa = sepaCache[acc.id];
                                      const v = sepaVerdict(sepa, Number(acc.cost_price || 0), acc.tier || '');
                                      if (!v) return null;
                                      const d = sepa.decision;
                                      const checkDay = String(sepa.check_date).slice(0, 10);
                                      const applies = d && d.verdict_key === v.key && (d.decision !== 'later' || String(d.check_date).slice(0, 10) === checkDay);
                                      if (applies) {
                                        const label = d.decision === 'hold' ? `暫緩${v.action}` : d.decision === 'done' ? `已執行${v.action}` : '之後再說';
                                        return (
                                          <div>
                                            <div className="v1-sepa-verdict decided"><span>✓ 已決定：{label}</span></div>
                                            <div className="v1-decision-meta">決定日期 {String(d.decided_at).slice(0, 10)} · 訊號：{v.text} · 體檢照跑，訊號改變才重新提醒</div>
                                            <div className="v1-decision-change" onClick={() => handleClearSepaDecision(acc)}>更改決定 ›</div>
                                          </div>
                                        );
                                      }
                                      const actionable = v.tone === 'danger' || v.tone === 'warn' || v.tone === 'hot';
                                      return (
                                        <div>
                                          <div className={`v1-sepa-verdict ${v.tone}`}><span>{v.icon} {v.text}</span></div>
                                          {actionable && (
                                            <div className="v1-decision">
                                              <div className="v1-label">你的決定：</div>
                                              <div className="v1-decision-opts">
                                                <button className="btn btn-secondary" onClick={() => handleSepaDecision(acc, v.key, 'hold', checkDay)}>暫緩不動</button>
                                                <button className="btn btn-secondary" onClick={() => handleSepaDecision(acc, v.key, 'done', checkDay)}>已執行</button>
                                                <button className="btn btn-secondary" onClick={() => handleSepaDecision(acc, v.key, 'later', checkDay)}>之後再說</button>
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })()}
                                    <div className="v1-stock-row total">
                                      <span className="v1-label">📋 SEPA 體檢（{sepaCache[acc.id].check_date?.slice(0, 10)}）</span>
                                      <span className={`v1-sepa-score ${sepaCache[acc.id].score >= 7 ? 'pnl-up' : sepaCache[acc.id].score >= 5 ? 'v1-sepa-mid' : 'pnl-down'}`}>
                                        {sepaCache[acc.id].score}/8
                                      </span>
                                    </div>
                                    <div className="v1-sepa-grid">
                                      {SEPA_TEMPLATE_LABELS.map((label, i) => {
                                        const key = `t${i + 1}`;
                                        const val = sepaCache[acc.id].template[key];
                                        return (
                                          <div key={key} className="v1-sepa-item">
                                            <span className={val === true ? 'pnl-up' : val === false ? 'pnl-down' : ''}>
                                              {val === true ? '✅' : val === false ? '❌' : '—'}
                                            </span>
                                            <span>{label}</span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                    <div className="v1-sepa-ma">
                                      <span>50日 {fmtNum(sepaCache[acc.id].ma50)}</span>
                                      <span>150日 {fmtNum(sepaCache[acc.id].ma150)}</span>
                                      <span>200日 {fmtNum(sepaCache[acc.id].ma200)}</span>
                                      <span>10週 {fmtNum(sepaCache[acc.id].wma10)}</span>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="v1-sepa-empty">
                                    <span className="v1-label">📋 尚未執行 SEPA 體檢</span>
                                    <button
                                      className="btn btn-secondary"
                                      disabled={sepaCheckingId === acc.id || !!agentDisabledReason}
                                      title={agentDisabledReason || ''}
                                      onClick={() => handleSepaCheckNow(acc)}
                                    >
                                      {sepaCheckingId === acc.id ? '體檢中…' : '📋 立即體檢'}
                                    </button>
                                  </div>
                                )}
                                <div className="v1-flow-entry" onClick={() => openFlowFor(acc.id)}>
                                  📊 法人分析：外資・投信・自營商買賣超趨勢 ›
                                </div>
                                {realizedCache[acc.id] && realizedCache[acc.id].count > 0 && (
                                  <div className="v1-stock-row total">
                                    <span className="v1-label">已實現損益（{realizedCache[acc.id].count} 筆）</span>
                                    <span className={`num ${realizedCache[acc.id].total_realized >= 0 ? 'pnl-up' : 'pnl-down'}`}>
                                      {realizedCache[acc.id].total_realized >= 0 ? '+' : ''}${Math.round(realizedCache[acc.id].total_realized).toLocaleString('zh-TW')}
                                    </span>
                                  </div>
                                )}
                                {addingSharesId === acc.id ? (
                                  <div className="v1-addshares">
                                    <div className="v1-addshares-grid">
                                      <div>
                                        <label className="v1-label">加碼股數</label>
                                        <input type="number" inputMode="numeric" className="url-input"
                                          value={addQty} onChange={e => setAddQty(e.target.value)} placeholder="例如：100" />
                                      </div>
                                      <div>
                                        <label className="v1-label">買進單價</label>
                                        <input type="number" inputMode="decimal" className="url-input"
                                          value={addPrice} onChange={e => setAddPrice(e.target.value)} placeholder="例如：2400" />
                                      </div>
                                    </div>
                                    {Number(addQty) > 0 && Number(addPrice) >= 0 && addPrice !== '' && (
                                      <p className="v1-addshares-preview">
                                        加碼後均價：${(((Number(acc.cost_price || 0) * Number(acc.shares || 0)) + (Number(addPrice) * Number(addQty))) / (Number(acc.shares || 0) + Number(addQty))).toFixed(2)} × {(Number(acc.shares || 0) + Number(addQty)).toLocaleString('zh-TW')} 股
                                      </p>
                                    )}
                                    <div className="v1-mrow-actions">
                                      <button className="btn btn-primary" onClick={() => handleAddShares(acc)}>確認加碼</button>
                                      <button className="btn btn-secondary" onClick={() => { setAddingSharesId(null); setAddQty(''); setAddPrice(''); }}>取消</button>
                                    </div>
                                  </div>
                                ) : sellingSharesId === acc.id ? (
                                  <div className="v1-addshares">
                                    <div className="v1-addshares-grid">
                                      <div>
                                        <label className="v1-label">賣出股數</label>
                                        <input type="number" inputMode="numeric" className="url-input"
                                          value={sellQty} onChange={e => setSellQty(e.target.value)} placeholder="例如：1000" />
                                      </div>
                                      <div>
                                        <label className="v1-label">賣出單價</label>
                                        <input type="number" inputMode="decimal" className="url-input"
                                          value={sellPrice} onChange={e => setSellPrice(e.target.value)} placeholder="例如：2500" />
                                      </div>
                                    </div>
                                    {Number(sellQty) > 0 && Number(sellPrice) >= 0 && sellPrice !== '' && (
                                      <p className="v1-addshares-preview">
                                        實現損益：<span className={(Number(sellPrice) - Number(acc.cost_price || 0)) * Number(sellQty) >= 0 ? 'pnl-up' : 'pnl-down'}>
                                          {(Number(sellPrice) - Number(acc.cost_price || 0)) * Number(sellQty) >= 0 ? '+' : ''}${Math.round((Number(sellPrice) - Number(acc.cost_price || 0)) * Number(sellQty)).toLocaleString('zh-TW')}
                                        </span>
                                      </p>
                                    )}
                                    <div className="v1-mrow-actions">
                                      <button className="btn btn-danger" onClick={() => handleSellShares(acc)}>確認賣出</button>
                                      <button className="btn btn-secondary" onClick={() => { setSellingSharesId(null); setSellQty(''); setSellPrice(''); }}>取消</button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="v1-addshares-grid">
                                    <button className="btn btn-secondary" onClick={() => { setAddingSharesId(acc.id); setAddQty(''); setAddPrice(String(acc.last_price || '')); }}>
                                      ➕ 加碼買進
                                    </button>
                                    <button className="btn btn-secondary" onClick={() => { setSellingSharesId(acc.id); setSellQty(''); setSellPrice(String(acc.last_price || '')); }}>
                                      ➖ 賣出
                                    </button>
                                  </div>
                                )}
                                {realizedCache[acc.id] && realizedCache[acc.id].trades.length > 0 && addingSharesId !== acc.id && sellingSharesId !== acc.id && (
                                  <div className="v1-trades">
                                    {realizedCache[acc.id].trades.slice(0, 5).map(t => (
                                      <div key={t.id} className="v1-trade-row">
                                        <span>{new Date(t.sold_at).toLocaleDateString('zh-TW')} 賣出 {Number(t.shares).toLocaleString('zh-TW')} 股 @ ${Number(t.sell_price).toLocaleString('zh-TW')}</span>
                                        <span className={t.realized_pnl >= 0 ? 'pnl-up' : 'pnl-down'}>
                                          {t.realized_pnl >= 0 ? '+' : ''}${Math.round(t.realized_pnl).toLocaleString('zh-TW')}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </>
                            ) : (
                              <>
                                <label className="v1-label">餘額水位（TWD）</label>
                                <div className="v1-big-input">
                                  <span>$</span>
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    value={cur}
                                    onChange={(e) => setEditBalances({ ...editBalances, [acc.id]: Number(e.target.value) })}
                                  />
                                </div>
                                <div className="v1-quick">
                                  {[-100000, -10000, 10000, 100000].map(d => (
                                    <button
                                      key={d}
                                      onClick={() => setEditBalances({ ...editBalances, [acc.id]: Number(cur) + d })}
                                    >
                                      {d > 0 ? `+${d / 10000}萬` : `${d / 10000}萬`}
                                    </button>
                                  ))}
                                </div>
                              </>
                            )}
                            {(acc.interest_rate > 0 || acc.monthly_payment > 0 || (acc.subtype === 'stock' && acc.ticker)) && (
                              <div className="v1-mrow-meta">
                                {acc.subtype === 'stock' && acc.ticker && (
                                  <span>📈 {acc.ticker}{Number(acc.shares) > 0 ? ` × ${Number(acc.shares).toLocaleString('zh-TW')} 股` : ''} · 每小時自動更新</span>
                                )}
                                {acc.interest_rate > 0 && <span>年利率 {acc.interest_rate}%</span>}
                                {acc.monthly_payment > 0 && <span>月償 ${Number(acc.monthly_payment).toLocaleString('zh-TW')}</span>}
                              </div>
                            )}
                            <div className="v1-mrow-actions">
                              {!isAutoStock && (
                                <button className="btn btn-primary" onClick={() => handleSaveOneBalance(acc.id)} disabled={!dirty}>
                                  💾 儲存此筆
                                </button>
                              )}
                              <button className="btn btn-secondary" onClick={() => handleOpenAccountModal(acc)}>✏️</button>
                              <button className="btn btn-danger" onClick={() => { if (window.confirm(`確定刪除「${acc.name}」嗎？`)) handleDeleteAccount(acc.id); }}>刪除</button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {accounts.length === 0 && <p className="no-data-hint">尚未建立任何帳戶，點上方新增第一個部位。</p>}

          </div>
        )}


        {/* TAB: 法人分析（三大法人買賣超） */}
        {activeTab === 'flow' && (
          <div className="tab-pane animate-fade-in v1-dash">
            <div className="v1-greet">🏦 法人分析 · 外資・投信・自營商買賣超趨勢</div>
            <div className="v1-flow-switch">
              {flowAccounts.map(a => (
                <div key={a.id} className={`v1-flow-card ${flowAccountId === a.id ? 'active' : ''}`} onClick={() => setFlowAccountId(a.id)}>
                  <div className="nm">{a.name} <span>{a.ticker}</span></div>
                  <div className="sub">持有 {Number(a.shares).toLocaleString('zh-TW')} 股{a.coverage ? ` · 資料 ${String(a.coverage.earliest).slice(0, 10)} ~ ${String(a.coverage.latest).slice(0, 10)}` : ' · 尚無資料'}</div>
                </div>
              ))}
              {flowAccounts.length === 0 && <div className="v1-flow-empty">尚無上市台股持股（ticker 以 .TW 結尾且持有股數 &gt; 0）</div>}
            </div>
            {flowAccountId != null && (() => {
              const DAY_WINDOW = 30;
              const dayRows = flowRows.slice(-DAY_WINDOW);
              const viewRows = flowMode === 'day'
                ? dayRows.map(r => ({ label: r.trade_date.slice(5).replace('-', '/'), sub: r.close == null ? '—' : `$${r.close}`, ...r }))
                : (() => {
                    const m = new Map<string, any>();
                    for (const r of flowRows) {
                      const k = r.trade_date.slice(0, 7);
                      const cur = m.get(k) || { label: k, sub: '', count: 0, foreign_amt: 0, trust_amt: 0, dealer_amt: 0, total_amt: 0 };
                      cur.count++;
                      cur.foreign_amt += r.foreign_amt ?? 0;
                      cur.trust_amt += r.trust_amt ?? 0;
                      cur.dealer_amt += r.dealer_amt ?? 0;
                      cur.total_amt += r.total_amt ?? 0;
                      m.set(k, cur);
                    }
                    return [...m.values()].sort((a, b) => a.label.localeCompare(b.label)).map(x => ({ ...x, sub: `${x.count} 個交易日` }));
                  })();
              const sumKey = (k: string) => viewRows.reduce((a, r: any) => a + (r[k] ?? 0), 0);
              const sums = { foreign: sumKey('foreign_amt'), trust: sumKey('trust_amt'), dealer: sumKey('dealer_amt'), total: sumKey('total_amt') };
              let cf = 0, ct = 0, cd = 0, ctot = 0;
              const trend = viewRows.map((r: any) => {
                cf += r.foreign_amt ?? 0; ct += r.trust_amt ?? 0; cd += r.dealer_amt ?? 0; ctot += r.total_amt ?? 0;
                return { label: r.label, foreign: +cf.toFixed(1), trust: +ct.toFixed(1), dealer: +cd.toFixed(1), total: +ctot.toFixed(1) };
              });
              const bars = viewRows.map((r: any) => ({
                label: r.label,
                foreign: +(r.foreign_amt ?? 0).toFixed(1),
                trust: +(r.trust_amt ?? 0).toFixed(1),
                dealer: +(r.dealer_amt ?? 0).toFixed(1),
              }));
              const streak = (k: 'foreign_amt' | 'trust_amt' | 'dealer_amt') => {
                if (!flowRows.length) return '—';
                let n = 0;
                const dir = Math.sign(flowRows[flowRows.length - 1][k] ?? 0);
                for (let i = flowRows.length - 1; i >= 0; i--) {
                  const v = flowRows[i][k] ?? 0;
                  if (Math.sign(v) === dir && v !== 0) n++; else break;
                }
                return n > 0 ? `${dir > 0 ? '連買' : '連賣'} ${n} 日` : '—';
              };
              const fmtYi = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;
              const rangeLabel = flowMode === 'day' ? `近 ${viewRows.length} 個交易日` : `${viewRows.length} 個月`;
              const latestDate = flowRows.length ? flowRows[flowRows.length - 1].trade_date : '';
              const pickerDate = flowRefreshDate || latestDate;
              const tipFmt = (value: any, name: any): [string, string] => [`${Number(value) >= 0 ? '+' : '−'}${Math.abs(Number(value)).toFixed(1)} 億`, String(name ?? '')];
              const tipStyle = { backgroundColor: '#1e293b', border: 'none', borderRadius: '10px', color: '#f8fafc', fontSize: 12 };
              const axisTick = { fill: 'rgba(255,255,255,0.55)', fontSize: 11 };
              return (
                <div>
                  <div className="v1-flow-seg">
                    <button className={flowMode === 'day' ? 'active' : ''} onClick={() => { setFlowMode('day'); setFlowRefreshMsg(null); }}>按日</button>
                    <button className={flowMode === 'month' ? 'active' : ''} onClick={() => { setFlowMode('month'); setFlowRefreshMsg(null); }}>按月</button>
                  </div>
                  {flowLoading ? (
                    <div className="v1-flow-empty">載入中…</div>
                  ) : flowRows.length === 0 ? (
                    <div className="v1-flow-empty">
                      {flowBackfill?.running
                        ? `正在背景補抓前 6 個月資料…（${flowBackfill.done}/${flowBackfill.total || '?'} 日），補完自動顯示`
                        : '尚無法人買賣超資料'}
                      <button className="btn btn-secondary" onClick={() => handleFlowBackfill(false)} style={{ marginLeft: '0.6rem' }}>↻ 補抓前 6 個月</button>
                    </div>
                  ) : (
                    <div>
                      {flowBackfill?.running && (
                        <div className="v1-flow-progress">正在背景補抓更早的資料…（{flowBackfill.done}/{flowBackfill.total || '?'} 日）</div>
                      )}
                      <div className="v1-flow-cards">
                        {[
                          { lb: `外資累計（${rangeLabel}）`, v: sums.foreign, st: streak('foreign_amt') },
                          { lb: `投信累計（${rangeLabel}）`, v: sums.trust, st: streak('trust_amt') },
                          { lb: `自營商累計（${rangeLabel}）`, v: sums.dealer, st: streak('dealer_amt') },
                          { lb: '三大法人合計', v: sums.total, st: '外資＋投信＋自營商' },
                        ].map(c => (
                          <div key={c.lb} className="v1-flow-sumcard">
                            <div className="lb">{c.lb}</div>
                            <div className={`vl ${c.v >= 0 ? 'pos' : 'neg'}`}>{fmtYi(c.v)} 億</div>
                            <div className="st">{c.st}</div>
                          </div>
                        ))}
                      </div>
                      <div className="glass-panel v1-flow-panel">
                        <h3>累計買賣超趨勢 <span>（億元，三大法人對照）</span></h3>
                        <ResponsiveContainer width="100%" height={240}>
                          <LineChart data={trend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                            <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                            <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} minTickGap={30} />
                            <YAxis tick={axisTick} tickLine={false} axisLine={false} width={48} />
                            <Tooltip contentStyle={tipStyle} formatter={tipFmt} />
                            <Line type="monotone" dataKey="foreign" name="外資" stroke="#6366f1" strokeWidth={2} dot={false} />
                            <Line type="monotone" dataKey="trust" name="投信" stroke="#a855f7" strokeWidth={2} dot={false} />
                            <Line type="monotone" dataKey="dealer" name="自營商" stroke="#f59e0b" strokeWidth={2} dot={false} />
                            <Line type="monotone" dataKey="total" name="三大法人合計" stroke="#94a3b8" strokeWidth={2} strokeDasharray="6 4" dot={false} />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="glass-panel v1-flow-panel">
                        <h3>{flowMode === 'day' ? '每日買賣超金額' : '每月買賣超金額'} <span>（億元）</span></h3>
                        <ResponsiveContainer width="100%" height={220}>
                          <BarChart data={bars} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                            <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                            <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} minTickGap={30} />
                            <YAxis tick={axisTick} tickLine={false} axisLine={false} width={48} />
                            <Tooltip contentStyle={tipStyle} formatter={tipFmt} />
                            <Bar dataKey="foreign" name="外資" fill="#6366f1" radius={[3, 3, 0, 0]} />
                            <Bar dataKey="trust" name="投信" fill="#a855f7" radius={[3, 3, 0, 0]} />
                            <Bar dataKey="dealer" name="自營商" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="glass-panel v1-flow-panel">
                        <h3>{flowMode === 'day' ? '每日明細' : '每月彙總'} <span>金額 = 買賣超股數 × 收盤價</span></h3>
                        {flowMode === 'day' && (
                          <div className="v1-flow-refresh">
                            <input type="date" value={pickerDate} onChange={(e) => { setFlowRefreshDate(e.target.value); setFlowRefreshMsg(null); }} />
                            <button className="btn btn-secondary" disabled={flowRefreshing} onClick={() => handleFlowRefreshDay(pickerDate)}>{flowRefreshing ? '更新中…' : '更新'}</button>
                            {flowRefreshMsg && <span className="v1-flow-refresh-msg">{flowRefreshMsg}</span>}
                          </div>
                        )}
                        <table className="v1-flow-table">
                          <thead>
                            <tr>
                              <th>{flowMode === 'day' ? '日期' : '月份'}</th>
                              <th>{flowMode === 'day' ? '收盤' : '交易日'}</th>
                              <th>外資</th><th>投信</th><th>自營商</th><th>三大法人</th>
                            </tr>
                          </thead>
                          <tbody>
                            {[...viewRows].reverse().map((r: any) => (
                              <tr key={r.label}>
                                <td>{r.label}</td>
                                <td>{r.sub}</td>
                                <td className={r.foreign_amt >= 0 ? 'pos' : 'neg'}>{fmtYi(r.foreign_amt ?? 0)} 億</td>
                                <td className={r.trust_amt >= 0 ? 'pos' : 'neg'}>{fmtYi(r.trust_amt ?? 0)} 億</td>
                                <td className={r.dealer_amt >= 0 ? 'pos' : 'neg'}>{fmtYi(r.dealer_amt ?? 0)} 億</td>
                                <td className={r.total_amt >= 0 ? 'pos' : 'neg'}>{fmtYi(r.total_amt ?? 0)} 億</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p className="v1-flow-note">
                        資料來源：證交所三大法人買賣超日報（T86），每天 14:00 隨 SEPA 體檢自動更新，僅針對已投資標的；首次開啟自動背景補抓前 6 個月；已有資料不重抓、只補缺。
                        <span className="v1-flow-retry" onClick={() => handleFlowBackfill(true)}>↻ 強制重新抓取</span>
                      </p>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}


        {/* TAB 3: CASH DEMANDS */}
        {activeTab === 'demands' && (
          <div className="tab-pane animate-fade-in">
            <header className="content-header">
              <h1>每日現金支出需求登記</h1>
              <p>登記未來需要支出的資金與開銷，以供 AI 計算流動性儲備與回檔水位的安全預警。</p>
            </header>

            <div className="dashboard-section-split">
              {/* Form to add cash demand */}
              <div className="section-col glass-panel" style={{ flex: 1 }}>
                <h3>➕ 登記未來開支需求</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
                  <div className="form-group">
                    <label>支出項目 / 用途說明</label>
                    <input 
                      type="text" 
                      placeholder="例如：交納牌照稅、買筆電、定存轉出需求" 
                      className="url-input" 
                      value={demandDesc} 
                      onChange={e => setDemandDesc(e.target.value)} 
                    />
                  </div>
                  <div className="form-group">
                    <label>預計需求金額 (TWD)</label>
                    <input 
                      type="number" 
                      placeholder="金額" 
                      className="url-input" 
                      value={demandAmount} 
                      onChange={e => setDemandAmount(e.target.value)} 
                    />
                  </div>
                  <div className="form-group">
                    <label>預計需求日期</label>
                    <input 
                      type="date" 
                      className="url-input" 
                      value={demandDueDate} 
                      onChange={e => setDemandDueDate(e.target.value)} 
                    />
                  </div>
                  <button className="btn btn-primary" onClick={handleAddDemand} style={{ marginTop: '0.5rem' }}>
                    ✅ 新增開支需求
                  </button>
                </div>
              </div>

              {/* List of cash demands */}
              <div className="section-col glass-panel" style={{ flex: 2 }}>
                <h3>📋 已登記開支需求列表</h3>
                {demands.length > 0 ? (
                  <>
                    {/* Desktop Table View */}
                    <div className="demands-list-wrapper desktop-only-view" style={{ marginTop: '1rem' }}>
                       <table className="maintenance-table">
                         <thead>
                           <tr>
                             <th>支出項目</th>
                             <th>金額 (TWD)</th>
                             <th>預計日期</th>
                             <th style={{ width: '80px' }}>操作</th>
                           </tr>
                         </thead>
                         <tbody>
                           {demands.map(d => (
                             <tr key={d.id}>
                               <td><strong>{d.description}</strong></td>
                               <td>${d.amount.toLocaleString()}</td>
                               <td>{d.due_date.substring(0, 10)}</td>
                               <td>
                                 <button className="btn-sm btn-danger" onClick={() => handleDeleteDemand(d.id)}>
                                   刪除
                                 </button>
                               </td>
                             </tr>
                           ))}
                         </tbody>
                       </table>
                    </div>

                    {/* Mobile Cards View */}
                    <div className="mobile-only-view" style={{ marginTop: '1rem' }}>
                      <div className="mobile-demands-list">
                        {demands.map(d => (
                          <div key={d.id} className="mobile-demand-card">
                            <div className="demand-card-header">
                              <strong>{d.description}</strong>
                              <button className="btn-sm btn-danger" onClick={() => handleDeleteDemand(d.id)}>刪除</button>
                            </div>
                            <div className="demand-card-body">
                              <span>金額: ${d.amount.toLocaleString()} TWD</span>
                              <span>日期: {d.due_date.substring(0, 10)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <div style={{ textAlign: 'center', padding: '3rem', opacity: 0.5 }}>
                    <p>目前無任何登記的未來開支需求。在左側表單登記以啟動流動性分析預警。</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: WEB SCRAPER */}
        {activeTab === 'scraper' && (
          <div className="tab-pane animate-fade-in">
            <header className="content-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h1>網頁追蹤分析工具</h1>
                <p>原「AI 工具分析」。在此處配置並排程對外幣、股市等行情進行爬取，提供 AI 理財顧問行情上下文。</p>
              </div>
              <button 
                className={`btn ${showScraperConfig ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setShowScraperConfig(!showScraperConfig)}
              >
                {showScraperConfig ? '✕ 關閉監控設定' : '⚙️ 監控排程設定'}
              </button>
            </header>

            {/* Monitoring Targets Table */}
            {showScraperConfig && (
              <div className="glass-panel" style={{ marginBottom: '2rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                  <h3 style={{ margin: 0 }}>🔍 監控目標與排程設定 ({pages.length})</h3>
                  <button className="btn btn-secondary btn-sm" onClick={() => handleOpenScraperModal()}>
                    ➕ 新增監控目標
                  </button>
                </div>
                {pages.length > 0 ? (
                  <>
                    {/* Desktop Scraper Table */}
                    <div className="accounts-maintenance-table-wrapper desktop-only-view">
                      <table className="maintenance-table">
                        <thead>
                          <tr>
                            <th>目標項目</th>
                            <th>目標網址</th>
                            <th>排程表達式</th>
                            <th>分類</th>
                            <th style={{ width: '260px', textAlign: 'right' }}>操作項目</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pages.map(p => (
                            <tr key={p.id}>
                              <td><strong>{p.name || '未命名'}</strong></td>
                              <td style={{ fontSize: '0.8rem', opacity: 0.7, wordBreak: 'break-all', maxWidth: '300px' }}>{p.url}</td>
                              <td><span className="badge-subtype">{p.cron_expression || '僅手動觸發'}</span></td>
                              <td><span className="badge-subtype">{p.category}</span></td>
                              <td style={{ textAlign: 'right' }}>
                                <div style={{ display: 'inline-flex', gap: '0.5rem' }}>
                                  <button className="btn-sm btn-primary" disabled={!!agentDisabledReason} title={agentDisabledReason || ''} onClick={() => handleManualCrawl(p.id)}>⚡ 立即執行</button>
                                  <button className="btn-sm btn-secondary" onClick={() => handleOpenScraperModal(p)}>✏️ 編輯</button>
                                  <button className="btn-sm btn-danger" onClick={() => handleDeleteScraper(p.id)}>✕ 刪除</button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Scraper Cards */}
                    <div className="mobile-only-view">
                      <div className="mobile-scraper-list">
                        {pages.map(p => (
                          <div key={p.id} className="mobile-scraper-card">
                            <div className="scraper-card-header">
                              <strong>{p.name || '未命名'}</strong>
                              <span className="badge-subtype">{p.category}</span>
                            </div>
                            <div className="scraper-card-body">
                              <span className="scraper-url-label">網址: {p.url}</span>
                              <span className="scraper-cron-label">排程: {p.cron_expression || '僅手動觸發'}</span>
                            </div>
                            <div className="scraper-card-actions">
                              <button className="btn-sm btn-primary" disabled={!!agentDisabledReason} title={agentDisabledReason || ''} onClick={() => handleManualCrawl(p.id)}>⚡ 立即執行</button>
                              <button className="btn-sm btn-secondary" onClick={() => handleOpenScraperModal(p)}>✏️ 編輯</button>
                              <button className="btn-sm btn-danger" onClick={() => handleDeleteScraper(p.id)}>✕ 刪除</button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="no-data-hint">目前尚無配置網頁監控目標。請點擊右上角按鈕新增監控網址與分析目標。</p>
                )}
              </div>
            )}

            {/* Run Logs and Live Preview (List-Detail Pane) */}
            <div className="scraper-preview-section">
              <div className="glass-panel scraper-list-panel">
                <h3>📜 歷史分析紀錄版本</h3>
                {results.length > 0 ? (
                  <>
                    {/* Category / Target Filter Tabs */}
                    <div className="tabs-container filter-tabs" style={{ marginBottom: '1rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                      {scraperGroups.map(g => (
                        <button 
                          key={g} 
                          className={`filter-tab ${scraperCurrentTab === g ? 'active' : ''}`}
                          onClick={() => {
                            setScraperFilterTab(g);
                            // Auto-select the first result of the filtered group
                            const groupResults = results.filter(r => (r.name || r.url) === g);
                            if (groupResults.length > 0) {
                              setSelectedScraperResult(groupResults[0]);
                            }
                          }}
                          style={{ padding: '0.4rem 1rem', fontSize: '0.8rem' }}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                    
                    <div className="scraper-run-list">
                      {filteredScraperResults.map(r => {
                        const isSelected = selectedScraperResult 
                          ? selectedScraperResult.id === r.id 
                          : (filteredScraperResults[0]?.id === r.id);
                        return (
                          <div 
                            key={r.id} 
                            className={`scraper-run-item ${isSelected ? 'active' : ''}`}
                            onClick={() => setSelectedScraperResult(r)}
                          >
                            <div className="run-item-title">{r.name || r.url}</div>
                            <div className="run-item-time">⏱️ {formatDateTime(r.crawled_at)}</div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <p className="no-data-hint">無爬取紀錄</p>
                )}
              </div>

              <div className="glass-panel scraper-detail-panel" style={{ flex: 2 }}>
                <h3>✨ AI 趨勢分析預覽</h3>
                {(() => {
                  const activeResult = selectedScraperResult || (filteredScraperResults.length > 0 ? filteredScraperResults[0] : null);
                  return activeResult ? (
                    <div className="scraper-detail-content" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                      <div className="scraper-detail-header" style={{ marginBottom: '1.25rem', borderBottom: '1px solid rgba(255,255,255,0.06)', paddingBottom: '0.75rem' }}>
                        <h4 style={{ fontSize: '1.1rem', color: 'white', marginBottom: '0.25rem' }}>
                          {activeResult.name || activeResult.url}
                        </h4>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          網址: <a href={activeResult.url} target="_blank" rel="noreferrer" style={{ color: '#818cf8', textDecoration: 'none' }}>{activeResult.url}</a> | 爬取時間: {formatDateTime(activeResult.crawled_at)}
                        </span>
                      </div>
                      <div className="markdown-body select-text" style={{ flex: 1, maxHeight: '500px', overflowY: 'auto', paddingRight: '0.5rem' }}>
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {activeResult.llm_response}
                        </ReactMarkdown>
                      </div>
                    </div>
                  ) : (
                    <div className="no-selected-hint" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '300px', color: 'var(--text-secondary)' }}>
                      <p>目前尚無爬取趨勢資料。請在上方立即執行爬蟲觸發分析。</p>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

      </main>

      {/* sticky 儲存列：放在 tab-pane 外，避免被 .animate-fade-in 的 transform 困住 fixed 定位 */}
      {activeTab === 'maintenance' && dirtyCount > 0 && (
        <div className="v1-savebar glass-panel">
          <span><span className="v1-dirty-dot" /> {dirtyCount} 項水位未儲存</span>
          <button className="btn btn-primary" onClick={handleSaveBalances}>💾 全部儲存</button>
        </div>
      )}

      {/* MODAL: ACCOUNT FORM */}
      {isAccountModalOpen && (
        <div className="modal-overlay" onClick={() => setIsAccountModalOpen(false)}>
          <div className="modal-content glass-panel" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setIsAccountModalOpen(false)}>✕</button>
            <h2>{accEditingId ? '編輯帳戶部位' : '新增帳戶部位'}</h2>
            
            <div className="form-grid" style={{ marginTop: '1.5rem' }}>
              <div className="form-group">
                <label>部位名稱</label>
                <input 
                  type="text" 
                  className="url-input" 
                  value={accName} 
                  onChange={e => setAccName(e.target.value)} 
                  placeholder="例如：國泰台幣活存、台積電股票庫存"
                />
              </div>
              <div className="form-group">
                <label>金融機構</label>
                <input 
                  type="text" 
                  className="url-input" 
                  value={accInstitution} 
                  onChange={e => setAccInstitution(e.target.value)} 
                  placeholder="例如：國泰世華、富邦證券"
                />
              </div>
              
              <div className="form-group">
                <label>部位別 (Type)</label>
                <select 
                  className="url-input select-input" 
                  value={accType} 
                  onChange={e => setAccType(e.target.value as 'asset' | 'liability')}
                >
                  <option value="asset">資產 (Asset)</option>
                  <option value="liability">負債 (Liability)</option>
                </select>
              </div>

              <div className="form-group">
                <label>子類別 (Subtype)</label>
                <select 
                  className="url-input select-input" 
                  value={accSubtype} 
                  onChange={e => setAccSubtype(e.target.value as any)}
                >
                  {accType === 'asset' ? (
                    <>
                      <option value="cash">現金活存 (Cash)</option>
                      <option value="deposit">定期存款 (Deposit)</option>
                      <option value="stock">股票部位 (Stock)</option>
                      <option value="currency">外幣美金 (Currency)</option>
                    </>
                  ) : (
                    <>
                      <option value="loan">信用貸款 (Loan)</option>
                      <option value="mortgage">房屋貸款 (Mortgage)</option>
                    </>
                  )}
                </select>
              </div>

              <div className="form-group">
                <label>目前餘額水位 (本幣幣別)</label>
                <input 
                  type="number" 
                  className="url-input" 
                  value={accBalance} 
                  onChange={e => setAccBalance(e.target.value)} 
                />
              </div>

              <div className="form-group">
                <label>幣別 (Currency)</label>
                <select 
                  className="url-input select-input" 
                  value={accCurrency} 
                  onChange={e => setAccCurrency(e.target.value)}
                >
                  <option value="TWD">TWD</option>
                  <option value="USD">USD</option>
                </select>
              </div>

              <div className="form-group">
                <label>利率 / 年息 (%)</label>
                <input 
                  type="number" 
                  step="0.01" 
                  className="url-input" 
                  value={accInterestRate} 
                  onChange={e => setAccInterestRate(e.target.value)} 
                />
              </div>

              {accType === 'liability' && (
                <div className="form-group">
                  <label>每月償還本息金額 (TWD)</label>
                  <input 
                    type="number" 
                    className="url-input" 
                    value={accMonthlyPayment} 
                    onChange={e => setAccMonthlyPayment(e.target.value)} 
                  />
                </div>
              )}

              {accSubtype === 'stock' && (
                <>
                  <div className="form-group">
                    <label>股票代號 (Yahoo Ticker)</label>
                    <input 
                      type="text" 
                      className="url-input" 
                      value={accTicker} 
                      onChange={e => setAccTicker(e.target.value.toUpperCase())} 
                      placeholder="例如：2330.TW、AAPL"
                    />
                  </div>
                  <div className="form-group">
                    <label>持有股數</label>
                    <input 
                      type="number" 
                      className="url-input" 
                      value={accShares} 
                      onChange={e => setAccShares(e.target.value)} 
                      placeholder="例如：1900"
                    />
                  </div>
                  <div className="form-group">
                    <label>每股成本 (TWD)</label>
                    <input 
                      type="number" 
                      className="url-input" 
                      value={accCostPrice} 
                      onChange={e => setAccCostPrice(e.target.value)} 
                      placeholder="例如：2153"
                    />
                  </div>
                  <div className="form-group">
                    <label>停損價（股票計價幣別）</label>
                    <input 
                      type="number" 
                      className="url-input" 
                      value={accStopLoss} 
                      onChange={e => setAccStopLoss(e.target.value)} 
                      placeholder="例如：2000，留空不設"
                    />
                  </div>
                  <div className="form-group">
                    <label>目標價（股票計價幣別）</label>
                    <input 
                      type="number" 
                      className="url-input" 
                      value={accTargetPrice} 
                      onChange={e => setAccTargetPrice(e.target.value)} 
                      placeholder="例如：2800，留空不設"
                    />
                  </div>
                  <div className="form-group">
                    <label>持股分級（SEPA）</label>
                    <select className="url-input select-input" value={accTier} onChange={e => setAccTier(e.target.value)}>
                      <option value="">未設定</option>
                      <option value="t1">第一級（最高確信度）</option>
                      <option value="t2">第二級（領導股）</option>
                      <option value="trial">試單級</option>
                    </select>
                  </div>
                  <p style={{ gridColumn: '1 / -1', fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
                    💡 成本手動設定；現價每小時自動從 Yahoo Finance 抓取，市值＝現價 × 股數。設停損／目標價後，每小時檢查穿越即告警。
                  </p>
                </>
              )}
            </div>

            <div style={{ marginTop: '2rem', display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => setIsAccountModalOpen(false)}>取消</button>
              <button className="btn btn-primary" onClick={handleSaveAccount}>儲存</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SCRAPER FORM */}
      {isScraperModalOpen && (
        <div className="modal-overlay" onClick={() => setIsScraperModalOpen(false)}>
          <div className="modal-content glass-panel" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setIsScraperModalOpen(false)}>✕</button>
            <h2>{scrapEditingId ? '編輯網頁追蹤任務' : '新增網頁追蹤任務'}</h2>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem', marginTop: '1.5rem' }}>
              <div className="form-group">
                <label>追蹤項目名稱</label>
                <input 
                  type="text" 
                  placeholder="例如：股票-台積電、美金匯率" 
                  className="url-input" 
                  value={scrapName} 
                  onChange={e => setScrapName(e.target.value)} 
                />
              </div>
              <div className="form-group">
                <label>目標網頁網址 (URL)</label>
                <input 
                  type="text" 
                  placeholder="https://example.com" 
                  className="url-input" 
                  value={scrapUrl} 
                  onChange={e => setScrapUrl(e.target.value)} 
                />
              </div>
              <div className="form-group">
                <label>Cron 排程表達式 (留空代表僅手動觸發)</label>
                <input 
                  type="text" 
                  placeholder="例如每日早上10點: 0 10 * * *" 
                  className="url-input" 
                  value={scrapCron} 
                  onChange={e => setScrapCron(e.target.value)} 
                />
              </div>
              <div className="form-group">
                <label>分類群組</label>
                <select 
                  className="url-input select-input" 
                  value={scrapCategory} 
                  onChange={e => setScrapCategory(e.target.value)}
                >
                  <option value="Finance">Finance</option>
                  <option value="News">News</option>
                  <option value="Others">Others</option>
                </select>
              </div>
              <div className="form-group">
                <label>AI 分析摘要指令 (Prompt)</label>
                <textarea 
                  placeholder="分析網頁文字，分析趨勢與買入建議..." 
                  className="url-input textarea-input" 
                  value={scrapPrompt} 
                  onChange={e => setScrapPrompt(e.target.value)} 
                  rows={3}
                />
              </div>
            </div>

            <div style={{ marginTop: '2rem', display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => setIsScraperModalOpen(false)}>取消</button>
              <button className="btn btn-primary" onClick={handleSaveScraper}>儲存任務</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SCRAP RESULT VIEW */}
      {selectedCrawlResult && (
        <div className="modal-overlay" onClick={() => setSelectedCrawlResult(null)}>
          <div className="modal-content glass-panel" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedCrawlResult(null)}>✕</button>
            <h2>趨勢分析詳情</h2>
            <div className="meta-bar">
              <span className="badge">🔗 {selectedCrawlResult.name ? `${selectedCrawlResult.name} (${selectedCrawlResult.url})` : selectedCrawlResult.url}</span>
              <span className="badge">⏱️ {formatDateTime(selectedCrawlResult.crawled_at)}</span>
            </div>
            <div className="markdown-body select-text">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {selectedCrawlResult.llm_response}
              </ReactMarkdown>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default App;
