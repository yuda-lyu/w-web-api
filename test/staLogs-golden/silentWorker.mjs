//silentWorker: WORKER-003 用之 worker——收到訊息後存活而不回傳任何訊息
import { parentPort } from 'worker_threads'


parentPort.on('message', () => {})
