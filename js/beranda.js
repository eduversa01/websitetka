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
let currentActiveVideoItem = null;
let recommendedMaterial = null;
let singleMaterialChartInstance = null;
let dynamicAdminWhatsapp = "";
let pendingMediaLoader = null;

// Default kuota akses bab per paket (akan ditimpa dari tabel app_settings)
let accessQuotas = {
  free: 2,
  basic: 5,
  premium: 9999,
};

function parseQuotaValue(val, fallback) {
  const num = parseInt(val, 10);
  return Number.isNaN(num) || num < 0 ? fallback : num;
}

function isHtmlPathOrUrl(val) {
  if (!val) return false;
  const clean = String(val).split("?")[0].split("#")[0].trim();
  return /\.html?$/i.test(clean);
}

// Urutkan materi per mapel secara alfabetis (natural sort: Bab 1, Bab 2, ..., Bab 10)
// lalu hitung ulang min_tier & is_locked berdasarkan kuota global
function applyAccessQuotasToMaterials(materials, userTierRaw) {
  const userTier = String(userTierRaw || "free").toLowerCase();
  const bySubject = new Map();

  (materials || []).forEach((m) => {
    const key = String(m.subject_id || "none");
    if (!bySubject.has(key)) bySubject.set(key, []);
    bySubject.get(key).push({ ...m });
  });

  const result = [];
  bySubject.forEach((items) => {
    items.sort((a, b) =>
      `${a.bab || ""} ${a.judul || ""}`.localeCompare(
        `${b.bab || ""} ${b.judul || ""}`,
        "id",
        { numeric: true, sensitivity: "base" },
      ),
    );

    const freeLimit = accessQuotas.free;
    const basicLimit = accessQuotas.basic;
    const premiumLimit = accessQuotas.premium;

    items.forEach((mat, idx) => {
      const rank = idx + 1;
      let requiredTier = "premium";
      if (rank <= freeLimit) {
        requiredTier = "free";
      } else if (rank <= basicLimit) {
        requiredTier = "basic";
      } else if (rank <= premiumLimit) {
        requiredTier = "premium";
      }

      let isLocked = true;
      if (userTier === "premium") {
        isLocked = rank > premiumLimit;
      } else if (userTier === "basic") {
        isLocked = rank > basicLimit;
      } else {
        isLocked = rank > freeLimit;
      }

      mat.min_tier = requiredTier;
      mat.is_locked = isLocked;
      result.push(mat);
    });
  });

  return result;
}

// ==========================================
// SISTEM NOTIFIKASI CUSTOM EDUVERSA (TOAST, ALERT, CONFIRM)
// ==========================================
const NOTIF_ICONS = {
  success: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
  warning: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  error: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
  info: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
};

function escapeHtmlSafe(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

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

function setModalFullscreen(isFull) {
  const modalEl = document.getElementById("materialModal");
  const btnFull = document.getElementById("btnToggleModalFull");
  const iconFull = document.getElementById("iconModalFull");

  if (modalEl) {
    modalEl.classList.toggle("modal-fullscreen", Boolean(isFull));
  }
  if (btnFull) {
    btnFull.classList.toggle("active", Boolean(isFull));
    btnFull.title = isFull ? "Keluar Layar Penuh" : "Layar Penuh";
    btnFull.setAttribute(
      "aria-label",
      isFull ? "Keluar Layar Penuh" : "Layar Penuh",
    );
    const labelSpan = btnFull.querySelector("span");
    if (labelSpan) {
      labelSpan.textContent = isFull ? "Keluar" : "Layar Penuh";
    }
  }
  if (iconFull) {
    iconFull.innerHTML = isFull
      ? `<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>`
      : `<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>`;
  }
}

function stopAllModalMedia() {
  currentActiveVideoItem = null;

  const frameContainer = document.getElementById("videoFrameContainer");
  if (frameContainer) frameContainer.style.display = "none";

  const videoFrame = document.getElementById("modalVideoFrame");
  if (videoFrame) {
    videoFrame.src = "";
    videoFrame.style.display = "none";
  }

  const videoPlayer = document.getElementById("modalVideoPlayer");
  if (videoPlayer) {
    videoPlayer.pause();
    videoPlayer.onerror = null;
    videoPlayer.removeAttribute("src");
    videoPlayer.load();
    videoPlayer.style.display = "none";
  }

  const mobileCard = document.getElementById("driveMobileLaunchCard");
  if (mobileCard) mobileCard.style.display = "none";

  const desktopBar = document.getElementById("driveDesktopOpenBar");
  if (desktopBar) desktopBar.style.display = "none";

  setModalFullscreen(false);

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

    if (settingsData && typeof settingsData === "object") {
      if (settingsData.admin_whatsapp) {
        dynamicAdminWhatsapp = settingsData.admin_whatsapp.replace(
          /[^0-9]/g,
          "",
        );
      }
      accessQuotas = {
        free: parseQuotaValue(settingsData.quota_free_bab, 2),
        basic: parseQuotaValue(settingsData.quota_basic_bab, 5),
        premium: parseQuotaValue(settingsData.quota_premium_bab, 9999),
      };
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

function extractGoogleDriveFileId(rawUrl) {
  if (!rawUrl) return null;
  const matchFile = rawUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  const matchId = rawUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return matchFile ? matchFile[1] : matchId ? matchId[1] : null;
}

function formatCleanYoutubeUrl(rawUrl) {
  if (!rawUrl) return "";
  const url = rawUrl.trim();

  // 1. Cek apakah link berasal dari Google Drive
  if (url.includes("drive.google.com")) {
    const fileId = extractGoogleDriveFileId(url);
    if (fileId) {
      return `https://drive.google.com/file/d/${fileId}/preview`;
    }
    return url;
  }

  // 2. Logika YouTube (Shorts / Watch / youtu.be)
  let videoId = "";
  const regExp =
    /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|shorts\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  if (match && match[2].length === 11) {
    videoId = match[2];
    return `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1&playsinline=1`;
  }

  return url;
}

function playSelectedMaterialVideo(videoItem) {
  currentActiveVideoItem = videoItem || null;

  const frameContainer = document.getElementById("videoFrameContainer");
  const videoFrame = document.getElementById("modalVideoFrame");
  const videoPlayer = document.getElementById("modalVideoPlayer");
  const titleEl = document.getElementById("activeVideoTitle");
  const topShield = document.getElementById("videoTopRightShield");
  const bottomShield = document.getElementById("videoBottomRightShield");
  const mobileCard = document.getElementById("driveMobileLaunchCard");
  const mobileBtn = document.getElementById("driveMobileLaunchBtn");
  const desktopBar = document.getElementById("driveDesktopOpenBar");
  const desktopLink = document.getElementById("driveDesktopOpenLink");

  if (!videoItem || !videoItem.url) return;

  const rawUrl = String(videoItem.url || "").trim();
  const isGoogleDrive = rawUrl.includes("drive.google.com");
  const isDirectMp4 = /\.(mp4|webm|mov)(\?.*)?$/i.test(rawUrl);
  const isPortrait = videoItem.orientasi !== "landscape";
  const isMobileViewport = window.matchMedia("(max-width: 1023px)").matches;
  const embedUrl = formatCleanYoutubeUrl(rawUrl);

  if (frameContainer) {
    frameContainer.classList.remove("is-portrait", "is-landscape");
    frameContainer.style.maxWidth = "";
    frameContainer.style.aspectRatio = "";
    frameContainer.classList.add(isPortrait ? "is-portrait" : "is-landscape");
  }

  if (titleEl) titleEl.textContent = videoItem.judul || "";

  // Reset semua mode pemutar terlebih dahulu
  if (videoFrame) {
    videoFrame.src = "";
    videoFrame.style.display = "none";
  }
  if (videoPlayer) {
    videoPlayer.pause();
    videoPlayer.onerror = null;
    videoPlayer.removeAttribute("src");
    videoPlayer.style.display = "none";
  }
  if (mobileCard) mobileCard.style.display = "none";
  if (desktopBar) desktopBar.style.display = "none";

  // 1. Jika Google Drive di layar HP (< 640px) -> tampilkan kartu buka tab penuh (bebas tombol bertumpuk)
  if (isGoogleDrive && isMobileViewport) {
    if (frameContainer) frameContainer.style.display = "none";
    if (mobileBtn) mobileBtn.href = embedUrl;
    if (mobileCard) mobileCard.style.display = "block";
    return;
  }

  // Tampilkan kontainer embed untuk Tablet, Desktop, YouTube, atau MP4 langsung
  if (frameContainer) frameContainer.style.display = "block";

  // 2. Jika file MP4 / WebM / MOV langsung -> gunakan tag <video> HTML5
  if (videoPlayer && isDirectMp4) {
    if (topShield) topShield.style.display = "none";
    if (bottomShield) bottomShield.style.display = "none";
    videoPlayer.style.display = "block";
    videoPlayer.src = rawUrl;
    videoPlayer.load();
    return;
  }

  // 3. Selain itu (YouTube atau Google Drive di Tablet/Desktop) -> gunakan iframe
  if (videoFrame) {
    videoFrame.style.display = "block";
    videoFrame.src = embedUrl;
  }
  if (topShield) topShield.style.display = "block";
  if (bottomShield) {
    bottomShield.style.display = isGoogleDrive ? "none" : "block";
  }

  // Di Tablet/Desktop untuk Google Drive, sediakan juga tautan buka tab layar penuh di bawah video
  if (isGoogleDrive && desktopBar && desktopLink) {
    desktopLink.href = embedUrl;
    desktopBar.style.display = "block";
  }
}

async function renderProtectedPDF(signedUrl) {
  const container = document.getElementById("pdfCanvasContainer");
  if (!container) return;
  container.innerHTML =
    '<p style="color:#E2E8F0;font-size:0.84rem;margin-top:40px;">Memuat halaman PDF...</p>';
  try {
    const pdf = await pdfjsLib.getDocument(signedUrl).promise;
    const pageInfoEl = document.getElementById("pdfPageInfo");
    if (pageInfoEl) pageInfoEl.textContent = `Total ${pdf.numPages} Hal`;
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

async function renderProtectedHTML(signedUrl) {
  const iframe = document.getElementById("modalHtmlFrame");
  if (!iframe) return;

  iframe.removeAttribute("src");
  iframe.srcdoc =
    '<p style="font-family:sans-serif;color:#64748B;text-align:center;margin-top:40px;font-size:14px;">Memuat modul...</p>';

  try {
    const res = await fetch(signedUrl);
    if (!res.ok) throw new Error("Gagal mengambil file HTML");
    let rawHtml = await res.text();

    const responsiveHeadInjection = `
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0">
      <style>
        *, *::before, *::after { box-sizing: border-box !important; }
        html, body {
          max-width: 100% !important;
          width: 100% !important;
          overflow-x: hidden !important;
          margin: 0 !important;
          padding: 12px !important;
          word-wrap: break-word;
          overflow-wrap: break-word;
        }
        img, video, svg, canvas, iframe, object, embed { max-width: 100% !important; height: auto !important; }
        table { display: block !important; width: 100% !important; overflow-x: auto !important; -webkit-overflow-scrolling: touch; }
        pre, code { max-width: 100% !important; overflow-x: auto !important; white-space: pre-wrap !important; }
        @media (max-width: 640px) {
          html, body { padding: 8px !important; font-size: 14px; }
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
    // Fallback langsung via src jika fetch terkena CORS/network restriction
    iframe.removeAttribute("srcdoc");
    iframe.src = signedUrl;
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

function updateSubjectSummaryAndResume() {
  const activeSub = allSubjects.find((s) => s.id === activeSubjectId);
  if (!activeSub) return;

  const subMaterials = allMaterials.filter(
    (m) => m.subject_id === activeSubjectId,
  );
  const subTryouts = allTryouts.filter(
    (t) =>
      t.subject_id === activeSubjectId ||
      (t.nama_mapel || "").toLowerCase() ===
        (activeSub.nama_mapel || "").toLowerCase(),
  );

  const totalBab = subMaterials.length;
  const tuntasBab = subMaterials.filter((m) => m.is_completed).length;
  const pct = totalBab > 0 ? Math.round((tuntasBab / totalBab) * 100) : 0;

  const fillEl = document.getElementById("subjectProgressFill");
  const progMatEl = document.getElementById("progressMateriText");
  const progSimEl = document.getElementById("progressSimulasiText");
  const simLabelEl = document.getElementById("btnSimulasiLabel");

  if (fillEl) fillEl.style.width = `${pct}%`;
  if (progMatEl) progMatEl.textContent = `${tuntasBab}/${totalBab} Bab Tuntas`;
  if (progSimEl) progSimEl.textContent = `${subTryouts.length}x CAT`;
  if (simLabelEl) simLabelEl.textContent = `Simulasi ${activeSub.kode_mapel}`;

  const nextMat =
    subMaterials.find((m) => !m.is_locked && !m.is_completed) ||
    subMaterials.find((m) => !m.is_locked) ||
    null;

  recommendedMaterial = nextMat;
  const resumeCard = document.getElementById("resumeLearningCard");
  if (!resumeCard) return;

  if (nextMat) {
    resumeCard.style.display = "flex";
    const titleEl = document.getElementById("resumeBabTitle");
    const subEl = document.getElementById("resumeBabSub");
    if (titleEl) titleEl.textContent = `${nextMat.bab}: ${nextMat.judul}`;
    if (subEl) {
      if (nextMat.is_completed) {
        subEl.textContent = `Semua bab ${activeSub.nama_mapel} tuntas! Klik untuk mengulang materi.`;
      } else if (nextMat.has_attempted) {
        subEl.textContent = `Skor terakhir ${nextMat.skor_evaluasi} • Klik untuk ulangi evaluasi`;
      } else if (isMaterialStudied(nextMat)) {
        subEl.textContent = `Materi sudah dipelajari • Klik untuk lanjut Evaluasi`;
      } else {
        subEl.textContent = `${activeSub.nama_mapel} • Belum dipelajari`;
      }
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
  if (!tabsContainer) return;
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
  if (!listContainer) return;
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

    const isHtmlFile = isHtmlPathOrUrl(mat.pdf_path || mat.html_path);
    const matVideos = parseStudentMaterialVideos(mat.video_url);
    const mediaBadges = [
      matVideos.length > 0 ? `${matVideos.length} Video` : "",
      mat.pdf_path || mat.html_path ? (isHtmlFile ? "Modul Text" : "PDF") : "",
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
      chartMaterialId = chartMaterialId === mat.id ? null : mat.id;
      renderMaterials();
    };

    listContainer.appendChild(card);

    if (isChartOpen) {
      setTimeout(() => renderIndividualMaterialChart(mat), 0);
    }
  });
}

function setModalMode(mode) {
  if (mode === "eval" && !isMaterialStudied(currentMaterial)) {
    showEduToast(
      'Silakan klik "Selesai Belajar / Lanjut Evaluasi" dulu.',
      "warning",
      3500,
    );
    mode = "study";
  }

  const isStudy = mode === "study";
  const prereqBox = document.getElementById("prerequisiteGateBox");
  const learningSection = document.getElementById("learningSection");
  const quizSection = document.getElementById("quizSection");
  const modeBadge = document.getElementById("modalModeBadge");

  if (prereqBox) prereqBox.style.display = "none";
  if (learningSection)
    learningSection.style.display = isStudy ? "block" : "none";
  if (quizSection) quizSection.style.display = isStudy ? "none" : "block";

  if (modeBadge) {
    modeBadge.textContent = isStudy ? "MODE BELAJAR" : "MODE EVALUASI";
    modeBadge.style.background = isStudy ? "#dbeafe" : "#dcfce7";
    modeBadge.style.color = isStudy ? "#1d4ed8" : "#166534";
  }
}

async function openMaterialModal(mat, initialMode = "study") {
  currentMaterial = mat;
  pendingMediaLoader = null;
  stopAllModalMedia();

  const babEl = document.getElementById("modalBab");
  const judulEl = document.getElementById("modalJudul");
  const prereqBox = document.getElementById("prerequisiteGateBox");
  const prereqText = document.getElementById("prerequisiteText");
  const learningSection = document.getElementById("learningSection");
  const quizSection = document.getElementById("quizSection");
  const modeBadge = document.getElementById("modalModeBadge");

  const prerequisiteContent = (mat.konten_teks || mat.ringkasan || "").trim();

  if (babEl) babEl.textContent = mat.bab || "-";
  if (judulEl) judulEl.textContent = mat.judul || "-";

  const vidWrap = document.getElementById("videoWrapper");
  const vidTabs = document.getElementById("videoSelectorTabs");
  const pdfWrap = document.getElementById("pdfWrapper");
  const htmlWrap = document.getElementById("htmlWrapper");
  const audWrap = document.getElementById("audioWrapper");
  const btnSubmit = document.getElementById("btnSubmitQuiz");

  if (vidWrap) vidWrap.style.display = "none";
  if (vidTabs) {
    vidTabs.style.display = "none";
    vidTabs.innerHTML = "";
  }
  if (pdfWrap) pdfWrap.style.display = "none";
  if (htmlWrap) htmlWrap.style.display = "none";
  if (audWrap) audWrap.style.display = "none";
  if (btnSubmit) btnSubmit.style.display = "block";

  const modalEl = document.getElementById("materialModal");
  if (modalEl) modalEl.style.display = "flex";

  // Siapkan fungsi pemuat media (video / pdf / html / audio)
  const loadStudyMedia = async () => {
    setModalMode("study");

    const videos = parseStudentMaterialVideos(mat.video_url);
    if (videos.length > 0 && vidWrap) {
      vidWrap.style.display = "block";

      if (videos.length > 1 && vidTabs) {
        vidTabs.style.display = "flex";
        videos.forEach((vid, idx) => {
          const chip = document.createElement("button");
          chip.type = "button";
          chip.style.cssText =
            "padding:5px 10px;border-radius:999px;font-size:0.72rem;font-weight:700;cursor:pointer;white-space:nowrap;border:1px solid #334155;" +
            (idx === 0
              ? "background:#2563eb;color:#ffffff;border-color:#2563eb;"
              : "background:#1e293b;color:#cbd5e1;");
          chip.textContent = `${idx + 1}. ${vid.judul}`;
          chip.onclick = () => {
            vidTabs.querySelectorAll("button").forEach((c) => {
              c.style.background = "#1e293b";
              c.style.color = "#cbd5e1";
              c.style.borderColor = "#334155";
            });
            chip.style.background = "#2563eb";
            chip.style.color = "#ffffff";
            chip.style.borderColor = "#2563eb";
            playSelectedMaterialVideo(vid);
          };
          vidTabs.appendChild(chip);
        });
      }

      playSelectedMaterialVideo(videos[0]);
    }

    const { data: mediaRes } = await supabaseClient.rpc(
      "get_material_media_paths",
      {
        p_username: username,
        p_token: token,
        p_device_id: deviceId,
        p_material_id: mat.id,
      },
    );

    const docPath =
      (mediaRes &&
        mediaRes.status === "success" &&
        (mediaRes.pdf_path || mediaRes.html_path)) ||
      mat.pdf_path ||
      mat.html_path ||
      null;

    const audPath =
      (mediaRes && mediaRes.status === "success" && mediaRes.audio_path) ||
      mat.audio_path ||
      null;

    if (docPath) {
      const isHtmlFile = isHtmlPathOrUrl(docPath);
      let docUrl = docPath;

      if (!/^https?:\/\//i.test(docPath)) {
        const { data: docSigned } = await supabaseClient.storage
          .from("eduversa_media")
          .createSignedUrl(docPath, 1800);
        if (docSigned && docSigned.signedUrl) {
          docUrl = docSigned.signedUrl;
        } else {
          docUrl = null;
        }
      }

      if (docUrl) {
        if (isHtmlFile && htmlWrap) {
          htmlWrap.style.display = "block";
          renderProtectedHTML(docUrl);
        } else if (pdfWrap) {
          pdfWrap.style.display = "block";
          renderProtectedPDF(docUrl);
        }
      }
    }

    if (audPath && audWrap) {
      let audUrl = audPath;
      if (!/^https?:\/\//i.test(audPath)) {
        const { data: audSigned } = await supabaseClient.storage
          .from("eduversa_media")
          .createSignedUrl(audPath, 1800);
        audUrl = audSigned?.signedUrl || null;
      }
      if (audUrl) {
        audWrap.style.display = "block";
        const audPlayer = document.getElementById("modalAudioPlayer");
        if (audPlayer) audPlayer.src = audUrl;
      }
    }
  };

  // Update badge kuota & riwayat percobaan di modal evaluasi
  const quotaBadge = document.getElementById("attemptQuotaBadge");
  const historyBox = document.getElementById("attemptHistoryBox");
  const attempts = mat.attempts || [];
  if (quotaBadge) {
    quotaBadge.textContent = `Percobaan: ${attempts.length}x`;
  }
  if (historyBox) {
    if (attempts.length > 0) {
      historyBox.style.display = "block";
      historyBox.innerHTML =
        `<strong>Riwayat Skor:</strong> ` +
        attempts
          .map((a) => `#${a.attempt_number}: <strong>${a.skor}</strong>`)
          .join(" • ");
    } else {
      historyBox.style.display = "none";
      historyBox.innerHTML = "";
    }
  }

  loadMaterialQuiz(mat.id);

  // Jika mode eval, langsung tampilkan evaluasi
  if (initialMode === "eval") {
    setModalMode("eval");
    return;
  }

  // Jika mode belajar & terdapat teks prasyarat, tahan dulu di layar prasyarat sampai klik "Saya mengerti"
  const hasMedia = Boolean(
    mat.video_url || mat.pdf_path || mat.html_path || mat.audio_path,
  );
  if (prerequisiteContent && hasMedia && prereqBox && prereqText) {
    prereqText.textContent = prerequisiteContent;
    applyMathNotation(prereqText);
    prereqBox.style.display = "block";
    if (learningSection) learningSection.style.display = "none";
    if (quizSection) quizSection.style.display = "none";
    if (modeBadge) {
      modeBadge.textContent = "PRASYARAT";
      modeBadge.style.background = "#fef3c7";
      modeBadge.style.color = "#92400e";
    }
    pendingMediaLoader = loadStudyMedia;
    return;
  }

  // Jika tidak ada prasyarat, langsung muat media
  await loadStudyMedia();
}

async function loadMaterialQuiz(materialId) {
  const container = document.getElementById("quizQuestionsContainer");
  const btnSubmit = document.getElementById("btnSubmitQuiz");
  if (!container) return;

  container.innerHTML =
    '<p style="text-align:center;color:#64748B;font-size:0.84rem;">Memuat soal evaluasi...</p>';

  const { data: qData, error: qErr } = await supabaseClient.rpc(
    "get_material_quiz",
    {
      p_username: username,
      p_token: token,
      p_device_id: deviceId,
      p_material_id: materialId,
    },
  );

  if (qErr) {
    container.innerHTML = `<p style="color:#DC2626;font-size:0.82rem;text-align:center;">Gagal memuat soal: ${qErr.message}</p>`;
    if (btnSubmit) btnSubmit.style.display = "none";
    return;
  }

  const items = qData?.questions || [];
  if (items.length === 0) {
    container.innerHTML =
      '<p style="text-align:center;color:#64748B;font-size:0.84rem;padding:12px;">Belum ada soal evaluasi untuk bab ini.</p>';
    if (btnSubmit) btnSubmit.style.display = "none";
    return;
  }

  if (btnSubmit) btnSubmit.style.display = "block";
  container.innerHTML = "";

  const renderedGroups = new Set();

  for (let idx = 0; idx < items.length; idx++) {
    const q = items[idx];

    if (q.group_id && !renderedGroups.has(q.group_id)) {
      renderedGroups.add(q.group_id);
      const stimBox = document.createElement("div");
      stimBox.style.cssText =
        "background:#F1F5F9;border:1px solid #CBD5E1;border-radius:8px;padding:12px;margin-bottom:12px;font-size:0.84rem;color:#0F172A;line-height:1.55;";
      stimBox.innerHTML = `
        <strong style="display:block;font-size:0.8rem;color:#1E293B;margin-bottom:4px;">${q.judul_stimulus || "Stimulus Bacaan"}</strong>
        <div style="white-space:pre-line;">${q.teks_stimulus || ""}</div>
      `;
      applyMathNotation(stimBox);
      container.appendChild(stimBox);
    }

    const qCard = document.createElement("div");
    qCard.style.cssText =
      "background:#FFFFFF;border:1px solid #E2E8F0;border-radius:10px;padding:14px;margin-bottom:14px;";
    qCard.dataset.quizId = q.id;
    qCard.dataset.quizType = q.tipe_soal;

    const opts = q.options_data || {};
    let qImgHtml = "";
    if (opts.question_image) {
      const signedQImg = await resolveMediaImageUrl(opts.question_image);
      if (signedQImg) {
        qImgHtml = `<img src="${signedQImg}" alt="Gambar Soal" class="question-media-img" onerror="this.style.display='none'" />`;
      }
    }

    let typeBadge = "PG Sederhana";
    if (q.tipe_soal === "mcma") typeBadge = "PG Kompleks (Pilih Semua Benar)";
    if (q.tipe_soal === "category") typeBadge = "Kategori (Benar / Salah)";

    let answerHtml = "";
    if (q.tipe_soal === "single_choice") {
      const optImgs = opts.images || {};
      const optRows = [];
      for (const k of ["A", "B", "C", "D"]) {
        const textVal = opts[k] || "";
        const rawImg = optImgs[k] || null;
        if (!textVal && !rawImg) continue;
        const signedOptImg = rawImg ? await resolveMediaImageUrl(rawImg) : null;
        optRows.push(`
          <label class="option-label" style="display:flex;align-items:flex-start;gap:10px;border:1px solid #CBD5E1;border-radius:8px;padding:9px 11px;margin-bottom:7px;cursor:pointer;font-size:0.86rem;">
            <input type="radio" name="eval_q_${q.id}" value="${k}" style="margin-top:3px;" />
            <div style="flex:1;">
              <div><strong>${k}.</strong> ${textVal}</div>
              ${signedOptImg ? `<img src="${signedOptImg}" alt="Opsi ${k}" class="option-media-img" onerror="this.style.display='none'" />` : ""}
            </div>
          </label>
        `);
      }
      answerHtml = optRows.join("");
    } else if (q.tipe_soal === "mcma") {
      const optImgs = opts.images || {};
      const optRows = [];
      for (const k of ["A", "B", "C", "D"]) {
        const textVal = opts[k] || "";
        const rawImg = optImgs[k] || null;
        if (!textVal && !rawImg) continue;
        const signedOptImg = rawImg ? await resolveMediaImageUrl(rawImg) : null;
        optRows.push(`
          <label class="option-label" style="display:flex;align-items:flex-start;gap:10px;border:1px solid #CBD5E1;border-radius:8px;padding:9px 11px;margin-bottom:7px;cursor:pointer;font-size:0.86rem;">
            <input type="checkbox" name="eval_q_${q.id}" value="${k}" style="margin-top:3px;" />
            <div style="flex:1;">
              <div><strong>${k}.</strong> ${textVal}</div>
              ${signedOptImg ? `<img src="${signedOptImg}" alt="Opsi ${k}" class="option-media-img" onerror="this.style.display='none'" />` : ""}
            </div>
          </label>
        `);
      }
      answerHtml = optRows.join("");
    } else if (q.tipe_soal === "category") {
      const labels = opts.labels || ["Benar", "Salah"];
      const stmts = opts.statements || [];
      answerHtml = `
        <div style="overflow-x:auto;">
          <table class="eval-cat-table" style="width:100%;border-collapse:collapse;font-size:0.82rem;margin-top:6px;">
            <thead>
              <tr style="background:#F8FAFC;">
                <th style="border:1px solid #CBD5E1;padding:7px;text-align:left;">Pernyataan</th>
                <th style="border:1px solid #CBD5E1;padding:7px;width:72px;">${labels[0]}</th>
                <th style="border:1px solid #CBD5E1;padding:7px;width:72px;">${labels[1]}</th>
              </tr>
            </thead>
            <tbody>
              ${stmts
                .map(
                  (st, sIdx) => `
                <tr>
                  <td style="border:1px solid #CBD5E1;padding:7px;">${st}</td>
                  <td style="border:1px solid #CBD5E1;padding:7px;text-align:center;">
                    <input type="radio" name="eval_cat_${q.id}_${sIdx}" value="${labels[0]}" />
                  </td>
                  <td style="border:1px solid #CBD5E1;padding:7px;text-align:center;">
                    <input type="radio" name="eval_cat_${q.id}_${sIdx}" value="${labels[1]}" />
                  </td>
                </tr>
              `,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    qCard.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
        <span style="font-size:0.75rem;font-weight:800;color:#0F172A;">SOAL ${idx + 1}</span>
        <span style="font-size:0.68rem;font-weight:600;color:#475569;background:#F1F5F9;padding:2px 8px;border-radius:999px;">${typeBadge}</span>
      </div>
      <div style="font-size:0.88rem;font-weight:600;color:#0F172A;line-height:1.5;margin-bottom:10px;">
        ${q.pertanyaan}
      </div>
      ${qImgHtml}
      <div>${answerHtml}</div>
    `;

    applyMathNotation(qCard);
    container.appendChild(qCard);
  }
}

async function loadBeranda() {
  if (!username || !token || !deviceId) {
    window.location.href = "index.html";
    return;
  }

  await loadBroadcastAndSettings();
  setupUpgradeLink();

  const { data, error } = await supabaseClient.rpc("get_beranda_data", {
    p_username: username,
    p_token: token,
    p_device_id: deviceId,
  });

  if (error || !data || !data.valid) {
    localStorage.clear();
    window.location.href = "index.html";
    return;
  }

  const u = data.user || {};
  const tier = String(u.tier || "free").toLowerCase();

  const namaEl = document.getElementById("displayNamaSiswa");
  const sekolahEl = document.getElementById("displayNamaSekolah");
  const jenjangEl = document.getElementById("badgeJenjang");
  const tierEl = document.getElementById("badgeTier");
  const expiredEl = document.getElementById("displayExpired");
  const upgradeBox = document.getElementById("upgradeBox");

  if (namaEl) namaEl.textContent = u.nama_siswa || u.username || "Siswa";
  if (sekolahEl) sekolahEl.textContent = u.nama_sekolah || u.username || "-";
  if (jenjangEl) jenjangEl.textContent = `Jenjang ${u.jenjang || "-"}`;
  if (tierEl) tierEl.textContent = `PAKET ${tier.toUpperCase()}`;
  if (expiredEl) {
    expiredEl.textContent = u.expired_at
      ? `Aktif s.d. ${new Date(u.expired_at).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}`
      : "Aktif s.d. -";
  }
  if (upgradeBox) {
    upgradeBox.style.display = tier !== "premium" ? "block" : "none";
  }

  const { data: studiedRes } = await supabaseClient.rpc(
    "get_student_studied_materials",
    {
      p_username: username,
      p_token: token,
      p_device_id: deviceId,
    },
  );
  if (studiedRes && Array.isArray(studiedRes.material_ids)) {
    studiedMaterialIds = new Set(studiedRes.material_ids.map(String));
  }

  allSubjects = data.subjects || [];
  allMaterials = applyAccessQuotasToMaterials(data.materials || [], tier);
  allTryouts = data.tryouts || [];

  if (allSubjects.length > 0 && !activeSubjectId) {
    activeSubjectId = allSubjects[0].id;
  }

  renderSubjects();
  updateSubjectSummaryAndResume();
  renderMaterials();
}

// Perbarui tampilan pemutar Google Drive otomatis jika layar diputar (mobile <-> tablet)
const mobileMq = window.matchMedia("(max-width: 1023px)");
if (typeof mobileMq.addEventListener === "function") {
  mobileMq.addEventListener("change", () => {
    const modalEl = document.getElementById("materialModal");
    if (modalEl && modalEl.style.display !== "none" && currentActiveVideoItem) {
      playSelectedMaterialVideo(currentActiveVideoItem);
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  loadBeranda();

  document.querySelectorAll("#babFilterChips .filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      activeStatusFilter = chip.dataset.filter || "all";
      renderMaterials();
    });
  });

  const babSearchInput = document.getElementById("babSearchInput");
  const babSearchClear = document.getElementById("babSearchClear");
  if (babSearchInput && babSearchClear) {
    babSearchInput.addEventListener("input", () => {
      searchQuery = babSearchInput.value;
      babSearchClear.style.display = searchQuery ? "inline-flex" : "none";
      renderMaterials();
    });
    babSearchClear.addEventListener("click", () => {
      babSearchInput.value = "";
      searchQuery = "";
      babSearchClear.style.display = "none";
      babSearchInput.focus();
      renderMaterials();
    });
  }

  document
    .getElementById("btnUnderstandPrerequisite")
    ?.addEventListener("click", async () => {
      const loader = pendingMediaLoader;
      pendingMediaLoader = null;
      if (typeof loader === "function") {
        await loader();
      } else {
        setModalMode("study");
      }
    });

  document
    .getElementById("resumeLearningCard")
    ?.addEventListener("click", () => {
      if (!recommendedMaterial) return;
      const mode =
        isMaterialStudied(recommendedMaterial) &&
        !recommendedMaterial.is_completed
          ? "eval"
          : "study";
      openMaterialModal(recommendedMaterial, mode);
    });

  document
    .getElementById("btnStartSimulasiMapel")
    ?.addEventListener("click", () => {
      if (!activeSubjectId) {
        showEduToast("Pilih mata pelajaran terlebih dahulu.", "warning");
        return;
      }
      const activeSub = allSubjects.find((s) => s.id === activeSubjectId);
      localStorage.setItem("eduversa_sim_subject_id", activeSubjectId);
      localStorage.setItem(
        "eduversa_sim_subject_name",
        activeSub ? activeSub.nama_mapel : "",
      );
      window.location.href = "SimulasiLogin.html";
    });

  document.getElementById("btnCloseModal")?.addEventListener("click", () => {
    pendingMediaLoader = null;
    stopAllModalMedia();
    const modalEl = document.getElementById("materialModal");
    if (modalEl) modalEl.style.display = "none";
  });

  document
    .getElementById("btnToggleModalFull")
    ?.addEventListener("click", () => {
      const modalEl = document.getElementById("materialModal");
      if (!modalEl) return;
      setModalFullscreen(!modalEl.classList.contains("modal-fullscreen"));
    });

  document
    .getElementById("btnFinishStudy")
    ?.addEventListener("click", async () => {
      if (!currentMaterial) return;
      const btnMark = document.getElementById("btnFinishStudy");
      if (isMaterialStudied(currentMaterial)) {
        setModalMode("eval");
        return;
      }

      if (btnMark) {
        btnMark.disabled = true;
        btnMark.textContent = "Menyimpan progres...";
      }

      const { data: markRes, error: markErr } = await supabaseClient.rpc(
        "mark_material_studied",
        {
          p_username: username,
          p_token: token,
          p_device_id: deviceId,
          p_material_id: currentMaterial.id,
        },
      );

      if (btnMark) {
        btnMark.disabled = false;
        btnMark.textContent = "Selesai Belajar / Lanjut Evaluasi";
      }

      if (markErr || (markRes && markRes.status === "error")) {
        showEduAlert({
          title: "Gagal Menyimpan",
          message:
            markRes?.message ||
            markErr?.message ||
            "Terjadi kesalahan koneksi.",
          type: "error",
        });
        return;
      }

      studiedMaterialIds.add(String(currentMaterial.id));
      updateSubjectSummaryAndResume();
      renderMaterials();
      showEduToast(
        "Progres belajar tersimpan! Evaluasi terbuka.",
        "success",
        2800,
      );
      setModalMode("eval");
    });

  document
    .getElementById("btnSubmitQuiz")
    ?.addEventListener("click", async () => {
      if (!currentMaterial) return;
      const qCards = document.querySelectorAll(
        "#quizQuestionsContainer > div[data-quiz-id]",
      );
      const answers = {};

      qCards.forEach((card) => {
        const qId = card.dataset.quizId;
        const qType = card.dataset.quizType;

        if (qType === "single_choice") {
          const checked = card.querySelector(
            `input[name="eval_q_${qId}"]:checked`,
          );
          if (checked) answers[qId] = checked.value;
        } else if (qType === "mcma") {
          const checkedVals = Array.from(
            card.querySelectorAll(`input[name="eval_q_${qId}"]:checked`),
          ).map((el) => el.value);
          if (checkedVals.length > 0) answers[qId] = checkedVals;
        } else if (qType === "category") {
          const rows = card.querySelectorAll("table.eval-cat-table tbody tr");
          const catAns = [];
          rows.forEach((row, rIdx) => {
            const c = row.querySelector(
              `input[name="eval_cat_${qId}_${rIdx}"]:checked`,
            );
            catAns.push(c ? c.value : "");
          });
          answers[qId] = catAns;
        }
      });

      const btn = document.getElementById("btnSubmitQuiz");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Menilai Jawaban...";
      }

      const { data: res, error } = await supabaseClient.rpc(
        "submit_quiz_answers",
        {
          p_username: username,
          p_token: token,
          p_device_id: deviceId,
          p_material_id: currentMaterial.id,
          p_answers: answers,
        },
      );

      if (btn) {
        btn.disabled = false;
        btn.textContent = "Kirim Jawaban Evaluasi";
      }

      if (error || !res || res.status !== "success") {
        showEduAlert({
          title: "Gagal Mengirim Jawaban",
          message:
            res?.message || error?.message || "Periksa koneksi internet Anda.",
          type: "error",
        });
        return;
      }

      const isTuntas = res.score === 100;
      await showEduAlert({
        title: isTuntas ? "Selamat! Bab Tuntas" : "Evaluasi Selesai",
        message: isTuntas
          ? `Skor Anda ${res.score} / 100. Bab ini dinyatakan TUNTAS.`
          : `Skor Anda ${res.score} / 100 (target 100). Silakan pelajari kembali materinya dan ulangi evaluasi.`,
        type: isTuntas ? "success" : "warning",
        confirmText: "Mengerti",
      });

      // Tutup modal evaluasi & kembali ke beranda utama
      pendingMediaLoader = null;
      stopAllModalMedia();
      const modalEl = document.getElementById("materialModal");
      if (modalEl) modalEl.style.display = "none";

      await loadBeranda();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

  document.getElementById("btnLogout")?.addEventListener("click", async () => {
    const ok = await showEduConfirm({
      title: "Keluar dari Akun?",
      message: "Anda perlu login kembali untuk melanjutkan belajar.",
      type: "warning",
      confirmText: "Ya, Keluar",
      cancelText: "Batal",
    });
    if (!ok) return;

    localStorage.removeItem("eduversa_username");
    localStorage.removeItem("eduversa_token");
    localStorage.removeItem("eduversa_device_id");
    window.location.href = "index.html";
  });
});
