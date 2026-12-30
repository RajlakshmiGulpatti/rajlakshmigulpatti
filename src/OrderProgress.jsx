export default function OrderProgress({ order }) {
  const history = order.history || []
  const stages = [...(history.some(h => h.status === 'Awaiting payment') ? ['Awaiting payment'] : []),
    'Placed', 'Accepted', 'Preparing', order.fulfillment === 'delivery' ? 'Out for delivery' : 'Ready', 'Completed']
  const done = new Set(history.map(h => h.status))
  return <div className="progress-card">
    <div className="section-heading"><h3>Order progress</h3><span className="badge">{order.status}</span></div>
    {order.status === 'Cancelled' && <p className="error">This order was cancelled.</p>}
    <ol className="progress-list">{stages.map((stage, index) => {
      const entry = history.find(h => h.status === stage)
      return <li key={stage} className={done.has(stage) ? 'done' : ''}>
        <span className="progress-dot">{done.has(stage) ? '✓' : index + 1}</span>
        <div><strong>{stage}</strong>{entry && <small>{new Date(entry.at).toLocaleString()}</small>}</div>
      </li>
    })}</ol>
    {order.fulfillment === 'delivery' && (order.tracking_id || order.tracking_url) && <div className="delivery-detail">
      <strong>{order.delivery_provider || 'Delivery partner'}</strong>
      {order.tracking_id && <p>Tracking ID · <code>{order.tracking_id}</code></p>}
      {order.tracking_url && /^https?:\/\//i.test(order.tracking_url) &&
        <a href={order.tracking_url} target="_blank" rel="noreferrer">Open delivery tracking ↗</a>}
    </div>}
  </div>
}
