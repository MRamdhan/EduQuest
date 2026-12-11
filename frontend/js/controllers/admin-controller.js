/**
 * AdminController — halaman admin per menu sidebar: materi, soal, tinjauan,
 * impor CSV, laporan, mapel, siswa, dan riwayat kuis.
 */
import { BaseController } from './base-controller.js';
import { AdminView, normalizeAdminSection } from '../views/admin-view.js';
import { ApiClient } from '../models/api-client.js';
import { ROUTES } from '../config/constants.js';

const OPTION_KEYS = ['a', 'b', 'c', 'd', 'e'];
const CSV_MAX_ROWS = 500;
const CSV_MAX_BYTES = 1_000_000;

function parseCsvMatrix(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter(r => r.some(v => v.trim() !== ''));
}

function buildCsvPreview(text, { fileName, fileSize, hasMaterial }) {
  const globalErrors = [];
  if (!String(text || '').trim()) {
    globalErrors.push('File CSV kosong.');
    return { fileName, fileSize, globalErrors, rows: [], validCount: 0, errorCount: 0 };
  }

  const matrix = parseCsvMatrix(text);
  if (!matrix.length) {
    globalErrors.push('File tidak berisi soal.');
    return { fileName, fileSize, globalErrors, rows: [], validCount: 0, errorCount: 0 };
  }

  const headers = matrix[0].map(h => h.trim());
  const required = hasMaterial
    ? ['question_text', 'correct', 'option_a', 'option_b']
    : ['jenjang', 'mapel', 'question_text', 'correct', 'option_a', 'option_b'];
  const missing = required.filter(col => !headers.includes(col));
  if (missing.length) {
    globalErrors.push(`Kolom wajib tidak ada: ${missing.join(', ')}.`);
    return { fileName, fileSize, globalErrors, rows: [], validCount: 0, errorCount: 0 };
  }

  const dataRows = matrix.slice(1);
  if (!dataRows.length) {
    globalErrors.push('File tidak berisi soal.');
    return { fileName, fileSize, globalErrors, rows: [], validCount: 0, errorCount: 0 };
  }
  if (dataRows.length > CSV_MAX_ROWS) {
    globalErrors.push(`Maksimal ${CSV_MAX_ROWS} soal per file (ditemukan ${dataRows.length} baris).`);
  }

  const rows = dataRows.slice(0, CSV_MAX_ROWS).map((cells, idx) => {
    const record = {};
    headers.forEach((h, colIdx) => {
      record[h] = (cells[colIdx] ?? '').trim();
    });

    const errors = [];
    if (!hasMaterial) {
      if (!record.jenjang) errors.push('jenjang tidak boleh kosong.');
      if (!record.mapel) errors.push('mapel tidak boleh kosong.');
    }

    const kelasRaw = record.kelas || '';
    if (kelasRaw && !/^-?\d+$/.test(kelasRaw)) {
      errors.push(`kelas harus berupa angka (isi: '${kelasRaw}').`);
    }

    const diffRaw = record.difficulty || '';
    let difficulty = null;
    if (diffRaw) {
      if (!/^[123]$/.test(diffRaw)) {
        errors.push('difficulty harus 1, 2, atau 3 (atau kosong).');
      } else {
        difficulty = Number(diffRaw);
      }
    }

    const questionText = record.question_text || '';
    if (!questionText) errors.push('question_text tidak boleh kosong.');

    const options = OPTION_KEYS
      .map(key => ({ key: key.toUpperCase(), text: record[`option_${key}`] || '' }))
      .filter(opt => opt.text !== '');

    if (!record.option_a) errors.push('option_a tidak boleh kosong.');
    if (!record.option_b) errors.push('option_b tidak boleh kosong.');

    const correct = (record.correct || '').toUpperCase();
    const validKeys = options.map(opt => opt.key);
    if (!correct) {
      errors.push('correct tidak boleh kosong.');
    } else if (!['A', 'B', 'C', 'D', 'E'].includes(correct)) {
      errors.push(`correct harus A, B, C, D, atau E (isi: '${correct}').`);
    } else if (!validKeys.includes(correct)) {
      errors.push(`Opsi untuk kunci '${correct}' kosong.`);
    }

    return {
      lineNumber: idx + 2,
      questionText,
      options,
      correct,
      difficulty,
      topic: record.topic || '',
      explanation: record.explanation || '',
      errors
    };
  });

  const errorCount = rows.filter(r => r.errors.length > 0).length;
  return {
    fileName,
    fileSize,
    globalErrors,
    rows,
    validCount: rows.length - errorCount,
    errorCount
  };
}

const MATERIAL_STATUS_ALIASES = {
  published: 'published',
  terbit: 'published',
  draft: 'draft',
  draf: 'draft',
  archived: 'archived',
  arsip: 'archived',
  diarsipkan: 'archived'
};

function buildMaterialCsvPreview(text, { fileName, fileSize }) {
  const globalErrors = [];
  if (!String(text || '').trim()) {
    globalErrors.push('File CSV kosong.');
    return { fileName, fileSize, globalErrors, rows: [], validCount: 0, errorCount: 0 };
  }

  const matrix = parseCsvMatrix(text);
  if (!matrix.length) {
    globalErrors.push('File tidak berisi materi.');
    return { fileName, fileSize, globalErrors, rows: [], validCount: 0, errorCount: 0 };
  }

  const headers = matrix[0].map(h => h.trim());
  const hasSubject = headers.includes('subject') || headers.includes('mapel');
  const required = ['title', 'jenjang', 'content'];
  const missing = required.filter(col => !headers.includes(col));
  if (!hasSubject) missing.push('subject');
  if (missing.length) {
    globalErrors.push(`Kolom wajib tidak ada: ${missing.join(', ')}.`);
    return { fileName, fileSize, globalErrors, rows: [], validCount: 0, errorCount: 0 };
  }

  const dataRows = matrix.slice(1);
  if (!dataRows.length) {
    globalErrors.push('File tidak berisi materi.');
    return { fileName, fileSize, globalErrors, rows: [], validCount: 0, errorCount: 0 };
  }
  if (dataRows.length > CSV_MAX_ROWS) {
    globalErrors.push(`Maksimal ${CSV_MAX_ROWS} materi per file (ditemukan ${dataRows.length} baris).`);
  }

  const rows = dataRows.slice(0, CSV_MAX_ROWS).map((cells, idx) => {
    const record = {};
    headers.forEach((h, colIdx) => {
      record[h] = (cells[colIdx] ?? '').trim();
    });

    const errors = [];
    const title = record.title || '';
    const jenjang = record.jenjang || '';
    const subject = record.subject || record.mapel || '';
    const kelasRaw = record.kelas || '';
    const topic = record.topic || '';
    const topicCode = record.topic_code || '';
    const statusRaw = (record.status || '').toLowerCase();
    const summary = record.summary || '';
    const content = record.content || '';

    if (!title) errors.push('title tidak boleh kosong.');
    else if (title.length > 200) errors.push('title maksimal 200 karakter.');
    if (!jenjang) errors.push('jenjang tidak boleh kosong.');
    if (!subject) errors.push('subject tidak boleh kosong.');
    if (!content) errors.push('content tidak boleh kosong.');
    if (kelasRaw && !/^-?\d+$/.test(kelasRaw)) {
      errors.push(`kelas harus berupa angka (isi: '${kelasRaw}').`);
    }

    let status = 'published';
    if (statusRaw) {
      status = MATERIAL_STATUS_ALIASES[statusRaw] || '';
      if (!status) {
        errors.push(`status '${statusRaw}' tidak valid (published/draft/archived).`);
      }
    }

    return {
      lineNumber: idx + 2,
      title,
      jenjang,
      subject,
      kelas: kelasRaw,
      topic,
      topicCode,
      status: status || statusRaw,
      summary,
      content,
      errors
    };
  });

  const errorCount = rows.filter(r => r.errors.length > 0).length;
  return {
    fileName,
    fileSize,
    globalErrors,
    rows,
    validCount: rows.length - errorCount,
    errorCount
  };
}

function errorText(error) {
  if (error?.status === 403) return 'Akun ini belum memiliki izin untuk tindakan tersebut.';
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
    this.section = normalizeAdminSection(params.section);
    this.subjects = [];
    this.levels = [];
    this.materials = [];
    this.materialGroups = [];
    this.materialPage = 1;
    this.materialPageSize = 5;
    this.materialTotalPages = 1;
    this.materialTotalCount = 0;
    this.editingMaterial = null;
    this.editingQuestion = null;
    this.editingSubject = null;
    this.pagination = {};
    this.questionPage = 1;
    this.questionPageSize = 10;
    this.questionTotalPages = 1;
    this.questionTotalCount = 0;
    this.questions = [];
    this.dashboard = null;
    this.reports = [];
    this.students = [];
    this.quizHistory = [];
    this.selectedQuestionIds = [];
    this.materialQuestions = [];
    this.materialId = Number(query.material) || null;
    this.requestedMaterialId = Number(query.material) || null;
    this.questionMode = 'manual';
    // Filter soal halaman tinjauan
    this.filterLevel = '';
    this.filterKelas = '';
    this.filterReviewStatus = '';
    // Filter jenjang pada form tambah materi & buat soal
    this.materialFormLevel = '';
    this.questionFormLevel = '';
    this.loading = true;
    this.questionsLoading = false;
    this.error = null;
    this.csvFileMeta = null;
    this.csvRawText = '';
    this.csvPreview = null;
    this.materialCsvFileMeta = null;
    this.materialCsvRawText = '';
    this.materialCsvPreview = null;
    this.notice = query.imported ? `${Number(query.imported)} soal berhasil diimpor ke materi.` : null;
  }

  mount() {
    this.view = new AdminView(this.root);
    this.bindEvents();
    this.view.render(this);
    if (this.notice) {
      this.app.toast.show('Impor Berhasil', this.notice, '✅');
    }
    this.load();
  }

  bindEvents() {
    this.onSubmit('#admin-material-form', (event, form) => this.createMaterial(form));
    this.onSubmit('#admin-subject-form', (event, form) => this.createSubject(form));
    this.onSubmit('#admin-question-form', (event, form) => this.createQuestion(form));
    this.onSubmit('#admin-ai-form', (event, form) => this.generateQuestions(form));
    this.onSubmit('#admin-csv-form', (event, form) => this.importCsv(form));
    this.onSubmit('#admin-material-csv-form', (event, form) => this.importMaterialCsv(form));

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

    this.bind('change', '#admin-material-level', (event, select) => {
      this.materialFormLevel = select.value;
      this.view.updateMaterialFormOptions(this);
    });

    this.bind('change', '#admin-question-level', (event, select) => {
      this.questionFormLevel = select.value;
      const filtered = this.questionFormLevel
        ? this.materials.filter(m => m.level === this.questionFormLevel)
        : this.materials;
      if (filtered.length && !filtered.some(m => m.id === this.materialId)) {
        this.materialId = filtered[0].id;
      }
      this.view.updateQuestionFormOptions(this);
      this.loadQuestions();
    });

    this.bind('change', '#admin-question-material', (event, select) => {
      this.setMaterial(select.value);
    });

    this.bind('change', '#admin-ai-form select[name="material"]', (event, select) => {
      this.setMaterial(select.value);
    });

    this.bind('change', '#admin-csv-material', (event, select) => {
      this.setMaterial(select.value, { refreshQuestions: false });
      this.updateCsvPreview();
    });

    this.bind('change', '#admin-csv-form input[name="csv_file"]', async (event, input) => {
      await this.loadCsvPreview(input.files?.[0] || null);
    });

    this.bind('click', '[data-action="csv-template"]', () => this.downloadTemplate());
    this.bind('change', '#admin-material-csv-form input[name="csv_file"]', async (event, input) => {
      await this.loadMaterialCsvPreview(input.files?.[0] || null);
    });
    this.bind('click', '[data-action="material-csv-template"]', () => this.downloadMaterialTemplate());
    this.bind('click', '[data-action="download-materials-csv"]', (event, button) => {
      this.downloadMaterialsCsv(button.dataset.subjectId || null, button.dataset.subjectName || '');
    });

    // Modal dialog controls
    this.bind('click', '[data-action="close-modal"]', () => {
      this.editingMaterial = null;
      this.editingQuestion = null;
      this.editingSubject = null;
      this.view.render(this);
    });

    // Mapel (mata pelajaran) CRUD
    this.bind('click', '[data-action="edit-subject"]', (event, button) => {
      this.startEditSubject(Number(button.dataset.id));
    });
    this.bind('click', '[data-action="delete-subject"]', (event, button) => {
      this.deleteSubject(Number(button.dataset.id), button.dataset.name || '');
    });
    this.onSubmit('#admin-edit-subject-form', (event, form) => this.saveEditSubject(form));

    // Material Edit / Delete
    this.bind('click', '[data-action="edit-material"]', (event, button) => {
      this.startEditMaterial(Number(button.dataset.id));
    });
    this.bind('click', '[data-action="delete-material"]', (event, button) => {
      this.deleteMaterial(Number(button.dataset.id), button.dataset.title || '');
    });
    this.onSubmit('#admin-edit-material-form', (event, form) => this.saveEditMaterial(form));

    // Question Edit / Delete
    this.bind('click', '[data-action="edit-question"]', (event, button) => {
      this.startEditQuestion(Number(button.dataset.id));
    });
    this.bind('click', '[data-action="delete-question"]', (event, button) => {
      this.deleteQuestion(Number(button.dataset.id));
    });
    this.onSubmit('#admin-edit-question-form', (event, form) => this.saveEditQuestion(form));

    // Quick add material in subject card
    this.bind('click', '[data-action="quick-add-material"]', (event, button) => {
      const subjectId = button.dataset.subjectId;
      const select = this.root?.querySelector('#admin-material-form select[name="subject"]');
      if (select) {
        select.value = subjectId;
        select.scrollIntoView({ behavior: 'smooth', block: 'center' });
        select.focus();
        this.app.toast.show('Mapel Dipilih', 'Silakan lengkapi detail materi pada formulir.', '✍️');
      }
    });

    // Pagination for grouped materials & review questions
    this.bind('click', '[data-page-target]', (event, button) => {
      const target = button.dataset.pageTarget;
      const page = Number(button.dataset.page);
      if (!page || button.hasAttribute('disabled')) return;
      if (target === 'material-groups') {
        this.changeMaterialPage(page);
      } else if (target === 'questions') {
        this.changeQuestionPage(page);
      }
    });

    // Filter soal di halaman tinjauan
    this.bind('change', '#admin-filter-level', (event, select) => {
      this.filterLevel = select.value;
      this.filterKelas = '';
      this.questionPage = 1;
      this.loadFilteredQuestions();
    });
    this.bind('change', '#admin-filter-kelas', (event, select) => {
      this.filterKelas = select.value;
      this.questionPage = 1;
      this.loadFilteredQuestions();
    });
    this.bind('change', '#admin-filter-review-status', (event, select) => {
      this.filterReviewStatus = select.value;
      this.questionPage = 1;
      this.loadFilteredQuestions();
    });
    this.bind('click', '[data-action="reset-question-filter"]', () => {
      this.filterLevel = '';
      this.filterKelas = '';
      this.filterReviewStatus = '';
      this.questionPage = 1;
      this.loadFilteredQuestions();
    });
  }

  async load() {
    this.loading = true;
    this.error = null;
    this.view.render(this);

    try {
      await this.fetchCore();
      this.applyInitialMaterial();
      await this.fetchSectionData();
    } catch (error) {
      this.error = errorText(error);
    }

    this.loading = false;
    this.view.render(this);
    if (this.section === 'buat-soal') await this.loadQuestions();
  }

  async fetchCore() {
    // A denied sidebar resource must not block a different, authorized section.
    const optional = async (request) => {
      try {
        return await request;
      } catch (error) {
        if (error?.status === 403) return null;
        throw error;
      }
    };
    const [subjects, levels, materials, dashboard] = await Promise.all([
      optional(ApiClient.adminGetSubjects()),
      ApiClient.getLevels(),
      optional(ApiClient.adminGetMaterials()),
      optional(ApiClient.adminGetDashboard())
    ]);
    this.subjects = subjects || [];
    this.levels = levels || [];
    this.materials = materials || [];
    this.dashboard = dashboard;
  }

  /** Muat data tambahan sesuai halaman aktif, bukan seluruh panel admin. */
  async fetchSectionData() {
    switch (this.section) {
      case 'materi':
        await this.loadMaterialGroups();
        break;
      case 'tinjauan':
        await this.loadReviewQuestions();
        break;
      case 'laporan':
        this.reports = await ApiClient.adminGetReports() || [];
        break;
      case 'siswa':
        this.students = await ApiClient.adminGetStudents() || [];
        break;
      case 'riwayat':
        this.quizHistory = await ApiClient.adminGetQuizHistory() || [];
        break;
      default:
        break;
    }
  }

  async loadMaterialGroups() {
    try {
      const response = await ApiClient.adminGetMaterialGroups(this.materialPage, this.materialPageSize);
      if (response && response.results) {
        this.materialGroups = response.results;
        this.materialPage = response.page;
        this.materialTotalPages = response.total_pages;
        this.materialTotalCount = response.count;
      } else if (Array.isArray(response)) {
        this.materialGroups = response;
        this.materialTotalPages = 1;
        this.materialTotalCount = response.length;
      }
      this.pagination['material-groups'] = {
        page: this.materialPage,
        totalPages: this.materialTotalPages,
        count: this.materialTotalCount
      };
    } catch (error) {
      this.materialGroups = [];
      this.setFeedback(errorText(error), null);
    }
  }

  async changeMaterialPage(page) {
    if (page < 1 || (this.materialTotalPages && page > this.materialTotalPages)) return;
    this.materialPage = page;
    await this.loadMaterialGroups();
    this.view.render(this);
  }

  async loadReviewQuestions() {
    const response = await ApiClient.adminGetQuestions({
      level: this.filterLevel || null,
      kelas: this.filterKelas || null,
      review_status: this.filterReviewStatus || null,
      page: this.questionPage,
      pageSize: this.questionPageSize
    });
    if (response && Array.isArray(response.results)) {
      this.questions = response.results;
      this.questionPage = response.page || 1;
      this.questionTotalPages = response.total_pages || 1;
      this.questionTotalCount = response.count ?? response.results.length;
    } else if (Array.isArray(response)) {
      this.questions = response;
      this.questionTotalPages = 1;
      this.questionTotalCount = response.length;
    } else {
      this.questions = [];
      this.questionTotalPages = 1;
      this.questionTotalCount = 0;
    }
    this.pagination.questions = {
      page: this.questionPage,
      totalPages: this.questionTotalPages,
      count: this.questionTotalCount
    };
    this.selectedQuestionIds = [];
  }

  async changeQuestionPage(page) {
    if (page < 1 || (this.questionTotalPages && page > this.questionTotalPages)) return;
    this.questionPage = page;
    await this.loadFilteredQuestions();
  }

  async loadFilteredQuestions() {
    this.loading = true;
    this.view.render(this);
    try {
      await this.fetchSectionData();
    } catch (error) {
      this.questions = [];
      this.setFeedback(errorText(error), null);
    }
    this.loading = false;
    this.view.render(this);
  }

  async startEditMaterial(id) {
    if (!id) return;
    try {
      this.editingMaterial = await ApiClient.adminGetMaterial(id);
      this.editingQuestion = null;
      this.view.render(this);
    } catch (error) {
      this.setFeedback(errorText(error), null);
    }
  }

  async saveEditMaterial(form) {
    if (!this.editingMaterial) return;
    const id = this.editingMaterial.id;
    const payload = {
      title: form.elements.title.value.trim(),
      subject: Number(form.elements.subject.value),
      status: form.elements.status.value,
      topic_code: form.elements.topic_code.value.trim(),
      topic: form.elements.topic.value.trim(),
      summary: form.elements.summary.value.trim(),
      content: form.elements.content.value
    };
    const kelasVal = form.elements.kelas.value.trim();
    payload.kelas = kelasVal ? Number(kelasVal) : null;

    try {
      const updated = await ApiClient.adminUpdateMaterial(id, payload);
      this.editingMaterial = null;
      this.notice = `Materi "${updated.title}" berhasil diperbarui.`;
      this.error = null;
      this.app.toast.show('Materi Diperbarui', this.notice, '✅');
      await this.refreshData();
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }
    this.view.render(this);
  }

  async deleteMaterial(id, title) {
    if (!id) return;
    const confirmed = await this.app.toast.confirm(
      'Hapus Materi?',
      `Hapus materi "${title}"? Soal yang terhubung akan dilepas dari materi ini.`,
      { confirmText: 'Ya, Hapus' }
    );
    if (!confirmed) return;
    try {
      await ApiClient.adminDeleteMaterial(id);
      this.notice = `Materi "${title}" berhasil dihapus.`;
      this.error = null;
      this.app.toast.show('Materi Dihapus', this.notice, '✅');
      await this.refreshData();
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }
    this.view.render(this);
  }

  async createSubject(form) {
    const level = Number(form.elements.level.value);
    const name = form.elements.name.value.trim();
    if (!level || !name) {
      this.setFeedback('Pilih jenjang dan isi nama mapel dulu.', null);
      return;
    }
    try {
      const created = await ApiClient.adminCreateSubject({
        level,
        name,
        icon: form.elements.icon.value.trim()
      });
      this.error = null;
      this.notice = `Mapel "${created.name}" tersimpan.`;
      this.app.toast.show('Mapel Ditambahkan', this.notice, '✅');
      await this.refreshData();
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }
    this.view.render(this);
  }

  startEditSubject(id) {
    const subject = this.subjects.find(item => Number(item.id) === id);
    if (!subject) return;
    this.editingSubject = subject;
    this.editingMaterial = null;
    this.editingQuestion = null;
    this.view.render(this);
  }

  async saveEditSubject(form) {
    if (!this.editingSubject) return;
    const id = this.editingSubject.id;
    const payload = {
      level: Number(form.elements.level.value),
      name: form.elements.name.value.trim(),
      icon: form.elements.icon.value.trim() || '📚'
    };
    try {
      await ApiClient.adminUpdateSubject(id, payload);
      this.editingSubject = null;
      this.notice = `Mapel "${payload.name}" berhasil diperbarui.`;
      this.error = null;
      this.app.toast.show('Mapel Diperbarui', this.notice, '✅');
      await this.refreshData();
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }
    this.view.render(this);
  }

  async deleteSubject(id, name) {
    if (!id) return;
    const confirmed = await this.app.toast.confirm(
      'Hapus Mapel?',
      `Hapus mapel "${name}"? Mapel yang masih punya materi tidak bisa dihapus.`,
      { confirmText: 'Ya, Hapus' }
    );
    if (!confirmed) return;
    try {
      await ApiClient.adminDeleteSubject(id);
      this.notice = `Mapel "${name}" berhasil dihapus.`;
      this.error = null;
      this.app.toast.show('Mapel Dihapus', this.notice, '✅');
      await this.refreshData();
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }
    this.view.render(this);
  }

  async startEditQuestion(id) {
    if (!id) return;
    try {
      this.editingQuestion = await ApiClient.adminGetQuestion(id);
      this.editingMaterial = null;
      this.view.render(this);
    } catch (error) {
      this.setFeedback(errorText(error), null);
    }
  }

  async saveEditQuestion(form) {
    if (!this.editingQuestion) return;
    const id = this.editingQuestion.id;
    const payload = {
      question_text: form.elements.question_text.value.trim(),
      correct: form.elements.correct.value,
      review_status: form.elements.review_status.value,
      is_active: form.elements.is_active.checked,
      explanation: form.elements.explanation.value.trim(),
      hint: form.elements.hint.value.trim()
    };
    const diff = Number(form.elements.difficulty.value);
    payload.difficulty = diff || null;

    OPTION_KEYS.forEach(key => {
      const input = form.elements[`option_${key}`];
      if (input) payload[`option_${key}`] = input.value.trim();
    });

    try {
      await ApiClient.adminUpdateQuestion(id, payload);
      this.editingQuestion = null;
      this.notice = `Soal #${id} berhasil diperbarui.`;
      this.error = null;
      this.app.toast.show('Soal Diperbarui', this.notice, '✅');
      await this.refreshData();
      if (this.materialId) await this.loadQuestions();
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }
    this.view.render(this);
  }

  async deleteQuestion(id) {
    if (!id) return;
    const confirmed = await this.app.toast.confirm(
      'Hapus Soal?',
      `Hapus soal #${id}? Tindakan ini tidak dapat dibatalkan.`,
      { confirmText: 'Ya, Hapus' }
    );
    if (!confirmed) return;
    try {
      await ApiClient.adminDeleteQuestion(id);
      this.notice = `Soal #${id} berhasil dihapus.`;
      this.error = null;
      this.app.toast.show('Soal Dihapus', this.notice, '✅');
      await this.refreshData();
      if (this.materialId) await this.loadQuestions();
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }
    this.view.render(this);
  }

  /** Muat ulang seluruh data yang relevan agar statistik dan daftar tetap sinkron. */
  async refreshData() {
    await Promise.all([
      this.fetchCore(),
      this.fetchSectionData()
    ]);
    this.keepMaterialSelection();
  }

  applyInitialMaterial() {
    const requested = Number(this.requestedMaterialId);
    if (requested && this.materials.some(material => material.id === requested)) {
      this.materialId = requested;
    } else {
      this.keepMaterialSelection();
    }
    this.requestedMaterialId = null;
  }

  keepMaterialSelection() {
    if (!this.materials.some(material => material.id === this.materialId)) {
      this.materialId = this.materials[0]?.id || null;
    }
  }

  syncMaterialSelects(id) {
    this.root?.querySelectorAll('select[name="material"]').forEach(select => {
      const options = Array.from(select.options || []);
      if (options.some(option => option.value === String(id))) {
        select.value = String(id);
      }
    });
  }

  setMaterial(rawId, { refreshQuestions = true } = {}) {
    const id = Number(rawId) || null;
    if (!id) return;
    this.materialId = id;
    this.syncMaterialSelects(id);
    if (this.section === 'buat-soal') {
      this.view.updateQuestionFormOptions(this);
    }
    if (refreshQuestions) this.loadQuestions();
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

  setFeedback(error, notice) {
    this.error = error;
    this.notice = notice;
    this.view.renderStatus(this);
    if (error) {
      this.app.toast.show('Terjadi Kesalahan', error, '⚠️');
    } else if (notice) {
      this.app.toast.show('Berhasil', notice, '✅');
    }
  }

  async updateQuestionStatus(reviewStatus) {
    if (!this.selectedQuestionIds.length) {
      this.setFeedback('Pilih minimal satu soal terlebih dahulu.', null);
      return;
    }
    if (reviewStatus === 'rejected') {
      const confirmed = await this.app.toast.confirm(
        'Tolak Soal?',
        'Tolak soal yang dipilih? Soal yang ditolak tidak digunakan dalam kuis.',
        { confirmText: 'Ya, Tolak' }
      );
      if (!confirmed) return;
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
      this.app.toast.show('Status Soal Diperbarui', this.notice, '✅');
      await this.refreshData();
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }

    this.view.render(this);
    if (this.section === 'buat-soal') await this.loadQuestions();
  }

  async updateReportStatus(id, status) {
    const label = status === 'resolved'
      ? 'Laporan diselesaikan.'
      : 'Laporan ditandai ditinjau.';
    try {
      await ApiClient.adminUpdateReport(id, status);
      this.notice = label;
      this.error = null;
      this.app.toast.show('Laporan Diperbarui', this.notice, '✅');
      await this.refreshData();
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }
    this.view.render(this);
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
    const kelasVal = form.elements.kelas?.value;
    if (kelasVal) payload.kelas = Number(kelasVal);
    const title = form.elements.title.value.trim();
    const topicCode = form.elements.topic_code.value.trim();
    const summary = form.elements.summary?.value.trim();
    if (title) payload.title = title;
    if (topicCode) payload.topic_code = topicCode;
    if (summary) payload.summary = summary;

    try {
      const created = await ApiClient.adminCreateMaterial(payload);
      this.error = null;
      this.notice = `Materi "${created.title}" tersimpan.`;
      this.materialId = created.id;
      form.reset();
      this.app.toast.show('Materi Disimpan', this.notice, '✅');
      await this.refreshData();
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }

    this.view.render(this);
    if (this.section === 'buat-soal') await this.loadQuestions();
  }

  async createQuestion(form) {
    const materialId = Number(form.elements.material?.value) || this.materialId;
    if (!materialId) {
      this.setFeedback('Pilih materi dulu.', null);
      return;
    }
    const questionText = form.elements.question_text.value.trim();
    if (!questionText) {
      this.setFeedback('Teks soal wajib diisi.', null);
      return;
    }

    this.materialId = materialId;
    const payload = {
      material: materialId,
      question_text: questionText,
      correct: form.elements.correct.value
    };
    const kelasVal = form.elements.kelas?.value;
    if (kelasVal) payload.kelas = Number(kelasVal);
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
      form.reset();
      this.app.toast.show('Soal Disimpan', this.notice, '✅');
      await this.refreshData();
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }

    this.view.render(this);
    await this.loadQuestions();
  }

  async generateQuestions(form) {
    const materialId = Number(form.elements.material?.value) || this.materialId;
    if (!materialId) {
      this.setFeedback('Pilih materi sumber soal terlebih dahulu.', null);
      return;
    }

    this.materialId = materialId;
    const payload = {
      material: materialId,
      count: Number(form.elements.count.value),
      api_key: form.elements.api_key.value.trim()
    };
    const difficulty = Number(form.elements.difficulty.value);
    if (difficulty) payload.difficulty = difficulty;

    try {
      const result = await ApiClient.adminGenerateQuestions(payload);
      this.error = null;
      this.notice = `${result.created} soal berhasil dibuat AI dan menunggu tinjauan.`;
      if (result.errors?.length) {
        this.notice += ` ${result.errors.length} soal dilewati karena tidak lolos validasi.`;
      }
      form.elements.api_key.value = '';
      this.app.toast.show('Generate AI Selesai', this.notice, '✅');
      await this.refreshData();
    } catch (error) {
      const errors = error?.data?.errors;
      if (Array.isArray(errors) && errors.length) {
        this.setFeedback(`Generate AI gagal: ${errors.slice(0, 2).join(' ')}`, null);
      } else {
        this.setFeedback(errorText(error), null);
      }
      return;
    }

    this.view.render(this);
    await this.loadQuestions();
  }

  async loadCsvPreview(file) {
    if (!file) {
      this.csvFileMeta = null;
      this.csvRawText = '';
      this.csvPreview = null;
      this.view.renderCsvPreview(this);
      return;
    }

    this.csvFileMeta = { name: file.name, size: file.size };
    if (file.size > CSV_MAX_BYTES) {
      this.csvRawText = '';
      this.csvPreview = {
        fileName: file.name,
        fileSize: file.size,
        globalErrors: ['File terlalu besar (maksimal 1 MB).'],
        rows: [],
        validCount: 0,
        errorCount: 0
      };
      this.view.renderCsvPreview(this);
      return;
    }

    this.csvRawText = await file.text();
    this.updateCsvPreview();
  }

  updateCsvPreview() {
    if (!this.csvFileMeta) {
      this.csvPreview = null;
      this.view.renderCsvPreview(this);
      return;
    }
    if (this.csvFileMeta.size > CSV_MAX_BYTES) return;
    this.csvPreview = buildCsvPreview(this.csvRawText, {
      fileName: this.csvFileMeta.name,
      fileSize: this.csvFileMeta.size,
      hasMaterial: Boolean(this.materialId)
    });
    this.view.renderCsvPreview(this);
  }

  async importCsv(form) {
    const materialId = Number(form.elements.material?.value) || this.materialId;
    if (!materialId) {
      this.setFeedback('Pilih materi tujuan terlebih dahulu.', null);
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

    this.materialId = materialId;
    try {
      const result = await ApiClient.adminImportQuestions({
        material: materialId,
        csv,
        review_status: form.elements.review_status.value
      });
      this.error = null;
      // Otomatis redirect dari halaman impor ke halaman tinjauan soal untuk memantau status
      await this.app.router.navigate(
        `${ROUTES.adminSection('tinjauan')}?material=${materialId}&imported=${result.created}`
      );
    } catch (error) {
      this.setFeedback(errorText(error), null);
    }
  }

  triggerCsvDownload(csvText, filename) {
    const blob = new Blob(['\ufeff', csvText], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  async downloadMaterialsCsv(subjectId = null, subjectName = '') {
    try {
      const data = await ApiClient.adminExportMaterialsCsv(subjectId);
      const filename = data.filename || 'materi.csv';
      this.triggerCsvDownload(data.csv || '', filename);
      const label = subjectName ? `mata pelajaran ${subjectName}` : 'semua mata pelajaran';
      const msg = data.count
        ? `${data.count} materi (${label}) diunduh.`
        : `Belum ada materi pada ${label}; template header CSV diunduh.`;
      this.setFeedback(null, msg);
    } catch (error) {
      this.setFeedback(errorText(error), null);
    }
  }

  async downloadTemplate() {
    if (!this.materialId) {
      this.setFeedback('Pilih materi dulu.', null);
      return;
    }

    try {
      const data = await ApiClient.adminQuestionTemplate(this.materialId);
      this.triggerCsvDownload(data.csv, 'template-soal.csv');
      this.setFeedback(null, 'Template CSV diunduh.');
    } catch (error) {
      this.setFeedback(errorText(error), null);
    }
  }

  async loadMaterialCsvPreview(file) {
    if (!file) {
      this.materialCsvFileMeta = null;
      this.materialCsvRawText = '';
      this.materialCsvPreview = null;
      this.view.renderMaterialCsvPreview(this);
      return;
    }

    this.materialCsvFileMeta = { name: file.name, size: file.size };
    if (file.size > CSV_MAX_BYTES * 2) {
      this.materialCsvRawText = '';
      this.materialCsvPreview = {
        fileName: file.name,
        fileSize: file.size,
        globalErrors: ['Ukuran file melebihi batas 2 MB.'],
        rows: [],
        validCount: 0,
        errorCount: 0
      };
      this.view.renderMaterialCsvPreview(this);
      return;
    }

    this.materialCsvRawText = await file.text();
    this.materialCsvPreview = buildMaterialCsvPreview(this.materialCsvRawText, {
      fileName: this.materialCsvFileMeta.name,
      fileSize: this.materialCsvFileMeta.size
    });
    this.view.renderMaterialCsvPreview(this);
  }

  async downloadMaterialTemplate() {
    try {
      const data = await ApiClient.adminMaterialTemplate();
      this.triggerCsvDownload(data.csv || '', 'template-materi.csv');
      this.setFeedback(null, 'Template CSV materi diunduh.');
    } catch (error) {
      this.setFeedback(errorText(error), null);
    }
  }

  async importMaterialCsv(form) {
    const file = form.elements.csv_file.files?.[0];
    if (!file) {
      this.setFeedback('Pilih file CSV materi terlebih dahulu.', null);
      return;
    }

    const csv = this.materialCsvRawText || await file.text();
    if (!csv.trim()) {
      this.setFeedback('File CSV kosong.', null);
      return;
    }

    const preview = this.materialCsvPreview;
    if (preview?.globalErrors?.length) {
      this.setFeedback(preview.globalErrors[0], null);
      return;
    }
    if (preview?.errorCount > 0) {
      this.setFeedback(`Masih ada ${preview.errorCount} baris bermasalah. Perbaiki CSV terlebih dahulu.`, null);
      return;
    }

    const rowCount = preview?.validCount || '';
    const confirmed = await this.app.toast.confirm(
      'Impor Materi CSV?',
      `Anda akan mengimpor ${rowCount ? `${rowCount} materi ` : ''}dari file "${file.name}". Lanjutkan proses impor?`,
      { confirmText: 'Ya, Impor Sekarang', cancelText: 'Batal' }
    );
    if (!confirmed) return;

    try {
      const result = await ApiClient.adminImportMaterials({ csv });
      this.materialCsvFileMeta = null;
      this.materialCsvRawText = '';
      this.materialCsvPreview = null;
      const created = result.created || 0;
      const updated = result.updated || 0;
      const subjectsCreated = result.subjects_created || 0;
      const parts = [];
      if (created > 0) parts.push(`${created} materi baru ditambahkan`);
      if (updated > 0) parts.push(`${updated} materi diperbarui`);
      if (subjectsCreated > 0) parts.push(`${subjectsCreated} mata pelajaran baru dibuat otomatis`);
      this.notice = parts.length
        ? `${parts.join(', ')} dari CSV.`
        : `${created} materi berhasil diimpor dari CSV.`;
      this.error = null;
      this.app.toast.show('Impor Berhasil', this.notice, '✅');
      await this.refreshData();
    } catch (error) {
      this.setFeedback(errorText(error), null);
      return;
    }
    this.view.render(this);
  }
}
