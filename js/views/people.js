// People: employee list with departments and shifts management.

import { t, getLang } from '../i18n.js';
import { esc } from '../util.js';
import { icon } from '../icons.js';
import { nameOf, deptOf, shiftOf, personCell, chip } from '../components.js';
import { openModal, confirmDialog, closeModal } from '../ui.js';
import { getDB, nextCode } from '../store.js';

const COLORS = ['#1B44C8', '#0E9F6E', '#C98500', '#FF6B2C', '#7C4DFF', '#0EA5B7'];

export function mount(root, route, ctx) {
  const lang = getLang();
  let q = '';
  let deptFilter = 'all';

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">${esc(t('people.title'))}</h1>
        <p class="page-sub">${esc(t('people.sub'))}</p>
      </div>
      <div class="head-actions">
        <button class="btn btn--primary" id="p-add">${icon('plus', 17)}${esc(t('people.add'))}</button>
      </div>
    </div>

    <section class="card">
      <div class="card-head">
        <div class="toolbar" style="flex:1">
          <div class="search">
            ${icon('search', 17)}
            <input class="input" id="p-search" placeholder="${esc(t('people.searchPh'))}" style="height:38px">
          </div>
          <select class="select select--inline" id="p-dept" style="height:38px;min-width:160px"></select>
        </div>
        <span class="small muted" id="p-count"></span>
      </div>
      <div class="table-wrap" id="p-table"></div>
    </section>

    <div class="grid-2">
      <section class="card">
        <div class="card-head">
          <div>
            <div class="card-title">${esc(t('people.depts'))}</div>
            <div class="small muted">${esc(t('people.deptsSub'))}</div>
          </div>
          <button class="btn btn--sm btn--ghost" id="d-add">${icon('plus', 15)}${esc(t('people.addDept'))}</button>
        </div>
        <div class="card-body" id="d-list" style="padding-top:8px"></div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <div class="card-title">${esc(t('people.shifts'))}</div>
            <div class="small muted">${esc(t('people.shiftsSub'))}</div>
          </div>
          <button class="btn btn--sm btn--ghost" id="s-add">${icon('plus', 15)}${esc(t('people.addShift'))}</button>
        </div>
        <div class="card-body" id="s-list" style="padding-top:8px"></div>
      </section>
    </div>`;

  const $ = (s) => root.querySelector(s);

  function renderDeptFilter() {
    const db = getDB();
    $('#p-dept').innerHTML = `<option value="all">${esc(t('common.allDepartments'))}</option>` +
      db.departments.map((d) => `<option value="${d.id}">${esc(lang === 'ar' ? d.name_ar : d.name_en)}</option>`).join('');
    $('#p-dept').value = deptFilter;
  }

  function renderTable() {
    const db = getDB();
    const rows = db.employees
      .filter((e) => deptFilter === 'all' || e.department_id === deptFilter)
      .filter((e) => {
        if (!q) return true;
        const s = q.toLowerCase();
        return e.name_ar.includes(q) || e.name_en.toLowerCase().includes(s) || String(e.code).includes(s);
      })
      .sort((a, b) => String(a.code).localeCompare(String(b.code)));

    $('#p-count').textContent = t('people.count', { n: rows.length });
    $('#p-table').innerHTML = `<table class="table">
      <thead><tr>
        <th>${esc(t('people.col.employee'))}</th>
        <th>${esc(t('people.col.code'))}</th>
        <th>${esc(t('people.col.dept'))}</th>
        <th>${esc(t('people.col.shift'))}</th>
        <th>${esc(t('people.col.status'))}</th>
        <th></th>
      </tr></thead>
      <tbody>${rows.map((e) => {
        const shift = db.shifts.find((s) => s.id === e.shift_id);
        return `<tr>
          <td>${personCell(e, e.role === 'manager' ? t('people.manager') : t('people.staff'))}</td>
          <td class="num">${esc(e.code)}</td>
          <td>${chip(deptOf(e), 'ghost')}</td>
          <td class="small">${esc(shiftOf(e))} <span class="mono muted" dir="ltr">${shift ? shift.start + '–' + shift.end : ''}</span></td>
          <td>${e.active ? chip(t('common.active'), 'ok') : chip(t('common.inactive'), 'bad')}</td>
          <td>
            <div style="display:flex;gap:6px;justify-content:flex-end;flex-wrap:nowrap">
              <a class="icon-btn" href="#/employee/${e.id}" title="${esc(t('emp.viewProfile'))}">${icon('user', 15)}</a>
              <button class="icon-btn" data-edit="${e.id}" title="${esc(t('common.edit'))}">${icon('edit', 15)}</button>
              <button class="icon-btn" data-del="${e.id}" title="${esc(t('common.delete'))}">${icon('trash', 15)}</button>
            </div>
          </td>
        </tr>`;
      }).join('')}</tbody></table>`;

    $('#p-table').querySelectorAll('[data-edit]').forEach((b) => {
      b.addEventListener('click', () => employeeModal(db.employees.find((e) => e.id === b.dataset.edit)));
    });
    $('#p-table').querySelectorAll('[data-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const emp = db.employees.find((e) => e.id === b.dataset.del);
        confirmDialog({
          title: t('people.deleteTitle'),
          message: t('people.deleteMsg', { name: nameOf(emp) }),
          confirmLabel: t('common.delete'),
          onConfirm() {
            ctx.store.update((d) => {
              d.employees = d.employees.filter((e) => e.id !== emp.id);
              d.records = d.records.filter((r) => r.employee_id !== emp.id);
            });
            ctx.toast(t('common.deleted'), 'ok');
            renderAll();
          },
        });
      });
    });
  }

  function renderDepts() {
    const db = getDB();
    $('#d-list').innerHTML = db.departments.map((d) => {
      const n = db.employees.filter((e) => e.department_id === d.id).length;
      return `<div class="between" style="padding:10px 0;border-bottom:1px solid var(--line-2)">
        <div class="row" style="gap:10px">
          <span style="width:10px;height:10px;border-radius:3px;background:${d.color}"></span>
          <div><div style="font-weight:600">${esc(lang === 'ar' ? d.name_ar : d.name_en)}</div>
          <div class="small muted">${esc(lang === 'ar' ? d.name_en : d.name_ar)}</div></div>
        </div>
        <div class="row" style="gap:8px">
          <span class="chip chip--ghost">${n}</span>
          <button class="icon-btn" data-dedit="${d.id}">${icon('edit', 14)}</button>
        </div>
      </div>`;
    }).join('');
    $('#d-list').querySelectorAll('[data-dedit]').forEach((b) => {
      b.addEventListener('click', () => deptModal(db.departments.find((d) => d.id === b.dataset.dedit)));
    });
  }

  function renderShifts() {
    const db = getDB();
    $('#s-list').innerHTML = db.shifts.map((s) => {
      const n = db.employees.filter((e) => e.shift_id === s.id).length;
      return `<div class="between" style="padding:10px 0;border-bottom:1px solid var(--line-2)">
        <div>
          <div style="font-weight:600">${esc(lang === 'ar' ? s.name_ar : s.name_en)}</div>
          <div class="small muted mono"><span dir="ltr">${s.start}–${s.end}</span> · ${t('people.grace')} ${s.grace_minutes}</div>
          <div class="small muted">${s.days.map((d) => t('dayShort.' + d)).join(' · ')}</div>
        </div>
        <div class="row" style="gap:8px">
          <span class="chip chip--ghost">${n}</span>
          <button class="icon-btn" data-sedit="${s.id}">${icon('edit', 14)}</button>
        </div>
      </div>`;
    }).join('');
    $('#s-list').querySelectorAll('[data-sedit]').forEach((b) => {
      b.addEventListener('click', () => shiftModal(db.shifts.find((s) => s.id === b.dataset.sedit)));
    });
  }

  // -------------------------------------------------------------- modals --
  function employeeModal(emp) {
    const db = getDB();
    const isNew = !emp;
    const e = emp || {
      id: ctx.store.makeId('emp'), code: nextCode(), pin: '1234', name_ar: '', name_en: '',
      department_id: db.departments[0]?.id, shift_id: db.shifts[0]?.id, role: 'employee',
      active: true, phone: '', email: '', hired_at: new Date().toISOString().slice(0, 10),
    };

    openModal({
      title: isNew ? t('people.new') : t('people.edit'),
      body: `
        <div class="form-grid">
          <div class="field"><label>${esc(t('common.nameAr'))}</label><input class="input" id="f-ar" value="${esc(e.name_ar)}"></div>
          <div class="field"><label>${esc(t('common.nameEn'))}</label><input class="input" id="f-en" value="${esc(e.name_en)}" dir="ltr"></div>
          <div class="field"><label>${esc(t('common.code'))}</label>
            <input class="input mono" id="f-code" value="${esc(e.code)}" inputmode="numeric">
            <div class="field-hint">${esc(t('people.codeHint'))}</div></div>
          <div class="field"><label>${esc(t('common.pin'))}</label>
            <input class="input mono" id="f-pin" value="${esc(e.pin)}" inputmode="numeric" maxlength="4">
            <div class="field-hint">${esc(t('people.pinHint'))}</div></div>
          <div class="field"><label>${esc(t('common.dept'))}</label>
            <select class="select" id="f-dept">${db.departments.map((d) => `<option value="${d.id}" ${d.id === e.department_id ? 'selected' : ''}>${esc(lang === 'ar' ? d.name_ar : d.name_en)}</option>`).join('')}</select></div>
          <div class="field"><label>${esc(t('common.shift'))}</label>
            <select class="select" id="f-shift">${db.shifts.map((s) => `<option value="${s.id}" ${s.id === e.shift_id ? 'selected' : ''}>${esc(lang === 'ar' ? s.name_ar : s.name_en)} · \u2066${s.start}–${s.end}\u2069</option>`).join('')}</select></div>
          <div class="field"><label>${esc(t('people.role'))}</label>
            <select class="select" id="f-role">
              <option value="employee" ${e.role === 'employee' ? 'selected' : ''}>${esc(t('people.staff'))}</option>
              <option value="manager" ${e.role === 'manager' ? 'selected' : ''}>${esc(t('people.manager'))}</option>
            </select></div>
          <div class="field"><label>${esc(t('emp.phone'))}</label><input class="input mono" id="f-phone" value="${esc(e.phone || '')}" dir="ltr"></div>
          <div class="field span-2"><label class="check"><input type="checkbox" id="f-active" ${e.active ? 'checked' : ''}> ${esc(t('people.activeToggle'))}</label></div>
        </div>
        <div id="f-err" class="small" style="color:var(--bad)"></div>`,
      footer: `<button class="btn btn--ghost" data-close>${esc(t('common.cancel'))}</button>
               <button class="btn btn--primary" id="f-save">${esc(t('common.save'))}</button>`,
      onMount(rootEl, api) {
        rootEl.querySelector('#f-save').addEventListener('click', () => {
          const val = (id) => rootEl.querySelector(id).value.trim();
          const err = rootEl.querySelector('#f-err');
          const nameAr = val('#f-ar');
          const code = val('#f-code');
          const pin = val('#f-pin');
          if (!nameAr) { err.textContent = t('common.required'); return; }
          if (!/^\d{1,6}$/.test(code)) { err.textContent = t('common.required'); return; }
          if (!/^\d{4}$/.test(pin)) { err.textContent = t('common.required'); return; }
          const dupe = getDB().employees.some((x) => String(x.code) === code && x.id !== e.id);
          if (dupe) { err.textContent = t('common.duplicate'); return; }

          const next = {
            ...e,
            name_ar: nameAr,
            name_en: val('#f-en') || nameAr,
            code,
            pin,
            department_id: rootEl.querySelector('#f-dept').value,
            shift_id: rootEl.querySelector('#f-shift').value,
            role: rootEl.querySelector('#f-role').value,
            phone: val('#f-phone'),
            active: rootEl.querySelector('#f-active').checked,
          };
          ctx.store.update((d) => {
            const i = d.employees.findIndex((x) => x.id === next.id);
            if (i >= 0) d.employees[i] = next; else d.employees.push(next);
          });
          api.close();
          ctx.toast(isNew ? t('common.added') : t('common.saved'), 'ok');
          renderAll();
        });
      },
    });
  }

  function deptModal(dept) {
    const isNew = !dept;
    const d = dept || { id: ctx.store.makeId('dep'), name_ar: '', name_en: '', color: COLORS[0] };
    openModal({
      title: isNew ? t('people.addDept') : t('common.edit'),
      body: `
        <div class="form-grid">
          <div class="field"><label>${esc(t('common.nameAr'))}</label><input class="input" id="d-ar" value="${esc(d.name_ar)}"></div>
          <div class="field"><label>${esc(t('common.nameEn'))}</label><input class="input" id="d-en" value="${esc(d.name_en)}" dir="ltr"></div>
          <div class="field span-2"><label>${esc(t('common.status'))}</label>
            <div class="row" id="d-colors">${COLORS.map((c) => `<button type="button" class="icon-btn" data-color="${c}" style="background:${c};border-color:${c};${c === d.color ? 'outline:3px solid rgba(11,18,32,.2)' : ''}"></button>`).join('')}</div>
          </div>
        </div>`,
      footer: `<button class="btn btn--ghost" data-close>${esc(t('common.cancel'))}</button>
               <button class="btn btn--primary" id="d-save">${esc(t('common.save'))}</button>`,
      onMount(rootEl, api) {
        let color = d.color;
        rootEl.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => {
          color = b.dataset.color;
          rootEl.querySelectorAll('[data-color]').forEach((x) => { x.style.outline = 'none'; });
          b.style.outline = '3px solid rgba(11,18,32,.2)';
        }));
        rootEl.querySelector('#d-save').addEventListener('click', () => {
          const ar = rootEl.querySelector('#d-ar').value.trim();
          if (!ar) return;
          const next = { ...d, name_ar: ar, name_en: rootEl.querySelector('#d-en').value.trim() || ar, color };
          ctx.store.update((db) => {
            const i = db.departments.findIndex((x) => x.id === next.id);
            if (i >= 0) db.departments[i] = next; else db.departments.push(next);
          });
          api.close();
          renderAll();
          ctx.toast(t('common.saved'), 'ok');
        });
      },
    });
  }

  function shiftModal(shift) {
    const isNew = !shift;
    const s = shift || {
      id: ctx.store.makeId('sh'), name_ar: '', name_en: '', start: '09:00', end: '17:00',
      grace_minutes: 10, days: [0, 1, 2, 3, 4],
    };
    openModal({
      title: isNew ? t('people.addShift') : t('common.edit'),
      body: `
        <div class="form-grid">
          <div class="field"><label>${esc(t('common.nameAr'))}</label><input class="input" id="s-ar" value="${esc(s.name_ar)}"></div>
          <div class="field"><label>${esc(t('common.nameEn'))}</label><input class="input" id="s-en" value="${esc(s.name_en)}" dir="ltr"></div>
          <div class="field"><label>${esc(t('people.start'))}</label><input class="input mono" id="s-start" type="time" value="${esc(s.start)}"></div>
          <div class="field"><label>${esc(t('people.end'))}</label><input class="input mono" id="s-end" type="time" value="${esc(s.end)}"></div>
          <div class="field"><label>${esc(t('people.grace'))}</label><input class="input mono" id="s-grace" type="number" min="0" max="120" value="${s.grace_minutes}"></div>
          <div class="field span-2"><label>${esc(t('people.workdays'))}</label>
            <div class="row" style="gap:6px">${[0, 1, 2, 3, 4, 5, 6].map((d) => `
              <label class="check" style="border:1.5px solid var(--line);border-radius:10px;padding:6px 10px">
                <input type="checkbox" value="${d}" ${s.days.includes(d) ? 'checked' : ''}> ${esc(t('dayShort.' + d))}
              </label>`).join('')}</div>
          </div>
        </div>`,
      footer: `<button class="btn btn--ghost" data-close>${esc(t('common.cancel'))}</button>
               <button class="btn btn--primary" id="s-save">${esc(t('common.save'))}</button>`,
      onMount(rootEl, api) {
        rootEl.querySelector('#s-save').addEventListener('click', () => {
          const ar = rootEl.querySelector('#s-ar').value.trim();
          if (!ar) return;
          const days = Array.from(rootEl.querySelectorAll('.check input:checked')).map((i) => Number(i.value));
          const next = {
            ...s,
            name_ar: ar,
            name_en: rootEl.querySelector('#s-en').value.trim() || ar,
            start: rootEl.querySelector('#s-start').value || s.start,
            end: rootEl.querySelector('#s-end').value || s.end,
            grace_minutes: Number(rootEl.querySelector('#s-grace').value) || 0,
            days: days.length ? days : [0, 1, 2, 3, 4],
          };
          ctx.store.update((db) => {
            const i = db.shifts.findIndex((x) => x.id === next.id);
            if (i >= 0) db.shifts[i] = next; else db.shifts.push(next);
          });
          api.close();
          renderAll();
          ctx.toast(t('common.saved'), 'ok');
        });
      },
    });
  }

  function renderAll() {
    renderDeptFilter();
    renderTable();
    renderDepts();
    renderShifts();
  }

  $('#p-search').addEventListener('input', (e) => { q = e.target.value.trim(); renderTable(); });
  $('#p-dept').addEventListener('change', (e) => { deptFilter = e.target.value; renderTable(); });
  $('#p-add').addEventListener('click', () => employeeModal(null));
  $('#d-add').addEventListener('click', () => deptModal(null));
  $('#s-add').addEventListener('click', () => shiftModal(null));

  renderAll();
  return () => closeModal();
}
