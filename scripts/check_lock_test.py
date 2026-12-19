#!/usr/bin/env python3
"""Morning Check edit-lock — live database checks (10-minute window).

Verifies through the same REST API the app uses:
  · a fresh check-in can be updated / deleted
  · after 10 minutes the UPDATE / DELETE / upsert paths are blocked by RLS
  · the record stays readable
Run after supabase/morning_check_lock.sql.
"""
import sys
import uuid

sys.path.insert(0, 'scripts')
import owner_rls_test as T


def row(uid, date, fatigue=4):
    return {
        'id': str(uuid.uuid4()), 'user_id': uid, 'date': date,
        'sleep_time': '22:30', 'wake_time': '06:30', 'sleep_duration_min': 480,
        'sleep_quality': 4, 'sleep_disturbance': 2, 'rhr': 54, 'hrv': 68,
        'fatigue': fatigue, 'stress': 4, 'soreness': 4, 'mood': 6, 'motivation': 7,
        'wellness': 6, 'notes': 'lock test',
    }


def main():
    print('\nNILGOON morning-check lock test run\n')
    user = T.make_user('checklock', 'Lock Tester')
    try:
        today = T.iso(0)
        st, res = T.post(user, 'morning_checks', row(user['id'], today, fatigue=4))
        T.check('athlete inserts a check-in', st in (200, 201), f'{st} {res}')

        print('\n1. Inside the 10-minute window: editable')
        st, res = T.patch(user, 'morning_checks', {'user_id': f'eq.{user["id"]}', 'date': f'eq.{today}'}, {'fatigue': 6})
        T.check('fresh check-in can be updated', st in (200, 204), f'{st} {res}')
        st, rows = T.get(user, 'morning_checks', {'select': 'fatigue', 'user_id': f'eq.{user["id"]}', 'date': f'eq.{today}'})
        T.check('update persisted', rows and rows[0]['fatigue'] == 6, rows)
        st, res = T.delete(user, 'morning_checks', {'user_id': f'eq.{user["id"]}', 'date': f'eq.{today}'})
        st, rows = T.get(user, 'morning_checks', {'select': 'id', 'user_id': f'eq.{user["id"]}', 'date': f'eq.{today}'})
        T.check('fresh check-in can be deleted within 10 minutes', rows == [], rows)
        # re-create for the lock tests
        st, res = T.post(user, 'morning_checks', row(user['id'], today, fatigue=4))
        T.check('re-insert check-in', st in (200, 201), f'{st} {res}')

        print('\n2. After 10 minutes: locked')
        T.sql(f"update public.morning_checks set created_at = now() - interval '11 minutes' where user_id = '{user['id']}' and date = '{today}'")
        st, res = T.patch(user, 'morning_checks', {'user_id': f'eq.{user["id"]}', 'date': f'eq.{today}'}, {'fatigue': 9})
        st2, rows = T.get(user, 'morning_checks', {'select': 'fatigue,notes', 'user_id': f'eq.{user["id"]}', 'date': f'eq.{today}'})
        T.check('locked check-in cannot be updated', rows and rows[0]['fatigue'] == 4 and rows[0]['notes'] == 'lock test', f'{st} {rows}')

        st, res = T.req('POST', '/rest/v1/morning_checks',
                        token=user['token'],
                        body=row(user['id'], today, fatigue=8),
                        prefer='resolution=merge-duplicates,return=representation',
                        params={'on_conflict': 'user_id,date'})
        st2, rows = T.get(user, 'morning_checks', {'select': 'fatigue', 'user_id': f'eq.{user["id"]}', 'date': f'eq.{today}'})
        T.check('upsert cannot overwrite a locked check-in', st >= 400 or (rows and rows[0]['fatigue'] == 4), f'{st} {str(res)[:120]}')

        st, res = T.delete(user, 'morning_checks', {'user_id': f'eq.{user["id"]}'})
        st2, rows = T.get(user, 'morning_checks', {'select': 'id,date', 'user_id': f'eq.{user["id"]}'})
        T.check('locked check-in cannot be deleted', len(rows) == 1 and rows[0]['date'] == today, rows)

        print('\n3. Still readable; other days unaffected')
        st, rows = T.get(user, 'morning_checks', {'select': 'fatigue,created_at', 'user_id': f'eq.{user["id"]}', 'date': f'eq.{today}'})
        T.check('locked check-in stays readable', st == 200 and len(rows) == 1 and rows[0]['fatigue'] == 4, rows)
        yesterday = T.iso(1)
        st, res = T.post(user, 'morning_checks', row(user['id'], yesterday, fatigue=3))
        T.check('a different day can still be logged', st in (200, 201), f'{st} {res}')
        st, res = T.patch(user, 'morning_checks', {'user_id': f'eq.{user["id"]}', 'date': f'eq.{yesterday}'}, {'fatigue': 5})
        st2, rows = T.get(user, 'morning_checks', {'select': 'fatigue', 'user_id': f'eq.{user["id"]}', 'date': f'eq.{yesterday}'})
        T.check('new day stays editable inside its window', rows and rows[0]['fatigue'] == 5, rows)
        # deleting the fresh day then re-inserting a fresh today check must still work
        st, res = T.post(user, 'morning_checks', row(user['id'], T.iso(2), fatigue=2))
        T.check('third day inserts normally', st in (200, 201), f'{st} {res}')

        print(f'\nRESULT: {len(T.PASSED)} passed, {len(T.FAILED)} failed')
        if T.FAILED:
            print('FAILED:', T.FAILED)
        return 0 if not T.FAILED else 1
    finally:
        T.sql(f"delete from public.audit_log where actor_email like 'ng-test-%' or actor_id = '{user['id']}'")
        T.sql(f"delete from auth.users where id = '{user['id']}'")
        print('Cleaned up test account.')


if __name__ == '__main__':
    sys.exit(main())
