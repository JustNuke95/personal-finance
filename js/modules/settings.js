// settings.js — หน้าตั้งค่า (R1) + Export/Import JSON + ตรวจความถูกต้อง/ขอเก็บข้อมูลถาวร (R14)

import {
  getSetting, getDeviceMeta, updateDeviceMeta, batch, ids, list, exportAll, importData, validateImport,
  persistenceStatus, requestPersistence, checkIntegrity, SCHEMA_VERSION, getDeviceId,
} from '../db.js';
import { t } from '../i18n.js';
import { changeSetting } from '../prefs.js';
import { fmtDate, fmtDateTime, fmtRate, parseRateE6, todayTH } from '../format.js';
import { h, toast, openSheet, confirmDialog, segmented, downloadText } from '../ui.js';
import { getSwVersion } from '../pwa.js';

const COMMON_CURRENCIES = ['USD', 'EUR', 'JPY', 'GBP', 'CNY', 'SGD', 'HKD', 'AUD', 'KRW', 'CHF'];

const card = (titleKey, ...children) => h('section', { class: 'card settings-card' }, h('h2', { class: 'card-title' }, t(titleKey)), ...children);
function field(labelKey, control, hintKey = null, hintParams) {
  const id = control.id || null;
  return h('div', { class: 'field' },
    h('label', { class: 'label', for: id }, t(labelKey)),
    control,
    hintKey ? h('p', { class: 'hint' }, t(hintKey, hintParams)) : null);
}
const saved = () => toast(t('settings.saved'), { ms: 1800 });

// ───────────── ทั่วไป ─────────────
function generalCard(lang) {
  const era = getSetting('calendarEra', 'BE');
  const theme = getSetting('theme', 'system');
  const startDay = getSetting('monthStartDay', 1);

  const langSeg = segmented({
    ariaLabel: t('settings.language'), value: lang,
    options: [{ value: 'th', label: 'ไทย' }, { value: 'en', label: 'English' }],
    onChange: (v) => changeSetting('language', v),
  });
  const eraSeg = segmented({
    ariaLabel: t('settings.era'), value: era,
    options: [{ value: 'BE', label: t('settings.era.BE') }, { value: 'CE', label: t('settings.era.CE') }],
    onChange: async (v) => { await changeSetting('calendarEra', v); },
  });
  const themeSeg = segmented({
    ariaLabel: t('settings.theme'), value: theme,
    options: [{ value: 'system', label: t('theme.system') }, { value: 'light', label: t('theme.light') }, { value: 'dark', label: t('theme.dark') }],
    onChange: (v) => changeSetting('theme', v),
  });

  const day = h('input', { id: 'set-startday', class: 'input input-num', type: 'number', min: 1, max: 31, step: 1, inputmode: 'numeric', value: startDay });
  day.addEventListener('change', async () => {
    const n = Number(day.value);
    if (!Number.isInteger(n) || n < 1 || n > 31) { day.value = getSetting('monthStartDay', 1); toast(t('settings.dayInvalid'), { kind: 'error' }); return; }
    await changeSetting('monthStartDay', n);
    saved();
  });

  return card('settings.general',
    field('settings.language', langSeg),
    field('settings.era', eraSeg, 'settings.eraHint'),
    field('settings.theme', themeSeg),
    field('settings.baseCurrency', h('div', { class: 'static-value', id: 'set-base' }, 'THB'), 'settings.baseCurrencyHint'),
    field('settings.monthStartDay', day, 'settings.monthStartDayHint'));
}

async function deviceCard() {
  const meta = await getDeviceMeta();
  const name = h('input', { id: 'set-device', class: 'input', type: 'text', maxlength: 40, value: meta.deviceName || '' });
  name.addEventListener('change', async () => {
    const v = name.value.trim();
    if (!v) { name.value = (await getDeviceMeta()).deviceName; return; }
    await updateDeviceMeta({ deviceName: v });
    saved();
  });
  return card('settings.device', field('settings.deviceName', name, 'settings.deviceNameHint'));
}

// ───────────── อัตราแลกเปลี่ยน ─────────────
async function fxCard() {
  const listBox = h('div', { class: 'fx-list' });
  const cur = h('input', { id: 'fx-cur', class: 'input input-code', type: 'text', maxlength: 3, list: 'fx-currencies', autocapitalize: 'characters', placeholder: 'USD' });
  const dateIn = h('input', { id: 'fx-date', class: 'input', type: 'date', value: todayTH() });
  const rate = h('input', { id: 'fx-rate', class: 'input input-money', type: 'text', inputmode: 'decimal', placeholder: '34.82' });
  const note = h('input', { id: 'fx-note', class: 'input', type: 'text', maxlength: 80 });
  const datalist = h('datalist', { id: 'fx-currencies' }, COMMON_CURRENCIES.map((c) => h('option', { value: c })));
  const errBox = h('p', { class: 'field-error', role: 'alert', hidden: true });

  const showError = (key) => { errBox.textContent = t(key); errBox.hidden = false; };

  async function refresh() {
    const rows = (await list('exchangeRates')).sort((a, b) => a.currency.localeCompare(b.currency) || (a.effectiveDate < b.effectiveDate ? 1 : -1));
    if (!rows.length) { listBox.replaceChildren(h('p', { class: 'muted' }, t('settings.fx.empty'))); return; }
    listBox.replaceChildren(h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['settings.fx.currency', 'settings.fx.date', 'settings.fx.rate', 'settings.fx.note', ''].map((k) => h('th', {}, k ? t(k) : '')))),
      h('tbody', {}, rows.map((r) => h('tr', {},
        h('td', {}, r.currency),
        h('td', {}, fmtDate(r.effectiveDate)),
        h('td', { class: 'num' }, fmtRate(r.rateE6)),
        h('td', {}, r.note || ''),
        h('td', { class: 'row-actions' },
          h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => { cur.value = r.currency; dateIn.value = r.effectiveDate; rate.value = fmtRate(r.rateE6); note.value = r.note || ''; rate.focus(); } }, t('common.edit')),
          h('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-label': `${t('common.delete')} ${r.currency}`, onclick: async () => {
            await batch(['exchangeRates'], (a) => a.remove('exchangeRates', r.id));
            await refresh();
            toast(t('common.deleted'), { actionLabel: t('common.undo'), onAction: async () => { await batch(['exchangeRates'], (a) => a.restore('exchangeRates', r.id)); await refresh(); } });
          } }, t('common.delete'))))))));
  }

  async function save(e) {
    e.preventDefault();
    errBox.hidden = true;
    const currency = cur.value.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) return showError('settings.fx.invalidCurrency');
    if (currency === 'THB') return showError('settings.fx.isBase');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIn.value)) return showError('settings.fx.invalidDate');
    const rateE6 = parseRateE6(rate.value);
    if (rateE6 == null || rateE6 <= 0) return showError('settings.fx.invalidRate');
    const id = await ids.fx(currency, dateIn.value);
    await batch(['exchangeRates'], (a) => a.upsert('exchangeRates', id, { currency, effectiveDate: dateIn.value, rateE6, note: note.value.trim() || null }));
    rate.value = ''; note.value = '';
    await refresh();
    saved();
  }

  const form = h('form', { class: 'fx-form', onsubmit: save, novalidate: true },
    field('settings.fx.currency', cur), field('settings.fx.date', dateIn), field('settings.fx.rate', rate), field('settings.fx.note', note),
    errBox,
    h('button', { class: 'btn btn-primary', type: 'submit' }, t('settings.fx.save')));

  await refresh();
  return card('settings.fx', h('p', { class: 'hint' }, t('settings.fx.hint')), datalist, listBox, form);
}

// ───────────── Google Drive + Backup ─────────────
function googleCard() {
  const idIn = h('input', { id: 'set-gid', class: 'input', type: 'text', autocomplete: 'off', spellcheck: 'false', value: getSetting('googleClientId', '') || '', placeholder: '123456789-abc….apps.googleusercontent.com' });
  idIn.addEventListener('change', async () => { await changeSetting('googleClientId', idIn.value.trim()); saved(); });
  const keep = h('input', { id: 'set-keep', class: 'input input-num', type: 'number', min: 1, max: 100, step: 1, inputmode: 'numeric', value: getSetting('backupKeepCount', 10) });
  keep.addEventListener('change', async () => {
    const n = Number(keep.value);
    if (!Number.isInteger(n) || n < 1 || n > 100) { keep.value = getSetting('backupKeepCount', 10); toast(t('settings.keepInvalid'), { kind: 'error' }); return; }
    await changeSetting('backupKeepCount', n);
    saved();
  });
  const origins = `http://localhost:8080, ${location.origin}`;
  return card('settings.google',
    field('settings.googleClientId', idIn, 'settings.googleHelp', { origins }),
    field('settings.backupKeepCount', keep),
    h('p', { class: 'muted' }, t('settings.syncStatusNone')));
}

// ───────────── ข้อมูล: Export / Import / Persist / ตรวจ ─────────────
function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
// ชื่อขึ้นต้นด้วย backup เพื่อให้ .gitignore กันไม่ให้ commit ข้อมูลการเงินโดยไม่ตั้งใจ
async function downloadExport() {
  const data = await exportAll();
  downloadText(`backup-personal-finance-${stamp()}.json`, JSON.stringify(data));
  return data;
}

async function importFlow(file) {
  let obj;
  try { obj = JSON.parse(await file.text()); } catch { toast(t('import.invalid', { reason: 'JSON' }), { kind: 'error' }); return; }
  const check = validateImport(obj);
  if (!check.ok) { toast(t('import.invalid', { reason: check.reason }), { kind: 'error', ms: 8000 }); return; }
  const total = Object.entries(check.counts).filter(([k]) => k !== 'auditLog').reduce((s, [, n]) => s + n, 0);

  const run = async (mode) => {
    s.close();
    try {
      if (mode === 'replace') await downloadExport(); // เก็บข้อมูลปัจจุบันไว้ก่อนเขียนทับ
      const res = await importData(obj, { mode });
      toast(t('import.done', { n: res.written }));
      window.dispatchEvent(new CustomEvent('pf:prefs', { detail: { key: 'import' } }));
    } catch (err) {
      console.error(err);
      toast(t('import.invalid', { reason: err.message }), { kind: 'error', ms: 8000 });
    }
  };
  const s = openSheet({
    title: t('import.title'),
    content: h('div', {},
      h('p', {}, t('import.summary', { at: check.writtenAt ? fmtDateTime(check.writtenAt) : '–', n: total })),
      h('div', { class: 'import-choice' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => run('merge') }, t('import.merge')),
        h('p', { class: 'hint' }, t('import.mergeHint'))),
      h('div', { class: 'import-choice' },
        h('button', { class: 'btn btn-danger', type: 'button', onclick: async () => {
          if (await confirmDialog({ title: t('import.replace'), message: t('import.replaceWarn'), confirmLabel: t('import.replace'), danger: true })) run('replace');
        } }, t('import.replace')),
        h('p', { class: 'hint' }, t('import.replaceHint'))),
      h('div', { class: 'sheet-actions' }, h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => s.close() }, t('common.cancel')))),
  });
}

async function dataCard() {
  const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0];
    fileIn.value = '';
    if (f) await importFlow(f);
  });

  // ขอเก็บข้อมูลถาวร
  const persistText = h('p', { class: 'muted' });
  const persistBtn = h('button', { class: 'btn btn-secondary btn-sm', type: 'button' }, t('persist.request'));
  async function refreshPersist() {
    const st = await persistenceStatus();
    persistText.textContent = !st.supported ? t('persist.unsupported') : st.persisted ? t('persist.granted') : t('persist.denied');
    persistBtn.hidden = !st.supported || st.persisted;
  }
  persistBtn.addEventListener('click', async () => { await requestPersistence(); await refreshPersist(); });
  await refreshPersist();

  // ตรวจความถูกต้อง
  const checkOut = h('div', { class: 'check-out', 'aria-live': 'polite' });
  const checkBtn = h('button', { class: 'btn btn-secondary', type: 'button', onclick: async () => {
    checkBtn.disabled = true;
    try {
      const issues = await checkIntegrity();
      if (!issues.length) { checkOut.replaceChildren(h('p', { class: 'ok-text' }, t('check.ok'))); return; }
      const byCode = new Map();
      issues.forEach((i) => byCode.set(i.code, (byCode.get(i.code) || 0) + 1));
      checkOut.replaceChildren(
        h('p', { class: 'warn-text' }, t('check.found', { n: issues.length })),
        h('ul', {}, [...byCode].map(([code, n]) => h('li', {}, `${t(`check.${code}`)} × ${n}`))));
    } finally { checkBtn.disabled = false; }
  } }, t('check.run'));

  return card('settings.data',
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: async () => { await downloadExport(); toast(t('export.done')); } }, t('settings.export')),
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => fileIn.click() }, t('settings.import')),
      fileIn),
    h('p', { class: 'hint' }, t('settings.exportHint')),
    h('h3', { class: 'card-subtitle' }, t('settings.persist')), persistText, persistBtn,
    h('h3', { class: 'card-subtitle' }, t('settings.check')), checkBtn, checkOut);
}

async function aboutCard() {
  const v = await getSwVersion();
  return card('settings.about',
    h('p', { class: 'muted' }, t('about.cache', { v: v || t('about.noSw') })),
    h('p', { class: 'muted' }, t('about.schema', { v: SCHEMA_VERSION })),
    h('p', { class: 'muted about-id' }, t('about.device', { id: getDeviceId() })));
}

export async function render(root) {
  const lang = document.documentElement.lang === 'en' ? 'en' : 'th';
  const page = h('div', { class: 'page settings-page' },
    generalCard(lang),
    await deviceCard(),
    await fxCard(),
    googleCard(),
    await dataCard(),
    await aboutCard());
  root.replaceChildren(page);
}
