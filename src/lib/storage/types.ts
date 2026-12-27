import type { AppData, Settings } from '../../types';
import type { MonthKey, MonthDoc } from './months';

/** 從後端讀到的原始內容，還沒驗證：格式檢查與舊版轉換由 store.ts 負責 */
export interface Loaded {
  data: Record<string, unknown>;
  settings: Record<string, unknown>;
}

/** 頁面右上角的儲存狀態：存好了、只存在瀏覽器（讀不到後端）、存失敗。儲存中的文字各後端共用 */
export interface StatusLabels {
  saved: string;
  local: string;
  error: string;
}

/**
 * 存紀錄與設定的地方：開發伺服器的檔案（file.ts）或雲端資料庫（firestore.ts）。
 * 瀏覽器暫存（local.ts）不算後端：每次變更都先寫一份，後端讀不到時才拿來用
 */
export interface StorageBackend {
  readonly labels: StatusLabels;
  /** 讀不到（例如沒有伺服器）時丟出錯誤 */
  load(): Promise<Loaded>;
  saveSettings(settings: Settings): Promise<void>;
  /**
   * changed 是和上次存檔相比有變動的月份，null 表示那個月已經沒有紀錄。
   * 以月份為單位存的後端只寫 changed；整份存成一個檔案的後端直接寫 data
   */
  saveData(changed: Record<MonthKey, MonthDoc | null>, data: AppData): Promise<void>;
  /**
   * 別的裝置存檔時通知，內容和 load 的格式相同（整份）。不支援的後端沒有這個方法。
   * 回傳停止通知的函式
   */
  subscribe?(onChange: (remote: Loaded) => void): () => void;
}
