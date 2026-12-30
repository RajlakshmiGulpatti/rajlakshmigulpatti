export function whatsappLink(number, message, defaultIndia = false) {
  let digits = String(number || '').replace(/\D/g, '')
  if (defaultIndia && digits.length === 10) digits = '91' + digits
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null
  return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message)
}
