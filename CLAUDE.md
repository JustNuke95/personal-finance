# CLAUDE.md — Personal Finance Web App (GitHub Pages)

Claude Code อ่านไฟล์นี้อัตโนมัติทุก session รายละเอียดฟีเจอร์ทั้งหมดอยู่ใน `REQUIREMENTS.md` (หัวข้อ R0–R14)

## โปรเจกต์
- เว็บแอปการเงินส่วนตัว สำหรับผู้ใช้ 1 คน (พนักงานเงินเดือนในไทย) ใช้ส่วนตัวเท่านั้น
- วางบน GitHub Pages ติดตั้งเป็น PWA ได้ และใช้ออฟไลน์ได้ ใช้ทั้งมือถือและคอมพิวเตอร์
- ข้อมูลเก็บใน IndexedDB ของแต่ละเครื่อง ซิงก์และ Backup ผ่าน Google Drive (scope drive.file)
- ไม่มี server หลังบ้าน และไม่ใช้ build tool

## โครงสร้าง repo
```
index.html              ← หน้าเดียวของแอป โหลด css/js ทั้งหมด
manifest.webmanifest    ← ข้อมูล PWA
sw.js                   ← service worker (แคชไฟล์ / ออฟไลน์ / แจ้งเวอร์ชันใหม่)
icons/                  ← ไอคอนแอป (PWA)
vendor/                 ← library และฟอนต์ที่เก็บในโปรเจกต์ (Chart.js, SortableJS, fonts/) ดู vendor/README.md
docs/                   ← DATA-MODEL.md, UI-DESIGN.md
css/app.css             ← design system + โหมดมืด/สว่าง
i18n/th.json, en.json   ← คำแปลทุกข้อความ
data/categories.seed.json ← หมวดหมู่ตั้งต้น (DATA-MODEL ข้อ 4)
js/
  db.js                 ← data layer กลาง (IndexedDB, UUID v4/v5, fieldTs, soft delete, AuditLog, export/import)
  i18n.js               ← สลับภาษา (t(), applyI18n, catName)
  format.js             ← แสดงเงิน 2 ตำแหน่ง / เปอร์เซ็นต์ / วันที่ พ.ศ.-ค.ศ. + parseMoney / fxToThb
  ui.js                 ← ตัวช่วย DOM กลาง: h(), toast, sheet, confirm, moneyInput (ช่องกรอกเงินกลาง), emptyState
  prefs.js              ← ธีม / พ.ศ.-ค.ศ. / ภาษา: เปลี่ยนค่าผ่าน changeSetting() ทางเดียว
  pwa.js                ← ลงทะเบียน service worker + แจ้งเวอร์ชันใหม่
  seed.js               ← ใส่หมวดตั้งต้นครั้งแรก
  app.js                ← เมนู, routing, โครงหน้า, แถบสถานะซิงก์
  modules/              ← 1 ไฟล์ต่อ 1 โมดูล: categories, accounts, transactions, payroll, tax,
                           debts, budgets, savings, subscriptions, dashboard, reports, sync, settings
CLAUDE.md, REQUIREMENTS.md
```

## คำสั่ง
- ทดสอบในเครื่อง: `python3 -m http.server 8080` แล้วเปิด http://localhost:8080
  (ต้องเป็น port 8080 ให้ตรงกับ Authorized JavaScript origin ของ Google OAuth)
  บน localhost แอปไม่ลงทะเบียน service worker (กันแคชเก่าตอนพัฒนา) ถ้าจะทดสอบ PWA/ออฟไลน์ให้เปิด http://localhost:8080/?sw=1
- หน้าเว็บจริง: https://justnuke95.github.io/personal-finance/ (path ทุกอย่างในโค้ดต้องเป็นแบบสัมพัทธ์ ห้ามขึ้นต้นด้วย `/`)
- เพิ่มไฟล์ใหม่ที่ต้องแคช → ใส่ใน `PRECACHE` ของ `sw.js` ด้วย (ไฟล์ที่หายจะทำให้ติดตั้ง SW ไม่สำเร็จ)
- เผยแพร่: commit แล้ว `git push` ไปที่ branch main จากนั้น GitHub Pages อัปเดตเองภายใน 1–2 นาที
- ทุกครั้งที่แก้ไฟล์ที่ถูกแคช ให้เพิ่มเลขเวอร์ชันใน `sw.js` เพื่อให้มือถือโหลดของใหม่

## กฎที่ต้องทำตามเสมอ
- กฎบัญชี ภาษา ตัวเลข และมาตรฐานกราฟ ดูได้ใน REQUIREMENTS.md หัวข้อ R0 ห้ามละเมิด
- อ่าน/เขียนข้อมูลผ่าน `js/db.js` เท่านั้น
- เงินเก็บเป็นสตางค์ (จำนวนเต็ม) และแสดงผลผ่าน `js/format.js` เท่านั้น
- ข้อความบนหน้าจอดึงจาก `i18n/*.json` เท่านั้น ถ้าเพิ่ม key ต้องเพิ่มทั้ง th และ en
- อัตราภาษี ค่าลดหย่อน ประกันสังคม กองทุนสำรองเลี้ยงชีพ และ กยศ. ตั้งค่าได้ในแอป ห้ามฝังค่าในโค้ด
- ห้ามใส่ข้อมูลการเงิน รหัสผ่าน token หรือ Client Secret ในโค้ดหรือ repo (repo นี้เป็นสาธารณะ)

## วิธีทำงาน
- ทำทีละขั้นตามแผน v1 แก้เฉพาะไฟล์ที่เกี่ยวข้อง ไม่เขียนใหม่ทั้งหมด
- ก่อนเขียนโค้ด สรุปสิ่งที่จะทำสั้น ๆ หลังเสร็จบอกวิธีทดสอบ
- ถ้าข้อมูลไม่พอ ให้ถามก่อน ห้ามเดา
- ประมาณการภาษีเป็นตัวช่วยวางแผนเท่านั้น ไม่ใช่คำแนะนำทางภาษี
