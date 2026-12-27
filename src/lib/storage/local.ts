// 瀏覽器暫存：每次變更立刻寫一份，後端讀不到（沒有伺服器、離線）時拿來用

export type Store = 'data' | 'settings';

const KEYS: Record<Store, string> = { data: 'momentum.v1', settings: 'momentum.settings.v1' };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function readLocal(which: Store): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEYS[which]) ?? '{}');
    return isRecord(v) ? v : {};
  } catch {
    return {};
  }
}

export function writeLocal(which: Store, value: unknown): void {
  try { localStorage.setItem(KEYS[which], JSON.stringify(value, null, 2)); } catch { /* 空間不夠或停用暫存，照樣交給後端 */ }
}
