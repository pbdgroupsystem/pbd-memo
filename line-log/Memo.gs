/* ===================== PBD MEMO → แจ้งเตือนใน Wallet (PBD CONNECT+) =====================
 * ไฟล์ใหม่ในโปรเจกต์ Line-log dashboard (เพิ่ม 19 ธ.ค. 2569) · อ่านชีต "PBD MEMO data" อย่างเดียว
 * 1) memoNoticeTick (ทุก 10 นาที): เอกสารใหม่ / ขอเตือนซ้ำ ที่ยังไม่แจ้ง → แจ้งมือถือผ่าน lvAppPush_ + บันทึกแท็บ Memo_Notices ในชีต Wallet (กันส่งซ้ำ)
 * 2) memoNoticesFor_(emp): ใช้ใน walletMe_ → กระดิ่งในแอปแสดงเอกสารที่ยังรอเซ็น/รับทราบ
 * โหมด (Script property MEMO_NOTICE_MODE): ไม่ตั้ง/off = ไม่ส่งมือถือ · test = เฉพาะ LINE ID ใน MEMO_NOTICE_TEST_IDS · live = ทุกคน
 * live นับเฉพาะเอกสารที่ส่งตั้งแต่วันที่ MEMO_NOTICE_FROM (memoNoticeGoLive ตั้งเป็นวันนี้ให้)
 * กระดิ่งในแอปทำงานทุกโหมด (อ่านอย่างเดียว ไม่ส่งอะไร)
 */
const MEMO_N = {
  SHEET: '10D7wBdbpRfSflf8BhR958-ntK_mO9ooazxGO-BGo7Fw',          // PBD MEMO data
  WALLET_SHEET: '1chyjRDMqxPel_xEwrP89IlJlaXBvrAlGlc1j-aeG4U0',   // PBD Wallet
  APP_URL: 'https://pbdgroupsystem.github.io/pbd-memo/',
  TAB: 'Memo_Notices',
  HEAD: ['เวลาแจ้ง', 'Memo ID', 'รอบ', 'รหัสพนักงาน', 'ชื่อ', 'LINE User ID', 'หัวข้อ', 'แจ้งมือถือ'],
  DONE: ['เซ็นแล้ว', 'รับทราบแล้ว'],
  MAX_PUSH: 60,       // ส่งมือถือไม่เกินกี่รายการต่อรอบ
  SHOW_DAYS: 60       // กระดิ่งแสดงเอกสารที่ส่งย้อนหลังกี่วัน
};

function mnProps_() { return PropertiesService.getScriptProperties(); }
function mnMode_() { return String(mnProps_().getProperty('MEMO_NOTICE_MODE') || 'off').trim().toLowerCase(); }
function mnCode_(c) { return String(c || '').replace(/^'/, '').trim().replace(/^0+(?=\d)/, ''); }
function mnYmd_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Bangkok', 'yyyy-MM-dd') : String(v || '').slice(0, 10); }
function mnStamp_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Bangkok', 'yyyy-MM-dd HH:mm') : String(v || ''); }

/** อ่านเอกสารที่ใช้งานอยู่ + ผู้รับที่ยังไม่ดำเนินการ (อ่านอย่างเดียว) */
function mnPending_() {
  const ss = SpreadsheetApp.openById(MEMO_N.SHEET);
  const ms = ss.getSheetByName('Memos'), rs = ss.getSheetByName('Recipients');
  if (!ms || !rs || ms.getLastRow() < 2 || rs.getLastRow() < 2) return [];
  const memos = {};
  // Memos: A ID · B วันที่ส่ง · C หัวข้อ · E ประเภท · F กำหนดเซ็น · O สถานะ
  ms.getRange(2, 1, ms.getLastRow() - 1, 15).getValues().forEach(r => {
    if (r[0] && String(r[14] || 'ใช้งาน') === 'ใช้งาน') memos[r[0]] = { title: String(r[2]), day: mnYmd_(r[1]), type: String(r[4] || 'เซ็น'), due: mnYmd_(r[5]) };
  });
  const out = [];
  // Recipients: A ID · B รหัส · C ชื่อ · D ชื่อเล่น · G LINE ID · H สถานะ · N ขอเตือนซ้ำเมื่อ
  rs.getRange(2, 1, rs.getLastRow() - 1, 14).getValues().forEach(r => {
    const m = memos[r[0]];
    if (!m || MEMO_N.DONE.indexOf(String(r[7])) >= 0) return;
    out.push({ id: String(r[0]), code: String(r[1]).replace(/^'/, ''), name: String(r[3] || r[2]), uid: String(r[6] || ''),
      round: r[13] ? mnStamp_(r[13]) : 'ใหม่', title: m.title, day: m.day, type: m.type, due: m.due });
  });
  return out;
}

function mnSheet_() {
  const ss = SpreadsheetApp.openById(MEMO_N.WALLET_SHEET);
  let sh = ss.getSheetByName(MEMO_N.TAB);
  if (!sh) { sh = ss.insertSheet(MEMO_N.TAB); sh.appendRow(MEMO_N.HEAD); sh.setFrozenRows(1); sh.getRange('D:D').setNumberFormat('@'); }
  return sh;
}

/** ตัวตั้งเวลา (ทุก 10 นาที): แจ้งมือถือเอกสารใหม่ / ขอเตือนซ้ำ */
function memoNoticeTick() {
  const mode = mnMode_();
  if (mode !== 'live' && mode !== 'test') return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    const p = mnProps_();
    const test = mode === 'test' ? String(p.getProperty('MEMO_NOTICE_TEST_IDS') || '').split(/[\s,]+/).filter(String) : null;
    const from = mode === 'live' ? String(p.getProperty('MEMO_NOTICE_FROM') || '') : '';
    const sh = mnSheet_();
    const sent = {};
    if (sh.getLastRow() > 1) sh.getRange(2, 2, sh.getLastRow() - 1, 3).getValues().forEach(r => { sent[r[0] + '|' + mnCode_(r[2]) + '|' + mnStamp_(r[1])] = 1; });
    const rows = [];
    mnPending_().forEach(d => {
      if (rows.length >= MEMO_N.MAX_PUSH) return;
      if (!/^U[0-9a-f]{32}$/.test(d.uid)) return;
      if (test && test.indexOf(d.uid) < 0) return;
      if (from && d.day < from) return;
      if (sent[d.id + '|' + mnCode_(d.code) + '|' + d.round]) return;
      const isNew = d.round === 'ใหม่';
      const what = d.type === 'รับทราบ' ? 'รับทราบ' : 'เซ็น';
      const n = lvAppPush_(d.uid, {
        kind: 'notice', id: 'memo-' + d.id,
        title: isNew ? '📄 เอกสารใหม่จาก HQ (รอ' + what + ')' : '⏰ เตือน: เอกสารรอ' + what,
        body: d.title + (d.due ? ' · กำหนด ' + d.due : ''),
        url: MEMO_N.APP_URL + '?memo=' + encodeURIComponent(d.id)
      });
      rows.push([new Date(), d.id, d.round, "'" + d.code, d.name, d.uid, d.title, n ? 'ส่ง ' + n + ' เครื่อง' : 'ไม่มีเครื่องที่เปิดรับ']);
    });
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
    if (rows.length) console.log('memoNoticeTick: แจ้ง ' + rows.length + ' รายการ');
  } catch (e) {
    console.error('memoNoticeTick: ' + e.message);
  } finally { lock.releaseLock(); }
}

/** ใช้ใน walletMe_: เอกสารที่พนักงานคนนี้ยังไม่เซ็น/รับทราบ — ผิดพลาดอะไรก็คืน [] ไม่ให้หน้า Wallet พัง */
function memoNoticesFor_(emp) {
  try {
    if (!emp || !emp.empId) return [];
    const cache = CacheService.getScriptCache();
    let all = null;
    const hit = cache.get('memo_pending');
    if (hit) all = JSON.parse(hit);
    else {
      const minDay = Utilities.formatDate(new Date(Date.now() - MEMO_N.SHOW_DAYS * 864e5), 'Asia/Bangkok', 'yyyy-MM-dd');
      all = mnPending_().filter(d => d.day >= minDay).map(d => [mnCode_(d.code), d.id, d.title, d.type, d.day, d.due, d.round]);
      try { cache.put('memo_pending', JSON.stringify(all), 180); } catch (e) { }
    }
    const k = mnCode_(emp.empId);
    return all.filter(a => a[0] === k).map(a => ({
      key: a[1] + '|' + a[6], id: a[1], title: a[2], type: a[3], date: a[4], due: a[5],
      url: MEMO_N.APP_URL + '?memo=' + encodeURIComponent(a[1])
    })).reverse().slice(0, 30);
  } catch (e) { return []; }
}

/** ตรวจแบบไม่ส่ง: ตอนนี้มีกี่รายการรอแจ้ง */
function memoNoticeDry() {
  const all = mnPending_();
  console.log('ผู้รับที่ยังไม่เซ็น/รับทราบทั้งหมด ' + all.length + ' รายการ · โหมดตอนนี้ ' + mnMode_());
  all.slice(0, 10).forEach(d => console.log(d.id + ' ' + d.code + ' ' + d.name + ' รอบ ' + d.round + ' · ' + d.title));
}

/** ทดสอบ: แจ้งเฉพาะ LINE ID ที่ระบุ (ค่าเริ่ม = บัญชี PBD Smart Office) แล้วรัน 1 รอบ */
function memoNoticeTest() {
  const p = mnProps_();
  if (!p.getProperty('MEMO_NOTICE_TEST_IDS')) p.setProperty('MEMO_NOTICE_TEST_IDS', 'Ue76b5e9e4618f51a0fabdfee34f70037');
  p.setProperty('MEMO_NOTICE_MODE', 'test');
  memoNoticeTick();
}

/** เปิดใช้จริง: นับเฉพาะเอกสารที่ส่งตั้งแต่วันนี้ + ตั้งเวลาทุก 10 นาที */
function memoNoticeGoLive() {
  const p = mnProps_();
  p.setProperty('MEMO_NOTICE_FROM', Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd'));
  p.setProperty('MEMO_NOTICE_MODE', 'live');
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'memoNoticeTick').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('memoNoticeTick').timeBased().everyMinutes(10).create();
}

/** ปิด: หยุดตัวตั้งเวลา (ข้อมูลในแท็บ Memo_Notices คงไว้) */
function memoNoticeOff() {
  mnProps_().setProperty('MEMO_NOTICE_MODE', 'off');
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'memoNoticeTick').forEach(t => ScriptApp.deleteTrigger(t));
}
