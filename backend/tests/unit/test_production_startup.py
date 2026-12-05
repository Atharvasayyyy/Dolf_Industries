import base64
import json

import pytest

from scripts.start_production import validate_settings


def configuration():
    payload = base64.urlsafe_b64encode(json.dumps({"role": "anon", "ref": "project"}).encode()).decode().rstrip("=")
    return (
        {"SUPABASE_URL": "https://project.supabase.co", "SUPABASE_SERVICE_ROLE_KEY": "server-secret",
         "DATABASE_URL": "postgresql+psycopg://postgres.project:test@aws-1-region.pooler.supabase.com:5432/postgres?sslmode=require"},
        {"VITE_SUPABASE_URL": "https://project.supabase.co", "VITE_SUPABASE_ANON_KEY": f"header.{payload}.signature", "VITE_API_URL": "/api/v1"},
    )


def test_matching_project_and_secure_pooler_are_accepted():
    backend, frontend = configuration()
    assert validate_settings(backend, frontend) == "project"


def test_service_role_jwt_is_rejected_even_when_it_differs_from_backend_key():
    backend, frontend = configuration()
    payload = base64.urlsafe_b64encode(json.dumps({"role": "service_role", "ref": "project"}).encode()).decode().rstrip("=")
    frontend["VITE_SUPABASE_ANON_KEY"] = f"header.{payload}.signature"
    with pytest.raises(ValueError, match="anon role"):
        validate_settings(backend, frontend)


@pytest.mark.parametrize("change", ["project", "secret", "tls", "preview", "database", "api"])
def test_rejects_disconnected_or_unsafe_production_configuration(change):
    backend, frontend = configuration()
    if change == "project":
        frontend["VITE_SUPABASE_URL"] = "https://other.supabase.co"
    elif change == "secret":
        frontend["VITE_SUPABASE_ANON_KEY"] = backend["SUPABASE_SERVICE_ROLE_KEY"]
    elif change == "tls":
        backend["DATABASE_URL"] = backend["DATABASE_URL"].replace("?sslmode=require", "")
    elif change == "preview":
        frontend["VITE_SUPABASE_PROXY_PATH"] = "/supabase"
    elif change == "database":
        backend["DATABASE_URL"] = backend["DATABASE_URL"].replace("postgres.project", "postgres.other")
    else:
        frontend["VITE_API_URL"] = "http://localhost:8000/api/v1"
    with pytest.raises(ValueError):
        validate_settings(backend, frontend)
