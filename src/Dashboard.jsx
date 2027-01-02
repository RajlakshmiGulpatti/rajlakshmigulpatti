import { useEffect, useRef, useState } from 'react'
import { api, money } from './api.js'
import OrderProgress from './OrderProgress.jsx'
import DeliveryTracking from './DeliveryTracking.jsx'
import PaymentStatus from './PaymentStatus.jsx'

const emptyProduct = () => ({ name: '', full_description: '', category_id: '', food_type: 'Veg', base_price: '', stock_quantity: '', is_available: true, is_published: false, image_url: '', variants: [], addons: [] })
const nextStatuses = {
  'Awaiting payment': ['Cancelled'],
  Placed: ['Accepted','Cancelled'], Accepted: ['Preparing','Cancelled'],
  Preparing: ['Ready','Out for delivery','Cancelled'], Ready: ['Completed'], 'Out for delivery': ['Completed']
}
const groupOf = o => ['Completed','Cancelled'].includes(o.status) ? o.status : 'Pending'
async function readPhoto(file) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.78)
}

export default function Dashboard() {
  const [data, setData] = useState(null)
  const [tab, setTab] = useState('Orders')
  const [view, setView] = useState('Latest')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [product, setProduct] = useState(null)
  const [category, setCategory] = useState(null)
  const [settings, setSettings] = useState(null)
  const [busy, setBusy] = useState(false)
  const seen = useRef(null)
  const [saving, setSaving] = useState([])
  const changes = useRef({ count: 0, pending: 0 })
  async function refresh() {
    const stamp = changes.current.count
    try {
      const result = await api('/api/admin/menu')
      // Ignore data requested before the latest status change
      if (changes.current.pending || stamp !== changes.current.count) return
      const ids = new Set(result.orders.map(o => o.id))
      if (seen.current && [...ids].some(id => !seen.current.has(id))) setNotice('New order received')
      seen.current = ids; setData(result); setError('')
    } catch (e) { setError(e.message) }
  }
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 15000)
    return () => clearInterval(timer)
  }, [])
  async function save(path, value, close) {
    setBusy(true); setError(''); setNotice('')
    try { await api('/api/admin/' + path, value); close?.(); setNotice('Saved'); await refresh() }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  // Show the new status at once, then save it in the background
  async function setStatus(order, status) {
    const apply = value => setData(old => ({ ...old, orders: old.orders.map(x => x.id === order.id ? { ...x, status: value } : x) }))
    changes.current.count++; changes.current.pending++
    setSaving(ids => [...ids, order.id]); setError(''); apply(status)
    let failure = ''
    try { await api('/api/admin/order-status', { id: order.id, status }) }
    catch (e) { failure = e.message; apply(order.status) }
    changes.current.pending--
    setSaving(ids => ids.filter(id => id !== order.id))
    await refresh()
    if (failure) setError(failure)
  }
  function editProduct(p) {
    setProduct(p ? { ...p, stock_quantity: p.stock_quantity ?? '', category_id: p.category_id || '' } : emptyProduct())
    setTab('Products')
  }
  function patchProduct(key, value) { setProduct(old => ({ ...old, [key]: value })) }
  function option(key, index, field, value) {
    patchProduct(key, product[key].map((x,i) => i === index ? { ...x, [field]: value } : x))
  }
  function submitProduct(e) {
    e.preventDefault()
    save('product', { ...product, category_id: product.category_id || null,
      base_price: Number(product.base_price), stock_quantity: product.stock_quantity === '' ? null : Number(product.stock_quantity),
      variants: product.variants.map(x => ({ name: x.name.trim(), price: Number(x.price) })),
      addons: product.addons.map(x => ({ name: x.name.trim(), price: Number(x.price) })) }, () => setProduct(null))
  }
  if (!data) return <section className="panel"><p>{error || 'Loading dashboard…'}</p><button onClick={refresh}>Refresh</button></section>
  // The server sends the newest orders first
  const shown = view === 'Latest' ? data.orders.slice(0, 5) : data.orders.filter(o => groupOf(o) === view)
  return <section className="dashboard">
    <div className="section-heading"><h2>Dashboard</h2><button className="secondary" onClick={refresh}>Refresh</button></div>
    {data.payment_setup && <div className="setup-note"><strong>Online payments · {data.payment_setup.enabled ? data.payment_setup.mode + ' mode' : 'Setup required'}</strong>
      <p>Automatic WhatsApp · {data.whatsapp_setup ? 'Configured for live payments' : 'Setup required'}. See PAYMENTS_SETUP.md for the provider setup.</p></div>}
    {data.email_setup && (!data.email_setup.provider_configured || !data.email_setup.owner_email_configured) &&
      <div className="setup-note"><strong>Email setup incomplete</strong>
        <p>{!data.email_setup.provider_configured ? 'Resend and the sender address need to be configured in the project.' : 'Add the owner notification email in Shop settings.'}</p>
        <button className="secondary" onClick={() => setTab('Shop settings')}>Open shop settings</button>
      </div>}
    <div className="stats"><div><small>New orders</small><strong>{data.orders.filter(o => ['Placed','Accepted'].includes(o.status)).length}</strong></div>
      <div><small>Menu items</small><strong>{data.products.length}</strong></div>
      <div><small>Completed</small><strong>{data.orders.filter(o => o.status === 'Completed').length}</strong></div></div>
    {notice && <p className="notice" role="status">{notice} <button className="secondary" onClick={() => setNotice('')}>Dismiss</button></p>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="chips">{['Orders','Products','Categories','Shop settings'].map(x => <button key={x} className={tab === x ? 'active' : ''} onClick={() => { setTab(x); setError('') }}>{x}</button>)}</div>
    {tab === 'Orders' && <section><h3>Orders</h3>
      <div className="chips">{['Pending','Completed','Cancelled'].map(x => <button key={x} className={view === x ? 'active' : ''} onClick={() => setView(view === x ? 'Latest' : x)}>{x} ({data.orders.filter(o => groupOf(o) === x).length})</button>)}</div>
      <h4>{view === 'Latest' ? 'Latest 5 orders' : view + ' orders'}</h4>
      {!shown.length && <p>No orders yet.</p>}
      {shown.map(o => <article className="panel order" key={o.id}>
        <div className="section-heading"><strong>#{o.id.slice(0,8)}</strong><span className="badge">{o.status}</span></div>
        <small>{new Date(o.created_at).toLocaleString()} · {o.fulfillment}</small>
        <p><b>{o.customer_name}</b> · {o.phone}{o.address && <><br />{o.address}</>}</p>
        {o.items.map((x,i) => <div className="line" key={i}><span>{x.quantity} × {x.name}
          <small>{[x.variant?.name,...x.addons].filter(Boolean).join(', ')}</small></span><b>{money(x.unit_price*x.quantity)}</b></div>)}
        <p>Delivery {money(o.delivery_fee)} · Platform fee {money(o.platform_fee || 0)} · <b>Total {money(o.total)}</b> · {o.payment_method === 'upi' ? 'UPI' : 'Cash'}</p>
        <PaymentStatus order={o} busy={busy} onSave={(value, close) => save(value.cash ? 'confirm-cash' : 'confirm-payment',value,close)} />
        {o.fulfillment === 'delivery' && <DeliveryTracking order={o} busy={busy}
          onSave={(value, close) => save('delivery-tracking', value, close)} />}
        <details className="order-history"><summary>View order progress</summary><OrderProgress order={o} /></details>
        {o.status === 'Out for delivery' && <p className="notice">Once the partner confirms delivery, mark this order Completed.</p>}
        {o.status === 'Ready' && <p className="notice">Once the customer collects the order, mark it Completed.</p>}
        <div className="actions">{(nextStatuses[o.status] || []).filter(s => !(s === 'Ready' && o.fulfillment === 'delivery') && !(s === 'Out for delivery' && o.fulfillment === 'pickup')).map(s =>
          <button key={s} disabled={saving.includes(o.id)} className={s === 'Cancelled' ? 'danger' : ''} onClick={() => setStatus(o, s)}>{s}</button>)}</div>
      </article>)}</section>}
    {tab === 'Categories' && <section><div className="section-heading"><h3>Categories</h3><button onClick={() => setCategory({ name: '', display_order: 0, is_active: true })}>Add category</button></div>
      {category && <form className="panel form" onSubmit={e => { e.preventDefault(); save('category',category,() => setCategory(null)) }}>
        <label>Name<input required value={category.name} onChange={e => setCategory({ ...category, name: e.target.value })} /></label>
        <label>Display order<input type="number" value={category.display_order} onChange={e => setCategory({ ...category, display_order: Number(e.target.value) })} /></label>
        <label className="check"><input type="checkbox" checked={category.is_active} onChange={e => setCategory({ ...category, is_active: e.target.checked })} />Active</label>
        <div className="actions"><button disabled={busy}>Save</button><button type="button" className="secondary" onClick={() => setCategory(null)}>Cancel</button></div>
      </form>}
      {data.categories.map(c => <div className="line panel" key={c.id}><span>{c.name} {!c.is_active && '(Hidden)'}</span><button className="secondary" onClick={() => setCategory(c)}>Edit</button></div>)}
    </section>}
    {tab === 'Products' && <section><div className="section-heading"><h3>Products</h3><button onClick={() => editProduct(null)}>Add product</button></div>
      {product && <form className="panel form" onSubmit={submitProduct}>
        <h3>{product.id ? 'Edit product' : 'New product'}</h3>
        <label>Name<input required value={product.name} onChange={e => patchProduct('name',e.target.value)} /></label>
        <label>Category<select value={product.category_id} onChange={e => patchProduct('category_id',e.target.value)}><option value="">Uncategorized</option>
          {data.categories.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
        <label>Description<textarea value={product.full_description || ''} onChange={e => patchProduct('full_description',e.target.value)} /></label>
        <label>Food type<select value={product.food_type || 'Veg'} onChange={e => patchProduct('food_type',e.target.value)}>{['Veg','Non-veg','Egg','Other'].map(x => <option key={x}>{x}</option>)}</select></label>
        <label>Base price (₹)<input type="number" min="0" step="0.01" required value={product.base_price} onChange={e => patchProduct('base_price',e.target.value)} /></label>
        <label>Stock quantity (blank for unlimited)<input type="number" min="0" step="1" value={product.stock_quantity} onChange={e => patchProduct('stock_quantity',e.target.value)} /></label>
        <label>Product photo<input type="file" accept="image/*" onChange={async e => {
          const file = e.target.files?.[0]; if (!file) return
          try { patchProduct('image_url',await readPhoto(file)) } catch { setError('Could not read photo') }
        }} /></label>
        {product.image_url && <div><img className="preview" src={product.image_url} alt="Product preview" /><button type="button" className="secondary" onClick={() => patchProduct('image_url','')}>Remove photo</button></div>}
        {['variants','addons'].map(key => <fieldset key={key}><legend>{key === 'variants' ? 'Variants' : 'Add-ons'} · extra price</legend>
          {product[key].map((x,i) => <div className="option-row" key={i}>
            <input placeholder="Name" required value={x.name} onChange={e => option(key,i,'name',e.target.value)} />
            <input type="number" placeholder="Price" min="0" step="0.01" required value={x.price} onChange={e => option(key,i,'price',e.target.value)} />
            <button type="button" className="secondary" onClick={() => patchProduct(key,product[key].filter((_,j) => i !== j))}>Remove</button>
          </div>)}
          <button type="button" className="secondary" onClick={() => patchProduct(key,[...product[key],{ name: '', price: '' }])}>Add option</button>
        </fieldset>)}
        {['is_available','is_published'].map(key => <label className="check" key={key}><input type="checkbox" checked={product[key]} onChange={e => patchProduct(key,e.target.checked)} />{key === 'is_available' ? 'Available' : 'Published on menu'}</label>)}
        <div className="actions"><button disabled={busy}>Save product</button><button type="button" className="secondary" onClick={() => setProduct(null)}>Cancel</button></div>
      </form>}
      <div className="product-grid">{data.products.map(p => <article className="card" key={p.id}>{p.image_url && <img className="product-image" src={p.image_url} alt="" />}
        <div className="card-body"><h3>{p.name}</h3><p>{money(p.base_price)} · {p.is_published ? 'Published' : 'Draft'} · {p.is_available ? 'Available' : 'Hidden'}</p>
          <button className="secondary" onClick={() => editProduct(p)}>Edit</button></div></article>)}</div>
    </section>}
    {tab === 'Shop settings' && <section><h3>Shop settings</h3>
      <form className="panel form" key={data.shop.id} onSubmit={e => { e.preventDefault(); save('settings',settings || data.shop,() => setSettings(null)) }}>
        {['name','description','contact_phone','delivery_fee','upi_id','upi_payee_name','notification_email','whatsapp_number'].map(key => <label key={key}>{({ name: 'Shop name', description: 'Description', contact_phone: 'Contact phone', delivery_fee: 'Delivery fee (₹)', upi_id: 'UPI ID (leave blank to disable UPI)', upi_payee_name: 'UPI payee name', notification_email: 'Owner order notification email', whatsapp_number: 'WhatsApp Business number with country code' })[key]}
          <input required={key === 'name' || key === 'delivery_fee'} type={key === 'delivery_fee' ? 'number' : key === 'notification_email' ? 'email' : 'text'} min={key === 'delivery_fee' ? 0 : undefined} step={key === 'delivery_fee' ? '0.01' : undefined}
            value={(settings || data.shop)[key] ?? ''} onChange={e => setSettings({ ...(settings || data.shop), [key]: key === 'delivery_fee' ? Number(e.target.value) : e.target.value })} /></label>)}
        {['is_open','pickup_enabled','delivery_enabled'].map(key => <label className="check" key={key}><input type="checkbox" checked={!!(settings || data.shop)[key]}
          onChange={e => setSettings({ ...(settings || data.shop), [key]: e.target.checked })} />{({ is_open: 'Shop open', pickup_enabled: 'Pickup enabled', delivery_enabled: 'Delivery enabled' })[key]}</label>)}
        <button disabled={busy}>Save settings</button>
      </form></section>}
  </section>
}
