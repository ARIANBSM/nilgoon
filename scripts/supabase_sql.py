#!/usr/bin/env python3
"""Run a SQL file against the NILGOON Supabase project via the Management API."""
import json, os, sys, urllib.request

def load_env(path='/root/.hermes/scripts/nilgoon_supabase.env'):
    env = {}
    for line in open(path):
        line = line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        k, v = line.split('=', 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
    return env

def run_sql(sql, env=None):
    env = env or load_env()
    ref = env['SUPABASE_PROJECT_REF']
    token = env['SUPABASE_ACCESS_TOKEN']
    req = urllib.request.Request(
        f'https://api.supabase.com/v1/projects/{ref}/database/query',
        data=json.dumps({'query': sql}).encode(),
        headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'},
        method='POST',
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            body = r.read().decode()
            return r.status, body
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

if __name__ == '__main__':
    path = sys.argv[1]
    with open(path) as f:
        sql = f.read()
    status, body = run_sql(sql)
    print(status, body[:4000])
    sys.exit(0 if status < 300 else 1)
