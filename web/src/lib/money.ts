const fmt = new Intl.NumberFormat('ar-SA', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

/** هللات → نص بالريال */
export const sar = (halalas: number | null | undefined) =>
  `${fmt.format((halalas ?? 0) / 100)} ريال`

/** نص بالريال (يقبل الأرقام العربية) → هللات، أو null إن كان غير صالح */
export function toHalalas(input: string): number | null {
  const norm = input
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[٫,]/g, '.')
    .replace(/[^\d.-]/g, '')
  if (!norm) return null
  const n = Number(norm)
  if (!Number.isFinite(n)) return null
  return Math.round(n * 100)
}

const monthFmt = new Intl.DateTimeFormat('ar-SA-u-ca-gregory', { month: 'long', year: 'numeric' })
export const monthLabel = (iso: string) => monthFmt.format(new Date(iso + 'T00:00:00'))

const dateFmt = new Intl.DateTimeFormat('ar-SA-u-ca-gregory', { dateStyle: 'medium' })
export const dateLabel = (iso: string) => dateFmt.format(new Date(iso))

/** أول يوم في الشهر الحالي بصيغة YYYY-MM-DD */
export const thisMonth = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}
export const today = () => new Date().toISOString().slice(0, 10)
