/**
 * ============================================================
 *  OUR 2026 REWIND -> 2027 | Interactive Application Engine
 * ============================================================
 *  Handles:
 *   - Config merging + localStorage / IndexedDB persistence
 *   - Opening cinema curtain & live midnight countdown
 *   - 2026 Wrapped full-screen story deck (swipe, tap, hold-to-pause)
 *   - Ken Burns photo montage player + polaroid grid + lightbox
 *   - Interactive 3D flip cards ("Reasons I Love You")
 *   - Wax seal envelope & animated midnight love letter
 *   - 2027 bucket list & floating wish lanterns
 *   - MP3 music player + soft Web Audio ambient chime fallback
 *   - Full in-browser Edit Mode drawer + Export config.js / JSON
 */
(function () {
  "use strict";

  const STORAGE_KEY = "ny2027_config_v5";
  const STATE_KEY = "ny2027_user_state_v1";
  const IDB_NAME = "ny2027_media_db";
  const IDB_STORE = "media";

  const params = new URLSearchParams(window.location.search);
  const FORCE_VIEW = params.get("view") === "1";
  const FORCE_EDIT = params.get("edit") === "1";

  const DEFAULT_CONFIG = structuredClone(window.NY_CONFIG || {});
  let config = loadConfig();
  let userState = loadUserState();

  // In-memory object URLs for IndexedDB blobs
  const mediaCache = new Map(); // id -> objectURL / dataURL
  let customAudioUrl = null;
  let usingAmbientSynth = false;

  // Player / UI runtime state
  let reelIndex = 0;
  let reelPlaying = true;
  let reelTimer = 0;
  let reelProgressStart = 0;
  const REEL_DURATION = 6200;

  let storyIndex = 0;
  let storyOpen = false;
  let storyPaused = false;
  let storyElapsed = 0;
  let storyLastTick = 0;
  let storyRaf = 0;
  const STORY_DURATION = 6000;

  let lbIndex = 0;
  let shuffledReasons = [];
  let flippedSet = new Set();

  let countdownInterval = 0;
  let midnightCelebrated = false;

  // Music runtime
  const audioEl = document.getElementById("bgAudio");
  let isMusicPlaying = false;
  let isMuted = false;
  let audioCtx = null;
  let synthGain = null;
  let synthInterval = 0;
  let synthReady = false;

  // Edit drawer state
  let currentEditTab = "basics";

  // Helpers
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function showToast(msg, duration = 2600) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), duration);
  }

  function loadConfig() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return structuredClone(DEFAULT_CONFIG);
      const parsed = JSON.parse(saved);
      return deepMerge(structuredClone(DEFAULT_CONFIG), parsed);
    } catch {
      return structuredClone(DEFAULT_CONFIG);
    }
  }

  function saveConfig() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
      const ind = $("editSavedStatus");
      if (ind) {
        ind.textContent = "Saved locally · " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      }
    } catch {
      showToast("Storage full — export your config.js backup!");
    }
  }

  function deepMerge(target, source) {
    if (!source || typeof source !== "object") return target;
    for (const key of Object.keys(source)) {
      if (Array.isArray(source[key])) {
        target[key] = source[key];
      } else if (source[key] && typeof source[key] === "object" && target[key] && typeof target[key] === "object") {
        target[key] = deepMerge({ ...target[key] }, source[key]);
      } else {
        target[key] = source[key];
      }
    }
    return target;
  }

  function loadUserState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return { likes: {}, wishesChecked: {}, releasedWishes: [] };
      return { likes: {}, wishesChecked: {}, releasedWishes: [], ...JSON.parse(raw) };
    } catch {
      return { likes: {}, wishesChecked: {}, releasedWishes: [] };
    }
  }

  function saveUserState() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(userState));
    } catch {
      /* ignore quota errors on minor state */
    }
  }

  // ---- IndexedDB Media Helper ----
  function openMediaDB() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("No IDB"));
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPut(key, value) {
    const db = await openMediaDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbGet(key) {
    const db = await openMediaDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbDelete(key) {
    try {
      const db = await openMediaDB();
      return new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      /* ignore */
    }
  }

  async function idbClear() {
    try {
      const db = await openMediaDB();
      return new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      /* ignore */
    }
  }

  // Resolve image source (supports regular path, data URL, or "idb:<key>")
  function resolveMediaSync(src) {
    if (!src) return "";
    if (src.startsWith("idb:")) {
      return mediaCache.get(src) || "";
    }
    return src;
  }

  async function preloadIDBMedia() {
    const keys = new Set();
    (config.photos || []).forEach((p) => {
      if (p.src && p.src.startsWith("idb:")) keys.add(p.src);
    });
    (config.storySlides || []).forEach((s) => {
      if (s.image && s.image.startsWith("idb:")) keys.add(s.image);
    });
    if (config.music?.src && config.music.src.startsWith("idb:")) {
      keys.add(config.music.src);
    }

    for (const k of keys) {
      if (mediaCache.has(k)) continue;
      try {
        const data = await idbGet(k);
        if (data instanceof Blob) {
          mediaCache.set(k, URL.createObjectURL(data));
        } else if (typeof data === "string") {
          mediaCache.set(k, data);
        }
      } catch {
        /* ignore missing entry */
      }
    }
  }

  // Resize uploaded image to keep exports crisp and fast on phones
  function resizeImageFile(file, maxEdge = 1400, quality = 0.84) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxEdge || height > maxEdge) {
            const scale = maxEdge / Math.max(width, height);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function calcDaysTogether() {
    if (!config.relationshipStartDate) return null;
    const start = new Date(config.relationshipStartDate + "T00:00:00");
    if (isNaN(start.getTime())) return null;
    const diff = Math.floor((Date.now() - start.getTime()) / (1000 * 60 * 60 * 24));
    return diff >= 0 ? diff : null;
  }

  // ============================================================
  //  RENDER ALL SECTIONS FROM CONFIG
  // ============================================================
  function renderAll() {
    document.title = `${config.yearFrom} → ${config.yearTo} · For ${config.herName}`;

    // Edit button visibility
    const showEdit = !FORCE_VIEW && (FORCE_EDIT || config.showEditButton !== false);
    document.querySelectorAll(".edit-trigger").forEach((el) => {
      el.classList.toggle("hidden", !showEdit);
    });

    // Splash
    $("splashEyebrow").textContent = config.splash.eyebrow;
    $("splashYearFrom").textContent = config.yearFrom;
    $("splashYearTo").textContent = config.yearTo;
    $("splashTitle").textContent = config.splash.title;
    $("splashSubtitle").textContent = config.splash.subtitle;
    $("splashHerName").textContent = config.herName;
    $("splashBtnText").textContent = config.splash.buttonText;
    if (config.splash.coverImage && $("splashCoverImg")) {
      $("splashCoverImg").src = resolveMediaSync(config.splash.coverImage);
    }
    if (config.splash.accentImage1 && $("splashAccent1")) {
      $("splashAccent1").src = resolveMediaSync(config.splash.accentImage1);
    }
    if (config.splash.accentImage2 && $("splashAccent2")) {
      $("splashAccent2").src = resolveMediaSync(config.splash.accentImage2);
    }
    if (config.splash.backdropImage && $("splashBackdrop")) {
      $("splashBackdrop").style.backgroundImage = `url("${resolveMediaSync(config.splash.backdropImage).replaceAll('"', '\\"')}")`;
    }
    if ($("splashCoverCaption")) {
      $("splashCoverCaption").textContent = config.splash.coverCaption || config.herName;
    }
    if ($("splashMusicHint")) {
      const hintSpan = $("splashMusicHint").querySelector("span:last-child");
      if (hintSpan) hintSpan.textContent = config.splash.musicHint || `♪ ${config.music.title} — ${config.music.artist}`;
    }

    // Nav & Footer
    $("brandLabel").textContent = `${config.yearFrom} → ${config.yearTo}`;
    $("footerHerName").textContent = config.herName;
    $("footerYear").textContent = `${config.yearFrom} → ${config.yearTo}`;

    // Hero
    $("heroEyebrow").textContent = config.hero.eyebrow;
    $("heroHeadline").textContent = config.hero.headline;
    $("heroSubtitle").textContent = config.hero.subtitle;
    $("celYear").textContent = config.yearTo;
    $("celHerName").textContent = config.herName;

    const days = calcDaysTogether();
    const togetherEl = $("togetherCounter");
    if (days !== null) {
      const anniv = config.anniversaryLabel ? ` · Anniversary: ${config.anniversaryLabel}` : "";
      togetherEl.textContent = `✦ ${days.toLocaleString()} days since our story began${anniv} ✦`;
      togetherEl.classList.remove("hidden");
    } else if (config.anniversaryLabel) {
      togetherEl.textContent = `✦ Celebrating every ${config.anniversaryLabel} together ✦`;
      togetherEl.classList.remove("hidden");
    } else {
      togetherEl.classList.add("hidden");
    }

    // Countdown target label
    const targetDate = new Date(config.countdownTarget);
    if (!isNaN(targetDate.getTime())) {
      $("countdownTargetLabel").textContent = targetDate
        .toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" })
        .toUpperCase();
    }

    // Music
    preloadAudioSrc();
    updateMusicLabels();

    // Sections
    renderStats();
    renderStoryTeasers();
    renderMontage();
    renderGrid();
    initFlipCards();
    renderLetter();
    renderWishes();
    renderReleasedWishes();
    startCountdown();
  }

  // ---- Countdown ----
  function startCountdown() {
    clearInterval(countdownInterval);
    midnightCelebrated = false;

    function tick() {
      const target = new Date(config.countdownTarget).getTime();
      if (isNaN(target)) return;
      const now = Date.now();
      const diff = target - now;

      if (diff <= 0) {
        $("countdownGrid").classList.add("hidden");
        $("celebrationBanner").classList.remove("hidden");
        $("countdownStatus").textContent = `HAPPY NEW YEAR ${config.yearTo}`;
        $("heroHeadline").textContent = config.hero.celebrationHeadline || `Happy New Year, ${config.yearTo}`;
        $("heroSubtitle").textContent = config.hero.celebrationSubtitle || config.hero.subtitle;

        if (!midnightCelebrated) {
          midnightCelebrated = true;
          if (!$("splashCurtain").classList.contains("closing")) {
            // Wait until she taps "Begin" so she sees the fireworks live
          } else {
            window.MidnightFX?.launchGrandFinale();
            showToast(`Happy New Year ${config.yearTo}, ${config.herName} ♥`, 4200);
          }
        }
        clearInterval(countdownInterval);
        return;
      }

      $("countdownGrid").classList.remove("hidden");
      $("celebrationBanner").classList.add("hidden");
      $("countdownStatus").textContent = "COUNTING DOWN TO MIDNIGHT";

      const totalSec = Math.floor(diff / 1000);
      const d = Math.floor(totalSec / 86400);
      const h = Math.floor((totalSec % 86400) / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;

      $("cdDays").textContent = String(d).padStart(2, "0");
      $("cdHours").textContent = String(h).padStart(2, "0");
      $("cdMins").textContent = String(m).padStart(2, "0");
      $("cdSecs").textContent = String(s).padStart(2, "0");
    }

    tick();
    countdownInterval = setInterval(tick, 1000);
  }

  // ---- Wrapped Stats ----
  function renderStats() {
    const grid = $("statsGrid");
    const days = calcDaysTogether();
    grid.innerHTML = (config.wrappedStats || [])
      .map((st) => {
        const val = st.autoDaysSinceStart && days !== null ? days.toLocaleString() : st.value;
        return `
          <div class="stat-card">
            <div class="stat-val">${escapeHtml(val)}</div>
            <div class="stat-label">${escapeHtml(st.label)}</div>
            <div class="stat-note">${escapeHtml(st.note || "")}</div>
          </div>
        `;
      })
      .join("");
  }

  // ---- Story Teaser Cards ----
  function renderStoryTeasers() {
    const row = $("storyCardsRow");
    const slides = config.storySlides || [];
    $("teaserFrameTag").textContent = `CHAPTER 01 / ${String(slides.length).padStart(2, "0")}`;

    row.innerHTML = slides
      .map((slide, idx) => {
        const src = resolveMediaSync(slide.image);
        return `
          <button class="story-preview-card" type="button" data-story-idx="${idx}">
            ${src ? `<img src="${escapeHtml(src)}" alt="" loading="lazy" />` : ""}
            <div class="spc-content">
              <span class="spc-tag mono">${escapeHtml(slide.tag)}</span>
              <h3 class="spc-title">${escapeHtml(slide.title)}</h3>
              <span class="spc-meta mono">${escapeHtml(slide.meta || "")}</span>
            </div>
          </button>
        `;
      })
      .join("");

    row.querySelectorAll(".story-preview-card").forEach((btn) => {
      btn.addEventListener("click", () => openStory(Number(btn.dataset.storyIdx)));
    });
  }

  // ---- Full-Screen Wrapped Story Modal ----
  function openStory(startIdx = 0) {
    const slides = config.storySlides || [];
    if (!slides.length) return;
    storyIndex = Math.max(0, Math.min(startIdx, slides.length - 1));
    storyOpen = true;
    storyPaused = false;
    storyElapsed = 0;

    $("storyModal").classList.remove("hidden");
    document.body.classList.add("locked");
    $("storyModalTag").textContent = `${config.yearFrom} REWIND`;
    updateStoryPauseIcon();
    renderStoryProgressBars();
    renderStorySlide();
    storyLastTick = performance.now();
    cancelAnimationFrame(storyRaf);
    storyRaf = requestAnimationFrame(tickStory);
  }

  function closeStory() {
    storyOpen = false;
    cancelAnimationFrame(storyRaf);
    $("storyModal").classList.add("hidden");
    document.body.classList.remove("locked");
  }

  function renderStoryProgressBars() {
    const slides = config.storySlides || [];
    $("storyProgressBars").innerHTML = slides
      .map(
        (_, i) => `
        <div class="sp-track ${i < storyIndex ? "done" : ""}">
          <div class="sp-fill" id="spFill_${i}" style="width:${i < storyIndex ? 100 : 0}%"></div>
        </div>
      `
      )
      .join("");
  }

  function renderStorySlide() {
    const slides = config.storySlides || [];
    const s = slides[storyIndex];
    if (!s) return;

    const src = resolveMediaSync(s.image);
    const container = $("storySlideContent");

    let extraHtml = "";
    if (s.type === "stats") {
      const days = calcDaysTogether();
      extraHtml = `
        <div class="story-stats-list">
          ${(config.wrappedStats || [])
            .slice(0, 4)
            .map((st) => {
              const val = st.autoDaysSinceStart && days !== null ? days.toLocaleString() : st.value;
              return `<div class="story-stat-box"><strong>${escapeHtml(val)}</strong><span>${escapeHtml(st.label)}</span></div>`;
            })
            .join("")}
        </div>
      `;
    } else if (s.type === "soundtrack") {
      extraHtml = `
        <div class="story-vinyl-big"><span></span></div>
        <p class="mono" style="text-align:center;font-size:0.68rem;color:var(--gold-bright);margin-bottom:0.85rem;">
          ♪ ${escapeHtml(config.music.title)} · ${escapeHtml(config.music.artist)}
        </p>
      `;
    } else if (s.type === "finale") {
      extraHtml = `
        <div class="story-action-btn">
          <button type="button" class="btn btn-gold" id="storyFinaleBtn">
            Light the ${escapeHtml(config.yearTo)} Sky ✨
          </button>
        </div>
      `;
    }

    container.innerHTML = `
      ${src ? `<img class="story-bg-photo" src="${escapeHtml(src)}" alt="" />` : ""}
      <div class="story-bg-shade"></div>
      <div class="story-foreground">
        <span class="story-tag mono">${escapeHtml(s.tag)}</span>
        ${s.type === "soundtrack" ? extraHtml : ""}
        <h3 class="story-headline">${escapeHtml(s.title)}</h3>
        ${s.type === "stats" ? extraHtml : ""}
        <p class="story-caption">${escapeHtml(s.caption)}</p>
        ${s.meta ? `<span class="story-meta-pill mono">${escapeHtml(s.meta)}</span>` : ""}
        ${s.type === "finale" ? extraHtml : ""}
      </div>
    `;

    // Re-trigger animation cleanly
    container.style.animation = "none";
    void container.offsetWidth;
    container.style.animation = "";

    const finaleBtn = document.getElementById("storyFinaleBtn");
    if (finaleBtn) {
      finaleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeStory();
        window.MidnightFX?.launchGrandFinale();
        showToast(`Here's to ${config.yearTo}, ${config.herName} ♥`, 3600);
        document.getElementById("letter")?.scrollIntoView({ behavior: "smooth" });
      });
    }

    renderStoryProgressBars();
  }

  function stepStory(dir) {
    const slides = config.storySlides || [];
    const next = storyIndex + dir;
    if (next < 0) {
      storyIndex = 0;
      storyElapsed = 0;
      renderStorySlide();
      return;
    }
    if (next >= slides.length) {
      closeStory();
      return;
    }
    storyIndex = next;
    storyElapsed = 0;
    renderStorySlide();
  }

  function updateStoryPauseIcon() {
    $("storyPauseIcon").innerHTML = storyPaused
      ? '<path d="M8 5v14l11-7z"/>'
      : '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>';
  }

  function tickStory(now) {
    if (!storyOpen) return;
    const dt = now - storyLastTick;
    storyLastTick = now;

    if (!storyPaused) {
      storyElapsed += dt;
      const pct = Math.min(100, (storyElapsed / STORY_DURATION) * 100);
      const fill = document.getElementById(`spFill_${storyIndex}`);
      if (fill) fill.style.width = `${pct}%`;

      if (storyElapsed >= STORY_DURATION) {
        stepStory(1);
      }
    }

    storyRaf = requestAnimationFrame(tickStory);
  }

  // ---- Photo Montage (Ken Burns Cinema Reel) ----
  function renderMontage() {
    const photos = config.photos || [];
    const slidesEl = $("reelSlides");
    const stripEl = $("reelFilmstrip");

    if (!photos.length) {
      slidesEl.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--ink-muted);padding:2rem;text-align:center;">Add photos in Edit Mode to bring your montage to life.</div>`;
      stripEl.innerHTML = "";
      $("reelFrameMeta").textContent = "REEL 00 / 00";
      $("reelLocationMeta").textContent = "";
      $("reelDate").textContent = "";
      $("reelTitle").textContent = "No frames yet";
      $("reelCaption").textContent = "";
      return;
    }

    if (reelIndex >= photos.length) reelIndex = 0;

    slidesEl.innerHTML = photos
      .map((p, idx) => {
        const src = resolveMediaSync(p.src);
        return `
          <div class="reel-slide ${idx === reelIndex ? "active" : ""} ${reelPlaying ? "" : "paused"}" data-idx="${idx}">
            <img class="reel-slide-bg" src="${escapeHtml(src)}" alt="" aria-hidden="true" />
            <img class="reel-slide-img" src="${escapeHtml(src)}" alt="${escapeHtml(p.title)}" loading="eager" />
          </div>
        `;
      })
      .join("");

    // Detect tall portrait images & switch them to contain-mode so faces never get cropped
    slidesEl.querySelectorAll(".reel-slide").forEach((slide) => {
      const img = slide.querySelector(".reel-slide-img");
      if (!img) return;
      const checkAspect = () => {
        if (img.naturalWidth && img.naturalHeight && img.naturalHeight / img.naturalWidth > 1.05) {
          slide.classList.add("contain-mode");
        }
      };
      if (img.complete) checkAspect();
      else img.addEventListener("load", checkAspect, { once: true });
    });

    stripEl.innerHTML = photos
      .map((p, idx) => {
        const src = resolveMediaSync(p.src);
        return `
          <button class="thumb-btn ${idx === reelIndex ? "active" : ""}" type="button" data-thumb="${idx}" aria-label="View ${escapeHtml(p.title)}">
            <img src="${escapeHtml(src)}" alt="" loading="lazy" />
          </button>
        `;
      })
      .join("");

    stripEl.querySelectorAll(".thumb-btn").forEach((btn) => {
      btn.addEventListener("click", () => goToReel(Number(btn.dataset.thumb)));
    });

    updateReelMeta();
    restartReelTimer();
  }

  function updateReelMeta() {
    const photos = config.photos || [];
    const p = photos[reelIndex];
    if (!p) return;

    $("reelFrameMeta").textContent = `REEL ${String(reelIndex + 1).padStart(2, "0")} / ${String(photos.length).padStart(2, "0")}`;
    $("reelLocationMeta").textContent = p.location || "";
    $("reelDate").textContent = p.date || "";
    $("reelTitle").textContent = p.title || "";
    $("reelCaption").textContent = p.caption || "";

    const likeBtn = $("reelLikeBtn");
    likeBtn.classList.toggle("liked", Boolean(userState.likes[p.id]));

    $("reelSlides").querySelectorAll(".reel-slide").forEach((el, i) => {
      const isActive = i === reelIndex;
      if (isActive && !el.classList.contains("active")) {
        const img = el.querySelector(".reel-slide-img");
        if (img) {
          img.style.animation = "none";
          void img.offsetWidth;
          img.style.animation = "";
        }
      }
      el.classList.toggle("active", isActive);
      el.classList.toggle("paused", !reelPlaying);
    });

    $("reelFilmstrip").querySelectorAll(".thumb-btn").forEach((el, i) => {
      el.classList.toggle("active", i === reelIndex);
    });

    const activeThumb = $("reelFilmstrip").querySelector(".thumb-btn.active");
    if (activeThumb) {
      activeThumb.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }

  function goToReel(idx) {
    const len = (config.photos || []).length;
    if (!len) return;
    reelIndex = (idx + len) % len;
    updateReelMeta();
    restartReelTimer();
  }

  function restartReelTimer() {
    cancelAnimationFrame(reelTimer);
    const fill = $("reelProgressFill");
    if (!reelPlaying || (config.photos || []).length < 2) {
      if (fill && !reelPlaying) return;
      if (fill) fill.style.width = "0%";
      return;
    }

    reelProgressStart = performance.now();
    function step(now) {
      if (!reelPlaying) return;
      const pct = Math.min(100, ((now - reelProgressStart) / REEL_DURATION) * 100);
      if (fill) fill.style.width = `${pct}%`;
      if (pct >= 100) {
        goToReel(reelIndex + 1);
      } else {
        reelTimer = requestAnimationFrame(step);
      }
    }
    reelTimer = requestAnimationFrame(step);
  }

  function toggleReelPlay() {
    reelPlaying = !reelPlaying;
    $("reelPlayIcon").innerHTML = reelPlaying
      ? '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>'
      : '<path d="M8 5v14l11-7z"/>';
    $("reelSlides").querySelectorAll(".reel-slide").forEach((el) => {
      el.classList.toggle("paused", !reelPlaying);
    });
    if (reelPlaying) restartReelTimer();
    else cancelAnimationFrame(reelTimer);
  }

  // ---- Polaroid Grid ----
  function renderGrid() {
    const grid = $("gridView");
    const photos = config.photos || [];
    grid.innerHTML = photos
      .map((p, idx) => {
        const src = resolveMediaSync(p.src);
        return `
          <button class="polaroid-card" type="button" data-lb="${idx}">
            <div class="polaroid-img-wrap">
              <img src="${escapeHtml(src)}" alt="${escapeHtml(p.title)}" loading="lazy" />
            </div>
            <span class="polaroid-meta mono">${escapeHtml(p.date)}${p.location ? " · " + escapeHtml(p.location) : ""}</span>
            <h4 class="polaroid-title">${escapeHtml(p.title)}</h4>
            <p class="polaroid-caption">${escapeHtml(p.caption)}</p>
          </button>
        `;
      })
      .join("");

    grid.querySelectorAll(".polaroid-card").forEach((card) => {
      card.addEventListener("click", () => openLightbox(Number(card.dataset.lb)));
    });
  }

  // ---- Lightbox ----
  function openLightbox(idx) {
    const photos = config.photos || [];
    if (!photos.length) return;
    lbIndex = (idx + photos.length) % photos.length;
    renderLightbox();
    $("lightbox").classList.remove("hidden");
    document.body.classList.add("locked");
  }

  function closeLightbox() {
    $("lightbox").classList.add("hidden");
    document.body.classList.remove("locked");
  }

  function renderLightbox() {
    const p = (config.photos || [])[lbIndex];
    if (!p) return;
    $("lbImg").src = resolveMediaSync(p.src);
    $("lbImg").alt = p.title || "";
    $("lbMeta").textContent = `${p.date || ""}${p.location ? " · " + p.location : ""}`;
    $("lbTitle").textContent = p.title || "";
    $("lbText").textContent = p.caption || "";
  }

  // ---- 3D Flip Cards ----
  function initFlipCards() {
    shuffledReasons = [...(config.reasons || [])];
    flippedSet.clear();
    renderFlipCards();
  }

  function renderFlipCards() {
    const grid = $("flipGrid");
    grid.innerHTML = shuffledReasons
      .map((r, i) => `
        <div class="flip-card ${flippedSet.has(i) ? "flipped" : ""}" data-flip="${i}" role="button" tabindex="0" aria-label="Reveal reason ${i + 1}">
          <div class="flip-inner">
            <div class="flip-face flip-front">
              <span class="flip-roman">${escapeHtml(r.roman || i + 1)}</span>
              <span class="flip-tease">${escapeHtml(r.tease)}</span>
              <span class="flip-tap-hint mono">Tap to reveal</span>
            </div>
            <div class="flip-face flip-back">
              <span class="flip-back-star">✦</span>
              <p class="flip-text">${escapeHtml(r.text)}</p>
            </div>
          </div>
        </div>
      `)
      .join("");

    updateFlipCounter();

    grid.querySelectorAll(".flip-card").forEach((card) => {
      const toggle = (e) => {
        const idx = Number(card.dataset.flip);
        const nowFlipped = !flippedSet.has(idx);
        if (nowFlipped) {
          flippedSet.add(idx);
          const rect = card.getBoundingClientRect();
          window.MidnightFX?.spawnHearts(rect.left + rect.width / 2, rect.top + rect.height / 2, 5);
        } else {
          flippedSet.delete(idx);
        }
        card.classList.toggle("flipped", nowFlipped);
        updateFlipCounter();
      };
      card.addEventListener("click", toggle);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggle(e);
        }
      });
    });
  }

  function updateFlipCounter() {
    $("flipCounter").textContent = `${flippedSet.size} / ${shuffledReasons.length} revealed`;
  }

  // ---- Love Letter ----
  function renderLetter() {
    const l = config.letter || {};
    $("envMeta").textContent = (l.dateLine || "").split("·")[0]?.trim().toUpperCase() || "DECEMBER 31, 2026";
    $("envTitle").textContent = l.envelopeTitle || "A Letter for the New Year";
    $("envSub").textContent = l.envelopeSubtitle || "";
    $("sealLabel").textContent = `Tap the seal · ${l.sealLabel || "Open at Midnight"}`;

    $("letterDateLine").textContent = l.dateLine || "";
    $("letterSalutation").textContent = l.salutation || "";
    $("letterBody").innerHTML = (l.paragraphs || [])
      .map((p, i) => `<p style="animation-delay:${0.16 + i * 0.28}s">${escapeHtml(p)}</p>`)
      .join("");
    $("letterClosing").textContent = l.closing || "";
    $("letterSignature").textContent = l.signature || config.yourName;
    $("letterPostscript").textContent = l.postscript || "";
  }

  // ---- 2027 Wishes & Sky Lanterns ----
  function renderWishes() {
    $("wishesTitle").textContent = config.wishesTitle || "Our 2027 Bucket List";
    $("wishesSubtitle").textContent = config.wishesSubtitle || "Tap any promise below to lock it in with a golden star.";

    const grid = $("wishesGrid");
    grid.innerHTML = (config.wishes || [])
      .map((w, idx) => {
        const checked = Boolean(userState.wishesChecked[idx]);
        return `
          <button class="wish-item ${checked ? "checked" : ""}" type="button" data-wish="${idx}">
            <span class="wish-star">${checked ? "★" : "☆"}</span>
            <span class="wish-text">${escapeHtml(w)}</span>
          </button>
        `;
      })
      .join("");

    grid.querySelectorAll(".wish-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.wish);
        const nowChecked = !userState.wishesChecked[idx];
        userState.wishesChecked[idx] = nowChecked;
        saveUserState();
        btn.classList.toggle("checked", nowChecked);
        btn.querySelector(".wish-star").textContent = nowChecked ? "★" : "☆";
        if (nowChecked) {
          const rect = btn.getBoundingClientRect();
          window.MidnightFX?.spawnHearts(rect.left + 26, rect.top + rect.height / 2, 4);
        }
      });
    });
  }

  function renderReleasedWishes() {
    const el = $("releasedWishes");
    const list = userState.releasedWishes || [];
    el.innerHTML = list.map((w) => `<span class="wish-pill">🏮 ${escapeHtml(w)}</span>`).join("");
  }

  function releaseLantern(text) {
    const clean = text.trim();
    if (!clean) return;
    userState.releasedWishes = [clean, ...(userState.releasedWishes || [])].slice(0, 10);
    saveUserState();
    renderReleasedWishes();

    // Animate glowing lantern floating into the sky
    const layer = $("lanternLayer");
    const lantern = document.createElement("div");
    lantern.className = "sky-lantern";
    lantern.style.left = `${20 + Math.random() * 60}vw`;
    lantern.innerHTML = `
      <div class="lantern-body"></div>
      <div class="lantern-tag">${escapeHtml(clean)}</div>
    `;
    layer.appendChild(lantern);
    setTimeout(() => lantern.remove(), 10000);

    window.MidnightFX?.launchBurst(1, false);
    showToast("Your wish is drifting into 2027 ✦");
  }

  // ============================================================
  //  MUSIC PLAYER (MP3 + GENTLE WEB AUDIO AMBIENT CHIME FALLBACK)
  // ============================================================
  function updateMusicLabels() {
    $("musicTitleDisplay").textContent = config.music?.title || "Midnight With You";
    const sub = usingAmbientSynth
      ? isMusicPlaying
        ? "Playing · Ambient Chimes"
        : "Paused · Ambient Chimes"
      : isMusicPlaying
      ? config.music?.artist || "Now Playing"
      : "Tap to play";
    $("musicArtistDisplay").textContent = sub;
  }

  function updateMusicVisuals() {
    $("vinylDisc").classList.toggle("spinning", isMusicPlaying && !isMuted);
    $("eqBars").classList.toggle("playing", isMusicPlaying && !isMuted);
    $("volIconOn").classList.toggle("hidden", isMuted);
    $("volIconOff").classList.toggle("hidden", !isMuted);
    updateMusicLabels();
  }

  function startAmbientSynth() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) {
      audioCtx = new AudioCtx();
      synthGain = audioCtx.createGain();
      synthGain.gain.value = isMuted ? 0 : 0.085;
      synthGain.connect(audioCtx.destination);
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    usingAmbientSynth = true;
    synthReady = true;

    // Warm romantic music-box / soft pad arpeggio (Fmaj7 -> Em7 -> Dm7 -> Cmaj7)
    const chords = [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0],  // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 392.0],  // G6
    ];
    let step = 0;

    clearInterval(synthInterval);
    const playNote = () => {
      if (!isMusicPlaying || isMuted || !audioCtx || audioCtx.state !== "running") return;
      const chord = chords[Math.floor(step / 4) % chords.length];
      const freq = chord[step % 4];
      const now = audioCtx.currentTime;

      const osc = audioCtx.createOscillator();
      const over = audioCtx.createOscillator();
      const env = audioCtx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      over.type = "triangle";
      over.frequency.setValueAtTime(freq * 2, now);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(0.28, now + 0.08);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);

      const overGain = audioCtx.createGain();
      overGain.gain.value = 0.14;

      osc.connect(env);
      over.connect(overGain);
      overGain.connect(env);
      env.connect(synthGain);

      osc.start(now);
      over.start(now);
      osc.stop(now + 2.5);
      over.stop(now + 2.5);

      step++;
    };

    playNote();
    synthInterval = setInterval(playNote, 920);
  }

  function stopAmbientSynth() {
    clearInterval(synthInterval);
  }

  function preloadAudioSrc() {
    const raw = config.music?.src || "";
    const resolved = raw.startsWith("idb:") ? mediaCache.get(raw) || "" : raw;
    if (resolved && customAudioUrl !== resolved) {
      customAudioUrl = resolved;
      audioEl.src = resolved;
      audioEl.volume = 0.72;
      audioEl.load();
    }
    return resolved;
  }

  async function resolveAudioSource() {
    const src = config.music?.src || "";
    if (!src) return "";
    if (src.startsWith("idb:")) {
      await preloadIDBMedia();
      return mediaCache.get(src) || "";
    }
    return src;
  }

  function togglePlayMusic(forcePlay = false) {
    if (isMusicPlaying && !forcePlay) {
      isMusicPlaying = false;
      audioEl.pause();
      stopAmbientSynth();
      updateMusicVisuals();
      return;
    }

    isMusicPlaying = true;
    const raw = config.music?.src || "";
    const syncSrc = raw.startsWith("idb:") ? mediaCache.get(raw) || "" : raw;

    // IMPORTANT: call audioEl.play() SYNCHRONOUSLY inside the tap/click gesture
    // so iOS Safari and Android Chrome start playing immediately!
    if (syncSrc) {
      if (customAudioUrl !== syncSrc) {
        customAudioUrl = syncSrc;
        audioEl.src = syncSrc;
      }
      audioEl.muted = isMuted;
      audioEl.volume = 0.72;
      const playPromise = audioEl.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(() => {
            usingAmbientSynth = false;
            stopAmbientSynth();
            updateMusicVisuals();
          })
          .catch(() => {
            // Only fall back to ambient chimes if the MP3 genuinely failed to load/play
            if (isMusicPlaying) {
              startAmbientSynth();
              updateMusicVisuals();
            }
          });
      } else {
        usingAmbientSynth = false;
        stopAmbientSynth();
      }
      updateMusicVisuals();
      return;
    }

    // If audio is still loading from IndexedDB, resolve then play
    if (raw.startsWith("idb:")) {
      resolveAudioSource().then((src) => {
        if (!src || !isMusicPlaying) return;
        customAudioUrl = src;
        audioEl.src = src;
        audioEl.muted = isMuted;
        audioEl.volume = 0.72;
        audioEl.play().then(() => {
          usingAmbientSynth = false;
          stopAmbientSynth();
          updateMusicVisuals();
        }).catch(() => {
          startAmbientSynth();
          updateMusicVisuals();
        });
      });
      return;
    }

    startAmbientSynth();
    updateMusicVisuals();
  }

  function toggleMute() {
    isMuted = !isMuted;
    audioEl.muted = isMuted;
    if (synthGain && audioCtx) {
      synthGain.gain.setTargetAtTime(isMuted ? 0 : 0.085, audioCtx.currentTime, 0.08);
    }
    updateMusicVisuals();
  }

  // ============================================================
  //  EDIT MODE DRAWER (STUDIO)
  // ============================================================
  function openEditDrawer() {
    $("editBackdrop").classList.remove("hidden");
    $("editDrawer").classList.remove("hidden");
    document.body.classList.add("locked");
    renderEditTab();
  }

  function closeEditDrawer() {
    $("editBackdrop").classList.add("hidden");
    $("editDrawer").classList.add("hidden");
    document.body.classList.remove("locked");
  }

  function renderEditTab() {
    document.querySelectorAll(".edit-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.etab === currentEditTab);
    });
    const body = $("editBody");

    if (currentEditTab === "basics") {
      const dtValue = toDateTimeLocal(config.countdownTarget);
      body.innerHTML = `
        <div class="edit-note">
          Everything saves automatically in this browser. When you're done, open the <strong>Save</strong> tab to export a clean <code>config.js</code> file.
        </div>
        <div class="field-row">
          <div class="field-group">
            <label>Her Name / Nickname</label>
            <input type="text" id="ed_herName" value="${escapeHtml(config.herName)}" />
          </div>
          <div class="field-group">
            <label>Your Name / Sign-off</label>
            <input type="text" id="ed_yourName" value="${escapeHtml(config.yourName)}" />
          </div>
        </div>
        <div class="field-row">
          <div class="field-group">
            <label>Anniversary / Start Date</label>
            <input type="date" id="ed_startDate" value="${escapeHtml(config.relationshipStartDate || "")}" />
          </div>
          <div class="field-group">
            <label>Countdown Target</label>
            <input type="datetime-local" id="ed_target" value="${escapeHtml(dtValue)}" />
          </div>
        </div>
        <div class="field-group">
          <label>Hero Headline</label>
          <input type="text" id="ed_heroHeadline" value="${escapeHtml(config.hero.headline)}" />
        </div>
        <div class="field-group">
          <label>Hero Subtitle</label>
          <textarea id="ed_heroSubtitle">${escapeHtml(config.hero.subtitle)}</textarea>
        </div>
        <hr class="edit-divider" />
        <div class="field-row">
          <div class="field-group">
            <label>Song Title</label>
            <input type="text" id="ed_songTitle" value="${escapeHtml(config.music.title)}" />
          </div>
          <div class="field-group">
            <label>Artist / Subtitle</label>
            <input type="text" id="ed_songArtist" value="${escapeHtml(config.music.artist)}" />
          </div>
        </div>
        <div class="field-group">
          <label class="file-upload-btn">
            <span>♫ Upload Your Own MP3 Song</span>
            <input type="file" id="ed_audioUpload" accept="audio/*" />
          </label>
          <p class="muted-tag" style="margin-top:0.4rem;">Current: ${escapeHtml(config.music.src.startsWith("idb:") ? "Custom uploaded MP3" : config.music.src || "Ambient Chimes")}</p>
        </div>
        <label class="edit-check">
          <input type="checkbox" id="ed_showEdit" ${config.showEditButton !== false ? "checked" : ""} />
          <span>Show floating Edit pencil button (uncheck before sharing)</span>
        </label>
      `;

      const bind = (id, fn) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener("input", () => { fn(el); saveConfig(); renderAll(); });
      };
      bind("ed_herName", (el) => { config.herName = el.value; });
      bind("ed_yourName", (el) => { config.yourName = el.value; });
      bind("ed_startDate", (el) => { config.relationshipStartDate = el.value; });
      bind("ed_target", (el) => { if (el.value) config.countdownTarget = el.value + ":00"; });
      bind("ed_heroHeadline", (el) => { config.hero.headline = el.value; });
      bind("ed_heroSubtitle", (el) => { config.hero.subtitle = el.value; });
      bind("ed_songTitle", (el) => { config.music.title = el.value; });
      bind("ed_songArtist", (el) => { config.music.artist = el.value; });

      document.getElementById("ed_showEdit").addEventListener("change", (e) => {
        config.showEditButton = e.target.checked;
        saveConfig();
        renderAll();
      });

      document.getElementById("ed_audioUpload").addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const key = "idb:custom_audio";
          await idbPut(key, file);
          mediaCache.set(key, URL.createObjectURL(file));
          config.music.src = key;
          customAudioUrl = null;
          usingAmbientSynth = false;
          saveConfig();
          showToast("Custom song saved! Tap play to listen ♫");
          renderEditTab();
          updateMusicVisuals();
        } catch {
          showToast("Could not store audio file.");
        }
      });
    } else if (currentEditTab === "photos") {
      body.innerHTML = `
        <div class="field-group">
          <label class="file-upload-btn">
            <span>+ Add Memory Photo(s) from Device</span>
            <input type="file" id="ed_addPhotos" accept="image/*" multiple />
          </label>
        </div>
        <div id="ed_photoList">
          ${(config.photos || [])
            .map((p, i) => `
              <div class="edit-item-card" data-pidx="${i}">
                <div class="edit-item-head">
                  <img class="edit-item-thumb" src="${escapeHtml(resolveMediaSync(p.src))}" alt="" />
                  <div class="edit-mini-actions">
                    <button class="mini-btn" type="button" data-move="${i}:-1" title="Move up">↑</button>
                    <button class="mini-btn" type="button" data-move="${i}:1" title="Move down">↓</button>
                    <button class="mini-btn danger" type="button" data-delp="${i}">Delete</button>
                  </div>
                </div>
                <div class="field-row">
                  <div class="field-group"><label>Title</label><input type="text" data-pf="title" data-i="${i}" value="${escapeHtml(p.title)}" /></div>
                  <div class="field-group"><label>Date</label><input type="text" data-pf="date" data-i="${i}" value="${escapeHtml(p.date)}" /></div>
                </div>
                <div class="field-group"><label>Location</label><input type="text" data-pf="location" data-i="${i}" value="${escapeHtml(p.location || "")}" /></div>
                <div class="field-group" style="margin-bottom:0;"><label>Caption</label><textarea data-pf="caption" data-i="${i}">${escapeHtml(p.caption || "")}</textarea></div>
              </div>
            `)
            .join("")}
        </div>
      `;

      document.getElementById("ed_addPhotos").addEventListener("change", async (e) => {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        showToast(`Adding ${files.length} photo(s)...`);
        for (const file of files) {
          try {
            const dataUrl = await resizeImageFile(file);
            const id = "p_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
            const key = "idb:" + id;
            await idbPut(key, dataUrl);
            mediaCache.set(key, dataUrl);
            config.photos.push({
              id,
              src: key,
              title: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "),
              date: "2026",
              location: "",
              caption: "Another frame worth keeping forever.",
            });
          } catch {
            showToast("Skipped unreadable image.");
          }
        }
        saveConfig();
        renderMontage();
        renderGrid();
        renderEditTab();
        showToast("Photos added to your reel!");
      });

      body.querySelectorAll("[data-pf]").forEach((el) => {
        el.addEventListener("input", () => {
          const i = Number(el.dataset.i);
          config.photos[i][el.dataset.pf] = el.value;
          saveConfig();
          renderMontage();
          renderGrid();
        });
      });

      body.querySelectorAll("[data-move]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const [iStr, dStr] = btn.dataset.move.split(":");
          const i = Number(iStr);
          const j = i + Number(dStr);
          if (j < 0 || j >= config.photos.length) return;
          const [item] = config.photos.splice(i, 1);
          config.photos.splice(j, 0, item);
          saveConfig();
          renderMontage();
          renderGrid();
          renderEditTab();
        });
      });

      body.querySelectorAll("[data-delp]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const i = Number(btn.dataset.delp);
          const [removed] = config.photos.splice(i, 1);
          if (removed?.src?.startsWith("idb:")) await idbDelete(removed.src);
          saveConfig();
          renderMontage();
          renderGrid();
          renderEditTab();
        });
      });
    } else if (currentEditTab === "stories") {
      body.innerHTML = `
        <h4 class="mono" style="font-size:0.7rem;color:var(--gold);margin-bottom:0.65rem;">WRAPPED NUMBERS</h4>
        ${(config.wrappedStats || [])
          .map((st, i) => `
            <div class="field-row">
              <div class="field-group"><label>Stat ${i + 1} Value</label><input type="text" data-sf="value" data-si="${i}" value="${escapeHtml(st.value)}" /></div>
              <div class="field-group"><label>Label</label><input type="text" data-sf="label" data-si="${i}" value="${escapeHtml(st.label)}" /></div>
            </div>
          `)
          .join("")}
        <hr class="edit-divider" />
        <h4 class="mono" style="font-size:0.7rem;color:var(--gold);margin-bottom:0.65rem;">STORY CHAPTERS</h4>
        ${(config.storySlides || [])
          .map((s, i) => `
            <div class="edit-item-card">
              <div class="edit-item-head">
                <span class="mono" style="font-size:0.66rem;color:var(--gold);">Slide ${i + 1} · ${escapeHtml(s.type)}</span>
                <label class="mini-btn" style="cursor:pointer;">
                  Photo
                  <input type="file" accept="image/*" style="display:none;" data-simg="${i}" />
                </label>
              </div>
              <div class="field-group"><label>Title</label><input type="text" data-stf="title" data-i="${i}" value="${escapeHtml(s.title)}" /></div>
              <div class="field-group"><label>Caption</label><textarea data-stf="caption" data-i="${i}">${escapeHtml(s.caption)}</textarea></div>
              <div class="field-group" style="margin-bottom:0;"><label>Date / Meta</label><input type="text" data-stf="meta" data-i="${i}" value="${escapeHtml(s.meta || "")}" /></div>
            </div>
          `)
          .join("")}
      `;

      body.querySelectorAll("[data-sf]").forEach((el) => {
        el.addEventListener("input", () => {
          config.wrappedStats[Number(el.dataset.si)][el.dataset.sf] = el.value;
          saveConfig();
          renderStats();
        });
      });

      body.querySelectorAll("[data-stf]").forEach((el) => {
        el.addEventListener("input", () => {
          config.storySlides[Number(el.dataset.i)][el.dataset.stf] = el.value;
          saveConfig();
          renderStoryTeasers();
        });
      });

      body.querySelectorAll("[data-simg]").forEach((input) => {
        input.addEventListener("change", async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const idx = Number(input.dataset.simg);
          const dataUrl = await resizeImageFile(file);
          const key = `idb:story_${idx}_${Date.now()}`;
          await idbPut(key, dataUrl);
          mediaCache.set(key, dataUrl);
          config.storySlides[idx].image = key;
          saveConfig();
          renderStoryTeasers();
          showToast("Story background updated!");
        });
      });
    } else if (currentEditTab === "reasons") {
      body.innerHTML = `
        <div class="field-group">
          <button class="btn btn-gold-outline btn-sm" id="ed_addReason" type="button" style="width:100%;">+ Add New Flip Card</button>
        </div>
        ${(config.reasons || [])
          .map((r, i) => `
            <div class="edit-item-card">
              <div class="edit-item-head">
                <span class="mono" style="font-size:0.68rem;color:var(--gold);">Card ${i + 1}</span>
                <button class="mini-btn danger" type="button" data-delr="${i}">Remove</button>
              </div>
              <div class="field-row">
                <div class="field-group"><label>Numeral</label><input type="text" data-rf="roman" data-i="${i}" value="${escapeHtml(r.roman)}" /></div>
                <div class="field-group"><label>Front Tease</label><input type="text" data-rf="tease" data-i="${i}" value="${escapeHtml(r.tease)}" /></div>
              </div>
              <div class="field-group" style="margin-bottom:0;"><label>Hidden Message</label><textarea data-rf="text" data-i="${i}">${escapeHtml(r.text)}</textarea></div>
            </div>
          `)
          .join("")}
      `;

      document.getElementById("ed_addReason").addEventListener("click", () => {
        const nextNum = String((config.reasons || []).length + 1);
        config.reasons.push({ roman: nextNum, tease: "Another little thing", text: "Write something she'll smile at when she flips this card." });
        saveConfig();
        initFlipCards();
        renderEditTab();
      });

      body.querySelectorAll("[data-rf]").forEach((el) => {
        el.addEventListener("input", () => {
          config.reasons[Number(el.dataset.i)][el.dataset.rf] = el.value;
          saveConfig();
          initFlipCards();
        });
      });

      body.querySelectorAll("[data-delr]").forEach((btn) => {
        btn.addEventListener("click", () => {
          config.reasons.splice(Number(btn.dataset.delr), 1);
          saveConfig();
          initFlipCards();
          renderEditTab();
        });
      });
    } else if (currentEditTab === "letter") {
      body.innerHTML = `
        <div class="field-group"><label>Envelope Title</label><input type="text" id="ed_lTitle" value="${escapeHtml(config.letter.envelopeTitle)}" /></div>
        <div class="field-group"><label>Date Line</label><input type="text" id="ed_lDate" value="${escapeHtml(config.letter.dateLine)}" /></div>
        <div class="field-group"><label>Salutation</label><input type="text" id="ed_lSal" value="${escapeHtml(config.letter.salutation)}" /></div>
        <div class="field-group">
          <label>Letter Paragraphs (blank line between paragraphs)</label>
          <textarea id="ed_lBody" style="min-height:190px;">${escapeHtml((config.letter.paragraphs || []).join("\n\n"))}</textarea>
        </div>
        <div class="field-row">
          <div class="field-group"><label>Closing</label><input type="text" id="ed_lClose" value="${escapeHtml(config.letter.closing)}" /></div>
          <div class="field-group"><label>Signature</label><input type="text" id="ed_lSig" value="${escapeHtml(config.letter.signature)}" /></div>
        </div>
        <div class="field-group"><label>P.S. Note</label><input type="text" id="ed_lPs" value="${escapeHtml(config.letter.postscript || "")}" /></div>
        <hr class="edit-divider" />
        <div class="field-group">
          <label>2027 Bucket List (one promise per line)</label>
          <textarea id="ed_wishes" style="min-height:130px;">${escapeHtml((config.wishes || []).join("\n"))}</textarea>
        </div>
      `;

      const bindL = (id, fn) => {
        document.getElementById(id).addEventListener("input", (e) => {
          fn(e.target.value);
          saveConfig();
          renderLetter();
          renderWishes();
        });
      };
      bindL("ed_lTitle", (v) => (config.letter.envelopeTitle = v));
      bindL("ed_lDate", (v) => (config.letter.dateLine = v));
      bindL("ed_lSal", (v) => (config.letter.salutation = v));
      bindL("ed_lBody", (v) => {
        config.letter.paragraphs = v.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
      });
      bindL("ed_lClose", (v) => (config.letter.closing = v));
      bindL("ed_lSig", (v) => (config.letter.signature = v));
      bindL("ed_lPs", (v) => (config.letter.postscript = v));
      bindL("ed_wishes", (v) => {
        config.wishes = v.split("\n").map((s) => s.trim()).filter(Boolean);
      });
    } else if (currentEditTab === "export") {
      body.innerHTML = `
        <div class="edit-note">
          Ready to share the website with <strong>${escapeHtml(config.herName)}</strong>?<br />
          Download <code>config.js</code> and replace the file in your folder before deploying to Netlify / Vercel / GitHub Pages!
        </div>
        <label class="edit-check">
          <input type="checkbox" id="ed_embedImages" checked />
          <span>Embed uploaded photos inside config.js (easiest — no extra folders needed!)</span>
        </label>
        <div class="export-stack">
          <button class="btn btn-gold" id="ed_exportConfigJs" type="button">Download config.js</button>
          <button class="btn btn-gold-outline" id="ed_exportJson" type="button">Download Backup (.json)</button>
          <label class="file-upload-btn">
            <span>Restore from Backup (.json)</span>
            <input type="file" id="ed_importJson" accept="application/json" />
          </label>
          <a class="btn btn-glass" href="?view=1" target="_blank" rel="noopener">Preview Clean Share View (?view=1)</a>
          <hr class="edit-divider" />
          <button class="btn btn-glass" id="ed_resetAll" type="button" style="color:var(--rose);border-color:rgba(216,150,158,0.35);">Reset Everything to Demo Defaults</button>
        </div>
      `;

      document.getElementById("ed_exportConfigJs").addEventListener("click", async () => {
        const embed = document.getElementById("ed_embedImages").checked;
        const out = await buildExportObject(embed);
        const content = `// Generated from Studio Edit Mode · ${new Date().toISOString()}\nwindow.NY_CONFIG = ${JSON.stringify(out, null, 2)};\n`;
        downloadBlob(new Blob([content], { type: "application/javascript" }), "config.js");
        showToast("config.js downloaded! Replace the old one to publish.");
      });

      document.getElementById("ed_exportJson").addEventListener("click", async () => {
        const out = await buildExportObject(true);
        downloadBlob(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }), "our-2026-rewind-backup.json");
        showToast("Backup JSON downloaded.");
      });

      document.getElementById("ed_importJson").addEventListener("change", (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(reader.result);
            config = deepMerge(structuredClone(DEFAULT_CONFIG), parsed);
            saveConfig();
            renderAll();
            showToast("Backup restored!");
            renderEditTab();
          } catch {
            showToast("Invalid backup file.");
          }
        };
        reader.readAsText(file);
      });

      document.getElementById("ed_resetAll").addEventListener("click", async () => {
        if (!confirm("Reset all edits, uploaded photos, and saved wishes back to the demo defaults?")) return;
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(STATE_KEY);
        await idbClear();
        mediaCache.clear();
        config = structuredClone(DEFAULT_CONFIG);
        userState = { likes: {}, wishesChecked: {}, releasedWishes: [] };
        renderAll();
        renderEditTab();
        showToast("Reset to demo defaults.");
      });
    }
  }

  async function buildExportObject(embedMedia) {
    const out = structuredClone(config);
    if (embedMedia) {
      for (const p of out.photos || []) {
        if (p.src?.startsWith("idb:")) {
          const data = await idbGet(p.src);
          if (typeof data === "string") p.src = data;
        }
      }
      for (const s of out.storySlides || []) {
        if (s.image?.startsWith("idb:")) {
          const data = await idbGet(s.image);
          if (typeof data === "string") s.image = data;
        }
      }
    }
    if (out.music?.src?.startsWith("idb:")) {
      out.music.src = "assets/music.mp3"; // note: place MP3 in assets/music.mp3 for static hosting
    }
    return out;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function toDateTimeLocal(str) {
    if (!str) return "2027-01-01T00:00";
    return str.slice(0, 16);
  }

  // ---- Swipe Helper ----
  function addSwipeListener(el, onLeft, onRight) {
    let startX = 0;
    let startY = 0;
    el.addEventListener(
      "touchstart",
      (e) => {
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
      },
      { passive: true }
    );
    el.addEventListener(
      "touchend",
      (e) => {
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx < 0) onLeft();
          else onRight();
        }
      },
      { passive: true }
    );
  }

  // ============================================================
  //  WIRE EVENTS & INITIALIZE
  // ============================================================
  function bindEvents() {
    // Splash begin
    $("beginBtn").addEventListener("click", () => {
      $("splashCurtain").classList.add("closing");
      document.body.classList.remove("locked");
      togglePlayMusic(true);
      window.MidnightFX?.launchBurst(midnightCelebrated ? 6 : 3, midnightCelebrated);
    });

    // Header scroll glass
    window.addEventListener(
      "scroll",
      () => {
        $("topNav").classList.toggle("scrolled", window.scrollY > 40);
      },
      { passive: true }
    );

    // Fireworks triggers
    const celebrate = () => {
      window.MidnightFX?.launchBurst(5, true);
      showToast(`Cheers to ${config.yearTo}, ${config.herName} ✦`);
    };
    $("navCelebrateBtn").addEventListener("click", celebrate);
    $("heroFireworksBtn").addEventListener("click", celebrate);
    $("finaleBtn").addEventListener("click", () => {
      window.MidnightFX?.launchGrandFinale();
      showToast(`Happy New Year ${config.yearTo}, ${config.herName} ♥`, 4200);
    });

    // Wrapped Story triggers
    $("openStoryHeroBtn").addEventListener("click", () => openStory(0));
    $("openFullStoryBtn").addEventListener("click", () => openStory(0));
    $("storyCloseBtn").addEventListener("click", closeStory);
    $("storyPauseBtn").addEventListener("click", () => {
      storyPaused = !storyPaused;
      updateStoryPauseIcon();
    });
    $("storyPrevZone").addEventListener("click", () => stepStory(-1));
    $("storyNextZone").addEventListener("click", () => stepStory(1));

    // Hold to pause story on mobile/desktop
    const stage = $("storyStage");
    let holdTimer = 0;
    const startHold = () => {
      holdTimer = setTimeout(() => {
        if (storyOpen) {
          storyPaused = true;
          updateStoryPauseIcon();
        }
      }, 220);
    };
    const endHold = () => {
      clearTimeout(holdTimer);
      if (storyOpen && storyPaused) {
        storyPaused = false;
        updateStoryPauseIcon();
      }
    };
    stage.addEventListener("pointerdown", startHold);
    stage.addEventListener("pointerup", endHold);
    stage.addEventListener("pointercancel", endHold);
    addSwipeListener(
      stage,
      () => stepStory(1),
      () => stepStory(-1)
    );

    // Montage toggle tabs
    $("tabReel").addEventListener("click", () => {
      $("tabReel").classList.add("active");
      $("tabGrid").classList.remove("active");
      $("tabReel").setAttribute("aria-selected", "true");
      $("tabGrid").setAttribute("aria-selected", "false");
      $("reelView").classList.remove("hidden");
      $("gridView").classList.add("hidden");
    });
    $("tabGrid").addEventListener("click", () => {
      $("tabGrid").classList.add("active");
      $("tabReel").classList.remove("active");
      $("tabGrid").setAttribute("aria-selected", "true");
      $("tabReel").setAttribute("aria-selected", "false");
      $("gridView").classList.remove("hidden");
      $("reelView").classList.add("hidden");
    });

    // Montage controls
    $("reelPrevBtn").addEventListener("click", () => goToReel(reelIndex - 1));
    $("reelNextBtn").addEventListener("click", () => goToReel(reelIndex + 1));
    $("reelPlayBtn").addEventListener("click", toggleReelPlay);
    $("reelZoomBtn").addEventListener("click", () => openLightbox(reelIndex));
    $("reelLikeBtn").addEventListener("click", () => {
      const p = (config.photos || [])[reelIndex];
      if (!p) return;
      const nowLiked = !userState.likes[p.id];
      userState.likes[p.id] = nowLiked;
      saveUserState();
      $("reelLikeBtn").classList.toggle("liked", nowLiked);
      if (nowLiked) {
        const rect = $("reelLikeBtn").getBoundingClientRect();
        window.MidnightFX?.spawnHearts(rect.left + rect.width / 2, rect.top, 9);
      }
    });
    addSwipeListener(
      $("reelViewport"),
      () => goToReel(reelIndex + 1),
      () => goToReel(reelIndex - 1)
    );

    // Lightbox
    $("lbClose").addEventListener("click", closeLightbox);
    $("lbPrev").addEventListener("click", () => openLightbox(lbIndex - 1));
    $("lbNext").addEventListener("click", () => openLightbox(lbIndex + 1));
    $("lightbox").addEventListener("click", (e) => {
      if (e.target === $("lightbox")) closeLightbox();
    });
    addSwipeListener(
      $("lightbox"),
      () => openLightbox(lbIndex + 1),
      () => openLightbox(lbIndex - 1)
    );

    // Flip cards toolbar
    $("shuffleCardsBtn").addEventListener("click", () => {
      for (let i = shuffledReasons.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffledReasons[i], shuffledReasons[j]] = [shuffledReasons[j], shuffledReasons[i]];
      }
      flippedSet.clear();
      renderFlipCards();
    });
    $("revealAllBtn").addEventListener("click", () => {
      const allOpen = flippedSet.size === shuffledReasons.length;
      flippedSet.clear();
      if (!allOpen) shuffledReasons.forEach((_, i) => flippedSet.add(i));
      renderFlipCards();
      $("revealAllBtn").textContent = allOpen ? "Reveal All" : "Hide All";
    });

    // Letter envelope
    $("openLetterBtn").addEventListener("click", () => {
      $("envelopeWrap").classList.add("hidden");
      $("letterPaper").classList.remove("hidden");
      const rect = $("letterPaper").getBoundingClientRect();
      window.MidnightFX?.spawnHearts(rect.left + rect.width / 2, rect.top + 80, 10);
    });
    $("closeLetterBtn").addEventListener("click", () => {
      $("letterPaper").classList.add("hidden");
      $("envelopeWrap").classList.remove("hidden");
    });

    // Wish lanterns form
    $("lanternForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = $("lanternInput");
      if (!input.value.trim()) return;
      releaseLantern(input.value);
      input.value = "";
    });

    // Music player
    $("musicToggleBtn").addEventListener("click", () => togglePlayMusic());
    $("musicExpandTrigger").addEventListener("click", () => togglePlayMusic());
    $("musicVolBtn").addEventListener("click", toggleMute);

    // Edit Mode drawer
    $("editToggleBtn").addEventListener("click", openEditDrawer);
    $("mobileEditFab").addEventListener("click", openEditDrawer);
    $("editCloseBtn").addEventListener("click", closeEditDrawer);
    $("editDoneBtn").addEventListener("click", closeEditDrawer);
    $("editBackdrop").addEventListener("click", closeEditDrawer);
    document.querySelectorAll(".edit-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        currentEditTab = tab.dataset.etab;
        renderEditTab();
      });
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
      if (e.key === "Escape") {
        if (storyOpen) closeStory();
        else if (!$("lightbox").classList.contains("hidden")) closeLightbox();
        else if (!$("editDrawer").classList.contains("hidden")) closeEditDrawer();
      } else if (storyOpen) {
        if (e.key === "ArrowRight") stepStory(1);
        if (e.key === "ArrowLeft") stepStory(-1);
        if (e.key === " ") {
          e.preventDefault();
          storyPaused = !storyPaused;
          updateStoryPauseIcon();
        }
      } else if (!$("lightbox").classList.contains("hidden")) {
        if (e.key === "ArrowRight") openLightbox(lbIndex + 1);
        if (e.key === "ArrowLeft") openLightbox(lbIndex - 1);
      } else if (!typing && (e.key === "e" || e.key === "E") && !FORCE_VIEW && config.showEditButton !== false) {
        openEditDrawer();
      }
    });

    // Scroll reveal & active nav tracking
    const revealObs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("in-view");
            revealObs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    document.querySelectorAll(".reveal").forEach((el) => revealObs.observe(el));

    const sections = ["countdown", "rewind", "montage", "reasons", "letter", "wishes"];
    const navObs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const id = entry.target.id;
          document.querySelectorAll(".dock-item").forEach((d) => {
            d.classList.toggle("active", d.dataset.section === id);
          });
          document.querySelectorAll(".nav-links a").forEach((a) => {
            a.classList.toggle("active", a.getAttribute("href") === `#${id}`);
          });
        });
      },
      { rootMargin: "-38% 0px -48% 0px" }
    );
    sections.forEach((id) => {
      const el = document.getElementById(id);
      if (el) navObs.observe(el);
    });
  }

  async function init() {
    document.body.classList.add("locked");
    await preloadIDBMedia();
    renderAll();
    bindEvents();

    if (FORCE_EDIT) {
      $("splashCurtain").classList.add("closing");
      document.body.classList.remove("locked");
      openEditDrawer();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
