//授權對照表(test/tools/accessTable.mjs)與 server/WWebApi.mjs 實際開放者逐一相符(規則帳本 R-ACCESS-01; 跨套件規格〈服務端之檢測原則〉D6; spec/設計要點與取捨.md ADR-065)
//
//規格句:
//  AT-1 每一條 hapi 路由(方法、路徑、存取宣告、依序所用之驗證函數)、每一個可由前端呼叫之函數(名稱、外層失敗處置)、每一個表操作與公開之系統函數, 皆列於對照表且相符; 任一方多出或缺少即不通過
//  AT-2 讀取函數讀不出者(計算鍵、展開、非字面值、路由寫在陣列以外)不得靜默略過
//  AT-3 對照表每一項皆有行為測試: api-accessMatrix 以各種呼叫者逐格驗, 其內容須含表內每一項
//
//輸入空間: 開放者 {路由 3, 函數 6, 表操作 1, 公開系統函數 1} × 變動 {多一項, 少一項, 內容改變} ＋ 讀不出之寫法 7 種. 刻意不測: 框架自身路由之靜態核對(由框架註冊, 由 api-accessRoute 以執行中伺服器之路由表核對)
//跑法: npx mocha test/unit-accessTable.test.mjs --timeout 30000
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import ds from '../src/schema/index.mjs'
import { ROUTES, FUNCS, TABLE_FUNCS, SYS_FUNCS_PUBLIC, readAccess, diffAccess } from './tools/accessTable.mjs'


let fdRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
let TABLES = Object.keys(ds)
let read = (...ps) => fs.readFileSync(path.join(fdRoot, ...ps), 'utf8').replace(/\r\n/g, '\n')
let code = read('server', 'WWebApi.mjs')
let codeDc = read('server', 'getOptDataChannel.mjs')


//edit: 將原始碼內恰出現一次之 from 換成 to(供負向對照)
let edit = (from, to, src = code) => {
    assert.equal(src.split(from).length - 1, 1, `負向對照之錨點須恰出現一次: ${from}`)
    return src.replace(from, () => to)
}


describe('unit-accessTable (授權對照表與實際開放者逐一相符, R-ACCESS-01)', function() {

    it('ACC-001 路由、函數、表操作、公開系統函數與對照表相符', function() {
        let r = readAccess(code, codeDc, TABLES)
        assert.deepEqual(diffAccess(r), [])
        //讀到之數量(防讀取函數失效而兩方皆空)
        assert.deepEqual([r.routes.length, r.funcs.length, r.tableFuncs.length, r.sysFuncsPublic.length, r.extraRoutes], [3, 6, 1, 1, 0])
        assert.deepEqual([ROUTES.length, FUNCS.length, TABLE_FUNCS.length, SYS_FUNCS_PUBLIC.length], [3, 6, 1, 1])
    })

    it('ACC-002 負向對照: 多一項、少一項或內容改變者各得對應之差異', function() {
        let dcMethods = 'methodsExec: [\'select\'],'
        let cases = [
            ['多一條路由', edit('    let apis = [\n', '    let apis = [\n        { method: \'GET\', gate: \'public\', path: \'/api/new\', handler: async () => \'x\' },\n'), codeDc, /路由 開放而對照表未列: .*\/api\/new/],
            ['路由未給存取宣告', edit('            gate: \'public\', //應用系統', '            //應用系統'), codeDc, /路由 開放而對照表未列: .*"path":"\/syncAndReplaceTabs","gate":""/],
            ['路由改方法', edit('            method: \'POST\',\n            gate', '            method: \'GET\',\n            gate'), codeDc, /路由 開放而對照表未列: .*"GET","path":"\/syncAndReplaceTabs"/],
            ['登入檢查少了系統管理者檢查', edit('await assertAdmin(user, \'getUserByToken\')', ''), codeDc, /路由 開放而對照表未列: .*"path":"\/api\/getUserByToken","gate":"public","guards":\["getAndVerifyClientUser"\]/],
            ['清單路由換驗證函數', edit('await getAndVerifyClientUser(token, \'getApisList\')', 'await getTokenUser(token)'), codeDc, /路由 開放而對照表未列: .*"path":"\/api\/getApisList","gate":"public","guards":\[\]/],
            ['匯入路由之驗證移除', edit('return await getAndVerifyAppUser(token, \'syncAndReplaceTabs\')', 'return {}'), codeDc, /路由 開放而對照表未列: .*"path":"\/syncAndReplaceTabs","gate":"public","guards":\[\]/],
            ['多一個函數', edit('            getWebInfor: wrapErrLog(', '            dropAll: wrapErrLog(\'dropAll\', () => 1),\n            getWebInfor: wrapErrLog('), codeDc, /函數 開放而對照表未列: .*dropAll/],
            ['函數未經 wrapErrLog', edit('getWebInfor: wrapErrLog(\'getWebInfor\', getWebInfor),', 'getWebInfor,'), codeDc, /函數 開放而對照表未列: .*"getWebInfor","wrap":""/],
            ['多一種表操作', code, edit(dcMethods, 'methodsExec: [\'select\', \'insert\'],', codeDc), /表操作 開放而對照表未列: apis\.insert/],
            ['多公開一個系統函數', edit('sysFuncsPublic: [\'[sys:getFuncList]\'],', 'sysFuncsPublic: [\'[sys:getFuncList]\', \'[sys:polling]\'],'), codeDc, /公開之系統函數 開放而對照表未列: \[sys:polling\]/],
            ['路由加在陣列以外', edit('    let optServ = {\n', '    apis.push({})\n    let optServ = {\n'), codeDc, /陣列以外另行加路由 1 處/],
            ['路由直接加在伺服器', edit('    let optServ = {\n', '    server.route({})\n    let optServ = {\n'), codeDc, /陣列以外另行加路由 1 處/],
        ]
        for (let [label, c, d, re] of cases) {
            let rs = diffAccess(readAccess(c, d, TABLES))
            assert.ok(rs.some((s) => re.test(s)), `${label}: 應得差異 ${re}, 實得 ${JSON.stringify(rs)}`)
        }
        //資料表多一個者, 其表操作亦須列入對照表
        assert.deepEqual(diffAccess(readAccess(code, codeDc, [...TABLES, 'extra'])), ['表操作 開放而對照表未列: extra.select'])
    })

    it('ACC-003 讀不出之寫法一律拋錯, 不靜默略過', function() {
        let dcMethods = 'methodsExec: [\'select\'],'
        let cases = [
            ['路由以展開併入', edit('    let apis = [\n', '    let apis = [\n        { ...x },\n'), codeDc, /apis\[0\] has a computed or spread property/],
            ['路由為變數', edit('    let apis = [\n', '    let apis = [\n        x,\n'), codeDc, /apis\[0\] is not an object literal/],
            ['函數以展開併入', edit('            getWebInfor: wrapErrLog(', '            ...more,\n            getWebInfor: wrapErrLog('), codeDc, /kpFunExt has a computed or spread property/],
            ['選項另以他物件展開', edit('        ...optDataChannel,\n', '        ...optDataChannel,\n        ...optOther,\n'), codeDc, /optServ has a computed or spread property/],
            ['資料通道選項改由他處產生', edit('let optDataChannel = getOptDataChannel(', 'let optDataChannel = other('), codeDc, /optDataChannel is not the result of getOptDataChannel/],
            ['表操作清單為變數', code, edit(dcMethods, 'methodsExec: ms,', codeDc), /methodsExec is not an array literal/],
            ['改交另一個路由陣列', edit('        apis,\n', '        apis: other,\n'), codeDc, /optServ\.apis is not the variable apis/],
        ]
        for (let [label, c, d, re] of cases) {
            assert.throws(() => readAccess(c, d, TABLES), re, label)
        }
    })

    it('ACC-004 對照表每一項皆在 api-accessMatrix 之內(行為由該檔逐格驗)', function() {
        let mx = read('test', 'api-accessMatrix.test.mjs')
        let names = [...ROUTES.map((r) => r.path), ...TABLE_FUNCS.map((f) => f.name), ...FUNCS.map((f) => f.name)]
        assert.deepEqual(names.filter((s) => !mx.includes(s)), [])
    })

})
