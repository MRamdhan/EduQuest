"""Isolated pytest settings. Never load local credentials or contact a live AI service."""

import os
import secrets

os.environ["PYTHON_DOTENV_DISABLED"] = "1"
os.environ["DJANGO_SECRET_KEY"] = secrets.token_urlsafe(64)
os.environ["DJANGO_DEBUG"] = "false"
os.environ["AI_PROVIDER"] = ""
os.environ["AI_API_KEY"] = ""
os.environ["AI_BASE_URL"] = ""

from .settings import *  # noqa: E402,F403

SECURE_SSL_REDIRECT = False  # Django's test client defaults to HTTP.
DATABASES["default"]["NAME"] = ":memory:"
