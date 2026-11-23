/**
 * AdminController — unggah materi, buat soal, dan impor CSV untuk staff.
 */
import { BaseController } from './base-controller.js';
import { AdminView } from '../views/admin-view.js';
import { ApiClient } from '../models/api-client.js';

const OPTION_KEYS = ['a', 'b', 'c', 'd', 'e'];

function errorText(error) {
  const data = error?.data;
  if (data && typeof data === 'object') {
    const messages = Object.entries(data)
      .map(([field, value]) => {
        const text = Array.isArray(value) ? value.join(' ') : String(value);
        return field === 'detail' || field === 'non_field_errors' ? text : `${field}: ${text}`;
      })
      .filter(Boolean);
    if (messages.length) return messages.join(' • ');
  }
  return error?.message || 'Terjadi kesalahan.';
}

export class AdminController extends BaseController {
  constructor(app, params = {}, query = {}) {
    super(app, params, query);
    this.subjects = [];
    this.materials = [];
    this.questions = [];
    this.dashboard = null;
    this.reports = [];
    this.students = [];
    this.quizHistory = [];
    this.selectedQuestionIds = [];
    this.materialQuestions = [];
    this.materialId = null;
    this.questionMode = 'manual';
    this.loading = true;
    this.questionsLoading = false;
    this.error = null;
    this.notice = null;
  }

  mount() {
    this.view = new AdminView(this.root);
    this.bindEvents();
    this.view.render(this);
    this.load();
  }

  bindEvents() {
    this.onSubmit('#admin-material-form', (event, form) => this.createMaterial(form));
    this.onSubmit('#admin-question-form', (event, form) => this.createQuestion(form));
    this.onSubmit('#admin-ai-form', (event, form) => this.generateQuestions(form));
    this.onSubmit('#admin-csv-form', (event, form) => this.importCsv(form));

    this.bind('click', '[data-question-mode]', (event, button) => {
      this.questionMode = button.dataset.questionMode;
      this.view.setQuestionMode(this.questionMode);
    });

    this.bind('change', '[data-question-select]', (event, checkbox) => {
      const id = Number(checkbox.value);
      this.selectedQuestionIds = checkbox.checked
        ? [...new Set([...this.selectedQuestionIds, id])]
        : this.selectedQuestionIds.filter(selectedId => selectedId !== id);
      this.view.updateSelectedQuestions(this.selectedQuestionIds.length);
    });

    this.bind('change', '#admin-select-all-questions', (event, checkbox) => {
      this.selectedQuestionIds = checkbox.checked
        ? this.questions.map(question => question.id)
        : [];
      this.root?.querySelectorAll('[data-question-select]').forEach(item => {
        item.checked = checkbox.checked;
      });
      this.view.updateSelectedQuestions(this.selectedQuestionIds.length);
    });

    this.bind('click', '[data-question-action]', (event, button) => {
      this.updateQuestionStatus(button.dataset.questionAction);
    });
    this.bind('click', '[data-report-action]', (event, button) => {
      this.updateReportStatus(Number(button.dataset.id), button.dataset.reportAction);
    });

    this.bind('change', '#admin-material-form input[name="markdown_file"]', async (event, input) => {
      const file = input.files?.[0];
      if (file) this.view.setMarkdown(await file.text());
    });

    this.bind('change', '#admin-question-material', (event, select) => {
      this.materialId = Number(select.value) || null;
      this.loadQuestions();
    });

    this.bind('change', '#admin-ai-form select[name="material"]', (event, select) => {
      this.materialId = Number(select.value) || null;
      const manualSelect = this.root?.querySelector('#admin-question-material');
      if (manualSelect) manualSelect.value = String(this.materialId || '');
      this.loadQuestions();
    });

    this.bind('click', '[data-action="pick-material"]', (event, button) => {
      this.selectMaterial(Number(button.dataset.id) || null);
    });

    this.bind('click', '[data-action="csv-template"]', () => this.downloadTemplate());
  }

  async load() {
    this.loading = true;
    this.error = null;
    this.view.render(this);

    try {
      const [subjects, materials, dashboard, questions, reports, students, quizHistory] = await Promise.all([
        ApiClient.getSubjects(),
        ApiClient.adminGetMaterials(),
        ApiClient.adminGetDashboard(),
        ApiClient.adminGetQuestions(),
        ApiClient.adminGetReports(),
        ApiClient.adminGetStudents(),
        ApiClient.adminGetQuizHistory()
      ]);
      this.subjects = subjects || [];
      this.materials = materials || [];
      this.dashboard = dashboard;
      this.questions = questions || [];
      this.reports = reports || [];
      this.students = students || [];
      this.quizHistory = quizHistory || [];
      this.keepMaterialSelection();
    } catch (error) {
      this.error = errorText(error);
    }

    this.loading = false;
    this.view.render(this);
    await this.loadQuestions();
  }

  keepMaterialSelection() {
    if (!this.materials.some(material => material.id === this.materialId)) {
      this.materialId = this.materials[0]?.id || null;
    }
  }

  async loadMaterials() {
    this.materials = await ApiClient.adminGetMaterials();
    this.keepMaterialSelection();
  }

  async refreshDashboard() {
    this.dashboard = await ApiClient.adminGetDashboard();
  }

  async refreshQuestionList() {
    this.questions = await ApiClient.adminGetQuestions();
    this.selectedQuestionIds = [];
  }

  async loadQuestions() {
    if (!this.materialId) {
      this.materialQuestions = [];
      this.view.renderQuestions(this);
      return;
    }

    this.questionsLoading = true;
    this.view.renderQuestions(this);
    try {
      this.materialQuestions = await ApiClient.adminGetQuestions(this.materialId) || [];
    } catch (error) {
      this.materialQuestions = [];
      this.setFeedback(errorText(error), null);
    }
    this.questionsLoading = false;
    this.view.renderQuestions(this);
  }

  selectMaterial(id) {
    if (!id) return;
    this.materialId = id;
    this.root?.querySelectorAll('select[name="material"]').forEach(select => {
      select.value = String(id);
    });
    this.loadQuestions();
    this.root?.querySelector('#admin-question-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  setFeedback(error, notice) {
    this.error = error;
    this.notice = notice;
    this.view.renderStatus(this);
  }

  async updateQuestionStatus(reviewStatus) {
    if (!this.selectedQuestionIds.length) {
      this.setFeedback('Pilih minimal satu soal terlebih dahulu.', null);
      return;
    }
    if (
      reviewStatus === 'rejected'
      && !window.confirm('Tolak soal yang dipilih? Soal yang ditolak tidak digunakan dalam kuis.')
    ) {
      return;
    }

    const labels = {
      reviewed: 'Ditinjau',
      published: 'Diterbitkan',
      rejected: 'Ditolak'
    };
    try {
      const result = await ApiClient.adminUpdateQuestionStatus(
        this.selectedQuestionIds,
        reviewStatus
      );
      this.notice = `${result.updated} soal ${labels[reviewStatus].toLowerCase()}.`;
      this.error = null;
      await Promise.all([this.refreshDashboard(), this.refreshQuestionList()]);
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }

    this.view.render(this);
    await this.loadQuestions();
  }

  async updateReportStatus(id, status) {
    const label = status === 'resolved'
      ? 'Laporan diselesaikan.'
      : 'Laporan ditandai ditinjau.';
    try {
      await ApiClient.adminUpdateReport(id, status);
      this.notice = label;
      this.error = null;
      [this.reports, this.dashboard] = await Promise.all([
        ApiClient.adminGetReports(),
        ApiClient.adminGetDashboard()
      ]);
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }
    this.view.render(this);
    await this.loadQuestions();
  }

  async createMaterial(form) {
    const subjectId = Number(form.elements.subject.value);
    const file = form.elements.markdown_file.files?.[0];
    const markdown = file ? await file.text() : form.elements.markdown.value.trim();

    if (!subjectId) {
      this.setFeedback('Pilih mata pelajaran dulu.', null);
      return;
    }
    if (!markdown) {
      this.setFeedback('Unggah file Markdown atau tempel isinya.', null);
      return;
    }

    const payload = { subject: subjectId, markdown, status: form.elements.status.value };
    const title = form.elements.title.value.trim();
    const topicCode = form.elements.topic_code.value.trim();
    if (title) payload.title = title;
    if (topicCode) payload.topic_code = topicCode;

    try {
      const created = await ApiClient.adminCreateMaterial(payload);
      this.error = null;
      this.notice = `Materi "${created.title}" tersimpan.`;
      this.materialId = created.id;
      await Promise.all([this.loadMaterials(), this.refreshDashboard(), this.refreshQuestionList()]);
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }

    this.view.render(this);
    await this.loadQuestions();
  }

  async createQuestion(form) {
    if (!this.materialId) {
      this.setFeedback('Pilih materi dulu.', null);
      return;
    }
    const questionText = form.elements.question_text.value.trim();
    if (!questionText) {
      this.setFeedback('Teks soal wajib diisi.', null);
      return;
    }

    const payload = {
      material: this.materialId,
      question_text: questionText,
      correct: form.elements.correct.value
    };
    OPTION_KEYS.forEach(key => {
      payload[`option_${key}`] = form.elements[`option_${key}`].value.trim();
    });
    const difficulty = Number(form.elements.difficulty.value);
    if (difficulty) payload.difficulty = difficulty;
    const explanation = form.elements.explanation.value.trim();
    const hint = form.elements.hint.value.trim();
    if (explanation) payload.explanation = explanation;
    if (hint) payload.hint = hint;

    try {
      const created = await ApiClient.adminCreateQuestion(payload);
      this.error = null;
      this.notice = `Soal #${created.id} tersimpan.`;
      await Promise.all([this.loadMaterials(), this.refreshDashboard(), this.refreshQuestionList()]);
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }

    this.view.render(this);
    await this.loadQuestions();
  }

  async generateQuestions(form) {
    const materialId = Number(form.elements.material.value);
    if (!materialId) {
      this.setFeedback('Pilih materi sumber soal terlebih dahulu.', null);
      return;
    }

    const payload = {
      material: materialId,
      count: Number(form.elements.count.value),
      api_key: form.elements.api_key.value.trim()
    };
    const difficulty = Number(form.elements.difficulty.value);
    if (difficulty) payload.difficulty = difficulty;

    try {
      const result = await ApiClient.adminGenerateQuestions(payload);
      this.materialId = materialId;
      this.error = null;
      this.notice = `${result.created} soal berhasil dibuat AI dan menunggu tinjauan.`;
      if (result.errors?.length) {
        this.notice += ` ${result.errors.length} soal dilewati karena tidak lolos validasi.`;
      }
      form.elements.api_key.value = '';
      await Promise.all([this.loadMaterials(), this.refreshDashboard(), this.refreshQuestionList()]);
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }

    this.view.render(this);
    await this.loadQuestions();
  }

  async importCsv(form) {
    if (!this.materialId) {
      this.setFeedback('Pilih materi pada formulir Buat Soal dulu.', null);
      return;
    }
    const file = form.elements.csv_file.files?.[0];
    if (!file) {
      this.setFeedback('Pilih file CSV.', null);
      return;
    }
    const csv = await file.text();
    if (!csv.trim()) {
      this.setFeedback('File CSV kosong.', null);
      return;
    }

    try {
      const result = await ApiClient.adminImportQuestions({
        material: this.materialId,
        csv,
        review_status: form.elements.review_status.value
      });
      this.error = null;
      this.notice = `${result.created} soal berhasil diimpor.`;
      await Promise.all([this.loadMaterials(), this.refreshDashboard(), this.refreshQuestionList()]);
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }

    this.view.render(this);
    await this.loadQuestions();
  }

  async downloadTemplate() {
    if (!this.materialId) {
      this.setFeedback('Pilih materi dulu.', null);
      return;
    }

    try {
      const data = await ApiClient.adminQuestionTemplate(this.materialId);
      const blob = new Blob([data.csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'template-soal.csv';
      link.click();
      URL.revokeObjectURL(url);
      this.setFeedback(null, 'Template CSV diunduh.');
    } catch (error) {
      this.setFeedback(errorText(error), null);
    }
  }
}
