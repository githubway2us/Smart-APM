// แผนเดินทางหลายวัน: จัดเอง/อัตโนมัติ ตัดวันตามจำนวนเคส เส้นทางตามถนนจริง (OSRM ผ่านเซิร์ฟเวอร์) บันทึก/แก้ไขได้จนกว่าหัวหน้ารับทราบ
let tp = {days: [{date: '', stops: []}], cur: 0, stops: [], start: null, startTime: '08:00', speed: 40, factor: 1.3, stay: 45, perDay: 5, startDate: '', skipWE: true, date: '', editId: null};
let tripLayer, tripPool = [], tripPlaces = [], trips = [], poolSel = new Set(), PD = new Map(), lineCache = new Map();
const road = {on: true, note: '', tried: new Set(), token: 0};
const hm = m => `${String(Math.floor(Math.round(m) / 60) % 24).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`;
const toMin = s => { const [h, m] = String(s || '08:00').split(':'); return +h * 60 + +m; };
const hasXY = s => s.lat != null;
const pk = p => `${(+p.lat).toFixed(5)},${(+p.lng).toFixed(5)}`;
const pd = (a, b) => road.on && PD.get(pk(a) + '>' + pk(b));
const D = (a, b) => { const r = pd(a, b); return r ? r.m / 1000 : map.distance(a, b) / 1000 * tp.factor; };
const legMin = (a, b) => { const r = pd(a, b); return r ? r.s / 60 : D(a, b) / tp.speed * 60; };
const apOf = s => s.appoint && s.appoint.slice(0, 10) === tp.date ? toMin(s.appoint.slice(11, 16)) : null;
const mkStop = p => ({key: 'p' + p.id, code: p.case_code, name: `${p.case_code} ${p.problem}`, area: p.area, district: p.district,
  lat: p.lat, lng: p.lng, appoint: p.appoint, urgent: !!p.urgent, stay: tp.stay});
const setStops = a => { tp.days[tp.cur].stops = a; tp.stops = a; };
const allStops = () => tp.days.flatMap(d => d.stops);
const thDate = d => d ? new Date(d + 'T00:00').toLocaleDateString('th-TH', {day: 'numeric', month: 'short'}) : '-';
const rq = (url, body) => fetch('/api/' + url, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: token}, body: JSON.stringify(body)})
  .then(r => r.ok ? r.json() : null).catch(() => null);

function calc(order) {
  let t = toMin(tp.startTime), pos = tp.start, km = 0, trav = 0, stay = 0;
  const rows = order.map(s => {
    let d = 0, m = 0;
    if (hasXY(s)) { if (pos) { d = D(pos, s); m = Math.round(legMin(pos, s)); } pos = {lat: s.lat, lng: s.lng}; }
    const arr = t + m, ap = apOf(s), wait = ap != null && ap > arr ? ap - arr : 0;
    t = arr + wait + s.stay; km += d; trav += m; stay += s.stay;
    return {s, d, m, arr, wait, dep: t, cum: km, late: ap != null && arr > ap + 10};
  });
  return {rows, km, trav, stay, end: t};
}
const plen = (order, from) => order.reduce((sum, s, i) => sum + (i ? D(order[i - 1], s) : from ? D(from, s) : 0), 0);
function nn(list, from) {
  const left = [...list], out = []; let p = from;
  if (!p && left.length) out.push(p = left.shift());
  while (left.length) { left.sort((a, b) => D(p, a) - D(p, b)); out.push(p = left.shift()); }
  return out;
}
function twoOpt(order, from) {
  let best = [...order], improved = best.length > 2 && best.length < 60;
  while (improved) {
    improved = false;
    for (let i = 0; i < best.length - 1; i++) for (let j = i + 1; j < best.length; j++) {
      const c = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
      if (plen(c, from) < plen(best, from) - 1e-9) { best = c; improved = true; }
    }
  }
  return best;
}
function patterns(list) {
  const from = tp.start, pts = list.filter(hasXY), timed = s => s.urgent || apOf(s) != null;
  const first = pts.filter(timed).sort((a, b) => (!!b.urgent - !!a.urgent) || (apOf(a) ?? 1e9) - (apOf(b) ?? 1e9));
  const rest = pts.filter(s => !timed(s)), lastF = first.length ? first[first.length - 1] : from;
  const grp = {}; pts.forEach(s => (grp[`${s.district}|${s.area}`] ||= []).push(s));
  const groups = Object.values(grp); let pos = from; const byArea = [];
  while (groups.length) {
    groups.sort((a, b) => Math.min(...a.map(s => pos ? D(pos, s) : 0)) - Math.min(...b.map(s => pos ? D(pos, s) : 0)));
    const x = nn(groups.shift(), pos); byArea.push(...x); pos = x[x.length - 1];
  }
  const near = nn(pts, from);
  return [
    {name: 'ใกล้สุดก่อน', desc: 'ไปจุดที่ใกล้ที่สุดต่อเนื่อง ทำตามง่าย แต่ช่วงท้ายอาจต้องวิ่งไกล', order: near},
    {name: 'ระยะรวมสั้นที่สุด', desc: 'ปรับลำดับให้ระยะรวมน้อยที่สุด ประหยัดน้ำมันและเวลา', order: twoOpt(near, from)},
    {name: 'เคสด่วนและนัดเวลาก่อน', desc: 'เคสด่วนและเคสที่มีนัดเวลาไว้ก่อน ที่เหลือเรียงให้สั้นที่สุด', order: [...first, ...twoOpt(nn(rest, lastF), lastF)]},
    {name: 'จัดตามอำเภอ/ตำบล', desc: 'เยี่ยมให้จบทีละพื้นที่ ประสานผู้นำชุมชนหรือหน่วยงานในพื้นที่ได้สะดวก', order: byArea},
    {name: 'ไกลสุดก่อน แล้วไล่กลับ', desc: 'ไปจุดไกลสุดก่อน แล้วไล่เข้าหาจุดเริ่มต้น เหมาะกับเดินทางกลับบ้านพัก', order: [...pts].sort((a, b) => from ? D(from, b) - D(from, a) : 0)},
  ];
}
const withFixed = order => { const it = order[Symbol.iterator](); return tp.stops.map(s => hasXY(s) ? it.next().value : s); };
const autoOrder = list => { const p = patterns(list); return list.some(s => s.urgent || apOf(s) != null) ? p[2].order : p[1].order; };

// ---- ถนนจริง: ตารางระยะ/เวลา และเส้นทางบนแผนที่ ----
async function fetchMatrix(points) {
  const u = [...new Map(points.filter(Boolean).map(p => [pk(p), p])).values()];
  if (!road.on || u.length < 2) return false;
  if (u.length > 100) { road.note = 'จุดมากกว่า 100 จุด ใช้ค่าประมาณ'; return false; }
  const r = await rq('route/table', {points: u.map(p => ({lat: p.lat, lng: p.lng}))});
  if (!r?.enabled || r.error || !r.dist) { road.note = r && r.enabled === false ? 'เซิร์ฟเวอร์ปิดบริการเส้นทางถนนจริง ใช้ค่าประมาณ' : 'เชื่อมต่อบริการเส้นทางไม่ได้ ใช้ค่าประมาณแทน'; noteRoad(); return false; }
  u.forEach((a, i) => u.forEach((b, j) => { if (i !== j && r.dist[i][j] != null) PD.set(pk(a) + '>' + pk(b), {m: r.dist[i][j], s: r.dur[i][j]}); }));
  road.note = 'ใช้ระยะและเวลาตามถนนจริง (OSRM ความเร็วรถยนต์)'; noteRoad(); return true;
}
const noteRoad = () => { if ($('#rnote')) $('#rnote').textContent = road.on ? road.note : 'ใช้ค่าประมาณจากเส้นตรง'; };
async function roadLine(seq) {
  const sig = seq.map(pk).join('|');
  if (!lineCache.has(sig)) { const r = await rq('route/line', {points: seq.map(p => ({lat: p.lat, lng: p.lng}))}); if (!r?.line) return null; lineCache.set(sig, r); }
  return lineCache.get(sig);
}
async function roadSync() {
  if (!road.on || !$('#tplan')) return;
  const seq = [...(tp.start ? [tp.start] : []), ...tp.stops.filter(hasXY)];
  if (seq.length < 2) return;
  const sig = seq.map(pk).join('|'), mine = ++road.token;
  if (seq.some((p, i) => i && !PD.has(pk(seq[i - 1]) + '>' + pk(p))) && !road.tried.has(sig)) {
    road.tried.add(sig);
    if (await fetchMatrix(seq) && mine === road.token) return drawPlan();
    if (mine !== road.token) return;
  }
  const r = seq.length <= 25 ? await roadLine(seq) : null;
  if (!r || mine !== road.token) return;
  tripLayer.eachLayer(l => l instanceof L.Polyline && l.remove());
  const l = L.polyline(r.line, {color: '#c2185b', weight: 5}).addTo(tripLayer); map.fitBounds(l.getBounds(), {padding: [30, 30]});
}

// ---- หน้าจอ ----
async function tripView() {
  const [plans, list, u, places] = await Promise.all([api('plans/search?' + qs({status: 'มอบหมายแล้ว,นัดหมายแล้ว', size: 100})).then(r => r.rows), api('trips'), api('profile'), api('places')]);
  trips = list; tripPlaces = places; poolSel.clear();
  tp.start = u.lat != null ? {lat: u.lat, lng: u.lng} : null;
  if (!tp.startDate) tp.startDate = ymd(new Date());
  tp.days = [{date: tp.startDate, stops: []}]; tp.cur = 0; tp.stops = tp.days[0].stops; tp.date = tp.startDate; tp.editId = null;
  tripPool = plans.filter(p => ['มอบหมายแล้ว', 'นัดหมายแล้ว'].includes(p.status)).slice(0, 200).map(mkStop);
  $('#map').hidden = false; map.invalidateSize();
  tripLayer?.remove(); tripLayer = L.layerGroup().addTo(map);
  const opt = (k, l) => `<select onchange="setTp('${k}',this.value)">${l.map(([v, n]) => `<option value="${v}" ${tp[k] == v ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  $('#view').innerHTML = '<div id="tedit"></div>' + card(`<h3>ตั้งค่าการเดินทาง</h3>
    <div class="two"><label>วันที่เริ่ม<input type="date" value="${tp.startDate}" onchange="setTp('startDate',this.value)"></label><label>ออกเดินทาง<input type="time" value="${tp.startTime}" onchange="setTp('startTime',this.value)"></label></div>
    <div class="two"><label>วิ่งวันละ (เคส)<input type="number" min="1" max="30" value="${tp.perDay}" onchange="setTp('perDay',this.value)"></label><label>เวลาสอบเคส (นาที)<input type="number" min="0" step="5" value="${tp.stay}" onchange="setTp('stay',this.value)"></label></div>
    <label><input type="checkbox" ${tp.skipWE ? 'checked' : ''} onchange="tp.skipWE=this.checked">ข้ามเสาร์-อาทิตย์เมื่อตัดวัน</label>
    <label><input type="checkbox" ${road.on ? 'checked' : ''} onchange="road.on=this.checked;drawAll()">ใช้เส้นทางถนนจริง</label>
    <small id="rnote"></small><br><small>เปิดใช้เส้นทางถนนจริง = ส่งพิกัดจุดไปคำนวณที่บริการแผนที่ OSRM (ค่าเริ่มต้นเป็นเซิร์ฟเวอร์สาธารณะ) สำหรับข้อมูลจริงควรตั้งเซิร์ฟเวอร์ของหน่วยงานเอง (ตัวแปร ROUTER_URL)</small>
    <div class="two">${opt('speed', [[30, 'ประมาณการ: 30 กม./ชม.'], [40, 'ประมาณการ: 40 กม./ชม.'], [60, 'ประมาณการ: 60 กม./ชม.']])}${opt('factor', [[1.2, 'ถนนตรง x1.2'], [1.3, 'ปกติ x1.3'], [1.5, 'คดเคี้ยว x1.5']])}</div>
    <div id="tstart"></div>${btn('ใช้จุดที่แตะบนแผนที่เป็นจุดเริ่มต้น', 'setStartTap()', 'alt')}`)
    + '<div id="tpool"></div>'
    + card(`<h3>เพิ่มจุดอื่น</h3><select id="tplace"><option value="">เลือกจากจุดพิกัด (รพ.สต. ฯลฯ)</option>${places.map((p, i) => `<option value="${i}">${esc(p.type)} ${esc(p.name)}</option>`).join('')}</select>
      <div class="two">${btn('เพิ่มจุดนี้', 'addPlaceStop()', 'alt')}${btn('เพิ่มจุดที่แตะแผนที่', 'addTapStop()', 'alt')}${btn('เพิ่มช่วงพัก', 'addBreak()', 'alt')}</div>`)
    + '<div id="tplan"></div><div id="tana"></div><div id="tsave"></div><div id="tlist"></div>';
  drawAll(); drawTrips();
}
const drawAll = () => { drawPool(); drawPlan(); };
function setTp(k, v) {
  tp[k] = ['startDate', 'startTime'].includes(k) ? v : +v;
  if (k === 'startDate') { tp.days[0].date = v; if (tp.cur === 0) tp.date = v; }
  if (k !== 'stay' && k !== 'perDay') drawAll();
}
function setStartTap() { if (!picked) return alert('แตะแผนที่เลือกจุดก่อน'); tp.start = {lat: picked.lat, lng: picked.lng}; drawAll(); }

function drawPool() {
  const planned = new Set([...allStops().map(s => s.key), ...trips.filter(t => t.user_id === me.id && t.id !== tp.editId).flatMap(t => (t.data?.days || []).flatMap(d => d.stops.map(s => s.key)))]);
  const left = tripPool.filter(s => !planned.has(s.key));
  $('#tpool').innerHTML = card(`<h3>เคสที่ยังไม่ได้วางแผน (${left.length})</h3>${left.map(s => `<label style="display:block"><input type="checkbox" ${poolSel.has(s.key) ? 'checked' : ''} ${hasXY(s) ? '' : 'disabled'}
      onchange="this.checked?poolSel.add('${s.key}'):poolSel.delete('${s.key}')">${s.urgent ? '<b>ด่วน</b> ' : ''}${esc(s.name)} <small>อ.${esc(s.district || '-')} ${esc(s.area)}
      ${s.appoint ? 'นัด ' + esc(s.appoint.replace('T', ' ')) : ''}${hasXY(s) ? '' : ' (ยังไม่มีพิกัด)'}</small></label>`).join('') || 'วางแผนครบทุกเคสแล้ว'}
    <div class="two">${btn('จัดอัตโนมัติ (วันนี้)', 'autoPlan()')}${btn('ตัดวันตามจำนวนเคส', 'splitDays()')}${btn('เพิ่มเข้าแผน (จัดเอง)', 'addSel()', 'alt')}</div>
    <small>ไม่ติ๊กเลือก = ใช้เคสที่ยังไม่ได้วางแผนทั้งหมดที่มีพิกัด เคสด่วนและเคสที่มีนัดเวลาจะไว้ก่อน</small>`);
  window._left = left;
}
const chosen = () => { const l = window._left.filter(s => hasXY(s)); const c = l.filter(s => poolSel.has(s.key)); return (c.length ? c : l).map(s => ({...s, stay: tp.stay})); };
function addSel() {
  const c = window._left.filter(s => poolSel.has(s.key) && hasXY(s)).map(s => ({...s, stay: tp.stay}));
  if (!c.length) return alert('ติ๊กเลือกเคสก่อน');
  setStops([...tp.stops, ...c]); poolSel.clear(); drawAll();
}
async function autoPlan() {
  const list = chosen(); if (!list.length) return alert('ไม่มีเคสที่มีพิกัดให้จัด');
  await fetchMatrix([tp.start, ...list]);
  setStops([...tp.stops.filter(s => !hasXY(s)), ...autoOrder(list)]); poolSel.clear(); drawAll();
}
const dayDate = n => { const d = new Date(tp.startDate + 'T00:00'); for (let i = 0; i < n;) { d.setDate(d.getDate() + 1); if (!tp.skipWE || ![0, 6].includes(d.getDay())) i++; } if (tp.skipWE) while ([0, 6].includes(d.getDay())) d.setDate(d.getDate() + 1); return ymd(d); };
async function splitDays() {
  const src = allStops().filter(hasXY).length && !poolSel.size ? allStops().filter(hasXY) : chosen();
  if (!src.length) return alert('ไม่มีเคสที่มีพิกัดให้จัด');
  if (allStops().length && !confirm('การตัดวันจะจัดแผนเดิมใหม่ทั้งหมด ยืนยัน?')) return;
  await fetchMatrix([tp.start, ...src]);
  const order = autoOrder(src), n = Math.max(1, tp.perDay), days = [];
  for (let i = 0; i < order.length; i += n) days.push({date: dayDate(days.length), stops: order.slice(i, i + n)});
  days.forEach(d => { tp.date = d.date; d.stops = autoOrder(d.stops); });
  tp.days = days; tp.cur = 0; tp.stops = days[0].stops; tp.date = days[0].date; poolSel.clear(); drawAll();
}
function switchDay(i) { tp.cur = i; tp.stops = tp.days[i].stops; tp.date = tp.days[i].date; drawAll(); }
function addDay() { tp.days.push({date: dayDate(tp.days.length), stops: []}); switchDay(tp.days.length - 1); }
function delDay() {
  if (tp.days.length < 2 || !confirm('ลบวันนี้ เคสในวันนี้จะกลับไปรายการที่ยังไม่ได้วางแผน?')) return;
  tp.days.splice(tp.cur, 1); switchDay(Math.max(0, tp.cur - 1));
}
function setDayDate(v) { tp.days[tp.cur].date = v; tp.date = v; drawAll(); }
function toDay(i, d) { d = +d; if (isNaN(d)) return; const [s] = tp.stops.splice(i, 1); tp.days[d].stops.push(s); drawAll(); }
function addPlaceStop() {
  const p = tripPlaces[+$('#tplace').value]; if (!p) return alert('เลือกจุดก่อน');
  setStops([...tp.stops, {key: 'l' + p.id, name: `${p.type} ${p.name}`, area: p.district, lat: p.lat, lng: p.lng, stay: tp.stay}]); drawAll();
}
function addTapStop() {
  if (!picked) return alert('แตะแผนที่เลือกจุดก่อน');
  const name = prompt('ชื่อจุด'); if (!name) return;
  setStops([...tp.stops, {key: 't' + Date.now(), name, lat: picked.lat, lng: picked.lng, stay: tp.stay}]); drawAll();
}
function addBreak() { setStops([...tp.stops, {key: 'b' + Date.now(), name: 'ช่วงพัก', lat: null, lng: null, stay: 60}]); drawAll(); }
const setStay = (i, v) => { tp.stops[i].stay = Math.max(0, +v || 0); drawPlan(); };
const moveStop = (i, d) => { const j = i + d; if (j < 0 || j >= tp.stops.length) return; [tp.stops[i], tp.stops[j]] = [tp.stops[j], tp.stops[i]]; drawPlan(); };
const delStop = i => { tp.stops.splice(i, 1); drawAll(); };
const clearPlan = () => { if (confirm('ล้างแผนของวันนี้?')) { setStops([]); drawAll(); } };

function drawPlan() {
  if (!$('#tplan')) return;
  noteRoad();
  const c = calc(tp.stops), sm = 'width:auto;padding:4px 12px;margin:2px';
  $('#tstart').innerHTML = `<small>จุดเริ่มต้น: ${tp.start ? `${tp.start.lat.toFixed(4)}, ${tp.start.lng.toFixed(4)}` : 'ยังไม่ได้ตั้ง (ใช้จุดแรกเป็นจุดเริ่ม)'}</small>`;
  const tabs = tp.days.map((d, i) => `<button type="button" class="${i === tp.cur ? '' : 'alt'}" style="width:auto;padding:6px 10px;margin:2px" onclick="switchDay(${i})">วัน ${i + 1} · ${thDate(d.date)} (${d.stops.filter(hasXY).length})</button>`).join('');
  const dayOpt = i => `<select style="width:auto" onchange="toDay(${i},this.value)"><option value="">ย้ายไปวัน...</option>${tp.days.map((d, k) => k === tp.cur ? '' : `<option value="${k}">วัน ${k + 1}</option>`).join('')}</select>`;
  $('#tplan').innerHTML = card(`<h3>แผนเดินทาง</h3><div>${tabs}<button type="button" class="alt" style="width:auto;padding:6px 10px;margin:2px" onclick="addDay()">+ วัน</button></div>
    <label>วันที่ของวันนี้<input type="date" value="${tp.date}" onchange="setDayDate(this.value)"></label>` + (c.rows.map((r, i) => `<div class="m"><b>${i + 1}. ${esc(r.s.name)}</b> ${r.s.urgent ? '<b style="color:#d50000">ด่วน</b>' : ''}
    ${apOf(r.s) != null ? `นัด ${hm(apOf(r.s))}` : ''}<br><small>${hasXY(r.s) ? `จากจุดก่อนหน้า <b>${r.d.toFixed(1)} กม.</b> ~ ${r.m} นาที | สะสม ${r.cum.toFixed(1)} กม.` : 'ไม่มีพิกัด'}</small><br>
    ถึง <b>${hm(r.arr)}</b>${r.wait ? ` (รอนัด ${r.wait} น.)` : ''} อยู่ <input type="number" min="0" step="5" value="${r.s.stay}" style="width:72px" onchange="setStay(${i},this.value)"> นาที ออก <b>${hm(r.dep)}</b>
    ${r.late ? '<br><b style="color:#d50000">⚠ ถึงช้ากว่าเวลานัด</b>' : ''}<br>
    <button type="button" class="alt" style="${sm}" onclick="moveStop(${i},-1)">▲</button><button type="button" class="alt" style="${sm}" onclick="moveStop(${i},1)">▼</button><button type="button" class="alt" style="${sm}" onclick="delStop(${i})">ลบ</button>${tp.days.length > 1 ? dayOpt(i) : ''}</div>`).join('')
    || 'ยังไม่มีจุดในวันนี้')
    + (c.rows.length ? `<p><b>วันนี้ ${c.rows.length} จุด | ${c.km.toFixed(1)} กม. | เดินทาง ${c.trav} นาที | สอบเคส ${c.stay} นาที | เสร็จ ${hm(c.end)}</b></p>
      <div class="two">${btn('วิเคราะห์เส้นทาง', 'analyze()')}${btn('ล้างแผนวันนี้', 'clearPlan()', 'alt')}</div>${tp.days.length > 1 ? btn('ลบวันนี้', 'delDay()', 'alt') : ''}${navLinks()}` : ''));
  tripLayer.clearLayers();
  const pts = [...(tp.start ? [[tp.start.lat, tp.start.lng]] : []), ...tp.stops.filter(hasXY).map(s => [s.lat, s.lng])];
  if (tp.start) L.marker(pts[0], {icon: L.divIcon({className: '', html: '<div style="background:#3d1426;color:#fff;border-radius:50%;width:26px;height:26px;text-align:center;line-height:26px">🏠</div>'})}).addTo(tripLayer);
  c.rows.forEach((r, i) => hasXY(r.s) && L.marker([r.s.lat, r.s.lng], {icon: L.divIcon({className: '',
    html: `<div style="background:#c2185b;color:#fff;border-radius:50%;width:26px;height:26px;text-align:center;line-height:26px;font-weight:600">${i + 1}</div>`})}).bindPopup(esc(r.s.name)).addTo(tripLayer));
  if (pts.length > 1) { const l = L.polyline(pts, {color: '#c2185b', dashArray: '8'}).addTo(tripLayer); map.fitBounds(l.getBounds(), {padding: [30, 30]}); }
  $('#tsave').innerHTML = card(`<h3>บันทึกและส่งแผน</h3><small>ทั้งหมด ${tp.days.length} วัน ${allStops().filter(hasXY).length} เคส แก้ไขได้จนกว่าหัวหน้าจะรับทราบ</small>
    <div class="two">${btn('บันทึกเป็นร่าง', 'saveTrip(false)', 'alt')}${btn('บันทึกและส่งหัวหน้า', 'saveTrip(true)')}</div>`);
  roadSync();
}
function navLinks() {
  const g = tp.stops.filter(hasXY); let h = '';
  for (let i = 0; i < g.length; i += 4) {
    const w = g.slice(i, i + 4).map(s => `${s.lat},${s.lng}`), end = w.pop();
    h += `<a target="_blank" href="https://www.google.com/maps/dir/?api=1&destination=${end}&waypoints=${w.join('%7C')}">นำทางช่วงที่ ${i / 4 + 1}</a> `;
  }
  return h ? `<p>${h}</p>` : '';
}
async function analyze() {
  const pts = tp.stops.filter(hasXY);
  if (pts.length < 2) return alert('ต้องมีอย่างน้อย 2 จุดที่มีพิกัด');
  $('#tana').innerHTML = card('กำลังวิเคราะห์...');
  await fetchMatrix([tp.start, ...pts]);
  const longest = c => { const p = [tp.start, ...c.rows.filter(r => hasXY(r.s)).map(r => r.s)]; let b = {d: 0};
    c.rows.filter(r => hasXY(r.s)).forEach((r, i) => { if (r.d > b.d) b = {d: r.d, a: p[i], b: r.s}; }); return b; };
  const cur = calc(tp.stops), cand = patterns(pts).map(p => ({...p, c: calc(withFixed(p.order))}));
  const best = Math.min(...cand.map(x => x.c.km));
  const iso = pts.map(s => ({s, d: Math.min(...pts.filter(o => o !== s).map(o => D(s, o)))})).sort((a, b) => b.d - a.d)[0];
  const close = []; pts.forEach((a, i) => pts.slice(i + 1).forEach(b => D(a, b) < 1 && close.push(`${a.code || a.name} ↔ ${b.code || b.name}`)));
  const lg = longest(cur);
  $('#tana').innerHTML = card(`<h3>วิเคราะห์เส้นทาง</h3><small>${road.on ? road.note : 'ใช้ค่าประมาณจากเส้นตรง'}</small><div class="m"><b>แผนปัจจุบัน</b> ระยะ ${cur.km.toFixed(1)} กม. เดินทาง ${cur.trav} นาที เสร็จ ${hm(cur.end)}<br>
    ${lg.a ? `ช่วงที่ไกลสุด: ${esc(lg.a.name || 'จุดเริ่ม')} → ${esc(lg.b.name)} ${lg.d.toFixed(1)} กม.<br>` : ''}
    จุดที่อยู่ห่างจากจุดอื่นมากสุด: ${esc(iso.s.name)} (ใกล้สุดยังห่าง ${iso.d.toFixed(1)} กม.)<br>
    ${close.length ? `จุดที่อยู่ใกล้กันไม่ถึง 1 กม. (ควรเยี่ยมต่อเนื่อง): ${close.slice(0, 5).map(esc).join(', ')}<br>` : ''}
    ${cur.km - best > 0.5 ? `มีรูปแบบที่ประหยัดกว่าแผนปัจจุบันได้ประมาณ <b>${(cur.km - best).toFixed(1)} กม.</b>` : 'แผนปัจจุบันระยะใกล้เคียงรูปแบบที่ดีที่สุดแล้ว'}</div>`
    + '<h3>รูปแบบเส้นทางตัวอย่าง</h3>' + cand.map((x, i) => `<div class="m"><b>${x.name}</b> ${x.c.km === best ? '<b style="color:#15803d">ระยะสั้นสุด</b>' : ''}<br><small>${x.desc}</small><br>
      ระยะ ${x.c.km.toFixed(1)} กม. | เดินทาง ${x.c.trav} นาที | รวมสอบเคส ${x.c.trav + x.c.stay} นาที | เสร็จ ${hm(x.c.end)} | ไกลสุด ${longest(x.c).d.toFixed(1)} กม.
      ${x.c.rows.some(r => r.late) ? `<br><b style="color:#d50000">⚠ ถึงช้ากว่านัด ${x.c.rows.filter(r => r.late).length} จุด</b>` : ''}<br>
      <small>${x.c.rows.map((r, k) => `${k + 1}) ${esc(r.s.code || r.s.name)}`).join(' → ')}</small><br>
      <div class="two">${btn('ดูเส้นทางบนแผนที่', `previewRoute(${i})`, 'alt')}${btn('ใช้รูปแบบนี้', `useRoute(${i})`)}</div></div>`).join('')
    + '<small>เลือกแล้วยังปรับลำดับ เวลา และจุดแวะเองได้อิสระ</small>');
  window._cand = cand;
}
async function previewRoute(i) {
  const seq = [...(tp.start ? [tp.start] : []), ...window._cand[i].order];
  const r = seq.length <= 25 && road.on ? await roadLine(seq) : null;
  tripLayer.eachLayer(l => l instanceof L.Polyline && l.remove());
  const l = L.polyline(r ? r.line : seq.map(p => [p.lat, p.lng]), {color: '#1565c0', weight: 5, dashArray: r ? null : '8'}).addTo(tripLayer);
  map.fitBounds(l.getBounds(), {padding: [30, 30]}); $('#map').scrollIntoView({behavior: 'smooth'});
  if (!r) alert('แสดงเส้นตรงแทน (ไม่มีข้อมูลถนนจริงหรือจุดมากกว่า 25 จุด)');
}
function useRoute(i) { if (confirm('เปลี่ยนลำดับแผนวันนี้เป็นรูปแบบนี้?')) { setStops(withFixed(window._cand[i].order)); drawAll(); } }

// ---- บันทึก / แก้ไข / ส่งหัวหน้า ----
function tripText() {
  const keep = tp.date;
  const t = tp.days.map((d, i) => { tp.date = d.date; const c = calc(d.stops);
    return `วัน ${i + 1} ${d.date} ออก ${tp.startTime}\n` + c.rows.map((r, k) => `${k + 1}. ${hm(r.arr)}-${hm(r.dep)} ${r.s.name}${r.s.area ? ' ' + r.s.area : ''}${hasXY(r.s) ? ` (${r.d.toFixed(1)} กม.)` : ''}`).join('\n')
      + `\nรวม ${c.km.toFixed(1)} กม. เสร็จประมาณ ${hm(c.end)}`; }).join('\n\n');
  tp.date = keep; return t;
}
async function saveTrip(send) {
  if (!allStops().length) return alert('ยังไม่มีจุดในแผน');
  const msg = (tp.editId ? '⚠ คุณกำลังแก้ไขแผนที่บันทึกไว้ การแก้ไขจะบันทึกเวลาไว้ในระบบ\n' : '') + (send ? 'ส่งแผนให้หัวหน้า?' : 'บันทึกเป็นร่าง?');
  if (!confirm(msg + '\nกดยกเลิกเพื่อกลับไปแก้ไขต่อ')) return;
  const data = {days: tp.days.map(d => ({date: d.date, stops: d.stops.map(s => ({key: s.key, code: s.code, name: s.name, area: s.area, district: s.district, lat: s.lat, lng: s.lng, appoint: s.appoint, urgent: s.urgent, stay: s.stay}))})),
    startTime: tp.startTime, speed: tp.speed, factor: tp.factor, perDay: tp.perDay, start: tp.start};
  await api('trips', {id: tp.editId, data, body: tripText(), send}); alert('บันทึกแล้ว'); tripView();
}
function drawTrips() {
  const st = t => t.ack_at ? `รับทราบแล้ว ${new Date(t.ack_at).toLocaleString('th-TH')} ${esc(t.comment)}` : t.status === 'draft' ? 'ร่าง (ยังไม่ส่งหัวหน้า)' : 'ส่งหัวหน้าแล้ว รอรับทราบ';
  $('#tlist').innerHTML = card('<h3>แผนที่บันทึกไว้</h3>' + (trips.map(t => {
    const own = t.user_id === me.id, open = own && !t.ack_at;
    return `<div class="m"><b>${esc(t.code)} ${esc(t.name)}</b> เริ่ม ${esc(t.plan_date)}<br>${st(t)}${t.edited_at ? `<br><small>แก้ไขล่าสุด ${new Date(t.edited_at).toLocaleString('th-TH')}</small>` : ''}
      <details><summary>ดูรายละเอียด</summary><div style="white-space:pre-wrap">${esc(t.body)}</div></details>
      ${open && t.data ? btn('เปิดแก้ไข', `editTrip(${t.id})`, 'alt') + btn('ลบ', `delTrip(${t.id})`, 'alt') : ''}${open && t.status === 'draft' ? btn('ส่งหัวหน้า', `sendTrip(${t.id})`) : ''}
      ${own && t.ack_at ? '<small>หัวหน้ารับทราบแล้ว แก้ไขหรือลบไม่ได้</small>' : ''}
      ${me.role === 'head' && t.status === 'sent' && !t.ack_at ? btn('รับทราบ', `ack(${t.id})`) : ''}</div>`;
  }).join('') || 'ยังไม่มี'));
}
function editTrip(id) {
  const t = trips.find(x => x.id === id);
  if (!confirm('เปิดแผนนี้เพื่อแก้ไข? แผนที่กำลังจัดอยู่ในหน้านี้จะถูกแทนที่')) return;
  const d = t.data; Object.assign(tp, {startTime: d.startTime, speed: d.speed, factor: d.factor, perDay: d.perDay || 5, start: d.start, startDate: d.days[0].date, editId: id});
  tp.days = d.days.map(x => ({date: x.date, stops: x.stops})); tp.cur = 0; tp.stops = tp.days[0].stops; tp.date = tp.days[0].date;
  $('#tedit').innerHTML = `<div class="card" id="warn">⚠ กำลังแก้ไขแผนที่บันทึกไว้ (${esc(t.plan_date)}) ${btn('ยกเลิกการแก้ไข', 'cancelEdit()', 'alt')}</div>`;
  drawAll(); window.scrollTo({top: 0, behavior: 'smooth'});
}
function cancelEdit() { if (confirm('ยกเลิกการแก้ไข? สิ่งที่แก้ยังไม่บันทึกจะหายไป')) tripView(); }
async function delTrip(id) { if (confirm('ลบแผนนี้? ย้อนกลับไม่ได้ เคสในแผนจะกลับไปรายการที่ยังไม่ได้วางแผน')) { await api(`trips/${id}/delete`, {}); tripView(); } }
async function sendTrip(id) {
  const t = trips.find(x => x.id === id);
  if (confirm('ส่งแผนนี้ให้หัวหน้า?')) { await api('trips', {id, data: t.data, body: t.body, send: true}); tripView(); }
}
