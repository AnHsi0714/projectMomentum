import { html, type TemplateResult } from 'lit-html';
import { DAY_NAMES } from '../config/schedule';
import { isClock } from '../lib/blocks';
import { activeTypes } from '../lib/kinds';
import { statusOf, TARGET_GRACE, wokeAt } from '../lib/log';
import { blocksFor, blocksOfType, floatsFor, isCanceled, plannedWake, themeFor, wakeFor } from '../lib/schedule';
import { currentTime, dkey, elapsedMinutes, fmtMD, isToday, toMin } from '../lib/time';
import type { Block } from '../types';
import { checkMark, crossMark } from './check';
import { timeRange } from './time-range';
import { ARROW } from './icons';

/** 回顧用的記號：完成打勾、沒機會補的打叉，還不能判斷的（還沒到、進行中、中斷了但今天還能繼續）不標 */
type Verdict = 'done' | 'miss' | null;

const verdictMark = (v: Verdict): TemplateResult | string =>
  v ? html`<span class="fact-mark ${v === 'done' ? 'is-done' : 'is-miss'}">${v === 'done' ? checkMark() : crossMark()}</span>` : '';

/**
 * 一個時段做完了沒，規則和今日達標一樣（log.ts 的 habitItems）：
 * 固定時段到了結束時間算完成；其他的照 statusOf，完成打勾，沒做（過了結束時間沒開始）或過了就寢沒做滿打叉。
 * 恢復模式取消的已經寫「取消」，不標
 */
function blockVerdict(dk: string, b: Block, now: Date): Verdict {
  if (isCanceled(dk, b)) return null;
  if (isClock(b)) return elapsedMinutes(dk, now) >= toMin(b.end) ? 'done' : null;
  const st = statusOf(dk, b, now);
  if (st === 'done') return 'done';
  return st === 'missed' || st === 'unfinished' ? 'miss' : null;
}

/** 起床：浮動的比目標晚 TARGET_GRACE 分鐘以內起床算完成，過了這個時間還沒起床打叉；固定的到了時間就算完成 */
function wakeVerdict(dk: string, day: number, woke: string | undefined, now: Date): Verdict {
  const target = plannedWake(day);
  if (!target) return null;
  const elapsed = elapsedMinutes(dk, now);
  if (wakeFor(day)?.mode !== 'float') return elapsed >= toMin(target) ? 'done' : null;
  const limit = toMin(target) + TARGET_GRACE;
  if (woke) return toMin(woke) <= limit ? 'done' : 'miss';
  return elapsed > limit ? 'miss' : null;
}

/** 一類時段的時間。名稱和類型不同時附上名稱（例如類型「深度工作」的「專案」），恢復模式取消的運動會註明 */
function times(dk: string, blocks: Block[], typeName: string, now: Date): TemplateResult {
  return html`${blocks.map(b => {
    const label = b.label.trim() === typeName ? '' : b.label;
    const note = isCanceled(dk, b) ? (label ? `${label}（取消）` : '取消') : label;
    return html`<span class="fact-line"><span>${timeRange(b.start, b.end)}${verdictMark(blockVerdict(dk, b, now))}</span>${note ? html`<span class="fact-note">${note}</span>` : ''}</span>`;
  })}`;
}

/**
 * 「本週」頁的一天：起床與勾了「列在本週卡片」的類型（類型的 week，例如上課、深度工作、運動）的時間，
 * 照時間先後排列，以及前往那天的箭頭按鈕。起床另外列，內建的起床類型 week 一律是 false。
 * 每個時間後面標完成（✓）或沒做完（✗），回顧時一眼看出哪幾天、哪些時段沒照計畫
 */
export function dayCard(d: Date): TemplateResult {
  const day = d.getDay();
  const dk = dkey(d);
  const today = isToday(d);
  const now = currentTime();
  const blocks = blocksFor(dk, day);
  // 起床：按過「起床」就寫實際時間，旁邊附上目標；起床是固定時段的日子，寫原定時間
  const target = plannedWake(day);
  const woke = wokeAt(dk, floatsFor(day));
  const mark = verdictMark(wakeVerdict(dk, day, woke, now));
  const wake = woke
    ? html`<span>${woke}${mark}</span>${target && woke !== target ? html`<span class="fact-note">目標 ${target}</span>` : ''}`
    : target && html`<span>${target}${mark}</span>`;
  // 每一行附上排序用的時間：起床用實際或目標時間，其他用那一類最早的開始時間；那天沒有的類別不顯示
  const row = (label: string, type: Block['type']): [string, TemplateResult, number] => {
    const bs = blocksOfType(blocks, type);
    return [label, times(dk, bs, label, now), bs.length ? Math.min(...bs.map(b => toMin(b.start))) : Infinity];
  };
  const wakeAt = woke ?? target;
  const facts = [
    ['起床', wake || '', wakeAt ? toMin(wakeAt) : Infinity] as [string, string | TemplateResult, number],
    ...activeTypes().filter(t => t.week).map(t => row(t.label, t.id)),
  ]
    .filter(f => f[2] !== Infinity)
    .sort((a, b) => a[2] - b[2]);
  return html`<article class="daycard ${today ? 'is-today' : ''}">
    <header class="daycard-head">
      <h3>週${DAY_NAMES[day]}</h3>
      <span class="daycard-date">${fmtMD(d)}</span>
      ${today ? html`<span class="badge badge-today">今天</span>` : ''}
      ${themeFor(day) ? html`<p class="daycard-theme">${themeFor(day)}</p>` : ''}
    </header>
    <dl class="facts">
      ${facts.map(([k, v]) => html`<div class="fact"><dt>${k}</dt><dd>${v}</dd></div>`)}
    </dl>
    <button type="button" class="btn btn-text btn-go" data-open-day=${dk}>完整時間表<span class="sr-only">（週${DAY_NAMES[day]}）</span>${ARROW}</button>
  </article>`;
}
