//路由與檢查函數之把關(真後端; 規則帳本 R-ACCESS-01、R-CHECK-01、R-SYNC-PREAUTH-01、R-OUTKEY-01; spec/設計要點與取捨.md ADR-065; 跨套件規格〈服務端之檢測原則〉D1、D3、D5、D6)
//
//規格句:
//  AR-1 執行中伺服器之全部路由, 恰為授權對照表(test/tools/accessTable.mjs)所列者; 資料通道可呼叫之函數亦同
//  AR-2 啟動時產生 index.html 失敗者記 srLog(event 'boot-genEntry'), 服務照常
//  AR-3 部署方之檢查函數 verifyClientUser、verifyAppUser、opt.isAllowTarget 只有恰為 true 才通過; 回傳非布林者一律拒絕並記一筆警告(只記型別, 不記值); 回傳 false 為一般之否決, 不記警告
//  AR-4 檢查函數(含 getUserByToken)之每次呼叫有時限 opt.checkTimeoutMs, 逾時視同失敗並記警告; 其後恢復正常者照常服務
//  AR-5 POST /syncAndReplaceTabs 於收取請求本體之前驗證呼叫者, 未通過者不必送完本體即得到回覆; 回覆與先前相同(HTTP 200、{ state:'error', msg:<語系鍵> }); 通過者照常; 處理函數內再驗一次.
//       未通過者之本體不收取(D3), 回覆後即關閉連線, 故本體很大而仍在傳送者可能只看到連線中斷; 兩種結果皆零寫入, 服務照常
//  AR-6 非預期之錯誤對外一律為 anUnexpectedErrorOccurred, 原文不外送; srLog 只記摘要
//
//輸入空間:
//  AR-3 檢查結果 {true, false, 非布林 9 種} × 站點 {/api/getUserByToken, /api/getApisList, 資料通道連線閘, /syncAndReplaceTabs, 代發請求}
//  AR-4 不落定之函數 {getUserByToken, verifyClientUser, verifyAppUser, isAllowTarget} × 站點 {/api/getUserByToken, /api/getApisList, 資料通道, /syncAndReplaceTabs, 代發請求}
//  AR-5 呼叫者 {無 token, 無效 token, 一般使用者, 部署方否決} × 本體 {未送完, 一般大小而一次送完, 很大而一次送完}; 通過者 {送完, 本體收取期間轉為不通過}
//  AR-6 出口 {hapi 路由, 資料通道函數}
//  刻意不測: 框架通訊路由(/api/main 等)之先驗證後收本體(由 w-conver-hapi 自測); 預設 10000 之實際等待(值由 unit-wwebapi-opt 釘住, 不實際等 10 秒)
//跑法(需測試鎖): npx mocha test/api-accessRoute.test.mjs --timeout 180000
import assert from 'assert/strict'
import fs from 'fs'
import http from 'http'
import path from 'path'
import { ROUTES, FRAMEWORK_ROUTES, FUNCS, TABLE_FUNCS, SYS_FUNCS_PUBLIC } from './tools/accessTable.mjs'
import { startApiServer, readLogs, waitLogs, sleep } from './tools/apiHarness.mjs'


let PORT = 8574 //與 api-logLeak、api-ormDiag* 等同埠循序(--no-parallel)
//NON_BOOL: 非布林之回傳(名稱見 apiServerChild.mjs 之 KINDS)與警告所記之型別
let NON_BOOL = [['one', 'number'], ['zero', 'number'], ['strTrue', 'string'], ['strY', 'string'], ['strEmpty', 'string'], ['obj', 'object'], ['arr', 'array'], ['null', 'null'], ['undefined', 'undefined']]
let WAIT_MS = 15000 //等候單一回應之上限(只為防懸置)
//CLOSED_CODES: 回覆後連線即關閉, 仍在傳送本體之請求端所見之錯誤代碼
let CLOSED_CODES = ['ECONNRESET', 'EPIPE', 'ECONNABORTED', 'UND_ERR_SOCKET']
let KEYS_LOG = ['level', 'time', 'pid', 'hostname'] //srLog 每行固有之欄位


//getJson: 取回應並解析; 逾 WAIT_MS 未回者中止並拋錯
let getJson = async (url, init = {}) => {
    let r = await fetch(url, { ...init, signal: AbortSignal.timeout(WAIT_MS) })
    return { status: r.status, body: await r.json() }
}


//withLimit: 逾 WAIT_MS 未落定者拋錯
let withLimit = async (pm) => {
    let timer = null
    try {
        return await Promise.race([pm, new Promise((resolve, reject) => {
            timer = setTimeout(() => reject(new Error(`${WAIT_MS} ms 內未得到回應`)), WAIT_MS)
        })])
    }
    finally {
        clearTimeout(timer)
    }
}


//openPost: 以 node:http 開一個 POST, 只送標頭與本體之前段; 回 { res: Promise<{ status, body }>, finish(rest), close }
let openPost = (url, length, head) => {
    let req = null
    let res = new Promise((resolve, reject) => {
        req = http.request(url, { method: 'POST', agent: false, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': length } }, (r) => {
            let bs = []
            r.on('data', (b) => bs.push(b))
            r.on('end', () => resolve({ status: r.statusCode, body: JSON.parse(Buffer.concat(bs).toString('utf8')) }))
        })
        req.on('error', reject) //已得到回應者, 其後之連線關閉不影響已 resolve 之結果
        req.write(head)
    })
    res.catch(() => {}) //測試中途失敗而未等候者, 不成為未處理之拒絕
    return {
        res: () => withLimit(res),
        finish: (rest) => req.end(rest),
        close: () => req.destroy(),
    }
}


//mkClient: 對一個後端之各站點呼叫, 一律回 { ok, msg }(msg 非字串者為 '')
let mkClient = (S) => {
    let nMark = 0
    let bodyOf = (group, n = 1) => JSON.stringify({ group, rows: Array.from({ length: n }, (v, i) => ({ srcKey: `${group}-${i}`, name: `${group}-n${i}`, url: `http://x/${group}/${i}` })) })
    let urlSync = (token) => `${S.base}/syncAndReplaceTabs?${token === null ? '' : `token=${token}&`}keyTable=apis`
    let postSync = (token, body) => getJson(urlSync(token), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
    let toOut = (r) => ({ ok: r.body.state === 'success', msg: typeof r.body.msg === 'string' ? r.body.msg : '' })
    let toRpc = async (func, args = []) => {
        let r = await withLimit(S.fun('sys', func, args))
        return { ok: r.ok, msg: typeof r.msg === 'string' ? r.msg : '', raw: r.msg }
    }
    return {
        bodyOf,
        urlSync,
        postSync,
        toRpc,
        login: async () => toOut(await getJson(`${S.base}/api/getUserByToken?token=sys`)),
        list: async () => toOut(await getJson(`${S.base}/api/getApisList?token=sys`)),
        channel: async () => {
            let r = await toRpc('getWebInfor')
            return { ok: r.ok, msg: r.msg }
        },
        sync: async (group) => toOut(await postSync('sys', bodyOf(group))),
        //代發目標為本後端自己之公開頁面路由(未帶 token, 必得 HTTP 200), 不連外
        proxy: async () => {
            let r = await toRpc('proxyRequest', [{ method: 'GET', url: `${S.base}/api/getApisList` }])
            return { ok: r.ok && r.raw.status === 200, msg: r.msg }
        },
        //mark: 寫入一筆只有本次才有之記錄(代發請求之標頭值不合法, 不送出)並等它落檔, 回其後第一行之序號; 日誌為非同步寫入, 以此界定「之前之記錄皆已落檔」, 前一案晚到之記錄不算入本案
        mark: async () => {
            nMark++
            let header = `x-mark-${nMark}`
            let r = await toRpc('proxyRequest', [{ method: 'GET', url: `${S.base}/api/getApisList`, headers: { [header]: 'a\nb' } }])
            assert.deepEqual([r.ok, r.msg], [false, 'errProxyRequestFailed'])
            let lines = await waitLogs(S.cwd, (ls) => ls.some((l) => JSON.parse(l).header === header))
            let i = lines.findIndex((l) => JSON.parse(l).header === header)
            assert.ok(i >= 0, `標記 ${header} 應已落檔`)
            return i + 1
        },
        //between: 兩標記間之記錄(不含後一標記)
        between: (n0, n1) => readLogs(S.cwd).slice(n0, n1 - 1).map((l) => JSON.parse(l)),
        //waitLog: 等到第 n0 行以後有符合者, 回 { line: 首筆符合者, lines: 第 n0 行以後之全部 }
        waitLog: async (pred, n0 = 0) => {
            let lines = (await waitLogs(S.cwd, (ls) => ls.slice(n0).some((l) => pred(JSON.parse(l))))).slice(n0).map((l) => JSON.parse(l))
            let line = lines.find(pred)
            assert.ok(line, `srLog 應有符合之記錄, 實得事件 ${JSON.stringify(lines.map((o) => o.event))}`)
            return { line, lines }
        },
    }
}


describe('api-accessRoute (路由與檢查函數之把關; R-ACCESS-01、R-CHECK-01、R-SYNC-PREAUTH-01、R-OUTKEY-01)', function() {
    this.timeout(180000)

    describe('一般設定', function() {

        let S = null
        let c = null
        let namesOf = async (group) => (await S.list()).filter((v) => v.group === group).map((v) => v.name).sort()

        before(async function() {
            this.timeout(120000)
            S = await startApiServer({ name: 'api-accessRoute', port: PORT, opt: { useAllowTarget: true, proxyAllowInternal: 'y' } })
            c = mkClient(S)
        })

        afterEach(async function() {
            await S.setHook({})
        })

        after(async function() {
            this.timeout(60000)
            if (S !== null) {
                await S.stop()
            }
        })

        it('AR-001 執行中伺服器之路由與可呼叫之函數恰為授權對照表所列者', async function() {
            let sort = (vs) => vs.map((v) => `${v.method} ${v.path}`).sort()
            assert.deepEqual(sort(await S.getRoutes()), sort([...ROUTES, ...FRAMEWORK_ROUTES]))
            let r = await c.toRpc('[sys:getFuncList]')
            assert.equal(r.ok, true)
            assert.deepEqual([...r.raw].sort(), [...FUNCS, ...TABLE_FUNCS].map((v) => v.name).sort())
            assert.deepEqual(SYS_FUNCS_PUBLIC, ['[sys:getFuncList]'])
        })

        it('AR-002 產生 index.html 失敗(目前目錄無 dist): 記 srLog error boot-genEntry(固定鍵與錯誤摘要), 服務照常', async function() {
            let { line, lines } = await c.waitLog((o) => o.event === 'boot-genEntry')
            assert.deepEqual({ level: line.level, key: line.key, err: line.err }, { level: 50, key: 'entryHtmlFailed', err: '(Error)' })
            assert.equal(lines.filter((o) => o.event === 'boot-genEntry').length, 1)
            assert.deepEqual(await c.login(), { ok: true, msg: '' })
        })

        //SITES: 檢查函數 × 站點
        let SITES = [
            { hook: 'verifyClient', name: 'verifyClientUser', label: '/api/getUserByToken', call: () => c.login(), deny: 'errUserNoPermission' },
            { hook: 'verifyClient', name: 'verifyClientUser', label: '/api/getApisList', call: () => c.list(), deny: 'errUserNoPermission' },
            { hook: 'verifyClient', name: 'verifyClientUser', label: '資料通道', call: () => c.channel(), deny: '' },
            { hook: 'verifyApp', name: 'verifyAppUser', label: '/syncAndReplaceTabs', call: () => c.sync('ar3'), deny: 'errUserNoPermission' },
            { hook: 'allowTarget', name: 'isAllowTarget', label: '代發請求', call: () => c.proxy(), deny: 'errReqTargetNotAllowed' },
        ]

        for (let s of SITES) {
            it(`AR-003 ${s.name} × ${s.label}: 只有 true 通過; false 否決而不記警告; 非布林 ${NON_BOOL.length} 種皆拒絕並記警告(只記型別)`, async function() {
                let event = `inject-${s.name}-fail`
                await S.setHook({ [s.hook]: 'true' })
                assert.equal((await s.call()).ok, true, '對照: true 通過')
                let n0 = await c.mark()
                await S.setHook({ [s.hook]: 'false' })
                assert.deepEqual(await s.call(), { ok: false, msg: s.deny }, 'false 否決')
                for (let [kind] of NON_BOOL) {
                    await S.setHook({ [s.hook]: kind })
                    assert.deepEqual(await s.call(), { ok: false, msg: s.deny }, `回傳 ${kind} 應拒絕`)
                }
                //檔案內之次序即寫入次序: 最後一種(undefined)之警告已落檔者, 其前之全部亦已落檔; 序列恰為各非布林值, 即 false 不記警告
                let { lines } = await c.waitLog((o) => o.event === event && o.upstreamType === 'undefined', n0)
                let warns = lines.filter((o) => o.event === event)
                assert.deepEqual(warns.map((o) => o.upstreamType), NON_BOOL.map((v) => v[1]))
                for (let o of warns) {
                    assert.deepEqual(Object.keys(o).filter((k) => !KEYS_LOG.includes(k)).sort(), ['event', 'reason', 'upstreamType'], '警告只有事件、原因與型別')
                    assert.deepEqual([o.level, o.reason], [40, 'notBoolean'])
                }
            })
        }

        it('AR-003 代發請求之拒絕原因: 否決、非布林、拋錯分別記為 isAllowTarget、isAllowTargetNotBoolean、isAllowTargetError; 拋錯之原文不入記錄', async function() {
            for (let [kind, reason] of [['false', 'isAllowTarget'], ['one', 'isAllowTargetNotBoolean'], ['throw', 'isAllowTargetError']]) {
                await S.setHook({})
                let n0 = await c.mark()
                await S.setHook({ allowTarget: kind })
                assert.deepEqual(await c.proxy(), { ok: false, msg: 'errReqTargetNotAllowed' }, kind)
                await c.waitLog((o) => o.event === 'proxyRequest-target' && o.reason === reason && o.hop === 0, n0)
            }
            assert.ok(!readLogs(S.cwd).join('\n').includes('SYNTH-HOOK-SECRET'), 'srLog 不含檢查函數拋出之原文')
        })

        //CALLERS: 未通過者與其回覆
        let CALLERS = [
            { label: '無 token', token: null, msg: 'errTokenNoPermission' },
            { label: '無效 token', token: 'bad', msg: 'errUserNotFound' },
            { label: '一般使用者', token: 'tokAppNonAdmin', msg: 'errUserNotAdmin' },
            { label: '部署方否決', token: 'tokMxDenied', msg: 'errUserNoPermission' },
        ]

        for (let v of CALLERS) {
            it(`AR-005 同步端點 ${v.label}: 本體未送完即得到回覆(HTTP 200, ${v.msg}), 零寫入, 失敗恰記一筆`, async function() {
                let n0 = await c.mark()
                let body = c.bodyOf('ar5')
                let p = openPost(c.urlSync(v.token), body.length + 1000, body.slice(0, 10))
                try {
                    assert.deepEqual(await p.res(), { status: 200, body: { state: 'error', msg: v.msg } })
                }
                finally {
                    p.close()
                }
                assert.deepEqual(await namesOf('ar5'), [])
                let lines = c.between(n0, await c.mark())
                assert.deepEqual(lines.filter((o) => o.event === 'api/syncAndReplaceTabs').map((o) => [o.level, o.err]), [[50, v.msg]])
            })

            it(`AR-005 對照 ${v.label}: 一般大小之本體一次送完者連續 20 次皆得到相同回覆`, async function() {
                for (let i = 0; i < 20; i++) {
                    assert.deepEqual(await c.postSync(v.token, c.bodyOf('ar5')), { status: 200, body: { state: 'error', msg: v.msg } }, `第 ${i + 1} 次`)
                }
                assert.deepEqual(await namesOf('ar5'), [])
            })

            it(`AR-005 ${v.label}: 很大之本體一次送完者得到相同回覆或連線中斷(不收本體之結果), 不得為其他; 零寫入, 服務照常`, async function() {
                let body = JSON.stringify({ group: 'ar5', rows: [{ srcKey: 'x', name: 'x', url: 'http://x/', description: 'x'.repeat(900 * 1000) }] })
                for (let i = 0; i < 10; i++) {
                    let r = await c.postSync(v.token, body).catch((err) => ({ closed: (err.cause && err.cause.code) || err.name }))
                    if ('closed' in r) {
                        assert.ok(CLOSED_CODES.includes(r.closed), `第 ${i + 1} 次: ${r.closed}`)
                        continue
                    }
                    assert.deepEqual(r, { status: 200, body: { state: 'error', msg: v.msg } }, `第 ${i + 1} 次`)
                }
                assert.deepEqual(await namesOf('ar5'), [])
            })
        }

        //waitVerified: 等到部署方之 verifyAppUser 已被呼叫(收取本體之前之驗證已執行)
        let waitVerified = async () => {
            let t0 = Date.now()
            while ((await S.getVerifyAppCalls()).length < 1) {
                assert.ok(Date.now() - t0 < WAIT_MS, '本體未送完時, 部署方之 verifyAppUser 應已被呼叫')
                await sleep(20)
            }
        }

        it('AR-005 通過者: 本體送完後照常寫入; 驗證做兩次(收取本體之前、處理函數內), 通過之記錄只有一筆', async function() {
            let n0 = await c.mark()
            let body = c.bodyOf('ar5ok', 2)
            await S.getVerifyAppCalls(true)
            let p = openPost(c.urlSync('tokMxAs'), body.length, body.slice(0, 10))
            try {
                await waitVerified()
                assert.equal((await S.getVerifyAppCalls(true)).length, 1)
                assert.deepEqual(await namesOf('ar5ok'), [])
                p.finish(body.slice(10))
                let r = await p.res()
                assert.deepEqual(r, { status: 200, body: { state: 'success', msg: { nAdd: 2, nUpdate: 0, nDel: 0, nSame: 0 } } })
            }
            finally {
                p.close()
            }
            assert.deepEqual((await S.getVerifyAppCalls(true)).map((o) => [o.userId, o.from]), [['app:key-mx-001', 'syncAndReplaceTabs']])
            assert.deepEqual(await namesOf('ar5ok'), ['ar5ok-n0', 'ar5ok-n1'])
            let lines = c.between(n0, await c.mark())
            assert.deepEqual(lines.filter((o) => o.event === 'verifyAppUser').map((o) => [o.level, o.from, o.userId]), [[30, 'syncAndReplaceTabs', 'app:key-mx-001']])
        })

        it('AR-005 本體收取期間轉為不通過者: 處理函數內之第二次驗證拒絕, 零寫入', async function() {
            let body = c.bodyOf('ar5mid')
            await S.getVerifyAppCalls(true)
            let p = openPost(c.urlSync('tokMxAs'), body.length, body.slice(0, 10))
            try {
                await waitVerified()
                await S.setHook({ verifyApp: 'false' })
                p.finish(body.slice(10))
                assert.deepEqual(await p.res(), { status: 200, body: { state: 'error', msg: 'errUserNoPermission' } })
            }
            finally {
                p.close()
            }
            assert.deepEqual(await namesOf('ar5mid'), [])
        })

        it('AR-005 其他路由不受影響: /api/getApisList 之部署方函數每次請求仍只呼叫一次', async function() {
            await S.getVerifyCalls(true)
            await S.getVerifyAppCalls(true)
            assert.equal((await c.list()).ok, true)
            assert.deepEqual([(await S.getVerifyCalls()).map((o) => o.from), await S.getVerifyAppCalls()], [['getApisList'], []])
        })

        it('AR-006 路由之非預期錯誤(讀回之列有拋錯之欄位): 回 anUnexpectedErrorOccurred, 原文不外送, srLog 只記摘要', async function() {
            await S.seed([{ id: 'ar6', group: 'ar6', name: 'ar6', url: 'http://x/', isActive: 'y', srcKey: '' }])
            let n0 = await c.mark()
            await S.setBadRows({ select: 1 })
            let r = await getJson(`${S.base}/api/getApisList?token=sys`)
            await S.setBadRows({})
            assert.deepEqual(r, { status: 200, body: { state: 'error', msg: 'anUnexpectedErrorOccurred' } })
            let { line } = await c.waitLog((o) => o.event === 'api/getApisList' && o.level === 50, n0)
            assert.deepEqual({ msg: line.msg, err: line.err }, { msg: 'anUnexpectedErrorOccurred', err: '(RangeError)' })
            assert.ok(!readLogs(S.cwd).join('\n').includes('SYNTH-ROW-SECRET'), 'srLog 不含錯誤原文')
        })

    })

    describe('log 資料夾之路徑於執行中不存在', function() {

        let S = null
        let c = null

        before(async function() {
            this.timeout(120000)
            S = await startApiServer({ name: 'api-accessRoute-logs', port: PORT, opt: { useAllowTarget: true, proxyAllowInternal: 'y', logFd: './lk/logs' }, links: { lk: 'store/' } }) //lk 為指向 store 之目錄連結, 日誌實際在 store/logs
            c = mkClient({ ...S, cwd: path.join(S.cwd, 'store') })
        })

        after(async function() {
            this.timeout(60000)
            if (S !== null) {
                await S.stop()
            }
        })

        it('AR-006 資料通道函數之非預期錯誤(log 資料夾讀不到): 回 anUnexpectedErrorOccurred, 路徑不外送, srLog 只記摘要', async function() {
            let n0 = await c.mark()
            let fpLink = path.join(S.cwd, 'lk')
            let r = null
            fs.rmdirSync(fpLink) //只移除連結: logFd 之路徑自此不存在, 已開啟之日誌檔照常寫入
            try {
                r = await c.toRpc('getStaEvent', [1, 'hr'])
            }
            finally {
                fs.symlinkSync(path.join(S.cwd, 'store'), fpLink, 'junction')
            }
            assert.deepEqual([r.ok, r.raw], [false, 'anUnexpectedErrorOccurred'])
            let { line } = await c.waitLog((o) => o.event === 'kpfun-getStaEvent' && o.level === 50, n0)
            assert.deepEqual({ msg: line.msg, err: line.err }, { msg: 'anUnexpectedErrorOccurred', err: '(Error ENOENT)' })
            assert.equal((await c.toRpc('getStaEvent', [1, 'hr'])).ok, true, '對照: 資料夾恢復後照常')
        })

    })

    describe('checkTimeoutMs 給 1500、proxyMaxBytes 給 1024', function() {

        let S = null
        let c = null

        before(async function() {
            this.timeout(120000)
            S = await startApiServer({ name: 'api-accessRoute-timeout', port: PORT, opt: { useAllowTarget: true, proxyAllowInternal: 'y', checkTimeoutMs: 1500, proxyMaxBytes: 1024 } })
            c = mkClient(S)
        })

        after(async function() {
            this.timeout(60000)
            if (S !== null) {
                await S.stop()
            }
        })

        let HANG = [
            { hook: 'getUser', name: 'getUserByToken', label: '/api/getUserByToken', call: () => c.login(), msg: 'errUserNotFound' },
            { hook: 'getUser', name: 'getUserByToken', label: '/api/getApisList', call: () => c.list(), msg: 'errUserNotFound' },
            { hook: 'getUser', name: 'getUserByToken', label: '資料通道', call: () => c.channel(), msg: '' },
            { hook: 'getUser', name: 'getUserByToken', label: '/syncAndReplaceTabs', call: () => c.sync('ar4'), msg: 'errUserNotFound' },
            { hook: 'verifyClient', name: 'verifyClientUser', label: '/api/getUserByToken', call: () => c.login(), msg: 'errUserNoPermission' },
            { hook: 'verifyClient', name: 'verifyClientUser', label: '/api/getApisList', call: () => c.list(), msg: 'errUserNoPermission' },
            { hook: 'verifyClient', name: 'verifyClientUser', label: '資料通道', call: () => c.channel(), msg: '' },
            { hook: 'verifyApp', name: 'verifyAppUser', label: '/syncAndReplaceTabs', call: () => c.sync('ar4'), msg: 'errUserNoPermission' },
            { hook: 'allowTarget', name: 'isAllowTarget', label: '代發請求', call: () => c.proxy(), msg: 'errReqTargetNotAllowed' },
        ]
        for (let h of HANG) {
            it(`AR-004 ${h.name} 不落定 × ${h.label}: 逾時即拒絕並記警告; 恢復正常後照常服務`, async function() {
                let n0 = await c.mark()
                await S.setHook({ [h.hook]: 'hang' })
                try {
                    let t0 = Date.now()
                    assert.deepEqual(await h.call(), { ok: false, msg: h.msg })
                    let ms = Date.now() - t0
                    assert.ok(ms < 9000, `應依所給之 1500 毫秒而非預設之 10000 毫秒, 實得 ${ms}`)
                    let { line } = await c.waitLog((o) => o.event === `inject-${h.name}-fail`, n0)
                    assert.deepEqual([line.level, line.reason], [40, 'timeout'])
                    if (h.hook === 'allowTarget') {
                        await c.waitLog((o) => o.event === 'proxyRequest-target' && o.reason === 'isAllowTargetTimeout', n0)
                    }
                }
                finally {
                    await S.setHook({})
                }
                assert.equal((await h.call()).ok, true, '恢復正常後照常服務')
            })
        }

        it('AR-004 資料通道之連線檢查依序呼叫 getUserByToken 與 verifyClientUser: 各自未逾時而合計超過時限者拒絕(同一值亦交給 w-serv-hapi); 單一函數較慢、或不經連線檢查之登入檢查照常', async function() {
            try {
                await S.setHook({ getUser: 'slow' })
                assert.deepEqual(await c.channel(), { ok: true, msg: '' })
                let n0 = await c.mark()
                await S.setHook({ getUser: 'slow', verifyClient: 'slow' })
                assert.deepEqual(await c.channel(), { ok: false, msg: '' })
                let { line } = await c.waitLog((o) => o.event === 'verifyConn', n0)
                assert.deepEqual([line.level, line.err], [50, 'verifyConnTimeout'], '框架已拒絕之請求不得記成通過')
                assert.equal((await c.login()).ok, true)
            }
            finally {
                await S.setHook({})
            }
            assert.deepEqual(await c.channel(), { ok: true, msg: '' })
        })

        it('AR-007 opt.proxyMaxBytes: 代發請求之回應超過 1024 位元組者得 errProxyResponseTooLarge, 未超過者照常', async function() {
            assert.equal((await c.postSync('sys', c.bodyOf('ar7', 40))).body.state, 'success')
            let url = `${S.base}/api/getApisList?token=sys`
            let n = Buffer.byteLength(await (await fetch(url)).text())
            assert.ok(n > 1024, `前提: 清單之回應超過上限, 實得 ${n}`)
            let r = await c.toRpc('proxyRequest', [{ method: 'GET', url }])
            assert.deepEqual([r.ok, r.msg], [false, 'errProxyResponseTooLarge'])
            assert.deepEqual(await c.proxy(), { ok: true, msg: '' })
        })

    })

})
