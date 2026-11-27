const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);

// Membuat atau mengambil Device ID unik per perangkat/browser
function getDeviceId() {
  let deviceId = localStorage.getItem("eduversa_device_id");
  if (!deviceId) {
    const rawFingerprint = [
      navigator.userAgent,
      screen.width + "x" + screen.height,
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      crypto.randomUUID(),
    ].join("|");
    deviceId = btoa(rawFingerprint).substring(0, 64);
    localStorage.setItem("eduversa_device_id", deviceId);
  }
  return deviceId;
}

// Muat konfigurasi teks & link WhatsApp dari JSON
async function loadAppConfig() {
  try {
    const res = await fetch("data/app-config.json");
    const config = await res.json();
    document.getElementById("appSubtitle").textContent = config.subtitle;
    const waLink = document.getElementById("waRegisterLink");
    waLink.textContent = `"${config.adminWhatsappDisplay}"`;
    waLink.href = `https://wa.me/${config.adminWhatsappNumber}?text=${encodeURIComponent(config.registerMessage)}`;
  } catch (e) {
    console.warn("Menggunakan konfigurasi default");
  }
}

// Cek apakah sesi sudah aktif saat membuka index.html
async function checkExistingSession() {
  const username = localStorage.getItem("eduversa_username");
  const token = localStorage.getItem("eduversa_token");
  const deviceId = getDeviceId();

  if (username && token) {
    const { data } = await supabaseClient.rpc("verify_session", {
      p_username: username,
      p_token: token,
      p_device_id: deviceId,
    });

    if (data && data.valid) {
      window.location.href = data.is_first_login
        ? "EduBio.html"
        : "BerandaEdu.html";
    } else {
      localStorage.removeItem("eduversa_token");
      localStorage.removeItem("eduversa_username");
    }
  }
}

function showAlert(message, type = "error") {
  const alertBox = document.getElementById("alertBox");
  alertBox.textContent = message;
  alertBox.className = `alert-box ${type === "warning" ? "alert-warning" : "alert-error"}`;
  alertBox.style.display = "block";
}

async function handleLogin(forceReset = false) {
  const username = document.getElementById("username").value.trim();
  const password = document.getElementById("password").value;
  const btnLogin = document.getElementById("btnLogin");
  const btnChangeDevice = document.getElementById("btnChangeDevice");
  const deviceId = getDeviceId();

  if (!username || !password) {
    showAlert("Username dan password wajib diisi.");
    return;
  }

  btnLogin.disabled = true;
  btnLogin.textContent = "Memeriksa...";

  const { data, error } = await supabaseClient.rpc("login_eduversa", {
    p_username: username,
    p_password: password,
    p_device_id: deviceId,
    p_force_reset: forceReset,
  });

  btnLogin.disabled = false;
  btnLogin.textContent = "Login";

  if (error) {
    showAlert("Terjadi gangguan koneksi ke server. Coba lagi.");
    return;
  }

  if (data.status === "success") {
    localStorage.setItem("eduversa_username", username.toLowerCase());
    localStorage.setItem("eduversa_token", data.token);
    if (data.nama_siswa) localStorage.setItem("eduversa_nama", data.nama_siswa);
    if (data.nama_sekolah)
      localStorage.setItem("eduversa_sekolah", data.nama_sekolah);

    window.location.href = data.is_first_login
      ? "EduBio.html"
      : "BerandaEdu.html";
  } else if (data.status === "device_locked") {
    showAlert(
      data.message + ' Klik "Ganti Perangkat" jika sudah mendapat izin Admin.',
      "warning",
    );
    btnChangeDevice.style.display = "block";
  } else if (data.status === "reset_denied") {
    showAlert(data.message, "error");
    btnChangeDevice.style.display = "block";
  } else {
    showAlert(data.message, "error");
    btnChangeDevice.style.display = "none";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadAppConfig();
  checkExistingSession();

  document
    .getElementById("togglePassword")
    .addEventListener("click", function () {
      const pwdInput = document.getElementById("password");
      const isPassword = pwdInput.type === "password";
      pwdInput.type = isPassword ? "text" : "password";
      this.textContent = isPassword ? "Sembunyi" : "Lihat";
    });

  document.getElementById("loginForm").addEventListener("submit", (e) => {
    e.preventDefault();
    handleLogin(false);
  });

  document.getElementById("btnChangeDevice").addEventListener("click", () => {
    handleLogin(true);
  });
});
