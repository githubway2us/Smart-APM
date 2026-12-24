let teamSel = new Set(), tRows = [], tTimer;
const T_ORDERS = ['ลงพื้นที่ตรวจสอบข้อเท็จจริงและประเมินความต้องการของผู้รับบริการ', 'เยี่ยมติดตามผลการช่วยเหลือ', 'ประสานส่งต่อสิทธิและสวัสดิการที่เกี่ยวข้อง'];
const baseMode = mode, basePick = pick, basePickAll = pickAll, baseRefilter = refilter;

mode = m => { baseMode(m); if (m === 'new') teamUI(); };
pick = (id, on) => { basePick(id, on); loadTeamSoon(); };
pickAll = () => { basePickAll(); loadTeamSoon(); };
refilter = () => { baseRefilter(); const d = $('#fd').value; if ($('#td') && d) $('#td').value = d; loadTeamSoon(); };
const loadTeamSoon = () => { clearTimeout(tTimer); tTimer = setTimeout(loadTeam, 400); };

function teamUI() {
  teamSel.clear();
  $('#bulk').innerHTML = card(`<h3>เลือกทีม</h3><div id="tsum"></div>
    <div class="two">${distSelect($('#fd').value, 'id="td" onchange="loadTeam()"', 'ทุกอำเภอ', '')}
      <select id="tr" onchange="loadTeam()"><option value="">อพม. + เทศบาล</option><option value="apm">อพม.</option><option value="mun">เทศบาล</option></select></div>
    <div class="two"><select id="ts" onchange="loadTeam()"><option value="dist">เรียงตามระยะใกล้เคส</option><option value="name">เรียงตามชื่อ</option></select>
      <select id="tx" onchange="loadTeam()"><option value="0">ทุกระยะ</option>${[3,5,10,20,50].map(k => `<option value="${k}">ไม่เกิน ${k} กม.</option>`).join('')}</select></div>
    <label><input type="checkbox" id="tready" onchange="loadTeam()">เฉพาะที่สแตนด์บายอยู่</label>
    <label><input type="checkbox" id="tnoprev" onchange="loadTeam()">ไม่รวมทีมเดิมของเคสที่ส่งกลับ</label>
    <input id="tq" type="search" placeholder="ค้นหาชื่อหรือรหัส" oninput="loadTeamSoon()">
    <div id="tl" style="max-height:360px;overflow:auto"></div>
    <div class="two">${btn('ใกล้สุด 5 คน','nearTeam(5)','alt')}${btn('เลือกที่แสดงทั้งหมด','allTeam()','alt')}${btn('ล้างที่เลือก','clearTeam()','alt')}</div>`)
    + card(`<h3>ข้อสั่งการ</h3>${T_ORDERS.map((t, i) => btn(t, `$('#order').value+=T_ORDERS[${i}]+'\\n'`, 'alt')).join('')}
      <textarea id="order" rows="4" placeholder="ข้อสั่งการ"></textarea>
      <label>กำหนดแล้วเสร็จ<input type="date" id="due"></label>
      <label><input type="checkbox" id="split">แบ่งเคสให้คนละส่วน (ไม่ติ๊ก = ทุกคนร่วมทุกเคส)</label>
      ${btn('ส่งแผน (<span class="cnt">0</span> เคส)', 'sendBulk()')}`);
  loadTeam();
}
async function loadTeam() {
  if (!$('#tl')) return;
  const r = await api('team/candidates', {case_ids: [...picks], district: $('#td').value, role: $('#tr').value, sort: $('#ts').value,
    radius: +$('#tx').value, ready: $('#tready').checked, q: $('#tq').value});
  const prev = new Set(J.plans.filter(p => picks.has(p.case_id) && p.status === 'ส่งกลับแก้ไข').flatMap(p => p.team.map(t => t.code)));
  tRows = r.rows.filter(u => !($('#tnoprev').checked && prev.has(u.code)));
  $('#tsum').innerHTML = `<small>เคสที่เลือก ${r.n} | พบ ${r.total} คน (แสดง ${tRows.length}) | เลือกทีมแล้ว <b>${teamSel.size}</b> คน<br>
    ${r.n ? (r.grouped ? 'เคสมาก: ระยะวัดถึงจุดกึ่งกลางกลุ่มเคส' : 'ระยะเส้นตรงถึงเคสที่เลือก (ไม่ใช่ระยะตามถนน)') : 'เลือกเคสด้านล่างเพื่อดูระยะทาง'}</small>`;
  const st = u => u.online ? '🟢 ออนไลน์' : u.ready ? '⚪ สแตนด์บาย' : '⚫ ไม่ได้สแตนด์บาย';
  $('#tl').innerHTML = tRows.map(u => `<label class="row"><input type="checkbox" ${teamSel.has(u.id) ? 'checked' : ''} onchange="tpick(${u.id},this.checked)">
    <div><b>${esc(u.name)}</b> ${ROLE[u.role]} ${esc(u.code)}${prev.has(u.code) ? ' <b style="color:#d50000">ทีมเดิม</b>' : ''}<br><small>อ.${esc(u.district || '-')} ${esc(u.area)} | งานค้าง ${u.load} | ${st(u)}</small><br>
    ${u.min == null ? `<small>${r.n ? 'ยังไม่ได้ตั้งจุดประจำพื้นที่' : ''}</small>`
      : u.per ? u.per.map(p => `<small>${esc(p.code)}: <b>${p.km.toFixed(1)} กม.</b></small>`).join('<br>')
      : `<small>ใกล้สุด <b>${u.min.toFixed(1)} กม.</b>${r.n > 1 ? ` | เฉลี่ย ${u.avg.toFixed(1)} กม.` : ''}</small>`}</div></label>`).join('') || 'ไม่พบผู้ปฏิบัติงานตามเงื่อนไข';
}
function tpick(id, on) { on ? teamSel.add(id) : teamSel.delete(id); loadTeam(); }
function nearTeam(n) { tRows.filter(u => u.min != null).slice(0, n).forEach(u => teamSel.add(u.id)); loadTeam(); }
function allTeam() { tRows.forEach(u => teamSel.add(u.id)); loadTeam(); }
function clearTeam() { teamSel.clear(); loadTeam(); }

sendBulk = async () => {
  if (!picks.size) return alert('เลือกเคสก่อน');
  if (!teamSel.size) return alert('เลือกทีมก่อน');
  if (!$('#order').value.trim()) return alert('เขียนข้อสั่งการ');
  if (!confirm(`สร้างแผน ${picks.size} เคส มอบหมายทีม ${teamSel.size} คน${$('#split').checked ? ' (แบ่งเคสให้คนละส่วน)' : ''}?`)) return;
  const due = $('#due').value;
  const {n} = await api('bulk/plans', {case_ids: [...picks], team: [...teamSel], split: $('#split').checked,
    detail: $('#order').value.trim() + (due ? `\nกำหนดแล้วเสร็จ: ${due}` : '')});
  alert(`สร้างแล้ว ${n} แผน`); jobs();
};
