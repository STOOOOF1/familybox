import { useState, type FormEvent } from 'react'
import { api, type Member } from '../../lib/api'
import { dateLabel, monthLabel, thisMonth } from '../../lib/money'
import { displayPhone, normalizePhone, waLink } from '../../lib/phone'
import { useAsync } from '../../lib/useAsync'
import { Alert, Badge, Card, Field, Hint, Loading, PageHead, useAction } from '../../components/ui'
import Icon from '../../components/Icon'

type Draft = {
  id?: string; user_id: string | null; full_name: string; email: string; phone: string
  role: Member['role']; status: Member['status']; month: string
}

const blank = (): Draft => ({
  user_id: null, full_name: '', email: '', phone: '', role: 'member', status: 'active',
  month: thisMonth().slice(0, 7),
})

const fromMember = (m: Member): Draft => ({
  id: m.id, user_id: m.user_id, full_name: m.full_name, email: m.email ?? '', phone: displayPhone(m.phone),
  role: m.role, status: m.status, month: m.contributions_start.slice(0, 7),
})

export default function Members() {
  const { data, error, loading, reload } = useAsync(() => api.members())
  const [draft, setDraft] = useState<Draft | null>(null)
  const [invite, setInvite] = useState<{ name: string; phone: string; code: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const act = useAction()

  const original = draft?.id ? data?.find((m) => m.id === draft.id) : undefined
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d))

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!draft) return
    const name = draft.full_name.trim()
    const email = draft.email.trim().toLowerCase()
    if (!name) return act.setError('الاسم مطلوب')
    let phone: string | null
    if (draft.user_id) phone = original?.phone ?? null
    else if (!draft.phone.trim()) phone = null
    else {
      phone = normalizePhone(draft.phone)
      if (!phone) return act.setError('رقم جوال سعودي غير صحيح، مثل 05XXXXXXXX')
    }
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return act.setError('البريد الإلكتروني غير صالح')
    if (!/^\d{4}-\d{2}$/.test(draft.month)) return act.setError('حدد شهر بداية الأقساط')

    const becomesTreasurer = draft.role === 'treasurer' && original?.role !== 'treasurer'
    if (becomesTreasurer && !confirm(`سيصبح «${name}» أمينًا للصندوق بصلاحيات كاملة. هل أنت متأكد؟`)) return
    const wasTreasurer = original?.role === 'treasurer'
    if (wasTreasurer && draft.status === 'inactive' && original?.status !== 'inactive'
      && !confirm(`«${name}» أمين الصندوق. إيقافه قد يفقده الوصول إلى إدارة الصندوق. هل أنت متأكد؟`)) return
    if (wasTreasurer && draft.role !== 'treasurer'
      && !confirm(`سيتم سحب صلاحية الأمين من «${name}». هل أنت متأكد؟`)) return

    const row = {
      full_name: name,
      phone,
      email: email || null,
      role: draft.role,
      status: draft.status,
      contributions_start: `${draft.month}-01`,
    } as Parameters<typeof api.saveMember>[0]
    if (draft.id) row.id = draft.id
    const ok = await act.run(() => api.saveMember(row), draft.id ? 'تم حفظ التعديلات' : 'تمت إضافة العضو')
    if (ok) { setDraft(null); reload() }
  }

  async function issueInvite(m: Member) {
    const phone = m.phone
    if (!phone) return act.setError(`أضيفي رقم جوال «${m.full_name}» أولًا بالضغط على «تعديل»`)
    const msg = m.user_id
      ? `إعادة تعيين الرمز السري لـ«${m.full_name}»: سيُصدر رمز جديد صالح 7 أيام يستخدمه العضو لاختيار رمز سري جديد. متابعة؟`
      : `إصدار رمز دعوة لـ«${m.full_name}» صالح 7 أيام؟ أي رمز سابق لم يُستخدم سيُلغى.`
    if (!confirm(msg)) return
    setInvite(null); setCopied(false)
    let code = ''
    const ok = await act.run(async () => { code = await api.createInvite(m.id) })
    if (ok && code) {
      setInvite({ name: m.full_name, phone, code })
      window.scrollTo({ top: 0, behavior: 'smooth' })
      reload()
    }
  }

  async function copyCode() {
    if (!invite) return
    try { await navigator.clipboard.writeText(invite.code); setCopied(true) }
    catch { act.setError('تعذّر النسخ، انسخي الرمز يدويًا') }
  }

  const inviteText = invite && `السلام عليكم ${invite.name.trim().split(/\s+/)[0]}،\nرمز الدعوة لصندوق العائلة: ${invite.code}\nصالح 7 أيام.\nادخل على ${window.location.origin}${import.meta.env.BASE_URL} واختر "تفعيل / نسيت الرمز".`
  const now = Date.now()
  const noPhone = (data ?? []).filter((m) => !m.phone).length

  return (
    <>
      <PageHead icon="users" title="الأعضاء" sub="أرقام الجوال ورموز الدعوة وحالة كل عضو" />
      <Hint>
        ١) أضيفي رقم جوال كل عضو بالضغط على «تعديل» ٢) اضغطي «إصدار رمز دعوة» وأرسليه بواتساب
        ٣) يدخل العضو بجواله والرمز ويختار رمزه السري
        {noPhone > 0 && <div><Badge tone="warn">{noPhone} بلا جوال</Badge></div>}
      </Hint>
      <Alert>{error}</Alert>
      <Alert>{!draft && act.error}</Alert>
      <Alert kind="ok">{act.ok}</Alert>

      {invite && (
        <Card title={`رمز الدعوة: ${invite.name}`} actions={
          <button type="button" className="btn secondary sm" onClick={() => setInvite(null)}><Icon name="x" size={16} />إخفاء</button>}>
          <div dir="ltr" style={{
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: '2.2rem',
            fontWeight: 700, letterSpacing: '0.3em', textAlign: 'center', padding: '0.75rem',
            border: '2px dashed currentColor', borderRadius: 8, background: 'rgba(250, 204, 21, 0.15)',
            margin: '0.5rem 0',
          }}>{invite.code}</div>
          <div className="row">
            <button type="button" className="btn" onClick={copyCode}><Icon name={copied ? 'check' : 'copy'} size={18} />{copied ? 'تم النسخ' : 'نسخ الرمز'}</button>
            <a style={{ borderRadius: 9, padding: '.55rem 1rem', background: '#25D366', color: '#fff',
              fontWeight: 600, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '.4rem' }} href={waLink(invite.phone, inviteText ?? '')} target="_blank" rel="noopener noreferrer">
              <Icon name="whatsapp" size={18} />إرسال عبر واتساب
            </a>
          </div>
          <p className="muted">لن يظهر الرمز مرة أخرى · الجوال: <span dir="ltr">{displayPhone(invite.phone)}</span></p>
        </Card>
      )}

      {draft && (
        <Card title={draft.id ? `تعديل: ${original?.full_name ?? ''}` : 'إضافة عضو'}>
          <form onSubmit={save}>
            <div className="row">
              <Field label="الاسم الكامل">
                <input value={draft.full_name} onChange={(e) => set('full_name', e.target.value)} required />
              </Field>
              <Field label="الجوال"
                hint={draft.user_id ? 'لا يمكن تغيير الجوال بعد تفعيل العضو لحسابه' : 'مثل 05XXXXXXXX — يمكن تركه فارغًا الآن، لكنه لازم لإصدار رمز الدعوة'}>
                <input type="tel" dir="ltr" inputMode="tel" placeholder="05XXXXXXXX" value={draft.phone}
                  disabled={!!draft.user_id} onChange={(e) => set('phone', e.target.value)} />
              </Field>
              <Field label="البريد الإلكتروني (اختياري)" hint="للتواصل فقط">
                <input type="email" dir="ltr" value={draft.email} onChange={(e) => set('email', e.target.value)} />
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
              <button className="btn" disabled={act.busy}><Icon name="check" size={18} />{act.busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
              <button type="button" className="btn secondary" onClick={() => { setDraft(null); act.setError(null) }}>إلغاء</button>
            </div>
          </form>
        </Card>
      )}

      <Card title="قائمة الأعضاء" actions={!draft &&
        <button className="btn sm" onClick={() => { act.setOk(null); act.setError(null); setDraft(blank()) }}><Icon name="plus" size={16} />إضافة عضو</button>}>
        {loading && !data ? <Loading /> : !data?.length ? <p className="muted">لا يوجد أعضاء بعد.</p> : (
          <div className="table-wrap"><table className="cards-sm">
            <thead><tr>
              <th>الاسم</th><th>الجوال</th><th>الدور</th><th>الحالة</th>
              <th>بداية الأقساط</th><th>الدخول</th><th></th>
            </tr></thead>
            <tbody>{data.map((m) => (
              <tr key={m.id}>
                <td className="cell-title">{m.full_name}{m.email && <div className="muted" dir="ltr">{m.email}</div>}</td>
                <td data-label="الجوال"><span dir="ltr">{m.phone ? displayPhone(m.phone) : <Badge tone="warn">بلا جوال</Badge>}</span></td>
                <td data-label="الدور">{m.role === 'treasurer' ? <Badge>أمين</Badge> : 'عضو'}</td>
                <td data-label="الحالة">{m.status === 'active' ? <Badge tone="good">نشط</Badge> : <Badge tone="muted">موقوف</Badge>}</td>
                <td data-label="بداية الأقساط">{monthLabel(m.contributions_start)}</td>
                <td data-label="الدخول">{m.user_id ? (m.must_change_pin ? <Badge tone="warn">لم يدخل بعد (الرمز المبدئي)</Badge> : <Badge tone="good">مفعَّل</Badge>)
                  : !m.phone ? <><Badge tone="warn">بلا جوال</Badge><div className="muted" style={{ fontSize: '.8rem' }}>أضيفي الجوال أولًا</div></>
                  : m.invite_expires && new Date(m.invite_expires).getTime() > now
                    ? <Badge tone="warn">دعوة سارية حتى {dateLabel(m.invite_expires)}</Badge>
                    : <Badge tone="muted">لم يُفعَّل</Badge>}</td>
                <td className="cell-actions"><div style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap' }}>
                  <button className={m.phone ? 'btn secondary sm' : 'btn sm'} onClick={() => {
                    act.setOk(null); act.setError(null); setDraft(fromMember(m))
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                  }}>{m.phone ? 'تعديل' : <><Icon name="phone" size={16} />تعديل وإضافة الجوال</>}</button>
                  {m.status === 'active' && m.phone && (
                    <button className="btn secondary sm" disabled={act.busy} onClick={() => issueInvite(m)}>
                      <Icon name="key" size={16} />{m.user_id ? 'إعادة تعيين الرمز السري' : 'إصدار رمز دعوة'}
                    </button>
                  )}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
    </>
  )
}
