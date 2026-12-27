// 瀏覽器暫存：每次變更立刻寫一份，後端讀不到（沒有伺服器、離線）時拿來用

export type Store = 'data' | 'settings';

const KEYS: Record<Store, string> = { data: 'momentum.v1', settings: 'momentum.settings.v1' };

/**
 * 登入雲端後，暫存照帳號分開（key 後面加上帳號 id）：同一個瀏覽器換人登入，
 * 不會讀到別人的暫存，也不會把它當成舊資料搬進自己的帳號
 */
let scope = '';
export const setLocalScope = (id: string): void => { scope = id ? `:${id}` : ''; };
const keyOf = (which: Store) => KEYS[which] + scope;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function readLocal(which: Store): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(keyOf(which)) ?? '{}');
    return isRecord(v) ? v : {};
  } catch {
    return {};
  }
}

export function writeLocal(which: Store, value: unknown): void {
  try { localStorage.setItem(keyOf(which), JSON.stringify(value, null, 2)); } catch { /* 空間不夠或停用暫存，照樣交給後端 */ }
}
