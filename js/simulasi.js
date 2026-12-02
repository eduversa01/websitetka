const supabaseClient = supabase.createClient(
  SUPABASE_CONFIG.URL,
  SUPABASE_CONFIG.ANON_KEY,
);

const username = localStorage.getItem("eduversa_username");
const token = localStorage.getItem("eduversa_token");
const deviceId = localStorage.getItem("eduversa_device_id");
const packageId = localStorage.getItem("eduversa_active_package_id");

let pkgInfo = null;
let questions = [];
let groups = [];
let userAnswers = {};
let currentIndex = 0;
let timerInterval = null;
let isSubmitted = false;
const signedImageCache = {};

function applyMathNotation(element) {
  if (!element || typeof renderMathInElement !== "function") return;
  renderMathInElement(element, {
    delimiters: [
      { left: "$$", right: "$$", display: true },
      { left: "$", right: "$", display: false },
      { left: "\\(", right: "\\)", display: false },
      { left: "\\[", right: "\\]", display: true },
    ],
    throwOnError: false,
  });
}

// Konversi URL/Path Gambar Bucket Private (eduversa_media) menjadi Signed URL
async function resolveMediaImageUrl(rawUrl) {
  if (!rawUrl) return null;
  if (signedImageCache[rawUrl]) return signedImageCache[rawUrl];

  let storagePath = null;
  if (rawUrl.includes("/eduversa_media/")) {
    const parts = rawUrl.split("/eduversa_media/");
    storagePath = decodeURIComponent(parts[1].split("?")[0]);
  } else if (!/^https?:\/\//i.test(rawUrl)) {
    storagePath = rawUrl;
  }

  if (storagePath) {
    const { data, error } = await supabaseClient.storage
      .from("eduversa_media")
      .createSignedUrl(storagePath, 7200);
    if (!error && data?.signedUrl) {
      signedImageCache[rawUrl] = data.signedUrl;
      return data.signedUrl;
    }
  }
  return rawUrl;
}

// Kunci Penyimpanan Waktu & Jawaban Ujian (Anti-Refresh)
function getTimerStorageKey() {
  return `eduversa_exam_end_${username}_${packageId}`;
}

function getAnswersStorageKey() {
  return `eduversa_exam_ans_${username}_${packageId}`;
}

function saveAnswersToStorage() {
  localStorage.setItem(getAnswersStorageKey(), JSON.stringify(userAnswers));
}

function clearExamStorage() {
  localStorage.removeItem(getTimerStorageKey());
  localStorage.removeItem(getAnswersStorageKey());
}

function startTimer(durasiMenit) {
  const storageKey = getTimerStorageKey();
  let endTimestamp = parseInt(localStorage.getItem(storageKey) || "0", 10);

  if (!endTimestamp || endTimestamp <= Date.now()) {
    endTimestamp = Date.now() + durasiMenit * 60 * 1000;
    localStorage.setItem(storageKey, String(endTimestamp));
  }

  const updateDisplay = () => {
    const remainingMs = endTimestamp - Date.now();
    if (remainingMs <= 0) {
      clearInterval(timerInterval);
      document.getElementById("simTimer").textContent = "00:00";
      if (!isSubmitted) {
        alert("Waktu ujian telah habis. Jawaban Anda otomatis dikirimkan.");
        submitSimulation(true);
      }
      return;
    }
    const totalSec = Math.floor(remainingMs / 1000);
    const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const s = String(totalSec % 60).padStart(2, "0");
    const timerEl = document.getElementById("simTimer");
    timerEl.textContent = `${m}:${s}`;
    if (totalSec <= 300) {
      timerEl.style.color = "#FCA5A5";
    }
  };

  updateDisplay();
  timerInterval = setInterval(updateDisplay, 1000);
}

function renderNavButtons() {
  const nav = document.getElementById("simQuestionNav");
  nav.innerHTML = questions
    .map((q, idx) => {
      const answered =
        userAnswers[q.id] !== undefined &&
        userAnswers[q.id] !== null &&
        (Array.isArray(userAnswers[q.id])
          ? userAnswers[q.id].length > 0
          : true);
      const isCurrent = idx === currentIndex;
      let bg = "#F1F5F9",
        color = "#334155",
        border = "1px solid #CBD5E1";
      if (answered) {
        bg = "#ECFDF5";
        color = "#059669";
        border = "1px solid #A7F3D0";
      }
      if (isCurrent) {
        bg = "#0F172A";
        color = "#FFFFFF";
        border = "1px solid #0F172A";
      }

      return `<button type="button" onclick="goToQuestion(${idx})" style="width:32px;height:32px;border-radius:6px;border:${border};background:${bg};color:${color};font-weight:700;font-size:0.78rem;cursor:pointer;">${idx + 1}</button>`;
    })
    .join("");
}

window.goToQuestion = (idx) => {
  currentIndex = idx;
  renderCurrentQuestion();
};

async function renderCurrentQuestion() {
  const q = questions[currentIndex];
  if (!q) return;

  renderNavButtons();
  document.getElementById("simQNumber").textContent =
    `Soal ${currentIndex + 1} dari ${questions.length} • ${q.topik_materi}`;
  document.getElementById("simQText").textContent = q.pertanyaan;

  const opts = q.options_data || {};
  const imgWrap = document.getElementById("simQImageWrap");
  if (opts.question_image) {
    const resolvedQImg = await resolveMediaImageUrl(opts.question_image);
    imgWrap.style.display = "block";
    imgWrap.innerHTML = `<img src="${resolvedQImg}" alt="Gambar Soal" style="max-width:100%;max-height:240px;border-radius:6px;border:1px solid #CBD5E1;display:block;">`;
  } else {
    imgWrap.style.display = "none";
    imgWrap.innerHTML = "";
  }

  const stimBox = document.getElementById("simStimulusBox");
  if (q.group_id) {
    const grp = groups.find((g) => g.id === q.group_id);
    if (grp) {
      stimBox.style.display = "block";
      document.getElementById("simStimJudul").textContent = grp.judul_stimulus;
      document.getElementById("simStimTeks").textContent = grp.teks_stimulus;
    }
  } else {
    stimBox.style.display = "none";
  }

  const rawOptImages = opts.images || {};
  const resolvedOptImages = {};
  for (const k of ["A", "B", "C", "D"]) {
    if (rawOptImages[k]) {
      resolvedOptImages[k] = await resolveMediaImageUrl(rawOptImages[k]);
    }
  }

  const optArea = document.getElementById("simOptionsArea");
  const saved = userAnswers[q.id];

  if (q.tipe_soal === "single_choice") {
    optArea.innerHTML = ["A", "B", "C", "D"]
      .filter((k) => opts[k] || resolvedOptImages[k])
      .map(
        (k) => `
            <label style="display:flex;align-items:flex-start;gap:8px;padding:10px;border:1px solid ${saved === k ? "#0F172A" : "#E2E8F0"};border-radius:8px;margin-bottom:8px;cursor:pointer;background:${saved === k ? "#F8FAFC" : "#FFFFFF"};font-size:0.86rem;">
                <input type="radio" name="simOpt" value="${k}" ${saved === k ? "checked" : ""} onchange="saveSingleAns('${q.id}', '${k}')" style="margin-top:3px;">
                <div style="flex:1;">
                    <div><strong>${k}.</strong> ${opts[k] || ""}</div>
                    ${resolvedOptImages[k] ? `<img src="${resolvedOptImages[k]}" alt="Opsi ${k}" style="max-width:100%;max-height:150px;margin-top:6px;border-radius:4px;border:1px solid #E2E8F0;display:block;">` : ""}
                </div>
            </label>
        `,
      )
      .join("");
  } else if (q.tipe_soal === "mcma") {
    const arr = Array.isArray(saved) ? saved : [];
    optArea.innerHTML =
      `<div style="font-size:0.74rem;color:#334155;font-weight:600;margin-bottom:6px;">Pilih lebih dari satu jawaban benar:</div>` +
      ["A", "B", "C", "D"]
        .filter((k) => opts[k] || resolvedOptImages[k])
        .map(
          (k) => `
            <label style="display:flex;align-items:flex-start;gap:8px;padding:10px;border:1px solid ${arr.includes(k) ? "#0F172A" : "#E2E8F0"};border-radius:8px;margin-bottom:8px;cursor:pointer;background:${arr.includes(k) ? "#F8FAFC" : "#FFFFFF"};font-size:0.86rem;">
                <input type="checkbox" value="${k}" ${arr.includes(k) ? "checked" : ""} onchange="saveMcmaAns('${q.id}')" style="margin-top:3px;">
                <div style="flex:1;">
                    <div><strong>${k}.</strong> ${opts[k] || ""}</div>
                    ${resolvedOptImages[k] ? `<img src="${resolvedOptImages[k]}" alt="Opsi ${k}" style="max-width:100%;max-height:150px;margin-top:6px;border-radius:4px;border:1px solid #E2E8F0;display:block;">` : ""}
                </div>
            </label>
        `,
        )
        .join("");
  } else if (q.tipe_soal === "category") {
    const stmts = opts.statements || [];
    const labels = opts.labels || ["Benar", "Salah"];
    const ansArr = Array.isArray(saved)
      ? saved
      : new Array(stmts.length).fill(null);
    optArea.innerHTML = `
            <table style="width:100%;border-collapse:collapse;font-size:0.82rem;">
                <thead><tr style="background:#F1F5F9;"><th style="padding:8px;text-align:left;">Pernyataan</th><th>${labels[0]}</th><th>${labels[1]}</th></tr></thead>
                <tbody>
                    ${stmts
                      .map(
                        (s, idx) => `
                        <tr style="border-bottom:1px solid #E2E8F0;">
                            <td style="padding:8px;">${s}</td>
                            <td style="text-align:center;"><input type="radio" name="catRow_${idx}" ${ansArr[idx] === labels[0] ? "checked" : ""} onchange="saveCatAns('${q.id}', ${idx}, '${labels[0]}', ${stmts.length})"></td>
                            <td style="text-align:center;"><input type="radio" name="catRow_${idx}" ${ansArr[idx] === labels[1] ? "checked" : ""} onchange="saveCatAns('${q.id}', ${idx}, '${labels[1]}', ${stmts.length})"></td>
                        </tr>
                    `,
                      )
                      .join("")}
                </tbody>
            </table>
        `;
  }

  document.getElementById("btnPrevQ").disabled = currentIndex === 0;
  document.getElementById("btnNextQ").disabled =
    currentIndex === questions.length - 1;

  applyMathNotation(document.getElementById("simStimulusBox"));
  applyMathNotation(document.getElementById("simQuestionBox"));
}

window.saveSingleAns = (qId, val) => {
  userAnswers[qId] = val;
  saveAnswersToStorage();
  renderCurrentQuestion();
};

window.saveMcmaAns = (qId) => {
  const checked = Array.from(
    document.querySelectorAll('#simOptionsArea input[type="checkbox"]:checked'),
  )
    .map((el) => el.value)
    .sort();
  userAnswers[qId] = checked;
  saveAnswersToStorage();
  renderCurrentQuestion();
};

window.saveCatAns = (qId, rowIdx, val, totalRows) => {
  if (!Array.isArray(userAnswers[qId]))
    userAnswers[qId] = new Array(totalRows).fill(null);
  userAnswers[qId][rowIdx] = val;
  saveAnswersToStorage();
  renderNavButtons();
};

async function submitSimulation(autoSubmit = false) {
  if (isSubmitted) return;
  if (
    !autoSubmit &&
    !confirm("Yakin ingin mengakhiri simulasi dan melihat hasil analisis?")
  )
    return;

  isSubmitted = true;
  clearInterval(timerInterval);
  clearExamStorage();

  const btn = document.getElementById("btnFinishSim");
  btn.disabled = true;
  btn.textContent = "Menghitung & Menganalisis...";

  const { data, error } = await supabaseClient.rpc("submit_tryout_exam", {
    p_username: username,
    p_token: token,
    p_device_id: deviceId,
    p_package_id: packageId,
    p_answers: userAnswers,
  });

  if (error || !data || data.status !== "success") {
    alert("Gagal mengirim jawaban simulasi.");
    btn.disabled = false;
    btn.textContent = "Selesai & Kirim Jawaban";
    isSubmitted = false;
    return;
  }

  document.getElementById("resScoreBig").textContent = data.skor;

  const weakBox = document.getElementById("resWeakTopicsList");
  if (data.weak_topics && data.weak_topics.length > 0) {
    weakBox.innerHTML = data.weak_topics
      .map((t) => `• <strong>${t}</strong>`)
      .join("<br>");
  } else {
    weakBox.innerHTML = "Semua topik dikuasai dengan baik.";
  }

  const revContent = document.getElementById("resReviewContent");
  if (!data.is_premium) {
    revContent.innerHTML = `
            <div style="background:#F8FAFC;border:1px solid #CBD5E1;padding:12px;border-radius:8px;font-size:0.8rem;color:#334155;">
                Kunci jawaban detail dan pembahasan langkah demi langkah tersedia khusus untuk pengguna <strong>Paket Premium</strong>.
            </div>
        `;
  } else {
    revContent.innerHTML = data.review
      .map(
        (r, i) => `
            <div style="border:1px solid ${r.is_correct ? "#A7F3D0" : "#FECACA"};background:${r.is_correct ? "#ECFDF5" : "#FEF2F2"};padding:10px;border-radius:8px;margin-bottom:8px;font-size:0.8rem;">
                <div style="font-weight:700;color:#0F172A;">${i + 1}. ${r.pertanyaan}</div>
                <div style="margin-top:4px;">Status: <strong>${r.is_correct ? "Benar" : "Salah"}</strong> | Kunci: <strong>${JSON.stringify(r.kunci)}</strong></div>
                <div style="margin-top:6px;padding-top:6px;border-top:1px solid rgba(0,0,0,0.08);color:#334155;">
                    <strong>Pembahasan:</strong> ${r.pembahasan || "Tidak ada catatan tambahan."}
                </div>
            </div>
        `,
      )
      .join("");
  }

  const resModal = document.getElementById("simResultModal");
  resModal.style.display = "flex";
  applyMathNotation(resModal);
}

async function initSimulasi() {
  if (!username || !token || !packageId) {
    window.location.href = "BerandaEdu.html";
    return;
  }

  try {
    const savedAnsRaw = localStorage.getItem(getAnswersStorageKey());
    if (savedAnsRaw) userAnswers = JSON.parse(savedAnsRaw);
  } catch (e) {}

  const { data, error } = await supabaseClient.rpc("get_tryout_exam", {
    p_username: username,
    p_token: token,
    p_device_id: deviceId,
    p_package_id: packageId,
  });

  if (error || !data || !data.valid) {
    alert("Gagal memuat paket simulasi.");
    window.location.href = "BerandaEdu.html";
    return;
  }

  pkgInfo = data.package;
  questions = data.questions;
  groups = data.groups || [];

  if (questions.length === 0) {
    alert("Paket simulasi ini belum memiliki butir soal.");
    window.location.href = "BerandaEdu.html";
    return;
  }

  document.getElementById("simTitle").textContent = pkgInfo.nama_paket;
  document.getElementById("simMapelBadge").textContent =
    `${pkgInfo.nama_mapel} • ${questions.length} Soal`;

  startTimer(pkgInfo.durasi_menit);
  await renderCurrentQuestion();
}

document.addEventListener("DOMContentLoaded", () => {
  initSimulasi();
  document.getElementById("btnPrevQ").addEventListener("click", () => {
    if (currentIndex > 0) goToQuestion(currentIndex - 1);
  });
  document.getElementById("btnNextQ").addEventListener("click", () => {
    if (currentIndex < questions.length - 1) goToQuestion(currentIndex + 1);
  });
  document
    .getElementById("btnFinishSim")
    .addEventListener("click", () => submitSimulation(false));
});
