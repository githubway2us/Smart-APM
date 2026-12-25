module.exports = ({ app, db, auth, bad, coord, log, fy, pad }) => {
  for (const c of ['ext_ref', 'client_name', 'client_phone', 'address', 'ctype']) try { db.exec(`ALTER TABLE cases ADD COLUMN ${c} TEXT`); } catch {}
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS i_cases_ext ON cases(ext_ref) WHERE ext_ref IS NOT NULL');
  const s = (v, n) => String(v ?? '').trim().slice(0, n);

  app.post('/api/import/cases', auth('admin', 'officer', 'head'), (req, res) => {
    const rows = req.body.rows;
    if (!Array.isArray(rows) || !rows.length || rows.length > 500) return bad(res, 'ส่งได้ครั้งละไม่เกิน 500 แถว');
    const find = db.prepare('SELECT 1 FROM cases WHERE ext_ref=?');
    const ins = db.prepare(`INSERT INTO cases(source,problem,area,urgent,lat,lng,detail,needs,at,district,ext_ref,client_name,client_phone,address,ctype)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    let added = 0, dup = 0, rejected = 0;
    db.transaction(() => rows.forEach(r => {
      const ref = s(r.ext_ref, 60), hasXY = r.lat != null || r.lng != null;
      if (!ref || (hasXY && !coord(r.lat, r.lng))) return rejected++;
      if (find.get(ref)) return dup++;
      const id = ins.run(s(r.source, 40), s(r.problem, 200) || 'ไม่ระบุ', s(r.area, 100), r.urgent ? 1 : 0, hasXY ? r.lat : null, hasXY ? r.lng : null,
        s(r.detail, 3000), s(r.needs, 500), Number.isFinite(r.at) ? r.at : Date.now(), s(r.district, 40), ref,
        s(r.name, 150), s(r.phone, 30), s(r.address, 400), s(r.ctype, 40)).lastInsertRowid;
      db.prepare('UPDATE cases SET code=? WHERE id=?').run(`CASE-${fy()}-${pad(id)}`, id);
      added++;
    }))();
    log(req.user, `นำเข้าเคสจาก พม.สมาร์ท เพิ่ม ${added} ซ้ำ ${dup} ไม่ผ่าน ${rejected}`);
    res.json({ added, dup, rejected });
  });

  app.post('/api/cases/:id/coords', auth('admin', 'officer', 'head'), (req, res) => {
    const { lat, lng } = req.body;
    if (!coord(lat, lng)) return bad(res, 'พิกัดไม่ถูกต้อง');
    db.prepare('UPDATE cases SET lat=?, lng=? WHERE id=?').run(lat, lng, req.params.id);
    log(req.user, 'ตั้งพิกัดเคส ' + req.params.id);
    res.json({ ok: true });
  });
};
