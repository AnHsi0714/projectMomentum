import type { BlockType } from "../types";

// 「名詞」頁的內容。時段名稱以這裡為準，新增或改名時段時先看有沒有現成的名詞。

/** 時段名稱的命名規則 */
export const NAMING_RULES = [
  "「A或B」選一件做，A 優先。",
  "「A、B」都要做，照順序。",
  "冒號後面是這段要做的事，例如「深度工作：課業或專案」。",
];

/**
 * 時段的種類：每個時段是其中一種，決定要不要按開始、怎樣算完成。
 * 對應到程式裡活動的 mode：固定是 clock，任務是 press，浮動事項是 float。
 */
export const SLOT_KINDS: { term: string; meaning: string }[] = [
  {
    term: "固定",
    meaning:
      "時間確定的事，例如上課、開會。照時鐘走，不用按，時間到了就算完成。",
  },
  {
    term: "任務",
    meaning: "自己決定何時開始的事。按「開始」才開始，按「結束」算完成。",
  },
  {
    term: "浮動事項",
    meaning:
      "沒有固定時間的事，例如吃飯。要做時按開始。有目標時間的，晚 30 分鐘以內開始算完成。",
  },
  {
    term: "✓",
    meaning: "完成。",
  },
];

export type Term = {
  term: string;
  meaning: string;
  /** 對應的時段類型；null 表示會出現在不同類型的時段裡 */
  type: BlockType | null;
};

export const TERM_GROUPS: { title: string; note?: string; items: Term[] }[] = [
  {
    title: "專注",
    items: [
      {
        term: "深度工作",
        meaning:
          "60 到 90 分鐘，一次只做一件事。開始前先決定要產出什麼。",
        type: "deep",
      },
      {
        term: "每週回顧與下週規劃",
        meaning: "回答「回顧」頁的問題，決定下週最重要的一件事。",
        type: "plan",
      },
    ],
  },
  {
    title: "學習",
    items: [
      {
        term: "英文",
        meaning: "照學習制度進行，指令在 NotebookLM。",
        type: "english",
      },
      {
        term: "輕量英文",
        meaning: "時間短或很累時，只做 Review 或短的 Concept。",
        type: "english",
      },
      {
        term: "閱讀",
        meaning: "每週共 2 小時，書名、章節與想法記在每週回顧。",
        type: "reading",
      },
      {
        term: "個人興趣",
        meaning: "自己想學的東西或嗜好，有累積性，不含純娛樂。",
        type: null,
      },
    ],
  },
  {
    title: "運動",
    items: [
      {
        term: "運動",
        meaning: "週四到週六的居家訓練，每週 3 次。",
        type: "exercise",
      },
      {
        term: "輕量活動",
        meaning: "週日的輕量有氧、伸展或散步，疲勞時可以不做。",
        type: "exercise",
      },
    ],
  },
  {
    title: "休息與空檔",
    items: [
      {
        term: "休息",
        meaning: "不安排任何事。開始前先決定休息多久。",
        type: "rest",
      },
      {
        term: "彈性時間",
        meaning: "緩衝用的空白。前面延誤了就從這裡扣，沒有就休息。",
        type: null,
      },
      {
        term: "輕量任務",
        meaning:
          "10 到 30 分鐘的小事，例如回訊息、繳費。",
        type: null,
      },
      {
        term: "自由時間",
        meaning:
          "想做什麼都可以，不必有產出。",
        type: null,
      },
    ],
  },
  {
    title: "生活",
    items: [
      {
        term: "起床、盥洗、準備",
        meaning: "起床到出門或開始第一件事之前。",
        type: "wake",
      },
      { term: "洗澡、整理", meaning: "回家或運動後洗澡、收拾。", type: "prep" },
      {
        term: "睡前準備",
        meaning: "就寢前的準備，不再開始新任務。",
        type: "prep",
      },
      { term: "晚餐", meaning: "時間浮動，不要求固定開始。", type: "meal" },
      {
        term: "早午餐",
        meaning: "週五到週日不吃早餐，併成早午餐。",
        type: "meal",
      },
      {
        term: "通勤",
        meaning: "善用零碎時間，但不強迫學習。",
        type: "commute",
      },
    ],
  },
];

/** 時間不夠時的取捨順序：越前面越要保住，越後面越先縮短或取消 */
export const PRIORITY: { name: string; note: string }[] = [
  { name: "睡眠", note: "不延後睡眠來補進度。" },
  { name: "固定行程", note: "時間不能改的事。" },
  { name: "吃飯等日常需要", note: "可以挪時間，不取消。" },
  { name: "當天最重要的一項任務", note: "先決定是哪一項，其他的讓給它。" },
  {
    name: "其他習慣",
    note: "縮短比取消好。",
  },
  { name: "輕量任務", note: "可以延到別天。" },
  {
    name: "空白（自由時間、彈性時間）",
    note: "本來就是用來吸收延誤的，最先用掉。",
  },
];

export const PRIORITY_NOTE =
  "休息可以縮短，但不要整個取消。";
