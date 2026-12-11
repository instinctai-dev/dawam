// Employee profile: month calendar, totals and history.

import { t, getLang } from '../i18n.js';
import {
  esc, timeOf, fmtDuration, fmtHours, ymOf, ymAdd, ymLabel, dateStr, parseDateStr, weekdayIdx, pad2,
} from '../util.js';
import { icon } from '../icons.js';
import { nameOf, deptOf, shiftOf, avatar, chip } from '../components.js';
import { getEmployee, getShift, recordsFor } from '../store.js';
import { computeRecord, monthSummary, dayStatus } from '../logic.js';

export function mount(root, route, ctx) {
  const lang = getLang();
  const emp = getEmployee(route.id);
  if (!emp) {
    root.innerHTML = `<div class="card"><div class="empty">${icon('user', 32)}<div>${esc(t('emp.notFound'))}</div>
      <div style="margin-top:12px"><a class="btn btn--ghost" href="#/people">${esc(t('nav.people'))}</a></div></div></div>`;
    return () => {};
  }

  let month = route.query.get('m') || ymOf(new Date());
  const shift = getShift(emp.shift_id);
  const db = ctx.store.getDB();

  root.innerHTML = `
    <div class="page-head">
      <div class="row" style="gap:14px;align-items:center">
        <a class="icon-btn" href="#/people" aria-label="${esc(t('common.back'))}">${icon('back', 16)}</a>
        ${avatar(emp, 52)}
        <div>
          <h1 class="page-title">${esc(nameOf(emp))}</h1>
          <div class="row small muted" style="gap:8px;margin-top:4px">
            ${chip(deptOf(emp), 'ghost')}
            <span class="chip chip--brand"><span class="dot"></span>${esc(shiftOf(emp))} · <span class="mono" dir="ltr">${shift.start}–${shift.end}</span></span>
            ${emp.role === 'manager' ? chip(t('emp.role.manager'), 'accent') : ''}
            <span class="mono">#${esc(emp.code)}</span>
          </div>
        </div>
      </div>
      <div class="head-actions">
        <button class="icon-btn" id="e-prev" aria-label="previous">${icon('back', 16)}</button>
        <div class="mono" id="e-month" style="font-weight:600;min-width:130px;text-align:center"></div>
        <button class="icon-btn" id="e-next" aria-label="next">${icon('arrowRight', 16)}</button>
      </div>
    </div>

    <div class="kpi-grid" id="e-kpis"></div>

    <div class="grid-2">
      <section class="card">
        <div class="card-head">
          <div class="card-title" id="e-cal-title"></div>
          <div class="legend">
            <span><i style="background:#0E9F6E"></i>${esc(t('common.present'))}</span>
            <span><i style="background:#C98500"></i>${esc(t('common.late'))}</span>
            <span><i style="background:#D22B2B"></i>${esc(t('common.absent'))}</span>
            <span><i style="background:#1B44C8"></i>${esc(t('punch.stillIn'))}</span>
          </div>
        </div>
        <div class="card-body"><div class="cal" id="e-cal"></div></div>
      </section>

      <section class="card">
        <div class="card-head"><div class="card-title">${esc(t('emp.profile'))}</div></div>
        <div class="card-body stack" style="gap:12px">
          <div class="between"><span class="muted small">${esc(t('common.code'))}</span><span class="mono">${esc(emp.code)}</span></div>
          <div class="between"><span class="muted small">${esc(t('common.dept'))}</span><span>${esc(deptOf(emp))}</span></div>
          <div class="between"><span class="muted small">${esc(t('common.shift'))}</span><span class="mono" dir="ltr">${shift.start}–${shift.end}</span></div>
          <div class="between"><span class="muted small">${esc(t('emp.grace', { n: shift.grace_minutes }))}</span><span class="mono">${esc(shift.days.map((d) => t('dayShort.' + d)).join(' · '))}</span></div>
          <div class="divider"></div>
          <div class="between"><span class="muted small">${esc(t('emp.phone'))}</span><span class="mono">${esc(emp.phone || '—')}</span></div>
          <div class="between"><span class="muted small">${esc(t('emp.email'))}</span><span class="small">${esc(emp.email || '—')}</span></div>
          <div class="between"><span class="muted small">${esc(t('emp.joined'))}</span><span class="mono">${esc(emp.hired_at || '—')}</span></div>
          <div class="divider"></div>
          <div class="between"><span class="muted small">${esc(t('common.status'))}</span>${emp.active ? chip(t('common.active'), 'ok') : chip(t('common.inactive'), 'bad')}</div>
        </div>
      </section>
    </div>

    <section class="card">
      <div class="card-head">
        <div class="card-title">${esc(t('emp.history'))}</div>
        <span class="small muted" id="e-hist-count"></span>
      </div>
      <div class="table-wrap" id="e-history"></div>
    </section>`;

  const $ = (s) => root.querySelector(s);

  function renderKpis() {
    const s = monthSummary(emp, month, new Date());
    $('#e-kpis').innerHTML = `
      <div class="kpi tone-ok"><div class="kpi-label">${esc(t('emp.totals.days'))}</div>
        <div class="kpi-value">${s.days}<small>${esc(t('common.day'))}</small></div>
        <div class="kpi-note">${esc(t('common.month'))} ${esc(ymLabel(month, lang))}</div></div>
      <div class="kpi"><div class="kpi-label">${esc(t('emp.totals.hours'))}</div>
        <div class="kpi-value">${fmtHours(s.workedMin)}<small>${esc(t('common.hour'))}</small></div>
        <div class="kpi-note">${esc(t('dash.col.avg'))} ${esc(fmtDuration(s.avgMin))}</div></div>
      <div class="kpi tone-warn"><div class="kpi-label">${esc(t('emp.totals.late'))}</div>
        <div class="kpi-value">${s.lateCount}</div>
        <div class="kpi-note">${esc(fmtDuration(s.lateMin))} ${esc(t('dash.col.lateMin'))}</div></div>
      <div class="kpi tone-bad"><div class="kpi-label">${esc(t('emp.totals.absent'))}</div>
        <div class="kpi-value">${s.absences}</div>
        <div class="kpi-note">${s.missingOut ? `${s.missingOut} ${esc(t('dash.col.missing'))}` : esc(t('dash.col.punctuality')) + ' ' + s.punctuality + '%'}</div></div>`;
  }

  function renderCalendar() {
    const [y, m] = month.split('-').map(Number);
    const first = new Date(y, m - 1, 1);
    const daysInMonth = new Date(y, m, 0).getDate();
    const offset = weekdayIdx(first);
    const now = new Date();
    const today = dateStr(now);

    $('#e-cal-title').textContent = ymLabel(month, lang);
    let html = [0, 1, 2, 3, 4, 5, 6].map((d) => `<div class="cal-head">${esc(t('dayShort.' + d))}</div>`).join('');
    for (let i = 0; i < offset; i++) html += `<div class="cal-cell is-empty"></div>`;
    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${month}-${pad2(d)}`;
      const st = dayStatus(emp, ds, now);
      const cls = {
        done: 'st-done', late: 'st-late', 'late-in': 'st-late', in: 'st-in',
        absent: 'st-absent', off: 'st-off', pending: 'st-off', extra: 'st-done',
      }[st.status] || '';
      html += `<div class="cal-cell ${cls} ${ds === today ? 'today' : ''}" title="${esc(ds)}">
        <span class="d">${d}</span><span class="mark"></span></div>`;
    }
    $('#e-cal').innerHTML = html;
  }

  function renderHistory() {
    const recs = recordsFor(emp.id, month);
    $('#e-hist-count').textContent = `${recs.length} ${t('common.days')}`;
    if (!recs.length) {
      $('#e-history').innerHTML = `<div class="empty">${icon('calendar', 30)}<div>${esc(t('emp.empty'))}</div></div>`;
      return;
    }
    $('#e-history').innerHTML = `<table class="table">
      <thead><tr>
        <th>${esc(t('emp.col.date'))}</th>
        <th>${esc(t('emp.col.in'))}</th>
        <th>${esc(t('emp.col.out'))}</th>
        <th>${esc(t('emp.col.hours'))}</th>
        <th>${esc(t('emp.col.late'))}</th>
        <th>${esc(t('emp.col.method'))}</th>
        <th>${esc(t('emp.col.status'))}</th>
      </tr></thead>
      <tbody>${recs.map((r) => {
        const c = computeRecord(r, shift, new Date());
        const dateLabel = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
          weekday: 'short', day: 'numeric', month: 'short',
        }).format(parseDateStr(r.date));
        return `<tr>
          <td class="num">${esc(dateLabel)}</td>
          <td class="num">${timeOf(r.in_at)}</td>
          <td class="num">${r.out_at ? timeOf(r.out_at) : `<span class="chip chip--brand">${esc(t('punch.stillIn'))}</span>`}</td>
          <td class="num strong">${fmtDuration(c.workedMin)}</td>
          <td>${c.lateMin > 0 ? `<span class="chip chip--warn">${c.lateMin} ${esc(t('common.minutes'))}</span>` : '<span class="muted">—</span>'}</td>
          <td>${chip(t('method.' + r.method), 'ghost')}</td>
          <td>${c.lateMin > 0 ? chip(t('common.late'), 'warn') : chip(t('common.present'), 'ok')}</td>
        </tr>`;
      }).join('')}</tbody></table>`;
  }

  function renderAll() {
    $('#e-month').textContent = ymLabel(month, lang);
    renderKpis();
    renderCalendar();
    renderHistory();
  }

  $('#e-prev').addEventListener('click', () => { month = ymAdd(month, -1); renderAll(); });
  $('#e-next').addEventListener('click', () => { month = ymAdd(month, 1); renderAll(); });

  renderAll();
  return () => {};
}
