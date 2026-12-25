create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.push_settings (
  id int primary key default 1 check (id = 1),
  cron_secret text not null default (gen_random_uuid()::text || gen_random_uuid()::text),
  public_key text,
  private_jwk jsonb
);
insert into public.push_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.push_subscriptions (
  endpoint text primary key check (
    length(endpoint) < 1000
    and endpoint ~ '^https://(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/'
  ),
  user_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);

create table if not exists public.push_log (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  slot text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, day, slot)
);

alter table public.push_settings enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_log enable row level security;

revoke all on public.push_settings from anon, authenticated;
revoke all on public.push_subscriptions from anon, authenticated;
revoke all on public.push_log from anon, authenticated;

grant usage on schema public to service_role;
grant select, update on public.push_settings to service_role;
grant select, delete on public.push_subscriptions to service_role;
grant select, insert, delete on public.push_log to service_role;
grant select on public.user_records to service_role;

create or replace function public.get_push_public_key()
returns text
language sql
security definer
set search_path = public
stable
as $$
  select public_key from public.push_settings where id = 1;
$$;

create or replace function public.save_push_subscription(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'login required';
  end if;
  insert into public.push_subscriptions (endpoint, user_id)
  values (p_endpoint, auth.uid())
  on conflict (endpoint) do update set user_id = excluded.user_id, created_at = now();
  delete from public.push_subscriptions
  where user_id = auth.uid()
    and endpoint not in (
      select endpoint from public.push_subscriptions
      where user_id = auth.uid()
      order by created_at desc
      limit 5
    );
end;
$$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

revoke all on function public.get_push_public_key() from public, anon;
revoke all on function public.save_push_subscription(text) from public, anon;
revoke all on function public.delete_push_subscription(text) from public, anon;
grant execute on function public.get_push_public_key() to authenticated;
grant execute on function public.save_push_subscription(text) to authenticated;
grant execute on function public.delete_push_subscription(text) to authenticated;

select cron.schedule(
  'raku-chat-push',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://yfdnriexgbcskzxragxf.supabase.co/functions/v1/chat-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select cron_secret from public.push_settings where id = 1)
    ),
    body := '{}'::jsonb
  );
  $$
);
