module.exports = ({ app, db, auth, bad, log }) => {
  for (const c of ['consent_at', 'consent_ver', 'last_seen']) try { db.exec(`ALTER TABLE users ADD COLUMN ${c} INTEGER`); } catch {}
  db.exec('CREATE INDEX IF NOT EXISTS i_users_status ON users(status, role, district)');
  const PREFIX = { apm: 'APM', mun: 'MUN', officer: 'OFF', head: 'HEAD' };

  app.post('/api/consent', auth(), (req, res) => {
    db.prepare('UPDATE users SET consent_at=?, consent_ver=1 WHERE id=?').run(Date.now(), req.user.id);
    log(req.user, 'ยอมรับ PDPA v1'); res.json({ ok: true });
  });

  // ผู้ปฏิบัติงานที่สแตนด์บาย: ทุกสิทธิ์เห็นได้ (ไม่รวมเบอร์โทร) online = เปิดแอปในช่วง 2 นาที
  app.get('/api/online', auth(), (req, res) => {
    const rows = db.prepare("SELECT id, code, name, role, district, lat, lng, last_seen FROM users WHERE status='active' AND ready=1 AND role IN ('apm','mun') AND lat IS NOT NULL").all();
    res.json(rows.map(u => ({ ...u, online: Date.now() - (u.last_seen || 0) < 120000 })));
  });

  app.get('/api/accounts', auth('admin'), (req, res) => {
    const { q = '', status = '', role = '', district = '' } = req.query, page = Math.max(0, Number(req.query.page) || 0);
    const where = `role!='admin' AND (status!='deleted' OR ?='deleted') AND (?='' OR status=?) AND (?='' OR role=?) AND (?='' OR district=?)
      AND (?='' OR name LIKE ? OR username LIKE ? OR code LIKE ?)`;
    const like = `%${q}%`, args = [status, status, status, role, role, district, district, q, like, like, like];
    res.json({
      total: db.prepare(`SELECT COUNT(*) n FROM users WHERE ${where}`).get(...args).n,
      pending: db.prepare("SELECT COUNT(*) n FROM users WHERE status='pending'").get().n,
      rows: db.prepare(`SELECT id, code, username, name, role, status, district, phone, ready FROM users WHERE ${where} ORDER BY id DESC LIMIT 30 OFFSET ?`).all(...args, page * 30),
    });
  });

  app.post('/api/accounts/bulk', auth('admin'), (req, res) => {
    const { ids, status } = req.body;
    if (!Array.isArray(ids) || ids.length > 500 || !['active', 'suspended'].includes(status)) return bad(res, 'ข้อมูลไม่ถูกต้อง');
    let n = 0;
    db.transaction(() => ids.forEach(id => {
      const u = db.prepare("SELECT * FROM users WHERE id=? AND role!='admin' AND id!=? AND status!='deleted'").get(id, req.user.id);
      if (!u) return;
      const code = u.code || `${PREFIX[u.role]}-${String(u.id).padStart(5, '0')}`;
      db.prepare('UPDATE users SET status=?, code=? WHERE id=?').run(status, code, u.id); n++;
    }))();
    log(req.user, `${status} บัญชีแบบกลุ่ม ${n}`); res.json({ n });
  });
};
