-- The whole chain of authority on the demo (2026-12-13): two System Masters, a System Operator for each job
-- function, and a member of staff for every non-teaching office in the demo school, plus an Arts HOD.
-- Idempotent. Every new account gets the same password as the existing demo accounts (copied from
-- admin@demo.educom.test), and System Masters must set up two-step sign-in on first use.
-- Run after migration 0010.

insert into users (email, name, phone, system_role, system_function) values
  ('master@educom.test',     'Daniel Ssempa',  '+256700000101', 'system_master',   null),
  ('master2@educom.test',    'Ruth Atim',      '+256700000102', 'system_master',   null),
  ('dba@educom.test',        'Brian Ochieng',  '+256700000103', 'system_operator', 'dba'),
  ('security@educom.test',   'Joy Akello',     '+256700000104', 'system_operator', 'security'),
  ('support@educom.test',    'Samuel Waiswa',  '+256700000105', 'system_operator', 'support'),
  ('dataentry@educom.test',  'Faith Nabirye',  '+256700000106', 'system_operator', 'data_entry'),
  ('hod.arts@demo.educom.test',   'Moses Kiggundu',  '+256700000110', null, null),
  ('finance@demo.educom.test',    'Irene Nalwanga',  '+256700000111', null, null),
  ('librarian@demo.educom.test',  'Paul Byaruhanga', '+256700000112', null, null),
  ('transport@demo.educom.test',  'Isaac Mugisha',   '+256700000113', null, null),
  ('matron@demo.educom.test',     'Agnes Nakimuli',  '+256700000114', null, null),
  ('stores@demo.educom.test',     'Henry Tumusiime', '+256700000115', null, null),
  ('hr@demo.educom.test',         'Lydia Namatovu',  '+256700000116', null, null),
  ('counsellor@demo.educom.test', 'Esther Auma',     '+256700000117', null, null)
on conflict (email) do nothing;

-- Better Auth credential accounts, sharing the demo password.
insert into accounts (id, account_id, provider_id, user_id, password)
select gen_random_uuid()::text, u.id::text, 'credential', u.id,
       (select a.password from accounts a join users x on x.id = a.user_id where x.email = 'admin@demo.educom.test')
from users u
where u.email in ('master@educom.test','master2@educom.test','dba@educom.test','security@educom.test','support@educom.test','dataentry@educom.test',
  'hod.arts@demo.educom.test','finance@demo.educom.test','librarian@demo.educom.test','transport@demo.educom.test','matron@demo.educom.test',
  'stores@demo.educom.test','hr@demo.educom.test','counsellor@demo.educom.test')
  and not exists (select 1 from accounts a where a.user_id = u.id and a.provider_id = 'credential');

-- School memberships. Non-teaching staff are Staff in an office department (spec 3.1: base role + attributes).
insert into memberships (user_id, school_id, role, department, attributes)
select u.id, sc.id, m.role::school_role, m.department, m.attributes::jsonb
from (values
  ('hod.arts@demo.educom.test',   'hod',   'Humanities', '{"title":"Head of Arts and Humanities"}'),
  ('finance@demo.educom.test',    'staff', 'Finance',    '{"title":"Accounts Assistant","finance":true}'),
  ('librarian@demo.educom.test',  'staff', 'Library',    '{"title":"Librarian"}'),
  ('transport@demo.educom.test',  'staff', 'Transport',  '{"title":"Transport Officer"}'),
  ('matron@demo.educom.test',     'staff', 'Boarding',   '{"title":"Matron"}'),
  ('stores@demo.educom.test',     'staff', 'Stores',     '{"title":"Storekeeper"}'),
  ('hr@demo.educom.test',         'staff', 'HR',         '{"title":"HR Officer"}'),
  ('counsellor@demo.educom.test', 'staff', 'Pastoral',   '{"title":"School Counsellor and Safeguarding Officer","safeguardingLead":true}')
) as m(email, role, department, attributes)
join users u on u.email = m.email
cross join schools sc
where sc.code = 'DEMO-UG-001'
on conflict do nothing;

-- Staff records, so HR, leave and payroll include them.
insert into staff_profiles (membership_id, school_id, staff_no, job_title, start_date, basic_salary, pay_method, momo_phone)
select m.id, m.school_id, 'STF-' || lpad((4 + row_number() over (order by u.email))::text, 3, '0'), m.attributes->>'title', date '2025-02-03',
       case m.department when 'Humanities' then 2400000 when 'Finance' then 1500000 when 'HR' then 1400000 when 'Library' then 1100000 when 'Pastoral' then 1500000 else 900000 end,
       'mobile_money', u.phone
from memberships m join users u on u.id = m.user_id join schools sc on sc.id = m.school_id
where sc.code = 'DEMO-UG-001' and u.email in ('hod.arts@demo.educom.test','finance@demo.educom.test','librarian@demo.educom.test','transport@demo.educom.test',
  'matron@demo.educom.test','stores@demo.educom.test','hr@demo.educom.test','counsellor@demo.educom.test')
  and not exists (select 1 from staff_profiles p where p.membership_id = m.id);
