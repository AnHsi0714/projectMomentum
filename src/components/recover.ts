import { html, type TemplateResult } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import { repeat } from 'lit-html/directives/repeat.js';
import { RECOVER_NOTE } from '../config/habits';
import { markClass } from '../lib/kinds';
import { entriesOf } from '../lib/log';
import { isCanceled } from '../lib/schedule';
import { elapsedMinutes, toMin } from '../lib/time';
import { state } from '../state';
import type { Block } from '../types';
import { timeRange } from './time-range';

/**
 * 恢復模式能勾的時段：還沒結束、也還沒開始做的（任務與固定時段都算），加上已經取消的，才能改回來。
 * 剛勾過的也留著（見 state.recoverTouched），時間過了也不會在操作當下消失、焦點跟著不見
 */
export function recoverChoices(dk: string, blocks: Block[], now: Date): Block[] {
  const elapsed = elapsedMinutes(dk, now);
  const touched = state.recoverTouched?.dk === dk ? state.recoverTouched.ids : [];
  return blocks.filter(
    b => isCanceled(dk, b) || touched.includes(b.id) || (toMin(b.end) > elapsed && !entriesOf(dk, b.id).length),
  );
}

/**
 * 「今天」頁的恢復模式：平常只有「啟用恢復模式」，按了才列出能取消的時段，每個一個勾選，勾了就取消。
 * 有取消的時段時一直展開，才看得到、改得回來。沒有能勾的時段時整節不顯示
 */
export function recoverBox(dk: string, blocks: Block[], now: Date): TemplateResult | '' {
  const list = recoverChoices(dk, blocks, now);
  if (!list.length) return '';
  const anyCanceled = list.some(b => isCanceled(dk, b));
  const open = anyCanceled || state.recoverOpen === dk;
  return html`<section class="sec" id="recover-box">
    <h2 id="recover-title">恢復模式</h2>
    <p class="hint" id="recover-note">${RECOVER_NOTE}</p>
    ${anyCanceled
      ? ''
      : html`<button type="button" class="btn btn-quiet" data-recover-toggle aria-expanded=${open ? 'true' : 'false'} aria-controls="recover-list">${open ? '收起' : '啟用恢復模式'}</button>`}
    ${open
      ? html`<ul class="habits recover-list" id="recover-list" role="list" aria-labelledby="recover-title">
          ${repeat(list, b => b.id, b => html`<li class="habit">
            <label class="check-label">
              <input type="checkbox" data-recover=${b.id} .checked=${live(isCanceled(dk, b))}>
              <span class="recover-name"><span class="mark-text ${markClass(b.type)}">${b.label}</span><span class="recover-time">${timeRange(b.start, b.end)}</span></span>
            </label>
          </li>`)}
        </ul>`
      : ''}
  </section>`;
}
