import { html, svg, type TemplateResult } from 'lit-html';
import { currentTime, dkey, fmtMD, isSameWeek, logicalDay, mondayOf, weekDates } from '../lib/time';
import { state } from '../state';
import { monthCal } from './month-cal';

/** 11月9日至11月15日 */
function weekRangeText(ref: Date): string {
  const w = weekDates(ref);
  return `${fmtMD(w[0])}至${fmtMD(w[6])}`;
}

/** 本週、上週、下週，再遠的用「N 週前、N 週後」 */
export function weekTitle(ref: Date): string {
  const diff = Math.round((mondayOf(ref).getTime() - mondayOf(logicalDay(currentTime())).getTime()) / (7 * 24 * 60 * 60 * 1000));
  if (diff === 0) return '本週';
  if (diff === -1) return '上週';
  if (diff === 1) return '下週';
  return diff < 0 ? `${-diff} 週前` : `${diff} 週後`;
}

/** 箭頭是圖形不是文字，名稱由 aria-label 提供，不會和可見文字不一致 */
const chevron = (dir: 'prev' | 'next') =>
  html`<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">${svg`<path d=${dir === 'prev' ? 'M10.5 2.5L5 8l5.5 5.5' : 'M5.5 2.5L11 8l-5.5 5.5'}/>`}</svg>`;

/**
 * 上一週、下一週與回到本週。日期範圍夾在兩個箭頭中間，整組靠左。
 * 後面是跳到日期（瀏覽器內建的日期選擇器，按「前往」或 Enter 才跳，打字途中不會換頁）與月曆的開關，
 * 月曆展開時放在下面。表單送出、開關由 main.ts 處理。
 * 日期欄用 .value 綁定：只有看的日期變了才改寫，每分鐘重畫不會清掉打到一半的日期。
 */
export function weekNav(): TemplateResult {
  const current = isSameWeek(state.selDate, logicalDay(currentTime()));
  return html`<div class="weeknav">
    <button type="button" class="btn icon-btn" data-week="-1" aria-label="上一週">${chevron('prev')}</button>
    <span class="weeknav-range">${weekRangeText(state.selDate)}</span>
    <button type="button" class="btn icon-btn" data-week="1" aria-label="下一週">${chevron('next')}</button>
    ${current ? html`<span class="badge">本週</span>` : html`<button type="button" class="btn-link" data-week="0">回到本週</button>`}
    <span class="weeknav-tools">
      <form class="weeknav-jump" id="jump-form">
        <label class="field-label" for="jump-date">跳到日期<input type="date" id="jump-date" required .value=${dkey(state.selDate)}></label>
        <button type="submit" class="btn btn-quiet">前往</button>
      </form>
      <button type="button" class="btn btn-quiet" data-cal-toggle aria-expanded=${state.calOpen ? 'true' : 'false'} aria-controls="month-cal">月曆</button>
    </span>
  </div>
  ${state.calOpen ? monthCal() : ''}`;
}
