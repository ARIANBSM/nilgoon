#!/usr/bin/env python3
"""Training Report v2 — live database checks (workout_category persistence).

Creates a temporary athlete, writes real training_sessions rows through the
same REST API the app uses, verifies persistence/constraints/isolation and
cleans up. Run after supabase/training_categories.sql.

Usage: python3 scripts/training_rls_test.py
"""
import sys
import uuid

sys.path.insert(0, 'scripts')
import owner_rls_test as T  # shared REST/SQL helpers + check()

CATS = [
    'Aerobic / Endurance', 'Threshold', 'Sprint / Speed',
    'Technique / Skills', 'Race Simulation', 'Recovery',
]


def main():
    tag = uuid.uuid4().hex[:6]
    print(f'\nNILGOON training category test run {tag}\n')
    athlete = T.make_user('trainx', 'Test Trainer')
    other = T.make_user('trainy', 'Other Trainer')
    emails = [athlete['email'], other['email']]
    ids = [athlete['id'], other['id']]
    try:
        print('1. Pool sessions store the selected swimming category')
        made = 0
        for cat in CATS:
            st, res = T.post(athlete, 'training_sessions', {
                'id': str(uuid.uuid4()), 'user_id': athlete['id'], 'date': T.iso(1),
                'type': 'Pool', 'workout_category': cat,
                'duration_min': 60, 'rpe': 7, 'distance_m': 3000, 'notes': f'{cat} test',
            })
            if st in (200, 201):
                made += 1
        T.check('all six categories save on Pool sessions', made == 6, made)

        st, rows = T.get(athlete, 'training_sessions', {
            'select': 'type,workout_category,duration_min,rpe',
            'user_id': f'eq.{athlete["id"]}', 'type': 'eq.Pool', 'order': 'workout_category.asc',
        })
        cats = sorted(r['workout_category'] for r in rows if r['workout_category'])
        T.check('all six categories read back intact', st == 200 and cats == sorted(CATS), cats)

        print('\n2. Existing fields + old records')
        st, res = T.post(athlete, 'training_sessions', {
            'id': str(uuid.uuid4()), 'user_id': athlete['id'], 'date': T.iso(2),
            'type': 'Pool', 'duration_min': 60, 'rpe': 7,
        })
        T.check('old-style Pool row without category is still accepted', st in (200, 201), f'{st} {res}')
        st, rows = T.get(athlete, 'training_sessions', {
            'select': 'workout_category,duration_min,rpe', 'user_id': f'eq.{athlete["id"]}',
            'date': f'eq.{T.iso(2)}',
        })
        T.check('old-style row keeps workout_category = null', st == 200 and rows and rows[0]['workout_category'] is None, rows)
        T.check('duration and rpe are unchanged (60 min × 7 → same load inputs)',
                rows and rows[0]['duration_min'] == 60 and rows[0]['rpe'] == 7, rows)

        print('\n3. Gym and Dryland stay separate')
        st, res = T.post(athlete, 'training_sessions', {
            'id': str(uuid.uuid4()), 'user_id': athlete['id'], 'date': T.iso(3),
            'type': 'Gym', 'duration_min': 45, 'rpe': 8, 'notes': 'weights',
        })
        T.check('Gym session saves without a swimming category', st in (200, 201), f'{st} {res}')
        st, res = T.post(athlete, 'training_sessions', {
            'id': str(uuid.uuid4()), 'user_id': athlete['id'], 'date': T.iso(4),
            'type': 'Dryland', 'duration_min': 30, 'rpe': 5,
        })
        T.check('Dryland session saves without a swimming category', st in (200, 201), f'{st} {res}')
        st, res = T.post(athlete, 'training_sessions', {
            'id': str(uuid.uuid4()), 'user_id': athlete['id'], 'date': T.iso(5),
            'type': 'Gym', 'workout_category': 'Threshold', 'duration_min': 45, 'rpe': 8,
        })
        T.check('Gym cannot carry a swimming category (DB constraint)', st >= 400, f'{st} {res}')

        print('\n4. Validation of category values')
        st, res = T.post(athlete, 'training_sessions', {
            'id': str(uuid.uuid4()), 'user_id': athlete['id'], 'date': T.iso(5),
            'type': 'Pool', 'workout_category': 'Butterfly', 'duration_min': 60, 'rpe': 7,
        })
        T.check('unknown swimming category is rejected by the database', st >= 400, f'{st} {res}')

        print('\n5. Update + isolation')
        st, rows = T.get(athlete, 'training_sessions', {
            'select': 'id', 'user_id': f'eq.{athlete["id"]}', 'workout_category': 'eq.Sprint / Speed',
        })
        sid = rows[0]['id'] if rows else None
        st, res = T.patch(athlete, 'training_sessions', {'id': f'eq.{sid}'}, {'workout_category': 'Threshold'})
        T.check('category can be changed on edit', st in (200, 204), f'{st} {res}')
        st, rows = T.get(athlete, 'training_sessions', {'select': 'workout_category', 'id': f'eq.{sid}'})
        T.check('edited category persists', rows and rows[0]['workout_category'] == 'Threshold', rows)

        st, rows = T.get(other, 'training_sessions', {'select': 'id', 'user_id': f'eq.{athlete["id"]}'})
        T.check('another athlete cannot read these sessions', st == 200 and rows == [], rows)
        st, res = T.patch(other, 'training_sessions', {'user_id': f'eq.{athlete["id"]}'}, {'workout_category': 'Recovery'})
        st, rows = T.get(athlete, 'training_sessions', {'select': 'workout_category', 'id': f'eq.{sid}'})
        T.check('another athlete cannot change the category', rows and rows[0]['workout_category'] == 'Threshold', rows)

        st, rows = T.req('GET', '/rest/v1/training_sessions', token=None, params={'select': 'id,workout_category'})
        T.check('anon cannot read training sessions', st in (401, 403) or rows == [], st)

        print('\n6. Coach read path includes category')
        T.sql(f"insert into public.coach_athletes (coach_id, athlete_id, status) values ('{other['id']}', '{athlete['id']}', 'active') on conflict do nothing")
        # `other` is not an approved coach, so this must stay blocked:
        st, rows = T.get(other, 'training_sessions', {'select': 'workout_category', 'user_id': f'eq.{athlete["id"]}'})
        T.check('non-coach connection row grants no read access', st == 200 and rows == [], rows)

        print(f'\nRESULT: {len(T.PASSED)} passed, {len(T.FAILED)} failed')
        if T.FAILED:
            print('FAILED:', T.FAILED)
        return 0 if not T.FAILED else 1
    finally:
        in_emails = ','.join("'" + e + "'" for e in emails)
        in_ids = ','.join("'" + i + "'" for i in ids)
        T.sql(f"delete from public.coach_athletes where coach_id in ({in_ids}) or athlete_id in ({in_ids})")
        T.sql(f"delete from public.audit_log where actor_email like 'ng-test-%' or actor_id in ({in_ids}) or target_id in ({in_ids})")
        T.sql(f"delete from auth.users where email in ({in_emails})")
        print('Cleaned up test accounts.')


if __name__ == '__main__':
    sys.exit(main())
