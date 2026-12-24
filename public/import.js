let impRows = [];
const goImp = go;
go = async t => {
  await goImp(t);
  if (t === 'new' && staff) $('#view').insertAdjacentHTML('afterbegin', card(`<h3>นำเข้าจาก พม.สมาร์ท (.xlsx)</h3>
    <input type="file" id="impf" accept=".xlsx" onchange="impPreview(this)"><div id="imp"></div>`));
};
function loadXlsx() {
  return window.XLSX ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload = ok; s.onerror = () => no(new Error('โหลดตัวอ่านไฟล์ Excel ไม่ได้ (ต้องต่ออินเทอร์เน็ต)')); document.head.append(s);
  });
}
async function impPreview(el) {
  const box = $('#imp'); box.textContent = 'กำลังอ่านไฟล์...';
  try {
    await loadXlsx();
    const wb = XLSX.read(await el.files[0].arrayBuffer(), {type: 'array'});
    impRows = parseVsmart(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {header: 1, defval: '', raw: false}));
  } catch (e) { impRows = []; box.textContent = e.message; return; }
  const noXY = impRows.filter(r => r.lat == null).length, noD = impRows.filter(r => !r.district).length;
  box.innerHTML = `<p>พบ ${impRows.length} คำร้อง | ไม่มีพิกัด ${noXY} (นำเข้าได้ แต่ต้องตั้งพิกัดทีหลังที่ Dashboard) | ไม่พบอำเภอ ${noD}<br>
    <small>ไม่นำเข้า: เลขบัตรประชาชน ข้อมูลบัญชีและผู้รับเงิน ข้อมูลสมาชิกครอบครัว และความเห็นวินิจฉัย เคสที่เลขที่คำร้องซ้ำกับในระบบจะถูกข้าม</small></p>
    <div style="overflow-x:auto"><table border="1" cellspacing="0" cellpadding="4"><tr><th>เลขที่คำร้อง</th><th>วันที่</th><th>ผู้ยื่น</th><th>อำเภอ/ตำบล</th><th>พิกัด</th></tr>
    ${impRows.slice(0, 10).map(r => `<tr><td>${esc(r.ext_ref)}</td><td>${r.at ? new Date(r.at).toLocaleDateString('th-TH') : '-'}</td><td>${esc(r.name)}</td>
      <td>${esc(r.district || '?')} ${esc(r.area)}</td><td>${r.lat != null ? 'มี' : '<b>ไม่มี</b>'}</td></tr>`).join('')}</table></div>
    ${impRows.length > 10 ? `<small>แสดง 10 แถวแรก</small>` : ''}${btn(`นำเข้า ${impRows.length} เคส`, 'impCommit()')}`;
}
async function impCommit() {
  let t = {added: 0, dup: 0, rejected: 0};
  for (let i = 0; i < impRows.length; i += 300) {
    const r = await api('import/cases', {rows: impRows.slice(i, i + 300)});
    for (const k in t) t[k] += r[k];
  }
  alert(`เพิ่ม ${t.added} เคส | ซ้ำ ${t.dup} | ไม่ผ่านการตรวจ ${t.rejected}`);
  impRows = []; go('board');
}
async function setCoords(id) {
  const m = $('#cc' + id).value.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return alert('รูปแบบพิกัด: 13.679481, 100.248346');
  await api(`cases/${id}/coords`, {lat: +m[1], lng: +m[2]}); go('board');
}
