module.exports = ({ app, db, auth }) => {
  db.exec('CREATE TABLE IF NOT EXISTS reads(user_id INTEGER, thread INTEGER, last INTEGER, PRIMARY KEY(user_id, thread))');
  const staff = u => ['admin', 'officer', 'head'].includes(u.role);

  app.get('/api/notify', auth(), (req, res) => {
    const u = req.user;
    db.prepare('UPDATE users SET last_seen=? WHERE id=?').run(Date.now(), u.id);
    const chats = db.prepare(`SELECT c.thread, COUNT(*) n, MAX(c.id) last FROM chats c
      LEFT JOIN reads r ON r.user_id=? AND r.thread=c.thread
      WHERE c.user_id!=? AND c.id>COALESCE(r.last,0) AND (? OR c.thread=?) GROUP BY c.thread`)
      .all(u.id, u.id, staff(u) ? 1 : 0, u.id);
    let jobs;
    if (staff(u)) {
      const want = u.role === 'head' ? ['รออนุมัติ', 'รอตรวจผล'] : ['รอมอบหมาย', 'ส่งกลับแก้ไข'];
      jobs = db.prepare('SELECT id, status FROM cases WHERE status IN (?,?)').all(...want);
    } else {
      jobs = db.prepare("SELECT id, status, team FROM plans WHERE status='มอบหมายแล้ว'").all().filter(p => JSON.parse(p.team).includes(u.id));
    }
    const reports = u.role === 'head' ? db.prepare('SELECT COUNT(*) n FROM reports WHERE ack_at IS NULL').get().n : 0;
    res.json({ chats, reports, jobs: jobs.map(j => `${j.id}:${j.status}`) });
  });

  app.post('/api/chat/read', auth(), (req, res) => {
    const t = staff(req.user) ? Number(req.body.user) : req.user.id;
    db.prepare('INSERT OR REPLACE INTO reads SELECT ?, ?, COALESCE(MAX(id),0) FROM chats WHERE thread=?').run(req.user.id, t, t);
    res.json({ ok: true });
  });
};
