// พิจารณาแผน/เคสอย่างละเอียด (หัวหน้า): เปิดดูรายละเอียดเคสทั้งหมดก่อนอนุมัติ เลื่อนดูทีละรายการ และตัดสินใจได้ในหน้าเดียว
document.head.insertAdjacentHTML('beforeend', `<style>#review{position:fixed;inset:0;z-index:5500;background:#fff;color:#111;overflow:auto;padding:0 0 90px}
#review .rvbar{position:sticky;top:0;background:#c2185b;color:#fff;display:flex;gap:8px;align-items:center;padding:8px 12px;z-index:2}#review .rvbar button{width:auto;margin:0;padding:6px 14px;background:#fff;color:#c2185b}
#review .rvbody{max-width:820px;margin:auto;padding:12px}#review .m{background:#fce4ec;color:#111}#review h3{color:#c2185b;margin:14px 0 4px}#review table{width:100%;border-collapse:collapse}#review td{padding:3px 6px;vertical-align:top;border-bottom:1px solid #eee}
#review td:first-child{width:34%;color:#666}#review .rvact{position:fixed;bottom:0;left:0;right:0;background:#fff;border-top:2px solid #f6cbd9;padding:8px 12px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap;z-index:2}
#review .rvact button{width:auto;margin:0;padding:10px 20px}#review .pre{white-space:pre-wrap;background:#fafafa;border-radius:8px;padding:8px}</style>`);
let rv = {rows: [], i: 0, done: new Set()};
// หาลำดับถัดไป/ก่อนหน้าที่ยังไม่ได้ตัดสินใจ (คืน -1 ถ้าไม่มี)
const rvPick = (rows, done, i, dir) => { for (let k = i + dir; k >= 0 && k < rows.length; k += dir) if (!done.has(rows[k].id)) return k; return -1; };

function reviewOpen(i) {
  rv = {rows: shown.slice(), i, done: new Set()};
  document.body.insertAdjacentHTML('beforeend', '<div id="review"><div class="rvbar"><button type="button" onclick="reviewMove(-1)">‹ ก่อนหน้า</button><b id="rvn" style="flex:1;text-align:center"></b><button type="button" onclick="reviewMove(1)">ถัดไป ›</button><button type="button" onclick="reviewClose()">ปิด</button></div><div class="rvbody" id="rvbody"></div><div class="rvact" id="rvact"></div></div>');
  reviewShow();
}
function reviewClose() { $('#review')?.remove(); if (tab === 'jobs' && staff) { picks.clear(); fetchRows(); } }
function reviewMove(dir) {
  const k = dir ? (rv.rows[rv.i + dir] ? rv.i + dir : -1) : -1; if (k < 0) return alert(dir < 0 ? 'เป็นรายการแรกแล้ว' : 'เป็นรายการสุดท้ายแล้ว');
  rv.i = k; reviewShow();
}
async function reviewShow() {
  const row = rv.rows[rv.i], body = $('#rvbody'); if (!row) return;
  $('#rvn').textContent = `${rv.i + 1} / ${rv.rows.length}${rv.done.has(row.id) ? ' ✔ ตัดสินใจแล้ว' : ''}`; $('#rvact').innerHTML = ''; body.innerHTML = 'กำลังโหลดรายละเอียด...';
  const [{case: c, plans}, tl] = await Promise.all([api(`cases/${row.case_id}/full`), api(`cases/${row.case_id}/timeline`)]);
  if (rv.rows[rv.i] !== row || !$('#review')) return;
  const tr = (k, v) => `<tr><td>${k}</td><td>${v || '-'}</td></tr>`, due = scDue(row.detail), others = plans.filter(p => p.id !== row.id);
  body.innerHTML = `<h2>${row.urgent ? '<span style="color:#d50000">ด่วน</span> ' : ''}${esc(c.code)} <small>(${esc(c.status)})</small></h2>
    <h3>ข้อมูลผู้ขอรับบริการ</h3><table>${tr('ชื่อ-นามสกุล', esc(c.client_name))}${tr('โทร', esc(c.client_phone))}${tr('ที่อยู่', esc(c.address))}${tr('อำเภอ / ตำบล', `${esc(c.district || '-')} / ${esc(c.area || '-')}`)}
      ${tr('แหล่งข้อมูล', esc(c.source))}${tr('ประเภทเคส', esc(c.ctype))}${tr('วันที่รับเรื่อง', scDate(c.at))}${tr('ตำแหน่ง', c.lat != null ? `<a target="_blank" href="https://www.google.com/maps?q=${+c.lat},${+c.lng}">เปิดแผนที่ (${(+c.lat).toFixed(5)}, ${(+c.lng).toFixed(5)})</a>` : '<b style="color:#d50000">ยังไม่มีพิกัด</b>')}</table>
    <h3>สภาพปัญหา</h3><div class="pre">${esc(c.problem)}\n\n${esc(c.detail || '(ไม่มีรายละเอียด)')}</div><h3>ข้อมูลที่ต้องการให้สอบ</h3><div class="pre">${esc(c.needs || '-')}</div>
    <h3>แผนที่เสนอ (${esc(row.code)} · ${esc(row.status)})</h3><table>${tr('ข้อสั่งการ', `<span style="white-space:pre-wrap">${esc(scOrder(row.detail))}</span>`)}${tr('กำหนดแล้วเสร็จ', esc(due))}${tr('ทีม', row.team.map(t => `${esc(t.name)} (${ROLE[t.role] || ''} ${esc(t.code)}) โทร ${esc(t.phone || '-')}`).join('<br>'))}
      ${tr('วันนัด', esc((row.appoint || '').replace('T', ' ')))}${tr('หมายเหตุ', esc(row.note))}</table>
    <h3>แผนอื่นของเคสนี้ (${others.length})</h3>${others.map(p => `<div class="m"><b>${esc(p.code)}</b> ${esc(p.status)}<br>${esc(scOrder(p.detail))}<br>ทีม: ${p.team.map(t => esc(t.name)).join(', ')}${p.note ? `<br>หมายเหตุ: ${esc(p.note)}` : ''}</div>`).join('') || '<small>ยังไม่มี</small>'}
    <h3>ประวัติการเยี่ยมก่อนหน้า</h3><div id="rvh">กำลังโหลด...</div>
    <details><summary><b>ไทม์ไลน์เคส</b></summary>${tl.map(e => `<div class="m"><small>${scDate(e.at)} ${esc(e.who)}</small><br>${esc(e.text)}</div>`).join('')}</details><div id="rvdup"></div>`;
  showHistory(c.id, 'rvh');
  if (c.client_name) api('cases/search?' + qs({q: c.client_name, size: 10})).then(r => { const d = r.rows.filter(x => x.id !== c.id); if ($('#rvdup') && d.length) $('#rvdup').innerHTML = `<h3 style="color:#d50000">⚠ เคสที่อาจซ้ำ (ชื่อผู้ยื่นตรงกัน)</h3>` + d.map(x => `<div class="m">${esc(x.code)} ${esc(x.problem)} <small>${esc(x.status)}</small></div>`).join(''); });
  const nextBtn = btn('ข้าม / ถัดไป ›', 'reviewMove(1)', 'alt'), head = me.role === 'head', open = !rv.done.has(row.id);
  $('#rvact').innerHTML = !open ? 'ตัดสินใจแล้ว ' + nextBtn
    : head && row.status === 'รออนุมัติ' ? btn('✅ อนุมัติ', "rvDecide('approve')") + btn('↩ ส่งกลับ (ใส่เหตุผล)', "rvDecide('reject')", 'alt') + nextBtn
    : head && row.status === 'รอตรวจผล' ? btn('ปิดเคส', "rvDecide('close')") + btn('ติดตามต่อ', "rvDecide('follow')", 'alt') + nextBtn
    : `<small>สถานะ "${esc(row.status)}" ไม่มีรายการที่ต้องตัดสินใจ</small> ` + nextBtn;
}
async function rvDecide(action) {
  const row = rv.rows[rv.i], body = {action};
  if (action === 'approve' && !confirm(`อนุมัติแผน ${row.code} ของเคส ${row.case_code}?`)) return;
  if (action === 'close' && !confirm(`ปิดเคส ${row.case_code}?`)) return;
  if (action === 'reject') { const n = prompt('เหตุผลที่ส่งกลับ (จำเป็น เจ้าหน้าที่จะเห็นเหตุผลนี้):'); if (!n || !n.trim()) return; body.note = n.trim(); }
  if (action === 'follow') { const d = prompt('วันนัดติดตาม (ปปปป-ดด-วว):'); if (!d || !d.trim()) return; body.next_date = d.trim(); }
  await api('plans/' + row.id, body); rv.done.add(row.id);
  const k = rvPick(rv.rows, rv.done, rv.i, 1), p = k < 0 ? rvPick(rv.rows, rv.done, rv.i, -1) : k;
  if (p < 0) { alert('ตัดสินใจครบทุกรายการในหน้านี้แล้ว'); return reviewClose(); }
  rv.i = p; reviewShow();
}
addEventListener('keydown', e => { if (!$('#review') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return; if (e.key === 'ArrowRight') reviewMove(1); else if (e.key === 'ArrowLeft') reviewMove(-1); else if (e.key === 'Escape') reviewClose(); });
