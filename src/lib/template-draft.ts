import type { Activity, BlockType, Mode } from '../types';
import { ANY_STAGE } from '../config/schedule';
import { isSleepTime, modeOfPins, newId, parseTimeInput, sleepRange, STEP_MIN } from './blocks';
import { dayEndMin, fmtTime, toMin } from './time';

// 設定頁編輯每週範本時的草稿與檢查。只放純運算，不碰儲存，方便單獨測試。
// 草稿是某一天的活動清單，欄位照使用者輸入的文字留著，按儲存時才檢查、轉成 Activity。
// 每一天有自己的就寢時間（草稿的 sleep），活動不能排到它之後。運算用的 sleep 參數是分鐘數，由呼叫的人用 draftSleepMin 算好傳入。

/**
 * 草稿裡的一個活動。start、minutes 是輸入欄位的文字，儲存時才檢查。stage 是階段 id，不是浮動事項時是空字串。
 * repeat 是浮動事項一天可以做好幾次，不是浮動事項時是 false。
 * type 是空字串表示還沒選（新增的活動要自己選類型）
 */
export interface ActRow {
  id: string;
  label: string;
  type: BlockType | '';
  mode: Mode;
  start: string;
  minutes: string;
  stage: string;
  repeat: boolean;
}

export interface TemplateDraft {
  /** 每週範本的星期（0=日）。特殊日範本的草稿是 -1 */
  day: number;
  /** 特殊日範本的草稿：範本的 id。沒有就是每週範本的某一天 */
  preset?: string;
  rows: ActRow[];
  /** 這一天的就寢時間欄位的文字，儲存時才檢查 */
  sleep: string;
  /** 開始編輯時的就寢時間 */
  origSleep: string;
  /** 這一天的主題，可以空白 */
  theme: string;
  origTheme: string;
  /** 開始編輯時的內容，用來判斷有沒有改過 */
  orig: string;
  /** 上一次按儲存時找到的問題，標在欄位旁邊 */
  problems: RowProblem[];
}

export type RowField = 'label' | 'type' | 'start' | 'minutes' | 'stage';

export interface RowProblem {
  index: number;
  field: RowField;
  message: string;
}

const toRow = (a: Activity): ActRow => ({
  id: a.id,
  label: a.label,
  type: a.type,
  mode: a.mode,
  start: a.start ?? '',
  minutes: String(a.minutes),
  stage: a.stage ?? '',
  repeat: a.mode === 'float' && !!a.repeat,
});

const snapshot = (rows: ActRow[]) => JSON.stringify(rows);

/** 開始編輯某一天：清單照範本的順序（固定與任務照時間，浮動事項照按鈕順序） */
export function startTemplateDraft(day: number, acts: Activity[], sleep: string, theme = ''): TemplateDraft {
  const rows = order(acts).map(toRow);
  return { day, rows, sleep, origSleep: sleep, theme, origTheme: theme, orig: snapshot(rows), problems: [] };
}

/** 就寢時間改了沒（2330 和 23:30 算一樣） */
/**
 * 開始編輯某個特殊日範本。範本沒有自己的就寢時間與主題，套用到哪一天就照那天的，
 * 所以兩個欄位留空、不會變；時間條最晚畫到一天的最後（見 draftSleepMin）
 */
export function startPresetDraft(id: string, acts: Activity[]): TemplateDraft {
  return { ...startTemplateDraft(-1, acts, '', ''), preset: id };
}

export const isSleepDirty = (d: TemplateDraft): boolean => (parseTimeInput(d.sleep) ?? d.sleep) !== d.origSleep;

/** 主題改了沒（前後的空白不算） */
export const isThemeDirty = (d: TemplateDraft): boolean => d.theme.trim() !== d.origTheme;

export const isTemplateDirty = (d: TemplateDraft): boolean => snapshot(d.rows) !== d.orig || isSleepDirty(d) || isThemeDirty(d);

/** 草稿裡的就寢時間（分鐘）：格式不對或不在範圍內時，先照存過的算，儲存時才擋 */
export function draftSleepMin(d: TemplateDraft): number {
  // 特殊日範本照最晚能設的就寢時間，套用到某一天時再照那天的就寢時間檢查
  if (d.preset) return dayEndMin() - STEP_MIN;
  const t = parseTimeInput(d.sleep);
  return toMin(t && isSleepTime(t) ? t : d.origSleep);
}

/** 就寢時間欄位有問題時的訊息，沒問題是 null */
export function sleepProblem(d: TemplateDraft): string | null {
  if (d.preset) return null;
  const t = parseTimeInput(d.sleep);
  const [lo, hi] = sleepRange();
  return t && isSleepTime(t) ? null : `就寢時間請用 24 小時制，在 ${lo} 到 ${hi} 之間，例如 2330 或 23:30。`;
}

/** 新增的任務預設多長 */
const NEW_MINUTES = 60;

/**
 * 新增的任務放在哪裡：從 from 到就寢之間，第一個放得下 NEW_MINUTES 的空白；都放不下就放進最長的空白，
 * 長度縮成那段空白。沒有空白回傳 null（開始時間留白，自己填）。
 */
export function firstGap(rows: ActRow[], from: number, sleep: number): { start: number; minutes: number } | null {
  const spans = rows.flatMap(r => spanOf(r) ?? []).sort((a, b) => a.start - b.start);
  const gaps: [number, number][] = [];
  let reach = from;
  for (const sp of spans) {
    if (sp.start > reach) gaps.push([reach, sp.start]);
    reach = Math.max(reach, sp.end);
  }
  if (reach < sleep) gaps.push([reach, sleep]);
  const fit = gaps.find(([a, b]) => b - a >= NEW_MINUTES);
  if (fit) return { start: fit[0], minutes: NEW_MINUTES };
  const longest = gaps.sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0];
  return longest && longest[1] - longest[0] >= STEP_MIN ? { start: longest[0], minutes: longest[1] - longest[0] } : null;
}

/**
 * 新增一個任務，回傳它在清單上的位置。時間放進 from 之後第一個空白（見 firstGap），
 * 馬上出現在時間條上可以拖；類型留白，要自己選
 */
export function addRow(d: TemplateDraft, from: number, sleep: number): number {
  const gap = firstGap(d.rows, from, sleep);
  const id = newId();
  d.rows.push({
    id, label: '', type: '', mode: 'press',
    start: gap ? fmtTime(gap.start) : '', minutes: String(gap?.minutes ?? NEW_MINUTES), stage: '', repeat: false,
  });
  sortRows(d);
  return d.rows.findIndex(r => r.id === id);
}

export function removeRow(d: TemplateDraft, i: number): ActRow | undefined {
  const [row] = d.rows.splice(i, 1);
  d.problems = [];
  return row;
}

/** 改某一列的一個欄位（輸入什麼就存什麼，儲存時才檢查）。一天做好幾次的勾選用 setRepeat */
export function setRow(d: TemplateDraft, i: number, field: keyof Omit<ActRow, 'id' | 'repeat'>, value: string): void {
  const row = d.rows[i];
  if (!row) return;
  if (field === 'type') row.type = value as BlockType;
  else if (field === 'mode') {
    // 選單只分「時段」與「浮動事項」：從浮動事項換回時段時先是任務（兩個都不釘），釘子另外切換（見 setPin）
    row.mode = value === 'float' ? 'float' : row.mode === 'float' ? 'press' : row.mode;
    if (row.mode !== 'float') {
      // 只有浮動事項有階段，也只有浮動事項能一天做好幾次
      row.stage = '';
      row.repeat = false;
    }
  }
  else row[field] = value;
}

/** 時段釘住或拔掉開始（which 為 start）或結束，回傳新的 mode。浮動事項沒有釘子 */
export function setPin(d: TemplateDraft, i: number, which: 'start' | 'end'): Mode | undefined {
  const row = d.rows[i];
  if (!row || row.mode === 'float') return undefined;
  const s = row.mode === 'clock' || row.mode === 'start';
  const e = row.mode === 'clock' || row.mode === 'end';
  row.mode = which === 'start' ? modeOfPins(!s, e) : modeOfPins(s, !e);
  return row.mode;
}

/** 浮動事項勾選或取消「一天可以做好幾次」 */
export function setRepeat(d: TemplateDraft, i: number, on: boolean): void {
  const row = d.rows[i];
  if (row?.mode === 'float') row.repeat = on;
}

/** 整天換成另一份活動（例如預設範本），還沒儲存 */
export function replaceRows(d: TemplateDraft, acts: Activity[]): void {
  d.rows = order(acts).map(toRow);
  d.problems = [];
}

/** 範本的順序：固定與任務依開始時間，浮動事項排在後面，彼此照原本的先後 */
function order(acts: Activity[]): Activity[] {
  const timed = acts.filter(a => a.mode !== 'float').sort((a, b) => toMin(a.start!) - toMin(b.start!));
  return [...timed, ...acts.filter(a => a.mode === 'float')];
}

/**
 * 儲存前的檢查：名稱、時間格式、長度、就寢前結束；固定和任務都是排在時間表上的任務，彼此不能重疊；
 * 起床一天最多一個。浮動事項可以不填開始時間，填了是目標時間，但要選一個現有的先後階段（stageIds）或不分先後。
 * 有給 typeIds（還在用的類型）時，類型也要是其中之一，例如還原成預設後用到已經刪掉的類型。
 */
export function templateProblems(rows: ActRow[], stageIds: string[], sleep: number, typeIds?: string[]): RowProblem[] {
  const out: RowProblem[] = [];
  const spans: { index: number; start: number; end: number }[] = [];
  rows.forEach((r, index) => {
    if (!r.label.trim()) out.push({ index, field: 'label', message: '請輸入名稱。' });
    if (!r.type) out.push({ index, field: 'type', message: '請選擇類型。' });
    else if (typeIds && !typeIds.includes(r.type)) out.push({ index, field: 'type', message: '這個類型已經刪掉了，請改選別的類型。' });
    else if (r.type === 'rest' && r.mode !== 'float') {
      out.push({ index, field: 'type', message: '休息就是任務之間的空白，不用排成固定或任務。' });
    }
    if (r.mode === 'float' && r.stage !== ANY_STAGE && !stageIds.includes(r.stage)) out.push({ index, field: 'stage', message: '請選擇先後階段。' });
    const minutes = Number(r.minutes);
    const okLen = r.minutes.trim() !== '' && Number.isInteger(minutes) && minutes >= STEP_MIN;
    if (!okLen) out.push({ index, field: 'minutes', message: `長度至少 ${STEP_MIN} 分鐘，請填整數。` });
    const raw = r.start.trim();
    const start = raw ? parseTimeInput(raw) : null;
    if (raw && !start) {
      out.push({ index, field: 'start', message: '開始時間請用 24 小時制，例如 1400 或 14:00。' });
    } else if (r.mode !== 'float' && !start) {
      out.push({ index, field: 'start', message: '固定和任務要填開始時間。' });
    } else if (start && okLen && r.mode !== 'float') {
      const s = toMin(start);
      if (s + minutes > sleep) out.push({ index, field: 'start', message: `要在就寢時間 ${fmtTime(sleep)} 前結束，不延後睡眠來補進度。` });
      else spans.push({ index, start: s, end: s + minutes });
    } else if (start && toMin(start) >= sleep) {
      out.push({ index, field: 'start', message: `目標時間要在就寢時間 ${fmtTime(sleep)} 之前。` });
    }
  });
  out.push(...overlapsOf(rows, spans));
  rows
    .map((r, index) => ({ r, index }))
    .filter(({ r }) => r.type === 'wake')
    .slice(1)
    .forEach(({ index }) => out.push({ index, field: 'type', message: '一天只能有一個起床。' }));
  return out.sort((p, q) => p.index - q.index);
}

/** 固定或任務的一列在時間條上的位置（分鐘），開始時間或長度還不完整就是 null。不檢查就寢 */
export function spanOf(r: ActRow): { start: number; end: number } | null {
  if (r.mode === 'float') return null;
  const start = parseTimeInput(r.start);
  const minutes = Number(r.minutes);
  if (!start || !Number.isInteger(minutes) || minutes < STEP_MIN) return null;
  return { start: toMin(start), end: toMin(start) + minutes };
}

/** 重疊：兩邊都標，訊息寫出和誰、從幾點開始重疊 */
function overlapsOf(rows: ActRow[], spans: { index: number; start: number; end: number }[]): RowProblem[] {
  const out: RowProblem[] = [];
  const name = (i: number) => rows[i].label.trim() || `時段 ${i + 1}`;
  for (let a = 0; a < spans.length; a++) {
    for (let b = a + 1; b < spans.length; b++) {
      const x = spans[a];
      const y = spans[b];
      const s = Math.max(x.start, y.start);
      if (Math.min(x.end, y.end) <= s) continue;
      out.push({ index: x.index, field: 'start', message: `和「${name(y.index)}」在 ${fmtTime(s)} 重疊。` });
      out.push({ index: y.index, field: 'start', message: `和「${name(x.index)}」在 ${fmtTime(s)} 重疊。` });
    }
  }
  return out;
}

/** 編輯中就看得到的重疊，不用等按儲存 */
export const liveOverlaps = (rows: ActRow[]): RowProblem[] =>
  overlapsOf(rows, rows.flatMap((r, index) => {
    const sp = spanOf(r);
    return sp ? [{ index, ...sp }] : [];
  }));

/**
 * 照時間重新排清單：固定與任務依開始時間，還沒填好時間的排在它們後面，浮動事項在最後，
 * 同一類照原本的先後。順序有變就清掉上一次儲存時的問題（位置對不上了）。回傳順序有沒有變
 */
export function sortRows(d: TemplateDraft): boolean {
  const key = (r: ActRow) => {
    if (r.mode === 'float') return 2 * 1440;
    const sp = spanOf(r);
    const start = parseTimeInput(r.start);
    return sp ? sp.start : start ? toMin(start) : 1440;
  };
  const before = d.rows.map(r => r.id).join();
  d.rows = d.rows.map((r, i) => ({ r, i })).sort((a, b) => key(a.r) - key(b.r) || a.i - b.i).map(x => x.r);
  const changed = d.rows.map(r => r.id).join() !== before;
  if (changed) d.problems = [];
  return changed;
}

/**
 * 時間條上的活動（有完整時間的固定與任務），依 id 排列。清單重排時這個順序不變，
 * 所以拖動途中清單可以跟著重排，時間條上被拖的那一塊還是同一個元素。回傳每一塊對應的列與它在清單上的位置
 */
export function stripRows(rows: ActRow[]): { row: ActRow; index: number }[] {
  return rows
    .map((row, index) => ({ row, index }))
    .filter(x => spanOf(x.row))
    .sort((a, b) => (a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0));
}

/** 時間條上整塊移動第 i 列，長度不變：最早到 earliest（時間條左端），最晚到就寢 */
export function moveTemplateRow(d: TemplateDraft, i: number, start: number, earliest: number, sleep: number): void {
  const r = d.rows[i];
  const sp = r && spanOf(r);
  if (!sp) return;
  const len = sp.end - sp.start;
  r.start = fmtTime(Math.min(Math.max(start, earliest), sleep - len));
}

/** 時間條上改第 i 列的長度（拉結束時間）：至少 5 分鐘，最晚到就寢 */
export function resizeTemplateRow(d: TemplateDraft, i: number, end: number, sleep: number): void {
  const r = d.rows[i];
  const sp = r && spanOf(r);
  if (!sp) return;
  r.minutes = String(Math.min(Math.max(end, sp.start + STEP_MIN), sleep) - sp.start);
}

/** 檢查通過的草稿轉成範本裡的活動，依範本的順序排好 */
export function toActivities(rows: ActRow[]): Activity[] {
  return order(
    rows.map(r => {
      const a: Activity = { id: r.id, label: r.label.trim(), type: r.type as BlockType, mode: r.mode, minutes: Number(r.minutes) };
      const start = r.start.trim() ? parseTimeInput(r.start) : null;
      if (start) a.start = start;
      if (r.mode === 'float') a.stage = r.stage;
      if (r.mode === 'float' && r.repeat) a.repeat = true;
      return a;
    }),
  );
}

/** 儲存前檢查：問題記在草稿上，回傳有沒有問題 */
export function checkTemplateDraft(d: TemplateDraft, stageIds: string[], sleep: number, typeIds?: string[]): boolean {
  d.problems = templateProblems(d.rows, stageIds, sleep, typeIds);
  return d.problems.length === 0;
}

/** 檢查通過後儲存：回傳要存的活動，草稿換成存好的樣子 */
export function commitTemplateDraft(d: TemplateDraft): Activity[] {
  const acts = toActivities(d.rows);
  d.rows = acts.map(toRow);
  d.orig = snapshot(d.rows);
  d.sleep = d.origSleep = parseTimeInput(d.sleep) ?? d.sleep;
  d.theme = d.origTheme = d.theme.trim();
  return acts;
}

/** 只複製活動（例如特殊日範本與星期之間），就寢時間與主題不動，還沒儲存 */
export function copyActsFrom(d: TemplateDraft, src: TemplateDraft): void {
  d.rows = src.rows.map(r => ({ ...r }));
  d.problems = [];
}

/** 把另一天的活動（草稿裡的內容）複製過來，還沒儲存 */
export function copyRowsFrom(d: TemplateDraft, src: TemplateDraft): void {
  d.rows = src.rows.map(r => ({ ...r }));
  d.sleep = src.sleep;
  d.theme = src.theme;
  d.problems = [];
}
