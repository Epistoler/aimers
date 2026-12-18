begin;

create function public.aimers_publish_exact_lesson(p_chapter_id uuid, p_part_id uuid, p_sha256 text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if not coalesce(public.is_teacher(), false) then
    raise insufficient_privilege using message = 'Teacher approval is required';
  end if;
  update public.parts
    set status = 'published', published_at = now(), updated_at = now()
  where id = p_part_id and chapter_id = p_chapter_id and status = 'draft'
    and checks->'ok' = 'true'::jsonb
    and (checks->'generated' is distinct from 'true'::jsonb
         or checks->'ai_review'->'approved' = 'true'::jsonb)
    and pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(html, 'UTF8')), 'hex') = p_sha256;
  return found;
end;
$$;
revoke all on function public.aimers_publish_exact_lesson(uuid, uuid, text) from public, anon;
grant execute on function public.aimers_publish_exact_lesson(uuid, uuid, text) to authenticated;

create schema if not exists aimers_internal;
revoke all on schema aimers_internal from public, anon;
grant usage on schema aimers_internal to authenticated;

create function aimers_internal.approved_student_providers()
returns table(provider text) language sql stable security definer set search_path = '' as $$
  select distinct m.family::text as provider
  from public.ai_gateway_models m
  join public.ai_gateway_pools p on p.family = m.family
  join public.ai_providers c on c.id = m.connection_id
  where (select public.is_approved()) is true
    and m.approved and m.student_allowed and p.approved and p.student_allowed
    and c.active and nullif(c.secret, '') is not null
    and m.model ~ '^[A-Za-z0-9_@./:-]+$'
    and (m.family = 'groq'
         or (m.family = 'openrouter' and m.model like '%:free')
         or (m.family = 'cloudflare' and (m.model like '@cf/%' or m.model like '@hf/%')
             and m.neuron_input > 0 and m.neuron_output > 0 and p.units_daily > 0))
  order by provider;
$$;
revoke all on function aimers_internal.approved_student_providers() from public, anon;
grant execute on function aimers_internal.approved_student_providers() to authenticated;

create function public.aimers_approved_student_providers()
returns table(provider text) language sql stable security invoker set search_path = '' as $$
  select r.provider from aimers_internal.approved_student_providers() r;
$$;
revoke all on function public.aimers_approved_student_providers() from public, anon;
grant execute on function public.aimers_approved_student_providers() to authenticated;

commit;
