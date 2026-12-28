//unit：server/wrapInjected.mjs——注入函數（getUserByToken／verifyClientUser／verifyAppUser）之唯一呼叫出口（W 契約；
//w-web-sso tmp/sso-token-leak-全盤.md〈六〉「共用契約 W」）：上游同步拋錯或 reject 一律視同否定結果（回 failValue），
//失敗描述只含 K 契約白名單 key，否則只含型別與 Error.name，絕不含原文。每條斷言對應契約之一句；ADR-033。
//WRAP-009～014：檢查函數只收恰為 true 者（onlyTrue）與每次呼叫之時限（timeoutMs），R-CHECK-01、ADR-065；跨套件規格〈服務端之檢測原則〉D1。
import assert from 'assert'
import { wrapInjected, describeUpstream } from '../server/wrapInjected.mjs'


let SECRET = 'SYNTH-W-SECRET-FOR-TEST'

//K 契約 14 key（規格〈六〉；w-web-sso helper 之 reject 詞彙，與 wrapInjected.mjs 白名單為同步點）
let KS = [
    'invalidUrl', 'invalidTokenSelf', 'invalidTokenTar', 'invalidUserIdTar',
    'noTokenKeyValueInUrl', 'noTokenKeyUserIdInUrl', 'noTokenInUrl',
    'cannotGetUserByUrl', 'cannotGetUsersByUrl', 'cannotGetUserDataByUrl', 'cannotGetUsersDataByUrl',
    'noUserDataByUrl', 'noUsersDataByUrl', 'noUserDataAfterConvert',
]

//舊版 w-web-sso helper 失敗時之 reject 形狀（字串內夾完整網址、介接權杖與所送權杖）
let OLD_HELPER_REJECT = `can not get user data by url[http://127.0.0.1:11007/api/getSsoUserInfor?token=${SECRET}&key=token&value=${SECRET}-U]`


//以 onFail 收集失敗描述
function track(fn, failValue) {
    let fails = []
    let w = wrapInjected(fn, { failValue, onFail: (info) => fails.push(info) })
    return { w, fails }
}

function assertNoSecret(label, v) {
    let s = JSON.stringify(v)
    assert.ok(!s.includes(SECRET), `${label} 不得含合成秘密（實得 ${s}）`)
}


describe('unit-wrapInjected', function() {

    //W 契約：上游 resolve → 原樣回傳（同一參考），不觸發 onFail；參數原樣轉交
    it('WRAP-001 resolve 原樣回傳、參數原樣轉交、不觸發 onFail', async function() {
        let u = { id: 'u1', name: 'n', email: 'e@x', isAdmin: 'y' }
        let got = []
        let { w, fails } = track(async (...args) => {
            got.push(args)
            return u
        }, null)
        let r = await w('tok', 'from-x')
        assert.strictEqual(r, u)
        assert.deepStrictEqual(got, [['tok', 'from-x']])
        assert.strictEqual(fails.length, 0)
    })

    //W 契約：注入函數可為同步函數（非 Promise 回傳）→ 原樣回傳；verify 系回 false 為正常否定結果，不算上游失敗
    it('WRAP-002 非 Promise 回傳原樣（含 false／undefined），不觸發 onFail', async function() {
        for (let v of [true, false, undefined, { id: 'u2' }, 0, '']) {
            let { w, fails } = track(() => v, false)
            assert.strictEqual(await w({ id: 'x' }, 'from'), v, `同步回傳 ${JSON.stringify(v)}`)
            assert.strictEqual(fails.length, 0, `同步回傳 ${JSON.stringify(v)} 不得觸發 onFail`)
        }
    })

    //W 契約：reject 非白名單字串（舊版 helper 形狀，含合成秘密）→ 回 failValue；onFail 收到之物件只含型別與名稱、不含秘密
    it('WRAP-003 reject 字串含合成秘密 → failValue，onFail 只收型別、不含秘密', async function() {
        let { w, fails } = track(async () => Promise.reject(OLD_HELPER_REJECT), null)
        assert.strictEqual(await w('tok'), null)
        assert.strictEqual(fails.length, 1)
        assert.deepStrictEqual(fails[0], { upstreamType: 'string', upstreamName: '' })
        assertNoSecret('onFail 物件', fails[0])

        let v = track(async () => Promise.reject(OLD_HELPER_REJECT), false)
        assert.strictEqual(await v.w({ id: 'x' }), false, 'verify 系之 failValue 為 false')
        assertNoSecret('onFail 物件', v.fails)
    })

    //W 契約：reject 值（或 Error.message）屬 K 契約 14 key → { upstream: key } 照記
    it('WRAP-004 白名單 key（字串或 Error.message）照記為 upstream', async function() {
        assert.strictEqual(KS.length, 14)
        for (let k of KS) {
            let a = track(async () => Promise.reject(k), null)
            assert.strictEqual(await a.w('tok'), null)
            assert.deepStrictEqual(a.fails, [{ upstream: k }], `reject('${k}')`)
            let b = track(async () => Promise.reject(new Error(k)), null)
            assert.strictEqual(await b.w('tok'), null)
            assert.deepStrictEqual(b.fails, [{ upstream: k }], `reject(new Error('${k}'))`)
        }
    })

    //W 契約：reject／throw Error（message 含秘密）→ failValue；只記型別與 Error.name
    it('WRAP-005 Error 物件（message 含秘密）→ failValue，只記 upstreamType／upstreamName', async function() {
        let a = track(async () => Promise.reject(new Error(OLD_HELPER_REJECT)), null)
        assert.strictEqual(await a.w('tok'), null)
        assert.deepStrictEqual(a.fails, [{ upstreamType: 'error', upstreamName: 'Error' }])
        let b = track(async () => {
            throw new TypeError(`fetch failed ${SECRET}`, { cause: new Error(SECRET) })
        }, false)
        assert.strictEqual(await b.w({ id: 'x' }), false)
        assert.deepStrictEqual(b.fails, [{ upstreamType: 'error', upstreamName: 'TypeError' }])
        //Error.name 被塞入非名稱形狀之字串 → 不記
        let c = track(async () => Promise.reject(Object.assign(new Error('x'), { name: `Bad ${SECRET}` })), null)
        assert.strictEqual(await c.w('tok'), null)
        assert.deepStrictEqual(c.fails, [{ upstreamType: 'error', upstreamName: '' }])
    })

    //W 契約：同步拋錯（非 async 函數內 throw）→ failValue，不向上拋
    it('WRAP-006 同步 throw（Error／字串）→ failValue、不向上拋', async function() {
        let a = track(() => {
            throw new Error(SECRET)
        }, false)
        assert.strictEqual(await a.w({ id: 'x' }), false)
        assert.deepStrictEqual(a.fails, [{ upstreamType: 'error', upstreamName: 'Error' }])
        let b = track(() => {
            throw OLD_HELPER_REJECT
        }, null)
        assert.strictEqual(await b.w('tok'), null)
        assert.deepStrictEqual(b.fails, [{ upstreamType: 'string', upstreamName: '' }])
    })

    //非原生 Promise 之 thenable reject 亦視同上游失敗；onFail 本身拋錯或未給仍回 failValue（包裝函數永不 reject）
    it('WRAP-007 thenable reject、onFail 拋錯或未給 → 仍回 failValue', async function() {
        let a = track(() => ({ then: (res, rej) => rej(OLD_HELPER_REJECT) }), null)
        assert.strictEqual(await a.w('tok'), null)
        assert.deepStrictEqual(a.fails, [{ upstreamType: 'string', upstreamName: '' }])
        let b = wrapInjected(async () => Promise.reject(OLD_HELPER_REJECT), {
            failValue: false,
            onFail: () => {
                throw new Error('onFail broken')
            },
        })
        assert.strictEqual(await b({ id: 'x' }), false)
        let c = wrapInjected(async () => Promise.reject(OLD_HELPER_REJECT), { failValue: null })
        assert.strictEqual(await c('tok'), null)
    })

    //describeUpstream：只有「字串或 Error 之 message 恰為白名單 key」才照記；近似字串、非 Error 物件之 message 一律只記型別
    it('WRAP-008 describeUpstream：白名單須完全相符，其餘只記型別與名稱', function() {
        assert.deepStrictEqual(describeUpstream('cannotGetUserByUrl'), { upstream: 'cannotGetUserByUrl' })
        for (let v of [' cannotGetUserByUrl', 'CannotGetUserByUrl', 'cannotGetUserByUrl[http://x/?token=SYNTH]', 'errUserNotFound']) {
            assert.deepStrictEqual(describeUpstream(v), { upstreamType: 'string', upstreamName: '' }, JSON.stringify(v))
        }
        assert.deepStrictEqual(describeUpstream({ message: 'cannotGetUserByUrl' }), { upstreamType: 'object', upstreamName: '' })
        assert.deepStrictEqual(describeUpstream(null), { upstreamType: 'null', upstreamName: '' })
        assert.deepStrictEqual(describeUpstream(undefined), { upstreamType: 'undefined', upstreamName: '' })
        assert.deepStrictEqual(describeUpstream(404), { upstreamType: 'number', upstreamName: '' })
        assert.deepStrictEqual(describeUpstream([SECRET]), { upstreamType: 'array', upstreamName: '' })
        assert.deepStrictEqual(describeUpstream({ token: SECRET }), { upstreamType: 'object', upstreamName: '' })
    })

    //onlyTrue：非布林值一律視同失敗，警告只記型別
    it('WRAP-009 onlyTrue：非布林之回傳（同步與 Promise）→ false，onFail 恰一次 { reason: notBoolean, upstreamType }', async function() {
        for (let [v, type] of [[1, 'number'], [0, 'number'], ['true', 'string'], ['y', 'string'], ['', 'string'], [{}, 'object'], [[], 'array'], [null, 'null'], [undefined, 'undefined'], [new Error(SECRET), 'error'], [() => true, 'function']]) {
            for (let fn of [() => v, async () => v]) {
                let fails = []
                let w = wrapInjected(fn, { failValue: false, onlyTrue: true, onFail: (info) => fails.push(info) })
                assert.strictEqual(await w({ id: 'x' }, 'main'), false, type)
                assert.deepStrictEqual(fails, [{ reason: 'notBoolean', upstreamType: type }])
            }
        }
    })

    it('WRAP-010 onlyTrue：true 通過、false 為一般之否決，皆不觸發 onFail；拋錯者之描述與未給 onlyTrue 時相同', async function() {
        for (let v of [true, false]) {
            for (let fn of [() => v, async () => v]) {
                let fails = []
                assert.strictEqual(await wrapInjected(fn, { failValue: false, onlyTrue: true, onFail: (info) => fails.push(info) })(), v)
                assert.deepStrictEqual(fails, [])
            }
        }
        let fails = []
        assert.strictEqual(await wrapInjected(() => Promise.reject(new TypeError(SECRET)), { failValue: false, onlyTrue: true, onFail: (info) => fails.push(info) })(), false)
        assert.deepStrictEqual(fails, [{ upstreamType: 'error', upstreamName: 'TypeError' }])
    })

    //timeoutMs：以短時限驗證，不等 10 秒
    it('WRAP-011 timeoutMs：永不落定者於時限後回 failValue，onFail 恰一次 { reason: timeout }（查找與檢查兩種用法）', async function() {
        for (let [failValue, onlyTrue] of [[null, false], [false, true]]) {
            let fails = []
            let r = await wrapInjected(() => new Promise(() => {}), { failValue, onlyTrue, timeoutMs: 20, onFail: (info) => fails.push(info) })('tok')
            assert.strictEqual(r, failValue)
            assert.deepStrictEqual(fails, [{ reason: 'timeout' }])
        }
    })

    it('WRAP-012 逾時後才得到之結果捨棄：resolve true 不改變否決；reject 不成為未處理之拒絕，亦不再觸發 onFail', async function() {
        let unhandled = []
        let onUnhandled = (e) => {
            unhandled.push(e)
        }
        process.on('unhandledRejection', onUnhandled)
        try {
            for (let late of ['resolve', 'reject']) {
                let fails = []
                let settle = null
                let pm = new Promise((resolve, reject) => {
                    settle = late === 'resolve' ? () => resolve(true) : () => reject(new Error(SECRET))
                })
                assert.strictEqual(await wrapInjected(() => pm, { failValue: false, onlyTrue: true, timeoutMs: 20, onFail: (info) => fails.push(info) })(), false)
                settle()
                await pm.catch(() => {}) //該結果已落定
                await new Promise((resolve) => setImmediate(resolve)) //unhandledRejection 於微任務清空後發出
                assert.deepStrictEqual(fails, [{ reason: 'timeout' }], late)
            }
            assert.deepStrictEqual(unhandled, [])
        }
        finally {
            process.off('unhandledRejection', onUnhandled)
        }
    })

    it('WRAP-013 注入函數自身以 code 為 TIMEOUT 之錯誤 reject → 記為上游失敗（型別與名稱），不記為本層逾時', async function() {
        let fails = []
        let r = await wrapInjected(() => Promise.reject(Object.assign(new Error('mine'), { code: 'TIMEOUT' })), { failValue: null, timeoutMs: 60000, onFail: (info) => fails.push(info) })()
        assert.strictEqual(r, null)
        assert.deepStrictEqual(fails, [{ upstreamType: 'error', upstreamName: 'Error' }])
    })

    it('WRAP-015 注入函數拋出之值描述不出者（message、name 之取值器拋錯）→ 仍回 failValue，記 upstreamType 為 unknown；已撤銷之 Proxy 記 object', async function() {
        let e1 = new Error()
        let e2 = new Error('x')
        let get = () => {
            throw new Error(SECRET)
        }
        Object.defineProperty(e1, 'message', { get })
        Object.defineProperty(e2, 'name', { get })
        let { proxy, revoke } = Proxy.revocable({}, {})
        revoke()
        for (let [bad, upstreamType] of [[e1, 'unknown'], [e2, 'unknown'], [proxy, 'object']]) {
            let fnThrow = () => {
                throw bad
            }
            for (let fn of [fnThrow, () => Promise.reject(bad)]) {
                let fails = []
                assert.strictEqual(await wrapInjected(fn, { failValue: false, onlyTrue: true, timeoutMs: 1000, onFail: (info) => fails.push(info) })(), false)
                assert.deepStrictEqual(fails, [{ upstreamType, upstreamName: '' }])
            }
        }
    })

    it('WRAP-014 時限內落定者不留計時器，每次呼叫各別計時；未給 timeoutMs 者不起計時器', async function() {
        let nTimer = () => process.getActiveResourcesInfo().filter((s) => s === 'Timeout').length
        await new Promise((resolve) => setImmediate(resolve)) //mocha 於測試函數返回 Promise 之後才起自己之計時器，先讓出一輪再取基準
        let n0 = nTimer()
        let release = null
        let pend = () => new Promise((resolve) => {
            release = () => resolve(true)
        })
        let f = wrapInjected(pend, { failValue: false, onlyTrue: true, timeoutMs: 60000 })
        assert.strictEqual(nTimer(), n0, '只包裝不呼叫者不起計時器')
        for (let i = 0; i < 2; i++) {
            let pm = f()
            await new Promise((resolve) => setImmediate(resolve))
            assert.strictEqual(nTimer(), n0 + 1, '等待中恰一個計時器')
            release()
            assert.strictEqual(await pm, true)
            assert.strictEqual(nTimer(), n0, '落定後計時器已清除')
        }
        let pm = wrapInjected(pend, { failValue: false })()
        await new Promise((resolve) => setImmediate(resolve))
        assert.strictEqual(nTimer(), n0, '未給 timeoutMs 不計時')
        release()
        assert.strictEqual(await pm, true)
    })

})
