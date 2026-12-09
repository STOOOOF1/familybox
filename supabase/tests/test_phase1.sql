-- اختبارات المرحلة ١ (بيانات وهمية فقط)
\set ON_ERROR_STOP 1

create or replace function pg_temp.act_as(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), false); end $$;

create or replace function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm not like p_like then raise exception 'خطأ غير متوقع لـ %: %', p_sql, sqlerrm; end if;
    raise notice 'OK (رُفض كما يجب): %', sqlerrm; return;
  end;
  raise exception 'كان يجب أن يفشل: %', p_sql;
end $$;
grant execute on function pg_temp.act_as(uuid), pg_temp.expect_error(text, text) to authenticated;

\echo '— إعداد أعضاء تجريبيين (بالجوال + رمز دعوة)'
insert into public.members(phone, full_name, role, contributions_start,
                           invite_hash, invite_expires) values
  ('+966500000001', 'أمين تجريبي', 'treasurer', date_trunc('month', current_date - interval '2 months'),
   extensions.crypt('11111111', extensions.gen_salt('bf')), now() + interval '1 day'),
  ('+966500000002', 'عضو أ', 'member', date_trunc('month', current_date - interval '2 months'),
   extensions.crypt('22222222', extensions.gen_salt('bf')), now() + interval '1 day'),
  ('+966500000003', 'عضو ب', 'member', date_trunc('month', current_date),
   extensions.crypt('33333333', extensions.gen_salt('bf')), now() + interval '1 day');

\echo '— التسجيل المباشر عبر Auth مرفوض دائمًا'
select pg_temp.expect_error($q$insert into auth.users(email) values ('966500000002@familybox.local')$q$, '%رمز دعوة%');

\echo '— التفعيل برمز الدعوة (كمستخدم مجهول anon)'
set role anon;
do $$ begin
  assert public.activate_account('+966500000002', '99999999', 'secret123') = false, 'رمز خاطئ';
  assert public.activate_account('+966599999999', '22222222', 'secret123') = false, 'جوال غير مسجّل';
  assert public.activate_account('+966500000001', '11111111', 'pin111') = true, 'تفعيل الأمين';
  assert public.activate_account('+966500000002', '22222222', 'pin222') = true, 'تفعيل أ';
  assert public.activate_account('+966500000003', '33333333', 'pin333') = true, 'تفعيل ب';
  assert public.activate_account('+966500000002', '22222222', 'other1') = false, 'الرمز لا يُستعمل مرتين';
  raise notice 'OK التفعيل';
end $$;
reset role;

do $$ begin
  assert (select count(*) from public.members where user_id is not null) = 3, 'ربط الحسابات';
  assert (select count(*) from public.members where invite_hash is not null) = 0, 'أُبطلت رموز الدعوة';
  assert (select count(*) from auth.identities) = 3, 'هويات الدخول';
  assert (select bool_and(email_confirmed_at is not null and confirmation_token = '') from auth.users), 'مؤكَّد';
  assert (select u.encrypted_password = extensions.crypt('pin222', u.encrypted_password)
            from auth.users u join public.members m on m.user_id = u.id where m.phone = '+966500000002'), 'الرمز السري';
  assert (select u.email from auth.users u join public.members m on m.user_id = u.id
           where m.phone = '+966500000001') = '966500000001@familybox.local', 'البريد الداخلي';
end $$;

select user_id as "U1" from public.members where phone = '+966500000001' \gset
select user_id as "U2" from public.members where phone = '+966500000002' \gset
select user_id as "U3" from public.members where phone = '+966500000003' \gset

\echo '— الأمين: إعدادات + رصيد افتتاحي (١٣٨٤ نقدًا + ٨٠٠ ديونًا)'
set role authenticated;
select pg_temp.act_as(:'U1');
select public.set_settings(10000, 20, null, 12);
select public.record_opening_cash(138400);
select public.record_opening_loan((select id from public.members where phone='+966500000002'),
                                  50000, 5, date_trunc('month', current_date)::date);
select public.record_opening_loan((select id from public.members where phone='+966500000003'),
                                  30000, 3, date_trunc('month', current_date)::date);
select public.record_opening_equity((select id from public.members where phone='+966500000002'), 120000);
select public.record_opening_equity((select id from public.members where phone='+966500000003'), 98400);

do $$ declare f record; begin
  select * into f from public.fund_summary();
  assert f.cash = 138400, 'النقد';
  assert f.receivables = 80000, 'الديون';
  assert f.assets = 218400, 'الإجمالي 2184';
  assert f.equity = 218400 and f.unallocated = 0, 'الحصص مطابقة';
  assert f.reserve = 43680, 'الاحتياطي 20%';
  assert f.available = 138400 - 43680, 'المتاح';
  raise notice 'OK ملخص الصندوق: إجمالي % متاح %', f.assets, f.available;
end $$;

\echo '— قسط شهري'
select public.record_contribution((select id from public.members where phone='+966500000002'),
                                  10000, current_date);

\echo '— العضو أ: يرى نفسه فقط'
select pg_temp.act_as(:'U2');
do $$ begin
  assert (select count(*) from public.members) = 1, 'العضو يرى صفّه فقط';
  assert (select count(*) from public.member_overview()) = 1, 'نظرة عامة لنفسه فقط';
  assert (select count(distinct member_id) from public.ledger_entries where member_id is not null) = 1, 'قيوده فقط';
  assert (select count(*) from public.loans) = 1, 'قروضه فقط';
  assert (select count(*) from public.bank_reconciliations) = 0, 'لا يرى المطابقات';
  assert (select missed from public.member_overview()) = 2, 'شهران فائتان (السابقان)';
  raise notice 'OK عزل بيانات العضو';
end $$;

select pg_temp.expect_error($q$update public.ledger_entries set cash = 0$q$, '%permission denied%');
select pg_temp.expect_error($q$delete from public.ledger_entries$q$, '%permission denied%');
select pg_temp.expect_error($q$insert into public.ledger_entries(kind, cash) values ('adjustment', 1)$q$, '%permission denied%');
update public.members set role = 'treasurer'; -- RLS: لا أثر
do $$ begin assert (select role from public.members) = 'member', 'لم يرفع صلاحيته'; end $$;
select pg_temp.expect_error($q$select public.record_contribution(public.current_member_id(), 100, current_date)$q$, '%لأمين الصندوق%');
select pg_temp.expect_error($q$select public.set_settings(0, 0, null, 12)$q$, '%لأمين الصندوق%');

\echo '— طلب قرض يتجاوز المتاح يُرفض، وطلب ضمن المتاح يُقبل'
select pg_temp.expect_error($q$select public.request_loan(200000, 'علاج', 6)$q$, '%المبلغ المتاح%');
select pg_temp.expect_error($q$select public.request_loan(1000, 'علاج', 99)$q$, '%مدة السداد%');
select public.request_loan(30000, 'علاج طارئ', 3);
select pg_temp.expect_error($q$select public.request_loan(1000, 'آخر', 1)$q$, '%قيد المراجعة%');

\echo '— العضو ب لا يرى طلب أ'
select pg_temp.act_as(:'U3');
do $$ begin
  assert (select count(*) from public.loans where status='pending') = 0, 'لا يرى طلبات غيره';
  assert (select missed from public.member_overview()) = 1, 'الشهر الحالي فائت';
end $$;
select pg_temp.expect_error($q$select public.loan_schedule((select id from public.loans limit 0))$q$, '%غير مصرح%');

\echo '— الأمين يعتمد ويصرف، ثم يسجّل سدادًا'
select pg_temp.act_as(:'U1');
select public.decide_loan((select id from public.loans where status='pending'), true, 'تم التحويل');
do $$ declare l uuid; f record; begin
  select id into l from public.loans where purpose = 'علاج طارئ';
  assert (select status from public.loans where id = l) = 'active', 'القرض نشط';
  assert (select count(*) from public.loan_schedule(l)) = 3, '3 أقساط';
  assert (select sum(amount) from public.loan_schedule(l)) = 30000, 'مجموع الأقساط = المبلغ';
  select * into f from public.fund_summary();
  assert f.cash = 138400 + 10000 - 30000 and f.receivables = 110000, 'أثر الصرف';
  assert f.assets = f.equity, 'الأصول = الحصص';
  perform public.record_repayment(l, 15000);
  assert (select paid from public.loan_schedule(l) where seq = 1) = 10000, 'القسط الأول مسدد';
  assert (select paid from public.loan_schedule(l) where seq = 2) = 5000, 'الثاني جزئي';
  perform public.record_repayment(l, 15000);
  assert (select status from public.loans where id = l) = 'repaid', 'اكتمل السداد';
  raise notice 'OK دورة القرض كاملة';
end $$;
select pg_temp.expect_error($q$select public.record_repayment((select id from public.loans where is_opening limit 1), 999999999)$q$, '%المبلغ يجب%');

\echo '— مطابقة بنكية'
do $$ declare d bigint; begin
  d := public.add_reconciliation(118400 + 30000 - 50);
  assert d = -50, 'فرق المطابقة';
  raise notice 'OK الفرق %', d;
end $$;

\echo '— إعادة تعيين الرمز السري برمز دعوة جديد'
create temp table t_code as select public.create_invite((select id from public.members where phone='+966500000002')) c;
grant select on t_code to anon;
reset role;
set role anon;
do $$ begin
  assert public.activate_account('+966500000002', '00000000', 'secret123') = false, 'رمز خاطئ';
  assert public.activate_account('+966500000002', (select c from t_code), 'secret123') = true, 'رمز صحيح';
  assert public.activate_account('+966500000002', (select c from t_code), 'secret456') = false, 'لا يُستعمل مرتين';
  raise notice 'OK إعادة تعيين الرمز السري';
end $$;
reset role;
do $$ begin
  assert (select u.encrypted_password = extensions.crypt('secret123', u.encrypted_password)
            from auth.users u join public.members m on m.user_id = u.id where m.phone = '+966500000002'), 'تغيّر الرمز السري';
end $$;

\echo '— خمس محاولات خاطئة تُبطل الرمز'
set role authenticated;
select pg_temp.act_as(:'U1');
create temp table t_code2 as select public.create_invite((select id from public.members where phone='+966500000003')) c;
grant select on t_code2 to anon;
reset role;
set role anon;
do $$ begin
  for i in 1..5 loop perform public.activate_account('+966500000003', '00000000', 'secret123'); end loop;
  assert public.activate_account('+966500000003', (select c from t_code2), 'secret123') = false, 'أُبطل بعد 5 محاولات';
  raise notice 'OK قفل بعد 5 محاولات';
end $$;
reset role;

\echo '— العضو لا يقرأ hash الدعوة ولا يصدر دعوات'
set role authenticated;
select pg_temp.act_as(:'U2');
select pg_temp.expect_error($q$select invite_hash from public.members$q$, '%permission denied%');
select pg_temp.expect_error($q$select public.create_invite(public.current_member_id())$q$, '%لأمين الصندوق%');
reset role;

\echo '— الدفتر لا يُعدَّل حتى من المالك'
select pg_temp.expect_error($q$update public.ledger_entries set note = 'x'$q$, '%لا يجوز%');

\echo '✅ كل الاختبارات نجحت'
