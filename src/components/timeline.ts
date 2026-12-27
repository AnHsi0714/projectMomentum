import { html, nothing, type TemplateResult } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import { MARK_COLORS } from '../config/kinds';
import { isClock, pinEnd, pinStart, sleepOn } from '../lib/blocks';
import { draftConflicts, isRunningRow, rowContent, type Draft } from '../lib/draft';
import { activeTypes, habitOf, markClass, typeLabel } from '../lib/kinds';
import { settings } from '../lib/store';
import { contentLabel, contentOf, isAutoWake, logFor, plannedEnd, roman, statusOf, type Status } from '../lib/log';
import { floatsFor, isCanceled } from '../lib/schedule';
import { elapsedMinutes, todayKey, fmtDur, fmtTime, isDone, parseKey, toMin } from '../lib/time';
import type { Block, BlockType, Entry } from '../types';
import { checkMark } from './check';
import { CHECKBOX, PARK, PIN, TRASH } from './icons';
import { clock, timeRange } from './time-range';

// 時間表：平常是唯讀的清單，左邊實際的時間、右邊計畫的時間；調整中（有草稿）每一列換成可編輯的欄位。

/**
 * 時間表上的螢光筆底色說明：照色板的順序（自訂色接在後面），同一個顏色的類型寫在一起，例如「深度工作、規劃與回顧」。
 * 不上色的類型用一句話帶過；全部都有上色就不寫
 */
export function legend(): TemplateResult {
  const types = activeTypes();
  const ids = [...MARK_COLORS.filter(c => c.id !== 'none').map(c => c.id as string), ...settings.colors.map(c => c.id)];
  const groups = ids.flatMap(id => {
    const names = types.filter(t => t.color === id).map(t => t.label);
    return names.length ? [{ cls: `hl-${id}`, text: names.join('、') }] : [];
  });
  const plain = types.some(t => t.color === 'none');
  return html`<ul class="legend" role="list" aria-label="底色說明">${groups.map(
    g => html`<li><span class="mark ${g.cls}">${g.text}</span></li>`,
  )}${plain ? html`<li>${groups.length ? '其餘不上色' : '目前都不上色'}</li>` : ''}</ul>`;
}

/**
 * 調整時一列可編輯的任務：時間與名稱，再來是類型、有做、固定、移到暫待區與刪除。
 * 時間與先後都在上方的時間條（day-strip.ts）拖動來改，這裡只顯示目前的時間範圍與長度，邊拖邊更新。
 * 做過的列就是實際紀錄，時間是實際的時間；沒做的是計畫。「有做」是切換按鈕（aria-pressed），
 * 在現在之前開始的任務才能切換；浮動事項一定是做過的，不能切換，改用刪除。
 * 開始、結束各有一個釘子（切換按鈕）：兩個都釘是固定時段，照時鐘走，不能拖動；只釘開始的時間到自動開始，只釘結束的時間到自動結束。
 * 做過的不能釘，也不能移到暫待區；有釘子的也不能移到暫待區。
 * 標記：做過而且結束在現在之後的是「進行中」，浮動事項標「浮動」；計畫過了時間沒做的標「沒做」，
 * 固定時段過了標「已過」。做過與過了的底色下沉，並有文字標記，不只靠顏色區分。
 * 換過內容的任務，第二個內容起標「內容 II」，名稱欄仍是任務名稱。
 * clash 表示和別的任務重疊，加上「重疊」文字。類型選單不列生活類型，起床、吃飯是浮動事項，休息是空白，都不是任務。
 * 欄位的值用 live()，比對畫面上的實際值。
 */
function editRow(d: Draft, i: number, now: Date, clash: boolean): TemplateResult {
  const b = d.blocks[i];
  const mine = d.problems.filter(p => p.index === i);
  const nth = rowContent(d, i);
  const name = contentLabel(b.label.trim() || '未命名的任務', nth);
  const bad = (f: 'label' | 'time') => mine.some(p => p.field === f);
  const locked = isClock(b);
  const elapsed = elapsedMinutes(d.date, now);
  const running = isRunningRow(d.date, b, now);
  const past = !running && isDone(b, elapsed);
  const badge = running ? '進行中' : b.rec ? (b.rec.float ? '浮動' : '') : past ? (locked ? '已過' : '沒做') : '';
  const canDone = !locked && !b.rec?.float && (!!b.rec || toMin(b.start) <= elapsed);
  const dur = fmtDur(toMin(b.end) - toMin(b.start));
  const types: BlockType[] = activeTypes().filter(t => t.task || t.id === b.type).map(t => t.id);
  if (!types.includes(b.type)) types.push(b.type);
  return html`<li class="slot slot-edit ${past ? 'is-past' : ''} ${mine.length ? 'has-error' : ''} ${locked ? 'is-locked' : ''} ${clash ? 'is-clash' : ''}" data-i=${i}>
    <span class="edit-time"><span class="edit-when">${timeRange(b.start, b.end)}</span><span class="edit-dur">${dur}</span>${badge
        ? html`<span class="badge ${running ? 'badge-now' : ''}">${badge}</span>`
        : ''}${nth > 1 ? html`<span class="badge">內容 ${roman(nth)}</span>` : ''}${clash ? html`<span class="badge badge-clash">重疊</span>` : ''}${bad('time') ? html`<span class="sr-only">（時間有問題）</span>` : ''}</span>
    <span class="edit-label"><label class="sr-only" for="r${i}-label">名稱</label><input type="text" id="r${i}-label" data-f="label" data-i=${i}
      aria-invalid=${bad('label') ? 'true' : nothing} aria-describedby=${bad('label') ? `r${i}-err` : nothing}
      maxlength="40" autocomplete="off" placeholder="任務名稱" .value=${live(b.label)}></span>
    <span class="edit-type"><label class="sr-only" for="r${i}-type">類型</label><select id="r${i}-type" data-f="type" data-i=${i}>
      ${types.map(t => html`<option value=${t} .selected=${live(t === b.type)}>${typeLabel(t)}</option>`)}
    </select></span>
    <span class="edit-tools">
      ${canDone
        ? html`<button type="button" class="btn btn-toggle edit-done" data-act="done" data-i=${i} aria-pressed=${b.rec ? 'true' : 'false'}>${CHECKBOX}有做<span class="sr-only">：${name}</span></button>`
        : ''}
      ${b.rec ? '' : html`<span class="edit-pins" role="group" aria-label="釘住：${name}">
        <button type="button" class="btn btn-toggle edit-pin" data-act="pin-start" data-i=${i} aria-pressed=${pinStart(b) ? 'true' : 'false'}
          title="釘住開始：時間到自動開始">${PIN}開始</button>
        <button type="button" class="btn btn-toggle edit-pin" data-act="pin-end" data-i=${i} aria-pressed=${pinEnd(b) ? 'true' : 'false'}
          title="釘住結束：時間到自動結束">${PIN}結束</button>
      </span>`}
      ${pinStart(b) || pinEnd(b) || b.rec ? '' : html`<button type="button" class="btn icon-btn icon-quiet edit-park" data-act="park" data-i=${i} aria-label="暫待：${name}" title="移到暫待區">${PARK}</button>`}
      <button type="button" class="btn icon-btn icon-quiet is-danger edit-del" data-act="delete" data-i=${i} aria-label="刪除：${name}" title="刪除">${TRASH}</button>
    </span>
    <p class="row-error" id="r${i}-err">${mine.map(p => p.message).join('')}</p>
  </li>`;
}

/** 一段實際紀錄的識別：對象加上開始時間。同一個任務分成好幾段時，開始時間不會重複 */
export const entryKey = (e: Entry): string => `${e.ref}@${e.start}`;

/** 任務狀態在列上的標記。還沒開始的不標，完成的打勾（見 check.ts） */
const STATUS_BADGE: Record<Status, string | TemplateResult> = {
  todo: '', running: '進行中', cut: '中斷', done: checkMark(), missed: '沒做', unfinished: '未完成',
};

/** 平常的一列要顯示的內容。start、end 是分鐘數，用來排順序與算中間的休息 */
interface ViewItem {
  start: number;
  end: number;
  type: BlockType;
  label: string;
  /** 左邊的時間：實際的時間，沒有紀錄的用計畫的時間 */
  time: TemplateResult;
  /** 右邊的說明：計畫的時間，或「浮動」 */
  plan?: TemplateResult | string;
  badge: string | TemplateResult;
  current: boolean;
  past: boolean;
  canceled: boolean;
  /** 實際紀錄那一段的識別（見 entryKey），結束任務時的轉場用它找到這一列 */
  entry?: string;
}

/**
 * 實際紀錄的一段：左邊是實際開始與結束，右邊是計畫的時間。
 * 浮動事項沒有計畫，右邊寫「浮動」。一個任務被浮動事項打斷再繼續，會分成兩段，各自一列。
 * 換過內容的任務，第二個內容起名稱加上羅馬數字，例如「閱讀 II」（見 contentLabel）。
 */
function entryItem(dk: string, e: Entry, plan: Block | undefined, elapsed: number, expectedEnd: number, now: Date): ViewItem {
  // 任務的最後一段照整個任務的狀態（做滿了沒、過了就寢沒）；前面被打斷、後來又接著做的段落標中斷
  const last = plan && logFor(dk).filter(x => x.ref === e.ref).at(-1) === e;
  const st: Status = !e.end ? 'running' : last ? statusOf(dk, plan, now) : e.cut ? 'cut' : 'done';
  const start = toMin(e.start);
  const label = plan?.label ?? e.label;
  return {
    start,
    // 進行中的照實際開始加上預定長度往後推，例如晚 2 分鐘開始就晚 2 分鐘結束，後面的休息跟著從那時算起
    end: e.end ? toMin(e.end) : Math.max(expectedEnd, elapsed),
    type: e.type,
    label: e.float ? label : contentLabel(label, contentOf(dk, e)),
    // 自動記的起床沒有長度，只寫一個時間（見 log.ts 的 isAutoWake）
    time: isAutoWake(e) ? clock(e.start) : e.end ? timeRange(e.start, e.end) : html`${clock(e.start)} 起`,
    plan: plan ? html`計畫 ${timeRange(plan.start, plan.end)}` : isAutoWake(e) ? '照第一件事的時間' : e.float ? '浮動' : undefined,
    badge: e.float && st !== 'running' ? '' : STATUS_BADGE[st],
    current: st === 'running',
    past: st !== 'running',
    canceled: plan ? isCanceled(dk, plan) : false,
    entry: entryKey(e),
  };
}

/**
 * 沒有實際紀錄的時段，照計畫的時間排。任務過了時間沒做標「沒做」；
 * 固定時段照時鐘走，今天標「現在」與已過。有對應習慣的固定時段（例如平日起床）過了就算完成，打勾。
 */
function planItem(dk: string, b: Block, now: Date, today: boolean, elapsed: number): ViewItem {
  const start = toMin(b.start);
  const end = toMin(b.end);
  const task = !isClock(b);
  const st = task ? statusOf(dk, b, now) : null;
  const canceled = isCanceled(dk, b);
  // 取消的固定時段當作沒有，不標現在，那段時間照休息算
  const current = !task && !canceled && today && start <= elapsed && elapsed < end;
  const clockDone = !task && habitOf(b) !== null && end <= elapsed && !canceled;
  // 現在已經到了預定時間卻還沒按開始，標出來，不然這段時間看起來像是什麼都沒發生。取消的只標取消，不算沒做
  const due = st === 'todo' && today && start <= elapsed && !canceled;
  return {
    start,
    end,
    type: b.type,
    label: b.label,
    time: timeRange(b.start, b.end),
    badge: canceled ? '' : due ? '還沒開始' : st ? STATUS_BADGE[st] : current ? '現在' : clockDone ? checkMark() : '',
    current,
    past: task ? st === 'missed' : today && isDone(b, elapsed),
    canceled,
  };
}

/** 平常的一列：左邊時間、中間名稱、右邊計畫與標記。current 是現在進行中的，past 是已經結束或沒做，底色下沉 */
function viewRow(it: ViewItem): TemplateResult {
  const cls = ['slot', markClass(it.type), it.current && 'is-current', it.past && 'is-past', it.canceled && 'is-canceled']
    .filter(Boolean)
    .join(' ');
  return html`<li class=${cls} aria-current=${it.current ? 'time' : nothing} data-entry=${it.entry ?? nothing}>
    <span class="slot-time">${it.time}</span>
    <span class="slot-label"><span class="mark-text">${it.label}</span>${!it.badge && it.past ? html`<span class="sr-only">（已過）</span>` : ''}</span>
    ${it.plan || it.badge || it.canceled
      ? html`<span class="slot-badges">${it.plan ? html`<span class="slot-plan">${it.plan}</span>` : ''}${it.badge
          ? html`<span class="badge ${it.current ? 'badge-now' : ''}">${it.badge}</span>`
          : ''}${it.canceled ? html`<span class="badge">取消</span>` : ''}</span>`
      : ''}
  </li>`;
}

/**
 * 平常的時間表：做過的照實際紀錄排（包含浮動事項），沒有紀錄的照計畫排，全部依開始時間排好。
 * 計畫本身不改，晚開始也不用調整；這裡只是把實際的情形擺在原本的位置上。
 */
function viewItems(dk: string, blocks: Block[], now: Date): ViewItem[] {
  const today = dk === todayKey(now);
  const elapsed = elapsedMinutes(dk, now);
  const log = logFor(dk);
  const floats = floatsFor(parseKey(dk).getDay());
  const logged = new Set(log.map(e => e.ref));
  const items = [
    ...log.map(e =>
      entryItem(dk, e, e.float ? undefined : blocks.find(b => b.id === e.ref), elapsed, e.end ? 0 : plannedEnd(dk, e, blocks, floats), now),
    ),
    ...blocks.filter(b => !logged.has(b.id)).map(b => planItem(dk, b, now, today, elapsed)),
  ];
  return items.sort((a, b) => a.start - b.start);
}

/**
 * 任務之間的空白，一律寫「休息」：自由時間、彈性時間。和其他列一樣跟著時間走：
 * 過了的底色下沉，現在落在這段休息裡就框起來並標「現在」，看得出時間有在走。
 * elapsed 是這一天已經過了幾分鐘，過去的日子整天都過了，還沒到的日子都還沒開始。
 * busy 是已經有一列標了現在（例如做滿了還在繼續的任務，那一列一直延伸到現在）：休息就不再標現在，免得同時有兩個「現在」。
 */
function blankRow(s: number, e: number, elapsed: number, busy = false): TemplateResult {
  const past = e <= elapsed;
  const current = !busy && s <= elapsed && elapsed < e;
  return html`<li class="slot slot-blank ${past ? 'is-past' : ''} ${current ? 'is-current' : ''}" aria-current=${current ? 'time' : nothing}>
    <span class="slot-time">${timeRange(fmtTime(s), fmtTime(e))}</span>
    <span class="slot-label">休息<span class="blank-dur">${fmtDur(e - s)}</span>${past ? html`<span class="sr-only">（已過）</span>` : ''}</span>
    ${current ? html`<span class="slot-badges"><span class="badge badge-now">現在・還剩 ${fmtDur(e - elapsed)}</span></span>` : ''}
  </li>`;
}

/** 每一列後面接上到下一列之間的休息。重疊時以前面最晚的結束時間算，才不會在重疊的列之間多出一段空白 */
function withBlanks<T extends { start: number; end: number }>(
  rows: T[],
  elapsed: number,
  sleep: number,
  render: (r: T, i: number) => TemplateResult,
  busy = false,
): TemplateResult[] {
  let end = 0;
  return rows.flatMap((r, i) => {
    end = Math.max(end, r.end);
    const next = i + 1 < rows.length ? rows[i + 1].start : sleep;
    return next > end ? [render(r, i), blankRow(end, next, elapsed, busy)] : [render(r, i)];
  });
}

/**
 * 整張時間表。平常是做過的照實際、沒做的照計畫（見 viewItems）；
 * 調整中（draft 不為 null）顯示草稿，每一列都是可編輯的欄位。列之間的空白也列出來，寫成休息。
 */
export function timeline(dk: string, blocks: Block[], now: Date, draft: Draft | null): TemplateResult {
  let items: TemplateResult[];
  const elapsed = elapsedMinutes(dk, now);
  if (draft) {
    const clash = new Set(draftConflicts(draft).flatMap(c => [c.a, c.b]));
    const rows = draft.blocks.map(b => ({ start: toMin(b.start), end: toMin(b.end) }));
    items = withBlanks(rows, elapsed, sleepOn(dk), (_, i) => editRow(draft, i, now, clash.has(i)));
  } else {
    const rows = viewItems(dk, blocks, now);
    items = withBlanks(rows, elapsed, sleepOn(dk), viewRow, rows.some(r => r.current));
  }
  return html`<ol class="timeline" id="timeline" role="list">${items.length ? items : html`<li class="slot-empty">這一天沒有安排。</li>`}</ol>`;
}
