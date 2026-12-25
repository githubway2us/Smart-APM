// แก้ไข/เพิ่มรูป/ลบ ประวัติการเยี่ยม (เจ้าของรายการหรือแอดมิน) ล็อกเมื่อปิดเคสแล้ว ยกเว้นแอดมิน
const fs = require('fs'), crypto = require('crypto');
module.exports = ({ app, db, auth, bad, log }) => {
  for (const c of ['edited_at INTEGER', 'edited_by INTEGER']) try { db.exec(`ALTER TABLE visits ADD COLUMN ${c}`); } catch {}
  const check = (req, res) => {
    const v = db.prepare('SELECT * FROM visits WHERE id=?').get(req.params.id);
    if (!v || (!['admin', 'head'].includes(req.user.role) && v.user_id !== req.user.id)) { res.status(403).json({ error: 'ไม่มีสิทธิ์' }); return null; }
    if (!['admin', 'head'].includes(req.user.role) && db.prepare("SELECT 1 FROM cases WHERE id=? AND status='ปิดเคส'").get(v.case_id)) { bad(res, 'เคสถูกปิดแล้ว แก้ไขไม่ได้ ติดต่อแอดมิน'); return null; }
    return v;
  };
  const unlink = names => names.forEach(n => { try { fs.unlinkSync('uploads/' + n); } catch {} });

  app.post('/api/visits/:id', auth(), (req, res) => {
    const v = check(req, res); if (!v) return;
    const detail = String(req.body.detail || '').trim().slice(0, 3000), remove = req.body.remove || [], add = req.body.add || [];
    if (!detail || !Array.isArray(remove) || !Array.isArray(add)) return bad(res, 'กรอกรายละเอียด');
    const old = JSON.parse(v.photos), keep = old.filter(n => !remove.includes(n));
    if (keep.length + add.length > 4) return bad(res, 'แนบรูปได้ไม่เกิน 4 รูป');
    const bufs = add.map(x => Buffer.from(String(x).split(',')[1] || '', 'base64'));
    if (!bufs.every(b => b[0] === 0xff && b[1] === 0xd8)) return bad(res, 'ไฟล์รูปไม่ถูกต้อง');
    const names = bufs.map(b => { const n = crypto.randomUUID() + '.jpg'; fs.writeFileSync('uploads/' + n, b); return n; });
    db.prepare('UPDATE visits SET detail=?, photos=?, edited_at=?, edited_by=? WHERE id=?').run(detail, JSON.stringify([...keep, ...names]), Date.now(), req.user.id, v.id);
    unlink(old.filter(n => remove.includes(n)));
    const latest = db.prepare('SELECT MAX(id) m FROM visits WHERE case_id=?').get(v.case_id).m === v.id;
    if (latest) db.prepare("UPDATE plans SET result=? WHERE case_id=? AND status='รอตรวจผล'").run(detail, v.case_id);
    log(req.user, `แก้ไขประวัติการเยี่ยม ${v.id}`); res.json({ ok: true });
  });

  app.post('/api/visits/:id/delete', auth(), (req, res) => {
    const v = check(req, res); if (!v) return;
    unlink(JSON.parse(v.photos));
    db.prepare('DELETE FROM visits WHERE id=?').run(v.id);
    if (!db.prepare('SELECT 1 FROM visits WHERE case_id=?').get(v.case_id)) { // ไม่เหลือประวัติ: ให้ทีมส่งผลใหม่ได้
      db.prepare("UPDATE plans SET status='มอบหมายแล้ว', result=NULL WHERE case_id=? AND status='รอตรวจผล'").run(v.case_id);
      db.prepare("UPDATE cases SET status='มอบหมายแล้ว' WHERE id=? AND status='รอตรวจผล'").run(v.case_id);
    }
    log(req.user, `ลบประวัติการเยี่ยม ${v.id}`); res.json({ ok: true });
  });
};
