# vendor/ — library และฟอนต์ที่เก็บในโปรเจกต์

ไม่โหลดจาก CDN ตอนใช้งาน เพื่อให้เปิดออฟไลน์ได้และไม่พึ่งบริการภายนอก (ดู docs/UI-DESIGN.md ข้อ 5)
ไฟล์ทั้งหมดถูก precache โดย `sw.js` — เปลี่ยนไฟล์ในโฟลเดอร์นี้แล้วต้องเพิ่ม `CACHE_VERSION` ใน `sw.js`

| ไฟล์ | เวอร์ชัน | ต้นทาง | สัญญาอนุญาต |
|---|---|---|---|
| `chart.umd.min.js` | Chart.js 4.4.7 | https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.js | MIT — `LICENSE-Chart.js-MIT.txt` |
| `Sortable.min.js` | SortableJS 1.15.6 | https://cdn.jsdelivr.net/npm/sortablejs@1.15.6/Sortable.min.js | MIT — `LICENSE-SortableJS-MIT.txt` |
| `fonts/inter-latin-wght-normal.woff2` | Inter (variable, subset latin) | npm `@fontsource-variable/inter` ผ่าน jsDelivr | SIL OFL 1.1 — `fonts/LICENSE-Inter-OFL.txt` |
| `fonts/noto-sans-thai-thai-wght-normal.woff2` | Noto Sans Thai (variable, subset thai) | npm `@fontsource-variable/noto-sans-thai` ผ่าน jsDelivr | SIL OFL 1.1 — `fonts/LICENSE-NotoSansThai-OFL.txt` |

ดาวน์โหลดเมื่อ 2 ธ.ค. 2026

## ไม่อยู่ในโฟลเดอร์นี้
- **Google Identity Services** (`https://accounts.google.com/gsi/client`) — Google บังคับให้โหลดจากเซิร์ฟเวอร์ของเขา จะโหลดแบบ lazy เฉพาะตอนเชื่อม/ซิงก์ Drive (ขั้นถัดไป)

## วิธีอัปเดต library
1. ดาวน์โหลดไฟล์เวอร์ชันใหม่ทับ (หรือเพิ่มไฟล์ใหม่) แล้วแก้ตารางด้านบน
2. เพิ่ม `CACHE_VERSION` ใน `sw.js` (และแก้รายการ `PRECACHE` ถ้าชื่อไฟล์เปลี่ยน)
3. ทดสอบเปิดออฟไลน์
