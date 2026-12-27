// Firebase 專案的設定。這些值本來就會出現在網頁裡，不是密碼：誰能讀寫資料由 firestore.rules 決定。
// 放在 .env.production.local，只有建置（npm run build、npm run preview）會用雲端；npm run dev 照樣存 data/ 資料夾

const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: env.VITE_FIREBASE_PROJECT_ID ?? '',
  appId: env.VITE_FIREBASE_APP_ID ?? '',
};

/** 四個值都有才用雲端 */
export const cloudEnabled = Object.values(firebaseConfig).every(Boolean);
