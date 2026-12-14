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

  // open windows in stacking order, the last one is the front. z-index gets written from this, never read back
  const stack = [];
  const tucked = new Set();
  const raisedAt = {};
  const winFor = (app) => document.getElementById("win-" + app);
  const isMobile = () => window.matchMedia("(max-width: 768px)").matches;
  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const front = () => stack[stack.length - 1];
  const isUpFront = (app) => app === front() && !tucked.has(app);

  // timer instead of animationend: reduced motion skips the animation and animationend would never fire
  const wait = (ms) => new Promise((r) => setTimeout(r, calm() ? 0 : ms));

  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const btn = e.target.closest("button");
    if (!btn || btn.id === "darkToggle") return;
    if (btn.id === "soundToggle" && !sfxOn) return;
    // the launcher for the window that's already up front gets the fail sound (or nothing, mid double click) instead
    if (btn.matches(".launch[data-app]") && isUpFront(btn.dataset.app)) return;
    SFX.click();
  }, { capture: true });

  function clamp(v, min, max) { return Math.min(Math.max(v, min), max); }

  // invisible walls: the whole window stays on screen and under the top bar, so it can't be dragged off and lost.
  // a window bigger than the screen pins to the top left rather than flipping past it
  function limitsFor(win) {
    const pad = 8;
    const minTop = document.getElementById("topbar").getBoundingClientRect().bottom + pad;
    return {
      minTop,
      maxTop: Math.max(minTop, window.innerHeight - win.offsetHeight - pad),
      minLeft: pad,
      maxLeft: Math.max(pad, window.innerWidth - win.offsetWidth - pad)
    };
  }

  function placeBelowHome(win) {
    if (!home) return;
    const pad = 12;
    const h = home.getBoundingClientRect();
    const w = win.getBoundingClientRect();
    // never above the top bar, short screens would otherwise tuck the titlebar under it
    const minTop = document.getElementById("topbar").getBoundingClientRect().bottom + pad;
    win.style.top  = Math.max(minTop, Math.min(window.innerHeight - w.height - pad, h.bottom + pad)) + "px";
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

  function restack() {
    stack.forEach((app, i) => {
      const win = winFor(app);
      // tucked ones slide under #home (z 200) so the dock sits on top, but keep their order for when they come back
      win.style.zIndex = (tucked.has(app) ? 150 : 300) + i;
      win.classList.toggle("tucked", tucked.has(app));
      win.classList.toggle("front", i === stack.length - 1 && !tucked.has(app));
    });
  }

  // new windows open down and right of whatever's in front, so every title bar behind stays visible to click
  function cascade(win) {
    const top = front() && !tucked.has(front()) ? winFor(front()) : null;
    if (!top) return placeBelowHome(win);
    const pad = 12, t = top.getBoundingClientRect(), r = win.getBoundingClientRect();
    win.style.left = clamp(t.left + 28, pad, window.innerWidth - r.width - pad) + "px";
    win.style.top  = clamp(t.top + 28, 80, window.innerHeight - r.height - pad) + "px";
  }

  function raise(app) {
    stack.splice(stack.indexOf(app), 1);
    stack.push(app);
    tucked.delete(app);
    raisedAt[app] = performance.now();
    restack();
  }

  function forget(app) {
    const i = stack.indexOf(app);
    if (i !== -1) stack.splice(i, 1);
    tucked.delete(app);
  }

  function hideNow(app) {
    forget(app);
    const win = winFor(app);
    win.classList.remove("open", "closing", "tucked", "front");
    win.style.zIndex = "";
  }

  function showWindow(app, x, y) {
    const win = winFor(app);
    if (!win) return;
    // phones only have room for one, the tabs just swap between them
    if (isMobile()) stack.slice().forEach(hideNow);
    win.classList.remove("closing", "shake");
    win.classList.add("open");
    // a window you've dragged somewhere stays there, the rest cascade fresh each time
    if (!win.dataset.dragged) cascade(win);
    stack.push(app);
    raise(app);
    growFrom(win, x, y);
    if (app === "armyofone") bootDemo(win);
  }

  // the demo is the real ArmyOfOne UI served off GitHub Pages, so it stays in sync with the repo.
  // iframe load fires once its art and fonts are in, which is when the loading screen can go
  function bootDemo(win) {
    const frame = win.querySelector("iframe");
    if (frame.src) return;
    frame.addEventListener("load", () => wait(250).then(() => win.classList.add("ready")), { once: true });
    frame.src = frame.dataset.src;
  }

  async function hideWindow(app) {
    const win = winFor(app);
    if (!win || !stack.includes(app)) return;
    // out of the stack right away, so reopening it mid animation starts clean
    forget(app);
    win.classList.add("closing");
    await wait(200);
    if (stack.includes(app)) return;
    win.classList.remove("open", "closing", "tucked", "front");
    win.style.zIndex = "";
    restack();
  }

  function tuckAll() {
    if (!stack.length || isMobile()) return;
    stack.forEach((app) => tucked.add(app));
    restack();
  }

  function launch(app, x, y) {
    if (!stack.includes(app)) return showWindow(app, x, y);
    if (!isUpFront(app)) return raise(app);
    // second half of a double click lands on the window it just raised, that's not a mistake worth buzzing at
    if (performance.now() - raisedAt[app] < 500) return;
    const win = winFor(app);
    win.classList.remove("shake"); void win.offsetWidth; win.classList.add("shake");
    // left on, the class replays the shake the next time this window goes from hidden to shown
    wait(400).then(() => win.classList.remove("shake"));
    SFX.fail();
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

  // clicking a window raises it, anything that isn't a window, a launcher or a corner control sends them all under the dock
  document.addEventListener("pointerdown", (e) => {
    if (!stack.length) return;
    const win = e.target.closest(".app-window");
    if (win && win !== successWin) return raise(win.dataset.app);
    if (e.target.closest(".launch, #darkToggle, #soundToggle, #buddy, .social-btn, #win-sent")) return;
    tuckAll();
  });

  document.querySelectorAll(".app-window").forEach((win) => {
    const handle = win.querySelector(".drag-handle");
    if (!handle) return;
    let dragging = false, dx = 0, dy = 0;

    handle.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".controls") || !win.classList.contains("open")) return;
      dragging = true;
      win.dataset.dragged = "1";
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

  function keepIn(win) {
    if (!win.classList.contains("open")) return;
    const r = win.getBoundingClientRect();
    const { minTop, maxTop, minLeft, maxLeft } = limitsFor(win);
    win.style.left = clamp(r.left, minLeft, maxLeft) + "px";
    win.style.top  = clamp(r.top, minTop, maxTop) + "px";
  }
  window.addEventListener("resize", () => document.querySelectorAll(".app-window.open").forEach(keepIn));
  // a window that grows where it stands (View more, the sent note) gets pushed back up off the bottom edge too
  const grown = new ResizeObserver((entries) => entries.forEach((e) => keepIn(e.target)));
  document.querySelectorAll(".app-window").forEach((win) => grown.observe(win));

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (successWin?.classList.contains("open")) return closeSuccess();
    if (front()) hideWindow(front());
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
    // scrollIntoView also scrolls the overflow:hidden window itself, which shoved the titlebar out of view.
    // scrolling just the content box keeps the window where it is
    if (!isOpen) return;
    const box = panel.closest(".content");
    const below = panel.getBoundingClientRect().top - box.getBoundingClientRect().bottom + 80;
    if (below > 0) box.scrollBy({ top: below, behavior: calm() ? "auto" : "smooth" });
  });

  const form = document.getElementById("contactForm");
  const robotQ = document.getElementById("robotQ");
  const robotRow = robotQ?.closest(".robot-check");
  const ASK = "Hello are you a robot?";

  // only a friendly speed bump, the real spam filtering is Formspree's plus the honeypot field
  let robot = null;
  function setRobot(answer) {
    robot = answer;
    robotRow?.querySelectorAll("[data-robot]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.robot === answer)));
    if (robotQ) robotQ.textContent = { yes: "Ah dang it's a robot", no: "Send it on over!" }[answer] || ASK;
  }
  robotRow?.querySelectorAll("[data-robot]").forEach((b) => b.addEventListener("click", () => {
    setRobot(b.dataset.robot);
    // same buzz as poking a window that's already up front, so "Yes I am" reads as the wrong answer.
    // phones pin their window's transform, so the question shakes there instead
    if (b.dataset.robot === "yes") nudge(isMobile() ? robotRow : winFor("contact"));
  }));

  // the shake plus a red flicker, a wrong answer is a hit
  function nudge(el) {
    if (!el) return;
    el.classList.remove("shake", "hurt"); void el.offsetWidth; el.classList.add("shake", "hurt");
    wait(450).then(() => el.classList.remove("shake", "hurt"));
    SFX.fail();
  }

  // sits on top of the contact window, so it lives outside the one-window state
  function openSuccess() {
    if (!successWin) return;
    successWin.style.display = "block";
    successWin.style.zIndex = 450;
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
    if (robot === null && robotQ) robotQ.textContent = "Please tell me if you're a robot.";
    if (robot !== "no") return nudge(isMobile() ? robotRow : winFor("contact"));

    // Formspree takes the form as-is and mails it to me, JSON accept header so it doesn't redirect the page
    fetch(form.action, { method: "POST", headers: { "Accept": "application/json" }, body: new FormData(form) })
      .then(async (r) => {
        if (!r.ok) {
          const err = await r.json().catch(() => ({}));
          throw new Error(err.errors?.[0]?.message || "Failed to send");
        }
        openSuccess();
        form.reset();
        setRobot(null);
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
  const buddyImg = document.getElementById("buddyImg");
  if (buddy && buddyAudio && buddyImg) {
    buddyAudio.volume = 0.25;
    const still = buddyImg.getAttribute("src");
    const dance = buddyImg.dataset.dance;
    // he holds still until the music's on, then bops. swapping src restarts the gif from its first frame,
    // which is the same pose as the still, so there's no jump either way
    const groove = (on) => { buddyImg.src = on && !calm() ? dance : still; };
    window.addEventListener("load", () => { new Image().src = dance; }, { once: true });

    buddy.addEventListener("click", () => {
      const isPlaying = buddy.getAttribute("aria-pressed") === "true";
      buddy.setAttribute("aria-pressed", String(!isPlaying));
      if (isPlaying) { buddyAudio.pause(); buddyAudio.currentTime = 0; groove(false); }
      else buddyAudio.play().then(() => groove(true)).catch(() => {});
    });
  }
})();
