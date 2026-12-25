// ศูนย์รายงาน (นำส่งกระทรวง) และรายงานนำเสนอ รายสัปดาห์/เดือน/ปี พร้อมรูปการเยี่ยม (แสดงสไลด์ / PowerPoint / พิมพ์ PDF)
const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_MF = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const thD = s => { const [y, m, d] = s.split('-').map(Number); return `${d} ${TH_M[m - 1]} ${y + 543}`; };
const dstr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmtH = v => v == null ? '-' : v < 48 ? v.toFixed(1) + ' ชม.' : (v / 24).toFixed(1) + ' วัน';
const OFFICE = 'สำนักงานพัฒนาสังคมและความมั่นคงของมนุษย์จังหวัดนครปฐม';

function prRange(kind, ref, f, t) {
  const d = new Date(ref + 'T12:00:00'), y = d.getFullYear(), m = d.getMonth();
  if (kind === 'week') { const s = new Date(d); s.setDate(d.getDate() - (d.getDay() + 6) % 7); const e = new Date(s); e.setDate(s.getDate() + 6); return {from: dstr(s), to: dstr(e), label: `ประจำสัปดาห์ ${thD(dstr(s))} – ${thD(dstr(e))}`, gran: 'day'}; }
  if (kind === 'month') return {from: dstr(new Date(y, m, 1)), to: dstr(new Date(y, m + 1, 0)), label: `ประจำเดือน${TH_MF[m]} พ.ศ. ${y + 543}`, gran: 'day'};
  if (kind === 'year') return {from: `${y}-01-01`, to: `${y}-12-31`, label: `ประจำปี พ.ศ. ${y + 543}`, gran: 'month'};
  if (kind === 'fy') { const fy = m >= 9 ? y + 1 : y; return {from: `${fy - 1}-10-01`, to: `${fy}-09-30`, label: `ประจำปีงบประมาณ พ.ศ. ${fy + 543}`, gran: 'month'}; }
  const n = (Date.parse(t) - Date.parse(f)) / 864e5 + 1;
  return {from: f, to: t, label: `ช่วงวันที่ ${thD(f)} – ${thD(t)}`, gran: n <= 45 ? 'day' : n <= 200 ? 'week' : 'month'};
}
function prBucket(days, from, to, gran) {
  const cs = new Map(days.cases.map(x => [x.d, x.n])), vs = new Map(days.visits.map(x => [x.d, x.n])), out = new Map();
  for (let d = new Date(from + 'T12:00:00'), end = new Date(to + 'T12:00:00'); d <= end; d.setDate(d.getDate() + 1)) {
    const k = dstr(d); let key, label;
    if (gran === 'day') { key = k; label = `${d.getDate()}/${d.getMonth() + 1}`; }
    else if (gran === 'week') { const s = new Date(d); s.setDate(d.getDate() - (d.getDay() + 6) % 7); key = dstr(s); label = `${s.getDate()}/${s.getMonth() + 1}`; }
    else { key = k.slice(0, 7); label = `${TH_M[d.getMonth()]} ${String(d.getFullYear() + 543).slice(2)}`; }
    const o = out.get(key) || {label, cases: 0, visits: 0}; o.cases += cs.get(k) || 0; o.visits += vs.get(k) || 0; out.set(key, o);
  }
  return [...out.values()];
}
function prModel(d, o) {
  const r = prRange(o.kind, o.ref, o.from, o.to), k = d.kpi, p = d.prev, delta = (a, b) => b ? Math.round((a - b) * 100 / b) : null;
  const vmap = new Map(d.visitsByDistrict.map(x => [x.d, x.visits])), s = prBucket(d.days, d.from, d.to, r.gran);
  return {title: o.title || 'รายงานผลการดำเนินงานเยี่ยมบ้าน', period: r.label, office: OFFICE,
    tiles: [['เคสที่รับใหม่', k.cases, delta(k.cases, p.cases)], ['การเยี่ยมบ้าน (ครั้ง)', k.visits, delta(k.visits, p.visits)], ['เคสที่ได้รับการเยี่ยม', k.visited, delta(k.visited, p.visited)],
      ['เคสที่ปิด', k.closed, delta(k.closed, p.closed)], ['เคสเร่งด่วน', k.urgent, delta(k.urgent, p.urgent)], ['ผู้ปฏิบัติงานที่ลงพื้นที่', k.workers, delta(k.workers, p.workers)]],
    times: [['รับเรื่อง → มอบหมาย (เฉลี่ย)', d.times.assign], ['รับเรื่อง → เยี่ยมครั้งแรก (เฉลี่ย)', d.times.firstVisit]],
    trend: {labels: s.map(x => x.label), cases: s.map(x => x.cases), visits: s.map(x => x.visits)},
    district: {labels: d.byDistrict.map(x => x.d), cases: d.byDistrict.map(x => x.cases), visits: d.byDistrict.map(x => vmap.get(x.d) || 0)},
    status: {labels: d.byStatus.map(x => x.s), values: d.byStatus.map(x => x.n)}, problems: {labels: d.byProblem.map(x => x.s), values: d.byProblem.map(x => x.n)},
    sources: {labels: d.bySource.map(x => x.s), values: d.bySource.map(x => x.n)}, top: o.names ? d.top : null, notes: (o.notes || '').trim()};
}

// ---------- ศูนย์รายงาน ----------
dashForm = () => `<div class="card noprint"><h3>ศูนย์รายงาน</h3>
  <select id="type" onchange="makeReport()"><optgroup label="รายงานนำส่งกระทรวง"><option value="kpi">สรุปผลตามตัวชี้วัด (เทียบช่วงก่อนหน้า)</option><option value="district">สถิติรายอำเภอ</option>
    <option value="visits">บันทึกการเยี่ยมบ้าน</option><option value="overdue">เคสค้าง / เกินกำหนด</option><option value="sla">ระยะเวลาดำเนินการ</option></optgroup>
    <optgroup label="รายงานอื่น"><option value="sum">สรุปผลการดำเนินงาน (ภาพรวม)</option><option value="case">รายเคส (พร้อมรูป)</option><option value="staff">กำลังพล</option></optgroup></select>
  <input id="rcase" placeholder="เลขเคส เช่น CASE-2570-00001" onchange="makeReport()" hidden>
  <select id="preset" onchange="r2Preset(this.value)"><option value="month">เดือนนี้</option><option value="week">สัปดาห์นี้</option><option value="fy">ปีงบประมาณนี้</option><option value="year">ปีนี้</option><option value="custom">กำหนดเอง</option><option value="all">ทั้งหมด</option></select>
  <div class="two"><label>ตั้งแต่<input type="date" id="from" onchange="makeReport()"></label><label>ถึง<input type="date" id="to" onchange="makeReport()"></label></div>
  <label><input type="checkbox" id="hide" onchange="makeReport()">ปกปิดชื่อผู้ปฏิบัติงานและรายละเอียดข้อความ/รูป (ฉบับส่งภายนอก)</label>
  <div class="two">${btn('ส่งออก Word', 'toWord()')}${btn('ส่งออก Excel', 'toExcel()', 'alt')}${btn('พิมพ์ / PDF', 'window.print()', 'alt')}</div></div><div class="card" id="report" contenteditable="true"></div>`;
function r2Preset(kind) {
  if (kind === 'all') $('#from').value = $('#to').value = '';
  else if (kind !== 'custom') { const r = prRange(kind, ymd(new Date())); $('#from').value = r.from; $('#to').value = r.to; }
  makeReport();
}
const baseMakeReport = makeReport;
makeReport = async function () {
  if (!$('#from').value && !$('#to').value && !$('#from').dataset.init) { $('#from').dataset.init = 1; const r = prRange('month', ymd(new Date())); $('#from').value = r.from; $('#to').value = r.to; }
  const type = $('#type').value;
  if (!['kpi', 'district', 'visits', 'overdue', 'sla'].includes(type)) return baseMakeReport();
  const no = ++reportNo, from = $('#from').value, to = $('#to').value, hide = $('#hide').checked; $('#rcase').hidden = true;
  if (!from || !to) { $('#report').innerHTML = 'เลือกช่วงเวลา'; return; }
  $('#report').innerHTML = 'กำลังจัดทำรายงาน...';
  const E = s => esc(String(s ?? '')), head = `<h2>${OFFICE}</h2><p>ช่วงเวลา ${thD(from)} – ${thD(to)} | จัดทำเมื่อ ${scDate(Date.now())}</p>`, q = qs({from, to});
  let h = '';
  if (type === 'kpi' || type === 'district') {
    const d = await api('present/data?' + q), m = prModel(d, {kind: 'custom', from, to, ref: from}), vm = new Map(d.visitsByDistrict.map(x => [x.d, x.visits]));
    if (type === 'district') h = '<h3>สถิติรายอำเภอ</h3>' + table(['อำเภอ', 'เคสรับใหม่', 'สัดส่วน', 'การเยี่ยม (ครั้ง)'], d.byDistrict.map(x => [E(x.d), x.cases, d.kpi.cases ? (x.cases * 100 / d.kpi.cases).toFixed(1) + '%' : '-', vm.get(x.d) || 0]));
    else h = '<h3>ตัวชี้วัดผลการดำเนินงาน</h3>' + table(['ตัวชี้วัด', 'ช่วงนี้', 'ช่วงก่อนหน้า (ความยาวเท่ากัน)', 'เปลี่ยนแปลง'], m.tiles.map(([n, v, dl], i) => [n, v, d.prev[['cases', 'visits', 'visited', 'closed', 'urgent', 'workers'][i]], dl == null ? '-' : (dl > 0 ? '+' : '') + dl + '%']))
      + table(['ระยะเวลาเฉลี่ย', 'ค่า'], m.times.map(([n, v]) => [n, fmtH(v)])) + '<h3>แยกตามอำเภอ</h3>' + table(['อำเภอ', 'เคสรับใหม่', 'การเยี่ยม'], d.byDistrict.map(x => [E(x.d), x.cases, vm.get(x.d) || 0]))
      + '<h3>สถานะเคสที่รับในช่วงนี้</h3>' + table(['สถานะ', 'จำนวน'], d.byStatus.map(x => [E(x.s), x.n])) + '<h3>ประเภทปัญหา (8 อันดับแรก)</h3>' + table(['ประเภท', 'จำนวน'], d.byProblem.map(x => [E(x.s), x.n]))
      + '<h3>แหล่งข้อมูล</h3>' + table(['แหล่งข้อมูล', 'จำนวน'], d.bySource.map(x => [E(x.s), x.n]))
      + (hide ? '' : '<h3>ผู้ปฏิบัติงานที่เยี่ยมสูงสุด</h3>' + table(['ชื่อ', 'รหัส', 'ครั้งที่เยี่ยม', 'จำนวนเคส'], d.top.map(x => [E(x.name), E(x.code), x.visits, x.cases])));
  } else if (type === 'visits') {
    const r = await api('report2?' + qs({type, from, to, detail: hide ? '' : 1}));
    h = `<h3>บันทึกการเยี่ยมบ้าน ${r.rows.length.toLocaleString('th-TH')} ครั้ง</h3>${r.truncated ? '<p><b>แสดง 5,000 ครั้งแรก ให้แบ่งช่วงเวลา</b></p>' : ''}`
      + table(['วันที่', 'เลขเคส', 'อำเภอ/ตำบล', ...(hide ? [] : ['ผู้บันทึก']), 'รูป', ...(hide ? [] : ['สรุป'])], r.rows.map(x => [scDate(x.at), E(x.code), `อ.${E(x.district || '-')} ${E(x.area)}`, ...(hide ? [] : [E(`${x.ucode} ${x.name}`)]), x.photos, ...(hide ? [] : [E(x.detail)])]));
  } else if (type === 'overdue') {
    const r = await api('report2?' + qs({type})), T = (t, o, col) => `<h3>${t} (${o.total})</h3>` + table(['เลขเคส', 'ปัญหา', 'อำเภอ/ตำบล', col], o.rows.map(x => [E(x.code), E(x.problem), `อ.${E(x.district || '-')} ${E(x.area)}`, typeof x.at === 'number' ? scDate(x.at) : E(x.at)]));
    h = `<p>เกณฑ์: ค้างเกิน ${r.days} วัน</p>` + T('รอตรวจผลเกินกำหนด', r.waitReview, 'เยี่ยมล่าสุด') + T('นัดติดตามเลยกำหนด', r.followLate, 'วันนัดติดตาม') + T('มอบหมายแล้วแต่ยังไม่มีการเยี่ยม', r.notVisited, 'วันที่มอบหมาย') + T('เคสด่วนที่ยังไม่ได้มอบหมาย', r.urgentWaiting, 'วันที่รับเรื่อง');
  } else {
    const r = await api('report2?' + qs({type, from, to})), pc = (a, p) => { a = a.filter(x => x != null && x >= 0).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : null; };
    const st = arr => { const a = arr.filter(x => x != null && x >= 0).sort((x, y) => x - y); return [a.length, fmtH(a.length ? a.reduce((s, x) => s + x, 0) / a.length : null), fmtH(pc(a, .5)), fmtH(pc(a, .9)), a.length ? Math.round(a.filter(x => x <= 24).length * 100 / a.length) + '%' : '-', a.length ? Math.round(a.filter(x => x <= 72).length * 100 / a.length) + '%' : '-']; };
    const H = ['ตัวชี้วัด', 'จำนวนเคส', 'เฉลี่ย', 'มัธยฐาน', '90% เสร็จภายใน', 'ภายใน 24 ชม.', 'ภายใน 72 ชม.'];
    h = '<h3>ระยะเวลาดำเนินการ (เคสที่รับในช่วงนี้)</h3>' + table(H, [['รับเรื่อง → มอบหมาย', ...st(r.rows.map(x => x.a))], ['รับเรื่อง → เยี่ยมครั้งแรก', ...st(r.rows.map(x => x.f))]]);
    const by = {}; r.rows.forEach(x => (by[x.d] ||= []).push(x)); h += '<h3>แยกอำเภอ (รับเรื่อง → เยี่ยมครั้งแรก)</h3>' + table(['อำเภอ', ...H.slice(1)], Object.entries(by).map(([d, rows]) => [E(d), ...st(rows.map(x => x.f))]));
  }
  if (no === reportNo && $('#report')) $('#report').innerHTML = head + h;
};
async function toExcel() {
  await loadXlsx(); const wb = XLSX.utils.book_new(), used = new Set();
  document.querySelectorAll('#report table').forEach((t, i) => {
    let n = ((t.previousElementSibling?.tagName === 'H3' ? t.previousElementSibling.textContent : `ตาราง ${i + 1}`).replace(/[\\/?*\[\]:]/g, '') || 'ตาราง').slice(0, 28), k = n, c = 2; while (used.has(k)) k = n.slice(0, 25) + ' ' + c++; used.add(k);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.table_to_sheet(t), k);
  });
  if (!used.size) return alert('ไม่มีตารางให้ส่งออก'); XLSX.writeFile(wb, `รายงาน-${$('#type').value}-${ymd(new Date())}.xlsx`);
}

// ---------- รายงานนำเสนอ ----------
const vbar = (labels, series, colors) => {
  const W = 800, H = 300, max = Math.max(1, ...series.flatMap(s => s.values)), n = labels.length, gw = (W - 60) / Math.max(1, n), bw = Math.max(2, gw * .8 / series.length); let g = `<line x1="40" y1="${H - 30}" x2="${W - 10}" y2="${H - 30}" stroke="#999"/>`;
  series.forEach((s, si) => s.values.forEach((v, i) => { const h = (H - 60) * v / max; g += `<rect x="${45 + i * gw + si * bw}" y="${H - 30 - h}" width="${bw}" height="${h}" fill="${colors[si]}"/>`; }));
  const step = Math.ceil(n / 12); labels.forEach((l, i) => { if (i % step === 0) g += `<text x="${45 + i * gw + gw / 2}" y="${H - 10}" font-size="14" text-anchor="middle" fill="#555">${esc(l)}</text>`; });
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:100%"><text x="4" y="18" font-size="14" fill="#555">${max}</text>${g}</svg>`;
};
const hbar = (labels, values, color) => {
  const max = Math.max(1, ...values), rh = 28; let g = '';
  labels.forEach((l, i) => { const w = 300 * values[i] / max; g += `<text x="0" y="${i * rh + 18}" font-size="15" fill="#333">${esc(String(l).slice(0, 22))}</text><rect x="170" y="${i * rh + 4}" width="${w}" height="18" fill="${color}"/><text x="${175 + w}" y="${i * rh + 18}" font-size="15" fill="#333">${values[i]}</text>`; });
  return `<svg viewBox="0 0 560 ${Math.max(labels.length * rh, 30)}" style="width:100%">${g}</svg>`;
};
function prSlides(m, photos) {
  const S = (inner, cls = '') => `<section class="sl ${cls}">${inner}</section>`, H = t => `<div class="slh">${esc(t)}</div>`, arrow = d => d == null ? '' : d > 0 ? `<span style="color:#15803d">▲ ${d}%</span>` : d < 0 ? `<span style="color:#d50000">▼ ${-d}%</span>` : '–';
  const sl = [S(`<div class="cov"><div style="font-size:calc(var(--u)*2.2)">${esc(m.office)}</div><h1>${esc(m.title)}</h1><div style="font-size:calc(var(--u)*3)">${esc(m.period)}</div><div style="margin-top:calc(var(--u)*3);font-size:calc(var(--u)*1.6)">Smart APM Connect | จัดทำเมื่อ ${scDate(Date.now())}</div></div>`, 'cover')];
  sl.push(S(H('ผลการดำเนินงานโดยรวม') + `<div class="tl">${m.tiles.map(([n, v, d]) => `<div class="tc"><b>${v.toLocaleString('th-TH')}</b><span>${esc(n)}</span><small>เทียบช่วงก่อนหน้า ${arrow(d)}</small></div>`).join('')}</div>`
    + `<div class="tm">${m.times.map(([n, v]) => `<span>${esc(n)}: <b>${fmtH(v)}</b></span>`).join('')}</div>`));
  sl.push(S(H('แนวโน้มเคสรับใหม่และการเยี่ยมบ้าน') + `<div class="ch">${vbar(m.trend.labels, [{values: m.trend.cases}, {values: m.trend.visits}], ['#c2185b', '#f48fb1'])}</div><div class="tm"><span style="color:#c2185b">■ เคสรับใหม่</span><span style="color:#f48fb1">■ การเยี่ยมบ้าน</span></div>`));
  sl.push(S(H('เคสและการเยี่ยมแยกตามอำเภอ') + `<div class="c2"><div><h4>เคสรับใหม่</h4>${hbar(m.district.labels, m.district.cases, '#c2185b')}</div><div><h4>การเยี่ยมบ้าน (ครั้ง)</h4>${hbar(m.district.labels, m.district.visits, '#f48fb1')}</div></div>`));
  sl.push(S(H('สถานะเคสและประเภทปัญหา') + `<div class="c2"><div><h4>สถานะเคสที่รับ</h4>${hbar(m.status.labels, m.status.values, '#c2185b')}</div><div><h4>ประเภทปัญหา</h4>${hbar(m.problems.labels, m.problems.values, '#f48fb1')}</div></div>`));
  sl.push(S(H('แหล่งที่มาของเคส') + `<div class="c2"><div>${hbar(m.sources.labels, m.sources.values, '#c2185b')}</div></div>`));
  if (m.top) sl.push(S(H('ผู้ปฏิบัติงานที่ลงพื้นที่สูงสุด') + `<table class="st">${['ชื่อ|ครั้งที่เยี่ยม|จำนวนเคส'].map(h => `<tr>${h.split('|').map(x => `<th>${x}</th>`).join('')}</tr>`).join('')}${m.top.map(x => `<tr><td>${esc(x.name)}</td><td>${x.visits}</td><td>${x.cases}</td></tr>`).join('')}</table>`));
  for (let i = 0; i < photos.length; i += 4) sl.push(S(H('ภาพการลงพื้นที่') + `<div class="ph4">${photos.slice(i, i + 4).map(p => `<figure><img src="${p.url}" alt=""><figcaption>${esc(p.caption)}</figcaption></figure>`).join('')}</div>`));
  if (m.notes) sl.push(S(H('ปัญหา อุปสรรค และข้อเสนอแนะ') + `<div class="nt">${esc(m.notes)}</div>`));
  sl.push(S(`<div class="cov"><h1>ขอบคุณ</h1><div style="font-size:calc(var(--u)*2.2)">${esc(m.office)}</div></div>`, 'cover'));
  return sl;
}
document.head.insertAdjacentHTML('beforeend', `<style>#prshow{position:fixed;inset:0;z-index:6500;background:#2a1822;display:flex;flex-direction:column;align-items:center;justify-content:center}
.sl{--u:min(1vw,1.7778vh);width:calc(var(--u)*96);aspect-ratio:16/9;background:#fff5f8;color:#3d1426;position:relative;overflow:hidden;display:none;font-size:calc(var(--u)*1.8)}.sl.on{display:block}
.slh{background:#c2185b;color:#fff;padding:calc(var(--u)*1.2) calc(var(--u)*3);font-size:calc(var(--u)*3);font-weight:600}.sl.cover{background:linear-gradient(135deg,#c2185b,#f06292);color:#fff}
.cov{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:0 8%}.cov h1{font-size:calc(var(--u)*5.5);margin:calc(var(--u)*2) 0}
.tl{display:grid;grid-template-columns:repeat(3,1fr);gap:calc(var(--u)*1.5);padding:calc(var(--u)*2.5) calc(var(--u)*3)}.tc{background:#fff;border:2px solid #f6cbd9;border-radius:calc(var(--u)*1.2);padding:calc(var(--u)*1.2);text-align:center}
.tc b{display:block;font-size:calc(var(--u)*5);color:#c2185b}.tc span{display:block;font-size:calc(var(--u)*1.9)}.tc small{font-size:calc(var(--u)*1.4)}.tm{display:flex;gap:calc(var(--u)*4);justify-content:center;font-size:calc(var(--u)*2)}
.ch{height:62%;padding:calc(var(--u)*2) calc(var(--u)*3)}.c2{display:flex;gap:calc(var(--u)*3);padding:calc(var(--u)*2) calc(var(--u)*3)}.c2>div{flex:1}.c2 h4{margin:0 0 6px;font-size:calc(var(--u)*2)}
.ph4{display:grid;grid-template-columns:1fr 1fr;gap:calc(var(--u)*1.2);padding:calc(var(--u)*1.5) calc(var(--u)*3)}.ph4 figure{margin:0;background:#fff;border-radius:calc(var(--u)*.8);overflow:hidden;border:1px solid #f6cbd9}
.ph4 img{width:100%;height:calc(var(--u)*17);object-fit:cover;display:block}.ph4 figcaption{font-size:calc(var(--u)*1.3);padding:calc(var(--u)*.5) calc(var(--u)*1)}
.nt{padding:calc(var(--u)*3);font-size:calc(var(--u)*2.2);white-space:pre-wrap}.st{margin:calc(var(--u)*3);width:calc(100% - var(--u)*6);border-collapse:collapse;font-size:calc(var(--u)*2)}.st td,.st th{border:1px solid #c98ba3;padding:calc(var(--u)*.6)}
#prbar{position:fixed;bottom:10px;left:0;right:0;display:flex;gap:10px;justify-content:center;align-items:center;color:#fff}#prbar button{width:auto;padding:6px 18px;margin:0}
@media print{body.psl>*:not(#prshow){display:none!important}#prshow{position:static!important;display:block!important;background:#fff}#prbar{display:none!important}@page{size:landscape;margin:0}
.sl{--u:1vw;display:block!important;width:100vw;page-break-after:always;break-after:page}}</style>`);
let prData = null, prIdx = 0, prCur = null;
function prView() {
  tab = 'present'; layer.clearLayers(); $('#map').hidden = true;
  $('#view').innerHTML = card(`<h3>🎞 รายงานนำเสนอ</h3><select id="prk"><option value="week">รายสัปดาห์</option><option value="month" selected>รายเดือน</option><option value="year">รายปี</option><option value="fy">ปีงบประมาณ</option><option value="custom">กำหนดเอง</option></select>
    <label>วันที่อ้างอิง (ระบบหาสัปดาห์/เดือน/ปีที่ครอบคลุมวันนี้)<input type="date" id="prd" value="${ymd(new Date())}"></label>
    <div class="two"><label>กำหนดเอง ตั้งแต่<input type="date" id="prf"></label><label>ถึง<input type="date" id="prt"></label></div>
    <input id="prtitle" placeholder="ชื่อรายงาน (เว้นว่างใช้ชื่ออัตโนมัติ)"><label><input type="checkbox" id="prnames">แสดงชื่อผู้ปฏิบัติงานที่ลงพื้นที่สูงสุด</label>${btn('ดึงข้อมูลและเลือกรูป', 'prLoad()')}`) + '<div id="prsel"></div>';
}
async function prLoad() {
  const o = {kind: $('#prk').value, ref: $('#prd').value, from: $('#prf').value, to: $('#prt').value};
  if (o.kind === 'custom' && (!o.from || !o.to)) return alert('ระบุช่วงวันที่');
  const r = prRange(o.kind, o.ref, o.from, o.to); $('#prsel').innerHTML = card('กำลังดึงข้อมูล...');
  const d = await api('present/data?' + qs({from: r.from, to: r.to}));
  prData = {d, o: {...o, title: $('#prtitle').value.trim(), names: $('#prnames').checked}};
  $('#prsel').innerHTML = card(`<h3>${esc(r.label)}</h3><p>เคสรับใหม่ ${d.kpi.cases} | เยี่ยม ${d.kpi.visits} ครั้ง | มีรูปให้เลือก ${d.photos.length} รูป</p>
    <p><small>⚠ รูปอาจเห็นใบหน้าหรือบ้านของผู้รับบริการ เลือกเฉพาะรูปที่ได้รับอนุญาตให้นำเสนอ หลีกเลี่ยงรูปที่เห็นหน้าชัดเจน</small></p>
    <div id="prgrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:6px">${d.photos.map((p, i) => `<label style="font-size:.7rem"><img data-n="${esc(p.name)}" style="width:100%;height:80px;object-fit:cover;border-radius:6px" alt=""><br>
      <input type="checkbox" class="prp" value="${i}" ${i < 12 ? 'checked' : ''}> ${esc(p.district || '-')}</label>`).join('') || 'ไม่มีรูปในช่วงนี้'}</div>`)
    + card(`<label>ปัญหา อุปสรรค และข้อเสนอแนะ (ใส่หรือไม่ใส่ก็ได้)<textarea id="prnote" rows="4"></textarea></label><div class="two">${btn('แสดงสไลด์', 'prShow()')}${btn('ดาวน์โหลด PowerPoint', 'prPptx(this)', 'alt')}${btn('พิมพ์ / PDF', 'prPrint()', 'alt')}</div>`);
  loadImgs($('#prgrid'));
}
async function prPhotos(asData) {
  const sel = [...document.querySelectorAll('.prp:checked')].map(e => prData.d.photos[+e.value]), out = [];
  for (const p of sel) {
    const r = await fetch('/api/photos/' + p.name, {headers: {Authorization: token}}); if (!r.ok) continue; const b = await r.blob();
    out.push({url: asData ? await new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); }) : URL.createObjectURL(b),
      caption: `${scDate(p.at)} | อ.${p.district || '-'} ${p.area || ''} | ${p.code}${prData.o.names ? ' | ' + p.by : ''}`});
  }
  return out;
}
const prModelNow = () => prModel(prData.d, {...prData.o, notes: $('#prnote').value});
async function prShow() {
  const photos = await prPhotos(false), m = prModelNow(); prCur = prSlides(m, photos); prIdx = 0;
  document.body.classList.add('psl');
  document.body.insertAdjacentHTML('beforeend', `<div id="prshow">${prCur.join('')}<div id="prbar"><button type="button" onclick="prGo(-1)">‹</button><span id="prn"></span><button type="button" onclick="prGo(1)">›</button><button type="button" class="alt" onclick="document.getElementById('prshow').requestFullscreen?.()">เต็มจอ</button><button type="button" class="alt" onclick="window.print()">พิมพ์/PDF</button><button type="button" class="alt" onclick="prClose()">ปิด</button></div></div>`);
  prGo(0);
}
function prGo(n) { prIdx = Math.max(0, Math.min(prCur.length - 1, prIdx + n)); document.querySelectorAll('#prshow .sl').forEach((s, i) => s.classList.toggle('on', i === prIdx)); $('#prn').textContent = `${prIdx + 1} / ${prCur.length}`; }
function prClose() { $('#prshow')?.remove(); document.body.classList.remove('psl'); if (document.fullscreenElement) document.exitFullscreen(); }
async function prPrint() { await prShow(); setTimeout(() => window.print(), 300); }
addEventListener('keydown', e => { if (!$('#prshow')) return; if (e.key === 'ArrowRight' || e.key === ' ') prGo(1); else if (e.key === 'ArrowLeft') prGo(-1); else if (e.key === 'Escape') prClose(); });
const prScript = src => window.PptxGenJS ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('โหลดตัวสร้าง PowerPoint ไม่ได้ (ต้องต่ออินเทอร์เน็ต)')); document.head.append(s); });
async function prPptx(b) {
  b.disabled = true; const t0 = b.textContent; b.textContent = 'กำลังสร้างไฟล์...';
  try {
    await prScript('https://cdnjs.cloudflare.com/ajax/libs/pptxgenjs/3.12.0/pptxgen.bundle.js');
    const m = prModelNow(), photos = await prPhotos(true), p = new PptxGenJS(), F = 'Tahoma', PK = 'C2185B'; p.layout = 'LAYOUT_16x9';
    const base = t => { const s = p.addSlide(); s.background = {color: 'FFF5F8'}; s.addShape(p.ShapeType.rect, {x: 0, y: 0, w: 10, h: .85, fill: {color: PK}, line: {color: PK}});
      s.addText(t, {x: .4, y: .1, w: 9.2, h: .65, fontFace: F, fontSize: 24, bold: true, color: 'FFFFFF'}); s.addText(`${m.office} | ${m.period}`, {x: .4, y: 5.2, w: 9.2, h: .3, fontFace: F, fontSize: 9, color: '8A4A62'}); return s; };
    const chart = (s, type, data, o) => data[0].labels.length && s.addChart(p.charts.BAR, data, {barDir: type, chartColors: ['C2185B', 'F48FB1'], catAxisLabelFontFace: F, valAxisLabelFontFace: F, catAxisLabelFontSize: 10, valAxisLabelFontSize: 10, dataLabelFontSize: 9, ...o});
    let s = p.addSlide(); s.background = {color: PK};
    s.addText(m.office, {x: .5, y: 1.2, w: 9, h: .5, fontFace: F, fontSize: 16, color: 'FFFFFF', align: 'center'}); s.addText(m.title, {x: .5, y: 1.8, w: 9, h: 1.2, fontFace: F, fontSize: 36, bold: true, color: 'FFFFFF', align: 'center'});
    s.addText(m.period, {x: .5, y: 3.2, w: 9, h: .6, fontFace: F, fontSize: 22, color: 'FFFFFF', align: 'center'});
    s = base('ผลการดำเนินงานโดยรวม');
    m.tiles.forEach(([n, v, d], i) => { const x = .5 + (i % 3) * 3.05, y = 1.1 + Math.floor(i / 3) * 1.7; s.addShape(p.ShapeType.roundRect, {x, y, w: 2.85, h: 1.5, fill: {color: 'FFFFFF'}, line: {color: 'F6CBD9'}, rectRadius: .1});
      s.addText(String(v), {x, y: y + .1, w: 2.85, h: .7, fontFace: F, fontSize: 32, bold: true, color: PK, align: 'center'}); s.addText(n, {x, y: y + .8, w: 2.85, h: .35, fontFace: F, fontSize: 12, align: 'center', color: '3D1426'});
      s.addText(d == null ? '' : `เทียบช่วงก่อนหน้า ${d > 0 ? '+' : ''}${d}%`, {x, y: y + 1.1, w: 2.85, h: .3, fontFace: F, fontSize: 9, align: 'center', color: d >= 0 ? '15803D' : 'D50000'}); });
    s.addText(m.times.map(([n, v]) => `${n}: ${fmtH(v)}`).join('     '), {x: .5, y: 4.6, w: 9, h: .4, fontFace: F, fontSize: 12, align: 'center', color: '3D1426'});
    s = base('แนวโน้มเคสรับใหม่และการเยี่ยมบ้าน'); chart(s, 'col', [{name: 'เคสรับใหม่', labels: m.trend.labels, values: m.trend.cases}, {name: 'การเยี่ยมบ้าน', labels: m.trend.labels, values: m.trend.visits}], {x: .5, y: 1, w: 9, h: 4.1, showLegend: true, legendPos: 'b', legendFontFace: F});
    s = base('เคสและการเยี่ยมแยกตามอำเภอ'); chart(s, 'bar', [{name: 'เคสรับใหม่', labels: m.district.labels, values: m.district.cases}, {name: 'การเยี่ยมบ้าน', labels: m.district.labels, values: m.district.visits}], {x: .5, y: 1, w: 9, h: 4.1, showLegend: true, legendPos: 'b', legendFontFace: F, showValue: true});
    s = base('สถานะเคสและประเภทปัญหา');
    chart(s, 'bar', [{name: 'สถานะ', labels: m.status.labels, values: m.status.values}], {x: .3, y: 1, w: 4.6, h: 4, showValue: true, chartColors: ['C2185B'], showTitle: true, title: 'สถานะเคสที่รับ', titleFontFace: F, titleFontSize: 12});
    chart(s, 'bar', [{name: 'ปัญหา', labels: m.problems.labels, values: m.problems.values}], {x: 5.1, y: 1, w: 4.6, h: 4, showValue: true, chartColors: ['F48FB1'], showTitle: true, title: 'ประเภทปัญหา', titleFontFace: F, titleFontSize: 12});
    s = base('แหล่งที่มาของเคส'); chart(s, 'bar', [{name: 'แหล่งข้อมูล', labels: m.sources.labels, values: m.sources.values}], {x: 1, y: 1, w: 8, h: 4, showValue: true, chartColors: ['C2185B']});
    if (m.top) { s = base('ผู้ปฏิบัติงานที่ลงพื้นที่สูงสุด'); s.addTable([[{text: 'ชื่อ', options: {bold: true}}, {text: 'ครั้งที่เยี่ยม', options: {bold: true}}, {text: 'จำนวนเคส', options: {bold: true}}], ...m.top.map(x => [x.name, String(x.visits), String(x.cases)])], {x: .8, y: 1.1, w: 8.4, fontFace: F, fontSize: 13, border: {type: 'solid', color: 'C98BA3', pt: 1}}); }
    for (let i = 0; i < photos.length; i += 4) { s = base('ภาพการลงพื้นที่');
      photos.slice(i, i + 4).forEach((ph, k) => { const x = .4 + (k % 2) * 4.7, y = 1 + Math.floor(k / 2) * 2.1; s.addImage({data: ph.url.replace(/^data:/, ''), x, y, w: 4.5, h: 1.75, sizing: {type: 'cover', w: 4.5, h: 1.75}});
        s.addText(ph.caption, {x, y: y + 1.75, w: 4.5, h: .3, fontFace: F, fontSize: 8, color: '3D1426'}); }); }
    if (m.notes) { s = base('ปัญหา อุปสรรค และข้อเสนอแนะ'); s.addText(m.notes, {x: .6, y: 1.1, w: 8.8, h: 3.9, fontFace: F, fontSize: 16, valign: 'top', color: '3D1426'}); }
    s = p.addSlide(); s.background = {color: PK}; s.addText('ขอบคุณ', {x: .5, y: 1.8, w: 9, h: 1.2, fontFace: F, fontSize: 44, bold: true, color: 'FFFFFF', align: 'center'}); s.addText(m.office, {x: .5, y: 3.1, w: 9, h: .5, fontFace: F, fontSize: 16, color: 'FFFFFF', align: 'center'});
    await p.writeFile({fileName: `รายงานนำเสนอ ${m.period}.pptx`});
  } catch (e) { alert('สร้างไฟล์ไม่สำเร็จ: ' + e.message); } finally { b.disabled = false; b.textContent = t0; }
}
const goR2 = go;
go = async t => { await goR2(t); if (t === 'present') prView(); };
