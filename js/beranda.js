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
let studentChartInstance = null;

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

function renderChart() {
  const ctx = document.getElementById("studentChart").getContext("2d");
  if (studentChartInstance) studentChartInstance.destroy();

  const labels =
    allTryouts.length > 0
      ? allTryouts.map((t, i) => `Tryout ${i + 1}`)
      : ["Mulai", "Target TKA"];
  const scores =
    allTryouts.length > 0 ? allTryouts.map((t) => t.skor) : [0, 85];

  if (allTryouts.length > 0) {
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    document.getElementById("avgScoreBadge").textContent = `Rata-rata: ${avg}`;
  }

  studentChartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Skor Simulasi TKA",
          data: scores,
          borderColor: "#1565C0",
          backgroundColor: "rgba(21, 101, 192, 0.12)",
          borderWidth: 2.5,
          tension: 0.35,
          fill: true,
          pointBackgroundColor: "#0D47A1",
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

function updateStatsUI() {
  const total = allMaterials.length;
  const selesai = allMaterials.filter((m) => m.is_completed).length;
  const persen = total === 0 ? 0 : Math.round((selesai / total) * 100);
  document.getElementById("progressMateriText").textContent =
    `${persen}% (${selesai}/${total} Modul)`;
  document.getElementById("progressSimulasiText").textContent =
    `${allTryouts.length} Kali`;
}

function renderSubjects() {
  const tabsContainer = document.getElementById("subjectTabs");
  const simList = document.getElementById("simulasiSubjectList");
  tabsContainer.innerHTML = "";
  simList.innerHTML = "";

  allSubjects.forEach((sub) => {
    const btn = document.createElement("button");
    btn.className = `subject-tab ${sub.id === activeSubjectId ? "active" : ""}`;
    btn.textContent = `${sub.ikon || "📘"} ${sub.nama_mapel}`;
    btn.onclick = () => {
      activeSubjectId = sub.id;
      renderSubjects();
      renderMaterials();
    };
    tabsContainer.appendChild(btn);

    const simBtn = document.createElement("button");
    simBtn.className = "btn btn-outline";
    simBtn.style.marginTop = "0";
    simBtn.style.display = "flex";
    simBtn.style.justifyContent = "space-between";
    simBtn.innerHTML = `<span>${sub.ikon || "📘"} Simulasi TKA ${sub.nama_mapel}</span> <span>➔</span>`;
    simBtn.onclick = () => {
      localStorage.setItem("eduversa_sim_subject_id", sub.id);
      localStorage.setItem("eduversa_sim_subject_name", sub.nama_mapel);
      window.location.href = "SimulasiLogin.html";
    };
    simList.appendChild(simBtn);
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
                <span class="badge badge-${mat.min_tier}">${mat.is_locked ? "🔒 " + mat.min_tier : mat.is_completed ? "✅ Skor Tertinggi: " + mat.skor_evaluasi : mat.min_tier}</span>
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

  // Video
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

  // Audio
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

  // PDF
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

  // Tracking Percobaan & Kuota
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
      `<strong>📊 Riwayat Percobaan Anda:</strong><br>` +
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

  // Render Soal Tunggal & Grup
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
  if (allSubjects.length > 0) activeSubjectId = allSubjects[0].id;

  updateStatsUI();
  renderChart();
  renderSubjects();
  renderMaterials();
}

document.addEventListener("DOMContentLoaded", () => {
  initBeranda();

  const btnSim = document.getElementById("btnModeSimulasi");
  const btnMat = document.getElementById("btnModeMateri");

  btnSim.addEventListener("click", () => {
    document.getElementById("sectionSimulasi").style.display = "block";
    document.getElementById("sectionMateri").style.display = "none";
    btnSim.style.background = "#1565C0";
    btnSim.style.color = "white";
    btnSim.querySelector("div:nth-child(2)").style.color = "white";
    btnSim.querySelector("div:nth-child(3)").style.color = "#DBEAFE";

    btnMat.style.background = "#EFF6FF";
    btnMat.style.color = "#0D47A1";
    btnMat.querySelector("div:nth-child(3)").style.color = "#475569";
  });

  btnMat.addEventListener("click", () => {
    document.getElementById("sectionMateri").style.display = "block";
    document.getElementById("sectionSimulasi").style.display = "none";
    btnMat.style.background = "#1565C0";
    btnMat.style.color = "white";
    btnMat.querySelector("div:nth-child(3)").style.color = "#DBEAFE";

    btnSim.style.background = "#EFF6FF";
    btnSim.style.color = "#0D47A1";
    btnSim.querySelector("div:nth-child(2)").style.color = "#0D47A1";
    btnSim.querySelector("div:nth-child(3)").style.color = "#475569";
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
