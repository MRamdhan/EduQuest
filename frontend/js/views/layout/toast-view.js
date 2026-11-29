/**
 * ToastView — wrapper konsisten untuk library SweetAlert2 (via CDN).
 * Menyediakan notifikasi toast dan dialog konfirmasi di seluruh aplikasi.
 */
const ICON_TYPE_MAP = new Map([
  ['✓', 'success'],
  ['✅', 'success'],
  ['🎉', 'success'],
  ['🎓', 'success'],
  ['⚠️', 'warning'],
  ['✍️', 'warning'],
  ['🔒', 'warning'],
  ['⏰', 'warning'],
  ['💔', 'error'],
  ['❌', 'error'],
  ['🦉', 'info'],
  ['📄', 'info'],
  ['📘', 'info'],
  ['📨', 'info'],
  ['📚', 'info'],
  ['👋', 'info'],
  ['🎯', 'info'],
  ['🔄', 'info']
]);

function resolveSwalIcon(icon, type) {
  if (type) return type;
  return ICON_TYPE_MAP.get(icon) || 'info';
}

export class ToastView {
  constructor(root) {
    this.root = root;
  }

  get swal() {
    return typeof window !== 'undefined' ? window.Swal : null;
  }

  /**
   * Tampilkan notifikasi SweetAlert2:
   * - icon 'success' tampil sebagai popup di tengah (Swal.fire)
   * - icon lainnya ('warning', 'error', 'info') tampil sebagai toast di pojok kanan atas
   */
  show(title, message = '', icon = '✓', options = {}) {
    const Swal = this.swal;
    if (!Swal) return;

    const swalIcon = resolveSwalIcon(icon, options.type);

    if (swalIcon === 'success' && !options.toast) {
      Swal.fire({
        title: title || 'Berhasil!',
        text: message || '',
        icon: 'success'
      });
      return;
    }

    const Toast = Swal.mixin({
      toast: true,
      position: options.position || 'top-end',
      showConfirmButton: false,
      timer: options.timer ?? 3200,
      timerProgressBar: true,
      customClass: {
        container: 'eq-toast-container',
        popup: 'eq-toast-popup',
        ...(options.customClass || {})
      },
      didOpen: (toastEl) => {
        toastEl.addEventListener('mouseenter', Swal.stopTimer);
        toastEl.addEventListener('mouseleave', Swal.resumeTimer);
      }
    });

    Toast.fire({
      icon: swalIcon,
      title: title || 'Pemberitahuan',
      text: message || ''
    });
  }

  /**
   * Tampilkan dialog konfirmasi SweetAlert2 (mengembalikan Promise<boolean>).
   */
  async confirm(title, message = '', options = {}) {
    const Swal = this.swal;
    if (!Swal) {
      return window.confirm(message ? `${title}\n${message}` : title);
    }

    const result = await Swal.fire({
      icon: options.icon || 'warning',
      title: title || 'Konfirmasi',
      text: message || '',
      showCancelButton: true,
      confirmButtonText: options.confirmText || 'Ya, Lanjutkan',
      cancelButtonText: options.cancelText || 'Batal',
      confirmButtonColor: options.confirmColor || '#dc2626',
      cancelButtonColor: options.cancelColor || '#64748b',
      reverseButtons: true
    });
    return Boolean(result.isConfirmed);
  }
}
