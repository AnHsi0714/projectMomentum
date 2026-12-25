import type { Block } from '../types';

export const pad = (n: number) => String(n).padStart(2, '0');

// 一天的分界點：一天從 dayStart 開始，到隔天的 dayStart 結束（設定裡的 dayStart，預設 00:00）。
// 例如分界點是 04:00，12/25 這一天就是 12/25 04:00 到 12/26 04:00，凌晨 01:30 算 12/25 的尾巴。
// 時間一律存成 HH:MM；換成分鐘數時，早於分界點的當成隔天，加上 1440（例如 01:30 是 1530），先後與長度才算得對。

let dayStart = 0;

/** 換一天的分界點（分鐘，0 到 1435）。讀設定檔或儲存設定時呼叫，要在讀紀錄之前 */
export const setDayStart = (min: number): void => {
  dayStart = min;
};

/** 一天的分界點（分鐘） */
export const dayStartMin = (): number => dayStart;

/** 一天的最後一分鐘（分鐘數），就寢時間最晚到這之前 5 分鐘 */
export const dayEndMin = (): number => dayStart + 24 * 60;

/** 時鐘上的時分換成分鐘數，不管分界點 */
export const clockMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

/** HH:MM 換成這一天從 00:00 算起的分鐘數；早於分界點的是隔天，大於等於 1440 */
export const toMin = (t: string) => {
  const m = clockMin(t);
  return m < dayStart ? m + 24 * 60 : m;
};

/** 這個時間是不是已經過了午夜、在隔天的時鐘上（例如分界點 04:00 時的 01:30） */
export const isNextDay = (t: string): boolean => toMin(t) >= 24 * 60;

/** 本地日期 YYYY-MM-DD */
export const dkey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const parseKey = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/**
 * 現在時間。開發時可以用網址 ?now=21:15 指定時分，日期仍是今天，時間會停在那一刻，
 * 方便在任何時候檢查「現在」區塊與進度尺。正式建置不理會這個參數。
 */
export function currentTime(): Date {
  const d = new Date();
  if (import.meta.env.DEV) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(new URLSearchParams(location.search).get('now') ?? '');
    if (m) d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  }
  return d;
}

/** 現在算哪一天：還沒到分界點的凌晨算前一天 */
export const logicalDay = (now: Date): Date => {
  const d = new Date(now.getTime() - dayStart * 60_000);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

/** 今天的日期 key（照分界點） */
export const todayKey = (now: Date): string => dkey(logicalDay(now));

export const isToday = (d: Date) => dkey(d) === todayKey(currentTime());

/** 現在換成今天從 00:00 算起的分鐘數（照分界點，凌晨會大於 1440） */
export const nowMin = (now: Date): number => toMin(`${pad(now.getHours())}:${pad(now.getMinutes())}`);

/** 11月13日 */
export const fmtMD = (d: Date) => `${d.getMonth() + 1}月${d.getDate()}日`;

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

export const isSameWeek = (a: Date, b: Date) => dkey(mondayOf(a)) === dkey(mondayOf(b));

export function weekDates(d: Date): Date[] {
  const m = mondayOf(d);
  return Array.from({ length: 7 }, (_, i) => addDays(m, i));
}

export function fmtDur(min: number): string {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} 小時${m ? ` ${m} 分` : ''}` : `${m} 分`;
}

/** 分鐘數轉成 HH:MM（時鐘上的時間，過了午夜的 1530 寫成 01:30） */
export const fmtTime = (min: number) => {
  const m = ((min % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

/**
 * 這一天到現在的分鐘數（從 00:00 算，照分界點）：過去的日子是一天的結尾，今天是現在，還沒到的日子是一天的開始。
 * 時間表上「已完成」與「還沒完成」就以它為界。
 */
export function elapsedMinutes(dateKey: string, now: Date): number {
  const today = todayKey(now);
  if (dateKey < today) return dayEndMin();
  if (dateKey > today) return dayStart;
  return nowMin(now);
}

/** 時段是否已經結束，結束時間就是已完成的界線 */
export const isDone = (b: Pick<Block, 'end'>, elapsed: number) => toMin(b.end) <= elapsed;

export type CurrentInfo =
  | { state: 'in'; idx: number; blocks: Block[]; m: number }
  /** 兩個時段中間的空檔（刪除時段之後會出現），idx 是下一個時段 */
  | { state: 'gap'; idx: number; blocks: Block[]; m: number }
  | { state: 'before' | 'after' | 'empty'; blocks: Block[]; m: number };

/** 判斷現在落在時間表的哪個時段。blocks 要依開始時間排好 */
export function currentInfo(now: Date, blocks: Block[]): CurrentInfo {
  const m = nowMin(now);
  if (!blocks.length) return { state: 'empty', blocks, m };
  const idx = blocks.findIndex(b => m >= toMin(b.start) && m < toMin(b.end));
  if (idx >= 0) return { state: 'in', idx, blocks, m };
  const next = blocks.findIndex(b => m < toMin(b.start));
  if (next === 0) return { state: 'before', blocks, m };
  if (next > 0) return { state: 'gap', idx: next, blocks, m };
  return { state: 'after', blocks, m };
}
