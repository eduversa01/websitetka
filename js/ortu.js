const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);

const username =
  localStorage.getItem("eduversa_parent_username") ||
  localStorage.getItem("eduversa_username");
const parentToken = localStorage.getItem("eduversa_parent_token");
let subjectMasteryChart = null;

function renderSubjectMasteryChart(subjectStats) {
  const ctx = document.getElementById("chartSubjectMastery").getContext("2d");
  if (subjectMasteryChart) subjectMasteryChart.destroy();

  if (!subjectStats || subjectStats.length === 0) {
    return;
  }

  const labels = subjectStats.map((s) => s.nama_mapel);
  const percentages = subjectStats.map((s) =>
    s.total_bab > 0 ? Math.round((s.tuntas_bab / s.total_bab) * 100) : 0,
  );

  subjectMasteryChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Ketuntasan (%)",
          data: percentages,
          backgroundColor: percentages.map((p) =>
            p === 100 ? "#059669" : "#0F172A",
          ),
          borderRadius: 5,
          maxBarThickness: 24,
        },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctxItem) => {
              const stat = subjectStats[ctxItem.dataIndex];
              return ` ${ctxItem.raw}% (${stat.tuntas_bab}/${stat.total_bab} Bab Tuntas)`;
            },
          },
        },
      },
      scales: {
        x: {
          min: 0,
          max: 100,
          ticks: { callback: (val) => val + "%", font: { size: 10 } },
        },
        y: { ticks: { font: { size: 11, weight: "600" } } },
      },
    },
  });
}

async function loadParentDashboard() {
  if (!username || !parentToken) {
    window.location.href = "index.html";
    return;
  }

  const { data, error } = await supabaseClient.rpc("get_parent_dashboard", {
    p_username: username,
    p_parent_token: parentToken,
  });

  if (error || !data || !data.valid) {
    localStorage.removeItem("eduversa_parent_username");
    localStorage.removeItem("eduversa_parent_token");
    window.location.href = "index.html";
    return;
  }

  const anak = data.anak;
  document.getElementById("pNamaAnak").textContent = anak.nama_siswa;
  document.getElementById("pSekolahAnak").textContent =
    `${anak.nama_sekolah} • Jenjang ${anak.jenjang}`;
  document.getElementById("pTierAnak").textContent =
    `PAKET ${anak.tier.toUpperCase()}`;

  const lastLogin = anak.last_login_at
    ? new Date(anak.last_login_at).toLocaleString("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "Belum pernah login";
  document.getElementById("pLastLogin").textContent = lastLogin;

  const total = data.progress.total || 0;
  const selesai = data.progress.selesai || 0;
  document.getElementById("pProgressRatio").textContent =
    `Total: ${selesai}/${total} Bab Tuntas`;

  // Render Grafik Ketuntasan Per Mata Pelajaran
  renderSubjectMasteryChart(data.subject_stats || []);

  const matList = document.getElementById("pMaterialsList");
  if (!data.studied_materials || data.studied_materials.length === 0) {
    matList.innerHTML =
      '<p style="font-size:0.82rem;color:#64748B;">Anak belum mengerjakan evaluasi materi bab.</p>';
  } else {
    matList.innerHTML = data.studied_materials
      .map(
        (m) => `
            <div class="tryout-item" style="border:1px solid #E2E8F0;border-radius:8px;padding:12px;">
                <div>
                    <div style="font-size:0.72rem;font-weight:700;color:#475569;">${m.bab}</div>
                    <div style="font-weight:700;font-size:0.86rem;color:#0F172A;margin-top:2px;">${m.judul}</div>
                </div>
                <div style="text-align:right;">
                    <span class="tryout-score" style="color:${m.is_tuntas ? "#059669" : "#D97706"};font-size:1rem;">${m.skor_evaluasi}</span>
                    <div style="font-size:0.68rem;font-weight:700;color:${m.is_tuntas ? "#059669" : "#D97706"};">${m.is_tuntas ? "TUNTAS" : "BELUM TUNTAS"}</div>
                </div>
            </div>
        `,
      )
      .join("");
  }

  const tryList = document.getElementById("pTryoutList");
  const recBox = document.getElementById("pWeakRecommendation");
  const allWeak = new Set();

  if (!data.tryouts || data.tryouts.length === 0) {
    tryList.innerHTML =
      '<p style="font-size:0.82rem;color:#64748B;">Belum ada riwayat nilai Simulasi TKA.</p>';
    recBox.textContent =
      "Belum ada data kelemahan topik karena anak belum mengikuti ujian Simulasi TKA.";
  } else {
    tryList.innerHTML = data.tryouts
      .map((t) => {
        if (Array.isArray(t.weak_topics)) {
          t.weak_topics.forEach((w) => {
            const label = typeof w === "string" ? w : w?.topik;
            if (label) allWeak.add(label);
          });
        }
        return `
                <div class="tryout-item" style="border:1px solid #E2E8F0;border-radius:8px;padding:12px;">
                    <div>
                        <div style="font-weight:700;font-size:0.86rem;color:#0F172A;">${t.judul_tryout}</div>
                        <div style="font-size:0.74rem;color:#64748B;">${t.nama_mapel} • ${new Date(t.created_at).toLocaleDateString("id-ID")}</div>
                    </div>
                    <div class="tryout-score" style="color:#0F172A;">${t.skor}</div>
                </div>
            `;
      })
      .join("");

    if (allWeak.size > 0) {
      recBox.innerHTML =
        "Berdasarkan jawaban yang salah pada simulasi TKA, anak disarankan mengulang materi:<br>" +
        Array.from(allWeak)
          .map((topic) => `• <strong>${topic}</strong>`)
          .join("<br>");
    } else {
      recBox.textContent =
        "Hasil simulasi TKA anak sangat baik di seluruh topik yang diujikan.";
    }
  }

  const logList = document.getElementById("pActivityLogs");
  if (!data.logs || data.logs.length === 0) {
    logList.innerHTML =
      '<p style="font-size:0.82rem;color:#64748B;">Belum ada riwayat aktivitas.</p>';
  } else {
    logList.innerHTML = data.logs
      .map(
        (l) => `
            <div style="background:#F8FAFC;border:1px solid #E2E8F0;padding:10px 12px;border-radius:8px;">
                <div style="font-weight:700;font-size:0.8rem;color:#0F172A;">${l.aktivitas}</div>
                <div style="font-size:0.75rem;color:#475569;margin-top:2px;">${l.detail}</div>
                <div style="font-size:0.68rem;color:#94A3B8;margin-top:4px;">${new Date(l.created_at).toLocaleString("id-ID")}</div>
            </div>
        `,
      )
      .join("");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadParentDashboard();
  document.getElementById("btnParentLogout").addEventListener("click", () => {
    localStorage.removeItem("eduversa_parent_username");
    localStorage.removeItem("eduversa_parent_token");
    window.location.href = "index.html";
  });
});
