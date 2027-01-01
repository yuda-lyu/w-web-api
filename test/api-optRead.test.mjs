//建構選項之讀取與首頁檔之產生(真後端; 規則帳本 R-OPT-01、R-PATH-01)
//
//述語:
//  OR-1 全部未給(含給 null) → 各鍵為預設值, 首頁檔之佔位換為預設值(不是空檔), 不提示
//  OR-2 各鍵給有效值(含 subfolder、urlRedirect、webLogo 之空字串) → getWebInfor 與首頁檔為所給之值; debug 開啟時無任何選項提示
//  OR-3 各鍵給無效值 → 用預設值(showLanguage 給了而非 'y' 一律 'n'), debug 開啟時每鍵各提示一次且不帶輸入值; 未開啟者不提示
//  OR-4 首頁檔寫不進去(目標為資料夾) → 記 srLog boot-genEntry, 服務照常, 既有之目標與樣板不變, 不留暫存檔
//  OR-5 首頁檔與應有內容相同者不重寫(修改時刻不變); 不同者換為應有內容, 以改名就位而不就地覆寫
//  OR-6 kpLangExt 某鍵之值為 null → 只略過該鍵, 伺服器照常啟動, 其餘照用
//  OR-7 相對路徑(logFd、靜態檔夾、表時間戳檔、資料庫)於呼叫當時定案: 建構返回後換目前目錄, 讀寫仍在呼叫當時之夾, 新夾之同名項目不被讀取或改動; logFd 給絕對路徑者不受影響
//  OR-8 logFd 指定其他資料夾 → 日誌與統計皆用該處, 不建立預設之 logs
//跑法(需測試鎖): npx mocha test/api-optRead.test.mjs --timeout 180000
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import { startApiServer, waitLogs } from './tools/apiHarness.mjs'


const PORT = 8574 //多檔循序共用(登記於 test/tools/e2ePorts.mjs 之 OTHER_TEST_PORTS)
const NAME = 'api-optRead'
const TMP = `<a href="/mapi/x">1</a><script>window.p={urlRedirect: '{urlRedirect}',language: '{language}',}</script>`
const DEF = { webLogo: '', showLanguage: 'y', language: 'eng', lockExternalRows: 'y' }
const pageOf = (sfd, urlRedirect, language) => `<a href="${sfd}/x">1</a><script>window.p={urlRedirect: '${urlRedirect}',language: '${language}',}</script>`


describe('api-optRead (建構選項之讀取與首頁檔, R-OPT-01、R-PATH-01)', function() {
    this.timeout(90000)

    let be = null

    afterEach(async function() {
        if (be !== null) {
            await be.stop()
            be = null
        }
    })

    let start = async (opt, files = {}, extra = {}) => {
        be = await startApiServer({ name: NAME, port: PORT, opt, files: { 'dist/index.tmp': TMP, ...files }, pipeOut: true, ...extra })
        return be
    }
    let page = () => fs.readFileSync(path.join(be.cwd, 'dist', 'index.html'), 'utf8')
    let infor = async () => {
        let r = await be.fun('sys', 'getWebInfor')
        assert.equal(r.ok, true)
        return r.msg
    }
    let pick = (wi) => Object.fromEntries(Object.keys(DEF).map((k) => [k, wi[k]]))
    let warns = () => be.getOut().split(/\r?\n/).filter((l) => l.includes('[w-web-api]'))

    it('OR-1 全部未給: 各鍵為預設值, 首頁檔之佔位換為預設值, debug 開啟時亦無提示', async function() {
        await start({ debug: true })
        assert.deepEqual(pick(await infor()), DEF)
        assert.equal(page(), pageOf('', '', 'eng'))
        assert.deepEqual(warns(), [])
    })

    for (let key of ['subfolder', 'urlRedirect', 'language']) {
        it(`OR-1b ${key} 給 null 視為未給: 首頁檔與未給時相同(不是空檔), 不提示`, async function() {
            await start({ [key]: null, debug: true })
            assert.equal(page(), pageOf('', '', 'eng'))
            assert.deepEqual(pick(await infor()), DEF)
            assert.deepEqual(warns(), [])
        })
    }

    it('OR-1c webLogo、showLanguage、lockExternalRows、logFd、kpLangExt 等給 null 視為未給', async function() {
        await start({ webLogo: null, showLanguage: null, lockExternalRows: null, logFd: null, kpLangExt: null, webName: null, webDescription: null, logInterval: null, logNumKeep: null, debug: true })
        assert.deepEqual(pick(await infor()), DEF)
        assert.deepEqual(warns(), [])
        await waitLogs(be.cwd, (ls) => ls.length > 0) //日誌為非同步寫入; 逾時仍無者由下一行判為失敗
        assert.equal(fs.readdirSync(path.join(be.cwd, 'logs')).length, 1)
    })

    it('OR-2 各鍵給有效值: 回覆與首頁檔為所給之值, debug 開啟時無提示', async function() {
        let give = { webLogo: 'data:image/png;base64,AA==', showLanguage: 'n', language: 'cht', lockExternalRows: 'n' }
        await start({ ...give, debug: true, subfolder: 'sub/', urlRedirect: 'https://sso.example.com/', webName: { eng: 'N-e', cht: 'N-c' }, webDescription: { eng: 'D-e', cht: 'D-c' }, kpLangExt: { ok: { eng: 'ext-e', cht: 'ext-c' } }, logInterval: 'day', logNumKeep: 3 })
        let wi = await infor()
        assert.deepEqual(pick(wi), give)
        assert.deepEqual([wi.kpLang.eng.webName, wi.kpLang.cht.webDescription, wi.kpLang.cht.ok], ['N-e', 'D-c', 'ext-c'])
        assert.equal(page(), pageOf('/sub', 'https://sso.example.com/', 'cht'))
        assert.deepEqual(warns(), [])
    })

    it('OR-2b 空字串為有效值: 結果與未給相同, debug 開啟時無提示', async function() {
        await start({ subfolder: '', urlRedirect: '', webLogo: '', debug: true })
        assert.deepEqual(pick(await infor()), DEF)
        assert.equal(page(), pageOf('', '', 'eng'))
        assert.deepEqual(warns(), [])
    })

    it('OR-3 各鍵給無效值: 用預設值, 每鍵各提示一次且不帶輸入值', async function() {
        let bad = { webLogo: 5, showLanguage: 'leak-flag', language: 'leak-lang', lockExternalRows: 'leak-lock', subfolder: ['leak-sfd'], urlRedirect: { leak: 1 }, webName: 'leak-name', webDescription: 'leak-desc', kpLangExt: { ok: 'leak-ext' }, logInterval: 'leak-interval', checkTimeoutMs: 'leak-ms' }
        await start({ ...bad, debug: true })
        assert.deepEqual(pick(await infor()), { ...DEF, showLanguage: 'n' })
        assert.equal(page(), pageOf('', '', 'eng'))
        let rules = {
            webLogo: 'a string, using default \'\'',
            showLanguage: 'one of \'y\', \'n\', using default \'n\'',
            language: 'one of \'eng\', \'cht\', using default \'eng\'',
            lockExternalRows: 'one of \'y\', \'n\', true, false, using default \'y\'',
            subfolder: 'a string, using default \'\'',
            urlRedirect: 'a string, using default \'\'',
            webName: 'a non-empty object, using the default',
            webDescription: 'a non-empty object, using the default',
            kpLangExt: 'an object whose values are non-empty objects, using default {} for those keys',
            logInterval: '\'hr\' or \'day\', using default \'hr\'',
            checkTimeoutMs: 'an integer from 1 to 2147483647, using default 10000',
        }
        let ws = warns().map((l) => l.slice(l.indexOf('[w-web-api]')))
        assert.deepEqual(ws.sort(), Object.keys(bad).map((k) => `[w-web-api] invalid opt.${k}: must be ${rules[k]}`).sort())
        assert.ok(!be.getOut().includes('leak-'), '提示不得帶輸入值')
    })

    it('OR-3b 同上而 debug 未開啟: 用預設值且無提示', async function() {
        await start({ language: 'ENG', subfolder: 5, urlRedirect: ['x'], webLogo: {}, showLanguage: 'Y', lockExternalRows: 'N' })
        assert.deepEqual(pick(await infor()), { ...DEF, showLanguage: 'n' })
        assert.equal(page(), pageOf('', '', 'eng'))
        assert.deepEqual(warns(), [])
    })

    it('OR-4 首頁檔寫不進去(目標為資料夾): 記 srLog boot-genEntry, 服務照常, 既有之目標與樣板不變, 不留暫存檔', async function() {
        await start({}, { 'dist/index.html/keep.txt': 'k' })
        let lines = await waitLogs(be.cwd, (ls) => ls.some((l) => l.includes('"boot-genEntry"')))
        let o = JSON.parse(lines.find((l) => l.includes('"boot-genEntry"')))
        assert.deepEqual([o.level, o.key], [50, 'entryHtmlFailed'])
        assert.match(o.err, /^\(Error E[A-Z]+\)$/) //系統錯誤碼供查因
        assert.deepEqual(pick(await infor()), DEF)
        assert.deepEqual(fs.readdirSync(path.join(be.cwd, 'dist')).sort(), ['index.html', 'index.tmp'])
        assert.equal(fs.readFileSync(path.join(be.cwd, 'dist', 'index.html', 'keep.txt'), 'utf8'), 'k')
        assert.equal(fs.readFileSync(path.join(be.cwd, 'dist', 'index.tmp'), 'utf8'), TMP)
    })

    for (let [label, content, isSame] of [['相同', pageOf('/sub', '', 'cht'), true], ['不同', pageOf('/old', '', 'cht') + '-longer-than-new', false]]) {
        it(`OR-5 首頁檔已存在而內容${label}: ${isSame ? '不重寫' : '換為應有內容'}, 不留暫存檔`, async function() {
            let t0 = new Date('2020-01-02T03:04:05Z')
            await start({ subfolder: '/sub', language: 'cht' }, { 'dist/index.html': content }, { mtimes: { 'dist/index.html': t0 } })
            assert.equal(page(), pageOf('/sub', '', 'cht'))
            assert.equal(fs.statSync(path.join(be.cwd, 'dist', 'index.html')).mtimeMs === t0.getTime(), isSame)
            assert.deepEqual(fs.readdirSync(path.join(be.cwd, 'dist')).sort(), ['index.html', 'index.tmp'])
        })
    }

    it('OR-5b 首頁檔換新以改名就位, 不就地覆寫: 先前已開啟舊檔者讀到完整之舊內容', async function() {
        let old = pageOf('/old', '', 'eng')
        await start({ subfolder: '/sub' }, { 'dist/index.html': old }, { links: { 'held.html': 'dist/index.html' } }) //held.html 與舊首頁檔為同一份內容
        assert.equal(page(), pageOf('/sub', '', 'eng'))
        assert.equal(fs.readFileSync(path.join(be.cwd, 'held.html'), 'utf8'), old)
    })

    it('OR-6 kpLangExt 某鍵之值為 null: 只略過該鍵, 伺服器照常啟動, 其餘照用', async function() {
        await start({ kpLangExt: { ok: null, close: { eng: 'E1', cht: 'C1' } } })
        let { kpLang } = await infor()
        assert.deepEqual([kpLang.eng.close, kpLang.cht.close], ['E1', 'C1'])
        assert.equal(kpLang.eng.ok, 'OK')
        assert.equal(typeof kpLang.cht.ok, 'string')
    })

    //snap: 夾內全部檔案之相對路徑與內容雜湊
    let snap = (fd) => {
        let rs = []
        for (let e of fs.readdirSync(fd, { withFileTypes: true, recursive: true })) {
            let fp = path.join(e.parentPath, e.name)
            rs.push(`${path.relative(fd, fp)}|${e.isFile() ? crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex') : 'folder'}`)
        }
        return rs.sort()
    }
    for (let [label, logFd] of [['相對路徑', './logs'], ['未給', null], ['絕對路徑', 'abs']]) {
        it(`OR-7 建構返回後立即換到有同名項目之夾(logFd ${label}): 日誌、統計、首頁、靜態檔、表時間戳檔、資料庫仍為呼叫當時之夾, 新夾不變`, async function() {
            let fdA = path.join(path.dirname(fileURLToPath(import.meta.url)), '_tmp', NAME) //同 startApiServer 之工作目錄
            let fdB = path.join(fdA, 'other')
            let time = Date.now()
            let tag = '{"apis":"tag-of-other"}'
            await start({ logFd: logFd === 'abs' ? path.join(fdA, 'logs') : logFd }, {
                'dist/who.txt': 'A',
                'other/dist/who.txt': 'B',
                'other/dist/index.tmp': TMP,
                'other/dist/index.html': 'B-index',
                'other/logs/2020-01-01T00.log': `{"time":${time},"event":"evt-of-other"}\n`,
                'other/tableTags-web-api.json': tag,
            }, { env: { API_SERVER_CHDIR: fdB } })
            let before = snap(fdB)

            //靜態檔、首頁
            let res = await fetch(`${be.base}/who.txt`)
            assert.deepEqual([res.status, await res.text()], [200, 'A'])
            assert.equal(page(), pageOf('', '', 'eng'))

            //寫入一列: 表時間戳檔與資料庫落在呼叫當時之夾
            let r = await be.fun('sys', 'saveApi', [{ name: 'n1', url: 'http://t/n1', method: 'get', levels: 'T', group: 'ui' }])
            assert.equal(r.ok, true, JSON.stringify(r.msg))
            assert.equal(fs.existsSync(path.join(fdA, 'db')), true)
            let fpTag = path.join(fdA, 'tableTags-web-api.json')
            for (let i = 0; i < 50 && !fs.existsSync(fpTag); i++) {
                await new Promise((resolve) => setTimeout(resolve, 100))
            }
            assert.equal(fs.existsSync(fpTag), true, '表時間戳檔應在呼叫當時之夾')

            //統計: 讀呼叫當時之夾之日誌
            await waitLogs(fdA, (ls) => ls.some((l) => l.includes('"kpfun-saveApi"')))
            let st = await be.fun('sys', 'getStaEvent', [1, 'day'])
            assert.equal(st.ok, true, JSON.stringify(st.msg))
            let evs = new Set(st.msg.flatMap((v) => Object.keys(v.data)))
            assert.deepEqual([evs.has('kpfun-saveApi'), evs.has('evt-of-other')], [true, false])

            //新夾之全部檔案不變, 亦無新增
            assert.deepEqual(snap(fdB), before)
        })
    }

    it('OR-8 logFd 指定其他資料夾: 日誌寫入該處、統計讀取同一處, 不建立預設之 logs', async function() {
        await start({ logFd: './given/logs' })
        let r = await be.fun('sys', 'saveApi', [{ name: 'n1', url: 'http://t/n1', method: 'get', levels: 'T', group: 'ui' }])
        assert.equal(r.ok, true, JSON.stringify(r.msg))
        let lines = await waitLogs(path.join(be.cwd, 'given'), (ls) => ls.some((l) => l.includes('"kpfun-saveApi"')))
        assert.equal(lines.some((l) => l.includes('"kpfun-saveApi"')), true)
        let st = await be.fun('sys', 'getStaEvent', [1, 'day'])
        assert.equal(st.ok, true, JSON.stringify(st.msg))
        assert.equal(st.msg.some((v) => Object.hasOwn(v.data, 'kpfun-saveApi')), true)
        assert.equal(fs.existsSync(path.join(be.cwd, 'logs')), false)
    })

})
