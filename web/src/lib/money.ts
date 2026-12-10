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

const asDate = (iso: string) => new Date(iso.length === 10 ? iso + 'T00:00:00' : iso)

const gMonth = new Intl.DateTimeFormat('ar-SA-u-ca-gregory', { month: 'long', year: 'numeric' })
const gDate = new Intl.DateTimeFormat('ar-SA-u-ca-gregory', { day: 'numeric', month: 'long', year: 'numeric' })
const hParts = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' })

const hijri = (d: Date) => {
  const p = Object.fromEntries(hParts.formatToParts(d).map((x) => [x.type, x.value]))
  return { day: p.day, month: p.month, year: p.year }
}

/** التاريخ الهجري (أم القرى)، مثل: ١ رجب ١٤٤٨هـ */
export const hijriLabel = (iso: string) => { const h = hijri(asDate(iso)); return `${h.day} ${h.month} ${h.year}هـ` }

/** الأشهر الهجرية التي يغطيها شهر ميلادي، مثل: جمادى الآخرة – رجب ١٤٤٨هـ */
export function hijriMonthRange(iso: string) {
  const first = asDate(iso.slice(0, 7) + '-01')
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0)
  const a = hijri(first), b = hijri(last)
  if (a.month === b.month && a.year === b.year) return `${a.month} ${a.year}هـ`
  if (a.year === b.year) return `${a.month} – ${b.month} ${b.year}هـ`
  return `${a.month} ${a.year} – ${b.month} ${b.year}هـ`
}

/** شهر ميلادي مع ما يقابله هجريًا */
export const monthLabel = (iso: string) => `${gMonth.format(asDate(iso))} · ${hijriMonthRange(iso)}`
/** الشهر الميلادي وحده */
export const gregMonthLabel = (iso: string) => gMonth.format(asDate(iso))
/** تاريخ ميلادي وحده */
export const gregDateLabel = (iso: string) => gDate.format(asDate(iso))
/** تاريخ ميلادي مع الهجري */
export const dateLabel = (iso: string) => `${gregDateLabel(iso)} · ${hijriLabel(iso)}`

/** أول يوم في الشهر الحالي بصيغة YYYY-MM-DD */
export const thisMonth = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}
export const today = () => new Date().toISOString().slice(0, 10)
