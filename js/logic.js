// Attendance maths: shift windows, lateness, worked time, month summaries.

import { getDB, getShift, save } from './store.js';
import {
  dateStr, parseDateStr, hhmmToMin, startOfDay, addDays, weekdayIdx, MS_MIN,
} from './util.js';

/** Shift window for a given calendar date, handling overnight shifts. */
export function shiftWindow(shift, ds) {
  const day = parseDateStr(ds);
  const startMin = hhmmToMin(shift.start);
  const endMin = hhmmToMin(shift.end);
  const startAt = new Date(day.getTime() + startMin * MS_MIN);
  let endAt = new Date(day.getTime() + endMin * MS_MIN);
  if (endMin <= startMin) endAt = new Date(endAt.getTime() + 86400000); // overnight
  return { startAt, endAt, startMin, endMin };
}

export function isWorkday(shift, ds) {
  return shift.days.includes(weekdayIdx(parseDateStr(ds)));
}

/** Everything the UI needs to describe one attendance record. */
export function computeRecord(rec, shift, now = new Date()) {
  if (!rec) return null;
  const { startAt, endAt } = shiftWindow(shift, rec.date);
  const inAt = rec.in_at ? new Date(rec.in_at) : null;
  const outAt = rec.out_at ? new Date(rec.out_at) : null;

  const graceEnd = new Date(startAt.getTime() + (shift.grace_minutes || 0) * MS_MIN);
  const lateMin = inAt ? Math.max(0, Math.round((inAt - graceEnd) / MS_MIN)) : 0;

  const effectiveEnd = outAt || (now < endAt ? now : endAt);
  const workedMin = inAt ? Math.max(0, Math.round((effectiveEnd - inAt) / MS_MIN)) : 0;
  const earlyMin = outAt ? Math.max(0, Math.round((endAt - outAt) / MS_MIN)) : 0;
  const overtimeMin = outAt ? Math.max(0, Math.round((outAt - endAt) / MS_MIN)) : 0;

  let status = 'in';
  if (outAt) status = lateMin > 0 ? 'late-done' : 'done';
  else if (lateMin > 0) status = 'late-in';

  return {
    ...rec, inAt, outAt, lateMin, workedMin, earlyMin, overtimeMin,
    status, open: !!inAt && !outAt,
  };
}

/** Status of one employee on one date: done | late | in | absent | off */
export function dayStatus(emp, ds, now = new Date()) {
  const shift = getShift(emp.shift_id);
  const rec = getDB().records.find((r) => r.employee_id === emp.id && r.date === ds);
  if (!shift) return { status: 'off' };
  if (!isWorkday(shift, ds)) {
    return rec ? { status: 'extra', rec } : { status: 'off' };
  }
  if (!rec) {
    const { startAt } = shiftWindow(shift, ds);
    const due = new Date(startAt.getTime() + (shift.grace_minutes || 0) * MS_MIN);
    const isPast = now > due;
    return { status: isPast ? 'absent' : 'pending' };
  }
  const c = computeRecord(rec, shift, now);
  if (c.open) return { status: c.lateMin > 0 ? 'late-in' : 'in', rec: c };
  return { status: c.lateMin > 0 ? 'late' : 'done', rec: c };
}

export function scheduledToday(emp, now = new Date()) {
  const shift = getShift(emp.shift_id);
  if (!shift) return false;
  return isWorkday(shift, dateStr(now));
}

/** Who is clocked in right now, with live elapsed minutes. */
export function whoIsIn(now = new Date()) {
  const db = getDB();
  const ds = dateStr(now);
  const out = [];
  for (const rec of db.records) {
    if (rec.date !== ds || rec.out_at || !rec.in_at) continue;
    const emp = db.employees.find((e) => e.id === rec.employee_id);
    if (!emp) continue;
    const shift = getShift(emp.shift_id);
    const c = computeRecord(rec, shift, now);
    out.push({ emp, shift, rec: c });
  }
  return out.sort((a, b) => a.rec.inAt - b.rec.inAt);
}

export function todayStats(now = new Date()) {
  const db = getDB();
  const ds = dateStr(now);
  const active = db.employees.filter((e) => e.active);
  const inNow = whoIsIn(now);

  const todayRecs = db.records.filter((r) => r.date === ds);
  const late = todayRecs
    .map((r) => {
      const emp = db.employees.find((e) => e.id === r.employee_id);
      const shift = emp && getShift(emp.shift_id);
      return emp && shift ? { emp, shift, rec: computeRecord(r, shift, now) } : null;
    })
    .filter((x) => x && x.rec.lateMin > 0)
    .sort((a, b) => b.rec.lateMin - a.rec.lateMin);

  const absent = active
    .filter((e) => scheduledToday(e, now))
    .filter((e) => {
      const shift = getShift(e.shift_id);
      const { startAt } = shiftWindow(shift, ds);
      const due = new Date(startAt.getTime() + (shift.grace_minutes || 0) * MS_MIN);
      const has = todayRecs.some((r) => r.employee_id === e.id);
      return !has && now > due;
    });

  const scheduled = active.filter((e) => scheduledToday(e, now)
    || todayRecs.some((r) => r.employee_id === e.id)).length;
  const workedMin = todayRecs.reduce((sum, r) => {
    const emp = db.employees.find((e) => e.id === r.employee_id);
    const shift = emp && getShift(emp.shift_id);
    return shift ? sum + computeRecord(r, shift, now).workedMin : sum;
  }, 0);
  const presentToday = todayRecs.length;
  const lateMin = late.reduce((s, x) => s + x.rec.lateMin, 0);

  return {
    ds, inNow, late, absent, scheduled,
    presentToday, workedMin, lateMin,
    avgHours: presentToday ? workedMin / presentToday / 60 : 0,
  };
}

/** Month totals for one employee. */
export function monthSummary(emp, ym, now = new Date()) {
  const db = getDB();
  const shift = getShift(emp.shift_id);
  const recs = db.records.filter((r) => r.employee_id === emp.id && r.date.startsWith(ym));
  const dsToday = dateStr(now);
  let days = 0, workedMin = 0, lateCount = 0, lateMin = 0, absences = 0, missingOut = 0;

  for (const r of recs) {
    const c = computeRecord(r, shift, now);
    days += 1;
    workedMin += c.workedMin;
    if (c.lateMin > 0) { lateCount += 1; lateMin += c.lateMin; }
    if (!r.out_at && r.date < dsToday) missingOut += 1;
  }

  // Absences: scheduled workdays in the month with no record (past days only).
  if (shift) {
    const [y, m] = ym.split('-').map(Number);
    const last = new Date(y, m, 0);
    let d = new Date(y, m - 1, 1);
    while (d <= last) {
      const ds = dateStr(d);
      if (ds > dsToday) break;
      if (isWorkday(shift, ds) && ds < dsToday) {
        const has = recs.some((r) => r.date === ds);
        if (!has) absences += 1;
      }
      d = addDays(d, 1);
    }
  }

  return {
    days, workedMin, lateCount, lateMin, absences, missingOut,
    avgMin: days ? Math.round(workedMin / days) : 0,
    punctuality: days ? Math.round(((days - lateCount) / days) * 100) : 100,
  };
}

/** All employees' month rows, optionally filtered by department. */
export function monthRows(ym, deptId = 'all', now = new Date()) {
  const db = getDB();
  return db.employees
    .filter((e) => e.active)
    .filter((e) => deptId === 'all' || e.department_id === deptId)
    .map((emp) => ({ emp, shift: getShift(emp.shift_id), ...monthSummary(emp, ym, now) }))
    .sort((a, b) => b.workedMin - a.workedMin);
}

/** The punch action: returns {ok, kind:'in'|'out', record, lateMin, workedMin, message} */
export function punch(emp, { method = 'code', now = new Date() } = {}) {
  const db = getDB();
  const ds = dateStr(now);
  const shift = getShift(emp.shift_id);
  const existing = db.records.find((r) => r.employee_id === emp.id && r.date === ds);

  if (existing && existing.in_at && existing.out_at) {
    return { ok: false, kind: 'already', record: existing, message: 'alreadyOut' };
  }

  if (!existing || !existing.in_at) {
    const rec = {
      id: existing?.id || `rec_${ds}_${emp.code}`,
      employee_id: emp.id,
      date: ds,
      in_at: now.toISOString(),
      out_at: null,
      method,
      note: existing?.note || '',
    };
    const i = db.records.findIndex((r) => r.employee_id === emp.id && r.date === ds);
    if (i >= 0) db.records[i] = rec; else db.records.push(rec);
    saveLocal();
    const c = computeRecord(rec, shift, now);
    return { ok: true, kind: 'in', record: c, lateMin: c.lateMin, message: 'checkin' };
  }

  existing.out_at = now.toISOString();
  existing.method = method || existing.method;
  saveLocal();
  const c = computeRecord(existing, shift, now);
  return { ok: true, kind: 'out', record: c, lateMin: c.lateMin, workedMin: c.workedMin, message: 'checkout' };
}

function saveLocal() { save(); }

export function lastPunches(limit = 8, now = new Date()) {
  const db = getDB();
  const ds = dateStr(now);
  const rows = [];
  for (const r of db.records) {
    if (r.date !== ds) continue;
    const emp = db.employees.find((e) => e.id === r.employee_id);
    if (!emp) continue;
    rows.push({ emp, at: r.in_at, kind: 'in', method: r.method, id: r.id + ':in' });
    if (r.out_at) rows.push({ emp, at: r.out_at, kind: 'out', method: r.method, id: r.id + ':out' });
  }
  return rows
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, limit);
}

export { startOfDay };
