# PBD MEMO

ระบบส่งเอกสาร PDF จาก HQ ให้พนักงาน เปิดอ่าน เซ็น หรือกดรับทราบ แล้วส่งกลับ HQ ผ่านแอป พร้อมแจ้งเตือนใน PBD Wallet (PBD CONNECT+)

## ส่วนประกอบ
| ส่วน | ที่อยู่ |
|---|---|
| หน้าเว็บ PWA | repo นี้ (GitHub Pages) `index.html`, `app.js`, `style.css`, `sw.js`, `lib/` |
| Apps Script | โปรเจกต์ "PBD MEMO" (สำเนาโค้ด `gas/Code.gs`) |
| ข้อมูล | ชีต "PBD MEMO data" แท็บ Memos, Recipients, Roles, Log |
| ไฟล์ PDF | Drive โฟลเดอร์ "PBD MEMO" → `ต้นฉบับ/<YYYY-MM>/` และ `เซ็นแล้ว/<Memo ID หัวข้อ>/<สาขา>/` |
| ผู้ใช้ | แท็บ "PBD Users" ในชีต LINE-Log (อ่านอย่างเดียว ไม่เพิ่มคอลัมน์) |
| แจ้งเตือน Wallet | ไฟล์ `line-log/Memo.gs` วางเป็นไฟล์ใหม่ในโปรเจกต์ Line-log dashboard + 1 บรรทัดใน walletMe_ + `line-log/wallet-index.patch` |

## สิทธิ์
- พนักงานทุกคนที่สถานะ "ใช้งาน" ใน PBD Users และมี LINE User ID รับเอกสารได้ เห็นเฉพาะเอกสารของตัวเอง
- **แอดมินใหญ่**: ส่ง/ติดตามทุกสาขา ยกเลิกเอกสารใดก็ได้ และกำหนดสิทธิ์ (หน้า "สิทธิ์")
- **ฝ่ายบริหาร / เลขา**: ส่งและติดตามทุกสาขา ยกเลิกเอกสารที่ตัวเองส่ง
- **แอดมินสาขา**: ส่งและติดตามเฉพาะสาขาที่ดูแล
- สิทธิ์เก็บในแท็บ Roles (ปิดสิทธิ์ได้ ไม่ลบแถว) · ติดตั้งครั้งแรกตั้ง 0001 เป็นแอดมินใหญ่

## การเซ็น
พนักงานเปิด PDF ในแอป → วาดลายเซ็น → แตะวางบนหน้าใดก็ได้ (ลากย้าย/ปรับขนาดได้ ค่าเริ่มคือท้ายหน้าสุดท้าย) → ยืนยัน
ระบบประทับลายเซ็นพร้อมชื่อจริง รหัส สาขา ทีม วันเวลา (เวลาเซิร์ฟเวอร์) และเลขที่เอกสาร ลงในไฟล์ PDF แล้วส่งกลับ
Apps Script เก็บไฟล์ในโฟลเดอร์เซ็นแล้ว บันทึกเวลา SHA-256 ของไฟล์ และอุปกรณ์ที่ใช้ในแท็บ Recipients
เอกสารแบบ "รับทราบอย่างเดียว" กดปุ่มรับทราบโดยไม่ต้องเซ็น

## ติดตั้ง
1. เปิดโปรเจกต์ Apps Script "PBD MEMO" → เลือกฟังก์ชัน `setup` → เรียกใช้ → อนุญาตสิทธิ์ (บัญชี pbdgroup.system) — สร้างแท็บ โฟลเดอร์ และแอดมินใหญ่
2. Deploy → การทำให้ใช้งานได้รายการใหม่ → เว็บแอป → ดำเนินการในฐานะ: ฉัน · ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน → คัดลอกลิงก์ `/exec`
3. LINE Developers → channel LINE Login เดียวกับ Wallet (2012225566) → เพิ่ม LIFF app ขนาด Full, scope `openid` `profile`, Endpoint URL `https://pbdgroupsystem.github.io/pbd-memo/`
4. ใส่ LIFF ID และลิงก์ `/exec` ใน `config.js` แล้วอัปโหลดขึ้น GitHub (เปิด GitHub Pages: Settings → Pages → main / root)
5. Line-log dashboard: เพิ่มไฟล์ `Memo.gs` และเพิ่ม `memoNotices: memoNoticesFor_(emp),` ข้าง `demoNotices` ใน walletMe_ → deploy Line-log → อัปโหลด index.html + sw.js ของ pbd-wallet ตาม patch
6. ทดสอบ: รัน `memoNoticeTest` (แจ้งเฉพาะบัญชี PBD Smart Office) → พร้อมแล้วรัน `memoNoticeGoLive` (ตั้งเวลาทุก 10 นาที) · ปิดด้วย `memoNoticeOff`

ทุกครั้งที่แก้หน้าเว็บ ให้เพิ่มเลข `VERSION` ใน `sw.js` และเลข `?v=` ใน index.html

## ลิขสิทธิ์ไลบรารี
`lib/pdf.min.js`, `lib/pdf.worker.min.js` — PDF.js 3.11.174 (Apache-2.0, Mozilla) · `lib/pdf-lib.min.js` — pdf-lib 1.17.1 (MIT)
