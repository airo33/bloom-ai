-- Per-user sliding-window rate limiting for the AI edge functions. Without
-- this, an authenticated user (now required -- see the requireUser auth
-- fix) could still script unlimited generate-plan/adjust-plan/chat-physio
-- calls at full Anthropic cost with no guardrail.

create table if not exists public.rate_limit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  endpoint text not null,
  created_at timestamptz not null default now()
);

create index if not exists rate_limit_events_user_endpoint_idx
  on public.rate_limit_events (user_id, endpoint, created_at);

-- RLS on with no policies: default-deny for anon/authenticated via
-- PostgREST. Only the SECURITY DEFINER function below (called with the
-- service role from the edge functions) ever touches this table.
alter table public.rate_limit_events enable row level security;

create or replace function public.check_and_record_rate_limit(
  p_user_id uuid,
  p_endpoint text,
  p_limit int,
  p_window_minutes int
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  -- Serialize concurrent calls for the same (user, endpoint) so a burst
  -- of simultaneous requests can't all read "under limit" before any of
  -- them records -- otherwise the check itself would be racy.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_endpoint, 0));

  -- Prune this user/endpoint's own stale rows so the table self-bounds
  -- without a separate cleanup job.
  delete from public.rate_limit_events
  where user_id = p_user_id and endpoint = p_endpoint
    and created_at <= now() - (p_window_minutes || ' minutes')::interval;

  select count(*) into v_count
  from public.rate_limit_events
  where user_id = p_user_id and endpoint = p_endpoint;

  if v_count >= p_limit then
    return false;
  end if;

  insert into public.rate_limit_events (user_id, endpoint) values (p_user_id, p_endpoint);
  return true;
end;
$$;

-- Only callable by the edge functions (service role), never directly by a
-- client -- an authenticated user could otherwise pass an arbitrary
-- p_user_id and tamper with someone else's rate-limit counters.
revoke all on function public.check_and_record_rate_limit(uuid, text, int, int) from public;
grant execute on function public.check_and_record_rate_limit(uuid, text, int, int) to service_role;
