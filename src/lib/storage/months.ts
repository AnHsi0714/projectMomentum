import type { AppData } from '../../types';

/**
 * 紀錄照月份分開：一個月一份，雲端資料庫只要寫有變動的月份，讀取時份數也少。
 * 一天的紀錄約 1 KB，一個月幾十 KB。
 */

/** 月份，例如 2026-12 */
export type MonthKey = string;

/** 紀錄裡以日期為 key 的欄位，對應到一天裡的欄位名。AppData 加了欄位要加在這裡（型別會檢查） */
const DAY_FIELDS = {
  checks: 'checks',
  schedules: 'schedule',
  pending: 'pending',
  log: 'log',
  confirmed: 'confirmed',
  recover: 'recover',
  notes: 'note',
  todos: 'todos',
} as const satisfies Record<Exclude<keyof AppData, 'reviews'>, string>;

type DayField = keyof typeof DAY_FIELDS;

/** 一天的全部紀錄，沒有的欄位不存 */
export type DayRecord = { [K in DayField as (typeof DAY_FIELDS)[K]]?: AppData[K][string] };

/** 一個月的紀錄。每週回顧放在該週週一所在的月份 */
export interface MonthDoc {
  days: Record<string, DayRecord>;
  reviews: AppData['reviews'];
}

const fields = Object.entries(DAY_FIELDS) as [DayField, (typeof DAY_FIELDS)[DayField]][];
const monthOf = (dateKey: string): MonthKey => dateKey.slice(0, 7);
const sortKeys = <T>(o: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

/** 把紀錄切成月份。日期照順序排，同樣的內容切出來的文字一定相同，才能比對哪個月變了 */
export function splitMonths(data: AppData): Record<MonthKey, MonthDoc> {
  const months: Record<MonthKey, MonthDoc> = {};
  const month = (dateKey: string) => (months[monthOf(dateKey)] ??= { days: {}, reviews: {} });
  for (const [field, name] of fields) {
    for (const [day, value] of Object.entries(data[field] ?? {})) {
      const record = (month(day).days[day] ??= {}) as Record<string, unknown>;
      record[name] = value;
    }
  }
  for (const [week, answers] of Object.entries(data.reviews ?? {})) month(week).reviews[week] = answers;
  for (const m of Object.values(months)) {
    m.days = sortKeys(m.days);
    m.reviews = sortKeys(m.reviews);
  }
  return sortKeys(months);
}

/** 把月份組回紀錄，splitMonths 的反向 */
export function joinMonths(months: Record<MonthKey, MonthDoc>): AppData {
  const data = Object.fromEntries(fields.map(([field]) => [field, {}])) as Record<DayField, Record<string, unknown>>;
  const reviews: AppData['reviews'] = {};
  for (const m of Object.values(months)) {
    for (const [day, record] of Object.entries(m.days)) {
      for (const [field, name] of fields) {
        const value = record[name];
        if (value !== undefined) data[field][day] = value;
      }
    }
    Object.assign(reviews, m.reviews);
  }
  return { ...(data as Omit<AppData, 'reviews'>), reviews };
}

/**
 * 存檔時比對的單位：一天的紀錄是「d:日期」，一週的回顧是「w:週一日期」，設定是 SETTINGS_KEY。
 * Prints 是每個單位內容的文字，兩份 Prints 不同的單位就是變了
 */
export type Prints = Map<string, string>;
export const SETTINGS_KEY = 's';

/** 這個單位在哪個月份（設定不在任何月份） */
export const monthOfKey = (key: string): MonthKey => key.slice(2, 9);

/** 紀錄裡每一天、每一週的內容文字。欄位缺了當成空的 */
export function printDays(data: AppData): Prints {
  const prints: Prints = new Map();
  for (const m of Object.values(splitMonths(data))) {
    for (const [day, record] of Object.entries(m.days)) prints.set(`d:${day}`, JSON.stringify(record));
    for (const [week, answers] of Object.entries(m.reviews)) prints.set(`w:${week}`, JSON.stringify(answers));
  }
  return prints;
}

/**
 * 把 source 裡這幾個單位的內容蓋到 target 上（source 沒有的就從 target 刪掉），回傳 target。
 * 兩邊都是還沒驗證的紀錄，交給 store.ts 的 merge 檢查
 */
export function overlayDays(target: Record<string, unknown>, source: Record<string, unknown>, keys: Iterable<string>): Record<string, unknown> {
  const table = (o: Record<string, unknown>, field: string): Record<string, unknown> => {
    const v = o[field];
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) return v as Record<string, unknown>;
    const t: Record<string, unknown> = {};
    o[field] = t;
    return t;
  };
  for (const key of keys) {
    const date = key.slice(2);
    const names: string[] = key.startsWith('w:') ? ['reviews'] : key.startsWith('d:') ? fields.map(([f]) => f) : [];
    for (const field of names) {
      const from = table(source, field)[date];
      const to = table(target, field);
      if (from === undefined) delete to[date];
      else to[date] = structuredClone(from);
    }
  }
  return target;
}
