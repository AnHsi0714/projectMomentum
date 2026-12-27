/// <reference types="vite/client" />

// Firebase 專案的設定，寫在 .env.production.local（見 .env.example）。沒有設定時用開發伺服器的檔案存資料
/** 版本號，建置時從 package.json 寫進來（見 vite.config.ts） */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
}
