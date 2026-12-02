"""Require authentication everywhere and module permissions on business routes."""

from fastapi.routing import APIRoute

from app.main import app


def _routes():
    for included in app.routes:
        router = getattr(included, "original_router", None)
        if router:
            yield from (route for route in router.routes if isinstance(route, APIRoute))


def _names(dependant):
    names = {getattr(getattr(dep, "call", None), "__name__", "") for dep in dependant.dependencies}
    for dep in dependant.dependencies:
        names |= _names(dep)
    return names


def test_every_non_health_route_has_auth_and_permission():
    failures = []
    for route in _routes():
        names = _names(route.dependant)
        # Session bootstrap exposes the signed-in user's own permissions. Requiring
        # a business-module permission here would lock out otherwise valid roles.
        needs_permission = route.path != "/auth/me"
        if "current_user" not in names or (needs_permission and "guard" not in names):
            failures.append((sorted(route.methods), route.path, sorted(names)))
    assert not failures, failures
