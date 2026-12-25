const express = require('express');
const Database = require('better-sqlite3');
const crypto = require('crypto');

const app = express();
const db = new Database('apm.db');
app.use('/api/plans/:id/visit', express.json({ limit: '8mb' }));
app.use('/api/import', express.json({ limit: '10mb' }));
app.use('/api/visits', express.json({ limit: '8mb' }));
app.use(express.json({ limit: '100kb' }));
const fs = require('fs');
fs.mkdirSync('uploads', { recursive: true });
app.use(express.static('public'));

db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, code TEXT, username TEXT UNIQUE, pass TEXT,
  name TEXT, phone TEXT, area TEXT, role TEXT, status TEXT DEFAULT 'pending', ready INTEGER DEFAULT 0, lat REAL, lng REAL);
CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY, code TEXT, source TEXT, problem TEXT, area TEXT,
  urgent INTEGER, lat REAL, lng REAL, status TEXT DEFAULT 'รอมอบหมาย');
CREATE TABLE IF NOT EXISTS plans(id INTEGER PRIMARY KEY, code TEXT, case_id INTEGER, team TEXT, detail TEXT,
  status TEXT, note TEXT, appoint TEXT, result TEXT, next_date TEXT);
CREATE TABLE IF NOT EXISTS logs(id INTEGER PRIMARY KEY, at TEXT DEFAULT CURRENT_TIMESTAMP, user_id INTEGER, action TEXT);
CREATE TABLE IF NOT EXISTS duty(id INTEGER PRIMARY KEY, user_id INTEGER, start INTEGER, end INTEGER);
CREATE TABLE IF NOT EXISTS visits(id INTEGER PRIMARY KEY, case_id INTEGER, user_id INTEGER, at INTEGER, detail TEXT, photos TEXT);
CREATE TABLE IF NOT EXISTS chats(id INTEGER PRIMARY KEY, thread INTEGER, user_id INTEGER, at INTEGER, text TEXT);
`);
for (const col of ['detail', 'needs']) try { db.exec(`ALTER TABLE cases ADD COLUMN ${col} TEXT`); } catch {}
for (const col of ['at', 'assigned_at']) try { db.exec(`ALTER TABLE cases ADD COLUMN ${col} INTEGER`); } catch {}

const hash = (p, salt = crypto.randomBytes(16).toString('hex')) =>
  salt + ':' + crypto.scryptSync(p, salt, 32).toString('hex');
const verify = (p, h) => crypto.timingSafeEqual(Buffer.from(hash(p, h.split(':')[0])), Buffer.from(h));
// ปีงบประมาณไทย (เริ่ม 1 ต.ค.)
const fy = () => { const d = new Date(); return d.getFullYear() + 543 + (d.getMonth() >= 9 ? 1 : 0); };
const pad = n => String(n).padStart(5, '0');
const log = (u, a) => db.prepare('INSERT INTO logs(user_id,action) VALUES(?,?)').run(u.id, a);

if (!db.prepare("SELECT 1 FROM users WHERE role='admin'").get()) {
  const pw = process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('hex');
  db.prepare("INSERT INTO users(code,username,pass,name,role,status) VALUES('ADM-00001','admin',?,'ผู้ดูแลระบบ','admin','active')").run(hash(pw));
  console.log('สร้างบัญชี admin รหัสผ่าน:', pw);
}

const sessions = new Map(); // token -> {id, exp}
const auth = (...roles) => (req, res, next) => {
  const s = sessions.get(req.headers.authorization);
  const u = s && s.exp > Date.now() && db.prepare("SELECT * FROM users WHERE id=? AND status='active'").get(s.id);
  if (!u) return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบ' });
  if (roles.length && !roles.includes(u.role)) return res.status(403).json({ error: 'ไม่มีสิทธิ์' });
  req.user = u; next();
};
const bad = (res, error) => res.status(400).json({ error });
const coord = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180;
const STAFF = ['admin', 'officer', 'head'];
const pub = u => ({ id: u.id, consent_at: u.consent_at, username: u.username, code: u.code, name: u.name, phone: u.phone, area: u.area, role: u.role, status: u.status, ready: u.ready, lat: u.lat, lng: u.lng });

app.post('/api/register', (req, res) => {
  const { username, password, name, phone, area, role } = req.body;
  if (!req.body.consent) return bad(res, 'ต้องยอมรับการคุ้มครองข้อมูลส่วนบุคคลก่อนลงทะเบียน');
  if (!username || !name || String(password || '').length < 8) return bad(res, 'กรอกข้อมูลให้ครบ รหัสผ่านอย่างน้อย 8 ตัว');
  if (!['apm', 'mun'].includes(role)) return bad(res, 'ประเภทผู้ใช้ไม่ถูกต้อง');
  try {
    db.prepare('INSERT INTO users(username,pass,name,phone,area,role) VALUES(?,?,?,?,?,?)')
      .run(username, hash(String(password)), name, phone, area, role);
    db.prepare('UPDATE users SET district=?, consent_at=?, consent_ver=1 WHERE username=?').run(req.body.district, Date.now(), username);
    res.json({ ok: true });
  } catch { bad(res, 'ชื่อผู้ใช้นี้มีแล้ว'); }
});

app.post('/api/login', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE username=?').get(String(req.body.username || ''));
  if (!u || !verify(String(req.body.password || ''), u.pass)) return bad(res, 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  if (u.status !== 'active') return bad(res, 'บัญชียังไม่ได้รับอนุมัติหรือถูกระงับ');
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, { id: u.id, exp: Date.now() + 8 * 3600e3 });
  res.json({ token, user: pub(u) });
});

app.post('/api/me', auth(), (req, res) => {
  const { ready, lat, lng } = req.body;
  if (lat != null && !coord(lat, lng)) return bad(res, 'พิกัดไม่ถูกต้อง');
  db.prepare('UPDATE users SET ready=?, lat=COALESCE(?,lat), lng=COALESCE(?,lng) WHERE id=?')
    .run(ready ? 1 : 0, lat ?? null, lng ?? null, req.user.id);
  const open = db.prepare('SELECT 1 FROM duty WHERE user_id=? AND end IS NULL').get(req.user.id);
  if (ready && !open) db.prepare('INSERT INTO duty(user_id,start) VALUES(?,?)').run(req.user.id, Date.now());
  if (!ready) db.prepare('UPDATE duty SET end=? WHERE user_id=? AND end IS NULL').run(Date.now(), req.user.id);
  res.json({ ok: true });
});
function duty(id) {
  const day = new Date().setHours(0, 0, 0, 0), now = Date.now();
  const rows = db.prepare('SELECT * FROM duty WHERE user_id=? AND COALESCE(end,?)>?').all(id, now, day);
  return { since: rows.find(x => !x.end)?.start || null,
    today: Math.floor(rows.reduce((t, x) => t + (x.end || now) - Math.max(x.start, day), 0) / 60000) };
}
app.get('/api/duty', auth(), (req, res) => res.json({ ...duty(req.user.id), ready: req.user.ready }));

app.get('/api/users', auth(...STAFF), (req, res) => res.json(db.prepare('SELECT * FROM users').all().map(u => ({ ...pub(u), ...duty(u.id) }))));

app.post('/api/users/:id', auth('admin'), (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
  const { status, role } = req.body;
  if (!u || u.status === 'deleted' || u.id === req.user.id || !['active', 'suspended'].includes(status) || !['apm', 'mun', 'officer', 'head'].includes(role)) return bad(res, 'ข้อมูลไม่ถูกต้อง');
  const prefix = { apm: 'APM', mun: 'MUN', officer: 'OFF', head: 'HEAD' }[role];
  const code = u.code && u.code.startsWith(prefix) ? u.code : `${prefix}-${pad(u.id)}`;
  db.prepare('UPDATE users SET status=?, role=?, code=? WHERE id=?').run(status, role, code, u.id);
  log(req.user, `บัญชี ${code} → ${status}`);
  res.json({ ok: true });
});

app.post('/api/cases', auth(...STAFF), (req, res) => {
  const { detail, needs, source, problem, area, urgent, lat, lng } = req.body;
  if (!problem || !coord(lat, lng)) return bad(res, 'ระบุปัญหาและคลิกตำแหน่งบนแผนที่');
  const id = db.prepare('INSERT INTO cases(source,problem,area,urgent,lat,lng) VALUES(?,?,?,?,?,?)')
    .run(source, problem, area, urgent ? 1 : 0, lat, lng).lastInsertRowid;
  db.prepare('UPDATE cases SET code=? WHERE id=?').run(`CASE-${fy()}-${pad(id)}`, id);
  db.prepare('UPDATE cases SET detail=?, needs=?, at=?, district=? WHERE id=?').run(detail, needs, Date.now(), req.body.district, id);
  log(req.user, 'เพิ่มเคส ' + id);
  res.json({ id });
});
app.get('/api/cases', auth(...STAFF), (req, res) => res.json(db.prepare('SELECT * FROM cases ORDER BY urgent DESC, id DESC').all()));

// ค้นหาผู้ปฏิบัติงานใกล้เคส (Haversine, กม.)
function km(a, b) {
  const r = x => x * Math.PI / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
app.get('/api/cases/:id/nearest', auth(...STAFF), (req, res) => {
  const c = db.prepare('SELECT * FROM cases WHERE id=?').get(req.params.id);
  if (!c) return bad(res, 'ไม่พบเคส');
  const radius = Number(req.query.radius) || 5;
  const open = db.prepare("SELECT team FROM plans WHERE status IN ('รออนุมัติ','มอบหมายแล้ว','นัดหมายแล้ว')").all().map(p => JSON.parse(p.team));
  res.json(db.prepare("SELECT * FROM users WHERE status='active' AND ready=1 AND role IN ('apm','mun') AND lat IS NOT NULL").all()
    .map(u => ({ ...pub(u), km: km(c, u), load: open.filter(t => t.includes(u.id)).length }))
    .filter(u => u.km <= radius).sort((a, b) => a.km - b.km || a.load - b.load));
});

const setCase = (id, s) => db.prepare("UPDATE cases SET status=?, assigned_at=COALESCE(assigned_at,?), closed_at=CASE WHEN ?='ปิดเคส' THEN COALESCE(closed_at,?) ELSE NULL END WHERE id=?")
  .run(s, s === 'มอบหมายแล้ว' ? Date.now() : null, s, Date.now(), id);

app.post('/api/plans', auth(...STAFF), (req, res) => {
  const { case_id, team, detail } = req.body;
  const c = db.prepare('SELECT * FROM cases WHERE id=?').get(case_id);
  const ok = db.prepare("SELECT 1 FROM users WHERE id=? AND status='active' AND role IN ('apm','mun')");
  if (!c || !detail || !Array.isArray(team) || !team.length || !team.every(i => ok.get(i))) return bad(res, 'เลือกทีมและเขียนแผนงาน');
  // เคสเร่งด่วน: สั่งการได้ทันที หัวหน้าตรวจย้อนหลังจาก log
  const status = c.urgent ? 'มอบหมายแล้ว' : 'รออนุมัติ';
  const id = db.prepare('INSERT INTO plans(case_id,team,detail,status,note,at) VALUES(?,?,?,?,?,?)')
    .run(c.id, JSON.stringify(team), detail, status, c.urgent ? 'เร่งด่วน: สั่งการก่อนอนุมัติ' : '', Date.now()).lastInsertRowid;
  db.prepare('UPDATE plans SET code=? WHERE id=?').run(`PLAN-${fy()}-${pad(id)}`, id);
  db.prepare("UPDATE plans SET status='แทนที่แล้ว' WHERE case_id=? AND status='ส่งกลับแก้ไข' AND id!=?").run(c.id, id);
  setCase(c.id, status);
  log(req.user, 'สร้างแผน ' + id);
  res.json({ id });
});

app.get('/api/plans', auth(), (req, res) => {
  const u = req.user, staff = STAFF.includes(u.role);
  const rows = db.prepare(`SELECT p.*, c.code case_code, c.district, c.urgent, c.client_name, c.client_phone, c.address, c.problem, c.detail case_detail, c.needs, c.area, c.lat, c.lng
    FROM plans p JOIN cases c ON c.id=p.case_id ORDER BY p.id DESC`).all()
    .filter(p => staff || (JSON.parse(p.team).includes(u.id) && !['รออนุมัติ', 'ส่งกลับแก้ไข', 'แทนที่แล้ว', 'ปิดเคส'].includes(p.status)));
  const who = db.prepare('SELECT code,name,phone FROM users WHERE id=?');
  res.json(rows.map(p => ({ ...p, team: JSON.parse(p.team).map(i => who.get(i)) })));
});

app.post('/api/plans/:id', auth(), (req, res) => {
  const p = db.prepare('SELECT * FROM plans WHERE id=?').get(req.params.id);
  const u = req.user, b = req.body;
  if (!p) return bad(res, 'ไม่พบแผน');
  const boss = u.role === 'head';
  const mine = JSON.parse(p.team).includes(u.id);
  const rules = {
    approve: [boss && p.status === 'รออนุมัติ', 'มอบหมายแล้ว', {}],
    reject: [boss && p.status === 'รออนุมัติ' && b.note, 'ส่งกลับแก้ไข', { note: b.note }],
    appoint: [mine && ['มอบหมายแล้ว', 'นัดหมายแล้ว'].includes(p.status) && b.appoint, 'นัดหมายแล้ว', { appoint: b.appoint }],
    follow: [boss && p.status === 'รอตรวจผล' && b.next_date, 'นัดหมายแล้ว', { appoint: b.next_date }],
    close: [boss && p.status === 'รอตรวจผล', 'ปิดเคส', {}],
  };
  const rule = Object.hasOwn(rules, b.action) && rules[b.action];
  if (!rule || !rule[0]) return bad(res, 'ทำรายการนี้ไม่ได้ (ตรวจสิทธิ์ สถานะ และข้อมูลที่กรอก)');
  const x = { ...p, ...rule[2], status: rule[1] };
  db.prepare('UPDATE plans SET status=?, note=?, appoint=?, result=?, next_date=? WHERE id=?')
    .run(x.status, x.note, x.appoint, x.result, x.next_date, p.id);
  setCase(p.case_id, x.status);
  log(u, `${b.action} แผน ${p.id}`);
  res.json({ ok: true });
});

// เข้าถึงประวัติ: เจ้าหน้าที่สำนักงาน หรือผู้ได้รับมอบหมายเคสนั้นที่ยังไม่ปิด
const canSee = (u, caseId) => STAFF.includes(u.role) || db.prepare("SELECT team FROM plans WHERE case_id=? AND status IN ('มอบหมายแล้ว','นัดหมายแล้ว','รอตรวจผล')")
  .all(caseId).some(p => JSON.parse(p.team).includes(u.id));

app.post('/api/plans/:id/visit', auth('apm', 'mun'), (req, res) => {
  const p = db.prepare('SELECT * FROM plans WHERE id=?').get(req.params.id);
  const { detail, next_date, photos = [] } = req.body;
  if (!p || !JSON.parse(p.team).includes(req.user.id) || !['มอบหมายแล้ว', 'นัดหมายแล้ว'].includes(p.status)) return bad(res, 'ส่งผลงานนี้ไม่ได้');
  if (!detail || !Array.isArray(photos) || photos.length > 4) return bad(res, 'กรอกรายละเอียด และแนบรูปไม่เกิน 4 รูป');
  const bufs = photos.map(x => Buffer.from(String(x).split(',')[1] || '', 'base64'));
  if (!bufs.every(b => b[0] === 0xff && b[1] === 0xd8)) return bad(res, 'ไฟล์รูปไม่ถูกต้อง');
  const names = bufs.map(b => { const n = crypto.randomUUID() + '.jpg'; fs.writeFileSync('uploads/' + n, b); return n; });
  db.prepare('INSERT INTO visits(case_id,user_id,at,detail,photos) VALUES(?,?,?,?,?)').run(p.case_id, req.user.id, Date.now(), detail, JSON.stringify(names));
  db.prepare("UPDATE plans SET status='รอตรวจผล', result=?, next_date=? WHERE id=?").run(detail, next_date, p.id);
  setCase(p.case_id, 'รอตรวจผล');
  log(req.user, 'บันทึกเยี่ยมเคส ' + p.case_id);
  res.json({ ok: true });
});
app.get('/api/cases/:id/visits', auth(), (req, res) => {
  if (!canSee(req.user, req.params.id)) return res.status(403).json({ error: 'ไม่มีสิทธิ์' });
  log(req.user, 'ดูประวัติเคส ' + req.params.id);
  res.json(db.prepare('SELECT v.*, u.code, u.name FROM visits v JOIN users u ON u.id=v.user_id WHERE case_id=? ORDER BY v.id DESC')
    .all(req.params.id).map(v => ({ ...v, photos: JSON.parse(v.photos) })));
});
app.get('/api/photos/:name', auth(), (req, res) => {
  const v = db.prepare('SELECT case_id FROM visits WHERE instr(photos, ?)').get(`"${req.params.name}"`);
  if (!v || !canSee(req.user, v.case_id)) return res.sendStatus(404);
  res.sendFile(__dirname + '/uploads/' + req.params.name);
});

// แชทกับศูนย์ควบคุม: 1 ห้องต่อผู้ปฏิบัติงาน 1 คน
const thread = req => STAFF.includes(req.user.role) ? Number(req.query.user || req.body?.user) : req.user.id;
app.get('/api/chat', auth(), (req, res) => res.json(db.prepare(
  'SELECT c.*, u.name FROM chats c JOIN users u ON u.id=c.user_id WHERE thread=? ORDER BY c.id DESC LIMIT 100').all(thread(req)).reverse()));
app.post('/api/chat', auth(), (req, res) => {
  const text = String(req.body.text || '').trim().slice(0, 1000), t = thread(req);
  if (!text || !t) return bad(res, 'พิมพ์ข้อความและเลือกห้อง');
  db.prepare('INSERT INTO chats(thread,user_id,at,text) VALUES(?,?,?,?)').run(t, req.user.id, Date.now(), text);
  res.json({ ok: true });
});

app.get('/api/report', auth('admin', 'head'), (req, res) => {
  const type = String(req.query.type || 'sum'), full = type === 'case';
  const from = req.query.from ? Date.parse(req.query.from + 'T00:00:00+07:00') : 0;
  const to = req.query.to ? Date.parse(req.query.to + 'T23:59:59.999+07:00') : Infinity;
  const inRange = t => (!from && to === Infinity) || (t >= from && t <= to);
  const vrows = db.prepare(`SELECT v.id, v.case_id, v.user_id, v.at${full ? ', v.detail, v.photos' : ''}, u.code, u.name FROM visits v JOIN users u ON u.id=v.user_id ORDER BY v.at`).all();
  const byCase = new Map(), byUser = new Map();
  vrows.forEach(v => { if (full) v.photos = JSON.parse(v.photos); (byCase.get(v.case_id) || byCase.set(v.case_id, []).get(v.case_id)).push(v); (byUser.get(v.user_id) || byUser.set(v.user_id, []).get(v.user_id)).push(v); });
  const crow = full ? db.prepare('SELECT * FROM cases WHERE code=? OR CAST(id AS TEXT)=?').all(String(req.query.case), String(req.query.case))
    : db.prepare('SELECT id, code, source, problem, area, district, urgent, status, at, assigned_at FROM cases ORDER BY id').all();
  const cases = crow.filter(c => full || inRange(c.at) || (byCase.get(c.id) || []).some(v => inRange(v.at))).map(c => ({ ...c, visits: byCase.get(c.id) || [] }));
  const ids = new Set(cases.map(c => c.id)), jobs = new Map();
  db.prepare("SELECT case_id, team FROM plans WHERE status NOT IN ('ส่งกลับแก้ไข','แทนที่แล้ว')").all()
    .forEach(p => { if (ids.has(p.case_id)) JSON.parse(p.team).forEach(i => jobs.set(i, (jobs.get(i) || 0) + 1)); });
  const duty = new Map(); db.prepare('SELECT * FROM duty').all().forEach(d => (duty.get(d.user_id) || duty.set(d.user_id, []).get(d.user_id)).push(d));
  const users = db.prepare("SELECT * FROM users WHERE role!='admin'").all().map(u => {
    const mineV = (byUser.get(u.id) || []).filter(v => inRange(v.at));
    const minutes = (duty.get(u.id) || []).reduce((t, d) => t + Math.max(0, Math.min(d.end || Date.now(), to) - Math.max(d.start, from)), 0) / 60000;
    return { ...pub(u), jobs: jobs.get(u.id) || 0, visits: mineV.length, cases: new Set(mineV.map(v => v.case_id)).size, hours: minutes / 60 };
  });
  if (full && req.query.photos === '1') cases.forEach(c => c.visits.forEach(v => {
    v.images = v.photos.filter(n => fs.existsSync('uploads/' + n)).map(n => 'data:image/jpeg;base64,' + fs.readFileSync('uploads/' + n, 'base64'));
  }));
  log(req.user, 'ออกรายงาน ' + type);
  res.json({ cases, users });
});

require('./extra')({ app, db, auth, hash, verify, sessions, bad, coord, log, fy, pad, setCase });

require('./notify')({ app, db, auth });

require('./calendar')({ app, db, auth, bad, log });

require('./accounts')({ app, db, auth, bad, log });

require('./team')({ app, db, auth });

require('./import')({ app, db, auth, bad, coord, log, fy, pad });
require('./routes')({ app, auth, bad });
require('./trips')({ app, db, auth, bad, log });
require('./visits')({ app, db, auth, bad, log });
require('./scale')({ app, db, auth, bad, log });
require('./backup')({ app, db, auth, bad, log, sessions });
require('./manage')({ app, db, auth, bad, log, sessions, coord, setCase });
require('./present')({ app, db, auth, bad });
require('./library')({ app, db, auth, bad, log });

app.listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
