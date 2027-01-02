-- Synthetic local fixtures only. Run through tests/prepare.mjs.
begin;
insert into public.classes(department,section,year)
select 'DEMO', chr(64+n), 2 from generate_series(1,15)n
on conflict (department,section,year) do nothing;

insert into public.students(reg_no,name,email,department,section,year,gender)
select 'DEMO'||lpad(n::text,4,'0'), 'Demo Student '||n, 'student'||n||'@example.invalid',
  'DEMO', chr(65+(n-1)%15), 2, case when n%2=1 then 'F' else 'M' end
from generate_series(1,1000)n on conflict (reg_no) do nothing;

insert into public.staffs(name,email,designation,department,section,class_id)
select 'Demo Faculty '||n,'staff'||n||'@example.invalid','CA','DEMO',c.section,c.id
from generate_series(1,24)n join public.classes c
  on c.department='DEMO' and c.year=2 and c.section=chr(65+(n-1)%15)
on conflict (email) do nothing;
insert into public.staffs(name,email,designation,department)
values('Demo Head','head@example.invalid','HOD','DEMO') on conflict (email) do nothing;
commit;
