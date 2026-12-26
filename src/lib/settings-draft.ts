import { DAY_NAMES } from '../config/schedule';
import { isDayStart, newId, parseTimeInput, sleepTimeOf } from './blocks';
import { clockMin, dayStartMin, setDayStart } from './time';
import { MARK_COLORS } from '../config/kinds';
import type { Activity, CustomColor, Habit, Preset, ReviewQuestion, Settings, Stage, TypeDef, WeekTemplate } from '../types';
import { fitMark } from './color';
import { addPreset, freshPresetName } from './presets';
import { themeFor } from './schedule';
import { addHabit, addQuestion, addStage, addType, moveStage } from './stages';
import {
  checkTemplateDraft, commitTemplateDraft, copyActsFrom, draftSleepMin, isTemplateDirty, replaceRows, sleepProblem, startPresetDraft, startTemplateDraft,
  type ActRow, type TemplateDraft,
} from './template-draft';

// 設定頁的整份草稿：每一天的活動與先後階段都先改在這裡，按一次「儲存」全部寫進設定檔。
// 切換星期不會丟掉改到一半的內容；每一步改動前記一份快照，可以一步一步復原。
// 只放純運算，不碰儲存，方便單獨測試。

export interface SettingsDraft {
  /** 改過或看過的那幾天；沒有的那天就是設定檔裡存的樣子 */
  days: Partial<Record<number, TemplateDraft>>;
  stages: Stage[];
  origStages: string;
  /** 一天的分界點欄位的文字，儲存時才檢查 */
  dayStart: string;
  origDayStart: string;
  /** 回顧問題，只有還在用的（刪掉的不列），依畫面上的順序 */
  questions: ReviewQuestion[];
  origQuestions: string;
  /** 類型，只有還在用的（刪掉的不列），依選單的順序 */
  types: TypeDef[];
  origTypes: string;
  /** 習慣，依「本週」頁的順序 */
  habits: Habit[];
  origHabits: string;
  /** 用調色盤新增的螢光筆顏色 */
  colors: CustomColor[];
  origColors: string;
  /** 特殊日範本的名單（名稱與存過的活動），新的在前面 */
  presets: Preset[];
  origPresets: string;
  /** 打開編輯過的特殊日範本的活動，key 是範本 id。儲存時才寫回 presets */
  presetDays: Record<string, TemplateDraft>;
  /** 復原用的快照，最新的在最後 */
  undo: string[];
}

/** 最多記幾步復原 */
const UNDO_MAX = 50;

const stagesText = (stages: Stage[]) => JSON.stringify(stages);
const questionsText = (questions: ReviewQuestion[]) => JSON.stringify(questions);
const typesText = (types: TypeDef[]) => JSON.stringify(types);
const habitsText = (habits: Habit[]) => JSON.stringify(habits);
const colorsText = (colors: CustomColor[]) => JSON.stringify(colors);
const presetsText = (presets: Preset[]) => JSON.stringify(presets);

const copyPresets = (list: Preset[]): Preset[] => list.map(p => ({ ...p, acts: p.acts.map(a => ({ ...a })) }));

export function startSettingsDraft(saved: Settings): SettingsDraft {
  const stages = saved.stages.map(s => ({ ...s }));
  const questions = saved.questions.filter(q => !q.removed).map(q => ({ ...q }));
  const types = saved.types.filter(t => !t.removed).map(t => ({ ...t }));
  const habits = saved.habits.map(h => ({ ...h }));
  const colors = saved.colors.map(c => ({ ...c }));
  const presets = copyPresets(saved.presets);
  return {
    colors, origColors: colorsText(colors), presets, origPresets: presetsText(presets), presetDays: {},
    days: {}, stages, origStages: stagesText(stages), dayStart: saved.dayStart, origDayStart: saved.dayStart,
    questions, origQuestions: questionsText(questions), types, origTypes: typesText(types), habits, origHabits: habitsText(habits), undo: [],
  };
}

/** 某一天的草稿（活動、就寢時間與主題），還沒有就從設定檔裡存的開始 */
export function dayDraft(sd: SettingsDraft, day: number, saved: WeekTemplate): TemplateDraft {
  return (sd.days[day] ??= startTemplateDraft(day, saved[day] ?? [], sleepTimeOf(day), themeFor(day)));
}

export const stagesDirty = (sd: SettingsDraft): boolean => stagesText(sd.stages) !== sd.origStages;
export const questionsDirty = (sd: SettingsDraft): boolean => questionsText(sd.questions) !== sd.origQuestions;
export const typesDirty = (sd: SettingsDraft): boolean => typesText(sd.types) !== sd.origTypes;
export const habitsDirty = (sd: SettingsDraft): boolean => habitsText(sd.habits) !== sd.origHabits;
export const colorsDirty = (sd: SettingsDraft): boolean => colorsText(sd.colors) !== sd.origColors;

/** 有沒儲存變更的星期，照週一到週日排 */
export const dirtyDays = (sd: SettingsDraft): number[] =>
  [1, 2, 3, 4, 5, 6, 0].filter(day => {
    const d = sd.days[day];
    return d ? isTemplateDirty(d) : false;
  });

/** 一天的分界點改了沒（0400 和 04:00 算一樣） */
export const dayStartDirty = (sd: SettingsDraft): boolean => (parseTimeInput(sd.dayStart) ?? sd.dayStart) !== sd.origDayStart;

export const presetsDirty = (sd: SettingsDraft): boolean => presetsText(sd.presets) !== sd.origPresets;

/** 某個特殊日範本的活動草稿，還沒有就從存過的活動開始 */
export const presetDraft = (sd: SettingsDraft, p: Preset): TemplateDraft => (sd.presetDays[p.id] ??= startPresetDraft(p.id, p.acts));

/** 活動改過、還沒儲存的特殊日範本（刪掉的不算） */
export const dirtyPresets = (sd: SettingsDraft): Preset[] =>
  sd.presets.filter(p => {
    const d = sd.presetDays[p.id];
    return d ? isTemplateDirty(d) : false;
  });

export const isSettingsDirty = (sd: SettingsDraft): boolean =>
  presetsDirty(sd) || dirtyPresets(sd).length > 0 || dayStartDirty(sd) || stagesDirty(sd) || questionsDirty(sd) || typesDirty(sd) || habitsDirty(sd) || colorsDirty(sd) || dirtyDays(sd).length > 0;

/** 還沒儲存的有哪些，給畫面寫成一句話，例如「週一、週三、先後階段」 */
export const dirtyNames = (sd: SettingsDraft): string[] => [
  ...(dayStartDirty(sd) ? ['一天的開始'] : []),
  ...dirtyDays(sd).map(day => `週${DAY_NAMES[day]}`),
  ...(presetsDirty(sd) || dirtyPresets(sd).length ? ['特殊日範本'] : []),
  ...(stagesDirty(sd) ? ['先後階段'] : []),
  ...(typesDirty(sd) || colorsDirty(sd) ? ['類型'] : []),
  ...(habitsDirty(sd) ? ['習慣'] : []),
  ...(questionsDirty(sd) ? ['回顧問題'] : []),
];

// 復原

interface Snapshot {
  days: Record<number, ActRow[]>;
  /** 每一天就寢時間欄位的文字 */
  sleeps: Record<number, string>;
  themes: Record<number, string>;
  dayStart: string;
  stages: Stage[];
  questions: ReviewQuestion[];
  types: TypeDef[];
  habits: Habit[];
  colors: CustomColor[];
  presets: Preset[];
  /** 特殊日範本的活動草稿 */
  presetRows: Record<string, ActRow[]>;
}

const snapshotOf = (sd: SettingsDraft): string => {
  const days: Record<number, ActRow[]> = {};
  const sleeps: Record<number, string> = {};
  const themes: Record<number, string> = {};
  for (const [day, d] of Object.entries(sd.days)) {
    if (!d) continue;
    days[Number(day)] = d.rows;
    sleeps[Number(day)] = d.sleep;
    themes[Number(day)] = d.theme;
  }
  return JSON.stringify({ days, sleeps, themes, dayStart: sd.dayStart, stages: sd.stages, questions: sd.questions, types: sd.types, habits: sd.habits, colors: sd.colors, presets: sd.presets,
    presetRows: Object.fromEntries(Object.entries(sd.presetDays).map(([id, d]) => [id, d.rows])) } satisfies Snapshot);
};

/** 改動前呼叫：記下現在的樣子。和上一份一樣就不記（例如點了欄位但沒改） */
export function pushUndo(sd: SettingsDraft): void {
  const snap = snapshotOf(sd);
  if (sd.undo.at(-1) === snap) return;
  sd.undo.push(snap);
  if (sd.undo.length > UNDO_MAX) sd.undo.shift();
}

/**
 * 復原一步。快照之後才打開的那幾天，回到存過的樣子。
 * 回傳有沒有復原（沒有可以復原的就是 false）
 */
export function undo(sd: SettingsDraft): boolean {
  // 最新的快照可能和現在一樣（記了但沒改），跳過
  const now = snapshotOf(sd);
  while (sd.undo.at(-1) === now) sd.undo.pop();
  const raw = sd.undo.pop();
  if (!raw) return false;
  const snap = JSON.parse(raw) as Snapshot;
  for (const [day, d] of Object.entries(sd.days)) {
    if (!d) continue;
    d.rows = snap.days[Number(day)] ?? (JSON.parse(d.orig) as ActRow[]);
    d.sleep = snap.sleeps[Number(day)] ?? d.origSleep;
    d.theme = snap.themes[Number(day)] ?? d.origTheme;
    d.problems = [];
  }
  sd.stages = snap.stages;
  sd.dayStart = snap.dayStart;
  sd.questions = snap.questions;
  sd.types = snap.types;
  sd.habits = snap.habits;
  sd.colors = snap.colors;
  sd.presets = snap.presets;
  for (const [id, d] of Object.entries(sd.presetDays)) {
    d.rows = snap.presetRows[id] ?? (JSON.parse(d.orig) as ActRow[]);
    d.problems = [];
  }
  return true;
}

// 先後階段

/** 一週裡（從週一起）用到階段 id 的浮動事項，附上星期幾。看的是草稿裡的內容 */
function stageUses(sd: SettingsDraft, saved: WeekTemplate, id: string): { day: number; label: string }[] {
  const out: { day: number; label: string }[] = [];
  for (const day of [1, 2, 3, 4, 5, 6, 0]) {
    const acts: Pick<ActRow, 'label' | 'mode' | 'stage'>[] = sd.days[day]?.rows ?? (saved[day] ?? []).map(a => ({ ...a, stage: a.stage ?? '' }));
    for (const a of acts) if (a.mode === 'float' && a.stage === id) out.push({ day, label: a.label.trim() || '未命名時段' });
  }
  return out;
}

/** 哪些浮動事項用到這個階段，例如「週一的晚餐」 */
export const stageUsers = (sd: SettingsDraft, saved: WeekTemplate, id: string): string[] =>
  stageUses(sd, saved, id).map(u => `週${DAY_NAMES[u.day]}的${u.label}`);

/** 用到這個階段的浮動事項名稱，不分星期、不重複，例如「早午餐」。id 也可以是不分先後（ANY_STAGE） */
export const stageLabels = (sd: SettingsDraft, saved: WeekTemplate, id: string): string[] => [
  ...new Set(stageUses(sd, saved, id).map(u => u.label)),
];

/** 把用到 from 階段的浮動事項都改到 to 階段（刪除階段前用） */
export function reassignStage(sd: SettingsDraft, saved: WeekTemplate, from: string, to: string): void {
  for (let day = 0; day < 7; day++) {
    const uses = (sd.days[day]?.rows ?? saved[day] ?? []).some(a => a.mode === 'float' && a.stage === from);
    if (!uses) continue;
    for (const r of dayDraft(sd, day, saved).rows) if (r.mode === 'float' && r.stage === from) r.stage = to;
  }
}

export const addDraftStage = (sd: SettingsDraft): Stage => addStage(sd.stages);
export const moveDraftStage = (sd: SettingsDraft, from: number, to: number): void => moveStage(sd.stages, from, to);

// 回顧問題

export const addDraftQuestion = (sd: SettingsDraft): ReviewQuestion => addQuestion(sd.questions);
export const moveDraftQuestion = (sd: SettingsDraft, from: number, to: number): void => moveStage(sd.questions, from, to);

/**
 * 要寫進設定檔的回顧問題：草稿裡的問題照順序，後面接著刪掉、但還有回答的問題（標 removed，題目用存過的那一版）。
 * answered 是有回答的問題 id。沒有任何回答的刪掉就真的拿掉。
 */
export function questionsToSave(sd: SettingsDraft, saved: ReviewQuestion[], answered: Set<string>): ReviewQuestion[] {
  const keep = new Set(sd.questions.map(q => q.id));
  const removed = saved.filter(q => !keep.has(q.id) && answered.has(q.id)).map(q => ({ ...q, removed: true as const }));
  return [...sd.questions.map(q => ({ id: q.id, text: q.text })), ...removed];
}

// 類型

/** 一週裡（從週一起）用到這個類型的活動，附上星期幾。看的是草稿裡的內容 */
function typeUses(sd: SettingsDraft, saved: WeekTemplate, id: string): { day: number; label: string }[] {
  const out: { day: number; label: string }[] = [];
  for (const day of [1, 2, 3, 4, 5, 6, 0]) {
    const acts: Pick<ActRow, 'label' | 'type'>[] = sd.days[day]?.rows ?? saved[day] ?? [];
    for (const a of acts) if (a.type === id) out.push({ day, label: a.label.trim() || '未命名時段' });
  }
  return out;
}

/** 哪些活動用到這個類型，例如「週一的英文」 */
export const typeUsers = (sd: SettingsDraft, saved: WeekTemplate, id: string): string[] =>
  typeUses(sd, saved, id).map(u => `週${DAY_NAMES[u.day]}的${u.label}`);

/** 用到這個類型的活動名稱，不分星期、不重複 */
export const typeLabels = (sd: SettingsDraft, saved: WeekTemplate, id: string): string[] => [
  ...new Set(typeUses(sd, saved, id).map(u => u.label)),
];

export const addDraftType = (sd: SettingsDraft): TypeDef => addType(sd.types);

/**
 * 要寫進設定檔的類型：草稿裡的類型照順序，後面接著刪掉、但紀錄還用到的類型（標 removed，名稱與顏色用存過的那一版）。
 * used 是紀錄（調整過的時間表、暫待區、實際紀錄）用到的類型 id。沒有任何紀錄用到的刪掉就真的拿掉。
 * 對應到已經刪掉的習慣的，拿掉對應
 */
export function typesToSave(sd: SettingsDraft, saved: TypeDef[], used: Set<string>): TypeDef[] {
  const keep = new Set(sd.types.map(t => t.id));
  const habitIds = new Set(sd.habits.map(h => h.id));
  const colorIds = new Set<string>([...MARK_COLORS.map(c => c.id), ...sd.colors.map(c => c.id)]);
  const clean = (t: TypeDef): TypeDef => {
    const out: TypeDef = { id: t.id, label: t.label, color: colorIds.has(t.color) ? t.color : 'none' };
    if (t.habit && habitIds.has(t.habit)) out.habit = t.habit;
    return out;
  };
  const removed = saved.filter(t => !keep.has(t.id) && used.has(t.id)).map(t => ({ ...clean(t), removed: true as const }));
  return [...sd.types.map(clean), ...removed];
}

// 自訂顏色

/**
 * 用調色盤挑的顏色新增成自訂色：淺色與深色模式各調到對比合格（見 color.ts 的 fitMark），回傳它。
 * 和已經有的自訂色算出來一樣時不新增，回傳原本那一個
 */
export function addDraftColor(sd: SettingsDraft, picked: string): { color: CustomColor; added: boolean } {
  const light = fitMark(picked, 'light');
  const dark = fitMark(picked, 'dark');
  const same = sd.colors.find(c => c.light === light && c.dark === dark);
  if (same) return { color: same, added: false };
  const color = { id: `c${newId().slice(1)}`, light, dark };
  sd.colors.push(color);
  return { color, added: true };
}

// 習慣

export const addDraftHabit = (sd: SettingsDraft): Habit => addHabit(sd.habits);
export const moveDraftHabit = (sd: SettingsDraft, from: number, to: number): void => moveStage(sd.habits, from, to);

/** 草稿裡對應到這個習慣的類型名稱 */
export const habitUsers = (sd: SettingsDraft, id: string): string[] => sd.types.filter(t => t.habit === id).map(t => t.label);

// 儲存

/**
 * 儲存前檢查的結果：第一個有問題的星期，sleep 是那天就寢時間的問題（訊息），
 * 沒有 sleep 的話問題記在那天的草稿上；都沒問題是 null
 */
export type SettingsCheck = { day: number; sleep?: string } | { preset: string } | { dayStart: string } | null;

/**
 * 檢查改過的日子：就寢時間的格式，以及活動都在那天的就寢時間前結束。
 * 改了一天的分界點的話，先照新的分界點把七天都檢查一遍（例如凌晨 03:00 的活動，分界點改成 04:00 就變成隔天、排到就寢之後），
 * 檢查完換回原本的分界點，儲存時才真的換
 */
export function checkSettingsDraft(sd: SettingsDraft, saved: WeekTemplate): SettingsCheck {
  const moved = dayStartDirty(sd);
  const start = parseTimeInput(sd.dayStart);
  if (moved && (!start || !isDayStart(start))) return { dayStart: '一天的開始請用 24 小時制、5 分鐘一格，例如 0400 或 04:00。' };
  const prev = dayStartMin();
  if (moved) setDayStart(clockMin(start!));
  try {
    const days = moved ? [1, 2, 3, 4, 5, 6, 0] : dirtyDays(sd);
    const ids = sd.stages.map(s => s.id);
    const typeIds = sd.types.map(t => t.id);
    for (const day of days) {
      const sleep = sleepProblem(dayDraft(sd, day, saved));
      if (sleep) return { day, sleep };
    }
    let first: number | null = null;
    for (const day of days) {
      const d = dayDraft(sd, day, saved);
      if (!checkTemplateDraft(d, ids, draftSleepMin(d), typeIds) && first === null) first = day;
    }
    if (first !== null) return { day: first };
    // 特殊日範本：改過的，或改了分界點時全部
    let bad: string | null = null;
    for (const p of moved ? sd.presets : dirtyPresets(sd)) {
      const d = presetDraft(sd, p);
      if (!checkTemplateDraft(d, ids, draftSleepMin(d), typeIds) && bad === null) bad = p.id;
    }
    return bad === null ? null : { preset: bad };
  } finally {
    setDayStart(prev);
  }
}

/** 檢查通過後呼叫：回傳要寫進設定檔的內容（改過的那幾天、七天的就寢時間與主題、先後階段），草稿換成存好的樣子 */
export function commitSettingsDraft(sd: SettingsDraft): {
  days: Record<number, Activity[]>; stages: Stage[]; sleep: Record<number, string>; themes: Record<number, string>; habits: Habit[]; colors: CustomColor[]; dayStart: string; presets: Preset[];
} {
  sd.origQuestions = questionsText(sd.questions);
  sd.origTypes = typesText(sd.types);
  const habits = sd.habits.map(h => ({ ...h }));
  sd.origHabits = habitsText(sd.habits);
  sd.origColors = colorsText(sd.colors);
  for (const p of dirtyPresets(sd)) p.acts = commitTemplateDraft(sd.presetDays[p.id]!);
  sd.origPresets = presetsText(sd.presets);
  const days: Record<number, Activity[]> = {};
  for (const day of dirtyDays(sd)) days[day] = commitTemplateDraft(sd.days[day]!);
  // 七天的就寢時間與主題：打開過的那幾天照草稿（commit 後已經寫成 23:30 的樣子），其他照存過的
  const sleep: Record<number, string> = {};
  const themes: Record<number, string> = {};
  for (let day = 0; day < 7; day++) {
    sleep[day] = sd.days[day]?.origSleep ?? sleepTimeOf(day);
    themes[day] = sd.days[day]?.origTheme ?? themeFor(day);
  }
  const stages = sd.stages.map(s => ({ ...s }));
  sd.origStages = stagesText(sd.stages);
  sd.undo = [];
  const dayStart = parseTimeInput(sd.dayStart) ?? sd.origDayStart;
  sd.dayStart = sd.origDayStart = dayStart;
  return { days, stages, sleep, themes, habits, colors: sd.colors.map(c => ({ ...c })), dayStart, presets: copyPresets(sd.presets) };
}

// 特殊日範本

/**
 * 新增一個特殊日範本，放在最前面。base 是當底稿的星期：複製那天現在的活動（草稿裡的內容），之後各改各的，
 * 不會動到那一天；null 是從空白開始。按儲存才生效
 */
export function addDraftPreset(sd: SettingsDraft, base: number | null, saved: WeekTemplate): Preset {
  const p = addPreset(sd.presets, freshPresetName(sd.presets, base === null ? '新的特殊日' : `週${DAY_NAMES[base]}改的特殊日`), []);
  const d = presetDraft(sd, p);
  if (base !== null) copyActsFrom(d, dayDraft(sd, base, saved));
  return p;
}

/** 把特殊日範本載入到某一天的草稿：活動換成範本的（有沒儲存的修改就照修改後的），就寢時間與主題不動。按儲存才生效 */
export function loadDraftPreset(sd: SettingsDraft, day: number, saved: WeekTemplate, p: Preset): void {
  const src = sd.presetDays[p.id];
  const dest = dayDraft(sd, day, saved);
  if (src) copyActsFrom(dest, src);
  else replaceRows(dest, p.acts);
}

/** 在別的地方（調整時間表）存好的範本，也放進正在編輯的設定草稿，不算沒儲存的變更 */
export function addSavedPreset(sd: SettingsDraft, p: Preset): void {
  const copy = copyPresets([p])[0];
  sd.presets.unshift(copy);
  const saved = JSON.parse(sd.origPresets) as Preset[];
  sd.origPresets = presetsText([copyPresets([p])[0], ...saved]);
}
