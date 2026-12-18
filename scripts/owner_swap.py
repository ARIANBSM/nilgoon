#!/usr/bin/env python3
"""Temporarily move the Owner role to a UI-test account and restore it.

Used ONLY for browser testing of the Owner Control Panel on this project.
State is kept in /root/.hermes/cache/scratch/owner_state.json (outside repo).

  python3 scripts/owner_swap.py to-test
  python3 scripts/owner_swap.py restore
  python3 scripts/owner_swap.py status
"""
import json
import os
import secrets
import sys
import uuid

sys.path.insert(0, '/root/.hermes/scripts')
sys.path.insert(0, 'scripts')
from supabase_sql import run_sql  # noqa: E402

STATE = '/root/.hermes/cache/scratch/owner_state.json'
TEST_EMAIL = 'ng-ui-owner@example.com'
TEST_PASS = 'Tmp-' + secrets.token_urlsafe(18)  # random per run; printed after swap


def sql(query):
    status, body = run_sql(query)
    if status >= 300:
        raise RuntimeError(f'SQL failed ({status}): {str(body)[:800]}')
    try:
        parsed = json.loads(body) if body and str(body).strip() else []
    except Exception:
        parsed = []
    return parsed if isinstance(parsed, list) else []


def swap(owner_id):
    sql(f"""
    do $$
    begin
      perform set_config('app.owner_bootstrap', 'on', true);
      update public.user_roles set role = 'athlete', coach_status = 'none' where role = 'owner' and user_id <> '{owner_id}';
      update public.user_roles set role = 'owner', coach_status = 'none', status = 'active', role_updated_at = now()
       where user_id = '{owner_id}';
    end $$;
    """)


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'status'
    if cmd == 'to-test':
        if os.path.exists(STATE):
            print('State file already exists — run restore first.')
            sys.exit(1)
        owners = sql("select u.id, u.email from public.user_roles r join auth.users u on u.id = r.user_id where r.role = 'owner'")
        if len(owners) != 1:
            raise SystemExit(f'Expected exactly one owner, found {owners}')
        real = owners[0]
        existing = sql(f"select id from auth.users where email = '{TEST_EMAIL}'")
        uid = existing[0]['id'] if existing else str(uuid.uuid4())
        if not existing:
            meta = json.dumps({'full_name': 'Owner UI Test', 'requested_role': 'athlete'})
            app_meta = json.dumps({'provider': 'email', 'providers': ['email']})
            sql(
                "insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, "
                "raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, "
                "email_change_token_new, recovery_token) values ("
                "'00000000-0000-0000-0000-000000000000', '{uid}', 'authenticated', 'authenticated', '{email}', "
                "crypt('{pw}', gen_salt('bf')), now(), '{app}'::jsonb, '{meta}'::jsonb, now(), now(), '', '', '', '')"
                .format(uid=uid, email=TEST_EMAIL, pw=TEST_PASS, app=app_meta, meta=meta)
            )
            sql(
                "insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, id) "
                f"values ('{uid}', '{uid}', jsonb_build_object('sub', '{uid}', 'email', '{TEST_EMAIL}'), 'email', now(), now(), now(), gen_random_uuid())"
            )
        state = {'real_owner_id': real['id'], 'real_owner_email': real['email'], 'test_owner_id': uid, 'test_email': TEST_EMAIL, 'test_password': TEST_PASS}
        with open(STATE, 'w') as f:
            json.dump(state, f, indent=2)
        swap(uid)
        current = sql("select u.email from public.user_roles r join auth.users u on u.id = r.user_id where r.role = 'owner'")
        print('Owner moved for UI testing:', current, '| test login:', TEST_EMAIL, TEST_PASS)
        return
    if cmd == 'restore':
        if not os.path.exists(STATE):
            print('Nothing to restore.')
            return
        state = json.load(open(STATE))
        swap(state['real_owner_id'])
        sql(f"delete from public.audit_log where actor_email like 'ng-ui-%' or target_id in (select id::text from auth.users where email like 'ng-ui-%')")
        sql(f"delete from auth.users where email = '{TEST_EMAIL}'")
        current = sql("select u.email from public.user_roles r join auth.users u on u.id = r.user_id where r.role = 'owner'")
        print('Owner restored:', current)
        os.remove(STATE)
        return
    # status
    current = sql("select u.email, r.role, r.status from public.user_roles r join auth.users u on u.id = r.user_id where r.role = 'owner'")
    print('Current owner:', current)
    print('State file:', open(STATE).read() if os.path.exists(STATE) else 'none')


if __name__ == '__main__':
    main()
