# 規則帳本:外部同步與外部匯入

本檔由 `rulebook_backend.md` 於 2026-12-26 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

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
