
import { useEffect, useMemo, useState } from 'react'
import { useLanguage } from './i18n.jsx'
import { api, money } from './api.js'
import OrderProgress from './OrderProgress.jsx'
import FoodIllustration from './FoodIllustration.jsx'
import UpiPayment from './UpiPayment.jsx'
import GatewayPayment from './GatewayPayment.jsx'
import OrderBill from './OrderBill.jsx'

const labels = {
  en: ['Menu','Cart','Add to cart','Checkout','Track order','Quantity','Name','Phone','Address','Pickup','Delivery','Place order','Total','Search','Remove'],
  hi: ['मेन्यू','कार्ट','कार्ट में जोड़ें','चेकआउट','ऑर्डर ट्रैक करें','मात्रा','नाम','फोन','पता','पिकअप','डिलीवरी','ऑर्डर करें','कुल','खोजें','हटाएं'],
  mr: ['मेनू','कार्ट','कार्टमध्ये जोडा','चेकआउट','ऑर्डर ट्रॅक करा','प्रमाण','नाव','फोन','पत्ता','पिकअप','डिलिव्हरी','ऑर्डर द्या','एकूण','शोधा','काढा'],
  gu: ['મેનુ','કાર્ટ','કાર્ટમાં ઉમેરો','ચેકઆઉટ','ઓર્ડર ટ્રેક કરો','જથ્થો','નામ','ફોન','સરનામું','પિકઅપ','ડિલિવરી','ઓર્ડર આપો','કુલ','શોધો','દૂર કરો'],
  bn: ['মেনু','কার্ট','কার্টে যোগ করুন','চেকআউট','অর্ডার ট্র্যাক করুন','পরিমাণ','নাম','ফোন','ঠিকানা','পিকআপ','ডেলিভারি','অর্ডার দিন','মোট','খুঁজুন','সরান'],
  ta: ['மெனு','கூடை','கூடையில் சேர்','செக்அவுட்','ஆர்டரைப் பின்தொடர்','அளவு','பெயர்','தொலைபேசி','முகவரி','பெறுதல்','டெலிவரி','ஆர்டர் செய்','மொத்தம்','தேடு','நீக்கு'],
  te: ['మెనూ','కార్ట్','కార్ట్‌లో చేర్చండి','చెక్‌అవుట్','ఆర్డర్ ట్రాక్ చేయండి','పరిమాణం','పేరు','ఫోన్','చిరునామా','పికప్','డెలివరీ','ఆర్డర్ చేయండి','మొత్తం','వెతకండి','తొలగించండి'],
  kn: ['ಮೆನು','ಕಾರ್ಟ್','ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಿ','ಚೆಕ್‌ಔಟ್','ಆರ್ಡರ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ','ಪ್ರಮಾಣ','ಹೆಸರು','ಫೋನ್','ವಿಳಾಸ','ಪಿಕಪ್','ಡೆಲಿವರಿ','ಆರ್ಡರ್ ಮಾಡಿ','ಒಟ್ಟು','ಹುಡುಕಿ','ತೆಗೆದುಹಾಕಿ']
}

const keys = ['menu','cart','add','checkout','track','quantity','name','phone','address','pickup','delivery','place','total','search','remove']

export default function Home() {
  const { t, picker, lang } = useLanguage()
  const l = key => (labels[lang] || labels.en)[keys.indexOf(key)] || key

  // const [menu, setMenu] = useState(null)
    const [menu, setMenu] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('menu-cache'))
    } catch {
      return null
    }
  })
  const [error, setError] = useState('')
  const [view, setView] = useState('menu')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [selected, setSelected] = useState(null)
  const [variant, setVariant] = useState('')
  const [addons, setAddons] = useState([])
  const [quantity, setQuantity] = useState(1)
  const [cart, setCart] = useState([])
  const [fulfillment, setFulfillment] = useState('pickup')
  const [payment, setPayment] = useState('cash')
  const [confirmation, setConfirmation] = useState(null)
  const [tracking, setTracking] = useState(null)
  const [trackDetails, setTrackDetails] = useState(null)
  const [busy, setBusy] = useState(false)

  async function load() {
    try {
            const data = await Promise.race([
        api('/api/menu'),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Unable to load the menu. Please try again.')), 15000))
      ])
      setMenu(data)
      setError('')
      try {
        localStorage.setItem('menu-cache', JSON.stringify(data))
      } catch {}
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => {
    load()
  }, [])

  useEffect(() => {
    if (view !== 'track' || !trackDetails) return

    const timer = setInterval(() => {
      api('/api/track', trackDetails).then(setTracking).catch(() => {})
    }, 15000)

    return () => clearInterval(timer)
  }, [view, trackDetails])

  useEffect(() => {
    if (view !== 'confirmed' || confirmation?.payment_method !== 'upi') return

    const timer = setInterval(() => {
      api('/api/track', {
        id: confirmation.id,
        phone: confirmation.phone
      }).then(result => {
        setConfirmation(old => old && old.id === result.id
          ? {
              ...old,
              payment_status: result.payment_status,
              payment_reference: result.payment_reference,
              status: result.status
            }
          : old)
      }).catch(() => {})
    }, 15000)

    return () => clearInterval(timer)
  }, [view, confirmation?.id, confirmation?.phone, confirmation?.payment_method])

  const unitPrice = (p, v, a) =>
    Number(p.base_price) +
    Number(p.variants?.find(x => x.name === v)?.price || 0) +
    (p.addons || [])
      .filter(x => a.includes(x.name))
      .reduce((n, x) => n + Number(x.price), 0)

  const subtotal = cart.reduce((n, x) => n + x.price * x.quantity, 0)
  const fee = fulfillment === 'delivery' ? Number(menu?.shop.delivery_fee || 0) : 0
  // Same rule as the server (14_platform_fee.sql): Rs 1, plus 2% + GST when paying online
  const beforeFee = subtotal + fee
  const grandTotal = payment === 'upi' && menu?.shop.upi_enabled ? Math.ceil((beforeFee + 1) / 0.9764 - 1e-9) : beforeFee + 1
  const platformFee = grandTotal - beforeFee

  const categoryNames = useMemo(() => {
    return new Map((menu?.categories || []).map(c => [c.id, c.name]))
  }, [menu?.categories])

  const products = useMemo(() => {
    const query = search.trim().toLowerCase()

    return (menu?.products || []).filter(p =>
      (!category || p.category_id === category) &&
      (!query || p.name.toLowerCase().includes(query))
    )
  }, [menu?.products, category, search])

  function openProduct(p) {
    setSelected(p)
    setVariant(p.variants?.[0]?.name || '')
    setAddons([])
    setQuantity(1)
    setError('')
  }

  function add() {
    const key = JSON.stringify([selected.id, variant, [...addons].sort()])
    const count = cart
      .filter(x => x.product_id === selected.id)
      .reduce((n, x) => n + x.quantity, 0)

    if (selected.stock_quantity != null && count + quantity > selected.stock_quantity) {
      return setError('Not enough stock')
    }

    const line = {
      key,
      product_id: selected.id,
      name: selected.name,
      variant,
      addons,
      price: unitPrice(selected, variant, addons),
      quantity
    }

    setCart(old =>
      old.some(x => x.key === key)
        ? old.map(x => x.key === key ? { ...x, quantity: x.quantity + quantity } : x)
        : [...old, line]
    )

    setSelected(null)
    setError('')
  }

  function changeQuantity(key, amount) {
    setCart(old =>
      old
        .map(x => x.key === key ? { ...x, quantity: x.quantity + amount } : x)
        .filter(x => x.quantity > 0)
    )
  }

  async function place(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)

    setBusy(true)
    setError('')

    try {
      const result = await api('/api/orders', {
        customer: f.get('name'),
        phone: f.get('phone'),
        email: f.get('email'),
        address: f.get('address'),
        fulfillment,
        payment,
        whatsapp_opt_in: f.get('whatsapp_opt_in') === 'on',
        lines: cart.map(({ product_id, quantity, variant, addons }) => ({
          product_id,
          quantity,
          variant,
          addons
        }))
      })

      setConfirmation({ ...result, phone: f.get('phone') })
      setCart([])
      setView('confirmed')
      load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function track(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const details = {
      id: f.get('id'),
      phone: f.get('phone')
    }

    try {
      setTracking(await api('/api/track', details))
      setTrackDetails(details)
      setError('')
    } catch (err) {
      setTracking(null)
      setTrackDetails(null)
      setError(err.message)
    }
  }

  function go(v) {
    setView(v)
    setSelected(null)
    setError('')
    setTracking(null)
    setTrackDetails(null)
  }

  return <>
    <header className="shop-header">
      <div className="shop-intro">
        <span className="eyebrow brand-eyebrow">
          <img src="/rajlakshmi-mark.svg" alt="" />
          Gulpatti · Online shop
        </span>
        <h1>{menu?.shop.name || 'Rajlakshmi Gulpatti'}</h1>
        <p>{menu?.shop.description}</p>
        {menu && (
          <span className="shop-open">
            {t(menu.shop.is_open ? 'open' : 'closed')}
          </span>
        )}
      </div>
      <FoodIllustration />
      {picker}
    </header>

    <nav className="shop-nav">
      <button
        className={view === 'menu' ? 'active' : ''}
        onClick={() => go('menu')}
      >
        {l('menu')}
      </button>

      <button
        className={view === 'cart' || view === 'checkout' ? 'active' : ''}
        onClick={() => go('cart')}
      >
        {l('cart')} ({cart.reduce((n, x) => n + x.quantity, 0)})
      </button>

      <button
        className={view === 'track' ? 'active' : ''}
        onClick={() => go('track')}
      >
        {l('track')}
      </button>
    </nav>

    <main className="wide">
      {error && <p role="alert" className="error">{error}</p>}

      {!menu && !error && <p>{t('loading')}</p>}

      {!menu && error && (
        <button onClick={load}>Try again</button>
      )}

      {menu && view === 'menu' && <>
        <div className="section-heading">
          <h2>{l('menu')}</h2>
          <span className="badge">
            {t(menu.shop.is_open ? 'open' : 'closed')}
          </span>
        </div>

        <input
          className="search"
          placeholder={l('search')}
          value={search}
          onChange={e => setSearch(e.target.value)}
        />

        <div className="chips">
          <button
            className={!category ? 'active' : ''}
            onClick={() => setCategory('')}
          >
            All
          </button>

          {menu.categories.map(c => (
            <button
              className={category === c.id ? 'active' : ''}
              key={c.id}
              onClick={() => setCategory(c.id)}
            >
              {c.name}
            </button>
          ))}
        </div>

        {!products.length && <p>No menu items available yet.</p>}

        <div className="product-grid">
          {products.map((p, index) => (
            <article className="card" key={p.id}>
              {p.image_url && (
                <img
                  className="product-image"
                  src={p.image_url}
                  alt={p.name}
                  loading={index === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  fetchPriority={index === 0 ? 'high' : 'auto'}
                />
              )}

              <div className="card-body">
                <small>
                  {categoryNames.get(p.category_id) || 'Menu'}
                  {p.food_type && ' · ' + p.food_type}
                </small>

                <h3>{p.name}</h3>
                <p>{p.full_description}</p>
                <strong>{money(p.base_price)}</strong>

                <button
                  disabled={!menu.shop.is_open || p.stock_quantity === 0}
                  onClick={() => openProduct(p)}
                >
                  {p.stock_quantity === 0 ? 'Sold out' : l('add')}
                </button>
              </div>
            </article>
          ))}
        </div>
      </>}

      {selected && (
        <div className="overlay" onClick={() => setSelected(null)}>
          <section
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label={selected.name}
            onClick={e => e.stopPropagation()}
          >
            <button
              className="secondary close"
              onClick={() => setSelected(null)}
            >
              ×
            </button>

            <h2>{selected.name}</h2>
            <p>{selected.full_description}</p>

            {!!selected.variants?.length && (
              <label>
                Size / variant
                <select
                  value={variant}
                  onChange={e => setVariant(e.target.value)}
                >
                  {selected.variants.map(v => (
                    <option key={v.name} value={v.name}>
                      {v.name} (+{money(v.price)})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {selected.addons?.map(a => (
              <label className="check" key={a.name}>
                <input
                  type="checkbox"
                  checked={addons.includes(a.name)}
                  onChange={e =>
                    setAddons(old =>
                      e.target.checked
                        ? [...old, a.name]
                        : old.filter(x => x !== a.name)
                    )
                  }
                />
                {a.name} +{money(a.price)}
              </label>
            ))}

            <label>
              {l('quantity')}
              <input
                type="number"
                min="1"
                max="99"
                value={quantity}
                onChange={e =>
                  setQuantity(Math.min(99, Math.max(1, Number(e.target.value) || 1)))
                }
              />
            </label>

            <button onClick={add}>
              {l('add')} · {money(unitPrice(selected, variant, addons) * quantity)}
            </button>
          </section>
        </div>
      )}

      {view === 'cart' && (
        <section className="panel">
          <h2>{l('cart')}</h2>

          {!cart.length && <p>Your cart is empty.</p>}

          {cart.map(x => (
            <div className="line" key={x.key}>
              <div>
                <strong>{x.name}</strong>
                <small>{[x.variant, ...x.addons].filter(Boolean).join(', ')}</small>
              </div>

              <div className="stepper">
                <button
                  className="secondary"
                  onClick={() => changeQuantity(x.key, -1)}
                >
                  −
                </button>
                {x.quantity}
                <button
                  className="secondary"
                  onClick={() => changeQuantity(x.key, 1)}
                >
                  +
                </button>
              </div>

              <strong>{money(x.price * x.quantity)}</strong>
            </div>
          ))}

          <h3>{l('total')}: {money(subtotal)}</h3>

          <button
            disabled={!cart.length}
            onClick={() => {
              setFulfillment(menu?.shop.pickup_enabled ? 'pickup' : 'delivery')
              go('checkout')
            }}
          >
            {l('checkout')}
          </button>
        </section>
      )}

      {view === 'checkout' && (
        <form className="panel form" onSubmit={place}>
          <h2>{l('checkout')}</h2>

          <label>
            {l('name')}
            <input name="name" required />
          </label>

          <label>
            {l('phone')}
            <input name="phone" type="tel" required />
          </label>

          <label>
            Email for order updates
            <input name="email" type="email" autoComplete="email" required />
          </label>

          <label>
            Order type
            <select
              value={fulfillment}
              onChange={e => setFulfillment(e.target.value)}
            >
              {menu?.shop.pickup_enabled && (
                <option value="pickup">{l('pickup')}</option>
              )}
              {menu?.shop.delivery_enabled && (
                <option value="delivery">{l('delivery')}</option>
              )}
            </select>
          </label>

          {fulfillment === 'delivery' && (
            <label>
              {l('address')}
              <textarea name="address" required />
            </label>
          )}

          <fieldset className="payment-options">
            <legend>Payment method</legend>

            <label className={'payment-choice ' + (payment === 'cash' || !menu?.shop.upi_enabled ? 'chosen' : '')}>
              <input
                type="radio"
                name="payment"
                checked={payment === 'cash' || !menu?.shop.upi_enabled}
                onChange={() => setPayment('cash')}
              />
              <span>
                <strong>
                  Cash on {fulfillment === 'pickup' ? 'pickup' : 'delivery'}
                </strong>
                <small>Pay when you receive your order</small>
              </span>
            </label>

            <label className={'payment-choice ' + (payment === 'upi' && menu?.shop.upi_enabled ? 'chosen' : '') + (!menu?.shop.upi_enabled ? ' unavailable' : '')}>
              <input
                type="radio"
                name="payment"
                disabled={!menu?.shop.upi_enabled}
                checked={payment === 'upi' && !!menu?.shop.upi_enabled}
                onChange={() => setPayment('upi')}
              />
              <span>
                <strong>Online payment / UPI</strong>
                <small>
                  {menu?.shop.gateway_mode === 'demo'
                    ? 'Local demo · no real payment'
                    : menu?.shop.upi_enabled
                      ? 'Razorpay Checkout · UPI apps or QR'
                      : 'Currently unavailable'}
                </small>
              </span>
            </label>
          </fieldset>

          {menu?.shop.whatsapp_enabled && (
            <label className="check">
              <input type="checkbox" name="whatsapp_opt_in" />
              Send order updates to my phone on WhatsApp
            </label>
          )}

          {['test', 'demo'].includes(menu?.shop.gateway_mode) && payment === 'upi' && (
            <p className="notice">
              Demo / Test Mode · No real money will be charged.
            </p>
          )}

          <OrderBill
            estimated
            bill={{
              items: cart,
              subtotal,
              delivery_fee: fee,
              platform_fee: platformFee,
              total: grandTotal
            }}
          />

          <h3>{l('total')}: {money(grandTotal)}</h3>

          <button disabled={busy || !cart.length || !menu?.shop.is_open}>
            {busy ? 'Placing…' : l('place')}
          </button>
        </form>
      )}

      {view === 'confirmed' && confirmation && (
        <section className="panel">
          <h2>
            {confirmation.status === 'Cancelled'
              ? 'Order cancelled'
              : confirmation.payment_method === 'upi' && confirmation.payment_status !== 'Paid'
                ? 'Awaiting payment'
                : 'Order placed'}
          </h2>

          <p>Order reference</p>
          <code>{confirmation.id}</code>

          <OrderBill bill={confirmation.bill} />

          {confirmation.payment_method === 'upi' &&
            confirmation.payment_status !== 'Paid' &&
            confirmation.status !== 'Cancelled' &&
            confirmation.gateway && (
              <GatewayPayment
                id={confirmation.id}
                phone={confirmation.phone}
                gateway={confirmation.gateway}
                shopName={menu?.shop.name}
                onUpdate={result =>
                  setConfirmation(old => old ? { ...old, ...result } : old)
                }
              />
            )}

          {confirmation.payment_status === 'Paid' && (
            <p className="notice">
              Payment confirmed · {confirmation.payment_reference}
            </p>
          )}

          {!(confirmation.payment_method === 'upi' && confirmation.payment_status !== 'Paid') && <>
          <p>Save this ID to track your order.</p>

          <button onClick={() => {
            go('track')
            setTracking(null)
          }}>
            {l('track')}
          </button>
          </>}
        </section>
      )}

      {view === 'track' && (
        <section className="panel">
          <form className="form" onSubmit={track}>
            <h2>{l('track')}</h2>

            <label>
              Order ID
              <input name="id" defaultValue={confirmation?.id || ''} required />
            </label>

            <label>
              {l('phone')}
              <input
                name="phone"
                defaultValue={confirmation?.phone || ''}
                type="tel"
                required
              />
            </label>

            <button>{l('track')}</button>
          </form>

          {tracking && <>
            <OrderProgress order={tracking} />
            <OrderBill bill={tracking} />

            {tracking.payment_method === 'upi' && (
              <p>UPI payment · {tracking.payment_status || 'Pending'}</p>
            )}

            {tracking.payment_reference && (
              <p>Transaction reference · {tracking.payment_reference}</p>
            )}

            {tracking.payment_method === 'upi' &&
              tracking.payment_status === 'Pending' &&
              tracking.gateway_mode && (
                <GatewayPayment
                  id={tracking.id}
                  phone={trackDetails?.phone}
                  shopName={menu?.shop.name}
                  onUpdate={result =>
                    setTracking(old => old ? { ...old, ...result } : old)
                  }
                />
              )}

            {tracking.payment_method === 'upi' &&
              tracking.payment_status === 'Pending' &&
              tracking.upi_id &&
              !tracking.gateway_mode && (
                <UpiPayment order={tracking} />
              )}

            <strong>{l('total')}: {money(tracking.total)}</strong>
          </>}
        </section>
      )}
    </main>
        <footer style={{ marginTop: 48, padding: '32px 20px 20px', background: '#1f2937', color: '#d1d5db' }}>
      <div style={{ maxWidth: 1000, margin: '0 auto', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 24, textAlign: 'left' }}>
        <div>
          <h3 style={{ margin: 0, color: '#fff' }}>{menu?.shop.name || 'Rajlakshmi Gulpatti'}</h3>
          <p style={{ margin: '8px 0 0' }}>Online food ordering</p>
        </div>
        <div>
          <h4 style={{ margin: 0, color: '#fff' }}>Customer Support</h4>
          <p style={{ margin: '8px 0 0' }}>
            <a href="tel:+917057535411" style={{ color: '#fbbf24', textDecoration: 'none' }}>+91 70575 35411</a>
          </p>
        </div>
      </div>
      <p style={{ maxWidth: 1000, margin: '24px auto 0', paddingTop: 16, borderTop: '1px solid #374151', textAlign: 'center', fontSize: 13 }}>
        © {new Date().getFullYear()} {menu?.shop.name || 'Rajlakshmi Gulpatti'}. All rights reserved.
      </p>
    </footer>
  </>
}
