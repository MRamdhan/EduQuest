from django.contrib import admin
from django.urls import include, path

from apps.core.views import HealthView
from apps.learning.admin_dashboard import dashboard_view

admin.site.site_header = "EduQuest Admin"
admin.site.site_title = "EduQuest"
admin.site.index_title = "Pengelolaan konten dan pengguna"

urlpatterns = [
    path("admin/", admin.site.admin_view(dashboard_view), name="eduquest_admin_dashboard"),
    path("admin/", admin.site.urls),
    path("api/health/", HealthView.as_view(), name="health"),
    path("api/auth/", include("apps.accounts.urls")),
    path("api/", include("apps.learning.urls")),
    path("api/", include("apps.progress.urls")),
    path("api/", include("apps.tutor.urls")),
]
