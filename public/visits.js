// ประวัติการเยี่ยม: แก้ไขรายละเอียด เพิ่ม/ลบรูป และลบประวัติ (เจ้าของรายการหรือแอดมิน) ทุกครั้งมีข้อความเตือนให้ยืนยันหรือยกเลิก
const visCache = {};
async function loadImgs(root) {
  for (const img of root.querySelectorAll('img[data-n]')) {
    const r = await fetch('/api/photos/' + img.dataset.n, {headers: {Authorization: token}});
    if (r.ok) img.src = URL.createObjectURL(await r.blob());
  }
}
showHistory = async function (id, box = 'hist') {
  const list = await api(`cases/${+id}/visits`);
  list.forEach(v => visCache[v.id] = v);
  $('#' + box).innerHTML = list.map(v => `<div class="m" id="v${v.id}"><b>${new Date(v.at).toLocaleString('th-TH')}</b><br>ผู้ปฏิบัติงาน: ${esc(v.code)} ${esc(v.name)}<br>${esc(v.detail)}
    ${v.edited_at ? `<br><small>แก้ไขล่าสุด ${new Date(v.edited_at).toLocaleString('th-TH')}</small>` : ''}
    <div>${v.photos.map(n => `<img class="ph" data-n="${esc(n)}" alt="รูปเยี่ยมเคส">`).join('')}</div>
    ${v.user_id === me.id || ['admin', 'head'].includes(me.role) ? btn('แก้ไข', `editVisit(${v.id},${+id},'${box}')`, 'alt') + btn('ลบ', `delVisit(${v.id},${+id},'${box}')`, 'alt') : ''}</div>`).join('') || 'ยังไม่มีประวัติ';
  loadImgs($('#' + box));
};
function editVisit(vid, caseId, box) {
  const v = visCache[vid];
  $('#v' + vid).innerHTML = `<div id="warn" class="card">⚠ การแก้ไขจะถูกบันทึกเวลาและผู้แก้ไขไว้ในระบบ ตรวจสอบก่อนกดบันทึก</div>
    <textarea id="vd${vid}" rows="5">${esc(v.detail)}</textarea>
    <div>${v.photos.map(n => `<label style="display:inline-block;width:31%"><img class="ph" style="width:100%;margin:0" data-n="${esc(n)}" alt="รูป"><br><input type="checkbox" class="vr${vid}" value="${esc(n)}">ลบรูปนี้</label>`).join('')}</div>
    <label>เพิ่มรูป (รวมไม่เกิน 4 รูป)<input type="file" id="vf${vid}" accept="image/*" multiple></label>
    ${btn('บันทึกการแก้ไข', `saveVisit(${vid},${caseId},'${box}',this)`)}${btn('ยกเลิก', `showHistory(${caseId},'${box}')`, 'alt')}`;
  loadImgs($('#v' + vid));
}
async function saveVisit(vid, caseId, box, b) {
  const remove = [...document.querySelectorAll('.vr' + vid + ':checked')].map(e => e.value), files = [...$('#vf' + vid).files];
  if (visCache[vid].photos.length - remove.length + files.length > 4) return alert('แนบรูปได้ไม่เกิน 4 รูป');
  if (!confirm('ยืนยันบันทึกการแก้ไขประวัติการเยี่ยม?\nกดยกเลิกเพื่อกลับไปแก้ไขต่อ')) return;
  b.disabled = true;
  try {
    await api('visits/' + vid, {detail: $('#vd' + vid).value, remove, add: await Promise.all(files.map(shrink))});
    showHistory(caseId, box);
  } finally { b.disabled = false; }
}
async function delVisit(vid, caseId, box) {
  if (!confirm('⚠ ลบประวัติการเยี่ยมครั้งนี้พร้อมรูปทั้งหมด? ย้อนกลับไม่ได้\nกดยกเลิกเพื่อไม่ลบ')) return;
  await api(`visits/${vid}/delete`, {}); showHistory(caseId, box);
}
