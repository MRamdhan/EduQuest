/**
 * QuizView — tampilan kuis berbasis data backend.
 * View hanya menggambar state; aturan kuis ada di QuizModel/backend.
 */
import { escapeHtml } from '../core/dom.js';
import { formatDate, formatNumber, jenjangText } from '../core/format.js';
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
      return;
    }
    if (quiz.phase === 'question') {
      this.root.innerHTML = this.renderQuestion(state);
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
      const subjectName = material.subject || subject?.name || 'Materi';
      const submittedAttempt = submittedByMaterial.get(id) || null;
      const inProgressAttempt = inProgressByMaterial.get(id) || null;

      let status = 'locked';
      if (submittedAttempt) {
        status = 'completed';
      } else if (material.is_completed || inProgressAttempt) {
        status = 'ready';
      }

      const priority = status === 'ready' ? 0 : (status === 'locked' ? 1 : 2);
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
    const metaText = item.status === 'completed' && item.attempt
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
        <button type="button" disabled
          class="mt-4 w-full cursor-default rounded-2xl border border-slate-200 bg-slate-50 py-2.5 font-display text-sm font-extrabold text-slate-500">
          Selesai
        </button>
      `;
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
        <button type="button" data-action="start-quiz" data-material="${item.id}"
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
      <article class="flex flex-col justify-between rounded-3xl border border-brand-100 bg-white p-5 shadow-xs transition hover:border-brand-200">
        <div>
          <div class="flex items-start gap-3">
            <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-brand-100 bg-brand-50 text-xl">${escapeHtml(item.icon)}</span>
            <div class="min-w-0">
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
    return filtered.map(item => this.renderQuizCard(item)).join('');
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
      <div class="mx-auto max-w-6xl space-y-6">
        <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <h1 class="font-display text-3xl font-extrabold text-ink-900">Kuis</h1>
            <p class="mt-1 text-sm text-slate-600">Tuntaskan tantangan quest yang terbuka dan pantau hasil kuis sebelumnya.</p>
          </div>
          <span class="inline-flex self-start rounded-full bg-brand-100 px-4 py-1.5 font-display text-xs font-extrabold text-brand-700">
            ${escapeHtml(jenjangText(user))}
          </span>
        </div>

        <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card sm:p-6">
          <div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div class="flex items-start gap-4">
              <span class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <svg class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"/>
                </svg>
              </span>
              <div>
                <h2 class="font-display text-lg font-extrabold text-ink-900 sm:text-xl">
                  ${readyItems.length > 0 ? `Ada ${readyItems.length} kuis siap dikerjakan` : 'Belum ada kuis siap dikerjakan'}
                </h2>
                <p class="mt-0.5 text-xs text-slate-600 sm:text-sm">${escapeHtml(readySummaryText)}</p>
              </div>
            </div>
            ${featured ? `
              <button type="button" data-action="start-quiz" data-material="${featured.id}"
                class="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand-700 px-5 py-2.5 font-display text-sm font-extrabold text-white shadow-btn transition hover:bg-brand-600">
                Mulai Kuis
                <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
              </button>
            ` : `
              <button type="button" data-action="go" data-route="/quest"
                class="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand-700 px-5 py-2.5 font-display text-sm font-extrabold text-white shadow-btn transition hover:bg-brand-600">
                Jelajahi Quest
                <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
              </button>
            `}
          </div>

          <div class="mt-4 flex flex-col justify-between gap-2 rounded-2xl bg-brand-50/70 px-4 py-3 text-xs sm:flex-row sm:items-center">
            <div class="flex items-center gap-2 text-slate-700">
              <span>${featured ? escapeHtml(featured.icon) : '🎯'}</span>
              <span>
                ${featured
                  ? `Lanjutkan dengan <span class="font-bold text-ink-900">${escapeHtml(featured.title)}</span>: ${featured.questionCount} soal tingkat ${escapeHtml(featured.difficultyLabel.toLowerCase())}, maksimal ${featured.maxXp} XP.`
                  : 'Selesaikan materi di Quest untuk membuka tantangan kuis dan meraih XP tambahan.'}
              </span>
            </div>
            <span class="shrink-0 font-extrabold text-brand-700">${featured ? 'Rekomendasi untukmu' : 'Tips Quest'}</span>
          </div>
        </div>

        <div>
          <h2 class="font-display text-xl font-extrabold text-ink-900">Jelajahi kuis berdasarkan materi</h2>
          <p class="mt-0.5 text-sm text-slate-600">${formatNumber(quizzesSubmitted)} kuis telah selesai. Kuis yang belum dikerjakan diprioritaskan di atas.</p>
        </div>

        <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-xs">
          <div class="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div class="flex-1">
              <label class="mb-1.5 block text-xs font-extrabold text-ink-900">Cari kuis</label>
              <div class="relative">
                <svg class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"/>
                </svg>
                <input type="search" data-quiz-search value="${escapeHtml(filter.search || '')}" placeholder="Cari judul atau topik kuis..."
                  class="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-ink-900 outline-none transition focus:border-brand-400" />
              </div>
            </div>
            <div class="sm:w-64">
              <label class="mb-1.5 block text-xs font-extrabold text-ink-900">Mata pelajaran</label>
              <select data-quiz-subject
                class="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-ink-900 outline-none transition focus:border-brand-400">
                <option value="all" ${String(filter.subjectId) === 'all' ? 'selected' : ''}>Semua mapel</option>
                ${subjectOptions}
              </select>
            </div>
          </div>

          <div class="mt-4 flex flex-wrap items-center gap-2">
            <span class="mr-1 text-xs font-extrabold text-ink-900">Status</span>
            ${statusTabs}
          </div>
        </div>

        <div class="space-y-1 text-xs leading-relaxed text-slate-500">
          <p>Level ${level} • ${formatNumber(xpIntoLevel)}/${formatNumber(nextLevelXp)} XP menuju Level ${level + 1}. Kebutuhan naik level bertambah; rank (${escapeHtml(user.rank || 'Bronze')}) menentukan akses kesulitan kuis.</p>
          <p>Total ${formatNumber(totalXp)} XP • ${formatNumber(materialsCompleted)} materi selesai • ${formatNumber(quizzesSubmitted)} kuis selesai.</p>
          <p>Nyawa terpisah per mapel (maks. ${maxLives}), pulih 1 nyawa tiap 5 menit. Jawaban salah mengurangi 1 nyawa mapel; maksimal 2 jawaban per soal. Jika nyawa habis, kuis berakhir dan ringkasan ditampilkan. Membaca materi tetap tersedia.</p>
        </div>

        <div id="quiz-cards-grid" class="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          ${this.renderQuizGridContent(items, filter)}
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
      const xp = feedback.xpGained > 0 ? ` <span class="text-emerald-700">+${feedback.xpGained} XP</span>` : '';
      return `
        <div class="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <p class="font-extrabold">Jawaban benar!${xp}</p>
          <p class="mt-1 text-xs leading-relaxed">Lanjut ke soal berikutnya. Pertahankan fokusmu!</p>
        </div>
      `;
    }

    const correctText = feedback.revealed && feedback.correctOption
      ? `<p class="mt-1 text-xs font-bold">Jawaban benar: ${escapeHtml(feedback.correctOption)}</p>`
      : '';
    const explanation = feedback.explanation
      ? `<p class="mt-2 text-xs leading-relaxed">${escapeHtml(feedback.explanation)}</p>`
      : '';

    return `
      <div class="mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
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

    const questionText = question.question_text || question.text || 'Soal tidak tersedia.';
    const options = Array.isArray(question.options) ? question.options : [];
    const feedback = quiz.feedback;
    const feedbackForCurrent = feedback && feedback.questionId === question.id;
    const selected = quiz.selectedOption;
    const total = Math.max(1, Number(quiz.totalQuestions || 0));
    const current = Math.max(1, Number(quiz.questionNumber || 1));
    const percent = Math.min(100, Math.round((Math.min(current - 1, total) / total) * 100));
    const subjectName = quiz.subject?.name || state.quest?.subjects?.find(item => item.id === quiz.subject?.id)?.name || '';
    const materialTitle = quiz.material?.title || '';
    const botName = state.user?.firstName || 'Petualang';

    const optionsHtml = options.map((option, index) => {
      const key = String(option.key || String.fromCharCode(65 + index)).toUpperCase();
      const text = option.text || option.label || String(option);
      const isSelected = selected === key;
      const isRevealedCorrect = feedbackForCurrent && feedback.revealed && feedback.correctOption === key;
      const isRevealedWrong = feedbackForCurrent && feedback.revealed && isSelected && feedback.correctOption !== key;

      let classes = 'border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50/40';
      if (isSelected) classes = 'border-brand-500 bg-brand-50 ring-2 ring-brand-200';
      if (isRevealedCorrect) classes = 'border-emerald-400 bg-emerald-50';
      if (isRevealedWrong) classes = 'border-rose-300 bg-rose-50';

      return `
        <button type="button" data-action="select-option" data-option="${escapeHtml(key)}"
          aria-pressed="${isSelected ? 'true' : 'false'}"
          class="group flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition ${classes} ${quiz.loading ? 'opacity-70' : ''}"
          ${quiz.loading ? 'disabled' : ''}>
          <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white font-display text-sm font-extrabold text-ink-900 group-hover:border-brand-300">${escapeHtml(key)}</span>
          <span class="pt-1.5 text-sm font-semibold leading-relaxed text-ink-900">${escapeHtml(text)}</span>
        </button>
      `;
    }).join('');

    const submitLabel = feedbackForCurrent?.retry ? 'Coba Jawaban Lain' : 'Periksa Jawaban';

    return `
      <div class="mx-auto max-w-3xl">
        ${this.renderTopBar(state, quiz, materialTitle)}
        <div class="rounded-3xl border border-brand-100 bg-white p-5 shadow-card sm:p-8">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span class="pill">${escapeHtml(subjectName || 'Kuis')}</span>
              <p class="mt-2 text-xs font-bold text-slate-400">${escapeHtml(materialTitle)}</p>
            </div>
            <span class="font-display text-sm font-extrabold text-ink-900">Soal ${current} <span class="text-slate-400">/ ${total}</span></span>
          </div>

          <div class="mt-4 h-2 w-full overflow-hidden rounded-full bg-brand-100">
            <div class="h-full rounded-full bg-brand-700 transition-all duration-300" style="width:${percent}%"></div>
          </div>

          <div class="mt-6 flex items-start gap-3">
            <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-100 text-xl">🦉</span>
            <div>
              <p class="text-xs font-extrabold uppercase tracking-wide text-brand-700">Tantangan untuk ${escapeHtml(botName)}</p>
              <h1 class="mt-1 font-display text-xl font-extrabold leading-snug text-ink-900 sm:text-2xl">${escapeHtml(questionText)}</h1>
            </div>
          </div>

          <div class="mt-6 space-y-3">${optionsHtml}</div>

          ${this.renderFeedback(quiz)}

          <div class="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p class="text-[11px] font-bold text-slate-400">Nyawa: ${Number(quiz.lives || 0)}/${Number(quiz.maxLives || 3)} · XP total: ${Number(state.user?.totalXp || 0)}</p>
            <button type="button" data-action="submit-answer" class="btn-primary w-full px-6 py-3 sm:w-auto"
              ${(!selected || quiz.loading) ? 'disabled' : ''}>
              ${quiz.loading ? 'Memeriksa...' : submitLabel}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  renderSummary(state) {
    const quiz = state.quiz;
    const summary = quiz.summary || {};
    const score = summary.score || {};
    const reward = summary.reward || {};
    const percent = Math.round(Number(score.percent || 0));
    const materialTitle = quiz.material?.title || 'Materi';
    const subjectName = quiz.subject?.name || '';
    const answers = Array.isArray(summary.answers) ? summary.answers : [];
    const questions = Array.isArray(quiz.attempt?.questions) ? quiz.attempt.questions : [];
    const questionMap = new Map(questions.map(question => [Number(question.id), question]));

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
      const correct = answer.correct_option || '—';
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
          <p class="mt-2 text-[11px] font-bold text-slate-500">Jawabanmu: <span class="text-ink-900">${escapeHtml(selected)}</span> · Kunci: <span class="text-emerald-700">${escapeHtml(correct)}</span></p>
          ${explanation}
          ${reportForm}
        </div>
      `;
    }).join('');

    const adaptation = summary.adaptation;
    const adaptationText = adaptation?.reason
      ? `<div class="mt-5 rounded-2xl border border-brand-100 bg-brand-50/60 p-4 text-xs leading-relaxed text-brand-900">
           <span class="font-extrabold">Adaptasi berikutnya:</span> ${escapeHtml(adaptation.reason)}
         </div>`
      : '';

    return `
      <div class="mx-auto max-w-3xl">
        ${this.renderTopBar(state, quiz, materialTitle)}
        <div class="overflow-hidden rounded-3xl border border-brand-100 bg-white shadow-card">
          <div class="bg-gradient-to-br from-brand-700 to-brand-900 px-6 py-8 text-center text-white sm:px-10">
            <p class="text-xs font-extrabold uppercase tracking-[0.2em] text-brand-100">Kuis Selesai</p>
            <h1 class="mt-2 font-display text-3xl font-extrabold">${percent}%</h1>
            <p class="mt-1 text-sm font-bold text-brand-100">${escapeHtml(subjectName)} · ${escapeHtml(materialTitle)}</p>
            ${reward.ended_early ? '<p class="mt-3 inline-block rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold">Sesi berakhir lebih awal karena nyawa habis.</p>' : ''}
          </div>

          <div class="p-5 sm:p-8">
            <div class="grid gap-3 sm:grid-cols-4">
              <div class="rounded-2xl bg-emerald-50 p-4 text-center"><p class="font-display text-2xl font-extrabold text-emerald-700">${Number(score.correct || 0)}</p><p class="text-[10px] font-extrabold uppercase tracking-wide text-emerald-700">Benar</p></div>
              <div class="rounded-2xl bg-rose-50 p-4 text-center"><p class="font-display text-2xl font-extrabold text-rose-700">${Number(score.wrong || 0)}</p><p class="text-[10px] font-extrabold uppercase tracking-wide text-rose-700">Salah</p></div>
              <div class="rounded-2xl bg-slate-100 p-4 text-center"><p class="font-display text-2xl font-extrabold text-slate-700">${Number(score.unanswered || 0)}</p><p class="text-[10px] font-extrabold uppercase tracking-wide text-slate-600">Kosong</p></div>
              <div class="rounded-2xl bg-brand-50 p-4 text-center"><p class="font-display text-2xl font-extrabold text-brand-700">+${Number(reward.xp_gained || 0)}</p><p class="text-[10px] font-extrabold uppercase tracking-wide text-brand-700">XP</p></div>
            </div>

            <div class="mt-5 grid gap-3 sm:grid-cols-3">
              <div class="rounded-2xl border border-slate-200 p-4">
                <p class="text-[10px] font-extrabold uppercase tracking-wide text-slate-400">Level</p>
                <p class="mt-1 font-display text-lg font-extrabold text-ink-900">${Number(reward.level_after || state.user?.level || 1)}</p>
                <p class="text-[11px] font-bold text-slate-500">${reward.leveled_up ? 'Naik level! 🎉' : 'Terus kumpulkan XP'}</p>
              </div>
              <div class="rounded-2xl border border-slate-200 p-4">
                <p class="text-[10px] font-extrabold uppercase tracking-wide text-slate-400">Nyawa tersisa</p>
                <p class="mt-1 flex items-center gap-1 font-display text-lg font-extrabold text-ink-900">${renderHeartsInline(Number(reward.lives ?? quiz.lives ?? 0), Number(quiz.maxLives || 3), 'h-4 w-4')}</p>
                <p class="text-[11px] font-bold text-slate-500">${Number(reward.lives_lost || 0)} nyawa terpakai</p>
              </div>
              <div class="rounded-2xl border border-slate-200 p-4">
                <p class="text-[10px] font-extrabold uppercase tracking-wide text-slate-400">Total soal</p>
                <p class="mt-1 font-display text-lg font-extrabold text-ink-900">${Number(score.total || questions.length || 0)}</p>
                <p class="text-[11px] font-bold text-slate-500">Satu sesi kuis</p>
              </div>
            </div>

            ${adaptationText}

            <div class="mt-6 flex flex-col gap-3 sm:flex-row">
              <button type="button" data-action="quiz-retry" class="btn-primary flex-1">Ulangi Kuis</button>
              <button type="button" data-action="quiz-exit" class="btn-outline flex-1">Kembali ke ${escapeHtml(this.returnLabel(quiz.returnPath))}</button>
            </div>

            ${answerRows ? `
              <details class="mt-6 rounded-2xl border border-slate-200 bg-slate-50/60 p-4" open>
                <summary class="cursor-pointer text-sm font-extrabold text-ink-900">Rincian Jawaban</summary>
                <div class="mt-3 space-y-3">${answerRows}</div>
              </details>
            ` : ''}

            <div class="mt-5 flex justify-center">
              <button type="button" data-action="go" data-route="/quest" class="text-xs font-extrabold text-brand-700 hover:underline">Jelajahi materi lain →</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }
}
