// Monthly report: CSV export + a print sheet that becomes the PDF.

import { t, getLang } from './i18n.js';
import { getDB, getDepartment, getShift } from './store.js';
import { ymLabel, fmtHours, longDate, esc } from './util.js';

const nameOf = (emp, lang) => (lang === 'ar' ? emp.name_ar : emp.name_en) || emp.name_ar;
const deptOf = (id, lang) => {
  const d = getDepartment(id);
  return d ? (lang === 'ar' ? d.name_ar : d.name_en) : '—';
};
const shiftOf = (id, lang) => {
  const s = getShift(id);
  return s ? (lang === 'ar' ? s.name_ar : s.name_en) : '—';
};

export function reportRows(rows, ym, lang = getLang()) {
  return rows.map((r) => ({
    code: r.emp.code,
    name: nameOf(r.emp, lang),
    dept: deptOf(r.emp.department_id, lang),
    shift: shiftOf(r.emp.shift_id, lang),
    days: r.days,
    hours: Number(fmtHours(r.workedMin)),
    lateCount: r.lateCount,
    lateMin: r.lateMin,
    absences: r.absences,
    missing: r.missingOut,
    punctuality: r.punctuality,
  }));
}

export function totals(rows) {
  return rows.reduce((a, r) => ({
    days: a.days + r.days,
    workedMin: a.workedMin + r.workedMin,
    lateCount: a.lateCount + r.lateCount,
    lateMin: a.lateMin + r.lateMin,
    absences: a.absences + r.absences,
    missing: a.missing + (r.missingOut ?? r.missing ?? 0),
  }), { days: 0, workedMin: 0, lateCount: 0, lateMin: 0, absences: 0, missing: 0 });
}

export function buildCsv(rows, ym, lang = getLang()) {
  const head = [
    t('common.code'), t('dash.col.employee'), t('common.dept'), t('common.shift'),
    t('dash.col.days'), t('dash.col.hours'), t('dash.col.lateCount'),
    t('dash.col.lateMin'), t('dash.col.absences'), t('dash.col.missing'),
  ];
  const lines = [head];
  for (const r of reportRows(rows, ym, lang)) {
    lines.push([r.code, r.name, r.dept, r.shift, r.days, r.hours.toFixed(1), r.lateCount, r.lateMin, r.absences, r.missing]);
  }
  const tt = totals(rows);
  lines.push(['', t('common.total'), '', '', tt.days, fmtHours(tt.workedMin), tt.lateCount, tt.lateMin, tt.absences, tt.missing]);
  return lines.map((cols) => cols.map((c) => {
    const s = String(c ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\r\n');
}

export function downloadCsv(filename, content) {
  // BOM keeps Excel from mangling Arabic
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function exportMonthCsv(rows, ym, deptLabel) {
  const lang = getLang();
  const csv = buildCsv(rows, ym, lang);
  const suffix = deptLabel ? `-${deptLabel}` : '';
  downloadCsv(`dawam-report-${ym}${suffix}.csv`, csv);
  return csv;
}

/** Fill the hidden print area with the report sheet (used by PDF export). */
export function buildPrintSheet({ rows, ym, lang = getLang(), deptLabel = '' }) {
  const db = getDB();
  const company = lang === 'ar' ? db.settings.company_ar : db.settings.company_en;
  const tt = totals(rows);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const cell = (v) => `<td class="num">${esc(v)}</td>`;

  const body = rows.map((r) => {
    const row = reportRows([r], ym, lang)[0];
    return `<tr>
      <td>${esc(row.code)}</td>
      <td>${esc(row.name)}</td>
      <td>${esc(row.dept)}</td>
      <td>${esc(row.shift)}</td>
      ${cell(row.days)}
      ${cell(row.hours.toFixed(1))}
      ${cell(row.lateCount)}
      ${cell(row.lateMin)}
      ${cell(row.absences)}
      ${cell(row.missing)}
    </tr>`;
  }).join('');

  const html = `
  <div class="print-sheet" dir="${dir}">
    <div class="print-head">
      <div class="print-brand">
        <div class="mark">د</div>
        <div>
          <div class="print-title">${esc(t('report.title'))}</div>
          <div class="print-sub">${esc(company)}${deptLabel ? ' · ' + esc(deptLabel) : ''}</div>
        </div>
      </div>
      <div class="print-meta">
        <div>${esc(t('report.month'))}: <b>${esc(ymLabel(ym, lang))}</b></div>
        <div>${esc(t('report.generated'))}: ${esc(longDate(new Date(), lang))}</div>
        <div>${esc(t('report.by'))}</div>
      </div>
    </div>
    <div class="print-kpis">
      <div><div class="k">${esc(t('report.employees'))}</div><div class="v">${rows.length}</div></div>
      <div><div class="k">${esc(t('report.totalHours'))}</div><div class="v">${fmtHours(tt.workedMin)}</div></div>
      <div><div class="k">${esc(t('report.totalLate'))}</div><div class="v">${tt.lateMin}</div></div>
      <div><div class="k">${esc(t('report.totalAbsences'))}</div><div class="v">${tt.absences}</div></div>
    </div>
    <table class="print-table">
      <thead><tr>
        <th>${esc(t('common.code'))}</th>
        <th>${esc(t('dash.col.employee'))}</th>
        <th>${esc(t('common.dept'))}</th>
        <th>${esc(t('common.shift'))}</th>
        <th>${esc(t('dash.col.days'))}</th>
        <th>${esc(t('dash.col.hours'))}</th>
        <th>${esc(t('dash.col.lateCount'))}</th>
        <th>${esc(t('dash.col.lateMin'))}</th>
        <th>${esc(t('dash.col.absences'))}</th>
        <th>${esc(t('dash.col.missing'))}</th>
      </tr></thead>
      <tbody>${body}</tbody>
      <tfoot><tr>
        <td colspan="4">${esc(t('common.total'))}</td>
        <td class="num">${tt.days}</td>
        <td class="num">${fmtHours(tt.workedMin)}</td>
        <td class="num">${tt.lateCount}</td>
        <td class="num">${tt.lateMin}</td>
        <td class="num">${tt.absences}</td>
        <td class="num">${tt.missing}</td>
      </tr></tfoot>
    </table>
    <div class="print-foot">
      <span>${esc(t('report.by'))} · ${esc(t('app.name'))}</span>
      <span>${esc(t('report.signature'))}: ______________________</span>
    </div>
  </div>`;
  document.getElementById('print-area').innerHTML = html;
  return html;
}

export function exportPdf(opts) {
  buildPrintSheet(opts);
  setTimeout(() => window.print(), 120);
}
