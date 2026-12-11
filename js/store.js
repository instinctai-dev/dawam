// Local-first data store. Everything lives in localStorage under one key and is
// re-seeded for "today" on first run of a new day so the demo never looks stale.
// In production this module is the only file that changes: swap the reads/writes
// for Supabase queries (see supabase/schema.sql).

import { dateStr, rng, uid, pad2, hhmmToMin, addDays, startOfDay, weekdayIdx } from './util.js';

export const KEY = 'dawam.v1';
const SCHEMA_VERSION = 1;

let db = null;

export function getDB() {
  if (!db) load();
  return db;
}

export function save() {
  localStorage.setItem(KEY, JSON.stringify(db));
}

export function load() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { raw = null; }
  const today = dateStr();
  if (!raw || raw.version !== SCHEMA_VERSION || raw.meta?.seedDay !== today) {
    const lang = raw?.settings?.lang || 'ar';
    const rotate = raw?.settings?.kiosk_rotate_seconds || 30;
    db = seed({ lang, rotate });
    save();
  } else {
    db = raw;
  }
  return db;
}

export function resetDemo() {
  const lang = db?.settings?.lang || 'ar';
  const rotate = db?.settings?.kiosk_rotate_seconds || 30;
  db = seed({ lang, rotate });
  save();
  return db;
}

export function update(fn) {
  const d = getDB();
  fn(d);
  save();
  return d;
}

// ---------------------------------------------------------------- seed ----

const DEPARTMENTS = [
  { id: 'dep_ops', name_ar: 'التشغيل', name_en: 'Operations', color: '#1B44C8' },
  { id: 'dep_sales', name_ar: 'المبيعات', name_en: 'Sales', color: '#0E9F6E' },
  { id: 'dep_support', name_ar: 'الدعم الفني', name_en: 'Support', color: '#C98500' },
  { id: 'dep_admin', name_ar: 'الإدارة', name_en: 'Management', color: '#FF6B2C' },
];

const SHIFTS = [
  { id: 'sh_morning', name_ar: 'صباحي', name_en: 'Morning', start: '09:00', end: '17:00', grace_minutes: 10, days: [0, 1, 2, 3, 4] },
  { id: 'sh_early', name_ar: 'مبكر', name_en: 'Early', start: '07:00', end: '15:00', grace_minutes: 5, days: [0, 1, 2, 3, 4] },
  { id: 'sh_evening', name_ar: 'مسائي', name_en: 'Evening', start: '14:00', end: '22:00', grace_minutes: 15, days: [0, 1, 2, 3, 4, 6] },
];

const PEOPLE = [
  ['1001', 'أحمد سعيد', 'Ahmed Saeed', 'dep_ops', 'sh_morning', 'employee', '201001112233'],
  ['1002', 'منى خالد', 'Mona Khaled', 'dep_sales', 'sh_morning', 'employee', '201002223344'],
  ['1003', 'كريم فؤاد', 'Karim Fouad', 'dep_support', 'sh_evening', 'employee', '201003334455'],
  ['1004', 'سارة منصور', 'Sara Mansour', 'dep_admin', 'sh_morning', 'manager', '201004445566'],
  ['1005', 'يوسف علي', 'Youssef Ali', 'dep_ops', 'sh_early', 'employee', '201005556677'],
  ['1006', 'نور حسن', 'Nour Hassan', 'dep_sales', 'sh_morning', 'employee', '201006667788'],
  ['1007', 'عمر إبراهيم', 'Omar Ibrahim', 'dep_support', 'sh_evening', 'employee', '201007778899'],
  ['1008', 'هبة مصطفى', 'Heba Mostafa', 'dep_ops', 'sh_early', 'employee', '201008889900'],
  ['1009', 'طارق عبد الله', 'Tarek Abdallah', 'dep_sales', 'sh_morning', 'employee', '201009990011'],
  ['1010', 'دينا رشاد', 'Dina Rashad', 'dep_support', 'sh_morning', 'employee', '201010001122'],
  ['1011', 'مصطفى كامل', 'Mostafa Kamel', 'dep_ops', 'sh_evening', 'employee', '201011112233'],
  ['1012', 'ليلى سمير', 'Layla Samir', 'dep_admin', 'sh_morning', 'employee', '201012223344'],
  ['1013', 'زياد فاروق', 'Ziad Farouk', 'dep_sales', 'sh_early', 'employee', '201013334455'],
  ['1014', 'ريم عادل', 'Reem Adel', 'dep_support', 'sh_evening', 'employee', '201014445566'],
];

function seed({ lang = 'ar', rotate = 30 } = {}) {
  const now = new Date();
  const departments = DEPARTMENTS.map((d) => ({ ...d }));
  const shifts = SHIFTS.map((s) => ({ ...s, days: [...s.days] }));
  const employees = PEOPLE.map(([code, ar, en, dep, shift, role, phone], i) => ({
    id: `emp_${code}`,
    code,
    pin: '1234',
    name_ar: ar,
    name_en: en,
    department_id: dep,
    shift_id: shift,
    role,
    active: true,
    phone,
    email: `${code}@alnour.example`,
    hired_at: dateStr(addDays(now, -(120 + i * 37))),
  }));

  const records = [];
  const shiftById = Object.fromEntries(shifts.map((s) => [s.id, s]));
  const HISTORY_DAYS = 69;

  for (let back = HISTORY_DAYS; back >= 0; back--) {
    const day = startOfDay(addDays(now, -back));
    const ds = dateStr(day);
    const wd = weekdayIdx(day);
    const isToday = back === 0;

    employees.forEach((emp, ei) => {
      const shift = shiftById[emp.shift_id];
      const rnd = rng(((HISTORY_DAYS - back) + 1) * 7919 + ei * 104729);
      const scheduled = shift.days.includes(wd);
      // Today always has some life: on a weekend a few people still come in
      // (overtime), so the dashboard never opens on an empty Friday.
      if (!scheduled && !(isToday && rnd() < 0.6)) return;
      const startMin = hhmmToMin(shift.start);
      const endMin = hhmmToMin(shift.end);
      const startAt = new Date(day.getTime() + startMin * 60000);
      const endAt = new Date(day.getTime() + endMin * 60000);

      // In-time offset in minutes relative to shift start.
      const roll = rnd();
      let inOff;
      if (roll < 0.70) inOff = Math.round(-7 + rnd() * 11);        // -7 .. +4 (on time)
      else if (roll < 0.93) inOff = Math.round(6 + rnd() * 13);    // +6 .. +19 (late)
      else inOff = Math.round(20 + rnd() * 28);                    // +20 .. +48 (very late)

      const absent = rnd() < (isToday ? 0.09 : 0.055);
      if (absent) return;

      const inAt = new Date(startAt.getTime() + inOff * 60000);
      if (isToday && inAt > now) return; // hasn't arrived yet

      const missingOut = rnd() < 0.045;
      let outAt = null;
      if (!missingOut) {
        const outOff = Math.round(-14 + rnd() * 46); // -14 .. +32
        outAt = new Date(endAt.getTime() + outOff * 60000);
        if (outAt > now) outAt = isToday ? null : new Date(Math.min(outAt.getTime(), endAt.getTime() + 5 * 60000));
      }
      if (isToday && outAt && outAt > now) outAt = null;

      const mr = rnd();
      const method = mr < 0.72 ? 'code' : mr < 0.9 ? 'pin' : 'qr';

      records.push({
        id: `rec_${ds}_${emp.code}`,
        employee_id: emp.id,
        date: ds,
        in_at: inAt.toISOString(),
        out_at: outAt ? outAt.toISOString() : null,
        method,
        note: '',
      });
    });
  }

  // A couple of people are always mid-shift right now so the dashboard has life.
  ensureLivePresence(records, employees, shifts, now);

  return {
    version: SCHEMA_VERSION,
    meta: { seedDay: dateStr(now), seededAt: now.toISOString(), demo: true },
    settings: {
      company_ar: 'شركة النور للتجارة',
      company_en: 'Al Nour Trading Co.',
      lang,
      grace_minutes: 10,
      workday_hours: 8,
      kiosk_rotate_seconds: rotate,
      workdays: [0, 1, 2, 3, 4],
    },
    departments,
    shifts,
    employees,
    records,
  };
}

/** Make sure at least a few people are clocked in right now (demo liveliness). */
function ensureLivePresence(records, employees, shifts, now) {
  const ds = dateStr(now);
  const shiftById = Object.fromEntries(shifts.map((s) => [s.id, s]));
  const todayRecs = records.filter((r) => r.date === ds);
  const openCount = todayRecs.filter((r) => !r.out_at).length;
  if (openCount >= 4) return;

  const shiftStartAt = (emp) => new Date(startOfDay(now).getTime() + hhmmToMin(shiftById[emp.shift_id].start) * 60000);

  const candidates = employees
    .filter((emp) => shiftStartAt(emp) < now && !todayRecs.some((r) => r.employee_id === emp.id))
    // Whoever's shift started most recently is the plausible person still inside.
    .sort((a, b) => shiftStartAt(b) - shiftStartAt(a));

  candidates.slice(0, 4).forEach((emp) => {
    // Punch in a few minutes around their own shift start (-6..+8 min), the way a
    // real morning looks, so lateness stays realistic at any hour of the day.
    const inOff = -6 + Math.round(Math.random() * 14);
    const inAt = new Date(shiftStartAt(emp).getTime() + inOff * 60000);
    if (inAt > now) return;
    records.push({
      id: `rec_${ds}_${emp.code}`,
      employee_id: emp.id,
      date: ds,
      in_at: inAt.toISOString(),
      out_at: null,
      method: 'code',
      note: '',
    });
  });
}

// ------------------------------------------------------------- queries ----

export function getEmployee(id) {
  return getDB().employees.find((e) => e.id === id);
}
export function getDepartment(id) {
  return getDB().departments.find((d) => d.id === id);
}
export function getShift(id) {
  return getDB().shifts.find((s) => s.id === id);
}
export function employeeByCode(code) {
  return getDB().employees.find((e) => String(e.code) === String(code).trim());
}
export function recordsFor(employeeId, ym) {
  return getDB().records
    .filter((r) => r.employee_id === employeeId && (!ym || r.date.startsWith(ym)))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}
export function recordFor(employeeId, ds) {
  return getDB().records.find((r) => r.employee_id === employeeId && r.date === ds) || null;
}

export function upsertRecord(rec) {
  const d = getDB();
  const i = d.records.findIndex((r) => r.employee_id === rec.employee_id && r.date === rec.date);
  if (i >= 0) d.records[i] = { ...d.records[i], ...rec };
  else d.records.push({ id: uid('rec'), ...rec });
  save();
  return getDB().records.find((r) => r.employee_id === rec.employee_id && r.date === rec.date);
}

export function nextCode() {
  const nums = getDB().employees.map((e) => Number(e.code)).filter((n) => !Number.isNaN(n));
  return String((nums.length ? Math.max(...nums) : 1000) + 1);
}

export function makeId(prefix) {
  return uid(prefix);
}

export function pad(n) { return pad2(n); }
