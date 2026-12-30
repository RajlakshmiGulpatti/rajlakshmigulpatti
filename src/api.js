let sessionClient = null
export function setSessionClient(client) { sessionClient = client }
export async function api(path, body) {
  const headers = { 'Content-Type': 'application/json' }
  if (path.startsWith('/api/admin/')) {
    const { data } = await sessionClient.auth.getSession()
    if (data.session) headers.Authorization = 'Bearer ' + data.session.access_token
  }
  const options = body === undefined ? { headers } : { method: 'POST', headers, body: JSON.stringify(body) }
  let response
  try {
    response = await fetch(path, { ...options, signal: AbortSignal.timeout(20000) })
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') throw new Error('Store request timed out. Please try again.')
    throw new Error('Cannot connect to the store. Please try again.')
  }
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) throw new Error('Store API is unavailable. Please try again later.')
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Request failed')
  return data
}
export const money = value => '₹' + Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })
