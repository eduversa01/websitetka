const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);

const pUsername = localStorage.getItem("eduversa_parent_username");
const pToken = localStorage.getItem("eduversa_parent_token");

async function initParentDashboard() {
  if (!pUsername || !pToken) {
    window.location.href = "index.html";
    return;
  }

  const { data, error } = await supabaseClient.rpc("get_parent_dashboard", {
    p_username: pUsername,
    p_parent_token: pToken,
  });

  if (error || !data || !data.valid) {
    localStorage.removeItem("eduversa_parent_token");
    window.location.href = "index.html";
    return;
  }

  const anak = data.anak;
  document.getElementById("ortuNamaAnak").textContent =
    `${anak.nama_siswa} (${anak.jenjang})`;
  document.getElementById("ortuSekolahAnak").textContent = anak.nama_sekolah;
  document.getElementById("ortuTier").textContent = anak.tier.toUpperCase();

  if (anak.last_login_at) {
    const lastLogin = new Date(anak.last_login_at).toLocaleString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    document.getElementById("ortuLastLogin").textContent = `${lastLogin} WIB`;
  }

  const exp = new Date(anak.expired_at).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  document.getElementById("ortuExpired").textContent = exp;

  const total = data.progress.total;
  const selesai = data.progress.selesai;
  const persen = total === 0 ? 0 : Math.round((selesai / total) * 100);
  document.getElementById("ortuProgressText").textContent =
    `${persen}% (${selesai}/${total} Modul)`;
  document.getElementById("ortuProgressFill").style.width = `${persen}%`;

  // Grafik Nilai Simulasi Anak
  const ctx = document.getElementById("parentChart").getContext("2d");
  const tryoutsReversed = [...data.tryouts].reverse();
  const labels =
    tryoutsReversed.length > 0
      ? tryoutsReversed.map((t, i) => `Simulasi ${i + 1}`)
      : ["Belum Ada"];
  const scores =
    tryoutsReversed.length > 0 ? tryoutsReversed.map((t) => t.skor) : [0];

  new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Nilai Simulasi TKA",
          data: scores,
          backgroundColor: "#1565C0",
          borderRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { min: 0, max: 100 } },
    },
  });

  // Rincian Simulasi + Kelemahan Materi Anak
  const diagList = document.getElementById("ortuTryoutDiagnosticList");
  if (data.tryouts.length > 0) {
    diagList.innerHTML = data.tryouts
      .map((t) => {
        const tgl = new Date(t.created_at).toLocaleString("id-ID", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        });
        const weakHTML =
          t.weak_topics && t.weak_topics.length > 0
            ? `<div style="margin-top:6px;background:#FEF2F2;padding:8px;border-radius:8px;font-size:0.76rem;color:#991B1B;">
                    <strong>⚠️ Materi Kurang Dikuasai:</strong><br>
                    ${t.weak_topics.map((w) => `• ${w.topik} (Akurasi ${w.akurasi}%)`).join("<br>")}
                   </div>`
            : `<div style="margin-top:6px;font-size:0.76rem;color:#16A34A;font-weight:600;">✅ Semua materi pada paket ini dikuasai dengan baik.</div>`;

        return `
                <div style="background:white;border:1px solid #E2E8F0;border-radius:12px;padding:12px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                        <strong style="font-size:0.86rem;color:#0F172A;">${t.judul_tryout} (${t.nama_mapel})</strong>
                        <span class="badge badge-premium">Skor: ${t.skor}</span>
                    </div>
                    <div style="font-size:0.72rem;color:#64748B;margin-top:2px;">Dikerjakan: ${tgl} WIB</div>
                    ${weakHTML}
                </div>
            `;
      })
      .join("");
  }

  // Materi yang Sudah Dipelajari Anak
  const studiedList = document.getElementById("ortuStudiedList");
  if (data.studied_materials && data.studied_materials.length > 0) {
    studiedList.innerHTML = data.studied_materials
      .map((m) => {
        const tgl = new Date(m.completed_at).toLocaleDateString("id-ID", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
        return `
                <div class="tryout-item">
                    <div>
                        <div style="font-size:0.72rem;color:#1565C0;font-weight:700;">${m.bab}</div>
                        <div style="font-size:0.84rem;font-weight:600;">${m.judul}</div>
                        <div style="font-size:0.72rem;color:#64748B;">Selesai pada: ${tgl}</div>
                    </div>
                    <span class="badge badge-basic">Skor: ${m.skor_evaluasi}</span>
                </div>
            `;
      })
      .join("");
  }

  // Linimasa Jam Online & Aktivitas Harian
  const actList = document.getElementById("ortuActivityList");
  if (data.logs.length > 0) {
    actList.innerHTML = data.logs
      .map((log) => {
        const waktu = new Date(log.created_at).toLocaleString("id-ID", {
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        });
        return `
                <div style="background:#F8FAFC;border-left:3px solid #1565C0;padding:10px 12px;border-radius:8px;">
                    <div style="display:flex;justify-content:space-between;font-size:0.8rem;font-weight:700;color:#1E293B;">
                        <span>${log.aktivitas}</span>
                        <span style="font-size:0.72rem;color:#64748B;font-weight:400;">${waktu} WIB</span>
                    </div>
                    <div style="font-size:0.76rem;color:#475569;margin-top:2px;">${log.detail || ""}</div>
                </div>
            `;
      })
      .join("");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initParentDashboard();
  document.getElementById("btnLogoutOrtu").addEventListener("click", () => {
    localStorage.removeItem("eduversa_parent_token");
    localStorage.removeItem("eduversa_parent_username");
    window.location.href = "index.html";
  });
});
