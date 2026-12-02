"""Run commands against the disposable audit Supabase; never print generated keys."""
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[3]
BACKEND = ROOT / 'backend'
WORKDIR = ROOT / 'docs/AUDIT/local-supabase'


def environment():
    result = subprocess.run(['supabase.cmd', 'status', '--workdir', str(WORKDIR), '-o', 'json'], capture_output=True, text=True, check=True)
    config = json.loads(result.stdout)
    env = dict(os.environ)
    db_url = config['DB_URL'].replace('postgresql://', 'postgresql+psycopg://', 1)
    if '127.0.0.1:15422/' not in db_url:
        raise RuntimeError('Refusing a database outside the isolated audit port')
    env.update(DATABASE_URL=db_url, TEST_DATABASE_URL=db_url,
               SUPABASE_URL=config['API_URL'], SUPABASE_SERVICE_ROLE_KEY=config['SERVICE_ROLE_KEY'],
               SUPABASE_JWT_SECRET=config['JWT_SECRET'],
               VITE_SUPABASE_URL=config['API_URL'], VITE_SUPABASE_ANON_KEY=config['ANON_KEY'],
               VITE_API_URL='/api/v1', PYTHONPATH=str(BACKEND))
    return env


if __name__ == '__main__':
    env = environment()
    command = sys.argv[1:]
    if command == ['check']:
        print('Disposable Supabase ready: Auth 127.0.0.1:15421, DB 127.0.0.1:15422 (keys withheld)')
    else:
        raise SystemExit(subprocess.run(command, cwd=BACKEND, env=env).returncode)
