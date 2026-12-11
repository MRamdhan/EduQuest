# 📖 Dokumentasi Lengkap API EduQuest

> **Panduan Integrasi untuk Frontend Developer (Raffa & Raffi)**  
> **Base URL:** `http://127.0.0.1:8000/api/`  
> **Format Request & Response:** JSON (`Content-Type: application/json`)  
> **Autentikasi:** Token Authentication (`Authorization: Token <token>`)

---

## Konfigurasi keamanan

- Instal dependensi dari `backend/requirements.txt`, termasuk `nh3` untuk menyaring HTML materi. Gunakan `DJANGO_SECRET_KEY` acak tersendiri per lingkungan. Buat dengan `python -c "import secrets; print(secrets.token_urlsafe(64))"` dan simpan di pengelola rahasia atau `backend/.env` lokal yang diabaikan Git.
- Untuk HTTP lokal, gunakan `DJANGO_DEBUG=true`. Di produksi tetapkan `DJANGO_DEBUG=false`, `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS` dan `DJANGO_CSRF_TRUSTED_ORIGINS` secara eksplisit. Pisahkan daftar dengan koma. Origin memuat skema dan port. Jangan salin konfigurasi lokal ke produksi.
- Saat debug mati, Django mengalihkan HTTP ke HTTPS, mewajibkan cookie Secure, dan mengirim HSTS satu jam. Pastikan Django mengenali HTTPS di balik proxy tepercaya sebelum deployment. Aktifkan `DJANGO_HSTS_INCLUDE_SUBDOMAINS` hanya setelah semua subdomain mendukung HTTPS. `DJANGO_HSTS_PRELOAD` memerlukan opsi tersebut dan menaikkan durasi menjadi satu tahun. Uji dengan `python manage.py check --deploy`.
- `python manage.py seed_demo` hanya membuat data referensi. Untuk akun lokal, aktifkan debug dan tetapkan dua sandi berbeda melalui `EDUQUEST_DEMO_STUDENT_PASSWORD` dan `EDUQUEST_DEMO_ADMIN_PASSWORD`, lalu jalankan `python manage.py seed_demo --with-users`. Hapus variabel sandi setelah penggunaan. Akun lama tidak diubah. Jika pernah memakai kredensial demo bawaan, ganti sandinya dan cabut token lama.
- API admin memerlukan staf aktif serta izin Django per model dan operasi. Berikan izin melalui grup. Daftar siswa memerlukan `accounts.view_studentprofile`. Dashboard membutuhkan izin lihat materi, soal, laporan soal, dan sesi kuis. Impor materi memerlukan izin tambah serta ubah materi dan tambah mapel. Impor atau pembuatan soal AI memerlukan izin tambah soal serta lihat materi.
- Kunci pribadi dari formulir Google AI Studio hanya dikirim ke endpoint resmi Gemini. Untuk penyedia lain, gunakan konfigurasi server tanpa mengisi kunci di formulir.

## Perubahan kontrak API dan migrasi

- Jalankan `python manage.py migrate` dari folder backend pada salinan basis data yang sudah dicadangkan sebelum memakai versi ini. Migrasi `accounts.0003` menambahkan penghitung penggunaan. Migrasi `learning.0008` menambahkan batas unik dan menyimpan level awal serta akhir sesi. Jika sesi ganda ditemukan, sesi dengan jawaban benar terbanyak tetap aktif. Jika jumlahnya sama, sesi terbaru dipertahankan. Laporan terbuka ganda yang lebih lama ditandai ditinjau. Tidak ada baris sesi atau laporan yang dihapus.
- Level sesi lama direkonstruksi dari transaksi XP bertanggal dan hadiah sesi sehingga bisa berupa perkiraan jika buku transaksi tidak lengkap. Saldo XP lama tidak diubah. XP soal hanya diberikan untuk jawaban benar pertama per siswa dan ID soal bank. Latihan berikutnya tetap memengaruhi skor. XP materi diberikan sekali per siswa dan materi.
- Login API dan Django admin berbagi batas 10 percobaan per nama akun dan 30 per alamat koneksi dalam 15 menit, termasuk percobaan berhasil. Balasan 429 berarti batas tercapai. Header `X-Forwarded-For` diabaikan. Perhatikan bahwa jika semua pengguna berada di belakang satu reverse proxy, mereka dapat berbagi batas IP.
- Chat dan rekomendasi berbagi kuota bawaan 30 permintaan per jam per akun (`API_TUTOR_RATE`). Panggilan model dari chat, rekomendasi, dan hint memiliki penghitung bersama di database dengan batas per akun dan global (`AI_GLOBAL_HOURLY_LIMIT`, bawaan 300 per jam). Batas menghitung permintaan logis, bukan token atau pengulangan HTTP internal. Rekomendasi disimpan di cache per akun dan topik selama 10 menit. Saat penyedia gagal atau kuota model habis, gunakan respons lokal. Permintaan API yang melewati throttle mendapat 429.
- Chat baru tidak disimpan di tabel percakapan. Penyedia eksternal masih menerima pertanyaan dan konteks yang sudah disaring. Jangan masukkan data pribadi. Untuk riwayat sebelum perubahan, `python manage.py purge_tutor_history` hanya menghitung baris. Opsi `--confirm` menghapus semua percakapan lama secara permanen dan hanya digunakan setelah mendapat izin penghapusan.

## Perlindungan tambahan

- Detail materi hanya menyertakan prasyarat terbit. Relasi ke draf dan arsip tetap tersimpan untuk pengelolaan.
- Django admin menolak unggahan soal CSV di atas 1.000.000 byte sebelum membaca isinya. Unggahan besar ditampung sementara di disk. Terapkan juga batas ukuran request pada reverse proxy.
- Ekspor CSV materi menandai sel berawalan operator formula sebagai teks. Impor langsung mengenali dan melepas penanda ini. Aplikasi spreadsheet yang menyimpan ulang berkas bisa mengubah format CSV.
- Login bertumpang tindih untuk akun yang sama memakai hasil rotasi token yang sama. Login baru setelah respons sebelumnya tetap mengganti token. Kegagalan rotasi membatalkan perubahan.
- Frontend memakai aset lokal dan URL API yang mengikuti host halaman. Lihat [panduan frontend](../frontend/README.md) untuk konfigurasi LAN dan cara membangun ulang aset.

## 📑 Daftar Isi
1. [Autentikasi & Akun](#1-autentikasi--profil-siswa)
2. [Jenjang, Kelas, & Mata Pelajaran](#2-jenjang-kelas--mata-pelajaran)
3. [Materi Pembelajaran](#3-materi-pembelajaran)
4. [Sistem Kuis & Gamifikasi](#4-sistem-kuis--latihan-adaptif)
5. [AI Tutor](#5-ai-tutor)
6. [Contoh Kode Integrasi Frontend (JavaScript)](#6-helper-javascript-untuk-frontend)

---

## 1. Autentikasi & Profil Siswa

### 🔹 Registrasi Akun Baru
- **Endpoint:** `POST /api/auth/register/`
- **Akses:** Publik (tanpa token)
- **Request Body:**
```json
{
  "username": "budi_santoso",
  "password": "Password123!",
  "password_confirm": "Password123!",
  "education_level": "SD",
  "kelas": 4,
  "email": "budi@example.com",
  "first_name": "Budi"
}
```
> *Catatan:* `education_level` bisa berupa kode (`"SD"`, `"SMP"`, `"SMA"`) atau ID angka. `kelas` harus sesuai dengan jenjang (SD: 1-6, SMP: 7-9, SMA: 10-12).

- **Response Success (201 Created):**
```json
{
  "token": "9944b09199c62bcf9418ad846dd0e4bbdfc6ee4b",
  "user": {
    "id": 1,
    "username": "budi_santoso",
    "email": "budi@example.com",
    "first_name": "Budi",
    "date_joined": "2026-11-04T08:00:00Z",
    "education_level": { "id": 1, "code": "SD", "name": "SD" },
    "kelas": 4
  }
}
```

---

### 🔹 Login
- **Endpoint:** `POST /api/auth/login/`
- **Request Body:**
```json
{
  "username": "budi_santoso",
  "password": "Password123!"
}
```
- **Response Success (200 OK):**
```json
{
  "token": "9944b09199c62bcf9418ad846dd0e4bbdfc6ee4b",
  "user": {
    "id": 1,
    "username": "budi_santoso",
    "email": "budi@example.com",
    "first_name": "Budi",
    "education_level": { "id": 1, "code": "SD", "name": "SD" },
    "kelas": 4
  }
}
```

---

### 🔹 Profil Siswa Saat Ini
- **Endpoint:** `GET /api/auth/me/`
- **Header:** `Authorization: Token <token>`
- **Response (200 OK):**
```json
{
  "id": 1,
  "username": "budi_santoso",
  "email": "budi@example.com",
  "first_name": "Budi",
  "education_level": { "id": 1, "code": "SD", "name": "SD" },
  "kelas": 4
}
```

---

### 🔹 Update Kelas / Profil
- **Endpoint:** `PATCH /api/auth/me/`
- **Header:** `Authorization: Token <token>`
- **Request Body:**
```json
{
  "first_name": "Budi Santoso",
  "education_level": "SMA",
  "kelas": 11
}
```

---

## 2. Jenjang, Kelas, & Mata Pelajaran

### 🔹 Daftar Jenjang & Pilihan Kelas
- **Endpoint:** `GET /api/levels/`
- **Akses:** Publik
- **Response (200 OK):**
```json
[
  {
    "id": 1,
    "code": "SD",
    "name": "SD",
    "order": 1,
    "subject_count": 1,
    "kelas_options": [1, 2, 3, 4, 5, 6]
  },
  {
    "id": 2,
    "code": "SMP",
    "name": "SMP",
    "order": 2,
    "subject_count": 1,
    "kelas_options": [7, 8, 9]
  },
  {
    "id": 3,
    "code": "SMA",
    "name": "SMA/SMK",
    "order": 3,
    "subject_count": 1,
    "kelas_options": [10, 11, 12]
  }
]
```

---

### 🔹 Daftar Mata Pelajaran & Sisa Nyawa
- **Endpoint:** `GET /api/subjects/?level=SD&kelas=4`
- **Header:** `Authorization: Token <token>`
- **Query Params:** `level` (opsional), `kelas` (opsional: 1-12)
- **Response (200 OK):**
```json
[
  {
    "id": 1,
    "name": "IPA",
    "slug": "ipa-sd",
    "icon": "🔬",
    "level": "SD",
    "level_name": "SD",
    "material_count": 3,
    "lives": 3,
    "max_lives": 3,
    "next_life_at": null,
    "seconds_to_next_life": null
  }
]
```
> *Catatan Nyawa:* Setiap mapel punya 3 nyawa. Jika berkurang, 1 nyawa pulih otomatis setiap 5 menit (300 detik). `seconds_to_next_life` berisi hitungan mundur (detik).

---

## 3. Materi Pembelajaran

### 🔹 Daftar Materi
- **Endpoint:** `GET /api/materials/?level=SMA&kelas=11`
- **Header:** `Authorization: Token <token>`
- **Query Params:**
  - `level`: `"SD"` / `"SMP"` / `"SMA"`
  - `kelas`: `1` - `12`
  - `subject`: ID angka mata pelajaran
  - `search`: kata pencarian (judul/topik)
- **Response (200 OK):**
```json
[
  {
    "id": 10,
    "title": "Sistem Gerak dan Pernapasan Manusia",
    "slug": "sistem-gerak-dan-pernapasan-manusia",
    "kelas": 11,
    "topic": "Sistem Gerak dan Pernapasan Manusia",
    "topic_code": "SMA-BIO-09",
    "summary": "Materi sistem gerak dan pernapasan manusia...",
    "estimated_minutes": 10,
    "order": 9,
    "status": "published",
    "subject": {
      "id": 4,
      "name": "Biologi",
      "level": "SMA",
      "level_name": "SMA/SMK"
    },
    "completed": false
  }
]
```

---

### 🔹 Detail Materi (Isi Lengkap)
- **Endpoint:** `GET /api/materials/<id>/`
- **Header:** `Authorization: Token <token>`
- **Response (200 OK):**
```json
{
  "id": 10,
  "title": "Sistem Gerak dan Pernapasan Manusia",
  "content": "# Sistem Gerak dan Pernapasan Manusia\n\nIsi materi markdown...",
  "content_html": "<h1>Sistem Gerak dan Pernapasan Manusia</h1><p>...</p>",
  "summary": "...",
  "kelas": 11,
  "completed": false
}
```

---

### 🔹 Tandai Materi Selesai
- **Endpoint:** `POST /api/materials/<id>/complete/`
- Ambil `reading_token` dari `GET /api/materials/<id>/` lalu kirim JSON `{"reading_token":"<token>"}`. Bukti akses berlaku 24 jam untuk siswa dan versi materi yang sama. Jika tidak valid, buka kembali materi. Token ini menunjukkan akses ke detail, bukan tingkat pemahaman siswa.
- **Header:** `Authorization: Token <token>`
- **Response (200 OK):**
```json
{
  "progress": {"xp": 15},
  "xp_gained": 15,
  "already_completed": false
}
```

---

## 4. Sistem Kuis & Latihan Adaptif

### 🔹 Mulai Sesi Kuis (5 Soal)
- **Endpoint:** `POST /api/quizzes/`
- **Header:** `Authorization: Token <token>`
- **Request Body:**
```json
{
  "material_id": 10,
  "difficulty": 1
}
```
*(Parameter `difficulty` opsional: 1=Dasar, 2=Menengah, 3=Lanjut).*

- **Response (201 Created):**
```json
{
  "attempt": {
    "id": 42,
    "status": "in_progress",
    "target_difficulty": 1,
    "total_questions": 5,
    "questions": [
      {
        "id": 101,
        "order": 1,
        "difficulty": 1,
        "question_text": "Nutrien yang sangat penting dalam pembentukan tulang adalah....",
        "options": [
          { "key": "A", "text": "karbohidrat dan lemak" },
          { "key": "B", "text": "kalsium dan vitamin D" },
          { "key": "C", "text": "protein dan vitamin C" },
          { "key": "D", "text": "besi dan vitamin A" }
        ],
        "is_resolved": false,
        "attempts": 0
      }
    ]
  },
  "lives": 3,
  "max_lives": 3,
  "rank": { "name": "Silver", "icon": "🥈" },
  "unlocked_difficulty": 2
}
```

---

### 🔹 Menjawab Soal Kuis
- **Endpoint:** `POST /api/quizzes/<attempt_id>/answer/`
- **Header:** `Authorization: Token <token>`
- **Request Body:**
```json
{
  "question_id": 101,
  "option": "B"
}
```

#### Skenario 1: Jawaban Benar
```json
{
  "correct": true,
  "retry": false,
  "lives": 3,
  "xp_gained": 10,
  "session_ended": false,
  "next_question": {
    "id": 102,
    "order": 2,
    "question_text": "Soal berikutnya...",
    "options": [...]
  }
}
```

#### Skenario 2: Jawaban Salah (Nyawa Masih Ada)
```json
{
  "correct": false,
  "retry": true,
  "lives": 2,
  "session_ended": false,
  "next_question": {
    "id": 101,
    "order": 1,
    "attempts": 1,
    "question_text": "Nutrien yang sangat penting dalam pembentukan tulang adalah....",
    "options": [...]
  }
}
```
> *Perhatikan:* Soal tetap sama, `retry: true`, dan **TIDAK ADA HINT** selama nyawa masih ada. Siswa diberi kesempatan menjawab lagi.

#### Skenario 3: Jawaban Salah & Nyawa Habis (Sesi Selesai Lebih Awal)
```json
{
  "correct": false,
  "retry": false,
  "lives": 0,
  "session_ended": true,
  "summary": {
    "score": {
      "total": 5,
      "correct": 1,
      "wrong": 1,
      "unanswered": 3,
      "percent": 20.0
    },
    "reward": {
      "xp_gained": 10,
      "lives": 0,
      "ended_early": true
    },
    "answers": [
      {
        "question_id": 101,
        "selected_option": "B",
        "correct_option": "B",
        "is_correct": true,
        "attempts": 1,
        "explanation": "Jawaban benar: B. kalsium dan vitamin D",
        "hint": ""
      },
      {
        "question_id": 102,
        "selected_option": "A",
        "correct_option": "B",
        "is_correct": false,
        "attempts": 1,
        "explanation": "Jawaban benar: B. Otot antartulang rusuk",
        "hint": "Halo! Fokuslah pada jenis respirasi dada, yang mekanisme utamanya digerakkan oleh otot di sela tulang rusuk..."
      }
    ]
  }
}
```
> *Perhatikan:* Saat nyawa habis, seluruh kunci jawaban, penjelasan, dan **Hint AI spesifik** untuk soal yang pernah salah otomatis muncul di `summary.answers`.

### 🔹 Laporkan Soal Bermasalah
- **Endpoint:** `POST /api/questions/<question_id>/report/`
- Siswa hanya dapat melaporkan soal yang pernah tersedia di sesi miliknya. Laporan baru mendapat 201, pengiriman ulang mendapat 200 dengan ID laporan terbuka yang sama. Batas 20 permintaan per jam per siswa.
- **Header:** `Authorization: Token <token>`
- **Request Body:**
```json
{
  "reason": "wrong_key",
  "note": "Kunci jawaban sepertinya tertukar."
}
```
- **Pilihan `reason`:** `wrong_key`, `unclear`, `typo`, `off_topic`, `other`.
- **Response Success (201 Created):**
```json
{
  "id": 9,
  "status": "open",
  "question_id": 101
}
```
> Laporan tampil di Django Admin → *Laporan soal* dan dipakai sebagai pengecualian pada mesin adaptasi.

---

## 5. AI Tutor

### 🔹 Tanya AI Tutor Seputar Materi
- **Endpoint:** `POST /api/tutor/ask/`
- **Header:** `Authorization: Token <token>`
- **Request Body:**
```json
{
  "material_id": 10,
  "question": "Mengapa saat berolahraga napas kita menjadi lebih cepat?"
}
```
- **Response Success (200 OK):**
```json
{
  "available": true,
  "degraded": false,
  "provider": "gemini",
  "answer": "Saat berolahraga, otot-otot tubuh bekerja lebih keras dan membutuhkan banyak energi serta oksigen. Oleh karena itu, paru-paru dan jantung bekerja lebih cepat untuk memompa oksigen ke seluruh tubuh!",
  "material_id": 10
}
```

---

## 6. Admin Konten (Staff)

Semua endpoint admin memakai `Authorization: Token <token>` dan hanya bisa diakses akun `is_staff = true` (tersedia di response `GET /api/auth/me/`). Akun siswa mendapat `403`.

### 🔹 Dashboard Admin
- **Endpoint:** `GET /api/admin/dashboard/`
- Mengembalikan statistik konten, aktivitas kuis enam bulan terakhir, persentase soal ditinjau, serta enam laporan terbaru untuk halaman admin frontend.

### 🔹 Daftar Materi
- **Endpoint:** `GET /api/admin/materials/?search=&subject=`
- **Response Success (200 OK):**
```json
[
  {
    "id": 12,
    "title": "Besaran dan Pengukuran",
    "subject": "IPA",
    "subject_id": 3,
    "level": "SMP",
    "kelas": 7,
    "topic": "Besaran dan Pengukuran",
    "topic_code": "SMP-IPA-01",
    "status": "published",
    "question_count": 5
  }
]
```

### 🔹 Unggah Materi
- **Endpoint:** `POST /api/admin/materials/`
- **Request Body:**
```json
{
  "subject": 3,
  "markdown": "# Besaran dan Pengukuran\n\n**ID Topik:** SMP-IPA-01\n**Kelas:** 7\n...",
  "status": "published"
}
```
- `markdown` boleh diganti `title` + `content`. Field `title` dan `topic_code` opsional untuk menimpa hasil parsing Markdown.

### 🔹 Daftar & Buat Soal
- **Daftar:** `GET /api/admin/questions/?material=<id>` (tanpa `material` = 100 soal terbaru).
- **Buat:** `POST /api/admin/questions/`
```json
{
  "material": 12,
  "difficulty": 1,
  "question_text": "Apa satuan gaya?",
  "option_a": "Newton",
  "option_b": "Joule",
  "option_c": "Watt",
  "option_d": "Pascal",
  "correct": "A",
  "explanation": "Gaya diukur dalam newton."
}
```
- Mapel, kelas, topik, dan `topic_code` diambil dari materi. `review_status` default `reviewed`.

### 🔹 Template & Impor CSV
- **Template:** `GET /api/admin/questions/import/?material=<id>` → `{ "csv": "...", "columns": [...] }`
- **Impor:** `POST /api/admin/questions/import/`
```json
{
  "material": 12,
  "csv": "question_text,option_a,option_b,correct\nApa satuan gaya?,Newton,Joule,A\n",
  "review_status": "validated"
}
```
- Response `201 Created`: `{ "created": 2, "errors": [] }`. Jika ada baris salah, `400` dan tidak ada soal yang disimpan.

### 🔹 Generate Soal dengan AI
- **Endpoint:** `POST /api/admin/questions/generate-ai/`
```json
{
  "material": 12,
  "count": 5,
  "difficulty": 1,
  "api_key": "opsional"
}
```
- API key Google AI Studio hanya digunakan untuk permintaan tersebut dan tidak disimpan. Jika dikosongkan, server memakai key environment. Soal baru masuk sebagai `imported` untuk ditinjau sebelum digunakan.

### 🔹 Data Siswa, Riwayat, dan Laporan
- **Siswa:** `GET /api/admin/students/` (hingga 100 siswa dengan jenjang, kelas, XP, dan rank).
- **Riwayat kuis:** `GET /api/admin/quiz-history/` (hingga 100 percobaan terbaru).
- **Laporan:** `GET /api/admin/questions/reports/`; perbarui status lewat `PATCH /api/admin/questions/reports/<id>/` dengan status `reviewed` atau `resolved`.
- **Tinjauan soal massal:** `PATCH /api/admin/questions/` dengan daftar `ids` dan `review_status` `reviewed`, `published`, atau `rejected`.

---

## 7. Helper JavaScript untuk Frontend

Frontend developer dapat menyalin file JavaScript bantuan ini untuk mempermudah pemanggilan API:

```javascript
// static/js/api.js

import { API_BASE_URL as API_BASE } from './js/config/constants.js';

class EduQuestAPI {
  static getToken() {
    return localStorage.getItem('eduquest_token');
  }

  static setToken(token) {
    localStorage.setItem('eduquest_token', token);
  }

  static removeToken() {
    localStorage.removeItem('eduquest_token');
  }

  static async request(endpoint, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };

    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Token ${token}`;
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw { status: response.status, data };
    }

    return data;
  }

  // Auth
  static login(username, password) {
    return this.request('/auth/login/', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  }

  static register(userData) {
    return this.request('/auth/register/', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
  }

  static getProfile() {
    return this.request('/auth/me/');
  }

  // Levels & Subjects
  static getLevels() {
    return this.request('/levels/');
  }

  static getSubjects(level, kelas) {
    let query = '';
    if (level && kelas) query = `?level=${level}&kelas=${kelas}`;
    else if (level) query = `?level=${level}`;
    return this.request(`/subjects/${query}`);
  }

  // Materials
  static getMaterials(level, kelas, subjectId) {
    const params = new URLSearchParams();
    if (level) params.append('level', level);
    if (kelas) params.append('kelas', kelas);
    if (subjectId) params.append('subject', subjectId);
    return this.request(`/materials/?${params.toString()}`);
  }

  static getMaterialDetail(id) {
    return this.request(`/materials/${id}/`);
  }

  static completeMaterial(id, readingToken) {
    return this.request(`/materials/${id}/complete/`, {
      method: 'POST',
      body: JSON.stringify({ reading_token: readingToken })
    });
  }

  // Quizzes
  static startQuiz(materialId, difficulty = 1) {
    return this.request('/quizzes/', {
      method: 'POST',
      body: JSON.stringify({ material_id: materialId, difficulty }),
    });
  }

  static answerQuestion(attemptId, questionId, option) {
    return this.request(`/quizzes/${attemptId}/answer/`, {
      method: 'POST',
      body: JSON.stringify({ question_id: questionId, option }),
    });
  }

  // AI Tutor
  static askTutor(materialId, question) {
    return this.request('/tutor/ask/', {
      method: 'POST',
      body: JSON.stringify({ material_id: materialId, question }),
    });
  }
}
```

