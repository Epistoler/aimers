alter table public.production_hosts add column if not exists chat_polled_at timestamptz;
alter table public.production_hosts add column if not exists chat_provider_families text[] not null default '{}';

create table public.teacher_relay_chat_requests (
  id uuid primary key,
  user_id uuid not null references auth.users on delete cascade,
  conversation_id uuid not null references public.educator_conversations on delete cascade,
  host_id text not null references public.production_hosts(host_id),
  message text not null check (char_length(message) <= 2000),
  families text[] not null check (cardinality(families) between 1 and 40),
  state text not null default 'queued' check (state in ('queued', 'running', 'done', 'failed')),
  claim_id uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '4 minutes'
);
create index teacher_relay_chat_pending on public.teacher_relay_chat_requests(host_id, created_at)
  where state = 'queued';
alter table public.teacher_relay_chat_requests enable row level security;
revoke all on public.teacher_relay_chat_requests from public, anon, authenticated;
grant select, insert, update, delete on public.teacher_relay_chat_requests to service_role;

create function public.finish_teacher_relay_chat(
  p_request uuid, p_host text, p_claim uuid, p_reply text, p_family text, p_model text
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  job public.teacher_relay_chat_requests%rowtype;
begin
  select * into job from public.teacher_relay_chat_requests
  where id = p_request and host_id = p_host and claim_id = p_claim
  for update;
  if not found then return false; end if;
  if job.state in ('done', 'failed') then return true; end if;
  if job.state <> 'running' or job.expires_at <= now() then return false; end if;
  if p_reply is null then
    update public.teacher_relay_chat_requests set state = 'failed', message = '' where id = job.id;
    return true;
  end if;
  if p_family is null or not (p_family = any(job.families)) or nullif(trim(p_model), '') is null then
    return false;
  end if;
  insert into public.educator_chat_turns(conversation_id, request_id, role, text)
    values (job.conversation_id, 'relay:user:' || job.id, 'user', job.message);
  insert into public.educator_chat_turns(conversation_id, request_id, role, text, provider_used, model_used)
    values (job.conversation_id, 'relay:assistant:' || job.id, 'assistant', left(p_reply, 16000),
      p_family || ' / ' || left(p_model, 120), left(p_model, 120));
  update public.educator_conversations set updated_at = now()
    where id = job.conversation_id and user_id = job.user_id;
  update public.teacher_relay_chat_requests set state = 'done', message = '' where id = job.id;
  return true;
end;
$$;
revoke all on function public.finish_teacher_relay_chat(uuid, text, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.finish_teacher_relay_chat(uuid, text, uuid, text, text, text)
  to service_role;
