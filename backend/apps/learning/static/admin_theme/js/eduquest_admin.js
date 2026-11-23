/* Interaksi kecil untuk tema admin: sidebar mobile, filter periode, toast. */
(function () {
  "use strict";

  var sidebar = document.getElementById("eq-sidebar");
  var toggle = document.getElementById("eq-sidebar-toggle");
  var scrim = document.getElementById("eq-sidebar-scrim");

  function setSidebar(open) {
    if (!sidebar) return;
    sidebar.classList.toggle("is-open", open);
    if (scrim) scrim.hidden = !open;
    if (toggle) toggle.setAttribute("aria-expanded", open ? "true" : "false");
  }

  if (toggle) {
    toggle.addEventListener("click", function () {
      setSidebar(!sidebar.classList.contains("is-open"));
    });
  }
  if (scrim) {
    scrim.addEventListener("click", function () {
      setSidebar(false);
    });
  }
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") setSidebar(false);
  });

  document.querySelectorAll("[data-eq-autosubmit]").forEach(function (select) {
    select.addEventListener("change", function () {
      if (select.form) select.form.submit();
    });
  });

  document.querySelectorAll(".messagelist li").forEach(function (toast) {
    function dismiss() {
      toast.classList.add("is-leaving");
      window.setTimeout(function () {
        toast.remove();
      }, 260);
    }
    toast.addEventListener("click", dismiss);
    window.setTimeout(dismiss, 6000);
  });

  // Django tidak merender tabel saat hasil kosong; tampilkan langkah berikutnya.
  var listRoot = document.querySelector("#changelist .changelist-form-container > div");
  if (listRoot && document.body.classList.contains("change-list") && !document.querySelector("#changelist .results")) {
    var messages = {
      "model-question": "Belum ada soal. Tambah soal manual, impor CSV, atau generate dengan AI.",
      "model-material": "Belum ada materi. Tambah materi atau unggah file .md.",
      "model-questionreport": "Belum ada laporan soal. Laporan dari siswa akan muncul di sini.",
      "model-quizattempt": "Belum ada riwayat kuis. Percobaan siswa akan tercatat di sini.",
      "model-studentprofile": "Belum ada siswa. Tambahkan akun siswa terlebih dahulu."
    };
    var text = "Belum ada data. Tambahkan data baru untuk memulai.";
    Object.keys(messages).forEach(function (key) {
      if (document.body.classList.contains(key)) text = messages[key];
    });
    var empty = document.createElement("div");
    empty.className = "eq-empty";
    var title = document.createElement("strong");
    title.textContent = "Belum ada data";
    var detail = document.createElement("p");
    detail.textContent = text;
    empty.appendChild(title);
    empty.appendChild(detail);
    var footer = listRoot.querySelector(".changelist-footer");
    listRoot.insertBefore(empty, footer || null);
  }
})();

