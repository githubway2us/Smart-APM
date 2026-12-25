// จัดการเคสรายเคส (หัวหน้า/แอดมิน): แก้ข้อมูล เปลี่ยนสถานะ ลบเคสซ้ำ ดูไทม์ไลน์ ประวัติเยี่ยม
let cm = {q: '', status: '', district: '', page: 0, total: 0}, cmTimer, cmSeq = 0;
async function cmView() {
  tab = 'cases'; layer.clearLayers(); $('#map').hidden = true;
  $('#view').innerHTML = card(`<h3>🗂 จัดการเคส</h3><input id="cmq" type="search" placeholder="ค้นหาเลขเคส ปัญหา ตำบล ชื่อผู้ยื่น" value="${esc(cm.q)}" oninput="clearTimeout(cmTimer);cmTimer=setTimeout(cmFilter,350)">
    <div class="two"><select id="cms" onchange="cmFilter()"><option value="">ทุกสถานะ</option>${SC_STATUS.map(s => `<option ${cm.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>${distSelect(cm.district, 'id="cmd" onchange="cmFilter()"', 'ทุกอำเภอ', '')}</div>`)
    + '<div id="cmdetail"></div><div id="cmlist"></div>';
  cmLoad();
}
function cmFilter() { cm.q = $('#cmq').value.trim(); cm.status = $('#cms').value; cm.district = $('#cmd').value; cm.page = 0; cmLoad(); }
async function cmLoad() {
  const seq = ++cmSeq, r = await api('cases/search?' + qs({q: cm.q, status: cm.status, district: cm.district, page: cm.page, size: 20}));
  if (seq !== cmSeq || !$('#cmlist')) return; cm.total = r.total;
  $('#cmlist').innerHTML = card(r.rows.map(c => `<div class="row"><div style="flex:1"><b>${c.urgent ? 'ด่วน ' : ''}${esc(c.code)}</b> ${esc(c.problem)}<br><small>${esc(c.status)} | อ.${esc(c.district || '-')} ${esc(c.area)}</small></div>${btn('เปิด', `cmOpen(${c.id})`)}</div>`).join('') || 'ไม่พบเคส')
    + scPager(cm.page, r.total, 20, 'cmTurn(-1)', 'cmTurn(1)');
}
const cmTurn = n => { cm.page = Math.max(0, Math.min(Math.ceil(cm.total / 20) - 1, cm.page + n)); cmLoad(); };
async function cmOpen(id) {
  const [{case: c, plans}, tl] = await Promise.all([api(`cases/${id}/full`), api(`cases/${id}/timeline`)]);
  const f = (k, label, v = c[k]) => `<label>${label}<input id="cm_${k}" value="${esc(v)}"></label>`, ta = (k, label) => `<label>${label}<textarea id="cm_${k}" rows="3">${esc(c[k])}</textarea></label>`;
  $('#cmdetail').innerHTML = card(`<h3>${esc(c.code)} <small>${esc(c.status)}</small></h3>
    ${f('problem', 'ประเภทปัญหา')}${f('source', 'แหล่งข้อมูล')}${f('ctype', 'ประเภทเคส')}<label>อำเภอ${distSelect(c.district, 'id="cm_district"', 'ไม่ระบุ', '')}</label>${f('area', 'ตำบล')}
    <label><input type="checkbox" id="cm_urgent" ${c.urgent ? 'checked' : ''}>เร่งด่วน</label>${ta('detail', 'รายละเอียด')}${ta('needs', 'ข้อมูลที่ต้องการให้สอบ')}
    ${f('client_name', 'ชื่อผู้ยื่น')}${f('client_phone', 'โทร')}${f('address', 'ที่อยู่')}${f('xy', 'พิกัด (ละติจูด, ลองจิจูด)', c.lat != null ? `${c.lat}, ${c.lng}` : '')}
    ${btn('บันทึกการแก้ไข', `cmSave(${c.id})`)}
    <div class="two">${c.status === 'ปิดเคส' ? '' : btn('ปิดเคส', `cmStatus(${c.id},'ปิดเคส')`, 'alt')}${btn('ย้ายกลับรอมอบหมาย', `cmStatus(${c.id},'รอมอบหมาย')`, 'alt')}${btn('ลบเคส', `cmDelete(${c.id})`, 'alt')}</div>`)
    + card('<h3>แผนงานและทีม</h3>' + (plans.map(p => `<div class="m"><b>${esc(p.code)}</b> ${esc(p.status)}<br>ข้อสั่งการ: ${esc(p.detail)}<br>ทีม: ${p.team.map(t => esc(`${t.code} ${t.name}`)).join(', ')}${p.note ? '<br>หมายเหตุ: ' + esc(p.note) : ''}</div>`).join('') || 'ยังไม่มีแผน') + `<small>อนุมัติ/ส่งกลับแผนทำที่เมนู งาน → ติดตามแผน</small>`)
    + card('<h3>ประวัติการเยี่ยม</h3><div id="cmh">กำลังโหลด...</div>')
    + card('<h3>ไทม์ไลน์</h3>' + tl.map(e => `<div class="m"><small>${scDate(e.at)} ${esc(e.who)}</small><br>${esc(e.text)}</div>`).join(''))
    + '<div class="card" id="cmdup"></div>';
  showHistory(c.id, 'cmh'); $('#cmdetail').scrollIntoView({behavior: 'smooth'});
  if (c.client_name) api('cases/search?' + qs({q: c.client_name, size: 10})).then(r => { const d = r.rows.filter(x => x.id !== c.id); if ($('#cmdup')) $('#cmdup').innerHTML = d.length ? `<h3>เคสที่อาจซ้ำ (ชื่อผู้ยื่นตรงกัน)</h3>` + d.map(x => `<div class="row"><span style="flex:1">${esc(x.code)} ${esc(x.problem)} <small>${esc(x.status)}</small></span>${btn('เปิด', `cmOpen(${x.id})`, 'alt')}</div>`).join('') : ''; });
}
async function cmSave(id) {
  const xy = $('#cm_xy').value.trim(), m = xy.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (xy && !m) return alert('รูปแบบพิกัด: 13.679481, 100.248346');
  if (!confirm('⚠ ยืนยันบันทึกการแก้ไขข้อมูลเคส?\nระบบบันทึกผู้แก้ไข เวลา และค่าก่อน-หลังไว้ในไทม์ไลน์\nกดยกเลิกเพื่อกลับไปแก้ไขต่อ')) return;
  const g = k => $('#cm_' + k).value;
  const r = await api(`cases/${id}/update`, {problem: g('problem'), source: g('source'), ctype: g('ctype'), district: g('district'), area: g('area'), urgent: $('#cm_urgent').checked,
    detail: g('detail'), needs: g('needs'), client_name: g('client_name'), client_phone: g('client_phone'), address: g('address'), lat: m ? m[1] : '', lng: m ? m[2] : ''});
  alert(r.changed ? `บันทึกแล้ว (แก้ไข ${r.changed} รายการ)` : 'ไม่มีการเปลี่ยนแปลง'); cmOpen(id); cmLoad();
}
async function cmStatus(id, status) {
  const reason = prompt(`⚠ ${status === 'ปิดเคส' ? 'ปิดเคสนี้ (แผนที่ค้างอยู่จะถูกปิดด้วย)' : 'ย้ายเคสกลับเป็น "รอมอบหมาย" (แผนที่ค้างอยู่จะเปลี่ยนเป็น "แทนที่แล้ว")'}\nระบุเหตุผล (กดยกเลิกเพื่อไม่ดำเนินการ):`);
  if (reason === null) return; if (!reason.trim()) return alert('ต้องระบุเหตุผล');
  await api(`cases/${id}/status`, {status, reason}); cmOpen(id); cmLoad();
}
async function cmDelete(id) {
  if (prompt('⚠ ลบเคสนี้พร้อมแผนงาน ประวัติเยี่ยม และรูปทั้งหมด ย้อนกลับไม่ได้ (ควรสำรองข้อมูลก่อน)\nพิมพ์ "ลบเคส" เพื่อยืนยัน') !== 'ลบเคส') return;
  await api(`cases/${id}/delete`, {confirm: 'ลบเคส'}); $('#cmdetail').innerHTML = ''; cmLoad();
}
const goCm = go;
go = async t => { await goCm(t); if (t === 'cases') await cmView(); };
