//unit: 畫面對空欄位之呈現(規則帳本 R-EMPTY-FIELD-01; spec/流程_展示API文件.md〈文件標頭與 metadata pills〉)
//規則: ①文件頁之中繼資料標籤(version、levels、keywords、state、creator、dataSource)只顯示有值之欄位, 沒有值者整個標籤不出現;
//②登入者沒有姓名或信箱時(系統服務用途之身分, 反查結果為 null), 選單不顯示該行, 任何情形都不出現 null、undefined 字樣
//以真實之元件、樣板、store、mUI 取得虛擬節點(不掛載, 見 test/tools/vueLoad.mjs)
import assert from 'node:assert/strict'
import vueLoad, { setWindow, getRender, getVNodes, getVText } from './tools/vueLoad.mjs'


//empties: 沒有值之各種形狀(與 $ui.gv 判為空者相同: 非字串或空字串)
let empties = [['未給', undefined], ['null', null], ['空字串', '']]

//slotProps: 呼叫具名插槽所給之參數(面板之寬高, 與左側清單一列之資料)
let slotProps = { width: 1000, height: 800, data: { key: 'k', text: 'a1', type: 'node' } }


describe('unit-emptyFields (空欄位之呈現, R-EMPTY-FIELD-01)', function() {
    this.timeout(60000)

    describe('文件頁之中繼資料標籤', function() {

        let full = { id: 'a1', name: 'n', url: 'http://t/n', method: 'get', description: 'd', version: 'v1', levels: 'L1', keywords: 'k1;k2', state: 'ok', creator: 'cr', dataSource: 'ds' }
        let keys = ['version', 'levels', 'keywords', 'state', 'creator', 'dataSource']
        let restore = null
        let vm = null
        let store = null
        let sync0 = null
        let empty = ''

        //pills: 目前各標籤之文字
        let pills = (row) => {
            store.commit(store.types.UpdateTableData, { tableName: 'apis', data: [row] }) //清單只有一列, 重建樹時即選取該列
            return getVNodes(vm, slotProps).filter((n) => /(^|\s)pill(\s|$)/.test((n.data && n.data.staticClass) || '')).map(getVText)
        }

        before(async function() {
            let { store: s, create } = await vueLoad('LayoutContent')
            let over = await getRender('LayoutContent')
            restore = setWindow()
            store = s
            sync0 = store.state.syncState
            store.commit(store.types.UpdateSyncState, true) //資料已同步才顯示工作區
            vm = create({}, { ...over, store })
            vm.section = 'api'
            vm.mode = 'docs'
            empty = vm.$t('empty')
        })

        after(function() {
            if (vm) {
                vm.$destroy()
                store.commit(store.types.UpdateTableData, { tableName: 'apis', data: null })
                store.commit(store.types.UpdateSyncState, sync0)
            }
            if (restore) {
                restore()
            }
        })

        it('EF-001 六欄皆有值: 六個標籤依序出現, 各為欄位名稱(版本與狀態只有值)加其值', function() {
            let ts = ['levels', 'keywords', 'creator', 'dataSource'].map((k) => vm.$t(k))
            assert.ok(ts.every((t) => typeof t === 'string' && t !== ''), JSON.stringify(ts))
            let [levels, keywords, creator, dataSource] = ts
            assert.deepEqual(pills(full), ['v1', `${levels} L1`, `${keywords}k1k2`, 'ok', `${creator} cr`, `${dataSource} ds`])
        })

        for (let key of keys) {
            it(`EF-002 ${key} 沒有值: 該標籤不出現, 其餘五個不變, 也不顯示代表空值之文字`, function() {
                assert.notEqual(empty, '')
                let all = pills(full)
                assert.equal(all.length, 6)
                let expect = all.filter((v, i) => i !== keys.indexOf(key))
                for (let [name, v] of empties) {
                    let rs = pills({ ...full, [key]: v })
                    assert.deepEqual(rs, expect, name)
                    assert.ok(!rs.some((s) => s.includes(empty)), name)
                }
            })
        }

        it('EF-003 六欄皆沒有值: 沒有任何標籤; 標題、網址、說明仍照常顯示空值文字', function() {
            for (let [name, v] of empties) {
                let row = { id: 'a1' }
                for (let k of [...keys, 'name', 'url', 'description']) {
                    row[k] = v
                }
                assert.deepEqual(pills(row), [], name)
                let titles = getVNodes(vm, slotProps).filter((n) => ['op-title', 'op-desc'].includes(n.data && n.data.staticClass)).map(getVText)
                assert.deepEqual(titles, [empty, empty], name)
            }
        })

    })

    describe('登入者資訊', function() {

        let restore = null
        let vm = null
        let store = null
        let self0 = null

        //view: 選單內全部文字與「有無登入者資訊」
        let view = (user) => {
            store.commit(store.types.UpdateUserSelf, user)
            let texts = getVNodes(vm, slotProps).filter((n) => !n.children && n.text !== undefined && !n.isComment).map((n) => n.text.trim()).filter((v) => v !== '')
            return { texts, hasMenuItems: vm.hasMenuItems }
        }

        before(async function() {
            let { store: s, create } = await vueLoad('Layout')
            let over = await getRender('Layout')
            let restoreWindow = setWindow()
            globalThis.document = { title: '' } //元件於取系統名稱時寫入網頁標題
            restore = () => {
                delete globalThis.document
                restoreWindow()
            }
            store = s
            self0 = store.state.userSelf
            vm = create({}, { ...over, store, watch: {} }) //watch 為依文字寬度排版, 須有 DOM
            vm.getTextWidth = () => 100
        })

        after(function() {
            if (vm) {
                store.commit(store.types.UpdateUserSelf, self0)
                vm.$destroy()
            }
            if (restore) {
                restore()
            }
        })

        it('EF-004 姓名與信箱皆有值: 兩者各顯示一次', function() {
            let { texts } = view({ id: 'u1', name: 'NAME-1', email: 'mail-1@example.com', isAdmin: 'y' })
            assert.deepEqual(texts.filter((v) => ['NAME-1', 'mail-1@example.com'].includes(v)), ['NAME-1', 'mail-1@example.com'])
        })

        it('EF-005 姓名或信箱沒有值(null、未給、空字串): 只顯示有值者, 不拋錯, 不出現 null 或 undefined 字樣', function() {
            let base = view({}).texts
            for (let [ne, email] of [...empties, ['有值', 'mail-1@example.com']]) {
                for (let [nn, name] of [...empties, ['有值', 'NAME-1']]) {
                    let { texts, hasMenuItems } = view({ id: 'app:k1', name, email, isAdmin: 'y' })
                    let tag = `email ${ne}／name ${nn}`
                    assert.deepEqual(texts.filter((v) => !base.includes(v)), [name, email].filter((v) => v), tag)
                    assert.ok(!texts.some((v) => /null|undefined/.test(v)), tag)
                    assert.equal(hasMenuItems, !!(name || email), tag) //不顯示語系切換時, 姓名與信箱皆無即沒有選單內容
                }
            }
        })

    })

})
