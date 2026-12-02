// i18n.js — สลับภาษา ไทย/English ข้อความทุกจุดดึงจาก i18n/*.json เท่านั้น

const SUPPORTED = ['th', 'en'];
const dicts = {};
let lang = 'th';

export const getLang = () => lang;
export const supportedLangs = () => SUPPORTED.slice();

/** ภาษาตั้งต้นก่อนอ่าน Settings: ค่าที่เคยจำไว้ → ภาษาเบราว์เซอร์ */
export function detectLang() {
  let saved = null;
  try { saved = localStorage.getItem('pf.lang'); } catch { /* ไม่มี localStorage */ }
  if (SUPPORTED.includes(saved)) return saved;
  const nav = (globalThis.navigator && navigator.language) || 'th';
  return nav.toLowerCase().startsWith('th') ? 'th' : 'en';
}

async function load(l) {
  if (dicts[l]) return;
  const res = await fetch(`i18n/${l}.json`);
  if (!res.ok) throw new Error(`Cannot load i18n/${l}.json (${res.status})`);
  dicts[l] = await res.json();
}

export async function initI18n(initial) {
  await Promise.all(SUPPORTED.map(load));
  await setLang(initial, { silent: true });
}

export async function setLang(l, { silent = false } = {}) {
  if (!SUPPORTED.includes(l)) l = 'th';
  await load(l);
  lang = l;
  if (globalThis.document) {
    document.documentElement.lang = l;
    applyI18n();
  }
  try { localStorage.setItem('pf.lang', l); } catch { /* ไม่เป็นไร */ }
  if (!silent) window.dispatchEvent(new CustomEvent('langchange', { detail: { lang: l } }));
}

/** t('key', { name: 'x' }) — ไม่พบ key ในภาษาปัจจุบันจะใช้อีกภาษาแทน ไม่พบเลยแสดงชื่อ key */
export function t(key, params) {
  let s = dicts[lang]?.[key] ?? dicts.en?.[key] ?? dicts.th?.[key] ?? key;
  if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? params[k] : m));
  return s;
}

/** data-i18n="key" → textContent · data-i18n-attr="aria-label:key;title:key2" → attribute */
export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-attr]').forEach((el) => {
    el.dataset.i18nAttr.split(';').forEach((pair) => {
      const [attr, key] = pair.split(':');
      if (attr && key) el.setAttribute(attr.trim(), t(key.trim()));
    });
  });
}

/** ชื่อหมวด/รายการที่มี nameTh / nameEn — ไม่มีภาษาที่สองให้แสดงอีกภาษา (R0) */
export function catName(c) {
  if (!c) return '';
  const main = lang === 'th' ? c.nameTh : c.nameEn;
  const other = lang === 'th' ? c.nameEn : c.nameTh;
  return main || other || '';
}
