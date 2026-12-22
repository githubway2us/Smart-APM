module.exports = ({ app, db, auth, bad, log }) => {
  db.exec(`CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, date TEXT, time TEXT, title TEXT, detail TEXT, roles TEXT, district TEXT);
    CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, user_id INTEGER, at INTEGER, plan_date TEXT, body TEXT, ack_at INTEGER, comment TEXT)`);
  const boss = u => ['head', 'admin'].includes(u.role);

  app.get('/api/events', auth(), (req, res) => {
    const u = req.user;
    res.json(db.prepare('SELECT * FROM events ORDER BY date, time').all().filter(e => boss(u) ||
      ((e.roles === 'all' || e.roles.split(',').includes(u.role)) && (!e.district || e.district === u.district))));
  });
  app.post('/api/events', auth('head'), (req, res) => {
    const { date, time, title, detail, roles, district } = req.body;
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !title || !roles) return bad(res, 'ระบุวันที่ หัวข้อ และผู้ที่เห็นได้');
    db.prepare('INSERT INTO events(date,time,title,detail,roles,district) VALUES(?,?,?,?,?,?)').run(date, time, title, detail, String(roles), district);
    log(req.user, 'เพิ่มนัดสำคัญ ' + date);
    res.json({ ok: true });
  });
  app.post('/api/events/:id/delete', auth('head'), (req, res) => {
    db.prepare('DELETE FROM events WHERE id=?').run(req.params.id);
    log(req.user, 'ลบนัดสำคัญ ' + req.params.id);
    res.json({ ok: true });
  });

  app.get('/api/reports', auth(), (req, res) => res.json(db.prepare(
    'SELECT r.*, u.code, u.name FROM reports r JOIN users u ON u.id=r.user_id WHERE ? OR r.user_id=? ORDER BY r.id DESC LIMIT 200')
    .all(boss(req.user) ? 1 : 0, req.user.id)));
  app.post('/api/reports', auth(), (req, res) => {
    const body = String(req.body.body || '').trim().slice(0, 5000);
    if (!body || !req.body.plan_date) return bad(res, 'ระบุวันที่และรายละเอียดแผน');
    db.prepare('INSERT INTO reports(user_id,at,plan_date,body) VALUES(?,?,?,?)').run(req.user.id, Date.now(), req.body.plan_date, body);
    res.json({ ok: true });
  });
  app.post('/api/reports/:id/ack', auth('head'), (req, res) => {
    db.prepare('UPDATE reports SET ack_at=?, comment=? WHERE id=? AND ack_at IS NULL').run(Date.now(), String(req.body.comment || ''), req.params.id);
    log(req.user, 'รับทราบแผนงาน ' + req.params.id);
    res.json({ ok: true });
  });
};
