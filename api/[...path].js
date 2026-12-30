import { createApp } from '../server/app.js'

let app
export default function handler(req, res) {
  try {
    app ??= createApp().app
  } catch (error) {
    console.error('API initialization failed:', error.message)
    return res.status(503).json({ error: 'Store configuration is unavailable. Please try again later.' })
  }
  return app(req, res)
}
