// seed.js — ใส่หมวดหมู่ตั้งต้น (DATA-MODEL ข้อ 4) ครั้งแรกที่เปิดแอป
// id ของหมวดตั้งต้นเป็น UUID v5 จากคีย์ธุรกิจ → สองเครื่องที่เปิดครั้งแรกพร้อมกันได้ id เดียวกัน ไม่ซ้ำตอนซิงก์

import { batch, ids, list, getSetting, setSetting } from './db.js';

const FLAG = 'seedCategoriesDone';

export async function seedCategoriesIfNeeded() {
  if (getSetting(FLAG, false)) return false;
  if ((await list('categories')).length > 0) { // มีหมวดอยู่แล้ว (เช่น นำเข้ามา) ไม่ต้องใส่ซ้ำ
    await setSetting(FLAG, true);
    return false;
  }

  const res = await fetch('data/categories.seed.json');
  if (!res.ok) throw new Error(`Cannot load categories seed (${res.status})`);
  const seed = await res.json();

  // เตรียม id (async) ให้ครบก่อนเข้า transaction
  const rows = [];
  for (const kind of ['income', 'expense']) {
    let parentOrder = 0;
    for (const p of seed[kind]) {
      parentOrder += 10;
      const parentId = await ids.seedCategory(kind, p.code);
      rows.push({
        id: parentId,
        data: {
          kind, parentId: null, nameTh: p.th, nameEn: p.en, color: p.color, icon: p.icon, order: parentOrder,
          active: true, isFixed: !!p.fixed, isEssential: !!p.essential, systemKey: p.systemKey ?? null,
        },
      });
      let childOrder = 0;
      for (const c of p.children || []) {
        childOrder += 10;
        rows.push({
          id: await ids.seedCategory(kind, `${p.code}.${c.code}`),
          data: {
            kind, parentId, nameTh: c.th, nameEn: c.en, color: p.color, icon: null, order: childOrder,
            active: true, isFixed: c.fixed ?? !!p.fixed, isEssential: c.essential ?? !!p.essential, systemKey: c.systemKey ?? null,
          },
        });
      }
    }
  }

  await batch(['categories'], async (api) => {
    for (const { id, data } of rows) {
      if (!(await api.get('categories', id))) await api.create('categories', data, { id });
    }
  });
  await setSetting(FLAG, true);
  return true;
}
