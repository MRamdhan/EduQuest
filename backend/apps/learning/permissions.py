from rest_framework.permissions import IsAdminUser


DASHBOARD_PERMISSIONS = (
    "learning.view_material",
    "learning.view_question",
    "learning.view_questionreport",
    "learning.view_quizattempt",
)


class StaffModelPermission(IsAdminUser):
    """Deny undeclared operations, including new handlers added later."""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        method = "GET" if request.method == "HEAD" else request.method
        permissions = view.required_permissions.get(method)
        if method == "OPTIONS":
            return any(request.user.has_perms(p) for p in view.required_permissions.values())
        return bool(permissions) and request.user.has_perms(permissions)
