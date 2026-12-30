import { useState } from 'react'

export default function DeliveryTracking({ order, onSave, busy }) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState(null)
  function edit() {
    setForm({ provider: order.delivery_provider || '', tracking_id: order.tracking_id || '', tracking_url: order.tracking_url || '' })
    setEditing(true)
  }
  return <div className="delivery-detail">
    <div className="section-heading"><strong>Delivery tracking</strong>
      <button type="button" className="secondary" onClick={edit}>{order.tracking_id ? 'Edit' : 'Add tracking'}</button></div>
    {!editing && <p>{order.tracking_id ? (order.delivery_provider || 'Partner') + ' · ' + order.tracking_id : 'Add the delivery partner’s tracking ID when the pickup is booked.'}</p>}
    {editing && <form className="form" onSubmit={e => {
      e.preventDefault()
      onSave({ id: order.id, ...form }, () => setEditing(false))
    }}>
      <label>Delivery partner<input value={form.provider} onChange={e => setForm({ ...form, provider: e.target.value })} placeholder="Partner name" /></label>
      <label>Tracking ID<input required value={form.tracking_id} onChange={e => setForm({ ...form, tracking_id: e.target.value })} /></label>
      <label>Tracking link (optional)<input type="url" pattern="https?://.+" value={form.tracking_url} onChange={e => setForm({ ...form, tracking_url: e.target.value })} placeholder="https://" /></label>
      <div className="actions"><button disabled={busy}>Save tracking</button><button type="button" className="secondary" onClick={() => setEditing(false)}>Cancel</button></div>
    </form>}
  </div>
}
