import get from 'lodash-es/get.js'
import genPm from 'wsemi/src/genPm.mjs'
import haskey from 'wsemi/src/haskey.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import isHttpUrl from 'wsemi/src/isHttpUrl.mjs'
import ltdtpick from 'wsemi/src/ltdtpick.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'


//pickErrName／pickErrCode：fetch 例外之 reject 訊息只帶名稱與代碼（形狀同 w-web-sso：名稱 /^[A-Za-z]{1,40}$/、代碼 /^[A-Z][A-Z0-9_]{1,40}$/，不合形狀回 ''），
//絕不帶 message（可能含完整網址，網址內有 token；ADR-033）。代碼先取 cause.code（undici 放系統錯誤碼處），無則取 err.code。此為回傳給呼叫端之訊息形狀，不是 log
let pick = (v, re) => (isestr(v) && re.test(v)) ? v : ''
let pickErrName = (err) => pick(get(err, 'name'), /^[A-Za-z]{1,40}$/)
let pickErrCode = (err) => pick(get(err, 'cause.code'), /^[A-Z][A-Z0-9_]{1,40}$/) || pick(get(err, 'code'), /^[A-Z][A-Z0-9_]{1,40}$/)


//kpKs
let ks_apis = [
    'srcKey', //外部自訂之來源鍵(原則11): 於 group 內唯一且穩定之字串, 例如 'pets-guineapigs-1'; 必填; 本系統依此做差異同步(新增/刪除/修改/不變), 內部 id 由本系統產生(外部不得送 id, 故白名單不含 id)
    'order', //0
    'name', //'取得天竺鼠清單資訊'
    'description', //'取得天竺鼠清單資訊'
    'url', //指api網址, 例如 http://localhost:11005/getDogsList
    'method', //'get'
    'version', //'v1'
    'group', //'寵物'
    'levels', //'寵物.天竺鼠'
    'keywords', //'pets;guineapigs'
    'state', //'ok'
    'creator', //'pets-system'
    'dataSource', //'pets-data'
    'mdInputParams', //輸入方式說明, markdown格式
    'inputExample', //輸入範例數據
    'mdOutputParams', //輸出方式說明, markdown格式
    'outputExample', //輸出範例數據, json格式
]
let kpKs = {
    ks_apis,
}


//DEF_TIMEOUT_MS: 整個請求(送出、等候、收取回應)之時限預設值(ms); 逾時後伺服器端可能仍在處理, 故取較長之值
let DEF_TIMEOUT_MS = 300 * 1000


//URL_BASE: 供檢核相對網址用之基底(瀏覽器端可給同源之相對網址), 只用於判定, 不影響送出之網址
let URL_BASE = 'http://localhost/'


async function provideTabs(url, keyTable, group, rows, opt = {}) {
    //url: 伺服器提供的接入網址, 例如 http://localhost:11005/syncAndReplaceTabs?token={token}&keyTable={keyTable}, 瀏覽器端可為相對網址
    //keyTable: 資料表名, 目前只有 'apis'
    //group: 指陣列數據所屬群組(來源範圍), 為非空字串
    //rows: 陣列數據, 至少一列, 每列須帶 srcKey(group 內唯一且穩定之非空字串; 缺則於此即 reject、不送出); 只送出 ks_apis 白名單內之欄位(不含 id: 外部不得指定內部 id;
    //  本系統擁有之欄位如 tokens、authType、authConfigJson 亦不送、伺服器亦不寫)
    //opt.timeoutMs: 整個請求之時限(ms), 1 至 2147483647 之整數, 未給或無效取 300000; 逾時即 reject 'Request failed: TimeoutError', 此時匯入可能已在伺服器端完成, 再送一次即可(依 srcKey 差異同步, 重送不重複新增)
    //成功時 resolve 伺服器回應之 { nAdd, nUpdate, nDel, nSame }

    //timeoutMs
    let timeoutMs = getOptReader('provideTabs', opt).int('timeoutMs', DEF_TIMEOUT_MS, { use: 'timer', min: 1 }, 'an integer from 1 to 2147483647')

    //pm
    let pm = genPm()

    //check, 無效者於送出前即以固定文字之 Error 拒絕(不含輸入值: 網址內有 token), 不送出
    if (!isHttpUrl(url, { base: URL_BASE })) {
        return Promise.reject(new Error('invalid url: must be an http or https URL'))
    }
    if (!isestr(keyTable) || !haskey(kpKs, `ks_${keyTable}`)) {
        return Promise.reject(new Error('invalid keyTable: must be \'apis\''))
    }
    if (!isestr(group)) {
        return Promise.reject(new Error('invalid group: must be a non-empty string'))
    }

    //ks
    let ks = kpKs[`ks_${keyTable}`]
    // console.log('ks', ks)

    //srcKey 必填(不提供相容: 不以 id 代替): 缺、空字串或非字串即報錯、不送出; 錯誤只含列索引, 不含值
    if (!isarr(rows)) {
        return Promise.reject(new Error('invalid rows: not an array'))
    }
    if (rows.length === 0) { //伺服器不收空陣列(不以空陣列表示清空群組)
        return Promise.reject(new Error('invalid rows: must be a non-empty array'))
    }
    for (let k = 0; k < rows.length; k++) {
        if (!iseobj(rows[k]) || !isestr(rows[k].srcKey)) {
            return Promise.reject(new Error(`invalid rows[${k}]: srcKey is required (non-empty string)`))
        }
    }

    //ltdtpick
    rows = ltdtpick(rows, ks)
    // console.log('rows', rows)

    //rin
    let rin = {
        group,
        rows,
    }
    // console.log('rin', rin)

    //fetch（Node 內建；改造前為 axios，非 2xx 由 axios 拋錯落 catch → 此處以 res.ok 判定維持同一語意）
    let signal = AbortSignal.timeout(timeoutMs)
    await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(rin),
        signal,
    })
        .catch((err) => {
            //fetch 例外（連線拒絕／DNS／網址無法解析或含 userinfo）：其 message 可能含完整網址（網址內有 token），故改以只含
            //err.name 與 cause.code（名稱／代碼形狀才記）之新 Error 上拋，不帶原 message 亦不掛 cause（ADR-033）；非 2xx 維持下方既有訊息
            let code = pickErrCode(err)
            return Promise.reject(new Error(`Request failed: ${pickErrName(err) || 'Error'}${code ? ` ${code}` : ''}`))
        })
        .then(async (res) => {
            // console.log('then', res)
            if (!res.ok) {
                if (res.body) {
                    res.body.cancel().catch(() => {}) //不讀取之本體須取消，否則連線留到逾時或回收為止
                }
                return Promise.reject(new Error(`Request failed with status code ${res.status}`)) //同 axios 之訊息格式與 Error 型別
            }
            let data = await res.json()
            let state = get(data, 'state')
            let msg = get(data, 'msg', '')
            if (state === 'success') {
                pm.resolve(msg)
            }
            else {
                pm.reject(msg)
            }

        })
        .catch((err) => {
            // console.log('catch', err)
            //逾時亦可能發生於收取回應本體期間(由 res.json 拋出), 與送出期間之逾時回同一訊息
            pm.reject(signal.aborted ? new Error('Request failed: TimeoutError') : err)
        })

    return pm
}


export default provideTabs
