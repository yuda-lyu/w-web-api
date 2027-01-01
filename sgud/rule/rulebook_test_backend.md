# 規則帳本:後端各規則之測試

本檔由 `rulebook_test.md` 於 2026-12-26 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

## 後台與資料通道只限系統管理者、以 token 取 API 清單之測試(2026-10-24, api-run01〔任務 20261024105624〕, ADR-051; 規則見 `rulebook_backend.md` R-ADMINONLY-01、R-PUBLICAPIS-01)

| 檔 | 層 | 守什麼 | 備註 |
|---|---|---|---|
| `test/api-adminOnly.test.mjs` | api | 後台登入檢查(一般使用者固定鍵 `errUserNotAdmin` 且回應無 token／使用者資料、鉤子先被呼叫一次、系統管理者照常、鉤子拒絕者仍 `errUserNoPermission`、認證→授權→角色之先後)、資料通道連線閘(14 個函數〔kpFunExt 6、表 select、未開放之表寫入 3、`[sys:*]` 3, saveApi 分新增與改既有列〕× 2 種一般使用者皆 `permission denied`＋ORM 零操作＋鉤子恰一次且 `from='main'`＋代發零命中＋回應無憑證＋庫內不變; 連續嘗試全部後庫內不變; 系統管理者對照組)、六條 w-conver-hapi 路由、執行身分(標頭系統管理者＋本體一般使用者 → 全函數不執行 `errUserIdMissing`、ORM 零操作; 標頭一般使用者＋本體系統管理者 → 連線閘即拒; 兩位系統管理者照常; 系統管理者但鉤子拒絕之本體)、srLog(`errUserNotAdmin` 7+1+1 筆, 白名單欄位, 無 token／email／憑證) | 隔離子行程埠 8566(主)／8567(srLog)／8568(echo); 一般使用者情境 `tokNonAdmin`、`tokMutateAdmin`(鉤子改寫拷貝為 'y')、`tokNonAdminDenied` 由 `apiServerChild` 提供; 憑證哨兵 `SECRET-*`; 75 案(含外審 sol 後補: 應用入口 `POST /syncAndReplaceTabs` 照舊 3 案〔`tokAppNonAdmin`、`tokAppMinimal`〕、本體 token 非字串 6 案、query token 重複與僅標頭 2 案、系統管理者修改既有列) |
| `test/api-publicApisList.test.mjs` | api | `GET /api/getApisList?token=`: 4 種 token(一般使用者 2、系統管理者 2)取得相同公開視圖(只含啟用中; 停用／缺欄／空字串／大寫 Y 皆排除; 每列鍵恰為字面值白名單依序; 全文無 `SECRET-`)、逐欄值與缺欄補空字串、唯讀(只 `apis.select`)、鉤子 `from='getApisList'`、saveApi 後即時反映且憑證不出現、空表回 `[]`、一般使用者經資料通道取同名函數被拒; 11 種無效 token 情境固定鍵且不含清單; 只接受 GET; srLog | 隔離子行程埠 8569(主)／8570(srLog 案專用, 免被先前案例之紀錄滿足); 白名單與禁止欄位在檔內為字面值, 不 import 實作常數; 29 案(含外審 sol 後補: 被拒時 ORM 零操作、僅標頭／標頭系統管理者＋query 被拒者／query 重複、ORM 讀取失敗之 HTTP 契約與 log、修改既有列) |
| `test/unit-publicApis.test.mjs` | unit | 白名單字面值(17 欄＋永不公開 13 欄, 與 schema 全欄位合計且不重疊)、`pickPublicRow`(滿欄位、逐一單欄哨兵、缺欄補空字串、不讀原型鏈)、`pickPublicRows`(`isActive` 嚴格, 15 種輸入)、`procApis.getPublicApisList`(呼叫形狀、投影、失敗 `getDataError` 且錯誤摘要入 srLog、非陣列) | 純 unit; P01~P10＋P06b(啟用值只讀自身屬性; 外審 sol R3), 11 案 |
| `test/unit-contract.test.mjs` C09／C10 | unit | `fieldsPublic` 皆為 schema 欄位、不含本系統擁有與伺服器專有欄位、＝主鍵＋外部擁有 16 欄; schema 全欄位＝公開∪本系統擁有∪伺服器專有且不重疊 | 欄位增減強迫重新分類 |
| `test/api-connGate.test.mjs`、`test/api-execIdentity.test.mjs` | api | 各翻轉 1 案: 原「`tokNonAdmin`(鉤子放行)通過／照常執行」改為被拒(連線閘 `permission denied`＋ORM 零操作＋鉤子恰一次; 本體 `errUserIdMissing`) | 其餘案例不變 |
| `test/e2e-init.test.mjs` E2E-006 | e2e | 非系統管理者(`{token-for-nonadmin}`)進站: 顯示該語系「無權進入 API 管理後台」、不轉址(等 3 秒後網址須與開啟時完全相同; 另開第二分頁以 `localhost` 觸發開發模式並以 Playwright 假時鐘快轉 65 秒, 網址仍不變——守住原登入錯誤分支之 60 秒轉址計時器不得留在非系統管理者分支)、不含連線中／拒絕登入／已登入／主畫面; ×2 語系 | 標準圖 `test/pics/init/init-{eng,cht}-E2E-006-not-admin.png`(主控 2026-10-24 授權新增), 既有 10 案 10 張標準圖 0 張改變; 新案使用真實權杖走完整登入流程 |
| `test/api-accessMatrix.test.mjs` | api | 存取矩陣(任務 20261024182736 api-run01; dspec〈w-web存取管控表〉§3.2): 19 入口(靜態檔 1、hapi 路由 3、資料通道 10 函數、通訊路由 5) × 6 呼叫者類(無、U、A、AU 綁一般、AU 綁系統管理者、AS)＝114 格逐格斷言(`EXPECT` 為字面值); 「無」類 5～7 種子變體(缺、空字串、重複 token、查無、逾期〔上游 reject〕、非 Bearer 方案、Bearer 後無憑證); 被拒格斷言 ORM 零操作／庫內不變／代發零命中／回應無敏感值／鉤子呼叫次數與 `from`; 放行格斷言成功結果; 後台登入檢查回應鍵恰為白名單(A-2); 資料通道兩 token 交叉 21 案(標頭 × 本體: 系統管理者等級 3×3 稽核欄＝本體使用者、標頭系統管理者 × 本體等級不足／空／查無／逾期 → `errUserIdMissing`、標頭等級不足 × 本體系統管理者 → 連線閘即拒)、部署方使用者物件含拋錯取值器之 fail-closed 2 案(額外欄位 → `errUserNoPermission`、必要欄位 → `errUserNotFound`, 回應與 log 無例外原文)、A-1 欄位檢查 7 案(與瀏覽端同鍵、鉤子零呼叫)、部署方鉤子照舊 5 案(拒絕者 `errUserNoPermission`、鉤子改寫拷貝無效、AS 稽核欄)、不變 2 案(`keyTable` 白名單／`srcKey`／`idNotAllowed`、同 `srcKey` 再匯入且後台改過之 `tokens` 與 id 保留)、srLog 1 案(獨立子行程)、全 log 無 token 與敏感值 1 案(等 log 落定後送最後一筆再掃); `MX01` 以系統管理者之 `[sys:getFuncList]` 對照函數全集; 放行格之鉤子呼叫須恰 2 次; `[sys:polling]` 以 `clientId` 呼叫並斷言回應為空佇列; 公開清單以停用列 `mx-3` 斷言排除; 被拒之匯入格斷言 ORM 零操作與庫內不變 | 隔離子行程埠 8571／8572(echo)／8573(srLog); 靜態檔以 `apiHarness` 新選項 `files`(啟動前於子行程 cwd 寫 `dist/`)提供; 呼叫者與敏感欄位哨兵 `SECRET-MX-*` 由 `apiServerChild` 之 `tokMx*` 提供; 155 案 |
| `test/unit-pickLoginUser.test.mjs` | unit | 後台登入檢查回應欄位白名單 `fieldsLoginUser`(字面值 `['id','name','email','isAdmin']`、凍結、不含 15 個 NEVER 欄位)與投影 `pickLoginUser`(逐一單欄哨兵、不讀原型鏈、缺欄不虛構、回傳新物件、非物件回空、`__proto__` 不污染) | 純 unit; L01~L08, 8 案; 被測模組可由 `API_SERVER_MODULE` 指向副本(變異測試用) |
| `test/api-adminOnly.test.mjs` 翻轉 2 案 | api | 原「應用入口照舊」: `tokAppNonAdmin`(isAdmin n, `verifyAppUser` 放行)匯入成功 → 改為 `errUserNotAdmin`; `tokAppMinimal`(只有 id)匯入成功 → 改為 `errUserEmailMissing`(欄位檢查); 第三案(`tokNonAdmin` + `verifyAppUser` 回 false → `errUserNoPermission`)不變 | 依 R-APPLEVEL-01 |
| `test/tools/apiServerChild.mjs`／`apiHarness.mjs` 擴充 | 工具 | `tokMx*` 呼叫者(U、A、AU×2、AS、改寫鉤子者、鉤子拒絕者、欄位不合者、逾期)、`verifyAppUser` 呼叫記錄(`getVerifyAppCalls`)、`files` 選項、環境變數 `API_SERVER_MODULE`(指向 `./tmp/` 之後端副本; 「修前紅」對 HEAD 副本重跑、變異測試對變異副本重跑, 不動 repo `server/`) | 既有使用者與鉤子行為不變 |

## 系統函數收緊之測試(2026-10-25, api-run01〔任務 20261025161335〕, ADR-053; 規則見 `rulebook_backend.md` R-SYSFUNCS-01)

| 檔 | 層 | 守什麼 | 備註 |
|---|---|---|---|
| `test/api-sysFuncs.test.mjs` | api | 系統函數 × 呼叫者 × 新舊協定矩陣(107 案=矩陣 84＋輪詢 4＋身分綁定 3＋本體 token 型別軸 7＋輪詢輸入形狀 5＋輪詢佇列 1＋設定盤點 1＋函數呼叫 2): 呼叫者 7 類(無 token、未知 token、U、A、AU 綁一般、AU 綁系統管理者、AS) × 協定 4 種(新: 本體帶同一 `__sysToken__`; 舊: 本體不帶鍵〔已發布之舊前端建置檔之輪詢形狀〕; 空字串; 他人〔未知 token〕) × 系統函數 3 個(`[sys:getFuncList]`、`[sys:getTableTags]`、`[sys:polling]`)＝84 格, `EXPECT` 為字面值(標頭不通過連線閘者一律 `permission denied`; 通過者新協定三者放行; 舊／空／他人: 輪詢 `[sys:polling] permission denied`、函數舊 `invalid token`／空與他人 `errUserIdMissing`); 被拒格另斷言 ORM 零操作、回應不含 token; 放行格斷言內容(清單含 `saveApi`／`getWebInfor` 且不含 `[sys:getTableTags]`; 輪詢回空佇列); 輪詢 4 案(舊協定被拒、被拒不建 `clientId` 綁定且他人重用被拒、帶 token 放行、本體不合格者被拒); 設定盤點 1 案(靜態讀 `server/WWebApi.mjs`〔或 `API_SERVER_MODULE`〕恰一處 `sysFuncsPublic` 且值恰 `['[sys:getFuncList]']`); 函數呼叫 2 案 | 隔離子行程埠 8574(`unit-wwebapi-lifecycle` 之設定值同為 8574 但不開埠, 不衝突); 呼叫者 `tokMx*` 由 `apiServerChild` 提供; 修前紅 6／變異 7 全被抓(見 R-SYSFUNCS-01); `apiServerChild` 增 `tokMxASame`(與 `tokMxA` 同 id 之另一把 token) |
| `test/api-accessMatrix.test.mjs`、`test/api-connGate.test.mjs`、`test/api-execIdentity.test.mjs` | api | 隨 w-serv-webdata 1.1.16 之輪詢行為更動 3 處(輪詢經 `verifyPolling` 驗證本體 token): accessMatrix 之輪詢 `clientId` 每次呼叫不同(`input` 可為函數)、connGate 之鉤子計數改「無 `clientId` 之輪詢只經連線閘一次」、execIdentity 之輪詢案改為本體 token 被拒者之輪詢被拒 | 非本套件存取規則變更; 後台與資料通道限系統管理者、連線閘、執行身分之斷言未削弱 |

**改動範圍 → 測試檔(系統函數收緊, 2026-10-25 api-run01)**: 改 `server/WWebApi.mjs` 之 `sysFuncsPublic`、升 `w-serv-hapi`／`w-serv-webdata`／`w-serv-broadcast`(連線與同步) → unit 全部 + api 全部(尤其 `api-sysFuncs`、`api-accessMatrix`、`api-connGate`、`api-execIdentity`、`api-adminOnly`、`api-tokenLeak`) + e2e 全部(前端元件隨升版換新、輪詢帶 token、`e2e-init` 之連線狀態畫面與各頁之進站路徑); 前端 `dist/` 須以 `npm run build`＋`node toolg/genEntry.mjs`＋`node toolg/gDistRollup.mjs` 重建(api／e2e 的 `startServersOnce` 會自行 `npm run build` 而改動 `dist/`, 收尾須重建並確認 `dist/index.tmp`、`dist/w-web-api.umd.js(.map)` 在)。

**改動範圍 → 測試檔(本批增補, 2026-10-24 api-run01〔任務 20261024182736〕)**: 改 `getAndVerifyAppUser`／`/syncAndReplaceTabs` 路由／`/api/getUserByToken` 回傳／`pickLoginUser.mjs` → unit 全部 + api 全部(尤其 `api-accessMatrix`、`api-adminOnly`、`api-http`、`api-tokenLeak`、`api-import`、`api-externalRows`) + e2e: `e2e-init`(登入檢查回應形狀改變, 前端 `userSelf` 只剩 4 欄)＋`e2e-display`、`e2e-edit`(經登入流程顯示使用者); 其餘 e2e 同一登入路徑, 由主控於最末輪跑全套.

**改動範圍 → 測試檔(本批增補)**: 改 `server/WWebApi.mjs` 之 `assertAdmin`／`authToken`／`getAndVerifyClientUser`／登入檢查／`/api/getApisList` 路由、`procApis.getPublicApisList`、`pickPublicApis.mjs`、`fieldsPublic` → unit 全部 + api 全部(尤其 `api-adminOnly`、`api-publicApisList`、`api-connGate`、`api-execIdentity`、`api-tokenLeak`、`api-http`) + `e2e-init`; 改 `src/App.vue` 之 `loginError`／`LayoutState.vue`／`mUI.mjs` 之 `kpFallback`／`procLang` 連線狀態鍵 → `e2e-init` 全部(含 E2E-001~005 之標準圖比對, 狀態畫面共用 `LayoutState.vue`) + 其餘 e2e 之進站路徑(`display`／`edit`／`apitest`／`stainfor`／`concurrent`／`external`, 依登入流程與 `srv.mjs` 之 `verifyClientUser` 改動擴大, 由主控於最末輪凍結碼跑全套).

既有測試因外部列受保護而更動(皆為測試鷹架或測試意圖保留、僅改所編輯欄位): ①`api-concurrency`／`api-import` 之 `clean()` 改 `S.wipe('apis')`(原逐列 `deleteApi` 會被外部列拒); ②見 api-run02 報告之逐檔清單.

## w-serv-orm 診斷輸出轉入 srLog 之測試(2026-10-28, api-run01〔任務 20261028054319, 排程第 154 項〕, ADR-054; 規則見 `rulebook_backend.md` R-ORMDIAG-01)

**現行(2026-10-29 mig-api〔任務 20261029002013〕, ADR-055; 2026-10-30 b-api〔任務 20261030184428, 第 198 項〕加 `safeKeys` 第二道防線, ADR-056)**: 遮罩與序列化改由 wsemi 負責, 測試只測接線; 形態類案(label 控制字元、safe 序列化與長度、write 拋錯與 rejected promise、close 閂)改由 wsemi 共用語料 `wsemi/src/_diagCases.mjs` 之 A 組驅動, 舊之形態測試(原 ORMDIAG-004～009)已刪。b-api 起白名單過濾(`safeKeys: SAFE_KEYS`)為本套件呼叫點之行為: 語料子集改以「`SAFE_KEYS` ＋ 語料鍵名」為白名單執行呼叫點原文, 真 `SAFE_KEYS` 之過濾由 006／007 與 `api-ormDiagSafeKeys` 驗證。

| 檔 | 層 | 守什麼(現行) | 備註 |
|---|---|---|---|
| `test/unit-ormDiagLog.test.mjs` | unit | 23 案: 001 呼叫點表達式原文為 `genDiagFunLog((o) => srLog.warn(o), { safeKeys: SAFE_KEYS })` 且自 `w-serv-orm/src/safeKeys.mjs` 匯入; 002 寫入形狀(`warn` 恰一次、`safe` 物件); 003 無 safe 者無 `safe` 欄; 004 `noDetail` 與 detail 不讀; 005 `close()` 閂; **006 `safe` 含白名單外之鍵〔password、token、email、巢狀物件、自有 `__proto__` 鍵〕→ 只剩 `SAFE_KEYS` 內之鍵與 `errType`、`errCode`, 原值不入日誌行; 007 `SAFE_KEYS` 每鍵皆保留〔實際產出之鍵不丟失〕、`errType`／`errCode` 恆保留**; 010～017 語料 A01～A06、A09、A10 經呼叫點原文重跑; 019 語料轉接器案之子集鎖定(排除 A07、A08、A11、A12、A13); 020 `ormDiagLog.mjs` 已刪且無殘留字樣; 021 本套件不呼叫 `getDiag`／`maskDiag*`／`getDiagSecrets`／`getDiagBriefErr`; 022 `WServOrm` 站點全集; 023 `srLog.clear()` 前 `ormLog.close()` 與建立順序; 024 依賴下限(wsemi ≥1.9.33、w-serv-orm ≥1.1.23); **025 對 `w-serv-orm/src/` 之 import 限 6 個已判定模組〔不得 import 內部檔〕; 026 `SAFE_KEYS` 單一來源〔只自 `safeKeys.mjs` 匯入一次、無本地宣告、`safeKeys` 選項值為該識別字、其餘檔案無第二份〕** | 變異用 `API_SERVER_MODULE`(指向 `WWebApi.mjs` 副本; 站點盤點與接線盤點皆讀副本內之 `WWebApi.mjs`) |
| `test/api-ormDiag.test.mjs` | api | 4 案(埠 8574): `safe` 為物件且鍵 ⊆ 公開 `SAFE_KEYS` ∪ `errType`、`errCode`(`assertSafeShape`, 取 `w-serv-orm/src/safeKeys.mjs`, 不手寫第二份); 其餘同下表歷史紀錄 | 舊斷言 `safe` 為 JSON 字串者已改為物件; 真實失敗情境〔`ok:0` 逐筆、reject、`deleteApi`〕證明 w-serv-orm 實際產出之 `n`、`ks`、`errType` 經轉接不丟失 |
| `test/api-ormDiagSafeKeys.test.mjs` | api | 3 案(埠 8574; 子行程 `test/_tmp/api-ormDiagSafeKeys/`; 探針副本 `test/_tmp/api-ormDiagSafeKeysProbe/` 由測試自建自刪): SK-001 探針副本之 `let ormLog = …` 行與被測原文逐字相同; **SK-002 funLog 收到含 `password`、`token`、巢狀物件、自有 `__proto__` 鍵之 safe → srLog 之 `orm-diag` 只有 `n`、`ks`、`errType`、`errCode`, 原值不在任何日誌行、不在 console**; SK-003 啟動期無額外 `orm-diag` | 探針: 把被測 `WWebApi.mjs`〔或 `API_SERVER_MODULE` 所在夾〕複製, 僅改兩處——唯一一行 `import WServOrm …` 換成包裝〔呼叫真 `WServOrm` 後以 WWebApi 交給它的 `opt.funLog` 另送兩筆探針〕、相對路徑 import 改絕對 file URL; 因 w-serv-orm 自身已於產生端過濾, 真實失敗無法產出白名單外之鍵, 第二道防線只能以注入觀察。`test/tools/apiHarness.mjs` 之 `startApiServer` 增 `env` 選項(只給子行程, 不改測試行程之 `process.env`) |
| `test/api-ormDiagCred.test.mjs` | api | 8 案(埠 8574; 子行程 `test/_tmp/api-ormDiagCred/`): 001 WOrm 建構時拋出含連線字串與密碼之 Error → 拋出之錯誤與 console 不含憑證; 002 `stop()` 之 close reject 含憑證 → `'error'` 事件與 console 不含憑證; 003～008 `WOrm`、`url`、`db`、`getUserByToken`、`verifyClientUser`、`verifyAppUser` 誤傳含帳密之值 → console 只印型別 | 001、002 釘住 w-serv-orm 1.1.22 之遮罩契約(同源 `url`; 本套件不再包第二層); 003～008 為本套件自身之改動 |

**舊制(api-run01)之測試紀錄**(已被上列取代, 留作歷史):

| 檔 | 層 | 守什麼 | 備註 |
|---|---|---|---|
| `test/unit-ormDiagLog.test.mjs` | unit | 11 案: ORMDIAG-001~009 `server/ormDiagLog.mjs` 純函數(`label`＋`safe` 寫入形狀且只呼叫 `warn`、無 `safe` 時為空字串、第三引數 `detail`〔含 email、權杖、錯誤原文與可列舉取值器〕不讀取不寫入、`label` 控制字元換 `?`／截 200 字／非字串只給型別、`safe` 序列化／截 500 字／循環與 BigInt 為 `(unserializable)`／函數為 `(function)`、`srLog.warn` 拋錯或缺 `warn` 或 `srLog` 為 `undefined`／`null` 時不上拋、`warn` 回傳 rejected promise 不產生 unhandledRejection、`close()` 之後不寫入、實例互不干擾); ORMDIAG-010 建立 `WServOrm` 之站點全集(恰 `server/WWebApi.mjs` 與 `g_mOrm.mjs`, 新增即轉紅); ORMDIAG-011 `WWebApi.mjs` 內 3 處 `srLog.clear()` 各自緊鄰之前有 `ormLog.close()`、`createOrmDiagLog(srLog)` 先於 `WServOrm` | 變異用 `API_SERVER_MODULE`(指向 `WWebApi.mjs` 副本, 取同夾 `ormDiagLog.mjs`); 站點盤點讀 repo 原始檔, 接線盤點讀副本同夾之 `WWebApi.mjs` |
| `test/api-ormDiag.test.mjs` | api | 4 案, 真後端隔離子行程(埠 8574, 與 `api-sysFuncs` 同埠循序執行; `pipeOut` 收子行程 stdout／stderr): 001 `saveApi` 修改該筆 `ok:0` → srLog 恰 1 筆 `orm-diag`(`apis.save fail`、`{"n":1,"ks":[0]}`、level 40), 該行不含 email 型主鍵、資料欄位值、`INJECTED-ITEM-FAIL`, console 無 `apis.save fail` 且無主鍵, 回應 `saveWriteFail`、庫內列不變; 002 ORM reject → `apis.save catch`／`{"errType":"Error"}`, 不含 `INJECTED-FAIL`; 003 `deleteApi` 該筆 `ok:0` → `apis.del fail`; 004 成功寫入不產生 `orm-diag`(防噪音, 並驗寫入確實生效) | 既有 R-ERR-1 之 `orm` 欄會含失敗筆主鍵(既有設計), 斷言限定 `event` 為 `orm-diag` 之行; `test/tools/apiHarness.mjs` 增 `pipeOut` 與 `getOut()` |

**改動範圍 → 測試檔(w-serv-orm 診斷輸出轉送, 2026-10-28 api-run01; 2026-10-29 mig-api 更新; 2026-10-30 b-api 更新)**: 改 `server/WWebApi.mjs` 之 `genDiagFunLog` 呼叫、`WServOrm` 呼叫或 `srLog` 釋放順序、無效建構參數之 console 輸出、升 `wsemi`／`w-serv-orm`／`w-package-tools-e2e`(`test/tools/e2eLib.mjs` 之轉出隨升版核對) → `unit-ormDiagLog`、`api-ormDiag`、`api-ormDiagSafeKeys`、`api-ormDiagCred`、`api-itemFail`、`api-lifecycle`、`unit-wwebapi-lifecycle`、`unit-wwebapi-opt`(建構與釋放)+ api 全部(後端行為不變之回歸); 不涉前端, e2e 不受影響(mig-api 提示詞要求全套含 e2e 於 `quiet-run --lock` 內一次跑完, 確認標準圖 0 張改變)。

**改動範圍 → 測試檔對照(本批; 非瀏覽器全跑, 瀏覽器依下表)**: 改 `server/procApis.mjs`／`syncApis.mjs`／契約／schema → unit 全部 + api 全部(含 api-concurrency、api-import); 改 `server/WWebApi.mjs` → 另含 `api-tokenLeak`、`unit-wwebapi-*`; 改 `LayoutContent.vue`(genTree/選取/搜尋/樹狀標記) → e2e-display、e2e-edit、e2e-apitest + e2e-concurrent + e2e-external; 改 `LayoutContentEdit.vue`／`ExtMark.vue` → e2e-edit + e2e-concurrent + e2e-external; 改 `src/store/applyRows.mjs`／`mutations.mjs`／`types.mjs`（存檔／刪除成功後立即更新 store）→ unit-applyRows + e2e-edit、e2e-concurrent、e2e-external、e2e-display、e2e-apitest; 改 `procApis.mjs` 之 `attachRow`（存檔回傳 row）→ unit-procApis + api-concurrency + e2e-concurrent; 改 `externalRows.mjs`／`procApis.mjs` 之外部列守門／`WWebApi.mjs` 之 `lockExternalRows` → unit-externalRows、unit-procApis-external、api-externalRows + e2e-external; 改共用基礎(test/tools、樣式、procLang 版面、伺服端核心) → 全部 e2e. 全套僅最末輪由主控於凍結碼跑一次.

**既有 e2e-edit.test.mjs 之 helper(fieldRow/fieldInput/waitSaveModal/clickModalOk/T)與 `test/tools/e2eEditHelpers.mjs` 同一實作而兩份**(本批未動既有 e2e 檔以免擴大範圍); 日後 e2e-edit 可改 import 後收斂.

## 統計輸出之未來時間桶之測試(2026-11-03, wa58〔任務 20261103123942〕, ADR-058; 規則見 `rulebook_backend.md` R-STA-FUTURE-01; 契約見 `spec/流程_統計資訊.md`〈`getStaEvent` 輸出契約〉FB-1~FB-5)

| 檔 | 層 | 守什麼(對應規格) | 備註 |
|---|---|---|---|
| `test/unit-staLogs-futureBucket.test.mjs` | unit | FB-1: 300 天後之紀錄不產生桶(hr／day 輸出與無該紀錄時相同, issue §2.1)、未來紀錄在現在所屬時段之檔內／非 ISO 檔名之檔內亦不輸出、同一筆「現在 +1 小時」之紀錄 hr 不輸出而 day 計入現在所屬日桶、+13 小時 hr／day 皆不輸出、荒謬大之時間(年份 10000／Date 上限／超出上限)不輸出、worker 版(WWebApi 實際路徑)、`buildOutput` 直測(含空 `kpTime` 不設上界); FB-2: 現在所屬桶內略晚於現在者照計(hr／day, issue §2.2)、桶邊界 12:59:59.999 計入與 13:00:00.000 不輸出; FB-3: 快取開啟時 `timeNow` 後移至紀錄之後該桶出現且確由快取沿用、移回後又不輸出(issue §2.3)、同一 `timeNow` 快取與無快取相同; FB-4: 只有未來紀錄時最末列為現在所屬桶之 `{ count: 0 }`、桶數 hr 169／day 8; FB-5: 與依時間值判定之獨立 oracle 全等(3 seed × hr／day × timeLength 0／1／7, 含無未來紀錄之合法輸入) | 不起 server、不用埠; 臨時 log 落 `test/_tmp/_logs-unit-staLogs-futureBucket/`(`after` 清); 環境變數 `STALOGS_CORE_MODULE`(被測 `staLogsCore.mjs` 副本, 同夾須有 `staLogsCore.callWorker.mjs`、`filterVpfsByWindow.mjs`)供修前紅(HEAD 副本)與變異(副本放 `./tmp/`); 須在測試鎖下執行 |
| `test/unit-staEvent-golden.test.mjs` GOLD-001 | unit | `future-1d` 於 hr／day 皆計 0、`hr`／`day` 末列為現在所屬桶(`2026-08-31T12`／`2026-08-31`); `expected.json` 由 `gen-expected.mjs`(`dropFuture`)自 legacy 輸出剔除 2 列未來桶 | fixture `test/staLogs-golden/logs`(173 檔)不動 |

**改動範圍 → 測試檔(統計輸出)**: 改 `server/staLogs/*` → `unit-staLogs-futureBucket`、`unit-staEvent-golden`、`unit-staEvent`、`unit-resolveShellWorker`、`unit-iterSites`(SITE-API-004 掃 staLogsCore)、`unit-staFreq` + e2e: `e2e-stainfor`(統計頁)、`e2e-init`(進站預設頁即統計頁); 改 `LayoutContentStats.vue` → 另含 `e2e-stainfor`、`e2e-init` 之標準圖比對。標準圖授權範圍僅 `test/pics/stainfor/`。

## `timeLength`／`timeNow` 入口檢測與瀏覽器 console 不印資料值之測試(2026-11-23, twa1〔任務 20261123082127; 排程第 301、570、206 項〔api 側〕〕, ADR-062／ADR-061／ADR-040 Update; 規則見 `rulebook_backend.md` R-STA-TIMELENGTH-01、R-CONSOLE-NOVAL-01)

| 檔 | 層 | 守什麼(對應規格) | 備註 |
|---|---|---|---|
| `test/unit-staLogs-timeLength.test.mjs` | unit | TL-001 `parseTimeLength` 有效 13 種／無效 36 種判準全表; TL-002 無效 33 候選 × 4 層(`genPlan` 同步 throw、`staLogs`／worker 版／`staEvent` reject 固定鍵); TL-003 有效 11 候選 × 4 層桶數(含數字字串); TL-004／004b single-flight 同鍵與無效 `timeNow`(BigInt、循環物件、`toJSON` 拋錯)不使同步拋錯; TL-004c 非 `errTimeLengthInvalid` 之錯誤(已撤銷 Proxy 之 `opt`)原樣 reject、不被改寫為固定鍵; TL-005 `timeNow` 13 種退回現在、2 種範圍內採用; TL-006a～c 站點全集與不變式(檢測先於 subtract、遠端入口只經 `staEvent`、無第二份 `Number.isInteger` 檢測); TL-007 語系鍵 | 子行程(`test/tools/timeLengthChild.mjs`)＋`spawnSync` 逾時保護(修前之無窮迴圈同行程內 mocha 逾時計時器亦無法觸發; 環境變數 `TL_CHILD_TIMEOUT_MS` 縮短變異測試之等待); 檔首 `import './staLogs-golden/setTz.mjs'` 釘 Asia/Taipei(桶數 = 天數 × 24 + 1 於有夏令時間之時區會因窗跨 DST 差 1, 2026-11-23 獨立複審實測 Europe/Berlin、America/New_York 之 30 天窗為 722) |
| `test/api-staEventTimeLength.test.mjs` | api | 真後端經資料通道: ATL-001 有效值(含 `'7'`、`' 7 '`、`'1e1'`)照常; ATL-002 26 種無效值 reject `errTimeLengthInvalid`、數秒內回應、不回顯值、其後後端仍存活; ATL-003 srLog 記固定鍵、不含送入之值 | 埠 8574(與 api-logLeak／api-sysFuncs／api-ormDiag* 同埠循序; 8551–8574 範圍已滿) |
| `test/unit-staEvent-golden.test.mjs` GOLD-040 | unit | 數字字串 `'7'` 自「須被擋下」移至「以轉換值為準」 | 規格 K4／K7, 與姊妹套件一致 |
| `test/unit-syncRows.test.mjs` SR-570a／b／c | unit | 570: a) `checkRowIds` 對 NaN／±Infinity 之判定不改; b) 真 `procOrm`(公開入口 `WServOrm` ＋記憶體替身)對 NaN、±Infinity、布林、物件主鍵整批 reject `invalid id: data[k]`、零寫入、未給者補主鍵; c) JSON 往返為 `null` | 守護「註解所述之上游行為」, 上游改回補值時 b 轉紅 |
| `test/unit-consoleNoValuesFront.test.mjs` | unit | CNVF-001 站點不變式(AST); 002 站點全集 21 站與各檔數、`public/`／設定檔無 console; 002b 非常規 console 引用全專案為 0; 002c 掃描器自測; 003 單一實作(2026-11-24 起: `src/describeShape.mjs` 不存在、舊名為 0、使用 wsemi 函數之檔皆自 `wsemi/src` 匯入、呼叫數 5／15、閉包不含 Node 內建模組); 004 摘要行為(wsemi 輸出契約: 識別值不出現、控制字元與格式字元、有界、永不拋錯; 錯誤為 `{ errType, errCode? }` 物件); 004c `getDiagBriefErr` 之代碼白名單(共用語料 C01～C03); 005 錯誤摘要物件不得被字串化(樣板內插、串接、`String()`) | 掃描器 `test/tools/srcScan.mjs`(`.vue` 取 `<script>`, 去註解, AST)＋`consoleSites.mjs`(HELPERS: `maskDiagToken`、`getDiagShape`、`getDiagBriefErr`; 舊名 `describeShape`／`describeErr`／`shapeOf`／`typeOf`／`payloadShape`／`errBrief` 不再核可) |
| `test/e2e-consoleNoValues.test.mjs` | e2e | E2E-CN-001: 真瀏覽器登入(`?token=sys`)並瀏覽 API 與統計資訊工作區, console 為鍵名摘要 `login success (keys: id,name,email,isAdmin)`, 不含 email／id／名稱／`token=`; E2E-CN-002(失敗路徑): `page.route` 中止 `getWebInfor` 之請求(其餘請求照常; w-conver-hapi 用戶端重試 3 次後拒絕), catch 之 console 只印錯誤摘要物件 `{ errType: 'TypeError' }` 等(2026-11-24 起; 以 `jsonValue()` 判定, 不比對 `msg.text()` 之預覽字串), 不含 `Failed to fetch`／網址 | 純語意、無標準圖; `e2eShard.json` 之 `durations` 加 1.87 分(全套 5 組並行負載下實測, 2026-11-23 第 3 組〔位移 300〕與 `e2e-external` 同組 5.08 分) |
| `test/unit-ormDiagLog.test.mjs` ORMDIAG-021 | unit | 診斷物件用途只用 `genDiagFunLog`(`getDiag(`、`getDiagSecrets` 新增即轉紅); `maskDiag*` 只在盤點之三檔且自 `wsemi/src` 匯入(2026-12-18 ADR-064); `getDiagShape`／`getDiagBriefErr` 須自 `wsemi/src` 匯入、無同名本地定義(2026-11-24 起取代原 `ALLOWED_BRIEF` 兩行之枚舉) | 站點之呼叫數由 `unit-consoleSites` SITE-007／`unit-consoleNoValuesFront` CNVF-003 釘住 |

**改動範圍 → 測試檔(timeLength／console)**: 改 `server/staLogs/staLogsCore.mjs`（`genPlan`／`parseTimeLength`／`staLogs`）、`staLogsCore.callWorker.mjs`、`staEvent.mjs`、`WWebApi.mjs` 之 `getStaEvent`、`procLang.mjs` 之 `errTimeLengthInvalid` → `unit-staLogs-timeLength`、`api-staEventTimeLength`、`unit-staEvent-golden`、`unit-staLogs-futureBucket`、`unit-iterSites` + e2e `e2e-stainfor`; 改 `server/checkSyncRows.mjs` → `unit-syncRows`＋`api-http`、`api-import`; 改 `src/**` 任一 console 站點、`test/tools/srcScan.mjs`／`consoleSites.mjs` → `unit-consoleNoValuesFront`、`unit-consoleSites`、`unit-ormDiagLog`、`unit-diagContract`、`unit-applyRows` + e2e `e2e-consoleNoValues`; 改 `server/WWebApi.mjs`／`srv.mjs` 之 console 站點 → `unit-consoleSites`、`unit-diagContract`、`unit-ormDiagLog`、`api-logLeak`(+ `unit-provideTabs` 若動 `provideTabs` 之 `pickErr*`); 改 `test/tools/distGuard.mjs`／`e2e-setup.mjs` 之建置段／`run-e2e-isolated.mjs` → `unit-distGuard` + 任一 e2e 或 api 檔實跑一次並核對 `git status --short dist` 為空(DG-006 守接線, 實跑守整合); 改前端元件（含 `src/App.vue`、`main.js`）使 dist 重建者, 另依「建置設定／共用元件」擴大為全部 e2e 比對標準圖(本輪全跑 0 張改變)。標準圖授權範圍: 無(本輪不產圖)。

## 伺服器日誌遮罩之測試(2026-12-18 wa207, ADR-064; R-LOG-01～03)

| 測試檔 | 層 | 內容 | 備註 |
|---|---|---|---|
| `test/unit-srLogArgsGuard.test.mjs` | unit | SG-001 掃描器自測; SG-002 全部站點引數無原值(具名例外)且各檔站點數; SG-003 植入違規; SG-004 srLog 不逸出; SG-005 鍵名詞彙與鍵集合; SG-006 轉手寫入之接縫 | 掃描器 `test/tools/srLogArgsScan.mjs`(與 w-web-sso、w-web-perm 同一份) |
| `test/unit-srLogWrite.test.mjs` | unit | SW-001～013: 真 srLog 寫入 `test/_tmp/unit-srLogWrite/` 後讀檔; 每案掃描秘密值、雙向字元、每行一筆 JSON、無偽造行 | 結果鍵、表名與方法名、單行限長、ORM 錯誤、外部匯入、內容欄位、代發請求(本體、URL 帳密、權杖陣列、逾時、標頭名)、新舊混合日誌統計與略過警告 |
| `test/api-srlogDiag.test.mjs` | api | SL-000～003: 真後端＋真 srLog, 使用者主鍵與事件名、ORM 失敗摘要、整份 log 無秘密值 | 埠 8574(同埠循序) |
| `test/unit-diagContract.test.mjs` | unit | DIAG-001～007: wsemi `getDiagShape`／`getDiagBriefErr` 輸出契約(原 `unit-maskLog` 之 DIAG 案移此; MASK 案隨本地實作刪除) | |

**改動範圍 → 測試檔**: 改 `server/` 任一 srLog 站點、`server/srLog.mjs`、`server/ormErrKey.mjs`、`server/syncApis.mjs`、`server/procProxy.mjs` → 上列四檔 + `unit-consoleSites`、`unit-ormDiagLog`、`api-logLeak`、`api-tokenLeak`。

## 檢查函數、存取宣告、失敗出口、選項讀取之測試(2026-12-28 wa1532, ADR-065; 規則見 `rulebook_backend_check.md`)

| 測試檔 | 層 | 內容 | 備註 |
|---|---|---|---|
| `test/api-accessRoute.test.mjs` | api | AR-001 執行中伺服器之路由與可呼叫函數恰為授權對照表所列; AR-002 `boot-genEntry`; AR-003 `verifyClientUser`、`verifyAppUser`、`isAllowTarget` 只有恰為 `true` 通過(非布林逐種); AR-004 四個檢查函數不落定者逾時拒絕、恢復後照常; AR-005 同步端點於收取本體之前驗呼叫者(未送完即回覆、零寫入、失敗恰記一筆、處理函數內第二次驗證仍在、他路由不受影響); AR-006 非預期錯誤之固定鍵 | 埠 8574(同埠循序)。**日誌為非同步落檔**: 段落界線以 `c.mark()` 寫入唯一標記紀錄並等其落檔取得, 不以當下之行數為界; 很大之本體容許連線中斷(已知限制) |
| `test/unit-accessTable.test.mjs` | unit | ACC-001～004: 由原始碼解析之路由、函數、表操作、公開系統函數與對照表相符; 多、少、內容改變各得差異; 讀不出之寫法拋錯; 對照表各項皆在 `api-accessMatrix` 之內 | 對照表與解析器 `test/tools/accessTable.mjs` |
| `test/unit-outKey.test.mjs` | unit | OUTKEY-001～006: `server/outKey.mjs` 之單一失敗出口; 伺服端以字面值 reject 之鍵皆在語系檔; `kpLangExt`、`webName`、`webDescription` 無效視同未給 | |
| `test/unit-wrapInjected.test.mjs` | unit | 加 WRAP-009～014: `onlyTrue`、`timeoutMs`、逾時後之結果捨棄、上游自身之 `TIMEOUT` 錯誤不混為本層逾時、不留計時器 | |
| `test/unit-procProxy.test.mjs`、`test/unit-procProxyTarget.test.mjs` | unit | 加 PROXY-027～033(method、標頭與 query 之值、`timeout` 上限、回應上限、解碼)與 `isAllowTarget` 之非布林、不落定 2 案 | |
| `test/unit-provideTabs.test.mjs` | unit | 加 PROVIDE-009、010: `opt.timeoutMs` | |
| `test/unit-wwebapi-opt.test.mjs` | unit | 加 R-OPT-01 三案: `isAllowTarget`、`proxyMaxBytes` 給了而無效即拋; `checkTimeoutMs`、`logInterval` 取預設並於 `opt.debug` 警告一次 | |
| `test/unit-staEvent-golden.test.mjs` | unit | 加 WORKER-003(工作執行緒不回覆者逾時)、WORKER-004(掃描錯誤之文字)、WORKER-005(未給時限為 10 分鐘, 得到結果即清除計時器); SRLOG-001 加 `logNumKeep` 空字串視為未給與上下限 | 不回覆之工作者 `test/staLogs-golden/silentWorker.mjs` |
| `test/e2e-display.test.mjs` | e2e | 加 E2E-026～028: 抽屜於縮窄拉寬、窄視窗手動展開、拖到最寬後再展開之並排 | 只作語意斷言(`waitDrawerMode` 以幾何與命中判定), 不設標準圖 |

**改動範圍 → 測試檔**: 改 `server/wrapInjected.mjs`、`server/outKey.mjs`、`WWebApi.mjs` 之路由／函數／檢查函數／選項讀取 → 上列 unit 與 api 各檔 + `api-accessMatrix`、`api-connGate`、`api-adminOnly`、`api-import`; **新增或改名路由、kpFunExt 函數、表操作**者, 同改 `test/tools/accessTable.mjs` 與 `api-accessMatrix`(未改即紅); 改 `LayoutContent.vue` 之 `WDrawer` → `e2e-display`。

## 身分種類先於欄位檢查、沒有值之標籤不顯示之測試(2027-01-01, ap2149, ADR-067、ADR-068)

| 測試檔 | 層 | 內容 |
|---|---|---|
| `test/api-accessMatrix.test.mjs`「身分種類先於欄位檢查」 | api | `id` 以 `app:` 開頭者 × `email`、`name` 之 5 種值(`null`、未給、空字串、佔位文字、一般字串) × 各入口, 結果全部相同; `isAdmin` 仍限 `'y'`、`'n'`; 不以 `app:` 開頭者四欄檢查與改前逐格相同; 登入檢查之回應與日誌(埠 8574; 反查物件由 `apiHarness` 之 `objToken` 帶入子行程) |
| `test/unit-emptyFields.test.mjs` | unit | EF-001～005: 以真實元件之樣板求值(`vueLoad` 之 `getRender`、`getVNodes`、`getVText`), 六個標籤逐一給 5 種沒有值者, 該標籤不出現而其餘不變; 登入者姓名、信箱為 `null` 者標題列不出現 `null` 字樣 |

**改動範圍 → 測試檔**: 改 `WWebApi.mjs` 之 `checkUser` 或 `isSystemAppId.mjs` → `api-accessMatrix`、`api-adminOnly`、`api-connGate`; 改 `LayoutContent.vue` 之標籤列或 `Layout.vue` 之登入者區 → `unit-emptyFields`、`e2e-display`.

## 建構選項逐項明定、路徑定案、以檔名開頁之測試(2027-01-01, wa2079, ADR-066)

| 測試檔 | 層 | 內容 |
|---|---|---|
| `test/api-optRead.test.mjs` | api | OR-1～3b 逐鍵之未給、`null`、有效、空字串、無效(首頁檔、網站資訊、提示全文); OR-4、5、5b 首頁檔寫不成、相同不重寫、以改名就位; OR-6 `kpLangExt` 壞鍵; OR-7 建構後換工作目錄; OR-8 `logFd` 指定其他資料夾(埠 8574) |
| `test/unit-wwebapi-opt.test.mjs` | unit | 加 R-PATH-01(`logFd` 無效逐種)、R-OPT-01(讀取即拋錯之鍵; 各鍵只讀一次, 第二次讀取即拋錯者照常通過) |
| `test/unit-procLang.test.mjs` | unit | PL-001～004 語系文字之合併 |
| `test/unit-lockSave.test.mjs` | unit | 加 UNIT-LS-007～010: 與占位衝突相同之文字、併發 100 次、拋錯、同鍵重入 |
| `test/unit-staLogs-eventKeys.test.mjs`、`test/unit-staPageKeys.test.mjs` | unit | 事件名為 `count`、`constructor`、`__proto__`、空字串: 伺服端(SK-001、002)與統計頁(SPK-001～003; 元件以 `test/tools/vueLoad.mjs` 載入; SPK-004 以樣板編譯器取出列表之 key 驗) |
| `test/unit-apiTreePath.test.mjs` | unit | 加 TP-005b: 已是群組者不被同名之 API 覆寫, 同名者後者取代前者 |
| `test/unit-provideTabs.test.mjs` | unit | 改 PROVIDE-003, 加 PROVIDE-012、013: 送出前檢核與相對網址 |
| `test/unit-getUrlBase.test.mjs`、`test/e2e-init.test.mjs` | unit、e2e | UB-001、002; E2E-007(只作語意斷言, 不設標準圖) |

**改動範圍 → 測試檔**: 改 `WWebApi.mjs` 之選項讀取或首頁檔 → `api-optRead`、`unit-wwebapi-opt`; 改 `procLang.mjs` 之合併 → `unit-procLang`、`unit-outKey`; 改 `staLogsCore.mjs` 之計數 → `unit-staLogs-eventKeys`、`unit-staEvent-golden`; 改 `LayoutContentStats.vue` → `unit-staPageKeys`、`unit-iterSites`、`e2e-stainfor`; 改 `main.js` 之連線 → `unit-getUrlBase`、`e2e-init`。
