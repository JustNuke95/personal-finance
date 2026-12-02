// format.js — จัดรูปแบบเงิน (สตางค์), เปอร์เซ็นต์, อัตรา, วันที่ พ.ศ./ค.ศ.
// ทุกการแสดงผลตัวเลขเงินต้องผ่านไฟล์นี้ (R0) · คำนวณด้วยจำนวนเต็ม ไม่ใช้ทศนิยมลอยตัว

import { getLang } from './i18n.js';

let era = 'BE'; // 'BE' | 'CE' (มีผลเมื่อใช้ภาษาไทยเท่านั้น)
export function configureFormat(opts = {}) {
  if (opts.era === 'BE' || opts.era === 'CE') era = opts.era;
}
export const getEra = () => era;

const MINUS = '−'; // −

// ───────────── จำนวนเต็ม / ปัดเศษ ─────────────
/** n ÷ d ปัดแบบ half-up (ครึ่งปัดออกจากศูนย์) — n, d เป็นจำนวนเต็มขนาดปลอดภัย */
export function roundHalfUp(n, d) {
  const neg = (n < 0) !== (d < 0);
  const a = Math.abs(n), b = Math.abs(d);
  const q = Math.floor((2 * a + b) / (2 * b));
  return neg ? -q : q;
}

/** round_half_up(a × b ÷ c) ด้วย BigInt (กันค่าใหญ่เกิน 2^53) เช่น แปลงสกุลเงิน */
export function mulDivHalfUp(a, b, c) {
  const A = BigInt(a), B = BigInt(b), C = BigInt(c);
  const neg = (A < 0n) !== (B < 0n);
  const num = (A < 0n ? -A : A) * (B < 0n ? -B : B);
  const q = (2n * num + C) / (2n * C);
  return Number(neg ? -q : q);
}

/** amountThbSatang = round_half_up(amountSatang × rateE6 ÷ 1,000,000) */
export const fxToThb = (amountSatang, rateE6) => mulDivHalfUp(amountSatang, rateE6, 1000000);

const groupThousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// ───────────── เงิน ─────────────
/**
 * satang (จำนวนเต็ม) → "12,345.60"
 * opts: { sign: true → แสดง + นำหน้าค่าบวก, currency: 'THB' → ต่อท้ายรหัสสกุลเงิน }
 */
export function money(satang, { sign = false, currency = null } = {}) {
  if (!Number.isSafeInteger(satang)) return '–';
  const abs = Math.abs(satang);
  const text = `${groupThousands(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, '0')}`;
  const prefix = satang < 0 ? MINUS : (sign && satang > 0 ? '+' : '');
  return `${prefix}${text}${currency ? ` ${currency}` : ''}`;
}

/** อ่านข้อความที่ผู้ใช้กรอก → จำนวนเต็มตาม scale (ทศนิยมเกิน maxDecimals หรือรูปแบบผิด → null) */
function parseScaled(input, scale, maxDecimals, allowNegative) {
  if (input == null) return null;
  const s = String(input).replace(/[,\s−]/g, (m) => (m === '−' ? '-' : '')).trim();
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m) return null;
  const [, neg, whole = '', frac = ''] = m;
  if (!whole && !frac) return null;
  if (neg && !allowNegative) return null;
  if (frac.length > maxDecimals) return null;
  const value = Number(whole || '0') * 10 ** scale + Number(frac.padEnd(scale, '0') || '0');
  if (!Number.isSafeInteger(value)) return null;
  return neg ? -value : value;
}
/** "12,345.6" → 1234560 · ทศนิยมเกิน 2 ตำแหน่ง → null */
export const parseMoney = (input, { allowNegative = false } = {}) => parseScaled(input, 2, 2, allowNegative);
/** "34.82" → 34820000 (rateE6) · ทศนิยมเกิน 6 ตำแหน่ง → null */
export const parseRateE6 = (input) => parseScaled(input, 6, 6, false);

/** rateE6 → "34.82" (ตัดศูนย์ท้าย เหลืออย่างน้อย 2 ตำแหน่ง) */
export function fmtRate(e6) {
  if (!Number.isSafeInteger(e6)) return '–';
  const whole = Math.floor(Math.abs(e6) / 1e6);
  let frac = String(Math.abs(e6) % 1e6).padStart(6, '0').replace(/0+$/, '');
  frac = frac.padEnd(2, '0');
  return `${e6 < 0 ? MINUS : ''}${groupThousands(whole)}.${frac}`;
}

// ───────────── เปอร์เซ็นต์ (แสดง 2 ตำแหน่ง) ─────────────
function fmtHundredths(h) {
  const abs = Math.abs(h);
  return `${h < 0 ? MINUS : ''}${groupThousands(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, '0')}%`;
}
/** E6 → % เช่น 50000 → "5.00%", 28500 → "2.85%" */
export function pctE6(e6) {
  if (!Number.isSafeInteger(e6)) return '–';
  return fmtHundredths(roundHalfUp(e6, 100));
}
/** num ÷ den → % เช่น (1,3) → "33.33%"; den = 0 → "–" */
export function pct(num, den) {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return '–';
  return fmtHundredths(roundHalfUp(num * 10000, den));
}

// ───────────── วันที่ ─────────────
// date = "YYYY-MM-DD" (เวลาไทย ไม่มีโซนเวลา) · datetime = ISO-8601 UTC
function locale() {
  if (getLang() === 'en') return 'en-GB-u-ca-gregory-nu-latn'; // อังกฤษแสดง ค.ศ. เสมอ
  return era === 'BE' ? 'th-TH-u-ca-buddhist-nu-latn' : 'th-TH-u-ca-gregory-nu-latn';
}
const cache = new Map();
function dtf(key, opts) {
  const k = `${locale()}|${key}`;
  if (!cache.has(k)) cache.set(k, new Intl.DateTimeFormat(locale(), opts));
  return cache.get(k);
}
const utcDate = (d) => {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day));
};

/** "2026-12-02" → "2 ธ.ค. 2569" / "2 Dec 2026" */
export function fmtDate(date, { long = false, weekday = false } = {}) {
  if (!date) return '–';
  return dtf(`d${long}${weekday}`, {
    timeZone: 'UTC', day: 'numeric', month: long ? 'long' : 'short', year: 'numeric', ...(weekday ? { weekday: 'short' } : {}),
  }).format(utcDate(date));
}
/** "2026-12" → "ธันวาคม 2569" */
export function fmtMonth(month) {
  if (!month) return '–';
  return dtf('m', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(utcDate(`${month}-01`));
}
/** ISO datetime → วันที่ + เวลา ตามเวลาไทย */
export function fmtDateTime(iso) {
  if (!iso) return '–';
  return dtf('dt', {
    timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(iso));
}
/** วันนี้ตามเวลาไทย "YYYY-MM-DD" */
export function todayTH() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
export const monthOf = (date) => date.slice(0, 7);
