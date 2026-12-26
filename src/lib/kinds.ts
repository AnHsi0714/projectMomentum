import { MARK_COLORS } from '../config/kinds';
import type { Block, BlockType, CustomColor, Habit, TypeDef } from '../types';
import { settings } from './store';

// 類型與習慣的查詢：名稱、螢光筆底色、對應的習慣，都照設定檔（settings 的 types、habits）。
// 設定裡找不到的類型（例如設定檔壞掉退回預設）照 id 顯示、不上色、不算習慣，紀錄不會因此不見。

let cachedFrom: TypeDef[] | null = null;
let byId = new Map<BlockType, TypeDef>();

/** 依 id 找類型。設定存檔時換成新的陣列，這裡跟著重建 */
function defs(): Map<BlockType, TypeDef> {
  if (cachedFrom !== settings.types) {
    cachedFrom = settings.types;
    byId = new Map(settings.types.map(t => [t.id, t]));
  }
  return byId;
}

export const typeDef = (id: BlockType): TypeDef | undefined => defs().get(id);

/** 類型的名稱，找不到就寫 id */
export const typeLabel = (id: BlockType): string => typeDef(id)?.label ?? id;

/** 設定裡有這個類型（刪掉、但紀錄還用到的也算） */
export const isKnownType = (v: unknown): v is BlockType => typeof v === 'string' && defs().has(v);

/** 還在用的類型（刪掉的不列），依選單的順序 */
export const activeTypes = (): TypeDef[] => settings.types.filter(t => !t.removed);

/** 調整時間表時能插入成任務的類型（類型的 task）。找不到的類型當作可以，和舊紀錄一樣照樣顯示 */
export const isTaskType = (id: BlockType): boolean => typeDef(id)?.task ?? true;

/**
 * 螢光筆底色的 class，例如 hl-yellow；不上色或找不到類型時是空字串。
 * types 是設定頁的草稿，沒給就照存好的設定
 */
export function markClass(id: BlockType, types?: TypeDef[]): string {
  const t = types?.find(x => x.id === id) ?? typeDef(id);
  return t && t.color !== 'none' ? `hl-${t.color}` : '';
}

/**
 * 活動對應到哪個習慣，看類型（TypeDef 的 habit）。任務按結束時自動勾選這個習慣；
 * 「今天」頁的今日達標也依這個對應列出。沒有對應的回傳 null。
 */
export const habitOf = (b: Pick<Block, 'type'>): string | null => typeDef(b.type)?.habit ?? null;

/**
 * 顏色給閱讀器與滑鼠提示的名稱：內建色用色板的名稱，自訂色寫「自訂色 1」這類照新增先後的編號。
 * colors 是設定頁的草稿，沒給就照存好的設定
 */
export function colorName(id: string, colors: CustomColor[] = settings.colors): string {
  const preset = MARK_COLORS.find(c => c.id === id);
  if (preset) return preset.label;
  const k = colors.findIndex(c => c.id === id);
  return k >= 0 ? `自訂色 ${k + 1}` : '不上色';
}

/**
 * 自訂顏色的 CSS：每個顏色一個 hl-id，淺色與深色模式各用自己的色碼，寫法和內建色的 .hl-黃 一樣。
 * 放在 <head> 的一個 <style> 裡，每次重畫時更新（設定頁還沒儲存的新顏色也要預覽得到）
 */
export function syncMarkStyles(colors: CustomColor[]): void {
  let el = document.getElementById('custom-marks');
  if (!el) {
    el = document.createElement('style');
    el.id = 'custom-marks';
    document.head.append(el);
  }
  const rule = (mode: 'light' | 'dark') => colors.map(c => `.hl-${c.id}{--mark:${c[mode]}}`).join('');
  const css = colors.length ? `${rule('light')}@media (prefers-color-scheme: dark){${rule('dark')}}` : '';
  if (el.textContent !== css) el.textContent = css;
}

/** 習慣與每週目標，依「本週」頁的順序 */
export const habits = (): Habit[] => settings.habits;
