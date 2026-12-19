/* PBD MEMO — หน้าเว็บ (LIFF + Apps Script) */
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ST = { NEW: 'ยังไม่เปิด', OPEN: 'เปิดแล้ว', SIGNED: 'เซ็นแล้ว', ACK: 'รับทราบแล้ว' };
const isDone = st => st === ST.SIGNED || st === ST.ACK;
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';

const S = { me: null, role: null, inbox: [], inboxF: 'todo', clockOff: 0, targets: null, sel: { b: new Set(), t: new Set(), c: new Set() }, file: null, memos: [], trackF: 'open', detail: null, pg: 'inbox' };

/* ===================== ทั่วไป ===================== */
function thDate(s, withTime) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  if (!m) return s || '';
  return (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + (+m[1] + 543) + (withTime && m[4] ? ' ' + m[4] + ':' + m[5] + ' น.' : '');
}
function toast(msg, ms) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), ms || 2600);
}
function busy(on, text) { $('busyText').textContent = text || 'กำลังทำงาน…'; $('busy').classList.toggle('hidden', !on); }

/** หน้าต่างถาม/แจ้ง · buttons: [{label, cls, value}] → Promise(value) */
function modal(html, buttons) {
  return new Promise(res => {
    $('sheet').innerHTML = html + (buttons && buttons.length ? '<div class="btns">' + buttons.map((b, i) => `<button class="btn ${b.cls || ''}" data-i="${i}">${esc(b.label)}</button>`).join('') + '</div>' : '');
    $('modal').classList.remove('hidden');
    $('sheet').querySelectorAll('.btns .btn').forEach(el => el.onclick = () => { closeModal(); res(buttons[+el.dataset.i].value); });
    $('modal').onclick = e => { if (e.target === $('modal') && buttons) { closeModal(); res(undefined); } };
  });
}
function closeModal() { $('modal').classList.add('hidden'); $('sheet').innerHTML = ''; }
const alertBox = (title, msg) => modal(`<h3>${esc(title)}</h3><div class="msg">${esc(msg || '')}</div>`, [{ label: 'ตกลง', cls: 'dark', value: true }]);
const confirmBox = (title, msg, yes, cls) => modal(`<h3>${esc(title)}</h3><div class="msg">${esc(msg || '')}</div>`, [{ label: 'ยกเลิก', value: false }, { label: yes || 'ยืนยัน', cls: cls || 'red', value: true }]);

function b64ToBytes(b64) { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function bytesToB64(u8) { let s = ''; const ch = 0x8000; for (let i = 0; i < u8.length; i += ch) s += String.fromCharCode.apply(null, u8.subarray(i, i + ch)); return btoa(s); }
function nowServer() { return new Date(Date.now() + S.clockOff); }
function deviceText() {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'อื่นๆ';
  return os + (/Line\//.test(ua) ? ' · LINE' : ' · เบราว์เซอร์') + (window.matchMedia('(display-mode: standalone)').matches ? ' · แอป' : '');
}
function downloadPdf(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a'); a.href = url; a.download = name || 'เอกสาร.pdf';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/* ===================== API ===================== */
async function api(op, data) {
  if (window.MOCK_API) return window.MOCK_API(op, data || {});
  const token = liff.getIDToken();
  const res = await fetch(CONFIG.api, { method: 'POST', body: JSON.stringify(Object.assign({}, data || {}, { op: op, token: token })) });
  if (!res.ok) throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ (' + res.status + ')');
  const j = await res.json();
  if (!j.ok && j.code === 'LOGIN') { try { liff.logout(); } catch (e) { } liff.login({ redirectUri: location.href }); throw new Error('กำลังเข้าสู่ระบบใหม่'); }
  return j;
}
async function call(op, data, text) {
  busy(true, text);
  try {
    const j = await api(op, data);
    if (!j.ok) { busy(false); await alertBox('ทำรายการไม่สำเร็จ', j.error || 'ลองใหม่อีกครั้ง'); return null; }
    busy(false); return j;
  } catch (e) { busy(false); await alertBox('เชื่อมต่อไม่สำเร็จ', String(e.message || e)); return null; }
}

/* ===================== เริ่มระบบ ===================== */
async function boot() {
  try {
    if (!window.MOCK_API) {
      if (!window.CONFIG || !CONFIG.liffId || !CONFIG.api || /ใส่/.test(CONFIG.liffId + CONFIG.api)) throw new Error('ยังไม่ได้ตั้งค่า config.js (LIFF ID / ลิงก์ Apps Script)');
      await liff.init({ liffId: CONFIG.liffId, withLoginOnExternalBrowser: true });
      if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return; }
    }
    const j = await api('me');
    if (!j.ok) return bootFail(j);
    applyMe(j);
    $('boot').classList.add('hidden'); $('nav').classList.remove('hidden');
    show('inbox');
    const want = new URLSearchParams(location.search).get('memo');
    if (want) { history.replaceState(null, '', location.pathname); openMemo(want); }
  } catch (e) {
    bootFail({ error: String(e.message || e) });
  }
}
function bootFail(j) {
  $('whoami').textContent = 'เข้าใช้งานไม่ได้';
  $('boot').innerHTML = `<div class="card"><h3>เข้าใช้งานไม่ได้</h3><p class="msg">${esc(j.error || 'เกิดข้อผิดพลาด')}</p>
    ${j.lineId ? `<div class="note">LINE User ID ของคุณ</div><div class="mono" id="myLid">${esc(j.lineId)}</div><button class="btn sm" id="cpLid">คัดลอก</button>` : ''}
    <div style="margin-top:12px"><button class="btn red" onclick="location.reload()">ลองใหม่</button></div></div>`;
  const cp = $('cpLid'); if (cp) cp.onclick = () => { navigator.clipboard && navigator.clipboard.writeText(j.lineId); toast('คัดลอกแล้ว'); };
}
function applyMe(j) {
  S.me = j.me; S.role = j.role; S.inbox = j.inbox || []; S.clockOff = (j.serverTime || Date.now()) - Date.now();
  $('whoami').textContent = (S.me.name || S.me.nick) + ' · ' + S.me.code + ' · ' + (S.me.branch || '');
  $('roleChip').textContent = S.role ? S.role.role : ''; $('roleChip').classList.toggle('hidden', !S.role);
  document.querySelectorAll('.nav .adm').forEach(b => b.classList.toggle('hidden', !S.role));
  document.querySelectorAll('.nav .sup').forEach(b => b.classList.toggle('hidden', !(S.role && S.role.super)));
  renderInbox();
}
async function refreshMe(silent) {
  try { const j = await api('me'); if (j.ok) applyMe(j); else if (!silent) toast(j.error || 'โหลดไม่สำเร็จ'); }
  catch (e) { if (!silent) toast('เชื่อมต่อไม่สำเร็จ'); }
}

/* ===================== นำทาง ===================== */
function show(pg) {
  S.pg = pg;
  ['inbox', 'send', 'track', 'roles'].forEach(p => $('pg-' + p).classList.toggle('hidden', p !== pg));
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('on', b.dataset.pg === pg));
  window.scrollTo(0, 0);
  if (pg === 'send') loadTargets();
  if (pg === 'track') { $('trackDetail').classList.add('hidden'); $('trackList').classList.remove('hidden'); loadMemos(); }
  if (pg === 'roles') loadRoles();
}
document.querySelectorAll('.nav button').forEach(b => b.onclick = () => show(b.dataset.pg));
$('btnRefresh').onclick = () => {
  if (S.pg === 'inbox') refreshMe().then(() => toast('อัปเดตแล้ว'));
  else if (S.pg === 'track') S.detail ? openDetail(S.detail.memo.id) : loadMemos();
  else if (S.pg === 'send') { S.targets = null; loadTargets(); }
  else if (S.pg === 'roles') loadRoles();
};

/* ===================== เอกสารของฉัน ===================== */
const ICON_EMPTY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
function stChip(st, type) {
  if (st === ST.SIGNED) return '<span class="chip ok">เซ็นแล้ว</span>';
  if (st === ST.ACK) return '<span class="chip ok">รับทราบแล้ว</span>';
  const what = type === 'รับทราบ' ? 'รอรับทราบ' : 'รอเซ็น';
  return st === ST.OPEN ? `<span class="chip warn">${what}</span>` : `<span class="chip red">ใหม่ · ${what}</span>`;
}
function dueChip(due, st) {
  if (!due || isDone(st)) return '';
  const today = new Date(Date.now() + S.clockOff + 7 * 3600e3).toISOString().slice(0, 10);
  return due < today ? `<span class="chip red">เลยกำหนด ${thDate(due)}</span>` : `<span class="chip">กำหนด ${thDate(due)}</span>`;
}
function renderInbox() {
  const todo = S.inbox.filter(d => !isDone(d.st)), done = S.inbox.filter(d => isDone(d.st));
  const b = $('inboxBadge'); b.textContent = todo.length; b.classList.toggle('hidden', !todo.length);
  const list = S.inboxF === 'todo' ? todo : done;
  $('inboxList').innerHTML = list.length ? list.map(d => `
    <div class="card doc ${d.st === ST.NEW ? 'unread' : ''}" data-id="${esc(d.id)}">
      <div class="ic">PDF</div>
      <div class="body">
        <div class="t">${esc(d.title)}</div>
        <div class="m">ส่งเมื่อ ${thDate(d.date, true)} · ${esc(d.byName || 'HQ')}</div>
        <div class="chips" style="margin-top:6px">${stChip(d.st, d.type)}${dueChip(d.due, d.st)}${isDone(d.st) && d.doneAt ? `<span class="chip">${thDate(d.doneAt, true)}</span>` : ''}</div>
      </div>
    </div>`).join('') : `<div class="empty">${ICON_EMPTY}<div>${S.inboxF === 'todo' ? 'ไม่มีเอกสารที่รอคุณ' : 'ยังไม่มีเอกสารที่เสร็จแล้ว'}</div></div>`;
  $('inboxList').querySelectorAll('.doc').forEach(el => el.onclick = () => openMemo(el.dataset.id));
}
$('inboxSeg').querySelectorAll('button').forEach(b => b.onclick = () => {
  S.inboxF = b.dataset.f; $('inboxSeg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); renderInbox();
});

/* ===================== ตัวอ่าน PDF ===================== */
const V = { pdf: null, bytes: null, pages: [], memo: null, rec: null, name: '', stamp: null, placing: false };
async function openViewer(bytes, opt) {
  V.bytes = bytes; V.memo = opt.memo || null; V.rec = opt.rec || null; V.name = opt.name || 'เอกสาร.pdf'; V.stamp = null; V.placing = false;
  $('vTitle').textContent = opt.title || ''; $('vSub').textContent = opt.sub || '';
  $('vInfo').innerHTML = opt.info || ''; $('vInfo').classList.toggle('hidden', !opt.info);
  $('pages').innerHTML = ''; $('pages').classList.remove('placing');
  $('viewer').classList.remove('hidden'); document.body.style.overflow = 'hidden';
  history.pushState({ viewer: 1 }, '');
  setFoot(opt.foot || '');
  try {
    V.pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  } catch (e) { $('pages').innerHTML = '<div class="empty" style="color:#ddd">เปิดไฟล์ PDF ไม่ได้</div>'; return; }
  V.pages = [];
  const io = new IntersectionObserver(ents => ents.forEach(en => { if (en.isIntersecting) { renderPage(+en.target.dataset.i); io.unobserve(en.target); } }), { root: $('pages'), rootMargin: '600px 0px' });
  for (let i = 1; i <= V.pdf.numPages; i++) {
    const p = await V.pdf.getPage(i);
    const vp = p.getViewport({ scale: 1 });
    const w = document.createElement('div');
    w.className = 'pagew'; w.dataset.i = i; w.style.aspectRatio = vp.width + ' / ' + vp.height;
    w.innerHTML = `<canvas></canvas><span class="pno">${i}/${V.pdf.numPages}</span>`;
    w.addEventListener('click', e => onPageTap(e, i, w));
    $('pages').appendChild(w);
    V.pages[i] = { page: p, vp: vp, el: w, done: false };
    io.observe(w);
  }
}
async function renderPage(i) {
  const P = V.pages[i]; if (!P || P.done) return; P.done = true;
  const cssW = P.el.clientWidth || 800, dpr = Math.min(window.devicePixelRatio || 1, 2);
  const vp = P.page.getViewport({ scale: cssW / P.vp.width * dpr });
  const c = P.el.querySelector('canvas'); c.width = vp.width; c.height = vp.height;
  await P.page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
}
function closeViewer() {
  $('viewer').classList.add('hidden'); document.body.style.overflow = '';
  $('pages').innerHTML = ''; V.pdf = null; V.bytes = null; V.stamp = null;
}
function setFoot(html) { $('vFoot').innerHTML = html; $('vFoot').classList.toggle('hidden', !html); }
$('vBack').onclick = () => history.back();
window.addEventListener('popstate', () => { if (!$('viewer').classList.contains('hidden')) closeViewer(); });
$('vDownload').onclick = () => { if (V.bytes) downloadPdf(V.bytes, V.name); };

/* ===================== เปิดเอกสาร (พนักงาน) ===================== */
async function openMemo(id) {
  const j = await call('open', { id: id }, 'กำลังเปิดเอกสาร…');
  if (!j) return;
  S.clockOff = (j.serverTime || Date.now()) - Date.now();
  const m = j.memo, r = j.rec;
  const it = S.inbox.find(d => d.id === id); if (it && it.st === ST.NEW) { it.st = ST.OPEN; renderInbox(); }
  const info = `<div class="chips">${stChip(r.st, m.type)}${dueChip(m.due, r.st)}<span class="chip">${esc(m.byName || 'HQ')}</span></div>${m.detail ? `<p>${esc(m.detail)}</p>` : ''}`;
  await openViewer(b64ToBytes(j.pdf), {
    memo: m, rec: r, title: m.title, sub: j.signedCopy ? 'ฉบับที่คุณเซ็นแล้ว · ' + thDate(r.done, true) : 'ส่งเมื่อ ' + thDate(m.date, true),
    info: info, name: (m.title || 'เอกสาร') + (j.signedCopy ? ' (เซ็นแล้ว)' : '') + '.pdf', foot: staffFoot(m, r)
  });
  bindStaffFoot();
}
function staffFoot(m, r) {
  if (isDone(r.st)) return `<div class="hint">✅ ${r.st === ST.SIGNED ? 'คุณเซ็นเอกสารนี้แล้ว' : 'คุณรับทราบเอกสารนี้แล้ว'} · ${thDate(r.done, true)}</div>`;
  if (m.type === 'รับทราบ') return `<div class="hint">อ่านให้ครบแล้วกดรับทราบ</div><button class="btn red" id="fAck">รับทราบเอกสาร</button>`;
  return `<div class="hint">อ่านให้ครบแล้วเซ็นท้ายเอกสาร</div><button class="btn red" id="fSign">เซ็นเอกสาร</button>`;
}
function bindStaffFoot() {
  const a = $('fAck'), s = $('fSign');
  if (a) a.onclick = doAck;
  if (s) s.onclick = startSign;
}
async function doAck() {
  if (!await confirmBox('รับทราบเอกสาร', 'ยืนยันว่าคุณอ่านและรับทราบ "' + V.memo.title + '" แล้ว', 'รับทราบ')) return;
  const j = await call('sign', { id: V.memo.id, kind: 'ack', device: deviceText() }, 'กำลังบันทึก…');
  if (!j) return;
  V.rec.st = ST.ACK; V.rec.done = j.doneAt;
  setFoot(staffFoot(V.memo, V.rec)); toast('รับทราบแล้ว ขอบคุณครับ');
  refreshMe(true);
}

/* ---------- ลายเซ็น ---------- */
const sigKey = () => 'pbdmemo_sig_' + (S.me ? S.me.code : '');
function startSign() {
  const saved = localStorage.getItem(sigKey());
  $('sheet').innerHTML = `<h3>วาดลายเซ็น</h3><div class="note">ใช้นิ้วหรือปากกาเซ็นในกรอบ</div>
    <div class="padwrap"><canvas id="pad"></canvas><div class="base"></div><div class="ph">เซ็นเหนือเส้นประ</div></div>
    <label class="chk"><input type="checkbox" id="keepSig" checked> จำลายเซ็นไว้ในเครื่องนี้</label>
    <div class="btns"><button class="btn" id="padClear">ล้าง</button>${saved ? '<button class="btn ghost" id="padOld">ใช้ลายเซ็นเดิม</button>' : ''}<button class="btn red" id="padOk">ใช้ลายเซ็นนี้</button></div>
    <button class="btn block ghost" id="padCancel" style="margin-top:8px">ยกเลิก</button>`;
  $('modal').classList.remove('hidden'); $('modal').onclick = null;
  const c = $('pad'), dpr = Math.min(window.devicePixelRatio || 1, 3);
  c.width = c.clientWidth * dpr; c.height = c.clientHeight * dpr;
  const ctx = c.getContext('2d'); ctx.scale(dpr, dpr);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0B2A6F';
  let drawing = false, last = null, inked = false;
  const pt = e => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pressure || .5 }; };
  c.onpointerdown = e => { drawing = true; last = pt(e); c.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.arc(last.x, last.y, 1.2, 0, 7); ctx.fillStyle = '#0B2A6F'; ctx.fill(); inked = true; };
  c.onpointermove = e => {
    if (!drawing) return; const p = pt(e);
    ctx.lineWidth = 1.6 + (e.pointerType === 'pen' ? p.p * 2.4 : 1.4);
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; inked = true;
  };
  c.onpointerup = c.onpointercancel = () => { drawing = false; };
  $('padClear').onclick = () => { ctx.clearRect(0, 0, c.width, c.height); inked = false; };
  $('padCancel').onclick = closeModal;
  if ($('padOld')) $('padOld').onclick = () => { closeModal(); beginPlacing(saved); };
  $('padOk').onclick = () => {
    if (!inked) { toast('กรุณาวาดลายเซ็นก่อน'); return; }
    const url = trimCanvas(c);
    if ($('keepSig').checked) localStorage.setItem(sigKey(), url); else localStorage.removeItem(sigKey());
    closeModal(); beginPlacing(url);
  };
}
/** ตัดขอบว่างของลายเซ็น → dataURL PNG */
function trimCanvas(c) {
  const ctx = c.getContext('2d'), d = ctx.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0) return c.toDataURL('image/png');
  const pad = 6, w = x1 - x0 + pad * 2, h = y1 - y0 + pad * 2, o = document.createElement('canvas');
  o.width = w; o.height = h; o.getContext('2d').drawImage(c, x0 - pad, y0 - pad, w, h, 0, 0, w, h);
  return o.toDataURL('image/png');
}
function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
/** ตราลายเซ็น: ลายเซ็น + ชื่อ รหัส สาขา วันเวลา + เลขเอกสาร (วาดด้วยฟอนต์ของเครื่อง ภาษาไทยแสดงถูกต้อง) */
async function buildStamp(sigUrl) {
  const sig = await loadImg(sigUrl);
  const W = 720, sigH = 170, lines = [
    { t: '(' + (S.me.name || S.me.nick) + ')', f: '600 34px', c: '#111' },
    { t: 'รหัส ' + S.me.code + ' · สาขา ' + (S.me.branch || '-') + (S.me.team ? ' · ทีม ' + S.me.team : ''), f: '400 26px', c: '#333' },
    { t: 'เซ็นเมื่อ ' + thDate(fmtLocal(nowServer()), true), f: '400 26px', c: '#333' },
    { t: 'ลงนามผ่าน PBD MEMO · ' + V.memo.id, f: '400 21px', c: '#B5161C' }
  ];
  const lh = [44, 36, 36, 32], H = sigH + 14 + lh.reduce((a, b) => a + b, 0) + 8;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const r = Math.min((W - 40) / sig.width, sigH / sig.height);
  const sw = sig.width * r, sh = sig.height * r;
  x.drawImage(sig, (W - sw) / 2, sigH - sh, sw, sh);
  x.strokeStyle = '#999'; x.setLineDash([6, 5]); x.lineWidth = 2; x.beginPath(); x.moveTo(60, sigH + 6); x.lineTo(W - 60, sigH + 6); x.stroke(); x.setLineDash([]);
  x.textAlign = 'center'; x.textBaseline = 'top';
  let y = sigH + 14;
  try { await document.fonts.ready; } catch (e) { }
  lines.forEach((l, i) => { x.font = l.f + " 'IBM Plex Sans Thai','Kanit',sans-serif"; x.fillStyle = l.c; x.fillText(l.t, W / 2, y, W - 20); y += lh[i]; });
  return { url: c.toDataURL('image/png'), w: W, h: H };
}
function fmtLocal(d) {
  const t = new Date(d.getTime() + 7 * 3600e3);   // เวลาไทย
  return t.toISOString().slice(0, 16).replace('T', ' ');
}

async function beginPlacing(sigUrl) {
  const st = await buildStamp(sigUrl);
  V.placing = true; V.stamp = { url: st.url, ratio: st.h / st.w, page: 0, x: 0, y: 0, w: 0.36 };
  $('pages').classList.add('placing');
  setFoot(`<div class="hint">แตะบนหน้าเอกสารตรงที่จะวางลายเซ็น ลากเพื่อย้าย ปุ่ม + − ปรับขนาด</div>
    <button class="btn" id="fCancelSign">ยกเลิก</button><button class="btn red" id="fSubmit">ยืนยันและส่ง</button>`);
  $('fCancelSign').onclick = cancelPlacing;
  $('fSubmit').onclick = submitSigned;
  // วางให้ก่อนที่มุมขวาล่างของหน้าสุดท้าย แล้วเลื่อนไปให้เห็น
  const last = V.pdf.numPages, P = V.pages[last];
  placeStamp(last, 1 - V.stamp.w - 0.06, Math.max(0.02, 1 - 0.06 - V.stamp.w * V.stamp.ratio * (P.vp.width / P.vp.height)));
  P.el.scrollIntoView({ behavior: 'smooth', block: 'end' });
  toast('วางลายเซ็นไว้ท้ายหน้าสุดท้ายให้แล้ว แตะที่อื่นเพื่อย้ายได้', 3500);
}
function cancelPlacing() {
  V.placing = false; $('pages').classList.remove('placing');
  document.querySelectorAll('.stamp').forEach(s => s.remove()); V.stamp = null;
  setFoot(staffFoot(V.memo, V.rec)); bindStaffFoot();
}
function onPageTap(e, i, w) {
  if (!V.placing || e.target.closest('.stamp')) return;
  const r = w.getBoundingClientRect();
  const sw = V.stamp.w, shFrac = sw * V.stamp.ratio * (r.width / r.height);
  placeStamp(i, (e.clientX - r.left) / r.width - sw / 2, (e.clientY - r.top) / r.height - shFrac / 2);
}
/** x,y,w เป็นสัดส่วนของหน้า (0..1) วัดจากมุมซ้ายบนของหน้าที่แสดง */
function placeStamp(i, x, y) {
  const P = V.pages[i], r = P.el.getBoundingClientRect();
  const shFrac = V.stamp.w * V.stamp.ratio * (r.width / r.height || P.vp.width / P.vp.height);
  x = Math.min(Math.max(0, x), 1 - V.stamp.w); y = Math.min(Math.max(0, y), Math.max(0, 1 - shFrac));
  Object.assign(V.stamp, { page: i, x: x, y: y });
  let el = document.querySelector('.stamp');
  if (!el || el.parentNode !== P.el) {
    if (el) el.remove();
    el = document.createElement('div'); el.className = 'stamp';
    el.innerHTML = `<img src="${V.stamp.url}" alt="ลายเซ็น"><div class="sz"><button type="button" data-d="-1">−</button><button type="button" data-d="1">+</button></div>`;
    P.el.appendChild(el); dragStamp(el);
    el.querySelectorAll('.sz button').forEach(b => b.onclick = ev => {
      ev.stopPropagation();
      V.stamp.w = Math.min(0.8, Math.max(0.16, V.stamp.w + (+b.dataset.d) * 0.04));
      placeStamp(V.stamp.page, V.stamp.x, V.stamp.y);
    });
  }
  el.style.left = (x * 100) + '%'; el.style.top = (y * 100) + '%'; el.style.width = (V.stamp.w * 100) + '%';
}
function dragStamp(el) {
  let start = null;
  el.addEventListener('pointerdown', e => {
    if (e.target.closest('.sz')) return;
    e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId);
    start = { cx: e.clientX, cy: e.clientY, x: V.stamp.x, y: V.stamp.y };
  });
  el.addEventListener('pointermove', e => {
    if (!start) return;
    const r = el.parentNode.getBoundingClientRect();
    placeStamp(V.stamp.page, start.x + (e.clientX - start.cx) / r.width, start.y + (e.clientY - start.cy) / r.height);
  });
  const end = () => { start = null; };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('click', e => e.stopPropagation());
}
/** ประทับตราลงไฟล์ PDF จริงด้วย pdf-lib (รองรับหน้าที่หมุน) */
async function stampPdf() {
  const P = V.pages[V.stamp.page], vp = P.vp;                     // viewport scale 1 = หน่วย PDF
  const doc = await PDFLib.PDFDocument.load(V.bytes, { ignoreEncryption: true });
  const img = await doc.embedPng(V.stamp.url);
  const page = doc.getPage(V.stamp.page - 1);
  const wDisp = V.stamp.w * vp.width, hDisp = wDisp * V.stamp.ratio;
  const left = V.stamp.x * vp.width, bottom = V.stamp.y * vp.height + hDisp;
  const [px, py] = vp.convertToPdfPoint(left, bottom);
  page.drawImage(img, { x: px, y: py, width: wDisp, height: hDisp, rotate: PDFLib.degrees(vp.rotation || 0) });
  doc.setModificationDate(new Date());
  return await doc.save();
}
async function submitSigned() {
  if (!V.stamp || !V.stamp.page) { toast('แตะบนหน้าเอกสารเพื่อวางลายเซ็นก่อน'); return; }
  if (!await confirmBox('ส่งเอกสารที่เซ็นแล้ว', 'ลายเซ็นอยู่หน้า ' + V.stamp.page + ' ระบบจะส่งไฟล์กลับ HQ ทันที และแก้ไขภายหลังไม่ได้', 'ยืนยันส่ง')) return;
  busy(true, 'กำลังประทับลายเซ็น…');
  let out;
  try { out = await stampPdf(); } catch (e) { busy(false); await alertBox('ประทับลายเซ็นไม่สำเร็จ', String(e.message || e)); return; }
  busy(false);
  const j = await call('sign', { id: V.memo.id, kind: 'sign', pdf: bytesToB64(out), device: deviceText() }, 'กำลังส่งกลับ HQ…');
  if (!j) return;
  V.placing = false; $('pages').classList.remove('placing');
  document.querySelectorAll('.stamp').forEach(s => s.remove());
  V.rec.st = ST.SIGNED; V.rec.done = j.doneAt;
  closeViewer(); history.back();
  await alertBox('ส่งเรียบร้อย', 'HQ ได้รับเอกสารที่คุณเซ็นแล้ว');
  refreshMe(true);
}

/* ===================== ส่งเอกสาร (ผู้จัดการ) ===================== */
async function loadTargets() {
  if (S.targets) return renderTargets();
  const j = await call('targets', {}, 'กำลังโหลดรายชื่อ…');
  if (!j) return;
  S.targets = j; renderTargets();
}
function renderTargets() {
  const T = S.targets, staff = T.staff;
  $('scopeNote').textContent = S.role.role === 'แอดมินสาขา' ? 'ส่งได้เฉพาะสาขา ' + T.branches.join(', ') : 'ส่งได้ทุกสาขา';
  const cnt = {};
  staff.forEach(u => { cnt[u.branch] = (cnt[u.branch] || 0) + 1; });
  $('pickBranch').innerHTML = T.branches.filter(b => cnt[b]).map(b => `<button data-b="${b}" class="${S.sel.b.has(b) ? 'on' : ''}">${b}<small>${cnt[b]}</small></button>`).join('') || '<span class="note">ไม่มีพนักงาน</span>';
  const teams = {};
  staff.forEach(u => { if (u.team) { const k = u.branch + '|' + u.team; teams[k] = (teams[k] || 0) + 1; } });
  const byB = {};
  Object.keys(teams).sort().forEach(k => { const b = k.split('|')[0]; (byB[b] = byB[b] || []).push(k); });
  $('pickTeam').innerHTML = Object.keys(byB).map(b => `<div class="pick" style="margin-bottom:6px">${byB[b].map(k => `<button data-t="${esc(k)}" class="${S.sel.t.has(k) ? 'on' : ''}">${esc(k.split('|')[1])}<small>${teams[k]}</small></button>`).join('')}</div>`).join('') || '<span class="note">ไม่มีข้อมูลทีม</span>';
  $('pickBranch').querySelectorAll('button').forEach(el => el.onclick = () => { toggle(S.sel.b, el.dataset.b); el.classList.toggle('on'); updateSummary(); });
  $('pickTeam').querySelectorAll('button').forEach(el => el.onclick = () => { toggle(S.sel.t, el.dataset.t); el.classList.toggle('on'); updateSummary(); });
  renderPeople(); updateSummary();
}
function toggle(set, v) { set.has(v) ? set.delete(v) : set.add(v); }
function renderPeople() {
  const q = $('pplSearch').value.trim().toLowerCase();
  const staff = S.targets.staff.filter(u => !q || [u.name, u.nick, u.code, u.team, u.branch, u.pos].join(' ').toLowerCase().includes(q));
  const shown = staff.slice(0, 80);
  $('people').innerHTML = shown.map(u => `<label class="person"><input type="checkbox" data-c="${esc(u.code)}" ${S.sel.c.has(u.code) ? 'checked' : ''} ${u.line ? '' : 'disabled'}>
      <div class="n">${esc(u.nick || u.name)} <span class="note">${esc(u.code)}</span><small>${esc(u.name)} · ${esc(u.branch)}${u.team ? ' · ' + esc(u.team) : ''}${u.line ? '' : ' · ยังไม่มี LINE'}</small></div></label>`).join('')
    + (staff.length > shown.length ? `<div class="note" style="padding:8px 12px">แสดง ${shown.length} จาก ${staff.length} คน พิมพ์ค้นหาเพื่อกรอง</div>` : '')
    || '<div class="note" style="padding:12px">ไม่พบพนักงาน</div>';
  $('people').querySelectorAll('input').forEach(el => el.onchange = () => { toggle(S.sel.c, el.dataset.c); updateSummary(); });
}
$('pplSearch').oninput = () => renderPeople();
function selectedPeople() {
  if (!S.targets) return { ok: [], noLine: [] };
  const ok = [], noLine = [];
  S.targets.staff.forEach(u => {
    if (S.sel.b.has(u.branch) || (u.team && S.sel.t.has(u.branch + '|' + u.team)) || S.sel.c.has(u.code)) (u.line ? ok : noLine).push(u);
  });
  return { ok: ok, noLine: noLine };
}
function updateSummary() {
  const p = selectedPeople();
  $('sumText').innerHTML = p.ok.length ? `ผู้รับ <b>${p.ok.length}</b> คน${p.noLine.length ? ` · ไม่มี LINE ${p.noLine.length} คน (ไม่ได้รับ)` : ''}` : 'ยังไม่ได้เลือกผู้รับ';
  $('btnSend').disabled = !(p.ok.length && S.file && $('title').value.trim());
}
$('title').oninput = updateSummary;
$('file').onchange = async () => {
  const f = $('file').files[0]; if (!f) return;
  if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) { toast('เลือกได้เฉพาะไฟล์ PDF'); return; }
  if (f.size > 10 * 1048576) { await alertBox('ไฟล์ใหญ่เกินไป', 'ไฟล์ต้องไม่เกิน 10 MB (ไฟล์นี้ ' + (f.size / 1048576).toFixed(1) + ' MB)'); $('file').value = ''; return; }
  const bytes = new Uint8Array(await f.arrayBuffer());
  let pages = 0;
  try {
    const pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise; pages = pdf.numPages;
    const pg = await pdf.getPage(1), vp = pg.getViewport({ scale: 1 }), s = 160 / vp.width, v2 = pg.getViewport({ scale: s });
    const c = $('thumb'); c.width = v2.width; c.height = v2.height;
    await pg.render({ canvasContext: c.getContext('2d'), viewport: v2 }).promise; c.classList.remove('hidden');
  } catch (e) { await alertBox('เปิดไฟล์ไม่ได้', 'ไฟล์ PDF นี้เสียหรือมีรหัสผ่าน'); $('file').value = ''; return; }
  S.file = { name: f.name, bytes: bytes, pages: pages };
  $('drop').classList.add('has'); $('dropEmpty').classList.add('hidden');
  $('dropInfo').classList.remove('hidden');
  $('dropInfo').innerHTML = `<b style="word-break:break-all">${esc(f.name)}</b><div class="note">${pages} หน้า · ${(f.size / 1024).toFixed(0)} KB · แตะเพื่อเปลี่ยนไฟล์</div><button type="button" class="btn sm ghost" id="prevFile" style="margin-top:6px">ดูตัวอย่าง</button>`;
  $('prevFile').onclick = e => { e.preventDefault(); e.stopPropagation(); openViewer(S.file.bytes, { title: S.file.name, sub: 'ตัวอย่างก่อนส่ง', name: S.file.name }); };
  if (!$('title').value.trim()) $('title').value = f.name.replace(/\.pdf$/i, '');
  updateSummary();
};
$('btnSend').onclick = async () => {
  const p = selectedPeople(), title = $('title').value.trim();
  const type = document.querySelector('input[name=type]:checked').value, due = $('due').value;
  const brs = [...new Set(p.ok.map(u => u.branch))].join(', ');
  const ok = await confirmBox('ส่งเอกสารให้ ' + p.ok.length + ' คน', `"${title}"\nให้${type === 'เซ็น' ? 'เซ็นแล้วส่งกลับ' : 'กดรับทราบ'}${due ? ' ภายใน ' + thDate(due) : ''}\nสาขา: ${brs}\nพนักงานจะได้รับแจ้งเตือนใน Wallet`, 'ส่งเอกสาร');
  if (!ok) return;
  const j = await call('send', {
    title: title, detail: $('detail').value.trim(), type: type, due: due, fileName: S.file.name, pdf: bytesToB64(S.file.bytes),
    targets: { branches: [...S.sel.b], teams: [...S.sel.t], codes: [...S.sel.c] }
  }, 'กำลังส่งเอกสาร…');
  if (!j) return;
  await alertBox('ส่งเรียบร้อย', `ส่งให้ ${j.count} คนแล้ว (เลขที่ ${j.id})${j.noLine && j.noLine.length ? '\nไม่ได้ส่ง ' + j.noLine.length + ' คนที่ยังไม่มี LINE: ' + j.noLine.slice(0, 8).join(', ') : ''}`);
  resetSend(); refreshMe(true); show('track');
};
function resetSend() {
  S.file = null; S.sel = { b: new Set(), t: new Set(), c: new Set() };
  ['title', 'detail', 'due', 'pplSearch'].forEach(id => $(id).value = ''); $('file').value = '';
  document.querySelector('input[name=type][value="เซ็น"]').checked = true;
  $('drop').classList.remove('has'); $('dropEmpty').classList.remove('hidden'); $('dropInfo').classList.add('hidden'); $('thumb').classList.add('hidden');
  if (S.targets) renderTargets();
}

/* ===================== ติดตาม (ผู้จัดการ) ===================== */
async function loadMemos() {
  const j = await call('list', {}, 'กำลังโหลดเอกสาร…');
  if (!j) return;
  S.memos = j.memos || []; S.detail = null; renderMemos();
}
function renderMemos() {
  const q = $('trackSearch').value.trim().toLowerCase();
  const list = S.memos.filter(m => (S.trackF === 'all' || (m.status === 'ใช้งาน' && m.counts.done < m.counts.total)) && (!q || (m.title + ' ' + m.byName + ' ' + m.id).toLowerCase().includes(q)));
  $('memoList').innerHTML = list.length ? list.map(m => {
    const c = m.counts, pd = c.total ? c.done / c.total * 100 : 0, po = c.total ? (c.opened - c.done) / c.total * 100 : 0;
    return `<div class="card doc" data-id="${esc(m.id)}"><div class="ic">PDF</div><div class="body">
      <div class="t">${esc(m.title)}</div>
      <div class="m">${thDate(m.date, true)} · ${esc(m.byName)} · ${esc(m.to)}</div>
      <div class="chips" style="margin-top:5px"><span class="chip ${m.type === 'รับทราบ' ? 'info' : ''}">${m.type === 'รับทราบ' ? 'รับทราบ' : 'ต้องเซ็น'}</span>${m.due ? `<span class="chip">กำหนด ${thDate(m.due)}</span>` : ''}${m.status !== 'ใช้งาน' ? '<span class="chip red">ยกเลิกแล้ว</span>' : c.total && c.done === c.total ? '<span class="chip ok">ครบแล้ว</span>' : ''}</div>
      <div class="prog"><i class="d" style="width:${pd}%"></i><i class="o" style="width:${po}%"></i></div>
      <div class="stats"><span>เสร็จ <b>${c.done}</b>/${c.total}</span><span>เปิดแล้วยังไม่เสร็จ <b>${c.opened - c.done}</b></span><span>ยังไม่เปิด <b>${c.total - c.opened}</b></span></div>
    </div></div>`;
  }).join('') : `<div class="empty">${ICON_EMPTY}<div>${S.trackF === 'open' ? 'ไม่มีเอกสารที่ค้างอยู่' : 'ยังไม่มีเอกสาร'}</div></div>`;
  $('memoList').querySelectorAll('.doc').forEach(el => el.onclick = () => openDetail(el.dataset.id));
}
$('trackSearch').oninput = renderMemos;
$('trackSeg').querySelectorAll('button').forEach(b => b.onclick = () => {
  S.trackF = b.dataset.f; $('trackSeg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); renderMemos();
});

const DF = { st: 'all', br: '' };
async function openDetail(id) {
  const j = await call('memo', { id: id }, 'กำลังโหลด…');
  if (!j) return;
  S.detail = j; DF.st = 'all'; DF.br = '';
  $('trackList').classList.add('hidden'); $('trackDetail').classList.remove('hidden');
  renderDetail(); window.scrollTo(0, 0);
}
function renderDetail() {
  const { memo: m, recs, canCancel } = S.detail;
  const n = { all: recs.length, new: recs.filter(r => r.st === ST.NEW).length, open: recs.filter(r => r.st === ST.OPEN).length, done: recs.filter(r => isDone(r.st)).length };
  const brs = [...new Set(recs.map(r => r.branch))].sort();
  const rows = recs.filter(r => (DF.st === 'all' || (DF.st === 'new' && r.st === ST.NEW) || (DF.st === 'open' && r.st === ST.OPEN) || (DF.st === 'done' && isDone(r.st))) && (!DF.br || r.branch === DF.br));
  const active = m.status === 'ใช้งาน';
  $('trackDetail').innerHTML = `
    <div class="page-head"><button class="btn sm ghost" id="dBack">‹ กลับ</button><span class="note">${esc(m.id)}</span></div>
    <div class="card">
      <h2 style="font-size:18px">${esc(m.title)}</h2>
      <div class="m note" style="margin-top:4px">ส่งเมื่อ ${thDate(m.date, true)} โดย ${esc(m.byName)} (${esc(m.byRole)}) · ${esc(m.to)}</div>
      <div class="chips" style="margin-top:6px"><span class="chip ${m.type === 'รับทราบ' ? 'info' : ''}">${m.type === 'รับทราบ' ? 'รับทราบอย่างเดียว' : 'ต้องเซ็น'}</span>${m.due ? `<span class="chip">กำหนด ${thDate(m.due)}</span>` : ''}${active ? '' : `<span class="chip red">ยกเลิกโดย ${esc(m.cxBy)} ${thDate(m.cxAt, true)}</span>`}</div>
      ${m.detail ? `<p class="msg" style="margin:8px 0 0">${esc(m.detail)}</p>` : ''}
      <div class="kpis">
        <div class="kpi"><b>${n.all}</b><span>ผู้รับ</span></div>
        <div class="kpi"><b style="color:var(--ok)">${n.done}</b><span>${m.type === 'รับทราบ' ? 'รับทราบแล้ว' : 'เซ็นแล้ว'}</span></div>
        <div class="kpi"><b style="color:var(--warn)">${n.open}</b><span>เปิดแล้ว</span></div>
        <div class="kpi"><b style="color:var(--red)">${n.new}</b><span>ยังไม่เปิด</span></div>
      </div>
      <div class="actions">
        <button class="btn sm" id="dOrig">ดูต้นฉบับ</button>
        ${active && n.all - n.done ? `<button class="btn sm dark" id="dRemind">เตือนผู้ที่ยังไม่${m.type === 'รับทราบ' ? 'รับทราบ' : 'เซ็น'} (${n.all - n.done})</button>` : ''}
        <button class="btn sm" id="dCsv">ส่งออก CSV</button>
        ${canCancel ? '<button class="btn sm ghost" id="dCancel" style="color:var(--red)">ยกเลิกเอกสาร</button>' : ''}
      </div>
    </div>
    <div class="card sec">
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:6px">
        <div class="seg" id="dSeg">${[['all', 'ทั้งหมด ' + n.all], ['done', 'เสร็จ ' + n.done], ['open', 'เปิดแล้ว ' + n.open], ['new', 'ยังไม่เปิด ' + n.new]].map(([k, l]) => `<button data-f="${k}" class="${DF.st === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        ${brs.length > 1 ? `<select id="dBr" style="width:auto"><option value="">ทุกสาขา</option>${brs.map(b => `<option ${DF.br === b ? 'selected' : ''}>${b}</option>`).join('')}</select>` : ''}
      </div>
      ${rows.map(r => `<div class="rrow"><div class="n"><b>${esc(r.nick || r.name)}</b> <span class="note">${esc(r.code)}</span><small>${esc(r.name)} · ${esc(r.branch)}${r.team ? ' · ' + esc(r.team) : ''}</small></div>
        <div style="text-align:right">${stChip(r.st, m.type)}<div class="note">${isDone(r.st) ? thDate(r.done, true) : r.opened ? 'เปิด ' + thDate(r.opened, true) : r.remind ? 'เตือน ' + thDate(r.remind, true) : ''}</div></div>
        ${r.signed ? `<button class="btn sm" data-view="${esc(r.code)}">ดู</button>` : ''}</div>`).join('') || '<div class="note" style="padding:10px">ไม่มีรายการ</div>'}
    </div>`;
  $('dBack').onclick = () => { S.detail = null; $('trackDetail').classList.add('hidden'); $('trackList').classList.remove('hidden'); loadMemos(); };
  $('dSeg').querySelectorAll('button').forEach(b => b.onclick = () => { DF.st = b.dataset.f; renderDetail(); });
  if ($('dBr')) $('dBr').onchange = e => { DF.br = e.target.value; renderDetail(); };
  $('dOrig').onclick = () => viewAdminPdf(m, null);
  $('trackDetail').querySelectorAll('[data-view]').forEach(b => b.onclick = () => viewAdminPdf(m, recs.find(r => r.code === b.dataset.view)));
  if ($('dRemind')) $('dRemind').onclick = async () => {
    const left = recs.filter(r => !isDone(r.st)).length;
    if (!await confirmBox('ส่งแจ้งเตือนซ้ำ', 'แจ้งเตือนใน Wallet ไปยัง ' + left + ' คนที่ยังไม่' + (m.type === 'รับทราบ' ? 'รับทราบ' : 'เซ็น') + ' (ส่งภายใน 10 นาที)', 'ส่งแจ้งเตือน', 'dark')) return;
    const j = await call('remind', { id: m.id }, 'กำลังบันทึก…');
    if (j) { toast('ตั้งเตือน ' + j.count + ' คนแล้ว'); openDetail(m.id); }
  };
  $('dCsv').onclick = () => exportCsv(m, recs);
  if ($('dCancel')) $('dCancel').onclick = async () => {
    window._cxr = '';
    const reason = await modal(`<h3>ยกเลิกเอกสาร</h3><div class="msg">พนักงานจะไม่เห็นเอกสารนี้อีก ข้อมูลและไฟล์ที่เซ็นแล้วยังเก็บไว้</div><label class="f">เหตุผล</label><input type="text" id="cxReason" placeholder="เช่น ส่งไฟล์ผิด">`,
      [{ label: 'ไม่ยกเลิก', value: null }, { label: 'ยกเลิกเอกสาร', cls: 'red', value: '__go' }]);
    if (reason !== '__go') return;
    const j = await call('cancel', { id: m.id, reason: (window._cxr || '') }, 'กำลังยกเลิก…');
    if (j) { toast('ยกเลิกแล้ว'); openDetail(m.id); }
  };
}
document.addEventListener('input', e => { if (e.target && e.target.id === 'cxReason') window._cxr = e.target.value; });
async function viewAdminPdf(m, r) {
  const j = await call('pdf', { id: m.id, code: r ? r.code : '' }, 'กำลังเปิดไฟล์…');
  if (!j) return;
  openViewer(b64ToBytes(j.pdf), { title: m.title, sub: r ? (r.nick || r.name) + ' · ' + (m.type === 'รับทราบ' ? 'รับทราบ' : 'เซ็น') + 'เมื่อ ' + thDate(r.done, true) : 'ต้นฉบับ', name: j.name });
}
function exportCsv(m, recs) {
  const head = ['Memo ID', 'หัวข้อ', 'รหัสพนักงาน', 'ชื่อ', 'ชื่อเล่น', 'สาขา', 'ทีม', 'สถานะ', 'เปิดครั้งแรก', 'เซ็น/รับทราบเมื่อ'];
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const lines = [head.map(q).join(',')].concat(recs.map(r => [m.id, m.title, r.code, r.name, r.nick, r.branch, r.team, r.st, r.opened, r.done].map(q).join(',')));
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = m.id + ' สถานะผู้รับ.csv'; a.click();
}

/* ===================== สิทธิ์ (แอดมินใหญ่) ===================== */
async function loadRoles() {
  const j = await call('roles', {}, 'กำลังโหลด…');
  if (j) renderRoles(j);
}
function renderRoles(j) {
  S.rolesData = j;
  const order = { 'แอดมินใหญ่': 0, 'ฝ่ายบริหาร': 1, 'เลขา': 2, 'แอดมินสาขา': 3 };
  const list = j.roles.slice().sort((a, b) => (a.status === 'ปิด') - (b.status === 'ปิด') || (order[a.role] - order[b.role]) || a.name.localeCompare(b.name, 'th'));
  $('roleList').innerHTML = list.map(r => `<div class="rrow" style="${r.status === 'ปิด' ? 'opacity:.5' : ''}"><div class="n"><b>${esc(r.name)}</b> <span class="note">${esc(r.code)}</span><small>${esc(r.role)} · ${esc(r.branches)}${r.status === 'ปิด' ? ' · ปิดสิทธิ์' : ''}</small></div>
    <span class="chip ${r.source === 'ตามตำแหน่ง' ? 'info' : ''}">${r.source === 'ตามตำแหน่ง' ? 'ตามตำแหน่ง' : 'ตั้งเอง'}</span>
    <button class="btn sm" data-code="${esc(r.code)}">แก้ไข</button></div>`).join('') || '<div class="note">ยังไม่มีผู้จัดการ</div>';
  $('roleList').querySelectorAll('[data-code]').forEach(b => b.onclick = () => roleForm(j.roles.find(r => r.code === b.dataset.code)));
}
$('btnAddRole').onclick = () => roleForm(null);
async function roleForm(r) {
  if (!S.targets) { const t = await call('targets', {}, 'กำลังโหลดรายชื่อ…'); if (!t) return; S.targets = t; }
  const J = S.rolesData, brSel = new Set(r && r.role === 'แอดมินสาขา' ? r.branches.split(',') : []);
  $('sheet').innerHTML = `<h3>${r ? 'แก้ไขสิทธิ์' : 'เพิ่มผู้จัดการ'}</h3>
    ${r ? `<div class="msg"><b>${esc(r.name)}</b> · ${esc(r.code)}</div>${r.source === 'ตามตำแหน่ง' ? `<div class="note">ได้สิทธิ์จากตำแหน่ง "${esc(r.pos || '')}" ใน PBD Users · บันทึกตรงนี้จะใช้ค่าที่ตั้งเองแทน</div>` : ''}` : `<label class="f">พนักงาน</label><input type="search" id="rfQ" placeholder="ค้นหาชื่อหรือรหัส"><div class="people" id="rfPpl" style="max-height:190px"></div>`}
    <label class="f">บทบาท</label>
    <select id="rfRole">${J.roleNames.map(n => `<option ${r && r.role === n ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <div id="rfBrWrap"><label class="f">สาขาที่ดูแล</label><div class="pick" id="rfBr">${J.branches.map(b => `<button type="button" data-b="${b}" class="${brSel.has(b) ? 'on' : ''}">${b}</button>`).join('')}</div></div>
    ${r ? `<label class="chk"><input type="checkbox" id="rfOff" ${r.status === 'ปิด' ? 'checked' : ''}> ปิดสิทธิ์คนนี้</label>` : ''}
    <div class="btns"><button class="btn" id="rfCancel">ยกเลิก</button><button class="btn red" id="rfSave">บันทึก</button></div>`;
  $('modal').classList.remove('hidden'); $('modal').onclick = null;
  let code = r ? r.code : '';
  const syncBr = () => $('rfBrWrap').classList.toggle('hidden', $('rfRole').value !== 'แอดมินสาขา');
  $('rfRole').onchange = syncBr; syncBr();
  $('rfBr').querySelectorAll('button').forEach(b => b.onclick = () => { toggle(brSel, b.dataset.b); b.classList.toggle('on'); });
  if (!r) {
    const draw = () => {
      const q = $('rfQ').value.trim().toLowerCase();
      const ppl = S.targets.staff.filter(u => !q || [u.name, u.nick, u.code, u.pos].join(' ').toLowerCase().includes(q)).slice(0, 40);
      $('rfPpl').innerHTML = ppl.map(u => `<label class="person"><input type="radio" name="rfP" value="${esc(u.code)}" ${code === u.code ? 'checked' : ''}><div class="n">${esc(u.nick || u.name)} <span class="note">${esc(u.code)}</span><small>${esc(u.pos || '')} · ${esc(u.branch)}</small></div></label>`).join('') || '<div class="note" style="padding:10px">ไม่พบ</div>';
      $('rfPpl').querySelectorAll('input').forEach(i => i.onchange = () => { code = i.value; });
    };
    $('rfQ').oninput = draw; draw();
  }
  $('rfCancel').onclick = closeModal;
  $('rfSave').onclick = async () => {
    if (!code) { toast('เลือกพนักงานก่อน'); return; }
    const data = { code: code, role: $('rfRole').value, branches: [...brSel], status: $('rfOff') && $('rfOff').checked ? 'ปิด' : 'ใช้งาน' };
    closeModal();
    const j = await call('roleSave', data, 'กำลังบันทึก…');
    if (j) { renderRoles(j); toast('บันทึกแล้ว'); }
  };
}

/* ===================== PWA ===================== */
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.me && S.pg === 'inbox' && $('viewer').classList.contains('hidden')) refreshMe(true); });
boot();
