// ข้อมูลสำหรับรายงานนำส่งกระทรวงและรายงานนำเสนอ (สัปดาห์/เดือน/ปี) คำนวณที่ฐานข้อมูลโดยตรง
module.exports = ({ app, db, auth, bad }) => {
  const MG = ['head', 'admin'], TZ = 25200;
  const rng = q => [Date.parse(q.from + 'T00:00:00+07:00'), Date.parse(q.to + 'T23:59:59.999+07:00')];
  const valid = ([f, t]) => Number.isFinite(f) && Number.isFinite(t) && t >= f && t - f < 372 * 864e5;
  const n = (sql, ...a) => db.prepare(sql).get(...a).n;
  const q1 = (sql, ...a) => db.prepare(sql).all(...a);

  app.get('/api/present/data', auth(...MG), (req, res) => {
    const [f, t] = rng(req.query); if (!valid([f, t])) return bad(res, 'ช่วงเวลาไม่ถูกต้อง (ไม่เกิน 1 ปี)');
    const len = t - f + 1, kpi = (a, b) => ({
      cases: n('SELECT COUNT(*) n FROM cases WHERE at BETWEEN ? AND ?', a, b), urgent: n('SELECT COUNT(*) n FROM cases WHERE urgent=1 AND at BETWEEN ? AND ?', a, b),
      plans: n('SELECT COUNT(*) n FROM plans WHERE at BETWEEN ? AND ?', a, b), visits: n('SELECT COUNT(*) n FROM visits WHERE at BETWEEN ? AND ?', a, b),
      visited: n('SELECT COUNT(DISTINCT case_id) n FROM visits WHERE at BETWEEN ? AND ?', a, b), closed: n('SELECT COUNT(*) n FROM cases WHERE closed_at BETWEEN ? AND ?', a, b),
      workers: n('SELECT COUNT(DISTINCT user_id) n FROM visits WHERE at BETWEEN ? AND ?', a, b) });
    const avg = sql => { const v = db.prepare(sql).get(f, t).v; return v == null ? null : v / 3600000; };
    const day = col => `strftime('%Y-%m-%d', (${col}/1000)+${TZ}, 'unixepoch')`;
    const dist = (col, extra = '') => `COALESCE(NULLIF(${col},''),'ไม่ระบุ')`;
    const cand = q1(`SELECT v.at, v.photos, c.code, c.district, c.area, u.name FROM visits v JOIN cases c ON c.id=v.case_id JOIN users u ON u.id=v.user_id
      WHERE v.at BETWEEN ? AND ? AND v.photos!='[]' ORDER BY v.at DESC LIMIT 400`, f, t);
    const byD = {}; cand.forEach(v => JSON.parse(v.photos).forEach(name => (byD[v.district || 'ไม่ระบุ'] ||= []).push({ name, at: v.at, code: v.code, district: v.district, area: v.area, by: v.name })));
    const photos = []; for (let i = 0; photos.length < 60; i++) { let any = false; for (const k of Object.keys(byD)) if (byD[k][i]) { photos.push(byD[k][i]); any = true; } if (!any) break; }
    res.json({ from: req.query.from, to: req.query.to, kpi: kpi(f, t), prev: kpi(f - len, f - 1),
      times: { assign: avg('SELECT AVG(assigned_at-at) v FROM cases WHERE at BETWEEN ? AND ? AND assigned_at>=at'),
        firstVisit: avg('SELECT AVG(fv.m-c.at) v FROM cases c JOIN (SELECT case_id, MIN(at) m FROM visits GROUP BY case_id) fv ON fv.case_id=c.id WHERE c.at BETWEEN ? AND ? AND fv.m>=c.at') },
      days: { cases: q1(`SELECT ${day('at')} d, COUNT(*) n FROM cases WHERE at BETWEEN ? AND ? GROUP BY d`, f, t), visits: q1(`SELECT ${day('at')} d, COUNT(*) n FROM visits WHERE at BETWEEN ? AND ? GROUP BY d`, f, t) },
      byDistrict: q1(`SELECT ${dist('c.district')} d, COUNT(*) cases FROM cases c WHERE c.at BETWEEN ? AND ? GROUP BY d ORDER BY cases DESC`, f, t),
      visitsByDistrict: q1(`SELECT ${dist('c.district')} d, COUNT(*) visits FROM visits v JOIN cases c ON c.id=v.case_id WHERE v.at BETWEEN ? AND ? GROUP BY d`, f, t),
      byStatus: q1('SELECT status s, COUNT(*) n FROM cases WHERE at BETWEEN ? AND ? GROUP BY s ORDER BY n DESC', f, t),
      byProblem: q1(`SELECT ${dist('problem')} s, COUNT(*) n FROM cases WHERE at BETWEEN ? AND ? GROUP BY s ORDER BY n DESC LIMIT 8`, f, t),
      bySource: q1(`SELECT ${dist('source')} s, COUNT(*) n FROM cases WHERE at BETWEEN ? AND ? GROUP BY s ORDER BY n DESC`, f, t),
      top: q1('SELECT u.name, u.code, COUNT(*) visits, COUNT(DISTINCT v.case_id) cases FROM visits v JOIN users u ON u.id=v.user_id WHERE v.at BETWEEN ? AND ? GROUP BY u.id ORDER BY visits DESC LIMIT 10', f, t),
      photos });
  });

  app.get('/api/report2', auth(...MG), (req, res) => {
    const type = String(req.query.type);
    if (type === 'visits') {
      const [f, t] = rng(req.query); if (!valid([f, t])) return bad(res, 'ช่วงเวลาไม่ถูกต้อง');
      const det = req.query.detail === '1';
      const rows = q1(`SELECT v.at, c.code, c.district, c.area, u.code ucode, u.name${det ? ', substr(v.detail,1,300) detail' : ''}, json_array_length(v.photos) photos FROM visits v JOIN cases c ON c.id=v.case_id JOIN users u ON u.id=v.user_id
        WHERE v.at BETWEEN ? AND ? ORDER BY v.at LIMIT 5001`, f, t);
      return res.json({ truncated: rows.length > 5000, rows: rows.slice(0, 5000) });
    }
    if (type === 'overdue') {
      const days = Math.min(90, Math.max(1, Number(req.query.days) || 7)), cut = Date.now() - days * 864e5, today = new Date(Date.now() + TZ * 1000).toISOString().slice(0, 10);
      const lim = sql => q1(sql + ' LIMIT 201');
      const pack = rows => ({ total: rows.length > 200 ? '200+' : rows.length, rows: rows.slice(0, 200) });
      return res.json({ days,
        waitReview: pack(db.prepare(`SELECT c.code, c.problem, c.district, c.area, MAX(v.at) at FROM plans p JOIN cases c ON c.id=p.case_id JOIN visits v ON v.case_id=c.id WHERE p.status='รอตรวจผล' GROUP BY p.id HAVING MAX(v.at)<? ORDER BY at LIMIT 201`).all(cut)),
        followLate: pack(db.prepare("SELECT c.code, c.problem, c.district, c.area, p.next_date at FROM plans p JOIN cases c ON c.id=p.case_id WHERE p.next_date IS NOT NULL AND p.next_date!='' AND p.next_date<? AND p.status IN ('รอตรวจผล','นัดหมายแล้ว','มอบหมายแล้ว') ORDER BY p.next_date LIMIT 201").all(today)),
        notVisited: pack(db.prepare(`SELECT c.code, c.problem, c.district, c.area, c.assigned_at at FROM cases c WHERE c.status IN ('มอบหมายแล้ว','นัดหมายแล้ว') AND c.assigned_at<? AND NOT EXISTS (SELECT 1 FROM visits v WHERE v.case_id=c.id) ORDER BY c.assigned_at LIMIT 201`).all(cut)),
        urgentWaiting: pack(lim("SELECT code, problem, district, area, at FROM cases WHERE urgent=1 AND status='รอมอบหมาย' ORDER BY at")) });
    }
    if (type === 'sla') {
      const [f, t] = rng(req.query); if (!valid([f, t])) return bad(res, 'ช่วงเวลาไม่ถูกต้อง');
      const rows = q1(`SELECT COALESCE(NULLIF(c.district,''),'ไม่ระบุ') d, (c.assigned_at-c.at)/3600000.0 a, (fv.m-c.at)/3600000.0 f FROM cases c LEFT JOIN (SELECT case_id, MIN(at) m FROM visits GROUP BY case_id) fv ON fv.case_id=c.id WHERE c.at BETWEEN ? AND ?`, f, t);
      return res.json({ rows });
    }
    bad(res, 'ไม่รู้จักประเภทรายงาน');
  });
};
