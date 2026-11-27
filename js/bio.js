const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);

const username = localStorage.getItem("eduversa_username");
const token = localStorage.getItem("eduversa_token");
const deviceId = localStorage.getItem("eduversa_device_id");

// Proteksi halaman agar tidak bisa diakses langsung via URL tanpa login
async function protectBioPage() {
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

  // Jika bukan login pertama kali, langsung arahkan ke BerandaEdu.html
  if (!data.is_first_login) {
    window.location.href = "BerandaEdu.html";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  protectBioPage();

  document.getElementById("bioForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const namaSiswa = document.getElementById("namaSiswa").value.trim();
    const namaSekolah = document.getElementById("namaSekolah").value.trim();
    const btnSave = document.getElementById("btnSaveBio");
    const alertBox = document.getElementById("alertBox");

    if (!namaSiswa || !namaSekolah) {
      alertBox.textContent = "Nama siswa dan nama sekolah wajib diisi.";
      alertBox.style.display = "block";
      return;
    }

    btnSave.disabled = true;
    btnSave.textContent = "Menyimpan...";

    const { data, error } = await supabaseClient.rpc("save_edubio", {
      p_username: username,
      p_token: token,
      p_device_id: deviceId,
      p_nama_siswa: namaSiswa,
      p_nama_sekolah: namaSekolah,
    });

    if (error || data.status !== "success") {
      btnSave.disabled = false;
      btnSave.textContent = "Simpan & Lanjutkan";
      alertBox.textContent = data?.message || "Gagal menyimpan data.";
      alertBox.style.display = "block";
      return;
    }

    localStorage.setItem("eduversa_nama", namaSiswa);
    localStorage.setItem("eduversa_sekolah", namaSekolah);
    window.location.href = "BerandaEdu.html";
  });
});
