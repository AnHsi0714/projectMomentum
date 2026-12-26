import type { Activity, Block, Preset } from '../types';
import { conflicts, durOf, newId, sortBlocks } from './blocks';
import { toMin } from './time';

// 特殊日範本（例如「考試日」）的純運算：從一天的時間表或每週範本的一天做成範本、檢查名稱。不碰儲存。
// 範本存的是計畫（活動與時間），不是實際紀錄；套用到某一天時換掉那天的計畫，載入到某個星期時換掉那天的每週範本。

/** 範本名稱最多幾個字 */
export const PRESET_NAME_MAX = 20;

/** 名稱有問題時的原因，沒問題是空字串。except 是正在改名的那一個，不和自己比 */
export function presetNameProblem(list: Preset[], name: string, except?: Preset): string {
  if (!name) return '特殊日範本的名稱不能空白';
  if (name.length > PRESET_NAME_MAX) return `特殊日範本的名稱最多 ${PRESET_NAME_MAX} 個字`;
  if (list.some(p => p !== except && p.name === name)) return `已經有叫「${name}」的特殊日範本`;
  return '';
}

/** 沒用過的預設名稱，例如「週一的安排」，重複就加上 2、3 */
export function freshPresetName(list: Preset[], base: string): string {
  if (!list.some(p => p.name === base)) return base;
  let n = 2;
  while (list.some(p => p.name === `${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/** 新增範本放在最前面（新增鈕在清單上方），回傳它 */
export function addPreset(list: Preset[], name: string, acts: Activity[]): Preset {
  const p: Preset = { id: newId(), name, acts: acts.map(a => ({ ...a })) };
  list.unshift(p);
  return p;
}

/**
 * 把調整中的一天（草稿的列）做成範本的活動。
 * - 做過的照實際的時間，id 換回原本的任務；同一個任務分成好幾段的，合成第一段開始到最後一段結束。
 * - 記下來的浮動事項（吃飯、洗澡）不算，浮動事項照 floats（那個星期的每週範本）帶進來，載入到每週範本時才不會少了它們。
 * 合起來之後有重疊就不能存，回傳原因。
 */
export function presetActsFromDay(
  rows: (Block & { rec?: { ref: string; float?: true } })[],
  floats: Activity[],
): Activity[] | string {
  const byId = new Map<string, Block>();
  for (const r of rows) {
    if (r.rec?.float) continue;
    const id = r.rec ? r.rec.ref : r.id;
    const had = byId.get(id);
    if (!had) {
      byId.set(id, { id, start: r.start, end: r.end, label: r.label, type: r.type, mode: r.rec ? 'press' : r.mode });
      continue;
    }
    if (toMin(r.start) < toMin(had.start)) had.start = r.start;
    if (toMin(r.end) > toMin(had.end)) had.end = r.end;
  }
  const blocks = sortBlocks([...byId.values()]);
  if (!blocks.length) return '這一天沒有排任務，沒有東西可以存。';
  if (conflicts(blocks).length) return '同一個任務分成好幾段，合起來和別的任務重疊了。先把它們排開再存成特殊日範本。';
  const timed: Activity[] = blocks.map(b => ({
    id: b.id, label: b.label.trim() || '未命名的任務', type: b.type, mode: b.mode === 'clock' ? 'clock' : 'press', start: b.start, minutes: durOf(b),
  }));
  return [...timed, ...floats.filter(a => a.mode === 'float').map(a => ({ ...a }))];
}

/** 範本的摘要，例如「5 個任務、3 個浮動事項」 */
export function presetSummary(p: Preset): string {
  const floats = p.acts.filter(a => a.mode === 'float').length;
  const timed = p.acts.length - floats;
  return [timed ? `${timed} 個任務` : '', floats ? `${floats} 個浮動事項` : ''].filter(Boolean).join('、') || '沒有時段';
}
