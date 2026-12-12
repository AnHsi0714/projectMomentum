// 「名詞」頁的內容：時段的種類與時間不夠時的取捨順序。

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
