-- ============================================================================
--  دوام · Dawam — demo seed for the Supabase schema.
--  Mirrors the local demo: 1 company, 4 departments, 3 shifts, 14 employees,
--  and ~10 weeks of attendance history generated around today.
--
--  Every demo employee uses PIN 1234.
--  Run after schema.sql:  psql < schema.sql ; psql < seed.sql
-- ============================================================================

begin;

-- wipe (demo only)
delete from public.audit_log;
delete from public.kiosk_tokens;
delete from public.attendance;
delete from public.employees;
delete from public.shifts;
delete from public.departments;
delete from public.companies;

-- ------------------------------------------------------------- company ----
insert into public.companies (id, name_ar, name_en, grace_minutes, workday_hours, kiosk_rotate_seconds, workdays)
values ('11111111-1111-4111-8111-111111111111', 'شركة النور للتجارة', 'Al Nour Trading Co.', 10, 8, 30, '{0,1,2,3,4}');

-- --------------------------------------------------------- departments ----
insert into public.departments (id, company_id, name_ar, name_en, color) values
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111111', 'التشغيل',   'Operations', '#1B44C8'),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111111', 'المبيعات',  'Sales',      '#0E9F6E'),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111111', 'الدعم الفني','Support',   '#C98500'),
  ('22222222-2222-4222-8222-222222222204', '11111111-1111-4111-8111-111111111111', 'الإدارة',   'Management', '#FF6B2C');

-- -------------------------------------------------------------- shifts ----
insert into public.shifts (id, company_id, name_ar, name_en, start_time, end_time, grace_minutes, workdays) values
  ('33333333-3333-4333-8333-333333333301', '11111111-1111-4111-8111-111111111111', 'صباحي', 'Morning', '09:00', '17:00', 10, '{0,1,2,3,4}'),
  ('33333333-3333-4333-8333-333333333302', '11111111-1111-4111-8111-111111111111', 'مبكر',  'Early',   '07:00', '15:00',  5, '{0,1,2,3,4}'),
  ('33333333-3333-4333-8333-333333333303', '11111111-1111-4111-8111-111111111111', 'مسائي', 'Evening', '14:00', '22:00', 15, '{0,1,2,3,4,6}');

-- ----------------------------------------------------------- employees ----
-- pin_hash = crypt('1234', gen_salt('bf')) for every demo row.
insert into public.employees
  (id, company_id, code, pin_hash, name_ar, name_en, department_id, shift_id, role, active, phone, email, hired_at)
select
  ('44444444-4444-4444-8444-4444444444' || lpad(v.code, 2, '0'))::uuid,
  '11111111-1111-4111-8111-111111111111',
  v.code, crypt('1234', gen_salt('bf')), v.name_ar, v.name_en,
  v.department_id::uuid, v.shift_id::uuid, v.role::employee_role, true,
  v.phone, v.code || '@alnour.example', current_date - (120 + v.ord * 37)
from (values
  ('1001', 'أحمد سعيد',    'Ahmed Saeed',    '22222222-2222-4222-8222-222222222201', '33333333-3333-4333-8333-333333333301', 'employee', '201001112233', 1),
  ('1002', 'منى خالد',     'Mona Khaled',    '22222222-2222-4222-8222-222222222202', '33333333-3333-4333-8333-333333333301', 'employee', '201002223344', 2),
  ('1003', 'كريم فؤاد',    'Karim Fouad',    '22222222-2222-4222-8222-222222222203', '33333333-3333-4333-8333-333333333303', 'employee', '201003334455', 3),
  ('1004', 'سارة منصور',   'Sara Mansour',   '22222222-2222-4222-8222-222222222204', '33333333-3333-4333-8333-333333333301', 'manager',  '201004445566', 4),
  ('1005', 'يوسف علي',     'Youssef Ali',    '22222222-2222-4222-8222-222222222201', '33333333-3333-4333-8333-333333333302', 'employee', '201005556677', 5),
  ('1006', 'نور حسن',      'Nour Hassan',    '22222222-2222-4222-8222-222222222202', '33333333-3333-4333-8333-333333333301', 'employee', '201006667788', 6),
  ('1007', 'عمر إبراهيم',  'Omar Ibrahim',   '22222222-2222-4222-8222-222222222203', '33333333-3333-4333-8333-333333333303', 'employee', '201007778899', 7),
  ('1008', 'هبة مصطفى',    'Heba Mostafa',   '22222222-2222-4222-8222-222222222201', '33333333-3333-4333-8333-333333333302', 'employee', '201008889900', 8),
  ('1009', 'طارق عبد الله','Tarek Abdallah', '22222222-2222-4222-8222-222222222202', '33333333-3333-4333-8333-333333333301', 'employee', '201009990011', 9),
  ('1010', 'دينا رشاد',    'Dina Rashad',    '22222222-2222-4222-8222-222222222203', '33333333-3333-4333-8333-333333333301', 'employee', '201010001122', 10),
  ('1011', 'مصطفى كامل',   'Mostafa Kamel',  '22222222-2222-4222-8222-222222222201', '33333333-3333-4333-8333-333333333303', 'employee', '201011112233', 11),
  ('1012', 'ليلى سمير',    'Layla Samir',    '22222222-2222-4222-8222-222222222204', '33333333-3333-4333-8333-333333333301', 'employee', '201012223344', 12),
  ('1013', 'زياد فاروق',   'Ziad Farouk',    '22222222-2222-4222-8222-222222222202', '33333333-3333-4333-8333-333333333302', 'employee', '201013334455', 13),
  ('1014', 'ريم عادل',     'Reem Adel',      '22222222-2222-4222-8222-222222222203', '33333333-3333-4333-8333-333333333303', 'employee', '201014445566', 14)
) as v(code, name_ar, name_en, department_id, shift_id, role, phone, ord);

-- ---------------------------------------------------------- attendance ----
-- 10 weeks of history: ~5.5% absence, mostly on time, some late arrivals,
-- a few missing check-outs. Deterministic per (employee, day) via hashtext.
insert into public.attendance (company_id, employee_id, work_date, in_at, out_at, method)
select
  e.company_id,
  e.id,
  d::date,
  ts,
  case
    when (hashtext(e.code || d::text || 'out') & 63) < 3 then null   -- forgot to check out
    else ts + make_interval(mins => 470 + (hashtext(e.code || d::text || 'len') & 63))
  end,
  (array['code','code','code','pin','qr'])[1 + (hashtext(e.code || d::text || 'm') & 3)]::punch_method
from public.employees e
join public.shifts s on s.id = e.shift_id
cross join generate_series(current_date - 69, current_date - 1, interval '1 day') as d
cross join lateral (
  select
    (d::date + s.start_time) at time zone 'UTC'
      + make_interval(mins => case
          when (hashtext(e.code || d::text) & 127) < 88 then ((hashtext(e.code || d::text || 'i') & 11) - 7)
          else 12 + (hashtext(e.code || d::text || 'i') & 31)
        end) as ts
) as t
where extract(dow from d) = any (s.workdays)
  and (hashtext(e.code || d::text || 'abs') & 127) >= 7          -- ~5.5% absent
  and not exists (
    select 1 from public.attendance a where a.employee_id = e.id and a.work_date = d::date
  );

commit;

-- Sanity check:
--   select count(*) from public.attendance;                       -- ≈ 700 rows
--   select * from public.v_month_summary order by hours_worked desc limit 5;
--   select public.punch('1001', '1234');                          -- clock in/out today
