-- Compact demo seed for a fresh database (same school as scripts/seed.ts, without invoices or payments).
-- Run after migrations:  psql "$DATABASE_URL" -v pwhash="'<scrypt hash from src/lib/password.ts>'" -f scripts/seed-demo.sql
-- Generate the hash with: npx tsx -e "import('./src/lib/password').then(m=>m.hashPassword('YOUR-PASSWORD')).then(console.log)"

insert into schools (name, code, country, currency, motto, address, phone, email, settings) values
('Mutundwe Hill School (demo)', 'DEMO-UG-001', 'UG', 'UGX', 'Learning for life', 'Kampala, Uganda', '+256700000000', 'office@example.org',
 '{"houses":["Nile","Elgon","Rwenzori","Victoria"],"grading":{"scale":[{"min":80,"grade":"A","points":5,"remark":"Excellent"},{"min":70,"grade":"B","points":4,"remark":"Very good"},{"min":60,"grade":"C","points":3,"remark":"Good"},{"min":50,"grade":"D","points":2,"remark":"Fair"},{"min":40,"grade":"E","points":1,"remark":"Weak"},{"min":0,"grade":"F","points":0,"remark":"Fail"}],"passMark":50,"publishing":"admin_approval","lockAfterSubmit":true,"courseworkWeight":30},"promotion":{"mode":"manual","minAverage":50,"coreMustPass":true,"maxFailedSubjects":2,"distinctionAverage":80},"receiptPrefix":"RCP","settlementDelayDays":1}');

insert into users (email, name, phone, password_hash, system_role) values
('admin@demo.educom.test', 'Grace Namugga', null, :pwhash, null),
('bursar@demo.educom.test', 'Peter Okello', null, :pwhash, null),
('hod.sciences@demo.educom.test', 'Dr. Sarah Achieng', null, :pwhash, null),
('teacher@demo.educom.test', 'John Mukasa', null, :pwhash, null),
('parent@demo.educom.test', 'Rose Nakato', '+256772000001', :pwhash, null),
('sysadmin@educom.test', 'EDUCOM Support', null, :pwhash, 'system_admin');

insert into memberships (user_id, school_id, role, department)
select u.id, s.id, m.role::school_role, m.dept
from (values ('admin@demo.educom.test','institution_admin',null), ('bursar@demo.educom.test','hod','Finance'),
             ('hod.sciences@demo.educom.test','hod','Sciences'), ('teacher@demo.educom.test','staff','Languages'),
             ('parent@demo.educom.test','parent',null)) m(email, role, dept)
join users u on u.email = m.email cross join schools s where s.code = 'DEMO-UG-001';

insert into academic_years (school_id, name, starts_on, ends_on, is_active)
select id, y.name, y.s::date, y.e::date, y.act from schools,
 (values ('2026','2026-02-02','2026-12-04',true), ('2027','2027-02-01','2027-12-03',false)) y(name,s,e,act)
where code = 'DEMO-UG-001';

insert into terms (school_id, year_id, name, number, starts_on, ends_on)
select y.school_id, y.id, t.name, t.n, t.s::date, t.e::date from academic_years y
join (values ('2026','Term 1',1,'2026-02-02','2026-05-01'), ('2026','Term 2',2,'2026-05-25','2026-08-21'),
             ('2026','Term 3',3,'2026-09-14','2026-12-04'), ('2027','Term 1',1,'2027-02-01','2027-04-30')) t(yr,name,n,s,e) on t.yr = y.name;

insert into levels (school_id, stage, name, sort_order, is_final)
select s.id, l.stage::stage, l.name, l.ord, l.name = 'S6' from schools s,
 (values ('nursery','Baby Class',1),('nursery','Middle Class',2),('nursery','Top Class',3),
         ('primary','P1',4),('primary','P2',5),('primary','P3',6),('primary','P4',7),('primary','P5',8),('primary','P6',9),('primary','P7',10),
         ('lower_secondary','S1',11),('lower_secondary','S2',12),('lower_secondary','S3',13),('lower_secondary','S4',14),
         ('upper_secondary','S5',15),('upper_secondary','S6',16)) l(stage,name,ord)
where s.code = 'DEMO-UG-001';

insert into streams (school_id, level_id, name, capacity) select school_id, id, 'A', 45 from levels;

insert into subjects (school_id, name, code, department, category, stages, weight)
select s.id, x.name, x.code, x.dept, x.cat::subject_category, x.stages::stage[], x.w from schools s,
 (values ('English Language','ENG','Languages','core','{}',1.0), ('Mathematics','MTC','Sciences','core','{}',1.0),
         ('Integrated Science','SCI','Sciences','core','{primary}',1.0), ('Social Studies','SST','Humanities','core','{primary}',1.0),
         ('Biology','BIO','Sciences','core','{lower_secondary,upper_secondary}',1.0), ('Chemistry','CHE','Sciences','core','{lower_secondary,upper_secondary}',1.0),
         ('Physics','PHY','Sciences','core','{lower_secondary,upper_secondary}',1.0), ('History','HIS','Humanities','elective','{lower_secondary,upper_secondary}',1.0),
         ('Geography','GEO','Humanities','elective','{lower_secondary,upper_secondary}',1.0), ('Physical Education','PE','Sports','extra','{}',0.5)) x(name,code,dept,cat,stages,w)
where s.code = 'DEMO-UG-001';

-- Teaching: John teaches English to S4 A; the Sciences HOD teaches the sciences there.
insert into teaching_assignments (membership_id, stream_id, subject_id)
select m.id, st.id, sb.id from memberships m join users u on u.id = m.user_id
join levels l on l.name = 'S4' join streams st on st.level_id = l.id
join subjects sb on (u.email = 'teacher@demo.educom.test' and sb.code = 'ENG')
                 or (u.email = 'hod.sciences@demo.educom.test' and sb.department = 'Sciences' and (sb.stages = '{}' or 'lower_secondary' = any(sb.stages)));

-- Twelve S4 A students with one guardian each (Esther's guardian is the parent account).
insert into students (school_id, student_no, admission_no, first_name, last_name, gender, date_of_birth, nationality, status, student_type, house, logistics, consents)
select s.id, 'STU-2026-' || lpad(n::text, 4, '0'), 'ADM/2023/' || lpad(n::text, 4, '0'), fn, ln, g, ('2009-0' || ((n - 1) % 9 + 1) || '-1' || ((n - 1) % 9))::date,
       'Ugandan', 'active', case when n % 3 = 1 then 'boarding' else 'day' end, (array['Nile','Elgon','Rwenzori','Victoria'])[(n - 1) % 4 + 1],
       jsonb_build_object('transport','none','feePlan','standard','scholarshipPct', case when n = 5 then 25 else 0 end,'paymentFrequency','termly'),
       jsonb_build_object('enrolment',true,'dataPrivacy',true,'media',n % 2 = 1,'crossBorderStorage',false,'givenBy','Parent of ' || fn,'givenAt',now())
from schools s, (values (1,'Aisha','Nansubuga','female'),(2,'Brian','Ssempijja','male'),(3,'Clare','Atim','female'),(4,'David','Kato','male'),
                        (5,'Esther','Nakato','female'),(6,'Felix','Opio','male'),(7,'Gloria','Namutebi','female'),(8,'Henry','Mugisha','male'),
                        (9,'Irene','Akello','female'),(10,'Joseph','Wasswa','male'),(11,'Kevin','Tumusiime','male'),(12,'Lillian','Babirye','female')) x(n,fn,ln,g)
where s.code = 'DEMO-UG-001';

insert into guardians (school_id, user_id, name, relationship, phone)
select st.school_id, case when st.first_name = 'Esther' then (select id from users where email = 'parent@demo.educom.test') end,
       case when st.first_name = 'Esther' then 'Rose Nakato' else 'Guardian of ' || st.first_name end,
       case when st.gender = 'female' then 'Mother' else 'Father' end, '+2567720000' || (10 + right(st.student_no, 2)::int)
from students st;

insert into student_guardians (student_id, guardian_id, is_primary_fee_payer)
select st.id, g.id, true from students st join guardians g on right(g.phone, 2)::int = 10 + right(st.student_no, 2)::int;

insert into enrolments (school_id, student_id, year_id, stream_id, admitted_on)
select st.school_id, st.id, y.id, sr.id, '2026-02-02' from students st
join academic_years y on y.name = '2026' join levels l on l.name = 'S4' join streams sr on sr.level_id = l.id;

-- Term 3 marks: published, except English which waits for approval.
select setseed(0.42);
with ability as (select id, 35 + random() * 55 as a from students),
marks as (
  select st.school_id, t.id term_id, e.stream_id, sb.id subject_id, sb.code, st.id student_id,
         round(greatest(0, least(100, ab.a + (random() - 0.5) * 25)))::numeric cw,
         round(greatest(0, least(100, ab.a + (random() - 0.5) * 30)))::numeric ex
  from students st join ability ab on ab.id = st.id join enrolments e on e.student_id = st.id
  join terms t on t.name = 'Term 3' join academic_years y on y.id = t.year_id and y.name = '2026'
  join subjects sb on sb.stages = '{}' or 'lower_secondary' = any(sb.stages))
insert into assessments (school_id, term_id, stream_id, subject_id, student_id, coursework, exam, total, grade, status)
select school_id, term_id, stream_id, subject_id, student_id, cw, ex, round((cw * 30 + ex * 70) / 100, 1),
       case when (cw * 30 + ex * 70) / 100 >= 80 then 'A' when (cw * 30 + ex * 70) / 100 >= 70 then 'B' when (cw * 30 + ex * 70) / 100 >= 60 then 'C'
            when (cw * 30 + ex * 70) / 100 >= 50 then 'D' when (cw * 30 + ex * 70) / 100 >= 40 then 'E' else 'F' end,
       (case when code = 'ENG' then 'submitted' else 'published' end)::assessment_status
from marks;

insert into applications (school_id, ref, status, applicant_name, level_id, interview_at, data)
select s.id, 'APP-2027-000' || a.n, a.status::application_status, a.fn || ' ' || a.ln, l.id,
       case when a.status = 'interview_set' then timestamptz '2026-12-18 09:00+03' end,
       jsonb_build_object('student', jsonb_build_object('firstName',a.fn,'lastName',a.ln,'gender',a.g,'dateOfBirth',a.dob,'nationality','Ugandan'),
                          'academic', jsonb_build_object('levelId',l.id,'previousSchool',''),
                          'guardian', jsonb_build_object('name','Guardian of ' || a.fn,'relationship','Mother','phone','+25670100000' || a.n),
                          'documents', jsonb_build_object('birthCertificate','true','reportCard', (a.status <> 'docs_missing')::text,'photo','true'),
                          'notes', jsonb_build_object('notes',''))
from schools s, (values (1,'Mary','Nabukenya','applied','P1','female','2020-03-14'),(2,'Samuel','Okot','under_review','S1','male','2013-06-02'),
                        (3,'Ruth','Kyomuhendo','docs_missing','S1','female','2013-06-02'),(4,'Isaac','Lubega','interview_set','S1','male','2013-06-02'),
                        (5,'Faith','Auma','payment_pending','P1','female','2020-03-14')) a(n,fn,ln,status,lvl,g,dob)
join levels l on l.name = a.lvl
where s.code = 'DEMO-UG-001';

insert into fee_items (school_id, term_id, level_id, student_type, name, amount)
select t.school_id, t.id, case when f.lvl is not null then (select id from levels where name = f.lvl) end, f.st, f.name, f.amt
from terms t join academic_years y on y.id = t.year_id and y.name = '2026',
 (values ('Tuition',850000,null,null),('Development fund',100000,null,null),('Boarding',600000,null,'boarding'),('UNEB registration (UCE)',165000,'S4',null)) f(name,amt,lvl,st)
where t.name = 'Term 3';
