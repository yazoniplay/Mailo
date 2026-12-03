-- Run mailbox synchronization every 30 minutes using Supabase Cron.
-- The target URL and bearer secret live in Supabase Vault, never in source control.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $mailo_cron$
begin
  if exists (select 1 from vault.secrets where name = 'mailo_app_url')
     and exists (select 1 from vault.secrets where name = 'mailo_cron_secret') then
    perform cron.unschedule(jobid)
    from cron.job
    where jobname = 'mailo-gmail-sync-30m';

    perform cron.schedule(
      'mailo-gmail-sync-30m',
      '*/30 * * * *',
      $mailo_job$
        select net.http_post(
          url := (select decrypted_secret from vault.decrypted_secrets where name = 'mailo_app_url') || '/api/cron/sync',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'mailo_cron_secret')
          ),
          body := jsonb_build_object('triggered_at', now()),
          timeout_milliseconds := 60000
        );
      $mailo_job$
    );
  end if;
end
$mailo_cron$;
