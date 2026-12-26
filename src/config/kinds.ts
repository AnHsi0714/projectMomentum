import type { PresetColor, TypeDef } from '../types';

/**
 * 內建的螢光筆色板。每個顏色在淺色、深色模式各有一個色票（styles/_tokens.scss 的 mark-*），
 * 文字、把手與重疊框的對比都由 check-contrast 檢查過。想要更多顏色時在設定頁用調色盤新增（Settings 的 colors）。
 * 畫面上顯示色塊，label 是給閱讀器與滑鼠提示用的名稱。顏色只是輔助，意義一律另有文字（時段名稱與圖例）
 */
export const MARK_COLORS: { id: PresetColor; label: string }[] = [
  { id: 'none', label: '不上色' },
  { id: 'yellow', label: '黃' },
  { id: 'blue', label: '藍' },
  { id: 'coral', label: '珊瑚紅' },
  { id: 'green', label: '綠' },
  { id: 'purple', label: '紫' },
  { id: 'pink', label: '粉紅' },
  { id: 'sand', label: '沙色' },
];

/**
 * 螢光筆底色上會出現的顏色：文字、時間條把手（ink）與重疊框（danger）。
 * 自訂顏色依這些算對比（lib/color.ts），所以要和 styles/_tokens.scss 的 text、ink、danger 一樣，check-contrast 會比對
 */
export const MARK_CONTRAST = {
  light: { text: '#0c1a24', ink: '#0c1a24', danger: '#b3261e' },
  dark: { text: '#eceff1', ink: '#eceff1', danger: '#ff8f85' },
} as const;

/**
 * 預設的類型。除了 BUILTIN_TYPES，其他都能刪除。
 * 刪掉 exercise 運動之後，只有讀舊版恢復模式的紀錄時用不到它（舊版只取消這個類型，見 lib/store.ts）。
 * 實際的在設定檔（settings.json 的 types），在「設定」頁修改。
 * habit 是對應的習慣 id（見 config/habits.ts 的 DEFAULT_HABITS）；task、week 見 types.ts 的 TypeDef。
 * 順序就是類型選單的順序，內建的放最後（讀取時也會排到最後，見 lib/blocks.ts 的 withBuiltinTypes）
 */
/**
 * 內建類型：程式靠它們運作，只能改名稱與底色，不能刪除。
 *   wake 起床：沒按起床就開始別的事時自動記起床、起床達標、「本週」頁的起床時間。
 *   rest 休息：任務之間的空白就是休息，也能排成浮動事項。
 * 設定檔裡少了（舊版刪掉的）會在讀取時從 DEFAULT_TYPES 補回來（見 lib/blocks.ts 的 withBuiltinTypes）
 */
export const BUILTIN_TYPES: ReadonlySet<string> = new Set(['wake', 'rest']);

export const DEFAULT_TYPES: TypeDef[] = [
  { id: 'deep', label: '深度工作', color: 'yellow', task: true, week: true, habit: 'project' },
  { id: 'plan', label: '規劃與回顧', color: 'yellow', task: true, week: true, habit: 'review' },
  { id: 'class', label: '上課', color: 'blue', task: true, week: true },
  { id: 'exercise', label: '運動', color: 'coral', task: true, week: true, habit: 'workout' },
  { id: 'english', label: '英文', color: 'green', task: true, week: true, habit: 'english' },
  { id: 'reading', label: '閱讀', color: 'green', task: true, week: true, habit: 'reading' },
  { id: 'commute', label: '通勤', color: 'none', task: true, week: false },
  { id: 'prep', label: '整理、睡前準備', color: 'none', task: false, week: false },
  { id: 'meal', label: '用餐', color: 'none', task: false, week: false },
  { id: 'event', label: '臨時行程', color: 'none', task: true, week: false },
  { id: 'wake', label: '起床', color: 'none', task: false, week: false, habit: 'sleep' },
  { id: 'rest', label: '休息', color: 'none', task: false, week: false },
];
