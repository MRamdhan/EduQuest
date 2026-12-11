from datetime import timedelta

from django.utils import timezone

from apps.accounts.models import RequestBudget
from apps.core.transactions import atomic_write


@atomic_write
def reserve(limits, seconds=3600, *, durations=None):
    """Reserve all counters or none. SQLite uses BEGIN IMMEDIATE."""
    now = timezone.now()
    RequestBudget.objects.filter(expires_at__lte=now).delete()
    counters = []
    for key, limit in sorted(limits.items()):
        if limit <= 0:
            return False
        duration = (durations or {}).get(key, seconds)
        counter, _ = RequestBudget.objects.select_for_update().get_or_create(
            key=key, defaults={"expires_at": now + timedelta(seconds=duration)}
        )
        if counter.used >= limit:
            return False
        counters.append(counter)
    for counter in counters:
        counter.used += 1
        counter.save(update_fields=["used"])
    return True
