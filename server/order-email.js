const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const rupees = n => '₹' + Number(n || 0).toFixed(2)

export function formatOrderEmail(job, from, ownerEmail) {
  const o = job.order
  const items = (o.items || []).map(x => {
    const extras = [x.variant?.name, ...(x.addons || [])].filter(Boolean).join(', ')
    return `${x.quantity} × ${x.name}${extras ? ' (' + extras + ')' : ''} — ${rupees(x.quantity*x.unit_price)}`
  }).join('\n')
  const owner = job.kind.startsWith('owner_')
  const paid = job.kind.endsWith('_paid')
  const payment = o.payment_method === 'upi' ? (o.payment_status === 'Paid' ? 'Paid online' : 'Pending') : 'Cash on ' + o.fulfillment
  const subject = (o.gateway_mode === 'demo' ? '[DEMO] ' : o.gateway_mode === 'test' ? '[TEST] ' : '') + (owner
    ? `${paid ? 'Payment confirmed' : o.status === 'Awaiting payment' ? 'Payment pending' : 'New order'} · ${job.shop_name} · #${o.id.slice(0,8)}`
    : `${paid ? 'Order confirmed' : 'Order received'} · ${job.shop_name} · #${o.id.slice(0,8)}`)
  const text = owner
    ? `Hello,\n\n${paid ? 'Payment has been marked received for an order.' : 'A new order has arrived. Please review it in your owner dashboard.'}\n\nOrder ID: ${o.id}\nCustomer: ${o.customer_name}\nPhone: ${o.phone}\nType: ${o.fulfillment}\nAddress: ${o.address || 'Pickup'}\nPayment: ${payment}\nStatus: ${o.status}\n\nItems\n${items}\n\nTotal: ${rupees(o.total)}\n\n${job.shop_name}`
    : `Hello ${o.customer_name},\n\nThank you for ordering from ${job.shop_name}. ${paid ? 'Your payment was received and your order is confirmed.' : 'We have received your order.'}\n\nOrder ID: ${o.id}\n\nYour items\n${items}\n\nTotal: ${rupees(o.total)}\nOrder type: ${o.fulfillment}\nPayment: ${payment}\n\nYou can check your order using the Track order page and your order ID and phone number.\n\nThank you,\n${job.shop_name}`
  return { from, to: [job.recipient], subject,
    ...(job.kind === 'customer_paid' && ownerEmail && ownerEmail !== job.recipient ? { bcc: [ownerEmail] } : {}),
    text: (['test','demo'].includes(o.gateway_mode) ? 'TEST ORDER — no real payment was taken.\n\n' : '') + text }
}

export function startOrderEmailWorker(db, { manual = false } = {}) {
  const { RESEND_API_KEY, ORDER_EMAIL_FROM } = process.env
  if (!RESEND_API_KEY || !ORDER_EMAIL_FROM) {
    console.log('Order emails are waiting for RESEND_API_KEY and ORDER_EMAIL_FROM in .env.')
    return
  }
  let running = false
  async function run() {
    if (running) return
    running = true
    try {
      const { data: shop, error: shopError } = await db.from('shops').select('id,notification_email').order('created_at').limit(1).single()
      if (shopError) throw shopError
      const { data: jobs, error } = await db.rpc('claim_food_emails', { p_shop: shop.id })
      if (error) throw error
      for (const job of jobs || []) {
        let sent = false
        try {
          const message = formatOrderEmail(job, ORDER_EMAIL_FROM, shop.notification_email)
          // Resend's test sender delivers only to the account owner's own address.
          if (ORDER_EMAIL_FROM.includes('@resend.dev') && shop.notification_email) {
            message.to = [shop.notification_email]
            delete message.bcc
          }
          const response = await fetch('https://api.resend.com/emails', {
            method: 'POST', signal: AbortSignal.timeout(15000),
            headers: { Authorization: 'Bearer ' + RESEND_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': 'food-order/v2/' + job.id },
            body: JSON.stringify(message)
          })
          sent = response.ok
          if (!sent) console.error('Order email error', response.status, await response.text())
        } catch { console.error('Order email delivery request failed.') }
        const { error: finishError } = await db.rpc('finish_food_email', { p_shop: shop.id, p_job: job.id, p_sent: sent })
        if (finishError) console.error('Could not record email delivery result.')
        await pause(600)
      }
    } catch { console.error('Order email queue unavailable. Check the email migration.') }
    finally { running = false }
  }
  if (manual) return run
  run()
  const timer = setInterval(run, 30000)
  timer.unref()
}
