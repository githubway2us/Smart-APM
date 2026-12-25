// แปลงตาราง (อาร์เรย์ของแถว) จากไฟล์ส่งออก พม.สมาร์ท เป็นข้อมูลเคส
// ตั้งใจไม่นำเข้า: เลขบัตรประชาชน ข้อมูลบัญชี/ผู้รับเงิน ข้อมูลสมาชิกครอบครัว และความเห็นวินิจฉัย
const V_MONTHS = {'ม.ค.':0,'ก.พ.':1,'มี.ค.':2,'เม.ย.':3,'พ.ค.':4,'มิ.ย.':5,'ก.ค.':6,'ส.ค.':7,'ก.ย.':8,'ต.ค.':9,'พ.ย.':10,'ธ.ค.':11};
const V_DISTRICTS = ['เมืองนครปฐม','กำแพงแสน','นครชัยศรี','ดอนตูม','บางเลน','สามพราน','พุทธมณฑล'];

function parseThaiDate(v) {
  const m = String(v ?? '').match(/(\d{1,2})\s+(\S+)\s+(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m || !(m[2] in V_MONTHS)) return null;
  const y = +m[3] > 2400 ? +m[3] - 543 : +m[3];
  return Date.UTC(y, V_MONTHS[m[2]], +m[1], +(m[4] || 0) - 7, +(m[5] || 0)); // เวลาไทย UTC+7
}
function parseAddress(a) {
  const text = String(a ?? '').replace(/\s+/g, ' ').trim();
  let district = V_DISTRICTS.find(d => text.includes(d)) || (/(อ\.|อำเภอ)\s*เมือง|\sเมือง\s/.test(text) ? 'เมืองนครปฐม' : '');
  const key = district === 'เมืองนครปฐม' && !text.includes(district) ? 'เมือง' : district;
  const before = key ? text.split(key)[0].trim() : '';
  const tag = text.match(/(?:ต\.|ตำบล)\s*(\S+)/);
  return {district, area: tag ? tag[1] : (before.split(' ').pop() || '').replace(/^\d.*$/, '')}; // ตำบลมักอยู่ก่อนอำเภอ
}
function parseVsmart(aoa) {
  const h = aoa.findIndex(r => r.some(c => String(c).trim() === 'เลขที่คำร้อง'));
  if (h < 0) throw new Error('ไม่พบหัวคอลัมน์ "เลขที่คำร้อง" ไฟล์นี้ไม่ใช่รูปแบบ พม.สมาร์ท');
  const top = aoa[h], sub = aoa[h + 1] || [], col = {};
  top.forEach((_, i) => { const n = String(sub[i] || top[i] || '').trim(); if (n && !(n in col)) col[n] = i; });
  const need = ['วันที่แจ้งเรื่อง', 'ชื่อ-นามสกุล', 'ที่อยู่ปัจจุบัน', 'พิกัด'];
  const miss = need.filter(n => !(n in col));
  if (miss.length) throw new Error('ไม่พบคอลัมน์: ' + miss.join(', '));
  return aoa.slice(h + 2).filter(r => String(r[col['เลขที่คำร้อง']] ?? '').trim()).map(r => {
    const g = k => String(r[col[k]] ?? '').replace(/_x000D_/g, '').trim();
    const xy = g('พิกัด').match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
    const {district, area} = parseAddress(g('ที่อยู่ปัจจุบัน'));
    const help = g('ความช่วยเหลือที่ต้องการ'), money = g('จำนวนเงิน');
    return {ext_ref: g('เลขที่คำร้อง'), source: g('ที่มา'), at: parseThaiDate(g('วันที่แจ้งเรื่อง')), urgent: g('กรณีฉุกเฉิน') === 'ใช่',
      ctype: g('ประเภทเคส'), name: g('ชื่อ-นามสกุล'), phone: g('โทรศัพท์มือถือ') || g('โทรศัพท์'), address: g('ที่อยู่ปัจจุบัน'), district, area,
      lat: xy ? +xy[1] : null, lng: xy ? +xy[2] : null, problem: help || 'ไม่ระบุ',
      detail: g('สภาพปัญหาความเดือดร้อน'), needs: [g('ประเภทเคส'), help && 'ขอ: ' + help, money && money !== '0' && `จำนวน ${money} บาท`].filter(Boolean).join(' | ')};
  });
}
