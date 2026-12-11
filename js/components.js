// Small shared renderers used by more than one view.

import { esc, initials } from './util.js';
import { getDepartment, getShift } from './store.js';
import { getLang, t } from './i18n.js';

export function nameOf(emp, lang = getLang()) {
  if (!emp) return '';
  return (lang === 'ar' ? emp.name_ar : emp.name_en) || emp.name_ar;
}

export function deptOf(emp, lang = getLang()) {
  const d = getDepartment(emp?.department_id);
  if (!d) return '';
  return lang === 'ar' ? d.name_ar : d.name_en;
}

export function deptColor(emp) {
  return getDepartment(emp?.department_id)?.color || '#1B44C8';
}

export function shiftOf(emp, lang = getLang()) {
  const s = getShift(emp?.shift_id);
  if (!s) return '';
  return lang === 'ar' ? s.name_ar : s.name_en;
}

export function avatar(emp, size = 34) {
  const color = deptColor(emp);
  return `<span class="avatar" style="width:${size}px;height:${size}px;background:${color};font-size:${Math.round(size * 0.36)}px">${esc(initials(nameOf(emp)))}</span>`;
}

export function personCell(emp, sub = '') {
  return `<div class="person">${avatar(emp)}<div style="min-width:0">
    <div class="person-name">${esc(nameOf(emp))}</div>
    <div class="person-meta">${esc(sub || deptOf(emp))}</div>
  </div></div>`;
}

export function chip(text, tone = '') {
  return `<span class="chip ${tone ? 'chip--' + tone : ''}"><span class="dot"></span>${esc(text)}</span>`;
}

export function shiftChip(emp) {
  const s = getShift(emp?.shift_id);
  if (!s) return '';
  return `<span class="chip chip--ghost">${esc(t('common.shift'))}: ${esc(shiftOf(emp))} · <span class="mono" dir="ltr">${s.start}–${s.end}</span></span>`;
}

export function statusChip(status, lang = getLang()) {
  const map = {
    in: ['punch.stillIn', 'brand'],
    'late-in': ['common.late', 'warn'],
    done: ['common.present', 'ok'],
    late: ['common.late', 'warn'],
    absent: ['common.absent', 'bad'],
    off: ['day.off', ''],
  };
  const [key, tone] = map[status] || ['common.none', ''];
  return chip(t(key), tone);
}

export function emptyState(text, iconSvg = '') {
  return `<div class="empty">${iconSvg}<div>${esc(text)}</div></div>`;
}
