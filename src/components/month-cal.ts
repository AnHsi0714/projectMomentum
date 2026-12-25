import { html, svg, type TemplateResult } from 'lit-html';
import { DAY_NAMES } from '../config/schedule';
import { habits } from '../lib/kinds';
import { achievedCount } from '../lib/habits';
import { addDays, currentTime, dkey, fmtMD, isToday, mondayOf, todayKey } from '../lib/time';
import { state } from '../state';

// 月曆：週導覽下面展開，一個月一頁，週一開頭，和週導覽一致。
// 每天寫出完成了幾個習慣，點了就跳到那天（data-d，和七天的日期按鈕同一套處理，見 main.ts）。
// 方向鍵移動（見 main.ts 的 calKey）：左右一天、上下一週、Home／End 到週一與週日、Page Up／Page Down 上下個月。
// 只有一格在 Tab 順序裡（roving tabindex）：目前看的日期，不在這個月的話是 1 號。

/** 月曆顯示的月份：有指定就用，沒有就是目前看的日期所在的月份，都是那個月的 1 號 */
export const calMonth = (): Date => state.calMonth ?? new Date(state.selDate.getFullYear(), state.selDate.getMonth(), 1);

/** 2026年12月 */
const monthText = (d: Date) => `${d.getFullYear()}年${d.getMonth() + 1}月`;

const chevron = (dir: 'prev' | 'next') =>
  html`<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">${svg`<path d=${dir === 'prev' ? 'M10.5 2.5L5 8l5.5 5.5' : 'M5.5 2.5L11 8l-5.5 5.5'}/>`}</svg>`;

/** 週一到週日的順序（DAY_NAMES 是週日開頭） */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** 這個月的格子，一週一列；前後不屬於這個月的是 null */
function monthWeeks(first: Date): (Date | null)[][] {
  const weeks: (Date | null)[][] = [];
  for (let start = mondayOf(first); start.getMonth() === first.getMonth() || start < first; start = addDays(start, 7)) {
    weeks.push(WEEK_ORDER.map((_, k) => {
      const d = addDays(start, k);
      return d.getMonth() === first.getMonth() ? d : null;
    }));
  }
  return weeks;
}

function dayCell(d: Date, selected: string, focusKey: string, now: Date): TemplateResult {
  const k = dkey(d);
  const today = isToday(d);
  // 還沒到的日子不算達標，只寫日期
  const n = k <= todayKey(now) ? achievedCount(k, now) : null;
  const cls = ['cal-day', today && 'is-today', n && 'has-done'].filter(Boolean).join(' ');
  return html`<td role="gridcell" aria-selected=${k === selected ? 'true' : 'false'}>
    <button type="button" class=${cls} data-d=${k} tabindex=${k === focusKey ? '0' : '-1'} aria-current=${today ? 'date' : 'false'}>
      <span class="cal-dom">${d.getDate()}</span>
      ${n ? html`<span class="cal-done" aria-hidden="true">${n}/${habits().length}</span>` : ''}
      <span class="sr-only">，${fmtMD(d)}週${DAY_NAMES[d.getDay()]}${today ? '，今天' : ''}${n === null ? '' : n ? `，完成 ${n} 個習慣` : '，沒有完成的習慣'}</span>
    </button>
  </td>`;
}

/** 月曆本體，state.calOpen 為 true 時由週導覽放在下面 */
export function monthCal(): TemplateResult {
  const first = calMonth();
  const now = currentTime();
  const selected = dkey(state.selDate);
  const inMonth = state.selDate.getFullYear() === first.getFullYear() && state.selDate.getMonth() === first.getMonth();
  const focusKey = inMonth ? selected : dkey(first);
  return html`<div class="cal" id="month-cal">
    <div class="cal-head">
      <button type="button" class="btn icon-btn" data-cal-month="-1" aria-label="上個月">${chevron('prev')}</button>
      <h2 class="cal-title" id="cal-title" aria-live="polite">${monthText(first)}</h2>
      <button type="button" class="btn icon-btn" data-cal-month="1" aria-label="下個月">${chevron('next')}</button>
    </div>
    <table class="cal-grid" role="grid" aria-labelledby="cal-title" aria-describedby="cal-hint">
      <thead><tr>${WEEK_ORDER.map(w => html`<th scope="col" abbr="週${DAY_NAMES[w]}">${DAY_NAMES[w]}</th>`)}</tr></thead>
      <tbody>${monthWeeks(first).map(week => html`<tr>${week.map(d => (d ? dayCell(d, selected, focusKey, now) : html`<td role="gridcell"></td>`))}</tr>`)}</tbody>
    </table>
    <p class="hint" id="cal-hint">數字是那天完成了幾個習慣，共 ${habits().length} 個。方向鍵移動，Page Up／Page Down 換月份。</p>
  </div>`;
}
