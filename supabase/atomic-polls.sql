-- Apply after setup.sql from 69818c3. Rollback only after reverting the app:
-- drop function public.answer_poll(integer,text,integer,text,text);
-- drop function public.edit_poll(integer,integer,jsonb);
begin;

create or replace function public.answer_poll(
  p_id integer, p_reg text, p_index integer, p_option text, p_comment text
) returns integer language plpgsql set search_path = '' as $$
declare
  item public.polls%rowtype;
  checked_at timestamptz;
  comment_text text := '';
begin
  select * into item from public.polls where id = p_id for update;
  if not found then return 404; end if;
  -- now() is the transaction start, possibly before a long wait for the lock.
  checked_at := clock_timestamp();
  if item.scheduled_at_time > checked_at or item.deadline_at <= checked_at
      or item.auto_delete_at <= checked_at or not exists (
    select 1 from public.students s join public.classes c
      on c.department = s.department and c.section = s.section
      and (c.year is null or s.year is null or c.year = s.year)
    where c.id = item.class_id and s.reg_no = p_reg and (
      coalesce(item.target_gender, 'all') = 'all'
      or (item.target_gender = 'boys' and s.gender in ('M','Male'))
      or (item.target_gender = 'girls' and s.gender in ('F','Female'))
    )
  ) then return 403; end if;
  if p_option is null or p_index is null or p_index < 0 or p_index >= cardinality(item.options)
      or item.options[p_index+1] is distinct from p_option then return 409; end if;

  if item.poll_category = 'General Poll' or
      (item.poll_category = 'Attendance' and lower(trim(p_option)) = 'absent') then
    comment_text := trim(coalesce(p_comment,''));
    if item.poll_category = 'Attendance' and comment_text = '' then return 400; end if;
    if length(comment_text) > 1000 then return 400; end if;
  end if;
  insert into public.poll_responses (poll_id, student_reg_no, option_index, response, responded_at)
    values (p_id, p_reg, p_index, p_option ||
      case when comment_text = '' then '' else ' - ' || comment_text end, checked_at)
    on conflict (poll_id, student_reg_no) do update set
      option_index = excluded.option_index, response = excluded.response, responded_at = excluded.responded_at;
  return 200;
end $$;

create or replace function public.edit_poll(p_id integer, p_staff integer, p_patch jsonb)
returns integer language plpgsql set search_path = '' as $$
declare
  group_key uuid;
  ids integer[] := '{}';
  item public.polls%rowtype;
  changes public.polls%rowtype;
begin
  select group_id into group_key from public.polls where id = p_id;
  if not found then return 404; end if;
  -- Acquire every section in the same order even if two editors chose different sections.
  for item in select * from public.polls where id = p_id or group_id = group_key order by id for update loop
    if item.staff_id is distinct from p_staff then return 403; end if;
    ids := array_append(ids, item.id);
  end loop;
  if not (p_id = any(ids)) then return 404; end if;
  if exists (select 1 from public.polls where id = any(ids) and auto_delete_at <= clock_timestamp())
    then return 404; end if;
  -- Staff can still edit scheduled polls and extend deadlines. Only answers require an open window.
  changes := jsonb_populate_record(null::public.polls, p_patch);
  if exists (select 1 from public.poll_responses where poll_id = any(ids)) and
     exists (select 1 from public.polls p where p.id = any(ids)
        and p.options is distinct from changes.options[1:cardinality(p.options)])
    then return 409; end if;
  update public.polls set title = changes.title, options = changes.options,
    poll_category = changes.poll_category, contest_type = changes.contest_type,
    custom_question = changes.custom_question, link_url = changes.link_url,
    target_gender = changes.target_gender, deadline_at = changes.deadline_at,
    scheduled_at_time = changes.scheduled_at_time, auto_delete_days = changes.auto_delete_days,
    auto_delete_at = changes.auto_delete_at, last_modified_at = clock_timestamp()
  where id = any(ids);
  return 200;
end $$;

revoke all on function public.answer_poll, public.edit_poll from public, anon, authenticated;
grant execute on function public.answer_poll, public.edit_poll to service_role;
commit;
