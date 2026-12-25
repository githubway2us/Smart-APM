const CONTACT = 'ติดต่อเจ้าหน้าที่คุ้มครองข้อมูลส่วนบุคคลของหน่วยงาน (ให้หน่วยงานใส่ช่องทางติดต่อตรงนี้)';
const DUTY = {
  apm: 'อพม.: ลงพื้นที่เยี่ยมบ้านตามที่ได้รับมอบหมาย สังเกตสภาพความเป็นอยู่ รับฟังปัญหา แจ้งความต้องการ ลงวันนัด บันทึกผลและรูปถ่ายเฉพาะเคสของตน',
  mun: 'เจ้าหน้าที่เทศบาล: ร่วมเยี่ยมบ้าน ตรวจสอบข้อเท็จจริง ประสานสิทธิและบริการท้องถิ่น และบันทึกผลเฉพาะเคสที่ได้รับมอบหมาย'};
const PDPA = `<b>การคุ้มครองข้อมูลส่วนบุคคล (ร่าง v1 ให้หน่วยงานตรวจสอบก่อนใช้จริง)</b>
  <p>ผู้ควบคุมข้อมูล: สำนักงานพัฒนาสังคมและความมั่นคงของมนุษย์จังหวัดนครปฐม<br>
  ข้อมูลที่เก็บ: ชื่อ เบอร์โทร ตำแหน่ง พื้นที่ รูปโปรไฟล์ จุดประจำพื้นที่ที่ท่านเลือกเอง เวลาสแตนด์บาย ผลการเยี่ยม รูปถ่าย และข้อความแชท<br>
  วัตถุประสงค์: ตรวจสอบตัวตน มอบหมายและติดตามงานช่วยเหลือ จัดทำรายงานผลงาน<br>
  การเปิดเผย: ขณะสแตนด์บาย ผู้ใช้ระบบทุกสิทธิ์เห็นชื่อ รหัส อำเภอ และจุดประจำพื้นที่ของท่าน (ไม่เห็นเบอร์โทร) ระบบ<b>ไม่ติดตาม GPS ต่อเนื่อง</b> เจ้าหน้าที่สำนักงานเห็นข้อมูลโปรไฟล์และผลงานของท่าน<br>
  หน้าที่ของท่าน: เก็บข้อมูลผู้รับบริการเป็นความลับ ไม่ส่งข้อมูลหรือรูปผ่านช่องทางอื่น และไม่แบ่งปันรหัสผ่าน<br>
  ระยะเวลาเก็บ: ตามที่หน่วยงานกำหนด<br>
  สิทธิของท่าน: ขอเข้าถึง แก้ไข ลบ หรือถอนความยินยอมได้ (การถอนอาจทำให้ใช้ระบบต่อไม่ได้) ${CONTACT}</p>`;

const reg = $('#register');
reg.querySelector('button').insertAdjacentHTML('beforebegin', `<details><summary>หน้าที่ของ อพม. และเจ้าหน้าที่</summary><p id="duty">${DUTY.apm}</p></details>
  <details><summary>ข้อความ PDPA (กดอ่าน)</summary><div style="text-align:left;font-size:.9rem">${PDPA}</div></details>
  <label style="display:block;text-align:left"><input type="checkbox" name="consent" required>ข้าพเจ้าอ่านและยินยอมให้เก็บ ใช้ และเปิดเผยข้อมูลตามข้อความข้างต้น</label>`);
reg.querySelector('[name=role]').onchange = e => $('#duty').textContent = DUTY[e.target.value];

let acc = {q: '', status: 'pending', role: '', district: '', page: 0}, accSel = new Set(), accRows = [], accTotal = 0, firstGo = true;

async function accView() {
  const q = new URLSearchParams(acc), d = await api('accounts?' + q);
  accRows = d.rows; accTotal = d.total; accSel.clear();
  const sel = (k, opts) => `<select onchange="acc.${k}=this.value;acc.page=0;accView()">${opts.map(([v, n]) => `<option value="${v}" ${acc[k] === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  const st = {pending: 'รออนุมัติ', active: 'ใช้งาน', suspended: 'ระงับ', deleted: 'ลบแล้ว'};
  $('#view').innerHTML = card(`<h3>บัญชีผู้ใช้ รออนุมัติ ${d.pending} | พบ ${d.total}</h3>
    <input type="search" placeholder="ค้นหาชื่อ ชื่อผู้ใช้ หรือรหัส" value="${esc(acc.q)}" onchange="acc.q=this.value;acc.page=0;accView()">
    ${sel('status', [['','ทุกสถานะ'], ...Object.entries(st)])}${sel('role', [['','ทุกบทบาท'], ['apm','อพม.'], ['mun','เทศบาล'], ['officer','เจ้าหน้าที่ พมจ.'], ['head','หัวหน้า']])}
    ${sel('district', [['','ทุกอำเภอ'], ...AMP.map(a => [a, a])])}
    <div class="two">${btn('เลือกทั้งหน้า','selPage()','alt')}${btn('อนุมัติที่เลือก','bulkAcc(`active`)')}${btn('ระงับที่เลือก','bulkAcc(`suspended`)','alt')}</div>${btn('ลบที่เลือก','delUsers(accSel)','alt')}`)
    + card(d.rows.map(u => `<div class="row"><input type="checkbox" id="s${u.id}" onchange="this.checked?accSel.add(${u.id}):accSel.delete(${u.id})">
      <div style="flex:1"><b>${esc(u.name)}</b> ${st[u.status]}<br><small>${esc(u.code || 'รอออกรหัส')} | ${esc(u.username)} | อ.${esc(u.district || '-')} ${esc(u.phone)}</small>
      ${u.status === 'deleted' ? '' : `<select id="r${u.id}">${['apm','mun','officer','head'].map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${ROLE[r]}</option>`).join('')}</select>
      ${btn(u.status === 'active' ? 'บันทึกบทบาท' : 'อนุมัติ', `setUser(${u.id},'active')`)}${btn('ระงับ',`setUser(${u.id},'suspended')`,'alt')}${btn('รีเซ็ตรหัส',`resetPass(${u.id})`,'alt')} ${btn('ลบบัญชี', `delUsers([${u.id}])`, 'alt')}`}</div></div>`).join('') || 'ไม่พบบัญชี')
    + card(`<div class="two">${btn('ก่อนหน้า','accPage(-1)','alt')}<span>${acc.page + 1}/${Math.max(1, Math.ceil(d.total / 30))}</span>${btn('ถัดไป','accPage(1)','alt')}</div>`);
}
function accPage(n) { acc.page = Math.max(0, Math.min(Math.ceil(accTotal / 30) - 1, acc.page + n)); accView(); }
function selPage() { accRows.forEach(u => { accSel.add(u.id); $('#s' + u.id).checked = true; }); }
async function bulkAcc(status) {
  if (!accSel.size || !confirm(`${status === 'active' ? 'อนุมัติ' : 'ระงับ'} ${accSel.size} บัญชี (บทบาทตามที่ลงทะเบียนไว้)?`)) return;
  const {n} = await api('accounts/bulk', {ids: [...accSel], status}); alert(`ดำเนินการ ${n} บัญชี`); accView();
}

const goAcc = go;
go = async t => {
  if (me.role === 'admin' && t === 'acc') {
    tab = 'acc'; layer.clearLayers(); $('#map').hidden = true;
    return accView().then(() => paint());
  }
  await goAcc(t);
  if (firstGo) {
    firstGo = false;
    if (!me.consent_at) {
      document.body.insertAdjacentHTML('beforeend', `<div id="pdpa" style="position:fixed;inset:0;z-index:4000;background:#fff5f8;overflow:auto;padding:16px"><div class="card">${PDPA}
        <p>${DUTY[me.role] || ''}</p>${btn('ยินยอมและใช้งานต่อ',"api('consent',{}).then(()=>{me.consent_at=1;$('#pdpa').remove()})")}</div></div>`);
    }
  }
  if (t === 'home') {
    const list = await api('online'), on = list.filter(u => u.online).length;
    if (!staff) list.forEach(u => dot(u, u.online ? '#15803d' : '#888', `${u.code} ${u.name} (${ROLE[u.role]}) อ.${u.district || '-'}`));
    $('#view').insertAdjacentHTML('afterbegin', card(`<h3>ผู้ปฏิบัติงานตอนนี้</h3><div><span class="big">${on}</span> คนออนไลน์ | สแตนด์บาย ${list.length} คน</div>
      <small>ออนไลน์ = เปิดแอปอยู่ในช่วง 2 นาทีล่าสุด สีเทาบนแผนที่ = สแตนด์บายแต่ปิดแอป</small>`));
  }
};
