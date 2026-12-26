import { html, type TemplateResult } from 'lit-html';
import { settings } from '../lib/store';

/**
 * 第一次開啟時的歡迎卡，放在「今天」頁標題下面。預設的時間表是範例作息，先讓人決定要直接用，還是改成自己的：
 *   先調整成我的作息：到設定頁，展開每週範本並開始設定頁的導覽。
 *   套用範例作息：留在今天頁，開始今天頁的導覽。
 * 兩個都會記下選過了（settings.welcomed），之後不再出現。按鈕由 main.ts 依 data-welcome 處理
 */
export function welcomeCard(): TemplateResult | '' {
  if (settings.welcomed) return '';
  return html`<section class="welcome" aria-labelledby="welcome-title">
    <h2 id="welcome-title">先決定你的作息</h2>
    <p>現在的時間表是範例作息。可以直接套用開始用，之後隨時在「設定」修改；也可以先改成自己的。</p>
    <div class="actions">
      <button type="button" class="btn btn-primary" data-welcome="adjust">先調整成我的作息</button>
      <button type="button" class="btn" data-welcome="default">套用範例作息</button>
    </div>
  </section>`;
}
