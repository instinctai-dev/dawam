// Settings: company, rules, kiosk, language, data.

import { t, getLang, setLang } from '../i18n.js';
import { esc } from '../util.js';
import { icon } from '../icons.js';
import { confirmDialog } from '../ui.js';
import { getDB } from '../store.js';

export function mount(root, route, ctx) {
  const lang = getLang();
  const db = getDB();
  const s = db.settings;

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">${esc(t('set.title'))}</h1>
        <p class="page-sub">${esc(t('set.sub'))}</p>
      </div>
    </div>

    <div class="grid-2">
      <section class="card">
        <div class="card-head"><div class="card-title">${esc(t('set.company'))}</div><span class="chip chip--ghost">${icon('building', 14)}</span></div>
        <div class="card-body stack">
          <div class="field"><label>${esc(t('set.companyAr'))}</label><input class="input" id="c-ar" value="${esc(s.company_ar)}"></div>
          <div class="field"><label>${esc(t('set.companyEn'))}</label><input class="input" id="c-en" value="${esc(s.company_en)}" dir="ltr"></div>
          <div><button class="btn btn--primary" id="c-save">${icon('check', 16)}${esc(t('common.save'))}</button></div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div class="card-title">${esc(t('set.rules'))}</div><span class="chip chip--ghost">${icon('clock', 14)}</span></div>
        <div class="card-body stack">
          <div class="form-grid">
            <div class="field"><label>${esc(t('set.grace'))}</label><input class="input mono" id="r-grace" type="number" min="0" max="120" value="${s.grace_minutes}"></div>
            <div class="field"><label>${esc(t('set.workday'))}</label><input class="input mono" id="r-hours" type="number" min="1" max="24" step="0.5" value="${s.workday_hours}"></div>
          </div>
          <div class="field"><label>${esc(t('set.workdays'))}</label>
            <div class="row" style="gap:6px">${[0, 1, 2, 3, 4, 5, 6].map((d) => `
              <label class="check" style="border:1.5px solid var(--line);border-radius:10px;padding:6px 10px">
                <input type="checkbox" class="wd" value="${d}" ${s.workdays.includes(d) ? 'checked' : ''}> ${esc(t('dayShort.' + d))}
              </label>`).join('')}</div>
          </div>
          <div><button class="btn btn--primary" id="r-save">${icon('check', 16)}${esc(t('common.save'))}</button></div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div class="card-title">${esc(t('set.kiosk'))}</div><span class="chip chip--ghost">${icon('qr', 14)}</span></div>
        <div class="card-body stack">
          <div class="field"><label>${esc(t('set.kioskRotate'))}</label>
            <input class="input mono" id="k-rotate" type="number" min="10" max="300" step="5" value="${s.kiosk_rotate_seconds}"></div>
          <p class="small muted">${esc(t('set.kioskNote'))}</p>
          <div class="row">
            <button class="btn btn--primary" id="k-save">${icon('check', 16)}${esc(t('common.save'))}</button>
            <a class="btn btn--ghost" href="#/kiosk">${icon('external', 16)}${esc(t('punch.openKiosk'))}</a>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div class="card-title">${esc(t('set.lang'))}</div><span class="chip chip--ghost">${icon('settings', 14)}</span></div>
        <div class="card-body stack">
          <div class="segmented" id="lang-seg">
            <button data-setlang="ar" class="${lang === 'ar' ? 'is-on' : ''}">${esc(t('lang.ar'))}</button>
            <button data-setlang="en" class="${lang === 'en' ? 'is-on' : ''}">${esc(t('lang.en'))}</button>
          </div>
          <p class="small muted">${esc(t('set.aboutText'))}</p>
        </div>
      </section>

      <section class="card" style="grid-column:1/-1">
        <div class="card-head"><div class="card-title">${esc(t('set.data'))}</div><span class="chip chip--ghost">${icon('shield', 14)}</span></div>
        <div class="card-body stack">
          <p class="small muted" style="max-width:70ch">${esc(t('set.dataNote'))}</p>
          <div class="row">
            <button class="btn btn--ghost" id="d-json">${icon('download', 16)}${esc(t('set.exportJson'))}</button>
            <button class="btn btn--danger" id="d-reset">${icon('refresh', 16)}${esc(t('set.reset'))}</button>
          </div>
        </div>
      </section>
    </div>`;

  const $ = (sel) => root.querySelector(sel);

  $('#c-save').addEventListener('click', () => {
    ctx.store.update((d) => {
      d.settings.company_ar = $('#c-ar').value.trim() || d.settings.company_ar;
      d.settings.company_en = $('#c-en').value.trim() || d.settings.company_en;
    });
    ctx.toast(t('common.saved'), 'ok');
  });

  $('#r-save').addEventListener('click', () => {
    const days = Array.from(root.querySelectorAll('.wd:checked')).map((i) => Number(i.value));
    ctx.store.update((d) => {
      d.settings.grace_minutes = Number($('#r-grace').value) || 0;
      d.settings.workday_hours = Number($('#r-hours').value) || 8;
      d.settings.workdays = days.length ? days : d.settings.workdays;
    });
    ctx.toast(t('common.saved'), 'ok');
  });

  $('#k-save').addEventListener('click', () => {
    const v = Math.min(300, Math.max(10, Number($('#k-rotate').value) || 30));
    ctx.store.update((d) => { d.settings.kiosk_rotate_seconds = v; });
    ctx.toast(t('common.saved'), 'ok');
  });

  root.querySelectorAll('[data-setlang]').forEach((b) => {
    b.addEventListener('click', () => ctx.setLang(b.dataset.setlang));
  });

  $('#d-json').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(getDB(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dawam-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  });

  $('#d-reset').addEventListener('click', () => {
    confirmDialog({
      title: t('set.reset'),
      message: t('set.resetConfirm'),
      confirmLabel: t('set.reset'),
      onConfirm() {
        ctx.store.resetDemo();
        setLang(ctx.store.getDB().settings.lang);
        ctx.rerender();
        ctx.toast(t('set.resetDone'), 'ok');
      },
    });
  });

  return () => {};
}
