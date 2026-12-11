// App shell, hash router, live ticker.

import { t, setLang, getLang } from './i18n.js';
import * as store from './store.js';
import * as logic from './logic.js';
import * as report from './report.js';
import * as kioskcode from './kioskcode.js';
import { icon, NAV } from './icons.js';
import { toast } from './ui.js';
import { esc } from './util.js';

import * as punchView from './views/punch.js';
import * as kioskView from './views/kiosk.js';
import * as dashboardView from './views/dashboard.js';
import * as employeeView from './views/employee.js';
import * as peopleView from './views/people.js';
import * as settingsView from './views/settings.js';

const VIEWS = {
  punch: punchView.mount,
  kiosk: kioskView.mount,
  dashboard: dashboardView.mount,
  employee: employeeView.mount,
  people: peopleView.mount,
  settings: settingsView.mount,
};

let cleanup = null;
const app = document.getElementById('app');

const ctx = {
  navigate(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  },
  rerender: () => render(),
  toast,
  store,
  logic,
  report,
  t,
  lang: () => getLang(),
  setLang(l) {
    store.update((d) => { d.settings.lang = l; });
    setLang(l);
    render();
  },
};

function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  const name = parts[0] || 'punch';
  return { name, id: parts[1] || null, query: new URLSearchParams(qs || '') };
}

function shellHTML(active) {
  const nav = NAV.map((n) => {
    const isOn = n.id === active || (active === 'employee' && n.id === 'people');
    return `<a class="nav-item ${isOn ? 'is-active' : ''}" href="${n.href}" data-nav="${n.id}">
      ${icon(n.icon, 19)}<span>${esc(t(n.label))}</span></a>`;
  }).join('');

  const lang = getLang();
  return `
  <div class="shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-mark">${icon('brand', 24)}</div>
        <div>
          <div class="brand-name">${esc(t('app.name'))}</div>
          <div class="brand-sub">${esc(t('app.tagline'))}</div>
        </div>
      </div>
      <nav class="nav">${nav}</nav>
      <div class="sidebar-foot">
        <div class="demo-chip"><span class="dot"></span><span>${esc(t('demo.chip'))}</span></div>
        <div class="lang-switch" role="group" aria-label="Language">
          <button data-lang="ar" class="${lang === 'ar' ? 'is-on' : ''}">${esc(t('lang.ar'))}</button>
          <button data-lang="en" class="${lang === 'en' ? 'is-on' : ''}">${esc(t('lang.en'))}</button>
        </div>
      </div>
    </aside>
    <main class="main"><div class="page" id="view"></div></main>
  </div>`;
}

function render() {
  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.error(e); } }
  cleanup = null;

  const route = parseRoute();
  const name = VIEWS[route.name] ? route.name : 'punch';

  if (name === 'kiosk') {
    app.innerHTML = '';
    cleanup = kioskView.mount(app, route, ctx);
    return;
  }

  app.innerHTML = shellHTML(name);
  app.querySelectorAll('[data-lang]').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.lang !== getLang()) ctx.setLang(b.dataset.lang);
    });
  });
  const view = app.querySelector('#view');
  cleanup = VIEWS[name](view, route, ctx);
  window.scrollTo({ top: 0 });
}

// live ticker for clocks and elapsed times
setInterval(() => {
  document.dispatchEvent(new CustomEvent('dawam:tick', { detail: { now: new Date() } }));
}, 1000);

window.addEventListener('hashchange', render);

// boot
store.load();
setLang(store.getDB().settings.lang);
render();

// test / debug surface
window.__dawam = {
  store, logic, report, kioskcode, ctx,
  navigate: (h) => ctx.navigate(h),
  rerender: render,
  get lang() { return getLang(); },
  t,
};

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('sw failed', e));
  });
}
