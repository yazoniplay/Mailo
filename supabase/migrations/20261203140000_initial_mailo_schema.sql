-- Mailo initial data model.
-- User-facing data is protected by RLS. Provider tokens are never stored in public tables.

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  ai_processing_enabled boolean not null default false,
  email_body_storage_enabled boolean not null default false,
  product_updates_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.email_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_id text not null check (provider_id in ('gmail', 'outlook', 'yahoo', 'icloud', 'proton', 'fastmail', 'imap')),
  external_account_id text not null,
  email_address text not null,
  display_name text,
  connection_status text not null default 'pending'
    check (connection_status in ('pending', 'connected', 'reauthorization_required', 'disconnected', 'error')),
  granted_scopes text[] not null default '{}',
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider_id, external_account_id)
);

create index email_accounts_user_id_idx on public.email_accounts(user_id);

create table public.email_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.email_accounts(id) on delete cascade,
  provider_message_id text not null,
  provider_thread_id text,
  from_address jsonb not null default '{}'::jsonb,
  to_addresses jsonb not null default '[]'::jsonb,
  cc_addresses jsonb not null default '[]'::jsonb,
  subject text not null default '',
  snippet text not null default '',
  received_at timestamptz,
  is_read boolean not null default false,
  is_starred boolean not null default false,
  folder_ids text[] not null default '{}',
  labels text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, provider_message_id)
);

create index email_messages_user_received_idx
  on public.email_messages(user_id, received_at desc);
create index email_messages_account_received_idx
  on public.email_messages(account_id, received_at desc);
create index email_messages_user_unread_idx
  on public.email_messages(user_id, received_at desc)
  where is_read = false;

create table public.email_sync_state (
  account_id uuid primary key references public.email_accounts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  sync_cursor text,
  provider_history_id text,
  sync_status text not null default 'idle'
    check (sync_status in ('idle', 'queued', 'syncing', 'healthy', 'retrying', 'error')),
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error_code text,
  updated_at timestamptz not null default now()
);

create table public.email_action_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.email_accounts(id) on delete cascade,
  provider_message_id text not null,
  action text not null check (action in ('archive', 'trash', 'mark-read', 'mark-unread', 'star', 'unstar')),
  action_status text not null default 'requested'
    check (action_status in ('requested', 'succeeded', 'failed')),
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  failure_code text
);

create index email_action_log_user_requested_idx
  on public.email_action_log(user_id, requested_at desc);

-- OAuth credentials are encrypted by the application before insertion.
-- The encryption key belongs in Edge Function/server secrets, never in this database row.
create table private.email_provider_credentials (
  account_id uuid primary key references public.email_accounts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_id text not null,
  encrypted_access_token text,
  encrypted_refresh_token text,
  access_token_expires_at timestamptz,
  encryption_key_version integer not null default 1,
  updated_at timestamptz not null default now()
);

alter table private.email_provider_credentials enable row level security;
revoke all on table private.email_provider_credentials from public, anon, authenticated;
grant all on table private.email_provider_credentials to service_role;

-- RLS is enabled on every exposed application table.
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.email_accounts enable row level security;
alter table public.email_messages enable row level security;
alter table public.email_sync_state enable row level security;
alter table public.email_action_log enable row level security;

grant select, insert, update, delete on
  public.profiles,
  public.user_preferences,
  public.email_accounts,
  public.email_messages,
  public.email_sync_state,
  public.email_action_log
to authenticated;

grant all on
  public.profiles,
  public.user_preferences,
  public.email_accounts,
  public.email_messages,
  public.email_sync_state,
  public.email_action_log
to service_role;

create policy "profiles_select_own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles
  for update to authenticated using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "preferences_select_own" on public.user_preferences
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "preferences_insert_own" on public.user_preferences
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "preferences_update_own" on public.user_preferences
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "email_accounts_select_own" on public.email_accounts
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "email_accounts_insert_own" on public.email_accounts
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "email_accounts_update_own" on public.email_accounts
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "email_accounts_delete_own" on public.email_accounts
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "email_messages_select_own" on public.email_messages
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "email_messages_insert_own" on public.email_messages
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.email_accounts a
      where a.id = account_id and a.user_id = (select auth.uid())
    )
  );
create policy "email_messages_update_own" on public.email_messages
  for update to authenticated using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.email_accounts a
      where a.id = account_id and a.user_id = (select auth.uid())
    )
  );
create policy "email_messages_delete_own" on public.email_messages
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "email_sync_state_select_own" on public.email_sync_state
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "email_action_log_select_own" on public.email_action_log
  for select to authenticated using ((select auth.uid()) = user_id);

-- These records are written only by trusted server-side sync/action code.
revoke insert, update, delete on
  public.email_sync_state,
  public.email_action_log
from authenticated;

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger preferences_set_updated_at before update on public.user_preferences
  for each row execute function public.set_updated_at();
create trigger email_accounts_set_updated_at before update on public.email_accounts
  for each row execute function public.set_updated_at();
create trigger email_messages_set_updated_at before update on public.email_messages
  for each row execute function public.set_updated_at();
create trigger email_sync_state_set_updated_at before update on public.email_sync_state
  for each row execute function public.set_updated_at();
create trigger provider_credentials_set_updated_at before update on private.email_provider_credentials
  for each row execute function public.set_updated_at();
