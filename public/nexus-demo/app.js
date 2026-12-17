// a UI-only Nexus Sorter, same idea as ArmyOfOne's demo. nothing here talks to Maya: the scene is a fake Outliner,
// and the plan for it came out of the real CategorizationEngine (scene.js). what this file copies from the tool is
// the behavior, so the rules below follow main_window.py and batch_processor.py, message text included
(() => {
  const $ = (id) => document.getElementById(id);
  const maya = $("maya"), olTree = $("olTree"), rowsEl = $("nxRows"), nxTree = $("nxTree"), menu = $("destMenu"), tip = $("tip");

  // one fixed 1280x720 screen, scaled to whatever box the demo's in
  const fit = () => {
    const k = Math.min(innerWidth / 1280, innerHeight / 720);
    maya.style.transform = `translate(${(innerWidth - 1280 * k) / 2}px, ${(innerHeight - 720 * k) / 2}px) scale(${k})`;
  };
  addEventListener("resize", fit);
  fit();

  const COLOR = { good: "#8ec493", warn: "#e0a860", bad: "#d67878", neutral: "#bebebe", staged: "#72aae0", purge: "#ff4444",
    asset: "#a9a9a9", proposed: "#88c0d0", dest: "#a3be8c", ready: "#2ecc71", freeze: "#ff6b6b" };
  const tint = (hex) => hex + "28";  // the tool's alpha 40 row backgrounds
  const DESTS = [["Characters", "GRP_01_CHARACTERS"], ["Props", "GRP_02_PROPS"], ["Environment", "GRP_03_ENVIRONMENT"],
    ["VFX", "GRP_04_VFX"], ["Lighting", "GRP_05_LIGHTING"], ["Unassigned", "UNASSIGNED_ASSETS"]];
  const HOLDING = "GRP_DEPRECATED_FOLDERS";
  const LABEL = Object.fromEntries([...DESTS.map(([l, f]) => [f, l]), [HOLDING, "Deprecated Folder"]]);
  const FORCE = { "01_CHARACTERS": "GRP_01_CHARACTERS", "02_PROPS": "GRP_02_PROPS", "03_ENVIRONMENT": "GRP_03_ENVIRONMENT",
    "04_VFX": "GRP_04_VFX", "05_LIGHTING": "GRP_05_LIGHTING" };
  const HIERARCHY = DESTS.map(([, f]) => f);
  const freezeBlocked = (dest) => dest === "GRP_01_CHARACTERS" || dest === "GRP_04_VFX";
  const STRAY = /^_(CHARACTERS|PROPS|ENVIRONMENT|VFX|LIGHTING)\d*$/;
  const ROW_TIP = "Double-click to frame item in 3D viewport • Right-click, or click the ▼ on Destination, to reassign category.";
  const STRAY_TIP = "Items checked here are moved to a safe holding folder and are NOT deleted from your scene.";
  const AUTO_EXPAND = 20;

  // the scene. a node is {id, name, kind, children, asset?, frozen?, remembered?, quarantined?}, asset points into
  // SCENE.plan. undo and redo are whole snapshots of it, which is plenty for ~80 nodes
  let uid = 0;
  const build = (n) => {
    const node = { id: ++uid, name: n.name, kind: n.kind, children: (n.children || []).map(build), open: false };
    const at = SCENE.plan.findIndex((p) => p.path === n.name);
    if (at >= 0) { node.asset = at; node.frozen = SCENE.plan[at].frozen; }
    return node;
  };
  let world = SCENE.outliner.map(build);
  const undos = [], redos = [];
  const snap = () => JSON.stringify(world);
  const remember = () => { undos.push(snap()); redos.length = 0; };

  function* every(list = world, parent = null) {
    for (const n of list) { yield [n, parent]; yield* every(n.children, n); }
  }
  const byId = (id) => { for (const [n, p] of every()) if (n.id === id) return [n, p]; return [null, null]; };
  const pathOf = (id) => {
    const walk = (list, trail) => {
      for (const n of list) {
        const here = trail + "|" + n.name;
        if (n.id === id) return here;
        const deeper = walk(n.children, here);
        if (deeper) return deeper;
      }
      return null;
    };
    return walk(world, "");
  };
  const detach = (node, parent) => {
    const list = parent ? parent.children : world;
    list.splice(list.indexOf(node), 1);
  };
  const root = (name) => world.find((n) => n.name === name);
  const makeGroup = (name) => { const g = { id: ++uid, name, kind: "group", children: [], open: false }; world.push(g); return g; };

  // outliner
  const selected = new Set();
  let olQuery = "";
  const ICON = { camera: "camera", mesh: "mesh", rig: "group", group: "group", stray: "group", joint: "joint", ref: "mesh",
    directionalLight: "directionalLight", pointLight: "pointLight", set: "set" };
  function renderOutliner(flashIds = []) {
    const frag = document.createDocumentFragment();
    const add = (n, depth) => {
      const hit = !olQuery || n.name.toLowerCase().includes(olQuery);
      const kids = n.children.length;
      if (hit || !olQuery) {
        const row = document.createElement("div");
        row.className = "ol-row" + (n.kind === "camera" ? " cam" : "") + (selected.has(n.id) ? " sel" : "") + (flashIds.includes(n.id) ? " flash" : "");
        row.dataset.id = n.id;
        row.style.paddingLeft = depth * 20 + "px";
        row.innerHTML = `<span class="exp">${kids ? `<b class="${n.open ? "" : "closed"}"></b>` : ""}</span><img src="icons/${ICON[n.kind] || "group"}.png" alt=""/><span></span>`;
        row.lastChild.textContent = n.name;
        frag.append(row);
      }
      if (kids && (n.open || olQuery)) n.children.forEach((k) => add(k, depth + 1));
    };
    world.forEach((n) => add(n, 0));
    if (!olQuery) for (const name of ["defaultLightSet", "defaultObjectSet"]) {
      const row = document.createElement("div");
      row.className = "ol-row";
      row.innerHTML = `<span class="exp"></span><img src="icons/set.png" alt=""/><span>${name}</span>`;
      frag.append(row);
    }
    olTree.replaceChildren(frag);
  }
  olTree.addEventListener("click", (e) => {
    const row = e.target.closest(".ol-row");
    if (!row?.dataset.id) { if (!row) { selected.clear(); renderOutliner(); } return; }
    const id = +row.dataset.id;
    if (e.target.closest(".exp b")) {
      const [n] = byId(id);
      n.open = !n.open;
      return renderOutliner();
    }
    if (e.ctrlKey || e.metaKey) selected.has(id) ? selected.delete(id) : selected.add(id);
    else if (e.shiftKey && selected.size) {
      const ids = [...olTree.querySelectorAll(".ol-row[data-id]")].map((r) => +r.dataset.id);
      const a = ids.indexOf([...selected].at(-1)), b = ids.indexOf(id);
      ids.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => selected.add(x));
    } else { selected.clear(); selected.add(id); }
    renderOutliner();
  });
  $("olSearch").addEventListener("input", (e) => { olQuery = e.target.value.trim().toLowerCase(); renderOutliner(); });

  // Nexus window state, named after what main_window.py keeps
  let plan = [], sections = [], strays = [], seeded = false;
  const treeSel = new Set();
  let anchor = null, filterText = "";
  const scope = $("scope"), force = $("force"), freeze = $("freeze"), commitBtn = $("commit");

  // colors go on through the style object, the site's CSP won't let a style="" attribute through innerHTML
  const feedback = (text, color) => { const el = $("feedback"); el.innerHTML = text; el.style.color = color || ""; };
  const status = (text) => { $("status").textContent = text; };

  function statusText(it) {
    if (it.shield) return "Ready · Rig Shield";
    if (freezeBlocked(it.dest)) return "Ready";
    return it.frozen || freeze.checked ? "Ready" : "Needs Freeze";
  }
  // per-cell [text color, background, bold], same branches as _apply_freeze_status_style
  function look(it) {
    if (it.kind === "skipped") return { fg: Array(4).fill(COLOR.warn) };
    if (it.kind === "manual" && !it.touched) return { fg: Array(4).fill(COLOR.warn) };
    const text = statusText(it);
    let out;
    if (text.startsWith("Ready")) {
      const bg = it.conf === "HIGH" ? tint(COLOR.good) : it.conf === "LOW" ? tint(COLOR.warn) : null;
      out = { fg: [COLOR.asset, COLOR.ready, COLOR.proposed, COLOR.dest], bg };
    } else out = { fg: [COLOR.warn, COLOR.freeze, COLOR.warn, COLOR.warn], bold: true };
    if (it.staged) out.fg[3] = COLOR.staged;
    return out;
  }
  const statusFor = (it) => it.kind === "skipped" ? "Skipped (Referenced)" : it.kind === "manual" && !it.touched ? "Needs Review" : statusText(it);

  function analyze() {
    treeSel.clear();
    $("purgeConfirm").checked = $("purgeBypass").checked = false;
    const selectScope = scope.selectedIndex === 0;
    seeded = selectScope;
    const forced = FORCE[force.value];
    const picked = new Set(selected);
    plan = [];
    for (const [n] of every()) {
      if (n.asset === undefined) continue;
      const path = pathOf(n.id);
      if (path.startsWith("|" + HOLDING)) continue;  // quarantined means out of production
      const base = SCENE.plan[n.asset];
      // namespaces come off for display, same as get_safe_short_name
      const it = { id: n.id, path, original: n.name.split(":").pop(), shield: base.shield, frozen: n.frozen, base };
      if (base.source === "referenced") Object.assign(it, { kind: "skipped", dest: "UNASSIGNED_ASSETS", conf: "LOW", source: "skipped", proposed: base.proposed.UNASSIGNED_ASSETS });
      else {
        let [dest, conf] = base.auto, source = "auto";
        if (forced) [dest, conf, source] = [forced, "HIGH", "user"];
        else if (n.remembered) [dest, conf, source] = [n.remembered, "HIGH", "remembered"];
        Object.assign(it, { dest, conf, source, proposed: base.proposed[dest] });
        it.kind = dest === "UNASSIGNED_ASSETS" ? "manual" : "row";
      }
      // checkboxes only exist at all under Selected Assets, seeded from the viewport selection
      if (selectScope && it.kind !== "skipped") it.checked = picked.has(n.id) || [...every([n])].some(([c]) => picked.has(c.id));
      plan.push(it);
    }
    // sorted by long path, same order the tool walks and commits in
    plan.sort((a, b) => (a.path < b.path ? -1 : 1));
    strays = world.filter((n) => n.kind !== "camera" && STRAY.test(n.name)).map((n) => ({ id: n.id, name: n.name, count: n.children.length, checked: true, path: pathOf(n.id) }));

    const groups = new Map();
    for (const it of plan) if (it.kind === "row") {
      if (!groups.has(it.dest)) groups.set(it.dest, { key: it.dest, title: LABEL[it.dest], items: [] });
      groups.get(it.dest).items.push(it);
    }
    sections = [...groups.values()];
    const manual = plan.filter((it) => it.kind === "manual"), skipped = plan.filter((it) => it.kind === "skipped");
    if (manual.length) sections.push({ key: "manual", title: "Manual Assignment Required", items: manual, warn: true });
    if (skipped.length) sections.push({ key: "skipped", title: "Skipped", items: skipped });
    if (strays.length) sections.push({ key: "stray", title: "Deprecated Folder Candidates", items: strays, stray: true, tip: STRAY_TIP });
    // small sections open by default, a wall of hundreds on first Analyze is worse than one click
    sections.forEach((s) => { s.open = s.items.length > 0 && s.items.length <= AUTO_EXPAND; });

    commitBtn.disabled = false;
    let summary = `${plan.length} assets found.`;
    if (manual.length) summary += ` ${manual.length} need review.`;
    if (skipped.length) summary += ` ${skipped.length} skipped (see the Skipped section).`;
    if (strays.length) summary += ` ${strays.length} deprecated folder(s) flagged.`;
    feedback(summary, manual.length || skipped.length || strays.length ? COLOR.warn : null);
    status("Ready to commit.");
    renderTree();
    refreshPurge();
  }

  // the tree is one flat list of rows, rebuilt whole. a few hundred divs max, cheaper than diffing
  let visibleRows = [];
  function renderTree() {
    const q = filterText.trim().toLowerCase();
    const frag = document.createDocumentFragment();
    visibleRows = [];
    const selectScope = scope.selectedIndex === 0;
    for (const s of sections) {
      const shown = s.items.filter((it) => !q || cells(it, s).join(" ").toLowerCase().includes(q));
      if (s.items.length && !shown.length) continue;
      const open = s.open || (q && shown.length);
      const head = document.createElement("div");
      head.className = "nx-row group";
      head.dataset.section = s.key;
      const c = s.warn ? COLOR.warn : "";
      head.innerHTML = `<span><span class="tw">${open ? "▼" : "▶"}</span></span><span></span><span></span><span></span>`;
      head.firstChild.style.color = c;
      head.firstChild.append(s.title);
      if (s.tip) head.title = s.tip;
      if (s.stray && open) {
        const on = s.items.filter((it) => it.checked).length;
        const label = on === s.items.length ? "Deselect All" : "Select All";
        head.children[1].innerHTML = `<span class="all">${label}<span class="box ${on === s.items.length ? "on" : on ? "part" : ""}"></span></span>`;
      }
      frag.append(head);
      if (!open) continue;
      for (const it of shown) {
        const row = document.createElement("div");
        row.className = "nx-row" + (treeSel.has(it) ? " sel" : "");
        visibleRows.push([row, it, s]);
        const [a, st, pr, de] = cells(it, s);
        const lk = s.stray ? { fg: Array(4).fill(COLOR.warn), bg: tint(COLOR.warn) } : look(it);
        const box = s.stray || (selectScope && it.checked !== undefined) ? `<span class="box ${it.checked ? "on" : ""}"></span>` : "";
        row.innerHTML = `<span><span class="ind"></span>${box}<span class="name"></span></span><span></span><span></span><span></span>`;
        row.querySelector(".name").textContent = a;
        row.children[1].textContent = st;
        row.children[2].textContent = pr;
        const editable = !s.stray && it.kind !== "skipped";
        if (editable) row.children[3].innerHTML = `<span class="dest"></span><span class="arrow dest">▼</span>`, row.children[3].firstChild.textContent = de;
        else row.children[3].textContent = de;
        [...row.children].forEach((cell, i) => { cell.style.color = lk.fg[i]; });
        if (lk.bold) row.children[1].style.fontWeight = 700;
        if (lk.bg) row.style.backgroundColor = lk.bg;
        row.title = s.stray ? STRAY_TIP : it.kind === "skipped" ? "Double-click to frame item in 3D viewport. Referenced/locked - reassignment is disabled." : ROW_TIP;
        frag.append(row);
      }
    }
    rowsEl.replaceChildren(frag);
  }
  function cells(it, s) {
    if (s.stray) return [it.name, `Not sorted (${it.count ? it.count + " objects inside" : "empty"})`, "", LABEL[HOLDING]];
    return [it.original, statusFor(it), it.proposed, it.kind === "skipped" ? "-" : LABEL[it.dest]];
  }

  function reassign(it, folder, source = "user", conf = "HIGH") {
    Object.assign(it, { dest: folder, source, conf, touched: true, staged: source === "user" });
    if (!it.shield) it.proposed = it.base.proposed[folder];
    status(`Staged ${it.original} → ${folder} as ${it.proposed}.`);
  }
  const editableRows = () => sections.filter((s) => !s.stray && s.key !== "skipped").flatMap((s) => s.items);
  const inScope = () => editableRows().filter((it) => scope.selectedIndex !== 0 || it.checked);

  // destination menu, from the ▼ or a right-click. it acts on the whole highlighted selection if the row's part of it
  let menuFor = null;
  function openMenu(it, x, y) {
    menuFor = it;
    menu.replaceChildren(...DESTS.map(([label, folder]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.dataset.folder = folder;
      if (it.dest === folder) b.className = "on";
      return b;
    }));
    menu.hidden = false;
    const r = maya.getBoundingClientRect(), k = r.width / 1280;
    const mx = Math.min((x - r.left) / k, 1280 - 150), my = Math.min((y - r.top) / k, 720 - 6 * 24 - 10);
    Object.assign(menu.style, { left: mx + "px", top: my + "px" });
  }
  menu.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !menuFor) return;
    const folder = b.dataset.folder;
    const picked = [...treeSel].filter((it) => editableRows().includes(it));
    const targets = picked.includes(menuFor) && picked.length > 1 ? picked : [menuFor];
    targets.forEach((it) => reassign(it, folder));
    if (targets.length > 1) status(`Staged ${targets.length} selected assets → ${folder}.`);
    menu.hidden = true;
    renderTree();
  });
  document.addEventListener("mousedown", (e) => {
    if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true;
    if (!e.target.closest(".dropdown, .menu")) closeEdit();
  });

  rowsEl.addEventListener("click", (e) => {
    const head = e.target.closest(".nx-row.group");
    if (head) {
      const s = sections.find((x) => x.key === head.dataset.section);
      if (e.target.closest(".all")) {
        // tristate select-all, opt-out list so it starts fully checked
        const all = s.items.every((it) => it.checked);
        s.items.forEach((it) => { it.checked = !all; });
      } else s.open = !s.open;
      renderTree();
      refreshPurge();
      return;
    }
    const hit = visibleRows.find(([r]) => r === e.target.closest(".nx-row"));
    if (!hit) return;
    const [row, it, s] = hit;
    const cell = [...row.children].indexOf(e.target.closest(".nx-row > span"));
    if (e.ctrlKey || e.metaKey) treeSel.has(it) ? treeSel.delete(it) : treeSel.add(it);
    else if (e.shiftKey && anchor) {
      const list = visibleRows.map(([, x]) => x), a = list.indexOf(anchor), b = list.indexOf(it);
      treeSel.clear();
      list.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => treeSel.add(x));
    } else { treeSel.clear(); treeSel.add(it); }
    if (!e.shiftKey) anchor = it;
    if (cell === 0 && it.checked !== undefined && (s.stray || scope.selectedIndex === 0)) {
      // plain click toggles (the whole highlight if it's part of one), shift/ctrl only ever checks
      if (e.shiftKey || e.ctrlKey || e.metaKey) [...treeSel].forEach((x) => { if (x.checked !== undefined) x.checked = true; });
      else {
        const targets = treeSel.size > 1 && treeSel.has(it) ? [...treeSel] : [it];
        const to = !it.checked;
        targets.forEach((x) => { if (x.checked !== undefined) x.checked = to; });
      }
      refreshPurge();
    }
    renderTree();
    if (e.target.closest(".dest")) openMenu(it, e.clientX, e.clientY);
  });
  rowsEl.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const hit = visibleRows.find(([r]) => r === e.target.closest(".nx-row"));
    if (!hit || hit[2].stray || hit[1].kind === "skipped") return;
    if (!treeSel.has(hit[1])) { treeSel.clear(); treeSel.add(hit[1]); renderTree(); }
    openMenu(hit[1], e.clientX, e.clientY);
  });
  // double-click frames it, which for a fake viewport means selecting it in the Outliner
  rowsEl.addEventListener("dblclick", (e) => {
    const hit = visibleRows.find(([r]) => r === e.target.closest(".nx-row"));
    if (!hit || e.target.closest(".nx-row > span:last-child")) return;
    const [n, parent] = byId(hit[1].id);
    if (!n) return status("That object no longer exists in the scene.");
    selected.clear();
    selected.add(n.id);
    if (parent) parent.open = true;
    renderOutliner();
    olTree.querySelector(`.ol-row[data-id="${n.id}"]`)?.scrollIntoView({ block: "center" });
  });
  // the tool drops its row highlight when the tree loses focus, so the Override combo never acts on a stale one
  nxTree.addEventListener("focusout", (e) => {
    if (menu.contains(e.relatedTarget)) return;
    setTimeout(() => { if (!nxTree.contains(document.activeElement) && menu.hidden && treeSel.size) { treeSel.clear(); renderTree(); } }, 0);
  });

  let filterTimer = 0;
  $("filter").addEventListener("input", (e) => {
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => { filterText = e.target.value; renderTree(); }, 120);
  });
  freeze.addEventListener("change", renderTree);

  scope.addEventListener("change", () => {
    status(scope.selectedIndex === 0 ? "Pre-checks whatever's currently selected in the viewport." : "");
    if (!plan.length) return;
    // scope only adds or drops checkboxes, the analysis stays. it only seeds from the selection the first time
    const first = scope.selectedIndex === 0 && !seeded;
    for (const it of editableRows()) {
      if (scope.selectedIndex === 0) {
        if (first) it.checked = selected.has(it.id);
        else if (it.checked === undefined) it.checked = true;
      }
    }
    if (first) seeded = true;
    renderTree();
  });
  force.addEventListener("change", () => {
    const targets = inScope().filter((it) => it.kind !== "skipped");
    if (force.value === "Auto-Detect") {
      if (!targets.length) return status("Check the assets you want, then pick Auto-Detect.");
      let n = 0;
      for (const it of targets) {
        if (it.shield) continue;
        reassign(it, it.base.auto[0], "auto", it.base.auto[1]);
        it.staged = false;
        n++;
      }
      status(`Reverted ${n} asset(s) to their auto-detected category.`);
    } else {
      if (!targets.length) return status("Check the assets you want, then pick an override.");
      targets.forEach((it) => reassign(it, FORCE[force.value]));
      status(`Staged ${targets.length} asset(s) → ${FORCE[force.value]}.`);
    }
    renderTree();
  });

  function commit() {
    const strayPicked = strays.filter((s) => s.checked);
    const chosen = plan.filter((it) => scope.selectedIndex !== 0 || it.kind === "skipped" || it.checked);
    const excluded = plan.length - chosen.length;
    if (!chosen.length && !strayPicked.length) {
      if (plan.length) feedback("Nothing to commit - every asset is unchecked.", COLOR.neutral);
      return;
    }
    // an undo after Analyze can leave the plan pointing at things that moved. caught before anything changes
    const stale = chosen.filter((it) => pathOf(it.id) !== it.path);
    if (stale.length) {
      feedback(`${stale.length} asset(s) no longer match the last Analyze (likely an undo) - re-run Analyze before committing.`, COLOR.bad);
      return status("Plan is stale - re-run Analyze.");
    }
    remember();
    const fallback = chosen.filter((it) => it.conf === "LOW" && it.kind !== "skipped").length;
    const skipped = chosen.filter((it) => it.kind === "skipped").length;
    const overrides = chosen.filter((it) => it.source === "user").length;
    const unfrozen = chosen.filter((it) => !it.frozen && !it.shield && !freezeBlocked(it.dest) && it.kind !== "skipped").length;

    const before = new Set(HIERARCHY.filter((g) => root(g)));
    const occupied = new Set(HIERARCHY.filter((g) => root(g)?.children.length));
    const made = [];
    for (const g of HIERARCHY) if (!root(g)) made.push(makeGroup(g).name);
    let count = 0, frozen = 0;
    const moved = [];
    for (const it of chosen) {
      if (it.kind === "skipped") continue;
      const [n, parent] = byId(it.id);
      if (freeze.checked && !n.frozen && !it.shield && !freezeBlocked(it.dest)) { n.frozen = true; frozen++; }
      n.name = it.proposed;
      n.remembered = it.dest;
      const target = root(it.dest);
      if (parent !== target) { detach(n, parent); target.children.push(n); }
      moved.push(n.id);
      count++;
    }
    // made this run and still empty: gone. existed, held stuff, and we drained it: quarantined, never deleted
    const drained = [];
    for (const g of HIERARCHY) {
      const node = root(g);
      if (!node || node.children.length) continue;
      if (made.includes(g)) detach(node, null);
      else if (before.has(g) && occupied.has(g)) drained.push(node);
    }
    const quarantine = (n) => {
      const hold = root(HOLDING) || makeGroup(HOLDING);
      detach(n, null);
      n.quarantined = new Date().toISOString().slice(0, 10);
      hold.children.push(n);
    };
    drained.forEach(quarantine);
    const strayDone = [];
    for (const s of strayPicked) {
      const [n] = byId(s.id);
      if (n) { quarantine(n); strayDone.push(n); }
    }

    plan = []; sections = []; strays = []; treeSel.clear();
    renderTree();
    let summary = `Sorted ${count} assets.`;
    if (excluded) summary += ` ${excluded} left unchecked, not sorted.`;
    if (overrides) summary += ` Applied ${overrides} manual override(s).`;
    if (fallback) summary += ` ${fallback} were low-confidence fallbacks.`;
    if (skipped) summary += ` ${skipped} skipped (see the Skipped section).`;
    if (drained.length) summary += ` Moved ${drained.length} emptied category folder(s) to a safe holding folder (not deleted).`;
    if (strayDone.length) summary += ` Moved ${strayDone.length} approved deprecated folder(s) to a safe holding folder (not deleted).`;
    if (freeze.checked) { if (frozen) summary += ` Froze ${frozen} transforms.`; }
    else if (unfrozen) summary += ` ${unfrozen} still need transforms frozen.`;
    const tone = fallback || skipped || (!freeze.checked && unfrozen) ? COLOR.warn : COLOR.good;
    feedback(summary, tone);
    status("Done.");
    commitBtn.disabled = true;  // only a fresh Analyze turns it back on
    selected.clear();
    renderOutliner(world.filter((n) => HIERARCHY.includes(n.name) || n.name === HOLDING).map((n) => n.id));
    refreshPurge();
  }

  // purge drawer
  const days = $("purgeDays"), bypass = $("purgeBypass"), confirmBox = $("purgeConfirm"), purgeBtn = $("purge");
  const cutoff = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (+days.value || 0)); return d; };
  const eligible = () => (root(HOLDING)?.children || []).filter((n) => bypass.checked || new Date(n.quarantined + "T00:00:00") <= cutoff());
  const checkedStrays = () => strays.filter((s) => s.checked);
  function refreshPurge() {
    const red = COLOR.purge, gold = COLOR.warn;
    const span = (text, color, bold) => {
      const el = document.createElement("span");
      el.textContent = text;
      el.style.color = color;
      if (bold) el.style.fontWeight = 700;
      return el;
    };
    if (bypass.checked) $("purgeDate").replaceChildren(span("Affecting ALL files, including today's archives", red, true));
    else {
      const c = cutoff();
      $("purgeDate").replaceChildren(span("Affecting files quarantined on or before:", red), " ",
        span(`${c.toLocaleString("en-US", { month: "short" })} ${c.getDate()}, ${c.getFullYear()}`, gold, true));
    }
    const n = eligible().length;
    $("purgeStatus").hidden = !n;
    $("purgeStatus").replaceChildren(span(`${n} folder(s) will be PERMANENTLY DELETED`, red, true));
    const cand = checkedStrays().length;
    purgeBtn.textContent = cand && n ? `Purge ${cand} Selected + Old Backups` : cand ? `Purge ${cand} Selected Folder${cand !== 1 ? "s" : ""}` : "Purge Old Backups";
    const can = (n || cand) && confirmBox.checked;
    purgeBtn.disabled = !can;
    purgeBtn.classList.toggle("armed", !!can);
    days.disabled = bypass.checked;
  }
  $("purgeToggle").addEventListener("click", (e) => {
    const open = $("purgeDrawer").hidden;
    $("purgeDrawer").hidden = !open;
    e.currentTarget.textContent = (open ? "▾ " : "▸ ") + "Advanced: Purge Deprecated Folders";
    e.currentTarget.setAttribute("aria-expanded", open);
    if (open) refreshPurge();
  });
  days.addEventListener("input", () => { days.value = Math.min(3650, +days.value.replace(/\D/g, "") || 0); refreshPurge(); });
  document.querySelectorAll(".spin button").forEach((b) => b.addEventListener("click", () => {
    if (bypass.checked) return;
    days.value = Math.max(0, Math.min(3650, (+days.value || 0) + +b.dataset.step));
    refreshPurge();
  }));
  bypass.addEventListener("change", refreshPurge);
  confirmBox.addEventListener("change", refreshPurge);
  purgeBtn.addEventListener("click", () => {
    remember();
    const parts = [];
    const cand = checkedStrays();
    if (cand.length) {
      for (const s of cand) { const [n, p] = byId(s.id); if (n) detach(n, p); }
      const gone = new Set(cand);
      strays = strays.filter((s) => !gone.has(s));
      sections = sections.map((s) => (s.stray ? { ...s, items: strays } : s)).filter((s) => !s.stray || s.items.length);
      parts.push(`${cand.length} selected candidate folder(s) purged.`);
    }
    const old = eligible();
    if (old.length) {
      const hold = root(HOLDING);
      old.forEach((n) => detach(n, hold));
      if (!hold.children.length) detach(hold, null);
      parts.push(`${old.length} backup folder(s) purged.`);
    }
    feedback(parts.join(" "), COLOR.good);
    status("Purge complete.");
    // re-arming takes its own deliberate click
    confirmBox.checked = bypass.checked = false;
    renderTree();
    renderOutliner();
    refreshPurge();
  });

  // export can't write anything from a web page, so it stops at what the tool would say. same counting as
  // export.collect(): every direct child of a GRP_ category folder, lights left out for having no geometry
  $("export").addEventListener("click", () => {
    const kids = world.filter((n) => /^GRP_\d\d_/.test(n.name)).flatMap((n) => n.children);
    if (!kids.length) return feedback("Nothing sorted to export yet. Run Analyze and Commit first.", COLOR.bad);
    const left = kids.filter((n) => n.kind.endsWith("Light")).length;
    const now = new Date(), pad = (v) => String(v).padStart(2, "0");
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    let summary = `Exported ${kids.length - left} assets to NexusExport_testing_${stamp} (<a href="#" title="It's a demo, so there's no real folder to open">open folder</a>).`;
    if (left) summary += ` ${left} left out (no geometry), listed in the manifest.`;
    summary += " Scene wasn't saved yet, so this is what's in Maya right now.";
    feedback(summary, left ? COLOR.warn : COLOR.good);
    status("Export done.");
  });
  $("feedback").addEventListener("click", (e) => { if (e.target.matches("a")) e.preventDefault(); });

  // undo is Maya's, not the tool's: the whole commit is one chunk, so one Ctrl+Z puts every node back
  function step(from, to, label) {
    if (!from.length) return;
    to.push(snap());
    world = JSON.parse(from.pop());
    selected.clear();
    renderOutliner();
    refreshPurge();
    status(label);
  }
  const undo = () => step(undos, redos, "Undo: Nexus Sorter");
  const redo = () => step(redos, undos, "Redo: Nexus Sorter");
  addEventListener("keydown", (e) => {
    if (e.target.matches("input[type=text]")) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); redo(); }
  });
  const editMenu = $("editMenu"), editBtn = document.querySelector('[data-menu="edit"]');
  const closeEdit = () => { editMenu.hidden = true; editBtn.classList.remove("on"); };
  editBtn.addEventListener("click", () => {
    const open = editMenu.hidden;
    closeEdit();
    if (!open) return;
    editMenu.querySelector('[data-act="undo"]').disabled = !undos.length;
    editMenu.querySelector('[data-act="redo"]').disabled = !redos.length;
    editMenu.hidden = false;
    editBtn.classList.add("on");
  });
  editMenu.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    closeEdit();
    b.dataset.act === "undo" ? undo() : redo();
  });

  // Qt-style tooltips, since the native ones ignore the scale and land in odd places
  let tipTimer = 0;
  maya.addEventListener("mouseover", (e) => {
    clearTimeout(tipTimer);
    tip.hidden = true;
    const el = e.target.closest("[title], [data-tip]");
    if (!el) return;
    if (el.title) { el.dataset.tip = el.title; el.removeAttribute("title"); }
    tipTimer = setTimeout(() => {
      tip.textContent = el.dataset.tip;
      tip.hidden = false;
      const r = maya.getBoundingClientRect(), k = r.width / 1280;
      const x = Math.min((e.clientX - r.left) / k + 12, 1280 - tip.offsetWidth - 4), y = Math.min((e.clientY - r.top) / k + 18, 720 - tip.offsetHeight - 4);
      Object.assign(tip.style, { left: x + "px", top: y + "px" });
    }, 700);
  });
  maya.addEventListener("mouseout", () => { clearTimeout(tipTimer); tip.hidden = true; });

  // a scroll in here is the demo's, the page around it shouldn't move
  addEventListener("wheel", (e) => {
    const box = e.target.closest(".ol-tree, .nx-rows");
    if (!box || box.scrollHeight <= box.clientHeight) e.preventDefault();
  }, { passive: false });

  $("analyze").addEventListener("click", analyze);
  commitBtn.addEventListener("click", commit);
  feedback("Run Analyze to preview a sorting plan.", COLOR.neutral);
  renderOutliner();
  refreshPurge();
})();
