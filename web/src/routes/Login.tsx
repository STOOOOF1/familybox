import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { errMsg } from '../lib/api'
import { Alert, Field } from '../components/ui'

export default function Login() {
  const [email, setEmail] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const sendCode = async (e?: FormEvent) => {
    e?.preventDefault()
    const addr = email.trim().toLowerCase()
    if (!addr) { setError('أدخل بريدك الإلكتروني'); return }
    setBusy(true); setError(null); setInfo(null)
    const { error: err } = await supabase.auth.signInWithOtp({
      email: addr,
      options: { shouldCreateUser: true, emailRedirectTo: window.location.origin },
    })
    setBusy(false)
    if (err) {
      const m = err.message ?? ''
      // Supabase يُخفي رسالة التريقر ويعيد "Database error saving new user"
      setError(/غير مسجّل|غير مسجل|not registered|Database error saving new user/i.test(m)
        ? 'هذا البريد غير مسجّل في الصندوق. تواصل مع أمين الصندوق.'
        : errMsg(err))
      return
    }
    setEmail(addr)
    setCode('')
    setStep('code')
    setInfo('أرسلنا رمزًا/رابطًا إلى بريدك')
  }

  const verify = async (e: FormEvent) => {
    e.preventDefault()
    const token = code.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '')
    if (token.length !== 6) { setError('الرمز يتكون من ٦ أرقام'); return }
    setBusy(true); setError(null)
    const { error: err } = await supabase.auth.verifyOtp({ email, token, type: 'email' })
    setBusy(false)
    if (err) setError(/expired|invalid/i.test(err.message) ? 'الرمز غير صحيح أو منتهي الصلاحية' : errMsg(err))
  }

  return (
    <div className="center">
      <section className="card narrow">
        <h1>صندوق العائلة</h1>
        {step === 'email' ? (
          <form onSubmit={sendCode}>
            <p className="muted">أدخل بريدك الإلكتروني المسجّل في الصندوق لتصلك رسالة الدخول.</p>
            <Field label="البريد الإلكتروني">
              <input type="email" dir="ltr" autoComplete="email" required value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
            </Field>
            <Alert>{error}</Alert>
            <button type="submit" disabled={busy}>{busy ? 'جارٍ الإرسال…' : 'إرسال رمز الدخول'}</button>
          </form>
        ) : (
          <form onSubmit={verify}>
            <Alert kind="ok">{info}</Alert>
            <p className="muted">
              أرسلنا رسالة إلى <b dir="ltr">{email}</b>. يمكنك الضغط على الرابط في الرسالة مباشرةً،
              أو إدخال الرمز المكوّن من ٦ أرقام هنا.
            </p>
            <Field label="رمز الدخول">
              <input inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6}
                value={code} onChange={(e) => setCode(e.target.value)} placeholder="000000" autoFocus />
            </Field>
            <Alert>{error}</Alert>
            <button type="submit" disabled={busy}>{busy ? 'جارٍ التحقق…' : 'دخول'}</button>
            <div className="row">
              <button type="button" className="link" disabled={busy} onClick={() => sendCode()}>إعادة إرسال الرمز</button>
              <button type="button" className="link" disabled={busy}
                onClick={() => { setStep('email'); setError(null); setInfo(null); setCode('') }}>تغيير البريد</button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
