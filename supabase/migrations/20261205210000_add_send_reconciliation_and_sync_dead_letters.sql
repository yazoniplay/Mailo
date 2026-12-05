-- Resolve ambiguous Gmail sends without resending and cap repeated per-message sync failures.

alter table public.email_send_requests
  add column if not exists message_id_header text,
  add column if not exists reconciliation_attempts integer not null default 0,
  add column if not exists last_reconciled_at timestamptz;

alter table public.email_send_requests
  drop constraint if exists email_send_requests_status_check;

alter table public.email_send_requests
  add constraint email_send_requests_status_check
  check (status in ('pending', 'sent', 'failed', 'unconfirmed'));

create unique index if not exists email_send_requests_message_id_header_uidx
  on public.email_send_requests(message_id_header)
  where message_id_header is not null;

create table if not exists public.email_sync_dead_letters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.email_accounts(id) on delete cascade,
  provider_message_id text not null,
  attempt_count integer not null default 1 check (attempt_count > 0),
  status text not null default 'retrying'
    check (status in ('retrying', 'dead_letter')),
  last_error_code text,
  last_error_message text,
  first_failed_at timestamptz not null default now(),
  last_failed_at timestamptz not null default now(),
  dead_lettered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, provider_message_id)
);

create index if not exists email_sync_dead_letters_account_status_idx
  on public.email_sync_dead_letters(account_id, status);

alter table public.email_sync_dead_letters enable row level security;
revoke all on table public.email_sync_dead_letters from public, anon, authenticated;
grant all on table public.email_sync_dead_letters to service_role;

create or replace function public.record_email_sync_failure(
  p_account_id uuid,
  p_user_id uuid,
  p_provider_message_id text,
  p_error_code text,
  p_error_message text,
  p_max_attempts integer default 3
)
returns table(attempt_count integer, status text)
language plpgsql
set search_path = ''
as $$
declare
  v_attempt_count integer;
  v_status text;
begin
  insert into public.email_sync_dead_letters as existing (
    user_id, account_id, provider_message_id, attempt_count, status,
    last_error_code, last_error_message, first_failed_at, last_failed_at,
    dead_lettered_at, created_at, updated_at
  )
  values (
    p_user_id, p_account_id, p_provider_message_id, 1,
    case when greatest(p_max_attempts, 1) <= 1 then 'dead_letter' else 'retrying' end,
    p_error_code, left(p_error_message, 500), now(), now(),
    case when greatest(p_max_attempts, 1) <= 1 then now() else null end,
    now(), now()
  )
  on conflict (account_id, provider_message_id) do update
  set attempt_count = existing.attempt_count + 1,
      status = case
        when existing.attempt_count + 1 >= greatest(p_max_attempts, 1) then 'dead_letter'
        else 'retrying'
      end,
      last_error_code = excluded.last_error_code,
      last_error_message = excluded.last_error_message,
      last_failed_at = now(),
      dead_lettered_at = case
        when existing.attempt_count + 1 >= greatest(p_max_attempts, 1)
          then coalesce(existing.dead_lettered_at, now())
        else existing.dead_lettered_at
      end,
      updated_at = now()
  returning email_sync_dead_letters.attempt_count, email_sync_dead_letters.status
  into v_attempt_count, v_status;

  return query select v_attempt_count, v_status;
end;
$$;

revoke all on function public.record_email_sync_failure(uuid, uuid, text, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.record_email_sync_failure(uuid, uuid, text, text, text, integer)
  to service_role;

select cron.schedule(
  'mailo-reconcile-pending-sends',
  '*/2 * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'mailo_app_url')
        || '/api/cron/reconcile-pending-sends',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'mailo_cron_secret')
      ),
      body := jsonb_build_object('triggered_at', now()),
      timeout_milliseconds := 60000
    );
  $job$
);
