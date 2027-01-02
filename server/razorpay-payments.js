function config() {
  const { RAZORPAY_KEY_ID: key, RAZORPAY_KEY_SECRET: secret, RAZORPAY_MODE = 'test' } = process.env
  if (!key || !secret || !['test','live'].includes(RAZORPAY_MODE) || !key.startsWith('rzp_' + RAZORPAY_MODE + '_')) return null
  if (RAZORPAY_MODE === 'test' && process.env.RAZORPAY_ALLOW_TEST !== 'true') return null
  return { key, secret, mode: RAZORPAY_MODE }
}
function localDemo() {
  return process.env.NODE_ENV !== 'production' && process.env.npm_lifecycle_event === 'dev' &&
    process.env.LOCAL_DEMO_PAYMENTS === 'true'
}
export function gatewayInfo() {
  if (localDemo()) return { enabled: true, mode: 'demo' }
  const c = config()
  return c ? { enabled: true, mode: c.mode } : { enabled: false }
}
export function gatewaySession(order) {
  if (localDemo()) {
    if (order?.gateway_mode === 'demo' && order.status === 'Awaiting payment') {
      return { id: order.gateway_order_id, amount: Math.round(Number(order.total) * 100), currency: 'INR', mode: 'demo' }
    }
    return null
  }
  const c = config()
  if (!c || !order?.gateway_order_id || order.gateway_mode !== c.mode || order.status !== 'Awaiting payment') return null
  return { id: order.gateway_order_id, amount: Math.round(Number(order.total) * 100), currency: 'INR', key: c.key, mode: c.mode }
}
async function request(path, body) {
  const c = config()
  if (!c) throw new Error('Razorpay is not configured')
  const response = await fetch('https://api.razorpay.com/v1/' + path, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(15000),
    headers: { Authorization: 'Basic ' + Buffer.from(c.key + ':' + c.secret).toString('base64'), 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {})
  })
  if (!response.ok) throw new Error('Razorpay request failed')
  return response.json()
}
export async function createGatewayOrder(localId, total) {
  if (localDemo()) return { id: 'demo_' + localId, amount: Math.round(Number(total) * 100), currency: 'INR', mode: 'demo' }
  const c = config()
  if (!c) throw new Error('Razorpay is not configured')
  const amount = Math.round(Number(total) * 100)
  if (!Number.isSafeInteger(amount) || amount < 100) throw new Error('Online payment must be at least ₹1')
  const order = await request('orders', { amount, currency: 'INR', receipt: localId })
  return { id: order.id, amount, currency: 'INR', key: c.key, mode: c.mode }
}
export async function reconcileGatewayOrder(db, shopId, order) {
  if (localDemo()) return false
  const c = config()
  if (!c || !order?.gateway_order_id || order.gateway_mode !== c.mode || order.status !== 'Awaiting payment') return false
  const payments = await request('orders/' + encodeURIComponent(order.gateway_order_id) + '/payments')
  const amount = Math.round(Number(order.total) * 100)
  const payment = (payments.items || []).find(p => p.order_id === order.gateway_order_id &&
    p.status === 'captured' && p.captured === true && p.currency === 'INR' && p.amount === amount && !p.amount_refunded)
  if (!payment) return false
  const { error } = await db.rpc('confirm_food_gateway', {
    p_shop: shopId, p_order: order.id, p_gateway: order.gateway_order_id, p_payment: payment.id,
    p_whatsapp: whatsappConfigured()
  })
  if (error) throw error
  return true
}
export function whatsappConfigured() {
  const e = process.env
  if (e.RAZORPAY_MODE !== 'live' && e.WHATSAPP_ALLOW_TEST !== 'true') return false
  return !!(e.WHATSAPP_ENABLED === 'true' && e.WHATSAPP_ACCESS_TOKEN && e.WHATSAPP_PHONE_NUMBER_ID && e.WHATSAPP_API_VERSION &&
    e.WHATSAPP_CUSTOMER_TEMPLATE && e.WHATSAPP_OWNER_TEMPLATE)
}
export function startGatewayReconciliation(db, { manual = false } = {}) {
  if (localDemo() || !config()) return
  let running = false
  async function run() {
    if (running) return
    running = true
    try {
      const { data: s, error } = await db.from('shops').select('id,order_records').order('created_at').limit(1).single()
      if (error) throw error
      for (const order of (s.order_records || []).filter(o => o.status === 'Awaiting payment' && o.gateway_order_id)) {
        try { await reconcileGatewayOrder(db, s.id, order) } catch { console.error('Payment status check failed.') }
      }
    } catch { console.error('Payment status worker could not read orders.') }
    finally { running = false }
  }
  if (manual) return run
  run()
  setInterval(run, 30000).unref()
}
export function localDemoEnabled() { return localDemo() }
