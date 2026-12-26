/**
 * 類型的 id，對應設定裡的一個類型（見 TypeDef）。內建的 id 有 commute、class、deep、plan、exercise、english、
 * reading、rest、meal、wake、prep、event；使用者新增的類型是亂數。
 */
export type BlockType = string;

/** 內建的螢光筆底色（見 config/kinds.ts 的 MARK_COLORS），none 是不上色 */
export type PresetColor = 'none' | 'yellow' | 'blue' | 'coral' | 'green' | 'purple' | 'pink' | 'sand';

/** 螢光筆底色：內建的顏色，或使用者用調色盤新增的顏色（CustomColor 的 id） */
export type MarkColor = PresetColor | string;

/**
 * 使用者新增的螢光筆顏色。light、dark 是淺色與深色模式各自用的色碼，
 * 由挑的顏色只調亮度算出來，兩個模式的對比都合格（見 lib/color.ts 的 fitMark）
 */
export interface CustomColor {
  id: string;
  light: string;
  dark: string;
}

/**
 * 時段的類型。id 建立後不變，活動與紀錄的 type 指向它，所以改名稱、顏色不用改紀錄。
 * habit 是這個類型的活動完成時算哪個習慣（Habit 的 id），沒有就不算習慣。
 * task 是調整時間表時能不能插入成任務、把任務改成這個類型。吃飯、洗澡這類生活的事是浮動事項，不能。
 * week 是要不要把這個類型的時段時間列在「本週」頁的卡片上，和底色分開設定。
 * 內建的起床、休息兩個都是 false：起床在卡片上另外列，休息就是空白（見 lib/blocks.ts 的 parseTypes）。
 * removed 是已經刪掉、但紀錄裡還有用到的類型：選單不列，舊紀錄照樣顯示名稱與顏色。
 */
export interface TypeDef {
  id: BlockType;
  label: string;
  color: MarkColor;
  task: boolean;
  week: boolean;
  habit?: string;
  removed?: true;
}

/**
 * 活動怎麼開始、怎麼算完成。排在時間表上的看開始、結束各有沒有釘住（見 lib/blocks.ts 的 pinStart、pinEnd）：
 *   clock 固定（兩個都釘）：照時鐘開始與結束，不用按，結束時間到了就算完成。
 *   start 釘住開始：時間到自動開始，按結束才結束，例如不知道會開多久的會。
 *   end 釘住結束：按開始才開始，時間到自動結束，例如 18:00 前一定要出門。
 *   press 任務（都不釘）：按開始才開始，按結束才結束。
 *   float 浮動事項：不排在時間表上，按了才開始；有 start 的話是目標時間。
 */
export type Mode = 'clock' | 'start' | 'end' | 'press' | 'float';

/**
 * 每週範本裡的一個活動。id 建立後不變，實際紀錄（Entry）的 ref 指向它，同一天裡不重複。
 * start 是 HH:MM（24 小時制），clock、press 一定有；float 可以沒有。
 * stage 只有 float 用：先後階段的 id（見 Settings 的 stages），或 "any" 表示不分先後（見 config/schedule.ts 的 ANY_STAGE）。
 * repeat 也只有 float 用：true 表示一天可以做好幾次（例如遛狗），做過之後按鈕照樣列出。
 */
export interface Activity {
  id: string;
  label: string;
  type: BlockType;
  mode: Mode;
  start?: string;
  minutes: number;
  stage?: string;
  repeat?: boolean;
}

/**
 * 浮動事項的先後階段。順序就是在清單裡的位置（畫面上寫 1 到 n）：
 * 做了後面階段的事，前面階段的就不再列出；第 1 階段在當天開始做任何事之後就不再列出（例如起床）。
 * id 建立後不變，活動的 stage 指向它，所以調整順序不用改活動。
 */
export interface Stage {
  id: string;
  label: string;
}

/** 每週範本：星期（0=日 1=一 ... 6=六）對應那一天的活動 */
export type WeekTemplate = Record<number, Activity[]>;

/** 排在時間表上的活動：固定、釘住開始、釘住結束與任務 */
export type BlockMode = Exclude<Mode, 'float'>;

/**
 * 時間表上的一個時段。id 用來把實際紀錄（Entry）對應到計畫裡的任務，調整時間、名稱都不會變。
 * mode 是 clock（固定，照時鐘走，到了結束時間就算完成）或 press（任務，按了才算）。
 */
export interface Block {
  id: string;
  start: string;
  end: string;
  label: string;
  type: BlockType;
  mode: BlockMode;
}

/**
 * 浮動事項：吃飯、洗澡、浮動的起床這類長度大致固定、但不知道什麼時候開始的事。
 * 不排在時間表上，按「開始」才開始，並暫停正在做的任務。minutes 是大概的長度，
 * stage 是先後階段的順序（從 0 開始，0 是第 1 階段），null 是不分先後。由每週範本裡 mode 是 float 的活動產生。
 * start 是目標時間（例如起床 08:30）：有的話，比目標晚 30 分鐘以內開始才算完成。
 * repeat 是一天可以做好幾次：做過之後照樣列出，直到後面階段的事做過。
 */
export interface Float {
  id: string;
  label: string;
  type: BlockType;
  minutes: number;
  stage: number | null;
  start?: string;
  repeat?: boolean;
}

/**
 * 實際紀錄的一段：按「開始」到「結束」。ref 是計畫裡任務或浮動事項的 id。
 * end 沒寫表示還在進行。cut 表示被浮動事項打斷，之後可以按「繼續」接著做。
 * float 表示這段是浮動事項。long 表示超過預定長度後，使用者回答過「還在做」，不再提醒。
 */
export interface Entry {
  ref: string;
  label: string;
  type: BlockType;
  start: string;
  end?: string;
  cut?: true;
  float?: true;
  long?: true;
  /** 從這一段開始換成下一個內容（例如做完單元一，開始單元二），本週的次數多算一次 */
  part?: true;
}

/** 習慣。id 建立後不變，類型的 habit 與紀錄的 checks 指向它 */
export interface Habit {
  id: string;
  name: string;
  /** 每週目標：一週要有幾天達標（1 到 7） */
  target: number;
  /** 內容細項（教材、菜單等），尚未決定 */
  detail: string;
}

/**
 * 每週回顧的一個問題。id 建立後不變，回答（AppData 的 reviews）照 id 存，改字、排順序都不會對錯題目。
 * removed 是已經刪掉、但舊的週回顧還有回答的問題：設定頁不列，舊的那幾週照樣顯示當時的題目與回答。
 */
export interface ReviewQuestion {
  id: string;
  text: string;
  removed?: true;
}

/**
 * 設定，存在 data/settings.json，和紀錄（AppData）分開。在「設定」頁修改。
 */
/**
 * 特殊日範本：一天的計畫（活動與時間，格式和每週範本的一天一樣），例如「考試日」。
 * 可以套用到某一天（調整時間表），或在「設定」頁載入成某個星期的每週範本
 */
export interface Preset {
  id: string;
  name: string;
  acts: Activity[];
}

export interface Settings {
  /**
   * 一天的分界點 HH:MM：還沒到這個時間的凌晨算前一天，就寢時間可以排過午夜。預設 00:00。
   * 日夜顛倒的人可以設成起床前，例如 16:00
   */
  dayStart: string;
  /** 每週範本：每天原定的活動。設定檔裡沒有時用 config/schedule.ts 的 DEFAULT_TEMPLATE */
  template: WeekTemplate;
  /** 浮動事項的先後階段，依先後排好。設定檔裡沒有時用 config/schedule.ts 的 DEFAULT_STAGES */
  stages: Stage[];
  /**
   * 每天的就寢時間：星期（0=日）對應 HH:MM，那一天任何任務都不能排到這之後。
   * 舊版只有一個時間，讀進來時七天都用它；設定檔裡沒有時用 DEFAULT_SLEEP_TIME
   */
  sleep: Record<number, string>;
  /** 每天的主題：星期（0=日）對應一句話，顯示在「今天」頁標題下與「本週」的卡片上，可以空白。設定檔裡沒有時用 DEFAULT_THEMES */
  themes: Record<number, string>;
  /** 特殊日範本，新的在前面。設定檔裡沒有時是空的 */
  presets: Preset[];
  /** 每週回顧的問題，依畫面上的順序。設定檔裡沒有時用 config/habits.ts 的 DEFAULT_QUESTIONS */
  questions: ReviewQuestion[];
  /** 用調色盤新增的螢光筆顏色，依新增的先後 */
  colors: CustomColor[];
  /** 時段的類型，依選單的順序。設定檔裡沒有時用 config/kinds.ts 的 DEFAULT_TYPES */
  types: TypeDef[];
  /** 習慣與每週目標，依「本週」頁的順序。設定檔裡沒有時用 config/habits.ts 的 DEFAULT_HABITS */
  habits: Habit[];
  /**
   * 第一次開啟的歡迎卡選過了沒（先調整作息，或套用範例作息）。
   * 設定檔裡沒有這一項、但已經有每週範本的（舊版），當作選過了
   */
  welcomed: boolean;
}

/**
 * 待辦事項，掛在某一天，在「今天」頁手動勾選完成。id 建立後不變。
 * type 是類別（TypeDef 的 id），沒有就是不分類。done 是勾了完成；沒做完的可以移到隔天
 */
export interface Todo {
  id: string;
  text: string;
  type?: BlockType;
  done?: true;
}

/** 紀錄，存在 data/momentum.json */
export interface AppData {
  /** checks[日期][習慣id] = 是否完成。任務按結束、當天這類任務都完成時自動勾選，也能手動改 */
  checks: Record<string, Record<string, boolean>>;
  /** 當天調整過的時間表，key 是日期。沒有這一天的紀錄就用每週範本產生的原定時間表 */
  schedules: Record<string, Block[]>;
  /** 暫待區：調整時間表時先拿出時間表、還沒決定要不要做的任務，key 是日期。時間是拿出前的時間 */
  pending: Record<string, Block[]>;
  /** 實際紀錄：按開始、結束記下的真實時間，key 是日期 */
  log: Record<string, Entry[]>;
  /** 舊版按過「保存當天時間表」、已經定稿的日期。定稿後這一天的時間表不能再調整 */
  confirmed: Record<string, true>;
  /**
   * 恢復模式取消的時段：日期對應取消的時段 id（Block 的 id）。在「今天」頁的恢復模式逐一勾選，
   * 取消的不算沒做，也不會列成下一個任務。舊版存的是勾選當下過了幾分鐘，讀進來時換成那時還沒結束的運動
   */
  recover: Record<string, string[]>;
  notes: Record<string, string>;
  /** 待辦事項，key 是日期，依新增的先後。沒有待辦的日子不存 */
  todos: Record<string, Todo[]>;
  /** reviews[該週週一日期][問題 id] = 回答。舊版用問題序號（0 起），讀進來時換成預設問題的 id（見 store.ts） */
  reviews: Record<string, Record<string, string>>;
}
