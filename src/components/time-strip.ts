import { html, type TemplateResult } from 'lit-html';
import { ifDefined } from 'lit-html/directives/if-defined.js';
import { blanks, lanes, STEP_MIN } from '../lib/blocks';
import { markClass } from '../lib/kinds';
import { clockText } from './time-range';
import { PIN } from './icons';
import { fmtDur, fmtTime, pad } from '../lib/time';
import type { Block } from '../types';

// 橫向時間條：一天從左排到右，每個任務是一塊，任務之間沒排東西的地方是空白，一律寫成休息。
// 調整時間表（day-strip.ts）與設定頁的每週範本（views/settings.ts）共用這一份，各自準備好每一塊再交給這裡畫。
// 重疊的任務分成上下兩排，都看得到也抓得到。可拖的塊是 role="slider"，值是開始時間；
// 拖動由 strip-drag.ts 處理，按鍵與點擊由各頁處理（今天在 main.ts，設定在 settings-page.ts）。

/**
 * 每 5 分鐘至少佔多寬（rem）。時間條平常撐滿整個版面寬度；畫面窄到放不下時才用這個寬度，
 * 時間條本身左右捲動，頁面不會。30 分鐘的任務剛好放得下兩個字，桌機的版面寬度不用捲動
 */
const REM_PER_STEP = 0.38;

/** 短於這個長度的塊太窄，不寫名稱；滑鼠移上去、鍵盤選到或拖動時，下方會浮出完整名稱與時間 */
const LABEL_MIN = 30;

/** 短於這個長度的塊左右幾乎不留白，字才寫得下 */
const WRAP_MIN = 60;

/** 時間條上的一塊 */
export interface StripSeg {
  /** 名稱、類型與時間，排上下兩排與算空白用 */
  block: Block;
  /** 開始與結束（分鐘）。範本的結束可能是 24:00，所以不從 block 換算 */
  start: number;
  end: number;
  /** 和別的任務重疊：紅框，閱讀器多唸一句 */
  clash: boolean;
  /** 固定時段：虛線框加上「固定」 */
  fixed: boolean;
  /** 只釘住一頭的時段：在釘住的那一頭畫釘子，閱讀器多唸一句 */
  pins?: { start: boolean; end: boolean };
  /** 能拖的塊：拖動用的位置編號、元件 id、開始時間最晚到哪裡。沒有的話只給看，閱讀器跳過 */
  drag?: { seg: number; id: string; max: number };
  /** 點一下跳到的那一列（data-row），由各頁的點擊處理接手 */
  row?: number;
}

export interface StripOptions {
  /** 左端與右端（分鐘） */
  lo: number;
  hi: number;
  segs: StripSeg[];
  /** 重疊時 aria-valuetext 加的說明，例如「有衝突」 */
  clashText: string;
  /** 外框的 id、多加的 class 與無障礙名稱（aria-labelledby 或 aria-label 擇一）、說明 */
  id?: string;
  className?: string;
  labelledby?: string;
  label?: string;
  describedby?: string;
  /** 時間條上方與下方另外放的內容，例如標題、衝突清單 */
  head?: TemplateResult;
  foot?: TemplateResult;
  /** 就寢時間（分鐘），最後一個任務之後的空白畫到這裡。沒給就是右端 */
  sleep?: number;
  /** 類型的螢光筆 class，沒給就照存好的設定（設定頁傳草稿裡的顏色） */
  markOf?: (type: string) => string;
}

const nameOf = (label: string) => label.trim() || '未命名的任務';

/**
 * 時間條上寫的名稱，換行最多兩行，例如 30 分鐘的「輕量活動」寫成「輕量」「活動」兩行。
 * 兩行寫不下的截掉，完整名稱看浮出的說明
 */
const stripLabel = (text: string, minutes: number): TemplateResult =>
  html`<span class="seg-label ${minutes < WRAP_MIN ? 'is-short' : ''}">${text}</span>`;

function segment(
  seg: StripSeg, lane: number, lo: number, hi: number, at: (m: number) => string, clashText: string, markOf: (type: string) => string,
): TemplateResult {
  const { block: b, start: s, end: e, drag } = seg;
  const name = nameOf(b.label);
  const time = `${clockText(fmtTime(s))}–${clockText(fmtTime(e))}`;
  // 任務左右各內縮 1px，相鄰的兩塊之間留一條縫，看得出是兩個任務
  const pos = `left: calc(${at(s)} + 1px); width: calc(${at(e)} - ${at(s)} - 2px); --lane: ${lane}`;
  const cls = ['seg', markOf(b.type), seg.fixed && 'is-fixed', !drag && 'is-locked', seg.clash && 'is-clash']
    .filter(Boolean)
    .join(' ');
  // 浮出的完整名稱與時間蓋在下方；後半天的任務靠右對齊，才不會超出時間條
  const inner = html`${e - s >= LABEL_MIN ? stripLabel(name, e - s) : ''}<span class="seg-pop ${s - lo > (hi - lo) / 2 ? 'is-end' : ''}"
      aria-hidden="true">${name}<span class="seg-pop-time">${time}・${fmtDur(e - s)}</span></span>${seg.fixed
      ? html`<span class="seg-lock" aria-hidden="true">固定</span>`
      : ''}${seg.pins?.start ? html`<span class="seg-pin is-start" aria-hidden="true">${PIN}</span>` : ''}${seg.pins?.end
      ? html`<span class="seg-pin is-end" aria-hidden="true">${PIN}</span>`
      : ''}`;
  if (!drag) {
    // 不能拖的塊只給看，閱讀器從下面的清單就知道它的時間
    return html`<span class=${cls} style=${pos} data-row=${ifDefined(seg.row)} aria-hidden="true">${inner}</span>`;
  }
  const pinText = seg.pins?.start ? '，釘住開始' : seg.pins?.end ? '，釘住結束' : '';
  const text = `${clockText(fmtTime(s))} 到 ${clockText(fmtTime(e))}，${fmtDur(e - s)}${seg.fixed ? '，固定' : ''}${pinText}${seg.clash ? `，${clashText}` : ''}`;
  return html`<span class=${cls} style=${pos} data-seg=${drag.seg} data-row=${ifDefined(seg.row)} id=${drag.id} role="slider" tabindex="0"
    aria-label=${name} aria-valuemin=${lo} aria-valuemax=${drag.max} aria-valuenow=${s} aria-valuetext=${text}
    >${inner}<span class="seg-grip" data-grip=${drag.seg} aria-hidden="true"></span></span>`;
}

export function timeStrip(o: StripOptions): TemplateResult {
  const { lo, hi, segs } = o;
  const at = (m: number) => `${((m - lo) / (hi - lo)) * 100}%`;
  const span = (s: number, e: number) => `left: ${at(s)}; width: calc(${at(e)} - ${at(s)})`;
  const hours = Array.from({ length: Math.floor(hi / 60) - Math.ceil(lo / 60) + 1 }, (_, k) => Math.ceil(lo / 60) + k);
  const blocks = segs.map(x => x.block);
  const { lane, count } = lanes(blocks);
  return html`<div class="day-strip ${o.className ?? ''}" id=${ifDefined(o.id)} role="group" aria-labelledby=${ifDefined(o.labelledby)}
    aria-label=${ifDefined(o.label)} aria-describedby=${ifDefined(o.describedby)}>
    ${o.head ?? ''}
    <div class="strip-scroll">
      <div class="strip-track" data-lo=${lo} data-hi=${hi} style="--lanes: ${count}; width: max(100%, ${((hi - lo) / STEP_MIN) * REM_PER_STEP}rem)">
        ${blanks(blocks, o.sleep ?? hi)
          .filter(([, e]) => e > lo)
          .map(([s0, e]) => {
            const s = Math.max(s0, lo);
            return html`<span class="blank" style=${span(s, e)} aria-hidden="true">${e - s >= LABEL_MIN ? stripLabel('休息', e - s) : ''}</span>`;
          })}
        ${segs.map((seg, k) => segment(seg, lane[k], lo, hi, at, o.clashText, o.markOf ?? markClass))}
        <div class="strip-hours" aria-hidden="true">
          ${hours.map(h => html`<span class="strip-hour" style="left: ${at(h * 60)}">${pad(h % 24)}:00</span>`)}
          ${hours.filter(h => h * 60 + 30 < hi).map(h => html`<span class="strip-half" style="left: ${at(h * 60 + 30)}"></span>`)}
        </div>
      </div>
    </div>
    ${o.foot ?? ''}
  </div>`;
}

/** 時間條上 1 分鐘佔幾個像素，拖動時換算用 */
export function pxPerMinute(track: HTMLElement): number {
  const lo = Number(track.dataset.lo);
  const hi = Number(track.dataset.hi);
  return track.getBoundingClientRect().width / (hi - lo);
}
