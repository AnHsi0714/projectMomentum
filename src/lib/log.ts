import type { Block, Entry, Float } from '../types';
import { durOf, isClock, isWake, sleepOn } from './blocks';
import { habitOf } from './kinds';
import { blocksFor, floatsFor, isCanceled } from './schedule';
import { data, save } from './store';
import { elapsedMinutes, fmtTime, parseKey, toMin } from './time';

// 實際紀錄：計畫只是參考，任務按「開始」才開始、按「結束」才結束。
//   沒按結束就開始下一個：前一個記到現在，等於前一個延長了。
//   按了結束：之後到下一個開始之前都是休息。
//   浮動事項（吃飯、洗澡）按開始時，正在做的任務先中斷，之後可以按「繼續」接著做；不按就是休息。
//   任務也可以自己按「暫停」，和被浮動事項打斷一樣記成中斷。
//   固定時段（上課、通勤、睡前準備）照時鐘走，不用按；它開始時，正在進行的紀錄自動結束。
//   忘了按、按錯或時間不對，在調整時間表裡直接改實際紀錄，確認時整天換掉（replaceLog）。
// 習慣是否完成見下面的 habitItems。

/**
 * 一個任務今天的狀態。missed 是預定時間已經過了還沒開始（用 id 查時，看的是就寢時間）。
 * cut 是中斷：沒做滿預定長度就停了，當天還能繼續；unfinished 是過了就寢還沒做滿，沒機會補了
 */
export type Status = 'todo' | 'running' | 'cut' | 'done' | 'missed' | 'unfinished';

/** 差這麼多分鐘以內算做滿（時間條的一格），例如被固定時段自動結束時只差 1 分鐘 */
export const FULL_GRACE = 5;

export const logFor = (dk: string): Entry[] => data.log[dk] ?? [];

/** 正在進行的紀錄（沒有結束時間的那一段） */
export const running = (dk: string): Entry | undefined => logFor(dk).find(e => !e.end);

/** 某個任務或浮動事項的所有紀錄 */
export const entriesOf = (dk: string, ref: string): Entry[] => logFor(dk).filter(e => e.ref === ref);

/**
 * 任務的狀態：預定的結束時間過了還沒開始，就是沒做，不再排進下一個。
 * 停下來的（被打斷、暫停、碰到固定時段自動結束）看時間：做滿預定長度（差 FULL_GRACE 以內）算完成，
 * 沒做滿是中斷，過了就寢就是未完成。自己按結束的不管做多久都算完成（例如提早做完）
 */
export function statusOf(dk: string, b: Block, now: Date): Status {
  const st = refStatus(dk, b.id, now);
  if (st === 'cut') {
    if (isFull(dk, b)) return 'done';
    return elapsedMinutes(dk, now) >= sleepOn(dk) ? 'unfinished' : 'cut';
  }
  return st === 'todo' && elapsedMinutes(dk, now) >= toMin(b.end) ? 'missed' : st;
}

/** 這個任務做滿了沒：已經做的（加上 extra 分鐘）達到預定長度，差 FULL_GRACE 以內也算 */
export const isFull = (dk: string, b: Block, extra = 0): boolean => spentOn(dk, b.id) + extra >= durOf(b) - FULL_GRACE;

/** 用 id 判斷狀態，任務已經從時間表刪掉也查得到 */
export function refStatus(dk: string, ref: string, now: Date): Status {
  const es = entriesOf(dk, ref);
  const last = es[es.length - 1];
  if (!last) return elapsedMinutes(dk, now) >= sleepOn(dk) ? 'missed' : 'todo';
  if (!last.end) return 'running';
  return last.cut ? 'cut' : 'done';
}

/**
 * 這一天照時鐘走的固定時段。恢復模式取消的不算：取消了就當作沒有這段，
 * 不會擋住開始、不會讓正在做的任務自動結束，補記時也不用避開
 */
export const liveClocks = (dk: string, blocks: Block[]): Block[] => blocks.filter(b => isClock(b) && !isCanceled(dk, b));

/** 分鐘數 m 正在進行的固定時段（取消的不算），沒有是 undefined。這段時間照時鐘走，不能開始或繼續任務 */
export const fixedAt = (dk: string, blocks: Block[], m: number): Block | undefined =>
  liveClocks(dk, blocks).find(b => toMin(b.start) <= m && m < toMin(b.end));

/** 已經做了幾分鐘（只算結束了的紀錄） */
export const spentOn = (dk: string, ref: string): number =>
  entriesOf(dk, ref).reduce((sum, e) => sum + (e.end ? toMin(e.end) - toMin(e.start) : 0), 0);

/** 任務還剩幾分鐘：預定長度減掉已經做的 */
export const remainingOf = (dk: string, b: Block): number => Math.max(0, durOf(b) - spentOn(dk, b.id));

/** 下一個要做的任務：預定時間還沒過、還沒開始的第一個。時間過了沒開始的算沒做，不往後排；恢復模式取消的運動跳過 */
export const nextTask = (dk: string, blocks: Block[], now: Date): Block | undefined =>
  blocks.find(b => !isClock(b) && statusOf(dk, b, now) === 'todo' && !isCanceled(dk, b));

/**
 * 被打斷、暫停或碰到固定時段停下來的任務，最近停下來的排前面。休息時每一個都有「繼續」。
 * 已經做滿預定長度的也列（算完成了，但想多做一點還是能接著做）
 */
export function cutTasks(dk: string, blocks: Block[], now: Date): Block[] {
  const cut = blocks.filter(b => refStatus(dk, b.id, now) === 'cut');
  const endOf = (b: Block) => toMin(entriesOf(dk, b.id).at(-1)?.end ?? '00:00');
  return cut.sort((a, b) => endOf(b) - endOf(a));
}

/**
 * 正在做的任務之前的那個任務（不算浮動事項），做到一半想切回去時用。
 * 沒有、是同一個任務、或已經不在時間表上，回傳 undefined。
 */
export function previousTask(dk: string, blocks: Block[]): Block | undefined {
  const log = logFor(dk);
  const r = running(dk);
  if (!r || r.float) return undefined;
  const prev = log.slice(0, log.indexOf(r)).filter(e => !e.float).at(-1);
  return prev && prev.ref !== r.ref ? blocks.find(b => b.id === prev.ref) : undefined;
}

/**
 * 還沒做的浮動事項：開始過的不再列出；後面階段（stage）的做過了，前面階段的也不列。
 * 今天已經開始過任何事，就是起床了，不再列起床。
 * 不分先後的（stage 是 null，例如洗澡）一直列到做過為止，做了也不影響別的。
 * 一天可以做好幾次的（repeat，例如遛狗）做過也照樣列出，階段的規則一樣：後面階段的做過了就不列。
 */
export function floatsLeft(dk: string, floats: Float[]): Float[] {
  const done = floats.filter(f => entriesOf(dk, f.id).length);
  const stage = Math.max(logFor(dk).length ? 1 : 0, ...done.flatMap(f => (f.stage === null ? [] : [f.stage])));
  return floats.filter(f => (f.repeat || !done.includes(f)) && (f.stage === null || f.stage >= stage));
}

/**
 * 實際的起床時間：起床那筆紀錄的開始時間（按了「起床」，或沒按就開始別的事時自動記的，見 noteWake）。
 * 舊的日子沒有起床紀錄，用當天第一筆紀錄的開始時間。固定的起床回傳 undefined
 */
export const wokeAt = (dk: string, floats: Float[]): string | undefined => {
  const wake = floats.find(isWake);
  if (!wake) return undefined;
  return entriesOf(dk, wake.id)[0]?.start ?? logFor(dk)[0]?.start;
};

// 習慣
// 有對應習慣（見類型的 habit，lib/kinds.ts 的 habitOf）的活動，三種都用同一套規則算完成：
//   任務：按了結束（不是被打斷）才算完成。
//   固定時段：照時鐘走，到了結束時間就算完成，恢復模式取消的不算。
//   浮動事項、有目標時間（例如假日起床 08:30）：比目標晚 30 分鐘以內開始才算完成。

/** 浮動事項比目標時間晚多少分鐘以內開始，還算完成 */
export const TARGET_GRACE = 30;

/**
 * 今天某個習慣的一項：一個內容，可能由好幾個任務與固定時段組成（同名、同類型的併成一項），
 * 或一個有目標時間的浮動事項。note 是沒完成時的說明。
 * parts 是做了幾個內容：任務暫停後選「下一個內容」繼續，每次多一個；同名的另一個任務或固定時段接著算同一個內容，不多算。
 * done 是這一項做完了：其中有一段完成過，而且沒有哪一段還在進行。
 * anyDone 是其中有一段完成過：後面那段還在進行時 done 是 false，但當天已經達標。
 * clocks 是算在這一項裡、已經結束的固定時段 id，用來加總時數。
 */
export interface HabitItem {
  ref: string;
  done: boolean;
  anyDone: boolean;
  parts: number;
  clocks: string[];
  note?: string;
}

/** 羅馬數字，例如 2 是 II、4 是 IV */
export function roman(n: number): string {
  const marks: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, m] of marks) for (; n >= v; n -= v) out += m;
  return out;
}

/**
 * 第 nth 個內容的名稱：第一個就是任務名稱，之後加上羅馬數字，例如「閱讀 II」。
 * 同名同類型算同一個內容（見 habitItems），所以換成下一個內容時名稱也要不同，兩個概念才不衝突
 */
export const contentLabel = (label: string, nth: number): string => (nth > 1 ? `${label} ${roman(nth)}` : label);

/** 一段任務紀錄是這個任務的第幾個內容：第一段是 1，之後每一段標了 part 的再多一個 */
export function contentOf(dk: string, e: Entry): number {
  const segs = entriesOf(dk, e.ref);
  return 1 + segs.slice(1, segs.indexOf(e) + 1).filter(x => x.part).length;
}

/** 一段紀錄要顯示的名稱：任務照第幾個內容加上羅馬數字，浮動事項照原名 */
export const entryName = (dk: string, e: Entry): string => (e.float ? e.label : contentLabel(e.label, contentOf(dk, e)));

/** 繼續一個任務時接著做的那個內容的名稱：目前做到的最後一個 */
export const currentContent = (dk: string, b: Block): string => contentLabel(b.label, partsOf(dk, b.id));

/** 換成下一個內容時的名稱 */
export const nextContent = (dk: string, b: Block): string => contentLabel(b.label, partsOf(dk, b.id) + 1);

/** 一個任務今天做了幾個內容：第一段算一個，之後每一段標了 part 的再多一個（第一段的標記不算，例如前面的段落被刪掉了） */
export const partsOf = (dk: string, ref: string): number => 1 + entriesOf(dk, ref).slice(1).filter(e => e.part).length;

/**
 * 一項做完了幾個內容。選「下一個內容」表示前一個做完了，所以任務還沒完成時，最後一個以外的內容都算完成：
 * 接著做第二個內容時是 1/2。
 */
export const doneParts = (i: HabitItem): number => (i.done ? i.parts : i.parts - 1);

/**
 * 今天每個習慣有哪些項目，依習慣分組。只列已經開始或已經能判斷的：
 *   任務：按過開始的。
 *   固定時段：開始時間到了的，結束時間到了就完成。
 *   有目標時間的浮動事項：按過開始的，或已經超過目標加寬限還沒開始的（沒完成）。
 *   沒有目標時間的浮動事項：按過開始的，結束了一段就算完成（按結束，或開始別的事時跟著結束），還在做的是進行中。
 *     開始與結束在同一分鐘的當成按錯，紀錄已經拿掉（見 close），所以不會算進去。
 * 名稱、類型都相同的任務與固定時段算同一個內容，併成一項，不管是任務和任務、固定和固定，還是任務和固定。
 * 例如早上和晚上各排一段「閱讀」，算一次；報告做到一半出門，到了不方便按繼續，先排成同名的固定時段，也算一次。
 */
export function habitItems(dk: string, now: Date): Map<string, HabitItem[]> {
  const out = new Map<string, HabitItem[]>();
  /** 同一個習慣裡同名同類型的那一項，key 是習慣、類型與名稱 */
  const byName = new Map<string, HabitItem>();
  /** 有一段還在進行的項目：任務還沒結束，或固定時段還沒到結束時間 */
  const busy = new Set<HabitItem>();
  const add = (habit: string | null, key: string, piece: { ref: string; done: boolean; running: boolean; parts: number; clock?: string; note?: string }) => {
    if (!habit) return;
    const k = `${habit}\n${key}`;
    let item = byName.get(k);
    if (!item) {
      item = { ref: piece.ref, done: false, anyDone: false, parts: piece.parts, clocks: [], note: piece.note };
      byName.set(k, item);
      out.set(habit, [...(out.get(habit) ?? []), item]);
    } else {
      // 接著做同一個內容：這一段的第一個內容和前面的是同一個
      item.parts += piece.parts - 1;
    }
    if (piece.done) item.anyDone = true;
    if (piece.running) busy.add(item);
    if (piece.clock) item.clocks.push(piece.clock);
  };
  const nameKey = (type: string, label: string) => `${type}\n${label.trim()}`;
  const day = parseKey(dk).getDay();
  const elapsed = elapsedMinutes(dk, now);

  const blocks = blocksFor(dk, day);
  const seen = new Set<string>();
  for (const e of logFor(dk)) {
    if (e.float || seen.has(e.ref)) continue;
    seen.add(e.ref);
    // 還在時間表上的照 statusOf（被打斷但做滿了也算完成），已經刪掉的只看紀錄
    const b = blocks.find(x => x.id === e.ref);
    const st = b ? statusOf(dk, b, now) : refStatus(dk, e.ref, now);
    add(habitOf(e), nameKey(e.type, b?.label ?? e.label), { ref: e.ref, done: st === 'done', running: st === 'running', parts: partsOf(dk, e.ref) });
  }
  for (const b of blocks) {
    if (!isClock(b) || toMin(b.start) > elapsed || isCanceled(dk, b)) continue;
    const over = toMin(b.end) <= elapsed;
    add(habitOf(b), nameKey(b.type, b.label), { ref: b.id, done: over, running: !over, parts: 1, clock: over ? b.id : undefined });
  }
  for (const f of floatsFor(day)) {
    if (!f.start) {
      const es = entriesOf(dk, f.id);
      if (!es.length) continue;
      const done = es.some(e => e.end);
      add(habitOf(f), `float\n${f.id}`, { ref: f.id, done, running: !done, parts: 1 });
      continue;
    }
    const verb = isWake(f) ? '起床' : '開始';
    const limit = toMin(f.start) + TARGET_GRACE;
    const at = isWake(f) ? wokeAt(dk, [f]) : entriesOf(dk, f.id)[0]?.start;
    // 浮動事項各自一項，不和同名的任務併
    if (at) {
      const done = toMin(at) <= limit;
      add(habitOf(f), `float\n${f.id}`, { ref: f.id, done, running: false, parts: 1, note: done ? undefined : `${at} ${verb}，目標 ${f.start}` });
    } else if (elapsed > limit) {
      add(habitOf(f), `float\n${f.id}`, { ref: f.id, done: false, running: false, parts: 1, note: `還沒${verb}，目標 ${f.start}` });
    }
  }
  for (const list of out.values()) for (const i of list) i.done = i.anyDone && !busy.has(i);
  return out;
}

/** 任務完成時勾選它的習慣：同一個習慣當天有任務做完就算達標，「本週」頁依這個累計 */
function autoCheck(dk: string, e: Entry): void {
  const habit = habitOf(e);
  if (habit) (data.checks[dk] ??= {})[habit] = true;
}

// 開始與結束

/**
 * 結束正在進行的紀錄，結束時間是 at（分鐘數），不早於它的開始。cut 表示被浮動事項打斷。
 * 開始與結束在同一分鐘、又不是被打斷的，當成按錯，整段拿掉。
 */
function close(dk: string, at: number, cut: boolean): void {
  const log = logFor(dk);
  const r = log.find(e => !e.end);
  if (!r) return;
  const end = Math.max(at, toMin(r.start));
  if (end === toMin(r.start) && !cut) {
    log.splice(log.indexOf(r), 1);
    return;
  }
  r.end = fmtTime(end);
  if (cut && !r.float) r.cut = true;
  if (!r.cut && !r.float) autoCheck(dk, r);
}

const push = (dk: string, e: Entry) => (data.log[dk] ??= []).push(e);

/**
 * 自動記的起床：起床是浮動事項的日子，沒按「起床」就開始別的事，起床記在那一刻。
 * 不知道盥洗準備花了多久，所以開始與結束是同一分鐘，時間表上只寫一個時間
 */
export const isAutoWake = (e: Entry): boolean => e.float === true && e.type === 'wake' && e.end === e.start;

/**
 * 開始或補記 ref 之前呼叫，at 是它的開始時間（分鐘數）：
 *   今天還沒有任何紀錄、也沒記過起床，就先記一筆自動的起床（見 isAutoWake）。
 *   已經有自動的起床，但補記的時間更早，起床跟著提早，起床一定是今天第一筆。
 * 開始的就是起床本身、這天的起床是固定時段，或舊的紀錄裡沒有起床（照第一筆推算，見 wokeAt），都不動
 */
function noteWake(dk: string, at: number, ref: string): void {
  const wake = floatsFor(parseKey(dk).getDay()).find(isWake);
  if (!wake || wake.id === ref) return;
  const log = (data.log[dk] ??= []);
  const mine = log.filter(e => e.ref === wake.id);
  if (!mine.length && !log.length) {
    log.push({ ref: wake.id, label: wake.label, type: wake.type, start: fmtTime(at), end: fmtTime(at), float: true });
  } else if (mine.length === 1 && isAutoWake(mine[0]) && at < toMin(mine[0].start)) {
    mine[0].start = mine[0].end = fmtTime(at);
    log.splice(log.indexOf(mine[0]), 1);
    log.unshift(mine[0]);
  }
}

/**
 * 開始（或繼續）一個任務。正在進行的紀錄記到現在。
 * part 是換成下一個內容（做完單元一，開始單元二），沒有的話是繼續同一個內容。
 */
export function startTask(dk: string, b: Block, now: Date, part = false): void {
  const m = elapsedMinutes(dk, now);
  close(dk, m, false);
  noteWake(dk, m, b.id);
  const e: Entry = { ref: b.id, label: b.label, type: b.type, start: fmtTime(m) };
  if (part && entriesOf(dk, b.id).length) e.part = true;
  push(dk, e);
  save();
}

/**
 * 忘了按開始時補記：從 at（分鐘數）開始記，現在還在進行。回傳不能補記的原因，可以的話是 null。
 *   要在現在之前，也要在前一段紀錄結束之後，不能和做過的重疊。
 *   落在固定時段裡，或中間有固定時段開始的不行：那段時間照時鐘是固定時段，要在調整時間表裡補記。
 */
export function lateStartProblem(dk: string, blocks: Block[], at: number, now: Date): string | null {
  const m = elapsedMinutes(dk, now);
  if (at > m) return `${fmtTime(at)} 還沒到，補記的開始時間要在現在之前。`;
  if (running(dk)) return '現在已經有正在進行的紀錄，先按結束再補記。';
  const lastEnd = Math.max(0, ...logFor(dk).map(e => toMin(e.end ?? e.start)));
  if (at < lastEnd) return `前一段紀錄到 ${fmtTime(lastEnd)} 才結束，補記的開始時間要在這之後。更早的請在調整時間表裡改。`;
  const during = fixedAt(dk, blocks, at);
  if (during) return `${fmtTime(at)} 是固定時段「${during.label}」，任務要在 ${during.end} 它結束後才能開始。`;
  const fixed = liveClocks(dk, blocks).find(b => toMin(b.start) > at && toMin(b.start) <= m);
  if (fixed) return `${fmtTime(at)} 到現在之間有固定時段「${fixed.label}」，請在調整時間表裡補記。`;
  return null;
}

/** 補記開始：從 at（分鐘數）開始記這個任務，現在還在進行。先用 lateStartProblem 檢查 */
export function startTaskAt(dk: string, b: Block, at: number): void {
  noteWake(dk, at, b.id);
  push(dk, { ref: b.id, label: b.label, type: b.type, start: fmtTime(at) });
  save();
}

/**
 * 「忘了按開始？」可以補記的浮動事項：還列著開始按鈕的（見 floatsLeft），
 * 加上還沒記過的起床。已經開始做別的事之後，起床不再列開始按鈕，但仍然可以補記。
 */
export function lateFloats(dk: string, floats: Float[]): Float[] {
  const left = floatsLeft(dk, floats);
  // 自動記的起床（見 isAutoWake）也能補記：實際起得比第一件事早的，照補的時間算
  const wake = floats.find(f => isWake(f) && entriesOf(dk, f.id).every(isAutoWake) && !left.includes(f));
  return wake ? [wake, ...left] : left;
}

/**
 * 補記浮動事項：從 at（分鐘數）開始，做滿預定長度就結束；碰到下一段紀錄或固定時段開始，就結束在那時。
 * 一直到現在都沒碰到，表示還在進行，end 是 undefined。不能補記時回傳原因。
 *   要在現在之前，不能落在做過的紀錄或固定時段裡。
 *   起床要早於今天第一筆紀錄。
 */
export function lateFloatSpan(dk: string, blocks: Block[], f: Float, at: number, now: Date): { end?: number } | string {
  const m = elapsedMinutes(dk, now);
  if (at > m) return `${fmtTime(at)} 還沒到，補記的開始時間要在現在之前。`;
  // 自動記的起床沒有長度，補記時不算擋在中間的紀錄；補記起床會取代它（見 startFloatAt）
  const log = logFor(dk).filter(e => !isAutoWake(e));
  if (isWake(f) && log.length && at >= toMin(log[0].start)) {
    return `今天第一筆紀錄是 ${log[0].start}，起床時間要在這之前。`;
  }
  const inside = log.find(e => toMin(e.start) <= at && at < (e.end ? toMin(e.end) : m));
  if (inside) return `${fmtTime(at)} 正在做「${entryName(dk, inside)}」，請換一個時間，或在調整時間表裡改。`;
  const fixed = fixedAt(dk, blocks, at);
  if (fixed) return `${fmtTime(at)} 是固定時段「${fixed.label}」，請換一個時間，或在調整時間表裡改。`;
  const later = [...log.map(e => toMin(e.start)), ...liveClocks(dk, blocks).map(b => toMin(b.start))].filter(t => t > at && t <= m);
  const stop = Math.min(at + f.minutes, ...later);
  return stop >= m && !later.length ? {} : { end: stop };
}

/** 補記浮動事項：照開始時間插進紀錄裡。end 沒有的話是還在進行。先用 lateFloatSpan 算出結束時間 */
export function startFloatAt(dk: string, f: Float, at: number, end?: number): void {
  if (isWake(f) && data.log[dk]) data.log[dk] = data.log[dk].filter(e => !(e.ref === f.id && isAutoWake(e)));
  else noteWake(dk, at, f.id);
  const log = (data.log[dk] ??= []);
  const e: Entry = { ref: f.id, label: f.label, type: f.type, start: fmtTime(at), float: true };
  if (end !== undefined) e.end = fmtTime(end);
  const k = log.findIndex(x => toMin(x.start) > at);
  log.splice(k < 0 ? log.length : k, 0, e);
  save();
}

/** 開始一個浮動事項。正在做的任務先中斷，之後可以繼續；正在做的浮動事項直接結束 */
export function startFloat(dk: string, f: Float, now: Date): void {
  const m = elapsedMinutes(dk, now);
  close(dk, m, true);
  noteWake(dk, m, f.id);
  push(dk, { ref: f.id, label: f.label, type: f.type, start: fmtTime(m), float: true });
  save();
}

/** 結束正在進行的紀錄。at 省略時是現在；「在預定時間結束」時傳入預定的結束時間 */
export function endRunning(dk: string, now: Date, at?: number): void {
  close(dk, at ?? elapsedMinutes(dk, now), false);
  save();
}

/**
 * 暫停正在做的任務：和被浮動事項打斷一樣記成中斷，之後「現在」區塊會出現「繼續」，還剩的長度照算。
 * 浮動事項沒有「繼續」，不能暫停，只能結束。
 */
export function pauseRunning(dk: string, now: Date): void {
  const r = running(dk);
  if (!r || r.float) return;
  close(dk, elapsedMinutes(dk, now), true);
  save();
}

/** 超過預定長度時回答「還在做」，這一段不再提醒 */
export function keepRunning(dk: string): void {
  const r = running(dk);
  if (!r) return;
  r.long = true;
  save();
}

/** 某一天的實際紀錄與習慣勾選的複本，用來復原「現在」區塊剛才的操作 */
export interface DaySnapshot {
  log?: Entry[];
  checks?: Record<string, boolean>;
}

export const snapshotDay = (dk: string): DaySnapshot =>
  structuredClone({ log: data.log[dk], checks: data.checks[dk] });

/** 把某一天換回 snapshotDay 時的樣子並存檔 */
export function restoreDay(dk: string, snap: DaySnapshot): void {
  const { log, checks } = structuredClone(snap);
  if (log) data.log[dk] = log;
  else delete data.log[dk];
  if (checks) data.checks[dk] = checks;
  else delete data.checks[dk];
  save();
}

/**
 * 調整時間表確認時，把這一天的實際紀錄整份換掉（entries 要依開始時間排好）。
 * 習慣的勾選跟著重新算：換掉前後牽涉到的習慣，當天有任務做完（按了結束、不是被打斷）就勾，沒有就拿掉。
 * 不存檔，由呼叫的人一起存。
 */
export function replaceLog(dk: string, entries: Entry[]): void {
  const before = logFor(dk);
  if (entries.length) data.log[dk] = entries;
  else delete data.log[dk];
  recheckHabits(dk, [...before, ...entries]);
}

/**
 * 重新算 touched 這些紀錄牽涉到的習慣：當天有任務做完（按了結束、不是被打斷）就勾，沒有就拿掉。
 * 紀錄被換掉、刪掉或重新打開時呼叫，其他習慣不動。
 */
function recheckHabits(dk: string, touched: Entry[]): void {
  const habits = new Set(touched.flatMap(e => (e.float ? [] : [habitOf(e)])).filter((h): h is string => h !== null));
  const log = logFor(dk);
  const checks = { ...data.checks[dk] };
  for (const h of habits) {
    if (log.some(e => !e.float && e.end && !e.cut && habitOf(e) === h)) checks[h] = true;
    else delete checks[h];
  }
  if (Object.keys(checks).length) data.checks[dk] = checks;
  else delete data.checks[dk];
}

/**
 * 正在進行的紀錄預定到幾點結束（分鐘數）：任務是開始時間加上還剩的長度，浮動事項是它的原定長度。
 */
export function plannedEnd(dk: string, e: Entry, blocks: Block[], floats: Float[]): number {
  const plan = e.float ? floats.find(f => f.id === e.ref) : blocks.find(b => b.id === e.ref);
  const left = !plan ? 0 : 'minutes' in plan ? plan.minutes : remainingOf(dk, plan);
  const end = toMin(e.start) + Math.max(left, 5);
  // 釘住結束的到時間就自動結束，預計結束不會晚過它
  return plan && 'mode' in plan && plan.mode === 'end' ? Math.max(toMin(e.start) + 1, Math.min(end, toMin(plan.end))) : end;
}

/**
 * 還在等自動開始的「釘住開始」時段：還沒有任何紀錄，恢復模式也沒取消。
 * 有了紀錄（自動開始過，或自己按了開始）就不再自動開始
 */
const waitingStarts = (dk: string, blocks: Block[]): Block[] =>
  blocks.filter(b => b.mode === 'start' && !isCanceled(dk, b) && !entriesOf(dk, b.id).length);

/**
 * 時間到了該自動開始的「釘住開始」時段：開始時間在 m 之前、就寢之前，而且今天的紀錄都在它開始之前結束
 * （中間已經記了別的事，表示那時在做別的，不從那時補）。有好幾個時取最早的
 */
function dueStart(dk: string, blocks: Block[], m: number): Block | undefined {
  const last = Math.max(0, ...logFor(dk).map(e => toMin(e.end ?? e.start)));
  return waitingStarts(dk, blocks)
    .filter(b => toMin(b.start) <= m && toMin(b.start) < sleepOn(dk) && last <= toMin(b.start))
    .sort((a, b) => toMin(a.start) - toMin(b.start))[0];
}

/**
 * 照時鐘走的部分，畫面重畫前呼叫，有改動就存檔。回傳有沒有改動。從早到晚一件一件處理：
 *   正在進行的紀錄碰到固定時段或「釘住開始」的時段開始（或就寢），就在那個時間自動結束。恢復模式取消的不算。
 *   「釘住結束」的任務做到它的結束時間，自動結束，算完成。
 *   沒有在做事時，「釘住開始」的時段時間到了就自動開始，從它的開始時間記起；沒按結束就一直記，碰到上面的情形才停。
 */
export function settle(dk: string, blocks: Block[], now: Date): boolean {
  const m = elapsedMinutes(dk, now);
  const sleep = sleepOn(dk);
  let changed = false;
  // 每一輪不是開始一段就是結束一段，時段有限，不會一直轉；上限只是保險
  for (let guard = 0; guard < 100; guard++) {
    const r = running(dk);
    if (!r) {
      const due = dueStart(dk, blocks, Math.min(m, sleep));
      if (!due) break;
      noteWake(dk, toMin(due.start), due.id);
      push(dk, { ref: due.id, label: due.label, type: due.type, start: due.start });
      changed = true;
      continue;
    }
    const s = toMin(r.start);
    const plan = r.float ? undefined : blocks.find(b => b.id === r.ref);
    const starts = [...liveClocks(dk, blocks), ...waitingStarts(dk, blocks).filter(b => b.id !== r.ref)].map(b => toMin(b.start));
    const stops = starts.filter(t => t > s && t <= m);
    const own = plan?.mode === 'end' && toMin(plan.end) > s && toMin(plan.end) <= m ? toMin(plan.end) : undefined;
    if (own !== undefined) stops.push(own);
    if (m >= sleep) stops.push(sleep);
    if (!stops.length) break;
    // 不是自己按的結束：做到釘住的結束時間算完成；其他的做滿了算完成，沒做滿記成中斷，之後還能繼續
    const at = Math.min(...stops);
    close(dk, at, !!plan && at !== own && !isFull(dk, plan, at - s));
    changed = true;
  }
  if (changed) save();
  return changed;
}
