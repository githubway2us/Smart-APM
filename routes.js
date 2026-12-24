// พร็อกซีเส้นทางถนนจริง (OSRM) ตั้งค่า ROUTER_URL เป็นเซิร์ฟเวอร์ของหน่วยงานเอง หรือ off เพื่อปิด
module.exports = ({ app, auth, bad }) => {
  const base = (process.env.ROUTER_URL || 'https://router.project-osrm.org').replace(/\/$/, '');
  const cache = new Map();
  let last = 0;
  const pts = (req, max) => {
    const p = req.body.points;
    return Array.isArray(p) && p.length >= 2 && p.length <= max && p.every(x => Math.abs(x.lat) <= 90 && Math.abs(x.lng) <= 180)
      ? p.map(x => `${(+x.lng).toFixed(6)},${(+x.lat).toFixed(6)}`).join(';') : null;
  };
  async function call(path) {
    if (cache.has(path)) return cache.get(path);
    const wait = Math.max(0, last + 400 - Date.now()); last = Date.now() + wait; // ไม่ยิงถี่เกินไป
    await new Promise(r => setTimeout(r, wait));
    const r = await fetch(base + path, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('router ' + r.status);
    const j = await r.json();
    if (cache.size > 300) cache.delete(cache.keys().next().value);
    cache.set(path, j); return j;
  }
  const guard = (max, fn) => async (req, res) => {
    if (base === 'off') return res.json({ enabled: false });
    const c = pts(req, max);
    if (!c) return bad(res, 'จุดไม่ถูกต้อง');
    try { res.json({ enabled: true, ...(await fn(c)) }); } catch { res.json({ enabled: true, error: true }); }
  };
  app.post('/api/route/table', auth(), guard(100, async c => {
    const j = await call(`/table/v1/driving/${c}?annotations=distance,duration`);
    return { dist: j.distances, dur: j.durations };
  }));
  app.post('/api/route/line', auth(), guard(25, async c => {
    const j = await call(`/route/v1/driving/${c}?overview=full&geometries=geojson&steps=false`), r = j.routes[0];
    return { km: r.distance / 1000, min: r.duration / 60, legs: r.legs.map(l => ({ km: l.distance / 1000, min: l.duration / 60 })),
      line: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]) };
  }));
};
