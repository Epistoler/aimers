alter table public.teacher_relay_chat_requests
  add column if not exists site_tools boolean not null default false;
