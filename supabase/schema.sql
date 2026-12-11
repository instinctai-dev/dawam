-- ============================================================================
--  دوام · Dawam — attendance & time clock
--  Supabase / PostgreSQL schema (v1)
--
--  The demo app runs fully local (localStorage). This file is the server shape
--  it is designed to move onto: same entities, same rules, plus RLS so a
--  manager sees the company and an employee sees only themselves.
--
--  Run order:  schema.sql  →  seed.sql
--  Requires the pgcrypto extension (enabled below) for PIN hashing.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- enums ----
do $$ begin
  create type employee_role as enum ('employee', 'manager');
exception when duplicate_object then null; end $$;

do $$ begin
  create type punch_method as enum ('code', 'pin', 'qr', 'manual');
exception when duplicate_object then null; end $$;

-- ------------------------------------------------------------ companies ----
create table if not exists public.companies (
  id                    uuid primary key default gen_random_uuid(),
  name_ar               text not null,
  name_en               text,
  grace_minutes         integer not null default 10 check (grace_minutes between 0 and 120),
  workday_hours         numeric(4,1) not null default 8,
  kiosk_rotate_seconds  integer not null default 30 check (kiosk_rotate_seconds between 10 and 300),
  workdays              smallint[] not null default '{0,1,2,3,4}',  -- 0 = Sunday
  created_at            timestamptz not null default now()
);

create table if not exists public.departments (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  name_ar     text not null,
  name_en     text,
  color       text not null default '#1B44C8',
  created_at  timestamptz not null default now()
);

create table if not exists public.shifts (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies(id) on delete cascade,
  name_ar        text not null,
  name_en        text,
  start_time     time not null,
  end_time       time not null,               -- end < start means an overnight shift
  grace_minutes  integer not null default 10 check (grace_minutes between 0 and 120),
  workdays       smallint[] not null default '{0,1,2,3,4}',
  created_at     timestamptz not null default now()
);

-- -------------------------------------------------------------- people ----
create table if not exists public.employees (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies(id) on delete cascade,
  code           text not null,                          -- the number typed at the clock
  pin_hash       text,                                   -- crypt(pin, gen_salt('bf'))
  name_ar        text not null,
  name_en        text,
  department_id  uuid references public.departments(id) on delete set null,
  shift_id       uuid references public.shifts(id) on delete set null,
  role           employee_role not null default 'employee',
  active         boolean not null default true,
  phone          text,
  email          text,
  hired_at       date,
  user_id        uuid references auth.users(id) on delete set null,  -- login, if they use the app
  created_at     timestamptz not null default now(),
  unique (company_id, code)
);

create index if not exists employees_company_idx on public.employees (company_id);
create index if not exists employees_user_idx on public.employees (user_id);

-- ---------------------------------------------------------- attendance ----
create table if not exists public.attendance (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete cascade,
  employee_id  uuid not null references public.employees(id) on delete cascade,
  work_date    date not null,
  in_at        timestamptz,
  out_at       timestamptz,
  method       punch_method not null default 'code',
  note         text not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (employee_id, work_date),
  check (out_at is null or in_at is null or out_at >= in_at)
);

create index if not exists attendance_company_date_idx on public.attendance (company_id, work_date desc);
create index if not exists attendance_employee_idx on public.attendance (employee_id, work_date desc);

-- --------------------------------------------------------- kiosk tokens ----
-- The kiosk mints a short-lived token per rotation; the clock page checks it
-- server-side so a code cannot be forged by reading the client bundle.
create table if not exists public.kiosk_tokens (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  token       text not null unique,
  issued_at   timestamptz not null default now(),
  expires_at  timestamptz not null,
  consumed_at timestamptz
);

create index if not exists kiosk_tokens_live_idx on public.kiosk_tokens (company_id, expires_at desc);

-- ------------------------------------------------------------- audit ------
create table if not exists public.audit_log (
  id          bigserial primary key,
  company_id  uuid references public.companies(id) on delete cascade,
  actor       text not null,
  action      text not null,
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

-- -------------------------------------------------------------- views -----
-- One row per attendance record with the shift rules applied: lateness,
-- worked minutes, early leave and overtime.
create or replace view public.v_attendance_days
with (security_invoker = true) as
select
  a.id,
  a.company_id,
  a.employee_id,
  a.work_date,
  a.in_at,
  a.out_at,
  a.method,
  e.code,
  e.name_ar,
  e.name_en,
  e.department_id,
  s.start_time,
  s.end_time,
  s.grace_minutes,
  ((a.work_date + s.start_time) at time zone 'UTC')                              as expected_start,
  ((a.work_date + s.end_time
      + case when s.end_time <= s.start_time then interval '1 day' else interval '0' end)
      at time zone 'UTC')                                                        as expected_end,
  greatest(0, ceil(extract(epoch from (
      a.in_at - ((a.work_date + s.start_time) at time zone 'UTC')
      - make_interval(mins => s.grace_minutes)
  )) / 60))::int                                                                 as late_minutes,
  case when a.out_at is not null then
    floor(extract(epoch from (a.out_at - a.in_at)) / 60)::int
  end                                                                            as worked_minutes
from public.attendance a
join public.employees e on e.id = a.employee_id
left join public.shifts s on s.id = e.shift_id;

-- Month totals per employee (days in, hours, late count/minutes, missing out).
create or replace view public.v_month_summary
with (security_invoker = true) as
select
  v.company_id,
  v.employee_id,
  to_char(v.work_date, 'YYYY-MM')  as ym,
  count(*)                         as days_in,
  coalesce(sum(v.worked_minutes), 0) / 60.0 as hours_worked,
  count(*) filter (where v.late_minutes > 0) as late_count,
  coalesce(sum(v.late_minutes), 0) as late_minutes,
  count(*) filter (where v.out_at is null)   as missing_out
from public.v_attendance_days v
group by 1, 2, 3;

-- ------------------------------------------------------------ helpers -----
create or replace function public.current_employee()
returns public.employees
language sql stable security definer set search_path = public as $$
  select * from public.employees where user_id = auth.uid() limit 1;
$$;

create or replace function public.is_manager()
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'manager' from public.employees where user_id = auth.uid() limit 1), false);
$$;

create or replace function public.my_company_id()
returns uuid
language sql stable security definer set search_path = public as $$
  select company_id from public.employees where user_id = auth.uid() limit 1;
$$;

create or replace function public.set_pin(p_employee uuid, p_pin text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_manager() then
    raise exception 'only a manager can set a PIN';
  end if;
  update public.employees
     set pin_hash = crypt(p_pin, gen_salt('bf'))
   where id = p_employee
     and company_id = public.my_company_id();
end $$;

-- ------------------------------------------------------------- punch() ----
-- The clock action. Verifies the PIN (and the kiosk token when one is given),
-- then writes a check-in or a check-out for today.
create or replace function public.punch(
  p_code        text,
  p_pin         text,
  p_kiosk_token text default null
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_emp      public.employees;
  v_token    public.kiosk_tokens;
  v_today    date := (now() at time zone 'UTC')::date;
  v_rec      public.attendance;
  v_method   public.punch_method := 'code';
begin
  select * into v_emp
    from public.employees
   where code = p_code and active
   limit 1;

  if v_emp.id is null then
    return jsonb_build_object('ok', false, 'error', 'employee_not_found');
  end if;

  if v_emp.pin_hash is null or crypt(p_pin, v_emp.pin_hash) <> v_emp.pin_hash then
    return jsonb_build_object('ok', false, 'error', 'bad_pin');
  end if;

  if p_kiosk_token is not null and length(p_kiosk_token) > 0 then
    select * into v_token
      from public.kiosk_tokens
     where token = p_kiosk_token and company_id = v_emp.company_id
     limit 1;
    if v_token.id is null then
      return jsonb_build_object('ok', false, 'error', 'bad_kiosk_token');
    end if;
    if v_token.expires_at < now() then
      return jsonb_build_object('ok', false, 'error', 'expired_kiosk_token');
    end if;
    v_method := 'qr';
  end if;

  select * into v_rec
    from public.attendance
   where employee_id = v_emp.id and work_date = v_today;

  if v_rec.id is not null and v_rec.in_at is not null and v_rec.out_at is not null then
    return jsonb_build_object('ok', false, 'error', 'already_out', 'record', to_jsonb(v_rec));
  end if;

  if v_rec.id is null or v_rec.in_at is null then
    insert into public.attendance (company_id, employee_id, work_date, in_at, method)
    values (v_emp.company_id, v_emp.id, v_today, now(), v_method)
    on conflict (employee_id, work_date)
    do update set in_at = coalesce(public.attendance.in_at, excluded.in_at),
                  method = excluded.method,
                  updated_at = now()
    returning * into v_rec;
    insert into public.audit_log (company_id, actor, action, payload)
    values (v_emp.company_id, v_emp.code, 'punch_in', jsonb_build_object('method', v_method));
    return jsonb_build_object('ok', true, 'kind', 'in', 'record', to_jsonb(v_rec));
  end if;

  update public.attendance
     set out_at = now(), updated_at = now()
   where id = v_rec.id
   returning * into v_rec;

  insert into public.audit_log (company_id, actor, action, payload)
  values (v_emp.company_id, v_emp.code, 'punch_out', jsonb_build_object('method', v_method));

  return jsonb_build_object('ok', true, 'kind', 'out', 'record', to_jsonb(v_rec));
end $$;

-- Mint a kiosk token (called by the kiosk screen).
create or replace function public.mint_kiosk_token(p_company uuid)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_token  text;
  v_rotate integer;
begin
  select kiosk_rotate_seconds into v_rotate from public.companies where id = p_company;
  v_token := upper(substr(encode(gen_random_bytes(8), 'base64'), 1, 10));
  insert into public.kiosk_tokens (company_id, token, expires_at)
  values (p_company, v_token, now() + make_interval(secs => coalesce(v_rotate, 30) + 20));
  return jsonb_build_object('token', v_token, 'expires_in', coalesce(v_rotate, 30) + 20);
end $$;

-- ---------------------------------------------------------------- RLS -----
alter table public.companies     enable row level security;
alter table public.departments   enable row level security;
alter table public.shifts        enable row level security;
alter table public.employees     enable row level security;
alter table public.attendance    enable row level security;
alter table public.kiosk_tokens  enable row level security;
alter table public.audit_log     enable row level security;

-- companies: a member reads their own company; a manager may update it.
drop policy if exists company_read on public.companies;
create policy company_read on public.companies for select
  using (id = public.my_company_id());

drop policy if exists company_update on public.companies;
create policy company_update on public.companies for update
  using (id = public.my_company_id() and public.is_manager())
  with check (id = public.my_company_id() and public.is_manager());

-- departments / shifts: readable by the company, written by managers.
drop policy if exists dept_read on public.departments;
create policy dept_read on public.departments for select using (company_id = public.my_company_id());
drop policy if exists dept_write on public.departments;
create policy dept_write on public.departments for all
  using (company_id = public.my_company_id() and public.is_manager())
  with check (company_id = public.my_company_id() and public.is_manager());

drop policy if exists shift_read on public.shifts;
create policy shift_read on public.shifts for select using (company_id = public.my_company_id());
drop policy if exists shift_write on public.shifts;
create policy shift_write on public.shifts for all
  using (company_id = public.my_company_id() and public.is_manager())
  with check (company_id = public.my_company_id() and public.is_manager());

-- employees: managers see everyone; an employee sees their own row.
drop policy if exists employee_read on public.employees;
create policy employee_read on public.employees for select
  using (company_id = public.my_company_id()
         and (public.is_manager() or user_id = auth.uid()));

drop policy if exists employee_write on public.employees;
create policy employee_write on public.employees for all
  using (company_id = public.my_company_id() and public.is_manager())
  with check (company_id = public.my_company_id() and public.is_manager());

-- attendance: managers read the company; an employee reads their own days.
-- Writes go through punch()/manual corrections by a manager.
drop policy if exists attendance_read on public.attendance;
create policy attendance_read on public.attendance for select
  using (company_id = public.my_company_id()
         and (public.is_manager() or employee_id = (public.current_employee()).id));

drop policy if exists attendance_write on public.attendance;
create policy attendance_write on public.attendance for all
  using (company_id = public.my_company_id() and public.is_manager())
  with check (company_id = public.my_company_id() and public.is_manager());

-- kiosk tokens: managers only (the kiosk itself runs with the service key).
drop policy if exists kiosk_manager on public.kiosk_tokens;
create policy kiosk_manager on public.kiosk_tokens for all
  using (company_id = public.my_company_id() and public.is_manager())
  with check (company_id = public.my_company_id() and public.is_manager());

-- audit: managers read.
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select
  using (company_id = public.my_company_id() and public.is_manager());

-- ----------------------------------------------------------- realtime -----
-- Live "who is in right now" on the dashboard.
do $$ begin
  alter publication supabase_realtime add table public.attendance;
exception when others then null; end $$;
