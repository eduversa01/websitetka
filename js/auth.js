const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);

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

async function loadAppConfig() {
  try {
    const res = await fetch("data/app-config.json");
    const config = await res.json();
    document.getElementById("appSubtitle").textContent = config.subtitle;
    const waLink = document.getElementById("waRegisterLink");
    waLink.textContent = `"${config.adminWhatsappDisplay}"`;
    waLink.href = `https://wa.me/${config.adminWhatsappNumber}?text=${encodeURIComponent(config.registerMessage)}`;
  } catch (e) {}
}

function showAlert(message, type = "error") {
  const alertBox = document.getElementById("alertBox");
  alertBox.textContent = message;
  alertBox.className = `alert-box ${type === "warning" ? "alert-warning" : "alert-error"}`;
  alertBox.style.display = "block";
}

async function handleStudentLogin(forceReset = false) {
  const username = document.getElementById("username").value.trim();
  const password = document.getElementById("password").value;
  const btnLogin = document.getElementById("btnLogin");
  const btnChangeDevice = document.getElementById("btnChangeDevice");
  const deviceId = getDeviceId();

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
    showAlert("Gangguan koneksi server. Silakan coba lagi.");
    return;
  }

  if (data.status === "success") {
    localStorage.setItem("eduversa_username", username.toLowerCase());

    // Jika yang login adalah Admin -> arahkan ke AdminEdu.html
    if (data.role === "admin") {
      localStorage.setItem("eduversa_admin_token", data.token);
      window.location.href = "AdminEdu.html";
      return;
    }

    // Jika yang login adalah Siswa -> arahkan ke EduBio.html / BerandaEdu.html
    localStorage.setItem("eduversa_token", data.token);
    window.location.href = data.is_first_login
      ? "EduBio.html"
      : "BerandaEdu.html";
  } else if (data.status === "device_locked") {
    showAlert(
      data.message + ' Klik "Ganti Perangkat" jika sudah diizinkan Admin.',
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

async function handleParentLogin() {
  const username = document.getElementById("parentUsername").value.trim();
  const pin = document.getElementById("parentPin").value.trim();
  const btn = document.getElementById("btnParentLogin");

  btn.disabled = true;
  btn.textContent = "Memverifikasi...";

  const { data, error } = await supabaseClient.rpc("login_parent", {
    p_username: username,
    p_parent_pin: pin,
  });

  btn.disabled = false;
  btn.textContent = "Pantau Progres Anak";

  if (error || data.status !== "success") {
    showAlert(data?.message || "Gagal login orang tua.");
    return;
  }

  localStorage.setItem("eduversa_parent_username", username.toLowerCase());
  localStorage.setItem("eduversa_parent_token", data.parent_token);
  window.location.href = "BerandaOrtu.html";
}

document.addEventListener("DOMContentLoaded", () => {
  loadAppConfig();

  const tabSiswa = document.getElementById("tabSiswa");
  const tabOrtu = document.getElementById("tabOrtu");
  const formSiswa = document.getElementById("loginForm");
  const formOrtu = document.getElementById("parentLoginForm");
  const alertBox = document.getElementById("alertBox");

  tabSiswa.addEventListener("click", () => {
    tabSiswa.classList.add("active");
    tabOrtu.classList.remove("active");
    formSiswa.style.display = "block";
    formOrtu.style.display = "none";
    alertBox.style.display = "none";
  });

  tabOrtu.addEventListener("click", () => {
    tabOrtu.classList.add("active");
    tabSiswa.classList.remove("active");
    formOrtu.style.display = "block";
    formSiswa.style.display = "none";
    alertBox.style.display = "none";
  });

  document
    .getElementById("togglePassword")
    .addEventListener("click", function () {
      const pwd = document.getElementById("password");
      pwd.type = pwd.type === "password" ? "text" : "password";
      this.textContent = pwd.type === "password" ? "Lihat" : "Sembunyi";
    });

  formSiswa.addEventListener("submit", (e) => {
    e.preventDefault();
    handleStudentLogin(false);
  });

  document.getElementById("btnChangeDevice").addEventListener("click", () => {
    handleStudentLogin(true);
  });

  formOrtu.addEventListener("submit", (e) => {
    e.preventDefault();
    handleParentLogin();
  });
});
