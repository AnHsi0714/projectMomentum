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

/**
 * 還沒存到後端的項目（months.ts 的比對單位）。離線、額度用完或伺服器沒開時存不上去，
 * 重新整理後照這份清單，這幾項用暫存裡的版本，再補存上去
 */
const PENDING_KEY = 'momentum.pending.v1';

export function readPending(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(PENDING_KEY + scope) ?? '[]');
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

export function writePending(keys: Iterable<string>): void {
  const list = [...keys];
  try {
    if (list.length) localStorage.setItem(PENDING_KEY + scope, JSON.stringify(list));
    else localStorage.removeItem(PENDING_KEY + scope);
  } catch { /* 停用暫存時沒辦法保留 */ }
}
