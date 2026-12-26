import { html, type TemplateResult } from 'lit-html';
import { PRIORITY, PRIORITY_NOTE, RULES, SLOT_KINDS, type Rule } from '../config/terms';
import { viewHead } from '../components/view-head';

// 「規則」頁：時間不夠時的取捨順序、時段的種類，以及開始與結束、完成、次數的判斷規則。內容都在 config/terms.ts。
// 每一段只直接列出剛開始用就要知道的，其餘（more）收在最下面的「細節」裡

/** 文字裡 **…** 包起來的是重點，換成粗體；其餘照原樣（lit 會跳脫，不會被當成 HTML） */
const marked = (text: string) => text.split(/\*\*(.+?)\*\*/).map((part, k) => (k % 2 ? html`<b>${part}</b>` : part));

const rule = (r: Rule) =>
  html`<li>${marked(r.text)}${r.sub ? html`<ul class="rule-sub">${r.sub.map(t => html`<li>${marked(t)}</li>`)}</ul>` : ''}</li>`;

export function renderTerms(): TemplateResult {
  return html`${viewHead('規則', '時段的種類、先後順序，以及開始與結束、完成與次數怎麼算', 'terms')}
    <div class="stack">
      <section class="sec" id="priority-sec">
        <h2>時間不夠時的取捨順序</h2>
        <p class="hint">從最下面的開始縮短或取消。</p>
        <ol class="priority-list">
          ${PRIORITY.map(p => html`<li><b>${p.name}</b>${p.note ? `：${p.note}` : ''}</li>`)}
        </ol>
        <p class="hint hint-after">${PRIORITY_NOTE}</p>
      </section>
      <section class="sec" id="kinds-sec">
        <h2>時段的種類</h2>
        <dl class="term-list">${SLOT_KINDS.map(
          k => html`<div class="term"><dt><span class="term-name">${k.term}</span></dt><dd>${marked(k.meaning)}</dd></div>`,
        )}</dl>
      </section>
      ${RULES.map(g => {
        const basic = g.rules.filter(r => !r.more);
        const more = g.rules.filter(r => r.more);
        return html`<section class="sec" id=${g.id} aria-labelledby="${g.id}-title">
          <h2 id="${g.id}-title">${g.title}</h2>
          <ul class="rule-list">${basic.map(rule)}</ul>
          ${more.length
            ? html`<details class="rule-more">
                <summary class="disclosure">細節（${more.length} 條）</summary>
                <ul class="rule-list">${more.map(rule)}</ul>
              </details>`
            : ''}
        </section>`;
      })}
    </div>`;
}
