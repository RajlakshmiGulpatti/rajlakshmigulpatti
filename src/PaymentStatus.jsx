import { useState } from 'react'

export default function PaymentStatus({ order, onSave, busy }) {
  const [editing, setEditing] = useState(false)
  const [reference, setReference] = useState('')
  if (order.payment_method === 'cash') return <div className="delivery-detail">
    <div className="section-heading"><strong>Cash payment</strong><span className="badge">{order.payment_status || 'Pending'}</span></div>
    {order.payment_status !== 'Paid' && order.status !== 'Cancelled' && <button className="secondary" disabled={busy}
      onClick={() => onSave({ id: order.id, cash: true })}>Mark cash received</button>}
  </div>
  if (order.payment_method !== 'upi') return null
  if (order.gateway_order_id) return <div className="delivery-detail">
    <div className="section-heading"><strong>{order.gateway_mode === 'demo' ? 'Local demo payment' : 'Razorpay ' + (order.gateway_mode === 'test' ? 'Test ' : '') + 'payment'}</strong>
      <span className="badge">{order.payment_status || 'Pending'}</span></div>
    <p>{order.payment_status === 'Paid' ? 'Reference · ' + order.payment_reference : 'Payment status is checked automatically.'}</p>
  </div>
  return <div className="delivery-detail">
    <div className="section-heading"><strong>UPI payment</strong><span className="badge">{order.payment_status || 'Pending'}</span></div>
    {order.payment_status === 'Paid' ? <p>Reference · {order.payment_reference}</p> : order.status !== 'Cancelled' && <>
      <p>Check the bank transaction before confirming.</p>
      {!editing ? <button className="secondary" onClick={() => setEditing(true)}>Confirm received</button> :
        <form onSubmit={e => { e.preventDefault(); onSave({ id: order.id, reference }, () => setEditing(false)) }}>
          <label>Bank transaction reference<input required value={reference} onChange={e => setReference(e.target.value)} /></label>
          <div className="actions"><button disabled={busy}>Mark paid</button><button className="secondary" type="button" onClick={() => setEditing(false)}>Cancel</button></div>
        </form>}
    </>}
  </div>
}
