#!/usr/bin/env python3
"""Coach workflow — live RLS tests.

Focus: swimmer-approved connections, read-only coach access, groups, notes,
alerts, revocation. Role administration itself is covered by
owner_rls_test.py.

Usage: python3 scripts/coach_rls_test.py
"""
import sys
import time
import uuid

sys.path.insert(0, 'scripts')
import owner_rls_test as T  # shared REST/SQL helpers + check()


def main():
    tag = uuid.uuid4().hex[:6]
    print(f'\nNILGOON coach workflow test run {tag}\n')
    coach = T.make_user('coachx', 'Test Coach X', meta_role='coach')
    coach_y = T.make_user('coachy', 'Test Coach Y', meta_role='coach')
    athlete_a = T.make_user('athletea', 'Test Swimmer A')
    athlete_b = T.make_user('athleteb', 'Test Swimmer B')
    emails = [u['email'] for u in (coach, coach_y, athlete_a, athlete_b)]
    ids = [u['id'] for u in (coach, coach_y, athlete_a, athlete_b)]

    try:
        print('1. Unapproved coach has no coach access')
        st, rows = T.get(coach, 'user_roles', {'select': 'role,coach_status', 'user_id': f'eq.{coach["id"]}'})
        T.check('coach signup starts pending', rows and rows[0]['coach_status'] == 'pending', rows)
        st, inv = T.post(coach, 'coach_invitations', {
            'coach_id': coach['id'], 'code': f'PEND{tag}'.upper(),
            'expires_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + 3 * 86400)),
        })
        T.check('pending coach cannot create invitations', st >= 400 or inv == [], inv)
        st, rows = T.get(coach, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
        T.check('pending coach reads no check-ins', st == 200 and rows == [], rows)

        # Owner approval is covered in owner_rls_test; set the approved state via SQL here
        T.sql(f"update public.user_roles set coach_status='approved', approved_at=now() where user_id in ('{coach['id']}','{coach_y['id']}')")

        print('\n2. Athlete data creation (existing swimmer flow)')
        created = 0
        for i in range(10, 0, -1):
            st, res = T.post(athlete_a, 'morning_checks', {
                'id': str(uuid.uuid4()), 'user_id': athlete_a['id'], 'date': T.iso(i),
                'sleep_time': '22:45', 'wake_time': '06:15', 'sleep_duration_min': 450,
                'sleep_quality': 4, 'sleep_disturbance': 2, 'rhr': 52 if i % 2 == 0 else None,
                'hrv': 70 if i % 3 == 0 else None, 'fatigue': 4, 'stress': 3, 'soreness': 5,
                'mood': 6, 'motivation': 7, 'wellness': 6, 'notes': f'day {i}',
            })
            if st in (200, 201):
                created += 1
        T.check('athlete inserts own check-ins', created == 10, created)
        st, res = T.post(athlete_a, 'training_sessions', {
            'id': str(uuid.uuid4()), 'user_id': athlete_a['id'], 'date': T.iso(1), 'type': 'Pool',
            'duration_min': 90, 'rpe': 7, 'distance_m': 4500, 'notes': 'test',
        })
        T.check('athlete inserts own training session', st in (200, 201), res)
        st, rows = T.get(athlete_a, 'morning_checks', {'select': 'date', 'user_id': f'eq.{athlete_b["id"]}'})
        T.check('swimmer B cannot read swimmer A check-ins', st == 200 and rows == [], rows)
        st, res = T.post(athlete_a, 'morning_checks', {
            'id': str(uuid.uuid4()), 'user_id': athlete_b['id'], 'date': T.iso(0),
            'sleep_time': '22:45', 'wake_time': '06:15', 'sleep_duration_min': 450,
            'sleep_quality': 4, 'sleep_disturbance': 2, 'fatigue': 4, 'stress': 3, 'soreness': 5,
            'mood': 6, 'motivation': 7, 'wellness': 6,
        })
        T.check('swimmer cannot insert a check-in for someone else', st >= 400, f'{st} {res}')

        print('\n3. Invitations: swimmer-controlled, single-use, expiring')
        code = f'NG{tag}GOOD'.upper()
        exp = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + 3 * 86400))
        st, inv = T.post(coach, 'coach_invitations', {'coach_id': coach['id'], 'code': code, 'label': 'RLS', 'expires_at': exp})
        T.check('approved coach creates invitation', st in (200, 201), f'{st} {inv}')
        expired_code = f'NG{tag}EXPD'.upper()
        T.sql(
            "insert into public.coach_invitations (coach_id, code, label, expires_at) "
            f"values ('{coach['id']}', '{expired_code}', 'expired', now() + interval '1 day')"
        )
        T.sql(f"update public.coach_invitations set expires_at = now() - interval '1 day' where code = '{expired_code}'")
        st, rows = T.get(athlete_a, 'coach_invitations', {'select': 'code'})
        T.check('swimmer cannot browse invitations table', st == 200 and rows == [], rows)
        st, rows = T.rpc(athlete_a, 'lookup_invitation', {'p_code': code})
        T.check('swimmer sees coach name and expiry before approving', st == 200 and rows and rows[0]['status'] == 'valid' and rows[0]['coach_name'] == 'Test Coach X', rows)
        st, rows = T.rpc(athlete_a, 'accept_invitation', {'p_code': expired_code})
        T.check('expired invitation rejected', st >= 400, f'{st} {rows}')
        st, res = T.rpc(coach, 'accept_invitation', {'p_code': code})
        T.check('coach cannot accept own invitation', st >= 400, f'{st} {res}')
        st, conn_id = T.rpc(athlete_a, 'accept_invitation', {'p_code': code})
        T.check('swimmer accepts → connection created', st == 200 and isinstance(conn_id, str), f'{st} {conn_id}')
        st, res = T.rpc(athlete_b, 'accept_invitation', {'p_code': code})
        T.check('single-use: second swimmer cannot reuse code', st >= 400, f'{st} {res}')

        print('\n4. Coach read scope is connection-based and read-only')
        st, rows = T.get(coach, 'coach_roster_profiles', {'select': 'id,full_name', 'id': f'eq.{athlete_a["id"]}'})
        T.check('connected swimmer appears in coach roster view', st == 200 and len(rows) == 1, rows)
        st, rows = T.get(coach, 'coach_roster_profiles', {'select': 'id', 'id': f'eq.{athlete_b["id"]}'})
        T.check('unrelated swimmer hidden from roster view', rows == [], rows)
        st, rows = T.get(coach, 'morning_checks', {'select': 'date', 'user_id': f'eq.{athlete_a["id"]}'})
        T.check('coach reads all real check-ins of connected swimmer', st == 200 and len(rows) == 10, f'{st} {len(rows) if isinstance(rows, list) else rows}')
        st, rows = T.get(coach, 'training_sessions', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
        T.check('coach reads connected swimmer sessions', st == 200 and len(rows) == 1, rows)
        st, rows = T.get(coach, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_b["id"]}'})
        T.check('coach cannot read unrelated swimmer', rows == [], rows)
        st, res = T.patch(coach, 'morning_checks', {'user_id': f'eq.{athlete_a["id"]}'}, {'fatigue': 1})
        st2, rows = T.get(athlete_a, 'morning_checks', {'select': 'fatigue', 'user_id': f'eq.{athlete_a["id"]}'})
        T.check('coach cannot edit athlete check-ins', all(r['fatigue'] == 4 for r in rows), f'{st} {res}')
        T.delete(coach, 'morning_checks', {'user_id': f'eq.{athlete_a["id"]}'})
        st2, rows = T.get(athlete_a, 'morning_checks', {'select': 'id'})
        T.check('coach cannot delete athlete check-ins', len(rows) == 10, len(rows))
        st, rows = T.get(coach_y, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
        T.check('different coach cannot read swimmer A', rows == [], rows)
        st, rows = T.get(coach_y, 'coach_athletes', {'select': 'id', 'coach_id': f'eq.{coach["id"]}'})
        T.check('other coach cannot read connections', rows == [], rows)
        st, rows = T.get(coach_y, 'coach_invitations', {'select': 'code', 'coach_id': f'eq.{coach["id"]}'})
        T.check('other coach cannot read invitations', rows == [], rows)
        st, rows = T.get(coach, 'profiles', {'select': 'id,email', 'id': f'eq.{athlete_a["id"]}'})
        T.check('coach cannot read profiles table directly (email private)', rows == [], rows)
        st, rows = T.get(athlete_b, 'profiles', {'select': 'id', 'id': f'eq.{athlete_a["id"]}'})
        T.check('swimmer B cannot read swimmer A profile', rows == [], rows)
        st, rows = T.get(athlete_a, 'coach_roster_profiles', {'select': 'id'})
        ids_seen = {r['id'] for r in rows} if isinstance(rows, list) else set()
        T.check('roster view limited to self + connected coach', athlete_a['id'] in ids_seen and coach['id'] in ids_seen and athlete_b['id'] not in ids_seen and coach_y['id'] not in ids_seen, rows)

        print('\n5. Groups, notes, alerts, settings')
        st, grp = T.post(coach, 'coach_groups', {'coach_id': coach['id'], 'name': 'Competitive'})
        T.check('coach creates group', st in (200, 201) and grp, grp)
        gid = grp[0]['id']
        st, res = T.patch(coach_y, 'coach_groups', {'id': f'eq.{gid}'}, {'name': 'Hijacked'})
        st2, rows = T.get(coach, 'coach_groups', {'select': 'name', 'id': f'eq.{gid}'})
        T.check('other coach cannot rename group', rows and rows[0]['name'] == 'Competitive', res)
        st, res = T.rpc(coach_y, 'set_athlete_group', {'p_connection': conn_id, 'p_group': gid})
        T.check('other coach cannot assign group', st >= 400, f'{st} {res}')
        st, res = T.rpc(coach, 'set_athlete_group', {'p_connection': conn_id, 'p_group': gid})
        T.check('coach assigns group to own connected swimmer', st in (200, 204), f'{st} {res}')
        st, rows = T.get(athlete_a, 'coach_groups', {'select': 'name'})
        T.check('swimmer sees only own group', st == 200 and len(rows) == 1 and rows[0]['name'] == 'Competitive', rows)
        st, rows = T.get(athlete_b, 'coach_groups', {'select': 'id'})
        T.check('unrelated swimmer sees no groups', rows == [], rows)

        st, note = T.post(coach, 'coach_notes', {'coach_id': coach['id'], 'athlete_id': athlete_a['id'], 'title': 'Private', 'body': 'coach only'})
        T.check('coach saves private note', st in (200, 201), note)
        st, rows = T.get(coach_y, 'coach_notes', {'select': 'id'})
        T.check('other coach cannot read note', rows == [], rows)
        st, rows = T.get(athlete_a, 'coach_notes', {'select': 'id'})
        T.check('athlete cannot read coach notes', rows == [], rows)
        st, res = T.post(coach, 'coach_notes', {'coach_id': coach['id'], 'athlete_id': athlete_b['id'], 'title': 'x', 'body': 'x'})
        T.check('coach cannot note a non-connected swimmer', st >= 400, f'{st} {res}')

        key = f'readiness_drop:{athlete_a["id"]}:{T.iso(0)}'
        st, res = T.post(coach, 'alert_reviews', {'coach_id': coach['id'], 'athlete_id': athlete_a['id'], 'alert_key': key, 'rule': 'readiness_drop', 'summary': 'test', 'detected_at': T.iso(0)})
        T.check('coach records alert review', st in (200, 201), res)
        T.delete(coach, 'alert_reviews', {'alert_key': f'eq.{key}'})
        st, rows = T.get(coach, 'alert_reviews', {'select': 'id', 'alert_key': f'eq.{key}'})
        T.check('alert reviews cannot be deleted', rows and len(rows) == 1, rows)
        st, rows = T.get(coach_y, 'alert_reviews', {'select': 'id'})
        T.check('other coach cannot read alert reviews', rows == [], rows)

        st, res = T.post(coach, 'coach_settings', {'coach_id': coach['id'], 'alert_config': {'readinessDrop': 10}}, prefer='resolution=merge-duplicates,return=representation')
        T.check('coach saves alert settings', st in (200, 201), res)
        st, rows = T.get(coach, 'coach_settings', {'select': 'alert_config'})
        T.check('coach reads own alert settings', rows and rows[0]['alert_config'].get('readinessDrop') == 10, rows)

        print('\n6. Revocation is immediate')
        st, res = T.rpc(coach, 'revoke_connection', {'p_connection': conn_id})
        T.check('coach revokes connection', st in (200, 204), f'{st} {res}')
        st, rows = T.get(coach, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
        T.check('after revoke, coach reads zero check-ins', rows == [], rows)
        st, rows = T.get(coach, 'training_sessions', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
        T.check('after revoke, coach reads zero sessions', rows == [], rows)
        st, rows = T.get(coach, 'coach_roster_profiles', {'select': 'id', 'id': f'eq.{athlete_a["id"]}'})
        T.check('after revoke, swimmer hidden from roster view', rows == [], rows)
        st, rows = T.get(athlete_a, 'coach_groups', {'select': 'id'})
        T.check('after revoke, swimmer no longer sees group', rows == [], rows)

        code2 = f'NG{tag}AGIN'.upper()
        T.post(coach, 'coach_invitations', {'coach_id': coach['id'], 'code': code2, 'label': 'second', 'expires_at': exp})
        st, conn2 = T.rpc(athlete_a, 'accept_invitation', {'p_code': code2})
        st, rows = T.get(coach, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
        T.check('fresh approval restores access', len(rows) == 10, len(rows))
        st, list_conn = T.get(athlete_a, 'coach_athletes', {'select': 'id', 'coach_id': f'eq.{coach["id"]}', 'status': 'eq.active'})
        active_id = list_conn[0]['id']
        st, res = T.rpc(athlete_a, 'revoke_connection', {'p_connection': active_id})
        T.check('swimmer disconnects from coach', st in (200, 204), f'{st} {res}')
        st, rows = T.get(coach, 'morning_checks', {'select': 'id', 'user_id': f'eq.{athlete_a["id"]}'})
        T.check('after swimmer disconnect, coach reads zero check-ins', rows == [], rows)
        st, res = T.rpc(coach_y, 'revoke_connection', {'p_connection': active_id})
        T.check('unrelated coach cannot revoke someone else’s connection', st >= 400, f'{st} {res}')

        print('\n7. Audit + anon')
        rows = T.sql_rows(f"select action from public.audit_log where actor_id = '{athlete_a['id']}' or target_id = '{conn_id}' or target_id = '{active_id}'")
        actions = {r['action'] for r in rows}
        T.check('connection accept/decline/revoke events recorded', {'connection.accepted', 'connection.revoked'} <= actions, actions)
        st, rows = T.get(athlete_a, 'audit_log', {'select': 'actor_id'})
        T.check('swimmer cannot read others’ audit rows', isinstance(rows, list) and all(r['actor_id'] == athlete_a['id'] for r in rows), rows)
        st, rows = T.req('GET', '/rest/v1/morning_checks', token=None, params={'select': 'id'})
        T.check('anon cannot read morning_checks', st in (401, 403) or rows == [], st)
        st, rows = T.req('GET', '/rest/v1/coach_roster_profiles', token=None, params={'select': 'id'})
        T.check('anon cannot read roster view', st in (401, 403) or rows == [], st)

        print(f'\nRESULT: {len(T.PASSED)} passed, {len(T.FAILED)} failed')
        if T.FAILED:
            print('FAILED:', T.FAILED)
        return 0 if not T.FAILED else 1
    finally:
        in_emails = ','.join("'" + e + "'" for e in emails)
        in_ids = ','.join("'" + i + "'" for i in ids)
        T.sql(f"delete from public.audit_log where actor_email like 'ng-test-%' or actor_id in ({in_ids}) or target_id in ({in_ids})")
        T.sql(f"delete from auth.users where email in ({in_emails})")
        print('Cleaned up test accounts.')


if __name__ == '__main__':
    sys.exit(main())
