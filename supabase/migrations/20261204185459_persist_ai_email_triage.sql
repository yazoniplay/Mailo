-- Persist Mailo's AI triage so inbox decisions survive reloads and syncs.
alter table public.email_messages
  add column if not exists ai_priority text check (ai_priority in ('low', 'normal', 'high')),
  add column if not exists ai_reply_needed boolean,
  add column if not exists ai_action_needed boolean,
  add column if not exists ai_triage_summary text,
  add column if not exists ai_triaged_at timestamptz;

create index if not exists email_messages_user_ai_priority_idx
  on public.email_messages(user_id, ai_priority, received_at desc)
  where ai_priority = 'high';
create index if not exists email_messages_user_ai_reply_idx
  on public.email_messages(user_id, received_at desc)
  where ai_reply_needed = true;
