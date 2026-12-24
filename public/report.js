document.head.insertAdjacentHTML('beforeend', `<style>
#report{overflow-x:auto}#report table{width:100%;border-collapse:collapse;margin-bottom:12px}#report td,#report th{border:1px solid #c98ba3;padding:5px;text-align:left;vertical-align:top}
#report img{max-width:48%;margin:1%}
@media print{header,nav,#map,.noprint{display:none!important}body{background:#fff}main{max-width:none;padding:0}.card{border:0;padding:0}#report{overflow:visible}tr,img{break-inside:avoid}}
</style>`);

const dashForm = () => `<div class="card noprint"><h3>แดชบอร์ดและรายงาน</h3>
  <select id="type" onchange="makeReport()"><option value="sum">สรุปผลการดำเนินงาน</option><option value="case">รายงานรายเคส</option><option value="staff">รายงานกำลังพล</option></select>
  <input id="rcase" placeholder="เลขเคส เช่น CASE-2570-00001" onchange="makeReport()">
  <label>ตั้งแต่<input type="date" id="from" onchange="makeReport()"></label><label>ถึง<input type="date" id="to" onchange="makeReport()"></label>
  <label><input type="checkbox" id="hide" onchange="makeReport()">ปกปิดรูปและข้อความรายละเอียด</label>
  ${btn('ส่งออก Word','toWord()')}${btn('พิมพ์ / บันทึก PDF','window.print()','alt')}</div>
  <div class="card" id="report" contenteditable="true"></div>`;

const table = (head, rows) => `<table border="1" cellspacing="0" cellpadding="4" width="100%"><tr>${head.map(x => `<th>${x}</th>`).join('')}</tr>${
  rows.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}">ไม่มีข้อมูล</td></tr>`}</table>`;
const date = t => t ? new Date(t).toLocaleString('th-TH', {dateStyle:'medium', timeStyle:'short'}) : '-';
const avg = a => a.length ? (a.reduce((x, y) => x + y, 0) / a.length / 3600000).toFixed(1) + ' ชม.' : '-';
const pct = (n, d) => d ? `${n}/${d} (${Math.round(n * 100 / d)}%)` : '-';
function group(list, key, title) {
  const m = {};
  list.forEach(c => m[c[key] || 'ไม่ระบุ'] = (m[c[key] || 'ไม่ระบุ'] || 0) + 1);
  const max = Math.max(...Object.values(m), 1);
  return `<h3>${title}</h3>` + table([title, 'จำนวน', 'สัดส่วน'], Object.entries(m).sort((a, b) => b[1] - a[1])
    .map(([k, n]) => [esc(k), n, '█'.repeat(Math.ceil(n / max * 15))]));
}

let reportNo = 0;
async function makeReport() {
  const no = ++reportNo, type = $('#type').value, hide = $('#hide').checked;
  $('#rcase').hidden = type !== 'case';
  $('#report').innerHTML = 'กำลังจัดทำรายงาน...';
  const q = new URLSearchParams({type, from: $('#from').value, to: $('#to').value, case: $('#rcase').value, photos: type === 'case' && !hide ? 1 : 0});
  const {cases: cs, users: us} = await api('report?' + q);
  if (no !== reportNo || !$('#report')) return;
  const period = `ช่วงเวลา: ${esc($('#from').value || 'เริ่มระบบ')} ถึง ${esc($('#to').value || 'ปัจจุบัน')} | จัดทำเมื่อ ${date(Date.now())}`;
  const workers = us.filter(u => ['apm','mun'].includes(u.role));
  let h = `<h2>สำนักงานพัฒนาสังคมและความมั่นคงของมนุษย์จังหวัดนครปฐม</h2><p>${period}</p>`;
  if (type === 'sum') {
    const visited = cs.filter(c => c.visits.length), today = new Date().toLocaleDateString('sv-SE');
    h += '<h3>ตัวชี้วัดผลการดำเนินงาน</h3>' + table(['ตัวชี้วัด','ผล'], [
      ['เคสทั้งหมด', cs.length], ['เคสเร่งด่วน', cs.filter(c => c.urgent).length],
      ['เคสที่ได้รับการเยี่ยมแล้ว', pct(visited.length, cs.length)],
      ['เคสที่เยี่ยมตั้งแต่ 2 ครั้ง (ติดตามผล)', pct(visited.filter(c => c.visits.length > 1).length, visited.length)],
      ['เคสที่ปิดแล้ว', pct(cs.filter(c => c.status === 'ปิดเคส').length, cs.length)],
      ['เวลาเฉลี่ยจากรับเรื่องถึงมอบหมาย', avg(cs.filter(c => c.at && c.assigned_at).map(c => c.assigned_at - c.at))],
      ['เวลาเฉลี่ยจากรับเรื่องถึงบันทึกเยี่ยมครั้งแรก', avg(visited.filter(c => c.at).map(c => c.visits[0].at - c.at))],
      ['เคสยังไม่ได้เยี่ยมเกิน 7 วัน', cs.filter(c => !c.visits.length && c.at && Date.now() - c.at > 7 * 864e5).length],
      ['จำนวนครั้งการเยี่ยมสะสมของเคสในรายงาน', cs.reduce((n, c) => n + c.visits.length, 0)]]);
    h += group(cs, 'status', 'สถานะ') + group(cs, 'problem', 'ประเภทปัญหา') + group(cs, 'district', 'อำเภอ') + group(cs, 'area', 'ตำบล') + group(cs, 'source', 'แหล่งข้อมูล');
    h += '<h3>ผลการปฏิบัติงานรายบุคคล</h3>' + table(['ชื่อ','ประเภท','งานที่ได้รับ','ครั้งที่บันทึกเยี่ยม','จำนวนเคส','ชั่วโมงสแตนด์บาย'],
      workers.filter(u => u.jobs || u.visits).sort((a, b) => b.visits - a.visits).slice(0, 100).map(u => [esc(u.name), ROLE[u.role], u.jobs, u.visits, u.cases, u.hours.toFixed(1)])) + '<small>แสดง 100 อันดับแรกที่มีงานหรือการเยี่ยม</small>';
    h += '<h3>บทวิเคราะห์และข้อเสนอ</h3><p>(พิมพ์เพิ่มตรงนี้ เช่น ผลก่อนใช้ระบบเทียบหลังใช้ระบบ ปัญหาที่พบ และการขยายผล)</p>';
  }
  if (type === 'staff') {
    h += `<h3>รายงานกำลังพล ทั้งหมด ${us.length} คน</h3>` + table(['ประเภท','ทั้งหมด','ใช้งาน','กำลังสแตนด์บาย'], ['apm','mun','officer','head'].map(r => {
      const x = us.filter(u => u.role === r);
      return [ROLE[r], x.length, x.filter(u => u.status === 'active').length, x.filter(u => u.status === 'active' && u.ready).length];
    })) + table(['รหัส','ชื่อ','ประเภท','พื้นที่','โทร','สถานะบัญชี'], us.slice(0, 500).map(u => [esc(u.code || '-'), esc(u.name), ROLE[u.role] || '-', esc(u.area), esc(u.phone), u.status === 'active' ? 'ใช้งาน' : u.status === 'pending' ? 'รออนุมัติ' : 'ระงับ']));
  }
  if (type === 'case') {
    const c = cs[0];
    const text = v => hide ? '(ปกปิด)' : esc(v || '-');
    h += !c ? '<p>ไม่พบเคสในช่วงเวลานี้</p>' : `<h3>รายงานเคส ${esc(c.code)}</h3>` + table(['หัวข้อ','รายละเอียด'], [
      ['ประเภทปัญหา', esc(c.problem)], ['แหล่งข้อมูล', esc(c.source)], ['อำเภอ', esc(c.district)], ['ตำบล', esc(c.area)], ['วันที่รับเรื่อง', date(c.at)],
      ['สถานะ', esc(c.status)], ['รายละเอียด', text(c.detail)], ['ข้อมูลที่ต้องการสอบ', text(c.needs)]])
      + `<h3>ประวัติการเยี่ยม ${c.visits.length} ครั้ง</h3>` + c.visits.map((v, i) => `<h4>ครั้งที่ ${i + 1} วันที่ ${date(v.at)}</h4>
        <p>ผู้บันทึก: ${esc(v.code)} ${esc(v.name)}</p><p>${text(v.detail)}</p>
        <p>${(v.images || []).map(src => `<img src="${src}" width="280" alt="ภาพการเยี่ยม">`).join(' ')}</p>`).join('');
  }
  $('#report').innerHTML = h;
}
function toWord() {
  const doc = `\ufeff<html><head><meta charset="utf-8"><style>body{font-family:'TH SarabunPSK',sans-serif;font-size:16pt}table{border-collapse:collapse}th,td{border:1px solid #000;padding:4px}</style></head><body>${$('#report').innerHTML}</body></html>`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([doc], {type:'application/msword'}));
  a.download = `smart-apm-${$('#type').value}-${new Date().toLocaleDateString('sv-SE')}.doc`;
  a.click();
}
