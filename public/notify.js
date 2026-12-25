document.head.insertAdjacentHTML('beforeend', `<style>
nav{overflow-x:auto;scroll-behavior:smooth;scrollbar-width:thin;scrollbar-color:var(--p) var(--l)}
nav button.sel{background:var(--p);color:#fff}
nav .arrow{position:sticky;z-index:2;flex:0 0 34px;background:#3d1426;color:#fff;font-size:1.4rem;padding:0}
.badge{display:inline-block;min-width:20px;margin-left:4px;border-radius:10px;background:#d50000;color:#fff;font-size:.75rem;line-height:20px}
#toasts{position:fixed;top:10px;left:10px;right:10px;max-width:420px;margin:auto;z-index:3000}
#toasts button{background:#3d1426;box-shadow:0 4px 14px #0005;text-align:left}
#warn{background:#fff3cd;border:2px solid #e0a100;font-weight:600}
</style>`);
document.body.insertAdjacentHTML('beforeend', '<div id="toasts" role="status"></div>');
let seen = null, jobsPrev = 0, note = {chats: [], jobs: []};

function toast(text, to) {
  const b = document.createElement('button');
  b.textContent = text + ' (แตะเพื่อเปิด)';
  b.onclick = () => { b.remove(); go(to); };
  $('#toasts').append(b);
  setTimeout(() => b.remove(), 8000);
}
function paint() {
  const unread = note.chats.reduce((n, c) => n + c.n, 0);
  document.querySelectorAll('nav button:not(.arrow)').forEach(b => {
    const key = b.getAttribute('onclick').split("'")[1];
    const n = key === 'chat' ? unread : key === 'jobs' ? (note.jobsN ?? note.jobs.length) : 0;
    b.dataset.label ??= b.textContent;
    b.innerHTML = b.dataset.label + (n ? `<span class="badge">${n > 99 ? '99+' : n}</span>` : '');
    b.classList.toggle('sel', key === tab);
  });
  document.querySelectorAll('#view select[onchange^="chatWith"] option').forEach(o => {
    o.dataset.label ??= o.textContent;
    const c = note.chats.find(x => x.thread === +o.value);
    o.textContent = o.dataset.label + (c ? ` (ใหม่ ${c.n})` : '');
  });
  $('#warn')?.remove();
  if (tab === 'jobs' && (note.jobsN ?? note.jobs.length)) $('#view').insertAdjacentHTML('afterbegin', `<div class="card" id="warn">${
    staff ? (me.role === 'head' ? 'มีงานรออนุมัติหรือรอตรวจผล' : 'มีเคสรอมอบหมายหรือส่งกลับแก้ไข') : 'มีแผนสั่งการใหม่ กรุณาลงวันนัด'} ${note.jobsN ?? note.jobs.length} รายการ</div>`);
}
async function poll() {
  const r = await fetch('/api/notify', {headers: {Authorization: token}}).catch(() => null);
  if (!r?.ok) return;
  note = await r.json();
  const now = new Set(note.chats.map(c => `chat:${c.thread}:${c.last}`));
  const fresh = [...now].filter(k => !seen?.has(k));
  if (fresh.length) toast('มีข้อความใหม่ในแชท', 'chat');
  const n = note.jobsN ?? note.jobs.length, jobs = seen ? Math.max(0, n - jobsPrev) : n;
  if (jobs) toast(`มีงานรอดำเนินการ${seen ? 'เข้ามาใหม่' : ''} ${jobs} รายการ`, 'jobs');
  jobsPrev = n; seen = now;
  paint();
}

const goBefore = go, chatBefore = loadChat;
let started = false;
go = async t => {
  await goBefore(t);
  if (!started) {
    started = true;
    const arrow = (s, side, d) => `<button type="button" class="arrow" style="${side}:0" aria-label="เลื่อนเมนู" onclick="$('#nav').scrollBy(${d},0)">${s}</button>`;
    $('#nav').insertAdjacentHTML('afterbegin', arrow('‹', 'left', -200));
    $('#nav').insertAdjacentHTML('beforeend', arrow('›', 'right', 200));
    setInterval(poll, 7000); poll();
  }
  if (t === 'acc') {
    const line = u => `<div><b>${esc(u.code || 'รอออกรหัส')}</b> | ลำดับ ${u.id} | ชื่อผู้ใช้: ${esc(u.username)}</div>`;
    const cards = $('#view').querySelectorAll(':scope > .card'), others = users.filter(u => u.id !== me.id);
    others.forEach((u, i) => cards[i]?.insertAdjacentHTML('afterbegin', line(u)));
    $('#view').insertAdjacentHTML('afterbegin', card('บัญชีของฉัน' + line(users.find(u => u.id === me.id))));
  }
  paint();
};
loadChat = async () => {
  await chatBefore();
  if (tab !== 'chat' || document.hidden || (staff && !chatWith)) return;
  if (note.chats.some(c => !staff || c.thread === chatWith)) { await api('chat/read', {user: chatWith}); await poll(); }
};
