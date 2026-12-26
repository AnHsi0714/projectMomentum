import { html, type TemplateResult } from 'lit-html';
import { ifDefined } from 'lit-html/directives/if-defined.js';
import { live } from 'lit-html/directives/live.js';
import { BUILTIN_TYPES, MARK_COLORS } from '../config/kinds';
import { STRIP_KEYS } from '../config/tour';
import { ANY_STAGE, DAY_NAMES, WEEK_ORDER } from '../config/schedule';
import { parseTimeInput, sleepRange, TARGET_RANGE, THEME_MAX } from '../lib/blocks';
import { colorName, markClass, typeLabel } from '../lib/kinds';
import { dayEndMin, dayStartMin, fmtTime, currentTime, dkey, isNextDay, logicalDay } from '../lib/time';
import { timeStrip, type StripSeg } from '../components/time-strip';
import { PLUS, viewHead } from '../components/view-head';
import { PIN, TRASH } from '../components/icons';
import { PRESET_NAME_MAX, presetSummary } from '../lib/presets';
import { isAdjusted } from '../lib/schedule';
import {
  dayDraft, dirtyDays, dirtyNames, dirtyPresets, habitUsers, isSettingsDirty, presetDraft, stageLabels, startSettingsDraft, typeLabels, type SettingsDraft,
} from '../lib/settings-draft';
import { settings } from '../lib/store';
import { draftSleepMin, isSleepDirty, isThemeDirty, liveOverlaps, spanOf, stripRows, type ActRow, type RowField, type RowProblem, type TemplateDraft } from '../lib/template-draft';
import { state, type FoldKey } from '../state';
import type { Block, BlockType, CustomColor, Habit, Mode, Preset, ReviewQuestion, Stage, TypeDef } from '../types';

// 設定頁：編輯就寢時間、每週範本、先後階段、類型、習慣與回顧問題。所有改動都在 state.sdraft（整份設定的草稿），按一次儲存全部寫進設定檔，
// 切換星期不會丟掉改到一半的內容。
// 輸入時改草稿並重畫（時間條、卡片標題與重疊跟著變），欄位用 live() 綁定，重畫不會打斷打字。
// 按鈕與欄位的事件由 settings-page.ts 依 data-set-* 處理。訊息區（.form-msg）由那裡直接寫入文字，
// 放在貼在視窗底部的儲存列裡，捲到哪裡都看得到。

/** 釘子的組合怎麼稱呼：卡片標題與閱讀器用 */
const PIN_LABEL: Record<Exclude<Mode, 'float'>, string> = { clock: '固定', start: '釘住開始', end: '釘住結束', press: '任務' };

/** 整份設定的草稿，還沒有就從設定檔開始 */
export const currentSettingsDraft = (): SettingsDraft => (state.sdraft ??= startSettingsDraft(settings));

/** 用到這個類型的活動（看草稿） */
const typeUsersOf = (sd: SettingsDraft, id: string) => typeLabels(sd, settings.template, id);

/** 正在編輯的特殊日範本；沒有在編輯（或已經刪掉、取消變更後不見了）是 undefined */
export function currentPreset(): Preset | undefined {
  if (!state.setPreset) return undefined;
  const p = currentSettingsDraft().presets.find(x => x.id === state.setPreset);
  if (!p) state.setPreset = null;
  return p;
}

/** 目前在編輯的草稿：選了特殊日範本就是它，不然是選的那個星期 */
export function currentTemplateDraft(): TemplateDraft {
  const sd = currentSettingsDraft();
  const p = currentPreset();
  return p ? presetDraft(sd, p) : dayDraft(sd, state.setDay, settings.template);
}

const nameOf = (r: ActRow) => r.label.trim() || '未命名';

/**
 * 類型選單：草稿裡的類型（還沒儲存的新類型也能選）。固定與任務不能選休息（休息就是任務之間的空白）；
 * 已經選了的照樣列出，才看得到要改，刪掉的類型也一樣
 */
function typesFor(r: ActRow, types: TypeDef[]): { id: BlockType; label: string }[] {
  const list = types.filter(t => t.id !== 'rest' || r.mode === 'float' || r.type === 'rest');
  return r.type && !list.some(t => t.id === r.type) ? [...list, { id: r.type, label: typeLabel(r.type) }] : list;
}

/** 時間條上標的釘子：只釘一頭的才標，兩頭都釘的已經用虛線框標成固定 */
const pinsOf = (b: Block) => ({ start: b.mode === 'start', end: b.mode === 'end' });

/** 卡片標題：固定與任務寫時間，浮動事項寫「浮動」，時間還沒填好寫「時間未定」 */
function rowTitle(r: ActRow): string {
  if (r.mode === 'float') return `浮動・${nameOf(r)}`;
  const sp = spanOf(r);
  return sp ? `${fmtTime(sp.start)}–${fmtTime(sp.end)}・${nameOf(r)}` : `時間未定・${nameOf(r)}`;
}

/** 這一列要顯示的問題：上一次儲存時找到的，加上編輯中就看得到的重疊（訊息相同的只列一次） */
function rowProblems(d: TemplateDraft, overlaps: RowProblem[], i: number): RowProblem[] {
  const all = [...d.problems, ...overlaps].filter(p => p.index === i);
  return all.filter((p, k) => all.findIndex(q => q.message === p.message) === k);
}

/** 新增活動時從哪裡開始找空白：第一個活動的開始（起床之前不排事），這一天還沒有活動就從一天的開始 */
export const stripFrom = (d: TemplateDraft): number => {
  const starts = stripRows(d.rows).map(x => spanOf(x.row)!.start);
  return starts.length ? Math.min(...starts) : dayStartMin();
};

/**
 * 設定頁的時間條（畫法見 time-strip.ts）：固定與任務從左排到右，重疊的分成上下兩排並加紅框。
 * 按住任務左右拖是移動，拖右邊緣是改長度；點一下（沒拖）跳到那一列改名稱等其他欄位。
 * 每塊是 role="slider"：左右鍵移動 5 分鐘，Page Up／Page Down 移動 30 分鐘，Shift 加左右鍵改長度，Enter 跳到那一列。
 * 拖動與按鍵由 settings-page.ts 處理。範本裡的固定時段也能拖，虛線框只是標出它是固定。
 * 每一塊的位置編號（data-seg）照 stripRows 的順序，清單重排時不變；id 用活動的 id。
 */
function templateStrip(d: TemplateDraft, overlaps: RowProblem[], sleep: number, types: TypeDef[]): TemplateResult {
  const clash = new Set(overlaps.map(p => p.index));
  const segs: StripSeg[] = stripRows(d.rows).map(({ row: r, index: i }, k) => {
    const { start: s, end: e } = spanOf(r)!;
    const block: Block = {
      id: r.id, start: fmtTime(s), end: fmtTime(Math.min(e, dayEndMin() - 1)), label: nameOf(r),
      type: r.type, mode: r.mode === 'float' ? 'press' : r.mode,
    };
    return { block, start: s, end: e, clash: clash.has(i), fixed: r.mode === 'clock', pins: pinsOf(block), drag: { seg: k, id: `seg-${r.id}`, max: sleep - (e - s) } };
  });
  // 時間條從一天的開始畫到就寢，整天都看得到、拖得到
  const lo = dayStartMin();
  const hi = Math.max(sleep, ...segs.map(x => x.end));
  return timeStrip({
    lo, hi, segs, sleep, clashText: '有重疊', id: 'set-strip', className: 'set-strip', label: '時間條', describedby: 'set-strip-help',
    markOf: t => markClass(t, types),
  });
}

/** 一個活動：所有欄位都能直接改，刪除接在欄位同一排的最後；錯誤寫在這一列的最後，欄位用 aria-describedby 指到它 */
function actRow(r: ActRow, i: number, d: TemplateDraft, overlaps: RowProblem[], stages: Stage[], types: TypeDef[]): TemplateResult {
  const problems = rowProblems(d, overlaps, i);
  const bad = (f: RowField) => problems.some(p => p.field === f);
  const errId = `s${i}-err`;
  const desc = (f: RowField, extra = '') => [extra, bad(f) ? errId : ''].filter(Boolean).join(' ') || undefined;
  const float = r.mode === 'float';
  return html`<li class="act-row ${problems.length ? 'has-error' : ''}">
    <fieldset>
      <legend>${rowTitle(r)}<span class="sr-only">（第 ${i + 1} 個，共 ${d.rows.length} 個）</span></legend>
      <div class="act-main">
      <div class="insert-fields">
        <label class="field-label" for="s${i}-label">名稱<input type="text" id="s${i}-label" data-sf="label" data-i=${i}
          maxlength="40" autocomplete="off" .value=${live(r.label)} aria-invalid=${bad('label') ? 'true' : 'false'} aria-describedby=${ifDefined(desc('label'))}></label>
        <label class="field-label" for="s${i}-type">類型<select id="s${i}-type" data-sf="type" data-i=${i} .value=${live(r.type)}
          aria-invalid=${bad('type') ? 'true' : 'false'} aria-describedby=${ifDefined(desc('type'))}>
          ${r.type ? '' : html`<option value="" selected>請選擇</option>`}
          ${typesFor(r, types).map(t => html`<option value=${t.id} ?selected=${t.id === r.type}>${t.label}</option>`)}
        </select></label>
        <label class="field-label" for="s${i}-mode">種類<select id="s${i}-mode" data-sf="mode" data-i=${i} .value=${live(float ? 'float' : 'timed')} aria-describedby="set-modes">
          <option value="timed" ?selected=${!float}>時段</option>
          <option value="float" ?selected=${float}>浮動事項</option>
        </select></label>
        ${float
          ? ''
          : html`<div class="field-label set-pins" role="group" aria-labelledby="s${i}-pins-label" aria-describedby="set-modes">
              <span id="s${i}-pins-label">釘住<span class="sr-only">：${PIN_LABEL[r.mode as Exclude<Mode, 'float'>]}</span></span>
              <span class="pin-pair">
                <button type="button" class="btn btn-toggle" data-set-act="pin-start" data-i=${i} aria-pressed=${r.mode === 'clock' || r.mode === 'start' ? 'true' : 'false'}
                  title="釘住開始：時間到自動開始">${PIN}開始</button>
                <button type="button" class="btn btn-toggle" data-set-act="pin-end" data-i=${i} aria-pressed=${r.mode === 'clock' || r.mode === 'end' ? 'true' : 'false'}
                  title="釘住結束：時間到自動結束">${PIN}結束</button>
              </span>
            </div>`}
        <label class="field-label" for="s${i}-start">${float ? '目標時間（可不填）' : '開始（24 小時制）'}<input type="text" id="s${i}-start"
          data-sf="start" data-i=${i} inputmode="numeric" autocomplete="off" placeholder="例如 1400" .value=${live(r.start)}
          aria-invalid=${bad('start') ? 'true' : 'false'} aria-describedby=${ifDefined(desc('start'))}></label>
        <label class="field-label" for="s${i}-minutes">${float ? '大概長度（分鐘）' : '長度（分鐘）'}<input type="number" id="s${i}-minutes"
          data-sf="minutes" data-i=${i} min="5" max="1440" step="5" .value=${live(r.minutes)}
          aria-invalid=${bad('minutes') ? 'true' : 'false'} aria-describedby=${ifDefined(desc('minutes'))}></label>
        ${float
          ? html`<label class="field-label" for="s${i}-stage">先後階段<select id="s${i}-stage" data-sf="stage" data-i=${i} .value=${live(r.stage)}
              aria-invalid=${bad('stage') ? 'true' : 'false'} aria-describedby=${ifDefined(desc('stage', 'stage-note'))}>
              ${r.stage === ANY_STAGE || stages.some(s => s.id === r.stage) ? '' : html`<option value="" selected>請選擇</option>`}
              ${stages.map((s, k) => html`<option value=${s.id} ?selected=${s.id === r.stage}>${k + 1}. ${s.label}</option>`)}
              <option value=${ANY_STAGE} ?selected=${r.stage === ANY_STAGE}>不分先後</option>
            </select></label>`
          : ''}
      </div>
      <button type="button" class="btn icon-btn icon-quiet is-danger" data-set-act="delete" data-i=${i} title="刪除"><span class="sr-only">刪除時段 ${i + 1}${r.label ? `「${r.label}」` : ''}</span>${TRASH}</button>
      </div>
      ${float
        ? html`<label class="check-label" for="s${i}-repeat"><input type="checkbox" id="s${i}-repeat" data-sf="repeat" data-i=${i}
            .checked=${live(r.repeat)} aria-describedby="repeat-note"><span>一天可以做好幾次</span></label>`
        : ''}
      <p class="act-error" id=${errId}>${problems.map(p => html`<span>${p.message}</span>`)}</p>
    </fieldset>
  </li>`;
}

/** 用到某個階段或類型的活動，寫成一句話；沒有就說沒有 */
const usedBy = (labels: string[], what = '階段') => (labels.length ? `用到的時段：${labels.join('、')}` : `還沒有時段用這個${what}`);

/**
 * 一個先後階段：拖曳把手、名稱、順序（1 到 n）與刪除，下面寫哪些活動用它。和活動一樣，按儲存才生效。
 * 把手只給滑鼠與觸控用（見 list-drag.ts），鍵盤與閱讀器用順序選單，所以把手對閱讀器隱藏。
 */
function stageRow(s: Stage, k: number, n: number, labels: string[]): TemplateResult {
  return html`<li class="stage-row">
    <span class="drag-grip" data-drag-grip aria-hidden="true" title="拖動來排順序"></span>
    <label class="field-label" for="st-${s.id}-label">名稱<input type="text" id="st-${s.id}-label" data-stage-label=${k}
      maxlength="20" autocomplete="off" .value=${live(s.label)}></label>
    <label class="field-label" for="st-${s.id}-order">順序<select id="st-${s.id}-order" data-stage-order=${k} .value=${live(String(k))}>
      ${Array.from({ length: n }, (_, j) => html`<option value=${j} ?selected=${j === k}>${j + 1}</option>`)}
    </select></label>
    <button type="button" class="btn icon-btn icon-quiet is-danger" data-stage-act="delete" data-k=${k} title="刪除"><span class="sr-only">刪除階段「${s.label}」</span>${TRASH}</button>
    <p class="hint stage-users">${usedBy(labels)}</p>
  </li>`;
}

/**
 * 一個回顧問題：拖曳把手、題目、順序（1 到 n）與刪除。和階段一樣，把手只給指標用，鍵盤與閱讀器用順序選單。
 * 題目打完離開欄位才改（見 settings-page.ts），空白會退回原本的題目。
 */
function questionRow(q: ReviewQuestion, k: number, n: number): TemplateResult {
  return html`<li class="stage-row">
    <span class="drag-grip" data-drag-grip aria-hidden="true" title="拖動來排順序"></span>
    <label class="field-label" for="qu-${q.id}-text">第 ${k + 1} 題<input type="text" id="qu-${q.id}-text" data-ques-text=${k}
      maxlength="100" autocomplete="off" .value=${live(q.text)}></label>
    <label class="field-label" for="qu-${q.id}-order">順序<select id="qu-${q.id}-order" data-ques-order=${k} .value=${live(String(k))}>
      ${Array.from({ length: n }, (_, j) => html`<option value=${j} ?selected=${j === k}>${j + 1}</option>`)}
    </select></label>
    <button type="button" class="btn icon-btn icon-quiet is-danger" data-ques-act="delete" data-k=${k} title="刪除"><span class="sr-only">刪除第 ${k + 1} 題「${q.text}」</span>${TRASH}</button>
  </li>`;
}

/** 新增鈕前面的「+」：新增的按鈕一律放在清單上方，不用捲到最下面才找得到 */

/**
 * 底色的選擇：一排色塊（單選鈕），畫面上只看到顏色，名稱給閱讀器與滑鼠提示。
 * 內建色在前，自訂色接在後面；選中的色塊加粗框與打勾，不只靠顏色。
 * 最後一塊是「+」：打開調色盤挑顏色，挑好直接套用到這個類型（見 settings-page.ts 的 data-type-pick）
 */
function swatches(t: TypeDef, k: number, colors: CustomColor[]): TemplateResult {
  const ids = [...MARK_COLORS.map(c => c.id as string), ...colors.map(c => c.id)];
  return html`<fieldset class="swatches">
    <legend class="swatches-legend">底色</legend>
    <div class="swatch-row">${ids.map(id => {
      const name = colorName(id, colors);
      return html`<label class="swatch ${id === 'none' ? 'swatch-none' : `hl-${id}`}" title=${name}>
        <input type="radio" class="swatch-input" name="ty-${t.id}-color" value=${id} data-type-color=${k} .checked=${live(id === t.color)}>
        <span class="sr-only">${name}</span>
      </label>`;
    })}<label class="swatch swatch-add" title="用調色盤挑別的顏色">
        <input type="color" class="swatch-input" data-type-pick=${k} value=${pickerValue(t, colors)}>
        <span aria-hidden="true">+</span><span class="sr-only">用調色盤挑別的顏色</span>
      </label></div>
  </fieldset>`;
}

/** 調色盤一打開時的顏色：用自訂色的類型從它的淺色版開始，其他從一個中間的顏色開始 */
const pickerValue = (t: TypeDef, colors: CustomColor[]): string => colors.find(c => c.id === t.color)?.light ?? '#8fd3e0';

/**
 * 一個類型：名稱、算哪個習慣與刪除（內建的起床、休息不能刪，改寫一行說明），下面是底色的色塊、
 * 能不能插入成任務與要不要列在本週卡片的勾選（內建的不顯示，兩個都固定不行），最後是樣本與哪些活動用它。
 * 名稱打完離開欄位才改（見 settings-page.ts）。每週範本還在用的類型，按刪除時會說明要先改掉
 */
function typeRow(t: TypeDef, k: number, habits: Habit[], users: string[], colors: CustomColor[]): TemplateResult {
  return html`<li class="type-row">
    <label class="field-label" for="ty-${t.id}-label">名稱<input type="text" id="ty-${t.id}-label" data-type-label=${k}
      maxlength="20" autocomplete="off" .value=${live(t.label)}></label>
    <label class="field-label" for="ty-${t.id}-habit">算哪個習慣<select id="ty-${t.id}-habit" data-type-habit=${k} .value=${live(t.habit ?? '')}>
      <option value="" ?selected=${!t.habit}>不算習慣</option>
      ${habits.map(h => html`<option value=${h.id} ?selected=${h.id === t.habit}>${h.name}</option>`)}
    </select></label>
    ${BUILTIN_TYPES.has(t.id)
      ? html`<p class="hint type-builtin">內建，不能刪除</p>`
      : html`<button type="button" class="btn icon-btn icon-quiet is-danger" data-type-act="delete" data-k=${k} title="刪除"><span class="sr-only">刪除類型「${t.label}」</span>${TRASH}</button>`}
    ${swatches(t, k, colors)}
    ${BUILTIN_TYPES.has(t.id)
      ? ''
      : html`<div class="type-flags">
          <label class="check-label" for="ty-${t.id}-task"><input type="checkbox" id="ty-${t.id}-task" data-type-task=${k}
            .checked=${live(t.task)} aria-describedby="type-flags-note"><span>可以插入成任務</span></label>
          <label class="check-label" for="ty-${t.id}-week"><input type="checkbox" id="ty-${t.id}-week" data-type-week=${k}
            .checked=${live(t.week)} aria-describedby="type-flags-note"><span>列在本週卡片</span></label>
        </div>`}
    <p class="hint type-sample">樣本：<span class="mark ${markClass(t.id, [t])}">${t.label}</span>・${usedBy(users, '類型')}</p>
  </li>`;
}

/** 一個習慣：拖曳把手、名稱、每週目標、順序與刪除。和回顧問題一樣，把手只給指標用，鍵盤與閱讀器用順序選單 */
function habitRow(h: Habit, k: number, n: number, users: string[]): TemplateResult {
  const days = Array.from({ length: TARGET_RANGE[1] - TARGET_RANGE[0] + 1 }, (_, j) => TARGET_RANGE[0] + j);
  return html`<li class="stage-row habit-row">
    <span class="drag-grip" data-drag-grip aria-hidden="true" title="拖動來排順序"></span>
    <label class="field-label" for="hb-${h.id}-name">名稱<input type="text" id="hb-${h.id}-name" data-habit-name=${k}
      maxlength="20" autocomplete="off" .value=${live(h.name)}></label>
    <label class="field-label" for="hb-${h.id}-target">每週目標<select id="hb-${h.id}-target" data-habit-target=${k} .value=${live(String(h.target))}>
      ${days.map(j => html`<option value=${j} ?selected=${j === h.target}>${j} 天</option>`)}
    </select></label>
    <label class="field-label" for="hb-${h.id}-order">順序<select id="hb-${h.id}-order" data-habit-order=${k} .value=${live(String(k))}>
      ${Array.from({ length: n }, (_, j) => html`<option value=${j} ?selected=${j === k}>${j + 1}</option>`)}
    </select></label>
    <button type="button" class="btn icon-btn icon-quiet is-danger" data-habit-act="delete" data-k=${k} title="刪除"><span class="sr-only">刪除習慣「${h.name}」</span>${TRASH}</button>
    <p class="hint stage-users">${users.length ? `算這個習慣的類型：${users.join('、')}` : '還沒有類型算這個習慣，在「類型」選'}</p>
  </li>`;
}

/** 特殊日範本的一列：名稱、編輯活動、載入到最後選的星期、刪除，下面是內容摘要 */
function presetRow(p: Preset, k: number, dayName: string, dirty: boolean): TemplateResult {
  return html`<li class="stage-row preset-row">
    <label class="field-label" for="ps-${p.id}-name">名稱<input type="text" id="ps-${p.id}-name" data-preset-name=${k}
      maxlength=${PRESET_NAME_MAX} autocomplete="off" .value=${live(p.name)} aria-describedby="ps-${p.id}-sum"></label>
    <button type="button" class="btn" data-preset-act="edit" data-k=${k}>編輯時段<span class="sr-only">：「${p.name}」</span></button>
    <button type="button" class="btn" data-preset-act="load" data-k=${k}>載入到${dayName}<span class="sr-only">：「${p.name}」</span></button>
    <button type="button" class="btn icon-btn icon-quiet is-danger" data-preset-act="delete" data-k=${k} title="刪除"><span class="sr-only">刪除特殊日範本「${p.name}」</span>${TRASH}</button>
    <p class="hint stage-users" id="ps-${p.id}-sum">${dirty ? '時段有未儲存的修改。' : presetSummary(p)}</p>
  </li>`;
}

/** 星期按鈕：有沒儲存變更的那天加一個點，閱讀器唸「未儲存」 */
const DIRTY_MARK = html`<span class="dirty-dot" aria-hidden="true">•</span><span class="sr-only">（未儲存）</span>`;

/**
 * 星期按鈕，後面接著特殊日範本的按鈕：選了哪個就在下面編輯它。有沒儲存變更的加一個點，閱讀器唸「未儲存」。
 * cur 是選的星期，preset 是選的特殊日範本 id（選了範本時星期都不按下）
 */
function dayButtons(sd: SettingsDraft, cur: number, preset: string | undefined): TemplateResult {
  const dirty = new Set(dirtyDays(sd));
  const dirtyP = new Set(dirtyPresets(sd).map(p => p.id));
  return html`<div class="set-days" role="group" aria-label="選擇星期">
    ${WEEK_ORDER.map(
      day => html`<button type="button" class="btn" data-set-day=${day} aria-pressed=${!preset && day === cur ? 'true' : 'false'}>週${DAY_NAMES[day]}${dirty.has(day) ? DIRTY_MARK : ''}</button>`,
    )}
  </div>
  ${sd.presets.length
    ? html`<div class="set-days set-presets" role="group" aria-label="選擇特殊日範本">
        ${sd.presets.map(
          p => html`<button type="button" class="btn" data-set-preset=${p.id} aria-pressed=${p.id === preset ? 'true' : 'false'}>${p.name}${dirtyP.has(p.id) ? DIRTY_MARK : ''}</button>`,
        )}
      </div>`
    : ''}`;
}

/**
 * 可以收合的一節：標題是一個按鈕（aria-expanded），按了展開或收起內容。
 * 設定頁很長，收起不用的節，要找的節不必一路捲下去。展開與否記在 state.setOpen，換頁回來還是一樣。
 * sum 是一句話：這一節管什麼，以及現在的設定。收起時寫在標題下面，不用一個個點開才知道；展開後內容自己有說明，就收起來
 */
function fold(key: FoldKey, title: string, sum: string, body: TemplateResult): TemplateResult {
  const open = state.setOpen[key];
  return html`<section class="sec fold ${open ? 'is-open' : ''}" aria-labelledby="fold-${key}-title">
    <div class="fold-head">
      <h2 id="fold-${key}-title"><button type="button" class="fold-btn" data-fold=${key} aria-expanded=${open ? 'true' : 'false'}
        aria-controls="fold-${key}" aria-describedby="fold-${key}-sum">${title}</button></h2>
      <p class="fold-sum" id="fold-${key}-sum" ?hidden=${open}>${sum}</p>
    </div>
    <div class="fold-body" id="fold-${key}" ?hidden=${!open}>${body}</div>
  </section>`;
}

export function renderSettings(): TemplateResult {
  const sd = currentSettingsDraft();
  const d = currentTemplateDraft();
  const sleep = draftSleepMin(d);
  const overlaps = liveOverlaps(d.rows);
  const from = state.copyFrom ?? state.setDay;
  const preset = currentPreset();
  // 正在編輯的是哪一個：星期寫「週一」，特殊日範本寫「「考試日」」
  const dayName = preset ? `「${preset.name}」` : `週${DAY_NAMES[d.day]}`;
  // 載入特殊日範本時載入到哪個星期：最後選的那個
  const loadDay = `週${DAY_NAMES[state.setDay]}`;
  const unsaved = dirtyNames(sd);
  const today = logicalDay(currentTime());
  // 今天沒調整過、而且改了今天那個星期：儲存後今天的時間表會跟著變，先寫出來
  const touchesToday = dirtyDays(sd).includes(today.getDay()) && !isAdjusted(dkey(today));
  return html`${viewHead('設定', '作息、類型、習慣與回顧問題', 'settings')}
    <div class="stack set-page">
      ${fold('day', '一天的開始', `${parseTimeInput(sd.dayStart) ?? sd.dayStart} 以前的凌晨算前一天，晚睡的人可以往後調。`, html`
        <p class="hint" id="day-start-note">還沒到這個時間的凌晨算前一天，就寢時間可以排過午夜。例如設 04:00，凌晨 01:30 就寢還算同一天；
          日夜顛倒的話，設成起床之前，例如 16:00。改了之後，以前的紀錄不會搬到別天。</p>
        <div class="set-sleep">
          <label class="field-label" for="set-day-start">一天從幾點開始<input type="text" id="set-day-start" inputmode="numeric" autocomplete="off"
            placeholder="例如 0400" maxlength="5" .value=${live(sd.dayStart)} aria-describedby="day-start-note"></label>
        </div>`)}

      ${fold('template', preset ? `特殊日範本：${preset.name}` : `每週範本：${dayName}`, `每個星期幾原定的時段、就寢時間與主題。${dayName}有 ${d.rows.length} 個時段。`, html`
        <p class="hint" id="set-modes"><strong>時段</strong>的開始、結束各有一個釘子：釘住的那一頭時間到就自動開始或結束，兩頭都釘是固定，都不釘是任務。<strong>浮動事項</strong>不排時間，要做時再按。</p>
        <p class="hint" id="set-strip-help">拖動改時間，拖右邊緣改長度，點一下改內容。<span class="sr-only">${STRIP_KEYS}按 Enter 修改內容。</span></p>
        <div class="set-sticky">
          ${dayButtons(sd, state.setDay, preset?.id)}
          ${templateStrip(d, overlaps, sleep, sd.types)}
        </div>
        ${preset
          ? html`<p class="hint set-sleep" id="preset-day-note">特殊日範本沒有自己的就寢時間與主題，套用到哪一天就照那天的；任務最晚可以排到 ${sleepRange()[1]}${isNextDay(sleepRange()[1]) ? '（隔天）' : ''}。改這裡不會影響任何星期。</p>`
          : html`<div class="set-sleep">
          <label class="field-label" for="set-sleep">${dayName}的就寢時間<input type="text" id="set-sleep" inputmode="numeric" autocomplete="off"
            placeholder="例如 2330" maxlength="5" .value=${live(d.sleep)} aria-describedby="sleep-note"></label>
          <p class="hint" id="sleep-note">這一天的任務都不能排到這之後。24 小時制，${sleepRange()[0]} 到 ${sleepRange()[1]}${isNextDay(sleepRange()[1]) ? '（隔天）' : ''}。複製到其他天時一起複製。${isSleepDirty(d) ? html`<span class="sr-only">（未儲存）</span>` : ''}</p>
        </div>
        <div class="set-theme">
          <label class="field-label" for="set-theme">${dayName}的主題<input type="text" id="set-theme" autocomplete="off"
            placeholder="例如 課業與運動日" maxlength=${THEME_MAX} .value=${live(d.theme)} aria-describedby="theme-note"></label>
          <p class="hint" id="theme-note">一句話說明這天的重點，顯示在「今天」頁的日期下面，可以空白。${isThemeDirty(d) ? html`<span class="sr-only">（未儲存）</span>` : ''}</p>
        </div>`}
        <div class="add-bar"><button type="button" class="btn btn-add" data-set-act="add">${PLUS}新增時段</button></div>
        ${d.rows.length
          ? html`<ol class="act-list" role="list">${d.rows.map((r, i) => actRow(r, i, d, overlaps, sd.stages, sd.types))}</ol>`
          : html`<p class="hint">${preset ? '這個特殊日範本還沒有時段。' : '這一天沒有時段。'}</p>`}
        ${preset
          ? ''
          : html`<div class="actions">
              <button type="button" class="btn btn-text" data-set-act="default">${dayName}還原成預設</button>
            </div>`}`)}

      ${fold('copy', '複製到其他天', '排好一天，把同樣的時段、就寢時間與主題複製到其他星期。', html`
        <fieldset class="insert-form">
          <legend>從哪一天複製到哪幾天</legend>
          <p class="hint" id="copy-note">勾選的日子，原本的時段、就寢時間與主題會被換掉。</p>
          <div class="copy-line">
            <label class="copy-from" for="copy-from">從<select id="copy-from" .value=${live(String(from))} aria-describedby="copy-note">
              ${WEEK_ORDER.map(day => html`<option value=${day} ?selected=${day === from}>週${DAY_NAMES[day]}</option>`)}
            </select></label>
            <span class="copy-to-label" id="copy-to-label">複製到</span>
            <div class="set-copy" role="group" aria-labelledby="copy-to-label">
              ${WEEK_ORDER.filter(day => day !== from).map(
                day => html`<label class="check-label" for="copy-${day}"><input type="checkbox" id="copy-${day}" data-copy-day=${day}
                  .checked=${live(state.copyTo.includes(day))}><span>週${DAY_NAMES[day]}</span></label>`,
              )}
            </div>
            <button type="button" class="btn" data-set-act="copy" aria-describedby="copy-note">複製</button>
          </div>
        </fieldset>`)}

      ${fold('presets', '特殊日範本', `考試日這類特別的一天，存起來之後可以套用到某一天。${sd.presets.length ? `目前有 ${sd.presets.length} 個。` : '還沒有範本。'}`, html`
        <p class="hint" id="preset-note">考試日、出遊日這類和平常不一樣的日子，排好一次存起來，之後在「今天」頁調整時間表時套用到那一天，或在這裡載入成某個星期的每週範本。
          時段和每週範本一樣，用時間條與清單編輯，不會動到任何星期。只記時段，不含就寢時間與主題。</p>
        <div class="add-bar preset-add">
          <label class="field-label" for="preset-base">從哪裡開始<select id="preset-base" aria-describedby="preset-note">
            <option value="">空白</option>
            ${WEEK_ORDER.map(day => html`<option value=${day}>複製週${DAY_NAMES[day]}的時段</option>`)}
          </select></label>
          <button type="button" class="btn btn-add" data-preset-act="add">${PLUS}新增特殊日範本</button>
        </div>
        ${sd.presets.length
          ? html`<ul class="stage-list" role="list" aria-describedby="preset-note">
              ${sd.presets.map((p, k) => presetRow(p, k, loadDay, dirtyPresets(sd).includes(p)))}
            </ul>`
          : html`<p class="hint">還沒有特殊日範本。</p>`}`)}

      ${fold('stages', '浮動事項的先後階段', `吃飯、洗澡這類按鈕什麼時候收起來：做了後面階段的，前面的就不再列出。目前分 ${sd.stages.length} 個階段。`, html`
        <p class="hint" id="stage-note">做了後面階段的事，前面階段的按鈕就收起來。拖左邊的把手可以排順序，新的階段接在最後。</p>
        <div class="add-bar"><button type="button" class="btn btn-add" data-stage-act="add">${PLUS}新增階段</button></div>
        <ol class="stage-list" role="list" aria-describedby="stage-note" data-drag-list="stages">
          ${sd.stages.map((st, k) => stageRow(st, k, sd.stages.length, stageLabels(sd, settings.template, st.id)))}
        </ol>
        <div class="stage-any">
          <h3>不分先後</h3>
          <p>什麼時候做都可以，按鈕留到做過為止。</p>
          <p class="hint">${usedBy(stageLabels(sd, settings.template, ANY_STAGE))}</p>
        </div>
        <div class="stage-any">
          <h3>一天可以做好幾次</h3>
          <p id="repeat-note">做過之後按鈕還在，可以再按。在「每週範本」的浮動事項勾選。</p>
        </div>`)}

      ${fold('types', '類型', `時段的類型，決定螢光筆底色與完成時算哪個習慣。目前有 ${sd.types.filter(t => !t.removed).length} 個。`, html`
        <p class="hint" id="type-note">時段的類型決定時間表上的螢光筆底色，以及完成時算哪個習慣。底色不夠用時，按色塊最後的「+」用調色盤挑。</p>
        <p class="hint" id="type-flags-note">吃飯這類用浮動事項按開始的事，取消「可以插入成任務」，調整時間表時就不會出現在插入的選單裡。勾了「列在本週卡片」的，「本週」頁每天的卡片會列出它的時段時間。</p>
        <div class="add-bar"><button type="button" class="btn btn-add" data-type-act="add">${PLUS}新增類型</button></div>
        <ul class="type-list" role="list" aria-describedby="type-note">
          ${sd.types.map((t, k) => typeRow(t, k, sd.habits, typeUsersOf(sd, t.id), sd.colors))}
        </ul>`)}

      ${fold('habits', '習慣與每週目標', `「本週」頁追蹤的習慣，以及一週幾天算達標。目前有 ${sd.habits.length} 個。`, html`
        <p class="hint" id="habit-note">「本週」頁追蹤的習慣，目標是一週幾天達標。拖左邊的把手可以排順序。</p>
        <div class="add-bar"><button type="button" class="btn btn-add" data-habit-act="add">${PLUS}新增習慣</button></div>
        ${sd.habits.length
          ? html`<ol class="stage-list" role="list" aria-describedby="habit-note" data-drag-list="habits">
              ${sd.habits.map((h, k) => habitRow(h, k, sd.habits.length, habitUsers(sd, h.id)))}
            </ol>`
          : html`<p class="hint">還沒有習慣。</p>`}`)}

      ${fold('questions', '每週回顧的問題', `每週回顧要回答的問題。目前有 ${sd.questions.filter(q => !q.removed).length} 題。`, html`
        <p class="hint" id="ques-note">「回顧」頁每週回答的問題。刪掉的問題，回答過的那幾週照樣看得到。拖左邊的把手可以排順序。</p>
        <div class="add-bar"><button type="button" class="btn btn-add" data-ques-act="add">${PLUS}新增問題</button></div>
        ${sd.questions.length
          ? html`<ol class="stage-list" role="list" aria-describedby="ques-note" data-drag-list="questions">
              ${sd.questions.map((q, k) => questionRow(q, k, sd.questions.length))}
            </ol>`
          : html`<p class="hint">還沒有回顧問題。</p>`}`)}

      <div class="adjust-bar set-bar" role="group" aria-label="儲存設定">
        <p class="set-status ${unsaved.length ? 'is-dirty' : ''}">${unsaved.length
          ? `有未儲存的變更：${unsaved.join('、')}。${touchesToday ? '今天沒調整過，儲存後今天的時間表也會跟著改。' : ''}`
          : '所有變更都已儲存。'}</p>
        <p class="form-msg" id="set-msg" role="status"></p>
        <p class="form-msg is-error" id="set-error" role="alert"></p>
        <div class="actions">
          <button type="button" class="btn ${isSettingsDirty(sd) ? 'btn-primary' : ''}" data-set-act="save">儲存</button>
          <button type="button" class="btn" data-set-act="undo" ?disabled=${!sd.undo.length}>復原上一步</button>
          <button type="button" class="btn btn-text" data-set-act="revert" ?disabled=${!isSettingsDirty(sd)}>取消所有變更</button>
        </div>
      </div>
    </div>`;
}
