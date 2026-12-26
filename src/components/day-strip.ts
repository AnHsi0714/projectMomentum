import { html, nothing, type TemplateResult } from 'lit-html';
import { STRIP_KEYS } from '../config/tour';
import { isClock, pinEnd, sleepOn, type Conflict } from '../lib/blocks';
import { draftConflicts, draftMerges, rowName, stripStart, type Draft } from '../lib/draft';
import { fmtDur, fmtTime, toMin } from '../lib/time';
import type { Block } from '../types';
import { timeStrip, type StripSeg } from './time-strip';
import { clockText } from './time-range';

// 調整時間表時，時間表上方的時間條（畫法見 time-strip.ts），下面接著衝突清單與會合併的清單。
// 任務可以拖到任何地方，蓋到別的任務時分成上下兩排；重疊的地方列在衝突清單，全部解開才能確認。
// 可調整的任務焦點在上面時左右鍵移動 5 分鐘，Page Up／Page Down 移動 30 分鐘，Shift 加左右鍵改長度，
// Enter 跳到下方那一列。每一塊（包含固定的）點一下（沒拖）也跳到那一列。拖動、點擊與按鍵都由 main.ts 處理。

const nameOf = (label: string) => label.trim() || '未命名的任務';

/** 一個衝突的說明：「英文」和「晚餐」重疊 21:30–21:45（15 分） */
const conflictText = (d: Draft, c: Conflict): string =>
  `「${nameOf(rowName(d, c.a))}」和「${nameOf(rowName(d, c.b))}」重疊 ${fmtTime(c.start)}–${fmtTime(c.end)}（${fmtDur(c.end - c.start)}）`;

/**
 * 衝突清單：每一項是按鈕，按下去把焦點帶到可以拖動的那個任務。
 * 清單本身不播報，拖動途中才不會每移一格就唸一次；放開或按鍵後由 main.ts 在 #conflict-live 播報數量。
 */
function conflictList(d: Draft): TemplateResult {
  const found = draftConflicts(d);
  return html`<div class="conflicts ${found.length ? 'has-conflict' : ''}" role="group" aria-labelledby="conflict-title">
    <h3 class="conflicts-title" id="conflict-title">衝突${found.length ? html`<span class="conflicts-count">${found.length} 個</span>` : ''}</h3>
    ${found.length
      ? html`<p class="hint">全部解開才能確認，按項目可以找到那個任務。</p>
          <ul class="conflict-list" role="list">
            ${found.map(c => {
              const target = !isClock(d.blocks[c.b]) ? c.b : c.a;
              return html`<li><button type="button" class="btn conflict-item" data-act="goto" data-i=${target}>${conflictText(d, c)}</button></li>`;
            })}
          </ul>`
      : html`<p class="hint">沒有衝突，可以確認。</p>`}
    <p class="sr-only" id="conflict-live" role="status"></p>
  </div>`;
}

/**
 * 確認時會合併的清單：同一件事接在一起或重疊，例如被打斷的任務兩段拖到接在一起。
 * 沒有就不顯示。只是提醒，不擋確認，所以不播報也不放按鈕。
 */
function mergeList(d: Draft): TemplateResult | typeof nothing {
  const pairs = draftMerges(d);
  if (!pairs.length) return nothing;
  const when = (b: Block) => `${clockText(b.start)}–${clockText(b.end)}`;
  return html`<div class="merges" role="group" aria-labelledby="merge-title">
    <h3 class="conflicts-title" id="merge-title">會合併<span class="conflicts-count">${pairs.length} 處</span></h3>
    <p class="hint">同一件事，確認時合成一段。</p>
    <ul class="merge-list" role="list">
      ${pairs.map(([a, b]) => html`<li>「${nameOf(d.blocks[a].label)}」${when(d.blocks[a])} 和 ${when(d.blocks[b])}</li>`)}
    </ul>
  </div>`;
}

export function dayStrip(d: Draft): TemplateResult | typeof nothing {
  // 刻度從原定第一個時段的整點開始，拖動中不會變
  const lo = stripStart(d);
  const hi = sleepOn(d.date);
  if (lo >= hi) return nothing;
  const clash = new Set(draftConflicts(d).flatMap(c => [c.a, c.b]));
  // 釘住的那一頭不能動：結束釘住（含固定）的整塊不能拖，點一下一樣跳到下方那一列；
  // 只釘開始的可以拖右邊緣改預估的長度，整塊移動不會動（見 blocks.ts 的 moveBlock）
  const segs: StripSeg[] = d.blocks.map((b, i) => {
    const s = toMin(b.start);
    const e = toMin(b.end);
    return {
      block: { ...b, label: rowName(d, i) }, start: s, end: e, clash: clash.has(i), fixed: isClock(b), row: i,
      pins: { start: b.mode === 'start', end: b.mode === 'end' },
      drag: pinEnd(b) ? undefined : { seg: i, id: `r${i}-time`, max: hi - (e - s) },
    };
  });
  return timeStrip({
    lo, hi, segs, clashText: '有衝突', labelledby: 'strip-title', describedby: 'strip-help',
    head: html`<p class="strip-title" id="strip-title">時間條</p>
      <p class="hint" id="strip-help">拖動改時間，拖右邊緣改長度，點一下改內容。<span class="sr-only">${STRIP_KEYS}按 Enter 修改內容。</span></p>`,
    foot: html`${conflictList(d)}${mergeList(d)}`,
  });
}
