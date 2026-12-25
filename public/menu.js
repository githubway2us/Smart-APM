const APP_VERSION = '1.0.0';
document.head.insertAdjacentHTML('beforeend', `<style>
#auth{display:flex;flex-direction:column;min-height:calc(100vh - 52px)}#auth .credit{margin-top:auto;padding-top:20px;font-size:.8rem;color:#8a4a62}
.logoph{height:110px;border-radius:50%;background:linear-gradient(145deg,#f06292,#c2185b);color:#fff;font-size:2.2rem;font-weight:600;display:flex;align-items:center;justify-content:center;margin:0 auto 8px}
nav{display:none!important}main{padding-bottom:96px}
#dock{position:fixed;bottom:0;left:0;right:0;z-index:1000;display:flex;background:#ffffffee;backdrop-filter:blur(12px);border-top:1px solid #f6cbd9;padding:6px 4px calc(6px + env(safe-area-inset-bottom))}
#dock button,.ic{background:none;color:#7a3a52;border:0;margin:0;padding:2px 0;position:relative;font-size:.7rem;flex:1;min-width:0}
#dock button span.i{display:block;font-size:1.6rem;line-height:1.2}#dock button.sel{color:var(--p);font-weight:600}
#launcher{position:fixed;inset:0;z-index:2500;background:linear-gradient(160deg,#fce4ec,#f8bbd0);overflow:auto;padding:calc(env(safe-area-inset-top) + 24px) 16px 100px}
#launcher .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:22px 10px;max-width:520px;margin:auto}
.ic{display:flex;flex-direction:column;align-items:center;gap:6px;color:#3d1426;font-size:.78rem;padding:0}
.ic .tile{position:relative;width:62px;height:62px;border-radius:16px;background:linear-gradient(145deg,#f06292,#c2185b);display:flex;align-items:center;justify-content:center;font-size:1.9rem;box-shadow:0 3px 8px #c2185b55}
.ic.sel .tile{outline:3px solid #3d1426}.tile .badge{position:absolute;top:-6px;right:-6px;margin:0}#dock .badge{position:absolute;top:0;right:18%;margin:0}
#launcher .ver{text-align:center;margin-top:36px;font-size:.8rem;color:#6a2c44}
</style>`);

const menus = () => [
  ['home','🏠', staff ? 'ภาพรวม' : 'สถานะ'], ...(staff ? [['board','📊','Dashboard'], ['new','➕','เคสใหม่']] : []),
  ['jobs','📋','งาน'], ['chat','💬','แชท'], ['cal','📅','ปฏิทิน'], ['trip','🧭','แผนเดินทาง'], ['place','📍','จุดพิกัด'], ['lib','📚','คลังความรู้'], ['guide','📖','คู่มือ'],
  ...(['admin', 'head'].includes(me.role) ? [['cases','🗂','จัดการเคส'], ['dash','📈','รายงาน'], ['present','🎞','นำเสนอ']] : []), ...(me.role === 'admin' ? [['acc','👥','บัญชี'], ['backup','💾','สำรองข้อมูล']] : []), ['me','👤','โปรไฟล์']];
const DOCK = ['home','jobs','chat','cal'];
const badgeOf = k => k === 'chat' ? note.chats.reduce((n, c) => n + c.n, 0) : k === 'jobs' ? (note.jobsN ?? note.jobs.length) : k === 'trip' ? note.reports || 0 : 0;

function buildMenu() {
  const all = menus();
  document.body.insertAdjacentHTML('beforeend', `<div id="dock">${DOCK.map(k => { const m = all.find(x => x[0] === k);
      return `<button type="button" data-k="${k}" onclick="go('${k}')"><span class="i">${m[1]}</span>${m[2]}</button>`; }).join('')}
      <button type="button" onclick="toggleMenu(true)"><span class="i">▦</span>เมนู</button></div>
    <div id="launcher" hidden><div class="grid">${all.map(([k, i, n]) => `<button type="button" class="ic" data-k="${k}" onclick="toggleMenu(false);go('${k}')">
        <span class="tile">${i}</span>${n}</button>`).join('')}
      <button type="button" class="ic" onclick="if(confirm('ออกจากระบบ?'))location.reload()"><span class="tile">🚪</span>ออกจากระบบ</button></div>
      <div class="ver">Smart APM Connect เวอร์ชั่น ${APP_VERSION}<br>ผู้พัฒนา: เจ้าหน้าที่ระบบงานคอมพิวเตอร์ สนง.พมจ.นฐ</div>
      <div style="max-width:520px;margin:20px auto 0"><button type="button" class="alt" onclick="toggleMenu(false)">ปิดเมนู</button></div></div>`);
}
function toggleMenu(on) { $('#launcher').hidden = !on; }
function markMenu() {
  document.querySelectorAll('#dock [data-k], #launcher [data-k]').forEach(b => {
    b.classList.toggle('sel', b.dataset.k === tab);
    b.querySelector('.badge')?.remove();
    const n = badgeOf(b.dataset.k);
    if (n) (b.querySelector('.tile') || b).insertAdjacentHTML('beforeend', `<span class="badge">${n > 99 ? '99+' : n}</span>`);
  });
}
const goMenu = go, paintMenu = paint;
paint = () => { paintMenu(); if ($('#dock')) markMenu(); };
go = async t => {
  if (!$('#dock')) buildMenu();
  await goMenu(t);
  markMenu();
};
