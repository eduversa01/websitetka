const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);

const adminUser = localStorage.getItem("eduversa_username");
const adminToken = localStorage.getItem("eduversa_admin_token");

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

// Helper Upload Gambar Soal/Opsi ke Supabase Storage (Bucket eduversa_media)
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

  const { data, error } = await supabaseClient.rpc("admin_get_all_data", {
    p_username: adminUser,
    p_token: adminToken,
  });

  if (error || !data || !data.valid) {
    window.location.href = "index.html";
    return;
  }

  adminData = data;
  renderAdminStudents();
  renderAdminSubjects();
  renderAdminMaterials();
  renderAdminQuizzes();
  renderAdminTryouts();
}

// Helper Menghitung Status Online / Terakhir Aktif Siswa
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

// 1. MANAJEMEN SISWA (DENGAN STATUS AKTIF/NONAKTIF & KEHADIRAN ONLINE)
function renderAdminStudents() {
  const list = document.getElementById("listStudentsAdmin");
  const users = adminData.users || [];

  const keyword = (
    document.getElementById("searchStudentInput")?.value || ""
  ).toLowerCase();
  const statusFilter =
    document.getElementById("filterStudentStatus")?.value || "ALL";

  let onlineCount = 0;
  let activeCount = 0;
  let inactiveCount = 0;

  const enriched = users.map((u) => {
    const isActive = u.is_active !== false;
    const presence = getStudentPresenceInfo(u);

    if (presence.isOnline && isActive) onlineCount++;
    if (isActive) activeCount++;
    else inactiveCount++;

    return { ...u, isActive, presence };
  });

  document.getElementById("statTotalSiswa").textContent = users.length;
  document.getElementById("statOnlineSiswa").textContent = onlineCount;
  document.getElementById("statAktifSiswa").textContent = activeCount;
  document.getElementById("statNonaktifSiswa").textContent = inactiveCount;

  const filtered = enriched.filter((u) => {
    const matchText =
      (u.username || "").toLowerCase().includes(keyword) ||
      (u.nama_siswa || "").toLowerCase().includes(keyword);

    if (!matchText) return false;
    if (statusFilter === "ONLINE") return u.presence.isOnline && u.isActive;
    if (statusFilter === "ACTIVE") return u.isActive;
    if (statusFilter === "INACTIVE") return !u.isActive;
    return true;
  });

  if (filtered.length === 0) {
    list.innerHTML =
      '<p style="text-align:center;color:#64748B;font-size:0.84rem;padding:12px;">Tidak ada data siswa yang sesuai.</p>';
    return;
  }

  list.innerHTML = filtered
    .map((u) => {
      const expDate = u.expired_at
        ? new Date(u.expired_at).toLocaleDateString("id-ID", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        : "-";

      const cardBg = u.isActive ? "#FFFFFF" : "#FEF2F2";
      const borderColor = u.isActive ? "#E2E8F0" : "#FECACA";
      const activeBadge = u.isActive
        ? `<span style="background:#DCFCE7;color:#166534;font-size:0.65rem;font-weight:700;padding:2px 6px;border-radius:4px;">AKTIF</span>`
        : `<span style="background:#FEE2E2;color:#991B1B;font-size:0.65rem;font-weight:700;padding:2px 6px;border-radius:4px;">NONAKTIF</span>`;

      const toggleStyle = u.isActive
        ? "border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;"
        : "border:1px solid #A7F3D0;background:#ECFDF5;color:#059669;";
      const toggleLabel = u.isActive ? "Nonaktifkan Akun" : "Aktifkan Akun";

      return `
        <div class="tryout-item" style="flex-direction:column;align-items:stretch;gap:8px;border:1px solid ${borderColor};background:${cardBg};border-radius:8px;padding:12px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
            <div>
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                <strong style="font-size:0.9rem;color:#0F172A;">${u.nama_siswa || u.username}</strong>
                ${activeBadge}
                <span class="badge badge-${u.tier}">${u.jenjang} • ${u.tier.toUpperCase()}</span>
              </div>
              <div style="font-size:0.74rem;color:#475569;margin-top:3px;">User: <strong>${u.username}</strong> | PIN Ortu: <strong>${u.parent_pin || "-"}</strong></div>
              <div style="font-size:0.71rem;color:#64748B;margin-top:2px;">Paket aktif s.d.: ${expDate}</div>
              <div style="display:inline-flex;align-items:center;gap:5px;margin-top:5px;font-size:0.72rem;font-weight:600;color:${u.presence.textColor};">
                <span style="width:7px;height:7px;border-radius:50%;background:${u.presence.dotColor};display:inline-block;"></span>
                ${u.presence.label}
              </div>
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;border-top:1px solid #F1F5F9;padding-top:8px;">
            <button type="button" onclick="toggleStudentActive('${u.id}', ${!u.isActive})"
              style="padding:5px 9px;border-radius:6px;${toggleStyle}font-size:0.73rem;font-weight:700;cursor:pointer;">
              ${toggleLabel}
            </button>
            <button type="button" onclick="toggleReset('${u.id}', ${!u.allow_device_reset})" 
              style="flex:1;padding:5px 8px;border-radius:6px;border:1px solid ${u.allow_device_reset ? "#A7F3D0" : "#CBD5E1"};font-size:0.73rem;font-weight:600;cursor:pointer;
              background:${u.allow_device_reset ? "#ECFDF5" : "#F8FAFC"};color:${u.allow_device_reset ? "#059669" : "#334155"};">
              ${u.allow_device_reset ? "Izin Ganti HP Aktif" : "Izinkan Ganti HP"}
            </button>
            <button type="button" onclick="editStudent('${u.id}')" style="padding:5px 10px;border-radius:6px;border:1px solid #CBD5E1;background:white;color:#0F172A;font-size:0.73rem;font-weight:600;cursor:pointer;">Edit</button>
            <button type="button" onclick="deleteStudent('${u.id}', '${u.username}')" style="padding:5px 10px;border-radius:6px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;font-size:0.73rem;font-weight:600;cursor:pointer;">Hapus</button>
          </div>
        </div>
      `;
    })
    .join("");
}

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
  document.getElementById("stuDays").value = 0;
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
  list.innerHTML = "";
  select.innerHTML = "";

  adminData.subjects.forEach((s) => {
    select.innerHTML += `<option value="${s.id}">${s.nama_mapel} (${s.jenjang})</option>`;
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

// 3. MANAJEMEN MATERI MULTIMEDIA (PDF & HTML INTERAKTIF)
function renderAdminMaterials() {
  const list = document.getElementById("listMaterialsAdmin");
  const quizMatSelect = document.getElementById("quizMaterialId");
  quizMatSelect.innerHTML = "";

  if (adminData.materials.length === 0) {
    quizMatSelect.innerHTML =
      '<option value="">-- Belum ada materi (buat di tab Materi dulu) --</option>';
    list.innerHTML =
      '<p style="text-align:center;color:#64748B;font-size:0.84rem;">Belum ada materi yang dibuat.</p>';
    return;
  }

  adminData.materials.forEach((m) => {
    quizMatSelect.innerHTML += `<option value="${m.id}">[${m.jenjang}] ${m.bab} - ${m.judul}</option>`;
  });

  list.innerHTML = adminData.materials
    .map((m) => {
      const isHtmlDoc = m.pdf_path && /\.html?$/i.test(m.pdf_path);
      const mediaTags = [
        m.pdf_path ? (isHtmlDoc ? "HTML Interaktif" : "PDF") : "",
        m.video_url ? "Video" : "",
        m.audio_path ? "Audio" : "",
      ]
        .filter(Boolean)
        .join(" • ");

      return `
        <div class="tryout-item" style="border:1px solid #E2E8F0;border-radius:8px;padding:12px;">
          <div>
            <span class="badge badge-${m.min_tier}">${m.jenjang} • ${m.min_tier.toUpperCase()}</span>
            <div style="font-weight:700;font-size:0.88rem;color:#0F172A;margin-top:4px;">${m.judul}</div>
            <div style="font-size:0.73rem;color:#64748B;margin-top:2px;">${m.bab} ${mediaTags ? `• ${mediaTags}` : ""}</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" onclick="editMaterial('${m.id}')" style="padding:5px 9px;border-radius:6px;border:1px solid #CBD5E1;background:white;color:#0F172A;font-size:0.73rem;font-weight:600;cursor:pointer;">Edit</button>
            <button type="button" onclick="deleteMaterial('${m.id}')" style="padding:5px 9px;border-radius:6px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;font-size:0.73rem;font-weight:600;cursor:pointer;">Hapus</button>
          </div>
        </div>
      `;
    })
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

  const isHtmlSaved = m.pdf_path && /\.html?$/i.test(m.pdf_path);
  document.getElementById("pdfStatusText").textContent = m.pdf_path
    ? `File ${isHtmlSaved ? "HTML Interaktif" : "PDF"} tersimpan (upload baru untuk mengganti)`
    : "";

  document.getElementById("matExistingAudio").value = m.audio_path || "";
  document.getElementById("audioStatusText").textContent = m.audio_path
    ? "File Audio tersimpan"
    : "";
  document.getElementById("matTier").value = m.min_tier;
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
  loadAdminData();
};

// 4. MANAJEMEN SOAL EVALUASI BAB
function renderAdminQuizzes() {
  const groupSelect = document.getElementById("quizExistingGroup");
  groupSelect.innerHTML =
    '<option value="NEW">+ Buat Stimulus Bacaan Baru</option>';
  (adminData.groups || []).forEach((g) => {
    groupSelect.innerHTML += `<option value="${g.id}">Grup: ${g.judul_stimulus}</option>`;
  });

  const list = document.getElementById("listQuizzesAdmin");
  if (!adminData.quizzes || adminData.quizzes.length === 0) {
    list.innerHTML =
      '<p style="text-align:center;color:#64748B;font-size:0.84rem;">Belum ada soal evaluasi bab.</p>';
    return;
  }

  list.innerHTML = adminData.quizzes
    .map((q) => {
      const mat = adminData.materials.find((m) => m.id === q.material_id);
      const hasImg =
        q.options_data &&
        (q.options_data.question_image || q.options_data.images);
      return `
        <div class="tryout-item" style="border:1px solid #E2E8F0;border-radius:8px;padding:12px;">
          <div>
            <span class="badge badge-basic">${q.tipe_soal} ${q.group_id ? "• GRUP" : ""} ${hasImg ? "• BERGAMBAR" : ""}</span>
            <div style="font-weight:700;font-size:0.84rem;color:#0F172A;margin-top:4px;">${q.pertanyaan}</div>
            <div style="font-size:0.72rem;color:#64748B;margin-top:2px;">Materi: ${mat ? `${mat.bab} - ${mat.judul}` : "-"}</div>
          </div>
          <button type="button" onclick="deleteQuiz('${q.id}')" style="padding:5px 9px;border-radius:6px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;font-size:0.73rem;font-weight:600;cursor:pointer;">Hapus</button>
        </div>
      `;
    })
    .join("");
}

window.deleteQuiz = async (id) => {
  if (!confirm("Hapus soal evaluasi ini?")) return;
  await supabaseClient.rpc("admin_delete_quiz", {
    p_username: adminUser,
    p_token: adminToken,
    p_id: id,
  });
  loadAdminData();
};

function resetQuizFormUI() {
  document.getElementById("formQuiz").reset();
  document.getElementById("groupStimulusBox").style.display = "none";
  document.getElementById("newStimulusFields").style.display = "block";
  document.getElementById("tplOptionsABCD").style.display = "block";
  document.getElementById("keySingleBox").style.display = "block";
  document.getElementById("keyMcmaBox").style.display = "none";
  document.getElementById("tplOptionsCategory").style.display = "none";
}

// 5. MANAJEMEN BANK SIMULASI TKA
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

function renderAdminTryouts() {
  const pkgSubSelect = document.getElementById("pkgSubjectId");
  pkgSubSelect.innerHTML = (adminData.subjects || [])
    .map((s) => `<option value="${s.id}">${s.nama_mapel}</option>`)
    .join("");

  const tqPkgSelect = document.getElementById("tqPackageId");
  const pkgs = adminData.tryout_packages || [];
  tqPkgSelect.innerHTML =
    pkgs.length > 0
      ? pkgs
          .map(
            (p) =>
              `<option value="${p.id}">[${p.jenjang}] ${p.nama_paket} (${p.durasi_menit} mnt)</option>`,
          )
          .join("")
      : '<option value="">-- Buat Bank Simulasi dulu di Form 1 --</option>';

  updateTryoutMaterialOptions();

  const tqGrpSelect = document.getElementById("tqExistingGroup");
  tqGrpSelect.innerHTML =
    '<option value="NEW">+ Buat Stimulus Bacaan Baru</option>' +
    (adminData.tryout_groups || [])
      .map((g) => `<option value="${g.id}">Grup: ${g.judul_stimulus}</option>`)
      .join("");

  const listPkgs = document.getElementById("listTryoutPackagesAdmin");
  listPkgs.innerHTML =
    pkgs.length > 0
      ? pkgs
          .map((p) => {
            const sub = adminData.subjects.find((s) => s.id === p.subject_id);
            const jmlSoal = (adminData.tryout_questions || []).filter(
              (q) => q.package_id === p.id,
            ).length;
            return `
              <div class="tryout-item" style="border:1px solid #E2E8F0;border-radius:8px;padding:12px;">
                <div>
                  <span class="badge badge-${p.min_tier}">${p.jenjang} • ${p.min_tier.toUpperCase()} • ${p.durasi_menit} Menit</span>
                  <div style="font-weight:700;font-size:0.88rem;color:#0F172A;margin-top:4px;">${p.nama_paket}</div>
                  <div style="font-size:0.72rem;color:#64748B;margin-top:2px;">Mapel: ${sub ? sub.nama_mapel : "-"} • Total: ${jmlSoal} Soal</div>
                </div>
                <button type="button" onclick="deleteTryoutPkg('${p.id}')" style="padding:5px 9px;border-radius:6px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;font-size:0.73rem;font-weight:600;cursor:pointer;">Hapus</button>
              </div>
            `;
          })
          .join("")
      : '<p style="text-align:center;color:#64748B;font-size:0.84rem;">Belum ada bank simulasi TKA.</p>';

  const tqs = adminData.tryout_questions || [];
  document.getElementById("listTryoutQuestionsAdmin").innerHTML =
    tqs.length > 0
      ? tqs
          .map((q) => {
            const pkg = pkgs.find((p) => p.id === q.package_id);
            const hasImg =
              q.options_data &&
              (q.options_data.question_image || q.options_data.images);
            return `
              <div class="tryout-item" style="border:1px solid #E2E8F0;border-radius:8px;padding:12px;">
                <div>
                  <span class="badge badge-basic">${q.tipe_soal} • ${q.topik_materi} ${hasImg ? "• BERGAMBAR" : ""}</span>
                  <div style="font-size:0.82rem;font-weight:600;color:#0F172A;margin-top:4px;">${q.pertanyaan}</div>
                  <div style="font-size:0.72rem;color:#64748B;margin-top:2px;">Paket: ${pkg ? pkg.nama_paket : "-"}</div>
                </div>
                <button type="button" onclick="deleteTryoutQ('${q.id}')" style="padding:5px 9px;border-radius:6px;border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;font-size:0.73rem;font-weight:600;cursor:pointer;">Hapus</button>
              </div>
            `;
          })
          .join("")
      : '<p style="text-align:center;color:#64748B;font-size:0.84rem;">Belum ada soal di bank simulasi.</p>';
}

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
  loadAdminData();
};

function resetTryoutQuestionFormUI() {
  document.getElementById("formTryoutQuestion").reset();
  document.getElementById("tqStimulusBox").style.display = "none";
  document.getElementById("tqNewStimFields").style.display = "block";
  document.getElementById("tqTplABCD").style.display = "block";
  document.getElementById("tqKeySingleBox").style.display = "block";
  document.getElementById("tqKeyMcmaBox").style.display = "none";
  document.getElementById("tqTplCategory").style.display = "none";
  updateTryoutMaterialOptions();
}

document.addEventListener("DOMContentLoaded", () => {
  loadAdminData();

  // Auto-refresh status online setiap 30 detik
  setInterval(loadAdminData, 30000);

  document
    .getElementById("searchStudentInput")
    .addEventListener("input", renderAdminStudents);
  document
    .getElementById("filterStudentStatus")
    .addEventListener("change", renderAdminStudents);
  document
    .getElementById("btnRefreshStudents")
    .addEventListener("click", loadAdminData);

  const allTabs = [
    "tabSiswa",
    "tabMapel",
    "tabMateri",
    "tabSoal",
    "tabSimulasiAdmin",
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
    .getElementById("btnResetStudentForm")
    .addEventListener("click", resetStudentForm);

  document.getElementById("btnResetSubForm").addEventListener("click", () => {
    document.getElementById("formSubject").reset();
    document.getElementById("subId").value = "";
    document.getElementById("btnResetSubForm").style.display = "none";
  });

  document.getElementById("btnResetMatForm").addEventListener("click", () => {
    document.getElementById("formMaterial").reset();
    document.getElementById("matId").value = "";
    document.getElementById("matExistingPdf").value = "";
    document.getElementById("matExistingAudio").value = "";
    document.getElementById("pdfStatusText").textContent = "";
    document.getElementById("audioStatusText").textContent = "";
    document.getElementById("btnResetMatForm").style.display = "none";
  });

  document
    .getElementById("formStudent")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btnSaveStudent");
      btn.disabled = true;
      btn.textContent = "Menyimpan...";

      const existingId = document.getElementById("stuId").value || null;
      const desiredActive =
        document.getElementById("stuIsActive").value === "true";

      const { data, error } = await supabaseClient.rpc("admin_upsert_student", {
        p_admin_user: adminUser,
        p_admin_token: adminToken,
        p_student_id: existingId,
        p_username: document.getElementById("stuUsername").value,
        p_password: document.getElementById("stuPassword").value || null,
        p_parent_pin: document.getElementById("stuParentPin").value,
        p_jenjang: document.getElementById("stuJenjang").value,
        p_tier: document.getElementById("stuTier").value,
        p_tambah_hari: parseInt(
          document.getElementById("stuDays").value || "0",
          10,
        ),
      });

      if (error || (data && data.status === "error")) {
        btn.disabled = false;
        btn.textContent = "Simpan Akun Siswa";
        alert("Gagal menyimpan siswa: " + (data?.message || error.message));
        return;
      }

      // Sinkronkan status Aktif / Nonaktif jika dipilih di form
      const targetStudentId = existingId || data?.student_id;
      if (targetStudentId) {
        await supabaseClient.rpc("admin_toggle_student_status", {
          p_username: adminUser,
          p_token: adminToken,
          p_student_id: targetStudentId,
          p_is_active: desiredActive,
        });
      }

      btn.disabled = false;
      btn.textContent = "Simpan Akun Siswa";

      alert("Data akun siswa berhasil disimpan!");
      resetStudentForm();
      loadAdminData();
    });

  document
    .getElementById("formSubject")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const { error } = await supabaseClient.rpc("admin_upsert_subject", {
        p_username: adminUser,
        p_token: adminToken,
        p_id: document.getElementById("subId").value || null,
        p_kode: document.getElementById("subKode").value.toUpperCase(),
        p_nama: document.getElementById("subNama").value,
        p_jenjang: document.getElementById("subJenjang").value,
        p_ikon: document.getElementById("subIkon").value || "MAPEL",
        p_urutan: 1,
      });
      if (error) {
        alert("Gagal menyimpan mapel: " + error.message);
        return;
      }
      e.target.reset();
      document.getElementById("subId").value = "";
      document.getElementById("btnResetSubForm").style.display = "none";
      loadAdminData();
    });

  // Submit Materi (Mendukung Upload PDF & HTML Interaktif)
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
        const isHtml =
          /\.html?$/i.test(pdfFile.name) || pdfFile.type === "text/html";
        const targetFolder = isHtml ? "html" : "pdf";
        const contentType = isHtml
          ? "text/html; charset=utf-8"
          : "application/pdf";

        const { data, error: upErr } = await supabaseClient.storage
          .from("eduversa_media")
          .upload(
            `${targetFolder}/${Date.now()}_${pdfFile.name.replace(/\s+/g, "_")}`,
            pdfFile,
            { contentType },
          );
        if (upErr) {
          btn.disabled = false;
          btn.textContent = "Publish Materi";
          alert("Gagal mengunggah file modul: " + upErr.message);
          return;
        }
        if (data) pdfPath = data.path;
      }

      const audioFile = document.getElementById("matAudioFile").files[0];
      if (audioFile) {
        const { data, error: audErr } = await supabaseClient.storage
          .from("eduversa_media")
          .upload(
            `audio/${Date.now()}_${audioFile.name.replace(/\s+/g, "_")}`,
            audioFile,
          );
        if (audErr) {
          btn.disabled = false;
          btn.textContent = "Publish Materi";
          alert("Gagal mengunggah Audio: " + audErr.message);
          return;
        }
        if (data) audioPath = data.path;
      }

      const { data: resMat, error: matErr } = await supabaseClient.rpc(
        "admin_upsert_material",
        {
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
        },
      );

      btn.disabled = false;
      btn.textContent = "Publish Materi";

      if (matErr || (resMat && resMat.status === "error")) {
        alert(
          "Gagal menyimpan materi ke database: " +
            (matErr?.message || "Akses ditolak"),
        );
        return;
      }

      e.target.reset();
      document.getElementById("matId").value = "";
      document.getElementById("matExistingPdf").value = "";
      document.getElementById("matExistingAudio").value = "";
      document.getElementById("pdfStatusText").textContent = "";
      document.getElementById("audioStatusText").textContent = "";
      document.getElementById("btnResetMatForm").style.display = "none";
      alert("Materi berhasil dipublikasikan!");
      loadAdminData();
    });

  document
    .getElementById("quizStructure")
    .addEventListener("change", function () {
      document.getElementById("groupStimulusBox").style.display =
        this.value === "group" ? "block" : "none";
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
      val === "single_choice" || val === "mcma" ? "block" : "none";
    document.getElementById("keySingleBox").style.display =
      val === "single_choice" ? "block" : "none";
    document.getElementById("keyMcmaBox").style.display =
      val === "mcma" ? "block" : "none";
    document.getElementById("tplOptionsCategory").style.display =
      val === "category" ? "block" : "none";
  });

  // Submit Soal Evaluasi Bab (Dengan Dukungan Gambar Pertanyaan & Opsi)
  document.getElementById("formQuiz").addEventListener("submit", async (e) => {
    e.preventDefault();
    const matId = document.getElementById("quizMaterialId").value;
    if (!matId) {
      alert("Buat materi terlebih dahulu di tab Materi.");
      return;
    }

    const btn = document.getElementById("btnSaveQuiz");
    btn.disabled = true;
    btn.textContent = "Mengunggah & Menyimpan...";

    const structure = document.getElementById("quizStructure").value;
    const qType = document.getElementById("quizType").value;
    let groupId = null;

    if (structure === "group") {
      const existingGrp = document.getElementById("quizExistingGroup").value;
      if (existingGrp === "NEW") {
        const { data: grpRes } = await supabaseClient.rpc(
          "admin_create_question_group",
          {
            p_username: adminUser,
            p_token: adminToken,
            p_material_id: matId,
            p_judul:
              document.getElementById("stimJudul").value || "Stimulus Bacaan",
            p_teks: document.getElementById("stimTeks").value,
            p_gambar_path: null,
          },
        );
        if (grpRes && grpRes.group_id) groupId = grpRes.group_id;
      } else {
        groupId = existingGrp;
      }
    }

    const qImgUrl = await uploadQuestionImage("quizQuestionImg", "soal_img");
    let optionsData = {};
    let answerKey = null;

    if (qType === "single_choice" || qType === "mcma") {
      const [imgA, imgB, imgC, imgD] = await Promise.all([
        uploadQuestionImage("optAImg", "opsi_img"),
        uploadQuestionImage("optBImg", "opsi_img"),
        uploadQuestionImage("optCImg", "opsi_img"),
        uploadQuestionImage("optDImg", "opsi_img"),
      ]);

      optionsData = {
        A: document.getElementById("optA").value,
        B: document.getElementById("optB").value,
        C: document.getElementById("optC").value,
        D: document.getElementById("optD").value,
      };
      if (qImgUrl) optionsData.question_image = qImgUrl;
      if (imgA || imgB || imgC || imgD) {
        optionsData.images = { A: imgA, B: imgB, C: imgC, D: imgD };
      }

      if (qType === "single_choice") {
        answerKey = document.getElementById("keySingle").value;
      } else {
        answerKey = Array.from(document.querySelectorAll(".mcma-key:checked"))
          .map((el) => el.value)
          .sort();
        if (answerKey.length === 0) {
          btn.disabled = false;
          btn.textContent = "Simpan Soal Evaluasi";
          alert("Pilih minimal 1 kunci jawaban MCMA!");
          return;
        }
      }
    } else if (qType === "category") {
      const l1 = document.getElementById("catLabel1").value || "Benar";
      const l2 = document.getElementById("catLabel2").value || "Salah";
      optionsData = {
        labels: [l1, l2],
        statements: [
          document.getElementById("catStmt1").value,
          document.getElementById("catStmt2").value,
          document.getElementById("catStmt3").value,
        ].filter(Boolean),
      };
      if (qImgUrl) optionsData.question_image = qImgUrl;

      answerKey = [
        document.getElementById("catKey1").value === "1" ? l1 : l2,
        document.getElementById("catKey2").value === "1" ? l1 : l2,
        document.getElementById("catKey3").value === "1" ? l1 : l2,
      ].slice(0, optionsData.statements.length);
    }

    const { error: qErr } = await supabaseClient.rpc("admin_upsert_quiz", {
      p_username: adminUser,
      p_token: adminToken,
      p_id: null,
      p_material_id: matId,
      p_group_id: groupId,
      p_tipe_soal: qType,
      p_pertanyaan: document.getElementById("quizQuestion").value,
      p_options: optionsData,
      p_answer_key: answerKey,
      p_pembahasan: "",
    });

    btn.disabled = false;
    btn.textContent = "Simpan Soal Evaluasi";

    if (qErr) {
      alert("Gagal menyimpan soal: " + qErr.message);
      return;
    }

    resetQuizFormUI();
    alert("Soal evaluasi berhasil ditambahkan!");
    loadAdminData();
  });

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
    const v = this.value;
    document.getElementById("tqTplABCD").style.display =
      v === "single_choice" || v === "mcma" ? "block" : "none";
    document.getElementById("tqKeySingleBox").style.display =
      v === "single_choice" ? "block" : "none";
    document.getElementById("tqKeyMcmaBox").style.display =
      v === "mcma" ? "block" : "none";
    document.getElementById("tqTplCategory").style.display =
      v === "category" ? "block" : "none";
  });

  document
    .getElementById("formTryoutPkg")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btnSaveTryoutPkg");
      btn.disabled = true;
      btn.textContent = "Menyimpan...";

      const { data, error } = await supabaseClient.rpc(
        "admin_upsert_tryout_package",
        {
          p_username: adminUser,
          p_token: adminToken,
          p_id: null,
          p_subject_id: document.getElementById("pkgSubjectId").value,
          p_jenjang: document.getElementById("pkgJenjang").value,
          p_nama_paket: document.getElementById("pkgName").value,
          p_durasi: parseInt(document.getElementById("pkgDuration").value, 10),
          p_min_tier: document.getElementById("pkgTier").value,
        },
      );

      btn.disabled = false;
      btn.textContent = "Simpan Bank Simulasi";

      if (error || (data && data.status === "error")) {
        alert(
          "Gagal membuat bank simulasi: " + (error?.message || "Akses ditolak"),
        );
        return;
      }

      e.target.reset();
      alert("Bank Simulasi TKA berhasil dibuat!");
      loadAdminData();
    });

  // Submit Tambah Soal Simulasi TKA (Dengan Gambar Pertanyaan & Opsi)
  document
    .getElementById("formTryoutQuestion")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const pkgId = document.getElementById("tqPackageId").value;
      if (!pkgId) {
        alert("Buat Bank Simulasi terlebih dahulu di Form 1.");
        return;
      }

      const selectedMatId = document.getElementById("tqMaterialId").value;
      const selectedMat = (adminData.materials || []).find(
        (m) => m.id === selectedMatId,
      );
      if (!selectedMat) {
        alert(
          "Pilih Bab / Materi terkait terlebih dahulu (pastikan materi dengan jenjang & mapel yang sama sudah dibuat di tab Materi).",
        );
        return;
      }

      const btn = document.getElementById("btnSaveTryoutQ");
      btn.disabled = true;
      btn.textContent = "Mengunggah & Menyimpan...";

      let groupId = null;
      if (document.getElementById("tqStructure").value === "group") {
        const ex = document.getElementById("tqExistingGroup").value;
        if (ex === "NEW") {
          const { data: gRes, error: gErr } = await supabaseClient.rpc(
            "admin_create_tryout_group",
            {
              p_username: adminUser,
              p_token: adminToken,
              p_package_id: pkgId,
              p_judul:
                document.getElementById("tqStimJudul").value ||
                "Stimulus Simulasi",
              p_teks: document.getElementById("tqStimTeks").value,
            },
          );
          if (gErr) {
            btn.disabled = false;
            btn.textContent = "Tambahkan ke Bank Soal";
            alert("Gagal membuat stimulus: " + gErr.message);
            return;
          }
          if (gRes && gRes.group_id) groupId = gRes.group_id;
        } else {
          groupId = ex;
        }
      }

      const tqImgUrl = await uploadQuestionImage("tqQuestionImg", "soal_img");
      const qType = document.getElementById("tqType").value;
      let optionsData = {};
      let answerKey = null;

      if (qType === "single_choice" || qType === "mcma") {
        const [imgA, imgB, imgC, imgD] = await Promise.all([
          uploadQuestionImage("tqOptAImg", "opsi_img"),
          uploadQuestionImage("tqOptBImg", "opsi_img"),
          uploadQuestionImage("tqOptCImg", "opsi_img"),
          uploadQuestionImage("tqOptDImg", "opsi_img"),
        ]);

        optionsData = {
          A: document.getElementById("tqOptA").value,
          B: document.getElementById("tqOptB").value,
          C: document.getElementById("tqOptC").value,
          D: document.getElementById("tqOptD").value,
        };
        if (tqImgUrl) optionsData.question_image = tqImgUrl;
        if (imgA || imgB || imgC || imgD) {
          optionsData.images = { A: imgA, B: imgB, C: imgC, D: imgD };
        }

        if (qType === "single_choice") {
          answerKey = document.getElementById("tqKeySingle").value;
        } else {
          answerKey = Array.from(document.querySelectorAll(".tq-mcma:checked"))
            .map((el) => el.value)
            .sort();
          if (answerKey.length === 0) {
            btn.disabled = false;
            btn.textContent = "Tambahkan ke Bank Soal";
            alert("Pilih minimal 1 kunci MCMA!");
            return;
          }
        }
      } else if (qType === "category") {
        optionsData = {
          labels: ["Benar", "Salah"],
          statements: [
            document.getElementById("tqCatStmt1").value,
            document.getElementById("tqCatStmt2").value,
            document.getElementById("tqCatStmt3").value,
          ].filter(Boolean),
        };
        if (tqImgUrl) optionsData.question_image = tqImgUrl;

        answerKey = [
          document.getElementById("tqCatKey1").value,
          document.getElementById("tqCatKey2").value,
          document.getElementById("tqCatKey3").value,
        ].slice(0, optionsData.statements.length);
      }

      const { data: tqRes, error: tqErr } = await supabaseClient.rpc(
        "admin_insert_tryout_question",
        {
          p_username: adminUser,
          p_token: adminToken,
          p_package_id: pkgId,
          p_group_id: groupId,
          p_material_id: selectedMat.id,
          p_topik: `${selectedMat.bab} - ${selectedMat.judul}`,
          p_tipe_soal: qType,
          p_pertanyaan: document.getElementById("tqPertanyaan").value,
          p_options: optionsData,
          p_answer_key: answerKey,
          p_pembahasan: document.getElementById("tqPembahasan").value,
        },
      );

      btn.disabled = false;
      btn.textContent = "Tambahkan ke Bank Soal";

      if (tqErr || (tqRes && tqRes.status === "error")) {
        alert(
          "Gagal menyimpan soal simulasi: " +
            (tqErr?.message || "Akses ditolak"),
        );
        return;
      }

      resetTryoutQuestionFormUI();
      alert("Soal berhasil ditambahkan ke Bank Simulasi!");
      loadAdminData();
    });

  document.getElementById("btnAdminLogout").addEventListener("click", () => {
    localStorage.removeItem("eduversa_admin_token");
    window.location.href = "index.html";
  });
});
