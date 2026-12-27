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
    for (const [day, value] of Object.entries(data[field])) {
      const record = (month(day).days[day] ??= {}) as Record<string, unknown>;
      record[name] = value;
    }
  }
  for (const [week, answers] of Object.entries(data.reviews)) month(week).reviews[week] = answers;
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

/** 每個月份內容的文字，用來比對下一次存檔時哪些月份變了 */
export type MonthPrints = Map<MonthKey, string>;

export const printMonths = (months: Record<MonthKey, MonthDoc>): MonthPrints =>
  new Map(Object.entries(months).map(([k, m]) => [k, JSON.stringify(m)]));

/** 和上次存檔相比有變動的月份；上次有、這次沒有的是 null */
export function changedMonths(months: Record<MonthKey, MonthDoc>, prints: MonthPrints, before: MonthPrints): Record<MonthKey, MonthDoc | null> {
  const changed: Record<MonthKey, MonthDoc | null> = {};
  for (const [k, print] of prints) if (before.get(k) !== print) changed[k] = months[k];
  for (const k of before.keys()) if (!prints.has(k)) changed[k] = null;
  return changed;
}
