// app.js — เมนู, routing (hash), โครงหน้า, แถบสถานะซิงก์, เริ่มต้นแอป

import { openDB, loadSettings, getSetting, getDeviceMeta, requestPersistence } from './db.js';
import { initI18n, setLang, detectLang, getLang, t, applyI18n } from './i18n.js';
import { applyPrefs, changeSetting, effectiveTheme } from './prefs.js';
import { seedCategoriesIfNeeded } from './seed.js';
import { registerSW } from './pwa.js';
import { fmtDateTime } from './format.js';
import { h, openSheet, toast, emptyState, skeleton } from './ui.js';

// ───────────── เมนู (UI-DESIGN ข้อ 1.1) ─────────────
// module = ชื่อไฟล์ใน js/modules/ (null = ยังไม่ทำ → แสดงหน้าแนะนำ)
export const ROUTES = [
  { path: '/', key: 'dashboard', icon: '🏠', group: 'main', module: null },
  { path: '/transactions', key: 'transactions', icon: '📋', group: 'main', module: null },
  { path: '/accounts', key: 'accounts', icon: '🏦', group: 'money', module: null },
  { path: '/debts', key: 'debts', icon: '💳', group: 'money', module: null },
  { path: '/budgets', key: 'budgets', icon: '🎯', group: 'plan', module: null },
  { path: '/savings', key: 'savings', icon: '🐷', group: 'plan', module: null },
  { path: '/subscriptions', key: 'subscriptions', icon: '🔁', group: 'plan', module: null },
  { path: '/payroll', key: 'payroll', icon: '💼', group: 'income', module: null },
  { path: '/tax', key: 'tax', icon: '🧾', group: 'income', module: null },
  { path: '/reports', key: 'reports', icon: '📊', group: 'data', module: null },
  { path: '/categories', key: 'categories', icon: '🏷️', group: 'data', module: null },
  { path: '/sync', key: 'sync', icon: '☁️', group: 'system', module: null },
  { path: '/settings', key: 'settings', icon: '⚙️', group: 'system', module: 'settings' },
];
const GROUPS = ['main', 'money', 'plan', 'income', 'data', 'system'];
const BOTTOM_KEYS = ['dashboard', 'transactions', 'debts'];

const $ = (id) => document.getElementById(id);
let view;
let cleanup = null;
let renderToken = 0;

// ───────────── สถานะซิงก์บนแถบด้านบน (UI-DESIGN ข้อ 3.5) ─────────────
const SYNC_STATES = {
  synced: { icon: '✓', cls: 'ok' },
  syncing: { icon: '⟳', cls: 'busy' },
  offline: { icon: '⊘', cls: 'warn' },
  error: { icon: '!', cls: 'bad' },
  notConnected: { icon: '☁', cls: 'idle' },
  conflict: { icon: '⚠', cls: 'warn' },
  stale: { icon: '⚠', cls: 'warn' },
};
let syncState = { state: 'notConnected', pending: 0, n: 0, days: 0, lastSyncAt: null };

/** ขั้นถัดไปโมดูลซิงก์จะเรียกฟังก์ชันนี้ — ตอนนี้ยังไม่เชื่อมจริง */
export function setSyncStatus(state, extra = {}) {
  syncState = { ...syncState, ...extra, state };
  renderSyncChip();
}
function effectiveSyncState() {
  if (!navigator.onLine && syncState.state !== 'error') return 'offline';
  return syncState.state;
}
function syncLabel(state) {
  return t(`sync.${state}`, { n: state === 'offline' ? syncState.pending : syncState.n, d: syncState.days });
}
function renderSyncChip() {
  const chip = $('sync-chip');
  if (!chip) return;
  const state = effectiveSyncState();
  const def = SYNC_STATES[state];
  chip.dataset.state = state;
  chip.className = `sync-chip sync-${def.cls}`;
  chip.querySelector('.sync-ico').textContent = def.icon;
  chip.querySelector('.sync-text').textContent = syncLabel(state);
  chip.setAttribute('aria-label', `${t('sync.panel.title')}: ${syncLabel(state)}`);
}
function openSyncPanel() {
  const state = effectiveSyncState();
  const meta = syncState;
  const lines = [h('p', { class: 'sync-panel-state' }, `${SYNC_STATES[state].icon} ${syncLabel(state)}`)];
  lines.push(h('p', { class: 'muted' }, meta.lastSyncAt ? t('sync.panel.last', { time: fmtDateTime(meta.lastSyncAt) }) : t('sync.panel.never')));
  if (meta.pending) lines.push(h('p', { class: 'muted' }, t('sync.panel.pending', { n: meta.pending })));
  if (state === 'notConnected') lines.push(h('p', {}, t('sync.panel.notConnectedHelp')));
  const s = openSheet({ title: t('sync.panel.title'), content: h('div', {}, ...lines, h('div', { class: 'sheet-actions' },
    h('a', { class: 'btn btn-primary', href: '#/sync', onclick: () => s.close() }, t('sync.panel.open')))) });
}

// ───────────── โครงหน้า / เมนู ─────────────
function routeFor(path) { return ROUTES.find((r) => r.path === path) || null; }
function navLink(r, cls = 'nav-link') {
  return h('a', { class: cls, href: `#${r.path}`, 'data-path': r.path, title: t(`nav.${r.key}`) },
    h('span', { class: 'nav-icon', 'aria-hidden': 'true' }, r.icon),
    h('span', { class: 'nav-label' }, t(`nav.${r.key}`)));
}

function buildNav() {
  const side = $('side-nav');
  side.replaceChildren();
  for (const g of GROUPS) {
    side.append(h('div', { class: 'nav-group-title' }, t(`nav.group.${g}`)));
    ROUTES.filter((r) => r.group === g).forEach((r) => side.append(navLink(r)));
  }

  const bottom = $('bottom-nav');
  bottom.replaceChildren();
  const item = (key) => {
    const r = ROUTES.find((x) => x.key === key);
    return h('a', { class: 'bn-item', href: `#${r.path}`, 'data-path': r.path },
      h('span', { class: 'bn-icon', 'aria-hidden': 'true' }, r.icon), h('span', { class: 'bn-label' }, t(`nav.${key}`)));
  };
  bottom.append(
    item('dashboard'), item('transactions'),
    h('button', { class: 'bn-fab', type: 'button', 'aria-label': t('add.title'), onclick: openQuickAdd }, '＋'),
    item('debts'),
    h('button', { class: 'bn-item bn-more', type: 'button', onclick: openMore },
      h('span', { class: 'bn-icon', 'aria-hidden': 'true' }, '☰'), h('span', { class: 'bn-label' }, t('nav.more'))),
  );
  updateNavActive();
}

function updateNavActive() {
  const path = currentPath();
  document.querySelectorAll('[data-path]').forEach((a) => {
    if (a.dataset.path === path) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const moreActive = !BOTTOM_KEYS.some((k) => ROUTES.find((r) => r.key === k).path === path);
  document.querySelector('.bn-more')?.classList.toggle('is-active', moreActive);
}

function openMore() {
  const items = ROUTES.filter((r) => !BOTTOM_KEYS.includes(r.key));
  const s = openSheet({
    title: t('nav.more'),
    content: h('div', { class: 'tile-grid' }, items.map((r) => h('a', {
      class: 'tile', href: `#${r.path}`, onclick: () => s.close(),
    }, h('span', { class: 'tile-icon', 'aria-hidden': 'true' }, r.icon), h('span', {}, t(`nav.${r.key}`))))),
  });
}

function openQuickAdd() {
  const choices = [['expense', '➖', 'add.expense'], ['income', '➕', 'add.income'], ['transfer', '⇄', 'add.transfer']];
  const s = openSheet({
    title: t('add.title'),
    content: h('div', {},
      h('div', { class: 'quickadd-grid' }, choices.map(([kind, icon, key]) => h('button', {
        type: 'button', class: `quickadd quickadd-${kind}`,
        onclick: () => { s.close(); toast(t('add.soon')); },
      }, h('span', { class: 'quickadd-icon', 'aria-hidden': 'true' }, icon), h('span', {}, t(key)))))),
  });
}

// ───────────── Routing ─────────────
function currentPath() {
  const p = location.hash.replace(/^#/, '').split('?')[0];
  return p || '/';
}

function placeholderPage(route) {
  const name = t(`nav.${route.key}`);
  const wrap = h('div', { class: 'page' },
    emptyState({
      icon: route.icon, title: t('placeholder.title'),
      text: `${t('placeholder.body', { name })} ${t(`hint.${route.key}`)}`,
      actionLabel: route.key === 'settings' ? null : t('placeholder.goSettings'), href: '#/settings',
    }));
  return wrap;
}

async function renderRoute() {
  const route = routeFor(currentPath());
  if (!route) { location.replace('#/'); return; }
  const token = ++renderToken;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  $('page-title').textContent = t(`nav.${route.key}`);
  document.title = `${t(`nav.${route.key}`)} · ${t('app.name')}`;
  updateNavActive();
  view.replaceChildren(skeleton(3));
  try {
    if (route.module) {
      const mod = await import(`./modules/${route.module}.js`);
      if (token !== renderToken) return;
      view.replaceChildren();
      const out = await mod.render(view, { route });
      if (token !== renderToken) { if (typeof out === 'function') out(); return; }
      cleanup = typeof out === 'function' ? out : (mod.cleanup || null);
    } else {
      view.replaceChildren(placeholderPage(route));
    }
  } catch (err) {
    console.error(err);
    if (token !== renderToken) return;
    view.replaceChildren(emptyState({ icon: '⚠️', title: t('common.error'), text: String(err.message || err) }));
  }
  window.scrollTo(0, 0);
}

// ───────────── แถบบน: ภาษา / ธีม ─────────────
function updateChrome() {
  document.querySelectorAll('#lang-switch [data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === getLang())));
  const dark = effectiveTheme() === 'dark';
  const btn = $('theme-btn');
  btn.textContent = dark ? '☀️' : '🌙';
  btn.setAttribute('aria-label', t('top.themeToggle'));
  btn.setAttribute('title', t('top.themeToggle'));
  applyI18n();
  buildNav();
  renderSyncChip();
}

function showUpdateBanner(apply) {
  const banner = $('update-banner');
  banner.replaceChildren(
    h('span', {}, `🔄 ${t('update.available')}`),
    h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: apply }, t('update.apply')));
  banner.hidden = false;
}

function wireChrome() {
  $('lang-switch').addEventListener('click', (e) => {
    const b = e.target.closest('[data-lang]');
    if (b && b.dataset.lang !== getLang()) changeSetting('language', b.dataset.lang);
  });
  $('theme-btn').addEventListener('click', () => changeSetting('theme', effectiveTheme() === 'dark' ? 'light' : 'dark'));
  $('sync-chip').addEventListener('click', openSyncPanel);
  document.querySelectorAll('[data-quickadd]').forEach((b) => b.addEventListener('click', () => toast(t('add.soon'))));
  window.addEventListener('hashchange', renderRoute);
  window.addEventListener('online', renderSyncChip);
  window.addEventListener('offline', renderSyncChip);
  window.addEventListener('pf:prefs', () => { updateChrome(); renderRoute(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyPrefs(); updateChrome(); });
}

function fatal(err) {
  console.error(err);
  const box = document.getElementById('view') || document.body;
  box.replaceChildren(h('div', { class: 'empty-state card' },
    h('div', { class: 'empty-icon' }, '⚠️'),
    h('h2', { class: 'empty-title' }, 'เปิดแอปไม่สำเร็จ / Could not start the app'),
    h('p', { class: 'empty-text' }, 'เบราว์เซอร์อาจปิดการเก็บข้อมูล (เช่น โหมดส่วนตัว) / The browser may block local storage (e.g. private mode).'),
    h('p', { class: 'muted' }, String(err && err.message ? err.message : err))));
}

// ───────────── เริ่มแอป ─────────────
async function boot() {
  view = $('view');
  try {
    await initI18n(detectLang());          // ข้อความพร้อมก่อน แม้ฐานข้อมูลมีปัญหา
    wireChrome();
    updateChrome();
    await openDB();
    await loadSettings();
    const savedLang = getSetting('language');
    if (savedLang && savedLang !== getLang()) await setLang(savedLang, { silent: true });
    applyPrefs();
    await seedCategoriesIfNeeded();
    requestPersistence().catch(() => {});
    const meta = await getDeviceMeta();
    syncState.pending = meta.pendingCount || 0;
    syncState.lastSyncAt = meta.lastSyncAt || null;
    updateChrome();
    if (!location.hash) location.replace('#/');
    await renderRoute();
    registerSW(showUpdateBanner).catch((e) => console.warn('SW register failed', e));
  } catch (err) {
    fatal(err);
  }
}

boot();
