"""Remove previously stored conversations on explicit operator request."""
from django.core.management.base import BaseCommand

from apps.tutor.models import TutorConversation


class Command(BaseCommand):
    help = "Hitung percakapan lama. Gunakan --confirm untuk menghapus seluruh riwayat lama."

    def add_arguments(self, parser):
        parser.add_argument("--confirm", action="store_true")

    def handle(self, *args, **options):
        rows = TutorConversation.objects.all()
        if options["confirm"]:
            count, _ = rows.delete()
            self.stdout.write(f"Percakapan dihapus: {count}")
        else:
            self.stdout.write(f"Percakapan lama: {rows.count()}. Tidak ada data dihapus.")
