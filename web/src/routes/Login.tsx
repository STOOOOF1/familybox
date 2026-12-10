import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { api, errMsg } from '../lib/api'
import { normalizePhone, loginEmail } from '../lib/phone'
import { Alert, Field } from '../components/ui'
import Icon from '../components/Icon'

type Mode = 'login' | 'activate'

const tabStyle = { flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '.4rem' } as const

const BAD_PHONE = 'رقم جوال سعودي غير صحيح'
const BAD_CREDS = 'رقم الجوال أو الرمز السري غير صحيح'
const BAD_INVITE = 'رقم الجوال أو رمز الدعوة غير صحيح (أو انتهت صلاحيته)'
const CONFIRM_EMAIL = 'تعذّر الدخول: الحساب غير مؤكَّد. تواصل مع مسؤول النظام'

/** يحوّل الأرقام العربية/الفارسية إلى لاتينية ويحذف غير الأرقام */
const digits = (s: string) =>
  s.replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
    .replace(/\D/g, '')

/** الرمز السري: إن كان أرقامًا فقط (عربية أو لاتينية) يوحَّد إلى أرقام لاتينية */
const normPin = (s: string) => (/^[\s0-9٠-٩۰-۹]+$/.test(s) ? digits(s) : s)

export default function Login() {
  const [mode, setMode] = useState<Mode>('login')
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [code, setCode] = useState('')
  const [pin2, setPin2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const switchMode = (m: Mode) => { setMode(m); setError(null); setPin(''); setPin2(''); setCode('') }

  /** تسجيل الدخول؛ يعيد رسالة خطأ أو null عند النجاح */
  const signIn = async (p: string, secret: string): Promise<string | null> => {
    const { error: err } = await supabase.auth.signInWithPassword({ email: loginEmail(p), password: secret })
    if (!err) return null
    if (/Invalid login credentials/i.test(err.message)) return BAD_CREDS
    if (/Email not confirmed/i.test(err.message)) return CONFIRM_EMAIL
    return errMsg(err)
  }

  const login = async (e: FormEvent) => {
    e.preventDefault()
    const p = normalizePhone(phone)
    if (!p) { setError(BAD_PHONE); return }
    const secret = normPin(pin)
    if (!secret) { setError('أدخل الرمز السري'); return }
    setBusy(true); setError(null)
    try {
      const msg = await signIn(p, secret)
      if (msg) { setError(msg); setBusy(false) }
      // عند النجاح يتولى مستمع حالة الدخول التنقل
    } catch (err) { setError(errMsg(err)); setBusy(false) }
  }

  const activate = async (e: FormEvent) => {
    e.preventDefault()
    const p = normalizePhone(phone)
    if (!p) { setError(BAD_PHONE); return }
    const c = digits(code)
    if (c.length !== 8) { setError('رمز الدعوة يتكون من 8 أرقام'); return }
    const newPin = normPin(pin)
    if (newPin.length < 6) { setError('الرمز السري 6 خانات على الأقل'); return }
    const confirm = normPin(pin2)
    if (newPin !== confirm) { setError('الرمز السري وتأكيده غير متطابقين'); return }

    setBusy(true); setError(null)
    const fail = (m: string) => { setError(m); setBusy(false) }
    try {
      // الحساب يُنشأ أو يُعاد تعيين رمزه داخل قاعدة البيانات، ثم ندخل مباشرة
      const ok = await api.activate(p, c, newPin)
      if (!ok) return fail(BAD_INVITE)
      const msg = await signIn(p, newPin)
      if (msg) return fail(msg)
      // نجاح: مستمع حالة الدخول يتولى التنقل
    } catch (err) { fail(errMsg(err)) }
  }

  const phoneField = (
    <Field label="رقم الجوال">
      <input type="tel" inputMode="tel" dir="ltr" autoComplete="tel" required value={phone}
        onChange={(e) => setPhone(e.target.value)} placeholder="05XXXXXXXX" />
    </Field>
  )

  return (
    <div className="center">
      <section className="card narrow" style={{ padding: '1.75rem 1.5rem' }}>
        <header style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={56} height={56}
            style={{ display: 'block', margin: '0 auto .75rem' }} />
          <h1 style={{ margin: 0 }}>صندوق العائلة</h1>
          <p className="muted" style={{ margin: '.35rem 0 0' }}>قرض حسن بين أفراد العائلة</p>
        </header>
        <div role="tablist" style={{ display: 'flex', gap: '.5rem', marginBottom: '1.25rem' }}>
          <button type="button" role="tab" aria-selected={mode === 'login'} style={tabStyle}
            className={mode === 'login' ? '' : 'secondary'} disabled={busy} onClick={() => switchMode('login')}>
            <Icon name="user" size={18} />الدخول
          </button>
          <button type="button" role="tab" aria-selected={mode === 'activate'} style={tabStyle}
            className={mode === 'activate' ? '' : 'secondary'} disabled={busy} onClick={() => switchMode('activate')}>
            <Icon name="key" size={18} />تفعيل / نسيت الرمز
          </button>
        </div>

        {mode === 'login' ? (
          <form onSubmit={login}>
            {phoneField}
            <Field label="الرمز السري">
              <input type="password" inputMode="numeric" dir="ltr" autoComplete="current-password" required
                value={pin} onChange={(e) => setPin(e.target.value)} />
            </Field>
            <Alert>{error}</Alert>
            <button type="submit" disabled={busy} style={{ width: '100%' }}>{busy ? 'جارٍ الدخول…' : 'دخول'}</button>
            <p style={{ textAlign: 'center', marginTop: '1rem' }}>
              <button type="button" className="link" disabled={busy} onClick={() => switchMode('activate')}>
                أول مرة أو نسيت الرمز السري؟
              </button>
            </p>
          </form>
        ) : (
          <form onSubmit={activate}>
            <p className="muted">أدخل رمز الدعوة (8 أرقام) الذي أرسله لك أمين الصندوق، ثم اختر رمزك السري</p>
            {phoneField}
            <Field label="رمز الدعوة">
              <input inputMode="numeric" dir="ltr" autoComplete="one-time-code" required maxLength={8}
                value={code} onChange={(e) => setCode(digits(e.target.value))} placeholder="00000000" />
            </Field>
            <Field label="الرمز السري الجديد" hint="6 خانات على الأقل">
              <input type="password" inputMode="numeric" dir="ltr" autoComplete="new-password" required minLength={6}
                value={pin} onChange={(e) => setPin(e.target.value)} />
            </Field>
            <Field label="تأكيد الرمز السري">
              <input type="password" inputMode="numeric" dir="ltr" autoComplete="new-password" required minLength={6}
                value={pin2} onChange={(e) => setPin2(e.target.value)} />
            </Field>
            <Alert>{error}</Alert>
            <button type="submit" disabled={busy} style={{ width: '100%' }}>{busy ? 'جارٍ التفعيل…' : 'تفعيل والدخول'}</button>
            <p style={{ textAlign: 'center', marginTop: '1rem' }}>
              <button type="button" className="link" disabled={busy} onClick={() => switchMode('login')}>
                لديك رمز سري؟ الدخول
              </button>
            </p>
          </form>
        )}
      </section>
    </div>
  )
}
