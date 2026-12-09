-- الدخول برقم الجوال + رمز سري، مع رمز دعوة يصدره الأمين (بلا SMS)
-- حساب الدخول في Supabase يُنشأ ببريد داخلي مشتق من الجوال: 9665XXXXXXXX@familybox.local
-- (يجب تعطيل "Confirm email" في إعدادات Auth حتى لا يُرسل أي بريد)

create extension if not exists pgcrypto with schema extensions;

alter table public.members alter column email drop not null;
update public.members set phone = null where phone = '';
alter table public.members
  add constraint members_phone_format check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  add constraint members_phone_unique unique (phone),
  add column invite_hash text,
  add column invite_expires timestamptz,
  add column invite_attempts int not null default 0;
-- الجوال إلزامي لكل عضو جديد (الأعضاء القدامى بلا جوال يُحدَّثون من الواجهة)
alter table public.members add constraint members_phone_required check (phone is not null) not valid;

-- الجوال المستخرج من البريد الداخلي
create or replace function public.phone_from_login(p_email text)
returns text language sql immutable set search_path = '' as $$
  select case when p_email ~ '^[0-9]{8,15}@'
              then '+' || split_part(p_email, '@', 1) end
$$;

-- قبل إنشاء حساب: يجب أن يكون الجوال لعضو، ورمز الدعوة صحيحًا وساريًا
create or replace function public.block_unknown_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
declare m public.members; v_phone text := public.phone_from_login(new.email);
begin
  select * into m from public.members
   where (v_phone is not null and phone = v_phone)
      or (v_phone is null and email = lower(trim(new.email)));
  if m.id is null or m.user_id is not null or m.status <> 'active'
     or m.invite_hash is null or m.invite_expires < now()
     or m.invite_hash <> extensions.crypt(coalesce(new.raw_user_meta_data->>'invite_code', ''), m.invite_hash) then
    raise exception 'رقم الجوال أو رمز الدعوة غير صحيح';
  end if;
  return new;
end $$;

-- بعد إنشاء الحساب: الربط بالعضو وإبطال رمز الدعوة
create or replace function public.link_member_on_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_phone text := public.phone_from_login(new.email);
begin
  update public.members set user_id = new.id, invite_hash = null, invite_expires = null
   where user_id is null
     and ((v_phone is not null and phone = v_phone)
       or (v_phone is null and email = lower(trim(new.email))));
  return new;
end $$;

-- الأمين يصدر رمز دعوة (للتفعيل أول مرة أو لإعادة تعيين الرمز السري)
create or replace function public.create_invite(p_member uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_code text := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint)
                              % 100000000)::text, 8, '0');
begin
  perform public.require_treasurer();
  update public.members
     set invite_hash = extensions.crypt(v_code, extensions.gen_salt('bf')),
         invite_expires = now() + interval '7 days',
         invite_attempts = 0
   where id = p_member and status = 'active' and phone is not null;
  if not found then raise exception 'العضو غير موجود أو غير نشط أو بلا جوال'; end if;
  return v_code;
end $$;

-- العضو المفعَّل سابقًا يعيد تعيين رمزه السري برمز دعوة جديد.
-- يعيد true عند النجاح؛ بعد 5 محاولات خاطئة يُبطَل الرمز.
create or replace function public.reset_pin(p_phone text, p_code text, p_new_pin text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare m public.members;
begin
  if length(coalesce(p_new_pin, '')) < 6 then raise exception 'الرمز السري 6 خانات على الأقل'; end if;
  select * into m from public.members where phone = p_phone for update;
  if m.id is null or m.user_id is null or m.status <> 'active'
     or m.invite_hash is null or m.invite_expires < now() then
    return false;
  end if;
  if m.invite_hash <> extensions.crypt(coalesce(p_code, ''), m.invite_hash) then
    update public.members
       set invite_attempts = invite_attempts + 1,
           invite_hash = case when invite_attempts + 1 >= 5 then null else invite_hash end
     where id = m.id;
    return false;
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(p_new_pin, extensions.gen_salt('bf')),
         updated_at = now()
   where id = m.user_id;
  update public.members set invite_hash = null, invite_expires = null, invite_attempts = 0 where id = m.id;
  return true;
end $$;

-- لا يُكشف hash الدعوة لأي مستخدم
revoke select on public.members from authenticated;
grant select (id, user_id, email, full_name, phone, role, status, contributions_start, created_at, invite_expires)
  on public.members to authenticated;

revoke execute on function public.create_invite(uuid), public.reset_pin(text, text, text),
  public.phone_from_login(text) from public, anon, authenticated;
grant execute on function public.create_invite(uuid) to authenticated;
grant execute on function public.reset_pin(text, text, text) to anon, authenticated;
