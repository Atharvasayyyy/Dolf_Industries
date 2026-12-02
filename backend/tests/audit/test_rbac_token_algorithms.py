from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from app.core import security
from app.core.errors import AppError


def claims(uid):
    return {
        "sub": str(uid),
        "aud": "authenticated",
        "iss": "http://127.0.0.1:15421/auth/v1",
        "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
    }


def test_asymmetric_auth_token_is_supported_with_legacy_secret_configured(monkeypatch):
    uid = uuid4()
    private = ec.generate_private_key(ec.SECP256R1())
    monkeypatch.setattr(security.settings, "supabase_url", "http://127.0.0.1:15421")
    monkeypatch.setattr(
        security.settings, "supabase_jwt_secret", "audit-legacy-key-not-a-real-secret"
    )
    monkeypatch.setattr(
        security,
        "jwks_client",
        lambda: SimpleNamespace(
            get_signing_key_from_jwt=lambda token: SimpleNamespace(key=private.public_key())
        ),
    )
    token = jwt.encode(claims(uid), private, algorithm="ES256", headers={"kid": "audit-es256"})
    assert security.verify_token(token) == uid


@pytest.mark.parametrize("algorithm", ["none", "HS256"])
def test_unconfigured_symmetric_or_unsigned_tokens_never_fall_back_to_jwks(monkeypatch, algorithm):
    monkeypatch.setattr(security.settings, "supabase_url", "http://127.0.0.1:15421")
    monkeypatch.setattr(security.settings, "supabase_jwt_secret", "")
    token = jwt.encode(
        claims(uuid4()),
        None if algorithm == "none" else "untrusted-audit-key-not-a-real-secret",
        algorithm=algorithm,
    )
    with pytest.raises(AppError) as error:
        security.verify_token(token)
    assert error.value.status == 401
