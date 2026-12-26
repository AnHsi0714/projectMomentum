import { html, type TemplateResult } from 'lit-html';
import { DAY_NAMES } from '../config/schedule';
import { activeTypes } from '../lib/kinds';
import { wokeAt } from '../lib/log';
import { blocksFor, blocksOfType, floatsFor, isAdjusted, isCanceled, plannedWake, themeFor } from '../lib/schedule';
import { dkey, fmtMD, isToday, toMin } from '../lib/time';
import type { Block } from '../types';
import { timeRange } from './time-range';
import { ARROW } from './icons';

/** 一類時段的時間。名稱和類型不同時附上名稱（例如類型「深度工作」的「專案」），恢復模式取消的運動會註明 */
function times(dk: string, blocks: Block[], typeName: string): TemplateResult {
  return html`${blocks.map(b => {
    const label = b.label.trim() === typeName ? '' : b.label;
    const note = isCanceled(dk, b) ? (label ? `${label}（取消）` : '取消') : label;
    return html`<span class="fact-line"><span>${timeRange(b.start, b.end)}</span>${note ? html`<span class="fact-note">${note}</span>` : ''}</span>`;
  })}`;
}

/**
 * 「本週」頁的一天：起床與有上色的類型（例如上課、深度工作、運動）的時間，照時間先後排列，以及前往那天的箭頭按鈕。
 * 不上色的類型（通勤、吃飯這類生活的事）不列
 */
export function dayCard(d: Date): TemplateResult {
  const day = d.getDay();
  const dk = dkey(d);
  const today = isToday(d);
  const blocks = blocksFor(dk, day);
  // 起床：按過「起床」就寫實際時間，旁邊附上目標；起床是固定時段的日子，寫原定時間
  const target = plannedWake(day);
  const woke = wokeAt(dk, floatsFor(day));
  const wake = woke ? html`${woke}${target && woke !== target ? html`<span class="fact-note">目標 ${target}</span>` : ''}` : target;
  // 每一行附上排序用的時間：起床用實際或目標時間，其他用那一類最早的開始時間；那天沒有的類別不顯示
  const row = (label: string, type: Block['type']): [string, TemplateResult, number] => {
    const bs = blocksOfType(blocks, type);
    return [label, times(dk, bs, label), bs.length ? Math.min(...bs.map(b => toMin(b.start))) : Infinity];
  };
  const wakeAt = woke ?? target;
  const facts = [
    ['起床', wake ?? '', wakeAt ? toMin(wakeAt) : Infinity] as [string, string | TemplateResult, number],
    ...activeTypes().filter(t => t.color !== 'none' && t.id !== 'wake').map(t => row(t.label, t.id)),
  ]
    .filter(f => f[2] !== Infinity)
    .sort((a, b) => a[2] - b[2]);
  return html`<article class="daycard ${today ? 'is-today' : ''}">
    <header class="daycard-head">
      <h3>週${DAY_NAMES[day]}</h3>
      <span class="daycard-date">${fmtMD(d)}</span>
      ${today ? html`<span class="badge badge-today">今天</span>` : ''}
      ${isAdjusted(dk) ? html`<span class="badge">已調整</span>` : ''}
      ${themeFor(day) ? html`<p class="daycard-theme">${themeFor(day)}</p>` : ''}
    </header>
    <dl class="facts">
      ${facts.map(([k, v]) => html`<div class="fact"><dt>${k}</dt><dd>${v}</dd></div>`)}
    </dl>
    <button type="button" class="btn btn-text btn-go" data-open-day=${dk}>完整時間表<span class="sr-only">（週${DAY_NAMES[day]}）</span>${ARROW}</button>
  </article>`;
}
