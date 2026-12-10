import { useState, type ReactNode } from 'react'
import { sar, gregDateLabel, hijriLabel } from '../lib/money'
import Icon, { type IconName } from './Icon'
import type { ScheduleRow } from '../lib/api'

export const Card = ({ title, actions, children }: { title?: ReactNode; actions?: ReactNode; children: ReactNode }) => (
  <section className="card">
    {(title || actions) && <header className="card-h"><h2>{title}</h2>{actions}</header>}
    {children}
  </section>
)

export const Stat = ({ label, value, hint, tone, icon }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'good' | 'warn' | 'bad'; icon?: IconName }) => (
  <div className={`stat ${tone ?? ''}`}>
    <span className="stat-l">{icon && <Icon name={icon} size={16} />}{label}</span>
    <strong className="stat-v">{value}</strong>
    {hint && <small className="stat-h">{hint}</small>}
  </div>
)

export const Stats = ({ children }: { children: ReactNode }) => <div className="stats">{children}</div>

export const Alert = ({ kind = 'error', children }: { kind?: 'error' | 'ok' | 'info'; children: ReactNode }) =>
  children ? <div className={`alert ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div> : null

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
)

export const Loading = () => <p className="muted">جارٍ التحميل…</p>

export const Badge = ({ tone, children }: { tone?: 'good' | 'warn' | 'bad' | 'muted'; children: ReactNode }) =>
  <span className={`badge ${tone ?? ''}`}>{children}</span>

/** زر ينفذ عملية غير متزامنة ويعرض حالة الانتظار والخطأ */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const run = async (fn: () => Promise<unknown>, okMsg?: string) => {
    setBusy(true); setError(null); setOk(null)
    try { await fn(); if (okMsg) setOk(okMsg); return true }
    catch (e) { setError((e as { message?: string })?.message ?? String(e)); return false }
    finally { setBusy(false) }
  }
  return { busy, error, ok, run, setError, setOk }
}

export function LoanScheduleTable({ rows }: { rows: ScheduleRow[] }) {
  const thisMonth = new Date().toISOString().slice(0, 7)
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>#</th><th>تاريخ الاستحقاق</th><th>القسط</th><th>المسدد</th><th>الحالة</th></tr></thead>
      <tbody>{rows.map((r) => {
        const done = r.paid >= r.amount
        const late = !done && r.due_month.slice(0, 7) < thisMonth
        return <tr key={r.seq}>
          <td>{r.seq}</td><td><DualDate iso={r.due_month} /></td><td>{sar(r.amount)}</td><td>{sar(r.paid)}</td>
          <td>{done ? <Badge tone="good">مسدد</Badge> : late ? <Badge tone="warn">متأخر</Badge> : r.paid > 0 ? <Badge>جزئي</Badge> : <Badge tone="muted">قادم</Badge>}</td>
        </tr>
      })}</tbody>
    </table></div>
  )
}

/** تاريخ ميلادي وتحته الهجري */
export const DualDate = ({ iso }: { iso: string }) => (
  <span className="dual-date"><span>{gregDateLabel(iso)}</span><small>{hijriLabel(iso)}</small></span>
)

/** ترويسة صفحة بأيقونة وعنوان ووصف قصير */
export const PageHead = ({ icon, title, sub, actions }: { icon: IconName; title: string; sub?: ReactNode; actions?: ReactNode }) => (
  <div className="page-head">
    <span className="page-icon"><Icon name={icon} size={24} /></span>
    <div style={{ flex: 1 }}><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
    {actions}
  </div>
)

/** صندوق إرشاد */
export const Hint = ({ children, icon = 'info' }: { children: ReactNode; icon?: IconName }) =>
  <div className="hint"><Icon name={icon} size={18} /><div>{children}</div></div>
