-- صندوق العائلة — المرحلة ١: الأعضاء، دفتر القيود، الأقساط، القرض الحسن
-- كل المبالغ بالهللة (bigint). لا زيادة ولا غرامة على أي قرض.

-- ───────────────────────── الأعضاء ─────────────────────────
create table public.members (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid unique references auth.users(id) on delete set null,
  email                text not null unique check (email = lower(trim(email))),
  full_name            text not null check (length(trim(full_name)) > 1),
  phone                text,
  role                 text not null default 'member' check (role in ('member','treasurer')),
  status               text not null default 'active' check (status in ('active','inactive')),
  contributions_start  date not null default date_trunc('month', current_date)::date,
  created_at           timestamptz not null default now()
);

-- ربط حساب الدخول بالعضو عبر البريد
create or replace function public.link_member_on_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.members set user_id = new.id
   where email = lower(trim(new.email)) and user_id is null;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.link_member_on_signup();

-- منع إنشاء حساب لبريد غير مسجّل كعضو
create or replace function public.block_unknown_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.members m where m.email = lower(trim(new.email))) then
    raise exception 'هذا البريد غير مسجّل في الصندوق. تواصل مع أمين الصندوق.';
  end if;
  return new;
end $$;

create trigger before_auth_user_created
  before insert on auth.users
  for each row execute function public.block_unknown_signup();

create or replace function public.current_member_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.members where user_id = auth.uid() and status = 'active'
$$;

create or replace function public.is_treasurer()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members
                  where user_id = auth.uid() and role = 'treasurer' and status = 'active')
$$;

create or replace function public.require_treasurer()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_treasurer() then
    raise exception 'هذه العملية لأمين الصندوق فقط';
  end if;
end $$;

-- ───────────────────────── الإعدادات ─────────────────────────
create table public.fund_settings (
  id                         bigint generated always as identity primary key,
  effective_from             timestamptz not null default now(),
  monthly_installment        bigint not null check (monthly_installment >= 0),
  reserve_percent            numeric(5,2) not null check (reserve_percent between 0 and 100),
  max_loan                   bigint check (max_loan is null or max_loan > 0),
  max_months                 int not null default 12 check (max_months between 1 and 120),
  created_by                 uuid references public.members(id),
  created_at                 timestamptz not null default now()
);

insert into public.fund_settings (monthly_installment, reserve_percent, max_loan, max_months)
values (0, 20, null, 12);

create or replace function public.current_settings()
returns public.fund_settings language sql stable security definer set search_path = '' as $$
  select * from public.fund_settings
   where effective_from <= now()
   order by effective_from desc, id desc limit 1
$$;

-- ───────────────────────── القروض ─────────────────────────
create table public.loans (
  id             uuid primary key default gen_random_uuid(),
  member_id      uuid not null references public.members(id),
  amount         bigint not null check (amount > 0),
  purpose        text not null,
  months         int not null check (months between 1 and 120),
  status         text not null default 'pending'
                 check (status in ('pending','active','repaid','rejected','cancelled')),
  is_opening     boolean not null default false,
  requested_at   timestamptz not null default now(),
  decided_at     timestamptz,
  decided_by     uuid references public.members(id),
  decision_note  text
);
create index on public.loans(member_id);

create table public.loan_installments (
  loan_id    uuid not null references public.loans(id),
  seq        int  not null,
  due_month  date not null,
  amount     bigint not null check (amount > 0),
  primary key (loan_id, seq)
);

-- ───────────────────────── دفتر القيود ─────────────────────────
-- cash: أثر على النقد في الحساب، receivable: أثر على ديون الأعضاء،
-- equity: أثر على حصة العضو (مجموع أقساطه).
create table public.ledger_entries (
  id            bigint generated always as identity primary key,
  entry_date    date not null default current_date,
  kind          text not null check (kind in (
                  'contribution','loan_disbursement','loan_repayment',
                  'opening_cash','opening_equity','opening_loan','adjustment')),
  member_id     uuid references public.members(id),
  loan_id       uuid references public.loans(id),
  period_month  date,
  cash          bigint not null default 0,
  receivable    bigint not null default 0,
  equity        bigint not null default 0,
  note          text,
  created_by    uuid references public.members(id),
  created_at    timestamptz not null default now()
);
create index on public.ledger_entries(member_id);
create index on public.ledger_entries(loan_id);

create or replace function public.ledger_is_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'لا يجوز تعديل أو حذف قيود الدفتر؛ أضف قيد تسوية بدلًا من ذلك';
end $$;

create trigger ledger_no_update before update or delete on public.ledger_entries
  for each row execute function public.ledger_is_append_only();

create table public.bank_reconciliations (
  id             bigint generated always as identity primary key,
  as_of          date not null default current_date,
  bank_balance   bigint not null,
  system_cash    bigint not null,
  difference     bigint generated always as (bank_balance - system_cash) stored,
  note           text,
  created_by     uuid references public.members(id),
  created_at     timestamptz not null default now()
);

-- ───────────────────────── RLS ─────────────────────────
alter table public.members              enable row level security;
alter table public.fund_settings        enable row level security;
alter table public.loans                enable row level security;
alter table public.loan_installments    enable row level security;
alter table public.ledger_entries       enable row level security;
alter table public.bank_reconciliations enable row level security;

create policy members_select on public.members for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_treasurer()));
create policy members_insert on public.members for insert to authenticated
  with check ((select public.is_treasurer()));
create policy members_update on public.members for update to authenticated
  using ((select public.is_treasurer())) with check ((select public.is_treasurer()));

create policy settings_select on public.fund_settings for select to authenticated
  using ((select public.current_member_id()) is not null);

create policy loans_select on public.loans for select to authenticated
  using (member_id = (select public.current_member_id()) or (select public.is_treasurer()));

create policy installments_select on public.loan_installments for select to authenticated
  using (exists (select 1 from public.loans l where l.id = loan_id
                  and (l.member_id = (select public.current_member_id()) or (select public.is_treasurer()))));

create policy ledger_select on public.ledger_entries for select to authenticated
  using (member_id = (select public.current_member_id()) or (select public.is_treasurer()));

create policy recon_select on public.bank_reconciliations for select to authenticated
  using ((select public.is_treasurer()));

-- لا كتابة مباشرة إلا على members للأمين؛ البقية عبر الدوال
revoke insert, update, delete on public.fund_settings, public.loans, public.loan_installments,
  public.ledger_entries, public.bank_reconciliations from anon, authenticated;
revoke all on public.members, public.fund_settings, public.loans, public.loan_installments,
  public.ledger_entries, public.bank_reconciliations from anon;

-- ───────────────────────── حسابات ─────────────────────────
create or replace function public.fund_summary()
returns table (
  cash bigint, receivables bigint, assets bigint, equity bigint, unallocated bigint,
  reserve bigint, available bigint, reserve_percent numeric, monthly_installment bigint,
  max_loan bigint, max_months int, active_members int, active_loans int, pending_requests int
) language plpgsql stable security definer set search_path = '' as $$
declare s public.fund_settings;
begin
  if public.current_member_id() is null then raise exception 'غير مصرح'; end if;
  s := public.current_settings();
  return query
  with t as (
    select coalesce(sum(e.cash),0)::bigint c, coalesce(sum(e.receivable),0)::bigint r,
           coalesce(sum(e.equity),0)::bigint q
      from public.ledger_entries e
  ), x as (
    select t.*, (t.c + t.r) a, ceil((t.c + t.r) * s.reserve_percent / 100.0)::bigint res from t
  )
  select x.c, x.r, x.a, x.q, x.a - x.q, x.res, greatest(0, x.c - x.res)::bigint,
         s.reserve_percent, s.monthly_installment, s.max_loan, s.max_months,
         (select count(*)::int from public.members where status = 'active'),
         (select count(*)::int from public.loans where status = 'active'),
         (select count(*)::int from public.loans where status = 'pending')
    from x;
end $$;

-- الأشهر التي لم يُسجَّل فيها قسط للعضو
create or replace function public.missed_months(p_member uuid)
returns setof date language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_treasurer() or p_member = public.current_member_id()) then
    raise exception 'غير مصرح';
  end if;
  return query
  select g::date
    from public.members m,
         generate_series(m.contributions_start, date_trunc('month', current_date), interval '1 month') g
   where m.id = p_member and m.status = 'active'
     and (public.current_settings()).monthly_installment > 0
     and not exists (select 1 from public.ledger_entries e
                      where e.member_id = m.id and e.kind = 'contribution'
                        and e.period_month = g::date)
   order by 1;
end $$;

-- ملخص لكل عضو (الأمين يرى الجميع، والعضو نفسه فقط)
create or replace function public.member_overview()
returns table (
  member_id uuid, full_name text, email text, phone text, role text, status text,
  contributions_start date, equity bigint, ownership_percent numeric,
  outstanding bigint, last_period date, missed int, linked boolean
) language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.current_member_id(); tr boolean := public.is_treasurer();
begin
  if me is null then raise exception 'غير مصرح'; end if;
  return query
  with eq as (
    select e.member_id mid, sum(e.equity)::bigint q, max(e.period_month) lp
      from public.ledger_entries e where e.member_id is not null group by e.member_id
  ), tot as (select nullif(sum(e.equity),0) t from public.ledger_entries e),
  rc as (
    select l.member_id mid, sum(e.receivable)::bigint o
      from public.ledger_entries e join public.loans l on l.id = e.loan_id group by l.member_id
  )
  select m.id, m.full_name, m.email, m.phone, m.role, m.status, m.contributions_start,
         coalesce(eq.q,0), round(coalesce(eq.q,0) * 100.0 / tot.t, 2),
         coalesce(rc.o,0), eq.lp,
         (select count(*)::int from public.missed_months(m.id)),
         m.user_id is not null
    from public.members m
    left join eq on eq.mid = m.id
    left join rc on rc.mid = m.id
    cross join tot
   where tr or m.id = me
   order by m.full_name;
end $$;

-- جدول سداد القرض مع ما سُدّد من كل قسط (تخصيص بالترتيب)
create or replace function public.loan_schedule(p_loan uuid)
returns table (seq int, due_month date, amount bigint, paid bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_paid bigint;
begin
  if not exists (select 1 from public.loans l where l.id = p_loan
                  and (l.member_id = public.current_member_id() or public.is_treasurer())) then
    raise exception 'غير مصرح';
  end if;
  select coalesce(-sum(e.receivable) filter (where e.kind = 'loan_repayment'),0)
    into v_paid from public.ledger_entries e where e.loan_id = p_loan;
  return query
  select i.seq, i.due_month, i.amount,
         least(i.amount, greatest(0, v_paid - coalesce(sum(i.amount) over (
           order by i.seq rows between unbounded preceding and 1 preceding), 0)))::bigint
    from public.loan_installments i where i.loan_id = p_loan order by i.seq;
end $$;

create or replace function public.loan_outstanding(p_loan uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(receivable),0)::bigint from public.ledger_entries where loan_id = p_loan
$$;

create or replace function public.make_installments(p_loan uuid, p_amount bigint, p_months int, p_first date)
returns void language plpgsql security definer set search_path = '' as $$
declare base bigint := p_amount / p_months; i int;
begin
  for i in 1..p_months loop
    insert into public.loan_installments(loan_id, seq, due_month, amount)
    values (p_loan, i, (date_trunc('month', p_first) + make_interval(months => i - 1))::date,
            case when i = p_months then p_amount - base * (p_months - 1) else base end);
  end loop;
end $$;

-- ───────────────────────── عمليات العضو ─────────────────────────
create or replace function public.request_loan(p_amount bigint, p_purpose text, p_months int)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := public.current_member_id(); s public.fund_settings; avail bigint; v_id uuid;
begin
  if me is null then raise exception 'غير مصرح'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'أدخل مبلغًا صحيحًا'; end if;
  if coalesce(length(trim(p_purpose)),0) < 3 then raise exception 'اذكر الغرض من القرض'; end if;
  s := public.current_settings();
  if p_months is null or p_months < 1 or p_months > s.max_months then
    raise exception 'مدة السداد يجب أن تكون بين 1 و% أشهر', s.max_months;
  end if;
  if exists (select 1 from public.loans where member_id = me and status = 'pending') then
    raise exception 'لديك طلب قيد المراجعة بالفعل';
  end if;
  select f.available into avail from public.fund_summary() f;
  if p_amount > avail then
    raise exception 'نعتذر، المبلغ المتاح للإقراض حاليًا % ريال', to_char(avail / 100.0, 'FM999,999,990.00');
  end if;
  if s.max_loan is not null and p_amount > s.max_loan then
    raise exception 'الحد الأعلى للقرض حاليًا % ريال', to_char(s.max_loan / 100.0, 'FM999,999,990.00');
  end if;
  insert into public.loans(member_id, amount, purpose, months)
  values (me, p_amount, trim(p_purpose), p_months) returning id into v_id;
  return v_id;
end $$;

create or replace function public.cancel_loan_request(p_loan uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.loans set status = 'cancelled', decided_at = now()
   where id = p_loan and member_id = public.current_member_id() and status = 'pending';
  if not found then raise exception 'لا يوجد طلب قابل للإلغاء'; end if;
end $$;

-- ───────────────────────── عمليات الأمين ─────────────────────────
create or replace function public.decide_loan(p_loan uuid, p_approve boolean, p_note text default null,
                                              p_first_due date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.loans; avail bigint; me uuid := public.current_member_id();
begin
  perform public.require_treasurer();
  select * into l from public.loans where id = p_loan for update;
  if l.id is null or l.status <> 'pending' then raise exception 'الطلب غير موجود أو تم البت فيه'; end if;
  if not p_approve then
    update public.loans set status = 'rejected', decided_at = now(), decided_by = me, decision_note = p_note
     where id = p_loan;
    return;
  end if;
  select f.available into avail from public.fund_summary() f;
  if l.amount > avail then
    raise exception 'المبلغ يتجاوز المتاح حاليًا (% ريال)', to_char(avail / 100.0, 'FM999,999,990.00');
  end if;
  update public.loans set status = 'active', decided_at = now(), decided_by = me, decision_note = p_note
   where id = p_loan;
  insert into public.ledger_entries(kind, member_id, loan_id, cash, receivable, note, created_by)
  values ('loan_disbursement', l.member_id, l.id, -l.amount, l.amount, p_note, me);
  perform public.make_installments(l.id, l.amount, l.months,
    coalesce(p_first_due, (date_trunc('month', current_date) + interval '1 month')::date));
end $$;

create or replace function public.record_contribution(p_member uuid, p_amount bigint, p_period date,
                                                      p_date date default current_date, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_treasurer();
  if p_amount <= 0 then raise exception 'أدخل مبلغًا صحيحًا'; end if;
  if not exists (select 1 from public.members where id = p_member) then raise exception 'العضو غير موجود'; end if;
  insert into public.ledger_entries(kind, member_id, period_month, cash, equity, entry_date, note, created_by)
  values ('contribution', p_member, date_trunc('month', p_period)::date, p_amount, p_amount,
          coalesce(p_date, current_date), p_note, public.current_member_id());
end $$;

create or replace function public.record_repayment(p_loan uuid, p_amount bigint,
                                                   p_date date default current_date, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.loans; o bigint;
begin
  perform public.require_treasurer();
  select * into l from public.loans where id = p_loan for update;
  if l.id is null or l.status <> 'active' then raise exception 'القرض غير نشط'; end if;
  o := public.loan_outstanding(p_loan);
  if p_amount <= 0 or p_amount > o then
    raise exception 'المبلغ يجب أن يكون بين 0.01 و% ريال', to_char(o / 100.0, 'FM999,999,990.00');
  end if;
  insert into public.ledger_entries(kind, member_id, loan_id, cash, receivable, entry_date, note, created_by)
  values ('loan_repayment', l.member_id, l.id, p_amount, -p_amount, coalesce(p_date, current_date),
          p_note, public.current_member_id());
  if o - p_amount = 0 then update public.loans set status = 'repaid' where id = p_loan; end if;
end $$;

create or replace function public.record_opening_cash(p_amount bigint, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_treasurer();
  insert into public.ledger_entries(kind, cash, note, created_by)
  values ('opening_cash', p_amount, coalesce(p_note, 'رصيد افتتاحي'), public.current_member_id());
end $$;

create or replace function public.record_opening_equity(p_member uuid, p_amount bigint, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_treasurer();
  if p_amount <= 0 then raise exception 'أدخل مبلغًا صحيحًا'; end if;
  insert into public.ledger_entries(kind, member_id, equity, note, created_by)
  values ('opening_equity', p_member, p_amount, coalesce(p_note, 'أقساط سابقة'), public.current_member_id());
end $$;

create or replace function public.record_opening_loan(p_member uuid, p_amount bigint, p_months int,
                                                      p_first_due date, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; me uuid := public.current_member_id();
begin
  perform public.require_treasurer();
  if p_amount <= 0 then raise exception 'أدخل مبلغًا صحيحًا'; end if;
  insert into public.loans(member_id, amount, purpose, months, status, is_opening, decided_at, decided_by)
  values (p_member, p_amount, coalesce(p_note, 'دين قائم قبل النظام'), p_months, 'active', true, now(), me)
  returning id into v_id;
  insert into public.ledger_entries(kind, member_id, loan_id, receivable, note, created_by)
  values ('opening_loan', p_member, v_id, p_amount, 'دين قائم قبل النظام', me);
  perform public.make_installments(v_id, p_amount, p_months, p_first_due);
  return v_id;
end $$;

create or replace function public.record_adjustment(p_cash bigint, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_treasurer();
  if p_cash = 0 or coalesce(length(trim(p_note)),0) < 3 then
    raise exception 'التسوية تحتاج مبلغًا وسببًا واضحًا';
  end if;
  insert into public.ledger_entries(kind, cash, note, created_by)
  values ('adjustment', p_cash, p_note, public.current_member_id());
end $$;

create or replace function public.set_settings(p_monthly bigint, p_reserve numeric, p_max_loan bigint,
                                               p_max_months int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_treasurer();
  insert into public.fund_settings(monthly_installment, reserve_percent, max_loan, max_months, created_by)
  values (p_monthly, p_reserve, p_max_loan, p_max_months, public.current_member_id());
end $$;

create or replace function public.add_reconciliation(p_bank_balance bigint, p_as_of date default current_date,
                                                     p_note text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_cash bigint; v_diff bigint;
begin
  perform public.require_treasurer();
  select coalesce(sum(cash),0) into v_cash from public.ledger_entries;
  insert into public.bank_reconciliations(as_of, bank_balance, system_cash, note, created_by)
  values (coalesce(p_as_of, current_date), p_bank_balance, v_cash, p_note, public.current_member_id())
  returning difference into v_diff;
  return v_diff;
end $$;

-- ───────────────────────── صلاحيات تنفيذ الدوال ─────────────────────────
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.current_member_id(), public.is_treasurer(), public.fund_summary(),
  public.missed_months(uuid), public.member_overview(), public.loan_schedule(uuid),
  public.request_loan(bigint, text, int), public.cancel_loan_request(uuid),
  public.decide_loan(uuid, boolean, text, date),
  public.record_contribution(uuid, bigint, date, date, text),
  public.record_repayment(uuid, bigint, date, text),
  public.record_opening_cash(bigint, text), public.record_opening_equity(uuid, bigint, text),
  public.record_opening_loan(uuid, bigint, int, date, text),
  public.record_adjustment(bigint, text),
  public.set_settings(bigint, numeric, bigint, int),
  public.add_reconciliation(bigint, date, text)
to authenticated;
revoke execute on function public.make_installments(uuid, bigint, int, date), public.loan_outstanding(uuid),
  public.require_treasurer(), public.current_settings(), public.link_member_on_signup(),
  public.block_unknown_signup(), public.ledger_is_append_only() from authenticated;
-- دوال تُستدعى داخل سياسات RLS يجب أن تبقى متاحة للمستخدم المسجّل
grant execute on function public.current_member_id(), public.is_treasurer() to authenticated;
