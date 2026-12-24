// โหมดคอมพิวเตอร์ (จอกว้าง ≥ 1024px): เมนูซ้าย แผนที่ใหญ่ แถบสรุป เครื่องมือบนแผนที่ ค้นหา วัดระยะ รัศมี Heatmap โหมดมืด และ Ctrl+K
const dkMQ = matchMedia('(min-width:1024px)');
const dk = {cases: [], workers: [], places: [], plans: [], f: {st: [], urgent: false, district: ''}, r: 5, tool: '', pts: [], mk: {}, search: [], ready: false, timer: 0};
const dkGet = url => fetch('/api/' + url, {headers: {Authorization: token}}).then(r => r.ok ? r.json() : null).catch(() => null);
const dkJs = src => new Promise(ok => { const s = document.createElement('script'); s.src = src; s.onload = s.onerror = ok; document.head.append(s); });
const dkLinks = ['https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css', 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css'];
const dkOpen = c => c.status !== 'ปิดเคส' && c.lat != null;

document.head.insertAdjacentHTML('beforeend', `<style>
body{--bg2:#fff5f8}body.dark{--p:#f06292;--l:#3a1f2c;--bg2:#1b1117;background:#1b1117;color:#f3dbe5}
body.dark .card,body.dark #rail,body.dark .tile2,body.dark #pal>div,body.dark .dkbox{background:#2a1822;border-color:#4a2a3a;color:#f3dbe5}
body.dark input,body.dark select,body.dark textarea{background:#1f1219;color:#f3dbe5;border-color:#5a3346}
body.dark .m{background:#3a1f2c}body.dark button{color:#1b1117}body.dark button.alt{background:#3a1f2c;color:#f8bbd0}body.dark #view{background:#1b1117}
#rail,#stats,#split{display:none}
body.desk{overflow:hidden}body.desk header{height:52px;padding:0 18px;align-items:center}
body.desk #dock,body.desk #launcher,body.desk #nav{display:none!important}
body.desk #rail{display:flex;position:fixed;left:0;top:52px;bottom:0;width:84px;flex-direction:column;gap:4px;padding:8px 4px;background:#fff;border-right:1px solid #f6cbd9;overflow:auto;z-index:1200}
#rail button{background:none;color:#7a3a52;font-size:.68rem;padding:8px 2px;margin:0;position:relative;border-radius:12px}#rail button span.i{display:block;font-size:1.5rem}
#rail button:hover{background:var(--l)}#rail button.sel{background:var(--p);color:#fff}#rail .badge{position:absolute;top:2px;right:8px;margin:0}
body.desk #app:not([hidden]){display:grid;grid-template-columns:minmax(0,1fr) 6px var(--panel,460px);grid-template-rows:auto minmax(0,1fr);grid-template-areas:"stats stats stats" "map split view";height:calc(100vh - 52px);margin:0 0 0 84px;max-width:none;padding:0}
body.desk #stats{display:flex;grid-area:stats;gap:10px;padding:10px 12px;overflow-x:auto;background:var(--bg2)}
body.desk #map{grid-area:map;height:100%!important;margin:0;border-radius:0;display:block!important}
body.desk #split{display:block;grid-area:split;cursor:col-resize;background:var(--l)}body.desk #split:hover{background:var(--p)}
body.desk #view{grid-area:view;overflow:auto;padding:12px;background:var(--bg2)}
body.nopanel #app:not([hidden]){grid-template-columns:minmax(0,1fr) 0 0}body.nopanel #view,body.nopanel #split{display:none}
.tile2{flex:1 0 128px;background:#fff;border-radius:14px;padding:8px 12px;border:2px solid #f6cbd9;cursor:pointer;transition:transform .15s}
.tile2:hover{transform:translateY(-2px)}.tile2.on{border-color:var(--p)}.tile2 b{display:block;font-size:1.7rem;color:var(--p);line-height:1.2}.tile2 small{opacity:.8}
.dkbox{position:absolute;z-index:1000;background:#fffffff2;border-radius:12px;padding:8px;box-shadow:0 4px 16px #0003;font-size:.85rem}
#mtools{top:10px;left:56px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;max-width:calc(100% - 300px)}
#mtools button,#mtools select,#mtools input{width:auto;margin:0;padding:6px 10px;font-size:.85rem}#mtools input{width:260px}
#mres{position:absolute;top:44px;left:0;background:inherit;border-radius:8px;max-height:260px;overflow:auto;display:none;width:300px}
#mres div{padding:6px 8px;cursor:pointer}#mres div:hover{background:var(--l)}
#coord{left:10px;bottom:22px;cursor:copy;padding:3px 8px}#radar{left:10px;bottom:54px;width:290px;max-height:300px;overflow:auto;display:none}
#ctx{display:none;padding:4px}#ctx div{padding:6px 12px;cursor:pointer;white-space:nowrap}#ctx div:hover{background:var(--l)}
#pal{position:fixed;inset:0;z-index:5000;background:#0006;display:none;padding-top:12vh}#pal>div{background:#fff;max-width:520px;margin:auto;border-radius:16px;padding:12px}
#pal .it{padding:8px 10px;border-radius:8px;cursor:pointer}#pal .it.sel,#pal .it:hover{background:var(--l)}
.dk-dark{filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.9) saturate(.75)}.dk-light{filter:grayscale(.7) brightness(1.06)}
.marker-cluster-small,.marker-cluster-medium,.marker-cluster-large{background:#f8bbd099}.marker-cluster div{background:#c2185bdd;color:#fff}
</style>`);

async function dkInit() {
  if (dk.ready || !dkMQ.matches || !window.map) return;
  dk.ready = true; document.body.classList.add('desk');
  if (localStorage.dark === '1') document.body.classList.add('dark');
  if (localStorage.panel) document.body.style.setProperty('--panel', localStorage.panel + 'px');
  dkLinks.forEach(h => document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="${h}">`));
  await Promise.all([dkJs('https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js'), dkJs('https://unpkg.com/leaflet.heat@0.2.0/dist/leaflet-heat.js')]);
  layer.remove(); // เลเยอร์เดิมของหน้ามือถือ ใช้ชั้นข้อมูลใหม่แทน
  document.body.insertAdjacentHTML('beforeend', '<div id="rail"></div><div id="pal"><div><input id="palq" placeholder="พิมพ์ชื่อเมนูหรือคำสั่ง..."><div id="pall"></div></div></div>');
  $('#app').insertAdjacentHTML('afterbegin', '<div id="stats"></div>');
  $('#view').insertAdjacentHTML('beforebegin', '<div id="split"></div>');
  $('#who').insertAdjacentHTML('beforebegin', '<span id="clock"></span>');
  setInterval(() => $('#clock').textContent = new Date().toLocaleString('th-TH', {dateStyle: 'medium', timeStyle: 'medium'}), 1000);
  dkMap(); dkSplit(); dkPalette();
  if (document.body.classList.contains('dark')) dkBase('dark');
  setTimeout(() => map.invalidateSize(), 100);
  await dkRefresh(); setInterval(dkRefresh, 30000);
}

function dkMap() {
  let osm; map.eachLayer(l => l instanceof L.TileLayer && (osm = l));
  const t = (u, o = {}) => L.tileLayer(u, {maxZoom: 19, ...o});
  // พื้นแผนที่มืด/สว่างใช้ไทล์ OpenStreetMap ปรับสีด้วย CSS ไม่ต้องใช้ผู้ให้บริการที่ต้องมี API key
  const osmUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', osmAttr = '© OpenStreetMap';
  dk.bases = {'ถนน': osm, 'สว่าง': t(osmUrl, {attribution: osmAttr, className: 'dk-light'}),
    'ดาวเทียม': t('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {attribution: 'Esri'}),
    'มืด': t(osmUrl, {attribution: osmAttr, className: 'dk-dark'})};
  // ถ้าผู้ให้บริการไทล์ปฏิเสธ (เช่น ต้องใช้ API key) ให้กลับไปพื้นแผนที่ถนนอัตโนมัติ
  Object.entries(dk.bases).forEach(([name, l]) => { if (l === osm) return; let ok = 0, bad = 0;
    l.on('tileload', () => ok++);
    l.on('tileerror', () => { if (++bad === 4 && !ok && map.hasLayer(l)) { dkBase('ถนน'); alert(`พื้นแผนที่ "${name}" ใช้ไม่ได้ (ผู้ให้บริการปฏิเสธหรือเชื่อมต่อไม่ได้) ระบบกลับไปใช้พื้นแผนที่ถนน`); } }); });
  dk.casesLayer = L.markerClusterGroup ? L.markerClusterGroup({showCoverageOnHover: false, maxClusterRadius: 45}) : L.layerGroup();
  dk.workLayer = L.layerGroup(); dk.placeLayer = L.layerGroup(); dk.heatGroup = L.layerGroup(); dk.tool_ = L.layerGroup().addTo(map);
  [dk.casesLayer, dk.workLayer, dk.placeLayer].forEach(l => l.addTo(map));
  L.control.layers(dk.bases, {'เคส': dk.casesLayer, 'ผู้ปฏิบัติงาน': dk.workLayer, 'จุดพิกัด': dk.placeLayer, 'Heatmap ความหนาแน่น': dk.heatGroup}, {position: 'topright'}).addTo(map);
  const box = map.getContainer();
  box.insertAdjacentHTML('beforeend', `<div id="mtools" class="dkbox"><div style="position:relative"><input id="msearch" placeholder="ค้นหาเคส / ผู้ปฏิบัติงาน" autocomplete="off"><div id="mres" class="dkbox"></div></div>
    ${staff ? `<select id="mdist" title="อำเภอ"><option value="">ทุกอำเภอ</option>${AMP.map(a => `<option>${a}</option>`).join('')}</select>` : ''}
    <button class="alt" id="bmeasure" title="วัดระยะ">📏 วัดระยะ</button><button class="alt" id="bradius" title="รัศมี">⭕ รัศมี</button>
    <select id="mr" title="รัศมี">${[1, 3, 5, 10, 20].map(k => `<option value="${k}" ${k === 5 ? 'selected' : ''}>${k} กม.</option>`).join('')}</select>
    <button class="alt" id="bpanel" title="ซ่อน/แสดงแผงขวา (F)">⛶</button><button class="alt" id="bdark" title="โหมดมืด">🌓</button><button class="alt" id="bref" title="รีเฟรช">⟳</button>
    <button class="alt" id="bpal" title="Ctrl+K">⌘K</button></div>
    <div id="coord" class="dkbox">-</div><div id="radar" class="dkbox"></div><div id="ctx" class="dkbox"></div>`);
  L.DomEvent.disableClickPropagation($('#mtools')); L.DomEvent.disableScrollPropagation($('#radar')); L.DomEvent.disableClickPropagation($('#radar'));
  $('#msearch').oninput = dkSearch; $('#mr').onchange = e => dk.r = +e.target.value;
  if (staff) $('#mdist').onchange = e => { dk.f.district = e.target.value; dkDraw(); dkFit(); };
  $('#bmeasure').onclick = () => dkTool('measure'); $('#bradius').onclick = () => dkTool('radius');
  $('#bpanel').onclick = dkPanel; $('#bdark').onclick = dkDark; $('#bref').onclick = dkRefresh; $('#bpal').onclick = dkPal;
  $('#coord').onclick = e => navigator.clipboard?.writeText(e.target.textContent);
  map.on('mousemove', e => $('#coord').textContent = `${e.latlng.lat.toFixed(6)}, ${e.latlng.lng.toFixed(6)}`);
  map.on('click', e => {
    $('#ctx').style.display = 'none';
    if (!dk.tool) return;
    pin?.remove(); picked = null; // เครื่องมือวัด/รัศมี ไม่ใช่การเลือกพิกัดเคส
    dk.tool === 'measure' ? dkMeasure(e.latlng) : dkRadarAt(e.latlng);
  });
  map.on('contextmenu', e => {
    const c = $('#ctx'), ll = e.latlng;
    c.innerHTML = [['📍 เพิ่มเคสที่จุดนี้', 'new'], ['🏥 เพิ่มจุดพิกัดที่จุดนี้', 'place'], ['⭕ รัศมีรอบจุดนี้', 'radius'], ['📋 คัดลอกพิกัด', 'copy']].map(([n, k]) => `<div data-k="${k}">${n}</div>`).join('');
    c.style.cssText = `display:block;left:${e.containerPoint.x}px;top:${e.containerPoint.y}px`;
    c.onclick = ev => {
      const k = ev.target.dataset.k; c.style.display = 'none';
      if (k === 'copy') return navigator.clipboard?.writeText(`${ll.lat.toFixed(6)}, ${ll.lng.toFixed(6)}`);
      if (k === 'radius') return dkRadarAt(ll);
      picked = ll; pin?.remove(); pin = L.marker(ll).addTo(map); go(k);
    };
  });
}

function dkBase(name) {
  Object.values(dk.bases).forEach(l => map.hasLayer(l) && map.removeLayer(l));
  dk.bases[name].addTo(map);
}
function dkDark() {
  const on = document.body.classList.toggle('dark'); localStorage.dark = on ? '1' : '0';
  dkBase(on ? 'มืด' : 'ถนน');
}
function dkPanel() { document.body.classList.toggle('nopanel'); setTimeout(() => map.invalidateSize(), 50); }
function dkSplit() {
  $('#split').onmousedown = e => {
    e.preventDefault();
    const move = ev => { const w = Math.min(800, Math.max(320, innerWidth - ev.clientX)); document.body.style.setProperty('--panel', w + 'px'); localStorage.panel = w; };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); map.invalidateSize(); };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  };
}

// ---- ข้อมูลบนแผนที่ ----
async function dkRefresh() {
  if (!dk.ready) return;
  const [on, pl] = await Promise.all([dkGet('online'), dkGet('places')]);
  dk.workers = on || []; dk.places = pl || [];
  if (staff) dk.stats = await dkGet('stats'); else dk.plans = (await dkGet('plans')) || [];
  dkDraw();
}
const dkItems = () => staff ? dk.cases : dk.plans.filter(p => !['ปิดเคส', 'รออนุมัติ', 'ส่งกลับแก้ไข', 'แทนที่แล้ว'].includes(p.status))
  .map(p => ({id: p.case_id, code: p.case_code, problem: p.problem, status: p.status, district: p.district, area: p.area, lat: p.lat, lng: p.lng, urgent: p.urgent}));
function dkDraw() {
  const open = dkItems().filter(dkOpen), f = dk.f;
  const vis = open.filter(c => (!f.st.length || f.st.includes(c.status)) && (!f.urgent || c.urgent) && (!f.district || c.district === f.district));
  const col = c => c.urgent ? '#d50000' : c.status === 'รอมอบหมาย' ? '#ef6c00' : c.status === 'รอตรวจผล' ? '#7b1fa2' : '#c2185b';
  if (!staff) dk.casesLayer.clearLayers(); dk.workLayer.clearLayers(); dk.placeLayer.clearLayers(); dk.heatGroup.clearLayers();
  dk.mk = staff ? Object.fromEntries(Object.entries(dk.mk).filter(([k]) => k[0] === 'c')) : {}; dk.search = staff ? dk.search.filter(s => s.key[0] === 'c') : [];
  vis.forEach(c => {
    const m = L.circleMarker([c.lat, c.lng], {radius: c.urgent ? 10 : 8, color: '#fff', weight: 2, fillColor: col(c), fillOpacity: .95})
      .bindTooltip(esc(c.code)).bindPopup(`<b>${esc(c.code)}</b> ${c.urgent ? '<b style="color:#d50000">ด่วน</b>' : ''}<br>${esc(c.problem)}<br>${esc(c.status)} | อ.${esc(c.district || '-')} ${esc(c.area)}<br>
        <button onclick="dkRadarCase(${+c.id})">หาคนใกล้เคส</button><a target="_blank" href="https://www.google.com/maps?q=${+c.lat},${+c.lng}">นำทาง</a>`);
    dk.casesLayer.addLayer(m); dk.mk['c' + c.id] = m; dk.search.push({t: `${c.code} ${c.problem} ${c.area || ''} ${c.district || ''}`, label: `📍 ${c.code} ${c.problem}`, key: 'c' + c.id, ll: [c.lat, c.lng]});
  });
  dk.workers.forEach(u => {
    const m = L.circleMarker([u.lat, u.lng], {radius: 9, color: '#fff', weight: 2, fillColor: u.online ? '#15803d' : '#888', fillOpacity: .95})
      .bindTooltip(esc(u.name)).bindPopup(`<b>${esc(u.name)}</b> ${ROLE[u.role]}<br>${esc(u.code)} | อ.${esc(u.district || '-')}<br>${u.online ? '🟢 ออนไลน์' : '⚪ สแตนด์บาย (ปิดแอป)'}`);
    dk.workLayer.addLayer(m); dk.mk['u' + u.id] = m; dk.search.push({t: `${u.name} ${u.code} ${u.district || ''}`, label: `👤 ${u.name} (${ROLE[u.role]})`, key: 'u' + u.id, ll: [u.lat, u.lng]});
  });
  dk.places.forEach(p => dk.placeLayer.addLayer(L.circleMarker([p.lat, p.lng], {radius: 5, color: '#fff', weight: 1, fillColor: '#1565c0', fillOpacity: .9}).bindTooltip(esc(p.name))));
  if (L.heatLayer) dk.heatGroup.addLayer(L.heatLayer(vis.map(c => [c.lat, c.lng, c.urgent ? 1 : .5]), {radius: 28, blur: 22, gradient: {.4: '#f8bbd0', .7: '#e91e63', 1: '#880e4f'}}));
  if (staff) dkLoadMap();
  dkStats(open);
}
function dkFit() {
  const pts = Object.values(dk.mk).map(m => m.getLatLng()); if (pts.length) map.fitBounds(L.latLngBounds(pts), {padding: [40, 40], maxZoom: 14});
}
function dkStats(open) {
  const S = staff && dk.stats, n = (...s) => S ? s.reduce((t, x) => t + (S.cases[x] || 0), 0) : open.filter(c => s.includes(c.status)).length, on = dk.workers.filter(u => u.online).length;
  const T = staff ? [['เคสที่เปิดอยู่', S ? S.open : open.length, [], false], ['เร่งด่วน', S ? S.urgentOpen : open.filter(c => c.urgent).length, [], true], ['รอมอบหมาย', n('รอมอบหมาย', 'ส่งกลับแก้ไข'), ['รอมอบหมาย', 'ส่งกลับแก้ไข']],
    ['กำลังดำเนินการ', n('รออนุมัติ', 'มอบหมายแล้ว', 'นัดหมายแล้ว'), ['รออนุมัติ', 'มอบหมายแล้ว', 'นัดหมายแล้ว']], ['รอตรวจผล', n('รอตรวจผล'), ['รอตรวจผล']]]
    : [['งานที่ได้รับ', open.length, []], ['รอลงผล', n('มอบหมายแล้ว', 'นัดหมายแล้ว'), ['มอบหมายแล้ว', 'นัดหมายแล้ว']]];
  T.push(['ออนไลน์ / สแตนด์บาย', `${on} / ${dk.workers.length}`, null]);
  $('#stats').innerHTML = T.map((t, i) => `<div class="tile2 ${t[2] && JSON.stringify(t[2]) === JSON.stringify(dk.f.st) && !!t[3] === dk.f.urgent ? 'on' : ''}" ${t[2] ? `onclick="dkTile(${i})"` : ''}>
    <b data-to="${typeof t[1] === 'number' ? t[1] : ''}">${t[1]}</b><small>${t[0]}</small></div>`).join('');
  dk.tiles = T;
  $('#stats b[data-to]').parentElement && document.querySelectorAll('#stats b[data-to]').forEach(b => { // นับเลขขึ้น
    const to = +b.dataset.to; if (isNaN(to) || b.dataset.to === '') return;
    const t0 = performance.now(); const step = t => { const k = Math.min(1, (t - t0) / 600); b.textContent = Math.round(to * k); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
function dkTile(i) {
  const t = dk.tiles[i], same = JSON.stringify(t[2]) === JSON.stringify(dk.f.st) && !!t[3] === dk.f.urgent;
  dk.f.st = same ? [] : t[2]; dk.f.urgent = same ? false : !!t[3]; dkDraw(); dkFit();
}

// ---- ค้นหา รัศมี วัดระยะ ----
function dkSearch(e) {
  const q = e.target.value.trim().toLowerCase(), box = $('#mres');
  const hit = q ? dk.search.filter(s => s.t.toLowerCase().includes(q)).slice(0, 8) : [];
  box.style.display = hit.length ? 'block' : 'none';
  box.innerHTML = hit.map((s, i) => `<div data-i="${i}">${esc(s.label)}</div>`).join('');
  box.onclick = ev => { const s = hit[+ev.target.dataset.i]; if (s) { box.style.display = 'none'; dkGoto(s); } };
}
function dkGoto(s) {
  const m = dk.mk[s.key];
  map.flyTo(s.ll, 16, {duration: .8});
  setTimeout(() => dk.casesLayer.zoomToShowLayer && s.key[0] === 'c' ? dk.casesLayer.zoomToShowLayer(m, () => m.openPopup()) : m.openPopup(), 900);
}
const dkRadarCase = id => { const c = dkItems().find(x => x.id === id); map.closePopup(); dkRadarAt(L.latLng(c.lat, c.lng), c.code); };
function dkRadarAt(ll, title) {
  dk.tool_.clearLayers();
  const r = dk.r * 1000;
  L.circle(ll, {radius: r, color: '#c2185b', weight: 2, fillOpacity: .08}).addTo(dk.tool_);
  L.marker(ll).addTo(dk.tool_);
  const near = dk.workers.map(u => ({u, d: map.distance(ll, [u.lat, u.lng]) / 1000})).filter(x => x.d <= dk.r).sort((a, b) => a.d - b.d);
  const cs = dkItems().filter(c => dkOpen(c) && map.distance(ll, [c.lat, c.lng]) <= r).length;
  $('#radar').style.display = 'block';
  $('#radar').innerHTML = `<b>รัศมี ${dk.r} กม. ${esc(title || '')}</b> <a href="#" onclick="dkClear();return false">ปิด</a><br>เคสที่เปิดอยู่ในรัศมี <b id="rcs">${cs}</b> | ผู้ปฏิบัติงานที่สแตนด์บาย ${near.length} คน<small> (ระยะเส้นตรง)</small>`
    + near.slice(0, 12).map(x => `<div>${x.u.online ? '🟢' : '⚪'} ${esc(x.u.name)} ${ROLE[x.u.role]} <b>${x.d.toFixed(1)} กม.</b></div>`).join('');
  map.fitBounds(L.circle(ll, {radius: r}).getBounds(), {padding: [40, 40]});
}
function dkClear() { dk.tool_.clearLayers(); dk.pts = []; $('#radar').style.display = 'none'; dkTool(''); }
function dkTool(t) {
  dk.tool = dk.tool === t ? '' : t; dk.pts = [];
  if (!dk.tool) { dk.tool_.clearLayers(); }
  map.getContainer().style.cursor = dk.tool ? 'crosshair' : '';
  $('#bmeasure').classList.toggle('alt', dk.tool !== 'measure'); $('#bradius').classList.toggle('alt', dk.tool !== 'radius');
}
function dkMeasure(ll) {
  dk.pts.push(ll); dk.tool_.clearLayers();
  L.polyline(dk.pts, {color: '#1565c0', weight: 3, dashArray: '6'}).addTo(dk.tool_);
  dk.pts.forEach(p => L.circleMarker(p, {radius: 4, color: '#1565c0'}).addTo(dk.tool_));
  const km = dk.pts.reduce((s, p, i) => s + (i ? map.distance(dk.pts[i - 1], p) : 0), 0) / 1000;
  if (dk.pts.length > 1) L.marker(ll, {icon: L.divIcon({className: '', html: `<div class="dkbox" style="position:static;white-space:nowrap">รวม ${km.toFixed(2)} กม. (เส้นตรง)</div>`})}).addTo(dk.tool_);
}

// ---- เมนูซ้าย แถบค้นหาคำสั่ง ----
function dkRail() {
  const html = menus().map(([k, i, n]) => `<button type="button" data-k="${k}" onclick="go('${k}')"><span class="i">${i}</span>${n}</button>`).join('');
  if ($('#rail').dataset.h !== html) { $('#rail').innerHTML = html; $('#rail').dataset.h = html; }
  $('#rail').querySelectorAll('button').forEach(b => {
    b.classList.toggle('sel', b.dataset.k === tab); b.querySelector('.badge')?.remove();
    const n = badgeOf(b.dataset.k); if (n) b.insertAdjacentHTML('beforeend', `<span class="badge">${n > 99 ? '99+' : n}</span>`);
  });
}
function dkPalette() {
  const run = [['🌓 สลับโหมดมืด', dkDark], ['⛶ ซ่อน/แสดงแผงขวา', dkPanel], ['⟳ รีเฟรชข้อมูล', dkRefresh], ['📏 วัดระยะ', () => dkTool('measure')], ['⭕ รัศมี', () => dkTool('radius')],
    ['🗺 ดูทั้งหมดบนแผนที่', () => { dk.f = {st: [], urgent: false, district: ''}; dkDraw(); dkFit(); }]];
  let list = [], sel = 0;
  const draw = () => {
    const q = $('#palq').value.toLowerCase();
    list = [...menus().map(([k, i, n]) => [`${i} ไปที่ ${n}`, () => go(k)]), ...run].filter(x => x[0].toLowerCase().includes(q));
    $('#pall').innerHTML = list.map((x, i) => `<div class="it ${i === sel ? 'sel' : ''}" data-i="${i}">${esc(x[0])}</div>`).join('');
  };
  dk.palOpen = () => { $('#pal').style.display = 'block'; $('#palq').value = ''; sel = 0; draw(); $('#palq').focus(); };
  const go_ = i => { $('#pal').style.display = 'none'; list[i]?.[1](); };
  $('#palq').oninput = () => { sel = 0; draw(); };
  $('#pall').onclick = e => e.target.dataset.i != null && go_(+e.target.dataset.i);
  $('#pal').onclick = e => e.target.id === 'pal' && ($('#pal').style.display = 'none');
  $('#palq').onkeydown = e => {
    if (e.key === 'ArrowDown') sel = Math.min(list.length - 1, sel + 1); else if (e.key === 'ArrowUp') sel = Math.max(0, sel - 1);
    else if (e.key === 'Enter') return go_(sel); else return;
    e.preventDefault(); draw();
  };
  addEventListener('keydown', e => {
    if (!dk.ready) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); dk.palOpen(); }
    else if (e.key === 'Escape') { $('#pal').style.display = 'none'; $('#ctx').style.display = 'none'; if (dk.tool) dkClear(); }
    else if (e.key.toLowerCase() === 'f' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !e.ctrlKey && !e.metaKey) dkPanel();
  });
}
const dkPal = () => dk.palOpen();

const goDk = go, paintDk = paint;
go = async t => {
  await goDk(t);
  if (!dk.ready && dkMQ.matches) await dkInit();
  if (dk.ready) { dkRail(); clearTimeout(dk.timer); dk.timer = setTimeout(dkRefresh, 1200); setTimeout(() => map.invalidateSize(), 60); }
};
paint = () => { paintDk(); if (dk.ready) dkRail(); };
dkMQ.addEventListener('change', e => {
  document.body.classList.toggle('desk', e.matches && dk.ready);
  if (e.matches && !dk.ready && window.token) dkInit();
  setTimeout(() => window.map?.invalidateSize(), 100);
});
