-- Client isolation test. Creates throwaway data, acts as a client login,
-- checks what it can reach, then deletes everything it made.
-- Every row in the result should say pass = true.

create temp table r (n serial, check_name text, pass boolean, detail text) on commit drop;
grant all on r to authenticated;
grant usage on sequence r_n_seq to authenticated;

-- throwaway data: two clients, each with a client login
create temp table t on commit drop as
  select public._create_auth_user('iso-a@example.test', 'iso-test-pass-a') as ua,
         public._create_auth_user('iso-b@example.test', 'iso-test-pass-b') as ub;
insert into public.workspaces (id, name, internal_notes) values
  ('11111111-1111-1111-1111-111111111111', 'ISO Client A', 'SECRET-A'),
  ('22222222-2222-2222-2222-222222222222', 'ISO Client B', 'SECRET-B');
insert into public.profiles (id, name, email, role, workspace_id)
  select ua, 'ISO A', 'iso-a@example.test', 'client', '11111111-1111-1111-1111-111111111111'::uuid from t
  union all
  select ub, 'ISO B', 'iso-b@example.test', 'client', '22222222-2222-2222-2222-222222222222'::uuid from t;
insert into public.deliverables (id, workspace_id, title, owner, client_visible, status) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'A visible', 'OWNER-X', true,  'client_review'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'A hidden',  'OWNER-Y', false, 'client_review'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'B visible', 'OWNER-Z', true,  'client_review');
insert into public.comments (deliverable_id, text, internal) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'INTERNAL-NOTE', true),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'public note', false);
grant select on t to authenticated;

-- now act as client A's login
set local role authenticated;
select set_config('request.jwt.claims', (select json_build_object('sub', ua::text, 'role', 'authenticated')::text from t), true);

do $$
declare st jsonb; n int;
begin
  st := public.client_state();
  insert into r (check_name, pass, detail) values
    ('Sees only its own client',            jsonb_array_length(st->'workspaces') = 1 and st->'workspaces'->0->>'name' = 'ISO Client A', st->'workspaces'->0->>'name'),
    ('Internal client notes hidden',         st::text not like '%SECRET-%', ''),
    ('Hidden deliverable not shown',         st::text not like '%A hidden%', ''),
    ('Other client''s work not shown',       st::text not like '%B visible%', ''),
    ('Deliverable owner hidden',             st::text not like '%OWNER-%', ''),
    ('Internal comment hidden',              st::text not like '%INTERNAL-NOTE%', ''),
    ('Public comment shown',                 st::text like '%public note%', '');

  select count(*) into n from public.deliverables;
  insert into r (check_name, pass, detail) values ('Cannot read deliverables table directly', n = 0, n || ' rows');
  select count(*) into n from public.workspaces;
  insert into r (check_name, pass, detail) values ('Cannot read clients table directly', n = 0, n || ' rows');
  select count(*) into n from public.profiles;
  insert into r (check_name, pass, detail) values ('Can only see its own login profile', n = 1, n || ' rows');
  update public.deliverables set title = 'HACKED';
  get diagnostics n = row_count;
  insert into r (check_name, pass, detail) values ('Cannot edit deliverables directly', n = 0, n || ' rows changed');
  insert into r (check_name, pass, detail) values ('Is not treated as agency', not public.is_admin(), '');

  begin perform public.client_comment('bbbbbbbb-0000-0000-0000-000000000001', 'x');
        insert into r (check_name, pass, detail) values ('Cannot comment on other client''s item', false, 'was allowed');
  exception when others then insert into r (check_name, pass, detail) values ('Cannot comment on other client''s item', true, sqlerrm); end;

  begin perform public.client_comment('aaaaaaaa-0000-0000-0000-000000000002', 'x');
        insert into r (check_name, pass, detail) values ('Cannot comment on hidden item', false, 'was allowed');
  exception when others then insert into r (check_name, pass, detail) values ('Cannot comment on hidden item', true, sqlerrm); end;

  begin perform public.client_decision('bbbbbbbb-0000-0000-0000-000000000001', 'approve', '');
        insert into r (check_name, pass, detail) values ('Cannot approve other client''s item', false, 'was allowed');
  exception when others then insert into r (check_name, pass, detail) values ('Cannot approve other client''s item', true, sqlerrm); end;

  begin perform public.admin_create_user('sneaky@example.test', 'sneaky-pass-1', 'x', '', 'admin', null);
        insert into r (check_name, pass, detail) values ('Cannot create logins', false, 'was allowed');
  exception when others then insert into r (check_name, pass, detail) values ('Cannot create logins', true, sqlerrm); end;

  begin perform public.client_decision('aaaaaaaa-0000-0000-0000-000000000001', 'changes', '');
        insert into r (check_name, pass, detail) values ('Request changes needs a note', false, 'was allowed');
  exception when others then insert into r (check_name, pass, detail) values ('Request changes needs a note', true, sqlerrm); end;

  begin perform public.client_comment('aaaaaaaa-0000-0000-0000-000000000001', 'hello from A');
        insert into r (check_name, pass, detail) values ('Can comment on own item', true, '');
  exception when others then insert into r (check_name, pass, detail) values ('Can comment on own item', false, sqlerrm); end;

  begin perform public.client_decision('aaaaaaaa-0000-0000-0000-000000000001', 'approve', 'looks good');
        insert into r (check_name, pass, detail) values ('Can approve own item in review', true, '');
  exception when others then insert into r (check_name, pass, detail) values ('Can approve own item in review', false, sqlerrm); end;
end $$;

-- back to admin: confirm the approval landed, then clean up everything
reset role;
insert into r (check_name, pass, detail)
  select 'Approval saved with client name', status = 'approved' and approved_by = 'ISO A', status || ' by ' || coalesce(approved_by, '?')
  from public.deliverables where id = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into r (check_name, pass, detail)
  select 'Login was created in auth', count(*) = 2, count(*) || ' users' from auth.users where email like 'iso-_@example.test';

delete from auth.users where email like 'iso-_@example.test';
delete from public.workspaces where id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222');

insert into r (check_name, pass, detail)
  select 'Test data cleaned up', not exists (select 1 from public.workspaces where name like 'ISO Client %') and not exists (select 1 from auth.users where email like 'iso-_@example.test'), '';

select check_name, pass, detail from r order by n;
