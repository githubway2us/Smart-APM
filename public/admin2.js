// สำรอง/กู้คืนข้อมูล และลบบัญชี (แอดมิน)
const bkFmt = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB';
async function bkView() {
  tab = 'backup'; layer.clearLayers(); $('#map').hidden = true;
  const d = await api('admin/backups');
  $('#view').innerHTML = card(`<h3>💾 สำรองข้อมูล</h3><p>สำรองฐานข้อมูลและรูป/เอกสารทั้งหมดเป็นไฟล์เดียว (.tar.gz) เก็บไว้ที่เซิร์ฟเวอร์ และดาวน์โหลดไปเก็บนอกเครื่องได้</p>
    ${btn('สร้างสำรองข้อมูลตอนนี้', 'bkMake(this)')}<p><small>ที่เก็บ: ${esc(d.dir)}<br>สำรองอัตโนมัติ: ${d.auto ? `วันละครั้งช่วงตี 2 เก็บชุดล่าสุด ${d.keep} ชุด` : 'ปิดอยู่'}</small></p>
    <p><small>⚠ ไฟล์สำรองมีข้อมูลส่วนบุคคลของผู้รับบริการ เก็บไว้ในที่ปลอดภัย และควรมีสำเนานอกเครื่องเซิร์ฟเวอร์เสมอ</small></p>`)
    + card('<h3>ไฟล์สำรองที่มี</h3>' + (d.files.map(f => `<div class="m"><b>${esc(f.name)}</b><br><small>${bkFmt(f.size)} | ${new Date(f.at).toLocaleString('th-TH')}</small><br>
      ${btn('ดาวน์โหลด', `bkDl('${esc(f.name)}')`, 'alt')}${btn('กู้คืนจากไฟล์นี้', `bkLocal('${esc(f.name)}')`)}${btn('ลบ', `bkDel('${esc(f.name)}')`, 'alt')}</div>`).join('') || 'ยังไม่มีไฟล์สำรอง'))
    + card(`<h3>กู้คืนจากไฟล์ที่อัปโหลด</h3><p>⚠ การกู้คืน<b>แทนที่ข้อมูลปัจจุบันทั้งหมด</b> (เคส ผู้ใช้ รูป เอกสาร) ระบบสำรองข้อมูลปัจจุบันไว้ให้ก่อนอัตโนมัติ (ชื่อขึ้นต้น before-restore) และทุกคนต้องล็อกอินใหม่ด้วยบัญชีจากไฟล์สำรอง</p>
      <input type="file" id="bkf" accept=".gz,.tar.gz">${btn('กู้คืนจากไฟล์', 'bkUpload(this)')}`);
}
async function bkMake(b) { b.disabled = true; b.textContent = 'กำลังสำรอง... (ข้อมูลมากอาจใช้เวลาหลายนาที)'; try { await api('admin/backups', {}); } finally { bkView(); } }
async function bkDl(name) { const {url} = await api(`admin/backups/${encodeURIComponent(name)}/link`, {}); location.href = url; }
async function bkDel(name) { if (confirm(`ลบไฟล์สำรอง ${name}? ย้อนกลับไม่ได้`)) { await api(`admin/backups/${encodeURIComponent(name)}/delete`, {}); bkView(); } }
async function bkRestore(url, opt) {
  if (prompt('⚠ ข้อมูลปัจจุบันทั้งหมดจะถูกแทนที่\nพิมพ์ "กู้คืน" เพื่อยืนยัน') !== 'กู้คืน') return;
  document.body.insertAdjacentHTML('beforeend', '<div id="bkwait" style="position:fixed;inset:0;z-index:7000;background:#000a;color:#fff;display:flex;align-items:center;justify-content:center;text-align:center">กำลังกู้คืนข้อมูล กรุณาอย่าปิดหน้านี้...</div>');
  try {
    const r = await fetch('/api/admin/' + url, {method: 'POST', headers: {Authorization: token, 'x-confirm': 'RESTORE', ...opt.headers}, body: opt.body}), d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'กู้คืนไม่สำเร็จ');
    alert(`กู้คืนสำเร็จ: ${d.cases} เคส ${d.users} บัญชี ${d.files} ไฟล์\nข้อมูลก่อนกู้คืนเก็บไว้ที่ ${d.safety}\nกรุณาล็อกอินใหม่`); location.reload();
  } catch (e) { $('#bkwait')?.remove(); alert('กู้คืนไม่สำเร็จ: ' + e.message + '\nข้อมูลเดิมไม่ถูกเปลี่ยนแปลง'); }
}
const bkLocal = name => bkRestore('restore-local', {headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name})});
function bkUpload(b) { const f = $('#bkf').files[0]; if (!f) return alert('เลือกไฟล์ก่อน'); bkRestore('restore', {headers: {'Content-Type': 'application/gzip'}, body: f}); }

async function delUsers(ids) {
  ids = [...ids]; if (!ids.length) return alert('เลือกบัญชีก่อน');
  const msg = `ลบข้อมูลส่วนบุคคลและปิดบัญชี ${ids.length} รายการ? ย้อนกลับไม่ได้ (ประวัติงานยังอยู่ แต่ไม่แสดงชื่อ)`;
  if (ids.length > 1 ? prompt(msg + '\nพิมพ์ "ลบ" เพื่อยืนยัน') !== 'ลบ' : !confirm(msg)) return;
  let r = await api('accounts/delete', {ids}), done = r.deleted;
  if (r.blocked.length && confirm(`ผู้ใช้ ${r.blocked.length} คนยังมีงานค้าง (${r.blocked.map(b => b.name).join(', ')})\nลบต่อหรือไม่? งานที่เหลือเขาคนเดียวจะถูกส่งกลับให้มอบหมายใหม่`)) {
    r = await api('accounts/delete', {ids: r.blocked.map(b => b.id), force: true}); done += r.deleted;
  }
  alert(`ลบแล้ว ${done} บัญชี`); accView();
}
const goAdm = go;
go = async t => { await goAdm(t); if (t === 'backup') await bkView(); };
