const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);

const username = localStorage.getItem("eduversa_username");
const token = localStorage.getItem("eduversa_token");
const deviceId = localStorage.getItem("eduversa_device_id");

let allSubjects = [];
let allMaterials = [];
let activeSubjectId = null;
let selectedMaterialId = null;

async function setupUpgradeLink() {
  try {
    const res = await fetch("data/app-config.json");
    const cfg = await res.json();
    const btnUpgrade = document.getElementById("btnUpgradeWa");
    btnUpgrade.href = `https://wa.me/${cfg.adminWhatsappNumber}?text=${encodeURIComponent(cfg.upgradeMessage)}`;
  } catch (e) {}
}

function updateProgressUI() {
  const total = allMaterials.length;
  const selesai = allMaterials.filter((m) => m.is_completed).length;
  const persen = total === 0 ? 0 : Math.round((selesai / total) * 100);

  document.getElementById("progressText").textContent =
    `${persen}% (${selesai}/${total})`;
  document.getElementById("progressFill").style.width = `${persen}%`;
}

function renderSubjects() {
  const tabsContainer = document.getElementById("subjectTabs");
  tabsContainer.innerHTML = "";

  allSubjects.forEach((sub, idx) => {
    const btn = document.createElement("button");
    btn.className = `subject-tab ${sub.id === activeSubjectId ? "active" : ""}`;
    btn.textContent = sub.nama_mapel;
    btn.onclick = () => {
      activeSubjectId = sub.id;
      renderSubjects();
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
      '<p style="text-align:center;color:#64748B;font-size:0.85rem;">Belum ada materi untuk mata pelajaran ini.</p>';
    return;
  }

  listContainer.innerHTML = "";
  filtered.forEach((mat) => {
    const card = document.createElement("div");
    card.className = `material-card ${mat.is_locked ? "locked" : ""} ${mat.is_completed ? "completed" : ""}`;

    const badgeClass = `badge-${mat.min_tier}`;
    const statusLabel = mat.is_locked
      ? `🔒 Paket ${mat.min_tier.toUpperCase()}`
      : mat.is_completed
        ? "✅ Selesai"
        : `Paket ${mat.min_tier.toUpperCase()}`;

    card.innerHTML = `
            <div class="material-top">
                <span class="material-bab">${mat.bab}</span>
                <span class="badge ${badgeClass}">${statusLabel}</span>
            </div>
            <div class="material-title">${mat.judul}</div>
            <div class="material-desc">${mat.ringkasan}</div>
            <button type="button" class="btn ${mat.is_locked ? "btn-gold" : "btn-primary"} btn-sm">
                ${mat.is_locked ? "Terkunci - Upgrade Paket" : "Buka Materi"}
            </button>
        `;

    card.querySelector("button").onclick = () => {
      if (mat.is_locked) {
        alert(
          `Materi ini khusus pengguna paket ${mat.min_tier.toUpperCase()}. Silakan hubungi Admin via WhatsApp untuk upgrade paket.`,
        );
        return;
      }
      openMaterialModal(mat);
    };

    listContainer.appendChild(card);
  });
}

function openMaterialModal(mat) {
  selectedMaterialId = mat.id;
  document.getElementById("modalBab").textContent = mat.bab;
  document.getElementById("modalJudul").textContent = mat.judul;
  document.getElementById("modalKonten").textContent = mat.konten_lengkap;

  const btnDone = document.getElementById("btnMarkDone");
  btnDone.textContent = mat.is_completed
    ? "Sudah Selesai Dipelajari"
    : "Tandai Selesai Dipelajari";
  btnDone.disabled = mat.is_completed;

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
    if (data?.reason === "expired") {
      alert(
        "Masa aktif paket 3 bulan Anda telah berakhir. Silakan hubungi WhatsApp Admin untuk perpanjangan.",
      );
    }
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

  allSubjects = data.subjects;
  allMaterials = data.materials;
  if (allSubjects.length > 0) {
    activeSubjectId = allSubjects[0].id;
  }

  updateProgressUI();
  renderSubjects();
  renderMaterials();
}

document.addEventListener("DOMContentLoaded", () => {
  initBeranda();

  document.getElementById("btnCloseModal").addEventListener("click", () => {
    document.getElementById("materialModal").style.display = "none";
  });

  document.getElementById("btnMarkDone").addEventListener("click", async () => {
    if (!selectedMaterialId) return;
    const btnDone = document.getElementById("btnMarkDone");
    btnDone.disabled = true;
    btnDone.textContent = "Menyimpan...";

    const { data } = await supabaseClient.rpc("mark_material_done", {
      p_username: username,
      p_token: token,
      p_device_id: deviceId,
      p_material_id: selectedMaterialId,
    });

    if (data && data.status === "success") {
      const target = allMaterials.find((m) => m.id === selectedMaterialId);
      if (target) target.is_completed = true;
      updateProgressUI();
      renderMaterials();
      document.getElementById("materialModal").style.display = "none";
    }
  });

  document.getElementById("btnLogout").addEventListener("click", () => {
    localStorage.removeItem("eduversa_token");
    localStorage.removeItem("eduversa_username");
    window.location.href = "index.html";
  });
});
