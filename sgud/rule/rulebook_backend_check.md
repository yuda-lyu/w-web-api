# 規則帳本:檢查函數、存取宣告、失敗出口、選項讀取(w-web-api)

本檔為 `rulebook.md` 之分冊(2026-12-28 新建; 設計紀錄 ADR-065、ADR-066; 跨套件規格〈服務端之檢測原則〉D1～D3、D5、D6 與〈輸入參數之檢測機制〉).

### R-CHECK-01 部署方檢查函數: 只認恰為 `true`、每次呼叫有時限、未得出結果即拒絕並記一筆警告

- **規則**:
  - `verifyClientUser`、`verifyAppUser`、`opt.isAllowTarget` 之結果恰為布林值 `true`(或解析為 `true` 之 Promise)才通過; `false` 為一般之否決, 不另記警告; 其他任何值(含 `1`、`'y'`、物件、`undefined`)拒絕並記 `inject-<名>-fail`, `reason: 'notBoolean'`, 只記型別.
  - `getUserByToken` 與上列三者每次呼叫限時 `opt.checkTimeoutMs`(預設 10000 毫秒, 無效取預設; 同值交 w-serv-hapi 之 `checkTimeoutMs`, 其限制之連線檢查內依序呼叫兩個函數, 故資料通道另受合計之限), 逾時視同失敗(查無或不通過), `reason: 'timeout'`; 其後才得到之結果捨棄, 不成為未處理之拒絕.
  - 連線檢查合計逾時者, 框架已先拒絕該請求: 日誌記 `verifyConn` 之錯誤(`err: 'verifyConnTimeout'`), 不記成通過.
  - 一律經 `server/wrapInjected.mjs`, 呼叫站點不自行判定真假值、不自行計時.
  - `isAllowTarget` 之拒絕原因分開記: `isAllowTarget`(回 `false`)／`isAllowTargetNotBoolean`／`isAllowTargetTimeout`／`isAllowTargetError`; 首跳在 `proxyRequest-target`, 轉址跳在 `proxyRequest-redirect`. 對外一律 `errReqTargetNotAllowed`.
- **站點全集**(4 個檢查函數, 皆已套):

| 函數 | 包裝處 | `onlyTrue` |
|---|---|---|
| `getUserByToken` | `WWebApi.mjs` `wrapInjectedLog` | 不適用(回傳使用者物件, 失敗值 `null`) |
| `verifyClientUser`、`verifyAppUser` | `WWebApi.mjs` `wrapInjectedLog` | 是 |
| `isAllowTarget` | `procProxy.mjs` `checkAllowTarget`(逐次建立, 使並行請求之原因互不影響) | 是 |

- **盤點指令**: `git grep -nE "wrapInjected(Log)?\(" -- server`(應 5 行: `WWebApi.mjs` 4〔包裝器內 1、指派 3〕、`procProxy.mjs` 1).
- **驗證**: `unit-wrapInjected` WRAP-009～014; `unit-procProxyTarget`(非布林、不落定); `api-accessRoute` AR-003(檢查函數 × 站點 × 非布林值)、AR-004(不落定 × 站點, 以 `checkTimeoutMs: 1500` 注入, 不等 10 秒; 含合計逾時之案)、AR-007(`opt.proxyMaxBytes`).

### R-SYNC-PREAUTH-01 `POST /syncAndReplaceTabs` 於收取請求本體之前驗證呼叫者, 處理函數內再驗一次

- **規則**:
  - `onPreAuth` 掛點 `checkSyncCaller` 與處理函數共用同一個 `verifySyncCaller`; 未通過者不收取、不解析本體即回覆, 狀態碼與內容同處理函數之失敗(HTTP 200、`{ state: 'error', msg: <語系鍵> }`).
  - 先驗呼叫者, 後驗 `keyTable`、`group`、`rows`.
  - 掛點於 `onPreStart` 內加入, 故自第一個請求起有效; 只處理該路由.
- **已知限制(設計事實)**: 未通過者之本體不收取, 回覆後連線即關閉; 本體很大而仍在傳送之呼叫端可能只看到連線中斷. 不以「收下丟棄」換取必得回覆(與〈服務端之檢測原則〉D3 不符). 通過之請求, `getUserByToken` 與 `verifyAppUser` 各被呼叫兩次, 通過之記錄只有一筆.
- **盤點指令**: `git grep -nE "verifySyncCaller|checkSyncCaller" -- server/WWebApi.mjs`(應 10 行: 定義各 1、使用 `verifySyncCaller` 2、掛載 1, 其餘 5 行為註解).
- **驗證**: `api-accessRoute` AR-005; `api-accessMatrix` 之「token 與 keyTable 皆無效」案.

### R-ACCESS-01 對外路由與函數須逐一列入授權對照表, 並宣告存取方式

- **規則**: 本套件自訂之 hapi 路由每一條都給 `gate`(w-serv-hapi 之必要宣告; 三條皆為 `'public'`, 由處理函數自行驗證); 每一條路由與每一個可由前端呼叫之函數, 在 `test/tools/accessTable.mjs` 有一列(等級、驗證函數). 新增者先加列.
- **盤點指令**: `git grep -nE "gate: 'public'" -- server`(應 3 行); 對照由 `unit-accessTable` 以語法樹讀出實際開放者逐一比對.
- **驗證**: `unit-accessTable` ACC-001～004; `api-accessRoute` AR-001(執行中之伺服器所註冊者恰為表列者); 各呼叫者實際得到之結果由 `api-accessMatrix` 逐格驗.

### R-OUTKEY-01 對外之失敗結果只有本套件之語系鍵, 單一出口

- **規則**: 三條路由(`wrapRouteErrLog`)與 `kpFunExt` 全部函數(`wrapErrLog`)之失敗, 皆經 `server/outKey.mjs` 之 `createErrOut`: 已知鍵(`procLang` 之鍵)原樣交出並記 `{ event, err: <鍵> }`; 其餘一律 `anUnexpectedErrorOccurred`, 記 `{ event, msg, err: <摘要> }`, 不寫原文. 部署方以 `kpLangExt` 另加之鍵不計為本套件之失敗鍵.
- **站點全集**: 路由 3＋呼叫者驗證掛點 1(`wrapRouteErrLog`), `kpFunExt` 6(`wrapErrLog`), 皆已套.
- **盤點指令**: `git grep -nE "wrapRouteErrLog\('" -- server/WWebApi.mjs`(應 4 行)、`git grep -nE ": wrapErrLog\('" -- server/WWebApi.mjs`(應 6 行).
- **驗證**: `unit-outKey` OUTKEY-001～006(005: 伺服端含子資料夾, 以字面值 reject 或 throw 之鍵皆在語系檔內; 006: 語系檔三個選項給了而無效視同未給並於 `debug` 警告); `api-accessRoute` AR-006.

### R-OPT-01 建構選項全部經 wsemi `getOptReader` 讀取; 影響安全、刪除、寫入位置或上限者, 給了而無效即拋

- **規則**:

| 選項 | 無效時 | 理由 |
|---|---|---|
| `serverPort`、`proxyAllowInternal`、`proxyAllowList` | 建構即拋 `invalid opt.<鍵>`(不含所給之值; 讀取即拋錯者亦同) | 聽錯埠或放寬代發目標皆不得無聲 |
| `isAllowTarget`、`proxyMaxBytes`、`logNumKeep`、`logFd` | 建構即拋 `invalid opt.<鍵>: must be …`(不含所給之值) | 退回預設等於沒有檢查、沒有上限、刪掉不該刪之日誌檔, 或把日誌寫到他處 |
| `checkTimeoutMs`、`logInterval`、`kpLangExt`、`webName`、`webDescription`、`webLogo`、`subfolder`、`urlRedirect`、`language`(只收 `'eng'`、`'cht'`) | 取預設; `opt.debug` 為 `true` 時每鍵警告一次 | 預設值即安全值, 或只影響顯示 |
| `showLanguage` | 取 `'n'`(未給取 `'y'`); 警告同上 | 原即只認 `'y'`, 其他值一律不顯示 |
| `lockExternalRows`(收 `'y'`、`'n'`、`true`、`false`) | 取 `'y'`; 警告同上 | 未知值一律維持鎖定(R-EXT-LOCK-01) |
| `provideTabs` 之 `timeoutMs` | 取預設 300000 | 同上 |

- 任何會拋錯之讀取須在副作用(建立日誌、資料庫、伺服器)之前.
- `null` 視為未給. 不以 lodash `get(opt, …)` 或 `opt.x` 直接取值(2027-01-01 起全部 18 鍵皆經同一個讀取器 `rd`; 原六鍵以 `get` 取值, 給 `null` 時首頁檔為空檔). 交給 `srLogInit` 者為 `rd.rest(['logFd'])` 加上已檢查之 `logFd`, 不展開 `opt`.
- 新增選項者: 先決定屬上表哪一列, 再同改 JSDoc、README〈API 一覽〉、`api-optRead` 之逐鍵輸入.
- **盤點指令**: `git grep -nE "getOptReader\(" -- server`(應 4 行: `WWebApi.mjs`、`procLang.mjs`、`provideTabs.mjs`、`srLog.mjs`).
- **驗證**: `unit-wwebapi-opt` R-OPT-01 五案; `api-optRead` OR-1～OR-3b(真伺服器: 逐鍵之未給、`null`、有效、空字串、無效, 驗首頁檔、網站資訊與提示); `unit-staEvent-golden` SRLOG-001; `unit-provideTabs` PROVIDE-009、010.
- **首頁檔**: 以 `fsReadText` 讀、`fsWriteTextAtomic` 寫, 結果經 `chkFsResult`; 內容相同者不重寫; 寫不成時現檔不變、不留暫存檔, 記 `boot-genEntry` 而服務照常. 驗證: `api-optRead` OR-4、OR-5.

### R-PATH-01 寫入或讀取位置之路徑: 給了而無效即拒, 相對路徑於建構當下轉為絕對路徑, 其後只用該值

- **規則**:
  - `logFd` 以 `rd.strictPath` 判定(非空字串、不含 NUL), 無效即拋 `invalid opt.logFd`, 先於建立日誌檔與開資料庫; 有效性只在 `WWebApi.mjs` 判斷一次, `srLog.mjs`、`staLogsCore.mjs` 不自行退回預設.
  - 先檢測再轉: 於同一同步段內以 `path.resolve` 轉為絕對路徑, 其前不得有等待; 對外訊息不含路徑.
  - 理由: 下游多於每次使用時才換算相對路徑, 建構後 `process.chdir` 即讀寫另一處之同名項目.
- **站點全集**(本套件對外入口所收或所定之相對路徑):

| 站點 | 使用時點 | 判定 |
|---|---|---|
| `opt.logFd`(日誌寫入與統計讀取) | 寫入端 w-syslog 於建立時轉絕對; 統計於每次呼叫時讀 | **已套** |
| 靜態檔夾 `dist`／`node_modules/w-web-api/dist`(`pathStaticFiles`) | w-serv-hapi 於每次請求時解析 | **已套** |
| 表時間戳檔 `tableTags-web-api.json`(`fpTableTags`) | 下游每次讀寫時解析 | **已套** |
| 資料庫連線字串 `url`、`db` | 交 ORM, 於建構當下開啟(同步段內) | 刻意不套: 可為網址(如 `mongodb://…`), 本套件不判斷其種類; `w-orm-lmdb` 已於當下定案(OR-7 一併驗) |
| 上傳暫存夾 `./uploadTemp` | w-conver-hapi 自定之預設, 本套件未提供選項 | 刻意不套: 本套件沒有上傳功能, 非本套件之入口 |
| `resolveShellWorker` 之 (c) 後備(`process.cwd()`) | 第一次統計時 | 刻意不套: 只在套件位置與模組解析皆找不到 worker 檔時用於尋找套件自己之檔, 不收外部路徑 |
| `srv.mjs`、`g_*.mjs` | 執行檔, 啟動時同步讀取 | 不適用 |

- **盤點指令**: `git grep -nE "path\.resolve\(" -- server/WWebApi.mjs`(應 6 行: `logFd`、`pathStaticFiles`、`fpTableTags` 各 1, 首頁檔之組檔名 3).
- **驗證**: `unit-wwebapi-opt` R-PATH-01(無效值逐種, 且未建立日誌夾與資料庫); `api-optRead` OR-7 三案(子行程於甲夾呼叫、返回後立即換到有同名項目之乙夾: 日誌、統計、首頁、靜態檔、表時間戳檔、資料庫皆在甲夾, 乙夾逐檔未變; 給絕對路徑者相同).

### R-LANG-EXT-01 `opt.kpLangExt` 之某鍵無效者只略過該鍵

- **規則**: 值須為非空物件(逐語系文字); `null`、字串、陣列、空物件等略過該鍵(內建鍵維持內建文字, 新鍵不加入), 其餘照用, `opt.debug` 為 `true` 時提示一次, 伺服器照常啟動. 套用次序: 內建 → `kpLangExt` → `webName`、`webDescription`(後者優先).
- **站點**: `server/procLang.mjs` 一處, 已套.
- **驗證**: `unit-procLang` PL-001～004; `api-optRead` OR-6.

### R-PROXYLIMIT-01 代發請求之輸入與回應上限

- **規則**: `method` 給了而不是合法之方法名(RFC 9110 token, 於轉大寫之前判定) → `errReqMethodInvalid`; `headers`、`query` 之值限文字、有限數字、布林值, 其餘 → `errReqParamInvalid`; `timeout` 之數值大於 300000(含超過安全整數者與 `Infinity`) → `errReqTimeoutTooLong`(拒絕而不截短), 無效取 30000; 回應本體以解壓縮後之位元組邊收邊計, 超過 `opt.proxyMaxBytes`(預設 50 MiB) → 中止連線並回 `errProxyResponseTooLarge`, 不交出部分內容.
- **停止為終態**: `procProxy.close()` 之後, 新請求與等候 `isAllowTarget` 中之請求(首跳與各轉址跳)一律不送出, 回 `errProxyRequestFailed`. 判斷與取得連線池之間不得有 `await`. 驗證: `unit-procProxyTarget`「close」三案、`unit-procProxyTransport`「close 後再發請求」.
- **占位長於請求**: `cacheSt` 之 `timeExpire` 須大於 `calcProxyMaxMs(checkTimeoutMs)`. 驗證: `unit-lockSave` UNIT-LS-006.
- **盤點指令**: `git grep -nE "errReqMethodInvalid|errReqParamInvalid|errReqTimeoutTooLong|errProxyResponseTooLarge" -- server`(應 10 行: `procProxy.mjs` 與 `procLang.mjs` 各鍵 1, 其餘為註解與 JSDoc 各 1).
- **驗證**: `unit-procProxy` PROXY-027～033(上限之文字與程式之常數由同檔比對).
