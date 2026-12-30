import { fileURLToPath } from 'node:url'
import 'dotenv/config'
import express from 'express'
import { createClient } from '@supabase/supabase-js'
import { installShopRoutes } from './shop-routes.js'
import { startOrderEmailWorker } from './order-email.js'
import { startGatewayReconciliation } from './razorpay-payments.js'
import { startWhatsAppWorker } from './whatsapp-notifications.js'

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY } = process.env
if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !SUPABASE_SECRET_KEY) {
  console.error('Add all three Supabase values to the .env file (see .env.example).')
  process.exit(1)
}

// The secret key stays on the server
const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
})
const app = express()
app.use(express.json({ limit: '3mb' }))

// The browser receives public values only
app.get('/api/config', (req, res) => {
  res.json({ url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY })
})

app.get('/api/shop', async (req, res) => {
  const { data, error } = await db.from('shops')
    .select('name, description, contact_phone, is_open').limit(1).maybeSingle()
  if (error) {
    console.error(error.message)
    return res.status(500).json({ error: 'Could not connect to the database. See the terminal.' })
  }
  if (!data) return res.status(404).json({ error: 'Shop not found. Run 01_setup.sql.' })
  res.json(data)
})

async function existingOwnerSession(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ error: 'Please log in.' })
  const { data: auth, error: authError } = await db.auth.getUser(token)
  if (authError) return res.status(401).json({ error: 'Session expired. Log in again.' })
  const { data: member, error } = await db.from('shop_members')
    .select('role').eq('user_id', auth.user.id).limit(1).maybeSingle()
  if (error) return res.status(500).json({ error: error.message })
  if (!member) return res.status(403).json({ error: 'This account does not have admin access.' })
  req.owner = { email: auth.user.email, role: member.role }
  next()
}
app.get('/api/admin/me', existingOwnerSession, (req, res) => res.json(req.owner))
installShopRoutes(app, db, existingOwnerSession)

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
