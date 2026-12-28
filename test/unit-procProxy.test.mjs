//unit：server/procProxy.mjs（測試分頁 proxy，Node 內建 fetch）——起真 http server 直打 proxyRequest，不 mock 接縫。
//每條斷言對應 spec/流程_測試API.md「規則摘要」之契約與 ADR-029／ADR-031（請求內容原文送出、標頭表為唯一真理源、
//重複鍵不收斂、轉址逐跳檢核 isAllowTarget）／ADR-033、ADR-064（srLog 不含第三方憑證：標頭只記名稱、網址經 wsemi maskDiagHttpUrl〔keepPath〕、fetch 例外只記類別與代碼）。
//兩個 origin：主 server 11082、跨來源 server 11084；11083 保留為「無人監聽」。
//PROXY-024～026（ADR-034）：kpFunExt 入口 proxyRequestByUser 之依使用者占位（同一使用者處理中再送出 → requestInProgress、不送出）。
import assert from 'assert'
import http from 'http'
import zlib from 'zlib'
import cacheSt from 'wsemi/src/cacheSt.mjs'
import procProxy, { DEF_PROXY_MAX_BYTES } from '../server/procProxy.mjs'
import createTargetPolicy from '../server/proxyTargetPolicy.mjs'
import createLockSave from '../server/lockSave.mjs'
import procLang from '../server/procLang.mjs'


//本檔之目標皆為本機 127.0.0.1 之測試 server；內建位址政策預設拒絕本機位址（P1, ADR-049），故以放行清單只放行 127.0.0.1。
//政策本身之拒絕與放行由 unit-procProxyTarget 驗，本檔驗代發之契約（標頭、請求內容、轉址、log、占位）
let targetPolicy = createTargetPolicy({ allowList: ['127.0.0.1'] })

let PORT = 11082
let PORT2 = 11084 //跨來源（origin 含 port）轉址目標
let PORT_CLOSED = 11083 //無人監聽：連線拒絕 case
let BASE = `http://127.0.0.1:${PORT}`
let BASE2 = `http://127.0.0.1:${PORT2}`
let srvs = []
let received = [] //每次請求 server 端所見 { port, method, url, headers, raw }
let closed = [] //不結束之回應中, 連線已被對方關閉者之網址

function makeHandler(port) {
    return (req, res) => {
        let chunks = []
        req.on('data', (c) => chunks.push(c))
        req.on('end', () => {
            received.push({ port, method: req.method, url: req.url, headers: req.headers, raw: Buffer.concat(chunks).toString('utf8') })
            let p = req.url
            if (p.startsWith('/json')) {
                res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': ['a=1', 'b=2'], 'X-Resp': 'yes' })
                res.end('{"ok":true,"n":1}')
            }
            else if (p.startsWith('/protohdr')) {
                res.setHeader('__proto__', 'marker')
                res.setHeader('X-Ordinary', 'ok')
                res.writeHead(200, { 'Content-Type': 'application/json' })
                res.end('{}')
            }
            else if (p.startsWith('/arr')) {
                res.writeHead(200, { 'Content-Type': 'application/json' })
                res.end('[{"id":1},{"id":2}]')
            }
            else if (p.startsWith('/text')) {
                res.writeHead(200, { 'Content-Type': 'text/plain' })
                res.end('not json {')
            }
            else if (p.startsWith('/e404')) {
                res.writeHead(404, { 'Content-Type': 'application/json' })
                res.end('{"err":"nf"}')
            }
            else if (p.startsWith('/slow')) {
                setTimeout(() => {
                    res.writeHead(200)
                    res.end('late')
                }, 1500)
            }
            //回應本體大小 fixtures（ADR-065）：/size?n=<位元組數>[&gz=1][&endless=1]，內容為 'a'；endless 為送出 n 位元組後不結束之回應（資料量有上限, 被測物失效時亦不占用大量記憶體）
            else if (p.startsWith('/size')) {
                let u = new URL(p, 'http://x')
                let n = Number(u.searchParams.get('n'))
                if (u.searchParams.get('endless') === '1') {
                    res.writeHead(200)
                    res.on('close', () => {
                        closed.push(p)
                    })
                    res.write(Buffer.alloc(n, 97))
                    return
                }
                let body = Buffer.alloc(n, 97)
                if (u.searchParams.get('gz') === '1') {
                    res.writeHead(200, { 'Content-Encoding': 'gzip' })
                    res.end(zlib.gzipSync(body))
                    return
                }
                res.writeHead(200)
                res.end(body)
            }
            else if (p.startsWith('/bytes')) { //?hex=<十六進位之本體>
                res.writeHead(200)
                res.end(Buffer.from(new URL(p, 'http://x').searchParams.get('hex'), 'hex'))
            }
            else if (p.startsWith('/empty')) {
                res.writeHead(204)
                res.end()
            }
            //轉址 fixtures（ADR-031）
            else if (p.startsWith('/r302')) {
                res.writeHead(302, { Location: '/json' })
                res.end()
            }
            else if (p.startsWith('/rrel')) {
                res.writeHead(301, { Location: 'json' }) //相對路徑，須以當前 URL 解析
                res.end()
            }
            else if (p.startsWith('/rchain')) {
                res.writeHead(302, { Location: '/r302' }) //兩跳：/rchain → /r302 → /json
                res.end()
            }
            else if (p.startsWith('/r301p')) {
                res.writeHead(301, { Location: '/p' })
                res.end()
            }
            else if (p.startsWith('/r303p')) {
                res.writeHead(303, { Location: '/p' })
                res.end()
            }
            else if (p.startsWith('/r307p')) {
                res.writeHead(307, { Location: '/p' })
                res.end()
            }
            else if (p.startsWith('/rblock')) {
                res.writeHead(302, { Location: `${BASE}/deny` })
                res.end()
            }
            else if (p.startsWith('/rloop')) {
                res.writeHead(302, { Location: '/rloop' })
                res.end()
            }
            else if (p.startsWith('/rcross')) {
                res.writeHead(302, { Location: `${BASE2}/p` })
                res.end()
            }
            else if (p.startsWith('/rnoloc')) {
                res.writeHead(302)
                res.end('no location')
            }
            else if (p.startsWith('/rftp')) {
                res.writeHead(302, { Location: 'ftp://127.0.0.1/x' })
                res.end()
            }
            //轉址網址夾第三方憑證之 fixtures（ADR-033、ADR-064：srLog 之網址一律經 maskDiagHttpUrl）；前綴 /xs 不與上方任一前綴相撞
            else if (p.startsWith('/xsblock')) {
                res.writeHead(302, { Location: `${BASE}/deny?token=SYNTH-REDIR-SECRET` })
                res.end()
            }
            else if (p.startsWith('/xsloop')) {
                res.writeHead(302, { Location: '/xsloop?token=SYNTH-LOOP-SECRET' })
                res.end()
            }
            else if (p.startsWith('/xsftp')) {
                res.writeHead(302, { Location: 'ftp://user:SYNTH-FTP-SECRET@127.0.0.1/x' })
                res.end()
            }
            else if (p.startsWith('/xsbadloc')) {
                res.writeHead(302, { Location: 'http://[SYNTH-BADLOC-SECRET' })
                res.end()
            }
            else {
                res.writeHead(200, { 'Content-Type': 'application/json' })
                res.end('{"echo":true}')
            }
        })
    }
}

function listen(port) {
    return new Promise((resolve, reject) => {
        let srv = http.createServer(makeHandler(port))
        srv.on('error', reject)
        srv.listen(port, '127.0.0.1', () => resolve(srv))
    })
}

async function startServers() {
    srvs = [await listen(PORT), await listen(PORT2)]
}

function stopServers() {
    return Promise.all(srvs.map((srv) => new Promise((resolve) => srv.close(() => resolve())))).then(() => {
        srvs = []
    })
}

function lastReceived() {
    return received[received.length - 1]
}

function urlsReceived() {
    return received.map((g) => g.url)
}


describe('unit-procProxy', function() {
    this.timeout(20000)

    let logs = []
    let srLog = { error: (o) => logs.push(o), warn: (o) => logs.push(o), info: (o) => logs.push(o) }
    let { proxyRequest, close: closeMain } = procProxy({ srLog, targetPolicy })

    before(async function() {
        await startServers()
    })

    after(async function() {
        await closeMain()
        await stopServers()
    })

    beforeEach(function() {
        received = []
        logs = []
    })


    //契約「請求內容原文送出」：字串 body 原封位元組送達（含非法 JSON、含前後空白），不解析、不驗證、不代換；明給之 Content-Type 保留
    it('PROXY-001 非法 JSON 字串 body 原封送達、Content-Type 保留', async function() {
        let raw = '  {"a":1,}  '
        let r = await proxyRequest({ method: 'POST', url: `${BASE}/p`, headers: { 'Content-Type': 'application/json' }, body: raw })
        assert.strictEqual(r.status, 200)
        let g = lastReceived()
        assert.strictEqual(g.raw, raw, 'server 應收到與輸入逐字相同之 body')
        assert.strictEqual(g.headers['content-type'], 'application/json')
        assert.strictEqual(g.headers['content-length'], String(Buffer.byteLength(raw)))
    })

    //契約「空白則不帶 body」：'' / undefined → 無 body、無 content-type、content-length 為 0 或不存在
    it('PROXY-002 空字串／undefined body 不帶 body', async function() {
        for (let body of ['', undefined]) {
            await proxyRequest({ method: 'POST', url: `${BASE}/p`, headers: {}, body })
            let g = lastReceived()
            assert.strictEqual(g.raw, '', `body=${JSON.stringify(body)} 時 server 應收到空 body`)
            assert.strictEqual(g.headers['content-type'], undefined, '不得補任何 Content-Type')
            assert.ok(g.headers['content-length'] === undefined || g.headers['content-length'] === '0')
        }
    })

    //契約「不補 Content-Type；標頭表為唯一真理源」：字串 body 未給 Content-Type → 不補（fetch 對字串 body 會補 text/plain，故改送位元組）
    it('PROXY-003 字串 body 未給 Content-Type 時不補', async function() {
        await proxyRequest({ method: 'POST', url: `${BASE}/p`, headers: {}, body: 'plain text body' })
        let g = lastReceived()
        assert.strictEqual(g.raw, 'plain text body')
        assert.strictEqual(g.headers['content-type'], undefined)
    })

    //向後相容（非本前端之其他呼叫端）：物件／陣列 body 以 JSON 序列化送出；無 Content-Type 補 application/json，有給則不覆蓋（物件型與鍵值對型標頭皆算「有給」）
    it('PROXY-004 物件／陣列 body 序列化送出、無 Content-Type 才補 application/json', async function() {
        await proxyRequest({ method: 'POST', url: `${BASE}/p`, headers: {}, body: { a: 1 } })
        let g1 = lastReceived()
        assert.strictEqual(g1.raw, '{"a":1}')
        assert.strictEqual(g1.headers['content-type'], 'application/json')

        await proxyRequest({ method: 'PUT', url: `${BASE}/p`, headers: { 'content-type': 'application/vnd.x+json' }, body: [1, 2] })
        let g2 = lastReceived()
        assert.strictEqual(g2.raw, '[1,2]')
        assert.strictEqual(g2.headers['content-type'], 'application/vnd.x+json', '呼叫端已給之 Content-Type 不得被覆蓋')

        await proxyRequest({ method: 'POST', url: `${BASE}/p`, headers: [['Content-Type', 'text/plain']], body: { a: 1 } })
        assert.strictEqual(lastReceived().headers['content-type'], 'text/plain', '鍵值對型標頭已給之 Content-Type 亦不得被覆蓋')
    })

    //R-KEY-01：回應標頭名由目標伺服器決定，原型鍵名（__proto__）亦須為自有資料屬性，不得因一般指派被忽略而遺失；其餘標頭、輸出形狀（一般物件）不變
    it('PROXY-R-001 回應標頭含 __proto__：保留為自有屬性，headers 仍為一般物件', async function() {
        let r = await proxyRequest({ method: 'GET', url: `${BASE}/protohdr`, headers: {} })
        assert.strictEqual(r.status, 200)
        assert.strictEqual(Object.getPrototypeOf(r.headers), Object.prototype)
        assert.strictEqual(Object.getOwnPropertyDescriptor(r.headers, '__proto__').value, 'marker')
        assert.strictEqual(r.headers['x-ordinary'], 'ok')
        assert.ok(JSON.stringify(r.headers).includes('"__proto__":"marker"'))
    })

    //回應契約（對齊改造前 axios 輸出形狀）：可 parse 者回物件／陣列，否則原文；status / statusText / headers / durationMs 齊備；
    //4xx 視為有回應不 reject；set-cookie 多值為陣列；204 空 body 回 ''
    it('PROXY-005 回應形狀：JSON parse／原文／狀態／標頭／耗時；4xx 不 reject；set-cookie 陣列', async function() {
        let r1 = await proxyRequest({ method: 'GET', url: `${BASE}/json` })
        assert.deepStrictEqual(r1.data, { ok: true, n: 1 })
        assert.strictEqual(r1.status, 200)
        assert.strictEqual(r1.statusText, 'OK')
        assert.strictEqual(r1.headers['x-resp'], 'yes')
        assert.deepStrictEqual(r1.headers['set-cookie'], ['a=1', 'b=2'])
        assert.ok(typeof r1.durationMs === 'number' && r1.durationMs >= 0)

        let r2 = await proxyRequest({ method: 'GET', url: `${BASE}/arr` })
        assert.deepStrictEqual(r2.data, [{ id: 1 }, { id: 2 }])

        let r3 = await proxyRequest({ method: 'GET', url: `${BASE}/text` })
        assert.strictEqual(r3.data, 'not json {')

        let r4 = await proxyRequest({ method: 'GET', url: `${BASE}/e404` })
        assert.strictEqual(r4.status, 404)
        assert.deepStrictEqual(r4.data, { err: 'nf' })

        let r5 = await proxyRequest({ method: 'GET', url: `${BASE}/empty` })
        assert.strictEqual(r5.status, 204)
        assert.strictEqual(r5.data, '')
    })

    //失敗路徑：逾時 → reject 'errProxyRequestFailed'（前端依 lang 顯示），srLog.error 記 event、err-key 與錯誤名稱（ADR-033：只記 err.name＋cause.code，不記 message）
    it('PROXY-006 逾時 reject errProxyRequestFailed 並 log 錯誤名稱', async function() {
        let t0 = Date.now()
        await assert.rejects(proxyRequest({ method: 'GET', url: `${BASE}/slow`, timeout: 300 }), (e) => e === 'errProxyRequestFailed')
        assert.ok(Date.now() - t0 < 1400, '應於 timeout 附近即 reject，不等 server 回應')
        let log = logs.find((o) => o.event === 'proxyRequest-fetch')
        assert.deepStrictEqual(log, { event: 'proxyRequest-fetch', err: 'errProxyRequestFailed', errName: 'TimeoutError', errCode: '' }, `srLog.error 應為逾時之名稱（實得 ${JSON.stringify(log)}）`)
        await new Promise((resolve) => setTimeout(resolve, 1300)) //等 server 端 slow 回應結束，避免影響下一 case
    })

    //失敗路徑：連線拒絕（無人監聽）→ reject 'errProxyRequestFailed'，log 記 cause.code（代碼形狀才記）
    it('PROXY-007 連線拒絕 reject errProxyRequestFailed 並 log cause.code', async function() {
        await assert.rejects(proxyRequest({ method: 'GET', url: `http://127.0.0.1:${PORT_CLOSED}/` }), (e) => e === 'errProxyRequestFailed')
        let log = logs.find((o) => o.event === 'proxyRequest-fetch')
        assert.deepStrictEqual(log, { event: 'proxyRequest-fetch', err: 'errProxyRequestFailed', errName: 'TypeError', errCode: 'ECONNREFUSED' }, `log 應含連線拒絕代碼（實得 ${JSON.stringify(log)}）`)
    })

    //前置檢核：url 空／非 http(s)／非法 → 'errReqUrlInvalid'；isAllowTarget 回 false → 'errReqTargetNotAllowed'（皆不打網路）
    it('PROXY-008 url 檢核與 isAllowTarget', async function() {
        for (let url of ['', 'notaurl', 'ftp://x/', 'http://']) {
            await assert.rejects(proxyRequest({ url }), (e) => e === 'errReqUrlInvalid', `url=${JSON.stringify(url)}`)
        }
        let { proxyRequest: pr2 } = procProxy({ srLog, targetPolicy, isAllowTarget: (u) => !u.includes('deny') })
        await assert.rejects(pr2({ url: `${BASE}/deny` }), (e) => e === 'errReqTargetNotAllowed')
        assert.strictEqual(received.length, 0, '檢核失敗不得打到目標')
        let r = await pr2({ url: `${BASE}/ok` })
        assert.strictEqual(r.status, 200)
    })

    //query 併入 URL（保留 url 既有 query；非 ASCII 值 percent-encoding）；標頭：剝除 host / content-length / hop-by-hop，其餘原樣轉送
    it('PROXY-009 query 併入與標頭剝除規則', async function() {
        await proxyRequest({
            method: 'POST',
            url: `${BASE}/q?keep=1`,
            query: { k: '中文 值', n: 2 },
            headers: { 'Host': 'evil.example', 'Content-Length': '999', 'Connection': 'close', 'Keep-Alive': 'timeout=5', 'Transfer-Encoding': 'chunked', 'X-Custom': 'v1', 'Cookie': 'a=1' },
            body: 'xx',
        })
        let g = lastReceived()
        assert.strictEqual(g.url, '/q?keep=1&k=%E4%B8%AD%E6%96%87+%E5%80%BC&n=2')
        assert.strictEqual(g.headers['host'], `127.0.0.1:${PORT}`, 'Host 由連線層決定')
        assert.strictEqual(g.headers['content-length'], '2', 'Content-Length 由實際 body 決定')
        assert.strictEqual(g.headers['transfer-encoding'], undefined)
        assert.strictEqual(g.headers['keep-alive'], undefined)
        assert.strictEqual(g.headers['x-custom'], 'v1', '自訂標頭原樣轉送')
        assert.strictEqual(g.headers['cookie'], 'a=1')
    })

    //GET / HEAD 不帶 body（fetch 對 GET/HEAD 帶 body 會拋錯，proxy 須先剝）
    it('PROXY-010 GET/HEAD 給了 body 亦不送且不拋錯', async function() {
        let r = await proxyRequest({ method: 'GET', url: `${BASE}/json`, body: '{"x":1}' })
        assert.strictEqual(r.status, 200)
        assert.strictEqual(lastReceived().raw, '')
        let r2 = await proxyRequest({ method: 'HEAD', url: `${BASE}/json`, body: 'x' })
        assert.strictEqual(r2.status, 200)
        assert.strictEqual(r2.data, '', '無本體者為空字串')
        assert.strictEqual(lastReceived().method, 'HEAD')
    })

    //ADR-031「重複鍵不收斂」：有序鍵值對之 query 逐對 append（?id=1&id=2）；重複標頭依 Fetch 標準合併（', '；cookie 為 '; '）；
    //物件型 query 值為陣列＝同鍵多值（向後相容）；非法標頭名 → errProxyRequestFailed 並 log（不外洩 TypeError）
    it('PROXY-011 重複鍵：query 各自 append、標頭合併、cookie 以 ; 合併', async function() {
        await proxyRequest({
            method: 'POST',
            url: `${BASE}/q`,
            query: [['id', '1'], ['id', '2'], ['k', 'v']],
            headers: [['X-Dup', 'a'], ['X-Dup', 'b'], ['Cookie', 'a=1'], ['Cookie', 'b=2'], ['X-One', '1']],
            body: 'x',
        })
        let g = lastReceived()
        assert.strictEqual(g.url, '/q?id=1&id=2&k=v', '重複 query 鍵各自送達')
        assert.strictEqual(g.headers['x-dup'], 'a, b', '重複標頭依 Fetch 標準以 ", " 合併')
        assert.strictEqual(g.headers['cookie'], 'a=1; b=2', 'cookie 以 "; " 合併')
        assert.strictEqual(g.headers['x-one'], '1')

        await proxyRequest({ url: `${BASE}/q`, query: { id: ['1', '2'], n: 3 } })
        assert.strictEqual(lastReceived().url, '/q?id=1&id=2&n=3', '物件型 query 之陣列值為同鍵多值')

        await assert.rejects(proxyRequest({ url: `${BASE}/p`, headers: [['Bad Name', 'x']] }), (e) => e === 'errProxyRequestFailed')
        assert.ok(logs.some((o) => o.event === 'proxyRequest-headers'), '非法標頭名應 log proxyRequest-headers')
    })

    //ADR-031「轉址手動跟隨」：302 → 最終回應；相對 Location 以當前 URL 解析；多跳；3xx 無 Location 視為最終回應（原樣回 3xx）
    it('PROXY-012 轉址跟隨：絕對／相對 Location、多跳、無 Location 之 3xx 原樣回傳', async function() {
        let r1 = await proxyRequest({ url: `${BASE}/r302` })
        assert.strictEqual(r1.status, 200)
        assert.deepStrictEqual(r1.data, { ok: true, n: 1 })
        assert.deepStrictEqual(urlsReceived(), ['/r302', '/json'])

        received = []
        let r2 = await proxyRequest({ url: `${BASE}/rrel` })
        assert.strictEqual(r2.status, 200)
        assert.deepStrictEqual(urlsReceived(), ['/rrel', '/json'], '相對 Location 應以當前 URL 解析')

        received = []
        let r3 = await proxyRequest({ url: `${BASE}/rchain` })
        assert.strictEqual(r3.status, 200)
        assert.deepStrictEqual(urlsReceived(), ['/rchain', '/r302', '/json'])

        received = []
        let r4 = await proxyRequest({ url: `${BASE}/rnoloc` })
        assert.strictEqual(r4.status, 302, '無 Location 之 3xx 視為最終回應')
        assert.strictEqual(r4.data, 'no location')
        assert.deepStrictEqual(urlsReceived(), ['/rnoloc'])
    })

    //ADR-031：方法／body 改寫依 Fetch 標準 §4.4——301/302 之 POST 與 303 改 GET 並丟 body 與 content-* 標頭；307 保留方法與 body
    it('PROXY-013 轉址之方法／body 改寫：301/302/303 → GET 無 body；307 保留 POST 與 body', async function() {
        for (let p of ['/r301p', '/r303p']) {
            received = []
            let r = await proxyRequest({ method: 'POST', url: `${BASE}${p}`, headers: { 'Content-Type': 'text/plain', 'X-Keep': 'k' }, body: 'BODY' })
            assert.strictEqual(r.status, 200)
            let g = lastReceived()
            assert.strictEqual(g.url, '/p')
            assert.strictEqual(g.method, 'GET', `${p} 後應改為 GET`)
            assert.strictEqual(g.raw, '', `${p} 後不得再帶 body`)
            assert.strictEqual(g.headers['content-type'], undefined, `${p} 後應移除 content-type`)
            assert.strictEqual(g.headers['x-keep'], 'k', '其他標頭保留')
        }
        received = []
        let r = await proxyRequest({ method: 'POST', url: `${BASE}/r307p`, headers: { 'Content-Type': 'text/plain' }, body: 'BODY' })
        assert.strictEqual(r.status, 200)
        let g = lastReceived()
        assert.strictEqual(g.method, 'POST', '307 應保留方法')
        assert.strictEqual(g.raw, 'BODY', '307 應保留 body')
        assert.strictEqual(g.headers['content-type'], 'text/plain')
    })

    //ADR-031「每一跳重新檢核 isAllowTarget」：合法首跳 302 到不允許之位址 → reject errReqTargetNotAllowed、不允許之位址不得被打到、log 帶 err-key
    it('PROXY-014 轉址逐跳檢核 isAllowTarget：合法首跳轉到不允許位址即拒絕', async function() {
        let { proxyRequest: pr2 } = procProxy({ srLog, targetPolicy, isAllowTarget: (u) => !u.includes('deny') })
        await assert.rejects(pr2({ url: `${BASE}/rblock` }), (e) => e === 'errReqTargetNotAllowed')
        assert.deepStrictEqual(urlsReceived(), ['/rblock'], '不允許之轉址目標不得被打到')
        let log = logs.find((o) => o.event === 'proxyRequest-redirect')
        assert.ok(log && log.err === 'errReqTargetNotAllowed' && /deny/.test(log.msg), `應 log 轉址拒絕細節（實得 ${JSON.stringify(log)}）`)
    })

    //ADR-031：跳數上限 20（同瀏覽器／undici）→ errProxyRequestFailed 並 log；非 http(s) 之 Location → errProxyRequestFailed
    it('PROXY-015 轉址上限與非 http(s) Location', async function() {
        await assert.rejects(proxyRequest({ url: `${BASE}/rloop` }), (e) => e === 'errProxyRequestFailed')
        assert.strictEqual(received.length, 21, '首跳 + 20 跳後即停止（不無限跟隨）')
        let log = logs.find((o) => o.event === 'proxyRequest-redirect')
        assert.ok(log && /too many redirects/.test(log.msg), `應 log 跳數超限（實得 ${JSON.stringify(log)}）`)

        received = []
        logs = []
        await assert.rejects(proxyRequest({ url: `${BASE}/rftp` }), (e) => e === 'errProxyRequestFailed')
        assert.deepStrictEqual(urlsReceived(), ['/rftp'])
        assert.ok(logs.some((o) => o.event === 'proxyRequest-redirect' && /unsupported redirect protocol/.test(o.msg)))
    })

    //ADR-031：跨來源（origin 含 port）轉址剝除 Authorization（Fetch 標準）；同來源保留
    it('PROXY-016 跨來源轉址剝除 Authorization、同來源保留', async function() {
        let r = await proxyRequest({ url: `${BASE}/rcross`, headers: { 'Authorization': 'Bearer t', 'X-Custom': 'v' } })
        assert.strictEqual(r.status, 200)
        let g = lastReceived()
        assert.strictEqual(g.port, PORT2, '應打到跨來源目標')
        assert.strictEqual(g.headers['authorization'], undefined, '跨來源轉址不得帶 Authorization')
        assert.strictEqual(g.headers['x-custom'], 'v', '其他標頭保留')

        received = []
        await proxyRequest({ url: `${BASE}/r302`, headers: { Authorization: 'Bearer t' } })
        assert.strictEqual(lastReceived().headers['authorization'], 'Bearer t', '同來源轉址保留 Authorization')
    })

    //--- ADR-033（w-web-sso tmp/sso-token-leak-全盤.md P10／B-6）：代打請求之第三方憑證不得進 srLog；回前端之 err-key 不變 ---

    //srLog 全部紀錄序列化後不得含任一合成秘密
    function assertLogsNoSecret(secrets) {
        let s = JSON.stringify(logs)
        for (let x of secrets) {
            assert.ok(!s.includes(x), `srLog 不得含「${x}」（實得 ${s}）`)
        }
    }

    //標頭值非法（CR/LF 注入、NUL、非 latin1）：Headers.append 之 TypeError 原文含標頭值 → 只記標頭名與固定原因
    let casesHeaderValue = [
        ['PROXY-017a', 'CR/LF', 'X-Api-Key', 'SYNTH-HDR-SECRET\r\nX-Evil: 1'],
        ['PROXY-017b', 'NUL', 'X-Nul', 'a\u0000SYNTH-HDR-SECRET'],
        ['PROXY-017c', '非 latin1', 'X-Cjk', '中SYNTH-HDR-SECRET'],
    ]
    for (let [id, label, k, v] of casesHeaderValue) {
        it(`${id} 非法標頭值（${label}）：srLog 只記標頭名與固定原因，不含值與錯誤原文`, async function() {
            await assert.rejects(proxyRequest({ url: `${BASE}/p`, headers: [['X-Ok', '1'], [k, v]] }), (e) => e === 'errProxyRequestFailed')
            assert.deepStrictEqual(logs, [{ event: 'proxyRequest-headers', err: 'errProxyRequestFailed', header: k, reason: 'invalidHeaderValue' }], `標頭 ${k}`)
            assertLogsNoSecret(['SYNTH-HDR-SECRET'])
            assert.strictEqual(received.length, 0, '標頭非法不得送出')
        })
    }

    //標頭名非法（使用者把「Authorization: Bearer …」整行貼進名稱欄）：名稱本身即含憑證 → 名稱依權杖遮罩
    it('PROXY-018 非法標頭名：名稱經 maskDiagToken 遮罩、不含憑證', async function() {
        let name = 'Authorization: Bearer SYNTH-NAME-SECRET-0123'
        await assert.rejects(proxyRequest({ url: `${BASE}/p`, headers: [[name, 'x']] }), (e) => e === 'errProxyRequestFailed')
        assert.deepStrictEqual(logs, [{ event: 'proxyRequest-headers', err: 'errProxyRequestFailed', header: 'Auth...0123(len=44)', reason: 'invalidHeaderName' }])
        assertLogsNoSecret(['SYNTH-NAME-SECRET'])
        assert.strictEqual(received.length, 0)
    })

    //網址含 userinfo（第三方帳密）：fetch 拋 TypeError，其 message 為含帳密之完整網址 → 只記 err.name＋cause.code
    it('PROXY-019 網址含 userinfo：fetch 例外只記名稱與代碼、不含帳密與網址', async function() {
        await assert.rejects(proxyRequest({ url: `http://user:SYNTH-PW-SECRET@127.0.0.1:${PORT}/json?token=SYNTH-URL-SECRET` }), (e) => e === 'errProxyRequestFailed')
        assert.deepStrictEqual(logs, [{ event: 'proxyRequest-fetch', err: 'errProxyRequestFailed', errName: 'TypeError', errCode: '' }])
        assertLogsNoSecret(['SYNTH-PW-SECRET', 'SYNTH-URL-SECRET'])
        assert.strictEqual(received.length, 0)
    })

    //轉址錯誤之網址一律經 maskDiagHttpUrl（keepPath；捨棄 query、userinfo；無法解析 → (invalid-url)）：不允許之目標／超限／非 http(s)／Location 無法解析
    it('PROXY-020 轉址目標不允許（Location 帶 query 權杖）：srLog 之網址經 maskDiagHttpUrl', async function() {
        let { proxyRequest: pr2 } = procProxy({ srLog, targetPolicy, isAllowTarget: (u) => !u.includes('deny') })
        await assert.rejects(pr2({ url: `${BASE}/xsblock` }), (e) => e === 'errReqTargetNotAllowed')
        assert.deepStrictEqual(logs, [{ event: 'proxyRequest-redirect', err: 'errReqTargetNotAllowed', reason: 'isAllowTarget', msg: `redirect target not allowed: ${BASE}/deny` }])
        assertLogsNoSecret(['SYNTH-REDIR-SECRET'])
        assert.ok(!urlsReceived().some((u) => u.startsWith('/deny')), '不允許之轉址目標不得被打到')
    })

    it('PROXY-021 轉址超限（每跳 Location 帶 query 權杖）：srLog 之網址經 maskDiagHttpUrl', async function() {
        await assert.rejects(proxyRequest({ url: `${BASE}/xsloop` }), (e) => e === 'errProxyRequestFailed')
        assert.deepStrictEqual(logs, [{ event: 'proxyRequest-redirect', err: 'errProxyRequestFailed', msg: `too many redirects (> 20), last: ${BASE}/xsloop` }])
        assertLogsNoSecret(['SYNTH-LOOP-SECRET'])
    })

    it('PROXY-022 轉址非 http(s)（Location 含 userinfo 帳密）：srLog 之網址經 maskDiagHttpUrl', async function() {
        await assert.rejects(proxyRequest({ url: `${BASE}/xsftp` }), (e) => e === 'errProxyRequestFailed')
        assert.deepStrictEqual(logs, [{ event: 'proxyRequest-redirect', err: 'errProxyRequestFailed', msg: 'unsupported redirect protocol: ftp:' }])
        assertLogsNoSecret(['SYNTH-FTP-SECRET'])
    })

    it('PROXY-023 轉址 Location 無法解析：srLog 記 (invalid-url)、不含原值', async function() {
        await assert.rejects(proxyRequest({ url: `${BASE}/xsbadloc` }), (e) => e === 'errProxyRequestFailed')
        assert.deepStrictEqual(logs, [{ event: 'proxyRequest-redirect', err: 'errProxyRequestFailed', msg: 'invalid redirect location: (invalid-url)' }])
        assertLogsNoSecret(['SYNTH-BADLOC-SECRET'])
    })

    //--- ADR-065：輸入之檢核與兩個上限 ---

    //method 未給為 GET；給了而非有效字串者拒絕（原當成 GET 送出）
    it('PROXY-027 method：未給為 GET；空字串、數字、null、物件、陣列、不合法之方法名（含空白、控制字元、非 ASCII）→ errReqMethodInvalid、不送出；字串不分大小寫照常', async function() {
        for (let v of ['', 5, null, {}, ['POST'], true, 'GE T', 'GET ', 'GET\n', 'po\u017ft', '取得', 'G/T']) { //'po\u017ft' 轉大寫即為 POST
            await assert.rejects(proxyRequest({ url: `${BASE}/json`, method: v }), (e) => e === 'errReqMethodInvalid', JSON.stringify(v))
        }
        assert.strictEqual(received.length, 0, '不得送出')
        await proxyRequest({ url: `${BASE}/json` })
        await proxyRequest({ url: `${BASE}/json`, method: undefined })
        await proxyRequest({ url: `${BASE}/json`, method: 'delete' })
        assert.deepStrictEqual(received.map((r) => r.method), ['GET', 'GET', 'DELETE'])
    })

    //headers、query 之值：不可轉為字串者拒絕整個請求（原以 String() 轉成 'null'、'[object Object]' 送出）
    it('PROXY-028 標頭與 query 之值為 null、undefined、物件、陣列、NaN、Infinity、函數、bigint → errReqParamInvalid、不送出（鍵值對與物件兩種形狀）；數字、布林、空字串照常', async function() {
        let bads = [null, undefined, {}, NaN, Infinity, () => 1, Symbol('s'), 7n]
        for (let key of ['headers', 'query']) {
            for (let v of bads) {
                await assert.rejects(proxyRequest({ url: `${BASE}/json`, [key]: [['X-Ok', '1'], ['X-A', v]] }), (e) => e === 'errReqParamInvalid', `${key} 鍵值對 ${String(v)}`)
                await assert.rejects(proxyRequest({ url: `${BASE}/json`, [key]: { 'X-A': v } }), (e) => e === 'errReqParamInvalid', `${key} 物件 ${String(v)}`)
                await assert.rejects(proxyRequest({ url: `${BASE}/json`, [key]: { 'X-A': ['1', v] } }), (e) => e === 'errReqParamInvalid', `${key} 物件之多值 ${String(v)}`)
            }
            await assert.rejects(proxyRequest({ url: `${BASE}/json`, [key]: [['X-A', ['1']]] }), (e) => e === 'errReqParamInvalid', `${key} 鍵值對之值為陣列`)
        }
        assert.strictEqual(received.length, 0, '不得送出')
        assert.deepStrictEqual(logs, [], '不記錄（由 kpFunExt 之邊界記鍵）')
        await proxyRequest({ url: `${BASE}/json`, headers: [['X-N', 5], ['X-B', false], ['X-E', '']], query: { n: 1.5, b: true, e: '' } })
        let h = lastReceived().headers
        assert.deepStrictEqual([h['x-n'], h['x-b'], h['x-e']], ['5', 'false', ''])
        assert.strictEqual(lastReceived().url, '/json?n=1.5&b=true&e=')
        //鍵值對陣列中不是鍵值對或鍵不是有效字串之項略過，其餘照送
        let ps = ['ab', null, ['', 'x'], [5, 'x'], ['X-Ok', '1']]
        await proxyRequest({ url: `${BASE}/json`, headers: ps, query: ps })
        assert.deepStrictEqual([lastReceived().headers['x-ok'], lastReceived().headers.a], ['1', undefined])
        assert.strictEqual(lastReceived().url, '/json?X-Ok=1')
    })

    //timeout：上限 300000；超過者拒絕而不靜默改值。未給或無效取預設 30000（以立即完成之請求驗不被拒）
    it('PROXY-029 timeout：300000 照常；300001、數字字串 \'300001\'、超過計時器上限或安全整數者、大於上限之小數與 Infinity → errReqTimeoutTooLong、不送出；未給、0、負數、小數、非數字取預設；數字字串以轉換值為準', async function() {
        for (let v of [300001, '300001', 600000, 2 ** 31, 1e15, 1e20, '9007199254740993', 300000.5, Infinity]) {
            await assert.rejects(proxyRequest({ url: `${BASE}/json`, timeout: v }), (e) => e === 'errReqTimeoutTooLong', String(v))
        }
        assert.strictEqual(received.length, 0, '不得送出')
        //實際交給計時器之毫秒數（照常轉呼叫）
        let ms = []
        let fnTimeout = AbortSignal.timeout
        AbortSignal.timeout = (v) => {
            ms.push(v)
            return fnTimeout.call(AbortSignal, v)
        }
        try {
            for (let v of [300000, '300000', undefined, null, 0, -1, 1.5, 'x', {}, NaN]) {
                assert.strictEqual((await proxyRequest({ url: `${BASE}/json`, timeout: v })).status, 200, String(v))
            }
            await proxyRequest({ url: `${BASE}/json`, timeout: 1 }).catch(() => {}) //1 為合法之最小值，結果依當時快慢而定，只驗毫秒數
        }
        finally {
            AbortSignal.timeout = fnTimeout
        }
        assert.deepStrictEqual(ms, [300000, 300000, 30000, 30000, 30000, 30000, 30000, 30000, 30000, 30000, 1])
        await assert.rejects(proxyRequest({ url: `${BASE}/slow`, timeout: '200' }), (e) => e === 'errProxyRequestFailed', '數字字串 200 為 200 ms，早於目標之 1500 ms')
    })

    //語系文字所寫之上限與程式之上限為同一數值（兩處分列，以此案守住）
    it('PROXY-030 新增之四個語系鍵中英文皆有；等候時間上限之文字含 300000', function() {
        let kp = procLang({})
        for (let k of ['errReqMethodInvalid', 'errReqParamInvalid', 'errReqTimeoutTooLong', 'errProxyResponseTooLarge']) {
            assert.ok(kp.eng[k] && kp.cht[k] && kp.eng[k] !== kp.cht[k], k)
        }
        assert.ok(kp.eng.errReqTimeoutTooLong.includes('300000') && kp.cht.errReqTimeoutTooLong.includes('300000'))
    })

    //回應本體上限（opt.maxBytes；WWebApi 之 opt.proxyMaxBytes）：以解碼後之位元組計，邊讀邊計數
    it('PROXY-031 回應本體恰為上限者照常、多 1 位元組即 errProxyResponseTooLarge；壓縮之回應以解碼後之大小計；記錄只含鍵與跳數', async function() {
        let { proxyRequest: pr, close } = procProxy({ srLog, targetPolicy, maxBytes: 1000 })
        try {
            for (let gz of ['', '&gz=1']) {
                let r = await pr({ url: `${BASE}/size?n=1000${gz}` })
                assert.strictEqual(r.data, 'a'.repeat(1000))
                logs.length = 0
                await assert.rejects(pr({ url: `${BASE}/size?n=1001${gz}` }), (e) => e === 'errProxyResponseTooLarge', gz)
                assert.deepStrictEqual(logs, [{ event: 'proxyRequest-response', err: 'errProxyResponseTooLarge', hop: 0 }])
            }
            //不給 maxBytes 者取預設 50 MiB（README〈Breaking changes since 1.1.135〉之 52428800），1001 位元組照常
            assert.strictEqual(DEF_PROXY_MAX_BYTES, 52428800)
            assert.strictEqual((await proxyRequest({ url: `${BASE}/size?n=1001` })).data.length, 1001)
        }
        finally {
            await close()
        }
    })

    it('PROXY-032 不結束之回應：超過上限即中止連線（目標端之連線被關閉），不等到逾時', async function() {
        let { proxyRequest: pr, close } = procProxy({ srLog, targetPolicy, maxBytes: 100000 })
        try {
            closed.length = 0
            await assert.rejects(pr({ url: `${BASE}/size?n=200000&endless=1`, timeout: 15000 }), (e) => e === 'errProxyResponseTooLarge')
            while (closed.length === 0) { //逾時由 mocha 之上限處理
                await new Promise((resolve) => setTimeout(resolve, 10))
            }
        }
        finally {
            await close()
        }
    })

    //文字解碼同 Response.text()：UTF-8、去 BOM、跨區塊之多位元組字元完整、不合法之位元組成為 U+FFFD
    it('PROXY-033 回應文字之解碼：含 BOM、多位元組字元、不完整之尾端', async function() {
        for (let [hex, want] of [['efbbbf61', 'a'], ['e4b8ade69687', '中文'], ['61e4b8', 'a\ufffd'], ['', '']]) {
            assert.strictEqual((await proxyRequest({ url: `${BASE}/bytes?hex=${hex}` })).data, want, hex)
        }
    })

    //--- ADR-034（按鈕雙擊防護，後端依使用者占位）：kpFunExt 入口 proxyRequestByUser 以「proxyRequest:<userId>」占位，
    //    同一使用者之請求處理中再送出 → reject 'requestInProgress'、不送出（不排隊：送出對目標可能有副作用）；不同使用者互不影響；結束（含失敗）即釋放 ---
    describe('proxyRequestByUser（依使用者占位，ADR-034）', function() {

        //與 WWebApi 注入者同一實作；cacheSt 有 TTL 偵測 timer，於 before 建立、after clear（否則 mocha 不結束；--grep 未選中本組時 hook 不跑，亦不留 timer）
        let cst = null
        let proxyRequestByUser = null

        before(function() {
            cst = cacheSt()
            proxyRequestByUser = procProxy({ srLog, targetPolicy, lockSave: createLockSave(cst) }).proxyRequestByUser
        })

        after(function() {
            cst.clear()
        })

        //第 2 次於第 1 次送出後同步發出：占位於第 1 次呼叫當下即已成立（setWithFree 之占位在其第一個 await 之前），故必落在處理中，不依賴時序
        it('PROXY-024 同一 userId 並行 → 第 2 次 reject requestInProgress，目標只收到 1 次請求', async function() {
            let spec = { method: 'POST', url: `${BASE}/p`, headers: [['Content-Type', 'text/plain']], body: 'once' }
            let p1 = proxyRequestByUser('u1', spec)
            await assert.rejects(proxyRequestByUser('u1', spec), (e) => e === 'requestInProgress')
            let r1 = await p1
            assert.strictEqual(r1.status, 200, '第 1 次照常完成')
            assert.strictEqual(received.length, 1, `被拒者不得送出（目標收到 ${received.length} 次）`)
            assert.strictEqual(lastReceived().raw, 'once')
            assert.deepStrictEqual(logs, [], '占位衝突不經 procProxy 之 srLog（由 kpFunExt 之 wrapErrLog 記 err key）')
        })

        it('PROXY-025 不同 userId 並行皆送出；同一 userId 依序送出皆成功；失敗（連線拒絕）後占位釋放', async function() {
            let rs = await Promise.all([
                proxyRequestByUser('u1', { url: `${BASE}/json` }),
                proxyRequestByUser('u2', { url: `${BASE}/json` }),
            ])
            assert.deepStrictEqual(rs.map((r) => r.status), [200, 200], '不同使用者互不影響')
            assert.strictEqual(received.length, 2)

            let r3 = await proxyRequestByUser('u1', { url: `${BASE}/json` })
            assert.strictEqual(r3.status, 200, '完成後同一使用者可再送出（依序之合法連續送出不受影響）')

            await assert.rejects(proxyRequestByUser('u1', { url: `http://127.0.0.1:${PORT_CLOSED}/` }), (e) => e === 'errProxyRequestFailed', '代打失敗之 err-key 原樣回傳')
            let r4 = await proxyRequestByUser('u1', { url: `${BASE}/json` })
            assert.strictEqual(r4.status, 200, '失敗結束後占位已釋放')
            assert.strictEqual(received.length, 4, '成功之 4 次皆送達（連線拒絕者未達目標）')
        })

        it('PROXY-026 未注入 lockSave → proxyRequestByUser reject 且不送出（fail-closed，不以無占位模式執行）', async function() {
            let { proxyRequestByUser: pru } = procProxy({ srLog, targetPolicy })
            await assert.rejects(pru('u1', { url: `${BASE}/json` }))
            assert.strictEqual(received.length, 0, '不得送出')
        })

    })

})
