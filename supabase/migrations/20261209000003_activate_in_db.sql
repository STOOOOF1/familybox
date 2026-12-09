-- التفعيل داخل قاعدة البيانات: لا تسجيل عبر Supabase Auth، ولا حاجة لتعطيل "Confirm email".
-- activate_account ينشئ حساب الدخول (مؤكَّدًا) أو يعيد تعيين الرمز السري، برمز دعوة يصدره الأمين.
-- البريد الداخلي: 9665XXXXXXXX@familybox.local (لا يُرسل إليه شيء)

-- أي إنشاء حساب من خارج هذه الدالة مرفوض (يغلق التسجيل العام عبر /auth/v1/signup)
create or replace function public.block_unknown_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('familybox.activating', true), '') <> 'on' then
    raise exception 'التسجيل يتم عبر رمز دعوة من أمين الصندوق فقط';
  end if;
  return new;
end $$;

create or replace function public.activate_account(p_phone text, p_code text, p_new_pin text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare m public.members; v_uid uuid; v_email text;
begin
  if length(coalesce(p_new_pin, '')) < 6 then raise exception 'الرمز السري 6 خانات على الأقل'; end if;
  select * into m from public.members where phone = p_phone for update;
  if m.id is null or m.status <> 'active' or m.invite_hash is null or m.invite_expires < now() then
    return false;
  end if;
  if m.invite_hash <> extensions.crypt(coalesce(p_code, ''), m.invite_hash) then
    update public.members
       set invite_attempts = invite_attempts + 1,
           invite_hash = case when invite_attempts + 1 >= 5 then null else invite_hash end
     where id = m.id;
    return false;
  end if;

  if m.user_id is null then
    v_uid := gen_random_uuid();
    v_email := substr(m.phone, 2) || '@familybox.local';
    perform set_config('familybox.activating', 'on', true);
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
            extensions.crypt(p_new_pin, extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
    insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
    values (v_uid::text, v_uid,
            jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true),
            'email', now(), now());
    perform set_config('familybox.activating', '', true);
    update public.members set user_id = v_uid where id = m.id;
  else
    update auth.users
       set encrypted_password = extensions.crypt(p_new_pin, extensions.gen_salt('bf')), updated_at = now()
     where id = m.user_id;
  end if;

  update public.members set invite_hash = null, invite_expires = null, invite_attempts = 0 where id = m.id;
  return true;
end $$;

drop function public.reset_pin(text, text, text);
revoke execute on function public.activate_account(text, text, text) from public;
grant execute on function public.activate_account(text, text, text) to anon, authenticated;
