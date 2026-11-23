from django.contrib import admin

from apps.accounts.models import StudentProfile


@admin.register(StudentProfile)
class StudentProfileAdmin(admin.ModelAdmin):
    change_form_template = "admin/accounts/studentprofile/change_form.html"
    list_display = ["user", "education_level", "kelas", "xp_display", "rank_display", "updated_at"]
    list_select_related = ["user", "education_level"]
    search_fields = ["user__username", "user__email", "user__first_name"]
    list_filter = ["education_level", "kelas"]
    autocomplete_fields = ["user"]

    @admin.display(description="XP")
    def xp_display(self, obj):
        progress = getattr(obj.user, "progress", None)
        return progress.xp if progress else 0

    @admin.display(description="Rank")
    def rank_display(self, obj):
        progress = getattr(obj.user, "progress", None)
        rank = progress.rank if progress else None
        return rank.name if rank else "-"
