# 規則帳本分冊:多人同時編輯之寫入契約(w-web-api)

> **2026-10-23 更新(api-run01, 排程第 112 項, ADR-043): 第二波已實作.** 本冊 §1~§8 為 inv01 之盤點與規劃(保留為紀錄; §5 方案 A 與「同步維持 delAll＋insert」已由主控取代, 見 §5 頂端與 R-IMPORT-01); **現況與規則以本冊末尾 §9「實作結果與規則」為準**, 狀態見 `../state/state.md`.

> 本分冊為 inv01 盤點輪(2026-10-22, 排程第 112 項第一步)新建; 索引見 `rulebook.md`. 本輪**只盤點與規劃, 未改 `src/`、`server/`、`test/`**; 第二波實作待 w-serv-orm 共用核心(第 110 項)發布後進行.

本檔於 2026-12-26 續拆為 `rulebook_concurrency.md`(本檔)、`rulebook_concurrency_impl.md`(只搬移,標題與內容不變);各條所在之檔見 `rulebook.md` 之索引,或以條號 Grep 本資料夾.

## 多人同時編輯(原則 10)

- **規格(單一來源)**: `C:\opensrcOper\dspec\多人同時編輯之寫入契約.md`(規格 1, 雜湊版本 `h1`; 第 3、4、9、10、11 節約束本冊盤點內容, 第 13 節 V1~V14 為驗收). 上位原則: `C:\opensrcOper\sgud\proc\process_principle.md` 第 10 條. 定稿方案與三審採納表: `C:\opensrcOper\dnow\20261022221854\方案v2.md`(歸檔後在 `dhist\`; 本套件方向見第 3.3 節, 現存缺陷見第六節 E5~E8).
- **摘要**: ①新增: 各存各的, 不去重. ②修改: 後者蓋前者, 但僅限「看著最新資料改」或「不帶基準之寫入」(外部同步、外部應用); 持舊畫面存檔者整次拒收(零寫入、保留草稿、提示重新載入). ③刪除: 先刪先贏, 後刪者回 `rowNotFound`(含不帶基準者). ④不上鎖、不部分變更. ⑤基準 = 有序 `[[id, 列摘要]]`(`h1`), 前端以畫面所見之同一快照自算, 後端於表鎖內新鮮讀取重算; 不設快取. ⑥所有寫入入口(存檔、刪除、外部同步、系統直寫)取**同一表鎖**; 修改只改不增(已刪之列不得復活). ⑦外部同步沿用穩定 id, 內容不變則摘要不變. ⑧資料列記錄最後修改者(`userIdUpdate`).
- **本冊狀態(現況)**: 盤點完成(2026-10-22); **第二波已於 2026-10-23 實作**(契約入碼 `src/schema/contracts/apis.mjs`; 規則與驗收對照見 §9); E5/E6/E7/E8 與其餘缺陷之「修前紅」探測見 §6, 修後全綠.
- **環境事實(部署前提, 規格 §12 / 方案 2.8)**:
  - 單一行程. ORM = `WServOrm(ds, WOrm, url, db)`(`server/WWebApi.mjs:274`), 參考部署後端 `w-orm-lmdb`(`srv.mjs:1`); 每個 `WWebApi` 實例一個 ORM 實例(`woItems`、`procOrm`, `WWebApi.mjs:283`).
  - **`useCache`**: w-serv-orm 以 `new WOrm({ url, db, cl })` 建各表 ORM(`node_modules/w-serv-orm/src/getWoItems.mjs:39-42`, 不給 `useCache`), w-orm-lmdb 預設 `false`(`node_modules/w-orm-lmdb/src/WOrmLmdb.mjs:54,82-85`)→ 比對用之讀取不經快取, 滿足規格 §12.
  - **同表之其他 ORM 實例**(不在服務行程內): `g_mOrm.mjs:15`(離線工具 `g_initialTestData.mjs`、`g_backupDb.mjs`)與 `test/tools/e2e-setup.mjs:24`(測試 `resetToBaseSeed`/種子插入). 前者**須在服務停止時才可執行**(寫入不經服務之表鎖); 後者僅測試用, 與服務行程循序而非並行.
  - 前端資料通道(w-serv-webdata)以表時間戳(`tableTags-web-api.json`)觸發整表 `select` 重取, 故任何寫入(含同步之 `delAll` 與 `insert` 各一次)皆使所有已開頁面的 store 整表被替換(`src/main.js:91-94` → `src/store/mutations.mjs:79-81`).

## 1. 欄位三分類(`apis` 表; schema 全集 = `src/schema/tables/apis.mjs` 一張表, 28 欄)

分類定義見規格 §4. `fields` = 入基準 = 存檔採用客戶端值; `serverOnly` = 不入基準、存檔保留庫內值. 「同步列」= 該欄在 `provideTabs` 白名單 `ks_apis`(`server/provideTabs.mjs:9-27`)內, 即外部同步會推送者; 其餘欄經同步寫成 `''`(`ltdtmapping`, `WWebApi.mjs:640`; ADR-031 設計事實).

| # | 欄 | 型別 | 分類 | 入基準 | 判定依據(檔:行) |
|---|---|---|---|---|---|
| 1 | `id` | STRING pk | 主鍵(非欄位) | 作為基準之 id | `apis.mjs:16-20`; 存檔沿用 `procApis.mjs:47-48`; 新增由 funNew `apis.mjs:133`; 同步未給者由 w-serv-orm 補隨機 id `node_modules/w-serv-orm/src/getMapOrm.mjs:785-794` |
| 2 | `order` | INTEGER | **客戶端欄位(一般欄位, 不設 `orderKey`)** | 是 | 編輯表單可直接改 `LayoutContentEdit.vue:88-93`(`v-model.number`); `saveApi` 不重編 `procApis.mjs:43-52`; 同步推送 `provideTabs.mjs:11`, 且同步不覆寫 order `WWebApi.mjs:603`; 新增空白列為 `''` `LayoutContent.vue:567-579` |
| 3 | `name` | STRING | 客戶端 | 是 | schema `:25-28`; 表單 `LayoutContentEdit.vue:14`; 同步列 `provideTabs.mjs:12`; 必填 `WWebApi.mjs:553-555`、`LayoutContentEdit.vue:374-377` |
| 4 | `description` | TEXT | 客戶端 | 是 | `:29-32`; 表單 `:22`; 同步列 `provideTabs.mjs:13` |
| 5 | `url` | STRING | 客戶端 | 是 | `:33-36`; 表單 `:29`; 同步列 `:14`; 必填同 name |
| 6 | `method` | STRING | 客戶端 | 是 | `:37-40`; 表單 `:36-49`(WTextSelect); 同步列 `:15` |
| 7 | `version` | STRING | 客戶端 | 是 | `:41-44`; 表單 `:56`; 同步列 `:16` |
| 8 | `group` | STRING | 客戶端(兼同步範圍鍵) | 是 | `:45-48`; 表單 `:63`; 同步一律以請求之 group 覆寫列值 `WWebApi.mjs:601-606`, 並以 group 為 delAll 範圍 `:662` |
| 9 | `levels` | STRING | 客戶端 | 是 | `:49-52`; 表單 `:70`; 同步列 `:18` |
| 10 | `keywords` | STRING | 客戶端 | 是 | `:53-56`; 表單 `:77`; 同步列 `:19` |
| 11 | `state` | STRING | 客戶端 | 是 | `:57-60`; 表單 `:84`; 同步列 `:20` |
| 12 | `creator` | STRING | 客戶端(外部主導, UI 不編輯但整列來回) | 是 | `:61-64`; 表單無此欄(`git grep form.creator` 為空), 但 `form = cloneDeep(item)` 整列送回 `LayoutContentEdit.vue:297,305,407`; 同步列 `provideTabs.mjs:21` |
| 13 | `dataSource` | STRING | 客戶端(同 creator) | 是 | `:65-68`; 同上; 同步列 `:22` |
| 14 | `tokens` | TEXT | 客戶端(UI 本地欄) | 是 | `:69-72`; 表單 `:98`; 不在 `ks_apis` → 同步寫 `''`(ADR-031) |
| 15 | `mdInputParams` | STRING | 客戶端 | 是 | `:73-76`; 表單 `:114`; 同步列 `:23` |
| 16 | `inputExample` | STRING | 客戶端 | 是 | `:77-80`; 表單 `:124`; 同步列 `:24` |
| 17 | `mdOutputParams` | STRING | 客戶端 | 是 | `:81-84`; 表單 `:131`; 同步列 `:25` |
| 18 | `outputExample` | STRING | 客戶端 | 是 | `:85-88`; 表單 `:141`; 同步列 `:26` |
| 19 | `testBaseUrl` | STRING | 客戶端(UI 本地欄) | 是 | `:89-92`; 表單 `:158`; 非同步列 |
| 20 | `authType` | STRING | 客戶端(UI 本地欄) | 是 | `:93-96`; 表單 `:169`; funNew 空值補 `'none'` `apis.mjs:137`(對客戶端值之正規化, 非獨立系統寫入); 非同步列 |
| 21 | `authConfigJson` | TEXT | 客戶端(UI 本地欄) | 是 | `:97-100`; 表單 `:186`; JSON 檢核 `LayoutContentEdit.vue:382-399`; 非同步列 |
| 22 | `defaultHeadersJson` | TEXT | 客戶端(UI 本地欄) | 是 | `:101-104`; 表單 `:195` |
| 23 | `defaultQueryJson` | TEXT | 客戶端(UI 本地欄) | 是 | `:105-108`; 表單 `:204` |
| 24 | `defaultBodyJson` | TEXT | 客戶端(UI 本地欄) | 是 | `:109-112`; 表單 `:213` |
| 25 | `contentType` | STRING | 客戶端(UI 本地欄) | 是 | `:113-116`; 表單 `:222`; funNew 空值補 `'application/json'` `apis.mjs:138`; 同步寫 `''`(測試分頁視為「不補 Content-Type」, ADR-031) |
| 26 | `timeCreate` | STRING | **伺服器專有** | 否 | `:117-120`; funNew `apis.mjs:134`; procOrm 於 insert 時寫 `getMapOrm.mjs:729-734`; 現況 `saveApi` 卻採客戶端值 `procApis.mjs:49-51`(缺陷 A7: 可偽造, 第二波改取庫內值) |
| 27 | `timeUpdate` | STRING | **伺服器專有** | 否 | `:121-124`; 每次 insert/save 由 procOrm 覆寫 `getMapOrm.mjs:743-766`; 不在表單 |
| 28 | `isActive` | STRING | **伺服器專有** | 否 | `:125-128`; funNew 強制 `'y'` `apis.mjs:136`; 同步寫 `''`(探測 C4); 全專案無讀取者(`git grep -c isActive -- server src test srv.mjs "g_*.mjs"` 僅 `apis.mjs` 2、`procLang.mjs` 1、`WWebApi.mjs` 1〔註解掉之舊碼 `:787`〕); 入基準會使「UI 存檔 `y` ↔ 同步 `''`」誤判為內容變動, 故列專有 |
| 29(補欄) | `userIdUpdate` | STRING | **伺服器專有**(新增) | 否 | 現無(缺陷 A4); w-serv-orm 於欄位存在時自動寫操作者 `getMapOrm.mjs:736-759`; 規格 §11 |

**統計**: 現有 28 欄 = 主鍵 1 + 客戶端欄位 24 + 雙方欄位 0 + 伺服器專有 3; 補 `userIdUpdate` 後 29 欄 = 1 + 24 + 0 + 4. 客戶端欄位 24 = 同步列 16(`ks_apis` 去 id)+ UI 本地欄 8(`tokens`、`testBaseUrl`、`authType`、`authConfigJson`、`defaultHeadersJson`、`defaultQueryJson`、`defaultBodyJson`、`contentType`); 同步列 16 中 UI 可編輯 14, 不可編輯 2(`creator`、`dataSource`).

**無雙方欄位的理由**: 雙方欄位定義為「後台可改, **系統**亦會寫」(規格 §4). 本表伺服器自行寫入者只有 `timeCreate/timeUpdate/isActive/userIdUpdate`, 皆後台不可編輯 → 伺服器專有. 外部同步屬「外部經存檔寫入」 → 客戶端欄位. 故規格 V4(系統直寫雙方欄位)對本套件**不適用**.

**已知後果(設計事實, 非待辦)**: ①同步會把 UI 本地欄 8 欄寫成 `''`(ADR-031), 故「UI 曾存過本地欄之列」遇相同內容重送, 摘要**會變**(本地欄被清, 屬真實內容變動); V2 以同步產生之列(本地欄原為空)驗證. ②UI 在外部同步群組內新增之列, 會在下次該群組同步被 `delAll` 清除(`group` 為外部來源之統一管理鍵, schema 註解 `apis.mjs:45`).

## 2. 寫入者全集(`apis` 表)

**盤點指令(可重跑, 於 repo 根)**:

```bash
# CMD1: 正式碼寫入/讀取站點(server、啟動檔、離線工具); 去註解行
git grep -nE "woItems(\.[A-Za-z]+|\[[A-Za-z]+\])\.(insert|save|del|delAll)\(|procOrm\(" -- server srv.mjs "g_*.mjs" | grep -vE "^\S+:[0-9]+:\s*(//|\*)"
# CMD2: 測試端寫入
git grep -nE "woItems(\.[A-Za-z]+|\[[A-Za-z]+\])\.(insert|save|del|delAll)\(" -- test | grep -v "//"
# CMD3: 離線工具(經套件函數間接寫入者不被 CMD1 命中)
git grep -nE "genTestData|getDb\.(backup|recover)" -- "g_*.mjs" server test toolg
# CMD4: 其他直寫語法(應為空)
git grep -nE "\.(mix|updateMany|updateOne|replaceOne)\(" -- server srv.mjs "g_*.mjs"
```

**結果(2026-10-22)**: CMD1 命中 6 行(`WWebApi.mjs:662,667`、`getOptDataChannel.mjs:38`、`procApis.mjs:23,55,74`), 含寫入 4 行(`WWebApi.mjs:662,667`、`procApis.mjs:55,74`)、讀取 2 行(`procApis.mjs:23`、`getOptDataChannel.mjs:38` 受 `authorizeExec` 限 select); 另有 2 行被註解掉之舊碼(`WWebApi.mjs:546,666`)不計. CMD2 命中 6 行(`e2e-apitest.test.mjs:368,397,424,693`、`e2e-setup.mjs:185,186`). CMD3 命中 `g_initialTestData.mjs`(→ `genTestData` → `woItems.apis.save`)、`g_backupDb.mjs`(`getDb.backup` 讀取; `recover` 已註解). CMD4 為空.
**站點數**: 正式寫入入口 **3 個**(`saveApi`、`deleteApi`、`syncAndReplaceTabs`), 寫庫呼叫 4 處; 離線工具寫入 1 個(`g_initialTestData`); 測試端寫入 2 個檔案(6 行); 資料通道寫入 0(已封); 外部推送端(客戶端程式, 非寫庫者)2 個. **未歸類 0**.

| # | 站點 | 入口(檔:行) | 取鎖 | 寫哪些欄位 | 經 procOrm | 刪除如何回報 |
|---|---|---|---|---|---|---|
| W1 | 後台/外部存檔 `saveApi`(kpFunExt) | `WWebApi.mjs:1010-1012` → `procApis.mjs:28-61`(procOrm save `:55`) | ①`lockSave('saveApi', userId)` 依使用者占位, 同人重送回 `saveInProgress` `:40`; ②局部 `kmx` 鍵 `saveApi:<id>` 或 `saveApi:new:<name>` `:36,41`(`pmKeyMutex()` 為 `procApis()` 內局部實例 `:17`). **無表鎖**, 與 W2/W3 不互斥 | 全 28 欄經 funNew(`apis.mjs:131-140`): 客戶端值為主; `id` 沿用; `timeCreate` 採客戶端值(A7); `isActive` 強制 `'y'`; `authType/contentType` 空值補預設; `timeUpdate` 由 ORM 覆寫; 無 `userIdUpdate` | 是(`save`, 預設 `autoInsert:true` + merge) | 不適用(回 `[{id}]`) |
| W2 | 後台刪除 `deleteApi`(kpFunExt) | `WWebApi.mjs:1013-1015` → `procApis.mjs:64-79`(procOrm del `:74`) | ①`lockSave('deleteApi', userId)` `:72`(占位衝突回 `deleteInProgress`); ②局部 `kmx` 鍵 `deleteApi:<id>` `:73`(與 `saveApi:<id>` **不同鍵**, 不互斥, 探測 C2). 無表鎖 | 不寫欄位, 刪整列 | 是(`del`) | **直接回 ORM 結果** `[{n,nDeleted,ok}]` `:74-77`; 列不存在亦 `n:0, ok:1` 視為成功(E6) |
| W3 | 外部同步 `syncAndReplaceTabs` | 路由 `WWebApi.mjs:853-931`(app 權杖, `verifyAppUser`)→ `:559-672` | **無任何鎖**(不經 `lockSave`、`kmx`; 全函數內無鎖呼叫); 其 `select`(`:649`)、`delAll`(`:662`)、`insert`(`:667`)三步各自獨立 | `delAll({group})` 後整批 insert 全 28 欄: `group` 覆寫為請求值 `:601-606`; `base64:` 前綴還原 `:608-628`; 必填檢核 `:630-637`; `ltdtmapping` 補 `''` `:640`; 主鍵檢核 `:643-658`; 未給 id 者由 ORM 補隨機 id(`getMapOrm.mjs:785-794`); insert 時 ORM 寫 `timeCreate/timeUpdate`(皆重設為現在) | `delAll` **否**(直呼 `woItems`, `:662`); `insert` 是(`:667`) | `delAll` 結果不回報(整群組清除); 回呼叫端 `[{id}]`(insert 結果) |
| W4 | 資料通道表操作 | `getOptDataChannel.mjs:37-51`; `methodsExec:['select']` `:58` | — | **無寫入**: 僅放行 `select`, 其餘 `errUserNoPermission` | `operOrm` → procOrm | 不適用(測試 `api-dataChannel`、`unit-dataChannel`) |
| W5 | 離線: `g_initialTestData.mjs` | `g_initialTestData.mjs:9` → `genTestData`(`node_modules/w-serv-orm/src/genTestData.mjs:49`) | 無(獨立 ORM 實例 `g_mOrm.mjs:15`); **須服務停止時執行** | 全欄(`ds.apis.funTest()` 種子) | 否(直呼 `woItems.apis.save`; 不補 userId) | 不適用 |
| W6 | 測試端: `resetToBaseSeed` / 種子插入 | `test/tools/e2e-setup.mjs:185-186`; `test/e2e-apitest.test.mjs:368,397,424,693` | 無(第二個 ORM 實例, 測試行程) | 全欄 | 否 | `delAll()` 全表 |
| W7 | 推送端(客戶端, 非寫庫者) | `server/provideTabs.mjs:33-94`(投影 `ks_apis` 後 POST W3); `g_provideApis.mjs`(範例) | — | 只送 `ks_apis` 17 欄(含 id) | — | — |

| R# | 讀取站點(非寫入, 供比對設計參照) | 位置 |
|---|---|---|
| R1 | `getApisList`(procOrm select, 不快取) | `procApis.mjs:20-25`, kpFunExt `WWebApi.mjs:1007-1009` |
| R2 | 同步前置查詢既有主鍵之群組 | `WWebApi.mjs:646-654`(`woItems.select({ id: { $in } })`) |
| R3 | 資料通道 `select` → 前端 store | `getOptDataChannel.mjs:37-40`; 前端 `src/main.js:91-94` |
| R4 | `[sys:*]` 與表時間戳 | w-serv-webdata(不經本套件程式) |

**鎖現況小結**: 三個寫入入口各用不同機制, **沒有任何一把鎖同時涵蓋存檔、刪除與同步**: 存檔/刪除只有「依使用者」與「依列」兩層互不相通之互斥, 同步零保護. 探測 C1(同步空窗內存檔)、C2(存檔與刪除並行)為紅.

## 3. 前端資料流與草稿被覆蓋之路徑

**資料流(現況)**:
1. `src/main.js:91-94` `recvData` → `UpdateTableData` → `state.apis = 整表`(`src/store/mutations.mjs:79-81`); 任一列變動皆整表重取(§「環境事實」).
2. `LayoutContent.vue:361-363` `apis` computed ← store; `:6` 模板綁 `:changeApis="changeApis"`, `:365-373` 該 computed 讀 `apis` 與 `search` 後呼叫 `genTree()`(**以 computed 副作用重建**).
3. `genTree`(`:405-476`): 記 `prevId = apiSelect.id` → `cloneDeep(vo.apis)` → 依 `search` 過濾 → 建樹 → `apiSelect = find(apis, {id: prevId}) || null`, 找不到取 `apis[0]`(`:461-469`)→ **每次重建 `apiSelect` 皆為全新物件**.
4. `editItem`(`:375-378`)= `newMode ? blankApi : apiSelect` → 傳入 `<LayoutContentEdit :item="editItem">`(`:205-213`).
5. `LayoutContentEdit.vue:295-308`: `mounted` 與 `watch item { deep:true, immediate:true }` 皆 `form = cloneDeep(val)` → **item 引用一變即覆寫整份表單**. 存檔 `submitSave` 送整份 `cloneDeep(vo.form)`(`:407`), 刪除送 `form.id`(`:462`), **無基準**.

**草稿被覆蓋之觸發路徑(逐一, 含無關列)**:

| 路徑 | 觸發 | 現況 | 程式路徑 | 實證 |
|---|---|---|---|---|
| P1 | 他人更新**無關列**(推播) | 草稿被覆寫為伺服器版, 無提示 | 步驟 1→2→3(新 `apiSelect` 物件)→5 | p3 `E7-A` 紅 |
| P2 | 他人更新**同一列** | 同 P1, 草稿靜默丟失 | 同上 | p3 `E7-B` 紅 |
| P3 | 他人**刪除**編輯中之列 | 編輯器**換成列表第一筆**, 草稿丟失且使用者可能誤以為仍在編輯原列 | `:461-469` 找不到取 `apis[0]` | p3 `C` 紅(Name 欄變 `Alpha API`) |
| P4 | 在左樹**搜尋框輸入**(非推播, 本機重建) | `changeApis` 依賴 `search` → 重建; 若目前列被濾掉亦**換筆**; 草稿丟失 | `:365-373`、`:427-433`、`:461-469` | p3 `D` 紅 |
| P5 | 同步 `delAll`→`insert` 空窗(兩次推播) | 空窗時列暫時消失 → 同 P3(換筆), 之後列回來也不復原 | W3 + P3 | 由 P3 + 非原子同步推得(未另測) |
| P6 | 點樹節點(含點同一列) | `ckItem` 設新 `apiSelect`(`:538-546`)→ 表單重置, 無提示 | 使用者主動 | 程式碼 |
| P7 | 切 Docs/Edit/Test 分頁 | `v-else-if` 銷毀編輯元件(`:205-219`), 回編輯分頁表單重置 | 使用者主動 | p3 `INFO F`(Name 回 `Beta API`) |
| P8 | 點「+ 新增 API」 | `onClickAddApi` 設新 `blankApi`(`:562-582`) | 使用者主動 | 程式碼 |
| 對照 | 新增模式(`+ New API`)下被推播 | **草稿保留**: `editItem` 為 `blankApi`, 不隨 `apiSelect` 重建 | `:375-378` | p3 `E(對照組)` 綠 |

P1~P5 為「推播/本機重建」路徑, 屬規格 §8 草稿保護範圍; P6~P8 為使用者主動離開路徑, 規格未要求(列為觀察, 見 §8 決定 D11).

## 4. 寫入契約草案(`apis`)

```js
//src/schema/contracts/apis.mjs(前後端同 import 一份; 位置為提案: 不在 src/schema/tables/, 避免 gi.mjs 之 genIndex 掃入)
export default {
    table: 'apis',
    pk: 'id',
    fields: [
        'order', 'name', 'description', 'url', 'method', 'version', 'group', 'levels', 'keywords', 'state',
        'creator', 'dataSource',
        'tokens', 'mdInputParams', 'inputExample', 'mdOutputParams', 'outputExample',
        'testBaseUrl', 'authType', 'authConfigJson', 'defaultHeadersJson', 'defaultQueryJson', 'defaultBodyJson', 'contentType',
    ], //24 欄
    serverOnly: ['timeCreate', 'timeUpdate', 'isActive', 'userIdUpdate'], //4 欄(userIdUpdate 補欄後)
    //orderKey: 不設——order 可由表單直接編輯且存檔不重編, 屬一般欄位(規格 §3)
    scope: null, //整表; 逐列存檔之基準只含該列
}
```

**理由**:
- `fields` 明列 24 欄(§1), 順序即宣告序; `serverOnly` 4 欄存檔一律保留庫內值(含 `timeCreate`: 現況採客戶端值為缺陷 A7).
- 無 `orderKey`: `order` 為一般欄位(三審 B-F06; `LayoutContentEdit.vue:88-93`), 入基準的是 `order` 的**值**.
- 無 `scope`: 本表無「部分列由系統管、部分列由人管」之切分(對照 sso tokens 的 `isApp`); 外部同步之範圍是 group, 但同步是不帶基準之寫入, 不需要基準範圍.
- `creator`/`dataSource` 入基準: 外部主導欄位, 外部改動應使持舊畫面者被拒(V3).
- **完整性測試(第二波必做)**: `Object.keys(ds.apis.settings)` 去 `id` 後必須等於 `fields ∪ serverOnly`(欄位增減時強迫重新分類).
- **逐列基準**: `saveApi`/`deleteApi` 之基準 = `[[id, digestRow(列)]]` 單元素陣列(規格 §5); 新增列不帶基準.
- **V10 注意**: 摘要為「數字與字串不互轉」; 本表 `order` 在 UI 存檔為 number、空白為 `''`、同步為外部給定或 `''`; 兩端讀同一庫內值, 不影響同構, 但外部送 `"5"` 與 UI 存 `5` 摘要不同(屬真實表示差異).

## 5. 外部同步之穩定來源識別

> **主控 2026-10-22 定案(取代本節之方案 A 與「同步維持 `delAll`＋`insert`」)**:依使用者裁示原則 11,識別由**外部自訂之來源鍵 `srcKey`** 提供,本套件不以 `[levels, method, url, version]` 等欄位推斷;同步改為於表鎖內依 `srcKey` 差異同步(新增/刪除/修改/不變),本站表單管理之欄位匯入不寫.規則見 `rulebook_backend.md` R-IMPORT-01,規格 `C:\opensrcOper\dspec\外部匯入之定義與機制.md`.以下保留 inv01 之分析作為紀錄(種子資料之唯一性實測仍可作為外部端訂 `srcKey` 之參考).

**現況**: 未帶 id 之列, 每次同步由 w-serv-orm 補**新隨機 id**(`getMapOrm.mjs:785-794`), 且 `delAll({group})` 先清舊列 → 同內容重送 id 全換(E8 紅; 對照組帶 id 者穩定). `README.md:115` 載明「未帶 id 之列照舊由系統補 id」, 故本改動屬對外可見之行為變更(須入 README Upgrade Notes).

**無 schema 保證之唯一鍵**(僅 `id` 為主鍵). 候選鍵 × 種子資料 14 列之唯一性(`p4-identity-candidates.mjs`):

| 候選識別(皆限同 `group` 內) | 種子唯一性 | 判定 |
|---|---|---|
| `name`(僅顯示名) | 14/14 | **不採**: 規格 §10 禁止只按顯示名稱; 業主定案「不以名稱為唯一鍵」(`spec/流程_編輯API.md:188`) |
| `method + url` | 11/14, 重複 3 組(`post addDog`、`put updateDog`、`del deleteDog` 在「狗狗」與「汽車」兩個 levels 各一) | **不足** |
| `levels + method + url` | 14/14 | 可用 |
| `levels + method + url + version` | 14/14 | **建議**(`version` 區分同端點並存的多版本文件) |

**建議方案(A)**: 識別鍵 = 同 `group` 內 `[levels, method, url, version]`. 演算法(在表鎖內, `delAll` 前):
1. `existing = select({ group })`(新鮮讀取); 對每列取識別鍵 `k`. **比對前雙方皆先經與 ORM 寫入相同之 `clearXSS` 正規化**(`getMapOrm.mjs:771-778` 寫入時對每值套 `clearXSS`; 探測 p5 實證 `a<b` 會被改寫為 `a&lt;b`, 不正規化會使含特殊字元之列 id 每次仍換).
2. 對批次內每個**未帶 id**之列: 若批次內該 `k` 恰 1 列且 `existing` 內該 `k` 恰 1 列, 且該既有 id 未被批次內「已帶 id 之列」占用 → 沿用該 id.
3. 其餘(識別鍵在批次內或既有內不唯一、或無對應)→ 維持現行: 由 ORM 補新 id, 並 `srLog.warn({ event:'syncIdentityAmbiguous', ... })`(只記列索引與原因, 不記列內容, 守 ADR-033).
4. 有帶 id 之列照舊(`checkRowIds` 檢核不變); 不跨群組比對.

**選項**:(A)如上(建議; 向下相容: 模糊者退回現行行為)、(B)以識別鍵雜湊直接當 id(免查詢, 但既有隨機 id 之列首次同步會換 id 一次, 且模糊者變成 `dup` 整批拒收)、(C)要求外部一律帶 id(未帶整批拒收; 破壞性). 見 §8 待裁示 T1.
