-- Staging only. Add conversation ownership without changing existing doubt behavior.
begin;
create table public.ai_conversations (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null default 'tutor' check(kind in ('tutor','author')),
 title text not null default 'New chat' check(length(title) between 1 and 120),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 archived boolean not null default false,
 lease_token uuid,
 lease_until timestamptz,
 unique(id,user_id)
);
alter table public.ai_conversations enable row level security;
revoke all on public.ai_conversations from public,anon,authenticated;
grant select,insert,update,delete on public.ai_conversations to service_role;
create index ai_conversations_owner_recent on public.ai_conversations(user_id,updated_at desc);
alter table public.doubt_threads add column conversation_id uuid,
 add column chat_request_id uuid,
 add column chat_visuals jsonb not null default '[]'::jsonb,
 add column chat_edit jsonb,
 add column chat_mode text,
 add column chat_marks integer;
alter table public.doubt_threads add constraint doubt_conversation_owner_fk foreign key(conversation_id,user_id) references public.ai_conversations(id,user_id) on delete cascade;
alter table public.doubt_threads add constraint doubt_chat_visuals_array check(jsonb_typeof(chat_visuals)='array' and jsonb_array_length(chat_visuals)<=3);
alter table public.doubt_threads add constraint doubt_chat_mode_valid check(chat_mode is null or chat_mode in ('learn','board','magic','author'));
alter table public.doubt_threads add constraint doubt_chat_marks_valid check(chat_marks is null or chat_marks in (2,3,5));
alter table public.doubt_threads add constraint doubt_chat_edit_shape check(chat_edit is null or (jsonb_typeof(chat_edit)='object' and octet_length(chat_edit::text)<=120000 and chat_mode='author'));
create unique index doubt_chat_request_unique on public.doubt_threads(conversation_id,chat_request_id) where chat_request_id is not null;
create index doubt_chat_recent on public.doubt_threads(conversation_id,created_at);
commit;
