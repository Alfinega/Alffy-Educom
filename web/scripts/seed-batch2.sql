-- Batch 2 demo data (HR, payroll inputs, transport, hostel, library, inventory, alumni). Run after seed-batch1.sql.
insert into staff_profiles (membership_id, school_id, staff_no, job_title, contract_type, start_date, basic_salary, allowances, deductions, pay_method, bank_name, account_no, momo_phone, nssf_no, tin)
select m.id, m.school_id, x.no, x.title, x.ct, x.sd::date, x.basic, x.allow::jsonb, x.ded::jsonb, x.pm, x.bank, x.acct, x.momo, x.nssf, x.tin
from (values
  ('admin@demo.educom.test','STF-001','Head Teacher','permanent','2019-01-07',3500000,'[{"name":"Responsibility","amount":500000}]','[]','bank','Stanbic Bank','9030012345678',null,'NS-100001','1000123456'),
  ('bursar@demo.educom.test','STF-002','Bursar','permanent','2020-02-03',2200000,'[{"name":"Housing","amount":300000},{"name":"Transport","amount":150000}]','[{"name":"Salary advance","amount":100000}]','bank','Centenary Bank','3100045678',null,'NS-100002','1000234567'),
  ('hod.sciences@demo.educom.test','STF-003','Head of Sciences','permanent','2018-05-14',2500000,'[{"name":"Housing","amount":300000}]','[{"name":"SACCO","amount":80000}]','mobile_money',null,null,'+256772100003','NS-100003','1000345678'),
  ('teacher@demo.educom.test','STF-004','English Teacher','contract','2024-02-05',1300000,'[{"name":"Housing","amount":200000}]','[{"name":"SACCO","amount":50000}]','mobile_money',null,null,'+256752100004','NS-100004',null)
) x(email,no,title,ct,sd,basic,allow,ded,pm,bank,acct,momo,nssf,tin)
join users u on u.email = x.email join memberships m on m.user_id = u.id and m.role <> 'parent';
insert into leave_requests (school_id, membership_id, type, starts_on, ends_on, days, reason, status)
select m.school_id, m.id, 'annual', '2027-01-11', '2027-01-15', 5, 'Family visit in Mbarara', 'pending' from memberships m join users u on u.id = m.user_id where u.email = 'teacher@demo.educom.test';
insert into vehicles (school_id, reg_no, capacity, driver_name, driver_phone) select id, 'UBK 482T', 29, 'Moses Ssali', '+256701555123' from schools where code = 'DEMO-UG-001';
insert into routes (school_id, name, vehicle_id, stops, term_fee) select v.school_id, 'Entebbe Road', v.id, '{Kajjansi,Lweza,Kitende,Zana}', 350000 from vehicles v where v.reg_no = 'UBK 482T';
insert into route_assignments (student_id, route_id, stop) select st.id, r.id, x.stop from (values ('STU-2026-0002','Kajjansi'),('STU-2026-0003','Lweza'),('STU-2026-0005','Zana')) x(no,stop)
join students st on st.student_no = x.no cross join routes r where r.name = 'Entebbe Road';
insert into hostels (school_id, name, gender, warden_name) select id, h.n, h.g, h.w from schools, (values ('Nalubaale House','female','Mrs. Joan Nabirye'),('Rwenzori House','male','Mr. Paul Odongo')) h(n,g,w) where code = 'DEMO-UG-001';
insert into rooms (hostel_id, name, beds) select h.id, r.n, r.b from hostels h join (values ('Nalubaale House','N1',4),('Nalubaale House','N2',4),('Rwenzori House','R1',4),('Rwenzori House','R2',4)) r(h,n,b) on r.h = h.name;
insert into bed_allocations (school_id, room_id, bed, student_id, checked_in_at)
select st.school_id, rm.id, row_number() over (partition by rm.id order by st.student_no), st.id, now()
from students st join hostels h on h.gender = st.gender join rooms rm on rm.hostel_id = h.id and rm.name in ('N1','R1') where st.student_type = 'boarding';
insert into books (school_id, title, author, isbn, category, copies) select s.id, b.t, b.a, b.i, b.c, b.n from schools s, (values
  ('Things Fall Apart','Chinua Achebe','9780385474542','Literature',3),('The River Between','Ngũgĩ wa Thiong''o','9780435905484','Literature',2),
  ('Song of Lawino','Okot p''Bitek','9780435902452','Literature',2),('MK Secondary Mathematics Book 4','MK Publishers',null,'Mathematics',10),
  ('Comprehensive Biology for O-Level','J. Mugisha',null,'Sciences',6),('Atlas of Uganda','Ministry of Lands',null,'Geography',1)) b(t,a,i,c,n) where s.code = 'DEMO-UG-001';
insert into loans (school_id, book_id, borrower_type, student_id, issued_on, due_on)
select b.school_id, b.id, 'student', st.id, '2026-11-20', '2026-12-04' from books b, students st where b.title = 'Atlas of Uganda' and st.student_no = 'STU-2026-0004';
insert into loans (school_id, book_id, borrower_type, student_id, issued_on, due_on)
select b.school_id, b.id, 'student', st.id, '2026-12-01', '2026-12-15' from books b, students st where b.title = 'Things Fall Apart' and st.student_no = 'STU-2026-0001';
insert into suppliers (school_id, name, phone) select id, 'Kampala Stationers Ltd', '+256414250000' from schools where code = 'DEMO-UG-001';
insert into inventory_items (school_id, name, unit, reorder_level, supplier_id) select sp.school_id, i.n, i.u, i.r, sp.id from suppliers sp, (values ('Exercise books (96pg)','pcs',200),('Chalk (white)','boxes',20),('Printing paper A4','reams',15),('Bunsen burner gas','cylinders',2)) i(n,u,r);
insert into stock_movements (school_id, item_id, qty, kind, department, note) select i.school_id, i.id, m.q, m.k, m.d, m.note from inventory_items i join (values
  ('Exercise books (96pg)',1200,'received',null,'Opening stock'),('Exercise books (96pg)',-950,'issued','Languages','Term 3 issue'),
  ('Chalk (white)',60,'received',null,'Opening stock'),('Chalk (white)',-25,'issued','Sciences',null),
  ('Printing paper A4',40,'received',null,'Opening stock'),('Printing paper A4',-28,'issued','Administration','Exam printing'),
  ('Bunsen burner gas',3,'received',null,'Opening stock')) m(n,q,k,d,note) on m.n = i.name;
insert into students (school_id, student_no, admission_no, first_name, last_name, gender, date_of_birth, nationality, status, student_type)
select id, x.no, x.adm, x.fn, x.ln, x.g, x.dob::date, 'Ugandan', 'graduated', 'day' from schools, (values ('STU-2020-0101','ADM/2020/0101','Patience','Akankwasa','female','2006-04-11'),('STU-2020-0102','ADM/2020/0102','Ronald','Mutebi','male','2006-09-02')) x(no,adm,fn,ln,g,dob) where code = 'DEMO-UG-001';
insert into alumni (student_id, school_id, graduated_year, email, occupation) select st.id, st.school_id, '2025', x.e, x.o from students st join (values ('STU-2020-0101','patience.a@example.org','Makerere University, BSc Medicine'),('STU-2020-0102',null,'Kyambogo University, Engineering')) x(no,e,o) on x.no = st.student_no;
update schools set settings = settings || '{"library":{"loanDays":14,"finePerDay":500,"fineCap":20000}}'::jsonb where code = 'DEMO-UG-001';
