const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);

const adminUser = localStorage.getItem("eduversa_username");
const adminToken = localStorage.getItem("eduversa_admin_token");

let adminData = { subjects: [], materials: [], users: [] };

async function loadAdminData() {
  if (!adminUser || !adminToken) {
    window.location.href = "index.html";
    return;
  }

  const { data } = await supabaseClient.rpc("admin_get_all_data", {
    p_username: adminUser,
    p_token: adminToken,
  });

  if (!data || !data.valid) {
    window.location.href = "index.html";
    return;
  }

  adminData = data;
  renderAdminSubjects();
  renderAdminMaterials();
  renderAdminStudents();
}

function renderAdminSubjects() {
  const list = document.getElementById("listSubjectsAdmin");
  const select = document.getElementById("matSubjectId");
  list.innerHTML = "";
  select.innerHTML = "";

  adminData.subjects.forEach((s) => {
    select.innerHTML += `<option value="${s.id}">${s.nama_mapel} (${s.jenjang})</option>`;
    list.innerHTML += `
            <div class="tryout-item">
                <div>
                    <strong>${s.ikon} ${s.nama_mapel}</strong> (${s.kode_mapel})
                    <div style="font-size:0.75rem;color:#64748B;">Jenjang: ${s.jenjang}</div>
                </div>
                <div style="display:flex;gap:6px;">
                    <button type="button" onclick="editSubject('${s.id}')" style="padding:4px 8px;border-radius:6px;border:1px solid #1565C0;background:white;color:#1565C0;cursor:pointer;">Edit</button>
                    <button type="button" onclick="deleteSubject('${s.id}')" style="padding:4px 8px;border-radius:6px;border:none;background:#FEE2E2;color:#DC2626;cursor:pointer;">Hapus</button>
                </div>
            </div>
        `;
  });
}

window.editSubject = (id) => {
  const s = adminData.subjects.find((x) => x.id === id);
  if (!s) return;
  document.getElementById("subId").value = s.id;
  document.getElementById("subKode").value = s.kode_mapel;
  document.getElementById("subNama").value = s.nama_mapel;
  document.getElementById("subJenjang").value = s.jenjang;
  document.getElementById("subIkon").value = s.ikon;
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

function renderAdminMaterials() {
  const list = document.getElementById("listMaterialsAdmin");
  list.innerHTML = adminData.materials
    .map(
      (m) => `
        <div class="tryout-item">
            <div>
                <span class="badge badge-${m.min_tier}">${m.jenjang} • ${m.min_tier}</span>
                <div style="font-weight:700;font-size:0.88rem;margin-top:4px;">${m.judul}</div>
                <div style="font-size:0.75rem;color:#64748B;">${m.bab}</div>
            </div>
            <div style="display:flex;gap:6px;">
                <button type="button" onclick="editMaterial('${m.id}')" style="padding:4px 8px;border-radius:6px;border:1px solid #1565C0;background:white;color:#1565C0;cursor:pointer;">Edit</button>
                <button type="button" onclick="deleteMaterial('${m.id}')" style="padding:4px 8px;border-radius:6px;border:none;background:#FEE2E2;color:#DC2626;cursor:pointer;">Hapus</button>
            </div>
        </div>
    `,
    )
    .join("");
}

window.editMaterial = (id) => {
  const m = adminData.materials.find((x) => x.id === id);
  if (!m) return;
  document.getElementById("matId").value = m.id;
  document.getElementById("matSubjectId").value = m.subject_id;
  document.getElementById("matJenjang").value = m.jenjang;
  document.getElementById("matBab").value = m.bab;
  document.getElementById("matJudul").value = m.judul;
  document.getElementById("matRingkasan").value = m.ringkasan || "";
  document.getElementById("matKonten").value = m.konten_teks || "";
  document.getElementById("matVideoUrl").value = m.video_url || "";
  document.getElementById("matExistingPdf").value = m.pdf_path || "";
  document.getElementById("matExistingAudio").value = m.audio_path || "";
  document.getElementById("matTier").value = m.min_tier;
  window.scrollTo({ top: 0, behavior: "smooth" });
};

window.deleteMaterial = async (id) => {
  if (!confirm("Hapus materi ini?")) return;
  await supabaseClient.rpc("admin_delete_material", {
    p_username: adminUser,
    p_token: adminToken,
    p_id: id,
  });
  loadAdminData();
};

function renderAdminStudents() {
  const list = document.getElementById("listStudentsAdmin");
  list.innerHTML = adminData.users
    .map(
      (u) => `
        <div class="tryout-item">
            <div>
                <strong>${u.nama_siswa || u.username}</strong> (${u.jenjang} • ${u.tier.toUpperCase()})
                <div style="font-size:0.75rem;color:#64748B;">User: ${u.username}</div>
            </div>
            <button type="button" onclick="toggleReset('${u.id}', ${!u.allow_device_reset})" 
                style="padding:6px 10px;border-radius:8px;border:none;font-size:0.75rem;font-weight:700;cursor:pointer;
                background:${u.allow_device_reset ? "#DCFCE7" : "#F1F5F9"};color:${u.allow_device_reset ? "#16A34A" : "#475569"};">
                ${u.allow_device_reset ? "✅ Izin Ganti HP Aktif" : "Izinkan Ganti HP"}
            </button>
        </div>
    `,
    )
    .join("");
}

window.toggleReset = async (studentId, allow) => {
  await supabaseClient.rpc("admin_toggle_device_reset", {
    p_username: adminUser,
    p_token: adminToken,
    p_student_id: studentId,
    p_allow: allow,
  });
  loadAdminData();
};

document.addEventListener("DOMContentLoaded", () => {
  loadAdminData();

  // Switch Tabs Admin
  document.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll("[data-tab]")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      ["tabMapel", "tabMateri", "tabSiswa"].forEach((t) => {
        document.getElementById(t).style.display =
          t === btn.dataset.tab ? "block" : "none";
      });
    });
  });

  // Submit Mapel
  document
    .getElementById("formSubject")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = document.getElementById("subId").value || null;
      await supabaseClient.rpc("admin_upsert_subject", {
        p_username: adminUser,
        p_token: adminToken,
        p_id: id,
        p_kode: document.getElementById("subKode").value.toUpperCase(),
        p_nama: document.getElementById("subNama").value,
        p_jenjang: document.getElementById("subJenjang").value,
        p_ikon: document.getElementById("subIkon").value || "📘",
        p_urutan: 1,
      });
      e.target.reset();
      document.getElementById("subId").value = "";
      loadAdminData();
    });

  // Submit Materi + Upload PDF/Audio ke Storage
  document
    .getElementById("formMaterial")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btnSaveMaterial");
      btn.disabled = true;
      btn.textContent = "Mengunggah & Menyimpan...";

      let pdfPath = document.getElementById("matExistingPdf").value || null;
      let audioPath = document.getElementById("matExistingAudio").value || null;

      const pdfFile = document.getElementById("matPdfFile").files[0];
      if (pdfFile) {
        const fileName = `pdf/${Date.now()}_${pdfFile.name.replace(/\s+/g, "_")}`;
        const { data } = await supabaseClient.storage
          .from("eduversa_media")
          .upload(fileName, pdfFile);
        if (data) pdfPath = data.path;
      }

      const audioFile = document.getElementById("matAudioFile").files[0];
      if (audioFile) {
        const fileName = `audio/${Date.now()}_${audioFile.name.replace(/\s+/g, "_")}`;
        const { data } = await supabaseClient.storage
          .from("eduversa_media")
          .upload(fileName, audioFile);
        if (data) audioPath = data.path;
      }

      await supabaseClient.rpc("admin_upsert_material", {
        p_username: adminUser,
        p_token: adminToken,
        p_id: document.getElementById("matId").value || null,
        p_subject_id: document.getElementById("matSubjectId").value,
        p_jenjang: document.getElementById("matJenjang").value,
        p_bab: document.getElementById("matBab").value,
        p_judul: document.getElementById("matJudul").value,
        p_ringkasan: document.getElementById("matRingkasan").value,
        p_konten_teks: document.getElementById("matKonten").value,
        p_video_url: document.getElementById("matVideoUrl").value || null,
        p_pdf_path: pdfPath,
        p_audio_path: audioPath,
        p_min_tier: document.getElementById("matTier").value,
      });

      btn.disabled = false;
      btn.textContent = "Publish Materi";
      e.target.reset();
      document.getElementById("matId").value = "";
      document.getElementById("matExistingPdf").value = "";
      document.getElementById("matExistingAudio").value = "";
      alert("Materi berhasil disimpan & dipublikasikan!");
      loadAdminData();
    });

  document.getElementById("btnAdminLogout").addEventListener("click", () => {
    localStorage.removeItem("eduversa_admin_token");
    window.location.href = "index.html";
  });
});
