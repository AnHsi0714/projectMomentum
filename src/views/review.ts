import { html, type TemplateResult } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import { data, settings } from '../lib/store';
import { dkey, mondayOf } from '../lib/time';
import { state } from '../state';
import { viewHead } from '../components/view-head';
import { weekNav, weekTitle } from '../components/week-nav';

// 「回顧」頁：每週回答設定裡的回顧問題（設定頁可以新增、改字、刪除、排順序），回答照問題 id 存。
// 刪掉的問題如果這一週有回答，列在下面「已刪除的問題」，照樣顯示當時的題目與回答，只能看不能改。

export function renderReview(): TemplateResult {
  const key = dkey(mondayOf(state.selDate));
  const answers = data.reviews[key] ?? {};
  const active = settings.questions.filter(q => !q.removed);

  // 輸入框的內容用 live() 比對畫面上的實際值，換週時才會換成那一週的答案
  const questions = active.map(
    (q, i) => html`<div class="field">
      <label class="q" for="q-${q.id}"><span class="q-num" aria-hidden="true">${i + 1}</span><span>${q.text}</span></label>
      <textarea id="q-${q.id}" data-q=${q.id} rows="3" .value=${live(answers[q.id] ?? '')}></textarea>
    </div>`,
  );

  // 這一週有回答、但不在目前問題裡的：刪掉的問題用當時的題目；連題目都找不到的（例如資料被手動改過）也列出來，回答不會不見
  const activeIds = new Set(active.map(q => q.id));
  const old = Object.entries(answers)
    .filter(([id, text]) => !activeIds.has(id) && text.trim())
    .map(([id, text]) => ({ text, q: settings.questions.find(q => q.id === id)?.text ?? '（題目已不存在）' }));

  return html`${viewHead('每週回顧', `${weekTitle(state.selDate)}的回顧`, 'review')}
    <div class="stack">
      ${weekNav()}
      <section class="sec" id="review-sec">
        <h2>這一週的回顧</h2>
        ${active.length
          ? html`<div class="field-list">${questions}</div>
              <p class="hint hint-after">內容會自動儲存。問題可以在「設定」頁修改。</p>`
          : html`<p class="hint">還沒有回顧問題，可以在「設定」頁新增。</p>`}
        ${old.length
          ? html`<div class="review-old">
              <h3>已刪除的問題</h3>
              <p class="hint">這一週回答過、後來刪掉的問題，只能看不能改。</p>
              <dl class="review-old-list">${old.map(o => html`<dt>${o.q}</dt><dd>${o.text}</dd>`)}</dl>
            </div>`
          : ''}
      </section>
      <section class="sec" id="backup-sec">
        <h2>備份</h2>
        <p class="hint">包含紀錄與設定。匯入會換掉目前的紀錄。</p>
        <div class="actions">
          <button type="button" class="btn" id="btn-export">匯出 JSON</button>
          <button type="button" class="btn" id="btn-import">匯入 JSON</button>
          <input type="file" id="file-import" accept="application/json,.json" hidden>
        </div>
        <p class="form-msg" id="backup-msg" role="status"></p>
      </section>
      ${state.account
        ? html`<section class="sec" id="account-sec">
            <h2>帳號</h2>
            <p class="hint">用 ${state.account} 登入，紀錄存在雲端。登出後這台裝置要再登入才看得到紀錄。</p>
            <div class="actions">
              <button type="button" class="btn" id="btn-sign-out">登出</button>
            </div>
          </section>`
        : ''}
    </div>`;
}
