// รองรับข้อมูลจำนวนมาก (หลายหมื่นเคส): ค้นหา/แบ่งหน้า/นับสถิติ/แผนที่ตามกรอบมองเห็น/ส่งออก ทำที่ฝั่งเซิร์ฟเวอร์
module.exports = ({ app, db, auth, bad, log }) => {
  try { db.exec('ALTER TABLE plans ADD COLUMN at INTEGER'); } catch {}
  db.exec(`CREATE INDEX IF NOT EXISTS i_cases_status ON cases(status); CREATE INDEX IF NOT EXISTS i_cases_district ON cases(district);
    CREATE INDEX IF NOT EXISTS i_cases_at ON cases(at); CREATE INDEX IF NOT EXISTS i_cases_xy ON cases(lat, lng);
    CREATE INDEX IF NOT EXISTS i_plans_status ON plans(status); CREATE INDEX IF NOT EXISTS i_plans_at ON plans(at);`);
  const STAFF = ['admin', 'officer', 'head'], isStaff = u => STAFF.includes(u.role);
  const HIDDEN = ['รออนุมัติ', 'ส่งกลับแก้ไข', 'แทนที่แล้ว', 'ปิดเคส'];
  const size = q => Math.min(100, Math.max(1, Math.floor(Number(q.size)) || 50)), page = q => Math.max(0, Math.floor(Number(q.page)) || 0);
  const inList = (col, str, w, a) => { const s = String(str || '').split(',').filter(Boolean).slice(0, 12); if (s.length) { w.push(`${col} IN (${s.map(() => '?').join(',')})`); a.push(...s); } };

  const caseWhere = q => {
    const w = ['1=1'], a = [];
    inList('status', q.status, w, a);
    if (q.district) { w.push('district=?'); a.push(String(q.district)); }
    if (q.urgent === '1') w.push('urgent=1');
    if (q.q) { const l = `%${q.q}%`; w.push('(code LIKE ? OR problem LIKE ? OR area LIKE ? OR client_name LIKE ?)'); a.push(l, l, l, l); }
    return [w.join(' AND '), a];
  };
  const mine = id => `instr(',' || replace(replace(replace(p.team,'[',''),']',''),' ','') || ',', ',${Number(id)},') > 0`;
  const planWhere = req => {
    const q = req.query, u = req.user, w = ['1=1'], a = [];
    if (!isStaff(u)) { w.push(mine(u.id), `p.status NOT IN (${HIDDEN.map(() => '?').join(',')})`); a.push(...HIDDEN); }
    inList('p.status', q.status, w, a);
    if (q.district) { w.push('c.district=?'); a.push(String(q.district)); }
    if (q.urgent === '1') w.push('c.urgent=1');
    if (q.q) { const l = `%${q.q}%`; w.push('(c.code LIKE ? OR c.problem LIKE ? OR c.area LIKE ?)'); a.push(l, l, l); }
    if (isStaff(u) && q.uq) {
      const l = `%${q.uq}%`, ids = db.prepare("SELECT id FROM users WHERE role IN ('apm','mun') AND (name LIKE ? OR code LIKE ? OR username LIKE ?) LIMIT 50").all(l, l, l).map(x => x.id);
      w.push(ids.length ? '(' + ids.map(mine).join(' OR ') + ')' : '0');
    }
    if (q.from) { w.push('p.at>=?'); a.push(Date.parse(q.from + 'T00:00:00+07:00') || 0); }
    if (q.to) { w.push('p.at<=?'); a.push(Date.parse(q.to + 'T23:59:59+07:00') || 0); }
    return [w.join(' AND '), a];
  };
  const FROM = 'FROM plans p JOIN cases c ON c.id=p.case_id';
  const withTeam = rows => {
    const ids = [...new Set(rows.flatMap(r => JSON.parse(r.team)))], m = new Map();
    for (let i = 0; i < ids.length; i += 500) {
      const part = ids.slice(i, i + 500);
      db.prepare(`SELECT id, code, name, phone, role FROM users WHERE id IN (${part.map(() => '?').join(',')})`).all(...part).forEach(u => m.set(u.id, u));
    }
    return rows.map(r => ({ ...r, team: JSON.parse(r.team).map(i => m.get(i)).filter(Boolean) }));
  };

  app.get('/api/stats', auth(...STAFF), (req, res) => {
    const cases = {}; db.prepare('SELECT status, COUNT(*) n FROM cases GROUP BY status').all().forEach(r => cases[r.status] = r.n);
    const plans = {}; db.prepare('SELECT status, COUNT(*) n FROM plans GROUP BY status').all().forEach(r => plans[r.status] = r.n);
    const one = sql => db.prepare(sql).get().n;
    res.json({ cases, plans, total: one('SELECT COUNT(*) n FROM cases'), open: one("SELECT COUNT(*) n FROM cases WHERE status!='ปิดเคส'"),
      urgentOpen: one("SELECT COUNT(*) n FROM cases WHERE urgent=1 AND status!='ปิดเคส'"), noXY: one("SELECT COUNT(*) n FROM cases WHERE lat IS NULL AND status!='ปิดเคส'"),
      byDistrict: db.prepare("SELECT COALESCE(NULLIF(district,''),'ไม่ระบุ') d, COUNT(*) n FROM cases WHERE status!='ปิดเคส' GROUP BY d ORDER BY n DESC").all(),
      workers: db.prepare("SELECT COUNT(*) total, COALESCE(SUM(ready),0) ready FROM users WHERE status='active' AND role IN ('apm','mun')").get() });
  });

  app.get('/api/cases/search', auth(...STAFF), (req, res) => {
    const [w, a] = caseWhere(req.query), n = size(req.query), off = page(req.query) * n;
    const rows = db.prepare(`SELECT id, code, source, problem, area, district, status, urgent, at, lat, lng, substr(detail,1,300) detail FROM cases WHERE ${w}
      ORDER BY urgent DESC, COALESCE(at,0) ASC, id ASC LIMIT ? OFFSET ?`).all(...a, n, off);
    const ret = db.prepare("SELECT id, note, detail, team FROM plans WHERE case_id=? AND status='ส่งกลับแก้ไข' ORDER BY id DESC LIMIT 1");
    rows.filter(r => r.status === 'ส่งกลับแก้ไข').forEach(r => { const p = ret.get(r.id); if (p) r.ret = withTeam([p])[0]; });
    res.json({ total: db.prepare(`SELECT COUNT(*) n FROM cases WHERE ${w}`).get(...a).n, rows });
  });
  app.get('/api/cases/ids', auth(...STAFF), (req, res) => {
    const [w, a] = caseWhere(req.query);
    res.json({ total: db.prepare(`SELECT COUNT(*) n FROM cases WHERE ${w}`).get(...a).n,
      ids: db.prepare(`SELECT id FROM cases WHERE ${w} ORDER BY urgent DESC, COALESCE(at,0) ASC, id ASC LIMIT 1000`).all(...a).map(r => r.id) });
  });
  app.get('/api/cases/:id/full', auth(...STAFF), (req, res) => {
    const c = db.prepare('SELECT * FROM cases WHERE id=?').get(req.params.id);
    if (!c) return bad(res, 'ไม่พบเคส');
    log(req.user, 'เปิดดูเคส ' + c.id);
    res.json({ case: c, plans: withTeam(db.prepare('SELECT * FROM plans WHERE case_id=? ORDER BY id DESC').all(c.id)) });
  });

  app.get('/api/plans/search', auth(), (req, res) => {
    const [w, a] = planWhere(req), n = size(req.query), off = page(req.query) * n;
    const rows = db.prepare(`SELECT p.id, p.code, p.case_id, p.team, p.detail, p.status, p.note, p.appoint, p.next_date, p.at, c.code case_code, c.problem, c.area, c.district, c.urgent, c.lat, c.lng
      ${FROM} WHERE ${w} ORDER BY p.id DESC LIMIT ? OFFSET ?`).all(...a, n, off);
    res.json({ total: db.prepare(`SELECT COUNT(*) n ${FROM} WHERE ${w}`).get(...a).n, rows: withTeam(rows) });
  });
  app.get('/api/plans/ids', auth('head', 'admin', 'officer'), (req, res) => {
    const [w, a] = planWhere(req);
    res.json({ total: db.prepare(`SELECT COUNT(*) n ${FROM} WHERE ${w}`).get(...a).n,
      ids: db.prepare(`SELECT p.id ${FROM} WHERE ${w} ORDER BY p.id DESC LIMIT 1000`).all(...a).map(r => r.id) });
  });
  app.get('/api/plans/appoints', auth(), (req, res) => {
    const m = /^\d{4}-\d\d$/.test(req.query.month) ? req.query.month : '', [w, a] = planWhere({ ...req, query: {} });
    if (!m) return bad(res, 'ระบุเดือน');
    const rows = db.prepare(`SELECT p.id, p.team, p.status, p.appoint, p.next_date, c.code case_code, c.problem ${FROM}
      WHERE ${w} AND p.status!='ปิดเคส' AND (p.appoint LIKE ? OR p.next_date LIKE ?) LIMIT 2000`).all(...a, m + '%', m + '%');
    res.json(withTeam(rows));
  });

  app.get('/api/export/plans', auth(), (req, res) => {
    const pii = req.query.pii === '1', [w, a] = planWhere(req);
    const rows = db.prepare(`SELECT p.id, p.code, p.status, p.detail, p.note, p.appoint, p.next_date, p.at, p.team, c.code case_code, c.problem, c.district, c.area, c.urgent
      ${pii ? ', c.client_name, c.client_phone, c.address' : ''} ${FROM} WHERE ${w} ORDER BY p.id LIMIT 50001`).all(...a);
    const truncated = rows.length > 50000; if (truncated) rows.pop();
    log(req.user, `ส่งออกสรุปคำสั่ง ${rows.length} แผน${pii ? ' (รวมข้อมูลผู้รับบริการ)' : ''}`);
    res.json({ truncated, rows: withTeam(rows) });
  });

  // แผนที่ตามกรอบที่มองเห็น: จุดน้อยแสดงเป็นหมุด จุดมากรวมเป็นช่องตาราง
  app.get('/api/cases/map', auth(...STAFF), (req, res) => {
    const q = req.query, [s, w0, n, e] = ['south', 'west', 'north', 'east'].map(k => Number(q[k]));
    if (![s, w0, n, e].every(Number.isFinite)) return bad(res, 'กรอบแผนที่ไม่ถูกต้อง');
    const [w, a] = caseWhere({ ...q, status: q.status || '' });
    const where = `${w} ${q.status ? '' : "AND status!='ปิดเคส'"} AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?`, args = [...a, s, n, w0, e];
    const total = db.prepare(`SELECT COUNT(*) n FROM cases WHERE ${where}`).get(...args).n;
    if (total <= 1500) return res.json({ mode: 'points', total, rows: db.prepare(`SELECT id, code, problem, status, urgent, area, district, lat, lng FROM cases WHERE ${where}`).all(...args) });
    const step = 84 / 2 ** Math.min(18, Math.max(1, Number(q.zoom) || 10));
    res.json({ mode: 'cells', total, cells: db.prepare(`SELECT AVG(lat) lat, AVG(lng) lng, COUNT(*) n, SUM(urgent) u FROM cases WHERE ${where}
      GROUP BY CAST(lat/? AS INTEGER), CAST(lng/? AS INTEGER) LIMIT 2000`).all(...args, step, step) });
  });
  app.get('/api/cases/near', auth(...STAFF), (req, res) => {
    const lat = Number(req.query.lat), lng = Number(req.query.lng), r = Math.min(50, Number(req.query.r) || 5), dLat = r / 111, dLng = r / (111 * Math.cos(lat * Math.PI / 180));
    const rad = x => x * Math.PI / 180;
    const rows = db.prepare("SELECT lat, lng, urgent FROM cases WHERE status!='ปิดเคส' AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?").all(lat - dLat, lat + dLat, lng - dLng, lng + dLng)
      .filter(c => 12742 * Math.asin(Math.sqrt(Math.sin(rad(c.lat - lat) / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(c.lat)) * Math.sin(rad(c.lng - lng) / 2) ** 2)) <= r);
    res.json({ n: rows.length, urgent: rows.filter(c => c.urgent).length });
  });
};
