/**
 * AdminView — panel admin konten: unggah materi, buat soal, dan impor CSV.
 * Markup dirender ulang dari data controller; input hanya di-reset setelah aksi.
 */
import { escapeHtml } from '../core/dom.js';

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

function optionsHtml(pairs, selected) {
  return pairs
    .map(([value, label]) => `<option value="${value}" ${String(value) === String(selected) ? 'selected' : ''}>${escapeHtml(label)}</option>`)
    .join('');
}

function subjectOptions(subjects, selected) {
  if (!subjects.length) return '<option value="">Belum ada mapel</option>';
  return subjects
    .map(subject => `<option value="${subject.id}" ${String(subject.id) === String(selected) ? 'selected' : ''}>${escapeHtml(`${subject.level} • ${subject.name}`)}</option>`)
    .join('');
}

function materialOptions(materials, selected) {
  if (!materials.length) return '<option value="">Belum ada materi</option>';
  return materials
    .map(material => `<option value="${material.id}" ${String(material.id) === String(selected) ? 'selected' : ''}>${escapeHtml(`[${material.level}] ${material.subject} — ${material.title}`)}</option>`)
    .join('');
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
  return `<span class="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${color}">${escapeHtml(status)}</span>`;
}

function materialRows(data) {
  if (!data.materials.length) {
    return '<p class="py-6 text-center text-xs text-slate-500">Belum ada materi. Unggah materi pertama di atas.</p>';
  }
  return `
    <div class="overflow-x-auto">
      <table class="w-full text-left text-xs">
        <thead class="text-[10px] uppercase tracking-wide text-slate-500">
          <tr>
            <th class="px-3 py-2">Materi</th>
            <th class="px-3 py-2">Soal</th>
            <th class="px-3 py-2">Status</th>
            <th class="px-3 py-2"></th>
          </tr>
        </thead>
        <tbody>
          ${data.materials.map(material => `
            <tr class="border-t border-brand-50">
              <td class="px-3 py-2">
                <p class="font-extrabold text-ink-900">${escapeHtml(material.title)}</p>
                <p class="text-[11px] text-slate-500">${escapeHtml(material.subject)} • Kelas ${material.kelas ?? '-'} • ${escapeHtml(material.topic_code || 'tanpa kode topik')}</p>
              </td>
              <td class="px-3 py-2 font-extrabold text-brand-700">${material.question_count}</td>
              <td class="px-3 py-2">${materialBadge(material.status)}</td>
              <td class="px-3 py-2 text-right">
                <button type="button" data-action="pick-material" data-id="${material.id}"
                  class="cursor-pointer rounded-xl border border-brand-200 px-3 py-1 font-display text-[11px] font-extrabold text-brand-700 transition hover:bg-brand-50">
                  Buat Soal
                </button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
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
        <div class="rounded-2xl border border-brand-50 bg-brand-50/40 px-3.5 py-2.5">
          <p class="text-xs font-semibold text-ink-900">${escapeHtml(question.question_text)}</p>
          <p class="mt-1 text-[11px] text-slate-500">
            #${question.id} • ${escapeHtml(DIFFICULTY_LABEL[question.difficulty] || 'Tanpa tingkat')} • ${escapeHtml(question.review_status)}${question.is_active ? '' : ' • nonaktif'}
          </p>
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
    return '<tr><td colspan="5" class="px-4 py-8 text-center text-xs text-slate-500">Belum ada soal. Tambah soal manual atau generate dari materi.</td></tr>';
  }
  return data.questions.map(question => `
    <tr class="border-t border-brand-50">
      <td class="px-3 py-3"><input type="checkbox" value="${Number(question.id)}" data-question-select aria-label="Pilih soal ${Number(question.id)}" class="h-4 w-4 accent-brand-700"></td>
      <td class="min-w-64 px-3 py-3">
        <p class="font-bold text-ink-900">${escapeHtml(question.question_text)}</p>
        <p class="mt-1 text-[10px] text-slate-500">#${Number(question.id)} · ${escapeHtml(question.level)} · Kelas ${escapeHtml(question.kelas ?? '-')}</p>
      </td>
      <td class="px-3 py-3 text-slate-600">${escapeHtml(question.subject)}<span class="block text-[10px] text-slate-400">${escapeHtml(question.topic_code || 'Tanpa kode topik')}</span></td>
      <td class="px-3 py-3">${reviewStatus(question.review_status)}</td>
      <td class="px-3 py-3 text-center">${question.is_active ? 'Aktif' : 'Nonaktif'}</td>
    </tr>
  `).join('');
}

function subjectRows(subjects) {
  if (!subjects.length) {
    return '<tr><td colspan="3" class="px-4 py-8 text-center text-xs text-slate-500">Belum ada data mapel.</td></tr>';
  }
  return subjects.map(subject => `
    <tr class="border-t border-brand-50">
      <td class="px-3 py-3 font-bold text-ink-900">${escapeHtml(subject.icon || '📚')} ${escapeHtml(subject.name)}</td>
      <td class="px-3 py-3 text-slate-600">${escapeHtml(subject.level)}</td>
      <td class="px-3 py-3 text-slate-600">${Number(subject.material_count || 0)} materi</td>
    </tr>
  `).join('');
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

function dashboardMarkup(data) {
  const dashboard = data.dashboard;
  if (!dashboard) {
    return '<div class="rounded-3xl border border-brand-100 bg-white p-6 text-sm text-slate-500">Ringkasan admin belum dapat dimuat.</div>';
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
          <tbody>${dashboard.recent_reports.map(report => `
            <tr class="border-t border-brand-50">
              <td class="max-w-sm px-3 py-3 font-bold text-ink-900">${escapeHtml(report.question)}</td>
              <td class="px-3 py-3 text-slate-600">${escapeHtml(report.user)}</td>
              <td class="px-3 py-3 text-slate-600">${escapeHtml(report.reason)}</td>
              <td class="px-3 py-3"><span class="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-extrabold text-amber-800">${escapeHtml(report.status_label)}</span></td>
            </tr>
          `).join('')}</tbody>
        </table>
      </div>`
    : '<div class="py-8 text-center"><p class="font-display font-extrabold text-ink-900">Belum ada laporan soal</p><p class="mt-1 text-xs text-slate-500">Laporan dari siswa akan muncul di sini.</p></div>';

  return `
    <div class="space-y-5">
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        ${[
          ['Total Materi', stats.materials, 'bg-brand-50'],
          ['Total Soal', stats.questions, 'bg-white'],
          ['Perlu Tinjauan', stats.pending_questions, 'bg-amber-50'],
          ['Laporan Terbuka', stats.open_reports, 'bg-white']
        ].map(([label, value, tone]) => `
          <article class="rounded-3xl border border-brand-100 ${tone} p-4 sm:p-5">
            <p class="text-xs font-bold text-slate-500">${label}</p>
            <p class="mt-2 font-display text-3xl font-extrabold leading-none text-ink-900">${Number(value || 0).toLocaleString('id-ID')}</p>
          </article>
        `).join('')}
      </div>

      <div class="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(240px,0.8fr)]">
        <section class="rounded-3xl border border-brand-100 bg-white p-5">
          <div class="flex items-start justify-between gap-4">
            <div>
              <h2 class="font-display text-lg font-extrabold text-ink-900">Aktivitas kuis</h2>
              <p class="mt-1 text-xs text-slate-500">Percobaan selama enam bulan terakhir.</p>
            </div>
            <span class="rounded-full bg-brand-50 px-3 py-1 text-[11px] font-extrabold text-brand-700">${Number(activity.total || 0).toLocaleString('id-ID')} percobaan</span>
          </div>
          <div class="mt-5 flex h-44 items-end gap-3 border-b border-brand-100 px-2">${bars || '<p class="pb-6 text-xs text-slate-500">Belum ada aktivitas kuis.</p>'}</div>
        </section>

        <section class="rounded-3xl border border-brand-100 bg-brand-50/70 p-5">
          <h2 class="font-display text-lg font-extrabold text-ink-900">Tinjauan soal</h2>
          <p class="mt-1 text-xs text-slate-600">Persentase soal yang sudah ditinjau atau diterbitkan.</p>
          <div class="mx-auto mt-5 flex h-36 w-36 items-center justify-center rounded-full"
               style="background:conic-gradient(#6d28d9 ${Math.max(0, Math.min(100, Number(stats.reviewed_percent || 0)))}%, #ddd6fe 0)">
            <div class="flex h-28 w-28 flex-col items-center justify-center rounded-full bg-white">
              <strong class="font-display text-3xl font-extrabold text-ink-900">${Number(stats.reviewed_percent || 0)}%</strong>
              <span class="text-[10px] font-bold text-slate-500">sudah ditinjau</span>
            </div>
          </div>
          <a href="#admin-question-section" data-admin-scroll="admin-question-section" class="mt-5 inline-flex w-full justify-center rounded-xl bg-brand-700 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-brand-600">Tinjau soal</a>
        </section>
      </div>

      <section class="rounded-3xl border border-brand-100 bg-white p-5">
        <div class="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 class="font-display text-lg font-extrabold text-ink-900">Laporan soal terbaru</h2>
            <p class="mt-1 text-xs text-slate-500">Laporan siswa yang perlu diperiksa.</p>
          </div>
          <span class="rounded-full bg-brand-50 px-3 py-1 text-[11px] font-extrabold text-brand-700">${Number(stats.open_reports || 0)} terbuka</span>
        </div>
        ${reports}
      </section>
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
        <header class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span class="font-display text-xs font-extrabold uppercase tracking-wider text-brand-700">EduQuest · Area Staf</span>
            <h1 class="mt-1 font-display text-3xl font-extrabold text-ink-900 sm:text-4xl">Dashboard Admin</h1>
            <p class="mt-1 text-xs text-slate-600 sm:text-sm">Kelola materi, soal, dan tinjauan konten pembelajaran.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <a href="#admin-material-section" data-admin-scroll="admin-material-section" class="btn-outline w-auto px-4 py-2 text-xs">Tambah materi</a>
            <a href="#admin-question-section" data-admin-scroll="admin-question-section" class="btn-primary btn-sm">Buat soal</a>
          </div>
        </header>

        <div id="admin-status" aria-live="polite">${statusBanner(data)}</div>

        <div class="grid gap-5 lg:grid-cols-[190px_minmax(0,1fr)]">
          <aside class="h-fit rounded-3xl border border-brand-100 bg-white p-3 lg:sticky lg:top-24">
            <p class="px-3 py-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Menu admin</p>
            <nav class="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Navigasi admin">
              ${[
                ['Dashboard', 'admin-dashboard-section'],
                ['Materi', 'admin-material-section'],
                ['Soal', 'admin-review-section'],
                ['Mapel', 'admin-subjects-section'],
                ['Siswa', 'admin-students-section'],
                ['Riwayat kuis', 'admin-history-section'],
                ['Laporan soal', 'admin-reports-section'],
                ['Impor CSV', 'admin-csv-section'],
                ['Daftar konten', 'admin-content-section']
              ].map(([label, target], index) => `
                <a href="#${target}" data-admin-scroll="${target}" class="shrink-0 rounded-xl px-3 py-2.5 text-xs font-extrabold ${index === 0 ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-brand-50 hover:text-brand-700'}">${label}</a>
              `).join('')}
            </nav>
            <div class="mt-4 hidden rounded-2xl bg-brand-50 p-4 lg:block">
              <p class="font-display text-sm font-extrabold text-ink-900">${Number(data.dashboard?.stats?.pending_questions || 0)} soal menunggu</p>
              <p class="mt-1 text-[11px] leading-relaxed text-slate-600">Tinjau soal impor dan hasil AI sebelum dipakai di kuis.</p>
              <a href="#admin-question-section" data-admin-scroll="admin-question-section" class="mt-3 inline-flex text-[11px] font-extrabold text-brand-700">Mulai tinjau →</a>
            </div>
          </aside>

          <div class="min-w-0 space-y-5">
            <div id="admin-dashboard-section">${dashboardMarkup(data)}</div>

            <form id="admin-material-form" class="scroll-mt-24 space-y-3 rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
            <div>
              <h2 id="admin-material-section" class="scroll-mt-24 font-display text-lg font-extrabold text-ink-900">Unggah Materi</h2>
              <p class="mt-0.5 text-xs text-slate-500">Unggah file Markdown atau tempel isinya. Judul, kelas, dan ID topik dibaca otomatis dari format materi.</p>
            </div>
            <label class="block text-xs font-extrabold text-ink-900">Mata Pelajaran
              <select name="subject" required class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
                ${subjectOptions(data.subjects, '')}
              </select>
            </label>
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
            <label class="block text-xs font-extrabold text-ink-900">Status
              <select name="status" class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
                ${optionsHtml(MATERIAL_STATUS, 'published')}
              </select>
            </label>
            <button type="submit" class="btn-primary btn-sm w-full sm:w-auto">Simpan Materi</button>
          </form>

          <section id="admin-question-section" class="scroll-mt-24 space-y-4 rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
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
              <label class="block text-xs font-extrabold text-ink-900">Materi
                <select id="admin-question-material" name="material" required class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
                  ${materialOptions(data.materials, data.materialId)}
                </select>
              </label>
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
            <div class="grid gap-3 sm:grid-cols-2">
              <label class="block text-xs font-extrabold text-ink-900">Kunci Jawaban
                <select name="correct" class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-brand-600">
                  ${optionsHtml(OPTION_KEYS.map(key => [key.toUpperCase(), key.toUpperCase()]), 'A')}
                </select>
              </label>
              <label class="block text-xs font-extrabold text-ink-900">Petunjuk (opsional)
                <input type="text" name="hint"
                  class="mt-1 w-full rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-xs outline-none focus:border-brand-600">
              </label>
            </div>
            <label class="block text-xs font-extrabold text-ink-900">Pembahasan (opsional)
              <textarea name="explanation" rows="2"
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
          </section>

          <section id="admin-review-section" class="scroll-mt-24 overflow-hidden rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
            <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 class="font-display text-lg font-extrabold text-ink-900">Tinjau dan kelola soal</h2>
                <p class="mt-1 text-xs text-slate-500">Pilih soal lalu tandai ditinjau, terbitkan, atau tolak.</p>
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" data-question-action="reviewed" class="rounded-full border border-brand-200 px-3 py-2 text-[10px] font-extrabold text-brand-700 hover:bg-brand-50">Tandai ditinjau</button>
                <button type="button" data-question-action="published" class="rounded-full bg-brand-700 px-3 py-2 text-[10px] font-extrabold text-white hover:bg-brand-600">Terbitkan</button>
                <button type="button" data-question-action="rejected" class="rounded-full border border-rose-200 px-3 py-2 text-[10px] font-extrabold text-rose-700 hover:bg-rose-50">Tolak</button>
              </div>
            </div>
            <p class="mb-2 text-[10px] font-bold text-slate-500"><span id="admin-selected-question-count">0</span> soal dipilih · Maksimal 100 soal terbaru ditampilkan</p>
            <div class="overflow-x-auto">
              <table class="w-full min-w-[760px] text-left text-xs">
                <thead class="text-[10px] uppercase tracking-wide text-slate-500">
                  <tr><th class="w-10 px-3 py-2"><input id="admin-select-all-questions" type="checkbox" aria-label="Pilih semua soal" class="h-4 w-4 accent-brand-700"></th><th class="px-3 py-2">Soal</th><th class="px-3 py-2">Mapel</th><th class="px-3 py-2">Status</th><th class="px-3 py-2">Aktif</th></tr>
                </thead>
                <tbody id="admin-question-review-list">${questionReviewRows(data)}</tbody>
              </table>
            </div>
          </section>

          <form id="admin-csv-form" class="scroll-mt-24 space-y-3 rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
          <div>
            <h2 id="admin-csv-section" class="scroll-mt-24 font-display text-lg font-extrabold text-ink-900">Impor Soal Massal (CSV)</h2>
            <p class="mt-0.5 text-xs text-slate-500">Soal masuk ke materi yang dipilih pada formulir Buat Soal. Semua baris divalidasi; jika ada satu yang salah, tidak ada soal yang disimpan.</p>
          </div>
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
        </form>

        <section id="admin-reports-section" class="scroll-mt-24 overflow-hidden rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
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

        <div id="admin-content-section" class="scroll-mt-24 grid gap-5 lg:grid-cols-2">
          <section class="rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
            <div class="mb-3 flex items-center justify-between">
              <h2 class="font-display text-lg font-extrabold text-ink-900">Materi Terbaru</h2>
              <span class="rounded-full bg-brand-100/90 px-3 py-1 font-display text-[11px] font-extrabold text-brand-700">${data.materials.length} materi</span>
            </div>
            ${materialRows(data)}
          </section>

          <section class="rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
            <div class="mb-3 flex items-center justify-between">
              <h2 class="font-display text-lg font-extrabold text-ink-900">Soal Materi Terpilih</h2>
              <span id="admin-question-count" class="rounded-full bg-brand-100/90 px-3 py-1 font-display text-[11px] font-extrabold text-brand-700">${data.materialQuestions.length} soal</span>
            </div>
            <div id="admin-question-list">${questionRows(data)}</div>
          </section>
        </div>

        <section id="admin-subjects-section" class="scroll-mt-24 overflow-hidden rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
          <div class="mb-3">
            <h2 class="font-display text-lg font-extrabold text-ink-900">Mata Pelajaran</h2>
            <p class="mt-1 text-xs text-slate-500">Mapel yang tersedia untuk jenjang siswa.</p>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full min-w-[420px] text-left text-xs">
              <thead class="text-[10px] uppercase tracking-wide text-slate-500"><tr><th class="px-3 py-2">Mapel</th><th class="px-3 py-2">Jenjang</th><th class="px-3 py-2">Materi</th></tr></thead>
              <tbody>${subjectRows(data.subjects)}</tbody>
            </table>
          </div>
        </section>

        <section id="admin-students-section" class="scroll-mt-24 overflow-hidden rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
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

        <section id="admin-history-section" class="scroll-mt-24 overflow-hidden rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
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
          </div>
        </div>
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
}
