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
let studiedMaterialIds = new Set();
let activeSubjectId = null;
let activeStatusFilter = "all";
let searchQuery = "";
let chartMaterialId = null;
let currentMaterial = null;
let recommendedMaterial = null;
let singleMaterialChartInstance = null;
let dynamicAdminWhatsapp = "";

// ==========================================
// SISTEM NOTIFIKASI CUSTOM EDUVERSA (TOAST, ALERT, CONFIRM)
// ==========================================
const NOTIF_ICONS = {
  success: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
  warning: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  error: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
  info: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
};

function showEduToast(message, type = "info", duration = 3500) {
  const container = document.getElementById("eduToastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `edu-toast ${type}`;
  toast.innerHTML = `
    <span style="flex-shrink:0;display:flex;margin-top:1px;">${NOTIF_ICONS[type] || NOTIF_ICONS.info}</span>
    <span style="flex:1;font-weight:600;">${escapeHtmlSafe(message)}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add("hide");
    setTimeout(() => toast.remove(), 220);
  }, duration);
}

function showEduAlert({
  title = "Informasi",
  message = "",
  type = "info",
  confirmText = "Mengerti",
} = {}) {
  return new Promise((resolve) => {
    const overlay = document.getElementById("eduDialogOverlay");
    const iconEl = document.getElementById("eduDialogIcon");
    const titleEl = document.getElementById("eduDialogTitle");
    const msgEl = document.getElementById("eduDialogMessage");
    const btnCancel = document.getElementById("eduDialogBtnCancel");
    const btnConfirm = document.getElementById("eduDialogBtnConfirm");

    if (!overlay) return resolve();

    iconEl.className = `edu-dialog-icon ${type}`;
    iconEl.innerHTML = NOTIF_ICONS[type] || NOTIF_ICONS.info;
    titleEl.textContent = title;
    msgEl.textContent = message;

    btnCancel.style.display = "none";
    btnConfirm.className = `edu-dialog-btn confirm ${type}`;
    btnConfirm.textContent = confirmText;

    overlay.style.display = "flex";

    btnConfirm.onclick = () => {
      overlay.style.display = "none";
      resolve();
    };
  });
}

function showEduConfirm({
  title = "Konfirmasi",
  message = "",
  type = "warning",
  confirmText = "Lanjutkan",
  cancelText = "Batal",
} = {}) {
  return new Promise((resolve) => {
    const overlay = document.getElementById("eduDialogOverlay");
    const iconEl = document.getElementById("eduDialogIcon");
    const titleEl = document.getElementById("eduDialogTitle");
    const msgEl = document.getElementById("eduDialogMessage");
    const btnCancel = document.getElementById("eduDialogBtnCancel");
    const btnConfirm = document.getElementById("eduDialogBtnConfirm");

    if (!overlay) return resolve(false);

    iconEl.className = `edu-dialog-icon ${type}`;
    iconEl.innerHTML = NOTIF_ICONS[type] || NOTIF_ICONS.warning;
    titleEl.textContent = title;
    msgEl.textContent = message;

    btnCancel.style.display = "inline-block";
    btnCancel.textContent = cancelText;
    btnConfirm.className = `edu-dialog-btn confirm ${type}`;
    btnConfirm.textContent = confirmText;

    overlay.style.display = "flex";

    btnCancel.onclick = () => {
      overlay.style.display = "none";
      resolve(false);
    };
    btnConfirm.onclick = () => {
      overlay.style.display = "none";
      resolve(true);
    };
  });
}

window.showEduToast = showEduToast;
window.showEduAlert = showEduAlert;
window.showEduConfirm = showEduConfirm;

// Helper Render Notasi Matematika (KaTeX)
function applyMathNotation(element) {
  if (!element || typeof renderMathInElement !== "function") return;
  renderMathInElement(element, {
    delimiters: [
      { left: "$$", right: "$$", display: true },
      { left: "$", right: "$", display: false },
      { left: "\\(", right: "\\)", display: false },
      { left: "\\[", right: "\\]", display: true },
    ],
    throwOnError: false,
  });
}

// Helper Konversi URL/Path Gambar Bucket Private (eduversa_media) menjadi Signed URL
async function resolveMediaImageUrl(rawUrl) {
  if (!rawUrl) return null;
  let storagePath = null;

  if (rawUrl.includes("/eduversa_media/")) {
    const parts = rawUrl.split("/eduversa_media/");
    storagePath = decodeURIComponent(parts[1].split("?")[0]);
  } else if (!/^https?:\/\//i.test(rawUrl)) {
    storagePath = rawUrl;
  }

  if (storagePath) {
    const { data, error } = await supabaseClient.storage
      .from("eduversa_media")
      .createSignedUrl(storagePath, 1800);
    if (!error && data?.signedUrl) {
      return data.signedUrl;
    }
  }
  return rawUrl;
}

// Hentikan Audio, Video & HTML Frame Secara Paksa Saat Modal Ditutup
function stopAllModalMedia() {
  const videoFrame = document.getElementById("modalVideoFrame");
  if (videoFrame) videoFrame.src = "";

  const htmlWrap = document.getElementById("htmlWrapper");
  if (htmlWrap) htmlWrap.classList.remove("html-fullscreen");

  const btnHtmlFull = document.getElementById("btnToggleHtmlFull");
  if (btnHtmlFull) btnHtmlFull.textContent = "Layar Penuh";

  const htmlFrame = document.getElementById("modalHtmlFrame");
  if (htmlFrame) {
    htmlFrame.removeAttribute("srcdoc");
    htmlFrame.src = "about:blank";
  }

  const audioPlayer = document.getElementById("modalAudioPlayer");
  if (audioPlayer) {
    audioPlayer.pause();
    audioPlayer.currentTime = 0;
    audioPlayer.removeAttribute("src");
    audioPlayer.load();
  }
}

const ICONS = {
  check: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  alert: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
  lock: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  chart: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
};

// ==========================================
// HELPER PENGUMUMAN MULTI-ITEM (TIDAK SALING MENIMPA)
// ==========================================
function getDismissedAnnouncementIds() {
  const key = `eduversa_dismissed_anns_${username}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed.map(String));
    }
  } catch (_) {}

  const oldId = localStorage.getItem(`eduversa_dismissed_ann_${username}`);
  return oldId ? new Set([String(oldId)]) : new Set();
}

function dismissAnnouncementById(annId) {
  const set = getDismissedAnnouncementIds();
  set.add(String(annId));
  localStorage.setItem(
    `eduversa_dismissed_anns_${username}`,
    JSON.stringify(Array.from(set)),
  );
  const card = document.getElementById(`annCard_${annId}`);
  if (card) card.remove();

  const listWrap = document.getElementById("multiAnnouncementsContainer");
  if (listWrap && listWrap.children.length === 0) {
    const banner = document.getElementById("broadcastBanner");
    if (banner) banner.style.display = "none";
  }
}

window.dismissAnnouncementById = dismissAnnouncementById;

function escapeHtmlSafe(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function loadBroadcastAndSettings() {
  try {
    const [{ data: settingsData }, { data: annData }] = await Promise.all([
      supabaseClient.rpc("get_app_settings"),
      supabaseClient.rpc("get_student_announcements", {
        p_username: username,
        p_token: token,
        p_device_id: deviceId,
      }),
    ]);

    if (settingsData && settingsData.admin_whatsapp) {
      dynamicAdminWhatsapp = settingsData.admin_whatsapp.replace(/[^0-9]/g, "");
    }

    const banner = document.getElementById("broadcastBanner");
    if (!banner) return;

    const allAnns =
      annData && annData.status === "success" && Array.isArray(annData.items)
        ? annData.items
        : [];
    const dismissedSet = getDismissedAnnouncementIds();
    const visibleAnns = allAnns.filter((a) => !dismissedSet.has(String(a.id)));

    if (visibleAnns.length > 0) {
      let listWrap = document.getElementById("multiAnnouncementsContainer");
      if (!listWrap) {
        listWrap = document.createElement("div");
        listWrap.id = "multiAnnouncementsContainer";
        listWrap.style.cssText =
          "display:flex;flex-direction:column;gap:8px;width:100%;";
        banner.innerHTML = "";
        banner.style.background = "transparent";
        banner.style.border = "none";
        banner.style.padding = "0";
        banner.style.boxShadow = "none";
        banner.appendChild(listWrap);
      }

      listWrap.innerHTML = visibleAnns
        .map((ann) => {
          const isSpecial = ann.target_type === "selected";
          const bg = isSpecial ? "#FFFBEB" : "#EFF6FF";
          const border = isSpecial ? "#FDE68A" : "#BFDBFE";
          const titleColor = isSpecial ? "#92400E" : "#1E40AF";
          const badge = isSpecial
            ? `<span style="background:#FEF3C7;color:#92400E;border:1px solid #FCD34D;font-size:0.62rem;font-weight:700;padding:1px 6px;border-radius:999px;margin-right:6px;">PESAN KHUSUS</span>`
            : `<span style="background:#DBEAFE;color:#1D4ED8;font-size:0.62rem;font-weight:700;padding:1px 6px;border-radius:999px;margin-right:6px;">INFO</span>`;

          const tgl = ann.created_at
            ? new Date(ann.created_at).toLocaleString("id-ID", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })
            : "";

          return `
            <div
              id="annCard_${escapeHtmlSafe(ann.id)}"
              style="background:${bg};border:1px solid ${border};border-radius:10px;padding:10px 12px;display:flex;justify-content:space-between;align-items:flex-start;gap:8px;"
            >
              <div style="flex:1;min-width:0;">
                <div style="display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin-bottom:3px;">
                  ${badge}
                  <strong style="font-size:0.84rem;color:${titleColor};">${escapeHtmlSafe(ann.title)}</strong>
                  ${tgl ? `<span style="font-size:0.66rem;color:#64748B;margin-left:auto;">${tgl}</span>` : ""}
                </div>
                <div style="font-size:0.78rem;color:#334155;line-height:1.45;white-space:pre-line;">${escapeHtmlSafe(ann.message)}</div>
              </div>
              <button
                type="button"
                onclick="dismissAnnouncementById('${escapeHtmlSafe(ann.id)}')"
                title="Tutup pengumuman ini"
                style="background:transparent;border:none;color:#64748B;font-size:1.1rem;line-height:1;cursor:pointer;padding:0 2px;flex-shrink:0;"
              >
                &times;
              </button>
            </div>
          `;
        })
        .join("");

      banner.style.display = "block";
      return;
    }

    if (
      settingsData &&
      settingsData.broadcast_active === "true" &&
      (settingsData.broadcast_title || settingsData.broadcast_message)
    ) {
      banner.style.background = "";
      banner.style.border = "";
      banner.style.padding = "";
      banner.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
          <div style="flex:1;">
            <strong id="broadcastBannerTitle" style="display:block;font-size:0.85rem;">${escapeHtmlSafe(settingsData.broadcast_title || "Informasi Terbaru")}</strong>
            <div id="broadcastBannerMsg" style="font-size:0.78rem;margin-top:2px;white-space:pre-line;">${escapeHtmlSafe(settingsData.broadcast_message || "")}</div>
          </div>
          <button
            type="button"
            onclick="document.getElementById('broadcastBanner').style.display='none'"
            style="background:transparent;border:none;font-size:1.1rem;cursor:pointer;line-height:1;"
          >
            &times;
          </button>
        </div>
      `;
      banner.style.display = "block";
    } else {
      banner.style.display = "none";
    }
  } catch (_) {}
}

async function setupUpgradeLink() {
  const btnUpgrade = document.getElementById("btnUpgradeWa");
  if (!btnUpgrade) return;

  let waNumber = dynamicAdminWhatsapp;
  let waMessage = `Halo Admin, saya (${username || "Siswa"}) ingin upgrade ke paket Premium Eduversa TKA.`;

  try {
    const res = await fetch("data/app-config.json");
    const cfg = await res.json();
    if (!waNumber && cfg.adminWhatsappNumber) {
      waNumber = cfg.adminWhatsappNumber;
    }
    if (cfg.upgradeMessage) {
      waMessage = cfg.upgradeMessage;
    }
  } catch (_) {}

  if (waNumber) {
    btnUpgrade.href = `https://wa.me/${waNumber}?text=${encodeURIComponent(waMessage)}`;
  }
}

// ==========================================
// HELPER MULTI-VIDEO YOUTUBE (PORTRAIT & PROTEKSI)
// ==========================================
function parseStudentMaterialVideos(rawVideoUrl) {
  if (!rawVideoUrl) return [];
  const trimmed = String(rawVideoUrl).trim();
  if (!trimmed) return [];

  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((v) => v && v.url)
          .map((v, idx) => ({
            judul: v.judul || `Video ${idx + 1}`,
            url: v.url.trim(),
            orientasi: v.orientasi || "portrait",
          }));
      }
    } catch (_) {}
  }

  return [
    {
      judul: "Video Pembelajaran",
      url: trimmed,
      orientasi: "portrait",
    },
  ];
}

function formatCleanYoutubeUrl(url) {
  if (!url) return "";
  const cleanUrl = url.trim();
  const regExp =
    /(?:youtu\.be\/|(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|v\/|shorts\/|live\/))([a-zA-Z0-9_-]{11})/;
  const match = cleanUrl.match(regExp);
  const videoId = match ? match[1] : null;
  return videoId
    ? `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&disablekb=1`
    : cleanUrl;
}

function playSelectedMaterialVideo(videoItem) {
  const frameContainer = document.getElementById("videoFrameContainer");
  const videoFrame = document.getElementById("modalVideoFrame");
  const titleEl = document.getElementById("activeVideoTitle");

  const isPortrait = videoItem.orientasi !== "landscape";
  if (isPortrait) {
    frameContainer.style.maxWidth = "295px";
    frameContainer.style.aspectRatio = "9 / 16";
  } else {
    frameContainer.style.maxWidth = "100%";
    frameContainer.style.aspectRatio = "16 / 9";
  }

  titleEl.textContent = videoItem.judul || "";
  videoFrame.src = formatCleanYoutubeUrl(videoItem.url);
}

async function renderProtectedPDF(signedUrl) {
  const container = document.getElementById("pdfCanvasContainer");
  container.innerHTML =
    '<p style="color:#E2E8F0;font-size:0.84rem;margin-top:40px;">Memuat halaman PDF...</p>';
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
      '<p style="color:#FCA5A5;font-size:0.84rem;">Gagal memuat dokumen PDF.</p>';
  }
}

// RENDER HTML TERPROTEKSI & RESPONSIF OTOMATIS
async function renderProtectedHTML(signedUrl) {
  const iframe = document.getElementById("modalHtmlFrame");
  iframe.srcdoc =
    '<p style="font-family:sans-serif;color:#64748B;text-align:center;margin-top:40px;font-size:14px;">Memuat modul interaktif HTML...</p>';
  try {
    const res = await fetch(signedUrl);
    if (!res.ok) throw new Error("Gagal mengambil file HTML");
    let rawHtml = await res.text();

    const responsiveHeadInjection = `
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0">
      <style>
        *, *::before, *::after {
          box-sizing: border-box !important;
        }
        html, body {
          max-width: 100% !important;
          width: 100% !important;
          overflow-x: hidden !important;
          margin: 0 !important;
          padding: 12px !important;
          word-wrap: break-word;
          overflow-wrap: break-word;
        }
        img, video, svg, canvas, iframe, object, embed {
          max-width: 100% !important;
          height: auto !important;
        }
        table {
          display: block !important;
          width: 100% !important;
          overflow-x: auto !important;
          -webkit-overflow-scrolling: touch;
        }
        pre, code {
          max-width: 100% !important;
          overflow-x: auto !important;
          white-space: pre-wrap !important;
        }
        @media (max-width: 640px) {
          html, body {
            padding: 8px !important;
            font-size: 14px;
          }
        }
      </style>
    `;

    const protectionSnippet = `
      <script>
        document.addEventListener('contextmenu', function(e) { e.preventDefault(); });
        document.addEventListener('keydown', function(e) {
          if ((e.ctrlKey || e.metaKey) && ['s', 'u', 'p'].includes(e.key.toLowerCase())) {
            e.preventDefault();
          }
        });
      <\/script>
    `;

    if (/<head[^>]*>/i.test(rawHtml)) {
      rawHtml = rawHtml.replace(
        /<head[^>]*>/i,
        (match) => `${match}${responsiveHeadInjection}`,
      );
    } else if (/<html[^>]*>/i.test(rawHtml)) {
      rawHtml = rawHtml.replace(
        /<html[^>]*>/i,
        (match) => `${match}<head>${responsiveHeadInjection}</head>`,
      );
    } else {
      rawHtml = `<!doctype html><html><head>${responsiveHeadInjection}</head><body>${rawHtml}</body></html>`;
    }

    if (/<\/body>/i.test(rawHtml)) {
      rawHtml = rawHtml.replace(/<\/body>/i, `${protectionSnippet}</body>`);
    } else {
      rawHtml += protectionSnippet;
    }

    iframe.srcdoc = rawHtml;
  } catch (e) {
    iframe.srcdoc =
      '<p style="font-family:sans-serif;color:#DC2626;text-align:center;margin-top:40px;font-size:14px;">Gagal memuat modul HTML.</p>';
  }
}

function isMaterialStudied(mat) {
  if (!mat) return false;
  return (
    studiedMaterialIds.has(String(mat.id)) ||
    (mat.attempts && mat.attempts.length > 0) ||
    mat.is_completed
  );
}

function getMaterialStatusKey(mat) {
  if (mat.is_locked) return "locked";
  if (mat.is_completed) return "completed";
  if (mat.has_attempted) return "incomplete";
  if (isMaterialStudied(mat)) return "ready";
  return "unstudied";
}

function updateFilterChipsAndCounts() {
  const subMaterials = allMaterials.filter(
    (m) => m.subject_id === activeSubjectId,
  );
  const counts = {
    all: subMaterials.length,
    unstudied: 0,
    ready: 0,
    incomplete: 0,
    completed: 0,
  };

  subMaterials.forEach((m) => {
    const key = getMaterialStatusKey(m);
    if (key in counts) counts[key]++;
  });

  const elAll = document.getElementById("countAll");
  const elUnstudied = document.getElementById("countUnstudied");
  const elReady = document.getElementById("countReady");
  const elIncomplete = document.getElementById("countIncomplete");
  const elCompleted = document.getElementById("countCompleted");

  if (elAll) elAll.textContent = counts.all;
  if (elUnstudied) elUnstudied.textContent = counts.unstudied;
  if (elReady) elReady.textContent = counts.ready;
  if (elIncomplete) elIncomplete.textContent = counts.incomplete;
  if (elCompleted) elCompleted.textContent = counts.completed;

  document.querySelectorAll("#babFilterChips .filter-chip").forEach((chip) => {
    chip.classList.toggle("active", chip.dataset.filter === activeStatusFilter);
  });
}

// Update Ringkasan Progres Mapel & Kartu Rekomendasi "Lanjutkan Belajar"
function updateSubjectSummaryAndResume() {
  const activeSub = allSubjects.find((s) => s.id === activeSubjectId);
  if (!activeSub) return;

  const subMaterials = allMaterials.filter(
    (m) => m.subject_id === activeSubjectId,
  );
  const subTryouts = allTryouts.filter(
    (t) =>
      t.subject_id === activeSubjectId ||
      t.nama_mapel.toLowerCase() === activeSub.nama_mapel.toLowerCase(),
  );

  const totalBab = subMaterials.length;
  const tuntasBab = subMaterials.filter((m) => m.is_completed).length;
  const pct = totalBab > 0 ? Math.round((tuntasBab / totalBab) * 100) : 0;

  document.getElementById("subjectProgressFill").style.width = `${pct}%`;
  document.getElementById("progressMateriText").textContent =
    `${tuntasBab}/${totalBab} Bab Tuntas`;
  document.getElementById("progressSimulasiText").textContent =
    `${subTryouts.length}x CAT`;
  document.getElementById("btnSimulasiLabel").textContent =
    `Simulasi ${activeSub.kode_mapel}`;

  const nextMat =
    subMaterials.find((m) => !m.is_locked && !m.is_completed) ||
    subMaterials.find((m) => !m.is_locked) ||
    null;

  recommendedMaterial = nextMat;
  const resumeCard = document.getElementById("resumeLearningCard");

  if (nextMat) {
    resumeCard.style.display = "flex";
    document.getElementById("resumeBabTitle").textContent =
      `${nextMat.bab}: ${nextMat.judul}`;
    if (nextMat.is_completed) {
      document.getElementById("resumeBabSub").textContent =
        `Semua bab ${activeSub.nama_mapel} tuntas! Klik untuk mengulang materi.`;
    } else if (nextMat.has_attempted) {
      document.getElementById("resumeBabSub").textContent =
        `Skor terakhir ${nextMat.skor_evaluasi} • Klik untuk ulangi evaluasi`;
    } else if (isMaterialStudied(nextMat)) {
      document.getElementById("resumeBabSub").textContent =
        `Materi sudah dipelajari • Klik untuk lanjut Evaluasi`;
    } else {
      document.getElementById("resumeBabSub").textContent =
        `${activeSub.nama_mapel} • Belum dipelajari`;
    }
  } else {
    resumeCard.style.display = "none";
  }
}

function renderIndividualMaterialChart(mat) {
  const canvas = document.getElementById(`matChart_${mat.id}`);
  if (!canvas) return;

  if (singleMaterialChartInstance) singleMaterialChartInstance.destroy();

  const attempts = mat.attempts || [];
  const labels =
    attempts.length > 0
      ? attempts.map((a) => `Coba #${a.attempt_number}`)
      : ["Belum Dikerjakan"];
  const scores = attempts.length > 0 ? attempts.map((a) => a.skor) : [0];

  singleMaterialChartInstance = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Skor Evaluasi",
          data: scores,
          borderColor: mat.is_completed ? "#059669" : "#2563EB",
          backgroundColor: mat.is_completed
            ? "rgba(5, 150, 105, 0.12)"
            : "rgba(37, 99, 235, 0.10)",
          borderWidth: 2.5,
          tension: 0.25,
          fill: true,
          pointBackgroundColor: mat.is_completed ? "#059669" : "#2563EB",
          pointRadius: 4.5,
          pointHoverRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 8, right: 10, left: 2, bottom: 2 } },
      plugins: { legend: { display: false } },
      scales: {
        y: {
          min: 0,
          max: 100,
          ticks: {
            stepSize: 25,
            font: { size: 10, weight: "600" },
            color: "#475569",
          },
          grid: { color: "#E2E8F0" },
        },
        x: {
          ticks: { font: { size: 10, weight: "600" }, color: "#475569" },
          grid: { display: false },
        },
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
    btn.style.borderRadius = "999px";
    btn.style.fontSize = "0.8rem";
    btn.textContent = sub.nama_mapel;
    btn.onclick = () => {
      activeSubjectId = sub.id;
      activeStatusFilter = "all";
      searchQuery = "";
      const sInput = document.getElementById("babSearchInput");
      const sClear = document.getElementById("babSearchClear");
      if (sInput) sInput.value = "";
      if (sClear) sClear.style.display = "none";
      chartMaterialId = null;
      renderSubjects();
      updateSubjectSummaryAndResume();
      renderMaterials();
    };
    tabsContainer.appendChild(btn);
  });
}

function renderMaterials() {
  const listContainer = document.getElementById("materialList");
  const subMaterials = allMaterials.filter(
    (m) => m.subject_id === activeSubjectId,
  );

  updateFilterChipsAndCounts();

  if (subMaterials.length === 0) {
    listContainer.innerHTML =
      '<p style="text-align:center;color:#64748B;font-size:0.84rem;padding:20px;grid-column:1/-1;">Belum ada materi untuk mata pelajaran ini.</p>';
    return;
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filtered = subMaterials.filter((mat) => {
    if (
      activeStatusFilter !== "all" &&
      getMaterialStatusKey(mat) !== activeStatusFilter
    ) {
      return false;
    }
    if (normalizedQuery) {
      const hay =
        `${mat.bab || ""} ${mat.judul || ""} ${mat.ringkasan || ""}`.toLowerCase();
      if (!hay.includes(normalizedQuery)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    const emptyMsg = normalizedQuery
      ? `Tidak ada bab yang cocok dengan pencarian "${escapeHtmlSafe(searchQuery)}".`
      : "Tidak ada bab pada filter status ini.";
    listContainer.innerHTML = `
      <div class="bab-empty-state">
        <p style="font-size:0.85rem;color:#475569;margin-bottom:10px;">${emptyMsg}</p>
        <button
          type="button"
          id="btnResetBabFilter"
          style="background:#0F172A;color:#FFFFFF;border:none;border-radius:8px;padding:7px 14px;font-size:0.78rem;font-weight:600;cursor:pointer;"
        >
          Tampilkan Semua Bab
        </button>
      </div>
    `;
    const btnReset = document.getElementById("btnResetBabFilter");
    if (btnReset) {
      btnReset.onclick = () => {
        activeStatusFilter = "all";
        searchQuery = "";
        const sInput = document.getElementById("babSearchInput");
        const sClear = document.getElementById("babSearchClear");
        if (sInput) sInput.value = "";
        if (sClear) sClear.style.display = "none";
        renderMaterials();
      };
    }
    return;
  }

  listContainer.innerHTML = "";
  filtered.forEach((mat) => {
    const isChartOpen = chartMaterialId === mat.id;
    const isRecommended =
      recommendedMaterial &&
      recommendedMaterial.id === mat.id &&
      !mat.is_completed &&
      !mat.is_locked;
    const attempts = mat.attempts || [];
    const attemptCount = attempts.length;
    const studied = isMaterialStudied(mat);
    const statusKey = getMaterialStatusKey(mat);

    let statusClass = "status-unstudied";
    let statusBadgeHTML = "";
    if (statusKey === "locked") {
      statusClass = "status-locked";
      statusBadgeHTML = `<span style="display:inline-flex;align-items:center;gap:4px;font-size:0.69rem;font-weight:700;color:#64748B;background:#E2E8F0;padding:3px 8px;border-radius:999px;">${ICONS.lock} Paket ${mat.min_tier.toUpperCase()}</span>`;
    } else if (statusKey === "completed") {
      statusClass = "status-completed";
      statusBadgeHTML = `<span style="display:inline-flex;align-items:center;gap:4px;font-size:0.69rem;font-weight:700;color:#059669;background:#ECFDF5;border:1px solid #A7F3D0;padding:3px 8px;border-radius:999px;">${ICONS.check} Tuntas 100</span>`;
    } else if (statusKey === "incomplete") {
      statusClass = "status-incomplete";
      statusBadgeHTML = `<span style="display:inline-flex;align-items:center;gap:4px;font-size:0.69rem;font-weight:700;color:#B45309;background:#FFFBEB;border:1px solid #FDE68A;padding:3px 8px;border-radius:999px;">${ICONS.alert} Belum Tuntas (${mat.skor_evaluasi})</span>`;
    } else if (statusKey === "ready") {
      statusClass = "status-ready";
      statusBadgeHTML = `<span style="display:inline-flex;align-items:center;gap:4px;font-size:0.69rem;font-weight:700;color:#1D4ED8;background:#EFF6FF;border:1px solid #BFDBFE;padding:3px 8px;border-radius:999px;">Siap Evaluasi</span>`;
    } else {
      statusClass = "status-unstudied";
      statusBadgeHTML = `<span style="font-size:0.69rem;font-weight:600;color:#475569;background:#F1F5F9;padding:3px 8px;border-radius:999px;">Belum Dipelajari</span>`;
    }

    const card = document.createElement("div");
    card.className = `bab-card ${statusClass} ${isRecommended ? "is-recommended" : ""}`;

    const isHtmlFile = mat.pdf_path && /\.html?$/i.test(mat.pdf_path);
    const matVideos = parseStudentMaterialVideos(mat.video_url);
    const mediaBadges = [
      matVideos.length > 0 ? `${matVideos.length} Video` : "",
      mat.pdf_path ? (isHtmlFile ? "Modul HTML" : "PDF") : "",
      mat.audio_path ? "Audio" : "",
    ]
      .filter(Boolean)
      .join(" • ");

    const actionsHTML = mat.is_locked
      ? `
        <button
          type="button"
          class="btn-open-study btn btn-outline btn-sm"
          style="flex:1;margin:0;padding:9px 10px;font-size:0.78rem;border-radius:8px;background:#FFFFFF;"
        >
          Terkunci • Khusus ${mat.min_tier.toUpperCase()}
        </button>
      `
      : `
        <button
          type="button"
          class="btn-open-study btn btn-primary btn-sm"
          style="flex:1;margin:0;padding:9px 8px;font-size:0.78rem;border-radius:8px;background:${isRecommended && !studied ? "#1D4ED8" : "#0F172A"};"
        >
          Belajar
        </button>
        <button
          type="button"
          class="btn-open-eval btn btn-sm"
          style="flex:1;margin:0;padding:9px 8px;font-size:0.78rem;border-radius:8px;font-weight:700;cursor:${studied ? "pointer" : "not-allowed"};border:1px solid ${studied ? "#059669" : "#CBD5E1"};background:${studied ? "#ECFDF5" : "#F1F5F9"};color:${studied ? "#065F46" : "#94A3B8"};display:inline-flex;align-items:center;justify-content:center;gap:4px;"
          title="${studied ? "Buka Evaluasi Bab" : "Pelajari materi terlebih dahulu hingga klik Selesai Belajar"}"
        >
          ${studied ? "" : ICONS.lock} Evaluasi
        </button>
      `;

    card.innerHTML = `
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:6px;">
            <span style="font-size:0.73rem;font-weight:700;color:#334155;">${mat.bab}</span>
            ${isRecommended ? `<span style="font-size:0.63rem;font-weight:700;background:#DBEAFE;color:#1D4ED8;padding:2px 6px;border-radius:4px;">DISARANKAN</span>` : ""}
          </div>
          ${statusBadgeHTML}
        </div>
        <div style="font-weight:700;font-size:0.93rem;color:#0F172A;line-height:1.35;">${mat.judul}</div>
        ${mat.ringkasan ? `<div style="font-size:0.78rem;color:#64748B;margin-top:4px;line-height:1.4;">${mat.ringkasan}</div>` : ""}
        ${mediaBadges ? `<div style="font-size:0.71rem;color:#475569;margin-top:6px;">Media: ${mediaBadges}</div>` : ""}
      </div>

      <div class="bab-actions-row">
        ${actionsHTML}
        <button
          type="button"
          class="btn-chart-icon ${isChartOpen ? "active" : ""}"
          title="Lihat Grafik Percobaan Bab Ini"
          aria-label="Lihat Grafik Percobaan Bab Ini"
        >
          ${ICONS.chart}
        </button>
      </div>

      <div style="display:${isChartOpen ? "block" : "none"};margin-top:12px;padding-top:12px;border-top:1px dashed #CBD5E1;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <span style="font-size:0.74rem;font-weight:700;color:#0F172A;">Riwayat Skor Bab Ini (${attemptCount}x percobaan)</span>
          <span style="font-size:0.7rem;color:#64748B;">Target: 100</span>
        </div>
        <div style="height:160px;width:100%;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;padding:8px;">
          <canvas id="matChart_${mat.id}"></canvas>
        </div>
      </div>
    `;

    card.querySelector(".btn-open-study").onclick = () => {
      if (mat.is_locked) {
        showEduAlert({
          title: "Materi Terkunci",
          message: `Materi ini khusus paket ${mat.min_tier.toUpperCase()}. Silakan hubungi Admin untuk upgrade paket.`,
          type: "warning",
          confirmText: "Tutup",
        });
        return;
      }
      openMaterialModal(mat, "study");
    };

    const btnEval = card.querySelector(".btn-open-eval");
    if (btnEval) {
      btnEval.onclick = () => {
        if (!isMaterialStudied(mat)) {
          showEduToast(
            'Buka tombol "Belajar" dulu, lalu tekan "Selesai Belajar / Lanjut Evaluasi".',
            "warning",
            4000,
          );
          return;
        }
        openMaterialModal(mat, "eval");
      };
    }

    card.querySelector(".btn-chart-icon").onclick = () => {
      chartMaterialId = isChartOpen ? null : mat.id;
      renderMaterials();
      if (!isChartOpen) {
        setTimeout(() => renderIndividualMaterialChart(mat), 30);
      }
    };

    listContainer.appendChild(card);
  });

  applyMathNotation(listContainer);
}

// Auto-Save Jawaban Sementara Evaluasi Bab di LocalStorage
function getQuizDraftStorageKey(materialId) {
  return `eduversa_quiz_draft_${username || "guest"}_${materialId}`;
}

function saveQuizDraft(materialId) {
  if (!materialId) return;
  const container = document.getElementById("quizQuestionsContainer");
  if (!container) return;
  const draft = {};
  container.querySelectorAll("input[type='radio']:checked").forEach((el) => {
    draft[el.name] = el.value;
  });
  container.querySelectorAll("input[type='checkbox']").forEach((el) => {
    if (!draft[el.name]) draft[el.name] = [];
    if (el.checked) draft[el.name].push(el.value);
  });
  localStorage.setItem(
    getQuizDraftStorageKey(materialId),
    JSON.stringify(draft),
  );
}

function restoreQuizDraft(materialId) {
  if (!materialId) return;
  const raw = localStorage.getItem(getQuizDraftStorageKey(materialId));
  if (!raw) return;
  try {
    const draft = JSON.parse(raw);
    const container = document.getElementById("quizQuestionsContainer");
    Object.entries(draft).forEach(([name, val]) => {
      if (Array.isArray(val)) {
        container
          .querySelectorAll(`input[type='checkbox'][name="${name}"]`)
          .forEach((cb) => {
            cb.checked = val.includes(cb.value);
          });
      } else {
        const radio = container.querySelector(
          `input[type='radio'][name="${name}"][value="${val}"]`,
        );
        if (radio) radio.checked = true;
      }
    });
  } catch (_) {}
}

function clearQuizDraft(materialId) {
  if (materialId) {
    localStorage.removeItem(getQuizDraftStorageKey(materialId));
  }
}

async function renderSingleQuestionHTML(q, numberLabel) {
  let inputHTML = "";
  const opts = q.options_data || {};

  const resolvedQImg = opts.question_image
    ? await resolveMediaImageUrl(opts.question_image)
    : null;

  const qImg = resolvedQImg
    ? `<div style="margin:8px 0;"><img src="${resolvedQImg}" alt="Gambar Soal" style="max-width:100%;max-height:240px;border-radius:6px;border:1px solid #CBD5E1;display:block;"></div>`
    : "";

  const rawOptImages = opts.images || {};
  const resolvedOptImages = {};
  for (const key of ["A", "B", "C", "D"]) {
    if (rawOptImages[key]) {
      resolvedOptImages[key] = await resolveMediaImageUrl(rawOptImages[key]);
    }
  }

  if (q.tipe_soal === "single_choice") {
    inputHTML = ["A", "B", "C", "D"]
      .filter((k) => opts[k] || resolvedOptImages[k])
      .map(
        (key) => `
          <label style="display:flex;align-items:flex-start;gap:8px;font-size:0.84rem;margin-bottom:8px;cursor:pointer;background:#FFFFFF;padding:8px;border-radius:6px;border:1px solid #E2E8F0;">
            <input type="radio" name="q_${q.id}" value="${key}" style="margin-top:3px;">
            <div style="flex:1;">
              <div><strong>${key}.</strong> ${opts[key] || ""}</div>
              ${resolvedOptImages[key] ? `<img src="${resolvedOptImages[key]}" alt="Opsi ${key}" style="max-width:100%;max-height:150px;margin-top:6px;border-radius:4px;border:1px solid #E2E8F0;display:block;">` : ""}
            </div>
          </label>
        `,
      )
      .join("");
  } else if (q.tipe_soal === "mcma") {
    inputHTML =
      `<div style="font-size:0.73rem;color:#334155;font-weight:600;margin-bottom:6px;">Pilih lebih dari satu jawaban benar:</div>` +
      ["A", "B", "C", "D"]
        .filter((k) => opts[k] || resolvedOptImages[k])
        .map(
          (key) => `
            <label style="display:flex;align-items:flex-start;gap:8px;font-size:0.84rem;margin-bottom:8px;cursor:pointer;background:#FFFFFF;padding:8px;border-radius:6px;border:1px solid #E2E8F0;">
              <input type="checkbox" name="q_${q.id}" value="${key}" style="margin-top:3px;">
              <div style="flex:1;">
                <div><strong>${key}.</strong> ${opts[key] || ""}</div>
                ${resolvedOptImages[key] ? `<img src="${resolvedOptImages[key]}" alt="Opsi ${key}" style="max-width:100%;max-height:150px;margin-top:6px;border-radius:4px;border:1px solid #E2E8F0;display:block;">` : ""}
              </div>
            </label>
          `,
        )
        .join("");
  } else if (q.tipe_soal === "category") {
    const statements = opts.statements || [];
    const labels = opts.labels || ["Benar", "Salah"];
    inputHTML = `
      <table style="width:100%;border-collapse:collapse;font-size:0.8rem;margin-top:6px;background:#FFFFFF;">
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
    <div style="margin-bottom:14px;background:#F8FAFC;padding:12px;border-radius:8px;border:1px solid #E2E8F0;">
      <div style="font-size:0.86rem;font-weight:700;margin-bottom:8px;color:#0F172A;line-height:1.45;">${numberLabel}. ${q.pertanyaan}</div>
      ${qImg}
      ${inputHTML}
    </div>
  `;
}

// BUKA MODAL DENGAN MODE TERPISAH: "study" (BELAJAR) ATAU "eval" (EVALUASI)
async function openMaterialModal(mat, mode = "study") {
  stopAllModalMedia();
  currentMaterial = mat;
  document.getElementById("modalBab").textContent = mat.bab;
  document.getElementById("modalJudul").textContent = mat.judul;

  const badge = document.getElementById("modalModeBadge");
  const learningSection = document.getElementById("learningSection");
  const quizSection = document.getElementById("quizSection");

  if (mode === "study") {
    badge.textContent = "MODE BELAJAR";
    badge.style.background = "#DBEAFE";
    badge.style.color = "#1D4ED8";
    learningSection.style.display = "block";
    quizSection.style.display = "none";

    document.getElementById("modalKonten").textContent = mat.konten_teks || "";

    const videoWrap = document.getElementById("videoWrapper");
    const videoTabs = document.getElementById("videoSelectorTabs");
    const videos = parseStudentMaterialVideos(mat.video_url);

    if (videos.length > 0) {
      videoWrap.style.display = "block";
      videoTabs.innerHTML = "";

      if (videos.length > 1) {
        videoTabs.style.display = "flex";
        videos.forEach((vid, index) => {
          const tabBtn = document.createElement("button");
          tabBtn.type = "button";
          tabBtn.textContent = `${index + 1}. ${vid.judul}`;
          tabBtn.style.cssText =
            index === 0
              ? "background:#2563EB;color:#FFFFFF;border:none;border-radius:999px;padding:5px 11px;font-size:0.72rem;font-weight:700;cursor:pointer;white-space:nowrap;flex-shrink:0;"
              : "background:#1E293B;color:#CBD5E1;border:1px solid #334155;border-radius:999px;padding:5px 11px;font-size:0.72rem;font-weight:600;cursor:pointer;white-space:nowrap;flex-shrink:0;";

          tabBtn.addEventListener("click", () => {
            Array.from(videoTabs.children).forEach((b) => {
              b.style.background = "#1E293B";
              b.style.color = "#CBD5E1";
              b.style.border = "1px solid #334155";
            });
            tabBtn.style.background = "#2563EB";
            tabBtn.style.color = "#FFFFFF";
            tabBtn.style.border = "none";
            playSelectedMaterialVideo(vid);
          });

          videoTabs.appendChild(tabBtn);
        });
      } else {
        videoTabs.style.display = "none";
      }

      playSelectedMaterialVideo(videos[0]);
    } else {
      videoWrap.style.display = "none";
    }

    const audioWrap = document.getElementById("audioWrapper");
    if (mat.audio_path) {
      audioWrap.style.display = "block";
      const { data } = await supabaseClient.storage
        .from("eduversa_media")
        .createSignedUrl(mat.audio_path, 900);
      if (data)
        document.getElementById("modalAudioPlayer").src = data.signedUrl;
    } else {
      audioWrap.style.display = "none";
    }

    const pdfWrap = document.getElementById("pdfWrapper");
    const htmlWrap = document.getElementById("htmlWrapper");
    pdfWrap.style.display = "none";
    htmlWrap.style.display = "none";

    if (mat.pdf_path) {
      const isHtmlDoc = /\.html?$/i.test(mat.pdf_path);
      const { data } = await supabaseClient.storage
        .from("eduversa_media")
        .createSignedUrl(mat.pdf_path, 900);
      if (data) {
        if (isHtmlDoc) {
          htmlWrap.style.display = "block";
          renderProtectedHTML(data.signedUrl);
        } else {
          pdfWrap.style.display = "block";
          renderProtectedPDF(data.signedUrl);
        }
      }
    }

    const btnFinish = document.getElementById("btnFinishStudy");
    if (btnFinish) {
      btnFinish.disabled = false;
      btnFinish.textContent = isMaterialStudied(mat)
        ? "Lanjut ke Evaluasi"
        : "Selesai Belajar / Lanjut Evaluasi";
    }
  } else {
    badge.textContent = "MODE EVALUASI";
    badge.style.background = "#ECFDF5";
    badge.style.color = "#065F46";
    learningSection.style.display = "none";
    quizSection.style.display = "block";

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
        `<strong>Riwayat Percobaan (${attempts.length}x):</strong><br>` +
        attempts
          .map(
            (a) =>
              `• Percobaan ke-${a.attempt_number}: <strong>Skor ${a.skor}</strong> ${a.skor === 100 ? "(Tuntas)" : "(Belum Tuntas)"}`,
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
        '<p style="font-size:0.82rem;color:#64748B;">Klik tombol di bawah untuk menyelesaikan evaluasi materi ini.</p>';
    } else {
      quizContainer.innerHTML =
        '<p style="font-size:0.82rem;color:#64748B;">Memuat soal & gambar evaluasi...</p>';

      let html = "";
      let nomor = 1;
      const renderedGroups = new Set();

      for (const q of mat.quizzes) {
        if (q.group_id && !renderedGroups.has(q.group_id)) {
          renderedGroups.add(q.group_id);
          const grp = (mat.question_groups || []).find(
            (g) => g.id === q.group_id,
          );
          if (grp) {
            html += `
              <div style="background:#F8FAFC;border-left:3px solid #0F172A;padding:12px;border-radius:6px;margin-bottom:10px;border:1px solid #E2E8F0;">
                <div style="font-size:0.74rem;font-weight:700;color:#0F172A;margin-bottom:4px;">WACANA STIMULUS: ${grp.judul_stimulus}</div>
                <div style="font-size:0.84rem;color:#334155;line-height:1.5;white-space:pre-line;">${grp.teks_stimulus}</div>
              </div>
            `;
          }
        }
        html += await renderSingleQuestionHTML(q, nomor++);
      }
      quizContainer.innerHTML = html;
      restoreQuizDraft(mat.id);
      quizContainer.onchange = () => saveQuizDraft(mat.id);
    }
  }

  const modalBox = document.getElementById("materialModal");
  modalBox.style.display = "flex";
  applyMathNotation(modalBox);
}

async function initBeranda() {
  if (!username || !token || !deviceId) {
    window.location.href = "index.html";
    return;
  }

  const [{ data, error }, { data: studiedData }] = await Promise.all([
    supabaseClient.rpc("get_beranda_data", {
      p_username: username,
      p_token: token,
      p_device_id: deviceId,
    }),
    supabaseClient.rpc("get_studied_material_ids", {
      p_username: username,
      p_token: token,
      p_device_id: deviceId,
    }),
    loadBroadcastAndSettings(),
  ]);

  if (error || !data || !data.valid) {
    localStorage.removeItem("eduversa_token");
    window.location.href = "index.html";
    return;
  }

  if (data.is_first_login) {
    window.location.href = "EduBio.html";
    return;
  }

  studiedMaterialIds = new Set();
  if (
    studiedData &&
    studiedData.status === "success" &&
    Array.isArray(studiedData.material_ids)
  ) {
    studiedData.material_ids.forEach((id) =>
      studiedMaterialIds.add(String(id)),
    );
  }

  const u = data.user;
  document.getElementById("displayNamaSiswa").textContent = u.nama_siswa;
  document.getElementById("displayNamaSekolah").textContent = u.nama_sekolah;
  document.getElementById("badgeJenjang").textContent = `Jenjang ${u.jenjang}`;
  document.getElementById("badgeTier").textContent =
    `PAKET ${u.tier.toUpperCase()}`;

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
  updateSubjectSummaryAndResume();
  renderMaterials();

  if (chartMaterialId) {
    const expMat = allMaterials.find((m) => m.id === chartMaterialId);
    if (expMat) setTimeout(() => renderIndividualMaterialChart(expMat), 50);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initBeranda();

  // Event Listener Chip Filter Status Bab
  document.querySelectorAll("#babFilterChips .filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      activeStatusFilter = chip.dataset.filter || "all";
      renderMaterials();
    });
  });

  // Event Listener Pencarian Bab Real-Time
  const searchInput = document.getElementById("babSearchInput");
  const searchClear = document.getElementById("babSearchClear");
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      searchQuery = searchInput.value;
      if (searchClear) {
        searchClear.style.display = searchQuery ? "inline-flex" : "none";
      }
      renderMaterials();
    });
  }
  if (searchClear && searchInput) {
    searchClear.addEventListener("click", () => {
      searchQuery = "";
      searchInput.value = "";
      searchClear.style.display = "none";
      searchInput.focus();
      renderMaterials();
    });
  }

  const resumeCard = document.getElementById("resumeLearningCard");
  if (resumeCard) {
    resumeCard.addEventListener("click", () => {
      if (recommendedMaterial && !recommendedMaterial.is_locked) {
        const mode = isMaterialStudied(recommendedMaterial) ? "eval" : "study";
        openMaterialModal(recommendedMaterial, mode);
      }
    });
  }

  // Tombol "Selesai Belajar / Lanjut Evaluasi" -> Simpan ke Supabase lalu buka mode Evaluasi
  const btnFinishStudy = document.getElementById("btnFinishStudy");
  if (btnFinishStudy) {
    btnFinishStudy.addEventListener("click", async () => {
      if (!currentMaterial) return;
      btnFinishStudy.disabled = true;
      btnFinishStudy.textContent = "Menyimpan progres belajar...";

      const { data, error } = await supabaseClient.rpc(
        "mark_material_studied",
        {
          p_username: username,
          p_token: token,
          p_device_id: deviceId,
          p_material_id: currentMaterial.id,
        },
      );

      btnFinishStudy.disabled = false;
      if (error || !data || data.status !== "success") {
        btnFinishStudy.textContent = "Selesai Belajar / Lanjut Evaluasi";
        showEduToast(
          "Gagal menyimpan status belajar. Pastikan koneksi stabil.",
          "error",
        );
        return;
      }

      studiedMaterialIds.add(String(currentMaterial.id));
      renderMaterials();
      updateSubjectSummaryAndResume();
      showEduToast(
        "Progres belajar tersimpan! Evaluasi sudah dibuka.",
        "success",
      );
      openMaterialModal(currentMaterial, "eval");
    });
  }

  // Tombol kembali dari mode Evaluasi ke mode Belajar
  const btnBackToStudy = document.getElementById("btnBackToStudy");
  if (btnBackToStudy) {
    btnBackToStudy.addEventListener("click", () => {
      if (!currentMaterial) return;
      openMaterialModal(currentMaterial, "study");
    });
  }

  setInterval(() => {
    if (username && token && deviceId) {
      supabaseClient.rpc("ping_student_online", {
        p_username: username,
        p_token: token,
        p_device_id: deviceId,
      });
    }
  }, 300000);

  // Toggle Mode Layar Penuh untuk Modul HTML Interaktif
  const btnHtmlFull = document.getElementById("btnToggleHtmlFull");
  if (btnHtmlFull) {
    btnHtmlFull.addEventListener("click", () => {
      const htmlWrap = document.getElementById("htmlWrapper");
      const isFull = htmlWrap.classList.toggle("html-fullscreen");
      btnHtmlFull.textContent = isFull ? "Keluar Layar Penuh" : "Layar Penuh";
    });
  }

  document
    .getElementById("btnStartSimulasiMapel")
    .addEventListener("click", async () => {
      stopAllModalMedia();
      const activeSub = allSubjects.find((s) => s.id === activeSubjectId);
      if (!activeSub) return;

      const subMats = allMaterials.filter(
        (m) => m.subject_id === activeSubjectId,
      );
      const tuntasCount = subMats.filter((m) => m.is_completed).length;
      if (subMats.length > 0 && tuntasCount === 0) {
        const lanjut = await showEduConfirm({
          title: "Belum Ada Bab Tuntas",
          message: `Kamu belum menuntaskan satu pun bab pada ${activeSub.nama_mapel}.\n\nDisarankan belajar modul bab terlebih dahulu agar hasil simulasi maksimal. Tetap lanjut ke Simulasi TKA sekarang?`,
          type: "warning",
          confirmText: "Ya, Lanjut Simulasi",
          cancelText: "Belajar Dulu",
        });
        if (!lanjut) return;
      }

      localStorage.setItem("eduversa_sim_subject_id", activeSub.id);
      localStorage.setItem("eduversa_sim_subject_name", activeSub.nama_mapel);
      window.location.href = "SimulasiLogin.html";
    });

  document.getElementById("btnCloseModal").addEventListener("click", () => {
    stopAllModalMedia();
    document.getElementById("materialModal").style.display = "none";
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
              showEduToast(
                "Harap lengkapi semua jawaban terlebih dahulu.",
                "warning",
              );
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
              showEduToast(
                "Pilih minimal satu jawaban pada soal pilihan ganda kompleks.",
                "warning",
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
                showEduToast(
                  "Harap isi semua pernyataan pada soal kategori.",
                  "warning",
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
      btn.textContent = "Menyimpan Evaluasi...";

      const { data } = await supabaseClient.rpc("submit_material_eval", {
        p_username: username,
        p_token: token,
        p_device_id: deviceId,
        p_material_id: currentMaterial.id,
        p_skor: skor,
      });

      btn.disabled = false;
      if (data && data.status === "limit_reached") {
        await showEduAlert({
          title: "Batas Percobaan Tercapai",
          message:
            data.message ||
            "Anda telah mencapai batas maksimum percobaan untuk bab ini.",
          type: "warning",
          confirmText: "Mengerti",
        });
        return;
      }

      clearQuizDraft(currentMaterial.id);

      const isTuntas = skor === 100;
      await showEduAlert({
        title: isTuntas ? "Selamat! Bab Tuntas" : "Evaluasi Selesai",
        message: isTuntas
          ? `Percobaan ke-${data.attempt_number} tercatat.\n\nSkor Anda: 100 (TUNTAS).\nPertahankan prestasi belajar Anda!`
          : `Percobaan ke-${data.attempt_number} tercatat.\n\nSkor Anda: ${skor} (BELUM TUNTAS).\nPelajari kembali materi untuk meraih skor 100.`,
        type: isTuntas ? "success" : "warning",
        confirmText: isTuntas ? "Mantap!" : "Siap Belajar Lagi",
      });

      stopAllModalMedia();
      chartMaterialId = currentMaterial.id;
      document.getElementById("materialModal").style.display = "none";
      initBeranda();
    });

  document.getElementById("btnLogout").addEventListener("click", () => {
    stopAllModalMedia();
    localStorage.removeItem("eduversa_token");
    localStorage.removeItem("eduversa_username");
    window.location.href = "index.html";
  });
});
