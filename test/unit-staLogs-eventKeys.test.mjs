//統計(staEvent)之計數容器(規則帳本 R-KEY-01)
//
//述語:
//  SK-1 日誌之 event 為任意字串(含 constructor、toString、__proto__、hasOwnProperty 等原型鍵名): 各自計數, 不致被當成既有資料而略過、累加成字串或改動內建物件;
//  SK-2 各桶之 count 為該桶全部事件之總數(保留字): event 恰為 count 者計入總數, 不覆寫總數, 不另列;
//  SK-3 event 為空字串或非字串者不計;
//  SK-4 主執行緒與 worker 兩條路徑、首次掃描與檔級快取沿用之結果相同;
//  SK-5 紀錄檔之檔名為原型鍵名者照常計入, 該檔讀取失敗時其錯誤照常列出.
//跑法: npx mocha test/unit-staLogs-eventKeys.test.mjs --timeout 60000
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import ot from 'dayjs'
import { staLogs, scanFiles, clearCache } from '../server/staLogs/staLogsCore.mjs'
import { staLogs as staLogsWk } from '../server/staLogs/staLogsCore.callWorker.mjs'


const fdTmp = path.join(path.dirname(fileURLToPath(import.meta.url)), '_tmp', 'staLogs-eventKeys')

//各事件名與筆數(各不相同, 搬錯即不符; 用陣列對, 因物件字面值之 __proto__ 只設原型而不成為鍵)
const KEYS = [['count', 3], ['constructor', 4], ['__proto__', 5], ['toString', 6], ['hasOwnProperty', 7], ['length', 8], ['plain-success', 9]]
const TOTAL = 42


describe('unit-staLogs-eventKeys', function() {
    this.timeout(60000)

    let now = ot('2026-08-31T12:30:00').valueOf()
    let label = '2026-08-31T12'
    let fdKeys = path.join(fdTmp, 'keys')

    before(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
        fs.mkdirSync(fdKeys, { recursive: true })
        let ls = []
        for (let [event, n] of KEYS) {
            for (let i = 0; i < n; i++) {
                ls.push(`{"time":${now - 60000},"event":${JSON.stringify(event)}}`)
            }
        }
        for (let ev of ['""', 'null', '5', '{"a":1}']) { //SK-3
            ls.push(`{"time":${now - 60000},"event":${ev}}`)
        }
        fs.writeFileSync(path.join(fdKeys, `${label}.log`), ls.join('\n') + '\n')
        clearCache()
    })

    after(function() {
        clearCache()
        fs.rmSync(fdTmp, { recursive: true, force: true })
        let fdParent = path.dirname(fdTmp)
        if (fs.existsSync(fdParent) && fs.readdirSync(fdParent).length === 0) {
            fs.rmdirSync(fdParent)
        }
    })

    let protoBefore = Object.getOwnPropertyNames(Object.prototype).join()
    let ctorBefore = Object.getOwnPropertyNames(Object).join()
    afterEach(function() {
        assert.equal(Object.getOwnPropertyNames(Object.prototype).join(), protoBefore, '不得改動 Object.prototype')
        assert.equal(Object.getOwnPropertyNames(Object).join(), ctorBefore, '不得改動 Object')
    })

    //checkSta: 只有一個桶有資料, 其內容恰為總數與各事件之筆數(count 不另列)
    let checkSta = (rs) => {
        let hit = rs.filter((r) => Object.keys(r.data).length > 1)
        assert.equal(hit.length, 1)
        assert.equal(hit[0].time, label)
        let want = KEYS.map(([k, n]) => (k === 'count' ? [k, TOTAL] : [k, n]))
        assert.deepEqual(Object.entries(hit[0].data).sort(), want.sort())
    }

    it('SK-001 主執行緒(首次掃描、檔級快取沿用)與 worker 之結果皆為各事件自己之筆數, count 為總數', async function() {
        let opt = { fdLog: fdKeys, timeNow: now }
        let r1 = await staLogs(1, 'hr', opt)
        assert.equal(r1.stat.nScanned, 1)
        checkSta(r1.rs)
        let r2 = await staLogs(1, 'hr', opt)
        assert.equal(r2.stat.nCached, 1, '第二次沿用檔級快取')
        checkSta(r2.rs)
        clearCache()
        checkSta((await staLogsWk(1, 'hr', opt)).rs)
    })

    it('SK-002 紀錄檔之檔名為 constructor、__proto__ 者照常計入(首次掃描與檔級快取沿用皆是); 未回報結果之檔列入錯誤', async function() {
        let fd = path.join(fdTmp, 'names')
        fs.mkdirSync(fd, { recursive: true })
        let names = ['constructor', '__proto__', 'plain.log']
        for (let [i, name] of names.entries()) {
            fs.writeFileSync(path.join(fd, name), `{"time":${now - 60000},"event":"e-${i}"}\n`.repeat(i + 1))
        }
        let sumOf = (rs) => rs.find((r) => r.time === label).data
        let want = { 'count': 6, 'e-0': 1, 'e-1': 2, 'e-2': 3 }
        for (let nCached of [0, 3]) {
            let r = await staLogs(1, 'hr', { fdLog: fd, timeNow: now })
            assert.deepEqual({ ...sumOf(r.rs) }, want)
            assert.equal(Object.keys(sumOf(r.rs))[0], 'count', '總數為首鍵')
            assert.equal(r.stat.nCached, nCached)
            assert.deepEqual(r.stat.errors, [])
        }
        clearCache()
        //scanFiles 替身: 只回 plain.log 之結果, 其餘兩檔沒有結果
        let r = await staLogs(1, 'hr', { fdLog: fd, timeNow: now, scanFiles: (files, ...args) => scanFiles(files.filter((f) => f.name === 'plain.log'), ...args) })
        assert.deepEqual(r.stat.errors.map((e) => e.name).sort(), ['__proto__', 'constructor'])
        assert.deepEqual({ ...sumOf(r.rs) }, { 'count': 3, 'e-2': 3 })
    })

})
