// ui.js — ตัวช่วย DOM กลาง: h(), toast, sheet/dialog, confirm, ช่องกรอกเงิน, empty state, skeleton
// ไม่ใช้ innerHTML กับข้อความจากผู้ใช้ (กัน XSS) — สร้าง element ด้วย h() เท่านั้น

import { t } from './i18n.js';
import { money, parseMoney } from './format.js';

/** h('div', { class: 'card', onclick: fn, dataset: {x: 1} }, 'text', childNode, [..]) */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  const add = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  children.forEach(add);
  return el;
}

// ───────────── Toast ─────────────
export function toast(message, { actionLabel = null, onAction = null, ms = 5000, kind = 'info' } = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = h('div', { class: `toast toast-${kind}`, role: 'status' }, h('span', { class: 'toast-msg' }, message));
  let timer;
  const close = () => { clearTimeout(timer); el.remove(); };
  if (actionLabel && onAction) {
    el.append(h('button', { class: 'btn btn-ghost btn-sm toast-action', type: 'button', onclick: () => { close(); onAction(); } }, actionLabel));
  }
  root.append(el);
  timer = setTimeout(close, ms);
  return close;
}

// ───────────── Sheet (มือถือ = แผ่นล่าง, คอมพิวเตอร์ = dialog กลางจอ) ─────────────
export function openSheet({ title = '', content = null, onClose = null, wide = false } = {}) {
  const root = document.getElementById('overlay-root');
  const prevFocus = document.activeElement;
  const body = h('div', { class: 'sheet-body' }, content);
  const closeBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('common.close') }, '✕');
  const sheet = h('div', { class: `sheet${wide ? ' sheet-wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet-head' }, h('h2', { class: 'sheet-title' }, title), closeBtn),
    body);
  const overlay = h('div', { class: 'overlay' }, sheet);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    overlay.remove();
    if (!root.children.length) document.body.classList.remove('has-overlay');
    if (prevFocus && prevFocus.focus) prevFocus.focus();
    if (onClose) onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey);
  root.append(overlay);
  document.body.classList.add('has-overlay');
  const focusable = sheet.querySelector('input, select, textarea, button:not(.icon-btn), a[href]') || closeBtn;
  focusable.focus();
  return { close, body, sheet };
}

/** ถามยืนยัน → Promise<boolean> */
export function confirmDialog({ title, message, confirmLabel = null, danger = false } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const answer = (v) => { answered = true; s.close(); resolve(v); };
    const content = h('div', {},
      h('p', {}, message),
      h('div', { class: 'sheet-actions' },
        h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => answer(false) }, t('common.cancel')),
        h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, type: 'button', onclick: () => answer(true) }, confirmLabel || t('common.confirm'))));
    const s = openSheet({ title, content, onClose: () => { if (!answered) resolve(false); } });
  });
}

// ───────────── ช่องกรอกเงินกลาง (R0: ทศนิยมไม่เกิน 2 ตำแหน่ง, จัดรูปแบบเมื่อออกจากช่อง) ─────────────
/** const f = moneyInput({ value: 125000, onChange }); f.el → ใส่ใน DOM · f.value → สตางค์ (หรือ null) */
export function moneyInput({ value = null, id = null, name = null, allowNegative = false, required = false, onChange = null, ariaLabel = null } = {}) {
  const input = h('input', {
    type: 'text', inputmode: allowNegative ? 'text' : 'decimal', autocomplete: 'off', class: 'input input-money', id, name,
    placeholder: '0.00', required, 'aria-label': ariaLabel,
  });
  if (value != null) input.value = money(value);

  const sanitize = () => {
    let v = input.value.replace(allowNegative ? /[^\d.\-]/g : /[^\d.]/g, '');
    const neg = allowNegative && v.startsWith('-') ? '-' : '';
    v = v.replace(/-/g, '');
    const dot = v.indexOf('.');
    if (dot >= 0) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, '').slice(0, 2);
    v = neg + v;
    if (v !== input.value) input.value = v;
  };
  input.addEventListener('input', () => { sanitize(); if (onChange) onChange(api.value); });
  input.addEventListener('focus', () => { input.value = input.value.replace(/,/g, ''); input.select(); });
  input.addEventListener('blur', () => {
    const s = parseMoney(input.value, { allowNegative });
    input.value = s == null ? '' : money(s);
    if (onChange) onChange(s);
  });

  const api = {
    el: input,
    get value() { return parseMoney(input.value, { allowNegative }); },
    set value(v) { input.value = v == null ? '' : money(v); },
  };
  return api;
}

// ───────────── ส่วนประกอบหน้าจอ ─────────────
/** หน้าที่ยังไม่มีข้อมูล: ข้อความแนะนำ + (ปุ่ม) แทนกราฟว่าง */
export function emptyState({ icon = '📭', title, text = '', actionLabel = null, onAction = null, href = null } = {}) {
  const children = [h('div', { class: 'empty-icon', 'aria-hidden': 'true' }, icon), h('h2', { class: 'empty-title' }, title)];
  if (text) children.push(h('p', { class: 'empty-text' }, text));
  if (actionLabel && href) children.push(h('a', { class: 'btn btn-primary', href }, actionLabel));
  else if (actionLabel && onAction) children.push(h('button', { class: 'btn btn-primary', type: 'button', onclick: onAction }, actionLabel));
  return h('div', { class: 'empty-state card' }, ...children);
}

/** skeleton loading ระหว่างโหลดหน้า */
export function skeleton(rows = 3) {
  return h('div', { class: 'skeleton-wrap', 'aria-busy': 'true', 'aria-label': t('common.loading') },
    h('div', { class: 'skeleton skeleton-title' }),
    ...Array.from({ length: rows }, () => h('div', { class: 'skeleton skeleton-card' })));
}

/** ปุ่มกลุ่มเลือก 1 ค่า (segmented control) */
export function segmented({ options, value, onChange, ariaLabel }) {
  const wrap = h('div', { class: 'seg', role: 'group', 'aria-label': ariaLabel });
  const render = (v) => {
    wrap.replaceChildren(...options.map((o) => h('button', {
      type: 'button', class: 'seg-btn', 'aria-pressed': String(o.value === v),
      onclick: () => { if (o.value !== v) { render(o.value); onChange(o.value); } },
    }, o.label)));
  };
  render(value);
  return wrap;
}

/** เรียกไฟล์ดาวน์โหลดจากข้อความ */
export function downloadText(filename, text, mime = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
