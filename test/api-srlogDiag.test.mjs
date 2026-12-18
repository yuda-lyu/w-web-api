//api-srlogDiag.test.mjs — 以真後端(隔離子行程 + 真 srLog 落檔)驗認證、kpfun、外部匯入各入口寫入 log 之內容(dspec〈診斷輸出與遮罩〉D6; R-LOG-01、ADR-064)
//  SL-001 [D6-1] 使用者主鍵(userId; 來自部署方 getUserByToken)、事件名與固定結果鍵原文; 部署方鉤子之失敗只記型別與名稱形狀
//  SL-002 [D6-2] ORM 注入失敗(kpfun-saveApi、外部匯入)→ orm 欄只有摘要
//  SL-003 [D6-1~6] 整份 log 檔: 請求參數之換行與雙向字元、token、內容欄位(信箱、名稱、網址帳密、資料列主鍵)皆不得出現; 每行一筆 JSON, 皆有 event 與 time(統計 R-STA-01)
//單元層之落檔斷言另見 unit-srLogWrite; 本檔驗真後端之接線。跑法: npx mocha test/api-srlogDiag.test.mjs --timeout 180000(須在測試鎖下)
import assert from 'assert'
import { startApiServer, waitLogs } from './tools/apiHarness.mjs'


let PORT = 8574

//資料值之哨兵: 出現在 log 任何位置即違反 D6
let SECRETS = ['leak@example.com', '洩漏', 'SECRET', 'SYNTH', 'pa55word', 'FORGED']
let RE_BIDI = /[\u202A-\u202E\u2066-\u2069\u200B\uFEFF]/

//請求端字串樣本: 換行(企圖另起一筆紀錄)與雙向覆寫字元
let EVIL = 'SYNTH\n{"event":"FORGED-LINE","level":60}\u{202E}tok'


describe('api-srlogDiag (真後端之 srLog 落檔內容, D6, R-LOG-01)', function() {

    this.timeout(180000)

    let S = null
    let lines = []
    let logs = []
    let res = {}

    let getRoute = async (path) => {
        let r = await fetch(`${S.base}${path}`)
        return r.json()
    }

    before(async function() {
        S = await startApiServer({ name: 'api-srlogDiag', port: PORT })

        //a. 路由: 正常、換行與雙向字元之 token、部署方 getUserByToken 拒絕、verifyClientUser 拋錯
        res.listOk = await getRoute('/api/getApisList?token=sys')
        res.listEvil = await getRoute(`/api/getApisList?token=${encodeURIComponent(EVIL)}`)
        res.listUp = await getRoute('/api/getApisList?token=tokMxExpired')
        res.listVt = await getRoute('/api/getApisList?token=tokVThrow')
        //b. 資料通道: 無效 token 之連線
        res.conn = await S.fun('SYNTH-BAD-TOKEN', 'getApisList').catch((e) => ({ ok: false, msg: String(e) }))

        //c. kpfun: 內容欄位(名稱、網址帳密)寫入成功, 注入 insert 失敗, 刪除不存在之列(列主鍵)
        res.save = await S.fun('sys', 'saveApi', [{ name: 'leak@example.com 洩漏姓名', url: 'http://u:pa55word@h/x?token=SYNTH-URL', method: 'GET' }])
        await S.setFails({ save: 1 }) //saveApi 之新增亦走 procOrm save
        res.saveFail = await S.fun('sys', 'saveApi', [{ name: 'SECRET-NAME', url: 'http://h/x', method: 'GET' }])
        res.del = await S.fun('sys', 'deleteApi', ['SECRET-ROW-ID'])

        //d. 外部匯入: 列帶 id、keyTable 非法、insert 失敗、成功(最後一筆, 作為落檔完成之標記)
        let row = { srcKey: 'SECRET-KEY', name: 'leak@example.com', url: 'http://h/x', description: '洩漏說明' }
        res.syncId = await S.sync('tokApp', { group: 'SECRET-GROUP', rows: [{ ...row, id: 'SECRET-ID' }] })
        res.syncTab = await S.sync('tokApp', { group: 'SECRET-GROUP', rows: [row] }, encodeURIComponent('apis\nSYNTH'))
        await S.setFails({ insert: 1 })
        res.syncFail = await S.sync('tokApp', { group: 'SECRET-GROUP', rows: [row] })
        res.syncOk = await S.sync('tokApp', { group: 'SECRET-GROUP', rows: [row] })

        lines = await waitLogs(S.cwd, (ls) => ls.some((l) => l.includes('"event":"api/syncAndReplaceTabs"') && l.includes('"userId"')))
        logs = lines.map((l) => JSON.parse(l))
    })

    after(async function() {
        if (S) {
            await S.stop()
        }
    })

    let evs = (event) => logs.filter((o) => o.event === event)

    it('SL-000 前提: 各動作之回應如預期(否則下列 log 斷言無意義)', function() {
        assert.strictEqual(res.listOk.state, 'success', JSON.stringify(res.listOk).slice(0, 200))
        assert.strictEqual(res.listEvil.state, 'error')
        assert.strictEqual(res.listUp.state, 'error')
        assert.strictEqual(res.listVt.state, 'error')
        assert.strictEqual(res.save.ok, true, JSON.stringify(res.save.msg).slice(0, 200))
        assert.deepStrictEqual([res.saveFail.ok, res.saveFail.msg], [false, 'saveWriteFail'])
        assert.strictEqual(res.del.ok, false)
        assert.strictEqual(res.syncId.msg, 'idNotAllowed')
        assert.strictEqual(res.syncTab.msg, 'errKeyTableInvalid')
        assert.strictEqual(res.syncFail.msg, 'saveWriteFail')
        assert.strictEqual(res.syncOk.state, 'success', JSON.stringify(res.syncOk))
    })

    it('SL-001 [D6-1] 使用者主鍵、事件名與固定結果鍵原文; 部署方鉤子之失敗只記型別與名稱形狀', function() {
        assert.ok(evs('verifyClientUser').some((o) => o.from === 'getApisList' && o.userId === 'id-for-admin'), '使用者主鍵原文')
        assert.ok(evs('api/getApisList').some((o) => o.userId === 'id-for-admin' && o.level === 30))
        assert.ok(evs('api/getApisList').some((o) => o.err === 'errUserNotFound'), '固定結果鍵原文')
        assert.ok(evs('api/syncAndReplaceTabs').some((o) => o.userId === 'id-for-app' && o.keyTable === 'apis'))
        assert.ok(evs('api/syncAndReplaceTabs').some((o) => o.err === 'idNotAllowed'))
        assert.ok(evs('api/syncAndReplaceTabs').some((o) => o.err === 'errKeyTableInvalid'))
        assert.ok(evs('verifyConn').some((o) => o.err === 'errUserNotFound'), JSON.stringify(evs('verifyConn').slice(0, 3)))
        let up = evs('inject-getUserByToken-fail')
        assert.ok(up.length >= 1 && up.every((o) => o.upstreamType === 'error' && o.upstreamName === 'Error'), JSON.stringify(up))
        let vt = evs('inject-verifyClientUser-fail')
        assert.ok(vt.length >= 1 && vt.every((o) => o.upstreamType === 'error' && o.upstreamName === 'Error'), JSON.stringify(vt))
    })

    it('SL-002 [D6-2] ORM 注入失敗 → orm 欄只有摘要, 不含注入訊息; 外部匯入之群組只寫形狀', function() {
        let k = evs('kpfun-saveApi-orm')
        assert.deepStrictEqual(k.map((o) => [o.err, o.orm]), [['saveWriteFail', '(string)']])
        let s = evs('syncAndReplaceTabs-orm')
        assert.deepStrictEqual(s.map((o) => [o.err, o.orm, o.group, o.step]), [['saveWriteFail', '(string)', '(string)', 'insert']])
        assert.ok(lines.every((l) => !l.includes('INJECTED-FAIL')), '注入之錯誤訊息不寫入')
    })

    it('SL-003 [D6-1~6] 整份 log: 資料值、token、換行與雙向字元皆不出現; 每行一筆 JSON, 皆有 event 與 time', function() {
        assert.ok(lines.length > 10, `log 行數 ${lines.length}`)
        let text = lines.join('\n')
        for (let s of SECRETS) {
            assert.ok(!text.includes(s), `log 不得含[${s}]: ${lines.find((l) => l.includes(s))}`)
        }
        assert.ok(!RE_BIDI.test(text), 'log 不得含雙向覆寫與零寬字元')
        assert.ok(logs.every((o) => typeof o.event === 'string' && o.event !== '' && typeof o.time === 'number'))
        assert.ok(!logs.some((o) => o.level === 60), '請求端字串不得偽造出另一筆紀錄')
    })

})
