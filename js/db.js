// db.js — data layer กลาง (IndexedDB)
// ทุกโมดูลอ่าน/เขียนข้อมูลผ่านไฟล์นี้เท่านั้น ตาม docs/DATA-MODEL.md
//  - field กลาง: id, createdAt, updatedAt, deviceId, deleted, deletedAt, fieldTs
//  - soft delete (tombstone) · AuditLog ทุกครั้งที่เขียน · fieldTs รายช่อง (กฎ merge ข้อ 6)
//  - เงิน (…Satang) และอัตรา (…E6) ต้องเป็นจำนวนเต็มเสมอ

export const SCHEMA_VERSION = 1;
const DB_NAME = 'personal-finance';
const DB_VERSION = 1;

// namespace ของ UUID v5 ทั้งแอป (ค่าคงที่ ห้ามเปลี่ยน มิฉะนั้น id ที่ได้จากคีย์ธุรกิจจะไม่ตรงกันระหว่างเครื่อง)
export const UUID_NAMESPACE = '7d0c4a52-5a1e-4b0e-9c57-3c2f6b8e1a90';

// ───────────── โครงสร้าง store ─────────────
// entity ที่ซิงก์ได้ (มี field กลางครบ) : ชื่อ store → รายการ index [ชื่อ, keyPath, unique]
const SYNCED = {
  settings: [['key', 'key', true]],
  exchangeRates: [['currency'], ['effectiveDate']],
  categories: [['parentId'], ['kind'], ['systemKey']],
  accounts: [['type']],
  transactions: [
    ['date'], ['accountId'], ['toAccountId'], ['categoryId'], ['status'], ['type'],
    ['recurringRuleId'], ['debtId'], ['payrollRecordId'],
  ],
  accountAdjustments: [['accountId']],
  recurringRules: [],
  attachments: [['ownerId']],
  payrollTemplates: [],
  payrollRecords: [['month']],
  taxYearConfigs: [['taxYear']],
  taxYearPlans: [['taxYear']],
  taxDeductionClaims: [['taxYear']],
  debts: [],
  debtPayments: [['debtId']],
  debtAdjustments: [['debtId']],
  payoffPlans: [],
  budgets: [['month'], ['categoryId']],
  savingsGoals: [['accountId']],
  subscriptions: [],
};
// store เฉพาะเครื่อง / ไม่มี field กลาง
const LOCAL = {
  auditLog: { keyPath: 'id', indexes: [['entityId'], ['at'], ['entity']] }, // append-only
  syncConflicts: { keyPath: 'id', indexes: [['status']] },
  deviceMeta: { keyPath: 'deviceId', indexes: [] },
};

export const SYNCED_ENTITIES = Object.freeze(Object.keys(SYNCED));
const RESERVED = new Set(['id', 'createdAt', 'updatedAt', 'deviceId', 'deleted', 'deletedAt', 'fieldTs']);
const NO_AUDIT_FIELDS = new Set(['blob']); // ไม่ใส่ Blob ลง AuditLog

// ───────────── ตัวช่วยเล็ก ๆ ─────────────
const req = (r) => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
const txDone = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error('transaction aborted'));
});

export const nowIso = () => new Date().toISOString();

// กฎ merge ข้อ 8: fieldTs = max(เวลาเครื่อง, fieldTs เดิม + 1ms)
function nextTs(prevTs) {
  const prev = prevTs ? Date.parse(prevTs) : 0;
  return new Date(Math.max(Date.now(), prev + 1)).toISOString();
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (a instanceof Blob || b instanceof Blob) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => deepEqual(a[k], b[k]));
}

const MONEY_KEY = /(Satang|E6)$/;
/** เงิน/อัตราต้องเป็นจำนวนเต็มปลอดภัย (null/undefined ได้) — ตรวจซ้อนใน array/object ด้วย */
export function findBadMoney(value, path = '') {
  const bad = [];
  if (Array.isArray(value)) {
    value.forEach((v, i) => bad.push(...findBadMoney(v, `${path}[${i}]`)));
  } else if (value && typeof value === 'object' && !(value instanceof Blob) && !(value instanceof Date)) {
    for (const [k, v] of Object.entries(value)) {
      if (k === 'fieldTs') continue; // fieldTs เก็บเวลาแก้รายช่อง (ชื่อ key ตรงกับ field เงินแต่ค่าเป็น datetime)
      const p = path ? `${path}.${k}` : k;
      if (MONEY_KEY.test(k)) {
        if (v != null && !Number.isSafeInteger(v)) bad.push(p);
      } else if (v && typeof v === 'object') {
        bad.push(...findBadMoney(v, p));
      }
    }
  }
  return bad;
}
function assertMoney(data) {
  const bad = findBadMoney(data);
  if (bad.length) throw new Error(`Money/rate fields must be integers: ${bad.join(', ')}`);
}

// ───────────── UUID ─────────────
export function uuid4() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** UUID v5 (name-based, SHA-1) ด้วย Web Crypto — ใช้เป็น id ของ record ที่มีคีย์ธุรกิจ */
export async function uuid5(name, namespace = UUID_NAMESPACE) {
  const hex = namespace.replace(/-/g, '');
  const ns = new Uint8Array(16);
  for (let i = 0; i < 16; i++) ns[i] = parseInt(hex.substr(i * 2, 2), 16);
  const nameBytes = new TextEncoder().encode(name);
  const data = new Uint8Array(16 + nameBytes.length);
  data.set(ns); data.set(nameBytes, 16);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-1', data)).slice(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80;
  const s = [...h].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

/** id แบบ v5 ตามคีย์ธุรกิจใน DATA-MODEL (ข้อ 1) */
export const ids = {
  setting: (key) => uuid5(`setting:${key}`),
  fx: (currency, effectiveDate) => uuid5(`fx:${currency}:${effectiveDate}`),
  budget: (month, categoryId) => uuid5(`budget:${month}:${categoryId}`),
  taxConfig: (year) => uuid5(`taxcfg:${year}`),
  payroll: (month, runType, runNo) => uuid5(`payroll:${month}:${runType}:${runNo}`),
  payrollTxn: (recordKey, part) => uuid5(`payroll-txn:${recordKey}:${part}`), // part = net | pvdEe | pvdEr
  recurringPlanned: (ruleId, date) => uuid5(`rec:${ruleId}:${date}`),
  installment: (debtId, no) => uuid5(`inst:${debtId}:${no}`),
  seedCategory: (kind, path) => uuid5(`cat:seed:${kind}:${path}`),
};

// ───────────── เปิดฐานข้อมูล ─────────────
let dbPromise = null;
let device = null;

function upgrade(db, tx, oldVersion) {
  const ensure = (name, keyPath, indexes) => {
    const store = db.objectStoreNames.contains(name)
      ? tx.objectStore(name)
      : db.createObjectStore(name, { keyPath });
    for (const [idx, path = idx, unique = false] of indexes) {
      if (!store.indexNames.contains(idx)) store.createIndex(idx, path, { unique });
    }
  };
  for (const [name, indexes] of Object.entries(SYNCED)) ensure(name, 'id', indexes);
  for (const [name, cfg] of Object.entries(LOCAL)) ensure(name, cfg.keyPath, cfg.indexes);
  // การย้ายโครงสร้างรุ่นถัดไป: if (oldVersion < 2) { ... }
  void oldVersion;
}

function guessDeviceName() {
  const ua = (globalThis.navigator && navigator.userAgent) || '';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Browser';
}

async function ensureDevice(db) {
  const tx = db.transaction('deviceMeta', 'readwrite');
  const store = tx.objectStore('deviceMeta');
  const all = await req(store.getAll());
  if (all.length) {
    device = all[0];
  } else {
    device = { deviceId: uuid4(), deviceName: guessDeviceName(), pendingCount: 0 };
    store.add(device);
  }
  await txDone(tx);
}

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = (e) => upgrade(r.result, r.transaction, e.oldVersion);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }).then(async (db) => {
    db.onversionchange = () => { db.close(); dbPromise = null; };
    await ensureDevice(db);
    return db;
  }).catch((err) => { dbPromise = null; throw err; });
  return dbPromise;
}

export const getDeviceId = () => device?.deviceId;

export async function getDeviceMeta() {
  await openDB();
  return { ...device };
}
export async function updateDeviceMeta(patch) {
  const db = await openDB();
  device = { ...device, ...patch, deviceId: device.deviceId };
  const tx = db.transaction('deviceMeta', 'readwrite');
  tx.objectStore('deviceMeta').put(device);
  await txDone(tx);
  return { ...device };
}

// ───────────── AuditLog ─────────────
function stripForAudit(rec) {
  const out = {};
  for (const [k, v] of Object.entries(rec)) if (!NO_AUDIT_FIELDS.has(k)) out[k] = v;
  return out;
}
function writeAudit(tx, { entity, entityId, action, field = null, oldValue = null, newValue = null }) {
  return req(tx.objectStore('auditLog').add({
    id: uuid4(), at: nowIso(), entity, entityId, action, field, oldValue, newValue, deviceId: device.deviceId,
  }));
}

// ───────────── API ภายใน transaction ─────────────
function assertSynced(entity) {
  if (!(entity in SYNCED)) throw new Error(`Unknown or non-synced entity: ${entity}`);
}

function makeApi(tx) {
  const store = (name) => tx.objectStore(name);

  const api = {
    get(entity, id) {
      return req(store(entity).get(id));
    },

    async list(entity, { index = null, key, includeDeleted = false } = {}) {
      const src = index ? store(entity).index(index) : store(entity);
      const rows = await req(key === undefined ? src.getAll() : src.getAll(key));
      return includeDeleted ? rows : rows.filter((r) => !r.deleted);
    },

    async create(entity, data, { id } = {}) {
      assertSynced(entity);
      assertMoney(data);
      const rid = id ?? uuid4();
      if (await api.get(entity, rid)) throw new Error(`Duplicate id in ${entity}: ${rid}`);
      const now = nowIso();
      const fieldTs = { deleted: now };
      for (const k of Object.keys(data)) if (!RESERVED.has(k)) fieldTs[k] = now;
      const rec = {
        ...data, id: rid, createdAt: now, updatedAt: now, deviceId: device.deviceId, deleted: false, fieldTs,
      };
      await req(store(entity).add(rec));
      await writeAudit(tx, { entity, entityId: rid, action: 'create', newValue: stripForAudit(rec) });
      return rec;
    },

    async update(entity, id, patch) {
      assertSynced(entity);
      assertMoney(patch);
      const cur = await api.get(entity, id);
      if (!cur) throw new Error(`Not found: ${entity}/${id}`);
      const changes = [];
      for (const [k, v] of Object.entries(patch)) {
        if (RESERVED.has(k) || v === undefined) continue;
        if (!deepEqual(cur[k], v)) changes.push([k, v]);
      }
      if (!changes.length) return cur;
      const fieldTs = { ...(cur.fieldTs || {}) };
      const rec = { ...cur, deviceId: device.deviceId, fieldTs };
      let maxTs = cur.updatedAt || '';
      for (const [k, v] of changes) {
        const ts = nextTs(fieldTs[k]);
        fieldTs[k] = ts;
        rec[k] = v;
        if (ts > maxTs) maxTs = ts;
      }
      rec.updatedAt = maxTs;
      await req(store(entity).put(rec));
      for (const [k, v] of changes) {
        await writeAudit(tx, {
          entity, entityId: id, action: 'update', field: k,
          oldValue: NO_AUDIT_FIELDS.has(k) ? null : (cur[k] ?? null),
          newValue: NO_AUDIT_FIELDS.has(k) ? null : v,
        });
      }
      return rec;
    },

    async remove(entity, id) {
      assertSynced(entity);
      const cur = await api.get(entity, id);
      if (!cur) throw new Error(`Not found: ${entity}/${id}`);
      if (cur.deleted) return cur;
      const ts = nextTs(cur.fieldTs?.deleted);
      const rec = {
        ...cur, deleted: true, deletedAt: ts, updatedAt: ts > cur.updatedAt ? ts : cur.updatedAt,
        deviceId: device.deviceId, fieldTs: { ...cur.fieldTs, deleted: ts },
      };
      await req(store(entity).put(rec));
      await writeAudit(tx, { entity, entityId: id, action: 'delete', field: 'deleted', oldValue: false, newValue: true });
      return rec;
    },

    async restore(entity, id) {
      assertSynced(entity);
      const cur = await api.get(entity, id);
      if (!cur) throw new Error(`Not found: ${entity}/${id}`);
      if (!cur.deleted) return cur;
      const ts = nextTs(cur.fieldTs?.deleted);
      const rec = {
        ...cur, deleted: false, deletedAt: null, updatedAt: ts > cur.updatedAt ? ts : cur.updatedAt,
        deviceId: device.deviceId, fieldTs: { ...cur.fieldTs, deleted: ts },
      };
      await req(store(entity).put(rec));
      await writeAudit(tx, { entity, entityId: id, action: 'restore', field: 'deleted', oldValue: true, newValue: false });
      return rec;
    },

    /** สร้างถ้ายังไม่มี / แก้ถ้ามีแล้ว (กู้คืนถ้าเคยถูกลบ) — ใช้กับ record ที่ id เป็น v5 */
    async upsert(entity, id, data) {
      const cur = await api.get(entity, id);
      if (!cur) return api.create(entity, data, { id });
      if (cur.deleted) await api.restore(entity, id);
      return api.update(entity, id, data);
    },
  };
  return api;
}

/**
 * ทำหลายคำสั่งใน transaction เดียว (ล้มเหลวทั้งชุดถ้ามี error)
 * ข้อควรระวัง: ใน fn ห้าม await สิ่งอื่นนอกจากคำสั่งของ api (เช่น fetch, crypto) — IndexedDB จะปิด transaction เอง
 * ให้คำนวณ id แบบ v5 ไว้ก่อนเรียก batch
 */
export async function batch(entities, fn) {
  const db = await openDB();
  const names = [...new Set([...entities, 'auditLog'])];
  const tx = db.transaction(names, 'readwrite');
  const done = txDone(tx);
  done.catch(() => {});
  let result;
  try {
    result = await fn(makeApi(tx));
  } catch (err) {
    try { tx.abort(); } catch { /* ปิดไปแล้ว */ }
    throw err;
  }
  await done;
  return result;
}

// ทางลัดสำหรับคำสั่งเดี่ยว
export const create = (entity, data, opts) => batch([entity], (a) => a.create(entity, data, opts));
export const update = (entity, id, patch) => batch([entity], (a) => a.update(entity, id, patch));
export const remove = (entity, id) => batch([entity], (a) => a.remove(entity, id));
export const restore = (entity, id) => batch([entity], (a) => a.restore(entity, id));
export const upsert = (entity, id, data) => batch([entity], (a) => a.upsert(entity, id, data));

export async function get(entity, id) {
  const db = await openDB();
  return req(db.transaction(entity, 'readonly').objectStore(entity).get(id));
}

/** list('transactions', { index: 'date', key: IDBKeyRange.bound('2026-12-01','2026-12-31') }) */
export async function list(entity, { index = null, key, includeDeleted = false } = {}) {
  const db = await openDB();
  const s = db.transaction(entity, 'readonly').objectStore(entity);
  const src = index ? s.index(index) : s;
  const rows = await req(key === undefined ? src.getAll() : src.getAll(key));
  return includeDeleted ? rows : rows.filter((r) => !r.deleted);
}

/** ประวัติการแก้ของ record (เก่า → ใหม่) */
export async function getAudit(entityId) {
  const db = await openDB();
  const rows = await req(db.transaction('auditLog', 'readonly').objectStore('auditLog').index('entityId').getAll(entityId));
  return rows.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

// ───────────── Settings (key-value, id = v5) ─────────────
const settingsCache = new Map();

export async function loadSettings() {
  const rows = await list('settings');
  settingsCache.clear();
  for (const r of rows) settingsCache.set(r.key, r.value);
}
/** อ่านจากแคชในหน่วยความจำ (เรียก loadSettings ตอนเปิดแอปก่อน) */
export const getSetting = (key, fallback = null) => (settingsCache.has(key) ? settingsCache.get(key) : fallback);

export async function setSetting(key, value) {
  const id = await ids.setting(key);
  await batch(['settings'], (a) => a.upsert('settings', id, { key, value }));
  settingsCache.set(key, value);
}

// ───────────── ขอเก็บข้อมูลถาวร (R14) ─────────────
export async function persistenceStatus() {
  if (!navigator.storage?.persisted) return { supported: false, persisted: false };
  return { supported: true, persisted: await navigator.storage.persisted() };
}
export async function requestPersistence() {
  if (!navigator.storage?.persist) return { supported: false, persisted: false };
  let persisted = await navigator.storage.persisted();
  if (!persisted) persisted = await navigator.storage.persist();
  return { supported: true, persisted };
}

// ───────────── Export / Import (JSON ในเครื่อง) ─────────────
/** รูปแบบเดียวกับไฟล์ซิงก์: { schemaVersion, writtenAt, writtenBy, data: { <entity>: [...] } } */
export async function exportAll() {
  const db = await openDB();
  const names = [...SYNCED_ENTITIES, 'auditLog'];
  const tx = db.transaction(names, 'readonly');
  const data = {};
  for (const n of names) {
    let rows = await req(tx.objectStore(n).getAll());
    if (n === 'attachments') rows = rows.map(({ blob, ...rest }) => rest); // Blob ไม่อยู่ในไฟล์ (DATA-MODEL 1.9)
    data[n] = rows;
  }
  return { schemaVersion: SCHEMA_VERSION, writtenAt: nowIso(), writtenBy: device.deviceId, data };
}

/** ตรวจโครงสร้างไฟล์นำเข้า → { ok, reason?, counts, total, writtenAt, writtenBy } */
export function validateImport(obj) {
  const fail = (reason) => ({ ok: false, reason });
  if (!obj || typeof obj !== 'object') return fail('notObject');
  if (!Number.isInteger(obj.schemaVersion)) return fail('schemaVersion');
  if (obj.schemaVersion > SCHEMA_VERSION) return fail('newerVersion');
  if (!obj.data || typeof obj.data !== 'object') return fail('data');
  const counts = {};
  let total = 0;
  for (const [name, rows] of Object.entries(obj.data)) {
    if (!(name in SYNCED) && name !== 'auditLog') return fail(`unknownEntity:${name}`);
    if (!Array.isArray(rows)) return fail(`notArray:${name}`);
    for (const r of rows) {
      if (!r || typeof r !== 'object' || typeof r.id !== 'string') return fail(`badRecord:${name}`);
      if (name !== 'auditLog') {
        const bad = findBadMoney(r);
        if (bad.length) return fail(`badMoney:${name}:${bad[0]}`);
      }
    }
    counts[name] = rows.length;
    total += rows.length;
  }
  return { ok: true, counts, total, writtenAt: obj.writtenAt || null, writtenBy: obj.writtenBy || null };
}

/** mode: 'merge' (เก็บ record ที่ updatedAt ใหม่กว่า, tombstone ชนะ) | 'replace' (ล้างแล้วใส่ตามไฟล์) */
export async function importData(obj, { mode = 'merge' } = {}) {
  const check = validateImport(obj);
  if (!check.ok) throw new Error(check.reason);
  const db = await openDB();
  const names = [...SYNCED_ENTITIES, 'auditLog'];
  const tx = db.transaction(names, 'readwrite');
  const done = txDone(tx);
  done.catch(() => {});
  let written = 0;
  try {
    for (const name of names) {
      const store = tx.objectStore(name);
      const incoming = obj.data[name] || [];
      let keepBlobs = new Map();
      if (mode === 'replace') {
        if (name === 'attachments') {
          for (const r of await req(store.getAll())) if (r.blob) keepBlobs.set(r.id, r.blob);
        }
        if (name !== 'auditLog') await req(store.clear()); // AuditLog เก็บของเดิมไว้ (union ตาม id)
      }
      for (const rec of incoming) {
        const cur = await req(store.get(rec.id));
        if (name === 'auditLog') {
          if (!cur) { await req(store.add(rec)); written++; }
          continue;
        }
        let next = rec;
        if (mode === 'merge' && cur) {
          const wins = rec.deleted && !cur.deleted ? true
            : cur.deleted && !rec.deleted ? false
              : (rec.updatedAt || '') > (cur.updatedAt || '');
          if (!wins) continue;
          if (cur.blob && !rec.blob) next = { ...rec, blob: cur.blob };
        } else if (name === 'attachments' && keepBlobs.has(rec.id)) {
          next = { ...rec, blob: keepBlobs.get(rec.id) };
        }
        await req(store.put(next));
        written++;
      }
    }
    await writeAudit(tx, { entity: 'import', entityId: device.deviceId, action: 'merge', field: mode, newValue: { written, writtenAt: obj.writtenAt || null } });
  } catch (err) {
    try { tx.abort(); } catch { /* ปิดไปแล้ว */ }
    throw err;
  }
  await done;
  await loadSettings();
  return { written, mode };
}

// ───────────── ตรวจความถูกต้อง (R14 เบื้องต้น) ─────────────
/** คืนรายการปัญหา [{ code, entity, id, detail }] — ยอดบัญชีไม่ตรงจะเพิ่มตอนทำโมดูลบัญชี */
export async function checkIntegrity() {
  const issues = [];
  const push = (code, entity, id, detail = '') => issues.push({ code, entity, id, detail });
  const accounts = new Map((await list('accounts')).map((a) => [a.id, a]));
  const categories = new Map((await list('categories')).map((c) => [c.id, c]));
  const debts = new Map((await list('debts')).map((d) => [d.id, d]));

  for (const tx of await list('transactions')) {
    if ((tx.type === 'income' || tx.type === 'expense') && !tx.categoryId) push('txNoCategory', 'transactions', tx.id);
    if (!Number.isSafeInteger(tx.amountSatang) || tx.amountSatang <= 0) push('badAmount', 'transactions', tx.id);
    if (!accounts.has(tx.accountId)) push('missingAccount', 'transactions', tx.id, 'accountId');
    if (tx.type === 'transfer') {
      if (!tx.toAccountId && !tx.toDebtId) push('transferTarget', 'transactions', tx.id);
      if (tx.toAccountId && !accounts.has(tx.toAccountId)) push('missingAccount', 'transactions', tx.id, 'toAccountId');
      if (tx.toDebtId && !debts.has(tx.toDebtId)) push('missingDebt', 'transactions', tx.id, 'toDebtId');
    }
  }
  for (const name of SYNCED_ENTITIES) {
    for (const rec of await list(name)) {
      const bad = findBadMoney(rec);
      if (bad.length) push('badMoney', name, rec.id, bad.join(', '));
    }
  }
  for (const c of categories.values()) {
    if (c.parentId && !categories.has(c.parentId)) push('catParent', 'categories', c.id);
  }
  return issues;
}
