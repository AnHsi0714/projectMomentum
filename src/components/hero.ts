import { html, nothing, type TemplateResult } from 'lit-html';
import { isClock, sleepOn, sleepTimeOn } from '../lib/blocks';
import { markClass } from '../lib/kinds';
import {
  currentContent, cutTasks, entriesOf, entryName, fixedAt, floatsLeft, lateFloats, logFor, nextContent, nextTask, plannedEnd, previousTask, remainingOf, running,
} from '../lib/log';
import { state } from '../state';
import { fmtDur, fmtTime, nowMin, toMin } from '../lib/time';
import type { Block, Entry, Float } from '../types';
import { PAUSE, PLAY, STOP, UNDO } from './icons';
import { clock, clockText, timeRange } from './time-range';

// 「現在」區塊：依實際紀錄顯示現在在做什麼。
//   有任務或浮動事項在進行：名稱、已進行多久、進度尺、結束按鈕；超過預定長度太多時問還在不在做。
// 按鈕只用兩個動詞：「開始」是新的（新的任務或下一個內容），「繼續」是同一個內容。
// 畫面上用圖示代替動詞（播放、暫停、停止，見 icons.ts），按鈕只寫名稱與小字；動詞照樣寫進按鈕名稱給閱讀器。
// 資訊在上，按鈕分組排在下面（見 hero 的 hero-controls）：寬螢幕左右並排，窄螢幕上下排。
//   任務多一個暫停。「繼續」別的任務（前一個任務與被打斷、暫停的任務）另外排成「切回其他任務」一組：這個先暫停，切回去做那一個，之後再按繼續回來。
//   固定時段（上課、通勤）照時鐘：名稱、還剩多久、進度尺，不用按。
//   都沒有：休息，下面是下一個任務的開始按鈕、被打斷的任務與剛結束的任務的繼續按鈕。
//     每個繼續旁邊有「開始『X II』」（下一個內容）：做完單元一休息，回來做單元二時按這個，本週的次數多算一次。
//     同名算同一個內容，所以下一個內容的名稱加上羅馬數字（見 log.ts 的 contentLabel）。
// 浮動事項（吃飯、洗澡、假日起床）的開始按鈕列在下面，按下去會暫停正在做的任務。
// 最下面是「忘了按開始？」，補記任務或浮動事項的開始時間，平常收起來。
// 按鈕用 data-run 標示動作、data-ref 標示對象，由 main.ts 處理。

const progress = (m: number, s: number, e: number) => Math.min(100, Math.max(0, Math.round(((m - s) / (e - s)) * 100)));

/** 刻度間隔（分鐘）：1 小時內每 5 分，2 小時內每 10 分，4 小時內每 30 分，更長每 1 小時 */
const tickStep = (len: number) => (len <= 60 ? 5 : len <= 120 ? 10 : len <= 240 ? 30 : 60);

/**
 * 進度尺的刻度，對齊時鐘上的整點，不是從時段開始算。
 * 整點最長最粗，半點次之，其餘最短。頭尾剛好落在刻度上時也畫，看得出這段從幾點到幾點。
 */
function ticks(s: number, e: number): TemplateResult[] {
  const step = tickStep(e - s);
  const out: TemplateResult[] = [];
  for (let t = Math.ceil(s / step) * step; t <= e; t += step) {
    const level = t % 60 === 0 ? 'tick-hour' : t % 30 === 0 ? 'tick-half' : '';
    out.push(html`<span class="tick ${level}" style="left:${(((t - s) / (e - s)) * 100).toFixed(2)}%"></span>`);
  }
  return out;
}

const meter = (m: number, s: number, e: number) =>
  html`<div class="hero-meter" aria-hidden="true"><i style="width:${progress(m, s, e)}%"></i>${ticks(s, e)}</div>`;

/** 超過預定長度的一半還沒按結束，就問還在不在做 */
const OVER_RATIO = 1.5;

/**
 * 按鈕的內容：圖示、名稱與小字。verb 是給閱讀器的動詞（開始、繼續），畫面上由圖示代替。
 * 小字排在名稱下面一行，按鈕不會被拉得很長
 */
const act = (glyph: TemplateResult, name: string | TemplateResult, note?: string, verb = '') =>
  html`${glyph}<span class="btn-lines"><span>${verb ? html`<span class="sr-only">${verb}</span>` : nothing}${name}</span>${note
    ? html`<span class="hero-btn-note">${note}</span>`
    : nothing}</span>`;

/** 一組按鈕：上面一行小標當作這組的名稱，同一組的按鈕一樣高。key 用來組 id，也是導覽定位用的 class（例如 hero-floats） */
const group = (key: string, label: string | TemplateResult, buttons: unknown) =>
  html`<div class="hero-group hero-${key}" role="group" aria-labelledby="hero-${key}-label">
    <span class="hero-group-label" id="hero-${key}-label">${label}</span>
    ${buttons}
  </div>`;

/** 一個狀態畫出來的東西：上面的資訊，與下面的按鈕組 */
interface Part {
  info: TemplateResult;
  groups: TemplateResult[];
}

/** 「接著」：下一個任務或就寢 */
const nextLine = (dk: string, nxt: Block | undefined) =>
  html`<p class="hero-next">${nxt ? html`接著 <b>${clock(nxt.start)}</b> ${nxt.label}` : html`接著 <b>${clock(sleepTimeOn(dk))}</b> 就寢`}</p>`;

/** 正在進行的任務或浮動事項：名稱、開始時間、已進行、進度尺；按鈕是結束、暫停，與切回其他任務 */
function runningBody(m: number, dk: string, r: Entry, planEnd: number, nxt: Block | undefined, backs: Block[]): Part {
  const name = entryName(dk, r);
  const s = toMin(r.start);
  const planned = planEnd - s;
  const over = m - planEnd;
  const ask = !r.long && m - s > planned * OVER_RATIO;
  const main = ask
    ? group('ask', `已經超過預定時間 ${fmtDur(over)}，還在做「${name}」嗎？`, html`
        <button type="button" class="btn" data-run="keep">還在做</button>
        <button type="button" class="btn" data-run="planned" data-at=${planEnd}>在預定時間 ${fmtTime(planEnd)} 結束</button>
        <button type="button" class="btn" data-run="end">結束於現在</button>`)
    : group('main', '這一段', html`
        <button type="button" class="btn btn-primary" data-run="end">${STOP}結束<span class="sr-only">「${name}」</span></button>
        ${r.float
          ? nothing
          : html`<button type="button" class="btn icon-btn" data-run="pause" aria-label="暫停「${name}」" title="暫停">${PAUSE}</button>`}`);
  // 切回其他任務：這一段先暫停，切回去做那一個
  const back = !ask && backs.length
    ? group('switch', html`切回其他任務<span class="hero-group-note">，這一段先暫停</span>`,
        backs.map(b => html`<button type="button" class="btn" data-run="switch" data-ref=${b.id}>${act(PLAY, currentContent(dk, b), undefined, '繼續')}</button>`))
    : undefined;
  const info = html`<p class="hero-eyebrow">${r.float ? '進行中・浮動' : '進行中'}</p>
    <h2 class="hero-title ${markClass(r.type)}"><span class="mark-text">${name}</span></h2>
    <p class="hero-time">${clock(r.start)} 開始</p>
    <p class="hero-count"><span class="hero-count-label">已進行</span> <span class="hero-count-value">${fmtDur(m - s)}</span></p>
    ${meter(m, s, planEnd)}
    <div class="hero-foot">
      <p class="hero-meta"><span>${over > 0 ? `超過預定 ${fmtDur(over)}` : `預定 ${fmtDur(planned)}，還剩 ${fmtDur(-over)}`}</span></p>
      ${r.float ? nothing : nextLine(dk, nxt)}
    </div>`;
  return { info, groups: back ? [main, back] : [main] };
}

/** 固定時段（上課、通勤）照時鐘：名稱、時間、還剩多久、進度尺。恢復模式取消的不會走到這裡（見 fixedAt） */
function fixedBody(m: number, dk: string, cur: Block, nxt: Block | undefined): Part {
  const s = toMin(cur.start);
  const e = toMin(cur.end);
  const info = html`<p class="hero-eyebrow">現在・固定</p>
    <h2 class="hero-title ${markClass(cur.type)}"><span class="mark-text">${cur.label}</span></h2>
    <p class="hero-time">${timeRange(cur.start, cur.end)}</p>
    <p class="hero-count"><span class="hero-count-label">還剩</span> <span class="hero-count-value">${fmtDur(e - m)}</span></p>
    ${meter(m, s, e)}
    <div class="hero-foot">
      <p class="hero-meta"><span>已進行 ${fmtDur(m - s)}</span><span aria-hidden="true">・每格 ${fmtDur(tickStep(e - s))}</span></p>
      ${nextLine(dk, nxt)}
    </div>`;
  return { info, groups: [] };
}

/**
 * 剛按了結束的任務：今天最後一段任務紀錄（不算浮動事項）已經結束、不是被打斷的，而且還在時間表上。
 * 按錯結束或想再做一下時，可以從現在繼續。
 */
function lastEnded(dk: string, blocks: Block[]): Block | undefined {
  const last = logFor(dk).filter(e => !e.float).at(-1);
  if (!last?.end || last.cut) return undefined;
  return blocks.find(b => b.id === last.ref);
}

/**
 * 忘了按開始時補記：選任務或浮動事項、填開始時間。不常用，平常收起來，點「忘了按開始？」才展開。
 * 用原生 details：展開的狀態不綁在範本上，每分鐘重畫不會被收回去。
 *   任務從那時開始記，現在還在進行。
 *   浮動事項做滿預定長度就結束，碰到後面的紀錄就停在那裡；起床要早於今天第一筆紀錄。
 * 選項的值前面加上 t:（任務）或 f:（浮動事項），由 main.ts 分辨。
 * 欄位沒有綁定值，重畫不會清掉填到一半的內容；按下補記後由 main.ts 讀取。
 */
function lateForm(tasks: Block[], floats: Float[]): TemplateResult | typeof nothing {
  const items = [...tasks.map(b => ({ value: `t:${b.id}`, label: b.label })), ...floats.map(f => ({ value: `f:${f.id}`, label: f.label }))];
  if (!items.length) return nothing;
  const one = items.length === 1 ? items[0] : undefined;
  const options = (list: typeof items) => list.map(i => html`<option value=${i.value}>${i.label}</option>`);
  const select = tasks.length && floats.length
    ? html`<optgroup label="任務">${options(items.slice(0, tasks.length))}</optgroup>
        <optgroup label="浮動事項">${options(items.slice(tasks.length))}</optgroup>`
    : options(items);
  return html`<details class="hero-late">
    <summary class="hero-late-label">忘了按開始？</summary>
    <div class="hero-late-body">
    ${one
      ? html`<input type="hidden" id="late-task" value=${one.value}>`
      : html`<label class="field-label" for="late-task">時段<select id="late-task">${select}</select></label>`}
    <label class="field-label" for="late-start">${one ? html`「${one.label}」從幾點開始` : '從幾點開始'}（24 小時制）<input type="text" id="late-start" inputmode="numeric" autocomplete="off" placeholder="例如 1654" size="6"></label>
    <button type="button" class="btn" data-run="late">補記開始</button>
    </div>
  </details>`;
}

/**
 * 沒有在做任何事：休息。下面是被打斷或暫停的任務的繼續按鈕（每一個都列，最近停的在前）、下一個任務的開始按鈕，
 * 以及剛結束的任務的繼續按鈕（從現在記新的一段，中間的休息不算）。過了就寢時間這些都不列。
 */
function restBody(
  m: number, dk: string, blocks: Block[], next: Block | undefined, cut: Block[], again: Block | undefined, started: boolean,
): Part {
  const first = blocks[0];
  const beforeDay = !started && first && m < toMin(first.start);
  const late = next ? m - toMin(next.start) : 0;
  const when = next ? (late > 0 ? `預定 ${clockText(next.start)}，晚了 ${fmtDur(late)}` : late < 0 ? `預定 ${clockText(next.start)}，還有 ${fmtDur(-late)}` : `預定 ${clockText(next.start)}`) : '';
  const nextPart = (run: string, b: Block) =>
    html`<button type="button" class="btn" data-run=${run} data-ref=${b.id} data-part="1">${act(PLAY, nextContent(dk, b), '下一個內容，多算一次', '開始')}</button>`;
  const buttons = [
    ...cut.flatMap(
      (c, k) => [
        html`<button type="button" class="btn ${k === 0 ? 'btn-primary' : ''}" data-run="start" data-ref=${c.id}>${act(PLAY, currentContent(dk, c), `還剩 ${fmtDur(remainingOf(dk, c))}`, '繼續')}</button>`,
        nextPart('start', c),
      ],
    ),
    next
      ? html`<button type="button" class="btn ${cut.length ? '' : 'btn-primary'}" data-run="start" data-ref=${next.id}>${act(PLAY, next.label, undefined, '開始')}</button>`
      : nothing,
    again
      ? [
        html`<button type="button" class="btn ${cut.length || next ? '' : 'btn-primary'}" data-run="again" data-ref=${again.id}>${act(PLAY, currentContent(dk, again), remainingOf(dk, again) ? `還剩 ${fmtDur(remainingOf(dk, again))}` : '已做滿', '繼續')}</button>`,
        nextPart('again', again),
      ]
      : nothing,
  ];
  // 過了就寢時間：不再列任何開始、繼續的按鈕，就寢後開始的紀錄也會被自動結束
  if (m >= sleepOn(dk)) {
    return {
      info: html`<p class="hero-eyebrow">現在</p>
        <h2 class="hero-title">就寢</h2>
        <div class="hero-foot">
          <p class="hero-next">已經過了就寢時間 ${clockText(sleepTimeOn(dk))}，今天到這裡。沒做完的不延後睡眠來補。</p>
        </div>`,
      groups: [],
    };
  }
  const info = html`<p class="hero-eyebrow">現在</p>
    <h2 class="hero-title">${beforeDay ? '起床前' : '休息'}</h2>
    <div class="hero-foot">
      <p class="hero-next">${next ? html`下一個：<b>${next.label}</b>，${when}` : html`今天的任務都結束了，${clockText(sleepTimeOn(dk))} 就寢。不延後睡眠來補進度。`}</p>
    </div>`;
  return { info, groups: next || cut.length || again ? [group('next', '接下來', buttons)] : [] };
}

/** 浮動事項的開始按鈕：吃飯、洗澡、假日起床。按下去會暫停正在做的任務 */
function floatTools(dk: string, items: Float[]): TemplateResult | undefined {
  if (!items.length) return undefined;
  return group('floats', '浮動事項', items.map(f => html`<button type="button" class="btn" data-run="float" data-ref=${f.id}>${act(PLAY, f.label, floatNote(dk, f), '開始')}</button>`));
}

/** 浮動事項按鈕的小字：大概的長度；一天可以做好幾次的，做過了再寫今天做過幾次 */
function floatNote(dk: string, f: Float): string {
  const times = f.repeat ? entriesOf(dk, f.id).length : 0;
  return `約 ${fmtDur(f.minutes)}${times ? `，今天做過 ${times} 次` : ''}`;
}

/**
 * 「現在」區塊。只在看今天時顯示。adjusting 為 true 表示正在調整時間表，這時不顯示浮動事項，開始與結束按鈕由樣式藏起來。
 * 訊息區一直都在，閱讀器才播報得到按下按鈕後的結果。
 */
export function hero(now: Date, dk: string, blocks: Block[], floats: Float[], adjusting = false): TemplateResult {
  const m = nowMin(now);
  const r = running(dk);
  const next = nextTask(dk, blocks, now);
  // 恢復模式取消的固定時段不算，那段時間和休息一樣可以開始任務
  const fixed = fixedAt(dk, blocks, m);
  const upcoming = blocks.find(b => toMin(b.start) > m && !isClock(b)) ?? next;
  let body: Part;
  /** 休息時可以補記的任務：列出開始、繼續按鈕的那些 */
  let lateTasks: Block[] = [];
  if (r) {
    // 可以回到的任務：前一個任務，加上被打斷或暫停、還沒做完的（中間隔了好幾件事也回得去），不含正在做的
    const prev = previousTask(dk, blocks);
    const backs = [...(prev ? [prev] : []), ...cutTasks(dk, blocks, now)].filter(
      (b, k, all) => b.id !== r.ref && all.findIndex(x => x.id === b.id) === k,
    );
    body = runningBody(m, dk, r, plannedEnd(dk, r, blocks, floats), next, r.float ? [] : backs);
  }
  else if (fixed) body = fixedBody(m, dk, fixed, upcoming);
  else {
    const cut = cutTasks(dk, blocks, now);
    const again = lastEnded(dk, blocks);
    body = restBody(m, dk, blocks, next, cut, again, logFor(dk).length > 0);
    lateTasks = [...cut, ...(next ? [next] : []), ...(again ? [again] : [])].filter((b, k, all) => all.findIndex(x => x.id === b.id) === k);
  }
  // 過了就寢時間也不列浮動事項
  const tools = adjusting || (r && r.float) || m >= sleepOn(dk) ? undefined : floatTools(dk, floatsLeft(dk, floats));
  // 按鈕組：這一段（或接下來）、切回其他任務、浮動事項。寬螢幕左右並排，調整時間表時整組藏起來
  const groups = adjusting ? [] : [...body.groups, ...(tools ? [tools] : [])];
  // 忘了按開始：休息時列任務與浮動事項；正在做事時只列浮動事項（例如已經開始做事才想到要補起床）
  const late = adjusting || m >= sleepOn(dk) ? nothing : lateForm(lateTasks, lateFloats(dk, floats));
  // 剛才的操作可以復原，直到下一個操作、換頁或換日期（見 state.undo）
  const undo = state.undo?.dk === dk && !adjusting
    ? html`<p class="hero-undo"><button type="button" class="btn" data-run="undo">${act(UNDO, '復原', `剛才：${state.undo.what}`)}</button></p>`
    : nothing;
  return html`<section class="hero ${adjusting ? 'is-adjusting' : ''}" id="now-card">${body.info}${groups.length
    ? html`<div class="hero-controls">${groups}</div>`
    : nothing}${late}
    <p class="form-msg" id="hero-msg" role="status"></p>${undo}</section>`;
}
