//系統服務用途之身分 id 前綴。簽發端（w-web-sso）對系統服務用途之應用系統 token 反查回 id 恆為 'app:<金鑰主鍵>'，並拒收以此前綴開頭之使用者主鍵（保留前綴），故以此開頭之 id 不代表任何使用者。
//使用者用途之應用系統 token 反查回所綁使用者之實際資料，其 id 為該使用者之主鍵，不以此開頭。
//單一擁有者：此前綴只在本檔定義與比對，其餘一律呼叫 isSystemAppId（R-APPLEVEL-01）。
let SYSTEM_APP_ID_PREFIX = 'app:'


/**
 * 反查結果之身分種類是否為系統服務用途：id 為以 'app:' 開頭之字串（區分大小寫、不去除空白）
 *
 * 種類先於欄位檢查認定，且只看 id：不看 isApp、isAdmin（等級另由 assertAdmin 判斷）、email、name，亦不以「查不到使用者」推定。
 * 為真者只有 id 與 isAdmin 為必要欄位，其餘欄位不讀。
 *
 * @param {*} id 輸入反查結果之 id（任何值）
 * @returns {Boolean} 回傳是否為系統服務用途
 */
function isSystemAppId(id) {
    return typeof id === 'string' && id.startsWith(SYSTEM_APP_ID_PREFIX)
}


export default isSystemAppId
