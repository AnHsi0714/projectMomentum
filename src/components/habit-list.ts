import { html, nothing, type TemplateResult } from 'lit-html';
import { HABITS } from '../config/habits';
import { habitItems } from '../lib/log';
import { dkey } from '../lib/time';
import { checkMark } from './check';

/**
 * 蓋章動畫：今天的習慣從沒完成變成完成時，打勾像蓋章一樣蓋上去。
 * 只有在畫面上看著它變完成才蓋，打開頁面時本來就完成的不蓋。
 * lastDone 記每一天上一次畫面上完成了哪些習慣；stampedAt 記剛變成完成的時間，
 * 之後一小段時間內的重畫都保留同一個 class，動畫才不會被中途拿掉或重播。
 */
const lastDone = new Map<string, Set<string>>();
const stampedAt = new Map<string, number>();
const STAMP_MS = 1500;

function isStamping(dk: string, habitId: string, doneIds: Set<string>, now: Date): boolean {
  const key = `${dk}:${habitId}`;
  const prev = lastDone.get(dk);
  if (dk === dkey(now) && prev && !prev.has(habitId) && doneIds.has(habitId)) stampedAt.set(key, Date.now());
  const at = stampedAt.get(key);
  return at !== undefined && Date.now() - at < STAMP_MS;
}

/**
 * 今日達標：只看當天的實際情形，不看計畫。每個習慣列出今天已經開始或能判斷的項目
 * （按過開始的任務、時間到了的固定時段、有目標時間的浮動事項，見 log.ts 的 habitItems），
 * 例如「英文學習」「深度工作 ×2」，一個任務做了兩個內容（暫停後選下一個內容）也是 ×2。全部完成打勾；沒完成的寫原因（例如起床晚了）、「進行中」或完成幾個。
 * 不能手動勾選，本週累積在「本週」頁。
 */
export function habitList(dk: string, now: Date): TemplateResult {
  const byHabit = habitItems(dk, now);
  const items = HABITS.flatMap(h => {
    const list = byHabit.get(h.id);
    if (!list?.length) return [];
    const n = list.reduce((sum, i) => sum + i.parts, 0);
    const done = list.filter(i => i.done).reduce((sum, i) => sum + i.parts, 0);
    const note = list.find(i => !i.done && i.note)?.note;
    const status: TemplateResult | string =
      done === n ? checkMark() : note ?? (n === 1 ? '進行中' : html`<span class="sr-only">完成 </span>${done}/${n}`);
    return [{ id: h.id, name: `${h.name}${n > 1 ? ` ×${n}` : ''}`, status, done: done === n }];
  });
  const doneIds = new Set(items.filter(it => it.done).map(it => it.id));
  const stamps = new Set(items.filter(it => isStamping(dk, it.id, doneIds, now)).map(it => it.id));
  lastDone.set(dk, doneIds);
  if (!items.length) return html`<p class="hint">今天還沒開始任何任務。按「現在」區塊的開始後，這裡會列出完成了哪些。</p>`;
  return html`<ul class="habits goals" role="list">${items.map(
    it => html`<li class="habit"><span class="goal-name">${it.name}</span>${it.status
        ? html`<span class="habit-count ${it.done ? 'is-done' : ''} ${stamps.has(it.id) ? 'is-stamped' : ''}">${it.status}</span>`
        : nothing}</li>`,
  )}</ul>`;
}
