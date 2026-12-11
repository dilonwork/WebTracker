import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { webTrackerAuthPlugin } from './vite-plugin-auth.js'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const port = Number(env.FRONTEND_PORT);
  const proxy = {
    '/api': {
      target: `http://localhost:${env.BACKEND_PORT}`,
      changeOrigin: true
    }
  };
  return {
    // 登入保護：未登入的頁面請求一律導向 /login.html（/api 由後端再驗一次）；
    // 沒設 WEBTRACKER_AUTH_SECRET 時插件不啟用（後端啟動檢查會先擋下）；
    // WEBTRACKER_AUTH_DISABLED=true 時也不啟用（本機開發直接進主 UI）。
    plugins: [react(), webTrackerAuthPlugin(env.WEBTRACKER_AUTH_SECRET, String(env.WEBTRACKER_AUTH_DISABLED || '').toLowerCase() === 'true')],
    server: {
      host: true,
      port,
      proxy
    },
    // 正式環境用 vite preview 供應 build 後的 dist/，不用 dev server：
    // dev server 會把原始碼與檔案系統暴露在網路上（/@fs 等路徑），
    // preview 只供應靜態產出。埠號與 /api 代理跟 dev 一致，
    // 登入保護插件同時掛在 preview 上（configurePreviewServer）。
    preview: {
      host: true,
      port,
      proxy
    }
  };
})
