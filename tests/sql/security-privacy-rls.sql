-- Local disposable Supabase only. Synthetic records; transaction is rolled back.
\set ON_ERROR_STOP on
begin;

insert into public.users (id, email) values
  ('49000000-0000-4000-8000-000000000001', 'rls-fixture-a@example.invalid'),
  ('49000000-0000-4000-8000-000000000002', 'rls-fixture-b@example.invalid');

insert into public.user_settings (user_id) values
  ('49000000-0000-4000-8000-000000000001'),
  ('49000000-0000-4000-8000-000000000002')
on conflict (user_id) do nothing;

insert into public.privacy_requests (user_id, request_type, details) values
  ('49000000-0000-4000-8000-000000000001', 'access', 'synthetic fixture'),
  ('49000000-0000-4000-8000-000000000002', 'access', 'synthetic fixture');

-- Check actual row visibility using each synthetic authenticated identity.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"49000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '49000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

do $test$
begin
  if (select count(*) from public.user_settings where user_id in
    ('49000000-0000-4000-8000-000000000001', '49000000-0000-4000-8000-000000000002')) <> 1
     or not exists (select 1 from public.user_settings where user_id = auth.uid() and not listening_data_use) then
    raise exception 'Owner-only settings visibility or consent default failed';
  end if;
  if (select count(*) from public.privacy_requests where user_id in
    ('49000000-0000-4000-8000-000000000001', '49000000-0000-4000-8000-000000000002')) <> 1
     or not exists (select 1 from public.privacy_requests where user_id = auth.uid()) then
    raise exception 'Owner-only privacy request visibility failed';
  end if;
  if exists (select 1 from public.privacy_consent_events where user_id <> auth.uid())
     or not exists (select 1 from public.privacy_consent_events where user_id = auth.uid()) then
    raise exception 'Consent event isolation failed';
  end if;
  if has_table_privilege('authenticated', 'public.privacy_consent_events', 'INSERT')
     or has_table_privilege('authenticated', 'public.privacy_consent_events', 'UPDATE')
     or has_table_privilege('authenticated', 'public.privacy_consent_events', 'DELETE')
     or has_table_privilege('authenticated', 'public.privacy_requests', 'UPDATE')
     or has_table_privilege('authenticated', 'public.privacy_requests', 'DELETE')
     or has_column_privilege('authenticated', 'public.privacy_requests', 'status', 'INSERT') then
    raise exception 'Protected privacy records have unexpected client write privileges';
  end if;
end
$test$;

update public.user_settings set listening_data_use = true where user_id = auth.uid();

do $test$
begin
  if not exists (select 1 from public.privacy_consent_events
    where user_id = auth.uid() and granted and source = 'user') then
    raise exception 'User consent change was not recorded';
  end if;
end
$test$;

select set_config('request.jwt.claims', '{"sub":"49000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '49000000-0000-4000-8000-000000000002', true);

do $test$
begin
  if not exists (select 1 from public.user_settings where user_id = auth.uid() and not listening_data_use)
     or exists (select 1 from public.user_settings where user_id <> auth.uid())
     or not exists (select 1 from public.privacy_requests where user_id = auth.uid())
     or exists (select 1 from public.privacy_requests where user_id <> auth.uid())
     or exists (select 1 from public.privacy_consent_events where user_id <> auth.uid()) then
    raise exception 'Second fixture identity isolation failed';
  end if;
end
$test$;

reset role;
do $test$
begin
  if has_table_privilege('anon', 'public.privacy_requests', 'SELECT')
     or has_table_privilege('anon', 'public.privacy_consent_events', 'SELECT') then
    raise exception 'Anonymous privacy record permissions are too broad';
  end if;
end
$test$;

rollback;
