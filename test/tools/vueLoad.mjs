//元件測試用: 於 node 載入本套件之 .vue 元件(只取 <script>, 不編譯樣板、不掛載), 供以真實之 Vue、store、mUI、mShare 執行其 computed 與 methods.
//限制: 無畫面(無 DOM、無 $refs), 樣板與子元件之行為由 e2e 守護; 非本套件 src 之 .vue(w-component-vue 等)、樣式檔與圖表庫以空物件代替
import fs from 'fs'
import path from 'path'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'url'

const projRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const fdSrc = path.join(projRoot, 'src') + path.sep


registerHooks({
    load: (url, context, nextLoad) => {
        if (url.endsWith('/w-echarts-vue/src/js/iniEcharts.mjs')) { //圖表庫於載入時即需瀏覽器環境; 只供畫圖與量測, 不影響 computed 與 methods 之資料處理
            return { format: 'module', source: 'export default () => ({})', shortCircuit: true }
        }
        if (!url.startsWith('file:') || !/\.(vue|css)$/.test(url)) {
            return nextLoad(url, context)
        }
        let fp = fileURLToPath(url)
        let source = 'export default {}'
        if (fp.startsWith(fdSrc)) {
            let m = /<script>([\s\S]*)<\/script>/.exec(fs.readFileSync(fp, 'utf8'))
            if (m === null) {
                throw new Error(`no script in ${path.basename(fp)}`)
            }
            source = m[1]
        }
        return { format: 'module', source, shortCircuit: true }
    },
})


/**
 * 設定 window 替身(mUI 之 getLang、store 初始值會讀), 已有 window 者不動. 於案例執行期間使用, 收尾須呼叫所回傳之還原函數, 以免影響同一行程之其他測試檔
 *
 * @returns {Function} 回傳還原函數
 */
function setWindow() {
    if (Object.hasOwn(globalThis, 'window')) {
        return () => {}
    }
    globalThis.window = { location: { origin: 'http://127.0.0.1' }, innerHeight: 800 }
    return () => {
        delete globalThis.window
    }
}


/**
 * 載入元件並建立(不掛載)之工廠
 *
 * @param {String} name 輸入 src/components 下之元件檔名(不含副檔名)
 * @returns {Promise<Object>} 回傳 { Vue, store, create }, create(proto) 以 proto 之 $dg、$alert 等覆寫後建立元件實例
 */
async function vueLoad(name) {
    let Vue = (await import('vue')).default //先於 window 之替身載入: Vue 以有無 window 判斷是否於瀏覽器
    Vue.config.productionTip = false
    Vue.config.devtools = false
    let restore = setWindow()
    let mods = []
    try {
        mods = await Promise.all([
            import('../../src/store/index.mjs'),
            import('../../src/plugins/mUI.mjs'),
            import('../../src/plugins/mShare.mjs'),
            import('../../src/schema/index.mjs'),
            import(pathToFileURL(path.join(fdSrc, 'components', `${name}.vue`)).href),
        ])
    }
    finally {
        restore()
    }
    let [{ default: store }, { default: ui }, s, { default: ds }, { default: Comp }] = mods
    let create = (proto = {}) => {
        Object.assign(Vue.prototype, { $ui: ui, $t: ui.getKpText, $transErr: (err) => `${err}`, $s: s, $ds: ds, $dg: {}, $alert: () => {}, ...proto })
        return new Vue({ ...Comp, render: (h) => h('div') })
    }
    return { Vue, store, create }
}


/**
 * 取元件樣板內全部帶 v-for 之節點(以 Vue 之樣板編譯器解析), 供驗列表之 key 等運算式. 須於 setWindow 之前呼叫: 編譯器載入時遇 window 替身會拋錯
 *
 * @param {String} name 輸入 src/components 下之元件檔名(不含副檔名)
 * @returns {Promise<Array>} 回傳節點陣列, 各有 tag、for(清單之運算式)、alias(項目之變數名)、key(key 之運算式)、attrsMap(樣板所寫之屬性)
 */
async function getVFors(name) {
    let { compileTemplate } = await import('vue/compiler-sfc')
    let fp = path.join(fdSrc, 'components', `${name}.vue`)
    let m = /<template>([\s\S]*)<\/template>/.exec(fs.readFileSync(fp, 'utf8'))
    let { ast, errors } = compileTemplate({ source: m[1], filename: path.basename(fp) })
    if (errors.length > 0) {
        throw new Error(`can not compile the template of ${name}: ${errors.join('; ')}`)
    }
    let rs = []
    let walk = (n) => {
        if (n.for) {
            rs.push(n)
        }
        for (let c of [...(n.children || []), ...(n.ifConditions || []).slice(1).map((v) => v.block), ...Object.values(n.scopedSlots || {})]) { //v-else 之節點只在 ifConditions, 具名插槽只在 scopedSlots
            walk(c)
        }
    }
    walk(ast)
    return rs
}


export { setWindow, getVFors }
export default vueLoad
