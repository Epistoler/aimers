-- Persistent chapter creation. The schedule wakes the existing JWT-verified Edge Function.
create table public.aimers_chapter_runs (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  owner_id uuid not null,
  chapter_title text not null,
  subject_id text,
  instructions text not null check (length(instructions) <= 4000),
  model text not null,
  source_text text not null check (length(source_text) between 100 and 180000),
  source_ref text not null,
  request_hash text not null,
  stage text not null default 'plan' check (stage in ('plan','draft','review','save','done')),
  source_cursor integer not null default 0,
  node_cursor integer not null default 0,
  plan jsonb not null default '[]',
  lessons jsonb not null default '[]',
  pending jsonb,
  review_issues jsonb not null default '[]',
  repairs integer not null default 0,
  failures integer not null default 0,
  paused boolean not null default false,
  error text,
  last_model text,
  last_level integer,
  next_at timestamptz not null default now(),
  lease uuid,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, chapter_id, request_hash)
);
alter table public.aimers_chapter_runs enable row level security;
revoke all on public.aimers_chapter_runs from public, anon, authenticated;
grant select, insert, update on public.aimers_chapter_runs to service_role;
create index aimers_chapter_runs_ready on public.aimers_chapter_runs (next_at)
  where not paused and stage <> 'done';

create schema if not exists aimers_private;
revoke all on schema aimers_private from public, anon, authenticated;
create table aimers_private.chapter_worker (
  singleton boolean primary key default true check (singleton),
  secret text not null default (gen_random_uuid()::text || gen_random_uuid()::text),
  endpoint text,
  anon_jwt text
);
insert into aimers_private.chapter_worker default values;

create function public.aimers_chapter_worker_authorized(p_secret text) returns boolean
language sql security definer set search_path = '' as $$
  select exists (select 1 from aimers_private.chapter_worker where secret = p_secret);
$$;

create function public.aimers_claim_chapter_run() returns setof public.aimers_chapter_runs
language plpgsql security invoker set search_path = '' as $$
begin
  if not pg_try_advisory_xact_lock(746102912) then return; end if;
  if exists (select 1 from public.aimers_chapter_runs where lease_until > now()) then return; end if;
  return query
    with candidate as (
      select id from public.aimers_chapter_runs
      where not paused and stage <> 'done' and next_at <= now()
      and (lease_until is null or lease_until <= now())
      order by next_at, created_at limit 1 for update skip locked
    )
    update public.aimers_chapter_runs r
    set lease=gen_random_uuid(), lease_until=now()+interval '120 seconds', updated_at=now()
    from candidate c where r.id=c.id returning r.*;
end;
$$;

create function public.aimers_save_chapter_run(p_id uuid, p_lease uuid, p_parts jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  run public.aimers_chapter_runs;
  part jsonb;
  part_position integer;
  concept_position integer;
  concept_name text;
begin
  select * into strict run from public.aimers_chapter_runs
  where id=p_id and lease=p_lease and stage='save' and lease_until>now() for update;
  if jsonb_array_length(p_parts) <> jsonb_array_length(run.plan)
    or jsonb_array_length(p_parts) = 0 then raise exception 'Incomplete chapter'; end if;
  perform 1 from public.chapters where id=run.chapter_id for update;
  select coalesce(max(position),0) into part_position from public.parts where chapter_id=run.chapter_id;
  select coalesce(max(position),0) into concept_position from public.concepts where chapter_id=run.chapter_id;
  for part in select value from jsonb_array_elements(p_parts) loop
    part_position := part_position + 1;
    concept_name := part->>'concept';
    if not exists (select 1 from public.concepts c where c.chapter_id=run.chapter_id and lower(c.name)=lower(concept_name)) then
      concept_position := concept_position + 1;
      insert into public.concepts(chapter_id,name,position) values(run.chapter_id,concept_name,concept_position);
    end if;
    insert into public.parts(chapter_id,code,title,position,html,slide_texts,n_slides,concepts,checks,status)
    values(run.chapter_id,'AI-'||run.id::text||'-'||(part->>'ordinal'),part->>'title',part_position,part->>'html',
      part->'slide_texts',(part->>'n_slides')::integer,jsonb_build_array(concept_name),part->'checks','draft');
  end loop;
  update public.aimers_chapter_runs
    set stage='done', lease=null, lease_until=null, error=null, failures=0, updated_at=now()
    where id=p_id and lease=p_lease;
end;
$$;

revoke all on function public.aimers_chapter_worker_authorized(text), public.aimers_claim_chapter_run(),
  public.aimers_save_chapter_run(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.aimers_chapter_worker_authorized(text), public.aimers_claim_chapter_run(),
  public.aimers_save_chapter_run(uuid,uuid,jsonb) to service_role;

create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('aimers-chapter-creation', '15 seconds', $schedule$
  select net.http_post(
    url := worker.endpoint,
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||worker.anon_jwt,
                                  'X-Aimers-Worker',worker.secret),
    body := '{"action":"chapter_worker"}'::jsonb,
    timeout_milliseconds := 130000)
  from aimers_private.chapter_worker worker
  where worker.endpoint is not null and worker.anon_jwt is not null
    and exists (select 1 from public.aimers_chapter_runs where not paused and stage<>'done' and next_at<=now())
    and not exists (select 1 from public.aimers_chapter_runs where lease_until>now());
$schedule$);
