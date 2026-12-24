const fs = require('fs'), crypto = require('crypto'), express = require('express');
module.exports = ({ app, db, auth, bad, log }) => {
  fs.mkdirSync('uploads/lib', { recursive: true });
  db.exec(`CREATE TABLE IF NOT EXISTS library(id INTEGER PRIMARY KEY, title TEXT, category TEXT, description TEXT,
    file TEXT, size INTEGER, at INTEGER, by_user INTEGER)`);
  const h = (req, k, max) => { try { return decodeURIComponent(req.headers[k] || '').trim().slice(0, max); } catch { return ''; } };

  app.get('/api/library', auth(), (req, res) =>
    res.json(db.prepare('SELECT id,title,category,description,size,at FROM library ORDER BY category, title LIMIT 1000').all()));

  // อัปโหลด PDF เฉพาะแอดมิน: ส่งไฟล์ดิบ และส่งหัวข้อ/หมวดใน header (เข้ารหัส URI)
  app.post('/api/library', auth('admin'), express.raw({ type: () => true, limit: '30mb' }), (req, res) => {
    const title = h(req, 'x-title', 200), category = h(req, 'x-category', 80), description = h(req, 'x-desc', 400), b = req.body;
    if (!title || !category) return bad(res, 'ระบุหัวข้อและหมวด');
    if (!Buffer.isBuffer(b) || b.length < 8 || b.subarray(0, 5).toString() !== '%PDF-') return bad(res, 'ต้องเป็นไฟล์ PDF (ไม่เกิน 30 MB)');
    const file = crypto.randomUUID() + '.pdf';
    fs.writeFileSync('uploads/lib/' + file, b);
    db.prepare('INSERT INTO library(title,category,description,file,size,at,by_user) VALUES(?,?,?,?,?,?,?)')
      .run(title, category, description, file, b.length, Date.now(), req.user.id);
    log(req.user, 'เพิ่มเอกสารคลังความรู้ ' + title);
    res.json({ ok: true });
  });

  app.get('/api/library/:id/file', auth(), (req, res) => {
    const d = db.prepare('SELECT file FROM library WHERE id=?').get(req.params.id);
    if (!d) return res.sendStatus(404);
    res.type('application/pdf').sendFile(__dirname + '/uploads/lib/' + d.file);
  });

  app.post('/api/library/:id/delete', auth('admin'), (req, res) => {
    const d = db.prepare('SELECT * FROM library WHERE id=?').get(req.params.id);
    if (!d) return bad(res, 'ไม่พบเอกสาร');
    try { fs.unlinkSync('uploads/lib/' + d.file); } catch {}
    db.prepare('DELETE FROM library WHERE id=?').run(d.id);
    log(req.user, 'ลบเอกสารคลังความรู้ ' + d.title);
    res.json({ ok: true });
  });
};
