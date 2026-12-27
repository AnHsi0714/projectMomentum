import { html, type TemplateResult } from 'lit-html';
import { CHANGELOG } from '../config/changelog';
import { viewHead } from '../components/view-head';

// 「更新紀錄」頁：從頁尾的版本號點進來，不放在導覽列。內容在 config/changelog.ts。

/** 2026-12-27 顯示成 2026/12/27 */
const fmtDate = (d: string) => d.replaceAll('-', '/');

export function renderChangelog(): TemplateResult {
  return html`${viewHead('更新紀錄', '每個版本改了什麼，最新的在最上面')}
    <div class="stack">
      ${CHANGELOG.map(
        r => html`<section class="sec" aria-labelledby="v-${r.version}">
          <h2 id="v-${r.version}">v${r.version}${r.version === __APP_VERSION__ ? html`<span class="changelog-now">（目前版本）</span>` : ''}</h2>
          <p class="hint"><time datetime=${r.date}>${fmtDate(r.date)}</time></p>
          <ul class="rule-list">${r.changes.map(c => html`<li>${c}</li>`)}</ul>
        </section>`,
      )}
    </div>`;
}
