const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);

const username =
  localStorage.getItem("eduversa_parent_username") ||
  localStorage.getItem("eduversa_username");
const parentToken = localStorage.getItem("eduversa_parent_token");

let subjectMasteryChart = null;
let tryoutTrendChart = null;
let cachedDashboardData = null;
let activeMapelTab = "ALL";
let mapelTabsList = [];

function renderSubjectMasteryChart(subjectStats) {
  const ctx = document.getElementById("chartSubjectMastery").getContext("2d");
  if (subjectMasteryChart) subjectMasteryChart.destroy();

  if (!subjectStats || subjectStats.length === 0) return;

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

function renderTryoutTrendChart(tryouts) {
  const card = document.getElementById("tryoutTrendCard");
  if (!tryouts || tryouts.length === 0) {
    card.style.display = "none";
    return;
  }

  card.style.display = "block";
  const ordered = [...tryouts].reverse();
  const labels = ordered.map((t, i) => {
    const dt = new Date(t.created_at).toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
    });
    return `#${i + 1} (${dt})`;
  });
  const scores = ordered.map((t) => Number(t.skor) || 0);

  const ctx = document.getElementById("chartTryoutTrend").getContext("2d");
  if (tryoutTrendChart) tryoutTrendChart.destroy();

  tryoutTrendChart = new Chart(ctx, {
    type: "line",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Skor Simulasi",
          data: scores,
          borderColor: "#0F172A",
          backgroundColor: "rgba(15, 23, 42, 0.08)",
          borderWidth: 2.2,
          pointBackgroundColor: "#059669",
          pointRadius: 4,
          tension: 0.25,
          fill: true,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (items) => ordered[items[0].dataIndex].judul_tryout,
            label: (item) => ` Skor: ${item.raw}`,
          },
        },
      },
      scales: {
        y: { min: 0, max: 100, ticks: { font: { size: 10 } } },
        x: { ticks: { font: { size: 10 } } },
      },
    },
  });
}

function selectMapelTab(tabId) {
  activeMapelTab = String(tabId);
  const container = document.getElementById("mapelTabsContainer");

  container.querySelectorAll(".mapel-pill").forEach((btn) => {
    const isMatch =
      String(btn.getAttribute("data-mapel-id")) === activeMapelTab;
    btn.classList.toggle("active", isMatch);
    if (isMatch) {
      btn.scrollIntoView({
        behavior: "smooth",
        inline: "center",
        block: "nearest",
      });
    }
  });

  const currentIndex = mapelTabsList.findIndex(
    (t) => String(t.id) === activeMapelTab,
  );
  const btnPrev = document.getElementById("btnPrevMapelTab");
  const btnNext = document.getElementById("btnNextMapelTab");
  if (btnPrev) btnPrev.disabled = currentIndex <= 0;
  if (btnNext)
    btnNext.disabled =
      currentIndex === -1 || currentIndex >= mapelTabsList.length - 1;

  renderFilteredMaterials();
}

function renderMapelTabs(subjectStats, allMaterials) {
  const container = document.getElementById("mapelTabsContainer");

  mapelTabsList = [
    { id: "ALL", label: `Semua (${allMaterials.length})` },
    ...(subjectStats || []).map((s) => ({
      id: String(s.subject_id),
      label: `${s.nama_mapel} (${s.tuntas_bab}/${s.total_bab})`,
    })),
  ];

  container.innerHTML = mapelTabsList
    .map(
      (t) => `
      <button
        type="button"
        class="mapel-pill ${String(activeMapelTab) === String(t.id) ? "active" : ""}"
        data-mapel-id="${t.id}"
      >
        ${t.label}
      </button>
    `,
    )
    .join("");

  container.querySelectorAll(".mapel-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectMapelTab(btn.getAttribute("data-mapel-id"));
    });
  });

  selectMapelTab(activeMapelTab);
}

function renderFilteredMaterials() {
  const matList = document.getElementById("pMaterialsList");
  const onlyIncomplete = document.getElementById("chkOnlyIncomplete").checked;
  const allMaterials = cachedDashboardData?.all_materials || [];

  const filtered = allMaterials.filter((m) => {
    const matchTab =
      activeMapelTab === "ALL" ||
      String(m.subject_id) === String(activeMapelTab);
    const matchStatus = !onlyIncomplete || m.status_belajar !== "tuntas";
    return matchTab && matchStatus;
  });

  if (filtered.length === 0) {
    matList.innerHTML = `<p style="font-size:0.82rem;color:#64748B;padding:10px;background:#F8FAFC;border-radius:8px;border:1px dashed #CBD5E1;">Tidak ada bab yang perlu ditampilkan pada filter ini.</p>`;
    return;
  }

  matList.innerHTML = filtered
    .map((m) => {
      let badgeColor = "#64748B";
      let badgeText = "BELUM DIKERJAKAN";
      let scoreDisplay = "-";
      let cardBg = "#F8FAFC";

      if (m.status_belajar === "tuntas") {
        badgeColor = "#059669";
        badgeText = "TUNTAS";
        scoreDisplay = m.skor_evaluasi;
        cardBg = "#FFFFFF";
      } else if (m.status_belajar === "belum_tuntas") {
        badgeColor = "#D97706";
        badgeText = "BELUM TUNTAS";
        scoreDisplay = m.skor_evaluasi;
        cardBg = "#FFFBEB";
      }

      return `
        <div class="tryout-item" style="border:1px solid #E2E8F0;border-radius:8px;padding:11px 12px;background:${cardBg};">
          <div style="min-width:0;padding-right:10px;">
            <div style="font-size:0.7rem;font-weight:700;color:#475569;">
              ${activeMapelTab === "ALL" ? `${m.nama_mapel} • ` : ""}${m.bab}
            </div>
            <div style="font-weight:700;font-size:0.85rem;color:#0F172A;margin-top:2px;">${m.judul}</div>
          </div>
          <div style="text-align:right;flex-shrink:0;">
            <span class="tryout-score" style="color:${badgeColor};font-size:0.98rem;">${scoreDisplay}</span>
            <div style="font-size:0.65rem;font-weight:700;color:${badgeColor};margin-top:1px;">${badgeText}</div>
          </div>
        </div>
      `;
    })
    .join("");
}

function buildDiagnosticPanel(data, tryouts, avgSkor, activeDaysCount) {
  const recBox = document.getElementById("pWeakRecommendation");
  const badge = document.getElementById("pReadinessBadge");
  const allMaterials = data.all_materials || [];
  const totalBab = data.progress.total || 0;
  const selesaiBab = data.progress.selesai || 0;

  // 1. Kumpulkan topik lemah dari Simulasi TKA beserta akurasinya
  const weakTryoutMap = new Map();
  tryouts.forEach((t) => {
    if (Array.isArray(t.weak_topics)) {
      t.weak_topics.forEach((w) => {
        if (typeof w === "string") {
          if (!weakTryoutMap.has(w)) weakTryoutMap.set(w, null);
        } else if (w?.topik) {
          const prev = weakTryoutMap.get(w.topik);
          if (prev === undefined || prev === null || w.akurasi < prev) {
            weakTryoutMap.set(w.topik, w.akurasi);
          }
        }
      });
    }
  });

  // 2. Kumpulkan bab materi yang skornya < 100 (belum tuntas)
  const incompleteMaterials = allMaterials.filter(
    (m) => m.status_belajar === "belum_tuntas",
  );
  const unstartedCount = allMaterials.filter(
    (m) => m.status_belajar === "belum_dikerjakan",
  ).length;

  // 3. Tentukan Status Kesiapan Belajar
  if (tryouts.length === 0 && selesaiBab === 0) {
    badge.textContent = "BELUM MEMULAI BELAJAR";
    badge.style.background = "#FEE2E2";
    badge.style.color = "#991B1B";
  } else if (
    (typeof avgSkor === "number" && avgSkor < 65) ||
    weakTryoutMap.size >= 3 ||
    activeDaysCount <= 1
  ) {
    badge.textContent = "PERLU PENDAMPINGAN INTENSIF";
    badge.style.background = "#FEE2E2";
    badge.style.color = "#991B1B";
  } else if (weakTryoutMap.size > 0 || incompleteMaterials.length > 0) {
    badge.textContent = "CUKUP BAIK • PERLU PENGUATAN";
    badge.style.background = "#FEF3C7";
    badge.style.color = "#92400E";
  } else {
    badge.textContent = "SANGAT BAIK & SIAP TKA";
    badge.style.background = "#D1FAE5";
    badge.style.color = "#065F46";
  }

  // 4. Susun Rincian Diagnostik & Saran Konkret untuk Orang Tua
  let html = "";

  // Bagian A: Topik Lemah pada Simulasi TKA
  if (weakTryoutMap.size > 0) {
    const items = Array.from(weakTryoutMap.entries())
      .slice(0, 4)
      .map(([topik, akurasi]) =>
        akurasi !== null
          ? `<li><strong>${topik}</strong> (akurasi benar hanya <strong>${akurasi}%</strong>)</li>`
          : `<li><strong>${topik}</strong></li>`,
      )
      .join("");
    html += `
      <div class="focus-subbox">
        <div style="font-size:0.73rem;font-weight:700;color:#B91C1C;margin-bottom:3px;">
          1. Topik Simulasi TKA yang Masih Lemah (&lt;70%):
        </div>
        <ul style="margin:0;padding-left:16px;font-size:0.75rem;color:#334155;">${items}</ul>
      </div>
    `;
  }

  // Bagian B: Evaluasi Bab yang Belum Mencapai Nilai 100
  if (incompleteMaterials.length > 0) {
    const matItems = incompleteMaterials
      .slice(0, 3)
      .map(
        (m) =>
          `<li><strong>${m.nama_mapel}</strong> (${m.bab}: ${m.judul}) — Nilai saat ini: <strong>${m.skor_evaluasi}</strong></li>`,
      )
      .join("");
    html += `
      <div class="focus-subbox">
        <div style="font-size:0.73rem;font-weight:700;color:#B45309;margin-bottom:3px;">
          2. Evaluasi Bab Belum Tuntas (Wajib Nilai 100):
        </div>
        <ul style="margin:0;padding-left:16px;font-size:0.75rem;color:#334155;">${matItems}</ul>
      </div>
    `;
  }

  // Bagian C: Saran Langkah Praktis untuk Orang Tua
  const actionTips = [];
  if (activeDaysCount <= 2) {
    actionTips.push(
      `Keaktifan minggu ini baru <strong>${activeDaysCount} hari</strong>; jadwalkan rutin minimal 30 menit belajar setiap hari.`,
    );
  }
  if (incompleteMaterials.length > 0) {
    actionTips.push(
      `Minta anak mengulang kuis evaluasi bab yang nilainya belum 100 agar konsep dasarnya kuat sebelum simulasi.`,
    );
  }
  if (weakTryoutMap.size > 0) {
    actionTips.push(
      `Fokuskan latihan soal minggu ini pada topik simulasi yang akurasinya di bawah 70%.`,
    );
  }
  if (unstartedCount > 0 && selesaiBab < totalBab) {
    actionTips.push(
      `Masih ada <strong>${unstartedCount} bab</strong> yang belum dibuka; pantau agar dicicil bertahap.`,
    );
  }
  if (actionTips.length === 0) {
    actionTips.push(
      `Pertahankan ritme belajar anak dan coba paket Simulasi TKA berikutnya untuk menjaga kecepatan pengerjaan.`,
    );
  }

  html += `
    <div class="focus-subbox" style="background:#FFFBEB;border-style:dashed;">
      <div style="font-size:0.73rem;font-weight:700;color:#0F172A;margin-bottom:3px;">
        Saran Langkah untuk Orang Tua Minggu Ini:
      </div>
      <ul style="margin:0;padding-left:16px;font-size:0.75rem;color:#334155;">
        ${actionTips.map((t) => `<li>${t}</li>`).join("")}
      </ul>
    </div>
  `;

  recBox.innerHTML = html;
  return Array.from(weakTryoutMap.keys());
}

function shareSummaryToWhatsApp(
  anak,
  avgSkor,
  activeDaysCount,
  selesai,
  total,
  weakArray,
) {
  const weakText =
    weakArray.length > 0
      ? `\n*Materi yang perlu diperdalam:*\n${weakArray.map((w) => `- ${w}`).join("\n")}`
      : `\n*Catatan:* Semua materi simulasi dikuasai dengan baik.`;

  const text =
    `*LAPORAN PROGRES BELAJAR EDUVERSA*\n` +
    `Nama Siswa: *${anak.nama_siswa}*\n` +
    `Jenjang: ${anak.jenjang} (Paket ${anak.tier.toUpperCase()})\n` +
    `Ketuntasan Materi: *${selesai}/${total} Bab Tuntas*\n` +
    `Rata-rata Skor Simulasi TKA: *${avgSkor}*\n` +
    `Keaktifan 7 Hari Terakhir: *${activeDaysCount} hari belajar*` +
    weakText;

  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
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

  cachedDashboardData = data;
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

  // Status Masa Aktif Paket
  const expEl = document.getElementById("pExpiredAt");
  const renewBtn = document.getElementById("btnRenewWa");
  if (anak.tier === "free" || !anak.expired_at) {
    expEl.textContent = anak.tier === "free" ? "Gratis (Terbatas)" : "Aktif";
    if (anak.tier === "free") {
      renewBtn.style.display = "inline-block";
      renewBtn.textContent = "Upgrade Paket";
      renewBtn.href = `https://wa.me/6285179838108?text=${encodeURIComponent(`Halo Admin Eduversa, saya orang tua dari ${anak.nama_siswa} (${username}) ingin upgrade paket belajar.`)}`;
    }
  } else {
    const expDate = new Date(anak.expired_at);
    const daysLeft = Math.ceil((expDate - new Date()) / (1000 * 60 * 60 * 24));
    expEl.textContent = expDate.toLocaleDateString("id-ID", {
      dateStyle: "medium",
    });
    if (daysLeft <= 7) {
      expEl.style.color = "#FCA5A5";
      renewBtn.style.display = "inline-block";
      renewBtn.href = `https://wa.me/6285179838108?text=${encodeURIComponent(`Halo Admin Eduversa, saya orang tua dari ${anak.nama_siswa} (${username}) ingin memperpanjang masa aktif paket belajar.`)}`;
    }
  }

  // Hitung 3 KPI Cepat
  const total = data.progress.total || 0;
  const selesai = data.progress.selesai || 0;
  document.getElementById("pProgressRatio").textContent =
    `Total: ${selesai}/${total} Bab Tuntas`;
  document.getElementById("kpiBabTuntas").textContent = `${selesai}/${total}`;

  const tryouts = data.tryouts || [];
  const avgSkor =
    tryouts.length > 0
      ? Math.round(
          tryouts.reduce((acc, t) => acc + (Number(t.skor) || 0), 0) /
            tryouts.length,
        )
      : "-";
  document.getElementById("kpiAvgTryout").textContent = avgSkor;

  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const uniqueDays = new Set(
    (data.logs || [])
      .filter((l) => new Date(l.created_at).getTime() >= sevenDaysAgo)
      .map((l) => new Date(l.created_at).toDateString()),
  );
  document.getElementById("kpiActiveDays").textContent =
    `${uniqueDays.size} Hari`;

  // Render Grafik & Tab Evaluasi Bab
  renderSubjectMasteryChart(data.subject_stats || []);
  renderTryoutTrendChart(tryouts);
  renderMapelTabs(data.subject_stats || [], data.all_materials || []);

  // Render Panel Diagnostik & Saran Pendampingan
  const weakList = buildDiagnosticPanel(
    data,
    tryouts,
    avgSkor,
    uniqueDays.size,
  );

  // Render Riwayat Simulasi TKA
  const tryList = document.getElementById("pTryoutList");
  if (tryouts.length === 0) {
    tryList.innerHTML =
      '<p style="font-size:0.82rem;color:#64748B;">Belum ada riwayat nilai Simulasi TKA.</p>';
  } else {
    tryList.innerHTML = tryouts
      .map(
        (t) => `
          <div class="tryout-item" style="border:1px solid #E2E8F0;border-radius:8px;padding:12px;">
            <div>
              <div style="font-weight:700;font-size:0.86rem;color:#0F172A;">${t.judul_tryout}</div>
              <div style="font-size:0.74rem;color:#64748B;">${t.nama_mapel} • ${new Date(t.created_at).toLocaleDateString("id-ID")}</div>
            </div>
            <div class="tryout-score" style="color:#0F172A;">${t.skor}</div>
          </div>
        `,
      )
      .join("");
  }

  document.getElementById("btnShareReportWa").onclick = () =>
    shareSummaryToWhatsApp(
      anak,
      avgSkor,
      uniqueDays.size,
      selesai,
      total,
      weakList,
    );

  // Render Log Aktivitas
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

  // Tombol < dan > langsung memindahkan tab aktif ke tab sebelum/sesudahnya
  document.getElementById("btnPrevMapelTab").addEventListener("click", () => {
    const idx = mapelTabsList.findIndex(
      (t) => String(t.id) === String(activeMapelTab),
    );
    if (idx > 0) {
      selectMapelTab(mapelTabsList[idx - 1].id);
    }
  });

  document.getElementById("btnNextMapelTab").addEventListener("click", () => {
    const idx = mapelTabsList.findIndex(
      (t) => String(t.id) === String(activeMapelTab),
    );
    if (idx >= 0 && idx < mapelTabsList.length - 1) {
      selectMapelTab(mapelTabsList[idx + 1].id);
    }
  });

  document
    .getElementById("chkOnlyIncomplete")
    .addEventListener("change", renderFilteredMaterials);

  document.getElementById("btnParentLogout").addEventListener("click", () => {
    localStorage.removeItem("eduversa_parent_username");
    localStorage.removeItem("eduversa_parent_token");
    window.location.href = "index.html";
  });
});
