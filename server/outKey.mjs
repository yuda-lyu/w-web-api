import isErr from 'wsemi/src/isErr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import procLang from './procLang.mjs'
import { LOG_ERR_OPT } from './srLog.mjs'


//對外失敗結果之唯一出口（R-OUTKEY-01，ADR-065；跨套件規格〈服務端之檢測原則〉D5）：三條 hapi 路由與 kpFunExt 全部函數之失敗，對外一律為本套件之語系鍵。
//已知鍵（procLang 之鍵）原樣交出，前端與外部應用以鍵查文字；其餘（非預期之例外、第三方訊息、非鍵之字串）一律改為 anUnexpectedErrorOccurred，原文不外送，srLog 只記摘要。
//修正前：路由把 Error 之 message 原文放入回應，kpFunExt 把拒絕值原樣交給資料通道。


//KEY_UNKNOWN：非預期錯誤之對外鍵
const KEY_UNKNOWN = 'anUnexpectedErrorOccurred'


//kpLangKey：本套件之語系鍵集合（首次使用時建立；部署方以 opt.kpLangExt 另加之鍵不計，本套件不以其作失敗鍵）
let kpLangKey = null


/**
 * 失敗值轉為對外之語系鍵
 *
 * @param {*} err 輸入失敗值：語系鍵字串，或 message 為語系鍵之 Error（如統計核心之 errTimeLengthInvalid），其餘任意值
 * @returns {String} 回傳語系鍵：已知鍵原樣，其餘為 'anUnexpectedErrorOccurred'；讀取即拋錯之值亦同，本函數不拋錯
 * @example
 *
 * toOutKey('errTokenNoPermission')
 * // => 'errTokenNoPermission'
 * toOutKey(new Error('connect ECONNREFUSED 127.0.0.1:1'))
 * // => 'anUnexpectedErrorOccurred'
 *
 */
function toOutKey(err) {
    if (kpLangKey === null) {
        kpLangKey = new Set(Object.keys(procLang({}).eng))
    }
    let raw = ''
    try {
        raw = isErr(err) ? err.message : err
    }
    catch (e) {
        return KEY_UNKNOWN
    }
    return (isestr(raw) && kpLangKey.has(raw)) ? raw : KEY_UNKNOWN
}


/**
 * 建立失敗之記錄與轉換函數
 *
 * @param {Object} p 輸入物件
 * @param {Object} p.srLog 輸入後端 log 物件（須有 error 函數）
 * @returns {Function} 回傳 (event, err) => key：每次失敗記一筆 srLog.error 並回傳對外之語系鍵。
 *   已知鍵記 { event, err: <鍵> }；其餘記 { event, msg: 'anUnexpectedErrorOccurred', err: <getDiagBriefErr 摘要> }（同 w-web-perm 之欄位），不寫原文
 */
function createErrOut({ srLog }) {
    return (event, err) => {
        let key = toOutKey(err)
        if (key === KEY_UNKNOWN && err !== KEY_UNKNOWN) {
            srLog.error({ event, msg: key, err: getDiagBriefErr(err, LOG_ERR_OPT) })
        }
        else {
            srLog.error({ event, err: key })
        }
        return key
    }
}


export { toOutKey, createErrOut }
export default createErrOut
