"""Bounded SQLite retries for short, database-only operations."""
import time
from functools import wraps

from django.db import OperationalError, connection, transaction

from apps.core.errors import DomainError


def atomic_write(operation=None, *, busy_code="database_busy", busy_status=503):
    if operation is None:
        return lambda fn: atomic_write(fn, busy_code=busy_code, busy_status=busy_status)

    @wraps(operation)
    def wrapped(*args, **kwargs):
        deadline = time.monotonic() + 2
        while True:
            try:
                with transaction.atomic():
                    return operation(*args, **kwargs)
            except OperationalError as exc:
                if connection.vendor != "sqlite" or "locked" not in str(exc).lower():
                    raise
                if connection.in_atomic_block or time.monotonic() >= deadline:
                    raise DomainError(
                        "Server sedang sibuk. Coba lagi nanti.", code=busy_code, status_code=busy_status
                    ) from exc
                time.sleep(0.025)
    return wrapped
