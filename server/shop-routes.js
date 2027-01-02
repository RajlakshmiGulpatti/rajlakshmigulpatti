
import { gatewayInfo, gatewaySession, createGatewayOrder, reconcileGatewayOrder, whatsappConfigured, localDemoEnabled } from './razorpay-payments.js'

const statuses = ['Accepted', 'Preparing', 'Ready', 'Out for delivery', 'Completed', 'Cancelled']
const productFields = ['category_id', 'name', 'full_description', 'food_type', 'base_price', 'stock_quantity', 'is_available', 'is_published', 'image_url', 'variants', 'addons']
const publicShopFields = ['id', 'name', 'description', 'contact_phone', 'is_open', 'delivery_fee', 'pickup_enabled', 'delivery_enabled', 'whatsapp_number']
const pick = (obj, keys) => Object.fromEntries(keys.filter(k => obj[k] !== undefined).map(k => [k, obj[k]]))
const fail = (res, error) => res.status(400).json({ error: error.message || 'Request failed' })

export function installShopRoutes(app, db, ownerSession) {
  async function shop() {
    const { data, error } = await db.from('shops')
      .select('*').order('created_at').limit(1).single()
    if (error) throw error
    return data
  }

  async function rows(table, id) {
    const { data, error } = await db.from(table).select('*').eq('shop_id', id)
    if (error) throw error
    return data
  }

  app.get('/api/menu', async (req, res) => {
    try {
      const { data: s, error: shopError } = await db.from('shops')
        .select(publicShopFields.join(','))
        .order('created_at')
        .limit(1)
        .single()

      if (shopError) throw shopError

      const [categoryResult, productResult] = await Promise.all([
        db.from('categories')
          .select('id,name,display_order,is_active')
          .eq('shop_id', s.id)
          .eq('is_active', true)
          .order('display_order'),
        db.from('products')
          .select('id,category_id,name,full_description,food_type,base_price,stock_quantity,is_available,is_published,image_url,variants,addons')
          .eq('shop_id', s.id)
          .eq('is_published', true)
          .eq('is_available', true)
          .is('archived_at', null)
      ])

      if (categoryResult.error) throw categoryResult.error
      if (productResult.error) throw productResult.error

      const gateway = gatewayInfo()

      res.set('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120')

      res.json({
        shop: {
          ...s,
          upi_enabled: gateway.enabled,
          gateway_mode: gateway.mode,
          whatsapp_enabled: whatsappConfigured() && gateway.mode !== 'demo'
        },
        categories: categoryResult.data || [],
        products: productResult.data || []
      })
    } catch (e) {
      fail(res, e)
    }
  })

  app.get('/api/admin/menu', ownerSession, async (req, res) => {
    try {
      const s = await shop()
      const [categories, products] = await Promise.all([rows('categories', s.id), rows('products', s.id)])
      res.json({
        shop: pick(s, ['id','name','description','contact_phone','is_open','delivery_fee','pickup_enabled','delivery_enabled','upi_id','upi_payee_name','notification_email','whatsapp_number']),
        email_setup: { provider_configured: !!(process.env.RESEND_API_KEY && process.env.ORDER_EMAIL_FROM), owner_email_configured: !!s.notification_email },
        payment_setup: gatewayInfo(),
        whatsapp_setup: whatsappConfigured(),
        categories,
        products,
        orders: [...(s.order_records || [])].reverse()
      })
    } catch (e) {
      fail(res, e)
    }
  })

  app.post('/api/admin/category', ownerSession, async (req, res) => {
    try {
      const s = await shop()
      const value = pick(req.body, ['name','display_order','is_active'])
      if (!value.name?.trim()) throw new Error('Category name is required')
      const query = req.body.id
        ? db.from('categories').update(value).eq('id', req.body.id).eq('shop_id', s.id)
        : db.from('categories').insert({ ...value, shop_id: s.id })
      const { error } = await query
      if (error) throw error
      res.json({ ok: true })
    } catch (e) {
      fail(res, e)
    }
  })

  app.post('/api/admin/product', ownerSession, async (req, res) => {
    try {
      const s = await shop()
      const value = pick(req.body, productFields)
      if (!value.name?.trim() || !Number.isFinite(Number(value.base_price)) || Number(value.base_price) < 0) throw new Error('Enter a name and valid price')
      if (value.stock_quantity != null && (!Number.isInteger(Number(value.stock_quantity)) || Number(value.stock_quantity) < 0)) throw new Error('Invalid stock')
      for (const key of ['variants','addons']) {
        if (!Array.isArray(value[key]) || value[key].some(x => !x.name?.trim() || !Number.isFinite(Number(x.price)) || Number(x.price) < 0)) throw new Error('Invalid menu options')
        if (new Set(value[key].map(x => x.name)).size !== value[key].length) throw new Error('Option names must be unique')
      }
      const query = req.body.id
        ? db.from('products').update(value).eq('id', req.body.id).eq('shop_id', s.id)
        : db.from('products').insert({ ...value, shop_id: s.id })
      const { error } = await query
      if (error) throw error
      res.json({ ok: true })
    } catch (e) {
      fail(res, e)
    }
  })

  app.post('/api/admin/settings', ownerSession, async (req, res) => {
    try {
      const s = await shop()
      const value = pick(req.body, ['name','description','contact_phone','is_open','delivery_fee','pickup_enabled','delivery_enabled','upi_id','upi_payee_name','notification_email','whatsapp_number'])
      if (!value.name?.trim() || !Number.isFinite(Number(value.delivery_fee)) || Number(value.delivery_fee) < 0) throw new Error('Invalid shop settings')
      if (value.upi_id && !/^[^\s@]+@[^\s@]+$/.test(value.upi_id.trim())) throw new Error('Enter a valid UPI ID')
      if (value.upi_id) value.upi_id = value.upi_id.trim()
      if (value.notification_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.notification_email.trim())) throw new Error('Enter a valid notification email')
      if (value.notification_email) value.notification_email = value.notification_email.trim()
      if (value.whatsapp_number) {
        const digits = String(value.whatsapp_number).replace(/\D/g, '')
        if (!/^[1-9]\d{7,14}$/.test(digits)) throw new Error('Enter WhatsApp number with country code')
        value.whatsapp_number = digits
      }
      const { error } = await db.from('shops').update(value).eq('id', s.id)
      if (error) throw error
      res.json({ ok: true })
    } catch (e) {
      fail(res, e)
    }
  })

  app.post('/api/orders', async (req, res) => {
    try {
      const s = await shop()
      const { customer, phone, address, fulfillment, lines, payment = 'cash', email, whatsapp_opt_in = false } = req.body
      if (payment === 'upi' && !gatewayInfo().enabled) throw new Error('Online payment is not configured')
      const { data, error } = await db.rpc('place_food_gateway_checkout', {
        p_shop: s.id, p_customer: customer, p_phone: phone, p_address: address || '',
        p_fulfillment: fulfillment, p_lines: lines, p_payment: payment, p_email: email, p_whatsapp_opt_in: !!whatsapp_opt_in
      })
      if (error) throw error
      if (payment === 'upi') {
        try {
          const gateway = await createGatewayOrder(data.id, data.total)
          const { error: linkError } = await db.rpc('link_food_gateway', {
            p_shop: s.id, p_order: data.id, p_gateway: gateway.id, p_mode: gateway.mode
          })
          if (linkError) throw linkError
          return res.status(201).json({ ...data, gateway })
        } catch (e) {
          await db.rpc('update_food_checkout_status', { p_shop: s.id, p_order: data.id, p_status: 'Cancelled' })
          throw e
        }
      }
      res.status(201).json(data)
    } catch (e) {
      fail(res, e)
    }
  })

  app.post('/api/track', async (req, res) => {
    try {
      const s = await shop()
      const order = (s.order_records || []).find(o => o.id === req.body.id && o.phone === String(req.body.phone || '').trim())
      if (!order) return res.status(404).json({ error: 'Order not found' })
      const result = pick(order, ['id','status','created_at','subtotal','delivery_fee','platform_fee','total','items','history','fulfillment','delivery_provider','tracking_id','tracking_url','payment_method','payment_status','payment_reference','gateway_mode'])
      if (order.payment_method === 'upi' && order.payment_status === 'Pending' && order.status !== 'Cancelled') {
        Object.assign(result, pick(order, ['upi_id','payee_name']))
      }
      res.json(result)
    } catch (e) {
      fail(res, e)
    }
  })

  app.post('/api/payment-status', async (req, res) => {
    try {
      const s = await shop()
      const order = (s.order_records || []).find(o => o.id === req.body.id && o.phone === String(req.body.phone || '').trim())
      if (!order) return res.status(404).json({ error: 'Order not found' })
      await reconcileGatewayOrder(db, s.id, order)
      const { data: latest, error } = await db.from('shops').select('order_records').eq('id', s.id).single()
      if (error) throw error
      const current = latest.order_records.find(o => o.id === order.id)
      res.json({
        ...pick(current, ['id','status','payment_status','payment_reference']),
        gateway: gatewaySession(current)
      })
    } catch (e) {
      fail(res, e)
    }
  })

  app.post('/api/demo-payment', async (req, res) => {
    try {
      if (!localDemoEnabled()) return res.status(404).json({ error: 'Demo mode is unavailable' })
      const s = await shop()
      const order = (s.order_records || []).find(o => o.id === req.body.id && o.phone === String(req.body.phone || '').trim())
      if (!order || order.gateway_mode !== 'demo' || !order.gateway_order_id?.startsWith('demo_')) {
        return res.status(404).json({ error: 'Demo order not found' })
      }
      const { error } = await db.rpc('confirm_food_gateway', {
        p_shop: s.id, p_order: order.id, p_gateway: order.gateway_order_id,
        p_payment: 'demo_pay_' + order.id, p_whatsapp: false
      })
      if (error) throw error
      res.json({ id: order.id, status: 'Accepted', payment_status: 'Paid', payment_reference: 'demo_pay_' + order.id, gateway: null })
    } catch (e) {
      fail(res, e)
    }
  })

  app.post('/api/admin/order-status', ownerSession, async (req, res) => {
    try {
      if (!statuses.includes(req.body.status)) throw new Error('Invalid status')
      const s = await shop()
      const { error } = await db.rpc('update_food_checkout_status', { p_shop: s.id, p_order: req.body.id, p_status: req.body.status })
      if (error) throw error
      res.json({ ok: true })
    } catch (e) {
      fail(res, e)
    }
  })

  app.post('/api/admin/delivery-tracking', ownerSession, async (req, res) => {
    try {
      const s = await shop()
      const { id, provider, tracking_id, tracking_url } = req.body
      if (tracking_url && !/^https?:\/\//i.test(tracking_url)) throw new Error('Enter an http or https tracking link')
      const { error } = await db.rpc('set_food_delivery_tracking', {
        p_shop: s.id, p_order: id, p_provider: String(provider || '').trim(),
        p_tracking_id: String(tracking_id || '').trim(), p_tracking_url: String(tracking_url || '').trim()
      })
      if (error) throw error
      res.json({ ok: true })
    } catch (e) {
      fail(res, e)
    }
  })

  app.post('/api/admin/confirm-payment', ownerSession, async (req, res) => {
    try {
      const s = await shop()
      const order = (s.order_records || []).find(o => o.id === req.body.id)
      if (order?.gateway_order_id) throw new Error('Gateway payments are confirmed automatically')
      if (!String(req.body.reference || '').trim()) throw new Error('Enter the bank transaction reference')
      const { error } = await db.rpc('confirm_food_checkout_payment', {
        p_shop: s.id, p_order: req.body.id, p_reference: String(req.body.reference).trim()
      })
      if (error) throw error
      res.json({ ok: true })
    } catch (e) {
      fail(res, e)
    }
  })

  app.post('/api/admin/confirm-cash', ownerSession, async (req, res) => {
    try {
      const s = await shop()
      const { error } = await db.rpc('confirm_food_cash_payment', {
        p_shop: s.id, p_order: req.body.id,
        p_whatsapp: whatsappConfigured() && gatewayInfo().mode !== 'demo'
      })
      if (error) throw error
      res.json({ ok: true })
    } catch (e) {
      fail(res, e)
    }
  })
}
