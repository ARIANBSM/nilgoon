#!/usr/bin/env python3
"""Gym classification — live database checks.

Creates temporary athlete + coach accounts, writes real training_sessions rows
through the same REST API the app uses, verifies structured Gym persistence,
constraints, immutability for coaches and unchanged load inputs, then cleans up.

Usage: python3 scripts/gym_rls_test.py
"""
import sys
import uuid

sys.path.insert(0, 'scripts')
import owner_rls_test as T  # shared REST/SQL helpers + check()


def main():
    tag = uuid.uuid4().hex[:6]
    print(f'\nNILGOON gym classification test run {tag}\n')
    athlete = T.make_user('gymx', 'Test Lifter')
    coach = T.make_user('gymc', 'Test Gym Coach', meta_role='coach')
    emails = [athlete['email'], coach['email']]
    ids = [athlete['id'], coach['id']]
    sid = str(uuid.uuid4())
    sid2 = str(uuid.uuid4())
    try:
        T.sql(f"update public.user_roles set coach_status='approved', approved_at=now() where user_id = '{coach['id']}'")

        print('1. Structured Gym classification saves and reads back')
        st, res = T.post(athlete, 'training_sessions', {
            'id': sid, 'user_id': athlete['id'], 'date': T.iso(1), 'type': 'Gym',
            'duration_min': 75, 'rpe': 7,
            'body_regions': ['upper_body', 'core'],
            'muscle_groups': ['chest', 'back', 'abs'],
            'training_focus': 'explosive_power',
            'secondary_focus': 'strength',
            'exercise_count': 6,
            'working_sets': 18,
            'exercise_details': [
                {'name': 'Bench Press', 'muscle': 'chest', 'sets': 4, 'reps': 6, 'weightKg': 70, 'notes': 'paused'},
                {'name': 'Pull-up', 'muscle': 'back', 'sets': 3, 'reps': 8, 'weightKg': None, 'notes': ''},
            ],
            'notes': 'Explosive upper session',
        })
        T.check('Gym session with all structured fields saves', st in (200, 201), f'{st} {res}')

        st, rows = T.get(athlete, 'training_sessions', {
            'select': 'type,body_regions,muscle_groups,training_focus,secondary_focus,exercise_count,working_sets,exercise_details,duration_min,rpe,distance_m',
            'id': f'eq.{sid}',
        })
        r = rows[0] if rows else {}
        T.check('row reads back with type Gym', st == 200 and r.get('type') == 'Gym', rows)
        T.check('body_regions stored as structured array', r.get('body_regions') == ['upper_body', 'core'], r.get('body_regions'))
        T.check('muscle_groups stored as structured array', r.get('muscle_groups') == ['chest', 'back', 'abs'], r.get('muscle_groups'))
        T.check('training_focus + secondary_focus stored', r.get('training_focus') == 'explosive_power' and r.get('secondary_focus') == 'strength', r)
        T.check('exercise_count + working_sets stored', r.get('exercise_count') == 6 and r.get('working_sets') == 18, r)
        T.check(
            'exercise_details stored as structured JSON',
            isinstance(r.get('exercise_details'), list) and len(r['exercise_details']) == 2
            and r['exercise_details'][0]['name'] == 'Bench Press' and r['exercise_details'][0]['sets'] == 4,
            r.get('exercise_details'),
        )
        T.check('duration / rpe unchanged (load inputs intact)', r.get('duration_min') == 75 and r.get('rpe') == 7, r)
        T.check('Gym row has no distance (distance_m is null)', r.get('distance_m') is None, r.get('distance_m'))

        print('\n2. Controlled enumerations are enforced by Postgres')
        bad_focus = T.post(athlete, 'training_sessions', {
            'id': str(uuid.uuid4()), 'user_id': athlete['id'], 'date': T.iso(2), 'type': 'Gym',
            'duration_min': 60, 'rpe': 6, 'body_regions': ['upper_body'], 'training_focus': 'explosive',
        })
        T.check('unknown training_focus rejected', bad_focus[0] >= 400, bad_focus)
        bad_region = T.post(athlete, 'training_sessions', {
            'id': str(uuid.uuid4()), 'user_id': athlete['id'], 'date': T.iso(2), 'type': 'Gym',
            'duration_min': 60, 'rpe': 6, 'body_regions': ['arms'], 'training_focus': 'strength',
        })
        T.check('unknown body_region rejected', bad_region[0] >= 400, bad_region)
        bad_muscle = T.post(athlete, 'training_sessions', {
            'id': str(uuid.uuid4()), 'user_id': athlete['id'], 'date': T.iso(2), 'type': 'Gym',
            'duration_min': 60, 'rpe': 6, 'muscle_groups': ['neck'], 'training_focus': 'strength',
        })
        T.check('unknown muscle_group rejected', bad_muscle[0] >= 400, bad_muscle)
        same_focus = T.post(athlete, 'training_sessions', {
            'id': str(uuid.uuid4()), 'user_id': athlete['id'], 'date': T.iso(2), 'type': 'Gym',
            'duration_min': 60, 'rpe': 6, 'training_focus': 'strength', 'secondary_focus': 'strength',
        })
        T.check('secondary focus cannot equal primary focus', same_focus[0] >= 400, same_focus)
        non_gym = T.post(athlete, 'training_sessions', {
            'id': str(uuid.uuid4()), 'user_id': athlete['id'], 'date': T.iso(2), 'type': 'Pool',
            'workout_category': 'Threshold', 'duration_min': 60, 'rpe': 7,
            'body_regions': ['upper_body'], 'training_focus': 'strength',
        })
        T.check('Pool rows cannot carry Gym classification', non_gym[0] >= 400, non_gym)
        bad_json = T.post(athlete, 'training_sessions', {
            'id': str(uuid.uuid4()), 'user_id': athlete['id'], 'date': T.iso(2), 'type': 'Gym',
            'duration_min': 60, 'rpe': 6, 'exercise_details': {'name': 'not-an-array'},
        })
        T.check('exercise_details must be a JSON array', bad_json[0] >= 400, bad_json)

        print('\n3. Old records remain valid and readable')
        st, res = T.post(athlete, 'training_sessions', {
            'id': sid2, 'user_id': athlete['id'], 'date': T.iso(3), 'type': 'Gym',
            'duration_min': 45, 'rpe': 8, 'notes': 'legacy gym session',
        })
        T.check('legacy-style Gym row without classification still accepted', st in (200, 201), f'{st} {res}')
        st, rows = T.get(athlete, 'training_sessions', {'select': '*', 'id': f'eq.{sid2}'})
        old = rows[0] if rows else {}
        T.check(
            'legacy row has empty classification defaults (→ Unclassified)',
            old.get('body_regions') == [] and old.get('muscle_groups') == [] and old.get('training_focus') is None
            and old.get('exercise_details') == [],
            {k: old.get(k) for k in ('body_regions', 'muscle_groups', 'training_focus', 'exercise_details')},
        )

        print('\n4. Athlete owns edits; coach access is read-only')
        st, res = T.patch(athlete, 'training_sessions', {'id': f'eq.{sid}'}, {'training_focus': 'hypertrophy', 'body_regions': ['lower_body']})
        T.check('athlete can edit own classification', st in (200, 204), f'{st} {res}')
        st, rows = T.get(athlete, 'training_sessions', {'select': 'training_focus,body_regions', 'id': f'eq.{sid}'})
        T.check('edited classification persists', rows and rows[0]['training_focus'] == 'hypertrophy' and rows[0]['body_regions'] == ['lower_body'], rows)

        T.sql(f"insert into public.coach_athletes (coach_id, athlete_id, status) values ('{coach['id']}', '{athlete['id']}', 'active') on conflict do nothing")
        st, rows = T.get(coach, 'training_sessions', {
            'select': 'id,type,body_regions,muscle_groups,training_focus,exercise_details,duration_min,rpe',
            'user_id': f'eq.{athlete["id"]}', 'type': 'eq.Gym',
        })
        T.check('approved coach reads classified Gym sessions', st == 200 and len(rows) == 2, rows)
        T.check(
            'coach sees structured classification fields',
            any(r.get('training_focus') == 'hypertrophy' and r.get('body_regions') == ['lower_body'] for r in rows),
            rows,
        )
        st, res = T.patch(coach, 'training_sessions', {'id': f'eq.{sid}'}, {'training_focus': 'strength', 'working_sets': 999})
        T.check('coach update is blocked (no write policy)', st >= 400 or res in ([], None), f'{st} {res}')
        st, rows = T.get(athlete, 'training_sessions', {'select': 'training_focus,working_sets', 'id': f'eq.{sid}'})
        T.check('coach cannot modify athlete classification', rows and rows[0]['training_focus'] == 'hypertrophy' and rows[0]['working_sets'] == 18, rows)
        T.delete(coach, 'training_sessions', {'id': f'eq.{sid}'})
        st, rows = T.get(athlete, 'training_sessions', {'select': 'id', 'id': f'eq.{sid}'})
        T.check('coach cannot delete athlete sessions', st == 200 and len(rows) == 1, rows)

        print('\n5. Isolation')
        other = T.make_user('gymz', 'Other Lifter')
        emails.append(other['email'])
        ids.append(other['id'])
        st, rows = T.get(other, 'training_sessions', {'select': 'id', 'user_id': f'eq.{athlete["id"]}'})
        T.check('another athlete reads no Gym rows', st == 200 and rows == [], rows)
        st, res = T.patch(other, 'training_sessions', {'id': f'eq.{sid}'}, {'training_focus': 'general_standard'})
        st, rows = T.get(athlete, 'training_sessions', {'select': 'training_focus', 'id': f'eq.{sid}'})
        T.check('another athlete cannot edit the classification', rows and rows[0]['training_focus'] == 'hypertrophy', rows)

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
