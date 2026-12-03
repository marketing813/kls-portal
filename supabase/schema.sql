-- ============================================================
-- Deliverables Tracker — Supabase database setup
-- Paste this whole file into Supabase → SQL Editor → Run.
-- Safe to run again: it only creates what is missing and
-- replaces the functions with the latest version.
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- tables ----------
create table if not exists public.agency (
  id    int primary key default 1 check (id = 1),
  name  text not null default 'Our Agency',
  logo  text not null default '',
  color text not null default '#18181b'
);
insert into public.agency (id) values (1) on conflict do nothing;

create table if not exists public.workspaces (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  logo                text not null default '',
  logo_bg             text not null default '#ffffff',
  color               text not null default '#18181b',
  industry            text not null default '',
  contact_name        text not null default '',
  contact_email       text not null default '',
  contact_phone       text not null default '',
  website             text not null default '',
  address             text not null default '',
  frameio_project_url text not null default '',
  drive_url           text not null default '',
  welcome_message     text not null default '',
  internal_notes      text not null default '',
  archived            boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  name         text not null default '',
  email        text not null,
  title        text not null default '',
  role         text not null check (role in ('admin', 'client')),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  disabled     boolean not null default false,
  created_at   timestamptz not null default now(),
  last_login   timestamptz
);

create table if not exists public.projects (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name         text not null,
  description  text not null default '',
  status       text not null default 'active',
  start_date   date,
  due_date     date,
  reference    text not null default '',
  created_at   timestamptz not null default now()
);

create table if not exists public.deliverables (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces(id) on delete cascade,
  project_id     uuid references public.projects(id) on delete set null,
  ref            text not null default '',
  title          text not null,
  type           text not null default 'Video',
  specs          text not null default '',
  channel        text not null default '',
  status         text not null default 'brief'
                 check (status in ('brief','in_progress','internal_review','client_review','changes_requested','approved','delivered')),
  priority       text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  owner          text not null default '',
  due_date       date,
  description    text not null default '',
  client_visible boolean not null default true,
  versions       jsonb not null default '[]'::jsonb,
  approved_at    timestamptz,
  approved_by    text,
  delivered_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.comments (
  id             uuid primary key default gen_random_uuid(),
  deliverable_id uuid not null references public.deliverables(id) on delete cascade,
  user_id        uuid,
  user_name      text not null default '',
  role           text not null default 'admin',
  text           text not null,
  internal       boolean not null default false,
  version        int not null default 0,
  decision       text,
  at             timestamptz not null default now()
);

create table if not exists public.activity (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid references public.workspaces(id) on delete cascade,
  deliverable_id uuid references public.deliverables(id) on delete cascade,
  user_id        uuid,
  user_name      text not null default '',
  role           text not null default 'admin',
  text           text not null default '',
  public         boolean not null default false,
  at             timestamptz not null default now()
);

create index if not exists deliverables_ws_idx on public.deliverables(workspace_id);
create index if not exists comments_del_idx    on public.comments(deliverable_id);
create index if not exists activity_ws_idx     on public.activity(workspace_id, at desc);
create index if not exists profiles_ws_idx     on public.profiles(workspace_id);

-- ---------- who is an admin ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and not disabled);
$$;

-- ---------- row level security ----------
-- Agency team: full access to everything.
-- Clients: no direct table access at all. They only go through the
-- client_* functions below, which filter to their own workspace and
-- strip internal notes, owners, hidden items and internal comments.
alter table public.agency       enable row level security;
alter table public.workspaces   enable row level security;
alter table public.profiles     enable row level security;
alter table public.projects     enable row level security;
alter table public.deliverables enable row level security;
alter table public.comments     enable row level security;
alter table public.activity     enable row level security;

do $$
declare t text;
begin
  foreach t in array array['agency','workspaces','profiles','projects','deliverables','comments','activity'] loop
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

drop policy if exists self_read on public.profiles;
create policy self_read on public.profiles for select to authenticated using (id = auth.uid());

drop policy if exists read_agency on public.agency;
create policy read_agency on public.agency for select to authenticated using (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;

-- ---------- internal helper: create a login ----------
create or replace function public._create_auth_user(p_email text, p_password text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := gen_random_uuid();
  e   text := lower(trim(p_email));
begin
  if e is null or e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Valid email required'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'Password needs 8+ characters'; end if;
  if exists (select 1 from auth.users where lower(email) = e) then raise exception 'That email already has a login'; end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', e,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
    '', '', '', '', '', '', '', ''
  );

  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid::text, uid,
          jsonb_build_object('sub', uid::text, 'email', e, 'email_verified', true),
          'email', now(), now(), now());
  return uid;
end $$;

-- ---------- public: branding for the sign-in page ----------
create or replace function public.public_branding() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', a.name, 'logo', a.logo, 'color', a.color,
    'needsSetup', not exists (select 1 from profiles where role = 'admin'))
  from agency a where a.id = 1;
$$;

-- ---------- public: first-run setup (only works once) ----------
create or replace function public.setup_first_admin(p_email text, p_password text, p_name text, p_agency text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  perform pg_advisory_xact_lock(4242);
  if exists (select 1 from profiles where role = 'admin') then raise exception 'Already set up'; end if;
  uid := _create_auth_user(p_email, p_password);
  insert into profiles (id, name, email, role) values (uid, coalesce(nullif(trim(p_name), ''), 'Admin'), lower(trim(p_email)), 'admin');
  if coalesce(trim(p_agency), '') <> '' then update agency set name = left(trim(p_agency), 120) where id = 1; end if;
end $$;

-- ---------- any signed-in user ----------
create or replace function public.touch_login() returns void
language sql security definer set search_path = public as $$
  update profiles set last_login = now() where id = auth.uid();
$$;

-- ---------- agency only: manage logins ----------
create or replace function public.admin_create_user(p_email text, p_password text, p_name text, p_title text, p_role text, p_workspace uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid; r profiles;
begin
  if not is_admin() then raise exception 'Agency only'; end if;
  if p_role not in ('admin', 'client') then raise exception 'Bad role'; end if;
  if p_role = 'client' and not exists (select 1 from workspaces where id = p_workspace) then raise exception 'Pick a client'; end if;
  uid := _create_auth_user(p_email, p_password);
  insert into profiles (id, name, email, title, role, workspace_id)
  values (uid, coalesce(nullif(trim(p_name), ''), lower(trim(p_email))), lower(trim(p_email)), coalesce(trim(p_title), ''),
          p_role, case when p_role = 'client' then p_workspace end)
  returning * into r;
  return to_jsonb(r);
end $$;

create or replace function public.admin_set_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Agency only'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'Password needs 8+ characters'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_user;
  delete from auth.sessions where user_id = p_user;
end $$;

create or replace function public.admin_set_disabled(p_user uuid, p_disabled boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Agency only'; end if;
  if p_user = auth.uid() then raise exception 'You can''t disable yourself'; end if;
  update profiles set disabled = p_disabled where id = p_user;
  update auth.users set banned_until = case when p_disabled then 'infinity'::timestamptz else null end where id = p_user;
  if p_disabled then delete from auth.sessions where user_id = p_user; end if;
end $$;

create or replace function public.admin_delete_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Agency only'; end if;
  if p_user = auth.uid() then raise exception 'You can''t remove yourself'; end if;
  delete from auth.users where id = p_user;
end $$;

create or replace function public.admin_delete_workspace(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Agency only'; end if;
  delete from auth.users where id in (select id from profiles where workspace_id = p_ws and role = 'client');
  delete from workspaces where id = p_ws;
end $$;

-- ---------- clients: their own portal only ----------
create or replace function public.client_state() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p profiles; w workspaces;
begin
  select * into p from profiles where id = auth.uid() and role = 'client' and not disabled;
  if not found then raise exception 'No access'; end if;
  select * into w from workspaces where id = p.workspace_id and not archived;
  if not found then
    return jsonb_build_object('workspaces', '[]'::jsonb, 'projects', '[]'::jsonb, 'deliverables', '[]'::jsonb, 'comments', '[]'::jsonb, 'activity', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'workspaces',   jsonb_build_array(to_jsonb(w) - 'internal_notes'),
    'projects',     coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from projects x where x.workspace_id = w.id), '[]'::jsonb),
    'deliverables', coalesce((select jsonb_agg(to_jsonb(d) - 'owner' order by d.created_at) from deliverables d where d.workspace_id = w.id and d.client_visible), '[]'::jsonb),
    'comments',     coalesce((select jsonb_agg(to_jsonb(c) order by c.at) from comments c join deliverables d on d.id = c.deliverable_id
                               where d.workspace_id = w.id and d.client_visible and not c.internal), '[]'::jsonb),
    'activity',     coalesce((select jsonb_agg(to_jsonb(a) order by a.at desc) from (
                               select a.* from activity a join deliverables d on d.id = a.deliverable_id
                               where a.workspace_id = w.id and a.public and d.client_visible
                               order by a.at desc limit 200) a), '[]'::jsonb)
  );
end $$;

create or replace function public._client_deliverable(p_deliverable uuid, out p profiles, out d deliverables)
language plpgsql stable security definer set search_path = public as $$
begin
  select * into p from profiles where id = auth.uid() and role = 'client' and not disabled;
  if not found then raise exception 'No access'; end if;
  select x.* into d from deliverables x join workspaces w on w.id = x.workspace_id
   where x.id = p_deliverable and x.workspace_id = p.workspace_id and x.client_visible and not w.archived;
  if not found then raise exception 'Not found'; end if;
end $$;

create or replace function public.client_comment(p_deliverable uuid, p_text text) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from _client_deliverable(p_deliverable);
  if trim(coalesce(p_text, '')) = '' then raise exception 'Empty comment'; end if;
  insert into comments (deliverable_id, user_id, user_name, role, text, internal, version)
  values ((r.d).id, (r.p).id, (r.p).name, 'client', left(trim(p_text), 4000), false, jsonb_array_length((r.d).versions));
end $$;

create or replace function public.client_decision(p_deliverable uuid, p_decision text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r record; approve boolean := p_decision = 'approve'; note text := left(trim(coalesce(p_note, '')), 4000); v int;
begin
  select * into r from _client_deliverable(p_deliverable);
  if (r.d).status <> 'client_review' then raise exception 'This item is not waiting for review'; end if;
  if not approve and note = '' then raise exception 'Add a note describing the changes'; end if;
  v := greatest(jsonb_array_length((r.d).versions), 1);
  update deliverables set
    status      = case when approve then 'approved' else 'changes_requested' end,
    approved_at = case when approve then now() else approved_at end,
    approved_by = case when approve then (r.p).name else approved_by end,
    updated_at  = now()
  where id = (r.d).id;
  if note <> '' or not approve then
    insert into comments (deliverable_id, user_id, user_name, role, text, internal, version, decision)
    values ((r.d).id, (r.p).id, (r.p).name, 'client',
            case when approve then 'Approved. ' else 'Changes requested: ' end || note,
            false, jsonb_array_length((r.d).versions), case when approve then 'approved' else 'changes' end);
  end if;
  insert into activity (workspace_id, deliverable_id, user_id, user_name, role, text, public)
  values ((r.d).workspace_id, (r.d).id, (r.p).id, (r.p).name, 'client',
          case when approve then 'approved' else 'requested changes on' end || ' “' || (r.d).title || '” (v' || v || ')', true);
end $$;

-- ---------- who may call which function ----------
revoke all on function public._create_auth_user(text, text)          from public, anon, authenticated;
revoke all on function public._client_deliverable(uuid)              from public, anon, authenticated;
revoke all on function public.is_admin()                             from public, anon;
revoke all on function public.touch_login()                          from public, anon;
revoke all on function public.admin_create_user(text, text, text, text, text, uuid) from public, anon;
revoke all on function public.admin_set_password(uuid, text)         from public, anon;
revoke all on function public.admin_set_disabled(uuid, boolean)      from public, anon;
revoke all on function public.admin_delete_user(uuid)                from public, anon;
revoke all on function public.admin_delete_workspace(uuid)           from public, anon;
revoke all on function public.client_state()                         from public, anon;
revoke all on function public.client_comment(uuid, text)             from public, anon;
revoke all on function public.client_decision(uuid, text, text)      from public, anon;

grant execute on function public.public_branding()                   to anon, authenticated;
grant execute on function public.setup_first_admin(text, text, text, text) to anon, authenticated;
grant execute on function public.is_admin()                          to authenticated;
grant execute on function public.touch_login()                       to authenticated;
grant execute on function public.admin_create_user(text, text, text, text, text, uuid) to authenticated;
grant execute on function public.admin_set_password(uuid, text)      to authenticated;
grant execute on function public.admin_set_disabled(uuid, boolean)   to authenticated;
grant execute on function public.admin_delete_user(uuid)             to authenticated;
grant execute on function public.admin_delete_workspace(uuid)        to authenticated;
grant execute on function public.client_state()                      to authenticated;
grant execute on function public.client_comment(uuid, text)          to authenticated;
grant execute on function public.client_decision(uuid, text, text)   to authenticated;
