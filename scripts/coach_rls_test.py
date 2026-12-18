#!/usr/bin/env python3
"""End-to-end authorisation tests for NILGOON's coach dashboard.

Runs against the live Supabase project using only the PUBLIC anon key and
real signed-in JWTs — i.e. exactly what a browser could do. It proves that
Row Level Security, not the frontend, enforces access.

Usage: python3 scripts/coach_rls_test.py [--keep]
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
    print(('  PASS  ' if cond else '  FAIL  ') + name + (f'  [{detail}]' if detail and not cond else ''))


def req(method, path, token=None, body=None, prefer=None, params=None):
    url = BASE + path + ('?' + urllib.parse.urlencode(params) if params else '')
    headers = {'apikey': ANON, 'Content-Type': 'application/json'}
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
        raise RuntimeError(f'SQL failed ({status}): {body[:500]}')
    return body


def make_user(prefix, full_name, role='athlete'):
    email = f'ng-test-{prefix}-{uuid.uuid4().hex[:8]}@example.com'
    password = 'NgTest!' + uuid.uuid4().hex[:10]
    uid = str(uuid.uuid4())
    meta = json.dumps({'full_name': full_name, 'requested_role': 'coach' if role == 'coach' else 'athlete'})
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
    status, data = req('POST', '/auth/v1/token', params={'grant_type': 'password'}, body={'email': email, 'password': password})
    if status != 200:
        raise RuntimeError(f'login failed for {email}: {status} {data}')
    return {'id': uid, 'email': email, 'token': data['access_token'], 'name': full_name}


def rpc(user, fn, args=None):
    return req('POST', f'/rest/v1/rpc/{fn}', token=user['token'], body=args or {})


def get(user, table, params):
    return req('GET', f'/rest/v1/{table}', token=user['token'], params=params)


def post(user, table, row, prefer='return=representation'):
    return req('POST', f'/rest/v1/{table}', token=user['token'], body=row, prefer=prefer)


def patch(user, table, params, row):
    return req('PATCH', f'/rest/v1/{table}', token=user['token'], params=params, body=row)


def delete(user, table, params):
    return req('DELETE', f'/rest/v1/{table}', token=user['token'], params=params)


def iso(d):
    return time.strftime('%Y-%m-%d', time.gmtime(time.time() - d * 86400))


def main():
    keep = '--keep' in sys.argv
    tag = uuid.uuid4().hex[:6]
    print(f'\nNILGOON coach RLS test run {tag}\n')

    print('1. Accounts & signup roles')
    athlete_a = make_user('athletea', 'Test Swimmer A')
    athlete_b = make_user('athleteb', 'Test Swimmer B')
    coach_x = make_user('coachx', 'Test Coach X', role='coach')
    coach_y = make_user('coachy', 'Test Coach Y', role='coach')
    admin = make_user('admin', 'Test Admin')

    st, rows = get(coach_x, 'user_roles', {'select': 'role,coach_status', 'user_id': f'eq.{coach_x["id"]}'})
    check('public signup requesting coach only creates a PENDING coach', st == 200 and rows and rows[0]['coach_status'] == 'pending', rows)

    st, rows = get(athlete_a, 'user_roles', {'select': 'role,coach_status', 'user_id': f'eq.{athlete_a["id"]}'})
    check('default signup role is athlete/none', rows and rows[0]['role'] == 'athlete' and rows[0]['coach_status'] == 'none')

    st, rows = get(coach_x, 'coach_roster_profiles', {'select': 'id'})
    check('pending coach roster view contains only their own profile', st == 200 and all(r['id'] == coach_x['id'] for r in rows), rows)

    print('\n2. Approved vs unapproved coach')
    # pending coach cannot create invitations or read any checks
    st, inv = post(coach_x, 'coach_invitations', {'coach_id': coach_x['id'], 'code': f'PEND-{tag}', 'expires_at': '2030-01-01T00:00:00Z'})
    check('pending coach cannot create invitation (RLS blocks insert)', st in (401, 403) or inv in ([], None), inv)
    st, rows = get(coach_x, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
    check('pending coach cannot read any morning_checks', st == 200 and rows == [], rows)

    # promote admin via SQL (bootstrap step), then use admin RPC to approve coach X
    sql(f"update public.user_roles set role='admin', coach_status='approved' where user_id='{admin['id']}'")
    st, rows = get(admin, 'user_roles', {'select': 'role', 'user_id': f'eq.{admin["id"]}'})
    check('admin bootstrap role is visible to itself', rows and rows[0]['role'] == 'admin')

    st, res = rpc(coach_x, 'admin_set_coach_status', {'p_user': coach_y['id'], 'p_status': 'approved'})
    check('non-admin cannot approve a coach (RPC rejects)', st >= 400, f'{st} {res}')

    st, res = rpc(admin, 'user_roles', {})
    st, rows = get(admin, 'user_roles', {'select': 'coach_status', 'user_id': f'eq.{coach_x["id"]}'})
    check('coach remains pending before admin action', rows and rows[0]['coach_status'] == 'pending')
    st, res = rpc(admin, 'admin_set_coach_status', {'p_user': coach_x['id'], 'p_status': 'approved'})
    check('admin can approve coach X', st in (200, 204), f'{st} {res}')
    st, res = rpc(admin, 'admin_set_coach_status', {'p_user': coach_y['id'], 'p_status': 'approved'})
    check('admin can approve coach Y', st in (200, 204), f'{st} {res}')

    st, rows = get(coach_x, 'coach_roster_profiles', {'select': 'id', 'id': f'eq.{athlete_a["id"]}'})
    check('approved coach STILL cannot see a non-connected swimmer', st == 200 and rows == [], rows)

    print('\n3. Athlete data creation (existing swimmer flow, untouched)')
    checks_created = 0
    for i in range(18, -1, -1):
        day = iso(i)
        row = {
            'id': str(uuid.uuid4()), 'user_id': athlete_a['id'], 'date': day,
            'sleep_time': '22:45', 'wake_time': '06:15', 'sleep_duration_min': 450,
            'sleep_quality': 2 if i < 3 else 4, 'sleep_disturbance': 3 if i < 3 else 2,
            'rhr': 52 if i % 2 == 0 else None, 'hrv': 70 if i % 3 == 0 else None,
            'fatigue': 8 if i < 2 else 4, 'stress': 7 if i < 2 else 3, 'soreness': 5,
            'mood': 6, 'motivation': 7, 'wellness': 6, 'notes': f'test note day {day}',
        }
        st, res = post(athlete_a, 'morning_checks', row)
        if st in (200, 201):
            checks_created += 1
    check('athlete can insert own Morning Check-ins', checks_created == 19, str(checks_created))
    st, res = post(athlete_a, 'training_sessions', {
        'id': str(uuid.uuid4()), 'user_id': athlete_a['id'], 'date': iso(1), 'type': 'Pool',
        'duration_min': 90, 'rpe': 7, 'distance_m': 4500, 'notes': 'test session',
    })
    check('athlete can insert own training session', st in (200, 201), res)
    st, rows = get(athlete_a, 'morning_checks', {'select': 'date', 'user_id': f'eq.{athlete_b["id"]}'})
    check('swimmer B cannot read swimmer A checks (own rows only)', st == 200 and rows == [], rows)
    st, res = post(athlete_a, 'morning_checks', {**row, 'id': str(uuid.uuid4()), 'user_id': athlete_b['id']})
    check('swimmer cannot insert a check-in for another swimmer', st >= 400, f'{st} {res}')

    print('\n4. Invitations (single-use, expiring, swimmer-approved)')
    code = f'NGT{tag}'.upper()
    st, inv = post(coach_x, 'coach_invitations', {'coach_id': coach_x['id'], 'code': code, 'label': 'RLS test', 'expires_at': '2030-01-01T00:00:00Z'})
    check('approved coach creates invitation', st in (200, 201), inv)
    code2 = f'EXP{tag}'.upper()
    st, inv2 = post(coach_x, 'coach_invitations', {'coach_id': coach_x['id'], 'code': code2, 'label': 'expired', 'expires_at': '2020-01-01T00:00:00Z'})
    check('approved coach creates a second (expired) invitation', st in (200, 201), inv2)

    st, rows = get(athlete_a, 'coach_invitations', {'select': 'code'})
    check('swimmer cannot browse coach_invitations table directly', st == 200 and rows == [], rows)

    st, rows = rpc(athlete_a, 'lookup_invitation', {'p_code': code})
    check('swimmer can look up code and see coach name + expiry', st == 200 and rows and rows[0]['status'] == 'valid' and rows[0]['coach_name'] == 'Test Coach X', rows)

    st, rows = rpc(athlete_a, 'accept_invitation', {'p_code': code2})
    check('expired invitation cannot be accepted', st >= 400, f'{st} {rows}')

    st, res = rpc(coach_x, 'accept_invitation', {'p_code': code})
    check('coach cannot accept own invitation', st >= 400, f'{st} {res}')

    st, conn_id = rpc(athlete_a, 'accept_invitation', {'p_code': code})
    check('swimmer accepts invitation → connection id', st == 200 and isinstance(conn_id, str), f'{st} {conn_id}')

    st, res = rpc(athlete_b, 'accept_invitation', {'p_code': code})
    check('single-use: second swimmer cannot reuse the code', st >= 400, f'{st} {res}')

    st, rows = get(athlete_a, 'coach_athletes', {'select': 'id,status,coach_id', 'coach_id': f'eq.{coach_x["id"]}'})
    check('swimmer sees the connection they approved', st == 200 and any(r['status'] == 'active' for r in rows), rows)

    st, rows = get(coach_x, 'coach_roster_profiles', {'select': 'id,full_name,email' if False else 'id,full_name', 'id': f'eq.{athlete_a["id"]}'})
    check('connected coach now sees swimmer in roster view', st == 200 and len(rows) == 1 and rows[0]['full_name'] == 'Test Swimmer A', rows)
    st, rows = get(coach_x, 'coach_roster_profiles', {'select': 'id', 'id': f'eq.{athlete_b["id"]}'})
    check('connected coach still cannot see unrelated swimmer B', rows == [], rows)

    print('\n5. Coach read access is scoped & read-only')
    st, rows = get(coach_x, 'morning_checks', {'select': 'date,sleep_quality,rhr,notes', 'user_id': f'eq.{athlete_a["id"]}', 'order': 'date.asc'})
    check('coach reads all real check-ins of connected swimmer', st == 200 and len(rows) == 19, f'{st} {len(rows) if isinstance(rows, list) else rows}')
    st, rows = get(coach_x, 'training_sessions', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
    check('coach reads connected swimmer sessions', st == 200 and len(rows) == 1, rows)
    st, rows = get(coach_x, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_b["id"]}'})
    check('coach cannot read unrelated swimmer B check-ins', st == 200 and rows == [], rows)

    st, rows = patch(coach_x, 'morning_checks', {'user_id': f'eq.{athlete_a["id"]}'}, {'fatigue': 1, 'notes': 'tampered'})
    rows = rows if isinstance(rows, list) else []
    check('coach CANNOT edit athlete check-ins (update returns no rows)', st in (200, 204) and rows == [], f'{st} {rows}')
    st, rows = delete(coach_x, 'morning_checks', {'user_id': f'eq.{athlete_a["id"]}'})
    st2, still = get(athlete_a, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
    check('coach CANNOT delete athlete check-ins', len(still) == 19, len(still))

    st, rows = get(coach_y, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
    check('a different approved coach cannot read swimmer A', rows == [], rows)
    st, rows = get(coach_y, 'coach_athletes', {'select': 'id', 'coach_id': f'eq.{coach_x["id"]}'})
    check('coach Y cannot read coach X connections', rows == [], rows)
    st, rows = get(coach_y, 'coach_invitations', {'select': 'code', 'coach_id': f'eq.{coach_x["id"]}'})
    check('coach Y cannot read coach X invitations', rows == [], rows)

    st, rows = get(athlete_a, 'coach_roster_profiles', {'select': 'id,full_name'})
    ids = {r['id'] for r in rows} if isinstance(rows, list) else set()
    check('swimmer roster view includes self and connected coach only', athlete_a['id'] in ids and coach_x['id'] in ids and athlete_b['id'] not in ids and coach_y['id'] not in ids, rows)

    print('\n6. Groups, assignment, notes, alerts, settings')
    st, grp = post(coach_x, 'coach_groups', {'coach_id': coach_x['id'], 'name': 'Competitive'})
    check('coach creates a group', st in (200, 201) and isinstance(grp, list) and grp, grp)
    gid = grp[0]['id'] if isinstance(grp, list) and grp else None

    st, res = patch(coach_y, 'coach_groups', {'id': f'eq.{gid}'}, {'name': 'Hijacked'})
    check('other coach cannot rename group', st in (200, 204) and (res == [] or res is None), f'{st} {res}')
    st, res = rpc(coach_y, 'set_athlete_group', {'p_connection': conn_id, 'p_group': gid})
    check('other coach cannot assign swimmer to coach X group', st >= 400, f'{st} {res}')
    st, res = rpc(coach_x, 'set_athlete_group', {'p_connection': conn_id, 'p_group': gid})
    check('coach X assigns swimmer to own group', st in (200, 204), f'{st} {res}')
    st, rows = get(coach_x, 'coach_athletes', {'select': 'group_id', 'id': f'eq.{conn_id}'})
    check('group assignment persisted on connection', rows and rows[0]['group_id'] == gid, rows)
    st, rows = get(athlete_a, 'coach_groups', {'select': 'id,name'})
    check('swimmer sees only their own group name (not other groups)', st == 200 and len(rows) == 1 and rows[0]['name'] == 'Competitive', rows)
    st, rows = get(athlete_b, 'coach_groups', {'select': 'id'})
    check('unrelated swimmer B sees no groups', rows == [], rows)

    st, note = post(coach_x, 'coach_notes', {'coach_id': coach_x['id'], 'athlete_id': athlete_a['id'], 'title': 'Private note', 'body': 'coach only'})
    check('coach saves a private note on connected swimmer', st in (200, 201), note)
    st, rows = get(coach_y, 'coach_notes', {'select': 'id'})
    check('other coach cannot read the note', rows == [], rows)
    st, rows = get(athlete_a, 'coach_notes', {'select': 'id'})
    check('athlete cannot read coach notes', rows == [], rows)
    st, rows = get(admin, 'coach_notes', {'select': 'title'})
    check('administrator can read notes for support', st == 200 and len(rows) >= 1, rows)
    st, note2 = post(coach_x, 'coach_notes', {'coach_id': coach_x['id'], 'athlete_id': athlete_b['id'], 'title': 'Not connected', 'body': 'x'})
    check('coach cannot write a note on a non-connected swimmer', st >= 400, f'{st} {note2}')

    st, rows = post(coach_x, 'alert_reviews', {'coach_id': coach_x['id'], 'athlete_id': athlete_a['id'], 'alert_key': f'readiness_drop:{athlete_a["id"]}:{iso(0)}', 'rule': 'readiness_drop', 'summary': 'test', 'detected_at': iso(0)})
    check('coach records an alert review', st in (200, 201), rows)
    st, rows = delete(coach_x, 'alert_reviews', {'alert_key': f'eq.readiness_drop:{athlete_a["id"]}:{iso(0)}'})
    st2, rows = get(coach_x, 'alert_reviews', {'select': 'id', 'alert_key': f'eq.readiness_drop:{athlete_a["id"]}:{iso(0)}'})
    check('alert reviews cannot be deleted (history preserved)', rows and len(rows) == 1, rows)
    st, rows = get(coach_y, 'alert_reviews', {'select': 'id'})
    check('other coach cannot read coach X alert reviews', rows == [], rows)

    st, rows = post(coach_x, 'coach_settings', {'coach_id': coach_x['id'], 'alert_config': {'readinessDrop': 10}}, prefer='resolution=merge-duplicates,return=representation')
    check('coach saves alert settings', st in (200, 201), rows)
    st, rows = get(coach_x, 'coach_settings', {'select': 'alert_config'})
    check('coach reads own alert settings', rows and rows[0]['alert_config'].get('readinessDrop') == 10, rows)

    print('\n7. Profile privacy & admin')
    st, rows = get(coach_x, 'profiles', {'select': 'id,email', 'id': f'eq.{athlete_a["id"]}'})
    check('coach cannot read athlete profiles table (email stays private; uses roster view)', rows == [], rows)
    st, rows = get(athlete_b, 'profiles', {'select': 'id', 'id': f'eq.{athlete_a["id"]}'})
    check('swimmer B cannot read swimmer A profile', rows == [], rows)
    st, rows = get(admin, 'profiles', {'select': 'email', 'id': f'eq.{athlete_a["id"]}'})
    check('admin can read profiles (verification)', st == 200 and len(rows) == 1, rows)

    st, rows = get(coach_x, 'user_roles', {'select': 'role'})
    check('coach cannot read other users roles table directly', st == 200 and all(r for r in rows) and len(rows) <= 1, rows)
    st, res = patch(coach_x, 'user_roles', {'user_id': f'eq.{coach_x["id"]}'}, {'role': 'admin', 'coach_status': 'approved'})
    check('coach cannot self-promote to admin', st in (200, 204) and (res == [] or res is None), f'{st} {res}')
    st, rows = get(coach_x, 'user_roles', {'select': 'role', 'user_id': f'eq.{coach_x["id"]}'})
    check('coach role is still coach after self-promotion attempt', rows and rows[0]['role'] == 'coach', rows)

    print('\n8. Revocation removes access immediately')
    st, res = rpc(coach_x, 'revoke_connection', {'p_connection': conn_id})
    check('coach revokes connection', st in (200, 204), f'{st} {res}')
    st, rows = get(coach_x, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
    check('after revoke, coach reads ZERO check-ins', rows == [], rows)
    st, rows = get(coach_x, 'coach_roster_profiles', {'select': 'id', 'id': f'eq.{athlete_a["id"]}'})
    check('after revoke, swimmer disappears from roster view', rows == [], rows)
    st, rows = get(coach_x, 'training_sessions', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
    check('after revoke, coach reads ZERO training sessions', rows == [], rows)
    st, rows = get(athlete_a, 'coach_groups', {'select': 'id'})
    check('after revoke, swimmer no longer sees coach group', rows == [], rows)

    print('\n9. Swimmer can disconnect by themselves')
    code3 = f'NGU{tag}'.upper()
    post(coach_x, 'coach_invitations', {'coach_id': coach_x['id'], 'code': code3, 'label': 'second', 'expires_at': '2030-01-01T00:00:00Z'})
    st, conn2 = rpc(athlete_a, 'accept_invitation', {'p_code': code3})
    st, cid = rpc(athlete_a, 'accept_invitation', {'p_code': code3})
    st, rows = get(coach_x, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
    check('coach regains access after a fresh swimmer approval', len(rows) == 19, len(rows))
    st, list_conn = get(athlete_a, 'coach_athletes', {'select': 'id,status', 'coach_id': f'eq.{coach_x["id"]}', 'status': 'eq.active'})
    active_id = list_conn[0]['id']
    st, res = rpc(athlete_a, 'revoke_connection', {'p_connection': active_id})
    check('swimmer disconnects from coach', st in (200, 204), f'{st} {res}')
    st, rows = get(coach_x, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
    check('after swimmer disconnect, coach reads ZERO check-ins', rows == [], rows)

    st, res = rpc(coach_y, 'revoke_connection', {'p_connection': active_id})
    check('unrelated coach cannot revoke someone else’s connection', st >= 400, f'{st} {res}')

    print('\n10. Audit log')
    st, rows = get(admin, 'audit_log', {'select': 'action', 'order': 'created_at.desc', 'limit': '100'})
    actions = {r['action'] for r in rows} if isinstance(rows, list) else set()
    check('audit log records connection accept + revoke + approval events', {'connection.accepted', 'connection.revoked', 'admin.coach_status'} <= actions, actions)
    st, rows = get(athlete_a, 'audit_log', {'select': 'actor_id'})
    check('swimmer cannot read other users audit entries', isinstance(rows, list) and all(r.get('actor_id') == athlete_a['id'] for r in rows), rows)

    print('\n11. Admin-only RPC guard')
    st, res = rpc(coach_x, 'admin_set_role', {'p_user': athlete_a['id'], 'p_role': 'admin'})
    check('coach cannot call admin_set_role', st >= 400, f'{st} {res}')
    st, res = rpc(admin, 'admin_set_coach_status', {'p_user': coach_y['id'], 'p_status': 'rejected'})
    st2, rows = get(coach_y, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
    check('rejected coach has no data access', rows == [], rows)

    print('\n12. Requirements from spec: unauthenticated access is denied')
    status, data = req('GET', '/rest/v1/morning_checks', token=None, params={'select': 'id'})
    check('anon cannot read morning_checks', status in (401, 403) or data == [], f'{status}')
    status, data = req('GET', '/rest/v1/coach_roster_profiles', token=None, params={'select': 'id'})
    check('anon cannot read coach roster view', status in (401, 403) or data == [], f'{status}')

    print(f'\nRESULT: {len(PASSED)} passed, {len(FAILED)} failed')
    if FAILED:
        print('FAILED:')
        for f in FAILED:
            print('  -', f)

    if not keep:
        emails = [u['email'] for u in (athlete_a, athlete_b, coach_x, coach_y, admin)]
        in_list = ','.join("'" + e + "'" for e in emails)
        sql(f"delete from auth.users where email in ({in_list})")
        print('Cleaned up test accounts.')
    else:
        print('Kept accounts:', [u['email'] for u in (athlete_a, athlete_b, coach_x, coach_y, admin)])
    return 0 if not FAILED else 1


if __name__ == '__main__':
    sys.exit(main())
