import { html, type TemplateResult } from 'lit-html';
import type { TourId } from '../config/tour';
import { HELP } from './icons';

/** 新增功能的按鈕前面的「+」，閱讀器不唸（按鈕文字已經說了是新增） */
export const PLUS = html`<span class="add-mark" aria-hidden="true">+</span>`;

/** 開始導覽的按鈕，內容見 config/tour.ts。按下去由 main.ts 依 data-tour 處理 */
export const tourButton = (tour: TourId) =>
  html`<button type="button" class="btn tour-btn" data-tour=${tour} aria-haspopup="dialog">${HELP}導覽<span class="sr-only">：這一頁怎麼用</span></button>`;

/** 每個畫面的頂端標題，右邊是這一頁的導覽（更新紀錄頁沒有）。h1 會在換頁後接收焦點，所以要能被程式聚焦 */
export const viewHead = (title: string | TemplateResult, sub: string, tour?: TourId) =>
  html`<div class="view-head"><div><h1 id="view-title" tabindex="-1">${title}</h1>${sub ? html`<p class="view-sub">${sub}</p>` : ''}</div>${tour ? tourButton(tour) : ''}</div>`;
