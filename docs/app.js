'use strict';
/* Deliverables Tracker — front end (no build step) */

const root = document.getElementById('root');
const modalRoot = document.getElementById('modal-root');
const drawerRoot = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'drawer-root' }));

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS_LABEL = { brief: 'Brief', in_progress: 'In progress', internal_review: 'Internal review', client_review: 'Client review', changes_requested: 'Changes requested', approved: 'Approved', delivered: 'Delivered' };
const CLIENT_LABEL = { brief: 'Planned', in_progress: 'In production', internal_review: 'In production', client_review: 'Ready for your review', changes_requested: 'Being revised', approved: 'Approved', delivered: 'Delivered' };
const TYPES = ['Video', 'Photo', 'Design', 'Animation', 'Social post', 'Copy', 'Audio', 'Web', 'Other'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const DONE = s => s === 'approved' || s === 'delivered';

const S = { data: null, filters: { q: '', status: '', project: '', type: '' }, filterWs: null, version: {}, showArchived: false };

/* ---------------- utils ---------------- */
/* api(method, url, body) lives in backend.js (Supabase) */
async function refresh() { S.data = await api('GET', '/state'); render(); }
function toast(msg, bad) {
  const el = document.createElement('div'); el.className = 't' + (bad ? ' bad' : ''); el.textContent = msg;
  document.getElementById('toast').appendChild(el); setTimeout(() => el.remove(), 3200);
}
const initials = s => String(s || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();
function daysUntil(date) { if (!date) return null; const d = new Date(date + 'T00:00'); const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((d - t) / 864e5); }
function fmtDate(date) { if (!date) return ''; const d = new Date(date + 'T00:00'); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }); }
function ago(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago'; if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  if (s < 604800) return Math.floor(s / 86400) + 'd ago'; return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
const isOverdue = d => d.dueDate && !DONE(d.status) && daysUntil(d.dueDate) < 0;
function dueHtml(d) {
  if (!d.dueDate) return '<span class="soft">—</span>';
  const n = daysUntil(d.dueDate);
  const cls = DONE(d.status) ? '' : n < 0 ? 'over' : n <= 3 ? 'soon' : '';
  const hint = DONE(d.status) ? '' : n < 0 ? ` · ${-n}d late` : n === 0 ? ' · today' : n === 1 ? ' · tomorrow' : '';
  return `<span class="due ${cls}">${fmtDate(d.dueDate)}${hint}</span>`;
}
const pill = (s, client) => `<span class="pill" style="--c:var(--s-${s})">${(client ? CLIENT_LABEL : STATUS_LABEL)[s] || s}</span>`;
const prioTag = p => p && p !== 'normal' ? `<span class="tag ${p}">${p[0].toUpperCase() + p.slice(1)}</span>` : '';
function thumb(w, cls = '') {
  return `<span class="client-thumb ${cls}" style="--c:${esc(w?.color || '#18181b')}">${w?.logo ? `<img src="${esc(w.logo)}" alt="" style="background:${esc(w.logoBg || '#ffffff')};padding:${cls ? 6 : 2}px">` : esc(initials(w?.name))}</span>`;
}
const icons = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  plus: 'M12 5v14M5 12h14', x: 'M18 6 6 18M6 6l12 12', menu: 'M3 6h18M3 12h18M3 18h18',
  out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  ext: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  eyeoff: 'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  play: 'M5 3l14 9-14 9V3z', check: 'M20 6 9 17l-5-5', trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
};
const ic = (n, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[n]}"/></svg>`;
const opt = (v, label, sel) => `<option value="${esc(v)}" ${String(sel) === String(v) ? 'selected' : ''}>${esc(label)}</option>`;

/* ---------------- data helpers ---------------- */
const D = () => S.data;
const wsById = id => D().workspaces.find(w => w.id === id);
const delsOf = wid => D().deliverables.filter(d => d.workspaceId === wid);
const projsOf = wid => D().projects.filter(p => p.workspaceId === wid);
const projName = pid => D().projects.find(p => p.id === pid)?.name || '';
const versionsOf = d => d.versions || [];

/* ---------------- media / Frame.io ---------------- */
function embedFor(url) {
  let u; try { u = new URL(url); } catch { return null; }
  const h = u.hostname.replace(/^www\./, '');
  if (h === 'youtu.be') return { src: `https://www.youtube.com/embed/${u.pathname.slice(1)}`, kind: 'YouTube' };
  if (h.endsWith('youtube.com') && u.searchParams.get('v')) return { src: `https://www.youtube.com/embed/${u.searchParams.get('v')}`, kind: 'YouTube' };
  if (h === 'vimeo.com') { const vid = u.pathname.split('/').filter(Boolean)[0]; if (/^\d+$/.test(vid)) return { src: `https://player.vimeo.com/video/${vid}`, kind: 'Vimeo' }; }
  if (h === 'drive.google.com') { const m = u.pathname.match(/\/file\/d\/([^/]+)/); if (m) return { src: `https://drive.google.com/file/d/${m[1]}/preview`, kind: 'Google Drive' }; }
  if (h === 'f.io' || h.endsWith('frame.io')) return { src: url, kind: 'Frame.io' };
  if (/\.(png|jpe?g|webp|gif)$/i.test(u.pathname)) return { src: url, kind: 'Image', image: true };
  return { src: url, kind: 'Link', noEmbed: true };
}
function viewerHtml(v) {
  if (!v) return `<div class="viewer" data-src=""><div class="ph"><div><b>No version yet</b>Add a Frame.io share link to show the cut here.</div></div></div>`;
  const e = embedFor(v.url);
  if (!e || e.noEmbed) return `<div class="viewer" data-src="${esc(v.url)}"><div class="ph"><div><b>Preview not available</b>This link can't be shown inside the tracker.<br><br><a class="btn sm" target="_blank" rel="noopener" href="${esc(v.url)}">${ic('ext', 14)} Open link</a></div></div></div>`;
  if (e.image) return `<div class="viewer" data-src="${esc(v.url)}"><img src="${esc(e.src)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain"></div>`;
  return `<div class="viewer" data-src="${esc(v.url)}"><div class="ph"><div><b>Loading ${esc(e.kind)}…</b></div></div><iframe src="${esc(e.src)}" allow="autoplay; fullscreen; picture-in-picture; clipboard-write" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
}

/* ---------------- routing ---------------- */
function route() { const h = location.hash.slice(1) || '/'; const [p, q = ''] = h.split('?'); return { parts: p.split('/').filter(Boolean), q: new URLSearchParams(q) }; }
function setRoute(parts, q) { const qs = q && q.toString(); location.hash = '/' + parts.join('/') + (qs ? '?' + qs : ''); }
function openDel(id) { const r = route(); r.q.set('d', id); setRoute(r.parts, r.q); }
function closeDel() { const r = route(); r.q.delete('d'); setRoute(r.parts, r.q); }
window.addEventListener('hashchange', () => { document.querySelector('.app')?.classList.remove('nav-open'); render(); });

/* ---------------- boot / auth ---------------- */
async function boot() {
  try { S.data = await api('GET', '/state'); render(); }
  catch (e) {
    if (e.status !== 401) { root.innerHTML = `<div class="auth"><div class="auth-card"><h1>Can't load the portal</h1><p class="muted">${esc(e.message)}</p><button class="btn" onclick="location.reload()">Try again</button></div></div>`; return; }
    const st = await api('GET', '/status');
    st.needsSetup ? renderSetup() : renderLogin(st.agency);
  }
}
function renderLogin(agency) {
  drawerRoot.innerHTML = '';
  root.innerHTML = `<div class="auth"><form class="auth-card stack" id="login">
    ${agency?.logo ? `<img class="auth-logo" src="${esc(agency.logo)}" alt="">` : `<div class="client-thumb lg" style="--c:${esc(agency?.color || '#18181b')}">${esc(initials(agency?.name))}</div>`}
    <div><h1>Sign in</h1><p class="muted" style="margin:0">${esc(agency?.name || '')} · deliverables & reviews</p></div>
    <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="username" required></label>
    <label class="field"><span>Password</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
    <div class="err" id="err"></div>
    <button class="btn primary" style="width:100%;justify-content:center;height:40px">Sign in</button>
    <p class="small soft" style="margin:0">Forgot your password? Ask your agency contact to reset it.</p>
  </form></div>`;
  document.getElementById('login').onsubmit = async e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    try { await api('POST', '/login', f); location.hash = ''; boot(); } catch (err) { document.getElementById('err').textContent = err.message; }
  };
}
function renderSetup() {
  root.innerHTML = `<div class="auth"><form class="auth-card stack" id="setup">
    <div class="client-thumb lg">✦</div>
    <div><h1>Set up your tracker</h1><p class="muted" style="margin:0">Create the first agency admin account. You can add your team and client logins after.</p></div>
    <label class="field"><span>Agency name</span><input class="input" name="agencyName" required placeholder="e.g. Studio North"></label>
    <label class="field"><span>Your name</span><input class="input" name="name" required></label>
    <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="username" required></label>
    <label class="field"><span>Password (8+ characters)</span><input class="input" name="password" type="password" minlength="8" autocomplete="new-password" required></label>
    <div class="err" id="err"></div>
    <button class="btn primary" style="width:100%;justify-content:center;height:40px">Create admin & continue</button>
  </form></div>`;
  document.getElementById('setup').onsubmit = async e => {
    e.preventDefault();
    try { await api('POST', '/setup', Object.fromEntries(new FormData(e.target))); boot(); } catch (err) { document.getElementById('err').textContent = err.message; }
  };
}

/* ---------------- main render ---------------- */
function render() {
  if (!S.data) return;
  const ae = document.activeElement, focusId = ae && ae.id, sel = ae && 'selectionStart' in ae ? [ae.selectionStart, ae.selectionEnd] : null;
  const r = route();
  const me = D().me;

  if (me.role === 'client') {
    const w = D().workspaces[0];
    document.documentElement.style.setProperty('--accent', w?.color || '#18181b');
    root.innerHTML = w ? portalHtml(w, D(), false) : `<div class="auth"><div class="auth-card"><h1>No access yet</h1><p class="muted">Your account isn't linked to an active client. Contact your agency.</p><button class="btn" data-act="logout">Sign out</button></div></div>`;
    renderDrawer(r.q.get('d'), 'client');
  } else if (r.parts[0] === 'preview' && wsById(r.parts[1])) {
    const w = wsById(r.parts[1]);
    document.documentElement.style.setProperty('--accent', w.color || '#18181b');
    root.innerHTML = portalHtml(w, previewData(w), true);
    renderDrawer(r.q.get('d'), 'preview');
  } else {
    let accent = D().agency.color || '#18181b';
    if (r.parts[0] === 'c' && wsById(r.parts[1])) accent = wsById(r.parts[1]).color || accent;
    document.documentElement.style.setProperty('--accent', accent);
    root.innerHTML = shell(agencyPage(r));
    bindBoard();
    renderDrawer(r.q.get('d'), 'agency');
  }

  if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus(); if (sel && 'setSelectionRange' in el) try { el.setSelectionRange(...sel); } catch { } } }
}

/* ---------------- agency shell ---------------- */
function shell(content) {
  const d = D(), r = route();
  const active = r.parts[0] === 'c' ? r.parts[1] : (r.parts[0] || 'home');
  const list = d.workspaces.filter(w => S.showArchived || !w.archived).sort((a, b) => a.name.localeCompare(b.name));
  const archivedN = d.workspaces.filter(w => w.archived).length;
  return `<div class="app">
  <aside class="side">
    <div class="side-head">${d.agency.logo ? `<img src="${esc(d.agency.logo)}" alt="">` : thumb({ name: d.agency.name, color: d.agency.color })}<div class="name truncate">${d.agency.logo ? '' : esc(d.agency.name)}</div></div>
    <div class="side-scroll">
      <a class="nav-item ${active === 'home' ? 'active' : ''}" href="#/home">${ic('home')} All clients</a>
      <a class="nav-item ${active === 'team' ? 'active' : ''}" href="#/team">${ic('users')} Team & logins</a>
      <a class="nav-item ${active === 'settings' ? 'active' : ''}" href="#/settings">${ic('gear')} Agency settings</a>
      <div class="side-label">Clients <button class="icon-btn" style="width:24px;height:24px" data-act="new-client" title="Add a client tab">${ic('plus', 14)}</button></div>
      ${list.map(w => {
        const open = delsOf(w.id).filter(x => !DONE(x.status)).length;
        return `<a class="nav-item ${active === w.id ? 'active' : ''}" href="#/c/${w.id}/overview" style="${w.archived ? 'opacity:.5' : ''}">${thumb(w)}<span class="truncate">${esc(w.name)}</span>${open ? `<span class="count">${open}</span>` : ''}</a>`;
      }).join('')}
      <a class="nav-item muted" data-act="new-client">${ic('plus')} New client tab</a>
      ${archivedN ? `<a class="nav-item small soft" data-act="toggle-archived">${S.showArchived ? 'Hide' : 'Show'} archived (${archivedN})</a>` : ''}
    </div>
    <div class="side-foot"><div class="avatar">${esc(initials(d.me.name))}</div><div class="grow small"><div class="truncate"><b>${esc(d.me.name)}</b></div><div class="truncate muted">${esc(d.me.email)}</div></div><button class="icon-btn" data-act="logout" title="Sign out">${ic('out')}</button></div>
  </aside>
  <main class="main"><div class="topbar"><button class="icon-btn" data-act="nav">${ic('menu', 20)}</button><b>${esc(d.agency.name)}</b></div>${content}</main>
</div>`;
}

function agencyPage(r) {
  const [a, b, c] = r.parts;
  if (a === 'c' && wsById(b)) return clientPage(wsById(b), c || 'overview');
  if (a === 'team') return teamPage();
  if (a === 'settings') return settingsPage();
  return homePage();
}

/* ---------------- home (all clients) ---------------- */
function kpiTiles(dels) {
  const open = dels.filter(d => !DONE(d.status));
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  return `<div class="kpis">
    <div class="card kpi"><div class="v">${open.length}</div><div class="l">Active deliverables</div></div>
    <div class="card kpi wait"><div class="v">${dels.filter(d => d.status === 'client_review').length}</div><div class="l">Waiting on client</div></div>
    <div class="card kpi"><div class="v">${dels.filter(d => d.status === 'changes_requested').length}</div><div class="l">Changes requested</div></div>
    <div class="card kpi alert"><div class="v">${dels.filter(isOverdue).length}</div><div class="l">Overdue</div></div>
    <div class="card kpi"><div class="v">${dels.filter(d => DONE(d.status) && Date.parse(d.approvedAt || d.deliveredAt || d.updatedAt) >= monthStart).length}</div><div class="l">Approved this month</div></div>
  </div>`;
}
function activityHtml(items, showClient) {
  if (!items.length) return '<div class="empty">No activity yet</div>';
  return `<div class="activity">${items.map(a => {
    const w = showClient && wsById(a.workspaceId);
    return `<div class="act"><div class="avatar" style="${a.role === 'client' ? 'background:var(--accent);color:var(--accent-ink)' : ''}">${esc(initials(a.userName))}</div><div class="grow"><b>${esc(a.userName)}</b> ${esc(a.text)}<div class="small soft">${ago(a.at)}${w ? ' · ' + esc(w.name) : ''}</div></div></div>`;
  }).join('')}</div>`;
}
function homePage() {
  const d = D();
  const clients = d.workspaces.filter(w => !w.archived);
  const live = d.deliverables.filter(x => !wsById(x.workspaceId)?.archived);
  const upcoming = live.filter(x => !DONE(x.status) && x.dueDate && daysUntil(x.dueDate) <= 14).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 12);
  return `<div class="page">
    <div class="page-head"><div class="grow"><h1>All clients</h1><div class="meta">${clients.length} active client${clients.length === 1 ? '' : 's'}</div></div><button class="btn primary" data-act="new-client">${ic('plus')} New client</button></div>
    ${kpiTiles(live)}
    ${clients.length ? `<div class="card" style="margin-bottom:16px"><div class="table-wrap"><table class="t">
      <thead><tr><th>Client</th><th>Main contact</th><th>Active</th><th>Waiting on client</th><th>Overdue</th><th>Next due</th><th></th></tr></thead>
      <tbody>${clients.map(w => {
        const ds = delsOf(w.id), act = ds.filter(x => !DONE(x.status));
        const next = act.filter(x => x.dueDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
        const over = ds.filter(isOverdue).length, wait = ds.filter(x => x.status === 'client_review').length;
        return `<tr class="click" data-go="#/c/${w.id}/overview"><td><div class="row">${thumb(w)}<b>${esc(w.name)}</b></div></td>
          <td>${esc(w.contactName || '')}<div class="small muted">${esc(w.contactEmail || '')}</div></td>
          <td>${act.length}</td><td>${wait ? `<span class="tag high">${wait}</span>` : '<span class="soft">0</span>'}</td>
          <td>${over ? `<span class="tag urgent">${over}</span>` : '<span class="soft">0</span>'}</td>
          <td>${next ? `${esc(next.title)}<div class="small">${dueHtml(next)}</div>` : '<span class="soft">—</span>'}</td>
          <td style="text-align:right"><a class="btn sm ghost" href="#/preview/${w.id}" data-stop>${ic('eye', 14)} Portal</a></td></tr>`;
      }).join('')}</tbody></table></div></div>` : `<div class="card empty" style="padding:48px 16px"><h2 style="color:var(--text)">Add your first client</h2><p>Each client gets its own tab, logo, contact details and a branded review portal.</p><button class="btn primary" data-act="new-client">${ic('plus')} New client</button></div>`}
    <div class="two-col">
      <div class="card"><div class="card-head"><h2>Due in the next 14 days</h2></div>
        ${upcoming.length ? upcoming.map(x => `<a class="list-item" data-open="${x.id}" data-ws="${x.workspaceId}">${thumb(wsById(x.workspaceId))}<div class="grow"><div class="truncate"><b>${esc(x.title)}</b></div><div class="small muted">${esc(wsById(x.workspaceId)?.name)}${x.owner ? ' · ' + esc(x.owner) : ''}</div></div>${pill(x.status)}<div style="width:130px;text-align:right" class="small">${dueHtml(x)}</div></a>`).join('') : '<div class="empty">Nothing due soon</div>'}
      </div>
      <div class="card"><div class="card-head"><h2>Recent activity</h2></div>${activityHtml(d.activity.filter(a => wsById(a.workspaceId)).slice(0, 14), true)}</div>
    </div>
  </div>`;
}

/* ---------------- client workspace ---------------- */
function clientPage(w, tab) {
  if (S.filterWs !== w.id) { S.filters = { q: '', status: '', project: '', type: '' }; S.filterWs = w.id; }
  const tabs = [['overview', 'Overview'], ['board', 'Board'], ['list', 'All deliverables'], ['projects', 'Projects'], ['access', 'Client logins'], ['settings', 'Client settings']];
  const body = { overview: clientOverview, board: clientBoard, list: clientList, projects: clientProjects, access: clientAccess, settings: clientSettings }[tab] || clientOverview;
  return `<div class="page">
    <div class="page-head">${thumb(w, 'lg')}
      <div class="grow"><h1>${esc(w.name)} ${w.archived ? '<span class="tag">Archived</span>' : ''}</h1>
        <div class="meta">${w.contactName ? `<span>${esc(w.contactName)}</span>` : ''}${w.contactEmail ? `<a href="mailto:${esc(w.contactEmail)}">${esc(w.contactEmail)}</a>` : ''}${w.contactPhone ? `<span>${esc(w.contactPhone)}</span>` : ''}${w.website ? `<a href="${esc(w.website)}" target="_blank" rel="noopener">${esc(w.website.replace(/^https?:\/\//, ''))}</a>` : ''}</div></div>
      ${w.frameioProjectUrl ? `<a class="btn" href="${esc(w.frameioProjectUrl)}" target="_blank" rel="noopener">${ic('ext', 14)} Frame.io project</a>` : ''}
      <a class="btn" href="#/preview/${w.id}">${ic('eye', 14)} Preview client portal</a>
      <button class="btn primary" data-act="new-deliverable" data-ws="${w.id}">${ic('plus')} Deliverable</button>
    </div>
    <div class="tabs">${tabs.map(([k, l]) => `<a class="tab ${tab === k ? 'active' : ''}" href="#/c/${w.id}/${k}">${l}</a>`).join('')}</div>
    ${body(w)}
  </div>`;
}

function clientOverview(w) {
  const ds = delsOf(w.id);
  const attention = ds.filter(d => d.status === 'changes_requested' || isOverdue(d) || d.status === 'client_review').sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'));
  const acts = D().activity.filter(a => a.workspaceId === w.id).slice(0, 12);
  const users = D().users.filter(u => u.workspaceId === w.id);
  return `${kpiTiles(ds)}
  <div class="two-col">
    <div class="stack">
      <div class="card"><div class="card-head"><h2>Needs attention</h2><a class="btn sm ghost" href="#/c/${w.id}/board">Open board</a></div>
        ${attention.length ? attention.map(d => delRow(d)).join('') : '<div class="empty">All clear. Nothing waiting or overdue.</div>'}
      </div>
      <div class="card"><div class="card-head"><h2>Recent activity</h2></div>${activityHtml(acts)}</div>
    </div>
    <div class="stack">
      <div class="card card-pad"><h3 style="margin-bottom:12px">Client details</h3>
        <dl class="kv">
          <dt>Contact</dt><dd>${esc(w.contactName || '—')}</dd>
          <dt>Email</dt><dd>${w.contactEmail ? `<a href="mailto:${esc(w.contactEmail)}">${esc(w.contactEmail)}</a>` : '—'}</dd>
          <dt>Phone</dt><dd>${esc(w.contactPhone || '—')}</dd>
          <dt>Industry</dt><dd>${esc(w.industry || '—')}</dd>
          <dt>Address</dt><dd>${esc(w.address || '—')}</dd>
          <dt>Frame.io</dt><dd>${w.frameioProjectUrl ? `<a href="${esc(w.frameioProjectUrl)}" target="_blank" rel="noopener">Open project ↗</a>` : '—'}</dd>
          <dt>Files</dt><dd>${w.driveUrl ? `<a href="${esc(w.driveUrl)}" target="_blank" rel="noopener">Open folder ↗</a>` : '—'}</dd>
          <dt>Portal logins</dt><dd>${users.length ? users.map(u => esc(u.name)).join(', ') : `<a href="#/c/${w.id}/access">Add a client login</a>`}</dd>
        </dl>
        <div style="margin-top:12px"><a class="btn sm" href="#/c/${w.id}/settings">Edit details</a></div>
      </div>
      ${w.internalNotes ? `<div class="card card-pad" style="background:#fefce8;border-color:#fde68a"><h3>Internal notes</h3><p class="small" style="white-space:pre-wrap;margin:6px 0 0">${esc(w.internalNotes)}</p><div class="small soft" style="margin-top:6px">Agency only. Clients never see this.</div></div>` : ''}
    </div>
  </div>`;
}
function delRow(d, showWs) {
  return `<a class="list-item" data-open="${d.id}"><div class="grow"><div class="row"><span class="small soft">${esc(d.ref || '')}</span><b class="truncate">${esc(d.title)}</b>${prioTag(d.priority)}</div><div class="small muted">${esc([projName(d.projectId), d.type, d.owner].filter(Boolean).join(' · '))}</div></div>${pill(d.status)}<div style="width:130px;text-align:right" class="small">${dueHtml(d)}</div></a>`;
}

function filtered(w) {
  const f = S.filters, q = f.q.toLowerCase();
  return delsOf(w.id).filter(d =>
    (!q || [d.title, d.ref, d.specs, d.channel, d.owner, d.description].join(' ').toLowerCase().includes(q)) &&
    (!f.status || d.status === f.status) && (!f.project || d.projectId === f.project) && (!f.type || d.type === f.type));
}
function toolbar(w, withStatus) {
  const f = S.filters;
  return `<div class="toolbar">
    <input class="input search" id="f-q" data-filter="q" placeholder="Search deliverables…" value="${esc(f.q)}">
    <select class="input" data-filter="project">${opt('', 'All projects', f.project)}${projsOf(w.id).map(p => opt(p.id, p.name, f.project)).join('')}</select>
    <select class="input" data-filter="type">${opt('', 'All types', f.type)}${TYPES.map(t => opt(t, t, f.type)).join('')}</select>
    ${withStatus ? `<select class="input" data-filter="status">${opt('', 'All statuses', f.status)}${D().statuses.map(s => opt(s, STATUS_LABEL[s], f.status)).join('')}</select>` : ''}
    ${f.q || f.project || f.type || f.status ? `<button class="btn ghost sm" data-act="clear-filters">Clear</button>` : ''}
  </div>`;
}
function clientBoard(w) {
  const ds = filtered(w);
  return `${toolbar(w, false)}<div class="board">${D().statuses.map(s => {
    const items = ds.filter(d => d.status === s).sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'));
    return `<div class="col" data-status="${s}"><div class="col-head">${pill(s)}<span class="n">${items.length}</span></div>
      ${items.map(d => `<div class="dcard" draggable="true" data-id="${d.id}" data-open="${d.id}">
        <div class="row small soft"><span>${esc(d.ref || '')}</span><span class="grow"></span>${d.clientVisible === false ? `<span title="Hidden from client">${ic('eyeoff', 13)}</span>` : ''}${versionsOf(d).length ? `<span class="tag">v${versionsOf(d).length}</span>` : ''}</div>
        <div class="t1">${esc(d.title)}</div>
        <div class="meta">${d.type ? `<span class="tag">${esc(d.type)}</span>` : ''}${prioTag(d.priority)}${projName(d.projectId) ? `<span class="truncate">${esc(projName(d.projectId))}</span>` : ''}</div>
        <div class="meta" style="margin-top:6px"><span class="grow">${dueHtml(d)}</span>${d.owner ? `<span class="avatar" style="width:22px;height:22px;font-size:10px" title="${esc(d.owner)}">${esc(initials(d.owner))}</span>` : ''}</div>
      </div>`).join('')}
      ${s === 'brief' ? `<button class="btn ghost sm" style="width:100%;justify-content:center" data-act="new-deliverable" data-ws="${w.id}">${ic('plus', 14)} Add</button>` : ''}
    </div>`;
  }).join('')}</div>`;
}
function bindBoard() {
  document.querySelectorAll('.dcard[draggable]').forEach(c => {
    c.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', c.dataset.id); c.classList.add('dragging'); });
    c.addEventListener('dragend', () => c.classList.remove('dragging'));
  });
  document.querySelectorAll('.col[data-status]').forEach(col => {
    col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('drop'); });
    col.addEventListener('dragleave', () => col.classList.remove('drop'));
    col.addEventListener('drop', async e => {
      e.preventDefault(); col.classList.remove('drop');
      const id = e.dataTransfer.getData('text/plain'), d = D().deliverables.find(x => x.id === id);
      if (!d || d.status === col.dataset.status) return;
      d.status = col.dataset.status; render();
      try { await api('PUT', '/deliverables/' + id, { status: col.dataset.status }); await refresh(); } catch (err) { toast(err.message, true); refresh(); }
    });
  });
}
function clientList(w) {
  const ds = filtered(w).sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'));
  return `${toolbar(w, true)}<div class="card"><div class="table-wrap"><table class="t">
    <thead><tr><th>Ref</th><th>Deliverable</th><th>Project</th><th>Type</th><th>Status</th><th>Owner</th><th>Due</th><th>Ver.</th><th></th></tr></thead>
    <tbody>${ds.map(d => `<tr class="click" data-open="${d.id}">
      <td class="ref">${esc(d.ref || '')}</td><td><b>${esc(d.title)}</b> ${prioTag(d.priority)}<div class="small muted">${esc([d.specs, d.channel].filter(Boolean).join(' · '))}</div></td>
      <td>${esc(projName(d.projectId)) || '<span class="soft">—</span>'}</td><td>${esc(d.type || '')}</td><td>${pill(d.status)}</td>
      <td>${esc(d.owner || '')}</td><td>${dueHtml(d)}</td><td>${versionsOf(d).length ? 'v' + versionsOf(d).length : '<span class="soft">—</span>'}</td>
      <td class="soft">${d.clientVisible === false ? `<span title="Hidden from client">${ic('eyeoff', 14)}</span>` : ''}</td></tr>`).join('') || `<tr><td colspan="9" class="empty">No deliverables match.</td></tr>`}</tbody>
  </table></div></div>`;
}
function clientProjects(w) {
  const ps = projsOf(w.id);
  return `<div class="toolbar"><div class="grow muted">Group deliverables into campaigns, shoots or retainers.</div><button class="btn primary" data-act="new-project" data-ws="${w.id}">${ic('plus')} Project</button></div>
  <div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Project</th><th>Reference / PO</th><th>Status</th><th>Progress</th><th>Start</th><th>Due</th><th></th></tr></thead><tbody>
  ${ps.map(p => {
    const ds = delsOf(w.id).filter(d => d.projectId === p.id), done = ds.filter(d => DONE(d.status)).length, pct = ds.length ? Math.round(done / ds.length * 100) : 0;
    return `<tr><td><b>${esc(p.name)}</b><div class="small muted">${esc(p.description || '')}</div></td><td>${esc(p.reference || '')}</td>
      <td><span class="tag">${esc({ active: 'Active', on_hold: 'On hold', complete: 'Complete' }[p.status] || p.status)}</span></td>
      <td style="min-width:160px"><div class="row"><div style="flex:1;height:6px;background:#f0efed;border-radius:9px;overflow:hidden"><div style="width:${pct}%;height:100%;background:var(--accent)"></div></div><span class="small muted">${done}/${ds.length}</span></div></td>
      <td>${fmtDate(p.startDate) || '<span class="soft">—</span>'}</td><td>${fmtDate(p.dueDate) || '<span class="soft">—</span>'}</td>
      <td style="text-align:right;white-space:nowrap"><button class="btn sm ghost" data-act="filter-project" data-id="${p.id}" data-ws="${w.id}">View</button><button class="btn sm ghost" data-act="edit-project" data-id="${p.id}">Edit</button></td></tr>`;
  }).join('') || `<tr><td colspan="7" class="empty">No projects yet.</td></tr>`}
  </tbody></table></div></div>`;
}
function clientAccess(w) {
  const users = D().users.filter(u => u.workspaceId === w.id);
  return `<div class="two-col"><div class="card"><div class="card-head"><h2>Client logins</h2><button class="btn primary sm" data-act="new-login" data-ws="${w.id}">${ic('plus', 14)} Add login</button></div>
    <div class="table-wrap"><table class="t"><thead><tr><th>Name</th><th>Email</th><th>Last sign-in</th><th></th></tr></thead><tbody>
    ${users.map(u => `<tr><td><b>${esc(u.name)}</b><div class="small muted">${esc(u.title || '')}</div></td><td>${esc(u.email)}</td><td>${u.lastLogin ? ago(u.lastLogin) : '<span class="soft">Never</span>'}${u.disabled ? ' <span class="tag urgent">Disabled</span>' : ''}</td>
      <td style="text-align:right;white-space:nowrap"><button class="btn sm ghost" data-act="reset-pw" data-id="${u.id}">Reset password</button><button class="btn sm ghost" data-act="toggle-user" data-id="${u.id}">${u.disabled ? 'Enable' : 'Disable'}</button><button class="btn sm ghost danger" data-act="del-user" data-id="${u.id}">Remove</button></td></tr>`).join('') || `<tr><td colspan="4" class="empty">No client logins yet.</td></tr>`}
    </tbody></table></div></div>
    <div class="card card-pad stack"><h3>What clients can see</h3>
      <p class="small muted" style="margin:0">Clients only see their own portal, branded with this client's logo and colour.</p>
      <ul class="small" style="margin:0;padding-left:18px;line-height:1.8"><li>Deliverables marked <b>visible to client</b></li><li>Frame.io / video previews and version history</li><li>Comments, apart from <b>internal notes</b></li><li>Approve or request changes when an item is in <b>Client review</b></li></ul>
      <p class="small muted" style="margin:0">They never see owners, internal notes, other clients or hidden items.</p>
      <div><a class="btn sm" href="#/preview/${w.id}">${ic('eye', 14)} Preview their portal</a></div>
      <div class="small muted">Portal address: <span class="secret" style="padding:2px 6px">${esc(location.origin)}</span></div>
    </div></div>`;
}
function logoField(name, value, label = 'Logo') {
  return `<div class="field"><span class="small muted" style="display:block;margin-bottom:4px;font-weight:500">${label}</span><div class="logo-drop">
    <div class="logo-box" data-logo-preview="${name}">${value ? `<img src="${esc(value)}" alt="">` : 'No logo'}</div>
    <div class="stack" style="margin:0"><input type="hidden" name="${name}" value="${esc(value || '')}">
      <label class="btn sm" style="cursor:pointer">Upload image<input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" data-logo-input="${name}" hidden></label>
      ${value ? `<button type="button" class="btn sm ghost" data-logo-clear="${name}">Remove</button>` : ''}
      <div class="small soft">PNG or SVG with transparent background works best.</div></div></div></div>`;
}
function clientFields(w = {}) {
  return `${logoField('logo', w.logo)}
  <label class="field"><span>Client name *</span><input class="input" name="name" required value="${esc(w.name || '')}"></label>
  <div class="grid2"><label class="field"><span>Brand colour (buttons and accents in their portal)</span><input class="input" type="color" name="color" value="${esc(w.color || '#18181b')}" style="padding:2px 4px"></label>
  <label class="field"><span>Logo background (use a dark colour for light logos)</span><input class="input" type="color" name="logoBg" value="${esc(w.logoBg || '#ffffff')}" style="padding:2px 4px"></label></div>
  <div class="grid2"><label class="field"><span>Main contact</span><input class="input" name="contactName" value="${esc(w.contactName || '')}"></label>
  <label class="field"><span>Contact email</span><input class="input" type="email" name="contactEmail" value="${esc(w.contactEmail || '')}"></label></div>
  <div class="grid2"><label class="field"><span>Phone</span><input class="input" name="contactPhone" value="${esc(w.contactPhone || '')}"></label>
  <label class="field"><span>Industry</span><input class="input" name="industry" value="${esc(w.industry || '')}" placeholder="e.g. Spa & wellness"></label></div>
  <div class="grid2"><label class="field"><span>Website</span><input class="input" name="website" value="${esc(w.website || '')}"></label>
  <label class="field"><span>Address</span><input class="input" name="address" value="${esc(w.address || '')}"></label></div>
  <div class="grid2"><label class="field"><span>Frame.io project link</span><input class="input" name="frameioProjectUrl" value="${esc(w.frameioProjectUrl || '')}" placeholder="https://next.frame.io/…"></label>
  <label class="field"><span>Files folder (Drive / Dropbox)</span><input class="input" name="driveUrl" value="${esc(w.driveUrl || '')}"></label></div>`;
}
function clientSettings(w) {
  return `<form class="card card-pad stack" id="ws-form" data-ws="${w.id}" style="max-width:820px">
    <h2>Client profile</h2>
    ${clientFields(w)}
    <label class="field"><span>Welcome message on their portal</span><textarea class="input" name="welcomeMessage" placeholder="e.g. Here's everything we're producing for your spring launch.">${esc(w.welcomeMessage || '')}</textarea></label>
    <label class="field"><span>Internal notes (agency only)</span><textarea class="input" name="internalNotes">${esc(w.internalNotes || '')}</textarea></label>
    <div class="row"><button class="btn primary">Save changes</button><span class="grow"></span>
      <button type="button" class="btn" data-act="archive-ws" data-id="${w.id}">${w.archived ? 'Unarchive' : 'Archive client'}</button>
      <button type="button" class="btn danger" data-act="delete-ws" data-id="${w.id}">Delete client</button></div>
  </form>`;
}

/* ---------------- team & agency settings ---------------- */
function teamPage() {
  const d = D(), team = d.users.filter(u => u.role === 'admin'), clients = d.users.filter(u => u.role === 'client');
  return `<div class="page"><div class="page-head"><div class="grow"><h1>Team & logins</h1><div class="meta">Agency team members can see every client tab.</div></div><button class="btn primary" data-act="new-team">${ic('plus')} Team member</button></div>
  <div class="card" style="margin-bottom:16px"><div class="card-head"><h2>Agency team</h2></div><div class="table-wrap"><table class="t"><thead><tr><th>Name</th><th>Email</th><th>Last sign-in</th><th></th></tr></thead><tbody>
  ${team.map(u => `<tr><td><b>${esc(u.name)}</b> ${u.id === d.me.id ? '<span class="tag">You</span>' : ''}<div class="small muted">${esc(u.title || '')}</div></td><td>${esc(u.email)}</td><td>${u.lastLogin ? ago(u.lastLogin) : '<span class="soft">Never</span>'}${u.disabled ? ' <span class="tag urgent">Disabled</span>' : ''}</td>
    <td style="text-align:right;white-space:nowrap">${u.id === d.me.id ? `<button class="btn sm ghost" data-act="change-pw">Change my password</button>` : `<button class="btn sm ghost" data-act="reset-pw" data-id="${u.id}">Reset password</button><button class="btn sm ghost" data-act="toggle-user" data-id="${u.id}">${u.disabled ? 'Enable' : 'Disable'}</button><button class="btn sm ghost danger" data-act="del-user" data-id="${u.id}">Remove</button>`}</td></tr>`).join('')}
  </tbody></table></div></div>
  <div class="card"><div class="card-head"><h2>All client logins</h2></div><div class="table-wrap"><table class="t"><thead><tr><th>Name</th><th>Client</th><th>Email</th><th>Last sign-in</th></tr></thead><tbody>
  ${clients.map(u => `<tr class="click" data-go="#/c/${u.workspaceId}/access"><td><b>${esc(u.name)}</b></td><td><div class="row">${thumb(wsById(u.workspaceId))}${esc(wsById(u.workspaceId)?.name || '—')}</div></td><td>${esc(u.email)}</td><td>${u.lastLogin ? ago(u.lastLogin) : '<span class="soft">Never</span>'}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">No client logins yet. Add them from a client\'s “Client logins” tab.</td></tr>'}
  </tbody></table></div></div></div>`;
}
function settingsPage() {
  const a = D().agency;
  return `<div class="page"><div class="page-head"><div class="grow"><h1>Agency settings</h1><div class="meta">Your own branding, shown in the sidebar, on the sign-in page and as “by ${esc(a.name)}” on client portals.</div></div></div>
  <form class="card card-pad stack" id="agency-form" style="max-width:640px">
    ${logoField('logo', a.logo, 'Agency logo')}
    <div class="grid2"><label class="field"><span>Agency name</span><input class="input" name="name" value="${esc(a.name)}"></label>
    <label class="field"><span>Agency colour</span><input class="input" type="color" name="color" value="${esc(a.color || '#18181b')}" style="padding:2px 4px"></label></div>
    <div><button class="btn primary">Save</button></div>
  </form>
  <div class="card card-pad stack" style="max-width:640px;margin-top:16px">
    <h2>Backup</h2>
    <p class="small muted" style="margin:0">Downloads every client, project, deliverable, comment and activity as one file. The free database plan has no automatic backups, so do this every week or two and keep the file somewhere safe. Passwords are not included.</p>
    <div><button class="btn" data-act="backup">Download backup</button></div>
  </div></div>`;
}

/* ---------------- client portal (real + preview) ---------------- */
function previewData(w) {
  const d = D();
  const dels = d.deliverables.filter(x => x.workspaceId === w.id && x.clientVisible !== false);
  const ids = new Set(dels.map(x => x.id));
  return { ...d, workspaces: [w], deliverables: dels, projects: d.projects.filter(p => p.workspaceId === w.id), comments: d.comments.filter(c => ids.has(c.deliverableId) && !c.internal), activity: d.activity.filter(a => ids.has(a.deliverableId) && a.public) };
}
function portalHtml(w, data, preview) {
  const dels = data.deliverables, me = data.me;
  const waiting = dels.filter(d => d.status === 'client_review');
  const f = S.filters, q = f.q.toLowerCase();
  const list = dels.filter(d => (!q || (d.title + ' ' + (d.ref || '')).toLowerCase().includes(q)) && (!f.project || d.projectId === f.project)).sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'));
  const pn = id => data.projects.find(p => p.id === id)?.name || '';
  const first = preview ? (w.contactName || 'there').split(' ')[0] : (me.name || '').split(' ')[0];
  return `${preview ? `<div class="preview-bar">${ic('eye', 14)} Previewing what <b>${esc(w.name)}</b> sees <a class="btn" href="#/c/${w.id}/overview">Back to agency view</a></div>` : ''}
  <div class="portal-top"><div class="in">
    ${w.logo ? `<span style="background:${esc(w.logoBg || '#ffffff')};padding:${(w.logoBg || '#ffffff').toLowerCase() === '#ffffff' ? '0' : '12px 18px'};border-radius:8px;display:inline-flex"><img class="logo" src="${esc(w.logo)}" alt="${esc(w.name)}"></span>` : `${thumb(w, 'lg')}<b style="font-size:16px">${esc(w.name)}</b>`}
    <span class="grow"></span>
    <span class="small muted" style="display:flex;align-items:center;gap:8px">by ${data.agency.logo ? `<img src="${esc(data.agency.logo)}" alt="${esc(data.agency.name)}" style="height:18px;max-width:90px;object-fit:contain">` : esc(data.agency.name)}</span>
    ${preview ? '' : `<button class="icon-btn" data-act="logout" title="Sign out">${ic('out')}</button>`}
  </div></div>
  <div class="portal-hero">
    <h1 style="font-size:26px">Hi ${esc(first || 'there')}</h1>
    <p class="muted" style="margin:6px 0 0;max-width:680px">${esc(w.welcomeMessage || 'Here’s everything we’re producing for you. Items marked “Ready for your review” are waiting on you.')}</p>
    <div class="row wrap" style="margin-top:16px;gap:8px">
      <span class="tag high" style="height:26px;padding:0 10px">${waiting.length} waiting for your review</span>
      <span class="tag" style="height:26px;padding:0 10px">${dels.filter(d => !DONE(d.status) && d.status !== 'client_review').length} in production</span>
      <span class="tag" style="height:26px;padding:0 10px;background:#ecfdf5;color:#065f46">${dels.filter(d => DONE(d.status)).length} approved</span>
      ${w.frameioProjectUrl ? `<a class="btn sm" href="${esc(w.frameioProjectUrl)}" target="_blank" rel="noopener">${ic('ext', 13)} All files on Frame.io</a>` : ''}
    </div>
  </div>
  <div class="portal-body">
    <div class="section-title"><h2>Waiting for your review</h2><span class="muted small">${waiting.length}</span></div>
    ${waiting.length ? `<div class="review-grid">${waiting.map(d => `<div class="review-card" data-open="${d.id}">
      <div class="thumb">${ic('play', 22)}&nbsp; ${esc(d.type || 'Deliverable')}</div>
      <div class="in"><div class="small soft">${esc(pn(d.projectId) || d.ref || '')}</div><b>${esc(d.title)}</b>
      <div class="row small" style="margin-top:8px"><span class="tag">v${versionsOf(d).length || 1}</span><span class="grow">${d.dueDate ? 'Due ' + fmtDate(d.dueDate) : ''}</span><span class="btn sm primary">Review</span></div></div></div>`).join('')}</div>`
      : `<div class="card empty">You’re all caught up. Nothing needs your review right now.</div>`}
    <div class="section-title"><h2>All deliverables</h2><span class="muted small">${dels.length}</span></div>
    <div class="toolbar"><input class="input search" id="f-q" data-filter="q" placeholder="Search…" value="${esc(f.q)}">
      ${data.projects.length ? `<select class="input" data-filter="project">${opt('', 'All projects', f.project)}${data.projects.map(p => opt(p.id, p.name, f.project)).join('')}</select>` : ''}</div>
    <div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Deliverable</th><th>Project</th><th>Type</th><th>Status</th><th>Due</th><th>Version</th></tr></thead><tbody>
      ${list.map(d => `<tr class="click" data-open="${d.id}"><td><b>${esc(d.title)}</b><div class="small muted">${esc([d.specs, d.channel].filter(Boolean).join(' · '))}</div></td><td>${esc(pn(d.projectId)) || '<span class="soft">—</span>'}</td><td>${esc(d.type || '')}</td><td>${pill(d.status, true)}</td><td>${d.dueDate ? fmtDate(d.dueDate) : '<span class="soft">—</span>'}</td><td>${versionsOf(d).length ? 'v' + versionsOf(d).length : '<span class="soft">—</span>'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nothing here yet.</td></tr>'}
    </tbody></table></div></div>
    <div class="section-title"><h2>Recent updates</h2></div>
    <div class="card">${activityHtml(data.activity.slice(0, 10))}</div>
  </div>`;
}

/* ---------------- deliverable drawer ---------------- */
function renderDrawer(id, mode) {
  const data = mode === 'preview' ? previewData(wsById(route().parts[1])) : D();
  const d = id && data.deliverables.find(x => x.id === id);
  if (!d) { drawerRoot.innerHTML = ''; document.body.style.overflow = ''; return; }
  document.body.style.overflow = 'hidden';
  const vs = versionsOf(d);
  const sel = vs.find(v => v.n === S.version[d.id]) || vs[vs.length - 1];
  const existing = drawerRoot.querySelector(`.drawer[data-id="${d.id}"]`);
  if (!existing) {
    drawerRoot.innerHTML = `<div class="overlay" data-act="close-drawer"></div><div class="drawer" data-id="${d.id}">
      <div class="drawer-head"></div>
      <div class="drawer-body"><div class="drawer-main"><div class="viewer-slot"></div><div class="drawer-rest"></div></div><aside class="drawer-side"></aside></div></div>`;
  }
  const dr = drawerRoot.querySelector('.drawer');
  dr.querySelector('.drawer-head').innerHTML = drawerHead(d, mode);
  const slot = dr.querySelector('.viewer-slot');
  if (slot.dataset.src !== (sel?.url || '')) { slot.innerHTML = viewerHtml(sel); slot.dataset.src = sel?.url || ''; }
  dr.querySelector('.drawer-rest').innerHTML = drawerRest(d, sel, mode, data);
  const side = dr.querySelector('.drawer-side');
  const st = side.scrollTop; side.innerHTML = mode === 'agency' ? drawerEdit(d) : drawerInfo(d, data); side.scrollTop = st;
}
function drawerHead(d, mode) {
  const client = mode !== 'agency';
  return `<div class="grow" style="min-width:0"><div class="small soft">${esc(d.ref || '')}${mode === 'agency' ? ' · ' + esc(wsById(d.workspaceId)?.name || '') : ''}</div><h2 class="truncate" style="font-size:18px">${esc(d.title)}</h2></div>
    ${pill(d.status, client)}${mode === 'agency' && d.clientVisible === false ? `<span class="tag hiddenfromclient">${ic('eyeoff', 12)}&nbsp;Hidden from client</span>` : ''}
    ${mode === 'agency' ? `<button class="icon-btn" data-act="del-deliverable" data-id="${d.id}" title="Delete deliverable">${ic('trash')}</button>` : ''}
    <button class="icon-btn" data-act="close-drawer" title="Close (Esc)">${ic('x', 20)}</button>`;
}
function drawerRest(d, sel, mode, data) {
  const vs = versionsOf(d), agency = mode === 'agency';
  const e = sel && embedFor(sel.url);
  const comments = data.comments.filter(c => c.deliverableId === d.id).sort((a, b) => a.at.localeCompare(b.at));
  let decision = '';
  if (d.status === 'client_review') {
    decision = agency
      ? `<div class="decision"><b>Waiting on the client.</b> <span class="muted small">They'll see Approve / Request changes on ${sel ? 'v' + sel.n : 'this item'} in their portal.</span></div>`
      : `<div class="decision"><h3>Ready for your review${sel ? ` · v${sel.n}` : ''}</h3><p class="small muted" style="margin:4px 0 10px">Watch the cut above (leave frame-accurate notes in Frame.io if you like), then let us know here.</p>
        <textarea class="input" id="decision-note" placeholder="Notes for the team (required if requesting changes)"></textarea>
        <div class="row" style="margin-top:10px"><button class="btn ok" data-act="approve" data-id="${d.id}">${ic('check', 14)} Approve</button><button class="btn warn" data-act="changes" data-id="${d.id}">Request changes</button></div></div>`;
  } else if (DONE(d.status) && d.approvedBy) {
    decision = `<div class="decision done"><b>${ic('check', 14)} Approved</b> <span class="small muted">by ${esc(d.approvedBy)}${d.approvedAt ? ' · ' + ago(d.approvedAt) : ''}</span></div>`;
  }
  return `<div class="viewer-bar">
      ${vs.map(v => `<button class="vchip ${sel && v.n === sel.n ? 'on' : ''}" data-act="pick-version" data-id="${d.id}" data-n="${v.n}">v${v.n}</button>`).join('')}
      ${agency ? `<button class="btn sm" data-act="add-version" data-id="${d.id}">${ic('plus', 14)} New version</button>` : ''}
      <span class="grow"></span>
      ${sel ? `<a class="btn sm" href="${esc(sel.url)}" target="_blank" rel="noopener">${ic('ext', 14)} Open in ${esc(e?.kind === 'Link' ? 'new tab' : e?.kind || 'new tab')}</a>` : ''}
    </div>
    ${sel ? `<div class="small muted">${sel.note ? esc(sel.note) + ' · ' : ''}added by ${esc(sel.by || '')} ${ago(sel.at)}${e?.kind === 'Frame.io' ? ' · <span class="soft">Blank preview? This Frame.io link may not allow embedding. Use “Open in Frame.io”.</span>' : ''}</div>` : ''}
    ${decision}
    ${d.description ? `<div class="card card-pad" style="margin-top:16px"><h3 style="margin-bottom:6px">Brief</h3><div style="white-space:pre-wrap">${esc(d.description)}</div></div>` : ''}
    <div style="margin-top:20px"><h3 style="margin-bottom:10px">Comments <span class="muted small">${comments.length}</span></h3>
      <div class="comments">${comments.map(c => `<div class="comment ${c.internal ? 'internal' : ''} ${c.role === 'client' ? 'client' : ''}">
        <div class="who"><b>${esc(c.userName)}</b>${c.role === 'client' ? '<span class="tag">Client</span>' : ''}${c.internal ? '<span class="tag internal">Internal</span>' : ''}${c.version ? `<span class="tag">v${c.version}</span>` : ''}<span class="grow"></span>${ago(c.at)}
        ${agency ? `<button class="icon-btn" style="width:22px;height:22px" data-act="del-comment" data-id="${c.id}" title="Delete">${ic('x', 12)}</button>` : ''}</div>
        <div class="body">${esc(c.text)}</div></div>`).join('') || '<div class="small soft">No comments yet.</div>'}
      </div>
      <div class="composer" style="margin-top:10px"><textarea class="input" id="comment-text" placeholder="${agency ? 'Write a comment…' : 'Write a message to the team…'}"></textarea>
        <div class="row">${agency ? `<label class="check small"><input type="checkbox" id="comment-internal"> Internal note (hidden from client)</label>` : ''}<span class="grow"></span><button class="btn primary sm" data-act="comment" data-id="${d.id}">Send</button></div></div>
    </div>`;
}
function drawerInfo(d, data) {
  const pn = data.projects.find(p => p.id === d.projectId)?.name;
  return `<h3 style="margin-bottom:12px">Details</h3><dl class="kv">
    <dt>Status</dt><dd>${pill(d.status, true)}</dd><dt>Project</dt><dd>${esc(pn || '—')}</dd><dt>Type</dt><dd>${esc(d.type || '—')}</dd>
    <dt>Specs</dt><dd>${esc(d.specs || '—')}</dd><dt>Channel</dt><dd>${esc(d.channel || '—')}</dd><dt>Due</dt><dd>${d.dueDate ? fmtDate(d.dueDate) : '—'}</dd>
    <dt>Versions</dt><dd>${versionsOf(d).length || '—'}</dd>${d.approvedBy ? `<dt>Approved by</dt><dd>${esc(d.approvedBy)}</dd>` : ''}</dl>`;
}
function drawerEdit(d) {
  const team = D().users.filter(u => u.role === 'admin').map(u => u.name);
  const acts = D().activity.filter(a => a.deliverableId === d.id).slice(0, 15);
  return `<h3 style="margin-bottom:12px">Details</h3><div class="stack">
    <label class="field"><span>Title</span><input class="input" id="e-title" data-field="title" value="${esc(d.title)}"></label>
    <label class="field"><span>Status</span><select class="input" id="e-status" data-field="status">${D().statuses.map(s => opt(s, STATUS_LABEL[s], d.status)).join('')}</select></label>
    <div class="grid2"><label class="field"><span>Project</span><select class="input" id="e-project" data-field="projectId">${opt('', '—', d.projectId)}${projsOf(d.workspaceId).map(p => opt(p.id, p.name, d.projectId)).join('')}</select></label>
    <label class="field"><span>Type</span><select class="input" id="e-type" data-field="type">${TYPES.map(t => opt(t, t, d.type)).join('')}</select></label></div>
    <div class="grid2"><label class="field"><span>Due date</span><input class="input" type="date" id="e-due" data-field="dueDate" value="${esc(d.dueDate || '')}"></label>
    <label class="field"><span>Priority</span><select class="input" id="e-prio" data-field="priority">${PRIORITIES.map(p => opt(p, p[0].toUpperCase() + p.slice(1), d.priority)).join('')}</select></label></div>
    <label class="field"><span>Specs (ratio · length · format)</span><input class="input" id="e-specs" data-field="specs" value="${esc(d.specs || '')}" placeholder="9:16 · 30s · 4K ProRes"></label>
    <div class="grid2"><label class="field"><span>Channel</span><input class="input" id="e-channel" data-field="channel" value="${esc(d.channel || '')}" placeholder="Instagram Reels"></label>
    <label class="field"><span>Owner (internal)</span><input class="input" id="e-owner" data-field="owner" list="team-list" value="${esc(d.owner || '')}"><datalist id="team-list">${team.map(n => `<option value="${esc(n)}">`).join('')}</datalist></label></div>
    <label class="field"><span>Brief / description</span><textarea class="input" id="e-desc" data-field="description" rows="5">${esc(d.description || '')}</textarea></label>
    <label class="check"><input type="checkbox" id="e-visible" data-field="clientVisible" ${d.clientVisible !== false ? 'checked' : ''}> Visible to client</label>
  </div>
  <h3 style="margin:22px 0 4px">History</h3>${acts.length ? `<div class="activity" style="padding:0">${acts.map(a => `<div class="act"><div class="grow small"><b>${esc(a.userName)}</b> ${esc(a.text)}<div class="soft">${ago(a.at)}</div></div></div>`).join('')}</div>` : '<div class="small soft">No history yet.</div>'}`;
}

/* ---------------- modals ---------------- */
function closeModal() { modalRoot.innerHTML = ''; }
function modal({ title, body, submit = 'Save', wide, onSubmit, onMount, cancel = 'Cancel' }) {
  modalRoot.innerHTML = `<div class="overlay" data-close></div><form class="modal ${wide ? 'wide' : ''}" novalidate>
    <div class="modal-head"><h2>${title}</h2><button type="button" class="icon-btn" data-close>${ic('x')}</button></div>
    <div class="modal-body stack">${body}</div>
    <div class="modal-foot"><button type="button" class="btn" data-close>${cancel}</button>${onSubmit ? `<button class="btn primary" type="submit">${submit}</button>` : ''}</div></form>`;
  const f = modalRoot.querySelector('form');
  modalRoot.querySelectorAll('[data-close]').forEach(b => b.onclick = closeModal);
  f.onsubmit = async e => {
    e.preventDefault();
    if (!f.checkValidity()) { f.reportValidity(); return; }
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try { const vals = Object.fromEntries(new FormData(f)); f.querySelectorAll('input[type=checkbox][name]').forEach(c => vals[c.name] = c.checked); if ((await onSubmit(vals, f)) !== true) closeModal(); }
    catch (err) { toast(err.message, true); } finally { btn.disabled = false; }
  };
  onMount?.(f);
  f.querySelector('input:not([type=hidden]):not([type=file]),select,textarea')?.focus();
}
function readImage(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 5e6) return reject(new Error('Image is over 5 MB'));
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('Could not read image'));
    fr.onload = () => {
      if (file.type === 'image/svg+xml') return resolve(fr.result);
      const img = new Image();
      img.onload = () => {
        const max = 600, k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); resolve(c.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Not a valid image')); img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
async function copy(text) { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Copy failed. Select the text instead.', true); } }
function showCredentials(user, password, w) {
  const msg = `Hi ${user.name.split(' ')[0]},\n\nYour ${w ? w.name + ' ' : ''}review portal is ready. You can see every deliverable, watch cuts and approve them here:\n${location.origin}\n\nEmail: ${user.email}\nTemporary password: ${password}\n\nThanks,\n${D().me.name}`;
  modal({ title: 'Login ready', cancel: 'Done', body: `<p class="muted" style="margin:0">Share these details with <b>${esc(user.name)}</b>. The password is only shown once.</p>
    <div class="secret" style="white-space:pre-wrap">${esc(msg)}</div><div><button type="button" class="btn primary" id="copy-invite">Copy invite message</button></div>`,
    onMount: f => f.querySelector('#copy-invite').onclick = () => copy(msg) });
}
function newClient() {
  modal({ title: 'New client tab', submit: 'Create client', wide: true, body: clientFields(), onSubmit: async v => {
    const w = await api('POST', '/workspaces', v); await refresh(); location.hash = `#/c/${w.id}/overview`; toast('Client added');
  } });
}
function deliverableForm(wid) {
  const projects = projsOf(wid), team = D().users.filter(u => u.role === 'admin').map(u => u.name);
  const fp = S.filters.project && S.filterWs === wid ? S.filters.project : '';
  return `<label class="field"><span>Title *</span><input class="input" name="title" required placeholder="e.g. Hero film 60s"></label>
    <div class="grid3"><label class="field"><span>Project</span><select class="input" name="projectId">${opt('', '—', fp)}${projects.map(p => opt(p.id, p.name, fp)).join('')}</select></label>
    <label class="field"><span>Type</span><select class="input" name="type">${TYPES.map(t => opt(t, t, 'Video')).join('')}</select></label>
    <label class="field"><span>Due date</span><input class="input" type="date" name="dueDate"></label></div>
    <div class="grid3"><label class="field"><span>Specs</span><input class="input" name="specs" placeholder="9:16 · 30s · 4K"></label>
    <label class="field"><span>Channel</span><input class="input" name="channel" placeholder="Instagram"></label>
    <label class="field"><span>Priority</span><select class="input" name="priority">${PRIORITIES.map(p => opt(p, p[0].toUpperCase() + p.slice(1), 'normal')).join('')}</select></label></div>
    <div class="grid2"><label class="field"><span>Owner (internal)</span><input class="input" name="owner" list="team-list-m"><datalist id="team-list-m">${team.map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
    <label class="field"><span>Frame.io share link (optional, becomes v1)</span><input class="input" name="frameioUrl" placeholder="https://f.io/…"></label></div>
    <label class="field"><span>Brief / description</span><textarea class="input" name="description"></textarea></label>
    <label class="check"><input type="checkbox" name="clientVisible" checked> Visible to client</label>`;
}
function newDeliverable(wid) {
  if (!wid) { const r = route(); wid = r.parts[0] === 'c' ? r.parts[1] : null; }
  if (!wid) return toast('Open a client first', true);
  modal({ title: `New deliverable · ${esc(wsById(wid).name)}`, submit: 'Create', wide: true, body: deliverableForm(wid), onSubmit: async v => {
    const d = await api('POST', '/deliverables', { ...v, workspaceId: wid }); await refresh(); openDel(d.id);
  } });
}
function projectModal(wid, p) {
  modal({ title: p ? 'Edit project' : 'New project', submit: p ? 'Save' : 'Create', body: `
    <label class="field"><span>Project name *</span><input class="input" name="name" required value="${esc(p?.name || '')}" placeholder="e.g. Spring launch 2027"></label>
    <div class="grid2"><label class="field"><span>Reference / PO</span><input class="input" name="reference" value="${esc(p?.reference || '')}"></label>
    <label class="field"><span>Status</span><select class="input" name="status">${[['active', 'Active'], ['on_hold', 'On hold'], ['complete', 'Complete']].map(([k, l]) => opt(k, l, p?.status || 'active')).join('')}</select></label></div>
    <div class="grid2"><label class="field"><span>Start</span><input class="input" type="date" name="startDate" value="${esc(p?.startDate || '')}"></label>
    <label class="field"><span>Due</span><input class="input" type="date" name="dueDate" value="${esc(p?.dueDate || '')}"></label></div>
    <label class="field"><span>Description</span><textarea class="input" name="description">${esc(p?.description || '')}</textarea></label>
    ${p ? `<div><button type="button" class="btn sm danger" id="del-project">Delete project</button></div>` : ''}`,
    onMount: f => { const b = f.querySelector('#del-project'); if (b) b.onclick = async () => { if (!confirm('Delete this project? Its deliverables are kept but unassigned.')) return; await api('DELETE', '/projects/' + p.id); closeModal(); refresh(); }; },
    onSubmit: async v => { p ? await api('PUT', '/projects/' + p.id, v) : await api('POST', '/projects', { ...v, workspaceId: wid }); await refresh(); } });
}
function loginModal(wid) {
  const w = wid && wsById(wid);
  modal({ title: w ? `Add client login · ${esc(w.name)}` : 'Add team member', submit: 'Create login', body: `
    <div class="grid2"><label class="field"><span>Name *</span><input class="input" name="name" required></label>
    <label class="field"><span>Job title</span><input class="input" name="title" placeholder="${w ? 'Marketing Manager' : 'Producer'}"></label></div>
    <label class="field"><span>Email *</span><input class="input" type="email" name="email" required></label>
    <label class="field"><span>Password</span><input class="input" name="password" minlength="8" placeholder="Leave blank to generate one" autocomplete="new-password"></label>
    ${w ? `<p class="small muted" style="margin:0">They'll only see the <b>${esc(w.name)}</b> portal.</p>` : `<p class="small muted" style="margin:0">Team members can see and edit every client.</p>`}`,
    onSubmit: async v => {
      const r = await api('POST', '/users', { ...v, role: w ? 'client' : 'admin', workspaceId: wid }); await refresh(); showCredentials(r.user, r.password, w); return true;
    } });
}
function versionModal(d) {
  modal({ title: `New version · v${versionsOf(d).length + 1}`, submit: 'Add version', body: `
    <label class="field"><span>Frame.io share link *</span><input class="input" name="url" required placeholder="https://f.io/… or https://next.frame.io/share/…"></label>
    <p class="small muted" style="margin:0">Also works with Vimeo, YouTube and Google Drive links. In Frame.io, use <b>Share → Copy link</b> on the asset or review link.</p>
    <label class="field"><span>What changed</span><input class="input" name="note" placeholder="e.g. Colour grade + new end card"></label>
    <label class="check"><input type="checkbox" name="sendToClient" checked> Send to client for review (sets status to Client review)</label>`,
    onSubmit: async v => { await api('POST', `/deliverables/${d.id}/versions`, v); S.version[d.id] = null; await refresh(); toast('Version added'); } });
}

/* ---------------- events ---------------- */
document.addEventListener('click', async e => {
  const go = e.target.closest('[data-go]');
  if (go && !e.target.closest('[data-stop],a,button')) { location.hash = go.dataset.go; return; }
  const op = e.target.closest('[data-open]');
  const actEl = e.target.closest('[data-act]');
  if (op && !actEl && !e.target.closest('a[href],button')) {
    if (op.dataset.ws && route().parts[0] !== 'c') { location.hash = `#/c/${op.dataset.ws}/overview?d=${op.dataset.open}`; return; }
    openDel(op.dataset.open); return;
  }
  if (!actEl) return;
  const a = actEl.dataset.act, id = actEl.dataset.id;
  const preview = route().parts[0] === 'preview';
  try {
    switch (a) {
      case 'nav': document.querySelector('.app')?.classList.toggle('nav-open'); break;
      case 'logout': await api('POST', '/logout'); S.data = null; location.hash = ''; boot(); break;
      case 'new-client': newClient(); break;
      case 'toggle-archived': S.showArchived = !S.showArchived; render(); break;
      case 'backup': {
        const data = await api('GET', '/state');
        const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2)], { type: 'application/json' });
        const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `tracker-backup-${new Date().toISOString().slice(0, 10)}.json` });
        link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        break;
      }
      case 'new-deliverable': newDeliverable(actEl.dataset.ws); break;
      case 'new-project': projectModal(actEl.dataset.ws); break;
      case 'edit-project': projectModal(null, D().projects.find(p => p.id === id)); break;
      case 'filter-project': S.filters.project = id; location.hash = `#/c/${actEl.dataset.ws}/list`; break;
      case 'clear-filters': S.filters = { q: '', status: '', project: '', type: '' }; render(); break;
      case 'new-login': loginModal(actEl.dataset.ws); break;
      case 'new-team': loginModal(null); break;
      case 'reset-pw': {
        const u = D().users.find(x => x.id === id);
        if (!confirm(`Reset the password for ${u.name}? Their current password stops working.`)) break;
        const r = await api('POST', `/users/${id}/reset`); showCredentials(u, r.password, wsById(u.workspaceId)); break;
      }
      case 'toggle-user': { const u = D().users.find(x => x.id === id); await api('PUT', '/users/' + id, { disabled: !u.disabled }); await refresh(); break; }
      case 'del-user': { const u = D().users.find(x => x.id === id); if (confirm(`Remove ${u.name}'s login? This can't be undone.`)) { await api('DELETE', '/users/' + id); await refresh(); } break; }
      case 'change-pw': modal({ title: 'Change my password', body: `<label class="field"><span>Current password</span><input class="input" type="password" name="current" required autocomplete="current-password"></label><label class="field"><span>New password (8+)</span><input class="input" type="password" name="next" minlength="8" required autocomplete="new-password"></label>`, onSubmit: async v => { await api('POST', '/me/password', v); toast('Password changed'); } }); break;
      case 'archive-ws': { const w = wsById(id); await api('PUT', '/workspaces/' + id, { archived: !w.archived }); await refresh(); toast(w.archived ? 'Client restored' : 'Client archived. Their portal is now closed.'); break; }
      case 'delete-ws': {
        const w = wsById(id);
        const typed = prompt(`This permanently deletes ${w.name}, all its deliverables, comments and client logins. It can't be undone.\n\nType the client name to confirm:`);
        if (typed !== w.name) { if (typed !== null) toast('Name didn’t match. Nothing deleted.', true); break; }
        await api('DELETE', '/workspaces/' + id); await refresh(); location.hash = '#/home'; toast('Client deleted'); break;
      }
      case 'close-drawer': closeDel(); break;
      case 'pick-version': S.version[id] = Number(actEl.dataset.n); render(); break;
      case 'add-version': versionModal(D().deliverables.find(x => x.id === id)); break;
      case 'del-deliverable': { const d = D().deliverables.find(x => x.id === id); if (confirm(`Delete “${d.title}” and its comments? This can't be undone.`)) { await api('DELETE', '/deliverables/' + id); closeDel(); await refresh(); } break; }
      case 'comment': {
        if (preview) { toast('Preview only. Clients can comment from their own login.'); break; }
        const t = document.getElementById('comment-text'); if (!t.value.trim()) break;
        await api('POST', `/deliverables/${id}/comments`, { text: t.value, internal: document.getElementById('comment-internal')?.checked });
        t.value = ''; await refresh(); break;
      }
      case 'del-comment': if (confirm('Delete this comment?')) { await api('DELETE', '/comments/' + id); await refresh(); } break;
      case 'approve': case 'changes': {
        if (preview) { toast('Preview only. This is what the client will see.'); break; }
        const note = document.getElementById('decision-note')?.value || '';
        if (a === 'changes' && !note.trim()) { toast('Add a note describing the changes', true); document.getElementById('decision-note').focus(); break; }
        await api('POST', `/deliverables/${id}/decision`, { decision: a === 'approve' ? 'approve' : 'changes', note });
        await refresh(); toast(a === 'approve' ? 'Approved. Thank you!' : 'Sent to the team'); break;
      }
    }
  } catch (err) { toast(err.message, true); }
});

document.addEventListener('input', e => {
  const f = e.target.dataset.filter;
  if (f === 'q') { S.filters.q = e.target.value; clearTimeout(S._qt); S._qt = setTimeout(render, 150); }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.filter && t.dataset.filter !== 'q') { S.filters[t.dataset.filter] = t.value; render(); return; }
  if (t.dataset.field) {
    const id = t.closest('.drawer')?.dataset.id; if (!id) return;
    const val = t.type === 'checkbox' ? t.checked : t.value;
    try { await api('PUT', '/deliverables/' + id, { [t.dataset.field]: val }); await refresh(); } catch (err) { toast(err.message, true); }
    return;
  }
  if (t.dataset.logoInput) {
    const file = t.files[0]; if (!file) return;
    try {
      const url = await readImage(file); const form = t.closest('form');
      form.querySelector(`input[name="${t.dataset.logoInput}"]`).value = url;
      form.querySelector(`[data-logo-preview="${t.dataset.logoInput}"]`).innerHTML = `<img src="${url}" alt="">`;
    } catch (err) { toast(err.message, true); }
  }
});
document.addEventListener('click', e => {
  const c = e.target.closest('[data-logo-clear]'); if (!c) return;
  const form = c.closest('form'); form.querySelector(`input[name="${c.dataset.logoClear}"]`).value = '';
  form.querySelector(`[data-logo-preview="${c.dataset.logoClear}"]`).textContent = 'No logo'; c.remove();
});
document.addEventListener('submit', async e => {
  const f = e.target;
  if (f.id === 'ws-form') {
    e.preventDefault();
    try { await api('PUT', '/workspaces/' + f.dataset.ws, Object.fromEntries(new FormData(f))); await refresh(); toast('Saved'); } catch (err) { toast(err.message, true); }
  }
  if (f.id === 'agency-form') {
    e.preventDefault();
    try { await api('PUT', '/agency', Object.fromEntries(new FormData(f))); await refresh(); toast('Saved'); } catch (err) { toast(err.message, true); }
  }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (modalRoot.innerHTML) closeModal(); else if (route().q.get('d')) closeDel();
});

boot();
