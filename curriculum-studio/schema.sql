-- Curriculum Studio staging schema. Apply only after review.
begin;
create table public.curriculum_jobs (
 id uuid primary key default gen_random_uuid(),
 chapter_id uuid not null references public.chapters(id),
 source_text text not null check(length(source_text) between 100 and 180000),
 source_hash text not null,
 provider_id uuid not null references public.ai_providers(id),
 plan jsonb,
 lessons jsonb not null default '[]',
 cursor integer not null default 0 check(cursor>=0),
 stage text not null default 'plan' check(stage in ('plan','generate','review','ready','saved','published','failed')),
 lease_until timestamptz,
 lease_token uuid,
 error text,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(chapter_id,source_hash,provider_id)
);
alter table public.curriculum_jobs enable row level security;
revoke all on public.curriculum_jobs from public,anon,authenticated;
grant select,insert,update on public.curriculum_jobs to service_role;
create table public.curriculum_daily_usage (
 provider_id uuid not null references public.ai_providers(id),
 day date not null,
 calls integer not null check(calls>0),
 primary key(provider_id,day)
);
alter table public.curriculum_daily_usage enable row level security;
revoke all on public.curriculum_daily_usage from public,anon,authenticated;
grant select,insert,update on public.curriculum_daily_usage to service_role;
create function public.curriculum_reserve_call(p uuid, cap integer) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare reserved integer;
begin
 if cap < 1 or cap > 500 then return false; end if;
 insert into public.curriculum_daily_usage(provider_id,day,calls)
 values(p,(now() at time zone 'utc')::date,1)
 on conflict(provider_id,day) do update set calls=public.curriculum_daily_usage.calls+1
 where public.curriculum_daily_usage.calls < cap returning calls into reserved;
 return reserved is not null;
end $$;
revoke all on function public.curriculum_reserve_call(uuid,integer) from public,anon,authenticated;
grant execute on function public.curriculum_reserve_call(uuid,integer) to service_role;
commit;
