#!/usr/bin/env python3
"""Seed a realistic coach scenario in the live NILGOON Supabase project.

Creates test accounts (example.com) with real Morning Check-ins inserted as
the athletes themselves (through RLS), approves a coach via SQL, connects two
athletes through the real invitation RPC, and leaves one athlete unconnected
so the UI accept-flow can be exercised end to end.

Writes credentials to /root/.hermes/cache/scratch/seed_creds.json (outside repo).
"""
import json
import sys
import time
import uuid

sys.path.insert(0, '/root/.hermes/scripts')
sys.path.insert(0, 'scripts')
from supabase_sql import run_sql  # noqa: E402
from coach_rls_test import req, sql, post, rpc, make_user, iso, get, patch  # noqa: E402

PASSWORD = 'NilgoonTest!2026'


def make(email_name, full_name, role='athlete', profile=None):
    # make_user generates a random email; we do our own here for stable creds.
    email = f'ng-demo-{email_name}@example.com'
    password = PASSWORD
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
    if profile:
        sets = ', '.join(f"{k} = {v}" for k, v in profile.items())
        sql(f"update public.profiles set {sets} where id = '{uid}'")
    st, data = req('POST', '/auth/v1/token', params={'grant_type': 'password'}, body={'email': email, 'password': password})
    if st != 200:
        raise RuntimeError(f'login failed {email}: {st} {data}')
    return {'id': uid, 'email': email, 'password': password, 'name': full_name, 'token': data['access_token']}


def insert_checks(user, rows):
    ok = 0
    for r in rows:
        row = {'id': str(uuid.uuid4()), 'user_id': user['id'], **r}
        st, res = post(user, 'morning_checks', row)
        if st in (200, 201):
            ok += 1
        else:
            print('  insert failed', st, str(res)[:200])
    return ok


def insert_sessions(user, rows):
    ok = 0
    for r in rows:
        row = {'id': str(uuid.uuid4()), 'user_id': user['id'], **r}
        st, res = post(user, 'training_sessions', row)
        if st in (200, 201):
            ok += 1
    return ok


def check_row(day, **o):
    base = {
        'date': day, 'sleep_time': '22:40', 'wake_time': '06:20', 'sleep_duration_min': 460,
        'sleep_quality': 4, 'sleep_disturbance': 2, 'rhr': 54, 'hrv': 68,
        'fatigue': 4, 'stress': 3, 'soreness': 3, 'mood': 8, 'motivation': 8, 'wellness': 8,
        'notes': '',
    }
    base.update(o)
    return base


def main():
    tag = uuid.uuid4().hex[:6]
    print('Seeding NILGOON coach demo scenario', tag)

    # wipe any previous demo accounts
    sql("delete from auth.users where email like 'ng-demo-%@example.com'")

    def prof(name, year, stroke, level, club, hours, need):
        return {
            'full_name': f"'{name}'", 'birth_year': year, 'stroke': f"'{stroke}'", 'level': f"'{level}'",
            'club': f"'{club}'", 'weekly_hours': hours, 'sleep_need_hours': need,
        }

    coach = make('coach', 'Sara Rahimi', role='coach', profile={'full_name': "'Sara Rahimi'", 'club': "'Bushehr Aquatics'"})
    coach2 = make('coachy', 'Reza Kamali', role='coach', profile={'full_name': "'Reza Kamali'", 'club': "'Shiraz Swim Club'"})
    admin = make('admin', 'NILGOON Admin', role='athlete', profile={'full_name': "'NILGOON Admin'"})
    arian = make('arian', 'Arian Bastam', profile=prof('Arian Bastam', 2010, 'Freestyle', 'National', 'Bushehr Aquatics', 14, 8.5))
    nika = make('nika', 'Nika Moradi', profile=prof('Nika Moradi', 2011, 'Butterfly', 'Regional', 'Bushehr Aquatics', 10, 8))
    sara = make('sara', 'Sara Tehrani', profile=prof('Sara Tehrani', 2012, 'Backstroke', 'Club', 'Bushehr Aquatics', 8, 8))
    kian = make('kian', 'Kian Ahmadi', profile=prof('Kian Ahmadi', 2009, 'Breaststroke', 'Elite', 'Bushehr Aquatics', 16, 9))
    pouya = make('pouya', 'Pouya Karimi', profile=prof('Pouya Karimi', 2011, 'Individual Medley', 'Regional', 'Bushehr Aquatics', 11, 8.5))

    # Roles: approve coach + admin (SQL bootstrap); coach2 stays pending
    sql(f"update public.user_roles set role='admin', coach_status='approved' where user_id='{admin['id']}'")
    sql(f"update public.user_roles set coach_status='approved', approved_at=now() where user_id='{coach['id']}'")

    # ---------------- Arian: 44 days of steady data, then a clear dip today
    rows = []
    for i in range(44, 0, -1):
        day = iso(i)
        quality = 4 if i % 5 else 3
        rows.append(check_row(day, sleep_quality=quality, sleep_disturbance=1 if quality == 4 else 2,
                              sleep_duration_min=500 if i % 3 else 470, fatigue=4 if i % 4 else 5,
                              stress=3, soreness=3 + (1 if i % 3 == 0 else 0), mood=8, motivation=8, wellness=8,
                              rhr=54 - (1 if i % 6 == 0 else 0), hrv=68 + (2 if i % 4 == 0 else 0),
                              notes='Felt good in warm-up.' if i % 7 == 0 else ''))
    rows.append(check_row(iso(0), sleep_time='00:40', wake_time='06:10', sleep_duration_min=330,
                          sleep_quality=2, sleep_disturbance=4, rhr=60, hrv=49,
                          fatigue=8, stress=7, soreness=6, mood=4, motivation=5, wellness=4,
                          notes='Woke up several times, feeling heavy before school.'))
    n = insert_checks(arian, rows)
    s = insert_sessions(arian, [
        {'date': iso(i), 'type': 'Pool', 'duration_min': 90, 'rpe': 7, 'distance_m': 4200, 'notes': ''}
        for i in range(12, 0, -2)
    ] + [{'date': iso(1), 'type': 'Pool', 'duration_min': 110, 'rpe': 9, 'distance_m': 5200, 'notes': 'Hard threshold set.'}])
    print('  Arian:', n, 'checks,', s, 'sessions')

    # ---------------- Nika: steady and checked in today
    rows = []
    for i in range(30, -1, -1):
        rows.append(check_row(iso(i), sleep_quality=4 if i % 4 else 5, sleep_duration_min=480,
                              fatigue=3 + (1 if i % 5 == 0 else 0), stress=2 + (i % 3), soreness=2,
                              mood=9, motivation=9, wellness=9, rhr=51, hrv=75 + (i % 4),
                              notes='' ))
    n = insert_checks(nika, rows)
    s = insert_sessions(nika, [{'date': iso(i), 'type': 'Pool', 'duration_min': 80, 'rpe': 6, 'distance_m': 3800, 'notes': ''} for i in range(10, 0, -1)])
    print('  Nika:', n, 'checks,', s, 'sessions')

    # ---------------- Sara: last check-in 2 days ago (gray / missing)
    rows = []
    for i in range(21, 1, -1):
        rows.append(check_row(iso(i), sleep_quality=3 + (i % 2), sleep_duration_min=455, fatigue=4,
                              stress=4, soreness=4, mood=7, motivation=7, wellness=7, rhr=None, hrv=None,
                              notes='Busy week with exams.' if i == 2 else ''))
    n = insert_checks(sara, rows)
    print('  Sara:', n, 'checks (last 2 days ago)')

    # ---------------- Kian: today low readiness (red)
    rows = []
    for i in range(28, 0, -1):
        rows.append(check_row(iso(i), sleep_quality=4, sleep_duration_min=540, fatigue=4, stress=3, soreness=3,
                              mood=8, motivation=8, wellness=8, rhr=58, hrv=62))
    rows.append(check_row(iso(0), sleep_time='01:15', wake_time='06:00', sleep_duration_min=285, sleep_quality=1,
                          sleep_disturbance=5, rhr=66, hrv=41, fatigue=9, stress=8, soreness=8, mood=2,
                          motivation=3, wellness=2, notes='Rough night, sore shoulders.'))
    n = insert_checks(kian, rows)
    s = insert_sessions(kian, [{'date': iso(i), 'type': 'Pool', 'duration_min': 100, 'rpe': 8, 'distance_m': 5000, 'notes': ''} for i in range(8, 0, -1)])
    print('  Kian:', n, 'checks,', s, 'sessions')

    # ---------------- connections through the real RPC
    def invite_and_accept(athlete, label):
        code = f'NG{tag[:4]}{uuid.uuid4().hex[:4]}'.upper()
        st, inv = post(coach, 'coach_invitations', {
            'coach_id': coach['id'], 'code': code, 'label': label,
            'expires_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + 7 * 86400)),
        })
        if st not in (200, 201):
            raise RuntimeError(f'invite failed: {st} {inv}')
        st, conn = rpc(athlete, 'accept_invitation', {'p_code': code})
        if st != 200:
            raise RuntimeError(f'accept failed: {st} {conn}')
        return code, conn

    _, arian_conn = invite_and_accept(arian, 'Arian — Competitive')
    _, nika_conn = invite_and_accept(nika, 'Nika — Junior squad')
    _, kian_conn = invite_and_accept(kian, 'Kian — Elite')
    print('  connected Arian, Nika, Kian')

    # groups
    st, g1 = post(coach, 'coach_groups', {'coach_id': coach['id'], 'name': 'Competitive'})
    st, g2 = post(coach, 'coach_groups', {'coach_id': coach['id'], 'name': 'Junior'})
    gid1 = g1[0]['id']
    gid2 = g2[0]['id']
    rpc(coach, 'set_athlete_group', {'p_connection': arian_conn, 'p_group': gid1})
    rpc(coach, 'set_athlete_group', {'p_connection': nika_conn, 'p_group': gid2})

    # notes
    post(coach, 'coach_notes', {
        'coach_id': coach['id'], 'athlete_id': arian['id'],
        'title': 'Sleep before morning sessions',
        'body': 'Talked about bedtime routine after late homework. Agreed to keep lights out before 22:30 on school nights and review again next week.',
    })
    post(coach, 'coach_notes', {
        'coach_id': coach['id'], 'athlete_id': nika['id'],
        'title': 'Butterfly timing',
        'body': 'Second 50 of the 200 fly is still dropping. Keep the kick connection work on Tuesday.',
    })

    # pending invite for UI accept-flow + one used and one expired for history
    code_pending = f'NG{tag[:4]}JOIN'.upper()
    post(coach, 'coach_invitations', {
        'coach_id': coach['id'], 'code': code_pending, 'label': 'Pouya — invitation',
        'expires_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + 7 * 86400)),
    })
    post(coach, 'coach_invitations', {
        'coach_id': coach['id'], 'code': f'NG{tag[:4]}OLDD'.upper(), 'label': 'Old code',
        'expires_at': '2025-01-01T00:00:00Z',
    })

    creds = {
        'tag': tag,
        'coach': {k: coach[k] for k in ('email', 'password', 'name', 'id')},
        'pending_coach': {k: coach2[k] for k in ('email', 'password', 'name', 'id')},
        'admin': {k: admin[k] for k in ('email', 'password', 'name', 'id')},
        'arian': {k: arian[k] for k in ('email', 'password', 'name', 'id')},
        'nika': {k: nika[k] for k in ('email', 'password', 'name', 'id')},
        'sara': {k: sara[k] for k in ('email', 'password', 'name', 'id')},
        'kian': {k: kian[k] for k in ('email', 'password', 'name', 'id')},
        'pouya': {k: pouya[k] for k in ('email', 'password', 'name', 'id')},
        'pending_code': code_pending,
    }
    with open('/root/.hermes/cache/scratch/seed_creds.json', 'w') as f:
        json.dump(creds, f, indent=2)
    print('Wrote /root/.hermes/cache/scratch/seed_creds.json')
    print(json.dumps({k: (v if isinstance(v, str) else v['email']) for k, v in creds.items()}, indent=2))


if __name__ == '__main__':
    main()
