// ตรวจตรรกะประทับลายเซ็นของ app.js (stampPdf) กับหน้าที่หมุน 0/90/180/270 และ CropBox เลื่อน
import { PDFDocument, degrees, PDFName, PDFRawStream, PDFArray, decodePDFRawStream } from '/home/user/build/node_modules/pdf-lib/cjs/index.js';
import pdfjsMod from '/home/user/build/node_modules/pdfjs-dist/legacy/build/pdf.js'; const pdfjs = pdfjsMod.default || pdfjsMod;
import { PNG } from '/home/user/tests/png.mjs';

const png = PNG(40, 20);  // ภาพทดสอบ 40x20 (อัตราส่วน 0.5)
let fails = 0;
for (const rot of [0, 90, 180, 270]) {
  const src = await PDFDocument.create();
  const pg = src.addPage([595, 842]);
  pg.setCropBox(20, 30, 555, 800);
  pg.setRotation(degrees(rot));
  const bytes = await src.save();

  const pdf = await pdfjs.getDocument({ data: bytes.slice(), disableWorker: true, isEvalSupported: false }).promise;
  const p = await pdf.getPage(1);
  const vp = p.getViewport({ scale: 1 });
  const stamp = { x: 0.55, y: 0.7, w: 0.3, ratio: 0.5 };
  // ---- เหมือน stampPdf ใน app.js ----
  const doc = await PDFDocument.load(bytes);
  const img = await doc.embedPng(png);
  const page = doc.getPage(0);
  const wDisp = stamp.w * vp.width, hDisp = wDisp * stamp.ratio;
  const left = stamp.x * vp.width, bottom = stamp.y * vp.height + hDisp;
  const [px, py] = vp.convertToPdfPoint(left, bottom);
  page.drawImage(img, { x: px, y: py, width: wDisp, height: hDisp, rotate: degrees(vp.rotation || 0) });
  const out = await doc.save();
  // ---- อ่านกลับ: หาเมทริกซ์ cm ก่อน Do ----
  const d2 = await PDFDocument.load(out);
  const contents = d2.getPage(0).node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map(r => d2.context.lookup(r)) : [contents];
  const text = streams.map(s => Buffer.from(decodePDFRawStream(s).decode()).toString('latin1')).join('\n');
  const blk = text.slice(text.lastIndexOf('q', text.indexOf(' Do')));
  let M = [1, 0, 0, 1, 0, 0];
  for (const m of blk.matchAll(/([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) cm/g)) {
    const [a, b, c, d, e, f] = m.slice(1).map(Number);
    M = [a * M[0] + b * M[2], a * M[1] + b * M[3], c * M[0] + d * M[2], c * M[1] + d * M[3], e * M[0] + f * M[2] + M[4], e * M[1] + f * M[3] + M[5]];
  }
  const T = (u, v) => [M[0] * u + M[2] * v + M[4], M[1] * u + M[3] * v + M[5]];
  const disp = (u, v) => vp.convertToViewportPoint(...T(u, v));
  const tl = disp(0, 1), br = disp(1, 0);   // มุมซ้ายบน/ขวาล่างของภาพ
  const exp = { l: left, t: stamp.y * vp.height, r: left + wDisp, b: bottom };
  const ok = Math.abs(tl[0] - exp.l) < 0.5 && Math.abs(tl[1] - exp.t) < 0.5 && Math.abs(br[0] - exp.r) < 0.5 && Math.abs(br[1] - exp.b) < 0.5;
  if (!ok) fails++;
  console.log(`rot ${rot}: view ${vp.width}x${vp.height} → ${ok ? 'ตรงตำแหน่ง ตั้งตรง' : 'ผิด'}  tl=${tl.map(n => n.toFixed(1))} br=${br.map(n => n.toFixed(1))} expect=${[exp.l, exp.t, exp.r, exp.b].map(n => n.toFixed(1))}`);
}
console.log(fails ? 'FAIL ' + fails : 'ALL OK');
