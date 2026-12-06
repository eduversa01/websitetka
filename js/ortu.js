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
let adminWhatsappNumber = "6285179838108";

async function loadAdminWhatsappSetting() {
  try {
    const { data, error } = await supabaseClient.rpc("get_app_settings");
    if (!error && data && data.admin_whatsapp) {
      const cleaned = data.admin_whatsapp.replace(/[^0-9]/g, "");
      if (cleaned) adminWhatsappNumber = cleaned;
    }
  } catch (_) {}
}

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
    { id: "ALL", label: `Semua Mapel (${allMaterials.length})` },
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
      let badgeBg = "#F1F5F9";
      let badgeColor = "#475569";
      let badgeText = "Belum Dikerjakan";
      let barWidth = 0;
      let barColor = "#CBD5E1";
      let cardBg = "#F8FAFC";

      if (m.status_belajar === "tuntas") {
        badgeBg = "#ECFDF5";
        badgeColor = "#059669";
        badgeText = "Tuntas 100";
        barWidth = 100;
        barColor = "#059669";
        cardBg = "#FFFFFF";
      } else if (m.status_belajar === "belum_tuntas") {
        const nilai = Number(m.skor_evaluasi) || 0;
        badgeBg = "#FEF3C7";
        badgeColor = "#B45309";
        badgeText = `Perlu Latihan ${nilai}`;
        barWidth = Math.max(8, Math.min(99, nilai));
        barColor = "#D97706";
        cardBg = "#FFFBEB";
      }

      return `
        <div style="border:1px solid #E2E8F0;border-radius:10px;padding:11px 12px;background:${cardBg};">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
            <div style="min-width:0;">
              <div style="font-size:0.7rem;font-weight:700;color:#475569;">
                ${activeMapelTab === "ALL" ? `${m.nama_mapel} • ` : ""}${m.bab}
              </div>
              <div style="font-weight:700;font-size:0.86rem;color:#0F172A;margin-top:2px;line-height:1.35;">${m.judul}</div>
            </div>
            <span style="flex-shrink:0;font-size:0.68rem;font-weight:700;color:${badgeColor};background:${badgeBg};padding:3px 8px;border-radius:999px;">
              ${badgeText}
            </span>
          </div>
          <div class="bab-progress-bar">
            <div class="bab-progress-fill" style="width:${barWidth}%;background:${barColor};"></div>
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

  const incompleteMaterials = allMaterials.filter(
    (m) => m.status_belajar === "belum_tuntas",
  );
  const unstartedCount = allMaterials.filter(
    (m) => m.status_belajar === "belum_dikerjakan",
  ).length;

  let readinessLabel = "SANGAT BAIK & SIAP TKA";
  if (tryouts.length === 0 && selesaiBab === 0) {
    readinessLabel = "BELUM MEMULAI BELAJAR";
    badge.style.background = "#FEE2E2";
    badge.style.color = "#991B1B";
  } else if (
    (typeof avgSkor === "number" && avgSkor < 65) ||
    weakTryoutMap.size >= 3 ||
    activeDaysCount <= 1
  ) {
    readinessLabel = "PERLU PENDAMPINGAN INTENSIF";
    badge.style.background = "#FEE2E2";
    badge.style.color = "#991B1B";
  } else if (weakTryoutMap.size > 0 || incompleteMaterials.length > 0) {
    readinessLabel = "CUKUP BAIK • PERLU PENGUATAN";
    badge.style.background = "#FEF3C7";
    badge.style.color = "#92400E";
  } else {
    badge.style.background = "#D1FAE5";
    badge.style.color = "#065F46";
  }
  badge.textContent = readinessLabel;

  let html = "";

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
  return {
    weakTopics: Array.from(weakTryoutMap.entries()),
    incompleteMaterials,
    unstartedCount,
    readinessLabel,
  };
}

// Helper menggambar persegi panjang sudut membulat pada Canvas
function drawRoundRect(
  ctx,
  x,
  y,
  width,
  height,
  radius,
  fillStyle,
  strokeStyle = null,
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

// Generator Gambar Kartu Rapor Eksklusif Resolusi Tinggi (PNG)
async function generateExclusiveReportBlob(summaryObj) {
  const {
    anak,
    avgSkor,
    activeDaysCount,
    selesai,
    total,
    subjectStats,
    diagnostic,
  } = summaryObj;

  const scale = 2; // Retina HD
  const W = 540;
  const subjects = (subjectStats || []).slice(0, 7);
  const dynamicHeight = 560 + subjects.length * 46;

  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = dynamicHeight * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  // Latar Belakang Utama
  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(0, 0, W, dynamicHeight);

  // Header Gelap Eksklusif + Garis Aksen Emas
  ctx.fillStyle = "#0F172A";
  ctx.fillRect(0, 0, W, 152);
  ctx.fillStyle = "#F59E0B";
  ctx.fillRect(0, 152, W, 5);

  // Lencana Atas
  drawRoundRect(ctx, 28, 22, 232, 24, 6, "rgba(245, 158, 11, 0.16)", "#F59E0B");
  ctx.fillStyle = "#FCD34D";
  ctx.font = "700 10px sans-serif";
  ctx.fillText("EDUVERSA EXECUTIVE STUDENT REPORT", 38, 38);

  const dateStr = new Date().toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  ctx.fillStyle = "#94A3B8";
  ctx.font = "600 11px sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(dateStr, W - 28, 38);
  ctx.textAlign = "left";

  // Nama & Identitas Anak
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 22px sans-serif";
  ctx.fillText(anak.nama_siswa, 28, 76);

  ctx.fillStyle = "#CBD5E1";
  ctx.font = "500 12px sans-serif";
  ctx.fillText(
    `${anak.nama_sekolah} • Jenjang ${anak.jenjang} • Paket ${anak.tier.toUpperCase()}`,
    28,
    98,
  );

  // Badge Status Kesiapan di dalam Header
  drawRoundRect(ctx, 28, 112, 270, 24, 6, "#1E293B", "#334155");
  ctx.fillStyle = "#38BDF8";
  ctx.font = "700 10.5px sans-serif";
  ctx.fillText(`STATUS: ${diagnostic.readinessLabel}`, 38, 128);

  // 3 Kartu KPI Utama
  const kpiY = 174;
  const kpiW = (W - 56 - 20) / 3;
  const kpis = [
    { val: `${selesai}/${total}`, lbl: "Bab Tuntas (100)", accent: "#059669" },
    { val: String(avgSkor), lbl: "Rata-rata TKA", accent: "#0F172A" },
    {
      val: `${activeDaysCount} Hari`,
      lbl: "Aktif 7 Hari Ini",
      accent: "#D97706",
    },
  ];

  kpis.forEach((k, idx) => {
    const x = 28 + idx * (kpiW + 10);
    drawRoundRect(ctx, x, kpiY, kpiW, 68, 10, "#FFFFFF", "#E2E8F0");
    ctx.fillStyle = k.accent;
    ctx.font = "800 20px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(k.val, x + kpiW / 2, kpiY + 34);

    ctx.fillStyle = "#64748B";
    ctx.font = "600 10.5px sans-serif";
    ctx.fillText(k.lbl, x + kpiW / 2, kpiY + 53);
  });
  ctx.textAlign = "left";

  // Bagian Ketuntasan Per Mata Pelajaran
  let curY = 264;
  ctx.fillStyle = "#0F172A";
  ctx.font = "800 13px sans-serif";
  ctx.fillText("CAPAIAN KETUNTASAN PER MATA PELAJARAN", 28, curY);
  curY += 14;

  subjects.forEach((s) => {
    const pct =
      s.total_bab > 0 ? Math.round((s.tuntas_bab / s.total_bab) * 100) : 0;
    const belum = Math.max(0, (s.total_bab || 0) - (s.tuntas_bab || 0));

    drawRoundRect(ctx, 28, curY, W - 56, 38, 8, "#FFFFFF", "#E2E8F0");

    ctx.fillStyle = "#0F172A";
    ctx.font = "700 11.5px sans-serif";
    ctx.fillText(s.nama_mapel, 40, curY + 16);

    ctx.fillStyle = pct === 100 ? "#059669" : "#B45309";
    ctx.font = "700 10.5px sans-serif";
    ctx.textAlign = "right";
    const statusText =
      pct === 100
        ? `Tuntas 100% (${s.tuntas_bab}/${s.total_bab})`
        : `${pct}% • Sisa ${belum} Bab Belum Tuntas`;
    ctx.fillText(statusText, W - 40, curY + 16);
    ctx.textAlign = "left";

    // Progress Bar Background
    drawRoundRect(ctx, 40, curY + 23, W - 80, 7, 4, "#E2E8F0");
    if (pct > 0) {
      const fillW = Math.max(10, ((W - 80) * pct) / 100);
      drawRoundRect(
        ctx,
        40,
        curY + 23,
        fillW,
        7,
        4,
        pct === 100 ? "#059669" : "#0F172A",
      );
    }
    curY += 45;
  });

  // Kotak Fokus Perbaikan & Materi yang Belum Dikuasai
  curY += 8;
  drawRoundRect(ctx, 28, curY, W - 56, 178, 10, "#FFFBEB", "#FCD34D");

  ctx.fillStyle = "#92400E";
  ctx.font = "800 12px sans-serif";
  ctx.fillText("PRIORITAS PENDAMPINGAN & MATERI BELUM TUNTAS", 42, curY + 22);

  let lineY = curY + 44;
  ctx.font = "600 11px sans-serif";
  ctx.fillStyle = "#334155";

  const focusLines = [];
  if (diagnostic.weakTopics.length > 0) {
    const topWeak = diagnostic.weakTopics
      .slice(0, 2)
      .map(([t, acc]) => (acc !== null ? `${t} (${acc}%)` : t))
      .join(", ");
    focusLines.push(`• Topik Simulasi Lemah: ${topWeak}`);
  }
  if (diagnostic.incompleteMaterials.length > 0) {
    const topMat = diagnostic.incompleteMaterials
      .slice(0, 2)
      .map((m) => `${m.nama_mapel} (${m.bab}: nilai ${m.skor_evaluasi})`)
      .join(", ");
    focusLines.push(`• Bab Belum Nilai 100: ${topMat}`);
  }
  if (diagnostic.unstartedCount > 0) {
    focusLines.push(
      `• Materi Belum Dibuka: Masih ada ${diagnostic.unstartedCount} bab belum dikerjakan.`,
    );
  }
  if (focusLines.length === 0) {
    focusLines.push(
      "• Seluruh bab & topik simulasi telah dikuasai dengan sangat baik.",
    );
  }
  focusLines.push(
    "• Target Minggu Ini: Selesaikan evaluasi bab hingga nilai 100 sebelum simulasi.",
  );

  focusLines.slice(0, 5).forEach((line) => {
    const trimmed = line.length > 74 ? line.substring(0, 71) + "..." : line;
    ctx.fillText(trimmed, 42, lineY);
    lineY += 23;
  });

  // Footer Eksklusif
  ctx.fillStyle = "#64748B";
  ctx.font = "600 10px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(
    "Laporan Resmi Portal Orang Tua Eduversa • Sistem Persiapan CAT TKA",
    W / 2,
    dynamicHeight - 16,
  );

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

function buildWhatsAppExecutiveText(summaryObj) {
  const {
    anak,
    avgSkor,
    activeDaysCount,
    selesai,
    total,
    subjectStats,
    diagnostic,
  } = summaryObj;

  const belumMapel = (subjectStats || [])
    .filter((s) => s.tuntas_bab < s.total_bab)
    .map(
      (s) => `  - ${s.nama_mapel}: ${s.tuntas_bab}/${s.total_bab} bab tuntas`,
    )
    .join("\n");

  const babBelumTuntas = diagnostic.incompleteMaterials
    .slice(0, 4)
    .map(
      (m) =>
        `  - ${m.nama_mapel} (${m.bab}: ${m.judul}) -> Nilai ${m.skor_evaluasi}`,
    )
    .join("\n");

  const topikLemah = diagnostic.weakTopics
    .slice(0, 4)
    .map(([t, acc]) =>
      acc !== null ? `  - ${t} (akurasi ${acc}%)` : `  - ${t}`,
    )
    .join("\n");

  return (
    `*EDUVERSA EXECUTIVE STUDENT REPORT*\n` +
    `━━━━━━━━━━━━━━━━━━━━━━\n` +
    `Nama Siswa : *${anak.nama_siswa}*\n` +
    `Sekolah/Jenjang : ${anak.nama_sekolah} (${anak.jenjang})\n` +
    `Status Kesiapan : *${diagnostic.readinessLabel}*\n\n` +
    `*RINGKASAN CAPAIAN BELAJAR*\n` +
    `• Ketuntasan Materi : *${selesai}/${total} Bab Tuntas*\n` +
    `• Rata-rata Skor TKA : *${avgSkor}*\n` +
    `• Konsistensi Belajar : *${activeDaysCount} hari aktif* (7 hari terakhir)\n\n` +
    (belumMapel
      ? `*MATA PELAJARAN YANG BELUM TUNTAS:*\n${belumMapel}\n\n`
      : `*MATA PELAJARAN:* Semua mapel sudah tuntas 100%!\n\n`) +
    (babBelumTuntas
      ? `*MATERI BAB BELUM NILAI 100:*\n${babBelumTuntas}\n\n`
      : "") +
    (topikLemah
      ? `*TOPIK SIMULASI PERLU PENDALAMAN:*\n${topikLemah}\n\n`
      : "") +
    (diagnostic.unstartedCount > 0
      ? `*CATATAN:* Masih ada *${diagnostic.unstartedCount} bab* yang belum dikerjakan.\n`
      : "") +
    `━━━━━━━━━━━━━━━━━━━━━━\n` +
    `_Dikirim resmi melalui Portal Monitoring Orang Tua Eduversa_`
  );
}

async function handleShareReportWithImage(summaryObj, downloadOnly = false) {
  const btnShare = document.getElementById("btnShareReportWa");
  const btnSave = document.getElementById("btnDownloadReportCard");
  const targetBtn = downloadOnly ? btnSave : btnShare;
  const originalText = targetBtn.textContent;

  targetBtn.disabled = true;
  targetBtn.textContent = "Menyiapkan Rapor...";

  try {
    const blob = await generateExclusiveReportBlob(summaryObj);
    const safeName = (summaryObj.anak.nama_siswa || "Siswa").replace(
      /[^a-zA-Z0-9]/g,
      "_",
    );
    const fileName = `Rapor_Eduversa_${safeName}.png`;
    const file = new File([blob], fileName, { type: "image/png" });
    const messageText = buildWhatsAppExecutiveText(summaryObj);

    if (downloadOnly) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: `Rapor Belajar ${summaryObj.anak.nama_siswa}`,
        text: messageText,
      });
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);

      if (navigator.clipboard) {
        await navigator.clipboard.writeText(messageText).catch(() => {});
      }

      alert(
        "Kartu Rapor Gambar (PNG) telah otomatis diunduh ke perangkat Anda!\n\nSilakan lampirkan gambar tersebut di WhatsApp yang akan terbuka (teks laporan juga sudah disalin otomatis).",
      );
      window.open(
        `https://wa.me/?text=${encodeURIComponent(messageText)}`,
        "_blank",
      );
    }
  } catch (err) {
    if (err?.name !== "AbortError") {
      alert("Gagal membuat kartu rapor. Silakan coba lagi.");
    }
  } finally {
    targetBtn.disabled = false;
    targetBtn.textContent = originalText;
  }
}

async function loadParentDashboard() {
  if (!username || !parentToken) {
    window.location.href = "index.html";
    return;
  }

  const [{ data, error }] = await Promise.all([
    supabaseClient.rpc("get_parent_dashboard", {
      p_username: username,
      p_parent_token: parentToken,
    }),
    loadAdminWhatsappSetting(),
  ]);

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

  const btnContactAdmin = document.getElementById("btnContactAdminWa");
  if (btnContactAdmin) {
    const msg = `Halo Admin Eduversa, saya orang tua dari ${anak.nama_siswa} (${username}) ingin berkonsultasi mengenai akun belajar anak saya.`;
    btnContactAdmin.href = `https://wa.me/${adminWhatsappNumber}?text=${encodeURIComponent(msg)}`;
  }

  const expEl = document.getElementById("pExpiredAt");
  const renewBtn = document.getElementById("btnRenewWa");
  if (anak.tier === "free" || !anak.expired_at) {
    expEl.textContent = anak.tier === "free" ? "Gratis (Terbatas)" : "Aktif";
    if (anak.tier === "free") {
      renewBtn.style.display = "inline-block";
      renewBtn.textContent = "Upgrade Paket";
      renewBtn.href = `https://wa.me/${adminWhatsappNumber}?text=${encodeURIComponent(`Halo Admin Eduversa, saya orang tua dari ${anak.nama_siswa} (${username}) ingin upgrade paket belajar.`)}`;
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
      renewBtn.href = `https://wa.me/${adminWhatsappNumber}?text=${encodeURIComponent(`Halo Admin Eduversa, saya orang tua dari ${anak.nama_siswa} (${username}) ingin memperpanjang masa aktif paket belajar.`)}`;
    }
  }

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

  renderSubjectMasteryChart(data.subject_stats || []);
  renderTryoutTrendChart(tryouts);
  renderMapelTabs(data.subject_stats || [], data.all_materials || []);

  const diagnostic = buildDiagnosticPanel(
    data,
    tryouts,
    avgSkor,
    uniqueDays.size,
  );

  const summaryObj = {
    anak,
    avgSkor,
    activeDaysCount: uniqueDays.size,
    selesai,
    total,
    subjectStats: data.subject_stats || [],
    diagnostic,
  };

  document.getElementById("btnShareReportWa").onclick = () =>
    handleShareReportWithImage(summaryObj, false);
  document.getElementById("btnDownloadReportCard").onclick = () =>
    handleShareReportWithImage(summaryObj, true);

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
