-- Replace both placeholders in a private editor after confirming the Auth user.
do $$
declare uid uuid:='<SUPABASE_AUTH_UUID>'; mail text:='<SUPABASE_AUTH_EMAIL>';
begin
 insert into public.admin_users(id,email,full_name,role)
 select id,email,'CyRA Administrator','super_admin' from auth.users
 where id=uid and lower(email)=lower(mail) and email_confirmed_at is not null;
 if not found then raise exception 'Confirmed Auth user and email must match'; end if;
end $$;
