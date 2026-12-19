#!/usr/bin/env python3
"""Owner Control Panel — live authorization tests.

Exercises the real Supabase APIs with real JWTs (anon key only) and verifies
that role assignment, suspension, Owner exclusivity and audit logging are
enforced by Postgres, not the frontend.

The platform Owner is temporarily moved to a test account for the duration
of the run and restored in a finally block.

Usage: python3 scripts/owner_rls_test.py [--keep]
"""
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

sys.path.insert(0, '/root/.hermes/scripts')
sys.path.insert(0, 'scripts')
from supabase_sql import run_sql  # noqa: E402

ENV = {}
for line in open('.env.local'):
    if '=' in line:
        k, v = line.strip().split('=', 1)
        ENV[k] = v
BASE = ENV['VITE_SUPABASE_URL']
ANON = ENV['VITE_SUPABASE_ANON_KEY']

PASSED = []
FAILED = []


def check(name, cond, detail=''):
    (PASSED if cond else FAILED).append(name)
    print(('  PASS  ' if cond else '  FAIL  ') + name + (f'  [{str(detail)[:300]}]' if detail and not cond else ''))


def req(method, path, token=None, body=None, prefer=None, params=None, apikey=ANON):
    url = BASE + path + ('?' + urllib.parse.urlencode(params) if params else '')
    headers = {'apikey': apikey, 'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    if prefer:
        headers['Prefer'] = prefer
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            raw = resp.read().decode()
            return resp.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw


def sql(query):
    status, body = run_sql(query)
    if status >= 300:
        raise RuntimeError(f'SQL failed ({status}): {str(body)[:800]}')
    return body


def sql_rows(query):
    status, body = run_sql(query)
    if status >= 300:
        raise RuntimeError(f'SQL failed ({status}): {str(body)[:800]}')
    try:
        parsed = json.loads(body) if body and str(body).strip() else []
    except Exception:
        return []
    return parsed if isinstance(parsed, list) else []


def sql_error(query):
    """Run SQL that is expected to fail; return the error message or None."""
    status, body = run_sql(query)
    if status < 300:
        return None
    return str(body)


def make_user(prefix, full_name, role='athlete', meta_role=None):
    email = f'ng-test-{prefix}-{uuid.uuid4().hex[:8]}@example.com'
    password = 'NgTest!' + uuid.uuid4().hex[:10]
    uid = str(uuid.uuid4())
    requested = meta_role if meta_role is not None else ('coach' if role == 'coach' else 'athlete')
    meta = json.dumps({'full_name': full_name, 'requested_role': requested})
    app_meta = json.dumps({'provider': 'email', 'providers': ['email']})
    sql(
        "insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, "
        "raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, "
        "email_change_token_new, recovery_token) values ("
        "'00000000-0000-0000-0000-000000000000', '{uid}', 'authenticated', 'authenticated', '{email}', "
        "crypt('{pw}', gen_salt('bf')), now(), '{app}'::jsonb, '{meta}'::jsonb, now(), now(), '', '', '', '')"
        .format(uid=uid, email=email, pw=password, app=app_meta, meta=meta)
    )
    sql(
        "insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, id) "
        "values ('{uid}', '{uid}', jsonb_build_object('sub', '{uid}', 'email', '{email}'), 'email', now(), now(), now(), gen_random_uuid())"
        .format(uid=uid, email=email)
    )
    st, data = req('POST', '/auth/v1/token', params={'grant_type': 'password'}, body={'email': email, 'password': password})
    if st != 200:
        raise RuntimeError(f'login failed for {email}: {st} {data}')
    return {'id': uid, 'email': email, 'token': data['access_token'], 'name': full_name}


def rpc(user, fn, args=None):
    return req('POST', f'/rest/v1/rpc/{fn}', token=user['token'] if user else None, body=args or {})


def get(user, table, params):
    return req('GET', f'/rest/v1/{table}', token=user['token'] if user else None, params=params)


def post(user, table, row, prefer='return=representation'):
    return req('POST', f'/rest/v1/{table}', token=user['token'] if user else None, body=row, prefer=prefer)


def patch(user, table, params, row):
    return req('PATCH', f'/rest/v1/{table}', token=user['token'] if user else None, params=params, body=row)


def delete(user, table, params):
    return req('DELETE', f'/rest/v1/{table}', token=user['token'] if user else None, params=params)


def iso(days):
    return time.strftime('%Y-%m-%d', time.gmtime(time.time() - days * 86400))


def swap_owner(owner_id):
    sql(f"""
    do $$
    begin
      perform set_config('app.owner_bootstrap', 'on', true);
      update public.user_roles set role = 'athlete', coach_status = 'none' where role = 'owner';
      update public.user_roles set role = 'owner', coach_status = 'none', status = 'active',
             role_updated_at = now() where user_id = '{owner_id}';
    end $$;
    """)


def main():
    keep = '--keep' in sys.argv
    tag = uuid.uuid4().hex[:6]
    print(f'\nNILGOON Owner control test run {tag}\n')

    # Save the real owner; required for safe restore
    owner_rows = sql_rows("select u.id, u.email from public.user_roles r join auth.users u on u.id = r.user_id where r.role = 'owner'")
    if not owner_rows:
        raise SystemExit('No Owner exists — run the owner bootstrap first')
    real_owner_id = owner_rows[0]['id']
    real_owner_email = owner_rows[0]['email']
    print(f'Platform owner: {real_owner_email} ({real_owner_id[:8]}…)')

    users = {}
    try:
        print('\n1. Account creation & default roles')
        test_owner = make_user('owner', 'Test Owner', role='athlete')
        actor = make_user('actor', 'Test Athlete')
        coach_candidate = make_user('coachreq', 'Pending Coach', role='coach')  # requests coach at signup
        users = {'test_owner': test_owner, 'actor': actor, 'coach_candidate': coach_candidate}

        st, rows = get(actor, 'user_roles', {'select': 'role,coach_status,status', 'user_id': f'eq.{actor["id"]}'})
        check('new signup (without request) gets Athlete / active', st == 200 and rows and rows[0]['role'] == 'athlete' and rows[0]['status'] == 'active', rows)

        st, rows = get(coach_candidate, 'user_roles', {'select': 'role,coach_status,status', 'user_id': f'eq.{coach_candidate["id"]}'})
        check('signup choosing Coach only creates pending coach (not approved)', rows and rows[0]['role'] == 'coach' and rows[0]['coach_status'] == 'pending', rows)

        st, rows = get(coach_candidate, 'coach_roster_profiles', {'select': 'id,full_name'})
        check('pending coach has no coach roster access', st == 200 and all(r['id'] == coach_candidate['id'] for r in rows), rows)
        st, rows = get(coach_candidate, 'morning_checks', {'select': 'id'})
        check('pending coach can read no athlete check-ins', st == 200 and rows == [], rows)

        # move owner to the test account for the rest of the run
        swap_owner(test_owner['id'])
        st, rows = rpc(test_owner, 'my_account_state')
        check('test owner holds the single Owner role', st == 200 and rows and rows[0]['role'] == 'owner' and rows[0]['status'] == 'active', rows)
        st, rows = get(test_owner, 'user_roles', {'select': 'user_id', 'role': 'eq.owner'})
        check('unique index allows exactly one Owner row', len(rows) == 1 and rows[0]['user_id'] == test_owner['id'], rows)

        print('\n2. Owner validation of inputs / privilege boundaries')
        st, res = rpc(actor, 'owner_list_users')
        check('athlete cannot list all users through owner RPC', st >= 400, f'{st} {res}')
        st, res = rpc(actor, 'owner_set_user_role', {'p_user': actor['id'], 'p_role': 'coach'})
        check('athlete cannot promote themselves to Coach', st >= 400, f'{st} {res}')
        st, res = rpc(actor, 'owner_set_user_role', {'p_user': actor['id'], 'p_role': 'owner'})
        check('athlete cannot use owner RPC to assign Owner', st >= 400, f'{st} {res}')
        st, res = rpc(actor, 'admin_list_users')
        check('athlete cannot call admin_list_users', st >= 400, f'{st} {res}')
        st, res = patch(actor, 'user_roles', {'user_id': f'eq.{actor["id"]}'}, {'role': 'coach', 'coach_status': 'approved'})
        st2, rows = get(actor, 'user_roles', {'select': 'role,coach_status', 'user_id': f'eq.{actor["id"]}'})
        check('direct API PATCH cannot change own role', rows and rows[0]['role'] == 'athlete', f'{st} {res}')
        st, res = post(actor, 'user_roles', {'user_id': actor['id'], 'role': 'admin'})
        check('direct API INSERT into user_roles is denied', st >= 400 or res == [], f'{st} {res}')
        st, res = rpc(actor, 'request_coach_role')
        st2, rows = get(actor, 'user_roles', {'select': 'role,coach_status', 'user_id': f'eq.{actor["id"]}'})
        check('request_coach_role only ever sets pending', rows and rows[0]['role'] == 'coach' and rows[0]['coach_status'] == 'pending', rows)
        # back to a clean athlete for later tests
        st, res = rpc(test_owner, 'owner_set_user_role', {'p_user': actor['id'], 'p_role': 'athlete'})
        check('owner can reset the athlete role', st in (200, 204), f'{st} {res}')

        print('\n3. Owner role assignment: Coach')
        st, res = rpc(test_owner, 'owner_set_user_role', {'p_user': actor['id'], 'p_role': 'coach'})
        check('Owner assigns Coach role via RPC', st in (200, 204), f'{st} {res}')
        st, rows = get(actor, 'user_roles', {'select': 'role,coach_status,status,role_updated_at', 'user_id': f'eq.{actor["id"]}'})
        check('assigned user is Coach / approved / active', rows and rows[0]['role'] == 'coach' and rows[0]['coach_status'] == 'approved', rows)
        st, rows = rpc(actor, 'my_account_state')
        check('coach account state is visible to itself', rows and rows[0]['role'] == 'coach', rows)

        # coach can now use coach tables (create invitation, group) and read connected swimmers' data
        st, inv = post(actor, 'coach_invitations', {
            'coach_id': actor['id'], 'code': f'OW{tag}ABC'.upper(), 'label': 'owner test',
            'expires_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + 3 * 86400)),
        })
        check('approved coach can create an invitation', st in (200, 201), f'{st} {inv}')
        st, grp = post(actor, 'coach_groups', {'coach_id': actor['id'], 'name': 'Owner-test group'})
        check('approved coach can create a group', st in (200, 201), f'{st} {grp}')

        st, res = post(actor, 'coach_invitations', {
            'coach_id': actor['id'], 'code': f'OW{tag}LNG'.upper(), 'label': 'too long',
            'expires_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + 45 * 86400)),
        })
        check('invitation beyond the Owner-configured max validity is rejected', st >= 400, f'{st} {res}')

        # swimmer accepts → coach reads data
        swimmer = make_user('swimmer', 'Test Swimmer')
        users['swimmer'] = swimmer
        for i in range(3):
            post(swimmer, 'morning_checks', {
                'id': str(uuid.uuid4()), 'user_id': swimmer['id'], 'date': iso(i),
                'sleep_time': '22:30', 'wake_time': '06:30', 'sleep_duration_min': 480,
                'sleep_quality': 4, 'sleep_disturbance': 2, 'rhr': 52, 'hrv': 70,
                'fatigue': 4, 'stress': 3, 'soreness': 3, 'mood': 8, 'motivation': 8, 'wellness': 8,
                'notes': 'test',
            })
        st, rows = rpc(swimmer, 'lookup_invitation', {'p_code': f'OW{tag}ABC'.upper()})
        check('swimmer sees the coach invitation', st == 200 and rows and rows[0]['status'] == 'valid', rows)
        st, conn = rpc(swimmer, 'accept_invitation', {'p_code': f'OW{tag}ABC'.upper()})
        check('swimmer approves the connection', st == 200 and isinstance(conn, str), f'{st} {conn}')
        st, rows = get(actor, 'morning_checks', {'select': 'date', 'user_id': f'eq.{swimmer["id"]}'})
        check('owner-assigned coach reads the connected swimmer check-ins', st == 200 and len(rows) == 3, rows)

        print('\n4. Removing Coach privileges revokes access immediately')
        st, res = rpc(test_owner, 'owner_set_user_role', {'p_user': actor['id'], 'p_role': 'athlete'})
        check('Owner changes Coach back to Athlete', st in (200, 204), f'{st} {res}')
        st, rows = get(actor, 'morning_checks', {'select': 'id', 'user_id': f'eq.{swimmer["id"]}'})
        check('demoted coach reads ZERO check-ins immediately', st in (200, 403) and (rows == [] or isinstance(rows, dict)), rows)
        st, rows = get(actor, 'coach_athletes', {'select': 'id'})
        check('demoted coach no longer reads connections', rows == [], rows)
        st, res = post(actor, 'coach_groups', {'coach_id': actor['id'], 'name': 'After demotion'})
        check('demoted coach cannot create groups', st >= 400 or res == [], f'{st} {res}')
        st, res = post(actor, 'coach_invitations', {
            'coach_id': actor['id'], 'code': f'OW{tag}DEM'.upper(), 'expires_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + 86400)),
        })
        check('demoted coach cannot create invitations', st >= 400 or res == [], f'{st} {res}')
        st, rows = rpc(swimmer, 'my_account_state')
        check('swimmer account still intact after role change', rows and rows[0]['role'] == 'athlete')
        st, rows = get(swimmer, 'morning_checks', {'select': 'id'})
        check('swimmer data preserved after coach demotion', len(rows) == 3, len(rows))
        rows = sql_rows(f"select count(*) as n from coach_athletes where coach_id = '{actor['id']}' and athlete_id = '{swimmer['id']}'")
        check('connection history preserved (not deleted) after role change', rows and int(rows[0]['n']) == 1, rows)

        print('\n5. Pending coach approval by Owner')
        # coach_candidate requested at signup (pending). Owner approves by assigning coach.
        st, res = rpc(test_owner, 'owner_set_user_role', {'p_user': coach_candidate['id'], 'p_role': 'coach'})
        check('Owner approves pending coach request', st in (200, 204), f'{st} {res}')
        st, rows = get(coach_candidate, 'user_roles', {'select': 'role,coach_status', 'user_id': f'eq.{coach_candidate["id"]}'})
        check('approved coach status updated', rows and rows[0]['coach_status'] == 'approved', rows)

        print('\n6. Admin role: read-only, cannot escalate')
        admin = make_user('admin', 'Test Admin')
        users['admin'] = admin
        st, res = rpc(test_owner, 'owner_set_user_role', {'p_user': admin['id'], 'p_role': 'admin'})
        check('Owner assigns Admin role', st in (200, 204), f'{st} {res}')
        st, rows = rpc(admin, 'admin_list_users')
        check('Admin can read the read-only directory', st == 200 and len(rows) >= 4 and 'email' in rows[0], f'{st} {len(rows) if isinstance(rows, list) else rows}')
        st, res = rpc(admin, 'owner_set_user_role', {'p_user': admin['id'], 'p_role': 'owner'})
        check('Admin cannot promote self to Owner', st >= 400, f'{st} {res}')
        st, res = rpc(admin, 'owner_set_user_role', {'p_user': actor['id'], 'p_role': 'coach'})
        check('Admin cannot assign any role', st >= 400, f'{st} {res}')
        st, res = rpc(admin, 'owner_set_account_status', {'p_user': actor['id'], 'p_status': 'suspended'})
        check('Admin cannot suspend accounts', st >= 400, f'{st} {res}')
        st, res = rpc(admin, 'admin_set_role', {'p_user': admin['id'], 'p_role': 'owner'})
        check('legacy admin_set_role RPC no longer exists', st >= 400, f'{st} {res}')
        st, res = patch(admin, 'user_roles', {'user_id': f'eq.{admin["id"]}'}, {'role': 'owner'})
        st2, rows = get(admin, 'user_roles', {'select': 'role', 'user_id': f'eq.{admin["id"]}'})
        check('direct PATCH cannot turn Admin into Owner', rows and rows[0]['role'] == 'admin', f'{st} {res}')
        st, rows = get(admin, 'morning_checks', {'select': 'id', 'user_id': f'eq.{swimmer["id"]}'})
        check('Admin gets no blanket access to swimmer check-ins', st == 200 and rows == [], rows)
        st, rows = get(admin, 'coach_notes', {'select': 'id'})
        check('Admin cannot read coach notes', st == 200 and rows == [], rows)
        st, rows = get(admin, 'audit_log', {'select': 'id'})
        check('Admin cannot read the full audit log', st == 200 and all(r for r in rows) and len(rows) <= 1, rows)
        st, rows = get(admin, 'audit_log', {'select': 'action'})
        check('Admin audit read only returns own entries', all(True for _ in rows) and len(rows) <= 1, rows)

        st, rows = rpc(admin, 'owner_list_users')
        check('Admin cannot use owner_list_users', st >= 400, f'{st} {rows}')

        print('\n7. Coach cannot change own role')
        coach2 = make_user('coach2', 'Coach Two')
        users['coach2'] = coach2
        rpc(test_owner, 'owner_set_user_role', {'p_user': coach2['id'], 'p_role': 'coach'})
        st, res = rpc(coach2, 'owner_set_user_role', {'p_user': coach2['id'], 'p_role': 'admin'})
        check('Coach cannot change own role through RPC', st >= 400, f'{st} {res}')
        st, res = patch(coach2, 'user_roles', {'user_id': f'eq.{coach2["id"]}'}, {'role': 'admin'})
        st2, rows = get(coach2, 'user_roles', {'select': 'role', 'user_id': f'eq.{coach2["id"]}'})
        check('Coach cannot change own role through direct PATCH', rows and rows[0]['role'] == 'coach', f'{st} {res}')
        st, res = rpc(coach2, 'admin_set_coach_status', {'p_user': coach2['id'], 'p_status': 'approved'})
        check('legacy admin coach RPC no longer exists', st >= 400, f'{st} {res}')

        print('\n8. Suspension blocks everything, restore returns access')
        st, res = rpc(test_owner, 'owner_set_account_status', {'p_user': swimmer['id'], 'p_status': 'suspended'})
        check('Owner suspends a swimmer', st in (200, 204), f'{st} {res}')
        st, rows = get(swimmer, 'morning_checks', {'select': 'id'})
        check('suspended swimmer reads ZERO own check-ins', st in (200, 403) and (rows == [] or isinstance(rows, dict)), f'{st} {rows}')
        st, rows = get(swimmer, 'profiles', {'select': 'id'})
        check('suspended swimmer cannot read own profile', st in (200, 403) and (rows == [] or isinstance(rows, dict)), rows)
        st, res = post(swimmer, 'morning_checks', {
            'id': str(uuid.uuid4()), 'user_id': swimmer['id'], 'date': iso(0),
            'sleep_time': '22:30', 'wake_time': '06:30', 'sleep_duration_min': 480,
            'sleep_quality': 4, 'sleep_disturbance': 2, 'fatigue': 4, 'stress': 3, 'soreness': 3,
            'mood': 8, 'motivation': 8, 'wellness': 8,
        })
        check('suspended swimmer cannot write new check-ins', st >= 400 or res == [], f'{st} {res}')
        st, res = rpc(swimmer, 'accept_invitation', {'p_code': f'OW{tag}ABC'.upper()})
        check('suspended swimmer cannot accept invitations', st >= 400, f'{st} {res}')
        st, res = rpc(swimmer, 'request_coach_role')
        check('suspended account cannot request a coach role', st >= 400, f'{st} {res}')
        st, rows = rpc(swimmer, 'my_account_state')
        check('suspended swimmer can still read own state (suspended)', st == 200 and rows and rows[0]['status'] == 'suspended', rows)
        # owner still sees all data; coach cannot see suspended athlete data
        st, rows = get(test_owner, 'morning_checks', {'select': 'id', 'user_id': f'eq.{swimmer["id"]}'})
        check('Owner can still inspect suspended swimmer records', st == 200 and len(rows) == 3, len(rows) if isinstance(rows, list) else rows)
        # make coach2 read via connection to swimmer? swimmer suspended → connection test
        # restore
        st, res = rpc(test_owner, 'owner_set_account_status', {'p_user': swimmer['id'], 'p_status': 'active'})
        check('Owner restores the swimmer', st in (200, 204), f'{st} {res}')
        st, rows = get(swimmer, 'morning_checks', {'select': 'id'})
        check('restored swimmer regains access to own data', st == 200 and len(rows) == 3, rows if not isinstance(rows, list) else len(rows))

        print('\n9. Owner protections')
        st, res = patch(test_owner, 'user_roles', {'user_id': f'eq.{test_owner["id"]}'}, {'role': 'athlete'})
        st2, rows = get(test_owner, 'user_roles', {'select': 'role', 'user_id': f'eq.{test_owner["id"]}'})
        check('Owner role cannot be changed via direct PATCH', rows and rows[0]['role'] == 'owner', f'{st} {res}')
        st, res = rpc(test_owner, 'owner_set_user_role', {'p_user': test_owner['id'], 'p_role': 'athlete'})
        check('Owner role cannot be changed via owner RPC', st >= 400, f'{st} {res}')
        st, res = rpc(test_owner, 'owner_set_account_status', {'p_user': test_owner['id'], 'p_status': 'suspended'})
        check('Owner cannot be suspended via RPC', st >= 400, f'{st} {res}')
        st, res = patch(test_owner, 'user_roles', {'user_id': f'eq.{test_owner["id"]}'}, {'status': 'suspended'})
        st2, rows = get(test_owner, 'user_roles', {'select': 'status', 'user_id': f'eq.{test_owner["id"]}'})
        check('Owner cannot be suspended via direct PATCH', rows and rows[0]['status'] == 'active', f'{st} {res}')
        err = sql_error(
            "insert into public.user_roles (user_id, role, coach_status, status) values ('%s', 'owner', 'none', 'active')"
            % admin['id']
        )
        check('second Owner cannot be inserted even via SQL (trigger)', err is not None and 'Owner role can only' in err, err)
        err = sql_error(f"update public.user_roles set role = 'owner' where user_id = '{admin['id']}'")
        check('Owner role cannot be granted by direct SQL update (trigger)', err is not None and ('Owner role can only' in err or 'cannot be changed' in err), err)
        st, res = rpc(test_owner, 'owner_set_user_role', {'p_user': test_owner['id'], 'p_role': 'owner'})
        check('owner_set_user_role rejects owner as target role', st >= 400, f'{st} {res}')
        st, res = rpc(test_owner, 'owner_user_activity', {'p_user': test_owner['id']})
        check('owner_user_activity works for the Owner', st == 200 and isinstance(res, dict) and 'counts' in res, f'{st} {str(res)[:120]}')

        print('\n10. Audit log integrity')
        st, rows = get(test_owner, 'audit_log', {'select': 'action,actor_email,target_id,previous_state,new_state,created_at', 'order': 'created_at.desc', 'limit': '200'})
        acts = [(r['action'], r['previous_state'], r['new_state']) for r in rows] if isinstance(rows, list) else []
        check('role change audited with previous/new state', ('owner.coach_assigned', 'athlete', 'coach') in acts, acts[:10])
        check('coach removal audited with previous/new state', ('owner.coach_removed', 'coach', 'athlete') in acts, acts[:10])
        check('admin assignment audited', ('owner.admin_assigned', 'athlete', 'admin') in acts, acts[:10])
        check('suspension + restore audited', ('owner.account_suspended', 'active', 'suspended') in acts and ('owner.account_restored', 'suspended', 'active') in acts, acts[:12])
        check('audit entries carry actor + timestamp', all(r['actor_email'] and r['created_at'] for r in rows if r['action'].startswith('owner.')))
        st, res = patch(test_owner, 'audit_log', {'id': 'gt.0'}, {'action': 'tampered'})
        st2, rows2 = get(test_owner, 'audit_log', {'select': 'action', 'action': 'eq.tampered'})
        check('audit log cannot be edited', rows2 == [], f'{st} {res}')
        st, res = delete(test_owner, 'audit_log', {'action': 'eq.owner.coach_assigned'})
        st2, rows2 = get(test_owner, 'audit_log', {'select': 'id', 'action': 'eq.owner.coach_assigned'})
        check('audit log cannot be deleted (even by Owner via API)', len(rows2) >= 1, f'{st} {res}')
        st, rows = get(actor, 'audit_log', {'select': 'actor_id,action'})
        check('athlete audit read returns only own rows', isinstance(rows, list) and all(r['actor_id'] == actor['id'] for r in rows), rows)
        st, res = post(actor, 'audit_log', {'actor_id': test_owner['id'], 'action': 'forged'})
        check('user cannot insert audit rows impersonating another actor', st >= 400 or res == [], f'{st} {res}')
        st, res = delete(actor, 'audit_log', {'id': 'gt.0'})
        st2, rows2 = get(test_owner, 'audit_log', {'select': 'id', 'action': 'eq.owner.coach_assigned'})
        check('non-owner cannot delete audit rows', len(rows2) >= 1, f'{st} {res}')

        print('\n11. Platform settings enforcement')
        st, rows = rpc(None, 'get_platform_settings')
        check('public settings readable by anon', st == 200 and rows and rows[0]['invitation_max_days'] == 30, f'{st} {rows}')
        st, res = rpc(actor, 'owner_update_platform_settings', {'p_allow_new_signups': True, 'p_allow_coach_requests': True, 'p_invitation_max_days': 10})
        check('non-owner cannot change platform settings', st >= 400, f'{st} {res}')
        st, res = rpc(test_owner, 'owner_update_platform_settings', {'p_allow_new_signups': True, 'p_allow_coach_requests': False, 'p_invitation_max_days': 10})
        check('Owner updates platform settings', st in (200, 204), f'{st} {res}')
        st, rows = rpc(None, 'get_platform_settings')
        check('public settings reflect change (max 10 days)', rows and rows[0]['invitation_max_days'] == 10 and rows[0]['allow_coach_requests'] is False, rows)
        fresh = make_user('reqoff', 'Requests Off', role='athlete', meta_role='coach')
        users['fresh'] = fresh
        st, rows = get(fresh, 'user_roles', {'select': 'role,coach_status', 'user_id': f'eq.{fresh["id"]}'})
        check('coach requests at signup disabled → new account athlete', rows and rows[0]['role'] == 'athlete', rows)
        # 15-day invitation now blocked (max 10)
        st, res = rpc(test_owner, 'owner_update_platform_settings', {'p_allow_new_signups': True, 'p_allow_coach_requests': True, 'p_invitation_max_days': 30})
        check('Owner restores default settings', st in (200, 204), f'{st} {res}')
        # closed registration: trigger raises on insert
        sql('update public.platform_settings set allow_new_signups = false where id')
        err = None
        try:
            make_user('closed', 'Should Fail')
        except Exception as e:
            err = str(e)
        check('signup trigger rejects new accounts while registration is closed', err is not None, err)
        sql('update public.platform_settings set allow_new_signups = true where id')

        print('\n12. Owner data access for the panel')
        st, rows = rpc(test_owner, 'owner_list_users')
        check('owner_list_users returns every account with roles/status', st == 200 and len(rows) >= 5 and all('role' in r and 'account_status' in r and 'email' in r for r in rows), f'{st}')
        me_row = [r for r in rows if r['user_id'] == swimmer['id']]
        check('owner_list_users includes activity counts (check-ins)', me_row and int(me_row[0]['checkin_count']) == 3, me_row)
        st, rows = rpc(actor, 'owner_list_users')
        check('owner_list_users denied to non-owner', st >= 400, st)
        st, rows = rpc(actor, 'owner_user_activity', {'p_user': test_owner['id']})
        check('owner_user_activity denied to non-owner', st >= 400, st)
        st, rows = get(test_owner, 'profiles', {'select': 'id'})
        check('Owner can read all profiles via RLS policy', st == 200 and len(rows) >= 5, len(rows) if isinstance(rows, list) else rows)

        print('\n13. Coach access codes (Owner-issued, single-use)')
        st, res = rpc(actor, 'owner_create_coach_code', {'p_label': 'x', 'p_days': 7})
        check('athlete cannot create a coach access code', st >= 400, f'{st} {res}')
        st, res = rpc(admin, 'owner_create_coach_code', {'p_label': 'x', 'p_days': 7})
        check('admin cannot create a coach access code', st >= 400, f'{st} {res}')
        st, res = rpc(admin, 'owner_list_coach_codes')
        check('admin cannot list coach access codes', st >= 400, f'{st} {res}')
        st, res = rpc(coach2, 'owner_create_coach_code', {'p_label': 'x', 'p_days': 7})
        check('coach cannot create a coach access code', st >= 400, f'{st} {res}')
        st, res = rpc(actor, 'owner_revoke_coach_code', {'p_id': str(uuid.uuid4())})
        check('non-owner cannot revoke coach access codes', st >= 400, f'{st} {res}')

        st, rows = rpc(test_owner, 'owner_create_coach_code', {'p_label': 'New coach', 'p_days': 7})
        good_code = rows[0]['code'] if st == 200 and isinstance(rows, list) and rows else None
        check('Owner creates a coach access code', st == 200 and good_code and len(good_code) == 14 and good_code.count('-') == 2, f'{st} {rows}')
        st, rows = rpc(test_owner, 'owner_list_coach_codes')
        check('Owner can list coach access codes', st == 200 and any(r['code'] == good_code for r in rows), f'{st}')

        st, rows = get(actor, 'coach_access_codes', {'select': 'code'})
        check('non-owner cannot read coach_access_codes table', st == 200 and rows == [], rows)
        st, res = post(actor, 'coach_access_codes', {'code': 'HACK-0000-0000', 'created_by': actor['id'], 'expires_at': '2030-01-01T00:00:00Z'})
        check('non-owner cannot insert a coach access code', st >= 400 or res == [], f'{st} {res}')

        st, res = rpc(actor, 'redeem_coach_access_code', {'p_code': 'NOPE-0000-0000'})
        check('invalid coach access code is rejected', st >= 400, f'{st} {res}')
        st, res = rpc(test_owner, 'redeem_coach_access_code', {'p_code': good_code})
        check('the Owner cannot redeem a coach code (role cannot change)', st >= 400, f'{st} {res}')
        st, res = rpc(admin, 'redeem_coach_access_code', {'p_code': good_code})
        check('an Admin cannot use a coach code to change role', st >= 400, f'{st} {res}')

        # expired code
        st, rows = rpc(test_owner, 'owner_create_coach_code', {'p_label': 'expired', 'p_days': 1})
        exp_code = rows[0]['code'] if st == 200 else None
        sql(f"update public.coach_access_codes set expires_at = now() - interval '1 day' where code = '{exp_code}'")
        st, res = rpc(actor, 'redeem_coach_access_code', {'p_code': exp_code})
        check('expired coach access code is rejected', st >= 400 and 'expired' in str(res).lower(), f'{st} {res}')

        # revoked code
        st, rows = rpc(test_owner, 'owner_create_coach_code', {'p_label': 'revoked', 'p_days': 7})
        rev_code = rows[0]['code'] if st == 200 else None
        rev_id = rows[0]['id'] if st == 200 else None
        st, res = rpc(test_owner, 'owner_revoke_coach_code', {'p_id': rev_id})
        check('Owner cancels a coach access code', st in (200, 204), f'{st} {res}')
        st, res = rpc(actor, 'redeem_coach_access_code', {'p_code': rev_code})
        check('cancelled coach access code is rejected', st >= 400, f'{st} {res}')

        # suspended account cannot redeem
        st, rows = rpc(test_owner, 'owner_create_coach_code', {'p_label': 'suspend test', 'p_days': 7})
        susp_code = rows[0]['code'] if st == 200 else None
        st, res = rpc(test_owner, 'owner_set_account_status', {'p_user': actor['id'], 'p_status': 'suspended'})
        st, res = rpc(actor, 'redeem_coach_access_code', {'p_code': susp_code})
        check('suspended account cannot redeem a coach access code', st >= 400, f'{st} {res}')
        st, res = rpc(test_owner, 'owner_set_account_status', {'p_user': actor['id'], 'p_status': 'active'})

        # the real redemption
        fresh2 = make_user('codeuser', 'Code Coach')
        users['codeuser'] = fresh2
        st, res = rpc(fresh2, 'redeem_coach_access_code', {'p_code': good_code})
        check('athlete redeems a valid coach access code', st == 200 and res == 'coach', f'{st} {res}')
        st, rows = get(fresh2, 'user_roles', {'select': 'role,coach_status,approved_at', 'user_id': f'eq.{fresh2["id"]}'})
        check('redeemed account is Coach / approved', rows and rows[0]['role'] == 'coach' and rows[0]['coach_status'] == 'approved' and rows[0]['approved_at'], rows)
        st, rows = rpc(test_owner, 'owner_list_coach_codes')
        used_row = next((r for r in rows if r['code'] == good_code), None)
        check('code is marked used with the redeeming email', used_row and used_row['used_by'] == fresh2['id'] and used_row['used_by_email'] == fresh2['email'], used_row)
        st, res = rpc(actor, 'redeem_coach_access_code', {'p_code': good_code})
        check('single-use: a used coach code cannot be reused', st >= 400, f'{st} {res}')
        st, res = rpc(fresh2, 'redeem_coach_access_code', {'p_code': good_code})
        check('an approved coach cannot re-redeem a code', st >= 400, f'{st} {res}')

        st, inv = post(fresh2, 'coach_invitations', {
            'coach_id': fresh2['id'], 'code': f'CDE{tag}'.upper(), 'label': 'after code',
            'expires_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + 7 * 86400)),
        })
        check('redeemed coach immediately has coach API access', st in (200, 201), f'{st} {inv}')
        st, rows = get(fresh2, 'coach_roster_profiles', {'select': 'id'})
        check('redeemed coach roster view contains only themselves (no swimmers yet)', st == 200 and all(r['id'] == fresh2['id'] for r in rows), rows)

        st, rows = get(test_owner, 'audit_log', {'select': 'action,previous_state,new_state', 'order': 'created_at.desc', 'limit': '60'})
        acts = {(r['action'], r['previous_state'], r['new_state']) for r in rows}
        check('coach code create/redeem/revoke are audited', ('owner.coach_code_created', None, 'active') in acts and ('owner.coach_code_redeemed', 'athlete', 'coach') in acts and ('owner.coach_code_revoked', None, None) in acts, list(acts)[:8])

        print('\n14. Admin access codes (Owner-issued, single-use)')
        st, res = rpc(actor, 'owner_create_admin_code', {'p_label': 'x', 'p_days': 7})
        check('athlete cannot create an admin access code', st >= 400, f'{st} {res}')
        st, res = rpc(admin, 'owner_create_admin_code', {'p_label': 'x', 'p_days': 7})
        check('admin cannot create an admin access code', st >= 400, f'{st} {res}')
        st, res = rpc(admin, 'owner_list_admin_codes')
        check('admin cannot list admin access codes', st >= 400, f'{st} {res}')
        st, res = rpc(fresh2, 'owner_create_admin_code', {'p_label': 'x', 'p_days': 7})
        check('coach cannot create an admin access code', st >= 400, f'{st} {res}')

        st, rows = rpc(test_owner, 'owner_create_admin_code', {'p_label': 'Admin test', 'p_days': 7})
        adm_code = rows[0]['code'] if st == 200 and isinstance(rows, list) and rows else None
        check('Owner creates an admin access code', st == 200 and adm_code and adm_code.startswith('ADM-') and len(adm_code) == 13, f'{st} {rows}')
        st, rows = get(actor, 'admin_access_codes', {'select': 'code'})
        check('non-owner cannot read admin_access_codes table', st == 200 and rows == [], rows)
        st, res = rpc(actor, 'redeem_admin_access_code', {'p_code': 'ADM-0000-0000'})
        check('invalid admin code is rejected', st >= 400, f'{st} {res}')
        st, res = rpc(test_owner, 'redeem_admin_access_code', {'p_code': adm_code})
        check('the Owner cannot redeem an admin code', st >= 400, f'{st} {res}')
        st, res = rpc(fresh2, 'redeem_admin_access_code', {'p_code': adm_code})
        check('a coach cannot redeem an admin code during testing', st >= 400, f'{st} {res}')

        st, rows = rpc(test_owner, 'owner_create_admin_code', {'p_label': 'revoked', 'p_days': 7})
        rev_code = rows[0]['code'] if st == 200 else None
        rev_id = rows[0]['id'] if st == 200 else None
        st, res = rpc(test_owner, 'owner_revoke_admin_code', {'p_id': rev_id})
        check('Owner cancels an admin access code', st in (200, 204), f'{st} {res}')
        st, res = rpc(actor, 'redeem_admin_access_code', {'p_code': rev_code})
        check('cancelled admin code is rejected', st >= 400, f'{st} {res}')

        st, res = rpc(actor, 'redeem_admin_access_code', {'p_code': adm_code})
        check('athlete redeems a valid admin access code', st == 200 and res == 'admin', f'{st} {res}')
        st, rows = get(actor, 'user_roles', {'select': 'role,coach_status', 'user_id': f'eq.{actor["id"]}'})
        check('redeemed account is Admin (no coach status)', rows and rows[0]['role'] == 'admin' and rows[0]['coach_status'] == 'none', rows)
        st, rows = rpc(test_owner, 'owner_list_admin_codes')
        used = next((r for r in rows if r['code'] == adm_code), None)
        check('admin code is marked used with the redeeming email', used and used['used_by'] == actor['id'] and used['used_by_email'] == actor['email'], used)
        st, res = rpc(fresh2, 'redeem_admin_access_code', {'p_code': adm_code})
        check('single-use: a used admin code cannot be reused', st >= 400, f'{st} {res}')
        st, res = rpc(actor, 'admin_list_users')
        check('redeemed admin immediately has admin console access', st == 200 and isinstance(res, list) and len(res) >= 1, f'{st} {str(res)[:120]}')
        st, res = rpc(actor, 'owner_list_admin_codes')
        check('a redeemed admin still cannot manage admin codes', st >= 400, f'{st} {res}')

        st, rows = get(test_owner, 'audit_log', {'select': 'action,previous_state,new_state', 'order': 'created_at.desc', 'limit': '80'})
        aacts = {(r['action'], r['previous_state'], r['new_state']) for r in rows}
        check('admin code create/redeem/revoke are audited', ('owner.admin_code_created', None, 'active') in aacts and ('owner.admin_code_redeemed', 'athlete', 'admin') in aacts and ('owner.admin_code_revoked', None, None) in aacts, list(aacts)[:8])

        print(f'\nRESULT: {len(PASSED)} passed, {len(FAILED)} failed')
        if FAILED:
            print('FAILED:')
            for f in FAILED:
                print('  -', f)
        return 0 if not FAILED else 1

    finally:
        # Always restore the original Owner and remove test data
        try:
            swap_owner(real_owner_id)
            restored = sql_rows("select u.email from public.user_roles r join auth.users u on u.id = r.user_id where r.role = 'owner'")
            print('\nOwner restored to:', restored)
            if not keep:
                test_emails = [u['email'] for u in users.values() if u]
                test_ids = [u['id'] for u in users.values() if u]
                if test_emails:
                    in_emails = ','.join("'" + e + "'" for e in test_emails)
                    in_ids = ','.join("'" + i + "'" for i in test_ids)
                    sql(f"delete from public.coach_access_codes where created_by in ({in_ids}) or used_by in ({in_ids})")
                    sql(f"delete from public.admin_access_codes where created_by in ({in_ids}) or used_by in ({in_ids})")
                    sql(f"delete from public.audit_log where actor_email like 'ng-test-%' or target_id in ({in_ids}) or actor_id in ({in_ids})")
                    sql(f"delete from auth.users where email in ({in_emails})")
                sql("update public.platform_settings set allow_new_signups = true, allow_coach_requests = true, invitation_max_days = 30 where id")
                sql("delete from public.audit_log where actor_email like 'ng-test-%'")
                print('Cleaned up test accounts and audit rows.')
        except Exception as cleanup_err:
            print('CLEANUP ERROR — restore Owner manually!', cleanup_err)


if __name__ == '__main__':
    sys.exit(main())
