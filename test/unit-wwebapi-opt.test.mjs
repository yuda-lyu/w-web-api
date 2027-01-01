//unit-wwebapi-opt：WWebApi 建構期之設定檢核（sgud/rule/rulebook_backend.md R-ORM-1、R-ORM-2；ADR-038）。純 unit：所有案例皆於伺服器建立之前拋錯，不開埠。
//R-ORM-1：w-serv-orm 1.1.9 起移除之 useCheckUser／getUserById／useExcludeWhenNotAdmin——未給、null、false 照常；其他值於「任何副作用之前」拋 Error，
//  訊息之單一擁有者為 w-serv-orm（以 checkOptRemoved 本身產生期望訊息，不在測試內另寫一份）。
//R-ORM-2：serverPort 未給取 11005；有給須為 1–65535 之整數（含數字字串），否則拋 'invalid opt.serverPort'。
//觀察「已通過檢查」之法：一律另給 logNumKeep:-1，使其後之 srLog 初始化以 'invalid opt.logNumKeep: …' 拋錯（server/srLog.mjs，先於 WSyslog 建立，無副作用）——
//  拋的是 srLog 之錯即代表前面之檢查已放行；拋的是被測規則之錯即代表在 srLog（第一個副作用）之前就被擋下。
//R-OPT-01（ADR-065）：isAllowTarget、proxyMaxBytes 給了而無效即拋錯；checkTimeoutMs 無效取預設（opt.debug 為 true 時另警告）；logInterval、logNumKeep 之讀取亦同一讀取器。
//副作用斷言：給定之資料庫路徑（test/_tmp/unit-wwebapi-opt/db）不得被建立。
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import WOrm from 'w-orm-lmdb/src/WOrmLmdb.mjs'
import checkOptRemoved from 'w-serv-orm/src/checkOptRemoved.mjs'
import WWebApi from '../server/WWebApi.mjs'
import { DEF_PROXY_MAX_BYTES } from '../server/procProxy.mjs'
import { DEF_CHECK_TIMEOUT_MS } from '../server/wrapInjected.mjs'


let FD = path.resolve('./test/_tmp/unit-wwebapi-opt')
let URL_DB = path.join(FD, 'db')
let MSG_SRLOG = 'invalid opt.logNumKeep: must be an integer from 1 to 1000000000'
let fnUser = async () => ({})
let fnVerify = () => false


//建構並回傳拋出之訊息（未拋錯即測試失敗：本檔所有案例皆應於建立伺服器前拋錯）
function ctorMsg(opt) {
    try {
        WWebApi(WOrm, URL_DB, 'wapis', fnUser, fnVerify, fnVerify, { logFd: path.join(FD, 'logs'), ...opt, logNumKeep: -1 })
    }
    catch (err) {
        return err instanceof Error ? err.message : String(err)
    }
    throw new Error('WWebApi 應於建構時拋錯但未拋')
}

//checkOptRemoved 對該 opt 之訊息（期望值之唯一來源）
function removedMsg(opt) {
    try {
        checkOptRemoved(opt)
    }
    catch (err) {
        return err.message
    }
    return null
}


describe('unit-wwebapi-opt（WWebApi 建構期之設定檢核：R-ORM-1 三鍵 fail-fast、R-ORM-2 serverPort、R-PROXYTARGET-01 代發位址政策設定）', function() {

    before(function() {
        fs.rmSync(FD, { recursive: true, force: true })
    })

    after(function() {
        fs.rmSync(FD, { recursive: true, force: true })
        let fdTmp = path.resolve('./test/_tmp')
        if (fs.existsSync(fdTmp) && fs.readdirSync(fdTmp).length === 0) {
            fs.rmSync(fdTmp, { recursive: true, force: true })
        }
    })

    for (let k of ['useCheckUser', 'getUserById', 'useExcludeWhenNotAdmin']) {

        it(`R-ORM-1 ${k} 給予非 null/false 之值（true、'y'、0、''、函數、{}）→ 建構即拋 w-serv-orm 之訊息，且先於 srLog 初始化、未建立資料庫`, function() {
            for (let v of [true, 'y', 0, '', () => null, {}]) {
                let expected = removedMsg({ [k]: v })
                assert.ok(typeof expected === 'string' && expected.includes(`opt.${k} has been removed`), `checkOptRemoved 對 ${k}=${String(v)} 應拋錯`)
                assert.strictEqual(ctorMsg({ [k]: v }), expected, `${k}=${typeof v === 'function' ? 'function' : JSON.stringify(v)} 應拋 checkOptRemoved 之訊息（先於 srLog）`)
            }
            assert.ok(!fs.existsSync(URL_DB), '拋錯前不得建立資料庫')
        })

        it(`R-ORM-1 ${k} 未給／null／false → 通過檢查（其後才由 srLog 拋錯）`, function() {
            for (let v of [undefined, null, false]) {
                assert.strictEqual(ctorMsg({ [k]: v }), MSG_SRLOG, `${k}=${String(v)} 應通過檢查`)
            }
            assert.ok(!fs.existsSync(URL_DB), '拋錯前不得建立資料庫')
        })

    }

    it('R-ORM-2 serverPort 無效（0、-1、70000、1.5、\'abc\'、true、65536）→ 建構即拋 invalid opt.serverPort（先於 srLog、不退回預設）', function() {
        for (let v of [0, -1, 70000, 1.5, 'abc', true, 65536]) {
            assert.strictEqual(ctorMsg({ serverPort: v }), 'invalid opt.serverPort', `serverPort=${JSON.stringify(v)} 應拋 invalid opt.serverPort`)
        }
        assert.ok(!fs.existsSync(URL_DB), '拋錯前不得建立資料庫')
    })

    it('R-ORM-2 serverPort 未給／null／1／65535／\'11005\' → 通過檢查（其後才由 srLog 拋錯）', function() {
        for (let v of [undefined, null, 1, 65535, '11005']) {
            assert.strictEqual(ctorMsg({ serverPort: v }), MSG_SRLOG, `serverPort=${JSON.stringify(v)} 應通過檢查`)
        }
    })

    //R-PROXYTARGET-01（P1，ADR-049）：代發請求之內建目標位址政策設定（opt.proxyAllowInternal、opt.proxyAllowList）。
    //設定寫錯不得靜默生效（不退回預設）：建構即拋、先於 srLog（第一個副作用）、未建立資料庫
    it('R-PROXYTARGET-01 proxyAllowInternal 無效（\'Y\'、\'yes\'、1、0、\'\'、[]、{}、\'true\'）→ 建構即拋 invalid opt.proxyAllowInternal（先於 srLog、不當成預設或允許）', function() {
        for (let v of ['Y', 'yes', 1, 0, '', [], {}, 'true', 'N']) {
            assert.strictEqual(ctorMsg({ proxyAllowInternal: v }), 'invalid opt.proxyAllowInternal', `proxyAllowInternal=${JSON.stringify(v)} 應拋 invalid opt.proxyAllowInternal`)
        }
        assert.ok(!fs.existsSync(URL_DB), '拋錯前不得建立資料庫')
    })

    it('R-PROXYTARGET-01 proxyAllowInternal 未給／null／\'y\'／\'n\'／true／false → 通過檢查（其後才由 srLog 拋錯）', function() {
        for (let v of [undefined, null, 'y', 'n', true, false]) {
            assert.strictEqual(ctorMsg({ proxyAllowInternal: v }), MSG_SRLOG, `proxyAllowInternal=${JSON.stringify(v)} 應通過檢查`)
        }
    })

    it('R-PROXYTARGET-01 proxyAllowList 無效（非陣列、非字串項、格式錯誤、CIDR 越界、含 port／scheme／萬用字元）→ 建構即拋 invalid opt.proxyAllowList（先於 srLog、未建立資料庫）', function() {
        for (let v of ['127.0.0.1', 123, {}, true, [1], [null], [''], ['10.0.0.0/33'], ['::1/129'], ['127.0.0.1:8080'], ['http://localhost'], ['*.corp.local'], ['bad host'], ['127.0.0.1', 'bad host']]) {
            assert.strictEqual(ctorMsg({ proxyAllowList: v }), 'invalid opt.proxyAllowList', `proxyAllowList=${JSON.stringify(v)} 應拋 invalid opt.proxyAllowList`)
        }
        assert.ok(!fs.existsSync(URL_DB), '拋錯前不得建立資料庫')
    })

    it('R-PROXYTARGET-01 proxyAllowList 未給／null／[]／合法項（IP、CIDR、IPv6、主機名）→ 通過檢查（其後才由 srLog 拋錯）', function() {
        for (let v of [undefined, null, [], ['127.0.0.1'], ['10.0.0.0/8', 'fd00::/8', '::1', 'api.internal', 'LOCALHOST']]) {
            assert.strictEqual(ctorMsg({ proxyAllowList: v }), MSG_SRLOG, `proxyAllowList=${JSON.stringify(v)} 應通過檢查`)
        }
    })

    //R-OPT-01（ADR-065）：目標檢核函數寫錯而不生效者, 等於靜默放行全部目標, 故給了而非函數即拋錯
    it('R-OPT-01 isAllowTarget 無效（true、\'y\'、{}、[]、0、\'\'）→ 建構即拋 invalid opt.isAllowTarget（先於 srLog、未建立資料庫）；未給、undefined、null、函數 → 通過檢查', function() {
        for (let v of [true, 'y', {}, [], 0, '']) {
            assert.strictEqual(ctorMsg({ isAllowTarget: v }), 'invalid opt.isAllowTarget: must be a function', `isAllowTarget=${JSON.stringify(v)}`)
        }
        for (let v of [undefined, null, () => true, async () => true]) {
            assert.strictEqual(ctorMsg({ isAllowTarget: v }), MSG_SRLOG, String(v))
        }
        assert.ok(!fs.existsSync(URL_DB), '拋錯前不得建立資料庫')
    })

    it('R-OPT-01 proxyMaxBytes 無效（0、負數、小數、\'50MB\'、超過 4294967295、true）→ 建構即拋 invalid opt.proxyMaxBytes；未給、1、4294967295、數字字串 → 通過檢查；預設為 50 MiB', function() {
        for (let v of [0, -1, 1.5, '50MB', 4294967296, true, {}]) {
            assert.strictEqual(ctorMsg({ proxyMaxBytes: v }), 'invalid opt.proxyMaxBytes: must be an integer from 1 to 4294967295', `proxyMaxBytes=${JSON.stringify(v)}`)
        }
        for (let v of [undefined, null, 1, 4294967295, '1048576']) {
            assert.strictEqual(ctorMsg({ proxyMaxBytes: v }), MSG_SRLOG, `proxyMaxBytes=${JSON.stringify(v)}`)
        }
        assert.strictEqual(DEF_PROXY_MAX_BYTES, 50 * 1024 * 1024)
    })

    //R-PATH-01: 日誌寫入與統計掃描之資料夾; 寫錯而退回預設者, 日誌寫到他處而不自知, 故給了而無效即拋錯
    it('R-PATH-01 logFd 無效（空字串、數字、布林、{}、[]、含 NUL、讀取即拋錯）→ 建構即拋 invalid opt.logFd（先於 srLog、未建立日誌資料夾與資料庫）；未給、null、有效字串 → 通過檢查', function() {
        let cwd = process.cwd()
        let fdCwd = path.join(FD, 'cwd-logFd')
        fs.mkdirSync(fdCwd, { recursive: true })
        process.chdir(fdCwd) //退回預設 './logs' 者會建於此夾, 不動專案之 logs
        try {
            for (let v of ['', 0, 5, true, false, {}, ['./logs'], () => './logs']) {
                assert.strictEqual(ctorMsg({ logFd: v }), 'invalid opt.logFd: must be a non-empty string', `logFd=${String(v)}`)
            }
            assert.strictEqual(ctorMsg({ logFd: 'a\u0000b' }), 'invalid opt.logFd: must not contain a NUL character')
            let opt = {}
            Object.defineProperty(opt, 'logFd', {
                enumerable: true,
                get() {
                    throw new Error('SYNTH-GETTER-SECRET')
                },
            })
            let msg = ''
            try {
                WWebApi(WOrm, URL_DB, 'wapis', fnUser, fnVerify, fnVerify, opt)
            }
            catch (err) {
                msg = err.message
            }
            assert.ok(msg.startsWith('invalid opt.logFd: ') && !msg.includes('SYNTH'), msg)
            for (let v of [undefined, null, './logs', ' ', path.join(FD, 'logs')]) {
                assert.strictEqual(ctorMsg({ logFd: v }), MSG_SRLOG, `logFd=${String(v)}`)
            }
            assert.deepStrictEqual(fs.readdirSync(fdCwd), [], '拋錯前不得建立任何檔案或資料夾')
        }
        finally {
            process.chdir(cwd)
        }
        assert.ok(!fs.existsSync(URL_DB), '拋錯前不得建立資料庫')
    })

    //各鍵只讀一次, 讀取即拋錯者: 嚴格鍵以該鍵之固定訊息拒絕(不帶取值器之錯誤原文), 其餘取預設
    it('R-OPT-01 讀取即拋錯之鍵：serverPort、proxyAllowInternal、proxyAllowList、logNumKeep 以固定訊息拒絕；其餘取預設而通過；訊息不含取值器之錯誤原文', function() {
        let run = (key, optMore = {}) => {
            let nRead = 0
            let opt = { logFd: path.join(FD, 'logs'), ...optMore }
            Object.defineProperty(opt, key, {
                enumerable: true,
                get() {
                    nRead++
                    throw new Error('SYNTH-GETTER-SECRET')
                },
            })
            let msg = ''
            try {
                WWebApi(WOrm, URL_DB, 'wapis', fnUser, fnVerify, fnVerify, opt)
            }
            catch (err) {
                msg = err.message
            }
            assert.ok(!msg.includes('SYNTH'), `${key}: ${msg}`)
            assert.strictEqual(nRead, 1, `${key} 讀取次數`)
            return msg
        }
        for (let key of ['serverPort', 'proxyAllowInternal', 'proxyAllowList']) { //另給無效之 logNumKeep: 該鍵未被擋下時亦於起服務之前拋錯, 不開埠、不寫檔
            assert.strictEqual(run(key, { logNumKeep: -1 }), `invalid opt.${key}`)
        }
        assert.ok(run('logNumKeep').startsWith('invalid opt.logNumKeep: '), run('logNumKeep'))
        for (let key of ['webLogo', 'subfolder', 'urlRedirect', 'showLanguage', 'language', 'lockExternalRows', 'logInterval', 'webName', 'webDescription', 'kpLangExt']) {
            assert.strictEqual(run(key, { logNumKeep: -1 }), MSG_SRLOG, key)
        }
        assert.ok(!fs.existsSync(URL_DB), '拋錯前不得建立資料庫')
    })

    //檢查與採用須為同一次讀到之值: 讀第二次者, 檢查過之值與實際採用之值可以不同
    it('R-OPT-01 各鍵只讀一次：首次給有效值、第二次讀取即拋錯之取值器照常通過', function() {
        let goods = {
            serverPort: 8574,
            proxyAllowInternal: true,
            proxyAllowList: ['10.0.0.5'],
            isAllowTarget: () => true,
            proxyMaxBytes: 1024,
            checkTimeoutMs: 1500,
            logFd: path.join(FD, 'logs'),
            logInterval: 'hr',
            webLogo: 'x',
            subfolder: '/sub',
            urlRedirect: 'https://sso.example.com/',
            showLanguage: 'n',
            language: 'cht',
            lockExternalRows: 'n',
            webName: { eng: 'e', cht: 'c' },
            webDescription: { eng: 'e', cht: 'c' },
            kpLangExt: { ok: { eng: 'e', cht: 'c' } },
        }
        for (let [key, v] of Object.entries(goods)) {
            let nRead = 0
            let opt = Object.defineProperty({ logFd: path.join(FD, 'logs') }, key, {
                enumerable: true,
                configurable: true,
                get() {
                    nRead++
                    if (nRead > 1) {
                        throw new Error(`${key} 讀取第 ${nRead} 次`)
                    }
                    return v
                },
            })
            Object.defineProperty(opt, 'logNumKeep', { value: -1, enumerable: true })
            let msg = ''
            try {
                WWebApi(WOrm, URL_DB, 'wapis', fnUser, fnVerify, fnVerify, opt)
            }
            catch (err) {
                msg = err.message
            }
            assert.deepStrictEqual([msg, nRead], [MSG_SRLOG, 1], key)
        }
        assert.ok(!fs.existsSync(URL_DB), '拋錯前不得建立資料庫')
    })

    it('R-OPT-01 checkTimeoutMs、logInterval 無效 → 不拋錯而取預設；opt.debug 為 true 時每鍵警告一次（只含鍵名與規則，不含給入之值），未給 debug 或值有效者不警告；checkTimeoutMs 預設為 10000', function() {
        let warnsOf = (opt) => {
            let warns = []
            let orig = console.warn
            console.warn = (...args) => {
                warns.push(args.map(String).join(' '))
            }
            try {
                assert.strictEqual(ctorMsg(opt), MSG_SRLOG, JSON.stringify(opt))
            }
            finally {
                console.warn = orig
            }
            return warns
        }
        for (let [key, bads, goods, rule] of [
            ['checkTimeoutMs', [0, -1, 1.5, 'ZZ-VAL', 2 ** 31], [undefined, 1, 1500, '1500', 2 ** 31 - 1], 'an integer from 1 to 2147483647'],
            ['logInterval', ['ZZ-VAL', 5, {}], [undefined, 'hr', 'day'], '\'hr\' or \'day\''],
        ]) {
            for (let v of goods) {
                assert.deepStrictEqual(warnsOf({ [key]: v, debug: true }), [], `${key}=${String(v)}`)
            }
            for (let v of bads) {
                assert.deepStrictEqual(warnsOf({ [key]: v }), [], `${key}=${String(v)}`)
            }
            let warns = bads.flatMap((v) => warnsOf({ [key]: v, debug: true })) //同一鍵每個行程只警告一次
            assert.strictEqual(warns.length, 1, `${key} 應警告一次, 實得 ${JSON.stringify(warns)}`)
            assert.ok(warns[0].includes(`opt.${key}`) && warns[0].includes(rule), warns[0])
            assert.ok(!warns[0].includes('ZZ-VAL'), '警告不含給入之值')
        }
        assert.strictEqual(DEF_CHECK_TIMEOUT_MS, 10000)
    })

    //同一鍵每個行程只警告一次, 其他測試檔亦會用到這三鍵, 故以新行程驗
    it('R-OPT-01 webName、webDescription、kpLangExt 無效 → 取預設；opt.debug 為 true 時各警告一次（經 opt.funLog），未給 debug 不警告', async function() {
        let code = `
            let WWebApi = (await import('./server/WWebApi.mjs')).default
            let WOrm = (await import('w-orm-lmdb/src/WOrmLmdb.mjs')).default
            let run = (debug) => {
                let msgs = []
                let msg = ''
                try {
                    WWebApi(WOrm, ${JSON.stringify(URL_DB)}, 'wapis', async () => ({}), () => false, () => false, { webName: 5, webDescription: 'x', kpLangExt: [], debug, funLog: (s) => msgs.push(String(s)), logNumKeep: -1 })
                }
                catch (err) {
                    msg = err.message
                }
                return { msg, msgs }
            }
            console.log(JSON.stringify([run(undefined), run(true)]))
        `
        let r = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', code], { cwd: process.cwd(), windowsHide: true, timeout: 60000 })
        let [off, on] = JSON.parse(r.stdout.trim().split('\n').pop())
        assert.deepStrictEqual(off, { msg: MSG_SRLOG, msgs: [] })
        assert.strictEqual(on.msg, MSG_SRLOG)
        assert.deepStrictEqual(on.msgs.toSorted(), ['kpLangExt', 'webDescription', 'webName'].map((k) => `[w-web-api] invalid opt.${k}: must be a non-empty object, using the default`))
    })

    //同一鍵每個行程只警告一次, 故上一案只看得到第一個無效值; 本案各以新行程驗一個值, 並釘住警告全文(含套件名、規則與實際採用之預設值)
    it('R-OPT-01 checkTimeoutMs 之各無效值（0、-1、1.5、2147483648、非數字）與 logInterval 之無效值：各於新行程皆警告並取預設', async function() {
        let run = async (opt) => {
            let code = `
                let warns = []
                console.warn = (...args) => warns.push(args.join(' '))
                let WWebApi = (await import('./server/WWebApi.mjs')).default
                let WOrm = (await import('w-orm-lmdb/src/WOrmLmdb.mjs')).default
                let msg = ''
                try {
                    WWebApi(WOrm, ${JSON.stringify(URL_DB)}, 'wapis', async () => ({}), () => false, () => false, { ${opt}, debug: true, logNumKeep: -1 })
                }
                catch (err) {
                    msg = err.message
                }
                console.log(JSON.stringify({ msg, warns }))
            `
            let r = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', code], { cwd: process.cwd(), windowsHide: true, timeout: 60000 })
            return JSON.parse(r.stdout.trim().split('\n').pop())
        }
        let warnTimeout = '[w-web-api] invalid opt.checkTimeoutMs: must be an integer from 1 to 2147483647, using default 10000'
        let cases = [
            ...['0', '-1', '1.5', '2147483648', '\'x\''].map((v) => [`checkTimeoutMs: ${v}`, [warnTimeout]]),
            ['checkTimeoutMs: 1', []],
            ['checkTimeoutMs: 2147483647', []],
            ['logInterval: \'x\'', ['[w-web-api] invalid opt.logInterval: must be \'hr\' or \'day\', using default \'hr\'']],
        ]
        for (let i = 0; i < cases.length; i += 4) { //至多 4 個行程同時
            await Promise.all(cases.slice(i, i + 4).map(async ([opt, warns]) => {
                assert.deepStrictEqual(await run(opt), { msg: MSG_SRLOG, warns }, opt)
            }))
        }
    })

})
