/* ========================================================================== */
/* MODULE: ui.js 
/* Exports shared state, constants, and UI helper functions.
/* ========================================================================== */
import * as Record from "./record.js";
import * as Rubrics from "./rubrics.js"; 
// Ensure Firestore functions are available
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { cancelAddClass } from "./record.js";

/* -------------------------------------------------------------------------- */
/* Constants
/* -------------------------------------------------------------------------- */
export const LS = { CFG: "sc/firebaseConfig", APP: "sc/appId", STORE: "sc/storageChoice" };
export const IDB_NAME = "seminar-cloud";
export const IDB_STORE = "pendingUploads";

/* -------------------------------------------------------------------------- */
/* Shared State
/* -------------------------------------------------------------------------- */
export let app, auth, db, storage;
export let currentUser = null;
export let userDoc = { role: "user", activeSubscription: false, storageUsedBytes: 0, planStorageLimit: 1 };
export let classData = {};
export let mediaStream = null;
export let mediaRecorder = null;
export let recordedChunks = [];
export let currentRecordingBlob = null;
export let timerInterval = null;
export let secondsElapsed = 0;
export let currentFacingMode = "environment";

// Setters for state
export function setFirebase(a, au, d, s) { app = a; auth = au; db = d; storage = s; }
export function setCurrentUser(u) { currentUser = u; }
export function setUserDoc(doc) { userDoc = doc; }
export function setClassData(data) { classData = data; }
export function setMediaStream(s) { mediaStream = s; }
export function setMediaRecorder(r) { mediaRecorder = r; }
export function setRecordedChunks(c) { recordedChunks = c; }
export function setCurrentRecordingBlob(b) { currentRecordingBlob = b; }
export function setTimerInterval(i) { timerInterval = i; }
export function setSecondsElapsed(s) { secondsElapsed = s; }
export function setCurrentFacingMode(m) { currentFacingMode = m; }

/* -------------------------------------------------------------- */
/* Storage Choice (firebase | gdrive | local)                     */
/* -------------------------------------------------------------- */
export function getStorageChoice() {
  return localStorage.getItem(LS.STORE) || "firebase";
}
export function setStorageChoice(choice) {
  localStorage.setItem(LS.STORE, choice);

  const sel = $("#storage-provider");
  if (sel) sel.value = choice;

  const pill = $("#account-pill");
  if (pill) pill.textContent = `Role: ${userDoc?.role || '...'} • Storage: ${choice}`;
}

/* -------------------------------------------------------------------------- */
/* DOM Utilities
/* -------------------------------------------------------------------------- */
export const $ = (s) => document.querySelector(s);
export const $$ = (s) => Array.from(document.querySelectorAll(s));

export function toast(msg, type = "info") {
  const container = $("#toast-container");
  if (container.children.length >= 3) {
    container.removeChild(container.firstChild);
  }

  const el = document.createElement("div");
  el.className = `px-3 py-2 rounded-lg text-sm border fade-enter
    ${type === "error" ? "bg-red-500/20 border-red-500/40 text-red-200" :
    type ==="success" ? "bg-emerald-500/20 border-emerald-500/44 text-emerald-200" :
    "bg-white/10 border-white/20 text-white"}`;
  el.textContent = msg;
  container.appendChild(el);
  requestAnimationFrame(() => el.classList.add('fade-enter-active'));
  setTimeout(() => {
    el.classList.remove('fade-enter-active');
    setTimeout(() => el.remove(), 200);
  }, 3000);
}

export function showScreen(id) {
  // We added the missing "signup-screen" to the VIP list!
  const known = [
    "loading-screen",
    "setup-screen",
    "auth-screen",
    "signup-screen", 
    "main-app"
  ];

  known.forEach(s => {
    // Using standard document.getElementById is much safer here
    const el = document.getElementById(s);
    if (el) {
      el.classList.toggle("hidden", s !== id);
    }
  });

  const meta = document.getElementById("metadata-screen");
  if (id === "metadata-screen") {
    if (meta && typeof meta.showModal === 'function') meta.showModal();
  } else {
    if (meta && meta.open) meta.close();
  }
}

/* -------------------------------------------------------------------------- */
/* Config Getters/Setters
/* -------------------------------------------------------------------------- */
export function getAppId() { return localStorage.getItem(LS.APP) || "seminar-cloud"; }

export function formatDuration(seconds) {
    if (seconds == null || isNaN(seconds)) return "--:--";

    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);

    return `${mins}:${secs.toString().padStart(2, "0")}`;
}

/* -------------------------------------------------------------------------- */
/* UI Updaters
/* -------------------------------------------------------------------------- */
export function updateRecordingUI(state) {
  const isIdle = state === 'idle';
  const isRecording = state === 'recording';
  const isPaused = state === 'paused';
  const isStopped = state === 'stopped';

  $("#start-rec-btn").classList.toggle('hidden', !isIdle);
  $("#stop-rec-btn").classList.toggle('hidden', !isRecording && !isPaused);
  $("#discard-rec-btn").classList.toggle('hidden', !isRecording && !isPaused);
  
  $("#pause-rec-btn").disabled = !isRecording && !isPaused;
  $("#toggle-camera-btn").disabled = isRecording || isPaused;
  
  const tagBtn = $("#tag-btn");
  if (tagBtn) {
      tagBtn.disabled = !isRecording; 
  }
  
  $("#pause-rec-btn").textContent = isPaused ? 'Resume' : 'Pause';
  
  if (isIdle) {
    $("#rec-status").textContent = "Idle";
    $("#rec-status").classList.remove('text-red-400', 'text-amber-400');
  } else if (isRecording) {
    $("#rec-status").textContent = "Recording";
    $("#rec-status").classList.add('text-red-400');
    $("#rec-status").classList.remove('text-amber-400');
  } else if (isPaused) {
    $("#rec-status").textContent = "Paused";
    $("#rec-status").classList.add('text-amber-400');
    $("#rec-status").classList.remove('text-red-400');
  } else if (isStopped) {
    $("#rec-status").textContent = "Stopped";
    $("#rec-status").classList.remove('text-red-400', 'text-amber-400');
  }
}

export function hasAccess() {
  return userDoc.activeSubscription || userDoc.role === "admin" || userDoc.role === "tester";
}

export function updateUIAfterAuth(u, docData) {
  setCurrentUser(u);
  setUserDoc(docData);

  $("#signout-btn").classList.toggle("hidden", !u);
  
  const access = hasAccess();
  $("#paywall-banner").classList.toggle("hidden", access);

  $$("#save-class-btn, #archive-class-btn, #save-new-rubric-btn").forEach(el => {
    if(el) {
      el.disabled = !access;
      el.classList.toggle("opacity-50", !access);
      el.classList.toggle("cursor-not-allowed", !access);
    }
  });

  const storageChoice = getStorageChoice();
  $("#storage-provider").value = storageChoice;
  $("#account-pill").textContent = `Role: ${userDoc.role} • Storage: ${storageChoice}`;
  
  const storageUsed = userDoc.storageUsedBytes || 0;
  const storageLimit = userDoc.planStorageLimit || 1;
  const percentUsed = Math.min(100, Math.max(0, (storageUsed / storageLimit) * 100));
  
  $("#storage-used").textContent = `${(storageUsed / 1e9).toFixed(2)} GB`;
  $("#storage-limit").textContent = `${(storageLimit / 1e9).toFixed(1)} GB`;
  $("#storage-progress").style.width = `${percentUsed}%`;
  
  $("#low-storage-banner").classList.toggle("hidden", percentUsed < 90);
}

// ================================
// LOAD CLASS INTO EDITOR (EDIT ONLY)
// ================================
export function loadClassIntoEditor(classId) {
  const cls = classData[classId];

  // If nothing selected, fully clear editor
  if (!cls) {
    clearClassEditor();

    // Hide edit/delete controls
    const dangerZone = document.getElementById("class-danger-zone");
    if (dangerZone) dangerZone.classList.add("hidden");

    return;
  }

  // Populate editor fields
  $("#class-title").value = cls.title || "";
  $("#class-archive-date").value = cls.archiveDate || "";
  $("#class-delete-date").value = cls.deleteDate || "";
 $("#class-roster").value = (cls.participants || []).join("\n");
        // 📅 NEW: Load Year and Term (with safe defaults for old classes)
        $("#class-year").value = cls.academicYear || "2025-2026";
        $("#class-term").value = cls.term || "Full Year";
  // Show edit/delete controls when a class is selected
  const dangerZone = document.getElementById("class-danger-zone");
  if (dangerZone) dangerZone.classList.remove("hidden");
  $("#cancel-class-edit-btn")?.classList.remove("hidden");
}

// ================================
// CLEAR CLASS EDITOR (NEW / CANCEL)
// NO DATA IS CREATED OR MUTATED HERE
// ================================

export function clearClassEditor() {
    // Reset dropdown selection
    $("#classes-list").value = "";

    // Clear form fields
    $("#class-title").value = "";
    $("#class-archive-date").value = "";
    $("#class-delete-date").value = "";
    $("#class-roster").value = "";

    // Preserve the selected Academic Year and Term

    // Hide editing controls
    $("#class-danger-zone")?.classList.add("hidden");
    $("#cancel-class-edit-btn")?.classList.add("hidden");

    // Focus for UX
    $("#class-title").focus();
}


export function refreshMetadataClassList() {
    const metaClassSelect = $("#meta-class");
    if (!metaClassSelect) return;

    // Reset dropdown
    metaClassSelect.innerHTML = '<option value="">-- Select a Class / Event --</option>';

    // 🕵️ Get the active Year and Term from the main settings to use as strict filters!
    const activeYear = $("#class-year") ? $("#class-year").value : null;
    const activeTerm = $("#class-term") ? $("#class-term").value : null;

    // ✅ USE LOCAL MODULE STATE (NOT UI.)
    Object.values(classData || {}).forEach(classDoc => {
        // 🛑 FILTER A: Ignore archived classes completely
        if (classDoc.archived) return;

        // 🛑 FILTER B: Strict Year Match
        if (activeYear && classDoc.academicYear !== activeYear) return;

        // 🛑 FILTER C: Strict Term Match
        if (activeTerm && classDoc.term !== activeTerm) return;

        // If it survives all three filters, draw it!
        const opt = document.createElement("option");
        opt.value = classDoc.id;
        opt.textContent = classDoc.title || "Untitled";
        metaClassSelect.appendChild(opt);
    });

    // Sentinel option
    const addOpt = document.createElement("option");
    addOpt.value = "__add__";
    addOpt.textContent = "➕ Add new class / event...";
    metaClassSelect.appendChild(addOpt);
}

/* -------------------------------------------------------------------------- */
/* Global Event Handlers
/* -------------------------------------------------------------------------- */
export function handleTabClick(e, refreshClassesList, refreshMyRubrics, startPreviewSafely, loadLibrary) {
  const btn = e.target.closest(".app-tab");
  if (!btn) return;

  const tabId = btn.dataset.tab;

  if (!hasAccess() && (tabId === 'tab-record' || tabId === 'tab-library' || tabId === 'tab-analytics')) {
    toast("This feature requires an active subscription.", "error");
    return;
  }

  $$(".app-tab-content").forEach(el => {
    if (el) el.classList.add("hidden");
  });

  const metaScreen = $("#metadata-screen");
  if (metaScreen && metaScreen.open) metaScreen.close();

  $(`#${tabId}`)?.classList.remove("hidden");

  $$(".app-tab").forEach(el =>
    el.setAttribute("aria-selected", el.dataset.tab === tabId)
  );

  console.log(`Switched to tab: ${tabId}`);

  // Fix preview visibility when entering Record tab
  if (tabId === "tab-record") {
    const previewScreen = $("#preview-screen");
    const previewBtn = $("#manual-preview-btn");

    if (previewScreen) {
      previewScreen.classList.add("hidden");
      previewScreen.classList.remove("recording-active", "paused-border");
    }

    if (previewBtn) {
        previewBtn.classList.remove("hidden");
        previewBtn.textContent = "Start Preview";
        previewBtn.title = ""; // Keep native tooltip dead
        previewBtn.classList.add("bg-[#0033A0]"); // Make sure it stays blue
        
        // 🔒 FIX: Lock the Record button when switching tabs!
        const recBtn = $("#start-rec-btn");
        const recTooltip = $("#record-tooltip");
        
        if (recBtn) {
            recBtn.disabled = true; // HTML instantly dims it to dark red
            recBtn.title = ""; // Keep native white tooltip dead
             // Reset custom tooltip
        }
    }
  }

  if (tabId !== 'tab-record') {
    const progressEl = $("#upload-progress");
    if (progressEl) progressEl.style.width = '0%';
  }

  if (tabId === 'tab-manage') {
    refreshClassesList();
  }

  if (tabId === 'tab-rubrics') {
    refreshMyRubrics();
  }
  
  if (tabId === 'tab-library') {
    loadLibrary();
  }
}

export function handleRubricTabClick(e) {
  const btn = e.target.closest(".sub-tab");
  if (!btn) return;
  
  const tabId = btn.dataset.subtab;
  $$(".rubric-sub-tab-content").forEach(el => el.classList.toggle("hidden", el.id !== tabId));
  $$(".sub-tab").forEach(el => el.setAttribute("aria-selected", el.dataset.subtab === tabId));
}

export function handleAddRubricRow() {
  // Deprecated UI helper, now handled in Rubrics.js addBuilderRow
}

/* -------------------------------------------------------------------------- */
/* Reusable Confirmation Modal
/* -------------------------------------------------------------------------- */
let confirmPromiseResolver = null;

export function showConfirm(message, title = "Are you sure?", confirmText = "OK") {
  const modal = $("#confirm-modal");
  const msgEl = $("#confirm-message");
  const titleEl = $("#confirm-title");
  const yesBtn = $("#confirm-btn-yes");
  const noBtn = $("#confirm-btn-no");

  msgEl.innerHTML = message;
  titleEl.textContent = title;
  yesBtn.textContent = confirmText;

  if (confirmText.toLowerCase() === 'delete' || confirmText.toLowerCase() === 'discard') {
    yesBtn.classList.remove('bg-[#0033A0]', 'hover:bg-primary-500');
    yesBtn.classList.add('bg-red-600', 'hover:bg-red-500');
  } else {
    yesBtn.classList.remove('bg-red-600', 'hover:bg-red-500');
    yesBtn.classList.add('bg-[#0033A0]', 'hover:bg-primary-500');
  }
  
  modal.showModal();

  return new Promise((resolve) => {
    confirmPromiseResolver = resolve;

    // Remove old listeners to prevent stacking
    const newYes = yesBtn.cloneNode(true);
    const newNo = noBtn.cloneNode(true);
    yesBtn.parentNode.replaceChild(newYes, yesBtn);
    noBtn.parentNode.replaceChild(newNo, noBtn);

    newYes.addEventListener('click', () => {
       modal.close();
       resolve(true);
    });

    newNo.addEventListener('click', () => {
       modal.close();
       resolve(false);
    });
      
    modal.onclose = () => {
       if (modal.returnValue !== 'true') resolve(false);
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Error Handlers & Placeholders
/* -------------------------------------------------------------------------- */
export function setupGlobalErrorHandlers() {
  window.onerror = (m, s, l, c, e) => {
    const error = e || m;
    console.error("Global Error:", error);
    $("#error-display").textContent = `Error: ${error.message || m}\nAt: ${s}:${l}:${c}`;
    $("#error-display").classList.remove("hidden");
  };
  window.onunhandledrejection = (event) => {
    console.error("Unhandled Rejection:", event.reason);
    $("#error-display").textContent = `Error: ${event.reason?.message || event.reason}`;
    $("#error-display").classList.remove("hidden");
  };
  window.addEventListener('beforeunload', e => {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      e.preventDefault(); 
      e.returnValue = '';
    }
  });
}

export function mockUpdateStorageUsage(bytes){
  if (!userDoc) return;
  userDoc.storageUsedBytes = bytes;
  updateUIAfterAuth(currentUser, userDoc);
  console.log(`Mock storage usage updated to ${(bytes / 1e9).toFixed(2)} GB`);
}

/* -------------------------------------------------------------------------- */
/* PWA Service Worker Registration
/* -------------------------------------------------------------------------- */
export async function registerSW() {
  if (!("serviceWorker" in navigator)) return;

  // Disable service workers during local development
  const isLocalDevelopment = [
    "localhost",
    "127.0.0.1",
    "[::1]"
  ].includes(window.location.hostname);

  if (isLocalDevelopment) {
    const registrations =
      await navigator.serviceWorker.getRegistrations();

    for (const registration of registrations) {
      const worker = registration.active ||
        registration.waiting ||
        registration.installing;

      if (worker &&
          new URL(worker.scriptURL).pathname.endsWith("/sca-sw.js")) {
        await registration.unregister();
      }
    }

    console.log("[SW] Disabled for local development.");
    return;
  }

  try {
    const reg = await navigator.serviceWorker.register("./sca-sw.js", { scope: "./" });
    console.log("✅ Service Worker registered successfully.");

    if (!document.getElementById("update-banner-style")) {
      const style = document.createElement("style");
      style.id = "update-banner-style";
      style.textContent = `
        @keyframes slideDownFade { 0% { opacity: 0; transform: translate(-50%, -30px); } 100% { opacity: 1; transform: translate(-50%, 0); } }
        @keyframes slideUpFadeOut { 0% { opacity: 1; transform: translate(-50%, 0); } 100% { opacity: 0; transform: translate(-50%, -30px); } }
        @keyframes pingGlow { 0% { box-shadow: 0 0 0 0 rgba(14,116,144,0.6); } 70% { box-shadow: 0 0 0 12px rgba(14,116,144,0); } 100% { box-shadow: 0 0 0 0 rgba(14,116,144,0); } }
        #update-banner { animation: slideDownFade 0.5s ease-out forwards, pingGlow 1.4s ease-out 0.3s; text-shadow: 0 0 4px rgba(0,0,0,0.5); }
        #update-banner.fade-out { animation: slideUpFadeOut 0.5s ease-in forwards; }
      `;
      document.head.appendChild(style);
    }

    reg.onupdatefound = () => {
      const newWorker = reg.installing;
      if (!newWorker) return;
      newWorker.onstatechange = () => {
        if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
            const banner = document.createElement("div");
            banner.id = "update-banner";
            banner.className = `fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-[#0e7490]/90 backdrop-blur-md text-white text-sm px-5 py-2.5 rounded-2xl shadow-lg border border-white/10 cursor-pointer transition hover:bg-[#0e7490]/100`;
            banner.textContent = "🔄 A new update is available — click to refresh";
            banner.onclick = () => {
              newWorker.postMessage({ type: "SKIP_WAITING" });
              banner.textContent = "⏳ Updating…";
              banner.classList.add("opacity-80");
              setTimeout(() => window.location.reload(), 500);
            };
            document.body.appendChild(banner);
            setTimeout(() => {
              banner.classList.add("fade-out");
              setTimeout(() => banner.remove(), 600);
            }, 20000);
        }
      };
    };

  } catch (e) {
    console.error("❌ Service Worker registration failed:", e);
  }
}

/* -------------------------------------------------------------------------- */
/* Local / USB Storage Helper
/* -------------------------------------------------------------------------- */
export async function saveToLocalDevice(blob, filename) {
  try {
    if (window.showSaveFilePicker) {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: "Video File", accept: { "video/webm": [".webm"] } }]
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return true;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch (err) {
    if (err.name !== "AbortError") {
      console.error("Local save error:", err);
      toast("Failed to save to device: " + err.message, "error");
    }
    return false;
  }
}

/* ========================================================================== */
/* SPLIT-SCREEN VIDEO PLAYER
/* ========================================================================== */

export function openVideoPlayer(url, title = "Video Playback") {
  const container = document.getElementById("player-screen");
  const video = document.getElementById("main-player");
  const titleEl = document.getElementById("player-title");

  if (!container || !video) return;

  try { video.pause(); } catch {}
  video.removeAttribute("src");
  video.src = "";
  video.srcObject = null;
  video.autoplay = false;
  video.muted = false;
  video.playsInline = true;
  video.src = url;

  if (titleEl) titleEl.textContent = title;
  
  // ✅ IMPORTANT: Correctly reveal the div (remove hidden class)
  container.classList.remove("hidden");
}

export function closeVideoPlayer() {
  const container = document.getElementById("player-screen");
  const video = document.getElementById("main-player");
  if (video) {
    try { video.pause(); } catch {}
    video.removeAttribute("src");
    video.src = "";
    video.srcObject = null;
  }
  if (container) container.classList.add("hidden");
}

/* -------------------------------------------------------------------------- */
/* Fullscreen Button
/* -------------------------------------------------------------------------- */
export function initUIExtras() {
  const previewFS = document.getElementById("preview-fullscreen-btn");
  if (previewFS) {
    previewFS.onclick = () => {
      const v = document.getElementById("preview-player");
      if (v?.requestFullscreen) v.requestFullscreen();
    };
  }
}

/* ========================================================================== */
/* ✅ SCORING UI: SHELL ONLY
/* This function prepares the container but delegates row rendering to record.js
/* ========================================================================== */

export function renderScoringUI({ rubric, video, mode = "full" }) {
  // 1. Target the elements
  const titleEl = document.getElementById("live-scoring-rubric-title");
  const rowsContainer = document.getElementById("live-scoring-rows");
  
  // 2. Set the Title
  if (titleEl && rubric) {
      titleEl.textContent = rubric.title || "Scoring Rubric";
      titleEl.classList.remove("animate-pulse");
  }

  // 3. Clear the container so record.js can fill it cleanly
  if (rowsContainer) {
      rowsContainer.innerHTML = "";
  }
}

/* ========================================================================== */
/* ✅ COORDINATOR: Opens Video & Delegates Rendering
/* ========================================================================== */

export async function openScoringForVideo(videoId) {
  if (!db || !currentUser) {
    toast("Not signed in.", "error");
    return;
  }

  const ref = doc(db, `artifacts/${getAppId()}/users/${currentUser.uid}/videos`, videoId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      toast("Video not found.", "error");
      return;
    }

    const video = { id: snap.id, ...snap.data() };

    // 1. Set Active Video ID
    Record.setCurrentLibraryVideoId(video.id);

    // 2. Resolve Rubric
    let rubric = null;
    if (video.rubricId) {
      const rSnap = await getDoc(doc(db, `artifacts/${getAppId()}/users/${currentUser.uid}/rubrics`, video.rubricId));
      if (rSnap.exists()) rubric = { id: rSnap.id, ...rSnap.data() };
    }

   if (!rubric) {
    rubric = Rubrics.getActiveRubric();
}

    // 3. Set Active State only if a rubric exists
if (rubric) {
    Rubrics.setActiveRubric(rubric.id, rubric);
}

    // ✅ PASS TAGS TO THE RENDERER
    const existingScores = {
      finalScores: video.finalScores || {},
      notes: video.rowNotes || {},
      tags: video.tags || [],  
      duration: video.duration || 0
    };

    // 4. Define Render Logic
    const launchPlayer = (url, titleSuffix = "") => {
        openVideoPlayer(url, `${video.participant}${titleSuffix}`);
        
        // ✅ Render Buttons to the PLAYBACK ID (This is the key fix)
        if (Record.renderLiveScoringFromRubric) {
    Record.renderLiveScoringFromRubric(existingScores, "playback");
}

const scoringSaveBtn = document.getElementById("playback-save-btn");

if (scoringSaveBtn) {
    scoringSaveBtn.disabled = !rubric;
}

        const playerScreen = document.getElementById("player-screen");
        if (playerScreen) playerScreen.classList.remove("hidden");
    };

    // 5. Handle Video Loading (Cloud vs Local)
    if (video.downloadURL) {
      // ✅ CLOUD
      launchPlayer(video.downloadURL);
    } else {
      // ✅ LOCAL
      toast("Select the local video file to play.", "info");
      
      try {
        if (window.showOpenFilePicker) {
           const [fileHandle] = await window.showOpenFilePicker({
             types: [{ description: 'Video Files', accept: {'video/*': ['.webm', '.mp4', '.mov']} }],
             multiple: false
           });
           const file = await fileHandle.getFile();
           const objectUrl = URL.createObjectURL(file);
           launchPlayer(objectUrl, " (Local)");
        } else {
           // Fallback for older browsers
           let input = document.getElementById('hidden-file-input');
           if (!input) {
             input = document.createElement('input');
             input.type = 'file';
             input.id = 'hidden-file-input';
             input.accept = 'video/*';
             input.style.display = 'none';
             document.body.appendChild(input);
           }
           input.onchange = (e) => {
             const file = e.target.files[0];
             if (file) {
               const objectUrl = URL.createObjectURL(file);
               launchPlayer(objectUrl, " (Local)");
             }
           };
           input.click();
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
            console.error("File picker error:", err);
            toast("Failed to open local file.", "error");
        }
      }
    }

  } catch (e) {
    console.error("Error opening scoring:", e);
    toast("Could not open scoring.", "error");
  }
}

export async function openRubricEditor(videoId) {
  if (!db || !currentUser) {
    toast("Not signed in.", "error");
    return;
  }

  const ref = doc(db, `artifacts/${getAppId()}/users/${currentUser.uid}/videos`, videoId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      toast("Video not found.", "error");
      return;
    }

    const video = { id: snap.id, ...snap.data() };

    // ✅ Load rubric
    let rubric = null;

    if (video.rubricId) {
      const rSnap = await getDoc(
        doc(db, `artifacts/${getAppId()}/users/${currentUser.uid}/rubrics`, video.rubricId)
      );

      if (rSnap.exists()) {
        rubric = { id: rSnap.id, ...rSnap.data() };
      }
    }

    if (!rubric) {
      toast("No rubric attached.", "warning");
      return;
    }

    // ✅ CRITICAL: set active video (so saving works)
    Record.setCurrentLibraryVideoId(video.id);
    Rubrics.setActiveRubric(rubric.id, rubric);

    const existingScores = {
      finalScores: video.finalScores || {},
      notes: video.rowNotes || {},
      tags: video.tags || [],
      duration: video.duration || 0
    };

    // ✅ Render scoring UI WITHOUT video
    renderScoringUI({
      rubric,
      video,
      mode: "rubric-only"
    });

    if (Record.renderLiveScoringFromRubric) {
  Record.renderLiveScoringFromRubric(existingScores, "rubric-only", {
    container: document.getElementById("rubric-only-scoring-rows")
  });
} else {
  console.error("❌ Record.renderLiveScoringFromRubric not found!");
}
   
    const playerVideo = document.getElementById("player-video");
if (playerVideo) {
  playerVideo.pause?.();
  playerVideo.removeAttribute("src");
  playerVideo.load?.();
  playerVideo.classList.add("hidden");
}

const rubricTitleEl = document.getElementById("rubric-only-rubric-title");
if (rubricTitleEl) {
  rubricTitleEl.textContent = rubric.title || "Scoring Rubric";
}

const modal = document.getElementById("rubric-editor-screen");
if (modal) modal.showModal();

  } catch (e) {
    console.error(e);
    toast("Failed to open rubric.", "error");
  }
}

/* ========================================================================== */
/* NEW: Handle Upgrade Plan Click (Explains Cloud vs Local)
/* ========================================================================== */
export function handleUpgradePlan() {
  // Default to 1GB if undefined
  const currentLimit = (userDoc && userDoc.planStorageLimit)
    ? userDoc.planStorageLimit
    : 1000000000;

  const limitGB = (currentLimit / 1e9).toFixed(1);

  const message = `
    <div class="text-left space-y-3">
      <p><strong>Current Status:</strong> Active Subscription (${limitGB} GB Cloud Cap)</p>
      
      <div class="p-3 bg-white/5 rounded-lg border border-white/10 text-sm">
        <p class="mb-2"><strong>Tip:</strong> You can continue recording without changing your plan.</p>
        <p class="text-gray-300">
           Simply switch your Storage Provider to <strong>"Local Device / USB"</strong>. 
           Local recordings are unlimited and included in your current subscription.
           Cloud storage is limited to keep subscription costs predictable.
        </p>
      </div>

      <hr class="border-white/20 my-2">
      
      <h4 class="font-bold text-primary-400">Cloud Storage Tiers:</h4>
      <ul class="list-disc pl-5 text-sm space-y-1 text-gray-300">
        <li><strong>Base Plan:</strong> 1 GB Cloud included (≈ 30–45 minutes of video).</li>
        <li><strong>Pro Plan:</strong> Higher Cloud limits available.</li>
        <li><strong>Local Storage:</strong> Unlimited (included).</li>
      </ul>

      <p class="mt-4 text-xs text-gray-400">
        To increase your Cloud capacity, please contact support or your administrator.
      </p>
    </div>
  `;

  showConfirm(message, "Manage Cloud Storage", "Close");
}

window.__UI__ = {
  get classData() {
    return classData;
  }
};
