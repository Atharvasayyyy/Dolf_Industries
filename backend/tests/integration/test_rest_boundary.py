"""Catalog-wide REST boundary checks; collected by the normal CI pytest run."""
import os
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import httpx
import jwt
import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

pytestmark = pytest.mark.integration


def test_public_rest_privileges(db: Session):
    roles = set(db.scalars(text("SELECT rolname FROM pg_roles")))
    if not {'anon', 'authenticated'} <= roles:
        # Plain PostgreSQL CI must also exercise the Supabase roles/migration.
        pytest.fail('REST boundary requires anon/authenticated roles before migration')
    relations = db.execute(text("""
        SELECT c.oid, c.relname, c.relkind, c.reloptions
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S')
    """)).all()
    assert relations
    for oid, name, kind, options in relations:
        privileges = ['USAGE','SELECT','UPDATE'] if kind == 'S' else [
            'SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']
        fn = 'has_sequence_privilege' if kind == 'S' else 'has_table_privilege'
        for privilege in privileges:
            assert not db.scalar(text(f"SELECT {fn}('anon', :oid, :p)"),
                                 {'oid': oid, 'p': privilege}), (name, 'anon', privilege)
            expected = privilege == 'SELECT' and kind != 'S'
            assert db.scalar(text(f"SELECT {fn}('authenticated', :oid, :p)"),
                             {'oid': oid, 'p': privilege}) == expected, (name, privilege)
        if kind == 'v':
            assert 'security_invoker=true' in (options or []), name
        if kind in ('r','p') and name != 'alembic_version':
            assert db.scalar(text('SELECT relrowsecurity FROM pg_class WHERE oid=:oid'),
                             {'oid': oid}), name
    for oid, name in db.execute(text("""
        SELECT p.oid,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public'
    """)):
        assert not db.scalar(text("SELECT has_function_privilege('anon',:oid,'EXECUTE')"),
                             {'oid': oid}), name
        allowed = name in {'current_app_user', 'has_permission'}
        assert db.scalar(text("SELECT has_function_privilege('authenticated',:oid,'EXECUTE')"),
                         {'oid': oid}) == allowed, name
    assert db.scalar(text("SELECT has_table_privilege(current_user,'jobs','INSERT')"))
    assert db.scalar(text("SELECT has_function_privilege(current_user,'has_permission(text,text)','EXECUTE')"))


def test_anonymous_rest_every_relation(db: Session):
    url, key = os.getenv('SUPABASE_URL'), os.getenv('VITE_SUPABASE_ANON_KEY')
    if not url or not key:
        # Catalog assertions above remain mandatory on plain PostgreSQL CI.
        return
    assert url.startswith(('http://127.0.0.1:', 'http://localhost:'))
    names = db.scalars(text("""SELECT c.relname FROM pg_class c
        JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m')""")).all()
    with httpx.Client(headers={'apikey': key, 'Authorization': f'Bearer {key}'}) as client:
        for name in names:
            response = client.get(f'{url}/rest/v1/{name}', params={'select':'*','limit':1})
            assert response.status_code in (401,403) or (
                response.status_code == 200 and response.json() == []), (name,response.status_code)
        secret = os.environ.get('SUPABASE_JWT_SECRET')
        assert secret
        token = jwt.encode({'sub':str(uuid4()),'role':'authenticated','aud':'authenticated',
                            'exp':datetime.now(timezone.utc)+timedelta(minutes=5)},secret,algorithm='HS256')
        client.headers['Authorization'] = f'Bearer {token}'
        # Nonempty writes with impossible identity predicates exercise grants without changing records.
        for name in names:
            key_column = 'version_num' if name == 'alembic_version' else ('material_id' if name == 'v_stock_balance' else 'id')
            missing = str(uuid4())
            for method, body in [('POST', {key_column: missing}), ('PATCH', {key_column: missing}), ('DELETE', None)]:
                response = client.request(method, f'{url}/rest/v1/{name}', params={key_column: f'eq.{missing}'}, json=body)
                assert not response.is_success, (name, method, response.status_code)
        for name in names:
            response = client.get(f'{url}/rest/v1/{name}', params={'select':'*','limit':1})
            assert response.status_code in (401,403) or (
                response.status_code == 200 and response.json() == []), (name,response.status_code)


def test_new_objects_have_no_automatic_rest_grants(db: Session):
    db.execute(text('CREATE TABLE public.cr2a_future (id integer)'))
    db.execute(text('CREATE FUNCTION public.cr2a_future_fn() RETURNS int LANGUAGE sql AS $$SELECT 1$$'))
    for role in ('anon','authenticated'):
        assert not db.scalar(text("SELECT has_table_privilege(:role,'cr2a_future','SELECT')"), {'role':role})
        assert not db.scalar(text("SELECT has_function_privilege(:role,'cr2a_future_fn()','EXECUTE')"), {'role':role})


def test_authenticated_admin_cannot_read_business_relations_directly(db: Session,admin):
    names=db.scalars(text("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m')")).all()
    with db.begin_nested():
        db.execute(text("SELECT set_config('request.jwt.claim.sub',:id,true)"),{'id':str(admin.profile.id)})
        db.execute(text('SET LOCAL ROLE authenticated'))
        for name in names:
            assert db.scalar(text(f'SELECT count(*) FROM public."{name}"'))==0,name
