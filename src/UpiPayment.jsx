import { money } from './api.js'
import { useEffect, useState } from 'react'

const apps = [
  ['Google Pay', 'com.google.android.apps.nbu.paisa.user'],
  ['PhonePe', 'com.phonepe.app'],
  ['Paytm', 'net.one97.paytm']
]
export default function UpiPayment({ order }) {
  const params = new URLSearchParams({
    pa: order.upi_id, pn: order.payee_name, am: Number(order.total).toFixed(2),
    cu: 'INR', tr: order.id.replaceAll('-', ''), tn: 'Food order ' + order.id.slice(0, 8)
  }).toString().replaceAll('+', '%20')
  const generic = 'upi://pay?' + params
  const android = /Android/i.test(navigator.userAgent)
  const [qr, setQr] = useState('')
  useEffect(() => {
    let active = true
    import('qrcode').then(({ default: QRCode }) => QRCode.toDataURL(generic, { width: 280, margin: 2 })).then(value => {
      if (active) setQr(value)
    }).catch(() => { if (active) setQr('') })
    return () => { active = false }
  }, [generic])
  return <section className="upi-payment">
    <div className="section-heading"><h3>Pay with UPI</h3><strong>{money(order.total)}</strong></div>
    <p>Payee · {order.payee_name}</p><code>{order.upi_id}</code>
    {qr && <div className="upi-qr"><img src={qr} alt="Scan to pay this order with UPI" />
      <strong>Scan with your phone</strong><small>Use any supported UPI app on your phone to scan this QR.</small></div>}
    {android ? <div className="upi-apps">{apps.map(([name, pkg]) => <a key={name}
      href={'intent://pay?' + params + '#Intent;scheme=upi;package=' + pkg + ';end'}>{name}</a>)}</div>
      : <p className="muted">On a supported phone, choose Google Pay, PhonePe, Paytm or another installed UPI app.</p>}
    <a className="upi-generic" href={generic}>Open any UPI app</a>
    <p className="muted">After paying, keep this order ID. The owner will confirm the bank transaction before the order is placed for preparation.</p>
  </section>
}
