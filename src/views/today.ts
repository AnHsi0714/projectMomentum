import { html, type TemplateResult } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import { adjustBar, adjustEntry, adjustHint, applyForm, insertForm, presetForm } from '../components/adjust';
import { dayChips } from '../components/day-chips';
import { dayStrip } from '../components/day-strip';
import { habitList } from '../components/habit-list';
import { hero } from '../components/hero';
import { pendingList } from '../components/pending';
import { recoverBox } from '../components/recover';
import { doneList, todoList } from '../components/todo-list';
import { legend, timeline } from '../components/timeline';
import { viewHead } from '../components/view-head';
import { weekNav } from '../components/week-nav';
import { welcomeCard } from '../components/welcome';
import { DAY_NAMES } from '../config/schedule';
import { settle } from '../lib/log';
import { blocksFor, floatsFor, isConfirmed, pendingFor, themeFor } from '../lib/schedule';
import { data, settings } from '../lib/store';
import { sleepOn } from '../lib/blocks';
import { currentTime, dkey, elapsedMinutes, fmtMD, fmtTime, isToday, todayKey, weekDates } from '../lib/time';
import { state } from '../state';

// 「今天」頁：把元件組起來。每次都整頁重畫，lit-html 只會改動有變化的部分，
// 所以每分鐘更新「現在」不會打斷螢幕閱讀器，焦點也留在原本的元件上。

export function renderToday(): TemplateResult {
  const now = currentTime();
  const sel = state.selDate;
  const dk = dkey(sel);
  const day = sel.getDay();
  const today = isToday(sel);
  const week = weekDates(sel);
  const blocks = blocksFor(dk, day);
  const floats = floatsFor(day);
  // 固定時段照時鐘走：正在進行的紀錄碰到固定時段或就寢就自動結束
  settle(dk, blocks, now);
  const draft = state.draft?.date === dk ? state.draft : null;
  // 舊版定稿的日子不能調整；過去的日子可以，用來修正實際紀錄
  const lockedNote = isConfirmed(dk) ? '這一天的時間表已經確認定稿，不能再調整。' : null;

  const elapsed = elapsedMinutes(dk, now);

  // 插入任務的預設開始時間：今天是現在（進位到 5 分鐘），其他日子留空
  const soon = Math.ceil(elapsed / 5) * 5;
  const defaultStart = today && soon < sleepOn(dk) ? fmtTime(soon) : '';

  const title = html`${fmtMD(sel)} 週${DAY_NAMES[day]}${today ? html`<span class="badge badge-today">今天</span>` : ''}`;

  return html`${viewHead(title, themeFor(day), draft ? 'adjust' : 'today')}
    ${welcomeCard()}
    <div class="stack">
      ${weekNav()}
      ${dayChips(week, dk)}
      ${today
        ? ''
        : html`<div class="banner" role="note"><p>正在查看 ${fmtMD(sel)}（週${DAY_NAMES[day]}），不是今天。</p><button type="button" class="btn btn-text" data-today>回到今天</button></div>`}
    </div>
    ${today ? hero(now, dk, blocks, floats, !!draft) : ''}
    <div class="today-grid ${draft ? 'is-adjusting' : ''}">
      <section class="sec">
        <div class="sec-head"><h2>時間表</h2>${legend()}</div>
        ${draft ? adjustHint() : adjustEntry(lockedNote, dk < todayKey(now))}
        ${draft ? dayStrip(draft) : ''}
        ${draft ? insertForm(defaultStart, floats) : ''}
        ${timeline(dk, blocks, now, draft)}
        ${pendingList(draft ? draft.pending : pendingFor(dk), !!draft)}
        ${draft ? html`${applyForm()}${presetForm(settings.presets)}${adjustBar()}` : ''}
      </section>
      <div class="stack">
        <section class="sec" id="goals">
          <h2>今日達標</h2>
          ${habitList(dk, now)}
        </section>
        ${todoList(dk)}
        <section class="sec field">
          <h2><label for="note">今日產出與進度</label></h2>
          <p class="hint" id="note-hint">勾完的待辦會列在下面。開始前寫要產出什麼，結束時記錄進度與下一步。</p>
          ${doneList(dk)}
          <textarea id="note" rows="4" aria-describedby="note-hint" .value=${live(data.notes[dk] ?? '')}></textarea>
        </section>
        ${recoverBox(dk, blocks, now)}
      </div>
    </div>`;
}
