module.exports = ({ app, db, auth }) => {
  const km = (a, b) => {
    const r = x => x * Math.PI / 180;
    const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  };
  app.post('/api/team/candidates', auth('admin', 'officer', 'head'), (req, res) => {
    const { district = '', role = '', sort = 'dist', radius = 0, ready = false, q = '' } = req.body;
    const ids = (Array.isArray(req.body.case_ids) ? req.body.case_ids : []).slice(0, 1000).map(Number).filter(Number.isFinite);
    const cs = ids.length ? db.prepare(`SELECT code, lat, lng FROM cases WHERE lat IS NOT NULL AND id IN (${ids.map(() => '?').join(',')})`).all(...ids) : [];
    // เคสมากกว่า 30 เคส วัดระยะถึงจุดกึ่งกลางกลุ่มเคสแทน เพื่อไม่ให้ช้า
    const grouped = cs.length > 30;
    const pts = grouped ? [{ lat: cs.reduce((s, c) => s + c.lat, 0) / cs.length, lng: cs.reduce((s, c) => s + c.lng, 0) / cs.length }] : cs;
    const load = {};
    db.prepare("SELECT team FROM plans WHERE status IN ('รออนุมัติ','มอบหมายแล้ว','นัดหมายแล้ว')").all()
      .forEach(p => JSON.parse(p.team).forEach(i => load[i] = (load[i] || 0) + 1));
    const like = `%${q}%`;
    let rows = db.prepare(`SELECT id, code, name, role, district, area, ready, lat, lng, last_seen FROM users
      WHERE status='active' AND role IN ('apm','mun') AND (?='' OR district=?) AND (?='' OR role=?) AND (?=0 OR ready=1)
      AND (?='' OR name LIKE ? OR code LIKE ?) LIMIT 5000`).all(district, district, role, role, ready ? 1 : 0, q, like, like)
      .map(u => {
        const ds = u.lat != null && pts.length ? pts.map(p => km(p, u)) : null;
        return { id: u.id, code: u.code, name: u.name, role: u.role, district: u.district, area: u.area, ready: u.ready,
          online: Date.now() - (u.last_seen || 0) < 120000, load: load[u.id] || 0,
          min: ds && Math.min(...ds), avg: ds && ds.reduce((a, b) => a + b, 0) / ds.length,
          per: ds && !grouped && cs.length <= 3 ? cs.map((c, i) => ({ code: c.code, km: ds[i] })) : undefined };
      });
    if (Number(radius) > 0) rows = rows.filter(u => u.min != null && u.min <= Number(radius));
    rows.sort(sort === 'name' || !pts.length ? (a, b) => (a.name || '').localeCompare(b.name || '', 'th')
      : (a, b) => (a.min ?? 1e9) - (b.min ?? 1e9) || a.load - b.load);
    res.json({ total: rows.length, rows: rows.slice(0, 200), n: cs.length, grouped });
  });
};
