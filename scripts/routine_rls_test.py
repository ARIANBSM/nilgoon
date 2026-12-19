#!/usr/bin/env python3
"""Daily Routine — live RLS / persistence checks.

Creates two temporary athletes and exercises routine_days, routine_templates
and routine_prefs through the same REST API the app uses:
persistence, per-date independence, template storage, isolation between
users, suspension blocking and anonymous access. Cleans up afterwards.

Usage: python3 scripts/routine_rls_test.py
"""
import json
import sys
import uuid

sys.path.insert(0, 'scripts')
import owner_rls_test as T  # shared REST/SQL helpers + check()


def slot(name='', time=None, status='pending'):
    return {'id': str(uuid.uuid4()), 'name': name, 'time': time, 'status': status}


def main():
    tag = uuid.uuid4().hex[:6]
    print(f'\nNILGOON Daily Routine test run {tag}\n')
    user_a = T.make_user('routinea', 'Routine User A')
    user_b = T.make_user('routineb', 'Routine User B')
    emails = [user_a['email'], user_b['email']]
    ids = [user_a['id'], user_b['id']]
    today = T.iso(0)
    yesterday = T.iso(1)

    try:
        print('1. Save a day: seven slots, names, times, statuses persist')
        day = [slot() for _ in range(7)]
        day[0].update(name='Wake Up', time='06:00', status='done')
        day[1].update(name='Swimming Training', time='08:00', status='missed')
        day[2].update(name='Study', time='14:00')
        st, res = T.post(user_a, 'routine_days', {
            'user_id': user_a['id'], 'date': today, 'activities': day,
        }, prefer='resolution=merge-duplicates,return=representation')
        T.check('athlete saves today’s routine', st in (200, 201), f'{st} {res}')
        st, rows = T.get(user_a, 'routine_days', {'select': 'date,activities', 'user_id': f'eq.{user_a["id"]}', 'date': f'eq.{today}'})
        got = rows[0]['activities'] if rows else None
        T.check('routine reads back with seven slots', st == 200 and isinstance(got, list) and len(got) == 7, got)
        T.check('activity name preserved', got and got[0]['name'] == 'Wake Up', got and got[0])
        T.check('selected time preserved', got and got[0]['time'] == '06:00' and got[1]['time'] == '08:00', got and got[:2])
        T.check('completion status preserved', got and got[0]['status'] == 'done' and got[1]['status'] == 'missed' and got[2]['status'] == 'pending', got and got[:3])
        T.check('empty slots are stored as pending/empty (not completed)', got and got[3]['name'] == '' and got[3]['status'] == 'pending' and got[3]['time'] is None, got and got[3])

        print('\n2. Update the day (rename, time change, add an 8th slot, delete a slot)')
        day[0]['name'] = 'Wake Up & Stretch'
        day[0]['time'] = '06:30'
        day[0]['status'] = 'pending'
        day.append(slot())
        day[7].update(name='Evening Stretch', time='21:00', status='done')
        del day[5]
        st, res = T.patch(user_a, 'routine_days', {'user_id': f'eq.{user_a["id"]}', 'date': f'eq.{today}'}, {'activities': day})
        T.check('athlete updates the routine', st in (200, 204), f'{st} {res}')
        st, rows = T.get(user_a, 'routine_days', {'select': 'activities', 'user_id': f'eq.{user_a["id"]}', 'date': f'eq.{today}'})
        got = rows[0]['activities'] if rows else []
        T.check('edited name/time/status persisted', len(got) == 7 and got[0]['name'] == 'Wake Up & Stretch' and got[0]['time'] == '06:30' and got[0]['status'] == 'pending', got[:2])
        T.check('added slot persisted (8th → 7 after delete)', len(got) == 7 and any(a['name'] == 'Evening Stretch' for a in got), [a['name'] for a in got])

        print('\n3. Different dates are independent')
        yday = [slot() for _ in range(7)]
        yday[0].update(name='Rest day walk', time='09:00', status='done')
        st, res = T.post(user_a, 'routine_days', {'user_id': user_a['id'], 'date': yesterday, 'activities': yday})
        T.check('athlete saves another date', st in (200, 201), f'{st} {res}')
        st, rows = T.get(user_a, 'routine_days', {'select': 'date,activities', 'user_id': f'eq.{user_a["id"]}', 'order': 'date.asc'})
        by_date = {r['date'][:10]: r['activities'] for r in rows}
        T.check('two independent day rows exist', st == 200 and today in by_date and yesterday in by_date and len(rows) == 2, list(by_date))
        T.check('checking Monday does not mark Tuesday (today still pending)',
                by_date.get(today, [{}])[0].get('status') == 'pending' and by_date.get(yesterday, [{}])[0].get('name') == 'Rest day walk',
                {k: (v[0].get('name'), v[0].get('status')) for k, v in by_date.items()})

        print('\n4. Another user cannot read, change or delete this routine')
        st, rows = T.get(user_b, 'routine_days', {'select': 'date,activities', 'user_id': f'eq.{user_a["id"]}'})
        T.check('user B reads none of user A’s routine days', st == 200 and rows == [], rows)
        st, res = T.get(user_b, 'routine_days', {'select': 'date'})
        T.check('user B sees no routine rows at all before creating one', st == 200 and res == [], res)
        st, res = T.post(user_b, 'routine_days', {'user_id': user_a['id'], 'date': T.iso(2), 'activities': [slot()]})
        T.check('user B cannot insert a routine for user A', st >= 400, f'{st} {res}')
        st, res = T.patch(user_b, 'routine_days', {'user_id': f'eq.{user_a["id"]}'}, {'activities': [slot(name='HACKED')]})
        st2, rows = T.get(user_a, 'routine_days', {'select': 'activities', 'user_id': f'eq.{user_a["id"]}', 'date': f'eq.{today}'})
        T.check('user B cannot modify user A’s routine', rows and rows[0]['activities'][0]['name'] == 'Wake Up & Stretch', rows and rows[0]['activities'][0])
        st, res = T.delete(user_b, 'routine_days', {'user_id': f'eq.{user_a["id"]}'})
        st2, rows = T.get(user_a, 'routine_days', {'select': 'date', 'user_id': f'eq.{user_a["id"]}'})
        T.check('user B cannot delete user A’s routine', len(rows) == 2, rows)
        st, rows = T.get(user_b, 'routine_days', {'select': 'date', 'user_id': f'eq.{user_b["id"]}'})
        T.check('user B still has an empty routine', rows == [], rows)

        print('\n5. Templates are private and reusable')
        tpl_acts = [{'id': str(uuid.uuid4()), 'name': 'Wake Up', 'time': '06:00', 'status': 'pending'},
                    {'id': str(uuid.uuid4()), 'name': 'Swimming Training', 'time': '08:00', 'status': 'pending'}]
        st, res = T.post(user_a, 'routine_templates', {'user_id': user_a['id'], 'name': f'School day {tag}', 'activities': tpl_acts})
        T.check('athlete saves a template', st in (200, 201), f'{st} {res}')
        tpl_id = res[0]['id'] if isinstance(res, list) and res else None
        st, rows = T.get(user_a, 'routine_templates', {'select': 'id,name,activities', 'user_id': f'eq.{user_a["id"]}'})
        T.check('template reads back with its activities', len(rows) == 1 and len(rows[0]['activities']) == 2, rows)
        st, rows = T.get(user_b, 'routine_templates', {'select': 'id', 'user_id': f'eq.{user_a["id"]}'})
        T.check('user B cannot read user A’s templates', rows == [], rows)
        st, res = T.delete(user_b, 'routine_templates', {'id': f'eq.{tpl_id}'})
        st, rows = T.get(user_a, 'routine_templates', {'select': 'id'})
        T.check('user B cannot delete user A’s template', len(rows) == 1, rows)
        # same template name for another user is allowed
        st, res = T.post(user_b, 'routine_templates', {'user_id': user_b['id'], 'name': f'School day {tag}', 'activities': tpl_acts})
        T.check('same template name is allowed for another user', st in (200, 201), f'{st} {res}')
        # upsert by (user_id, name) replaces for the same user and keeps one row
        tpl_acts2 = [{'id': str(uuid.uuid4()), 'name': 'Study', 'time': '14:00', 'status': 'pending'}]
        st, res = T.req('POST', '/rest/v1/routine_templates',
                         token=user_a['token'],
                         body={'user_id': user_a['id'], 'name': f'School day {tag}', 'activities': tpl_acts2},
                         prefer='resolution=merge-duplicates,return=representation',
                         params={'on_conflict': 'user_id,name'})
        st2, rows = T.get(user_a, 'routine_templates', {'select': 'id,name,activities', 'user_id': f'eq.{user_a["id"]}'})
        T.check('saving a template with the same name updates it (one row)', len(rows) == 1 and rows[0]['activities'][0]['name'] == 'Study', rows)
        T.check('template edit keeps its id', tpl_id and rows and rows[0]['id'] == tpl_id, (tpl_id, rows))

        print('\n6. Time-format preference is private')
        st, res = T.post(user_a, 'routine_prefs', {'user_id': user_a['id'], 'time_format': '24h'}, prefer='resolution=merge-duplicates,return=representation')
        T.check('athlete saves 24h preference', st in (200, 201), f'{st} {res}')
        st, rows = T.get(user_a, 'routine_prefs', {'select': 'time_format', 'user_id': f'eq.{user_a["id"]}'})
        T.check('preference reads back', rows and rows[0]['time_format'] == '24h', rows)
        st, rows = T.get(user_b, 'routine_prefs', {'select': 'time_format', 'user_id': f'eq.{user_a["id"]}'})
        T.check('user B cannot read user A’s preference', rows == [], rows)
        st, res = T.post(user_a, 'routine_prefs', {'user_id': user_a['id'], 'time_format': 'hacked'}, prefer='resolution=merge-duplicates')
        T.check('invalid time_format is rejected by the database', st >= 400, f'{st} {res}')

        print('\n7. Suspended accounts are blocked; anon has no access')
        T.sql(f"update public.user_roles set status = 'suspended' where user_id = '{user_a['id']}'")
        st, rows = T.get(user_a, 'routine_days', {'select': 'date', 'user_id': f'eq.{user_a["id"]}'})
        T.check('suspended account cannot read its routines', st in (401, 403) or rows == [], f'{st} {rows}')
        st, res = T.post(user_a, 'routine_days', {'user_id': user_a['id'], 'date': T.iso(3), 'activities': [slot()]})
        T.check('suspended account cannot save a routine', st >= 400, f'{st} {res}')
        T.sql(f"update public.user_roles set status = 'active' where user_id = '{user_a['id']}'")
        st, rows = T.get(user_a, 'routine_days', {'select': 'date', 'user_id': f'eq.{user_a["id"]}'})
        T.check('restored account reads its routines again', st == 200 and len(rows) == 2, rows)

        st, rows = T.req('GET', '/rest/v1/routine_days', token=None, params={'select': 'date,activities'})
        T.check('anon cannot read routine_days', st in (401, 403) or rows == [], st)
        st, rows = T.req('GET', '/rest/v1/routine_templates', token=None, params={'select': 'id'})
        T.check('anon cannot read routine_templates', st in (401, 403) or rows == [], st)
        st, rows = T.req('GET', '/rest/v1/routine_prefs', token=None, params={'select': 'user_id'})
        T.check('anon cannot read routine_prefs', st in (401, 403) or rows == [], st)

        print(f'\nRESULT: {len(T.PASSED)} passed, {len(T.FAILED)} failed')
        if T.FAILED:
            print('FAILED:', T.FAILED)
        return 0 if not T.FAILED else 1
    finally:
        in_emails = ','.join("'" + e + "'" for e in emails)
        in_ids = ','.join("'" + i + "'" for i in ids)
        T.sql(f"delete from public.routine_days where user_id in ({in_ids})")
        T.sql(f"delete from public.routine_templates where user_id in ({in_ids})")
        T.sql(f"delete from public.routine_prefs where user_id in ({in_ids})")
        T.sql(f"delete from public.audit_log where actor_email like 'ng-test-%' or actor_id in ({in_ids}) or target_id in ({in_ids})")
        T.sql(f"delete from auth.users where email in ({in_emails})")
        print('Cleaned up test accounts.')


if __name__ == '__main__':
    sys.exit(main())
