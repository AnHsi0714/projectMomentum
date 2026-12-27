import './styles/main.scss';
import { render as paint, type TemplateResult } from 'lit-html';
import { DAY_NAMES } from './config/schedule';
import { initStripDrag, isStripDragging } from './strip-drag';
import { blocksOf, parseTimeInput, sleepOn, STEP_MIN } from './lib/blocks';
import {
  applyPlan, confirmDraft, draftConflicts, dropPending, insertRow, isDirty, moveRow, parkRow, removeRow, resetRows, resizeRow, restorePending,
  setField, sortDraft, startDraft, toggleDone, togglePin, type Draft, type Result,
} from './lib/draft';
import {
  currentContent, endRunning, entryName, fixedAt, keepRunning, lateFloatSpan, lateStartProblem, logFor, nextContent, pauseRunning, remainingOf, restoreDay, running,
  snapshotDay, startFloat, startFloatAt, startTask, startTaskAt,
} from './lib/log';
import { isKnownType, syncMarkStyles } from './lib/kinds';
import { reducedMotion, shake } from './lib/motion';
import { blocksFor, floatsFor, setCanceled, templateFor } from './lib/schedule';
import { addTodo, editTodo, moveTodo, removeTodo, setTodoDone, todosFor } from './lib/todos';
import { addPreset, presetActsFromDay, presetNameProblem } from './lib/presets';
import { addSavedPreset } from './lib/settings-draft';
import {
  applyRemote, data, exportJson, importJson, load, retrySave, save, saveNow, saveSettings, settings, setStatusListener, statusText, useBackend, watchRemote,
} from './lib/store';
import { cloudEnabled } from './lib/cloud-config';
import { setLocalScope } from './lib/storage/local';
import type { User } from 'firebase/auth';
import { addDays, currentTime, dkey, elapsedMinutes, fmtDur, fmtMD, fmtTime, isDone, isToday, logicalDay, mondayOf, pad, parseKey, todayKey, toMin } from './lib/time';
import { currentRoute, isRouteHash, state, type ViewId } from './state';
import { calMonth } from './components/month-cal';
import { entryKey } from './components/timeline';
import { renderToday } from './views/today';
import { renderReview } from './views/review';
import { renderTerms } from './views/terms';
import { renderWeek } from './views/week';
import { renderSettings } from './views/settings';
import { renderChangelog } from './views/changelog';
import { signInView } from './components/sign-in';
import { startTour } from './tour';
import type { TourId } from './config/tour';
import { hasTemplateChanges, initSettingsPage, leaveTemplateDraft, settingsStrip } from './settings-page';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const main = $('#main');
$('#app-version').textContent = `v${__APP_VERSION__} 更新紀錄`;

const VIEWS: Record<ViewId, { title: string; render: () => TemplateResult }> = {
  today: { title: '今天', render: renderToday },
  week: { title: '本週', render: renderWeek },
  review: { title: '回顧', render: renderReview },
  terms: { title: '規則', render: renderTerms },
  settings: { title: '設定', render: renderSettings },
  changelog: { title: '更新紀錄', render: renderChangelog },
};

/** 載入完成前（雲端版還在登入）不重畫頁面，也不跑時鐘 */
let ready = false;
/** 雲端帳號的程式（lib/account.ts），只有雲端版登入後才載入 */
type Account = typeof import('./lib/account');
let account: Account | null = null;

function updateClock(now: Date) {
  $('#clock').textContent = `${fmtMD(now)} 週${DAY_NAMES[now.getDay()]} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/**
 * 移動焦點但不捲動畫面。Chrome 對時間欄位會忽略 preventScroll 硬是捲過去，
 * 所以聚焦後再把捲動位置放回原處，拖曳或按鈕操作後畫面才會留在原地。
 */
function focusStill(el: HTMLElement): void {
  const x = window.scrollX;
  const y = window.scrollY;
  el.focus({ preventScroll: true });
  if (window.scrollX !== x || window.scrollY !== y) window.scrollTo(x, y);
}

/**
 * 重畫目前的畫面。lit-html 只改動有變化的部分，元件本身留在原處，所以焦點與捲動位置不會跑掉。
 * navigated 為 true 表示使用者換了頁：回到頂端並把焦點移到新頁標題。
 * 否則是資料變動造成的重畫：原本有焦點的元件如果因此消失（例如「回到本週」按下後就不見了），
 * 焦點改放到頁面標題，不會掉到頁面最前面。
 * 調整中的欄位內容都在 state.draft 裡，所以重畫不會丟掉使用者改到一半的東西。
 */
/** 畫面上目前是哪一頁，換頁時用來判斷是不是離開設定頁 */
let shown: ViewId | null = null;

function render(navigated = false) {
  const view = currentRoute();
  shown = view;
  if (navigated) state.undo = null;
  const hadFocus = main.contains(document.activeElement) && document.activeElement !== main;

  // 訊息區沒有綁定內容，lit-html 不會清它；照原本的習慣，每次重畫先清掉上一次的訊息
  main.querySelectorAll('.form-msg').forEach(el => (el.textContent = ''));
  // 自訂的螢光筆顏色：存好的加上設定頁草稿裡新增的（id 不會重複）
  const drafted = state.sdraft?.colors.filter(c => !settings.colors.some(s => s.id === c.id)) ?? [];
  syncMarkStyles([...settings.colors, ...drafted]);
  paint(VIEWS[view].render(), main);

  document.querySelectorAll<HTMLAnchorElement>('#nav a').forEach(a => {
    if (a.dataset.v === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  document.title = `${VIEWS[view].title}｜Momentum 律動計畫`;
  updateClock(currentTime());

  if (navigated) {
    window.scrollTo(0, 0);
    $('#view-title').focus({ preventScroll: true });
  } else if (hadFocus && !main.contains(document.activeElement)) {
    focusStill($('#view-title'));
  }
}

/** 在畫面上已經存在的訊息區（role="status" 或 "alert"）寫入文字，閱讀器會播報 */
function setMessage(id: string, text: string, isError = false) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('is-error', isError);
}

/** 把焦點放到時間表上的某個按鈕，找不到或按鈕停用就回傳 false */
function focusButton(act: string, index?: number): boolean {
  const sel = `button[data-act="${act}"]${index === undefined ? '' : `[data-i="${index}"]`}`;
  const el = main.querySelector<HTMLButtonElement>(sel);
  if (!el || el.disabled) return false;
  focusStill(el);
  return true;
}

/** 把焦點放到暫待區第 k 個任務的按鈕 */
function focusPending(act: string, k: number): boolean {
  const el = main.querySelector<HTMLButtonElement>(`button[data-act="${act}"][data-k="${k}"]`);
  if (!el) return false;
  focusStill(el);
  return true;
}

/** 把焦點放到某一列的欄位（名稱、時間條上的任務） */
function focusField(index: number, field: string): boolean {
  const el = main.querySelector<HTMLElement>(`#r${index}-${field}`);
  if (!el) return false;
  focusStill(el);
  return true;
}

/**
 * 切換到另一天。正在調整的那一天如果有還沒確認的變動，先問過再放棄；
 * 回傳 false 表示使用者想留下來，不要切換。
 */
function goToDate(date: Date, followToday: boolean): boolean {
  const d = state.draft;
  if (d && d.date !== dkey(date)) {
    if (isDirty(d) && !confirm('這一天的調整還沒確認，離開會放棄這些調整。要離開嗎？')) return false;
    state.draft = null;
  }
  if (dkey(date) !== dkey(state.selDate)) state.undo = null;
  state.selDate = date;
  // 月曆跟著看的日期換到那個月
  state.calMonth = null;
  state.followToday = followToday;
  return true;
}

/** 上一次播報時的衝突數，數量變了才再播報 */
let lastClash = 0;

/**
 * 開始調整時記下目前的衝突數。之後拖動放開或按鍵移動時，數量有變才在 #conflict-live 播報，
 * 拖動途中不播報，免得每移一格就唸一次。
 */
const resetClash = (d: Draft) => (lastClash = draftConflicts(d).length);

function announceConflicts(): void {
  const d = state.draft;
  if (!d) return;
  const n = draftConflicts(d).length;
  if (n === lastClash) return;
  lastClash = n;
  setMessage('conflict-live', n ? `有 ${n} 個衝突。` : '沒有衝突了，可以確認。');
}

/** 時間條比畫面寬時，捲到第 index 個任務，讓它出現在左邊 */
function scrollStripTo(index: number): void {
  const scroller = main.querySelector<HTMLElement>('.strip-scroll');
  const seg = main.querySelectorAll<HTMLElement>('.seg')[index];
  if (scroller && seg) scroller.scrollLeft += seg.getBoundingClientRect().left - scroller.getBoundingClientRect().left - 16;
}

/**
 * 打開調整時間表，焦點放在現在或接下來那個任務的名稱，時間條捲到它的位置。
 * 草稿裡有紀錄的任務換成了實際的時間，順序可能變，所以用草稿找位置。整天都過了就放第一個任務
 */
function openDraft(): Draft {
  const sel = state.selDate;
  const now = currentTime();
  // 調整後的紀錄不能再被復原蓋掉
  state.undo = null;
  const d = (state.draft = startDraft(dkey(sel), sel.getDay(), now));
  const elapsed = elapsedMinutes(d.date, now);
  const index = Math.max(d.blocks.findIndex(b => !isDone(b, elapsed)), 0);
  resetClash(d);
  render();
  focusField(index, 'label') || focusStill($('#new-label'));
  scrollStripTo(index);
  return d;
}

/** 從時間條點過來：捲到下方第 index 列並把焦點放在它的名稱欄，捲動有動畫 */
function gotoRow(index: number): void {
  const el = main.querySelector<HTMLElement>(`#r${index}-label`);
  if (!el) return;
  el.closest('.slot')?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
  el.focus({ preventScroll: true });
}

/** 把焦點放到時間條上第 index 個任務；固定的任務不能選，改放到它的名稱欄 */
function focusSeg(index: number, scroll = false): boolean {
  const seg = main.querySelector<HTMLElement>(`#r${index}-time`);
  if (!seg) return focusField(index, 'label');
  focusStill(seg);
  if (scroll) scrollStripTo(index);
  return true;
}

/**
 * 「現在」區塊的開始、結束按鈕：寫進實際紀錄並存檔，不經過調整時間表。
 * 按完後焦點放回「現在」區塊的第一個按鈕（按鈕可能換了一組），沒有就放到頁面標題。
 */
function handleRun(act: string, ref: string | undefined, at: number | undefined, part = false) {
  const now = currentTime();
  const sel = state.selDate;
  const dk = dkey(sel);
  const blocks = blocksFor(dk, sel.getDay());
  const floats = floatsFor(sel.getDay());
  const r = running(dk);
  // 正在做的那一段的名稱：換過內容的任務加上羅馬數字，例如「閱讀 II」
  const rName = r ? entryName(dk, r) : '';
  if (act === 'undo') {
    const u = state.undo;
    if (!u || u.dk !== dk) return;
    restoreDay(dk, u.snap);
    state.undo = null;
    render();
    setMessage('hero-msg', `已復原，回到「${u.what}」之前。`);
    focusStill(main.querySelector<HTMLElement>('#now-card button') ?? $('#view-title'));
    return;
  }
  // 操作前的紀錄，操作成功後存成復原資料
  const snap = snapshotDay(dk);
  let what = '';
  // 過了就寢時間不能再開始任何事（畫面上的按鈕也已經拿掉），以防停在舊畫面上按到
  if (['start', 'again', 'float', 'switch', 'late'].includes(act) && elapsedMinutes(dk, now) >= sleepOn(dk)) return;
  // 固定時段照時鐘走，進行中不能開始或繼續任務。畫面每 20 秒才重畫，固定時段剛開始時舊的按鈕可能還在；
  // 不擋的話，任務會從固定時段開始的那一刻記起，一路疊在固定時段上，不會自動結束
  const fixed = ['start', 'again', 'switch'].includes(act) ? fixedAt(dk, blocks, elapsedMinutes(dk, now)) : undefined;
  if (fixed) {
    render();
    setMessage('hero-msg', `現在是固定時段「${fixed.label}」，到 ${fixed.end} 結束，結束後再開始任務。`, true);
    focusStill(main.querySelector<HTMLElement>('#now-card button') ?? $('#view-title'));
    return;
  }
  let message = '';
  if (act === 'late') {
    // 忘了按開始時補記：時間不對就留在欄位上顯示原因，不重畫。選項的值是 t:任務 id 或 f:浮動事項 id
    const timeField = main.querySelector<HTMLInputElement>('#late-start');
    const [kind, id] = (main.querySelector<HTMLInputElement>('#late-task')?.value ?? '').split(':');
    const b = kind === 't' ? blocks.find(x => x.id === id) : undefined;
    const f = kind === 'f' ? floats.find(x => x.id === id) : undefined;
    if (!timeField || (!b && !f)) return;
    const start = parseTimeInput(timeField.value);
    const span = start === null || !f ? null : lateFloatSpan(dk, blocks, f, toMin(start), now);
    const problem = start === null
      ? '開始時間請填 24 小時制，例如 1654 或 16:54。'
      : b ? lateStartProblem(dk, blocks, toMin(start), now) : typeof span === 'string' ? span : null;
    if (problem) {
      setMessage('hero-msg', problem, true);
      focusStill(timeField);
      shake(timeField);
      return;
    }
    if (b) {
      const name = currentContent(dk, b);
      startTaskAt(dk, b, toMin(start!));
      // 預定長度已經用完的（繼續剛結束的任務）不再問還在不在做
      if (remainingOf(dk, b) === 0) keepRunning(dk);
      what = `補記「${name}」`;
      message = `補記「${name}」${start} 開始，現在還在進行，做完再按結束。`;
    } else if (f && span && typeof span !== 'string') {
      startFloatAt(dk, f, toMin(start!), span.end);
      what = `補記「${f.label}」`;
      message = span.end === undefined
        ? `補記「${f.label}」${start} 開始，現在還在進行，做完再按結束。`
        : `補記「${f.label}」${start} 到 ${fmtTime(span.end)}。`;
    }
  } else if (act === 'start') {
    const b = blocks.find(x => x.id === ref);
    if (!b) return;
    // 被打斷或暫停過的任務，按鈕上寫的是「繼續」
    const resumed = logFor(dk).some(e => e.ref === b.id);
    const name = part ? nextContent(dk, b) : currentContent(dk, b);
    startTask(dk, b, now, part);
    what = `${resumed && !part ? '繼續' : '開始'}「${name}」`;
    message = part
      ? `開始「${name}」，是下一個內容，從現在開始記，本週多算一次。`
      : `${r && r.ref !== b.id ? `「${rName}」已結束。` : ''}${resumed ? '繼續' : '開始'}「${name}」。`;
  } else if (act === 'again') {
    // 繼續剛結束的任務：從現在記新的一段。預定長度已經用完，不再問還在不在做
    const b = blocks.find(x => x.id === ref);
    if (!b) return;
    const name = part ? nextContent(dk, b) : currentContent(dk, b);
    startTask(dk, b, now, part);
    keepRunning(dk);
    what = `${part ? '開始' : '繼續'}「${name}」`;
    message = part
      ? `開始「${name}」，是下一個內容，從現在開始記，本週多算一次，做完再按結束。`
      : `繼續「${name}」，從現在開始記，做完再按結束。`;
  } else if (act === 'float') {
    const f = floats.find(x => x.id === ref);
    if (!f) return;
    startFloat(dk, f, now);
    what = `開始「${f.label}」`;
    message = `${r ? `「${rName}」先暫停，結束後可以繼續。` : ''}開始「${f.label}」。`;
  } else if (act === 'end' || act === 'planned') {
    if (!r) return;
    endRunning(dk, now, act === 'planned' ? at : undefined);
    what = `結束「${rName}」`;
    message = `「${rName}」已結束，接下來是休息，要開始下一個時再按開始。`;
  } else if (act === 'pause') {
    if (!r || r.float) return;
    pauseRunning(dk, now);
    what = `暫停「${rName}」`;
    const b = blocks.find(x => x.id === r.ref);
    const left = b ? `，還剩 ${fmtDur(remainingOf(dk, b))}` : '';
    message = `「${rName}」已暫停${left}。要繼續時按「繼續」。`;
  } else if (act === 'switch') {
    // 繼續別的任務（前一個或被打斷的）：現在這個先暫停（之後可以繼續），那一個從現在接著做。它的預定長度用完了就不再問還在不在做
    const b = blocks.find(x => x.id === ref);
    if (!r || r.float || !b) return;
    const name = currentContent(dk, b);
    pauseRunning(dk, now);
    startTask(dk, b, now);
    if (remainingOf(dk, b) === 0) keepRunning(dk);
    what = `改做「${name}」`;
    message = `「${rName}」先暫停，繼續「${name}」。做完按結束，再按「繼續『${rName}』」回來。`;
  } else if (act === 'keep') {
    keepRunning(dk);
    message = `好，「${rName}」繼續進行，不再提醒。`;
  }
  // 「還在做」不改紀錄，不需要復原，也不蓋掉前一個操作的復原
  if (what) state.undo = { dk, snap, what };
  const after = () => {
    render();
    setMessage('hero-msg', message);
    focusStill(main.querySelector<HTMLElement>('#now-card button') ?? $('#view-title'));
  };
  // 結束時，「現在」區塊的任務名稱移進時間表上那一列，看得出它被收進紀錄
  if ((act === 'end' || act === 'planned') && r) moveIntoTimeline(entryKey(r), after);
  else after();
}

/**
 * 共用元素轉場：「現在」區塊的標題與時間表上 key 那一列的名稱共用一個轉場名稱，
 * 瀏覽器會把標題從原本的位置與大小移到那一列。畫面其餘部分淡入淡出。
 * 瀏覽器不支援、使用者要求減少動態，或找不到標題時，直接更新畫面。
 * 同一時間只能有一個元素帶這個名稱，所以更新前拿掉標題的，更新後才加到那一列。
 */
function moveIntoTimeline(key: string, update: () => void) {
  const from = main.querySelector<HTMLElement>('#now-card .hero-title');
  if (!document.startViewTransition || reducedMotion() || !from) {
    update();
    return;
  }
  from.style.viewTransitionName = 'moved-task';
  let to: HTMLElement | null = null;
  const vt = document.startViewTransition(() => {
    from.style.viewTransitionName = '';
    update();
    to = main.querySelector<HTMLElement>(`[data-entry="${CSS.escape(key)}"] .slot-label`);
    if (to) to.style.viewTransitionName = 'moved-task';
  });
  vt.finished.finally(() => {
    if (to) to.style.viewTransitionName = '';
  });
}

/** 把草稿操作的結果寫進訊息區 */
const report = (r: Result) => (r.ok ? setMessage('adjust-msg', r.message) : setMessage('adjust-msg', r.error, true));

/**
 * 插入：讀表單、檢查，通過就插進草稿，焦點移到新任務的名稱。有問題就把焦點放到該修的欄位。
 * 「項目」選了浮動事項時，名稱、類型與固定都照那個浮動事項，不看那幾個欄位。
 */
function insert(d: Draft) {
  const field = (id: string) => main.querySelector<HTMLInputElement>(`#${id}`)!;
  const now = currentTime();
  const itemId = field('new-item').value;
  const float = itemId ? floatsFor(parseKey(d.date).getDay()).find(f => f.id === itemId) : undefined;
  const label = field('new-label').value.trim();
  const start = parseTimeInput(field('new-start').value);
  const minutes = Number(field('new-len').value);
  const type = field('new-type').value;
  const fail = (id: string, text: string) => {
    setMessage('adjust-msg', text, true);
    focusStill(field(id));
    shake(field(id));
  };
  if (!float && !label) return fail('new-label', '請輸入要插入的任務名稱。');
  if (!start) return fail('new-start', '開始時間請用 24 小時制，例如 1400 或 14:00。');
  if (!Number.isInteger(minutes) || minutes < STEP_MIN) return fail('new-len', `長度至少 ${STEP_MIN} 分鐘，請填整數。`);
  if (!isKnownType(type)) return fail('new-type', '請選擇類型。');
  const r = insertRow(d, { label, type, start, minutes, clock: field('new-lock').checked, float }, now);
  if (!r.ok) return fail('new-start', r.error);
  field('new-label').value = '';
  render();
  report(r);
  if (r.index !== undefined && r.index >= 0) focusField(r.index, 'label');
}

/** 調整時間表上的各種按鈕。所有動作都只改草稿，按確認才存檔 */
function handleAction(act: string, index?: number, k?: number) {
  const sel = state.selDate;
  const now = currentTime();
  const d = state.draft;
  if (!d) return;

  if (act === 'insert') {
    insert(d);
    announceConflicts();
  } else if (act === 'goto' && index !== undefined) {
    focusSeg(index, true);
  } else if (act === 'park' && index !== undefined) {
    const r = parkRow(d, index);
    render();
    report(r);
    announceConflicts();
    focusButton('park', index) || focusPending('restore', d.pending.length - 1) || focusButton('insert');
  } else if (act === 'delete' && index !== undefined) {
    const r = removeRow(d, index);
    render();
    if (!r.ok) return setMessage('adjust-msg', r.error, true);
    setMessage('adjust-msg', r.message);
    announceConflicts();
    // 刪掉之後同一個位置換成下一個任務；刪的是最後一個就放在插入鈕
    focusButton('delete', index) || focusButton('insert');
  } else if (act === 'done' && index !== undefined) {
    const r = toggleDone(d, index, now);
    render();
    report(r);
    announceConflicts();
    focusButton('done', index);
  } else if ((act === 'pin-start' || act === 'pin-end') && index !== undefined) {
    const r = togglePin(d, index, act === 'pin-start' ? 'start' : 'end');
    render();
    report(r);
    focusButton(act, index);
  } else if ((act === 'restore' || act === 'drop') && k !== undefined) {
    const r = act === 'restore' ? restorePending(d, k, now) : dropPending(d, k);
    render();
    report(r);
    announceConflicts();
    // 排回後焦點到那個任務的名稱；刪除或排不回時留在暫待區，暫待區空了就到插入鈕
    if (r.ok && act === 'restore' && r.index !== undefined) focusField(r.index, 'label');
    else focusPending(act, k) || focusPending('restore', 0) || focusButton('insert');
  } else if (act === 'apply-preset') {
    const select = main.querySelector<HTMLSelectElement>('#apply-preset')!;
    const p = settings.presets.find(x => x.id === select.value);
    if (!p) return setMessage('adjust-msg', '找不到這個特殊日範本，請重新選一次。', true);
    applyPlan(d, blocksOf(p.acts), now);
    render();
    setMessage('adjust-msg', `已套用特殊日範本「${p.name}」，做過的保留。按確認後才會儲存。`);
    announceConflicts();
    focusStill(main.querySelector<HTMLElement>('#apply-preset')!);
  } else if (act === 'save-preset') {
    const input = main.querySelector<HTMLInputElement>('#preset-name')!;
    const fail = (text: string) => {
      setMessage('adjust-msg', text, true);
      focusStill(input);
      shake(input);
    };
    const name = input.value.trim();
    const reason = presetNameProblem(settings.presets, name);
    if (reason) return fail(`${reason}。`);
    if (draftConflicts(d).length) return fail('時間表上還有重疊的任務，先解開再存成特殊日範本。');
    const acts = presetActsFromDay(d.blocks, templateFor(sel.getDay()));
    if (typeof acts === 'string') return fail(acts);
    const p = addPreset(settings.presets, name, acts);
    // 設定頁有沒儲存的草稿時也放進去，儲存設定時才不會把它蓋掉
    if (state.sdraft) addSavedPreset(state.sdraft, p);
    saveSettings();
    input.value = '';
    render();
    setMessage('adjust-msg', `已把這一天存成特殊日範本「${name}」。之後調整別天時可以套用，也能在「設定」頁載入成某個星期的每週範本。`);
    focusStill(main.querySelector<HTMLElement>('[data-act="save-preset"]')!);
  } else if (act === 'apply-date') {
    const input = main.querySelector<HTMLInputElement>('#apply-date')!;
    const fail = (text: string) => {
      setMessage('adjust-msg', text, true);
      focusStill(input);
      shake(input);
    };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.value)) return fail('請先選要複製哪一天。');
    if (input.value === d.date) return fail('選的是同一天，請選另一個日期。');
    const src = parseKey(input.value);
    applyPlan(d, blocksFor(input.value, src.getDay()), now);
    render();
    setMessage('adjust-msg', `已套用 ${fmtMD(src)}（週${DAY_NAMES[src.getDay()]}）的時間表，做過的保留。按確認後才會儲存。`);
    announceConflicts();
    focusStill(input);
  } else if (act === 'reset') {
    resetRows(d, sel.getDay(), now);
    render();
    setMessage('adjust-msg', '計畫已還原成原定時間表，暫待區也清空了；做過的回到開始調整前的樣子。按確認後才會儲存。');
    announceConflicts();
    focusButton('insert');
  } else if (act === 'cancel') {
    if (isDirty(d) && !confirm('要放棄這次調整嗎？還沒確認的內容會消失。')) return;
    state.draft = null;
    render();
    $('#btn-adjust').focus({ preventScroll: true });
  } else if (act === 'confirm') {
    const r = confirmDraft(d, now);
    if ('problems' in r) {
      render();
      const rows = new Set(r.problems.map(p => p.index)).size;
      setMessage('adjust-error', `有 ${rows} 個任務需要修正，原因已標在欄位旁邊。`, true);
      focusField(r.problems[0].index, r.problems[0].field);
      return;
    }
    if ('conflicts' in r) {
      render();
      setMessage('adjust-error', `還有 ${r.conflicts.length} 個衝突，把任務拖開、縮短或移到暫待區之後才能確認。`, true);
      const first = main.querySelector<HTMLElement>('.conflict-item');
      if (first) focusStill(first);
      return;
    }
    state.draft = null;
    render();
    const merged = r.merged ? `同一件事接在一起或重疊的已合成一段，少了 ${r.merged} 列。` : '';
    setMessage('adjust-msg', `已更新這一天的時間表。${merged}`);
    focusStill($('#btn-adjust'));
  }
}

/**
 * 第一次開啟的歡迎卡（components/welcome.ts）：記下選過了，之後不再出現。
 *   adjust：到設定頁、展開每週範本，換頁畫完後開始設定頁的導覽。
 *   default：照範例作息開始，卡片收起後開始今天頁的導覽。
 * 導覽關掉後焦點回到那一頁的「導覽」按鈕
 */
function handleWelcome(choice: string | undefined): void {
  settings.welcomed = true;
  saveSettings();
  const tourOf = (id: TourId) => {
    const btn = main.querySelector<HTMLElement>(`[data-tour="${id}"]`);
    if (btn) startTour(id, btn);
  };
  if (choice === 'adjust') {
    state.setOpen.template = true;
    // 換頁由 hashchange 重畫，這個監聽排在後面，執行時設定頁已經畫好
    window.addEventListener('hashchange', () => tourOf('settings'), { once: true });
    location.hash = '#/settings';
    return;
  }
  render();
  tourOf('today');
}

/** 新增待辦事項：沒填文字就搖晃欄位並說明；新增後清空文字，焦點留在欄位上，可以接著打下一項。類別照上次選的 */
function submitTodo(): void {
  const input = $<HTMLInputElement>('#todo-text');
  const type = $<HTMLSelectElement>('#todo-type').value;
  const t = addTodo(dkey(state.selDate), input.value, isKnownType(type) ? type : '');
  if (!t) {
    setMessage('todo-msg', '請先填要做的事。', true);
    focusStill(input);
    shake(input);
    return;
  }
  input.value = '';
  render();
  setMessage('todo-msg', `已新增「${t.text}」。`);
  focusStill(input);
}

/**
 * 待辦事項的「移到隔天」與「刪除」。這一項從清單上消失，焦點移到下一項（沒有就上一項）的勾選框，
 * 清單空了就回到新增的欄位
 */
function handleTodo(btn: HTMLElement): void {
  const dk = dkey(state.selDate);
  const id = btn.dataset.todoMove ?? btn.dataset.todoDel!;
  const list = todosFor(dk);
  const at = list.findIndex(x => x.id === id);
  if (at < 0) return;
  const item = list[at];
  const neighbor = list[at + 1] ?? list[at - 1];
  let msg: string;
  if (btn.dataset.todoMove !== undefined) {
    const to = moveTodo(dk, id);
    if (!to) return;
    const d = parseKey(to);
    msg = `已把「${item.text}」移到 ${fmtMD(d)}（週${DAY_NAMES[d.getDay()]}）。`;
  } else {
    removeTodo(dk, id);
    msg = `已刪除「${item.text}」。`;
  }
  render();
  setMessage('todo-msg', msg);
  const next = neighbor && main.querySelector<HTMLElement>(`input[data-todo="${CSS.escape(neighbor.id)}"]`);
  focusStill(next || $('#todo-text'));
}

/** 開始編輯一項待辦：那一列換成表單，焦點放到文字欄、選取全部，可以直接重打 */
function startTodoEdit(id: string): void {
  state.todoEdit = { dk: dkey(state.selDate), id };
  render();
  const input = main.querySelector<HTMLInputElement>('#todo-edit-text');
  if (!input) return;
  focusStill(input);
  input.select();
}

/** 結束編輯（儲存或取消）：那一列換回原樣，焦點回到它的鉛筆按鈕 */
function endTodoEdit(id: string, msg?: string): void {
  state.todoEdit = null;
  render();
  if (msg) setMessage('todo-msg', msg);
  const pencil = main.querySelector<HTMLElement>(`[data-todo-edit="${CSS.escape(id)}"]`);
  focusStill(pencil || $('#todo-text'));
}

/** 儲存編輯中的待辦：沒填文字就搖晃欄位並說明，不結束編輯 */
function submitTodoEdit(form: HTMLFormElement): void {
  const id = form.dataset.id!;
  const input = $<HTMLInputElement>('#todo-edit-text');
  const type = $<HTMLSelectElement>('#todo-edit-type').value;
  // 已經刪掉的類別照樣留在選單上，選著它儲存就維持原樣
  const keep = todosFor(dkey(state.selDate)).find(x => x.id === id)?.type;
  const t = editTodo(dkey(state.selDate), id, input.value, isKnownType(type) || type === keep ? type : '');
  if (!t) {
    setMessage('todo-edit-msg', '請先填要做的事。', true);
    focusStill(input);
    shake(input);
    return;
  }
  endTodoEdit(id, `已更新「${t.text}」。`);
}

/** 定時與回到分頁時呼叫：更新時鐘、跨日換日、就地更新「現在」 */
/**
 * 套用別的裝置的變更（雲端版，見 store.ts 的 applyRemote）。調整時間表、改設定到一半或拖曳中先不套用，
 * 免得畫面上改到一半的東西對不上，等下一次 tick 再套
 */
function syncRemote(): void {
  if (!ready || state.draft || hasTemplateChanges() || isStripDragging()) return;
  if (applyRemote()) render();
}

function tick() {
  const now = currentTime();
  updateClock(now);
  retrySave();
  syncRemote();
  if (state.followToday && dkey(state.selDate) !== todayKey(now)) {
    state.selDate = logicalDay(now);
    state.draft = null; // 過了分界點，昨天的調整已經沒有意義
    render();
    return;
  }
  // 拖曳到一半不重畫，否則放開時的位置會算錯；下一次 tick 再更新
  if (currentRoute() === 'today' && isToday(state.selDate) && !isStripDragging()) render();
}

main.addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const chip = t.closest<HTMLElement>('[data-d]');
  const weekBtn = t.closest<HTMLElement>('[data-week]');
  const openDay = t.closest<HTMLElement>('[data-open-day]');
  const action = t.closest<HTMLElement>('[data-act]');
  const run = t.closest<HTMLElement>('[data-run]');
  const tour = t.closest<HTMLElement>('[data-tour]');
  const welcome = t.closest<HTMLElement>('[data-welcome]');
  const calMonthBtn = t.closest<HTMLElement>('[data-cal-month]');

  // 調整時間表的時間條：點一下（拖動過的 click 已在 strip-drag.ts 擋掉）跳到下方那一列
  const stripRow = t.closest<HTMLElement>('[data-row]');

  const todoBtn = t.closest<HTMLElement>('[data-todo-move], [data-todo-del]');
  const todoEditBtn = t.closest<HTMLElement>('[data-todo-edit]');
  const todoCancel = t.closest<HTMLElement>('[data-todo-cancel]');

  if (todoBtn) {
    handleTodo(todoBtn);
  } else if (todoEditBtn) {
    startTodoEdit(todoEditBtn.dataset.todoEdit!);
  } else if (todoCancel) {
    endTodoEdit(todoCancel.dataset.todoCancel!);
  } else if (t.closest('[data-recover-toggle]')) {
    const dk = dkey(state.selDate);
    state.recoverOpen = state.recoverOpen === dk ? null : dk;
    render();
  } else if (stripRow && state.draft && currentRoute() === 'today') {
    gotoRow(Number(stripRow.dataset.row));
  } else if (welcome) {
    handleWelcome(welcome.dataset.welcome);
  } else if (tour) {
    startTour(tour.dataset.tour as TourId, tour);
  } else if (chip) {
    const date = parseKey(chip.dataset.d!);
    if (goToDate(date, isToday(date))) render();
  } else if (weekBtn) {
    const delta = Number(weekBtn.dataset.week);
    const ok = delta === 0 ? goToDate(currentTime(), true) : goToDate(addDays(state.selDate, delta * 7), false);
    if (ok) render();
  } else if (t.closest('[data-cal-toggle]')) {
    state.calOpen = !state.calOpen;
    state.calMonth = null;
    render();
  } else if (calMonthBtn) {
    const m = calMonth();
    state.calMonth = new Date(m.getFullYear(), m.getMonth() + Number(calMonthBtn.dataset.calMonth), 1);
    render();
  } else if (t.closest('[data-today]')) {
    if (goToDate(logicalDay(currentTime()), true)) render();
  } else if (openDay) {
    const date = parseKey(openDay.dataset.openDay!);
    if (goToDate(date, isToday(date))) location.hash = '#/today';
  } else if (t.closest('#btn-adjust')) {
    // 這一天沒有任務時，焦點放在插入任務的名稱欄（見 openDraft）
    openDraft();
  } else if (run) {
    handleRun(run.dataset.run!, run.dataset.ref, run.dataset.at === undefined ? undefined : Number(run.dataset.at), run.dataset.part === '1');
  } else if (action) {
    const num = (v: string | undefined) => (v === undefined ? undefined : Number(v));
    handleAction(action.dataset.act!, num(action.dataset.i), num(action.dataset.k));
  } else if (t.closest('#btn-sign-out')) {
    void signOutAndReload();
  } else if (t.closest('#btn-export')) {
    exportJson();
  } else if (t.closest('#btn-import')) {
    $<HTMLInputElement>('#file-import').click();
  }
});

// 跳到日期：按「前往」或在日期欄按 Enter。換到那天後焦點放到頁面標題，閱讀器會唸出現在看的日期
main.addEventListener('submit', e => {
  const form = e.target as HTMLFormElement;
  if (form.id === 'todo-form') {
    e.preventDefault();
    submitTodo();
    return;
  }
  if (form.id === 'todo-edit-form') {
    e.preventDefault();
    submitTodoEdit(form);
    return;
  }
});

/** 月曆的方向鍵：左右一天、上下一週、Home／End 到週一與週日、Page Up／Page Down 上下個月 */
const CAL_STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/**
 * 在月曆的日期上按方向鍵：焦點移到那一天，跨月時月曆換頁。只移動焦點，按 Enter 或點了才跳到那天。
 * 回傳有沒有處理這個按鍵。
 */
function calKey(e: KeyboardEvent, t: HTMLElement): boolean {
  if (!t.classList.contains('cal-day') || e.altKey || e.ctrlKey || e.metaKey) return false;
  const d = parseKey(t.dataset.d!);
  const dow = (d.getDay() + 6) % 7; // 週一是 0
  let to: Date | null = null;
  if (e.key in CAL_STEP) to = addDays(d, CAL_STEP[e.key]);
  else if (e.key === 'Home') to = addDays(d, -dow);
  else if (e.key === 'End') to = addDays(d, 6 - dow);
  else if (e.key === 'PageUp' || e.key === 'PageDown') {
    const m = d.getMonth() + (e.key === 'PageUp' ? -1 : 1);
    // 下個月沒有這一天（例如 1 月 31 日往後）就停在月底
    to = new Date(d.getFullYear(), m, Math.min(d.getDate(), new Date(d.getFullYear(), m + 1, 0).getDate()));
  }
  if (!to) return false;
  e.preventDefault();
  state.calMonth = new Date(to.getFullYear(), to.getMonth(), 1);
  render();
  const btn = main.querySelector<HTMLElement>(`.cal-day[data-d="${dkey(to)}"]`);
  if (!btn) return true;
  main.querySelectorAll<HTMLElement>('.cal-day').forEach(b => (b.tabIndex = -1));
  btn.tabIndex = 0;
  focusStill(btn);
  return true;
}

main.addEventListener('change', async e => {
  const t = e.target as HTMLInputElement;
  if (t.dataset.todo !== undefined) {
    setTodoDone(dkey(state.selDate), t.dataset.todo, t.checked);
    render();
  } else if (t.dataset.recover !== undefined) {
    const dk = dkey(state.selDate);
    const id = t.dataset.recover;
    if (state.recoverTouched?.dk !== dk) state.recoverTouched = { dk, ids: [] };
    if (!state.recoverTouched.ids.includes(id)) state.recoverTouched.ids.push(id);
    // 最後一個取消改回來時清單照樣展開，勾選框才不會消失
    state.recoverOpen = dk;
    setCanceled(dk, id, t.checked);
    render();
  } else if (t.id === 'file-import' && t.files?.[0]) {
    if (!confirm('匯入會覆蓋目前所有紀錄，確定要繼續嗎？')) {
      t.value = '';
      return;
    }
    try {
      await importJson(t.files[0]);
      render();
      setMessage('backup-msg', '已匯入備份。');
    } catch {
      t.value = '';
      setMessage('backup-msg', '匯入失敗：不是有效的備份檔。', true);
    }
  }
});

main.addEventListener('input', e => {
  const t = e.target as HTMLTextAreaElement;
  if (t.id === 'note') {
    data.notes[dkey(state.selDate)] = t.value;
    save();
  } else if (t.dataset.q !== undefined) {
    // 回答照問題 id 存；清空的回答拿掉，問題刪掉時才知道哪些題目還有回答要留著（見 settings-page.ts）
    const key = dkey(mondayOf(state.selDate));
    const week = (data.reviews[key] ??= {});
    if (t.value.trim()) week[t.dataset.q] = t.value;
    else delete week[t.dataset.q];
    if (!Object.keys(week).length) delete data.reviews[key];
    save();
  } else if (state.draft && (t.dataset.f === 'label' || t.dataset.f === 'type')) {
    // 調整時間表的名稱與類型：只更新草稿，不存檔、不重畫，打字不會被打斷
    setField(state.draft, Number(t.dataset.i), t.dataset.f, t.value);
  }
});

// 時間條：拖動任務整塊移動或改長度，每移一格就改草稿並重畫。拖動途中不重排，放開後才依時間重排。
// 設定頁的時間條改的是每週範本的草稿（見 settings-page.ts），其他是調整時間表的草稿
const onSettings = () => currentRoute() === 'settings';
initStripDrag(
  main,
  i => {
    if (onSettings()) return settingsStrip.times(i);
    const b = state.draft?.blocks[i];
    return b ? [b.start, b.end] : undefined;
  },
  (i, start) => {
    if (onSettings()) settingsStrip.move(i, start);
    else if (state.draft) moveRow(state.draft, i, start);
    else return;
    render();
  },
  (i, end) => {
    if (onSettings()) settingsStrip.resize(i, end);
    else if (state.draft) resizeRow(state.draft, i, end);
    else return;
    render();
  },
  i => {
    if (onSettings()) return settingsStrip.end(i);
    if (!state.draft) return;
    sortDraft(state.draft);
    render();
    announceConflicts();
  },
);

// 時間條的鍵盤操作：焦點在任務上時左右鍵移動 5 分鐘，Page Up／Page Down 移動 30 分鐘，Shift 加左右鍵改長度，Enter 跳到下方那一列。
// 移動後依時間重排，焦點跟著這個任務走
const KEY_STEP: Record<string, number> = { ArrowLeft: -STEP_MIN, ArrowRight: STEP_MIN, PageUp: -30, PageDown: 30 };
main.addEventListener('keydown', e => {
  const t = e.target as HTMLElement;
  if (calKey(e, t)) return;
  // 編輯待辦時按 Esc 等於取消
  const editForm = t.closest<HTMLFormElement>('#todo-edit-form');
  if (editForm && e.key === 'Escape') {
    e.preventDefault();
    endTodoEdit(editForm.dataset.id!);
    return;
  }
  // 補記開始的時間欄按 Enter 等於按「補記開始」
  if (t.id === 'late-start' && e.key === 'Enter') {
    e.preventDefault();
    handleRun('late', undefined, undefined);
    return;
  }
  const d = state.draft;
  if (!d || currentRoute() !== 'today' || t.dataset.seg === undefined) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    gotoRow(Number(t.dataset.seg));
    return;
  }
  const step = KEY_STEP[e.key];
  if (step === undefined) return;
  e.preventDefault();
  const i = Number(t.dataset.seg);
  const b = d.blocks[i];
  if (!b) return;
  const resize = e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight');
  if (resize) resizeRow(d, i, toMin(b.end) + step);
  else moveRow(d, i, toMin(b.start) + step);
  const at = sortDraft(d, b);
  render();
  if (at !== i) focusSeg(at);
  announceConflicts();
});

initSettingsPage(main, { render, setMessage, focusStill });

setStatusListener(s => {
  const status = $('#save-status');
  status.dataset.state = s;
  $('#save-text').textContent = statusText(s);
  // 螢幕閱讀器只在最終狀態改變時才播報，儲存中不播報，避免每次輸入都被打斷
  if (s !== 'saving') {
    const live = $('#save-live');
    if (live.textContent !== statusText(s)) live.textContent = statusText(s);
  }
});

window.addEventListener('hashchange', () => {
  if (!ready || !isRouteHash(location.hash)) return;
  // 離開設定頁時，範本有沒儲存的變更先問；想留下來就把網址改回設定頁（不會再觸發 hashchange）
  if (shown === 'settings' && location.hash !== '#/settings' && !leaveTemplateDraft()) {
    history.replaceState(null, '', '#/settings');
    return;
  }
  render(true);
});

// 調整時間表還沒確認就關掉分頁或重新整理，先提醒
window.addEventListener('beforeunload', e => {
  if ((state.draft && isDirty(state.draft)) || hasTemplateChanges()) e.preventDefault();
});

// 跳過連結直接把焦點移到主內容，不改網址 hash（hash 是路由用的）
document.querySelector('.skip-link')?.addEventListener('click', e => {
  e.preventDefault();
  main.focus();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !ready) return;
  tick();
});

/** 雲端版還沒登入：顯示登入畫面，登入成功才往下走 */
function askSignIn(acc: Account): Promise<User> {
  return new Promise(resolve => {
    const show = (msg: string, busy = false) => paint(signInView(msg, busy), main);
    show('');
    $('#save-text').textContent = '尚未登入';
    main.addEventListener('click', async function onClick(e) {
      if (!(e.target as HTMLElement).closest('[data-sign-in]')) return;
      show('', true);
      try {
        const user = await acc.signIn();
        main.removeEventListener('click', onClick);
        resolve(user);
      } catch (err) {
        // 附上 Firebase 的錯誤代碼（例如 auth/operation-not-allowed），出問題時才查得到原因
        const code = (err as { code?: string }).code;
        show(err instanceof Error && err.message === 'cancelled'
          ? '登入沒有完成，可以再按一次。'
          : `登入失敗，請確認網路連線後再試一次。${code ? `（${code}）` : ''}`);
        main.querySelector<HTMLElement>('[data-sign-in]')?.focus();
      }
    });
  });
}

/** 有 Firebase 設定的版本：先登入，再把資料改存到這個帳號的雲端。沒有設定時什麼都不做，照樣存 data 資料夾 */
async function signInFirst(): Promise<void> {
  if (!cloudEnabled) return;
  const acc = await import('./lib/account');
  const user = (await acc.currentUser()) ?? (await askSignIn(acc));
  account = acc;
  setLocalScope(user.uid);
  useBackend(acc.backendFor(user));
  state.account = user.email ?? user.displayName ?? 'Google 帳號';
  // 在別的分頁登出或換了帳號：重新整理，回到登入畫面或換成新帳號的紀錄
  acc.onUserChange(u => { if (u?.uid !== user.uid) location.reload(); });
}

/** 登出：先把沒存的變更送出（離線時最多等 3 秒，沒送出的會留到下次登入再送），再回到登入畫面 */
async function signOutAndReload(): Promise<void> {
  await Promise.race([saveNow(), new Promise(r => setTimeout(r, 3000))]);
  await account?.signOutNow();
  location.reload();
}

signInFirst().then(load).then(() => {
  ready = true;
  // 一天的分界點讀進來之後才知道今天是哪一天（例如分界點 04:00，凌晨 01:00 還算昨天）
  if (state.followToday) state.selDate = logicalDay(currentTime());
  render();
  window.setInterval(tick, 20_000);
  // 雲端版：別的裝置存檔時馬上收到
  watchRemote(syncRemote);
});
