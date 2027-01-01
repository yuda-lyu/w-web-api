import get from 'lodash-es/get.js'
import isarr from 'wsemi/src/isarr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import iseint from 'wsemi/src/iseint.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import getDiagShape from 'wsemi/src/getDiagShape.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import WSyslog from 'w-syslog/src/WSyslog.mjs'


//後端 log（比照 w-web-sso server/srLog.mjs）：包 w-syslog，依時段輪檔寫入 ./logs。
//用法：srLog.info({ event, ... }) / srLog.warn({...}) / srLog.error({ event, err, ... })。
//錯誤一律 log 其 err key（對齊「後端錯誤須 log err key」原則），供事後識別。
let init = (opt = {}) => {

    //rd
    let rd = getOptReader('w-web-api', opt)

    //fdLog, 有效性由伺服器入口檢查(WWebApi.mjs 之 opt.logFd, R-PATH-01), 此處不再判斷
    let fdLog = get(opt, 'logFd', './logs')

    //interval, 未給或非 'hr'、'day' 取 'hr'
    let interval = rd.enum('logInterval', 'hr', ['hr', 'day'], '\'hr\' or \'day\'')

    //numKeep, settings 之 logNumKeep (opt-in): 未給(含空字串)採 w-syslog 預設 (hr: 365*24, day: 365); 決定刪除哪些 log 檔, 故有給而無效即拋錯, 不退回預設
    let numKeep = rd.strict('logNumKeep', null, (v) => v === '' || iseint(v, { min: 1, max: 1e9 }), 'an integer from 1 to 1000000000')
    let o = { fdLog, interval }
    if (numKeep !== null && numKeep !== undefined && numKeep !== '') {
        o.numKeep = Number(numKeep)
    }

    let srLog = WSyslog(o)

    return srLog
}


//本檔為 server 端 log 檔(srLog, w-syslog)寫入內容之單一處置點, 規格為主控 dspec〈診斷輸出與遮罩〉D6(2026-12-15; 規則見 sgud/rule/rulebook_backend.md R-LOG-01, ADR 見 spec/設計要點與取捨.md ADR-064):
//- 可原文: 使用者主鍵(userId; 應用金鑰身分 app:<tokens.id> 比照)、事件名、結果 key、固定之表名與欄位名、筆數與列號(請求來源之字串仍須單行化並限長)
//- 須遮罩: 資料值(群組名、列之欄位內容、重複列之值等)不寫, 只寫欄位名、列號、筆數或 getDiagShape 形狀
//- 後端或資料庫之錯誤原文不寫, 只寫 getDiagBriefErr 摘要; 不寫資料列主鍵(使用者主鍵除外); 密碼不寫, 權杖經 maskDiagToken
//- 一律直接以 wsemi 之 maskDiagText / maskDiagToken / maskDiagHttpUrl / getDiagBriefErr / getDiagShape 處理, 本檔不轉出(不再匯出)這些函數, 只留本套件語意之組合(見下)


//LOG_TEXT_OPT: 請求來源之字串(標頭名、轉址訊息等)寫入 log 前之 maskDiagText 設定: 單行化(控制字元、格式字元含雙向字元換成 ?)並限長 256(code point), 超過者截斷接 ...
export const LOG_TEXT_OPT = Object.freeze({ oneline: true, maxLen: 256 })


//LOG_ERR_OPT: 錯誤原文改寫摘要(getDiagBriefErr)之設定, 輸出行內字串 '(errType errCode)'; 本套件可搭配任一 w-orm-*, 故宣告 wsemi 之全部資料庫代碼集合(與 w-web-sso、w-web-perm 同一組); 巢狀錯誤鍵為 sequelize 之 original、parent 與標準之 cause
//  與 WWebApi.mjs 之 console 診斷(getDiagBriefErr 預設設定)為不同設定, 互不影響
export const LOG_ERR_OPT = Object.freeze({
    format: 'text',
    codes: Object.freeze(['sqlstate', 'sqlite', 'mysql', 'mssql', 'mongo', 'mongoServer', 'lmdb', 'level']),
    nested: Object.freeze(['original', 'parent', 'cause']),
})


//logText: 請求來源之值寫入 log 前之處置: 字串經 maskDiagText(單行化、限長、順帶遮憑證樣式), 非字串(陣列、物件、數字、undefined 等)只給 getDiagShape 形狀, 不原樣回傳
//  maskDiagText 對非字串原樣回傳(不處理), 故須先分型別, 這是本函數存在之唯一理由
export function logText(v) {
    return typeof v === 'string' ? maskDiagText(v, [], LOG_TEXT_OPT) : getDiagShape(v)
}


//RE_RES_KEY: 結果 key 之形狀(語系 key 與本套件固定之英文詞彙: 英數字起頭, 其後為英數字、空白與 _ . : - [ ], 不以空白結尾, 至多 128 字元); 含引號、@、=、括號、逗號、斜線、非 ASCII 字元(信箱、姓名、欄位值、資料庫訊息常見者)之字串不是 key
let RE_RES_KEY = /^[A-Za-z0-9](?:[A-Za-z0-9 _.:\-[\]]{0,126}[A-Za-z0-9_.:\-[\]])?$/


//logResKey: 結果 key(api 或 kpfun 之失敗原因, 即回給前端之語系 key 或本套件之固定字面值)寫入 log 前之處置(D6: 結果鍵為固定字串, 可原文):
//  字串且為 key 之形狀(RE_RES_KEY)者經 logText 單行化與限長後照記; 其餘之字串(長句、含引號、@、=、括號或非 ASCII 字元者, 如上游以字串 reject 夾帶之資料庫訊息或資料值)、Error 與其他非字串之值, 不寫原文, 只給 getDiagBriefErr 摘要
//  形狀判定為縱深防禦之啟發式, 不保證「字串必為固定 key」: 以字串 reject 之上游元件若夾帶僅含英數字與空白之文字, 仍會照記(殘餘風險見 ADR-064 與 README)
export function logResKey(msg) {
    return (typeof msg === 'string' && RE_RES_KEY.test(msg)) ? logText(msg) : getDiagBriefErr(msg, LOG_ERR_OPT)
}


//logKey: 有固定集合之請求參數(表名、方法名)寫入 log 前之處置: 在集合 allowed 內者照記, 其餘只給形狀摘要(getDiagShape)
export function logKey(key, allowed) {
    if (isestr(key) && isarr(allowed) && allowed.includes(key)) {
        return key
    }
    return getDiagShape(key)
}


export default init
