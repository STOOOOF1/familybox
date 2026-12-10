import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, type Loan, type MemberOverview } from '../../lib/api'
import { useAsync } from '../../lib/useAsync'
import { useAuth } from '../../lib/auth'
import { dateLabel, monthLabel, sar } from '../../lib/money'
import { displayPhone } from '../../lib/phone'
import { Alert, Badge, Card, Field, Hint, Loading, PageHead, Stat, Stats, useAction } from '../../components/ui'
import Icon from '../../components/Icon'

type SetupStep = { key: string; title: string; note: ReactNode; done: boolean; to: string; action: string }

function SetupChecklist({ steps }: { steps: SetupStep[] }) {
  const done = steps.filter((x) => x.done).length
  if (done === steps.length) return null
  return (
    <Card title="خطوات تجهيز الصندوق" actions={<Badge tone="warn">{done}/{steps.length} مكتملة</Badge>}>
      <ul className="checklist">
        {steps.map((x) => (
          <li key={x.key} className={x.done ? 'done' : ''}>
            <span className="ck"><Icon name={x.done ? 'check' : 'circle'} size={16} /></span>
            <div className="body">
              <strong>{x.title}</strong>
              <small>{x.note}</small>
            </div>
            {!x.done && <Link className="btn sm secondary" to={x.to}>{x.action}</Link>}
          </li>
        ))}
      </ul>
    </Card>
  )
}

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
      <p><strong>{member?.full_name ?? 'عضو'}</strong> — {sar(loan.amount)} على {loan.months} دفعات شهرية <span className="muted">({dateLabel(loan.requested_at)})</span></p>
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
  const { member: me } = useAuth()
  const { data, error, loading, reload } = useAsync(async () => {
    const [summary, overview, loans, members, recs] = await Promise.all([
      api.summary(), api.overview(), api.loans(), api.members(), api.reconciliations(),
    ])
    return { summary, overview, members, recs, pending: loans.filter((l) => l.status === 'pending') }
  })

  if (loading && !data) return <Loading />
  if (!data) return <Alert>{error ?? "تعذّر تحميل البيانات"}</Alert>

  const { summary: s, overview, members, recs, pending } = data
  const byId = new Map(overview.map((m) => [m.member_id, m]))
  const firstName = me?.full_name.trim().split(/\s+/)[0] ?? ''

  const active = members.filter((m) => m.status === 'active')
  const noPhone = active.filter((m) => !m.phone)
  const notLinked = active.filter((m) => !m.user_id)
  const names = (list: { full_name: string }[]) => list.map((m) => m.full_name).join('، ')
  const steps: SetupStep[] = [
    {
      key: 'phones', title: 'أدخلي أرقام جوالات الأعضاء', done: noPhone.length === 0, to: '/t/members', action: 'الأعضاء',
      note: noPhone.length ? `ناقص: ${names(noPhone)}` : 'كل الأعضاء لديهم أرقام جوالات',
    },
    {
      key: 'invites', title: 'أرسلي رموز الدعوة للأعضاء', done: notLinked.length === 0, to: '/t/members', action: 'الأعضاء',
      note: notLinked.length
        ? <>لم يفعّلوا حساباتهم: {names(notLinked)} — من صفحة الأعضاء اضغطي «إصدار رمز دعوة» ثم أرسليه بواتساب</>
        : 'كل الأعضاء فعّلوا حساباتهم',
    },
    {
      key: 'installment', title: 'حدّدي القسط الشهري', done: s.monthly_installment > 0, to: '/t/settings', action: 'الإعدادات',
      note: s.monthly_installment > 0 ? `القسط الحالي ${sar(s.monthly_installment)}` : 'لم يُحدَّد مبلغ القسط الشهري بعد',
    },
    {
      key: 'equity', title: 'سجّلي مجموع ما دفعه كل عضو سابقًا', done: s.unallocated === 0, to: '/t/settings', action: 'الإعدادات',
      note: `مبلغ غير موزّع على الأعضاء: ${sar(s.unallocated)} — يُوزَّع حسب ما دفعه كل عضو من أقساط قبل النظام، لتظهر نسبة ملكية كل عضو`,
    },
    {
      key: 'reconcile', title: 'طابقي الرصيد الفعلي (البنك + النقد بيدك)', done: recs.length > 0, to: '/t/settings', action: 'الإعدادات',
      note: `أدخل رصيد الحساب + النقد الذي بيدك (المجموع الحالي في النظام ${sar(s.cash)})`,
    },
  ]

  return (
    <>
      <PageHead icon="chart" title="لوحة الأمين" sub={`مرحبًا ${firstName} — هنا ملخص الصندوق وما يحتاج متابعتك`} />
      {error && <Alert>{error}</Alert>}

      <SetupChecklist steps={steps} />

      <Hint>
        <strong>إرشادات يومية</strong>
        <ul style={{ margin: '.3rem 0 0', paddingInlineStart: '1.1rem' }}>
          <li>كل شهر: سجّلي الأقساط من «الأقساط»</li>
          <li>عند طلب قرض: يظهر هنا للقبول أو الرفض، وحوّلي المبلغ قبل القبول</li>
          <li>عند سداد دين: سجّليه من «القروض»</li>
          <li>آخر كل شهر: طابقي الرصيد من «الإعدادات»</li>
        </ul>
      </Hint>

      <Stats>
        <Stat icon="wallet" label="إجمالي الصندوق" value={sar(s.assets)} />
        <Stat icon="bank" label="النقد" value={sar(s.cash)} />
        <Stat icon="coins" label="الديون القائمة" value={sar(s.receivables)} hint={`${s.active_loans} قرض قائم`} />
        <Stat icon="scale" label="الاحتياطي" value={sar(s.reserve)} hint={pct(s.reserve_percent)} />
        <Stat icon="hand" label="المتاح للإقراض" value={sar(Math.max(0, s.available))} tone={s.available > 0 ? 'good' : 'warn'} />
        <Stat icon="users" label="مجموع حصص الأعضاء" value={sar(s.equity)} hint={`${s.active_members} عضو نشط`} />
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
          <thead><tr><th>الاسم</th><th>الجوال</th><th>الحصة</th><th>نسبة الملكية</th><th>الدين القائم</th><th>أشهر متأخرة</th><th>آخر قسط</th><th></th></tr></thead>
          <tbody>{overview.map((m) => (
            <tr key={m.member_id}>
              <td>{m.full_name}</td>
              <td>{m.phone ? <span dir="ltr">{displayPhone(m.phone)}</span> : '—'}</td>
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
