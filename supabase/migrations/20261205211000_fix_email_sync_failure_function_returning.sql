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
  returning existing.attempt_count, existing.status
  into v_attempt_count, v_status;

  return query select v_attempt_count, v_status;
end;
$$;