'use strict';
/* Supabase back end. Exposes api(method, url, body), the same calls the old
   Node server answered, so app.js works unchanged on top of it. */

const CONFIGURED = /^https:\/\//.test(window.TRACKER_CONFIG?.supabaseUrl || '') && !/PASTE_/.test(window.TRACKER_CONFIG?.supabaseKey || 'PASTE_');
const SB = CONFIGURED ? window.supabase.createClient(window.TRACKER_CONFIG.supabaseUrl, window.TRACKER_CONFIG.supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'tracker-auth' },
}) : null;
const STATUSES = ['brief', 'in_progress', 'internal_review', 'client_review', 'changes_requested', 'approved', 'delivered'];
const STATUS_TEXT = { brief: 'Brief', in_progress: 'In progress', internal_review: 'Internal review', client_review: 'Client review', changes_requested: 'Changes requested', approved: 'Approved', delivered: 'Delivered' };

/* ---------- small helpers ---------- */
const camel = s => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const snake = s => s.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
const toCamel = o => (o && typeof o === 'object' && !Array.isArray(o)) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [camel(k), v])) : o;
const rows = a => (a || []).map(toCamel);
function toSnake(o) {
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    const key = snake(k);
    out[key] = (v === '' && (/_date$/.test(key) || /_id$/.test(key))) ? null : v;
  }
  return out;
}
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const str = (v, max = 5000) => (v == null ? '' : String(v).slice(0, max));
const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
function cleanUrl(v) {
  v = str(v, 2000).trim();
  if (!v) return '';
  return /^https?:\/\//i.test(v) ? v : 'https://' + v.replace(/^[a-z]+:/i, '');
}
const cleanImage = v => (v && /^data:image\/(png|jpeg|jpg|svg\+xml|webp|gif);base64,/.test(v) && v.length < 1.5e6 ? v : '');
function genPassword() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const b = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(b, x => a[x % a.length]).join('');
}
function fail(error, status) {
  const map = {
    'Invalid login credentials': 'Wrong email or password',
    'User is banned': 'This login has been disabled. Contact your agency.',
    'Email not confirmed': 'This login is not active yet. Contact your agency.',
  };
  const msg = String(error?.message || error || 'Something went wrong');
  const e = new Error(map[msg] || msg.replace(/^.*?ERROR:\s*/, ''));
  if (status) e.status = status;
  throw e;
}
async function q(promise) { const { data, error } = await promise; if (error) fail(error); return data; }
const rpc = (fn, args) => q(SB.rpc(fn, args || {}));

/* ---------- session ---------- */
let ME = null;
async function me() {
  const { data } = await SB.auth.getSession();
  if (!data.session) fail('Not signed in', 401);
  if (ME && ME.id === data.session.user.id) return ME;
  const { data: p, error } = await SB.from('profiles').select('*').eq('id', data.session.user.id).maybeSingle();
  if (error || !p) { await SB.auth.signOut(); fail('This login has no access. Contact your agency.', 401); }
  if (p.disabled) { await SB.auth.signOut(); fail('This login has been disabled.', 401); }
  ME = toCamel(p);
  return ME;
}
async function log(workspaceId, deliverableId, text, isPublic) {
  const u = await me();
  await q(SB.from('activity').insert({ workspace_id: workspaceId, deliverable_id: deliverableId || null, user_id: u.id, user_name: u.name, role: u.role, text, public: !!isPublic }));
}

/* ---------- field rules (same as the old server) ---------- */
const WS_FIELDS = ['name', 'logo', 'logoBg', 'color', 'industry', 'contactName', 'contactEmail', 'contactPhone', 'website', 'address', 'frameioProjectUrl', 'driveUrl', 'internalNotes', 'welcomeMessage', 'archived'];
const PROJECT_FIELDS = ['name', 'description', 'status', 'startDate', 'dueDate', 'reference'];
const DEL_FIELDS = ['title', 'projectId', 'type', 'specs', 'channel', 'status', 'priority', 'owner', 'dueDate', 'description', 'clientVisible'];
function normWs(b) {
  const o = pick(b, WS_FIELDS);
  for (const k of Object.keys(o)) {
    if (k === 'logo') o.logo = cleanImage(o.logo);
    else if (k === 'archived') o.archived = !!o.archived;
    else if (['frameioProjectUrl', 'driveUrl', 'website'].includes(k)) o[k] = cleanUrl(o[k]);
    else if (k === 'color') o.color = hex(o.color, '#18181b');
    else if (k === 'logoBg') o.logoBg = hex(o.logoBg, '#ffffff');
    else o[k] = str(o[k]);
  }
  return o;
}
function normDel(b) {
  const o = pick(b, DEL_FIELDS);
  for (const k of Object.keys(o)) {
    if (k === 'clientVisible') o.clientVisible = !!o.clientVisible;
    else if (k === 'status') { if (!STATUSES.includes(o.status)) delete o.status; }
    else if (k === 'priority') { if (!['low', 'normal', 'high', 'urgent'].includes(o.priority)) o.priority = 'normal'; }
    else o[k] = str(o[k]);
  }
  return o;
}

/* ---------- state ---------- */
async function loadState() {
  const u = await me();
  const agency = await q(SB.from('agency').select('name,logo,color').eq('id', 1).single());
  if (u.role === 'client') {
    const s = await rpc('client_state');
    return { me: u, agency, statuses: STATUSES, workspaces: rows(s.workspaces), projects: rows(s.projects), deliverables: rows(s.deliverables), comments: rows(s.comments), activity: rows(s.activity), users: [] };
  }
  const [workspaces, projects, deliverables, comments, activity, users] = await Promise.all([
    q(SB.from('workspaces').select('*').order('name')),
    q(SB.from('projects').select('*').order('created_at')),
    q(SB.from('deliverables').select('*').order('created_at')),
    q(SB.from('comments').select('*').order('at')),
    q(SB.from('activity').select('*').order('at', { ascending: false }).limit(400)),
    q(SB.from('profiles').select('*').order('created_at')),
  ]);
  return { me: u, agency, statuses: STATUSES, workspaces: rows(workspaces), projects: rows(projects), deliverables: rows(deliverables), comments: rows(comments), activity: rows(activity), users: rows(users) };
}
async function getDel(id) { return toCamel(await q(SB.from('deliverables').select('*').eq('id', id).single())); }

/* ---------- the api() router ---------- */
async function api(method, url, body = {}) {
  if (!SB) fail('The tracker is not connected to its database yet (docs/config.js).');
  const parts = url.split('/').filter(Boolean);
  const [a, id, sub, subId] = parts;
  const M = method;

  // public
  if (url === '/status') { const b = await rpc('public_branding'); return { needsSetup: b.needsSetup, agency: b }; }
  if (url === '/setup') {
    await rpc('setup_first_admin', { p_email: body.email, p_password: body.password, p_name: body.name, p_agency: body.agencyName });
    return api('POST', '/login', body);
  }
  if (url === '/login') {
    ME = null;
    const { error } = await SB.auth.signInWithPassword({ email: String(body.email || '').trim().toLowerCase(), password: String(body.password || '') });
    if (error) fail(error);
    await me();
    SB.rpc('touch_login').then(() => {}, () => {});
    return { ok: true };
  }
  if (url === '/logout') { ME = null; await SB.auth.signOut(); return { ok: true }; }

  const u = await me();
  const admin = u.role === 'admin';
  if (url === '/state') return loadState();

  if (url === '/me/password') {
    const { error } = await SB.auth.signInWithPassword({ email: u.email, password: String(body.current || '') });
    if (error) fail('Current password is wrong');
    if (String(body.next || '').length < 8) fail('New password needs 8+ characters');
    const r = await SB.auth.updateUser({ password: String(body.next) });
    if (r.error) fail(r.error);
    return { ok: true };
  }

  // client actions (also used by the agency for comments)
  if (a === 'deliverables' && id && sub === 'comments' && M === 'POST') {
    if (!admin) { await rpc('client_comment', { p_deliverable: id, p_text: body.text }); return { ok: true }; }
    const text = str(body.text, 4000).trim(); if (!text) fail('Empty comment');
    const d = await getDel(id);
    await q(SB.from('comments').insert({ deliverable_id: id, user_id: u.id, user_name: u.name, role: 'admin', text, internal: !!body.internal, version: (d.versions || []).length }));
    return { ok: true };
  }
  if (a === 'deliverables' && id && sub === 'decision' && M === 'POST') {
    await rpc('client_decision', { p_deliverable: id, p_decision: body.decision, p_note: body.note || '' });
    return { ok: true };
  }

  if (!admin) fail('Agency only', 403);

  // agency
  if (a === 'agency' && M === 'PUT') {
    const patch = {};
    if (body.name !== undefined) patch.name = str(body.name, 120);
    if (body.logo !== undefined) patch.logo = cleanImage(body.logo);
    if (body.color !== undefined) patch.color = hex(body.color, '#18181b');
    await q(SB.from('agency').update(patch).eq('id', 1));
    return { ok: true };
  }

  // clients (workspaces)
  if (a === 'workspaces') {
    if (M === 'POST' && !id) {
      const w = normWs(body); if (!w.name) fail('Client name required');
      const row = toCamel(await q(SB.from('workspaces').insert(toSnake(w)).select().single()));
      await log(row.id, null, `created client “${row.name}”`);
      return row;
    }
    if (M === 'PUT') { await q(SB.from('workspaces').update({ ...toSnake(normWs(body)), updated_at: new Date().toISOString() }).eq('id', id)); return { ok: true }; }
    if (M === 'DELETE') { await rpc('admin_delete_workspace', { p_ws: id }); return { ok: true }; }
  }

  // projects
  if (a === 'projects') {
    const p = Object.fromEntries(Object.entries(pick(body, PROJECT_FIELDS)).map(([k, v]) => [k, str(v)]));
    if (M === 'POST' && !id) {
      if (!p.name) fail('Project name required');
      const row = toCamel(await q(SB.from('projects').insert(toSnake({ ...p, workspaceId: body.workspaceId })).select().single()));
      await log(row.workspaceId, null, `created project “${row.name}”`);
      return row;
    }
    if (M === 'PUT') { await q(SB.from('projects').update(toSnake(p)).eq('id', id)); return { ok: true }; }
    if (M === 'DELETE') { await q(SB.from('projects').delete().eq('id', id)); return { ok: true }; }
  }

  // deliverables
  if (a === 'deliverables') {
    if (M === 'POST' && !id) {
      const d = { status: 'brief', priority: 'normal', clientVisible: true, type: 'Video', ...normDel(body) };
      if (!d.title) fail('Title required');
      const ws = await q(SB.from('workspaces').select('name').eq('id', body.workspaceId).single());
      const { count } = await SB.from('deliverables').select('id', { count: 'exact', head: true }).eq('workspace_id', body.workspaceId);
      const prefix = (ws.name || 'DL').replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase() || 'DL';
      d.ref = `${prefix}-${String((count || 0) + 1).padStart(3, '0')}`;
      d.versions = body.frameioUrl ? [{ n: 1, url: cleanUrl(body.frameioUrl), note: 'First cut', at: new Date().toISOString(), by: u.name }] : [];
      const row = toCamel(await q(SB.from('deliverables').insert(toSnake({ ...d, workspaceId: body.workspaceId })).select().single()));
      await log(row.workspaceId, row.id, `created “${row.title}”`);
      return row;
    }
    if (sub === 'versions' && M === 'POST') {
      const d = await getDel(id);
      const link = cleanUrl(body.url); if (!link) fail('Link required');
      const versions = [...(d.versions || []), { n: (d.versions || []).length + 1, url: link, note: str(body.note, 1000), at: new Date().toISOString(), by: u.name }];
      const patch = { versions, updated_at: new Date().toISOString() };
      if (body.sendToClient) { patch.status = 'client_review'; patch.client_visible = true; }
      await q(SB.from('deliverables').update(patch).eq('id', id));
      await log(d.workspaceId, id, `added v${versions.length} of “${d.title}”${body.sendToClient ? ' and sent it for client review' : ''}`, !!body.sendToClient);
      return { ok: true };
    }
    if (sub === 'versions' && subId && M === 'DELETE') {
      const d = await getDel(id);
      await q(SB.from('deliverables').update({ versions: (d.versions || []).filter(v => String(v.n) !== subId) }).eq('id', id));
      return { ok: true };
    }
    if (M === 'PUT' && !sub) {
      const before = await getDel(id);
      const patch = normDel(body);
      const row = { ...toSnake(patch), updated_at: new Date().toISOString() };
      if (patch.status === 'delivered' && before.status !== 'delivered') row.delivered_at = new Date().toISOString();
      await q(SB.from('deliverables').update(row).eq('id', id));
      if (patch.status && patch.status !== before.status) {
        await log(before.workspaceId, id, `moved “${patch.title || before.title}” to ${STATUS_TEXT[patch.status]}`, ['client_review', 'approved', 'delivered'].includes(patch.status));
      }
      return { ok: true };
    }
    if (M === 'DELETE' && !sub) { await q(SB.from('deliverables').delete().eq('id', id)); return { ok: true }; }
  }

  if (a === 'comments' && M === 'DELETE') { await q(SB.from('comments').delete().eq('id', id)); return { ok: true }; }

  // logins
  if (a === 'users') {
    if (M === 'POST' && !id) {
      const password = String(body.password || '') || genPassword();
      const role = body.role === 'admin' ? 'admin' : 'client';
      const p = await rpc('admin_create_user', { p_email: body.email, p_password: password, p_name: body.name || '', p_title: body.title || '', p_role: role, p_workspace: role === 'client' ? body.workspaceId : null });
      return { user: toCamel(p), password };
    }
    if (sub === 'reset' && M === 'POST') { const password = genPassword(); await rpc('admin_set_password', { p_user: id, p_password: password }); return { password }; }
    if (M === 'PUT') {
      if (body.disabled !== undefined) await rpc('admin_set_disabled', { p_user: id, p_disabled: !!body.disabled });
      const patch = {};
      if (body.name !== undefined) patch.name = str(body.name, 120);
      if (body.title !== undefined) patch.title = str(body.title, 120);
      if (Object.keys(patch).length) await q(SB.from('profiles').update(patch).eq('id', id));
      return { ok: true };
    }
    if (M === 'DELETE') { await rpc('admin_delete_user', { p_user: id }); return { ok: true }; }
  }

  fail('Unknown action');
}
