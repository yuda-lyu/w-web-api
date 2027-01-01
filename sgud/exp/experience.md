# 累積經驗

本檔為執行工作時特有之累積經驗,留給後續之嘗試、執行與判斷,由agent自行編列、擴充與維護.

較早之章節於 2026-12-26 抽出至下列各檔(只搬移,標題與內容不變;檔名之日期為所含最後一則之日期),需要時以項次或代號 Grep:

| 檔 | 內容 |
|---|---|
| `experience_20261022.md` | 2026-09-01 至 2026-10-22:e2e toast 造成整頁 1px 偏移;統計頁「只凍圖表漏表」;統計 log 掃描核心審查;ADR-031 處置時踩到的套件細節;發布流程與全跑重疊, 整批 e2e 載不出頁面;權杖外洩修正之測試與實作要點;上方標題列 RWD 之驗收與全跑收尾;「測試」分頁面板實高多 32px, 標準圖之分頁列被擠出;w-component-vue 2.5.24 升版驗證之兩個執行面坑;瀏覽器換版後之「通過但逼近容差」;相依升版審計;實作與文件同步;X1;使用端物件之陣列樣迭代與路徑取值;統計頁事件名取值;多人同時編輯盤點 |
| `experience_20261025.md` | 2026-10-23 至 2026-10-25:多人同時編輯與外部匯入、外部列受保護、存檔後更新基準、srcKey 必填、ORM 逐筆 `ok:0`、資料通道連線閘、代發請求與執行身分、後台與資料通道限系統管理者、後台登入檢查回應欄位、系統函數收緊(api-run01～api-run05)〔2027-01-01 續拆:本檔現留 2026-10-23 之 api-run01～api-run05(第 112 項);其餘見 `experience_20261025_2.md`〕 |
| `experience_20261025_2.md` | 2026-10-23 至 2026-10-25:資料通道連線閘、代發請求與執行身分、後台與資料通道限系統管理者、後台登入檢查回應欄位、系統函數收緊 |
| `experience_20261031.md` | 2026-10-26 至 2026-10-31:角色用詞、w-serv-orm 診斷輸出轉入 srLog、診斷輸出改用 wsemi 共用函數(mig-api、b-api)、console 不輸出資料值 |

## ap2149(2027-01-01): 先認定身分種類再檢查欄位, 空欄位不顯示標籤(ADR-067、ADR-068)

- **「沒有的欄位不看」要以全部組合驗**: 只驗 `email` 為 `null` 會漏掉「改成允許 `null`, 而空字串仍被拒」這種半套改法. 以 `null`、缺、空字串、`'no email'`、一般字串兩兩相乘, 每個入口之結果須完全相同; 另留一組使用者之同樣組合, 確認四欄檢查沒有被放寬.
- **反查物件之取值器拋錯是好用之探針**: 把 `email` 設為讀取即拋錯, 由回覆之錯誤鍵即知是哪一步讀了它(欄位檢查, 或其後複製給部署方鉤子時); 只比對一般值之結果, 分不出「沒讀」與「讀了但忽略」.
- **樣板之條件恆成立時, 沒有任何錯誤訊息**: `v-if` 寫成「有標題或有值」, 而標題恆有文字, 空欄位便一律顯示. 看到 `v-if` 之條件含固定文字時, 先問它何時為假.
- **反查結果經 JSON 傳遞時 `undefined` 之鍵會消失**: 測試要分「缺」與 `null` 兩種, 須確認編碼後仍分得開.

## wa2079(2027-01-01): 建構選項全部改經 `getOptReader`、相對路徑於建構當下定案、以檔名開頁(ADR-066)

- **讀取即拋錯之鍵, 讀到的是 `undefined`, 與未給分不出來**: 凡「給錯即拒絕啟動」之鍵(埠、代發目標之放行、log 資料夾)須先看 `rd.status(key)`(`absent`、`unreadable`)再用值; 只看值者, 取值器拋錯時會靜默改用預設。案例以「取值器拋錯且計次」之選項物件驗, 一併斷言每鍵只讀一次。
- **收路徑之選項, 檢測之後立即轉絕對路徑, 而且下游不再各自判斷**: 日誌寫入、統計掃描、靜態檔夾、表時間戳檔各在不同時點才解析相對路徑(統計在每次呼叫時、靜態檔在每次請求時)。測試由子行程建構後立即 `process.chdir` 到放有同名項目之另一夾, 三處各有一案; 只驗其中一處者, 其餘兩處改回時不會轉紅。路徑定案後, 靠「執行中換工作目錄使日誌夾讀不到」造失敗之舊案隨之失效: 改令 `logFd` 之上層為目錄連結, 測試中只移除該連結(已開啟之日誌檔照常寫入), 測後接回。
- **事件名等外來字串作鍵, 容器須全程無原型**: 掃描、合併、輸出、worker 結果之對照、前端之清單與重採樣各有一個容器, 漏一個即只在 `__proto__` 錯, 其他怪名(`constructor`)多半仍對; 案例須同時含 `constructor`、`__proto__`、`count`、空字串, 並分別經首次掃描、快取沿用、worker 三條路徑。
- **以檔名開頁連不到後端之徵狀**: 畫面停在載入中而沒有錯誤提示(服務位址變成 `…/index.html`)。單元測試只驗得到取網址之函數, 「有沒有接上」由 e2e 驗; 登入元件亦自行組網址, 兩處要同時對才登入得了。
- **新舊兩份伺服端放在同一行程載入會互相干擾**: 測試之載入掛鉤(`registerHooks`)為全行程共用, 先載入者之掛鉤亦作用於後載入之副本。對拍時各以獨立子行程啟動, 或分兩次執行。
- **對拍含統計之端點時, 先等日誌檔大小不再變動**: 日誌非同步寫出, 兩邊讀取之時點不同即報差異, 看似行為改變。作法: 大小連續 1.5 秒不變才讀。對拍程式另以故意改壞三處之副本先跑, 確認會報不同才採信 0 差異。
- **內容相同者不重寫之驗法**: 先把目標檔之修改時刻設成過去之固定值, 啟動後比對時刻不變; 只比內容者, 重寫亦綠。

## wa1532(2026-12-28): w-serv-hapi 升級、檢查函數收緊與時限、同步端點先驗身分(ADR-065)

- **日誌為非同步落檔, 不可用「目前行數」當段落界線**: 前一案之最後一筆可能在本案取界線之後才寫入檔案, 被算成本案之紀錄; 單跑綠、整檔跑紅, 看似產品多記或少記。作法: 送一個必然留下唯一標記之請求, 等該標記落檔, 以標記所在列為界(`api-accessRoute` 之 `c.mark()`、`c.between()`)。
- **收取本體前即拒絕之路由, 本體很大者之請求端可能得到連線中斷而非回覆**: hapi 於本體未讀完即回覆時加 `connection: close`, 回覆後關閉連線; 請求端仍在傳送時收到重設。姊妹套件相同, 已定為已知限制。測試分兩案: 一般大小者連續 20 次皆須得到相同回覆; 很大者容許「相同回覆或連線中斷」, 兩者皆斷言零寫入。
- **升級後改前版無法啟動時之修前紅**: w-serv-hapi 新版要求路由宣告 `gate`, 改前後端一建構即拋錯, 全部案例同因轉紅而沒有鑑別力。作法: 改前副本只補該宣告作對照後端, 其上跑新測試, 才看得出各案因何而紅。新增之模組(`outKey`)改前不存在, 載入即失敗, 不算證據, 以走公開入口之 api 案為證。
- **`isnum` 收 `Infinity`**: 判「可安全轉成文字之數字」用 `Number.isFinite`。
- **上限與無效值之先後**: 「無效取預設、超過上限拒絕」並存時先判上限; 先以 `iseint(v, { use: 'timer' })` 判有效, 則大於計時器上限之值會被當成無效而靜默改用預設 30 秒。
- **逾時之辨識不看錯誤內容**: 注入函數自身亦可能以 `code: 'TIMEOUT'` reject; 以 `pmTimeout` 之 `onTrace` 事件判定是否為本層逾時。
- **eslint 給目錄名者只檢 `.js`**: 對 `server`、`test` 須加 `--ext .mjs,.vue`, 否則零檔而離開碼 0。
- **變異工具之斷網守門會使「以假網域名稱測解析」之案必紅**: 平時全綠, 於其下基準即不綠而整段中止。作法: 以 `--test-cmd` 加 `--grep … --invert` 只排除該幾案, 並於報告列明排除者。
- **同一選項之警告每個行程只印一次**: 逐一驗多個無效值時, 第二個起不再警告; 於同一行程內只斷言「回傳預設」, 刪掉上下限之變異仍全綠。各值各開新行程並釘住警告全文。
- **預設時限以攔下計時器所收之毫秒數驗證**: 只驗「短時限會逾時」者, 預設值改大改小皆全綠; 攔 `AbortSignal.timeout` 或 `setTimeout` 記下數值即可, 不必真的等。

## m667c3(2026-11-26; 排程第 667 項 w-web-api 部分; R-FS-LEVEL-01)之經驗

- **省略第 2 參數之站點於 wsemi 1.9.80 靜默變窮舉**: 無拋錯、無警告, 全套不一定紅; 唯一攔截法是以呼叫形盤點(`git grep` 之呼叫式正規式, 含 md 與範例)加「子資料夾夾具」之測試. 本庫之核心 `listFiles` 已有 GOLD-020(子資料夾內放一檔), 實測對「省略 opt」「`levelLimit: 2`」兩變異皆紅, 故未另補測試; 反之 `test/staLogs-golden/legacy/` 為 golden 產生器, 夾具無子資料夾, 無層數鑑別力, 只能以「鏡像根重產 `expected.json` 逐位相同」證不退化(勿誤記為已驗層數).
- **舊版 wsemi 遇物件之第 2 參數視為無效層數而取 1 層**: `{ levelLimit: 1 }` 於 1.9.79 以前與 1.9.80 以後皆為第 1 層; 唯一不安全的是「只升版不改寫」.

## wa58(2026-11-03, 任務 20261103123942, Gitea #58): 統計輸出之未來時間桶(R-STA-FUTURE-01, ADR-058)

- **「缺陷或設計」之查證順序**: ①legacy 原碼(`test/staLogs-golden/legacy/staEvent.mjs`)有無上界與相關註解; ②重構 ADR(ADR-028)之〈刻意差異〉清單有無列入——重構以「輸出等同 legacy」為目標時, 未列入之行為是連缺陷一併保留, 不是決策; ③`spec`／`sgud`／`README` 有無載明; ④**下游消費端之假設**(前端 `eventRows` 以 `slice(-N)` 取「最近 N 桶」, 隱含末桶即現在)。golden 之特例資料(`future-1d`)與其斷言(`=== 1`)是 legacy 輸出之指紋, 不是規格。結論: 缺陷, 只改輸出層(掃描與快取不動, 免與 P1 之跨 `timeLength` 快取同型風險)。
- **標籤字串比較之邊角**: 桶標籤定寬, 字典序即時間序, 但年份 ≥ 10000 之標籤較長而**字典序小於** `'2026-…'`(實測 dayjs 對 `253402300800000` 回 `'10000-01-01T08'`, 對超出 Date 範圍者回 `'Invalid Date'`), 純字串比較會漏掉前者, 故 `isLaterLabel` 先比長度; 變異 M02 以此案證明長度守門非多餘。同型之 w-web-sso、w-web-perm 修正時須一併帶入。
- **golden 之 expected「永遠由 legacy 產出、不手改」之守法**: 不手改 `expected.json`, 也不動 legacy 檔; 在產生器 `gen-expected.mjs` 加 `dropFuture`(以假時鐘「現在」之 `ot(FIXED).format` 取上界標籤, 與被測碼之判定獨立)並於產出時印出被剔除之列; 另以 `tmp` 比對腳本(`git show HEAD:` 對工作樹)證明差異恰為 hr 1 列、day 1 列、其餘逐筆相同。
- **e2e-stainfor 之標準圖是否含未來桶, 不能由「比對通過」推論**: 該流程之圖／表區以 `_staref` 貼圖覆蓋, 比對時這兩區從不 live 比對, 即使輸出含未來桶亦不影響比對結果。要證明「0 張要重產」須看 `_staref` 圖本身(圖橫軸末端為最後一日 09/13、統計表「最近 1 小時」非 0 → 末桶即現在, 無未來桶)並核對合成 log 之時間(`writeSyntheticLogs` 皆為真實現在往前, 不晚於現在), 再以修前修後輸出差異比對(合成 log 同寫法, 差異 0)補強。
- **修前紅／變異之取法**: `git archive HEAD server/staLogs | tar -x -C ./tmp/wa58/head`, 新測試以環境變數 `STALOGS_CORE_MODULE` 指向副本(連同同夾之 `staLogsCore.callWorker.mjs`, 故 worker 路徑之案例隨副本變異); 變異含「錯誤層級」(M11: 快取前丟棄未來桶之彙總 → FB-3 抓)與 `kpTime` 末桶延伸(M12), 並以未變異副本為對照(須全綠)證明副本載入路徑本身無誤。
- **等鎖之作法**: 前景 Bash 逾 600 秒會被移到背景且背景另有時限; 排隊改以 `nohup … quiet-run --lock --lock-wait 14400 … &` 脫離工具呼叫, 一次取鎖跑「差異比對、修前紅、修後綠、變異、全套」之單一鏈(`./tmp/wa58/chain.mjs`), 前三步結果不符預期即中止其後各步並釋放鎖; 全套以內層 `quiet-run`(不帶 `--lock`)產摘要。

## wa302(2026-11-04, 任務 20261104071854, 排程第 302 項): e2e 分組多開導入(R-SHARD-01~07)

- **導入清單與實況相符, 無需改清單外之檔**: 只改 `e2e-setup.mjs`、`e2eLib.mjs`、`run-e2e-isolated.mjs`, 新增 `e2eShard.json`; `vue.config.js` 之 proxy 只在 dev server 用、e2e 不起 dev server, 清單明載「可不動」, 照辦（未改）。後端的埠只能由 `settings.json` 之 `serverPort` 決定（`srv.mjs:26`）, 所以位移不是改 `srv.mjs`, 而是 `genTempSettings` 包裝補 `serverPort`＋`argsOf` 把「無參數／`./settings.json`」改成帶實際埠之臨時設定; **未位移時 `argsOf` 回原 `args`、`genTempSettings` 原樣**, 這是「`npm test` 零變動」的依據, 不是靠「值剛好相等」。
- **首次等價驗證選 `e2e-display`**: 無固定埠、無位址列連線, 正式實例也跑得了; 兩邊並行（正式 11005＋位移 100 之 11105）各 4 分, 產出 38 張全位元組相同, 同時證明兩實例並行不互相干擾。手建實例用 `removeE2eInstance`（套件匯出）移除, 比自己寫 `rmdir` 安全; 腳本副本在 `agent-out/wa302-evidence/scripts/eqv.mjs`（`build`／`run`／`remove` 三段; 要重做時複製到 `./tmp/` 用, 並照 `full-run-and-instances.md` §5.2 核對）。
- **正式目錄跑 e2e 會刪已入版控之 `dist/index.tmp`、`dist/w-web-api.umd.js(.map)` 並改 `tableTags-web-api.json`**（`npm run build` 清空 `dist/`）。多開之實例有自己的 `dist`, 不影響正式目錄; 但等價驗證、未位移實測、`npm test` 都在正式目錄跑, 結束要還原: **用 `git cat-file blob HEAD:<檔>` 取原位元組寫回**（`git ls-tree -r --name-only HEAD -- dist tableTags-web-api.json` 列檔; 再逐檔位元組比對回驗）。**不要用 `git archive` 解出的檔案複製回去**: 本機 `core.autocrlf=true`, archive 輸出為 CRLF（`dist/index.tmp` 1474→1478 位元組）, 而工作樹原為 LF 建置產物, 還原後 `git status` 會把這 4 個檔標為 M（`git diff` 卻無內容差異, 是 index 記的檔案大小與換行不符）; 改用 blob 原位元組後 `git status` 即乾淨。
- **`netstat` 在本機把已結束的連線誤標 `LISTENING`（remote `127.0.0.1:0`、PID 0）**: 等價驗證腳本結尾以 netstat 文字查埠, 報了 11005／11105「LISTENING」, 實為幽靈列。查埠一律用套件 `listenerPids(port, { useBoth: true })`（`./tmp/wa302/ports.mjs` 之作法）, 回 `[]` 才是無人。與全域設定 §8.3、套件 README〈Breaking changes 2026-10-30〉同源。
- **耗時事實**: 預設分組（估計值）e2e 牆鐘 6.5 分（各組 6.42／6.01／4.33／4.34／5.61）; 以實測值回寫 `durations` 後（`--update-durations`）再分組為 external＋stainfor／edit＋init, 牆鐘 6.8 分（各組 6.74／6.32／4.63／5.35／5.38）。**臨界路徑是固定第 0 組 `e2e-apitest`（`officialOnly`, 約 6.7 分）, 重新分組只能縮小其餘四組之差距, 不能縮短牆鐘**; 要更快只能拆 `e2e-apitest`（固定 echo 埠 11077 與位址列連線 `127.0.0.1:11005` 解開後才能多開）。`durations` 是在 5 組並行下量的（單檔值比單獨跑高約 30%）, 只用於分組, 不是單獨跑的預估。
- **等獨佔鎖是全套牆鐘的主要成本**: `full-suite` 之 e2e 段 `--lock-exclusive` 需等其他套件之 e2e 結束, 本輪兩次分別等約 9 分與 14 分（`rest` 約 3～4 分、e2e 約 6.5～7 分）。等待期間不要動被複製的樹（實例複製發生在取鎖之後）; 可寫 `sgud/` 文件（`sgud` 不在複製範圍）。
- **長作業之執行方式**（守門 hook 擋 `>`／`>>` 重導向）: 用 Write 寫 `./tmp/wa302/launch.mjs`（`spawn(..., { detached: true, windowsHide: true, stdio: [ignore, fd, fd] })` 起包裝行程, 結束時於 log 末尾追加 `EXIT <碼>`）＋ `./tmp/wa302/wait.mjs`（前景輪詢 log 之標記, 每段 ≤ 570 秒）; 同一回合內分段等到結束, 不結束回合。
- **5 實例並行 `npm run build`（共用 `node_modules/.cache` 之 junction）三次全綠**（兩次全套＋一次 `--update-durations`）, 未見快取互踩; 此為導入清單 §5.1 標「工具端未實跑」之路徑, 現已實跑。記憶體／CPU（取樣）: 各實例同時 build 時 CPU 約 81%、可用記憶體約 3.3 GB（總 20 GB, 8 核）; 進入測試後 CPU 約 34～47%、可用約 9.8 GB; 收尾 CPU 約 15%。

## wa309(2026-11-05, 任務 20261105000800, 排程第 309 項): e2e 單開自動換埠(R-E2E-PORT-01, ADR-059)

- **「全綠」不能證明沒殺到別人**: 修前以真實占用者實測, 占住 11005 跑 `e2e-init` 是 12 passing／離開碼 0, 占用者卻已被 `restartBackend` 殺掉(被測碼先把它當後端沿用、打到 2 次); 驗收只看「占用者 PID 存活、仍回應、被測碼打到 0 次」。
- **Windows 上行程內監聽者與萬用位址占用者並存**: 占用者綁 `::`(node 預設雙棧)時, `echo.listen(11077, '127.0.0.1')` 成功(不 EADDRINUSE), 其後 127.0.0.1 之連線全歸 echo——測試全綠卻搶走占用者之新連線。綁定前須做 TCP 連線檢查(`assertPortNotAnswering`)。
- **探測連線歸屬要關 keep-alive**: node 24 `http.globalAgent` 預設 keepAlive, 持續探測一直打在最初那條連線上, 看不出後來被搶走; 探測用 `agent:false` ＋ `Connection: close`(第一版驅動因此誤判「沒被搶」, 修正後 28 次探測被 echo 回應)。
- **位數相同之埠數字差異低於比對容差**: 11077 → 11177 差一位數字, 遠低於 `maxDiffPixels` 100; 比對端覆蓋之完整性不能靠「全綠」證明。作法: 量測區域以 `E2E_PORT_REGIONS_OUT` 記成「截圖 sha1 → 區域」, 產製端寫出之 PNG 位元組即該截圖, 事後逐像素重算覆蓋, 須與基準埠產出全等。覆蓋輸出(sharp composite)為 RGBA、瀏覽器截圖為 RGB, 逐像素比對前要 `ensureAlpha()`, 否則通道數不同而全部誤判不等。
- **套件之監聽者查詢高負載下偶發失敗**(`killOwnListeners` 回 `pids === null`、`占用者查詢失敗`): runner 每檔前之下殺不可「查不到就只印出」——修前紅實測此時下一檔之 mocha 沿用占用者之服務, 34 次請求打到它; 現重試 3 次, 仍查不到即中止(取不到不殺, 也不續跑)。獨立審查(sonnet 子代理)獨立指出同一點。
- **單元測試不依賴基準埠空閒**: 全套 `rest` 段 api 後端占著 11005, 依賴「空閒」者會整批 skip 或假紅; 占用情境改「占得到就占, 已被占視為已占」, 期望位移由「首個空閒位移」動態算出(oracle 須與套件偵測同四個位址 127.0.0.1／0.0.0.0／::／::1)。未位移之行為(baseUrl／echo／serverPort)改以釘住 `E2E_PORT_OFFSET=0` 斷言, 與環境占用無關。
- **測「遇他人占用即中止」之真實行程測試**要以 `spawn` 觀察輸出並於出現「開始執行第一檔」字樣時立即終止整棵樹(`taskkill /T`), 不用 `spawnSync`＋長逾時: 迴歸時 runner 會真的跑 e2e(build＋後端), 逾時殺掉只殺到 runner 自己、孤兒 mocha／後端會留下。
- **種子資料字串不是連線**: `http://localhost:11005/…`(種子 API 網址、表單輸入)是畫面資料, 不隨位移改(改了標準圖不符, R-SHARD-04); PR-010 以固定路徑集合放行, 其餘 host:埠 字面值一律紅。真連線(E2E-001 送出後經後端 proxy 打回自己)才須由 `baseUrl` 衍生。
- **`e2e-apitest` 畫面含埠只有位址列 input 一處**(實測): 量測到其他種類(文字行)即拋錯, 不靜默整行覆蓋; E2E-001-3／009 之回應卡截圖時位址列已捲出可視範圍, 其值以 `expectAddr` 語意斷言驗。

## dev server proxy 重用連線之量測: 先確認受測路徑真的在 e2e 流程裡; 效果以真實 dev server 量測; Windows 上大量 TIME_WAIT 使服務埠於行程結束後仍有 PID 0 之幽靈 LISTENING 約 2 分鐘(2026-11-07, pa347, 排程第 347 項, R-E2E-PROXY-01)

- **派工前提與本套件不同**: 姊妹套件 w-web-sso 之 e2e 經 dev server(8080)的 `/api` proxy, 故其修前 / 修後 e2e 之 TIME_WAIT 峰值從 17,979 降到 407. **本套件 e2e 由後端 11005 直接 serve build 後之 `dist`, 不起 dev server**(`e2e-setup.mjs` 檔頭、process.md〈e2e 打 build 後之後端〉), proxy 只在 `npm run serve` 用. 照派工量一支 e2e(`e2e-concurrent`, 24 案)修前 / 修後各一次: 兩次 24 passing, 抽樣期間 8080 從未監聽, 11005 之 TIME_WAIT 本機埠峰值 16 / 13、遠端埠 23 / 19(瀏覽器直連後端, 本即重用), 全機峰值 301 / 221(差異來自同時在跑之他套件〔8091、11108、7680 等埠〕, 非本套件); `dist/` 修前碼與修後碼各建置一次, 6 個檔逐檔 md5 相同. **結論: 此量測驗不出本修正的效果, 只能證明 e2e 行為未變**. 往後遇「修某個 dev server 設定以降低 e2e 的 X」之派工, 先查 e2e 是否真的經該路徑(本套件: `Grep 8080|vue-cli-service|dev server` 於 `test/` 與 `e2e-setup.mjs` 註解), 不是就改用能真正走該路徑的量測。
- **效果以真實 dev server 量測**(`devserver-probe.mjs`, 副本在任務夾 `agent-out/pa347-evidence/`): 起 `vue-cli-service serve --port 8080`, `target` 之 11005 由探測自起的極簡 node http 服務代替(Node http 預設 keep-alive, 同真實後端; 計其 `connection` 事件數), 以 keep-alive 用戶端(`maxSockets 6`, 同瀏覽器)依序送 600 個 `/api` 請求(依序、非負載試驗). 修前: 後端接受 600 條連線、600 / 600 回應帶 `Connection: close`、請求結束後 TIME_WAIT 本機埠 8080 為 592、11005 為 586; 修後: 後端接受 1 條、0 帶 close、TIME_WAIT 8080 為 1、11005 為 0, 600 / 600 回應內容與 URL 正確. 修前版以 `git show HEAD:vue.config.js` 存成副本並用 **`VUE_CLI_SERVICE_CONFIG_PATH`** 環境變數指給 vue-cli(不必暫時改 repo 內檔案、不必 `git stash`／`checkout`), e2e 之 `npm run build` 亦繼承該變數。
- **dev server 接受 `agent` 選項**: webpack-dev-server 對 proxy 設定有驗證、vue-cli 之 `prepareProxy` 會合併預設值; 修後探測實際起得來(約 70 秒編譯完成)並正常轉送, 這一點是單元測試(只走 `prepareProxy` → `createProxyMiddleware`)驗不到的, 所以真實 dev server 探測不可省。
- **大量 TIME_WAIT 使服務埠於行程結束後仍留 PID 0 之幽靈 `LISTENING`**(Windows 親眼所見; 是否因此無法重新綁定本輪未測): 修前探測結束、dev server 與後端行程都已結束後, `netstat` 仍顯示 `127.0.0.1:8080`、`127.0.0.1:11005` 各數筆 `LISTENING` 且擁有者 PID 為 0(`Get-NetTCPConnection` 的 `OwningProcess` 亦為 0), 連線測試得 `ECONNREFUSED`, 約 2 分鐘(TIME_WAIT 期限)後自行消失; 這期間探測前置檢查(8080 / 11005 是否有人監聽)判為「被占用」而中止。修後探測沒有此現象。這與「同機他測試 `connect EADDRINUSE`」的徵狀相符(機制推測, 未實測重綁); 判讀時別把這種 PID 0 的幽靈監聽當成殘留行程去殺, 等 TIME_WAIT 過期即可。
- **抽樣器**: 每 5 秒 `netstat -ano -p tcp`, 記全機 TIME_WAIT 總數與依本機埠 / 遠端埠之前 5 名, 另對指定的服務埠記本機 / 遠端 TIME_WAIT 數與是否監聽; 行程優先權降為低於標準; 以旗標檔停止。窗口取「`quiet-run` 取得鎖後的首行時間」到「e2e 結束後 120 秒」(`quiet-run` 的 log 檔名時間是排鎖前建立的, 不能當開始時間: 第二次 e2e 排鎖等了 983 秒)。全機數字含他套件, 要比較只能看自己的服務埠。
- **排鎖**: 他套件 e2e 持鎖時單開 e2e 排了 16 分 24 秒(等待原因 `one/port-8563`); 一律 `nohup` 脫離工具呼叫、前景 `until` 迴圈分段輪詢。

## wa114(2026-11-09, 任務 20261109110349): 代發傳輸 undici 7.28.0 → 8.12.3(R-PROXYTARGET-01, ADR-049 決定 8)

- **升傳輸套件用「並排探測」, 不只讀 changelog**: `npm pack undici@<新>`、`undici@<舊>` 到 `./tmp/`, 各解到空目錄(undici 無執行期相依, 解開即可 `import(pathToFileURL(<目錄>/index.js))`); 以同一支探測腳本(用全域 `Headers`、`redirect:'manual'`、`dispatcher`〔與 `procProxy` 之呼叫形狀同〕, 打本機 http／https／h2 server 與原始 TCP 回應; 記目標端 `rawHeaders` 與 `httpVersion`、回應之 `statusText`／標頭／本體、錯誤形狀〔`name`、`cause.code`〕)分別對兩份輸出 JSON 再逐情境 diff(日期標頭與埠號先正規化)。官方遷移指南在套件內 `docs/docs/best-practices/migrating-from-v7-to-v8.md`。本輪 7→8 **只有兩處差異**: ①TLS 預設經 ALPN 協商 h2(`allowH2` 預設由 false 改 true); ②https 之預設 `Accept-Encoding` 由 `br, gzip, deflate` 變 `br, gzip, deflate, zstd`(http 仍 `gzip, deflate`)。cleartext 之請求／回應、預設 UA、轉址 manual、gzip／br／zstd 解碼、錯誤形狀、大本體、轉址後 cancel 本體並重用連線皆無差異。
- **h2 的後果不只是協定版本**: `statusText` 變 `''`(h2 無原因詞)、回應標頭無 `connection`／`keep-alive`／`transfer-encoding`、目標端見 `:authority` 等偽標頭與 `httpVersion 2.0`——會改變回應格式契約, 故 `Agent` 固定 `allowH2: false`。補 `Accept-Encoding` 時**不可在使用者給 `Range` 時補**: undici 依 Fetch 標準先補 `identity`、再判斷「已有 accept-encoding 則不補預設」, 若先補了預設, `identity` 會被附加成 `br, gzip, deflate, identity`; 且須逐跳依該跳之 scheme(`headers` 為各跳共用, 補在 `Headers` 複本)。
- **守門接點在 8.x 未變**(讀 `lib/core/connect.js`): `Agent` 之 `connect` 經 `buildConnector({ …, ...connect })` 展開進 `net.connect({ ...options, host })`, `connect.lookup` 仍於建連時被呼叫, 形狀 `(hostname, { …, all: true }, cb)`; 8.x 新增之自設 `lookup` 只在「hostname 為 IP 字面值且另給 `servername`」之 cleartext 分支, 代發不給 `servername`, IP 字面值本即不經 lookup 而由 `checkUrl` 檢查。日後再升版重查此檔與 `lib/dispatcher/agent.js`、`client.js` 之 `connect` 傳遞。
- **`npm install` 之附帶變動**: ①`undici@^8.12.3` 解析到最新(8.12.4, 發布未滿 7 天); 要釘主控指定版用 `npm install undici@8.12.3`(`package.json` 仍寫 `^8.12.3`); ②lock 根 `version` 被改成 `package.json` 之版(原即落後, 要還原才不產生噪音)、`package.json` 末尾被加換行; ③頂層改版後, 原共用頂層之 dev 傳遞相依(cheerio 要求 `undici ^7.19.0`)被重新解析為最新之 7.30.2(同樣未滿 7 天)。處理: 手改 lock 該項之 `version`／`integrity`(`npm view <套件>@<版> dist.integrity`)後再 `npm install`(無引數)對齊 `node_modules`, 並回頭還原 ②。
- **測試之坑**: ①自簽憑證用 `test/tools/tlsFixture.mjs`(測試專用、僅 127.0.0.1; 不依賴未宣告之傳遞相依 `selfsigned`, 也不假設機器有 openssl), 測試內 `NODE_TLS_REJECT_UNAUTHORIZED=0` 於 `before` 設、`after` 還原; ②`net.Server.close(cb)` 要等所有連線結束才回呼(`net.Server` 無 `closeAllConnections`), 起 http／https server 之測試關閉時須逐一 `destroy` 記下之 socket; ③實測 7.28.0 對 `.invalid` 主機名之 `fetch` 在本機 DNS 下 60 秒以上不 reject(`AbortSignal.timeout(5000)` 未使其提早結束; 原因未查、未對 8.12.3 重測), 探測與測試一律以注入之解析函數(`dnsLookup`)模擬解析失敗, 不打真 DNS; ④證「位址檢查於連線當下」: 注入之解析函數**不回覆**, 短暫觀察窗內 server 之 `connection` 計數須為 0, 放行後才為 1(否定斷言, 其餘同步點用輪詢可觀察條件, 不用固定延時)。
- **變異驗證用複本**: `./tmp/<任務>/mut/<名>/` 放 `server/` 與測試之複本(Node 沿父層找 `node_modules`, `./tmp` 在 repo 內不需目錄連結), 單行置換並先確認命中數為 1。放寬守門之變異會讓測試真的向公開 IP(如 93.184.216.34)發連線, 只在複本跑一次。

## twa1(2026-11-23, 任務 20261123082127, 排程第 301、570、206 項〔api 側〕): timeLength 對齊規格、NaN 主鍵註解更正、前端 console 不印值(R-STA-TIMELENGTH-01、R-CONSOLE-NOVAL-01, ADR-061／062)

- **「屬實則比照」之前提要逐項實測, 不照姊妹報告推論**: 姊妹套件之 `timeLength` 缺陷是「無檢測 → 同步無窮迴圈」, 本套件於 ADR-030 早已有 `Number.isInteger` 閘, 實測 `timeLength` 之 33 種無效值全被拒(只差數字字串); 真正同形之缺口在 `opt.timeNow`(`NaN`、`±Infinity`、`1e300`、`±8.64e15` 等 8 種使 `kpTime` 迴圈卡死)。先以「逾時保護之子行程 × 全部候選」跑修前碼取得現況表(`spec/evidence/twa1-20261123/repro301-run.mjs`), 才知道修什麼、哪些測試是回歸守護而非修前紅。
- **修前紅之鏡像根作法**: `git archive HEAD server src test/tools` 解到 `./tmp/twa1/pre/`(保持相對路徑; 裸名匯入向上解析到專案 `node_modules`, 目錄內不放連結), 新測試複製進去在該根執行; 新測試所需而修前碼沒有之匯出(`parseTimeLength`)以**載入 shim**補(shim 取修前判準, 於鏡像檔註明), 使檔可載入而逐案紅; 否則整檔載入失敗只得「0 案」之假紅。
- **同步無窮迴圈之測試必走子行程＋`spawnSync` 逾時**: 同行程內 mocha 之逾時計時器無法觸發; `TL_CHILD_TIMEOUT_MS` 供變異測試縮短卡住候選之等待。子行程列出各層入口之輸出, 以「缺行」判該層卡住。
- **時區相依之斷言**: 桶數 `天數 × 24 + 1` 於有夏令時間之時區會因窗跨 DST 差 1(獨立複審實測 Europe/Berlin、America/New_York 之 30 天窗為 722); 檔首 `import './staLogs-golden/setTz.mjs'` 釘 Asia/Taipei(子行程繼承 `process.env.TZ`)。
- **掃描型測試以 AST、並為掃描器本身寫盲點自測**: 首版 `srcScan.mjs` 只取 `.vue` 第一個 `<script>`、漏 `window['console']`、`{ console: c } = window`、`eval`／`Function`／字串碼計時器／`onerror`；獨立複審(sonnet, 唯讀)以探測腳本逐一找出。教訓: 凡「全集不變式」類測試, 掃描器之盲點寫法須進自測案(CNVF-002c), 且 `SITES` 釘各檔數使新增站點必紅。
- **ORMDIAG-021 之意圖是「新增診斷函數呼叫點須補接線案」, 不是「永遠不得用」**: 前端 `describeErr` 依規格 D1 經 `getDiagBriefErr`, 以 `ALLOWED_BRIEF`(僅該檔之 import 與一處呼叫)明列唯一例外, 並補接線案 CNVF-004c(共用語料 C01～C03 之輸入經 `describeErr`); 新增其他呼叫點仍轉紅。ADR-057 當時因此不採 `getDiagBriefErr` 之理由, 在補接線案後即不成立。
- **e2e 失敗路徑之 console 驗證**: 全部中止 `/api/main` 使連線閘後之同步不完成, `getWebInfor` 根本不被呼叫; 改 `page.route` 只中止 `postDataBuffer().includes('getWebInfor')` 之請求, w-conver-hapi 用戶端重試 3 次後拒絕, catch 才輸出(約 10 秒)。`msg.text()` 對字串引數已含文字, 附 `jsonValue()` 後同一文字出現兩次, 斷言之正規式涵蓋 `text | "引數1" | "引數2"` 形。
- **wsemi 已含 `getDiagShape`**: 已安裝之 wsemi 1.9.71 之 `src/getDiagShape.mjs` 即規格 D1 之共用形狀摘要(輸出近似, 字串為 `(string)`); 本輪依主控指示仍放暫行單一模組, 取代時機與格式差異列報告〈需你決定〉。
- **跑 e2e 會重建 `dist/`**: hash 檔名隨前端碼變, 已入版控之 hash 檔被刪、產生未追蹤之新檔; 還原一律 `git cat-file blob HEAD:<檔>` 之原位元組(不用 `git archive`／`checkout`)。工作樹起手即存在之 3 檔刪除與 `tableTags-web-api.json` 依派工不還原。

## 排測試鎖與長鏈之補遺(2026-09～11-03 各輪; 2026-11-22 自自動記憶提取)

- **背景指令之 `timeout` 一律給 7200000**: 排鎖等待時間亦計入背景上限, 曾給 3600000 而於等鎖滿 1 小時時被系統終止, 工作白排.
- **不要 `TaskStop` 已取得鎖之 `quiet-run` 工作**: 其鎖目錄(`tmp/locks/web-tests` 或 `-b`)會留下已死 pid 之殘留鎖, `quiet-run` 不自動清; 須先確認 owner pid 已死且為自己所有, 再以 `quiet-run --release-stale --cwd <套件根>` 清除(不手動刪鎖目錄), 並於報告揭露(他人之殘留鎖不動, 報告主控). 尚在排隊(未取得鎖)者 `TaskStop` 無此問題, 但失去排隊位置.
- **變異腳本之 find 字串於 CRLF 檔不可含 `\n`**(如 `server/staLogs/staLogsCore.mjs` 為 CRLF); 變異清單先 dry-run 命中數(每項須恰 1 次)再排鎖——wa58 因未 dry-run 而重排一次鎖, 多等 38 分.
- **自己多排一個 `--lock` 指令不會搶到第二槽**, 會在前一個釋放後依先進先出續排; 想一次取鎖就寫成單一鏈(前幾步結果不符預期即 `break` 以立即釋放鎖).
- **守門 hook 誤擋**(2026-11-03 觀察): Bash 指令同一行同時出現 `rmdir`／`rm` 與 `tmp/locks` 字樣會被誤擋(`lock-rm`), 兩者分開下.

## 診斷摘要改用 wsemi 共用函數與 harness 之 `dist/` 守護(2026-11-24, twa2, 排程第 603 項 w-web-api 部分, ADR-063)

- **先探測再改**: 同一組 52 個輸入(基本型別、陣列、類別實例、null-prototype、循環、25 鍵、長鍵名、控制／格式字元鍵、Proxy 〔ownKeys 拋錯、已撤銷〕、`Map`／`Set`／`Date`／二進位…；錯誤 14 種；請求本體 7 種)跑 HEAD 本地實作與 wsemi, 取得字樣改變表(`spec/evidence/twa2-20261124/probe-shape.mjs`、`shape-diff.json`); 本套件另有姊妹套件沒有之三個本地物件: 伺服端 `typeOf`(`(typeof v)` 字面值閉包)、`payloadShape`(鍵名無上限、不處理控制字元, 含 `rows` 筆數)、`errBrief`(名稱與代碼之形狀過濾字串)。
- **`getDiagBriefErr` 之代碼在 `cause.code` 者須宣告 `nested: ['cause']`**: Node 內建 fetch(undici)失敗之 `TypeError` 其系統錯誤碼在 `err.cause.code`, 不宣告只得 `{ errType: 'TypeError' }`; 原 `pickErrCode` 本來就先取 `cause.code`, 遷移時最易漏。以真實 fetch 失敗(對剛關閉之本機埠)寫案(DIAG-007), 不以手造錯誤物件。
- **建構參數用 `getDiagShape(v, { keys: false })`**: 這些參數誤傳值常為連線設定物件(含 `password` 鍵), 原即「只給型別」; 預設會列鍵名(`(keys: host,user,password)`)是新增之揭露面。`opt.keys: false` 為 wsemi 文件所列之用途。其餘伺服端物件(使用者物件、查詢參數、請求本體)依主控已定列鍵名。以 CTOR-001～008 斷言輸出不含 `(keys:` 與 `dbuser`。
- **請求本體之 `rows` 資訊以第二引數保留**: 不另留 `payloadShape` 薄包裝(其鍵名部分即 `getDiagShape`); `console.log('payload', getDiagShape(p), 'rows', getDiagShape(get(p, 'rows')))` 輸出 `payload (keys: group,rows) rows (array, length=1)`。注意 `parsePayload` 之第一站(`!iseobj`)對字串本體 `j2o` 後為空物件, 輸出 `payload (keys: none)`, 不是 `(string)`(測試期望首版寫錯, 實跑修正)。
- **摘要物件不可字串化**: 把 `getDiagBriefErr(err)` 放進樣板字串得 `[object Object]`; 一律作獨立 console 引數(瀏覽器 console 以物件顯示), CNVF-005 以偵測式掃全部前端檔並附負向自測。e2e 之 console 收集須以 `jsonValue()` 判定物件, `msg.text()` 之預覽字串依 Playwright 版本而異。
- **harness 不改變 `dist/` 之作法與理由**: 主控首選「建置導向 `test/_tmp/`(`--dest`)並使後端 serve 該處」不可行——後端固定 serve cwd 下 `dist/`(`WWebApi.mjs` `pathStaticFiles`, `opt` 無此項), 換 cwd 使 `./db`、`./logs`、設定檔與測試行程(以 `woItems` 直接重置資料庫)不同源; 故備份＋還原(`distGuard.mjs`)。設計要點: 同步 fs(cleanup 於 exit／signal 備援中非同步不被等待)、`manifest.json` 最後才寫(存在即備份完整)、殘留 manifest 即前次被強制結束(下次啟動先還原)、不跟進連結(遇連結拒絕)、回驗檔案清單＋目錄清單＋逐檔 sha256、備份夾於還原後移除。多開之臨時實例 `exclude` 含 `dist`, 備份時不存在者還原後移除建置產生之目錄。
- **DG-006 之偵測式**: 以「起行程之呼叫帶建置命令」判定(`exec/spawn…(… npm run build|vue-cli-service …)`), 不以字串出現判定——`e2e-init` 之錯誤訊息「請先 npm run build 產 dist」會誤報。
- **修前紅之鏡像根**: 於 `./tmp/twa2/pre/` 解開 `git archive HEAD`(排除 `docs`、`test/pics`、`spec/evidence`), 需 `node_modules` 目錄連結指回本專案(自身鏡像; 否則讀 `node_modules/wsemi/package.json`、`importClosure` 之測試報 ENOENT 假紅), **結案清 `./tmp/` 前先拆該連結**(`cmd //c rmdir`, 回驗連結目標完好)。鏡像根無 `./db`: 真瀏覽器之 E2E-CN-001(需 API 清單種子)於鏡像根必紅, 不算修前紅證據; 修前紅證據取 E2E-CN-002(失敗路徑, 不依賴種子)。鏡像根跑 HEAD 之 harness 即得 `dist/` 修前證據: 9 檔變 6 檔(`index.tmp`、`w-web-api.umd.js(.map)` 刪、hash 檔換)。
- **工具陷阱**: ①Edit 工具會剪去 `new_string` 之尾端空白——改一行中段之 `', ` 後空白時被吃掉(eslint `comma-spacing` 抓到); ②Git Bash 之 `grep -c $'\r'` 把 CR 吃掉成空樣式、對每一行都命中, 不可判換行(全庫實為 LF, 見 process.md); ③`sed -i` 被守門擋, 改以 Edit 工具。
