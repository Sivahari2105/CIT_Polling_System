-- Optional owner migration after atomic-polls.sql. Counts new activity only.
-- To disable while retaining counts, drop the two triggers shown below.
begin;
create table if not exists public.pollflow_totals (
  singleton boolean primary key default true check (singleton),
  polls bigint not null default 0,
  answers bigint not null default 0
);
insert into public.pollflow_totals default values on conflict do nothing;
alter table public.pollflow_totals enable row level security;
revoke all on public.pollflow_totals from public, anon, authenticated, service_role;
grant select on public.pollflow_totals to service_role;

create or replace function public.count_pollflow_inserts() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  n bigint;
begin
  if tg_relid = 'public.polls'::regclass then
    -- One group is inserted in one statement, even for multiple sections.
    select count(distinct group_id) + count(*) filter(where group_id is null) into n from added;
    if n > 0 then update public.pollflow_totals set polls = polls+n where singleton; end if;
  elsif tg_relid = 'public.poll_responses'::regclass then
    select count(*) into n from added;
    if n > 0 then update public.pollflow_totals set answers = answers+n where singleton; end if;
  end if;
  return null;
end $$;
revoke all on function public.count_pollflow_inserts() from public, anon, authenticated, service_role;

create or replace trigger pollflow_count_polls after insert on public.polls
  referencing new table as added for each statement execute function public.count_pollflow_inserts();
create or replace trigger pollflow_count_answers after insert on public.poll_responses
  referencing new table as added for each statement execute function public.count_pollflow_inserts();
commit;

-- Disable:
-- drop trigger if exists pollflow_count_polls on public.polls;
-- drop trigger if exists pollflow_count_answers on public.poll_responses;
-- drop function if exists public.count_pollflow_inserts();
