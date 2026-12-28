//unit-srLogArgsGuard.test.mjs — server/ 內寫入 srLog(server log)之全部站點, 引數不得含未經處置之資料值(守門測試; dspec〈診斷輸出與遮罩〉D6, 規則 R-LOG-03, ADR-064)
//
// 規則(D6): 後端與資料庫之錯誤原文不寫, 只寫 getDiagBriefErr 摘要; 資料值不寫; 來源字串經 logText(maskDiagText)單行化限長; 權杖經 maskDiagToken
// 掃描: test/tools/srLogArgsScan.mjs(AST, 以專案直接相依之 eslint 解析; 與 w-web-sso、w-web-perm 同一份, 逐字相同), 站點 = srLog.<level>(...)、srLog[level](...)
//   SG-001 掃描器自測: 各盲點寫法(簡寫屬性、計算鍵、CRLF、樣板字串、條件運算式、巢狀處置函數等)之正例與負例
//   SG-002 server/ 全部站點無違規(具名例外逐項有理由並以筆數釘住); 站點數依檔釘住, 並與另一種計法(去註解後之正規式)相符
//   SG-003 植入違規於真實檔案(記憶體中之複本)各一, 掃描須回報(先紅後綠之常駐版: 防掃描器與守門失效)
//   SG-004 srLog 不逸出: 無別名、無非呼叫式之取用(逸出者之後以他名呼叫不被掃描)
//   SG-005 各站點之鍵名清單(siteKeys): 鍵名詞彙釘住、禁用鍵(id、email、password 等)、敏感事件之鍵集合釘住、以展開或變數傳入物件之站點(鍵名無從得知)釘住(資料列主鍵 `.id` 不以名稱掃描判定, 改由此守門)
//   SG-006 轉手寫入之接縫: ormFail 之呼叫處(info 引數只許經 logNames)與 syncApis 之 genSafeLog(掃描器看不到轉手之後的寫法, 故於呼叫處釘住)
//   處置函數分兩類: 摘要類(輸出不含引數內容, 掃描器略過其引數)、清理類(輸出含引數內容, 掃描器仍檢查其引數, `logText(err.message)` 仍違規)
//與 w-web-sso、w-web-perm 同名檔之差異(本檔專屬部分, SG-001 與 SG-004 逐字相同): ①站點數、具名例外、PINNED、VOCAB、SPREAD 與植入清單為本套件者; ②stripComments 本檔內建(同 w-web-perm);
//  ③本套件無 syncCore 區域包裝 logError; ④多一項 SG-006(本套件以 ormFail 與 genSafeLog 轉手寫入)

import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { scanCode, scanDir, findEscapes, siteKeys, SAFE_CALLS, SUMMARY_CALLS, SANITIZE_CALLS } from './tools/srLogArgsScan.mjs'


let __dirname = path.dirname(fileURLToPath(import.meta.url))
let fdRoot = path.resolve(__dirname, '..')
let read = (rel) => fs.readFileSync(path.join(fdRoot, rel), 'utf8')
//procApis 之 rowsInvalid 站點之事件值(原始碼文字); 拆開書寫以免觸發 eslint no-template-curly-in-string
let EV_ROWS = '`$' + '{event}-rowsInvalid`'

//stripComments: 去除行註解與區塊註解(僅供站點計數之第二種計法, 不處理字串內的 //; 同 w-web-sso test/tools/diagWire.mjs)
function stripComments(s) {
    return s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
}

//具名例外: 引數內出現被禁名稱, 但經核對並非資料值者(逐項有理由, 以 file + kind + text 比對並釘住筆數; 新增例外須同步更新此表與規則帳本 R-LOG-03)
const EXCEPTIONS = [
    { file: 'server/staLogs/staLogsCore.mjs', kind: '.name', text: 'f.name', count: 1, reason: 'f 為 staLogs 掃描之 log 檔案(檔名如 2026-12-15T10.log), name 為檔案名稱, 非使用者姓名; 寫入前經 logNameOf, 只認輪替檔名(YYYY-MM-DD[THH].log), 其餘檔名寫 (other)' },
    { file: 'server/procProxy.mjs', kind: 'raw error variable', text: 'errType', count: 1, reason: 'errType 為 getDiagBriefErr 摘要物件 brief 之屬性(內建錯誤類別名), 非原始錯誤變數' },
    { file: 'server/procProxy.mjs', kind: 'raw error variable', text: 'errCode', count: 1, reason: 'errCode 為 getDiagBriefErr 摘要物件 brief 之屬性(名單內之系統與 Node 代碼), 非原始錯誤變數' },
]

//各檔之站點數(AST 計; 與另一種計法相符, 見 SG-002); 其餘檔 0
const SITES = {
    'server/WWebApi.mjs': 15,
    'server/outKey.mjs': 2,
    'server/getOptDataChannel.mjs': 1,
    'server/ormErrKey.mjs': 1,
    'server/procApis.mjs': 3,
    'server/procProxy.mjs': 9,
    'server/staLogs/staLogsCore.mjs': 1,
    'server/syncApis.mjs': 10,
}


describe('srLog 寫入站點之引數守門 (D6, R-LOG-03)', function() {

    it('SG-001 掃描器自測: 各盲點寫法皆被抓到, 處置後之寫法不誤報', function() {
        let kinds = (code) => scanCode(code).findings.map((f) => f.kind).sort()
        //正例: 必須回報
        let bad = [
            ['srLog.info({ err: getErrorMessage(err) })', ['getErrorMessage()']],
            ['srLog.error({ m: err.message })', ['.message']],
            ['srLog.error({ m: e[\'message\'] })', ['.message']],
            ['srLog.info({ email })', ['identifier email']], //簡寫屬性: 值為同名識別字
            ['srLog.info({ who: user.name })', ['.name']],
            ['srLog.info({ who: user.email })', ['.email']],
            ['srLog.info({ pw: password })', ['identifier password']],
            ['srLog.info({ pw: req.password })', ['.password']],
            ['srLog.warn({ err })', ['raw error variable']],
            ['srLog.warn({ x: errTemp })', ['raw error variable']],
            ['srLog.warn({ x: error })', ['raw error variable']],
            ['srLog.warn({ x: e })', ['raw error variable']],
            ['srLog[\'info\']({ x: err.message })', ['.message']], //括號存取之站點(計算鍵為字面值)
            ['srLog[level]({ event: \'boot\', x: err })', ['raw error variable']], //計算鍵之站點(logBoot 形式)
            ['logError({ event: \'x\', err: e })', ['raw error variable']], //procProtect 之 logError 站點
            ['srLog.info({ msg: `bad $' + '{err.message}` })', ['.message']], //樣板字串之插值(拆開書寫以免觸發 eslint no-template-curly-in-string)
            ['srLog.info({ a: { b: { c: getErrorMessage(err) } } })', ['getErrorMessage()']], //巢狀物件
            ['srLog.info({ a: [err.message] })', ['.message']], //陣列
            ['srLog.info({ a: ok ? err.message : \'\' })', ['.message']], //條件運算式之分支
            ['srLog.info({ a: x || err.message })', ['.message']], //邏輯運算式
            ['srLog.info(err.message)', ['.message']], //直接以字串為引數
            ['srLog.info({ a: logText(x), b: err.message })', ['.message']], //處置函數旁之違規
            ['srLog.info({ a: logText(err.message) })', ['.message']], //清理類處置函數(logText)不消除其引數內之錯誤原文(外審 sol#10)
            ['srLog.info({ a: maskDiagText(user.email, [], { oneline: true }) })', ['.email']], //同上: maskDiagText 只單行化、限長、遮憑證樣式
            ['srLog.info({ a: logText(name) })', ['identifier name']],
            ['srLog.info({ a: maskDiagHttpUrl(password) })', ['identifier password']],
            ['srLog.info({ t: token })', ['identifier token']], //權杖原值(須經 maskDiagToken)
            ['srLog.info({ t: req.token })', ['.token']],
            ['srLog.info({ t: logText(token) })', ['identifier token']], //logText 不遮整串權杖之全文, 權杖須走 maskDiagToken
            ['srLog.info({ a: getErrorMessage(err), b: u.name, c: err })', ['.name', 'getErrorMessage()', 'raw error variable']], //同一站點多項
            ['srLog.info({ event: \'a\' })\r\nsrLog.info({ x: err.message })\r\n', ['.message']], //CRLF 之檔
        ]
        for (let [code, want] of bad) {
            assert.deepStrictEqual(kinds(code), [...want].sort(), code.slice(0, 60))
            assert.ok(scanCode(code).sites >= 1, `應計為站點: ${code.slice(0, 60)}`)
        }
        //負例: 不得誤報
        let good = [
            'srLog.info({ err: getDiagBriefErr(err, OPT) })',
            'srLog.info({ key: logResKey(err) })',
            'srLog.info({ msg: logMsgKey(msg, keys) })',
            'srLog.info({ account: logText(account), lang: logKey(lang, codes) })',
            'srLog.info({ value: maskKv(key, value), token: maskDiagToken(token) })',
            'srLog.info({ referer: logText(maskDiagHttpUrl(referer, { keepPath: true })) })',
            'srLog.warn({ preview: maskDiagText(raw, [], { oneline: true, maxLen: 64 }) })',
            'srLog.info({ targetUserId: logText(targetUserId), userId: logText(userId) })', //使用者主鍵(可原文, 來自請求故單行化限長)
            'srLog.info({ shape: getDiagShape(email) })',
            'srLog.info({ name: \'fixed\', email: \'fixed\', message: \'fixed\' })', //鍵名為 name、email、message 之字面值屬性
            'srLog.info({ event: \'a\', userId, ip })',
            'srLog.error({ errBlock: errBlock !== null ? getDiagBriefErr(errBlock, OPT) : \'\' })', //條件運算式之條件不算
            'srLog.error({ a: err ? getDiagBriefErr(err, OPT) : \'\' })',
            'let m = err.message\r\nconsole.log(err.message, email, name)\r\n', //站點之外(不歸本守門管)
            'srLogger.info({ err })', //名稱相近之他物件
            'log.info({ err })',
            'srLog.timeout({ err })', //非等級方法
        ]
        for (let code of good) {
            assert.deepStrictEqual(scanCode(code).findings, [], code.slice(0, 60))
        }
        //站點計數: 與違規無關, 含巢狀
        assert.strictEqual(scanCode('srLog.info({ a: 1 })\nsrLog.warn({ b: 2 })\nlogError({ c: 3 })\nsrLog[l]({})\nsrLogger.info({})').sites, 4)
        assert.strictEqual(scanCode('srLog.info(srLog.warn({ x: err.message }))').sites, 2)
        //處置函數清單, 皆為 wsemi 共用函數或本套件 srLog.mjs 之組合函數; 摘要類(掃描器略過其引數)與清理類(仍檢查其引數)分列
        assert.deepStrictEqual([...SUMMARY_CALLS].sort(), ['getDiagBriefErr', 'getDiagShape', 'logKey', 'logMsgKey', 'logResKey', 'maskDiagToken', 'maskKv'])
        assert.deepStrictEqual([...SANITIZE_CALLS].sort(), ['logText', 'maskDiagCtrl', 'maskDiagHttpUrl', 'maskDiagText'])
        assert.deepStrictEqual([...SAFE_CALLS].sort(), [...SUMMARY_CALLS, ...SANITIZE_CALLS].sort())
        //語法錯誤須拋錯(不得靜默回空)
        assert.throws(() => scanCode('srLog.info({ x: '), /parse failed/)
    })

    it('SG-002 server/ 全部站點無違規: 引數不含 getErrorMessage()、.message、email、name、password 之原值與原始錯誤變數(具名例外逐項釘住); 站點數依檔釘住', function() {
        let { files } = scanDir(fdRoot, 'server')
        //掃描範圍: 檔數不得為 0 或偏少
        assert.ok(files.size >= 20, `server/ 之 .mjs 檔數 ${files.size}`)
        let sites = {}
        let left = []
        let used = new Map()
        for (let [f, r] of files) {
            if (r.sites > 0) {
                sites[f] = r.sites
            }
            for (let fd of r.findings) {
                let ex = EXCEPTIONS.find((x) => x.file === f && x.kind === fd.kind && x.text === fd.text)
                if (ex) {
                    used.set(ex, (used.get(ex) || 0) + 1)
                }
                else {
                    left.push(`${f}:${fd.line} ${fd.kind}: ${fd.text}`)
                }
            }
        }
        assert.deepStrictEqual(left, [], '引數含未經處置之資料值或錯誤原文(請改用 getDiagBriefErr / logResKey / logText / maskKv 等, 或於 EXCEPTIONS 具名並寫理由)')
        for (let ex of EXCEPTIONS) {
            assert.strictEqual(used.get(ex) || 0, ex.count, `例外 ${ex.file} ${ex.text} 之筆數(例外已失效或新增)`)
        }
        assert.deepStrictEqual(sites, SITES, '各檔站點數(新增或移除站點須同步本表與站點表)')
        //另一種計法: 去註解後以正規式計 `srLog.<等級>(`、`srLog[…](`、`logError(`(不含其定義)
        let re = /\b(?:srLog\.(?:fatal|error|warn|info|debug|trace|log)|srLog\[\w+\]|logError)\(/g
        let byRegex = {}
        for (let f of files.keys()) {
            let n = (stripComments(read(f)).match(re) || []).length
            if (n > 0) {
                byRegex[f] = n
            }
        }
        assert.deepStrictEqual(byRegex, SITES, 'AST 與正規式兩種計法之站點數應相同')
        //掃描範圍只有 server/; 根目錄之啟動與工具腳本(srv.mjs、g_*.mjs)不得有任何站點, 否則守門看不到(註解內之 srLog 字樣不計)
        let roots = fs.readdirSync(fdRoot).filter((f) => f === 'srv.mjs' || /^g_.*\.mjs$/.test(f))
        assert.ok(roots.includes('srv.mjs') && roots.length >= 4, `根目錄腳本清單: ${roots}`)
        assert.deepStrictEqual(roots.filter((f) => /\bsrLog\s*[.[]/.test(stripComments(read(f)))), [], '根目錄腳本不得寫 srLog(須寫則先擴充掃描範圍與站點表)')
    })

    it('SG-003 植入違規於真實檔案(記憶體中之複本)各一: 掃描須回報恰一項新違規(錨點須存在)', function() {
        //[檔, 錨點(原文, 須存在; 出現多處者取首個出現處), 取代文, 預期之違規類別, 預期之違規文字]
        let plants = [
            ['server/outKey.mjs', 'srLog.error({ event, msg: key, err: getDiagBriefErr(err, LOG_ERR_OPT) })', 'srLog.error({ event, msg: key, err: err.message })', '.message', 'err.message'], //kpfun 與 route 邊界之錯誤原文改回
            ['server/outKey.mjs', 'srLog.error({ event, msg: key, err: getDiagBriefErr(err, LOG_ERR_OPT) })', 'srLog.error({ event, msg: key, err: logText(err.message) })', '.message', 'err.message'], //清理類包住錯誤原文仍違規(外審 sol#10)
            ['server/outKey.mjs', 'srLog.error({ event, err: key })', 'srLog.error({ event, err: err })', 'raw error variable', 'err'], //已知鍵改回原值
            ['server/WWebApi.mjs', 'srLog.info({ event: \'verifyClientUser\', from, userId: get(user, \'id\', \'\') })', 'srLog.info({ event: \'verifyClientUser\', from, userId: user.email })', '.email', 'user.email'],
            ['server/WWebApi.mjs', 'srLog.info({ event: \'api/getApisList\', userId })', 'srLog.info({ event: \'api/getApisList\', userId: token })', 'identifier token', 'token'], //權杖原值
            ['server/getOptDataChannel.mjs', '...logNames(tableName, methodName) })', '...logNames(tableName, methodName), v: input.name })', '.name', 'input.name'],
            ['server/ormErrKey.mjs', 'orm: getDiagBriefErr(err, LOG_ERR_OPT), ...info })', 'orm: err.message, ...info })', '.message', 'err.message'],
            ['server/procApis.mjs', 'srLog.error({ event: ' + EV_ROWS + ', err: \'getDataError\' })', 'srLog.error({ event: ' + EV_ROWS + ', err: e })', 'raw error variable', 'e'],
            ['server/procProxy.mjs', 'msg: logText(redirectDetail) })', 'msg: logText(err.message) })', '.message', 'err.message'],
            ['server/procProxy.mjs', 'header: validName ? logText(k) : maskDiagToken(k)', 'header: validName ? logText(k) : password', 'identifier password', 'password'],
            ['server/syncApis.mjs', 'err: key, orm: getDiagBriefErr(err, LOG_ERR_OPT), keyTable', 'err: key, orm: getErrorMessage(err), keyTable', 'getErrorMessage()', 'getErrorMessage(err)'],
            ['server/syncApis.mjs', 'srLog.info({ event: \'syncAndReplaceTabs-diff\', keyTable, group: getDiagShape(group), ...r })', 'srLog.info({ event: \'syncAndReplaceTabs-diff\', keyTable, group: getDiagShape(group), name, ...r })', 'identifier name', 'name'],
            ['server/staLogs/staLogsCore.mjs', 'key: \'staLogsFileSkipped\', name: logNameOf(f.name) }', 'key: \'staLogsFileSkipped\', name: logNameOf(f.name), err: err.message }', '.message', 'err.message'],
        ]
        for (let [f, anchor, repl, kind, text] of plants) {
            let code = read(f)
            let i = code.indexOf(anchor)
            assert.ok(i >= 0, `${f} 之錨點不存在: ${anchor}`)
            let base = scanCode(code).findings.length
            let planted = scanCode(code.slice(0, i) + repl + code.slice(i + anchor.length))
            assert.strictEqual(planted.findings.length, base + 1, `${f}: 植入「${repl}」應多回報一項`)
            assert.ok(planted.findings.some((x) => x.kind === kind && x.text === text), `${f}: 應回報 ${kind} ${text}`)
        }
    })

    it('SG-004 srLog 不逸出: server/ 內無別名、解構、非呼叫式之取用(逸出者之後以他名呼叫不被掃描); 逸出掃描器自測', function() {
        //自測: 正例
        for (let code of ['let l = srLog', 'l = srLog', 'const { info } = srLog', 'let f = srLog.info', 'p.catch(srLog.error)', 'let f = srLog[\'info\']']) {
            assert.ok(findEscapes(code).length >= 1, code)
        }
        //負例: 站點、以參數傳遞、物件簡寫、函數參數、守衛式之型別檢查(只判斷不取用)
        for (let code of ['srLog.info({})', 'f(srLog)', 'g({ srLog, a: 1 })', 'function f({ srLog }) { srLog.info({}) }', 'srLog[level]({})', 'if (srLog && isfun(srLog.debug)) { srLog.debug({}) }', 'function f() { if (!(srLog && isfun(srLog.warn))) { return } }']) {
            assert.deepStrictEqual(findEscapes(code), [], code)
        }
        //型別檢查以外之非呼叫式取用仍為逸出(即使寫在 isfun 附近)
        for (let code of ['if (srLog && isfun(srLog.debug)) { let f = srLog.debug }', 'isfun(x, srLog.debug) && p.catch(srLog.error)', 'other(srLog.warn)']) {
            assert.ok(findEscapes(code).length >= 1, code)
        }
        let { files } = scanDir(fdRoot, 'server')
        let esc = []
        for (let f of files.keys()) {
            for (let x of findEscapes(read(f))) {
                esc.push(`${f}:${x.line} ${x.kind}: ${x.text}`)
            }
        }
        assert.deepStrictEqual(esc, [], 'srLog 逸出(別名、解構、非呼叫式之取用)')
    })

    it('SG-005 各站點之鍵名: 詞彙釘住、禁用鍵(id/email/password 等)不得出現、敏感事件之鍵集合釘住、鍵名無從得知之站點釘住', function() {
        //siteKeys 自測
        assert.deepStrictEqual(siteKeys('srLog.info({ event: \'a\', x, \'y\': 1, ...z, [k]: 2 })'), [{ line: 1, event: 'a', keys: ['event', 'x', 'y'], spread: true }])
        assert.deepStrictEqual(siteKeys('srLog.warn(o)\nlogError({ event: \'t\', timer })\r\nsrLog[l]({ id })'), [
            { line: 1, event: '', keys: [], spread: true },
            { line: 2, event: 't', keys: ['event', 'timer'], spread: false },
            { line: 3, event: '', keys: ['id'], spread: false },
        ])
        assert.deepStrictEqual(siteKeys('let a = { id: 1 }\nfoo({ email: 2 })'), [], '站點之外不算')

        //收集: 逐檔取各站點之鍵名, 彙整為 { 檔|事件 → 鍵集合 }
        let collect = (codeOf) => {
            let ev = new Map()
            let spread = {}
            let used = new Set()
            for (let f of Object.keys(SITES)) {
                for (let r of siteKeys(codeOf(f))) {
                    if (r.spread) {
                        spread[f] = (spread[f] || 0) + 1
                    }
                    let k = `${f}|${r.event}`
                    if (!ev.has(k)) {
                        ev.set(k, new Set())
                    }
                    for (let x of r.keys) {
                        if (x !== 'event') {
                            ev.get(k).add(x)
                        }
                        used.add(x)
                    }
                }
            }
            return { ev, spread, used }
        }

        //詞彙: 站點可用之全部鍵名(新增鍵名須同步本表與規則帳本 R-LOG-03, 並逐一確認其值經處置; index 為列號整數、field 為欄位名、group 僅寫形狀、name 僅 staLogs 之 log 檔名)
        const VOCAB = ['apiType', 'err', 'errCode', 'errName', 'event', 'field', 'from', 'group', 'header', 'hop', 'index', 'key', 'keyTable', 'msg', 'n', 'nAdd', 'nDel', 'nUpdate', 'name', 'orm', 'reason', 'stage', 'step', 'userId']
        //禁用鍵: 個資、密碼之鍵名與資料列(整列或值)之鍵名(使用者主鍵一律以 userId 命名, 資料列主鍵與權杖主鍵不寫)
        const FORBIDDEN = ['id', 'email', 'mail', 'password', 'passwd', 'pwd', 'newPassword', 'oldPassword', 'phone', 'tel', 'mobile', 'userName', 'fullName', 'displayName', 'content', 'data', 'rows', 'detail', 'message', 'stack', 'value', 'raw', 'rawRestore']
        //鍵名 name 只許出現在 staLogs 之略過警告(其值為 log 檔案名稱, 見 SG-002 之具名例外)
        const NAME_ONLY = 'server/staLogs/staLogsCore.mjs|fun-staLogs'
        //敏感事件之鍵集合(同一檔同一事件之全部站點之聯集; event 不列; 事件名為樣板或變數者歸於 '' 事件)
        const PINNED = {
            'server/WWebApi.mjs|': [], //注入函數之 onFail、orm-diag 之轉寫、kpfun 之成功
            'server/WWebApi.mjs|boot-genEntry': ['err', 'key'],
            'server/WWebApi.mjs|WServHapiServer-init-error': ['msg'],
            'server/outKey.mjs|': ['err', 'msg'], //kpfun 與 route 邊界(msg 只為固定鍵 anUnexpectedErrorOccurred)
            'server/WWebApi.mjs|verifyClientUser': ['from', 'userId'],
            'server/WWebApi.mjs|verifyAppUser': ['from', 'userId'],
            'server/WWebApi.mjs|api/getUserByToken': ['userId'],
            'server/WWebApi.mjs|api/getApisList': ['userId'],
            'server/WWebApi.mjs|api/syncAndReplaceTabs': ['keyTable', 'userId'],
            'server/WWebApi.mjs|verifyConn': ['apiType', 'err'],
            'server/WWebApi.mjs|getUserIdByToken': ['err'],
            'server/getOptDataChannel.mjs|authorizeExec': ['err'],
            'server/ormErrKey.mjs|': ['err', 'orm'],
            'server/procApis.mjs|': ['err'],
            'server/procProxy.mjs|proxyRequest-headers': ['err', 'header', 'reason'],
            'server/procProxy.mjs|proxyRequest-target': ['err', 'hop', 'reason'],
            'server/procProxy.mjs|proxyRequest-redirect': ['err', 'msg', 'reason'],
            'server/procProxy.mjs|proxyRequest-response': ['err', 'hop'],
            'server/procProxy.mjs|inject-isAllowTarget-fail': [],
            'server/procProxy.mjs|proxyRequest-fetch': ['err', 'errCode', 'errName'],
            'server/syncApis.mjs|syncAndReplaceTabs': ['err', 'field', 'group', 'index', 'keyTable', 'reason'],
            'server/syncApis.mjs|syncAndReplaceTabs-orm': ['err', 'group', 'keyTable', 'orm', 'step'],
            'server/syncApis.mjs|syncAndReplaceTabs-delNoSrcKey': ['group', 'keyTable', 'n'],
            'server/syncApis.mjs|syncAndReplaceTabs-diff': ['group', 'keyTable'],
            'server/syncApis.mjs|syncAndReplaceTabs-restoreFail': ['err', 'group', 'keyTable', 'nAdd', 'nDel', 'nUpdate', 'stage'],
            [NAME_ONLY]: ['key', 'name'],
        }
        //鍵名無從得知之站點(以展開、計算鍵、變數傳入物件或無物件引數): 皆經逐一核對——WWebApi 2 處(wrapInjected 之 onFail 描述物件 info 〔只含白名單 key 或型別與名稱形狀〕與 orm-diag 之 genDiagFunLog 轉寫〔safeKeys 名單另由 unit-ormDiagLog 釘住〕);
        //  procProxy 1 處(isAllowTarget 之 onFail 描述物件 info, 同上); getOptDataChannel 1 處(...logNames, 只含經 logKey 之 tableName、methodName)、ormErrKey 1 處(...info, 呼叫處見 SG-006)、procApis 1 處(logExternal 之 ...extra, 呼叫處只給欄位名與固定原因)、
        //  syncApis 3 處(rejectRow 之 ...{ reason }、diff 之 ...r 兩處〔只含四個筆數〕)
        const SPREAD = { 'server/WWebApi.mjs': 2, 'server/getOptDataChannel.mjs': 1, 'server/ormErrKey.mjs': 1, 'server/procApis.mjs': 1, 'server/procProxy.mjs': 1, 'server/syncApis.mjs': 3 }

        let bad = ({ ev, spread, used }) => {
            let out = []
            for (let x of used) {
                if (FORBIDDEN.includes(x)) {
                    out.push(`禁用鍵 ${x}`)
                }
                if (!VOCAB.includes(x)) {
                    out.push(`詞彙外之鍵 ${x}`)
                }
            }
            for (let [k, set] of ev) {
                if (set.has('name') && k !== NAME_ONLY) {
                    out.push(`${k}: 鍵 name 只許出現在 ${NAME_ONLY}`)
                }
            }
            for (let [k, want] of Object.entries(PINNED)) {
                let got = ev.has(k) ? [...ev.get(k)].sort() : null
                if (JSON.stringify(got) !== JSON.stringify([...want].sort())) {
                    out.push(`${k}: 鍵集合 ${JSON.stringify(got)} 不等於 ${JSON.stringify(want)}`)
                }
            }
            if (JSON.stringify(spread) !== JSON.stringify(SPREAD)) {
                out.push(`鍵名無從得知之站點 ${JSON.stringify(spread)} 不等於 ${JSON.stringify(SPREAD)}`)
            }
            return out
        }

        //真實檔案: 無違規
        let real = collect((f) => read(f))
        assert.deepStrictEqual(bad(real), [], 'server/ 之站點鍵名')
        assert.deepStrictEqual([...real.used].sort(), [...VOCAB].sort(), '詞彙表之鍵皆有站點使用(移除站點後同步刪除本表之鍵)')

        //植入(記憶體中之複本): 各須回報
        let plantsKeys = [
            ['server/WWebApi.mjs', 'srLog.info({ event: \'api/getApisList\', userId })', 'srLog.info({ event: \'api/getApisList\', userId, email: u.email })', '禁用鍵 email'],
            ['server/procApis.mjs', 'srLog.error({ event: ' + EV_ROWS + ', err: \'getDataError\' })', 'srLog.error({ event: ' + EV_ROWS + ', err: \'getDataError\', id: 1 })', '禁用鍵 id'],
            ['server/syncApis.mjs', 'event: \'syncAndReplaceTabs-delNoSrcKey\', keyTable', 'event: \'syncAndReplaceTabs-delNoSrcKey\', rows: items, keyTable', '禁用鍵 rows'],
            ['server/ormErrKey.mjs', 'orm: getDiagBriefErr(err, LOG_ERR_OPT), ...info })', 'orm: getDiagBriefErr(err, LOG_ERR_OPT), raw: r, ...info })', '禁用鍵 raw'],
            ['server/procProxy.mjs', 'reason: validName ? \'invalidHeaderValue\' : \'invalidHeaderName\' })', 'reason: validName ? \'invalidHeaderValue\' : \'invalidHeaderName\', value: v })', '禁用鍵 value'],
            ['server/getOptDataChannel.mjs', '...logNames(tableName, methodName) })', '...logNames(tableName, methodName), data: x })', '禁用鍵 data'],
            ['server/procProxy.mjs', 'msg: logText(redirectDetail) })', 'msg: logText(redirectDetail), detail: redirectDetail })', '禁用鍵 detail'],
            ['server/staLogs/staLogsCore.mjs', 'key: \'staLogsFileSkipped\', name: logNameOf(f.name) }', 'key: \'staLogsFileSkipped\', name: logNameOf(f.name), foo: 1 }', '詞彙外之鍵 foo'],
            ['server/WWebApi.mjs', 'srLog.info({ event: \'api/getApisList\', userId })', 'srLog.info({ event: \'api/getApisList\', userId, name: u })', '鍵 name 只許出現在'],
            ['server/WWebApi.mjs', 'genDiagFunLog((o) => srLog.warn(o), { safeKeys: SAFE_KEYS })', 'genDiagFunLog((o) => { srLog.warn(o); srLog.warn(o) }, { safeKeys: SAFE_KEYS })', '鍵名無從得知之站點'],
        ]
        for (let [f, anchor, repl, want] of plantsKeys) {
            let code = read(f)
            let i = code.indexOf(anchor)
            assert.ok(i >= 0, `${f} 之錨點不存在: ${anchor}`)
            let planted = collect((x) => (x === f ? code.slice(0, i) + repl + code.slice(i + anchor.length) : read(x)))
            let got = bad(planted)
            assert.ok(got.some((m) => m.includes(want)), `${f}: 植入「${repl.slice(0, 60)}」應回報「${want}」, 實得 ${JSON.stringify(got)}`)
        }
    })

    it('SG-006 轉手寫入之接縫: ormFail 之呼叫處只有固定事件名與語系鍵, info 只經 logNames; syncApis 之注入 srLog 只經 genSafeLog 使用', function() {
        let { files } = scanDir(fdRoot, 'server')
        //ormFail 之呼叫處(定義處以 function 開頭, 不算): 逐行須為固定之寫法
        let reCall = /ormFail\(\{ srLog, event: (?:`\$\{event\}-[A-Za-z-]+`|'[A-Za-z/-]+'), key: [^{}]+?(?:, info: logNames\(tableName, methodName\))? \}\)/
        let calls = []
        for (let f of files.keys()) {
            stripComments(read(f)).split(/\r?\n/).forEach((line) => {
                if (line.includes('ormFail({') && !/^\s*function /.test(line)) {
                    calls.push({ f, ok: reCall.test(line), line: line.trim() })
                }
            })
        }
        assert.deepStrictEqual(calls.filter((c) => !c.ok), [], 'ormFail 之呼叫處須為固定寫法(事件名固定、info 只經 logNames)')
        let byFile = {}
        for (let c of calls) {
            byFile[c.f] = (byFile[c.f] || 0) + 1
        }
        assert.deepStrictEqual(byFile, { 'server/getOptDataChannel.mjs': 1, 'server/procApis.mjs': 6 }, 'ormFail 呼叫處之數目(新增須同步本表)')
        //正規式自驗: 違反寫法須被判為不合
        assert.ok(!reCall.test('ormFail({ srLog, event: \'x\', key: \'k\', info: { row } })'), '自驗: info 帶整列須不合')
        assert.ok(!reCall.test('ormFail({ srLog, event: name, key: \'k\' })'), '自驗: 事件名非固定須不合')
        //syncApis: 注入之 srLog 只經 genSafeLog 包裝(包裝內之 sl[method](o) 不在掃描範圍, 故不得另有取用)
        let code = stripComments(read('server/syncApis.mjs'))
        assert.strictEqual((code.match(/\bdeps\.srLog\b/g) || []).length, 1, 'deps.srLog 只取用一次')
        assert.ok(code.includes('let srLog = genSafeLog(deps.srLog)'), 'deps.srLog 經 genSafeLog')
        assert.strictEqual((code.match(/\bsl\b/g) || []).length, 4, 'genSafeLog 內之 sl 只用於守衛與轉呼叫')
    })

})
