# 規則帳本(w-web-api)

本檔為套件設計與開發階段之規則帳本,為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.

## 分冊索引(2026-10-22 起; 全域 §14 過長整理, 原 59,282 位元組, 依類型拆分、節號與標題不變、只搬不刪)

本檔只留索引; 要查哪類規則讀哪個分冊, 不必整份讀入.

| 分冊 | 類型 | 內容 |
|---|---|---|
| `rulebook_test.md` | 測試 | 測試配置、e2e 落地映射、**e2e 分組多開與全套跑法(R-SHARD-01~07)**、**e2e 單開自動換埠(R-E2E-PORT-01)**、**dev server `/api` proxy 重用連線(R-E2E-PROXY-01)**〔2026-12-26 續拆:本檔現留 〈測試配置〉、〈e2e 落地映射〉、〈全套跑法〉、〈規則與站點〉、R-E2E-PORT-01、R-E2E-PROXY-01、R-E2E-DISTGUARD-01;其餘見下列各列〕 |
| `rulebook_test_sync.md` | 多人同時編輯與外部匯入之測試、外部列受保護之測試 | 〈多人同時編輯與外部匯入之測試〉、〈外部列受保護之測試〉 |
| `rulebook_test_backend.md` | 只限系統管理者、系統函數收緊、診斷輸出、統計之未來時間桶、入口檢測與瀏覽器 console、日誌遮罩之測試 | 〈後台與資料通道只限系統管理者、以 token 取 API 清單之測試〉、〈系統函數收緊之測試〉、〈w-serv-orm 診斷輸出轉入 srLog 之測試〉、〈統計輸出之未來時間桶之測試〉、〈timeLength／timeNow 入口檢測與瀏覽器 consol〉、〈伺服器日誌遮罩之測試〉 |
| `rulebook_backend.md` | 後端與外部同步 | 後端錯誤契約、w-serv-orm 設定／資料通道／外部同步／生命週期、打包後之可用性、權杖外洩防護、外部同步契約、**統計資訊之輸出上界(R-STA-FUTURE-01)**、**console 診斷不輸出資料值(伺服端 R-CONSOLE-01; 瀏覽器端 R-CONSOLE-NOVAL-01)**、**統計資訊之 `timeLength`／`timeNow` 入口檢測(R-STA-TIMELENGTH-01)**、**列舉函數之層數(wsemi 1.9.80 起省略即窮舉, 呼叫處明給 `levelLimit`; R-FS-LEVEL-01)**、**呼叫者身分驗證(資料通道連線閘 R-CONNGATE-01、執行身分 R-EXECID-01、Authorization 方案 R-AUTHSCHEME-01)**、**後台與資料通道只限系統管理者(R-ADMINONLY-01)**、**應用系統路由之系統管理者等級與後台登入檢查回應欄位白名單(R-APPLEVEL-01)**、**一般使用者以 token 取 API 清單之公開欄位白名單(R-PUBLICAPIS-01)**、**系統函數收緊(`sysFuncsPublic` 只公開 `[sys:getFuncList]`、輪詢須帶 token; R-SYSFUNCS-01)**、**代發請求之內建目標位址政策(R-PROXYTARGET-01)**、**w-serv-orm 診斷輸出轉入 srLog(`opt.funLog`; R-ORMDIAG-01)**、迭代使用端傳入之物件、〔跨套件規格〕〔2026-12-26 續拆:本檔現留 〈後端錯誤契約〉、〈w-serv-orm 設定、資料通道、外部同步與生命週期〉、〈打包後之可用性〉、〈迭代使用端傳入之物件與使用端字串鍵〉(R-OBJ-ITER-01、R-KEY-01)、〈統計資訊之輸出上界〉(R-STA-FUTURE-01)、〈統計資訊之 timeLength／opt.timeNow 入口檢測〉(R-STA-TIMELENGTH-01)、〈列舉函數之層數〉(R-FS-LEVEL-01)、〈跨套件規格〉;其餘見下列各列〕 |
| `rulebook_backend_auth.md` | 連線閘、執行身分、Bearer 方案、只限系統管理者、應用系統路由、系統函數、API 清單、代發目標之限制 | R-CONNGATE-01、R-EXECID-01、R-AUTHSCHEME-01、R-ADMINONLY-01、R-TERM-ADMIN-01、R-APPLEVEL-01、R-SYSFUNCS-01、R-PUBLICAPIS-01、R-PROXYTARGET-01 |
| `rulebook_backend_check.md` | 部署方檢查函數、匯入前之呼叫者驗證、授權對照表、失敗出口、選項讀取、代發請求之上限(2026-12-28 新建) | R-CHECK-01、R-SYNC-PREAUTH-01、R-ACCESS-01、R-OUTKEY-01、R-OPT-01、R-PROXYLIMIT-01 |
| `rulebook_backend_diag.md` | 權杖外洩防護、console 診斷、w-serv-orm 診斷輸出轉入 srLog、srLog 之遮罩 | 〈權杖外洩防護〉、R-CONSOLE-01、R-CONSOLE-NOVAL-01、R-ORMDIAG-01、R-LOG-01～R-LOG-03 |
| `rulebook_backend_import.md` | 外部同步契約、外部匯入、逐筆寫入失敗、外部列受保護 | 〈外部同步契約〉、R-IMPORT-01、R-ORMFAIL-01、R-EXT-LOCK-01 |
| `rulebook_ui.md` | 前端 UI | 上方標題列 RWD、計算高度之容器、按鈕雙擊防護 |
| `rulebook_gaps.md` | 已知缺口與待辦 | 已知缺口 / 待辦(現況摘要見 `../state/state.md`) |
| `rulebook_concurrency.md` | 多人同時編輯(原則 10) | 欄位三分類、寫入者全集、前端資料流、寫入契約草案、同步穩定識別、現存缺陷實證、第二波實作規劃(2026-10-22 inv01 盤點新建); **§9 實作結果與規則(2026-10-23 api-run01: R-CONC-01~06、V1~V14 驗收對照)**〔2026-12-26 續拆:本檔現留 〈多人同時編輯〉、§1 欄位三分類、§2 寫入者全集、§3 前端資料流與草稿被覆蓋之路徑、§4 寫入契約草案、§5 外部同步之穩定來源識別;其餘見下列各列〕 |
| `rulebook_concurrency_impl.md` | 現存缺陷實證、第二波實作規劃、決定與待裁示、實作結果與規則(R-CONC-01～R-CONC-06、V1～V14 驗收對照) | §6 現存缺陷實證、§7 第二波實作規劃、§8 決定與待裁示、§9 實作結果與規則 |

### 節 → 分冊對照(原 `rulebook.md` 各節)

| 節標題 | 分冊 |
|---|---|
| 測試配置(對應全域 §16.3–16.5) | `rulebook_test.md` |
| e2e 落地映射(對應全域技能[role-coder-for-test-e2e] §3 契約) | `rulebook_test.md` |
| 後端錯誤契約(對應 ADR-015 / ADR-029 / ADR-030) | `rulebook_backend.md` |
| w-serv-orm 設定、資料通道、外部同步與生命週期(對照 ADR-038; 2026-10-14, w-serv-orm 1.1.10 / w-serv-hapi 1.1.6 升版) | `rulebook_backend.md` |
| 打包後之可用性(對照 ADR-039; X1; 2026-10-14, 與 w-web-sso / w-web-perm 同一設計) | `rulebook_backend.md` |
| 權杖外洩防護(對照 ADR-033; w-web-sso ADR-068 之 W / M / K 契約) | `rulebook_backend_diag.md` |
| 外部同步契約(對照 ADR-031; 含 R-IMPORT-01 外部匯入〔ADR-043〕與 R-EXT-LOCK-01 外部列受保護〔ADR-044, 2026-10-23 api-run02〕) | `rulebook_backend_import.md` |
| 迭代使用端傳入之物件與使用端字串鍵(R-OBJ-ITER-01 / R-KEY-01; 2026-10-20, 主控第 90 項; 對應 wsemi 同名規則、w-web-perm 與 w-web-sso 同日修正) | `rulebook_backend.md` |
| 呼叫者身分驗證:資料通道連線閘(R-CONNGATE-01; 跨套件規格 w-web呼叫者身分驗證; 2026-10-23, api-run01, ADR-048)＋執行身分(R-EXECID-01)、Authorization 方案(R-AUTHSCHEME-01)、代發請求之內建目標位址政策(R-PROXYTARGET-01)(2026-10-23, api-run02, ADR-049／050) | `rulebook_backend_auth.md` |
| 後台與資料通道只限系統管理者(R-ADMINONLY-01)＋一般使用者以 token 取 API 清單(R-PUBLICAPIS-01)(2026-10-24, api-run01〔任務 20261024105624〕, ADR-051) | `rulebook_backend_auth.md` |
| 應用系統路由(`POST /syncAndReplaceTabs`)由套件自行要求系統管理者等級＋後台登入檢查成功只回欄位白名單(R-APPLEVEL-01; 存取表 §3.2 逐格 `api-accessMatrix`)(2026-10-24, api-run01〔任務 20261024182736, 排程第 133 項〕, ADR-052) | `rulebook_backend_auth.md` |
| 系統函數收緊:`sysFuncsPublic` 顯式只公開 `[sys:getFuncList]`、輪詢須帶有效 `__sysToken__`(R-SYSFUNCS-01; 跨套件〈使用者身分驗證原則〉二.7、二.8; `api-sysFuncs`)(2026-10-25, api-run01〔任務 20261025161335, 排程第 128 項〕, ADR-053) | `rulebook_backend_auth.md` |
| 指系統管理者角色之用詞一律為「系統管理者」(R-TERM-ADMIN-01; 使用者 2026-10-26 裁示, 源自使用端 issue #16、#17; 2026-10-26, api-run01〔任務 20261026145816〕) | `rulebook_backend_auth.md` |
| w-serv-orm 診斷輸出(`opt.funLog`, 1.1.20 起)轉入 srLog:只收 label 與安全摘要 safe、不收 detail(R-ORMDIAG-01; `unit-ormDiagLog`、`api-ormDiag`、`api-ormDiagCred`)(2026-10-28, api-run01〔任務 20261028054319, 排程第 154 項〕, ADR-054; **2026-10-29 mig-api 改用 wsemi `genDiagFunLog`〔排程第 161 項, 跨套件規格 `dspec/診斷輸出與遮罩.md`、wsemi R-DIAG-01〕, safe 改為物件, ADR-055; 2026-10-30 b-api 呼叫點加 `safeKeys: SAFE_KEYS`〔w-serv-orm 1.1.23 公開〕為第二道防線並盤點對 w-serv-orm 內部檔之 import, 第 198 項, ADR-056; 另有 `api-ormDiagSafeKeys`**) | `rulebook_backend_diag.md` |
| 統計資訊之輸出上界:桶以「現在所屬桶」為上界、不輸出未來時間桶; 過濾只在輸出層, 掃描與快取不動(R-STA-FUTURE-01; `unit-staLogs-futureBucket`、`unit-staEvent-golden` GOLD-001; 契約 `spec/流程_統計資訊.md`〈`getStaEvent` 輸出契約〉FB-1~FB-5)(2026-11-03, wa58〔任務 20261103123942〕, Gitea #58, ADR-058, 修正 ADR-028 保留之 legacy 行為) | `rulebook_backend.md`(規則與站點盤點)、`rulebook_test_backend.md`(測試與改動範圍對照) |
| console 診斷不輸出資料值:只印鍵名、型別、固定詞彙或錯誤類別(R-CONSOLE-01; 跨套件規格〈診斷輸出與遮罩〉D2、〈輸入參數之檢測機制〉V20; `unit-consoleSites`、`api-logLeak`、`unit-diagContract` DIAG-*〔2026-12-18 自 `unit-maskLog` 移入〕)(2026-10-31, api〔任務 20261031023204, 第 191、165 項〕, ADR-057, 取代 ADR-033／048 之「console 印使用者物件, 記錄不修」; **2026-11-24 twa2〔排程第 603 項〕: 形狀與錯誤類別摘要改 wsemi `getDiagShape`／`getDiagBriefErr`, 本地 `shapeOf`／`errBrief`／`typeOf`／`payloadShape` 已刪, ADR-063**) | `rulebook_backend_diag.md` |
| 瀏覽器 console 診斷不輸出資料值:前端可執行 console 站點只印固定字面值、`typeof`、wsemi `getDiagShape`／`getDiagBriefErr` 摘要(**2026-11-24 twa2〔排程第 603 項, ADR-063〕起取代原暫行本地模組 `src/describeShape.mjs`, 該檔已刪**; 錯誤摘要為物件, 直接作 console 引數)(R-CONSOLE-NOVAL-01; 跨套件規格〈診斷輸出與遮罩〉D1／D2、〈輸入參數之檢測機制〉V20; `unit-consoleNoValuesFront`、`e2e-consoleNoValues`、`unit-ormDiagLog` ORMDIAG-021〔結構檢查〕)(2026-11-23, twa1〔任務 20261123082127, 排程第 206 項〔api 側〕〕, ADR-061, 承 R-CONSOLE-01) | `rulebook_backend_diag.md`(規則與站點盤點)、`rulebook_test_backend.md`(測試與改動範圍對照) |
| 伺服器日誌(srLog)之遮罩:事件與鍵名寫原文且限單行限長、錯誤只寫摘要、內容欄位只寫形狀、代發目標網址與權杖用 wsemi 遮罩函數(R-LOG-01～03, 含 42 個站點盤點表; 跨套件規格〈診斷輸出與遮罩〉D6; `unit-srLogArgsGuard`、`unit-srLogWrite`、`api-srlogDiag`)(2026-12-18, wa207〔任務 20261218082531〕, ADR-064) | `rulebook_backend_diag.md`(規則與站點盤點)、`rulebook_test_backend.md`(測試與改動範圍對照) |
| 統計資訊之 `timeLength`／`opt.timeNow` 入口檢測:`timeLength` 收 0～3650 之整數與其數字字串(wsemi `iseint`, 轉換值為準), 無效固定鍵 `errTimeLengthInvalid`; `timeNow` 限 1970～2100(R-STA-TIMELENGTH-01; 跨套件規格〈輸入參數之檢測機制〉K3／K4／K7／K9、§5.1; `unit-staLogs-timeLength`、`api-staEventTimeLength`)(2026-11-23, twa1〔排程第 301 項〔api 側〕〕, ADR-062; 並含排程第 570 項〔api 側〕之註解更正: `checkRowIds` 對 NaN／±Infinity 之判定不改, 見 ADR-040 Update、`unit-syncRows` SR-570a／b／c) | `rulebook_backend.md`(規則)、`rulebook_test_backend.md`(測試與改動範圍對照) |
| 〔跨套件規格〕(主控 2026-10-16 依使用者交辦寫入) | `rulebook_backend.md` |
| e2e 分組多開(`shardE2e`)與全套跑法(R-SHARD-01~07; 埠只經 `resolveE2ePort`、`e2e-apitest` 列 `officialOnly`、`dist` 排除各實例自 build、`durations` 以實測回寫; 全套指令 `node tools/full-suite.mjs <repo>`)(2026-11-04, wa302〔任務 20261104071854, 排程第 302 項〕) | `rulebook_test.md` |
| e2e 單開自動換埠與只動本實例之下殺(R-E2E-PORT-01; 基準埠 11005／echo 11077 集中於 `test/tools/e2ePorts.mjs` 並 `reserveE2ePorts`; 被占用整組位移絕不殺占用者; echo 綁定前連線檢查; 畫面含埠〔e2e-apitest 位址列〕比對端覆蓋; 逐檔 runner 改 `killOwnListeners` 且查不到監聽者即中止; 測試 `unit-e2ePortReserve`、`unit-e2ePortOverlay`)(2026-11-05, wa309〔任務 20261105000800, 排程第 309 項〕, ADR-059) | `rulebook_test.md` |
| dev server `/api` proxy 以 keep-alive agent 重用連線(R-E2E-PROXY-01; 本套件 e2e 不經此 proxy, 效果只在 `npm run serve`; 單元測試 `unit-devProxyKeepAlive` PX-001～003; 真實 dev server 量測後端連線 600 → 1; 判讀 TIME_WAIT 本機埠 / 遠端埠兩欄都看)(2026-11-07, pa347〔任務 20261107181536, 排程第 347 項〕, ADR-060; 姊妹套件 w-web-sso ss324 同名規則) | `rulebook_test.md` |
| e2e／api 測試之建置不得改變入版控之 `dist/`(R-E2E-DISTGUARD-01; `test/tools/distGuard.mjs` 建置前備份、cleanup 還原並逐檔 sha256 回驗; 全套跑完 `git status --short dist` 為空; 測試 `unit-distGuard` DG-001～006)(2026-11-24, twa2〔任務 20261123103107, 排程第 603 項 w-web-api 部分〕, ADR-063; 回饋 2026-11-23 第 13 列) | `rulebook_test.md` |
| 上方標題列 RWD(對照 ADR-032; 機制同 w-web-sso ADR-067) | `rulebook_ui.md` |
| 計算高度之容器(2026-09-29) | `rulebook_ui.md` |
| 按鈕雙擊防護(對照 ADR-034; 機制同 w-web-sso ADR-074; 2026-09-29) | `rulebook_ui.md` |
| 已知缺口 / 待辦 | `rulebook_gaps.md` |
| 多人同時編輯(原則 10)與其 §1 欄位三分類、§2 寫入者全集、§3 前端資料流、§4 寫入契約草案、§5 同步穩定識別、§6 現存缺陷實證、§7 第二波實作規劃、§8 決定與待裁示(2026-10-22 新建, 非自原檔拆出) | `rulebook_concurrency.md`〔2026-12-26 續拆:本檔現留 〈多人同時編輯〉、§1 欄位三分類、§2 寫入者全集、§3 前端資料流與草稿被覆蓋之路徑、§4 寫入契約草案、§5 外部同步之穩定來源識別;其餘見下列各列〕 |
| §6 現存缺陷實證、§7 第二波實作規劃、§8 決定與待裁示、§9 實作結果與規則 | `rulebook_concurrency_impl.md` |
