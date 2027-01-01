//語系文字之合併 server/procLang.mjs(規則帳本 R-LANG-EXT-01)
//
//述語:
//  PL-1 kpLangExt 之某鍵值不是「逐語系文字物件」(null、字串、數字、陣列、空物件等)者略過該鍵: 內建鍵維持內建文字, 新鍵不出現; 其餘鍵照常覆寫; 不拋錯;
//  PL-2 debug 為 true 時略過之情形提示一次(同一行程只一次, 只列設定鍵名 kpLangExt, 不含內容); 未開 debug 不提示;
//  PL-3 webName、webDescription、kpLangExt 整個無效(非物件、空物件)者視為未給, 三者之提示方式相同;
//  PL-4 合法之覆寫照用; kpLangExt 先於 webName, 同名鍵以 webName 為準.
//跑法: npx mocha test/unit-procLang.test.mjs --timeout 30000
import assert from 'assert/strict'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import procLang from '../server/procLang.mjs'


describe('unit-procLang (R-LANG-EXT-01)', function() {

    let base = procLang({})
    let msgs = []
    let funLog = (msg) => msgs.push(msg)
    beforeEach(function() {
        msgs = []
        getOptReader.resetWarned()
    })

    it('PL-001 某鍵之值為 null、undefined、字串、數字、布林、陣列、空物件 → 略過該鍵, 其餘照常', function() {
        for (let bad of [null, undefined, 'text', '', 5, true, [], ['x'], {}]) {
            let r = procLang({ kpLangExt: { ok: bad, myNew: bad, close: { eng: 'E1', cht: 'C1' }, added: { eng: 'E2', cht: 'C2' } } })
            let title = JSON.stringify(bad)
            for (let lang of ['eng', 'cht']) {
                assert.equal(r[lang].ok, base[lang].ok, title)
                assert.equal(typeof r[lang].ok, 'string')
                assert.equal('myNew' in r[lang], false, title)
            }
            assert.deepEqual([r.eng.close, r.cht.close, r.eng.added, r.cht.added], ['E1', 'C1', 'E2', 'C2'])
            assert.equal(Object.keys(r.eng).length, Object.keys(base.eng).length + 1)
        }
    })

    it('PL-002 提示: debug 為 true 時只提示一次且不含內容; 未開 debug 不提示; 全部合法者不提示', function() {
        let bad = { a: null, b: 'secret-text', c: 5 }
        procLang({ kpLangExt: bad, funLog })
        assert.deepEqual(msgs, [])
        procLang({ kpLangExt: { a: { eng: 'x', cht: 'y' } }, debug: true, funLog })
        assert.deepEqual(msgs, [])
        procLang({ kpLangExt: bad, debug: true, funLog })
        procLang({ kpLangExt: bad, debug: true, funLog })
        assert.deepEqual(msgs, ['[w-web-api] invalid opt.kpLangExt: must be an object whose values are non-empty objects, using default {} for those keys'])
    })

    it('PL-003 webName、webDescription、kpLangExt 整個無效者視為未給, debug 為 true 時各提示一次且用語相同', function() {
        for (let bad of ['x', 5, true, [], ['x'], {}]) {
            let r = procLang({ webName: bad, webDescription: bad, kpLangExt: bad })
            assert.deepEqual(r, base)
        }
        procLang({ webName: 'x', webDescription: 'x', kpLangExt: 'x', debug: true, funLog })
        assert.deepEqual(msgs.sort(), ['kpLangExt', 'webDescription', 'webName'].map((k) => `[w-web-api] invalid opt.${k}: must be a non-empty object, using the default`))
    })

    it('PL-004 合法之 webName、webDescription、kpLangExt 照用; kpLangExt 先於 webName(同名鍵以 webName 為準)', function() {
        let r = procLang({ webName: { eng: 'N1', cht: 'N2' }, webDescription: { eng: 'D1', cht: 'D2' }, kpLangExt: { webName: { eng: 'X', cht: 'X' }, ok: { eng: 'O1', cht: 'O2' } } })
        assert.deepEqual([r.eng.webName, r.cht.webName, r.eng.webDescription, r.cht.webDescription, r.eng.ok, r.cht.ok], ['N1', 'N2', 'D1', 'D2', 'O1', 'O2'])
    })

})
