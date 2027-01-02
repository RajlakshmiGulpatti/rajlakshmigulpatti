import { createApp } from '../server/app.js'
import { startOrderEmailWorker } from '../server/order-email.js'
import { startGatewayReconciliation } from '../server/razorpay-payments.js'
import { startWhatsAppWorker } from '../server/whatsapp-notifications.js'

let app, tasks, lastRun = 0

// Vercel has no always-on process, so background jobs run during API requests.
async function runJobs() {
  lastRun = Date.now()
  for (const task of tasks) await task?.()
}

export default function handler(req, res) {
  try {
    if (!app) {
      const created = createApp()
      tasks = [startGatewayReconciliation, startOrderEmailWorker, startWhatsAppWorker]
        .map(start => start(created.db, { manual: true }))
      app = created.app
    }
  } catch (error) {
    console.error('API initialization failed:', error.message)
    return res.status(503).json({ error: 'Store configuration is unavailable. Please try again later.' })
  }
  if (req.method !== 'GET' || Date.now() - lastRun > 30000) {
    const end = res.end.bind(res)
    res.end = (...args) => {
      res.end = end
      runJobs().catch(error => console.error('Background job failed:', error.message)).finally(() => end(...args))
      return res
    }
  }
  return app(req, res)
}
