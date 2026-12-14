(function () {
  const root = document.documentElement;

  const storedTheme = localStorage.getItem("theme");
  root.classList.toggle("dark", storedTheme !== "light");

  const home        = document.getElementById("home");
  const launchers   = Array.from(document.querySelectorAll(".launch[data-app]"));
  const darkToggle  = document.getElementById("darkToggle");
  const soundToggle = document.getElementById("soundToggle");
  const darkIcon    = document.getElementById("darkIcon");
  const soundIcon   = document.getElementById("soundIcon");
  const successWin  = document.getElementById("win-sent");

  const clickEl   = document.getElementById("sfxClick");
  const darkOnEl  = document.getElementById("sfxDarkOn");
  const darkOffEl = document.getElementById("sfxDarkOff");
  const failEl    = document.getElementById("sfxFail");

  let sfxOn = localStorage.getItem("sfx") === "on";
  if (clickEl)   clickEl.volume   = 0.35;
  if (darkOnEl)  darkOnEl.volume  = 0.5;
  if (darkOffEl) darkOffEl.volume = 0.5;
  if (failEl)    failEl.volume    = 0.5;

  // <audio> lags a frame or two on rapid clicks, so decode everything into buffers on the first gesture
  let audioCtx = null;
  const sfxBuffers = {};

  function initAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  }

  document.addEventListener("pointerdown", () => {
    initAudio();
    [clickEl, darkOnEl, darkOffEl, failEl].forEach(async (el) => {
      if (!el || !el.src) return;
      try {
        const data = await (await fetch(el.src)).arrayBuffer();
        sfxBuffers[el.id] = await audioCtx.decodeAudioData(data);
      } catch {}
    });
  }, { once: true, capture: true });

  function playEl(el) {
    if (!el || !sfxOn) return;
    initAudio();
    const buf = sfxBuffers[el.id];
    if (!buf) { el.currentTime = 0; el.play().catch(() => {}); return; }
    const source = audioCtx.createBufferSource();
    const gain = audioCtx.createGain();
    source.buffer = buf;
    gain.gain.value = el.volume || 1;
    source.connect(gain).connect(audioCtx.destination);
    source.start(0);
  }

  const SFX = {
    click() { playEl(clickEl); },
    darkToggle(on) { playEl(on ? darkOnEl : darkOffEl); },
    fail() { playEl(failEl); }
  };

  function setDarkIconByTheme() {
    const isDark = root.classList.contains("dark");
    if (darkIcon) darkIcon.src = isDark ? "assets/icons/moon.svg" : "assets/icons/sun.svg";
    if (darkToggle) {
      darkToggle.setAttribute("aria-pressed", String(isDark));
      darkToggle.title = isDark ? "Switch to light mode" : "Switch to dark mode";
    }
  }
  function setSoundToggleVisual() {
    if (!soundToggle) return;
    soundToggle.setAttribute("aria-pressed", String(sfxOn));
    if (soundIcon) soundIcon.src = sfxOn ? "assets/icons/sound-on.svg" : "assets/icons/sound-off.svg";
    soundToggle.title = sfxOn ? "UI sounds: on" : "UI sounds: off";
  }
  setDarkIconByTheme();
  setSoundToggleVisual();

  darkToggle?.addEventListener("click", () => {
    const nowDark = root.classList.toggle("dark");
    localStorage.setItem("theme", nowDark ? "dark" : "light");
    setDarkIconByTheme();
    crossfadeVideos();
    SFX.darkToggle(nowDark);
  });
  soundToggle?.addEventListener("click", () => {
    sfxOn = !sfxOn;
    localStorage.setItem("sfx", sfxOn ? "on" : "off");
    setSoundToggleVisual();
    if (sfxOn) SFX.click();
  });

  // One window at a time. Everything below reads and writes this, so z-index never has to be guessed again.
  const state = { active: null, tucked: false, busy: false, queued: null, openedAt: 0 };
  const winFor = (app) => document.getElementById("win-" + app);
  const isMobile = () => window.matchMedia("(max-width: 768px)").matches;
  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // timer instead of animationend: reduced motion skips the animation and animationend would never fire
  const wait = (ms) => new Promise((r) => setTimeout(r, calm() ? 0 : ms));

  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const btn = e.target.closest("button");
    if (!btn || btn.id === "darkToggle") return;
    if (btn.id === "soundToggle" && !sfxOn) return;
    // the launcher for the window that's already up gets the fail sound (or nothing, mid double click) instead
    if (btn.matches(".launch[data-app]") && btn.dataset.app === state.active && !state.tucked) return;
    SFX.click();
  }, { capture: true });

  function clamp(v, min, max) { return Math.min(Math.max(v, min), max); }

  function limitsFor(win) {
    return {
      minTop: 80,
      maxTop: window.innerHeight - 40,
      minLeft: -(win.offsetWidth - 80),
      maxLeft: window.innerWidth - 40
    };
  }

  function placeBelowHome(win) {
    if (!home) return;
    const pad = 12;
    const h = home.getBoundingClientRect();
    const w = win.getBoundingClientRect();
    win.style.top  = Math.min(window.innerHeight - w.height - pad, h.bottom + pad) + "px";
    win.style.left = clamp(h.left + (h.width - w.width) / 2, pad, window.innerWidth - w.width - pad) + "px";
  }

  function growFrom(win, x, y) {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const r = win.getBoundingClientRect();
      win.style.transformOrigin = `${clamp(x - r.left, 0, r.width)}px ${clamp(y - r.top, 0, r.height)}px`;
    }
    win.classList.remove("opening");
    void win.offsetWidth; // restart the keyframes if it was mid-animation
    win.classList.add("opening");
    wait(180).then(() => win.classList.remove("opening"));
  }

  function showWindow(app, x, y) {
    const win = winFor(app);
    if (!win) return;
    win.classList.remove("tucked", "closing", "shake");
    win.classList.add("open");
    if (!win.dataset.posInit) { placeBelowHome(win); win.dataset.posInit = "1"; }
    growFrom(win, x, y);
    state.active = app;
    state.tucked = false;
    state.openedAt = performance.now();
    if (app === "contact") initCaptcha();
  }

  async function hideWindow(app) {
    const win = winFor(app);
    if (!win) return;
    win.classList.add("closing");
    await wait(200);
    win.classList.remove("open", "closing", "tucked");
    if (state.active === app) { state.active = null; state.tucked = false; }
  }

  function tuck() {
    if (!state.active || state.tucked || isMobile()) return;
    state.tucked = true;
    winFor(state.active).classList.add("tucked");
  }

  function untuck() {
    if (!state.active || !state.tucked) return;
    state.tucked = false;
    winFor(state.active).classList.remove("tucked");
  }

  async function launch(app, x, y) {
    // mid-swap clicks just overwrite the queue, so spamming icons lands on whatever you clicked last
    if (state.busy) { state.queued = [app, x, y]; return; }
    if (app === state.active) {
      if (state.tucked) return untuck();
      // second half of a double click lands on the window it just opened, that's not a mistake worth buzzing at
      if (performance.now() - state.openedAt < 500) return;
      const win = winFor(app);
      win.classList.remove("shake"); void win.offsetWidth; win.classList.add("shake");
      // left on, the class replays the shake the next time this window goes from hidden to shown
      wait(400).then(() => win.classList.remove("shake"));
      return SFX.fail();
    }
    state.busy = true;
    if (state.active) await hideWindow(state.active);
    showWindow(app, x, y);
    state.busy = false;
    const next = state.queued;
    state.queued = null;
    if (next && next[0] !== state.active) launch(...next);
  }

  launchers.forEach((btn) => btn.addEventListener("click", (e) => launch(btn.dataset.app, e.clientX, e.clientY)));

  document.querySelectorAll(".app-window .close").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault(); e.stopPropagation();
      const win = btn.closest(".app-window");
      if (win === successWin) return closeSuccess();
      if (win) hideWindow(win.dataset.app);
    });
  });

  // anything that isn't the window, a launcher or a corner control sends it under the dock
  document.addEventListener("pointerdown", (e) => {
    if (!state.active || state.busy) return;
    const win = winFor(state.active);
    if (win.contains(e.target)) return untuck();
    if (e.target.closest(".launch, #darkToggle, #soundToggle, #buddy, .social-btn, #win-sent")) return;
    tuck();
  });

  document.querySelectorAll(".app-window").forEach((win) => {
    const handle = win.querySelector(".drag-handle");
    if (!handle) return;
    let dragging = false, dx = 0, dy = 0;

    handle.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".controls") || !win.classList.contains("open")) return;
      dragging = true;
      document.body.classList.add("dragging");
      const rect = win.getBoundingClientRect();
      dx = e.clientX - rect.left; dy = e.clientY - rect.top;
      handle.setPointerCapture?.(e.pointerId);
    });

    window.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      e.preventDefault();
      const { minTop, maxTop, minLeft, maxLeft } = limitsFor(win);
      win.style.left = clamp(e.clientX - dx, minLeft, maxLeft) + "px";
      win.style.top  = clamp(e.clientY - dy, minTop, maxTop) + "px";
    }, { passive: false });

    window.addEventListener("pointerup", (e) => {
      if (!dragging) return;
      dragging = false;
      document.body.classList.remove("dragging");
      handle.releasePointerCapture?.(e.pointerId);
    });
  });

  window.addEventListener("resize", () => {
    document.querySelectorAll(".app-window.open").forEach((win) => {
      const r = win.getBoundingClientRect();
      const { minTop, maxTop, minLeft, maxLeft } = limitsFor(win);
      win.style.left = clamp(r.left, minLeft, Math.max(minLeft, maxLeft)) + "px";
      win.style.top  = clamp(r.top, minTop, Math.max(minTop, maxTop)) + "px";
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (successWin?.classList.contains("open")) return closeSuccess();
    if (state.active && !state.busy) hideWindow(state.active);
  });

  // mobile keyboards cover the lower half of the form otherwise
  document.addEventListener("focusin", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLElement) || !el.matches("input, textarea, select")) return;
    if (el.closest(".app-window .content")) {
      setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" }), 100);
    }
  });

  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".viewmore");
    if (!btn) return;
    const panel = document.getElementById(btn.dataset.target);
    if (!panel) return;
    const isOpen = panel.hidden;
    panel.hidden = !isOpen;
    btn.setAttribute("aria-expanded", String(isOpen));
    btn.textContent = isOpen ? "View less" : "View more";
    if (isOpen) panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });

  const form = document.getElementById("contactForm");
  const captchaQ = document.getElementById("captchaQuestion");
  const captchaA = document.getElementById("captchaAnswer");

  const rand = (n, m) => Math.floor(Math.random() * (m - n + 1)) + n;
  let captchaAnswer = null;
  function initCaptcha() {
    if (!captchaQ || !captchaA) return;
    const a = rand(2, 9), b = rand(2, 9);
    captchaAnswer = a + b;
    captchaQ.textContent = `What is ${a} + ${b}?`;
    captchaA.value = "";
  }
  initCaptcha();

  // sits on top of the contact window, so it lives outside the one-window state
  function openSuccess() {
    if (!successWin) return;
    successWin.style.display = "block";
    successWin.classList.add("open");
    const pad = 12;
    const r = successWin.getBoundingClientRect();
    successWin.style.left = Math.max(pad, (window.innerWidth - r.width) / 2) + "px";
    successWin.style.top  = Math.max(pad, (window.innerHeight - r.height) / 2) + "px";
  }
  function closeSuccess() {
    successWin.classList.remove("open");
    successWin.style.display = "none";
  }

  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = (id) => (document.getElementById(id).value || "").trim();
    if (!val("name") || !val("email") || !val("subject") || !val("message")) { alert("Please fill out all fields."); return; }
    if (String(captchaAnswer) !== (captchaA.value || "").trim()) { alert("CAPTCHA incorrect. Please try again."); initCaptcha(); return; }

    // Formspree takes the form as-is and mails it to me, JSON accept header so it doesn't redirect the page
    fetch(form.action, { method: "POST", headers: { "Accept": "application/json" }, body: new FormData(form) })
      .then(async (r) => {
        if (!r.ok) {
          const err = await r.json().catch(() => ({}));
          throw new Error(err.errors?.[0]?.message || "Failed to send");
        }
        openSuccess();
        form.reset();
        initCaptcha();
      })
      .catch((err) => alert("Sorry, your message could not be sent right now.\n\n" + err.message));
  });

  // both videos run during the 0.4s crossfade so the switch stays seamless, then the hidden one parks.
  // it still buffers in the background once the visible one is ready, so the first switch isn't a cold start
  const videos = { day: document.getElementById("bgVideo-day"), night: document.getElementById("bgVideo-night") };
  let fadingOut = null;
  let fadeTimer = 0;

  function wantedVideo() {
    if (calm()) return null;
    return root.classList.contains("dark") ? videos.night : videos.day;
  }

  function warm(v) {
    if (v.preload === "auto") return;
    v.preload = "auto";
    v.load();
  }

  function syncVideos() {
    const want = wantedVideo();
    Object.values(videos).forEach((v) => {
      if (!v) return;
      if (v === want) {
        v.muted = true;
        warm(v);
        if (v.paused) v.play()?.catch(() => {});
      } else if (v !== fadingOut && !v.paused) {
        v.pause();
      }
    });
  }

  function crossfadeVideos() {
    const want = wantedVideo();
    const other = Object.values(videos).find((v) => v && v !== want);
    fadingOut = other && !other.paused ? other : null;
    syncVideos();
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => { fadingOut = null; syncVideos(); }, calm() ? 0 : 450);
  }

  Object.values(videos).forEach((v) => {
    if (!v) return;
    // mobile Safari pauses muted background video on its own whim, so keep nudging the visible one back on
    ["pause", "stalled", "suspend", "emptied"].forEach((ev) => v.addEventListener(ev, () => setTimeout(syncVideos, 0)));
    v.addEventListener("canplaythrough", () => {
      if (v !== wantedVideo()) return;
      Object.values(videos).forEach((o) => o && o !== v && warm(o));
    });
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) syncVideos(); });
  ["pointerdown", "keydown", "touchstart"].forEach((ev) => window.addEventListener(ev, syncVideos, { once: true, passive: true }));
  setInterval(syncVideos, 5000);
  syncVideos();

  const buddy = document.getElementById("buddy");
  const buddyAudio = document.getElementById("buddyAudio");
  if (buddy && buddyAudio) {
    buddyAudio.volume = 0.25;
    buddy.addEventListener("click", () => {
      const isPlaying = buddy.getAttribute("aria-pressed") === "true";
      buddy.setAttribute("aria-pressed", String(!isPlaying));
      if (isPlaying) { buddyAudio.pause(); buddyAudio.currentTime = 0; }
      else buddyAudio.play().catch(() => {});
    });
  }
})();
