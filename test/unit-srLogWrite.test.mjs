//unit-srLogWrite.test.mjs — server 日誌(srLog)內容之實際落檔斷言: 以真的 srLog(server/srLog.mjs → w-syslog)寫入暫存夾, 再讀檔斷言(跨套件規格〈診斷輸出與遮罩〉D6; 規則帳本 R-LOG-01、ADR-064)
//
//與其他單元測試之分工: 各模組之單元測試以替身 srLog 驗「寫了哪些鍵、值為何」; 本檔驗「真的寫進檔案之文字」——含 JSON 單行、換行與雙向字元不得製造偽造紀錄、各資料值不得出現在檔案任何位置.
//D6 表之 6 列各至少一案(對照見各案標題之 [D6-n]):
//  [D6-1] 使用者主鍵(userId)、事件名、結果鍵 → 原文(來自請求端者單行化並限長, 固定集合之表名與方法名在集合內者照記)     SW-001、SW-002、SW-003
//  [D6-2] 後端與資料庫之錯誤原文(err.message、字串拒絕值)→ getDiagBriefErr 摘要                                     SW-004、SW-005、SW-009、SW-013
//  [D6-3] API 內容欄位(名稱、說明、欄位值、代理之請求與回應本文)→ 不寫值, 只寫欄名、列號、筆數或形狀                     SW-006、SW-007
//  [D6-4] 代理目標網址 → maskDiagHttpUrl(keepPath), 含帳密與 ?token=a&token=b 之陣列                                  SW-008
//  [D6-5] 資料列主鍵(使用者 id 除外)→ 不寫                                                                            SW-004、SW-006
//  [D6-6] 權杖 → maskDiagToken                                                                                      SW-010
//本套件不記帳號名稱與來源 IP(實際寫入者為使用者主鍵與入口名 from), 故 D6-1 無帳號與 IP 之案。
//後端啟動後之站點(認證、kpfun、注入函數)另由 api-srlogDiag 以真後端驗之; 統計不受影響見 SW-011。
//
//受測: server/srLog.mjs(init 回真 srLog)、server/getOptDataChannel.mjs、server/procApis.mjs、server/syncApis.mjs、server/procProxy.mjs、server/staLogs/
//替身: ORM 與 procOrm 為記憶體替身; 代理目標為 listen(0) 之本機夾具伺服器; srLog 為真(寫入 test/_tmp/unit-srLogWrite/, 測完即刪)
//跑法: npx mocha test/unit-srLogWrite.test.mjs --timeout 120000
import './staLogs-golden/setTz.mjs'
import assert from 'assert'
import fs from 'fs'
import http from 'http'
import path from 'path'
import { fileURLToPath } from 'url'
import maskDiagToken from 'wsemi/src/maskDiagToken.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import srLogInit, { logResKey, logText, LOG_ERR_OPT } from '../server/srLog.mjs'
import getOptDataChannel from '../server/getOptDataChannel.mjs'
import procApis from '../server/procApis.mjs'
import createSyncApis from '../server/syncApis.mjs'
import procProxy from '../server/procProxy.mjs'
import createTargetPolicy from '../server/proxyTargetPolicy.mjs'
import staEvent from '../server/staLogs/staEvent.mjs'
import { staLogs, clearCache } from '../server/staLogs/staLogsCore.mjs'
import ds from '../src/schema/index.mjs'


const A = assert.strict
const dirTest = path.dirname(fileURLToPath(import.meta.url))
const fdRoot = path.join(dirTest, '_tmp', 'unit-srLogWrite') //測試中介資料一律落 test/_tmp/<案名>/, 測完即刪

const ADMIN = 'id-admin' //操作者之使用者主鍵(D6: 可原文)
const APP = 'id-for-application' //外部應用之使用者 id

//資料值之哨兵: 凡出現在本檔任一案所寫入之 log 檔文字者即違反 D6(afterEach 對每案統一掃描; 各案另有針對性斷言)
const SECRETS = ['leak@example.com', 'demo@example.test', '洩漏', 'SECRET', 'SYNTH', 'pa55word', 'E11000', 'mongodb://', 'p%40ss']

//BIDI: 雙向覆寫、隔離與零寬字元; 寫入後不得原樣出現於 log 檔
const BIDI = ['\u{202A}', '\u{202B}', '\u{202C}', '\u{202D}', '\u{202E}', '\u{2066}', '\u{2067}', '\u{2068}', '\u{2069}', '\u{200B}', '\u{FEFF}']
const RE_BIDI = new RegExp(`[${BIDI.join('')}]`)

//請求端字串樣本: 換行(企圖另起一筆紀錄)與雙向覆寫字元
const EVIL = 'a\n{"event":"FORGED-LINE","level":60}\u{202E}z'

//資料庫錯誤樣本: 訊息含欄位值與連線字串, code 為 mongo 代碼(白名單內)
const mkDbErr = () => Object.assign(new Error('E11000 duplicate key { email: "leak@example.com", name: "洩漏姓名" } mongodb://u:p%40ss@h/db SECRET'), { code: 11000 })


describe('unit-srLogWrite (srLog 實際落檔之內容斷言, D6, R-LOG-01)', function() {

    this.timeout(120000)

    let seq = 0
    let logsMade = []
    let srvs = []
    let proxies = []

    before(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
        fs.mkdirSync(fdRoot, { recursive: true })
    })

    after(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
    })

    afterEach(async function() {
        for (let p of proxies) {
            await p.close()
        }
        proxies = []
        for (let s of srvs) {
            await new Promise((resolve) => s.close(() => resolve()))
        }
        srvs = []
        for (let log of logsMade) {
            let r = await log.read() //任何案寫下之 log 檔文字, 皆不得含資料值之哨兵、雙向字元與換行造成之偽造行
            for (let s of SECRETS) {
                A.equal(r.text.includes(s), false, `log 檔不得含資料值[${s}]`)
            }
            A.equal(RE_BIDI.test(r.text), false, 'log 檔不得含雙向覆寫與格式字元')
            A.equal(r.lines.length, r.logs.length, '每筆紀錄恰為一行 JSON')
            A.ok(r.logs.every((o) => typeof o.event === 'string' && o.event !== ''), '每筆紀錄皆有 event(統計依 event 與 time 計數, R-STA-01)')
            A.ok(r.logs.every((o) => typeof o.time === 'number'), '每筆紀錄皆有 time')
            A.equal(r.logs.some((o) => o.event === 'FORGED-LINE'), false, '請求端字串不得偽造出另一筆紀錄')
        }
        logsMade = []
    })

    //mkLog: 真 srLog 寫入全新之暫存夾; read() 結束寫入並讀回全部紀錄(結束後不可再寫)
    function mkLog() {
        seq += 1
        let dir = path.join(fdRoot, `c${seq}`)
        fs.mkdirSync(dir, { recursive: true })
        let srLog = srLogInit({ logFd: dir, logInterval: 'hr' })
        let cache = null
        let log = {
            srLog,
            dir,
            async read() {
                if (cache === null) {
                    await srLog.clear()
                    let text = fs.readdirSync(dir).filter((f) => f.endsWith('.log')).sort().map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('')
                    let lines = text.split(/\r?\n/).filter((s) => s !== '')
                    cache = { text, lines, logs: lines.map((s) => JSON.parse(s)) }
                }
                return cache
            },
        }
        logsMade.push(log)
        return log
    }

    let run = async (fn) => {
        try {
            return { ok: true, v: await fn() }
        }
        catch (err) {
            return { ok: false, v: err }
        }
    }

    let evs = (logs, event) => logs.filter((o) => o.event === event)
    let keysOf = (o) => Object.keys(o).filter((k) => !['level', 'time', 'pid', 'hostname'].includes(k)).sort()

    //mkSyncEnv: 外部匯入之記憶體替身; fail 為各操作之注入拒絕值(未給即成功)
    let mkSyncEnv = (log, existing = [], fail = {}) => {
        let rows = new Map(existing.map((r) => [r.id, { ...r }]))
        let woItems = {
            apis: {
                select: async (q) => {
                    let all = [...rows.values()]
                    if (q && q.id && q.id.$in) {
                        return all.filter((r) => q.id.$in.includes(r.id))
                    }
                    return all
                },
                insert: async (rs) => {
                    for (let r of rs) {
                        rows.set(r.id, { ...r })
                    }
                },
                del: async (rs) => {
                    if (fail.ormDel) {
                        throw fail.ormDel
                    }
                    for (let r of rs) {
                        rows.delete(r.id)
                    }
                    return rs.map((r) => ({ id: r.id, ok: 1 }))
                },
            },
        }
        let procOrm = async (userId, tab, mode, input) => {
            if (fail[mode]) {
                throw fail[mode]
            }
            for (let r of input) {
                if (mode === 'del') {
                    rows.delete(r.id)
                }
                else {
                    rows.set(r.id, { ...(rows.get(r.id) || {}), ...r })
                }
            }
            return input.map((r) => ({ id: r.id, ok: 1 }))
        }
        let sync = createSyncApis({ woItems, procOrm, withTabLocks: (tables, fn) => fn(), srLog: log.srLog })
        return { sync, rows }
    }

    let batchRow = (k, extra = {}) => ({ srcKey: k, name: `name-${k}`, description: `desc-${k}`, url: `http://x/${k}`, ...extra })
    let dbRow = (id, extra = {}) => ({ id, srcKey: id, group: 'g-db', name: `n-${id}`, url: `http://x/${id}`, ...extra })

    //mkTarget: 本機夾具伺服器(listen(0)); /json 回 JSON(本文與標頭含哨兵), /to?loc= 轉址至指定位置
    let mkTarget = async () => {
        let srv = http.createServer((req, res) => {
            let u = new URL(req.url, 'http://127.0.0.1')
            if (u.pathname === '/to') {
                res.writeHead(302, { Location: u.searchParams.get('loc') })
                res.end()
                return
            }
            res.writeHead(200, { 'Content-Type': 'application/json', 'X-Resp': 'SYNTH-RESP-HEADER' })
            res.end('{"email":"leak@example.com","note":"SYNTH-RESP-BODY"}')
        })
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
        srvs.push(srv)
        return `http://127.0.0.1:${srv.address().port}`
    }

    let mkProxy = (log) => {
        let p = procProxy({ srLog: log.srLog, targetPolicy: createTargetPolicy({ allowList: ['127.0.0.1'] }), isAllowTarget: (u) => !u.includes('/deny') })
        proxies.push(p)
        return p
    }


    // ===== [D6-1] 使用者主鍵、事件名、結果鍵 → 原文 =====

    it('SW-001 [D6-1] 結果鍵(logResKey)落檔: 語系 key 照記; 含信箱、姓名、換行、超長之字串與 Error、非字串只給摘要; 使用者主鍵與事件名原文', async function() {
        let log = mkLog()
        let long = 'k'.repeat(129)
        let cases = [
            ['errUserNotFound', 'errUserNotFound'],
            ['a.b:c-d_e [f]', 'a.b:c-d_e [f]'],
            ['leak@example.com', '(string)'],
            ['洩漏姓名', '(string)'],
            [EVIL, '(string)'],
            [long, '(string)'],
            [mkDbErr(), '(Error 11000)'],
            [['leak@example.com'], '(object)'],
            [null, '(null)'],
        ]
        for (let [v] of cases) {
            log.srLog.error({ event: 'verifyConn', err: logResKey(v), userId: ADMIN })
        }
        let { logs } = await log.read()
        A.deepEqual(logs.map((o) => o.err), cases.map((c) => c[1]))
        A.ok(logs.every((o) => o.userId === ADMIN && o.event === 'verifyConn' && o.level === 50))
    })

    it('SW-002 [D6-1] 資料通道之表名與方法名來自請求本文: 固定集合內者照記, 其餘(換行、雙向字元、陣列、物件)只給形狀', async function() {
        let log = mkLog()
        let opt = getOptDataChannel({ ds, woItems: {}, procOrm: async () => [], srLog: log.srLog })
        let r1 = await run(() => opt.authorizeExec({ userId: ADMIN, tableName: 'apis', methodName: 'save' }))
        let r2 = await run(() => opt.authorizeExec({ userId: ADMIN, tableName: EVIL, methodName: ['SYNTH-A', 'SYNTH-B'] }))
        let r3 = await run(() => opt.authorizeExec({ userId: '', tableName: { email: 'leak@example.com' }, methodName: 'm'.repeat(400) }))
        A.deepEqual([r1.v, r2.v, r3.v], ['errUserNoPermission', 'errUserNoPermission', 'errUserNoPermission'], '拒絕值不變')
        let { logs } = await log.read()
        A.deepEqual(logs.map((o) => [o.tableName, o.methodName]), [['apis', 'save'], ['(string)', '(array, length=2)'], ['(keys: email)', '(string)']])
        A.ok(logs.every((o) => o.event === 'authorizeExec' && o.err === 'errUserNoPermission'))
    })

    it('SW-003 [D6-1] 代理之標頭名(合法而超長)與轉址說明: 單行化並限長 256, 超過者截斷接 ...', async function() {
        let log = mkLog()
        let base = await mkTarget()
        let { proxyRequest } = mkProxy(log)
        let r1 = await run(() => proxyRequest({ url: `${base}/json`, headers: { [`X-${'a'.repeat(400)}`]: 'bad\nvalue' } }))
        A.equal(r1.v, 'errProxyRequestFailed')
        let loc = `${base}/deny/${'p'.repeat(400)}`
        let r2 = await run(() => proxyRequest({ url: `${base}/to`, query: { loc } }))
        A.equal(r2.v, 'errReqTargetNotAllowed')
        let { logs } = await log.read()
        let h = evs(logs, 'proxyRequest-headers')[0]
        A.equal(h.reason, 'invalidHeaderValue')
        A.ok(h.header.startsWith('X-aaaa') && h.header.endsWith('...') && h.header.length <= 259, `實得長度 ${h.header.length}`)
        let rd = evs(logs, 'proxyRequest-redirect')[0]
        A.ok(rd.msg.startsWith('redirect target not allowed: ') && rd.msg.endsWith('...') && rd.msg.length <= 259, rd.msg)
        //限長之邊界: 256 字原樣, 257 字起保留前 256 字再接 ...
        A.equal(logText('a'.repeat(256)), 'a'.repeat(256))
        A.equal(logText('a'.repeat(257)), `${'a'.repeat(256)}...`)
    })


    // ===== [D6-2] 後端與資料庫之錯誤原文不寫 =====

    it('SW-004 [D6-2][D6-5] 資料通道與 getApisList 之 ORM 失敗(Error 含欄位值與連線字串、字串含資料列主鍵)→ orm 欄只有摘要; 表名與方法名照記', async function() {
        let log = mkLog()
        let fails = [mkDbErr(), 'failed to save data: id[SECRET-ROW-ID] leak@example.com']
        let opt = getOptDataChannel({
            ds,
            woItems: {},
            procOrm: async () => {
                throw fails.shift()
            },
            srLog: log.srLog,
        })
        let r1 = await run(() => opt.operOrm(ADMIN, 'apis', 'select', {}))
        let r2 = await run(() => opt.operOrm(ADMIN, 'apis', 'save', []))
        A.deepEqual([r1.v, r2.v], ['getDataError', 'saveWriteFail'])
        let api = procApis({
            ds,
            procOrm: async () => {
                throw mkDbErr()
            },
            srLog: log.srLog,
        })
        let r3 = await run(() => api.getApisList(ADMIN))
        let r4 = await run(() => api.getPublicApisList(ADMIN))
        A.deepEqual([r3.v, r4.v], ['getDataError', 'getDataError'])
        let { logs } = await log.read()
        A.deepEqual(logs.map((o) => [o.event, o.err, o.orm]), [
            ['dataChannel', 'getDataError', '(Error 11000)'],
            ['dataChannel', 'saveWriteFail', '(string)'],
            ['kpfun-getApisList-orm', 'getDataError', '(Error 11000)'],
            ['api-getApisList-orm', 'getDataError', '(Error 11000)'],
        ])
        A.deepEqual(logs.slice(0, 2).map((o) => [o.tableName, o.methodName]), [['apis', 'select'], ['apis', 'save']])
    })

    it('SW-005 [D6-2] 外部匯入之寫入與補償失敗(資料庫錯誤含欄位值)→ syncAndReplaceTabs-orm 之 orm 為摘要; restoreFail 只寫筆數與階段', async function() {
        let log = mkLog()
        //新增成功後刪除失敗, 補償之 orm.del 亦失敗 → restoreFail
        let env = mkSyncEnv(log, [dbRow('old1')], { del: mkDbErr(), ormDel: mkDbErr() })
        let r = await run(() => env.sync(APP, { group: 'g-db', rows: [batchRow('n1')] }))
        A.deepEqual([r.ok, r.v], [false, 'saveWriteFail'])
        let { logs } = await log.read()
        let oe = evs(logs, 'syncAndReplaceTabs-orm')
        A.equal(oe.length, 1, `實得事件 ${logs.map((o) => o.event)}`)
        A.deepEqual([oe[0].orm, oe[0].err, oe[0].step, oe[0].group], ['(Error 11000)', 'saveWriteFail', 'del', '(string)'])
        let rf = evs(logs, 'syncAndReplaceTabs-restoreFail')[0]
        A.deepEqual(keysOf(rf), ['err', 'event', 'group', 'keyTable', 'nAdd', 'nDel', 'nUpdate', 'stage'])
        A.deepEqual([rf.stage, rf.nAdd, rf.nDel], [3, 1, 1])
    })


    // ===== [D6-3] API 內容欄位不寫值 =====

    it('SW-006 [D6-3][D6-5] 外部匯入之內容欄位(名稱、說明、群組名、列 id 含信箱樣式)→ 只寫欄名、列號、筆數與形狀', async function() {
        let log = mkLog()
        let env = mkSyncEnv(log, [])
        let group = `g\n\u{202E}SECRET-GROUP`
        let email = 'leak@example.com'
        //列帶 id → idNotAllowed; 缺 name → errRowInvalid; 成功 → diff
        let r1 = await run(() => env.sync(APP, { group, rows: [batchRow('k1', { name: email, description: email, id: 'SECRET-ID' })] }))
        let r2 = await run(() => env.sync(APP, { group, rows: [batchRow('k1', { name: '', description: email })] }))
        let r3 = await run(() => env.sync(APP, { group, rows: [batchRow('SECRET-KEY', { name: `洩漏姓名 ${email}`, description: email })] }))
        A.deepEqual([r1.v, r2.v, r3.ok], ['idNotAllowed', 'errRowInvalid', true])
        let { logs } = await log.read()
        let es = evs(logs, 'syncAndReplaceTabs')
        A.deepEqual(es.map((o) => [o.err, o.index, o.field, o.group]), [['idNotAllowed', 0, 'id', '(string)'], ['errRowInvalid', 0, 'name', '(string)']])
        let df = evs(logs, 'syncAndReplaceTabs-diff')[0]
        A.deepEqual(keysOf(df), ['event', 'group', 'keyTable', 'nAdd', 'nDel', 'nSame', 'nUpdate'])
        A.deepEqual([df.nAdd, df.group, df.keyTable], [1, '(string)', 'apis'])
    })

    it('SW-012 [D6-3] 外部匯入之庫內來源鍵重複(dbDuplicate)與無鍵列被刪(delNoSrcKey)兩分支, 群組名亦只寫形狀', async function() {
        let log = mkLog()
        let group = 'SECRET-GROUP leak@example.com'
        let dup = mkSyncEnv(log, [dbRow('d1', { srcKey: 'dup' }), dbRow('d2', { srcKey: 'dup' })])
        let r1 = await run(() => dup.sync(APP, { group, rows: [batchRow('x')] }))
        let noKey = mkSyncEnv(log, [dbRow('old9', { srcKey: '' })])
        let r2 = await run(() => noKey.sync(APP, { group, rows: [batchRow('y')] }))
        A.deepEqual([r1.v, r2.ok], ['errRowInvalid', true])
        let { logs } = await log.read()
        let dupLog = evs(logs, 'syncAndReplaceTabs')[0]
        A.deepEqual([dupLog.err, dupLog.reason, dupLog.group], ['errRowInvalid', 'dbDuplicate', '(string)'])
        let warn = evs(logs, 'syncAndReplaceTabs-delNoSrcKey')[0]
        A.deepEqual([warn.group, warn.n], ['(string)', 1])
    })

    it('SW-007 [D6-3] 代理之請求本文、標頭值、查詢值與回應本文不寫入 log(成功、標頭非法、目標拒絕三路徑)', async function() {
        let log = mkLog()
        let base = await mkTarget()
        let { proxyRequest } = mkProxy(log)
        let body = JSON.stringify({ email: 'leak@example.com', note: 'SYNTH-REQ-BODY' })
        let r1 = await run(() => proxyRequest({ method: 'POST', url: `${base}/json`, headers: { 'X-Api-Key': 'SYNTH-HEADER-VALUE' }, query: { q: 'SYNTH-QUERY' }, body }))
        A.equal(r1.ok, true, `實得 ${String(r1.v)}`)
        let r2 = await run(() => proxyRequest({ method: 'POST', url: `${base}/json`, headers: { 'X-Api-Key': 'SYNTH-BAD\nVALUE' }, body }))
        let r3 = await run(() => proxyRequest({ method: 'POST', url: `${base}/deny?q=SYNTH-QUERY`, headers: { 'X-Api-Key': 'SYNTH-HEADER-VALUE' }, body }))
        A.deepEqual([r2.v, r3.v], ['errProxyRequestFailed', 'errReqTargetNotAllowed'])
        let { logs } = await log.read()
        A.deepEqual(logs.map((o) => keysOf(o)), [['err', 'event', 'header', 'reason'], ['err', 'event', 'hop', 'reason']], '成功之請求不記; 兩次拒絕各只有固定鍵')
        A.equal(logs[0].header, 'X-Api-Key', '標頭名可寫, 值不寫')
    })


    // ===== [D6-4] 代理目標網址 =====

    it('SW-008 [D6-4] 代理之網址含帳密與 ?token=a&token=b: 轉址說明只留 origin＋pathname; fetch 例外只寫類別, 不寫網址與訊息', async function() {
        let log = mkLog()
        let base = await mkTarget()
        let host = base.replace('http://', '')
        let { proxyRequest } = mkProxy(log)
        let loc = `http://user:pa55word@${host}/deny?token=SYNTH-A&token=SYNTH-B`
        let r1 = await run(() => proxyRequest({ url: `${base}/to`, query: { loc } }))
        A.equal(r1.v, 'errReqTargetNotAllowed')
        //首跳網址帶帳密: fetch 拒絕建構請求(TypeError 之訊息含完整網址)
        let r2 = await run(() => proxyRequest({ url: `http://user:pa55word@${host}/json?token=SYNTH-A&token=SYNTH-B`, query: { token: ['SYNTH-C', 'SYNTH-D'] } }))
        A.equal(r2.v, 'errProxyRequestFailed')
        let { logs } = await log.read()
        A.equal(evs(logs, 'proxyRequest-redirect')[0].msg, `redirect target not allowed: ${base}/deny`)
        let fe = evs(logs, 'proxyRequest-fetch')[0]
        A.deepEqual(keysOf(fe), ['err', 'errCode', 'errName', 'event'])
        A.deepEqual([fe.errName, fe.errCode, fe.err], ['TypeError', '', 'errProxyRequestFailed'])
    })

    it('SW-009 [D6-2] 代理逾時: errName 為固定詞 TimeoutError', async function() {
        let log = mkLog()
        let srv = http.createServer(() => {}) //永不回應
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
        let base = `http://127.0.0.1:${srv.address().port}`
        let { proxyRequest } = mkProxy(log)
        try {
            let r = await run(() => proxyRequest({ url: `${base}/slow?token=SYNTH-T`, timeout: 50 }))
            A.equal(r.v, 'errProxyRequestFailed')
        }
        finally {
            srv.closeAllConnections()
            await new Promise((resolve) => srv.close(() => resolve()))
        }
        let { logs } = await log.read()
        A.equal(evs(logs, 'proxyRequest-fetch')[0].errName, 'TimeoutError')
    })


    it('SW-013 [D6-2] 包一層之錯誤(cause 帶代碼): 摘要取內層之代碼, 兩層之原文皆不落檔', async function() {
        let log = mkLog()
        let es = [
            new TypeError('fetch failed leak@example.com', { cause: Object.assign(new Error('connect SECRET'), { code: 'ECONNREFUSED' }) }),
            new Error('outer leak@example.com', { cause: mkDbErr() }),
            new Error('outer', { cause: new Error('no code SECRET') }),
        ]
        for (let e of es) {
            log.srLog.error({ event: 'nested', err: getDiagBriefErr(e, LOG_ERR_OPT) })
        }
        let { logs } = await log.read()
        A.deepEqual(logs.map((o) => o.err), ['(TypeError ECONNREFUSED)', '(Error 11000)', '(Error)'])
    })


    // ===== [D6-6] 權杖 =====

    it('SW-010 [D6-6] 標頭名本身非法(整行貼入 Authorization: Bearer <權杖>)→ header 欄經 maskDiagToken', async function() {
        let log = mkLog()
        let base = await mkTarget()
        let { proxyRequest } = mkProxy(log)
        let name = 'Authorization: Bearer SYNTHtoken0123456789abcdefghij'
        let r = await run(() => proxyRequest({ url: `${base}/json`, headers: { [name]: 'x' } }))
        A.equal(r.v, 'errProxyRequestFailed')
        let { logs } = await log.read()
        A.equal(logs[0].reason, 'invalidHeaderName')
        A.equal(logs[0].header, maskDiagToken(name), '接線: 與 wsemi maskDiagToken 同輸出')
        A.notEqual(logs[0].header, name)
    })


    // ===== 統計: 新舊 log 混存 =====

    it('SW-011 [統計] 舊格式(原文訊息、群組名)與新格式(摘要、形狀)之紀錄混存: 依 event 與 time 之次數與只有新格式時相同; 掃描略過警告只寫輪替檔名', async function() {
        let FIXED = 1788150896789 //2026-08-31 12:34:56 +08:00(同 unit-staEvent-golden)
        let t = FIXED - 3600000
        let line = (o) => JSON.stringify({ level: 50, time: t, pid: 1, hostname: 'h', ...o }) + '\n'
        let oldLines = [
            line({ event: 'syncAndReplaceTabs-orm', err: 'saveWriteFail', orm: 'failed to insert data: id[x]', group: 'ext' }),
            line({ event: 'kpfun-saveApi', err: 'saveStale' }),
            line({ event: 'proxyRequest-fetch', err: 'errProxyRequestFailed', errName: 'TypeError' }),
            line({ event: 'kpfun-saveApi', err: { message: 'old error object', stack: 'Error: old\n    at x' } }), //舊版寫整個錯誤物件
        ]
        let newLines = [
            line({ event: 'syncAndReplaceTabs-orm', err: 'saveWriteFail', orm: '(string)', group: '(string)' }),
            line({ event: 'kpfun-saveApi', err: 'saveStale' }),
            line({ event: 'proxyRequest-fetch', err: 'errProxyRequestFailed', errName: 'TypeError' }),
            line({ event: 'kpfun-saveApi', err: '(Error)' }),
        ]
        let mk = (name, files) => {
            let fd = path.join(fdRoot, name)
            fs.mkdirSync(fd, { recursive: true })
            for (let [fn, s] of Object.entries(files)) {
                fs.writeFileSync(path.join(fd, fn), s)
            }
            return fd
        }
        let fdMixed = mk('sta-mixed', { '2026-08-31T11.log': oldLines.join('') + newLines.join('') })
        let fdNew = mk('sta-new', { '2026-08-31T11.log': newLines.join('') + newLines.join('') })
        clearCache()
        let a = await staEvent(7, 'hr', { fdLog: fdMixed, timeNow: FIXED })
        clearCache()
        let b = await staEvent(7, 'hr', { fdLog: fdNew, timeNow: FIXED })
        clearCache()
        A.deepEqual(a, b)
        //兩份日誌各 8 筆落在同一小時桶; 次數須逐事件相符(舊格式之紀錄與新格式等量計入)
        let busy = a.filter((v) => v.data.count > 0)
        A.deepEqual(busy.map((v) => v.data), [{ 'count': 8, 'syncAndReplaceTabs-orm': 2, 'kpfun-saveApi': 4, 'proxyRequest-fetch': 2 }])

        //略過檔案之警告: 輪替檔名原文; 他人放入之檔名(含信箱)寫 (other); 不帶讀檔錯誤文字
        let log = mkLog()
        let names = [['2026-08-31T11.log', '2026-08-31T11.log'], ['2026-08-30.log', '2026-08-30.log'], ['demo@example.test.log', '(other)'], ['2026-08-31T99.log', '(other)'], ['2026-13-01.log', '(other)']]
        let fdSkip = mk('sta-skip', Object.fromEntries(names.map(([n]) => [n, line({ event: 'e1' })])))
        let scanFiles = async (files) => files.map((f) => ({ name: f.name, ok: false, err: 'read failed leak@example.com' }))
        let r1 = await staLogs(7, 'hr', { fdLog: fdSkip, timeNow: FIXED, scanFiles, srLog: log.srLog, useCache: false })
        A.deepEqual(r1.stat.errors.map((e) => e.name).sort(), names.map(([n]) => n).sort(), '回給呼叫端之 errors 仍為原檔名(不受影響)')
        clearCache()
        let { logs } = await log.read()
        let ws = evs(logs, 'fun-staLogs')
        A.equal(ws.length, names.length, `每檔一筆, 實得事件 ${logs.map((o) => o.event)}`)
        A.ok(ws.every((o) => o.key === 'staLogsFileSkipped' && o.level === 40 && !('err' in o)), '固定鍵、警告級、不帶 err')
        A.deepEqual(ws.map((o) => o.name).sort(), names.map(([, w]) => w).sort())
    })

})
