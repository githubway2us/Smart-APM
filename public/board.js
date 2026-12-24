document.head.insertAdjacentHTML('beforeend', `<style>
nav button{font-size:.75rem;padding:8px 2px;min-width:0}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:8px;margin-bottom:10px}
.tiles button{margin:0}.tiles button.on{outline:3px solid #3d1426}.tiles b{display:block;font-size:1.6rem}
details.card summary{cursor:pointer}
</style>`);
let boardData = [], boardStatus = '';

function boardView(cases, plans) {
  boardData = cases.map(c => ({...c, plans: plans.filter(p => p.case_id === c.id)}));
  boardStatus = '';
  const names = ['', 'รอมอบหมาย','รออนุมัติ','ส่งกลับแก้ไข','มอบหมายแล้ว','นัดหมายแล้ว','รอตรวจผล','ปิดเคส'];
  return `<div class="tiles">${names.map(s => `<button type="button" class="alt ${s ? '' : 'on'}" onclick="pickStatus('${s}',this)">
      <b>${cases.filter(c => !s || c.status === s).length}</b>${s || 'ทั้งหมด'}</button>`).join('')}</div>
    <input id="search" type="search" placeholder="ค้นหาเลขเคส ปัญหา พื้นที่ หรือชื่อผู้ปฏิบัติงาน" oninput="drawBoard()">
    <div id="list"></div>`;
}
function pickStatus(s, el) {
  boardStatus = s;
  document.querySelectorAll('.tiles button').forEach(b => b.classList.toggle('on', b === el));
  drawBoard();
}
function drawBoard() {
  const q = $('#search').value.trim().toLowerCase();
  const rows = boardData.filter(c => (!boardStatus || c.status === boardStatus) && (!q ||
    [c.code, c.problem, c.district, c.area, ...c.plans.flatMap(p => p.team.map(t => t.name))].join(' ').toLowerCase().includes(q)));
  $('#list').innerHTML = rows.map(c => `<details class="card" ontoggle="openCase(this,${c.id})">
    <summary><b>${c.urgent ? 'ด่วน ' : ''}${esc(c.code)}</b> ${esc(c.problem)}<br>${esc(c.status)} | อ.${esc(c.district || '-')} ${esc(c.area)}</summary>
    <p>แหล่งข้อมูล: ${esc(c.source)}<br>วันรับเรื่อง: ${c.at ? new Date(c.at).toLocaleString('th-TH') : '-'}<br>
      ผู้ยื่น: ${esc(c.client_name || '-')} ${esc(c.client_phone)}<br>ที่อยู่: ${esc(c.address || '-')}<br>รายละเอียด: ${esc(c.detail || '-')}<br>ข้อมูลที่ต้องการ: ${esc(c.needs || '-')}<br>
      ${c.lat != null ? `<a target="_blank" href="https://www.google.com/maps?q=${+c.lat},${+c.lng}">เปิดตำแหน่งบนแผนที่</a>` : `<input id="cc${c.id}" placeholder="วางพิกัด เช่น 13.679481, 100.248346"><button type="button" onclick="setCoords(${c.id})">บันทึกพิกัด</button>`}</p>
    <h3>แผนงาน</h3>${c.plans.map(p => `<div class="m"><b>${esc(p.code)}</b> ${esc(p.status)}<br>ข้อสั่งการ: ${esc(p.detail)}<br>
      ทีม: ${p.team.map(t => esc(`${t.code} ${t.name} ${t.phone || ''}`)).join(', ')}
      ${p.appoint ? '<br>นัด: ' + esc(p.appoint) : ''}${p.next_date ? '<br>ติดตาม: ' + esc(p.next_date) : ''}${p.note ? '<br>หมายเหตุ: ' + esc(p.note) : ''}</div>`).join('') || 'ยังไม่ได้มอบหมาย'}
    <h3>ประวัติการเยี่ยม</h3><div id="b${c.id}">กำลังโหลด...</div></details>`).join('') || card('ไม่พบงานตามเงื่อนไข');
}
// โหลดประวัติและรูปเมื่อกดเปิดครั้งแรก
function openCase(el, id) {
  if (el.open && !el.dataset.loaded) { el.dataset.loaded = 1; showHistory(id, 'b' + id); }
}
