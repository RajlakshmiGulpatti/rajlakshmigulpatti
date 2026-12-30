let sessionClient = null
export function setSessionClient(client) { sessionClient = client }
export async function api(path, body) {
  const headers = { 'Content-Type': 'application/json' }
  if (path.startsWith('/api/admin/')) {
    const { data } = await sessionClient.auth.getSession()
    if (data.session) headers.Authorization = 'Bearer ' + data.session.access_token
  }
  const response = await fetch(path, body === undefined ? { headers } : { method: 'POST', headers, body: JSON.stringify(body) })
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) throw new Error('Store API is unavailable. Please try again later.')
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Request failed')
  return data
}
export const money = value => '₹' + Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })
