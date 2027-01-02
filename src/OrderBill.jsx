import { money } from './api.js'

export default function OrderBill({ bill, estimated = false }) {
  if (!bill) return null
  return <section className="order-bill">
    <h3>{estimated ? 'Estimated bill' : 'Order bill'}</h3>
    {(bill.items || []).map((item, i) => <div className="bill-row" key={i}>
      <span>{item.quantity} × {item.name}</span>
      <strong>{money(item.quantity * Number(item.unit_price ?? item.price ?? 0))}</strong>
    </div>)}
    <div className="bill-row bill-divider"><span>Food subtotal</span><span>{money(bill.subtotal)}</span></div>
    <div className="bill-row"><span>Delivery fee</span><span>{money(bill.delivery_fee)}</span></div>
    {Number(bill.platform_fee) > 0 && <div className="bill-row"><span>Platform fee</span><span>{money(bill.platform_fee)}</span></div>}
    <div className="bill-row bill-total"><strong>Total payable</strong><strong>{money(bill.total)}</strong></div>
  </section>
}
