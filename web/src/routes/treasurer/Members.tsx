import { useState, type FormEvent } from 'react'
import { api, type Member } from '../../lib/api'
import { monthLabel, thisMonth } from '../../lib/money'
import { useAsync } from '../../lib/useAsync'
import { Alert, Badge, Card, Field, Loading, useAction } from '../../components/ui'

type Draft = {
  id?: string; user_id: string | null; full_name: string; email: string; phone: string
  role: Member['role']; status: Member['status']; month: string
}

const blank = (): Draft => ({
  user_id: null, full_name: '', email: '', phone: '', role: 'member', status: 'active',
  month: thisMonth().slice(0, 7),
})

const fromMember = (m: Member): Draft => ({
  id: m.id, user_id: m.user_id, full_name: m.full_name, email: m.email, phone: m.phone ?? '',
  role: m.role, status: m.status, month: m.contributions_start.slice(0, 7),
})

export default function Members() {
  const { data, error, loading, reload } = useAsync(() => api.members())
  const [draft, setDraft] = useState<Draft | null>(null)
  const act = useAction()

  const original = draft?.id ? data?.find((m) => m.id === draft.id) : undefined
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d))

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!draft) return
    const name = draft.full_name.trim()
    const email = draft.email.trim().toLowerCase()
    if (!name) return act.setError('الاسم مطلوب')
    if (!/^\S+@\S+\.\S+$/.test(email)) return act.setError('البريد الإلكتروني غير صالح')
    if (!/^\d{4}-\d{2}$/.test(draft.month)) return act.setError('حدد شهر بداية الأقساط')

    const becomesTreasurer = draft.role === 'treasurer' && original?.role !== 'treasurer'
    if (becomesTreasurer && !confirm(`سيصبح «${name}» أمينًا للصندوق بصلاحيات كاملة. هل أنت متأكد؟`)) return
    const wasTreasurer = original?.role === 'treasurer'
    if (wasTreasurer && draft.status === 'inactive' && original?.status !== 'inactive'
      && !confirm(`«${name}» أمين الصندوق. إيقافه قد يفقده الوصول إلى إدارة الصندوق. هل أنت متأكد؟`)) return
    if (wasTreasurer && draft.role !== 'treasurer'
      && !confirm(`سيتم سحب صلاحية الأمين من «${name}». هل أنت متأكد؟`)) return

    const row: Partial<Member> & { email: string; full_name: string } = {
      full_name: name,
      email: draft.user_id ? (original?.email ?? email) : email,
      phone: draft.phone.trim() || null,
      role: draft.role,
      status: draft.status,
      contributions_start: `${draft.month}-01`,
    }
    if (draft.id) row.id = draft.id
    const ok = await act.run(() => api.saveMember(row), draft.id ? 'تم حفظ التعديلات' : 'تمت إضافة العضو')
    if (ok) { setDraft(null); reload() }
  }

  return (
    <>
      <h1>الأعضاء</h1>
      <Alert kind="info">أضف بريد العضو، ثم يدخل هو بنفس البريد برمز يصله</Alert>
      <Alert>{error}</Alert>
      <Alert kind="ok">{act.ok}</Alert>

      {draft && (
        <Card title={draft.id ? `تعديل: ${original?.full_name ?? ''}` : 'إضافة عضو'}>
          <form onSubmit={save}>
            <div className="row">
              <Field label="الاسم الكامل">
                <input value={draft.full_name} onChange={(e) => set('full_name', e.target.value)} required />
              </Field>
              <Field label="البريد الإلكتروني"
                hint={draft.user_id ? 'لا يمكن تغيير البريد بعد أن سجّل العضو الدخول' : 'يدخل العضو بهذا البريد'}>
                <input type="email" dir="ltr" value={draft.email} disabled={!!draft.user_id}
                  onChange={(e) => set('email', e.target.value)} required />
              </Field>
              <Field label="الجوال (اختياري)">
                <input type="tel" dir="ltr" value={draft.phone} onChange={(e) => set('phone', e.target.value)} />
              </Field>
            </div>
            <div className="row">
              <Field label="الدور">
                <select value={draft.role} onChange={(e) => set('role', e.target.value as Member['role'])}>
                  <option value="member">عضو</option>
                  <option value="treasurer">أمين</option>
                </select>
              </Field>
              <Field label="الحالة">
                <select value={draft.status} onChange={(e) => set('status', e.target.value as Member['status'])}>
                  <option value="active">نشط</option>
                  <option value="inactive">موقوف</option>
                </select>
              </Field>
              <Field label="بداية الأقساط" hint="أول شهر يُطالب فيه العضو بالقسط">
                <input type="month" value={draft.month} onChange={(e) => set('month', e.target.value)} required />
              </Field>
            </div>
            <Alert>{act.error}</Alert>
            <div className="row">
              <button disabled={act.busy}>{act.busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
              <button type="button" className="secondary" onClick={() => { setDraft(null); act.setError(null) }}>إلغاء</button>
            </div>
          </form>
        </Card>
      )}

      <Card title="قائمة الأعضاء" actions={!draft &&
        <button onClick={() => { act.setOk(null); act.setError(null); setDraft(blank()) }}>إضافة عضو</button>}>
        {loading && !data ? <Loading /> : !data?.length ? <p className="muted">لا يوجد أعضاء بعد.</p> : (
          <div className="table-wrap"><table>
            <thead><tr>
              <th>الاسم</th><th>البريد</th><th>الجوال</th><th>الدور</th><th>الحالة</th>
              <th>بداية الأقساط</th><th>الدخول</th><th></th>
            </tr></thead>
            <tbody>{data.map((m) => (
              <tr key={m.id}>
                <td>{m.full_name}</td>
                <td dir="ltr">{m.email}</td>
                <td dir="ltr">{m.phone ?? '—'}</td>
                <td>{m.role === 'treasurer' ? <Badge>أمين</Badge> : 'عضو'}</td>
                <td>{m.status === 'active' ? <Badge tone="good">نشط</Badge> : <Badge tone="muted">موقوف</Badge>}</td>
                <td>{monthLabel(m.contributions_start)}</td>
                <td>{m.user_id ? <Badge tone="good">سجّل الدخول</Badge> : <Badge tone="muted">لم يدخل بعد</Badge>}</td>
                <td><button className="link" onClick={() => {
                  act.setOk(null); act.setError(null); setDraft(fromMember(m))
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}>تعديل</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
    </>
  )
}
