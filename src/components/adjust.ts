import { html } from 'lit-html';
import { ADJUST_NOTE, FIX_NOTE } from '../config/habits';
import { LIFE_TYPES } from '../lib/blocks';
import { activeTypes } from '../lib/kinds';
import { PRESET_NAME_MAX } from '../lib/presets';
import type { Float, Preset } from '../types';
import { PLUS, tourButton } from './view-head';

// 調整時間表的入口、操作說明與底部按鈕。按鈕的動作由 main.ts 依 data-act 處理。
// 訊息區（.form-msg）不綁定內容，由 main.ts 直接寫入文字，每次重畫前清空。

/**
 * 還沒開始調整時，時間表上方的入口。舊版定稿的日子不能調整，按鈕停用，說明改成不能調整的原因；
 * lockedNote 為 null 表示可以調整。past 為 true 是過去的日子，說明改成修正實際紀錄。
 */
export const adjustEntry = (lockedNote: string | null, past = false) => html`<div class="adjust-entry">
    <button type="button" class="btn" id="btn-adjust" aria-describedby="adjust-note" ?disabled=${!!lockedNote}>調整時間表</button>
    <p class="hint" id="adjust-note">${lockedNote ?? (past ? FIX_NOTE : ADJUST_NOTE)}</p>
  </div>
  <p class="form-msg" id="adjust-msg" role="status"></p>`;

/** 調整中，時間表上方：一句話加導覽，操作方法在導覽裡（config/tour.ts 的 adjust） */
export const adjustHint = () => html`<div class="adjust-entry">
    ${tourButton('adjust')}
    <p class="hint">改好後按最下面的「確認」才會儲存。</p>
  </div>
  <p class="form-msg" id="adjust-msg" role="status"></p>`;

/** 插入時可以選的類型：起床、吃飯、休息是浮動事項或空白，不能插入成任務 */
const insertTypes = () => activeTypes().filter(t => !LIFE_TYPES.has(t.id));

/** 插入時預先選的類型：臨時行程，被刪掉了就選第一個 */
const DEFAULT_INSERT_TYPE = 'event';

/**
 * 插入的表單。開始時間用文字欄位，24 小時制，打「1400」或「14:00」都可以，沒有上午、下午。
 * 「項目」預設是新任務；選浮動事項時是補記忘了按的吃飯、洗澡，名稱、類型與固定照那個浮動事項。
 * 欄位沒有綁定值（預設值除外），重畫不會清掉使用者填到一半的內容；按下插入後由 main.ts 讀取。
 */
export const insertForm = (defaultStart: string, floats: Float[]) => {
  const types = insertTypes();
  const pick = types.some(t => t.id === DEFAULT_INSERT_TYPE) ? DEFAULT_INSERT_TYPE : types[0]?.id;
  return html`<fieldset class="insert-form" id="insert-form">
    <legend><span class="add-mark" aria-hidden="true">+</span>插入</legend>
    <p class="hint" id="insert-note">不方便按開始時，插入固定時段。名稱、類型和原本的任務一樣，就算同一次。</p>
    <div class="insert-fields">
      <label class="field-label" for="new-item">時段<select id="new-item">
        <option value="">新任務</option>
        ${floats.length ? html`<optgroup label="浮動事項（補記）">${floats.map(f => html`<option value=${f.id}>${f.label}</option>`)}</optgroup>` : ''}
      </select></label>
      <label class="field-label" for="new-label">名稱<input type="text" id="new-label" maxlength="40" autocomplete="off" placeholder="例如：小組會議" aria-describedby="insert-note"></label>
      <label class="field-label" for="new-start">開始（24 小時制）<input type="text" id="new-start" inputmode="numeric" autocomplete="off" placeholder="例如 1400" value=${defaultStart}></label>
      <label class="field-label" for="new-len">長度（分鐘）<input type="number" id="new-len" min="5" max="600" step="5" value="60"></label>
      <label class="field-label" for="new-type">類型<select id="new-type">
        ${types.map(t => html`<option value=${t.id} ?selected=${t.id === pick}>${t.label}</option>`)}
      </select></label>
    </div>
    <label class="check-label" for="new-lock"><input type="checkbox" id="new-lock" checked><span>固定時間（不用按開始）</span></label>
    <div class="actions"><button type="button" class="btn" data-act="insert">插入</button></div>
  </fieldset>`;
};

/** 套用其他日期的時間表：選一個日期，把那天的計畫帶進這一天的草稿，按確認後才儲存 */
export const applyForm = () => html`<fieldset class="insert-form" id="apply-form">
    <legend>套用其他日期</legend>
    <p class="hint" id="apply-note">計畫換成那一天的，做過的保留。</p>
    <div class="insert-fields">
      <label class="field-label" for="apply-date">日期<input type="date" id="apply-date" aria-describedby="apply-note"></label>
    </div>
    <div class="actions"><button type="button" class="btn btn-quiet" data-act="apply-date">套用</button></div>
  </fieldset>`;

/**
 * 特殊日範本：套用到這一天（只改草稿，按確認後才儲存），或把這一天現在的樣子存成範本（馬上存進設定，不用等確認）。
 * 範本在「設定」頁改名、刪除、載入成某個星期的每週範本
 */
export const presetForm = (presets: Preset[]) => html`<fieldset class="insert-form" id="preset-form">
    <legend>特殊日範本</legend>
    <p class="hint" id="preset-note">考試日、出遊日這類特別的日子。只記計畫，不記做過的紀錄；改名與刪除在「設定」頁。</p>
    ${presets.length
      ? html`<div class="insert-fields">
          <label class="field-label" for="apply-preset">範本<select id="apply-preset" aria-describedby="preset-note">
            ${presets.map(p => html`<option value=${p.id}>${p.name}</option>`)}
          </select></label>
        </div>
        <div class="actions"><button type="button" class="btn" data-act="apply-preset">套用範本</button></div>`
      : html`<p class="hint">還沒有特殊日範本。</p>`}
    <div class="insert-fields">
      <label class="field-label" for="preset-name">範本名稱<input type="text" id="preset-name" maxlength=${PRESET_NAME_MAX} autocomplete="off"
        placeholder="例如 考試日" aria-describedby="preset-save-note"></label>
    </div>
    <p class="hint" id="preset-save-note">照這一天現在的時間表存，浮動事項照這天星期幾的每週範本。存了馬上生效，不用等確認。</p>
    <div class="actions"><button type="button" class="btn btn-add" data-act="save-preset">${PLUS}把這一天存成範本</button></div>
  </fieldset>`;

/** 調整中，貼在視窗底部的確認與取消。有衝突時確認照樣可以按，按下去會說明原因並帶到衝突清單 */
export const adjustBar = () => html`<div class="adjust-bar" role="group" aria-label="儲存或取消調整">
    <p class="form-msg is-error" id="adjust-error" role="alert"></p>
    <div class="actions">
      <button type="button" class="btn btn-solid" data-act="confirm">確認</button>
      <button type="button" class="btn" data-act="cancel">取消</button>
      <button type="button" class="btn btn-quiet" data-act="reset">還原原定時間表</button>
    </div>
  </div>`;
