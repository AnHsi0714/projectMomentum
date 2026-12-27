import type { StorageBackend } from './types';

// 紀錄存在 data/momentum.json，設定存在 data/settings.json，由開發伺服器的 /api/data 與 /api/settings 讀寫（見 vite.config.ts）

const API = { data: '/api/data', settings: '/api/settings' } as const;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

async function get(api: string): Promise<Record<string, unknown>> {
  const res = await fetch(api);
  if (!res.ok) throw new Error(String(res.status));
  const v: unknown = await res.json();
  return isRecord(v) ? v : {};
}

async function put(api: string, value: unknown): Promise<void> {
  const res = await fetch(api, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value, null, 2),
  });
  if (!res.ok) throw new Error(String(res.status));
}

/** 兩個檔案各自整份寫入：紀錄有任何月份變動就寫整個紀錄檔 */
export const fileBackend: StorageBackend = {
  labels: {
    saved: '已儲存到 data 資料夾',
    local: '僅存在瀏覽器，請用 npm run dev 開啟',
    error: '儲存失敗，請確認伺服器仍在執行',
  },
  async load() {
    const [data, settings] = await Promise.all([get(API.data), get(API.settings)]);
    return { data, settings };
  },
  saveSettings: settings => put(API.settings, settings),
  saveData: (_changed, data) => put(API.data, data),
};
