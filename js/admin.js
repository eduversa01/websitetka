const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);

const adminUser = localStorage.getItem("eduversa_username");
const adminToken = localStorage.getItem("eduversa_admin_token");

const JENJANG_LIST = ["SD", "SMP", "SMA", "SMK", "Umum"];

let selectedMaterialIds = new Set();
let selectedQuizIds = new Set();
let selectedPullQuizIds = new Set();
let selectedTryoutQIds = new Set();
let expandedPullMaterialIds = new Set();
let quizTargetJenjangFilter = "ALL";
let quizTargetSubjectFilter = "ALL";
let pullJenjangFilter = "ALL";
let pullSubjectFilter = "ALL";
let selectedAnnouncementUserIds = new Set();
let adminAnnouncements = [];
let pendingBulkJsonQuizzes = [];

let subscriptionTiers = [
  {
    id: null,
    slug: "free",
    nama_label: "FREE (Trial)",
    level: 1,
    kuota_bab: 2,
    kuota_bank_simulasi: 1,
    kuota_simulasi: 1,
  },
  {
    id: null,
    slug: "basic",
    nama_label: "BASIC",
    level: 2,
    kuota_bab: 5,
    kuota_bank_simulasi: 3,
    kuota_simulasi: 2,
  },
  {
    id: null,
    slug: "premium",
    nama_label: "PREMIUM",
    level: 3,
    kuota_bab: 9999,
    kuota_bank_simulasi: 999,
    kuota_simulasi: 999,
  },
];

let adminData = {
  subjects: [],
  materials: [],
  groups: [],
  quizzes: [],
  tryout_packages: [],
  tryout_groups: [],
  tryout_questions: [],
  users: [],
};

// ==========================================
// HELPER MULTI-VIDEO YOUTUBE (PORTRAIT / LANDSCAPE)
// ==========================================
function parseMaterialVideos(rawVideoUrl) {
  if (!rawVideoUrl) return [];
  const trimmed = String(rawVideoUrl).trim();
  if (!trimmed) return [];

  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item) => item && item.url)
          .map((item, idx) => ({
            judul: item.judul || `Video ${idx + 1}`,
            url: item.url.trim(),
            orientasi: item.orientasi || "portrait",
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

function addMaterialVideoRow(data = {}) {
  const container = document.getElementById("matVideoListContainer");
  if (!container) return;

  const row = document.createElement("div");
  row.className = "mat-video-row";
  row.style.cssText =
    "background:#F8FAFC;border:1px solid #E2E8F0;border-radius:7px;padding:8px;display:flex;flex-direction:column;gap:6px;";

  const idx = container.children.length + 1;
  const defaultTitle = data.judul || `Video Bagian ${idx}`;
  const defaultUrl = data.url || "";
  const defaultOrient = data.orientasi || "portrait";

  row.innerHTML = `
    <div style="display:grid;grid-template-columns:1.3fr 1fr auto;gap:6px;align-items:center;">
      <input
        type="text"
        class="form-input mat-vid-title"
        placeholder="Judul Video (Misal: Part 1)"
        value="${defaultTitle.replace(/"/g, "&quot;")}"
        style="font-size:0.74rem;padding:5px 8px;"
      />
      <select class="form-input mat-vid-orient" style="font-size:0.74rem;padding:5px 6px;">
        <option value="portrait" ${defaultOrient === "portrait" ? "selected" : ""}>Portrait 9:16 (Shorts)</option>
        <option value="landscape" ${defaultOrient === "landscape" ? "selected" : ""}>Landscape 16:9</option>
      </select>
      <button
        type="button"
        class="btn-remove-vid"
        title="Hapus Video"
        style="background:#FEF2F2;border:1px solid #FECACA;color:#DC2626;border-radius:5px;padding:4px 8px;font-size:0.72rem;font-weight:700;cursor:pointer;"
      >
        &times;
      </button>
    </div>
    <input
      type="url"
      class="form-input mat-vid-url"
      placeholder="https://youtube.com/shorts/... atau https://youtu.be/..."
      value="${defaultUrl.replace(/"/g, "&quot;")}"
      style="font-size:0.75rem;padding:6px 8px;"
    />
  `;

  row.querySelector(".btn-remove-vid").addEventListener("click", () => {
    row.remove();
  });

  container.appendChild(row);
}

function collectMaterialVideosJson() {
  const rows = document.querySelectorAll(
    "#matVideoListContainer .mat-video-row",
  );
  const videos = [];

  rows.forEach((row, idx) => {
    const url = (row.querySelector(".mat-vid-url")?.value || "").trim();
    if (!url) return;
    const judul =
      (row.querySelector(".mat-vid-title")?.value || "").trim() ||
      `Video ${idx + 1}`;
    const orientasi = row.querySelector(".mat-vid-orient")?.value || "portrait";
    videos.push({ judul, url, orientasi });
  });

  if (videos.length === 0) return null;
  return JSON.stringify(videos);
}

async function uploadQuestionImage(fileInputId, folder) {
  const input = document.getElementById(fileInputId);
  if (!input || !input.files || input.files.length === 0) return null;
  const file = input.files[0];
  const filePath = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${file.name.replace(/\s+/g, "_")}`;
  const { data, error } = await supabaseClient.storage
    .from("eduversa_media")
    .upload(filePath, file);
  if (error || !data) return null;
  const { data: pubUrl } = supabaseClient.storage
    .from("eduversa_media")
    .getPublicUrl(data.path);
  return pubUrl ? pubUrl.publicUrl : null;
}

async function loadAdminData() {
  if (!adminUser || !adminToken) {
    window.location.href = "index.html";
    return;
  }

  const [{ data, error }, { data: settingsData }, { data: tiersData }] =
    await Promise.all([
      supabaseClient.rpc("admin_get_all_data", {
        p_username: adminUser,
        p_token: adminToken,
      }),
      supabaseClient.rpc("get_app_settings"),
      supabaseClient.rpc("get_subscription_tiers"),
    ]);

  if (error || !data || !data.valid) {
    window.location.href = "index.html";
    return;
  }

  adminData = data;
  if (Array.isArray(tiersData) && tiersData.length > 0) {
    subscriptionTiers = tiersData;
  }

  const validMaterialIds = new Set(
    (adminData.materials || []).map((m) => String(m.id)),
  );
  selectedMaterialIds.forEach((id) => {
    if (!validMaterialIds.has(String(id))) {
      selectedMaterialIds.delete(id);
    }
  });

  const validQuizIds = new Set(
    (adminData.quizzes || []).map((q) => String(q.id)),
  );
  selectedQuizIds.forEach((id) => {
    if (!validQuizIds.has(String(id))) {
      selectedQuizIds.delete(id);
    }
  });
  selectedPullQuizIds.forEach((id) => {
    if (!validQuizIds.has(String(id))) {
      selectedPullQuizIds.delete(id);
    }
  });

  const validTryoutQIds = new Set(
    (adminData.tryout_questions || []).map((q) => String(q.id)),
  );
  selectedTryoutQIds.forEach((id) => {
    if (!validTryoutQIds.has(String(id))) {
      selectedTryoutQIds.delete(id);
    }
  });

  renderAdminStudents();
  renderAdminSubjects();
  renderAdminMaterials();
  renderAdminQuizzes();
  renderAdminTryouts();
  renderDynamicTiers();
  renderAnnouncementStudentPicker();
  loadAdminAnnouncements();

  if (settingsData && typeof settingsData === "object") {
    const bcActiveEl = document.getElementById("bcActive");
    if (bcActiveEl && document.activeElement !== bcActiveEl) {
      bcActiveEl.value =
        settingsData.broadcast_active === "true" ? "true" : "false";
    }
    const bcTitleEl = document.getElementById("bcTitle");
    if (bcTitleEl && document.activeElement !== bcTitleEl) {
      bcTitleEl.value = settingsData.broadcast_title || "";
    }
    const bcMsgEl = document.getElementById("bcMessage");
    if (bcMsgEl && document.activeElement !== bcMsgEl) {
      bcMsgEl.value = settingsData.broadcast_message || "";
    }
    const bcWaEl = document.getElementById("bcWhatsapp");
    if (bcWaEl && document.activeElement !== bcWaEl) {
      bcWaEl.value = settingsData.admin_whatsapp || "";
    }
  }
}

// ==========================================
// 0. PENGUMUMAN MASSAL & PERSONAL (TARGETED)
// ==========================================
function getFilteredAnnouncementStudents() {
  const users = adminData.users || [];
  const keyword = (document.getElementById("annSearchStudent")?.value || "")
    .toLowerCase()
    .trim();
  const jenjang = document.getElementById("annFilterJenjang")?.value || "ALL";

  return users.filter((u) => {
    if (u.role && u.role !== "student") return false;
    if (jenjang !== "ALL" && u.jenjang !== jenjang) return false;
    if (keyword) {
      const hay = `${u.nama_siswa || ""} ${u.username || ""}`.toLowerCase();
      if (!hay.includes(keyword)) return false;
    }
    return true;
  });
}

function renderAnnouncementStudentPicker() {
  const listEl = document.getElementById("annStudentChecklist");
  const countEl = document.getElementById("annSelectedCount");
  const selectAllEl = document.getElementById("annSelectAllVisible");
  if (!listEl) return;

  const filtered = getFilteredAnnouncementStudents();
  const visibleIds = filtered.map((u) => String(u.id));

  if (countEl) {
    countEl.textContent = `${selectedAnnouncementUserIds.size} siswa dipilih`;
  }
  if (selectAllEl) {
    selectAllEl.checked =
      visibleIds.length > 0 &&
      visibleIds.every((id) => selectedAnnouncementUserIds.has(id));
  }

  if (filtered.length === 0) {
    listEl.innerHTML =
      '<p style="font-size:0.76rem;color:#64748B;text-align:center;padding:8px;">Tidak ada siswa yang sesuai.</p>';
    return;
  }

  listEl.innerHTML = filtered
    .map((u) => {
      const idStr = String(u.id);
      const checked = selectedAnnouncementUserIds.has(idStr);
      return `
        <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#FFFFFF;border:1px solid ${checked ? "#93C5FD" : "#E2E8F0"};border-radius:7px;padding:7px 9px;cursor:pointer;font-size:0.78rem;">
          <span style="display:flex;align-items:center;gap:8px;min-width:0;">
            <input
              type="checkbox"
              ${checked ? "checked" : ""}
              onchange="toggleAnnouncementStudent('${idStr}', this.checked)"
            />
            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
              <strong>${u.nama_siswa || u.username}</strong>
              <span style="color:#64748B;">(@${u.username})</span>
            </span>
          </span>
          <span style="font-size:0.65rem;font-weight:700;padding:2px 6px;border-radius:4px;background:#F1F5F9;color:#334155;flex-shrink:0;">
            ${u.jenjang || "-"} • ${(u.tier || "free").toUpperCase()}
          </span>
        </label>
      `;
    })
    .join("");
}

window.toggleAnnouncementStudent = (id, checked) => {
  const idStr = String(id);
  if (checked) selectedAnnouncementUserIds.add(idStr);
  else selectedAnnouncementUserIds.delete(idStr);
  renderAnnouncementStudentPicker();
};

async function loadAdminAnnouncements() {
  const container = document.getElementById("listAnnouncementsAdmin");
  if (!container) return;

  const { data, error } = await supabaseClient.rpc("admin_get_announcements", {
    p_username: adminUser,
    p_token: adminToken,
  });

  if (error || !data || data.status !== "success") {
    container.innerHTML =
      '<p style="font-size:0.78rem;color:#DC2626;text-align:center;">Gagal memuat riwayat pengumuman.</p>';
    return;
  }

  adminAnnouncements = data.items || [];
  if (adminAnnouncements.length === 0) {
    container.innerHTML =
      '<p style="font-size:0.78rem;color:#64748B;text-align:center;padding:8px;">Belum ada pengumuman yang dikirim.</p>';
    return;
  }

  container.innerHTML = adminAnnouncements
    .map((a) => {
      const targetBadge =
        a.target_type === "all"
          ? `<span style="background:#DBEAFE;color:#1D4ED8;font-size:0.65rem;font-weight:700;padding:2px 7px;border-radius:999px;">SEMUA SISWA</span>`
          : `<span style="background:#FEF3C7;color:#92400E;font-size:0.65rem;font-weight:700;padding:2px 7px;border-radius:999px;">${(a.target_user_ids || []).length} SISWA TERPILIH</span>`;
      const tgl = new Date(a.created_at).toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      return `
        <div style="border:1px solid #E2E8F0;border-radius:8px;padding:10px;background:#FFFFFF;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
            <div style="flex:1;">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                ${targetBadge}
                <span style="font-size:0.68rem;color:#64748B;">${tgl}</span>
              </div>
              <div style="font-weight:700;font-size:0.86rem;color:#0F172A;">${a.title}</div>
              <div style="font-size:0.78rem;color:#475569;margin-top:3px;line-height:1.4;white-space:pre-line;">${a.message}</div>
            </div>
            <button
              type="button"
              onclick="deleteAdminAnnouncement('${a.id}')"
              style="padding:4px 8px;border-radius:5px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;font-size:0.7rem;font-weight:600;cursor:pointer;flex-shrink:0;"
            >
              Hapus
            </button>
          </div>
        </div>
      `;
    })
    .join("");
}

window.deleteAdminAnnouncement = async (id) => {
  if (!confirm("Hapus pengumuman ini?")) return;
  await supabaseClient.rpc("admin_delete_announcement", {
    p_username: adminUser,
    p_token: adminToken,
    p_id: id,
  });
  loadAdminAnnouncements();
};

function getStudentPresenceInfo(u) {
  const rawTimestamp = u.last_seen_at || u.last_login_at;
  if (!rawTimestamp) {
    return {
      isOnline: false,
      label: "Belum pernah login",
      dotColor: "#94A3B8",
      textColor: "#64748B",
    };
  }

  const lastDate = new Date(rawTimestamp);
  const diffMins = Math.floor((Date.now() - lastDate.getTime()) / 60000);

  if (diffMins < 5) {
    return {
      isOnline: true,
      label: "Sedang Online",
      dotColor: "#10B981",
      textColor: "#059669",
    };
  }

  let relative = "";
  if (diffMins < 60) {
    relative = `${diffMins} menit lalu`;
  } else if (diffMins < 1440) {
    relative = `${Math.floor(diffMins / 60)} jam lalu`;
  } else {
    relative = `${Math.floor(diffMins / 1440)} hari lalu`;
  }

  const formattedDate = lastDate.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return {
    isOnline: false,
    label: `Terakhir aktif ${relative} (${formattedDate})`,
    dotColor: "#94A3B8",
    textColor: "#475569",
  };
}

function getStudentExpiryInfo(u) {
  if (!u.expired_at) {
    return {
      daysLeft: null,
      isExpired: false,
      isExpiringSoon: false,
      text: "-",
      badgeHtml: "",
    };
  }

  const expTime = new Date(u.expired_at).getTime();
  const diffDays = Math.ceil((expTime - Date.now()) / 86400000);
  const expText = new Date(u.expired_at).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  if (diffDays <= 0) {
    return {
      daysLeft: diffDays,
      isExpired: true,
      isExpiringSoon: false,
      text: expText,
      badgeHtml: `<span style="background:#FEE2E2;color:#991B1B;font-size:0.64rem;font-weight:700;padding:1px 6px;border-radius:4px;margin-left:4px;">EXPIRED</span>`,
    };
  }

  if (diffDays <= 7) {
    return {
      daysLeft: diffDays,
      isExpired: false,
      isExpiringSoon: true,
      text: expText,
      badgeHtml: `<span style="background:#FEF3C7;color:#92400E;font-size:0.64rem;font-weight:700;padding:1px 6px;border-radius:4px;margin-left:4px;">SISA ${diffDays} HARI</span>`,
    };
  }

  return {
    daysLeft: diffDays,
    isExpired: false,
    isExpiringSoon: false,
    text: expText,
    badgeHtml: `<span style="color:#059669;font-size:0.68rem;font-weight:600;margin-left:4px;">(${diffDays} hari lagi)</span>`,
  };
}

function buildStudentCardHtml(u) {
  const isOnlineNow = u.isActive && u.presence && u.presence.isOnline;

  let cardStateClass = "student-card-offline";
  if (!u.isActive) {
    cardStateClass = "student-card-inactive";
  } else if (isOnlineNow) {
    cardStateClass = "student-card-online";
  } else if (u.expiry.isExpiringSoon) {
    cardStateClass = "student-card-expiring";
  }

  const activeBadge = u.isActive
    ? `<span style="background:#DCFCE7;color:#166534;font-size:0.65rem;font-weight:700;padding:2px 6px;border-radius:4px;">AKTIF</span>`
    : `<span style="background:#FEE2E2;color:#991B1B;font-size:0.65rem;font-weight:700;padding:2px 6px;border-radius:4px;">NONAKTIF</span>`;

  const onlineBadge = isOnlineNow
    ? `<span style="display:inline-flex;align-items:center;gap:4px;background:#16A34A;color:#FFFFFF;font-size:0.63rem;font-weight:800;padding:2px 7px;border-radius:999px;letter-spacing:0.03em;">
         <span class="online-dot-pulse" style="width:6px;height:6px;border-radius:50%;background:#FFFFFF;display:inline-block;"></span>
         ONLINE
       </span>`
    : "";

  const toggleStyle = u.isActive
    ? "border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;"
    : "border:1px solid #A7F3D0;background:#ECFDF5;color:#059669;";
  const toggleLabel = u.isActive ? "Nonaktifkan" : "Aktifkan";
  const dividerColor = isOnlineNow ? "#BBF7D0" : "#F1F5F9";

  return `
    <div class="tryout-item ${cardStateClass}" style="flex-direction:column;align-items:stretch;gap:8px;border-radius:8px;padding:11px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
        <div>
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
            <strong style="font-size:0.88rem;color:#0F172A;">${u.nama_siswa || u.username}</strong>
            ${onlineBadge}
            ${activeBadge}
            <span class="badge badge-${u.tier}">${u.jenjang} • ${(u.tier || "free").toUpperCase()}</span>
          </div>
          <div style="font-size:0.73rem;color:#475569;margin-top:3px;">User: <strong>${u.username}</strong> | PIN Ortu: <strong>${u.parent_pin || "-"}</strong></div>
          <div style="font-size:0.71rem;color:#64748B;margin-top:2px;">
            Paket s.d.: <strong>${u.expiry.text}</strong>${u.expiry.badgeHtml}
          </div>
          <div style="display:inline-flex;align-items:center;gap:5px;margin-top:4px;font-size:0.71rem;font-weight:${isOnlineNow ? "700" : "600"};color:${isOnlineNow ? "#15803D" : u.presence.textColor};">
            <span class="${isOnlineNow ? "online-dot-pulse" : ""}" style="width:7px;height:7px;border-radius:50%;background:${isOnlineNow ? "#16A34A" : u.presence.dotColor};display:inline-block;"></span>
            ${u.presence.label}
          </div>
        </div>
      </div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;border-top:1px solid ${dividerColor};padding-top:8px;">
        <button type="button" onclick="extendStudentExpiry('${u.id}', '${u.username}', 30)"
          style="padding:5px 8px;border-radius:6px;border:1px solid #BFDBFE;background:#EFF6FF;color:#1D4ED8;font-size:0.71rem;font-weight:700;cursor:pointer;">
          +30 Hr
        </button>
        <button type="button" onclick="extendStudentExpiry('${u.id}', '${u.username}', 90)"
          style="padding:5px 8px;border-radius:6px;border:1px solid #BFDBFE;background:#EFF6FF;color:#1D4ED8;font-size:0.71rem;font-weight:700;cursor:pointer;">
          +90 Hr
        </button>
        <button type="button" onclick="toggleStudentActive('${u.id}', ${!u.isActive})"
          style="padding:5px 8px;border-radius:6px;${toggleStyle}font-size:0.71rem;font-weight:700;cursor:pointer;">
          ${toggleLabel}
        </button>
        <button type="button" onclick="toggleReset('${u.id}', ${!u.allow_device_reset})" 
          style="flex:1;padding:5px 7px;border-radius:6px;border:1px solid ${u.allow_device_reset ? "#A7F3D0" : "#CBD5E1"};font-size:0.71rem;font-weight:600;cursor:pointer;
          background:${u.allow_device_reset ? "#ECFDF5" : "#F8FAFC"};color:${u.allow_device_reset ? "#059669" : "#334155"};">
          ${u.allow_device_reset ? "Izin HP Aktif" : "Ganti HP"}
        </button>
        <button type="button" onclick="editStudent('${u.id}')" style="padding:5px 9px;border-radius:6px;border:1px solid #CBD5E1;background:white;color:#0F172A;font-size:0.71rem;font-weight:600;cursor:pointer;">Edit</button>
        <button type="button" onclick="deleteStudent('${u.id}', '${u.username}')" style="padding:5px 9px;border-radius:6px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;font-size:0.71rem;font-weight:600;cursor:pointer;">Hapus</button>
      </div>
    </div>
  `;
}

// 1. MANAJEMEN SISWA
function renderAdminStudents() {
  const list = document.getElementById("listStudentsAdmin");
  const users = adminData.users || [];

  const keyword = (
    document.getElementById("searchStudentInput")?.value || ""
  ).toLowerCase();
  const jenjangFilter =
    document.getElementById("filterStudentJenjang")?.value || "ALL";
  const tierFilter =
    document.getElementById("filterStudentTier")?.value || "ALL";
  const statusFilter =
    document.getElementById("filterStudentStatus")?.value || "ALL";

  let onlineCount = 0;
  let activeCount = 0;
  let expiringCount = 0;
  let nonaktifOrExpCount = 0;

  const enriched = users.map((u) => {
    const isActive = u.is_active !== false;
    const presence = getStudentPresenceInfo(u);
    const expiry = getStudentExpiryInfo(u);

    if (presence.isOnline && isActive) onlineCount++;
    if (isActive && !expiry.isExpired) activeCount++;
    if (isActive && expiry.isExpiringSoon) expiringCount++;
    if (!isActive || expiry.isExpired) nonaktifOrExpCount++;

    return { ...u, isActive, presence, expiry };
  });

  document.getElementById("statTotalSiswa").textContent = users.length;
  document.getElementById("statOnlineSiswa").textContent = onlineCount;
  document.getElementById("statAktifSiswa").textContent = activeCount;
  document.getElementById("statExpiringSiswa").textContent = expiringCount;
  document.getElementById("statNonaktifSiswa").textContent = nonaktifOrExpCount;

  const filtered = enriched.filter((u) => {
    const matchText =
      (u.username || "").toLowerCase().includes(keyword) ||
      (u.nama_siswa || "").toLowerCase().includes(keyword);
    if (!matchText) return false;
    if (jenjangFilter !== "ALL" && u.jenjang !== jenjangFilter) return false;
    if (
      tierFilter !== "ALL" &&
      (u.tier || "").toLowerCase() !== tierFilter.toLowerCase()
    )
      return false;
    if (statusFilter === "ONLINE") return u.presence.isOnline && u.isActive;
    if (statusFilter === "ACTIVE") return u.isActive && !u.expiry.isExpired;
    if (statusFilter === "EXPIRING")
      return u.isActive && u.expiry.isExpiringSoon;
    if (statusFilter === "EXPIRED") return u.expiry.isExpired;
    if (statusFilter === "INACTIVE") return !u.isActive;
    return true;
  });

  if (filtered.length === 0) {
    list.innerHTML =
      '<p style="text-align:center;color:#64748B;font-size:0.84rem;padding:12px;">Tidak ada data siswa yang sesuai filter.</p>';
    return;
  }

  // Susun urutan kelompok paket secara dinamis dari level tertinggi ke terendah
  const sortedTiers = [...subscriptionTiers].sort(
    (a, b) => (b.level || 0) - (a.level || 0),
  );
  const tierOrder = sortedTiers.map((t) => {
    let badgeStyle =
      "background:#F1F5F9;color:#334155;border:1px solid #CBD5E1;";
    if (t.slug === "premium" || t.level >= 3) {
      badgeStyle = "background:#EDE9FE;color:#5B21B6;border:1px solid #DDD6FE;";
    } else if (t.slug === "basic" || t.level === 2) {
      badgeStyle = "background:#DBEAFE;color:#1E40AF;border:1px solid #BFDBFE;";
    }
    return {
      key: t.slug.toLowerCase(),
      label: t.nama_label.toUpperCase(),
      badgeStyle,
    };
  });

  const knownTierKeys = new Set(tierOrder.map((t) => t.key));
  const groupedSections = [];

  JENJANG_LIST.forEach((jenjang) => {
    const jenjangUsers = filtered.filter((u) => u.jenjang === jenjang);
    if (jenjangUsers.length === 0) return;

    const summaryParts = tierOrder
      .map((t) => {
        const cnt = jenjangUsers.filter(
          (x) => (x.tier || "free").toLowerCase() === t.key,
        ).length;
        return cnt > 0 ? `${cnt} ${t.label}` : "";
      })
      .filter(Boolean)
      .join(" • ");

    const tierGroupsHtml = tierOrder
      .map((t) => {
        const tierUsers = jenjangUsers
          .filter((u) => (u.tier || "free").toLowerCase() === t.key)
          .sort((a, b) => {
            const aOnline = a.isActive && a.presence.isOnline ? 1 : 0;
            const bOnline = b.isActive && b.presence.isOnline ? 1 : 0;
            if (aOnline !== bOnline) return bOnline - aOnline;
            return (a.nama_siswa || a.username || "").localeCompare(
              b.nama_siswa || b.username || "",
              "id",
            );
          });
        if (tierUsers.length === 0) return "";

        return `
          <details open style="background:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;padding:8px 10px;">
            <summary style="cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;">
              <span style="${t.badgeStyle}font-size:0.7rem;font-weight:700;padding:2px 8px;border-radius:5px;">
                Paket ${escapeHtmlBulk(t.label)}
              </span>
              <span style="font-size:0.72rem;font-weight:700;color:#475569;">
                ${tierUsers.length} Siswa
              </span>
            </summary>
            <div style="margin-top:8px;display:flex;flex-direction:column;gap:7px;">
              ${tierUsers.map(buildStudentCardHtml).join("")}
            </div>
          </details>
        `;
      })
      .filter(Boolean)
      .join("");

    const unknownTierUsers = jenjangUsers.filter(
      (u) => !knownTierKeys.has((u.tier || "free").toLowerCase()),
    );
    const unknownHtml =
      unknownTierUsers.length > 0
        ? `
          <details open style="background:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;padding:8px 10px;">
            <summary style="cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;">
              <span style="background:#F1F5F9;color:#334155;border:1px solid #CBD5E1;font-size:0.7rem;font-weight:700;padding:2px 8px;border-radius:5px;">
                Paket Lainnya
              </span>
              <span style="font-size:0.72rem;font-weight:700;color:#475569;">
                ${unknownTierUsers.length} Siswa
              </span>
            </summary>
            <div style="margin-top:8px;display:flex;flex-direction:column;gap:7px;">
              ${unknownTierUsers.map(buildStudentCardHtml).join("")}
            </div>
          </details>
        `
        : "";

    groupedSections.push(`
      <details open style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:10px 12px;">
        <summary style="cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span style="background:#0F172A;color:#FFFFFF;font-size:0.72rem;font-weight:800;padding:3px 8px;border-radius:5px;">
              JENJANG ${jenjang}
            </span>
            <span style="font-size:0.74rem;color:#475569;font-weight:600;">
              (${summaryParts})
            </span>
          </div>
          <span style="background:#E2E8F0;color:#0F172A;font-size:0.71rem;font-weight:700;padding:2px 8px;border-radius:999px;">
            ${jenjangUsers.length} Total
          </span>
        </summary>
        <div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;">
          ${tierGroupsHtml}
          ${unknownHtml}
        </div>
      </details>
    `);
  });

  const otherUsers = filtered.filter((u) => !JENJANG_LIST.includes(u.jenjang));
  if (otherUsers.length > 0) {
    groupedSections.push(otherUsers.map(buildStudentCardHtml).join(""));
  }

  list.innerHTML = groupedSections.join("");
}

window.extendStudentExpiry = async (studentId, username, days) => {
  if (
    !confirm(`Perpanjang masa aktif akun "${username}" selama +${days} hari?`)
  )
    return;

  const { data, error } = await supabaseClient.rpc(
    "admin_extend_student_expiry",
    {
      p_username: adminUser,
      p_token: adminToken,
      p_student_id: studentId,
      p_tambah_hari: days,
    },
  );

  if (error || (data && data.status === "error")) {
    alert(
      "Gagal memperpanjang masa aktif: " + (data?.message || error?.message),
    );
    return;
  }

  loadAdminData();
};

window.toggleStudentActive = async (studentId, nextActive) => {
  const msg = nextActive
    ? "Aktifkan kembali akun siswa ini agar dapat login?"
    : "Nonaktifkan akun siswa ini? Siswa akan langsung keluar dan tidak bisa login sampai diaktifkan kembali.";
  if (!confirm(msg)) return;

  const { data, error } = await supabaseClient.rpc(
    "admin_toggle_student_status",
    {
      p_username: adminUser,
      p_token: adminToken,
      p_student_id: studentId,
      p_is_active: nextActive,
    },
  );

  if (error || (data && data.status === "error")) {
    alert("Gagal mengubah status akun: " + (data?.message || error?.message));
    return;
  }

  loadAdminData();
};

window.editStudent = (id) => {
  const u = adminData.users.find((x) => x.id === id);
  if (!u) return;
  document.getElementById("stuId").value = u.id;
  document.getElementById("stuUsername").value = u.username;
  document.getElementById("stuUsername").disabled = true;
  document.getElementById("stuPassword").value = "";
  document.getElementById("stuPassword").required = false;
  document.getElementById("stuPassword").placeholder =
    "Kosongkan jika tidak ubah password";
  document.getElementById("stuParentPin").value = u.parent_pin || "";
  document.getElementById("stuJenjang").value = u.jenjang;
  document.getElementById("stuTier").value = u.tier;
  document.getElementById("stuDays").value = "";
  document.getElementById("stuDaysLabel").textContent =
    "Atur Ulang Hari (Kosong=Tetap)";
  document.getElementById("stuIsActive").value =
    u.is_active === false ? "false" : "true";

  document.getElementById("formStudentTitle").textContent =
    `Edit Akun: ${u.username}`;
  document.getElementById("btnResetStudentForm").style.display = "inline";
  window.scrollTo({ top: 0, behavior: "smooth" });
};

function resetStudentForm() {
  document.getElementById("formStudent").reset();
  document.getElementById("stuId").value = "";
  document.getElementById("stuUsername").disabled = false;
  document.getElementById("stuPassword").required = true;
  document.getElementById("stuPassword").placeholder = "Min. 6 karakter";
  document.getElementById("stuDays").value = 90;
  document.getElementById("stuDaysLabel").textContent = "Masa Aktif (Hari)";
  document.getElementById("stuIsActive").value = "true";
  document.getElementById("formStudentTitle").textContent =
    "Daftarkan Siswa Baru";
  document.getElementById("btnResetStudentForm").style.display = "none";
}

window.deleteStudent = async (id, uname) => {
  if (
    !confirm(
      `Yakin ingin menghapus akun siswa "${uname}" beserta seluruh riwayat belajarnya?`,
    )
  )
    return;
  await supabaseClient.rpc("admin_delete_student", {
    p_admin_user: adminUser,
    p_admin_token: adminToken,
    p_student_id: id,
  });
  loadAdminData();
};

window.toggleReset = async (studentId, allow) => {
  await supabaseClient.rpc("admin_toggle_device_reset", {
    p_username: adminUser,
    p_token: adminToken,
    p_student_id: studentId,
    p_allow: allow,
  });
  loadAdminData();
};

// 2. MANAJEMEN MATA PELAJARAN
function renderAdminSubjects() {
  const list = document.getElementById("listSubjectsAdmin");
  const select = document.getElementById("matSubjectId");
  const filterMatSubSelect = document.getElementById("filterMaterialSubject");
  const filterQuizSubSelect = document.getElementById("filterQuizSubject");

  const prevMatSubVal = select.value;
  const prevFilterSubVal = filterMatSubSelect
    ? filterMatSubSelect.value
    : "ALL";
  const prevQuizSubVal = filterQuizSubSelect
    ? filterQuizSubSelect.value
    : "ALL";

  list.innerHTML = "";
  select.innerHTML = "";
  if (filterMatSubSelect) {
    filterMatSubSelect.innerHTML =
      '<option value="ALL">Semua Mata Pelajaran</option>';
  }
  if (filterQuizSubSelect) {
    filterQuizSubSelect.innerHTML =
      '<option value="ALL">Semua Mata Pelajaran</option>';
  }

  (adminData.subjects || []).forEach((s) => {
    select.innerHTML += `<option value="${s.id}">${s.nama_mapel} (${s.jenjang})</option>`;
    if (filterMatSubSelect) {
      filterMatSubSelect.innerHTML += `<option value="${s.id}">${s.nama_mapel} (${s.jenjang})</option>`;
    }
    if (filterQuizSubSelect) {
      filterQuizSubSelect.innerHTML += `<option value="${s.id}">${s.nama_mapel} (${s.jenjang})</option>`;
    }
    list.innerHTML += `
      <div class="tryout-item" style="border:1px solid #E2E8F0;border-radius:8px;padding:12px;">
        <div>
          <strong style="color:#0F172A;font-size:0.88rem;">${s.nama_mapel}</strong>
          <span style="font-size:0.74rem;color:#64748B;">(${s.kode_mapel})</span>
          <div style="font-size:0.72rem;color:#64748B;margin-top:2px;">Jenjang: ${s.jenjang}</div>
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" onclick="editSubject('${s.id}')" style="padding:5px 9px;border-radius:6px;border:1px solid #CBD5E1;background:white;color:#0F172A;font-size:0.73rem;font-weight:600;cursor:pointer;">Edit</button>
          <button type="button" onclick="deleteSubject('${s.id}')" style="padding:5px 9px;border-radius:6px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;font-size:0.73rem;font-weight:600;cursor:pointer;">Hapus</button>
        </div>
      </div>
    `;
  });

  if (
    prevMatSubVal &&
    (adminData.subjects || []).some(
      (s) => String(s.id) === String(prevMatSubVal),
    )
  ) {
    select.value = prevMatSubVal;
  }

  if (
    filterMatSubSelect &&
    (prevFilterSubVal === "ALL" ||
      (adminData.subjects || []).some(
        (s) => String(s.id) === String(prevFilterSubVal),
      ))
  ) {
    filterMatSubSelect.value = prevFilterSubVal;
  }

  if (
    filterQuizSubSelect &&
    (prevQuizSubVal === "ALL" ||
      (adminData.subjects || []).some(
        (s) => String(s.id) === String(prevQuizSubVal),
      ))
  ) {
    filterQuizSubSelect.value = prevQuizSubVal;
  }
}

window.editSubject = (id) => {
  const s = adminData.subjects.find((x) => x.id === id);
  if (!s) return;
  document.getElementById("subId").value = s.id;
  document.getElementById("subKode").value = s.kode_mapel;
  document.getElementById("subNama").value = s.nama_mapel;
  document.getElementById("subJenjang").value = s.jenjang;
  document.getElementById("subIkon").value = s.ikon || "MAPEL";
  document.getElementById("btnResetSubForm").style.display = "inline";
  window.scrollTo({ top: 0, behavior: "smooth" });
};

window.deleteSubject = async (id) => {
  if (!confirm("Hapus mata pelajaran ini beserta seluruh materinya?")) return;
  await supabaseClient.rpc("admin_delete_subject", {
    p_username: adminUser,
    p_token: adminToken,
    p_id: id,
  });
  loadAdminData();
};

// 3. MANAJEMEN MATERI MULTIMEDIA
function getFilteredMaterials() {
  const materials = adminData.materials || [];
  const jenjangFilter =
    document.getElementById("filterMaterialJenjang")?.value || "ALL";
  const subjectFilter =
    document.getElementById("filterMaterialSubject")?.value || "ALL";
  const keyword = (document.getElementById("searchMaterialInput")?.value || "")
    .toLowerCase()
    .trim();

  return materials.filter((m) => {
    if (jenjangFilter !== "ALL" && m.jenjang !== jenjangFilter) return false;
    if (
      subjectFilter !== "ALL" &&
      String(m.subject_id) !== String(subjectFilter)
    )
      return false;
    if (keyword) {
      const hay =
        `${m.judul || ""} ${m.bab || ""} ${m.ringkasan || ""}`.toLowerCase();
      if (!hay.includes(keyword)) return false;
    }
    return true;
  });
}

function updateMaterialBulkToolbar(filteredList = null) {
  const visibleMaterials = filteredList || getFilteredMaterials();
  const visibleIds = visibleMaterials.map((m) => String(m.id));
  const selectedCount = selectedMaterialIds.size;

  const bulkBar = document.getElementById("bulkMaterialActions");
  const countBadge = document.getElementById("selectedMaterialCountBadge");
  const bulkDeleteBtn = document.getElementById("btnBulkDeleteMaterials");
  const selectAllChk = document.getElementById("chkSelectAllMaterials");

  if (bulkBar) {
    bulkBar.style.display = selectedCount > 0 ? "inline-flex" : "none";
  }
  if (countBadge) {
    countBadge.textContent = `${selectedCount} dipilih`;
  }
  if (bulkDeleteBtn) {
    bulkDeleteBtn.textContent = `Hapus Terpilih (${selectedCount})`;
  }
  if (selectAllChk) {
    selectAllChk.checked =
      visibleIds.length > 0 &&
      visibleIds.every((id) => selectedMaterialIds.has(id));
  }
}

function buildMaterialCardHtml(m) {
  const idStr = String(m.id);
  const isChecked = selectedMaterialIds.has(idStr);
  const isHtmlDoc = m.pdf_path && /\.html?$/i.test(m.pdf_path);
  const videos = parseMaterialVideos(m.video_url);
  const mediaTags = [
    m.pdf_path ? (isHtmlDoc ? "Materi Interaktif" : "PDF") : "",
    videos.length > 0 ? `${videos.length} Video` : "",
    m.audio_path ? "Audio" : "",
  ]
    .filter(Boolean)
    .join(" • ");

  const cardBg = isChecked ? "#FEF2F2" : "#FFFFFF";
  const borderCol = isChecked ? "#FCA5A5" : "#E2E8F0";

  return `
    <div style="border:1px solid ${borderCol};background:${cardBg};border-radius:7px;padding:9px 10px;display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
      <div style="display:flex;align-items:flex-start;gap:8px;flex:1;min-width:0;">
        <input
          type="checkbox"
          class="mat-item-checkbox"
          data-mat-id="${idStr}"
          ${isChecked ? "checked" : ""}
          onchange="toggleSelectMaterial('${idStr}', this.checked)"
          style="margin-top:3px;cursor:pointer;flex-shrink:0;"
        />
        <div style="flex:1;min-width:0;">
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
            <span style="font-size:0.71rem;font-weight:700;color:#475569;">${m.bab}</span>
          </div>
          <div style="font-weight:700;font-size:0.84rem;color:#0F172A;margin-top:3px;line-height:1.35;">${m.judul}</div>
          ${mediaTags ? `<div style="font-size:0.69rem;color:#64748B;margin-top:2px;">${mediaTags}</div>` : ""}
        </div>
      </div>
      <div style="display:flex;gap:5px;flex-shrink:0;">
        <button type="button" onclick="editMaterial('${idStr}')" style="padding:4px 8px;border-radius:5px;border:1px solid #CBD5E1;background:white;color:#0F172A;font-size:0.71rem;font-weight:600;cursor:pointer;">Edit</button>
        <button type="button" onclick="deleteMaterial('${idStr}')" style="padding:4px 8px;border-radius:5px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;font-size:0.71rem;font-weight:600;cursor:pointer;">Hapus</button>
      </div>
    </div>
  `;
}

function renderQuizTargetMaterialOptions(preserveSelectedId = null) {
  const quizMatSelect = document.getElementById("quizMaterialId");
  const jenjangContainer = document.getElementById("chipQuizTargetJenjang");
  const subjectContainer = document.getElementById("chipQuizTargetSubject");
  if (!quizMatSelect) return;

  const allMaterials = adminData.materials || [];
  const subjects = adminData.subjects || [];
  const targetVal = preserveSelectedId ?? quizMatSelect.value;

  if (jenjangContainer) {
    const jenjangOptions = ["ALL", ...JENJANG_LIST];
    jenjangContainer.innerHTML = jenjangOptions
      .map((j) => {
        const label = j === "ALL" ? "Semua Jenjang" : j;
        const activeClass = quizTargetJenjangFilter === j ? "active" : "";
        return `<button type="button" class="chip-btn ${activeClass}" onclick="setQuizTargetJenjang('${j}')">${label}</button>`;
      })
      .join("");
  }

  if (subjectContainer) {
    const filteredSubjects = subjects.filter(
      (s) =>
        quizTargetJenjangFilter === "ALL" ||
        s.jenjang === "ALL" ||
        s.jenjang === quizTargetJenjangFilter,
    );
    if (
      quizTargetSubjectFilter !== "ALL" &&
      !filteredSubjects.some(
        (s) => String(s.id) === String(quizTargetSubjectFilter),
      )
    ) {
      quizTargetSubjectFilter = "ALL";
    }

    subjectContainer.innerHTML =
      `<button type="button" class="chip-btn ${quizTargetSubjectFilter === "ALL" ? "active" : ""}" onclick="setQuizTargetSubject('ALL')">Semua Mapel</button>` +
      filteredSubjects
        .map((s) => {
          const activeClass =
            String(quizTargetSubjectFilter) === String(s.id) ? "active" : "";
          return `<button type="button" class="chip-btn ${activeClass}" onclick="setQuizTargetSubject('${s.id}')">${s.kode_mapel || s.nama_mapel} • ${s.nama_mapel}</button>`;
        })
        .join("");
  }

  const filteredMats = allMaterials.filter((m) => {
    if (
      quizTargetJenjangFilter !== "ALL" &&
      m.jenjang !== quizTargetJenjangFilter
    )
      return false;
    if (
      quizTargetSubjectFilter !== "ALL" &&
      String(m.subject_id) !== String(quizTargetSubjectFilter)
    )
      return false;
    return true;
  });

  if (filteredMats.length === 0) {
    quizMatSelect.innerHTML =
      '<option value="">-- Tidak ada materi sesuai filter chip --</option>';
    return;
  }

  quizMatSelect.innerHTML = filteredMats
    .map(
      (m) =>
        `<option value="${m.id}">[${m.jenjang}] ${m.bab} - ${m.judul}</option>`,
    )
    .join("");

  if (
    targetVal &&
    filteredMats.some((m) => String(m.id) === String(targetVal))
  ) {
    quizMatSelect.value = targetVal;
  }
}

window.setQuizTargetJenjang = (jenjang) => {
  quizTargetJenjangFilter = jenjang;
  renderQuizTargetMaterialOptions();
};

window.setQuizTargetSubject = (subjectId) => {
  quizTargetSubjectFilter = subjectId;
  renderQuizTargetMaterialOptions();
};

function syncQuizNavButtons() {
  const structVal = document.getElementById("quizStructure")?.value || "single";
  document.querySelectorAll("#navQuizStructure .nav-seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.value === structVal);
  });

  const typeVal = document.getElementById("quizType")?.value || "single_choice";
  document.querySelectorAll("#navQuizType .nav-seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.value === typeVal);
  });
}

function renderAdminMaterials() {
  const list = document.getElementById("listMaterialsAdmin");
  const allMaterials = adminData.materials || [];
  const subjects = adminData.subjects || [];

  renderQuizTargetMaterialOptions();

  if (allMaterials.length === 0) {
    list.innerHTML =
      '<p style="text-align:center;color:#64748B;font-size:0.84rem;padding:12px;">Belum ada materi yang dibuat.</p>';
    updateMaterialBulkToolbar([]);
    return;
  }

  const filtered = getFilteredMaterials();
  updateMaterialBulkToolbar(filtered);

  if (filtered.length === 0) {
    list.innerHTML =
      '<p style="text-align:center;color:#64748B;font-size:0.84rem;padding:12px;">Tidak ada materi yang cocok dengan filter / pencarian.</p>';
    return;
  }

  const existingJenjangs = Array.from(
    new Set(filtered.map((m) => m.jenjang || "Lainnya")),
  );
  const orderedJenjangs = [
    ...JENJANG_LIST.filter((j) => existingJenjangs.includes(j)),
    ...existingJenjangs.filter((j) => !JENJANG_LIST.includes(j)),
  ];

  const jenjangSectionsHtml = orderedJenjangs
    .map((jenjang) => {
      const jenjangMaterials = filtered.filter(
        (m) => (m.jenjang || "Lainnya") === jenjang,
      );
      if (jenjangMaterials.length === 0) return "";

      const jenjangIds = jenjangMaterials.map((m) => String(m.id));
      const allJenjangSelected =
        jenjangIds.length > 0 &&
        jenjangIds.every((id) => selectedMaterialIds.has(id));

      const subjectGroups = [];
      const seenSubjectIds = new Set();

      subjects.forEach((sub) => {
        const subMats = jenjangMaterials.filter(
          (m) => String(m.subject_id) === String(sub.id),
        );
        if (subMats.length > 0) {
          seenSubjectIds.add(String(sub.id));
          subjectGroups.push({
            key: `${jenjang}_${sub.id}`,
            label: sub.nama_mapel,
            kode: sub.kode_mapel,
            items: subMats,
          });
        }
      });

      const orphanMats = jenjangMaterials.filter(
        (m) => !seenSubjectIds.has(String(m.subject_id)),
      );
      if (orphanMats.length > 0) {
        subjectGroups.push({
          key: `${jenjang}_other`,
          label: "Mata Pelajaran Lainnya",
          kode: "UMUM",
          items: orphanMats,
        });
      }

      const subjectHtml = subjectGroups
        .map((grp) => {
          const sortedItems = [...grp.items].sort((a, b) =>
            `${a.bab || ""} ${a.judul || ""}`.localeCompare(
              `${b.bab || ""} ${b.judul || ""}`,
              "id",
              { numeric: true, sensitivity: "base" },
            ),
          );

          const grpIds = sortedItems.map((m) => String(m.id));
          const allGrpSelected =
            grpIds.length > 0 &&
            grpIds.every((id) => selectedMaterialIds.has(id));

          return `
            <details open style="background:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;padding:8px 10px;">
              <summary style="cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <input
                    type="checkbox"
                    ${allGrpSelected ? "checked" : ""}
                    onclick="event.stopPropagation()"
                    onchange="toggleSelectMaterialGroup(${JSON.stringify(grpIds).replace(/"/g, "&quot;")}, this.checked)"
                    title="Pilih semua materi pada mapel ${grp.label}"
                    style="cursor:pointer;"
                  />
                  <span style="background:#EFF6FF;color:#1D4ED8;border:1px solid #BFDBFE;font-size:0.66rem;font-weight:700;padding:1px 6px;border-radius:4px;">
                    ${grp.kode}
                  </span>
                  <strong style="font-size:0.82rem;color:#0F172A;">${grp.label}</strong>
                </div>
                <span style="font-size:0.7rem;font-weight:700;color:#475569;background:#F1F5F9;padding:2px 8px;border-radius:999px;">
                  ${sortedItems.length} Materi
                </span>
              </summary>
              <div style="margin-top:8px;display:flex;flex-direction:column;gap:6px;">
                ${sortedItems.map(buildMaterialCardHtml).join("")}
              </div>
            </details>
          `;
        })
        .join("");

      return `
        <details open style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:10px 12px;">
          <summary style="cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div style="display:flex;align-items:center;gap:7px;">
              <input
                type="checkbox"
                ${allJenjangSelected ? "checked" : ""}
                onclick="event.stopPropagation()"
                onchange="toggleSelectMaterialGroup(${JSON.stringify(jenjangIds).replace(/"/g, "&quot;")}, this.checked)"
                title="Pilih semua materi Jenjang ${jenjang}"
                style="cursor:pointer;"
              />
              <span style="background:#0F172A;color:#FFFFFF;font-size:0.72rem;font-weight:800;padding:3px 8px;border-radius:5px;">
                JENJANG ${jenjang}
              </span>
              <span style="font-size:0.74rem;color:#475569;font-weight:600;">
                ${subjectGroups.length} Mapel
              </span>
            </div>
            <span style="background:#E2E8F0;color:#0F172A;font-size:0.71rem;font-weight:700;padding:2px 8px;border-radius:999px;">
              ${jenjangMaterials.length} Total
            </span>
          </summary>
          <div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;">
            ${subjectHtml}
          </div>
        </details>
      `;
    })
    .filter(Boolean);

  list.innerHTML = jenjangSectionsHtml.join("");
}

window.toggleSelectMaterial = (id, checked) => {
  const idStr = String(id);
  if (checked) selectedMaterialIds.add(idStr);
  else selectedMaterialIds.delete(idStr);
  renderAdminMaterials();
};

window.toggleSelectMaterialGroup = (ids, checked) => {
  (ids || []).forEach((id) => {
    const idStr = String(id);
    if (checked) selectedMaterialIds.add(idStr);
    else selectedMaterialIds.delete(idStr);
  });
  renderAdminMaterials();
};

window.editMaterial = (id) => {
  const m = adminData.materials.find((x) => String(x.id) === String(id));
  if (!m) return;
  document.getElementById("matId").value = m.id;
  document.getElementById("matSubjectId").value = m.subject_id;
  document.getElementById("matJenjang").value = m.jenjang;
  document.getElementById("matBab").value = m.bab;
  document.getElementById("matJudul").value = m.judul;
  document.getElementById("matRingkasan").value = m.ringkasan || "";
  document.getElementById("matKonten").value = m.konten_teks || "";

  const vidContainer = document.getElementById("matVideoListContainer");
  vidContainer.innerHTML = "";
  const savedVideos = parseMaterialVideos(m.video_url);
  if (savedVideos.length > 0) {
    savedVideos.forEach((v) => addMaterialVideoRow(v));
  } else {
    addMaterialVideoRow();
  }

  document.getElementById("matExistingPdf").value = m.pdf_path || "";
  const isHtmlSaved = m.pdf_path && /\.html?$/i.test(m.pdf_path);
  document.getElementById("pdfStatusText").textContent = m.pdf_path
    ? `File ${isHtmlSaved ? "Materi Interaktif" : "PDF"} tersimpan (upload baru untuk mengganti)`
    : "";

  document.getElementById("matExistingAudio").value = m.audio_path || "";
  document.getElementById("audioStatusText").textContent = m.audio_path
    ? "File Audio tersimpan"
    : "";
  document.getElementById("btnResetMatForm").style.display = "inline";
  window.scrollTo({ top: 0, behavior: "smooth" });
};

window.deleteMaterial = async (id) => {
  if (!confirm("Hapus materi ini?")) return;
  await supabaseClient.rpc("admin_delete_material", {
    p_username: adminUser,
    p_token: adminToken,
    p_id: id,
  });
  selectedMaterialIds.delete(String(id));
  loadAdminData();
};

// 4. MANAJEMEN SOAL EVALUASI BAB
function getFilteredQuizzesForBulk() {
  const materials = adminData.materials || [];
  const quizzes = adminData.quizzes || [];
  const jenjangFilter =
    document.getElementById("filterQuizJenjang")?.value || "ALL";
  const subjectFilter =
    document.getElementById("filterQuizSubject")?.value || "ALL";
  const selectedMatFilter =
    document.getElementById("filterQuizMaterial")?.value || "ALL";
  const keyword = (document.getElementById("searchQuizInput")?.value || "")
    .toLowerCase()
    .trim();

  const matMap = new Map(materials.map((m) => [String(m.id), m]));

  return quizzes.filter((q) => {
    const mat = matMap.get(String(q.material_id));
    if (!mat) return false;
    if (jenjangFilter !== "ALL" && mat.jenjang !== jenjangFilter) return false;
    if (
      subjectFilter !== "ALL" &&
      String(mat.subject_id) !== String(subjectFilter)
    )
      return false;
    if (
      selectedMatFilter !== "ALL" &&
      String(mat.id) !== String(selectedMatFilter)
    )
      return false;
    if (keyword) {
      const hay =
        `${q.pertanyaan || ""} ${mat.bab || ""} ${mat.judul || ""}`.toLowerCase();
      if (!hay.includes(keyword)) return false;
    }
    return true;
  });
}

function updateQuizBulkToolbar(visibleQuizzes = null) {
  const list = visibleQuizzes || getFilteredQuizzesForBulk();
  const visibleIds = list.map((q) => String(q.id));
  const selectedCount = selectedQuizIds.size;

  const bulkBar = document.getElementById("bulkQuizActions");
  const countBadge = document.getElementById("selectedQuizCountBadge");
  const bulkDeleteBtn = document.getElementById("btnBulkDeleteQuizzes");
  const selectAllChk = document.getElementById("chkSelectAllQuizzes");

  if (bulkBar) {
    bulkBar.style.display = selectedCount > 0 ? "inline-flex" : "none";
  }
  if (countBadge) {
    countBadge.textContent = `${selectedCount} dipilih`;
  }
  if (bulkDeleteBtn) {
    bulkDeleteBtn.textContent = `Hapus Terpilih (${selectedCount})`;
  }
  if (selectAllChk) {
    selectAllChk.checked =
      visibleIds.length > 0 &&
      visibleIds.every((id) => selectedQuizIds.has(id));
  }
}

window.toggleSelectQuiz = (id, checked) => {
  const idStr = String(id);
  if (checked) selectedQuizIds.add(idStr);
  else selectedQuizIds.delete(idStr);
  renderAdminQuizzes();
};

window.toggleSelectQuizGroup = (ids, checked) => {
  (ids || []).forEach((id) => {
    const idStr = String(id);
    if (checked) selectedQuizIds.add(idStr);
    else selectedQuizIds.delete(idStr);
  });
  renderAdminQuizzes();
};

window.setFilterQuizJenjang = (jenjang) => {
  const sel = document.getElementById("filterQuizJenjang");
  if (sel) sel.value = jenjang;
  renderAdminQuizzes();
};

window.setFilterQuizSubject = (subjectId) => {
  const sel = document.getElementById("filterQuizSubject");
  if (sel) sel.value = subjectId;
  renderAdminQuizzes();
};

function renderAdminQuizzes() {
  const groupSelect = document.getElementById("quizExistingGroup");
  groupSelect.innerHTML =
    '<option value="NEW">+ Buat Stimulus Bacaan Baru</option>';
  (adminData.groups || []).forEach((g) => {
    groupSelect.innerHTML += `<option value="${g.id}">Grup: ${g.judul_stimulus}</option>`;
  });

  const materials = adminData.materials || [];
  const subjects = adminData.subjects || [];
  const quizzes = adminData.quizzes || [];

  const jenjangFilter =
    document.getElementById("filterQuizJenjang")?.value || "ALL";
  const subjectFilter =
    document.getElementById("filterQuizSubject")?.value || "ALL";
  const filterMatSelect = document.getElementById("filterQuizMaterial");
  const prevFilterMatVal = filterMatSelect ? filterMatSelect.value : "ALL";
  const keyword = (document.getElementById("searchQuizInput")?.value || "")
    .toLowerCase()
    .trim();

  const chipJenjangEl = document.getElementById("chipFilterQuizJenjang");
  if (chipJenjangEl) {
    chipJenjangEl.innerHTML = ["ALL", ...JENJANG_LIST]
      .map((j) => {
        const label = j === "ALL" ? "Semua Jenjang" : j;
        const activeClass = jenjangFilter === j ? "active" : "";
        return `<button type="button" class="chip-btn ${activeClass}" onclick="setFilterQuizJenjang('${j}')">${label}</button>`;
      })
      .join("");
  }

  const chipSubjectEl = document.getElementById("chipFilterQuizSubject");
  if (chipSubjectEl) {
    const filteredSubs = subjects.filter(
      (s) =>
        jenjangFilter === "ALL" ||
        s.jenjang === "ALL" ||
        s.jenjang === jenjangFilter,
    );
    chipSubjectEl.innerHTML =
      `<button type="button" class="chip-btn ${subjectFilter === "ALL" ? "active" : ""}" onclick="setFilterQuizSubject('ALL')">Semua Mapel</button>` +
      filteredSubs
        .map((s) => {
          const activeClass =
            String(subjectFilter) === String(s.id) ? "active" : "";
          return `<button type="button" class="chip-btn ${activeClass}" onclick="setFilterQuizSubject('${s.id}')">${s.kode_mapel || s.nama_mapel} • ${s.nama_mapel}</button>`;
        })
        .join("");
  }

  const matsForDropdown = materials.filter((m) => {
    if (jenjangFilter !== "ALL" && m.jenjang !== jenjangFilter) return false;
    if (
      subjectFilter !== "ALL" &&
      String(m.subject_id) !== String(subjectFilter)
    )
      return false;
    return true;
  });

  if (filterMatSelect) {
    filterMatSelect.innerHTML =
      '<option value="ALL">Semua Bab / Materi</option>' +
      matsForDropdown
        .map((m) => {
          const count = quizzes.filter(
            (q) => String(q.material_id) === String(m.id),
          ).length;
          return `<option value="${m.id}">[${m.jenjang}] ${m.bab} - ${m.judul} (${count} Soal)</option>`;
        })
        .join("");

    if (
      prevFilterMatVal === "ALL" ||
      matsForDropdown.some((m) => String(m.id) === String(prevFilterMatVal))
    ) {
      filterMatSelect.value = prevFilterMatVal;
    } else {
      filterMatSelect.value = "ALL";
    }
  }

  const list = document.getElementById("listQuizzesAdmin");
  if (materials.length === 0 && quizzes.length === 0) {
    list.innerHTML =
      '<p style="text-align:center;color:#64748B;font-size:0.84rem;">Belum ada materi maupun soal evaluasi bab.</p>';
    updateQuizBulkToolbar([]);
    return;
  }

  const visibleQuizzes = getFilteredQuizzesForBulk();
  updateQuizBulkToolbar(visibleQuizzes);

  const selectedMatFilter = filterMatSelect ? filterMatSelect.value : "ALL";
  const targetMaterials =
    selectedMatFilter === "ALL"
      ? matsForDropdown
      : matsForDropdown.filter(
          (m) => String(m.id) === String(selectedMatFilter),
        );

  const autoOpen =
    jenjangFilter !== "ALL" ||
    subjectFilter !== "ALL" ||
    selectedMatFilter !== "ALL" ||
    keyword !== "";

  const existingJenjangs = Array.from(
    new Set(targetMaterials.map((m) => m.jenjang || "Lainnya")),
  );
  const orderedJenjangs = [
    ...JENJANG_LIST.filter((j) => existingJenjangs.includes(j)),
    ...existingJenjangs.filter((j) => !JENJANG_LIST.includes(j)),
  ];

  const jenjangSectionsHtml = orderedJenjangs
    .map((jenjang) => {
      const jenjangMats = targetMaterials.filter(
        (m) => (m.jenjang || "Lainnya") === jenjang,
      );
      if (jenjangMats.length === 0) return "";

      let totalJenjangSoal = 0;
      const jenjangQuizIds = [];
      const subjectGroups = [];
      const seenSubjectIds = new Set();

      subjects.forEach((sub) => {
        const subMats = jenjangMats.filter(
          (m) => String(m.subject_id) === String(sub.id),
        );
        if (subMats.length > 0) {
          seenSubjectIds.add(String(sub.id));
          subjectGroups.push({
            label: sub.nama_mapel,
            kode: sub.kode_mapel,
            items: subMats,
          });
        }
      });

      const orphanMats = jenjangMats.filter(
        (m) => !seenSubjectIds.has(String(m.subject_id)),
      );
      if (orphanMats.length > 0) {
        subjectGroups.push({
          label: "Mata Pelajaran Lainnya",
          kode: "UMUM",
          items: orphanMats,
        });
      }

      const subjectHtml = subjectGroups
        .map((grp) => {
          const sortedMats = [...grp.items].sort((a, b) =>
            `${a.bab || ""} ${a.judul || ""}`.localeCompare(
              `${b.bab || ""} ${b.judul || ""}`,
              "id",
              { numeric: true, sensitivity: "base" },
            ),
          );

          let totalSubjectSoal = 0;
          const subjectQuizIds = [];

          const babHtml = sortedMats
            .map((mat) => {
              const matQuizzes = quizzes.filter((q) => {
                if (String(q.material_id) !== String(mat.id)) return false;
                if (!keyword) return true;
                const hay =
                  `${q.pertanyaan || ""} ${mat.bab || ""} ${mat.judul || ""}`.toLowerCase();
                return hay.includes(keyword);
              });

              if (keyword && matQuizzes.length === 0) return "";

              const matQuizIds = matQuizzes.map((q) => String(q.id));
              matQuizIds.forEach((qid) => {
                subjectQuizIds.push(qid);
                jenjangQuizIds.push(qid);
              });

              const allMatSelected =
                matQuizIds.length > 0 &&
                matQuizIds.every((id) => selectedQuizIds.has(id));

              totalSubjectSoal += matQuizzes.length;
              totalJenjangSoal += matQuizzes.length;

              const countBadgeStyle =
                matQuizzes.length > 0
                  ? "background:#DCFCE7;color:#166534;border:1px solid #A7F3D0;"
                  : "background:#FEF3C7;color:#92400E;border:1px solid #FDE68A;";

              const quizCardsHtml =
                matQuizzes.length > 0
                  ? matQuizzes
                      .map((q, idx) => {
                        const qIdStr = String(q.id);
                        const isChecked = selectedQuizIds.has(qIdStr);
                        const cardBg = isChecked ? "#FEF2F2" : "#FFFFFF";
                        const borderCol = isChecked ? "#FCA5A5" : "#E2E8F0";
                        const hasImg =
                          q.options_data &&
                          (q.options_data.question_image ||
                            q.options_data.images);
                        return `
                          <div style="background:${cardBg};border:1px solid ${borderCol};border-radius:7px;padding:9px 10px;display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                            <div style="display:flex;align-items:flex-start;gap:8px;flex:1;min-width:0;">
                              <input
                                type="checkbox"
                                class="quiz-item-checkbox"
                                ${isChecked ? "checked" : ""}
                                onchange="toggleSelectQuiz('${qIdStr}', this.checked)"
                                style="margin-top:3px;cursor:pointer;flex-shrink:0;"
                              />
                              <div style="flex:1;min-width:0;">
                                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                                  <span style="font-size:0.68rem;font-weight:800;color:#0F172A;background:#F1F5F9;padding:1px 6px;border-radius:4px;">#${idx + 1}</span>
                                  <span class="badge badge-basic" style="font-size:0.63rem;">${q.tipe_soal} ${q.group_id ? "• GRUP" : ""} ${hasImg ? "• BERGAMBAR" : ""}</span>
                                </div>
                                <div style="font-weight:600;font-size:0.81rem;color:#0F172A;margin-top:4px;line-height:1.4;">${q.pertanyaan}</div>
                              </div>
                            </div>
                            <div style="display:flex;gap:4px;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end;">
                              <button type="button" onclick="duplicateQuiz('${q.id}')" title="Salin Soal" style="padding:4px 7px;border-radius:5px;border:1px solid #BFDBFE;background:#EFF6FF;color:#1D4ED8;font-size:0.69rem;font-weight:600;cursor:pointer;">Duplikat</button>
                              <button type="button" onclick="editQuiz('${q.id}')" style="padding:4px 8px;border-radius:5px;border:1px solid #CBD5E1;background:white;color:#0F172A;font-size:0.69rem;font-weight:600;cursor:pointer;">Edit</button>
                              <button type="button" onclick="deleteQuiz('${q.id}')" style="padding:4px 8px;border-radius:5px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;font-size:0.69rem;font-weight:600;cursor:pointer;">Hapus</button>
                            </div>
                          </div>
                        `;
                      })
                      .join("")
                  : `<div style="font-size:0.74rem;color:#64748B;text-align:center;padding:8px;background:#FFFFFF;border-radius:6px;border:1px dashed #CBD5E1;">Belum ada soal evaluasi untuk bab ini.</div>`;

              return `
                <details ${selectedMatFilter !== "ALL" || keyword ? "open" : ""} style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:8px 10px;">
                  <summary style="cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <div style="display:flex;align-items:center;gap:6px;min-width:0;">
                      ${
                        matQuizIds.length > 0
                          ? `<input
                              type="checkbox"
                              ${allMatSelected ? "checked" : ""}
                              onclick="event.stopPropagation()"
                              onchange="toggleSelectQuizGroup(${JSON.stringify(matQuizIds).replace(/"/g, "&quot;")}, this.checked)"
                              title="Pilih semua soal di ${mat.bab}"
                              style="cursor:pointer;flex-shrink:0;"
                            />`
                          : ""
                      }
                      <strong style="font-size:0.8rem;color:#0F172A;">${mat.bab} — ${mat.judul}</strong>
                    </div>
                    <span style="${countBadgeStyle}font-size:0.66rem;font-weight:700;padding:2px 7px;border-radius:999px;white-space:nowrap;">
                      ${matQuizzes.length} Soal
                    </span>
                  </summary>
                  <div style="margin-top:8px;padding-top:8px;border-top:1px solid #E2E8F0;display:flex;flex-direction:column;gap:6px;">
                    <div style="display:flex;justify-content:flex-end;">
                      <button
                        type="button"
                        onclick="selectMaterialForNewQuiz('${mat.id}')"
                        style="background:#EFF6FF;color:#1D4ED8;border:1px solid #BFDBFE;border-radius:5px;padding:4px 9px;font-size:0.7rem;font-weight:700;cursor:pointer;"
                      >
                        + Tambah Soal ke Bab Ini
                      </button>
                    </div>
                    ${quizCardsHtml}
                  </div>
                </details>
              `;
            })
            .filter(Boolean)
            .join("");

          if (!babHtml) return "";

          const allSubjectSelected =
            subjectQuizIds.length > 0 &&
            subjectQuizIds.every((id) => selectedQuizIds.has(id));

          return `
            <details ${autoOpen ? "open" : ""} style="background:#FFFFFF;border:1px solid #CBD5E1;border-radius:8px;padding:8px 10px;">
              <summary style="cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  ${
                    subjectQuizIds.length > 0
                      ? `<input
                          type="checkbox"
                          ${allSubjectSelected ? "checked" : ""}
                          onclick="event.stopPropagation()"
                          onchange="toggleSelectQuizGroup(${JSON.stringify(subjectQuizIds).replace(/"/g, "&quot;")}, this.checked)"
                          title="Pilih semua soal mapel ${grp.label}"
                          style="cursor:pointer;"
                        />`
                      : ""
                  }
                  <span style="background:#EFF6FF;color:#1D4ED8;border:1px solid #BFDBFE;font-size:0.66rem;font-weight:700;padding:1px 6px;border-radius:4px;">
                    ${grp.kode}
                  </span>
                  <strong style="font-size:0.82rem;color:#0F172A;">${grp.label}</strong>
                </div>
                <span style="font-size:0.69rem;font-weight:700;color:#475569;background:#F1F5F9;padding:2px 8px;border-radius:999px;white-space:nowrap;">
                  ${sortedMats.length} Bab • ${totalSubjectSoal} Soal
                </span>
              </summary>
              <div style="margin-top:8px;display:flex;flex-direction:column;gap:6px;">
                ${babHtml}
              </div>
            </details>
          `;
        })
        .filter(Boolean)
        .join("");

      if (!subjectHtml) return "";

      const allJenjangSelected =
        jenjangQuizIds.length > 0 &&
        jenjangQuizIds.every((id) => selectedQuizIds.has(id));

      return `
        <details ${autoOpen ? "open" : ""} style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:10px 12px;">
          <summary style="cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div style="display:flex;align-items:center;gap:7px;">
              ${
                jenjangQuizIds.length > 0
                  ? `<input
                      type="checkbox"
                      ${allJenjangSelected ? "checked" : ""}
                      onclick="event.stopPropagation()"
                      onchange="toggleSelectQuizGroup(${JSON.stringify(jenjangQuizIds).replace(/"/g, "&quot;")}, this.checked)"
                      title="Pilih semua soal Jenjang ${jenjang}"
                      style="cursor:pointer;"
                    />`
                  : ""
              }
              <span style="background:#0F172A;color:#FFFFFF;font-size:0.72rem;font-weight:800;padding:3px 8px;border-radius:5px;">
                JENJANG ${jenjang}
              </span>
              <span style="font-size:0.74rem;color:#475569;font-weight:600;">
                ${subjectGroups.length} Mapel
              </span>
            </div>
            <span style="background:#E2E8F0;color:#0F172A;font-size:0.7rem;font-weight:700;padding:2px 8px;border-radius:999px;">
              ${totalJenjangSoal} Soal
            </span>
          </summary>
          <div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;">
            ${subjectHtml}
          </div>
        </details>
      `;
    })
    .filter(Boolean);

  list.innerHTML =
    jenjangSectionsHtml.length > 0
      ? jenjangSectionsHtml.join("")
      : '<p style="text-align:center;color:#64748B;font-size:0.84rem;padding:12px;">Tidak ada soal evaluasi yang cocok dengan filter / pencarian.</p>';
}

window.selectMaterialForNewQuiz = (materialId) => {
  resetQuizFormUI();
  quizTargetJenjangFilter = "ALL";
  quizTargetSubjectFilter = "ALL";
  renderQuizTargetMaterialOptions(materialId);
  document.getElementById("quizMaterialId").value = materialId;
  document.getElementById("formQuiz").scrollIntoView({ behavior: "smooth" });
  document.getElementById("quizQuestion").focus();
};

window.duplicateQuiz = async (id) => {
  const q = adminData.quizzes.find((x) => x.id === id);
  if (!q) return;
  const { error } = await supabaseClient.rpc("admin_upsert_quiz", {
    p_username: adminUser,
    p_token: adminToken,
    p_id: null,
    p_material_id: q.material_id,
    p_group_id: q.group_id || null,
    p_tipe_soal: q.tipe_soal,
    p_pertanyaan: `${q.pertanyaan} (Salinan)`,
    p_options: q.options_data || {},
    p_answer_key: q.answer_key,
    p_pembahasan: q.pembahasan || "",
  });
  if (error) {
    alert("Gagal menduplikat soal: " + error.message);
    return;
  }
  loadAdminData();
};

window.editQuiz = (id) => {
  const q = adminData.quizzes.find((x) => x.id === id);
  if (!q) return;

  quizTargetJenjangFilter = "ALL";
  quizTargetSubjectFilter = "ALL";
  renderQuizTargetMaterialOptions(q.material_id);

  document.getElementById("quizId").value = q.id;
  document.getElementById("quizMaterialId").value = q.material_id;
  document.getElementById("quizQuestion").value = q.pertanyaan || "";

  if (q.group_id) {
    document.getElementById("quizStructure").value = "group";
    document.getElementById("groupStimulusBox").style.display = "block";
    document.getElementById("quizExistingGroup").value = q.group_id;
    document.getElementById("newStimulusFields").style.display = "none";
  } else {
    document.getElementById("quizStructure").value = "single";
    document.getElementById("groupStimulusBox").style.display = "none";
  }

  const opts = q.options_data || {};
  document.getElementById("quizExistingQuestionImg").value =
    opts.question_image || "";
  document.getElementById("quizImgStatusText").textContent = opts.question_image
    ? "Gambar pertanyaan tersimpan (pilih file baru jika ingin mengganti)"
    : "";

  document.getElementById("quizExistingOptImgs").value = opts.images
    ? JSON.stringify(opts.images)
    : "";
  const hasSavedOptImg =
    opts.images &&
    (opts.images.A || opts.images.B || opts.images.C || opts.images.D);
  document.getElementById("quizOptImgsStatusText").textContent = hasSavedOptImg
    ? "Gambar opsi tersimpan (pilih file baru pada opsi tertentu jika ingin mengganti)"
    : "";

  const qType = q.tipe_soal || "single_choice";
  const typeSelect = document.getElementById("quizType");
  typeSelect.value = qType;
  typeSelect.dispatchEvent(new Event("change"));
  syncQuizNavButtons();

  if (qType === "single_choice" || qType === "mcma") {
    document.getElementById("optA").value = opts.A || "";
    document.getElementById("optB").value = opts.B || "";
    document.getElementById("optC").value = opts.C || "";
    document.getElementById("optD").value = opts.D || "";

    if (qType === "single_choice") {
      document.getElementById("keySingle").value = q.answer_key || "A";
    } else {
      const keys = Array.isArray(q.answer_key) ? q.answer_key : [];
      document.querySelectorAll(".mcma-key").forEach((cb) => {
        cb.checked = keys.includes(cb.value);
      });
    }
  } else if (qType === "category") {
    const labels = opts.labels || ["Benar", "Salah"];
    const stmts = opts.statements || [];
    const ans = Array.isArray(q.answer_key) ? q.answer_key : [];
    document.getElementById("catLabel1").value = labels[0] || "Benar";
    document.getElementById("catLabel2").value = labels[1] || "Salah";
    document.getElementById("catStmt1").value = stmts[0] || "";
    document.getElementById("catStmt2").value = stmts[1] || "";
    document.getElementById("catStmt3").value = stmts[2] || "";
    document.getElementById("catKey1").value = ans[0] === labels[1] ? "2" : "1";
    document.getElementById("catKey2").value = ans[1] === labels[1] ? "2" : "1";
    document.getElementById("catKey3").value = ans[2] === labels[1] ? "2" : "1";
  }

  document.getElementById("formQuizTitle").textContent =
    "Edit Soal Evaluasi Bab";
  document.getElementById("btnSaveQuiz").textContent = "Perbarui Soal Evaluasi";
  document.getElementById("btnResetQuizForm").style.display = "inline";
  window.scrollTo({ top: 0, behavior: "smooth" });
};

window.deleteQuiz = async (id) => {
  if (!confirm("Hapus soal evaluasi ini?")) return;
  await supabaseClient.rpc("admin_delete_quiz", {
    p_username: adminUser,
    p_token: adminToken,
    p_id: id,
  });
  selectedQuizIds.delete(String(id));
  loadAdminData();
};

function resetQuizFormUI() {
  const currentMat = document.getElementById("quizMaterialId").value;
  document.getElementById("formQuiz").reset();
  if (currentMat) {
    document.getElementById("quizMaterialId").value = currentMat;
  }
  document.getElementById("quizId").value = "";
  document.getElementById("quizExistingQuestionImg").value = "";
  document.getElementById("quizExistingOptImgs").value = "";
  document.getElementById("quizImgStatusText").textContent = "";
  document.getElementById("quizOptImgsStatusText").textContent = "";
  document.getElementById("formQuizTitle").textContent =
    "Buat Soal Evaluasi Bab";
  document.getElementById("btnSaveQuiz").textContent = "Simpan Soal Evaluasi";
  document.getElementById("btnResetQuizForm").style.display = "none";

  document.getElementById("quizStructure").value = "single";
  document.getElementById("quizType").value = "single_choice";
  syncQuizNavButtons();

  document.getElementById("groupStimulusBox").style.display = "none";
  document.getElementById("newStimulusFields").style.display = "block";
  document.getElementById("tplOptionsABCD").style.display = "block";
  document.getElementById("keySingleBox").style.display = "block";
  document.getElementById("keyMcmaBox").style.display = "none";
  document.getElementById("tplOptionsCategory").style.display = "none";
}

// ==========================================
// 4B. IMPORT MASSAL JSON + PREVIEW (EVAL BAB)
// ==========================================
function escapeHtmlBulk(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderBulkJsonPreview(items) {
  const container = document.getElementById("bulkJsonPreviewContainer");
  const saveBtn = document.getElementById("btnSaveBulkJsonQuiz");
  const statusEl = document.getElementById("bulkJsonQuizStatus");

  if (!container || !saveBtn) return;

  if (!items || items.length === 0) {
    container.style.display = "none";
    container.innerHTML = "";
    saveBtn.style.display = "none";
    saveBtn.textContent = "Simpan Semua (0 Soal)";
    return;
  }

  container.style.display = "flex";
  saveBtn.style.display = "inline-block";
  saveBtn.textContent = `Simpan Semua (${items.length} Soal)`;
  if (statusEl) {
    statusEl.style.color = "#166534";
    statusEl.textContent = `${items.length} soal siap disimpan ke Materi Target terpilih.`;
  }

  container.innerHTML = items
    .map((q, idx) => {
      const tipe = (q.tipe_soal || "single_choice").toLowerCase();
      let typeLabel = "PG Sederhana";
      let typeBg = "#DBEAFE";
      let typeColor = "#1E40AF";
      let detailHtml = "";

      if (tipe === "mcma") {
        typeLabel = "PG Kompleks (MCMA)";
        typeBg = "#EDE9FE";
        typeColor = "#5B21B6";
      } else if (tipe === "category") {
        typeLabel = "Benar / Salah";
        typeBg = "#FEF3C7";
        typeColor = "#92400E";
      }

      if (tipe === "category") {
        const labels = q.options?.labels || ["Benar", "Salah"];
        const stmts = q.options?.statements || [];
        const ans = Array.isArray(q.answer_key) ? q.answer_key : [];
        detailHtml = `
          <div style="font-size:0.72rem;color:#334155;margin-top:4px;display:flex;flex-direction:column;gap:2px;">
            ${stmts
              .map(
                (s, i) =>
                  `<div>• ${escapeHtmlBulk(s)} — <strong style="color:#166534;">${escapeHtmlBulk(ans[i] || labels[0])}</strong></div>`,
              )
              .join("")}
          </div>
        `;
      } else {
        const opts = q.options || {};
        const keyDisplay = Array.isArray(q.answer_key)
          ? q.answer_key.join(", ")
          : q.answer_key || "-";
        detailHtml = `
          <div style="font-size:0.72rem;color:#475569;margin-top:4px;display:grid;grid-template-columns:1fr 1fr;gap:2px 10px;">
            <div><strong>A.</strong> ${escapeHtmlBulk(opts.A || "-")}</div>
            <div><strong>B.</strong> ${escapeHtmlBulk(opts.B || "-")}</div>
            <div><strong>C.</strong> ${escapeHtmlBulk(opts.C || "-")}</div>
            <div><strong>D.</strong> ${escapeHtmlBulk(opts.D || "-")}</div>
          </div>
          <div style="font-size:0.72rem;margin-top:4px;color:#166534;font-weight:700;">
            Kunci Jawaban: ${escapeHtmlBulk(keyDisplay)}
          </div>
        `;
      }

      return `
        <div style="background:#FFFFFF;border:1px solid #BBF7D0;border-radius:8px;padding:9px 11px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span style="font-size:0.68rem;font-weight:800;background:#0F172A;color:#FFFFFF;padding:1px 6px;border-radius:4px;">#${idx + 1}</span>
              <span style="font-size:0.66rem;font-weight:700;background:${typeBg};color:${typeColor};padding:2px 7px;border-radius:999px;">${typeLabel}</span>
            </div>
            <button
              type="button"
              onclick="removeBulkJsonItem(${idx})"
              style="background:#FEF2F2;border:1px solid #FECACA;color:#DC2626;border-radius:5px;padding:2px 7px;font-size:0.68rem;font-weight:700;cursor:pointer;"
            >
              Hapus
            </button>
          </div>
          <div style="font-size:0.8rem;font-weight:600;color:#0F172A;line-height:1.4;">${escapeHtmlBulk(q.pertanyaan)}</div>
          ${detailHtml}
        </div>
      `;
    })
    .join("");
}

window.removeBulkJsonItem = (idx) => {
  pendingBulkJsonQuizzes.splice(idx, 1);
  renderBulkJsonPreview(pendingBulkJsonQuizzes);
};

// ==========================================
// 5. MANAJEMEN BANK SIMULASI TKA + BULK DELETE
// ==========================================
function updateTryoutMaterialOptions() {
  const pkgId = document.getElementById("tqPackageId").value;
  const matSelect = document.getElementById("tqMaterialId");
  const pkg = (adminData.tryout_packages || []).find((p) => p.id === pkgId);

  if (!pkg) {
    matSelect.innerHTML =
      '<option value="">-- Buat Bank Simulasi terlebih dahulu --</option>';
    return;
  }

  const matchingMats = (adminData.materials || []).filter(
    (m) => m.subject_id === pkg.subject_id && m.jenjang === pkg.jenjang,
  );

  if (matchingMats.length === 0) {
    matSelect.innerHTML = `<option value="">-- Belum ada materi ${pkg.jenjang} untuk mapel ini (buat di tab Materi) --</option>`;
  } else {
    matSelect.innerHTML = matchingMats
      .map((m) => `<option value="${m.id}">${m.bab} - ${m.judul}</option>`)
      .join("");
  }
}

function getFilteredTryoutQuestionsForBulk() {
  const pkgs = adminData.tryout_packages || [];
  const tqs = adminData.tryout_questions || [];
  const selectedPkgFilter =
    document.getElementById("filterTryoutPackage")?.value || "ALL";
  const keyword = (document.getElementById("searchTryoutQInput")?.value || "")
    .toLowerCase()
    .trim();

  const targetPkgIds = new Set(
    (selectedPkgFilter === "ALL"
      ? pkgs
      : pkgs.filter((p) => p.id === selectedPkgFilter)
    ).map((p) => p.id),
  );

  return tqs.filter((q) => {
    if (!targetPkgIds.has(q.package_id)) return false;
    if (!keyword) return true;
    return (
      (q.pertanyaan || "").toLowerCase().includes(keyword) ||
      (q.topik_materi || "").toLowerCase().includes(keyword)
    );
  });
}

function updateTryoutQBulkToolbar(visibleList = null) {
  const list = visibleList || getFilteredTryoutQuestionsForBulk();
  const visibleIds = list.map((q) => String(q.id));
  const selectedCount = selectedTryoutQIds.size;

  const bulkBar = document.getElementById("bulkTryoutQActions");
  const countBadge = document.getElementById("selectedTryoutQCountBadge");
  const bulkDeleteBtn = document.getElementById("btnBulkDeleteTryoutQ");
  const selectAllChk = document.getElementById("chkSelectAllTryoutQ");

  if (bulkBar) {
    bulkBar.style.display = selectedCount > 0 ? "inline-flex" : "none";
  }
  if (countBadge) {
    countBadge.textContent = `${selectedCount} dipilih`;
  }
  if (bulkDeleteBtn) {
    bulkDeleteBtn.textContent = `Hapus Terpilih (${selectedCount})`;
  }
  if (selectAllChk) {
    selectAllChk.checked =
      visibleIds.length > 0 &&
      visibleIds.every((id) => selectedTryoutQIds.has(id));
  }
}

window.toggleSelectTryoutQ = (id, checked) => {
  const idStr = String(id);
  if (checked) selectedTryoutQIds.add(idStr);
  else selectedTryoutQIds.delete(idStr);
  renderAdminTryouts();
};

window.toggleSelectTryoutQGroup = (ids, checked) => {
  (ids || []).forEach((id) => {
    const idStr = String(id);
    if (checked) selectedTryoutQIds.add(idStr);
    else selectedTryoutQIds.delete(idStr);
  });
  renderAdminTryouts();
};

function renderAdminTryouts() {
  const pkgSubSelect = document.getElementById("pkgSubjectId");
  pkgSubSelect.innerHTML = (adminData.subjects || [])
    .map((s) => `<option value="${s.id}">${s.nama_mapel}</option>`)
    .join("");

  const tqPkgSelect = document.getElementById("tqPackageId");
  const prevSelectedPkg = tqPkgSelect.value;
  const pkgs = adminData.tryout_packages || [];
  const tqs = adminData.tryout_questions || [];

  tqPkgSelect.innerHTML =
    pkgs.length > 0
      ? pkgs
          .map(
            (p) =>
              `<option value="${p.id}">[${p.jenjang}] ${p.nama_paket} (${p.durasi_menit} mnt)</option>`,
          )
          .join("")
      : '<option value="">-- Buat Bank Simulasi dulu di Form 1 --</option>';

  if (prevSelectedPkg && pkgs.some((p) => p.id === prevSelectedPkg)) {
    tqPkgSelect.value = prevSelectedPkg;
  }

  const pullPkgSelect = document.getElementById("pullPackageSelect");
  if (pullPkgSelect) {
    const prevPullPkg = pullPkgSelect.value;
    pullPkgSelect.innerHTML =
      pkgs.length > 0
        ? pkgs
            .map(
              (p) =>
                `<option value="${p.id}">[${p.jenjang}] ${p.nama_paket}</option>`,
            )
            .join("")
        : '<option value="">-- Buat Bank Simulasi dulu --</option>';
    if (prevPullPkg && pkgs.some((p) => p.id === prevPullPkg)) {
      pullPkgSelect.value = prevPullPkg;
    }
  }

  updateTryoutMaterialOptions();
  renderPullFilterChipsAndList();

  const tqGrpSelect = document.getElementById("tqExistingGroup");
  tqGrpSelect.innerHTML =
    '<option value="NEW">+ Buat Stimulus Bacaan Baru</option>' +
    (adminData.tryout_groups || [])
      .map((g) => `<option value="${g.id}">Grup: ${g.judul_stimulus}</option>`)
      .join("");

  const filterPkgSelect = document.getElementById("filterTryoutPackage");
  const prevFilterPkg = filterPkgSelect ? filterPkgSelect.value : "ALL";
  if (filterPkgSelect) {
    filterPkgSelect.innerHTML =
      '<option value="ALL">Semua Bank Simulasi</option>' +
      pkgs
        .map((p) => {
          const count = tqs.filter((q) => q.package_id === p.id).length;
          return `<option value="${p.id}">[${p.jenjang}] ${p.nama_paket} (${count} Soal)</option>`;
        })
        .join("");
    if (prevFilterPkg === "ALL" || pkgs.some((p) => p.id === prevFilterPkg)) {
      filterPkgSelect.value = prevFilterPkg;
    }
  }

  const listPkgs = document.getElementById("listTryoutPackagesAdmin");
  listPkgs.innerHTML =
    pkgs.length > 0
      ? pkgs
          .map((p) => {
            const sub = adminData.subjects.find((s) => s.id === p.subject_id);
            const jmlSoal = tqs.filter((q) => q.package_id === p.id).length;
            const countBadge =
              jmlSoal > 0
                ? `<span style="background:#DCFCE7;color:#166534;font-size:0.68rem;font-weight:700;padding:2px 7px;border-radius:999px;margin-left:5px;">${jmlSoal} Soal</span>`
                : `<span style="background:#FEF3C7;color:#92400E;font-size:0.68rem;font-weight:700;padding:2px 7px;border-radius:999px;margin-left:5px;">0 Soal</span>`;
            return `
              <div class="tryout-item" style="border:1px solid #E2E8F0;border-radius:8px;padding:12px;">
                <div>
                  <span class="badge badge-${p.min_tier}">${p.jenjang} • ${(p.min_tier || "free").toUpperCase()} • ${p.durasi_menit} Menit</span>
                  ${countBadge}
                  <div style="font-weight:700;font-size:0.88rem;color:#0F172A;margin-top:4px;">${p.nama_paket}</div>
                  <div style="font-size:0.72rem;color:#64748B;margin-top:2px;">Mapel: ${sub ? sub.nama_mapel : "-"}</div>
                </div>
                <button type="button" onclick="deleteTryoutPkg('${p.id}')" style="padding:5px 9px;border-radius:6px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;font-size:0.73rem;font-weight:600;cursor:pointer;">Hapus</button>
              </div>
            `;
          })
          .join("")
      : '<p style="text-align:center;color:#64748B;font-size:0.84rem;">Belum ada bank simulasi TKA.</p>';

  const listTqContainer = document.getElementById("listTryoutQuestionsAdmin");
  if (pkgs.length === 0 && tqs.length === 0) {
    listTqContainer.innerHTML =
      '<p style="text-align:center;color:#64748B;font-size:0.84rem;">Belum ada bank simulasi maupun soal simulasi.</p>';
    updateTryoutQBulkToolbar([]);
    return;
  }

  const visibleTryoutQs = getFilteredTryoutQuestionsForBulk();
  updateTryoutQBulkToolbar(visibleTryoutQs);

  const selectedPkgFilter = filterPkgSelect ? filterPkgSelect.value : "ALL";
  const keyword = (
    document.getElementById("searchTryoutQInput")?.value || ""
  ).toLowerCase();

  const targetPkgs =
    selectedPkgFilter === "ALL"
      ? pkgs
      : pkgs.filter((p) => p.id === selectedPkgFilter);

  const groupedHtml = targetPkgs
    .map((pkg) => {
      const sub = adminData.subjects.find((s) => s.id === pkg.subject_id);
      const pkgQuestions = tqs.filter((q) => {
        if (q.package_id !== pkg.id) return false;
        if (!keyword) return true;
        return (
          (q.pertanyaan || "").toLowerCase().includes(keyword) ||
          (q.topik_materi || "").toLowerCase().includes(keyword)
        );
      });

      if (keyword && pkgQuestions.length === 0) return "";

      const pkgQIds = pkgQuestions.map((q) => String(q.id));
      const allPkgSelected =
        pkgQIds.length > 0 && pkgQIds.every((id) => selectedTryoutQIds.has(id));

      const countBadgeStyle =
        pkgQuestions.length > 0
          ? "background:#DCFCE7;color:#166534;border:1px solid #A7F3D0;"
          : "background:#FEF3C7;color:#92400E;border:1px solid #FDE68A;";

      const questionsHtml =
        pkgQuestions.length > 0
          ? pkgQuestions
              .map((q, idx) => {
                const qIdStr = String(q.id);
                const isChecked = selectedTryoutQIds.has(qIdStr);
                const cardBg = isChecked ? "#FEF2F2" : "#FFFFFF";
                const borderCol = isChecked ? "#FCA5A5" : "#E2E8F0";
                const hasImg =
                  q.options_data &&
                  (q.options_data.question_image || q.options_data.images);
                return `
                  <div style="background:${cardBg};border:1px solid ${borderCol};border-radius:7px;padding:10px;display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                    <div style="display:flex;align-items:flex-start;gap:8px;flex:1;min-width:0;">
                      <input
                        type="checkbox"
                        class="tryoutq-item-checkbox"
                        ${isChecked ? "checked" : ""}
                        onchange="toggleSelectTryoutQ('${qIdStr}', this.checked)"
                        style="margin-top:3px;cursor:pointer;flex-shrink:0;"
                      />
                      <div style="flex:1;min-width:0;">
                        <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                          <span style="font-size:0.7rem;font-weight:800;color:#0F172A;background:#F1F5F9;padding:1px 6px;border-radius:4px;">#${idx + 1}</span>
                          <span class="badge badge-basic" style="font-size:0.65rem;">${q.tipe_soal} • ${q.topik_materi} ${hasImg ? "• BERGAMBAR" : ""}</span>
                        </div>
                        <div style="font-size:0.82rem;font-weight:600;color:#0F172A;margin-top:4px;line-height:1.4;">${q.pertanyaan}</div>
                      </div>
                    </div>
                    <div style="display:flex;gap:4px;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end;">
                      <button type="button" onclick="duplicateTryoutQ('${q.id}')" title="Salin Soal" style="padding:4px 7px;border-radius:5px;border:1px solid #BFDBFE;background:#EFF6FF;color:#1D4ED8;font-size:0.7rem;font-weight:600;cursor:pointer;">Duplikat</button>
                      <button type="button" onclick="editTryoutQ('${q.id}')" style="padding:4px 8px;border-radius:5px;border:1px solid #CBD5E1;background:white;color:#0F172A;font-size:0.7rem;font-weight:600;cursor:pointer;">Edit</button>
                      <button type="button" onclick="deleteTryoutQ('${q.id}')" style="padding:4px 8px;border-radius:5px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;font-size:0.7rem;font-weight:600;cursor:pointer;">Hapus</button>
                    </div>
                  </div>
                `;
              })
              .join("")
          : `<div style="font-size:0.75rem;color:#64748B;text-align:center;padding:8px;background:#FFFFFF;border-radius:6px;border:1px dashed #CBD5E1;">Belum ada butir soal pada bank simulasi ini.</div>`;

      return `
        <details open style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:10px 12px;">
          <summary style="cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              ${
                pkgQIds.length > 0
                  ? `<input
                      type="checkbox"
                      ${allPkgSelected ? "checked" : ""}
                      onclick="event.stopPropagation()"
                      onchange="toggleSelectTryoutQGroup(${JSON.stringify(pkgQIds).replace(/"/g, "&quot;")}, this.checked)"
                      title="Pilih semua soal pada bank simulasi ini"
                      style="cursor:pointer;flex-shrink:0;"
                    />`
                  : ""
              }
              <div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <span style="font-size:0.66rem;font-weight:700;background:#0F172A;color:#FFFFFF;padding:2px 6px;border-radius:4px;">${pkg.jenjang}</span>
                  ${sub ? `<span style="font-size:0.66rem;font-weight:700;background:#E2E8F0;color:#334155;padding:2px 6px;border-radius:4px;">${sub.kode_mapel}</span>` : ""}
                  <strong style="font-size:0.85rem;color:#0F172A;">${pkg.nama_paket}</strong>
                </div>
                <div style="font-size:0.7rem;color:#64748B;margin-top:2px;">Durasi: ${pkg.durasi_menit} Menit • Akses: ${(pkg.min_tier || "free").toUpperCase()}</div>
              </div>
            </div>
            <span style="${countBadgeStyle}font-size:0.68rem;font-weight:700;padding:2px 8px;border-radius:999px;white-space:nowrap;">
              ${pkgQuestions.length} Soal
            </span>
          </summary>

          <div style="margin-top:10px;padding-top:8px;border-top:1px solid #E2E8F0;display:flex;flex-direction:column;gap:6px;">
            <div style="display:flex;justify-content:flex-end;margin-bottom:2px;">
              <button
                type="button"
                onclick="selectPackageForNewTryoutQ('${pkg.id}')"
                style="background:#EFF6FF;color:#1D4ED8;border:1px solid #BFDBFE;border-radius:5px;padding:4px 9px;font-size:0.71rem;font-weight:700;cursor:pointer;"
              >
                + Tambah Soal ke Bank Ini
              </button>
            </div>
            ${questionsHtml}
          </div>
        </details>
      `;
    })
    .filter(Boolean);

  listTqContainer.innerHTML =
    groupedHtml.length > 0
      ? groupedHtml.join("")
      : '<p style="text-align:center;color:#64748B;font-size:0.84rem;padding:12px;">Tidak ada soal simulasi yang cocok dengan pencarian.</p>';
}

window.selectPackageForNewTryoutQ = (packageId) => {
  resetTryoutQuestionFormUI();
  document.getElementById("tqPackageId").value = packageId;
  updateTryoutMaterialOptions();
  document
    .getElementById("formTryoutQuestion")
    .scrollIntoView({ behavior: "smooth" });
  document.getElementById("tqPertanyaan").focus();
};

window.duplicateTryoutQ = async (id) => {
  const q = (adminData.tryout_questions || []).find((x) => x.id === id);
  if (!q) return;
  const { error } = await supabaseClient.rpc("admin_insert_tryout_question", {
    p_username: adminUser,
    p_token: adminToken,
    p_package_id: q.package_id,
    p_group_id: q.group_id || null,
    p_material_id: q.material_id,
    p_topik: q.topik_materi,
    p_tipe_soal: q.tipe_soal,
    p_pertanyaan: `${q.pertanyaan} (Salinan)`,
    p_options: q.options_data || {},
    p_answer_key: q.answer_key,
    p_pembahasan: q.pembahasan || "",
  });
  if (error) {
    alert("Gagal menduplikat soal simulasi: " + error.message);
    return;
  }
  loadAdminData();
};

window.editTryoutQ = (id) => {
  const q = (adminData.tryout_questions || []).find((x) => x.id === id);
  if (!q) return;

  document.getElementById("tqId").value = q.id;
  document.getElementById("tqPackageId").value = q.package_id;
  updateTryoutMaterialOptions();
  if (q.material_id) {
    document.getElementById("tqMaterialId").value = q.material_id;
  }

  if (q.group_id) {
    document.getElementById("tqStructure").value = "group";
    document.getElementById("tqStimulusBox").style.display = "block";
    document.getElementById("tqExistingGroup").value = q.group_id;
    document.getElementById("tqNewStimFields").style.display = "none";
  } else {
    document.getElementById("tqStructure").value = "single";
    document.getElementById("tqStimulusBox").style.display = "none";
  }

  document.getElementById("tqPertanyaan").value = q.pertanyaan || "";
  document.getElementById("tqPembahasan").value = q.pembahasan || "";

  const opts = q.options_data || {};
  document.getElementById("tqExistingQuestionImg").value =
    opts.question_image || "";
  document.getElementById("tqImgStatusText").textContent = opts.question_image
    ? "Gambar pertanyaan tersimpan (pilih file baru jika ingin mengganti)"
    : "";

  document.getElementById("tqExistingOptImgs").value = opts.images
    ? JSON.stringify(opts.images)
    : "";
  const hasSavedOptImg =
    opts.images &&
    (opts.images.A || opts.images.B || opts.images.C || opts.images.D);
  document.getElementById("tqOptImgsStatusText").textContent = hasSavedOptImg
    ? "Gambar opsi tersimpan (pilih file baru pada opsi tertentu jika ingin mengganti)"
    : "";

  const qType = q.tipe_soal || "single_choice";
  const typeSelect = document.getElementById("tqType");
  typeSelect.value = qType;
  typeSelect.dispatchEvent(new Event("change"));

  if (qType === "single_choice" || qType === "mcma") {
    document.getElementById("tqOptA").value = opts.A || "";
    document.getElementById("tqOptB").value = opts.B || "";
    document.getElementById("tqOptC").value = opts.C || "";
    document.getElementById("tqOptD").value = opts.D || "";

    if (qType === "single_choice") {
      document.getElementById("tqKeySingle").value = q.answer_key || "A";
    } else {
      const keys = Array.isArray(q.answer_key) ? q.answer_key : [];
      document.querySelectorAll(".tq-mcma").forEach((cb) => {
        cb.checked = keys.includes(cb.value);
      });
    }
  } else if (qType === "category") {
    const stmts = opts.statements || [];
    const ans = Array.isArray(q.answer_key) ? q.answer_key : [];
    document.getElementById("tqCatStmt1").value = stmts[0] || "";
    document.getElementById("tqCatStmt2").value = stmts[1] || "";
    document.getElementById("tqCatStmt3").value = stmts[2] || "";
    document.getElementById("tqCatKey1").value = ans[0] || "Benar";
    document.getElementById("tqCatKey2").value = ans[1] || "Benar";
    document.getElementById("tqCatKey3").value = ans[2] || "Benar";
  }

  document.getElementById("formTryoutQTitle").textContent =
    "2. Edit Soal Bank Simulasi";
  document.getElementById("btnSaveTryoutQ").textContent =
    "Perbarui Soal Simulasi";
  document.getElementById("btnResetTryoutQForm").style.display = "inline";
  document
    .getElementById("formTryoutQuestion")
    .scrollIntoView({ behavior: "smooth" });
};

window.deleteTryoutPkg = async (id) => {
  if (!confirm("Hapus bank simulasi ini beserta seluruh soalnya?")) return;
  await supabaseClient.rpc("admin_delete_tryout_package", {
    p_username: adminUser,
    p_token: adminToken,
    p_id: id,
  });
  loadAdminData();
};

window.deleteTryoutQ = async (id) => {
  if (!confirm("Hapus butir soal simulasi ini?")) return;
  await supabaseClient.rpc("admin_delete_tryout_question", {
    p_username: adminUser,
    p_token: adminToken,
    p_id: id,
  });
  selectedTryoutQIds.delete(String(id));
  loadAdminData();
};

function resetTryoutQuestionFormUI() {
  const currentPkg = document.getElementById("tqPackageId").value;
  document.getElementById("formTryoutQuestion").reset();
  if (currentPkg) {
    document.getElementById("tqPackageId").value = currentPkg;
  }
  document.getElementById("tqId").value = "";
  document.getElementById("tqExistingQuestionImg").value = "";
  document.getElementById("tqExistingOptImgs").value = "";
  document.getElementById("tqImgStatusText").textContent = "";
  document.getElementById("tqOptImgsStatusText").textContent = "";
  document.getElementById("formTryoutQTitle").textContent =
    "2. Tambah Soal ke Bank Simulasi";
  document.getElementById("btnSaveTryoutQ").textContent =
    "Tambahkan ke Bank Soal";
  document.getElementById("btnResetTryoutQForm").style.display = "none";

  document.getElementById("tqStimulusBox").style.display = "none";
  document.getElementById("tqNewStimFields").style.display = "block";
  document.getElementById("tqTplABCD").style.display = "block";
  document.getElementById("tqKeySingleBox").style.display = "block";
  document.getElementById("tqKeyMcmaBox").style.display = "none";
  document.getElementById("tqTplCategory").style.display = "none";
  updateTryoutMaterialOptions();
}

// ==========================================
// 5B. TARIK SOAL OTOMATIS
// ==========================================
window.setPullJenjang = (jenjang) => {
  pullJenjangFilter = jenjang;
  renderPullFilterChipsAndList();
};

window.setPullSubject = (subjectId) => {
  pullSubjectFilter = subjectId;
  renderPullFilterChipsAndList();
};

window.togglePullMaterialExpand = (matId, isOpen) => {
  const key = String(matId);
  if (isOpen) expandedPullMaterialIds.add(key);
  else expandedPullMaterialIds.delete(key);
};

window.togglePullQuizSelect = (quizId, checked) => {
  const key = String(quizId);
  if (checked) selectedPullQuizIds.add(key);
  else selectedPullQuizIds.delete(key);
  updatePullActionToolbar();
  renderPullFilterChipsAndList();
};

window.togglePullQuizGroupSelect = (quizIds, checked) => {
  (quizIds || []).forEach((id) => {
    const key = String(id);
    if (checked) selectedPullQuizIds.add(key);
    else selectedPullQuizIds.delete(key);
  });
  updatePullActionToolbar();
  renderPullFilterChipsAndList();
};

function updatePullActionToolbar() {
  const count = selectedPullQuizIds.size;
  const badge = document.getElementById("pullSelectedCountBadge");
  const clearBtn = document.getElementById("btnClearPullSelection");
  const pullBtn = document.getElementById("btnPullSelectedQuizzes");

  if (badge) {
    badge.textContent = `${count} soal dipilih`;
  }
  if (clearBtn) {
    clearBtn.style.display = count > 0 ? "inline-block" : "none";
  }
  if (pullBtn) {
    pullBtn.textContent = `Tarik Soal Terpilih (${count})`;
    if (count > 0) {
      pullBtn.disabled = false;
      pullBtn.style.background = "#16A34A";
      pullBtn.style.cursor = "pointer";
    } else {
      pullBtn.disabled = true;
      pullBtn.style.background = "#94A3B8";
      pullBtn.style.cursor = "not-allowed";
    }
  }
}

function renderPullFilterChipsAndList() {
  const pkgId = document.getElementById("pullPackageSelect")?.value;
  const jenjangContainer = document.getElementById("chipPullJenjang");
  const subjectContainer = document.getElementById("chipPullSubject");
  const listEl = document.getElementById("pullMaterialsList");

  const subjects = adminData.subjects || [];
  const materials = adminData.materials || [];
  const quizzes = adminData.quizzes || [];

  if (jenjangContainer) {
    const jenjangOptions = ["ALL", ...JENJANG_LIST];
    jenjangContainer.innerHTML = jenjangOptions
      .map((j) => {
        const label = j === "ALL" ? "Semua Jenjang" : j;
        const activeClass = pullJenjangFilter === j ? "active" : "";
        return `<button type="button" class="chip-btn ${activeClass}" onclick="setPullJenjang('${j}')">${label}</button>`;
      })
      .join("");
  }

  if (subjectContainer) {
    const filteredSubjects = subjects.filter(
      (s) =>
        pullJenjangFilter === "ALL" ||
        s.jenjang === "ALL" ||
        s.jenjang === pullJenjangFilter,
    );
    if (
      pullSubjectFilter !== "ALL" &&
      !filteredSubjects.some((s) => String(s.id) === String(pullSubjectFilter))
    ) {
      pullSubjectFilter = "ALL";
    }

    subjectContainer.innerHTML =
      `<button type="button" class="chip-btn ${pullSubjectFilter === "ALL" ? "active" : ""}" onclick="setPullSubject('ALL')">Semua Mapel</button>` +
      filteredSubjects
        .map((s) => {
          const activeClass =
            String(pullSubjectFilter) === String(s.id) ? "active" : "";
          return `<button type="button" class="chip-btn ${activeClass}" onclick="setPullSubject('${s.id}')">${s.kode_mapel || s.nama_mapel} • ${s.nama_mapel}</button>`;
        })
        .join("");
  }

  updatePullActionToolbar();
  if (!listEl) return;

  if (!pkgId) {
    listEl.innerHTML =
      '<p style="font-size:0.75rem;color:#64748B;text-align:center;margin:6px 0;">Buat dan pilih Bank Simulasi tujuan terlebih dahulu.</p>';
    return;
  }

  const subMap = new Map(subjects.map((s) => [String(s.id), s]));

  const quizzesByMat = {};
  quizzes.forEach((q) => {
    const key = String(q.material_id);
    if (!quizzesByMat[key]) quizzesByMat[key] = [];
    quizzesByMat[key].push(q);
  });

  const filteredMaterials = materials
    .filter((m) => {
      if (pullJenjangFilter !== "ALL" && m.jenjang !== pullJenjangFilter)
        return false;
      if (
        pullSubjectFilter !== "ALL" &&
        String(m.subject_id) !== String(pullSubjectFilter)
      )
        return false;
      return true;
    })
    .sort((a, b) => {
      const subA = subMap.get(String(a.subject_id))?.nama_mapel || "";
      const subB = subMap.get(String(b.subject_id))?.nama_mapel || "";
      if (subA !== subB) return subA.localeCompare(subB, "id");
      return `${a.bab || ""} ${a.judul || ""}`.localeCompare(
        `${b.bab || ""} ${b.judul || ""}`,
        "id",
        { numeric: true, sensitivity: "base" },
      );
    });

  if (filteredMaterials.length === 0) {
    listEl.innerHTML =
      '<p style="font-size:0.75rem;color:#64748B;text-align:center;margin:6px 0;">Tidak ada bab/materi yang sesuai dengan filter chip di atas.</p>';
    return;
  }

  listEl.innerHTML = filteredMaterials
    .map((m) => {
      const matIdStr = String(m.id);
      const matQuizzes = quizzesByMat[matIdStr] || [];
      const totalSoal = matQuizzes.length;
      const hasSoal = totalSoal > 0;
      const sub = subMap.get(String(m.subject_id));
      const subLabel = sub ? `${sub.kode_mapel} • ${sub.nama_mapel}` : "Mapel";
      const topikLabel = `${m.bab} - ${m.judul}`;

      const matQuizIds = matQuizzes.map((q) => String(q.id));
      const selectedInMat = matQuizIds.filter((id) =>
        selectedPullQuizIds.has(id),
      ).length;
      const allSelectedInMat = hasSoal && selectedInMat === matQuizIds.length;
      const isOpen = expandedPullMaterialIds.has(matIdStr);

      const questionsHtml = hasSoal
        ? matQuizzes
            .map((q, idx) => {
              const qIdStr = String(q.id);
              const isChecked = selectedPullQuizIds.has(qIdStr);
              const tipeLabel =
                q.tipe_soal === "mcma"
                  ? "MCMA"
                  : q.tipe_soal === "category"
                    ? "Benar/Salah"
                    : "PG";
              return `
                <label style="display:flex;align-items:flex-start;gap:8px;background:${isChecked ? "#ECFDF5" : "#F8FAFC"};border:1px solid ${isChecked ? "#86EFAC" : "#E2E8F0"};border-radius:6px;padding:7px 9px;cursor:pointer;">
                  <input
                    type="checkbox"
                    ${isChecked ? "checked" : ""}
                    onchange="togglePullQuizSelect('${qIdStr}', this.checked)"
                    style="margin-top:2px;cursor:pointer;flex-shrink:0;"
                  />
                  <div style="flex:1;min-width:0;">
                    <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:2px;">
                      <span style="font-size:0.65rem;font-weight:800;color:#0F172A;background:#E2E8F0;padding:1px 5px;border-radius:3px;">#${idx + 1}</span>
                      <span style="font-size:0.63rem;font-weight:700;color:#1D4ED8;background:#DBEAFE;padding:1px 5px;border-radius:3px;">${tipeLabel}</span>
                    </div>
                    <div style="font-size:0.76rem;color:#0F172A;line-height:1.35;">${escapeHtmlBulk(q.pertanyaan || "")}</div>
                  </div>
                </label>
              `;
            })
            .join("")
        : `<p style="font-size:0.72rem;color:#94A3B8;font-style:italic;margin:4px 0;">Belum ada soal di Evaluasi Bab untuk materi ini.</p>`;

      return `
        <details ${isOpen ? "open" : ""} ontoggle="togglePullMaterialExpand('${matIdStr}', this.open)" style="background:#FFFFFF;border:1px solid #BBF7D0;border-radius:8px;padding:9px 11px;">
          <summary style="cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div style="display:flex;align-items:center;gap:7px;min-width:0;flex:1;">
              ${
                hasSoal
                  ? `<input
                      type="checkbox"
                      ${allSelectedInMat ? "checked" : ""}
                      onclick="event.stopPropagation()"
                      onchange="togglePullQuizGroupSelect(${JSON.stringify(matQuizIds).replace(/"/g, "&quot;")}, this.checked)"
                      title="Pilih semua soal pada bab ini"
                      style="cursor:pointer;flex-shrink:0;"
                    />`
                  : ""
              }
              <div style="min-width:0;flex:1;">
                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:2px;">
                  <span style="font-size:0.63rem;font-weight:700;background:#EFF6FF;color:#1D4ED8;padding:1px 6px;border-radius:4px;">${escapeHtmlBulk(subLabel)}</span>
                  <span style="font-size:0.63rem;font-weight:700;background:#F1F5F9;color:#334155;padding:1px 6px;border-radius:4px;">${escapeHtmlBulk(m.jenjang || "-")}</span>
                </div>
                <div style="font-size:0.8rem;font-weight:700;color:#0F172A;">${escapeHtmlBulk(topikLabel)}</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
              ${
                selectedInMat > 0
                  ? `<span style="font-size:0.66rem;font-weight:800;background:#16A34A;color:#FFFFFF;padding:2px 7px;border-radius:999px;">${selectedInMat} dipilih</span>`
                  : ""
              }
              <span style="font-size:0.68rem;font-weight:700;color:${hasSoal ? "#166534" : "#94A3B8"};background:${hasSoal ? "#DCFCE7" : "#F1F5F9"};padding:2px 7px;border-radius:999px;white-space:nowrap;">
                ${totalSoal} Soal ▾
              </span>
            </div>
          </summary>

          <div style="margin-top:8px;padding-top:8px;border-top:1px dashed #BBF7D0;display:flex;flex-direction:column;gap:5px;">
            ${questionsHtml}
          </div>
        </details>
      `;
    })
    .join("");
}

// ==========================================
// 6. HELPER PARSER & DOWNLOAD TEMPLATE CSV
// ==========================================
window.downloadCsvTemplate = (mode) => {
  let csvContent = "";
  let filename = "";

  if (mode === "quiz") {
    filename = "template_soal_eval_bab_eduversa.csv";
    csvContent = [
      "tipe_soal,pertanyaan,opsi_a,opsi_b,opsi_c,opsi_d,kunci",
      'single_choice,"Hasil dari $\\frac{1}{2} + \\frac{1}{4}$ adalah ...","$\\frac{2}{6}$","$\\frac{3}{4}$","$\\frac{1}{8}$","$1$",B',
      'mcma,"Pilih dua bilangan prima di bawah ini:","2","4","5","9","A,C"',
      'category,"Tentukan Benar atau Salah pernyataan berikut:","2 adalah bilangan genap|4 adalah bilangan ganjil|10 kelipatan 5","","","","Benar|Salah|Benar"',
    ].join("\n");
  }

  if (!csvContent) return;

  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(cell.trim());
        cell = "";
      } else if (ch === "\n" || (ch === "\r" && next === "\n")) {
        if (ch === "\r") i++;
        row.push(cell.trim());
        if (row.some((c) => c !== "")) rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}

function buildQuestionPayloadFromCsvRow(cols) {
  const tipe = (cols[0] || "single_choice").toLowerCase().trim();
  const pertanyaan = cols[1] || "";
  const optA = cols[2] || "";
  const optB = cols[3] || "";
  const optC = cols[4] || "";
  const optD = cols[5] || "";
  const rawKey = (cols[6] || "").trim();
  const pembahasan = cols[7] || "";

  if (!pertanyaan) return null;

  if (tipe === "category") {
    const stmts = optA
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    const ans = rawKey
      .split("|")
      .map((k) => k.trim())
      .slice(0, stmts.length);
    return {
      tipe_soal: "category",
      pertanyaan,
      options: { labels: ["Benar", "Salah"], statements: stmts },
      answer_key: ans,
      pembahasan,
    };
  }

  if (tipe === "mcma") {
    const keys = rawKey
      .toUpperCase()
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean)
      .sort();
    return {
      tipe_soal: "mcma",
      pertanyaan,
      options: { A: optA, B: optB, C: optC, D: optD },
      answer_key: keys,
      pembahasan,
    };
  }

  return {
    tipe_soal: "single_choice",
    pertanyaan,
    options: { A: optA, B: optB, C: optC, D: optD },
    answer_key: rawKey.toUpperCase() || "A",
    pembahasan,
  };
}

// ==========================================
// 7. MANAJEMEN TINGKATAN PAKET DINAMIS
// ==========================================
function syncTierDropdowns() {
  const stuTierEl = document.getElementById("stuTier");
  if (stuTierEl) {
    const prev = stuTierEl.value;
    stuTierEl.innerHTML = subscriptionTiers
      .map(
        (t) =>
          `<option value="${t.slug}">${escapeHtmlBulk(t.nama_label)}</option>`,
      )
      .join("");
    if (prev && subscriptionTiers.some((t) => t.slug === prev)) {
      stuTierEl.value = prev;
    }
  }

  const filterTierEl = document.getElementById("filterStudentTier");
  if (filterTierEl) {
    const prev = filterTierEl.value;
    filterTierEl.innerHTML =
      '<option value="ALL">Semua Paket</option>' +
      subscriptionTiers
        .map(
          (t) =>
            `<option value="${t.slug}">Paket ${escapeHtmlBulk(t.nama_label)}</option>`,
        )
        .join("");
    if (prev === "ALL" || subscriptionTiers.some((t) => t.slug === prev)) {
      filterTierEl.value = prev;
    }
  }

  const pkgTierEl = document.getElementById("pkgTier");
  if (pkgTierEl) {
    const prev = pkgTierEl.value;
    pkgTierEl.innerHTML = subscriptionTiers
      .map(
        (t) =>
          `<option value="${t.slug}">Min. ${escapeHtmlBulk(t.nama_label)} (Lv.${t.level})</option>`,
      )
      .join("");
    if (prev && subscriptionTiers.some((t) => t.slug === prev)) {
      pkgTierEl.value = prev;
    }
  }
}

function renderDynamicTiers() {
  syncTierDropdowns();

  const listEl = document.getElementById("listTiersAdmin");
  if (!listEl) return;

  if (!subscriptionTiers || subscriptionTiers.length === 0) {
    listEl.innerHTML =
      '<p style="text-align:center;color:#64748B;font-size:0.84rem;">Belum ada tingkatan paket.</p>';
    return;
  }

  listEl.innerHTML = subscriptionTiers
    .map((t) => {
      const babText =
        t.kuota_bab >= 9999 ? "Tanpa Batas" : `${t.kuota_bab} Bab`;
      const bankSimText =
        (t.kuota_bank_simulasi ?? 1) >= 999
          ? "Tanpa Batas"
          : `${t.kuota_bank_simulasi ?? 1} Simulasi`;
      const simText =
        t.kuota_simulasi >= 999
          ? "Tanpa Batas"
          : `${t.kuota_simulasi}x Percobaan`;
      return `
        <div class="tryout-item" style="border:1px solid #E2E8F0;border-radius:8px;padding:12px;background:#FFFFFF;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span style="background:#0F172A;color:#FFFFFF;font-size:0.65rem;font-weight:800;padding:2px 6px;border-radius:4px;">LV.${t.level}</span>
              <strong style="font-size:0.9rem;color:#0F172A;">${escapeHtmlBulk(t.nama_label)}</strong>
              <span style="font-size:0.72rem;color:#64748B;">(<code>${escapeHtmlBulk(t.slug)}</code>)</span>
            </div>
            <div style="font-size:0.76rem;color:#334155;margin-top:4px;">
              Bab: <strong>${babText}</strong> &nbsp;•&nbsp; Simulasi Terbuka: <strong>${bankSimText}</strong> &nbsp;•&nbsp; Percobaan: <strong>${simText}</strong>
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" onclick="editTierDynamic('${t.id}')" style="padding:5px 10px;border-radius:6px;border:1px solid #CBD5E1;background:#FFFFFF;color:#0F172A;font-size:0.73rem;font-weight:600;cursor:pointer;">Edit</button>
            <button type="button" onclick="deleteTierDynamic('${t.id}', '${escapeHtmlBulk(t.nama_label)}')" style="padding:5px 10px;border-radius:6px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;font-size:0.73rem;font-weight:600;cursor:pointer;">Hapus</button>
          </div>
        </div>
      `;
    })
    .join("");
}

window.editTierDynamic = (id) => {
  const t = subscriptionTiers.find((x) => String(x.id) === String(id));
  if (!t) return;
  document.getElementById("tierId").value = t.id || "";
  document.getElementById("tierSlug").value = t.slug;
  document.getElementById("tierLabel").value = t.nama_label;
  document.getElementById("tierLevel").value = t.level;
  document.getElementById("tierQuotaBab").value = t.kuota_bab;
  document.getElementById("tierQuotaBankSim").value =
    t.kuota_bank_simulasi ?? 1;
  document.getElementById("tierQuotaSim").value = t.kuota_simulasi;

  document.getElementById("formTierTitle").textContent =
    `Edit Paket: ${t.nama_label}`;
  document.getElementById("btnSaveTierDynamic").textContent =
    "Perbarui Tingkatan Paket";
  document.getElementById("btnResetTierForm").style.display = "inline";
  window.scrollTo({ top: 0, behavior: "smooth" });
};

function resetTierFormUI() {
  const form = document.getElementById("formTierDynamic");
  if (form) form.reset();
  document.getElementById("tierId").value = "";
  document.getElementById("formTierTitle").textContent =
    "Tambah / Edit Tingkatan Paket";
  document.getElementById("btnSaveTierDynamic").textContent =
    "Simpan Tingkatan Paket";
  document.getElementById("btnResetTierForm").style.display = "none";
}

window.deleteTierDynamic = async (id, label) => {
  if (!id || id === "null") {
    alert("Jalankan SQL subscription_tiers di Supabase terlebih dahulu.");
    return;
  }
  if (!confirm(`Hapus tingkatan paket "${label}"?`)) return;
  const { data, error } = await supabaseClient.rpc("admin_delete_tier", {
    p_username: adminUser,
    p_token: adminToken,
    p_id: id,
  });
  if (error || (data && data.status === "error")) {
    alert("Gagal menghapus paket: " + (data?.message || error?.message));
    return;
  }
  loadAdminData();
};

document.addEventListener("DOMContentLoaded", () => {
  addMaterialVideoRow();
  document
    .getElementById("btnAddVideoRow")
    .addEventListener("click", () => addMaterialVideoRow());

  loadAdminData();
  setInterval(loadAdminData, 30000);

  document
    .getElementById("pullPackageSelect")
    ?.addEventListener("change", function () {
      const pkg = (adminData.tryout_packages || []).find(
        (p) => p.id === this.value,
      );
      if (pkg) {
        pullJenjangFilter = pkg.jenjang || "ALL";
        pullSubjectFilter = pkg.subject_id ? String(pkg.subject_id) : "ALL";
      }
      renderPullFilterChipsAndList();
    });

  document
    .getElementById("btnClearPullSelection")
    ?.addEventListener("click", () => {
      selectedPullQuizIds.clear();
      renderPullFilterChipsAndList();
    });

  document
    .getElementById("btnPullSelectedQuizzes")
    ?.addEventListener("click", async () => {
      const pkgId = document.getElementById("pullPackageSelect")?.value;
      const statusEl = document.getElementById("pullStatusMsg");
      const btn = document.getElementById("btnPullSelectedQuizzes");

      if (!pkgId) {
        alert("Pilih Bank Simulasi tujuan terlebih dahulu.");
        return;
      }

      const idsToPull = Array.from(selectedPullQuizIds);
      if (idsToPull.length === 0) return;

      const matMap = new Map(
        (adminData.materials || []).map((m) => [String(m.id), m]),
      );
      const quizMap = new Map(
        (adminData.quizzes || []).map((q) => [String(q.id), q]),
      );

      btn.disabled = true;
      btn.textContent = `Menarik (${idsToPull.length})...`;
      let successCount = 0;

      for (const qId of idsToPull) {
        const q = quizMap.get(String(qId));
        if (!q) continue;
        const mat = matMap.get(String(q.material_id));
        const topikName = mat ? `${mat.bab} - ${mat.judul}` : "Materi Umum";

        if (statusEl) {
          statusEl.style.color = "#166534";
          statusEl.textContent = `Menarik ${successCount + 1} / ${idsToPull.length} soal...`;
        }

        const { data, error } = await supabaseClient.rpc(
          "admin_insert_tryout_question",
          {
            p_username: adminUser,
            p_token: adminToken,
            p_package_id: pkgId,
            p_group_id: null,
            p_material_id: q.material_id,
            p_topik: topikName,
            p_tipe_soal: q.tipe_soal,
            p_pertanyaan: q.pertanyaan,
            p_options: q.options_data || {},
            p_answer_key: q.answer_key,
            p_pembahasan: q.pembahasan || "",
          },
        );

        if (!error && (!data || data.status !== "error")) {
          successCount++;
        }
      }

      selectedPullQuizIds.clear();
      if (statusEl) {
        statusEl.style.color = "#166534";
        statusEl.textContent = `✓ Berhasil menarik ${successCount} dari ${idsToPull.length} soal ke Bank Simulasi!`;
      }
      loadAdminData();
    });

  document
    .getElementById("chkSelectAllTryoutQ")
    ?.addEventListener("change", function () {
      const visibleQs = getFilteredTryoutQuestionsForBulk();
      visibleQs.forEach((q) => {
        const idStr = String(q.id);
        if (this.checked) selectedTryoutQIds.add(idStr);
        else selectedTryoutQIds.delete(idStr);
      });
      renderAdminTryouts();
    });

  document
    .getElementById("btnClearTryoutQSelection")
    ?.addEventListener("click", () => {
      selectedTryoutQIds.clear();
      renderAdminTryouts();
    });

  document
    .getElementById("btnBulkDeleteTryoutQ")
    ?.addEventListener("click", async () => {
      const idsToDelete = Array.from(selectedTryoutQIds);
      if (idsToDelete.length === 0) return;

      if (
        !confirm(
          `Yakin ingin menghapus ${idsToDelete.length} soal simulasi yang dipilih secara permanen?`,
        )
      ) {
        return;
      }

      const btn = document.getElementById("btnBulkDeleteTryoutQ");
      btn.disabled = true;
      btn.textContent = `Menghapus (${idsToDelete.length})...`;

      let failedCount = 0;
      for (const id of idsToDelete) {
        const { error } = await supabaseClient.rpc(
          "admin_delete_tryout_question",
          {
            p_username: adminUser,
            p_token: adminToken,
            p_id: id,
          },
        );
        if (error) failedCount++;
        else selectedTryoutQIds.delete(String(id));
      }

      btn.disabled = false;
      if (failedCount > 0) {
        alert(
          `${idsToDelete.length - failedCount} soal berhasil dihapus, ${failedCount} soal gagal dihapus.`,
        );
      } else {
        alert(`${idsToDelete.length} soal simulasi berhasil dihapus!`);
      }

      loadAdminData();
    });

  document
    .getElementById("btnFillJsonSample")
    ?.addEventListener("click", () => {
      const sample = [
        {
          tipe_soal: "single_choice",
          pertanyaan: "Hasil dari $\\frac{1}{2} + \\frac{1}{4}$ adalah ...",
          options: {
            A: "$\\frac{2}{6}$",
            B: "$\\frac{3}{4}$",
            C: "$\\frac{1}{8}$",
            D: "1",
          },
          answer_key: "B",
        },
        {
          tipe_soal: "mcma",
          pertanyaan: "Manakah yang termasuk bilangan prima?",
          options: {
            A: "2",
            B: "4",
            C: "5",
            D: "9",
          },
          answer_key: ["A", "C"],
        },
        {
          tipe_soal: "category",
          pertanyaan: "Tentukan Benar atau Salah pernyataan berikut:",
          options: {
            labels: ["Benar", "Salah"],
            statements: [
              "2 adalah bilangan genap",
              "4 adalah bilangan ganjil",
              "10 adalah kelipatan 5",
            ],
          },
          answer_key: ["Benar", "Salah", "Benar"],
        },
      ];
      document.getElementById("bulkJsonQuizInput").value = JSON.stringify(
        sample,
        null,
        2,
      );
      document.getElementById("bulkJsonQuizStatus").textContent =
        "Contoh 3 tipe soal dimuat. Klik 'Preview Soal'.";
    });

  document.getElementById("btnClearJsonBulk")?.addEventListener("click", () => {
    document.getElementById("bulkJsonQuizInput").value = "";
    document.getElementById("bulkJsonQuizStatus").textContent = "";
    pendingBulkJsonQuizzes = [];
    renderBulkJsonPreview([]);
  });

  document
    .getElementById("btnPreviewJsonQuiz")
    ?.addEventListener("click", () => {
      const raw = (
        document.getElementById("bulkJsonQuizInput")?.value || ""
      ).trim();
      const statusEl = document.getElementById("bulkJsonQuizStatus");

      if (!raw) {
        statusEl.style.color = "#DC2626";
        statusEl.textContent = "Tempel kode JSON soal terlebih dahulu.";
        return;
      }

      try {
        const cleaned = raw
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/```$/i, "")
          .trim();

        const parsed = JSON.parse(cleaned);
        if (!Array.isArray(parsed)) {
          throw new Error(
            "Format harus berupa array JSON: [ { ... }, { ... } ]",
          );
        }

        const normalized = parsed
          .filter((item) => item && item.pertanyaan)
          .map((item) => ({
            tipe_soal: (item.tipe_soal || "single_choice").toLowerCase().trim(),
            pertanyaan: String(item.pertanyaan).trim(),
            options: item.options || {},
            answer_key: item.answer_key,
            pembahasan: item.pembahasan || "",
          }));

        if (normalized.length === 0) {
          throw new Error("Tidak ada soal valid dengan field 'pertanyaan'.");
        }

        pendingBulkJsonQuizzes = normalized;
        renderBulkJsonPreview(pendingBulkJsonQuizzes);
      } catch (err) {
        pendingBulkJsonQuizzes = [];
        renderBulkJsonPreview([]);
        statusEl.style.color = "#DC2626";
        statusEl.textContent = "JSON tidak valid: " + err.message;
      }
    });

  document
    .getElementById("btnSaveBulkJsonQuiz")
    ?.addEventListener("click", async () => {
      const matId = document.getElementById("quizMaterialId").value;
      const statusEl = document.getElementById("bulkJsonQuizStatus");
      const btn = document.getElementById("btnSaveBulkJsonQuiz");

      if (!matId) {
        alert(
          "Pilih Materi Target di dropdown '1. Pilih Materi Target' terlebih dahulu.",
        );
        return;
      }
      if (pendingBulkJsonQuizzes.length === 0) {
        alert("Belum ada soal pada preview.");
        return;
      }

      btn.disabled = true;
      let successCount = 0;
      const total = pendingBulkJsonQuizzes.length;

      for (const q of pendingBulkJsonQuizzes) {
        statusEl.style.color = "#166534";
        statusEl.textContent = `Menyimpan ${successCount + 1} / ${total} soal...`;

        const { error } = await supabaseClient.rpc("admin_upsert_quiz", {
          p_username: adminUser,
          p_token: adminToken,
          p_id: null,
          p_material_id: matId,
          p_group_id: null,
          p_tipe_soal: q.tipe_soal,
          p_pertanyaan: q.pertanyaan,
          p_options: q.options || {},
          p_answer_key: q.answer_key,
          p_pembahasan: q.pembahasan || "",
        });

        if (!error) successCount++;
      }

      btn.disabled = false;
      document.getElementById("bulkJsonQuizInput").value = "";
      pendingBulkJsonQuizzes = [];
      renderBulkJsonPreview([]);
      statusEl.style.color = "#166534";
      statusEl.textContent = `Selesai! ${successCount} dari ${total} soal berhasil disimpan.`;
      loadAdminData();
    });

  document.querySelectorAll(".nav-seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.target;
      const val = btn.dataset.value;
      const sel = document.getElementById(targetId);
      if (sel) {
        sel.value = val;
        sel.dispatchEvent(new Event("change"));
      }
      syncQuizNavButtons();
    });
  });

  document
    .getElementById("searchStudentInput")
    .addEventListener("input", renderAdminStudents);
  document
    .getElementById("filterStudentJenjang")
    .addEventListener("change", renderAdminStudents);
  document
    .getElementById("filterStudentTier")
    .addEventListener("change", renderAdminStudents);
  document
    .getElementById("filterStudentStatus")
    .addEventListener("change", renderAdminStudents);
  document
    .getElementById("btnRefreshStudents")
    .addEventListener("click", loadAdminData);

  // Form Tingkatan Paket Dinamis
  document
    .getElementById("btnResetTierForm")
    ?.addEventListener("click", resetTierFormUI);

  document
    .getElementById("formTierDynamic")
    ?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btnSaveTierDynamic");
      btn.disabled = true;
      btn.textContent = "Menyimpan...";

      const idVal = document.getElementById("tierId").value || null;
      const slugVal = document.getElementById("tierSlug").value.trim();
      const labelVal = document.getElementById("tierLabel").value.trim();
      const levelVal = parseInt(document.getElementById("tierLevel").value, 10);
      const qBabVal = parseInt(
        document.getElementById("tierQuotaBab").value,
        10,
      );
      const qBankSimVal = parseInt(
        document.getElementById("tierQuotaBankSim").value,
        10,
      );
      const qSimVal = parseInt(
        document.getElementById("tierQuotaSim").value,
        10,
      );

      const { data, error } = await supabaseClient.rpc("admin_upsert_tier", {
        p_username: adminUser,
        p_token: adminToken,
        p_id: idVal,
        p_slug: slugVal,
        p_nama_label: labelVal,
        p_level: Number.isNaN(levelVal) ? 1 : levelVal,
        p_kuota_bab: Number.isNaN(qBabVal) ? 0 : qBabVal,
        p_kuota_bank_simulasi: Number.isNaN(qBankSimVal) ? 1 : qBankSimVal,
        p_kuota_simulasi: Number.isNaN(qSimVal) ? 0 : qSimVal,
      });

      btn.disabled = false;
      resetTierFormUI();

      if (error || (data && data.status === "error")) {
        alert(
          "Gagal menyimpan tingkatan paket: " +
            (data?.message || error?.message),
        );
        return;
      }

      alert("Tingkatan paket berhasil disimpan!");
      loadAdminData();
    });

  const annTargetType = document.getElementById("annTargetType");
  if (annTargetType) {
    annTargetType.addEventListener("change", function () {
      document.getElementById("annStudentPickerBox").style.display =
        this.value === "selected" ? "block" : "none";
      renderAnnouncementStudentPicker();
    });
  }

  document
    .getElementById("annSearchStudent")
    ?.addEventListener("input", renderAnnouncementStudentPicker);

  document
    .getElementById("annFilterJenjang")
    ?.addEventListener("change", renderAnnouncementStudentPicker);

  document
    .getElementById("annSelectAllVisible")
    ?.addEventListener("change", function () {
      const visible = getFilteredAnnouncementStudents();
      visible.forEach((u) => {
        const idStr = String(u.id);
        if (this.checked) selectedAnnouncementUserIds.add(idStr);
        else selectedAnnouncementUserIds.delete(idStr);
      });
      renderAnnouncementStudentPicker();
    });

  document
    .getElementById("formSendAnnouncement")
    ?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const targetType = document.getElementById("annTargetType").value;
      const targetIds =
        targetType === "selected"
          ? Array.from(selectedAnnouncementUserIds)
          : [];

      if (targetType === "selected" && targetIds.length === 0) {
        alert("Pilih minimal 1 siswa penerima pengumuman.");
        return;
      }

      const btn = document.getElementById("btnSendAnnouncement");
      btn.disabled = true;
      btn.textContent = "Mengirim...";

      const { data, error } = await supabaseClient.rpc(
        "admin_create_announcement",
        {
          p_username: adminUser,
          p_token: adminToken,
          p_title: document.getElementById("annTitle").value.trim(),
          p_message: document.getElementById("annMessage").value.trim(),
          p_target_type: targetType,
          p_target_user_ids: targetIds,
        },
      );

      btn.disabled = false;
      btn.textContent = "Kirim Pengumuman Sekarang";

      if (error || !data || data.status !== "success") {
        alert(
          "Gagal mengirim pengumuman: " + (data?.message || error?.message),
        );
        return;
      }

      e.target.reset();
      selectedAnnouncementUserIds.clear();
      document.getElementById("annStudentPickerBox").style.display = "none";
      alert("Pengumuman berhasil dikirim!");
      loadAdminAnnouncements();
    });

  document
    .getElementById("filterMaterialJenjang")
    .addEventListener("change", renderAdminMaterials);
  document
    .getElementById("filterMaterialSubject")
    .addEventListener("change", renderAdminMaterials);
  document
    .getElementById("searchMaterialInput")
    .addEventListener("input", renderAdminMaterials);

  document
    .getElementById("chkSelectAllMaterials")
    .addEventListener("change", function () {
      const visibleMaterials = getFilteredMaterials();
      visibleMaterials.forEach((m) => {
        const idStr = String(m.id);
        if (this.checked) selectedMaterialIds.add(idStr);
        else selectedMaterialIds.delete(idStr);
      });
      renderAdminMaterials();
    });

  document
    .getElementById("btnClearMaterialSelection")
    .addEventListener("click", () => {
      selectedMaterialIds.clear();
      renderAdminMaterials();
    });

  document
    .getElementById("btnBulkDeleteMaterials")
    .addEventListener("click", async () => {
      const idsToDelete = Array.from(selectedMaterialIds);
      if (idsToDelete.length === 0) return;

      if (
        !confirm(
          `Yakin ingin menghapus ${idsToDelete.length} materi yang dipilih secara permanen?`,
        )
      ) {
        return;
      }

      const btn = document.getElementById("btnBulkDeleteMaterials");
      btn.disabled = true;
      btn.textContent = `Menghapus (${idsToDelete.length})...`;

      let failedCount = 0;
      for (const id of idsToDelete) {
        const { error } = await supabaseClient.rpc("admin_delete_material", {
          p_username: adminUser,
          p_token: adminToken,
          p_id: id,
        });
        if (error) failedCount++;
        else selectedMaterialIds.delete(String(id));
      }

      btn.disabled = false;
      if (failedCount > 0) {
        alert(
          `${idsToDelete.length - failedCount} materi berhasil dihapus, ${failedCount} materi gagal dihapus.`,
        );
      } else {
        alert(`${idsToDelete.length} materi berhasil dihapus!`);
      }

      loadAdminData();
    });

  document
    .getElementById("filterQuizJenjang")
    .addEventListener("change", renderAdminQuizzes);
  document
    .getElementById("filterQuizSubject")
    .addEventListener("change", renderAdminQuizzes);
  document
    .getElementById("filterQuizMaterial")
    .addEventListener("change", renderAdminQuizzes);
  document
    .getElementById("searchQuizInput")
    .addEventListener("input", renderAdminQuizzes);

  document
    .getElementById("chkSelectAllQuizzes")
    ?.addEventListener("change", function () {
      const visibleQuizzes = getFilteredQuizzesForBulk();
      visibleQuizzes.forEach((q) => {
        const idStr = String(q.id);
        if (this.checked) selectedQuizIds.add(idStr);
        else selectedQuizIds.delete(idStr);
      });
      renderAdminQuizzes();
    });

  document
    .getElementById("btnClearQuizSelection")
    ?.addEventListener("click", () => {
      selectedQuizIds.clear();
      renderAdminQuizzes();
    });

  document
    .getElementById("btnBulkDeleteQuizzes")
    ?.addEventListener("click", async () => {
      const idsToDelete = Array.from(selectedQuizIds);
      if (idsToDelete.length === 0) return;

      if (
        !confirm(
          `Yakin ingin menghapus ${idsToDelete.length} soal evaluasi yang dipilih secara permanen?`,
        )
      ) {
        return;
      }

      const btn = document.getElementById("btnBulkDeleteQuizzes");
      btn.disabled = true;
      btn.textContent = `Menghapus (${idsToDelete.length})...`;

      let failedCount = 0;
      for (const id of idsToDelete) {
        const { error } = await supabaseClient.rpc("admin_delete_quiz", {
          p_username: adminUser,
          p_token: adminToken,
          p_id: id,
        });
        if (error) failedCount++;
        else selectedQuizIds.delete(String(id));
      }

      btn.disabled = false;
      if (failedCount > 0) {
        alert(
          `${idsToDelete.length - failedCount} soal berhasil dihapus, ${failedCount} soal gagal dihapus.`,
        );
      } else {
        alert(`${idsToDelete.length} soal evaluasi berhasil dihapus!`);
      }

      loadAdminData();
    });

  document
    .getElementById("filterTryoutPackage")
    .addEventListener("change", renderAdminTryouts);
  document
    .getElementById("searchTryoutQInput")
    .addEventListener("input", renderAdminTryouts);

  const allTabs = [
    "tabSiswa",
    "tabMapel",
    "tabMateri",
    "tabAksesBab",
    "tabSoal",
    "tabSimulasiAdmin",
    "tabBroadcast",
  ];
  document.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll("[data-tab]")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      allTabs.forEach((t) => {
        const el = document.getElementById(t);
        if (el) el.style.display = t === btn.dataset.tab ? "block" : "none";
      });
    });
  });

  document
    .getElementById("btnImportQuizCsv")
    .addEventListener("click", async () => {
      const matId = document.getElementById("quizMaterialId").value;
      const fileInput = document.getElementById("csvQuizFile");
      const statusEl = document.getElementById("csvQuizStatus");

      if (!matId) {
        alert(
          "Pilih Materi Target di dropdown '1. Pilih Materi Target' terlebih dahulu.",
        );
        return;
      }
      if (!fileInput.files || fileInput.files.length === 0) {
        alert("Pilih file CSV terlebih dahulu.");
        return;
      }

      const text = await fileInput.files[0].text();
      const rows = parseCsvRows(text);
      if (rows.length < 2) {
        alert("File CSV kosong atau tidak memiliki baris soal.");
        return;
      }

      const dataRows = rows.slice(1);
      statusEl.textContent = `Mengimport 0 / ${dataRows.length} soal...`;
      let successCount = 0;

      for (const cols of dataRows) {
        const payload = buildQuestionPayloadFromCsvRow(cols);
        if (!payload) continue;

        const { error } = await supabaseClient.rpc("admin_upsert_quiz", {
          p_username: adminUser,
          p_token: adminToken,
          p_id: null,
          p_material_id: matId,
          p_group_id: null,
          p_tipe_soal: payload.tipe_soal,
          p_pertanyaan: payload.pertanyaan,
          p_options: payload.options,
          p_answer_key: payload.answer_key,
          p_pembahasan: "",
        });
        if (!error) successCount++;
        statusEl.textContent = `Mengimport ${successCount} / ${dataRows.length} soal...`;
      }

      fileInput.value = "";
      statusEl.textContent = `Selesai! ${successCount} soal evaluasi berhasil diimport.`;
      loadAdminData();
    });

  document
    .getElementById("formBroadcast")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btnSaveBroadcast");
      btn.disabled = true;
      btn.textContent = "Menyimpan...";

      const { error } = await supabaseClient.rpc("admin_update_settings", {
        p_username: adminUser,
        p_token: adminToken,
        p_broadcast_title: document.getElementById("bcTitle").value.trim(),
        p_broadcast_message: document.getElementById("bcMessage").value.trim(),
        p_broadcast_active: document.getElementById("bcActive").value,
        p_admin_whatsapp: document
          .getElementById("bcWhatsapp")
          .value.replace(/[^0-9]/g, ""),
      });

      btn.disabled = false;
      btn.textContent = "Simpan Pengaturan & Kontak WA";

      if (error) {
        alert("Gagal menyimpan pengaturan: " + error.message);
        return;
      }
      alert(
        "Pengaturan pengumuman fallback & WhatsApp Admin berhasil disimpan!",
      );
      loadAdminData();
    });

  document
    .getElementById("btnResetStudentForm")
    .addEventListener("click", resetStudentForm);

  document
    .getElementById("formStudent")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btnSaveStudent");
      btn.disabled = true;
      btn.textContent = "Menyimpan...";

      const stuId = document.getElementById("stuId").value || null;
      const username = document.getElementById("stuUsername").value.trim();
      const password = document.getElementById("stuPassword").value;
      const parentPin = document.getElementById("stuParentPin").value.trim();
      const jenjang = document.getElementById("stuJenjang").value;
      const tier = document.getElementById("stuTier").value;
      const daysVal = document.getElementById("stuDays").value;
      const isActive = document.getElementById("stuIsActive").value === "true";

      const { data, error } = await supabaseClient.rpc("admin_upsert_student", {
        p_admin_user: adminUser,
        p_admin_token: adminToken,
        p_student_id: stuId,
        p_username: username,
        p_password: password,
        p_parent_pin: parentPin,
        p_jenjang: jenjang,
        p_tier: tier,
        p_tambah_hari: daysVal === "" ? null : parseInt(daysVal, 10),
      });

      btn.disabled = false;
      btn.textContent = "Simpan Akun Siswa";

      if (error || (data && data.status === "error")) {
        alert("Gagal: " + (data?.message || error?.message));
        return;
      }

      alert(
        stuId
          ? "Akun siswa berhasil diperbarui!"
          : "Siswa baru berhasil didaftarkan!",
      );
      resetStudentForm();
      loadAdminData();
    });

  document.getElementById("btnResetSubForm").addEventListener("click", () => {
    document.getElementById("formSubject").reset();
    document.getElementById("subId").value = "";
    document.getElementById("btnResetSubForm").style.display = "none";
  });

  document
    .getElementById("formSubject")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const { data, error } = await supabaseClient.rpc("admin_upsert_subject", {
        p_username: adminUser,
        p_token: adminToken,
        p_id: document.getElementById("subId").value || null,
        p_kode: document.getElementById("subKode").value.trim(),
        p_nama: document.getElementById("subNama").value.trim(),
        p_jenjang: document.getElementById("subJenjang").value,
        p_ikon: document.getElementById("subIkon").value.trim() || "MAPEL",
      });

      if (error || (data && data.success === false)) {
        alert(
          error?.message || data?.message || "Gagal menyimpan mata pelajaran.",
        );
        return;
      }

      document.getElementById("btnResetSubForm").click();
      loadAdminData();
    });

  document.getElementById("btnResetMatForm").addEventListener("click", () => {
    document.getElementById("formMaterial").reset();
    document.getElementById("matId").value = "";
    document.getElementById("matExistingPdf").value = "";
    document.getElementById("matExistingAudio").value = "";
    document.getElementById("pdfStatusText").textContent = "";
    document.getElementById("audioStatusText").textContent = "";
    const vidContainer = document.getElementById("matVideoListContainer");
    if (vidContainer) {
      vidContainer.innerHTML = "";
      addMaterialVideoRow();
    }
    document.getElementById("btnResetMatForm").style.display = "none";
  });

  document
    .getElementById("formMaterial")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btnSaveMaterial");
      btn.disabled = true;
      btn.textContent = "Mengunggah & Menyimpan...";

      let pdfPath = document.getElementById("matExistingPdf").value || null;
      const pdfFile = document.getElementById("matPdfFile").files[0];
      if (pdfFile) {
        const isHtmlFile =
          /\.html?$/i.test(pdfFile.name) || pdfFile.type === "text/html";
        const contentType = isHtmlFile
          ? "text/html; charset=utf-8"
          : pdfFile.type || "application/pdf";
        const safeName = pdfFile.name.replace(/\s+/g, "_");
        const { data: upData, error: upErr } = await supabaseClient.storage
          .from("eduversa_media")
          .upload(`pdfs/${Date.now()}_${safeName}`, pdfFile, {
            contentType,
          });
        if (upErr) {
          btn.disabled = false;
          btn.textContent = "Publish Materi";
          alert("Gagal mengunggah file modul: " + upErr.message);
          return;
        }
        if (upData) pdfPath = upData.path;
      }

      let audioPath = document.getElementById("matExistingAudio").value || null;
      const audioFile = document.getElementById("matAudioFile").files[0];
      if (audioFile) {
        const { data: upAudio } = await supabaseClient.storage
          .from("eduversa_media")
          .upload(
            `audios/${Date.now()}_${audioFile.name.replace(/\s+/g, "_")}`,
            audioFile,
          );
        if (upAudio) audioPath = upAudio.path;
      }

      const videosJson = collectMaterialVideosJson();

      await supabaseClient.rpc("admin_upsert_material", {
        p_username: adminUser,
        p_token: adminToken,
        p_id: document.getElementById("matId").value || null,
        p_subject_id: document.getElementById("matSubjectId").value,
        p_jenjang: document.getElementById("matJenjang").value,
        p_bab: document.getElementById("matBab").value.trim(),
        p_judul: document.getElementById("matJudul").value.trim(),
        p_ringkasan: document.getElementById("matRingkasan").value.trim(),
        p_konten_teks: document.getElementById("matKonten").value.trim(),
        p_pdf_path: pdfPath,
        p_video_url: videosJson,
        p_audio_path: audioPath,
        p_min_tier: "free",
      });

      btn.disabled = false;
      btn.textContent = "Publish Materi";
      document.getElementById("btnResetMatForm").click();
      alert("Materi berhasil dipublish!");
      loadAdminData();
    });

  document
    .getElementById("btnResetQuizForm")
    .addEventListener("click", resetQuizFormUI);

  document
    .getElementById("quizStructure")
    .addEventListener("change", function () {
      document.getElementById("groupStimulusBox").style.display =
        this.value === "group" ? "block" : "none";
      syncQuizNavButtons();
    });

  document
    .getElementById("quizExistingGroup")
    .addEventListener("change", function () {
      document.getElementById("newStimulusFields").style.display =
        this.value === "NEW" ? "block" : "none";
    });

  document.getElementById("quizType").addEventListener("change", function () {
    const val = this.value;
    document.getElementById("tplOptionsABCD").style.display =
      val === "category" ? "none" : "block";
    document.getElementById("tplOptionsCategory").style.display =
      val === "category" ? "block" : "none";
    document.getElementById("keySingleBox").style.display =
      val === "single_choice" ? "block" : "none";
    document.getElementById("keyMcmaBox").style.display =
      val === "mcma" ? "block" : "none";
    syncQuizNavButtons();
  });

  document.getElementById("formQuiz").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btnSaveQuiz");
    btn.disabled = true;
    btn.textContent = "Menyimpan & Mengunggah Gambar...";

    const quizId = document.getElementById("quizId").value || null;
    const matId = document.getElementById("quizMaterialId").value;
    const structure = document.getElementById("quizStructure").value;
    let groupId = null;

    if (structure === "group") {
      const grpSel = document.getElementById("quizExistingGroup").value;
      if (grpSel === "NEW") {
        const { data: gData } = await supabaseClient.rpc(
          "admin_create_question_group",
          {
            p_username: adminUser,
            p_token: adminToken,
            p_material_id: matId,
            p_judul: document.getElementById("stimJudul").value.trim(),
            p_teks: document.getElementById("stimTeks").value.trim(),
          },
        );
        if (gData && gData.id) groupId = gData.id;
      } else {
        groupId = grpSel;
      }
    }

    const qImgUrl =
      (await uploadQuestionImage("quizQuestionImg", "quiz_images")) ||
      document.getElementById("quizExistingQuestionImg").value ||
      null;

    let savedOptImgs = {};
    try {
      const rawSaved = document.getElementById("quizExistingOptImgs").value;
      if (rawSaved) savedOptImgs = JSON.parse(rawSaved);
    } catch (_) {}

    const imgA =
      (await uploadQuestionImage("optAImg", "quiz_images")) ||
      savedOptImgs.A ||
      null;
    const imgB =
      (await uploadQuestionImage("optBImg", "quiz_images")) ||
      savedOptImgs.B ||
      null;
    const imgC =
      (await uploadQuestionImage("optCImg", "quiz_images")) ||
      savedOptImgs.C ||
      null;
    const imgD =
      (await uploadQuestionImage("optDImg", "quiz_images")) ||
      savedOptImgs.D ||
      null;

    const qType = document.getElementById("quizType").value;
    let optionsData = {};
    let answerKey = null;

    if (qType === "single_choice") {
      optionsData = {
        A: document.getElementById("optA").value.trim(),
        B: document.getElementById("optB").value.trim(),
        C: document.getElementById("optC").value.trim(),
        D: document.getElementById("optD").value.trim(),
      };
      if (qImgUrl) optionsData.question_image = qImgUrl;
      if (imgA || imgB || imgC || imgD) {
        optionsData.images = { A: imgA, B: imgB, C: imgC, D: imgD };
      }
      answerKey = document.getElementById("keySingle").value;
    } else if (qType === "mcma") {
      optionsData = {
        A: document.getElementById("optA").value.trim(),
        B: document.getElementById("optB").value.trim(),
        C: document.getElementById("optC").value.trim(),
        D: document.getElementById("optD").value.trim(),
      };
      if (qImgUrl) optionsData.question_image = qImgUrl;
      if (imgA || imgB || imgC || imgD) {
        optionsData.images = { A: imgA, B: imgB, C: imgC, D: imgD };
      }
      answerKey = Array.from(
        document.querySelectorAll(".mcma-key:checked"),
      ).map((cb) => cb.value);
    } else if (qType === "category") {
      const lbl1 = document.getElementById("catLabel1").value.trim() || "Benar";
      const lbl2 = document.getElementById("catLabel2").value.trim() || "Salah";
      const s1 = document.getElementById("catStmt1").value.trim();
      const s2 = document.getElementById("catStmt2").value.trim();
      const s3 = document.getElementById("catStmt3").value.trim();
      const stmts = [s1, s2, s3].filter(Boolean);
      const ans = [
        document.getElementById("catKey1").value === "1" ? lbl1 : lbl2,
        document.getElementById("catKey2").value === "1" ? lbl1 : lbl2,
        document.getElementById("catKey3").value === "1" ? lbl1 : lbl2,
      ].slice(0, stmts.length);
      optionsData = { labels: [lbl1, lbl2], statements: stmts };
      if (qImgUrl) optionsData.question_image = qImgUrl;
      answerKey = ans;
    }

    await supabaseClient.rpc("admin_upsert_quiz", {
      p_username: adminUser,
      p_token: adminToken,
      p_id: quizId,
      p_material_id: matId,
      p_group_id: groupId,
      p_tipe_soal: qType,
      p_pertanyaan: document.getElementById("quizQuestion").value.trim(),
      p_options: optionsData,
      p_answer_key: answerKey,
      p_pembahasan: "",
    });

    btn.disabled = false;
    resetQuizFormUI();
    alert(
      quizId
        ? "Soal evaluasi berhasil diperbarui!"
        : "Soal evaluasi berhasil disimpan!",
    );
    loadAdminData();
  });

  document
    .getElementById("btnResetTryoutQForm")
    .addEventListener("click", resetTryoutQuestionFormUI);

  document
    .getElementById("tqPackageId")
    .addEventListener("change", updateTryoutMaterialOptions);

  document
    .getElementById("tqStructure")
    .addEventListener("change", function () {
      document.getElementById("tqStimulusBox").style.display =
        this.value === "group" ? "block" : "none";
    });
  document
    .getElementById("tqExistingGroup")
    .addEventListener("change", function () {
      document.getElementById("tqNewStimFields").style.display =
        this.value === "NEW" ? "block" : "none";
    });
  document.getElementById("tqType").addEventListener("change", function () {
    const val = this.value;
    document.getElementById("tqTplABCD").style.display =
      val === "category" ? "none" : "block";
    document.getElementById("tqTplCategory").style.display =
      val === "category" ? "block" : "none";
    document.getElementById("tqKeySingleBox").style.display =
      val === "single_choice" ? "block" : "none";
    document.getElementById("tqKeyMcmaBox").style.display =
      val === "mcma" ? "block" : "none";
  });

  document
    .getElementById("formTryoutPkg")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const { data, error } = await supabaseClient.rpc(
        "admin_create_tryout_package",
        {
          p_username: adminUser,
          p_token: adminToken,
          p_subject_id: document.getElementById("pkgSubjectId").value,
          p_jenjang: document.getElementById("pkgJenjang").value,
          p_nama_paket: document.getElementById("pkgName").value.trim(),
          p_durasi_menit: parseInt(
            document.getElementById("pkgDuration").value,
            10,
          ),
          p_min_tier: document.getElementById("pkgTier").value,
        },
      );

      if (error || (data && data.status === "error")) {
        alert(
          "Gagal membuat Bank Simulasi: " + (data?.message || error?.message),
        );
        return;
      }

      e.target.reset();
      alert("Bank Simulasi berhasil dibuat!");
      loadAdminData();
    });

  document
    .getElementById("formTryoutQuestion")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const tqId = document.getElementById("tqId").value || null;
      const pkgId = document.getElementById("tqPackageId").value;
      const matId = document.getElementById("tqMaterialId").value;
      if (!pkgId || !matId) {
        alert("Pastikan Bank Simulasi dan Bab/Materi terkait sudah dipilih.");
        return;
      }

      const btn = document.getElementById("btnSaveTryoutQ");
      btn.disabled = true;
      btn.textContent = "Menyimpan & Mengunggah Gambar...";

      const selectedMat = (adminData.materials || []).find(
        (m) => m.id === matId,
      );
      const topikName = selectedMat
        ? `${selectedMat.bab} - ${selectedMat.judul}`
        : "Umum";

      const struct = document.getElementById("tqStructure").value;
      let groupId = null;

      if (struct === "group") {
        const gSel = document.getElementById("tqExistingGroup").value;
        if (gSel === "NEW") {
          const { data: gData } = await supabaseClient.rpc(
            "admin_create_tryout_group",
            {
              p_username: adminUser,
              p_token: adminToken,
              p_package_id: pkgId,
              p_judul: document.getElementById("tqStimJudul").value.trim(),
              p_teks: document.getElementById("tqStimTeks").value.trim(),
            },
          );
          if (gData && gData.id) groupId = gData.id;
        } else {
          groupId = gSel;
        }
      }

      const qImgUrl =
        (await uploadQuestionImage("tqQuestionImg", "tryout_images")) ||
        document.getElementById("tqExistingQuestionImg").value ||
        null;

      let savedOptImgs = {};
      try {
        const rawSaved = document.getElementById("tqExistingOptImgs").value;
        if (rawSaved) savedOptImgs = JSON.parse(rawSaved);
      } catch (_) {}

      const imgA =
        (await uploadQuestionImage("tqOptAImg", "tryout_images")) ||
        savedOptImgs.A ||
        null;
      const imgB =
        (await uploadQuestionImage("tqOptBImg", "tryout_images")) ||
        savedOptImgs.B ||
        null;
      const imgC =
        (await uploadQuestionImage("tqOptCImg", "tryout_images")) ||
        savedOptImgs.C ||
        null;
      const imgD =
        (await uploadQuestionImage("tqOptDImg", "tryout_images")) ||
        savedOptImgs.D ||
        null;

      const qType = document.getElementById("tqType").value;
      let opts = {};
      let ans = null;

      if (qType === "single_choice") {
        opts = {
          A: document.getElementById("tqOptA").value.trim(),
          B: document.getElementById("tqOptB").value.trim(),
          C: document.getElementById("tqOptC").value.trim(),
          D: document.getElementById("tqOptD").value.trim(),
        };
        if (qImgUrl) opts.question_image = qImgUrl;
        if (imgA || imgB || imgC || imgD) {
          opts.images = { A: imgA, B: imgB, C: imgC, D: imgD };
        }
        ans = document.getElementById("tqKeySingle").value;
      } else if (qType === "mcma") {
        opts = {
          A: document.getElementById("tqOptA").value.trim(),
          B: document.getElementById("tqOptB").value.trim(),
          C: document.getElementById("tqOptC").value.trim(),
          D: document.getElementById("tqOptD").value.trim(),
        };
        if (qImgUrl) opts.question_image = qImgUrl;
        if (imgA || imgB || imgC || imgD) {
          opts.images = { A: imgA, B: imgB, C: imgC, D: imgD };
        }
        ans = Array.from(document.querySelectorAll(".tq-mcma:checked")).map(
          (cb) => cb.value,
        );
      } else if (qType === "category") {
        const s1 = document.getElementById("tqCatStmt1").value.trim();
        const s2 = document.getElementById("tqCatStmt2").value.trim();
        const s3 = document.getElementById("tqCatStmt3").value.trim();
        const stmts = [s1, s2, s3].filter(Boolean);
        ans = [
          document.getElementById("tqCatKey1").value,
          document.getElementById("tqCatKey2").value,
          document.getElementById("tqCatKey3").value,
        ].slice(0, stmts.length);
        opts = { labels: ["Benar", "Salah"], statements: stmts };
        if (qImgUrl) opts.question_image = qImgUrl;
      }

      if (tqId) {
        await supabaseClient.rpc("admin_delete_tryout_question", {
          p_username: adminUser,
          p_token: adminToken,
          p_id: tqId,
        });
      }

      await supabaseClient.rpc("admin_insert_tryout_question", {
        p_username: adminUser,
        p_token: adminToken,
        p_package_id: pkgId,
        p_group_id: groupId,
        p_material_id: matId,
        p_topik: topikName,
        p_tipe_soal: qType,
        p_pertanyaan: document.getElementById("tqPertanyaan").value.trim(),
        p_options: opts,
        p_answer_key: ans,
        p_pembahasan: document.getElementById("tqPembahasan").value.trim(),
      });

      btn.disabled = false;
      resetTryoutQuestionFormUI();
      alert(
        tqId
          ? "Soal simulasi berhasil diperbarui!"
          : "Soal simulasi berhasil ditambahkan!",
      );
      loadAdminData();
    });

  document.getElementById("btnAdminLogout").addEventListener("click", () => {
    localStorage.clear();
    window.location.href = "index.html";
  });
});
