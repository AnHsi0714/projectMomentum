import { DEFAULT_HABITS, DEFAULT_QUESTIONS } from '../config/habits';
import { DEFAULT_TYPES } from '../config/kinds';
import { DEFAULT_STAGES, DEFAULT_TEMPLATE } from '../config/schedule';
import type { AppData, Block, Entry, Settings, Todo } from '../types';
import {
  applySleepTimes, blocksOf, isBlockType, isTime, legacyType, parseBlocks, parseColors, parseDayStart, parseHabits, parsePending, parsePresets, parseQuestions, parseSleepTimes, parseStages, parseThemes,
  parseTemplate, parseTypes, withBuiltinTypes,
} from './blocks';
import { fileBackend } from './storage/file';
import { readLocal, writeLocal, type Store } from './storage/local';
import { changedMonths, printMonths, splitMonths, type MonthPrints } from './storage/months';
import type { StorageBackend } from './storage/types';
import { clockMin, parseKey, setDayStart, toMin } from './time';

// 紀錄（AppData）與設定（Settings）交給後端存（現在是開發伺服器的檔案，見 storage/），瀏覽器也各留一份暫存。
// 這裡負責驗證、舊資料轉換與存檔的時機。

export type SaveStatus = 'saved' | 'local' | 'saving' | 'error';

const emptyData = (): AppData => ({
  checks: {}, schedules: {}, pending: {}, log: {}, confirmed: {}, recover: {}, notes: {}, todos: {}, reviews: {},
});

export const data: AppData = emptyData();

export const settings: Settings = {
  dayStart: '00:00',
  template: parseTemplate(DEFAULT_TEMPLATE, DEFAULT_TEMPLATE),
  stages: parseStages(DEFAULT_STAGES, DEFAULT_STAGES),
  sleep: parseSleepTimes(undefined),
  themes: parseThemes(undefined),
  presets: [],
  questions: parseQuestions(DEFAULT_QUESTIONS, DEFAULT_QUESTIONS),
  habits: parseHabits(DEFAULT_HABITS, DEFAULT_HABITS),
  colors: [],
  types: parseTypes(DEFAULT_TYPES, DEFAULT_TYPES, DEFAULT_HABITS),
  welcomed: false,
};

let backend: StorageBackend = fileBackend;
/** 換成雲端後端，要在 load 之前呼叫 */
export const useBackend = (b: StorageBackend): void => { backend = b; };

/** 紀錄與設定分開存：存檔時只寫有變動的那個 */
const value = (which: Store): unknown => (which === 'data' ? data : settings);
const dirty = new Set<Store>();
/** 上次存到後端時每個月份的內容，存紀錄時只交出變動的月份 */
let savedMonths: MonthPrints = new Map();

let status: SaveStatus = 'local';
let onStatus: (s: SaveStatus) => void = () => {};
export const setStatusListener = (fn: (s: SaveStatus) => void) => { onStatus = fn; };
const setStatus = (s: SaveStatus) => { status = s; onStatus(s); };
/** 儲存狀態的文字，照目前的後端 */
export const statusText = (s: SaveStatus): string => (s === 'saving' ? '儲存中…' : backend.labels[s]);

/**
 * 舊版的資料多一個 modes（每天選正常、調整、恢復），讀進來時轉成新格式。
 * 更早的版本把每週範本（template）也放在紀錄裡，讀進來時搬到設定。
 */
type StoredData = Partial<AppData> & {
  modes?: unknown; template?: unknown; stages?: unknown; sleep?: unknown; questions?: unknown; types?: unknown; habits?: unknown; colors?: unknown; dayStart?: unknown; themes?: unknown; presets?: unknown;
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * 舊版的時間表是陣列，沒有 id。讀進來後和原定時間表內容相同的時段沿用原定的 id，
 * 沒調整過的日子才能認出來、不留調整紀錄。
 */
function adoptBaseIds(blocks: Block[], base: Block[]): Block[] {
  const used = new Set<string>();
  return blocks.map(b => {
    if (!/^m\d+$/.test(b.id)) return b;
    const same = base.find(o => !used.has(o.id) && o.start === b.start && o.end === b.end && o.label === b.label && o.type === b.type);
    if (!same) return b;
    used.add(same.id);
    return { ...b, id: same.id };
  });
}

/** 一段實際紀錄的格式是否正確 */
function parseEntry(raw: unknown): Entry | null {
  if (!isRecord(raw)) return null;
  const { ref, label, type, start, end, cut, float, long, part } = raw;
  if (typeof ref !== 'string' || typeof label !== 'string' || !isBlockType(type) || !isTime(start)) return null;
  if (end !== undefined && (!isTime(end) || toMin(end) < toMin(start))) return null;
  const e: Entry = { ref, label, type: legacyType(type, label), start };
  if (end !== undefined) e.end = end;
  if (cut === true) e.cut = true;
  if (float === true) e.float = true;
  if (long === true) e.long = true;
  if (part === true && float !== true) e.part = true;
  return e;
}

/**
 * 讀取設定。每週範本沒有時用預設範本，某一天格式不對，那一天退回預設；
 * 先後階段沒有或格式不對，用預設的階段
 */
function mergeSettings(src: Partial<Record<keyof Settings, unknown>>) {
  // 一天的分界點最先讀：之後的時間都照它換算。再來是就寢時間：範本裡的活動要在就寢前結束
  settings.dayStart = parseDayStart(src.dayStart);
  setDayStart(clockMin(settings.dayStart));
  settings.sleep = parseSleepTimes(src.sleep);
  applySleepTimes(settings.sleep);
  settings.themes = parseThemes(src.themes);
  settings.presets = parsePresets(src.presets);
  settings.template = parseTemplate(src.template, DEFAULT_TEMPLATE);
  settings.stages = parseStages(src.stages, DEFAULT_STAGES);
  settings.questions = parseQuestions(src.questions, DEFAULT_QUESTIONS);
  // 習慣與自訂顏色要先讀：類型對應到不存在的習慣或顏色時拿掉
  settings.habits = parseHabits(src.habits, DEFAULT_HABITS);
  settings.colors = parseColors(src.colors);
  settings.types = withBuiltinTypes(parseTypes(src.types, DEFAULT_TYPES, settings.habits, settings.colors));
  // 已經有每週範本的設定檔是用過一陣子的，不再顯示第一次開啟的歡迎卡
  settings.welcomed = src.welcomed === true || src.template !== undefined;
}

/**
 * 每週回顧的回答。舊版照問題序號（0 起）存，換成預設問題的 id（0 是 q1，見 DEFAULT_QUESTIONS）；
 * 已經是 id 的照舊。不是文字或空白的回答丟掉，整週都沒有回答的那一週也拿掉。
 */
function parseReviews(raw: unknown): AppData['reviews'] {
  const out: AppData['reviews'] = {};
  if (!isRecord(raw)) return out;
  for (const [week, answers] of Object.entries(raw)) {
    if (!isRecord(answers)) continue;
    const kept: Record<string, string> = {};
    for (const [key, text] of Object.entries(answers)) {
      if (typeof text !== 'string' || !text.trim()) continue;
      const id = /^\d+$/.test(key) ? `q${Number(key) + 1}` : key;
      // 同一題新舊兩種寫法都有時，留 id 的那一份
      if (!(id in kept) || id === key) kept[id] = text;
    }
    if (Object.keys(kept).length) out[week] = kept;
  }
  return out;
}

/** 待辦事項的長度上限（字數），輸入框照這個限制 */
export const TODO_MAX = 60;

/**
 * 待辦事項：格式不對或沒有文字的丟掉，同一天 id 重複的只留第一個，沒有待辦的日子拿掉。
 * 類別只檢查是不是文字：設定裡找不到的照 id 顯示，和紀錄裡的類型一樣
 */
function parseTodos(raw: unknown): AppData['todos'] {
  const out: AppData['todos'] = {};
  if (!isRecord(raw)) return out;
  for (const [day, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue;
    const kept: Todo[] = [];
    for (const item of list) {
      if (!isRecord(item)) continue;
      const { id, text, type, done } = item;
      if (typeof id !== 'string' || !id || typeof text !== 'string' || !text.trim() || kept.some(t => t.id === id)) continue;
      const t: Todo = { id, text: text.trim().slice(0, TODO_MAX) };
      if (isBlockType(type)) t.type = type;
      if (done === true) t.done = true;
      kept.push(t);
    }
    if (kept.length) out[day] = kept;
  }
  return out;
}

/** 讀取紀錄。要先讀設定：調整過的時間表要和每週範本比對 */
function merge(src: StoredData) {
  const { modes, ...rest } = src;
  // 範本與階段在設定裡，由 mergeSettings 讀
  delete rest.template;
  delete rest.stages;
  delete rest.sleep;
  delete rest.questions;
  delete rest.types;
  delete rest.habits;
  delete rest.colors;
  delete rest.dayStart;
  delete rest.themes;
  delete rest.presets;
  Object.assign(data, emptyData(), rest);
  data.reviews = parseReviews(data.reviews);
  data.todos = parseTodos(data.todos);

  // 舊版手動勾的起床（sleep）拿掉：起床改依起床時間判斷，不看勾選
  if (isRecord(data.checks)) {
    for (const day of Object.values(data.checks)) if (isRecord(day)) delete day.sleep;
  }

  // 只留下格式正確、而且真的和原定時間表不同的調整紀錄，壞掉的那一天退回原定時間表。
  // 舊紀錄裡的自由時間、彈性時間與生活時段（吃飯、洗澡、休息）會在 parseBlocks 拿掉
  const schedules: AppData['schedules'] = {};
  if (isRecord(data.schedules)) {
    for (const [day, raw] of Object.entries(data.schedules)) {
      const parsed = parseBlocks(raw);
      const original = blocksOf(settings.template[parseKey(day).getDay()]);
      const blocks = parsed && adoptBaseIds(parsed, original);
      if (blocks && JSON.stringify(blocks) !== JSON.stringify(original)) schedules[day] = blocks;
    }
  }
  data.schedules = schedules;

  const pending: AppData['pending'] = {};
  if (isRecord(data.pending)) {
    for (const [day, raw] of Object.entries(data.pending)) {
      const blocks = parsePending(raw);
      if (blocks.length) pending[day] = blocks;
    }
  }
  data.pending = pending;

  // 實際紀錄：格式不對的那一段丟掉。同一天最多只能有一段沒結束，多的從最早的開始補上結束時間
  const log: AppData['log'] = {};
  if (isRecord(data.log)) {
    for (const [day, raw] of Object.entries(data.log)) {
      const entries = Array.isArray(raw) ? raw.map(parseEntry).filter((e): e is Entry => e !== null) : [];
      const open = entries.filter(e => !e.end);
      open.slice(0, -1).forEach(e => (e.end = e.start));
      if (entries.length) log[day] = entries;
    }
  }
  data.log = log;

  const confirmed: AppData['confirmed'] = {};
  if (isRecord(data.confirmed)) {
    for (const [day, on] of Object.entries(data.confirmed)) if (on === true) confirmed[day] = true;
  }
  data.confirmed = confirmed;

  // 恢復模式：新版是取消的時段 id。舊版是勾選當下過了幾分鐘，當時只取消運動，
  // 所以換成那天結束時間晚於它的運動時段；更舊的 modes 選過恢復的，整天的運動都算取消（從 0 分鐘算起）
  const recover: AppData['recover'] = {};
  const legacyRecover = (day: string, since: number): string[] =>
    (data.schedules[day] ?? blocksOf(settings.template[parseKey(day).getDay()]))
      .filter(b => b.type === 'exercise' && toMin(b.end) > since)
      .map(b => b.id);
  if (isRecord(data.recover)) {
    for (const [day, raw] of Object.entries(data.recover as Record<string, unknown>)) {
      const ids = Array.isArray(raw)
        ? raw.filter((id): id is string => typeof id === 'string')
        : typeof raw === 'number' && raw >= 0 && raw <= 2 * 24 * 60 ? legacyRecover(day, raw) : [];
      if (ids.length) recover[day] = [...new Set(ids)];
    }
  }
  if (isRecord(modes)) {
    for (const [day, mode] of Object.entries(modes)) {
      if (mode !== 'recover' || recover[day]) continue;
      const ids = legacyRecover(day, 0);
      if (ids.length) recover[day] = ids;
    }
  }
  data.recover = recover;
}

const isEmpty = (d: object) =>
  !d || Object.values(d).every(v => !v || Object.keys(v).length === 0);

/**
 * 啟動時載入：優先讀後端；讀不到（沒有伺服器）時退回瀏覽器暫存。
 * 後端的紀錄是空的但瀏覽器有舊資料，遷移到後端；設定沒有範本但紀錄裡有（舊版），搬到設定。
 */
export async function load(): Promise<void> {
  const local = readLocal('data');
  const localSettings = readLocal('settings');
  try {
    const remote = await backend.load();
    const migrate = isEmpty(remote.data) && !isEmpty(local);
    const src = (migrate ? local : remote.data) as StoredData;
    const moveTemplate = remote.settings.template === undefined && src.template !== undefined;
    mergeSettings(moveTemplate ? { template: src.template } : remote.settings);
    merge(src);
    // 遷移時後端還沒有任何月份，全部都要寫
    savedMonths = migrate ? new Map() : printMonths(splitMonths(data));
    setStatus('saved');
    if (migrate || moveTemplate) {
      dirty.add('data');
      dirty.add('settings');
      await flush();
    }
  } catch {
    const src = local as StoredData;
    mergeSettings(localSettings.template !== undefined ? localSettings : { template: src.template });
    merge(src);
    setStatus('local');
  }
}

/**
 * 從後端重新讀一次：另一台裝置可能改過。還有沒存完的變更、或剛才讀不到後端時不讀，免得蓋掉這裡的變更。
 * 回傳有沒有讀
 */
export async function refresh(): Promise<boolean> {
  const idle = () => status === 'saved' && dirty.size === 0;
  if (!idle()) return false;
  const remote = await backend.load();
  if (!idle()) return false; // 讀的時候又改了東西
  mergeSettings(remote.settings);
  merge(remote.data as StoredData);
  savedMonths = printMonths(splitMonths(data));
  writeLocal('data', data);
  writeLocal('settings', settings);
  return true;
}

/** 紀錄交給後端：沒有月份變動就不寫 */
async function saveData(): Promise<void> {
  const months = splitMonths(data);
  const prints = printMonths(months);
  const changed = changedMonths(months, prints, savedMonths);
  if (Object.keys(changed).length === 0) return;
  await backend.saveData(changed, data);
  savedMonths = prints;
}

async function flush(): Promise<void> {
  const todo = [...dirty];
  dirty.clear();
  todo.forEach(w => writeLocal(w, value(w)));
  if (status === 'local') return; // 沒有後端，只存瀏覽器
  try {
    for (const w of todo) await (w === 'data' ? saveData() : backend.saveSettings(settings));
    setStatus('saved');
  } catch {
    todo.forEach(w => dirty.add(w)); // 下一次存檔再試
    setStatus('error');
  }
}

let timer: number | undefined;

/** 不等延遲，馬上把還沒存的變更交給後端（例如登出前） */
export async function saveNow(): Promise<void> {
  clearTimeout(timer);
  if (dirty.size) await flush();
}

/** 紀錄變更後呼叫；稍微延遲合併多次輸入 */
export function save(which: Store = 'data'): void {
  dirty.add(which);
  writeLocal(which, value(which));
  if (status !== 'local') setStatus('saving');
  clearTimeout(timer);
  timer = window.setTimeout(flush, 400);
}

/** 設定變更後呼叫 */
export const saveSettings = (): void => save('settings');

/**
 * 備份檔是一個 JSON：紀錄加上設定（每週範本 template、先後階段 stages、就寢時間 sleep、每天的主題 themes、特殊日範本 presets、回顧問題 questions、
 * 類型 types、習慣 habits、自訂顏色 colors、一天的分界點 dayStart），匯入時設定搬回設定檔
 */
export function exportJson(): void {
  const blob = new Blob([JSON.stringify({ ...data, ...settings }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `momentum-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function importJson(file: File): Promise<void> {
  const parsed: unknown = JSON.parse(await file.text());
  if (!isRecord(parsed)) throw new Error('備份檔格式不正確');
  const src = parsed as StoredData;
  // 舊備份沒有的設定項目不動目前的設定
  const keys = ['dayStart', 'template', 'stages', 'sleep', 'themes', 'presets', 'questions', 'types', 'habits', 'colors'] as const;
  if (keys.some(k => src[k] !== undefined)) {
    mergeSettings(Object.fromEntries(keys.map(k => [k, src[k] ?? settings[k]])));
    save('settings');
  }
  merge(src);
  save('data');
}
