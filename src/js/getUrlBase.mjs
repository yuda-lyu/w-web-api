/**
 * 取本頁所在資料夾之網址(含結尾斜線), 作為服務位址: 去除末段檔名, 以 /index.html 開頁者同以 / 開頁
 *
 * @param {Object} [loc=window.location] 輸入頁面位址物件, 取其 origin 與 pathname
 * @returns {String} 回傳網址
 * @example
 *
 * console.log(getUrlBase({ origin: 'https://example.com', pathname: '/mapi/index.html' }))
 * // => https://example.com/mapi/
 *
 */
function getUrlBase(loc = window.location) {
    return loc.origin + loc.pathname.replace(/[^/]*$/, '')
}


export default getUrlBase
