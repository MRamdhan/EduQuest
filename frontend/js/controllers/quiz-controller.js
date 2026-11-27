/**
 * QuizController — memulai kuis dari materi aktif dan meneruskan aksi ke model.
 */
import { BaseController } from './base-controller.js';
import { QuizView } from '../views/quiz-view.js';
import { ApiClient } from '../models/api-client.js';
import { ROUTES } from '../config/constants.js';

export class QuizController extends BaseController {
  mount() {
    this.view = new QuizView(this.root);
    // Masuk lewat navbar/URL: tampilkan pilihan kuis, bukan langsung mulai.
    if (!this.app.store.state.quiz.autoStart) this.app.models.quiz.resetState();
    this.subscribe();
    this.render();

    this.bind('input', '[data-quiz-search]', (event, target) => {
      const filter = this.app.store.state.quiz.filter;
      if (filter) filter.search = target.value || '';
      this.view.updateQuizList(this.viewData());
    });

    this.bind('change', '[data-quiz-subject]', (event, target) => {
      const filter = this.app.store.state.quiz.filter;
      if (filter) filter.subjectId = target.value || 'all';
      this.view.updateQuizList(this.viewData());
    });

    this.bind('click', '[data-action="quiz-filter-status"]', (event, target) => {
      const filter = this.app.store.state.quiz.filter;
      if (filter) filter.status = target.dataset.status || 'all';
      this.render();
    });

    this.bind('click', '[data-action="preview-quiz"]', (event, target) => {
      const materialId = Number(target.dataset.material || 0);
      if (!materialId) return;
      const quiz = this.app.models.quiz;
      quiz.state.materialId = materialId;
      quiz.state.phase = 'preview';
      quiz.state.error = null;
      this.app.store.touch();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    this.bind('click', '[data-action="quiz-back-to-list"]', () => {
      const quiz = this.app.models.quiz;
      const wasSummary = quiz.state.phase === 'summary';
      quiz.state.phase = 'idle';
      quiz.state.materialId = null;
      quiz.state.error = null;
      this.app.store.touch();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (wasSummary) {
        ApiClient.getQuizHistory()
          .then(history => {
            if (Array.isArray(history)) {
              this.app.store.state.profileQuizHistory = history;
              this.app.store.touch();
            }
          })
          .catch(() => {});
      }
    });

    this.bind('click', '[data-action="toggle-quiz-review"]', () => {
      const details = this.root?.querySelector('#quiz-review-section');
      if (!details) return;
      details.open = true;
      details.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    this.bind('click', '[data-action="confirm-start-quiz"]', async (event, target) => {
      const state = this.app.store.state;
      const quiz = this.app.models.quiz;
      if (quiz.state.loading) return;
      const materialId = Number(target.dataset.material || state.quiz.materialId || 0);
      if (!materialId) return;
      await quiz.start(materialId, state.quiz.requestedDifficulty ?? null);
    });

    this.bind('click', '[data-action="select-option"]', (event, target) => {
      this.app.models.quiz.selectOption(target.dataset.option);
    });

    this.bind('click', '[data-action="submit-answer"]', async () => {
      const result = await this.app.models.quiz.submitAnswer();
      this.showAnswerToast(result);
    });

    this.bind('click', '[data-action="next-question"]', () => {
      this.app.models.quiz.advanceQuestion();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    this.bind('click', '[data-action="quiz-retry"]', async () => {
      const result = await this.app.models.quiz.restart();
      if (result?.ok === false && result.error) {
        this.app.toast.show('Kuis Gagal Dimulai', result.error.message, '⚠️');
      } else {
        this.app.toast.show('Kuis Dimulai Ulang', 'Sesi kuis baru siap dikerjakan.', '🎯');
      }
    });

    this.bind('click', '[data-action="quiz-exit"]', () => {
      this.app.toast.show('Keluar dari Kuis', 'Kamu kembali ke halaman sebelumnya.', '👋');
      const returnPath = this.app.store.state.quiz.returnPath || ROUTES.beranda;
      this.app.go(returnPath);
    });

    this.bind('click', '[data-action="report-question"]', async (event, target) => {
      const questionId = Number(target.dataset.question || 0);
      const form = target.closest('[data-report-form]');
      const reason = form?.querySelector('[data-report-reason]')?.value || 'other';
      const note = form?.querySelector('[data-report-note]')?.value || '';

      if (!questionId) return;
      target.disabled = true;
      target.textContent = 'Mengirim...';

      const result = await this.app.models.quiz.reportQuestion(questionId, reason, note);
      if (result.ok) {
        target.textContent = '✓ Terkirim';
        this.app.toast.show(
          'Laporan Terkirim',
          'Terima kasih. Admin akan meninjau soal ini.',
          '📨'
        );
      } else {
        target.disabled = false;
        target.textContent = 'Kirim laporan';
        this.app.toast.show(
          'Laporan Gagal',
          result.error?.message || 'Coba lagi sebentar.',
          '⚠️'
        );
      }
    });

    this.bootstrap();
  }

  async bootstrap() {
    const state = this.app.store.state;
    const quiz = this.app.models.quiz;
    const quest = this.app.models.quest;

    // Ambil katalog bila belum ada (mis. pengguna membuka /kuis langsung).
    if (!quest.state.loaded || quest.state.loadedLevel !== quest.levelCode()) {
      const loaded = await quest.loadCatalog();
      if (!loaded) {
        const error = quest.state.error || new Error('Katalog materi belum bisa dimuat.');
        quiz.state.phase = 'error';
        quiz.state.error = error;
        this.app.store.touch();
        return;
      }
    }

    // Tanpa autoStart (klik navbar Kuis / buka URL /kuis), berhenti di layar
    // pilihan kuis sambil menyegarkan riwayat kuis & progres dari backend.
    if (!state.quiz.autoStart) {
      const [historyResult] = await Promise.allSettled([
        ApiClient.getQuizHistory(),
        this.app.models.progress.refresh().catch(() => null)
      ]);
      if (historyResult.status === 'fulfilled' && Array.isArray(historyResult.value)) {
        state.profileQuizHistory = historyResult.value;
      }
      this.app.store.touch();
      return;
    }
    state.quiz.autoStart = false;

    if (quiz.state.loading) return;

    // Materi dipilih dari state (tombol kuis) atau materi pertama yang belum
    // selesai. Materi hanya boleh berasal dari katalog jenjang yang aktif.
    const activeSubject = quest.firstSubjectWithMaterials() || quest.activeSubject();
    const candidates = activeSubject
      ? quest.materialsForSubject(activeSubject.id)
      : quest.materials();
    const fallbackMaterial = candidates.find(material => !material.is_completed)
      || candidates[0]
      || quest.firstIncompleteMaterial();

    const requestedId = Number(state.quiz.materialId || state.quiz.pendingMaterialId || 0);
    const requestedMaterial = requestedId > 0 ? quest.getMaterial(requestedId) : null;
    const materialId = requestedMaterial?.id || Number(fallbackMaterial?.id || 0);

    if (!materialId) {
      quiz.state.phase = 'error';
      quiz.state.error = new Error('Belum ada materi yang tersedia untuk kuis di jenjangmu.');
      this.app.store.touch();
      return;
    }

    const [historyResult] = await Promise.allSettled([
      ApiClient.getQuizHistory(),
      this.app.models.progress.refresh().catch(() => null)
    ]);
    if (historyResult.status === 'fulfilled' && Array.isArray(historyResult.value)) {
      state.profileQuizHistory = historyResult.value;
    }

    quiz.state.materialId = materialId;
    quiz.state.phase = 'preview';
    this.app.store.touch();
  }

  showAnswerToast(result) {
    if (!result) return;
    if (result.ok === false) {
      this.app.toast.show('Jawaban Belum Terkirim', result.error?.message || 'Coba lagi sebentar.', '⚠️');
      return;
    }

    const response = result.response || {};
    if (response.retry) {
      this.app.toast.show('Belum Tepat', 'Coba pilih jawaban lain. Nyawa berkurang satu.', '💔');
      return;
    }
    if (response.correct) {
      this.app.toast.show(
        'Jawaban Benar!',
        `Kamu mendapatkan +${Number(response.xp_gained || 0)} XP.`,
        '🎉'
      );
      return;
    }
    if (response.revealed && response.correct_option) {
      this.app.toast.show(
        'Jawaban Kurang Tepat',
        `Jawaban benar: ${response.correct_option}. Baca penjelasannya ya.`,
        '📘'
      );
    }
  }

  viewData() {
    return { state: this.app.store.state };
  }

  render() {
    if (!this.view) return;
    this.view.render(this.viewData());
  }
}
