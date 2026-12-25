# 開發說明

給要修改程式的人。  
專案介紹與使用方式見 [README](../README.md)，作息規則見 [rules.md](rules.md)。

## 指令

| 指令                     | 說明                                   |
| ------------------------ | -------------------------------------- |
| `npm run dev`            | 開發伺服器，含存檔功能                 |
| `npm run build`          | 先跑 `check`，通過後建置到 `dist/`     |
| `npm run preview`        | 預覽建置結果（同樣含存檔功能）         |
| `npm run check`          | 型別檢查加上對比與字級檢查             |
| `npm run typecheck`      | 只做型別檢查                           |
| `npm run check:contrast` | 只做 WCAG AA 對比與最小字級檢查        |

## 用指定時間檢查畫面

想在別的時間檢查「現在」區塊與進度尺，在網址的 `#` 前面加上 `?now=21:15`。  
例如 `http://localhost:5173/?now=21:15#/today`。  
日期仍是今天，時間會停在那一刻；正式建置不理會這個參數。

## 資料存放

- 紀錄：`data/momentum.json`，由開發伺服器的 `/api/data` 讀寫。
- 設定：`data/settings.json`，由 `/api/settings` 讀寫，在「設定」頁修改。
  - 舊版把每週範本放在 `momentum.json`，第一次啟動時會搬到 `settings.json`。
- 瀏覽器 localStorage 會同步存一份暫存。
  - 第一次啟動時若檔案是空的，會把瀏覽器裡的舊資料搬進檔案。
  - 伺服器沒開時，頁面右上角會顯示「僅存在瀏覽器」。
- 「回顧」頁可匯出／匯入 JSON，備份檔包含紀錄和每週範本；匯入會覆蓋目前所有紀錄，執行前會先確認。
- 紀錄是個人資料，已列入 `.gitignore`，不會被提交到 Git。
  - 儲存庫若是公開的，提交上去就等於公開你的筆記與回顧。
  - 要備份請用匯出，或定期把 `data/` 資料夾複製到自己的私人位置。

設定（`src/types.ts` 的 `Settings`，`data/settings.json`）：

```json
{
  "template": { "1": [{ "id": "wake", "label": "起床、盥洗、準備", "type": "wake", "mode": "clock", "start": "07:20", "minutes": 40 }, { "id": "dinner", "label": "晚餐", "type": "meal", "mode": "float", "minutes": 70, "stage": "evening" }] },
  "stages": [{ "id": "wake", "label": "起床" }, { "id": "brunch", "label": "早午餐" }, { "id": "evening", "label": "洗澡與晚餐" }],
  "sleep": { "0": "23:30", "1": "23:00", "2": "23:00", "3": "23:00", "4": "23:00", "5": "23:55", "6": "23:30" },
  "questions": [{ "id": "q1", "text": "本週完成了什麼？有沒有達成原定的目標？" }, { "id": "t5x2k9ab", "text": "舊的問題", "removed": true }],
  "types": [{ "id": "deep", "label": "深度工作", "color": "yellow", "habit": "project" }, { "id": "t8f2m1qz", "label": "社團", "color": "purple", "removed": true }],
  "habits": [{ "id": "project", "name": "深度工作", "target": 4, "detail": "" }],
  "colors": [{ "id": "c8k2m1qz", "light": "#8fd3e0", "dark": "#206573" }]
}
```

紀錄（`src/types.ts` 的 `AppData`，`data/momentum.json`）：

```json
{
  "checks": { "2026-11-13": { "english": true } },
  "schedules": { "2026-11-13": [{ "id": "p1", "start": "09:00", "end": "10:30", "label": "深度工作：專案", "type": "deep" }, { "id": "tm3k2a1b", "start": "14:00", "end": "15:00", "label": "小組會議", "type": "event" }] },
  "pending": { "2026-11-13": [{ "id": "p5", "start": "16:00", "end": "16:40", "label": "運動", "type": "exercise" }] },
  "log": { "2026-11-13": [{ "ref": "p1", "label": "深度工作：專案", "type": "deep", "start": "09:20", "end": "10:05", "cut": true }, { "ref": "brunch", "label": "早午餐", "type": "meal", "start": "10:05", "end": "10:50", "float": true }] },
  "confirmed": { "2026-11-13": true },
  "recover": { "2026-11-13": 1080 },
  "notes": { "2026-11-13": "..." },
  "reviews": { "2026-11-09": { "q1": "..." } }
}
```

- `template` 是每週範本，key 是星期（`0` 是週日），值是那一天的活動（`types.ts` 的 `Activity`）。
  - 設定檔裡沒有時用 `src/config/schedule.ts` 的 `DEFAULT_TEMPLATE`。  
    改時間表在「設定」頁改，改 `DEFAULT_TEMPLATE` 不會影響已經有範本的設定檔，只影響「還原成預設」。
  - `mode`：`clock` 固定（照時鐘走）、`press` 任務（按了才算）、`float` 浮動事項。
  - `clock`、`press` 一定有 `start`；`float` 的 `start` 可省略，起床寫了就是目標時間。`stage` 只有 `float` 用，是 `stages` 裡某個階段的 id。
  - `repeat` 只有 `float` 用，`true` 是一天可以做好幾次（做過照樣列出，見 `lib/log.ts` 的 `floatsLeft`）。沒有就是只做一次。
- `sleep` 是每天的就寢時間，key 是星期（`0` 是週日），18:00 到 23:55，那一天的任務都不能排到這之後。
  - 在「設定」頁每週範本的那一天改，複製到其他天時一起複製。
  - 舊版只有一個時間（文字），讀進來時七天都用它。缺的或格式不對的那天用 `schedule.ts` 的 `DEFAULT_SLEEP_TIME`。
  - 程式裡用 `lib/blocks.ts` 的 `sleepOn(日期)`、`sleepMinOf(星期)` 查，讀設定檔或儲存時由 `applySleepTimes` 更新。調整過的日子照它的星期幾。
- `stages` 是浮動事項的先後階段，順序就是先後（畫面上寫 1 到 n）。沒有時用 `schedule.ts` 的 `DEFAULT_STAGES`。
  - 舊資料的階段是數字 0、1、2，讀進來時換成預設階段的 id。
  - `id` 寫進資料後不再變，實際紀錄的 `ref` 靠它對應，同一天裡不能重複。
  - 某一天格式不對（缺欄位、id 重複、排到就寢之後），那一天整天改用預設範本。
  - 起床是類型 `wake` 的活動，固定的到了結束時間就算達標，浮動的按「起床」和 `start` 比。
- `questions` 是每週回顧的問題，依畫面上的順序。沒有時用 `src/config/habits.ts` 的 `DEFAULT_QUESTIONS`（id 是 `q1` 到 `q6`）。
  - `id` 建立後不變，回答照 id 存，所以改字、排順序不會對錯題目。
  - `removed` 是刪掉、但還有回答的問題：設定頁不列，舊的週回顧照樣顯示當時的題目與回答。沒有回答的刪掉就直接拿掉。
- `types` 是時段的類型，順序就是類型選單的順序。沒有時用 `src/config/kinds.ts` 的 `DEFAULT_TYPES`。
  - `id` 建立後不變，活動與紀錄的 `type` 照 id 存，所以改名稱、顏色不用改紀錄。內建的 id 是英文（`deep`、`wake`），新增的是亂數。
  - `color` 是 `kinds.ts` 的 `MARK_COLORS` 裡的一個（`none` 是不上色），或 `colors` 裡某個自訂色的 id。都不是的讀進來當成不上色。
  - `habit` 是這個類型的活動完成時算哪個習慣（`habits` 的 id），沒有就不算。
  - `removed` 是刪掉、但紀錄（`schedules`、`pending`、`log`）還用到的類型：選單不列，舊紀錄照樣顯示名稱與顏色。沒用到的刪掉就直接拿掉。
  - 所有類型都能刪，空陣列就是刪光了。程式裡依 id 判斷的功能（`wake` 起床達標、`prep`／`meal`／`rest` 不能插入成任務、`exercise` 恢復模式），類型刪掉之後就用不到。
  - 紀錄裡的類型讀取時只檢查是不是文字，不檢查設定裡有沒有：設定檔壞掉退回預設時，用到自訂類型的紀錄才不會不見，找不到的照 id 顯示、不上色。
- `colors` 是在設定頁用調色盤新增的螢光筆顏色，`light`、`dark` 是淺色與深色模式各用的色碼。
  - 由挑的顏色只調亮度算出來，兩個模式的文字 4.5:1、把手與重疊框 3:1 都合格（`lib/color.ts` 的 `fitMark`）。讀進來時再算一次，被手改成不合格的會調回合格。
  - 算對比用的文字、墨色與錯誤色在 `kinds.ts` 的 `MARK_CONTRAST`，要和 `_tokens.scss` 一樣，`check:contrast` 會比對。
  - 畫面上的 `.hl-id` 規則由 `lib/kinds.ts` 的 `syncMarkStyles` 每次重畫時寫進 `<head>`。
  - 在類型的色塊列最後按「+」用調色盤挑，挑好直接套用到那個類型。沒有類型在用的自訂色，儲存時拿掉。
- `habits` 是習慣與每週目標，依「本週」頁的順序。沒有時用 `src/config/habits.ts` 的 `DEFAULT_HABITS`。
  - `target` 是一週幾天達標，1 到 7。`detail` 是習慣的細項說明，目前畫面還沒有顯示。
  - 刪掉的習慣直接拿掉，原本算它的類型改成不算習慣。
- `reviews` 的 key 是該週週一的日期，值是問題 id 對應的回答，空白的回答不存。
  - 舊資料用問題序號（`"0"` 起），讀進來時換成預設問題的 id（`0` 是 `q1`）。
- `schedules` 只存調整過的日子，內容是那一天完整的時間表，只有固定與任務。
  - 沒有紀錄的日子用 `template` 產生的原定時間表。
  - 任務之間可以有空白（自由時間、彈性時間）。
  - 可以重疊：做過的任務保留原本的計畫時間當參考，可能和後來排的任務疊在一起。  
    不能重疊的是實際紀錄與現在之後的安排，調整時由 `draft.ts` 的 `draftConflicts` 檢查。
  - 名稱、類型與是否固定都相同而且接在一起或重疊的任務，儲存時會合併（`blocks.ts` 的 `mergeTouching`）。  
    實際紀錄也一樣，同一個任務或浮動事項接在一起或重疊的合成一段（`draft.ts` 的 `sameItem`）。
  - 讀取舊紀錄時：浮動事項、休息、自由時間與彈性時間會拿掉，沒合併的相同任務顯示時當成一個，格式不正確的會被忽略。
- 每個時段是物件：`id`、`start`、`end`、`label`、`type`、`mode`。
  - `mode` 是 `clock`（固定時段）或 `press`（任務）。
  - 舊版沒有 `mode`，讀取時用 `locked` 換算；`locked` 也沒寫的，上課、通勤、臨時行程是 `clock`。
  - 原定時間表的 id 照抄範本活動的 id，插入的任務是亂數。  
    舊版的 id 是 `p` 加上位置（`p0`、`p1`），只留在已經調整過的日子裡。
  - 舊版的陣列格式讀取時會自動轉換；舊版類型是 `prep`、名稱有「起床」的，轉成 `wake`。
- `checks` 是每天達標的習慣，任務按結束時自動寫入。
  - 確認調整時重新算：牽涉到的習慣，當天沒有任務做完就拿掉。
  - 固定時段與有目標時間的浮動事項不寫進這裡，每次依時間計算（`lib/log.ts` 的 `habitItems`）。
  - 舊資料裡手動勾的值還留著（起床的 `sleep` 讀取時拿掉），但畫面不再提供勾選。
- `log` 是實際紀錄：按開始、結束記下的每一段，`ref` 是任務或浮動事項的 id。
  - 沒有 `end` 的是正在進行的。
  - `cut` 是被浮動事項打斷，`float` 是浮動事項，`long` 是超過預定長度後回答過還在做。
  - `part` 是從這一段開始換成下一個內容（例如單元二），次數多算一次（`lib/log.ts` 的 `partsOf`）；同一個任務的第一段不看這個標記。
- `pending` 是暫待區：調整時間表時拿出時間表、還沒決定要不要做的任務。  
  時間是拿出前的時間。
- `confirmed` 是舊版按過「保存當天時間表」、已經定稿的日期，這些日子不能再調整時間表。  
  現在只剩「確認」，不會再產生新的定稿紀錄。
- `recover` 有紀錄的日子就是勾了恢復模式，值是勾選當下這一天已經過的分鐘數（1080 就是 18:00）。  
  結束時間晚於這個值的運動時段才取消，所以勾選前已完成的運動不會被劃掉。
- 舊版的 `modes` 會在讀取時轉換：選過恢復模式的日子轉成 `recover`（值為 0），存檔後 `modes` 就不再出現。

## 專案結構

```
index.html               頁面骨架（地標、跳過連結、導覽）
vite.config.ts           Vite 設定，內含存檔 API（寫入 data/）
data/                    使用者紀錄（不進 Git）
docs/
  development.md         開發說明（這份文件）
  rules.md               規則：作息、習慣與專案制度
scripts/
  check-contrast.mjs     對比與字級檢查
src/
  main.ts                進入點：路由、事件處理、重繪與焦點保留
  state.ts               目前檢視的日期與路由
  tour.ts                導覽：一步一步框出區塊並說明，按「導覽」從第一步開始
  strip-drag.ts          時間條上拖動任務：整塊移動與改長度，放開時重排
  list-drag.ts           清單的拖曳排序：按住把手上下拖，放開才改順序（設定頁的先後階段、習慣與回顧問題）
  types.ts               型別定義
  config/
    schedule.ts          預設的每週範本、預設的就寢時間、每天的主題
    habits.ts            預設的習慣與每週目標、調整與恢復的說明、預設的回顧問題
    terms.ts             「規則」頁：時段的種類、取捨順序、開始與結束、完成與次數的判斷規則
    tour.ts              每頁導覽的內容
    kinds.ts             內建的螢光筆色板與算對比用的顏色、內建類型、預設的類型
  lib/
    time.ts              時間計算、判斷目前時段與已完成
    blocks.ts            時段的純運算：範本轉成時段與浮動事項、驗證、分類、拖動、衝突與分排
    log.ts               實際紀錄：開始、結束、中斷與繼續、固定時段自動結束、自動勾選習慣、確認調整時整份換掉
    draft.ts             調整時間表時的草稿：做過的照實際、有做切換、插入、刪除、設成固定、拖動、暫待區、衝突、確認
    schedule.ts          讀取每週範本與某天實際的時間表、恢復模式、儲存調整
    habits.ts            每週完成次數
    kinds.ts             類型與習慣的查詢：名稱、螢光筆 class、對應的習慣（照設定檔），自訂色的 CSS
    color.ts             自訂螢光筆顏色的對比計算：調亮度到淺色、深色模式都合格
    store.ts             載入、儲存、舊資料轉換
    motion.ts            動態工具：是否減少動態、填錯時搖晃欄位
  components/            元件：傳入資料、回傳 lit-html 模板的函式
    hero.ts              「現在」區塊與進度尺
    timeline.ts          時間表（實際與計畫合在一起的一般列、調整中的列）與底色說明
    adjust.ts            調整時間表的入口、說明與底部按鈕
    time-strip.ts        橫向時間條本身：調整時間表與設定頁共用，重疊時分排，空白寫休息
    day-strip.ts         調整時的時間條加上衝突清單與會合併的清單
    habit-list.ts        今日達標：每個習慣今天的項目完成了幾個，起床晚了寫出時間
    check.ts             完成的記號：打勾，報讀器念「完成」
    day-chips.ts         日期選擇
    day-card.ts          「本週」頁的每日卡片
    week-nav.ts          週導覽與週標題，含跳到日期與月曆開關
    month-cal.ts         週導覽下面展開的月曆
    view-head.ts         每個畫面的頂端標題與導覽按鈕
    time-range.ts        時間範圍（09:00–10:30）
    pending.ts           暫待區
  views/                 每個畫面一個檔案，只負責把元件組起來
    today.ts             今天
    week.ts              本週
    review.ts            回顧與備份
    terms.ts             規則
  styles/
    _tokens.scss         顏色 token 與深色模式
    _base.scss           重設、字型、焦點框、動態與高對比設定
    _layout.scss         頁面骨架與版面
    _components.scss     各元件樣式
    _mixins.scss         斷點
    main.scss            匯入以上檔案
```

## 如何修改

- **改畫面**：畫面的區塊在 `src/components/`，`src/views/` 只負責組合。
  - 元件是一般函式，傳入資料、回傳 lit-html 的 `html` 模板。
  - 不用 `LitElement`：Shadow DOM 會切斷 `aria-describedby`、`<label for>` 這類跨元件的 id 關聯，全域樣式也進不去。
  - 文字直接放進 `${}` 就會自動跳脫，不要自己組 HTML 字串。
  - 表單欄位的值用 `.value=${live(...)}`、勾選用 `.checked=${live(...)}`，換天或換週時才會更新。
  - 事件不綁在模板上，統一由 `main.ts` 在 `#main` 上委派處理。

- **改時間表**：在「設定」頁改，存在 `data/settings.json` 的 `template`（格式見上面的資料結構）。
  - 畫面在 `src/views/settings.ts`，事件在 `src/settings-page.ts`。
  - 整份設定的草稿（每一天、先後階段、復原）在 `src/lib/settings-draft.ts`，某一天的草稿與儲存前的檢查在 `src/lib/template-draft.ts`。
  - `src/config/schedule.ts` 的 `DEFAULT_TEMPLATE` 只在設定檔沒有範本、或按「還原成預設」時使用。
  - 自由時間與彈性時間不用寫，活動之間留空就是空白。
  - 就寢時間在「設定」頁每週範本的那一天改，每天可以不同。時段名稱照 `src/config/terms.ts` 的用詞。
  - 只想臨時改某一天，用畫面上的「調整時間表」。
- **改類型或任務對應的習慣**：在「設定」頁改，存在 `data/settings.json` 的 `types`。`kinds.ts` 的 `DEFAULT_TYPES` 只是第一次執行時的預設值。
- **改習慣或每週目標**：在「設定」頁改，存在 `data/settings.json` 的 `habits`。`habits.ts` 的 `DEFAULT_HABITS` 只是第一次執行時的預設值。
- **改回顧問題**：在「設定」頁改，存在 `data/settings.json` 的 `questions`。`habits.ts` 的 `DEFAULT_QUESTIONS` 只是第一次執行時的預設值。
- **改名詞、取捨順序或規則頁的說明**：編輯 `src/config/terms.ts`。判斷規則改了，`docs/rules.md` 也要一起改。
- **新增的按鈕**：一律放在清單上方，按鈕前面一個「+」（`.add-mark`），新的項目放在最上面（先後階段例外，新的階段接在最後）。  
  和某個項目有關的新增（例如類型的底色）放在那個項目上，不另外開一區。
- **改說明文字**：畫面上只留當下要用到的一兩句，操作方法寫在 `src/config/tour.ts` 的導覽。  
  每一步用選擇器指向一個區塊，區塊不在畫面上就自動跳過。改了區塊的 id 或 class 要一起改。
- **改顏色**：編輯 `src/styles/_tokens.scss`，改完跑 `npm run check:contrast`。
  - 螢光筆色板要加顏色：`_tokens.scss` 淺色、深色各加一個 `mark-名稱`，`kinds.ts` 的 `MARK_COLORS` 與 `types.ts` 的 `MarkColor` 加上它，`_components.scss` 的 `.hl-*` 清單也加上。對比檢查會自動涵蓋新顏色。
- **改規則**：編輯 `docs/rules.md`。規則若影響程式要同步改：
  - 調整與恢復的說明：`habits.ts`
  - 就寢時間：「設定」頁，預設值是 `schedule.ts` 的 `DEFAULT_SLEEP_TIME`
  - 名詞、取捨順序與規則頁：`terms.ts`
- **記待辦**：還沒完成的工作寫在根目錄的 `plan.md`，這份不提交（列在 `.gitignore`）。  
  每個項目底下用 checkbox 列細項，做完一項就打勾，整個區塊完成後刪掉。

## 設計與無障礙

走印刷品的路線，配色取「清醒專注」。  
刻意避開常見的模板外觀：靛藍漸層、圓角卡片、陰影、膠囊徽章、左側色條。  
目標是 WCAG 2.2 AA，新增或修改 UI、顏色、字體之後，先跑 `npm run check`。

- **配色**：色票全部在 `src/styles/_tokens.scss`。
  - 底色是白色（深色模式是深灰色），文字是藍黑色的墨。
  - 整頁只有一個亮青色，專門標示「現在」與「今天」。
  - 螢光筆的黃最亮，預設給深度工作這類專注的時段，所以最先被看到。類型的底色先從內建色板選（`kinds.ts` 的 `MARK_COLORS`），不夠再用調色盤新增；設定頁只顯示色塊，名稱給閱讀器。內建色由 `check:contrast` 檢查，自訂色新增時自動調到合格。
  - 淺色模式的底色與內容面同為白色，物件的分界靠邊框。
- **字型**：全部是系統字型，不下載網路字型，所以不同電腦上的字形會略有差異。
  - 內文用無襯線字體。
  - 標題、日期與大字用襯線體，優先 Noto Serif TC，找不到時退回其他襯線字體。
- **形狀與標記**：方角，用粗細不同的橫線分段，沒有陰影。
  - 整頁只有「現在」區塊加框，像一張票。
  - 進度條像尺，刻度對齊時鐘，間隔依時段長度變化（`views/today.ts` 的 `tickStep`）。  
    整點最長最粗、半點次之，尺下方寫著「每格幾分」。
  - 現在的時段用青色框圈起來，時段類型用螢光筆底色輔助。
  - 「現在」「今天」「取消」是印章式的外框標記。
- **對比與字級**：
  - 一般文字至少 4.5:1（螢光筆底色上的文字也一樣），邊框、焦點框、進度條至少 3:1。
  - 任何文字不小於 14px，字級與間距一律用 rem。
  - `check:contrast` 會編譯 SCSS，淺色與深色各檢查一遍，任何一組不合格就失敗。
  - 新增顏色配對時加進 `scripts/check-contrast.mjs` 的 `PAIRS`，字級門檻是 `MIN_FONT_PX`。螢光筆色板（`mark-*`）的每個顏色自動檢查，不用另外加。
- **不只靠顏色**：螢光筆底色只是輔助，時段類型本來就寫在文字裡。
  - 現在的時段有青色外框與「現在」標記。
  - 已過的時段有底色，任務另外有 ✓、「沒做」這類狀態標記，沒有標記的固定時段補上只給閱讀器的「已過」。
  - 達標有文字「達標」，今天有方塊或外框的形狀。
  - 選中的按鈕靠墨色實心與 `aria-pressed`。
- **鍵盤與閱讀器**：
  - 全部用原生元件，Tab 順序等於視覺順序。
  - 有跳過連結與地標，輸入欄位都有 label。
  - 換頁後焦點移到頁面標題。
  - 導覽是原生 `<dialog>`：Esc 關閉、左右鍵換步，換步時播報內容，關閉後焦點回到「導覽」按鈕。
  - 重畫由 lit-html 處理，只改動有變化的地方，所以焦點不會跑掉，每分鐘更新「現在」也不會打斷閱讀器。
  - 主要控制項至少 44px 高，其餘不小於 24px。
- **縮放與系統偏好**：
  - 寬度 320px 不出現橫向捲軸，文字放大 200%、調整行距與字距都不破版。
  - 跟隨淺色／深色、減少動態、提高對比。
  - 動態只用在完成的回饋：結束任務時，「現在」的任務名稱移進時間表那一列（View Transitions API，不支援的瀏覽器直接換畫面）；今天的習慣變成完成時，打勾像蓋章一樣蓋上去。  
    填錯的欄位會左右輕搖一下（`lib/motion.ts` 的 `shake`），錯誤原因照樣寫在訊息區。  
    要求減少動態時這些都不播放。
  - 設定頁的先後階段、習慣與回顧問題可以按住把手上下拖來排順序（`list-drag.ts`）。把手對閱讀器隱藏，鍵盤與閱讀器用每一列的順序選單。
  - 設定頁的每一節可以收合：標題是按鈕（`aria-expanded`），一開始都收起來，展開與否在換頁後保留。儲存時有錯，會自動展開出錯的那一節。
  - Windows 高對比模式下，選中、完成與目前時段改用系統色。  
    螢光筆底線會關閉，避免變成蓋住文字的粗線。
