import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useAsync } from '../lib/useAsync'
import { sar, toHalalas, hijriMonthRange } from '../lib/money'
import { Alert, Card, DualDate, Field, Loading, PageHead, Stat, Stats, useAction } from '../components/ui'

export default function LoanRequest() {
  const { member } = useAuth()
  const navigate = useNavigate()
  const { data, error, loading } = useAsync(async () => {
    const [summary, loans] = await Promise.all([
      api.summary(),
      member ? api.loans(member.id) : Promise.resolve([]),
    ])
    return { summary, hasPending: loans.some((l) => l.status === 'pending') }
  }, [member?.id])

  const [amountStr, setAmountStr] = useState('')
  const [purpose, setPurpose] = useState('')
  const [months, setMonths] = useState(1)
  const act = useAction()

  if (loading && !data) return <Loading />
  if (!data) return <Alert>{error ?? "تعذّر تحميل البيانات"}</Alert>

  const s = data.summary
  const maxMonths = Math.max(1, s.max_months)
  const m = Math.min(Math.max(1, months), maxMonths)
  const amount = toHalalas(amountStr)
  const valid = amount !== null && amount > 0

  let limitError: string | null = null
  if (valid && amount > s.available) limitError = `نعتذر، المبلغ المتاح للإقراض حاليًا ${sar(Math.max(0, s.available))}`
  else if (valid && s.max_loan !== null && amount > s.max_loan) limitError = `نعتذر، الحد الأعلى للقرض حاليًا ${sar(s.max_loan)}`

  const base = valid ? Math.floor(amount / m) : 0
  const last = valid ? amount - base * (m - 1) : 0
  const disabled = data.hasPending || act.busy
  // الدفعة الأولى أول الشهر القادم (كما يعتمدها النظام عند الموافقة)، ثم دفعة كل شهر
  const now = new Date()
  const dueDates = Array.from({ length: m }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + 1 + i, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
  })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid) { act.setError('أدخل مبلغًا صحيحًا'); return }
    if (limitError) { act.setError(limitError); return }
    if (purpose.trim().length < 3) { act.setError('اذكر الغرض من القرض'); return }
    const ok = await act.run(() => api.requestLoan(amount, purpose.trim(), m), 'تم إرسال طلبك، وسيُبلغك الأمين بالقرار')
    if (ok) navigate('/')
  }

  return (
    <>
      <PageHead icon="hand" title="طلب قرض حسن" sub="بلا أي زيادة أو رسوم" />
      <Stats>
        <Stat icon="wallet" label="المتاح للإقراض الآن" value={sar(Math.max(0, s.available))} tone={s.available > 0 ? 'good' : 'warn'} />
        <Stat icon="scale" label="الحد الأعلى للقرض" value={s.max_loan === null ? 'لا يوجد سقف' : sar(s.max_loan)} />
        <Stat icon="calendar" label="أقصى عدد للدفعات" value={`${maxMonths} دفعة شهرية`} />
      </Stats>

      {data.hasPending && (
        <Alert kind="info">لديك طلب قيد المراجعة بالفعل. يمكنك متابعته من <Link to="/">الصفحة الرئيسية</Link>.</Alert>
      )}

      <Card title="تفاصيل الطلب">
        <Alert kind="info">قرض حسن بلا أي زيادة أو رسوم — تُعيد المبلغ نفسه فقط على أقساط شهرية.</Alert>
        <form onSubmit={submit}>
          <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0 }}>
            <div className="row">
              <Field label="المبلغ (ريال)">
                <input inputMode="decimal" required value={amountStr} onChange={(e) => setAmountStr(e.target.value)} placeholder="مثال: 5000" />
              </Field>
              <Field label="عدد الدفعات (دفعة كل شهر)">
                <select value={m} onChange={(e) => setMonths(Number(e.target.value))}>
                  {Array.from({ length: maxMonths }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? 'دفعة واحدة' : n === 2 ? 'دفعتان' : `${n} دفعات`}</option>)}
                </select>
              </Field>
            </div>
            <Field label="الغرض من القرض">
              <textarea required rows={3} value={purpose} onChange={(e) => setPurpose(e.target.value)} />
            </Field>

            {valid && !limitError && (
              <div className="schedule-preview">
                <p className="muted" style={{ marginTop: 0 }}>
                  {m === 1 ? 'دفعة واحدة' : `${m} دفعات شهرية`} — المجموع {sar(amount)} فقط، بلا أي زيادة أو رسوم.
                  {' '}تبدأ من {hijriMonthRange(dueDates[0])} وتنتهي في {hijriMonthRange(dueDates[m - 1])}.
                </p>
                <div className="table-wrap"><table>
                  <thead><tr><th>#</th><th>تاريخ الاستحقاق</th><th>المبلغ</th></tr></thead>
                  <tbody>{dueDates.map((d, i) => (
                    <tr key={d}><td>{i + 1}</td><td><DualDate iso={d} /></td><td>{sar(i === m - 1 ? last : base)}</td></tr>
                  ))}</tbody>
                </table></div>
              </div>
            )}
            {limitError && <Alert>{limitError}</Alert>}
            <Alert>{act.error}</Alert>
            <Alert kind="ok">{act.ok && <>{act.ok} — <Link to="/">العودة للرئيسية</Link></>}</Alert>

            <button type="submit" disabled={disabled || !!limitError}>{act.busy ? 'جارٍ الإرسال…' : 'إرسال الطلب'}</button>
          </fieldset>
        </form>
      </Card>
    </>
  )
}
