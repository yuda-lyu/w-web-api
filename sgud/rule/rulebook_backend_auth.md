# 規則帳本:身分驗證與存取限制

本檔由 `rulebook_backend.md` 於 2026-12-26 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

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
  - 兩 token 皆有效而不同 → 以本體 token 之使用者執行(`userIdUpdate` 為其 id); 鉤子回 truthy 非 true 者拒絕(2026-12-28 起, R-CHECK-01; 原為照常). (2026-10-24 api-run01 修正: 原「`isAdmin 'n'` 照常」作廢——本體 token 之使用者亦須 `isAdmin === 'y'`, 見 R-ADMINONLY-01.)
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
