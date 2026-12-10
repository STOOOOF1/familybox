import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useAsync } from '../lib/useAsync'
import { api, statusLabel, kindLabel, type Loan, type LedgerEntry } from '../lib/api'
import { sar, monthLabel, dateLabel } from '../lib/money'
import { Card, Stat, Stats, Alert, Loading, Badge, useAction, LoanScheduleTable, PageHead, Hint } from '../components/ui'
import Icon from '../components/Icon'

const statusTone: Record<Loan['status'], 'good' | 'warn' | 'bad' | 'muted' | undefined> = {
  pending: 'warn', active: undefined, repaid: 'good', rejected: 'bad', cancelled: 'muted',
}

const pct = new Intl.NumberFormat('ar-SA', { maximumFractionDigits: 2 })

function LoanSchedule({ loanId }: { loanId: string }) {
  const { data, error, loading } = useAsync(() => api.schedule(loanId), [loanId])
  if (loading) return <Loading />
  if (error) return <Alert>{error}</Alert>
  if (!data?.length) return <p className="muted">لا يوجد جدول سداد.</p>
  return <LoanScheduleTable rows={data} />
}

function LoanItem({ loan, paid, onChanged }: { loan: Loan; paid: number; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const act = useAction()
  const hasSchedule = loan.status === 'active' || loan.status === 'repaid'
  const paidAmt = loan.status === 'repaid' ? loan.amount : Math.min(paid, loan.amount)
  const ratio = loan.amount > 0 ? Math.round((paidAmt / loan.amount) * 100) : 0

  const cancel = async () => {
    if (!confirm('هل تريد إلغاء طلب القرض؟')) return
    if (await act.run(() => api.cancelLoan(loan.id))) onChanged()
  }

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <strong>{sar(loan.amount)}</strong>
        <Badge tone={statusTone[loan.status]}>{statusLabel[loan.status]}</Badge>
      </div>
      <p>{loan.purpose}</p>
      <p className="muted">
        {loan.is_opening ? 'دين سابق' : `تاريخ الطلب: ${dateLabel(loan.requested_at)}`} · {loan.months} دفعات شهرية
      </p>
      {loan.decision_note && <p className="muted">ملاحظة أمين الصندوق: {loan.decision_note}</p>}
      {hasSchedule && (
        <>
          <div className="progress" aria-label={`نسبة السداد ${ratio}٪`}><span style={{ width: `${ratio}%` }} /></div>
          <p className="muted">سُدِّد {sar(paidAmt)} من {sar(loan.amount)} — المتبقي {sar(loan.amount - paidAmt)}</p>
          <button type="button" className="link" onClick={() => setOpen((o) => !o)}>
            {open ? 'إخفاء جدول السداد' : 'جدول السداد'}
          </button>
          {open && <LoanSchedule loanId={loan.id} />}
        </>
      )}
      {loan.status === 'pending' && (
        <div className="row">
          <button type="button" className="danger" disabled={act.busy} onClick={cancel}>
            {act.busy ? 'جارٍ الإلغاء…' : 'إلغاء الطلب'}
          </button>
        </div>
      )}
      <Alert>{act.error}</Alert>
    </div>
  )
}

function entryAmount(e: LedgerEntry) {
  if (e.equity) return e.equity
  if (e.receivable) return Math.abs(e.receivable)
  return Math.abs(e.cash)
}

export default function MemberDashboard() {
  const { member } = useAuth()
  const id = member?.id ?? ''
  const summary = useAsync(() => api.summary(), [])
  const overview = useAsync(() => api.overview(), [])
  const missed = useAsync(() => (id ? api.missedMonths(id) : Promise.resolve([] as string[])), [id])
  const loans = useAsync(() => (id ? api.loans(id) : Promise.resolve([] as Loan[])), [id])
  const ledger = useAsync(() => (id ? api.ledger(id) : Promise.resolve([] as LedgerEntry[])), [id])

  if (!member) return <Loading />
  const firstName = member.full_name.trim().split(/\s+/)[0]
  const s = summary.data
  const me = overview.data?.find((r) => r.member_id === member.id)

  const paidByLoan = new Map<string, number>()
  for (const e of ledger.data ?? []) {
    if (e.kind === 'loan_repayment' && e.loan_id) {
      paidByLoan.set(e.loan_id, (paidByLoan.get(e.loan_id) ?? 0) - e.receivable)
    }
  }

  const missedList = missed.data ?? []

  return (
    <>
      <PageHead icon="home" title={`مرحبًا، ${firstName}`} sub="ملخص حسابك في صندوق العائلة" />

      <Hint>يمكنك طلب قرض حسن بلا أي زيادة من «طلب قرض». الأقساط والسداد يسجّلها أمين الصندوق.</Hint>

      <Card title="الصندوق">
        {summary.loading && !s ? <Loading /> : summary.error ? <Alert>{summary.error}</Alert> : s && (
          <Stats>
            <Stat icon="wallet" label="إجمالي الصندوق" value={sar(s.assets)} />
            <Stat icon="bank" label="النقد في الحساب" value={sar(s.cash)} />
            <Stat icon="coins" label="ديون قائمة على الأعضاء" value={sar(s.receivables)} />
            <Stat icon="hand" label="المتاح للإقراض الآن" value={sar(s.available)} hint={`بعد احتياطي ${pct.format(s.reserve_percent)}٪`} />
            <Stat icon="calendar" label="القسط الشهري" value={sar(s.monthly_installment)} />
          </Stats>
        )}
      </Card>

      <Card title="حسابي">
        {overview.loading && !overview.data ? <Loading /> : overview.error ? <Alert>{overview.error}</Alert> : me ? (
          <>
            <Stats>
              <Stat icon="coins" label="مجموع أقساطي" value={sar(me.equity)} />
              <Stat icon="chart" label="نسبة ملكيتي"
                value={me.ownership_percent == null ? '—' : `${pct.format(me.ownership_percent)}٪`}
                hint={me.ownership_percent == null ? 'لم تُسجَّل أقساطك السابقة بعد' : undefined} />
              <Stat icon={me.outstanding > 0 ? 'alert' : 'coins'} label="ديني القائم" value={sar(me.outstanding)} tone={me.outstanding > 0 ? 'warn' : undefined} />
              <Stat icon="clock" label="أشهر متأخرة" value={pct.format(me.missed)} tone={me.missed > 0 ? 'bad' : 'good'} />
            </Stats>
            {missed.error && <Alert>{missed.error}</Alert>}
            {missedList.length > 0 && (
              <Alert kind="info">
                الأشهر المتأخرة: {missedList.map((m) => monthLabel(m)).join('، ')}
              </Alert>
            )}
          </>
        ) : <p className="muted">لا توجد بيانات لحسابك بعد.</p>}
      </Card>

      <Card title="قروضي" actions={<Link to="/loan" className="btn"><Icon name="hand" size={18} />طلب قرض حسن</Link>}>
        {loans.loading && !loans.data ? <Loading /> : loans.error ? <Alert>{loans.error}</Alert> :
          !loans.data?.length ? <p className="muted">لا توجد قروض.</p> : (
            loans.data.map((l) => (
              <LoanItem key={l.id} loan={l} paid={paidByLoan.get(l.id) ?? 0}
                onChanged={() => { loans.reload(); summary.reload() }} />
            ))
          )}
      </Card>

      <Card title="حركاتي">
        {ledger.loading && !ledger.data ? <Loading /> : ledger.error ? <Alert>{ledger.error}</Alert> :
          !ledger.data?.length ? <p className="muted">لا توجد حركات بعد.</p> : (
            <div className="table-wrap"><table>
              <thead><tr><th>التاريخ</th><th>النوع</th><th className="num">المبلغ</th><th>ملاحظة</th></tr></thead>
              <tbody>{ledger.data.map((e) => (
                <tr key={e.id}>
                  <td>{dateLabel(e.entry_date)}</td>
                  <td>
                    {kindLabel[e.kind] ?? e.kind}
                    {e.period_month && <small className="muted"> ({monthLabel(e.period_month)})</small>}
                  </td>
                  <td className="num">{sar(entryAmount(e))}</td>
                  <td>{e.note ?? ''}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
      </Card>
    </>
  )
}
