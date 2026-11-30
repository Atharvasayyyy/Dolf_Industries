"""Phase A audit: this intentionally exposes unprotected routes before fixes."""
from fastapi.routing import APIRoute

from app.main import app


def _routes():
    for included in app.routes:
        router = getattr(included, 'original_router', None)
        if router:
            yield from (route for route in router.routes if isinstance(route, APIRoute))

def _names(dependant):
    names = {getattr(getattr(dep, 'call', None), '__name__', '') for dep in dependant.dependencies}
    for dep in dependant.dependencies:
        names |= _names(dep)
    return names

def test_every_non_health_route_has_auth_and_permission():
    failures = []
    for route in _routes():
        names = _names(route.dependant)
        if 'current_user' not in names or 'guard' not in names:
            failures.append((sorted(route.methods), route.path, sorted(names)))
    assert not failures, failures
