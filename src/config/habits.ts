import type { Habit, ReviewQuestion } from "../types";

/**
 * 預設的習慣與每週目標。實際的在設定檔（settings.json 的 habits），在「設定」頁修改。
 * 哪個類型算哪個習慣寫在類型上（config/kinds.ts 的 DEFAULT_TYPES 的 habit），怎樣算完成見 lib/log.ts 的 habitItems。
 */
export const DEFAULT_HABITS: Habit[] = [
  { id: "sleep", name: "固定時間起床與睡覺", target: 7, detail: "" },
  { id: "english", name: "英文學習", target: 5, detail: "" },
  { id: "reading", name: "閱讀", target: 4, detail: "" },
  { id: "workout", name: "運動", target: 3, detail: "" },
  { id: "project", name: "深度工作", target: 4, detail: "" },
  { id: "review", name: "每週回顧", target: 1, detail: "" },
];

/** 「調整時間表」的說明，對應 docs/rules.md 的突發事件處理規則 */
export const ADJUST_NOTE =
  "行程變了，或時間記錯時用。";

/** 過去的日子「調整時間表」的說明：只剩修正實際紀錄 */
export const FIX_NOTE = "補上或修正這一天的紀錄。";

/** 「恢復模式」的說明，對應 docs/rules.md 的突發事件處理規則 */
export const RECOVER_NOTE =
  "狀況不好時，選今天要取消的時段。取消的標「取消」而不是「沒做」，也不會排成下一個。要縮短就用調整時間表。";

/**
 * 預設的每週回顧問題。實際的在設定檔（settings.json 的 questions），在「設定」頁修改。
 * id 照順序是 q1 到 q6：舊版的回答照序號（0 到 5）存，讀進來時換成這些 id，所以順序與 id 都不能改。
 */
export const DEFAULT_QUESTIONS: ReviewQuestion[] = [
  { id: "q1", text: "本週完成了什麼？有沒有達成原定的目標？" },
  { id: "q2", text: "下週最重要的一件事是什麼？" },
  { id: "q3", text: "哪些習慣做得到、哪些做不到？原因是什麼？" },
  { id: "q4", text: "休息有沒有失去結束點？要調整什麼規則？" },
  { id: "q5", text: "時間表哪個時段太滿或太鬆？" },
  { id: "q6", text: "讀到哪本書的哪一章？有什麼值得記下的想法？" },
];
