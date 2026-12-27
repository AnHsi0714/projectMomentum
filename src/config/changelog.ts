// 「更新紀錄」頁的內容：每個版本改了什麼，最新的放最前面。頁尾的版本號連到這一頁。
// 寫給用網站的人看：講畫面上看得到、用法有變的地方，不寫只改程式或文件的部分。每一項一句話。
// 發新版時在最前面加一筆，version 要和 package.json 一樣，date 是打標籤那天。

export interface Release {
  version: string;
  /** YYYY-MM-DD */
  date: string;
  changes: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: '1.2.0',
    date: '2026-12-27',
    changes: [
      '勾完的待辦改成列在「今日產出與進度」上面，不再寫進筆記。',
      '待辦可以按鉛筆修改文字與類別。',
      '分頁與主畫面的圖示換成頁首的「律」字方印。',
      '選取文字時，類型的底色標示不會再變成一條深色橫條。',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-27',
    changes: ['網站開始標上版本號，顯示在頁尾。'],
  },
];
