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
  const labels =
    data.tryouts.length > 0
      ? data.tryouts.map((t, i) => `Simulasi ${i + 1}`)
      : ["Belum Ada Simulasi"];
  const scores =
    data.tryouts.length > 0 ? data.tryouts.map((t) => t.skor) : [0];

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

  // Linimasa Aktivitas Real-Time
  const actList = document.getElementById("ortuActivityList");
  if (data.logs.length > 0) {
    actList.innerHTML = data.logs
      .map((log) => {
        const waktu = new Date(log.created_at).toLocaleString("id-ID", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        });
        return `
                <div style="background:#F8FAFC;border-left:3px solid #1565C0;padding:10px 12px;border-radius:8px;">
                    <div style="display:flex;justify-content:space-between;font-size:0.82rem;font-weight:700;color:#1E293B;">
                        <span>${log.aktivitas}</span>
                        <span style="font-size:0.72rem;color:#64748B;font-weight:400;">${waktu}</span>
                    </div>
                    <div style="font-size:0.78rem;color:#475569;margin-top:2px;">${log.detail || ""}</div>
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
