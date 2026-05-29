/* Goalz — single-user goal tracker. Goal → Sub-goal → Task, persisted to localStorage. */
(() => {
  "use strict";

  const STORAGE_KEY = "goalz.items.v1";
  const UI_KEY = "goalz.ui.v1";

  const LEVELS = { goal: "goal", subgoal: "subgoal", task: "task" };
  const CHILD_LABEL = { goal: "sub-goal", subgoal: "task" }; // what you add under a node

  // ---------- State ----------
  /** @type {Array<Item>} */
  let items = [];
  let ui = { view: "tree", showArchived: false, collapsed: {}, openDetail: null };

  // ---------- Persistence ----------
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      items = raw ? JSON.parse(raw) : [];
    } catch (e) {
      console.error("Failed to load items", e);
      items = [];
    }
    try {
      const rawUi = localStorage.getItem(UI_KEY);
      if (rawUi) ui = Object.assign(ui, JSON.parse(rawUi));
    } catch (e) { /* ignore */ }

    if (!items.length) seed();
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }
  function saveUi() {
    localStorage.setItem(UI_KEY, JSON.stringify(ui));
  }

  // ---------- Model helpers ----------
  function uid() {
    return "i_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function createItem(level, parentId, title) {
    const siblings = items.filter((i) => i.parentId === parentId);
    const order = siblings.reduce((m, i) => Math.max(m, i.order ?? 0), 0) + 1;
    const item = {
      id: uid(),
      level,
      parentId: parentId ?? null,
      title: title || "",
      notes: "",
      dueDate: null,
      status: "active", // active | done | archived
      completedAt: null,
      order,
    };
    items.push(item);
    save();
    return item;
  }

  const byId = (id) => items.find((i) => i.id === id);
  const childrenOf = (id) =>
    items
      .filter((i) => i.parentId === id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  function descendants(id) {
    const out = [];
    const stack = [...childrenOf(id)];
    while (stack.length) {
      const node = stack.pop();
      out.push(node);
      stack.push(...childrenOf(node.id));
    }
    return out;
  }

  function deleteItem(id) {
    const ids = new Set([id, ...descendants(id).map((d) => d.id)]);
    items = items.filter((i) => !ids.has(i.id));
    save();
  }

  function updateItem(id, patch) {
    const item = byId(id);
    if (!item) return;
    Object.assign(item, patch);
    save();
  }

  function toggleTaskDone(id) {
    const item = byId(id);
    if (!item || item.level !== LEVELS.task) return;
    if (item.status === "done") {
      item.status = "active";
      item.completedAt = null;
    } else {
      item.status = "done";
      item.completedAt = new Date().toISOString();
    }
    save();
  }

  // Derived progress: completed descendant tasks / total descendant tasks
  function progressOf(id) {
    const tasks = descendants(id).filter(
      (d) => d.level === LEVELS.task && d.status !== "archived"
    );
    const total = tasks.length;
    const done = tasks.filter((t) => t.status === "done").length;
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);
    return { done, total, pct };
  }

  // ---------- Date helpers ----------
  function startOfToday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }
  function parseDue(due) {
    if (!due) return null;
    const d = new Date(due + "T00:00:00");
    return isNaN(d) ? null : d;
  }
  function dueClass(due) {
    const d = parseDue(due);
    if (!d) return "";
    const today = startOfToday();
    const diff = Math.round((d - today) / 86400000);
    if (diff < 0) return "overdue";
    if (diff <= 2) return "soon";
    return "";
  }
  function formatDue(due) {
    const d = parseDue(due);
    if (!d) return "";
    const today = startOfToday();
    const diff = Math.round((d - today) / 86400000);
    if (diff === 0) return "Today";
    if (diff === 1) return "Tomorrow";
    if (diff === -1) return "Yesterday";
    if (diff < 0) return `${-diff} days ago`;
    if (diff <= 6) return d.toLocaleDateString(undefined, { weekday: "long" });
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  // ---------- DOM helpers ----------
  function el(tag, attrs = {}, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "html") node.innerHTML = v;
      else if (k.startsWith("on") && typeof v === "function")
        node.addEventListener(k.slice(2), v);
      else if (k === "hidden") node.hidden = !!v;
      else node.setAttribute(k, v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      node.appendChild(typeof kid === "string" ? document.createTextNode(kid) : kid);
    }
    return node;
  }

  const CHECK_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 12 10 16 18 8"/></svg>';
  const CHEVRON_SVG =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';

  // Stroke icons (feather-style), drawn at currentColor.
  const svgIcon = (inner, sw = 2) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  const ICONS = {
    calendar: svgIcon('<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>'),
    edit: svgIcon('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>'),
    archive: svgIcon('<polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/>'),
    unarchive: svgIcon('<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>'),
    trash: svgIcon('<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>'),
    checkCircle: svgIcon('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>', 1.5),
    eye: svgIcon('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'),
    eyeOff: svgIcon('<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>'),
  };

  // ---------- Progress visuals ----------
  // Remembers last-rendered % per node so a full re-render can animate from the
  // previous value to the new one (e.g. when a task is completed).
  const prevProgress = {};
  let justToggledId = null; // task id that was just checked, to play a pop

  function ringEl(pct, id) {
    const r = 18, c = 2 * Math.PI * r;
    const prev = id in prevProgress ? prevProgress[id] : pct;
    prevProgress[id] = pct;
    const offPrev = c * (1 - prev / 100);
    const offTarget = c * (1 - pct / 100);
    const fillClass = "ring-fill" + (pct === 100 ? " complete" : "");
    const svg = `
      <svg width="44" height="44" viewBox="0 0 44 44">
        <circle class="ring-track" cx="22" cy="22" r="${r}" fill="none" stroke-width="4"/>
        <circle class="${fillClass}" cx="22" cy="22" r="${r}" fill="none" stroke-width="4"
          stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offPrev.toFixed(1)}"/>
      </svg>`;
    const wrap = el("div", { class: "ring", title: `${pct}% complete`, html: svg + `<span class="ring-label">${pct}%</span>` });
    const fill = wrap.querySelector(".ring-fill");
    requestAnimationFrame(() => { fill.style.strokeDashoffset = offTarget.toFixed(1); });
    return wrap;
  }

  function barEl(prog, id) {
    const prev = id in prevProgress ? prevProgress[id] : prog.pct;
    prevProgress[id] = prog.pct;
    const fillClass = "bar-fill" + (prog.pct === 100 && prog.total > 0 ? " complete" : "");
    const wrap = el("div", { class: "bar", title: `${prog.done}/${prog.total} tasks` });
    wrap.innerHTML = `
      <div class="bar-track"><div class="${fillClass}" style="width:${prev}%"></div></div>
      <div class="bar-label">${prog.done}/${prog.total}</div>`;
    const fill = wrap.querySelector(".bar-fill");
    requestAnimationFrame(() => { fill.style.width = prog.pct + "%"; });
    return wrap;
  }

  // ---------- Render: Tree ----------
  const treeRoot = document.getElementById("tree-root");
  const treeEmpty = document.getElementById("tree-empty");

  // A goal counts as complete when it's explicitly marked done, or every task
  // under it is checked off (and it has at least one task).
  function isGoalComplete(goal) {
    if (goal.status === "done") return true;
    const p = progressOf(goal.id);
    return p.total > 0 && p.done === p.total;
  }

  function emptyNote(title, body, icon) {
    return el("div", { class: "list-empty" },
      el("div", { class: "empty-art", html: icon }),
      el("h2", {}, title),
      el("p", {}, body)
    );
  }

  function renderTree(mode) {
    treeRoot.innerHTML = "";
    const allGoals = childrenOf(null).filter((g) => g.level === LEVELS.goal);

    // Truly empty (no goals at all) → first-run prompt.
    if (!allGoals.length) {
      treeRoot.hidden = true;
      treeEmpty.hidden = false;
      return;
    }
    treeRoot.hidden = false;
    treeEmpty.hidden = true;

    if (mode === "completed") {
      const goals = allGoals.filter((g) => g.status !== "archived" && isGoalComplete(g));
      if (!goals.length) {
        treeRoot.appendChild(emptyNote(
          "No completed goals yet",
          "Finish every task in a goal and it moves here automatically.",
          ICONS.checkCircle));
        return;
      }
      for (const goal of goals) treeRoot.appendChild(renderGoalCard(goal));
      return;
    }

    // "current": in-progress goals, plus archived ones when the toggle is on.
    const current = allGoals.filter((g) => g.status !== "archived" && !isGoalComplete(g));
    const archived = ui.showArchived ? allGoals.filter((g) => g.status === "archived") : [];
    const goals = current.concat(archived);
    const archivedCount = items.filter((i) => i.status === "archived").length;

    if (!goals.length && !archivedCount) {
      treeRoot.appendChild(emptyNote(
        "Nothing in progress",
        "Every goal is done — see Completed Goals, or start a new one.",
        ICONS.checkCircle));
      return;
    }
    for (const goal of goals) treeRoot.appendChild(renderGoalCard(goal));
    if (archivedCount) treeRoot.appendChild(archivedToggleEl(archivedCount));
  }

  // A clearly-labeled toggle that only appears when something is archived.
  function archivedToggleEl(count) {
    const showing = ui.showArchived;
    return el("button", {
      class: "archived-toggle",
      html: (showing ? ICONS.eyeOff : ICONS.eye) +
        "<span>" + (showing ? "Hide archived" : `Show archived (${count})`) + "</span>",
      onclick: () => { ui.showArchived = !ui.showArchived; saveUi(); rerender(); },
    });
  }

  function renderGoalCard(goal) {
    const prog = progressOf(goal.id);
    const card = el("div", {
      class: "goal-card" + (goal.status === "done" ? " is-done" : "") + (goal.status === "archived" ? " is-archived" : ""),
    });

    const collapsed = !!ui.collapsed[goal.id];
    const kids = childrenOf(goal.id).filter((c) => ui.showArchived || c.status !== "archived");

    card.appendChild(
      nodeRow({
        item: goal,
        levelClass: "node-goal",
        twisty: kids.length ? twistyEl(goal.id, collapsed) : spacerEl(),
        leading: ringEl(prog.pct, goal.id),
        trailing: actionsFor(goal),
      })
    );

    // detail editor
    card.appendChild(detailEl(goal));

    const childWrap = el("div", { class: "children", hidden: collapsed });
    for (const sub of kids) {
      if (sub.level === LEVELS.subgoal) childWrap.appendChild(renderSubgoal(sub));
      else if (sub.level === LEVELS.task) childWrap.appendChild(renderTask(sub, 1));
    }
    // add controls under goal
    childWrap.appendChild(addControl(goal.id, "subgoal", 1));
    card.appendChild(childWrap);

    return card;
  }

  function renderSubgoal(sub) {
    const frag = document.createDocumentFragment();
    const prog = progressOf(sub.id);
    const collapsed = !!ui.collapsed[sub.id];
    const kids = childrenOf(sub.id).filter((c) => ui.showArchived || c.status !== "archived");

    frag.appendChild(
      nodeRow({
        item: sub,
        levelClass: "node-subgoal" + (sub.status === "archived" ? " is-archived" : ""),
        twisty: kids.length ? twistyEl(sub.id, collapsed) : spacerEl(),
        leading: barEl(prog, sub.id),
        trailing: actionsFor(sub),
      })
    );
    frag.appendChild(detailEl(sub));

    const childWrap = el("div", { class: "children", hidden: collapsed });
    for (const task of kids) childWrap.appendChild(renderTask(task, 2));
    childWrap.appendChild(addControl(sub.id, "task", 2));
    frag.appendChild(childWrap);
    return frag;
  }

  function renderTask(task, depth) {
    const frag = document.createDocumentFragment();
    const done = task.status === "done";
    const popping = justToggledId === task.id;
    const check = el("button", {
      class: "check" + (done ? " is-done" : "") + (popping ? " pop" : ""),
      title: done ? "Mark not done" : "Mark done",
      "aria-label": "Toggle complete",
      html: CHECK_SVG,
      onclick: () => { justToggledId = task.id; toggleTaskDone(task.id); rerender(); },
    });
    frag.appendChild(
      nodeRow({
        item: task,
        levelClass: "node-task" + (done ? " is-done" : "") + (task.status === "archived" ? " is-archived" : ""),
        twisty: spacerEl(),
        leading: check,
        trailing: actionsFor(task),
      })
    );
    frag.appendChild(detailEl(task));
    return frag;
  }

  // Generic node row: [twisty] [leading] [title + meta] [trailing]
  function nodeRow({ item, levelClass, twisty, leading, trailing }) {
    const titleInput = el("div", {
      class: "node-title",
      contenteditable: "true",
      "data-placeholder": "Untitled",
      onblur: (e) => updateItem(item.id, { title: e.target.textContent.trim() }),
      onkeydown: (e) => {
        if (e.key === "Enter") { e.preventDefault(); e.target.blur(); }
        if (e.key === "Escape") { e.target.textContent = item.title; e.target.blur(); }
      },
    }, item.title);

    const sub = el("div", { class: "node-sub" });
    if (item.dueDate) {
      sub.appendChild(el("span", { class: "meta-pill " + dueClass(item.dueDate), html: ICONS.calendar + "<span>" + formatDue(item.dueDate) + "</span>" }));
    }
    if (item.notes) {
      sub.appendChild(el("span", { class: "notes-preview" }, item.notes));
    }

    const main = el("div", { class: "node-main" }, titleInput, sub.childNodes.length ? sub : null);

    return el("div", { class: "node " + levelClass }, twisty, leading, main, trailing);
  }

  function twistyEl(id, collapsed) {
    return el("button", {
      class: "twisty" + (collapsed ? " collapsed" : ""),
      "aria-label": "Toggle children",
      html: CHEVRON_SVG,
      onclick: () => {
        ui.collapsed[id] = !ui.collapsed[id];
        saveUi();
        rerender();
      },
    });
  }
  function spacerEl() {
    return el("span", { class: "twisty spacer" });
  }

  function actionsFor(item) {
    const wrap = el("div", { class: "node-actions" });
    const detailBtn = el("button", {
      class: "btn-ghost" + (ui.openDetail === item.id ? " is-on" : ""), title: "Notes & due date", html: ICONS.edit,
      onclick: () => {
        ui.openDetail = ui.openDetail === item.id ? null : item.id;
        rerender();
      },
    });
    wrap.appendChild(detailBtn);

    if (item.level !== LEVELS.task) {
      const archived = item.status === "archived";
      wrap.appendChild(el("button", {
        class: "btn-ghost", title: archived ? "Unarchive" : "Archive", html: archived ? ICONS.unarchive : ICONS.archive,
        onclick: () => { updateItem(item.id, { status: archived ? "active" : "archived" }); rerender(); },
      }));
    }

    wrap.appendChild(el("button", {
      class: "btn-ghost btn-danger", title: "Delete", html: ICONS.trash,
      onclick: () => {
        const kids = descendants(item.id).length;
        const msg = kids
          ? `Delete "${item.title || "Untitled"}" and its ${kids} item(s)?`
          : `Delete "${item.title || "Untitled"}"?`;
        if (confirm(msg)) { deleteItem(item.id); rerender(); }
      },
    }));
    return wrap;
  }

  function detailEl(item) {
    const open = ui.openDetail === item.id;
    const notes = el("textarea", {
      placeholder: "Notes…",
      onchange: (e) => updateItem(item.id, { notes: e.target.value.trim() }),
    });
    notes.value = item.notes || "";

    const date = el("input", {
      type: "date",
      value: item.dueDate || "",
      onchange: (e) => { updateItem(item.id, { dueDate: e.target.value || null }); rerender(); },
    });

    return el("div", { class: "detail", hidden: !open },
      notes,
      el("div", { class: "detail-row" },
        el("span", { class: "field-label" }, "Due date"),
        date,
        item.dueDate ? el("button", {
          class: "btn-ghost", html: "Clear",
          onclick: () => { updateItem(item.id, { dueDate: null }); rerender(); },
        }) : null
      )
    );
  }

  // Inline add: a trigger that becomes an input
  function addControl(parentId, childLevel, indent) {
    const wrap = el("div", {});
    const label = CHILD_LABEL[childLevel === "subgoal" ? "goal" : "subgoal"];

    const trigger = el("button", {
      class: "add-trigger indent-" + indent,
      onclick: () => openAdd(),
    }, "+ Add " + label);

    function openAdd() {
      const input = el("input", {
        class: "add-input",
        placeholder: "New " + label + "… (Enter to add, Esc to cancel)",
        onkeydown: (e) => {
          if (e.key === "Enter") {
            const v = e.target.value.trim();
            if (v) {
              createItem(childLevel, parentId, v);
              ui.collapsed[parentId] = false;
              saveUi();
              rerender();
              // re-open add box for fast multi-entry
              setTimeout(() => {
                const fresh = treeRoot.querySelector(`[data-add="${parentId}"]`);
                if (fresh) fresh.click();
              }, 0);
            } else {
              rerender();
            }
          } else if (e.key === "Escape") {
            rerender();
          }
        },
        onblur: () => rerender(),
      });
      const row = el("div", { class: "add-row indent-" + indent }, input);
      wrap.innerHTML = "";
      wrap.appendChild(row);
      input.focus();
    }
    trigger.setAttribute("data-add", parentId);
    wrap.appendChild(trigger);
    return wrap;
  }

  // ---------- Render: Today / Next ----------
  const todayRoot = document.getElementById("today-root");

  function goalAncestor(item) {
    let cur = item;
    while (cur && cur.level !== LEVELS.goal) cur = byId(cur.parentId);
    return cur;
  }
  function crumbFor(task) {
    const parts = [];
    let cur = byId(task.parentId);
    while (cur) { parts.unshift(cur); cur = byId(cur.parentId); }
    return parts;
  }

  function renderToday() {
    todayRoot.innerHTML = "";
    // actionable tasks: active tasks whose ancestors aren't archived
    const tasks = items.filter((t) => {
      if (t.level !== LEVELS.task || t.status !== "active") return false;
      let cur = byId(t.parentId);
      while (cur) { if (cur.status === "archived") return false; cur = byId(cur.parentId); }
      return true;
    });

    const groups = {
      overdue: { title: "Overdue", cls: "overdue", items: [] },
      today: { title: "Today", cls: "today", items: [] },
      upcoming: { title: "Upcoming", cls: "upcoming", items: [] },
      nodate: { title: "No due date", cls: "nodate", items: [] },
    };
    const t0 = startOfToday();
    for (const t of tasks) {
      const d = parseDue(t.dueDate);
      if (!d) groups.nodate.items.push(t);
      else {
        const diff = Math.round((d - t0) / 86400000);
        if (diff < 0) groups.overdue.items.push(t);
        else if (diff === 0) groups.today.items.push(t);
        else groups.upcoming.items.push(t);
      }
    }
    const sortByDue = (a, b) => (parseDue(a.dueDate) || 0) - (parseDue(b.dueDate) || 0);
    groups.overdue.items.sort(sortByDue);
    groups.upcoming.items.sort(sortByDue);

    const total = tasks.length;
    if (total === 0) {
      todayRoot.appendChild(el("div", { class: "today-empty" },
        el("div", { class: "empty-art", html: ICONS.checkCircle }),
        el("h2", {}, "Nothing on deck"),
        el("p", {}, "Add tasks under your goals and they'll show up here.")
      ));
      return;
    }

    for (const key of ["overdue", "today", "upcoming", "nodate"]) {
      const g = groups[key];
      if (!g.items.length) continue;
      const section = el("div", { class: "today-group " + g.cls });
      section.appendChild(el("div", { class: "today-group-head" },
        el("h2", {}, g.title),
        el("span", { class: "group-count" }, String(g.items.length))
      ));
      const list = el("div", { class: "today-list" });
      for (const t of g.items) list.appendChild(todayItemEl(t));
      section.appendChild(list);
      todayRoot.appendChild(section);
    }
  }

  function todayItemEl(task) {
    const check = el("button", {
      class: "check", title: "Mark done", "aria-label": "Complete", html: CHECK_SVG,
      onclick: (e) => {
        const row = e.target.closest(".today-item");
        toggleTaskDone(task.id);
        if (row) {
          row.classList.add("is-leaving");
          setTimeout(rerender, 220);
        } else rerender();
      },
    });

    const crumbs = crumbFor(task);
    const crumb = el("div", { class: "crumb" });
    crumbs.forEach((c, i) => {
      if (i) crumb.appendChild(el("span", { class: "sep" }, "›"));
      crumb.appendChild(el("span", {}, c.title || "Untitled"));
    });

    const main = el("div", { class: "node-main" },
      el("span", { class: "node-title", style: "display:block" }, task.title || "Untitled"),
      crumbs.length ? crumb : null
    );

    const due = task.dueDate
      ? el("span", { class: "today-due " + dueClass(task.dueDate) }, formatDue(task.dueDate))
      : null;

    return el("div", { class: "today-item" }, check, main, due);
  }

  // ---------- View switching ----------
  // current   → tree of in-progress goals
  // upcoming  → actionable tasks list
  // completed → tree of finished goals
  function setView(view) {
    ui.view = view;
    saveUi();
    document.querySelectorAll(".view-tab").forEach((b) =>
      b.classList.toggle("is-active", b.dataset.view === view));
    document.getElementById("view-tree").hidden = view === "upcoming";
    document.getElementById("view-today").hidden = view !== "upcoming";
    rerender();
  }

  function rerender() {
    if (ui.view === "upcoming") renderToday();
    else renderTree(ui.view);
    justToggledId = null;
  }

  // ---------- New goal ----------
  function addGoal() {
    const g = createItem(LEVELS.goal, null, "");
    ui.openDetail = null;
    setView("current");
    rerender();
    // focus the new goal's title
    setTimeout(() => {
      const cards = treeRoot.querySelectorAll(".goal-card");
      const last = cards[cards.length - 1];
      const input = last && last.querySelector(".node-title");
      if (input) {
        input.focus();
        const range = document.createRange();
        range.selectNodeContents(input);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }, 0);
  }

  // ---------- Seed sample data (first run only) ----------
  function seed() {
    const goal = createItem(LEVELS.goal, null, "Get healthier this year");
    goal.notes = "The why: more energy, fewer aches, set a good example.";
    const sg1 = createItem(LEVELS.subgoal, goal.id, "Run a half marathon by October");
    const sg2 = createItem(LEVELS.subgoal, goal.id, "Build a consistent sleep routine");
    const iso = (d) => {
      const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
      return z.toISOString().slice(0, 10);
    };
    const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

    const t1 = createItem(LEVELS.task, sg1.id, "Do a 5k run Saturday morning");
    t1.dueDate = plus(2);
    const t2 = createItem(LEVELS.task, sg1.id, "Buy proper running shoes");
    t2.status = "done"; t2.completedAt = new Date().toISOString();
    createItem(LEVELS.task, sg1.id, "Sign up for the October race");
    const t4 = createItem(LEVELS.task, sg2.id, "No screens after 10pm tonight");
    t4.dueDate = plus(0);
    createItem(LEVELS.task, sg2.id, "Set a consistent wake-up alarm");

    // A finished goal so the "Completed Goals" tab has something to show.
    const now = new Date().toISOString();
    const done = (item) => { item.status = "done"; item.completedAt = now; return item; };
    const g2 = createItem(LEVELS.goal, null, "Set up a home office");
    const sg3 = createItem(LEVELS.subgoal, g2.id, "Buy the essentials");
    done(createItem(LEVELS.task, sg3.id, "Order a standing desk"));
    done(createItem(LEVELS.task, sg3.id, "Get an ergonomic chair"));
    done(createItem(LEVELS.task, g2.id, "Set up monitor & lighting"));
    save();
  }

  // ---------- Wire up ----------
  function init() {
    load();
    document.querySelectorAll(".view-tab").forEach((b) =>
      b.addEventListener("click", () => setView(b.dataset.view)));
    document.getElementById("add-goal-top").addEventListener("click", addGoal);
    document.getElementById("add-goal-empty").addEventListener("click", addGoal);

    // Migrate legacy view names from earlier versions.
    const legacy = { tree: "current", today: "upcoming" };
    const view = legacy[ui.view] || ui.view || "current";
    setView(view);
  }

  init();
})();
