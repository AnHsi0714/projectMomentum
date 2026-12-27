import { html, type TemplateResult } from 'lit-html';

/**
 * 雲端版還沒登入時的畫面，取代所有頁面。按鈕由 main.ts 依 data-sign-in 處理，
 * msg 是上一次登入沒成功的原因
 */
export function signInView(msg: string, busy: boolean): TemplateResult {
  return html`<div class="view-head"><div><h1 id="view-title" tabindex="-1">登入</h1>
      <p class="view-sub">紀錄存在雲端，手機和電腦用同一份</p></div></div>
    <section class="welcome sign-in" aria-labelledby="view-title">
      <p>用 Google 帳號登入。紀錄只有你自己讀得到，離線時也能記，連上網路後自動同步。</p>
      <p>在電腦上用過 npm run dev 的版本？先在那邊的「回顧」頁匯出備份，登入後到這裡的「回顧」頁匯入。</p>
      <div class="actions">
        <button type="button" class="btn btn-primary" data-sign-in ?disabled=${busy}>${busy ? '登入中…' : '用 Google 帳號登入'}</button>
      </div>
      <p class="form-msg" role="status">${msg}</p>
    </section>`;
}
