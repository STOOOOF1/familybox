import { useState } from 'react'
import { api, type Loan, type MemberOverview } from '../../lib/api'
import { useAsync } from '../../lib/useAsync'
import { dateLabel, monthLabel, sar } from '../../lib/money'
import { Alert, Badge, Card, Field, Loading, Stat, Stats, useAction } from '../../components/ui'

const nextMonth = () => {
  const d = new Date()
  d.setDate(1)
  d.setMonth(d.getMonth() + 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
const pct = (n: number | null | undefined) => `${new Intl.NumberFormat('ar-SA', { maximumFractionDigits: 2 }).format(n ?? 0)}٪`

function PendingRequest({ loan, member, onDone }: { loan: Loan; member?: MemberOverview; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [first, setFirst] = useState(nextMonth())
  const act = useAction()

  const approve = async () => {
    if (!first) { act.setError('حدد شهر أول قسط'); return }
    if (!confirm('تأكد أنك حوّلت المبلغ للعضو')) return
    if (await act.run(() => api.decideLoan(loan.id, true, note.trim() || null, `${first}-01`))) onDone()
  }
  const reject = async () => {
    if (!confirm('رفض هذا الطلب؟')) return
    if (await act.run(() => api.decideLoan(loan.id, false, note.trim() || null, null))) onDone()
  }

  return (
    <div className="card">
      <p><strong>{member?.full_name ?? 'عضو'}</strong> — {sar(loan.amount)} على {loan.months} شهر <span className="muted">({dateLabel(loan.requested_at)})</span></p>
      <p>الغرض: {loan.purpose}</p>
      {member && (
        <p className="muted">
          حصته {sar(member.equity)} · دين قائم {sar(member.outstanding)} · أشهر متأخرة{' '}
          {member.missed > 0 ? <Badge tone="warn">{member.missed}</Badge> : member.missed}
        </p>
      )}
      <div className="row">
        <Field label="ملاحظة (اختياري)"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Field label="شهر أول قسط"><input type="month" value={first} onChange={(e) => setFirst(e.target.value)} /></Field>
        <button type="button" disabled={act.busy} onClick={approve}>اعتماد</button>
        <button type="button" className="danger" disabled={act.busy} onClick={reject}>رفض</button>
      </div>
      <Alert>{act.error}</Alert>
    </div>
  )
}

export default function TreasurerHome() {
  const { data, error, loading, reload } = useAsync(async () => {
    const [summary, overview, loans] = await Promise.all([api.summary(), api.overview(), api.loans()])
    return { summary, overview, pending: loans.filter((l) => l.status === 'pending') }
  })

  if (loading && !data) return <Loading />
  if (!data) return <Alert>{error ?? "تعذّر تحميل البيانات"}</Alert>

  const { summary: s, overview, pending } = data
  const byId = new Map(overview.map((m) => [m.member_id, m]))

  return (
    <>
      <h1>لوحة الأمين</h1>
      {error && <Alert>{error}</Alert>}
      <Stats>
        <Stat label="إجمالي الصندوق" value={sar(s.assets)} />
        <Stat label="النقد" value={sar(s.cash)} />
        <Stat label="الديون القائمة" value={sar(s.receivables)} hint={`${s.active_loans} قرض قائم`} />
        <Stat label="الاحتياطي" value={sar(s.reserve)} hint={pct(s.reserve_percent)} />
        <Stat label="المتاح للإقراض" value={sar(Math.max(0, s.available))} tone={s.available > 0 ? 'good' : 'warn'} />
        <Stat label="مجموع حصص الأعضاء" value={sar(s.equity)} hint={`${s.active_members} عضو نشط`} />
        {s.unallocated !== 0 && (
          <Stat label="فرق غير مخصص" value={sar(s.unallocated)} tone="warn" hint="الأصول لا تطابق مجموع الحصص — راجع الأرصدة الافتتاحية" />
        )}
      </Stats>

      <Card title={`طلبات بانتظار القرار (${pending.length})`}>
        {pending.length === 0
          ? <p className="muted">لا توجد طلبات حاليًا.</p>
          : pending.map((l) => <PendingRequest key={l.id} loan={l} member={byId.get(l.member_id)} onDone={reload} />)}
      </Card>

      <Card title="الأعضاء">
        <div className="table-wrap"><table>
          <thead><tr><th>الاسم</th><th>الحصة</th><th>نسبة الملكية</th><th>الدين القائم</th><th>أشهر متأخرة</th><th>آخر قسط</th><th></th></tr></thead>
          <tbody>{overview.map((m) => (
            <tr key={m.member_id}>
              <td>{m.full_name}</td>
              <td>{sar(m.equity)}</td>
              <td>{m.ownership_percent === null ? '—' : pct(m.ownership_percent)}</td>
              <td>{sar(m.outstanding)}</td>
              <td>{m.missed > 0 ? <Badge tone="warn">{m.missed}</Badge> : <Badge tone="good">0</Badge>}</td>
              <td>{m.last_period ? monthLabel(m.last_period) : '—'}</td>
              <td>{!m.linked && <Badge tone="muted">لم يسجّل الدخول بعد</Badge>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </Card>
    </>
  )
}
