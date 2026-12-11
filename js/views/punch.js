// Employee clock page: code + PIN + optional kiosk code.

import { t, getLang } from '../i18n.js';
import { esc, timeOf, fmtDuration, longDate, dateStr } from '../util.js';
import { icon } from '../icons.js';
import { nameOf, deptOf, shiftOf, avatar, chip } from '../components.js';
import { getShift, employeeByCode } from '../store.js';
import { verifyToken, normalize } from '../kioskcode.js';
import { computeRecord } from '../logic.js';

export function mount(root, route, ctx) {
  const lang = getLang();
  const prefilled = route.query.get('k') || '';
  let currentEmp = null;
  let lastResult = null;
  let activeField = null;

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">${esc(t('punch.title'))}</h1>
        <p class="page-sub">${esc(t('punch.sub'))}</p>
      </div>
      <div class="head-actions">
        <a class="btn btn--ghost" href="#/kiosk">${icon('qr', 17)}${esc(t('punch.openKiosk'))}</a>
      </div>
    </div>

    <div class="punch-grid">
      <section class="card punch-card">
        <div class="card-body stack" style="gap:16px">
          <div class="between">
            <div class="clock-block">
              <span class="clock-big mono" id="pk-clock">--:--</span>
              <span class="clock-sec mono" id="pk-sec">--</span>
            </div>
            <div class="clock-date" id="pk-date">${esc(longDate(new Date(), lang))}</div>
          </div>
          <div class="divider"></div>
          <form id="punch-form" class="stack" style="gap:14px" novalidate autocomplete="off">
            <div id="kiosk-pill"></div>
            <div class="form-grid">
              <div class="field">
                <label for="pk-code">${esc(t('punch.employeeCode'))}</label>
                <input id="pk-code" class="input mono" inputmode="numeric" maxlength="6"
                       placeholder="${esc(t('punch.employeeCodePh'))}" value="">
              </div>
              <div class="field">
                <label for="pk-pin">${esc(t('punch.pin'))}</label>
                <input id="pk-pin" class="input mono" inputmode="numeric" maxlength="4" type="password"
                       placeholder="${esc(t('punch.pinPh'))}" value="">
              </div>
            </div>
            <div class="field">
              <label for="pk-kiosk">${esc(t('punch.kioskCode'))} <span class="muted">(${esc(t('common.optional'))})</span></label>
              <input id="pk-kiosk" class="input mono" maxlength="12" placeholder="${esc(t('punch.kioskCodePh'))}"
                     value="${esc(prefilled)}" style="letter-spacing:3px">
              <div class="field-hint">${esc(t('punch.kioskHint'))}</div>
            </div>
            <div class="keypad" id="keypad">
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-key="${n}">${n}</button>`).join('')}
              <button type="button" class="key-fn" data-key="clear">${esc(t('common.delete') === 'Delete' ? 'CLR' : 'مسح')}</button>
              <button type="button" data-key="0">0</button>
              <button type="button" class="key-fn" data-key="back">⌫</button>
            </div>
            <button class="btn btn--primary btn--block" id="punch-submit" style="height:52px;font-size:16px">
              ${icon('check', 18)}<span>${esc(t('punch.submit'))}</span>
            </button>
          </form>
          <div id="punch-msg"></div>
        </div>
      </section>

      <div class="stack">
        <section class="card">
          <div class="card-head"><div class="card-title">${esc(t('punch.today'))}</div><span id="emp-status"></span></div>
          <div class="card-body" id="emp-card">
            <div class="empty" style="padding:22px 0">${icon('fingerprint', 30)}<div>${esc(t('punch.enterCode'))}</div></div>
          </div>
        </section>
        <section class="card">
          <div class="card-head"><div class="card-title">${esc(t('punch.hintTitle'))}</div></div>
          <div class="card-body">
            <div class="hint-list">
              <div class="hint"><span class="n">1</span><div>${esc(t('punch.hint1'))}</div></div>
              <div class="hint"><span class="n">2</span><div>${esc(t('punch.hint2'))}</div></div>
              <div class="hint"><span class="n">3</span><div>${esc(t('punch.hint3'))}</div></div>
            </div>
            <div class="divider" style="margin:14px 0"></div>
            <div class="small muted mono">${esc(t('punch.demoNote'))}</div>
          </div>
        </section>
      </div>
    </div>`;

  const $ = (s) => root.querySelector(s);
  const codeEl = $('#pk-code');
  const pinEl = $('#pk-pin');
  const kioskEl = $('#pk-kiosk');
  const msgEl = $('#punch-msg');
  const empCard = $('#emp-card');
  const empStatus = $('#emp-status');

  function tickClock(now = new Date()) {
    $('#pk-clock').textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    $('#pk-sec').textContent = `:${String(now.getSeconds()).padStart(2, '0')}`;
  }

  function renderKioskPill() {
    const raw = kioskEl.value.trim();
    const pill = $('#kiosk-pill');
    if (!raw) { pill.innerHTML = ''; return; }
    const v = verifyToken(raw, { rotateSeconds: ctx.store.getDB().settings.kiosk_rotate_seconds });
    if (v.ok) {
      pill.innerHTML = `<div class="punch-result is-ok" style="padding:10px 14px">
        <div class="pr-icon">${icon('qr', 18)}</div>
        <div><div class="pr-title" style="font-size:14px">${esc(t('method.qr'))} · <span class="mono">${esc(normalize(raw))}</span></div>
        <div class="pr-line small">${esc(t('punch.kioskHint'))}</div></div>
      </div>`;
    } else {
      pill.innerHTML = `<div class="punch-result is-warn" style="padding:10px 14px">
        <div class="pr-icon">${icon('warning', 18)}</div>
        <div><div class="pr-line small">${esc(v.reason === 'expired' ? t('punch.err.kioskExpired') : t('punch.err.kiosk'))}</div></div>
      </div>`;
    }
  }

  function todayFor(emp) {
    const db = ctx.store.getDB();
    const ds = dateStr();
    const rec = db.records.find((r) => r.employee_id === emp.id && r.date === ds);
    const shift = getShift(emp.shift_id);
    return rec ? computeRecord(rec, shift, new Date()) : null;
  }

  function renderEmpCard() {
    const code = codeEl.value.trim();
    currentEmp = code ? employeeByCode(code) : null;
    if (!currentEmp) {
      empStatus.innerHTML = '';
      empCard.innerHTML = `<div class="empty" style="padding:22px 0">${icon('fingerprint', 30)}<div>${esc(t('punch.enterCode'))}</div></div>`;
      updateSubmitLabel();
      return;
    }
    const rec = todayFor(currentEmp);
    const shift = getShift(currentEmp.shift_id);
    const inTxt = rec ? timeOf(rec.in_at) : t('punch.notYet');
    const outTxt = rec?.out_at ? timeOf(rec.out_at) : rec ? t('punch.stillIn') : '—';
    const worked = rec ? fmtDuration(rec.workedMin) : '—';

    empStatus.innerHTML = rec
      ? (rec.open ? chip(t('punch.stillIn'), 'brand') : chip(t('common.present'), 'ok'))
      : chip(t('punch.notYet'), '');

    empCard.innerHTML = `
      <div class="row" style="gap:12px;margin-bottom:14px">
        ${avatar(currentEmp, 44)}
        <div style="min-width:0">
          <div style="font-weight:700;font-size:16px">${esc(nameOf(currentEmp))}</div>
          <div class="small muted">${esc(deptOf(currentEmp))} · ${esc(shiftOf(currentEmp))} · <span class="mono" dir="ltr">${shift.start}–${shift.end}</span></div>
        </div>
      </div>
      <div class="stat-strip">
        <div><div class="k">${esc(t('punch.in'))}</div><div class="v">${esc(inTxt)}</div></div>
        <div><div class="k">${esc(t('punch.out'))}</div><div class="v">${esc(outTxt)}</div></div>
        <div><div class="k">${esc(t('punch.worked'))}</div><div class="v">${esc(worked)}</div></div>
      </div>
      <div class="row" style="margin-top:12px">
        <a class="btn btn--sm btn--ghost" href="#/employee/${currentEmp.id}">${icon('user', 15)}${esc(t('punch.myHistory'))}</a>
      </div>`;
    updateSubmitLabel();
  }

  function updateSubmitLabel() {
    const btn = $('#punch-submit span');
    if (!btn) return;
    const rec = currentEmp ? todayFor(currentEmp) : null;
    btn.textContent = rec && !rec.out_at ? t('punch.submitOut') : t('punch.submitIn');
  }

  function showResult(kind, title, lines) {
    const cls = kind === 'bad' ? 'is-bad' : kind === 'warn' ? 'is-warn' : 'is-ok';
    const ic = kind === 'bad' ? 'x' : kind === 'warn' ? 'warning' : 'check';
    msgEl.innerHTML = `<div class="punch-result ${cls}">
      <div class="pr-icon">${icon(ic, 22)}</div>
      <div><div class="pr-title">${esc(title)}</div>${lines.map((l) => `<div class="pr-line">${l}</div>`).join('')}</div>
    </div>`;
  }

  function showError(key) {
    const map = {
      employee: 'punch.err.employee', pin: 'punch.err.pin', inactive: 'punch.err.inactive',
      kiosk: 'punch.err.kiosk', kioskExpired: 'punch.err.kioskExpired',
    };
    showResult('bad', t(map[key] || 'punch.err.employee'), []);
    if (key === 'employee') { codeEl.classList.add('is-bad'); codeEl.focus(); }
    if (key === 'pin') { pinEl.classList.add('is-bad'); pinEl.focus(); }
    if (key === 'kiosk' || key === 'kioskExpired') kioskEl.classList.add('is-bad');
  }

  function submit() {
    msgEl.innerHTML = '';
    codeEl.classList.remove('is-bad');
    pinEl.classList.remove('is-bad');
    kioskEl.classList.remove('is-bad');

    const emp = employeeByCode(codeEl.value);
    if (!emp) return showError('employee');
    if (!emp.active) return showError('inactive');
    if (String(emp.pin) !== pinEl.value.trim()) return showError('pin');

    let method = 'code';
    const kioskRaw = kioskEl.value.trim();
    if (kioskRaw) {
      const v = verifyToken(kioskRaw, { rotateSeconds: ctx.store.getDB().settings.kiosk_rotate_seconds });
      if (!v.ok) return showError(v.reason === 'expired' ? 'kioskExpired' : 'kiosk');
      method = 'qr';
    }

    const res = ctx.logic.punch(emp, { method });
    lastResult = res;

    if (!res.ok && res.kind === 'already') {
      showResult('warn', t('punch.ok.alreadyOut'), [
        `${t('punch.in')}: <span class="mono">${timeOf(res.record.in_at)}</span> · ${t('punch.out')}: <span class="mono">${timeOf(res.record.out_at)}</span>`,
      ]);
      return;
    }

    if (res.kind === 'in') {
      const lines = [`<span class="mono">${timeOf(res.record.in_at)}</span> · ${esc(method === 'qr' ? t('method.qr') : t('method.code'))}`];
      const late = res.lateMin > 0;
      lines.push(late ? `<span class="chip chip--warn">${esc(t('punch.ok.late', { n: res.lateMin }))}</span>`
                      : `<span class="chip chip--ok">${esc(t('punch.ok.ontime'))}</span>`);
      lines.push(esc(t('punch.ok.again')));
      showResult(late ? 'warn' : 'ok', t('punch.ok.checkin'), lines);
      ctx.toast(`${nameOf(emp)} — ${t('punch.ok.checkin')} ${timeOf(res.record.in_at)}`, 'ok');
    } else {
      showResult('ok', t('punch.ok.checkout'), [
        `<span class="mono">${timeOf(res.record.out_at)}</span> · ${esc(t('punch.ok.worked', { d: fmtDuration(res.workedMin) }))}`,
      ]);
      ctx.toast(`${nameOf(emp)} — ${t('punch.ok.checkout')} ${timeOf(res.record.out_at)}`, 'ok');
    }

    pinEl.value = '';
    kioskEl.value = '';
    renderKioskPill();
    renderEmpCard();
  }

  // keypad writes into the last focused field
  [codeEl, pinEl, kioskEl].forEach((el) => {
    el.addEventListener('focus', () => { activeField = el; });
  });
  $('#keypad').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-key]');
    if (!btn) return;
    const target = activeField || codeEl;
    const k = btn.dataset.key;
    if (k === 'clear') target.value = '';
    else if (k === 'back') target.value = target.value.slice(0, -1);
    else if (target.value.length < (target.maxLength || 10)) target.value += k;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.focus();
  });

  codeEl.addEventListener('input', renderEmpCard);
  kioskEl.addEventListener('input', renderKioskPill);
  $('#punch-form').addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  pinEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });

  const onTick = (e) => {
    tickClock(e.detail.now);
    updateSubmitLabel();
  };
  document.addEventListener('dawam:tick', onTick);
  tickClock();
  renderKioskPill();
  renderEmpCard();
  if (prefilled) codeEl.focus(); else codeEl.focus();

  return () => document.removeEventListener('dawam:tick', onTick);
}
