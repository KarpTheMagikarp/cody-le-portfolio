(function () {
  const root = document.documentElement;

  // Safari with site data blocked throws on any localStorage touch, which used to take the whole script down with it
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} }
  };
  root.classList.toggle("dark", store.get("theme") !== "light");

  // Save-Data or a 2g connection skips the extras nobody asked for yet (the hidden trailer player, the other scene's
  // loop). only Chromium reports this, everywhere else it's just false
  const net = navigator.connection;
  const lean = !!(net && (net.saveData || /2g/.test(net.effectiveType)));

  // player commands go to this origin only, so if a frame ever ends up somewhere else it just doesn't hear them
  const YT = "https://www.youtube-nocookie.com";

  // the scroll version under the desktop is copies of the windows' content, so the windows stay the one place to edit.
  // ids get a -p (and whatever points at them follows) so the copies never collide with the originals
  // every match, so a second featured project (or another row) shows up down here without touching the page
  document.querySelectorAll("#page [data-clone]").forEach((slot) => {
    const copies = [...document.querySelectorAll(slot.dataset.clone)].map((from) => {
      const copy = from.cloneNode(true);
      const all = [copy, ...copy.querySelectorAll("*")];
      const ids = new Set(all.filter((el) => el.id).map((el) => el.id));
      const fix = (v) => v.split(" ").map((x) => (ids.has(x) ? x + "-p" : x)).join(" ");
      all.forEach((el) => {
        if (el.id) el.id += "-p";
        ["for", "aria-controls", "aria-labelledby", "aria-describedby", "data-target"].forEach((a) => el.hasAttribute(a) && el.setAttribute(a, fix(el.getAttribute(a))));
      });
      // Contact is a section down here, so its buttons scroll to it instead of opening the window, and the demo opens
      // right in the card instead of in one
      copy.querySelectorAll('.launch[data-app="contact"]').forEach((b) => { b.classList.remove("launch"); b.dataset.scroll = "contact"; });
      copy.querySelectorAll('.launch[data-app="armyofone"], .launch[data-app="nexus"]').forEach((b) => { b.classList.remove("launch"); b.dataset.inlineDemo = ""; b.setAttribute("aria-expanded", "false"); });
      return copy;
    });
    slot.replaceWith(...copies);
  });

  const home        = document.getElementById("home");
  const launchers   = Array.from(document.querySelectorAll(".launch[data-app]"));
  const darkToggle  = document.getElementById("darkToggle");
  const soundToggle = document.getElementById("soundToggle");
  const successWin  = document.getElementById("win-sent");

  // the everyday click is a little set of cursor ticks from the same game menus, and each play picks one that isn't
  // the one it just played, so clicking around never sounds like one clip on loop. opening and closing share the six
  // menu sounds and step through them in the order they're listed in the html: the three that aren't piano, then the three
  // piano notes as a little tune (A5, A#5, then down to A#4), so a run of opens and closes always gets round to it
  const pools = {};
  document.querySelectorAll("audio.sfx").forEach((el) => {
    el.volume = 0.35;
    (pools[el.dataset.pool] ??= { els: [], last: -1, tune: el.dataset.pool !== "tick" }).els.push(el);
  });
  const darkOnEl  = document.getElementById("sfxDarkOn");
  const darkOffEl = document.getElementById("sfxDarkOff");
  const failEl    = document.getElementById("sfxFail");

  let sfxOn = store.get("sfx") === "on";
  if (darkOnEl)  darkOnEl.volume  = 0.5;
  if (darkOffEl) darkOffEl.volume = 0.5;
  if (failEl)    failEl.volume    = 0.5;

  // <audio> lags a frame or two on rapid clicks, so decode everything into buffers on the first gesture
  let audioCtx = null;
  const sfxBuffers = new Map();

  function initAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  }

  // sounds are off by default, so nothing downloads until someone turns them on
  let sfxLoaded = false;
  function loadSfx() {
    if (sfxLoaded || !sfxOn) return;
    sfxLoaded = true;
    initAudio();
    [...document.querySelectorAll("audio.sfx"), darkOnEl, darkOffEl, failEl].forEach(async (el) => {
      if (!el || !el.src) return;
      try {
        const data = await (await fetch(el.src)).arrayBuffer();
        sfxBuffers.set(el, await audioCtx.decodeAudioData(data));
      } catch {}
    });
  }
  document.addEventListener("pointerdown", loadSfx, { once: true, capture: true });

  function playEl(el) {
    if (!el || !sfxOn) return;
    initAudio();
    const buf = sfxBuffers.get(el);
    if (!buf) { el.currentTime = 0; el.play().catch(() => {}); return; }
    const source = audioCtx.createBufferSource();
    const gain = audioCtx.createGain();
    source.buffer = buf;
    gain.gain.value = el.volume || 1;
    source.connect(gain).connect(audioCtx.destination);
    source.start(0);
  }

  function playPool(name) {
    const p = pools[name];
    if (!p) return;
    let k;
    if (p.tune) k = (p.last + 1) % p.els.length;
    else {
      k = Math.floor(Math.random() * p.els.length);
      if (k === p.last && p.els.length > 1) k = (k + 1 + Math.floor(Math.random() * (p.els.length - 1))) % p.els.length;
    }
    p.last = k;
    playEl(p.els[k]);
  }

  // the cries are mastered a lot hotter than the menu sounds, so they play quieter to sit just over them
  const CRY = 0.18;
  const SFX = {
    click() { playPool("tick"); },
    open() { playPool("note"); },
    close() { playPool("note"); },
    darkToggle(on) { playEl(on ? darkOnEl : darkOffEl); },
    fail() { playEl(failEl); }
  };

  // the page nav carries copies of both toggles. they just press the real ones, and every visual update goes to both
  const mirrors = (id) => [document.getElementById(id), ...document.querySelectorAll(`[data-mirror="${id}"]`)].filter(Boolean);
  document.querySelectorAll("[data-mirror]").forEach((b) => b.addEventListener("click", () => document.getElementById(b.dataset.mirror)?.click()));
  function setDarkIconByTheme() {
    const isDark = root.classList.contains("dark");
    for (const b of mirrors("darkToggle")) {
      b.querySelector("img").src = isDark ? "assets/icons/moon.svg" : "assets/icons/sun.svg";
      b.setAttribute("aria-pressed", String(isDark));
      b.title = isDark ? "Switch to light mode" : "Switch to dark mode";
    }
  }
  function setSoundToggleVisual() {
    for (const b of mirrors("soundToggle")) {
      b.setAttribute("aria-pressed", String(sfxOn));
      b.querySelector("img").src = sfxOn ? "assets/icons/sound-on.svg" : "assets/icons/sound-off.svg";
      b.title = sfxOn ? "UI sounds: on" : "UI sounds: off";
    }
  }
  setDarkIconByTheme();
  setSoundToggleVisual();

  darkToggle?.addEventListener("click", () => {
    const nowDark = root.classList.toggle("dark");
    store.set("theme", nowDark ? "dark" : "light");
    setDarkIconByTheme();
    // the scene being left holds until the new still can actually paint, a cold switch on slow wifi was seconds of black
    const leaving = Object.values(videos).find((v) => v && v !== wantedVideo() && v.classList.contains("live"));
    leaving?.classList.add("hold");
    const still = new Image();
    still.src = stillFor(nowDark);
    still.decode().catch(() => {}).then(() => { leaving?.classList.remove("hold"); setTimeout(syncVideos, 450); });
    crossfadeVideos();
    SFX.darkToggle(nowDark);
  });
  soundToggle?.addEventListener("click", () => {
    sfxOn = !sfxOn;
    loadSfx();
    store.set("sfx", sfxOn ? "on" : "off");
    setSoundToggleVisual();
    if (sfxOn) SFX.click();
  });

  // open windows in stacking order, the last one is the front. z-index gets written from this, never read back
  const stack = [];
  const tucked = new Set();
  const raisedAt = {};
  const winFor = (app) => document.getElementById("win-" + app);
  // the page scrolls now, and innerWidth counts the scrollbar, which would let a window slide under it
  const viewW = () => document.documentElement.clientWidth;
  const isMobile = () => window.matchMedia("(max-width: 768px)").matches;
  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const front = () => stack[stack.length - 1];
  const isUpFront = (app) => app === front() && !tucked.has(app);

  // keyboard vs pointer, so focus moving around only drags windows forward when it's someone tabbing, not a click
  let usingKeys = false;
  document.addEventListener("keydown", () => { usingKeys = true; }, { capture: true });
  document.addEventListener("pointerdown", () => { usingKeys = false; }, { capture: true });

  // where focus goes back to when a window closes
  const openedFrom = {};
  document.querySelectorAll(".window .content").forEach((c) => { c.tabIndex = -1; });
  const focusWin = (app) => winFor(app)?.querySelector(".content")?.focus({ preventScroll: true });

  // timer instead of animationend: reduced motion skips the animation and animationend would never fire
  const wait = (ms) => new Promise((r) => setTimeout(r, calm() ? 0 : ms));

  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const btn = e.target.closest("button");
    const id = btn?.dataset.mirror || btn?.id;
    if (!btn || id === "darkToggle") return;
    // a click that's going to be ignored (a pond or patch that's busy, the demo mid change) gets no sound either
    if ("busy" in btn.dataset || ("inlineDemo" in btn.dataset && "morphing" in (btn.closest(".project--feature")?.dataset ?? {}))) return;
    if (id === "soundToggle" && !sfxOn) return;
    if (jumpsDown(btn)) return SFX.click();
    // the launcher for the window that's already up front gets the fail sound (or nothing, mid double click) instead
    if (btn.matches(".launch[data-app]") && isUpFront(btn.dataset.app)) return;
    // opening and closing a window get their own sounds, everything else is the soft tick
    if (btn.matches(".launch[data-app]")) SFX.open();
    else if (btn.matches(".app-window .close")) SFX.close();
    // so do the things that unfold in place, the demo and View more, by which way they're going
    else if (btn.matches("[data-inline-demo], .viewmore")) SFX[btn.getAttribute("aria-expanded") === "true" ? "close" : "open"]();
    else SFX.click();
  }, { capture: true });

  // window text is selectable, but a press anywhere else (the background, the top bar, a button) makes Chrome reach
  // for the nearest text it can find, which is usually in some other window. so a mouse selection only starts from
  // window text, and not from the second half of a double click on an icon, which lands on the window it just
  // opened. keyboard selection (shift+arrows in the form) is left alone
  let launchedAt = 0, pressedOn = null, presses = 0;
  document.addEventListener("mousedown", (e) => { pressedOn = e.target; presses = e.detail; }, { capture: true });
  document.addEventListener("keydown", () => { pressedOn = null; }, { capture: true });
  document.addEventListener("selectstart", (e) => {
    if (!(pressedOn instanceof Element) || pressedOn.closest("input, textarea")) return;
    if (!pressedOn.closest(".window .content, #page") || pressedOn.closest("button, .link-tile") || (presses > 1 && performance.now() - launchedAt < 600)) e.preventDefault();
  });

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
      maxLeft: Math.max(pad, viewW() - win.offsetWidth - pad)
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
    win.style.left = clamp(h.left + (h.width - w.width) / 2, pad, viewW() - w.width - pad) + "px";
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
    // the phone tabs only show which one's open by color, this says it out loud
    launchers.forEach((b) => b.dataset.app === front() && !tucked.has(front()) ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current"));
    // a phone window covers the whole welcome screen, so tabbing shouldn't wander into the dock hiding under it
    if (home) home.inert = isMobile() && stack.length > 0;
  }

  // new windows open down and right of whatever's in front, so every title bar behind stays visible to click
  function cascade(win) {
    const top = front() && !tucked.has(front()) ? winFor(front()) : null;
    if (!top) return placeBelowHome(win);
    const pad = 12, t = top.getBoundingClientRect(), r = win.getBoundingClientRect();
    win.style.left = clamp(t.left + 28, pad, viewW() - r.width - pad) + "px";
    win.style.top  = clamp(t.top + 28, 80, window.innerHeight - r.height - pad) + "px";
  }

  function center(win) {
    const r = win.getBoundingClientRect();
    win.style.left = Math.max(12, (viewW() - r.width) / 2) + "px";
    win.style.top  = Math.max(12, (window.innerHeight - r.height) / 2) + "px";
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

  // closing a window shouldn't leave its trailer talking in the background. enablejsapi on every player is what
  // lets this pause them, and it's a no-op for one that never started
  function hush(win) {
    win.querySelectorAll('iframe[src*="youtube"]').forEach((f) => f.contentWindow?.postMessage(JSON.stringify({ event: "command", func: "pauseVideo", args: [] }), YT));
  }

  function hideNow(app) {
    forget(app);
    const win = winFor(app);
    hush(win);
    win.classList.remove("open", "closing", "tucked", "front", "floating");
    win.style.zIndex = "";
  }

  function showWindow(app, x, y) {
    const win = winFor(app);
    if (!win) return;
    // phones only have room for one, the tabs just swap between them
    if (isMobile()) stack.slice().forEach(hideNow);
    win.classList.remove("closing", "shake");
    win.classList.add("open");
    // a window you've dragged somewhere stays there, the rest cascade fresh each time. one opened from the page
    // below floats in the middle of wherever you are instead
    if (win.classList.contains("floating")) center(win);
    else if (!win.dataset.dragged) cascade(win);
    stack.push(app);
    raise(app);
    growFrom(win, x, y);
    hurry(app);
    if (win.classList.contains("demo-window")) bootDemo(win);
    if (app === "projects") warmTrailers(windowTrailers());
  }

  // the demo is the real ArmyOfOne UI served off GitHub Pages, so it stays in sync with the repo.
  // iframe load fires once its art and fonts are in, which is when the loading screen can go
  // a demo warming up in the background stays inert: it grabs focus as it boots, and nobody's asked for it yet
  function loadDemo(frame, holder) {
    if (frame.src) return;
    frame.inert = true;
    frame.addEventListener("load", () => wait(250).then(() => holder.classList.add("ready")), { once: true });
    frame.src = frame.dataset.src;
  }
  // the demo focuses its first menu item as it boots, and Chrome lets it even while it's hidden and inert, which left
  // the keyboard stuck inside an invisible frame. so focus that lands in a demo nobody has opened goes straight back
  // to wherever it was
  let lastFocus = null;
  document.addEventListener("focusin", (e) => { if (!e.target.matches?.("iframe")) lastFocus = e.target; });
  // clicking somewhere that can't take focus leaves it on the page itself, which is where it should come back to.
  // checked a tick later, since focus that a demo snatched looks the same as that in the moment
  document.addEventListener("focusout", () => setTimeout(() => { if (document.activeElement === document.body) lastFocus = null; }, 0));
  const demoUp = (f) => f.closest(".demo-window")?.classList.contains("open") || !!f.closest(".demo-open");
  window.addEventListener("blur", () => setTimeout(() => {
    const f = document.activeElement;
    if (!f?.matches("iframe") || !f.closest(".demo-frame") || demoUp(f)) return;
    if (lastFocus?.isConnected && lastFocus !== document.body) lastFocus.focus({ preventScroll: true });
    else f.blur();
    window.focus();
  }, 0));

  // one demo at a time, so opening the window closes the page's (set up further down with the page)
  let closeInlineDemo = null;
  function bootDemo(win) {
    closeInlineDemo?.();
    const frame = win.querySelector("iframe");
    loadDemo(frame, win);
    frame.inert = false;
  }

  async function hideWindow(app) {
    const win = winFor(app);
    if (!win || !stack.includes(app)) return;
    // out of the stack right away, so reopening it mid animation starts clean
    forget(app);
    hush(win);
    const hadFocus = win.contains(document.activeElement) || document.activeElement === document.body;
    win.classList.add("closing");
    await wait(200);
    if (stack.includes(app)) return;
    win.classList.remove("open", "closing", "tucked", "front", "floating");
    win.style.zIndex = "";
    restack();
    // focus would otherwise fall to the top of the page. the next window up takes it, or whatever opened this one.
    // after restack, since a phone's dock only stops being inert once the last window is gone
    if (!hadFocus || (document.activeElement !== document.body && !win.contains(document.activeElement))) return;
    const next = front() && !tucked.has(front()) ? winFor(front()).querySelector(".content") : null;
    const from = openedFrom[app];
    const back = from?.isConnected && from.offsetParent && !from.closest("[inert]") ? from : launchers.find((l) => l.dataset.app === app && l.offsetParent && !l.closest("[inert]"));
    (next || back)?.focus({ preventScroll: true });
  }

  function tuckAll() {
    if (!stack.length || isMobile()) return;
    stack.forEach((app) => tucked.add(app));
    restack();
  }

  function launch(app, x, y, viaKeys, fromPage) {
    launchedAt = performance.now();
    if (!isUpFront(app)) {
      if (!stack.includes(app)) {
        openedFrom[app] = document.activeElement;
        winFor(app)?.classList.toggle("floating", !!fromPage);
        showWindow(app, x, y);
      } else raise(app);
      return focusWin(app);
    }
    // from the keyboard it's someone looking for the window, not a misclick, so just put them in it
    if (viaKeys) return focusWin(app);
    // second half of a double click lands on the window it just raised, that's not a mistake worth buzzing at
    if (performance.now() - raisedAt[app] < 500) return;
    const win = winFor(app);
    win.classList.remove("shake"); void win.offsetWidth; win.classList.add("shake");
    // left on, the class replays the shake the next time this window goes from hidden to shown
    wait(400).then(() => win.classList.remove("shake"));
    SFX.fail();
  }

  // on a computer the menu bar's buttons are the plain site nav: they take you down to that part of the page, and the
  // desktop's icons are what open windows. a phone has no room for windows on top of the page, so there every one of
  // them takes you down
  const SECTION = { about: "about", projects: "work", contact: "contact", links: "contact" };
  const jumpsDown = (btn) => !!SECTION[btn.dataset.app] && !!document.getElementById("page")?.offsetHeight && (isMobile() || !!btn.closest("#topbar"));
  launchers.forEach((btn) => btn.addEventListener("click", (e) => {
    if (jumpsDown(btn)) return document.querySelector(`.page-nav a[data-scroll="${SECTION[btn.dataset.app]}"]`)?.click();
    // Enter and Space report a click at 0,0, so keyboard opens grow out of the button instead of the corner
    const viaKeys = e.detail === 0, r = btn.getBoundingClientRect();
    launch(btn.dataset.app, viaKeys ? r.left + r.width / 2 : e.clientX, viaKeys ? r.top + r.height / 2 : e.clientY, viaKeys, btn.closest("#page"));
  }));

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
    if (!stack.length || e.target.closest("#page")) return;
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

  // tabbing does what clicking does: into a window behind raises it, onto the welcome dock tucks them all under it.
  // otherwise focus sits on buttons a window is covering and nobody can see where they are
  document.addEventListener("focusin", (e) => {
    if (!usingKeys || !(e.target instanceof Element)) return;
    const win = e.target.closest(".app-window");
    // stack check matters, raise() on something not in the stack would yank out the front window
    if (win) return win !== successWin && stack.includes(win.dataset.app) && !isUpFront(win.dataset.app) ? raise(win.dataset.app) : undefined;
    if (e.target.closest("#home")) tuckAll();
  });

  function keepIn(win) {
    if (!win.classList.contains("open")) return;
    const r = win.getBoundingClientRect();
    const { minTop, maxTop, minLeft, maxLeft } = limitsFor(win);
    win.style.left = clamp(r.left, minLeft, maxLeft) + "px";
    win.style.top  = clamp(r.top, minTop, maxTop) + "px";
  }
  window.addEventListener("resize", () => {
    document.querySelectorAll(".app-window.open").forEach(keepIn);
    if (home) home.inert = isMobile() && stack.length > 0;
  });
  // a window that grows where it stands (View more, the sent note) gets pushed back up off the bottom edge too
  const grown = new ResizeObserver((entries) => entries.forEach((e) => keepIn(e.target)));
  document.querySelectorAll(".app-window").forEach((win) => grown.observe(win));

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (successWin?.classList.contains("open")) return closeSuccess();
    // everything tucked under the dock means nothing's in front to close, and neither does a desktop window that's
    // scrolled out of sight
    if (!front() || tucked.has(front())) return;
    if (document.body.classList.contains("below") && !winFor(front()).classList.contains("floating")) return;
    hideWindow(front());
  });

  // mobile keyboards cover the lower half of the form otherwise
  document.addEventListener("focusin", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLElement) || !el.matches("input, textarea, select")) return;
    // only the window's own content box scrolls. scrollIntoView would scroll the page too, and enough of that slid
    // the desktop out of view, which hides its windows, form and all
    const box = el.closest(".app-window .content");
    if (box) {
      setTimeout(() => {
        const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
        box.scrollBy({ top: r.top + r.height / 2 - (b.top + b.height / 2), behavior: calm() ? "auto" : "smooth" });
      }, 100);
    }
  });

  // the extra write-up slides open and shut instead of popping, height and all, with the words easing in behind it
  const folding = new WeakMap();
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest(".viewmore");
    if (!btn) return;
    const panel = document.getElementById(btn.dataset.target);
    if (!panel) return;
    // a second click mid slide jumps the first one to its end, then goes the other way from there
    folding.get(panel)?.finish();
    // the button says which way it's going. the panel's hidden flag lags behind while it's sliding shut
    const isOpen = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(isOpen));
    btn.textContent = isOpen ? "View less" : "View more";
    panel.hidden = false;
    const h = panel.scrollHeight;
    const ms = calm() ? 0 : Math.min(620, 260 + h * 0.4);
    const frames = [{ height: "0px", opacity: 0 }, { height: h + "px", opacity: 1 }];
    const slide = panel.animate(isOpen ? frames : frames.reverse(), { duration: ms, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
    panel.style.overflow = "hidden";
    folding.set(panel, slide);
    if (isOpen && !calm()) panel.firstElementChild?.animate([{ transform: "translateY(-10px)" }, { transform: "none" }], { duration: ms + 120, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
    await slide.finished.catch(() => {});
    if (folding.get(panel) !== slide) return;
    folding.delete(panel);
    panel.style.overflow = "";
    if (!isOpen) { panel.hidden = true; return; }
    // scrollIntoView also scrolls the overflow:hidden window itself, which shoved the titlebar out of view.
    // scrolling just the content box keeps the window where it is
    // on the page there's no box to scroll, the page itself just keeps going
    const box = panel.closest(".content");
    if (!box) return;
    const below = panel.getBoundingClientRect().top - box.getBoundingClientRect().bottom + 80;
    if (below > 0) box.scrollBy({ top: below, behavior: calm() ? "auto" : "smooth" });
  });

  // the contact form lives in its window and again in the page's Contact section, so all of this runs once per copy.
  // only a friendly speed bump, the real spam filtering is Formspree's plus the honeypot field
  const ASK = "Hello are you a robot?";
  const NAG = "Please tell me if you're a robot.";
  let sentFrom = null;

  function wireContact(form) {
    const row = form.querySelector(".robot-check");
    const q = row?.querySelector('[aria-live]');
    const spoken = row?.querySelector('[role="status"]');
    // the window shakes as a whole, phones and the page shake the question instead
    const hit = () => nudge(isMobile() || form.closest("#page") ? row : form.closest(".app-window"));
    let robot = null;

    // cleared first so saying the same thing twice still gets read out the second time
    function say(msg) {
      if (!spoken) return;
      spoken.textContent = "";
      setTimeout(() => { spoken.textContent = msg; }, 50);
    }
    function setRobot(answer) {
      robot = answer;
      row?.querySelectorAll("[data-robot]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.robot === answer)));
      if (q) q.textContent = { yes: "Ah dang it's a robot", no: "Send it on over!" }[answer] || ASK;
    }
    // "Yes I am" gets the same buzz as poking a window that's already up front, so it reads as the wrong answer
    row?.querySelectorAll("[data-robot]").forEach((b) => b.addEventListener("click", () => {
      setRobot(b.dataset.robot);
      if (b.dataset.robot === "yes") hit();
    }));

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = (name) => (form.elements[name]?.value || "").trim();
      if (!val("name") || !val("email") || !val("subject") || !val("message")) { alert("Please fill out all fields."); return; }
      if (robot !== "no") {
        // the shake and buzz say nothing to a screen reader, so the reason gets spoken too, then focus lands on Nah
        if (robot === "yes") say("Ah dang it's a robot. Pick Nah to send it.");
        else if (q?.textContent === NAG) say(NAG);
        else if (q) q.textContent = NAG;
        row?.querySelector('[data-robot="no"]')?.focus({ preventScroll: true });
        return hit();
      }
      // Formspree takes the form as-is and mails it to me, JSON accept header so it doesn't redirect the page
      fetch(form.action, { method: "POST", headers: { "Accept": "application/json" }, body: new FormData(form) })
        .then(async (r) => {
          if (!r.ok) {
            const err = await r.json().catch(() => ({}));
            throw new Error(err.errors?.[0]?.message || "Failed to send");
          }
          sentFrom = form;
          openSuccess();
          form.reset();
          setRobot(null);
        })
        .catch((err) => alert("Sorry, your message could not be sent right now.\n\n" + err.message));
    });
  }
  document.querySelectorAll("form[action*='formspree']").forEach(wireContact);

  // the shake plus a red flicker, a wrong answer is a hit
  function nudge(el) {
    // mashing it shouldn't stack flashes faster than the one hit
    if (!el || el.classList.contains("hurt")) return;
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
    successWin.style.left = Math.max(pad, (viewW() - r.width) / 2) + "px";
    successWin.style.top  = Math.max(pad, (window.innerHeight - r.height) / 2) + "px";
    successWin.querySelector(".close")?.focus({ preventScroll: true });
  }
  function closeSuccess() {
    successWin.classList.remove("open");
    successWin.style.display = "none";
    sentFrom?.querySelector('[type="submit"]')?.focus({ preventScroll: true });
  }

  // both videos run during the 0.4s crossfade so the switch stays seamless, then the hidden one parks.
  // it still buffers in the background once the visible one is ready, so the first switch isn't a cold start
  const videos = { day: document.getElementById("bgVideo-day"), night: document.getElementById("bgVideo-night") };
  let fadingOut = null;
  let fadeTimer = 0;

  const stillFor = (dark) => `assets/background/${dark ? "night" : "day"}.webp`;

  function wantedVideo() {
    // a phone on data saver keeps the still: the loops are a few megabytes each
    if (calm() || navigator.connection?.saveData) return null;
    return root.classList.contains("dark") ? videos.night : videos.day;
  }

  function warm(v) {
    if (v.preload === "auto") return;
    v.preload = "auto";
    v.load();
  }

  // the desktop scrolled out of sight takes its loop with it, nobody needs it decoding under the page
  let heroUp = true;
  function syncVideos() {
    const want = heroUp ? wantedVideo() : null;
    Object.values(videos).forEach((v) => {
      if (!v) return;
      if (v === want) {
        v.muted = true;
        warm(v);
        if (v.paused) v.play()?.catch(() => {});
      } else if (v !== fadingOut && !v.classList.contains("hold") && !v.paused) {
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
    // only shown once a real frame is on screen, so it fades in over the still instead of popping, and a loop that
    // never arrives (or a phone in low power mode that won't autoplay) just leaves the still up.
    // the timeout is there in case a browser skips frame callbacks for a see-through video
    v.addEventListener("playing", () => {
      if (v.classList.contains("live")) return;
      const show = () => v.classList.add("live");
      v.requestVideoFrameCallback?.(show);
      setTimeout(show, 300);
    });
    // the other scene only comes down once this one's fully in, so it never eats the bandwidth the visible one plays from
    v.addEventListener("progress", () => {
      if (v !== wantedVideo() || lean || !v.duration || !v.buffered.length) return;
      if (v.buffered.end(v.buffered.length - 1) >= v.duration - 0.5) warmOther();
    });
  });
  const warmOther = () => Object.values(videos).forEach((o) => o && o !== wantedVideo() && warm(o));
  // reaching for the toggle is a good sign they're about to want it
  darkToggle?.addEventListener("pointerenter", () => lean || warmOther(), { once: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) syncVideos(); });
  ["pointerdown", "keydown", "touchstart"].forEach((ev) => window.addEventListener(ev, syncVideos, { once: true, passive: true }));
  setInterval(syncVideos, 5000);
  syncVideos();

  // the trailer shows its thumbnail and a play button up front, while YouTube's player loads hidden behind it once
  // the page is up. pressing play just reveals the player and tells it to start over postMessage, so the click is
  // instant instead of waiting on a megabyte of YouTube. clicking before it's ready builds one that autoplays
  function ytFrame(id, query, title) {
    const frame = document.createElement("iframe");
    frame.src = `${YT}/embed/${id}?${query}`;
    frame.title = title || "Demo video";
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    return frame;
  }
  const trailers = [...document.querySelectorAll(".yt-lite")].map((btn) => ({ btn, frame: null, ready: false }));
  const windowTrailers = () => trailers.filter((t) => t.btn.closest("#desktop"));
  function warmTrailers(only = trailers) {
    only.forEach((t) => {
      if (t.frame) return;
      t.frame = ytFrame(t.btn.dataset.video, "enablejsapi=1&playsinline=1", t.btn.dataset.title);
      t.frame.classList.add("yt-behind");
      // invisible until play, so it stays out of the tab order and away from screen readers too
      t.frame.inert = true;
      t.frame.addEventListener("load", () => { t.ready = true; }, { once: true });
      t.btn.before(t.frame);
    });
  }
  trailers.forEach((t) => t.btn.addEventListener("click", () => {
    if (!t.ready) {
      t.frame?.remove();
      const now = ytFrame(t.btn.dataset.video, "autoplay=1&playsinline=1&enablejsapi=1", t.btn.dataset.title);
      t.btn.replaceWith(now);
      return now.focus();
    }
    t.frame.classList.remove("yt-behind");
    t.frame.inert = false;
    // the button's about to vanish, focus goes to the player so it doesn't drop to the top of the page
    t.frame.focus();
    t.btn.remove();
    t.frame.contentWindow.postMessage(JSON.stringify({ event: "command", func: "playVideo", args: [] }), YT);
  }));

  // the windows' pictures (photos, stickers, the trailer and its player, the Buster clip, Link and the cucco) all come
  // down quietly once the page is up, so opening a window shows everything at once, like it was always there.
  // one window's worth at a time, likeliest first. all at once froze the background loop for a couple seconds
  const sheets = ["assets/stickers/cucco.png", "assets/stickers/link-net.png"];
  const got = (src) => new Promise((done) => Object.assign(new Image(), { onload: done, onerror: done, src }));
  const eager = (sel) => Promise.all([...document.querySelectorAll(sel)].map((img) => {
    if (img.loading === "lazy") img.loading = "eager";
    if (img.complete) return null;
    return new Promise((done) => ["load", "error"].forEach((ev) => img.addEventListener(ev, done, { once: true })));
  }));
  let fetching = false;
  async function fetchTheRest() {
    if (fetching) return;
    fetching = true;
    // Link and the cucco show up as soon as their own two sheets are in, the page's pair doesn't wait on the windows
    const sheetsIn = Promise.all(sheets.map(got)).then(() => document.querySelectorAll(".chase-layer").forEach((l) => l.classList.add("ready")));
    await Promise.all([eager("#win-about img, #win-links img"), sheetsIn, dressDemo()]);
    await eager("#win-projects img, #win-contact img");
    document.querySelectorAll("video.row-thumb").forEach((v) => { v.preload = "auto"; });
    await got(stillFor(!root.classList.contains("dark")));
    if (!lean) warmTrailers(windowTrailers());
  }
  // the demo's loading screen, both tiny. a hidden window never asks for its background or font on its own, so
  // without this the disc drew in half at a time and the word sat invisible until they showed up
  const dressDemo = () => Promise.all([got("assets/demo/disc.png"), document.fonts.load('20px "Saira AoO"').catch(() => {})]);

  // a window someone's heading for jumps the line
  function hurry(app) {
    document.querySelectorAll(`#win-${app} img[loading="lazy"]`).forEach((img) => { img.fetchPriority = "high"; img.loading = "eager"; });
  }
  launchers.forEach((btn) => ["pointerenter", "focus", "touchstart"].forEach((ev) => btn.addEventListener(ev, () => hurry(btn.dataset.app), { once: true, passive: true })));
  // the demo's a whole page off GitHub, so hovering its button gets it started early
  const demoBtn = document.querySelector('#desktop .launch[data-app="armyofone"]');
  ["pointerenter", "focus"].forEach((ev) => demoBtn?.addEventListener(ev, () => {
    dressDemo();
    if (!lean) loadDemo(winFor("armyofone").querySelector("iframe"), winFor("armyofone"));
  }, { once: true }));
  // Nexus's demo lives right here on the site, so there's nothing to dress, it just gets a head start
  const nexusBtn = document.querySelector('#desktop .launch[data-app="nexus"]');
  ["pointerenter", "focus"].forEach((ev) => nexusBtn?.addEventListener(ev, () => {
    if (!lean) loadDemo(winFor("nexus").querySelector("iframe"), winFor("nexus"));
  }, { once: true }));

  // kicks off once the visible loop has a few seconds banked so it never stutters, or after 5s no matter what.
  // reduced motion has no loop, so that just waits on the page
  const loop = wantedVideo();
  const banked = () => loop.buffered.length && loop.buffered.end(loop.buffered.length - 1) - loop.currentTime >= 6;
  if (!loop) {
    if (document.readyState === "complete") fetchTheRest();
    else window.addEventListener("load", fetchTheRest, { once: true });
  } else {
    loop.addEventListener("progress", () => banked() && fetchTheRest());
    loop.addEventListener("error", fetchTheRest, true);
    setTimeout(fetchTheRest, 5000);
  }

  // project thumbnails that are little videos only download and play while you can actually see them
  const seen = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
    if (isIntersecting && !calm()) target.play()?.catch(() => {});
    else target.pause();
  }));
  document.querySelectorAll("video.row-thumb").forEach((v) => seen.observe(v));

  // Link chasing the cucco across the Links window, and again along the bottom of the page. Done here instead of a
  // CSS tween so every step lands on a whole sprite pixel (2px at 2x), a tween slides through half pixels and the
  // art shimmers. host is whatever they run across, live says whether anyone can see it right now
  // route() hands back a path of its own in place of the lanes, in the layer's px
  function chase(host, live, route) {
    const chaseSpot = host.querySelector(".links-chase");
    const cucco = host.querySelector(".runner.cucco");
    const chaser = host.querySelector(".runner.link");
    if (!chaseSpot || !cucco || !chaser) return;
    // everything's in sprite pixels and scaled by how big a sprite pixel is drawn: 2px in the window, a route cell on
    // the page, where the pair run along the bottom of the route at the art's own size
    let u = 2;
    // sprite px a second. on the page they're a lot bigger and right there, so they take it easier, and their frames
    // slow down with them so nobody's feet slide
    const SPEED = route ? 83 : 110, PACE = 110 / SPEED;
    const BEHIND = 52;  // how far back along the path Link runs
    const LANE = 55;    // a lane fits Link and his net's low swing
    const OFF = 35;     // far enough past an edge that Link's net is out of sight

    // the path is a list of points the cucco's feet visit. one lane (desktop) runs off one side, then back from it
    // facing the other way, and the extra BEHIND past each edge means the two only ever pass each other out of sight.
    // more lanes (phones) zigzag down the empty space and wrap back to the top once they've run off the bottom one
    function pathFor(w, top, h) {
      const lanes = Math.max(1, Math.floor(h / (LANE * u)));
      // ground for each lane, high enough that the net's low swing still clears the window's bottom edge
      const y = (i) => top + (i + 1) * (h / lanes) - 12 * u;
      const off = OFF * u, behind = BEHIND * u;
      if (lanes === 1) {
        const far = off + behind;
        return { loop: true, pts: [[-far, y(0)], [w + far, y(0)], [-far, y(0)]] };
      }
      const pts = [[-off, y(0)]];
      const edge = (i) => (i % 2 ? 12 * u : w - 12 * u);
      for (let i = 0; i < lanes; i++) {
        const last = i === lanes - 1;
        pts.push([last ? (i % 2 ? -off - behind : w + off + behind) : edge(i), y(i)]);
        if (!last) pts.push([edge(i), y(i + 1)]);
      }
      return { loop: false, pts };
    }

    function measure(path) {
      let total = 0;
      // a point flagged true is jumped to, taking no time, for getting back round to the start off screen
      path.lens = path.pts.slice(1).map((p, i) => { const l = p[2] ? 0 : Math.hypot(p[0] - path.pts[i][0], p[1] - path.pts[i][1]); total += l; return l; });
      path.total = total;
      return path;
    }

    // where a runner is at distance d along the path, and which way it's facing there
    function at(path, d) {
      d = ((d % path.total) + path.total) % path.total;
      let face = 1;
      for (let i = 0; i < path.lens.length; i++) {
        const [x0, y0] = path.pts[i], [x1, y1] = path.pts[i + 1];
        if (x1 !== x0) face = x1 > x0 ? 1 : -1;
        if (d <= path.lens[i]) { const k = path.lens[i] ? d / path.lens[i] : 0; return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, face]; }
        d -= path.lens[i];
      }
      return [...path.pts[path.pts.length - 1], face];
    }

    // [frames, ms a frame, sprite px a frame]. Link's net swing is slowed from the source's 70ms
    const SHEETS = new Map([[cucco, [13, 70, 16]], [chaser, [8, 110, 48]]]);
    function step(el, now) {
      const [count, ms, w] = SHEETS.get(el);
      const i = calm() ? 0 : Math.floor(now / (ms * PACE)) % count;
      if (el.dataset.f === `${i}|${u}`) return;
      el.dataset.f = `${i}|${u}`;
      el.firstElementChild.style.backgroundPosition = `${-i * w * u}px 0`;
    }

    const snap = (v) => Math.round(v / u) * u;
    function place(el, x, y, face) {
      el.style.transform = `translate(${snap(x - el.offsetWidth / 2)}px, ${snap(y - el.offsetHeight)}px) scaleX(${face})`;
    }

    let path = null, key = "";
    function frame(now) {
      requestAnimationFrame(frame);
      if (!live()) return;
      const win = host.getBoundingClientRect(), spot = chaseSpot.getBoundingClientRect();
      const top = spot.top - win.top - host.clientTop;
      u = chaser.firstElementChild.offsetWidth / 48 || 2;
      const shape = `${host.clientWidth}|${Math.round(top)}|${Math.round(spot.height)}|${u}`;
      if (shape !== key) {
        key = shape;
        path = measure(route ? route(OFF * u, BEHIND * u, u) : pathFor(host.clientWidth, top, spot.height));
      }
      step(cucco, now); step(chaser, now);
      if (calm()) {
        // reduced motion: the two of them just stand together in the middle
        // (down on the route that's beside the path, the highest on screen point any run goes through, since the runs
        // are shuffled and plenty of their points are off the edges)
        const seen = route ? path.pts.filter(([x]) => x >= 0 && x <= host.clientWidth).sort((p, q) => p[1] - q[1])[0] : null;
        const y = seen ? seen[1] : path.pts[0][1], mid = seen ? Math.min(seen[0] + 40 * u, host.clientWidth - 40 * u) : host.clientWidth / 2;
        place(chaser, mid - 25 * u, y, 1); place(cucco, mid + 20 * u, y, -1);
        return;
      }
      const d = (now / 1000) * SPEED * u;
      place(cucco, ...at(path, d));
      place(chaser, ...at(path, d - BEHIND * u));
    }
    requestAnimationFrame(frame);
  }

  const linksWin = winFor("links");
  if (linksWin) chase(linksWin, () => linksWin.classList.contains("open"));


  // the page under the desktop: the scroll hint, titles typing in, everything else rising in as it's reached
  const page = document.getElementById("page");
  const seeWork = document.getElementById("seeWork");
  if (page) {
    const glide = () => (calm() ? "auto" : "smooth");
    document.addEventListener("click", (e) => {
      const go = e.target.closest("[data-scroll], #seeWork, .to-desktop, .to-top");
      if (!go) return;
      e.preventDefault();
      const to = go === seeWork ? document.getElementById("work") : go.dataset.scroll && document.getElementById(go.dataset.scroll);
      // measured from layout rather than scrollIntoView, since a section that hasn't risen in yet is still drawn 24px
      // low and that would throw the landing off
      to?.classList.add("seen");
      let y = 0;
      for (let el = to; el; el = el.offsetParent) y += el.offsetTop;
      if (to) y -= parseFloat(getComputedStyle(to).scrollMarginTop) || 0;
      window.scrollTo({ top: Math.max(0, y), behavior: glide() });
      // focus goes where you went, so it isn't left sitting on a link in the nav or the footer
      // (back up top that's the start of the page, so the next Tab is the menu bar's first item)
      const land = to || document.body;
      if (!land.hasAttribute("tabindex")) land.tabIndex = -1;
      land.focus({ preventScroll: true });
    });

    // the route's pixels are the same size as the desktop art's, which is 1920x1080 with a 6px grid, drawn to cover
    const desk = document.getElementById("desktop");
    // how far the route peeks up under the desktop: half the hinge, 5 of its 10 cells, less whatever of it already
    // sits over the art's black edge. a phone's title screen shows the whole hinge instead, since half of it there just
    // cuts MIC. in two. a cell's size depends on the desktop's height and the desktop's height on this, so it's
    // settled in a couple of passes
    // it's worked out on paper from one measurement rather than by setting it and measuring again, which made the
    // browser lay the whole page out over and over
    // the screen height the desktop is cut from (the dynamic viewport, or the small one on phones), read off an empty
    // probe sized the same way
    const tall = document.body.appendChild(Object.assign(document.createElement("div"), { ariaHidden: "true" }));
    tall.style.cssText = "position:absolute;top:0;left:0;width:0;height:calc(var(--desk) + var(--peek));visibility:hidden;pointer-events:none";
    let peeked = -1;
    const peek = () => {
      const W = desk.clientWidth, full = tall.offsetHeight;
      let px = 0;
      for (let i = 0; i < 6; i++) {
        const H = full - px, k = Math.max(W / 1920, H / 1080), c = 6 * k;
        const bar = Math.max(0, 31 * c / 6 - (1080 * k - H) / 2), next = Math.max(0, Math.floor((isMobile() ? 10 : 5) * c - bar));
        if (next === px) break;
        px = next;
      }
      if (px !== peeked) root.style.setProperty("--peek", (peeked = px) + "px");
    };
    const cell = () => {
      peek();
      const c = 6 * Math.max(desk.clientWidth / 1920, desk.clientHeight / 1080);
      page.style.setProperty("--c", c + "px");
      // the nearest whole px, for sprites stepped through a sheet, where a fraction lets the next frame's edge show
      page.style.setProperty("--cu", Math.round(c) + "px");
      // the art is drawn to cover, so its black bottom edge is partly or wholly cropped off depending on the screen's shape
      const overflow = (1080 * Math.max(desk.clientWidth / 1920, desk.clientHeight / 1080) - desk.clientHeight) / 2;
      const bar = Math.max(0, 31 * c / 6 - overflow) + "px";
      page.style.setProperty("--bar", bar);
      // and the desktop gets it too, so "see my work" can sit clear of that edge, and so do the phone's corner buttons
      // up in the menu bar
      desk.style.setProperty("--bar", bar);
      document.getElementById("topbar").style.setProperty("--bar", bar);
      // the fence and path piece is 293 cells wide, centered but landing on a whole cell so it stays on the grid
      // a phone only fits about a third of it, and dead centre is just the sand path, so there it centres a little left
      // of the path, enough to bring the end of the fence and the sign in too
      const mid = isMobile() ? 138 : 146.5;
      page.style.setProperty("--ex", Math.floor((page.clientWidth / 2 - mid * c) / c) * c + "px");
      // the hinge's MIC. slot lands on the middle cell
      page.style.setProperty("--hm", Math.floor(page.clientWidth / 2 / c) * c + "px");
    };
    window.addEventListener("resize", cell);
    cell();

    // every so often the power light gives a little flicker, a couple of quick dips and back, like a DS's does
    const led = page.querySelector(".ds-hinge .led");
    (function flicker() {
      setTimeout(() => {
        if (led && !calm() && !document.hidden) {
          const dips = Math.random() < 0.5 ? [0, 0.55, 0, 0.35, 0] : [0, 0.45, 0.1, 0.6, 0, 0.25, 0];
          led.animate(dips.map((o) => ({ opacity: o })), { duration: dips.length * 45, easing: `steps(${dips.length - 1})` });
        }
        flicker();
      }, 5000 + Math.random() * 9000);
    })();

    // gone by the time you've scrolled a little, it's done its job
    const fadeHint = () => {
      const k = Math.max(0, 1 - window.scrollY / 160);
      seeWork.style.opacity = k;
      seeWork.style.pointerEvents = k < 0.2 ? "none" : "";
    };
    window.addEventListener("scroll", fadeHint, { passive: true });
    fadeHint();

    // windows from the desktop stay up there, so once it's mostly scrolled off they step aside for the page.
    // ones opened from the page (the demo) float with you
    // a jump down and straight back (focus landing in the page for a moment) can arrive as two entries in one call,
    // and the last one is where things actually are
    new IntersectionObserver((list) => {
      const e = list[list.length - 1];
      const below = e.intersectionRatio < 0.35;
      document.body.classList.toggle("below", below);
      // the section bar waits until the desktop's nearly gone, so it never sits on the welcome window
      document.body.classList.toggle("nav-on", e.intersectionRatio < 0.1);
      // scrolling down past the desktop closes its windows instead of just hiding them, so nothing in them (the demo,
      // a trailer) keeps running out of sight. ones opened from the page float along with you and stay
      if (below) {
        const left = stack.filter((app) => !winFor(app).matches(".floating, #win-sent"));
        if (left.length) { left.forEach(hideNow); restack(); }
      }
      const up = e.isIntersecting;
      if (up !== heroUp) { heroUp = up; syncVideos(); }
    }, { threshold: [0, 0.1, 0.35] }).observe(document.getElementById("desktop"));

    // the page's featured card splits into the trailer and story on one side and the pitch on the other, so the two
    // columns run on their own instead of one waiting on the other's height
    page.querySelectorAll(".project--feature").forEach((feat) => {
      const main = Object.assign(document.createElement("div"), { className: "feature-main" });
      const side = Object.assign(document.createElement("div"), { className: "feature-side" });
      const pick = (sel) => feat.querySelector(":scope > " + sel);
      main.append(...[pick(".project-video"), pick(".project-blurb")].filter(Boolean));
      side.append(...[pick(".project-title"), pick("p:not([class])"), pick(".tags"), pick(".project-actions"), pick(".project-sub"), pick(".project-points")].filter(Boolean));
      feat.append(main, side);
    });
    // the role reads as two lines in the narrow photo column, not one that strands its dot
    page.querySelectorAll(".profile-role").forEach((r) => { r.innerHTML = r.innerHTML.replace(" · ", "<br>"); });

    // into the cards, so a project comes in a line at a time instead of as one block
    page.querySelectorAll(".sect-body, .page-foot").forEach((body) => {
      [...body.children]
        .flatMap((el) => (el.matches(".pixel-card, .project--feature, .about-card") ? [...el.children] : [el]))
        .flatMap((el) => (el.matches(".feature-main, .feature-side") ? [...el.children] : [el]))
        // and the lists line by line, so the about card and a project's bullet points fill in as you read down them
        .flatMap((el) => (el.matches(".profile, .skills, .interests, .project-points") ? [...el.children] : [el]))
        .filter((el) => !el.matches(".chase-layer, .links-chase, .sr-only"))
        .forEach((el) => { el.classList.add("reveal"); });
    });
    // each line rises when it's actually on screen. whatever shows up in the same moment (a jump, a fast scroll) goes
    // top to bottom in a short stagger instead of all at once
    const rise = new IntersectionObserver((entries) => {
      entries.filter((e) => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)
        .forEach((e, k) => {
          e.target.style.setProperty("--i", Math.min(k, 8));
          e.target.classList.add("in");
          rise.unobserve(e.target);
        });
    }, { rootMargin: "0px 0px -8% 0px" });
    page.querySelectorAll(".reveal").forEach((el) => rise.observe(el));
    const seen = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add("seen");
      seen.unobserve(e.target);
    }), { threshold: 0.12 });
    page.querySelectorAll(".sect, .page-foot").forEach((el) => seen.observe(el));

    // the page's copy of the trailer warms up once Work is close, not with the window's
    new IntersectionObserver((list, obs) => {
      if (!list.some((e) => e.isIntersecting)) return;
      obs.disconnect();
      if (!lean) warmTrailers(trailers.filter((t) => t.btn.closest("#page")));
    }, { rootMargin: "600px 0px" }).observe(document.getElementById("work"));

    // the section you're in lights up in the bar: the last one whose top has passed 40% down the screen, the last
    // one outright at the very bottom, and none while you're still up above Work
    const navLinks = [...page.querySelectorAll(".page-nav [data-scroll]")];
    const sects = [...page.querySelectorAll(".sect")];
    let spyQueued = false;
    const spy = () => {
      spyQueued = false;
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      // phones hide the page, and hidden sections all measure as sitting at the top
      const here = !page.offsetHeight ? null : atEnd ? sects[sects.length - 1] : sects.filter((s) => s.getBoundingClientRect().top <= window.innerHeight * 0.4).pop();
      navLinks.forEach((a) => (here && a.dataset.scroll === here.id ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
    };
    window.addEventListener("scroll", () => { if (!spyQueued) { spyQueued = true; requestAnimationFrame(spy); } }, { passive: true });
    spy();

    // the page's own demos, one per featured card. each is a copy of its window's frame, since moving an iframe
    // reloads it anyway, and it only loads once someone heads for the button
    const inlines = [...page.querySelectorAll("[data-inline-demo]")].map((inlineBtn) => {
      const app = inlineBtn.dataset.app, card = inlineBtn.closest(".project--feature");
      let inline = null;
      const buildInline = () => {
        if (inline) return;
        inline = winFor(app).querySelector(".demo-frame").cloneNode(true);
        inline.classList.add("demo-inline");
        const frame = inline.querySelector("iframe");
        // the window may already have it loaded, and a copied src would skip the load the ready state waits on
        frame.removeAttribute("src");
        loadDemo(frame, inline);
        card.querySelector(".feature-main").append(inline);
      };
      ["pointerenter", "focus"].forEach((ev) => inlineBtn.addEventListener(ev, () => lean || buildInline(), { once: true }));
      // only this card spreads out, centred on the page. the section and everything else in it stay right where
      // they were, so the route around them doesn't move. Nexus's nudge to the right lets go while it's wide
      // the card's box morphs from one layout to the other in one move: width, height and where it sits all glide
      // together while its insides are hidden, so nothing reflows on screen. the final height gets measured up front
      // by laying it out at the final width for a moment, then it's put back where it started and let go
      const BOX = 520;
      const morph = (open) => {
        const box = card.parentElement.getBoundingClientRect(), w = Math.min(1680, page.clientWidth - 48);
        const wide = open && w > box.width, from = [card.offsetWidth, card.offsetHeight];
        const width = wide ? w : box.width;
        card.classList.toggle("demo-open", open);
        card.style.transition = "none";
        Object.assign(card.style, { maxWidth: "none", width: width + "px", height: "" });
        const height = card.offsetHeight;
        Object.assign(card.style, { width: from[0] + "px", height: from[1] + "px", overflow: "hidden" });
        void card.offsetWidth;
        card.style.transition = "";
        Object.assign(card.style, { width: width + "px", height: height + "px", left: wide ? "0px" : "",
          marginLeft: wide ? (page.clientWidth - w) / 2 - (box.left - page.getBoundingClientRect().left) + "px" : "0px" });
        return wait(BOX).then(() => {
          Object.assign(card.style, { height: "", overflow: "" });
          if (!card.classList.contains("demo-open")) Object.assign(card.style, { maxWidth: "", width: "", marginLeft: "" });
        });
      };
      // a resize while it's open just snaps it to the new size, nobody's watching it glide then
      window.addEventListener("resize", () => {
        if (!card.classList.contains("demo-open")) return;
        const box = card.parentElement.getBoundingClientRect(), w = Math.min(1680, page.clientWidth - 48);
        card.style.transition = "none";
        Object.assign(card.style, { width: Math.max(w, box.width) + "px", marginLeft: w > box.width ? (page.clientWidth - w) / 2 - (box.left - page.getBoundingClientRect().left) + "px" : "0px" });
        void card.offsetWidth;
        card.style.transition = "";
      });
      const setInline = (open) => {
        buildInline();
        if (open) {
          inlines.forEach((o) => o !== self && o.close());
          if (stack.includes(app)) hideWindow(app);
        }
        inline.querySelector("iframe").inert = !open;
        const lines = () => [...card.querySelectorAll(":scope > .feature-side > *, :scope > .feature-main > *")].filter((el) => el.offsetParent);
        if (calm()) {
          card.classList.toggle("demo-open", open);
          morph(open);
        } else {
          // lines duck out, the box glides to its new shape with nothing inside it, then they rise back in where they
          // now belong, same as scrolling in
          card.dataset.morphing = "";
          Promise.all(lines().map((el, k) => el.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-10px)" }],
            { duration: 160, delay: k * 14, easing: "ease-in", fill: "forwards" }).finished)).then(async () => {
            await morph(open);
            card.getAnimations({ subtree: true }).forEach((a) => a instanceof CSSAnimation || a.cancel());
            lines().forEach((el, k) => el.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }],
              { duration: 520, delay: k * 45, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)", fill: "backwards" }));
            delete card.dataset.morphing;
          });
        }
        inlineBtn.textContent = open ? "Close the demo" : "Try the live demo";
        inlineBtn.setAttribute("aria-expanded", String(open));
        // once the card's done widening, bring the whole thing into view
        // centred if it fits, otherwise its top just under the section bar, so the demo never starts behind it
        if (open) wait(calm() ? 0 : 160 + BOX).then(() => {
          const r = card.getBoundingClientRect(), room = innerHeight - 80;
          const top = r.height <= room ? r.top + r.height / 2 - innerHeight / 2 : r.top - 72;
          window.scrollBy({ top, behavior: calm() ? "auto" : "smooth" });
        });
      };
      inlineBtn.addEventListener("click", () => "morphing" in card.dataset || setInline(!card.classList.contains("demo-open")));
      const self = { close: () => card.classList.contains("demo-open") && setInline(false) };
      return self;
    });
    closeInlineDemo = () => inlines.forEach((o) => o.close());

    // a scroll over a demo belongs to the demo. the demo itself stops it falling through to the page too, this just
    // doesn't wait on that: the page holds still while the pointer's over one and lets go when it leaves
    // pointerover anywhere else lets go too, in case the pointer left the browser from over a demo and pointerout
    // never came
    document.addEventListener("pointerover", (e) => root.classList.toggle("hold-scroll", !!e.target.closest?.(".demo-frame")));
    document.addEventListener("pointerout", (e) => {
      if (e.target.closest?.(".demo-frame") && !e.relatedTarget?.closest?.(".demo-frame")) root.classList.remove("hold-scroll");
    });

    const foot = page.querySelector(".page-foot");

    // tall grass in the empty space either side of the cards. planted from a fixed seed so it's the same layout every
    // visit, on the route's own grid, and only where there's room beside the column
    const route = page.querySelector(".route");
    const grassLayer = page.querySelector(".route-grass");
    // the bottom of every flower and tuft is drawn again in with the Pokémon out walking, and everything in there is
    // sorted by where it touches the ground like the games do. a plant lower on screen than a walker's feet covers
    // their legs, one behind them stays behind, so they go through the beds instead of floating over them
    const frontLayer = page.querySelector(".route-walk"), twins = new WeakMap();
    const MONS = ["charmander", "squirtle", "chikorita", "cyndaquil", "totodile", "treecko", "torchic", "turtwig", "chimchar",
      "snivy", "tepig", "chespin", "froakie", "rowlet", "litten", "popplio", "vaporeon", "jolteon", "flareon", "espeon",
      "umbreon", "leafeon", "glaceon", "sylveon"];
    // how long each sparkle frame holds, in 60ths of a second, straight off the capture
    const SPARKLE = [2, 1, 1, 1, 2, 1, 1, 1, 1, 2, 1, 1, 1, 1, 2, 1, 1, 1, 1, 2, 1, 1, 1, 1, 2, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1];
    const cellPx = () => parseFloat(page.style.getPropertyValue("--c")) || 4.8;
    // whether a sprite w cells wide fits standing in tuft t (8 or 24, the tuft's middle) without going under a card or
    // off the screen
    const fits = (patch, t, w) => {
      const x = patch.offsetLeft + (t - Math.floor(w / 2)) * cellPx();
      return x >= +patch.dataset.lo && x + w * cellPx() <= +patch.dataset.hi;
    };
    // every patch has one of its four tufts with something in it, in a column even the widest sprite (37 cells) fits.
    // that's the one that rustles while you look and the one it comes out of
    const hide = (patch) => {
      let t = Math.random() < 0.5 ? 8 : 24;
      if (!fits(patch, t, 37) && fits(patch, 32 - t, 37)) t = 32 - t;
      patch.dataset.tuft = t;
      patch.dataset.row = Math.random() < 0.5 ? "back" : "front";
    };
    const tuftOf = (patch) => patch.querySelectorAll(`.row.${patch.dataset.row}.${+patch.dataset.tuft === 8 ? "l" : "r"}`);
    // whole cells, two either way, so it reads as something thrashing about in there and not a twitch
    const SHAKE = [0, 2, -2, 2, -2, 1, -1, 1, 0];
    const rustle = (rows, c, ms) => {
      const frames = SHAKE.map((k) => ({ transform: `translateX(${k * c}px)` }));
      return Promise.all([...rows].map((r) => r.animate(frames, { duration: ms, easing: `steps(${SHAKE.length - 1})` }).finished));
    };
    const onScreen = new Set();
    const inView = new IntersectionObserver((list) => list.forEach((e) => onScreen[e.isIntersecting ? "add" : "delete"](e.target)));
    // every few seconds one patch on screen gives a little rustle so it's obvious something's in there. one at a time
    // and not on a timer you can feel, so it reads as the grass being alive rather than a notification
    (function idle() {
      setTimeout(() => {
        const ready = [...onScreen].filter((p) => !p.dataset.busy);
        if (!calm() && !document.hidden && ready.length) {
          const patch = ready[Math.floor(Math.random() * ready.length)];
          if (patch.matches(".pond")) ripple(patch, cellPx(), 1100);
          else rustle(tuftOf(patch), cellPx(), 720);
        }
        idle();
      }, 3000 + Math.random() * 3000);
    })();
    function plant() {
      // replanting throws the old buttons away, so hand focus to the same patch in the new set
      const had = [...grassLayer.children].indexOf(document.activeElement);
      inView.disconnect();
      onScreen.clear();
      grassLayer.textContent = "";
      frontLayer.querySelectorAll(":scope > .decor").forEach((d) => d.remove());
      const c = cellPx(), W = page.clientWidth, off = route.offsetTop;
      const pw = 32 * c, ph = 30 * c, pad = 2 * c, edge = (W - Math.min(1060, W - 48)) / 2;
      // go by where the sections really are, since the work one gets a lot wider while the demo's open
      const blocks = [...page.querySelectorAll(".sect")].map((s) => ({ t: s.offsetTop - off, b: s.offsetTop - off + s.offsetHeight, l: s.offsetLeft, r: s.offsetLeft + s.offsetWidth }));
      // and the cards themselves, since Nexus's nudge to the right pokes out past its section's box
      const pr = page.getBoundingClientRect();
      for (const el of page.querySelectorAll("#page .project--feature, #page .project-row, #page .about-card, #page .contact-grid > *")) {
        const q = el.getBoundingClientRect();
        if (q.width) blocks.push({ t: q.top - pr.top - off, b: q.bottom - pr.top - off, l: q.left - pr.left, r: q.right - pr.left });
      }
      let seed = 1301;
      const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      blocks.push(...meadow(c, off, rand));
      const snap = (v) => Math.round(v / c) * c;
      const top = 61 * c + 8 * c, bottom = foot.offsetTop - off - ph - 6 * c;
      for (let y = top, left = true, slot = 0; y < bottom; y += 460 + rand() * 300, left = !left, slot++) {
        const across = rand(), py = snap(y + rand() * 120), size = rand();
        // every third spot is a pond, if one fits there and before the footer. it's 24 cells of edge plus 16 cell
        // stretches of water, so the border art repeats whole
        if (slot % 3 === 1) {
          const pondH = (size < 0.7 ? 40 : 56) * c;
          let lo = edge, hi = W - edge;
          // a Magikarp can jump about 50 cells up from the top of the water
          for (const k of blocks) if (k.t < py + pondH && k.b > py - 50 * c) { lo = Math.min(lo, k.l); hi = Math.max(hi, k.r); }
          const [from, to] = left ? [0, lo] : [hi, W];
          const pondW = [56, 40].map((w) => w * c).find((w) => to - from - w - 2 * pad >= 0);
          if (pondW && py + pondH < bottom + ph) {
            const px = snap(from + pad + across * (to - from - pondW - 2 * pad));
            dig(pondW, pondH, px, lift(py, pondH, px, pondW, c, off), left, from, to);
            continue;
          }
        }
        // whatever comes up out of it stands about 12 cells over the patch, so that needs to be clear too
        let lo = edge, hi = W - edge;
        for (const k of blocks) if (k.t < py + ph && k.b > py - 12 * c) { lo = Math.min(lo, k.l); hi = Math.max(hi, k.r); }
        const [from, to] = left ? [0, lo] : [hi, W];
        const room = to - from - pw - 2 * pad;
        if (room < 0 || py > bottom) continue;
        const patch = document.createElement("button");
        patch.type = "button";
        patch.className = "tallgrass";
        patch.setAttribute("aria-label", "Tall grass");
        // the sprites face left, so the ones on the left side turn round to face the page
        if (left) patch.dataset.flip = "";
        Object.assign(patch.dataset, { lo: from, hi: to });
        patch.style.left = snap(from + pad + across * room) + "px";
        patch.style.top = py + "px";
        patch.innerHTML = '<span class="row back l"></span><span class="row back r"></span><span class="mon-clip"><img class="mon" alt=""></span>' +
          '<span class="row front l"></span><span class="row front r"></span><span class="sparkle"></span>';
        grassLayer.append(patch);
        hide(patch);
        inView.observe(patch);
      }
      decorate(c, W, top, bottom, blocks, rand);
      if (had >= 0) grassLayer.children[Math.min(had, grassLayer.children.length - 1)]?.focus({ preventScroll: true });
      // the Pokémon out walking go wherever the grass isn't, so they move whenever it does
      page.dispatchEvent(new Event("planted"));
    }
    // Aerith's flower beds, since she's on Nexus's thumbnail, plus the odd clump of flowers and tall grass all the
    // way down the route. everything's on the game's 16 cell tiles. none of it's in anyone's way: the Pokémon walk
    // straight through, with the bottoms of the plants drawn again over their feet
    const FLOWER = 16, TUFT = 16;
    // flowers in a bed are offset half a tile every other row, like Floaroma's field, and 12 cells apart down so the
    // leaves of one row tuck under the blooms of the next
    function bed(cols, rows, corners) {
      const out = [];
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols - (y % 2); x++) {
        const edge = (y === 0 || y === rows - 1) && (x === 0 || x === cols - 1 - (y % 2));
        if (corners && edge) continue;
        out.push([x * FLOWER + (y % 2) * 8, y * 12]);
      }
      return out;
    }
    // loose clumps for out along the route, in half tiles across like the Triforce, so they lean and scatter
    // instead of all being the same little brick. any of them can be flipped too
    const POSIES = [["#.#", ".#."], [".#", "#.#"], ["#..", ".#.#", "..#."], [".#..", "#.#.", "...#"], ["#.#..", ".#..#"],
      ["..#", "#..", ".#."], ["#...#", ".#.#."], [".#.#", "#.#."], ["#.", ".#", "..#"]];
    // tall grass in all sorts of shapes, tufts 16 across and 14 down so each row's tips cover the one behind
    // never fewer than three tufts, a lone one just looks like something got left behind
    const GRASS = [["###"], ["##", ".#"], ["#..", "###"], [".#.", "###"], ["##.", "###", ".##"],
      ["###", "#.#"], ["####", ".##."], ["##", "##", "#."], ["#.", "##", ".#"]];
    // a Triforce of flowers by the About card, since Zelda's on it: Power on top in red for Ganon, Wisdom bottom left
    // in blue for Zelda, Courage bottom right in green for Link. in half tiles across, a row per line, with the upside
    // down one in the middle left empty. the big one if there's room, the small one if not
    const RED = 4, BLUE = 2, GREEN = 5;
    const TRIFORCE = [
      [[5], [4, 6], [3, 5, 7], [2, 8], [1, 3, 7, 9], [0, 2, 4, 6, 8, 10]],
      [[3], [2, 4], [1, 5], [0, 2, 4, 6]],
    ];
    const piece = (tri, row, u) => row < tri.length / 2 ? RED : u < tri[tri.length - 1].at(-1) / 2 ? BLUE : GREEN;
    // Shaymin, standing in the hole in the middle of the Triforce. Sky Forme while it's day, and back to Land Forme
    // at night like in the games. she never wanders off, just looks around every so often. same 32 cell HGSS frames
    // as the walkers, but she isn't one, so a reshuffle of the walkers leaves her be
    const LOOK = { up: [0, 0], down: [0, 2], left: [1, 0], right: [1, 2] };
    const STANCE = { land: [9, 14, 29], sky: [10, 12, 30] };
    // where her pixels actually are in the frame facing you (left, top, right, bottom), since neither forme's drawn in
    // the middle of it and Sky Forme's a lot bigger
    const DRAWN = { land: [7, 16, 24, 30], sky: [4, 12, 28, 31] };
    const forme = () => (root.classList.contains("dark") ? "land" : "sky");
    const nap = (ms) => new Promise((r) => setTimeout(r, ms));
    let shay = null;
    function shaymin(field, front, tri, c) {
      ["land", "sky"].forEach((f) => { new Image().src = `assets/walkers/shaymin-${f}.png`; });
      const el = document.createElement("button"), shadow = document.createElement("span"), body = document.createElement("span");
      el.type = "button";
      el.className = "shaymin";
      el.setAttribute("aria-label", "Shaymin");
      shadow.className = "shadow";
      body.className = "body";
      el.append(shadow, body);
      // dead centre of the upside down triangle by the pixels, not the grid, so she can land on half cells. the
      // flowers' art sits a cell and a half into its tile, and the hole runs from under the bottom of the top
      // triangle's last row down to the top of the bottom row, with its middle a bit above halfway since it narrows
      const half = tri.length / 2, top = (half - 1) * 12 + 15, bottom = (tri.length - 1) * 12;
      const hole = [tri.at(-1).at(-1) * 4 + 8.75, top + (bottom - top) * 0.42];
      front.append(el);
      shay = { el, body, shadow, field, front, hole, c, dir: "down", step: 0, busy: false };
      dress(shay);

      // Sky Forme's flying, so her wings never stop. Land Forme only shuffles her feet when she turns
      const flap = setInterval(() => {
        if (!el.isConnected) return clearInterval(flap);
        if (shay.forme === "sky" && !calm()) { shay.step ^= 1; pose(shay); }
      }, 280);
      const idle = async () => {
        if (!el.isConnected) return;
        if (!shay.busy) {
          shay.dir = shay.dir === "down" ? ["left", "right", "left", "right", "up"][Math.floor(Math.random() * 5)] : "down";
          if (shay.forme === "land" && !calm()) for (const st of [1, 0]) { shay.step = st; pose(shay); await nap(140); }
          pose(shay);
        }
        setTimeout(idle, shay.dir === "down" ? 2500 + Math.random() * 4000 : 700 + Math.random() * 900);
      };
      setTimeout(idle, 1500 + Math.random() * 3000);
      el.addEventListener("click", () => cheer(shay));
    }
    function pose(s) {
      const [col, row] = LOOK[s.dir];
      s.body.style.backgroundPosition = `${col * 100}% ${(row + s.step) / 3 * 100}%`;
    }
    function dress(s) {
      s.forme = forme();
      s.body.style.backgroundImage = `url("assets/walkers/shaymin-${s.forme}.png")`;
      const [l, t, r, b] = DRAWN[s.forme], [hx, hy] = s.hole, x = hx - (l + r) / 2, y = hy - (t + b) / 2;
      // off the cell grid is fine, off the screen's pixel grid smears her
      Object.assign(s.el.style, { left: Math.round(x * s.c) + "px", top: Math.round(y * s.c) + "px" });
      // her feet still sort her against the rows in front and behind
      ground(s.el, s.front, y + b, s.c);
      const [sl, sw, sy] = STANCE[s.forme];
      s.shadow.style.setProperty("--sl", sl); s.shadow.style.setProperty("--sw", sw); s.shadow.style.setProperty("--sy", sy);
      // only her pixels and her shadow take a click, not the whole 32 cell frame, or she'd steal the flowers around her
      s.el.style.clipPath = `inset(${t * s.c}px ${(32 - Math.max(r, sl + sw + 2)) * s.c}px ${(32 - Math.max(b, sy + 2)) * s.c}px ${Math.min(l, sl - 2) * s.c}px)`;
      pose(s);
    }
    // she turns to you, hops, and the Triforce ripples out from her feet. when the theme's flipped she also blinks
    // white a few times like a form change in battle and comes down as the other forme
    async function morph(s, change) {
      if (s.busy) return;
      s.busy = true;
      Object.assign(s, { dir: "down", step: 0 });
      pose(s);
      if (calm()) { if (change) dress(s); s.busy = false; return; }
      const c = cellPx(), at = s.el.getBoundingClientRect(), mx = at.left + at.width / 2, my = at.top + at.height * 0.8;
      const hop = [0, -2, -3, -2, 0].map((k) => ({ transform: `translateY(${k * c}px)` }));
      s.el.animate(hop, { duration: 320, easing: "steps(4)" });
      for (const f of s.field.querySelectorAll(".fl")) {
        const q = f.getBoundingClientRect(), d = Math.hypot(q.left + q.width / 2 - mx, q.top + q.height / 2 - my) / c;
        for (const el of [f, twins.get(f)]) el?.animate(hop, { duration: 320, delay: 60 + d * 9, easing: "steps(4)" });
      }
      if (change) {
        const white = (on) => { s.body.style.filter = on ? "brightness(0) invert(1)" : ""; };
        for (const ms of [90, 90, 90, 90]) { white(true); await nap(ms); white(false); await nap(ms); }
        white(true);
        await nap(160);
        dress(s);
        await nap(120);
        white(false);
      } else await nap(340);
      s.busy = false;
    }
    // clicked, she's happy to see you like the walkers are: the bubble over her head and her cry, the forme she's in's
    // own, while she hops and the flowers go with her
    function cheer(s) {
      if (s.busy) return;
      const c = s.c, bubble = document.createElement("span"), [l, t, r] = DRAWN[s.forme];
      bubble.className = "emote on";
      const x = parseFloat(s.front.style.left) + parseFloat(s.el.style.left), y = parseFloat(s.front.style.top) + parseFloat(s.el.style.top);
      bubble.style.transform = `translate(${Math.round(x + Math.round((l + r) / 2 - 7.5) * c)}px, ${Math.round(y + (t - 17) * c)}px)`;
      page.querySelector(".route-emote").append(bubble);
      setTimeout(() => bubble.remove(), 1700);
      const said = page.querySelector("#encounter");
      if (said) said.textContent = "Shaymin looks happy to see you!";
      if (sfxOn) Object.assign(new Audio(`assets/cries/shaymin-${s.forme}.mp3`), { volume: CRY }).play().catch(() => {});
      morph(s, false);
    }
    new MutationObserver(() => {
      if (shay?.el.isConnected && shay.forme !== forme()) morph(shay, true);
    }).observe(root, { attributes: true, attributeFilter: ["class"] });

    function plantFlowers(field, front, spots, tints, rand, c, stray = 0.18) {
      // the sheet's rows: pink, purple, blue, yellow, then the red and green that only the Triforce uses. a spot can
      // carry its own colour, otherwise it's its row's with the odd stray
      for (const [fx, fy, own] of spots) {
        const k = own ?? (rand() < stray ? Math.floor(rand() * 3) : tints[Math.floor(fy / 12) % tints.length]);
        const [back, fore] = [field, front].map((layer) => {
          const f = document.createElement("span");
          f.className = "fl";
          Object.assign(f.style, { left: fx * c + "px", top: fy * c + "px" });
          f.style.setProperty("--k", k);
          return layer.appendChild(f);
        });
        ground(fore, front, fy + 14, c);
        twins.set(back, fore);
      }
    }
    function plantGrass(field, front, shape, c) {
      shape.forEach((row, ry) => [...row].forEach((cell, rx) => {
        if (cell !== "#") return;
        const [back, fore] = [field, front].map((layer) => {
          const t = document.createElement("span");
          t.className = "tuft" + (rx % 2 ? " r" : "");
          Object.assign(t.style, { left: rx * TUFT * c + "px", top: ry * 14 * c + "px" });
          return layer.appendChild(t);
        });
        ground(fore, front, ry * 14 + 15, c);
        twins.set(back, fore);
      }));
    }
    // where a plant meets the ground, in whole cells down the route, as its place in the depth sort. the box it's in
    // doesn't make its own stacking context, so this sorts against the walkers directly
    // the box can ride up and down the page later (see ride), so the ground line is kept and the sort redone from it
    const ground = (el, box, y, c) => { el.dataset.g = y; el.style.zIndex = Math.round(parseFloat(box.style.top) / c + y); };
    // a decoration is its own box on the grass layer with a twin in with the walkers, same spot and size
    function place(x, y, w, h, kind) {
      const field = document.createElement("div"), front = document.createElement("div");
      field.className = front.className = "decor " + kind;
      field.setAttribute("aria-hidden", "true");
      for (const el of [field, front]) Object.assign(el.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
      grassLayer.append(field);
      frontLayer.append(front);
      return [field, front];
    }
    const size = (spots, unit, down) => [Math.max(...spots.map(([x]) => x)) + unit, Math.max(...spots.map(([, y]) => y)) + down];

    function meadow(c, off, rand) {
      const card = page.querySelector(".project--nexus");
      if (!card || card.offsetParent === null) return [];
      const pr = page.getBoundingClientRect(), r = card.getBoundingClientRect(), t16 = 16 * c, W = page.clientWidth;
      const cardL = r.left - pr.left, cardR = r.right - pr.left, cardT = r.top - pr.top - off;
      const out = [];
      // Aerith's yellow flowers, the ones she sells in Midgar, with a row of pink running through
      for (const b of [{ side: "l", at: 0.15, cols: 5, rows: 6, tints: [3, 3, 0, 3, 3, 0] }, { side: "r", at: 0.5, cols: 4, rows: 4, tints: [3, 0, 3, 3] }]) {
        const room = b.side === "l" ? cardL - 2 * c : W - cardR - 2 * c;
        const cols = Math.min(b.cols, Math.floor((room - 8 * c) / t16));
        const y = Math.round((cardT + b.at * r.height) / c) * c;
        // it stops short of the card's bottom edge, so nothing spills down next to the More projects heading
        const rows = Math.min(b.rows, Math.floor(((cardT + r.height - 4 * c - y) / c - FLOWER) / 12) + 1);
        if (cols < 2 || rows < 2) continue;
        const spots = bed(cols, rows, true), [w, h] = size(spots, FLOWER, FLOWER).map((v) => v * c);
        if (spots.length < 3) continue;
        const x = Math.round((b.side === "l" ? (room - w) / 2 + c : cardR + 2 * c + (room - w) / 2) / c) * c;
        const [field, front] = place(x, y, w, h, "meadow");
        // just hers, no strays
        plantFlowers(field, front, spots, b.tints, rand, c, 0);
        out.push({ t: y - 4 * c, b: y + h + 4 * c, l: b.side === "l" ? 0 : x, r: b.side === "l" ? x + w : W });
      }
      // first choice is the empty corner under the links card, right above where Link chases the cucco. beside the
      // About card (Zelda's in its interests) if that corner's too tight
      const rect = (sel) => { const el = page.querySelector(sel), q = el?.getBoundingClientRect(); return q && q.width ? { l: q.left - pr.left, r: q.right - pr.left, t: q.top - pr.top - off, b: q.bottom - pr.top - off } : null; };
      const form = rect("#page .contact-grid > :first-child"), links = rect("#page .contact-grid > :last-child"), about = rect("#page .about-card");
      const spaces = [];
      if (form && links) spaces.push({ l: form.r + 2 * c, r: W - 2 * c, t: links.b + 6 * c, b: Math.max(form.b, links.b + 120 * c), lean: 0.2 });
      if (about) {
        const left = about.l >= W - about.r;
        spaces.push(left ? { l: 2 * c, r: about.l - 2 * c, t: about.t, b: about.b } : { l: about.r + 2 * c, r: W - 2 * c, t: about.t, b: about.b });
      }
      found: for (const sp of spaces) for (const tri of TRIFORCE) {
        const spots = tri.flatMap((xs, ry) => xs.map((u) => [u * 8, ry * 12, piece(tri, ry, u)]));
        const [w, h] = size(spots, FLOWER, FLOWER).map((v) => v * c);
        if (sp.r - sp.l < w + 4 * c || sp.b - sp.t < h) continue;
        const x = Math.round((sp.l + (sp.r - sp.l - w) / 2) / c) * c, y = Math.round((sp.t + (sp.b - sp.t - h) * (sp.lean ?? 0.5)) / c) * c;
        const [field, front] = place(x, y, w, h, "meadow triforce");
        plantFlowers(field, front, spots, [3], rand, c);
        shaymin(field, front, tri, c);
        out.push({ t: y - 6 * c, b: y + h + 6 * c, l: x - 4 * c, r: x + w + 4 * c });
        break found;
      }
      return out;
    }

    // the rest of the route: a bit of something every so often down both sides, flowers or grass or both together
    function decorate(c, W, top, bottom, blocks, rand) {
      // a pond keeps the air over it clear too, its Magikarp jumps about 50 cells up and nothing should be in the way
      const taken = [...grassLayer.children].map((p) => ({ l: p.offsetLeft - 4 * c, r: p.offsetLeft + p.offsetWidth + 4 * c,
        t: p.offsetTop - (p.matches(".pond") ? 54 : 4) * c, b: p.offsetTop + p.offsetHeight + 4 * c }));
      let lastPosy = -1;
      for (let y = top + 20 * c * rand(); y < bottom; y += 30 * c + rand() * 28 * c) {
        for (const left of rand() < 0.5 ? [true, false] : [false, true]) {
          if (rand() < 0.15) continue;
          const roll = rand();
          // a clump of a few flowers, a shape of tall grass, or grass with flowers growing along its edge
          let flowers = [], grass = null;
          if (roll < 0.4) {
            // never the same clump twice running
            let pick;
            do pick = Math.floor(rand() * POSIES.length); while (pick === lastPosy && POSIES.length > 1);
            lastPosy = pick;
            const shape = POSIES[pick], wide = Math.max(...shape.map((row) => row.length)), flip = rand() < 0.5;
            flowers = shape.flatMap((row, ry) => [...row.padEnd(wide, ".")].flatMap((ch, u) => ch === "#" ? [[(flip ? wide - 1 - u : u) * 8, ry * 12]] : []));
          } else grass = GRASS[Math.floor(rand() * GRASS.length)];
          if (roll > 0.75 && grass) {
            // flowers growing in with the grass, not parked off to the side of it: in the gaps of the shape where
            // there's grass beside them, or if it hasn't got any, a couple poking out along its front
            const wide = Math.max(...grass.map((r) => r.length));
            const at = (rx, ry) => grass[ry]?.[rx] === "#";
            const holes = grass.flatMap((row, ry) => [...row.padEnd(wide, ".")].flatMap((ch, rx) =>
              ch === "." && (at(rx - 1, ry) || at(rx + 1, ry) || at(rx, ry - 1) || at(rx, ry + 1)) ? [[rx * TUFT, ry * 14 + 2]] : []));
            const front = Array.from({ length: wide }, (_, rx) => [rx * TUFT + 4, grass.length * 14 - 6]).filter((_, rx) => at(rx, grass.length - 1));
            const pool = holes.length ? holes : front.filter((_, i) => i % 2 === Math.floor(rand() * 2));
            flowers = pool.filter(() => rand() < 0.75);
            if (!flowers.length && pool.length) flowers = [pool[Math.floor(rand() * pool.length)]];
          }
          if (!flowers.length && !grass) continue;
          const gw = grass ? Math.max(...grass.map((r) => r.length)) * TUFT : 0, gh = grass ? grass.length * 14 + 2 : 0;
          const [fw, fh] = flowers.length ? size(flowers, FLOWER, FLOWER) : [0, 0];
          const w = Math.max(gw, fw) * c, h = Math.max(gh, fh) * c;
          const py = Math.round(y / c) * c;
          let lo = W, hi = 0;
          for (const k of blocks) if (k.t < py + h && k.b > py) { lo = Math.min(lo, k.l); hi = Math.max(hi, k.r); }
          const [from, to] = left ? [c, (lo < W ? lo : W / 2) - 2 * c] : [(hi > 0 ? hi : W / 2) + 2 * c, W - c];
          if (to - from < w) continue;
          const px = Math.round((from + rand() * (to - from - w)) / c) * c;
          if (taken.some((o) => px < o.r && px + w > o.l && py < o.b && py + h > o.t)) continue;
          const [field, front] = place(px, py, w, h, grass ? "patch" : "meadow");
          if (grass) plantGrass(field, front, grass, c);
          const main = Math.floor(rand() * 3), other = (main + 1 + Math.floor(rand() * 2)) % 3;
          if (flowers.length) plantFlowers(field, front, flowers, rand() < 0.3 ? [main, other] : [main], rand, c);
          taken.push({ l: px - 4 * c, r: px + w + 4 * c, t: py - 4 * c, b: py + h + 4 * c });
        }
      }
    }
    // a pond that hangs off the bottom of the card beside it looks dropped there, so it comes up level with the card's
    // bottom edge, as long as that doesn't put it on top of something already planted
    function lift(y, h, x, w, c, off) {
      const pr = page.getBoundingClientRect();
      const cards = [...page.querySelectorAll(".project--feature, .project-row, .about-card, .contact-grid > *")].map((el) => {
        const r = el.getBoundingClientRect();
        return { t: r.top - pr.top - off, b: r.bottom - pr.top - off };
      });
      const card = cards.find((k) => k.t < y && k.b > y && k.b < y + h);
      if (!card) return y;
      const up = Math.round((card.b - h) / c) * c;
      const hit = [...grassLayer.children].some((p) => p.offsetTop < y && p.offsetTop + p.offsetHeight > up - 50 * c && p.offsetLeft < x + w && p.offsetLeft + p.offsetWidth > x);
      return hit ? y : up;
    }
    function dig(w, h, x, y, left, lo, hi) {
      const pond = document.createElement("button");
      pond.type = "button";
      pond.className = "pond";
      pond.setAttribute("aria-label", "Pond");
      if (left) pond.dataset.flip = "";
      Object.assign(pond.dataset, { lo, hi, w: Math.round(w / cellPx()), h: Math.round(h / cellPx()) });
      Object.assign(pond.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
      pond.innerHTML = '<span class="pond-art"></span><span class="ripple"></span><span class="karp-clip"><span class="karp"></span><img class="swim" alt=""></span><span class="sparkle"></span>';
      grassLayer.append(pond);
      cast(pond);
      inView.observe(pond);
    }
    // where in the water the Magikarp is, in cells: across the middle somewhere it fits, and in the lower half so it
    // has room to jump. the ripples while you watch come from there too
    const cast = (pond) => {
      const w = +pond.dataset.w, h = +pond.dataset.h;
      const sx = 20 + Math.floor(Math.random() * (w - 39)), sy = Math.round(h * 0.55 + Math.random() * (h * 0.45 - 12));
      Object.assign(pond.dataset, { sx, sy });
      pond.style.setProperty("--sx", sx);
      pond.style.setProperty("--sy", sy);
    };
    // the ripple's ten frames, played off its strip
    const ripple = (pond, c, ms) => pond.querySelector(".ripple").animate(
      [{ backgroundPositionX: "0px", visibility: "visible" }, { backgroundPositionX: -330 * c + "px", visibility: "visible" }],
      { duration: ms, easing: "steps(10)" }).finished;
    let replant = 0;
    const replantSoon = () => { clearTimeout(replant); replant = setTimeout(plant, 200); };
    // a phone's toolbar sliding in and out as you scroll resizes the window too, but only its height, and that moves
    // nothing the grass cares about
    let plantedW = innerWidth;
    window.addEventListener("resize", () => { if (innerWidth !== plantedW) { plantedW = innerWidth; replantSoon(); } });
    // a card changing height (the demo opening, mostly) doesn't replant. everything just rides along with whatever's
    // above it, so the grass, flowers and ponds stay put beside their cards instead of the whole route reshuffling.
    // it's all worked out from where things were when they were planted, never from the last frame, so a demo
    // opened and closed a hundred times still lands everything exactly back where it started
    const anchors = () => [...page.querySelectorAll(".sect, .project--feature, .project-row, .about-card, .contact-grid > *, .page-foot")];
    // by layout, not by what's on screen, since the sections rising in are still nudged down until they're reached
    const bottomOf = (el) => {
      let y = el.offsetHeight;
      for (let at = el; at && at !== page; at = at.offsetParent) y += at.offsetTop;
      return y - route.offsetTop;
    };
    let planted = [];
    page.addEventListener("planted", () => {
      planted = anchors().map((el) => [el, bottomOf(el)]).sort((p, q) => p[1] - q[1]);
      for (const el of [...grassLayer.children, ...frontLayer.querySelectorAll(":scope > .decor")]) el.dataset.y = parseFloat(el.style.top);
    });
    function ride() {
      if (!planted.length || document.readyState !== "complete") return replantSoon();
      const now = new Map(planted.map(([el, b]) => [el, bottomOf(el) - b]));
      // where something planted at y is now: moved as far as the bottom of the last thing above it
      const at = (y) => y + planted.reduce((d, [el, b]) => (b <= y ? now.get(el) : d), 0);
      const c = cellPx();
      for (const el of [...grassLayer.children, ...frontLayer.querySelectorAll(":scope > .decor, :scope > [data-up]")]) {
        if (!el.dataset.y) continue;
        el.style.top = at(+el.dataset.y) + "px";
        // a clump that moved but kept its old depth would draw over whoever's walking under it
        for (const k of el.querySelectorAll(":scope > [data-g]:not([data-up])")) ground(k, el, +k.dataset.g, c);
      }
      page.dispatchEvent(new CustomEvent("rode", { detail: at }));
    }
    const sizes = new ResizeObserver(ride);
    page.querySelectorAll(".sect").forEach((s) => sizes.observe(s));
    window.addEventListener("load", plant, { once: true });
    plant();

    const said = page.querySelector("#encounter");
    // something always comes out, but only two at a time, so mashing every patch at once just rustles the rest
    let out = 0, last = "";
    const title = (n) => n[0].toUpperCase() + n.slice(1);
    // the same burst, centred on a spot given in cells from the element's top left
    function sparkleAt(host, cx, cy, c, fast) {
      const el = host.querySelector(".sparkle"), fw = 35.5 * c;
      el.style.left = cx * c - fw / 2 + "px";
      el.style.top = cy * c - 34.5 * c / 2 + "px";
      burst(el, fw, fast);
    }
    function sparkle(patch, tuft, w, h, c, fast) {
      const el = patch.querySelector(".sparkle"), fw = 35.5 * c, feet = patch.dataset.row === "back" ? 5 : 19;
      // centred on the sprite, which stands with its feet 5 cells into its tuft
      el.style.left = (tuft - Math.floor(w / 2) + w / 2) * c - fw / 2 + "px";
      el.style.top = (feet - h / 2) * c - 34.5 * c / 2 + "px";
      burst(el, fw, fast);
    }
    function burst(el, fw, fast) {
      if (sfxOn) Object.assign(new Audio("assets/audio/shiny.mp3"), { volume: 0.35 }).play().catch(() => {});
      // reduced motion gets one still frame from the middle of the burst for as long as the sprite's up
      if (fast) { el.style.backgroundPosition = -17 * fw + "px 0"; el.style.visibility = "visible"; return; }
      const total = SPARKLE.reduce((a, b) => a + b);
      let at = 0;
      const frames = SPARKLE.map((d, k) => {
        const f = { backgroundPosition: -k * fw + "px 0", visibility: "visible", offset: at / total, easing: "step-end" };
        at += d;
        return f;
      });
      frames.push({ ...frames.at(-1), offset: 1 });
      el.animate(frames, { duration: total * 1000 / 60 });
    }

    // a flower you click hops, a couple of cells up and back down in whole steps
    // the front copy has to move with it, it's the same plant
    const twin = (el) => twins.get(el);
    grassLayer.addEventListener("click", (e) => {
      const f = e.target.closest(".decor .fl, .decor .tuft");
      if (!f || f.getAnimations().length || f.dataset.busy) return;
      const c = cellPx(), both = [f, twin(f)].filter(Boolean);
      // the grass out along the route is tall grass too, so it turns something up like a patch does
      if (f.matches(".tuft")) return out < 2 ? tuftEncounter(f, both, c) : rustle(both, c, calm() ? 0 : 520);
      both.forEach((el) => el.animate([0, -2, -3, -2, 0].map((k) => ({ transform: `translateY(${k * c}px)` })), { duration: calm() ? 0 : 320, easing: "steps(4)" }));
    });
    // the grass layer sits under the walkers and the plants' front pieces, so for as long as something's out the patch
    // or pond moves up over all of them. its own grass still covers it, that's inside the patch. a marker holds its
    // place, and if a replant cleared the marker out the patch it belonged to is gone too
    const UP = 100000;
    function bringUp(patch) {
      const mark = document.createComment(""), focused = document.activeElement === patch;
      patch.replaceWith(mark);
      Object.assign(patch.style, { zIndex: UP });
      patch.dataset.up = "";
      frontLayer.append(patch);
      if (focused) patch.focus({ preventScroll: true });
      return () => {
        const focused = document.activeElement === patch;
        patch.style.zIndex = "";
        delete patch.dataset.up;
        if (!mark.isConnected) return patch.remove();
        mark.replaceWith(patch);
        if (focused) patch.focus({ preventScroll: true });
      };
    }
    grassLayer.addEventListener("click", async (e) => {
      const patch = e.target.closest(".tallgrass, .pond");
      if (!patch || patch.dataset.busy) return;
      patch.dataset.busy = "1";
      const room = out < 2;
      if (room) out++;
      const back = room && bringUp(patch);
      try { await (patch.matches(".pond") ? fish(patch, room, e) : encounter(patch, room, e)); } finally { back?.(); if (room) out--; delete patch.dataset.busy; }
    });

    // mostly it's a Magikarp, which flops up out of the water twice, Splash and all, and drops back in. the rest of
    // the time it's one of a few other water types that just surfaces, bobs and ducks back under
    // uncommon, not rare. nobody stays on a portfolio long enough to grind for one, so about one in five gets to see it
    const SHINY = 1 / 5;
    const KARP = 19;
    // with a fractional cell size the clip's edge lands between pixels, so "just under it" can still leave the top
    // row of the sprite peeking out as a thin dark line. two more pixels down, and hidden outright while it's resting
    const GONE = "calc(100% + 2px)";
    const SWIMMERS = ["psyduck", "poliwag", "horsea", "goldeen", "staryu", "marill", "wooper"];
    let lastSwimmer = "";
    async function fish(pond, room, e) {
      const c = cellPx(), fast = calm();
      // he comes up where you clicked, kept inside the water with room for his width. from the keyboard it's the spot
      // the last ripple came from
      if (e.detail) {
        const r = pond.getBoundingClientRect(), w = +pond.dataset.w, h = +pond.dataset.h;
        const clamp = (v, a, b) => Math.min(b, Math.max(a, Math.round(v)));
        const sx = clamp((e.clientX - r.left) / c, 20, w - 20), sy = clamp((e.clientY - r.top) / c, 14, h - 12);
        Object.assign(pond.dataset, { sx, sy });
        pond.style.setProperty("--sx", sx);
        pond.style.setProperty("--sy", sy);
      }
      if (!room) return ripple(pond, c, fast ? 0 : 600);
      const shiny = Math.random() < SHINY;
      if (Math.random() >= 0.55) {
        let name;
        do name = SWIMMERS[Math.floor(Math.random() * SWIMMERS.length)]; while (name === lastSwimmer);
        lastSwimmer = name;
        await surface(pond, name, shiny, c, fast);
        pond.querySelector(".sparkle").style.visibility = "";
        return cast(pond);
      }
      const karp = pond.querySelector(".karp");
      karp.classList.toggle("shiny", shiny);
      const sprite = new Image();
      sprite.src = `assets/mons/magikarp${shiny ? "-shiny" : ""}.png`;
      await Promise.all([ripple(pond, c, fast ? 0 : 600), sprite.decode().catch(() => {})]);
      if (!pond.isConnected) return;
      said.textContent = `A wild ${shiny ? "shiny " : ""}Magikarp appeared! It used Splash!`;
      if (sfxOn) Object.assign(new Audio("assets/cries/magikarp.mp3"), { volume: CRY }).play().catch(() => {});
      const flip = "flip" in pond.dataset ? -1 : 1;
      const at = (y) => ({ transform: `translateY(${y}) scaleX(${flip})` });
      // it flops the whole time it's out, the sheet's idle loop at about the game's speed
      karp.style.visibility = "visible";
      const flop = fast ? null : karp.animate([{ backgroundPositionX: "0px" }, { backgroundPositionX: -KARP * 23.5 * c + "px" }], { duration: KARP * 55, easing: `steps(${KARP})`, iterations: Infinity });
      if (fast) {
        karp.style.transform = at("0px").transform;
        if (shiny) sparkleAt(pond, +pond.dataset.sx, +pond.dataset.sy - 16, c, true);
        await new Promise((r) => setTimeout(r, 1800));
        karp.style.transform = "";
      } else {
        // slow enough to actually see who it is: a rise, a moment of hang time at the top, then the drop
        for (const [up, ms] of [[22, 1500], [12, 1100]]) {
          const top = at(-up * c + "px");
          const hop = karp.animate([
            { ...at(GONE), easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" },
            { ...top, offset: 0.42, easing: "linear" },
            { ...top, offset: 0.56, easing: "cubic-bezier(0.55, 0, 0.8, 0.4)" },
            at(GONE)], { duration: ms });
          if (shiny && up === 22) wait(ms * 0.4).then(() => sparkleAt(pond, +pond.dataset.sx, +pond.dataset.sy - 16 - up, c, false));
          await hop.finished;
          await ripple(pond, c, 700);
        }
      }
      flop?.cancel();
      karp.style.visibility = "";
      pond.querySelector(".sparkle").style.visibility = "";
      cast(pond);
    }

    async function surface(pond, name, shiny, c, fast) {
      const swim = pond.querySelector(".swim");
      swim.src = `assets/mons/${name}${shiny ? "-shiny" : ""}.png`;
      await Promise.all([ripple(pond, c, fast ? 0 : 600), swim.decode().catch(() => {})]);
      if (!pond.isConnected) return;
      const w = swim.naturalWidth, h = swim.naturalHeight;
      // the clip starts 30 cells left of the spot, and whole cells keep it on the grid
      Object.assign(swim.style, { width: w * c + "px", height: h * c + "px", left: (30 - Math.floor(w / 2)) * c + "px" });
      said.textContent = `A wild ${shiny ? "shiny " : ""}${title(name)} appeared!`;
      if (sfxOn) Object.assign(new Audio(`assets/cries/${name}.mp3`), { volume: CRY }).play().catch(() => {});
      const flip = "flip" in pond.dataset ? -1 : 1;
      // it sits with its bottom three cells under the water, like it's swimming there
      const at = (y) => ({ transform: `translateY(${y}) scaleX(${flip})` });
      const low = 3 * c + "px", high = c + "px";
      swim.style.visibility = "visible";
      await swim.animate([at(GONE), at(low)], { duration: fast ? 0 : 420, easing: "steps(6)", fill: "forwards" }).finished;
      if (shiny) sparkleAt(pond, +pond.dataset.sx, +pond.dataset.sy + 3 - h / 2, c, fast);
      if (!fast) await swim.animate([at(low), at(high), at(low), at(high), at(low)], { duration: 1000, easing: "steps(8)" }).finished;
      await new Promise((r) => setTimeout(r, 1400));
      ripple(pond, c, fast ? 0 : 700);
      await swim.animate([at(low), at(GONE)], { duration: fast ? 0 : 380, easing: "steps(6)", fill: "forwards" }).finished;
      swim.style.visibility = "";
    }

    async function encounter(patch, room, e) {
      const c = cellPx(), fast = calm();
      // a click picks its own tuft: the rustling one gives up what was hiding there, any other one turns up something
      // new right where you clicked. from the keyboard it's the rustling one
      if (e?.detail && room) {
        const r = patch.getBoundingClientRect();
        patch.dataset.tuft = (e.clientX - r.left) / c < 16 ? 8 : 24;
        patch.dataset.row = (e.clientY - r.top) / c < 15 ? "back" : "front";
      }
      const rows = room ? tuftOf(patch) : patch.querySelectorAll(".row"), mon = patch.querySelector(".mon");
      // never the same one twice running, and one in twelve is shiny
      let name = null;
      if (room) {
        do name = MONS[Math.floor(Math.random() * MONS.length)]; while (name === last);
        last = name;
      }
      const shiny = !!name && Math.random() < SHINY;
      let ready = null;
      if (name) { mon.src = `assets/mons/${name}${shiny ? "-shiny" : ""}.png`; ready = mon.decode().catch(() => {}); }
      // the rustle moves in whole cells, like the game's
      await rustle(rows, c, fast ? 0 : 480);
      if (!name) return;
      await ready;
      // a resize can replant mid rustle, and then this patch is gone
      if (!patch.isConnected) return;
      const w = mon.naturalWidth;
      mon.style.width = w * c + "px";
      mon.style.height = mon.naturalHeight * c + "px";
      // it comes out of that tuft, unless it can't fit there and the one beside it can
      let tuft = +patch.dataset.tuft;
      if (!fits(patch, tuft, w) && fits(patch, 32 - tuft, w)) tuft = 32 - tuft;
      patch.style.setProperty("--tuft", tuft);
      // whole cells from the clip's edge (it starts 20 cells out), so odd widths stay on the grid instead of centring on half a cell
      mon.style.left = (20 + tuft - Math.floor(w / 2)) * c + "px";
      said.textContent = `A wild ${shiny ? "shiny " : ""}${title(name)} appeared!`;
      if (sfxOn) Object.assign(new Audio(`assets/cries/${name}.mp3`), { volume: CRY }).play().catch(() => {});
      const flip = "flip" in patch.dataset ? -1 : 1;
      const at = (y) => ({ transform: `translateY(${y}) scaleX(${flip})` });
      const hop = -2 * c + "px";
      mon.style.visibility = "visible";
      await mon.animate([at(GONE), at("0px")], { duration: fast ? 0 : 360, easing: "steps(6)", fill: "forwards" }).finished;
      if (!fast) await mon.animate([at("0px"), at(hop), at("0px"), at(hop), at("0px")], { duration: 520, easing: "steps(8)" }).finished;
      if (shiny) sparkle(patch, tuft, w, mon.naturalHeight, c, fast);
      // not wait(): with reduced motion it still pops up, it just doesn't move, so it has to stay up long enough to see
      await new Promise((r) => setTimeout(r, 1500));
      patch.querySelector(".sparkle").style.visibility = "";
      await mon.animate([at("0px"), at(GONE)], { duration: fast ? 0 : 320, easing: "steps(6)", fill: "forwards" }).finished;
      mon.style.visibility = "";
      // and the next one hides somewhere new
      hide(patch);
    }

    // an encounter out of one of the route's grass tufts. same pick, rustle, hop and cry as a patch, standing in the
    // gap behind the tuft you clicked with its feet 5 cells into it, so that tuft and anything in front covers them
    // a tuft by a card has less room than a patch, which is only ever planted where the widest sprite fits. this is
    // how far across (in cells) it has to stand to clear the cards, still somewhere along its own row of grass, or
    // null if it can't
    const CARDS = ":is(.project--feature, .project-row, .pixel-card, .sect-bar, .list-head, .see-more, .contact-links, .to-desktop)";
    function clearOf(box, tuft, w, h, c) {
      const b = box.getBoundingClientRect(), tx = parseFloat(tuft.style.left) / c, ty = parseFloat(tuft.style.top) / c;
      const top = b.top + (ty + 5 - h) * c, bottom = b.top + (ty + 5) * c, mid = tx + 8;
      const row = [...box.querySelectorAll(":scope > .tuft")].filter((t) => t.style.top === tuft.style.top).map((t) => parseFloat(t.style.left) / c);
      let lo = -Infinity, hi = Infinity;
      for (const el of page.querySelectorAll(CARDS)) {
        const r = el.getBoundingClientRect();
        if (!r.width || r.bottom <= top || r.top >= bottom) continue;
        const l = (r.left - b.left) / c, rr = (r.right - b.left) / c;
        if (rr <= mid) lo = Math.max(lo, rr); else if (l >= mid) hi = Math.min(hi, l); else return null;
      }
      const from = Math.max(lo + w / 2 + 1, Math.min(...row) + 4), to = Math.min(hi - w / 2 - 1, Math.max(...row) + 12);
      return from > to ? null : Math.round(Math.min(Math.max(mid, from), to) - mid);
    }
    async function tuftEncounter(tuft, both, c) {
      out++;
      // one at a time out of any one tuft, or a double click had two stood on top of each other
      tuft.dataset.busy = "1";
      const box = tuft.parentElement, fast = calm();
      let name, row = [];
      const shiny = Math.random() < SHINY;
      const clip = document.createElement("span"), mon = document.createElement("img"), spark = document.createElement("span");
      clip.className = "peek";
      spark.className = "sparkle";
      mon.alt = "";
      const pick = () => {
        do name = MONS[Math.floor(Math.random() * MONS.length)]; while (name === last);
        mon.src = `assets/mons/${name}${shiny ? "-shiny" : ""}.png`;
        return mon.decode().catch(() => {});
      };
      const ready = pick();
      try {
        await rustle(both, c, fast ? 0 : 480);
        await ready;
        if (!box.isConnected) return;
        // too wide to clear the card next to it even sidestepping, so something else comes out instead
        let dx = clearOf(box, tuft, mon.naturalWidth, mon.naturalHeight, c);
        for (let tries = 0; dx === null && tries < 8; tries++) {
          await pick();
          dx = clearOf(box, tuft, mon.naturalWidth, mon.naturalHeight, c);
        }
        dx ??= 0;
        last = name;
        const w = mon.naturalWidth, h = mon.naturalHeight;
        const tx = Math.round(parseFloat(tuft.style.left) / c) + dx, ty = Math.round(parseFloat(tuft.style.top) / c);
        // the clip runs 20 cells past the box both ways so a wide one never gets its sides cut, and ends at its feet
        Object.assign(clip.style, { left: -20 * c + "px", right: -20 * c + "px", top: (ty + 5 - 48) * c + "px", height: 48 * c + "px" });
        Object.assign(mon.style, { width: w * c + "px", height: h * c + "px", left: (20 + tx + 8 - Math.floor(w / 2)) * c + "px" });
        clip.append(mon);
        // whatever comes out of the grass is on top of everything but the grass it came out of. down in the grass layer
        // every plant further up the route drew over its head. its row draws in full on top so its feet stay buried
        const fore = twin(tuft), front = fore?.parentElement ?? box;
        clip.style.zIndex = UP;
        if (fore) {
          row = [...front.querySelectorAll(":scope > .tuft")].filter((t) => t.style.top === fore.style.top);
          for (const t of row) Object.assign(t.style, { clipPath: "none", zIndex: UP + 1 }), t.dataset.up = "";
        }
        front.insertBefore(clip, fore ?? tuft);
        spark.style.zIndex = UP + 2;
        front.append(spark);
        said.textContent = `A wild ${shiny ? "shiny " : ""}${title(name)} appeared!`;
        if (sfxOn) Object.assign(new Audio(`assets/cries/${name}.mp3`), { volume: CRY }).play().catch(() => {});
        // the sprites face left, so on the left half of the route they turn round to face the page
        const r = box.getBoundingClientRect(), flip = r.left + r.width / 2 < page.clientWidth / 2 ? -1 : 1;
        const at = (y) => ({ transform: `translateY(${y}) scaleX(${flip})` });
        const hop = -2 * c + "px";
        mon.style.visibility = "visible";
        await mon.animate([at(GONE), at("0px")], { duration: fast ? 0 : 360, easing: "steps(6)", fill: "forwards" }).finished;
        if (!fast) await mon.animate([at("0px"), at(hop), at("0px"), at(hop), at("0px")], { duration: 520, easing: "steps(8)" }).finished;
        if (shiny) sparkleAt(spark.parentElement, tx + 8 - Math.floor(w / 2) + w / 2, ty + 5 - h / 2, c, fast);
        await new Promise((res) => setTimeout(res, 1500));
        await mon.animate([at("0px"), at(GONE)], { duration: fast ? 0 : 320, easing: "steps(6)", fill: "forwards" }).finished;
      } finally {
        clip.remove();
        spark.remove();
        for (const t of row) {
          t.style.clipPath = "";
          delete t.dataset.up;
          ground(t, t.parentElement, +t.dataset.g, cellPx());
        }
        delete tuft.dataset.busy;
        out--;
      }
    }

    // a few Pokémon wander the open ground between and beside the cards, each on a path of its own so they never walk
    // into each other or the grass. click one and it stops, turns to you, does the happy face from HGSS and cries, then
    // carries on. the sheets are HGSS overworlds: 32 cell frames, feet on row 28, and this is how tall each one stands
    // in cells, so a narrow gap only gets something short enough to fit
    const walkLayer = page.querySelector(".route-walk"), emoteLayer = page.querySelector(".route-emote");
    const HEIGHT = { magikarp: 21, pikachu: 18, eevee: 16, psyduck: 18, chikorita: 18, cyndaquil: 19, totodile: 17,
      togepi: 16, marill: 14, wooper: 14, mudkip: 16, piplup: 16 };
    const LEGENDS = { mew: 26, celebi: 19, jirachi: 19, suicune: 28 };
    // where the middle of each one's head is, in cells across its 32 cell frame, facing you. the sheets aren't drawn
    // dead centre (most sit a cell or two left), so the bubble's tail goes off this and not the frame
    // the round shadow on the ground under each one, like the DS games: left edge, width and the row the feet are on,
    // in cells of its 32 cell frame, facing up, down, left and right. measured off the sheets, so it sits under the
    // body and not the tail
    const SHADOW = {"celebi":[[12,10,28],[10,10,28],[10,12,28],[10,12,28]],"chikorita":[[9,12,28],[9,12,28],[8,14,28],[8,14,28]],
      "cyndaquil":[[9,12,28],[9,12,28],[6,16,28],[8,16,28]],"eevee":[[9,12,28],[9,12,28],[10,14,28],[6,14,28]],
      "jirachi":[[6,16,26],[6,16,26],[12,12,27],[6,12,27]],"magikarp":[[5,16,27],[7,14,27],[7,16,27],[7,16,27]],
      "marill":[[4,18,29],[8,18,29],[9,18,29],[3,18,29]],"mew":[[9,10,26],[9,10,26],[7,12,26],[9,12,26]],
      "mudkip":[[9,12,28],[9,12,28],[10,14,28],[6,14,28]],"pikachu":[[9,12,28],[9,12,28],[10,12,28],[8,12,28]],
      "piplup":[[9,12,28],[9,12,28],[10,10,28],[10,10,28]],"psyduck":[[9,12,28],[9,12,28],[10,10,28],[10,10,28]],
      "suicune":[[4,20,27],[4,20,27],[6,20,27],[0,20,27]],"togepi":[[9,12,28],[9,12,28],[9,12,28],[9,12,28]],
      "totodile":[[9,12,28],[9,12,28],[10,12,28],[8,12,28]],"wooper":[[8,12,28],[10,12,28],[9,12,28],[9,12,28]]};
    const FACING = ["up", "down", "left", "right"];
    const HEAD = { magikarp: 17, pikachu: 15, eevee: 14.5, psyduck: 14.5, chikorita: 16.5, cyndaquil: 15, totodile: 15,
      togepi: 15, marill: 17, wooper: 15, mudkip: 14.5, piplup: 14.5, mew: 14, celebi: 15, jirachi: 14.5, suicune: 13.5 };
    Object.assign(HEIGHT, LEGENDS);
    // the lineup they get handed paths in, set once a visit so a resize doesn't swap everyone out. Magikarp's always
    // first, and about one visit in six a legendary's wandering about too
    const lineup = ["magikarp", ...Object.keys(HEIGHT).filter((n) => n !== "magikarp" && !(n in LEGENDS)).sort(() => Math.random() - 0.5)];
    if (Math.random() < 1 / 6) {
      const names = Object.keys(LEGENDS);
      lineup.splice(1 + Math.floor(Math.random() * 3), 0, names[Math.floor(Math.random() * names.length)]);
    }
    // where each view's frames start on the sheet, column and row
    const FACE = { up: [0, 0], down: [0, 2], left: [1, 0], right: [1, 2] };
    const STROLL = 14;
    const crowd = new WeakMap(), awake = new Set();

    // what's left of lo..hi once each span in cuts is taken out of it
    const free = (lo, hi, cuts) => cuts.reduce((runs, [a, b]) => runs.flatMap(([x, y]) =>
      b <= x || a >= y ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, b), y]].filter(([p, q]) => q > p)), [[lo, hi]]);

    // a path is a straight run its feet stay on: across a gap between two cards, or up and down the empty side of one.
    // every spot of it has to keep the whole frame clear of the cards, the grass (and the room over it something pops
    // up into) and the ponds (and the Magikarp's jump). then the longest ones that don't cross win, five at most
    function paths() {
      const c = cellPx(), W = page.clientWidth, off = route.offsetTop;
      const box = (el, top, up, pad) => ({ l: el.offsetLeft - pad, r: el.offsetLeft + el.offsetWidth + pad, t: top - up, b: top + el.offsetHeight + pad });
      const cards = [...page.querySelectorAll(".sect")].map((s) => box(s, s.offsetTop - off, 2 * c, 2 * c)).sort((a, b) => a.t - b.t);
      if (!cards.length) return [];
      // flower beds aren't in the way, they walk right over them like in Floaroma. the Triforce is, that's Shaymin's
      const spots = [...grassLayer.children].filter((p) => !p.matches(".decor:not(.triforce)")).map((p) => box(p, p.offsetTop, (p.matches(".pond") ? 52 : 14) * c, 2 * c));
      const floor = foot.offsetTop - off - 4 * c, half = 16 * c, found = [];
      [...cards, { t: floor }].forEach((next, i, all) => {
        if (!i) return;
        const ceil = all[i - 1].b, feet = next.t - c, room = Math.floor((feet - ceil) / c);
        if (room < 14) return;
        const cuts = spots.filter((s) => s.t < feet && s.b > ceil).map((s) => [s.l - half, s.r + half]);
        for (const [a, b] of free(half, W - half, cuts)) found.push({ across: true, at: feet, a, b, room, t: ceil, bt: feet, l: a - half, r: b + half });
      });
      // the column the Triforce sits in is Shaymin's, nobody walks up and down it. whoever'd go there takes the
      // open ground on the other side of the section instead
      const tri = grassLayer.querySelector(".triforce");
      const shaymins = tri ? { l: tri.offsetLeft - half, r: tri.offsetLeft + tri.offsetWidth + half } : null;
      for (const s of cards) for (const [gl, gr] of [[0, s.l], [s.r, W]]) {
        if (gr - gl < 36 * c) continue;
        const x = Math.round((gl + gr) / 2 / c) * c;
        if (shaymins && x > shaymins.l && x < shaymins.r) continue;
        const cuts = [...cards, ...spots].filter((o) => o.l < x + half && o.r > x - half).map((o) => [o.t, o.b + 29 * c]);
        const run = free(cards[0].t + 29 * c, floor, cuts).filter(([a, b]) => b - a >= 40 * c && a < s.b && b > s.t)
          .sort(([a, b], [p, q]) => q - p - (b - a))[0];
        if (run) found.push({ across: false, at: x, a: run[0], b: run[1], room: 99, t: run[0] - 29 * c, bt: run[1], l: x - half, r: x + half });
      }
      const kept = [];
      for (const p of found.sort((p, q) => q.b - q.a - (p.b - p.a))) {
        if (kept.length < 7 && !kept.some((k) => p.l < k.r && p.r > k.l && p.t < k.bt && p.bt > k.t)) kept.push(p);
      }
      return kept;
    }

    function stand(w) {
      const c = cellPx(), p = Math.round(w.pos / c) * c;
      const [x, y] = w.path.across ? [p, w.path.at] : [w.path.at, p];
      const [col, row] = FACE[w.dir], drawn = `${x} ${y} ${col} ${row + w.step}`;
      // it only moves in whole cells, so most frames there's nothing to change
      if (drawn === w.drawn) return;
      w.drawn = drawn;
      w.x = x - 16 * c; w.y = y - 29 * c;
      w.el.style.transform = `translate(${w.x}px, ${w.y}px)`;
      // feet are the bottom of the frame less 3 cells, the same ground line the plants sort on
      w.el.style.zIndex = Math.round(y / c);
      w.body.style.backgroundPosition = `${col * 100}% ${(row + w.step) / 3 * 100}%`;
      const [sl, sw, sy] = SHADOW[w.name]?.[FACING.indexOf(w.dir)] ?? [9, 12, 28];
      w.shadow.style.setProperty("--sl", sl); w.shadow.style.setProperty("--sw", sw); w.shadow.style.setProperty("--sy", sy);
    }
    // just over its head, a cell to the right of centre like the game's
    const bubbleOver = (w) => {
      const c = cellPx();
      // the tail's the bubble's 8th column, so that column goes over the head, snapped to a whole cell
      w.bubble.style.transform = `translate(${w.x + Math.round((HEAD[w.name] ?? 16) - 7.5) * c}px, ${w.y + (29 - HEIGHT[w.name] - 17) * c}px)`;
    };

    function wander(w) {
      // somewhere at least 20 cells off, picked out of what's left either side of it so it's one roll, no retrying
      const { a, b } = w.path, gap = 20 * cellPx();
      const left = Math.max(0, w.pos - gap - a), right = Math.max(0, b - w.pos - gap), roll = Math.random() * (left + right);
      const to = left + right ? (roll < left ? a + roll : w.pos + gap + roll - left) : a + Math.random() * (b - a);
      Object.assign(w, { to, mode: "walk", walked: 0, dir: w.path.across ? (to > w.pos ? "right" : "left") : (to > w.pos ? "down" : "up") });
    }
    // a stop is a second or a few, and a lot of the time it turns to face you
    function rest(w, now, ms = 1200 + Math.random() * 3000) {
      Object.assign(w, { mode: "rest", step: 0, until: now + ms });
      if (Math.random() < 0.4) w.dir = "down";
    }

    let ticking = false, then = 0;
    function wake() {
      if (ticking || !awake.size || calm() || document.hidden) return;
      ticking = true;
      then = performance.now();
      requestAnimationFrame(tick);
    }
    function tick(now) {
      if (!awake.size || calm() || document.hidden) return void (ticking = false);
      const c = cellPx(), dt = Math.min(0.1, (now - then) / 1000);
      then = now;
      for (const w of awake) {
        if (w.mode === "rest" && now >= w.until) wander(w);
        if (w.mode !== "walk") continue;
        const move = Math.min(STROLL * c * dt, Math.abs(w.to - w.pos));
        w.pos += Math.sign(w.to - w.pos) * move;
        // a step every 6 cells, so its feet keep up with how far it's going
        if ((w.walked += move) >= 6 * c) { w.walked -= 6 * c; w.step ^= 1; }
        if (w.pos === w.to) rest(w, now);
        stand(w);
      }
      requestAnimationFrame(tick);
    }
    const watching = new IntersectionObserver((list) => {
      list.forEach((e) => awake[e.isIntersecting ? "add" : "delete"](crowd.get(e.target)));
      wake();
    }, { rootMargin: "200px 0px" });
    document.addEventListener("visibilitychange", wake);

    function spread() {
      const walkers = () => [...walkLayer.querySelectorAll(":scope > .walker")];
      const had = walkers().indexOf(document.activeElement);
      watching.disconnect();
      awake.clear();
      walkers().forEach((w) => w.remove());
      emoteLayer.textContent = "";
      const used = new Set(), now = performance.now();
      for (const path of paths()) {
        const name = lineup.find((n) => !used.has(n) && HEIGHT[n] <= path.room);
        if (!name) continue;
        used.add(name);
        const el = document.createElement("button");
        el.type = "button";
        el.className = "walker";
        el.setAttribute("aria-label", title(name));
        el.innerHTML = '<span class="shadow"></span><span class="body"></span>';
        const body = el.querySelector(".body"), shadow = el.firstChild, bubble = document.createElement("span");
        body.style.backgroundImage = `url("assets/walkers/${name}.png")`;
        bubble.className = "emote";
        const w = { el, body, shadow, bubble, path, name, pos: path.a + Math.random() * (path.b - path.a), dir: path.across ? "right" : "down", step: 0 };
        rest(w, now, Math.random() * 3000);
        crowd.set(el, w);
        walkLayer.append(el);
        emoteLayer.append(bubble);
        stand(w);
        watching.observe(el);
      }
      if (had >= 0) walkers()[Math.min(had, walkers().length - 1)]?.focus({ preventScroll: true });
    }
    page.addEventListener("planted", spread);
    // a card above grew or shrank: everyone keeps walking, just that much further down (or up) the page
    page.addEventListener("rode", (e) => {
      for (const el of walkLayer.querySelectorAll(":scope > .walker")) {
        const w = crowd.get(el), p = w.path, moved = p.moved ?? 0, home = (p.across ? p.at : p.a) - moved;
        const d = e.detail(home) - home - moved;
        if (!d) continue;
        p.moved = moved + d;
        if (p.across) p.at += d; else { p.a += d; p.b += d; w.pos += d; if (w.to != null) w.to += d; }
        p.t += d; p.bt += d;
        w.drawn = "";
        stand(w);
      }
    });
    spread();

    walkLayer.addEventListener("click", (e) => {
      const w = crowd.get(e.target.closest(".walker"));
      if (!w || w.mode === "happy") return;
      Object.assign(w, { mode: "happy", dir: "down", step: 0 });
      stand(w);
      w.bubble.classList.add("on");
      bubbleOver(w);
      said.textContent = `${title(w.name)} looks happy to see you!`;
      if (sfxOn) Object.assign(new Audio(`assets/cries/${w.name}.mp3`), { volume: CRY }).play().catch(() => {});
      setTimeout(() => {
        w.bubble.classList.remove("on");
        if (w.mode === "happy") rest(w, performance.now(), 600);
      }, 1700);
    });

    let footUp = false;
    // scrolling down here before the background loading's got to Link and the cucco fetches their sheets right away
    new IntersectionObserver((list) => {
      footUp = list[list.length - 1].isIntersecting;
      if (footUp) Promise.all(sheets.map(got)).then(() => foot.querySelector(".chase-layer")?.classList.add("ready"));
    }, { rootMargin: "400px 0px" }).observe(foot);
    // down here they've got the bottom of the route to themselves, kept clear of the fence and the sign. each run is
    // one of a handful of routes: in along the grass above the fence and down through the gap where the dirt path
    // runs, straight across above the fence either way, up the path and off along the top, or in under the fence on
    // the right and up through the gap. a run starts and ends off screen, and the next one is jumped to from there,
    // so they never turn round on each other in sight. all in cells of the end piece (the path and the fence gap are
    // its columns 132 to 158, the fence is rows 7 to 28, the sign's off to the left under it)
    const end = page.querySelector(".route-end");
    const order = [];
    chase(foot, () => footUp, (off, behind, u) => {
      const lay = foot.querySelector(".chase-layer").getBoundingClientRect(), art = end.getBoundingClientRect();
      const c = cellPx(), ex = parseFloat(page.style.getPropertyValue("--ex")) || 0;
      const x = (cell) => art.left - lay.left + ex + cell * c, y = (row) => art.top - lay.top + row * c;
      const top = y(3), lane = y(58), track = x(145);
      // past the bottom far enough that Link's head is gone too, and past the edges far enough that he is
      // (they come in from just past an edge, and leave by Link's own length further out)
      const under = art.bottom - lay.top + 34 * u, left = -off - behind, right = lay.width + off + behind;
      const fromLeft = -off, fromRight = lay.width + off;
      const runs = [
        [[fromLeft, top], [track, top], [track, lane], [right, lane], [track, lane], [track, under]],
        [[fromLeft, top], [right, top]],
        [[fromRight, top], [left, top]],
        [[track, under], [track, top], [left, top]],
        [[fromRight, lane], [track, lane], [track, top], [right, top]],
      ];
      // a shuffled order for the visit, kept across resizes, never the same route twice running
      if (!order.length) {
        for (let k = 0; k < 12; k++) {
          let r;
          do r = Math.floor(Math.random() * runs.length); while (r === order[k - 1]);
          order.push(r);
        }
      }
      const pts = order.flatMap((r) => runs[r].map((p, i) => (i ? p : [...p, true])));
      return { loop: true, pts };
    });

  }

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
    // the dancing gif is 340KB, so it's only fetched once someone heads for him
    const warmDance = () => { new Image().src = dance; };
    ["pointerenter", "focus", "touchstart"].forEach((ev) => buddy.addEventListener(ev, warmDance, { once: true, passive: true }));

    buddy.addEventListener("click", () => {
      const isPlaying = !buddyAudio.paused;
      // only claims to be playing once it actually is, a blocked play() leaves it saying off
      if (isPlaying) { buddyAudio.pause(); buddyAudio.currentTime = 0; groove(false); buddy.setAttribute("aria-pressed", "false"); }
      else buddyAudio.play().then(() => { groove(true); buddy.setAttribute("aria-pressed", "true"); }).catch(() => {});
    });
  }
})();
