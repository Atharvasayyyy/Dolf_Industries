from functools import lru_cache
from uuid import UUID

import jwt
from cryptography.hazmat.primitives.asymmetric.ec import EllipticCurvePublicKey
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPublicKey
from supabase import Client, create_client

from app.core.config import settings
from app.core.errors import AppError


@lru_cache
def auth_admin() -> Client:
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise AppError(503, "AUTH_UNCONFIGURED", "Supabase authentication is not configured")
    return create_client(settings.supabase_url, settings.supabase_service_role_key)


@lru_cache
def jwks_client() -> jwt.PyJWKClient:
    return jwt.PyJWKClient(
        f"{settings.supabase_url}/auth/v1/.well-known/jwks.json", cache_keys=True
    )


def verify_token(token: str) -> UUID:
    try:
        algorithm = jwt.get_unverified_header(token).get("alg")
        if algorithm == "HS256" and settings.supabase_jwt_secret:
            key: str | EllipticCurvePublicKey | RSAPublicKey = settings.supabase_jwt_secret
            algorithms = ["HS256"]
        elif algorithm in {"ES256", "RS256"}:
            key = jwks_client().get_signing_key_from_jwt(token).key
            algorithms = [algorithm]
        else:
            raise jwt.InvalidAlgorithmError("Unsupported token signing algorithm")
        claims = jwt.decode(
            token,
            key,
            algorithms=algorithms,
            audience=settings.jwt_audience,
            issuer=f"{settings.supabase_url}/auth/v1",
            options={"require": ["exp", "sub", "aud", "iss"]},
        )
        return UUID(claims["sub"])
    except (jwt.PyJWTError, ValueError, KeyError):
        raise AppError(401, "INVALID_TOKEN", "Your session is invalid or expired") from None
