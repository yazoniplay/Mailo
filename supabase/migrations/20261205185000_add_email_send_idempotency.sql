create table if not exists public.email_send_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.email_accounts(id) on delete cascade,
  idempotency_key uuid not null,
  request_hash text not null,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed')),
  provider_message_id text,
  failure_status integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, account_id, idempotency_key)
);

alter table public.email_send_requests enable row level security;
revoke all on table public.email_send_requests from public, anon, authenticated;
grant all on table public.email_send_requests to service_role;
