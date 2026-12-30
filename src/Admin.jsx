import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { useLanguage } from './i18n.jsx'
import { setSessionClient } from './api.js'
import Dashboard from './Dashboard.jsx'

export default function Admin() {
  const [supabase, setSupabase] = useState(null)
  const [user, setUser] = useState(null)
  const [message, setMessage] = useState('')
  const { t, picker } = useLanguage()

  async function check(client) {
    const { data } = await client.auth.getSession()
    if (!data.session) return
    const r = await fetch('/api/admin/me', {
      headers: { Authorization: `Bearer ${data.session.access_token}` }
    })
    const body = await r.json()
    if (r.ok) { setUser(body); setMessage('') } else setMessage(r.status === 403 ? 'noAccess' : r.status === 401 ? 'badLogin' : 'dbError')
  }

  useEffect(() => {
    fetch('/api/config').then(r => r.json()).then(c => {
      const client = createClient(c.url, c.key)
      setSessionClient(client)
      setSupabase(client)
      return check(client)
    }).catch(() => setMessage('serverError'))
  }, [])

  async function login(e) {
    e.preventDefault()
    const form = new FormData(e.target)
    setMessage('')
    const { error } = await supabase.auth.signInWithPassword({
      email: form.get('email'), password: form.get('password')
    })
    if (error) return setMessage('badLogin')
    await check(supabase).catch(() => setMessage('serverError'))
  }

  async function logout() {
    await supabase.auth.signOut()
    setUser(null)
  }

  return (
    <main className={user ? 'wide' : ''}>
      {picker}
      <h2>{t('ownerPanel')}</h2>
      {user ? (
        <>
          <p>{t('loggedIn')}: {user.email} ({user.role})</p>
          <button onClick={logout}>{t('logout')}</button>
          <Dashboard />
        </>
      ) : (
        <form onSubmit={login}>
          <label>{t('email')}<input name="email" type="email" required /></label>
          <label>{t('password')}<input name="password" type="password" required /></label>
          <button disabled={!supabase}>{t('login')}</button>
        </form>
      )}
      {message && <p className="error">{t(message)}</p>}
      <p><a href="/">{t('viewShop')}</a></p>
    </main>
  )
}
