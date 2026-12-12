-- Batch 5 demo data: link the demo parent to the demo student (so wallets and parent controls can be tried), a welcome post and one listing.
insert into student_guardians (student_id, guardian_id, is_primary_fee_payer)
select st.id, g.id, false from students st join users su on su.id = st.user_id, guardians g join users gu on gu.id = g.user_id
where su.email = 'student@demo.educom.test' and gu.email = 'parent@demo.educom.test' and g.school_id = st.school_id
on conflict do nothing;
insert into posts (school_id, author_id, body)
select s.id, u.id, 'Welcome to the school community page. Share news, celebrate wins and ask questions. Please be kind: posts are checked, and anyone can report something that isn''t right.'
from schools s, users u where s.code = 'DEMO-UG-001' and u.email = 'admin@demo.educom.test'
and not exists (select 1 from posts p where p.school_id = s.id);
insert into listings (school_id, seller_id, title, description, category, price, quantity, status)
select s.id, u.id, 'Senior 4 English set books', 'Two set books in good condition, light pencil notes.', 'books', 15000, 1, 'live'
from schools s, users u where s.code = 'DEMO-UG-001' and u.email = 'teacher@demo.educom.test'
and not exists (select 1 from listings l where l.school_id = s.id);
