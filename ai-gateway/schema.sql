-- Intelligence Gateway: additive schema; no keys, prompts or student identities in telemetry.
create table public.ai_gateway_pools (
 family text primary key check(family in ('groq','openrouter','cloudflare')),
 approved boolean not null default false,
 student_allowed boolean not null default false,
 rpm integer not null check(rpm between 1 and 10000),
 rpd integer not null check(rpd between 1 and 100000),
 tpm bigint not null check(tpm between 1 and 1000000000),
 tpd bigint not null check(tpd between 1 and 10000000000),
 units_daily bigint not null default 0 check(units_daily>=0),
 updated_at timestamptz not null default now()
);
-- Conservative shared pools across all credentials of a family. Caps are local budgets,
-- not a statement of the provider's current account limits.
insert into public.ai_gateway_pools(family,rpm,rpd,tpm,tpd,units_daily) values
 ('groq',10,100,10000,100000,0),
 ('openrouter',20,50,100000,1000000,0),
 ('cloudflare',5,100,30000,1000000,10000);
create table public.ai_gateway_models (
 id uuid primary key default gen_random_uuid(),
 connection_id uuid not null references public.ai_providers(id) on delete cascade,
 family text not null references public.ai_gateway_pools(family),
 model text not null check(length(model) between 1 and 250),
 level integer not null check(level between 1 and 4),
 approved boolean not null default false,
 student_allowed boolean not null default false,
 context_tokens integer not null check(context_tokens between 2048 and 2000000),
 output_tokens integer not null check(output_tokens between 256 and 32768),
 rpm integer not null check(rpm between 1 and 10000),
 rpd integer not null check(rpd between 1 and 100000),
 tpm bigint not null check(tpm between 1 and 1000000000),
 tpd bigint not null check(tpd between 1 and 10000000000),
 neuron_input numeric not null default 0 check(neuron_input>=0 and neuron_input<=10000000),
 neuron_output numeric not null default 0 check(neuron_output>=0 and neuron_output<=10000000),
 structured boolean not null default true,
 updated_at timestamptz not null default now(),
 unique(connection_id,model)
);
create table public.ai_gateway_attempts (
 id uuid primary key default gen_random_uuid(),
 model_id uuid references public.ai_gateway_models(id) on delete set null,
 family text not null references public.ai_gateway_pools(family),
 model text not null,
 task text not null,
 complexity integer not null check(complexity between 0 and 100),
 required_level integer not null check(required_level between 1 and 4),
 rank_score numeric not null,
 input_reserved integer not null check(input_reserved>=0),
 output_reserved integer not null check(output_reserved>=0),
 units_reserved bigint not null check(units_reserved>=0),
 actual_input integer check(actual_input>=0),actual_output integer check(actual_output>=0),
 status text not null default 'reserved' check(status in ('reserved','valid','invalid','rate_limit','auth_error','unavailable')),
 latency_ms integer,
 cooldown_until timestamptz,
 quota_headers jsonb,
 created_at timestamptz not null default now()
);
create index ai_gateway_attempt_family_time on public.ai_gateway_attempts(family,created_at desc);
create index ai_gateway_attempt_model_time on public.ai_gateway_attempts(model_id,created_at desc);
-- Separate human verified outcomes from transport/format success.
create table public.ai_gateway_reviews (
 attempt_id uuid primary key references public.ai_gateway_attempts(id) on delete cascade,
 correct boolean not null,
 reviewed_at timestamptz not null default now()
);
create table public.ai_gateway_events (
 id bigint generated always as identity primary key,
 task text not null, complexity integer not null, required_level integer not null,
 decision jsonb not null, created_at timestamptz not null default now()
);
do $$ declare t text; begin
 foreach t in array array['ai_gateway_pools','ai_gateway_models','ai_gateway_attempts','ai_gateway_reviews','ai_gateway_events'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end $$;
grant usage,select on sequence public.ai_gateway_events_id_seq to service_role;
-- Reserve one call under the common pool lock before any inference. Rolling windows
-- deliberately overcount relative to calendar resets and keep failed reservations.
create function public.ai_gateway_reserve(p_model uuid,p_task text,p_level integer,p_complexity integer,p_rank numeric,p_input integer,p_output integer,p_student boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare m public.ai_gateway_models%rowtype; g public.ai_gateway_pools%rowtype;
 a record; b record; u bigint; aid uuid; t timestamptz:=clock_timestamp();
begin
 select * into m from public.ai_gateway_models where id=p_model;
 if not found then return jsonb_build_object('ok',false,'reason','missing model'); end if;
 perform pg_advisory_xact_lock(hashtext('aimers-gateway-'||m.family));
 select * into m from public.ai_gateway_models where id=p_model;
 select * into g from public.ai_gateway_pools where family=m.family;
 if not m.approved or not g.approved or (p_student and not (m.student_allowed and g.student_allowed))
 or not exists(select 1 from public.ai_providers where id=m.connection_id and active) then
 return jsonb_build_object('ok',false,'reason','approval required'); end if;
 if p_input<1 or p_output<1 or p_output>m.output_tokens or p_input+p_output>m.context_tokens
 then return jsonb_build_object('ok',false,'reason','context or output limit'); end if;
 if exists(select 1 from public.ai_gateway_attempts where family=m.family and cooldown_until>t and status='rate_limit')
 then return jsonb_build_object('ok',false,'reason','shared rate limit cooldown'); end if;
 if exists(select 1 from public.ai_gateway_attempts where family=m.family and model=m.model and cooldown_until>t)
 then return jsonb_build_object('ok',false,'reason','model cooldown'); end if;
 u:=case when m.family='cloudflare' then ceil((m.neuron_input*p_input+m.neuron_output*p_output)/1000000*1.15) else 0 end;
 if m.family='cloudflare' and (m.neuron_input<=0 or m.neuron_output<=0 or g.units_daily<=0)
 then return jsonb_build_object('ok',false,'reason','neuron rates not configured');end if;
 select count(*) filter(where created_at>=t-interval '1 minute') rpm,count(*) rpd,
 coalesce(sum(case when status='valid' and actual_input is not null and actual_output is not null then actual_input+actual_output else input_reserved+output_reserved end) filter(where created_at>=t-interval '1 minute'),0) tpm,
 coalesce(sum(case when status='valid' and actual_input is not null and actual_output is not null then actual_input+actual_output else input_reserved+output_reserved end),0) tpd,coalesce(sum(units_reserved),0) units
 into a from public.ai_gateway_attempts where family=m.family and created_at>=t-interval '24 hours';
 select count(*) filter(where created_at>=t-interval '1 minute') rpm,count(*) rpd,
 coalesce(sum(case when status='valid' and actual_input is not null and actual_output is not null then actual_input+actual_output else input_reserved+output_reserved end) filter(where created_at>=t-interval '1 minute'),0) tpm,
 coalesce(sum(case when status='valid' and actual_input is not null and actual_output is not null then actual_input+actual_output else input_reserved+output_reserved end),0) tpd
 into b from public.ai_gateway_attempts where family=m.family and model=m.model and created_at>=t-interval '24 hours';
 if a.rpm>=g.rpm or a.rpd>=g.rpd or a.tpm+p_input+p_output>g.tpm or a.tpd+p_input+p_output>g.tpd
 or (g.units_daily>0 and a.units+u>g.units_daily)
 then return jsonb_build_object('ok',false,'reason','shared pool budget');end if;
 if b.rpm>=m.rpm or b.rpd>=m.rpd or b.tpm+p_input+p_output>m.tpm or b.tpd+p_input+p_output>m.tpd
 then return jsonb_build_object('ok',false,'reason','model budget');end if;
 insert into public.ai_gateway_attempts(model_id,family,model,task,complexity,required_level,rank_score,input_reserved,output_reserved,units_reserved)
 values(m.id,m.family,m.model,left(p_task,60),p_complexity,p_level,p_rank,p_input,p_output,u) returning id into aid;
 return jsonb_build_object('ok',true,'id',aid,'units',u);
end $$;
revoke all on function public.ai_gateway_reserve(uuid,text,integer,integer,numeric,integer,integer,boolean) from public,anon,authenticated;
grant execute on function public.ai_gateway_reserve(uuid,text,integer,integer,numeric,integer,integer,boolean) to service_role;
-- Exact local rolling-window aggregate; no raw prompts or API secrets.
create function public.ai_gateway_usage() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
 'pools',coalesce((select jsonb_agg(to_jsonb(x)) from (select family,count(*)::int calls,coalesce(sum(case when status='valid' and actual_input is not null and actual_output is not null then actual_input+actual_output else input_reserved+output_reserved end),0) tokens,coalesce(sum(units_reserved),0) units,count(*) filter(where status='valid') valid,max(cooldown_until) cooldown from public.ai_gateway_attempts where created_at>=now()-interval '24 hours' group by family)x),'[]'::jsonb),
 'models',coalesce((select jsonb_agg(to_jsonb(x)) from (select model_id,count(*)::int calls,coalesce(sum(case when status='valid' and actual_input is not null and actual_output is not null then actual_input+actual_output else input_reserved+output_reserved end),0) tokens,count(*) filter(where status='valid') valid,max(cooldown_until) cooldown from public.ai_gateway_attempts where created_at>=now()-interval '24 hours' group by model_id)x),'[]'::jsonb),
 'tasks',coalesce((select jsonb_agg(to_jsonb(x)) from (select a.model_id,a.task,count(*) attempts,count(*) filter(where a.status='valid') valid,count(r.attempt_id) reviewed,count(*) filter(where r.correct) correct,avg(a.latency_ms) latency from public.ai_gateway_attempts a left join public.ai_gateway_reviews r on r.attempt_id=a.id where a.created_at>=now()-interval '30 days' group by a.model_id,a.task)x),'[]'::jsonb)
 );
$$;
revoke all on function public.ai_gateway_usage() from public,anon,authenticated;
grant execute on function public.ai_gateway_usage() to service_role;

-- Associate delivered tutor responses with a reviewable attempt without duplicating private content.
alter table public.doubt_threads add column gateway_attempt_id uuid references public.ai_gateway_attempts(id) on delete set null;
create index doubt_gateway_attempt on public.doubt_threads(gateway_attempt_id) where gateway_attempt_id is not null;
