document.head.insertAdjacentHTML('beforeend', `<style>nav{overflow-x:auto}nav button{flex:1 0 auto;padding:8px 10px}
.row{display:flex;gap:8px;align-items:flex-start;border-bottom:1px solid #f6cbd9;padding:8px 0}.row input{margin-top:6px}.two{display:flex;gap:8px}</style>`);
const AMP = ['เมืองนครปฐม','กำแพงแสน','นครชัยศรี','ดอนตูม','บางเลน','สามพราน','พุทธมณฑล'];
const distSelect = (val, id='', first='เลือกอำเภอ', req='required') => `<select name="district" ${id} ${req}><option value="">${first}</option>${AMP.map(a => `<option ${a===val?'selected':''}>${a}</option>`).join('')}</select>`;
$('#register [name=area]').insertAdjacentHTML('beforebegin', distSelect());

let jm = 'new', page = 0, J = {}, shown = [];
const picks = new Set(), baseGo = go;
go = async t => {
  if (!$('#nav [data-x]')) $('#nav').insertAdjacentHTML('beforeend', [['place','จุดพิกัด'],['me','โปรไฟล์']].map(([k,n]) => `<button data-x class="alt" onclick="go('${k}')">${n}</button>`).join(''));
  if (staff && t === 'jobs') return jobs();
  await baseGo(t);
  const v = $('#view');
  if (t === 'new') v.querySelector('[name=area]').insertAdjacentHTML('beforebegin', distSelect());
  if (t === 'home') (await api('places')).forEach(p => dot(p, '#1565c0', `${p.type} ${p.name}`));
  if (t === 'acc') users.filter(u => u.id !== me.id).forEach(u => $('#r'+u.id).parentElement.insertAdjacentHTML('beforeend', btn('รีเซ็ตรหัสผ่าน',`resetPass(${u.id})`,'alt')));
  if (t === 'place') placeView();
  if (t === 'me') profileView();
};

async function jobs() {
  tab = 'jobs'; layer.clearLayers(); $('#map').hidden = true;
  const [u, c, p] = await Promise.all([api('users'), api('cases'), api('plans')]);
  users = u; cases = c; J = {plans: p}; picks.clear(); page = 0;
  $('#view').innerHTML = card(`<div class="two">${btn('สร้างแผน',"mode('new')")}${btn('ติดตามแผน',"mode('plan')",'alt')}</div>
    ${distSelect('', 'id="fd" onchange="refilter()"', 'ทุกอำเภอ', '')}<select id="fs" onchange="refilter()"></select>
    <input id="fq" type="search" placeholder="ค้นหาเลขเคส ปัญหา ตำบล" oninput="refilter()">`) + '<div id="bulk"></div><div id="rows"></div>';
  mode(jm);
}
function mode(m) {
  jm = m;
  const st = m === 'new' ? ['รอมอบหมาย','ส่งกลับแก้ไข','ปิดเคส'] : ['รออนุมัติ','มอบหมายแล้ว','นัดหมายแล้ว','รอตรวจผล','ปิดเคส','ส่งกลับแก้ไข','แทนที่แล้ว'];
  $('#fs').innerHTML = st.map(s => `<option>${s}</option>`).join('');
  $('#bulk').innerHTML = m === 'new' ? card(`<details><summary>ทีมและข้อสั่งการ</summary><div style="max-height:200px;overflow:auto">${field().map(u => `<label style="display:block"><input type="checkbox" class="tm" value="${u.id}">${esc(u.name)} (${esc(u.district || '-')}) ${u.ready?'พร้อม':''}</label>`).join('')}</div>
      <label><input type="checkbox" id="split">แบ่งเคสให้คนละส่วน (ไม่ติ๊ก = ทุกคนร่วมทุกเคส)</label><textarea id="order" placeholder="ข้อสั่งการ"></textarea></details>
      ${btn('เลือกทั้งหมดที่กรอง','pickAll()','alt')}${btn('ส่งแผน (<span class="cnt">0</span>)','sendBulk()')}`)
    : me.role === 'head' ? card(btn('เลือกทั้งหมดที่กรอง','pickAll()','alt') + btn('อนุมัติที่เลือก (<span class="cnt">0</span>)','approveBulk()')) : '';
  refilter();
}
function refilter() {
  picks.clear(); page = 0;
  const q = $('#fq').value.trim(), d = $('#fd').value, s = $('#fs').value, byId = new Map(cases.map(c => [c.id, c]));
  shown = (jm === 'new' ? cases : J.plans.map(p => ({...p, c: byId.get(p.case_id)})))
    .filter(x => { const c = x.c || x; return x.status === s && (!d || c.district === d) && `${c.code} ${c.problem} ${c.area}`.includes(q); });
  draw();
}
function draw() {
  const pages = Math.max(1, Math.ceil(shown.length / 50)), canPick = jm === 'new' || (me.role === 'head' && $('#fs').value === 'รออนุมัติ');
  document.querySelectorAll('.cnt').forEach(e => e.textContent = picks.size);
  $('#rows').innerHTML = card(`<b>${shown.length} รายการ</b>` + shown.slice(page*50, page*50+50).map(x => {
    const c = x.c || x;
    let a = btn('ประวัติ',`showHistory(${c.id},'j${x.id}')`,'alt');
    if (jm === 'plan' && me.role === 'head' && x.status === 'รออนุมัติ') a += btn('ส่งกลับ',`act(${x.id},'reject','note','เหตุผล')`,'alt');
    if (jm === 'plan' && me.role === 'head' && x.status === 'รอตรวจผล') a += btn('ปิดเคส',`act(${x.id},'close')`) + btn('ติดตามต่อ',`act(${x.id},'follow','next_date','วันนัด (ปปปป-ดด-วว)')`,'alt');
    return `<div class="row">${canPick ? `<input type="checkbox" ${picks.has(x.id)?'checked':''} onchange="pick(${x.id},this.checked)">` : ''}
      <details style="flex:1"><summary>${c.status==='ส่งกลับแก้ไข'&&!x.team?'<b style="color:#d50000">↩ ส่งกลับแก้ไข</b> ':''}${c.urgent?'<b>ด่วน</b> ':''}${esc(c.code)} ${esc(c.problem)}<br><small>อ.${esc(c.district || '-')} ${esc(c.area)}</small></summary>
      <div>${esc(c.detail)}</div>${retBlock(c)}${x.team ? `<div>ทีม: ${x.team.map(t => esc(t.name)).join(', ')}<br>ข้อสั่งการ: ${esc(x.detail)}</div>` : ''}${a}<div id="j${x.id}"></div></details></div>`;
  }).join('') + `<div class="two">${btn('ก่อนหน้า',`turn(-1)`,'alt')}<span>${page+1}/${pages}</span>${btn('ถัดไป',`turn(1)`,'alt')}</div>`);
}
function turn(n) { page = Math.max(0, Math.min(Math.ceil(shown.length/50)-1, page+n)); draw(); }
function pick(id, on) { on ? picks.add(id) : picks.delete(id); document.querySelectorAll('.cnt').forEach(e => e.textContent = picks.size); }
function pickAll() { shown.slice(0, 1000).forEach(x => picks.add(x.id)); draw(); }
async function sendBulk() {
  if (!confirm(`สร้างแผน ${picks.size} เคส?`)) return;
  const {n} = await api('bulk/plans', {case_ids: [...picks], team: [...document.querySelectorAll('.tm:checked')].map(e => +e.value), detail: $('#order').value, split: $('#split').checked});
  alert(`สร้างแล้ว ${n} แผน`); jobs();
}
async function approveBulk() {
  if (!picks.size || !confirm(`อนุมัติ ${picks.size} แผน?`)) return;
  const {n} = await api('bulk/approve', {ids: [...picks]}); alert(`อนุมัติแล้ว ${n} แผน`); jobs();
}

async function placeView() {
  const list = await api('places'), edit = ['admin','officer'].includes(me.role);
  $('#map').hidden = false; map.invalidateSize();
  list.forEach(p => dot(p, '#1565c0', `${p.type} ${p.name}`));
  $('#view').innerHTML = (edit ? `<form class="card" onsubmit="addPlace(event)"><h3>เพิ่มจุดพิกัด</h3><p>แตะแผนที่เพื่อเลือกตำแหน่ง</p><input name="name" placeholder="ชื่อสถานที่" required>
    <select name="type"><option>รพ.สต.</option><option>โรงพยาบาล</option><option>เทศบาล/อบต.</option><option>วัด</option><option>โรงเรียน</option><option>อื่น ๆ</option></select>${distSelect()}<button>บันทึก</button>
    <label>หรือนำเข้า CSV (ชื่อ,ประเภท,อำเภอ,ละติจูด,ลองจิจูด)<input type="file" accept=".csv" onchange="importCsv(this)"></label></form>` : '')
    + card(list.map(p => `<div class="row"><span style="flex:1">${esc(p.type)} ${esc(p.name)} อ.${esc(p.district)}</span><a target="_blank" href="https://www.google.com/maps?q=${+p.lat},${+p.lng}">นำทาง</a>${edit ? `<a href="#" onclick="delPlace(${p.id});return false">ลบ</a>` : ''}</div>`).join('') || 'ยังไม่มีจุดพิกัด');
}
async function savePlaces(rows) { await api('places', {rows}); go('place'); }
function addPlace(e) {
  e.preventDefault();
  if (!picked) return alert('แตะแผนที่ก่อน');
  savePlaces([{...Object.fromEntries(new FormData(e.target)), lat: picked.lat, lng: picked.lng}]);
}
async function importCsv(el) {
  const lines = (await el.files[0].text()).replace(/^\ufeff/, '').split(/\r?\n/).filter(x => x.trim());
  if (isNaN(parseFloat(lines[0].split(',')[3]))) lines.shift(); // ข้ามหัวตาราง
  savePlaces(lines.map(l => { const [name, type, district, lat, lng] = l.split(',').map(x => x.trim()); return {name, type, district, lat: +lat || null, lng: +lng || null}; }));
}
async function delPlace(id) { if (confirm('ลบจุดนี้?')) { await api(`places/${id}/delete`, {}); go('place'); } }

async function profileView() {
  const u = await api('profile');
  const inp = (n, t) => `<label>${t}<input name="${n}" value="${esc(u[n])}"></label>`;
  $('#view').innerHTML = (u.must_change ? card('<b>กรุณาเปลี่ยนรหัสผ่านชั่วคราว</b>') : '') +
    `<form class="card" onsubmit="saveProfile(event)"><h3>${esc(u.code)} โปรไฟล์</h3>${u.photo ? `<img src="${esc(u.photo)}" width="120" alt="รูปเจ้าหน้าที่">` : ''}
    <label>รูปเจ้าหน้าที่<input type="file" id="pic" accept="image/*"></label>${inp('name','ชื่อ-นามสกุล')}${inp('position','ตำแหน่ง')}${inp('phone','เบอร์โทร')}${distSelect(u.district)}${inp('area','ตำบล')}${inp('address','ที่อยู่ติดต่อ')}${inp('skills','ความสามารถ/การอบรม')}<button>บันทึกโปรไฟล์</button></form>
    <form class="card" onsubmit="changePass(event)"><h3>เปลี่ยนรหัสผ่าน</h3><input name="old" type="password" placeholder="รหัสเดิม" required><input name="next" type="password" minlength="8" placeholder="รหัสใหม่ 8 ตัวขึ้นไป" required><button>เปลี่ยนรหัสผ่าน</button></form>`;
}
async function saveProfile(e) {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target)), f = $('#pic').files[0];
  if (f) { // ย่อรูปโปรไฟล์ให้เล็ก
    const i = await createImageBitmap(f), k = Math.min(1, 300 / Math.max(i.width, i.height)), c = document.createElement('canvas');
    c.width = i.width*k; c.height = i.height*k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    body.photo = c.toDataURL('image/jpeg', .7);
  }
  await api('profile', body); alert('บันทึกแล้ว'); go('me');
}
async function changePass(e) { e.preventDefault(); await api('password', Object.fromEntries(new FormData(e.target))); alert('เปลี่ยนรหัสผ่านแล้ว'); go('me'); }
async function resetPass(id) {
  if (!confirm('รีเซ็ตรหัสผ่านบัญชีนี้?')) return;
  const {temp} = await api(`users/${id}/reset`, {});
  prompt('รหัสชั่วคราว (แสดงครั้งเดียว คัดลอกแจ้งเจ้าของบัญชี)', temp);
}

// เคสที่ถูกส่งกลับ: แสดงเหตุผล ข้อสั่งการเดิม และทีมเดิม เพื่อแก้ไขหรือมอบหมายให้คนอื่น
function retBlock(c) {
  const p = c.status === 'ส่งกลับแก้ไข' && (J.plans || []).find(q => q.case_id === c.id && q.status === 'ส่งกลับแก้ไข');
  return p ? `<div class="m" style="border-left:4px solid #d50000"><b>↩ ส่งกลับแก้ไข</b><br>เหตุผล: ${esc(p.note || '-')}<br>ข้อสั่งการเดิม: ${esc(p.detail)}<br>
    ทีมเดิม: ${p.team.map(t => esc(t.name)).join(', ')}<br>${btn('นำข้อสั่งการเดิมมาแก้ไข', `useOrder(${p.id})`, 'alt')}</div>` : '';
}
function useOrder(pid) {
  const p = J.plans.find(q => q.id === pid);
  if (!$('#order')) return alert('เปิดหน้าสร้างแผนก่อน');
  $('#order').value = p.detail.replace(/\nกำหนดแล้วเสร็จ:.*$/, ''); $('#order').scrollIntoView({block: 'center'});
}
