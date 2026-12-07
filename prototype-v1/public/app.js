// DerinChat arayüzü — çerçevesiz, tek dosya.
{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const time = s => { const d = new Date(String(s).replace(' ', 'T') + 'Z'); return isNaN(d) ? '' : d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }); };

async function api(path, opts = {}) {
  const r = await fetch(path, { method: opts.method || 'GET', headers: opts.body ? { 'content-type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || `Hata ${r.status}`), { status: r.status });
  return data;
}

let me = null, view = 'ai', registering = false, es = null;

// ---------- Başlangıç
async function boot() {
  try { me = await api('/api/me'); } catch { return show('auth'); }
  if (!me.team) return show('onboard');
  show('app');
  $('#who').textContent = `${me.user.name} · ${me.team.name}${me.captain ? ' · kaptan' : ''}`;
  setView(sessionStorage.getItem('dc_view') || 'ai');
  loadTodos(); loadAi(); loadTeam();
  connect();
}
function show(id) { for (const s of ['auth', 'onboard', 'app']) $('#' + s).hidden = s !== id; }

// ---------- Giriş / kayıt
$('#authSwitch').onclick = () => {
  registering = !registering;
  $('#nameRow').hidden = !registering;
  $('#authBtn').textContent = registering ? 'Kayıt ol' : 'Giriş yap';
  $('#authHint').textContent = registering ? 'Yeni hesap oluştur.' : 'Hesabına giriş yap.';
  $('#authSwitch').textContent = registering ? 'Hesabın var mı? Giriş yap' : 'Hesabın yok mu? Kayıt ol';
  $('#authErr').textContent = '';
};
$('#authForm').onsubmit = async e => {
  e.preventDefault();
  try {
    await api(registering ? '/api/register' : '/api/login', { method: 'POST',
      body: { name: $('#aName').value, email: $('#aEmail').value, password: $('#aPass').value } });
    boot();
  } catch (err) { $('#authErr').textContent = err.message; }
};
document.querySelectorAll('[data-logout]').forEach(b => b.onclick = async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); location.reload(); });

// ---------- Takım kur / katıl
$('#joinForm').onsubmit = async e => { e.preventDefault(); try { await api('/api/team/join', { method: 'POST', body: { code: $('#joinCode').value } }); boot(); } catch (err) { $('#onbErr').textContent = err.message; } };
$('#teamForm').onsubmit = async e => { e.preventDefault(); try { await api('/api/team', { method: 'POST', body: { name: $('#teamName').value } }); boot(); } catch (err) { $('#onbErr').textContent = err.message; } };

// ---------- Sekmeler
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => setView(b.dataset.view));
function setView(v) {
  if (v === 'todos' && matchMedia('(min-width: 821px)').matches) v = 'ai';
  view = v; sessionStorage.setItem('dc_view', v);
  document.body.dataset.view = v;
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  $('#view-ai').hidden = v !== 'ai';
  $('#view-team').hidden = v !== 'team';
  $('#view-settings').hidden = v !== 'settings';
  if (v === 'settings') loadSettings();
  if (v === 'team') scrollEnd('#teamMsgs');
  if (v === 'ai') scrollEnd('#aiMsgs');
}
const scrollEnd = sel => requestAnimationFrame(() => { const el = $(sel); el.scrollTop = el.scrollHeight; });

// ---------- Mesaj çizimi
const chips = meta => meta?.added?.length
  ? `<div class="chips">${meta.added.map(t => `<span class="chip">+ Todo: ${esc(t.text)}</span>`).join('')}</div>` : '';
const withMentions = s => esc(s).replace(/(^|\s)(@derinai)\b/gi, '$1<span class="mention">$2</span>');

function renderAi(list) {
  $('#aiMsgs').innerHTML = list.length ? list.map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'ai'}">
    ${m.role === 'user' ? '' : `<span class="by">DerinAI${m.meta?.provider ? ` · ${esc(m.meta.provider)}` : ''}<span class="time">${time(m.created_at)}</span></span>`}${esc(m.content)}${chips(m.meta)}</div>`).join('')
    : `<div class="empty"><h2>Merhaba ${esc(me.user.name)}</h2><p>Bana aklındaki işleri anlat. Yapılacak bir şey geçerse düzgün bir cümleye çevirip todo listesine eklerim.</p></div>`;
  scrollEnd('#aiMsgs');
}
async function loadAi() { renderAi(await api('/api/ai/messages')); }

$('#aiForm').onsubmit = async e => {
  e.preventDefault();
  const text = $('#aiInput').value.trim(); if (!text) return;
  $('#aiInput').value = ''; grow($('#aiInput'));
  const box = $('#aiMsgs'); box.querySelector('.empty')?.remove();
  box.insertAdjacentHTML('beforeend', `<div class="msg me">${esc(text)}</div><div class="msg ai" id="pending"><span class="by">DerinAI</span>düşünüyor…</div>`);
  scrollEnd('#aiMsgs');
  try { await api('/api/ai/messages', { method: 'POST', body: { text } }); await loadAi(); }
  catch (err) { $('#pending').textContent = err.message; }
};

let teamList = [];
function renderTeam() {
  $('#teamMsgs').innerHTML = teamList.length ? teamList.map(m => {
    const mine = m.user_id === me.user.id, ai = m.user_id === null;
    return `<div class="msg ${mine ? 'me' : ai ? 'ai' : ''}"><span class="by">${mine ? 'Sen' : esc(m.who)}${ai && m.meta?.for ? ` → ${esc(m.meta.for)}` : ''}<span class="time">${time(m.created_at)}</span></span>${withMentions(m.content)}${chips(m.meta)}</div>`;
  }).join('') : `<div class="empty"><p>Takım sohbeti boş. İlk mesajı yaz; yardım lazımsa <b>@derinai</b> diye başla.</p></div>`;
  scrollEnd('#teamMsgs');
}
async function loadTeam() { teamList = await api('/api/team/messages'); renderTeam(); }

$('#teamForm2').onsubmit = async e => {
  e.preventDefault();
  const text = $('#teamInput').value.trim(); if (!text) return;
  $('#teamInput').value = ''; grow($('#teamInput'));
  try { await api('/api/team/messages', { method: 'POST', body: { text } }); } catch (err) { alertLine('#teamMsgs', err.message); }
};

// Enter gönderir, Shift+Enter alt satır
for (const [ta, form] of [['#aiInput', '#aiForm'], ['#teamInput', '#teamForm2']]) {
  $(ta).addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $(form).requestSubmit(); } });
  $(ta).addEventListener('input', () => grow($(ta)));
}
function grow(t) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 160) + 'px'; }
function alertLine(sel, msg) { $(sel).insertAdjacentHTML('beforeend', `<p class="err">${esc(msg)}</p>`); }

// ---------- Todo'lar
async function loadTodos() {
  const list = await api('/api/todos');
  const open = list.filter(t => !t.done), done = list.filter(t => t.done);
  const row = t => `<li class="todo ${t.done ? 'done' : ''}">
    <input type="checkbox" ${t.done ? 'checked' : ''} ${t.mine ? '' : 'disabled title="Yalnızca ekleyen kişi işaretleyebilir"'} data-id="${t.id}" aria-label="Bitti">
    <div><div class="t">${esc(t.text)}</div>
      <div class="meta">${t.author ? (t.mine ? 'Sen ekledin' : `${esc(t.author)} ekledi`) : 'Takımdan'} · ${t.source === 'manual' ? 'elle' : t.source === 'team_chat' ? '@derinai' : 'DerinAI sohbeti'}${t.raw_text ? ` · <span title="${esc(t.raw_text)}">kaynak cümle</span>` : ''}</div></div>
    ${t.mine ? `<button class="del" data-del="${t.id}" aria-label="Sil" title="Sil">×</button>` : '<span></span>'}</li>`;
  $('#todoList').innerHTML = open.map(row).join('') || '<li class="muted">Açık todo yok.</li>';
  $('#doneList').innerHTML = done.map(row).join('');
  $('#doneSum').textContent = `Bitenler (${done.length})`;
  $('#todoCount').textContent = open.length ? `${open.length} açık` : '';
}
$('#view-todos').addEventListener('change', async e => {
  if (e.target.matches('input[type=checkbox][data-id]')) await api(`/api/todos/${e.target.dataset.id}`, { method: 'PATCH', body: { done: e.target.checked } }).catch(err => alert(err.message));
});
$('#view-todos').addEventListener('click', async e => {
  const id = e.target.dataset?.del;
  if (id) await api(`/api/todos/${id}`, { method: 'DELETE' }).catch(() => {});
});
$('#todoForm').onsubmit = async e => {
  e.preventDefault(); const text = $('#todoInput').value.trim(); if (!text) return;
  $('#todoInput').value = ''; await api('/api/todos', { method: 'POST', body: { text } });
};

// ---------- Ayarlar
let presets = {};
async function loadSettings() {
  me = await api('/api/me');
  $('#teamInfo').innerHTML = `<b>${esc(me.team.name)}</b>${me.team.invite_code ? ` · davet kodu: <code>${esc(me.team.invite_code)}</code>` : ''}`;
  $('#members').innerHTML = me.members.map(u => `<li>${esc(u.name)} <span class="muted">${esc(u.email)}</span>${u.id === me.team.captain_id ? '<span class="badge">kaptan</span>' : ''}</li>`).join('');
  $('#provCard').hidden = !me.captain;
  if (me.captain) {
    if (!Object.keys(presets).length) {
      presets = await api('/api/presets');
      $('#pPreset').innerHTML = Object.entries(presets).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join('');
      fillPreset();
    }
    const provs = await api('/api/providers');
    $('#provs').innerHTML = provs.map(p => `<li class="prov ${p.is_main ? 'main' : ''}">
      <div><b>${esc(p.label)}</b> ${p.is_main ? '<span class="badge">ana AI</span>' : ''}<div class="muted">${esc(p.model)}${p.key_hint ? ` · anahtar ${esc(p.key_hint)}` : ''}</div><div class="muted" id="test-${p.id}"></div></div>
      <div class="acts">${p.is_main ? '' : `<button data-main="${p.id}">Ana AI yap</button>`}<button data-test="${p.id}">Test et</button><button data-pdel="${p.id}">Sil</button></div></li>`).join('')
      || '<li class="muted">Henüz hesap yok. Hesap eklenene kadar DerinAI "deneme modunda" çalışır (kural tabanlı todo yakalama).</li>';
  }
  const notes = await api('/api/memory');
  $('#notes').innerHTML = notes.map(n => `<li class="note"><div class="nm"><span>${esc(n.kind)}${n.owner ? ` · ${esc(n.owner)}` : ' · takım'}</span>
    ${n.mine || me.captain ? `<button data-forget="${n.id}">Unut</button>` : ''}</div><b>${esc(n.title)}</b><p>${esc(n.body)}</p>
    ${n.links.length ? `<div class="muted">${n.links.map(l => `[[${esc(l)}]]`).join(' ')}</div>` : ''}</li>`).join('') || '<li class="muted">Hafıza boş.</li>';
}
function fillPreset() {
  const p = presets[$('#pPreset').value];
  $('#pLabel').value = p.label; $('#pModel').value = p.model; $('#pUrl').value = p.base_url || '';
  $('#pUrlRow').hidden = p.kind !== 'openai_compat';
  $('#pKey').parentElement.hidden = p.kind === 'demo';
}
$('#pPreset').onchange = fillPreset;
$('#provForm').onsubmit = async e => {
  e.preventDefault(); $('#provErr').textContent = '';
  try {
    await api('/api/providers', { method: 'POST', body: { preset: $('#pPreset').value, label: $('#pLabel').value, model: $('#pModel').value, base_url: $('#pUrl').value, api_key: $('#pKey').value } });
    $('#pKey').value = ''; loadSettings();
  } catch (err) { $('#provErr').textContent = err.message; }
};
$('#view-settings').addEventListener('click', async e => {
  const d = e.target.dataset || {};
  if (d.main) { await api(`/api/providers/${d.main}/main`, { method: 'POST' }); loadSettings(); }
  if (d.pdel && confirmInline(e.target)) { await api(`/api/providers/${d.pdel}`, { method: 'DELETE' }); loadSettings(); }
  if (d.test) {
    const out = $(`#test-${d.test}`); out.textContent = 'Deneniyor…';
    const r = await api(`/api/providers/${d.test}/test`, { method: 'POST' });
    out.textContent = r.ok ? `Çalışıyor: ${r.reply}` : `Hata: ${r.error}`;
  }
  if (d.forget) { await api(`/api/memory/${d.forget}`, { method: 'DELETE' }); loadSettings(); }
});
// Silmeden önce ikinci tık ister (tarayıcı confirm penceresi yerine)
function confirmInline(btn) {
  if (btn.dataset.sure) return true;
  btn.dataset.sure = '1'; btn.textContent = 'Emin misin?';
  setTimeout(() => { delete btn.dataset.sure; btn.textContent = 'Sil'; }, 3000);
  return false;
}

// ---------- Canlı güncellemeler
function connect() {
  es?.close();
  es = new EventSource('/api/stream');
  es.onmessage = e => {
    const ev = JSON.parse(e.data);
    if (ev.type === 'todos') loadTodos();
    if (ev.type === 'team_message') loadTeam();
    if (ev.type === 'ai_typing') $('#aiTyping').hidden = !ev.on;
    if (ev.type === 'members' && view === 'settings') loadSettings();
  };
}

boot();
}
