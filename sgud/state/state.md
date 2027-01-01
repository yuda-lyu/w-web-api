# 狀態(w-web-api)

> 只記現況,不寫過程(過程入 `sgud/exp/experience.md`).接續工作先讀本檔;完成一項功能或結束一輪工作時即更新.各輪細節在下列分冊,需要時以代號、日期或條號 Grep,不必整份讀入.

| 分冊 | 內容 |
|---|---|
| `state_rounds_20270101_features.md` | 功能現況表之歷輪內容(各功能如何做成、當輪驗證,至 2026-12-28) |
| `state_rounds_20270101.md` | 2026-10-22 至 2027-01-01(wa2079)之版本、依賴、驗證與待辦紀錄 |
| `state_rounds_20261222.md` | 2026-10-23 至 2026-11-07 之驗證紀錄 |

## 現行版本與依賴

- `package.json` 版 `1.1.137`;`engines.node` 為 `>=24`.另有晚於 1.1.137 之改動(見下方〈最近一輪〉),README 標題為〈Breaking changes since 1.1.137〉.
- 實裝(2027-01-01):wsemi 1.9.136、w-serv-hapi 1.1.97、w-serv-orm 1.1.101、w-syslog 1.0.114、w-component-vue 2.5.129、w-ui-loginout 1.0.115、w-orm-lmdb 1.0.132(開發依賴)、w-package-tools-e2e 1.0.109(開發依賴)、undici 8.14.1.
- 單一資料表 `apis`(`src/schema/tables/apis.mjs`);寫入契約 `src/schema/contracts/apis.mjs`;外部列判定之共用純函數 `src/schema/contracts/externalRows.mjs`(前後端同一檔).
- 部署前提:單一行程;同表只由同一 `WServOrm` 實例寫入;離線工具(`g_initialTestData.mjs`)須在服務停止時執行(不經表鎖).

## 各功能現況

下列功能皆已完成;規則欄之檔名省略 `sgud/rule/`.

| 功能 | 規則 | 測試 | 已知限制 |
|---|---|---|---|
| 展示 API 文件(Docs 分頁);沒有值之欄位不顯示標籤 | `rulebook_ui.md`(含 R-EMPTY-FIELD-01) | e2e-display、unit-emptyFields | — |
| 編輯 API(新增、修改、刪除),多人同時編輯,存檔後立即更新基準 | `rulebook_concurrency_impl.md` §9(R-CONC-01～07)、`rulebook_ui.md`〈按鈕雙擊防護〉 | unit-procApis、unit-applyRows、unit-contract、unit-lockSave、api-concurrency、api-doubleclick、e2e-edit、e2e-concurrent | 已開啟之舊版頁面不受草稿保護且不帶基準(本 major 允許);新增列有兩個窄競態,為設計事實(ADR-045 決定 5③) |
| 外部列受保護(`lockExternalRows` 預設 `'y'`) | `rulebook_backend_import.md` R-EXT-LOCK-01 | unit-externalRows、unit-procApis-external、api-externalRows、e2e-external | 升版前未被匯入命中之列視為後台列而不鎖(設計事實) |
| 外部匯入 `POST /syncAndReplaceTabs` | `rulebook_backend_import.md` 外部同步契約、R-IMPORT-01、R-ORMFAIL-01 | api-import、api-itemFail、api-syncIter、unit-syncApis、unit-syncRows、unit-provideTabs | 批次中 `srcKey` 未等於其 `id` 之混雜列會被刪(README 載明) |
| 檢查函數、存取宣告、失敗出口 | `rulebook_backend_check.md` | `rulebook_test_backend.md` 同名節所列各檔 | 同步端點未通過而本體很大且仍在傳送者,請求端可能只看到連線中斷(README 載明) |
| 建構選項之讀取、相對路徑之定案、語系擴充 | `rulebook_backend_check.md` R-OPT-01、R-PATH-01、R-LANG-EXT-01 | api-optRead、unit-wwebapi-opt、unit-procLang | y/n 旗標給了而非 `'y'` 者當 `'n'`(既定) |
| 測試分頁(代打請求) | `rulebook_backend_diag.md` 權杖外洩防護、`rulebook_backend_route.md` R-PROXYTARGET-01、`rulebook_backend_check.md` R-PROXYLIMIT-01 | e2e-apitest、unit-procProxy、unit-proxyTargetPolicy、unit-procProxyTarget、unit-procProxyTransport、api-proxyTarget | 不限制埠;主機名清單之主機其解析結果全放行(系統管理者決定);不使用環境代理 |
| 統計資訊 | `rulebook_backend.md` R-STA-FUTURE-01、R-STA-TIMELENGTH-01、R-KEY-01 | e2e-stainfor、unit-staEvent 各檔、unit-staLogs 各檔、unit-staFreq、unit-staPageKeys、api-staEventTimeLength | — |
| 資料通道(只開 `select`),連線閘,執行身分,`Authorization` 方案 | `rulebook_backend.md` R-DC-1、`rulebook_backend_auth.md` R-CONNGATE-01、R-EXECID-01、R-AUTHSCHEME-01 | api-dataChannel、unit-dataChannel、api-connGate、api-execIdentity、api-tokenLeak | `[sys:polling]` 之回應由框架層定案,身分只由連線閘把關 |
| 只限系統管理者之入口,應用系統路由之等級(先判身分種類,系統服務用途只查 `id` 與 `isAdmin`),系統函數收緊 | `rulebook_backend_auth.md` R-ADMINONLY-01、R-SYSFUNCS-01、R-TERM-ADMIN-01、`rulebook_backend_route.md` R-APPLEVEL-01 | api-adminOnly、api-accessMatrix、api-sysFuncs、unit-pickLoginUser、e2e-init E2E-006 | — |
| 一般使用者以 token 取 API 清單 | `rulebook_backend_route.md` R-PUBLICAPIS-01 | api-publicApisList、unit-publicApis、unit-contract | — |
| 伺服器日誌之遮罩,w-serv-orm 診斷輸出轉入 srLog | `rulebook_backend_diag.md` R-LOG-01～03、R-ORMDIAG-01 | unit-srLogArgsGuard、unit-srLogWrite、api-srlogDiag、unit-diagContract、unit-ormDiagLog、api-ormDiag 各檔 | 字串型 reject 值恰為鍵名形狀者原樣寫入(既定,README 載明);日誌含使用者主鍵,保存與清除由部署方負責 |
| console 不輸出資料值(前端、伺服端) | `rulebook_backend_diag.md` R-CONSOLE-01、R-CONSOLE-NOVAL-01 | unit-consoleSites、unit-consoleNoValuesFront、api-logLeak、e2e-consoleNoValues | 形狀與錯誤摘要兩端皆用 wsemi 之 `getDiagShape`、`getDiagBriefErr`,無自寫複本(ADR-063);`getDiagShape` 對以資料為鍵名之物件印鍵名;第三方前端函式庫自身之 console 無法關閉 |
| 初始語系,以檔名開頁 | `rulebook_ui.md`(含 R-URL-BASE-01) | e2e-init、unit-getUrlBase | — |
| 打包後可用性 | `rulebook_backend.md` | unit-resolveShellWorker | — |
| 測試基礎設施(e2e 分組多開、自動換埠、`dist/` 守護、瀏覽器時限、dev server proxy 重用連線) | `rulebook_test.md` R-SHARD-01～07、R-E2E-PORT-01、R-E2E-DISTGUARD-01、R-E2E-LAUNCH-01、R-E2E-PROXY-01 | unit-e2ePortReserve、unit-e2ePortOverlay、unit-distGuard、unit-devProxyKeepAlive | 測試行程被強制結束時不及還原 `dist/`,由下次啟動還原 |

## 最近一輪

**ap2149(2027-01-01, 任務 20270101155800, 單輪;晚於 1.1.137 之改動)**:`checkUser` 先由反查之 `id` 是否以 `app:` 開頭判定身分種類,系統服務用途只查 `id` 與 `isAdmin`,`email`、`name` 可為 `null`;前綴判準只在 `server/isSystemAppId.mjs`;API 文件頁沒有值之欄位不顯示標籤.決策見 ADR-067、ADR-068,規則見 R-APPLEVEL-01、R-EMPTY-FIELD-01,過程見 `sgud/exp/experience.md` 同名節.本套件須早於回傳 `null` 欄位之單一登入服務升級.

## 現行測試數

- 測試檔 80:unit 47、api 25、e2e 8.指令與配置見 `rulebook_test.md`,全套見 `sgud/proc/process.md`〈跑全套: e2e 多開〉.
- 最近一次全套(主控, 2026-12-28 10:22):1601 passing、0 failing、0 pending(非 e2e 1480、e2e 121).
- 最近一次分段驗證(ap2149, 2027-01-01):非 e2e 1572;e2e 64(display 23、init 13、edit 10、consoleNoValues 2、external 16,逐檔獨立),皆 0 failing、0 pending;apitest、concurrent、stainfor 三檔與含全部 e2e 之全套尚未重跑.

## 待辦與已知缺口(摘要;詳見 `rulebook_gaps.md`)

- e2e「每操作兩張」第 2 期待辦:display 4 案、edit 3 案、apitest 13 案、stainfor 1 案.
- 下一 major 起後台存檔必帶基準(未帶即拒收),尚未做.
- 上方標題列之窄版沒有 e2e 覆蓋.
- `test/staLogs-golden/logs` 被 `.gitignore` 排除,未入版控(見 `rulebook_test.md`「fixture 資產」列).
- `e2e-edit.test.mjs` 與 `test/tools/e2eEditHelpers.mjs` 有同名 helper 兩份,待收斂.
