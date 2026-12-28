import net from 'net'


//redirectOutbound: 測試用, 把往本機以外之 TCP 連線改指 127.0.0.1 之埠 1(未監聽, 立即得 ECONNREFUSED), 使「公開位址不被擋下」之案不連外
//  只換 net.connect(undici 之連線所用); 回 { tried: ['位址:埠', ...], restore() }. 以 --import 載入本檔且設環境變數 REDIRECT_OUTBOUND=1 者, 整個行程皆改指
let redirectOutbound = () => {
    let real = net.connect
    let tried = []
    net.connect = (o, ...args) => {
        let host = o && typeof o === 'object' ? o.host : ''
        if (typeof host !== 'string' || host === '' || host === 'localhost' || host === '::1' || host.startsWith('127.')) {
            return real(o, ...args)
        }
        tried.push(`${host}:${o.port}`)
        return real({ ...o, host: '127.0.0.1', port: 1, lookup: undefined }, ...args)
    }
    return { tried, restore: () => { net.connect = real } }
}
if (process.env.REDIRECT_OUTBOUND === '1') {
    redirectOutbound()
}


export default redirectOutbound
