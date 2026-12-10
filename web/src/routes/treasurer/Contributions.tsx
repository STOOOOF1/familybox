import { Fragment, useState, type FormEvent } from 'react'
import { api, type MemberOverview } from '../../lib/api'
import { sar, toHalalas, monthLabel, thisMonth, today } from '../../lib/money'
import { useAsync } from '../../lib/useAsync'
import { Alert, Badge, Card, Field, Hint, Loading, PageHead, Stat, Stats, useAction } from '../../components/ui'
import Icon from '../../components/Icon'

type Form = { memberId: string; amount: string; date: string; note: string }

export default function Contributions() {
  const [month, setMonth] = useState(thisMonth().slice(0, 7))
  const period = `${month}-01`

  const { data, error, loading, reload } = useAsync(async () => {
    const [summary, overview, ledger] = await Promise.all([api.summary(), api.overview(), api.ledger()])
    const late = overview.filter((m) => m.status === 'active' && m.missed > 0)
    const missed = Object.fromEntries(await Promise.all(
      late.map(async (m) => [m.member_id, await api.missedMonths(m.member_id)] as const)))
    return { summary, overview, ledger, late, missed: missed as Record<string, string[]> }
  })

  const [form, setForm] = useState<Form | null>(null)
  const act = useAction()

  const installment = data?.summary.monthly_installment ?? 0
  const members: MemberOverview[] = (data?.overview ?? []).filter(
    (m) => m.status === 'active' && m.contributions_start.slice(0, 7) <= month)
  const paidBy = new Map<string, number>()
  for (const e of data?.ledger ?? []) {
    if (e.kind === 'contribution' && e.member_id && e.period_month?.slice(0, 7) === month)
      paidBy.set(e.member_id, (paidBy.get(e.member_id) ?? 0) + e.cash)
  }
  const collected = members.reduce((s, m) => s + (paidBy.get(m.member_id) ?? 0), 0)
  const expected = installment * members.length
  const paidCount = members.filter((m) => (paidBy.get(m.member_id) ?? 0) > 0).length

  const open = (m: MemberOverview) => {
    act.setError(null); act.setOk(null)
    setForm({ memberId: m.member_id, amount: installment ? String(installment / 100) : '', date: today(), note: '' })
  }

  async function submit(e: FormEvent, m: MemberOverview) {
    e.preventDefault()
    if (!form) return
    const amount = toHalalas(form.amount)
    if (!amount || amount <= 0) return act.setError('أدخلي مبلغًا صحيحًا')
    if (!form.date) return act.setError('حددي تاريخ الدفع')
    const already = paidBy.get(m.member_id) ?? 0
    if (already > 0 && !confirm(`سُجّل لـ«${m.full_name}» ${sar(already)} عن ${monthLabel(period)}. هل تريدين تسجيل دفعة إضافية؟`)) return
    const ok = await act.run(
      () => api.contribution(m.member_id, amount, period, form.date, form.note.trim() || null),
      `تم تسجيل ${sar(amount)} لـ«${m.full_name}» عن ${monthLabel(period)}`)
    if (ok) { setForm(null); reload() }
  }

  return (
    <>
      <PageHead icon="calendar" title="الأقساط الشهرية" sub="تسجيل أقساط الأعضاء ومتابعة المتأخرين" />
      <Hint>اختاري الشهر، ثم اضغطي «تسجيل» أمام كل عضو دفع قسطه. لا غرامة على التأخير.</Hint>
      <Alert>{error}</Alert>
      {data && installment === 0 && <Alert kind="info">حددي القسط الشهري من الإعدادات</Alert>}
      <Alert kind="ok">{act.ok}</Alert>

      <Card title={`أقساط ${monthLabel(period)}`} actions={
        <label className="field" style={{ minWidth: 180 }}>
          <span>الشهر</span>
          <input type="month" value={month} onChange={(e) => { if (e.target.value) { setMonth(e.target.value); setForm(null) } }} />
        </label>}>
        {loading && !data ? <Loading /> : (
          <>
            <Stats>
              <Stat icon="cash" label="المحصّل هذا الشهر" value={sar(collected)}
                tone={expected > 0 && collected >= expected ? 'good' : undefined} />
              <Stat icon="chart" label="المتوقع" value={sar(expected)} hint={`${members.length} عضو × ${sar(installment)}`} />
              <Stat icon="users" label="دفعوا" value={`${paidCount} / ${members.length}`}
                tone={paidCount < members.length ? 'warn' : 'good'} />
            </Stats>
            {!members.length ? <p className="muted">لا يوجد أعضاء نشطون مطالبون بقسط هذا الشهر.</p> : (
              <div className="table-wrap"><table>
                <thead><tr><th>العضو</th><th>المدفوع لهذا الشهر</th><th>الأشهر المتأخرة</th><th></th></tr></thead>
                <tbody>{members.map((m) => {
                  const paid = paidBy.get(m.member_id) ?? 0
                  const editing = form?.memberId === m.member_id
                  return (
                    <Fragment key={m.member_id}>
                      <tr>
                        <td>{m.full_name}</td>
                        <td className="num">{paid > 0
                          ? <Badge tone={installment && paid < installment ? 'warn' : 'good'}>{sar(paid)}</Badge>
                          : <Badge tone="muted">لم يدفع</Badge>}</td>
                        <td>{m.missed > 0 ? <Badge tone="warn">{m.missed} شهر</Badge> : <Badge tone="good">لا يوجد</Badge>}</td>
                        <td>{!editing && <button className="btn sm" onClick={() => open(m)}><Icon name="plus" size={16} />تسجيل</button>}</td>
                      </tr>
                      {editing && form && (
                        <tr><td colSpan={4}>
                          <form onSubmit={(e) => submit(e, m)}>
                            <div className="row">
                              <Field label="المبلغ (ريال)">
                                <input inputMode="decimal" value={form.amount} autoFocus
                                  onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
                              </Field>
                              <Field label="تاريخ الدفع">
                                <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
                              </Field>
                              <Field label="ملاحظة (اختياري)">
                                <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                              </Field>
                            </div>
                            <Alert>{act.error}</Alert>
                            <div className="row">
                              <button className="btn" disabled={act.busy}><Icon name="check" size={18} />{act.busy ? 'جارٍ التسجيل…' : `تسجيل عن ${monthLabel(period)}`}</button>
                              <button type="button" className="btn secondary" onClick={() => setForm(null)}>إلغاء</button>
                            </div>
                          </form>
                        </td></tr>
                      )}
                    </Fragment>
                  )
                })}</tbody>
              </table></div>
            )}
          </>
        )}
      </Card>

      <Card title="المتأخرون">
        <p className="muted">أشهر لم يُسجَّل لها قسط حتى الآن — بلا غرامة، يُدفع القسط نفسه فقط.</p>
        {loading && !data ? <Loading /> : !data?.late.length ? <p className="muted">لا يوجد متأخرون.</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>العضو</th><th>عدد الأشهر</th><th>الأشهر</th><th>المستحق (بلا غرامة)</th></tr></thead>
            <tbody>{data.late.map((m) => (
              <tr key={m.member_id}>
                <td>{m.full_name}</td>
                <td><Badge tone="warn">{m.missed}</Badge></td>
                <td>{(data.missed[m.member_id] ?? []).map((d) => monthLabel(d.slice(0, 10))).join('، ')}</td>
                <td className="num">{sar(m.missed * installment)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
    </>
  )
}
