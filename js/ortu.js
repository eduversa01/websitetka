const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);

const username =
  localStorage.getItem("eduversa_parent_username") ||
  localStorage.getItem("eduversa_username");
const parentToken = localStorage.getItem("eduversa_parent_token");

let subjectMasteryChart = null;
let cachedDashboardData = null;
let activeMapelTab = "ALL";
let activeSubTab = "materi"; // 'materi' | 'simulasi' | 'log'
let mapelTabsList = [];
let adminWhatsappNumber = "6285179838108";

let openParentChartMatId = null;
let parentMatChartInstance = null;

let openParentChartSimKey = null;
let parentSimChartInstance = null;

let activeLogFilter = "all"; // 'all' | 'score' | 'activity'

const PARENT_CHART_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`;

async function loadAdminWhatsappSetting() {
  try {
    const { data, error } = await supabaseClient.rpc("get_app_settings");
    if (!error && data && data.admin_whatsapp) {
      const cleaned = data.admin_whatsapp.replace(/[^0-9]/g, "");
      if (cleaned) adminWhatsappNumber = cleaned;
    }
  } catch (_) {}
}

function getActiveSubjectName() {
  if (activeMapelTab === "ALL") return "Semua Mata Pelajaran";
  const found = (cachedDashboardData?.subject_stats || []).find(
    (s) => String(s.subject_id) === String(activeMapelTab),
  );
  return found ? found.nama_mapel : "Mata Pelajaran";
}

// Perhatikan: Log Aktivitas TIDAK difilter per mapel (selalu utuh seluruh aktivitas anak)
function getFilteredDataForActiveMapel() {
  const allMaterials = cachedDashboardData?.all_materials || [];
  const allTryouts = cachedDashboardData?.tryouts || [];
  const allLogs = cachedDashboardData?.logs || [];

  if (activeMapelTab === "ALL") {
    return {
      materials: allMaterials,
      tryouts: allTryouts,
      logs: allLogs,
      subjectName: "Semua Mata Pelajaran",
    };
  }

  const subName = getActiveSubjectName();
  const subNameLower = subName.toLowerCase();

  const materials = allMaterials.filter(
    (m) => String(m.subject_id) === String(activeMapelTab),
  );
  const tryouts = allTryouts.filter(
    (t) =>
      String(t.subject_id || "") === String(activeMapelTab) ||
      String(t.nama_mapel || "").toLowerCase() === subNameLower,
  );

  return {
    materials,
    tryouts,
    logs: allLogs, // Utuh tanpa filter mapel
    subjectName: subName,
  };
}

// Kelompokkan riwayat tryout per judul/paket simulasi agar tiap simulasi punya grafik sendiri
function groupTryoutsByPackage(tryouts) {
  const groups = new Map();

  (tryouts || []).forEach((t) => {
    const key = String(
      t.package_id || `${t.nama_mapel || ""}__${t.judul_tryout || ""}`,
    ).trim();
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        package_id: t.package_id || null,
        judul_tryout: t.judul_tryout || "Simulasi TKA",
        nama_mapel: t.nama_mapel || "-",
        attempts: [],
      });
    }
    groups.get(key).attempts.push(t);
  });

  // Urutkan setiap percobaan di dalam paket dari terlama -> terbaru (Coba #1, #2, #3...)
  return Array.from(groups.values()).map((grp) => {
    const sortedAttempts = [...grp.attempts].sort(
      (a, b) => new Date(a.created_at) - new Date(b.created_at),
    );
    const latest = sortedAttempts[sortedAttempts.length - 1];
    return {
      ...grp,
      attempts: sortedAttempts.map((a, idx) => ({
        ...a,
        attempt_number: idx + 1,
        skor: Number(a.skor) || 0,
      })),
      latest_score: latest ? Number(latest.skor) || 0 : 0,
      latest_date: latest ? latest.created_at : null,
    };
  });
}

function renderSubjectMasteryChart(subjectStats) {
  const ctx = document.getElementById("chartSubjectMastery").getContext("2d");
  if (subjectMasteryChart) subjectMasteryChart.destroy();

  const list =
    activeMapelTab === "ALL"
      ? subjectStats || []
      : (subjectStats || []).filter(
          (s) => String(s.subject_id) === String(activeMapelTab),
        );

  if (list.length === 0) return;

  const labels = list.map((s) => s.nama_mapel);
  const percentages = list.map((s) =>
    s.total_bab > 0 ? Math.round((s.tuntas_bab / s.total_bab) * 100) : 0,
  );

  subjectMasteryChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Ketuntasan (%)",
          data: percentages,
          backgroundColor: percentages.map((p) =>
            p === 100 ? "#059669" : "#0F172A",
          ),
          borderRadius: 6,
          maxBarThickness: 28,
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
              const stat = list[ctxItem.dataIndex];
              return ` ${ctxItem.raw}% (${stat.tuntas_bab}/${stat.total_bab} Bab Tuntas)`;
            },
          },
        },
      },
      scales: {
        x: {
          min: 0,
          max: 100,
          ticks: { callback: (v) => v + "%", font: { size: 10 } },
        },
        y: { ticks: { font: { size: 11, weight: "600" } } },
      },
    },
  });
}

// Grafik Riwayat Percobaan Per Bab (Menampilkan seluruh naik-turun skor)
function renderParentMaterialChart(mat) {
  const key = String(mat.id || mat.bab);
  const canvas = document.getElementById(`pMatChart_${key}`);
  if (!canvas || typeof Chart === "undefined") return;

  if (parentMatChartInstance) {
    parentMatChartInstance.destroy();
    parentMatChartInstance = null;
  }

  let attempts = Array.isArray(mat.attempts) ? [...mat.attempts] : [];
  let labels = ["Belum Dikerjakan"];
  let scores = [0];

  if (attempts.length > 0) {
    // Pastikan urut kronologis (Coba #1, #2, #3...)
    attempts.sort((a, b) => {
      if (a.attempt_number && b.attempt_number) {
        return Number(a.attempt_number) - Number(b.attempt_number);
      }
      return new Date(a.created_at || 0) - new Date(b.created_at || 0);
    });
    labels = attempts.map((a, i) => `Coba #${a.attempt_number || i + 1}`);
    scores = attempts.map((a) => Number(a.skor) || 0);
  } else if (mat.status_belajar === "tuntas") {
    labels = ["Skor Terakhir"];
    scores = [100];
  } else if (mat.status_belajar === "belum_tuntas") {
    labels = ["Skor Terakhir"];
    scores = [Number(mat.skor_evaluasi) || 0];
  }

  const latestScore = scores[scores.length - 1] || 0;
  const isTuntas = latestScore >= 100;

  parentMatChartInstance = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Skor Evaluasi",
          data: scores,
          borderColor: isTuntas ? "#059669" : "#2563EB",
          backgroundColor: isTuntas
            ? "rgba(5, 150, 105, 0.12)"
            : "rgba(37, 99, 235, 0.10)",
          borderWidth: 2.5,
          tension: 0.25,
          fill: true,
          pointBackgroundColor: isTuntas ? "#059669" : "#2563EB",
          pointRadius: 5,
          pointHoverRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { min: 0, max: 100, ticks: { stepSize: 25, font: { size: 10 } } },
        x: { ticks: { font: { size: 10 } } },
      },
    },
  });
}

window.toggleParentMatChart = (key) => {
  openParentChartMatId = openParentChartMatId === key ? null : key;
  renderFilteredMaterials();
};

// Grafik Riwayat Percobaan Per Paket Simulasi TKA (Terpisah tiap simulasi)
function renderParentSimChart(grp, safeDomId) {
  const canvas = document.getElementById(`pSimChart_${safeDomId}`);
  if (!canvas || typeof Chart === "undefined") return;

  if (parentSimChartInstance) {
    parentSimChartInstance.destroy();
    parentSimChartInstance = null;
  }

  const attempts = grp.attempts || [];
  const labels = attempts.map((a) => `Coba #${a.attempt_number}`);
  const scores = attempts.map((a) => Number(a.skor) || 0);
  const latestScore = scores.length > 0 ? scores[scores.length - 1] : 0;
  const isGood = latestScore >= 80;

  parentSimChartInstance = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Skor Simulasi",
          data: scores,
          borderColor: isGood ? "#059669" : "#0F172A",
          backgroundColor: isGood
            ? "rgba(5, 150, 105, 0.12)"
            : "rgba(15, 23, 42, 0.08)",
          borderWidth: 2.5,
          tension: 0.25,
          fill: true,
          pointBackgroundColor: isGood ? "#059669" : "#2563EB",
          pointRadius: 5,
          pointHoverRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { min: 0, max: 100, ticks: { stepSize: 25, font: { size: 10 } } },
        x: { ticks: { font: { size: 10 } } },
      },
    },
  });
}

window.toggleParentSimChart = (key) => {
  openParentChartSimKey = openParentChartSimKey === key ? null : key;
  renderFilteredTryouts(getFilteredDataForActiveMapel().tryouts);
};

function formatSimpleLogItem(l) {
  const act = String(l.aktivitas || "").trim();
  const det = String(l.detail || "").trim();
  const combined = `${act} ${det}`.toLowerCase();
  const scoreMatch = det.match(/(?:skor|nilai)\s*[:=]?\s*(\d{1,3})/i);
  const skor = scoreMatch ? parseInt(scoreMatch[1], 10) : null;

  let category = "activity";
  let badge = "AKTIVITAS";
  let badgeBg = "#F1F5F9";
  let badgeColor = "#475569";

  if (combined.includes("simulasi") || combined.includes("tryout")) {
    category = skor !== null ? "score" : "activity";
    badge = "SIMULASI";
    badgeBg = "#EFF6FF";
    badgeColor = "#1D4ED8";
  } else if (combined.includes("evaluasi") || combined.includes("kuis")) {
    category = skor !== null ? "score" : "activity";
    badge = "EVALUASI";
    badgeBg = "#ECFDF5";
    badgeColor = "#047857";
  } else if (combined.includes("login") || combined.includes("masuk")) {
    badge = "LOGIN";
    badgeBg = "#F8FAFC";
    badgeColor = "#64748B";
  } else if (combined.includes("belajar") || combined.includes("materi")) {
    badge = "BELAJAR";
    badgeBg = "#FFFBEB";
    badgeColor = "#B45309";
  }

  const timeStr = new Date(l.created_at).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  return {
    title: act || "Aktivitas",
    timeStr,
    skor,
    category,
    badge,
    badgeBg,
    badgeColor,
  };
}

function renderFilteredMaterials() {
  const matList = document.getElementById("pMaterialsList");
  const onlyIncomplete = document.getElementById("chkOnlyIncomplete").checked;
  const { materials } = getFilteredDataForActiveMapel();

  const filtered = [...materials]
    .filter((m) => (!onlyIncomplete ? true : m.status_belajar !== "tuntas"))
    .sort((a, b) => {
      const mapelCmp = String(a.nama_mapel || "").localeCompare(
        String(b.nama_mapel || ""),
        "id",
        { sensitivity: "base" },
      );
      if (activeMapelTab === "ALL" && mapelCmp !== 0) return mapelCmp;
      return `${a.bab || ""} ${a.judul || ""}`.localeCompare(
        `${b.bab || ""} ${b.judul || ""}`,
        "id",
        { numeric: true, sensitivity: "base" },
      );
    });

  if (filtered.length === 0) {
    matList.innerHTML = `<p style="font-size:0.82rem;color:#64748B;padding:12px;background:#F8FAFC;border-radius:8px;border:1px dashed #CBD5E1;text-align:center;">Tidak ada bab pada filter ini.</p>`;
    return;
  }

  matList.innerHTML = filtered
    .map((m) => {
      const matKey = String(m.id || m.bab);
      const isChartOpen = openParentChartMatId === matKey;
      const attemptCount = Array.isArray(m.attempts) ? m.attempts.length : 0;

      let badgeBg = "#F1F5F9";
      let badgeColor = "#475569";
      let badgeText = "Belum";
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
        badgeText = `Nilai ${nilai}`;
        barWidth = Math.max(8, Math.min(99, nilai));
        barColor = "#D97706";
        cardBg = "#FFFBEB";
      }

      return `
        <div style="border:1px solid #E2E8F0;border-radius:10px;padding:11px 12px;background:${cardBg};">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
            <div style="min-width:0;flex:1;">
              <div style="font-size:0.7rem;font-weight:700;color:#475569;">
                ${activeMapelTab === "ALL" ? `${m.nama_mapel} • ` : ""}${m.bab}
                ${attemptCount > 0 ? `<span style="color:#64748B;font-weight:600;"> • ${attemptCount}x coba</span>` : ""}
              </div>
              <div style="font-weight:700;font-size:0.86rem;color:#0F172A;margin-top:2px;line-height:1.35;">${m.judul}</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              <span style="font-size:0.68rem;font-weight:700;color:${badgeColor};background:${badgeBg};padding:3px 8px;border-radius:999px;">
                ${badgeText}
              </span>
              <button
                type="button"
                onclick="toggleParentMatChart('${matKey.replace(/'/g, "\\'")}')"
                title="Lihat Grafik Riwayat Percobaan Bab Ini"
                style="width:28px;height:28px;border-radius:6px;border:1px solid ${isChartOpen ? "#0F172A" : "#CBD5E1"};background:${isChartOpen ? "#0F172A" : "#FFFFFF"};color:${isChartOpen ? "#FFFFFF" : "#334155"};display:inline-flex;align-items:center;justify-content:center;cursor:pointer;"
              >
                ${PARENT_CHART_ICON}
              </button>
            </div>
          </div>
          <div class="bab-progress-bar">
            <div class="bab-progress-fill" style="width:${barWidth}%;background:${barColor};"></div>
          </div>
          <div style="display:${isChartOpen ? "block" : "none"};margin-top:10px;padding-top:10px;border-top:1px dashed #CBD5E1;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <span style="font-size:0.72rem;font-weight:700;color:#0F172A;">Riwayat Skor Percobaan (${attemptCount > 0 ? `${attemptCount}x coba` : "Skor saat ini"})</span>
              <span style="font-size:0.68rem;color:#64748B;">Target: 100</span>
            </div>
            <div style="height:150px;width:100%;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;padding:6px;">
              <canvas id="pMatChart_${matKey}"></canvas>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  if (openParentChartMatId) {
    const mat = filtered.find(
      (x) => String(x.id || x.bab) === openParentChartMatId,
    );
    if (mat) setTimeout(() => renderParentMaterialChart(mat), 0);
  }
}

// Render Simulasi TKA dipisah per paket (masing-masing punya tombol grafik sendiri)
function renderFilteredTryouts(tryouts) {
  const trendCard = document.getElementById("tryoutTrendCard");
  if (trendCard) trendCard.style.display = "none"; // Sembunyikan grafik gabungan lama

  const tryList = document.getElementById("pTryoutList");
  const grouped = groupTryoutsByPackage(tryouts);

  if (grouped.length === 0) {
    tryList.innerHTML =
      '<p style="font-size:0.82rem;color:#64748B;text-align:center;padding:14px;background:#F8FAFC;border-radius:8px;border:1px dashed #CBD5E1;">Belum ada riwayat Simulasi TKA pada mata pelajaran ini.</p>';
    return;
  }

  tryList.innerHTML = grouped
    .map((grp, idx) => {
      const safeDomId = String(idx);
      const isChartOpen = openParentChartSimKey === grp.key;
      const attemptCount = grp.attempts.length;
      const scoreColor = grp.latest_score >= 80 ? "#059669" : "#0F172A";
      const safeKeyAttr = grp.key.replace(/'/g, "\\'");

      return `
        <div style="border:1px solid #E2E8F0;border-radius:10px;padding:12px;background:#FFFFFF;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:700;font-size:0.88rem;color:#0F172A;">${grp.judul_tryout}</div>
              <div style="font-size:0.73rem;color:#64748B;margin-top:2px;">
                ${grp.nama_mapel} • ${attemptCount}x dikerjakan
                ${grp.latest_date ? ` • Terakhir ${new Date(grp.latest_date).toLocaleDateString("id-ID")}` : ""}
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
              <div style="text-align:right;">
                <div style="font-size:1.15rem;font-weight:800;color:${scoreColor};line-height:1;">${grp.latest_score}</div>
                <div style="font-size:0.62rem;color:#64748B;">Skor akhir</div>
              </div>
              <button
                type="button"
                onclick="toggleParentSimChart('${safeKeyAttr}')"
                title="Lihat Grafik Riwayat Simulasi Ini"
                style="width:32px;height:32px;border-radius:8px;border:1px solid ${isChartOpen ? "#0F172A" : "#CBD5E1"};background:${isChartOpen ? "#0F172A" : "#FFFFFF"};color:${isChartOpen ? "#FFFFFF" : "#334155"};display:inline-flex;align-items:center;justify-content:center;cursor:pointer;"
              >
                ${PARENT_CHART_ICON}
              </button>
            </div>
          </div>

          <div style="display:${isChartOpen ? "block" : "none"};margin-top:12px;padding-top:10px;border-top:1px dashed #CBD5E1;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <span style="font-size:0.72rem;font-weight:700;color:#0F172A;">Grafik Skor: ${grp.judul_tryout} (${attemptCount}x coba)</span>
              <span style="font-size:0.68rem;color:#64748B;">Target: 100</span>
            </div>
            <div style="height:155px;width:100%;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:6px;">
              <canvas id="pSimChart_${safeDomId}"></canvas>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  if (openParentChartSimKey) {
    const idx = grouped.findIndex((g) => g.key === openParentChartSimKey);
    if (idx !== -1) {
      setTimeout(() => renderParentSimChart(grouped[idx], String(idx)), 0);
    }
  }
}

// Render Log Aktivitas UTUH (Berdiri sendiri, tidak terikat mapel)
function renderFilteredLogs(rawLogs) {
  const logList = document.getElementById("pActivityLogs");
  if (!rawLogs || rawLogs.length === 0) {
    logList.innerHTML =
      '<p style="font-size:0.82rem;color:#64748B;text-align:center;padding:14px;background:#F8FAFC;border-radius:8px;border:1px dashed #CBD5E1;">Belum ada aktivitas tercatat.</p>';
    return;
  }

  const parsed = rawLogs
    .map(formatSimpleLogItem)
    .filter((item) =>
      activeLogFilter === "all" ? true : item.category === activeLogFilter,
    );

  const infoNote = `<div style="font-size:0.72rem;color:#64748B;margin-bottom:4px;">Menampilkan seluruh aktivitas anak dari semua mata pelajaran.</div>`;

  const filterBar = `
    <div style="display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap;">
      <button type="button" onclick="window._setLogFilter('all')" style="padding:4px 10px;border-radius:999px;font-size:0.7rem;font-weight:700;cursor:pointer;border:1px solid ${activeLogFilter === "all" ? "#0F172A" : "#CBD5E1"};background:${activeLogFilter === "all" ? "#0F172A" : "#FFFFFF"};color:${activeLogFilter === "all" ? "#FFFFFF" : "#334155"};">Semua</button>
      <button type="button" onclick="window._setLogFilter('score')" style="padding:4px 10px;border-radius:999px;font-size:0.7rem;font-weight:700;cursor:pointer;border:1px solid ${activeLogFilter === "score" ? "#0F172A" : "#CBD5E1"};background:${activeLogFilter === "score" ? "#0F172A" : "#FFFFFF"};color:${activeLogFilter === "score" ? "#FFFFFF" : "#334155"};">Skor & Ujian</button>
      <button type="button" onclick="window._setLogFilter('activity')" style="padding:4px 10px;border-radius:999px;font-size:0.7rem;font-weight:700;cursor:pointer;border:1px solid ${activeLogFilter === "activity" ? "#0F172A" : "#CBD5E1"};background:${activeLogFilter === "activity" ? "#0F172A" : "#FFFFFF"};color:${activeLogFilter === "activity" ? "#FFFFFF" : "#334155"};">Aktivitas Lain</button>
    </div>
  `;

  const itemsHtml =
    parsed.length === 0
      ? '<p style="font-size:0.8rem;color:#64748B;padding:8px 0;">Tidak ada log pada filter ini.</p>'
      : parsed
          .map((item) => {
            let scoreBadge = "";
            if (item.skor !== null) {
              const sColor =
                item.skor >= 80
                  ? "#059669"
                  : item.skor >= 60
                    ? "#D97706"
                    : "#DC2626";
              scoreBadge = `<div style="font-size:1.1rem;font-weight:800;color:${sColor};padding-left:10px;flex-shrink:0;">${item.skor}</div>`;
            }
            return `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;background:#FFFFFF;border:1px solid #E2E8F0;padding:11px 12px;border-radius:10px;">
                <div style="min-width:0;flex:1;">
                  <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;flex-wrap:wrap;">
                    <span style="font-size:0.62rem;font-weight:800;padding:2px 6px;border-radius:4px;background:${item.badgeBg};color:${item.badgeColor};">${item.badge}</span>
                    <span style="font-size:0.68rem;color:#94A3B8;font-weight:600;">${item.timeStr}</span>
                  </div>
                  <div style="font-weight:700;font-size:0.86rem;color:#0F172A;line-height:1.3;">${item.title}</div>
                </div>
                ${scoreBadge}
              </div>
            `;
          })
          .join("");

  logList.innerHTML = infoNote + filterBar + itemsHtml;
}

window._setLogFilter = (f) => {
  activeLogFilter = f;
  renderFilteredLogs(cachedDashboardData?.logs || []);
};

function buildDiagnosticPanel(
  materials,
  tryouts,
  avgSkor,
  activeDaysCount,
  subjectName,
) {
  const recBox = document.getElementById("pWeakRecommendation");
  const badge = document.getElementById("pReadinessBadge");
  const totalBab = materials.length;
  const selesaiBab = materials.filter(
    (m) => m.status_belajar === "tuntas",
  ).length;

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

  const incompleteMaterials = materials.filter(
    (m) => m.status_belajar === "belum_tuntas",
  );
  const unstartedCount = materials.filter(
    (m) => m.status_belajar === "belum_dikerjakan",
  ).length;

  let readinessLabel = "SANGAT BAIK • SIAP TKA";
  if (tryouts.length === 0 && selesaiBab === 0) {
    readinessLabel = "BELUM MEMULAI";
    badge.style.background = "#FEE2E2";
    badge.style.color = "#991B1B";
  } else if (
    (typeof avgSkor === "number" && avgSkor < 65) ||
    weakTryoutMap.size >= 3
  ) {
    readinessLabel = "PERLU PENDAMPINGAN";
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

  let html = `<div style="font-size:0.75rem;color:#78350F;margin-bottom:6px;">Fokus analisis untuk: <strong>${subjectName}</strong></div>`;

  if (incompleteMaterials.length > 0) {
    const items = incompleteMaterials
      .slice(0, 3)
      .map(
        (m) =>
          `<li><strong>${m.bab}: ${m.judul}</strong> — Nilai saat ini <strong>${m.skor_evaluasi}</strong></li>`,
      )
      .join("");
    html += `
      <div class="focus-subbox">
        <div style="font-size:0.73rem;font-weight:700;color:#B45309;margin-bottom:3px;">Bab Belum Tuntas (Target 100):</div>
        <ul style="margin:0;padding-left:16px;font-size:0.75rem;color:#334155;">${items}</ul>
      </div>
    `;
  }

  if (weakTryoutMap.size > 0) {
    const items = Array.from(weakTryoutMap.entries())
      .slice(0, 3)
      .map(([topik, akurasi]) =>
        akurasi !== null
          ? `<li><strong>${topik}</strong> (akurasi <strong>${akurasi}%</strong>)</li>`
          : `<li><strong>${topik}</strong></li>`,
      )
      .join("");
    html += `
      <div class="focus-subbox">
        <div style="font-size:0.73rem;font-weight:700;color:#B91C1C;margin-bottom:3px;">Topik Simulasi Masih Lemah:</div>
        <ul style="margin:0;padding-left:16px;font-size:0.75rem;color:#334155;">${items}</ul>
      </div>
    `;
  }

  if (incompleteMaterials.length === 0 && weakTryoutMap.size === 0) {
    html += `
      <div class="focus-subbox" style="border-style:dashed;">
        <div style="font-size:0.75rem;color:#334155;">
          ${
            unstartedCount > 0 && selesaiBab < totalBab
              ? `Masih ada <strong>${unstartedCount} bab</strong> yang belum dibuka. Ajak anak mencicil bertahap minggu ini.`
              : `Bagus! Tidak ada nilai evaluasi yang kurang pada ${subjectName}. Pertahankan ritme belajar anak.`
          }
        </div>
      </div>
    `;
  }

  recBox.innerHTML = html;
  return {
    weakTopics: Array.from(weakTryoutMap.entries()),
    incompleteMaterials,
    unstartedCount,
    readinessLabel,
  };
}

function updateViewForActiveMapel() {
  const { materials, tryouts, logs, subjectName } =
    getFilteredDataForActiveMapel();
  document.getElementById("activeMapelTitle").textContent = subjectName;

  const total = materials.length;
  const selesai = materials.filter((m) => m.status_belajar === "tuntas").length;
  const pct = total > 0 ? Math.round((selesai / total) * 100) : 0;

  document.getElementById("kpiBabTuntas").textContent = `${selesai}/${total}`;
  document.getElementById("pProgressRatio").textContent =
    `${pct}% (${selesai}/${total})`;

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
    (cachedDashboardData?.logs || [])
      .filter((l) => new Date(l.created_at).getTime() >= sevenDaysAgo)
      .map((l) => new Date(l.created_at).toDateString()),
  );
  document.getElementById("kpiActiveDays").textContent =
    `${uniqueDays.size} Hari`;

  renderSubjectMasteryChart(cachedDashboardData?.subject_stats || []);
  const diagnostic = buildDiagnosticPanel(
    materials,
    tryouts,
    avgSkor,
    uniqueDays.size,
    subjectName,
  );

  renderFilteredMaterials();
  renderFilteredTryouts(tryouts);
  renderFilteredLogs(logs);

  const summaryObj = {
    anak: cachedDashboardData.anak,
    avgSkor,
    activeDaysCount: uniqueDays.size,
    selesai,
    total,
    subjectName,
    diagnostic,
  };

  document.getElementById("btnShareReportWa").onclick = () =>
    handleShareReport(summaryObj, false);
  document.getElementById("btnDownloadReportCard").onclick = () =>
    handleShareReport(summaryObj, true);
}

function selectMapelTab(tabId) {
  activeMapelTab = String(tabId);
  openParentChartMatId = null;
  openParentChartSimKey = null;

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

  const idx = mapelTabsList.findIndex((t) => String(t.id) === activeMapelTab);
  document.getElementById("btnPrevMapelTab").disabled = idx <= 0;
  document.getElementById("btnNextMapelTab").disabled =
    idx === -1 || idx >= mapelTabsList.length - 1;

  updateViewForActiveMapel();
}

function switchSubTab(subtab) {
  activeSubTab = subtab;
  document.querySelectorAll(".subtab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.subtab === subtab);
  });
  document.getElementById("panelMateri").style.display =
    subtab === "materi" ? "block" : "none";
  document.getElementById("panelSimulasi").style.display =
    subtab === "simulasi" ? "block" : "none";
  document.getElementById("panelLog").style.display =
    subtab === "log" ? "block" : "none";
}

function drawRoundRect(ctx, x, y, w, h, r, fill, stroke = null) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

async function generateReportBlob(summaryObj) {
  const {
    anak,
    avgSkor,
    activeDaysCount,
    selesai,
    total,
    subjectName,
    diagnostic,
  } = summaryObj;
  const W = 540;
  const H = 420;
  const canvas = document.createElement("canvas");
  canvas.width = W * 2;
  canvas.height = H * 2;
  const ctx = canvas.getContext("2d");
  ctx.scale(2, 2);

  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#0F172A";
  ctx.fillRect(0, 0, W, 130);
  ctx.fillStyle = "#F59E0B";
  ctx.fillRect(0, 130, W, 5);

  ctx.fillStyle = "#FCD34D";
  ctx.font = "700 10px sans-serif";
  ctx.fillText(`LAPORAN BELAJAR • ${subjectName.toUpperCase()}`, 28, 34);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 22px sans-serif";
  ctx.fillText(anak.nama_siswa, 28, 68);

  ctx.fillStyle = "#CBD5E1";
  ctx.font = "500 12px sans-serif";
  ctx.fillText(`${anak.nama_sekolah} • Jenjang ${anak.jenjang}`, 28, 90);

  ctx.fillStyle = "#38BDF8";
  ctx.font = "700 11px sans-serif";
  ctx.fillText(`STATUS: ${diagnostic.readinessLabel}`, 28, 114);

  const kpiY = 152;
  const kpiW = (W - 56 - 20) / 3;
  [
    { val: `${selesai}/${total}`, lbl: "Bab Tuntas", col: "#059669" },
    { val: String(avgSkor), lbl: "Rata-rata TKA", col: "#0F172A" },
    { val: `${activeDaysCount} Hari`, lbl: "Aktif 7 Hari", col: "#D97706" },
  ].forEach((k, i) => {
    const x = 28 + i * (kpiW + 10);
    drawRoundRect(ctx, x, kpiY, kpiW, 70, 10, "#FFFFFF", "#E2E8F0");
    ctx.fillStyle = k.col;
    ctx.font = "800 20px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(k.val, x + kpiW / 2, kpiY + 34);
    ctx.fillStyle = "#64748B";
    ctx.font = "600 11px sans-serif";
    ctx.fillText(k.lbl, x + kpiW / 2, kpiY + 54);
  });
  ctx.textAlign = "left";

  drawRoundRect(ctx, 28, 240, W - 56, 130, 10, "#FFFBEB", "#FCD34D");
  ctx.fillStyle = "#92400E";
  ctx.font = "800 12px sans-serif";
  ctx.fillText("RINGKASAN & SARAN PENDAMPINGAN", 42, 264);

  ctx.fillStyle = "#334155";
  ctx.font = "600 11.5px sans-serif";
  const lines = [];
  if (diagnostic.incompleteMaterials.length > 0) {
    lines.push(
      `• Bab belum 100: ${diagnostic.incompleteMaterials
        .slice(0, 2)
        .map((m) => `${m.bab} (${m.skor_evaluasi})`)
        .join(", ")}`,
    );
  }
  if (diagnostic.weakTopics.length > 0) {
    lines.push(
      `• Topik simulasi lemah: ${diagnostic.weakTopics
        .slice(0, 2)
        .map(([t]) => t)
        .join(", ")}`,
    );
  }
  if (lines.length === 0) {
    lines.push("• Progres sangat baik. Pertahankan jadwal belajar rutin.");
  }
  lines.forEach((l, idx) => ctx.fillText(l, 42, 292 + idx * 24));

  ctx.fillStyle = "#64748B";
  ctx.font = "600 10px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Portal Monitoring Orang Tua Eduversa", W / 2, H - 18);

  return new Promise((res) => canvas.toBlob(res, "image/png"));
}

async function handleShareReport(summaryObj, downloadOnly) {
  const btn = document.getElementById(
    downloadOnly ? "btnDownloadReportCard" : "btnShareReportWa",
  );
  const oldText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Menyiapkan...";
  try {
    const blob = await generateReportBlob(summaryObj);
    const fileName = `Rapor_${summaryObj.anak.nama_siswa.replace(/[^a-zA-Z0-9]/g, "_")}.png`;
    const file = new File([blob], fileName, { type: "image/png" });
    const msg =
      `*LAPORAN BELAJAR EDUVERSA (${summaryObj.subjectName})*\n` +
      `Nama: *${summaryObj.anak.nama_siswa}*\n` +
      `Status: *${summaryObj.diagnostic.readinessLabel}*\n` +
      `Bab Tuntas: *${summaryObj.selesai}/${summaryObj.total}*\n` +
      `Rata-rata Simulasi: *${summaryObj.avgSkor}*`;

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
      await navigator.share({ files: [file], title: fileName, text: msg });
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
    }
  } finally {
    btn.disabled = false;
    btn.textContent = oldText;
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
  document.getElementById("pLastLogin").textContent = anak.last_login_at
    ? new Date(anak.last_login_at).toLocaleString("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "Belum pernah";

  const expEl = document.getElementById("pExpiredAt");
  const renewBtn = document.getElementById("btnRenewWa");
  if (anak.tier === "free" || !anak.expired_at) {
    expEl.textContent = anak.tier === "free" ? "Gratis" : "Aktif";
    if (anak.tier === "free") {
      renewBtn.style.display = "inline-block";
      renewBtn.textContent = "Upgrade";
      renewBtn.href = `https://wa.me/${adminWhatsappNumber}?text=${encodeURIComponent(`Halo Admin Eduversa, saya orang tua dari ${anak.nama_siswa} (${username}) ingin upgrade paket.`)}`;
    }
  } else {
    const expDate = new Date(anak.expired_at);
    expEl.textContent = expDate.toLocaleDateString("id-ID", {
      dateStyle: "medium",
    });
  }

  const btnContactAdmin = document.getElementById("btnContactAdminWa");
  if (btnContactAdmin) {
    btnContactAdmin.href = `https://wa.me/${adminWhatsappNumber}?text=${encodeURIComponent(`Halo Admin Eduversa, saya orang tua dari ${anak.nama_siswa} (${username}) ingin berkonsultasi.`)}`;
  }

  const container = document.getElementById("mapelTabsContainer");
  mapelTabsList = [
    { id: "ALL", label: "Semua Mapel" },
    ...(data.subject_stats || []).map((s) => ({
      id: String(s.subject_id),
      label: s.nama_mapel,
    })),
  ];

  container.innerHTML = mapelTabsList
    .map(
      (t) =>
        `<button type="button" class="mapel-pill" data-mapel-id="${t.id}">${t.label}</button>`,
    )
    .join("");

  container.querySelectorAll(".mapel-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectMapelTab(btn.getAttribute("data-mapel-id"));
    });
  });

  selectMapelTab("ALL");
}

document.addEventListener("DOMContentLoaded", () => {
  loadParentDashboard();

  document.getElementById("btnPrevMapelTab").addEventListener("click", () => {
    const idx = mapelTabsList.findIndex(
      (t) => String(t.id) === String(activeMapelTab),
    );
    if (idx > 0) selectMapelTab(mapelTabsList[idx - 1].id);
  });

  document.getElementById("btnNextMapelTab").addEventListener("click", () => {
    const idx = mapelTabsList.findIndex(
      (t) => String(t.id) === String(activeMapelTab),
    );
    if (idx >= 0 && idx < mapelTabsList.length - 1) {
      selectMapelTab(mapelTabsList[idx + 1].id);
    }
  });

  document.querySelectorAll(".subtab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchSubTab(btn.dataset.subtab));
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
