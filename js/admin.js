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
  users: [],
};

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
  renderAdminQuizzes();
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
  const quizMatSelect = document.getElementById("quizMaterialId");
  quizMatSelect.innerHTML = "";

  adminData.materials.forEach((m) => {
    quizMatSelect.innerHTML += `<option value="${m.id}">[${m.jenjang}] ${m.bab} - ${m.judul}</option>`;
  });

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

function renderAdminQuizzes() {
  const groupSelect = document.getElementById("quizExistingGroup");
  groupSelect.innerHTML =
    '<option value="NEW">+ Buat Stimulus Bacaan Baru</option>';
  adminData.groups.forEach((g) => {
    groupSelect.innerHTML += `<option value="${g.id}">Grup: ${g.judul_stimulus}</option>`;
  });

  const list = document.getElementById("listQuizzesAdmin");
  list.innerHTML = adminData.quizzes
    .map((q) => {
      const mat = adminData.materials.find((m) => m.id === q.material_id);
      return `
            <div class="tryout-item">
                <div>
                    <span class="badge badge-basic">${q.tipe_soal} ${q.group_id ? "• GRUP" : "• TUNGGAL"}</span>
                    <div style="font-weight:700;font-size:0.84rem;margin-top:4px;">${q.pertanyaan}</div>
                    <div style="font-size:0.72rem;color:#64748B;">Materi: ${mat ? mat.judul : "-"}</div>
                </div>
                <button type="button" onclick="deleteQuiz('${q.id}')" style="padding:4px 8px;border-radius:6px;border:none;background:#FEE2E2;color:#DC2626;cursor:pointer;">Hapus</button>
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

  document.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll("[data-tab]")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      ["tabMapel", "tabMateri", "tabSoal", "tabSiswa"].forEach((t) => {
        document.getElementById(t).style.display =
          t === btn.dataset.tab ? "block" : "none";
      });
    });
  });

  // Toggle Struktur Soal (Tunggal vs Grup)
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

  // Toggle Template Bentuk Jawaban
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

  // Submit Mapel
  document
    .getElementById("formSubject")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      await supabaseClient.rpc("admin_upsert_subject", {
        p_username: adminUser,
        p_token: adminToken,
        p_id: document.getElementById("subId").value || null,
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

  // Submit Materi
  document
    .getElementById("formMaterial")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btnSaveMaterial");
      btn.disabled = true;
      btn.textContent = "Menyimpan...";

      let pdfPath = document.getElementById("matExistingPdf").value || null;
      let audioPath = document.getElementById("matExistingAudio").value || null;

      const pdfFile = document.getElementById("matPdfFile").files[0];
      if (pdfFile) {
        const { data } = await supabaseClient.storage
          .from("eduversa_media")
          .upload(
            `pdf/${Date.now()}_${pdfFile.name.replace(/\s+/g, "_")}`,
            pdfFile,
          );
        if (data) pdfPath = data.path;
      }

      const audioFile = document.getElementById("matAudioFile").files[0];
      if (audioFile) {
        const { data } = await supabaseClient.storage
          .from("eduversa_media")
          .upload(
            `audio/${Date.now()}_${audioFile.name.replace(/\s+/g, "_")}`,
            audioFile,
          );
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
        audio_path: audioPath,
        p_min_tier: document.getElementById("matTier").value,
      });

      btn.disabled = false;
      btn.textContent = "Publish Materi";
      e.target.reset();
      document.getElementById("matId").value = "";
      alert("Materi berhasil dipublikasikan!");
      loadAdminData();
    });

  // Submit Soal Evaluasi (Tunggal / Grup + 3 Bentuk Jawaban)
  document.getElementById("formQuiz").addEventListener("submit", async (e) => {
    e.preventDefault();
    const matId = document.getElementById("quizMaterialId").value;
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

    let optionsData = {};
    let answerKey = null;

    if (qType === "single_choice" || qType === "mcma") {
      optionsData = {
        A: document.getElementById("optA").value,
        B: document.getElementById("optB").value,
        C: document.getElementById("optC").value,
        D: document.getElementById("optD").value,
      };
      if (qType === "single_choice") {
        answerKey = document.getElementById("keySingle").value;
      } else {
        answerKey = Array.from(
          document.querySelectorAll(".mcma-key:checked"),
        ).map((el) => el.value);
        if (answerKey.length === 0) {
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
      answerKey = [
        document.getElementById("catKey1").value === "1" ? l1 : l2,
        document.getElementById("catKey2").value === "1" ? l1 : l2,
        document.getElementById("catKey3").value === "1" ? l1 : l2,
      ].slice(0, optionsData.statements.length);
    }

    await supabaseClient.rpc("admin_upsert_quiz", {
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

    e.target.reset();
    alert("Soal evaluasi berhasil ditambahkan!");
    loadAdminData();
  });

  document.getElementById("btnAdminLogout").addEventListener("click", () => {
    localStorage.removeItem("eduversa_admin_token");
    window.location.href = "index.html";
  });
});
