import type { Block, BlockType, Habit, ReviewQuestion } from "../types";

/**
 * 每個類型的活動完成時算哪個習慣。沒寫的類型（上課、通勤、吃飯等）不算任何習慣。
 * 怎樣算完成依活動的 mode 而定，見 lib/log.ts 的 habitItems。
 */
export const TYPE_HABIT: Partial<Record<BlockType, string>> = {
  deep: "project",
  english: "english",
  reading: "reading",
  exercise: "workout",
  plan: "review",
  wake: "sleep",
};

/**
 * 任務對應到哪個習慣，看類型（TYPE_HABIT）。任務按結束時自動勾選這個習慣；
 * 「今天」頁的今日達標也依這個對應列出。沒有對應的回傳 null。
 */
export const habitOf = (b: Pick<Block, "type">): string | null => TYPE_HABIT[b.type] ?? null;

export const HABITS: Habit[] = [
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
  "狀況不好時勾選，取消當天還沒完成的運動。";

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
