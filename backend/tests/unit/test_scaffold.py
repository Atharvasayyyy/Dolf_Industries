def test_python_runtime() -> None:
    import sys

    assert sys.version_info >= (3, 12)
