import { whatsappConfigured } from './razorpay-payments.js'

export function startWhatsAppWorker(db, { manual = false } = {}) {
  if (!whatsappConfigured()) return
  const e = process.env
  let running = false
  async function run() {
    if (running) return
    running = true
    try {
      const { data: shop, error: shopError } = await db.from('shops').select('id').order('created_at').limit(1).single()
      if (shopError) throw shopError
      const { data: jobs, error } = await db.rpc('claim_food_whatsapp', { p_shop: shop.id })
      if (error) throw error
      for (const job of jobs || []) {
        let sent = false
        try {
          const o = job.order
          let number = String(job.recipient || '').replace(/\D/g, '')
          if (number.length === 10) number = '91' + number
          const values = job.kind === 'owner'
            ? [o.customer_name, o.id, Number(o.total).toFixed(2), o.phone, o.address || 'Pickup', job.shop_name]
            : [o.customer_name, job.shop_name, o.id, Number(o.total).toFixed(2)]
          const response = await fetch('https://graph.facebook.com/' + e.WHATSAPP_API_VERSION + '/' + e.WHATSAPP_PHONE_NUMBER_ID + '/messages', {
            method: 'POST', signal: AbortSignal.timeout(15000),
            headers: { Authorization: 'Bearer ' + e.WHATSAPP_ACCESS_TOKEN, 'Content-Type': 'application/json' },
            body: JSON.stringify({ messaging_product: 'whatsapp', to: number, type: 'template',
              template: { name: job.kind === 'owner' ? e.WHATSAPP_OWNER_TEMPLATE : e.WHATSAPP_CUSTOMER_TEMPLATE,
                language: { code: e.WHATSAPP_TEMPLATE_LANGUAGE || 'en_US' },
                components: [{ type: 'body', parameters: values.map(text => ({ type: 'text', text: String(text || '-') })) }] } })
          })
          sent = response.ok
          if (!sent) console.error('WhatsApp error', response.status, await response.text())
        } catch { console.error('WhatsApp delivery request failed.') }
        const { error: finishError } = await db.rpc('finish_food_whatsapp', { p_shop: shop.id, p_job: job.id, p_sent: sent })
        if (finishError) console.error('Could not record WhatsApp delivery result.')
      }
    } catch { console.error('WhatsApp queue unavailable. Check the migration.') }
    finally { running = false }
  }
  if (manual) return run
  run()
  setInterval(run, 30000).unref()
}
