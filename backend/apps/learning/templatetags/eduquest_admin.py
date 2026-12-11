from django import template

from apps.learning.admin_dashboard import summary_counts
from apps.learning.permissions import DASHBOARD_PERMISSIONS

register = template.Library()


@register.simple_tag(takes_context=True)
def admin_summary(context):
    user = context.get("user")
    return summary_counts() if user and user.has_perms(DASHBOARD_PERMISSIONS) else {}
