/** يحوّل أي صيغة لجوال سعودي (05… / 5… / 9665… / +9665… بأرقام عربية أو لاتينية) إلى +9665XXXXXXXX، أو null */
export function normalizePhone(input: string): string | null {
  const d = input
    .replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
    .replace(/\D/g, '')
  let local = d
  if (local.startsWith('00966')) local = local.slice(5)
  else if (local.startsWith('966')) local = local.slice(3)
  else if (local.startsWith('0')) local = local.slice(1)
  return /^5\d{8}$/.test(local) ? `+966${local}` : null
}

/** البريد الداخلي لحساب الدخول في Supabase (لا يُرسل إليه شيء). النطاق قابل للتغيير: قاعدة البيانات تقبل أي نطاق */
export const LOGIN_DOMAIN = "familybox.local"
export const loginEmail = (phone: string) => `${phone.replace(/\D/g, '')}@${LOGIN_DOMAIN}`

/** عرض الجوال بصيغة محلية 05XXXXXXXX */
export const displayPhone = (phone: string | null | undefined) =>
  phone?.startsWith('+966') ? '0' + phone.slice(4) : phone ?? ''

/** رابط واتساب لإرسال رسالة لرقم */
export const waLink = (phone: string, text: string) =>
  `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`
