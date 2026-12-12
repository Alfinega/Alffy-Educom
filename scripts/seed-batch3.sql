-- Batch 3 demo data: security policy defaults and a safeguarding lead. Run after seed-batch2.sql.
update schools set settings = settings || '{"security":{"mfaRoles":[],"maxSessions":5,"filterStrict":false,"filterExtraWords":[]}}'::jsonb where code = 'DEMO-UG-001';
update memberships m set attributes = m.attributes || '{"safeguardingLead":true}'::jsonb from users u where u.id = m.user_id and u.email = 'hod.sciences@demo.educom.test' and m.role = 'hod';
insert into custom_roles (school_id, name, description, perms) select id, 'Exams officer', 'Publishes results and keeps the timetable', '{grades.publish,timetable.manage}' from schools where code = 'DEMO-UG-001' on conflict do nothing;
