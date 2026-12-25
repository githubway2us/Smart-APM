module.exports = ({ app, db, auth, hash, verify, sessions, bad, coord, log, fy, pad, setCase }) => {
  for (const c of ['cases.district', 'users.district', 'users.position', 'users.address', 'users.skills', 'users.photo', 'users.must_change']) {
    const [t, col] = c.split('.');
    try { db.exec(`ALTER TABLE ${t} ADD COLUMN ${col} TEXT`); } catch {}
  }
  db.pragma('journal_mode = WAL');
  db.exec(`CREATE TABLE IF NOT EXISTS places(id INTEGER PRIMARY KEY, name TEXT, type TEXT, district TEXT, lat REAL, lng REAL);
    CREATE INDEX IF NOT EXISTS i_plans_case ON plans(case_id);
    CREATE INDEX IF NOT EXISTS i_visits_case ON visits(case_id);`);

  app.get('/api/places', auth(), (req, res) => res.json(db.prepare('SELECT * FROM places ORDER BY district, name').all()));
  app.post('/api/places', auth('admin', 'officer'), (req, res) => {
    const rows = req.body.rows;
    if (!Array.isArray(rows) || !rows.length || !rows.every(r => r.name && coord(r.lat, r.lng))) return bad(res, 'ต้องมีชื่อและพิกัดที่ถูกต้องทุกแถว');
    const ins = db.prepare('INSERT INTO places(name,type,district,lat,lng) VALUES(?,?,?,?,?)');
    db.transaction(() => rows.forEach(r => ins.run(r.name, r.type, r.district, r.lat, r.lng)))();
    log(req.user, 'เพิ่มจุดพิกัด ' + rows.length);
    res.json({ ok: true });
  });
  app.post('/api/places/:id/delete', auth('admin', 'officer'), (req, res) => { db.prepare('DELETE FROM places WHERE id=?').run(req.params.id); res.json({ ok: true }); });

  app.post('/api/bulk/plans', auth('admin', 'officer', 'head'), (req, res) => {
    const { case_ids, team, detail, split } = req.body;
    const ok = db.prepare("SELECT 1 FROM users WHERE id=? AND status='active' AND role IN ('apm','mun')");
    if (!Array.isArray(case_ids) || !case_ids.length || case_ids.length > 1000 || !Array.isArray(team) || !team.length || !team.every(i => ok.get(i)) || !detail)
      return bad(res, 'เลือกเคส (ไม่เกิน 1,000) เลือกทีม และเขียนข้อสั่งการ');
    let n = 0;
    db.transaction(() => case_ids.forEach(id => {
      const c = db.prepare("SELECT * FROM cases WHERE id=? AND status IN ('รอมอบหมาย','ส่งกลับแก้ไข','ปิดเคส')").get(id);
      if (!c) return;
      const status = c.urgent ? 'มอบหมายแล้ว' : 'รออนุมัติ';
      const pid = db.prepare('INSERT INTO plans(case_id,team,detail,status,note,at) VALUES(?,?,?,?,?,?)')
        .run(c.id, JSON.stringify(split ? [team[n % team.length]] : team), detail, status, c.urgent ? 'เร่งด่วน: สั่งการก่อนอนุมัติ' : '', Date.now()).lastInsertRowid;
      db.prepare('UPDATE plans SET code=? WHERE id=?').run(`PLAN-${fy()}-${pad(pid)}`, pid);
      db.prepare("UPDATE plans SET status='แทนที่แล้ว' WHERE case_id=? AND status='ส่งกลับแก้ไข' AND id!=?").run(c.id, pid);
      setCase(c.id, status); n++;
    }))();
    log(req.user, 'สร้างแผนแบบกลุ่ม ' + n);
    res.json({ n });
  });
  app.post('/api/bulk/approve', auth('head'), (req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.slice(0, 1000) : [];
    let n = 0;
    db.transaction(() => ids.forEach(id => {
      const p = db.prepare("SELECT * FROM plans WHERE id=? AND status='รออนุมัติ'").get(id);
      if (!p) return;
      db.prepare("UPDATE plans SET status='มอบหมายแล้ว' WHERE id=?").run(id);
      setCase(p.case_id, 'มอบหมายแล้ว'); log(req.user, 'approve แผน ' + id); n++;
    }))();
    res.json({ n });
  });

  const drop = (id, keep) => sessions.forEach((s, t) => { if (s.id === id && t !== keep) sessions.delete(t); });
  app.get('/api/profile', auth(), (req, res) => {
    const { pass, ...u } = req.user; res.json(u);
  });
  app.post('/api/profile', auth(), (req, res) => {
    const b = req.body;
    if (!b.name || (b.photo && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.photo))) return bad(res, 'ข้อมูลไม่ถูกต้อง');
    db.prepare('UPDATE users SET name=?, phone=?, district=?, area=?, position=?, address=?, skills=?, photo=COALESCE(?,photo) WHERE id=?')
      .run(b.name, b.phone, b.district, b.area, b.position, b.address, b.skills, b.photo || null, req.user.id);
    res.json({ ok: true });
  });
  app.post('/api/password', auth(), (req, res) => {
    const { old, next } = req.body;
    if (!verify(String(old || ''), req.user.pass) || String(next || '').length < 8) return bad(res, 'รหัสเดิมไม่ถูกต้อง หรือรหัสใหม่สั้นกว่า 8 ตัว');
    db.prepare('UPDATE users SET pass=?, must_change=NULL WHERE id=?').run(hash(String(next)), req.user.id);
    drop(req.user.id, req.headers.authorization);
    res.json({ ok: true });
  });
  app.post('/api/users/:id/reset', auth('admin'), (req, res) => {
    const id = Number(req.params.id), temp = require('crypto').randomBytes(5).toString('hex');
    if (!db.prepare('UPDATE users SET pass=?, must_change=1 WHERE id=?').run(hash(temp), id).changes) return bad(res, 'ไม่พบบัญชี');
    drop(id); log(req.user, 'รีเซ็ตรหัสผ่านบัญชี ' + id);
    res.json({ temp });
  });
};
