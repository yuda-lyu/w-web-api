//unit: 統計頁(src/components/LayoutContentStats.vue)以事件名為鍵之彙總(規則帳本 R-KEY-01)
//規則: 事件名可為任意字串(含與物件內建成員同名者), 各事件之清單、合併時間桶、圖表系列與統計表皆須得其本身之次數
//以真實之元件、store、mUI、mShare 執行 computed(不掛載, 見 test/tools/vueLoad.mjs); 樣板只驗統計表各列之 key(SPK-004), 其餘由 e2e-stainfor 守護
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import vueLoad, { setWindow, getVFors } from './tools/vueLoad.mjs'


//evs, 受測之事件名(已排序)與其次數: 與物件內建成員同名者、含路徑字元者、空字串與一般名稱, 次數各異
let evs = [['', 9], ['__proto__', 6], ['a.b', 8], ['constructor', 5], ['login', 11], ['toString', 7], ['x[0]', 10]]


describe('unit-staPageKeys (統計頁以事件名為鍵之彙總, R-KEY-01)', function() {
    this.timeout(60000)

    let restore = null
    let vm = null
    let vFors = []

    before(async function() {
        let { create } = await vueLoad('LayoutContentStats') //先於 window 之替身: Vue 與其樣板編譯器載入時以有無 window 判斷是否於瀏覽器
        vFors = await getVFors('LayoutContentStats')
        restore = setWindow()
        vm = create()
        //時間桶以 JSON 文字產生(同後端傳來者; JSON.parse 產出之 __proto__ 為自有鍵)
        let data = (k) => `{"count":100,${evs.map(([ev, n]) => `${JSON.stringify(ev)}:${n * k}`).join(',')}}`
        vm.freq = JSON.parse(`[{"time":"2026-01-01T00:00:00","data":${data(1)}},{"time":"2026-01-01T01:00:00","data":${data(10)}},{"time":"2026-01-01T04:00:00","data":{"count":3,"login":3}}]`)
    })

    after(function() {
        if (vm) {
            vm.$destroy()
        }
        if (restore) {
            restore()
        }
    })

    it('SPK-001 事件清單含全部出現過之事件名(不含總數 count)', function() {
        assert.deepEqual(vm.allEvents, evs.map(([ev]) => ev))
    })

    it('SPK-002 合併為 4 小時之時間桶: 各事件為桶內各小時之和, 總數不變', function() {
        vm.timeGroup = '4hr'
        let rs = vm.resampledData
        assert.equal(rs.length, 2)
        for (let [ev, n] of evs) {
            assert.equal(vm.$s.getFreqVal(rs[0], ev), n * 11, `合併桶之 ${JSON.stringify(ev)}`)
            assert.equal(vm.$s.getFreqVal(rs[1], ev), ev === 'login' ? 3 : 0, `次一桶之 ${JSON.stringify(ev)}`)
        }
        assert.deepEqual(rs.map((r) => r.data.count), [200, 3])
        assert.deepEqual(rs.map((r) => r.time.slice(0, 19)), ['2026-01-01T00:00:00', '2026-01-01T04:00:00'])
    })

    it('SPK-003 圖表系列與統計表: 每個事件一系列一列, 值為其本身之次數', function() {
        vm.timeGroup = '4hr'
        let ss = vm.chartOption.series
        assert.deepEqual(ss.map((s) => [s.name, [...s.data]]), evs.map(([ev, n]) => [ev, [n * 11, ev === 'login' ? 3 : 0]]))
        let rows = vm.eventRows
        assert.equal(rows.length, evs.length)
        for (let [ev, n] of evs) {
            let r = rows.find((v) => v.event === ev)
            assert.equal(r.d1day, n * 11 + (ev === 'login' ? 3 : 0), JSON.stringify(ev))
        }
    })

    //Vue 2 以一般物件作 key 之對照表: key 與物件內建成員同名者, 更換清單時被當成已有該列
    it('SPK-004 統計表之列: key 各異且不與物件內建成員同名, data-event 為事件名', function() {
        let trs = vFors.filter((n) => n.for === 'eventRows')
        assert.equal(trs.length, 1)
        let valueOf = (code, event) => runInNewContext(code, { [trs[0].alias]: { event } })
        let keys = evs.map(([ev]) => valueOf(trs[0].key, ev))
        assert.equal(new Set(keys).size, evs.length)
        assert.deepEqual(keys.filter((k) => k in {}), [])
        assert.deepEqual(evs.map(([ev]) => valueOf(trs[0].attrsMap[':data-event'], ev)), evs.map(([ev]) => ev))
    })

})
