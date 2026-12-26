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

/** 新增：十字 */
export const PLUS_ICON = icon('icon-line', svg`<path d="M8 2.5v11M2.5 8h11"/>`);
