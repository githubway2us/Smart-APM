document.head.insertAdjacentHTML('beforeend', `<style>body{touch-action:pan-x pan-y}
.cal{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;text-align:center}.cal button{padding:6px 0;margin:0;min-width:0}
.cal button.has{background:var(--p);color:#fff}</style>`);
// กันซูมทั้งหน้าบน iOS (แผนที่ยังซูมด้วยนิ้วได้ตามปกติ)
document.addEventListener('gesturestart', e => e.preventDefault());

const ymd = d => d.toLocaleDateString('sv-SE');
let month = new Date(), items = [], route = [], stops = [];

async function calView() {
  const [ev, plans] = await Promise.all([api('events'), api('plans/appoints?month=' + ymd(month).slice(0, 7))]);
  items = ev.map(e => ({...e, kind: 'นัดสำคัญ'}));
  plans.filter(p => p.status !== 'ปิดเคส').forEach(p => [[p.appoint, 'นัดสอบเคส'], [p.next_date, 'นัดติดตาม']].forEach(([d, kind]) => {
    if (d) items.push({date: d.slice(0,10), time: d.slice(11,16), kind, title: `${p.case_code} ${p.problem}`, detail: p.team.map(t => t.name).join(', ')});
  }));
  drawCal();
}
function drawCal(day) {
  const y = month.getFullYear(), m = month.getMonth(), key = d => ymd(new Date(y, m, d));
  let cells = ['อา','จ','อ','พ','พฤ','ศ','ส'].map(x => `<b>${x}</b>`).join('') + '<span></span>'.repeat(new Date(y, m, 1).getDay());
  for (let d = 1; d <= new Date(y, m+1, 0).getDate(); d++)
    cells += `<button type="button" class="${items.some(i => i.date === key(d)) ? 'has' : 'alt'}" onclick="drawCal('${key(d)}')">${d}</button>`;
  const list = items.filter(i => day ? i.date === day : i.date.startsWith(key(1).slice(0,7))).sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time));
  const who = [['all','ทุกคน'],['apm','อพม.'],['mun','เทศบาล'],['officer','เจ้าหน้าที่ พมจ.']];
  $('#view').innerHTML = card(`<div class="two">${btn('‹','shiftMonth(-1)','alt')}<b>${month.toLocaleDateString('th-TH',{month:'long',year:'numeric'})}</b>${btn('›','shiftMonth(1)','alt')}</div><div class="cal">${cells}</div>`)
    + card(list.map(i => `<div class="m"><b>${new Date(i.date).toLocaleDateString('th-TH',{dateStyle:'medium'})} ${esc(i.time)}</b> ${i.kind}<br>${esc(i.title)}<br>${esc(i.detail)}
      ${i.id && me.role === 'head' ? btn('ลบ',`delEvent(${i.id})`,'alt') : ''}</div>`).join('') || 'ไม่มีนัดหมาย')
    + (me.role === 'head' ? `<form class="card" onsubmit="addEvent(event)"><h3>เพิ่มนัดสำคัญ</h3><input type="date" name="date" value="${day || ''}" required><input type="time" name="time">
      <input name="title" placeholder="หัวข้อ" required><textarea name="detail" placeholder="รายละเอียด"></textarea>
      <div>ผู้ที่มองเห็น: ${who.map(([v,n]) => `<label><input type="checkbox" name="roles" value="${v}">${n} </label>`).join('')}</div>
      ${distSelect('', '', 'ทุกอำเภอ', '')}<button>บันทึกนัด</button></form>` : '');
}
function shiftMonth(n) { month = new Date(month.getFullYear(), month.getMonth()+n, 1); calView(); }
async function addEvent(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  await api('events', {...Object.fromEntries(f), roles: f.getAll('roles').join(',')});
  calView();
}
async function delEvent(id) { if (confirm('ลบนัดหมายนี้?')) { await api(`events/${id}/delete`, {}); calView(); } }

async function tripView() {
  const [plans, reports, u] = await Promise.all([api('plans'), api('reports'), api('profile')]);
  stops = plans.filter(p => ['มอบหมายแล้ว','นัดหมายแล้ว'].includes(p.status)).slice(0, 100);
  route = [];
  $('#map').hidden = false; map.invalidateSize();
  stops.forEach(p => dot(p, '#c2185b', `${p.case_code} ${p.problem}`));
  $('#view').innerHTML = card('<h3>เคสที่ได้รับมอบหมาย</h3>' + (stops.map(p => `<label style="display:block"><input type="checkbox" class="st" value="${p.id}">${esc(p.case_code)} ${esc(p.problem)} ${esc(p.area)}</label>`).join('') || 'ยังไม่มี')
      + btn('สร้างแผนร่างการเดินทาง',`makeRoute(${u.lat ?? 'null'},${u.lng ?? 'null'})`,'alt') + '<div id="links"></div>')
    + `<div class="card"><h3>ส่งแผนงานให้หัวหน้า</h3><input type="date" id="pd" value="${ymd(new Date())}"><textarea id="pb" rows="6" placeholder="รายละเอียดแผนการทำงาน"></textarea>${btn('ส่งรายงานแผนงาน','sendReport()')}</div>`
    + card('<h3>แผนงานที่ส่ง</h3>' + (reports.map(r => `<div class="m"><b>${esc(r.code)} ${esc(r.name)}</b> วันที่ ${esc(r.plan_date)}<div style="white-space:pre-wrap">${esc(r.body)}</div>
      ${r.ack_at ? `รับทราบ ${new Date(r.ack_at).toLocaleString('th-TH')} ${esc(r.comment)}` : me.role === 'head' ? btn('รับทราบ',`ack(${r.id})`) : 'รอหัวหน้ารับทราบ'}</div>`).join('') || 'ยังไม่มี'));
}
// เรียงจุดถัดไปที่ใกล้ที่สุด (ระยะเส้นตรง ไม่ใช่ระยะตามถนน)
function makeRoute(lat, lng) {
  const ids = [...document.querySelectorAll('.st:checked')].map(e => +e.value);
  const left = stops.filter(p => ids.includes(p.id) && p.lat != null);
  if (!left.length) return alert('เลือกเคสอย่างน้อย 1 รายการ');
  let at = lat == null ? left[0] : {lat, lng};
  const order = [];
  while (left.length) {
    left.sort((a,b) => map.distance(at, a) - map.distance(at, b));
    order.push(at = left.shift());
  }
  route.forEach(x => x.remove());
  const pts = [...(lat == null ? [] : [[lat, lng]]), ...order.map(p => [p.lat, p.lng])];
  route = [L.polyline(pts, {color:'#c2185b', dashArray:'8'}).addTo(layer)];
  map.fitBounds(route[0].getBounds(), {padding:[30,30]});
  let links = '';
  for (let i = 0; i < order.length; i += 4) { // Google Maps บนมือถือรับจุดแวะได้จำกัด
    const g = order.slice(i, i+4).map(p => `${p.lat},${p.lng}`), end = g.pop();
    links += `<p><a target="_blank" href="https://www.google.com/maps/dir/?api=1&destination=${end}&waypoints=${g.join('%7C')}">นำทางช่วงที่ ${i/4+1}</a></p>`;
  }
  $('#links').innerHTML = links;
  $('#pb').value = 'แผนการเดินทาง\n' + order.map((p,i) => `${i+1}. ${p.case_code} ${p.problem} ${p.area || ''}`).join('\n');
}
async function sendReport() { await api('reports', {plan_date: $('#pd').value, body: $('#pb').value}); alert('ส่งแล้ว'); go('trip'); }
async function ack(id) { const comment = prompt('ความเห็น (เว้นว่างได้)'); if (comment === null) return; await api(`reports/${id}/ack`, {comment}); go('trip'); }

const goPrev = go, paintPrev = paint;
let lastReports = 0;
paint = () => {
  paintPrev();
  const n = note.reports || 0, b = $('#nav [data-trip]');
  if (b && n) b.insertAdjacentHTML('beforeend', `<span class="badge">${n}</span>`);
  if (n > lastReports) toast(`มีแผนงานรอรับทราบ ${n} รายการ`, 'trip');
  lastReports = n;
};
go = async t => {
  await goPrev(t);
  if (!$('#nav [data-trip]')) {
    $('#nav .arrow:last-child').insertAdjacentHTML('beforebegin', `<button class="alt" onclick="go('cal')">ปฏิทิน</button><button data-trip class="alt" onclick="go('trip')">แผนเดินทาง</button>`);
    paint();
  }
  if (t === 'cal') await calView();
  if (t === 'trip') await tripView();
};
