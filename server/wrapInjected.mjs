import get from 'lodash-es/get.js'
import isarr from 'wsemi/src/isarr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isErr from 'wsemi/src/isErr.mjs'
import pmTimeout from 'wsemi/src/pmTimeout.mjs'


//注入函數（建構子參數 getUserByToken／verifyClientUser／verifyAppUser 與 opt.isAllowTarget，由部署方提供）之唯一呼叫出口（W 契約；
//w-web-sso tmp/sso-token-leak-全盤.md〈六〉「共用契約 W」，perm／api／task 同一契約，見 test/unit-wrapInjected.test.mjs）。ADR-033。
//why：注入函數常為 w-web-sso 對外 helper 之包裝；舊版 helper 失敗時 reject 夾有完整網址（內含介接權杖與使用者權杖）之字串，
//原本各呼叫點以 await 原樣上拋，經 HTTP 回應 msg、srLog 之 err、stdout 與 error 事件外流（修正前探測實證）。
//契約：上游同步拋錯或 reject 一律視同否定結果（getUserByToken → null 等同查無；verify 系 → false 等同無權限），交由各呼叫點
//既有之查無／無權限分支處理——對外 key 由構造保證與既有路徑一致；失敗描述經 describeUpstream 只留白名單 key，或型別與名稱。


//ksUpstreamKey：K 契約之 14 個 key（w-web-sso 對外 helper 之 reject 詞彙，沿用 w-web-perm helper）；與 sso 為同步點，見 sgud/rule/rulebook_backend_diag.md
let ksUpstreamKey = [
    'invalidUrl', 'invalidTokenSelf', 'invalidTokenTar', 'invalidUserIdTar',
    'noTokenKeyValueInUrl', 'noTokenKeyUserIdInUrl', 'noTokenInUrl',
    'cannotGetUserByUrl', 'cannotGetUsersByUrl', 'cannotGetUserDataByUrl', 'cannotGetUsersDataByUrl',
    'noUserDataByUrl', 'noUsersDataByUrl', 'noUserDataAfterConvert',
]


//reName：Error.name 之名稱形狀（同 w-web-sso helper 診斷之 errName），不符者不記（name 亦可被設為任意字串）
let reName = /^[A-Za-z]{1,40}$/


//DEF_CHECK_TIMEOUT_MS：檢查函數之時限預設值（ms；opt.checkTimeoutMs，R-CHECK-01、ADR-065）
let DEF_CHECK_TIMEOUT_MS = 10 * 1000


//kindOf：值之型別文字（null／array／error，其餘為 typeof），供寫入 log；不含值
let kindOf = (v) => {
    if (v === null) {
        return 'null'
    }
    if (isarr(v)) {
        return 'array'
    }
    return isErr(v) ? 'error' : typeof v
}


//describeUpstream：上游失敗值 → 可入 log 之描述。reject 值（或 Error.message）恰為白名單 key → { upstream: key }；
//否則只記 { upstreamType, upstreamName }（型別與 Error.name，名稱形狀才記），絕不記原文
let describeUpstream = (err) => {
    try {
        let v = isErr(err) ? err.message : err
        if (typeof v === 'string' && ksUpstreamKey.includes(v)) {
            return { upstream: v }
        }
        let upstreamType = kindOf(err)
        let name = isErr(err) ? get(err, 'name') : ''
        let upstreamName = (isestr(name) && reName.test(name)) ? name : ''
        return { upstreamType, upstreamName }
    }
    catch (e) {
        //message、name 為會拋錯之取值器，或 err 為已撤銷之 Proxy：描述不出者仍須依失敗處置，不得使本層 reject
        return { upstreamType: 'unknown', upstreamName: '' }
    }
}


//wrapInjected：回傳包裝後之 async 函數——上游 resolve（或同步回傳非 Promise 值）原樣回傳；上游同步拋錯、reject（含 thenable）
//一律回 failValue，並以 describeUpstream 之結果呼叫 onFail（不傳原錯誤，呼叫端無從誤記原文）；onFail 本身拋錯亦不影響回傳（永不 reject）
//檢查函數之處置（R-CHECK-01，ADR-065；跨套件規格〈服務端之檢測原則〉D1）：
//- onlyTrue（預設 false）：為 true 時只收布林值——恰為 true 才通過，false 為一般之否決；其他值（含 1、'y' 等真值與 undefined）一律回 failValue，並以 { reason: 'notBoolean', upstreamType } 呼叫 onFail（只記型別，不記值）
//- timeoutMs（預設 null 即不限時，單位 ms）：每次呼叫各別計時，逾時視同失敗（回 failValue），並以 { reason: 'timeout' } 呼叫 onFail；其後才得到之結果捨棄。
//  只對回傳 Promise 者有效：同步執行之函數無法中斷，佔住執行緒期間計時器亦不觸發
let wrapInjected = (fn, opt = {}) => {
    let { failValue = null, onlyTrue = false, timeoutMs = null, onFail = null } = opt
    let report = (info) => {
        if (typeof onFail === 'function') {
            try {
                onFail(info)
            }
            catch (errFail) {
                //記錄失敗不影響否定結果
            }
        }
    }
    return async (...args) => {
        let isTimeout = false //是否為本層之逾時：注入函數自身亦可能以 code 為 TIMEOUT 之錯誤 reject，故以 pmTimeout 之事件判定，不看錯誤內容
        try {
            let r = fn(...args)
            if (timeoutMs !== null) {
                r = pmTimeout(Promise.resolve(r), timeoutMs, {
                    onTrace: (e) => {
                        if (e.type === 'timeout') {
                            isTimeout = true
                        }
                    },
                })
            }
            r = await r //於 try 內 await：同步拋錯、reject 與 thenable 之 reject 皆攔截
            if (onlyTrue && r !== true && r !== false) {
                report({ reason: 'notBoolean', upstreamType: kindOf(r) })
                return failValue
            }
            return r
        }
        catch (err) {
            report(isTimeout ? { reason: 'timeout' } : describeUpstream(err))
            return failValue
        }
    }
}


export {
    wrapInjected,
    describeUpstream,
    DEF_CHECK_TIMEOUT_MS
}
