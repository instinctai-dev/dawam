// Kiosk screen: a shared display that mints a rotating QR code.

import { t, getLang } from '../i18n.js';
import { esc, timeOf, longDate } from '../util.js';
import { icon } from '../icons.js';
import { nameOf, avatar } from '../components.js';
import { makeToken, displayCode, drawQR, punchUrl } from '../kioskcode.js';

export function mount(root, route, ctx) {
  const lang = getLang();
  const db = ctx.store.getDB();
  const period = Math.max(5, Number(db.settings.kiosk_rotate_seconds) || 30) * 1000;

  root.innerHTML = `
    <div class="kiosk">
      <div class="kiosk-head">
        <div class="kiosk-brand">
          <div class="brand-mark">${icon('brand', 24)}</div>
          <div>
            <div class="brand-name">${esc(t('app.name'))}</div>
            <div class="brand-sub">${esc(t('kiosk.title'))}</div>
          </div>
        </div>
        <div class="kiosk-actions">
          <button class="btn btn--sm" id="k-full">${icon('expand', 15)}${esc(t('kiosk.fullscreen'))}</button>
          <button class="btn btn--sm" id="k-exit">${icon('back', 15)}${esc(t('kiosk.exitKiosk'))}</button>
        </div>
      </div>

      <div class="kiosk-main">
        <div class="qr-frame">
          <span class="qr-corner tl"></span><span class="qr-corner tr"></span>
          <span class="qr-corner bl"></span><span class="qr-corner br"></span>
          <canvas id="k-qr" width="300" height="300"></canvas>
        </div>
        <div class="kiosk-code mono" id="k-code">·····-·····</div>
        <div class="kiosk-hint">${esc(t('kiosk.scan'))} · ${esc(t('kiosk.orType'))}</div>
        <div class="row" style="gap:10px;color:#9FAAC4;font-size:13px">
          <svg class="ring" width="34" height="34" viewBox="0 0 34 34">
            <circle class="bg" cx="17" cy="17" r="14"></circle>
            <circle class="fg" cx="17" cy="17" r="14" stroke-dasharray="87.96" stroke-dashoffset="0" id="k-ring"></circle>
          </svg>
          <span id="k-rotate">${esc(t('kiosk.rotate', { s: Math.round(period / 1000) }))}</span>
        </div>
      </div>

      <div class="kiosk-side">
        <div>
          <div class="kiosk-clock" id="k-clock">--:--</div>
          <div class="kiosk-date" id="k-date">${esc(longDate(new Date(), lang))}</div>
        </div>
        <div class="kiosk-panel">
          <h3>${esc(t('kiosk.presentNow'))}</h3>
          <div style="font-family:var(--mono);font-size:38px;font-weight:600" id="k-present">0</div>
        </div>
        <div class="kiosk-panel">
          <h3>${esc(t('kiosk.recent'))}</h3>
          <div class="kiosk-feed" id="k-feed"></div>
        </div>
      </div>
    </div>`;

  const qrCanvas = root.querySelector('#k-qr');
  const codeEl = root.querySelector('#k-code');
  const ringEl = root.querySelector('#k-ring');
  const rotateEl = root.querySelector('#k-rotate');
  const clockEl = root.querySelector('#k-clock');
  const dateEl = root.querySelector('#k-date');
  const presentEl = root.querySelector('#k-present');
  const feedEl = root.querySelector('#k-feed');
  const C = 2 * Math.PI * 14;

  let cycleStart = Math.floor(Date.now() / period) * period;
  let token = '';

  function mint(cycle) {
    token = makeToken(new Date(cycle));
    codeEl.textContent = displayCode(token);
    try {
      drawQR(qrCanvas, punchUrl(token), 300);
    } catch (e) {
      console.error('QR draw failed', e);
    }
  }

  function renderFeed() {
    const rows = ctx.logic.lastPunches(6);
    if (!rows.length) {
      feedEl.innerHTML = `<div class="small" style="color:#9FAAC4">${esc(t('kiosk.noRecent'))}</div>`;
      return;
    }
    feedEl.innerHTML = rows.map((r) => `
      <div class="feed-row">
        ${avatar(r.emp, 26)}
        <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:150px">${esc(nameOf(r.emp))}</span>
        <span class="chip ${r.kind === 'in' ? 'chip--ok' : 'chip--brand'}" style="height:20px;font-size:11px">${esc(r.kind === 'in' ? t('kiosk.enter') : t('kiosk.exit'))}</span>
        <span class="t">${esc(timeOf(r.at))}</span>
      </div>`).join('');
  }

  function tick() {
    const now = Date.now();
    const thisCycle = Math.floor(now / period) * period;
    if (thisCycle !== cycleStart) {
      cycleStart = thisCycle;
      mint(cycleStart);
    }
    const remain = Math.max(0, period - (now - cycleStart));
    const secs = Math.ceil(remain / 1000);
    rotateEl.textContent = t('kiosk.rotate', { s: secs });
    ringEl.setAttribute('stroke-dashoffset', String(C * (1 - remain / period)));

    const d = new Date(now);
    clockEl.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    dateEl.textContent = longDate(d, lang);
  }

  function tickSlow() {
    presentEl.textContent = String(ctx.logic.whoIsIn(new Date()).length);
    renderFeed();
  }

  mint(cycleStart);
  tick();
  tickSlow();
  const fast = setInterval(tick, 250);
  const slow = setInterval(tickSlow, 5000);

  root.querySelector('#k-full').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.();
  });
  root.querySelector('#k-exit').addEventListener('click', () => ctx.navigate('#/punch'));

  return () => { clearInterval(fast); clearInterval(slow); };
}
