import { useState, type FormEvent } from 'react'
import { api, errMsg } from '../lib/api'
import { useAuth } from '../lib/auth'
import { Alert, Field } from '../components/ui'

/** يحوّل الأرقام العربية/الفارسية إلى لاتينية ويحذف غير الأرقام */
const digits = (s: string) =>
  s.replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
    .replace(/\D/g, '')

/** يظهر عند أول دخول بالرمز المبدئي: يختار العضو رمزه السري الخاص */
export default function ChangePin() {
  const { member, refresh, signOut } = useAuth()
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (pin.length < 6) return setError('الرمز السري 6 أرقام على الأقل')
    if (pin !== pin2) return setError('الرمزان غير متطابقين')
    setBusy(true)
    try { await api.changeMyPin(pin); await refresh() } catch (e) { setError(errMsg(e)) }
    setBusy(false)
  }

  return (
    <div className="center">
      <section className="card narrow" style={{ padding: '1.75rem 1.5rem' }}>
        <header style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={56} height={56}
            style={{ display: 'block', margin: '0 auto .75rem' }} />
          <h1 style={{ margin: 0 }}>أهلًا {member?.full_name}</h1>
          <p className="muted" style={{ margin: '.5rem 0 0' }}>
            دخلت بالرمز المبدئي. اختر الآن رمزًا سريًا خاصًا بك لا يعرفه غيرك.
          </p>
        </header>
        <form onSubmit={submit}>
          <Field label="الرمز السري الجديد" hint="6 أرقام على الأقل، وغير 123456">
            <input type="password" inputMode="numeric" dir="ltr" autoComplete="new-password" required minLength={6}
              value={pin} onChange={(e) => setPin(digits(e.target.value))} />
          </Field>
          <Field label="تأكيد الرمز السري">
            <input type="password" inputMode="numeric" dir="ltr" autoComplete="new-password" required minLength={6}
              value={pin2} onChange={(e) => setPin2(digits(e.target.value))} />
          </Field>
          {error && <Alert>{error}</Alert>}
          <button type="submit" disabled={busy} style={{ width: '100%', marginTop: '.5rem' }}>
            {busy ? 'جارٍ الحفظ…' : 'حفظ والدخول'}
          </button>
          <button type="button" className="link" disabled={busy} onClick={signOut}
            style={{ display: 'block', margin: '1rem auto 0' }}>خروج</button>
        </form>
      </section>
    </div>
  )
}
