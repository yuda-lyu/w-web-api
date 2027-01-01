import fs from 'fs'
import assert from 'assert'
import cacheSt from 'wsemi/src/cacheSt.mjs'
import createLockSave from '../server/lockSave.mjs'
import { calcProxyMaxMs } from '../server/procProxy.mjs'


//
// UNIT-LS-001～005: 後端清單儲存之雙擊防護 server/lockSave.mjs (ADR-034)
//   對應 spec/設計要點與取捨.md ADR-034「後端: 以操作:操作者 id 原子占位, 同一操作者之同一儲存處理中再送出即 reject 'saveInProgress'」.
//   以受控之 deferred 決定第 1 次何時完成, 不依賴時序 (api-doubleclick DC-01～05 另以真後端驗端到端不變式).
// 跑法: npx mocha test/unit-lockSave.test.mjs --timeout 30000
//


function deferred() {
    let resolve
    let reject
    let p = new Promise((res, rej) => {
        resolve = res
        reject = rej
    })
    return { p, resolve, reject }
}


describe('lockSave (後端清單儲存雙擊防護, ADR-034)', function() {

    let cst = null
    let lockSave = null

    beforeEach(function() {
        cst = cacheSt()
        lockSave = createLockSave(cst)
    })

    afterEach(function() {
        cst.clear() //停止 cacheSt 之 TTL 偵測 timer, 避免 mocha 不結束
    })

    it('UNIT-LS-001 同一操作者同一操作處理中再送出 → reject saveInProgress, 第 2 次之 fn 不執行', async function() {
        let d = deferred()
        let n = 0
        let r1 = lockSave('updateUsersList', 'id-admin', () => {
            n++
            return d.p
        })
        let err = null
        await lockSave('updateUsersList', 'id-admin', async () => {
            n++
        }).catch((e) => {
            err = e
        })
        assert.strict.equal(err, 'saveInProgress')
        d.resolve('ok')
        assert.strict.equal(await r1, 'ok')
        assert.strict.equal(n, 1)
    })

    it('UNIT-LS-002 不同操作者 / 不同操作互不影響', async function() {
        let d = deferred()
        let r1 = lockSave('updateUsersList', 'id-admin-a', () => d.p)
        let r2 = await lockSave('updateUsersList', 'id-admin-b', async () => 'b')
        let r3 = await lockSave('updateIpsList', 'id-admin-a', async () => 'ips')
        assert.strict.equal(r2, 'b')
        assert.strict.equal(r3, 'ips')
        d.resolve('a')
        assert.strict.equal(await r1, 'a')
    })

    it('UNIT-LS-003 fn 之 reject 原樣 bubble, 且結束後釋放占位', async function() {
        let err = null
        await lockSave('updateTokensList', 'id-admin', async () => {
            return Promise.reject('tokenPermsInvalid')
        }).catch((e) => {
            err = e
        })
        assert.strict.equal(err, 'tokenPermsInvalid')
        let r = await lockSave('updateTokensList', 'id-admin', async () => 'again')
        assert.strict.equal(r, 'again', '失敗結束後同 key 可再執行')
    })

    it('UNIT-LS-004 完成後同一操作者可再儲存(依序之合法連續儲存不受影響)', async function() {
        let r1 = await lockSave('updateIpsList', 'id-admin', async () => 1)
        let r2 = await lockSave('updateIpsList', 'id-admin', async () => 2)
        assert.strict.equal(r1, 1)
        assert.strict.equal(r2, 2)
    })

    it('UNIT-LS-005 opt.errKey 指定占位衝突時之 key(非儲存類操作用)', async function() {
        let d = deferred()
        let r1 = lockSave('proxyRequest', 'id-user', () => d.p, { errKey: 'requestInProgress' })
        let err = null
        await lockSave('proxyRequest', 'id-user', async () => 'x', { errKey: 'requestInProgress' }).catch((e) => {
            err = e
        })
        assert.strict.equal(err, 'requestInProgress')
        d.resolve('ok')
        assert.strict.equal(await r1, 'ok')
    })


    //占位逾時須長於一次代發請求之最久時間（否則請求未結束，同一使用者即可再送出）
    it('UNIT-LS-006 WWebApi 之占位逾時隨 checkTimeoutMs 放大：恆大於代發請求之最久時間，一般設定為 30 分鐘', function() {
        assert.strictEqual(calcProxyMaxMs(10000), 320000, '首跳檢查 10 秒 + 上限 300 秒 + 最後一跳檢查 10 秒')
        let src = fs.readFileSync('./server/WWebApi.mjs', 'utf8')
        let m = /cacheSt\(\{ timeExpire: (.+?) \}\)\n/.exec(src)
        assert.ok(m, '占位逾時須明給')
        let calc = new Function('checkTimeoutMs', 'calcProxyMaxMs', `return ${m[1]}`) //eslint-disable-line no-new-func
        assert.strictEqual(calc(10000, calcProxyMaxMs), 30 * 60 * 1000)
        for (let ms of [1, 10000, 30 * 60 * 1000, 2147483647]) {
            let v = calc(ms, calcProxyMaxMs)
            assert.ok(Number.isSafeInteger(v) && v > calcProxyMaxMs(ms), String(ms))
        }
    })

    //占用與否只看占位之結果, 不比對錯誤文字: fn 以任何文字拒絕皆照原樣傳出
    it('UNIT-LS-007 fn 以「與占位衝突相同之文字」拒絕時照原樣傳出, 不改寫為 errKey; 其後可再執行', async function() {
        for (let msg of ['setWithFree: key in use: saveApi:id-admin', 'saveInProgress', 'deleteInProgress']) {
            let err = null
            await lockSave('saveApi', 'id-admin', () => Promise.reject(msg)).catch((e) => {
                err = e
            })
            assert.strict.equal(err, msg)
        }
        assert.strict.equal(await lockSave('saveApi', 'id-admin', async () => 'again'), 'again')
    })

    it('UNIT-LS-008 同一操作者同一操作併發 100 次 → 恰 1 次執行, 其餘 99 次皆 saveInProgress; 完成後可再執行', async function() {
        let d = deferred()
        let n = 0
        let rs = []
        for (let i = 0; i < 100; i++) {
            rs.push(lockSave('saveApi', 'id-admin', () => {
                n++
                return d.p
            }).then((r) => ['ok', r], (e) => ['err', e]))
        }
        d.resolve('done')
        rs = await Promise.all(rs)
        assert.strict.equal(n, 1)
        assert.strict.deepEqual(rs[0], ['ok', 'done'], '先到者執行')
        assert.strict.equal(rs.filter(([s, v]) => s === 'err' && v === 'saveInProgress').length, 99)
        assert.strict.equal(await lockSave('saveApi', 'id-admin', async () => 'again'), 'again')
    })

    it('UNIT-LS-009 fn 同步拋錯與執行中途拋錯: 原錯誤物件原樣傳出, 占位隨即釋放', async function() {
        let e1 = new Error('sync')
        let e2 = new Error('async')
        for (let [fn, want] of [[() => {
            throw e1
        }, e1], [async () => {
            await Promise.resolve()
            throw e2
        }, e2]]) {
            let err = null
            await lockSave('deleteApi', 'id-admin', fn).catch((e) => {
                err = e
            })
            assert.strict.ok(err === want, '須為同一個錯誤物件')
            assert.strict.equal(await lockSave('deleteApi', 'id-admin', async () => 'free'), 'free')
        }
    })

    it('UNIT-LS-010 同鍵重入(fn 內再以同鍵呼叫) → 內層拒絕 saveInProgress, 外層照常完成, 且內層之拒絕不釋放外層之占位', async function() {
        let inner = null
        let third = null
        let r = await lockSave('deleteApi', 'id-admin', async () => {
            await lockSave('deleteApi', 'id-admin', async () => 'inner').catch((e) => {
                inner = e
            })
            await lockSave('deleteApi', 'id-admin', async () => 'third').catch((e) => {
                third = e
            })
            return 'outer'
        })
        assert.strict.deepEqual([inner, third, r], ['saveInProgress', 'saveInProgress', 'outer'])
        assert.strict.equal(await lockSave('deleteApi', 'id-admin', async () => 'free'), 'free')
    })

})
