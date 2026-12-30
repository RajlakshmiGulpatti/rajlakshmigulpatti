import { useEffect, useRef, useState } from 'react'
import { api, money } from './api.js'

let scriptPromise
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve()
  if (!scriptPromise) scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = resolve
    script.onerror = () => { script.remove(); scriptPromise = null; reject(new Error('Could not load Razorpay Checkout')) }
    document.head.appendChild(script)
  })
  return scriptPromise
}

export default function GatewayPayment({ id, phone, gateway: initialGateway, shopName, onUpdate }) {
  const [gateway, setGateway] = useState(initialGateway || null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const updateRef = useRef(onUpdate)
  updateRef.current = onUpdate
  async function check() {
    const result = await api('/api/payment-status', { id, phone })
    setGateway(result.gateway)
    updateRef.current?.(result)
    return result
  }
  useEffect(() => {
    let active = true
    async function poll() {
      try {
        const result = await api('/api/payment-status', { id, phone })
        if (!active) return
        setGateway(result.gateway); updateRef.current?.(result)
      } catch { /* Retry on the next check. */ }
    }
    poll()
    const timer = setInterval(poll, 10000)
    return () => { active = false; clearInterval(timer) }
  }, [id, phone])
  async function pay() {
    setBusy(true); setError('')
    try {
      const current = await check()
      if (!current.gateway) return
      await loadCheckout()
      const g = current.gateway
      const checkout = new window.Razorpay({
        key: g.key, order_id: g.id, amount: g.amount, currency: g.currency,
        name: shopName || 'Rajlakshmi Gulpatti', description: 'Food order',
        handler: () => { check().catch(() => setError('Payment status will be checked again shortly.')) },
        modal: { ondismiss: () => setBusy(false) },
        theme: { color: '#71351f' }
      })
      checkout.on('payment.failed', () => setError('Payment did not complete. You can try again.'))
      checkout.open()
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  async function simulate(success) {
    setError('')
    if (!success) { setError('Demo payment failed. No order was placed. You can try again.'); return }
    setBusy(true)
    try {
      const result = await api('/api/demo-payment', { id, phone })
      setGateway(null); updateRef.current?.(result)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  if (gateway?.mode === 'demo') return <section className="upi-payment">
    <h3>Local payment demo</h3>
    <p className="notice">Simulation only · No real money or UPI transfer.</p>
    <p>Demo amount · {money(gateway.amount / 100)}</p>
    <div className="actions">
      <button disabled={busy} onClick={() => simulate(true)}>Simulate payment success</button>
      <button className="secondary" disabled={busy} onClick={() => simulate(false)}>Simulate failure</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
  </section>
  return <section className="upi-payment">
    <h3>Online payment</h3>
    {gateway?.mode === 'test' && <p className="notice">Razorpay Test Mode · No real money moves.</p>}
    {gateway && <><p>Pay {money(gateway.amount / 100)} using Razorpay Checkout. Choose UPI or scan the QR shown there.</p>
      <button disabled={busy} onClick={pay}>{busy ? 'Opening…' : 'Continue to payment'}</button></>}
    {!gateway && <p>Checking payment status…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    <p className="muted">Payment is checked automatically. Your order is placed after payment is captured.</p>
  </section>
}
