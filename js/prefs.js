// prefs.js — นำค่าตั้งค่าที่มีผลกับหน้าตาไปใช้ (ธีม, พ.ศ./ค.ศ., ภาษา) และเปลี่ยนค่าผ่านทางเดียว
// เปลี่ยนค่าแล้วส่งอีเวนต์ 'pf:prefs' ให้ app.js วาดหน้าใหม่

import { getSetting, setSetting } from './db.js';
import { setLang } from './i18n.js';
import { configureFormat } from './format.js';

const THEME_COLORS = { light: '#FFFFFF', dark: '#181C24' };

export function effectiveTheme() {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'light' || attr === 'dark') return attr;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** อ่านค่าจาก Settings แล้วใช้กับหน้าเว็บ */
export function applyPrefs() {
  const theme = getSetting('theme', 'system'); // 'system' | 'light' | 'dark'
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.setAttribute('data-theme', theme);
  else root.removeAttribute('data-theme');
  try { localStorage.setItem('pf.theme', theme); } catch { /* ไม่เป็นไร */ }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLORS[effectiveTheme()]);
  configureFormat({ era: getSetting('calendarEra', 'BE') });
}

/** เปลี่ยน Setting หนึ่งค่า + ใช้ทันที + แจ้งทั้งแอป */
export async function changeSetting(key, value) {
  await setSetting(key, value);
  if (key === 'language') await setLang(value, { silent: true });
  applyPrefs();
  window.dispatchEvent(new CustomEvent('pf:prefs', { detail: { key } }));
}
