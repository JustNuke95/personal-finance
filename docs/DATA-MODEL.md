# DATA-MODEL — Personal Finance Web App

เวอร์ชัน 1.0 · 2 ธ.ค. 2026 · อ้างอิง REQUIREMENTS.md (R0–R14)
เอกสารนี้เป็นแบบของข้อมูลที่ `js/db.js` และทุกโมดูลต้องทำตาม ถ้าจะเปลี่ยน ให้แก้ไฟล์นี้ก่อนเขียนโค้ด

## สัญลักษณ์

| สัญลักษณ์ | ความหมาย |
|---|---|
| `uuid` | string รูปแบบ UUID |
| `uuid v5(key)` | UUID แบบ name-based สร้างจากคีย์ธุรกิจ ใช้กันซ้ำเมื่อสองเครื่องสร้าง record เดียวกัน · namespace เป็นค่าคงที่ของแอป (`UUID_NAMESPACE` ใน `js/db.js` ห้ามเปลี่ยน) · สร้างผ่าน `ids.*` ใน `js/db.js` เท่านั้น |
| `date` | `"YYYY-MM-DD"` วันที่ตามเวลาไทย ไม่มีโซนเวลา |
| `datetime` | ISO-8601 UTC เช่น `2026-11-25T02:15:00.000Z` |
| `satang` | จำนวนเต็ม = เงิน × 100 **ใช้กับทุกสกุลเงิน** (รวม JPY) เช่น 12,345.60 → `1234560` |
| `E6` | จำนวนเต็ม = ค่า × 1,000,000 เช่น 5.00% → `50000`, 34.82 บาท/USD → `34820000` |
| ✓ / ◐ / – | บังคับ / บังคับบางกรณี / ไม่บังคับ |

ทุกการคำนวณดอกเบี้ย เปอร์เซ็นต์ และอัตราแลกเปลี่ยน ปัดแบบ half-up เป็นสตางค์

---

## 1. Entity และ Field

### 1.0 Field กลาง (ทุก entity ที่ซิงก์ ยกเว้น AuditLog)

| Field | ชนิด | บังคับ | หมายเหตุ |
|---|---|---|---|
| id | uuid | ✓ | ปกติ v4; ใช้ v5 เมื่อระบุไว้ในแต่ละ entity |
| createdAt | datetime | ✓ | |
| updatedAt | datetime | ✓ | = ค่ามากสุดใน fieldTs |
| deviceId | uuid | ✓ | อุปกรณ์ที่แก้ล่าสุด |
| deleted | bool | ✓ | tombstone (soft delete) |
| deletedAt | datetime | – | |
| fieldTs | {field: datetime} | ✓ | เวลาแก้ล่าสุดรายช่อง ใช้ merge (ข้อ 6) |

### 1.1 Setting (ซิงก์, key-value)

| Field | ชนิด | บังคับ | ตัวอย่าง |
|---|---|---|---|
| id | uuid v5(`setting:<key>`) | ✓ | |
| key | string | ✓ | `language`, `calendarEra`, `baseCurrency`, `monthStartDay`, `backupKeepCount`, `googleClientId`, `theme` (`system` `light` `dark`), `seedCategoriesDone` (ใส่หมวดตั้งต้นแล้ว) |
| value | JSON | ✓ | `"th"`, `"BE"`, `"THB"`, `25`, `10` |

### 1.2 DeviceMeta (เฉพาะเครื่อง ไม่ซิงก์ ไม่มี field กลาง)

| Field | ชนิด | บังคับ | ตัวอย่าง |
|---|---|---|---|
| deviceId | uuid | ✓ | สร้างครั้งแรกที่เปิดแอป |
| deviceName | string | ✓ | `iPhone` |
| lastSyncAt / lastBackupAt | datetime | – | |
| driveFolderId / driveDataFileId | string | – | |
| driveLastVersion | string | – | version/modifiedTime ของไฟล์ที่อ่านล่าสุด |
| pendingCount | int | ✓ | `3` |

OAuth token อยู่ในหน่วยความจำเท่านั้น

### 1.3 ExchangeRate (ตั้งเองได้อิสระ ทุก rate เทียบกับ THB)

| Field | ชนิด | บังคับ | ตัวอย่าง |
|---|---|---|---|
| id | uuid v5(`fx:<currency>:<effectiveDate>`) | ✓ | |
| currency | string ISO 4217 | ✓ | `USD` |
| effectiveDate | date | ✓ | `2026-12-01` |
| rateE6 | int (THB ต่อ 1 หน่วย) | ✓ | `34820000` |
| note | string | – | `เรตแลกจริงที่ร้าน` |

### 1.4 Category

| Field | ชนิด | บังคับ | ตัวอย่าง | หมายเหตุ |
|---|---|---|---|---|
| id | uuid | ✓ | | ปกติ v4 · **หมวดตั้งต้น** ใช้ v5(`cat:seed:<kind>:<path>`) เช่น `cat:seed:expense:food.eatingOut` เพื่อให้สองเครื่องที่เปิดครั้งแรกพร้อมกันได้หมวดเดียวกัน (ค่าตั้งต้นอยู่ที่ `data/categories.seed.json`) |
| kind | enum `income` `expense` | ✓ | `expense` | |
| parentId | uuid → Category | – | null = หมวดหลัก | ลึกสูงสุด 2 ระดับ, kind เดียวกับหมวดแม่ |
| nameTh / nameEn | string | อย่างน้อย 1 | `อาหารนอกบ้าน` / `Eating out` | ไม่มีภาษาที่สองให้แสดงอีกภาษา |
| color / icon | string | – | `#E4572E` / `🍜` | icon = ตัวอีโมจิ 1 ตัว (เลือกจากชุดที่แอปให้) |
| order | int | ✓ | `10` | |
| active | bool | ✓ | `true` | |
| isFixed | bool | ✓ | `false` | |
| isEssential | bool | ✓ | `true` | |
| systemKey | string | – | `salary` `pvdEmployee` `pvdEmployer` `interest` `fee` `penalty` | หมวดระบบ ลบไม่ได้ |

### 1.5 Account

| Field | ชนิด | บังคับ | ตัวอย่าง |
|---|---|---|---|
| name | string | ✓ | `KBank ออมทรัพย์` |
| type | enum `bank` `cash` `ewallet` `creditCard` `savingsInvest` `pvd` | ✓ | `bank` |
| currency | string | ✓ | `THB` |
| openingBalanceSatang | int มีเครื่องหมาย | ✓ | `2500000` (บัตรที่มียอดค้าง = ค่าลบ) |
| openingDate | date | ✓ | `2026-11-01` |
| institution | string | – | `กสิกรไทย` |
| accountLast4 | string | – | `1234` |
| creditLimitSatang | satang | ◐ บัตร | `8000000` |
| statementDay / dueDay | int 1–31 | ◐ บัตร | `25` / `10` |
| includeInNetWorth | bool | ✓ | `true` |
| color, icon, order, active | | ✓ | |

### 1.6 Transaction

| Field | ชนิด | บังคับ | ตัวอย่าง | หมายเหตุ |
|---|---|---|---|---|
| type | enum `income` `expense` `transfer` | ✓ | `expense` | |
| status | enum `actual` `planned` `estimated` | ✓ | `actual` | |
| date | date | ✓ | `2026-11-28` | |
| accountId | uuid → Account | ✓ | | transfer = บัญชีต้นทาง |
| toAccountId | uuid → Account | ◐ | | transfer ต้องมี toAccountId หรือ toDebtId |
| toDebtId | uuid → Debt | ◐ | | จ่ายเงินต้นหนี้ |
| categoryId | uuid → Category | ◐ | | บังคับเมื่อ income/expense |
| amountSatang | satang > 0 | ✓ | `125000` | สกุลเงินของบัญชี ทิศทางดูจาก type |
| currency | string | ✓ | `USD` | |
| fxRateE6 | int | ◐ ไม่ใช่ THB | `34820000` | |
| fxRateSource | enum `table` `manual` `implied` | ◐ | `manual` | |
| amountThbSatang | satang | ✓ | | คำนวณครั้งเดียวตอนบันทึก |
| toAmountSatang | satang | – | | โอนข้ามสกุลเงิน |
| isCash | bool | ✓ | `true` | false = รายรับที่ไม่ใช่เงินสด (PVD) |
| description, merchant, note | string | – | | |
| paymentMethod | enum `cash` `bankTransfer` `promptPay` `debitCard` `creditCard` `autoDebit` `other` | – | | |
| attachmentIds | uuid[] | – | | |
| source | enum `manual` `payroll` `recurring` `debtPayment` `subscription` `import` | ✓ | | |
| recurringRuleId, recurringDate | uuid, date | ◐ | | |
| payrollRecordId | uuid | ◐ | | |
| debtId | uuid | ◐ | | ผูกดอกเบี้ย/ค่าธรรมเนียม/ค่าปรับ หรือการซื้อแบบผ่อน |
| debtPaymentId | uuid | ◐ | | |

รายการที่ source = `payroll` หรือ `debtPayment` แก้ได้จากหน้าต้นทางเท่านั้น

### 1.7 AccountAdjustment

| Field | ชนิด | บังคับ | ตัวอย่าง |
|---|---|---|---|
| accountId, date | uuid, date | ✓ | |
| balanceBeforeSatang | int | ✓ | `1834050` (ยอดที่แอปคำนวณตอนบันทึก) |
| balanceAfterSatang | int | ✓ | `1830000` |
| diffSatang | int มีเครื่องหมาย | ✓ | `-4050` |
| kind | enum `bankStatement` `error` `marketValue` `other` | ✓ | |
| reason | string | ✓ | |
| status | enum `active` `undone` | ✓ | |

### 1.8 RecurringRule

| Field | ชนิด | บังคับ | ตัวอย่าง |
|---|---|---|---|
| name | string | ✓ | `ออมรายเดือน` |
| template | {type, accountId, toAccountId, categoryId, amountSatang, currency, description, merchant, paymentMethod} | ✓ | |
| freq | enum `daily` `weekly` `monthly` `yearly` | ✓ | `monthly` |
| interval | int | ✓ | `1` |
| dayOfMonth / weekday / monthOfYear | int | ◐ | `26` |
| startDate / endDate | date | ✓ / – | |
| leadDays | int | ✓ | `30` |
| active | bool | ✓ | |
| subscriptionId | uuid | – | |

Planned ที่สร้างจาก rule ใช้ id = uuid v5(`rec:<ruleId>:<date>`)

### 1.9 Attachment

| Field | ชนิด | บังคับ |
|---|---|---|
| ownerEntity / ownerId | string / uuid | ✓ |
| fileName, mimeType, sizeBytes | | ✓ |
| width, height | int | – |
| sha256 | string | ✓ |
| driveFileId | string | – |
| uploadState | enum `local` `uploaded` | ✓ |
| blob | Blob (เฉพาะเครื่อง ไม่อยู่ในไฟล์ซิงก์ อัปโหลดแยกไป `PersonalFinance/Attachments`) | ✓ |

### 1.10 PayrollTemplate

| Field | ชนิด | บังคับ | ตัวอย่าง |
|---|---|---|---|
| name | string | ✓ | `บริษัท A 2027` |
| kind | enum `regular` `bonus` | ✓ | `regular` |
| effectiveFrom | `YYYY-MM` | ✓ | `2027-01` |
| defaultAccountId | uuid | ✓ | |
| pvdAccountId | uuid → Account(type pvd) | – | |
| active | bool | ✓ | |
| items[] | ตารางด้านล่าง | ✓ | |

items[]:

| Field | ชนิด | บังคับ | ตัวอย่าง |
|---|---|---|---|
| code | string | ✓ | `base` `ot` `bonus` `allowance` `wht` `sso` `pvdEe` `pvdEr` `gsl` |
| nameTh / nameEn | string | ✓ | |
| kind | enum `earning` `deduction` `employer` | ✓ | |
| calc | enum `fixed` `percent` `manual` | ✓ | |
| amountSatang | satang | ◐ fixed | |
| rateE6 + baseCodes[] | int + string[] | ◐ percent | `pvdEe`: `50000` + `["base"]` |
| minSatang / maxSatang | satang | – | |
| taxable | bool | ✓ | |
| taxTag | enum `wht` `sso` `pvd` `gsl` null | – | |
| order | int | ✓ | |

% PVD ส่วนตัวเอง (`pvdEe`) และส่วนนายจ้าง (`pvdEr`) ตั้งแยกกันได้ในแอป เปลี่ยน % กลางปีให้สร้าง template ที่ effectiveFrom ใหม่ สลิปเก่าไม่เปลี่ยน

### 1.11 PayrollRecord

| Field | ชนิด | บังคับ | ตัวอย่าง |
|---|---|---|---|
| id | uuid v5(`payroll:<month>:<runType>:<runNo>`) | ✓ | `payroll:2026-12:bonus:1` |
| month | `YYYY-MM` | ✓ | `2026-12` |
| runType | enum `regular` `bonus` `other` | ✓ | `bonus` |
| runNo | int | ✓ | `1` |
| templateId | uuid | – | |
| payDate | date | ✓ | |
| accountId | uuid | ✓ | |
| lines[] | {code, nameTh, nameEn, kind, amountSatang, taxable, taxTag} | ✓ | สำเนา ไม่ผูกกับ template |
| grossSatang / totalDeductionSatang / netSatang | satang | ✓ | |
| slipNetSatang | satang | ✓ | ไม่ตรง netSatang → เตือน |
| employerPvdSatang | satang | – | |
| incomeTxnId | uuid | ✓ | |
| pvdTxnIds[] | uuid | – | |
| attachmentIds | uuid[] | – | |

### 1.12 ภาษี

| Entity | Field | ชนิด | บังคับ |
|---|---|---|---|
| TaxYearConfig | id = uuid v5(`taxcfg:<year>`) | | ✓ |
| | taxYear | int ค.ศ. | ✓ |
| | referenceNote | string | ✓ |
| | brackets[] | {uptoSatang \| null, rateE6} | ✓ |
| | employmentExpense | {rateE6, capSatang} | ✓ |
| | deductionDefs[] | {code, nameTh, nameEn, capSatang, capRateE6, source `auto`/`manual`, taxTag} | ✓ |
| | verifiedAt | datetime | – |
| TaxYearPlan | taxYear, templateId | | ✓, – |
| | expectedBonuses[] | {month, grossSatang} | – |
| | monthOverrides[] | {month, grossSatang, whtSatang} | – |
| TaxDeductionClaim | taxYear, code, amountSatang, date | | ✓ |
| | attachmentIds, note | | – |

ค่าตั้งต้นอยู่ในไฟล์ seed JSON (ระบุปีอ้างอิง) แก้ได้ทุกค่าในแอป ห้ามฝังในโค้ดคำนวณ
เมื่อบันทึกโบนัสจริงแล้ว ยอดใน expectedBonuses ของเดือนนั้นถูกแทนด้วยยอดจริง

### 1.13 Debt

| Field | ชนิด | บังคับ | ตัวอย่าง |
|---|---|---|---|
| name, creditor | string | ✓, – | `ผ่อนรถ Yaris`, `ธนาคาร X` |
| type | enum `personalLoan` `car` `home` `creditCard` `studentLoan` `installment0` `personal` `other` | ✓ | |
| currency | string | ✓ | `THB` |
| originalPrincipalSatang | satang | ✓ | `50000000` |
| interestRateE6 | int ต่อปี | ✓ | `28500` (2.85%) |
| interestMethod | enum `reducing` `flat` `zero` | ✓ | `flat` |
| installmentSatang, termMonths, dueDay | | ✓ | `1200000`, `60`, `5` |
| startDate, endDate | date | ✓ | |
| openingDate, openingBalanceSatang, paidInstallmentsBefore | | ✓ | `2026-11-01`, `37500000`, `13` |
| prepayMode | enum `reduceTerm` `reduceInstallment` | ✓ | ค่าเริ่มต้น `reduceTerm` |
| linkedAccountId | uuid → Account | ◐ | บังคับเมื่อ type = `creditCard` หรือผ่อนบนบัตร |
| purchaseTxnId | uuid | ◐ | ผ่อนสินค้าบนบัตร |
| defaultPayFromAccountId | uuid | – | |
| status | enum `active` `paidOff` `closed` | ✓ | |
| order, note | | | |

### 1.14 DebtPayment

| Field | ชนิด | บังคับ | หมายเหตุ |
|---|---|---|---|
| id | uuid (v4; `cardBilled` ใช้ v5(`inst:<debtId>:<no>`)) | ✓ | |
| debtId | uuid | ✓ | |
| installmentNo | int | – | null = โปะเพิ่ม |
| date | date | ✓ | |
| kind | enum `regular` `partial` `extra` `cardBilled` | ✓ | |
| fromAccountId | uuid | ◐ | ไม่ใช้เมื่อ `cardBilled` |
| principalTxnId / interestTxnId / feeTxnId / penaltyTxnId | uuid | ◐ | จำนวนเงินอ่านจาก txn เหล่านี้ |
| billedPrincipalSatang | satang | ◐ `cardBilled` | ไม่มีเงินสดเคลื่อนไหว |
| note | string | – | |

### 1.15 DebtAdjustment

| Field | ชนิด | บังคับ |
|---|---|---|
| debtId, date | | ✓ |
| balanceBeforeSatang / balanceAfterSatang | satang | ✓ |
| diffSatang | int มีเครื่องหมาย | ✓ |
| kind | enum `statement` `error` `discount` `other` | ✓ |
| reason | string | ✓ |
| status | enum `active` `undone` | ✓ |

### 1.16 อื่น ๆ

| Entity | Field |
|---|---|
| PayoffPlan | method (`snowball` `avalanche` `custom`) ✓, extraMonthlySatang ✓, debtIds[] ✓, customOrder[] – |
| Budget | id = v5(`budget:<month>:<categoryId>`), month ✓, categoryId ✓, amountSatang (THB) ✓, rollover ✓ |
| SavingsGoal | name ✓, targetSatang ✓, currency ✓, targetDate ✓, accountId ✓, active ✓ |
| Subscription | name ✓, priceSatang ✓, currency ✓, cycle (`weekly` `monthly` `yearly`) ✓, chargeDay ✓, chargeMonth ◐, accountId ✓, categoryId ✓, status (`active` `cancelled`) ✓, startDate ✓, cancelledDate –, recurringRuleId ✓ |
| AuditLog (append-only) | id, at, entity, entityId, action (`create` `update` `delete` `restore` `merge` `resolve`), field, oldValue, newValue, deviceId |
| SyncConflict (เฉพาะเครื่อง) | entity, entityId, field, localValue, localTs, remoteValue, remoteTs, status (`open` `resolved`) |

ไฟล์ซิงก์บน Drive: `{ schemaVersion, writtenAt, writtenBy, data: { <entity>: [ ... ] } }`

---

## 2. ความสัมพันธ์

| ต้นทาง | สร้าง / อ้างอิง | Cardinality | กฎ |
|---|---|---|---|
| Category | Category (parentId) | 1:N | 2 ระดับ |
| Transaction | Account, Category, Attachment | N:1, N:1, 1:N | |
| PayrollTemplate | PayrollRecord | 1:N | record เก็บสำเนา lines |
| PayrollRecord | Transaction income Net (isCash=true) + income PVD ส่วนพนักงาน/นายจ้าง (isCash=false) | 1:1..3 | id txn = v5(`payroll-txn:<recordKey>:net/pvdEe/pvdEr`) |
| PayrollRecord | TaxYearConfig/Plan | N:1 ต่อปี | ภาษีดึงจาก lines ตาม taxTag |
| DebtPayment | transfer เงินต้น (→toDebtId) + expense ดอกเบี้ย/ค่าธรรมเนียม/ค่าปรับ | 1:1..4 | |
| Debt (creditCard, installment0 บนบัตร) | Account บัตร (linkedAccountId) | N:1 | ยอดหนี้มาจากบัญชีบัตร ไม่นับซ้ำ |
| Debt (installment0) | DebtPayment `cardBilled` | 1:N | สร้างอัตโนมัติเมื่อผ่านวันตัดรอบ |
| Debt | DebtAdjustment | 1:N | |
| RecurringRule | Transaction planned | 1:N | id = v5(rule+date) |
| Subscription | RecurringRule | 1:1 | ยกเลิก → rule inactive + soft delete planned ในอนาคต |
| Budget | Category | N:1 ต่อเดือน | |
| SavingsGoal | Account | N:1 | |
| ทุก entity | AuditLog | 1:N | db.js เขียนให้ |

---

## 3. กฎคำนวณ

นับเฉพาะ `deleted=false` และ Transaction `status=actual`; ยอด "คาดการณ์" แสดงแยกโดยรวม planned/estimated

### บัญชี
| ค่า | สูตร |
|---|---|
| Balance(บัญชี, D) | openingBalance + Σincome + Σtransfer เข้า (toAmount ?? amount) − Σexpense − Σtransfer ออก + Σ AccountAdjustment.diff (active) โดยนับ openingDate ≤ date ≤ D |
| การปรับยอด | ใช้ผลรวม diff; ถ้า Balance ณ วันปรับไม่เท่า balanceAfter (มีการแก้ย้อนหลัง) แสดงคำเตือน "ยอดเคลื่อน" |

### บัตรเครดิตและผ่อนบนบัตร
| ค่า | สูตร |
|---|---|
| ยอดค้างทั้งหมด | −Balance(บัตร) |
| ยอดผ่อนที่ยังไม่เรียกเก็บ | Σ Outstanding(installment0 ที่ linked บัตรนี้) |
| หนี้บัตร (revolving) | ยอดค้างทั้งหมด − ยอดผ่อนที่ยังไม่เรียกเก็บ |
| ยอดรอบบิล | −Balance(วันตัดรอบล่าสุด) − ยอดผ่อนที่ยังไม่เรียกเก็บ ณ วันตัดรอบ |
| ต้องชำระ | max(0, ยอดรอบบิล − Σtransfer เข้าบัตรหลังวันตัดรอบ) |
| รอบปัจจุบัน | Σexpense หลังวันตัดรอบ − Σincome (คืนเงิน) |
| วงเงินคงเหลือ | วงเงิน − max(0, ยอดค้างทั้งหมด) |

### หนี้
| ค่า | สูตร |
|---|---|
| Outstanding (creditCard) | หนี้บัตร (revolving) ตามตารางบน |
| Outstanding (installment0 บนบัตร) | original − Σ billedPrincipal + Σ adjustment.diff |
| Outstanding (อื่น) | openingBalance − Σtransfer toDebtId + Σ adjustment.diff (active) |
| เงินต้นที่ผ่อนแล้ว | (original − openingBalance) + Σ เงินต้น (transfer หรือ billedPrincipal) |
| ดอกเบี้ย / ค่าธรรมเนียม / ค่าปรับที่จ่าย | Σexpense ที่ debtId ตรง และ category.systemKey ตรง |
| ตรวจ (R7) | ผ่อนแล้ว (เงินต้น) + คงเหลือ = original + Σ adjustment.diff; ต่างจากยอดที่กรอก > 100 สตางค์ → เตือน |
| ตารางงวด | งวดอดีตใช้ตัวเลขจริง; งวดอนาคตคำนวณจาก Outstanding ตาม interestMethod |
| โปะเพิ่ม (`extra`) | `reduceTerm`: ค่างวดเดิม คำนวณจำนวนงวดที่เหลือใหม่ · `reduceInstallment`: วันสิ้นสุดเดิม คำนวณค่างวดใหม่ |
| ปิดหนี้ Flat ก่อนกำหนด | ส่วนลดดอกเบี้ยที่ธนาคารแจ้ง บันทึกเป็น DebtAdjustment kind `discount` |

### Net Worth และกระแสเงิน
| ค่า | สูตร |
|---|---|
| Net Worth(D) | Σ Balance_THB(บัญชี includeInNetWorth) − Σ Outstanding_THB(หนี้ที่ไม่มี linkedAccountId, status≠closed) |
| แปลง THB ของยอดคงเหลือ | ยอดสกุลเงินจริง × rate ล่าสุดที่ effectiveDate ≤ D |
| ผลจากอัตราแลกเปลี่ยน | Net Worth ส่วนที่เปลี่ยนเพราะ rate แสดงเป็นบรรทัดแยกในรายงาน |
| รายรับเงินสด | Σ income isCash=true (amountThb) |
| รายรับไม่ใช่เงินสด (PVD) | Σ income isCash=false แยกส่วนพนักงาน/นายจ้าง |
| รายจ่าย | Σ expense (amountThb) — transfer และ adjustment ไม่นับ |
| Net Cash Flow | รายรับเงินสด − รายจ่าย |
| Savings Rate | (รายรับเงินสด − รายจ่าย) ÷ รายรับเงินสด; แสดงอีกค่าที่รวม PVD คู่กัน |
| ค่าลดหย่อน PVD | Σ lines taxTag=`pvd` ส่วนพนักงาน จำกัดตามเพดานใน TaxYearConfig |

### สกุลเงิน
- amountThbSatang = round_half_up(amountSatang × rateE6 ÷ 1,000,000) คำนวณครั้งเดียวตอนบันทึก รายงานย้อนหลังจึงไม่เปลี่ยนเมื่อแก้ rate
- fxRateE6 ตั้งต้นจาก ExchangeRate ล่าสุดที่ effectiveDate ≤ วันที่รายการ แก้รายรายการได้ (`manual`); โอนข้ามสกุลใช้ `implied` = amount ÷ toAmount
- ไม่มี rate → บังคับกรอกก่อนบันทึก รายงานระบุสกุลเงินและ rate ที่ใช้

---

## 4. หมวดหมู่ตั้งต้น

F = Fixed, V = Variable, E = Essential, N = Non-essential หมวดย่อยรับ flag จากหมวดแม่ยกเว้นที่ระบุ

### รายรับ
| หมวดหลัก | หมวดย่อย |
|---|---|
| เงินเดือนและค่าจ้าง / Salary & Wages `salary` | เงินเดือนพื้นฐาน / Base salary · OT / Overtime · โบนัส / Bonus · เบี้ยเลี้ยง / Allowance · Incentive / Incentive · สวัสดิการอื่น / Other benefits |
| กองทุนสำรองเลี้ยงชีพ / Provident fund | ส่วนพนักงาน / Employee `pvdEmployee` · ส่วนนายจ้าง / Employer `pvdEmployer` |
| รายได้เสริม / Side income | ฟรีแลนซ์ / Freelance · ขายของ / Sales |
| ผลตอบแทนการลงทุน / Investment income | ดอกเบี้ยเงินฝาก / Deposit interest · เงินปันผล / Dividends · กำไรจากการขาย / Capital gains |
| เงินคืน / Refunds | คืนภาษี / Tax refund · Cashback / Cashback · คืนสินค้า / Purchase refund |
| อื่น ๆ / Other | ของขวัญ/อั่งเปา / Gifts · อื่น ๆ / Other |

### รายจ่าย
| หมวดหลัก (flag) | หมวดย่อย |
|---|---|
| อาหารและเครื่องดื่ม / Food & Drinks (V,E) | อาหารนอกบ้าน / Eating out · เดลิเวอรี / Delivery (N) · วัตถุดิบ/ซูเปอร์ / Groceries · กาแฟ/เครื่องดื่ม / Coffee & drinks (N) |
| ที่อยู่อาศัย / Housing (F,E) | ค่าเช่า / Rent · ค่าส่วนกลาง / Common fee · ซ่อมแซม/ของใช้บ้าน / Repairs & household (V) |
| สาธารณูปโภค / Utilities (F,E) | ค่าไฟ / Electricity (V) · ค่าน้ำ / Water (V) · อินเทอร์เน็ต / Internet · มือถือ / Mobile |
| เดินทาง / Transport (V,E) | น้ำมัน / Fuel · รถไฟฟ้า/รถสาธารณะ / Public transit · แท็กซี่/Grab / Taxi & ride-hailing · ทางด่วน/ที่จอด / Tolls & parking · ประกัน/ภาษีรถ / Car insurance & tax (F) · ซ่อมบำรุงรถ / Car maintenance |
| สุขภาพ / Health (V,E) | ค่ารักษา / Medical · ยา / Medicine · ประกันสุขภาพ / Health insurance (F) · ฟิตเนส / Fitness (F,N) |
| ประกันชีวิต / Life insurance (F,E) | เบี้ยประกันชีวิต / Life premium · ประกันอื่น / Other insurance |
| ช้อปปิ้ง / Shopping (V,N) | เสื้อผ้า / Clothing · ไอที/เครื่องใช้ไฟฟ้า / Electronics · ของใช้ส่วนตัว / Personal care (E) |
| บันเทิงและไลฟ์สไตล์ / Lifestyle (V,N) | Subscription/สตรีมมิง / Subscriptions (F) · ท่องเที่ยว / Travel · งานอดิเรก / Hobbies · สังสรรค์ / Socializing |
| ครอบครัว / Family (F,E) | ให้พ่อแม่ / Parents · ลูก/การศึกษาลูก / Children · สัตว์เลี้ยง / Pets (V) |
| พัฒนาตนเอง / Self-development (V,N) | คอร์สเรียน / Courses · หนังสือ / Books |
| สังคมและการให้ / Giving (V,N) | ทำบุญ/บริจาค / Donations · ของขวัญ / Gifts · ซองงาน / Event envelopes |
| การเงินและหนี้ / Finance & Debt (F,E) | ดอกเบี้ย / Interest `interest` · ค่าธรรมเนียม / Fees `fee` · ค่าปรับ/ล่าช้า / Penalties `penalty` (V) |
| ภาษีและราชการ / Tax & Government (V,E) | ภาษีจ่ายเพิ่ม / Additional tax · ค่าธรรมเนียมราชการ / Government fees |
| อื่น ๆ / Other (V,N) | อื่น ๆ / Other |

---

## 5. สถานการณ์ตัวอย่าง

ตัวเลขเป็นตัวอย่างเท่านั้น อัตราจริงมาจากค่าที่ตั้งในแอป

**① รับเงินเดือน พ.ย. 2569** — Gross 50,000.00, WHT 1,850.00, ประกันสังคม 750.00, PVD ส่วนตัว 5% 2,250.00 → Net 45,150.00; นายจ้างสมทบ 5% 2,250.00

| # | Entity | Field สำคัญ | ผล |
|---|---|---|---|
| 1 | PayrollRecord | v5(`payroll:2026-11:regular:1`), gross 5000000, deduction 485000, net 4515000, slipNet 4515000, employerPvd 225000 | |
| 2 | Transaction | income, 2026-11-25, KBank, cat salary, 4515000, isCash=true | KBank +45,150.00 · รายรับเงินสด +45,150.00 |
| 3 | Transaction | income, PVD, cat pvdEmployee, 225000, isCash=false | PVD +2,250.00 |
| 4 | Transaction | income, PVD, cat pvdEmployer, 225000, isCash=false | PVD +2,250.00 · รายรับไม่ใช่เงินสด 4,500.00 |
| 5 | Attachment, AuditLog | สลิป, create | |

**①b โบนัสแยกสลิป ธ.ค. 2569** — PayrollRecord v5(`payroll:2026-12:bonus:1`) จาก template kind `bonus` + Transaction income Net เข้า KBank; อยู่คู่กับสลิป `regular` ของเดือนเดียวกันได้

**② รูดบัตรเครดิต** 1,250.00 วันที่ 28 พ.ย. (KTC ตัดรอบวันที่ 25)

| Entity | Field สำคัญ | ผล |
|---|---|---|
| Transaction | expense, KTC, 2026-11-28, cat อาหารนอกบ้าน, 125000, paymentMethod creditCard | รายจ่าย พ.ย. +1,250.00 · ยอดค้าง KTC +1,250.00 (เข้าบิล 25 ธ.ค.) |

**③ จ่ายบัตร** 15,000.00 วันที่ 10 ธ.ค.

| Entity | Field สำคัญ | ผล |
|---|---|---|
| Transaction | transfer, KBank → toAccountId KTC, 1500000 | KBank −15,000.00 · ยอดค้าง KTC −15,000.00 · ไม่ใช่รายจ่าย |

**④ ผ่อนรถงวด 14** 12,000.00 = ต้น 10,450.00 + ดอก 1,550.00

| # | Entity | Field สำคัญ | ผล |
|---|---|---|---|
| 1 | DebtPayment | Car, งวด 14, regular, from KBank | |
| 2 | Transaction | transfer, KBank → toDebtId Car, 1045000 | หนี้รถ −10,450.00 |
| 3 | Transaction | expense, KBank, cat interest, debtId Car, 155000 | รายจ่าย +1,550.00 · KBank −12,000.00 รวม |

**⑤ ปรับยอดหนี้ด้วยมือ** — ใบแจ้งยอด 312,400.00 แอปคำนวณ 312,950.00

| Entity | Field สำคัญ | ผล |
|---|---|---|
| DebtAdjustment | Car, 2026-12-31, before 31295000, after 31240000, diff −55000, kind statement, reason | หนี้ −550.00 · Net Worth +550.00 · ไม่สร้าง Transaction · Undo → status undone |

**⑥ โอนเข้าบัญชีออม** 5,000.00

| Entity | Field สำคัญ | ผล |
|---|---|---|
| Transaction | transfer, KBank → SCB ออม, 500000 (ถ้ามาจาก RecurringRule: planned id v5 แล้วยืนยันเป็น actual) | KBank −5,000.00 · SCB +5,000.00 · เป้าหมาย % = Balance(SCB) ÷ target |

**⑦ ผ่อน 0% บนบัตร** — ซื้อโทรศัพท์ 36,000.00 / 10 เดือน ด้วย KTC วันที่ 3 ธ.ค. 2569

| # | Entity | Field สำคัญ | ผล |
|---|---|---|---|
| 1 | Transaction | expense, KTC, 2026-12-03, cat ไอที, 3600000, debtId D1 | รายจ่าย ธ.ค. +36,000.00 · วงเงินคงเหลือ −36,000.00 |
| 2 | Debt D1 | installment0, original 3600000, 10 งวด × 360000, linked KTC, purchaseTxnId | หนี้ผ่อน 36,000.00 · หนี้บัตร revolving ไม่เพิ่ม |
| 3 | DebtPayment | v5(`inst:D1:1`), cardBilled, 2026-12-25, billedPrincipal 360000 | หนี้ผ่อน 32,400.00 · ยอดรอบบิล +3,600.00 |
| 4 | Transaction | transfer KBank → KTC (จ่ายบิล) | งวด 1 = จ่ายแล้ว |

---

## 6. ซิงก์และการรวมข้อมูล

### กฎ merge
1. ดาวน์โหลดไฟล์ → merge ระดับ field ด้วย fieldTs เทียบกับ `DeviceMeta.lastSyncAt` ของเครื่องที่ merge
2. field ถูกแก้ฝั่งเดียวหลัง lastSyncAt → ใช้ฝั่งนั้น; ทั้งสองฝั่งแก้แต่ค่าเท่ากัน → ไม่ถือว่าขัดแย้ง
3. ทั้งสองฝั่งแก้หลัง lastSyncAt และค่าต่างกัน:
   - **field ที่ผู้ใช้ต้องเลือก:** `amountSatang`, `toAmountSatang`, `date`, `accountId`, `toAccountId`, `type`, `currency`, `fxRateE6` → สร้าง SyncConflict แสดงค่าที่ใหม่กว่าไว้ชั่วคราวและแจ้งผู้ใช้
   - field อื่น → ใช้ค่าที่ fieldTs ใหม่กว่า
4. `deleted=true` ชนะเสมอ (tombstone) การแก้ที่หายไปยังอยู่ใน AuditLog; กู้คืนได้ด้วย Restore เท่านั้น
5. record ที่ id เป็น v5 (เงินเดือน, planned, cardBilled, budget, setting, fx) รวมเป็น record เดียวอัตโนมัติ
6. AuditLog รวมแบบ union ตาม id
7. ก่อนเขียนขึ้น Drive ตรวจ version ไฟล์อีกครั้ง ถ้าเปลี่ยนให้ดาวน์โหลดและ merge ใหม่
8. fieldTs = max(เวลาเครื่อง, fieldTs เดิม + 1ms) กันนาฬิกาเครื่องเพี้ยน
9. ผู้ใช้เลือกค่า → ตั้ง fieldTs เป็นเวลาปัจจุบัน, AuditLog `resolve`, ปิด SyncConflict

### ตัวอย่าง
T1 = expense 120.00 หมวดเดลิเวอรี บัญชี KBank; ทั้งสองเครื่องซิงก์ล่าสุด 08:00

| เวลา | มือถือ (ออฟไลน์) | คอมพิวเตอร์ (ออฟไลน์) |
|---|---|---|
| 09:10 | amount → 150.00, note "รวมทิป" | |
| 09:15 | accountId → KTC | |
| 09:20 | | amount → 135.00, หมวด → อาหารนอกบ้าน |
| 09:30 | สร้าง T2 กาแฟ 65.00 | |
| 09:40 | | ลบ T3 |
| 09:45 | แก้ description ของ T3 | |
| 10:00 | | ออนไลน์ → เขียนไฟล์ |
| 10:30 | ออนไลน์ → merge | |

| Record.field | มือถือ | ไฟล์/คอม | ผล |
|---|---|---|---|
| T1.amountSatang | 15000 (09:10) | 13500 (09:20) | ⚠️ SyncConflict — ชั่วคราว 135.00 ให้ผู้ใช้เลือก |
| T1.accountId | KTC (09:15) | KBank (ก่อน 08:00) | KTC — แก้ฝั่งเดียว |
| T1.note | "รวมทิป" (09:10) | "" (ก่อน 08:00) | "รวมทิป" |
| T1.categoryId | เดลิเวอรี (ก่อน 08:00) | อาหารนอกบ้าน (09:20) | อาหารนอกบ้าน |
| T2 | มี | ไม่มี | เพิ่ม |
| T3 | แก้ description (09:45) | deleted (09:40) | deleted=true + แจ้งผู้ใช้ |

ถ้าคอมแก้ accountId เป็นอีกบัญชีด้วย จะเกิด SyncConflict ของ accountId อีกช่อง

---

## 7. ภาพงวดผ่อน (view model ไม่เก็บลง DB)

InstallmentCell — 1 ค่าต่อ 1 งวด ต่อหนี้ 1 ก้อน

| Field | ที่มา | ตัวอย่าง |
|---|---|---|
| no / dueDate | ตารางงวด | `14` / `2026-12-05` |
| status | `paid` ✓ · `partial` ◐ · `overdue` ! · `upcoming` ○ · `projected` ┈ · `preTracking` ▨ | `paid` |
| paidTotal | Σ txn ของ DebtPayment งวดนี้ | `1200000` |
| principal / interest / feePenalty | transfer toDebtId (หรือ billedPrincipal) / expense interest / expense fee+penalty | `1045000` / `155000` / `0` |
| balanceAfter | Outstanding หลังงวด | `31295000` |
| paidDate, paymentIds[] | DebtPayment | |
| isEstimated | true สำหรับงวดอนาคตและ preTracking | |

- preTracking (งวดก่อนเริ่มบันทึก) แบ่งต้น/ดอกตามตารางงวด กำกับ "ประมาณการ"
- โปะเพิ่ม = หมุด ◆ ระหว่างช่อง, ปรับยอด = หมุด ✎
- installment0 บนบัตร: งวดเป็น `paid` เมื่อบิลรอบนั้นจ่ายครบภายในวันครบกำหนด

```
ผ่อนรถ Yaris · THB                         งวด 14 / 60  (23.3%)
จ่ายแล้ว 168,000.00 = ต้น 146,300.00 + ดอก 21,700.00 | คงเหลือ 312,950.00
[████████████░░░░░░░░░░░░░░░░░░░░░░] % เงินต้นที่ชำระแล้ว
┌──┬──┬──┬───┬───┬───┬┈┈┈┬┈┈┈┬   ┬┈┈┈┐
│▨1│▨2│…│▨13│✓14│○15│┈16│┈17│ … │┈60│
└──┴──┴──┴───┴───┴───┴┈┈┈┴┈┈┈┴   ┴┈┈┈┘
 ช่อง = แท่งสัดส่วน: ล่างน้ำเงิน = เงินต้น, บนส้ม = ดอกเบี้ย
 ชี้/แตะ งวด 14 ▸ 5 ธ.ค. 2569 · จ่าย 12,000.00 · ต้น 10,450.00 · ดอก 1,550.00
                  · ค่าปรับ 0.00 · คงเหลือ 312,950.00 · ✓ จ่ายแล้ว
```

- สีตาม R0: เงินต้น น้ำเงิน, ดอกเบี้ย ส้ม, คงเหลือ เทา; สถานะมีไอคอนเสมอ งวดอนาคตเส้นประ
- มือถือ: 12 ช่องต่อแถว (1 แถว = 1 ปี) มีป้ายปี แตะช่องเปิด bottom sheet
- หน้ารวมหนี้แสดงการ์ดนี้ทีละก้อนตาม order
