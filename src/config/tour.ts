import type { ViewId } from '../state';

// 每頁的導覽內容。畫面上只留當下要用到的一兩句，操作方法都寫在這裡，按「導覽」隨時可以重看。
// 一步只講一件事，最多兩三句，站在使用的人的角度寫：什麼時候用、按哪裡。
// 每個人的活動不同，這裡只講操作，不寫特定的活動（例如運動）；要舉例就用每個人都有的事。

/** 導覽的一步。at 是要框起來的區塊，依序找第一個看得到的；都不在畫面上就跳過這一步 */
export interface TourStep {
  at: string[];
  title: string;
  text: string;
}

/** 每個畫面一份，調整時間表另外一份 */
export type TourId = ViewId | 'adjust';

/** 時間條的鍵盤操作：導覽裡寫出來，時間條也讀給閱讀器聽 */
export const STRIP_KEYS = '左右鍵移動 5 分鐘，Page Up／Page Down 移動 30 分鐘，Shift 加左右鍵改長度。';

export const TOURS: Record<TourId, TourStep[]> = {
  today: [
    { at: ['#now-card'], title: '現在做什麼', text: '開始做就按「開始」，做完按「結束」。中途離開按「暫停」，回來按「繼續」。' },
    { at: ['.hero-floats'], title: '沒有固定時間的事', text: '像吃飯，要做時再按開始。正在做的任務會先暫停，之後可以繼續。' },
    { at: ['.hero-late'], title: '忘了按開始', text: '選任務或浮動事項，填實際開始的時間，就會從那時記起。浮動事項做滿預定長度自動結束，忘了按的起床也在這裡補。' },
    { at: ['#timeline'], title: '今天的安排', text: '左邊是實際的時間，右邊是計畫。晚一點開始沒關係，不用改計畫。' },
    { at: ['#btn-adjust'], title: '計畫變了，或記錯了', text: '臨時有事，或時間記錯，按這裡修改。' },
    { at: ['#goals'], title: '今日達標', text: '做完會自動打勾。×2 表示做了兩個不同的內容。' },
    { at: ['#note'], title: '今日產出與進度', text: '開始前寫要產出什麼，結束時寫做到哪、下一步是什麼。會自動儲存。' },
  ],
  adjust: [
    { at: ['.day-strip'], title: '拖動改時間', text: `拖動任務改時間，拖右邊緣改長度，點一下跳到下方那一列改內容。虛線框是固定時段，不能拖。用鍵盤時先移到任務上：${STRIP_KEYS}按 Enter 跳到那一列。` },
    { at: ['.conflicts'], title: '時間重疊', text: '重疊的任務會列在這裡，全部拖開、縮短或刪除之後才能確認。' },
    { at: ['#insert-form'], title: '插入，或不方便按開始', text: '臨時多出來的事在這裡加，就在時間條下面。不方便按開始的，就插入固定時段：名稱、類型和原本的任務一樣，算同一次，時數會加總。' },
    { at: ['#new-item'], title: '補記浮動事項', text: '忘了記的浮動事項，在「項目」選它，再填開始時間與長度。' },
    { at: ['#timeline'], title: '修改一個任務', text: '忘了按開始或結束：先拖到實際的時間，再按「有做」。還沒決定要不要做的，按「暫待」。' },
    { at: ['#apply-form'], title: '照另一天的安排', text: '選一個日期，把那天的計畫搬過來。已經做過的會保留。' },
    { at: ['.adjust-bar'], title: '按確認才會儲存', text: '改壞了就按取消，紀錄不會變。' },
  ],
  week: [
    { at: ['.weeknav'], title: '看其他週', text: '用左右箭頭切換到上一週或下一週。要看更早的某一天，用「跳到日期」。' },
    { at: ['#month-cal', '[data-cal-toggle]'], title: '月曆', text: '按「月曆」看一整個月，數字是那天完成了幾個習慣，點了就跳到那天。用鍵盤時方向鍵移動，Page Up／Page Down 換月份。' },
    { at: ['#habits-sec'], title: '習慣進度', text: '每週目標算天數，同一天做幾次都算一天。名稱下面是完成的次數與總時數。' },
    { at: ['#days-sec'], title: '每日安排', text: '看每天排了什麼，也可以從這裡前往那一天。' },
  ],
  review: [
    { at: ['#review-sec'], title: '每週回顧', text: '每週回答一次，寫了就自動儲存。問題可以在「設定」頁修改。' },
    { at: ['#backup-sec'], title: '備份', text: '匯出會存成一個檔案，包含紀錄與設定。匯入會換掉目前的紀錄，匯入前先匯出一份。' },
  ],
  terms: [
    { at: ['#priority-sec'], title: '時間不夠時', text: '從最下面的開始縮短或取消，越上面越要保住。' },
    { at: ['#kinds-sec'], title: '要不要按開始', text: '看時段是哪一種：固定的不用按，任務和浮動事項要按。' },
    { at: ['#run-sec'], title: '開始與結束', text: '按鈕怎麼用：開始、結束、暫停、繼續，以及下一個內容。' },
    { at: ['#count-sec'], title: '怎麼算', text: '達標算天數，次數算內容；同名同類型的算一次。' },
  ],
  settings: [
    { at: ['#fold-sleep-title'], title: '就寢時間', text: '點標題展開。任何任務都不能排到這個時間之後。' },
    { at: ['#fold-template-title'], title: '每週範本', text: '設定每個星期幾原定做什麼。沒調整過的日子都會跟著變，包括過去的日子；調整過的日子不受影響。' },
    { at: ['#set-strip'], title: '拖動改時間', text: `拖動改時間，拖右邊緣改長度，點一下可以改名稱。紅框表示重疊。用鍵盤時先移到任務上：${STRIP_KEYS}按 Enter 修改內容。` },
    { at: ['#fold-copy-title'], title: '複製到其他天', text: '好幾天的安排一樣時，排好一天再複製過去。' },
    { at: ['#fold-stages-title'], title: '浮動事項的先後階段', text: '決定浮動事項的按鈕什麼時候收起來：做了後面階段的事，前面階段的就不再出現。' },
    { at: ['#fold-types-title'], title: '類型', text: '改類型的名稱、螢光筆底色與算哪個習慣，也能新增、刪除。色板不夠用時，按色塊最後的「+」用調色盤挑。' },
    { at: ['#fold-habits-title'], title: '習慣與每週目標', text: '「本週」頁追蹤的習慣：名稱與一週幾天達標。哪些活動算這個習慣，在「類型」裡選。' },
    { at: ['#fold-questions-title'], title: '每週回顧的問題', text: '點標題展開。可以新增、改字、刪除，拖把手排順序。刪掉的問題，回答過的那幾週照樣看得到。' },
    { at: ['.set-bar'], title: '按儲存才會生效', text: '改錯了可以復原上一步，或取消所有變更。' },
  ],
};
