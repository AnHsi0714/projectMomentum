import { html, svg, type TemplateResult } from 'lit-html';

// 按鈕上的圖示：用圖示代替常見的動詞（開始、暫停、結束、復原、前往、新增），按鈕上的字可以少一點。
// 圖示一律對閱讀器隱藏，按鈕的名稱由文字（看得到的或 sr-only）提供，名稱裡一定包含看得到的字。
// 播放、暫停、停止是實心的形狀，其餘是線條，粗細一致；大小跟著字，顏色跟著按鈕的文字色。

const icon = (cls: string, body: TemplateResult) =>
  html`<svg class="icon ${cls}" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${body}</svg>`;

/** 開始或繼續：往右的三角形 */
export const PLAY = icon('icon-solid', svg`<path d="M4.5 2.5v11L13 8z"/>`);

/** 暫停：兩條直槓 */
export const PAUSE = icon('icon-solid', svg`<path d="M4 2.5h3v11H4zM9 2.5h3v11H9z"/>`);

/** 結束：方塊 */
export const STOP = icon('icon-solid', svg`<path d="M3.5 3.5h9v9h-9z"/>`);

/** 復原：往回彎的箭頭 */
export const UNDO = icon('icon-line', svg`<path d="M5.5 3.5L2.5 6.5l3 3M2.5 6.5H10a3.5 3.5 0 010 7H7"/>`);

/** 前往：往右的箭頭，取代「前往」兩個字 */
export const ARROW = icon('icon-line go-arrow', svg`<path d="M2.5 8h10M8.5 3.5L13 8l-4.5 4.5"/>`);

/** 導覽：圓圈裡的問號 */
export const HELP = icon('icon-line', svg`<circle cx="8" cy="8" r="6"/><path d="M6.25 6.25a1.75 1.75 0 113 1.25c-.75.5-1.25.9-1.25 1.75M8 11.5v.5"/>`);

/** 月曆：一頁月曆，上面兩個掛環 */
export const CALENDAR = icon('icon-line', svg`<path d="M2.5 4h11v9.5h-11zM2.5 7h11M5.5 2v3M10.5 2v3"/>`);

/** 關閉：叉叉 */
export const CLOSE = icon('icon-line', svg`<path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/>`);

/** 勾選框：方框，按下（aria-pressed）時裡面的勾才畫出來，見 .btn-toggle */
export const CHECKBOX = icon('icon-line icon-checkbox', svg`<path d="M2.5 2.5h11v11h-11z"/><path class="check-tick" d="M5 8.25l2 2 4-4.5"/>`);

/** 刪除：垃圾桶 */
export const TRASH = icon('icon-line', svg`<path d="M2.5 4.5h11M6 4.5V2.5h4v2M4 4.5l.75 9h6.5l.75-9"/>`);

/** 釘子：時段的開始或結束釘住了。沒釘時是空心，釘住（aria-pressed）時填滿（見 _components.scss 的 .icon-pin） */
export const PIN = icon('icon-line icon-pin', svg`<path d="M5.5 2h5M6.5 2v4L4.5 9h7l-2-3V2z"/><path d="M8 9v5"/>`);

/** 暫待：收進匣子，往下的箭頭落進盒子 */
export const PARK = icon('icon-line', svg`<path d="M8 2v6.5M5.25 5.75L8 8.5l2.75-2.75M2.5 9.5v4h11v-4"/>`);

/** 新增：十字 */
export const PLUS_ICON = icon('icon-line', svg`<path d="M8 2.5v11M2.5 8h11"/>`);

/** 編輯：斜放的鉛筆 */
export const PENCIL = icon('icon-line', svg`<path d="M10.5 2.5l3 3-8 8h-3v-3zM8.75 4.25l3 3"/>`);
