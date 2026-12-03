-- Create a real Mailo profile and default preferences for every Supabase Auth user.
-- This is intentionally independent from connected email providers (Gmail, Outlook, etc.).

create or replace function public.handle_new_mailo_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', '')
    )
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_mailo_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_mailo on auth.users;
create trigger on_auth_user_created_mailo
  after insert on auth.users
  for each row execute function public.handle_new_mailo_user();

-- Backfill users who signed up before this trigger existed.
insert into public.profiles (id, display_name)
select
  u.id,
  coalesce(
    nullif(u.raw_user_meta_data ->> 'full_name', ''),
    nullif(u.raw_user_meta_data ->> 'name', '')
  )
from auth.users u
on conflict (id) do nothing;

insert into public.user_preferences (user_id)
select u.id from auth.users u
on conflict (user_id) do nothing;
