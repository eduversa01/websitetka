const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);
pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

const username = localStorage.getItem("eduversa_username");
const token = localStorage.getItem("eduversa_token");
const deviceId = localStorage.getItem("eduversa_device_id");

let allSubjects = [];
let allMaterials = [];
let allTryouts = [];
let activeSubjectId = null;
let currentMaterial = null;
let chartMateriInstance = null;
let chartTryoutInstance = null;

async function setupUpgradeLink() {
  try {
    const res = await fetch("data/app-config.json");
    const cfg = await res.json();
    const btnUpgrade = document.getElementById("btnUpgradeWa");
    btnUpgrade.href = `https://wa.me/${cfg.adminWhatsappNumber}?text=${encodeURIComponent(cfg.upgradeMessage || "Halo Admin, saya ingin upgrade paket Eduversa TKA.")}`;
  } catch (e) {}
}

function formatCleanYoutubeUrl(url) {
  if (!url) return "";
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  const videoId = match && match[2].length === 11 ? match[2] : null;
  return videoId
    ? `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1&showinfo=0`
    : url;
}

async function renderProtectedPDF(signedUrl) {
  const container = document.getElementById("pdfCanvasContainer");
  container.innerHTML =
    '<p style="color:white;font-size:0.85rem;margin-top:40px;">Memuat halaman PDF...</p>';
  try {
    const pdf = await pdfjsLib.getDocument(signedUrl).promise;
    document.getElementById("pdfPageInfo").textContent =
      `Total ${pdf.numPages} Hal`;
    container.innerHTML = "";

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      canvas.height = viewport.height;
      canvas.width = viewport.width;
      canvas.style.width = "100%";
      canvas.style.borderRadius = "6px";
      container.appendChild(canvas);
      await page.render({ canvasContext: context, viewport: viewport }).promise;
    }
  } catch (e) {
    container.innerHTML =
      '<p style="color:#FCA5A5;font-size:0.85rem;">Gagal memuat dokumen PDF.</p>';
  }
}

// ==============================================================
// RENDER GRAFIK & STATISTIK DINAMIS BERDASARKAN MAPEL AKTIF
// ==============================================================
function renderSubjectAnalytics() {
  const activeSub = allSubjects.find((s) => s.id === activeSubjectId);
  if (!activeSub) return;

  document.getElementById("chartSubjectTitle").textContent =
    `📊 Performa ${activeSub.nama_mapel}`;
  document.getElementById("btnSimulasiLabel").textContent =
    `Simulasi ${activeSub.kode_mapel}`;

  // Filter Materi & Tryout khusus Mapel Aktif
  const subMaterials = allMaterials.filter(
    (m) => m.subject_id === activeSubjectId,
  );
  const subTryouts = allTryouts.filter(
    (t) =>
      t.subject_id === activeSubjectId ||
      t.nama_mapel.toLowerCase() === activeSub.nama_mapel.toLowerCase(),
  );

  // Update Angka Ketuntasan Bab & Jumlah Simulasi Mapel Ini
  const totalBab = subMaterials.length;
  const selesaiBab = subMaterials.filter((m) => m.is_completed).length;
  const persenBab =
    totalBab === 0 ? 0 : Math.round((selesaiBab / totalBab) * 100);
  document.getElementById("progressMateriText").textContent =
    `${persenBab}% (${selesaiBab}/${totalBab} Bab)`;
  document.getElementById("progressSimulasiText").textContent =
    `${subTryouts.length} Kali`;

  // 1. GRAFIK EVALUASI PER MATERI (Skor Percobaan Awal vs Percobaan Terakhir + Info Jumlah Percobaan)
  const ctxMat = document.getElementById("chartMateriCanvas").getContext("2d");
  if (chartMateriInstance) chartMateriInstance.destroy();

  const matLabels =
    subMaterials.length > 0
      ? subMaterials.map((m) => `${m.bab} (${(m.attempts || []).length}x)`)
      : ["Belum Ada Bab"];

  const firstAttemptScores =
    subMaterials.length > 0
      ? subMaterials.map((m) =>
          m.attempts && m.attempts.length > 0 ? m.attempts[0].skor : 0,
        )
      : [0];

  const latestAttemptScores =
    subMaterials.length > 0
      ? subMaterials.map((m) =>
          m.attempts && m.attempts.length > 0
            ? m.attempts[m.attempts.length - 1].skor
            : 0,
        )
      : [0];

  chartMateriInstance = new Chart(ctxMat, {
    type: "bar",
    data: {
      labels: matLabels,
      datasets: [
        {
          label: "Percobaan ke-1",
          data: firstAttemptScores,
          backgroundColor: "#93C5FD",
          borderRadius: 4,
        },
        {
          label: "Percobaan Terakhir",
          data: latestAttemptScores,
          backgroundColor: "#1565C0",
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "bottom",
          labels: { boxWidth: 10, font: { size: 10 } },
        },
        tooltip: {
          callbacks: {
            afterBody: function (context) {
              const idx = context[0].dataIndex;
              const mat = subMaterials[idx];
              if (!mat || !mat.attempts || mat.attempts.length === 0)
                return "Belum pernah dikerjakan";
              const riwayat = mat.attempts
                .map((a) => `Ke-${a.attempt_number}: ${a.skor}`)
                .join(" | ");
              return `Total Coba: ${mat.attempts.length}x\nRiwayat: ${riwayat}`;
            },
          },
        },
      },
      scales: {
        y: { min: 0, max: 100, ticks: { font: { size: 10 } } },
        x: { ticks: { font: { size: 10 } } },
      },
    },
  });

  // 2. GRAFIK SIMULASI CAT TKA KHUSUS MAPEL AKTIF
  const ctxTry = document.getElementById("chartTryoutCanvas").getContext("2d");
  if (chartTryoutInstance) chartTryoutInstance.destroy();

  const tryLabels =
    subTryouts.length > 0
      ? subTryouts.map((t, i) => `Simulasi #${i + 1}`)
      : ["Belum Simulasi"];
  const tryScores = subTryouts.length > 0 ? subTryouts.map((t) => t.skor) : [0];

  if (subTryouts.length > 0) {
    const avg = Math.round(
      tryScores.reduce((a, b) => a + b, 0) / tryScores.length,
    );
    document.getElementById("avgTryoutMapel").textContent = `Rata-rata: ${avg}`;
  } else {
    document.getElementById("avgTryoutMapel").textContent = "Belum ada data";
  }

  chartTryoutInstance = new Chart(ctxTry, {
    type: "line",
    data: {
      labels: tryLabels,
      datasets: [
        {
          label: `Skor CAT ${activeSub.nama_mapel}`,
          data: tryScores,
          borderColor: "#16A34A",
          backgroundColor: "rgba(22, 163, 74, 0.12)",
          borderWidth: 2.5,
          tension: 0.3,
          fill: true,
          pointBackgroundColor: "#15803D",
          pointRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { min: 0, max: 100, ticks: { font: { size: 10 } } },
        x: { ticks: { font: { size: 10 } } },
      },
    },
  });
}

function renderSubjects() {
  const tabsContainer = document.getElementById("subjectTabs");
  tabsContainer.innerHTML = "";

  allSubjects.forEach((sub) => {
    const btn = document.createElement("button");
    btn.className = `subject-tab ${sub.id === activeSubjectId ? "active" : ""}`;
    btn.textContent = `${sub.ikon || "📘"} ${sub.nama_mapel}`;
    btn.onclick = () => {
      activeSubjectId = sub.id;
      renderSubjects();
      renderSubjectAnalytics();
      renderMaterials();
    };
    tabsContainer.appendChild(btn);
  });
}

function renderMaterials() {
  const listContainer = document.getElementById("materialList");
  const filtered = allMaterials.filter((m) => m.subject_id === activeSubjectId);

  if (filtered.length === 0) {
    listContainer.innerHTML =
      '<p style="text-align:center;color:#64748B;font-size:0.85rem;padding:20px;">Belum ada materi untuk mata pelajaran ini.</p>';
    return;
  }

  listContainer.innerHTML = "";
  filtered.forEach((mat) => {
    const card = document.createElement("div");
    card.className = `material-card ${mat.is_locked ? "locked" : ""} ${mat.is_completed ? "completed" : ""}`;

    const attemptCount = (mat.attempts || []).length;
    const mediaIcons = [
      mat.video_url ? "🎥 Video" : "",
      mat.pdf_path ? "📄 PDF" : "",
      mat.audio_path ? "🎧 Audio" : "",
    ]
      .filter(Boolean)
      .join(" • ");

    card.innerHTML = `
            <div class="material-top">
                <span class="material-bab">${mat.bab}</span>
                <span class="badge badge-${mat.min_tier}">
                    ${mat.is_locked ? "🔒 " + mat.min_tier : mat.is_completed ? `✅ Tertinggi: ${mat.skor_evaluasi} (${attemptCount}x coba)` : mat.min_tier}
                </span>
            </div>
            <div class="material-title">${mat.judul}</div>
            <div class="material-desc">${mat.ringkasan || ""}</div>
            ${mediaIcons ? `<div style="font-size:0.72rem;color:#1565C0;font-weight:600;margin-bottom:8px;">${mediaIcons}</div>` : ""}
            <button type="button" class="btn ${mat.is_locked ? "btn-gold" : "btn-primary"} btn-sm">
                ${mat.is_locked ? "Terkunci - Upgrade Paket" : "Mulai Belajar & Evaluasi"}
            </button>
        `;

    card.querySelector("button").onclick = () => {
      if (mat.is_locked) {
        alert(
          `Materi ini khusus paket ${mat.min_tier.toUpperCase()}. Hubungi WhatsApp Admin untuk upgrade.`,
        );
        return;
      }
      openMaterialModal(mat);
    };
    listContainer.appendChild(card);
  });
}

function renderSingleQuestionHTML(q, numberLabel) {
  let inputHTML = "";

  if (q.tipe_soal === "single_choice") {
    const opts = q.options_data;
    inputHTML = Object.keys(opts)
      .map(
        (key) => `
            <label style="display:block;font-size:0.84rem;margin-bottom:6px;cursor:pointer;">
                <input type="radio" name="q_${q.id}" value="${key}"> <strong>${key}.</strong> ${opts[key]}
            </label>
        `,
      )
      .join("");
  } else if (q.tipe_soal === "mcma") {
    const opts = q.options_data;
    inputHTML =
      `<div style="font-size:0.74rem;color:#1565C0;font-weight:600;margin-bottom:6px;">*Pilih lebih dari satu jawaban benar:</div>` +
      Object.keys(opts)
        .map(
          (key) => `
            <label style="display:block;font-size:0.84rem;margin-bottom:6px;cursor:pointer;">
                <input type="checkbox" name="q_${q.id}" value="${key}"> <strong>${key}.</strong> ${opts[key]}
            </label>
        `,
        )
        .join("");
  } else if (q.tipe_soal === "category") {
    const statements = q.options_data.statements || [];
    const labels = q.options_data.labels || ["Benar", "Salah"];
    inputHTML = `
            <table style="width:100%;border-collapse:collapse;font-size:0.8rem;margin-top:6px;">
                <thead>
                    <tr style="background:#E2E8F0;">
                        <th style="padding:6px;text-align:left;">Pernyataan</th>
                        <th style="padding:6px;text-align:center;">${labels[0]}</th>
                        <th style="padding:6px;text-align:center;">${labels[1]}</th>
                    </tr>
                </thead>
                <tbody>
                    ${statements
                      .map(
                        (stmt, sIdx) => `
                        <tr style="border-bottom:1px solid #E2E8F0;">
                            <td style="padding:6px;">${stmt}</td>
                            <td style="text-align:center;"><input type="radio" name="q_${q.id}_row_${sIdx}" value="${labels[0]}"></td>
                            <td style="text-align:center;"><input type="radio" name="q_${q.id}_row_${sIdx}" value="${labels[1]}"></td>
                        </tr>
                    `,
                      )
                      .join("")}
                </tbody>
            </table>
        `;
  }

  return `
        <div style="margin-bottom:14px;background:#F8FAFC;padding:12px;border-radius:10px;border:1px solid #E2E8F0;">
            <div style="font-size:0.86rem;font-weight:700;margin-bottom:8px;color:#1E293B;">${numberLabel}. ${q.pertanyaan}</div>
            ${inputHTML}
        </div>
    `;
}

async function openMaterialModal(mat) {
  currentMaterial = mat;
  document.getElementById("modalBab").textContent = mat.bab;
  document.getElementById("modalJudul").textContent = mat.judul;
  document.getElementById("modalKonten").textContent = mat.konten_teks || "";

  const videoWrap = document.getElementById("videoWrapper");
  if (mat.video_url) {
    videoWrap.style.display = "block";
    document.getElementById("modalVideoFrame").src = formatCleanYoutubeUrl(
      mat.video_url,
    );
  } else {
    videoWrap.style.display = "none";
    document.getElementById("modalVideoFrame").src = "";
  }

  const audioWrap = document.getElementById("audioWrapper");
  if (mat.audio_path) {
    audioWrap.style.display = "block";
    const { data } = await supabaseClient.storage
      .from("eduversa_media")
      .createSignedUrl(mat.audio_path, 900);
    if (data) document.getElementById("modalAudioPlayer").src = data.signedUrl;
  } else {
    audioWrap.style.display = "none";
  }

  const pdfWrap = document.getElementById("pdfWrapper");
  if (mat.pdf_path) {
    pdfWrap.style.display = "block";
    const { data } = await supabaseClient.storage
      .from("eduversa_media")
      .createSignedUrl(mat.pdf_path, 900);
    if (data) renderProtectedPDF(data.signedUrl);
  } else {
    pdfWrap.style.display = "none";
  }

  const attempts = mat.attempts || [];
  const maxAttempts = mat.max_attempts || 1;
  const sisa =
    maxAttempts >= 999
      ? "Unlimited (Premium)"
      : `${Math.max(0, maxAttempts - attempts.length)}x lagi`;
  document.getElementById("attemptQuotaBadge").textContent = `Sisa: ${sisa}`;

  const historyBox = document.getElementById("attemptHistoryBox");
  if (attempts.length > 0) {
    historyBox.style.display = "block";
    historyBox.innerHTML =
      `<strong>📊 Riwayat Percobaan Anda (${attempts.length}x):</strong><br>` +
      attempts
        .map(
          (a) =>
            `• Percobaan ke-${a.attempt_number}: <strong>Skor ${a.skor}</strong>`,
        )
        .join("<br>");
  } else {
    historyBox.style.display = "none";
  }

  const btnSubmit = document.getElementById("btnSubmitQuiz");
  if (attempts.length >= maxAttempts) {
    btnSubmit.disabled = true;
    btnSubmit.textContent = `Batas Percobaan (${maxAttempts}x) Tercapai`;
  } else {
    btnSubmit.disabled = false;
    btnSubmit.textContent = "Kirim Jawaban Evaluasi";
  }

  const quizContainer = document.getElementById("quizQuestionsContainer");
  if (!mat.quizzes || mat.quizzes.length === 0) {
    quizContainer.innerHTML =
      '<p style="font-size:0.82rem;color:#64748B;">Klik tombol di bawah untuk menandai materi selesai.</p>';
  } else {
    let html = "";
    let nomor = 1;
    const renderedGroups = new Set();

    mat.quizzes.forEach((q) => {
      if (q.group_id && !renderedGroups.has(q.group_id)) {
        renderedGroups.add(q.group_id);
        const grp = (mat.question_groups || []).find(
          (g) => g.id === q.group_id,
        );
        if (grp) {
          html += `
                        <div style="background:#EFF6FF;border-left:4px solid #1565C0;padding:12px;border-radius:10px;margin-bottom:10px;">
                            <div style="font-size:0.75rem;font-weight:700;color:#1565C0;margin-bottom:4px;">📖 STIMULUS SOAL GRUP: ${grp.judul_stimulus}</div>
                            <div style="font-size:0.84rem;color:#1E293B;line-height:1.5;white-space:pre-line;">${grp.teks_stimulus}</div>
                        </div>
                    `;
        }
      }
      html += renderSingleQuestionHTML(q, nomor++);
    });
    quizContainer.innerHTML = html;
  }

  document.getElementById("materialModal").style.display = "flex";
}

async function initBeranda() {
  if (!username || !token || !deviceId) {
    window.location.href = "index.html";
    return;
  }

  const { data, error } = await supabaseClient.rpc("get_beranda_data", {
    p_username: username,
    p_token: token,
    p_device_id: deviceId,
  });

  if (error || !data || !data.valid) {
    localStorage.removeItem("eduversa_token");
    window.location.href = "index.html";
    return;
  }

  if (data.is_first_login) {
    window.location.href = "EduBio.html";
    return;
  }

  const u = data.user;
  document.getElementById("displayNamaSiswa").textContent = u.nama_siswa;
  document.getElementById("displayNamaSekolah").textContent = u.nama_sekolah;
  document.getElementById("badgeJenjang").textContent = `Jenjang ${u.jenjang}`;

  const badgeTier = document.getElementById("badgeTier");
  badgeTier.textContent = `Paket ${u.tier.toUpperCase()}`;
  badgeTier.className = `badge badge-${u.tier}`;

  if (u.tier !== "premium") {
    document.getElementById("upgradeBox").style.display = "block";
    setupUpgradeLink();
  }

  const exp = new Date(u.expired_at).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  document.getElementById("displayExpired").textContent = `Aktif s.d. ${exp}`;

  allSubjects = data.subjects;
  allMaterials = data.materials;
  allTryouts = data.tryouts;
  if (allSubjects.length > 0 && !activeSubjectId) {
    activeSubjectId = allSubjects[0].id;
  }

  renderSubjects();
  renderSubjectAnalytics();
  renderMaterials();
}

document.addEventListener("DOMContentLoaded", () => {
  initBeranda();

  // Switch sub-tab Grafik: Evaluasi Bab vs Simulasi TKA
  const tabChartMat = document.getElementById("tabChartMateri");
  const tabChartTry = document.getElementById("tabChartTryout");

  tabChartMat.addEventListener("click", () => {
    document.getElementById("wrapChartMateri").style.display = "block";
    document.getElementById("wrapChartTryout").style.display = "none";
    tabChartMat.style.background = "#1565C0";
    tabChartMat.style.color = "white";
    tabChartTry.style.background = "#F1F5F9";
    tabChartTry.style.color = "#475569";
  });

  tabChartTry.addEventListener("click", () => {
    document.getElementById("wrapChartTryout").style.display = "block";
    document.getElementById("wrapChartMateri").style.display = "none";
    tabChartTry.style.background = "#16A34A";
    tabChartTry.style.color = "white";
    tabChartMat.style.background = "#F1F5F9";
    tabChartMat.style.color = "#475569";
  });

  // Tombol Langsung Masuk Simulasi TKA Mapel Aktif
  document
    .getElementById("btnStartSimulasiMapel")
    .addEventListener("click", () => {
      const activeSub = allSubjects.find((s) => s.id === activeSubjectId);
      if (!activeSub) return;
      localStorage.setItem("eduversa_sim_subject_id", activeSub.id);
      localStorage.setItem("eduversa_sim_subject_name", activeSub.nama_mapel);
      window.location.href = "SimulasiLogin.html";
    });

  document.getElementById("btnCloseModal").addEventListener("click", () => {
    document.getElementById("materialModal").style.display = "none";
    document.getElementById("modalVideoFrame").src = "";
  });

  document
    .getElementById("btnSubmitQuiz")
    .addEventListener("click", async () => {
      if (!currentMaterial) return;
      let skor = 100;

      if (currentMaterial.quizzes && currentMaterial.quizzes.length > 0) {
        let benar = 0;
        for (const q of currentMaterial.quizzes) {
          if (q.tipe_soal === "single_choice") {
            const sel = document.querySelector(
              `input[name="q_${q.id}"]:checked`,
            );
            if (!sel) {
              alert("Harap lengkapi semua jawaban.");
              return;
            }
            if (sel.value === q.answer_key) benar++;
          } else if (q.tipe_soal === "mcma") {
            const checked = Array.from(
              document.querySelectorAll(`input[name="q_${q.id}"]:checked`),
            )
              .map((el) => el.value)
              .sort();
            if (checked.length === 0) {
              alert(
                "Pilih minimal satu jawaban pada soal pilihan ganda kompleks.",
              );
              return;
            }
            const keySorted = [...q.answer_key].sort();
            if (JSON.stringify(checked) === JSON.stringify(keySorted)) benar++;
          } else if (q.tipe_soal === "category") {
            const statements = q.options_data.statements || [];
            const userAns = [];
            for (let i = 0; i < statements.length; i++) {
              const rowSel = document.querySelector(
                `input[name="q_${q.id}_row_${i}"]:checked`,
              );
              if (!rowSel) {
                alert(
                  "Harap isi semua pernyataan Benar/Salah pada soal kategori.",
                );
                return;
              }
              userAns.push(rowSel.value);
            }
            if (JSON.stringify(userAns) === JSON.stringify(q.answer_key))
              benar++;
          }
        }
        skor = Math.round((benar / currentMaterial.quizzes.length) * 100);
      }

      const btn = document.getElementById("btnSubmitQuiz");
      btn.disabled = true;
      btn.textContent = "Menyimpan Percobaan...";

      const { data } = await supabaseClient.rpc("submit_material_eval", {
        p_username: username,
        p_token: token,
        p_device_id: deviceId,
        p_material_id: currentMaterial.id,
        p_skor: skor,
      });

      btn.disabled = false;
      if (data && data.status === "limit_reached") {
        alert(data.message);
        return;
      }

      alert(
        `Percobaan ke-${data.attempt_number} tercatat!\nSkor Evaluasi Anda: ${skor}`,
      );
      document.getElementById("materialModal").style.display = "none";
      initBeranda();
    });

  document.getElementById("btnLogout").addEventListener("click", () => {
    localStorage.removeItem("eduversa_token");
    localStorage.removeItem("eduversa_username");
    window.location.href = "index.html";
  });
});
