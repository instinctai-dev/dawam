// Manager dashboard: live presence, lateness, absences, monthly report.

import { t, getLang } from '../i18n.js';
import { esc, timeOf, fmtDuration, fmtHours, ymOf, ymAdd, ymLabel, longDate } from '../util.js';
import { icon } from '../icons.js';
import { nameOf, deptOf, personCell, avatar, chip } from '../components.js';
import { getDB, getDepartment, getShift } from '../store.js';

export function mount(root, route, ctx) {
  const lang = getLang();
  let month = ymOf(new Date());
  let dept = 'all';

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">${esc(t('dash.title'))}</h1>
        <p class="page-sub">${esc(t('dash.sub'))} · ${esc(longDate(new Date(), lang))}</p>
      </div>
      <div class="head-actions">
        <a class="btn btn--ghost" href="#/people">${icon('users', 17)}${esc(t('nav.people'))}</a>
        <a class="btn btn--primary" href="#/kiosk">${icon('qr', 17)}${esc(t('nav.kiosk'))}</a>
      </div>
    </div>

    <div class="kpi-grid" id="kpis"></div>

    <div class="grid-2">
      <section class="card">
        <div class="card-head">
          <div class="card-title">${esc(t('dash.who'))}</div>
          <span class="chip chip--ok"><span class="dot"></span><span id="who-count">0</span></span>
        </div>
        <div class="table-wrap" id="who-table"></div>
      </section>
      <div class="stack">
        <section class="card">
          <div class="card-head"><div class="card-title">${esc(t('dash.late'))}</div><span id="late-count" class="chip chip--warn">0</span></div>
          <div class="table-wrap" id="late-table"></div>
        </section>
        <section class="card">
          <div class="card-head"><div class="card-title">${esc(t('dash.absent'))}</div><span id="absent-count" class="chip chip--bad">0</span></div>
          <div class="table-wrap" id="absent-table"></div>
        </section>
      </div>
    </div>

    <section class="card">
      <div class="card-head">
        <div>
          <div class="card-title">${esc(t('dash.hoursTitle'))}</div>
          <div class="small muted">${esc(t('dash.hoursSub', { m: ymLabel(ymOf(new Date()), lang) }))}</div>
        </div>
        <span class="chip chip--ghost mono" id="hours-month"></span>
      </div>
      <div class="table-wrap" id="hours-table"></div>
    </section>

    <section class="card" id="report-card">
      <div class="card-head">
        <div>
          <div class="card-title">${esc(t('dash.report'))}</div>
          <div class="small muted">${esc(t('dash.reportSub'))}</div>
        </div>
        <div class="toolbar">
          <div class="row" style="gap:6px">
            <button class="icon-btn" id="m-prev" aria-label="previous month">${icon('back', 16)}</button>
            <div class="mono" id="m-label" style="min-width:130px;text-align:center;font-weight:600"></div>
            <button class="icon-btn" id="m-next" aria-label="next month">${icon('arrowRight', 16)}</button>
          </div>
          <select class="select select--inline" id="m-dept" style="height:34px;font-size:13px;min-width:150px"></select>
          <button class="btn btn--sm btn--ghost" id="m-csv">${icon('download', 15)}${esc(t('dash.exportCsv'))}</button>
          <button class="btn btn--sm btn--accent" id="m-pdf">${icon('printer', 15)}${esc(t('dash.exportPdf'))}</button>
        </div>
      </div>
      <div class="table-wrap" id="report-table"></div>
    </section>`;

  const $ = (s) => root.querySelector(s);

  // ---------------------------------------------------------------- KPIs --
  function renderKpis(now = new Date()) {
    const s = ctx.logic.todayStats(now);
    $('#kpis').innerHTML = `
      <div class="kpi tone-ok">
        <div class="kpi-label">${esc(t('dash.kpi.present'))}</div>
        <div class="kpi-value">${s.inNow.length}<small>${esc(t('common.employee'))}</small></div>
        <div class="kpi-note">${esc(t('dash.kpi.presentNote', { n: s.scheduled }))}</div>
      </div>
      <div class="kpi tone-warn">
        <div class="kpi-label">${esc(t('dash.kpi.late'))}</div>
        <div class="kpi-value">${s.late.length}<small>${esc(t('common.employee'))}</small></div>
        <div class="kpi-note">${esc(t('dash.kpi.lateNote', { d: fmtDuration(s.lateMin) }))}</div>
      </div>
      <div class="kpi tone-bad">
        <div class="kpi-label">${esc(t('dash.kpi.absent'))}</div>
        <div class="kpi-value">${s.absent.length}<small>${esc(t('common.employee'))}</small></div>
        <div class="kpi-note">${esc(t('dash.kpi.absentNote'))}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">${esc(t('dash.kpi.hours'))}</div>
        <div class="kpi-value">${fmtHours(s.workedMin)}<small>${esc(t('common.hour'))}</small></div>
        <div class="kpi-note">${esc(t('dash.kpi.hoursNote', { v: s.avgHours.toFixed(1) }))}</div>
      </div>`;
  }

  // ------------------------------------------------------------ who's in --
  function renderWho(now = new Date()) {
    const rows = ctx.logic.whoIsIn(now);
    $('#who-count').textContent = String(rows.length);
    if (!rows.length) {
      $('#who-table').innerHTML = `<div class="empty">${icon('clock', 32)}<div>${esc(t('dash.who.empty'))}</div></div>`;
      return;
    }
    $('#who-table').innerHTML = `<table class="table">
      <thead><tr>
        <th>${esc(t('dash.col.employee'))}</th>
        <th>${esc(t('dash.col.dept'))}</th>
        <th>${esc(t('dash.inAt'))}</th>
        <th>${esc(t('dash.elapsed'))}</th>
      </tr></thead>
      <tbody>${rows.map(({ emp, rec }) => `<tr>
        <td>${personCell(emp, `${t('common.code')} ${emp.code}`)}</td>
        <td>${chip(deptOf(emp), 'ghost')}</td>
        <td class="num">${timeOf(rec.in_at)}</td>
        <td class="num strong" data-elapsed="${esc(rec.in_at)}">${fmtDuration(rec.workedMin)}</td>
      </tr>`).join('')}</tbody></table>`;
  }

  function renderLateAbsent(now = new Date()) {
    const s = ctx.logic.todayStats(now);
    $('#late-count').textContent = String(s.late.length);
    $('#absent-count').textContent = String(s.absent.length);

    $('#late-table').innerHTML = s.late.length ? `<table class="table">
      <thead><tr><th>${esc(t('dash.col.employee'))}</th><th>${esc(t('dash.shiftStart'))}</th><th>${esc(t('dash.inAt'))}</th><th>${esc(t('dash.lateBy'))}</th></tr></thead>
      <tbody>${s.late.map(({ emp, shift, rec }) => `<tr>
        <td>${personCell(emp)}</td>
        <td class="num">${esc(shift.start)}</td>
        <td class="num">${timeOf(rec.in_at)}</td>
        <td><span class="chip chip--warn">${esc(fmtDuration(rec.lateMin))}</span></td>
      </tr>`).join('')}</tbody></table>`
      : `<div class="empty">${icon('check', 30)}<div>${esc(t('dash.late.empty'))}</div></div>`;

    $('#absent-table').innerHTML = s.absent.length ? `<table class="table">
      <thead><tr><th>${esc(t('dash.col.employee'))}</th><th>${esc(t('common.shift'))}</th></tr></thead>
      <tbody>${s.absent.map((emp) => {
        const shift = getShift(emp.shift_id);
        return `<tr><td>${personCell(emp)}</td><td class="num">${esc(shift?.start || '')}</td></tr>`;
      }).join('')}</tbody></table>`
      : `<div class="empty">${icon('check', 30)}<div>${esc(t('dash.absent.empty'))}</div></div>`;
  }

  // -------------------------------------------------------- hours / month --
  function renderHours() {
    const ym = ymOf(new Date());
    $('#hours-month').textContent = ymLabel(ym, lang);
    const rows = ctx.logic.monthRows(ym, 'all', new Date());
    $('#hours-table').innerHTML = `<table class="table">
      <thead><tr>
        <th>${esc(t('dash.col.employee'))}</th>
        <th>${esc(t('dash.col.days'))}</th>
        <th>${esc(t('dash.col.hours'))}</th>
        <th>${esc(t('dash.col.lateCount'))}</th>
        <th>${esc(t('dash.col.absences'))}</th>
        <th>${esc(t('dash.col.punctuality'))}</th>
        <th></th>
      </tr></thead>
      <tbody>${rows.map((r) => `<tr>
        <td>${personCell(r.emp, `${deptOf(r.emp)} · ${t('common.code')} ${r.emp.code}`)}</td>
        <td class="num">${r.days}</td>
        <td class="num strong">${fmtHours(r.workedMin)}</td>
        <td class="num">${r.lateCount}</td>
        <td class="num">${r.absences}</td>
        <td>${chip(r.punctuality + '%', r.punctuality >= 90 ? 'ok' : r.punctuality >= 75 ? 'warn' : 'bad')}</td>
        <td style="text-align:end"><a class="btn btn--sm btn--ghost" href="#/employee/${r.emp.id}">${esc(t('common.view'))}</a></td>
      </tr>`).join('')}</tbody></table>`;
  }

  // --------------------------------------------------------------- report --
  function renderDeptSelect() {
    const db = getDB();
    const sel = $('#m-dept');
    sel.innerHTML = `<option value="all">${esc(t('common.allDepartments'))}</option>` +
      db.departments.map((d) => `<option value="${d.id}">${esc(lang === 'ar' ? d.name_ar : d.name_en)}</option>`).join('');
    sel.value = dept;
  }

  function reportData() {
    return ctx.logic.monthRows(month, dept, new Date());
  }

  function renderReport() {
    $('#m-label').textContent = ymLabel(month, lang);
    const rows = reportData();
    const tt = ctx.report.totals(rows);
    $('#report-table').innerHTML = rows.length ? `<table class="table" id="report-data">
      <thead><tr>
        <th>${esc(t('dash.col.employee'))}</th>
        <th>${esc(t('common.dept'))}</th>
        <th>${esc(t('dash.col.days'))}</th>
        <th>${esc(t('dash.col.hours'))}</th>
        <th>${esc(t('dash.col.lateCount'))}</th>
        <th>${esc(t('dash.col.lateMin'))}</th>
        <th>${esc(t('dash.col.absences'))}</th>
        <th>${esc(t('dash.col.missing'))}</th>
        <th>${esc(t('dash.col.avg'))}</th>
      </tr></thead>
      <tbody>${rows.map((r) => `<tr>
        <td>${personCell(r.emp, `${t('common.code')} ${r.emp.code}`)}</td>
        <td>${chip(deptOf(r.emp), 'ghost')}</td>
        <td class="num">${r.days}</td>
        <td class="num strong">${fmtHours(r.workedMin)}</td>
        <td class="num">${r.lateCount}</td>
        <td class="num">${r.lateMin}</td>
        <td class="num">${r.absences}</td>
        <td class="num">${r.missingOut}</td>
        <td class="num">${fmtDuration(r.avgMin)}</td>
      </tr>`).join('')}</tbody>
      <tfoot><tr>
        <td colspan="2">${esc(t('common.total'))} · ${rows.length} ${esc(t('common.employees'))}</td>
        <td class="num">${tt.days}</td>
        <td class="num">${fmtHours(tt.workedMin)}</td>
        <td class="num">${tt.lateCount}</td>
        <td class="num">${tt.lateMin}</td>
        <td class="num">${tt.absences}</td>
        <td class="num">${tt.missing}</td>
        <td></td>
      </tr></tfoot></table>`
      : `<div class="empty">${icon('calendar', 32)}<div>${esc(t('common.empty'))}</div></div>`;
  }

  function deptLabel() {
    if (dept === 'all') return '';
    const d = getDepartment(dept);
    return d ? (lang === 'ar' ? d.name_ar : d.name_en) : '';
  }

  // -------------------------------------------------------------- events --
  $('#m-prev').addEventListener('click', () => { month = ymAdd(month, -1); renderReport(); });
  $('#m-next').addEventListener('click', () => { month = ymAdd(month, 1); renderReport(); });
  $('#m-dept').addEventListener('change', (e) => { dept = e.target.value; renderReport(); });
  $('#m-csv').addEventListener('click', () => {
    const rows = reportData();
    if (!rows.length) { ctx.toast(t('common.empty')); return; }
    ctx.report.exportMonthCsv(rows, month, dept === 'all' ? '' : deptLabel().replace(/\s+/g, '-'));
    ctx.toast(t('dash.exportCsv'), 'ok');
  });
  $('#m-pdf').addEventListener('click', () => {
    const rows = reportData();
    if (!rows.length) { ctx.toast(t('common.empty')); return; }
    ctx.report.exportPdf({ rows, ym: month, lang, deptLabel: deptLabel() });
  });

  const onTick = (e) => {
    const now = e.detail.now;
    root.querySelectorAll('[data-elapsed]').forEach((el) => {
      const since = new Date(el.dataset.elapsed).getTime();
      el.textContent = fmtDuration(Math.max(0, (now - since) / 60000));
    });
  };
  document.addEventListener('dawam:tick', onTick);

  const refreshSlow = setInterval(() => {
    const now = new Date();
    renderKpis(now);
    renderWho(now);
    renderLateAbsent(now);
  }, 15000);

  renderKpis();
  renderWho();
  renderLateAbsent();
  renderHours();
  renderDeptSelect();
  renderReport();

  return () => {
    document.removeEventListener('dawam:tick', onTick);
    clearInterval(refreshSlow);
  };
}
