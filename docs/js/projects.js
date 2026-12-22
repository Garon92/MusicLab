/* MUSICLAB · projects — every project this browser keeps, and the dialog that lists them.
   The open project is also in localStorage, where a start reads it at once (core.js). Here each project has a place of
   its own under the id that is part of it, so the autosave, an undo step and a restored reset each write to their own
   and never over another. The database is not the samples' one: an older build still in some cache opens that at its
   first version, and could not any more. The list reads a light row for each project; the project itself lies beside it. */
(() => {
  "use strict";
  const UI = App.UI, { h, btn } = UI, { pad2 } = App;

  /* ── storage ──────────────────────────────────────────────────── */
  let database = null;
  const connect = () => (database ||= new Promise((resolve, reject) => {
    // A browser that neither opens its storage nor refuses it must not hold up what waits for it.
    let late = false;
    const timer = setTimeout(() => { late = true; reject(Error("Storage does not answer")); }, 3000);
    const request = indexedDB.open("musiclab.projects", 1);
    request.onupgradeneeded = () => { for (const name of ["index", "project"]) request.result.createObjectStore(name, { keyPath: "id" }); };
    request.onerror = () => { clearTimeout(timer); reject(request.error); };
    request.onsuccess = () => {
      const d = request.result, gone = () => { database = null; };
      clearTimeout(timer);
      if (late) return d.close();
      d.onversionchange = () => { d.close(); gone(); };
      d.onclose = gone;
      resolve(d);
    };
  }).catch((e) => { database = null; throw e; }));
  // One transaction over both stores: done once it is kept, refused when any part of it is. A connection the browser has
  // closed meanwhile is opened again once.
  async function run(mode, work, again = true) {
    const d = await connect();
    try {
      return await new Promise((resolve, reject) => {
        const t = d.transaction(["index", "project"], mode);
        let result;
        t.oncomplete = () => resolve(result);
        t.onabort = () => reject(t.error || Error("Storage stopped"));
        work(t.objectStore("index"), t.objectStore("project"), (value) => (result = value));
      });
    } catch (e) {
      if (!again || e?.name !== "InvalidStateError") throw e;
      database = null;
      return run(mode, work, false);
    }
  }
  const list = () => run("readonly", (index, project, done) => { const all = index.getAll(); all.onsuccess = () => done(all.result); });
  const read = (id) => run("readonly", (index, project, done) => {
    const row = index.get(id), whole = project.get(id);
    whole.onsuccess = () => done(row.result && whole.result ? { row: row.result, text: whole.result.text } : null);
  });

  /* ── what a project is ────────────────────────────────────────── */
  // A project as it opens: a launcher session ended with its transport, so that is no change to the project.
  function parse(text) {
    const P = App.sanitize(JSON.parse(text));
    if (!P) throw Error("Not a project");
    if (P.performance.source === "live") P.performance.source = "arrangement";
    return P;
  }
  // The mark of its content (a 53-bit cyrb53) tells an edit from a look around, a new name or a new id.
  function mark(P) {
    const text = App.content({ ...P, id: undefined, name: undefined });
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  const blankMark = () => mark(parse(JSON.stringify(App.newProject())));
  // The row the list shows for it.
  async function describe(id, P, changed) {
    let audio = 0;
    for (const sample of App.sampleIds(P)) audio += await App.sampleSize(sample);
    const clips = P.tracks.reduce((n, T) => n + T.clips.filter((c, p) => c.length || Object.keys(T.automation[p]).length).length, 0);
    return { id, name: P.name, changed, bpm: P.bpm, key: P.key, scale: P.scale, clips, audio, mark: mark(P) };
  }

  /* ── keeping the open project ─────────────────────────────────── */
  /* core.js hands over every save of the open project; its place is written a moment later, with the latest state.
     Two tabs can hold the same project, so each state says whose it is: `by` is the page that made it, `n` its number
     there. `seen` is the state of each place that this page's copy comes from: whose, its mark in the list, and its mark
     here (another build may have written it). A place that holds neither that state nor an earlier one of the same page
     has another tab's work in it and is never written over. A copy without edits of its own leaves it as it is; one with
     edits goes on as a project of its own, so both are kept. */
  const PAGE = App.uid(), seen = new Map(), queue = [];
  let made = 0, timer = 0, chain = Promise.resolve(true), trouble = "", told = "";
  const state = (id, text) => ({ id, text, own: true, by: PAGE, n: ++made });
  // Said on the status line, and in the strip of a dialog that covers it.
  const inform = (text) => { const dlg = document.querySelector("dialog.console-dialog[open]"); if (dlg) App.Workspace.tell(dlg, text); else UI.msg(text); };
  // The project in localStorage says the same of itself, in front of the rest of its text: a start, or another tab about
  // to write over it, must know whose state it is and which state of its place it comes from. A key beside it would not
  // do: Chromium hands each key to the other tabs by itself, so of two that save at once one finds the project of the
  // other with its own words beside it. With nothing known, both are kept.
  const SAYS = /^\{"state":"([^"]*)",/;
  const says = (item) => { const from = seen.get(item.id); return '{"state":"' + [item.by, item.n, from?.row, from?.mark].join(" ") + '",' + item.text.slice(1); };
  const said = (text) => { const [by, n, row, own] = (SAYS.exec(text)?.[1] || "").split(" "); return by ? { by, n: +n, row, mark: own } : undefined; };
  // Every save of the open project. `put` writes a text to localStorage and answers whether it could; `found` is the text
  // a start read there. The first save of a page is what it found: still the state of the page that wrote it.
  function keep(id, text, put, found) {
    if (!id) return put(text);
    const from = !made && found?.includes('"id":"' + id + '"') ? said(found) : undefined;
    const item = state(id, text), at = queue.findIndex((x) => x.own && x.id === id && x.by === PAGE);
    if (from) { seen.set(id, from); Object.assign(item, { by: from.by, n: from.n }); }
    if (at >= 0) queue.splice(at, 1);
    queue.push(item);
    timer ||= setTimeout(flush, 300);
    return put(says(item));
  }
  // What another tab wrote to localStorage, about to be written over: it goes to its own place first, in case that tab
  // closed before it could put it there. A tab still on the version before this one says no id: its work gets one place.
  // Returns whose it is.
  let handed = { text: null, id: null }, older = "";
  function handOver(there) {
    if (handed.text === there) return handed.id;
    handed = { text: there, id: null };
    const from = said(there);
    let text = there.replace(SAYS, "{");
    try {
      const P = parse(text);
      if (!P.id && mark(P) !== blankMark()) { P.id = older ||= App.uid(); text = JSON.stringify(P); }
      handed.id = P.id ?? null;
    } catch { /* Not a project. */ }
    if (handed.id) { queue.push({ id: handed.id, text, by: from?.by, n: from?.n, from }); timer ||= setTimeout(flush, 300); }
    return handed.id;
  }
  // Everything waiting is written now. True when all of it is kept; what is not stays in line for the next try, and holds
  // up nothing behind it.
  function flush() { clearTimeout(timer); timer = 0; return (chain = chain.then(drain)); }
  async function drain() {
    const tried = new Set();
    let failed = "";
    for (let item; (item = queue.find((x) => !tried.has(x)));) {
      tried.add(item);
      try {
        await write(item);
        const at = queue.indexOf(item);
        if (at >= 0) queue.splice(at, 1);
      } catch (e) { failed = cause(e); }
    }
    trouble = failed;
    return !failed;
  }
  const cause = (e) => (e?.name === "QuotaExceededError" ? "full" : "blocked");

  async function write(item) {
    const { id, text, own, by, n } = item, P = parse(text), from = own ? seen.get(id) : item.from, row = { ...await describe(id, P, Date.now()), by, n };
    const result = await run("readwrite", (index, project, done) => {
      const there = index.get(id);
      there.onsuccess = () => {
        const old = there.result, same = old?.mark === row.mark, clean = from?.mark === row.mark; // clean: no edits since it was opened
        if (old && !same) {
          const later = old.by === by && old.n > n; // that page went on, and its last state is there already
          const mine = old.by === by || (old.by === from?.by && old.n <= from.n) || old.mark === from?.row;
          if (later || !mine) return done({ old, newer: later || clean });
        }
        if (old && (same || clean)) row.changed = old.changed;
        index.put(row); project.put({ id, text });
        done({});
      };
    });
    const waiting = own && queue.find((x) => x !== item && x.own && x.id === id);
    if (!result.old) {
      if (own) seen.set(id, { by, n, row: row.mark, mark: row.mark });
      return row;
    }
    if (result.newer) {
      if (!own) return result.old;
      seen.set(id, { ...from, mark: row.mark });
      if (!waiting && told !== id + result.old.mark) { told = id + result.old.mark; inform("THE LAST CHANGES OF " + P.name + " ARE IN FILE › PROJECTS… · OPEN IT THERE"); }
      return result.old;
    }
    // Edited in both: this one goes on under another id, with what is still waiting to be written and the undo steps.
    const to = App.uid(), swap = (s) => s.replace('"id":"' + id + '"', '"id":"' + to + '"');
    if (id === older) older = to;
    if (waiting) Object.assign(waiting, { id: to, text: swap(waiting.text) });
    else queue.push({ ...item, id: to, text: swap(text) });
    if (own) { App.reidentify(id, to); inform(P.name + " WAS CHANGED IN ANOTHER TAB TOO · BOTH ARE IN PROJECTS"); }
    return result.old;
  }

  // Every project kept here holds on to its recordings (App.tidySamples). One that cannot be read stops the clean-up.
  App.extendProject({
    async *storedProjects() {
      for (const { id } of await list()) yield parse((await read(id)).text);
      for (const { text } of queue) yield parse(text);
    }
  });

  // What a dialog that puts another project on the console says of the one that leaves it.
  const leaving = async () => (await flush() ? ["Stays in Projects", App.P.name] : ["Replaces", App.P.name + " · Undo available"]);
  // The place of the last reset's project holds what the reset left, a blank one, or nothing: the project can have it back.
  async function vacant(id) {
    try {
      const kept = await read(id);
      if (kept && kept.row.mark !== blankMark()) return false;
      if (kept) seen.set(id, { by: kept.row.by, n: kept.row.n, row: kept.row.mark, mark: kept.row.mark });
      return true;
    } catch { return false; }
  }

  /* ── the dialog ───────────────────────────────────────────────── */
  const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  function when(time) {
    const d = new Date(time), now = new Date(), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((day(now) - day(d)) / 864e5), clock = pad2(d.getHours()) + ":" + pad2(d.getMinutes()), date = d.getDate() + " " + MONTHS[d.getMonth()] + " ";
    return days === 0 ? "TODAY " + clock : days === 1 ? "YESTERDAY " + clock : date + (d.getFullYear() === now.getFullYear() ? clock : d.getFullYear());
  }
  const size = (n) => (n < 1e6 ? Math.ceil(n / 1e3) + " KB" : n < 1e9 ? (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + " MB" : (n / 1e9).toFixed(1) + " GB");
  const FULL = () => (App.inApp ? "MUSICLAB" : "THE BROWSER") + "'S STORAGE IS FULL";
  const TROUBLE = {
    blocked: "THIS BROWSER KEEPS NO PROJECTS HERE · PRIVATE WINDOW OR SITE DATA OFF · SAVE A FILE TO KEEP THIS ONE",
    get full() { return FULL() + " · THE OPEN PROJECT IS NOT KEPT HERE · SAVE IT TO A FILE OR DELETE ANOTHER"; },
  };
  // SONG › SONG 2 › SONG 3: the first number no project here has.
  function unique(name, rows) {
    const taken = new Set([App.P.name, ...rows.map((r) => r.name)].map((n) => n.toUpperCase())), stem = name.replace(/ \d+$/, "");
    if (!taken.has(name.toUpperCase())) return name;
    for (let n = 2; ; n++) { const next = stem.slice(0, 27 - String(n).length).trim() + " " + n; if (!taken.has(next.toUpperCase())) return next; }
  }

  function open() {
    const node = App.Workspace.begin("Projects"), table = h("div.tool-list"), status = h("p", { role: "status" });
    const deleted = new Map(); // what was deleted here, by id, until this dialog closes
    let rows = [], busy = false, newer = false; // newer: the list has later changes of the open project than the console
    node.classList.add("projects-dialog");
    const fresh = btn("New project", "", () => act(create));
    node.append(h("div.dlg-body", null, h("h2", { text: "Projects" }), table, h("div.dlg-buttons", null, status, fresh),
      h("p.dlg-tip", { text: "THE PROJECTS " + App.holder + " KEEPS · AMBER = THE OPEN ONE · RIGHT-CLICK A ROW = ITS MENU" })));

    const say = (text) => App.Workspace.tell(node, text);
    // One thing at a time; what storage refuses is said and changes nothing.
    async function act(work) {
      if (busy) return;
      busy = true;
      try { await work(); }
      catch (e) { say(e instanceof DOMException ? (cause(e) === "full" ? FULL() + " · NOTHING CHANGED" : "THE BROWSER REFUSED ITS STORAGE · NOTHING CHANGED") : (e.message || "THIS DID NOT WORK").toUpperCase()); }
      finally { busy = false; }
    }
    // A deletion can be undone until the dialog closes, and until then the recordings of what was deleted must stay: no
    // clean-up of them (App.tidySamples) starts, here or in another tab, and one that is under way is waited for.
    let letGo = null;
    const hold = () => new Promise((ready, fail) => {
      if (letGo || !navigator.locks) return ready();
      navigator.locks.request("musiclab.tabs", { mode: "shared" }, () => new Promise((done) => { letGo = done; ready(); if (!node.open) done(); })).catch(fail);
    });
    node.addEventListener("close", () => letGo?.());
    // The rows keep their places while the dialog is open: a new one comes first, a deleted one stays to be undone. The
    // open project has its row also when it could not be kept (`loose`).
    async function load() {
      App.commit();
      const kept = await flush(), here = App.P.id;
      try { rows = (await list()).sort((a, b) => b.changed - a.changed); } catch (e) { rows = []; trouble ||= cause(e); }
      if (kept && rows.some((r) => r.id === here)) return;
      rows = [{ ...await describe(here, App.P, 0), loose: true }, ...rows.filter((r) => r.id !== here)];
    }
    function actions(row) {
      const here = row.id === App.P.id, no = TROUBLE[trouble];
      return [
        { id: "open", label: "Open", why: no || (here && !newer && "THIS PROJECT IS OPEN"), run: () => bring(row),
          tip: here ? "OPEN IT WITH ITS LAST CHANGES · UNDO RETURNS TO THE STATE ON THE CONSOLE" : "OPEN " + row.name + " · " + App.P.name + " STAYS IN THIS LIST" },
        { id: "rename", label: "Rename", tip: "TYPE A NEW NAME", run: () => rename(row) },
        { id: "duplicate", label: "Duplicate", why: no, tip: "ADD A COPY TO THIS LIST · THE OPEN PROJECT STAYS OPEN", run: () => duplicate(row) },
        { id: "save", label: "Save file", tip: "SAVE IT WITH ITS SAMPLES AS ONE PORTABLE .JSON FILE", run: () => save(row) },
        { id: "delete", label: "Delete", why: here && "THIS PROJECT IS OPEN · OPEN ANOTHER ONE FIRST, THEN DELETE IT", tip: "DELETE IT · UNDO DELETE BRINGS IT BACK UNTIL THIS DIALOG CLOSES", run: () => remove(row) },
      ];
    }
    function line(row) {
      const gone = deleted.has(row.id), here = row.id === App.P.id;
      const all = gone ? [{ id: "undo", label: "Undo delete", tip: "BRING " + row.name + " BACK · CTRL/CMD Z", run: () => restore(row) }] : actions(row);
      const menu = (at) => UI.menu(at, all.map((a) => ({ label: a.label, value: a.id, tip: a.tip, disabled: !!a.why, why: a.why || "" })), (id) => act(all.find((a) => a.id === id).run), { label: row.name });
      const button = (label, tip, fn, cls) => { const b = btn(label, tip, fn, cls); b.setAttribute("aria-label", label + " · " + row.name); b.dataset.at = row.id + " " + label; return b; };
      const buttons = all.map((a) => { const b = button(a.label, a.tip, () => act(a.run), "pj-" + a.id); if (a.why) UI.able(b, false, a.why); return b; });
      // On a phone there is room for OPEN alone: the rest is in the menu a held row opens, and in this button's.
      if (!gone) { const more = button("More", "RENAME · DUPLICATE · SAVE FILE · DELETE", () => menu(more), "mnu.pj-more"); buttons.push(more); }
      const facts = gone ? ["DELETED", "", "", "", ""] : [row.loose ? "NOT KEPT" : when(row.changed), App.fmt(App.DEF.top.bpm, row.bpm), App.keyName(row), row.clips, size(row.audio)];
      const el = h("div.pj-row" + (here ? ".on" : gone ? ".gone" : ""), here ? { "aria-current": "true" } : null, h("strong", { text: row.name }), facts.map((text, i) => h("span" + (i === 2 ? ".pj-key" : ""), { text })), h("div.pj-do", null, buttons));
      el.oncontextmenu = (e) => menu(e.target.closest("button") || el);
      return el;
    }
    // `focus` names the row and the button the keyboard goes on from; where that is gone, or has no room on a phone, the
    // nearest there is. A list that got rows shows its first page.
    const at = (focus) => {
      const all = [...table.querySelectorAll("[data-at]")], shown = (name) => all.find((b) => b.dataset.at === name && b.getClientRects().length);
      return shown(focus) || shown(focus.split(" ")[0] + " More") || first();
    };
    const first = () => table.querySelector('.pj-open:not([aria-disabled="true"])') || fresh;
    function render(focus) {
      const held = focus || (table.contains(document.activeElement) && document.activeElement.dataset.at);
      if (rows.length >= table.children.length) node._pages = {};
      newer = rows.some((r) => r.id === App.P.id && !r.loose && r.mark !== mark(parse(JSON.stringify(App.P))));
      table.replaceChildren(h("div.pj-row.rack-labels", null, ["Name", "Changed", "BPM", "Key", "Clips", "Audio"].map((text) => h("span", { text }))), ...rows.map(line));
      status.textContent = TROUBLE[trouble] || (newer ? "THE OPEN PROJECT HAS LATER CHANGES IN THIS LIST · OPEN BRINGS THEM TO THE CONSOLE" : "");
      UI.able(fresh, !trouble, TROUBLE[trouble]);
      fresh.dataset.tip = "START A BLANK PROJECT · " + App.P.name + " STAYS IN THIS LIST";
      if (held) at(held).focus({ preventScroll: true });
    }

    /* opening and starting: the project on the console is kept first, then it makes room */
    async function change(project, what, done) {
      const left = App.P.name, same = project.id === App.P.id;
      node.close();
      if (await App.ProjectFiles.open(project, what)) UI.msg(done + (same ? " · UNDO RETURNS TO THE STATE BEFORE" : " · " + left + " STAYS IN PROJECTS"));
    }
    async function bring(row) {
      if (!await flush()) return render();
      const kept = await read(row.id);
      if (!kept) return missing(row);
      const P = parse(kept.text);
      seen.set(P.id, { by: kept.row.by, n: kept.row.n, row: kept.row.mark, mark: mark(P) });
      await change(P, "OPEN " + P.name, "OPENED " + P.name);
    }
    async function create() {
      if (!await flush()) return render();
      const P = App.newProject();
      P.id = App.uid(); P.name = unique("UNTITLED", rows);
      await change(P, "NEW PROJECT " + P.name, "NEW PROJECT " + P.name);
    }
    function rename(row) {
      const line = table.children[1 + rows.indexOf(row)], was = row.name, name = line.firstChild.getBoundingClientRect(), all = line.getBoundingClientRect();
      // Typed over the name, as high as its row; the focus goes back to the button that opened it.
      const field = { isConnected: true, getBoundingClientRect: () => new DOMRect(name.left - 6, all.top + 4, name.width + 6, all.height - 7), getAttribute: () => "New name · " + was, focus: () => at(row.id + " Rename").focus({ preventScroll: true }) };
      UI.edit(field, was, (typed) => act(async () => {
        const name = typed.toUpperCase().slice(0, 28);
        if (!row.loose) await run("readwrite", (index, project) => {
          const light = index.get(row.id), whole = project.get(row.id);
          whole.onsuccess = () => {
            if (!light.result || !whole.result) return;
            index.put({ ...light.result, name }); project.put({ id: row.id, text: JSON.stringify({ ...JSON.parse(whole.result.text), name }) });
          };
        });
        if (row.id === App.P.id) { App.P.name = name; App.commit(); App.Top.sync(); }
        row.name = name; render(row.id + " Rename");
        say(was + " RENAMED " + name);
      }), 28, true);
    }
    const missing = (row) => { rows = rows.filter((r) => r !== row); render(); say(row.name + " WAS DELETED IN ANOTHER TAB"); };
    async function duplicate(row) {
      const kept = await read(row.id);
      if (!kept) return missing(row);
      const P = parse(kept.text), name = unique(row.name, rows);
      P.id = App.uid(); P.name = name;
      rows.unshift(await write(state(P.id, JSON.stringify(P))));
      render(P.id + " Open");
      say(name + " ADDED · A COPY OF " + row.name);
    }
    async function save(row) {
      const kept = row.id !== App.P.id && await read(row.id);
      if (kept === null) return missing(row);
      say("SAVING " + row.name);
      say(await App.ProjectFiles.save(kept ? parse(kept.text) : App.P));
    }
    async function remove(row) {
      await hold();
      const kept = await run("readwrite", (index, project, done) => {
        const light = index.get(row.id), whole = project.get(row.id);
        whole.onsuccess = () => { done({ light: light.result, whole: whole.result }); index.delete(row.id); project.delete(row.id); };
      });
      if (!kept.light || !kept.whole) return missing(row);
      deleted.set(row.id, kept);
      // The room it leaves may be what the open project needed.
      if (trouble && await flush()) { const own = (await read(App.P.id))?.row; if (own) rows = rows.map((r) => (r.loose ? own : r)); }
      render(row.id + " Undo delete");
      say(row.name + " DELETED · UNDO DELETE BRINGS IT BACK UNTIL THIS DIALOG CLOSES");
    }
    async function restore(row) {
      const kept = deleted.get(row.id);
      await run("readwrite", (index, project) => {
        const there = index.get(row.id);
        there.onsuccess = () => { if (!there.result) { index.put(kept.light); project.put(kept.whole); } }; // a tab that has it open may have put it back already
      });
      deleted.delete(row.id); render(row.id + " Open");
      say(row.name + " IS BACK");
    }
    node.addEventListener("keydown", (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z" || !deleted.size || e.target.matches("input")) return;
      e.preventDefault();
      const last = [...deleted.keys()].pop();
      act(() => restore(rows.find((r) => r.id === last)));
    }, true);

    node.showModal();
    const slow = setTimeout(() => (status.textContent = "READING…"), 250);
    void act(async () => {
      await load(); clearTimeout(slow);
      if (!node.open) return;
      render();
      first().focus({ preventScroll: true });
    });
    return node;
  }

  App.Projects = { open, keep, handOver, flush, leaving, vacant };
})();
