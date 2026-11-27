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
  document.getElementById("ortuNamaAnak").textContent = anak.nama_siswa;
  document.getElementById("ortuSekolahAnak").textContent = anak.nama_sekolah;
  document.getElementById("ortuJenjang").textContent =
    `Jenjang ${anak.jenjang}`;
  document.getElementById("ortuTier").textContent =
    `Paket ${anak.tier.toUpperCase()}`;

  const expDate = new Date(anak.expired_at).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  document.getElementById("ortuExpired").textContent =
    `Masa aktif paket hingga: ${expDate}`;

  const total = data.progress.total;
  const selesai = data.progress.selesai;
  const persen = total === 0 ? 0 : Math.round((selesai / total) * 100);
  document.getElementById("ortuProgressText").textContent =
    `${persen}% (${selesai}/${total} Modul)`;
  document.getElementById("ortuProgressFill").style.width = `${persen}%`;

  const tryoutList = document.getElementById("ortuTryoutList");
  if (data.tryouts.length > 0) {
    tryoutList.innerHTML = data.tryouts
      .map(
        (t) => `
            <div class="tryout-item">
                <div>
                    <div style="font-weight:700;font-size:0.9rem;">${t.judul_tryout}</div>
                    <div style="font-size:0.78rem;color:#64748B;">${t.nama_mapel} • ${t.catatan_analisis || "Selesai"}</div>
                </div>
                <div class="score-pill">${t.skor}</div>
            </div>
        `,
      )
      .join("");
  }

  const actList = document.getElementById("ortuActivityList");
  if (data.recent_progress.length > 0) {
    actList.innerHTML = data.recent_progress
      .map((act) => {
        const tgl = new Date(act.completed_at).toLocaleDateString("id-ID", {
          day: "numeric",
          month: "short",
        });
        return `
                <div class="tryout-item">
                    <div>
                        <div style="font-weight:600;font-size:0.85rem;">✅ ${act.judul}</div>
                        <div style="font-size:0.75rem;color:#64748B;">${act.bab}</div>
                    </div>
                    <span style="font-size:0.75rem;color:#64748B;">${tgl}</span>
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
