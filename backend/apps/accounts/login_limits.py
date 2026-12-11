import unicodedata

from django.http import JsonResponse
from django.urls import reverse
from django.utils.crypto import salted_hmac

from apps.core.budgets import reserve
from apps.core.errors import DomainError


def login_allowed(request, username):
    # Use the socket peer only. Do not accept forwarded IPs from arbitrary clients.
    identity = unicodedata.normalize("NFKC", str(username or "")[:256]).strip().casefold()
    peer = request.META.get("REMOTE_ADDR", "")
    return reserve({
        "login-ip:" + salted_hmac("ip", peer, algorithm="sha256").hexdigest(): 30,
        "login-account:" + salted_hmac("account", identity, algorithm="sha256").hexdigest(): 10,
    }, seconds=900)


def limited_response():
    return JsonResponse({"detail": "Terlalu banyak percobaan masuk. Coba lagi nanti."}, status=429)


class LoginLimitMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.method == "POST" and request.path == reverse("admin:login"):
            try:
                if not login_allowed(request, request.POST.get("username")):
                    return limited_response()
            except DomainError as exc:
                return JsonResponse({"detail": str(exc)}, status=exc.status_code)
        return self.get_response(request)
