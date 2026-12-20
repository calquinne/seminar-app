/* ==========================================================================
 * MODULE: firestore.js (FINAL GOLD: Polished & Verified)
 * Handles all Firestore interactions (read/write/upload), Library rendering,
 * Offline Queue, Smart Delete, and Class Management.
 * ========================================================================== */

import * as UI from "./ui.js"; 

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { 
  getFirestore, collection, doc, addDoc, setDoc, getDoc, getDocs,
    updateDoc, deleteDoc, query, where, orderBy, serverTimestamp,
    enableIndexedDbPersistence, arrayUnion, writeBatch, increment
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { 
  getStorage, ref, uploadBytesResumable, getDownloadURL, deleteObject 
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-storage.js";

/* -------------------------------------------------------------------------- */
/* STATE MANAGEMENT */
/* -------------------------------------------------------------------------- */
let LIBRARY_CACHE = []; // Stores videos
let RUBRIC_CACHE = {};  // Stores rubric titles

/* -------------------------------------------------------------------------- */
/* Initialization */
/* -------------------------------------------------------------------------- */
export async function initFirebase() {
  try {
   // 🚀 NEW: Hardwired SaaS Configuration!
        const productionConfig = {
            apiKey: "AIzaSyDw06kFt7C4Wyiveh0A6vBmO5azb7bRi1U",
            authDomain: "seminar-cloud-1c100.firebaseapp.com",
            projectId: "seminar-cloud-1c100",
            storageBucket: "seminar-cloud-1c100.firebasestorage.app",
            messagingSenderId: "121874296023",
            appId: "1:121874296023:web:d29beddbfc20c5708e5492",
            measurementId: "G-2VKGZ7CRRB"
        };


// Firebase configuration for isolated testing
const testConfig = {
    apiKey: "AIzaSyBs0Q2PNxendMY_X-idCdJ5xcV9qL8lSs0",
    authDomain: "reelrubric-test.firebaseapp.com",
    projectId: "reelrubric-test",
    storageBucket: "reelrubric-test.firebasestorage.app",
    messagingSenderId: "737589851300",
    appId: "1:737589851300:web:fcdfe8e9174c5d70c12231"
};

// Select Firebase environment based on hostname
const hostname = window.location.hostname;

const isLocal =
    hostname === "localhost" ||
    hostname === "127.0.0.1";

const isProduction =
    hostname === "seminar-cloud-1c100.web.app" ||
    hostname === "seminar-cloud-1c100.firebaseapp.com";

if (!isLocal && !isProduction) {
    throw new Error("Unrecognized ReelRubric environment.");
}

const config = isLocal ? testConfig : productionConfig;

console.log("[Firebase] Environment:",
    isLocal ? "TEST" : "PRODUCTION");

console.log("[Firebase] Project:", config.projectId);

        
    const app = initializeApp(config);
    const db = getFirestore(app);
    const storage = getStorage(app);
    const auth = getAuth(app); 

    try {
      await enableIndexedDbPersistence(db);
      console.log("Persistence enabled");
    } catch (err) { 
        if (err.code === 'failed-precondition') {
            console.warn("Persistence failed: Multiple tabs open.");
        } else if (err.code === 'unimplemented') {
            console.warn("Persistence not supported.");
        }
    }

    UI.setFirebase(app, auth, db, storage);
    
    // EXPOSE HELPERS GLOBALLY FOR HTML ONCHANGE EVENTS
    window.renderLibraryFiltered = renderLibraryFiltered;
    window.resetLibraryFilters = resetLibraryFilters;
    window.duplicateVideo = duplicateVideo;
    window.openEditVideo = openEditVideo;
    window.deleteVideo = deleteVideo;
    
    return true;
  } catch (e) {
    console.error("Firebase Init Error:", e);
    return false;
  }
}

export async function loadClasses() {
  if (!UI.db || !UI.currentUser) return {};

  const q = query(
    collection(UI.db, `artifacts/${UI.getAppId()}/users/${UI.currentUser.uid}/classes`)
  );

  const snapshot = await getDocs(q);
  const classes = {};

  snapshot.forEach(docSnap => {
    classes[docSnap.id] = {
      id: docSnap.id,
      ...docSnap.data()
    };
  });
  return classes;
}

/* -------------------------------------------------------------------------- */
/* Class / Event Management */
/* -------------------------------------------------------------------------- */
export async function refreshClassesList() {
    const list = UI.$("#classes-list");
    if (!list) return;

    try {
        const classData = UI.classData || {};

        // 🕵️ 1. Get Archive Status
        const showArchToggle = UI.$("#show-archived-classes");
        const showArchived = showArchToggle ? showArchToggle.checked : false;

        // 🕵️ 2. Get the currently selected Academic Year
        const yearSelect = UI.$("#class-year");
        const selectedYear = yearSelect ? yearSelect.value : null;

        // 🕵️ 3. NEW: Get the currently selected Term
        const termSelect = UI.$("#class-term");
        const selectedTerm = termSelect ? termSelect.value : null;

        list.innerHTML = '<option value="">-- Select a Class to Edit --</option>';

        Object.values(classData).forEach(cls => {
            // 🛑 FILTER A: Does it pass the archive check?
            const isArchiveMatch = !cls.archived || showArchived;
            
            // 🛑 FILTER B: Does it match the selected year? (STRICT)
            const isYearMatch = !selectedYear || cls.academicYear === selectedYear;

            // 🛑 FILTER C: NEW: Does it match the selected term? (STRICT)
            const isTermMatch = !selectedTerm || cls.term === selectedTerm;

            // If it passes ALL THREE filters, draw it on the screen!
            if (isArchiveMatch && isYearMatch && isTermMatch) {
                const opt = document.createElement("option");
                opt.value = cls.id;
                opt.textContent = cls.archived ? `${cls.title} (Archived)` : cls.title;
                list.appendChild(opt);
            }
        });
    } catch (e) {
        console.error("Error rendering classes:", e);
        UI.toast("Failed to load classes.", "error");
    }
}

export async function handleSaveClass() {
  const id = UI.$("#classes-list").value;
  const title = UI.$("#class-title").value.trim();
  const rosterStr = UI.$("#class-roster").value.trim();
  
  // ✅ Capture Date Inputs from UI
 const archiveDate = UI.$("#class-archive-date").value;
    const deleteDate = UI.$("#class-delete-date").value;
    // 📅 NEW: Grab Year and Term
    const academicYear = UI.$("#class-year").value;
    const term = UI.$("#class-term").value;

 
  if (!title) {
    UI.toast("Class title is required.", "error");
    return;
  }

  const participants = rosterStr 
    ? rosterStr.split("\n").map(s => s.trim()).filter(s => s) 
    : [];

  const classData = {
        title,
        participants,
        archiveDate,
        deleteDate,
        academicYear, // 📅 NEW: Add to database
        term,         // 📅 NEW: Add to database
        updatedAt: serverTimestamp()
    };

  try {
    const colRef = collection(UI.db, `artifacts/${UI.getAppId()}/users/${UI.currentUser.uid}/classes`);
    
    if (id) {
      await updateDoc(doc(colRef, id), classData);
      UI.toast("Class updated!", "success");
    } else {
      await addDoc(colRef, {
        ...classData,
        archived: false,
        createdAt: serverTimestamp()
      });
      UI.toast("Class created!", "success");
    }
    
   UI.setClassData(await loadClasses());
UI.clearClassEditor();
await refreshClassesList();
    
  } catch (e) {
    console.error("Save class failed:", e);
    UI.toast("Error saving class.", "error");
  }
}

// ✅ FIX: Safer Rename (Doesn't wipe roster if participants undefined)
export async function handleRenameClass({ classId, newTitle, participants }) {
  if (!classId || !newTitle) throw new Error("Missing rename data");

  const updates = { title: newTitle, updatedAt: serverTimestamp() };
  if (Array.isArray(participants)) updates.participants = participants;

  const docRef = doc(
    UI.db,
    `artifacts/${UI.getAppId()}/users/${UI.currentUser.uid}/classes`,
    classId
  );

  await updateDoc(docRef, updates);

  // Update Local Cache
  if (UI.classData && UI.classData[classId]) {
      UI.classData[classId].title = newTitle;
      if (Array.isArray(participants)) UI.classData[classId].participants = participants;
  }

  UI.toast("Class renamed.", "success");
  refreshClassesList();
}

export async function archiveClass({ db, appId, uid, id }) {
  if (!db || !appId || !uid || !id) throw new Error("archiveClass: missing params");

  await updateDoc(
    doc(db, `artifacts/${appId}/users/${uid}/classes`, id),
    { archived: true }
  );
}

/* -------------------------------------------------------------------------- */
/* File Upload & Metadata (Fixed: Header Safe Content-Type + Offline Queue) */
/* -------------------------------------------------------------------------- */
export async function uploadFile(blob, metadata) {
  if (!UI.db || !UI.currentUser) throw new Error("Not signed in.");
  if (!blob) throw new Error("NO_BLOB");

  // ---- HARD TOKEN REFRESH (REQUIRED) ----
  const auth = getAuth();
  const user = auth.currentUser;
  if (!user) throw new Error("AUTH_LOST");

  // 🔑 THIS is mandatory
  await user.getIdToken(true);

  // ---- STORAGE LIMIT CHECK ----
  const limit = UI.userDoc?.planStorageLimit ?? 1_000_000_000;
  const used  = UI.userDoc?.storageUsedBytes ?? 0;
  if (used + blob.size > limit) {
    throw new Error("STORAGE_LIMIT_EXCEEDED");
  }

  const appId = UI.getAppId();
  const videoRef = doc(
    collection(UI.db, `artifacts/${appId}/users/${user.uid}/videos`)
  );

  const videoId = videoRef.id;
  const storagePath =
    `artifacts/${appId}/users/${user.uid}/videos/${videoId}.webm`;

  const storageRef = ref(UI.storage, storagePath);

  const metadataSafe = {
    contentType: "video/webm",
    customMetadata: {
      participant: String(metadata.participant ?? "Unknown"),
      class_title: String(metadata.classEventTitle ?? "Unknown"),
    }
  };

  UI.$("#upload-progress-container")?.classList.remove("hidden");

  try {
    // 🚫 DO NOT touch blob
    const uploadTask = uploadBytesResumable(
      storageRef,
      blob,
      metadataSafe
    );

    await new Promise((resolve, reject) => {
      uploadTask.on(
        "state_changed",
        snap => {
          const pct = (snap.bytesTransferred / snap.totalBytes) * 100;
          const bar = UI.$("#upload-progress");
          if (bar) bar.style.width = `${pct}%`;
        },
        reject,
        resolve
      );
    });

    const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);

    await setDoc(videoRef, {
      ...metadata,
      id: videoId,
      storagePath,
      downloadURL,
      fileSize: blob.size,
      createdAt: serverTimestamp(),
      status: "ready"
    });

    UI.mockUpdateStorageUsage?.(used + blob.size);

    return { id: videoId, storagePath, downloadURL };

  } catch (err) {
    console.error("UPLOAD FAILED:", err);

    if (!navigator.onLine) {
      await saveToOfflineQueue(blob, metadata);
      return { queued: true };
    }

    throw err;

  } finally {
    UI.$("#upload-progress-container")?.classList.add("hidden");
  }
}

/* -------------------------------------------------------------------------- */
/* Smart Save (Routes Single vs. Group Logic) — FINAL FIXED                   */
/* -------------------------------------------------------------------------- */
export async function saveRecording(meta, blob) {
    if (!blob) throw new Error("NO_BLOB");

    // ✅ SINGLE / NON-GROUP CHECK
    // If it's not a group, or has 0-1 participants, just do the standard upload.
    if (
        meta.recordingType !== "group" ||
        !Array.isArray(meta.participants) ||
        meta.participants.length <= 1
    ) {
        return await uploadFile(blob, meta);
    }

    // --- GROUP LOGIC (Only runs if 2+ people) ---
    
    // 1. Sanitize Participants (Remove duplicates/empties)
    const participants = [
        ...new Set(meta.participants.map(p => p?.trim()).filter(Boolean))
    ];

    if (participants.length < 2) throw new Error("GROUP_REQUIRES_2");

    // 2. Identify Primary Student vs. The Rest
    const primaryStudent = participants[0];
    const remaining = participants.slice(1);

    // 3. Clean Metadata
    // We remove the raw 'participants' array so we don't duplicate that huge list into every doc.
    const { participants: _, ...safeMeta } = meta;

    // 4. Upload ONCE for the primary student
    // NOTE: uploadFile() creates the Primary Document in Firestore.
    const baseMeta = { ...safeMeta, participant: primaryStudent, isGroup: true };
    const uploadResult = await uploadFile(blob, baseMeta);

    // 5. Create "Reference Copies" for everyone else
    const colRef = collection(
        UI.db, 
        `artifacts/${UI.getAppId()}/users/${UI.currentUser.uid}/videos`
    );

    const writes = remaining.map(student => {
        // 🛑 THE FIX: Destructure 'id' out. 
        // This creates 'cleanMeta' which has NO id field at all.
        // Attempting to send { id: undefined } is what crashed Firestore.
        const { id, ...cleanMeta } = baseMeta;

        return addDoc(colRef, {
            ...cleanMeta, 
            participant: student, 
            
            // Link to the same physical file
            storagePath: uploadResult.storagePath,
            downloadURL: uploadResult.downloadURL, 
            
            // Mark as sibling/duplicate so analytics handles it correctly
            isDuplicate: true,        // keeps backend logic intact
            isGroupDuplicate: true,  // UI differentiation flag
 
            originalVideoId: uploadResult.id,
            
            createdAt: serverTimestamp(),
            status: "ready"
        });
    });

    await Promise.all(writes);
    
    console.log(`✅ Group Save Complete: 1 Primary + ${writes.length} Copies.`);
    return uploadResult;
}

/* -------------------------------------------------------------------------- */
/* Offline Handling */
/* -------------------------------------------------------------------------- */
async function saveToOfflineQueue(blob, metadata) {
  if (!window.indexedDB) return;
  const request = indexedDB.open(UI.IDB_NAME, 1);
  
  request.onupgradeneeded = (e) => {
    const db = e.target.result;
    if (!db.objectStoreNames.contains(UI.IDB_STORE)) {
      db.createObjectStore(UI.IDB_STORE, { autoIncrement: true });
    }
  };

  request.onsuccess = (e) => {
    const db = e.target.result;
    const tx = db.transaction(UI.IDB_STORE, "readwrite");
    tx.objectStore(UI.IDB_STORE).add({ blob, metadata, timestamp: Date.now() });
    UI.toast("Saved to device queue.", "info");
  };
}

export async function flushOfflineQueue() {
  if (!window.indexedDB) return;
  const request = indexedDB.open(UI.IDB_NAME, 1);
  
  request.onsuccess = (e) => {
    const db = e.target.result;
    if (!db.objectStoreNames.contains(UI.IDB_STORE)) return;

    const tx = db.transaction(UI.IDB_STORE, "readwrite");
    const store = tx.objectStore(UI.IDB_STORE);
    const getAll = store.getAll();

    getAll.onsuccess = async () => {
      const items = getAll.result;
      if (items.length === 0) return;

      UI.toast(`Uploading ${items.length} offline items...`, "info");
      
      const clearTx = db.transaction(UI.IDB_STORE, "readwrite");
      clearTx.objectStore(UI.IDB_STORE).clear();

      for (const item of items) {
        try {
            if (item.metadata?.storagePath === "local") continue;
            await uploadFile(item.blob, item.metadata);
        } catch (err) {
            console.error("Offline item upload failed:", err);
        }
      }
    };
  };
}

export async function saveLocalData(meta) {
    if (!UI.db || !UI.currentUser) {
        throw new Error("Database or user missing.");
    }

    const appId = UI.getAppId();
    const userUid = UI.currentUser.uid;
    const basePath = `artifacts/${appId}/users/${userUid}`;
    const colRef = collection(UI.db, `${basePath}/videos`);

    const batch = writeBatch(UI.db);

    // Unique identifier shared by group members
    const groupRecordingId =
        meta.isGroup && meta.participants?.length > 1
            ? doc(colRef).id
            : null;

    const participants =
        meta.participants?.length > 0
            ? meta.participants
            : [meta.participant];

    // Create individual assessment records
    participants.forEach(participantName => {
        const newDocRef = doc(colRef);

        batch.set(newDocRef, {
            ...meta,
            participant: participantName,
            id: newDocRef.id,
            groupRecordingId: groupRecordingId,
            storagePath: "local",
            downloadURL: null,
            createdAt: serverTimestamp(),
            status: "ready"
        });
    });

    // Lock the rubric and track assessment usage
    if (meta.rubricId) {
        const rubricRef = doc(
            UI.db,
            `${basePath}/rubrics`,
            meta.rubricId
        );

        batch.update(rubricRef, {
            locked: true,
            usedCount: increment(participants.length)
        });
    }

    // Save all changes together
    await batch.commit();
}

/* -------------------------------------------------------------------------- */
/* Library Management (Fetch -> Cache -> Render) */
/* -------------------------------------------------------------------------- */
export async function loadLibrary() {
  if (!UI.db || !UI.currentUser) return;
  const listEl = UI.$("#library-list");
  if (!listEl) return;
  
  listEl.innerHTML = '<p class="text-center text-gray-400">Loading library...</p>';

  try {
    // 1. Fetch Videos
    const q = query(
      collection(UI.db, `artifacts/${UI.getAppId()}/users/${UI.currentUser.uid}/videos`), 
      orderBy("recordedAt", "desc") 
    );
    const snap = await getDocs(q);
    
    // 2. Cache Videos
    LIBRARY_CACHE = [];
    snap.forEach(d => LIBRARY_CACHE.push({ id: d.id, ...d.data() }));

    // 3. Fetch & Cache Rubrics
    RUBRIC_CACHE = {};
    try {
        const rSnap = await getDocs(collection(UI.db, `artifacts/${UI.getAppId()}/users/${UI.currentUser.uid}/rubrics`));
        rSnap.forEach(d => {
            RUBRIC_CACHE[d.id] = d.data().title || "Untitled Rubric";
        });
    } catch (rubricErr) { console.warn("Library: Could not fetch rubrics", rubricErr); }

    // 4. Populate Dropdowns
    populateLibraryFilters();

    // 5. Initial Render
    renderLibraryFiltered();

  } catch (e) {
    console.error("Library load error:", e);
    listEl.innerHTML = '<p class="text-center text-red-400">Failed to load library.</p>';
  }
}

function populateLibraryFilters() {
    const classSelect = document.getElementById("lib-filter-class");
    const rubricSelect = document.getElementById("lib-filter-rubric");

    if (classSelect) {
        const currentVal = classSelect.value;
        const classes = [...new Set(LIBRARY_CACHE.map(v => v.classEventTitle).filter(Boolean))].sort();
        
        classSelect.innerHTML = `<option value="all">All Classes</option>`;
        classes.forEach(c => {
            classSelect.innerHTML += `<option value="${c}">${c}</option>`;
        });
        classSelect.value = classes.includes(currentVal) ? currentVal : "all";
    }

    if (rubricSelect) {
        const currentVal = rubricSelect.value;
        const usedRubricIds = [...new Set(LIBRARY_CACHE.map(v => v.rubricId).filter(Boolean))];
        
        rubricSelect.innerHTML = `<option value="all">All Rubrics</option>`;
        usedRubricIds.forEach(id => {
            if (RUBRIC_CACHE[id]) {
                rubricSelect.innerHTML += `<option value="${id}">${RUBRIC_CACHE[id]}</option>`;
            }
        });
        rubricSelect.value = usedRubricIds.includes(currentVal) ? currentVal : "all";
    }
}

// ✅ NEW: Reads filters and draws the list (With Duplicate & Edit Buttons)
export function renderLibraryFiltered() {
    const listEl = UI.$("#library-list");
    if (!listEl) return;

   // 1. Read Filter Values
    const classFilter = document.getElementById("lib-filter-class")?.value || "all";
    const rubricFilter = document.getElementById("lib-filter-rubric")?.value || "all";
    // 📅 NEW: Grab Year and Term filters
    const yearFilter = document.getElementById("lib-filter-year")?.value || "all";
    const termFilter = document.getElementById("lib-filter-term")?.value || "all";

    // 2. Filter Data
    if (!Array.isArray(LIBRARY_CACHE)) return;

    const filtered = LIBRARY_CACHE.filter(v => {
        // 🕵️ NEW: Look up the video's parent class to check its year and term
        const parentClass = Object.values(UI.classData || {}).find(c => c.title === v.classEventTitle);
        const vidYear = parentClass ? (parentClass.academicYear || "2025-2026") : "2025-2026";
        const vidTerm = parentClass ? (parentClass.term || "Full Year") : "Full Year";

        const matchClass = (classFilter === "all") || (v.classEventTitle === classFilter);
        const matchRubric = (rubricFilter === "all") || (v.rubricId === rubricFilter);
        // 📅 NEW: Check if the video's year and term match the dropdowns
        const matchYear = (yearFilter === "all") || (vidYear === yearFilter);
        const matchTerm = (termFilter === "all") || (vidTerm === termFilter);

        // 🛑 NEW: Require all 4 filters to match before showing the video
        return matchClass && matchRubric && matchYear && matchTerm;
    });

    if (filtered.length === 0) {
        listEl.innerHTML = '<p class="text-center text-gray-500 py-8">No recordings match your filters.</p>';
        return;
    }

    listEl.innerHTML = "";
    
    filtered.forEach((v) => {
 

      const card = document.createElement("div");
      card.dataset.videoId = v.id;
      card.className = "bg-black/30 border border-white/10 rounded-lg p-4 mb-4 flex flex-col gap-2 animate-fade-in group"; 
      
      const title = document.createElement("div");
      title.className = "font-semibold text-white flex justify-between";
      
      const primaryName = v.participant || "Unknown";
      let groupBadge = "";
      const gName = v.groupName || v.group;
      if ((v.isGroup || v.recordingType === 'group') && gName) {
          groupBadge = ` <span class="ml-2 text-xs text-primary-400 font-normal bg-primary-500/10 px-1.5 py-0.5 rounded">👥 ${gName}</span>`;
      }
      
      // Duplicate Badge// Duplicate Badge (Hide for Group Saves)
      const dupBadge =
       v.isDuplicate && !v.isGroupDuplicate
         ? ` <span class="ml-2 text-[10px] text-amber-300 border border-amber-500/30 px-1 rounded uppercase tracking-wide">Copy</span>`
         : "";
      
      // 🎨 NEW AVATAR LAYOUT 
 title.innerHTML = `
 <div class="flex items-center gap-3 mb-2">
     <div class="w-10 h-10 rounded-full bg-purple-600/30 flex items-center justify-center text-purple-300 font-extrabold text-lg shadow-sm flex-shrink-0">
         ${(primaryName || "S").charAt(0).toUpperCase()}
     </div>
     
     <div class="flex flex-col min-w-0">
         <div class="flex items-center gap-2 text-white font-bold text-base leading-tight truncate">
             ${primaryName || "Unknown Student"}
             ${groupBadge} ${dupBadge}
         </div>
         <div class="text-[10px] text-gray-500 uppercase tracking-widest font-medium mt-0.5 truncate">
             ${v.classEventTitle || "No Class"}
         </div>
     </div>
 </div>`;
      
      let dateStr = "Unknown Date";
      if (v.recordedAt) {
          const dateObj = v.recordedAt.toDate ? v.recordedAt.toDate() : new Date(v.recordedAt);
          dateStr = dateObj.toLocaleDateString();
      }
      
      const rubricTitle = (v.rubricId && RUBRIC_CACHE[v.rubricId]) 
         ? RUBRIC_CACHE[v.rubricId] 
         : "No Rubric Selected";

      const meta = document.createElement("div");
      meta.className = "text-xs text-gray-400 flex items-center gap-2 flex-wrap";
      
      // ✅ FIX: Safe File Size (Prevent NaN)
      const sizeMB = v.fileSize ? (v.fileSize / 1024 / 1024).toFixed(1) : "—";

      const markerCount = Array.isArray(v.tags) ? v.tags.length : 0;

      // ✅ NEW: Format Duration
const timeStr = UI.formatDuration(v.duration);


// Update the innerHTML to include timeStr
meta.innerHTML = `
    <span class="text-primary-300 bg-primary-500/10 border border-primary-500/20 px-1.5 py-0.5 rounded font-medium">${rubricTitle}</span>
    <span>•</span>
    <span>${dateStr}</span> 
    <span>•</span> 
    <span>${sizeMB} MB</span>
    <span>•</span> 
    <span class="text-white font-mono text-sm font-bold bg-white/10 px-1 rounded border border-white/20">${timeStr}</span> ${markerCount > 0 ? `<span class="ml-1 text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 px-1.5 py-0.5 rounded font-medium flex items-center gap-1">🎯 ${markerCount}</span>` : ""}
`;
      
      const actions = document.createElement("div");
      actions.className = "flex items-center gap-3 mt-2";

      // 1. Play
      const playBtn = document.createElement("button");
      // ✅ CHANGE: Solid UK Blue Background + White Text (Button Style)
      playBtn.className = "px-3 py-1 bg-[#0033A0] hover:bg-[#004db3] text-white text-sm font-medium rounded shadow-sm transition-colors flex items-center gap-1";
      playBtn.innerHTML = v.downloadURL ? "▶ Play" : "📂 Open";
      playBtn.onclick = () => UI.openScoringForVideo(v.id);
    // 2. Score
const scoreBtn = document.createElement("button");

scoreBtn.className = v.rubricId
  ? "group/score text-green-400 hover:text-green-300 text-sm font-medium flex items-center gap-1 cursor-pointer relative"
  : "group/score text-green-400/50 text-sm font-medium flex items-center gap-1 cursor-not-allowed relative";

scoreBtn.innerHTML = v.hasScore ? `✓ ${v.totalScore} pts` : "✎ Score";

if (v.rubricId) {
 scoreBtn.onclick = () => {
  console.log("Score clicked:", v.id, v);
  console.log("UI.openRubricEditor exists:", typeof UI.openRubricEditor);
  UI.openRubricEditor(v.id);
};
} else {
  scoreBtn.onclick = null;

  const tooltip = document.createElement("div");
  tooltip.className =
    "absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/score:block " +
    "w-max p-2 px-3 bg-gray-800 border border-white/10 text-white text-xs font-medium " +
    "rounded-lg shadow-xl z-50 pointer-events-none whitespace-nowrap";

  tooltip.textContent = "No rubric attached";

  scoreBtn.appendChild(tooltip);
}
     // 3. COPY (New)
      const copyBtn = document.createElement("button");
      // Changed to group/copy
      copyBtn.className = "group/copy relative ml-auto text-gray-500 hover:text-white transition-colors p-1.5 rounded hover:bg-white/10";
      copyBtn.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="w-4 h-4"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 0 1-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 0 1 1.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 0 0-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 0 1-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5" /></svg>
        <div class="absolute bottom-full right-0 mb-2 hidden group-hover/copy:block w-56 p-2.5 bg-gray-800 border border-white/10 text-white text-xs font-medium rounded-lg shadow-xl z-50 text-left pointer-events-none">
          Duplicate / Re-Assess<br>
          <span class="text-gray-400 font-normal">• Creates a fresh scorecard for this video.</span><br>
          <span class="text-gray-400 font-normal">• One recording, multiple grades.</span>
        </div>
      `;
      copyBtn.onclick = () => duplicateVideo(v.id);

      // 4. EDIT (New)
      const editBtn = document.createElement("button");
      // Changed to group/edit
      editBtn.className = "group/edit relative text-gray-500 hover:text-white transition-colors p-1.5 rounded hover:bg-white/10";
      editBtn.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="w-4 h-4"><path stroke-linecap="round" stroke-linejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Zm0 0L19.5 7.125" /></svg>
        <div class="absolute bottom-full right-0 mb-2 hidden group-hover/edit:block w-56 p-2.5 bg-gray-800 border border-white/10 text-white text-xs font-medium rounded-lg shadow-xl z-50 text-left pointer-events-none">
          Edit Details<br>
          <span class="text-gray-400 font-normal">• Change the Student, Class or Rubric.</span><br>
          <span class="text-amber-400 font-normal">⚠️ Warning: Changing the rubric resets the score.</span>
        </div>
      `;
      editBtn.onclick = () => openEditVideo(v.id);

      // 5. Delete
      const deleteBtn = document.createElement("button");
      // Changed to group/del
      deleteBtn.className = "group/del relative text-gray-500 hover:text-red-400 transition-colors p-1.5 rounded hover:bg-white/10";
      deleteBtn.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="w-4 h-4"><path stroke-linecap="round" stroke-linejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" /></svg>
        <div class="absolute bottom-full right-0 mb-2 hidden group-hover/del:block w-max p-2 px-3 bg-gray-800 border border-white/10 text-white text-xs font-medium rounded-lg shadow-xl z-50 text-left pointer-events-none whitespace-nowrap">
          Delete this record
        </div>
      `;
      deleteBtn.onclick = () => deleteVideo(v.id);

      actions.appendChild(playBtn);
      actions.appendChild(scoreBtn);
      actions.appendChild(copyBtn);
      actions.appendChild(editBtn);
      actions.appendChild(deleteBtn);

      card.appendChild(title);
      card.appendChild(meta);
      card.appendChild(actions);

      listEl.appendChild(card);
    });
}

// ✅ NEW: Reset Helper
export function resetLibraryFilters() {
    const c = document.getElementById("lib-filter-class");
    const r = document.getElementById("lib-filter-rubric");
    if(c) c.value = "all";
    if(r) r.value = "all";
    renderLibraryFiltered();
}

export function handleOpenLocalVideo(title) {
    UI.toast("Please use the 'Open File' button on a library card.", "info");
}

export async function handleScoringSubmit(data) {
  console.warn("handleScoringSubmit called via DB but should be handled by Record.js listener.");
}

/* ========================================================================== */
/* PHASE B: VIDEO LIFECYCLE TOOLS (Duplicate, Edit, Safe Delete)
/* ========================================================================== */

// 1. DUPLICATE VIDEO ("2 Birds, 1 Stone")
export async function duplicateVideo(originalId) {
    if (!originalId || !Array.isArray(LIBRARY_CACHE)) {
        UI.toast("Library not ready. Please wait.", "error"); 
        return; 
    }
    
    const original = LIBRARY_CACHE.find(v => v.id === originalId);
    if (!original) { UI.toast("Original video not found.", "error"); return; }

    const confirmMsg = `Duplicate this video?\n\nThis creates a NEW scorecard for "${original.participant}" linked to the SAME video file.\n\nUseful for:\n1. Grading the same student on a second rubric.\n2. Grading a group member using this same recording.`;
    
    if (!await UI.showConfirm(confirmMsg, "Duplicate Video", "Duplicate")) return;

    try {
        const colRef = collection(UI.db, `artifacts/${UI.getAppId()}/users/${UI.currentUser.uid}/videos`);
        
        const newDocData = {
            storagePath: original.storagePath,
            downloadURL: original.downloadURL,
            fileSize: original.fileSize || 0,
            duration: original.duration || 0,
            recordedAt: original.recordedAt,
            
            participant: original.participant, // Keep name

            // 🛑 SAFETY FIX: Break the group connection
            groupName: null,       
            isGroup: false,
            groupRecordingId: null,
            
            // ✅ Flags for the System
            isDuplicate: true,
            originalVideoId: originalId,
            
            classEventTitle: original.classEventTitle || "",
            rubricId: original.rubricId || "",
            recordingType: original.recordingType || "individual",
            status: "ready",
            createdAt: serverTimestamp(),

            // Reset Scores
            totalScore: 0,
            finalScores: {},
            rowNotes: {},
            hasScore: false
        };
           
        const newDocRef = await addDoc(colRef, newDocData);

        UI.toast("Video duplicated!", "success");
        await loadLibrary(); 
        openEditVideo(newDocRef.id);

    } catch (e) {
        console.error("Duplicate failed:", e);
        UI.toast("Failed to duplicate.", "error");
    }
}

// 2. OPEN EDIT MODAL
export function openEditVideo(videoId) {
    if (!Array.isArray(LIBRARY_CACHE)) return;

    const video = LIBRARY_CACHE.find(v => v.id === videoId);
    if (!video) return;

    const modal = document.getElementById("edit-video-modal");
    const idInput = document.getElementById("edit-video-id");
    const nameInput = document.getElementById("edit-video-participant");
    const classSelect = document.getElementById("edit-video-class");
    const rubricSelect = document.getElementById("edit-video-rubric");
    
    if (!modal) return;

    idInput.value = videoId;
    nameInput.value = video.participant || "";
    
    classSelect.innerHTML = '<option value="">-- No Class --</option>';
    const classes = UI.classData || {}; 
    Object.values(classes).forEach(c => {
        const sel = (c.title === video.classEventTitle) ? "selected" : "";
        classSelect.innerHTML += `<option value="${c.title}" ${sel}>${c.title}</option>`;
    });

    rubricSelect.innerHTML = '<option value="">-- No Rubric --</option>';
    Object.entries(RUBRIC_CACHE).forEach(([rId, rTitle]) => {
        const sel = (rId === video.rubricId) ? "selected" : "";
        rubricSelect.innerHTML += `<option value="${rId}" ${sel}>${rTitle}</option>`;
    });

    modal.showModal();
    
    document.getElementById("cancel-edit-btn").onclick = () => modal.close();
    document.getElementById("save-edit-btn").onclick = () => saveVideoEdits();
}

// 3. SAVE EDITS
async function saveVideoEdits() {
    const modal = document.getElementById("edit-video-modal");
    const id = document.getElementById("edit-video-id").value;
    const newName = document.getElementById("edit-video-participant").value;
    const newClass = document.getElementById("edit-video-class").value;
    const newRubricId = document.getElementById("edit-video-rubric").value;

    if (!id) return;

    const video = LIBRARY_CACHE.find(v => v.id === id);
    
    const updates = {
        participant: newName,
        classEventTitle: newClass,
        rubricId: newRubricId
    };

    if (video && video.rubricId !== newRubricId) {
        updates.totalScore = 0;
        updates.finalScores = {};
        updates.hasScore = false;
        UI.toast("Rubric changed - Score reset to 0", "info");
    }

    try {
        const docRef = doc(UI.db, `artifacts/${UI.getAppId()}/users/${UI.currentUser.uid}/videos`, id);
        await updateVideo(id, updates);
        
        UI.toast("Video updated.", "success");
        modal.close();
        loadLibrary(); 
    } catch (e) {
        console.error("Edit failed:", e);
        UI.toast("Failed to save changes.", "error");
    }
}

// 4. SMART DELETE (Protects Shared Files)
// ✅ FINAL SAFE DELETE (Uses Native Popup for Safety)
export async function deleteVideo(videoId) {
    if (!Array.isArray(LIBRARY_CACHE)) return;
    
    const video = LIBRARY_CACHE.find(v => v.id === videoId);
    if (!video) { UI.toast("Video not found.", "error"); return; }
    
    const isLocal = video.storagePath === "local";
    
    // 1. Initial Confirmation (Standard UI is fine here)
    let confirmed = false;
    if (isLocal) {
        confirmed = await UI.showConfirm("⚠️ Remove from App Library?\n\nThis will remove the data and score from Analytics, but the video file will REMAIN on your computer's hard drive.", "Delete Local Record", "Delete");
    } else {
        confirmed = await UI.showConfirm("Are you sure you want to delete this record?", "Delete Video", "Delete");
    }

    if (!confirmed) return;

    try {
        UI.toast("Deleting...", "info");

        // 2. CHECK FOR DEPENDENTS
        const othersUsingFile = LIBRARY_CACHE.filter(v => 
            v.id !== videoId && 
            v.storagePath === video.storagePath
        );

        let deleteFile = false;

        if (!isLocal && othersUsingFile.length > 0) {
            // Case A: File is shared. PROTECT IT.
            // 🛑 USE NATIVE BROWSER POPUP TO AVOID UI BUGS 🛑
            const protectConfirmed = window.confirm(
                `Protected Mode Active:\n\nThis video file is currently shared with ${othersUsingFile.length} other scorecard(s).\n\nWe will delete THIS scorecard, but the video file will remain safe for the others.\n\nClick OK to Delete Scorecard.`
            );
            
            if (!protectConfirmed) return; // User clicked Cancel
            
            deleteFile = false; 

        } else if (!isLocal) {
            // Case B: No one else uses this file. DESTROY IT.
            deleteFile = true; 
        }

        const docRef = doc(UI.db, `artifacts/${UI.getAppId()}/users/${UI.currentUser.uid}/videos`, videoId);
        await deleteDoc(docRef);

        if (deleteFile && video.storagePath) {
            try {
                const fileRef = ref(UI.storage, video.storagePath);
                await deleteObject(fileRef);
                
            } catch (err) {
                console.warn("File delete error (might already be gone):", err);
            }
        }

        UI.toast("Deleted successfully.", "success");
        await loadLibrary(); 

    } catch (e) {
        console.error("Delete failed:", e);
        UI.toast("Delete failed.", "error");
    }
}

// ✅ INDIVIDUAL SCORECARD UPDATE
export async function updateVideo(videoId, data) {
    if (!UI.db || !UI.currentUser || !videoId) {
        throw new Error("Database, user, or video ID missing.");
    }

    const path = `artifacts/${UI.getAppId()}/users/${UI.currentUser.uid}/videos`;
    const docRef = doc(UI.db, path, videoId);

    try {
        // Update only the selected student's scorecard.
        await updateDoc(docRef, data);

        // Refresh the Library with the saved information.
        await loadLibrary();

    } catch (e) {
        console.error("Update failed:", e);
        UI.toast("Failed to update record.", "error");
        throw e;
    }
}
// GROUP SCORECARD UPDATE
export async function updateGroupScores(videoId, data) {
    if (!UI.db || !UI.currentUser || !videoId) {
        throw new Error("Database, user, or video ID missing.");
    }

    const path = `artifacts/${UI.getAppId()}/users/${UI.currentUser.uid}/videos`;
    const colRef = collection(UI.db, path);
    const docRef = doc(UI.db, path, videoId);

    try {
        const snapshot = await getDoc(docRef);

        if (!snapshot.exists()) {
            throw new Error("Scorecard not found.");
        }

        const video = snapshot.data();

        if (!video.isGroup || !video.groupRecordingId) {
            throw new Error("No valid group recording connection.");
        }

        const groupQuery = query(
            colRef,
            where("groupRecordingId", "==", video.groupRecordingId)
        );

        const groupSnapshot = await getDocs(groupQuery);

        const members = groupSnapshot.docs.filter(d =>
            d.data().isGroup === true &&
            d.data().rubricId === video.rubricId
        );

        if (members.length < 2) {
            throw new Error("Not enough matching group members.");
        }

        const scoreUpdates = {};

        const allowedFields = [
            "finalScores",
            "totalScore",
            "hasScore",
            "lastScore",
            "lastScoredAt"
        ];

        allowedFields.forEach(field => {
            if (data[field] !== undefined) {
                scoreUpdates[field] = data[field];
            }
        });

        if (!Object.keys(scoreUpdates).length) {
            throw new Error("No scores to update.");
        }

        const batch = writeBatch(UI.db);

       members.forEach(member => {
    const memberUpdates = { ...scoreUpdates };

    // Save edited notes only for the selected student.
    if (member.id === videoId && data.rowNotes !== undefined) {
        memberUpdates.rowNotes = data.rowNotes;
    }

    batch.update(member.ref, memberUpdates);
});

        await batch.commit();
        await loadLibrary();

        return members.length;

    } catch (e) {
        console.error("Group score update failed:", e);
        UI.toast("Failed to update group scores.", "error");
        throw e;
    }
}
// ✅ PHASE C: ADD MARKER DURING PLAYBACK
export async function addPlaybackMarker(videoId, marker) {
    if (!videoId || !marker) return;
    
    const ref = doc(UI.db, `artifacts/${UI.getAppId()}/users/${UI.currentUser.uid}/videos`, videoId);
    
    await updateDoc(ref, {
        tags: arrayUnion(marker)
    });
}

// ==========================================
// 👤 PROFILE SETTINGS ENGINE
// ==========================================
export async function saveUserProfile() {
    const nameInput = document.getElementById("profile-instructor-name").value.trim();
    const orgInput = document.getElementById("profile-organization").value.trim();

    // 1. Validate the input
    if (!nameInput || !orgInput) {
        UI.toast("Please fill out both Profile fields.", "warning");
        return;
    }

    try {
        // 2. Get the currently logged-in user
        // Note: Make sure 'auth' matches how you reference Firebase Auth in this file!
        const user = getAuth().currentUser;
        if (!user) {
            UI.toast("You must be logged in to save.", "error");
            return;
        }

        // 3. Write to the 'users' collection using their specific UID
        const userRef = doc(getFirestore(), "users", user.uid);
        await setDoc(userRef, {
            instructorName: nameInput,
            organization: orgInput,
            updatedAt: new Date()
        }, { merge: true });

        // 4. Store it globally so the Tagging Window and PDFs can use it instantly
        window.USER_PROFILE = { instructorName: nameInput, organization: orgInput };

        // 5. Instantly push the new text to all the boxes!
        await loadUserProfile();
        
        UI.toast("Profile saved successfully!", "success");
    } catch (error) {
        console.error("Error saving profile:", error);
        UI.toast("Failed to save profile. Check console.", "error");
    }
}

// ==========================================
// 👤 LOAD PROFILE SETTINGS
// ==========================================
export async function loadUserProfile() {
    try {
        const user = getAuth().currentUser;
        if (!user) return;

        // Fetch the custom profile we saved
        const userRef = doc(getFirestore(), "users", user.uid);
        const snap = await getDoc(userRef);

        if (snap.exists()) {
            const data = snap.data();
            const instructor = data.instructorName || "";
            const org = data.organization || "";

            // 1. Inject into Profile Settings Card
            const pName = document.getElementById("profile-instructor-name");
            const pOrg = document.getElementById("profile-organization");
            if (pName) pName.value = instructor;
            if (pOrg) pOrg.value = org;

            // 3. Save to global memory (We will use this for the PDFs next!)
            window.USER_PROFILE = { instructorName: instructor, organization: org };

            // 2. The "Stubborn" Injector for the Tagging Window
            // This ensures we win the race against auth.js!
            const forceUpdateModal = () => {
                const mName = document.getElementById("meta-instructor");
                const mOrg = document.getElementById("meta-org");
                if (mName) mName.value = instructor;
                if (mOrg) mOrg.value = org;
            };

            forceUpdateModal(); // Run immediately
            setTimeout(forceUpdateModal, 500);  // Check again in half a second
            setTimeout(forceUpdateModal, 1500); // Check again in 1.5 seconds to lock it in
        }
    } catch (error) {
        console.error("Error loading profile:", error);
    }
}

// 🕵️ NEW: Wait until Firebase is turned on, then listen for logins!
