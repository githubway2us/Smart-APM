const LIB_CATS = ['ขั้นตอนการให้คำปรึกษา', 'สิทธิและสวัสดิการ', 'กฎหมายและระเบียบ', 'คู่มือการปฏิบัติงาน', 'แบบฟอร์ม', 'อื่น ๆ'];
let libList = [], libCat = '', libQ = '';
const fmtSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB';

async function libView() {
  tab = 'lib'; layer.clearLayers(); $('#map').hidden = true;
  libList = await api('library');
  const up = me.role === 'admin' ? `<form class="card" onsubmit="libUpload(event)"><h3>เพิ่มเอกสาร (เฉพาะแอดมิน)</h3>
      <input id="lt" placeholder="หัวข้อ เช่น ขั้นตอนการให้คำปรึกษาเบื้องต้น" maxlength="200" required>
      <select id="lc">${LIB_CATS.map(c => `<option>${c}</option>`).join('')}</select>
      <textarea id="ld" placeholder="คำอธิบายสั้น ๆ" maxlength="300"></textarea>
      <input type="file" id="lf" accept="application/pdf" required><button>อัปโหลด PDF</button></form>` : '';
  $('#view').innerHTML = `<div id="libtop"></div><div id="libbody"></div>` + up;
  drawLib();
}
function drawLib() {
  const cats = [...new Set([...LIB_CATS, ...libList.map(d => d.category)])];
  $('#libtop').innerHTML = card(`<h3>📚 คลังความรู้</h3><input type="search" placeholder="ค้นหาเอกสาร" value="${esc(libQ)}" oninput="libQ=this.value;drawLib()">
    <div>${[['', 'ทั้งหมด'], ...cats.map(c => [c, c])].map(([v, n]) => `<button type="button" class="${libCat === v ? '' : 'alt'}" style="width:auto;padding:6px 12px;margin:3px 3px 3px 0"
      onclick="libCat='${esc(v)}';drawLib()">${esc(n)} (${libList.filter(d => !v || d.category === v).length})</button>`).join('')}</div>`);
  const rows = libList.filter(d => (!libCat || d.category === libCat) && `${d.title} ${d.description}`.includes(libQ));
  $('#libbody').innerHTML = cats.map(c => {
    const g = rows.filter(d => d.category === c);
    return g.length ? card(`<h3>${esc(c)}</h3>` + g.map(d => `<div class="m"><b>${esc(d.title)}</b><br><small>${esc(d.description)}</small><br>
      <small>${fmtSize(d.size)} | ${new Date(d.at).toLocaleDateString('th-TH')}</small><br>${btn('เปิดอ่าน', `openDoc(${d.id})`)}${btn('ดาวน์โหลด', `openDoc(${d.id},1)`, 'alt')}
      ${me.role === 'admin' ? btn('ลบ', `libDelete(${d.id})`, 'alt') : ''}</div>`).join('')) : '';
  }).join('') || card('ยังไม่มีเอกสาร');
}
async function openDoc(id, dl) {
  const w = dl ? null : window.open('', '_blank'); // เปิดหน้าต่างก่อน เพื่อไม่ให้มือถือบล็อกป๊อปอัป
  const r = await fetch(`/api/library/${id}/file`, {headers: {Authorization: token}});
  if (!r.ok) { w?.close(); return alert('เปิดไฟล์ไม่ได้'); }
  const url = URL.createObjectURL(await r.blob());
  if (dl) { const a = document.createElement('a'); a.href = url; a.download = (libList.find(d => d.id === id)?.title || 'document') + '.pdf'; a.click(); }
  else w.location = url;
}
async function libUpload(e) {
  e.preventDefault();
  const f = $('#lf').files[0];
  if (f.size > 30 * 1048576) return alert('ไฟล์ใหญ่เกิน 30 MB');
  const r = await fetch('/api/library', {method: 'POST', body: f, headers: {Authorization: token, 'Content-Type': 'application/pdf',
    'x-title': encodeURIComponent($('#lt').value), 'x-category': encodeURIComponent($('#lc').value), 'x-desc': encodeURIComponent($('#ld').value)}});
  const d = await r.json().catch(() => ({}));
  if (!r.ok) return alert(d.error || 'อัปโหลดไม่สำเร็จ');
  libView();
}
async function libDelete(id) { if (confirm('ลบเอกสารนี้?')) { await api(`library/${id}/delete`, {}); libView(); } }

const goLib = go;
go = async t => { await goLib(t); if (t === 'lib') await libView(); };
