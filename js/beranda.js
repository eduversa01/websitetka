const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);

const username = localStorage.getItem("eduversa_username");
const token = localStorage.getItem("eduversa_token");
const deviceId = localStorage.getItem("eduversa_device_id");

async function initBeranda() {
  if (!username || !token || !deviceId) {
    window.location.href = "index.html";
    return;
  }

  const { data } = await supabaseClient.rpc("verify_session", {
    p_username: username,
    p_token: token,
    p_device_id: deviceId,
  });

  if (!data || !data.valid) {
    localStorage.removeItem("eduversa_token");
    window.location.href = "index.html";
    return;
  }

  // Paksa isi biodata jika ternyata masih kosong
  if (data.is_first_login) {
    window.location.href = "EduBio.html";
    return;
  }

  document.getElementById("displayNamaSiswa").textContent = data.nama_siswa;
  document.getElementById("displayNamaSekolah").textContent = data.nama_sekolah;
}

document.addEventListener("DOMContentLoaded", () => {
  initBeranda();

  document.getElementById("btnLogout").addEventListener("click", () => {
    // Hapus token sesi, tapi pertahankan eduversa_device_id agar tetap dikenali sebagai perangkat yang sama
    localStorage.removeItem("eduversa_token");
    localStorage.removeItem("eduversa_username");
    localStorage.removeItem("eduversa_nama");
    localStorage.removeItem("eduversa_sekolah");
    window.location.href = "index.html";
  });
});
