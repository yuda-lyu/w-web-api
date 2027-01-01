//unit：server/provideTabs.mjs（外部應用推送 apis 至 /syncAndReplaceTabs 之 HTTP wrapper）——fetch 例外之 reject 不得帶原 message：
//其原文可能含完整網址（`Request cannot be constructed from a URL that includes credentials: <網址>`、`Failed to parse URL from <網址>`），
//而網址內有 token（w-web-sso tmp/sso-token-leak-全盤.md B-6、ADR-033）；非 2xx 維持既有 Error 訊息（ADR-029）。
//不 mock fetch：連線拒絕打 11083（無人監聽，同 unit-procProxy 之保留埠）、userinfo／無法解析由 fetch 自身拋錯；非 2xx 起真 http server 11085。
//2026-10-23（原則 11、規格 §9、ADR-046）：外部端輔助不得送 id、須送 srcKey——缺 srcKey 於呼叫端即 reject、不送出（PROVIDE-005～008，以 11085 之請求計數與本文驗證）。
import assert from 'assert'
import http from 'http'
import provideTabs from '../server/provideTabs.mjs'


let PORT = 11085
let PORT_CLOSED = 11083
let SECRET = 'SYNTH-PROVIDE-SECRET'
let rows = [{ srcKey: 'src-provide', name: 'n', url: 'http://x/y', method: 'get' }]

//reject 值須為 Error，且 message 與 stack（console.log(err) 之輸出）皆不含合成秘密與網址
async function rejectOf(url, opt) {
    let err = null
    await provideTabs(url, 'apis', 'g', rows, opt).then(() => {
        throw new Error('應 reject')
    }, (e) => {
        err = e
    })
    assert.ok(err instanceof Error, `reject 值應為 Error（實得 ${String(err)}）`)
    for (let s of [String(err.message), String(err.stack)]) {
        assert.ok(!s.includes(SECRET), `不得含合成秘密（實得 ${s}）`)
        assert.ok(!s.includes('syncAndReplaceTabs'), `不得含網址（實得 ${s}）`)
    }
    assert.strictEqual(err.cause, undefined, '不得以 cause 夾帶原錯誤（console.log 會連同 cause 原文印出）')
    return err
}


describe('unit-provideTabs', function() {
    this.timeout(20000)

    let srv = null
    let bodies = [] //伺服器收到之請求本文（JSON 解析後）

    before(async function() {
        srv = await new Promise((resolve, reject) => {
            let s = http.createServer((req, res) => {
                let chunks = []
                req.on('data', (c) => chunks.push(c))
                req.on('end', () => {
                    try {
                        bodies.push(JSON.parse(Buffer.concat(chunks).toString('utf8')))
                    }
                    catch (e) {
                        bodies.push(null)
                    }
                    let u = new URL(req.url, 'http://x')
                    if (u.pathname === '/hang') { //收到請求後不回應
                        return
                    }
                    if (u.pathname === '/half') { //只回標頭與本體之前段
                        res.writeHead(200, { 'Content-Type': 'application/json' })
                        res.write('{"state":')
                        return
                    }
                    if (u.pathname === '/ok') {
                        res.writeHead(200, { 'Content-Type': 'application/json' })
                        res.end('{"state":"success","msg":{"nAdd":1,"nUpdate":0,"nDel":0,"nSame":0}}')
                        return
                    }
                    res.writeHead(500, { 'Content-Type': 'application/json' })
                    res.end('{"err":"x"}')
                })
            })
            s.on('error', reject)
            s.listen(PORT, '127.0.0.1', () => resolve(s))
        })
    })

    after(async function() {
        srv.closeAllConnections() //含不回應者
        await new Promise((resolve) => srv.close(() => resolve()))
    })

    //opt.timeoutMs（ADR-065）：整個請求之時限；未回應與回應中斷於半途者皆於時限後 reject 同一訊息
    it('PROVIDE-009 伺服器不回應、或只回一半：opt.timeoutMs 後 reject Request failed: TimeoutError，不含網址與 token', async function() {
        for (let p of ['hang', 'half']) {
            let err = await rejectOf(`http://127.0.0.1:${PORT}/${p}?token=${SECRET}&x=syncAndReplaceTabs`, { timeoutMs: 200 })
            assert.strictEqual(err.message, 'Request failed: TimeoutError', p)
        }
    })

    it('PROVIDE-010 opt 未給、timeoutMs 無效（0、負數、超過 2147483647、非數字、null）或為數字字串：照常完成；時限未給或無效為 300000 ms；debug 為 true 時警告', async function() {
        //實際交給計時器之毫秒數（照常轉呼叫）
        let ms = []
        let fnTimeout = AbortSignal.timeout
        AbortSignal.timeout = (v) => {
            ms.push(v)
            return fnTimeout.call(AbortSignal, v)
        }
        //警告全文（同一鍵每個行程只警告一次，本檔只有本案給 debug）
        let warns = []
        let fnWarn = console.warn
        console.warn = (...args) => warns.push(args.join(' '))
        try {
            for (let opt of [undefined, {}, { timeoutMs: 0, debug: true }, { timeoutMs: -1 }, { timeoutMs: 2147483648 }, { timeoutMs: 'x' }, { timeoutMs: null }, { timeoutMs: '5000' }]) {
                assert.deepStrictEqual(await provideTabs(`http://127.0.0.1:${PORT}/ok`, 'apis', 'g', rows, opt), { nAdd: 1, nUpdate: 0, nDel: 0, nSame: 0 }, JSON.stringify(opt))
            }
            await provideTabs(`http://127.0.0.1:${PORT}/ok`, 'apis', 'g', rows, { timeoutMs: 1 }).catch(() => {}) //1 為合法之最小值，結果依當時快慢而定，只驗毫秒數
        }
        finally {
            AbortSignal.timeout = fnTimeout
            console.warn = fnWarn
        }
        assert.deepStrictEqual(ms, [300000, 300000, 300000, 300000, 300000, 300000, 300000, 5000, 1])
        assert.deepStrictEqual(warns, ['[provideTabs] invalid opt.timeoutMs: must be an integer from 1 to 2147483647, using default 300000'])
    })

    //fetch 例外：連線拒絕 → Error('Request failed: TypeError ECONNREFUSED')（err.name＋cause.code，不帶原 message）
    it('PROVIDE-001 連線拒絕：reject 之 Error 只含名稱與代碼、不含網址與 token', async function() {
        let err = await rejectOf(`http://127.0.0.1:${PORT_CLOSED}/syncAndReplaceTabs?token=${SECRET}&keyTable=apis`)
        assert.strictEqual(err.message, 'Request failed: TypeError ECONNREFUSED')
    })

    //fetch 例外：網址含 userinfo → fetch 之 TypeError 原文為含帳密之完整網址；無 cause.code
    it('PROVIDE-002 網址含 userinfo：reject 之 Error 不含帳密與網址', async function() {
        let err = await rejectOf(`http://user:${SECRET}-PW@127.0.0.1:${PORT_CLOSED}/syncAndReplaceTabs?token=${SECRET}&keyTable=apis`)
        assert.strictEqual(err.message, 'Request failed: TypeError')
    })

    //網址無法解析：送出前即拒絕，訊息為固定文字
    it('PROVIDE-003 網址無法解析：reject 之 Error 不含網址', async function() {
        let err = await rejectOf(`http://[${SECRET}/syncAndReplaceTabs?token=${SECRET}&keyTable=apis`)
        assert.strictEqual(err.message, 'invalid url: must be an http or https URL')
    })

    //參數於送出前檢核（同伺服器端之必要條件）：固定文字，不含輸入值
    it('PROVIDE-012 url、keyTable、group、rows 無效：送出前即 reject 固定文字之 Error，不送出、不含輸入值', async function() {
        bodies.length = 0
        let urlGood = `http://127.0.0.1:${PORT}/ok`
        let msgOf = async (...args) => {
            let err = null
            await provideTabs(...args).catch((e) => {
                err = e
            })
            assert.ok(err instanceof Error, `應以 Error reject（實得 ${String(err)}）`)
            return err.message
        }
        for (let v of [undefined, null, '', 5, {}, 'ftp://a.com/x', 'http:a.com', ` ${urlGood}`, `file:///${SECRET}`]) {
            assert.strictEqual(await msgOf(v, 'apis', 'g', rows), 'invalid url: must be an http or https URL', String(v))
        }
        for (let v of [undefined, null, '', 'users', SECRET, 'constructor', '__proto__', {}, ['apis']]) { //['apis'] 轉為字串即 'apis', 仍非字串
            assert.strictEqual(await msgOf(urlGood, v, 'g', rows), 'invalid keyTable: must be \'apis\'', String(v))
        }
        for (let v of [undefined, null, '', 5, {}, ['g']]) {
            assert.strictEqual(await msgOf(urlGood, 'apis', v, rows), 'invalid group: must be a non-empty string', String(v))
        }
        assert.strictEqual(await msgOf(urlGood, 'apis', 'g', []), 'invalid rows: must be a non-empty array')
        assert.strictEqual(await msgOf(urlGood, 'apis', 'g', 'x'), 'invalid rows: not an array')
        assert.strictEqual(bodies.length, 0, '不得送出任何請求')
    })

    //瀏覽器端可給相對網址（由頁面網址補成），故檢核時照收；Node 之 fetch 不收相對網址，其錯誤照既有方式回報
    it('PROVIDE-013 相對網址通過檢核而交給 fetch：送出之網址為所給之原字串', async function() {
        let calls = []
        let fnFetch = globalThis.fetch
        globalThis.fetch = async (u) => {
            calls.push(u)
            return { ok: true, json: async () => ({ state: 'success', msg: { nAdd: 1 } }) }
        }
        try {
            assert.deepStrictEqual(await provideTabs('/syncAndReplaceTabs?keyTable=apis', 'apis', 'g', rows), { nAdd: 1 })
        }
        finally {
            globalThis.fetch = fnFetch
        }
        assert.deepStrictEqual(calls, ['/syncAndReplaceTabs?keyTable=apis'])
    })

    //非 2xx：維持既有 Error 訊息（同 axios 格式，ADR-029）
    it('PROVIDE-004 非 2xx：reject Error 訊息維持 Request failed with status code N', async function() {
        let err = await rejectOf(`http://127.0.0.1:${PORT}/syncAndReplaceTabs?token=${SECRET}&keyTable=apis`)
        assert.strictEqual(err.message, 'Request failed with status code 500')
    })

    //srcKey 必填（規格 §9：不提供呼叫端相容；缺則於呼叫端即報錯、不送出）
    let urlOk = () => `http://127.0.0.1:${PORT}/syncAndReplaceTabs?token=${SECRET}&keyTable=apis`
    let rejectOfRows = async (rowsIn) => {
        bodies.length = 0
        let err = null
        await provideTabs(urlOk(), 'apis', 'g', rowsIn).then(() => {
            throw new Error('應 reject')
        }, (e) => {
            err = e
        })
        assert.ok(err instanceof Error, `reject 值應為 Error（實得 ${String(err)}）`)
        assert.strictEqual(bodies.length, 0, '缺 srcKey 不得送出任何請求')
        for (let s of [String(err.message), String(err.stack)]) {
            assert.ok(!s.includes(SECRET) && !s.includes('syncAndReplaceTabs'), '錯誤不含網址與 token')
        }
        return err
    }

    it('PROVIDE-011 非 2xx 而本體仍在傳送：回錯後即取消本體，連線不留到時限', async function() {
        let closed = null
        let pmClosed = new Promise((resolve) => {
            closed = resolve
        })
        let s = http.createServer((req, res) => {
            req.resume()
            res.once('close', () => closed(true))
            res.writeHead(503)
            res.write('busy') //本體不結束
        })
        await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve))
        try {
            let err = await rejectOf(`http://127.0.0.1:${s.address().port}/syncAndReplaceTabs?token=${SECRET}`, { timeoutMs: 15000 })
            assert.strictEqual(err.message, 'Request failed with status code 503')
            let tt = null
            let r = await Promise.race([pmClosed, new Promise((resolve) => {
                tt = setTimeout(() => resolve(false), 8000)
            })])
            clearTimeout(tt)
            assert.strictEqual(r, true, '遠早於 15 秒之時限')
        }
        finally {
            s.closeAllConnections()
            await new Promise((resolve) => s.close(resolve))
        }
    })

    it('PROVIDE-005 缺 srcKey（無該欄）→ 呼叫端即 reject、不送出；錯誤只含列索引、不含欄位值', async function() {
        let err = await rejectOfRows([{ name: 'SECRET-NAME', url: 'http://x/y' }])
        assert.strictEqual(err.message, 'invalid rows[0]: srcKey is required (non-empty string)')
        assert.ok(!err.message.includes('SECRET-NAME'))
    })

    it('PROVIDE-006 只送 id 而無 srcKey（不得以 id 代替）→ reject、不送出；srcKey 為空字串或非字串亦然', async function() {
        let err = await rejectOfRows([{ id: 'SECRET-ID', name: 'n', url: 'http://x/y' }])
        assert.strictEqual(err.message, 'invalid rows[0]: srcKey is required (non-empty string)')
        assert.ok(!err.message.includes('SECRET-ID'))
        for (let v of ['', null, 5, {}, ['a']]) {
            await rejectOfRows([{ srcKey: v, name: 'n', url: 'http://x/y' }])
        }
    })

    it('PROVIDE-007 混批：任一列缺 srcKey → 整批不送出（錯誤指出該列索引）；rows 非陣列、列非物件亦 reject', async function() {
        let err = await rejectOfRows([...rows, { name: 'n2', url: 'http://x/z' }])
        assert.strictEqual(err.message, 'invalid rows[1]: srcKey is required (non-empty string)')
        await rejectOfRows('x')
        await rejectOfRows(null)
        await rejectOfRows([null])
        await rejectOfRows([...rows, 5])
    })

    it('PROVIDE-008 帶 srcKey 者照常送出，且只送 srcKey 與白名單內之欄位——不送 id（外部不得指定內部 id）、不送本系統擁有欄位；srcKey 為 base64: 前綴者原樣送出（由伺服器還原）', async function() {
        bodies.length = 0
        let err = null
        await provideTabs(urlOk(), 'apis', 'g', [{ srcKey: 'k1', id: 'SECRET-ID', name: 'n', url: 'http://x/y', method: 'get', tokens: 'T', authType: 'bearer' }, { srcKey: 'base64:azI=', name: 'n2', url: 'http://x/z' }]).then(() => {
            throw new Error('應 reject（測試伺服器回 500）')
        }, (e) => {
            err = e
        })
        assert.strictEqual(err.message, 'Request failed with status code 500', '請求已送出（伺服器回 500）')
        assert.strictEqual(bodies.length, 1)
        assert.strictEqual(bodies[0].group, 'g')
        assert.deepStrictEqual(bodies[0].rows[0], { srcKey: 'k1', name: 'n', url: 'http://x/y', method: 'get' })
        assert.ok(!('id' in bodies[0].rows[0]) && !('id' in bodies[0].rows[1]), '不送 id')
        assert.strictEqual(bodies[0].rows[1].srcKey, 'base64:azI=')
        assert.ok(!JSON.stringify(bodies[0]).includes('SECRET-ID'))
    })

})
