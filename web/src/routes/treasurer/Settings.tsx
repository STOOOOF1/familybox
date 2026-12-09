import { useEffect, useState, type FormEvent } from 'react'
import { api, kindLabel, type FundSummary, type MemberOverview } from '../../lib/api'
import { sar, toHalalas, today, dateLabel } from '../../lib/money'
import { useAsync } from '../../lib/useAsync'
import { Alert, Badge, Card, Field, Loading, useAction } from '../../components/ui'

const riyals = (h: number | null | undefined) => (h == null ? '' : String(h / 100))
const asMonth = (v: string) => (v.length === 7 ? `${v}-01` : v)

export default function Settings() {
  const summary = useAsync(() => api.summary())
  const members = useAsync(() => api.overview())
  const recs = useAsync(() => api.reconciliations())
  const ledger = useAsync(() => api.ledger())

  const refresh = () => { summary.reload(); recs.reload(); ledger.reload() }

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      <h1>الإعدادات والأرصدة</h1>
      <Alert>{summary.error || members.error}</Alert>
      {summary.data ? <LimitsCard s={summary.data} onDone={refresh} /> : summary.loading && <Loading />}
      <OpeningCard s={summary.data} members={members.data ?? []} onDone={refresh} />
      <ReconcileCard recs={recs} onDone={refresh} />
      <AdjustmentCard onDone={refresh} />
      <LedgerCard ledger={ledger} members={members.data ?? []} />
    </div>
  )
}

function LimitsCard({ s, onDone }: { s: FundSummary; onDone: () => void }) {
  const [monthly, setMonthly] = useState(riyals(s.monthly_installment))
  const [reserve, setReserve] = useState(String(s.reserve_percent))
  const [noCap, setNoCap] = useState(s.max_loan == null)
  const [maxLoan, setMaxLoan] = useState(riyals(s.max_loan))
  const [maxMonths, setMaxMonths] = useState(String(s.max_months))
  const act = useAction()

  useEffect(() => {
    setMonthly(riyals(s.monthly_installment)); setReserve(String(s.reserve_percent))
    setNoCap(s.max_loan == null); setMaxLoan(riyals(s.max_loan)); setMaxMonths(String(s.max_months))
  }, [s.monthly_installment, s.reserve_percent, s.max_loan, s.max_months])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const m = toHalalas(monthly)
    const r = Number(reserve)
    const ml = noCap ? null : toHalalas(maxLoan)
    const mm = parseInt(maxMonths, 10)
    if (!m || m <= 0) return act.setError('القسط الشهري غير صحيح')
    if (!Number.isFinite(r) || r < 0 || r > 100) return act.setError('نسبة الاحتياطي بين 0 و100')
    if (!noCap && (!ml || ml <= 0)) return act.setError('سقف القرض غير صحيح')
    if (!mm || mm <= 0) return act.setError('أقصى مدة غير صحيحة')
    if (await act.run(() => api.setSettings(m, r, ml, mm), 'تم حفظ الإعدادات')) onDone()
  }

  return (
    <Card title="حدود الصندوق">
      <form onSubmit={submit}>
        <div className="row">
          <Field label="القسط الشهري (ريال)">
            <input inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} required />
          </Field>
          <Field label="نسبة الاحتياطي (%)" hint="لا تُقرض من هذه النسبة من الأصول">
            <input type="number" min={0} max={100} step="0.01" value={reserve} onChange={(e) => setReserve(e.target.value)} required />
          </Field>
          <Field label="سقف القرض (ريال)">
            <input inputMode="decimal" value={noCap ? '' : maxLoan} disabled={noCap} onChange={(e) => setMaxLoan(e.target.value)} />
          </Field>
          <Field label="أقصى مدة (شهر)">
            <input type="number" min={1} value={maxMonths} onChange={(e) => setMaxMonths(e.target.value)} required />
          </Field>
        </div>
        <label style={{ display: 'flex', gap: '.4rem', alignItems: 'center' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={noCap} onChange={(e) => setNoCap(e.target.checked)} />
          بلا سقف للقرض
        </label>
        <p className="muted" style={{ margin: 0 }}>كل تعديل يُحفظ بتاريخه ولا يُمحى السابق.</p>
        <div><button disabled={act.busy}>{act.busy ? 'جارٍ الحفظ…' : 'حفظ'}</button></div>
        <Alert>{act.error}</Alert>
        <Alert kind="ok">{act.ok}</Alert>
      </form>
    </Card>
  )
}

function BalanceLine({ s }: { s: FundSummary | null }) {
  if (!s) return null
  return (
    <>
      <p style={{ margin: 0 }}>
        الأصول: <strong>{sar(s.assets)}</strong> · حقوق الأعضاء: <strong>{sar(s.equity)}</strong> · غير موزَّع:{' '}
        <Badge tone={s.unallocated === 0 ? 'good' : 'warn'}>{sar(s.unallocated)}</Badge>
      </p>
      {s.unallocated !== 0 && (
        <div className="alert" style={{ background: 'var(--warn-bg)', color: 'var(--warn)', borderColor: '#f0dcaa' }}>
          الأصول (النقد + الديون على الأعضاء) لا تساوي مجموع أقساط الأعضاء السابقة بفارق {sar(s.unallocated)}.
          يجب أن يتطابق المجموعان قبل بدء التشغيل: راجع النقد الافتتاحي والأقساط السابقة والديون القائمة.
        </div>
      )}
    </>
  )
}

function OpeningCard({ s, members, onDone }: { s: FundSummary | null; members: MemberOverview[]; onDone: () => void }) {
  const cashAct = useAction(); const eqAct = useAction(); const loanAct = useAction()
  const [cash, setCash] = useState(''); const [cashNote, setCashNote] = useState('')
  const [eqMember, setEqMember] = useState(''); const [eqAmount, setEqAmount] = useState(''); const [eqNote, setEqNote] = useState('')
  const [lMember, setLMember] = useState(''); const [lAmount, setLAmount] = useState('')
  const [lMonths, setLMonths] = useState(''); const [lFirst, setLFirst] = useState(today().slice(0, 7))

  const submitCash = async (e: FormEvent) => {
    e.preventDefault()
    const h = toHalalas(cash)
    if (h == null || h <= 0) return cashAct.setError('أدخل مبلغًا صحيحًا')
    if (await cashAct.run(() => api.openingCash(h, cashNote.trim() || null), 'تم تسجيل الرصيد الافتتاحي')) {
      setCash(''); setCashNote(''); onDone()
    }
  }
  const submitEq = async (e: FormEvent) => {
    e.preventDefault()
    const h = toHalalas(eqAmount)
    if (!eqMember) return eqAct.setError('اختر العضو')
    if (h == null || h <= 0) return eqAct.setError('أدخل مبلغًا صحيحًا')
    if (await eqAct.run(() => api.openingEquity(eqMember, h, eqNote.trim() || null), 'تم تسجيل الأقساط السابقة')) {
      setEqAmount(''); setEqNote(''); onDone()
    }
  }
  const submitLoan = async (e: FormEvent) => {
    e.preventDefault()
    const h = toHalalas(lAmount)
    const m = parseInt(lMonths, 10)
    if (!lMember) return loanAct.setError('اختر العضو')
    if (h == null || h <= 0) return loanAct.setError('أدخل المبلغ المتبقي')
    if (!m || m <= 0) return loanAct.setError('أدخل عدد الأشهر المتبقية')
    if (!lFirst) return loanAct.setError('اختر شهر أول قسط')
    if (await loanAct.run(() => api.openingLoan(lMember, h, m, asMonth(lFirst), null), 'تم تسجيل الدين القائم')) {
      setLAmount(''); setLMonths(''); onDone()
    }
  }

  const memberSelect = (v: string, set: (v: string) => void) => (
    <select value={v} onChange={(e) => set(e.target.value)} required>
      <option value="">— اختر —</option>
      {members.map((m) => <option key={m.member_id} value={m.member_id}>{m.full_name}</option>)}
    </select>
  )

  return (
    <Card title="الرصيد الافتتاحي">
      <p className="muted" style={{ margin: 0 }}>
        لنقل الصندوق القائم إلى النظام: أدخل النقد الموجود حاليًا في الحساب البنكي الفرعي، ثم مجموع ما دفعه كل عضو سابقًا،
        ثم كل دين قائم على عضو (المبلغ المتبقي فقط). بعد الإدخال يجب أن تساوي الأصول (النقد + الديون) مجموع حقوق الأعضاء.
      </p>

      <form onSubmit={submitCash}>
        <h3 style={{ fontSize: '1rem' }}>١. النقد في الحساب</h3>
        <div className="row">
          <Field label="المبلغ (ريال)"><input inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} required /></Field>
          <Field label="ملاحظة"><input value={cashNote} onChange={(e) => setCashNote(e.target.value)} /></Field>
          <button disabled={cashAct.busy}>تسجيل</button>
        </div>
        <Alert>{cashAct.error}</Alert><Alert kind="ok">{cashAct.ok}</Alert>
      </form>

      <form onSubmit={submitEq}>
        <h3 style={{ fontSize: '1rem' }}>٢. الأقساط السابقة لكل عضو</h3>
        <div className="row">
          <Field label="العضو">{memberSelect(eqMember, setEqMember)}</Field>
          <Field label="مجموع ما دفعه (ريال)"><input inputMode="decimal" value={eqAmount} onChange={(e) => setEqAmount(e.target.value)} required /></Field>
          <Field label="ملاحظة"><input value={eqNote} onChange={(e) => setEqNote(e.target.value)} /></Field>
          <button disabled={eqAct.busy}>تسجيل</button>
        </div>
        <Alert>{eqAct.error}</Alert><Alert kind="ok">{eqAct.ok}</Alert>
      </form>

      <form onSubmit={submitLoan}>
        <h3 style={{ fontSize: '1rem' }}>٣. دين قائم سابق</h3>
        <div className="row">
          <Field label="العضو">{memberSelect(lMember, setLMember)}</Field>
          <Field label="المبلغ المتبقي (ريال)"><input inputMode="decimal" value={lAmount} onChange={(e) => setLAmount(e.target.value)} required /></Field>
          <Field label="الأشهر المتبقية"><input type="number" min={1} value={lMonths} onChange={(e) => setLMonths(e.target.value)} required /></Field>
          <Field label="شهر أول قسط"><input type="month" value={lFirst} onChange={(e) => setLFirst(e.target.value)} required /></Field>
          <button disabled={loanAct.busy}>تسجيل</button>
        </div>
        <Alert>{loanAct.error}</Alert><Alert kind="ok">{loanAct.ok}</Alert>
      </form>

      <BalanceLine s={s} />
    </Card>
  )
}

type Recs = ReturnType<typeof useAsync<Awaited<ReturnType<typeof api.reconciliations>>>>

function ReconcileCard({ recs, onDone }: { recs: Recs; onDone: () => void }) {
  const [bank, setBank] = useState(''); const [asOf, setAsOf] = useState(today()); const [note, setNote] = useState('')
  const [diff, setDiff] = useState<number | null>(null)
  const act = useAction()
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const h = toHalalas(bank)
    if (h == null) return act.setError('أدخل رصيد البنك')
    setDiff(null)
    let d = 0
    if (await act.run(async () => { d = Number(await api.reconcile(h, asOf, note.trim() || null)) })) {
      setDiff(d); setBank(''); setNote(''); onDone()
    }
  }
  return (
    <Card title="مطابقة الحساب البنكي">
      <form onSubmit={submit}>
        <div className="row">
          <Field label="رصيد البنك (ريال)"><input inputMode="decimal" value={bank} onChange={(e) => setBank(e.target.value)} required /></Field>
          <Field label="بتاريخ"><input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} required /></Field>
          <Field label="ملاحظة"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <button disabled={act.busy}>مطابقة</button>
        </div>
        <Alert>{act.error}</Alert>
        {diff === 0 && <Alert kind="ok">الرصيد مطابق للنظام ✓</Alert>}
        {diff != null && diff !== 0 && (
          <div className="alert" style={{ background: 'var(--warn-bg)', color: 'var(--warn)', borderColor: '#f0dcaa' }}>
            يوجد فرق قدره {sar(diff)} ({diff > 0 ? 'البنك أعلى من النظام' : 'البنك أقل من النظام'}). راجع العمليات غير المسجلة أو سجّل تسوية بالسبب.
          </div>
        )}
      </form>
      {recs.loading && !recs.data ? <Loading /> : recs.error ? <Alert>{recs.error}</Alert> : (
        <div className="table-wrap"><table>
          <thead><tr><th>التاريخ</th><th className="num">رصيد البنك</th><th className="num">نقد النظام</th><th>الفرق</th><th>ملاحظة</th></tr></thead>
          <tbody>
            {(recs.data ?? []).map((r) => (
              <tr key={r.id}>
                <td>{dateLabel(r.as_of)}</td>
                <td className="num">{sar(r.bank_balance)}</td>
                <td className="num">{sar(r.system_cash)}</td>
                <td>{r.difference === 0 ? <Badge tone="good">مطابق</Badge> : <Badge tone="warn">{sar(r.difference)}</Badge>}</td>
                <td className="muted">{r.note}</td>
              </tr>
            ))}
            {recs.data?.length === 0 && <tr><td colSpan={5} className="muted">لا توجد مطابقات بعد.</td></tr>}
          </tbody>
        </table></div>
      )}
    </Card>
  )
}

function AdjustmentCard({ onDone }: { onDone: () => void }) {
  const [amount, setAmount] = useState(''); const [note, setNote] = useState('')
  const act = useAction()
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const h = toHalalas(amount)
    if (h == null || h === 0) return act.setError('أدخل مبلغًا غير صفري (سالب للخصم)')
    if (note.trim().length < 3) return act.setError('اكتب سببًا واضحًا للتسوية')
    if (!confirm(`تسجيل تسوية نقدية بمبلغ ${sar(h)}؟ لا يمكن حذف القيد بعد تسجيله.`)) return
    if (await act.run(() => api.adjustment(h, note.trim()), 'تم تسجيل التسوية')) {
      setAmount(''); setNote(''); onDone()
    }
  }
  return (
    <Card title="تسوية">
      <p className="muted" style={{ margin: 0 }}>لتصحيح فرق نقدي موثّق، مثل رسوم بنكية (مبلغ سالب) أو إيداع غير مصنّف (موجب).</p>
      <form onSubmit={submit}>
        <div className="row">
          <Field label="المبلغ (ريال)" hint="سالب للخصم، موجب للإضافة">
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </Field>
          <Field label="السبب (إلزامي)"><input value={note} onChange={(e) => setNote(e.target.value)} required minLength={3} /></Field>
          <button className="danger" disabled={act.busy}>تسجيل التسوية</button>
        </div>
        <Alert>{act.error}</Alert><Alert kind="ok">{act.ok}</Alert>
      </form>
    </Card>
  )
}

type Ledger = ReturnType<typeof useAsync<Awaited<ReturnType<typeof api.ledger>>>>

function LedgerCard({ ledger, members }: { ledger: Ledger; members: MemberOverview[] }) {
  const names = new Map(members.map((m) => [m.member_id, m.full_name]))
  const cell = (v: number) => (v === 0 ? <span className="muted">—</span> : sar(v))
  return (
    <Card title="سجل القيود" actions={<small className="muted">آخر 200 قيد</small>}>
      {ledger.loading && !ledger.data ? <Loading /> : ledger.error ? <Alert>{ledger.error}</Alert> : (
        <div className="table-wrap"><table>
          <thead><tr><th>التاريخ</th><th>النوع</th><th>العضو</th><th className="num">النقد</th><th className="num">الذمم</th><th className="num">الحقوق</th><th>ملاحظة</th></tr></thead>
          <tbody>
            {(ledger.data ?? []).map((r) => (
              <tr key={r.id}>
                <td>{dateLabel(r.entry_date)}</td>
                <td>{kindLabel[r.kind] ?? r.kind}</td>
                <td>{r.member_id ? names.get(r.member_id) ?? '—' : '—'}</td>
                <td className="num">{cell(r.cash)}</td>
                <td className="num">{cell(r.receivable)}</td>
                <td className="num">{cell(r.equity)}</td>
                <td className="muted">{r.note}</td>
              </tr>
            ))}
            {ledger.data?.length === 0 && <tr><td colSpan={7} className="muted">لا توجد قيود.</td></tr>}
          </tbody>
        </table></div>
      )}
    </Card>
  )
}
