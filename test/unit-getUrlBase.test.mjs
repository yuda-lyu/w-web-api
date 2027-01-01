//unit: 前端連線用之網站位址(src/js/getUrlBase.mjs, src/main.js 使用; 規則帳本 R-URL-BASE-01)
//規則: 取目前頁面之來源加所在資料夾(結尾為 /), 不含檔名與查詢字串; 以 /index.html 開頁與以 / 開頁得相同位址
import assert from 'node:assert/strict'
import fs from 'node:fs'
import getUrlBase from '../src/js/getUrlBase.mjs'


describe('unit-getUrlBase (以檔名開頁時之連線位址)', function() {

    it('UB-001 各種開頁網址 → 來源加所在資料夾', function() {
        let kp = {
            'http://127.0.0.1:11005/': 'http://127.0.0.1:11005/',
            'http://127.0.0.1:11005/index.html': 'http://127.0.0.1:11005/',
            'http://127.0.0.1:11005/index.html?token=a/b&lang=cht#x/y': 'http://127.0.0.1:11005/',
            'https://host.example/sub/': 'https://host.example/sub/',
            'https://host.example/sub/index.html': 'https://host.example/sub/',
            'https://host.example/sub/app': 'https://host.example/sub/',
            'https://host.example/a.b/c/index.html': 'https://host.example/a.b/c/',
        }
        for (let [href, r] of Object.entries(kp)) {
            assert.equal(getUrlBase(new URL(href)), r, href)
        }
    })

    it('UB-002 未給位址物件時取 window.location; src/main.js 之連線位址即以此取得', function() {
        let d = Object.getOwnPropertyDescriptor(globalThis, 'window')
        globalThis.window = { location: new URL('http://127.0.0.1:8080/index.html?token=sys') }
        try {
            assert.equal(getUrlBase(), 'http://127.0.0.1:8080/')
        }
        finally {
            if (d) {
                Object.defineProperty(globalThis, 'window', d)
            }
            else {
                delete globalThis.window
            }
        }
        let c = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8')
        assert.ok(/url: getUrlBase\(\)/.test(c))
        assert.ok(!/location\.pathname/.test(c), 'main.js 不另自行以 pathname 組網址')
    })

})
