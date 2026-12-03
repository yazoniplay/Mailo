-- Server-only credential access through service-role RPCs.
-- The private schema remains outside the Data API exposed schema list.

create or replace function public.mailo_store_provider_credentials(
  p_account_id uuid,
  p_user_id uuid,
  p_provider_id text,
  p_encrypted_access_token text,
  p_encrypted_refresh_token text,
  p_access_token_expires_at timestamptz,
  p_encryption_key_version integer default 1
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.email_accounts a
    where a.id = p_account_id
      and a.user_id = p_user_id
      and a.provider_id = p_provider_id
  ) then
    raise exception 'Email account ownership check failed';
  end if;

  insert into private.email_provider_credentials (
    account_id, user_id, provider_id, encrypted_access_token,
    encrypted_refresh_token, access_token_expires_at,
    encryption_key_version, updated_at
  ) values (
    p_account_id, p_user_id, p_provider_id, p_encrypted_access_token,
    p_encrypted_refresh_token, p_access_token_expires_at,
    p_encryption_key_version, now()
  )
  on conflict (account_id) do update set
    user_id = excluded.user_id,
    provider_id = excluded.provider_id,
    encrypted_access_token = excluded.encrypted_access_token,
    encrypted_refresh_token = coalesce(excluded.encrypted_refresh_token, private.email_provider_credentials.encrypted_refresh_token),
    access_token_expires_at = excluded.access_token_expires_at,
    encryption_key_version = excluded.encryption_key_version,
    updated_at = now();
end;
$$;

create or replace function public.mailo_read_provider_credentials(p_account_id uuid)
returns table (
  user_id uuid,
  provider_id text,
  encrypted_access_token text,
  encrypted_refresh_token text,
  access_token_expires_at timestamptz,
  encryption_key_version integer
)
language sql
security definer
set search_path = ''
as $$
  select c.user_id, c.provider_id, c.encrypted_access_token,
         c.encrypted_refresh_token, c.access_token_expires_at,
         c.encryption_key_version
  from private.email_provider_credentials c
  where c.account_id = p_account_id;
$$;

revoke all on function public.mailo_store_provider_credentials(uuid, uuid, text, text, text, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.mailo_read_provider_credentials(uuid) from public, anon, authenticated;
grant execute on function public.mailo_store_provider_credentials(uuid, uuid, text, text, text, timestamptz, integer) to service_role;
grant execute on function public.mailo_read_provider_credentials(uuid) to service_role;
