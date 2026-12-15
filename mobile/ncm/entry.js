// Bundle entry for the iPhone app (built by mobile/build.mjs into www/vendor/ncm-native.js).
// Sends NetEase requests through Capacitor's native HTTP: it may set the Cookie,
// Referer and User-Agent headers NetEase needs, and is not subject to CORS.
import client from './client.js'

function capacitorTransport(req) {
  const http = globalThis.Capacitor?.Plugins?.CapacitorHttp
  if (!http) return Promise.reject(new Error('CapacitorHttp is not available'))
  return http.request({
    ...req,
    responseType: 'text',
    connectTimeout: 15000,
    readTimeout: 30000,
  }).then((r) => ({ status: r.status, headers: r.headers || {}, data: r.data }))
}

export function init(opts = {}) {
  return client.init({ transport: capacitorTransport, ...opts })
}
export const call = client.call
