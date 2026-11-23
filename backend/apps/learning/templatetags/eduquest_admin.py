from django import template

from apps.learning.admin_dashboard import summary_counts

register = template.Library()


@register.simple_tag
def admin_summary():
    return summary_counts()
