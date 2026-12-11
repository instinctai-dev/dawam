// Toast + modal helpers shared by views.

import { esc } from './util.js';
import { icon } from './icons.js';
import { t } from './i18n.js';

export function toast(message, tone = '') {
  const root = document.getElementById('toast-root');
  const el = document.createElement('div');
  el.className = `toast ${tone ? 'is-' + tone : ''}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity .25s ease, transform .25s ease';
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 260);
  }, 2600);
}

let modalEl = null;

/**
 * openModal({ title, body, footer, onMount }) -> { close }
 * body/footer are HTML strings. onMount(root, api) runs after insertion.
 */
export function openModal({ title, body, footer = '', onMount, size }) {
  closeModal();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" ${size ? `style="width:min(${size}px,100%)"` : ''}>
      <div class="modal-head">
        <h2 class="card-title">${esc(title)}</h2>
        <button class="icon-btn" data-close aria-label="${esc(t('common.close'))}">${icon('x', 16)}</button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  document.getElementById('modal-root').appendChild(backdrop);
  modalEl = backdrop;

  const api = {
    close: closeModal,
    root: backdrop,
    el: (sel) => backdrop.querySelector(sel),
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target.closest('[data-close]')) closeModal();
  });
  const onKey = (e) => { if (e.key === 'Escape') closeModal(); };
  document.addEventListener('keydown', onKey);
  backdrop._onKey = onKey;

  if (onMount) onMount(backdrop, api);
  const first = backdrop.querySelector('input,select,textarea');
  if (first) setTimeout(() => first.focus(), 30);
  return api;
}

export function closeModal() {
  if (!modalEl) return;
  if (modalEl._onKey) document.removeEventListener('keydown', modalEl._onKey);
  modalEl.remove();
  modalEl = null;
}

export function confirmDialog({ title, message, confirmLabel, danger = true, onConfirm }) {
  return openModal({
    title,
    body: `<p style="font-size:14px;color:#3B475F;line-height:1.7">${esc(message)}</p>`,
    footer: `
      <button class="btn btn--ghost" data-close>${esc(t('common.cancel'))}</button>
      <button class="btn ${danger ? 'btn--danger' : 'btn--primary'}" data-confirm>${esc(confirmLabel || t('common.confirm'))}</button>`,
    onMount(root, api) {
      root.querySelector('[data-confirm]').addEventListener('click', () => {
        api.close();
        onConfirm && onConfirm();
      });
    },
  });
}
