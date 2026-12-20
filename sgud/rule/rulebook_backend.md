# 規則帳本分冊:後端與外部同步(w-web-api)

> 本分冊自 `rulebook.md` 依類型拆出(2026-10-22, 全域 §14 過長整理); 節號與標題不變、內容只搬不刪; 索引見 `rulebook.md`.

## 後端錯誤契約(對應 ADR-015 / ADR-029 / ADR-030)

| 規則 | 站點全集 | 判準 | 盤點指令 |
|---|---|---|---|
| proc 層可預期錯誤一律 `reject('errXxx')`, key 須存在於 `server/procLang.mjs`(eng + cht) | `procProxy` / `procApis` / `WWebApi`(route + kpFunExt)/ `staLogsCore`(`errTimeLengthInvalid`) | 已套(含 `syncAndReplaceTabs` 逐列檢核 `errRowInvalid`, ADR-031); **例外**(2026-09-29, ADR-034): 雙擊防護之占位衝突 key `saveInProgress` / `deleteInProgress` / `requestInProgress` 無 err 前綴(四專案共用名), 經 `server/lockSave.mjs` 之 errKey 變數 reject, 不在左列盤點指令範圍 | `git grep -ho "reject('err[A-Za-z]*')" -- server \| sort -u` 逐一對照 `procLang.mjs`; 例外另以 `git grep -n "InProgress" -- server` 對照 |
| `syncAndReplaceTabs` 之 rows: 陣列層 `isarr && length>0`(`errRowsInvalid`), 逐列(物件 + `kpRequiredFields` + `srcKey`, 來源鍵規則見 R-SYNC-1／R-IMPORT-01; 列帶 `id` → `idNotAllowed`)檢核在寫入之前(`errRowInvalid`, srLog 記 index/field[/reason]) | `WWebApi.parsePayload` / `syncAndReplaceTabs`(陣列層); 列級檢核自 2026-10-23(ADR-043)移至 `server/syncApis.mjs`; `server/checkSyncRows.mjs` | 已套(ADR-031; 主鍵 ADR-038; 來源鍵規則 R-IMPORT-01); 守 `test/api-http.test.mjs`「逐列檢核」(原 4 case + 主鍵 5 case)、`test/unit-syncRows.test.mjs`、`test/unit-syncApis.test.mjs`、`test/api-import.test.mjs` | `git grep -n "rejectRow\|checkRowIds" -- server/syncApis.mjs` |
| proxy: headers/query 接受物件或有序鍵值對, 重複鍵不收斂(query 逐對 append; 標頭由 `Headers` 依 Fetch 合併); 轉址 `redirect:'manual'` 手動跟隨、每跳重驗 `isAllowTarget`(建構子 `opt.isAllowTarget` 接線)與內建目標位址政策(預設拒絕內網與本機, R-PROXYTARGET-01, api-run02)、上限 20 | `procProxy.toPairs` / `proxyRequest`; 前端 `mShare.kvRowsToPairs` | 已套(ADR-031); 守 `unit-procProxy` PROXY-011~016、e2e-apitest E2E-013/014 | `git grep -n "redirect: 'manual'\|isTargetAllowed\|kvRowsToPairs" -- server src` |
| 錯誤路徑須 `srLog.error({ event, err })` 記 err-key | kpFunExt 經 `wrapErrLog`; HTTP route 經 `wrapRouteErrLog`; `verifyConn` 兩處 | 已套 | `git grep -n "wrapErrLog\|wrapRouteErrLog\|srLog.error" -- server/WWebApi.mjs` |
| 憑證不落 stdout / srLog | wsemi `maskDiagToken`／`maskDiagHttpUrl`(2026-12-18 起取代本地 `server/maskLog.mjs`, ADR-064) 與 `server/wrapInjected.mjs`(W 契約) | 已套(2026-09-24 ADR-033); 規則、站點全集與盤點指令見下節「權杖外洩防護」(原盤點指令 `console.log.*token \| grep -v maskTok` 會命中只含字串常值之固定訊息, 不再使用) | 見下節 |
| 請求內容原文送出, proxy 不解析不代換; DEL → DELETE 於送出與 cURL | `LayoutContentTest.submitSend`、`LayoutContent.curlOf`、`mShare.methodToHttpVerb`、`procProxy`(TextEncoder 位元組) | 已套 | `git grep -n "methodToHttpVerb\|j2o(rawBody)" -- src`(後者應為空) |
| 前後端共用函數放 `src/plugins/mShare.mjs`, 元件以 `vo.$s.*` 取用 | `METHODS`、`isJsonContainer`、`dataToText`、`methodToHttpVerb`、`escapeHtml`、`jsonHighlight`(docs + 測試分頁共用)、`kvRowsToPairs` | 已套 | `ls src/utils 2>/dev/null`(應不存在); `git grep -n "jsonHighlight" -- src \| grep -v mShare`(應只剩 `$s.jsonHighlight` 呼叫) |
| 失敗／非預期例外通知走 `showCheckYes`(先 `updateLoading(false)`), 不用自動消失之 `$alert` toast; 有副作用之送出開頁面層 loading | `LayoutContentEdit`(存／刪)、`LayoutContentTest.submitSend` | 已套(ADR-031) | `git grep -n "\$alert(" -- src/components`(應為空) |
| 自訂主題區禁原生 `<select>`(全域 §10.6-3); 自製下拉之固定寬度須計算 | `LayoutContentStats` 時間範圍 `WTextSelect`(`timeGroupSelWidth`) | 已套(ADR-031; 量測表見 `spec/流程_統計資訊.md`) | `git grep -n "<select" -- src`(應為空) |

## w-serv-orm 設定、資料通道、外部同步與生命週期(對照 ADR-038; 2026-10-14, w-serv-orm 1.1.10 / w-serv-hapi 1.1.6 升版)

規則先於程式: 本節為 run02 實作之依據, 測試由各列之「判準」衍生. 盤點指令一律以 grep 錨點, 不寫死行號.

| 規則 | 站點全集 | 判準 | 盤點指令 |
|---|---|---|---|
| **R-ORM-1** 已移除之 w-serv-orm 設定(`useCheckUser` / `getUserById` / `useExcludeWhenNotAdmin`)不讀、不轉交、不包裝; `WWebApi` 於參數檢核之末、任何副作用(srLog 初始化起)之前呼叫 `checkOptRemoved(opt)`(`w-serv-orm/src/checkOptRemoved.mjs`, 訊息單一擁有者為 w-serv-orm): 未給 / null / false 照常, 其他值建構即拋 Error | `server/WWebApi.mjs`(建構子); `srv.mjs`、`g_mOrm.mjs`(`WServOrm(ds, WOrm, url, db)` 不給 opt); JSDoc、`README.md` 不出現三鍵 | 已套(2026-10-14); 守 `test/unit-wwebapi-opt.test.mjs`(三鍵 × 6 種值拋該訊息; 未給 / null / false 通過——以 `logNumKeep:-1` 使其後之 srLog 拋自己之錯而觀察「已通過檢查」) | `git grep -n -E "useCheckUser\|getUserById\|useExcludeWhenNotAdmin" -- server srv.mjs g_*.mjs README.md src`(應為空; 測試檔之測資除外); `git grep -n -E "checkOptRemoved\(opt\)\|let srLog = srLogInit" -- server/WWebApi.mjs`(前者行號須小於後者) |
| **R-ORM-2** `opt.serverPort` 未給(undefined / null)取 11005; 有給須為 1–65535 之整數(含數字字串), 否則建構即拋 `invalid opt.serverPort`, 不退回預設(w-serv-hapi 1.1.6 對 > 65535 會靜默改聽 8080) | `server/WWebApi.mjs` 參數檢核 | 已套(2026-10-14); 守 `unit-wwebapi-opt`(0、-1、70000、65536、1.5、'abc'、true 拋且先於 srLog; undefined、null、1、65535、'11005' 通過) | `git grep -n "invalid opt.serverPort" -- server/WWebApi.mjs` |
| **R-DC-1** 資料通道之選項只由 `server/getOptDataChannel.mjs` 產生: `useDbOrm:true`、`kpOrm`=woItems、`tableNamesExec`=`tableNamesSync`=ds 之全部表、**`methodsExec: ['select']`**(同步所需; 寫入只經 kpFunExt 之 saveApi / deleteApi, 收斂於驗證、funNew、lockSave、kmx, ADR-034); `authorizeExec` 只放行 userId 非空字串之 select, 其餘 `srLog.error({ event:'authorizeExec', err:'errUserNoPermission', tableName, methodName })` 後 `reject('errUserNoPermission')` | `server/getOptDataChannel.mjs`; `server/WWebApi.mjs` 以展開方式交給 WServHapiServer | 已套(2026-10-14); 守 `test/unit-dataChannel.test.mjs`(evem 建構 w-serv-webdata 伺服端: select 放行; insert / save / del 不存在; userId 空拒絕並記 log)、`test/api-dataChannel.test.mjs`(真後端: getFuncList 不含寫入、直打 `apis.save` 失敗且 DB 不變、`apis.select` 回 seed 筆數) | `git grep -n -E "methodsExec\|authorizeExec\|useDbOrm" -- server`(只在 `getOptDataChannel.mjs`) |
| **R-SYNC-1**【2026-10-23 api-run04, ADR-046 更新: 檢核對象改為 `srcKey` 值(以 `{ id: srcKey }` 形狀傳入 `checkRowIds`); 外部不得送 `id`(列帶 id → `idNotAllowed`); 下文 (a)(b)(c) 適用於 srcKey, (d)「不屬他群組」與 `pickRowIds`／`String(id)` 跨群組查詢隨「以 id 代替 srcKey」之相容移除(srcKey 之命名空間為各 group 自己, 他 group 同值不衝突); 以下舊文留作歷史】 `/syncAndReplaceTabs` 之逐列檢核全部在 `delAll` 之前: ①每列為物件 ②b64 還原後必填(name / url)非空 ③主鍵(`server/checkSyncRows.mjs` 之純函數): 有給之 id(非空字串或**有限**數字; NaN、±Infinity 於本函數視為未給〔2026-11-23 排程第 570 項更正: 原稱「同 w-serv-orm 1.1.11 之補值規則」於 w-serv-orm 第 568 項後不成立——1.1.52 對之整批 reject 而非補主鍵; 本函數判定不改, 其唯一呼叫端傳入已驗證之非空字串 srcKey, 該路徑不可達; 見 ADR-040 Update、`unit-syncRows` SR-570a／b／c〕)須 (a) `clearXSS` 不改寫(同 w-serv-orm `getMapOrm.mjs` 之 `getItemsIdXSS` 判準) (b) UTF-8 ≤ 1978 位元組(取自 LMDB 鍵長上限) (c) 同批不重複 (d) 不屬他群組(資料庫中同 id 之列 group 不同; 以 `select({ id: { $in: ids } })` 查); **主鍵一律以 `String(id)` 正規化**: w-serv-orm 1.1.11 起字串型 id 欄之有限數字主鍵於 procOrm 之寫入、刪除與查詢條件一律以其字串形式處置(123 存為 '123'、回應之 id 為 '123'), 故 123 與 '123' 為同一主鍵; 跨群組查詢以 woItems 直呼(不經 procOrm 之轉型), 故 `pickRowIds` 一律回傳 `String(id)` 並以字串去重(2026-10-14 定案, 依 w-serv-orm 之 `建議w-web-api調整.md`; 原載「保守作法、主鍵語意待確認」作廢; 修改前 pickRowIds 保留數字使數字主鍵之跨群組同鍵漏判); 空 id(`''` / 未給)照常由 w-serv-orm 補; 任一違反 → `errRowInvalid`, srLog 記 index / field(`id`) / reason(`xss` / `bytes` / `dup` / `group`), 既有資料不動. 成功回應之 msg(procOrm insert 之回傳)中數字主鍵之 id 為字串(對外行為變更, README Behavior notes、ADR-038) | `server/syncApis.mjs`(2026-10-23 自 `WWebApi.syncAndReplaceTabs` 移入; 規則改適用於來源鍵 `srcKey`〔2026-10-23 run04 起不再有「無則 `id`」〕, 之後於「有效來源鍵」之差異同步); `server/checkSyncRows.mjs` | 已套(2026-10-14; 數字主鍵之字串化同日依 w-serv-orm 1.1.11 改; 回應於 2026-10-23 改為四類計數, 數字主鍵「回應之 id 為字串」不再成立——以庫內查詢驗); 守 `test/unit-syncRows.test.mjs`(純函數各分支, 含 1978 / 1979 位元組與中文 659 / 660 字邊界、NaN／±Infinity 視為未給; run04 已移除 `pickRowIds` 及其案)、`test/api-http.test.mjs` 逐列檢核(四種違反各一案: errRowInvalid 且群組列數不變; 1978 位元組之 id 與不帶 id 之列照常寫入; 數字主鍵存為其字串形式且回應之 id 為字串、跨群組同鍵(數字與其字串形式)皆拒——run04 已改寫為 srcKey 版: 標記／超長／同批重複／恰 1978 位元組、數字 srcKey 拒收、srcKey 與他群組某列 id 同值不配對、I13 缺 srcKey／只送 id／並送／混批) | `git grep -n "checkRowIds\|rejectRow(" -- server/WWebApi.mjs` |
| **R-ERR-1** procOrm / ORM 之失敗字串不外露給前端與外部呼叫端: 寫入類(save / insert / del / delAll) → `saveWriteFail`、讀取類(select) → `getDataError`; srLog 之 `orm` 欄只記 `getDiagBriefErr` 摘要(2026-12-18 起, R-LOG-01; 原字串含主鍵與值, 不寫); 本套件自身之 key(如 lockSave 之 `saveInProgress`)不經此映射 | `server/ormErrKey.mjs`(單一實作); 使用點: `procApis`(saveApi / deleteApi / getApisList 之 procOrm)、`syncAndReplaceTabs`(查他群組之 select → getDataError; delAll / insert → saveWriteFail)、`getOptDataChannel` 之 operOrm | 已套(2026-10-14); 守 `unit-procApis`(save / del 失敗回 saveWriteFail 並記 log、占位仍釋放; getApisList 失敗回 getDataError、Error 只記名稱)、`unit-dataChannel`(select 失敗回 getDataError) | `git grep -n "ormFail(" -- server`(應涵蓋上列使用點) |
| **R-RES-1** `WWebApi` 回傳物件之 `stop()` 依序: w-serv-hapi 之 stop → `cst.clear()` → woItems 之 `closeAll()` → `srLog.clear()`; 可重複呼叫(回同一 promise); 建構於資源建立後失敗(WServOrm、WServHapiServer 等)時, catch 內釋放已建立者再原樣拋出. 目的: 呼叫 stop 或建構失敗後, 行程不被本套件之計時器、LMDB、log worker 撐住 | `server/WWebApi.mjs`(建構子尾段與 catch) | 已套(2026-10-14; 釋放步驟之錯誤以 `error` 事件發出(wsemi `evEmit`, 監聽器自身拋錯亦隔離)、不中斷後續步驟); 守 `test/unit-wwebapi-lifecycle.test.mjs`(子行程: 資料表 ORM 不可監聽 change → WServHapiServer 建構拋錯 → WWebApi 原樣拋出且子行程自行結束)、`test/api-lifecycle.test.mjs`(子行程以 8550 啟動 → HTTP 冒煙 → stop → 埠釋放且子行程自行結束; 另一案: ORM 之 close 拒絕且 error 監聽器拋錯 → stop 仍 resolve、子行程仍自行結束) | `git grep -n "closeAll\|cst.clear()\|srLog.clear" -- server/WWebApi.mjs` |
| **R-PROC-1** 本套件與參考部署(`srv.mjs`)不註冊 `process.on('unhandledRejection'\|'uncaughtException')`; 未處理之 rejection 依 Node 預設終止行程, 重啟交行程管理器(README 與 srv.mjs 註解載明; w-serv-hapi 1.1.6 起亦不代為註冊) | `server/`、`srv.mjs`、`README.md` | 文件化(設計事實) | `git grep -n "process.on(" -- server srv.mjs`(應為空) |

## 打包後之可用性(對照 ADR-039; X1; 2026-10-14, 與 w-web-sso / w-web-perm 同一設計)

規則先於程式: 本節為 X1 實作之依據. 會被打包之範圍＝`toolg/gDistRollup.mjs`(w-package-tools `rollupFile`, format umd, fdSrc `./server`, fn `WWebApi.mjs`)所及: `server/` 與其 import 到之 `src/schema/`(含 `src/schema/tables/apis.mjs` 回引之 `server/filePathToCode.mjs`), 及未列 external 之相依.

| 規則 | 站點全集 | 判準 | 盤點指令 |
|---|---|---|---|
| **R-PKG-1** 打包範圍內之可執行碼頂層不得宣告 `__filename` / `__dirname`(rollup umd 把 `import.meta.url` 換成引用 `__filename` 之墊片且避讓名單不含該名, 本模組或同一 bundle 內任一模組之頂層同名宣告使載入即 TDZ), 亦不得改用 `import.meta.dirname` / `filename` / `resolve`(umd 換成 `undefined`); 以模組位置定位檔案者一律於**首次使用時**解析並快取(`import.meta.url` 只在函數內求值), 解析順序為 `server/staLogs/resolveShellWorker.mjs` 之 (a) 由本模組位置往上找最近之 `package.json`, name 為 `w-web-api` 且其下 `server/staLogs/staLogsCore.shellWorker.mjs` 存在者(最近者名稱不符即不再往上) → (b) `createRequire(本模組位置).resolve('w-web-api/server/staLogs/staLogsCore.shellWorker.mjs')`(被下游再打包) → (c) 同 (b) 以 `process.cwd()` 為基準 → (d) 拋可讀錯誤(含套件名、相對路徑、已試之位置); `runWorker` 解析失敗時 reject 該錯誤而不 spawn, 成功結果快取、失敗不快取; 前提: `.npmignore` 未排除 `server/`(已安裝時 worker 檔存在), 套件無 `exports`(深層路徑可解析)——兩者有變須同步改本規則 | 以模組位置定位者: `server/staLogs/staLogsCore.callWorker.mjs`(`getShellWorkerPath`、`runWorker`; 原 `:8-11` 頂層 `__filename` / `__dirname` 與載入時之 `fpWkDefault`). 刻意不套(非模組位置): `server/maskLog.mjs`、`server/procProxy.mjs` 之 `new URL(…)`(解析使用者網址); `server/WWebApi.mjs` 之 `pathStaticFiles='dist'`、`npmPathStaticFiles='./node_modules/w-web-api/dist'`、logFd、fpTableTags、uploadTemp(皆 cwd 相對, 與打包無關). bundle 內相依: w-syslog 1.0.32 `src/WSyslog.mjs` 同型——2026-10-14 已升 1.0.33(其 `import.meta.url` 只在函數內, 同一設計), dist 冒煙通過(ADR-040, `tmp/run05/dist-smoke.mjs` 之作法); 其餘(w-serv-hapi、w-conver-hapi、w-serv-webdata、w-serv-broadcast、w-sync-webdata、w-serv-orm、w-data-collector、wsemi、lodash-es)之 src 無 `import.meta` 與頂層 `__filename` | 已套(2026-10-14); 守 `test/unit-resolveShellWorker.test.mjs`(RSW-001~007 假套件佈局於 `test/_tmp/unit-resolveShellWorker/`: (a) 名稱相符之源碼與 dist 位置、(a) 名稱不符而旁有同名檔不採用、(a) 相符但缺檔、(b) 模組解析、(c) 僅 cwd、(d) 注入之全失敗、fpSelf 無效; RSW-REAL-001 / 002 本 repo 之 src 與 dist 位置、快取、runWorker 預設定位跑真 worker; SITE-X1-001 / 002 站點不變式)、既有 `unit-staEvent-golden`(WORKER-*)、`e2e-stainfor`. 「由 src 建出 dist → 載入 → 實際觸發一次統計」之測試依賴 w-syslog 1.0.33, 待主控續接時補 | `git grep -n -E "__filename\|__dirname\|import\.meta\|fileURLToPath\|new URL\(\|new Worker\(\|createRequire\|require\.resolve\|process\.cwd\(\)" -- server src/schema`(新檔入版控前加 `--untracked`); bundle 內相依: `grep -rln "import\.meta\|^let __filename" node_modules/<相依>/src` |

## 權杖外洩防護(對照 ADR-033; w-web-sso ADR-068 之 W / M / K 契約)

| 規則 | 站點全集 | 判準 | 盤點指令 |
|---|---|---|---|
| 注入函數(`getUserByToken` / `verifyClientUser` / `verifyAppUser`)只經 `wrapInjected`: srLog 初始化後以包裝版重新指派, 其後才有呼叫(2026-10-14 起刪去第四個注入函數 `opt.getUserById`: w-serv-orm 1.1.9 已移除該設定, 本套件改以 R-ORM-1 於建構時拒絕; 「srLog 須先於 WServOrm」之理由隨之作廢, ADR-033 #5、ADR-038) | 包裝: `server/WWebApi.mjs` 三行 `= wrapInjectedLog(`; 呼叫點 4: `findTokenUser`、`getAndVerifyClientUser`、`getAndVerifyAppUser`、`getUserIdByToken`(行號以盤點指令取, 不寫死) | 已套(呼叫點行號皆大於包裝行; 包裝行只引用不呼叫; 建構子前段只 `isfun()` 不呼叫) | `git grep -n -E "\b(getUserByToken\|verifyClientUser\|verifyAppUser)\(" -- server/WWebApi.mjs` 之每筆行號須大於 `git grep -n "= wrapInjectedLog(" -- server/WWebApi.mjs` 之最末一筆 |
| 上游同步拋錯 / reject 視同否定結果(getUserByToken → `null` 等同查無; verify 系 → `false` 等同無權限); 失敗記 `srLog.warn({ event:'inject-<名>-fail', ...describeUpstream })`, 只含白名單 key 或 `upstreamType` / `upstreamName`, 絕不記原文 | `server/wrapInjected.mjs` | 已套; 守 `test/unit-wrapInjected.test.mjs` WRAP-001~008、`test/api-tokenLeak.test.mjs` | — |
| **白名單同步點**: `ksUpstreamKey` 須與 w-web-sso K 契約之 14 key 完全一致(sso 增刪 helper 之 reject key 時同步改此處與測試複本) | `server/wrapInjected.mjs` 之 `ksUpstreamKey` ↔ w-web-sso `spec/設計要點與取捨.md` ADR-068 對照表 / `server/procLang.mjs`; 測試複本 `test/unit-wrapInjected.test.mjs` 之 `KS` | 已套(2026-09-24 逐一核對 14 個) | `git grep -n -A6 "let ksUpstreamKey" -- server/wrapInjected.mjs` |
| 查無使用者單一規則: token 非字串或回傳非非空物件 → `errUserNotFound`(瀏覽端 / 連線閘 / 應用端共用 `findTokenUser`, `p.checkToken` 呼叫 `getTokenUser`); 資料通道 `getUserIdByToken` 查無 → `srLog.error` 後 reject `errUserIdMissing`(fail-closed, 不執行函數) | `WWebApi.mjs` `findTokenUser`(:384)、`getTokenUser`(:405)、`p.checkToken`(:419)、`getAndVerifyAppUser`(:450)、`getUserIdByToken`(:978)(行號 2026-10-14 隨 ADR-038 更新) | 已套; 守 `api-http`「非法 token」兩案、`api-tokenLeak` E1 / E4 / E5 / E6 | `git grep -n "errUserNotFound\|errUserIdMissing" -- server/WWebApi.mjs`(`errUserNotFound` 只在 `findTokenUser`; `errUserIdMissing` 只在 `checkUser`(欄位缺 id)與 `getUserIdByToken`) |
| 印權杖只經 wsemi `maskDiagToken`(2026-12-18 ADR-064 起取代本地 `maskTok`; 前後各至多 4 字＋長度、陣列逐元素、其他型別只給型別, 語意由 wsemi 自測); 整包 `req.query` 只印鍵名(`getDiagShape`); 轉址網址經 `maskDiagHttpUrl(u, { keepPath: true })`; 錯誤只記 `getDiagBriefErr` 摘要, 不記 message | console 之權杖站點(行號以盤點指令取); `srv.mjs` SSO 例外印 `getDiagBriefErr(err, { nested: ['cause'] })` | 已套 | `git grep -n -E "console\.(log\|error\|warn\|info)\(.*,\s*[^,]*\b(token\|authorization\|query\|headers\|referer\|referrer)\b" -- server srv.mjs \| grep -v -E ":[0-9]+:\s*(//\|\*)" \| grep -v -E "maskDiagToken\(\|getDiagShape\("`(應為空) |
| srLog 之欄位不含權杖、上游原文與資料值(逐站判定見下節 R-LOG-01) | `server/` 之 srLog 呼叫站點 36 處(2026-12-18 掃描) | 已套; 守 `unit-srLogArgsGuard`(R-LOG-03) | `npx mocha --no-parallel test/unit-srLogArgsGuard.test.mjs` |
| message 之使用點不含權杖來源 | `WWebApi.mjs` 之路由回應 Error→message(注入函數已包裝、ORM 失敗已改回語系鍵(R-ERR-1), 能到此者只剩非預期例外; 回應內容, 非 log)、`procProxy.mjs` 之轉址說明(`denyRedirect` 之網址經 `maskDiagHttpUrl`)、staLogs(檔案 / worker 錯誤, 只回呼叫端) | 已套 | `git grep -n -E "\.message\b\|'message'" -- server srv.mjs \| grep -v -E ":[0-9]+:\s*(//\|\*)"` |
| 代打(procProxy)之第三方憑證不入 srLog: 標頭逐對 try/catch 只記名稱(`logText` 單行限長; 名稱本身非法時 `maskDiagToken`)與固定原因; 轉址網址經 `maskDiagHttpUrl`(keepPath); fetch 例外只記 `err` / `errName` / `errCode`(`getDiagBriefErr` 摘要, 本模組逾時記 `TimeoutError`); 回前端 err-key 不變 | `server/procProxy.mjs` | 已套; 守 `unit-procProxy` PROXY-006 / 007 / 017a~c / 018~023、`unit-srLogWrite` SW-007～010 | `git grep -n "srLog.error" -- server/procProxy.mjs` |
| 推送(provideTabs)之 fetch 例外 reject 只含名稱與代碼之新 Error(不帶原 message、不掛 cause); 非 2xx 維持原訊息 | `server/provideTabs.mjs` | 已套; 守 `unit-provideTabs` PROVIDE-001~004 | — |
| 前端 Referer 只送 origin | `public/index.html` `<meta name="referrer" content="strict-origin">` | 已套(使用者視角驗收: `/api/*` 之 Referer 皆為 origin) | `git grep -n 'name="referrer"' -- public/index.html` |
| 範例與參考部署不印權杖值 | JSDoc `WWebApi.mjs:113`、`README.md` 同段、`srv.mjs` | 已套 | `git grep -n "console.log('invalid token'" -- server README.md`(不得帶第二參數) |
| 測試權杖只在非 production | `srv.mjs` 之 `'{token-for-reject}'` / `'{token-for-verify-throw}'`(與 `'sys'` 同守門) | 已套 | `git grep -n "token-for-reject\|id-for-verify-throw" -- srv.mjs`(條件行須含 `NODE_ENV !== 'production'`) |

測試對照(原 `test/unit-maskLog.test.mjs` 之 M 契約測資已隨本地實作刪除, 2026-12-18 ADR-064): `test/unit-wrapInjected.test.mjs`、`test/unit-procProxy.test.mjs`(PROXY-006 / 007 / 017a~c / 018~023)、`test/unit-provideTabs.test.mjs`、`test/api-tokenLeak.test.mjs`(C1 回應＋本次 srLog 檔; 後端以 `genTempSettings({ logFd })` 指向 `test/_tmp/_logs-api-tokenLeak` 並於 after 還原與刪除)、`test/api-http.test.mjs`(查無 key)。指令: `npx mocha --no-parallel test/<檔> --timeout 180000`。stdout(C3 / C4)不在 mocha 內(harness 以 `stdio:'ignore'` 起後端), 由使用者視角驗收腳本以真後端擷取 stdout 驗證。

### R-CONSOLE-01 console 診斷不輸出資料值: 只印鍵名、型別、固定詞彙或錯誤類別(跨套件規格 `dspec/診斷輸出與遮罩.md` D2「預設不輸出資料值」〔使用者 2026-10-29 裁示〕、`輸入參數之檢測機制.md` §6 V20「訊息與 throw 前之 console 皆不含輸入值」; 2026-10-31, api〔任務 20261031023204, 第 191、165 項〕, ADR-057, 取代 ADR-033／048 之「console 印使用者物件, 記錄不修」)

| 規則 | 站點全集(修後 93 站, 工作樹掃描) | 判準 | 盤點指令 |
|---|---|---|---|
| 使用者物件、請求本體、查詢參數、傳入值一律不印值: 物件經 wsemi `getDiagShape`(**2026-11-24 ADR-063 起取代本地 `shapeOf`／`typeOf`／`payloadShape`, 三者已刪**: 只給鍵名, 控制字元與格式字元換 `?`, 單鍵至多 32 字、至多 20 鍵〔其餘 `,...+N`〕, 永不拋錯; 陣列 `(array, length=N)`、空物件 `(keys: none)`、非物件 `(string)`／`(number)` 等型別; 建構參數之 7 站帶 `{ keys: false }` 連鍵名亦不印)、請求本體經 `getDiagShape(本體)` 另附 `'rows'` 與 `getDiagShape(rows)`(筆數或型別, 原 `payloadShape` 之 `rows` 欄); 權杖經 wsemi `maskDiagToken`(2026-12-18 ADR-064 起取代本地 `maskTok`) | 已改 27 站: `WWebApi.mjs` 之 `opt.serverPort`、proxy 政策設定錯誤、`WServOrm`／`WServHapiServer` 建構失敗、`checkUser` 5(4 處 `user`＋`isAdmin` 值)、授權拒絕 2、`userId` 無效 1、`syncAndReplaceTabs` 之 `group`／`keyTable` 2、入口檔缺失與寫入失敗 2、`req.query` 4、`keyTable` 無效 2(非字串、白名單外), 以上 `WWebApi.mjs` 共 22; `srv.mjs` 3(SSO `state`、`verifyAppUser` 之 `user`、`error` 事件); `g_provideApis.mjs` 1; `src/schema/tables/apis.mjs` 1。維持 48 站(字面值、`maskTok`、`payloadShape`、`typeOf`、`pickErrName`／`pickErrCode`、筆數; 〔2026-11-24 ADR-063: `payloadShape`、`typeOf` 之站點已改 `getDiagShape`, `srv.mjs` 之 `pickErr*` 2 站已改 `getDiagBriefErr`〕)。刻意不套 18 站(13 條豁免理由, 見 `test/tools/consoleSites.mjs` 之 `EXEMPT`): `from`／`apiType`／`fnEntryOut`(框架或常數)、`syncApis` 之 `index`／`field`／`reason`、`res.status`、離線工具 `g_auditExternalRows.mjs`(輸出本體即稽核清單)、`g_initialTestData.mjs`／`g_provideApis.mjs` 之 `err`／`r` | 已套: `test/unit-consoleSites.test.mjs` 以 eslint AST 掃描每個 console 站點之每個引數, 只准字面值、樣板字串(其 `${}` 皆安全)、核可之輸出函數、`.length`、`typeof`、`EXEMPT` 所列; 其餘一律失敗; 新增站點直接印變數即轉紅 | `npx mocha --no-parallel test/unit-consoleSites.test.mjs`(站點與判定; 須經測試鎖); 列出全部站點與判定: 以 `scanRoot`(`test/tools/consoleSites.mjs`)掃描; Grep 粗查 `console\.(log\|warn\|error\|info)` 於 `server srv.mjs g_*.mjs toolg src/schema`(含註解內已停用站點, 恢復時須依本規則) |
| 外來錯誤(ORM、WServHapiServer、檔案系統、`opt` 取值器自拋之訊息)只印 wsemi `getDiagBriefErr` 之 `{ errType, errCode? }` 物件(**2026-11-24 ADR-063 起; 取代本地 `errBrief`〔已刪; 原為 `pickErrName`／`pickErrCode` 形狀過濾後之名稱與代碼字串, 如 `Error EISDIR`〕**: 類別只列內建類別名、代碼只列系統錯誤代碼等白名單, 不取 message 與 stack, 永不拋錯; fetch 例外之代碼在 `cause.code`, `srv.mjs` 之 2 站帶 `{ nested: ['cause'] }`); `unit-ormDiagLog` ORMDIAG-021 改為「診斷物件用途只用 `genDiagFunLog`」並以結構檢查核可 `getDiagShape`／`getDiagBriefErr`(須自 `wsemi/src` 匯入、無同名本地定義); **錯誤本身仍原樣拋出**(throw／reject 內容不變, D3 由產生端遮罩) | `WWebApi.mjs`: `WServOrm init failed`、`WServHapiServer init failed`、入口檔寫入失敗; proxy 政策設定錯誤僅在訊息合 `/^invalid opt\.[A-Za-z]+$/` 時印訊息(固定詞彙), 否則只給名稱與代碼 | 已套; 動態: `api-logLeak` CTOR-010(ORM 建構失敗, 錯誤訊息夾識別值)、CTOR-012(`EISDIR`, 訊息帶含識別值之路徑); 站點 `WServHapiServer init failed` 無法由外部觸發, 由 `unit-consoleSites` SITE-002 守 | 同上 |
| **單一實作(D1; 2026-11-24 twa2 排程第 603 項 ADR-063; 2026-12-18 ADR-064)**: 伺服端無本地之形狀／錯誤類別摘要與遮罩——`shapeOf`、`errBrief`、`typeOf`、`payloadShape`、`maskTok`、`maskQuery`、`maskUrl` 之定義與呼叫為 0, `server/maskLog.mjs` 已刪; `pickErrName`／`pickErrCode` 只剩 `provideTabs` 之檔內私有函數(回傳給呼叫端之訊息形狀, 非 log); 使用 wsemi `getDiagShape`／`getDiagBriefErr` 之檔皆自 `wsemi/src/<同名>.mjs` 匯入, 呼叫數已盤點(`unit-consoleSites` SITE-007) | `server/`、`srv.mjs` | 已套; `unit-consoleSites` SITE-006(舊名不再現)、SITE-007(匯入與呼叫數)、SITE-008(`srv.mjs` 之 `nested`); `unit-diagContract` DIAG-001～007 釘住 wsemi 輸出契約(含真實 fetch 失敗之 `cause.code`) | `npx mocha --no-parallel test/unit-consoleSites.test.mjs test/unit-diagContract.test.mjs`; 盤點: `git grep -n -E "\b(shapeOf\|errBrief\|typeOf\|payloadShape\|maskTok\|maskQuery\|maskUrl\|maskLog)\b" -- server srv.mjs g_*.mjs toolg`(程式碼行應為空) |
| 路徑不入診斷(V20): 入口檔缺失只印 `invalid fpEntryIn` | `WWebApi.mjs` 入口檔段 | 已套; 守 `api-logLeak` CTOR-011(cwd 名稱含識別值) | 同上 |
| 範例與參考部署同守: README 與 JSDoc 範例不印使用者物件與整個錯誤物件; `srv.mjs` 只印鍵名、名稱與代碼 | `README.md` 範例、`WWebApi.mjs` JSDoc `@example`、`srv.mjs` | 已套 | `git grep -n -E "console\.log\(('verifyAppUser/user'\|err\))" -- README.md server srv.mjs`(應無命中) |
| **〔2026-11-23 twa1 已改為不印值, 見下 R-CONSOLE-NOVAL-01; 以下為 2026-10-31 當時之記載〕瀏覽器端 `src/**`(非伺服端出口, 未動)**: 22 處印於使用者自己之瀏覽器 console, 不經行程管理器擷取; 其中 `src/App.vue:60,67` 印登入後之 `data.user` 與登入失敗之 `data`(使用者本人之物件), 本輪未改 | 見報告〈二〉站點全表末段 | 刻意不套(範圍: 任務限伺服端; 改前端須重建 dist 且屬畫面程式, 列知悉) | `git grep -n -E "console\.(log\|warn\|error\|info)\(" -- src`(排除 `src/schema`) |

測試對照: `test/unit-diagContract.test.mjs`(DIAG-001~007: wsemi `getDiagShape`／`getDiagBriefErr` 之輸出契約〔原 SHAPE-001~004、ERRBRIEF-001~002 隨本地實作刪除, 2026-11-24〕)、`test/unit-consoleSites.test.mjs`(SITE-001 掃描器自檢〔舊名不再核可〕、002 全站點、003 涵蓋面下限、004 認證與請求驗證站點之形狀函數、005 豁免清單無過期項、006 D1 單一實作、007 匯入與呼叫數、008 `srv.mjs` 之 `nested`)、`test/api-logLeak.test.mjs`(以同一識別值 `ZZ-secret-9317` 置於使用者物件、請求本體、查詢參數、建構參數與環境路徑: CTOR-001~012 建構期子行程、REQ-001~019 請求期後端 stdout; 每案例並斷言標記句出現〔站點確實被走到〕); 環境變數 `API_SERVER_MODULE`(被測 `WWebApi.mjs` 副本)與 `CONSOLE_SITES_ROOT`(被掃描之原始碼樹)可指向 `./tmp/` 副本, 供修前紅與變異。測試用使用者 `tokZz*` 置於 `test/tools/apiServerChild.mjs`。

### R-CONSOLE-NOVAL-01 瀏覽器 console 診斷不輸出資料值: 前端可執行之 console 站點只印固定字面值、`typeof`、wsemi `getDiagShape`／`getDiagBriefErr` 之摘要(**2026-11-24 twa2〔排程第 603 項, ADR-063〕起取代本地 `describeShape`／`describeErr`; 下文「`describeShape`／`describeErr`」之字樣已隨之改為 wsemi 函數**; 跨套件規格 `dspec/診斷輸出與遮罩.md` D1／D2、`輸入參數之檢測機制.md` §6 V20; 2026-11-23, twa1〔任務 20261123082127, 排程第 206 項〔api 側〕〕, ADR-061; 承 R-CONSOLE-01〔伺服端〕, 範本 w-web-perm R-CONSOLE-NOVAL-01、w-web-sso)

| 規則 | 站點全集(2026-11-23 工作樹 AST 掃描: `src/**` 可執行 console 共 22, 其中 `src/schema/tables/apis.mjs:1015`〔只印筆數, 由 R-CONSOLE-01 之 `unit-consoleSites` 涵蓋, EXEMPT `keyTable`〕, 前端專用 21 站) | 判準(已套／未套／刻意不套) | 盤點指令 |
|---|---|---|---|
| 前端 console 站點每個引數只准: 固定字面值、樣板（其 `${}` 皆安全）、`typeof`、`.length`、`getDiagShape(x)`、`getDiagBriefErr(x)`; 登入成功之使用者物件、登入失敗之回應、網址、`$alert` 訊息、錯誤本體一律不印; **`getDiagBriefErr` 之結果為物件, 須作獨立之 console 引數, 不得放進樣板字串或字串串接(得 `[object Object]`), 不得包 `String()`／`JSON.stringify()`(CNVF-005)** | `App.vue` 5(`:60` 使用者物件→鍵名、`:67` 回應→鍵名、`:81` 網址值→型別、`:85`→固定詞彙、`:96` 固定詞彙〔刻意不套〕)、`main.js` 2(`$alert`→型別、`getWebInfor` 之 catch→類別)、`LayoutContentEdit.vue` 8、`LayoutContentStats.vue` 1、`LayoutContentTest.vue` 2、`MdPanel.vue` 1、`store/applyRows.mjs` 2(皆錯誤→`getDiagBriefErr`); 呼叫數: `getDiagShape(` 5(`App.vue` 3、`main.js` 2)、`getDiagBriefErr(` 15 | 已套 20 站; 刻意不套 1 站(`App.vue:96 'login...'` 固定詞彙) | `node node_modules/mocha/bin/mocha.js test/unit-consoleNoValuesFront.test.mjs`(CNVF-001: AST 掃描每個引數; 002: `SITES` 釘住 21 站與各檔數) |
| 掃描器未涵蓋之引用形式與其他輸出／動態執行管道全專案為 0: console 別名、解構(含 `{ console: c } = window`)、括號存取(含 `window['console']`)、`window.console`／`globalThis.console`、`.catch(console.log)` 式傳遞、非 METHODS 之方法; `debugger`、`alert`／`confirm`／`prompt`、`eval`、`Function` 建構、`setTimeout`／`setInterval` 之字串碼、`onerror`／`errorHandler`／`warnHandler` 之指定; Vue 範本內之 `console` 引用 | `src/**` 全部(含 `src/schema`; `.vue` 掃**全部** `<script>` 區塊與 `<template>`)、`public/index.html` 之內嵌 `<script>`、`vue.config.js`、`babel.config.js` | 已套(CNVF-002b、002 之檔案掃描, 同一 AST 掃描器 `test/tools/srcScan.mjs`); 掃描器自測 CNVF-002c(對含多個 `<script>` 之 `.vue` 與各盲點寫法確實回報; 2026-11-23 獨立複審指出原掃描器只取第一個 `<script>`、漏括號存取與解構, 已補) | 同上 |
| **單一實作(D1; 2026-11-24 twa2 改為直接用 wsemi)**: `src/describeShape.mjs` 已刪除, 全專案(`src/`、`server/`、`srv.mjs`)無 `describeShape`／`describeErr`／`safeCtl` 之定義或呼叫; 使用 `getDiagShape`／`getDiagBriefErr` 之檔皆自 `wsemi/src/<同名>.mjs` 匯入且呼叫數已盤點; 依賴閉包(wsemi 私有模組)不含 Node 內建模組, 瀏覽器可載入(webpack 真編譯與 E2E-CN-002 皆通過) | 使用端: `App.vue`、`main.js`、`LayoutContentEdit.vue`、`LayoutContentStats.vue`、`LayoutContentTest.vue`、`MdPanel.vue`、`store/applyRows.mjs` | 已套(CNVF-003: 檔不存在、舊名為 0、匯入與呼叫數、閉包); 伺服端同樣已無本地實作(R-CONSOLE-01 〈單一實作〉列) | 同上 |
| 錯誤摘要只經 wsemi `getDiagBriefErr`(D1; 只列類別與白名單代碼, 字串錯誤〔含伺服端回傳之語系鍵〕為 `{ errType: 'string' }`); `unit-ormDiagLog` ORMDIAG-021 改為結構檢查(診斷物件用途只用 `genDiagFunLog`; `getDiagShape`／`getDiagBriefErr` 須自 `wsemi/src` 匯入、無同名本地定義) | `src/**`、`server/WWebApi.mjs`、`srv.mjs` | 已套; CNVF-004(輸出契約)、004c(代碼白名單, 共用語料 C01～C03) | `npx mocha test/unit-ormDiagLog.test.mjs --grep ORMDIAG-021` |
| 真瀏覽器驗收: E2E-CN-001 登入並瀏覽統計與 API 工作區後, console 為鍵名摘要, 不含該使用者之 email、id、名稱與 `token=`; E2E-CN-002(失敗路徑)以 `page.route` 中止 `getWebInfor` 之請求, `main.js` 之 catch 只印錯誤摘要物件(`{ errType: 'TypeError' }` 等, 以 `jsonValue()` 判定, 因 `msg.text()` 對物件引數之表示依 Playwright 版本而異), 不含 `Failed to fetch`／網址——真正於 webpack 打包後之瀏覽器執行 `getDiagBriefErr`, 證明該函數於瀏覽器可載入可執行 | `test/e2e-consoleNoValues.test.mjs`(純語意、無標準圖) | 已套(本輪 e2e 全跑標準圖 0 張改變) | `npx mocha test/e2e-consoleNoValues.test.mjs --timeout 300000` |

已知限制: `getDiagShape` 對「以資料為鍵名之物件」會印鍵名(現行 21 站點皆非此類); 第三方前端函式庫自身之 console 輸出本套件無法關閉(`WServHapiClient` 之 `useShowLog: false` 已關); 字串錯誤只印 `{ errType: 'string' }`(診斷取捨); 瀏覽器無 `util.types`, wsemi 對可偵測之 Proxy 不可偵測(取值拋錯者為 `(unreadable)`, wsemi 已知限制)。

## 外部同步契約(對照 ADR-031)

| 規則 | 站點全集 | 判準 | 盤點指令 |
|---|---|---|---|
| 外部同步(`provideTabs` → `/syncAndReplaceTabs`)只推送 API 描述資料欄位(`ks_apis` 白名單); 認證不同步——各服務獨立, 認證靠自身 token 或 SSO 與 perm, `tokens`／`authType`／`authConfigJson` 與測試設定欄位(`testBaseUrl`／`default*Json`／`contentType`)由本站編輯表單管理, 時間欄位由 ORM 補 | `server/provideTabs.mjs` `ks_apis`; `WWebApi.syncAndReplaceTabs`(`ltdtmapping` 補 `''`) | 推送端已套;接收端於 2026-10-23(ADR-043)已套:匯入不寫「本系統擁有」欄位(`fieldsLocal`),既有列維持庫內值(修 inv01 探測 C4b;原每次同步以 `ltdtmapping` 補 `''` 後 `delAll`＋`insert` 清空);新增列初始為 `''` | `git grep -n "ks_apis" -- server/provideTabs.mjs`(不得含 tokens／auth*／default*Json／testBaseUrl／contentType) |

### R-IMPORT-01 外部匯入(原則 11):本系統只提供匯入管道,依外部自訂之來源鍵差異同步(主控 2026-10-22 依使用者裁示寫入)

- **規格(真理源)**:`dspec/外部匯入之定義與機制.md`;上位原則 `sgud/proc/process_principle.md` 第 11 條.本條取代 inv01 之「方案 A」(由本套件以 `[levels, method, url, version]` 推斷身分)與「同步維持 `delAll`＋`insert`」——識別由外部定義,本套件不推斷.
- **規則**:
  - 入口 `POST /syncAndReplaceTabs?keyTable=apis&token=`(app 權杖,須具 `syncAndReplaceTabs` 權限).
  - 本文 `{ group, rows }`,`rows`＝該 group 之完整清單;每列帶外部自訂之來源鍵 `srcKey`(group 內唯一且穩定);內部 `id` 由本系統產生.
  - 於 `apis` 表鎖(與 `saveApi`/`deleteApi` 同一把)內,以 `srcKey` 比對庫內該 group:
    - 新增:配新 `id`.
    - 刪除.
    - 修改:保留 `id`.
    - 不變:不寫.
    - 不再 `delAll`＋`insert`.
  - **欄位歸屬**:
    - 外部擁有:`ks_apis` 白名單之描述欄位.
    - 本系統擁有:`tokens`、`authType`、`authConfigJson`、`testBaseUrl`、`default*Json`、`contentType`.匯入一律不寫,修 C4b.
    - 系統欄位:`timeCreate` 只於新增時由伺服器寫,修 A5.
  - 必填 `name`、`url`;`base64:` 還原保留;R-SYNC-1 之主鍵字元/長度/同批不重複規則改適用於 `srcKey`.
  - 整批驗證、全有或全無:缺/空/`null`/重複 `srcKey`、觸及他 group、空批次、外部欄位型別不合(物件/陣列/`NaN`)、必填 `name`/`url` 於字元清理後為空 → 拒收、零寫入.
  - 回 `{ nAdd, nUpdate, nDel, nSame }`;錯誤回固定鍵.
  - **不提供呼叫端相容(2026-10-23 使用者裁示, api-run04, ADR-046;規格 §9、驗收 I13／I15;取代 run01 之「相容」條款)**:
    - `srcKey` 即刻必填:任一列缺 `srcKey`、為 `null`／空字串／非字串(含只送 `id`)→ 整批拒收 `errRowInvalid`(＝規格之 `srcKeyInvalid`,本套件沿用既有鍵),零寫入、零 ORM 呼叫、不取鎖;不以 `id` 代替.
    - 外部送 `id`(任一列有自有屬性 `id` 且值不為 `undefined`,含 `null`／空字串,即使同時有合法 `srcKey`)→ 整批拒收 `idNotAllowed`(新鍵,eng+cht),零寫入.檢查優先序:任一列之欄位／來源鍵缺陷(外部欄位型別、必填、`srcKey` 缺／空／非字串／含標記／孤立代理字元、超過 1978 位元組、同批重複)恆先於 `idNotAllowed`(整批通過全部檢核後才報第一個帶 `id` 之列).
    - 無「兩者皆無之列每次新增」、無警告事件 `syncAndReplaceTabs-idAsSrcKey`／`-noSrcKey`、無 `delAll`＋`insert`.
    - **一次性資料遷移(不是呼叫端相容)**:見下「資料遷移」.
- **刪除防護**:本條為預期功能;未完成之匯入程式與外部端輔助 `provideTabs` 不是死碼,不得以「無引用」刪除(opensrcOper 帳本 G8).
- **狀態:已實作(2026-10-23, api-run01, 排程第 112 項, ADR-043)**:`server/syncApis.mjs`(`createSyncApis`; `WWebApi.syncAndReplaceTabs` 只留陣列層檢核後呼叫)——`srcKey` 差異同步、`apis` 表鎖(與 `saveApi`/`deleteApi` 同一把)、本系統擁有欄位不寫(契約 `src/schema/contracts/apis.mjs` 之 `fieldsLocal`)、`timeCreate` 只於新增時由 ORM 寫、失敗以快照補償(消除 ADR-016 非原子)、整批驗證全有或全無、回 `{ nAdd, nUpdate, nDel, nSame }`.
- **狀態:run04(2026-10-23, ADR-046)已移除 run01 之相容路徑**(原:列無 `srcKey` 而有 `id` 以 `id` 代替〔新增列沿用該 id〕並記警告;兩者皆無之列每次新增〔run01 外審後偏離主控建議之「整批 delAll＋insert」:外審 sol#5 實測該作法於混批時清掉有鍵之列的本系統擁有欄位並換 id〕;已不存在):`server/syncApis.mjs` 無 `source` 分支、無 `selectByIds`／`pickRowIds`(連同 `checkSyncRows.pickRowIds` 移除)、無 `idConflict`／`ctrl` 原因;新增列之內部 `id` 一律 `genIDSeq()`.
- **資料遷移(一次性,不是呼叫端相容;run01 既有行為於 run04 確認並保留,規格 §9、I15)**:
  - 庫內同 group 之列無 `srcKey`(缺欄或空字串;舊同步寫入或 1.1.14 相容期所寫)者以其 `id` 為有效來源鍵.
  - 批次 `srcKey` 等於其 `id` → 視為同一列,於 `apis` 表鎖內補 `srcKey`:`id` 不變、本系統擁有欄位與 `timeCreate` 不動;內容相同只寫 `{ id, srcKey }`、不計 `nUpdate`(計 `nSame`);內容不同為修改(計 `nUpdate`)並同時補鍵.
  - 其後只認 `srcKey`:已有 `srcKey` 之列不再以 `id` 配對(批次 `srcKey` 恰等於某列 `id` 但該列已有 `srcKey` → 不配對,另增新列).
  - 對不上者依差異同步:批次無者刪除(刪除無 `srcKey` 之列記 warn `syncAndReplaceTabs-delNoSrcKey`)、批次有而庫無者新增.
  - 有效來源鍵重複(例 `srcKey='x'` 與 `id='x'` 之無鍵列並存)無法唯一配對 → `errRowInvalid`(reason `dbDuplicate`),不靜默刪改(規格 §5 第 4 步).
  - README Upgrade Notes〈Breaking change since 1.1.14〉載明;無遷移腳本.
- **本站自行決定(依原則, 已入 decisions.tsv phase `api-run01`)**:
  - `srcKey` 空字串/非字串 → 拒收(I7); `group` 含會被 ORM 字元清理改寫之標記 → `errGroupInvalid`(否則寫入後無法以同一 group 再選出而破壞冪等).
  - 新增列之本系統擁有欄位初始為空字串(同改造前 `ltdtmapping` 補 `''`, ADR-031 測試分頁語意不變), `isActive` 為 `'y'`(同 `funNew`; 改造前同步寫 `''`).
  - 同 group 內後台自建之列(`srcKey` 空)以其 `id` 為有效來源鍵, 批次未含者於匯入時被刪(同改造前 `delAll({ group })`; `group` 為外部來源統一管理鍵).
  - 錯誤鍵沿用既有 `errRowInvalid`/`errRowsInvalid`/`errGroupInvalid`/`saveWriteFail`/`getDataError`, 另增 `idNotAllowed`(run04); 原因(`reason`: `xss`/`bytes`/`dup`/`dbDuplicate`/`srcKey`/`type`/`unicode`)只入 srLog, 不回顯值(run04 起無 `group`/`idConflict`/`ctrl`: 隨以 id 代替之相容移除).
  - **外審後補強(2026-10-23, sol 16 項屬實者, ADR-043 決策 8)**: 來源鍵不得為孤立代理字元、`srcKey` 不得含任何 HTML 標記(含白名單標籤 `<b>`)(「以 `id` 代替者不得以控制字元起首」隨相容移除); 外部欄位:有限數字/布林轉字串存入、孤立代理字元正規化為 U+FFFD; `$in` 補償分批 1000(既有主鍵衝突之 `$in` 查詢隨相容移除); 補償依階段限定範圍、逐筆檢查 `ok:0`、回讀驗證; ORM 失敗原文入 log 前遮蔽 `id[...]`(遷移前既有列之 id 可能即外部來源鍵); `saveApi`/`deleteApi` 鎖內讀取失敗回 `getDataError`.
- **刪除防護(維持)**:`provideTabs`(外部端輔助, 白名單 `ks_apis` 含 `srcKey`、**不含 `id`**;缺 `srcKey` 之列於呼叫端即 reject、不送出,run04)與匯入程式不得以「無引用」刪除.
- **驗收**(規格第 10 節 I1–I15 → 測試;run04 增 I13 改為拒收、新增 I15):
  - I1 `api-import`「I1／V2／E8」、`unit-syncApis` U05; I2 `api-import` I2、U04; I3 `api-import` I3; I4/I5 `api-import` I4／I5 + A5; I6 `api-import`「I6／C4b」、「I6 補」、U03; I7 `api-import` I7、`unit-syncApis` U01; I8 `api-import` I8、U01; I9/I10 `api-import` I9／I10、U04; I11 `api-import` I11、`api-concurrency` A1／I11; I12 `api-import` I12(含補償失敗)、`unit-syncApis` U09/U10; I13(缺 `srcKey`／只送 `id`／並送／混批 → 拒收)`api-import` I13、`api-http` I13、`unit-syncApis` U01／U11、`unit-provideTabs` PROVIDE-005～008、`unit-contract` C08; I15(一次性遷移)`api-import` I15／I15 補、`unit-syncApis` U06／U07、`api-concurrency` V5、`api-externalRows`「混雜資料」、`e2e-external` E2E-017／018(真實 user path); I14 `api-import` I14 + `api-http`(缺 token/非法 token/未列 keyTable).
  - 另: 轉型 `base64:`/clearXSS 冪等/`order` 型別(`api-import`「轉型與入口」)、身分欄 group 由請求決定、任意欄位名(`length`/`constructor`/含 `__proto__` 之本體在 hapi 層即 400).
- 盤點:`git grep -nE "delAll\(" -- server`(應 0 筆: 外部匯入全程不 delAll); `git grep -n "srcKey" -- server src`(應含契約、schema、syncApis、provideTabs、procApis 之 serverOnly 說明); **run04 不提供相容之站點全集**(三條盤點皆應 0 筆非註解命中): `git grep -nE "idAsSrcKey|noSrcKey|pickRowIds|selectByIds|itemsIdNew|source ===" -- server`; `git grep -nE "'id'," -- server/provideTabs.mjs`(白名單不含 `id`); `git grep -n "hasId" -- server/syncApis.mjs`. 判準:已套＝0 筆(僅註解提及);相容分支復活即未套(變異驗證見 api-run04 報告).
- **2026-10-23 api-run04 追加**: 見上〈不提供呼叫端相容〉與〈資料遷移〉;`tests`: `unit-syncApis`／`unit-provideTabs`／`unit-contract` C08／`unit-syncRows`／`api-import`／`api-http`／`api-syncIter`／`api-externalRows`／`api-concurrency` V5／`e2e-external` E2E-017·018／`e2e-concurrent` E2E-008 末段.
- **2026-10-23 api-run02 追加**: ①匯入刪除 `srcKey` 為空之列(混雜列、升版前舊同步或相容期所寫之無鍵列)時記 warn `syncAndReplaceTabs-delNoSrcKey`(原則 3 不得靜默; 行為本身不變, run01 D6); ②後台對外部列之守門見 R-EXT-LOCK-01(原「待裁示」已由使用者裁示之原則 5 定案並實作); ③匯入不受 `lockExternalRows` 影響.

### R-ORMFAIL-01 ORM 寫入之逐筆 `ok:0`(resolve、不 reject)視為失敗:整批失敗、補償還原、回 `saveWriteFail`(R18; 規格 外部匯入 §5 第 6 步、驗收 I12; 2026-10-23, api-run05, ADR-047)

- **規則**:
  - 任何對 ORM 之寫入,單筆失敗(該筆 `ok:0`)不得被當成成功:本套件寫入一律經 `procOrm`,其 `save`／`del` 逐筆檢查並 reject(w-serv-orm `getMapOrm.mjs`),本套件以 `rejectWrite`／`failOrm` 轉 `saveWriteFail`(R-ERR-1),匯入並補償還原至匯入前;**不得**在本套件另寫「檢查 procOrm 回傳 `ok:0`」之碼(insert／save 回傳只有 `[{id}]`、del 之失敗已先 reject,該檢查不可達).
  - 本套件**直呼 ORM**(不經 procOrm)之寫入,回傳須逐筆檢查:唯一站點為補償 `restoreAll` 之 `woItems[tab].del`(`hasFailItem`),且補償完成後回讀驗證新增列已不在、原列皆在.補償 `insert` 原列之回傳不逐筆檢查(w-orm 契約:insert 恆 `ok:1` 或整批 reject),由回讀驗證兜底.
  - 已知上游缺口:`procOrm` 的 `insert`(及 `mix` 之 add 步)不檢查 ORM 聚合結果之 `ok:0`;w-orm-lmdb 之 insert 不會回 `ok:0`,現行參考後端不可觸發;建議書 `agent-out/建議w-serv-orm修正-R18.md`;不繞道,見 `rulebook_gaps.md`.
- **站點全集**(`server/` 內 ORM 寫入呼叫,2026-10-23 盤點共 8 處):

| 站點 | 呼叫 | 逐筆 `ok:0` 之處置 | 判準 |
|---|---|---|---|
| `procApis.mjs:232` saveApi 修改 | `procOrm save` mustExist | procOrm 逐筆檢查 → reject → `saveWriteFail` | 已套(`api-itemFail` saveApi 修改) |
| `procApis.mjs:270` saveApi 新增 | `procOrm save` | 同上 | 已套(`api-itemFail` saveApi 新增) |
| `procApis.mjs:307` deleteApi | `procOrm del` mustExist | 同上 | 已套(`api-itemFail` deleteApi) |
| `syncApis.mjs:370` 匯入新增 | `procOrm insert` | **procOrm 不檢查聚合 `ok:0`** | 上游缺口,刻意不繞道(`api-itemFail` insert 兩案:已知簽章 pending) |
| `syncApis.mjs:374` 匯入修改 | `procOrm save` mustExist | procOrm 逐筆檢查 → reject → 補償 | 已套(`api-itemFail` save 兩案) |
| `syncApis.mjs:378` 匯入刪除 | `procOrm del` mustExist | 同上 | 已套(`api-itemFail` del 兩案) |
| `syncApis.mjs:269` 補償刪除 | `woItems[tab].del`(直呼) | 本套件 `hasFailItem` → 補償失敗 → 記 `syncAndReplaceTabs-restoreFail` | 已套(`api-itemFail` 補償 ok:0 案) |
| `syncApis.mjs:275` 補償重插 | `woItems[tab].insert`(直呼) | 不逐筆檢查;回讀驗證兜底 | 刻意不套(契約:insert 無逐筆 `ok:0`) |

- **盤點指令**:`git grep -nE "procOrm\([^)]*'(insert|save|del|delAll|mix)'|woItems(\[[^]]+\]|\.[A-Za-z]+)\.(insert|save|del|delAll)\(" -- server`(應只有上表 8 處+1 行註解);新增寫入站點必須先入上表並補 `api-itemFail` 案.
- **驗證**:`test/api-itemFail.test.mjs`(埠 8553;`apiServerChild` 之 `failItems` 注入:指定操作之第 k 筆不寫入、其餘筆寫入、該筆 `ok:0` 但 resolve);變異:拿掉 w-serv-orm save／del 之逐筆檢查、補償 `hasFailItem`、`failOrm` 吞錯,皆須被抓到(報告 api-run05).

### R-EXT-LOCK-01 外部列受保護(原則 5「開了外部同步就以外部為主」, 原則 3 收嚴＋提示; 規格 外部匯入之定義與機制.md 第 4、7 節; 2026-10-23, api-run02, ADR-044)

- **定義**:
  - 外部列＝`srcKey` 為非空字串之列(匯入寫入, 後台不可寫); 外部管理之 group＝該 group 內存在外部列者; 混雜列＝外部管理 group 內 `srcKey` 為空之列.
  - 升版前尚未被匯入命中之列(舊同步寫入、1.1.14 相容期所寫之無鍵列)`srcKey` 為空, 無從與後台自建者區分, 視為後台列(不鎖); 2026-10-23(run04, ADR-046)起外部匯入不再產生無鍵列(`srcKey` 必填).
- **規則**(伺服端強制, 表鎖內以新鮮讀取之庫內原列判定; 違規整次拒收、零寫入、`procOrm` 未被呼叫; 判定共用 `src/schema/contracts/externalRows.mjs`):
  1. 外部列不可由後台刪除 → `deleteExternalRowDenied`.
  2. 外部列不可改 `group`、`srcKey` 與外部擁有欄位(`fieldsExternal` 16 欄＝`provideTabs` `ks_apis` 去 `srcKey`／`id`) → `saveExternalRowChanged`; 可改本系統擁有欄位(`fieldsLocal` 8 欄, 含 `tokens`). 「改」＝客戶端帶來之值與庫內不同(缺欄不比; 缺欄／null／空字串同一; 數字與其字串形式同一); 整列原樣送回不算改. 外部列帶來「非空且與庫內不同」之 `srcKey` 亦算改(空值不算——持舊畫面之整列回聲, 列於載入後才被匯入補 `srcKey` 時為空字串, 算改會誤拒「只改 tokens」; 後台列帶來之 `srcKey` 仍不採用也不拒, run01 A7 不變).
  3. 外部管理之 group 不可新增列、不可把列改入 → `saveExternalGroupDenied`(混雜列 group 未改者不攔).
  4. 選項 `opt.lockExternalRows`(預設 `'y'`; 僅 `'n'`／`false` 關閉回 run01 行為; 未知值維持開啟); `getWebInfor` 回 `lockExternalRows` 供前端; 參考部署 `settings.json` → `srv.mjs`. 匯入不受影響.
  5. 與基準比對之先後: 持舊基準者先得 `saveStale`, 持最新基準或不帶基準者得上列拒收鍵.
  6. **檢查之值即寫入之值**(外審 sol 後補強): `group` 須為合法形狀(缺欄/null/合法 Unicode 字串, `isValidGroupValue`; 陣列、數字、布林、物件、孤立代理字元 → `errApiRowInvalid`; 僅選項開啟時檢查); 外部列通過守門後只寫 `id` 與本系統擁有欄位(`pickLocalFields`); 主鍵只讀一次(`let id = row.id` 快照); group 比對用寫入後之值(`normGroup`: clearXSS＋toWellFormed). 判準: 守門讀到之值必須即實際寫入之值, 不得讓等價比較放行後仍原值寫入.
  7. 稽核(`g_auditExternalRows.mjs`)另列「group 非字串之歷史列」(不自動刪除).
- **前端**(`LayoutContent.vue`／`LayoutContentEdit.vue`／`ExtMark.vue`): 樹狀清單外部列鎖頭、混雜列警告(tooltip); 編輯頁外部列上方唯讀說明、13 欄 `readonly`＋方法唯讀框＋標籤鎖頭、刪除鈕 `disabled` 並附 tooltip; 混雜列上方警告但不鎖; 群組欄即時提示並於儲存前擋下(不送出). 平時不渲染(`v-if`), 既有畫面與標準圖不變. **說明提示於觸控下以長按顯示**(2026-12-18; w-component-vue 2.5.108 起 WTooltip 觸控點選不顯示, 以 `touchLongPress` 啟用長按, 時間用預設〔按住 700 ms 顯示、放開後 1500 ms 隱藏〕): `ExtMark.vue`(鎖頭、警告; 樹狀清單列與編輯頁欄位標籤共用)與 `LayoutContentEdit.vue` 停用刪除鈕之 WTooltip 皆帶 `:touchLongPress="true"`; 測試 `e2e-external` E2E-024(鎖頭兩處、停用刪除鈕)、E2E-025(警告圖示). 盤點: `git grep -n ":touchLongPress=" -- src`(應恰 2 處, 為上列兩個 .vue; 截斷型名稱提示〔`Layout.vue`〕不在此規則範圍).
- **混雜資料處置(原則 3)**: 不鎖、不自動刪除; 前端警告、匯入刪除時記 warn、`g_auditExternalRows.mjs` 升版前盤點; 下次匯入行為不變(批次未以 `id` 列入者被刪, 以 `id` 列入者保留並補 `srcKey = id`), README Upgrade Notes 一致.
- **站點全集**(後台寫入入口): `saveApi`(新增、修改)、`deleteApi`; 資料通道只開 `select`(R-DC-1), 無其他寫入入口; 匯入(`syncApis`)為外部入口, 不在守門範圍.
- **盤點指令**: `git grep -n "lockExternalRows" -- server src srv.mjs README.md`; `git grep -nE "isExternalRow|getExternalChanged|isBlockedByExternalGroup" -- server src`(應只在 procApis、externalRows、兩個 .vue); 稽核資料 `node g_auditExternalRows.mjs`.
- **驗收**(測試對應):

| 條件 | 測試 |
|---|---|
| 後台刪外部列被拒 | `api-externalRows`「刪除外部列」、`unit-procApis-external`(deleteApi) |
| 改外部擁有欄位被拒(逐欄窮盡 16 欄＋srcKey) | `api-externalRows`「修改外部列」、`unit-procApis-external`、`unit-externalRows`(getExternalChanged 窮盡) |
| 改本系統擁有欄位可存(8 欄) | 同上; 匯入後保留 |
| 外部管理 group 新增／改入被拒 | `api-externalRows`「外部管理之 group」、`unit-procApis-external` |
| 匯入與新增並行序列化 | `api-externalRows`「表鎖」兩案(兩種先後) |
| 混雜列不鎖、下次匯入行為與提示 | `api-externalRows`「混雜資料」、`e2e-external` E2E-015 |
| 選項 `'n'` 回舊行為 | `api-externalRows`「選項 n」、`unit-procApis-external`(lockExternalRows=false)、`e2e-external` E2E-016 |
| 前端唯讀與提示 | `e2e-external` E2E-013、E2E-014 |
| 說明提示於觸控下以長按顯示(w-component-vue `touchLongPress`); 短按不顯示、長按達預設時間顯示原文、放開後經隱藏時間消失 | `e2e-external` E2E-024(樹狀清單鎖頭、欄位標籤鎖頭、停用刪除鈕)、E2E-025(混雜列警告圖示) |

## 呼叫者身分驗證:資料通道連線閘(R-CONNGATE-01; 跨套件規格 `dspec/w-web呼叫者身分驗證.md` 規則 1~6; 使用者 2026-10-23 裁示〈凡能使用內部函數者一律以 token 驗證呼叫者, 無例外〉; ADR-048, api-run01)

### R-CONNGATE-01 凡可由外部觸及之入口, 除公開入口外一律驗 token; 資料通道之連線閘＝token 認證＋部署方注入之 `verifyClientUser(user, apiType)`

- **規則**:
  - 資料通道(w-conver-hapi 六條路由: `main`、`upload-controller`、`upload-slice`、`download-get-filename`、`download-get-file`、`download`; kpFunExt、表 `select`、系統函數 `[sys:*]` 皆在 `main` 之後)的連線閘 `verifyConn` → `p.checkToken(token, apiType)` → `authToken(token, apiType)`＝①`getTokenUser`(認證) ②部署方之 `verifyClientUser(user, apiType)`(授權; 經 `wrapInjected`, 拋錯／reject 視同 false) ③falsy → reject `'errUserNoPermission'`. 認證在前、授權在後(未通過認證者不呼叫鉤子). `authToken` 為連線閘與執行身分(R-EXECID-01)共用之單一擁有者(api-run02 起).
  - 套件不自訂「誰可用」之細部政策, 但**不得略過部署方之鉤子**; 不提供關閉鉤子之選項. (2026-10-24 api-run01 補: 後台與資料通道另由套件自行限系統管理者〔`isAdmin === 'y'`〕, 鉤子仍先被呼叫、只能再收緊, 見 R-ADMINONLY-01; 此行原「套件不強加系統管理者政策」之正向案 `tokNonAdmin` 已翻轉為被拒.)
  - 拒絕: w-conver-hapi 回 `permission denied`, 函數不執行、ORM 零操作; 記 `srLog.error({ event:'verifyConn', err, apiType })`(`verifyConn` 之 catch; 授權不通過 `err` 為 `errUserNoPermission`, 認證失敗依原因為 `errTokenNoPermission`／`errUserNotFound`／`errUser…Missing`); 回應與 srLog 不含 token、使用者資料與鉤子拋出之內容; 連線閘之授權步驟不印使用者物件、成功不另記 `verifyClientUser` info(認證步驟 `checkUser` 對欄位不齊之使用者仍 `console.log` 該物件, 屬 ADR-033 既有行為, 未改〔**已被 ADR-057 取代, 2026-10-31: 改印鍵名**, 見 R-CONSOLE-01〕).
  - 公開入口只限本質上拿不到 token 者: **前端靜態檔**(`GET /{file*}`, w-serv-hapi inert, 內容為建置檔; `index.html` 只注入語系、轉址、子目錄). 本套件無登入、註冊、驗證碼、驗證信等公開端點. 新增公開入口須經主控複審.
  - `GET /api/getUserByToken` 為登入檢查(需 token), `from='getUserByToken'`; `POST /syncAndReplaceTabs` 為外部應用入口(需 token, `verifyAppUser`, `keyTable` 白名單); 兩者不經 `verifyConn`.
- **站點全集**(2026-10-23 盤點; 對應 ADR-048 入口盤點表):

| 站點 | 認證(token) | 授權鉤子 | 判準 |
|---|---|---|---|
| `GET /{file*}` 靜態檔 | 無(公開) | 無 | 刻意不套(公開入口) |
| `GET /api/getUserByToken` | `getAndVerifyClientUser` → `getTokenUser` | `verifyClientUser(user,'getUserByToken')` | 已套(`api-tokenLeak` E1、`api-connGate`「其他入口之行為不變」) |
| `POST /syncAndReplaceTabs` | `getAndVerifyAppUser` → `findTokenUser` | `verifyAppUser(user,'syncAndReplaceTabs')` | 已套(`api-tokenLeak` E4、`api-http`) |
| `POST /api/main` × kpFunExt 6 + `apis.select` + `[sys:*]` 3 | `verifyConn` → `p.checkToken` → `getTokenUser` | `verifyClientUser(user,'main')` | 已套(`api-connGate` 逐函數 13 案＋連呼＋對照組) |
| 其餘五條 w-conver-hapi 路由(`ulctr`、`slc`、`dwgfn`、`dwgf`、`dw`) | 同上 | `verifyClientUser(user, <apiType>)` | 已套(`api-connGate` 六路由 × 3 案); 本套件未註冊上傳／下載監聽, 通過閘亦不受理 |
| `apis.insert`／`save`／`del` | — | — | 未開放(`methodsExec:['select']`, R-DC-1, `api-dataChannel`) |

- **api-run01 當時「本輪不修」之項, 已於 api-run02(2026-10-23)處理**: ①雙來源 token(跨套件規格 C3) → 見下 **R-EXECID-01**(ADR-050) ②`proxyRequest` 未給 `isAllowTarget` 時不限目標(P1) → 見下 **R-PROXYTARGET-01**(ADR-049) ③`Authorization` 方案前綴不驗(F4) → 見下 **R-AUTHSCHEME-01**(ADR-050). 仍維持: 認證階段 `checkUser` 與 `getAndVerifyClientUser` 失敗時 `console.log` 使用者物件(ADR-033 決定不處理〔**已被 ADR-057 取代, 2026-10-31: 改印鍵名**, 見 R-CONSOLE-01〕).
- **鉤子呼叫次數(api-run02 起)**: 連線閘呼叫一次(標頭 token)＋執行身分(`getUserIdByToken`, R-EXECID-01)呼叫一次(本體 `__sysToken__`), 故資料通道之每個函數呼叫共兩次; 下方〈驗證〉所述「鉤子恰呼叫一次」為 api-run01 當時之現況.
- **盤點指令**:
  - 鉤子呼叫站點: `git grep -nE "verifyClientUser\(" -- server/WWebApi.mjs`(應為 `getAndVerifyClientUser` 與 `p.checkToken` 各 1 行＋註解行; `verifyClientUser = wrapInjectedLog(` 1 行為包裝).
  - `verifyConn` 傳遞入口名: `git grep -n "p.checkToken(token, apiType)" -- server/WWebApi.mjs`(應 1 行).
  - hapi 路由全集: `git grep -n "path: '/" -- server/WWebApi.mjs`(未註解者應恰三條: `/api/getUserByToken`、`/api/getApisList`〔2026-10-24, R-PUBLICAPIS-01 起〕、`/syncAndReplaceTabs`).
  - kpFunExt 全集: `git grep -nE "^ +(getWebInfor|proxyRequest|getApisList|saveApi|deleteApi|getStaEvent): " -- server/WWebApi.mjs`(6 行; 新增 kpFunExt 不需另加驗證——均在連線閘之後, 但須補 `api-connGate` 之 `mkFuncs` 與本表).
  - w-conver-hapi 入口名: Grep `apiType:` 於 `node_modules/w-conver-hapi/src/routeSpec.mjs`(6 個; 升版後若增減須同步 `api-connGate` 之 `ROUTES` 與 README).
  - 執行期函數全集: `[sys:getFuncList]`(`api-dataChannel`).
- **驗證**: `test/api-connGate.test.mjs`(埠 8554／8557／8558; 隔離子行程, 部署方鉤子情境與呼叫記錄由 `test/tools/apiServerChild.mjs` 提供): 被拒者 13 個函數(kpFunExt 6、`apis.select`、未開放之表寫入 3、`[sys:*]` 3)皆傳輸層 `permission denied`＋ORM 零操作＋鉤子恰呼叫一次且 `from='main'`; 連呼後庫內不變、代發目標零命中; Authorization 被拒而 `__sysToken__` 放行者仍被拒; 放行者對照組; 拋錯／reject／回 undefined 視同拒絕且不含鉤子內容; 六路由 × (只在 main 放行者／放行者／被拒者) 之 `from` 為入口名與狀態碼; 認證先於授權(未知 token／無 Authorization 不呼叫鉤子); `/api/getUserByToken` 之 `from` 不變; srLog 拒絕記錄 9 筆(含 apiType)且不含 token、使用者欄位、鉤子內容. 認證先於授權含使用者欄位不齊(`tokNoEmail`)、套件不強加政策(`tokNonAdmin`)、truthy 非 true(`tokVTruthy`)、srLog 拒絕記錄白名單欄位. 修前紅: HEAD 版 `server/WWebApi.mjs` 對 43 案 40 紅. 變異(`tmp` 腳本, 報告 api-run01)12 個皆被抓: 連線閘不呼叫鉤子、`from` 傳空字串、忽略結果、拋錯視同通過(`failValue true`)、`verifyConn` 未傳 `apiType`、只對 `main` 套鉤子、拒絕時回 false 不 reject、認證失敗仍放行、強加系統管理者政策、改嚴格 `=== true`、拒絕記錄含使用者欄位、授權不通過仍呼叫鉤子兩次.

### R-EXECID-01 資料通道之執行身分(`getUserIdByToken`, 請求本體 `__sysToken__`)須與連線閘同等完整驗證(跨套件規格 規則 4、C3; 跨套件〈使用者身分驗證原則〉第二節第 2 條; 2026-10-23, api-run02, ADR-050)

- **規則**:
  - 資料通道一個請求帶兩個 token: 標頭 `Authorization`(連線閘驗)與本體 `__sysToken__`(w-serv-webdata 之 `execFun` 於執行函數前傳給 `getUserIdByToken`). 兩者來源不同、可不同值, 框架不比對; w-serv-orm 1.1.10 起不做使用者檢查 → 「反查使用者」即驗證身分之步驟, 屬本套件.
  - `getUserIdByToken(token)` ＝ `authToken(token, 'main')` 取 `id`(token 認證＋`verifyClientUser(user,'main')`, 與連線閘同一函數、同一否定語意); `from` 固定 `'main'`(`execFun` 只由 w-conver-hapi `/api/main` 之 `execute` 事件觸發, `routeSpec.main.event === 'execute'`).
  - 不通過 → reject 固定鍵 `errUserIdMissing`(不分原因、不回顯 token 與使用者資料; 函數不執行、ORM 零操作); srLog `{ event:'getUserIdByToken', err }` 之 `err` 為認證／授權之既有鍵(`errUserNotFound`／`errUser…Missing`／`errUserNoPermission`), 欄位白名單(level、time、pid、hostname、event、err).
  - 兩 token 皆有效而不同 → 以本體 token 之使用者執行(`userIdUpdate` 為其 id); 鉤子回 truthy 非 true 照常. (2026-10-24 api-run01 修正: 原「`isAdmin 'n'` 照常」作廢——本體 token 之使用者亦須 `isAdmin === 'y'`, 見 R-ADMINONLY-01.)
  - `authToken` 交給 `verifyClientUser` 者為使用者物件之淺拷貝, 取 id 用驗證前之原物件(部署方鉤子改寫傳入物件不影響執行身分; `tokMutate` 案).
  - 標準註解(跨套件〈使用者身分驗證原則〉第三節「使用方套件」)寫在 `verifyConn`、`getUserIdByToken` 實作處; README `## Security: identity verification responsibility`.
- **站點全集**(2026-10-23):

| 站點 | 取 userId 之方式 | 判準 |
|---|---|---|
| kpFunExt 6、表 `select`、`[sys:getFuncList]`、`[sys:getTableTags]`、不存在之函數名 | w-serv-webdata `execFun` → `getUserIdByToken(__sysToken__)` | 已套(`api-execIdentity` 函數全集 × 本體 `tokDenied`) |
| `[sys:polling]` | w-serv-broadcast 之 `onExecute` 於 `execFun` 之前同步 `pm.resolve`／`pm.reject`; `execFun` 其後仍呼叫 `getUserIdByToken`(鉤子兩次)但結果無法改變已定案之回應 | 框架層, 輪詢之身分只由連線閘把關; 不在本套件範圍(`api-execIdentity` 以獨立案記錄其行為與呼叫記錄) |
| `GET /api/getUserByToken`、`POST /syncAndReplaceTabs` | 單一 token(query), 不經本函數 | 不適用(R-CONNGATE-01) |

- **盤點指令**:
  - `authToken` 之呼叫站點應恰 2 處(連線閘、執行身分): `git grep -nE "authToken\(" -- server/WWebApi.mjs`(`let authToken =` 定義 1 行＋`await authToken(token, from)`＋`user = await authToken(token, 'main')`).
  - `getUserIdByToken` 不得再直接呼叫 `getUserByToken`: `git grep -n "getUserByToken(" -- server/WWebApi.mjs`(應只在 `findTokenUser` 與包裝行).
  - w-serv-webdata 之 `getUserIdByToken` 呼叫處: Grep `getUserIdByToken` 於 `node_modules/w-serv-webdata/src/WServWebdataServerExec.mjs`(升版後確認仍於函數前呼叫、拒絕即不執行).
- **驗證**: `test/api-execIdentity.test.mjs`(埠 8559／8564／8565; 隔離子行程): 標頭放行者＋本體被拒情境(授權階段: `tokDenied`、`tokVThrow`、`tokVReject`、`tokVFalsy`、`tokVNull`、`tokVZero`、`tokVEmptyStr`、`tokVAsyncFalse`; 認證階段: `tokNoEmail`、`tokNoName`、`tokNoId`、`tokBadRole`、查無、空字串、`Bearer tokA` 字串, 共 15 種)→ 不執行／ORM 零操作／固定鍵／不含鉤子內容與使用者資料; 各情境回應相同; 函數全集(10 項: `[sys:getFuncList]`、`[sys:getTableTags]`、`getWebInfor`、`getApisList`、`saveApi`、`deleteApi`、`proxyRequest`、`getStaEvent`、`apis.select`、不存在之函數名)× 本體 `tokDenied` → 皆不執行、代發目標零命中; 無副作用函數(`getWebInfor`)之「未執行」以 srLog `kpfun-getWebInfor` 筆數(只有放行對照那一次)直接觀察; 兩 token 皆有效而不同 → 以本體使用者執行(`tokA/tokB`、`tokB/tokA`); `tokVTruthy`／`tokOnlyMain` 作本體照常(`tokNonAdmin` 原亦照常, 2026-10-24 R-ADMINONLY-01 起翻轉為被拒); 鉤子改寫傳入物件(`tokMutate`)不影響執行身分; 鉤子呼叫記錄(連線閘＋執行身分兩次、`from` 皆 `main`、認證階段失敗者不呼叫); srLog 白名單與原因鍵. 另 `api-connGate`(計數改兩次)、`api-tokenLeak` E6(srLog 鍵 `errUserNotFound`).

### R-AUTHSCHEME-01 `Authorization` 須為 Bearer 方案(方案名不分大小寫, RFC 9110 §11.1), 不符視同未帶 token(2026-10-23, api-run02, ADR-050; 關閉 api-run01 之 F4)

- **規則**: `verifyConn` 以 `reBearerAuth = /^Bearer +(\S.*)$/i` 取憑證; 方案不符(`Basic`、`Token`、缺方案、方案與憑證間無空白、分隔非空白〔如 Tab〕、缺憑證)→ token 視為未帶 → `errTokenNoPermission` → `permission denied`、不呼叫鉤子、ORM 零操作. 憑證取方案與空白之後整段(不限字元集). `dwgf` 之 query token 由 w-conver-hapi 合成 `Bearer <token>`, 不受影響.
- **站點**: 只 `verifyConn` 一處(`git grep -n "reBearerAuth" -- server/WWebApi.mjs` 應為定義 1 行＋註解＋`exec` 1 行); 本體 `__sysToken__` 不含方案前綴(`api-execIdentity`「`Bearer tokA` 字串」案驗不剝除).
- **驗證**: `api-connGate`「Authorization 方案」: 6 種正確寫法通過(大小寫任意、多空白)、17 種不符被拒、五條標頭型路由之 `Basic  tokA`／`Token  tokA` 被拒與 `Bearer`／`bearer` 通過.

### R-ADMINONLY-01 API 管理後台與資料通道只限系統管理者, 由套件自行強制(不論部署方之 `verifyClientUser` 如何放行); 系統管理者＝`getUserByToken` 所回 `isAdmin === 'y'`(跨套件〈使用者身分驗證原則〉二.4; 使用者 2026-10-24 裁示〈不管部署方會怎麼安排, 套件這邊得自己有一套做法〉; 2026-10-24, api-run01〔任務 20261024105624〕, ADR-051)

- **規則**:
  - 本套件無自有使用者表: 系統管理者 ＝ token 經部署方 `getUserByToken` 所回使用者之 `isAdmin` 為 `'y'`(`checkUser` 已限值域 `'y'`／`'n'`); 其餘為一般使用者. 判準只有一處: `assertAdmin(user, from)`(`server/WWebApi.mjs`), 不通過 reject 固定鍵 `'errUserNotAdmin'`(不分原因、不回顯 token 與使用者資料).
  - **順序**: token 認證(`getTokenUser`) → 部署方 `verifyClientUser(user 之拷貝, from)` → `assertAdmin`. 部署方鉤子對一般使用者仍被呼叫(可觀察之稽核行為不變), 只能再收緊、不能放寬; 角色取自 `getUserByToken` 所回之原物件, 鉤子改寫拷貝之 `isAdmin` 不影響(`authToken` 與 `getAndVerifyClientUser` 皆傳淺拷貝).
  - **資料通道**: `authToken`(連線閘 `p.checkToken` 與執行身分 `getUserIdByToken` 共用)含 `assertAdmin`. 故 w-conver-hapi 六條路由(`main` 與五條上傳／下載)、`main` 之 kpFunExt 6、表 `select`、系統函數 `[sys:*]` 3、本體 `__sysToken__` 皆只限系統管理者: 一般使用者 → `permission denied`(連線閘)或 `errUserIdMissing`(本體 token), 函數不執行、ORM 零操作、零寫入、零憑證外洩; srLog `verifyConn`／`getUserIdByToken` 記 `err: 'errUserNotAdmin'`(白名單欄位).
  - **後台登入檢查** `GET /api/getUserByToken`: `getAndVerifyClientUser` 後 `assertAdmin`; 一般使用者回 `{ state:'error', msg:'errUserNotAdmin' }`. 前端 `loginError` 對該鍵顯示 `csErrNotAdmin`(eng `No permission to enter the API management console`、cht `無權進入 API 管理後台`; 走 `mUI` `kpFallback`, 因資料通道不可達), **停在該畫面、不轉址**(轉去登入頁無用, 且 SSO 導回形成轉址迴圈); 其餘登入錯誤維持原轉址.
  - **前端靜態檔公開; 一般使用者唯一入口為 `GET /api/getApisList`**(R-PUBLICAPIS-01). 〔2026-10-24 更正: 本條原載「`POST /syncAndReplaceTabs` 仍走 `verifyAppUser`、不加角色檢查」已作廢——應用系統路由自 1.1.18 起亦要求系統管理者等級, 見 R-APPLEVEL-01、ADR-052; `api-adminOnly`「應用入口照舊」兩案已翻轉.〕
  - 不在各 kpFunExt 內另判角色: 資料通道每個函數執行前必經 `getUserIdByToken`(含 `assertAdmin`), 函數只收驗證後之 `userId`(見 ADR-051 決定 2).
- **站點全集**(2026-10-24; 入口 ｜ 誰可用 ｜ 檢查處; 同 README `## Security` 之入口盤點):

| 入口 | 誰可用 | 檢查處 | 判準 |
|---|---|---|---|
| `GET /api/getUserByToken` | 系統管理者 | `getAndVerifyClientUser` ＋ `assertAdmin(user,'getUserByToken')` | 已套(`api-adminOnly`「後台登入檢查」) |
| `/api/main` kpFunExt 6、表 `select`、系統函數 3 | 系統管理者 | `verifyConn` → `p.checkToken` → `authToken` ＋ `assertAdmin`; 執行身分 `getUserIdByToken` → `authToken` | 已套(`api-adminOnly` 函數全集 14 項 × 兩種一般使用者; 本體／標頭交叉) |
| 上傳下載五條路由 | 系統管理者(無監聽, 不受理) | `verifyConn`(`from` 為入口名) | 已套(`api-adminOnly` 六路由) |
| `POST /syncAndReplaceTabs` | 系統管理者等級(A、AU 綁系統管理者、AS) | `getAndVerifyAppUser` ＝ `getTokenUser` ＋ `verifyAppUser` ＋ `assertAdmin` | 已套(R-APPLEVEL-01; 2026-10-24 api-run01〔任務 20261024182736〕起, 原「刻意不加角色檢查」作廢) |
| `GET /api/getApisList` | 任何通過驗證之使用者 | `getAndVerifyClientUser(token,'getApisList')` | 刻意不要求系統管理者(R-PUBLICAPIS-01) |
| 前端靜態檔 | 公開 | 無 | 刻意公開(不含使用者資料) |

- **盤點指令**:
  - `assertAdmin` 之呼叫站點應恰 3 處(資料通道 `authToken`、登入檢查路由、應用系統路由 `getAndVerifyAppUser`; 2026-10-24 由 2 處增為 3 處): `git grep -n "await assertAdmin" -- server/WWebApi.mjs`(應 3 行; 定義 `let assertAdmin =` 1 行).
  - hapi `apis` 路由應恰 3 條(新增路由須同步更新本表與 README 入口盤點): `git grep -nE "^            path: '" -- server/WWebApi.mjs`.
  - kpFunExt 應恰 6 個: `git grep -nE "^            [a-zA-Z]+: wrapErrLog" -- server/WWebApi.mjs`(新增函數不需另判角色, 但須列入 `api-adminOnly` 之 `mkFuncs` 與本表).
  - `verifyClientUser` 之傳入不得是使用者物件本體: `git grep -n "verifyClientUser(" -- server/WWebApi.mjs`(`authToken`、`getAndVerifyClientUser` 皆為 `{ ...user }`).
- **驗證**: `test/api-adminOnly.test.mjs`(埠 8566／8567〔srLog 案〕／8568〔echo〕; 隔離子行程; 一般使用者情境 `tokNonAdmin`〔isAdmin 'n'、鉤子放行〕、`tokMutateAdmin`〔isAdmin 'n'、鉤子把拷貝改寫為 'y' 再放行〕、`tokNonAdminDenied`〔鉤子拒絕〕): 後台登入檢查(一般使用者固定鍵且回應無 token／使用者資料、鉤子先被呼叫一次、系統管理者照常、鉤子拒絕者仍 `errUserNoPermission`、認證先於授權先於角色); 資料通道 14 個函數 × 2 種一般使用者皆 `permission denied`＋ORM 零操作＋鉤子恰一次且 `from='main'`＋代發零命中＋回應無憑證＋庫內不變; 系統管理者對照組; 六路由 × 2 種一般使用者之 `from`; 執行身分(標頭系統管理者＋本體一般使用者 → 全函數不執行 `errUserIdMissing`、ORM 零操作; 標頭一般使用者＋本體系統管理者 → 連線閘即拒; 兩位系統管理者照常); srLog 白名單與 `errUserNotAdmin`. 另 `api-connGate`／`api-execIdentity` 翻轉原「`tokNonAdmin` 通過」案; `e2e-init` E2E-006(前端畫面與不轉址; 標準圖 2 張). **修前紅**: HEAD 版後端(`git archive HEAD` 於 `./tmp/`)對新增與翻轉之 4 檔 206 案 80 紅(`api-adminOnly` 50／75、`api-publicApisList` 28／29、`api-connGate` 1、`api-execIdentity` 1). **變異**(拷貝上 21 個後端／純函數變異 20 個被抓、1 個等價; 前端 5 個皆被抓): 等價者為 `findTokenUser` 之 `isestr(token)` 放寬——資料通道之本體 token 由 w-serv-webdata 以 `cstr` 正規化為字串(非字串 → 空字串)、hapi 路由先 `isestr`、連線閘取自 Bearer 字串, 該處為縱深防禦, 現行入口不可達; 端到端行為(本體 token 為陣列／物件／數字／null／布林 → `errUserIdMissing`)仍由 `api-adminOnly` 釘住.

### R-TERM-ADMIN-01 指系統管理者角色之用詞一律為「系統管理者」(使用者 2026-10-26 裁示, 源自使用端 issue #16、#17; 同時套用於 w-web-sso、w-web-perm、w-web-api、w-web-task; 2026-10-26, api-run01〔任務 20261026145816〕)

- **規則**: 畫面、訊息、README、`spec/`、JSDoc 與程式註解、`sgud/`、測試之期望文字中, 指系統管理者角色之詞只用「系統管理者」; 其餘寫法(員字結尾之「系統管理＋員」「單獨管理＋員」, 以及未冠「系統」而指此角色之「管理＋者」)一律改「系統管理者」(避免同一角色兩種詞混用; 本檔不寫出被禁之字面, 以免盤點指令自身命中)。其他角色或語意之詞不動; 英文等其他語系、欄位鍵名(`isAdmin` 等)、程式識別字、資料不動。
- **盤點指令**(應為 0 或僅列明之例外):
  - `git grep -n "管理[員]"` → 0(含 `dist/`、`docs/` 兩項已入版控之產物; 產物須再產製或同規則替換並與再產製結果比對, 見 `experience.md`; 方括號寫法使本檔自身不命中)。
  - `git grep -n -P "(?<!系統)管理[者]"` → 僅 `test/unit-externalRows.test.mjs` 之 `isMixedRow` 案名「group 為外部管理」＋者 1 處(語意為「外部管理」之群組, 非角色, **刻意不套**)。
  - `git grep -n -P "系統[系]統管|管理[者]者"` → 僅 `server/WWebApi.mjs:557` 與其 JSDoc 頁 `docs/server_WWebApi.mjs.html` 之同一註解行(沿用該行既有「綁一般使用者者」句型, 已套)。
- **站點**: 使用者看得到之文字僅 `server/procLang.mjs` 三個 cht 鍵(`errUnknown`「請洽系統管理者」、`errBaselineBroken`「…請洽系統管理者」、`errUserNotAdmin`「僅系統管理者可使用 API 管理後台」); 畫面上唯一出現者為 `errBaselineBroken`(e2e-concurrent E2E-012 cht, 標準圖 `conc-cht-E2E-012-1-broken.png` 因文字加長而重產, 差異僅在該行紅字與其框); 「無權進入 API 管理後台」(`src/plugins/mUI.mjs` `csErrNotAdmin`)原文不含此詞, 不受影響。
- **驗證**: unit＋api 全跑; `e2e-init`、`e2e-concurrent`。

### R-APPLEVEL-01 應用系統路由(`POST /syncAndReplaceTabs`)由套件自行要求系統管理者等級; 後台登入檢查成功只回欄位白名單(使用者 2026-10-24 定案之 token 權責, 專案 `CLAUDE.md`、dspec〈使用者身分驗證原則〉二之一; 缺口 A-1〔C5〕、A-2; 2026-10-24, api-run01〔任務 20261024182736, 排程第 133 項〕, ADR-052)

- **token 種類與等級**(本套件不簽發 token, 經部署方 `getUserByToken` 反查; 一律以反查之 `isAdmin` 判等級, 與 R-ADMINONLY-01 的 `assertAdmin` 同一判準, 不另分辨用途): U＝使用者 token・一般使用者(`isAdmin 'n'`); A＝使用者 token・系統管理者(`'y'`); AU＝應用系統 token・使用者用途(反查回**所綁使用者**之實際資料, `isApp 'y'`, 等級同所綁使用者); AS＝應用系統 token・系統服務用途(不綁使用者, 反查回 `id 'app:<金鑰主鍵>'`、`isApp 'y'`、`isAdmin 'y'`). 是否簽發系統服務用途或綁系統管理者之應用系統 token 由專案方負責(高權限功能由專案方評估).
- **規則**:
  - **A-1** `getAndVerifyAppUser(token, 'syncAndReplaceTabs')` 順序: `getTokenUser`(token 認證＋`checkUser` 欄位檢查) → 部署方 `verifyAppUser({ ...user }, from)`(拷貝; 拋錯／reject／falsy 視同拒絕 → `errUserNoPermission`) → `assertAdmin`(→ `errUserNotAdmin`). U、AU 綁一般使用者被拒; A、AU 綁系統管理者、AS 放行. 被拒時 ORM 零操作、零寫入、回應固定鍵不含 token 與使用者資料, 由路由邊界 `wrapRouteErrLog` 記 srLog `api/syncAndReplaceTabs` error(白名單欄位 `level/time/pid/hostname/event/err`).
  - **欄位檢查之理由**(單一規則一處): 等級取自 `isAdmin`、稽核欄 `userIdUpdate` 取自 `id`; 缺欄或值不合法(`'Y'`、`'maybe'`、缺 `isAdmin`)屬部署設定錯誤, 不得靜默當成一般使用者(日後誤改判準時甚至當成系統管理者), 也不另寫第二份規則——故沿用瀏覽端 `checkUser`, 回既有 `errUserIdMissing`／`errUserEmailMissing`／`errUserNameMissing`／`errUserRoleMissing`, 且**部署方鉤子零呼叫**. 破壞性之處: 原「只回 `id` 之虛擬應用使用者」(`findTokenUser` 不經 `checkUser`)自此被拒.
  - **部署方鉤子照舊**: `verifyAppUser(user, from)`(`from` 為 `'syncAndReplaceTabs'`, `user` 為淺拷貝, 含反查之 `isApp`)先於等級檢查被呼叫、只能再收緊; 鉤子改寫拷貝之 `isAdmin` 不影響結果(等級取自原物件).
  - **A-2** `GET /api/getUserByToken` 成功時回 `pickLoginUser(user)`: 單一來源 `server/pickLoginUser.mjs` 之 `fieldsLoginUser`(凍結常數) ＝ `['id','name','email','isAdmin']`; 只輸出來源**自身**屬性(不讀原型鏈、缺欄不虛構、`__proto__` 自身鍵不污染), 其餘(`password`、`tokenVerify`、`description`、`account`、`timeExpired`、`isActive`、`isApp`…)一律不輸出. **不含 `isApp` 之理由**: 前端(`Layout.vue`)只用 `userSelf.name`、`userSelf.email`, w-ui-loginout 只要求回傳為非空物件; 等級只看 `isAdmin`, 不需讓瀏覽端知道此 token 是否為應用系統 token. 錯誤回應不變.
  - **fail-closed(外審 sol #7)**: 部署方使用者物件含拋錯之取值器(getter)或代理陷阱時, 例外原文不得外洩——①交給鉤子之拷貝一律經 `copyUserForHook`(`try { ...user } catch → null`), `null` 視同鉤子拒絕 → `errUserNoPermission`(`authToken`、`getAndVerifyClientUser`、`getAndVerifyAppUser` 三處共用); ②`getTokenUser` 把 `checkUser` 拋出之**非固定鍵**例外(必要欄位之取值器拋錯)一律轉 `errUserNotFound`; 兩者鉤子皆零呼叫, 回應與 srLog 不含例外原文(`api-accessMatrix`「fail-closed」2 案、變異 M12~M15 守之). 原行為: 展開 `{ ...user }` 在 `wrapInjected` 之外求值, 例外經路由邊界 `wrapRouteErrLog` 記入 srLog 並以 `r.msg.message` 回到回應.
  - **不變**: 1.1.17 之後台與資料通道只限系統管理者、`GET /api/getApisList` 公開欄位清單; 1.1.16 之連線閘與代發請求政策; `srcKey` 匯入之同步語意(`keyTable` 白名單、`srcKey` 必填、不得送 `id`、整批驗證); 錯誤鍵與回應形狀.
- **存取表**(驗收依據: dspec〈w-web存取管控表〉§3.2; 測試 `api-accessMatrix`, 字面值 `EXPECT` 逐格): 19 入口 × 6 呼叫者類(無、U、A、AU 綁一般、AU 綁系統管理者、AS)＝114 格; 靜態檔全 ✓; `GET /api/getApisList` 「無」✗其餘 ✓; 其餘 17 入口「無」✗、U ✗、A ✓、AU 同所綁使用者、AS ✓. 「無」類子變體: 缺、空字串、重複 token(陣列)、查無、逾期(上游 reject)、非 Bearer 方案、Bearer 後無憑證.
- **站點全集與盤點指令**:
  - `getAndVerifyAppUser` 唯一呼叫者為 `POST /syncAndReplaceTabs`: `git grep -n "getAndVerifyAppUser" -- server/WWebApi.mjs`(定義 1＋呼叫 1＋註解); 其內須含 `getTokenUser`、`verifyAppUser({ ...user }`、`assertAdmin` 三者且依此順序.
  - `assertAdmin` 呼叫站點 3 處: `git grep -n "await assertAdmin" -- server/WWebApi.mjs`.
  - 後台登入檢查之回傳只經白名單: `git grep -n "pickLoginUser" -- server`(定義 1＋import 1＋呼叫 1); `fieldsLoginUser` 之字面值由 `unit-pickLoginUser` L01 釘住.
  - `verifyAppUser(`／`verifyClientUser(` 傳入不得是使用者物件本體, 且拷貝一律經 `copyUserForHook`: `git grep -n "copyUserForHook\|verifyAppUser(\|verifyClientUser(" -- server/WWebApi.mjs`(定義 1＋呼叫 3; 鉤子呼叫處皆傳 `uc`).
  - 新增 hapi 路由或資料通道函數須同步更新 `api-accessMatrix` 之 `ENTRIES`／`EXPECT`(`MX01` 以系統管理者之 `[sys:getFuncList]` 對照函數全集, 漏列即紅)、README 入口盤點與本節.
- **驗證**: `test/api-accessMatrix.test.mjs`(埠 8571〔主〕／8572〔echo〕／8573〔srLog 案〕; 隔離子行程; 呼叫者 `tokMxU`／`tokMxA`／`tokMxAuU`／`tokMxAuA`／`tokMxAs`／`tokMxExpired` 等由 `apiServerChild` 提供, 部署方鉤子對其一律放行, 故被拒只能出自套件自己的檢查; 靜態檔以 harness 新選項 `files` 於子行程 cwd 建 `dist/`): 155 案＝自檢 2＋矩陣 114＋兩 token 交叉 21〔標頭×本體: 系統管理者等級 3×3、標頭系統管理者×本體等級不足或無效 2×5、標頭等級不足×本體系統管理者 2〕＋取值器拋錯 fail-closed 2＋A-1 欄位檢查 7＋鉤子照舊 5＋不變 2＋srLog 1＋收尾 1; 放行格之鉤子呼叫須恰 2 次(連線閘＋執行身分); 被拒格另斷言 ORM 零操作／庫內不變／代發零命中／回應無敏感值／鉤子呼叫次數與 `from`; 放行格斷言成功結果(登入檢查回應鍵恰為白名單且無 `SECRET-MX-*`、公開清單每列恰 17 欄、匯入列稽核欄＝呼叫者 id、資料通道各函數成功). `test/unit-pickLoginUser.test.mjs`(8 案 L01~L08). `api-adminOnly` 翻轉 2 案(`tokAppNonAdmin` 匯入成功 → `errUserNotAdmin`; `tokAppMinimal` 匯入成功 → `errUserEmailMissing`). **修前紅**: HEAD 版後端副本(`git archive HEAD server src` 於 `./tmp/`, 以 `API_SERVER_MODULE` 指向)對 4 檔(accessMatrix、adminOnly、connGate、execIdentity)的紅燈數見報告〈完成條件〉1; 新 unit 檔因模組不存在整檔載入失敗. **變異**(`API_SERVER_MODULE` 指向 `./tmp/` 副本, 不動 repo): 15 個, 結果見報告〈完成條件〉2(M1 拿掉等級檢查、M2 白名單多 `description`、M3 原樣回傳使用者物件、M4 不經欄位檢查、M5 傳原物件非拷貝、M6 順序顛倒、M7 `isApp` 免等級檢查、M8 白名單多 `isApp`、M9 略過部署方鉤子、M10 白名單少 `email`、M11 AS 被誤拒、M12~M15 取值器拋錯之 fail-closed 四種).

### R-SYSFUNCS-01 系統函數收緊: `sysFuncsPublic` 顯式只公開 `[sys:getFuncList]`, 輪詢(`[sys:polling]`)須帶有效 `__sysToken__`(跨套件〈使用者身分驗證原則〉二.7、二.8; 規格 w-web呼叫者身分驗證 C4; 使用者 2026-10-25 「先做完, 等晚上沒重要變更再執行連動發布」; 2026-10-25, api-run01〔任務 20261025161335, 排程第 128 項〕, ADR-053)

- **規則**: 資料通道三個系統函數(`[sys:getFuncList]` 函數名稱清單、`[sys:getTableTags]` 同步表時間戳、`[sys:polling]` 輪詢)中, 只有函數名稱清單可公開, 其餘須身分。框架(w-serv-webdata)預設三者皆公開(為相容已發布之舊前端建置檔), **使用方須顯式設定**: `server/WWebApi.mjs` 之 `optServ` 設 `sysFuncsPublic: ['[sys:getFuncList]']`。相依 `w-serv-hapi ^1.1.8`(連帶 w-serv-webdata 1.1.16、w-serv-broadcast 1.1.12)。
- **實際效果(實測, 非設定字面)**: ①函數路徑(`[sys:getFuncList]`、`[sys:getTableTags]`)本就先經連線閘(只限系統管理者)與 `getUserIdByToken`(對空／無效 token reject `errUserIdMissing`; 本體不帶 `__sysToken__` 鍵者框架先回 `invalid token`), 故 `sysFuncsPublic` 對函數路徑**無可觀察差異**(`[sys:getFuncList]` 雖列公開, 實際仍須有效身分); ②唯一差異在**輪詢**: 本體帶 `__sysToken__` 鍵者一律反查(含公開設定下), 不通過 → `[sys:polling] permission denied`; **不帶鍵者**(已發布之舊前端建置檔)原被放行(以空身分處理), 收緊後被拒; ③輪詢之 `clientId` 與身分綁定(先到先綁, 被拒之輪詢不建立綁定)。
- **為何不需如 w-web-sso 另公開 `[sys:polling]`**: sso 之登入頁於登入前(無 token)即須連線, 其 `getUserIdByToken` 恆回空; 本套件前端 `src/main.js` 以 `useWaitToken: true` 待登入取得 token 才連線, `getUserIdByToken` 為真實反查(先例 w-web-task 1.0.37 同型)。
- **前端**: `WServHapiClient` 之 `getToken`(`src/main.js`)隨 w-serv-hapi 1.1.8 之元件, 輪詢於本體帶 `__sysToken__`; 前端 `dist/` 須以新元件重建(不改 `src/`)。已發布之舊前端建置檔升版後輪詢被拒, 使用者須重新載入頁面(README Upgrade Notes〈Behavior change since 1.1.19〉)。
- **站點全集與盤點指令**:
  - 設定站點恰 1 處: `git grep -n "sysFuncsPublic:" -- server/WWebApi.mjs`(值須為 `['[sys:getFuncList]']`; 由 `api-sysFuncs`「設定盤點」案釘住——因函數路徑不可觀察, 變異「多公開 `[sys:getTableTags]`」「設為空陣列」只有此案抓得到)。
  - 前端連線入口(須帶 token): `git grep -n "WServHapiClient(" -- src`(恰 1 處 `src/main.js`, 含 `getToken`)。
  - 新增系統函數(框架新增)或改 w-serv-hapi 主版本時, 須重審本設定與 `api-sysFuncs` 之 `FUNCS`。
- **驗證**: `test/api-sysFuncs.test.mjs`(埠 8574; 隔離子行程; 107 案=矩陣 84〔呼叫者 7 類〔無 token、未知 token、U、A、AU 綁一般、AU 綁系統管理者、AS〕× 協定 4 種〔新: 本體帶同一 token; 缺鍵: 不帶 `__sysToken__` 鍵〔只有輪詢是已發布之舊前端建置檔之真實形狀, 舊元件之函數呼叫仍帶 token, 外審 sol #8 以舊 bundle 核對〕; 空字串; 他人〕× 系統函數 3 個〕+輪詢 4+身分綁定 3〔標頭與本體分軸、綁 userId 非 token、標頭被拒本體有效〕+本體 token 型別軸 7〔null、false、true、0、`[]`、`{}`、物件〕+輪詢輸入形狀 5〔clientId 缺、空字串、數字、陣列、物件: 在身分關卡前即被輪詢層拒絕、鉤子只經連線閘一次〕+輪詢佇列 1〔被拒之輪詢不取走佇列, 合法身分仍取得原推播〕+設定盤點 1+函數呼叫 2; `EXPECT` 為字面值: 標頭不通過連線閘者一律 `permission denied`, 通過者新協定三者放行〔`[sys:getTableTags]` 另驗內容為 `{ mode:'syncKpTable', data:{ apis:<非空標記> } }`〕、其餘協定輪詢 `[sys:polling] permission denied`、函數缺鍵 `invalid token`／空與他人 `errUserIdMissing`)。**修前紅**(框架預設三者公開, 即變異 M1): 6 紅〔缺鍵輪詢 3 格＋輪詢專案 2＋設定盤點 1〕; **變異** 7 個全被抓(M1 拿掉設定、M2 多公開輪詢、M3 多公開 `[sys:getTableTags]`、M4 明列三者、M5 空陣列、M6 `getUserIdByToken` 回 token 非 userId、M7 `getUserIdByToken` 對空 token 回空字串〔fail-open〕; M3、M5 僅靜態盤點案抓到, M6 由「同 userId 另一把 token」案抓到, M7 14 紅)。已知取捨(外審 sol): 綁定於約 10 秒在線逾時後解除、並行首次綁定之先後等為框架語意, 不另寫逾時案(README 已載); 前端已啟動後中途換身分或 token 失效時輪詢被拒而畫面不再更新, 屬既有前端整合缺口〔連線閘於 `main` 入口拒絕同樣如此〕, 不在本任務範圍, 見 ADR-053。因 w-serv-webdata 1.1.16 輪詢改經 `verifyPolling` 而更動的既有測試 3 檔(非本套件規則變更): `api-accessMatrix`(輪詢 `clientId` 每次呼叫不同, 因同一 `clientId` 不同身分重用即被拒)、`api-connGate`(無 `clientId` 之輪詢在身分關卡前即被輪詢層拒絕, 鉤子一次非兩次)、`api-execIdentity`(本體 token 被拒者之輪詢被拒)。

### R-ORMDIAG-01 w-serv-orm 之診斷輸出(`opt.funLog`, 1.1.20 起)轉入 srLog: 只收 `label` 與安全摘要 `safe`, 不收 `detail`(w-serv-orm R-DIAG-01; 任務 20261028054319 第 154 項, 2026-10-28, api-run01, ADR-054; **2026-10-29 mig-api〔任務 20261029002013〕改依跨套件規格 `dspec/診斷輸出與遮罩.md`〔D1～D5、Q1～Q3〕與 wsemi 規則帳本 R-DIAG-01: 轉接器改用 wsemi 之 `genDiagFunLog`, 刪 `server/ormDiagLog.mjs`, ADR-055**; **2026-10-30 b-api〔任務 20261030184428, 第 198 項〕加第二道防線: 呼叫點帶 `{ safeKeys: SAFE_KEYS }`〔w-serv-orm 1.1.23 公開〕, 白名單外之鍵不入 srLog, ADR-056**)

> **本節摘要(mig-api 起)**: 遮罩、序列化、拷貝、摘要與伺服端轉接器之規則(單一實作、預設不輸出資料值、對外錯誤值不含憑證、永不拋錯且有界、一份共用語料)**只在 wsemi**(R-DIAG-01; 對外 8 函數之 JSDoc 為用法之準); 本套件只宣告「呼叫點」(`server/WWebApi.mjs` 之 `let ormLog = genDiagFunLog((o) => srLog.warn(o), { safeKeys: SAFE_KEYS })`, `SAFE_KEYS` 自 `w-serv-orm/src/safeKeys.mjs` 匯入)、不寫等價實作。本套件**不呼叫** `getDiag`／`getDiagSecrets`; `maskDiag*` 只在盤點之三檔(`WWebApi.mjs`、`procProxy.mjs`、`srLog.mjs`)、`getDiagShape`／`getDiagBriefErr` 須自 `wsemi/src` 匯入(`unit-ormDiagLog` ORMDIAG-021 鎖定; 新增即轉紅, 須補接線案並擴充語料子集; 規則見 R-LOG-01～03)。下列規則為本套件對該呼叫點之要求。

- **規則**: ⑥(b-api 起, ADR-056)**`safe` 之頂層鍵限 w-serv-orm 公開之 `SAFE_KEYS` 與恆保留之 `errType`、`errCode`**: 呼叫點必帶 `{ safeKeys: SAFE_KEYS }`, `SAFE_KEYS` 只能自 `w-serv-orm/src/safeKeys.mjs` 匯入一次(單一來源; 不自抄、不展開改造、不取自內部檔), 白名單外之鍵連同其值、巢狀物件不入 srLog; ①建立 w-serv-orm 之服務行程站點必須傳 `opt.funLog`(由 wsemi 之 `genDiagFunLog((o) => srLog.warn(o), { safeKeys: SAFE_KEYS })` 產生; 原 `server/ormDiagLog.mjs` 之 `createOrmDiagLog` 已刪, 不留相容), 使診斷輸出(寫入失敗、輸入被拒、ORM `catch` 等)不再寫行程標準輸出; ②`funLog` 只把 `label` 與安全摘要 `safe` 寫入 srLog(`srLog.warn({ event:'orm-diag', label, safe })`; 正規化由 `genDiagFunLog` 負責: `label` 控制字元換 `?` 且至多 200 字, `safe` 為物件〔值限字串至多 200 字、有限數字、布林、null、陣列至多 20 項與至多 2 層純物件〕, 無摘要者無 `safe` 欄; 1.1.23 以前 `safe` 為 JSON 字串, 為 Breaking change, README〈Upgrade Notes〉), **第三個引數 `detail`(主鍵、ORM 錯誤原文、查詢條件、資料列、Error)不讀取、不序列化、不寫入**——理由見 ADR-054 決定 3(白名單勝於正則遮罩; 可診斷性由 `ormFail`〔R-ERR-1〕與 `safe` 補足; 本套件日誌政策〔ADR-033〕不收上游原文與資料值); ③日誌寫入失敗不得影響原流程(`write` 同步拋錯吞下、回傳之 rejected promise 標記已處理、`close()` 之後不再寫入, 皆由 `genDiagFunLog` 負責); ④`srLog.clear()` 之前必先 `ormLog.close()`(`close()` 之後不再寫入; clear 之後再呼叫 log 方法會使宿主終止, w-syslog R21), 三處: `WServOrm` 建構失敗、`WServHapiServer` 建構失敗、`stop`; ⑤離線工具 `g_mOrm.mjs` 無 srLog、標準輸出即操作者終端機, 刻意不傳(w-serv-orm 預設輸出已不含主鍵、資料值與錯誤原文)。不傳 `logDetail`、不改 w-serv-orm 其他選項與行為。
- **站點全集(2026-10-28 盤點, 建立 w-serv-orm 恰 2 處)**:

| 站點 | 現況 | 判準 |
|---|---|---|
| `server/WWebApi.mjs`(`wp = WServOrm(ds, WOrm, url, db, { funLog: ormLog.funLog })`) | 已套 | `genDiagFunLog((o) => srLog.warn(o), { safeKeys: SAFE_KEYS })` 在 srLog 之後、`WServOrm` 之前; 三處 `srLog.clear()` 前各有 `ormLog.close()` |
| `g_mOrm.mjs:16`(離線工具 `g_initialTestData.mjs`、`g_backupDb.mjs`、`g_auditExternalRows.mjs`; `test/tools/e2e-setup.mjs` 亦載入) | 刻意不套 | 無 srLog; 預設 console 摘要不含個資 |

  盤點指令: `git grep -n -E "\bWServOrm\(" -- server src toolg srv.mjs "g_*.mjs"`(去掉以 `//`、`*` 起頭之註解行, 應恰 2 筆); `git grep -n -B3 "srLog.clear()" -- server/WWebApi.mjs`(3 處, 各自之前須見 `ormLog.close()`); 靜態盤點已寫成測試 `unit-ormDiagLog` ORMDIAG-022、ORMDIAG-023(原 010、011), 新增站點或漏 `close()` 即轉紅。
- **`safe` 之來源與前提**: `safe` 之鍵由生產者 **w-serv-orm ≥ 1.1.22** 以白名單決定(`n`、`ks`、`skipped`、`ok`、`type`、`reason`、`msgs`、`table`、`tables`、`keys`、`nOther`、`errType`、`errCode`; `errType` 只列內建類別名, `errCode` 只列明列之代碼; 只有標籤者無 `safe`); **雙層白名單**(ADR-056, 取代 ADR-055 決定 3〔原「funLog 端不再過濾」〕): 生產者於產生端過濾, 本套件於 funLog 端再以 `genDiagFunLog` 之 `opt.safeKeys`(wsemi ≥ 1.9.33)依 w-serv-orm ≥ 1.1.23 公開之 `SAFE_KEYS` 過濾; 以 package.json 下限(ORMDIAG-024)、`api-ormDiag` 之 `assertSafeShape`(鍵 ⊆ 公開 `SAFE_KEYS` ∪ `errType`、`errCode`, 不手寫第二份)、`unit-ormDiagLog` ORMDIAG-006／007／026 與 `api-ormDiagSafeKeys`(funLog 被餵白名單外之鍵)釘住; 表名取自 `ds` 之鍵(部署者定義, 視為非個資, 同 w-serv-orm 之前提)。R-ERR-1 之 `orm` 欄(2026-12-18 起為 `getDiagBriefErr` 摘要, 不含主鍵)仍由呼叫處 `ormFail` 記, 不屬本規則。
- **事件與統計**: 新事件 `orm-diag`(`level` 40); 統計資訊頁(`getStaEvent`)逐行計入任何帶 `event` 字串之行, 故會多出此事件名。
- **對 `w-serv-orm/src/` 之 import 全表(2026-10-30 b-api 盤點並逐一判定; 規則: 除公開入口外不 import w-serv-orm 內部檔, 診斷相關之內部檔〔`getDiagBrief.mjs` 等〕一律禁止)**:

| 模組(`w-serv-orm/src/…`) | 使用處 | 判定 |
|---|---|---|
| `WServOrm.mjs` | `server/WWebApi.mjs`、`g_mOrm.mjs` | 公開主入口, 保留 |
| `safeKeys.mjs` | `server/WWebApi.mjs`(`SAFE_KEYS`); 測試 `unit-ormDiagLog`、`api-ormDiag` | 公開(1.1.23 起), 保留; 本輪新增 |
| `baseline.mjs` | `server/procApis.mjs`、`server/syncApis.mjs`、`src/store/applyRows.mjs`、`src/components/LayoutContentEdit.vue`; 測試 8 檔 | 公開純函數子模組(w-serv-orm README〈純函數子模組〉, 前後端同構), 保留 |
| `checkOptRemoved.mjs` | `server/WWebApi.mjs`(於任何副作用之前拒絕已移除之 opt, 訊息單一擁有者為 w-serv-orm); 測試 `unit-wwebapi-opt` | 非診斷相關之既有 import, w-serv-orm README 未列為公開入口但無公開替代; 本輪不動(不屬診斷轉接), ADR-038 |
| `getDb.mjs` | `g_backupDb.mjs`(離線工具) | 非診斷相關之既有 import(離線備份工具), 本輪不動 |
| `genTestData.mjs` | `g_initialTestData.mjs`(離線工具) | 非診斷相關之既有 import(離線測試數據工具), 本輪不動 |

  盤點指令: `git grep -n -E "(from|import\(|require\()\s*['\"]w-serv-orm" -- server src toolg srv.mjs "g_*.mjs" test`(去掉註解行); 已寫成測試 `unit-ormDiagLog` ORMDIAG-025(模組指定詞 ⊆ 上表 6 項且 6 項皆有人用)與 ORMDIAG-026(`SAFE_KEYS` 只自 `safeKeys.mjs` 匯入一次、無本地宣告、`safeKeys` 選項值為該識別字、其餘檔案無第二份名單)。新增 import 須先判定並更新本表與 ORMDIAG-025 之 `ALLOWED`。
- **站點全集(2026-10-29 mig-api 盤點; reject／throw／'error' 事件／逐筆 err／console 出口共 256 站, 全部歸類無空白)**: 盤點指令 `git grep -n -E "Promise\.reject\(|\breject\(|\bthrow\b|evEmit\(|\.emit\(|\berr:|console\.(log|error|warn|info|debug)\(|process\.std(out|err)" -- server srv.mjs toolg "g_*.mjs" src`(去掉以 `//`、`*` 起頭之註解行與行尾註解; 當次機械掃描共 256 站, 其中 `src/**` 之 console 22 站為瀏覽器端, `src/**` 之 reject／throw 4 站為瀏覽器內固定鍵與 re-reject)。處置群組: ①固定詞彙 reject／throw 76 站(語系鍵、固定字面)與本套件自建之固定鍵／Error 20 站 → **不包**(dspec D3 例外); ②外來值轉出: WServOrm 建構失敗 1 站、`stop()` 釋放失敗之 `'error'` 事件 1 站 → 憑證已由 w-serv-orm 1.1.22 之 `diag.err` 遮罩, 本套件不再包(秘密來源同為 `url`, 同源重複遮罩無新增保護), 以 `api-ormDiagCred` 釘住; ③既有收斂(`ormFail`、`provideTabs` 之拒絕訊息: 外來 ORM／fetch 錯誤只落 err 鍵與類別、代碼摘要, 原文不入 log 與回應; 2026-12-18 ADR-064 起 log 端用 wsemi `getDiagBriefErr`)與認證階段印使用者物件(ADR-033 既有決定, spec/設計要點與取捨.md「記錄不修」) → **不改**; ④無效建構參數之 console 輸出 6 站 → **本輪改為只印型別**(D2; `url` 可為含帳密之連線字串, `api-ormDiagCred` 003～008)。**新增 reject／throw／emit／console 站點時**: 值為固定詞彙者不包; 含後端／驅動／使用端回呼之外來值者, 本套件持有之秘密來源只有 `url`(連線字串), 且 w-serv-orm 已於其站點遮罩 → 經 w-serv-orm 轉出者不再包, 自行呼叫外來函數者須新增 `getDiag`(宣告 `secrets`)並補接線案與語料子集, 同步更新 ORMDIAG-021。
- **驗證(b-api, 2026-10-30, 第二道防線 `safeKeys`, ADR-056)**: 新增或改寫 `unit-ormDiagLog` ORMDIAG-001、006、007、019、024、025、026(共 23 案)、`api-ormDiagSafeKeys`(3 案, 真後端＋真 srLog, funLog 被餵 `password`、`token`、巢狀物件、自有 `__proto__` 鍵)、`api-ormDiag`(`assertSafeShape` 改取公開 `SAFE_KEYS`)。**修前紅**(新相依 wsemi 1.9.33／w-serv-orm 1.1.23 ＋ 未改之 `WWebApi.mjs`): 5 紅〔ORMDIAG-001、006、007、026、SK-002〕, 其餘綠。**變異** 9 個全被抓＋依賴下限 1 個: M1 拿掉 `safeKeys`〔5 紅〕、M2 SAFE_KEYS 改自 `getDiagBrief.mjs` 匯入〔001、025、026 與子行程載入失敗〕、M3 公開匯入之外另 import 內部檔〔僅 025〕、M4 本地抄一份同內容之常數〔001、026〕、M5 白名單截短〔007、026 等〕、M6 加寬 `'password'`〔006、SK-002 等〕、M7 選項名拼錯〔5 紅〕、M8 空陣列〔含 `api-ormDiag` 001、003: 真實產出之 `n`、`ks` 丟失〕、M9 把名單當 opt 傳〔5 紅〕; 降 `w-serv-orm` 下限為 `^1.1.22` → ORMDIAG-024 紅。變異副本放 `./tmp/b-api/mut/<名>/{server,src/schema}`(`API_SERVER_MODULE` 指向), 詳見 `dnow/20261030184428/agent-out/b-api-修正報告.md`。全部 unit＋api: 1164 passing, exit 0(`quiet-run --lock`, 2m35s); e2e 未跑(只改伺服端診斷轉接, 不涉畫面)。
- **驗證(歷史, mig-api)**: `test/unit-ormDiagLog.test.mjs`(19 案: ORMDIAG-001～005 呼叫點〔表達式原文、寫入形狀、無 safe、noDetail 與 detail 不讀、close 閂〕、010～017 與 019 共用語料子集〔A01～A06、A09、A10 經呼叫點原文重跑; 排除 A07、A08 並鎖定〕、020 舊制不留、021 只用 `genDiagFunLog`、022 站點全集、023 `close()` 接線、024 依賴下限)、`test/api-ormDiag.test.mjs`(4 案, 加 `assertSafeShape`)、`test/api-ormDiagCred.test.mjs`(8 案: 001 建構失敗、002 `stop()` close 失敗, 003～008 無效建構參數)。**修前紅**(`git archive HEAD` 之 `server`／`src/schema` 副本經 `API_SERVER_MODULE` 指向): HEAD 碼＋w-serv-orm 1.1.20 → 25 案中 20 紅 5 綠(含 `api-ormDiagCred` 001、002 因 1.1.20 未遮罩而紅); HEAD 碼＋w-serv-orm 1.1.22 → 18 紅 7 綠(001、002 綠: 遮罩來自 w-serv-orm, 非本套件之碼)。**變異**: 見 `dnow/20261029002013/agent-out/mig-api-修正報告.md`。
- **驗證(api-run01 歷史紀錄, 已被上條取代)**: `test/unit-ormDiagLog.test.mjs`(11 案: ORMDIAG-001~009 純函數〔寫入形狀、無 safe、detail 不讀不寫、label 控制字元與長度、safe 序列化與長度與不可序列化、`srLog` 拋錯/缺 warn/undefined/null 不上拋、`warn` 回傳 rejected promise 不產生 unhandledRejection、`close()`、實例互不干擾〕、ORMDIAG-010 站點全集、ORMDIAG-011 `close()` 接線)、`test/api-ormDiag.test.mjs`(4 案, 埠 8574, 隔離子行程以 `pipeOut` 收 stdout: 001 `saveApi` 修改該筆 `ok:0` → `orm-diag` `apis.save fail`／`{"n":1,"ks":[0]}`／level 40, 不含主鍵〔email 型〕、資料值、`INJECTED-ITEM-FAIL`, console 無診斷行, 回應 `saveWriteFail`、庫內不變; 002 ORM reject → `apis.save catch`／`{"errType":"Error"}`, 不含 `INJECTED-FAIL`; 003 `deleteApi` 該筆 `ok:0` → `apis.del fail`; 004 成功寫入不產生 `orm-diag`)。**修前紅**(以 `git archive HEAD` 之 `server`／`src` 副本經 `API_SERVER_MODULE` 指向): `api-ormDiag` 001~003 紅(srLog 無 `orm-diag`), 004 綠(防噪音); `unit-ormDiagLog` 因 `server/ormDiagLog.mjs` 於 HEAD 不存在而載入失敗。**變異** 12 個全被抓(m1 不傳 funLog、m2 寫入 `detail`、m3 `funLog` 上拋、m4 加 `console.log`、m5 拿掉 `closed` 閂、m6 `label` 不遮控制字元、m7 不吞 promise reject、m8 `safe` 不截長度、m9 改用 `info`、m10 `stop` 路徑漏 `ormLog.close()`、m11 `label` 不截長度、m12 讀取 `detail` 但不寫入; m12 初次存活〔`JSON.stringify` 不觸發陣列非索引屬性之 getter〕, 已把測試之 `detail` 改為帶可列舉取值器之物件後被抓)。測試輔助 `test/tools/apiHarness.mjs` 增選項 `pipeOut`(預設行為不變)與 `getOut()`。

### R-PUBLICAPIS-01 一般使用者以 token 取得 API 清單: `GET /api/getApisList?token=`, 只含啟用中、只含公開欄位白名單, 固定排除憑證(使用者 2026-10-24 裁示〈經由指定 token 應該是取得 api 清單〉; 2026-10-24, api-run01, ADR-051)

- **規則**:
  - token 須通過完整驗證: `getTokenUser`(有效使用者、欄位齊備) ＋ 部署方 `verifyClientUser(user, 'getApisList')`; **不要求系統管理者**(一般使用者與系統管理者皆可). 失敗回 `state:'error'` 與固定鍵(`errTokenNoPermission`、`errUserNotFound`、`errUser…Missing`、`errUserNoPermission`、讀取失敗 `getDataError`), 不含清單與憑證.
  - 只回**啟用中**(列自身有 `isActive` 且嚴格為 `'y'`; 缺欄、原型鏈上之值、空字串、`'Y'`、`'n'` 皆排除)之 API; `procApis.getPublicApisList` 以查詢條件 `{ isActive:'y' }` 先篩, `pickPublicRows` 再嚴格比對一次.
  - 每列**只含公開欄位白名單**(單一來源 `src/schema/contracts/apis.mjs` 之 `fieldsPublic`, 17 欄): `id`、`order`、`name`、`description`、`url`、`method`、`version`、`group`、`levels`、`keywords`、`state`、`creator`、`dataSource`、`mdInputParams`、`inputExample`、`mdOutputParams`、`outputExample`; 缺欄補空字串; 只讀列自身屬性. **固定排除**: 第三方憑證 `tokens`、`authConfigJson`; 測試設定 `testBaseUrl`、`authType`、`defaultHeadersJson`、`defaultQueryJson`、`defaultBodyJson`、`contentType`; 伺服器專有 `timeCreate`、`timeUpdate`、`isActive`、`userIdUpdate`、`srcKey`.
  - 白名單為**字面值**(不由 `fieldsExternal` 衍生): schema 新增欄位預設不公開; `unit-contract` C09／C10 強迫每欄分類為公開／本系統擁有／伺服器專有三者之一.
  - 成功記 srLog `api/getApisList`(只含 `userId`); 失敗記 error key; 查詢字串只印鍵名, token 經 wsemi `maskDiagToken` 才印.
- **站點全集**: 公開欄位之唯一投影點 `server/pickPublicApis.mjs`(`pickPublicRow`/`pickPublicRows`); 唯一呼叫者 `procApis.getPublicApisList` ← `GET /api/getApisList`. 整列(含憑證)只由資料通道 `getApisList`／`apis.select` 回傳, 僅系統管理者(R-ADMINONLY-01).
- **盤點指令**: `git grep -n "pickPublicRows\|fieldsPublic" -- server src`(公開欄位只應在這些處被引用; 其他處新增 apis 列輸出給一般使用者者違規); `git grep -n "getPublicApisList" -- server`(定義 1＋路由 1).
- **驗證**: `test/api-publicApisList.test.mjs`(埠 8569): 4 種 token(一般使用者 2、系統管理者 2)取得相同公開視圖(只含啟用中 pa-1／pa-2, 停用 `n`／缺欄／空字串／`Y` 皆不含; 每列鍵恰為字面值白名單依序; 回應全文無 `SECRET-`)、逐欄值、唯讀(只 `apis.select`)、鉤子 `from='getApisList'` 恰一次、saveApi 新增後即時出現且憑證不出現、空表回 `[]`、一般使用者經資料通道取同名函數被拒; 11 種無效 token 情境(未帶／空／查無／欄位不齊／欄位不合／鉤子 false／鉤子僅 main／拋錯／reject／undefined／`tokNonAdminDenied`)皆固定鍵、不含清單與鉤子內容、認證未過不呼叫鉤子; 只接受 GET; srLog. `test/unit-publicApis.test.mjs`(P01~P10): 白名單字面值、分類完整、逐欄哨兵、`isActive` 嚴格、非陣列、`procApis.getPublicApisList` 呼叫形狀與失敗. 修前紅與變異見報告.

### R-PROXYTARGET-01 測試分頁代發請求預設拒絕內網與本機位址; 依解析後之 IP、連線位址即檢查位址、轉址逐跳檢查; 可開關可調整(跨套件規格 P1; 使用者 2026-10-23 裁示; 2026-10-23, api-run02, ADR-049)

- **規則**:
  - 內建政策(`server/proxyTargetPolicy.mjs`)預設拒絕凡「非全域單播」之位址: IPv4 之 `0/8`、`10/8`、`100.64/10`、`127/8`、`169.254/16`、`172.16/12`、`192.0.0/24`、`192.0.2/24`、`192.168/16`、`198.18/15`、`198.51.100/24`、`203.0.113/24`、`224/4`、`240/4`; IPv6 之 `2000::/3` 以外全部、並排除 `2001::/23`、`2001:db8::/32`、`3fff::/20`; IPv4 映射／NAT64／6to4 改查內嵌之 IPv4, `64:ff9b:1::/48` 拒絕; `localhost`／`*.localhost` 名稱不待解析直接拒絕. 無法解析為 IP 者視為非公開.
  - IP 字面值於連線前由 `checkUrl` 檢查(每跳); 主機名由 undici `Agent` 之 `connect.lookup`(`createGuardedLookup`)於連線當下解析、檢查**全部**結果(任一不被允許即整次拒絕), 通過者原組交回連線, **不二次解析**; 轉址每一跳先 `isAllowTarget`、後內建檢查.
  - 設定: `opt.proxyAllowInternal`(`'n'` 預設／`'y'`, 亦布林; 其他值建構拋 `invalid opt.proxyAllowInternal`); `opt.proxyAllowList`(陣列; 項為 IP／CIDR／主機名; 不合法建構拋 `invalid opt.proxyAllowList`); 兩者皆先於 srLog 與任何副作用檢核. IP／CIDR 涵蓋之位址不受拒絕(IPv4 映射之 IPv6 亦以 IPv4 比對); 主機名所列之主機其解析結果不受拒絕; `localhost` 名稱須列 `localhost` 本身; 公開位址不受清單影響.
  - 與 `isAllowTarget` 並存: 皆須通過(AND), 先 `isAllowTarget`; 放行清單不繞過 `isAllowTarget`, `isAllowTarget` 回 true 不放寬內建拒絕. 鉤子收到之網址即實際送出者(首跳為 query 併入後之 `u.href`, 轉址跳為 `nextUrl.href`); 可同步或非同步(`await`), 解析為 `false` 拒絕, 拋錯或 reject 視同拒絕(fail-closed, 固定鍵、不外洩); 首跳拒絕記 srLog reason `isAllowTarget`.
  - `proxyAllowList` 項之末段為數字或十六進位(`0x7f000001`、`example.123`)者不合法(URL 把它當 IPv4, 列了永不命中); `hostOf` 去除全部尾端點(`localhost..`、`127.0.0.1..`).
  - 被拒: 回固定鍵 `errReqTargetNotAllowed`(不回顯位址與憑證); srLog `{ event:'proxyRequest-target', err, reason, hop }`(`reason`: `internalAddress`／`internalName`／`resolvedInternal`／`isAllowTarget`〔部署方鉤子於首跳拒絕; 轉址跳之鉤子拒絕仍記 `proxyRequest-redirect`〕; 不含網址、主機名與位址).
  - 傳輸為 `undici` 套件之 `fetch`＋`Agent`(`package.json` 相依 `undici ^8.12.3`, lock 釘 8.12.3; `engines.node >=22.19.0`, 不為舊 Node 保留 7.x 路徑; 2026-11-09 wa114 由 7.28.0 升版); 預設補 `user-agent: node` 以維持目標端所見之請求; `stop()` 釋放連線池(`closeProxy`, 以 `destroy` 立即終止進行中請求, 不等逾時).
  - **傳輸升版時須維持之目標端所見之請求與回應格式**(7.28.0 → 8.12.3 並排探測, 唯二差異): ①`Agent` 固定 `allowH2: false`(8.x 對 TLS 預設協商 h2: `statusText` 變 `''`、回應無連線層標頭、目標所見為 HTTP/2); ②https 且使用者未給 `accept-encoding`、`range` 時, 每跳於 `Headers` 複本補 `accept-encoding: br, gzip, deflate`(8.x 預設多 `zstd`; http 仍為 `gzip, deflate`; 使用者自給者與 `Range` 之 `identity` 不動). 日後再升 undici 須以同一組探測並排比對(見 `sgud/exp/experience.md`), 守門之接點(`connect.lookup` 之呼叫形狀、`destroy`)以 `unit-procProxyTransport` 之 UD8-02／UD8-05 驗.
  - guarded lookup 之 `options` 形式: 物件(原樣保留 `family`／`hints` 並加 `all:true`)、數字(舊式 family, 正規化為 `{ family }`)、省略; `isBlockedTargetError` 沿 `cause` 與 `AggregateError.errors` 遍歷(有已訪問集合與總量上限, 循環不卡住).
  - 連線池重用既有連線時不再解析(該連線建立時之位址已檢查); 關閉連線池後重連須重新解析與檢查(`unit-procProxyTarget` 之連線池案).
  - 參考部署 `settings.json` 預設拒絕(`proxyAllowInternal:'n'`, `proxyAllowList:[]`); 測試以 `restartBackend(genTempSettings({ proxyAllowList: ['127.0.0.1'] }))` 或子行程 `opt` 放行 `127.0.0.1`.
- **站點全集**(2026-10-23):

| 站點 | 目標位址之檢查 | 判準 |
|---|---|---|
| `proxyRequest` 首跳 | `isAllowTarget`(網址層)→ `targetPolicy.checkUrl`(字面值／localhost 名稱)→ guarded lookup(主機名) | 已套(`unit-procProxyTarget`、`api-proxyTarget`) |
| 轉址每一跳(301/302/303/307/308) | 同上, 先 `isAllowTarget` | 已套(`unit-procProxyTarget`「轉址每一跳皆檢查」、`api-proxyTarget` 放行清單區) |
| 其他代發出站請求 | 本套件僅 `proxyRequest` 與 `srv.mjs` 之 `getUserByToken` 呼叫 SSO(部署方設定之位址, 非使用者可控) | 不適用(`git grep -nE "fetch\(" -- server srv.mjs`) |

- **盤點指令**:
  - 出站 `fetch` 之全集: `git grep -nE "\bfetch\(" -- server/*.mjs`(應只有 `procProxy.mjs` 之 undici `fetch`; 新增出站請求須經同一政策).
  - `procProxy` 之傳輸: `git grep -nE "from 'undici'" -- server/`(應只有 `procProxy.mjs`).
  - 傳輸之協定與預設標頭釘住: `git grep -nE "allowH2|DEFAULT_ACCEPT_ENCODING_HTTPS|hopHeaders" -- server/procProxy.mjs`(`new Agent` 須含 `allowH2: false`; 每跳 `fetch` 之 `headers` 為 `hopHeaders`); 版本: `node -e "const p=require('./package.json');console.log(p.dependencies.undici,p.engines.node)"`(應為 `^8.12.3 >=22.19.0`, 由 UD8-01 驗).
  - 政策之範圍表: `ksNetV4`／`ksNetV6Special` 與 `unit-proxyTargetPolicy` 之 IPv4／IPv6 表逐項對照(新增或移除網段須兩處同步).
- **驗證**: `test/unit-proxyTargetPolicy.test.mjs`(IPv4 表 58 筆含各網段首尾與緊鄰外側、IPv6 表 41 筆、allowList 解析與邊界、guarded lookup)、`test/unit-procProxyTarget.test.mjs`(埠 11087; 預設拒絕 25 種目標、allowInternal／allowList、主機名解析與 rebinding〔解析 1 次且連線位址即檢查位址〕、轉址逐跳、與 `isAllowTarget` 並存之先後)、`test/api-proxyTarget.test.mjs`(埠 8560／8561／8562／8563; 真資料通道)、`test/unit-wwebapi-opt.test.mjs`(設定檢核先於 srLog). 既有 `unit-procProxy` 29 案(以注入之政策放行 127.0.0.1)證明傳輸改用 undici 套件後契約不變. `test/unit-procProxyTransport.test.mjs`(wa114, 30 案, 埠由系統配發; 起真 http／https／h2 server, 暫關憑證驗證用 `test/tools/tlsFixture.mjs` 之測試專用自簽憑證): UD8-01 版本與 engines、UD8-02 位址檢查於建連時(解析未回覆前零連線、呼叫形狀 `all:true`)、UD8-03 全部解析結果皆檢查(7 種答案組合＋對照)、UD8-04 轉址每跳(解析結果含未放行位址之主機名)、UD8-05 `close` 立即釋放閒置之池內連線、UD8-06 固定 HTTP/1.1(可協商 h2 之 server)、UD8-07 預設 `Accept-Encoding`(http／https／自給／Range／逐跳 scheme)、UD8-08 gzip／br／zstd 回應解碼. 修前(7.28.0): 只有 UD8-01 紅(版本釘住); 8.12.3 加舊 `procProxy`: UD8-01、UD8-06、UD8-07(3 案)紅; 變異(複本): 只查第一個解析結果 7 案紅、不查位址 10 案紅、不固定 HTTP/1.1 1 案紅、不補預設 `Accept-Encoding` 3 案紅.

## 迭代使用端傳入之物件與使用端字串鍵(R-OBJ-ITER-01 / R-KEY-01; 2026-10-20, 主控第 90 項; 對應 wsemi 同名規則、w-web-perm 與 w-web-sso 同日修正)

軸: 輸入來源(外部同步本體之列物件 / API 定義內之 JSON 字串 / API 名稱與 levels / log 之事件名) × 走訪或取值方式(lodash `each / map / size / …`、`get / set` 路徑、自有鍵) × 物件內容(含數字 `length` 鍵: 0、1、2、2^32-1; 名稱含 `.` 或 `[`) × 後果(真實鍵被略過 / 迭代 `length` 次〔CPU 空轉〕/ 節點被換掉).

- **R-OBJ-ITER-01 迭代使用端傳入之物件, 只依自有可列舉字串鍵; 數字 `length` 鍵不得使走訪改成陣列樣**: lodash `each / map / filter / size / sortBy / …` 對具非負整數 `length` 屬性(0 ≤ 整數 ≤ 2^53-1)之任何物件改走索引 `0..length-1`、不走自有鍵, 迭代次數即 `length` 之值. 迭代外部應用送入之列物件、API 定義內之 JSON 解析結果等一律 `Object.keys`; 真陣列以索引走訪.
- **R-KEY-01 以使用端給定之字串組 lodash 路徑者, 改以陣列路徑或自有鍵**: lodash `get / set` 把含 `.`、`[` 之字串解析為路徑. `levels` 以 `.` 分層屬設計(seed 如 `寵物.狗狗`), `name` 為使用端給定之任意字串, 只可作為單一層級(`apiTreePath`).
- 實測(2026-10-20, HEAD `71ce10b`, 經真後端 `POST /syncAndReplaceTabs?keyTable=apis`, token=sys): 列 `{ name: 'base64:SGVsbG8=', url: 'base64:…', length: 0 / 1 / 3 }` → 庫內 `name` 為字面 `base64:SGVsbG8=`(還原靜默失效; 無 `length` 之對照列為 `Hello`); 同批第一列含 `length: 2`、第二列無 → 第一列未還原; `length: 4294967295` → 8 秒內無回應(後端同步空轉, 事件迴圈阻塞). 前置: `getAndVerifyAppUser`(參考部署要求 `isAdmin==='y'`; 非 production 之 `sys` 捷徑即系統管理者), 屬已授權呼叫者之資料正確性 / 服務中斷問題, 非匿名可觸發.
- **站點全集(2026-10-20; 行號為修正前 HEAD `71ce10b`; 範圍 `server/`、`srv.mjs`、`g_*.mjs`、`toolg/`、`src/`〔含 `.vue`〕)**:

| # | 站點 | 迭代對象與來源 | 判定 |
|---|---|---|---|
| 1 | `server/syncApis.mjs`(2026-10-23 自 `WWebApi.mjs` 移入) 之 base64 還原: 原 `each(row, (v, k) => …)`(2026-10-20 改 `for … of Object.keys(row)`), 現不走訪列物件之鍵, 只以自有屬性(`own(raw, f)`)逐一讀取契約列舉之欄位(`fieldsExternal`)與 `srcKey`/`id`, 其餘欄位名(含 `length`)不被走訪亦不複製進庫 | 外部應用送入之列物件 | **已套**(更嚴: 不走訪; `unit-iterSites` SITE-API-001 改守 `syncApis.mjs`; `api-import`「任意欄位名」) |
| 2 | `server/WWebApi.mjs:602 map(rows)`、`:610 each(rows, (row, krow) => …)` | `:578` `isarr` + 非空守門、`:595-599` 逐列 `iseobj` 後之真陣列(JSON 不能偽造 `[object Array]`) | 刻意不套 |
| 3 | `server/WWebApi.mjs:648` `each(rsExist, …)`、`:637` `ltdtmapping` | 資料庫 `select` 陣列; 固定欄位清單 | 刻意不套 |
| 4b | `server/procProxy.mjs:226-228` 回應標頭 `resHeaders[k] = v`(外審 sol 指出, 初版漏列) | 標頭名由目標伺服器決定: 合法標頭名 `__proto__` 之一般指派被忽略, 測試分頁顯示之回應標頭缺一項 | **已套**(`Object.defineProperty` 自有資料屬性; `unit-procProxy` PROXY-R-001) |
| 4 | `server/procProxy.mjs:24-43`、`server/checkSyncRows.mjs:36 / 70`、`src/schema/tables/apis.mjs:132`(`dtmapping`) | `isarr` + `Object.keys`; `ltdtmapping` 之後之真陣列索引迴圈; 固定取欄(建議書排除項, 已核對) | 刻意不套 |
| 5 | `server/getOptDataChannel.mjs:1`(lodash `keys`)、`server/procLang.mjs` 之 `each` | 部署設定與語系字典(信任邊界為部署方) | 刻意不套 |
| 6 | `server/staLogs/staLogsCore.mjs` `b.kp[e]`(事件名為鍵) | log 之 `event`: 皆為程式碼常數(字面值不含 `.`、`[`, 由 `SITE-API-004` 守), 非使用端字串 | 刻意不套 |
| 7 | `src/components/LayoutContentTest.vue:363` `jsonToRows` 之 `each(obj, …)` | `defaultQueryJson` / `defaultHeadersJson` 解析後之物件: API 定義者或外部同步給定, 鍵含 `length`(如分頁參數 `{ "start": 0, "length": 10 }`)時預填成鍵 `0…9`、值 `undefined` 之假列並略過真實鍵 | **已套**(`mShare.jsonToKvPairs`) |
| 8 | `src/components/LayoutContent.vue:440-451` `genTree` 之 `get / set(tr, \`${v.levels}.${v.name}\`)` | `name` 為任意字串, 含 `.` 或 `[` 時被拆層 / 當索引; 名稱 `a` 與 `a.b` 並存時 `a` 之葉(id 字串)被 `set` 換成物件而自樹消失 | **已套**(`mShare.apiTreePath`: `levels` 仍以 `.` 分層、`name` 為單一葉名; `mShare.apiTreeSet`: 各層以自有鍵判斷與寫入——外審 sol 指出 `get(tr, [.., '__proto__'])` 取得繼承之 `Object.prototype` 被當成既有群組、lodash `set` 又拒寫 `__proto__` / `constructor`, 名稱為此類字串之 API 自樹上消失; `kpTree` 〔API id 為鍵, 外部同步可給任意字串主鍵〕改無原型; 外審 minimax / sol 指出 `levels` 為空字串時路徑須與修改前相同, 現以 `toPath('${levels}.')` 取代末段, 逐一等價) |
| 9 | `src/components/LayoutContent.vue` 其餘 `each(apis)`、`filter`、`size`、`find` | `cloneDeep(vo.apis)` 之陣列(`recvData` 同步層產出) | 刻意不套 |
| 10 | `src/components/LayoutContentStats.vue:248 / 255 / 277 / 284 / 305-361` | `freq` 以 `isearr` 保證為陣列; `keys(d)` 對一般物件走自有鍵; `sumBy` 以函數; `get(item, \`data.${k}\`)` 之 `k` 為事件名(程式碼常數, 見站點 6) | **已套**(2026-10-20 第 93 項, ADR-042: 三處取值〔重採樣加總、圖表系列、事件統計表〕改經 `mShare.getFreqVal` 自有屬性取值, 事件名含 `.` / `[` 亦正確; `SITE-API-004` 改為只守保留字 `count` 與原型鍵名〔統計頁 `acc` / `merged.data` 與 `staLogsCore` 以事件名為物件鍵〕, 新增 `SITE-API-005` 守取值經 `getFreqVal`) |
| 11 | `src/plugins/mUI.mjs`、`submitGuard.mjs`、`src/store/mutations.mjs`、`LayoutContentEdit.vue`、`Layout*.vue`、`g_provideApis.mjs`、`srv.mjs` | `$children`、schema 建表物件、`runSubmit` 字面鍵 map、常數、種子 | 刻意不套 |

- **盤點指令**: `git grep -n -E "lodash-es/(each|forEach|map|filter|reject|reduce|some|every|find|findLast|flatMap|groupBy|countBy|keyBy|partition|sortBy|orderBy|includes|size|toArray|sample|shuffle|merge|mergeWith|mapKeys|mapValues|sumBy|maxBy|minBy|uniqBy)\.js" -- server src srv.mjs g_*.mjs toolg` 得持有者, 逐檔 Grep 呼叫點判迭代對象來源; 路徑: Grep `(^|[^.\w$])(get|has|set|unset|update|at|result|pick|omit)\(` 且第二參數非字面字串者. 可執行版: `unit-iterSites` SITE-API-001～004.
- **測試**: `api-syncIter`(AI-001～005, 經真後端 / 真 HTTP; 修前 AI-002 / 003 / 005 失敗; length 另測 -1 / 1.5 / '3' / null 為不構成陣列樣之對照)、`unit-jsonToKvPairs`(KV-001～005; KV-005 以子行程驗 length 2^32-1 立即返回)、`unit-apiTreePath`(TP-001～006: 路徑、與修改前逐一等價、a 與 a.b 並存、levels 為空、原型鍵名經 `convertToTree` 後皆在樹上)、`unit-staFreq`(SF-001～004, 第 93 項: 事件名含 `.` / `[` / `/` 取自有值並以改造前取值式為缺陷對照、缺鍵與非物件回預設、原型鍵名不取繼承值、一般事件名與改造前輸出逐一相同〔固定種子 200 組〕)、`unit-iterSites`(SITE-API-001～005; 004 涵蓋 `event:` 字面值與樣板字串、`wrapRouteErrLog`、`wrapErrLog`〔事件名 `kpfun-` + 名稱〕, 並擋 `count` 與原型鍵名)、`unit-procProxy`(PROXY-R-001).
- **變異驗證(2026-10-20, 8 項全數轉紅, 每項植入後還原並比對 sha1 相同)**: A1 base64 還原改回 lodash `each` → `api-syncIter` 3 案(AI-002 / 003 / 005); A2 / A8 `jsonToKvPairs` 改回 `each` → KV-001 / KV-005(子行程逾時); A3 / A6 `apiTreePath` 改回字串路徑 → TP-002 / 004 與 TP-003b / 005; A4 `apiTreeSet` 末層含繼承值判斷 → TP-006; A5 `procProxy` 改回一般指派 → PROXY-R-001; A7 建樹改回 lodash `set` → SITE-API-003.
- **變異驗證(2026-10-20 第 93 項, 6 項全數轉紅, 每項植入後還原並以 sha1 核對相同; 腳本 `mutate.mjs` 見 w-web-sso `tmp/ledger/`, 暫存區可能已清)**: A1 重採樣加總改回 lodash 字串路徑 → SITE-API-005; A2 事件統計表 `sumLastN` 改回字串路徑 → SITE-API-005; A3 `getFreqVal` 內改用字串路徑取值 → SF-001(+ SITE-API-005); A4 移除自有屬性判斷 → SF-003; A5 整個改為 lodash 陣列路徑 `get(item, ['data', key], def)`〔含點事件名可取、但取繼承值〕→ SF-003(第一版 A5 只改末段而保留自有屬性判斷, 為等價變異, 已改為整體替換); A6 圖表系列站點傳錯鍵(`valueKey` 改為 `count`)→ SITE-API-005(精確呼叫文字比對; 外審 sol 指出舊版只數呼叫次數之變異可存活).
- **前端回歸（含真實頁面對照, 2026-10-20 第 93 項）**: 複製 repo 至 `tmp/e2e-fixed/`（現行版）與 `tmp/e2e-head/`（另以 HEAD 版覆蓋 `LayoutContentStats.vue` 與 `mShare.mjs`）各自 `vue-cli-service build`、副本內 `node srv.mjs`; 合成 log 含事件名 `it.dotted.event`（7 筆）、`kpfun-x[0]`（3 筆）: HEAD 版統計表「最近 1 日」兩者皆 0, 現行版為 7 與 3; 副本內 `e2e-stainfor` 6 / 6、`e2e-display` 17 / 17（標準圖零重產）; 副本事後刪除. 原「前端回歸(2026-10-20)」見下條.
- **前端回歸(2026-10-20)**: 驗前端改動不動 tracked `dist/`——複製 repo 至 `<repo>/tmp/e2e-copy/`(含 db 副本、不含 node_modules; bare import 由副本往上走到 repo 之 node_modules)、副本內 `vue-cli-service build`、副本內 `node srv.mjs`、再以 `mocha` 跑 `e2e-display` 17 + `e2e-apitest` 28 = 45 / 45(標準圖零重產). **注意**: 在 11005 無人時直接跑 `api-*.test.mjs` 會觸發 harness 之 `npm run build` 改寫 tracked `dist/`(2026-10-20 一次失誤, 已以 `git show HEAD:` 寫回); 跑 api 層前先起後端.

## 統計資訊之輸出上界: 桶以「現在所屬桶」為上界, 不輸出未來時間桶(R-STA-FUTURE-01; Gitea #58〔使用端〕; 2026-11-03, wa58〔任務 20261103123942〕, ADR-058; 契約見 `spec/流程_統計資訊.md`〈`getStaEvent` 輸出契約〉FB-1~FB-5)

| 規則 | 站點全集(統計模組內輸出或使用時間桶之處, 2026-11-03 盤點) | 判準(已套／未套／刻意不套) | 盤點指令 |
|---|---|---|---|
| **輸出之資料桶以 `kpTime` 最末桶(現在所屬桶)為上界**: 所屬桶晚於它之紀錄不產生桶(`hr`、`day` 皆然); 上界為桶非時刻, 現在所屬桶內略晚於現在者照計(FB-1、FB-2); 輸出最末列恆為現在所屬桶(FB-4); **不得為「對齊 legacy」而恢復資料桶聯集**(legacy 無上界屬缺陷, ADR-058) | `server/staLogs/staLogsCore.mjs` `buildOutput`(唯一輸出點; 上界判定 `isLaterLabel`, 年份 ≥ 10000 之長標籤先比長度、`'Invalid Date'` 字典序大於數字開頭) | **已套**(`unit-staLogs-futureBucket` 42 案; 修前〔HEAD 副本〕2 綠 40 紅〔綠者為 FB-2-hr／FB-2-day 之「現在所屬桶內照計」守護案〕, 修後 42 綠; 12 個上界變異全被抓, 見報告) | `git grep -n -E "isLaterLabel\|labelEnd" -- server/staLogs`(應只在 `staLogsCore.mjs`); `git grep -n "buildOutput" -- server test`(輸出點唯一, 呼叫者 `run`) |
| 過濾**只在輸出層**: 掃描與檔級快取不依 `timeNow` 上界, 使快取之彙總完整、`timeNow` 後移時未來桶得以出現(FB-3) | `staLogsCore.mjs` `scanFile`(只有下界 `tms > tStartMs`)、`run` 之快取分流與 `cacheDir.set`、`staLogsCore.callWorker.mjs`／`staLogsCore.shellWorker.mjs`(只回各檔彙總 `agg`, 輸出仍經 `buildOutput`) | 刻意不套(變異 M11「快取前丟棄未來桶之彙總」被 FB-3 抓) | `git grep -n -E "tStartMs\|scanTStartMs" -- server/staLogs`(掃描只有下界) |
| 窗內補零之桶序列 `kpTime`(自窗起點所屬桶至現在所屬桶)為上界之唯一來源 | `staLogsCore.mjs` `genPlan`(`tEnd = now.startOf(unit)`) | 已套(本就以現在為止; 變異 M12「`kpTime` 末桶多延伸一桶」被 FB-4 抓) | 同上 |
| 其他經手時間桶但不產生桶者 | `staEvent.mjs`(薄殼, 回 `r.rs`)、`filterVpfsByWindow.mjs`(檔名層只剔窗前檔, 即下界; 未來檔名照開、由輸出層過濾)、`WWebApi.mjs` `getStaEvent`(不傳 `timeNow`, 用真實現在) | 刻意不套(無輸出未來桶之路徑; 單一擁有者為 `buildOutput`) | `git grep -n -E "staLogs\|staEvent" -- server srv.mjs` |
| 下游消費者(前端)不另過濾, 依後端上界之保證 | `src/components/LayoutContentStats.vue` `eventRows`(`arr.slice(-N)` 取最近 N 桶, 前提為末桶即現在)、`resampledData`、`allEvents`、`chartOption`; `src/plugins/mShare.mjs` `getFreqVal`(只取值) | 刻意不套(同一契約不在兩處各寫一份; 前端依 FB-4) | `git grep -n -E "slice\(-" -- src` |
| golden 之 `expected.json` 由產生器自 legacy 輸出剔除未來桶(不手改、不動 legacy 檔) | `test/staLogs-golden/gen-expected.mjs` `dropFuture`、`expected.json`(hr 剔 `2026-09-01T13`、day 剔 `2026-09-01`, 內容皆僅 fixture 之 `future-1d` 1 筆)、`unit-staEvent-golden` GOLD-001 | 已套(與 HEAD 版之差異恰為該 2 列, `tmp` 比對腳本實證, 見報告) | `node --import ./test/staLogs-golden/fakeDate.mjs test/staLogs-golden/gen-expected.mjs expected`(重產後 `git diff --stat test/staLogs-golden/expected.json` 應為 0) |
| 標準圖不含未來桶 | `test/pics/stainfor/`(合成 log 皆不晚於現在; `_staref` 圖橫軸末端為最後一日) | 已查, 0 張重產(見報告) | 目視 `_staref-*-chart.png` 末端; `e2e-stainfor` 比對 |
| 同型於 w-web-sso、w-web-perm 之 `staLogsCore` | 兩套件各自之 `server/staLogs/staLogsCore.mjs`(ADR-028 鏡像來源) | 非本套件(另案, 主控派工) | — |

測試對照: `test/unit-staLogs-futureBucket.test.mjs`(FB-1: 300 天後／同檔內／現在 +1 小時 hr 與 day 之歸屬差異／+13 小時／荒謬時間／worker 路徑／`buildOutput` 直測; FB-2: 現在所屬桶內略晚於現在, 桶邊界 ±1 ms; FB-3: 快取開啟時 `timeNow` 後移與移回; FB-4: 只有未來紀錄時之末列與桶數; FB-5: 與依時間值判定之獨立 oracle 全等〔3 seed × hr/day × timeLength 0/1/7〕, 含無未來紀錄之合法輸入); 環境變數 `STALOGS_CORE_MODULE`(被測 `staLogsCore.mjs` 副本, 連同同夾之 `staLogsCore.callWorker.mjs`、`filterVpfsByWindow.mjs`)可指向 `./tmp/` 副本, 供修前紅與變異。`unit-staEvent-golden` GOLD-001(`future-1d` 計 0、末列為現在所屬桶)。

## 統計資訊之 `timeLength`／`opt.timeNow` 入口檢測: 數字字串收下並以轉換值為準, 無效固定鍵、不回顯值; `timeNow` 限 1970～2100(R-STA-TIMELENGTH-01; 跨套件規格 `dspec/輸入參數之檢測機制.md` K3／K4／K7／K9、§5.1; 2026-11-23, twa1〔任務 20261123082127, 排程第 301 項〔api 側〕〕, ADR-062; 與 ADR-030 之輸入閘〔`Number.isInteger`〕收斂為規格判準; 範本 w-web-perm R-STA-TIMELENGTH-01、w-web-sso)

| 規則 | 站點全集(`git grep -n timeLength -- server` 可執行碼, 2026-11-23) | 判準(已套／未套／刻意不套) | 盤點指令 |
|---|---|---|---|
| **`timeLength` 單一擁有者 `parseTimeLength`**(`staLogsCore.mjs`): wsemi `iseint(v, { min: 0, max: 3650 })`, 有效為整數或其數字字串(去頭尾空白, 其後只用轉換後之值, K4; `-0`／`'-0'`→0); 無效回 `null`, 永不拋錯、不回顯值(K9); 不得另留第二份檢測(原 `Number.isInteger(timeLength…)`) | `staLogsCore.mjs` `genPlan`(首動作, 先於 `subtract` 與 `kpTime` 迴圈); 遠端入口 `WWebApi.mjs` kpFunExt `getStaEvent`(只轉交 `staEvent`)→`staLogs/staEvent.mjs`→`staLogsCore.callWorker.mjs`→`staLogsCore.mjs`; HTTP 路由不收 `timeLength` | 已套(TL-006a 全集釘住 4 檔, 006b 檢測先於 subtract 與迴圈, 006c 遠端入口只經 `staEvent` 且無第二份檢測) | `node node_modules/mocha/bin/mocha.js test/unit-staLogs-timeLength.test.mjs --timeout 600000`; `git grep -n -E "Number\.isInteger\(\s*timeLength" -- server`(應無) |
| 無效 `timeLength` 一律固定鍵 `errTimeLengthInvalid`: `genPlan` 同步 `throw new Error`; `staLogs()`／`staLogs`〔worker 版〕／`staEvent` 回傳 Promise → `Promise.reject('errTimeLengthInvalid')`(字串, 不同步 throw、不回顯值); 經資料通道回 `{ state:'error', msg:'errTimeLengthInvalid' }`, srLog `kpfun-getStaEvent` 記該鍵 | 上列 4 檔 + `procLang.mjs`(eng／cht 文字) | 已套(TL-002: 33 種無效值 × 4 層, 子行程逾時保護; TL-007; ATL-002／003 真後端 26 種無效值、不卡死、不回顯) | 同上; `npx mocha test/api-staEventTimeLength.test.mjs`(埠 8574) |
| single-flight 之鍵全用檢測後之值: `plan.timeLength`(`7`、`'7'`、`' 7 '` 同一 promise)、`timeNow` 只在被採用(`plan.timeNowPinned`)時入鍵(無效之 `timeNow` 與未給同鍵; `BigInt`／循環物件／`toJSON` 拋錯者不使 `staLogs` 同步拋錯) | `staLogsCore.mjs` `staLogs` | 已套(TL-004、004b) | 同上 |
| **`opt.timeNow` 限 `number` 且 `0 ≤ v ≤ 4102444800000`**(1970-01-01 ～ 2100-01-01 UTC), 其餘(`NaN`、`±Infinity`、超出範圍、Date 極值 `±8.64e15`、非 number)視為未給、改用現在(K3); 以範圍而非只檢 `isValid`(Date 極值本身有效, 其後 `subtract`／`add` 溢位仍無窮迴圈) | `staLogsCore.mjs` `genPlan` | 已套(TL-005: 13 種退回現在、2 種範圍內採用) | 同上 |
| 前端固定送 `getStaEvent(7, 'hr')`, 畫面與標準圖不變; `timeInterval` 非 `'day'` 一律視同 `'hr'`(不 reject, ADR-028 刻意差異, 不在本規則) | `src/components/LayoutContentStats.vue`(`getStaEvent(7, 'hr')` 之呼叫處) | 刻意不套(不屬 `timeLength`) | — |

〈修前紅〉(新測試對 HEAD 之 `server/` 鏡像根; 該根為 `git archive HEAD server src test/tools` 解開於 `./tmp/` 後, 補一個載入 shim〔修前無 `parseTimeLength`／`MAX_TIME_LENGTH_DAY` 匯出, shim 取修前之 `Number.isInteger` 判準〕並複製新測試檔): `unit-staLogs-timeLength`＋`api-staEventTimeLength` 47 passing／22 failing(數字字串被拒: TL-003 ×4〔`'7'`、`' 7 '`、`'1e1'`、`'+7'`〕、TL-004、ATL-001; `timeNow` 無效值: TL-005 ×12〔8 種使子行程卡死、4 種〔`8.64e15 - 5 天`、2100 年後、年 9999、負值〕被照單採用〕、TL-004b; TL-001〔為 shim 所代表之修前判準〕; 站點不變式 TL-006b／c ×2; 修前已拒之 33 種無效 `timeLength`〔TL-002〕與其餘均為綠, 是回歸守護)。重現腳本 `spec/evidence/twa1-20261123/repro301-run.mjs`, 修前輸出 `repro301-prefix.jsonl`。

## 列舉函數之層數: wsemi 1.9.80 起第 2 參數為 `opt`, 未給 `opt.levelLimit` 即窮舉, 呼叫處須明給層數(R-FS-LEVEL-01; 2026-11-26, m667c3〔任務 20261126180310〕, 排程第 667 項; 對應 wsemi 破壞性變更紀錄第 83 項; 與 w-web-perm、w-web-sso 同型)

| 規則 | 站點全集(2026-11-26 盤點; 本庫 2 處呼叫, 皆 `fsTreeFolder`, 原省略第 2 參數＝第 1 層) | 判準(已套／未套／刻意不套) | 盤點指令 |
|---|---|---|---|
| **統計日誌掃描只列 `fdLog` 下第 1 層**(子資料夾內之檔不掃; 資料夾項目於其後剔除): 呼叫寫 `fsTreeFolder(fdLog, { levelLimit: 1 })`; 日後要窮舉者省略 opt 並於註解寫明「窮舉」 | `server/staLogs/staLogsCore.mjs:123` `listFiles`(src) | 已套(第 1 層). 守護: `unit-staEvent-golden` GOLD-020(副本內建子資料夾 `sub`, 其內放一檔 `2026-08-28T01.log`〔事件 `in-sub`〕, staEvent hr 之輸出須與 expected 相同); 變異「省略 opt」「`levelLimit: 2`」皆紅(2026-11-26) | `git grep -nE "\b(fsTreeFolder|fsTreeFolderWithHash|fsGetFilesInFolder|fsGetFilesWithHashInFolder|fsGetFoldersInFolder)(Core)?\s*\(" -- . ':!dist' ':!docs'` |
| 同上(改造前原碼留存, golden 產生器用) | `test/staLogs-golden/legacy/staEvent.mjs:58`(test) | 已套(第 1 層); 無層數鑑別(夾具 `logs/` 無子資料夾), 只證鏡像根重產 `expected.json` 之 sha256 與版控內相同(2026-11-26) | 同上 |
| 不得以數字為第 2 參數(1.9.80 起拋 `invalid opt: must be an object`)、不得傳第 3 個引數(拋 `invalid arguments: must be fd and opt only`)、不得把未檢測之變數傳入 `{ levelLimit: v }`(`null`／無效值於新版為窮舉, 舊版為 1 層); 舊版 wsemi 遇物件之第 2 參數視為無效層數而取 1 層, 故遷移改寫不必與升版同時發生, 唯「只升版不改寫」會靜默窮舉 | 全庫(本庫無數字或變數形) | 已套 | 同上 |

## 伺服器日誌之遮罩(對照 ADR-064; 跨套件規格〈診斷輸出與遮罩〉D6; 2026-12-18, 派工任務 20261218082531 wa207; 範本 w-web-sso sl207、w-web-perm pl207)

### R-LOG-01 寫入 srLog 之內容

| 內容 | 寫法 |
|---|---|
| 使用者主鍵(含應用系統身分 `app:<tokens.id>`)、事件名、固定之語系鍵、入口名、固定集合內之表名與方法名、筆數、列號、欄位名 | 原文(請求端之字串於驗證通過前先 `logText` 單行限長) |
| 後端或資料庫之錯誤(`err.message`、原字串、整個 Error) | 只寫 `getDiagBriefErr` 摘要(`LOG_ERR_OPT`); 本套件固定之結果鍵經 `logResKey` 判形狀後照記 |
| 內容欄位(群組名、列之值、代發請求與回應本體、標頭值) | 不寫值; 只寫欄位名、筆數或 `getDiagShape` |
| 代發目標網址 | `maskDiagHttpUrl(u, { keepPath: true })`(轉址說明內); 目標拒絕不記位址 |
| 資料列主鍵(使用者主鍵除外) | 不寫 |
| 權杖 | `maskDiagToken` |

站點全集(2026-12-18, 掃描 36 處; 行號以掃描器取, 不寫死):

| 檔 | 事件(站點數) | 鍵 | 判定 |
|---|---|---|---|
| `WWebApi.mjs` | `inject-*-fail`(1)、`orm-diag` 轉寫(1) | 白名單 key 或型別與名稱形狀; label 與 SAFE_KEYS 之 safe | 已套(ADR-033、054～056), 本輪不改 |
| `WWebApi.mjs` | kpFunExt 成功與失敗(2)、路由錯誤(1) | `event`; `err` 經 `logResKey` | 已套(本輪: 原整包 Error) |
| `WWebApi.mjs` | `verifyClientUser`、`verifyAppUser`、`api/getUserByToken`、`api/getApisList`、`api/syncAndReplaceTabs`(5) | `from`(入口名固定)、`userId`、`keyTable`(限 `apis`) | 原文, 本輪不改 |
| `WWebApi.mjs` | `verifyConn`(3)、`getUserIdByToken`(1) | `apiType`(路由固定值)、`err` 經 `logResKey` | 已套 |
| `getOptDataChannel.mjs` | `authorizeExec`(1) | `err` 固定鍵; 表名與方法名經 `logKey` | 已套 |
| `ormErrKey.mjs` | 各 `*-orm` 事件與 `dataChannel`(1 個寫入點; 呼叫處 procApis 6、getOptDataChannel 1) | `err` 語系鍵、`orm` 摘要; `info` 只經 `logNames` | 已套(本輪: 原字串截 200) |
| `procApis.mjs` | `*-rowsInvalid`、`*-readBack-miss`、`*-external`(3) | 固定鍵; `external` 另帶欄位名或固定原因 | 只含固定值與欄位名, 本輪不改 |
| `procProxy.mjs` | `proxyRequest-headers`(1)、`-target`(3)、`-redirect`(1)、`-fetch`(1) | `header`(`logText`／`maskDiagToken`)、`reason`、`hop`、`msg`(`logText`, 網址已遮罩)、`errName`、`errCode` | 已套 |
| `syncApis.mjs` | 10 處 | `keyTable`(限 `apis`)、`group` 形狀、`index`、`field`、`reason`、`step`、`stage`、筆數; `orm` 摘要 | 已套(本輪: group 原為群組名; orm 原遮 `id[*]`) |
| `staLogs/staLogsCore.mjs` | `fun-staLogs`(1) | `key`、`name`(只輪替檔名, 其他 `(other)`); 讀檔錯誤原文不寫 | 已套 |

盤點指令: `git grep -n -E "srLog\.(fatal|error|warn|info|debug|trace)\(|srLog\[" -- server`(逐處對照上表; 命中 37 列＝36 個站點＋`server/srLog.mjs` 之用法註解 1 列; 新檔入版控前加 `--untracked`)。

### R-LOG-02 遮罩一律用 wsemi 共用函數, 本套件不自寫、不轉出

- `server/maskLog.mjs` 已刪除; 呼叫點直接自 `wsemi/src/<函數>.mjs` 匯入 `maskDiagToken`／`maskDiagHttpUrl`／`getDiagBriefErr`／`getDiagShape`。
- `server/srLog.mjs` 只留本套件語意之組合: `logText`、`logResKey`、`logKey`、`LOG_TEXT_OPT`、`LOG_ERR_OPT`。組合 ≥2 個 wsemi 函數或加固定選項者可留; 只改名之轉出不可。
- 盤點指令: `git grep -n -E "\b(maskTok|maskQuery|maskUrl|maskLog|maskOrm|maskCtrl)\b" -- server srv.mjs g_*.mjs toolg src`(程式碼行應為空)。

### R-LOG-03 守門: srLog 引數掃描

- `test/unit-srLogArgsGuard.test.mjs` 以 `test/tools/srLogArgsScan.mjs`(與 w-web-sso、w-web-perm 同一份, 改動須三套件同步)掃 `server/`: 引數不得含錯誤原文與個資識別字、`srLog` 不逸出、各站點鍵名詞彙與敏感事件鍵集合釘住、轉手寫入之接縫(`ormFail` 呼叫形式、`genSafeLog`)。
- 新增站點或鍵名: 先依 R-LOG-01 判定, 再更新守門之 `SITES`／`VOCAB`／`PINNED`／`SPREAD` 與上表。根目錄之 `srv.mjs`、`g_*.mjs` 不得有站點(SG-002; 掃描範圍只有 `server/`)。
- 已知限制(2026-12-18 外審 sol; 掃描器與姊妹套件逐字相同, 改動須三套件同步): 只認 `srLog` 之呼叫外形, 經 `f(srLog)`／`{ srLog }` 傳出後改名取用不掃; 不追資料流(`let x = err.message` 後以他名傳入); 處置函數以名稱辨識。這些形態靠 `unit-srLogWrite` 之落檔斷言守各分支。
- 落檔驗證: `test/unit-srLogWrite.test.mjs`(真 srLog 寫入暫存夾後讀檔)、`test/api-srlogDiag.test.mjs`(真後端)。

## 〔跨套件規格〕(主控 2026-10-16 依使用者交辦寫入)

- 資料通道只開 select 屬 w-web-perm、w-web-api、w-web-task 共用之裁決(主控 2026-10-14),規格與審查判準見 `dspec/w-web資料通道最小權限.md`;本帳本之 R-DC-1 為其落地.要在資料通道重開寫入者,不得自行調整,須經主控或使用者裁示.
- 呼叫者身分驗證(token 管控, 資料通道連線閘須含部署方之 `verifyClientUser`)屬 w-web-sso、perm、api、task 共用之裁決(使用者 2026-10-23),規格見 `dspec/w-web呼叫者身分驗證.md`;本帳本之 R-CONNGATE-01 為其落地. 不得為方便而重新讓連線閘只做認證.
