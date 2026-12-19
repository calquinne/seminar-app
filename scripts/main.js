/* ========================================================================== */
/* MODULE: main.js
/* Main application entry point. Imports modules and wires up events.
/* ========================================================================== */

import * as UI from "./ui.js";
import * as Auth from "./auth.js";
import * as DB from "./firestore.js";
import * as Record from "./record.js";
import * as Rubrics from "./rubrics.js"; 
import * as Analytics from "./analytics.js";

// DEV MODE flag from URL: ?dev=1
window.__DEV_ANALYTICS__ = new URLSearchParams(window.location.search).get("dev") === "1";



/** Global app version (used for cache-busting and SW sync) */
export const APP_VERSION = "v14";

/* -------------------------------------------------------------------------- */
/* Event Listeners Setup
/* -------------------------------------------------------------------------- */
function setupEventListeners() {
  

  // 1. Header Navigation
  const helpBtn = UI.$("#nav-help");
  if (helpBtn) helpBtn.onclick = () => UI.$("#help-faq-screen").showModal();

  const accountBtn = UI.$("#nav-account");
  if (accountBtn) accountBtn.onclick = () => {
    const manageTabButton = UI.$(".app-tab[data-tab='tab-manage']");
    if (manageTabButton) manageTabButton.click();
  };

  const signoutBtn = UI.$("#signout-btn");
  if (signoutBtn) signoutBtn.onclick = Auth.handleSignOut;

 // ==========================================
  // NEW: Subscribe Button (Paywall Banner)
  // ==========================================
  const subscribeBtn = document.getElementById("subscribe-btn");
  if (subscribeBtn) {
      subscribeBtn.addEventListener("click", () => {
          UI.toast("Subscription portal coming soon!", "info");
      });
  }
  
  // 1.5 Upgrade Plan Button (New)
  const upgradeBtn = UI.$("#upgrade-plan-btn");
  if (upgradeBtn) {
      upgradeBtn.onclick = () => UI.handleUpgradePlan();
  }

  // 2. Setup Screen: Save Button
  const setupSave = UI.$("#setup-save");
  if (setupSave) {
    setupSave.onclick = () => {
      const rawConfig = UI.$("#setup-config").value.trim();
      if (!rawConfig) {
        UI.toast("Please paste a JSON config.", "error");
        return;
      }

      try {
        JSON.parse(rawConfig);
        localStorage.setItem(UI.LS.CFG, rawConfig);
        
        // Define storageChoiceEl before using it
        const storageChoiceEl = UI.$("#setup-storage-choice"); 
        const choice = (storageChoiceEl && storageChoiceEl.checked) ? storageChoiceEl.value : "local";
        UI.setStorageChoice(choice);

        UI.toast("Config saved. Reloading...", "success");
        setTimeout(() => window.location.reload(), 1000);
      } catch (e) {
        UI.toast("Invalid JSON format.", "error");
      }
    };
  }

  // 3. Setup Screen: Offline Button
  const setupOffline = UI.$("#setup-offline");
  if (setupOffline) {
    setupOffline.onclick = () => {
      localStorage.removeItem(UI.LS.CFG);
      UI.setStorageChoice("local"); // Default fallback
      UI.toast("Offline mode enabled.", "info");
      
      // Attempt to reload or let Auth handle the "no config" state
      window.location.reload();
    };
  }

  // 4. Auth Forms
// Email/password form listeners are managed by auth.js

const googleBtn = UI.$("#auth-google-btn");
if (googleBtn) googleBtn.onclick = Auth.handleGoogleSignIn;

  // 5. Main App Tabs
  UI.$$(".app-tab").forEach((btn) => {
    btn.onclick = (e) => {
      // Standard UI Switching
      UI.handleTabClick(
        e,
        DB.refreshClassesList,      
        Rubrics.loadSavedRubrics,   
        Record.startPreviewSafely,  
        DB.loadLibrary              
      );

      // ✅ FIX: Force Analytics to Reload every time you click the tab
      if (btn.dataset.tab === "tab-analytics") {
          Analytics.loadAnalytics();
      }
    };
  });
  
  // Rubric Sub-tabs
  UI.$$(".sub-tab").forEach((btn) => {
      btn.onclick = UI.handleRubricTabClick;
  });
  // ----------------------------------------------------
  // 5.5 Analytics Controls (Add this new section)
  // ----------------------------------------------------
  const exportCsvBtn = UI.$("#analytics-export-btn");
  if (exportCsvBtn) {
      exportCsvBtn.onclick = () => {
          console.log("Exporting CSV..."); // Debug log to prove it clicks
          Analytics.downloadCSV();
      };
  }
  
  // Refresh Button Logic
  const refreshBtn = UI.$("#analytics-refresh-btn");
  if (refreshBtn) {
      refreshBtn.onclick = () => {
          UI.toast("Refreshing analytics...", "info");
          Analytics.loadAnalytics();
      };
  }
  // 6. Rubric Builder
  const addRowBtn = UI.$("#add-rubric-row-btn");
  if (addRowBtn) addRowBtn.onclick = () => Rubrics.addBuilderRow();
  
  const saveRubricBtn = UI.$("#save-new-rubric-btn");
  if (saveRubricBtn) saveRubricBtn.onclick = Rubrics.saveRubric;
  
  // Initialize one empty row on load if builder exists
  if (UI.$("#rubric-builder-rows")) {
      Rubrics.addBuilderRow();
  }

 // 7. Class / Event Manager

// New Class (clears editor for fresh entry)
const newClassBtn = UI.$("#new-class-btn");
if (newClassBtn) newClassBtn.onclick = UI.clearClassEditor;


// Cancel Class Edit
const cancelClassEditBtn = UI.$("#cancel-class-edit-btn");
if (cancelClassEditBtn) {
    cancelClassEditBtn.onclick = () => {
        if (!confirm("Cancel editing this class? Any unsaved changes will be discarded.")) {
            return;
        }

        UI.clearClassEditor();
    };
}

// Save / Update Class
const saveClassBtn = UI.$("#save-class-btn");
if (saveClassBtn) saveClassBtn.onclick = DB.handleSaveClass;

// 👤 Profile Save Button
    const saveProfileBtn = UI.$("#save-profile-btn");
    if (saveProfileBtn) saveProfileBtn.onclick = DB.saveUserProfile;

// 🕵️ NEW: Trigger the list refresh the instant the toggle is clicked
    const showArchToggle = UI.$("#show-archived-classes");
    if (showArchToggle) showArchToggle.onchange = DB.refreshClassesList;

   // 🔄 NEW: Trigger a list refresh and clear the selection when the Academic Year changes!
    const yearSelect = UI.$("#class-year");
    if (yearSelect) {
        yearSelect.addEventListener("change", () => {
            UI.$("#classes-list").value = ""; // Force them off the current class to prevent accidental overwrites
            DB.refreshClassesList();          // Rebuild the list for the new year
        });
    }
    
    // 🔄 NEW: Trigger a list refresh and clear the selection when the Term changes!
    const termSelect = UI.$("#class-term");
    if (termSelect) {
        termSelect.addEventListener("change", () => {
            UI.$("#classes-list").value = ""; // Force them off the current class to prevent accidental overwrites
            DB.refreshClassesList();          // Rebuild the list for the new term
        });
    }

// Archive Class (non-destructive)
const archiveClassBtn = UI.$("#archive-class-btn");
if (archiveClassBtn) archiveClassBtn.onclick = DB.handleArchiveClass;

// Load selected class into editor
const classesList = UI.$("#classes-list");
if (classesList) {
  classesList.onchange = (e) => UI.loadClassIntoEditor(e.target.value);
}

// Rename Class
const renameClassBtn = UI.$("#rename-class-btn");
if (renameClassBtn) {
  renameClassBtn.onclick = async () => {
    const classId = UI.$("#classes-list")?.value;
    if (!classId || !UI.classData[classId]) {
      UI.toast("Select a class to rename first.", "warning");
      return;
    }

    const currentTitle = UI.classData[classId].title || "";
    const newTitle = prompt("Enter new class name:", currentTitle);

    if (!newTitle || newTitle.trim() === currentTitle) return;

    try {
      await DB.handleRenameClass({
        classId,
        newTitle: newTitle.trim(),
        participants: UI.classData[classId].participants || []
      });

      // Update UI cache
      UI.classData[classId].title = newTitle.trim();

      await DB.loadClasses();
      UI.loadClassIntoEditor(classId);

      UI.toast("Class renamed successfully.", "success");
    } catch (err) {
      console.error("Rename failed:", err);
      UI.toast("Failed to rename class.", "error");
    }
  };
}

// Delete Class (ARCHIVE ONLY — SAFE)
const deleteClassBtn = UI.$("#delete-class-btn");
if (deleteClassBtn) {
  deleteClassBtn.onclick = async () => {
    const classId = UI.$("#classes-list")?.value;

    if (!classId || !UI.classData?.[classId]) {
      UI.toast("Select a class to delete first.", "warning");
      return;
    }

    const classTitle = UI.classData[classId].title || "this class";

    const confirmed = await UI.showConfirm(
      `Are you sure you want to delete "${classTitle}"?\n\nThis will NOT delete recordings — it will only archive this class.`,
      "Confirm Delete",
      "Delete Class"
    );

    if (!confirmed) return;

    try {
      await DB.archiveClass({
        db: UI.db,                 // ✅ REQUIRED (fixes “db missing”)
        appId: UI.getAppId(),
        uid: UI.currentUser.uid,
        id: classId
      });

      // Update local cache
      UI.classData[classId].archived = true;

      // Reset UI
      UI.clearClassEditor();
      await DB.refreshClassesList(); // ✅ correct module; NOT UI.refreshClassesList()

      UI.toast("Class deleted (archived).", "success");
    } catch (err) {
      console.error("Delete failed:", err);
      UI.toast("Failed to delete class.", "error");
    }
  };
}

  // ----------------------------------------------------
  // 8. Recording / Metadata (NEW: Group Project Logic)
  // ----------------------------------------------------
  const assessmentTypeSelect = UI.$("#metadata-recording-type");
  const individualDropdown = UI.$("#metadata-student-select");
  const groupContainer = UI.$("#group-participant-container");
  const groupListDiv = UI.$("#group-participant-list");
  const selectAllCheckbox = UI.$("#group-select-all");
  const groupNameInput = UI.$("#metadata-group-tag");
  const addPartContainer = UI.$("#add-participant-container"); // Reference to "Add New" box

  const groupAddPartBtn = UI.$("#group-add-participant-btn");

if (groupAddPartBtn) {
    groupAddPartBtn.onclick = () => {
        if (!UI.$("#meta-class").value ||
            UI.$("#meta-class").value === "__add__") {
            UI.toast("Select a class first.", "warning");
            return;
        }

        if (addPartContainer) {
            addPartContainer.classList.remove("hidden");
            UI.$("#new-participant-name")?.focus();
        }
    };
}

  // A. Toggle between Individual and Group Mode
  if (assessmentTypeSelect) {
    assessmentTypeSelect.onchange = (e) => {
      const isGroupMode = e.target.value === "group";
      
      if (isGroupMode) {
        // GROUP MODE:
        // 1. Hide Individual Dropdown & Stop Validating it
        if (individualDropdown) {
             individualDropdown.classList.add("hidden");
             individualDropdown.required = false; 
        }
        // 2. Hide "Add Participant" Box (Clean UI)
        if (addPartContainer) addPartContainer.classList.add("hidden");

        // 3. Show Group List & Require Group Name
        if (groupContainer) groupContainer.classList.remove("hidden");
        if (groupNameInput) groupNameInput.required = true;
        
        populateGroupChecklist();
      } else {
        // INDIVIDUAL MODE:
        // 1. Show Individual Dropdown & Require it
        if (individualDropdown) {
            individualDropdown.classList.remove("hidden");
            individualDropdown.required = true; 
        }
        // 2. Show "Add Participant" Box (Restore it)
        if (addPartContainer) addPartContainer.classList.remove("hidden");

        // 3. Hide Group List
        if (groupContainer) groupContainer.classList.add("hidden");
        if (groupNameInput) groupNameInput.required = false;
      }
    };
  }

  // B. Helper to Populate the Checklist
  function populateGroupChecklist() {
    if (!groupListDiv || !individualDropdown) return;
    
    // Clear old list
    groupListDiv.innerHTML = "";

    // Copy options from the existing dropdown
    Array.from(individualDropdown.options).forEach(option => {
      // Skip empty placeholders
      if (!option.value || option.value === "__add__" || option.disabled) return;

      const studentName = option.value;
      const studentLabel = option.text;

      // Create Checkbox Row
      const row = document.createElement("label");
      row.className = "flex items-center p-2 hover:bg-white/5 rounded cursor-pointer border-b border-white/5";
      row.innerHTML = `
        <input type="checkbox" value="${studentName}" class="group-student-checkbox w-4 h-4 rounded border-gray-600 bg-gray-700 text-primary-500 focus:ring-primary-500">
        <span class="ml-3 text-sm text-gray-200">${studentLabel}</span>
      `;
      groupListDiv.appendChild(row);
    });
  }
  // ✅ Make this global so record.js can call it when class changes
  window.populateGroupChecklist = populateGroupChecklist;

  // C. "Select All" Toggle Logic
  if (selectAllCheckbox) {
    selectAllCheckbox.onchange = (e) => {
      const isChecked = e.target.checked;
      const allCheckboxes = document.querySelectorAll(".group-student-checkbox");
      allCheckboxes.forEach(cb => cb.checked = isChecked);
    };
  }

  // ----------------------------------------------------
  // 9. Record Controls (Stop/Start/Preview)
  // ----------------------------------------------------
  const startBtn = UI.$("#start-rec-btn");
  if (startBtn) startBtn.onclick = Record.startRecording;
  
  const pauseBtn = UI.$("#pause-rec-btn");
  if (pauseBtn) pauseBtn.onclick = Record.pauseOrResumeRecording;
  
  const stopBtn = UI.$("#stop-rec-btn");
  if (stopBtn) stopBtn.onclick = Record.stopRecording;
  
    // Storage Provider selector
  const storageSelect = UI.$("#storage-provider");
  if (storageSelect) {
    storageSelect.onchange = (e) => {
      UI.setStorageChoice(e.target.value);
      UI.toast(`Storage switched to ${e.target.value}`, "info");
    };
  }

  const discardBtn = UI.$("#discard-rec-btn");
  if (discardBtn) discardBtn.onclick = Record.discardRecording;

 // ==========================================
// Local Video Upload Logic
// ==========================================
const uploadLocalBtn = document.getElementById("upload-local-video-btn");
const videoUploadInput = document.getElementById("video-upload-input");

if (uploadLocalBtn && videoUploadInput) {

    // Click button → open file picker
    uploadLocalBtn.addEventListener("click", () => {
        videoUploadInput.click();
    });

    // File selected
    videoUploadInput.addEventListener("change", (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const looksLikeVideo =
            (file.type && file.type.startsWith("video/")) ||
            /\.(mp4|webm|mov|m4v)$/i.test(file.name || "");

        if (!looksLikeVideo) {
            UI.toast("Please select a valid video file.", "error");
            return;
        }

        console.log("[Upload] File selected:", file.name);

        // send to record.js
        Record.handleLocalUpload(file);

        // reset input
        videoUploadInput.value = "";
    });
}
  
  const toggleCamBtn = UI.$("#toggle-camera-btn");
  if (toggleCamBtn) toggleCamBtn.onclick = Record.toggleCamera;
  
  const tagBtn = UI.$("#tag-btn");
  if (tagBtn) tagBtn.onclick = Record.handleTagButtonClick;

  // Manual Preview Button
    const manualPreviewBtn = UI.$("#manual-preview-btn");
    
    if (manualPreviewBtn) {
        manualPreviewBtn.onclick = async () => {
            const previewScreen = UI.$("#preview-screen");
            const isActive = previewScreen && !previewScreen.classList.contains("hidden");

            if (!isActive) {
                // Let record.js handle the startup and button unlocking!
                await Record.startPreviewSafely();
            } else {
                // THE MAGIC FIX: Pass control to our perfectly wired stop function!
                Record.stopPreview(); 
            }
        };
    }
  
  // Preview Fullscreen Button
  const previewFS = UI.$("#preview-fullscreen-btn");
  if (previewFS) {
    previewFS.onclick = () => {
      const v = UI.$("#preview-player");
      if (v?.requestFullscreen) v.requestFullscreen();
    };
  }

  // ----------------------------------------------------
  // 10. Metadata Form Handling
  // ----------------------------------------------------
  const metaForm = UI.$("#metadata-form");
  if (metaForm) metaForm.onsubmit = (e) => Record.handleMetadataSubmit(e);
  
  const metaClass = UI.$("#meta-class");
  if (metaClass) metaClass.onchange = Record.handleMetadataClassChange;
  
  const metaPart = UI.$("#metadata-student-select");
  if (metaPart) metaPart.onchange = Record.handleMetadataParticipantChange;
  
  const addPartBtn = UI.$("#add-participant-btn");
  if (addPartBtn) addPartBtn.onclick = Record.handleAddNewParticipant;

  const cancelUploadBtn = UI.$("#cancel-upload-btn");
  if (cancelUploadBtn) cancelUploadBtn.onclick = async () => {
    const confirmed = await UI.showConfirm(
      "Discard recording?",
      "Cancel Upload?",
      "Discard"
    );
    if (confirmed) {
      UI.$("#metadata-screen").close();
      Record.discardRecording();
    }
  };

  // ----------------------------------------------------
  // 11. Video Player Controls (Library/Playback)
  // ----------------------------------------------------
  const playbackCloseBtn = UI.$("#playback-close-btn");
  if (playbackCloseBtn) playbackCloseBtn.onclick = () => UI.closeVideoPlayer();

  const legacyCloseBtn = UI.$("#player-close-btn");
  if (legacyCloseBtn) legacyCloseBtn.onclick = () => UI.closeVideoPlayer();

  const getMainPlayer = () => UI.$("#main-player");
  
  const vpBack = UI.$("#player-back-10");
  if (vpBack) vpBack.onclick = () => {
      const v = getMainPlayer();
      if (v) v.currentTime = Math.max(0, v.currentTime - 10);
  };

  const vpFwd = UI.$("#player-fwd-10");
  if (vpFwd) vpFwd.onclick = () => {
      const v = getMainPlayer();
      if (v) v.currentTime = Math.min(v.duration, v.currentTime + 10);
  };

  const vpSpeed = UI.$("#player-speed");
  if (vpSpeed) vpSpeed.onchange = () => {
      const v = getMainPlayer();
      if (v) v.playbackRate = parseFloat(vpSpeed.value) || 1;
  };

  const vpFullscreen = UI.$("#player-fullscreen-btn");
  if (vpFullscreen) vpFullscreen.onclick = () => {
      const v = getMainPlayer();
      if (v?.requestFullscreen) v.requestFullscreen();
  };

  // ----------------------------------------------------
  // 12. Network & Global Events
  // ----------------------------------------------------
  window.addEventListener("online", () => {
    UI.toast("You're back online!", "success");
    DB.flushOfflineQueue();
  });

  window.addEventListener("offline", () => {
    UI.toast("You're offline. Recordings will be queued for upload.", "info");
  });

  // Global Helpers
  UI.setupGlobalErrorHandlers();
  Auth.initAuthUI();

  console.log("Event listeners attached.");
}
/* -------------------------------------------------------------------------- */
/* APPLICATION BOOTSTRAP — SINGLE ENTRY POINT
/* -------------------------------------------------------------------------- */
document.addEventListener("DOMContentLoaded", async () => {
  

  // 1. Wire UI (Synchronous)
  setupEventListeners();
  if (UI.registerSW) UI.registerSW();

  // 2. 🚧 DEV MODE — HARD SHORT CIRCUIT
  if (window.__DEV_ANALYTICS__) {
    console.warn("[DEV] 🚧 Bypassing Firebase & Auth (DEV Mode Active)");

    const fakeUser = {
      uid: "dev-user",
      email: "dev@local",
      displayName: "DEV USER"
    };

    // Mock UI for dev
    UI.updateUIAfterAuth(fakeUser, {
      role: "admin",
      activeSubscription: true,
      storageUsedBytes: 0,
      planStorageLimit: Infinity,
      planTier: "dev",
      isAdmin: true
    });

    UI.showScreen("main-app");
    return; // ⛔ STOP HERE. Do not Init Firebase.
  }

 // 3. Normal Boot
        UI.showScreen("loading-screen");

        // Initialize Firebase
        try {
            const firebaseReady = await DB.initFirebase();
            if (!firebaseReady) {
                throw new Error("Init returned false");
            }

            // Start Auth Listener
            console.log("✅ Firebase Ready. Waiting for Auth...");
            Auth.onAuthReady();
        
        } catch (e) {
            
            console.error("❌ Boot Failed:", e);
            UI.showScreen("auth-screen");
        }
});

// ==========================================
// 📅 AUTOMATIC ACADEMIC YEAR GENERATOR
// ==========================================
function generateAcademicYears() {
    const selects = ["class-year", "lib-filter-year", "analytics-year-filter"];
    
    // 1. Ask the computer what day it is
    const today = new Date();
    const currentYear = today.getFullYear();
    const currentMonth = today.getMonth(); // 0 = Jan, 7 = Aug
    
    // 2. If it is before August, the "current" school year actually started last year
    const activeStartYear = currentMonth >= 7 ? currentYear : currentYear - 1;
    const activeYearString = `${activeStartYear}-${activeStartYear + 1}`;

    selects.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        
        const isFilter = id.includes("filter"); // Check if this is a search filter

        // 3. Loop from 2025 (App creation) to 3 years in the future
        for (let y = 2025; y <= activeStartYear + 3; y++) {
            const yearStr = `${y}-${y + 1}`;
            const opt = document.createElement("option");
            opt.value = yearStr;
            opt.textContent = yearStr;
            el.appendChild(opt);
        }
        
        // 4. Automatically select the CURRENT school year so teachers don't have to!
        el.value = activeYearString;
    });
}

// Run the generator the second the app opens!
generateAcademicYears();