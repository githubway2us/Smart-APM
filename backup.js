// สำรอง/กู้คืนข้อมูลทั้งชุด (ฐานข้อมูล + รูปและเอกสารใน uploads) เป็นไฟล์ .tar.gz เฉพาะแอดมิน
// เขียน/อ่าน tar เองด้วย Node ล้วน ไม่ต้องติดตั้งแพ็กเกจเพิ่ม และสตรีมข้อมูล จึงรองรับไฟล์ขนาดใหญ่
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto'), { once } = require('events');
module.exports = ({ app, db, auth, bad, log, sessions }) => {
  const DIR = path.resolve(process.env.BACKUP_DIR || 'backups'), UP = path.resolve('uploads'), KEEP = Number(process.env.BACKUP_KEEP) || 14;
  fs.mkdirSync(DIR, { recursive: true }); fs.mkdirSync(UP, { recursive: true });
  const pad = n => String(n).padStart(2, '0');
  const stamp = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`; };
  const okName = n => /^[\w.-]+\.tar\.gz$/.test(n) && fs.existsSync(path.join(DIR, n));
  function* walk(dir, rel = '') { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) yield* walk(path.join(dir, e.name), r); else if (e.isFile()) yield r; } }

  function tarHeader(name, size, mtime) {
    const b = Buffer.alloc(512);
    b.write(name, 0, 100, 'utf8'); b.write('0000644\0', 100); b.write('0000000\0', 108); b.write('0000000\0', 116);
    b.write(size.toString(8).padStart(11, '0') + '\0', 124); b.write(Math.floor(mtime / 1000).toString(8).padStart(11, '0') + '\0', 136);
    b.write('        ', 148); b[156] = 48; b.write('ustar\0', 257); b.write('00', 263);
    let sum = 0; for (const x of b) sum += x; b.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
    return b;
  }
  async function makeBackup(label) {
    const s = stamp(), file = path.join(DIR, `${label}-${s}.tar.gz`), tmp = file + '.part', dbCopy = path.join(DIR, `.db-${s}.tmp`);
    await db.backup(dbCopy); // สำเนาฐานข้อมูลที่สอดคล้องกัน แม้มีคนใช้งานอยู่
    const out = zlib.createGzip({ level: 6 }), ws = fs.createWriteStream(tmp); out.pipe(ws);
    const w = async buf => { if (!out.write(buf)) await once(out, 'drain'); }, fill = n => Buffer.alloc((512 - n % 512) % 512);
    const addBuf = async (name, buf) => { await w(tarHeader(name, buf.length, Date.now())); await w(buf); await w(fill(buf.length)); };
    try {
      const files = [...walk(UP)];
      await addBuf('manifest.json', Buffer.from(JSON.stringify({ app: 'smart-apm', format: 1, created: Date.now(), uploads: files.length, cases: db.prepare('SELECT COUNT(*) n FROM cases').get().n, users: db.prepare('SELECT COUNT(*) n FROM users').get().n })));
      const st = fs.statSync(dbCopy); await w(tarHeader('apm.db', st.size, Date.now()));
      for await (const c of fs.createReadStream(dbCopy)) await w(c);
      await w(fill(st.size));
      for (const f of files) { let buf; try { buf = fs.readFileSync(path.join(UP, f)); } catch { continue; } await addBuf('uploads/' + f, buf); }
      await w(Buffer.alloc(1024)); out.end(); await once(ws, 'finish');
      fs.renameSync(tmp, file);
    } catch (e) { try { fs.unlinkSync(tmp); } catch {} throw e; } finally { try { fs.unlinkSync(dbCopy); } catch {} }
    return path.basename(file);
  }

  // อ่าน tar แบบสตรีม handle(name,size) คืน {write,end} หรือ null (ข้ามไฟล์)
  async function untar(stream, handle) {
    let buf = Buffer.alloc(0), cur = null;
    for await (const chunk of stream) {
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      for (;;) {
        if (cur) {
          if (cur.left > 0) { const n = Math.min(cur.left, buf.length); if (!n) break; await cur.sink.write(buf.subarray(0, n)); cur.left -= n; buf = buf.subarray(n); if (cur.left > 0) break; }
          if (cur.pad > 0) { const n = Math.min(cur.pad, buf.length); buf = buf.subarray(n); cur.pad -= n; if (cur.pad > 0) break; }
          await cur.sink.end(); cur = null; continue;
        }
        if (buf.length < 512) break;
        const h = buf.subarray(0, 512); buf = buf.subarray(512);
        if (h.every(x => x === 0)) continue;
        const name = h.toString('utf8', 0, 100).replace(/\0.*$/, ''), size = parseInt(h.toString('ascii', 124, 136).replace(/\0.*$/, '').trim() || '0', 8);
        let sum = 0; for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
        if (sum !== parseInt(h.toString('ascii', 148, 154), 8)) throw new Error('ไฟล์สำรองเสียหาย (checksum ไม่ตรง)');
        const type = h[156];
        const sink = type === 48 || type === 0 ? (handle(name, size) || { write: async () => {}, end: async () => {} }) : { write: async () => {}, end: async () => {} };
        cur = { sink, left: size, pad: (512 - size % 512) % 512 };
      }
    }
    if (cur) throw new Error('ไฟล์สำรองไม่สมบูรณ์ (ถูกตัดกลางคัน)');
  }
  const fileSink = p => { const ws = fs.createWriteStream(p); return { write: async b => { if (!ws.write(b)) await once(ws, 'drain'); }, end: () => new Promise(r => ws.end(r)) }; };

  async function restoreFrom(stream) {
    const tmp = path.join(DIR, '.restore-' + Date.now()), staged = path.join(tmp, 'apm.db');
    fs.mkdirSync(path.join(tmp, 'uploads', 'lib'), { recursive: true });
    const safety = await makeBackup('before-restore'); // ย้อนกลับได้ ถ้ากู้คืนผิดชุด
    try {
      let manifest = null, hasDb = false; const mchunks = [], gun = zlib.createGunzip();
      stream.on('error', e => gun.destroy(e)); stream.pipe(gun);
      await untar(gun, name => {
        if (name === 'manifest.json') return { write: async b => mchunks.push(Buffer.from(b)), end: async () => { try { manifest = JSON.parse(Buffer.concat(mchunks).toString()); } catch {} } };
        if (name === 'apm.db') { hasDb = true; return fileSink(staged); }
        if (/^uploads\/(lib\/)?[\w.-]+$/.test(name)) return fileSink(path.join(tmp, name));
        return null;
      });
      if (manifest?.app !== 'smart-apm' || !hasDb) throw new Error('ไม่ใช่ไฟล์สำรองของระบบนี้');
      const src = new db.constructor(staged, { readonly: true, fileMustExist: true });
      try {
        if (src.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('ฐานข้อมูลในไฟล์สำรองเสียหาย');
        const have = new Set(src.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name));
        if (!['users', 'cases', 'plans'].every(t => have.has(t))) throw new Error('ไฟล์สำรองไม่ครบตาราง');
      } finally { src.close(); }
      db.prepare('ATTACH DATABASE ? AS restore_src').run(staged);
      try {
        db.transaction(() => { // แทนที่ข้อมูลทุกตารางเฉพาะคอลัมน์ที่ตรงกัน รองรับไฟล์สำรองจากเวอร์ชันเก่า
          const mine = db.prepare("SELECT name FROM main.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name);
          const theirs = new Set(db.prepare("SELECT name FROM restore_src.sqlite_master WHERE type='table'").all().map(r => r.name));
          for (const t of mine) {
            db.exec(`DELETE FROM main."${t}"`);
            if (!theirs.has(t)) continue;
            const sc = new Set(db.pragma(`restore_src.table_info("${t}")`).map(c => c.name));
            const cols = db.pragma(`main.table_info("${t}")`).map(c => c.name).filter(c => sc.has(c)).map(c => `"${c}"`).join(',');
            if (cols) db.exec(`INSERT INTO main."${t}"(${cols}) SELECT ${cols} FROM restore_src."${t}"`);
          }
        })();
      } finally { db.exec('DETACH DATABASE restore_src'); }
      let files = 0;
      for (const rel of walk(path.join(tmp, 'uploads'))) {
        const to = path.join(UP, rel); fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(path.join(tmp, 'uploads', rel), to); files++;
      }
      sessions.clear();
      return { cases: manifest.cases, users: manifest.users, files, safety };
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }

  let busy = false;
  const locked = async fn => { if (busy) throw new Error('กำลังสำรองหรือกู้คืนอยู่ กรุณารอสักครู่'); busy = true; try { return await fn(); } finally { busy = false; } };
  const fail = (res, e) => res.status(400).json({ error: e.message || 'ดำเนินการไม่สำเร็จ' });
  const list = () => fs.readdirSync(DIR).filter(n => /\.tar\.gz$/.test(n)).map(n => { const s = fs.statSync(path.join(DIR, n)); return { name: n, size: s.size, at: s.mtimeMs }; }).sort((a, b) => b.at - a.at);

  app.get('/api/admin/backups', auth('admin'), (req, res) => res.json({ dir: DIR, keep: KEEP, auto: process.env.BACKUP_AUTO !== 'off', busy, files: list() }));
  app.post('/api/admin/backups', auth('admin'), async (req, res) => {
    try { const name = await locked(() => makeBackup('manual')); log(req.user, 'สำรองข้อมูล ' + name); res.json({ name }); } catch (e) { fail(res, e); }
  });
  app.post('/api/admin/backups/:name/delete', auth('admin'), (req, res) => {
    if (!okName(req.params.name)) return bad(res, 'ไม่พบไฟล์');
    fs.unlinkSync(path.join(DIR, req.params.name)); log(req.user, 'ลบไฟล์สำรอง ' + req.params.name); res.json({ ok: true });
  });
  const links = new Map(); // ลิงก์ดาวน์โหลดใช้ครั้งเดียว อายุ 60 วินาที (ไฟล์ใหญ่ไม่ผ่านหน่วยความจำของเบราว์เซอร์)
  app.post('/api/admin/backups/:name/link', auth('admin'), (req, res) => {
    if (!okName(req.params.name)) return bad(res, 'ไม่พบไฟล์');
    const t = crypto.randomBytes(24).toString('hex'); links.set(t, { name: req.params.name, exp: Date.now() + 60000 });
    log(req.user, 'ดาวน์โหลดไฟล์สำรอง ' + req.params.name); res.json({ url: '/dl/' + t });
  });
  app.get('/dl/:t', (req, res) => {
    const l = links.get(req.params.t); links.delete(req.params.t);
    if (!l || l.exp < Date.now() || !okName(l.name)) return res.status(404).send('ลิงก์หมดอายุ');
    res.download(path.join(DIR, l.name));
  });
  const confirmed = req => req.headers['x-confirm'] === 'RESTORE';
  app.post('/api/admin/restore', auth('admin'), async (req, res) => {
    if (!confirmed(req)) return bad(res, 'ต้องยืนยันการกู้คืน');
    try { const r = await locked(() => restoreFrom(req)); log(req.user, 'กู้คืนข้อมูลจากไฟล์ที่อัปโหลด'); res.json(r); } catch (e) { fail(res, e); }
  });
  app.post('/api/admin/restore-local', auth('admin'), async (req, res) => {
    if (!confirmed(req) || !okName(String(req.body.name))) return bad(res, 'ต้องยืนยันและเลือกไฟล์ที่มีอยู่');
    try { const r = await locked(() => restoreFrom(fs.createReadStream(path.join(DIR, req.body.name)))); log(req.user, 'กู้คืนข้อมูลจาก ' + req.body.name); res.json(r); } catch (e) { fail(res, e); }
  });

  if (process.env.BACKUP_AUTO !== 'off') setInterval(async () => { // สำรองอัตโนมัติวันละครั้งช่วงตี 2
    try {
      const d = new Date(); if (d.getHours() !== 2) return;
      const today = stamp().slice(0, 10);
      if (list().some(f => f.name.startsWith('auto-' + today))) return;
      await locked(() => makeBackup('auto'));
      list().filter(f => f.name.startsWith('auto-')).slice(KEEP).forEach(f => fs.unlinkSync(path.join(DIR, f.name)));
    } catch (e) { console.error('auto backup:', e.message); }
  }, 10 * 60 * 1000).unref();
};
