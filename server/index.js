import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'
import express from 'express'
import { startOrderEmailWorker } from './order-email.js'
import { startGatewayReconciliation } from './razorpay-payments.js'
import { startWhatsAppWorker } from './whatsapp-notifications.js'

const { app, db } = createApp()

// In hosting, this server also serves the built website
const dist = fileURLToPath(new URL('../dist', import.meta.url))
const hosted = process.env.npm_lifecycle_event === 'start'
if (hosted) {
  app.use(express.static(dist))
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next()
    res.sendFile('index.html', { root: dist })
  })
}

const port = hosted ? process.env.PORT || 4000 : 4000
app.listen(port, hosted ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`API running on port ${port}`)
  startOrderEmailWorker(db)
  startGatewayReconciliation(db)
  startWhatsAppWorker(db)
})
