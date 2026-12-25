// แผนเดินทางที่บันทึกไว้: แก้ไข/ลบได้จนกว่าหัวหน้าจะรับทราบ
module.exports = ({ app, db, auth, bad, log }) => {
  for (const c of ['data TEXT', 'status TEXT', 'edited_at INTEGER']) try { db.exec(`ALTER TABLE reports ADD COLUMN ${c}`); } catch {}
  const mine = (u, r) => r && r.user_id === u.id;

  app.get('/api/trips', auth(), (req, res) => res.json(db.prepare(`SELECT r.*, u.code, u.name FROM reports r JOIN users u ON u.id=r.user_id
    WHERE r.user_id=? OR (? AND COALESCE(r.status,'sent')='sent') ORDER BY r.id DESC LIMIT 200`).all(req.user.id, req.user.role === 'head' ? 1 : 0)
    .map(r => ({ ...r, status: r.status || 'sent', data: r.data ? JSON.parse(r.data) : null }))));

  app.post('/api/trips', auth(), (req, res) => {
    const { id, data, send } = req.body, body = String(req.body.body || '').trim().slice(0, 20000);
    const days = data?.days;
    if (!Array.isArray(days) || !days.length || days.length > 31 || !body || !/^\d{4}-\d\d-\d\d$/.test(String(days[0].date))) return bad(res, 'ข้อมูลแผนไม่ถูกต้อง');
    if (days.some(d => !Array.isArray(d.stops) || d.stops.length > 100)) return bad(res, 'แต่ละวันมีได้ไม่เกิน 100 จุด');
    const json = JSON.stringify(data), status = send ? 'sent' : 'draft';
    if (id) {
      const r = db.prepare('SELECT * FROM reports WHERE id=?').get(id);
      if (!mine(req.user, r)) return res.status(403).json({ error: 'ไม่มีสิทธิ์' });
      if (r.ack_at) return bad(res, 'หัวหน้ารับทราบแล้ว แก้ไขไม่ได้');
      db.prepare('UPDATE reports SET plan_date=?, body=?, data=?, status=?, edited_at=? WHERE id=?').run(days[0].date, body, json, status, Date.now(), id);
      log(req.user, 'แก้ไขแผนเดินทาง ' + id);
      return res.json({ id });
    }
    const nid = db.prepare('INSERT INTO reports(user_id,at,plan_date,body,data,status) VALUES(?,?,?,?,?,?)').run(req.user.id, Date.now(), days[0].date, body, json, status).lastInsertRowid;
    log(req.user, 'บันทึกแผนเดินทาง ' + nid);
    res.json({ id: nid });
  });

  app.post('/api/trips/:id/delete', auth(), (req, res) => {
    const r = db.prepare('SELECT * FROM reports WHERE id=?').get(req.params.id);
    if (!mine(req.user, r)) return res.status(403).json({ error: 'ไม่มีสิทธิ์' });
    if (r.ack_at) return bad(res, 'หัวหน้ารับทราบแล้ว ลบไม่ได้');
    db.prepare('DELETE FROM reports WHERE id=?').run(r.id);
    log(req.user, 'ลบแผนเดินทาง ' + r.id);
    res.json({ ok: true });
  });
};
