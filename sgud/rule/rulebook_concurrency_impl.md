# 規則帳本:多人同時編輯之缺陷實證、實作規劃與結果

本檔由 `rulebook_concurrency.md` 於 2026-12-26 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

## 6. 現存缺陷實證(修前紅)

探測腳本與原始輸出: 倉內 `./tmp/inv01/`(本輪結束清理); 備份於 `C:\opensrcOper\dnow\20261022221854\agent-out\api-inv01-probes\`. 重現: 將該資料夾放回 repo 的 `./tmp/inv01/`, 於 repo 根執行 `node ./tmp/inv01/<腳本>`(隔離 lmdb 於 `./tmp/inv01/work/db`, 埠 8552, 不碰 `./db` 與 11005; WOrm 以 `SlowOrm` 包裝注入延遲與操作窗記錄, 不改 src).

| 編號 | 缺陷 | 腳本 | 修前輸出摘要 | 規格期望 |
|---|---|---|---|---|
| E5 | 修改已被刪除之列使其復活 | `p1` E5 | A 建列→A 刪→B 以舊畫面 `saveApi` 回 success, `getApisList` 該列重現且名稱為 B 改的 | V6: `rowNotFound`、列不復活 |
| E5b | 以從未存在之 id 呼叫 `saveApi` 即新建該列 | `p1` E5b | `saveApi({id:'ghost-id-never-existed'})` 成功, 列被建立 | 修改不存在 → `rowNotFound` |
| E6 | 刪除不存在之列仍回成功 | `p1` E6/E6b | `deleteApi('no-such-id-e6')` → `{ok:true, msg:[{n:0,nDeleted:0,ok:1}]}`; 後刪者回同樣成功 | V7: `rowNotFound` |
| E7 | 推播時靜默丟棄編輯中草稿 | `p3`(真 Chromium + 隔離後端 + 複製之 dist) | P1~P4 四路徑皆紅(§3 表); 新增模式對照組綠 | V11: 草稿與基準不變並提示 |
| E8 | 同步相同內容重送(未帶 id)時 id 全換 | `p1` E8/E8c | 兩列 id 重送前後完全不同; 內容(去 id/時間)相同; 帶 id 對照組穩定 | V2: 摘要/id 不變 |
| A1 | **同步不取鎖**: 同步 `delAll` 與 `insert` 空窗內 `saveApi` 可插入, 同步回 success 但外部新內容被靜默丟棄 | `p2` C1/C1b | 同步窗 [96,816]ms、saveApi 在 [361,375] 完成成功; 最終 `name=ui-edit-during-sync`(外部 `ext-new` 因 insert 遇主鍵已存在而略過) | V14: 同鎖互斥 |
| A2 | **存檔/刪除異鍵不互斥**: 同列 `saveApi`(延遲寫入)與 `deleteApi` 並行, 刪除成功後被復活 | `p2` C2 | `del` 在 957-959ms、`save` 在 829-1437ms 重疊; 最終列存在且名稱為 `A-edit` | 同一表鎖 |
| A3 | **舊畫面存檔靜默回寫外部同步新值**(整表基準機制要解決之核心) | `p2` C3 | A 載入→外部同步改 `description`→A 只改 keywords 存檔, `description` 回到舊值 `v1-desc` | V1/V3: 整次拒收 |
| A4 | 無最後修改者 | `p2` C4a | 列僅 28 鍵, 無 `userIdUpdate` | 規格 §11 |
| A5 | 同步每次重設 `timeCreate`; `isActive` 在 UI 存檔(`y`)與同步(`''`)間飄移; `order` 同步後為 `''` | `p2` C4(INFO) | 同步後 `timeCreate` 重設為新時間; `isActive` `''`→(UI 存)`y`→(同步)`''` | 屬專有欄, 不入基準即不影響 V2 |
| A6 | 左樹搜尋框輸入即重建編輯器(P4) | `p3` D | Name 欄變 `Alpha API` | 併入 E7 |
| A7 | `saveApi` 採客戶端 `timeCreate`(伺服器專有欄被採信; 新舊列皆可偽造創建時間) | `p6` A7/A7c | 送 `1999-01-01…` 存後仍為該值 | 專有欄存檔保留庫內值 |
| (記錄) | UI 本地欄被同步清空(ADR-031 設計事實) | `p2` C4b(INFO) | 同步重送後 `tokens`、`authType` 回 `''` | 設計事實, 不改 |

## 7. 第二波實作規劃(待 w-serv-orm 共用核心發布; 以下相依其 API 形狀, 發布後須對照核實)

### 7.1 改動站點清單

| # | 檔:行 | 改動 |
|---|---|---|
| S1 | `server/procApis.mjs:3,13,17` | 移除 `pmKeyMutex` 與局部 `kmx`; `deps` 新增 `withTabLocks`、`guardWrite`、`contract`(未注入 → fail-closed 同 `lockSave` 慣例) |
| S2 | `procApis.mjs:28-61` `saveApi(userId, row, opt)` | 新增(無 id)→ 表鎖內 insert(不比對); 修改(有 id)→ `guardWrite`: 鎖內新鮮讀 `select({id})`, 無列 → `rowNotFound`; 有 `opt.baseline` → 比對(不符 `baselineMismatch`, 不識 `baselineFormat`); 寫入走 procOrm save **不插入**; `timeCreate/isActive` 取庫內值(修 A7)、`userIdUpdate/timeUpdate` 由 procOrm 寫; 回傳形狀不變 `[{id}]` |
| S3 | `procApis.mjs:64-79` `deleteApi(userId, id, opt)` | 表鎖內先查存在, 無 → `rowNotFound`; 有 baseline → 比對; 實際刪除筆數 0 → `rowNotFound`; 不再回原始 ORM 結果(改回固定形狀, 例 `{ id }`; **對外回傳形狀變更, 須入 README**) |
| S4 | `server/WWebApi.mjs:283,331,1010-1015` | 自 `wp` 取 `withTabLocks`/`guardWrite`; 注入 procApis; kpFunExt `saveApi`/`deleteApi` lambda 轉傳第三參 `opt`(現只轉前兩參) |
| S5 | `WWebApi.mjs:559-672` `syncAndReplaceTabs` | `:643-671`(主鍵群組 select、識別補 id、`delAll`、`insert`)整段包入 `withTabLocks(['apis'], …)`; `delAll` 前插入穩定 id 補值(§5); 前置純檢核(`:562-641`)維持鎖外 |
| S6 | 新 `server/syncIdentity.mjs` | 純函數: 識別鍵計算(含 `clearXSS` 正規化)、唯一性判定、補 id; 可單測 |
| S7 | `server/procLang.mjs` | 新增語系鍵(eng+cht): 存檔過期(沿用 perm 之 `saveStale` 命名)、列不存在、基準格式不識、編輯中提示「資料已被他人更新」「此 API 已被刪除」、重新載入鈕; 鍵名實作時依既有慣例(`errApi*`)定 |
| S8 | `src/schema/tables/apis.mjs:121-124` | 於 `timeUpdate` 後新增 `userIdUpdate`(STRING); `funNew` 不改 |
| S9 | 新 `src/schema/contracts/apis.mjs` | §4 契約 |
| S10 | `src/components/LayoutContent.vue:365-373,405-476,538-546,584-601`、模板 `:205-213` | 見 7.3 |
| S11 | `src/components/LayoutContentEdit.vue:263-308,343-489`、模板頂部 | 見 7.3 |
| S12 | 文件 | `spec/流程_編輯API.md`(執行流程、錯誤處理分層、新增 E2E 案例)、`spec/設計要點與取捨.md`(新 ADR: 表粒度基準、鎖、識別鍵)、`README.md` Upgrade Notes(行為變更: 同步 id 穩定、修改不存在列拒收、刪除未命中拒收、`deleteApi` 回傳形狀、舊頁面仍丟草稿之升級前限制) |

### 7.2 表鎖設計

- 一表一鍵 `apis`, 由共用核心 `withTabLocks(['apis'], fn)`(每 ORM 實例一個鎖管理器; 不可重入). `procApis` 與 `syncAndReplaceTabs` 必須取自**同一個 `WServOrm` 回傳物件**(`WWebApi.mjs:274` 單一實例, 已成立).
- 層次: `lockSave`(依使用者占位, 雙擊防護)在**外**, 表鎖在**內**: `lockSave → withTabLocks/guardWrite → ORM`. `lockSave` 不排隊, 僅拒絕同人重送, 與表鎖不衝突. 不得在 `guardWrite` 的 `write` 回呼內再取 `apis` 鎖.
- `saveApi` 修改與 `deleteApi` 用 `guardWrite`(鎖內讀、比、寫); 新增與無基準刪除用 `withTabLocks` 自行檢查存在; `syncAndReplaceTabs` 用 `withTabLocks`(同步不帶基準, 規格 §10).
- 同步持鎖時間 = 整批 `select + delAll + insert`; 期間存檔/刪除排隊(不逾時). 千列級可接受; 若日後批量極大再評估.
- 移除局部 `kmx`; `deleteApi:<id>` 與 `saveApi:<id>` 兩鍵消失(修 A2).
- 離線工具(W5)與測試端第二 ORM 實例(W6)不在鎖範圍: 帳本載明「離線工具須在服務停止時執行」.

### 7.3 前端: 自算基準與草稿保護接點

| 接點 | 設計 |
|---|---|
| 基準凍結 | `LayoutContentEdit` 於「**編輯目標變更**」時(`item.id` 改變、進出新增模式)一次性 `formInit = cloneDeep(row)`、`baseline = buildBaseline([row], contract)`(取自**畫面所見之 store 列**, 非表單), 存為 data(非 computed), 之後推播**不更新** |
| 取代深度 watch | 刪除 `watch item { deep, immediate }`(`:299-308`); 改為: ①`watch item.id`/`isNew` → 重建 `form` 與基準; ②新增 prop `latestRow`(store 中同 id 之最新列, 由 `LayoutContent` 提供, 找不到為 `null`); ③`watch latestRow`: 計 `remote = digest(latestRow) === baseline[0][1] ? 'same' : (latestRow ? 'changed' : 'deleted')` |
| dirty | `dirty = !isEqual(pick(form, contract.fields), pick(formInit, contract.fields))`(只比契約欄位, 專有欄變動不算) |
| 推播處置 | `remote==='changed'` 且 `!dirty` → 照舊重建並重凍結基準; 且 `dirty` → **保留草稿與基準**, 顯示橫幅「資料已被他人更新」+「重新載入」鈕(放棄草稿、取最新列、重凍結); `remote==='deleted'` → **不論 dirty 皆停留**, 橫幅「此 API 已被刪除」; 若列**重新出現**(同步空窗後回來)且摘要等於基準 → 自動撤橫幅 |
| 存檔/刪除 | `$fapi.saveApi(row, { baseline })`、`$fapi.deleteApi(id, { baseline })`; 被拒(`saveStale` 等)→ 保留草稿、`showCheckYes`(`type` 非 success)提示重新載入, 不清空 `form`; 新增模式不帶基準 |
| 原列被刪不換筆 | `LayoutContent.genTree` 找不到 `prevId` 時: 編輯模式(`mode==='edit'` 或 `newMode`)→ **保留原 `apiSelect`**(不取 `apis[0]`), 並令 `latestRow=null`; 文件/測試模式維持現行(取第一筆). 選取判定與搜尋過濾**脫鉤**: 以未過濾之 `vo.apis` 找 `prevId`, 過濾只影響樹(修 P4) |
| `genTree` 副作用 | 把「重建 `apiSelect` 物件」限縮: 內容摘要未變時沿用原物件參考(避免無關推播觸發子元件 watch); 或編輯模式下完全不重設 `apiSelect`, 只更新樹與 `latestRow` |
| 規範 | 依全域技能 role-coder-for-ui §5(草稿保護)與 role-coder-for-vue-ui(非同步提交、雙擊防護); 橫幅只在需要時 `v-if`, 避免動到既有 baseline 標準圖 |

### 7.4 `userIdUpdate` 補欄與既有資料

- `apis.mjs` 新增欄位後, w-serv-orm 於 save/insert 自動寫操作者(`getMapOrm.mjs:737-759`), **含同步 insert**(操作者 = app 權杖之使用者 id). 無需改 `saveApi`/同步程式.
- 既有資料: 參考部署 lmdb 為無綱要 JSON, **免遷移**(舊列讀出缺鍵 = `undefined`, 摘要不含此欄); 舊列於下次被存檔或同步時補上. 若他處以 SQL 後端(`w-orm-postgresql`/`w-orm-mdb`/`w-orm-reladb`)部署, 須自行加欄(此為升級須知, 入 README); 本倉僅有 lmdb 之參考部署與測試.
- 不補 `userId`(創建者): 規格 §11 只要求最後修改者; `creator` 為外部資料欄位, 語意不同.
- 客戶端送來之 `userIdUpdate` 一律被 ORM 覆寫(探測 p6 INFO: 目前因 schema 無此欄而被 `dtmapping` 濾除).

### 7.5 V1~V14 逐條測試計畫(`apis`)

| # | 適用 | 測試(層級 / 檔) | 要點 |
|---|---|---|---|
| V1 | 是 | api: 新 `api-concurrency`(經 `/api/main` `callFun`); e2e: 新案(兩個 browser context) | A、B 載入同列; A 存; B 帶舊基準存 → 整次拒收、DB 零寫入(select 比對)、B 畫面草稿保留且出現提示 |
| V2 | 是 | api: 走實際入口 `POST /syncAndReplaceTabs`(`api-http` 增案或新檔) | 未帶 id、含 `base64:` 欄、缺欄補 `''`、轉型; 重送後 id 全同; 以同步前之基準存檔成功; 另測識別鍵模糊(重複)→ 退回新 id + log; 帶 id 者不受影響 |
| V3 | 是 | api | 同步改變某列內容 → 以舊基準存檔被拒 |
| V4 | **不適用** | — | 無雙方欄位(§1): 本表無「系統直寫之客戶端可見欄位」 |
| V5 | 是(轉義為專有欄) | api(測試端經第二 ORM 實例直改 `timeUpdate`/`userIdUpdate`) | 專有欄變動後以舊基準存檔可成功, 且偽造之 `timeCreate/isActive/userIdUpdate` 不被採用(修 A7) |
| V6 | 是 | api + unit | 刪除後以舊基準/無基準修改 → `rowNotFound`, `getApisList` 無該列(修 E5/E5b) |
| V7 | 是 | api + unit | `deleteApi` 不存在之 id(帶/不帶基準)→ `rowNotFound`; 先刪先贏後刪者拒(修 E6) |
| V8 | **不適用(整表存檔)** | — | 本套件無整表存檔(逐列 API); 對應風險為「同步 `delAll` 之範圍」, 改以 api 測: 同步 group A 不影響 group B 之列(已有 `api-http` 同類案, 保留) |
| V9 | **不適用(名次)** | — | 不設 `orderKey`; 改以一般欄位測: 他人改 `order` → 舊基準被拒 |
| V10 | 是(對 lmdb) | api + e2e | e2e 以 `page.on('request')` 擷取實際 `/api/main` 本體, Node 端 `u8arr2obj` 解出 `baseline`, 與 Node 端以 `select({id})` 結果經同一純函數算出之摘要比對相等(經實際傳輸路徑與瀏覽器 bundle); 其他後端之型別差異本套件不測, 帳本註明 |
| V11 | 是 | e2e(兩 context) | 有草稿時 B 收到 A 對**無關列/同列/刪該列**之推播: 草稿與基準不變、出現橫幅; 搜尋框輸入不換筆(對應 §3 P1~P4, 即本輪 `p3` 轉綠) |
| V12 | **不適用** | — | 本套件無清單頁多列提交 |
| V13 | 是 | api + unit | 基準為非陣列、`h9:` 前綴、列形狀錯、id 與 `row.id` 不符 → `baselineFormat`, **不得當未帶基準而放行** |
| V14 | 是 | api(`SlowOrm` 式注入延遲, 已於本輪探測驗證可行) | 比對與寫入間人為延遲, 同時送 `syncAndReplaceTabs`/`deleteApi`/他人 `saveApi`: ORM 操作窗(起訖)不得重疊; 同步空窗內 `saveApi` 須等待(`p2` C1/C2 轉綠) |
| 另加 | 是 | unit | 契約完整性(欄位全集 = `fields ∪ serverOnly ∪ {pk}`); `syncIdentity` 純函數(模糊、`clearXSS` 正規化、跨群組不比對); `procApis` 注入 `withTabLocks`/`guardWrite` 之呼叫形狀 |

### 7.6 預估影響之既有測試

- `test/unit-procApis.test.mjs`(15 案): 全檔 `deps` 形狀變(需注入鎖/契約); 斷言變動者約 7 案: `:66-81`(procOrm 呼叫形狀多一參/多一次 select)、`:83-89`、`:111-118`(del 呼叫形狀 `['u1','apis','del',{id}]`)、`:123-153`(「不同 key 不互相阻塞」→ 改為全表序列化; `kmx` 同名序列化 → 表鎖)、`:202-241`(不同使用者並行 deleteApi 同列 → 第二者將得 `rowNotFound`, 不再「皆成功」)、`:243-264`、`:281-`(fail-closed 依賴增加).
- `test/api-doubleclick.test.mjs`(DC-01~05): 行為預期不變(同人占位仍在), 須重跑; DC-03 後刪者語意受 E6 修正影響需複核.
- `test/api-http.test.mjs` 同步段(約 12 案): `rows 全部合法…` 等不斷言 id 變動, 預期綠; 須新增 V2/V3 與識別鍵案.
- `test/unit-syncRows.test.mjs`(純函數 `checkRowIds`): 預期不變.
- `test/e2e-edit.test.mjs`(5 案 × 2 語系 = 10)、`test/e2e-display.test.mjs`(17)、`test/e2e-apitest.test.mjs`(28): 走存檔/刪除/選取/搜尋; `genTree` 與編輯元件改動可能影響選取與標準圖(橫幅平時不顯示, 應無像素差異); 須實跑. 新增 e2e 案(V1/V11/V10)需新標準圖與 `spec/流程_編輯API.md` 之 `E2E-NNN`(新圖須授權產製).
- `test/api-lifecycle`、`unit-wwebapi-*`、`unit-dataChannel`、`api-dataChannel`: `WWebApi` 建構取用 `wp.withTabLocks/guardWrite`, 預期不變但須跑(建構/生命週期).

### 7.7 改動範圍 → 測試檔對照(本批用; 補 rulebook_test 所缺)

| 改動範圍 | 須跑(非瀏覽器全跑; 瀏覽器只跑相關) |
|---|---|
| `server/procApis.mjs`、`syncIdentity.mjs`、契約、`lockSave` | unit-procApis、unit-lockSave、unit-syncRows、新 unit-syncIdentity/unit-contract、api-http、api-doubleclick、api-syncIter、api-dataChannel、api-lifecycle、新 api-concurrency |
| `server/WWebApi.mjs`(含 kpFunExt/同步/建構) | 上列 + api-tokenLeak、unit-wwebapi-lifecycle、unit-wwebapi-opt、unit-dataChannel |
| `server/WWebApi.mjs` 之資料通道連線閘(`verifyConn`／`p.checkToken`, R-CONNGATE-01, api-run01) | 全部 api(含 `api-connGate`)＋全部 unit; 連線閘為瀏覽器全部流量之共同入口(參考部署下 `sys` 使用者照常通過, 預期零差異), e2e 擴大為全部 7 檔(display、edit、apitest、stainfor、init、concurrent、external)以涵蓋每個 kpFunExt／同步／輪詢經閘之路徑 |
| `server/WWebApi.mjs` 之執行身分(`getUserIdByToken`／`authToken`)、`Authorization` 方案(`reBearerAuth`)、`server/procProxy.mjs`／`server/proxyTargetPolicy.mjs`(代發請求之內建目標位址政策, R-EXECID-01／R-AUTHSCHEME-01／R-PROXYTARGET-01, api-run02) | 全部 api(含 `api-connGate`、`api-execIdentity`、`api-proxyTarget`、`api-doubleclick`)＋全部 unit(含 `unit-proxyTargetPolicy`、`unit-procProxyTarget`、`unit-procProxy`、`unit-wwebapi-opt`); 執行身分與方案為瀏覽器全部流量之共同入口、代發為 e2e-apitest 之傳輸 → e2e 擴大為全部 7 檔(同連線閘列) |
| `src/schema/tables/apis.mjs` | 上列 api/unit + e2e-edit(存檔欄位) |
| `LayoutContent.vue`(genTree/選取/搜尋) | e2e-display、e2e-edit、e2e-apitest(選取) + 新 e2e 併發案 |
| `LayoutContentEdit.vue`(基準/草稿/橫幅) | e2e-edit + 新 e2e 併發案 |
| `src/store/applyRows.mjs`、`mutations.mjs`、`types.mjs`(存檔／刪除成功後立即更新 store; api-run03) | unit-applyRows + e2e-edit、e2e-concurrent、e2e-external(編輯路徑) + `LayoutContent.vue` 列之 e2e-display、e2e-apitest |
| `procApis.mjs` 之 `attachRow`(存檔回傳 row; api-run03) | 上列 `procApis.mjs` 列 + api-concurrency「N1」 |
| 共用基礎(`test/tools`、樣式、procLang 版面) | 擴大為全部 e2e |
| 全套 | 僅最末輪由主控於凍結碼跑一次 |

### 7.8 相依與風險

- **相依**: w-serv-orm(第 110 項)之 `digestRow/buildBaseline/compareBaseline`、`withTabLocks`、`guardWrite`、procOrm「只改不增」與「刪除未命中」; 發布後須核實 API 形狀(特別: `guardWrite` 是否容許無基準、`autoInsert:false` 之傳遞方式、單列基準之 `rowNotFound` 語意).
- **風險**: ①同步持鎖期間存檔排隊(§7.2); ②`genTree` 重構會動到選取行為, 須以 e2e-display/apitest 守住; ③`deleteApi` 回傳形狀變更對外可見; ④修改不存在列改拒收, 外部直呼 `saveApi` 帶自選新 id 者受影響(UI 不受); ⑤已開啟之舊版頁面仍會丟草稿(升級前限制, 入發布說明); ⑥SQL 後端須自行加欄.

## 8. 決定與待裁示

**依原則自行決定**(已記入 `decisions.tsv`, phase `api-inv01`): D1 `order` 為一般欄位入 fields、不設 `orderKey`; D2 `isActive` 列伺服器專有; D3 `timeCreate` 列伺服器專有且存檔改取庫內值; D4 `creator/dataSource` 列客戶端欄位入基準; D5 本表無雙方欄位(V4 不適用); D6 只補 `userIdUpdate`、既有資料免遷移; D7 同步識別鍵採方案 A(含 `clearXSS` 正規化, 模糊退回現行並 warn); D8 契約檔放 `src/schema/contracts/apis.mjs` 並加完整性測試; D9 本 major 基準可選(未帶 = 後者蓋前者), 已帶但格式不識 → `baselineFormat`; D10 一表一鍵、移除局部 `kmx`、`lockSave` 留外層; D11 草稿保護只涵蓋推播與本機重建路徑, 使用者主動離開路徑(P6~P8)不在本批; D12 同步維持 `delAll + insert` 整段並包入表鎖(ADR-016 非原子之取捨不變; ADR-031「同步清空 UI 本地欄」不變); D13 探測以 `SlowOrm` 注入接縫在隔離環境進行.

**待裁示**:
- **T1(同步識別鍵之業務確認)**: 方案 A 以 `[levels, method, url, version]` 為「同一支 API」之識別. 種子資料顯示僅 `method+url` 不足(3 組重複). 請業主確認此識別是否符合實際外部來源之語意(例: 外部是否可能「同端點同版本同層級」並存兩筆; 或 `version` 變動是否應視為同一筆). 未確認前第二波依方案 A 實作, 模糊者退回現行隨機 id(不會比現況更差).
  - **(2026-10-22 主控已取代)**: T1 隨使用者裁示原則 11 作廢——識別由外部自訂 `srcKey`, 本套件不推斷.

## 9. 實作結果與規則(2026-10-23, api-run01, 排程第 112 項, ADR-043)

> 本節為第二波實作之現況與規則, 取代 §4 契約草案(已入 `src/schema/contracts/apis.mjs`)、§5(已由 R-IMPORT-01 取代)、§7(改動站點已完成, 以下為實際落點). 外部匯入規則見 `rulebook_backend.md` R-IMPORT-01.

### 9.1 規則(以規則為單位; 每條附盤點指令與判準)

| 規則 | 站點全集與判準 | 盤點指令(於 repo 根) | 狀態 |
|---|---|---|---|
| **R-CONC-01** 所有寫入 `apis` 之正式入口取同一把 `apis` 表鎖(`WServOrm` 之 `withTabLocks`/`guardWrite`, 同一實例); 鎖內不得再取 `apis` 鎖(不可重入) | 入口 4 個: saveApi 新增(`withTabLocks`)、saveApi 修改(`guardWrite`)、deleteApi(`guardWrite`)、匯入(`withTabLocks`; 其內之 `woItems` 直寫只在補償 `restoreAll`, 在鎖內); 不經鎖者: 離線工具 `g_initialTestData.mjs`(服務須停止)、測試端第二 ORM 實例(`test/tools/e2e-setup.mjs`) | `git grep -nE "withTabLocks\|guardWrite" -- server`(僅 `procApis.mjs`、`syncApis.mjs`、`WWebApi.mjs` 接線); `git grep -nE "woItems(\.[A-Za-z]+\|\[[A-Za-z]+\])\.(insert\|save\|del\|delAll)\(" -- server`(應只在 `syncApis.mjs`, 且該檔所有呼叫皆在 `withTabLocks` 回呼內: `unit-syncApis` U02 守) | 已套 |
| **R-CONC-02** 修改/刪除只改不增: `procOrm save/del` 一律帶伺服端自組之 `{ mustExist: true }`; 客戶端第 3 參數只讀 `baseline` 一鍵, 不轉給 procOrm; 未命中回 `errApiRowNotFound` | `procApis.mjs` saveApi 修改、deleteApi、`syncApis.mjs` 修改/刪除步驟 | `git grep -n "mustExist" -- server`(應 4 處: procApis 2、syncApis 2); `git grep -nE "procOrm\(.*\.\.\.opt" -- server`(應空) | 已套(守 api-concurrency E5/E5b/E6、M01/M02/M10 變異) |
| **R-CONC-03** 存檔寫入列只含契約白名單(pk 與 fields); 伺服器專有欄位取庫內值; 新增列亦濾除客戶端之 srcKey/timeCreate/isActive/userIdUpdate | `procApis.mjs` 兩處 `pickWriteRow` | `git grep -n "pickWriteRow" -- server` | 已套(守 A7、V5、M07/M21 變異) |
| **R-CONC-04** 契約完整性: schema 全欄位(去 pk) = fields ∪ serverOnly 且不重疊; 外部擁有 ∪ 本系統擁有 = fields; 推送端白名單不含本系統擁有欄位 | `src/schema/contracts/apis.mjs`、`server/provideTabs.mjs` | `node node_modules/mocha/bin/mocha.js test/unit-contract.test.mjs` | 已套 |
| **R-CONC-05** 拒收鍵轉語系鍵一律經 `getRejectKey`: baselineMismatch→saveStale、rowNotFound→errApiRowNotFound、baselineFormat→errBaselineFormat; rowsInvalid→getDataError+srLog; 鎖內讀取階段失敗(`readRow` 帶 `readKey`)→getDataError(非 saveWriteFail); 基準格式不識(含非純物件之 opt)不降級為不帶基準 | `procApis.mjs` `rejectWrite`/`pickBaseline`; 語系鍵 `procLang.mjs` | `git grep -n "getRejectKey" -- server`; `git grep -nE "saveStale\|errApiRowNotFound\|errBaselineFormat" -- server src` | 已套(守 V13、M11/M19/M25 變異) |
| **R-CONC-06** 前端: 基準取自 store 列(非表單)並凍結; 推播同 id 列比對摘要(相同不動/不同且無未存修改重建/不同且有則保留並提示); 原列被刪停留並提示; 存檔被拒保留草稿; 曾被回「已不存在」之列重新出現時解除該拒收狀態; 既有列無法自算基準(`baselineBroken`)時禁止存檔/刪除、不降級為不帶基準; 搜尋與選取脫鉤僅編輯既有列; 存檔成功後新基準取自伺服端(不以送出值承接) | `LayoutContentEdit.vue`(initFromItem/onItemChange/markRejected)、`LayoutContent.vue`(genTree、selectGone) | `git grep -n "buildBaseline\|digestRow" -- src`(僅 LayoutContentEdit.vue); `git grep -n "editingExisting\|selectGone" -- src` | 已套(守 e2e-concurrent; 前端變異見 9.3) |
| **R-CONC-07**(api-run03, ADR-045, 規格 §8「存檔成功後之新基準取自伺服端，且須立即取得」) 後端 `saveApi` 成功時，於**寫入所在之同一把表鎖內**以 `woItems.apis.select({id:{$in:[id]}})` 讀回該列，附於 procOrm save 逐筆結果陣列第 0 筆之 `row` 鍵（`id`、`ok` 等原鍵不變；新增含新 id；讀回拒絕／未命中／結果非物件陣列 → 原樣回傳、不使存檔失敗、讀回失敗入 srLog `…-readBack-orm`）；被拒（saveStale 等）不讀回。前端存檔／刪除成功後**立即**以回傳列更新 store（`applySavedRow`／`applyDeletedRow`），不等推播或輪詢；**新基準只取自回傳列，不取自送出之 form**（clearXSS 改寫）；保護: 修改既有列只在 store 列仍等於開啟編輯時之基準摘要才取代，store 列已等於回傳列不動、已是別的內容（他人其後之更新，推播先到）不回退、列已不在不復活；新增列 store 無才加入；刪除只在 store 列仍等於基準才移除 | 後端 1 處定義＋2 處呼叫（`procApis.mjs` `attachRow`：修改路徑 `guardWrite` 之 `write` 內、新增路徑 `withTabLocks` 內）；前端: `LayoutContentEdit.vue`（`submitSave` 取 `res[0].row`、`$emit('saved'|'deleted', payload)`）、`LayoutContent.vue`（`onEditSaved`／`onEditDeleted` commit）、`store/mutations.mjs`（`ApplySavedRow`／`ApplyDeletedRow`）、`store/applyRows.mjs`（純函數）。`deleteApi` 回傳形狀不變 | `git grep -n "attachRow" -- server`（應 3 處: 定義＋2 呼叫）; `git grep -nE "ApplySavedRow\|ApplyDeletedRow" -- src`（types 2、mutations 2、LayoutContent 2）; `git grep -n "applySavedRow\|applyDeletedRow" -- src`（僅 `store/`） | 已套（守 `unit-applyRows`、`unit-procApis` 後 5 案、`api-concurrency`「N1」等 5 案、`e2e-concurrent` E2E-019～022; 變異見 9.3） |

### 9.2 規格驗收 → 測試(V1~V14 多人同時編輯; I1~I15 見 R-IMPORT-01)

| # | 適用 | 測試 |
|---|---|---|
| V1 | 是 | `api-concurrency`「V1」「V1 後半」; e2e E2E-007(含被拒存檔實際送出之基準＝載入快照、重新載入後重凍結) |
| V2 | 是 | `api-import`「I1／V2／E8」(匯入前基準仍可存) |
| V3 | 是 | `api-concurrency`「V3／A3」; `api-import` I4/I5/I11 |
| V4 | **不適用**: 本表無雙方欄位(後台不可改且系統會寫之欄位), §1 | — |
| V5 | 是 | `api-concurrency`「A7／V5」「V5: 系統只改伺服器專有欄位…」(2026-10-23 run04: 其中「外部匯入補 srcKey」改以 `srcKey` 等於該列既有 `id` 重送同內容〔一次性遷移, I15〕造成，不再以 `id` 代替來源鍵) |
| V6 | 是 | `api-concurrency` E5/E5b、`unit-procApis` |
| V7 | 是 | `api-concurrency` E6、`unit-procApis` |
| V8 | **不適用**: 本套件無整表存檔(逐列 API); 對應風險「匯入不得動範圍外之列」見 `api-import` I9/I10 | — |
| V9 | 改測: 不設 `orderKey`, 以一般欄位 `order` 測「他人改 order → 舊基準被拒」 | `api-concurrency`「V9」 |
| V10 | 是 | `api-concurrency`「V10」(經 /api/main 傳輸後之列, 含 clearXSS 改寫); e2e E2E-010(瀏覽器 bundle 經實際傳輸路徑送出之基準 = 伺服端所算) |
| V11 | 是 | e2e E2E-006(無關列)、E2E-007(同一列)、E2E-008(列被刪, 含列重新出現)、E2E-009(搜尋)、E2E-011(他人改回載入時內容 → 提示撤除)、E2E-012(舊資料無法建立基準 → 禁止存檔) |
| V12 | **不適用**: 本套件無清單頁多列提交 | — |
| V13 | 是 | `api-concurrency`「V13」、`unit-procApis` |
| N1（api-verify01 實測 8 次中 7 次；規格 §8 後補） | 是 | 存檔成功回傳 `row`＋前端立即更新 store: `unit-applyRows`、`unit-procApis`（回傳 row、鎖內讀回、讀回失敗不使存檔失敗）、`api-concurrency`「N1」（回傳 row ＝庫內列、以之算基準可立即再存、先動先贏不被削弱、鎖內新鮮讀取、新增含新 id）；e2e E2E-019（存檔→推播未到→立即再編輯再存; 其後同內容推播不誤報）、E2E-020（他人在我存檔之後改同一列 → 我再存仍被拒）、E2E-021（刪除後立即自左樹移除）、E2E-022（新增後立即出現並可立即編輯再存） |
| V14 | 是 | `api-concurrency`「V14／A2」(三請求操作窗不交錯)、「A2」、「A1／I11」(匯入進行中 saveApi 與 deleteApi 皆不得落入匯入操作窗)、「V14: 同一基準並行存同一列 → 恰一成功一 saveStale」(SlowOrm 人為延遲); `api-import` I11 |

### 9.3 修前紅、變異與外審(結案數字見 `agent-out/api-run01-實作報告.md`)

- **修前紅**: 將本輪新增之 5 個測試檔(`unit-procApis`、`unit-syncApis`、`unit-contract`、`api-concurrency`、`api-import`)複製至 `tmp/api-run01/orig/test/` 對 HEAD 之 `server/`、`src/schema/tables/` 跑(契約檔 `src/schema/contracts/apis.mjs` 為新檔, 自工作樹補入); 結果見報告第六節. e2e 修前紅(E7)沿用 inv01 `p3` 真瀏覽器探測(`agent-out/api-inv01-probes/p3-e7-browser.mjs`)之 P1~P4 紅, 修後 `e2e-concurrent` E2E-006~012 為綠.
- **變異**(複本施加, 不動真檔): 伺服端腳本 `mutate.mjs`(M01~M46, 涵蓋拿掉表鎖〔修改/刪除/匯入/新增/deleteApi 單獨〕、拿掉 mustExist、匯入回到全刪全插語意、本系統擁有欄位被匯入覆寫、拿掉 pickWriteRow、客戶端 opt 轉傳、基準降級、補償拿掉/不分階段/不驗證, 及外審後補強各規則之拿掉)結果 **45 被抓、1 存活**(M46「無來源鍵列視為同鍵配對」為等價變異: 無鍵列 `v.key` 恆為 `''`, 庫內無有效來源鍵為 `''` 之列); 前端腳本 `mutate-fe.mjs`(FM1~FM12: 草稿保護拿掉、基準取自表單、搜尋不脫鉤、不帶基準、重新載入不重凍結、dirty 恆否、被刪不提示、被拒不提示、無法建基準仍降級、列重現不解除拒收、有草稿時重凍結基準、改回不撤提示)結果 **11 被抓、1 存活**(FM8「存檔被拒不標 rejected」: 該路徑為漏收推播時之保底, 後端推播必達之 e2e 環境無法造出, 屬已知未覆蓋). 腳本與結果歸檔於 `C:\opensrcOper\dnow\20261022221854\agent-out\api-run01-probes\`.
- **api-run03(N1, R-CONC-07)修前紅／變異／外審**: ①修前紅＝前端不 commit（等同修前行為，`LayoutContent.onEditSaved` 去掉 `ApplySavedRow`）時 E2E-019／020／022／023 共 8 案全紅（失敗點皆在「推播被攔下，左樹應已顯示存檔後名稱」）; 新 unit／api 測試對「不回傳 row」之變異（B1）皆紅. ②變異（複本施加於 `tmp/`，不動真檔）: 後端／純函數 16 個（B1 不附 row、B2 讀回移到表鎖外、B3 以送出值當回傳列、B4 丟掉 id／ok 原鍵、B5 讀回失敗使存檔失敗、B6 新增用錯 id、B7 結果形狀只驗第 0 筆、B8 未命中不記 log、F1 拿掉 store==基準判斷、F2 新增不加入、F3 列不在即復活、F5 刪除不移除、F6 刪除不比基準、F7 拿掉 timeUpdate 較新判斷、F8 拿掉晚到舊快照保護、F9 刪除不帶基準仍移除）**16/16 被抓**，對照組（未變異複本）全綠; 前端接線 6 個（暫時施加於真檔並以 `cmp` 驗證還原與備份逐位元相同）: W1 `onEditSaved` 不 commit（8/8 案紅）、W2 以送出之 form 當回傳列（E2E-019 紅：左樹顯示 `a<b` 而非 `a&lt;b`）、W3 `onEditDeleted` 不 commit（E2E-021 紅）、W4 不傳基準（E2E-019／020 紅）、W5 `UpdateTableData` 不經 guard（E2E-023 紅）、W6 不記住我寫入之列（E2E-023 紅）**6/6 被抓**. 過程中 W6 首次只抓到 1／2 語系（放行舊快照後真實推播陸續抵達而把 store 蓋回，事後才讀會假通過）→ `installPushHold.release` 改回傳放行當下 store 之原子快照，斷言改用之，重跑 2／2 紅. ③外審（sol 1，read-only）8 條：#1 晚到之較舊快照退回（高）、#3 摘要同但較新、#4 刪除缺基準仍移除、#5 結果形狀只驗第 0 筆、#6 未命中不記 srLog、#7 測試只放行最新快照 → 皆屬實已修（`createRecentRows`、`timeUpdate` 比較、刪除須基準、`rs.every`、`-readBack-miss`、E2E-023）; #2 新增列被他人刪除之幽靈列 → 屬實，列設計事實（ADR-045 決定 5③）; #8 讀回移出鎖未必被等長延遲測試抓到（待證）→ 補操作窗斷言，B2 變異 unit＋api 皆抓. 評分表見 `agent-out/api-run03-修正報告.md`.
- **已知限制/不做**: 後台對外部列(srcKey 非空)之鎖定(規格外部匯入 §7)未做(待裁示); 已開啟之舊版頁面不受草稿保護(升級前限制); 匯入持鎖期間存檔排隊; 離線工具須在服務停止時執行(不經表鎖).
