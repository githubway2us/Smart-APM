// จัดการเคส (หัวหน้า/แอดมิน) และลบบัญชีผู้ใช้ (แอดมิน)
const fs = require('fs');
module.exports = ({ app, db, auth, bad, log, sessions, coord, setCase }) => {
  try { db.exec('ALTER TABLE cases ADD COLUMN closed_at INTEGER'); } catch {}
  db.exec('CREATE TABLE IF NOT EXISTS case_events(id INTEGER PRIMARY KEY, case_id INTEGER, at INTEGER, user_id INTEGER, kind TEXT, text TEXT); CREATE INDEX IF NOT EXISTS i_ce ON case_events(case_id)');
  const MG = ['head', 'admin'], STAFF = ['admin', 'officer', 'head'];
  const ev = (cid, u, kind, text) => db.prepare('INSERT INTO case_events(case_id,at,user_id,kind,text) VALUES(?,?,?,?,?)').run(cid, Date.now(), u.id, kind, String(text).slice(0, 500));
  const FIELDS = { source: 'แหล่งข้อมูล', ctype: 'ประเภทเคส', problem: 'ปัญหา', district: 'อำเภอ', area: 'ตำบล', detail: 'รายละเอียด', needs: 'ข้อมูลที่ต้องการ', client_name: 'ชื่อผู้ยื่น', client_phone: 'โทร', address: 'ที่อยู่' };

  app.get('/api/cases/:id/timeline', auth(...STAFF), (req, res) => {
    const c = db.prepare('SELECT * FROM cases WHERE id=?').get(req.params.id); if (!c) return bad(res, 'ไม่พบเคส');
    const out = [{ at: c.at, who: '', text: `รับเรื่อง (${c.source || '-'})` }];
    db.prepare('SELECT p.*, 0 x FROM plans p WHERE case_id=? ORDER BY id').all(c.id).forEach(p => p.at && out.push({ at: p.at, who: '', text: `สร้างแผน ${p.code} → ${p.status}` }));
    db.prepare('SELECT v.at, u.name, u.code, v.edited_at FROM visits v JOIN users u ON u.id=v.user_id WHERE v.case_id=?').all(c.id).forEach(v => out.push({ at: v.at, who: `${v.code} ${v.name}`, text: 'บันทึกการเยี่ยม' + (v.edited_at ? ' (มีการแก้ไข)' : '') }));
    db.prepare('SELECT e.*, u.name, u.code FROM case_events e LEFT JOIN users u ON u.id=e.user_id WHERE case_id=?').all(c.id).forEach(e => out.push({ at: e.at, who: `${e.code || ''} ${e.name || ''}`.trim(), text: `${e.kind}: ${e.text}` }));
    if (c.closed_at) out.push({ at: c.closed_at, who: '', text: 'ปิดเคส' });
    res.json(out.filter(x => x.at).sort((a, b) => b.at - a.at));
  });

  app.post('/api/cases/:id/update', auth(...MG), (req, res) => {
    const c = db.prepare('SELECT * FROM cases WHERE id=?').get(req.params.id); if (!c) return bad(res, 'ไม่พบเคส');
    const b = req.body, next = {}, changes = [];
    for (const k of Object.keys(FIELDS)) if (k in b) next[k] = String(b[k] ?? '').trim().slice(0, k === 'detail' ? 3000 : 400);
    if ('urgent' in b) next.urgent = b.urgent ? 1 : 0;
    if ('lat' in b || 'lng' in b) {
      const empty = b.lat === '' || b.lat == null;
      if (!empty && !coord(Number(b.lat), Number(b.lng))) return bad(res, 'พิกัดไม่ถูกต้อง');
      next.lat = empty ? null : Number(b.lat); next.lng = empty ? null : Number(b.lng);
    }
    if (next.problem === '') return bad(res, 'ต้องมีประเภทปัญหา');
    for (const [k, v] of Object.entries(next)) if ((c[k] ?? '') !== (v ?? '')) changes.push(k);
    if (!changes.length) return res.json({ changed: 0 });
    db.prepare(`UPDATE cases SET ${changes.map(k => `${k}=?`).join(',')} WHERE id=?`).run(...changes.map(k => next[k]), c.id);
    ev(c.id, req.user, 'แก้ไขข้อมูล', changes.map(k => `${FIELDS[k] || (k === 'urgent' ? 'เร่งด่วน' : 'พิกัด')}: "${String(c[k] ?? '').slice(0, 60)}" → "${String(next[k] ?? '').slice(0, 60)}"`).join(' | '));
    log(req.user, `แก้ไขเคส ${c.code}`); res.json({ changed: changes.length });
  });

  app.post('/api/cases/:id/status', auth(...MG), (req, res) => {
    const c = db.prepare('SELECT * FROM cases WHERE id=?').get(req.params.id), { status, reason } = req.body;
    if (!c) return bad(res, 'ไม่พบเคส');
    if (!['ปิดเคส', 'รอมอบหมาย'].includes(status) || !String(reason || '').trim()) return bad(res, 'ระบุสถานะ (ปิดเคส/รอมอบหมาย) และเหตุผล');
    db.transaction(() => {
      if (status === 'ปิดเคส') db.prepare("UPDATE plans SET status='ปิดเคส' WHERE case_id=? AND status IN ('รออนุมัติ','มอบหมายแล้ว','นัดหมายแล้ว','รอตรวจผล','ส่งกลับแก้ไข')").run(c.id);
      else db.prepare("UPDATE plans SET status='แทนที่แล้ว' WHERE case_id=? AND status IN ('รออนุมัติ','มอบหมายแล้ว','นัดหมายแล้ว','รอตรวจผล','ส่งกลับแก้ไข')").run(c.id);
      setCase(c.id, status); ev(c.id, req.user, 'เปลี่ยนสถานะ', `${c.status} → ${status} เหตุผล: ${String(reason).trim()}`);
    })();
    log(req.user, `เปลี่ยนสถานะเคส ${c.code} เป็น ${status}`); res.json({ ok: true });
  });

  app.post('/api/cases/:id/delete', auth(...MG), (req, res) => {
    const c = db.prepare('SELECT * FROM cases WHERE id=?').get(req.params.id); if (!c) return bad(res, 'ไม่พบเคส');
    if (req.body.confirm !== 'ลบเคส') return bad(res, 'ต้องพิมพ์ยืนยัน');
    const vs = db.prepare('SELECT * FROM visits WHERE case_id=?').all(c.id);
    if (vs.length && req.user.role !== 'admin') return bad(res, 'เคสนี้มีประวัติการเยี่ยมแล้ว เฉพาะแอดมินที่ลบได้');
    vs.forEach(v => JSON.parse(v.photos).forEach(n => { try { fs.unlinkSync('uploads/' + n); } catch {} }));
    db.transaction(() => ['visits', 'plans', 'case_events'].forEach(t => db.prepare(`DELETE FROM ${t} WHERE case_id=?`).run(c.id)) || db.prepare('DELETE FROM cases WHERE id=?').run(c.id))();
    log(req.user, `ลบเคส ${c.code} (มีประวัติเยี่ยม ${vs.length})`); res.json({ ok: true });
  });

  // ลบบัญชี: ลบข้อมูลส่วนบุคคลและห้ามเข้าสู่ระบบ คงรหัสไว้ให้ประวัติงานอ้างอิง
  app.post('/api/accounts/delete', auth('admin'), (req, res) => {
    const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).slice(0, 200).map(Number), force = !!req.body.force;
    const OPEN = ['รออนุมัติ', 'มอบหมายแล้ว', 'นัดหมายแล้ว', 'รอตรวจผล'];
    let deleted = 0; const blocked = [];
    db.transaction(() => ids.forEach(id => {
      const u = db.prepare("SELECT * FROM users WHERE id=? AND role!='admin' AND id!=?").get(id, req.user.id);
      if (!u || u.status === 'deleted') return;
      const plans = db.prepare("SELECT * FROM plans WHERE instr(',' || replace(replace(replace(team,'[',''),']',''),' ','') || ',', ',' || CAST(? AS INTEGER) || ',') > 0").all(id);
      const open = plans.filter(p => OPEN.includes(p.status));
      if (open.length && !force) return blocked.push({ id, name: u.name, open: open.length });
      open.forEach(p => {
        const team = JSON.parse(p.team).filter(i => i !== id);
        if (team.length) db.prepare('UPDATE plans SET team=? WHERE id=?').run(JSON.stringify(team), p.id);
        else { db.prepare("UPDATE plans SET status='ส่งกลับแก้ไข', note='ผู้ปฏิบัติงานถูกลบบัญชี ต้องมอบหมายใหม่' WHERE id=?").run(p.id); setCase(p.case_id, 'ส่งกลับแก้ไข'); }
      });
      db.prepare('DELETE FROM chats WHERE thread=? OR user_id=?').run(id, id); db.prepare('DELETE FROM duty WHERE user_id=?').run(id);
      db.prepare('DELETE FROM reads WHERE user_id=? OR thread=?').run(id, id); db.prepare('DELETE FROM reports WHERE user_id=? AND ack_at IS NULL').run(id);
      // ลบข้อมูลส่วนบุคคลทั้งหมด แต่คงแถวและรหัสไว้ เพื่อไม่ให้รหัสผู้ใช้ถูกนำไปใช้ซ้ำและประวัติงานยังอ้างอิงได้
      db.prepare("UPDATE users SET status='deleted', username='deleted-'||id, pass='!', name='(ลบแล้ว)', phone=NULL, area=NULL, position=NULL, address=NULL, skills=NULL, photo=NULL, ready=0, lat=NULL, lng=NULL, must_change=NULL, consent_at=NULL WHERE id=?").run(id); deleted++;
      sessions.forEach((s, t) => s.id === id && sessions.delete(t));
    }))();
    log(req.user, `ลบบัญชี ${deleted} ค้าง ${blocked.length}`);
    res.json({ deleted, blocked });
  });
};
