import { BUILTIN_TYPES } from './config/kinds';
import { DAY_NAMES, DEFAULT_SLEEP_TIME, DEFAULT_TEMPLATE, DEFAULT_THEMES } from './config/schedule';
import { applySleepTimes, parseTimeInput } from './lib/blocks';
import {
  addDraftColor, addDraftHabit, addDraftPreset, dayStartDirty, loadDraftPreset, addDraftQuestion, addDraftStage, addDraftType, checkSettingsDraft, commitSettingsDraft, dayDraft, habitUsers,
  isSettingsDirty, moveDraftHabit, moveDraftQuestion, moveDraftStage, pushUndo, questionsToSave, reassignStage, stageUsers, typesToSave,
  typeUsers, undo,
} from './lib/settings-draft';
import { data, saveSettings, settings } from './lib/store';
import {
  addRow, copyRowsFrom, draftSleepMin, moveTemplateRow, removeRow, replaceRows, resizeTemplateRow, setPin, setRepeat, setRow, sortRows, spanOf, stripRows, type ActRow,
} from './lib/template-draft';
import { initListDrag } from './list-drag';

/** 切換釘子後念的一句：現在這個時段怎麼走 */
const PIN_SAY = {
  clock: '現在是固定時段，照時鐘開始與結束。',
  start: '時間到自動開始，按結束才結束。',
  end: '按開始才開始，時間到自動結束。',
  press: '現在是任務，按開始才開始，按結束才結束。',
} as const;
import { presetNameProblem } from './lib/presets';
import type { Preset } from './types';
import { reducedMotion, shake } from './lib/motion';
import { clockMin, currentTime, dayEndMin, dayStartMin, fmtTime, logicalDay, setDayStart, toMin } from './lib/time';
import { currentRoute, state, type FoldKey } from './state';
import { currentPreset, currentSettingsDraft, currentTemplateDraft, stripFrom } from './views/settings';

// 設定頁的事件：選星期、改欄位、新增、刪除、還原、複製、先後階段、類型、習慣、回顧問題、儲存與復原。main.ts 只負責呼叫 initSettingsPage。
// 所有改動先進整份設定的草稿（state.sdraft），按一次儲存全部寫進設定檔。每一步改動前記一份快照，可以復原。
// 訊息都寫在貼在視窗底部的儲存列（#set-msg、#set-error），捲到哪裡都看得到。

interface PageTools {
  render: () => void;
  setMessage: (id: string, text: string, isError?: boolean) => void;
  focusStill: (el: HTMLElement) => void;
}

const dayName = (day: number) => `週${DAY_NAMES[day]}`;
const nameOf = (r: Pick<ActRow, 'label'> | undefined) => r?.label.trim() || '未命名';

/** 有沒儲存的變更時先問；回傳 false 表示使用者想留下來。離開後草稿丟掉 */
export function leaveTemplateDraft(): boolean {
  const sd = state.sdraft;
  if (sd && isSettingsDirty(sd) && !confirm('設定還沒儲存，離開會放棄這些變更。要離開嗎？')) return false;
  state.sdraft = null;
  return true;
}

export const hasTemplateChanges = (): boolean => !!state.sdraft && isSettingsDirty(state.sdraft);

/** 有回答的回顧問題 id（任何一週）。刪掉的問題有回答才留著，見 questionsToSave */
const answeredIds = (): Set<string> =>
  new Set(Object.values(data.reviews).flatMap(week => Object.keys(week).filter(id => week[id]?.trim())));

/** 紀錄（調整過的時間表、暫待區、實際紀錄）用到的類型 id。刪掉的類型有用到才留著，見 typesToSave */
const usedTypeIds = (): Set<string> =>
  new Set([
    ...Object.values(data.schedules).flat().map(b => b.type),
    ...Object.values(data.pending).flat().map(b => b.type),
    ...Object.values(data.log).flat().map(e => e.type),
  ]);

/**
 * 換成新的分界點後會跨過分界點的紀錄（例如分界點改成 04:00 時 03:00–05:00 的一段）：結束會變成比開始早，讀進來時會被丟掉。
 * 特殊日範本也一樣，活動結束超過一天的結尾就讀不進來。
 * 回傳第一筆的說明與總筆數，沒有就是 null。檢查完換回原本的分界點
 */
function crossingRecords(start: string, presets: Preset[]): { first: string; count: number } | null {
  const prev = dayStartMin();
  setDayStart(clockMin(start));
  try {
    let first = '';
    let count = 0;
    const check = (dk: string, items: { label: string; start: string; end?: string }[]) => {
      for (const x of items) {
        if (!x.end || toMin(x.end) >= toMin(x.start)) continue;
        count++;
        first ||= `${dk} 的「${x.label}」${x.start}–${x.end}`;
      }
    };
    for (const [dk, list] of Object.entries(data.log)) check(dk, list);
    for (const [dk, list] of Object.entries(data.schedules)) check(dk, list);
    for (const [dk, list] of Object.entries(data.pending)) check(dk, list);
    for (const p of presets) {
      for (const a of p.acts) {
        if (a.mode === 'float' || !a.start || toMin(a.start) + a.minutes <= dayEndMin()) continue;
        count++;
        first ||= `特殊日範本「${p.name}」的「${a.label}」${a.start} 起`;
      }
    }
    return count ? { first, count } : null;
  } finally {
    setDayStart(prev);
  }
}

/** 回答過這一題的有幾週 */
const answeredWeeks = (id: string): number => Object.values(data.reviews).filter(week => week[id]?.trim()).length;

/** 改動前呼叫：記下現在的樣子，之後可以復原 */
const remember = () => pushUndo(currentSettingsDraft());

export function initSettingsPage(main: HTMLElement, { render, setMessage, focusStill }: PageTools): void {
  const focusId = (id: string) => {
    const el = document.getElementById(id);
    if (el && main.contains(el)) focusStill(el);
    return !!el;
  };
  /** 把焦點放到填錯的欄位，並讓它搖一下 */
  const focusBad = (id: string) => {
    const el = document.getElementById(id);
    if (!el || !main.contains(el)) return;
    focusStill(el);
    shake(el);
  };
  const say = (text: string) => setMessage('set-msg', text);
  const fail = (text: string) => setMessage('set-error', text, true);

  main.addEventListener('click', e => {
    if (currentRoute() !== 'settings') return;
    const t = e.target as HTMLElement;
    const dayBtn = t.closest<HTMLElement>('[data-set-day]');
    const presetBtn = t.closest<HTMLElement>('[data-set-preset]');
    const act = t.closest<HTMLElement>('[data-set-act]');
    const stageAct = t.closest<HTMLElement>('[data-stage-act]');
    const quesAct = t.closest<HTMLElement>('[data-ques-act]');
    const typeAct = t.closest<HTMLElement>('[data-type-act]');
    const habitAct = t.closest<HTMLElement>('[data-habit-act]');
    const presetAct = t.closest<HTMLElement>('[data-preset-act]');
    const foldBtn = t.closest<HTMLElement>('[data-fold]');
    if (foldBtn) {
      // 標題按鈕還是同一個元素，重畫後焦點留在它上面
      const key = foldBtn.dataset.fold as FoldKey;
      state.setOpen[key] = !state.setOpen[key];
      render();
      // 從貼在頂端的標題收起時，內容一收，這一節可能已經在視窗上面：捲回這一節的標題，接著往下看
      const sec = foldBtn.closest('.fold');
      if (!state.setOpen[key] && sec && sec.getBoundingClientRect().top < 0) sec.scrollIntoView({ block: 'start' });
      return;
    }
    const seg = t.closest<HTMLElement>('.set-strip [data-seg]');
    if (seg) {
      const at = rowAt(Number(seg.dataset.seg));
      return at === undefined ? undefined : gotoRow(at);
    }
    if (stageAct) return handleStage(stageAct.dataset.stageAct!, Number(stageAct.dataset.k));
    if (quesAct) return handleQuestion(quesAct.dataset.quesAct!, Number(quesAct.dataset.k));
    if (typeAct) return handleType(typeAct.dataset.typeAct!, Number(typeAct.dataset.k));
    if (habitAct) return handleHabit(habitAct.dataset.habitAct!, Number(habitAct.dataset.k));
    if (presetAct) return handlePreset(presetAct.dataset.presetAct!, Number(presetAct.dataset.k));
    if (dayBtn) {
      // 換星期不會丟掉改到一半的內容，所以不用問
      const day = Number(dayBtn.dataset.setDay);
      if (day === state.setDay && !state.setPreset) return;
      state.setDay = day;
      state.setPreset = null;
      state.copyFrom = null;
      render();
      focusStill(dayBtn);
      return;
    }
    if (presetBtn) {
      // 換到特殊日範本，和換星期一樣不會丟掉改到一半的內容
      if (state.setPreset === presetBtn.dataset.setPreset) return;
      state.setPreset = presetBtn.dataset.setPreset!;
      render();
      focusStill(presetBtn);
      return;
    }
    if (act) handleAct(act.dataset.setAct!, Number(act.dataset.i));
  });

  function handleAct(act: string, i: number) {
    const sd = currentSettingsDraft();
    const d = currentTemplateDraft();
    switch (act) {
      case 'add': {
        remember();
        const at = addRow(d, stripFrom(d), draftSleepMin(d));
        const row = d.rows[at];
        render();
        say(row.start
          ? `已在 ${row.start} 新增一個 ${row.minutes} 分鐘的任務，可以在時間條上拖到想要的時間。請填名稱並選類型。`
          : '已新增一個任務，這一天沒有空白了，請自己填開始時間。請填名稱並選類型。');
        focusId(`s${at}-label`);
        break;
      }
      case 'pin-start':
      case 'pin-end': {
        remember();
        const which = act === 'pin-start' ? 'start' : 'end';
        const mode = setPin(d, i, which);
        if (!mode) return;
        render();
        const pinned = which === 'start' ? mode === 'clock' || mode === 'start' : mode === 'clock' || mode === 'end';
        say(`「${nameOf(d.rows[i])}」${pinned ? '釘住' : '拔掉'}${which === 'start' ? '開始' : '結束'}，${PIN_SAY[mode as keyof typeof PIN_SAY]}按儲存後才會生效。`);
        focusStill(main.querySelector<HTMLElement>(`[data-set-act="${act}"][data-i="${i}"]`)!);
        break;
      }
      case 'delete': {
        remember();
        const row = removeRow(d, i);
        render();
        say(`已刪除「${nameOf(row)}」，按儲存後才會生效，按「復原上一步」可以救回來。`);
        // 同一個位置換成下一個活動；刪的是最後一個就放在新增鈕
        focusId(`s${i}-label`) || focusId(`s${i - 1}-label`) || focusStill(main.querySelector<HTMLElement>('[data-set-act="add"]')!);
        break;
      }
      case 'default':
        if (d.preset) return;
        remember();
        replaceRows(d, DEFAULT_TEMPLATE[d.day]);
        d.sleep = DEFAULT_SLEEP_TIME;
        d.theme = DEFAULT_THEMES[d.day] ?? '';
        render();
        say(`已把${dayName(d.day)}換成預設的時段、主題與就寢時間 ${DEFAULT_SLEEP_TIME}，按儲存後才會生效。`);
        break;
      case 'undo': {
        if (!undo(sd)) {
          say('沒有可以復原的步驟。');
          break;
        }
        render();
        say('已復原上一步。');
        // 沒有更早的步驟時復原鈕會停用，焦點改放到儲存
        const btn = main.querySelector<HTMLButtonElement>('[data-set-act="undo"]');
        focusStill(btn && !btn.disabled ? btn : main.querySelector<HTMLElement>('[data-set-act="save"]')!);
        break;
      }
      case 'revert':
        if (!isSettingsDirty(sd)) {
          say('沒有要取消的變更。');
          break;
        }
        if (!confirm('要放棄所有還沒儲存的變更嗎？')) return;
        state.sdraft = null;
        render();
        say('已取消所有變更，回到儲存過的樣子。');
        // 沒有變更了，取消鈕會停用，焦點改放到儲存
        focusStill(main.querySelector<HTMLElement>('[data-set-act="save"]')!);
        break;
      case 'save':
        save();
        break;
      case 'copy': {
        const from = state.copyFrom ?? state.setDay;
        const days = state.copyTo.filter(day => day !== from);
        if (!days.length) return fail('請先勾選要複製到哪幾天。');
        const names = days.map(dayName).join('、');
        if (!confirm(`${names}原本的時段、就寢時間與主題會換成${dayName(from)}的（按儲存後才生效）。確定要複製嗎？`)) return;
        remember();
        const src = dayDraft(sd, from, settings.template);
        for (const day of days) copyRowsFrom(dayDraft(sd, day, settings.template), src);
        state.copyTo = [];
        render();
        say(`已把${dayName(from)}複製到${names}，按儲存後才會生效。`);
        focusId('copy-from');
        break;
      }
    }
  }

  /** 儲存：檢查所有改過的日子，有問題就換到那一天並把焦點放到要修的欄位 */
  function save() {
    const sd = currentSettingsDraft();
    if (!isSettingsDirty(sd)) return say('沒有要儲存的變更。');
    const bad = checkSettingsDraft(sd, settings.template);
    // 改了一天的開始時，問題可能出在沒改過的日子，訊息說明是照新的分界點檢查的
    const because = dayStartDirty(sd) ? '照新的一天開始時間，' : '';
    if (bad && 'dayStart' in bad) {
      state.setOpen.day = true;
      render();
      fail(bad.dayStart);
      focusBad('set-day-start');
      return;
    }
    const crossing = !bad && dayStartDirty(sd) ? crossingRecords(parseTimeInput(sd.dayStart)!, sd.presets) : null;
    if (crossing) {
      state.setOpen.day = true;
      render();
      fail(`有 ${crossing.count} 筆紀錄或特殊日範本的時段跨過 ${parseTimeInput(sd.dayStart)}（例如 ${crossing.first}），換成這個時間會讀不到。請換一個時間。`);
      focusBad('set-day-start');
      return;
    }
    if (bad && 'preset' in bad) {
      state.setOpen.template = true;
      state.setPreset = bad.preset;
      render();
      const d = currentTemplateDraft();
      const rows = new Set(d.problems.map(p => p.index)).size;
      fail(`${because}特殊日範本「${currentPreset()?.name ?? ''}」有 ${rows} 個時段需要修正，原因已標在欄位下面。`);
      const p = d.problems[0];
      focusBad(`s${p.index}-${p.field}`);
      return;
    }
    if (bad?.sleep) {
      state.setOpen.template = true;
      state.setDay = bad.day;
      state.setPreset = null;
      render();
      fail(`${because}${dayName(bad.day)}的${bad.sleep}`);
      focusBad('set-sleep');
      return;
    }
    if (bad) {
      state.setOpen.template = true;
      state.setDay = bad.day;
      state.setPreset = null;
      render();
      const d = currentTemplateDraft();
      const rows = new Set(d.problems.map(p => p.index)).size;
      fail(`${because}${dayName(bad.day)}有 ${rows} 個時段需要修正，原因已標在欄位下面。`);
      const p = d.problems[0];
      focusBad(`s${p.index}-${p.field}`);
      return;
    }
    // 類型要在 commit 前算：commit 之後草稿就當成存好的樣子
    const types = typesToSave(sd, settings.types, usedTypeIds());
    const { days, stages, sleep, themes, habits, colors, dayStart, presets } = commitSettingsDraft(sd);
    // 分界點先換：之後的就寢時間與今天是哪一天都照它算
    settings.dayStart = dayStart;
    setDayStart(clockMin(dayStart));
    if (state.followToday) state.selDate = logicalDay(currentTime());
    for (const [day, acts] of Object.entries(days)) settings.template[Number(day)] = acts;
    settings.stages = stages;
    settings.sleep = sleep;
    settings.themes = themes;
    settings.presets = presets;
    settings.questions = questionsToSave(sd, settings.questions, answeredIds());
    settings.habits = habits;
    // 沒有類型在用的自訂色不留（包括刪掉、但紀錄還用到的類型）
    settings.colors = colors.filter(c => types.some(t => t.color === c.id));
    settings.types = types;
    applySleepTimes(sleep);
    saveSettings();
    render();
    say('已儲存設定。');
  }

  // 一天的開始：打字時只記文字，離開欄位才統一寫成 04:00 的樣子並重畫。按儲存才生效
  const onDayStart = (e: Event) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== 'set-day-start' || currentRoute() !== 'settings') return;
    const sd = currentSettingsDraft();
    sd.dayStart = e.type === 'change' ? (parseTimeInput(t.value) ?? t.value) : t.value;
    if (e.type === 'change') render();
  };
  main.addEventListener('input', onDayStart);
  main.addEventListener('change', onDayStart);

  // 就寢時間：打字時只記文字，離開欄位才統一寫成 23:30 的樣子並重畫（時間條的右端跟著變）
  const onSleep = (e: Event) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== 'set-sleep' || currentRoute() !== 'settings') return;
    const d = currentTemplateDraft();
    d.sleep = e.type === 'change' ? (parseTimeInput(t.value) ?? t.value) : t.value;
    if (e.type === 'change') render();
  };
  main.addEventListener('input', onSleep);
  main.addEventListener('change', onSleep);

  // 主題：打字時只記文字，不重畫；離開欄位時重畫，更新「未儲存」的標示
  const onTheme = (e: Event) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== 'set-theme' || currentRoute() !== 'settings') return;
    currentTemplateDraft().theme = t.value;
    if (e.type === 'change') render();
  };
  main.addEventListener('input', onTheme);
  main.addEventListener('change', onTheme);

  // 欄位輸入：改草稿並重畫，開始時間或種類改完再照時間重排（見 resort）
  const onField = (e: Event) => {
    const t = e.target as HTMLInputElement;
    const field = t.dataset.sf as keyof Omit<ActRow, 'id'> | undefined;
    if (!field || currentRoute() !== 'settings' || !state.sdraft) return;
    const d = currentTemplateDraft();
    const i = Number(t.dataset.i);
    if (field === 'repeat') {
      if (e.type !== 'change') return;
      setRepeat(d, i, t.checked);
      return render();
    }
    setRow(d, i, field, t.value);
    // 改成浮動事項時先選最後一個階段（整天都會列出），之後可以再改
    const row = d.rows[i];
    if (field === 'mode' && row?.mode === 'float' && !row.stage) row.stage = state.sdraft.stages.at(-1)?.id ?? '';
    // 開始時間改完統一寫成 10:30 的樣子（打 1030 也可以）
    if (e.type === 'change' && field === 'start' && row) row.start = parseTimeInput(row.start) ?? row.start;
    // 輸入時就重畫：時間條、卡片標題與重疊跟著變。欄位用 live() 綁定，打字不會被打斷
    render();
    // 開始時間或種類改完（離開欄位）才照時間重排，等焦點移到下一個欄位後再排，焦點跟著原本那一列走
    if (e.type === 'change' && (field === 'start' || field === 'mode') && row) {
      setTimeout(() => resort(row.id), 0);
    }
  };
  main.addEventListener('input', onField);
  main.addEventListener('change', onField);

  // 開始改一個欄位前記一份快照：一個欄位從進去到離開算一步復原
  main.addEventListener('focusin', e => {
    const t = e.target as HTMLElement;
    if (currentRoute() !== 'settings') return;
    const d = t.dataset;
    const keys = ['sf', 'stageLabel', 'stageOrder', 'quesText', 'quesOrder', 'typeLabel', 'typeColor', 'typeHabit', 'typeTask', 'typeWeek', 'typePick', 'habitName', 'habitTarget', 'habitOrder', 'presetName'];
    if (keys.some(k => d[k] !== undefined) || t.id === 'set-sleep' || t.id === 'set-theme' || t.id === 'set-day-start') {
      remember();
    }
  });

  afterEdit = (id: string) => {
    const d = currentTemplateDraft();
    sortRows(d);
    render();
    const seg = document.getElementById(`seg-${id}`);
    if (seg) focusStill(seg);
  };

  /** 跳到清單裡第 i 列的名稱欄（從時間條點過來），捲動有動畫 */
  function gotoRow(i: number) {
    const el = main.querySelector<HTMLElement>(`#s${i}-label`);
    if (!el) return;
    el.closest('.act-row')?.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
    el.focus({ preventScroll: true });
  }

  // 時間條的鍵盤操作：和調整時間表一樣，左右鍵 5 分鐘、Page Up／Page Down 30 分鐘、Shift 加左右鍵改長度；Enter 跳到那一列
  const KEY_STEP: Record<string, number> = { ArrowLeft: -5, ArrowRight: 5, PageUp: -30, PageDown: 30 };
  main.addEventListener('keydown', e => {
    const t = e.target as HTMLElement;
    if (currentRoute() !== 'settings' || !t.matches('.set-strip [data-seg]') || !state.sdraft) return;
    const i = rowAt(Number(t.dataset.seg));
    if (i === undefined) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      return gotoRow(i);
    }
    const d = currentTemplateDraft();
    const step = KEY_STEP[e.key];
    const sp = d.rows[i] && spanOf(d.rows[i]);
    if (step === undefined || !sp) return;
    e.preventDefault();
    remember();
    const resize = e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight');
    const sleep = draftSleepMin(d);
    if (resize) resizeTemplateRow(d, i, sp.end + step, sleep);
    else moveTemplateRow(d, i, sp.start + step, stripLo(), sleep);
    afterStripEdit(d.rows[i].id);
  });

  /** 照時間重排清單；moved 是剛改時間的那一列，它換了位置就播報 */
  function resort(moved: string) {
    if (!state.sdraft || currentRoute() !== 'settings') return;
    const d = currentTemplateDraft();
    const active = document.activeElement as HTMLElement | null;
    const inRow = active?.dataset.i !== undefined && active.closest('.act-row');
    const keepId = inRow ? d.rows[Number(active!.dataset.i)]?.id : undefined;
    const keepField = active?.dataset.sf;
    const keepAct = active?.dataset.setAct;
    if (!sortRows(d)) return;
    render();
    const at = d.rows.findIndex(r => r.id === moved);
    if (at >= 0) say(`清單已照時間重排，「${nameOf(d.rows[at])}」現在是第 ${at + 1} 個。`);
    if (keepId) {
      const k = d.rows.findIndex(r => r.id === keepId);
      const btn = keepAct && main.querySelector<HTMLElement>(`[data-set-act="${keepAct}"][data-i="${k}"]`);
      if (btn) focusStill(btn);
      else focusId(keepField ? `s${k}-${keepField}` : `s${k}-label`);
    }
  }

  // 複製的來源與勾選記在 state，重畫時才留得住（來源換了，勾選框要跟著停用來源那天）
  main.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (currentRoute() !== 'settings') return;
    if (t.id === 'copy-from') {
      state.copyFrom = Number(t.value);
      render();
      focusId('copy-from');
    } else if (t.dataset.copyDay !== undefined) {
      const day = Number(t.dataset.copyDay);
      state.copyTo = t.checked ? [...state.copyTo, day] : state.copyTo.filter(x => x !== day);
    }
  });

  /** 先後階段的新增與刪除。和活動一樣先進草稿，按儲存才生效 */
  function handleStage(act: string, k: number) {
    const sd = currentSettingsDraft();
    const stages = sd.stages;
    if (act === 'add') {
      remember();
      const s = addDraftStage(sd);
      render();
      say(`已新增第 ${stages.length} 階段「${s.label}」，可以直接改名稱。`);
      focusId(`st-${s.id}-label`);
    } else if (act === 'delete') {
      const s = stages[k];
      if (!s) return;
      if (stages.length === 1) return fail('至少要留一個階段。');
      const users = stageUsers(sd, settings.template, s.id);
      // 還有活動在用：改到前一個階段（刪的是第一個就改到下一個），問過再做
      const to = stages[k - 1] ?? stages[k + 1];
      if (users.length && !confirm(`「${s.label}」還有 ${users.join('、')} 在用。要把它們改到「${to.label}」，再刪除這個階段嗎？`)) return;
      remember();
      if (users.length) reassignStage(sd, settings.template, s.id, to.id);
      stages.splice(k, 1);
      render();
      say(`已刪除階段「${s.label}」${users.length ? `，原本用它的 ${users.length} 個時段改到「${to.label}」` : ''}。按儲存後才會生效。`);
      const next = stages[Math.min(k, stages.length - 1)];
      focusId(`st-${next.id}-label`);
    }
  }

  /** 回顧問題的新增與刪除。先進草稿，按儲存才生效；刪掉的問題有回答的話，舊的週回顧照樣看得到 */
  function handleQuestion(act: string, k: number) {
    const sd = currentSettingsDraft();
    const list = sd.questions;
    if (act === 'add') {
      remember();
      const q = addDraftQuestion(sd);
      render();
      say('已在最上面新增一題，請把題目改成想問的問題，拖把手可以換位置。按儲存後才會生效。');
      focusId(`qu-${q.id}-text`);
    } else if (act === 'delete') {
      const q = list[k];
      if (!q) return;
      remember();
      list.splice(k, 1);
      render();
      const weeks = answeredWeeks(q.id);
      say(`已刪除第 ${k + 1} 題「${q.text}」${weeks ? `，回答過的 ${weeks} 週照樣看得到` : ''}。按儲存後才會生效，按「復原上一步」可以救回來。`);
      // 同一個位置換成下一題；刪的是最後一題就放在前一題，都沒有了放在新增鈕
      const next = list[Math.min(k, list.length - 1)];
      if (!next || !focusId(`qu-${next.id}-text`)) focusStill(main.querySelector<HTMLElement>('[data-ques-act="add"]')!);
    }
  }

  // 回顧問題的題目與順序：題目打完離開欄位才改（空白就退回原本的題目），順序選了就移動
  main.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (currentRoute() !== 'settings' || !state.sdraft) return;
    const list = state.sdraft.questions;
    if (t.dataset.quesText !== undefined) {
      const q = list[Number(t.dataset.quesText)];
      if (!q) return;
      const text = t.value.trim();
      if (!text) {
        t.value = q.text;
        shake(t);
        return fail('題目不能空白，已退回原本的題目。要拿掉這一題請按刪除。');
      }
      q.text = text;
      render();
    } else if (t.dataset.quesOrder !== undefined) {
      const from = Number(t.dataset.quesOrder);
      const q = list[from];
      if (!q) return;
      moveDraftQuestion(state.sdraft, from, Number(t.value));
      render();
      say(`「${q.text}」移到第 ${list.indexOf(q) + 1} 題。按儲存後才會生效。`);
      focusId(`qu-${q.id}-order`);
    }
  });

  /** 類型的新增與刪除。先進草稿，按儲存才生效；每週範本還在用的不能刪，紀錄用到的照樣顯示 */
  function handleType(act: string, k: number) {
    const sd = currentSettingsDraft();
    const list = sd.types;
    if (act === 'add') {
      remember();
      const ty = addDraftType(sd);
      render();
      say(`已在最上面新增類型「${ty.label}」，可以直接改名稱、選底色與習慣。按儲存後才會生效。`);
      focusId(`ty-${ty.id}-label`);
    } else if (act === 'delete') {
      const ty = list[k];
      if (!ty || BUILTIN_TYPES.has(ty.id)) return;
      const users = typeUsers(sd, settings.template, ty.id);
      if (users.length) return fail(`「${ty.label}」還有 ${users.join('、')} 在用，先把它們改成別的類型再刪除。`);
      remember();
      list.splice(k, 1);
      render();
      say(`已刪除類型「${ty.label}」，以前的紀錄照樣顯示。按儲存後才會生效，按「復原上一步」可以救回來。`);
      const next = list[Math.min(k, list.length - 1)];
      if (!next || !focusId(`ty-${next.id}-label`)) focusStill(main.querySelector<HTMLElement>('[data-type-act="add"]')!);
    }
  }

  // 類型色塊最後的「+」：調色盤挑好（關掉調色盤時才觸發 change）就新增成自訂色，套用到這個類型
  main.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (currentRoute() !== 'settings' || !state.sdraft || t.dataset.typePick === undefined) return;
    const sd = state.sdraft;
    const ty = sd.types[Number(t.dataset.typePick)];
    if (!ty) return;
    remember();
    const { color } = addDraftColor(sd, t.value);
    ty.color = color.id;
    render();
    const changed = color.light !== t.value.toLowerCase();
    say(`「${ty.label}」改用挑的顏色${changed ? '，為了讓字看得清楚，亮度調整過' : ''}。深色模式會自動換成較深的版本。按儲存後才會生效。`);
    // 焦點移到剛選中的色塊上
    const radio = main.querySelector<HTMLElement>(`input[name="ty-${ty.id}-color"][value="${color.id}"]`);
    if (radio) focusStill(radio);
  });

  /** 習慣的新增與刪除。刪掉的習慣，原本算它的類型改成不算習慣，問過再做 */
  function handleHabit(act: string, k: number) {
    const sd = currentSettingsDraft();
    const list = sd.habits;
    if (act === 'add') {
      remember();
      const h = addDraftHabit(sd);
      render();
      say(`已在最上面新增習慣「${h.name}」，可以直接改名稱與每週目標，再到「類型」選哪些類型算這個習慣。按儲存後才會生效。`);
      focusId(`hb-${h.id}-name`);
    } else if (act === 'delete') {
      const h = list[k];
      if (!h) return;
      const users = habitUsers(sd, h.id);
      if (users.length && !confirm(`類型 ${users.join('、')} 算「${h.name}」。刪除後這些類型不再算任何習慣，要刪除嗎？`)) return;
      remember();
      list.splice(k, 1);
      for (const ty of sd.types) if (ty.habit === h.id) delete ty.habit;
      render();
      say(`已刪除習慣「${h.name}」${users.length ? `，${users.join('、')} 改成不算習慣` : ''}。按儲存後才會生效，按「復原上一步」可以救回來。`);
      const next = list[Math.min(k, list.length - 1)];
      if (!next || !focusId(`hb-${next.id}-name`)) focusStill(main.querySelector<HTMLElement>('[data-habit-act="add"]')!);
    }
  }

  /** 特殊日範本：把正在編輯的星期存成範本、載入到正在編輯的星期、刪除。都要按儲存才生效 */
  function handlePreset(act: string, k: number) {
    const sd = currentSettingsDraft();
    const day = state.setDay;
    if (act === 'add') {
      const base = main.querySelector<HTMLSelectElement>('#preset-base')?.value ?? '';
      remember();
      const p = addDraftPreset(sd, base === '' ? null : Number(base), settings.template);
      // 新增完直接在上面的時間條編輯它
      state.setPreset = p.id;
      state.setOpen.template = true;
      render();
      say(`已新增特殊日範本「${p.name}」${base === '' ? '' : `，時段先照週${DAY_NAMES[Number(base)]}複製一份`}。上面的時間條換成編輯它，名稱可以在這裡改。按儲存後才會生效。`);
      focusId(`ps-${p.id}-name`);
      return;
    }
    const p = sd.presets[k];
    if (!p) return;
    if (act === 'edit') {
      state.setPreset = p.id;
      state.setOpen.template = true;
      render();
      say(`上面的時間條換成編輯特殊日範本「${p.name}」。`);
      focusStill(main.querySelector<HTMLElement>(`[data-set-preset="${p.id}"]`)!);
    } else if (act === 'load') {
      if (!confirm(`${dayName(day)}原本的時段會換成特殊日範本「${p.name}」的（就寢時間與主題不變，按儲存後才生效）。確定要載入嗎？`)) return;
      remember();
      loadDraftPreset(sd, day, settings.template, p);
      // 載入後換到那個星期，看得到結果
      state.setPreset = null;
      render();
      say(`已把特殊日範本「${p.name}」載入到${dayName(day)}，按儲存後才會生效。`);
    } else if (act === 'delete') {
      remember();
      sd.presets.splice(k, 1);
      if (state.setPreset === p.id) state.setPreset = null;
      render();
      say(`已刪除特殊日範本「${p.name}」。按儲存後才會生效，按「復原上一步」可以救回來。`);
      const next = sd.presets[Math.min(k, sd.presets.length - 1)];
      if (!next || !focusId(`ps-${next.id}-name`)) focusStill(main.querySelector<HTMLElement>('[data-preset-act="add"]')!);
    }
  }

  // 範本的名稱：打完離開欄位才改，空白或同名就退回原本的名稱
  main.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (currentRoute() !== 'settings' || !state.sdraft || t.dataset.presetName === undefined) return;
    const list = state.sdraft.presets;
    const p = list[Number(t.dataset.presetName)];
    if (!p) return;
    const name = t.value.trim();
    const reason = presetNameProblem(list, name, p);
    if (reason) {
      t.value = p.name;
      shake(t);
      return fail(`${reason}，已退回原本的名稱。`);
    }
    p.name = name;
    render();
  });

  // 類型的名稱、底色與習慣：名稱打完離開欄位才改（空白或和別的類型同名就退回原本的名稱），選單選了就改
  main.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (currentRoute() !== 'settings' || !state.sdraft) return;
    const list = state.sdraft.types;
    const d = t.dataset;
    const ty = list[Number(d.typeLabel ?? d.typeColor ?? d.typeHabit ?? d.typeTask ?? d.typeWeek)];
    if (!ty) return;
    if (d.typeLabel !== undefined) {
      const label = t.value.trim();
      const reason = !label ? '類型名稱不能空白' : list.some(o => o !== ty && o.label === label) ? `已經有叫「${label}」的類型` : '';
      if (reason) {
        t.value = ty.label;
        shake(t);
        return fail(`${reason}，已退回原本的名稱。`);
      }
      ty.label = label;
    } else if (d.typeColor !== undefined) {
      ty.color = t.value as typeof ty.color;
    } else if (d.typeHabit !== undefined) {
      if (t.value) ty.habit = t.value;
      else delete ty.habit;
    } else if (d.typeTask !== undefined) {
      ty.task = t.checked;
    } else if (d.typeWeek !== undefined) {
      ty.week = t.checked;
    }
    render();
  });

  // 習慣的名稱、目標與順序：名稱打完離開欄位才改（空白或同名就退回），目標與順序選了就改
  main.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (currentRoute() !== 'settings' || !state.sdraft) return;
    const list = state.sdraft.habits;
    const d = t.dataset;
    if (d.habitName !== undefined) {
      const h = list[Number(d.habitName)];
      if (!h) return;
      const name = t.value.trim();
      const reason = !name ? '習慣名稱不能空白' : list.some(o => o !== h && o.name === name) ? `已經有叫「${name}」的習慣` : '';
      if (reason) {
        t.value = h.name;
        shake(t);
        return fail(`${reason}，已退回原本的名稱。`);
      }
      h.name = name;
      render();
    } else if (d.habitTarget !== undefined) {
      const h = list[Number(d.habitTarget)];
      if (!h) return;
      h.target = Number(t.value);
      render();
    } else if (d.habitOrder !== undefined) {
      const from = Number(d.habitOrder);
      const h = list[from];
      if (!h) return;
      moveDraftHabit(state.sdraft, from, Number(t.value));
      render();
      say(`「${h.name}」移到第 ${list.indexOf(h) + 1} 個。按儲存後才會生效。`);
      focusId(`hb-${h.id}-order`);
    }
  });

  // 拖曳把手排階段、習慣與回顧問題的順序，和順序選單做的事一樣
  initListDrag(main, (from, to, which) => {
    if (currentRoute() !== 'settings' || !state.sdraft) return;
    if (which === 'habits') {
      const h = state.sdraft.habits[from];
      if (!h) return;
      remember();
      moveDraftHabit(state.sdraft, from, to);
      render();
      say(`「${h.name}」移到第 ${state.sdraft.habits.indexOf(h) + 1} 個。按儲存後才會生效。`);
      return;
    }
    if (which === 'questions') {
      const q = state.sdraft.questions[from];
      if (!q) return;
      remember();
      moveDraftQuestion(state.sdraft, from, to);
      render();
      say(`「${q.text}」移到第 ${state.sdraft.questions.indexOf(q) + 1} 題。按儲存後才會生效。`);
      return;
    }
    const stages = state.sdraft.stages;
    const s = stages[from];
    if (!s) return;
    remember();
    moveDraftStage(state.sdraft, from, to);
    render();
    say(`「${s.label}」移到第 ${stages.indexOf(s) + 1} 階段。按儲存後才會生效。`);
  });

  // 階段的名稱與順序：名稱打完離開欄位才改（空白就退回原本的名稱），順序選了就移動
  main.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (currentRoute() !== 'settings' || !state.sdraft) return;
    const stages = state.sdraft.stages;
    if (t.dataset.stageLabel !== undefined) {
      const s = stages[Number(t.dataset.stageLabel)];
      if (!s) return;
      const label = t.value.trim();
      if (!label) {
        t.value = s.label;
        shake(t);
        return fail('階段名稱不能空白，已退回原本的名稱。');
      }
      s.label = label;
      render();
    } else if (t.dataset.stageOrder !== undefined) {
      const from = Number(t.dataset.stageOrder);
      const s = stages[from];
      if (!s) return;
      moveDraftStage(state.sdraft, from, Number(t.value));
      render();
      say(`「${s.label}」移到第 ${stages.indexOf(s) + 1} 階段。`);
      focusId(`st-${s.id}-order`);
    }
  });
}

/** 捲動要不要動畫：使用者要求減少動態時直接跳過去 */
const scrollBehavior = (): ScrollBehavior => (reducedMotion() ? 'auto' : 'smooth');

/** 時間條上第 k 塊對應清單上的第幾列（見 template-draft.ts 的 stripRows） */
const rowAt = (k: number): number | undefined => (state.sdraft ? stripRows(currentTemplateDraft().rows)[k]?.index : undefined);

/** 設定頁時間條的左端（分鐘），拖動時最早只能到這裡 */
const stripLo = (): number => Number(document.querySelector<HTMLElement>('.set-strip .strip-track')?.dataset.lo ?? 0);

let afterEdit: (id: string) => void = () => {};

/**
 * 時間條改完（放開或按鍵）：照時間重排，焦點留在同一個活動的那一塊。
 * initSettingsPage 設定實際的做法，因為要用到重畫與聚焦
 */
const afterStripEdit = (id: string) => afterEdit(id);

/**
 * 給 main.ts 的時間條拖動用：設定頁的時間條拖動時改範本草稿。k 是時間條上第幾塊（順序不隨清單變）。
 * 每移一格就照時間重排清單，下面的表格跟著變；被拖的那一塊在時間條上的位置編號不變，拖動不會中斷。
 * 按下去（times 被呼叫）時記一份快照，整次拖動算一步復原
 */
export const settingsStrip = {
  times(k: number): [string, string] | undefined {
    const i = rowAt(k);
    const r = i === undefined ? undefined : currentTemplateDraft().rows[i];
    const sp = r && spanOf(r);
    if (sp) remember();
    return sp ? [fmtTime(sp.start), fmtTime(Math.min(sp.end, dayEndMin() - 1))] : undefined;
  },
  move(k: number, start: number): void {
    const i = rowAt(k);
    if (i === undefined) return;
    const d = currentTemplateDraft();
    moveTemplateRow(d, i, start, stripLo(), draftSleepMin(currentTemplateDraft()));
    sortRows(d);
  },
  resize(k: number, end: number): void {
    const i = rowAt(k);
    if (i !== undefined) resizeTemplateRow(currentTemplateDraft(), i, end, draftSleepMin(currentTemplateDraft()));
  },
  /** 放開：重排後焦點跟著被拖的那一塊 */
  end(k: number): void {
    const i = rowAt(k);
    const id = i === undefined ? undefined : currentTemplateDraft().rows[i]?.id;
    if (id) afterStripEdit(id);
  },
};
