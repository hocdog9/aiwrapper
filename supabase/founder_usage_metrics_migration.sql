-- Apply after founder_controls_migration.sql. Keep the original RPC for older deployments.
begin;
alter table public.founder_outcomes add column if not exists cache_write_tokens bigint
  check (cache_write_tokens >= 0);

create or replace function public.founder_finish(p_id uuid,p_status text,p_cost bigint,p_input bigint,
  p_output bigint,p_cached bigint,p_reasoning bigint,p_latency integer,p_category text,p_cache_write bigint)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  perform 1 from public.founder_settings where singleton for update;
  insert into public.founder_outcomes(call_id,status,cost,input_tokens,output_tokens,cached_tokens,
    reasoning_tokens,latency_ms,category,cache_write_tokens)
  values(p_id,p_status,p_cost,p_input,p_output,p_cached,p_reasoning,p_latency,p_category,p_cache_write)
  on conflict(call_id) do nothing;
end $$;

-- Count submissions once, including partial successes and reruns. Count all provider attempts
-- for those submissions, including failed attempts and retries. Unknown cache writes stay null.
create or replace function public.founder_usage_metrics(p_start timestamptz,p_end timestamptz)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
  with calls as (
    select l.request_id, l.provider, l.exposure, l.latency_ms, l.category,
      l.cached_tokens, o.cache_write_tokens, r.status = 'succeeded' as completed
    from public.founder_ledger l
    left join public.founder_outcomes o on o.call_id = l.id
    left join public.consensus_requests r on r.id = l.request_id
    where l.created_at >= p_start and l.created_at < p_end
  ), totals as (
    select count(distinct request_id) filter (where completed) as questions,
      sum(exposure) filter (where completed) as spend,
      count(*) filter (where completed and provider = 'Claude') as claude_calls,
      sum(cached_tokens) filter (where provider = 'Claude') as reads,
      sum(cache_write_tokens) filter (where provider = 'Claude') as writes,
      count(*) filter (where provider = 'Claude' and cache_write_tokens is null) as unknown_writes,
      round(avg(latency_ms) filter (where provider = 'Claude')) as latency,
      count(*) filter (where category = 'empty_response') as empty_answers,
      count(*) filter (where category = 'incomplete_batch') as incomplete_batches
    from calls
  )
  select jsonb_build_object('Completed questions',questions,
    'Exposure per completed question',round(spend/nullif(questions,0)),
    'Claude calls per completed question',round(claude_calls::numeric/nullif(questions,0),2),
    'Claude cache reads (tokens)',reads,'Claude cache writes (tokens)',writes,
    'Claude calls with unknown writes',unknown_writes,'Claude average latency (ms)',latency,
    'Empty responses',empty_answers,'Incomplete batches',incomplete_batches)
  from totals;
$$;
revoke all on function public.founder_finish(uuid,text,bigint,bigint,bigint,bigint,bigint,integer,text,bigint),
  public.founder_usage_metrics(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.founder_finish(uuid,text,bigint,bigint,bigint,bigint,bigint,integer,text,bigint),
  public.founder_usage_metrics(timestamptz,timestamptz) to service_role;
commit;
notify pgrst, 'reload schema';
