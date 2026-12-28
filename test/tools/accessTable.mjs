//accessTable.mjs — 授權對照表: 本套件對外開放之每一條 hapi 路由與每一個可由前端呼叫之函數, 各由誰能使用、由哪個驗證函數把關(規則帳本 R-ACCESS-01; 跨套件規格〈服務端之檢測原則〉D6).
//新增路由或函數者先在此表加一列, 否則 unit-accessTable 轉紅; 行為(各呼叫者實際得到之結果)由 api-accessMatrix 逐格驗.
//本檔另提供自 server/WWebApi.mjs 與 server/getOptDataChannel.mjs 以 AST 讀出「實際開放者」之函數 readAccess, 與比對函數 diffAccess(作法同 w-web-perm 之同名檔).
import { parse } from './srLogArgsScan.mjs'


//level: 可使用者之等級
//  admin  系統管理者(部署方 getUserByToken 所回 isAdmin 為 'y' 者)
//  user   任何有效使用者, 部署方 verifyClientUser 放行者
//  app    應用系統路由: 系統管理者等級, 部署方 verifyAppUser 放行者
//guards: 該路由之處理函數(含其呼叫之 verifySyncCaller)依序所用之驗證函數, 恰為所列者
//gate: 交給 w-serv-hapi 之存取宣告; 三條皆為 'public'(框架不代驗, 由處理函數自行驗證)
const ROUTES = [
    { method: 'GET', path: '/api/getUserByToken', gate: 'public', level: 'admin', guards: ['getAndVerifyClientUser', 'assertAdmin'] },
    { method: 'GET', path: '/api/getApisList', gate: 'public', level: 'user', guards: ['getAndVerifyClientUser'] },
    { method: 'POST', path: '/syncAndReplaceTabs', gate: 'public', level: 'app', guards: ['getAndVerifyAppUser'] }, //收取請求本體之前另由 checkSyncCaller 驗一次
]


//FRAMEWORK_ROUTES: 框架註冊之路由. /api/* 六條之連線閘為 verifyConn(admin 等級); 靜態檔公開
const FRAMEWORK_ROUTES = [
    { method: 'POST', path: '/api/main', level: 'admin' },
    { method: 'POST', path: '/api/ulctr', level: 'admin' },
    { method: 'POST', path: '/api/slc', level: 'admin' },
    { method: 'POST', path: '/api/dwgfn', level: 'admin' },
    { method: 'GET', path: '/api/dwgf', level: 'admin' },
    { method: 'POST', path: '/api/dw', level: 'admin' },
    { method: 'GET', path: '/{file*}', level: 'public' },
]


//FUNCS: 可由前端經資料通道(/api/main)呼叫之函數. 每次呼叫先經連線閘與執行身分兩道驗證(皆 admin 等級, 見 authToken); wrap 為外層之失敗處置, 皆須為 wrapErrLog
const FUNCS = ['getWebInfor', 'proxyRequest', 'getApisList', 'saveApi', 'deleteApi', 'getStaEvent'].map((name) => ({ name, level: 'admin', wrap: 'wrapErrLog' }))


//TABLE_FUNCS: 可由前端直接呼叫之表操作(表名.方法); 只有 select, 另經 authorizeExec
const TABLE_FUNCS = ['apis.select'].map((name) => ({ name, level: 'admin' }))


//SYS_FUNCS_PUBLIC: 不須執行身分即可呼叫之系統函數(連線閘仍在)
const SYS_FUNCS_PUBLIC = ['[sys:getFuncList]']


const GUARDS = ['getAndVerifyClientUser', 'getAndVerifyAppUser', 'assertAdmin']


//eachNode: 深度優先走訪節點之全部子節點(含自身)
function eachNode(node, fn) {
    fn(node)
    for (let k of Object.keys(node)) {
        if (k === 'parent') {
            continue
        }
        for (let c of Array.isArray(node[k]) ? node[k] : [node[k]]) {
            if (c !== null && typeof c === 'object' && typeof c.type === 'string') {
                eachNode(c, fn)
            }
        }
    }
}


//propsOf: 物件字面值之 { 鍵: 值節點 }; 含計算鍵或展開者拋錯(無法靜態核對, 不得靜默略過); spreads 為准許展開之變數名
let propsOf = (node, label, spreads = []) => {
    if (!node || node.type !== 'ObjectExpression') {
        throw new Error(`${label} is not an object literal`)
    }
    let kp = {}
    for (let p of node.properties) {
        if (p.type !== 'Property' && p.argument && p.argument.type === 'Identifier' && spreads.includes(p.argument.name)) {
            continue
        }
        if (p.type !== 'Property' || p.computed) {
            throw new Error(`${label} has a computed or spread property`)
        }
        kp[p.key.type === 'Identifier' ? p.key.name : String(p.key.value)] = p.value
    }
    return kp
}


//strOf: 字串字面值; 非字面值拋錯
let strOf = (node, label) => {
    if (!node || node.type !== 'Literal' || typeof node.value !== 'string') {
        throw new Error(`${label} is not a string literal`)
    }
    return node.value
}


//strsOf: 字串字面值陣列; 其他拋錯
let strsOf = (node, label) => {
    if (!node || node.type !== 'ArrayExpression') {
        throw new Error(`${label} is not an array literal`)
    }
    return node.elements.map((e) => strOf(e, label))
}


/**
 * 自原始碼讀出實際開放之路由與函數
 *
 * @param {String} code 輸入 server/WWebApi.mjs 之原始碼
 * @param {String} codeDc 輸入 server/getOptDataChannel.mjs 之原始碼(表操作之選項由該模組產生, 於 WWebApi 以 ...optDataChannel 展開)
 * @param {Array} tableNames 輸入資料表名稱陣列(src/schema 之鍵; 原始碼內為 keys(ds))
 * @returns {Object} 回傳 { routes: [{ method, path, gate, guards }], funcs: [{ name, wrap }], tableFuncs: [名稱], sysFuncsPublic: [名稱], extraRoutes: Integer }; 無法靜態讀出者拋錯
 */
function readAccess(code, codeDc, tableNames) {
    let { ast } = parse(code)

    //declOf: 具名變數之初始值, 須恰宣告一處
    let decls = new Map()
    eachNode(ast, (n) => {
        if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier') {
            decls.set(n.id.name, [...(decls.get(n.id.name) || []), n.init])
        }
    })
    let declOf = (name) => {
        let ds = decls.get(name) || []
        if (ds.length !== 1) {
            throw new Error(`${name} is declared ${ds.length} times`)
        }
        return ds[0]
    }

    //guardsOf: 節點內依序呼叫之驗證函數; 呼叫 verifySyncCaller 者併入其內之呼叫
    let guardsOf = (node) => {
        let rs = []
        eachNode(node, (n) => {
            if (n.type !== 'CallExpression' || n.callee.type !== 'Identifier') {
                return
            }
            if (GUARDS.includes(n.callee.name)) {
                rs.push(n.callee.name)
            }
            else if (n.callee.name === 'verifySyncCaller') {
                rs.push(...guardsOf(declOf('verifySyncCaller')))
            }
        })
        return rs
    }

    //routes
    let nodeApis = declOf('apis')
    if (!nodeApis || nodeApis.type !== 'ArrayExpression') {
        throw new Error('apis is not an array literal')
    }
    let routes = nodeApis.elements.map((e, i) => {
        let kp = propsOf(e, `apis[${i}]`)
        return {
            method: strOf(kp.method, `apis[${i}].method`),
            path: strOf(kp.path, `apis[${i}].path`),
            gate: kp.gate ? strOf(kp.gate, `apis[${i}].gate`) : '',
            guards: guardsOf(kp.handler),
        }
    })

    //opt: 交給 WServHapiServer 之選項; apis 須為上列陣列本身(簡寫); 唯一准許之展開為 getOptDataChannel 之回傳
    let opt = propsOf(declOf('optServ'), 'optServ', ['optDataChannel'])
    if (!opt.apis || opt.apis.type !== 'Identifier' || opt.apis.name !== 'apis') {
        throw new Error('optServ.apis is not the variable apis')
    }
    let dc = declOf('optDataChannel')
    if (!dc || dc.type !== 'CallExpression' || dc.callee.name !== 'getOptDataChannel') {
        throw new Error('optDataChannel is not the result of getOptDataChannel')
    }
    let kpFunExt = propsOf(opt.kpFunExt, 'kpFunExt')
    let funcs = Object.keys(kpFunExt).map((name) => {
        let v = kpFunExt[name]
        return { name, wrap: v.type === 'CallExpression' && v.callee.type === 'Identifier' ? v.callee.name : '' }
    })
    let sysFuncsPublic = strsOf(opt.sysFuncsPublic, 'sysFuncsPublic')

    //tableFuncs: getOptDataChannel 之回傳物件(原始碼內唯一含 methodsExec 之物件)
    let nodesDc = []
    eachNode(parse(codeDc).ast, (n) => {
        if (n.type === 'ObjectExpression' && n.properties.some((p) => p.type === 'Property' && p.key.name === 'methodsExec')) {
            nodesDc.push(n)
        }
    })
    if (nodesDc.length !== 1) {
        throw new Error(`methodsExec appears ${nodesDc.length} times`)
    }
    let kpDc = propsOf(nodesDc[0], 'optDataChannel')
    let tableFuncs = strsOf(kpDc.methodsExec, 'methodsExec').flatMap((m) => tableNames.map((t) => `${t}.${m}`))

    //extraRoutes: 陣列以外另行加路由之處(apis.push 等、xxx.route(...)); 應為 0
    let extraRoutes = 0
    eachNode(ast, (n) => {
        if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression') {
            let isApis = n.callee.object.type === 'Identifier' && n.callee.object.name === 'apis'
            let isRoute = !n.callee.computed && n.callee.property.name === 'route'
            if (isApis || isRoute) {
                extraRoutes++
            }
        }
    })

    return { routes, funcs, tableFuncs, sysFuncsPublic, extraRoutes }
}


/**
 * 比對實際開放者與授權對照表
 *
 * @param {Object} r 輸入 readAccess 之回傳
 * @returns {Array} 回傳差異文字陣列, 相符者為空陣列
 */
function diffAccess(r) {
    let rs = []
    let cmp = (label, got, want) => {
        let toKey = (v) => typeof v === 'string' ? v : JSON.stringify(v)
        let ga = got.map(toKey)
        let wa = want.map(toKey)
        for (let k of ga) {
            if (!wa.includes(k)) {
                rs.push(`${label} 開放而對照表未列: ${k}`)
            }
        }
        for (let k of wa) {
            if (!ga.includes(k)) {
                rs.push(`${label} 對照表所列而實際沒有: ${k}`)
            }
        }
        if (new Set(ga).size !== ga.length) {
            rs.push(`${label} 有重複者`)
        }
    }
    cmp('路由', r.routes, ROUTES.map(({ method, path, gate, guards }) => ({ method, path, gate, guards })))
    cmp('函數', r.funcs, FUNCS.map(({ name, wrap }) => ({ name, wrap })))
    cmp('表操作', r.tableFuncs, TABLE_FUNCS.map((v) => v.name))
    cmp('公開之系統函數', r.sysFuncsPublic, SYS_FUNCS_PUBLIC)
    if (r.extraRoutes !== 0) {
        rs.push(`陣列以外另行加路由 ${r.extraRoutes} 處`)
    }
    return rs
}


export { ROUTES, FRAMEWORK_ROUTES, FUNCS, TABLE_FUNCS, SYS_FUNCS_PUBLIC, readAccess, diffAccess }
