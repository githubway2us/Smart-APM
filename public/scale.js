// รองรับเคสจำนวนมาก: แบ่งหน้า/ค้นหาจากเซิร์ฟเวอร์ + สรุปคำสั่ง พิมพ์ และส่งออก Excel
const qs = o => Object.entries(o).filter(([, v]) => v !== '' && v != null && v !== false).map(([k, v]) => `${k}=${encodeURIComponent(v === true ? 1 : v)}`).join('&');
const scDate = t => t ? new Date(t).toLocaleString('th-TH', {dateStyle: 'medium', timeStyle: 'short'}) : '-';
const scPager = (page, total, n, prev, next) => `<div class="two">${btn('ก่อนหน้า', prev, 'alt')}<span>${page + 1}/${Math.max(1, Math.ceil(total / n))} (${total.toLocaleString('th-TH')} รายการ)</span>${btn('ถัดไป', next, 'alt')}</div>`;
const SC_STATUS = ['รอมอบหมาย', 'รออนุมัติ', 'ส่งกลับแก้ไข', 'มอบหมายแล้ว', 'นัดหมายแล้ว', 'รอตรวจผล', 'ปิดเคส'];

// ---------- งาน (เจ้าหน้าที่): ค้นหาและแบ่งหน้าที่เซิร์ฟเวอร์ ----------
let shownTotal = 0, rfTimer, rfSeq = 0;
jobs = async function () {
  tab = 'jobs'; layer.clearLayers(); $('#map').hidden = true; picks.clear(); page = 0; J = {plans: []}; shown = []; shownTotal = 0;
  $('#view').innerHTML = card(`<div class="two">${btn('สร้างแผน', "mode('new')")}${btn('ติดตามแผน', "mode('plan')", 'alt')}</div>
    ${distSelect('', 'id="fd" onchange="refilter()"', 'ทุกอำเภอ', '')}<select id="fs" onchange="refilter()"></select>
    <label><input type="checkbox" id="fu" onchange="refilter()">เฉพาะเคสด่วน</label>
    <input id="fq" type="search" placeholder="ค้นหาเลขเคส ปัญหา ตำบล ชื่อผู้ยื่น" oninput="refilterSoon()">
    <input id="fw" type="search" placeholder="ผู้ปฏิบัติงาน (ชื่อ/รหัส) ใช้ในโหมดติดตามแผน" oninput="refilterSoon()">
    ${btn('สรุปคำสั่ง / พิมพ์ / Excel', 'orderPanel()', 'alt')}`) + '<div id="bulk"></div><div id="rows"></div>';
  mode(jm);
};
const refilterSoon = () => { clearTimeout(rfTimer); rfTimer = setTimeout(refilter, 350); };
const curFilters = () => ({status: $('#fs').value, district: $('#fd').value, urgent: $('#fu')?.checked, q: $('#fq').value.trim(), uq: jm === 'plan' ? ($('#fw')?.value.trim() || '') : ''});
refilter = async function () { picks.clear(); page = 0; await fetchRows(); };
async function fetchRows() {
  const seq = ++rfSeq, r = await api((jm === 'new' ? 'cases/search?' : 'plans/search?') + qs({...curFilters(), page, size: 50}));
  if (seq !== rfSeq) return;
  shown = r.rows; shownTotal = r.total;
  J.plans = jm === 'new' ? r.rows.filter(c => c.ret).map(c => ({id: c.ret.id, case_id: c.id, status: 'ส่งกลับแก้ไข', note: c.ret.note, detail: c.ret.detail, team: c.ret.team})) : r.rows;
  const d = $('#fd').value; if ($('#td') && d) $('#td').value = d;
  loadTeamSoon(); draw();
}
draw = function () {
  const head = me.role === 'head', canPick = jm === 'new' || (head && $('#fs').value === 'รออนุมัติ');
  document.querySelectorAll('.cnt').forEach(e => e.textContent = picks.size);
  $('#rows').innerHTML = card(`<b>${shownTotal.toLocaleString('th-TH')} รายการ</b>` + shown.map((x, idx) => {
    const chk = canPick ? `<input type="checkbox" ${picks.has(x.id) ? 'checked' : ''} onchange="pick(${x.id},this.checked)">` : '';
    if (jm === 'new') return `<div class="row">${chk}<details style="flex:1"><summary>${x.status === 'ส่งกลับแก้ไข' ? '<b style="color:#d50000">↩ ส่งกลับแก้ไข</b> ' : ''}${x.urgent ? '<b>ด่วน</b> ' : ''}${esc(x.code)} ${esc(x.problem)}
      <br><small>อ.${esc(x.district || '-')} ${esc(x.area)} | รับเรื่อง ${scDate(x.at)}</small></summary><div>${esc(x.detail)}</div>${retBlock(x)}
      ${btn('ประวัติ', `showHistory(${x.id},'j${x.id}')`, 'alt')}<div id="j${x.id}"></div></details></div>`;
    const names = x.team.map(t => t.name);
    let a = btn('🔍 พิจารณา / ดูรายละเอียดเคสทั้งหมด', `reviewOpen(${idx})`) + btn('ประวัติ', `showHistory(${x.case_id},'j${x.id}')`, 'alt');
    if (head && x.status === 'รออนุมัติ') a += btn('ส่งกลับ', `act(${x.id},'reject','note','เหตุผล')`, 'alt');
    if (head && x.status === 'รอตรวจผล') a += btn('ปิดเคส', `act(${x.id},'close')`) + btn('ติดตามต่อ', `act(${x.id},'follow','next_date','วันนัด (ปปปป-ดด-วว)')`, 'alt');
    return `<div class="row">${chk}<details style="flex:1"><summary>${x.urgent ? '<b>ด่วน</b> ' : ''}${esc(x.case_code)} ${esc(x.problem)}<br><small>${esc(x.status)} | อ.${esc(x.district || '-')} | ทีม: ${esc(names.slice(0, 2).join(', '))}${names.length > 2 ? ` +${names.length - 2}` : ''}</small></summary>
      <div style="white-space:pre-wrap">${esc(x.detail)}</div>${x.note ? `<div>หมายเหตุ: ${esc(x.note)}</div>` : ''}${x.appoint ? `<div>นัด: ${esc(x.appoint)}</div>` : ''}
      <div>ทีม: ${x.team.map(t => esc(`${t.name} ${t.phone || ''}`)).join(', ')}</div>${a}<div id="j${x.id}"></div></details></div>`;
  }).join('') + scPager(page, shownTotal, 50, 'turn(-1)', 'turn(1)'));
};
turn = n => { page = Math.max(0, Math.min(Math.ceil(shownTotal / 50) - 1, page + n)); fetchRows(); };
pickAll = async function () {
  const r = await api((jm === 'new' ? 'cases/ids?' : 'plans/ids?') + qs(curFilters()));
  r.ids.forEach(id => picks.add(id));
  if (r.total > r.ids.length) alert(`ตรงเงื่อนไข ${r.total.toLocaleString('th-TH')} รายการ เลือกได้ครั้งละ ${r.ids.length.toLocaleString('th-TH')} เมื่อดำเนินการแล้วให้เลือกชุดถัดไป`);
  draw(); loadTeamSoon();
};
act = async function (id, action, key, q) {
  const body = {action}; if (key && !(body[key] = prompt(q))) return;
  await api('plans/' + id, body); tab === 'jobs' && staff ? fetchRows() : go('jobs');
};

// ---------- ภาพรวมเจ้าหน้าที่ (มือถือ) ----------
async function staffHome() {
  const [st, on] = await Promise.all([api('stats'), api('online')]), c = st.cases, n = k => (c[k] || 0).toLocaleString('th-TH');
  const T = [['เคสที่เปิดอยู่', st.open], ['เร่งด่วน', st.urgentOpen], ['รอมอบหมาย', (c['รอมอบหมาย'] || 0) + (c['ส่งกลับแก้ไข'] || 0)], ['รออนุมัติ', c['รออนุมัติ'] || 0],
    ['กำลังดำเนินการ', (c['มอบหมายแล้ว'] || 0) + (c['นัดหมายแล้ว'] || 0)], ['รอตรวจผล', c['รอตรวจผล'] || 0], ['ปิดเคสแล้ว', c['ปิดเคส'] || 0], ['ยังไม่มีพิกัด', st.noXY]];
  $('#view').innerHTML = card(`<h3>ภาพรวมเคส ทั้งหมด ${st.total.toLocaleString('th-TH')} เคส</h3><div style="display:flex;flex-wrap:wrap;gap:8px">${T.map(([t, v]) => `<div class="tile2"><b>${v.toLocaleString('th-TH')}</b><small>${t}</small></div>`).join('')}</div>
    <div class="two">${btn('Dashboard', "go('board')")}${btn('มอบหมายงาน', "go('jobs')", 'alt')}</div>`)
    + card(`<h3>เคสที่เปิดอยู่แยกอำเภอ</h3>` + st.byDistrict.map(d => `<div class="row"><span style="flex:1">${esc(d.d)}</span><b>${d.n.toLocaleString('th-TH')}</b></div>`).join(''))
    + card(`<h3>ผู้ปฏิบัติงานที่สแตนด์บาย ${on.length} คน (ออนไลน์ ${on.filter(u => u.online).length})</h3>` + on.sort((a, b) => b.online - a.online).slice(0, 15).map(u => `<div>${u.online ? '🟢' : '⚪'} ${esc(u.name)} ${ROLE[u.role]} อ.${esc(u.district || '-')}</div>`).join(''));
}

// ---------- Dashboard ----------
let bd = {status: '', district: '', q: '', urgent: false, page: 0, total: 0}, bdTimer, bdSeq = 0;
boardView = () => { bd.page = 0; return `<div id="bdtiles"></div>${distSelect(bd.district, 'id="bdd" onchange="bdSet()"', 'ทุกอำเภอ', '')}
  <label><input type="checkbox" id="bdu" ${bd.urgent ? 'checked' : ''} onchange="bdSet()">เฉพาะเคสด่วน</label>
  <input id="bdq" type="search" placeholder="ค้นหาเลขเคส ปัญหา ตำบล ชื่อผู้ยื่น" value="${esc(bd.q)}" oninput="clearTimeout(bdTimer);bdTimer=setTimeout(bdSet,350)"><div id="list"></div>`; };
drawBoard = () => bdLoad();
pickStatus = s => { bd.status = s; bd.page = 0; bdLoad(); };
function bdSet() { bd.district = $('#bdd').value; bd.urgent = $('#bdu').checked; bd.q = $('#bdq').value.trim(); bd.page = 0; bdLoad(); }
const bdTurn = n => { bd.page = Math.max(0, Math.min(Math.ceil(bd.total / 50) - 1, bd.page + n)); bdLoad(); };
async function bdLoad() {
  const seq = ++bdSeq, [st, r] = await Promise.all([api('stats'), api('cases/search?' + qs({...bd, page: bd.page, size: 50, total: ''}))]);
  if (seq !== bdSeq || !$('#list')) return;
  bd.total = r.total;
  $('#bdtiles').innerHTML = `<div class="tiles">${['', ...SC_STATUS].map(s => `<button type="button" class="alt ${bd.status === s ? 'on' : ''}" onclick="pickStatus('${s}')"><b>${(s ? st.cases[s] || 0 : st.total).toLocaleString('th-TH')}</b>${s || 'ทั้งหมด'}</button>`).join('')}</div>`;
  $('#list').innerHTML = r.rows.map(c => `<details class="card" ontoggle="bdOpen(this,${c.id})"><summary><b>${c.urgent ? 'ด่วน ' : ''}${esc(c.code)}</b> ${esc(c.problem)}<br>${esc(c.status)} | อ.${esc(c.district || '-')} ${esc(c.area)}</summary><div class="bdbody">กำลังโหลด...</div></details>`).join('')
    + scPager(bd.page, r.total, 50, 'bdTurn(-1)', 'bdTurn(1)');
}
async function bdOpen(el, id) {
  if (!el.open || el.dataset.loaded) return; el.dataset.loaded = 1;
  const {case: c, plans} = await api(`cases/${id}/full`);
  el.querySelector('.bdbody').innerHTML = `<p>แหล่งข้อมูล: ${esc(c.source)}<br>วันรับเรื่อง: ${scDate(c.at)}<br>ผู้ยื่น: ${esc(c.client_name || '-')} ${esc(c.client_phone)}<br>ที่อยู่: ${esc(c.address || '-')}<br>
    รายละเอียด: ${esc(c.detail || '-')}<br>ข้อมูลที่ต้องการ: ${esc(c.needs || '-')}<br>${c.lat != null ? `<a target="_blank" href="https://www.google.com/maps?q=${+c.lat},${+c.lng}">เปิดตำแหน่งบนแผนที่</a>`
    : `<input id="cc${c.id}" placeholder="วางพิกัด เช่น 13.679481, 100.248346"><button type="button" onclick="setCoords(${c.id})">บันทึกพิกัด</button>`}</p>
    <h3>แผนงาน</h3>${plans.map(p => `<div class="m"><b>${esc(p.code)}</b> ${esc(p.status)}<br>ข้อสั่งการ: ${esc(p.detail)}<br>ทีม: ${p.team.map(t => esc(`${t.code} ${t.name} ${t.phone || ''}`)).join(', ')}
    ${p.appoint ? '<br>นัด: ' + esc(p.appoint) : ''}${p.note ? '<br>หมายเหตุ: ' + esc(p.note) : ''}</div>`).join('') || 'ยังไม่ได้มอบหมาย'}<h3>ประวัติการเยี่ยม</h3><div id="b${c.id}">กำลังโหลด...</div>`;
  showHistory(c.id, 'b' + c.id);
}

// ---------- สรุปคำสั่ง พิมพ์ Excel ----------
const SC_DUE = /\n?กำหนดแล้วเสร็จ:\s*(\S+)\s*$/, scOrder = d => String(d || '').replace(SC_DUE, '').trim(), scDue = d => (String(d || '').match(SC_DUE) || [])[1] || '';
function sumModel(rows) {
  const st = {}, ds = {}, ord = new Map(), ppl = new Map(), cs = new Set();
  rows.forEach(r => {
    st[r.status] = (st[r.status] || 0) + 1; const d = r.district || 'ไม่ระบุ'; ds[d] = (ds[d] || 0) + 1; cs.add(r.case_code);
    const key = scOrder(r.detail) || '(ไม่มีข้อสั่งการ)', o = ord.get(key) || {text: key, n: 0, people: new Set(), due: new Set()};
    o.n++; if (scDue(r.detail)) o.due.add(scDue(r.detail)); r.team.forEach(t => o.people.add(t.code)); ord.set(key, o);
    (r.team.length ? r.team : [{code: '-', name: 'ไม่ระบุผู้รับผิดชอบ'}]).forEach(t => { const p = ppl.get(t.code) || {...t, rows: []}; p.rows.push(r); ppl.set(t.code, p); });
  });
  return {rows, n: rows.length, cases: cs.size, st, ds, orders: [...ord.values()].sort((a, b) => b.n - a.n), people: [...ppl.values()].sort((a, b) => a.name.localeCompare(b.name, 'th'))};
}
function sumHtml(m, o) {
  const T = (head, body) => `<table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${body.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</table>`;
  const H = ['ที่', 'เลขเคส', 'ปัญหา', 'พื้นที่', 'ข้อสั่งการ', 'กำหนดเสร็จ', 'นัด', 'สถานะ', ...(o.pii ? ['ผู้ยื่น', 'โทร', 'ที่อยู่'] : [])];
  const R = (rows, k0 = 0) => rows.map((r, i) => [k0 + i + 1, esc(r.case_code), esc(r.problem), `อ.${esc(r.district || '-')} ${esc(r.area)}`, esc(scOrder(r.detail)), esc(scDue(r.detail)), esc((r.appoint || '').replace('T', ' ')), esc(r.status),
    ...(o.pii ? [esc(r.client_name), esc(r.client_phone), esc(r.address)] : [])]);
  const sig = '<div class="sig">ผู้สั่งการ ............................ วันที่ ............ &nbsp;&nbsp; ผู้รับทราบ ............................ วันที่ ............</div>';
  let h = `<h2>สรุปคำสั่งงาน สำนักงานพัฒนาสังคมและความมั่นคงของมนุษย์จังหวัดนครปฐม</h2><p>จัดทำเมื่อ ${scDate(Date.now())} | ${m.n.toLocaleString('th-TH')} แผน | ${m.cases.toLocaleString('th-TH')} เคส | ผู้รับผิดชอบ ${m.people.length.toLocaleString('th-TH')} คน${o.truncated ? ' | <b>ข้อมูลเกิน 50,000 แผน แสดงเฉพาะส่วนแรก</b>' : ''}</p>
    <h3>สรุปตามสถานะ</h3>${T(['สถานะ', 'จำนวนแผน'], Object.entries(m.st).map(([k, v]) => [esc(k), v]))}
    <h3>สรุปตามอำเภอ</h3>${T(['อำเภอ', 'จำนวนแผน'], Object.entries(m.ds).sort((a, b) => b[1] - a[1]).map(([k, v]) => [esc(k), v]))}
    <h3>สรุปข้อสั่งการ</h3>${T(['ข้อสั่งการ', 'จำนวนแผน', 'ผู้ปฏิบัติงาน', 'กำหนดเสร็จ'], m.orders.slice(0, 100).map(x => [esc(x.text), x.n, x.people.size, esc([...x.due].join(', '))]))}`;
  if (o.group === 'person') h += m.people.map((p, i) => `<section class="pg"><h3>ใบสั่งงาน: ${esc(p.name)} ${esc(p.code)} ${esc(p.phone || '')}</h3>${T(H, R(p.rows))}${sig}</section>`).join('');
  else if (o.group === 'district') { const g = {}; m.rows.forEach(r => (g[r.district || 'ไม่ระบุ'] ||= []).push(r)); h += Object.entries(g).map(([d, rows]) => `<section class="pg"><h3>อำเภอ${esc(d)} (${rows.length} แผน)</h3>${T([...H.slice(0, 8), 'ผู้รับผิดชอบ', ...H.slice(8)], R(rows).map((r, i) => [...r.slice(0, 8), esc(rows[i].team.map(t => t.name).join(', ')), ...r.slice(8)]))}${sig}</section>`).join(''); }
  else h += `<section class="pg"><h3>รายการงานทั้งหมด</h3>${T([...H.slice(0, 8), 'ผู้รับผิดชอบ', ...H.slice(8)], R(m.rows).map((r, i) => [...r.slice(0, 8), esc(m.rows[i].team.map(t => t.name).join(', ')), ...r.slice(8)]))}${sig}</section>`;
  return h;
}
document.head.insertAdjacentHTML('beforeend', `<style>#sumprint{position:fixed;inset:0;z-index:6000;background:#fff;color:#111;overflow:auto;padding:16px}#sumprint input,#sumprint select{margin:2px}
#sumout table{border-collapse:collapse;width:100%;margin:6px 0}#sumout td,#sumout th{border:1px solid #666;padding:3px 5px;font-size:12px;text-align:left;vertical-align:top}.sig{margin:16px 0}
@media print{body.psum>*:not(#sumprint){display:none!important}#sumprint{position:static!important;overflow:visible!important;padding:0}.noprint{display:none!important}.pg{break-before:page}}</style>`);
function orderPanel() {
  const own = !staff, f = !own && tab === 'jobs' ? {status: jm === 'plan' ? $('#fs')?.value : '', district: $('#fd')?.value} : {};
  const sts = own ? ['มอบหมายแล้ว', 'นัดหมายแล้ว', 'รอตรวจผล'] : SC_STATUS.concat('แทนที่แล้ว');
  document.body.classList.add('psum');
  document.body.insertAdjacentHTML('beforeend', `<div id="sumprint"><div class="noprint"><h3>${own ? 'ใบงานของฉัน' : 'สรุปคำสั่งงาน'}</h3>
    <div class="two"><select id="sst"><option value="">ทุกสถานะ</option>${sts.map(s => `<option ${s === f.status ? 'selected' : ''}>${s}</option>`).join('')}</select>${distSelect(f.district || '', 'id="sdi"', 'ทุกอำเภอ', '')}</div>
    ${own ? '' : `<input id="suq" placeholder="ผู้ปฏิบัติงาน (ชื่อ/รหัส)"><div class="two"><label>สร้างแผนตั้งแต่<input type="date" id="sfr"></label><label>ถึง<input type="date" id="sto"></label></div>`}
    <select id="sgr"><option value="person">จัดกลุ่มรายบุคคล (ใบสั่งงานรายคน)</option><option value="district">จัดกลุ่มตามอำเภอ</option><option value="flat">รายการรวม</option></select>
    <label><input type="checkbox" id="spii">แสดงชื่อ เบอร์โทร ที่อยู่ผู้รับบริการ (เสี่ยงข้อมูลส่วนบุคคล ใช้เมื่อจำเป็น)</label>
    <div class="two">${btn('สร้างสรุป', 'sumBuild()')}${btn('พิมพ์ / PDF', 'window.print()', 'alt')}</div><div class="two">${btn('Excel', 'sumExcel()', 'alt')}${btn('Word', 'sumWord()', 'alt')}${btn('ปิด', 'sumClose()', 'alt')}</div></div><div id="sumout"></div></div>`);
  sumBuild();
}
let sumData = null;
async function sumBuild() {
  const g = id => $(id)?.value || '', pii = $('#spii').checked;
  $('#sumout').textContent = 'กำลังสร้างสรุป...';
  const r = await api('export/plans?' + qs({status: g('#sst'), district: g('#sdi'), uq: g('#suq'), from: g('#sfr'), to: g('#sto'), pii}));
  sumData = {m: sumModel(r.rows), o: {group: g('#sgr'), pii, truncated: r.truncated}};
  $('#sumout').innerHTML = r.rows.length ? sumHtml(sumData.m, sumData.o) : 'ไม่พบรายการตามเงื่อนไข';
}
function sumClose() { $('#sumprint').remove(); document.body.classList.remove('psum'); }
function sumWord() {
  if (!sumData) return;
  const doc = `\ufeff<html><head><meta charset="utf-8"><style>body{font-family:'TH SarabunPSK',sans-serif;font-size:14pt}table{border-collapse:collapse}th,td{border:1px solid #000;padding:3px}</style></head><body>${$('#sumout').innerHTML}</body></html>`;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([doc], {type: 'application/msword'})); a.download = 'สรุปคำสั่งงาน.doc'; a.click();
}
async function sumExcel() {
  if (!sumData) return alert('กดสร้างสรุปก่อน');
  await loadXlsx();
  const {m, o} = sumData, wb = XLSX.utils.book_new(), P = o.pii ? ['ผู้ยื่น', 'โทร', 'ที่อยู่'] : [];
  const line = r => [r.code, r.case_code, r.problem, r.district, r.area, r.status, scOrder(r.detail), scDue(r.detail), r.appoint, r.next_date, r.note, r.at ? scDate(r.at) : '', ...(o.pii ? [r.client_name, r.client_phone, r.address] : [])];
  const H = ['รหัสแผน', 'เลขเคส', 'ปัญหา', 'อำเภอ', 'ตำบล', 'สถานะ', 'ข้อสั่งการ', 'กำหนดเสร็จ', 'นัด', 'นัดติดตาม', 'หมายเหตุ', 'วันที่สร้างแผน', ...P];
  const sum = [['สรุปคำสั่งงาน'], ['แผน', m.n, 'เคส', m.cases, 'ผู้รับผิดชอบ', m.people.length], [], ['สถานะ', 'จำนวนแผน'], ...Object.entries(m.st), [], ['อำเภอ', 'จำนวนแผน'], ...Object.entries(m.ds), [],
    ['ข้อสั่งการ', 'จำนวนแผน', 'ผู้ปฏิบัติงาน', 'กำหนดเสร็จ'], ...m.orders.map(x => [x.text, x.n, x.people.size, [...x.due].join(', ')])];
  const add = (name, aoa, w) => { const s = XLSX.utils.aoa_to_sheet(aoa); s['!cols'] = w.map(x => ({wch: x})); XLSX.utils.book_append_sheet(wb, s, name); };
  add('สรุป', sum, [60, 14, 14, 14]);
  add('รายการงาน', [[...H, 'ผู้รับผิดชอบ'], ...m.rows.map(r => [...line(r), r.team.map(t => t.name).join(', ')])], [16, 18, 22, 14, 14, 14, 50, 12, 16, 12, 24, 20, 20, 14, 30, 36]);
  add('รายบุคคล', [['รหัส', 'ชื่อ', 'โทร', ...H], ...m.people.flatMap(p => p.rows.map(r => [p.code, p.name, p.phone || '', ...line(r)]))], [12, 22, 14, 16, 18, 22, 14, 14, 14, 50, 12, 16, 12, 24, 20, 20, 14, 30]);
  XLSX.writeFile(wb, `สรุปคำสั่งงาน-${new Date().toLocaleDateString('sv-SE')}.xlsx`);
}

// ---------- แผนที่คอมพิวเตอร์ (เจ้าหน้าที่): โหลดเฉพาะส่วนที่มองเห็น ----------
let dkMapSeq = 0, dkMapTimer = 0, dkMoveBound = false;
async function dkLoadMap() {
  if (!staff || !dk.ready) return;
  const seq = ++dkMapSeq, b = map.getBounds();
  const r = await dkGet('cases/map?' + qs({south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast(), zoom: map.getZoom(), status: dk.f.st.join(','), urgent: dk.f.urgent, district: dk.f.district}));
  if (!r || seq !== dkMapSeq) return;
  dk.casesLayer.clearLayers(); dk.heatGroup.clearLayers();
  Object.keys(dk.mk).filter(k => k[0] === 'c').forEach(k => delete dk.mk[k]); dk.search = dk.search.filter(s => s.key[0] !== 'c');
  const col = c => c.urgent ? '#d50000' : c.status === 'รอมอบหมาย' ? '#ef6c00' : c.status === 'รอตรวจผล' ? '#7b1fa2' : '#c2185b';
  if (r.mode === 'cells') {
    r.cells.forEach(c => L.marker([c.lat, c.lng], {icon: L.divIcon({className: '', html: `<div style="background:${c.u ? '#d50000' : '#c2185b'}cc;color:#fff;border-radius:50%;width:${26 + 7 * Math.log10(c.n)}px;height:${26 + 7 * Math.log10(c.n)}px;line-height:${26 + 7 * Math.log10(c.n)}px;text-align:center;font-weight:600;border:2px solid #fff">${c.n}</div>`})})
      .on('click', () => map.setView([c.lat, c.lng], Math.min(18, map.getZoom() + 2))).addTo(dk.casesLayer));
    if (L.heatLayer) dk.heatGroup.addLayer(L.heatLayer(r.cells.map(c => [c.lat, c.lng, Math.min(1, c.n / 25)]), {radius: 28, blur: 22}));
  } else {
    r.rows.forEach(c => {
      const m = L.circleMarker([c.lat, c.lng], {radius: c.urgent ? 10 : 8, color: '#fff', weight: 2, fillColor: col(c), fillOpacity: .95}).bindTooltip(esc(c.code))
        .bindPopup(`<b>${esc(c.code)}</b> ${c.urgent ? '<b style="color:#d50000">ด่วน</b>' : ''}<br>${esc(c.problem)}<br>${esc(c.status)} | อ.${esc(c.district || '-')} ${esc(c.area)}<br>
          <button onclick="dkRadarAt(L.latLng(${+c.lat},${+c.lng}),'${esc(c.code)}')">หาคนใกล้เคส</button><a target="_blank" href="https://www.google.com/maps?q=${+c.lat},${+c.lng}">นำทาง</a>`);
      dk.casesLayer.addLayer(m); dk.mk['c' + c.id] = m; dk.search.push({t: `${c.code} ${c.problem} ${c.area || ''}`, label: `📍 ${c.code} ${c.problem}`, key: 'c' + c.id, ll: [c.lat, c.lng]});
    });
    if (L.heatLayer) dk.heatGroup.addLayer(L.heatLayer(r.rows.map(c => [c.lat, c.lng, c.urgent ? 1 : .5]), {radius: 28, blur: 22}));
  }
}
dkFit = function () { if (!staff) { const pts = Object.values(dk.mk).map(m => m.getLatLng()); if (pts.length) map.fitBounds(L.latLngBounds(pts), {padding: [40, 40], maxZoom: 14}); } };
let dkSTimer;
dkSearch = function (e) {
  const q = e.target.value.trim().toLowerCase(), box = $('#mres'); clearTimeout(dkSTimer);
  const render = hit => { box.style.display = hit.length ? 'block' : 'none'; box.innerHTML = hit.map((s, i) => `<div data-i="${i}">${esc(s.label)}</div>`).join(''); box.onclick = ev => { const s = hit[+ev.target.dataset.i]; if (s) { box.style.display = 'none'; dkGoto(s); } }; };
  const local = q ? dk.search.filter(s => s.t.toLowerCase().includes(q)).slice(0, 6) : []; render(local);
  if (staff && q.length >= 2) dkSTimer = setTimeout(async () => {
    const r = await dkGet('cases/search?' + qs({q, size: 6}));
    render([...local, ...(r?.rows || []).filter(c => c.lat != null && !local.some(l => l.key === 'c' + c.id)).map(c => ({label: `📍 ${c.code} ${c.problem}`, key: 'c' + c.id, ll: [c.lat, c.lng], code: c.code, problem: c.problem}))]);
  }, 350);
};
dkGoto = function (s) {
  map.flyTo(s.ll, 16, {duration: .8});
  setTimeout(() => { const m = dk.mk[s.key]; if (m) m.openPopup(); else L.popup().setLatLng(s.ll).setContent(`<b>${esc(s.code || '')}</b> ${esc(s.problem || '')}`).openOn(map); }, 900);
};
const dkRadarBase = dkRadarAt;
dkRadarAt = function (ll, title) {
  dkRadarBase(ll, title);
  if (staff) dkGet(`cases/near?lat=${ll.lat}&lng=${ll.lng}&r=${dk.r}`).then(r => { const el = $('#rcs'); if (el && r) el.textContent = r.n; });
};

const goScale = go;
go = async t => {
  await goScale(t);
  if (staff && t === 'home') await staffHome();
  if (!staff && t === 'jobs') $('#view').insertAdjacentHTML('afterbegin', card(btn('ใบงานของฉัน (พิมพ์ / Excel)', 'orderPanel()', 'alt')));
  if (dk.ready && staff && !dkMoveBound) { dkMoveBound = true; map.on('moveend', () => { clearTimeout(dkMapTimer); dkMapTimer = setTimeout(dkLoadMap, 400); }); dkLoadMap(); }
};
