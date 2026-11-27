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

// Konversi link YouTube biasa menjadi Embed bersih tanpa kontrol judul
function formatCleanYoutubeUrl(url) {
  if (!url) return "";
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  const videoId = match && match[2].length === 11 ? match[2] : null;
  return videoId
    ? `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1&showinfo=0`
    : url;
}

// Render PDF ke Canvas agar tidak ada tombol Download/Print
async function renderProtectedPDF(signedUrl) {
  const container = document.getElementById("pdfCanvasContainer");
  container.innerHTML =
    '<p style="color:white;font-size:0.8rem;">Memuat dokumen terproteksi...</p>';
  try {
    const pdf = await pdfjsLib.getDocument(signedUrl).promise;
    document.getElementById("pdfPageInfo").textContent =
      `Total ${pdf.numPages} Hal`;
    container.innerHTML = "";

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.2 });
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
      '<p style="color:#FCA5A5;font-size:0.8rem;">Gagal memuat dokumen PDF.</p>';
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
    // Tab di Ruang Materi
    const btn = document.createElement("button");
    btn.className = `subject-tab ${sub.id === activeSubjectId ? "active" : ""}`;
    btn.textContent = `${sub.ikon || "📘"} ${sub.nama_mapel}`;
    btn.onclick = () => {
      activeSubjectId = sub.id;
      renderSubjects();
      renderMaterials();
    };
    tabsContainer.appendChild(btn);

    // Tombol Pilih Mapel di Gerbang Simulasi TKA
    const simBtn = document.createElement("button");
    simBtn.className = "btn btn-outline";
    simBtn.style.marginTop = "0";
    simBtn.style.textAlign = "left";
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
                <span class="badge badge-${mat.min_tier}">${mat.is_locked ? "🔒 " + mat.min_tier : mat.is_completed ? "✅ Skor: " + mat.skor_evaluasi : mat.min_tier}</span>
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

  // Audio via Signed URL (kedaluwarsa 15 menit)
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

  // PDF via Signed URL + Canvas Renderer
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

  // Render Soal Evaluasi Materi
  const quizContainer = document.getElementById("quizQuestionsContainer");
  const quizSection = document.getElementById("quizSection");
  if (mat.quizzes && mat.quizzes.length > 0) {
    quizSection.style.display = "block";
    quizContainer.innerHTML = mat.quizzes
      .map(
        (q, idx) => `
            <div style="margin-bottom:14px;background:#F8FAFC;padding:10px;border-radius:10px;">
                <div style="font-size:0.85rem;font-weight:600;margin-bottom:6px;">${idx + 1}. ${q.pertanyaan}</div>
                ${["A", "B", "C", "D"]
                  .map(
                    (opt) => `
                    <label style="display:block;font-size:0.82rem;margin-bottom:4px;cursor:pointer;">
                        <input type="radio" name="quiz_${q.id}" value="${opt}"> ${opt}. ${q["opsi_" + opt.toLowerCase()]}
                    </label>
                `,
                  )
                  .join("")}
            </div>
        `,
      )
      .join("");
  } else {
    quizSection.style.display = "block";
    quizContainer.innerHTML =
      '<p style="font-size:0.82rem;color:#64748B;">Klik tombol di bawah untuk menandai materi ini telah selesai dipelajari.</p>';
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
  document.getElementById("badgeTier").textContent =
    `Paket ${u.tier.toUpperCase()}`;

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

  // Switch Gerbang Simulasi vs Materi
  document.getElementById("btnModeSimulasi").addEventListener("click", () => {
    document.getElementById("sectionSimulasi").style.display = "block";
    document.getElementById("sectionMateri").style.display = "none";
  });

  document.getElementById("btnModeMateri").addEventListener("click", () => {
    document.getElementById("sectionMateri").style.display = "block";
    document.getElementById("sectionSimulasi").style.display = "none";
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
          const selected = document.querySelector(
            `input[name="quiz_${q.id}"]:checked`,
          );
          if (!selected) {
            alert("Harap jawab semua soal evaluasi terlebih dahulu.");
            return;
          }
          if (selected.value === q.kunci_jawaban) benar++;
        }
        skor = Math.round((benar / currentMaterial.quizzes.length) * 100);
      }

      const btn = document.getElementById("btnSubmitQuiz");
      btn.disabled = true;
      btn.textContent = "Menyimpan Progres...";

      await supabaseClient.rpc("submit_material_eval", {
        p_username: username,
        p_token: token,
        p_device_id: deviceId,
        p_material_id: currentMaterial.id,
        p_skor: skor,
      });

      btn.disabled = false;
      btn.textContent = "Kirim Jawaban Evaluasi";
      alert(`Evaluasi selesai! Skor Anda: ${skor}`);
      document.getElementById("materialModal").style.display = "none";
      initBeranda();
    });

  document.getElementById("btnLogout").addEventListener("click", () => {
    localStorage.removeItem("eduversa_token");
    localStorage.removeItem("eduversa_username");
    window.location.href = "index.html";
  });
});
