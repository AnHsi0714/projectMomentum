import { html, type TemplateResult } from 'lit-html';
import { PRIORITY, PRIORITY_NOTE, SLOT_KINDS } from '../config/terms';
import { viewHead } from '../components/view-head';

export function renderTerms(): TemplateResult {
  return html`${viewHead('名詞', '時段的種類與先後順序', 'terms')}
    <div class="stack">
      <section class="sec" id="priority-sec">
        <h2>時間不夠時的取捨順序</h2>
        <p class="hint">從最下面的開始縮短或取消。</p>
        <ol class="priority-list">
          ${PRIORITY.map(p => html`<li><b>${p.name}</b>：${p.note}</li>`)}
        </ol>
        <p class="hint hint-after">${PRIORITY_NOTE}</p>
      </section>
      <section class="sec" id="kinds-sec">
        <h2>時段的種類</h2>
        <dl class="term-list">${SLOT_KINDS.map(
          k => html`<div class="term"><dt><span class="term-name">${k.term}</span></dt><dd>${k.meaning}</dd></div>`,
        )}</dl>
      </section>
    </div>`;
}
