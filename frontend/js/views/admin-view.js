/**
 * AdminView — panel admin konten dengan halaman terpisah per menu sidebar.
 * Markup dirender ulang dari data controller; input hanya di-reset setelah aksi.
 */
import { escapeHtml } from '../core/dom.js';
import { ROUTES } from '../config/constants.js';

const MATERIAL_STATUS = [
  ['published', 'Terbit'],
  ['draft', 'Draf'],
  ['archived', 'Diarsipkan']
];

const QUESTION_STATUS = [
  ['reviewed', 'Ditinjau (tampil di kuis)'],
  ['validated', 'Tervalidasi (tampil di kuis)'],
  ['imported', 'Diimpor (belum tampil di kuis)']
];

const REVIEW_STATUS_OPTIONS = [
  ['imported', 'Diimpor (belum tampil di kuis)'],
  ['validated', 'Tervalidasi (tampil di kuis)'],
  ['reviewed', 'Ditinjau (tampil di kuis)'],
  ['published', 'Terbit'],
  ['rejected', 'Ditolak']
];

const DIFFICULTY = [
  ['', 'Otomatis'],
  ['1', 'Dasar'],
  ['2', 'Sedang'],
  ['3', 'Sulit']
];

const DIFFICULTY_LABEL = { 1: 'Dasar', 2: 'Sedang', 3: 'Sulit' };

const OPTION_KEYS = ['a', 'b', 'c', 'd', 'e'];
const REVIEW_LABEL = {
  imported: ['Diimpor', 'bg-slate-100 text-slate-600'],
  validated: ['Tervalidasi', 'bg-amber-100 text-amber-800'],
  reviewed: ['Ditinjau', 'bg-brand-100 text-brand-700'],
  published: ['Terbit', 'bg-emerald-100 text-emerald-800'],
  rejected: ['Ditolak', 'bg-rose-100 text-rose-700']
};
const REPORT_LABEL = {
  open: ['Terbuka', 'bg-amber-100 text-amber-800'],
  reviewed: ['Ditinjau', 'bg-brand-100 text-brand-700'],
  resolved: ['Selesai', 'bg-emerald-100 text-emerald-800']
};

const NAV_ICONS = {
  dashboard: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  materi: '<path d="M4 4h9a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3V4Z"/><path d="M16 7h4v13h-4"/>',
  'buat-soal': '<path d="M12 5v14M5 12h14"/>',
  tinjauan: '<path d="M9 9a3 3 0 1 1 5 2.2c-.8.7-2 1.3-2 2.8"/><path d="M12 18h.01"/><circle cx="12" cy="12" r="9"/>',
  'impor-materi': '<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 21h14"/>',
  impor: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  laporan: '<path d="M5 21V4h14v17"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  mapel: '<path d="M4 5h16v14H4z"/><path d="M4 9h16M8 5v14"/>',
  siswa: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  riwayat: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
};

/** Daftar menu sidebar sekaligus metadata judul tiap halaman. */
export const ADMIN_SECTIONS = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    title: 'Dashboard Admin',
    subtitle: 'Kelola materi, soal, dan tinjauan konten pembelajaran.'
  },
  {
    key: 'materi',
    label: 'Materi',
    title: 'Materi Pembelajaran',
    subtitle: 'Unggah materi baru dan pantau daftar materi terbaru.'
  },
  {
    key: 'buat-soal',
    label: 'Buat soal',
    title: 'Buat Soal',
    subtitle: 'Tulis soal manual, generate dengan AI, dan lihat soal materi terpilih.'
  },
  {
    key: 'tinjauan',
    label: 'Tinjauan soal',
    title: 'Tinjauan & Kelola Soal',
    subtitle: 'Pilih soal lalu tandai ditinjau, terbitkan, atau tolak.'
  },
  {
    key: 'impor-materi',
    label: 'Impor materi CSV',
    title: 'Impor Materi Massal (CSV)',
    subtitle: 'Unggah banyak materi sekaligus menggunakan file CSV.'
  },
  {
    key: 'impor',
    label: 'Impor soal CSV',
    title: 'Impor Soal Massal (CSV)',
    subtitle: 'Unggah soal sekaligus ke materi tujuan yang dipilih.'
  },
  {
    key: 'laporan',
    label: 'Laporan soal',
    title: 'Laporan Soal',
    subtitle: 'Tinjau laporan siswa dan selesaikan tindak lanjutnya.'
  },
  {
    key: 'mapel',
    label: 'Mata pelajaran',
    title: 'Mata Pelajaran',
    subtitle: 'Mapel yang tersedia untuk jenjang siswa.'
  },
  {
    key: 'siswa',
    label: 'Data siswa',
    title: 'Data Siswa',
    subtitle: 'Ringkasan jenjang, kelas, XP, dan rank siswa.'
  },
  {
    key: 'riwayat',
    label: 'Riwayat kuis',
    title: 'Riwayat Kuis',
    subtitle: 'Percobaan terbaru, skor, status, dan durasi.'
  }
];

const SECTION_KEYS = new Set(ADMIN_SECTIONS.map(section => section.key));

/** Normalisasi segmen URL admin menjadi kunci section yang valid. */
export function normalizeAdminSection(raw) {
  const key = String(raw || '').trim().toLowerCase();
  return SECTION_KEYS.has(key) ? key : 'dashboard';
}

function sectionMeta(key) {
  return ADMIN_SECTIONS.find(section => section.key === key) || ADMIN_SECTIONS[0];
}

/** Semua navigasi admin memakai router hash (#/admin/...). */
function adminHref(section = 'dashboard') {
  return `#${ROUTES.adminSection(section)}`;
}

function optionsHtml(pairs, selected) {
  return pairs
    .map(([value, label]) => `<option value="${value}" ${String(value) === String(selected) ? 'selected' : ''}>${escapeHtml(label)}</option>`)
    .join('');
}

function subjectOptions(subjects, selected) {
  if (!subjects.length) return '<option value="">Belum ada mapel</option>';
  return subjects
    .map(subject => {
      const level = subject.level_code || subject.level;
      return `<option value="${subject.id}" ${String(subject.id) === String(selected) ? 'selected' : ''}>${escapeHtml(`${level} • ${subject.name}`)}</option>`;
    })
    .join('');
}

function levelOptions(levels, selected) {
  if (!levels.length) return '<option value="">Belum ada jenjang</option>';
  return levels
    .map(level => `<option value="${level.id}" ${String(level.id) === String(selected) ? 'selected' : ''}>${escapeHtml(`${level.code} — ${level.name}`)}</option>`)
    .join('');
}

function materialOptions(materials, selected) {
  if (!materials.length) return '<option value="">Belum ada materi</option>';
  return materials
    .map(material => `<option value="${material.id}" ${String(material.id) === String(selected) ? 'selected' : ''}>${escapeHtml(`[${material.level}] ${material.subject} — ${material.title}`)}</option>`)
    .join('');
}

function paginationMarkup(data, target, unit = 'item') {
  const meta = data.pagination?.[target];
  if (!meta) return '';
  const current = Number(meta.page || 1);
  const totalPages = Number(meta.totalPages || 1);
  if (totalPages <= 1) return '';

  const count = Number(meta.count || 0);
  const start = Math.max(1, current - 2);
  const end = Math.min(totalPages, current + 2);
  const pages = [];
  for (let page = start; page <= end; page += 1) pages.push(page);

  const base = 'rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition';
  const disabled = 'cursor-not-allowed opacity-40';
  return `
    <div class="mt-4 flex flex-col items-center justify-between gap-3 border-t border-brand-50 pt-3 sm:flex-row">
      <p class="text-[11px] font-semibold text-slate-500">Halaman ${current} dari ${totalPages} · ${count.toLocaleString('id-ID')} ${escapeHtml(unit)}</p>
      <div class="flex items-center gap-1">
        <button type="button" data-page-target="${target}" data-page="${current - 1}" ${current <= 1 ? 'disabled' : ''}
          class="${base} border border-brand-100 text-brand-700 hover:bg-brand-50 ${current <= 1 ? disabled : ''}">‹</button>
        ${pages.map(page => `
          <button type="button" data-page-target="${target}" data-page="${page}"
            class="${base} ${page === current ? 'bg-brand-700 text-white' : 'border border-brand-100 text-brand-700 hover:bg-brand-50'}">${page}</button>
        `).join('')}
        <button type="button" data-page-target="${target}" data-page="${current + 1}" ${current >= totalPages ? 'disabled' : ''}
          class="${base} border border-brand-100 text-brand-700 hover:bg-brand-50 ${current >= totalPages ? disabled : ''}">›</button>
      </div>
    </div>
  `;
}

function statusBanner(data) {
  if (data.loading) {
    return '<div class="rounded-2xl border border-brand-100 bg-brand-50 px-4 py-3 text-xs font-semibold text-brand-700">Memuat data admin...</div>';
  }
  if (data.error) {
    return `<div class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">${escapeHtml(data.error)}</div>`;
  }
  if (data.notice) {
    return `<div class="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">${escapeHtml(data.notice)}</div>`;
  }
  return '';
}

function materialBadge(status) {
  const color = status === 'published'
    ? 'bg-emerald-50 text-emerald-700'
    : status === 'draft'
    ? 'bg-amber-50 text-amber-700'
    : 'bg-slate-100 text-slate-600';
  const label = status === 'published' ? 'Terbit' : status === 'draft' ? 'Draf' : 'Arsip';
  return `<span class="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${color}">${escapeHtml(label)}</span>`;
}

function materialGroupCards(data) {
  const groups = data.materialGroups || [];
  if (!groups.length) {
    if (data.materials && data.materials.length) {
      // Cadangan bila kelompok belum dimuat
      return `
        <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
          <p class="py-6 text-center text-xs text-slate-500">Materi sedang dimuat dalam kelompok mata pelajaran...</p>
        </div>
      `;
    }
    return `
      <div class="rounded-3xl border border-brand-100 bg-white p-8 text-center text-xs text-slate-500">
        Belum ada data mata pelajaran atau materi. Unggah materi pertama pada formulir di atas.
      </div>
    `;
  }

  return `
    <div class="space-y-4">
      ${groups.map(group => `
        <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
          <div class="flex flex-col gap-2 border-b border-brand-50 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div class="flex items-center gap-3">
              <span class="text-2xl" aria-hidden="true">${escapeHtml(group.subject_icon || '📚')}</span>
              <div>
                <div class="flex items-center gap-2">
                  <h3 class="font-display text-base font-extrabold text-ink-900">${escapeHtml(group.subject)}</h3>
                  <span class="rounded-full bg-brand-50 px-2.5 py-0.5 text-[10px] font-extrabold text-brand-700">${escapeHtml(group.level)}</span>
                </div>
                <p class="text-xs text-slate-500">
                  <strong class="font-extrabold text-brand-700">${Number(group.material_count || 0)} materi terbit</strong>
                  ${group.draft_count ? ` · <span class="font-semibold text-amber-700">${Number(group.draft_count)} draf</span>` : ''}
                  ${group.archived_count ? ` · <span class="font-semibold text-slate-500">${Number(group.archived_count)} arsip</span>` : ''}
                  · <span class="text-slate-400">Total ${Number(group.total_count || group.materials?.length || 0)} materi</span>
                </p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" data-action="quick-add-material" data-subject-id="${group.subject_id}"
                class="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-brand-200 px-3 py-1.5 font-display text-[11px] font-extrabold text-brand-700 transition hover:bg-brand-50">
                + Tambah Materi di ${escapeHtml(group.subject)}
              </button>
              <button type="button" data-action="download-materials-csv" data-subject-id="${group.subject_id}" data-subject-name="${escapeHtml(group.subject)}"
                class="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 font-display text-[11px] font-extrabold text-emerald-700 transition hover:bg-emerald-100">
                Download CSV
              </button>
            </div>
          </div>

          <div class="mt-3">
            ${group.materials && group.materials.length ? `
              <div class="overflow-x-auto">
                <table class="w-full text-left text-xs">
                  <thead class="text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th class="px-3 py-2">Materi</th>
                      <th class="px-3 py-2">Kelas</th>
                      <th class="px-3 py-2">Kode Topik</th>
                      <th class="px-3 py-2 text-center">Soal Siap Kuis</th>
                      <th class="px-3 py-2">Status</th>
                      <th class="px-3 py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${group.materials.map(material => `
                      <tr class="border-t border-brand-50 hover:bg-brand-50/20">
                        <td class="px-3 py-2.5">
                          <p class="font-extrabold text-ink-900">${escapeHtml(material.title)}</p>
                          ${material.topic && material.topic !== material.title ? `<p class="text-[11px] text-slate-400">${escapeHtml(material.topic)}</p>` : ''}
                        </td>
                        <td class="px-3 py-2.5 font-medium text-slate-600">Kelas ${material.kelas ?? '-'}</td>
                        <td class="px-3 py-2.5 font-mono text-[11px] text-slate-500">${escapeHtml(material.topic_code || '—')}</td>
                        <td class="px-3 py-2.5 text-center font-extrabold text-brand-700">${material.question_count}</td>
                        <td class="px-3 py-2.5">${materialBadge(material.status)}</td>
                        <td class="whitespace-nowrap px-3 py-2.5 text-right">
                          <div class="inline-flex items-center gap-1.5">
                            <a href="${adminHref('buat-soal')}?material=${material.id}"
                              class="rounded-xl border border-brand-200 px-2.5 py-1 font-display text-[11px] font-extrabold text-brand-700 transition hover:bg-brand-50" title="Kelola / buat soal">
                              Buat Soal
                            </a>
                            <button type="button" data-action="edit-material" data-id="${material.id}"
                              class="cursor-pointer rounded-xl border border-brand-200 px-2.5 py-1 font-display text-[11px] font-extrabold text-slate-700 transition hover:bg-brand-50" title="Edit materi">
                              Edit
                            </button>
                            <button type="button" data-action="delete-material" data-id="${material.id}" data-title="${escapeHtml(material.title)}"
                              class="cursor-pointer rounded-xl border border-rose-200 px-2.5 py-1 font-display text-[11px] font-extrabold text-rose-600 transition hover:bg-rose-50" title="Hapus materi">
                              Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : `
              <div class="rounded-2xl border border-dashed border-brand-100 bg-brand-50/20 p-4 text-center">
                <p class="text-xs text-slate-500">Belum ada materi untuk mata pelajaran ini.</p>
              </div>
            `}
          </div>
        </div>
      `).join('')}

      <div id="admin-material-groups-pagination">
        ${paginationMarkup(data, 'material-groups', 'mata pelajaran')}
      </div>
    </div>
  `;
}

function questionRows(data) {
  if (!data.materialId) {
    return '<p class="py-6 text-center text-xs text-slate-500">Pilih materi pada formulir Buat Soal untuk melihat soalnya.</p>';
  }
  if (data.questionsLoading) {
    return '<p class="py-6 text-center text-xs text-slate-500">Memuat soal...</p>';
  }
  if (!data.materialQuestions.length) {
    return '<p class="py-6 text-center text-xs text-slate-500">Belum ada soal pada materi ini. Kuis hanya memakai soal berstatus ditinjau/tervalidasi/terbit.</p>';
  }
  return `
    <div class="space-y-2">
      ${data.materialQuestions.map(question => `
        <div class="flex flex-col gap-2 rounded-2xl border border-brand-50 bg-brand-50/40 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div class="min-w-0 flex-1">
            <p class="text-xs font-semibold text-ink-900">${escapeHtml(question.question_text)}</p>
            <p class="mt-1 text-[11px] text-slate-500">
              #${question.id} • ${escapeHtml(DIFFICULTY_LABEL[question.difficulty] || 'Tanpa tingkat')} • ${escapeHtml(question.review_status)}${question.is_active ? '' : ' • nonaktif'}
            </p>
          </div>
          <div class="flex shrink-0 items-center gap-1.5">
            <button type="button" data-action="edit-question" data-id="${question.id}"
              class="cursor-pointer rounded-xl border border-brand-200 px-2.5 py-1 text-[11px] font-extrabold text-brand-700 hover:bg-brand-50" title="Edit soal">
              Edit
            </button>
            <button type="button" data-action="delete-question" data-id="${question.id}"
              class="cursor-pointer rounded-xl border border-rose-200 px-2.5 py-1 text-[11px] font-extrabold text-rose-600 hover:bg-rose-50" title="Hapus soal">
              Hapus
            </button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function reviewStatus(status) {
  const [label, tone] = REVIEW_LABEL[status] || [status, 'bg-slate-100 text-slate-600'];
  return `<span class="rounded-full px-2.5 py-1 text-[10px] font-extrabold ${tone}">${escapeHtml(label)}</span>`;
}

function questionReviewRows(data) {
  if (!data.questions.length) {
    return '<tr><td colspan="6" class="px-4 py-8 text-center text-xs text-slate-500">Belum ada soal. Tambah soal manual atau generate dari materi.</td></tr>';
  }
  return data.questions.map(question => `
    <tr class="border-t border-brand-50 hover:bg-brand-50/20">
      <td class="px-3 py-3"><input type="checkbox" value="${Number(question.id)}" data-question-select aria-label="Pilih soal ${Number(question.id)}" class="h-4 w-4 accent-brand-700"></td>
      <td class="min-w-64 px-3 py-3">
        <p class="font-bold text-ink-900">${escapeHtml(question.question_text)}</p>
        <p class="mt-1 text-[10px] text-slate-500">#${Number(question.id)} · ${escapeHtml(question.level)} · Kelas ${escapeHtml(question.kelas ?? '-')}</p>
      </td>
      <td class="px-3 py-3 text-slate-600">${escapeHtml(question.subject)}<span class="block text-[10px] text-slate-400">${escapeHtml(question.topic_code || 'Tanpa kode topik')}</span></td>
      <td class="px-3 py-3">${reviewStatus(question.review_status)}</td>
      <td class="px-3 py-3 text-center">${question.is_active ? 'Aktif' : 'Nonaktif'}</td>
      <td class="whitespace-nowrap px-3 py-3 text-right">
        <button type="button" data-action="edit-question" data-id="${question.id}"
          class="cursor-pointer rounded-xl border border-brand-200 px-2 py-1 text-[10px] font-extrabold text-brand-700 hover:bg-brand-50" title="Edit soal">
          Edit
        </button>
        <button type="button" data-action="delete-question" data-id="${question.id}"
          class="ml-1 cursor-pointer rounded-xl border border-rose-200 px-2 py-1 text-[10px] font-extrabold text-rose-600 hover:bg-rose-50" title="Hapus soal">
          Hapus
        </button>
      </td>
    </tr>
  `).join('');
}

function subjectRows(subjects) {
  if (!subjects.length) {
    return '<tr><td colspan="4" class="px-4 py-8 text-center text-xs text-slate-500">Belum ada data mapel.</td></tr>';
  }
  return subjects.map(subject => {
    const level = subject.level_code || subject.level;
    return `
    <tr class="border-t border-brand-50">
      <td class="px-3 py-3 font-bold text-ink-900">${escapeHtml(subject.icon || '📚')} ${escapeHtml(subject.name)}</td>
      <td class="px-3 py-3 text-slate-600">${escapeHtml(level || '')}</td>
      <td class="px-3 py-3 font-semibold text-slate-700">${Number(subject.material_count || 0)} materi terbit</td>
      <td class="px-3 py-3 text-right">
        <button type="button" data-action="edit-subject" data-id="${subject.id}"
          class="cursor-pointer rounded-xl border border-brand-200 px-2 py-1 text-[10px] font-extrabold text-brand-700 hover:bg-brand-50">Edit</button>
        <button type="button" data-action="delete-subject" data-id="${subject.id}" data-name="${escapeHtml(subject.name)}"
          class="ml-1 cursor-pointer rounded-xl border border-rose-200 px-2 py-1 text-[10px] font-extrabold text-rose-600 hover:bg-rose-50">Hapus</button>
      </td>
    </tr>
  `;
  }).join('');
}

function studentRows(students) {
  if (!students.length) {
    return '<tr><td colspan="5" class="px-4 py-8 text-center text-xs text-slate-500">Belum ada akun siswa.</td></tr>';
  }
  return students.map(student => `
    <tr class="border-t border-brand-50">
      <td class="px-3 py-3 font-bold text-ink-900">${escapeHtml(student.name)}<span class="block text-[10px] font-semibold text-slate-500">@${escapeHtml(student.username)}</span></td>
      <td class="px-3 py-3 text-slate-600">${escapeHtml(student.level || '-')}</td>
      <td class="px-3 py-3 text-slate-600">${student.kelas ? `Kelas ${Number(student.kelas)}` : '-'}</td>
      <td class="px-3 py-3 font-bold text-brand-700">${Number(student.xp || 0).toLocaleString('id-ID')} XP</td>
      <td class="px-3 py-3"><span class="rounded-full bg-brand-50 px-2.5 py-1 text-[10px] font-extrabold text-brand-700">${escapeHtml(student.rank || '-')}</span></td>
    </tr>
  `).join('');
}

function quizHistoryRows(attempts) {
  if (!attempts.length) {
    return '<tr><td colspan="6" class="px-4 py-8 text-center text-xs text-slate-500">Belum ada percobaan kuis.</td></tr>';
  }
  return attempts.map(attempt => {
    const minutes = Math.floor(Number(attempt.duration_seconds || 0) / 60);
    return `
      <tr class="border-t border-brand-50">
        <td class="px-3 py-3 font-bold text-ink-900">${escapeHtml(attempt.user)}</td>
        <td class="px-3 py-3 text-slate-600">${escapeHtml(attempt.material)}</td>
        <td class="px-3 py-3 font-bold text-brand-700">${Number(attempt.percent || 0)}% <span class="font-normal text-slate-500">(${Number(attempt.correct_count || 0)}/${Number(attempt.total_questions || 0)})</span></td>
        <td class="px-3 py-3 text-slate-600">${escapeHtml(attempt.status_label)}</td>
        <td class="px-3 py-3 text-slate-600">${minutes ? `${minutes} menit` : '< 1 menit'}</td>
        <td class="px-3 py-3 text-slate-500">${attempt.started_at ? escapeHtml(new Date(attempt.started_at).toLocaleDateString('id-ID')) : '-'}</td>
      </tr>
    `;
  }).join('');
}

function reportRows(reports) {
  if (!reports.length) {
    return '<tr><td colspan="5" class="px-4 py-8 text-center text-xs text-slate-500">Belum ada laporan soal. Laporan dari siswa akan muncul di sini.</td></tr>';
  }
  return reports.map(report => {
    const [label, tone] = REPORT_LABEL[report.status] || [report.status_label, 'bg-slate-100 text-slate-600'];
    const actions = report.status === 'open'
      ? `<button type="button" data-id="${Number(report.id)}" data-report-action="reviewed" class="rounded-full border border-brand-200 px-3 py-1.5 text-[10px] font-extrabold text-brand-700 hover:bg-brand-50">Tandai ditinjau</button>`
      : report.status === 'reviewed'
      ? `<button type="button" data-id="${Number(report.id)}" data-report-action="resolved" class="rounded-full border border-emerald-200 px-3 py-1.5 text-[10px] font-extrabold text-emerald-700 hover:bg-emerald-50">Tandai selesai</button>`
      : '<span class="text-[10px] font-bold text-slate-400">Selesai</span>';
    return `
      <tr class="border-t border-brand-50">
        <td class="min-w-56 px-3 py-3"><p class="font-bold text-ink-900">${escapeHtml(report.question)}</p><p class="mt-1 text-[10px] text-slate-500">${escapeHtml(report.note || 'Tanpa catatan tambahan')}</p></td>
        <td class="px-3 py-3 text-slate-600">${escapeHtml(report.user)}</td>
        <td class="px-3 py-3 text-slate-600">${escapeHtml(report.reason)}</td>
        <td class="px-3 py-3"><span class="rounded-full px-2.5 py-1 text-[10px] font-extrabold ${tone}">${escapeHtml(label)}</span></td>
        <td class="px-3 py-3">${actions}</td>
      </tr>
    `;
  }).join('');
}

function navBadge(value, danger = false) {
  const count = Number(value || 0);
  if (!count) return '';
  const tone = danger ? 'bg-rose-100 text-rose-700' : 'bg-brand-100 text-brand-700';
  return `<span class="ml-auto rounded-full ${tone} px-2 py-0.5 text-[10px] font-extrabold">${count}</span>`;
}

function sidebarMarkup(data) {
  const stats = data.dashboard?.stats || {};
  const pending = Number(stats.pending_questions || 0);
  const openReports = Number(stats.open_reports || 0);

  return `
    <aside class="h-fit min-w-0 rounded-3xl border border-brand-100 bg-white p-3 lg:sticky lg:top-24">
      <p class="px-3 py-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Menu admin</p>
      <nav class="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:pb-0" aria-label="Navigasi admin">
        ${ADMIN_SECTIONS.map(section => {
          const active = data.section === section.key;
          const badge = section.key === 'tinjauan'
            ? navBadge(pending, true)
            : section.key === 'laporan'
            ? navBadge(openReports, true)
            : '';
          return `
            <a href="${adminHref(section.key)}"
              ${active ? 'aria-current="page"' : ''}
              class="flex shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-extrabold transition ${active ? 'bg-brand-700 text-white shadow-sm' : 'text-slate-600 hover:bg-brand-50 hover:text-brand-700'}">
              <svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NAV_ICONS[section.key] || NAV_ICONS.dashboard}</svg>
              <span>${escapeHtml(section.label)}</span>
              ${badge}
            </a>
          `;
        }).join('')}
      </nav>
      <div class="mt-4 hidden rounded-2xl bg-brand-50 p-4 lg:block">
        <p class="font-display text-sm font-extrabold text-ink-900">${pending} soal menunggu</p>
        <p class="mt-1 text-[11px] leading-relaxed text-slate-600">Tinjau soal impor dan hasil AI sebelum dipakai di kuis.</p>
        <a href="${adminHref('tinjauan')}" class="mt-3 inline-flex text-[11px] font-extrabold text-brand-700">Mulai tinjau →</a>
      </div>
    </aside>
  `;
}

function dashboardMarkup(data) {
  const dashboard = data.dashboard;
  if (!dashboard) {
    return '<div class="rounded-3xl border border-brand-100 bg-white p-6 text-sm text-slate-500">Ringkasan belum tersedia. Pilih menu yang sesuai dengan izin akunmu.</div>';
  }

  const stats = dashboard.stats || {};
  const activity = dashboard.activity || {};
  const points = activity.points || [];
  const maxActivity = Math.max(1, ...points.map(point => Number(point.count) || 0));
  const bars = points.map((point, index) => {
    const height = Math.max(6, Math.round((Number(point.count || 0) / maxActivity) * 100));
    const active = index === points.length - 1;
    return `
      <div class="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
        <span class="text-[10px] font-bold text-slate-500">${Number(point.count || 0)}</span>
        <div class="w-full max-w-10 rounded-t-xl ${active ? 'bg-brand-700' : 'bg-brand-300'}" style="height:${height}%"></div>
        <span class="text-[10px] font-bold text-slate-500">${escapeHtml(point.label)}</span>
      </div>
    `;
  }).join('');

  const reports = dashboard.recent_reports?.length
    ? `<div class="overflow-x-auto">
        <table class="w-full min-w-[560px] text-left text-xs">
          <thead class="text-[10px] uppercase tracking-wide text-slate-500">
            <tr><th class="px-3 py-2">Laporan soal</th><th class="px-3 py-2">Pelapor</th><th class="px-3 py-2">Alasan</th><th class="px-3 py-2">Status</th></tr>
          </thead>
          <tbody>${dashboard.recent_reports.map(report => {
            const [label, tone] = REPORT_LABEL[report.status] || [report.status_label, 'bg-slate-100 text-slate-600'];
            return `
              <tr class="border-t border-brand-50">
                <td class="max-w-sm px-3 py-3 font-bold text-ink-900">${escapeHtml(report.question)}</td>
                <td class="px-3 py-3 text-slate-600">${escapeHtml(report.user)}</td>
                <td class="px-3 py-3 text-slate-600">${escapeHtml(report.reason)}</td>
                <td class="px-3 py-3"><span class="rounded-full px-2.5 py-1 text-[10px] font-extrabold ${tone}">${escapeHtml(label)}</span></td>
              </tr>
            `;
          }).join('')}</tbody>
        </table>
      </div>`
    : '<div class="py-8 text-center"><p class="font-display font-extrabold text-ink-900">Belum ada laporan soal</p><p class="mt-1 text-xs text-slate-500">Laporan dari siswa akan muncul di sini.</p></div>';

  return `
    <div class="space-y-5">
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <a href="${adminHref('materi')}" class="block rounded-3xl border border-brand-100 bg-brand-50 p-4 transition hover:border-brand-300 hover:shadow-card sm:p-5">
          <div class="flex items-center justify-between">
            <p class="text-xs font-bold text-slate-500">Total Materi</p>
            <span class="text-xs" aria-hidden="true">📚</span>
          </div>
          <p class="mt-2 font-display text-3xl font-extrabold leading-none text-ink-900">${Number(stats.materials || 0).toLocaleString('id-ID')}</p>
          <div class="mt-3 flex flex-wrap gap-1 text-[10px] font-bold">
            <span class="rounded-md bg-emerald-100 px-1.5 py-0.5 text-emerald-800">${Number(stats.materials_published || 0)} terbit</span>
            <span class="rounded-md bg-amber-100 px-1.5 py-0.5 text-amber-800">${Number(stats.materials_draft || 0)} draf</span>
            <span class="rounded-md bg-slate-200 px-1.5 py-0.5 text-slate-700">${Number(stats.materials_archived || 0)} arsip</span>
          </div>
        </a>

        <a href="${adminHref('tinjauan')}" class="block rounded-3xl border border-brand-100 bg-white p-4 transition hover:border-brand-300 hover:shadow-card sm:p-5">
          <div class="flex items-center justify-between">
            <p class="text-xs font-bold text-slate-500">Total Soal</p>
            <span class="text-xs" aria-hidden="true">❓</span>
          </div>
          <p class="mt-2 font-display text-3xl font-extrabold leading-none text-ink-900">${Number(stats.questions || 0).toLocaleString('id-ID')}</p>
          <p class="mt-3 text-[10px] font-bold text-brand-700">${Number(stats.reviewed_percent || 0)}% siap dipakai di kuis</p>
        </a>

        <a href="${adminHref('tinjauan')}" class="block rounded-3xl border border-brand-100 bg-amber-50 p-4 transition hover:border-brand-300 hover:shadow-card sm:p-5">
          <div class="flex items-center justify-between">
            <p class="text-xs font-bold text-amber-800">Perlu Tinjauan</p>
            <span class="text-xs" aria-hidden="true">⏳</span>
          </div>
          <p class="mt-2 font-display text-3xl font-extrabold leading-none text-amber-900">${Number(stats.pending_questions || 0).toLocaleString('id-ID')}</p>
          <p class="mt-3 text-[10px] font-bold text-amber-700">Soal impor & AI menunggu verifikasi</p>
        </a>

        <a href="${adminHref('laporan')}" class="block rounded-3xl border border-brand-100 bg-white p-4 transition hover:border-brand-300 hover:shadow-card sm:p-5">
          <div class="flex items-center justify-between">
            <p class="text-xs font-bold text-slate-500">Laporan Terbuka</p>
            <span class="text-xs" aria-hidden="true">⚠️</span>
          </div>
          <p class="mt-2 font-display text-3xl font-extrabold leading-none text-ink-900">${Number(stats.open_reports || 0).toLocaleString('id-ID')}</p>
          <p class="mt-3 text-[10px] font-bold text-rose-600">Laporan soal dari siswa</p>
        </a>
      </div>

      <div class="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(240px,0.8fr)]">
        <section class="min-w-0 rounded-3xl border border-brand-100 bg-white p-4 sm:p-5">
          <div class="flex flex-wrap items-start justify-between gap-2 sm:gap-4">
            <div>
              <h2 class="font-display text-lg font-extrabold text-ink-900">Aktivitas kuis</h2>
              <p class="mt-1 text-xs text-slate-500">Percobaan selama enam bulan terakhir.</p>
            </div>
            <span class="shrink-0 rounded-full bg-brand-50 px-3 py-1 text-[11px] font-extrabold text-brand-700">${Number(activity.total || 0).toLocaleString('id-ID')} percobaan</span>
          </div>
          <div class="mt-5 flex h-44 items-end gap-2 border-b border-brand-100 px-1 sm:gap-3 sm:px-2">${bars || '<p class="pb-6 text-xs text-slate-500">Belum ada aktivitas kuis.</p>'}</div>
        </section>

        <section class="min-w-0 rounded-3xl border border-brand-100 bg-brand-50/70 p-4 sm:p-5">
          <h2 class="font-display text-lg font-extrabold text-ink-900">Tinjauan soal</h2>
          <p class="mt-1 text-xs text-slate-600">Persentase soal yang sudah ditinjau atau diterbitkan.</p>
          <div class="mx-auto mt-5 flex h-36 w-36 items-center justify-center rounded-full"
               style="background:conic-gradient(#6d28d9 ${Math.max(0, Math.min(100, Number(stats.reviewed_percent || 0)))}%, #ddd6fe 0)">
            <div class="flex h-28 w-28 flex-col items-center justify-center rounded-full bg-white">
              <strong class="font-display text-3xl font-extrabold text-ink-900">${Number(stats.reviewed_percent || 0)}%</strong>
              <span class="text-[10px] font-bold text-slate-500">sudah ditinjau</span>
            </div>
          </div>
          <a href="${adminHref('tinjauan')}" class="mt-5 inline-flex w-full justify-center rounded-xl bg-brand-700 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-brand-600">Tinjau soal</a>
        </section>
      </div>

      <section class="overflow-hidden rounded-3xl border border-brand-100 bg-white p-4 sm:p-5">
        <div class="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 class="font-display text-lg font-extrabold text-ink-900">Laporan soal terbaru</h2>
            <p class="mt-1 text-xs text-slate-500">Laporan siswa yang perlu diperiksa.</p>
          </div>
          <div class="flex items-center gap-2">
            <span class="rounded-full bg-brand-50 px-3 py-1 text-[11px] font-extrabold text-brand-700">${Number(stats.open_reports || 0)} terbuka</span>
            <a href="${adminHref('laporan')}" class="text-[11px] font-extrabold text-brand-700 hover:underline">Lihat semua →</a>
          </div>
        </div>
        ${reports}
      </section>
    </div>
  `;
}

function kelasOptionsForLevel(levels, levelCode, selected = '') {
  const level = (levels || []).find(item => item.code === levelCode);
  const options = level?.kelas_options || [];
  if (!options.length) return '<option value="">Pilih jenjang dulu / ikuti Markdown</option>';
  return [
    '<option value="">Ikuti Markdown / otomatis</option>',
    ...options.map(k => `<option value="${k}" ${String(k) === String(selected) ? 'selected' : ''}>Kelas ${k}</option>`)
  ].join('');
}

function materialSectionMarkup(data) {
  const selectedLevel = data.materialFormLevel || '';
  const filteredSubjects = selectedLevel
    ? (data.subjects || []).filter(s => (s.level_code || s.level) === selectedLevel)
    : (data.subjects || []);

  return `
    <div class="space-y-5">
      <form id="admin-material-form" class="space-y-3 rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
        <div>
          <h2 class="font-display text-lg font-extrabold text-ink-900">Unggah Materi</h2>
          <p class="mt-0.5 text-xs text-slate-500">Pilih jenjang, kelas, dan mata pelajaran, lalu unggah file Markdown atau tempel isinya.</p>
        </div>
        <div class="grid gap-3 sm:grid-cols-3">
          <label class="block text-xs font-extrabold text-ink-900">Jenjang
            <select id="admin-material-level" name="level" class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
              <option value="">Semua jenjang</option>
              ${(data.levels || []).map(level => `<option value="${level.code}" ${level.code === selectedLevel ? 'selected' : ''}>${escapeHtml(`${level.code} — ${level.name}`)}</option>`).join('')}
            </select>
          </label>
          <label class="block text-xs font-extrabold text-ink-900">Kelas
            <select id="admin-material-kelas" name="kelas" ${!selectedLevel ? 'disabled' : ''} class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600 disabled:bg-slate-50 disabled:text-slate-400">
              ${kelasOptionsForLevel(data.levels, selectedLevel, '')}
            </select>
          </label>
          <label class="block text-xs font-extrabold text-ink-900">Mata Pelajaran *
            <select name="subject" required class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
              ${subjectOptions(filteredSubjects, '')}
            </select>
          </label>
        </div>
        <label class="block text-xs font-extrabold text-ink-900">File Markdown (.md)
          <input type="file" name="markdown_file" accept=".md,.markdown,text/markdown,text/plain"
            class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">
        </label>
        <label class="block text-xs font-extrabold text-ink-900">Atau tempel Markdown
          <textarea id="admin-material-markdown" name="markdown" rows="7" placeholder="# Judul materi&#10;&#10;**ID Topik:** SMP-IPA-01&#10;**Kelas:** 7"
            class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-brand-600"></textarea>
        </label>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="block text-xs font-extrabold text-ink-900">Judul (opsional)
            <input type="text" name="title" maxlength="200" placeholder="Ikuti judul di Markdown"
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs outline-none focus:border-brand-600">
          </label>
          <label class="block text-xs font-extrabold text-ink-900">ID Topik (opsional)
            <input type="text" name="topic_code" maxlength="40" placeholder="SMP-IPA-01"
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs outline-none focus:border-brand-600">
          </label>
        </div>
        <label class="block text-xs font-extrabold text-ink-900">Ringkasan Materi (opsional)
          <textarea name="summary" rows="3" placeholder="Ringkasan singkat inti materi (jika kosong, otomatis diringkas dari isi materi)"
            class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600"></textarea>
        </label>
        <label class="block text-xs font-extrabold text-ink-900">Status
          <select name="status" class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
            ${optionsHtml(MATERIAL_STATUS, 'published')}
          </select>
        </label>
        <button type="submit" class="btn-primary btn-sm w-full sm:w-auto">Simpan Materi</button>
      </form>

      <section class="space-y-3">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 class="font-display text-lg font-extrabold text-ink-900">Materi per Mata Pelajaran</h2>
            <p class="mt-0.5 text-xs text-slate-500">Materi dikelompokkan dalam kartu sesuai mata pelajaran beserta jumlah materi terbit.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="rounded-full bg-brand-100/90 px-3 py-1 font-display text-[11px] font-extrabold text-brand-700">
              ${data.materialPagination?.count || data.materialGroups?.length || data.subjects.length} mata pelajaran
            </span>
            <button type="button" data-action="download-materials-csv"
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 font-display text-[11px] font-extrabold text-emerald-700 transition hover:bg-emerald-100">
              Download Semua Materi (CSV)
            </button>
          </div>
        </div>
        ${materialGroupCards(data)}
      </section>
    </div>
  `;
}

function questionFormMarkup(data) {
  const selectedLevel = data.questionFormLevel || '';
  const filteredMaterials = selectedLevel
    ? (data.materials || []).filter(m => m.level === selectedLevel)
    : (data.materials || []);
  const activeMaterial = (data.materials || []).find(m => m.id === data.materialId) || filteredMaterials[0] || null;
  const effectiveLevel = selectedLevel || activeMaterial?.level || '';
  const defaultKelas = activeMaterial?.kelas ?? '';

  return `
    <div class="space-y-4 rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 class="font-display text-lg font-extrabold text-ink-900">Buat Soal</h2>
          <p class="mt-0.5 text-xs text-slate-500">Tulis soal sendiri atau buat draf dari materi menggunakan AI.</p>
        </div>
        <div class="inline-flex w-fit rounded-full bg-brand-50 p-1" role="tablist" aria-label="Cara membuat soal">
          <button type="button" data-question-mode="manual" role="tab" aria-selected="${data.questionMode === 'manual'}" class="rounded-full px-3 py-2 text-[11px] font-extrabold ${data.questionMode === 'manual' ? 'bg-brand-700 text-white' : 'text-brand-700'}">Manual</button>
          <button type="button" data-question-mode="ai" role="tab" aria-selected="${data.questionMode === 'ai'}" class="rounded-full px-3 py-2 text-[11px] font-extrabold ${data.questionMode === 'ai' ? 'bg-brand-700 text-white' : 'text-brand-700'}">Generate AI</button>
        </div>
      </div>

      <form id="admin-question-form" class="${data.questionMode === 'manual' ? 'space-y-3' : 'hidden space-y-3'}">
        <div class="grid gap-3 sm:grid-cols-3">
          <label class="block text-xs font-extrabold text-ink-900">Jenjang
            <select id="admin-question-level" name="level" class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
              <option value="">Semua jenjang</option>
              ${(data.levels || []).map(level => `<option value="${level.code}" ${level.code === selectedLevel ? 'selected' : ''}>${escapeHtml(`${level.code} — ${level.name}`)}</option>`).join('')}
            </select>
          </label>
          <label class="block text-xs font-extrabold text-ink-900">Kelas
            <select id="admin-question-kelas" name="kelas" ${!effectiveLevel ? 'disabled' : ''} class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600 disabled:bg-slate-50 disabled:text-slate-400">
              ${kelasOptionsForLevel(data.levels, effectiveLevel, defaultKelas)}
            </select>
          </label>
          <label class="block text-xs font-extrabold text-ink-900">Materi *
            <select id="admin-question-material" name="material" required class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
              ${materialOptions(filteredMaterials, data.materialId)}
            </select>
          </label>
        </div>
        <label class="block text-xs font-extrabold text-ink-900">Tingkat Kesulitan
          <select name="difficulty" class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
            ${optionsHtml(DIFFICULTY, '')}
          </select>
        </label>
        <label class="block text-xs font-extrabold text-ink-900">Teks Soal
          <textarea name="question_text" rows="3" required placeholder="Apa satuan gaya?"
            class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600"></textarea>
        </label>
        <div class="grid gap-2 sm:grid-cols-2">
          ${OPTION_KEYS.map((key, index) => `
            <label class="block text-xs font-extrabold text-ink-900">Opsi ${key.toUpperCase()}${index < 2 ? ' *' : ''}
              <input type="text" name="option_${key}" ${index < 2 ? 'required' : ''}
                class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">
            </label>
          `).join('')}
        </div>
        <label class="block text-xs font-extrabold text-ink-900">Kunci Jawaban
          <select name="correct" class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
            ${optionsHtml(OPTION_KEYS.map(key => [key.toUpperCase(), key.toUpperCase()]), 'A')}
          </select>
        </label>
        <label class="block text-xs font-extrabold text-ink-900">Petunjuk (opsional)
          <textarea name="hint" rows="3"
            class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600"></textarea>
        </label>
        <label class="block text-xs font-extrabold text-ink-900">Pembahasan (opsional)
          <textarea name="explanation" rows="5"
            class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600"></textarea>
        </label>
        <button type="submit" class="btn-primary btn-sm w-full sm:w-auto">Simpan Soal</button>
      </form>

      <form id="admin-ai-form" class="${data.questionMode === 'ai' ? 'space-y-3' : 'hidden space-y-3'}">
        <label class="block text-xs font-extrabold text-ink-900">Materi sumber
          <select name="material" required class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
            ${materialOptions(data.materials, data.materialId)}
          </select>
        </label>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="block text-xs font-extrabold text-ink-900">Jumlah soal (maksimal 10)
            <input type="number" name="count" min="1" max="10" value="5" required class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs outline-none focus:border-brand-600">
          </label>
          <label class="block text-xs font-extrabold text-ink-900">Tingkat kesulitan
            <select name="difficulty" class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
              ${optionsHtml(DIFFICULTY, '')}
            </select>
          </label>
        </div>
        <label class="block text-xs font-extrabold text-ink-900">API key Google AI Studio (opsional)
          <input type="password" name="api_key" autocomplete="off" spellcheck="false" placeholder="Tempel API key untuk permintaan ini"
            class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs outline-none focus:border-brand-600">
        </label>
        <p class="-mt-2 text-[11px] leading-relaxed text-slate-500">Kosongkan untuk memakai API key yang dikonfigurasi di server. Key yang Anda masukkan hanya dikirim untuk proses ini dan tidak disimpan.</p>
        <button type="submit" class="btn-primary btn-sm">Generate soal dengan AI</button>
      </form>
    </div>
  `;
}

function questionSectionMarkup(data) {
  return `
    <div class="space-y-5">
      ${questionFormMarkup(data)}

      <section class="rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
        <div class="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 class="font-display text-lg font-extrabold text-ink-900">Soal Materi Terpilih</h2>
            <p class="mt-0.5 text-xs text-slate-500">Soal yang terhubung ke materi melalui ID topik.</p>
          </div>
          <span id="admin-question-count" class="w-fit rounded-full bg-brand-100/90 px-3 py-1 font-display text-[11px] font-extrabold text-brand-700">${data.materialQuestions.length} soal</span>
        </div>
        <div id="admin-question-list">${questionRows(data)}</div>
        <a href="${adminHref('tinjauan')}" class="mt-4 inline-flex text-[11px] font-extrabold text-brand-700 hover:underline">Kelola semua soal →</a>
      </section>
    </div>
  `;
}

function reviewSectionMarkup(data) {
  const levels = data.levels || [];
  const kelasOpts = levels.find(l => l.code === data.filterLevel)?.kelas_options || [];
  const hasFilter = data.filterLevel || data.filterKelas || data.filterReviewStatus;

  return `
    <section class="overflow-hidden rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
      <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 class="font-display text-lg font-extrabold text-ink-900">Tinjau dan kelola soal</h2>
          <p class="mt-1 text-xs text-slate-500">Filter, pilih soal lalu tandai ditinjau, terbitkan, atau tolak.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" data-question-action="reviewed" class="rounded-full border border-brand-200 px-3 py-2 text-[10px] font-extrabold text-brand-700 hover:bg-brand-50">Tandai ditinjau</button>
          <button type="button" data-question-action="published" class="rounded-full bg-brand-700 px-3 py-2 text-[10px] font-extrabold text-white hover:bg-brand-600">Terbitkan</button>
          <button type="button" data-question-action="rejected" class="rounded-full border border-rose-200 px-3 py-2 text-[10px] font-extrabold text-rose-700 hover:bg-rose-50">Tolak</button>
        </div>
      </div>

      <!-- Filter Bar -->
      <div class="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border border-brand-50 bg-brand-50/40 p-3">
        <label class="block min-w-28 text-[11px] font-extrabold text-ink-900">Jenjang
          <select id="admin-filter-level" class="mt-1 block w-full rounded-xl border border-brand-100 bg-white px-2.5 py-2 text-xs font-semibold outline-none focus:border-brand-600">
            <option value="">Semua jenjang</option>
            ${levels.map(level => `<option value="${level.code}" ${level.code === data.filterLevel ? 'selected' : ''}>${escapeHtml(`${level.code} — ${level.name}`)}</option>`).join('')}
          </select>
        </label>
        <label class="block min-w-24 text-[11px] font-extrabold text-ink-900">Kelas
          <select id="admin-filter-kelas" class="mt-1 block w-full rounded-xl border border-brand-100 bg-white px-2.5 py-2 text-xs font-semibold outline-none focus:border-brand-600" ${!data.filterLevel ? 'disabled' : ''}>
            <option value="">Semua kelas</option>
            ${kelasOpts.map(k => `<option value="${k}" ${String(k) === String(data.filterKelas) ? 'selected' : ''}>Kelas ${k}</option>`).join('')}
          </select>
        </label>
        <label class="block min-w-32 text-[11px] font-extrabold text-ink-900">Status
          <select id="admin-filter-review-status" class="mt-1 block w-full rounded-xl border border-brand-100 bg-white px-2.5 py-2 text-xs font-semibold outline-none focus:border-brand-600">
            <option value="">Semua status</option>
            ${REVIEW_STATUS_OPTIONS.map(([value, label]) => `<option value="${value}" ${value === data.filterReviewStatus ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')}
          </select>
        </label>
        ${hasFilter ? `<button type="button" data-action="reset-question-filter" class="mt-auto cursor-pointer rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-extrabold text-slate-600 hover:bg-slate-50" title="Reset filter">✕ Reset</button>` : ''}
      </div>

      <p class="mb-2 text-[10px] font-bold text-slate-500"><span id="admin-selected-question-count">0</span> soal dipilih · Menampilkan ${data.questions.length} dari ${Number(data.questionTotalCount || data.questions.length).toLocaleString('id-ID')} soal</p>
      <div class="overflow-x-auto">
        <table class="w-full min-w-[760px] text-left text-xs">
          <thead class="text-[10px] uppercase tracking-wide text-slate-500">
            <tr><th class="w-10 px-3 py-2"><input id="admin-select-all-questions" type="checkbox" aria-label="Pilih semua soal" class="h-4 w-4 accent-brand-700"></th><th class="px-3 py-2">Soal</th><th class="px-3 py-2">Mapel</th><th class="px-3 py-2">Status</th><th class="px-3 py-2">Aktif</th><th class="px-3 py-2 text-right">Aksi</th></tr>
          </thead>
          <tbody id="admin-question-review-list">${questionReviewRows(data)}</tbody>
        </table>
      </div>
      <div id="admin-questions-pagination">
        ${paginationMarkup(data, 'questions', 'soal')}
      </div>
    </section>
  `;
}

function formatBytes(bytes) {
  const size = Number(bytes || 0);
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function csvPreviewRowMarkup(row) {
  const hasError = row.errors.length > 0;
  const diffLabel = row.difficulty ? (DIFFICULTY_LABEL[row.difficulty] || row.difficulty) : '';
  const optionsHtmlList = row.options.length
    ? row.options.map(opt => {
        const isCorrect = opt.key === row.correct;
        const cls = isCorrect
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900 font-bold'
          : 'border-slate-200 bg-slate-50 text-slate-700';
        return `<div class="rounded-lg border px-2 py-1 text-[11px] leading-snug ${cls}"><span class="font-extrabold">${escapeHtml(opt.key)}.</span> ${escapeHtml(opt.text)}</div>`;
      }).join('')
    : '<span class="text-[11px] italic text-slate-400">Tidak ada opsi</span>';

  return `
    <tr class="border-t border-brand-50 align-top ${hasError ? 'bg-rose-50/40' : 'hover:bg-brand-50/30'}">
      <td class="px-3 py-2.5 text-[11px] font-bold text-slate-500">#${row.lineNumber}</td>
      <td class="px-3 py-2.5 min-w-[240px] max-w-[360px]">
        <p class="text-xs font-semibold text-ink-900 whitespace-pre-line break-words">${escapeHtml(row.questionText || '(Kosong)')}</p>
        ${(row.topic || diffLabel) ? `
          <div class="mt-1.5 flex flex-wrap gap-1">
            ${row.topic ? `<span class="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">${escapeHtml(row.topic)}</span>` : ''}
            ${diffLabel ? `<span class="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">${escapeHtml(diffLabel)}</span>` : ''}
          </div>
        ` : ''}
        ${row.explanation ? `<p class="mt-1 text-[10px] text-slate-500 line-clamp-2"><span class="font-bold">Pembahasan:</span> ${escapeHtml(row.explanation)}</p>` : ''}
      </td>
      <td class="px-3 py-2.5 min-w-[220px]">
        <div class="space-y-1">${optionsHtmlList}</div>
      </td>
      <td class="px-3 py-2.5">
        ${row.correct
          ? `<span class="inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold ${hasError ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-800'}">${escapeHtml(row.correct)}</span>`
          : '<span class="text-[11px] font-bold text-rose-600">-</span>'}
      </td>
      <td class="px-3 py-2.5 min-w-[170px]">
        ${hasError
          ? `<span class="inline-block rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-700">Bermasalah</span>
             <ul class="mt-1 list-disc pl-4 text-[10px] text-rose-700 space-y-0.5">${row.errors.map(err => `<li>${escapeHtml(err)}</li>`).join('')}</ul>`
          : '<span class="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-800">Valid</span>'}
      </td>
    </tr>
  `;
}

function csvPreviewInnerMarkup(data) {
  const preview = data.csvPreview;
  if (!preview) {
    return `
      <div class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-brand-200 bg-brand-50/30 px-4 py-10 text-center">
        <p class="font-display text-sm font-extrabold text-ink-900">Pratinjau Soal CSV</p>
        <p class="mt-1 max-w-md text-xs text-slate-500">Pilih file CSV di atas untuk melihat daftar soal, opsi jawaban, kunci, serta hasil validasi sebelum mengimpor.</p>
      </div>
    `;
  }

  const selectedMaterial = (data.materials || []).find(m => m.id === Number(data.materialId));
  const materialLabel = selectedMaterial
    ? `${selectedMaterial.level} • ${selectedMaterial.subject_name || selectedMaterial.mapel || ''} • ${selectedMaterial.title}`
    : 'Belum ada materi dipilih';

  let bannerHtml = '';
  if (preview.globalErrors.length) {
    bannerHtml = `
      <div class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
        <p class="font-extrabold">File CSV tidak dapat diimpor:</p>
        <ul class="mt-1 list-disc pl-4 space-y-0.5">${preview.globalErrors.map(e => `<li>${escapeHtml(e)}</li>`).join('')}</ul>
      </div>
    `;
  } else if (preview.errorCount > 0) {
    bannerHtml = `
      <div class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
        Ditemukan <span class="font-extrabold">${preview.errorCount}</span> baris bermasalah. Perbaiki file CSV sebelum mengimpor, karena semua baris harus valid.
      </div>
    `;
  } else if (preview.rows.length > 0) {
    bannerHtml = `
      <div class="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
        Semua <span class="font-extrabold">${preview.validCount}</span> soal valid dan siap diimpor. Klik tombol <span class="font-extrabold">Impor CSV</span> untuk menyimpan.
      </div>
    `;
  }

  return `
    <div class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="font-display text-base font-extrabold text-ink-900">Pratinjau Soal CSV</h3>
          <p class="mt-0.5 text-[11px] text-slate-500">
            <span class="font-bold text-ink-900">${escapeHtml(preview.fileName)}</span> (${formatBytes(preview.fileSize)}) · Materi: <span class="font-semibold">${escapeHtml(materialLabel)}</span>
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
          <span class="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">${preview.rows.length} baris</span>
          <span class="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800">${preview.validCount} valid</span>
          ${preview.errorCount > 0 ? `<span class="rounded-full bg-rose-100 px-2.5 py-1 text-rose-700">${preview.errorCount} bermasalah</span>` : ''}
        </div>
      </div>
      ${bannerHtml}
      ${preview.rows.length ? `
        <div class="max-h-[460px] overflow-auto rounded-2xl border border-brand-100">
          <table class="w-full min-w-[740px] text-left text-xs">
            <thead class="sticky top-0 z-10 bg-brand-50/95 text-[10px] uppercase tracking-wide text-slate-600 backdrop-blur-xs">
              <tr>
                <th class="px-3 py-2.5">Baris</th>
                <th class="px-3 py-2.5">Soal</th>
                <th class="px-3 py-2.5">Opsi Jawaban</th>
                <th class="px-3 py-2.5">Kunci</th>
                <th class="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody>${preview.rows.map(csvPreviewRowMarkup).join('')}</tbody>
          </table>
        </div>
      ` : ''}
    </div>
  `;
}

function importSectionMarkup(data) {
  return `
    <div class="space-y-5">
      <form id="admin-csv-form" class="space-y-3 rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
        <div>
          <h2 class="font-display text-lg font-extrabold text-ink-900">Impor Soal Massal (CSV)</h2>
          <p class="mt-0.5 text-xs text-slate-500">Semua baris divalidasi; jika ada satu yang salah, tidak ada soal yang disimpan.</p>
        </div>
        <label class="block text-xs font-extrabold text-ink-900">Materi tujuan
          <select id="admin-csv-material" name="material" required class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
            ${materialOptions(data.materials, data.materialId)}
          </select>
        </label>
        <div class="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label class="block flex-1 text-xs font-extrabold text-ink-900">File CSV
            <input type="file" name="csv_file" accept=".csv,text/csv" required
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">
          </label>
          <label class="block text-xs font-extrabold text-ink-900">Status Soal
            <select name="review_status" class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600 sm:w-56">
              ${optionsHtml(QUESTION_STATUS, 'reviewed')}
            </select>
          </label>
          <button type="submit" class="btn-primary btn-sm shrink-0">Impor CSV</button>
          <button type="button" data-action="csv-template"
            class="shrink-0 cursor-pointer rounded-2xl border border-brand-200 px-4 py-2.5 font-display text-xs font-extrabold text-brand-700 transition hover:bg-brand-50">
            Unduh Template
          </button>
        </div>
        <div class="rounded-2xl border border-brand-100 bg-brand-50/60 p-4 text-[11px] leading-relaxed text-slate-600">
          <p class="font-extrabold text-ink-900">Tips impor</p>
          <p class="mt-1">Kolom wajib: <span class="font-bold">question_text, option_a, option_b, correct</span>. Kolom jenjang, mapel, kelas, topic_code, dan topic akan diisi otomatis dari materi tujuan.</p>
          <p class="mt-1">Unduh template untuk melihat contoh format lengkap sebelum mengunggah.</p>
        </div>
      </form>
      <section id="admin-csv-preview" class="overflow-hidden rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
        ${csvPreviewInnerMarkup(data)}
      </section>
    </div>
  `;
}

function materialCsvPreviewRowMarkup(row) {
  const hasErrors = row.errors.length > 0;
  const rowBg = hasErrors ? 'bg-rose-50/70' : 'hover:bg-brand-50/20';
  const snippet = row.summary || row.content || '';
  const shortSnippet = snippet.length > 100 ? `${snippet.slice(0, 100)}…` : snippet;

  return `
    <tr class="border-t border-brand-50 align-top ${rowBg}">
      <td class="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] font-bold text-slate-500">#${row.lineNumber}</td>
      <td class="min-w-[200px] px-3 py-2.5">
        <p class="font-semibold text-ink-900">${escapeHtml(row.title || '—')}</p>
        ${row.topic ? `<p class="mt-0.5 text-[11px] text-slate-500">${escapeHtml(row.topic)}</p>` : ''}
        ${row.topicCode ? `<p class="mt-0.5 font-mono text-[10px] text-slate-400">${escapeHtml(row.topicCode)}</p>` : ''}
      </td>
      <td class="whitespace-nowrap px-3 py-2.5 text-xs text-slate-700">
        <span class="font-extrabold text-brand-700">${escapeHtml(row.jenjang || '—')}</span>
        <span class="text-slate-400"> · </span>
        <span>${escapeHtml(row.subject || '—')}</span>
      </td>
      <td class="whitespace-nowrap px-3 py-2.5 text-xs text-slate-600">${row.kelas ? `Kelas ${escapeHtml(row.kelas)}` : '—'}</td>
      <td class="whitespace-nowrap px-3 py-2.5">${materialBadge(row.status || 'published')}</td>
      <td class="min-w-[200px] px-3 py-2.5 text-[11px] text-slate-600">${escapeHtml(shortSnippet || '—')}</td>
      <td class="min-w-[170px] px-3 py-2.5">
        ${hasErrors
          ? `<ul class="space-y-0.5 text-[11px] font-semibold text-rose-700">${row.errors.map(err => `<li>• ${escapeHtml(err)}</li>`).join('')}</ul>`
          : '<span class="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-800">Valid</span>'}
      </td>
    </tr>
  `;
}

function materialCsvPreviewInnerMarkup(data) {
  const preview = data.materialCsvPreview;
  if (!preview) {
    return `
      <div class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-brand-200 bg-brand-50/30 px-4 py-10 text-center">
        <p class="font-display text-sm font-extrabold text-ink-900">Pratinjau Materi CSV</p>
        <p class="mt-1 max-w-md text-xs text-slate-500">Pilih file CSV di atas untuk melihat daftar judul materi, jenjang, mata pelajaran, status, serta hasil validasi sebelum mengimpor.</p>
      </div>
    `;
  }

  let bannerHtml = '';
  if (preview.globalErrors.length) {
    bannerHtml = `
      <div class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
        <p class="font-extrabold">File CSV tidak dapat diimpor:</p>
        <ul class="mt-1 list-disc pl-4 space-y-0.5">${preview.globalErrors.map(e => `<li>${escapeHtml(e)}</li>`).join('')}</ul>
      </div>
    `;
  } else if (preview.errorCount > 0) {
    bannerHtml = `
      <div class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
        Ditemukan <span class="font-extrabold">${preview.errorCount}</span> baris bermasalah. Perbaiki file CSV sebelum mengimpor, karena semua baris harus valid.
      </div>
    `;
  } else if (preview.rows.length > 0) {
    bannerHtml = `
      <div class="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
        Semua <span class="font-extrabold">${preview.validCount}</span> materi valid dan siap diimpor. Klik tombol <span class="font-extrabold">Impor CSV</span> untuk menyimpan.
      </div>
    `;
  }

  return `
    <div class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="font-display text-base font-extrabold text-ink-900">Pratinjau Materi CSV</h3>
          <p class="mt-0.5 text-[11px] text-slate-500">
            <span class="font-bold text-ink-900">${escapeHtml(preview.fileName)}</span> (${formatBytes(preview.fileSize)})
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
          <span class="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">${preview.rows.length} baris</span>
          <span class="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800">${preview.validCount} valid</span>
          ${preview.errorCount > 0 ? `<span class="rounded-full bg-rose-100 px-2.5 py-1 text-rose-700">${preview.errorCount} bermasalah</span>` : ''}
        </div>
      </div>
      ${bannerHtml}
      ${preview.rows.length ? `
        <div class="max-h-[460px] overflow-auto rounded-2xl border border-brand-100">
          <table class="w-full min-w-[760px] text-left text-xs">
            <thead class="sticky top-0 z-10 bg-brand-50/95 text-[10px] uppercase tracking-wide text-slate-600 backdrop-blur-xs">
              <tr>
                <th class="px-3 py-2.5">Baris</th>
                <th class="px-3 py-2.5">Judul & Topik</th>
                <th class="px-3 py-2.5">Jenjang / Mapel</th>
                <th class="px-3 py-2.5">Kelas</th>
                <th class="px-3 py-2.5">Status</th>
                <th class="px-3 py-2.5">Ringkasan / Konten</th>
                <th class="px-3 py-2.5">Validasi</th>
              </tr>
            </thead>
            <tbody>${preview.rows.map(materialCsvPreviewRowMarkup).join('')}</tbody>
          </table>
        </div>
      ` : ''}
    </div>
  `;
}

function importMaterialSectionMarkup(data) {
  return `
    <div class="space-y-5">
      <form id="admin-material-csv-form" class="space-y-3 rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
        <div>
          <h2 class="font-display text-lg font-extrabold text-ink-900">Impor Materi Massal (CSV)</h2>
          <p class="mt-0.5 text-xs text-slate-500">Semua baris divalidasi terlebih dahulu; jika ada satu baris yang salah, tidak ada materi yang disimpan.</p>
        </div>
        <div class="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label class="block flex-1 text-xs font-extrabold text-ink-900">File CSV
            <input type="file" name="csv_file" accept=".csv,text/csv" required
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">
          </label>
          <button type="submit" class="btn-primary btn-sm shrink-0">Impor CSV</button>
          <button type="button" data-action="material-csv-template"
            class="shrink-0 cursor-pointer rounded-2xl border border-brand-200 px-4 py-2.5 font-display text-xs font-extrabold text-brand-700 transition hover:bg-brand-50">
            Unduh Template
          </button>
        </div>
        <div class="rounded-2xl border border-brand-100 bg-brand-50/60 p-4 text-[11px] leading-relaxed text-slate-600">
          <p class="font-extrabold text-ink-900">Tips impor</p>
          <p class="mt-1">Kolom wajib: <span class="font-bold">title, jenjang, subject, content</span>. Kolom opsional: <span class="font-bold">kelas, topic, topic_code, status, summary</span>.</p>
          <p class="mt-1">Nilai <span class="font-bold">status</span> yang diterima: <span class="font-mono">published</span>, <span class="font-mono">draft</span>, atau <span class="font-mono">archived</span> (default: <span class="font-mono">published</span>). Unduh template untuk melihat contoh format lengkap.</p>
        </div>
      </form>
      <section id="admin-material-csv-preview" class="overflow-hidden rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
        ${materialCsvPreviewInnerMarkup(data)}
      </section>
    </div>
  `;
}

function reportSectionMarkup(data) {
  return `
    <section class="overflow-hidden rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
      <div class="mb-3">
        <h2 class="font-display text-lg font-extrabold text-ink-900">Laporan soal</h2>
        <p class="mt-1 text-xs text-slate-500">Tinjau laporan dan selesaikan tindak lanjutnya.</p>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full min-w-[760px] text-left text-xs">
          <thead class="text-[10px] uppercase tracking-wide text-slate-500">
            <tr><th class="px-3 py-2">Soal dan catatan</th><th class="px-3 py-2">Pelapor</th><th class="px-3 py-2">Alasan</th><th class="px-3 py-2">Status</th><th class="px-3 py-2">Aksi</th></tr>
          </thead>
          <tbody id="admin-report-list">${reportRows(data.reports)}</tbody>
        </table>
      </div>
    </section>
  `;
}

function subjectSectionMarkup(data) {
  return `
    <div class="space-y-5">
      <form id="admin-subject-form" class="space-y-3 rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
        <div>
          <h2 class="font-display text-lg font-extrabold text-ink-900">Tambah Mata Pelajaran</h2>
          <p class="mt-0.5 text-xs text-slate-500">Mapel baru langsung tampil di halaman Quest siswa pada jenjang yang dipilih.</p>
        </div>
        <div class="grid gap-3 sm:grid-cols-3">
          <label class="block text-xs font-extrabold text-ink-900">Jenjang *
            <select name="level" required class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
              ${levelOptions(data.levels, '')}
            </select>
          </label>
          <label class="block text-xs font-extrabold text-ink-900">Nama Mapel *
            <input type="text" name="name" required maxlength="80" placeholder="Contoh: Matematika"
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs outline-none focus:border-brand-600">
          </label>
          <label class="block text-xs font-extrabold text-ink-900">Ikon (opsional)
            <input type="text" name="icon" maxlength="40" placeholder="📚"
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs outline-none focus:border-brand-600">
          </label>
        </div>
        <button type="submit" class="btn-primary btn-sm w-full sm:w-auto">Simpan Mapel</button>
      </form>

      <section class="overflow-hidden rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
        <div class="mb-3">
          <h2 class="font-display text-lg font-extrabold text-ink-900">Mata Pelajaran</h2>
          <p class="mt-1 text-xs text-slate-500">Mapel yang tersedia untuk jenjang siswa.</p>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full min-w-[520px] text-left text-xs">
            <thead class="text-[10px] uppercase tracking-wide text-slate-500"><tr><th class="px-3 py-2">Mapel</th><th class="px-3 py-2">Jenjang</th><th class="px-3 py-2">Materi terbit</th><th class="px-3 py-2 text-right">Aksi</th></tr></thead>
            <tbody>${subjectRows(data.subjects)}</tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}

function studentSectionMarkup(data) {
  return `
    <section class="overflow-hidden rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
      <div class="mb-3">
        <h2 class="font-display text-lg font-extrabold text-ink-900">Data Siswa</h2>
        <p class="mt-1 text-xs text-slate-500">Ringkasan jenjang, kelas, XP, dan rank siswa.</p>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full min-w-[620px] text-left text-xs">
          <thead class="text-[10px] uppercase tracking-wide text-slate-500"><tr><th class="px-3 py-2">Siswa</th><th class="px-3 py-2">Jenjang</th><th class="px-3 py-2">Kelas</th><th class="px-3 py-2">XP</th><th class="px-3 py-2">Rank</th></tr></thead>
          <tbody>${studentRows(data.students)}</tbody>
        </table>
      </div>
    </section>
  `;
}

function historySectionMarkup(data) {
  return `
    <section class="overflow-hidden rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
      <div class="mb-3">
        <h2 class="font-display text-lg font-extrabold text-ink-900">Riwayat Kuis</h2>
        <p class="mt-1 text-xs text-slate-500">Percobaan terbaru, skor, status, dan durasi.</p>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full min-w-[720px] text-left text-xs">
          <thead class="text-[10px] uppercase tracking-wide text-slate-500"><tr><th class="px-3 py-2">Siswa</th><th class="px-3 py-2">Materi</th><th class="px-3 py-2">Skor</th><th class="px-3 py-2">Status</th><th class="px-3 py-2">Durasi</th><th class="px-3 py-2">Tanggal</th></tr></thead>
          <tbody>${quizHistoryRows(data.quizHistory)}</tbody>
        </table>
      </div>
    </section>
  `;
}

function sectionMarkup(data) {
  if (data.loading) {
    return `<div class="rounded-3xl border border-brand-100 bg-white p-8 text-center text-xs font-semibold text-slate-500">Memuat ${escapeHtml(sectionMeta(data.section).label.toLowerCase())}...</div>`;
  }
  switch (data.section) {
    case 'materi':
      return materialSectionMarkup(data);
    case 'buat-soal':
      return questionSectionMarkup(data);
    case 'tinjauan':
      return reviewSectionMarkup(data);
    case 'impor-materi':
      return importMaterialSectionMarkup(data);
    case 'impor':
      return importSectionMarkup(data);
    case 'laporan':
      return reportSectionMarkup(data);
    case 'mapel':
      return subjectSectionMarkup(data);
    case 'siswa':
      return studentSectionMarkup(data);
    case 'riwayat':
      return historySectionMarkup(data);
    case 'dashboard':
    default:
      return dashboardMarkup(data);
  }
}

function headerMarkup(data) {
  const meta = sectionMeta(data.section);
  const isDashboard = data.section === 'dashboard';
  return `
    <header class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <span class="font-display text-xs font-extrabold uppercase tracking-wider text-brand-700">EduQuest · Area Staf</span>
        <h1 class="mt-1 font-display text-2xl font-extrabold text-ink-900 sm:text-4xl">${escapeHtml(meta.title)}</h1>
        <p class="mt-1 text-xs text-slate-600 sm:text-sm">${escapeHtml(meta.subtitle)}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        ${isDashboard ? `
          <a href="${adminHref('materi')}" class="btn-outline w-auto px-4 py-2 text-xs">Tambah materi</a>
          <a href="${adminHref('buat-soal')}" class="btn-primary btn-sm">Buat soal</a>
        ` : `
          <a href="${adminHref('dashboard')}" class="btn-outline w-auto px-4 py-2 text-xs">← Dashboard</a>
        `}
      </div>
    </header>
  `;
}

function editSubjectModalMarkup(data) {
  const subject = data.editingSubject;
  if (!subject) return '';
  return `
    <div class="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink-950/60 p-4 backdrop-blur-xs">
      <div class="relative my-auto max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-brand-100 bg-white p-6 shadow-2xl">
        <div class="flex items-center justify-between border-b border-brand-100 pb-3">
          <div>
            <h3 class="font-display text-lg font-extrabold text-ink-900">Edit Mapel</h3>
            <p class="text-xs text-slate-500">Ubah jenjang, nama, atau ikon mapel ini.</p>
          </div>
          <button type="button" data-action="close-modal" aria-label="Tutup" class="cursor-pointer rounded-xl p-2 text-slate-400 hover:bg-brand-50 hover:text-brand-700">✕</button>
        </div>
        <form id="admin-edit-subject-form" class="mt-4 space-y-3">
          <label class="block text-xs font-extrabold text-ink-900">Jenjang *
            <select name="level" required class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-brand-600">
              ${levelOptions(data.levels, subject.level)}
            </select>
          </label>
          <label class="block text-xs font-extrabold text-ink-900">Nama Mapel *
            <input type="text" name="name" value="${escapeHtml(subject.name || '')}" required maxlength="80"
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">
          </label>
          <label class="block text-xs font-extrabold text-ink-900">Ikon
            <input type="text" name="icon" value="${escapeHtml(subject.icon || '')}" maxlength="40" placeholder="📚"
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">
          </label>
          <div class="flex items-center justify-end gap-2 border-t border-brand-50 pt-3">
            <button type="button" data-action="close-modal" class="cursor-pointer rounded-2xl border border-slate-200 px-4 py-2 text-xs font-extrabold text-slate-600 hover:bg-slate-50">Batal</button>
            <button type="submit" class="btn-primary btn-sm">Simpan Perubahan</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function editMaterialModalMarkup(data) {
  const m = data.editingMaterial;
  if (!m) return '';
  return `
    <div class="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink-950/60 p-4 backdrop-blur-xs">
      <div class="relative my-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-brand-100 bg-white p-6 shadow-2xl">
        <div class="flex items-center justify-between border-b border-brand-100 pb-3">
          <div>
            <h3 class="font-display text-lg font-extrabold text-ink-900">Edit Materi</h3>
            <p class="text-xs text-slate-500">Perbarui rincian, status, atau konten materi pembelajaran.</p>
          </div>
          <button type="button" data-action="close-modal" aria-label="Tutup" class="cursor-pointer rounded-xl p-2 text-slate-400 hover:bg-brand-50 hover:text-brand-700">✕</button>
        </div>
        <form id="admin-edit-material-form" class="mt-4 space-y-3">
          <label class="block text-xs font-extrabold text-ink-900">Judul Materi *
            <input type="text" name="title" value="${escapeHtml(m.title || '')}" required maxlength="200"
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">
          </label>
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="block text-xs font-extrabold text-ink-900">Mata Pelajaran *
              <select name="subject" required class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-brand-600">
                ${subjectOptions(data.subjects, m.subject_id || m.subject)}
              </select>
            </label>
            <label class="block text-xs font-extrabold text-ink-900">Status
              <select name="status" class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-brand-600">
                ${optionsHtml(MATERIAL_STATUS, m.status)}
              </select>
            </label>
          </div>
          <div class="grid gap-3 sm:grid-cols-3">
            <label class="block text-xs font-extrabold text-ink-900">Kelas (1-12)
              <input type="number" name="kelas" min="1" max="12" value="${m.kelas ?? ''}" placeholder="Contoh: 7"
                class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">
            </label>
            <label class="block text-xs font-extrabold text-ink-900">Kode Topik
              <input type="text" name="topic_code" value="${escapeHtml(m.topic_code || '')}" maxlength="40" placeholder="SMP-IPA-01"
                class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-brand-600">
            </label>
            <label class="block text-xs font-extrabold text-ink-900">Topik
              <input type="text" name="topic" value="${escapeHtml(m.topic || '')}" maxlength="160" placeholder="Topik materi"
                class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">
            </label>
          </div>
          <label class="block text-xs font-extrabold text-ink-900">Ringkasan (opsional)
            <textarea name="summary" rows="2" placeholder="Ringkasan materi..."
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">${escapeHtml(m.summary || '')}</textarea>
          </label>
          <label class="block text-xs font-extrabold text-ink-900">Konten Markdown
            <textarea name="content" rows="8" placeholder="Konten materi dalam format markdown..."
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-brand-600">${escapeHtml(m.content || '')}</textarea>
          </label>
          <div class="flex items-center justify-end gap-2 border-t border-brand-50 pt-3">
            <button type="button" data-action="close-modal" class="cursor-pointer rounded-2xl border border-slate-200 px-4 py-2 text-xs font-extrabold text-slate-600 hover:bg-slate-50">Batal</button>
            <button type="submit" class="btn-primary btn-sm">Simpan Perubahan</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function editQuestionModalMarkup(data) {
  const q = data.editingQuestion;
  if (!q) return '';
  const optionsMap = {};
  if (Array.isArray(q.options)) {
    q.options.forEach(opt => {
      if (opt.key) optionsMap[opt.key.toLowerCase()] = opt.text || '';
    });
  }
  return `
    <div class="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink-950/60 p-4 backdrop-blur-xs">
      <div class="relative my-auto max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-brand-100 bg-white p-6 shadow-2xl">
        <div class="flex items-center justify-between border-b border-brand-100 pb-3">
          <div>
            <h3 class="font-display text-lg font-extrabold text-ink-900">Edit Soal #${q.id}</h3>
            <p class="text-xs text-slate-500">Perbarui teks soal, opsi jawaban, tingkat kesulitan, atau status.</p>
          </div>
          <button type="button" data-action="close-modal" aria-label="Tutup" class="cursor-pointer rounded-xl p-2 text-slate-400 hover:bg-brand-50 hover:text-brand-700">✕</button>
        </div>
        <form id="admin-edit-question-form" class="mt-4 space-y-3">
          <label class="block text-xs font-extrabold text-ink-900">Teks Soal *
            <textarea name="question_text" rows="3" required
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">${escapeHtml(q.question_text || '')}</textarea>
          </label>
          <div class="grid gap-2 sm:grid-cols-2">
            ${OPTION_KEYS.map((key, index) => `
              <label class="block text-xs font-extrabold text-ink-900">Opsi ${key.toUpperCase()}${index < 2 ? ' *' : ''}
                <input type="text" name="option_${key}" value="${escapeHtml(optionsMap[key] || q[`option_${key}`] || '')}" ${index < 2 ? 'required' : ''}
                  class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">
              </label>
            `).join('')}
          </div>
          <div class="grid gap-3 sm:grid-cols-3">
            <label class="block text-xs font-extrabold text-ink-900">Kunci Jawaban
              <select name="correct" class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-brand-600">
                ${optionsHtml(OPTION_KEYS.map(k => [k.toUpperCase(), k.toUpperCase()]), q.correct_option || q.correct || 'A')}
              </select>
            </label>
            <label class="block text-xs font-extrabold text-ink-900">Tingkat Kesulitan
              <select name="difficulty" class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-brand-600">
                ${optionsHtml(DIFFICULTY, q.difficulty ?? '')}
              </select>
            </label>
            <label class="block text-xs font-extrabold text-ink-900">Status Review
              <select name="review_status" class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-brand-600">
                ${optionsHtml(REVIEW_STATUS_OPTIONS, q.review_status || 'reviewed')}
              </select>
            </label>
          </div>
          <label class="flex items-center gap-2 text-xs font-extrabold text-ink-900">
            <input type="checkbox" name="is_active" ${q.is_active !== false ? 'checked' : ''} class="h-4 w-4 accent-brand-700">
            <span>Soal aktif (dapat dipilih untuk kuis)</span>
          </label>
          <label class="block text-xs font-extrabold text-ink-900">Petunjuk (opsional)
            <textarea name="hint" rows="3"
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">${escapeHtml(q.hint || '')}</textarea>
          </label>
          <label class="block text-xs font-extrabold text-ink-900">Pembahasan (opsional)
            <textarea name="explanation" rows="6"
              class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2 text-xs outline-none focus:border-brand-600">${escapeHtml(q.explanation || '')}</textarea>
          </label>
          <div class="flex items-center justify-end gap-2 border-t border-brand-50 pt-3">
            <button type="button" data-action="close-modal" class="cursor-pointer rounded-2xl border border-slate-200 px-4 py-2 text-xs font-extrabold text-slate-600 hover:bg-slate-50">Batal</button>
            <button type="submit" class="btn-primary btn-sm">Simpan Perubahan</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export class AdminView {
  constructor(root) {
    this.root = root;
  }

  render(data) {
    if (!this.root) return;
    this.root.innerHTML = `
      <div class="space-y-5">
        ${headerMarkup(data)}
        <div id="admin-status" aria-live="polite">${statusBanner(data)}</div>
        <div class="grid grid-cols-1 gap-5 lg:grid-cols-[210px_minmax(0,1fr)]">
          ${sidebarMarkup(data)}
          <div class="min-w-0">
            <div id="admin-section-body">${sectionMarkup(data)}</div>
          </div>
        </div>
        ${editSubjectModalMarkup(data)}
        ${editMaterialModalMarkup(data)}
        ${editQuestionModalMarkup(data)}
      </div>
    `;
  }

  setQuestionMode(mode) {
    const manual = this.root?.querySelector('#admin-question-form');
    const ai = this.root?.querySelector('#admin-ai-form');
    if (manual) manual.classList.toggle('hidden', mode !== 'manual');
    if (ai) ai.classList.toggle('hidden', mode !== 'ai');
    this.root?.querySelectorAll('[data-question-mode]').forEach(button => {
      const active = button.dataset.questionMode === mode;
      button.setAttribute('aria-selected', String(active));
      button.classList.toggle('bg-brand-700', active);
      button.classList.toggle('text-white', active);
    });
  }

  /** Perbarui banner status tanpa menimpa isi formulir. */
  renderStatus(data) {
    const box = this.root?.querySelector('#admin-status');
    if (box) box.innerHTML = statusBanner(data);
  }

  /** Perbarui daftar soal tanpa menimpa isi formulir. */
  renderQuestions(data) {
    const list = this.root?.querySelector('#admin-question-list');
    if (list) list.innerHTML = questionRows(data);
    const count = this.root?.querySelector('#admin-question-count');
    if (count) count.textContent = `${data.materialQuestions.length} soal`;
  }

  renderQuestionReviewList(data) {
    const list = this.root?.querySelector('#admin-question-review-list');
    if (list) list.innerHTML = questionReviewRows(data);
    this.updateSelectedQuestions(data.selectedQuestionIds.length);
  }

  updateSelectedQuestions(count) {
    const label = this.root?.querySelector('#admin-selected-question-count');
    if (label) label.textContent = String(count);
  }

  setMarkdown(text) {
    const field = this.root?.querySelector('#admin-material-markdown');
    if (field) field.value = text;
  }

  /** Perbarui pratinjau CSV tanpa mereset input file. */
  renderCsvPreview(data) {
    const box = this.root?.querySelector('#admin-csv-preview');
    if (box) box.innerHTML = csvPreviewInnerMarkup(data);
  }

  /** Perbarui pratinjau CSV materi tanpa mereset input file. */
  renderMaterialCsvPreview(data) {
    const box = this.root?.querySelector('#admin-material-csv-preview');
    if (box) box.innerHTML = materialCsvPreviewInnerMarkup(data);
  }

  /** Perbarui opsi kelas & mapel pada form materi tanpa mereset isi form. */
  updateMaterialFormOptions(data) {
    const selectedLevel = data.materialFormLevel || '';
    const filteredSubjects = selectedLevel
      ? (data.subjects || []).filter(s => (s.level_code || s.level) === selectedLevel)
      : (data.subjects || []);

    const kelasSelect = this.root?.querySelector('#admin-material-kelas');
    if (kelasSelect) {
      kelasSelect.disabled = !selectedLevel;
      kelasSelect.innerHTML = kelasOptionsForLevel(data.levels, selectedLevel, '');
    }
    const subjectSelect = this.root?.querySelector('#admin-material-form select[name="subject"]');
    if (subjectSelect) {
      subjectSelect.innerHTML = subjectOptions(filteredSubjects, '');
    }
  }

  /** Perbarui opsi kelas & materi pada form buat soal tanpa mereset isi form. */
  updateQuestionFormOptions(data) {
    const selectedLevel = data.questionFormLevel || '';
    const filteredMaterials = selectedLevel
      ? (data.materials || []).filter(m => m.level === selectedLevel)
      : (data.materials || []);
    const activeMaterial = (data.materials || []).find(m => m.id === data.materialId) || filteredMaterials[0] || null;
    const effectiveLevel = selectedLevel || activeMaterial?.level || '';
    const defaultKelas = activeMaterial?.kelas ?? '';

    const kelasSelect = this.root?.querySelector('#admin-question-kelas');
    if (kelasSelect) {
      kelasSelect.disabled = !effectiveLevel;
      kelasSelect.innerHTML = kelasOptionsForLevel(data.levels, effectiveLevel, defaultKelas);
    }
    const materialSelect = this.root?.querySelector('#admin-question-material');
    if (materialSelect) {
      materialSelect.innerHTML = materialOptions(filteredMaterials, data.materialId);
    }
  }
}
