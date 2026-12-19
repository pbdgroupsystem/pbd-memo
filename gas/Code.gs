/**
 * PBD MEMO — ส่งเอกสาร PDF ให้พนักงาน เซ็น/รับทราบ แล้วส่งกลับ HQ
 * Apps Script โปรเจกต์ "PBD MEMO" (บัญชี pbdgroup.system) · ข้อมูลอยู่ในชีตแยก "PBD MEMO data"
 *
 * แท็บ: Memos (เอกสาร) · Recipients (ผู้รับรายคน) · Roles (สิทธิ์ผู้จัดการ) · Log (ประวัติ)
 * ผู้ใช้: อ่านจากแท็บ "PBD Users" ในชีต LINE-Log (อ่านอย่างเดียว) จับคู่ด้วย LINE User ID
 * ไฟล์: โฟลเดอร์ Drive "PBD MEMO" → ต้นฉบับ/<YYYY-MM>/ และ เซ็นแล้ว/<Memo ID หัวข้อ>/<สาขา>/
 *       ไฟล์เป็นส่วนตัวของบัญชีเจ้าของ เปิดดูผ่านแอปที่ตรวจสิทธิ์เท่านั้น
 * แจ้งเตือน Wallet: โค้ด Memo.gs ในโปรเจกต์ Line-log อ่านแท็บ Memos/Recipients ของชีตนี้ (อ่านอย่างเดียว)
 *
 * ติดตั้ง: เลือกฟังก์ชัน setup แล้วกด เรียกใช้ (อนุญาตสิทธิ์) → Deploy เป็น Web app (Execute as Me, Anyone)
 */

const MEMO = {
  TZ: 'Asia/Bangkok',
  SHEET_ID: '10D7wBdbpRfSflf8BhR958-ntK_mO9ooazxGO-BGo7Fw',          // PBD MEMO data
  LINE_CHANNEL_ID: '2012225566',                                   // LINE Login channel เดียวกับ Wallet / Demo
  USERS_SHEET: '1mwpfhpViX1u4byMsEcn8atIfeMGXfgZhIMHerRhCBZw',     // LINE-Log (แท็บ PBD Users) อ่านอย่างเดียว
  USERS_TAB: 'PBD Users',
  BRANCHES: ['DLG', 'APT', 'ZH', 'SD', 'LS', 'JK', 'NT', 'TG', 'OF'],
  ROLES: ['แอดมินใหญ่', 'ฝ่ายบริหาร', 'เลขา', 'แอดมินสาขา'],
  SEED_SUPER: ['0001'],                                             // แอดมินใหญ่เริ่มต้น (อ๊อด IT)
  MAX_MB: 10,                                                       // ขนาด PDF ต้นฉบับสูงสุด
  MAX_SIGNED_MB: 20,
  ST: { NEW: 'ยังไม่เปิด', OPEN: 'เปิดแล้ว', SIGNED: 'เซ็นแล้ว', ACK: 'รับทราบแล้ว' },
  TYPE: { SIGN: 'เซ็น', ACK: 'รับทราบ' },
  HEAD: {
    Memos: ['Memo ID', 'วันที่ส่ง', 'หัวข้อ', 'รายละเอียด', 'ประเภท', 'กำหนดเซ็น', 'ไฟล์ต้นฉบับ (Drive ID)', 'ชื่อไฟล์', 'ขนาด (KB)',
      'ส่งถึง', 'จำนวนผู้รับ', 'ผู้ส่ง รหัส', 'ผู้ส่ง ชื่อ', 'บทบาทผู้ส่ง', 'สถานะ', 'ยกเลิกโดย', 'ยกเลิกเมื่อ', 'โฟลเดอร์เซ็นแล้ว (Drive ID)'],
    Recipients: ['Memo ID', 'รหัสพนักงาน', 'ชื่อ', 'ชื่อเล่น', 'สาขา', 'ทีม', 'LINE User ID', 'สถานะ', 'เปิดครั้งแรก', 'เซ็น/รับทราบเมื่อ',
      'ไฟล์เซ็นแล้ว (Drive ID)', 'SHA-256', 'อุปกรณ์', 'ขอเตือนซ้ำเมื่อ', 'ขอเตือนโดย'],
    Roles: ['รหัสพนักงาน', 'ชื่อ', 'บทบาท', 'สาขาที่ดูแล', 'สถานะ', 'แก้ไขโดย', 'อัปเดตล่าสุด'],
    Log: ['เวลา', 'รหัสพนักงาน', 'ชื่อ', 'การกระทำ', 'Memo ID', 'รายละเอียด']
  }
};
// คอลัมน์ (เริ่ม 0)
const MC = { ID: 0, DATE: 1, TITLE: 2, DETAIL: 3, TYPE: 4, DUE: 5, FILE: 6, FNAME: 7, KB: 8, TO: 9, COUNT: 10, BYCODE: 11, BYNAME: 12, BYROLE: 13, STATUS: 14, CXBY: 15, CXAT: 16, SFOLDER: 17 };
const RC = { ID: 0, CODE: 1, NAME: 2, NICK: 3, BRANCH: 4, TEAM: 5, UID: 6, ST: 7, OPENED: 8, DONE: 9, SFILE: 10, SHA: 11, DEVICE: 12, REMIND: 13, REMINDBY: 14 };

/* ===================== ติดตั้ง ===================== */
/** สร้างแท็บ หัวตาราง โฟลเดอร์ Drive และแอดมินใหญ่เริ่มต้น · รันซ้ำได้ ไม่ลบข้อมูลเดิม */
function setup() {
  const ss = ss_();
  Object.keys(MEMO.HEAD).forEach(t => sheet_(t));
  const blank = ss.getSheetByName('Sheet1') || ss.getSheetByName('แผ่น1') || ss.getSheetByName('ชีต1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);   // แท็บเปล่าที่ Google สร้างให้ตอนสร้างไฟล์
  const root = rootFolder_();
  folderIn_(root, 'ต้นฉบับ'); folderIn_(root, 'เซ็นแล้ว');
  const roles = sheet_('Roles');
  if (roles.getLastRow() < 2) {
    const users = usersAll_();
    MEMO.SEED_SUPER.forEach(code => {
      const u = users.find(x => normCode_(x.code) === normCode_(code));
      roles.appendRow(["'" + code, u ? u.name : '', 'แอดมินใหญ่', 'ทุกสาขา', 'ใช้งาน', 'ติดตั้งระบบ', now_()]);
    });
  }
  const msg = 'ติดตั้งเรียบร้อย\nโฟลเดอร์ไฟล์: ' + root.getUrl() + '\nผู้ใช้ใน PBD Users: ' + usersAll_().length + ' คน';
  console.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { }
}

function checkUsers() {
  CacheService.getScriptCache().remove('memo_users');
  const us = usersAll_();
  const withLine = us.filter(u => u.lineId).length;
  const msg = 'PBD Users: ใช้งาน ' + us.length + ' คน · มี LINE ' + withLine + ' คน\nตัวอย่าง: ' + us.slice(0, 3).map(u => u.code + ' ' + u.name + ' (' + u.branch + ')').join(', ');
  console.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { }
}

/* ===================== Web app ===================== */
function doGet() {
  return json_({ ok: true, app: 'PBD MEMO', time: now_() });
}

function doPost(e) {
  let q = {};
  try { q = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return json_({ ok: false, error: 'ข้อมูลที่ส่งมาไม่ถูกต้อง' }); }
  try {
    const me = auth_(q.token);
    if (!me.ok) return json_(me);
    const fn = API[q.op];
    if (!fn) return json_({ ok: false, error: 'ไม่รู้จักคำสั่ง ' + q.op });
    return json_(fn(me, q));
  } catch (err) {
    console.error(q.op + ': ' + (err && err.stack || err));
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

const API = {
  /** ข้อมูลผู้ใช้ + กล่องเอกสาร */
  me(me) {
    return { ok: true, me: pub_(me.user), role: me.role, serverTime: Date.now(), inbox: inbox_(me.user) };
  },

  /** เปิดเอกสาร (ผู้รับ) → ไฟล์ต้นฉบับ หรือฉบับเซ็นแล้วของตัวเอง · ครั้งแรกบันทึก "เปิดแล้ว" */
  open(me, q) {
    const memo = memoById_(q.id);
    if (!memo || memo.status !== 'ใช้งาน') return { ok: false, error: 'ไม่พบเอกสารนี้ หรือเอกสารถูกยกเลิกแล้ว' };
    const rec = recFind_(q.id, me.user.code);
    if (!rec) return { ok: false, error: 'เอกสารนี้ไม่ได้ส่งถึงคุณ' };
    if (rec.st === MEMO.ST.NEW) {
      withLock_(() => {
        const sh = sheet_('Recipients');
        sh.getRange(rec.row, RC.ST + 1, 1, 2).setValues([[MEMO.ST.OPEN, new Date()]]);
      });
      rec.st = MEMO.ST.OPEN; rec.opened = now_();
      log_(me.user, 'เปิดเอกสาร', q.id, '');
    }
    const fileId = rec.sfile || memo.file;
    return { ok: true, memo: memoPub_(memo), rec: recPub_(rec), pdf: pdfB64_(fileId), signedCopy: !!rec.sfile, serverTime: Date.now() };
  },

  /** เซ็น (ส่ง PDF ที่ประทับลายเซ็นแล้ว) หรือ รับทราบ */
  sign(me, q) {
    const memo = memoById_(q.id);
    if (!memo || memo.status !== 'ใช้งาน') return { ok: false, error: 'ไม่พบเอกสารนี้ หรือเอกสารถูกยกเลิกแล้ว' };
    return withLock_(() => {
      const rec = recFind_(q.id, me.user.code);
      if (!rec) return { ok: false, error: 'เอกสารนี้ไม่ได้ส่งถึงคุณ' };
      if (rec.st === MEMO.ST.SIGNED || rec.st === MEMO.ST.ACK) return { ok: false, error: 'คุณดำเนินการเอกสารนี้แล้ว' };
      const sh = sheet_('Recipients');
      const device = String(q.device || '').slice(0, 120);
      if (memo.type === MEMO.TYPE.ACK) {
        sh.getRange(rec.row, RC.ST + 1, 1, 6).setValues([[MEMO.ST.ACK, rec.openedRaw || new Date(), new Date(), '', '', device]]);
        log_(me.user, 'รับทราบ', q.id, '');
        return { ok: true, status: MEMO.ST.ACK, doneAt: now_() };
      }
      const bytes = Utilities.base64Decode(String(q.pdf || ''));
      if (bytes.length < 100 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== '%PDF') return { ok: false, error: 'ไฟล์ที่เซ็นไม่ใช่ PDF' };
      if (bytes.length > MEMO.MAX_SIGNED_MB * 1048576) return { ok: false, error: 'ไฟล์ใหญ่เกิน ' + MEMO.MAX_SIGNED_MB + ' MB' };
      const folder = signedFolder_(memo, rec.branch || 'ไม่ระบุสาขา');
      const name = safeName_(memo.title + ' - ' + me.user.code + ' ' + (me.user.name || me.user.nick)) + '.pdf';
      const file = folder.createFile(Utilities.newBlob(bytes, 'application/pdf', name));
      const sha = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
      sh.getRange(rec.row, RC.ST + 1, 1, 6).setValues([[MEMO.ST.SIGNED, rec.openedRaw || new Date(), new Date(), file.getId(), sha, device]]);
      log_(me.user, 'เซ็นเอกสาร', q.id, name);
      return { ok: true, status: MEMO.ST.SIGNED, doneAt: now_() };
    });
  },

  /* ---------- ผู้จัดการ ---------- */
  /** รายชื่อพนักงาน สาขา ทีม ที่ส่งได้ตามสิทธิ์ */
  targets(me) {
    needRole_(me);
    const scope = scope_(me);
    const staff = usersAll_().filter(u => scope.indexOf(u.branch) >= 0)
      .map(u => ({ code: u.code, name: u.name, nick: u.nick, branch: u.branch, team: u.team, pos: u.pos, line: !!u.lineId }));
    return { ok: true, branches: scope, staff: staff };
  },

  /** ส่งเอกสารใหม่ */
  send(me, q) {
    needRole_(me);
    const title = String(q.title || '').trim().slice(0, 200);
    if (!title) return { ok: false, error: 'กรุณาใส่หัวข้อเอกสาร' };
    const type = q.type === MEMO.TYPE.ACK ? MEMO.TYPE.ACK : MEMO.TYPE.SIGN;
    const bytes = Utilities.base64Decode(String(q.pdf || ''));
    if (bytes.length < 100 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== '%PDF') return { ok: false, error: 'กรุณาเลือกไฟล์ PDF' };
    if (bytes.length > MEMO.MAX_MB * 1048576) return { ok: false, error: 'ไฟล์ใหญ่เกิน ' + MEMO.MAX_MB + ' MB' };
    const due = /^\d{4}-\d{2}-\d{2}$/.test(String(q.due || '')) ? String(q.due) : '';

    const scope = scope_(me);
    const t = q.targets || {};
    const bset = (t.branches || []).filter(b => scope.indexOf(b) >= 0);
    const tset = (t.teams || []).map(String);
    const cset = (t.codes || []).map(normCode_);
    const users = usersAll_().filter(u => scope.indexOf(u.branch) >= 0);
    const picked = users.filter(u => bset.indexOf(u.branch) >= 0 || (u.team && tset.indexOf(u.branch + '|' + u.team) >= 0) || cset.indexOf(normCode_(u.code)) >= 0);
    const seen = {}, recs = [], noLine = [];
    picked.forEach(u => {
      const k = normCode_(u.code);
      if (!k || seen[k]) return; seen[k] = 1;
      if (!u.lineId) { noLine.push(u.code + ' ' + (u.nick || u.name)); return; }
      recs.push(u);
    });
    if (!recs.length) return { ok: false, error: 'ไม่มีผู้รับที่ส่งได้ (ผู้รับต้องมี LINE User ID ใน PBD Users)' };

    const id = newId_();
    const month = Utilities.formatDate(new Date(), MEMO.TZ, 'yyyy-MM');
    const fname = safeName_(String(q.fileName || title).replace(/\.pdf$/i, '')) + '.pdf';
    const file = folderIn_(folderIn_(rootFolder_(), 'ต้นฉบับ'), month).createFile(Utilities.newBlob(bytes, 'application/pdf', id + ' ' + fname));
    const toText = [
      bset.length ? 'สาขา ' + bset.join(', ') : '',
      tset.length ? 'ทีม ' + tset.map(x => x.split('|')[1]).join(', ') : '',
      cset.length ? 'รายคน ' + cset.length + ' คน' : ''
    ].filter(String).join(' · ');

    withLock_(() => {
      sheet_('Memos').appendRow([id, new Date(), title, String(q.detail || '').slice(0, 2000), type, due, file.getId(), fname,
        Math.round(bytes.length / 1024), toText, recs.length, "'" + me.user.code, me.user.name || me.user.nick, me.role.role, 'ใช้งาน', '', '', '']);
      const rows = recs.map(u => [id, "'" + u.code, u.name, u.nick, u.branch, u.team, u.lineId, MEMO.ST.NEW, '', '', '', '', '', '', '']);
      const sh = sheet_('Recipients');
      sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
    });
    log_(me.user, 'ส่งเอกสาร', id, title + ' → ' + recs.length + ' คน');
    return { ok: true, id: id, count: recs.length, noLine: noLine };
  },

  /** รายการเอกสารตามสิทธิ์ พร้อมนับสถานะ (แอดมินสาขานับเฉพาะผู้รับในสาขาตัวเอง) */
  list(me) {
    needRole_(me);
    const scope = scope_(me), all = scope.length >= MEMO.BRANCHES.length;
    const memos = memosAll_();
    const cnt = {};
    recsAll_().forEach(r => {
      if (!all && scope.indexOf(r.branch) < 0) return;
      const c = cnt[r.id] || (cnt[r.id] = { total: 0, opened: 0, done: 0 });
      c.total++;
      if (r.st !== MEMO.ST.NEW) c.opened++;
      if (r.st === MEMO.ST.SIGNED || r.st === MEMO.ST.ACK) c.done++;
    });
    const out = memos.filter(m => cnt[m.id] || normCode_(m.byCode) === normCode_(me.user.code))
      .map(m => Object.assign(memoPub_(m), { counts: cnt[m.id] || { total: 0, opened: 0, done: 0 } }))
      .reverse();
    return { ok: true, memos: out };
  },

  /** รายละเอียดเอกสาร + สถานะผู้รับตามสิทธิ์ */
  memo(me, q) {
    needRole_(me);
    const memo = memoById_(q.id);
    if (!memo) return { ok: false, error: 'ไม่พบเอกสาร' };
    const scope = scope_(me);
    const recs = recsAll_().filter(r => r.id === q.id && scope.indexOf(r.branch) >= 0).map(recPub_);
    if (!recs.length && normCode_(memo.byCode) !== normCode_(me.user.code)) return { ok: false, error: 'ไม่มีสิทธิ์ดูเอกสารนี้' };
    return { ok: true, memo: memoPub_(memo), recs: recs, canCancel: canCancel_(me, memo) };
  },

  /** ไฟล์ PDF: ต้นฉบับ (ไม่ใส่ code) หรือฉบับเซ็นแล้วของพนักงาน (ใส่ code) */
  pdf(me, q) {
    needRole_(me);
    const memo = memoById_(q.id);
    if (!memo) return { ok: false, error: 'ไม่พบเอกสาร' };
    const scope = scope_(me);
    if (!q.code) {
      const any = recsAll_().some(r => r.id === q.id && scope.indexOf(r.branch) >= 0);
      if (!any && normCode_(memo.byCode) !== normCode_(me.user.code)) return { ok: false, error: 'ไม่มีสิทธิ์ดูเอกสารนี้' };
      return { ok: true, pdf: pdfB64_(memo.file), name: memo.fname };
    }
    const rec = recFind_(q.id, q.code);
    if (!rec || scope.indexOf(rec.branch) < 0) return { ok: false, error: 'ไม่มีสิทธิ์ดูไฟล์นี้' };
    if (!rec.sfile) return { ok: false, error: 'พนักงานคนนี้ยังไม่ได้เซ็น' };
    log_(me.user, 'ดูฉบับเซ็น', q.id, rec.code + ' ' + rec.name);
    return { ok: true, pdf: pdfB64_(rec.sfile), name: safeName_(memo.title + ' - ' + rec.code + ' ' + rec.name) + '.pdf' };
  },

  /** ขอเตือนซ้ำผู้ที่ยังไม่ดำเนินการ (Wallet ส่งแจ้งเตือนรอบถัดไป ภายใน 10 นาที) */
  remind(me, q) {
    needRole_(me);
    const memo = memoById_(q.id);
    if (!memo || memo.status !== 'ใช้งาน') return { ok: false, error: 'ไม่พบเอกสาร หรือถูกยกเลิกแล้ว' };
    const scope = scope_(me), codes = (q.codes || []).map(normCode_);
    let n = 0;
    withLock_(() => {
      const sh = sheet_('Recipients');
      const stamp = new Date();
      recsAll_().forEach(r => {
        if (r.id !== q.id || scope.indexOf(r.branch) < 0) return;
        if (r.st === MEMO.ST.SIGNED || r.st === MEMO.ST.ACK) return;
        if (codes.length && codes.indexOf(normCode_(r.code)) < 0) return;
        sh.getRange(r.row, RC.REMIND + 1, 1, 2).setValues([[stamp, me.user.code + ' ' + (me.user.nick || me.user.name)]]);
        n++;
      });
    });
    log_(me.user, 'ขอเตือนซ้ำ', q.id, n + ' คน');
    return { ok: true, count: n };
  },

  /** ยกเลิกเอกสาร (แอดมินใหญ่ ฝ่ายบริหาร เลขา ทุกฉบับ · แอดมินสาขาเฉพาะที่ตัวเองส่ง) — ไม่ลบข้อมูล ผู้รับจะไม่เห็นเอกสารนี้อีก */
  cancel(me, q) {
    needRole_(me);
    const memo = memoById_(q.id);
    if (!memo) return { ok: false, error: 'ไม่พบเอกสาร' };
    if (!canCancel_(me, memo)) return { ok: false, error: 'แอดมินสาขายกเลิกได้เฉพาะเอกสารที่ตัวเองส่ง' };
    withLock_(() => {
      sheet_('Memos').getRange(memo.row, MC.STATUS + 1, 1, 3).setValues([['ยกเลิก', me.user.code + ' ' + (me.user.nick || me.user.name), new Date()]]);
    });
    log_(me.user, 'ยกเลิกเอกสาร', q.id, String(q.reason || '').slice(0, 300));
    return { ok: true };
  },

  /* ---------- สิทธิ์ (แอดมินใหญ่) ---------- */
  roles(me) {
    needSuper_(me);
    const own = rolesAll_(), seen = {};
    const out = own.map(r => { seen[normCode_(r.code)] = 1; return { code: r.code, name: r.name, role: r.role, branches: r.branchesText, status: r.status, source: 'ตั้งเอง', by: r.by, at: r.at }; });
    usersAll_().forEach(u => {
      if (seen[normCode_(u.code)]) return;
      const d = posRole_(u.pos);
      if (d) out.push({ code: u.code, name: u.name || u.nick, role: d.role, branches: d.role === 'แอดมินสาขา' ? d.branches.join(',') : 'ทุกสาขา', status: 'ใช้งาน', source: 'ตามตำแหน่ง', pos: u.pos });
    });
    return { ok: true, roles: out, branches: MEMO.BRANCHES, roleNames: MEMO.ROLES };
  },

  roleSave(me, q) {
    needSuper_(me);
    const code = normCode_(q.code);
    const u = usersAll_().find(x => normCode_(x.code) === code);
    if (!u) return { ok: false, error: 'ไม่พบรหัสพนักงานนี้ใน PBD Users' };
    const role = MEMO.ROLES.indexOf(q.role) >= 0 ? q.role : '';
    const status = q.status === 'ปิด' ? 'ปิด' : 'ใช้งาน';
    if (!role && status === 'ใช้งาน') return { ok: false, error: 'กรุณาเลือกบทบาท' };
    let br = 'ทุกสาขา';
    if (role === 'แอดมินสาขา') {
      const list = (q.branches || []).filter(b => MEMO.BRANCHES.indexOf(b) >= 0);
      if (!list.length) return { ok: false, error: 'กรุณาเลือกสาขาที่ดูแล' };
      br = list.join(',');
    }
    if (status === 'ปิด' && code === normCode_(me.user.code)) return { ok: false, error: 'ปิดสิทธิ์ตัวเองไม่ได้' };
    withLock_(() => {
      const sh = sheet_('Roles');
      const found = rolesAll_().find(r => normCode_(r.code) === code);
      const d = posRole_(u.pos);
      const row = ["'" + u.code, u.name || u.nick, role || (found ? found.role : d ? d.role : ''), br, status, me.user.code + ' ' + (me.user.nick || me.user.name), new Date()];
      if (found) sh.getRange(found.row, 1, 1, row.length).setValues([row]);
      else sh.appendRow(row);
    });
    log_(me.user, 'แก้สิทธิ์', '', u.code + ' ' + (u.nick || u.name) + ' → ' + (status === 'ปิด' ? 'ปิด' : role + ' ' + br));
    return API.roles(me);
  }
};

/* ===================== ตัวตน / สิทธิ์ ===================== */
function auth_(token) {
  token = String(token || '');
  if (!token) return { ok: false, code: 'LOGIN', error: 'กรุณาเข้าสู่ระบบ LINE' };
  const cache = CacheService.getScriptCache();
  const ck = 'tk_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  let sub = cache.get(ck);
  if (!sub) {
    const res = UrlFetchApp.fetch('https://api.line.me/oauth2/v2.1/verify', {
      method: 'post', muteHttpExceptions: true,
      payload: { id_token: token, client_id: PropertiesService.getScriptProperties().getProperty('LINE_CHANNEL_ID') || MEMO.LINE_CHANNEL_ID }
    });
    if (res.getResponseCode() !== 200) return { ok: false, code: 'LOGIN', error: 'การเข้าสู่ระบบหมดอายุ กรุณาเปิดแอปใหม่' };
    const j = JSON.parse(res.getContentText());
    sub = j.sub;
    const ttl = Math.max(30, Math.min(600, Math.floor((j.exp * 1000 - Date.now()) / 1000)));
    cache.put(ck, sub, ttl);
  }
  const user = usersAll_().find(u => u.lineId === sub);
  if (!user) return { ok: false, code: 'NOUSER', lineId: sub, error: 'ยังไม่พบ LINE ของคุณในระบบ PBD Users กรุณาแจ้งผู้ดูแลระบบพร้อม LINE User ID นี้' };
  return { ok: true, user: user, role: roleOf_(user) };
}

/** บทบาท: แถวในแท็บ Roles (ตั้งเอง / ปิดสิทธิ์) ชนะเสมอ · ถ้าไม่มีแถว ใช้บทบาทจากตำแหน่งใน PBD Users */
function roleOf_(user) {
  const own = rolesAll_().find(r => normCode_(r.code) === normCode_(user.code));
  let base = null;
  if (own) {
    if (own.status === 'ปิด' || MEMO.ROLES.indexOf(own.role) < 0) return null;
    base = { role: own.role, branches: own.branches, source: 'ตั้งเอง' };
  } else base = posRole_(user.pos);
  if (!base) return null;
  const branches = base.role === 'แอดมินสาขา' ? base.branches : MEMO.BRANCHES.slice();
  if (!branches.length) return null;
  return { role: base.role, branches: branches, super: base.role === 'แอดมินใหญ่', source: base.source || 'ตามตำแหน่ง' };
}
/** อ่านบทบาทจากตำแหน่ง (PBD Users คอลัมน์ ตำแหน่ง) · มีหลายตำแหน่งใช้บทบาทที่สูงสุด
 *  ผู้ดูแลระบบ / Super admin → แอดมินใหญ่ · ประธาน / ผู้บริหาร → ฝ่ายบริหาร · เลขา → เลขา · แอดมินสาขาXX → แอดมินสาขา (สาขา XX, HQ = DLG) */
function posRole_(pos) {
  pos = String(pos || '');
  if (/Super admin|ผู้ดูแลระบบ/i.test(pos)) return { role: 'แอดมินใหญ่', branches: MEMO.BRANCHES.slice() };
  if (/ประธาน|ผู้บริหาร/.test(pos)) return { role: 'ฝ่ายบริหาร', branches: MEMO.BRANCHES.slice() };
  if (/เลขา/.test(pos)) return { role: 'เลขา', branches: MEMO.BRANCHES.slice() };
  const br = [];
  (pos.match(/แอดมินสาขา\s*([A-Za-z]{2,3})/g) || []).forEach(m => {
    let b = m.replace(/แอดมินสาขา\s*/, '').toUpperCase();
    if (b === 'HQ') b = 'DLG';
    if (MEMO.BRANCHES.indexOf(b) >= 0 && br.indexOf(b) < 0) br.push(b);
  });
  return br.length ? { role: 'แอดมินสาขา', branches: br } : null;
}
function needRole_(me) { if (!me.role) throw new Error('หน้านี้สำหรับผู้จัดการเอกสารเท่านั้น'); }
function needSuper_(me) { if (!me.role || !me.role.super) throw new Error('หน้านี้สำหรับแอดมินใหญ่เท่านั้น'); }
function scope_(me) { return me.role ? me.role.branches : []; }
function canCancel_(me, memo) {
  if (!me.role || memo.status !== 'ใช้งาน') return false;
  return me.role.role !== 'แอดมินสาขา' || normCode_(memo.byCode) === normCode_(me.user.code);
}

/* ===================== อ่านข้อมูล ===================== */
/** ผู้ใช้ที่สถานะ "ใช้งาน" จาก PBD Users (หาคอลัมน์จากชื่อหัวตาราง กันคอลัมน์เลื่อน) · แคช 10 นาที */
function usersAll_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('memo_users');
  if (hit) return JSON.parse(hit);
  const sh = SpreadsheetApp.openById(MEMO.USERS_SHEET).getSheetByName(MEMO.USERS_TAB);
  const v = sh.getDataRange().getDisplayValues();
  const h = v[0].map(x => String(x).trim());
  const c = n => h.indexOf(n);
  const iL = c('LINE User ID'), iN = c('ชื่อเล่น'), iC = c('รหัสพนักงาน'), iP = c('ตำแหน่ง'), iB = c('สาขา'), iT = c('ทีม'), iS = c('สถานะ'), iY = c('ชื่อพนักงาน (yunatt)'), iLN = c('LINE Name');
  if (iL < 0 || iC < 0 || iB < 0) throw new Error('หัวตาราง PBD Users เปลี่ยน: ไม่พบ LINE User ID / รหัสพนักงาน / สาขา');
  const out = [];
  v.slice(1).forEach(r => {
    const code = String(r[iC] || '').replace(/^'/, '').trim();
    if (!code) return;
    if (iS >= 0 && String(r[iS]).trim() && String(r[iS]).trim() !== 'ใช้งาน') return;
    const lineId = String(r[iL] || '').trim();
    const nick = iN >= 0 ? String(r[iN] || '').trim() : '';
    out.push({
      code: code, lineId: /^U[0-9a-f]{32}$/.test(lineId) ? lineId : '',
      nick: nick, name: realName_(iY >= 0 ? r[iY] : '', nick || (iLN >= 0 ? r[iLN] : '')),
      pos: iP >= 0 ? String(r[iP] || '').trim() : '',
      branch: String(r[iB] || '').trim().toUpperCase().split(/[\s,]+/)[0] || '',          // สาขาหลัก (ช่องสาขามีหลายค่าได้ เช่น "DLG,ZH,JK")
      team: iT >= 0 ? String(r[iT] || '').trim().split(/[\s,]+/)[0] || '' : ''             // ทีมหลัก (หัวหน้าหลายทีม เช่น "AP1.1,AP1.2")
    });
  });
  try { cache.put('memo_users', JSON.stringify(out), 600); } catch (e) { }
  return out;
}

/** "ณัฐวรรธน์ เพชรกลับ-อ๊อด · DLG" → "ณัฐวรรธน์ เพชรกลับ" · ค่า "— ไม่อยู่ในระบบ..." ใช้ชื่อสำรอง */
function realName_(y, fallback) {
  let s = String(y || '').trim();
  if (!s || /^[—-]/.test(s)) return String(fallback || '').trim();
  s = s.split(' · ')[0];
  const i = s.lastIndexOf('-');
  if (i > 0) s = s.slice(0, i);
  return s.trim() || String(fallback || '').trim();
}

function memosAll_() {
  const sh = sheet_('Memos');
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, MEMO.HEAD.Memos.length).getValues().map((r, i) => ({
    row: i + 2, id: String(r[MC.ID]), date: fmt_(r[MC.DATE]), title: String(r[MC.TITLE]), detail: String(r[MC.DETAIL]),
    type: String(r[MC.TYPE]) || MEMO.TYPE.SIGN, due: ymd_(r[MC.DUE]), file: String(r[MC.FILE]), fname: String(r[MC.FNAME]), kb: Number(r[MC.KB]) || 0,
    to: String(r[MC.TO]), count: Number(r[MC.COUNT]) || 0, byCode: String(r[MC.BYCODE]).replace(/^'/, ''), byName: String(r[MC.BYNAME]),
    byRole: String(r[MC.BYROLE]), status: String(r[MC.STATUS]) || 'ใช้งาน', cxBy: String(r[MC.CXBY]), cxAt: fmt_(r[MC.CXAT]), sfolder: String(r[MC.SFOLDER])
  })).filter(m => m.id);
}
function memoById_(id) { id = String(id || ''); return id ? memosAll_().find(m => m.id === id) || null : null; }

function recsAll_() {
  const sh = sheet_('Recipients');
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, MEMO.HEAD.Recipients.length).getValues().map((r, i) => ({
    row: i + 2, id: String(r[RC.ID]), code: String(r[RC.CODE]).replace(/^'/, ''), name: String(r[RC.NAME]), nick: String(r[RC.NICK]),
    branch: String(r[RC.BRANCH]), team: String(r[RC.TEAM]), uid: String(r[RC.UID]), st: String(r[RC.ST]) || MEMO.ST.NEW,
    opened: fmt_(r[RC.OPENED]), openedRaw: r[RC.OPENED] instanceof Date ? r[RC.OPENED] : null, done: fmt_(r[RC.DONE]),
    sfile: String(r[RC.SFILE]), remind: fmt_(r[RC.REMIND])
  })).filter(r => r.id);
}
function recFind_(id, code) {
  const k = normCode_(code);
  return recsAll_().find(r => r.id === String(id) && normCode_(r.code) === k) || null;
}

function inbox_(user) {
  const k = normCode_(user.code);
  const memos = {};
  memosAll_().forEach(m => { if (m.status === 'ใช้งาน') memos[m.id] = m; });
  return recsAll_().filter(r => normCode_(r.code) === k && memos[r.id])
    .map(r => Object.assign(memoPub_(memos[r.id]), { st: r.st, opened: r.opened, doneAt: r.done, signed: !!r.sfile }))
    .reverse();
}

function rolesAll_() {
  const sh = sheet_('Roles');
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, MEMO.HEAD.Roles.length).getValues().map((r, i) => {
    const bt = String(r[3] || '').trim();
    return {
      row: i + 2, code: String(r[0]).replace(/^'/, '').trim(), name: String(r[1]), role: String(r[2]).trim(),
      branchesText: bt, branches: bt === 'ทุกสาขา' || !bt ? MEMO.BRANCHES.slice() : bt.split(/[\s,]+/).map(x => x.toUpperCase()).filter(x => MEMO.BRANCHES.indexOf(x) >= 0),
      status: String(r[4] || 'ใช้งาน').trim(), by: String(r[5]), at: fmt_(r[6])
    };
  }).filter(r => r.code);
}

/* ===================== รูปแบบข้อมูลที่ส่งให้หน้าเว็บ ===================== */
function pub_(u) { return { code: u.code, name: u.name, nick: u.nick, branch: u.branch, team: u.team, pos: u.pos }; }
function memoPub_(m) {
  return { id: m.id, date: m.date, title: m.title, detail: m.detail, type: m.type, due: m.due, fname: m.fname, kb: m.kb, to: m.to, count: m.count,
    byName: m.byName, byRole: m.byRole, status: m.status, cxBy: m.cxBy, cxAt: m.cxAt };
}
function recPub_(r) { return { code: r.code, name: r.name, nick: r.nick, branch: r.branch, team: r.team, st: r.st, opened: r.opened, done: r.done, signed: !!r.sfile, remind: r.remind }; }

/* ===================== Drive ===================== */
function rootFolder_() {
  const p = PropertiesService.getScriptProperties();
  const id = p.getProperty('MEMO_ROOT_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { } }
  const f = DriveApp.createFolder('PBD MEMO');
  p.setProperty('MEMO_ROOT_ID', f.getId());
  return f;
}
function folderIn_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function signedFolder_(memo, branch) {
  let f = null;
  if (memo.sfolder) { try { f = DriveApp.getFolderById(memo.sfolder); } catch (e) { f = null; } }
  if (!f) {
    f = folderIn_(folderIn_(rootFolder_(), 'เซ็นแล้ว'), safeName_(memo.id + ' ' + memo.title));
    sheet_('Memos').getRange(memo.row, MC.SFOLDER + 1).setValue(f.getId());
  }
  return folderIn_(f, branch);
}
function pdfB64_(fileId) { return Utilities.base64Encode(DriveApp.getFileById(fileId).getBlob().getBytes()); }

/* ===================== ทั่วไป ===================== */
function ss_() {
  if (ss_.c) return ss_.c;
  return (ss_.c = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('MEMO_SHEET_ID') || MEMO.SHEET_ID));
}
function sheet_(tab) {
  const ss = ss_();
  let sh = ss.getSheetByName(tab);
  if (!sh) {
    sh = ss.insertSheet(tab);
    const h = MEMO.HEAD[tab];
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#E3242B').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    if (tab === 'Recipients' || tab === 'Roles' || tab === 'Log') sh.getRange('B:B').setNumberFormat('@');
    if (tab === 'Memos') sh.getRange('L:L').setNumberFormat('@');
  }
  return sh;
}
function log_(user, action, id, detail) {
  try { sheet_('Log').appendRow([new Date(), "'" + user.code, user.nick || user.name, action, id || '', detail || '']); } catch (e) { console.error('log: ' + e.message); }
}
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('ระบบกำลังยุ่ง กรุณาลองใหม่อีกครั้ง');
  try { return fn(); } finally { lock.releaseLock(); }
}
function newId_() {
  const s = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let r = '';
  for (let i = 0; i < 4; i++) r += s[Math.floor(Math.random() * s.length)];
  return 'M' + Utilities.formatDate(new Date(), MEMO.TZ, 'yyMMdd') + '-' + r;
}
function normCode_(c) { return String(c || '').replace(/^'/, '').trim().replace(/^0+(?=\d)/, ''); }
function safeName_(s) { return String(s || '').replace(/[\\/:*?"<>|#\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120); }
function now_() { return Utilities.formatDate(new Date(), MEMO.TZ, 'yyyy-MM-dd HH:mm'); }
function fmt_(v) { return v instanceof Date ? Utilities.formatDate(v, MEMO.TZ, 'yyyy-MM-dd HH:mm') : String(v || ''); }
function ymd_(v) { return v instanceof Date ? Utilities.formatDate(v, MEMO.TZ, 'yyyy-MM-dd') : String(v || ''); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
