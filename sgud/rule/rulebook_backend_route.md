# 規則帳本:應用系統路由、API 清單與代發目標

本檔由 `rulebook_backend_auth.md` 於 2026-12-30 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

以下各條原在 〈呼叫者身分驗證〉 之下.

### R-APPLEVEL-01 應用系統路由(`POST /syncAndReplaceTabs`)由套件自行要求系統管理者等級; 後台登入檢查成功只回欄位白名單(使用者 2026-10-24 定案之 token 權責, 專案 `CLAUDE.md`、dspec〈使用者身分驗證原則〉二之一; 缺口 A-1〔C5〕、A-2; 2026-10-24, api-run01〔任務 20261024182736, 排程第 133 項〕, ADR-052)

- **token 種類與等級**(本套件不簽發 token, 經部署方 `getUserByToken` 反查; 一律以反查之 `isAdmin` 判等級, 與 R-ADMINONLY-01 的 `assertAdmin` 同一判準, 不另分辨用途): U＝使用者 token・一般使用者(`isAdmin 'n'`); A＝使用者 token・系統管理者(`'y'`); AU＝應用系統 token・使用者用途(反查回**所綁使用者**之實際資料, `isApp 'y'`, 等級同所綁使用者); AS＝應用系統 token・系統服務用途(不綁使用者, 反查回 `id 'app:<金鑰主鍵>'`、`isApp 'y'`、`isAdmin 'y'`, `name` 為金鑰名稱, 不屬於任何人故 `email`、`account` 等為 `null`). 是否簽發系統服務用途或綁系統管理者之應用系統 token 由專案方負責(高權限功能由專案方評估).
- **規則**:
  - **A-1** `getAndVerifyAppUser(token, 'syncAndReplaceTabs')` 順序: `getTokenUser`(token 認證＋`checkUser` 欄位檢查) → 部署方 `verifyAppUser({ ...user }, from)`(拷貝; 拋錯／reject／falsy 視同拒絕 → `errUserNoPermission`) → `assertAdmin`(→ `errUserNotAdmin`). U、AU 綁一般使用者被拒; A、AU 綁系統管理者、AS 放行. 被拒時 ORM 零操作、零寫入、回應固定鍵不含 token 與使用者資料, 由路由邊界 `wrapRouteErrLog` 記 srLog `api/syncAndReplaceTabs` error(白名單欄位 `level/time/pid/hostname/event/err`).
  - **欄位檢查之理由**(單一規則一處): 等級取自 `isAdmin`、稽核欄 `userIdUpdate` 取自 `id`; 缺欄或值不合法(`'Y'`、`'maybe'`、缺 `isAdmin`)屬部署設定錯誤, 不得靜默當成一般使用者(日後誤改判準時甚至當成系統管理者), 也不另寫第二份規則——故沿用瀏覽端 `checkUser`(**2027-01-01, ADR-067 起先認定種類**: `id` 以保留前綴 `app:` 開頭者為系統服務用途, 只驗 `id`、`isAdmin`, 不讀 `email`、`name`; 其餘為使用者, 四欄皆驗), 回既有 `errUserIdMissing`／`errUserEmailMissing`／`errUserNameMissing`／`errUserRoleMissing`, 且**部署方鉤子零呼叫**. 破壞性之處: 原「只回 `id` 之虛擬應用使用者」(`findTokenUser` 不經 `checkUser`)自此被拒.
  - **種類之判準只有一處**(ADR-067): `server/isSystemAppId.mjs`(`SYSTEM_APP_ID_PREFIX`; 只看 `id` 開頭, 區分大小寫); 不看 `isApp`、不比對欄位內容(如佔位文字). 種類只決定驗哪些欄位, 不影響等級(`assertAdmin` 看 `isAdmin`)與鉤子. 盤點: `git grep -n "'app:'" -- server src`, 註解以外應只有該檔 1 行; `git grep -n "isSystemAppId(" -- server`(定義 1、`checkUser` 1).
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
  - 與 `isAllowTarget` 並存: 皆須通過(AND), 先 `isAllowTarget`; 放行清單不繞過 `isAllowTarget`, `isAllowTarget` 回 true 不放寬內建拒絕. 鉤子收到之網址即實際送出者(首跳為 query 併入後之 `u.href`, 轉址跳為 `nextUrl.href`); 可同步或非同步(`await`), 只有恰為 `true` 放行(2026-12-28 起, R-CHECK-01; 原為非 `false` 即放行), 拋錯、reject、逾時視同拒絕(fail-closed, 固定鍵、不外洩); 首跳拒絕記 srLog reason `isAllowTarget`, 未得出結果者之 reason 見 R-CHECK-01.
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
