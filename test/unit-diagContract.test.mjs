//unit-diagContract：本套件所依賴之 wsemi 診斷摘要輸出契約（getDiagShape／getDiagBriefErr；規格〈診斷輸出與遮罩〉D1 單一實作、D2「預設不輸出資料值」、D4 永不拋錯且有界；ADR-057／063／064）。
//  本套件不另寫遮罩或摘要函數（ADR-064 起 server/maskLog.mjs 已刪，權杖與網址遮罩改用 wsemi maskDiagToken／maskDiagHttpUrl，其語意由 wsemi 自測）；
//  此處只釘住站點所依賴之字樣，日後 wsemi 升版改變時本檔轉紅，逼迫重新判定站點。接線由 unit-consoleSites SITE-006／007、unit-ormDiagLog ORMDIAG-021 守護；
//  寫入 srLog 之實際落檔由 unit-srLogWrite 驗證。
import assert from 'assert'
import getDiagShape from 'wsemi/src/getDiagShape.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'


describe('unit-diagContract', function() {

    //DIAG-001～006: 伺服端 console 與 srLog 之形狀與錯誤類別摘要一律經 wsemi getDiagShape／getDiagBriefErr(規格〈診斷輸出與遮罩〉D1 單一實作; 排程第 603 項取代本套件原有之 shapeOf／errBrief,
    //  本地實作已刪, 其單一實作與接線由 unit-consoleSites SITE-006／007 守護); 本組釘住「伺服端站點所依賴之 wsemi 輸出契約」(D2 預設不輸出資料值、D4 永不拋錯且有界),
    //  日後 wsemi 升版改變此契約時此組轉紅, 逼迫重新判定站點(原 SHAPE-001～004、ERRBRIEF-001～002 之語意延續, 字樣差異見 sgud/rule/rulebook_backend.md R-CONSOLE-01)
    it('DIAG-001 getDiagShape：物件只給鍵名（保留插入順序），值（含巢狀值）一律不出現; 空物件為 (keys: none)', function() {
        let secret = 'ZZ-secret-9317'
        let user = { id: secret, email: `${secret}@example.com`, name: secret, isAdmin: secret, nested: { deep: secret }, list: [secret] }
        let s = getDiagShape(user)
        assert.strictEqual(s, '(keys: id,email,name,isAdmin,nested,list)')
        assert.ok(!s.includes(secret), '值不得出現')
        assert.strictEqual(getDiagShape({}), '(keys: none)')
    })

    it('DIAG-002 getDiagShape：非物件只給型別; 字串另標 empty; 陣列給筆數; null 為固定詞', function() {
        let secret = 'ZZ-secret-9317'
        assert.strictEqual(getDiagShape(secret), '(string)')
        assert.strictEqual(getDiagShape(''), '(string, empty)')
        assert.strictEqual(getDiagShape(12345), '(number)')
        assert.strictEqual(getDiagShape(true), '(boolean)')
        assert.strictEqual(getDiagShape(undefined), '(undefined)')
        assert.strictEqual(getDiagShape(10n), '(bigint)')
        assert.strictEqual(getDiagShape(() => secret), '(function)')
        assert.strictEqual(getDiagShape(Symbol(secret)), '(symbol)')
        assert.strictEqual(getDiagShape([secret, secret]), '(array, length=2)')
        assert.strictEqual(getDiagShape(null), '(null)')
        //opt.keys 為 false 者(建構參數之站點: 連線設定等其鍵名亦不輸出): 一般物件只給 (object), 其餘型別不變
        assert.strictEqual(getDiagShape({ host: 'h', password: secret }, { keys: false }), '(object)')
        assert.strictEqual(getDiagShape(secret, { keys: false }), '(string)')
        assert.strictEqual(getDiagShape([secret], { keys: false }), '(array, length=1)')
    })

    it('DIAG-003 getDiagShape：鍵名之控制字元與格式字元換成 ?（防 log 注入）、單鍵至多 32 字元（超過截斷接 ...）、至多 20 鍵（其餘接 ,...+N）', function() {
        assert.strictEqual(getDiagShape({ 'a\nforged log line\r': 1, 'b\u0000': 2 }), '(keys: a?forged log line?,b?)')
        assert.strictEqual(getDiagShape({ 'a\u202Eb': 1, 'c\u200Bd': 2 }), '(keys: a?b,c?d)', '雙向覆寫與零寬字元亦換成 ?')
        let longKey = 'k'.repeat(100)
        assert.strictEqual(getDiagShape({ [longKey]: 1 }), `(keys: ${'k'.repeat(32)}...)`)
        let many = {}
        for (let i = 0; i < 25; i++) {
            many[`f${i}`] = 1
        }
        let s = getDiagShape(many)
        assert.ok(s.endsWith(',...+5)'), s)
        assert.strictEqual(s.split(',').length, 21, '20 個鍵＋省略號（,...+5 計為 1 段）')
        assert.ok(!s.includes('f20') && !s.includes('f24'), '第 21 個起之鍵不出現')
    })

    it('DIAG-004 getDiagShape：Proxy 之 ownKeys 陷阱拋錯、已撤銷之 Proxy、拋錯之取值器——永不拋錯、不執行取值器、不執行使用端程式', function() {
        let secret = 'ZZ-secret-9317'
        let handler = {
            ownKeys() {
                throw new Error(secret)
            },
        }
        let p = new Proxy({}, handler)
        let sp = getDiagShape(p)
        assert.ok(!sp.includes(secret) && /^\((proxy|unreadable)\)$/.test(sp), `Proxy 不得觸發陷阱或印出其內容, 實得 ${sp}`)
        let r = Proxy.revocable({}, {})
        r.revoke()
        let sr = getDiagShape(r.proxy)
        assert.ok(/^\((proxy|unreadable)\)$/.test(sr), `已撤銷之 Proxy 不得拋錯, 實得 ${sr}`)
        let called = false
        let g = { id: 'x' }
        let desc = {
            enumerable: true,
            get() {
                called = true
                throw new Error(secret)
            },
        }
        Object.defineProperty(g, 'trap', desc)
        assert.strictEqual(getDiagShape(g), '(keys: id,trap)')
        assert.strictEqual(called, false, '取鍵名不得執行取值器')
    })

    //getDiagBriefErr（ADR-057／110；規格〈診斷輸出與遮罩〉D2「不含後端錯誤原文」）：外來錯誤只給類別與白名單代碼，絕不取 message 與 stack
    it('DIAG-005 getDiagBriefErr：只給類別與白名單代碼，message／stack 之內容（連線字串、路徑、識別值）不出現; 取 cause.code 須宣告 nested（srv.mjs 之 fetch 失敗站點）', function() {
        let secret = 'ZZ-secret-9317'
        let e1 = Object.assign(new Error(`EISDIR: illegal operation on a directory, open 'C:/${secret}/dist/index.html'`), { code: 'EISDIR' })
        assert.deepStrictEqual(getDiagBriefErr(e1), { errType: 'Error', errCode: 'EISDIR' })
        assert.deepStrictEqual(getDiagBriefErr(new Error(`connect failed postgres://u:${secret}@h/db`)), { errType: 'Error' })
        let refused = new TypeError('fetch failed', { cause: Object.assign(new Error(secret), { code: 'ECONNREFUSED' }) })
        assert.deepStrictEqual(getDiagBriefErr(refused), { errType: 'TypeError' }, '未宣告 nested 時不讀 cause.code')
        assert.deepStrictEqual(getDiagBriefErr(refused, { nested: ['cause'] }), { errType: 'TypeError', errCode: 'ECONNREFUSED' })
        for (let e of [e1, refused, new Error(secret)]) {
            assert.ok(!JSON.stringify(getDiagBriefErr(e, { nested: ['cause'] })).includes(secret))
        }
    })

    it('DIAG-006 getDiagBriefErr：自訂名稱／不合白名單之代碼、非錯誤值、取值器拋錯——一律回 Error 或型別名，永不拋錯', function() {
        let secret = 'ZZ-secret-9317'
        assert.deepStrictEqual(getDiagBriefErr(Object.assign(new Error('x'), { name: `SYNTH ${secret} http://x`, code: `http://${secret}` })), { errType: 'Error' })
        assert.deepStrictEqual(getDiagBriefErr(secret), { errType: 'string' })
        assert.deepStrictEqual(getDiagBriefErr(null), { errType: 'null' })
        assert.deepStrictEqual(getDiagBriefErr(undefined), { errType: 'undefined' })
        assert.deepStrictEqual(getDiagBriefErr(123), { errType: 'number' })
        assert.deepStrictEqual(getDiagBriefErr({}), { errType: 'object' })
        assert.deepStrictEqual(getDiagBriefErr([secret]), { errType: 'object' })
        let getterErr = {}
        let desc = {
            get() {
                throw new Error(secret)
            },
        }
        Object.defineProperty(getterErr, 'name', desc)
        Object.defineProperty(getterErr, 'code', desc)
        assert.doesNotThrow(() => getDiagBriefErr(getterErr))
        assert.ok(!JSON.stringify(getDiagBriefErr(getterErr)).includes(secret))
    })

    //DIAG-007: 真實之 fetch 失敗(連線被拒)——undici 將系統錯誤碼放在 cause.code, 故 srv.mjs 之 console 站點與代打失敗之 srLog 站點以 { nested: ['cause'] } 取得代碼;
    //  不宣告 nested 時只給類別(不洩漏、也不含代碼); 訊息(含網址與埠)不出現
    it('DIAG-007 getDiagBriefErr：真實 fetch 連線被拒(TypeError, cause.code ECONNREFUSED)——宣告 nested: [cause] 得代碼, 不宣告只得類別; 訊息中之網址不出現', async function() {
        let net = await import('net')
        let srv = net.createServer()
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
        let port = srv.address().port
        await new Promise((resolve) => srv.close(resolve))
        let url = `http://127.0.0.1:${port}/zz-secret-path?token=ZZ-secret-9317`
        let err = null
        try {
            await fetch(url)
        }
        catch (e) {
            err = e
        }
        assert.ok(err !== null, '前置: fetch 應失敗')
        assert.deepStrictEqual(getDiagBriefErr(err, { nested: ['cause'] }), { errType: 'TypeError', errCode: 'ECONNREFUSED' })
        assert.deepStrictEqual(getDiagBriefErr(err), { errType: 'TypeError' })
        assert.ok(!JSON.stringify(getDiagBriefErr(err, { nested: ['cause'] })).includes('ZZ-secret'))
    })

})
