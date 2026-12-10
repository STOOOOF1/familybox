import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api, statusLabel, type Loan, type ScheduleRow } from '../../lib/api'
import { sar, toHalalas, today, dateLabel } from '../../lib/money'
import { useAsync } from '../../lib/useAsync'
import { Alert, Badge, Card, Field, Hint, Loading, LoanScheduleTable, PageHead, useAction } from '../../components/ui'
import Icon from '../../components/Icon'

type Tab = 'active' | 'repaid' | 'all'
type Row = { loan: Loan; schedule: ScheduleRow[] }

const curMonth = () => new Date().toISOString().slice(0, 7)
const paidOf = (s: ScheduleRow[]) => s.reduce((a, r) => a + r.paid, 0)
const overdueOf = (s: ScheduleRow[]) => s.filter((r) => r.paid < r.amount && r.due_month.slice(0, 7) < curMonth()).length
const nextDue = (s: ScheduleRow[]) => {
  const r = s.find((x) => x.paid < x.amount)
  return r ? r.amount - r.paid : 0
}

export default function Loans() {
  const [tab, setTab] = useState<Tab>('active')
  const [open, setOpen] = useState<string | null>(null)
  const { data, error, loading, reload } = useAsync(async () => {
    const [loans, overview] = await Promise.all([api.loans(), api.overview()])
    const shown = loans.filter((l) => l.status === 'active' || l.status === 'repaid')
    const schedules = await Promise.all(shown.map((l) => api.schedule(l.id)))
    const names = new Map(overview.map((m) => [m.member_id, m.full_name]))
    return {
      rows: shown.map((loan, i): Row => ({ loan, schedule: schedules[i] })),
      pending: loans.filter((l) => l.status === 'pending').length,
      names,
    }
  })

  const head = <PageHead icon="coins" title="القروض" sub="القروض القائمة وجداول سدادها وتسجيل الدفعات" />
  if (loading && !data) return <div>{head}<Loading /></div>
  if (error && !data) return <div>{head}<Alert>{error}</Alert></div>
  if (!data) return null

  const rows = data.rows.filter((r) => tab === 'all' || r.loan.status === tab)
  const tabs: [Tab, string][] = [['active', 'قائمة'], ['repaid', 'مسددة'], ['all', 'الكل']]

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      {head}
      <Hint>
        عند استلام سداد من عضو افتحي القرض واضغطي «تسجيل سداد». الديون القديمة مسجلة باسم «دين سابق»
        ومستحقة في يناير ٢٠٢٧ (رجب ١٤٤٨هـ) ويمكن سدادها على دفعات.
      </Hint>
      {data.pending > 0 && (
        <Alert kind="info">
          <Link to="/t">طلبات بانتظار القرار ({data.pending})</Link>
        </Alert>
      )}
      <div className="row" role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? '' : 'secondary'} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {error && <Alert>{error}</Alert>}
      {rows.length === 0 && <p className="muted">لا توجد قروض في هذا التصنيف.</p>}
      {rows.map(({ loan, schedule }) => {
        const paid = paidOf(schedule)
        const outstanding = loan.amount - paid
        const pct = loan.amount > 0 ? Math.min(100, Math.round((paid / loan.amount) * 100)) : 0
        const overdue = overdueOf(schedule)
        const isOpen = open === loan.id
        return (
          <Card
            key={loan.id}
            title={<>
              {data.names.get(loan.member_id) ?? '—'}{' '}
              <Badge tone={loan.status === 'repaid' ? 'good' : undefined}>{statusLabel[loan.status]}</Badge>{' '}
              {loan.is_opening && <Badge tone="muted">دين سابق</Badge>}{' '}
              {overdue > 0 && <Badge tone="warn">{overdue} قسط متأخر</Badge>}
            </>}
            actions={<button className={isOpen ? 'btn secondary sm' : 'btn sm'} onClick={() => setOpen(isOpen ? null : loan.id)}>
              <Icon name={isOpen ? 'x' : 'cash'} size={16} />{isOpen ? 'إخفاء' : 'التفاصيل وتسجيل سداد'}</button>}
          >
            <div className="row" style={{ gap: '1.5rem' }}>
              <span>المبلغ: <strong>{sar(loan.amount)}</strong></span>
              <span>المتبقي: <strong>{sar(outstanding)}</strong></span>
              <span>عدد الدفعات: {loan.months}</span>
              <span className="muted">{dateLabel(loan.requested_at)}</span>
            </div>
            {loan.purpose && <p className="muted" style={{ margin: 0 }}>الغرض: {loan.purpose}</p>}
            <div className="progress" title={`${pct}%`}><span style={{ width: `${pct}%` }} /></div>
            {isOpen && (
              <>
                <LoanScheduleTable rows={schedule} />
                {loan.status === 'active' && outstanding > 0 && (
                  <RepaymentForm loan={loan} defaultAmount={nextDue(schedule)} max={outstanding} onDone={reload} />
                )}
              </>
            )}
          </Card>
        )
      })}
    </div>
  )
}

function RepaymentForm({ loan, defaultAmount, max, onDone }: { loan: Loan; defaultAmount: number; max: number; onDone: () => void }) {
  const [amount, setAmount] = useState(String(defaultAmount / 100))
  useEffect(() => { setAmount(String(defaultAmount / 100)) }, [defaultAmount])
  const [date, setDate] = useState(today())
  const [note, setNote] = useState('')
  const act = useAction()
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const h = toHalalas(amount)
    if (!h || h <= 0) return act.setError('أدخلي مبلغًا صحيحًا')
    if (h > max) return act.setError(`المبلغ أكبر من المتبقي (${sar(max)})`)
    if (await act.run(() => api.repayment(loan.id, h, date, note.trim() || null), 'تم تسجيل السداد')) {
      setNote('')
      onDone()
    }
  }
  return (
    <form onSubmit={submit}>
      <h3 style={{ fontSize: '1rem' }}>تسجيل سداد</h3>
      <div className="row">
        <Field label="المبلغ (ريال)" hint="افتراضيًا: باقي القسط القادم">
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </Field>
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="ملاحظة">
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <button className="btn" disabled={act.busy}><Icon name="check" size={18} />{act.busy ? 'جارٍ الحفظ…' : 'تسجيل السداد'}</button>
      </div>
      <Alert>{act.error}</Alert>
      <Alert kind="ok">{act.ok}</Alert>
    </form>
  )
}
