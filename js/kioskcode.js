// Kiosk tokens + QR rendering.
//
// A kiosk code is self-verifying so any device can check it without a server:
//   token = <epochSeconds in base36, 6 chars> + <signature, 4 chars>
// The kiosk mints one per rotation cycle; the clock page checks the signature and
// that the token is younger than one cycle plus a short grace window.
// Production: mint tokens server-side into public.kiosk_tokens (see schema.sql) so a
// code cannot be forged by someone who reads the bundle.

import { hashStr } from './util.js';

const SECRET = 'dawam-kiosk-demo-v1';
const GRACE_MS = 20000;

function sig(ts36) {
  return hashStr(`${ts36}|${SECRET}`).toString(36).toUpperCase().padStart(7, '0').slice(0, 4);
}

export function makeToken(now = new Date()) {
  const ts36 = Math.floor(now.getTime() / 1000).toString(36).toUpperCase().padStart(6, '0');
  return ts36 + sig(ts36);
}

export function displayCode(token) {
  return `${token.slice(0, 5)}-${token.slice(5)}`;
}

export function normalize(input) {
  return String(input || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
}

/** -> { ok:true, issuedAt } | { ok:false, reason:'format'|'signature'|'expired' } */
export function verifyToken(input, { rotateSeconds = 30, now = new Date() } = {}) {
  const token = normalize(input);
  if (token.length !== 10) return { ok: false, reason: 'format' };
  const ts36 = token.slice(0, 6);
  const signature = token.slice(6);
  if (sig(ts36) !== signature) return { ok: false, reason: 'signature' };
  const issuedAt = parseInt(ts36, 36) * 1000;
  if (!Number.isFinite(issuedAt)) return { ok: false, reason: 'format' };
  const age = now.getTime() - issuedAt;
  if (age > rotateSeconds * 1000 + GRACE_MS) return { ok: false, reason: 'expired', issuedAt };
  if (age < -120000) return { ok: false, reason: 'expired', issuedAt };
  return { ok: true, issuedAt };
}

/** Draw a QR for `text` into a canvas, sized to `px` CSS pixels. */
export function drawQR(canvas, text, px = 300) {
  if (typeof window.qrcode !== 'function') {
    throw new Error('qrcode library missing');
  }
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 2;
  const total = count + quiet * 2;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(px * dpr);
  canvas.height = Math.round(px * dpr);
  canvas.style.width = px + 'px';
  canvas.style.height = px + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, px, px);
  const cell = px / total;
  ctx.fillStyle = '#0B1220';
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        const x = (c + quiet) * cell;
        const y = (r + quiet) * cell;
        ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(cell), Math.ceil(cell));
      }
    }
  }
  return { modules: count, text };
}

export function punchUrl(token) {
  const base = location.href.split('#')[0];
  return `${base}#/punch?k=${token}`;
}
