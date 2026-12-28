//unit：server/outKey.mjs——對外失敗結果之唯一出口（規則帳本 R-OUTKEY-01；spec/設計要點與取捨.md ADR-065；跨套件規格〈服務端之檢測原則〉D5）。
//規格句：
//  OK-1 已知鍵（本套件語系檔之鍵）原樣交出；Error 之 message 為已知鍵者亦同（如統計核心之 errTimeLengthInvalid）
//  OK-2 其餘一律為 'anUnexpectedErrorOccurred'：非鍵之字串、部署方以 kpLangExt 另加之鍵、原型鏈上之名稱、Error 與任意值；讀取即拋錯之值亦不拋錯
//  OK-3 每次失敗恰記一筆：已知鍵記 { event, err: 鍵 }；非預期者記 { event, msg: 對外鍵, err: 摘要 }，不含原文
//  OK-4 伺服端程式以字面值 reject 之鍵，皆在語系檔內（否則對外會變成 anUnexpectedErrorOccurred）
//輸入空間：失敗值 {已知鍵, Error 帶已知鍵, 非鍵字串, Error 帶原文, 物件, null, undefined, 數字, message 讀取即拋錯者, 代理物件}。刻意不測：路由與資料通道之接線（由 api-accessRoute AR-006 以真後端驗）
//跑法：npx mocha test/unit-outKey.test.mjs --timeout 30000
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { toOutKey, createErrOut } from '../server/outKey.mjs'
import procLang from '../server/procLang.mjs'
import { parse } from './tools/srLogArgsScan.mjs'


let SECRET = 'SYNTH-OUTKEY-SECRET'
let UNKNOWN = 'anUnexpectedErrorOccurred'
let fdServer = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server')

//track：收集 srLog.error 之輸入
let track = () => {
    let logs = []
    return { logs, errOut: createErrOut({ srLog: { error: (o) => logs.push(o) } }) }
}


describe('unit-outKey（對外失敗結果只交出語系鍵，R-OUTKEY-01）', function() {

    //OK-1
    it('OUTKEY-001 已知鍵與 message 為已知鍵之 Error → 原樣交出', function() {
        let ks = Object.keys(procLang({}).eng)
        assert.ok(ks.length > 100, `語系鍵 ${ks.length} 個`)
        for (let k of ks) {
            assert.equal(toOutKey(k), k)
            assert.equal(toOutKey(new Error(k)), k)
        }
    })

    //OK-2
    it('OUTKEY-002 非語系鍵之任意值 → anUnexpectedErrorOccurred，且不拋錯', function() {
        let getter = new Error('x')
        Object.defineProperty(getter, 'message', {
            get() {
                throw new Error(SECRET)
            },
        })
        let vs = [
            '', ' ', SECRET, 'errTokenNoPermission ', 'ERRTOKENNOPERMISSION', 'constructor', 'toString', '__proto__',
            new Error(SECRET), new Error(''), new TypeError('fetch failed'), { message: 'errTokenNoPermission' }, ['errTokenNoPermission'], {}, null, undefined, 0, 404, true, Symbol('errTokenNoPermission'),
            getter, new Proxy({}, {
                get() {
                    throw new Error(SECRET)
                },
                getPrototypeOf() {
                    throw new Error(SECRET)
                },
            }),
        ]
        for (let [i, v] of vs.entries()) {
            assert.equal(toOutKey(v), UNKNOWN, `第 ${i} 項`)
        }
    })

    it('OUTKEY-003 部署方以 opt.kpLangExt 另加之鍵不計', function() {
        assert.equal(procLang({ kpLangExt: { errDeployOnly: { eng: 'x', cht: 'y' } } }).eng.errDeployOnly, 'x', '前提：該鍵已加入部署方之語系')
        assert.equal(toOutKey('errDeployOnly'), UNKNOWN)
    })

    it('OUTKEY-006 procLang 之 kpLangExt、webName、webDescription 給了而無效 → 視同未給；debug 為 true 時各警告一次', function() {
        let warns = []
        let fnWarn = console.warn
        console.warn = (...args) => warns.push(args.join(' '))
        let kp = null
        try {
            kp = procLang({ kpLangExt: 'x', webName: 5, webDescription: [], debug: true })
        }
        finally {
            console.warn = fnWarn
        }
        assert.deepStrictEqual(kp, procLang({}))
        assert.deepStrictEqual(warns, ['kpLangExt', 'webName', 'webDescription'].map((k) => `[w-web-api] invalid opt.${k}: must be a non-empty object, using the default`))
    })

    //OK-3
    it('OUTKEY-004 每次失敗恰記一筆；已知鍵只記鍵，非預期者記摘要而不含原文', function() {
        let { logs, errOut } = track()
        assert.equal(errOut('ev-a', 'errTokenNoPermission'), 'errTokenNoPermission')
        assert.equal(errOut('ev-b', new Error('errTimeLengthInvalid')), 'errTimeLengthInvalid')
        assert.equal(errOut('ev-c', UNKNOWN), UNKNOWN)
        assert.equal(errOut('ev-d', Object.assign(new TypeError(SECRET), { code: 'ECONNREFUSED' })), UNKNOWN)
        assert.equal(errOut('ev-e', SECRET), UNKNOWN)
        assert.equal(errOut('ev-f', undefined), UNKNOWN)
        assert.deepEqual(logs.slice(0, 4), [
            { event: 'ev-a', err: 'errTokenNoPermission' },
            { event: 'ev-b', err: 'errTimeLengthInvalid' },
            { event: 'ev-c', err: UNKNOWN },
            { event: 'ev-d', msg: UNKNOWN, err: '(TypeError ECONNREFUSED)' },
        ])
        assert.deepEqual(logs.slice(4).map((o) => [o.event, o.msg, typeof o.err]), [['ev-e', UNKNOWN, 'string'], ['ev-f', UNKNOWN, 'string']])
        assert.ok(!JSON.stringify(logs).includes(SECRET))
    })

    //OK-4：掃描伺服端全部以字串字面值 reject 者；只在模組內部流轉、不對外者列於 INNER（附去處）
    it('OUTKEY-005 伺服端以字面值 reject 或 throw 之鍵皆在語系檔內（含子資料夾）', function() {
        let INNER = {
            'provideTabs.mjs': 'all', //外部應用於其自己之行程呼叫之輔助函數，不經本套件之對外出口
        }
        let kp = procLang({}).eng
        let found = []
        let bad = []
        let add = (fn, a) => {
            if (a && a.type === 'Literal' && typeof a.value === 'string') {
                found.push(a.value)
                if (INNER[fn] !== 'all' && !Object.prototype.hasOwnProperty.call(kp, a.value)) {
                    bad.push(`${fn}:${a.loc.start.line} ${a.value}`)
                }
            }
        }
        let fns = fs.readdirSync(fdServer, { recursive: true }).map((s) => s.replaceAll('\\', '/')).filter((s) => s.endsWith('.mjs'))
        assert.ok(fns.includes('staLogs/staLogsCore.mjs'), '須含子資料夾')
        for (let fn of fns) {
            let { ast } = parse(fs.readFileSync(path.join(fdServer, fn), 'utf8'))
            let walk = (n) => {
                if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.object.name === 'Promise' && n.callee.property.name === 'reject') {
                    add(fn, n.arguments[0])
                }
                //throw new Error('err…')：以錯誤鍵為訊息者（形狀為 err 接大寫；其餘 Error 為固定說明文字，出口只給未預期錯誤之鍵）
                if (n.type === 'ThrowStatement' && n.argument.type === 'NewExpression') {
                    let a = n.argument.arguments[0]
                    if (a && a.type === 'Literal' && /^err[A-Z]\w*$/.test(a.value)) {
                        add(fn, a)
                    }
                }
                for (let k of Object.keys(n)) {
                    if (k === 'parent') {
                        continue
                    }
                    for (let c of Array.isArray(n[k]) ? n[k] : [n[k]]) {
                        if (c !== null && typeof c === 'object' && typeof c.type === 'string') {
                            walk(c)
                        }
                    }
                }
            }
            walk(ast)
        }
        assert.ok(found.length > 30, `掃到 ${found.length} 處`)
        assert.deepEqual(bad, [])
    })

})
