import type { Draft } from './lib/draft';
import type { DaySnapshot } from './lib/log';
import type { SettingsDraft } from './lib/settings-draft';

/** 設定頁可以收合的節：一天的開始、每週範本（含每天的就寢時間）、複製到其他天、特殊日範本、浮動事項的先後階段、類型、習慣、回顧問題 */
export type FoldKey = 'day' | 'template' | 'copy' | 'presets' | 'stages' | 'types' | 'habits' | 'questions';

export type ViewId = 'today' | 'week' | 'review' | 'terms' | 'settings' | 'changelog';

export const state: {
  /** 目前檢視的日期，三個畫面共用（週導覽以它所在的那一週為準） */
  selDate: Date;
  /** 是否跟著「今天」走，跨過午夜時會自動換日 */
  followToday: boolean;
  /** 雲端版登入的帳號（Email），顯示在「回顧」頁；存在資料夾的版本是 null */
  account: string | null;
  /** 正在調整的那一天的草稿。有草稿就是調整模式，按更新或保存才存檔，不寫進資料檔 */
  draft: Draft | null;
  /**
   * 恢復模式剛勾過或取消勾選的時段：哪一天、哪些時段 id。恢復模式平常只列還沒結束的時段，
   * 剛改回不取消的要留著，勾選框才不會在操作當下消失、焦點跟著不見；重新整理後才收起來
   */
  recoverTouched: { dk: string; ids: string[] } | null;
  /** 按了「啟用恢復模式」、展開時段清單的日期。有取消的時段時不管這個，一直展開 */
  recoverOpen: string | null;
  /**
   * 「現在」區塊剛才那個操作的復原資料：哪一天、操作前的紀錄、按鈕上寫的操作（例如「結束「英文」」）。
   * 只保留最近一個；換頁、換日期、開始調整時間表就清掉，免得蓋掉之後的變動
   */
  undo: { dk: string; snap: DaySnapshot; what: string } | null;
  /** 週導覽下面的月曆是否展開，「今天」與「本週」共用 */
  calOpen: boolean;
  /** 月曆顯示的月份（那個月的 1 號）。null 表示跟著目前看的日期，切換日期時改回 null */
  calMonth: Date | null;
  /** 設定頁每一節是否展開，一開始都收起來 */
  setOpen: Record<FoldKey, boolean>;
  /** 設定頁正在編輯星期幾的範本（0=日） */
  setDay: number;
  /** 設定頁正在編輯的特殊日範本 id；null 是在編輯 setDay 那個星期 */
  setPreset: string | null;
  /** 設定頁整份設定的草稿（每一天的活動與先後階段），按儲存才寫進設定檔。離開設定頁時丟掉 */
  sdraft: SettingsDraft | null;
  /** 設定頁「複製」的來源星期，null 表示跟著上面選的那一天；複製到的星期 */
  copyFrom: number | null;
  copyTo: number[];
  /** 正在編輯的待辦事項：哪一天、哪一項。換到別天時那一天的清單照常顯示，回到那天還在編輯 */
  todoEdit: { dk: string; id: string } | null;
} = {
  selDate: new Date(),
  followToday: true,
  account: null,
  draft: null,
  recoverTouched: null,
  recoverOpen: null,
  undo: null,
  calOpen: false,
  calMonth: null,
  setOpen: { day: false, template: false, copy: false, presets: false, stages: false, types: false, habits: false, questions: false },
  setDay: new Date().getDay(),
  setPreset: null,
  sdraft: null,
  copyFrom: null,
  copyTo: [],
  todoEdit: null,
};

let lastRoute: ViewId = 'today';

/** 網址 hash 是否是路由，例如 #/week */
export const isRouteHash = (hash: string) => /^#\/(today|week|review|terms|settings|changelog)$/.test(hash);

/**
 * 由網址的 hash 決定畫面。不認識的 hash（例如頁內錨點）不會切換畫面，
 * 維持上一個有效的畫面；一開始沒有 hash 時是今天。
 */
export function currentRoute(): ViewId {
  if (isRouteHash(location.hash)) lastRoute = location.hash.slice(2) as ViewId;
  return lastRoute;
}
