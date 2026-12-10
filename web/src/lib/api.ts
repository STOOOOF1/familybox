import { supabase } from './supabase'

export type Member = {
  id: string; user_id: string | null; email: string | null; full_name: string; phone: string | null
  role: 'member' | 'treasurer'; status: 'active' | 'inactive'; contributions_start: string
  invite_expires: string | null; must_change_pin: boolean
}
const MEMBER_COLS = 'id,user_id,email,full_name,phone,role,status,contributions_start,invite_expires,must_change_pin'
export type FundSummary = {
  cash: number; receivables: number; assets: number; equity: number; unallocated: number
  reserve: number; available: number; reserve_percent: number; monthly_installment: number
  max_loan: number | null; max_months: number; active_members: number; active_loans: number
  pending_requests: number
}
export type MemberOverview = {
  member_id: string; full_name: string; email: string; phone: string | null; role: string
  status: string; contributions_start: string; equity: number; ownership_percent: number | null
  outstanding: number; last_period: string | null; missed: number; linked: boolean
}
export type Loan = {
  id: string; member_id: string; amount: number; purpose: string; months: number
  status: 'pending' | 'active' | 'repaid' | 'rejected' | 'cancelled'; is_opening: boolean
  requested_at: string; decided_at: string | null; decision_note: string | null
}
export type ScheduleRow = { seq: number; due_month: string; amount: number; paid: number }
export type LedgerEntry = {
  id: number; entry_date: string; kind: string; member_id: string | null; loan_id: string | null
  period_month: string | null; cash: number; receivable: number; equity: number; note: string | null
}
export type Reconciliation = {
  id: number; as_of: string; bank_balance: number; system_cash: number; difference: number; note: string | null
}

/** يحوّل رسالة الخطأ إلى نص مفهوم */
export function errMsg(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e)
  if (/Failed to fetch|NetworkError/i.test(m)) return 'تعذّر الاتصال بالخادم، تحقق من الإنترنت'
  return m
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}
const nums = <T extends Record<string, unknown>>(row: T): T =>
  Object.fromEntries(Object.entries(row).map(([k, v]) =>
    [k, typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) && !/date|month|_at|email|phone|name|purpose|note|id$/.test(k) ? Number(v) : v])) as T

export const api = {
  async me(): Promise<Member | null> {
    const { data: u } = await supabase.auth.getUser()
    if (!u.user) return null
    const { data, error } = await supabase.from('members').select(MEMBER_COLS).eq('user_id', u.user.id).maybeSingle()
    if (error) throw error
    return data as Member | null
  },
  async summary() { return nums((await rpc<FundSummary[]>('fund_summary'))[0]) },
  async overview() { return (await rpc<MemberOverview[]>('member_overview')).map(nums) },
  async missedMonths(member: string) { return rpc<string[]>('missed_months', { p_member: member }) },
  async schedule(loan: string) { return (await rpc<ScheduleRow[]>('loan_schedule', { p_loan: loan })).map(nums) },
  async loans(memberId?: string) {
    let q = supabase.from('loans').select('*').order('requested_at', { ascending: false })
    if (memberId) q = q.eq('member_id', memberId)
    const { data, error } = await q
    if (error) throw error
    return (data as Loan[]).map(nums)
  },
  async ledger(memberId?: string) {
    let q = supabase.from('ledger_entries').select('*').order('entry_date', { ascending: false }).order('id', { ascending: false }).limit(2000)
    if (memberId) q = q.eq('member_id', memberId)
    const { data, error } = await q
    if (error) throw error
    return (data as LedgerEntry[]).map(nums)
  },
  async members() {
    const { data, error } = await supabase.from('members').select(MEMBER_COLS).order('full_name')
    if (error) throw error
    return data as Member[]
  },
  async saveMember(m: Partial<Omit<Member, 'invite_expires' | 'user_id' | 'must_change_pin'>> & { full_name: string }) {
    const row = { ...m, email: m.email?.trim().toLowerCase() || null }
    const { error } = m.id
      ? await supabase.from('members').update(row).eq('id', m.id)
      : await supabase.from('members').insert(row)
    if (error) throw error
  },
  async reconciliations() {
    const { data, error } = await supabase.from('bank_reconciliations').select('*').order('as_of', { ascending: false }).limit(12)
    if (error) throw error
    return (data as Reconciliation[]).map(nums)
  },
  createInvite: (member: string) => rpc<string>('create_invite', { p_member: member }),
  /** تفعيل الحساب أول مرة أو إعادة تعيين الرمز السري برمز دعوة */
  changeMyPin: (pin: string) => rpc<void>('change_my_pin', { p_new_pin: pin }),
  activate: (phone: string, code: string, pin: string) =>
    rpc<boolean>('activate_account', { p_phone: phone, p_code: code, p_new_pin: pin }),
  requestLoan: (amount: number, purpose: string, months: number) =>
    rpc<string>('request_loan', { p_amount: amount, p_purpose: purpose, p_months: months }),
  cancelLoan: (loan: string) => rpc<void>('cancel_loan_request', { p_loan: loan }),
  decideLoan: (loan: string, approve: boolean, note: string | null, firstDue: string | null) =>
    rpc<void>('decide_loan', { p_loan: loan, p_approve: approve, p_note: note, p_first_due: firstDue }),
  contribution: (member: string, amount: number, period: string, date: string, note: string | null) =>
    rpc<void>('record_contribution', { p_member: member, p_amount: amount, p_period: period, p_date: date, p_note: note }),
  repayment: (loan: string, amount: number, date: string, note: string | null) =>
    rpc<void>('record_repayment', { p_loan: loan, p_amount: amount, p_date: date, p_note: note }),
  openingCash: (amount: number, note: string | null) => rpc<void>('record_opening_cash', { p_amount: amount, p_note: note }),
  openingEquity: (member: string, amount: number, note: string | null) =>
    rpc<void>('record_opening_equity', { p_member: member, p_amount: amount, p_note: note }),
  openingLoan: (member: string, amount: number, months: number, firstDue: string, note: string | null) =>
    rpc<string>('record_opening_loan', { p_member: member, p_amount: amount, p_months: months, p_first_due: firstDue, p_note: note }),
  adjustment: (cash: number, note: string) => rpc<void>('record_adjustment', { p_cash: cash, p_note: note }),
  setSettings: (monthly: number, reserve: number, maxLoan: number | null, maxMonths: number) =>
    rpc<void>('set_settings', { p_monthly: monthly, p_reserve: reserve, p_max_loan: maxLoan, p_max_months: maxMonths }),
  reconcile: (bank: number, asOf: string, note: string | null) =>
    rpc<number>('add_reconciliation', { p_bank_balance: bank, p_as_of: asOf, p_note: note }),
}

export const statusLabel: Record<Loan['status'], string> = {
  pending: 'قيد المراجعة', active: 'قائم', repaid: 'مُسدَّد', rejected: 'مرفوض', cancelled: 'ملغى',
}
export const kindLabel: Record<string, string> = {
  contribution: 'قسط شهري', loan_disbursement: 'صرف قرض', loan_repayment: 'سداد قرض',
  opening_cash: 'رصيد افتتاحي', opening_equity: 'أقساط سابقة', opening_loan: 'دين قائم سابق', adjustment: 'تسوية',
}
