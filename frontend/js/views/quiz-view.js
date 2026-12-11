/**
 * QuizView — tampilan kuis berbasis data backend.
 * View hanya menggambar state; aturan kuis ada di QuizModel/backend.
 */
import { escapeHtml, renderMath } from '../core/dom.js';
import { formatDate, formatNumber, jenjangText, xpPercent } from '../core/format.js';
import { ASSETS } from '../assets/mascot-assets.js';
import { renderHeartsInline } from './helpers.js';

const DIFFICULTY_LABEL = {
  1: 'Dasar',
  2: 'Menengah',
  3: 'Lanjut'
};

const DIFFICULTY_MIN_RANK = {
  1: 'Bronze',
  2: 'Silver',
  3: 'Gold'
};

const QUIZ_PAGE_SIZE = 9;

const SUBJECT_EMOJI = [
  ['biologi', '🧬'], ['fisika', '⚛️'], ['kimia', '🧪'], ['ipa', '🔬'],
  ['matematika', '📐'], ['bahasa indonesia', '📖'], ['bahasa inggris', '🗣️'],
  ['ekonomi', '💹'], ['geografi', '🌍'], ['sejarah', '🏛️'], ['sosiologi', '👥'],
  ['ppkn', '🤝'], ['pancasila', '🤝'], ['informatika', '💻'], ['seni', '🎨'],
  ['pjok', '⚽'], ['ips', '🌏'], ['bahasa', '📚']
];

function subjectEmoji(name) {
  const value = String(name || '').toLowerCase();
  const found = SUBJECT_EMOJI.find(([keyword]) => value.includes(keyword));
  return found ? found[1] : '📚';
}

export class QuizView {
  constructor(root) {
    this.root = root;
  }

  render(data) {
    if (!this.root) return;
    const state = data.state || {};
    const quiz = state.quiz || {};

    if (quiz.phase === 'loading') {
      this.root.innerHTML = this.renderLoading(quiz);
      return;
    }
    if (quiz.phase === 'error') {
      this.root.innerHTML = this.renderError(quiz);
      return;
    }
    if (quiz.phase === 'summary') {
      this.root.innerHTML = this.renderSummary(state);
      renderMath(this.root);
      return;
    }
    if (quiz.phase === 'review') {
      this.root.innerHTML = this.renderReview(state);
      renderMath(this.root);
      return;
    }
    if (quiz.phase === 'question') {
      this.root.innerHTML = this.renderQuestion(state);
      renderMath(this.root);
      return;
    }
    if (quiz.phase === 'preview') {
      this.root.innerHTML = this.renderPreview(state);
      return;
    }
    this.root.innerHTML = this.renderIdle(state);
  }

  returnLabel(path) {
    if (!path) return 'Beranda';
    if (path.startsWith('/kuis')) return 'Daftar Kuis';
    if (path.startsWith('/quest/')) return 'Materi';
    if (path.startsWith('/quest')) return 'Quest';
    if (path.startsWith('/profil')) return 'Profil';
    if (path.startsWith('/ai-tutor')) return 'AI Tutor';
    return 'Beranda';
  }

  renderTopBar(state, quiz, title) {
    return `
      <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button type="button" data-action="quiz-exit"
          class="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-extrabold text-slate-600 transition hover:bg-slate-50">
          <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
          ${escapeHtml(this.returnLabel(quiz.returnPath))}
        </button>
        <div class="flex items-center gap-3">
          <span class="pill">${escapeHtml(DIFFICULTY_LABEL[quiz.difficulty] || 'Dasar')}</span>
          <span class="inline-flex items-center gap-1 rounded-full bg-white px-3 py-2 text-xs font-extrabold text-ink-900 ring-1 ring-brand-100">
            ${renderHeartsInline(Number(quiz.lives || 0), Number(quiz.maxLives || 3), 'h-4 w-4')}
            <span class="ml-1">${escapeHtml(title || '')}</span>
          </span>
        </div>
      </div>
    `;
  }

  renderLoading(quiz) {
    return `
      <div class="mx-auto flex max-w-2xl flex-col items-center justify-center rounded-3xl border border-brand-100 bg-white px-6 py-20 text-center shadow-card">
        <span class="h-12 w-12 animate-spin rounded-full border-4 border-brand-100 border-t-brand-700"></span>
        <h2 class="mt-5 font-display text-xl font-extrabold text-ink-900">Menyiapkan Kuis</h2>
        <p class="mt-2 max-w-md text-sm text-slate-500">Soal dipilih dari bank soal sesuai jenjang dan materi ${escapeHtml(quiz.material?.title || 'yang kamu pilih')}. Tunggu sebentar ya.</p>
      </div>
    `;
  }

  renderError(quiz) {
    const message = quiz.error?.message || 'Kuis belum bisa dimulai.';
    return `
      <div class="mx-auto max-w-2xl rounded-3xl border border-amber-200 bg-white p-6 text-center shadow-card sm:p-10">
        <span class="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-100 text-3xl">🧭</span>
        <h2 class="mt-5 font-display text-2xl font-extrabold text-ink-900">Kuis Belum Bisa Dimulai</h2>
        <p class="mt-3 text-sm leading-relaxed text-slate-600">${escapeHtml(message)}</p>
        ${quiz.material?.title ? `<p class="mt-2 text-xs font-bold text-slate-400">Materi: ${escapeHtml(quiz.material.title)}</p>` : ''}
        <div class="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <button type="button" data-action="quiz-retry" class="btn-primary w-full sm:w-auto">Coba Lagi</button>
          <button type="button" data-action="go" data-route="/quest" class="btn-outline w-full sm:w-auto">Kembali ke Quest</button>
        </div>
      </div>
    `;
  }

  buildQuizItems(state) {
    const materials = state.quest?.materials || [];
    const subjects = state.quest?.subjects || [];
    const subjectMap = new Map(subjects.map(item => [Number(item.id), item]));
    const progressLivesList = Array.isArray(state.progressSummary?.subject_lives)
      ? state.progressSummary.subject_lives
      : [];
    const livesMap = new Map(progressLivesList.map(entry => [Number(entry.subject_id), entry]));
    const unlockedDifficulty = Math.max(1, Number(state.user?.unlockedDifficulty || 1));

    const attemptMap = new Map();
    const rawAttempts = [
      ...(Array.isArray(state.profileQuizHistory) ? state.profileQuizHistory : []),
      ...(Array.isArray(state.progressSummary?.recent_attempts) ? state.progressSummary.recent_attempts : [])
    ];
    rawAttempts.forEach(attempt => {
      if (attempt && attempt.id) attemptMap.set(Number(attempt.id), attempt);
    });

    const submittedByMaterial = new Map();
    const inProgressByMaterial = new Map();
    const sortedAttempts = Array.from(attemptMap.values()).sort((a, b) => (
      new Date(b.submitted_at || b.started_at || 0) - new Date(a.submitted_at || a.started_at || 0)
    ));

    sortedAttempts.forEach(attempt => {
      const materialId = Number(attempt.material?.id || 0);
      if (!materialId) return;
      if (attempt.status === 'submitted' && !submittedByMaterial.has(materialId)) {
        submittedByMaterial.set(materialId, attempt);
      } else if (attempt.status === 'in_progress' && !inProgressByMaterial.has(materialId)) {
        inProgressByMaterial.set(materialId, attempt);
      }
    });

    const items = materials.map((material, index) => {
      const id = Number(material.id);
      const subjectId = Number(material.subject_id);
      const subject = subjectMap.get(subjectId) || null;
      const subjectLivesEntry = livesMap.get(subjectId) || null;
      const subjectLives = Number(subjectLivesEntry?.lives ?? subject?.lives ?? 3);
      const subjectName = material.subject || subject?.name || 'Materi';
      const submittedAttempt = submittedByMaterial.get(id) || null;
      const inProgressAttempt = inProgressByMaterial.get(id) || null;

      let status = 'locked';
      let isPerfect = false;
      if (submittedAttempt) {
        const totalQ = Number(submittedAttempt.total_questions || 0);
        const correctQ = Number(submittedAttempt.correct_count || 0);
        isPerfect = Math.round(Number(submittedAttempt.percent || 0)) >= 100
          || (totalQ > 0 && correctQ >= totalQ);
        status = isPerfect ? 'completed' : 'retry';
      } else if (material.is_completed || inProgressAttempt) {
        status = 'ready';
      }

      const priority = status === 'ready'
        ? 0
        : (status === 'retry' ? 1 : (status === 'locked' ? 2 : 3));
      const difficulty = Number(
        submittedAttempt?.target_difficulty
        || inProgressAttempt?.target_difficulty
        || unlockedDifficulty
        || 1
      );
      const difficultyLabel = DIFFICULTY_LABEL[difficulty] || 'Dasar';
      const minRank = DIFFICULTY_MIN_RANK[difficulty] || 'Bronze';
      const questionCount = Number(
        submittedAttempt?.total_questions
        || inProgressAttempt?.total_questions
        || 5
      );
      const maxXp = questionCount * 10;

      return {
        id,
        index,
        title: material.title || 'Materi',
        topic: material.topic || material.title || '',
        subjectId,
        subjectName,
        icon: subject?.icon || subjectEmoji(subjectName),
        status,
        priority,
        difficulty,
        difficultyLabel,
        minRank,
        questionCount,
        maxXp,
        isMaterialCompleted: Boolean(material.is_completed),
        isPerfect,
        lives: subjectLives,
        attempt: submittedAttempt,
        inProgress: Boolean(inProgressAttempt)
      };
    });

    // Prioritaskan yang belum selesai (siap dikerjakan & belum terbuka), pindahkan yang selesai ke bawah.
    return items.sort((a, b) => (a.priority - b.priority) || (a.index - b.index));
  }

  filterQuizItems(items, filter = {}) {
    const search = String(filter.search || '').trim().toLowerCase();
    const subjectId = String(filter.subjectId || 'all');
    const status = String(filter.status || 'all');

    return items.filter(item => {
      if (subjectId !== 'all' && String(item.subjectId) !== subjectId) return false;
      if (status !== 'all' && item.status !== status) return false;
      if (search) {
        const haystack = `${item.title} ${item.topic} ${item.subjectName}`.toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });
  }

  renderQuizCard(item) {
    const metaText = (item.status === 'completed' || item.status === 'retry') && item.attempt
      ? `${item.questionCount} soal • Skor ${Math.round(Number(item.attempt.percent || 0))}/100 • Min. rank ${item.minRank}`
      : `${item.questionCount} soal • Maks. ${item.maxXp} XP • Min. rank ${item.minRank}`;

    let statusBox = '';
    let actionButton = '';

    if (item.status === 'completed' && item.attempt) {
      const attempt = item.attempt;
      const dateText = formatDate(attempt.submitted_at || attempt.started_at);
      const correctCount = Number(attempt.correct_count || 0);
      const xpGained = Number(attempt.xp_gained || 0);
      statusBox = `
        <div class="mt-4 flex-1 rounded-2xl border border-slate-100 bg-slate-50/90 p-4">
          <p class="text-xs font-extrabold text-emerald-700">Selesai</p>
          <p class="mt-1 text-xs text-slate-600">${escapeHtml(dateText)} • ${correctCount} dari ${item.questionCount} benar</p>
          <p class="mt-0.5 text-xs text-slate-600">XP diraih: +${formatNumber(xpGained)} XP</p>
        </div>
      `;
      actionButton = `
        <button type="button" data-action="open-attempt-review" data-attempt="${Number(attempt.id)}" data-material="${item.id}"
          class="mt-4 w-full cursor-pointer rounded-2xl border-2 border-brand-700 py-2.5 font-display text-sm font-extrabold text-brand-700 transition hover:bg-brand-50">
          Lihat Pembahasan
        </button>
      `;
    } else if (item.status === 'retry' && item.attempt) {
      const attempt = item.attempt;
      const dateText = formatDate(attempt.submitted_at || attempt.started_at);
      const correctCount = Number(attempt.correct_count || 0);
      const xpGained = Number(attempt.xp_gained || 0);
      statusBox = `
        <div class="mt-4 flex-1 rounded-2xl border border-amber-100 bg-amber-50/70 p-4">
          <p class="text-xs font-extrabold text-amber-800">Perlu diulang</p>
          <p class="mt-1 text-xs text-slate-600">${escapeHtml(dateText)} • ${correctCount} dari ${item.questionCount} benar</p>
          <p class="mt-0.5 text-xs text-slate-600">XP diraih: +${formatNumber(xpGained)} XP</p>
        </div>
      `;
      if (Number(item.lives || 0) > 0) {
        actionButton = `
          <button type="button" data-action="preview-quiz" data-material="${item.id}"
            class="mt-4 w-full cursor-pointer rounded-2xl bg-brand-700 py-2.5 font-display text-sm font-extrabold text-white shadow-btn transition hover:bg-brand-600">
            Ulangi Kuis
          </button>
        `;
      } else {
        actionButton = `
          <button type="button" disabled
            class="mt-4 w-full cursor-not-allowed rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-display text-xs font-extrabold text-slate-500">
            Tunggu hingga memiliki nyawa untuk melanjutkan
          </button>
        `;
      }
    } else if (item.status === 'ready') {
      const prereqText = item.inProgress
        ? 'Sesi kuis sedang berjalan, siap dilanjutkan'
        : `Materi ${item.title} selesai`;
      statusBox = `
        <div class="mt-4 flex-1 rounded-2xl border border-brand-100/70 bg-brand-50/50 p-4">
          <p class="text-xs font-extrabold text-brand-700">Siap dikerjakan</p>
          <p class="mt-1 text-xs text-slate-500">Prasyarat:</p>
          <p class="text-xs font-semibold text-slate-700">${escapeHtml(prereqText)}</p>
        </div>
      `;
      actionButton = `
        <button type="button" data-action="preview-quiz" data-material="${item.id}"
          class="mt-4 w-full cursor-pointer rounded-2xl bg-brand-700 py-2.5 font-display text-sm font-extrabold text-white shadow-btn transition hover:bg-brand-600">
          ${item.inProgress ? 'Lanjutkan Kuis' : 'Mulai Kuis'}
        </button>
      `;
    } else {
      statusBox = `
        <div class="mt-4 flex-1 rounded-2xl border border-slate-100 bg-slate-50/90 p-4">
          <p class="flex items-center gap-1.5 text-xs font-extrabold text-ink-900">
            <svg class="h-3.5 w-3.5 text-slate-500" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
            </svg>
            Belum terbuka
          </p>
          <p class="mt-1 text-xs text-slate-600">Selesaikan ${escapeHtml(item.title)} di Quest terlebih dahulu.</p>
        </div>
      `;
      actionButton = `
        <button type="button" data-action="open-material" data-subject="${item.subjectId}" data-material="${item.id}" data-step="1"
          class="mt-4 w-full cursor-pointer rounded-2xl border-2 border-brand-700 py-2.5 font-display text-sm font-extrabold text-brand-700 transition hover:bg-brand-50">
          Lanjutkan Quest
        </button>
      `;
    }

    return `
      <article class="flex min-w-0 flex-col justify-between rounded-3xl border border-brand-100 bg-white p-4 shadow-xs transition hover:border-brand-200 sm:p-5">
        <div>
          <div class="flex items-start gap-3">
            <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-brand-100 bg-brand-50 text-xl">${escapeHtml(item.icon)}</span>
            <div class="min-w-0 flex-1">
              <h3 class="line-clamp-2 font-display text-base font-extrabold leading-snug text-ink-900">${escapeHtml(item.title)}</h3>
              <p class="mt-0.5 truncate text-xs text-slate-500">${escapeHtml(item.subjectName)} / ${escapeHtml(item.topic)}</p>
            </div>
          </div>

          <div class="mt-3.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span class="rounded-full bg-brand-100 px-2.5 py-0.5 text-[11px] font-extrabold text-brand-700">${escapeHtml(item.difficultyLabel)}</span>
            <span>${escapeHtml(metaText)}</span>
          </div>
        </div>

        ${statusBox}
        ${actionButton}
      </article>
    `;
  }

  renderQuizGridContent(items, filter) {
    const filtered = this.filterQuizItems(items, filter);
    if (filtered.length === 0) {
      return `
        <div class="col-span-full rounded-3xl border border-dashed border-brand-200 bg-white p-10 text-center">
          <p class="font-display text-base font-extrabold text-ink-900">Kuis tidak ditemukan</p>
          <p class="mt-1 text-xs text-slate-500">Ubah kata kunci pencarian, mata pelajaran, atau filter status di atas.</p>
        </div>
      `;
    }

    const totalPages = Math.ceil(filtered.length / QUIZ_PAGE_SIZE);
    const currentPage = Math.min(
      Math.max(1, Number(filter.page) || 1),
      totalPages
    );
    const firstIndex = (currentPage - 1) * QUIZ_PAGE_SIZE;
    const visibleItems = filtered.slice(firstIndex, firstIndex + QUIZ_PAGE_SIZE);
    const lastIndex = firstIndex + visibleItems.length;
    const buildPageList = (current, total) => {
      if (total <= 7) {
        return Array.from({ length: total }, (_, index) => index + 1);
      }
      const pages = [1];
      const start = Math.max(2, current - 1);
      const end = Math.min(total - 1, current + 1);
      if (start > 2) pages.push('ellipsis-start');
      for (let p = start; p <= end; p += 1) pages.push(p);
      if (end < total - 1) pages.push('ellipsis-end');
      pages.push(total);
      return pages;
    };

    const pagination = totalPages > 1
      ? `
        <nav class="col-span-full flex flex-col items-center justify-between gap-3 border-t border-brand-100 pt-4 sm:flex-row" aria-label="Paginasi daftar kuis">
          <p class="text-center text-xs font-semibold text-slate-500 sm:text-left">Menampilkan ${firstIndex + 1}–${lastIndex} dari ${filtered.length} kuis</p>
          <div class="flex flex-wrap items-center justify-center gap-1">
            <button type="button" data-action="quiz-page" data-page="${currentPage - 1}" ${currentPage <= 1 ? 'disabled' : ''}
              class="rounded-xl border border-brand-100 px-3 py-1.5 text-xs font-extrabold text-brand-700 transition hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-40">‹</button>
            ${buildPageList(currentPage, totalPages).map(page => (
              typeof page === 'number'
                ? `<button type="button" data-action="quiz-page" data-page="${page}" aria-current="${page === currentPage ? 'page' : 'false'}"
                    class="rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${page === currentPage
                      ? 'bg-brand-700 text-white'
                      : 'border border-brand-100 text-brand-700 hover:bg-brand-50'}">${page}</button>`
                : `<span class="px-1.5 py-1.5 text-xs font-bold text-slate-400" aria-hidden="true">…</span>`
            )).join('')}
            <button type="button" data-action="quiz-page" data-page="${currentPage + 1}" ${currentPage >= totalPages ? 'disabled' : ''}
              class="rounded-xl border border-brand-100 px-3 py-1.5 text-xs font-extrabold text-brand-700 transition hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-40">›</button>
          </div>
        </nav>
      `
      : `
        <p class="col-span-full pt-1 text-center text-xs font-semibold text-slate-500">Menampilkan ${firstIndex + 1}–${lastIndex} dari ${filtered.length} kuis</p>
      `;

    return `${visibleItems.map(item => this.renderQuizCard(item)).join('')}${pagination}`;
  }

  updateQuizList(data) {
    const grid = this.root?.querySelector('#quiz-cards-grid');
    if (!grid) return;
    const state = data.state || {};
    const items = this.buildQuizItems(state);
    const filter = state.quiz?.filter || {};
    grid.innerHTML = this.renderQuizGridContent(items, filter);
  }

  renderIdle(state) {
    const user = state.user || {};
    const quiz = state.quiz || {};
    const filter = quiz.filter || { search: '', subjectId: 'all', status: 'all' };
    const subjects = state.quest?.subjects || [];
    const items = this.buildQuizItems(state);

    const readyItems = items.filter(item => item.status === 'ready');
    const completedItems = items.filter(item => item.status === 'completed');
    const featured = readyItems[0] || null;

    const progress = state.progressSummary || {};
    const quizzesSubmitted = Number(progress.quizzes_submitted ?? completedItems.length);
    const materialsCompleted = Number(
      progress.materials_completed ?? (state.quest?.materials || []).filter(m => m.is_completed).length
    );
    const level = Number(user.level || 1);
    const xpIntoLevel = Number(user.xp || 0);
    const nextLevelXp = Number(user.nextLevelXp || 100);
    const totalXp = Number(user.totalXp || 0);
    const maxLives = Number(user.ipsLivesMax || 3);

    const readyNames = readyItems.slice(0, 2).map(item => item.title);
    const readySummaryText = readyItems.length > 0
      ? `${readyNames.join(' serta ')}${readyItems.length > 2 ? ` dan ${readyItems.length - 2} lainnya` : ''} siap dikerjakan.`
      : (items.length > 0
        ? 'Selesaikan materi di halaman Quest untuk membuka tantangan kuis baru.'
        : 'Belum ada materi kuis yang tersedia di jenjangmu.');

    const subjectOptions = subjects.map(subject => `
      <option value="${Number(subject.id)}" ${String(filter.subjectId) === String(subject.id) ? 'selected' : ''}>
        ${escapeHtml(subject.name)}
      </option>
    `).join('');

    const statusTabs = [
      ['all', 'Semua'],
      ['ready', 'Siap dikerjakan'],
      ['retry', 'Perlu diulang'],
      ['locked', 'Belum terbuka'],
      ['completed', 'Selesai']
    ].map(([key, label]) => {
      const active = (filter.status || 'all') === key;
      return `
        <button type="button" data-action="quiz-filter-status" data-status="${key}"
          class="cursor-pointer rounded-full px-4 py-1.5 text-xs font-extrabold transition ${active
            ? 'bg-brand-700 text-white shadow-xs'
            : 'border border-slate-200 bg-white text-slate-600 hover:border-brand-200 hover:bg-brand-50'}">
          ${label}
        </button>
      `;
    }).join('');

    return `
      <div class="mx-auto max-w-6xl space-y-5 sm:space-y-6">
        <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <h1 class="font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">Kuis</h1>
            <p class="mt-1 text-xs text-slate-600 sm:text-sm">Tuntaskan tantangan quest yang terbuka dan pantau hasil kuis sebelumnya.</p>
          </div>
          <span class="inline-flex self-start rounded-full bg-brand-100 px-4 py-1.5 font-display text-xs font-extrabold text-brand-700">
            ${escapeHtml(jenjangText(user))}
          </span>
        </div>

        <div class="rounded-3xl border border-brand-100 bg-white p-4 shadow-card sm:p-6">
          <div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div class="flex min-w-0 items-start gap-3.5 sm:gap-4">
              <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 sm:h-12 sm:w-12">
                <svg class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"/>
                </svg>
              </span>
              <div class="min-w-0">
                <h2 class="font-display text-lg font-extrabold text-ink-900 sm:text-xl">
                  ${readyItems.length > 0 ? `Ada ${readyItems.length} kuis siap dikerjakan` : 'Belum ada kuis siap dikerjakan'}
                </h2>
                <p class="mt-0.5 text-xs text-slate-600 sm:text-sm">${escapeHtml(readySummaryText)}</p>
              </div>
            </div>
            ${featured ? `
              <button type="button" data-action="preview-quiz" data-material="${featured.id}"
                class="inline-flex w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand-700 px-5 py-2.5 font-display text-sm font-extrabold text-white shadow-btn transition hover:bg-brand-600 sm:w-auto">
                Mulai Kuis
                <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
              </button>
            ` : `
              <button type="button" data-action="go" data-route="/quest"
                class="inline-flex w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand-700 px-5 py-2.5 font-display text-sm font-extrabold text-white shadow-btn transition hover:bg-brand-600 sm:w-auto">
                Jelajahi Quest
                <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
              </button>
            `}
          </div>

          <div class="mt-4 flex flex-col justify-between gap-2 rounded-2xl bg-brand-50/70 px-4 py-3 text-xs sm:flex-row sm:items-center">
            <div class="flex min-w-0 items-start gap-2 text-slate-700 sm:items-center">
              <span class="shrink-0">${featured ? escapeHtml(featured.icon) : '🎯'}</span>
              <span class="min-w-0">
                ${featured
                  ? `Lanjutkan dengan <span class="font-bold text-ink-900">${escapeHtml(featured.title)}</span>: ${featured.questionCount} soal tingkat ${escapeHtml(featured.difficultyLabel.toLowerCase())}, maksimal ${featured.maxXp} XP.`
                  : 'Selesaikan materi di Quest untuk membuka tantangan kuis dan meraih XP tambahan.'}
              </span>
            </div>
            <span class="shrink-0 font-extrabold text-brand-700">${featured ? 'Rekomendasi untukmu' : 'Tips Quest'}</span>
          </div>
        </div>

        <div>
          <h2 class="font-display text-lg font-extrabold text-ink-900 sm:text-xl">Jelajahi kuis berdasarkan materi</h2>
          <p class="mt-0.5 text-xs text-slate-600 sm:text-sm">${formatNumber(quizzesSubmitted)} kuis telah selesai. Kuis yang belum dikerjakan diprioritaskan di atas.</p>
        </div>

        <div class="rounded-3xl border border-brand-100 bg-white p-4 shadow-xs sm:p-5">
          <div class="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div class="min-w-0 flex-1">
              <label class="mb-1.5 block text-xs font-extrabold text-ink-900">Cari kuis</label>
              <div class="relative">
                <svg class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"/>
                </svg>
                <input type="search" data-quiz-search value="${escapeHtml(filter.search || '')}" placeholder="Cari judul atau topik kuis..."
                  class="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-ink-900 outline-none transition focus:border-brand-400" />
              </div>
            </div>
            <div class="w-full sm:w-64">
              <label class="mb-1.5 block text-xs font-extrabold text-ink-900">Mata pelajaran</label>
              <select data-quiz-subject
                class="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-ink-900 outline-none transition focus:border-brand-400">
                <option value="all" ${String(filter.subjectId) === 'all' ? 'selected' : ''}>Semua mapel</option>
                ${subjectOptions}
              </select>
            </div>
          </div>

          <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <span class="text-xs font-extrabold text-ink-900 sm:mr-1">Status</span>
            <div class="flex flex-wrap items-center gap-2">
              ${statusTabs}
            </div>
          </div>
        </div>

        <div class="space-y-1 text-xs leading-relaxed text-slate-500">
          <p>Level ${level} • ${formatNumber(xpIntoLevel)}/${formatNumber(nextLevelXp)} XP menuju Level ${level + 1}. Kebutuhan naik level bertambah; rank (${escapeHtml(user.rank || 'Bronze')}) menentukan akses kesulitan kuis.</p>
          <p>Total ${formatNumber(totalXp)} XP • ${formatNumber(materialsCompleted)} materi selesai • ${formatNumber(quizzesSubmitted)} kuis selesai.</p>
          <p>Nyawa terpisah per mapel (maks. ${maxLives}), pulih 1 nyawa tiap 5 menit. Jawaban salah mengurangi 1 nyawa mapel; maksimal 2 jawaban per soal. Jika nyawa habis, kuis berakhir dan ringkasan ditampilkan. Membaca materi tetap tersedia.</p>
        </div>

        <div id="quiz-cards-grid" class="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2 lg:grid-cols-3">
          ${this.renderQuizGridContent(items, filter)}
        </div>
      </div>
    `;
  }

  renderPreview(state) {
    const user = state.user || {};
    const quiz = state.quiz || {};
    const items = this.buildQuizItems(state);
    const targetId = Number(quiz.materialId || 0);
    const item = items.find(entry => entry.id === targetId) || items[0] || null;

    if (!item) return this.renderIdle(state);

    const subjects = state.quest?.subjects || [];
    const subject = subjects.find(s => Number(s.id) === Number(item.subjectId)) || null;
    const progressLives = Array.isArray(state.progressSummary?.subject_lives)
      ? state.progressSummary.subject_lives.find(entry => Number(entry.subject_id) === Number(item.subjectId))
      : null;

    const lives = Number(progressLives?.lives ?? subject?.lives ?? quiz.lives ?? user.ipsLives ?? 3);
    const maxLives = Number(progressLives?.max_lives ?? subject?.max_lives ?? subject?.maxLives ?? quiz.maxLives ?? user.ipsLivesMax ?? 3);

    const firstName = user.firstName || 'Petualang';
    const fullName = user.fullName || firstName;
    const level = Number(user.level || 1);
    const rankName = user.rank || 'Bronze';
    const rankIcon = state.progressSummary?.rank?.icon || '🏅';
    const xpIntoLevel = Number(user.xp || 0);
    const nextLevelXp = Number(user.nextLevelXp || 100);
    const totalXp = Number(user.totalXp || 0);
    const xpPct = xpPercent(user);
    const xpRemaining = Math.max(0, nextLevelXp - xpIntoLevel);

    const prereqMet = item.isMaterialCompleted || item.inProgress;
    const prereqBanner = prereqMet
      ? `
        <div class="mt-5 rounded-2xl border border-emerald-100 bg-emerald-50/90 p-4 text-emerald-900">
          <p class="flex items-center gap-1.5 text-xs font-extrabold text-emerald-800">
            <span>✓</span>
            <span>Semua prasyarat terpenuhi</span>
          </p>
          <p class="mt-1 text-xs leading-relaxed text-emerald-800/90">
            Materi ${escapeHtml(item.title)} sudah selesai. Rank ${escapeHtml(rankName)} kamu memenuhi minimum ${escapeHtml(item.minRank)}.
          </p>
        </div>
      `
      : `
        <div class="mt-5 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-amber-900">
          <p class="text-xs font-extrabold">Prasyarat materi belum selesai</p>
          <p class="mt-1 text-xs leading-relaxed">
            Disarankan membaca materi ${escapeHtml(item.title)} terlebih dahulu, atau kamu tetap bisa langsung mencoba kuis.
          </p>
        </div>
      `;

    const livesStatusText = lives >= maxLives
      ? 'Penuh. Siap untuk tantangan ini.'
      : (lives > 0
        ? `Tersisa ${lives} nyawa. Jawab dengan teliti.`
        : 'Nyawa habis. Tunggu pemulihan atau baca materi.');

    const ruleIcon = `
      <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
        <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/>
        </svg>
      </span>
    `;

    const rules = [
      ['2 percobaan per soal', 'Pilih jawaban, lalu periksa. Kesempatan kedua tersedia jika nyawa masih ada.'],
      [`Salah mengurangi 1 nyawa ${item.subjectName}`, 'Nyawa berkurang setelah jawaban diperiksa. Saat habis, kuis berhenti.'],
      ['1 nyawa pulih tiap 5 menit', `Maksimal ${maxLives} nyawa per mapel. Membaca materi tetap bisa saat nyawa habis.`],
      ['10 XP per jawaban benar', `Maksimal ${item.maxXp} XP dari ${item.questionCount} soal. Tidak ada batas waktu pengerjaan.`]
    ].map(([title, desc]) => `
      <div class="flex items-start gap-3.5">
        ${ruleIcon}
        <div>
          <p class="font-display text-sm font-extrabold text-ink-900">${escapeHtml(title)}</p>
          <p class="mt-0.5 text-xs leading-relaxed text-slate-600">${escapeHtml(desc)}</p>
        </div>
      </div>
    `).join('');

    return `
      <div class="mx-auto max-w-6xl space-y-6">
        <div>
          <div class="flex items-center gap-1.5 text-xs font-extrabold text-brand-700">
            <button type="button" data-action="quiz-back-to-list" class="cursor-pointer hover:underline">Kuis</button>
            <span class="text-slate-400">/</span>
            <span class="truncate text-brand-700">${escapeHtml(item.title)}</span>
          </div>
          <div class="mt-2 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <h1 class="font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">Siap melanjutkan petualangan, ${escapeHtml(firstName)}?</h1>
              <p class="mt-1 text-sm text-slate-600">Uji pemahamanmu setelah menyelesaikan materi. Baca panduan singkat sebelum mulai.</p>
            </div>
            <span class="inline-flex self-start rounded-full bg-brand-100 px-4 py-1.5 font-display text-xs font-extrabold text-brand-700">
              ${escapeHtml(jenjangText(user))}
            </span>
          </div>
        </div>

        <div class="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div class="space-y-6 lg:col-span-8">
            <div class="rounded-3xl border border-brand-100 bg-white p-6 shadow-card">
              <div class="flex items-start gap-4">
                <span class="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-brand-100 bg-brand-50 text-2xl">${escapeHtml(item.icon)}</span>
                <div class="min-w-0">
                  <span class="inline-block rounded-full bg-brand-100 px-3 py-0.5 text-xs font-extrabold text-brand-700">
                    ${escapeHtml(item.subjectName)} • Tingkat ${escapeHtml(item.difficultyLabel)}
                  </span>
                  <h2 class="mt-2 font-display text-2xl font-extrabold leading-snug text-ink-900">${escapeHtml(item.title)}</h2>
                  <p class="mt-0.5 text-xs text-slate-500">${escapeHtml(jenjangText(user))} • ${escapeHtml(item.topic)}</p>
                </div>
              </div>

              <div class="mt-5 grid gap-3 sm:grid-cols-3">
                <div class="rounded-2xl bg-brand-50/60 p-4">
                  <p class="font-display text-xl font-extrabold text-ink-900">${item.questionCount} soal</p>
                  <p class="mt-0.5 text-xs text-slate-500">Pilihan ganda</p>
                </div>
                <div class="rounded-2xl bg-brand-50/60 p-4">
                  <p class="font-display text-xl font-extrabold text-brand-700">${item.maxXp} XP</p>
                  <p class="mt-0.5 text-xs text-slate-500">Maksimal XP sesi</p>
                </div>
                <div class="rounded-2xl bg-brand-50/60 p-4">
                  <p class="font-display text-xl font-extrabold text-ink-900">${escapeHtml(item.minRank)}</p>
                  <p class="mt-0.5 text-xs text-slate-500">Rank minimum</p>
                </div>
              </div>

              ${prereqBanner}
            </div>

            <div class="rounded-3xl border border-brand-100 bg-white p-6 shadow-card">
              <h3 class="font-display text-xl font-extrabold text-ink-900">Kenali aturan tantangannya</h3>
              <div class="mt-5 space-y-4">
                ${rules}
              </div>

              <div class="mt-6 flex flex-col-reverse items-center justify-between gap-3 border-t border-slate-100 pt-5 sm:flex-row">
                <button type="button" data-action="quiz-back-to-list"
                  class="inline-flex cursor-pointer items-center gap-1.5 text-xs font-extrabold text-brand-700 hover:underline">
                  ← Kembali ke Katalog
                </button>
                <button type="button" data-action="confirm-start-quiz" data-material="${item.id}"
                  class="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand-700 px-6 py-3 font-display text-sm font-extrabold text-white shadow-btn transition hover:bg-brand-600 sm:w-auto"
                  ${lives <= 0 ? 'disabled style="opacity:0.6;cursor:not-allowed"' : ''}>
                  ${item.inProgress ? 'Lanjutkan Kuis' : 'Mulai Kuis'}
                  <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                </button>
              </div>
            </div>
          </div>

          <div class="space-y-5 lg:col-span-4">
            <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card">
              <div class="flex items-center gap-3">
                <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-2xl ring-1 ring-amber-200/70">${escapeHtml(rankIcon)}</span>
                <div class="min-w-0">
                  <p class="truncate font-display text-base font-extrabold text-ink-900">${escapeHtml(fullName)}</p>
                  <p class="text-xs text-slate-500">Level ${level} • Rank ${escapeHtml(rankName)}</p>
                </div>
              </div>

              <div class="mt-4 rounded-2xl bg-brand-50/70 p-3.5">
                <div class="flex items-center justify-between gap-2 text-[11px] font-extrabold">
                  <span class="text-ink-900">Level ${level} • ${escapeHtml(rankName)}</span>
                  <span class="text-brand-700">${formatNumber(totalXp)} XP • ${formatNumber(xpIntoLevel)}/${formatNumber(nextLevelXp)} ke Lv. ${level + 1}</span>
                </div>
                <div class="mt-2 h-2 w-full overflow-hidden rounded-full bg-brand-100">
                  <div class="h-full rounded-full bg-brand-700 transition-all duration-300" style="width:${xpPct}%"></div>
                </div>
                <div class="mt-2.5 flex items-center justify-between text-[11px] font-bold text-slate-600">
                  <span class="inline-flex items-center gap-0.5">${renderHeartsInline(lives, maxLives, 'h-3.5 w-3.5')}</span>
                  <span>Nyawa ${escapeHtml(item.subjectName)} ${lives}/${maxLives}</span>
                </div>
              </div>

              <div class="mt-3 text-xs leading-relaxed text-slate-600">
                <p>${formatNumber(xpIntoLevel)}/${formatNumber(nextLevelXp)} XP • ${xpPct}% ke Level ${level + 1}</p>
                <p>Sisa ${formatNumber(xpRemaining)} XP menuju Level ${level + 1}.</p>
              </div>

              <div class="mt-4 border-t border-slate-100 pt-4">
                <div class="flex items-center justify-between">
                  <span class="font-display text-sm font-extrabold text-ink-900">Nyawa ${escapeHtml(item.subjectName)}</span>
                  <span class="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-extrabold text-brand-700">${lives}/${maxLives}</span>
                </div>
                <div class="mt-2 flex items-center gap-1.5">
                  ${renderHeartsInline(lives, maxLives, 'h-6 w-6')}
                </div>
                <p class="mt-2 text-xs text-slate-600">${escapeHtml(livesStatusText)}</p>
                <p class="mt-0.5 text-[11px] text-slate-400">Terpisah per mata pelajaran • Maks. ${maxLives}</p>
              </div>
            </div>

            <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card">
              <div class="flex items-center gap-3">
                <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-brand-100 bg-brand-50 text-xl">${escapeHtml(item.icon)}</span>
                <div class="min-w-0">
                  <p class="font-display text-sm font-extrabold text-ink-900">${escapeHtml(item.subjectName)}</p>
                  <p class="truncate text-xs text-brand-700">${escapeHtml(item.title)}</p>
                </div>
              </div>

              <div class="mt-4 flex items-center justify-between text-xs font-extrabold">
                <span class="${item.isMaterialCompleted ? 'text-brand-700' : 'text-slate-600'}">${item.isMaterialCompleted ? 'Materi terkait selesai' : 'Materi belum selesai'}</span>
                <span class="text-brand-700">${item.isMaterialCompleted ? '100%' : '0%'}</span>
              </div>
              <div class="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div class="h-full rounded-full ${item.isMaterialCompleted ? 'bg-emerald-600' : 'bg-slate-300'} transition-all duration-300" style="width:${item.isMaterialCompleted ? 100 : 0}%"></div>
              </div>

              <button type="button" data-action="open-material" data-subject="${item.subjectId}" data-material="${item.id}" data-step="1"
                class="mt-4 w-full cursor-pointer rounded-2xl border-2 border-brand-700 py-2.5 font-display text-xs font-extrabold text-brand-700 transition hover:bg-brand-50 sm:text-sm">
                ${item.isMaterialCompleted ? 'Baca Ulang Materi' : 'Buka Materi'}
              </button>
            </div>

            <div class="flex items-center gap-3 px-2">
              <img src="${ASSETS.mascot}" alt="Maskot EduQuest" class="h-14 w-14 shrink-0 object-contain" />
              <p class="text-xs leading-relaxed text-slate-600">Tidak perlu terburu-buru. Pahami soal, lalu tentukan jawabanmu.</p>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  renderFeedback(quiz) {
    const feedback = quiz.feedback;
    if (!feedback) return '';

    const hint = feedback.hint
      ? `<div class="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">
           <span class="font-extrabold">Petunjuk:</span> ${escapeHtml(feedback.hint)}
         </div>`
      : '';

    if (feedback.retry) {
      return `
        <div class="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p class="font-extrabold">Belum tepat. Coba lagi!</p>
          <p class="mt-1 text-xs leading-relaxed">Nyawa berkurang satu. Baca soal dengan teliti, lalu pilih jawaban lain.</p>
          ${hint}
        </div>
      `;
    }

    if (feedback.correct) {
      const xp = feedback.xpGained > 0 ? ` +${feedback.xpGained} XP` : '';
      const explanation = feedback.explanation
        ? `<p class="mt-1 text-xs leading-relaxed text-emerald-800">${escapeHtml(feedback.explanation)}</p>`
        : `<p class="mt-1 text-xs leading-relaxed text-emerald-800">Jawabanmu sudah tepat. Lanjut ke soal berikutnya untuk meraih lebih banyak XP!</p>`;
      return `
        <div class="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-sm text-emerald-900">
          <p class="font-extrabold text-emerald-800">Tepat sekali!${xp}</p>
          ${explanation}
        </div>
      `;
    }

    const correctText = feedback.revealed && feedback.correctOption
      ? `<p class="mt-1 text-xs font-bold">Jawaban benar: ${escapeHtml(feedback.correctOption)}</p>`
      : '';
    const explanation = feedback.explanation
      ? `<p class="mt-1.5 text-xs leading-relaxed">${escapeHtml(feedback.explanation)}</p>`
      : '';

    return `
      <div class="mt-5 rounded-2xl border border-rose-200 bg-rose-50/90 p-4 text-sm text-rose-900">
        <p class="font-extrabold">Jawaban belum tepat.</p>
        ${correctText}
        ${explanation}
        ${hint}
      </div>
    `;
  }

  renderQuestion(state) {
    const quiz = state.quiz;
    const question = quiz.question;
    if (!question) return this.renderLoading(quiz);

    const user = state.user || {};
    const firstName = user.firstName || 'Petualang';
    const questionText = question.question_text || question.text || 'Soal tidak tersedia.';
    const options = Array.isArray(question.options) ? question.options : [];
    const feedback = quiz.feedback;
    const feedbackForCurrent = feedback && feedback.questionId === question.id;
    const isResolved = Boolean(quiz.pendingNextQuestion || quiz.pendingSummary);
    const selected = quiz.selectedOption;

    const total = Math.max(1, Number(quiz.totalQuestions || 0));
    const current = Math.max(1, Number(quiz.questionNumber || 1));
    const completedCount = isResolved ? Math.min(total, current) : Math.max(0, current - 1);
    const percent = Math.min(100, Math.round((completedCount / total) * 100));

    const subjectName = quiz.subject?.name || state.quest?.subjects?.find(item => item.id === quiz.subject?.id)?.name || 'Kuis';
    const materialTitle = quiz.material?.title || 'Kuis';
    const difficultyLabel = DIFFICULTY_LABEL[quiz.difficulty] || 'Dasar';
    const lives = Number(quiz.lives || 0);
    const maxLives = Number(quiz.maxLives || 3);
    const sessionXp = Number(quiz.sessionXp || 0);
    const sessionCorrect = Number(quiz.sessionCorrect || 0);
    const attemptsUsed = Math.min(2, Number(question.attempts || 0));

    const pad2 = (n) => String(n).padStart(2, '0');

    const subtitleText = feedbackForCurrent?.correct
      ? `Bagus, ${firstName}! Jawabanmu sudah tepat.`
      : (feedbackForCurrent?.retry
        ? `Tetap fokus, ${firstName}! Masih ada 1 kesempatan lagi untuk soal ini.`
        : `Pilih jawaban paling tepat untuk soal ke-${current}, ${firstName}.`);

    const segmentsHtml = Array.from({ length: total }, (_, idx) => {
      const filled = idx < completedCount;
      return `<span class="h-2 flex-1 rounded-full transition-all duration-300 ${filled ? 'bg-brand-700' : 'bg-slate-200/80'}"></span>`;
    }).join('');

    const optionsHtml = options.map((option, index) => {
      const key = String(option.key || String.fromCharCode(65 + index)).toUpperCase();
      const text = option.text || option.label || String(option);
      const isSelected = selected === key;
      const isCorrectOption = feedbackForCurrent && (
        (feedback.correct && isSelected) || (feedback.revealed && feedback.correctOption === key)
      );
      const isWrongOption = feedbackForCurrent && !feedback.correct && isSelected && (feedback.revealed || isResolved);

      let cardClasses = 'border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50/40';
      let badgeClasses = 'border border-slate-200 bg-slate-50 text-ink-900 group-hover:border-brand-300';
      let statusTag = '';

      if (isSelected && !isResolved) {
        cardClasses = 'border-brand-500 bg-brand-50 ring-2 ring-brand-200';
        badgeClasses = 'bg-brand-700 text-white border-brand-700';
      }
      if (isCorrectOption) {
        cardClasses = 'border-2 border-emerald-500 bg-emerald-50/60';
        badgeClasses = 'bg-emerald-600 text-white border-emerald-600';
        statusTag = '<span class="ml-auto shrink-0 text-xs font-extrabold text-emerald-700">✓ Jawaban benar</span>';
      } else if (isWrongOption) {
        cardClasses = 'border-2 border-rose-400 bg-rose-50/60';
        badgeClasses = 'bg-rose-600 text-white border-rose-600';
        statusTag = '<span class="ml-auto shrink-0 text-xs font-extrabold text-rose-700">✕ Belum tepat</span>';
      }

      const disabled = quiz.loading || isResolved;

      return `
        <button type="button" data-action="select-option" data-option="${escapeHtml(key)}"
          aria-pressed="${isSelected ? 'true' : 'false'}"
          class="group flex w-full items-center gap-3.5 rounded-2xl border px-4 py-3.5 text-left transition ${cardClasses} ${quiz.loading ? 'opacity-70' : ''} ${isResolved ? 'cursor-default' : 'cursor-pointer'}"
          ${disabled ? 'disabled' : ''}>
          <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display text-xs font-extrabold transition ${badgeClasses}">${escapeHtml(key)}</span>
          <span class="text-sm font-bold leading-relaxed text-ink-900">${escapeHtml(text)}</span>
          ${statusTag}
        </button>
      `;
    }).join('');

    const submitLabel = feedbackForCurrent?.retry ? 'Coba Jawaban Lain' : 'Periksa Jawaban';
    const nextLabel = quiz.pendingSummary ? 'Lihat Ringkasan' : 'Soal Berikutnya';

    const encouragementText = completedCount > 0
      ? `Kamu sudah menyelesaikan ${completedCount} soal. ${isResolved && quiz.pendingNextQuestion ? `Lanjutkan ke soal ${pad2(current + 1)} untuk menguji pemahaman berikutnya.` : 'Pertahankan fokusmu!'}`
      : `Baca soal dengan cermat sebelum memilih jawaban. Semangat, ${firstName}!`;

    return `
      <div class="mx-auto max-w-6xl space-y-6">
        <div>
          <div class="flex items-center gap-1.5 text-xs font-extrabold text-brand-700">
            <button type="button" data-action="quiz-exit" class="cursor-pointer hover:underline">Kuis</button>
            <span class="text-slate-400">/</span>
            <span class="truncate">${escapeHtml(materialTitle)}</span>
          </div>
          <div class="mt-2 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <h1 class="font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">${escapeHtml(materialTitle)}</h1>
              <p class="mt-1 text-sm text-slate-600">${escapeHtml(subtitleText)}</p>
            </div>
            <span class="inline-flex self-start rounded-full bg-brand-100 px-4 py-1.5 font-display text-xs font-extrabold text-brand-700">
              ${escapeHtml(jenjangText(user))}
            </span>
          </div>
        </div>

        <div class="flex flex-col gap-5 rounded-3xl border border-brand-100 bg-white p-5 shadow-card md:flex-row md:items-center md:justify-between">
          <div class="flex-1">
            <div class="flex items-center justify-between text-xs font-extrabold">
              <span class="text-ink-900">${completedCount} dari ${total} soal terselesaikan</span>
              <span class="text-brand-700">${percent}%</span>
            </div>
            <div class="mt-2.5 flex items-center gap-1.5">
              ${segmentsHtml}
            </div>
          </div>

          <div class="flex items-center gap-6 border-t border-slate-100 pt-3 md:border-l md:border-t-0 md:pl-6 md:pt-0">
            <div>
              <div class="flex items-center gap-1.5 text-xs font-extrabold text-rose-700">
                ${renderHeartsInline(lives, maxLives, 'h-4 w-4')}
                <span>${lives}/${maxLives}</span>
              </div>
              <p class="mt-0.5 text-[11px] font-semibold text-slate-500">Nyawa ${escapeHtml(subjectName)}</p>
            </div>
            <div class="border-l border-slate-100 pl-6">
              <p class="font-display text-lg font-extrabold leading-none text-brand-700">+${formatNumber(sessionXp)} XP</p>
              <p class="mt-1 text-[11px] font-semibold text-slate-500">Sesi ini</p>
            </div>
          </div>
        </div>

        <div class="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div class="space-y-4 lg:col-span-8">
            <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card sm:p-7">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="rounded-full bg-brand-100 px-3.5 py-1 text-[11px] font-extrabold tracking-wide text-brand-700">
                  SOAL ${pad2(current)} / ${pad2(total)}
                </span>
                <span class="text-xs font-bold text-slate-500">${attemptsUsed} dari 2 percobaan terpakai</span>
              </div>

              <h2 class="mt-4 font-display text-xl font-extrabold leading-snug text-ink-900 sm:text-2xl">
                ${escapeHtml(questionText)}
              </h2>

              <div class="mt-6 space-y-3">${optionsHtml}</div>

              ${this.renderFeedback(quiz)}

              <div class="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
                <p class="text-xs font-semibold text-slate-500">
                  ${isResolved ? 'Jawaban tersimpan • Tidak bisa diubah' : 'Pilih jawaban • Maksimal 2 percobaan per soal'}
                </p>
                ${isResolved ? `
                  <button type="button" data-action="next-question"
                    class="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand-700 px-6 py-3 font-display text-sm font-extrabold text-white shadow-btn transition hover:bg-brand-600 sm:w-auto">
                    ${nextLabel}
                    <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                  </button>
                ` : `
                  <button type="button" data-action="submit-answer"
                    class="btn-primary w-full px-6 py-3 sm:w-auto"
                    ${(!selected || quiz.loading) ? 'disabled' : ''}>
                    ${quiz.loading ? 'Memeriksa...' : submitLabel}
                  </button>
                `}
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-3 px-1 text-xs">
              <button type="button" data-action="quiz-exit"
                class="cursor-pointer font-extrabold text-brand-700 hover:underline">
                ← Keluar dari Kuis
              </button>
              <span class="text-slate-400">•</span>
              <span class="font-semibold text-slate-500">${escapeHtml(subjectName)} • ${escapeHtml(materialTitle)} • Tingkat ${escapeHtml(difficultyLabel)}</span>
            </div>
          </div>

          <div class="space-y-5 lg:col-span-4">
            <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card">
              <div class="flex items-center justify-between">
                <span class="font-display text-sm font-extrabold text-ink-900">Nyawa ${escapeHtml(subjectName)}</span>
                <span class="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-extrabold text-rose-700">${lives}/${maxLives}</span>
              </div>
              <div class="mt-2.5 flex items-center gap-1.5">
                ${renderHeartsInline(lives, maxLives, 'h-6 w-6')}
              </div>
              <p class="mt-2.5 text-xs text-slate-600">Pulih 1 nyawa tiap 5 menit.</p>
              <p class="mt-0.5 text-[11px] text-slate-400">Terpisah per mata pelajaran • Maks. ${maxLives}</p>
              <div class="mt-3.5">
                <span class="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-700">
                  ${sessionCorrect} benar • +${formatNumber(sessionXp)} XP sesi
                </span>
              </div>
            </div>

            <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card">
              <div class="flex items-center gap-3">
                <img src="${ASSETS.mascot}" alt="Maskot EduQuest" class="h-14 w-14 shrink-0 object-contain" />
                <h3 class="font-display text-base font-extrabold text-ink-900">Teruskan petualanganmu</h3>
              </div>
              <p class="mt-3 text-xs leading-relaxed text-slate-600">${escapeHtml(encouragementText)}</p>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  renderSummary(state) {
    const user = state.user || {};
    const quiz = state.quiz;
    const summary = quiz.summary || {};
    const score = summary.score || {};
    const reward = summary.reward || {};
    if (reward.ended_early) {
      return this.renderOutOfLivesSummary(state);
    }
    const percent = Math.round(Number(score.percent || 0));
    const total = Math.max(1, Number(score.total || quiz.totalQuestions || 5));
    const correct = Number(score.correct || 0);
    const wrong = Number(score.wrong || 0);
    const unanswered = Number(score.unanswered || 0);
    const answeredCount = Math.max(0, total - unanswered);
    const xpGained = Number(reward.xp_gained || 0);
    const lives = Number(reward.lives ?? quiz.lives ?? 0);
    const maxLives = Number(quiz.maxLives || 3);
    const livesLost = Number(reward.lives_lost || 0);

    const firstName = user.firstName || 'Petualang';
    const fullName = user.fullName || firstName;
    const materialTitle = quiz.material?.title || 'Materi';
    const subjectName = quiz.subject?.name || 'Kuis';
    const difficultyLabel = DIFFICULTY_LABEL[quiz.difficulty] || 'Dasar';

    const levelAfter = Number(reward.level_after || user.level || 1);
    const rankName = user.rank || 'Bronze';
    const rankIcon = state.progressSummary?.rank?.icon || '🏅';
    const totalXpAfter = Number(user.totalXp || 0);
    const xpBefore = Math.max(0, totalXpAfter - xpGained);
    const xpIntoLevel = Number(user.xp || 0);
    const nextLevelXp = Number(user.nextLevelXp || 100);
    const xpPct = xpPercent(user);
    const xpRemaining = Math.max(0, nextLevelXp - xpIntoLevel);

    const progress = state.progressSummary || {};
    const materialsCompleted = Number(
      progress.materials_completed ?? (state.quest?.materials || []).filter(m => m.is_completed).length
    );
    const quizzesSubmitted = Number(progress.quizzes_submitted || 0);

    const answers = Array.isArray(summary.answers) ? summary.answers : [];
    const questions = Array.isArray(quiz.attempt?.questions) ? quiz.attempt.questions : [];
    const questionMap = new Map(questions.map(question => [Number(question.id), question]));

    const pad2 = (n) => String(n).padStart(2, '0');
    const correctOrders = answers.filter(a => a.is_correct === true).map(a => pad2(a.order || 0));
    const wrongOrders = answers.filter(a => a.is_correct !== true).map(a => pad2(a.order || 0));

    const formatOrderSummary = (orders, emptyText) => {
      if (!orders.length) return emptyText;
      if (orders.length === 1) return `Soal ${orders[0]}`;
      if (orders.length <= 3) return `Soal ${orders.join(', ')}`;
      return `Soal ${orders[0]}–${orders[orders.length - 1]}`;
    };

    const headingText = reward.ended_early
      ? `Sesi selesai. Terus semangat, ${firstName}!`
      : (percent >= 60
        ? `Tantangan selesai. Hebat, ${firstName}!`
        : `Tantangan selesai. Tetap semangat, ${firstName}!`);

    const strengthText = correct > 0
      ? `Kamu menjawab ${correct} soal dengan benar (${formatOrderSummary(correctOrders, '')}). Pemahamanmu pada ${materialTitle} terus berkembang.`
      : `Belum ada jawaban benar pada sesi ini. Coba baca kembali materi ${materialTitle} lalu ulangi kuisnya.`;

    const practiceText = (wrong > 0 || unanswered > 0)
      ? `${summary.adaptation?.reason ? `${summary.adaptation.reason} ` : ''}Perlu latihan pada ${formatOrderSummary(wrongOrders, 'beberapa soal')} agar hasil berikutnya lebih maksimal.`
      : `Semua soal terjawab dengan benar tanpa kesalahan! Kamu siap melanjutkan ke materi atau tingkat berikutnya.`;

    const answerRows = answers.map((answer, index) => {
      const question = questionMap.get(Number(answer.question_id));
      const text = question?.question_text || `Soal ${answer.order || index + 1}`;
      const isCorrect = answer.is_correct === true;
      const isUnanswered = answer.is_correct === null || answer.is_correct === undefined;
      const statusLabel = isCorrect ? 'Benar' : (isUnanswered ? 'Tidak dijawab' : 'Salah');
      const statusClass = isCorrect
        ? 'bg-emerald-100 text-emerald-800'
        : (isUnanswered ? 'bg-slate-100 text-slate-600' : 'bg-rose-100 text-rose-800');
      const selected = answer.selected_option || '—';
      const correctOpt = answer.correct_option || '—';
      const explanation = answer.explanation
        ? `<p class="mt-2 text-xs leading-relaxed text-slate-500">${escapeHtml(answer.explanation)}</p>`
        : '';
      const reportForm = answer.question_id
        ? `
          <div class="mt-3 border-t border-slate-100 pt-2" data-report-form>
            <details>
              <summary class="cursor-pointer text-[11px] font-extrabold text-rose-600">Laporkan soal ini</summary>
              <div class="mt-2 flex flex-col gap-2 sm:flex-row">
                <select data-report-reason class="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-bold text-slate-600">
                  <option value="wrong_key">Kunci jawaban diduga salah</option>
                  <option value="unclear">Soal/opsi tidak jelas</option>
                  <option value="typo">Salah ketik</option>
                  <option value="off_topic">Tidak sesuai materi</option>
                  <option value="other">Lainnya</option>
                </select>
                <input data-report-note type="text" maxlength="2000" placeholder="Catatan (opsional)"
                  class="min-w-0 flex-1 rounded-xl border border-slate-200 px-2 py-1.5 text-[11px] text-slate-700" />
                <button type="button" data-action="report-question" data-question="${Number(answer.question_id)}"
                  class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-extrabold text-rose-700 transition hover:bg-rose-100">
                  Kirim laporan
                </button>
              </div>
            </details>
          </div>
        `
        : '';
      return `
        <div class="rounded-2xl border border-slate-200 bg-white p-4">
          <div class="flex items-start justify-between gap-3">
            <p class="text-sm font-bold leading-relaxed text-ink-900"><span class="text-slate-400">#${answer.order || index + 1}</span> ${escapeHtml(text)}</p>
            <span class="shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold ${statusClass}">${statusLabel}</span>
          </div>
          <p class="mt-2 text-[11px] font-bold text-slate-500">Jawabanmu: <span class="text-ink-900">${escapeHtml(selected)}</span> · Kunci: <span class="text-emerald-700">${escapeHtml(correctOpt)}</span></p>
          ${explanation}
          ${reportForm}
        </div>
      `;
    }).join('');

    return `
      <div class="mx-auto max-w-6xl space-y-6">
        <div>
          <div class="flex items-center gap-1.5 text-xs font-extrabold text-brand-700">
            <button type="button" data-action="quiz-back-to-list" class="cursor-pointer hover:underline">Kuis</button>
            <span class="text-slate-400">/</span>
            <span class="truncate">${escapeHtml(materialTitle)}</span>
          </div>
          <div class="mt-2 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <h1 class="font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">${escapeHtml(headingText)}</h1>
              <p class="mt-1 text-sm text-slate-600">${escapeHtml(materialTitle)} • ${escapeHtml(subjectName)} • Tingkat ${escapeHtml(difficultyLabel)}</p>
            </div>
            <span class="inline-flex self-start rounded-full bg-brand-100 px-4 py-1.5 font-display text-xs font-extrabold text-brand-700">
              ${escapeHtml(jenjangText(user))}
            </span>
          </div>
        </div>

        <div class="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div class="space-y-6 lg:col-span-8">
            <div class="rounded-3xl border border-brand-100 bg-white p-6 shadow-card">
              <div class="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
                <div class="flex items-center gap-4">
                  <img src="${ASSETS.mascot}" alt="Maskot EduQuest" class="h-20 w-20 shrink-0 object-contain" />
                  <div>
                    <span class="inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-xs font-extrabold ${reward.ended_early ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-emerald-700'}">
                      ${reward.ended_early ? 'Nyawa habis' : '✓ Selesai'} • ${answeredCount}/${total} soal
                    </span>
                    <p class="mt-1.5 font-display text-4xl font-extrabold leading-none text-ink-900">
                      ${percent}<span class="text-xl font-bold text-slate-400"> /100</span>
                    </p>
                    <p class="mt-1 text-xs text-slate-600">${correct} jawaban benar dari ${total} soal</p>
                  </div>
                </div>

                <div class="sm:text-right">
                  <p class="font-display text-3xl font-extrabold leading-none text-brand-700">+${formatNumber(xpGained)} XP</p>
                  <p class="mt-1.5 text-xs text-slate-500">${correct} benar × 10 XP</p>
                  <p class="text-xs text-slate-500">XP sesi ini</p>
                </div>
              </div>

              <div class="mt-6 grid gap-3 sm:grid-cols-3">
                <div class="rounded-2xl bg-brand-50/50 p-4">
                  <p class="font-display text-xl font-extrabold text-emerald-700">${correct} benar</p>
                  <p class="mt-0.5 text-xs text-slate-500">${escapeHtml(formatOrderSummary(correctOrders, 'Belum ada'))}</p>
                </div>
                <div class="rounded-2xl bg-brand-50/50 p-4">
                  <p class="font-display text-xl font-extrabold text-rose-700">${wrong} salah</p>
                  <p class="mt-0.5 text-xs text-slate-500">${escapeHtml(formatOrderSummary(wrongOrders, 'Tidak ada kesalahan'))}</p>
                </div>
                <div class="rounded-2xl bg-brand-50/50 p-4">
                  <p class="font-display text-xl font-extrabold text-ink-900">${answeredCount}/${total}</p>
                  <p class="mt-0.5 text-xs text-slate-500">Soal terselesaikan</p>
                </div>
              </div>

              <div class="mt-5 rounded-2xl border border-brand-100/70 bg-brand-50/60 p-4">
                <p class="text-xs font-extrabold text-brand-700">XP sudah masuk ke totalmu</p>
                <p class="mt-1 text-xs leading-relaxed text-slate-600">
                  ${formatNumber(xpBefore)} XP sebelum sesi + ${formatNumber(xpGained)} XP sesi = ${formatNumber(totalXpAfter)} XP.
                  ${reward.leveled_up ? `Selamat, naik ke Level ${levelAfter}!` : `Level ${levelAfter} dan rank ${escapeHtml(rankName)} tetap.`}
                  Tidak ada XP tambahan dari membuka pembahasan.
                </p>
              </div>
            </div>

            <div class="rounded-3xl border border-brand-100 bg-white p-6 shadow-card">
              <h2 class="font-display text-xl font-extrabold text-ink-900">Bekal untuk petualangan berikutnya</h2>
              <div class="mt-4 grid gap-4 sm:grid-cols-2">
                <div class="rounded-2xl border border-emerald-100 bg-emerald-50/80 p-4">
                  <p class="text-sm font-extrabold text-emerald-800">✓ Kekuatanmu</p>
                  <p class="mt-1.5 text-xs leading-relaxed text-slate-600">${escapeHtml(strengthText)}</p>
                </div>
                <div class="rounded-2xl border border-amber-100 bg-amber-50/80 p-4">
                  <p class="text-sm font-extrabold text-amber-800">☀ Perlu dilatih</p>
                  <p class="mt-1.5 text-xs leading-relaxed text-slate-600">${escapeHtml(practiceText)}</p>
                </div>
              </div>

              <div class="mt-5 flex flex-wrap items-center gap-3">
                <button type="button" data-action="open-quiz-review"
                  class="cursor-pointer rounded-2xl bg-brand-700 px-5 py-2.5 font-display text-sm font-extrabold text-white shadow-btn transition hover:bg-brand-600">
                  Lihat Pembahasan
                </button>
                <button type="button" data-action="go" data-route="/ai-tutor"
                  class="cursor-pointer rounded-2xl border-2 border-brand-700 px-5 py-2.5 font-display text-sm font-extrabold text-brand-700 transition hover:bg-brand-50">
                  Tanya AI Tutor
                </button>
              </div>

              <div class="mt-5 border-t border-slate-100 pt-4">
                <button type="button" data-action="quiz-back-to-list"
                  class="cursor-pointer text-xs font-extrabold text-brand-700 hover:underline">
                  ← Kembali ke Kuis
                </button>
              </div>
            </div>
          </div>

          <div class="space-y-5 lg:col-span-4">
            <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card">
              <div class="flex items-center gap-3">
                <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-2xl ring-1 ring-amber-200/70">${escapeHtml(rankIcon)}</span>
                <div class="min-w-0">
                  <p class="truncate font-display text-base font-extrabold text-ink-900">${escapeHtml(fullName)}</p>
                  <p class="text-xs text-slate-500">Level ${levelAfter} • Rank ${escapeHtml(rankName)}</p>
                </div>
              </div>

              <div class="mt-4 rounded-2xl bg-brand-50/70 p-3.5">
                <div class="flex items-center justify-between gap-2 text-[11px] font-extrabold">
                  <span class="text-ink-900">Level ${levelAfter} • ${escapeHtml(rankName)}</span>
                  <span class="text-brand-700">${formatNumber(totalXpAfter)} XP • ${formatNumber(xpIntoLevel)}/${formatNumber(nextLevelXp)} ke Lv. ${levelAfter + 1}</span>
                </div>
                <div class="mt-2 h-2 w-full overflow-hidden rounded-full bg-brand-100">
                  <div class="h-full rounded-full bg-brand-700 transition-all duration-300" style="width:${xpPct}%"></div>
                </div>
                <div class="mt-2.5 flex items-center justify-between text-[11px] font-bold text-slate-600">
                  <span class="inline-flex items-center gap-0.5">${renderHeartsInline(lives, maxLives, 'h-3.5 w-3.5')}</span>
                  <span>Nyawa ${escapeHtml(subjectName)} ${lives}/${maxLives}</span>
                </div>
              </div>

              <div class="mt-3 text-xs leading-relaxed text-slate-600">
                <p>${formatNumber(xpIntoLevel)}/${formatNumber(nextLevelXp)} XP • ${xpPct}% ke Level ${levelAfter + 1}</p>
                <p>Sisa ${formatNumber(xpRemaining)} XP menuju Level ${levelAfter + 1}.</p>
              </div>

              <div class="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                <div>
                  <p class="font-display text-xl font-extrabold text-ink-900">${formatNumber(materialsCompleted)} materi</p>
                  <p class="text-[11px] text-slate-500">Tetap selesai</p>
                </div>
                <div>
                  <p class="font-display text-xl font-extrabold text-ink-900">${formatNumber(quizzesSubmitted)} kuis</p>
                  <p class="text-[11px] text-slate-500">Total selesai</p>
                </div>
              </div>
            </div>

            <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card">
              <div class="flex items-center justify-between">
                <span class="font-display text-sm font-extrabold text-ink-900">Nyawa ${escapeHtml(subjectName)}</span>
                <span class="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-extrabold text-rose-700">${lives}/${maxLives}</span>
              </div>
              <div class="mt-2.5 flex items-center gap-1.5">
                ${renderHeartsInline(lives, maxLives, 'h-6 w-6')}
              </div>
              <p class="mt-2.5 text-xs text-slate-600">Pulih 1 nyawa tiap 5 menit.</p>
              <p class="mt-0.5 text-[11px] text-slate-400">Terpisah per mata pelajaran • Maks. ${maxLives}</p>
              <p class="mt-3 text-xs leading-relaxed text-slate-600">
                ${livesLost > 0
                  ? `${livesLost} nyawa ${escapeHtml(subjectName)} berkurang pada sesi ini. Jawaban benar tidak mengurangi nyawa.`
                  : `Tidak ada nyawa ${escapeHtml(subjectName)} yang berkurang pada sesi ini. Pertahankan ketelitianmu!`}
              </p>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  renderReview(state) {
    const user = state.user || {};
    const quiz = state.quiz || {};
    const summary = quiz.summary || {};
    const score = summary.score || {};
    const reward = summary.reward || {};

    const answers = Array.isArray(summary.answers) ? summary.answers : [];
    if (!answers.length) return this.renderSummary(state);

    const questions = Array.isArray(quiz.attempt?.questions) ? quiz.attempt.questions : [];
    const questionMap = new Map(questions.map(q => [Number(q.id), q]));

    const activeIndex = Math.max(0, Math.min(answers.length - 1, Number(quiz.reviewIndex || 0)));
    const answer = answers[activeIndex];
    const question = questionMap.get(Number(answer.question_id)) || {};

    const total = Math.max(1, Number(score.total || answers.length));
    const correct = Number(score.correct || 0);
    const percent = Math.round(Number(score.percent || 0));
    const xpGained = Number(reward.xp_gained || 0);
    const totalXp = Number(user.totalXp || 0);
    const levelAfter = Number(reward.level_after || user.level || 1);
    const rankName = user.rank || 'Bronze';

    const materialId = Number(quiz.material?.id || quiz.materialId || 0);
    const materialObj = (state.quest?.materials || []).find(m => Number(m.id) === materialId) || null;
    const subjectId = Number(quiz.subject?.id || materialObj?.subject_id || 0);
    const subjectObj = (state.quest?.subjects || []).find(s => Number(s.id) === subjectId) || null;
    const materialTitle = quiz.material?.title || materialObj?.title || 'Materi';
    const subjectName = quiz.subject?.name || materialObj?.subject || subjectObj?.name || 'Kuis';
    const subjectIcon = subjectObj?.icon || subjectEmoji(subjectName);
    const isMaterialCompleted = Boolean(materialObj?.is_completed);

    const pad2 = (n) => String(n).padStart(2, '0');

    const selectorButtons = answers.map((item, idx) => {
      const isSelected = idx === activeIndex;
      const itemCorrect = item.is_correct === true;
      const baseClass = itemCorrect
        ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100/80'
        : 'bg-rose-50 text-rose-700 hover:bg-rose-100/80';
      const activeBorder = isSelected
        ? (itemCorrect ? 'ring-2 ring-emerald-600' : 'ring-2 ring-rose-500')
        : 'border border-transparent';

      return `
        <button type="button" data-action="select-review-question" data-index="${idx}"
          class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 font-display text-xs font-extrabold transition ${baseClass} ${activeBorder}">
          <span>${pad2(item.order || idx + 1)}</span>
          <span>${itemCorrect ? '✓' : '✕'}</span>
        </button>
      `;
    }).join('');

    const isCorrect = answer.is_correct === true;
    const isUnanswered = answer.is_correct === null || answer.is_correct === undefined;
    const attempts = Number(answer.attempts || 0);
    const questionXp = isCorrect ? 10 : 0;

    const statusBadge = isCorrect
      ? `<span class="rounded-full bg-emerald-50 px-3.5 py-1 text-[11px] font-extrabold text-emerald-700">SOAL ${pad2(answer.order || activeIndex + 1)} • Benar</span>`
      : (isUnanswered
        ? `<span class="rounded-full bg-slate-100 px-3.5 py-1 text-[11px] font-extrabold text-slate-600">SOAL ${pad2(answer.order || activeIndex + 1)} • Tidak dijawab</span>`
        : `<span class="rounded-full bg-rose-50 px-3.5 py-1 text-[11px] font-extrabold text-rose-700">SOAL ${pad2(answer.order || activeIndex + 1)} • Selesai salah</span>`);

    const options = Array.isArray(question.options) ? question.options : [];
    const selectedKey = String(answer.selected_option || '').toUpperCase();
    const correctKey = String(answer.correct_option || '').toUpperCase();

    const findOptionText = (key) => {
      const found = options.find((opt, idx) => String(opt.key || String.fromCharCode(65 + idx)).toUpperCase() === key);
      return found ? (found.text || found.label || '') : '';
    };

    const optionsHtml = options.length > 0
      ? options.map((opt, idx) => {
        const key = String(opt.key || String.fromCharCode(65 + idx)).toUpperCase();
        const text = opt.text || opt.label || String(opt);
        const isKeyCorrect = key === correctKey;
        const isKeySelected = key === selectedKey;

        let cardCls = 'border-slate-200 bg-white';
        let badgeCls = 'bg-slate-100 text-ink-900';
        let rightLabel = '';

        if (isKeyCorrect && isKeySelected) {
          cardCls = 'border-2 border-emerald-500 bg-emerald-50/50';
          badgeCls = 'bg-emerald-600 text-white';
          rightLabel = '<span class="ml-auto shrink-0 text-xs font-extrabold text-emerald-700">✓ Jawabanmu benar</span>';
        } else if (isKeyCorrect) {
          cardCls = 'border-2 border-emerald-500 bg-emerald-50/50';
          badgeCls = 'bg-emerald-600 text-white';
          rightLabel = '<span class="ml-auto shrink-0 text-xs font-extrabold text-emerald-700">Kunci jawaban</span>';
        } else if (isKeySelected) {
          cardCls = 'border-2 border-rose-300 bg-rose-50/50';
          badgeCls = 'bg-rose-600 text-white';
          rightLabel = '<span class="ml-auto shrink-0 text-xs font-extrabold text-rose-700">Jawabanmu • Salah</span>';
        }

        return `
          <div class="flex items-center gap-3.5 rounded-2xl border px-4 py-3.5 ${cardCls}">
            <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display text-xs font-extrabold ${badgeCls}">${escapeHtml(key)}</span>
            <span class="text-sm font-bold text-ink-900">${escapeHtml(text)}</span>
            ${rightLabel}
          </div>
        `;
      }).join('')
      : `
        <div class="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs font-bold text-slate-600">
          Jawabanmu: <span class="text-ink-900">${escapeHtml(selectedKey || '—')}</span> · Kunci jawaban: <span class="text-emerald-700">${escapeHtml(correctKey || '—')}</span>
        </div>
      `;

    const wrongNoteBox = !isCorrect
      ? `
        <div class="mt-4 rounded-2xl border border-amber-100 bg-amber-50/80 p-4">
          <p class="text-xs font-extrabold text-amber-900">Letak kekeliruannya</p>
          <p class="mt-1 text-xs leading-relaxed text-slate-700">
            ${selectedKey
              ? `Kamu memilih opsi ${escapeHtml(selectedKey)}${findOptionText(selectedKey) ? ` (${escapeHtml(findOptionText(selectedKey))})` : ''}, sedangkan kunci jawaban yang tepat adalah ${escapeHtml(correctKey)}${findOptionText(correctKey) ? ` (${escapeHtml(findOptionText(correctKey))})` : ''}.`
              : `Soal ini belum sempat terjawab sebelum sesi berakhir. Kunci jawaban yang tepat adalah ${escapeHtml(correctKey)}${findOptionText(correctKey) ? ` (${escapeHtml(findOptionText(correctKey))})` : ''}.`}
          </p>
        </div>
      `
      : '';

    const reportBox = answer.question_id
      ? `
        <div class="mt-4 border-t border-slate-100 pt-3" data-report-form>
          <details>
            <summary class="cursor-pointer text-[11px] font-extrabold text-rose-600">Laporkan soal ini</summary>
            <div class="mt-2 flex flex-col gap-2 sm:flex-row">
              <select data-report-reason class="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-bold text-slate-600">
                <option value="wrong_key">Kunci jawaban diduga salah</option>
                <option value="unclear">Soal/opsi tidak jelas</option>
                <option value="typo">Salah ketik</option>
                <option value="off_topic">Tidak sesuai materi</option>
                <option value="other">Lainnya</option>
              </select>
              <input data-report-note type="text" maxlength="2000" placeholder="Catatan (opsional)"
                class="min-w-0 flex-1 rounded-xl border border-slate-200 px-2 py-1.5 text-[11px] text-slate-700" />
              <button type="button" data-action="report-question" data-question="${Number(answer.question_id)}"
                class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-extrabold text-rose-700 transition hover:bg-rose-100">
                Kirim laporan
              </button>
            </div>
          </details>
        </div>
      `
      : '';

    const chatMessages = Array.isArray(quiz.reviewChat) ? quiz.reviewChat : [];
    const defaultAiGreeting = `Tanyakan bagian yang masih membingungkan dari Soal ${pad2(answer.order || activeIndex + 1)}. Aku akan bantu menjelaskan langkahnya secara bertahap.`;
    const chatHtml = chatMessages.length > 0
      ? chatMessages.map(msg => (
        msg.role === 'user'
          ? `<div class="ml-auto max-w-[90%] rounded-2xl rounded-tr-sm bg-brand-700 px-3.5 py-2.5 text-xs leading-relaxed text-white">${escapeHtml(msg.text)}</div>`
          : `<div class="max-w-[95%] rounded-2xl rounded-tl-sm border border-brand-100 bg-brand-50/50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 whitespace-pre-line">${escapeHtml(msg.text)}</div>`
      )).join('')
      : `<div class="rounded-2xl border border-brand-100 bg-brand-50/50 px-3.5 py-3 text-xs leading-relaxed text-slate-700">${escapeHtml(defaultAiGreeting)}</div>`;

    return `
      <div class="mx-auto max-w-6xl space-y-5">
        <div>
          <div class="flex items-center gap-1.5 text-xs font-extrabold text-brand-700">
            <button type="button" data-action="quiz-back-to-list" class="cursor-pointer hover:underline">Kuis</button>
            <span class="text-slate-400">/</span>
            <button type="button" data-action="quiz-back-to-summary" class="cursor-pointer hover:underline">Hasil Kuis</button>
            <span class="text-slate-400">/</span>
            <span>Pembahasan</span>
          </div>
          <div class="mt-2 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <h1 class="font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">Pahami langkahnya, bukan hanya jawabannya</h1>
              <p class="mt-1 text-sm text-slate-600">Pembahasan ${escapeHtml(materialTitle)} • Sesi selesai • Riwayat jawaban tidak bisa diubah</p>
            </div>
            <span class="inline-flex self-start rounded-full bg-brand-100 px-4 py-1.5 font-display text-xs font-extrabold text-brand-700">
              ${escapeHtml(jenjangText(user))}
            </span>
          </div>
        </div>

        <div class="flex flex-col justify-between gap-3 rounded-2xl border border-brand-100 bg-white px-5 py-3.5 shadow-xs sm:flex-row sm:items-center">
          <div class="flex flex-wrap items-center gap-3 text-xs">
            <span class="rounded-full bg-emerald-50 px-3 py-1 font-extrabold text-emerald-700">${correct}/${total} benar • Skor ${percent}</span>
            <span class="font-extrabold text-ink-900">+${formatNumber(xpGained)} XP sesi • Total ${formatNumber(totalXp)} XP • Level ${levelAfter} ${escapeHtml(rankName)}</span>
          </div>
          <span class="text-xs font-semibold text-slate-400">Pembahasan & AI: tanpa XP tambahan</span>
        </div>

        <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-display text-base font-extrabold text-ink-900">Tinjau jawabanmu</h2>
            <div class="flex items-center gap-3 text-xs font-bold text-slate-500">
              <span>✕ Salah</span>
              <span>✓ Benar</span>
            </div>
          </div>
          <div class="mt-3 flex flex-wrap gap-2">
            ${selectorButtons}
          </div>
        </div>

        <div class="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div class="lg:col-span-8">
            <div class="rounded-3xl border border-brand-100 bg-white p-6 shadow-card">
              <div class="flex flex-wrap items-center justify-between gap-2">
                ${statusBadge}
                <span class="text-xs font-bold text-slate-500">${attempts}/2 percobaan • ${questionXp} XP</span>
              </div>

              <h3 class="mt-4 font-display text-xl font-extrabold leading-snug text-ink-900">
                ${escapeHtml(question.question_text || `Soal ${answer.order || activeIndex + 1}`)}
              </h3>

              <div class="mt-5 space-y-2.5">
                ${optionsHtml}
              </div>

              <div class="mt-5 rounded-2xl border border-brand-100/70 bg-brand-50/60 p-5">
                <p class="font-display text-base font-extrabold text-ink-900">Pembahasan</p>
                <p class="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-700 sm:text-sm">
                  ${escapeHtml(answer.explanation || 'Pembahasan untuk soal ini belum tersedia.')}
                </p>
                ${answer.hint ? `<p class="mt-3 text-xs text-slate-600"><span class="font-extrabold text-brand-700">Petunjuk soal:</span> ${escapeHtml(answer.hint)}</p>` : ''}
              </div>

              ${wrongNoteBox}
              ${reportBox}

              <div class="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
                <button type="button" data-action="quiz-back-to-summary"
                  class="cursor-pointer text-xs font-extrabold text-brand-700 hover:underline">
                  ← Kembali ke Hasil
                </button>
                <div class="flex items-center gap-2">
                  ${activeIndex > 0 ? `
                    <button type="button" data-action="select-review-question" data-index="${activeIndex - 1}"
                      class="cursor-pointer rounded-2xl border border-slate-200 px-4 py-2 font-display text-xs font-extrabold text-slate-600 transition hover:bg-slate-50">
                      ← Soal ${pad2(activeIndex)}
                    </button>
                  ` : ''}
                  ${activeIndex < answers.length - 1 ? `
                    <button type="button" data-action="select-review-question" data-index="${activeIndex + 1}"
                      class="cursor-pointer rounded-2xl border-2 border-brand-700 px-4 py-2 font-display text-xs font-extrabold text-brand-700 transition hover:bg-brand-50">
                      Pembahasan Soal ${pad2(activeIndex + 2)} →
                    </button>
                  ` : ''}
                </div>
              </div>
            </div>
          </div>

          <div class="space-y-5 lg:col-span-4">
            <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card">
              <div class="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div class="flex items-center gap-2.5">
                  <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-lg">🦉</span>
                  <div>
                    <p class="font-display text-sm font-extrabold text-ink-900">AI Tutor</p>
                    <p class="text-[11px] font-bold text-emerald-700">Refleksi setelah kuis</p>
                  </div>
                </div>
                <button type="button" data-action="go" data-route="/ai-tutor" title="Buka AI Tutor penuh"
                  class="cursor-pointer text-xs font-bold text-slate-400 hover:text-brand-700">↗</button>
              </div>

              <div class="mt-4 max-h-64 space-y-2.5 overflow-y-auto pr-1">
                ${chatHtml}
                ${quiz.reviewChatLoading ? '<p class="text-[11px] font-bold text-brand-700">AI Tutor sedang mengetik...</p>' : ''}
              </div>

              <p class="mt-3 text-xs text-slate-500">Pesan dikirim ke penyedia AI. Jangan sertakan data pribadi.</p>
              <form data-review-chat-form class="mt-4 flex items-center gap-2">
                <input type="text" data-review-chat-input placeholder="Tulis langkah yang kamu pahami..."
                  class="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-ink-900 outline-none focus:border-brand-400"
                  ${quiz.reviewChatLoading ? 'disabled' : ''} />
                <button type="submit"
                  class="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-brand-700 text-sm font-extrabold text-white transition hover:bg-brand-600 disabled:opacity-50"
                  ${quiz.reviewChatLoading ? 'disabled' : ''}>
                  ↑
                </button>
              </form>
            </div>

            <p class="px-1 text-[11px] text-slate-400">AI bisa keliru. Cocokkan dengan materi atau tanyakan kepada guru.</p>

            <div class="px-1">
              <p class="text-xs font-extrabold text-brand-700">Refleksi, bukan mengulang kuis</p>
              <p class="mt-1 text-xs leading-relaxed text-slate-600">Sesi sudah selesai. Bertanya ke AI tidak mengubah jawaban, skor, atau XP yang sudah tersimpan.</p>
            </div>

            <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card">
              <div class="flex items-center gap-3">
                <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-brand-100 bg-brand-50 text-xl">${escapeHtml(subjectIcon)}</span>
                <div class="min-w-0">
                  <p class="font-display text-sm font-extrabold text-ink-900">${escapeHtml(subjectName)}</p>
                  <p class="truncate text-xs text-brand-700">${escapeHtml(materialTitle)}</p>
                </div>
              </div>

              <div class="mt-4 flex items-center justify-between text-xs font-extrabold">
                <span class="${isMaterialCompleted ? 'text-brand-700' : 'text-slate-600'}">${isMaterialCompleted ? 'Materi terkait selesai' : 'Materi belum selesai'}</span>
                <span class="text-brand-700">${isMaterialCompleted ? '100%' : '0%'}</span>
              </div>
              <div class="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div class="h-full rounded-full ${isMaterialCompleted ? 'bg-emerald-600' : 'bg-slate-300'} transition-all duration-300" style="width:${isMaterialCompleted ? 100 : 0}%"></div>
              </div>

              <button type="button" data-action="open-material" data-subject="${subjectId}" data-material="${materialId}" data-step="1"
                class="mt-4 w-full cursor-pointer rounded-2xl border-2 border-brand-700 py-2.5 font-display text-xs font-extrabold text-brand-700 transition hover:bg-brand-50 sm:text-sm">
                ${isMaterialCompleted ? 'Baca Ulang Materi' : 'Buka Materi'}
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  renderOutOfLivesSummary(state) {
    const user = state.user || {};
    const quiz = state.quiz || {};
    const summary = quiz.summary || {};
    const score = summary.score || {};
    const reward = summary.reward || {};

    const answers = Array.isArray(summary.answers) ? summary.answers : [];
    const questions = Array.isArray(quiz.attempt?.questions) ? quiz.attempt.questions : [];
    const questionMap = new Map(questions.map(q => [Number(q.id), q]));

    const total = Math.max(1, Number(score.total || answers.length || quiz.totalQuestions || 5));
    const correct = Number(score.correct || 0);
    const unanswered = Number(score.unanswered || 0);
    const encounteredAnswers = answers.filter(a => Number(a.attempts || 0) > 0);
    const encounteredCount = encounteredAnswers.length || Math.max(0, total - unanswered);
    const unattemptedAnswers = answers.filter(a => Number(a.attempts || 0) === 0);

    const lastEncountered = encounteredAnswers[encounteredAnswers.length - 1] || null;
    const stoppedOrder = Number(lastEncountered?.order || encounteredCount || 1);

    const xpGained = Number(reward.xp_gained || 0);
    const lives = Number(reward.lives ?? quiz.lives ?? 0);
    const maxLives = Number(quiz.maxLives || 3);

    const firstName = user.firstName || 'Petualang';
    const fullName = user.fullName || firstName;
    const levelAfter = Number(reward.level_after || user.level || 1);
    const rankName = user.rank || 'Bronze';
    const rankIcon = state.progressSummary?.rank?.icon || '🏅';
    const totalXpAfter = Number(user.totalXp || 0);
    const xpBefore = Math.max(0, totalXpAfter - xpGained);
    const xpIntoLevel = Number(user.xp || 0);
    const nextLevelXp = Number(user.nextLevelXp || 100);
    const xpPct = xpPercent(user);
    const xpRemaining = Math.max(0, nextLevelXp - xpIntoLevel);

    const materialId = Number(quiz.material?.id || quiz.materialId || 0);
    const materialObj = (state.quest?.materials || []).find(m => Number(m.id) === materialId) || null;
    const subjectId = Number(quiz.subject?.id || materialObj?.subject_id || 0);
    const subjectObj = (state.quest?.subjects || []).find(s => Number(s.id) === subjectId) || null;
    const materialTitle = quiz.material?.title || materialObj?.title || 'Materi';
    const subjectName = quiz.subject?.name || materialObj?.subject || subjectObj?.name || 'Kuis';
    const subjectIcon = subjectObj?.icon || subjectEmoji(subjectName);
    const isMaterialCompleted = Boolean(materialObj?.is_completed);

    const progress = state.progressSummary || {};
    const materialsCompleted = Number(
      progress.materials_completed ?? (state.quest?.materials || []).filter(m => m.is_completed).length
    );
    const quizzesSubmitted = Number(progress.quizzes_submitted || 0);

    const pad2 = (n) => String(n).padStart(2, '0');
    const correctOrders = answers.filter(a => a.is_correct === true).map(a => pad2(a.order || 0));
    const formatOrderSummary = (orders, emptyText) => {
      if (!orders.length) return emptyText;
      if (orders.length === 1) return `Soal ${orders[0]}`;
      if (orders.length <= 3) return `Soal ${orders.join(', ')}`;
      return `Soal ${orders[0]}–${orders[orders.length - 1]}`;
    };

    const encounteredRows = encounteredAnswers.map((ans, idx) => {
      const q = questionMap.get(Number(ans.question_id)) || {};
      const order = Number(ans.order || idx + 1);
      const isCorrect = ans.is_correct === true;
      const attempts = Number(ans.attempts || 0);
      const isStoppedRow = !isCorrect && idx === encounteredAnswers.length - 1 && !ans.is_resolved;

      const badgeCls = isCorrect ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700';
      const statusText = isCorrect
        ? `Benar • ${attempts === 1 ? 'Percobaan pertama' : `${attempts} percobaan`}`
        : (isStoppedRow
          ? 'Terhenti saat nyawa habis • Tidak dilanjutkan'
          : `Salah • ${attempts} percobaan`);
      const titleText = isStoppedRow
        ? 'Terhenti saat nyawa habis'
        : (q.question_text || `Soal ${pad2(order)}`);
      const xpText = isCorrect ? '+10 XP' : '0 XP';
      const xpCls = isCorrect ? 'text-emerald-700' : 'text-slate-500';

      return `
        <div class="flex items-center justify-between gap-4 border-b border-slate-100 py-3.5 last:border-b-0">
          <div class="flex min-w-0 items-center gap-3.5">
            <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-display text-xs font-extrabold ${badgeCls}">${pad2(order)}</span>
            <div class="min-w-0">
              <p class="truncate font-display text-sm font-extrabold text-ink-900">${escapeHtml(titleText)}</p>
              <p class="mt-0.5 text-xs text-slate-500">${escapeHtml(statusText)}</p>
            </div>
          </div>
          <span class="shrink-0 font-display text-sm font-extrabold ${xpCls}">${xpText}</span>
        </div>
      `;
    }).join('');

    const unattemptedNote = unattemptedAnswers.length > 0
      ? `<p class="mt-3 text-xs text-slate-500">Soal ${pad2(unattemptedAnswers[0].order || encounteredCount + 1)}–${pad2(total)} • ${unattemptedAnswers.length} soal belum dikerjakan.</p>`
      : '';

    return `
      <div class="mx-auto max-w-6xl space-y-6">
        <div>
          <div class="flex items-center gap-1.5 text-xs font-extrabold text-brand-700">
            <button type="button" data-action="quiz-back-to-list" class="cursor-pointer hover:underline">Kuis</button>
            <span class="text-slate-400">/</span>
            <span class="truncate">${escapeHtml(materialTitle)}</span>
          </div>
          <div class="mt-2 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <h1 class="font-display text-2xl font-extrabold text-ink-900 sm:text-3xl">Istirahat sebentar, ${escapeHtml(firstName)}</h1>
              <p class="mt-1 text-sm text-slate-600">${escapeHtml(materialTitle)} • ${escapeHtml(subjectName)} • Ringkasan parsial, bukan hasil kuis lengkap</p>
            </div>
            <span class="inline-flex self-start rounded-full bg-brand-100 px-4 py-1.5 font-display text-xs font-extrabold text-brand-700">
              ${escapeHtml(jenjangText(user))}
            </span>
          </div>
        </div>

        <div class="px-1">
          <p class="text-xs font-extrabold text-brand-700">Ringkasan sesi • Terhenti di soal ${pad2(stoppedOrder)}</p>
          <p class="mt-1 text-xs text-slate-600">Sesi berhenti di soal ${pad2(stoppedOrder)} setelah nyawa ${escapeHtml(subjectName)} habis. Hasil dan XP yang sudah kamu peroleh tetap tercatat.</p>
        </div>

        <div class="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div class="space-y-6 lg:col-span-8">
            <div class="rounded-3xl border border-brand-100 bg-white p-6 shadow-card">
              <div class="flex items-start gap-4">
                <span class="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                  <svg class="h-8 w-8" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"/>
                  </svg>
                </span>
                <div>
                  <span class="inline-block rounded-full bg-rose-50 px-3 py-0.5 text-xs font-extrabold text-rose-700">Kuis Terhenti</span>
                  <h2 class="mt-1.5 font-display text-2xl font-extrabold text-ink-900">Nyawa ${escapeHtml(subjectName)} kamu habis</h2>
                  <p class="mt-1 text-xs text-slate-600">Kuis langsung berhenti saat nyawa habis pada soal ${pad2(stoppedOrder)}.</p>
                </div>
              </div>

              <div class="mt-6 grid gap-3 sm:grid-cols-3">
                <div class="rounded-2xl bg-brand-50/50 p-4">
                  <p class="font-display text-xl font-extrabold text-ink-900">${encounteredCount} soal</p>
                  <p class="mt-0.5 text-xs text-slate-500">Dijumpai dari ${total} soal</p>
                </div>
                <div class="rounded-2xl bg-brand-50/50 p-4">
                  <p class="font-display text-xl font-extrabold text-emerald-700">${correct} benar</p>
                  <p class="mt-0.5 text-xs text-slate-500">${escapeHtml(formatOrderSummary(correctOrders, 'Belum ada'))}</p>
                </div>
                <div class="rounded-2xl bg-brand-50/50 p-4">
                  <p class="font-display text-xl font-extrabold text-brand-700">+${formatNumber(xpGained)} XP</p>
                  <p class="mt-0.5 text-xs text-slate-500">XP sesi yang tersimpan</p>
                </div>
              </div>

              <div class="mt-5 rounded-2xl border border-brand-100/70 bg-brand-50/60 p-4">
                <p class="text-xs font-extrabold text-brand-700">Usahamu tetap tercatat</p>
                <p class="mt-1 text-xs leading-relaxed text-slate-600">
                  ${formatNumber(xpBefore)} XP sebelum sesi + ${formatNumber(xpGained)} XP sesi = ${formatNumber(totalXpAfter)} XP.
                  Total ${formatNumber(quizzesSubmitted)} kuis dan ${formatNumber(materialsCompleted)} materi selesai.
                </p>
              </div>
            </div>

            <div class="rounded-3xl border border-brand-100 bg-white p-6 shadow-card">
              <h2 class="font-display text-xl font-extrabold text-ink-900">Sampai di mana petualanganmu?</h2>
              <div class="mt-3">
                ${encounteredRows}
              </div>
              ${unattemptedNote}

              <div class="mt-5 flex flex-wrap items-center gap-3">
                <button type="button" data-action="open-material" data-subject="${subjectId}" data-material="${materialId}" data-step="1"
                  class="cursor-pointer rounded-2xl bg-brand-700 px-5 py-2.5 font-display text-sm font-extrabold text-white shadow-btn transition hover:bg-brand-600">
                  Pelajari Materi
                </button>
              </div>

              <div class="mt-5 border-t border-slate-100 pt-4">
                <button type="button" data-action="quiz-back-to-list"
                  class="cursor-pointer text-xs font-extrabold text-brand-700 hover:underline">
                  ← Kembali ke Katalog
                </button>
              </div>
            </div>
          </div>

          <div class="space-y-5 lg:col-span-4">
            <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card">
              <div class="flex items-center justify-between">
                <span class="font-display text-sm font-extrabold text-ink-900">Nyawa ${escapeHtml(subjectName)}</span>
                <span class="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-extrabold text-rose-700">${lives}/${maxLives}</span>
              </div>
              <div class="mt-2.5 flex items-center gap-1.5">
                ${renderHeartsInline(lives, maxLives, 'h-6 w-6')}
              </div>
              <p class="mt-2.5 text-xs text-slate-600">1 nyawa pulih dalam 5 menit.</p>
              <p class="mt-0.5 text-[11px] text-slate-400">Terpisah per mata pelajaran • Maks. ${maxLives}</p>

              <div class="mt-4 rounded-2xl border border-amber-100 bg-amber-50/80 p-4">
                <p class="text-xs font-extrabold text-amber-900">Materi tetap terbuka</p>
                <p class="mt-1 text-xs leading-relaxed text-slate-600">
                  Kuis belum bisa dimulai lagi saat nyawa ${escapeHtml(subjectName)} 0. Nyawa mata pelajaran lain tidak terpengaruh.
                </p>
              </div>
            </div>

            <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card">
              <div class="flex items-center gap-3">
                <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-2xl ring-1 ring-amber-200/70">${escapeHtml(rankIcon)}</span>
                <div class="min-w-0">
                  <p class="truncate font-display text-base font-extrabold text-ink-900">${escapeHtml(fullName)}</p>
                  <p class="text-xs text-slate-500">Level ${levelAfter} • Rank ${escapeHtml(rankName)}</p>
                </div>
              </div>

              <div class="mt-4 rounded-2xl bg-brand-50/70 p-3.5">
                <div class="flex items-center justify-between gap-2 text-[11px] font-extrabold">
                  <span class="text-ink-900">Level ${levelAfter} • ${escapeHtml(rankName)}</span>
                  <span class="text-brand-700">${formatNumber(totalXpAfter)} XP • ${formatNumber(xpIntoLevel)}/${formatNumber(nextLevelXp)} ke Lv. ${levelAfter + 1}</span>
                </div>
                <div class="mt-2 h-2 w-full overflow-hidden rounded-full bg-brand-100">
                  <div class="h-full rounded-full bg-brand-700 transition-all duration-300" style="width:${xpPct}%"></div>
                </div>
                <div class="mt-2.5 flex items-center justify-between text-[11px] font-bold text-slate-600">
                  <span class="inline-flex items-center gap-0.5">${renderHeartsInline(lives, maxLives, 'h-3.5 w-3.5')}</span>
                  <span>Nyawa ${escapeHtml(subjectName)} ${lives}/${maxLives}</span>
                </div>
              </div>

              <div class="mt-3 text-xs leading-relaxed text-slate-600">
                <p>${formatNumber(xpIntoLevel)}/${formatNumber(nextLevelXp)} XP • ${xpPct}% ke Level ${levelAfter + 1}</p>
                <p>Sisa ${formatNumber(xpRemaining)} XP menuju Level ${levelAfter + 1}.</p>
              </div>
            </div>

            <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card">
              <div class="flex items-center gap-3">
                <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-brand-100 bg-brand-50 text-xl">${escapeHtml(subjectIcon)}</span>
                <div class="min-w-0">
                  <p class="font-display text-sm font-extrabold text-ink-900">${escapeHtml(subjectName)}</p>
                  <p class="truncate text-xs text-brand-700">${escapeHtml(materialTitle)}</p>
                </div>
              </div>

              <div class="mt-4 flex items-center justify-between text-xs font-extrabold">
                <span class="${isMaterialCompleted ? 'text-brand-700' : 'text-slate-600'}">${isMaterialCompleted ? 'Materi terkait selesai' : 'Materi belum selesai'}</span>
                <span class="text-brand-700">${isMaterialCompleted ? '100%' : '0%'}</span>
              </div>
              <div class="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div class="h-full rounded-full ${isMaterialCompleted ? 'bg-emerald-600' : 'bg-slate-300'} transition-all duration-300" style="width:${isMaterialCompleted ? 100 : 0}%"></div>
              </div>

              <button type="button" data-action="open-material" data-subject="${subjectId}" data-material="${materialId}" data-step="1"
                class="mt-4 w-full cursor-pointer rounded-2xl border-2 border-brand-700 py-2.5 font-display text-xs font-extrabold text-brand-700 transition hover:bg-brand-50 sm:text-sm">
                ${isMaterialCompleted ? 'Baca Ulang Materi' : 'Buka Materi'}
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }
}
