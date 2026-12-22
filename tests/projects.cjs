/* Several projects in one browser (projects.js, FILE › Projects…). Three projects with notes, a tempo and a recording each
   are made, switched and reloaded through the menu and the dialog, and all of it comes back. Every state of the open
   project goes to its own place, also when undo crosses from one project to another; a file, a MIDI file, a copy and a
   band song are projects of their own. The clean-up of recordings keeps what any project uses. Two tabs never write over
   each other. A browser that refuses its storage or has no room left says so, and the console goes on as it did.
   The places are read from the database itself, not from what the dialog shows. */
"use strict";
const assert = require("node:assert/strict");

module.exports = async function projects(page) {
  const browser = page.context().browser(), engine = browser.browserType().name();
  const url = new URL(page.url()); url.search = ""; url.hash = "";
  const errors = [];

  const watch = (p) => { p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); }); return p; };
  const ready = (p) => p.waitForFunction(() => window.App?.P?.id && document.querySelector("#ed canvas"));
  const button = (name, p = page) => p.getByRole("button", { name, exact: true });
  const said = (p = page) => p.evaluate(() => document.querySelector(".st-m").textContent);
  const strip = (p = page) => p.evaluate(() => document.querySelector("dialog[open]").dataset.st);
  const file = async (label, p = page) => { await button("File", p).click(); await p.getByRole("menuitem", { name: label }).click(); };
  // The dialog, once it has read what there is; a row's button is named with the project it belongs to.
  const list = async (p = page) => { await file(/^Projects/, p); await p.locator(".pj-row.on").waitFor(); };
  const act = (what, name, p = page) => p.locator("dialog[open]").getByRole("button", { name: what + " · " + name, exact: true }).first().click();
  const shut = (p = page) => p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  const isOpen = (name, p = page) => p.waitForFunction((n) => App.P.name === n && !document.querySelector("dialog[open]"), name);
  const lines = (p = page) => p.evaluate(() => [...document.querySelectorAll(".pj-row:not(.rack-labels)")].map((r) => [...r.children].slice(0, 6).map((c) => c.textContent)));

  // What the browser keeps, the last changed first, with what is in each project.
  const shelf = (p = page) => p.evaluate(async () => {
    await App.Projects.flush();
    const db = await new Promise((done, fail) => { const r = indexedDB.open("musiclab.projects"); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });
    const all = (name) => new Promise((done) => { const q = db.transaction(name).objectStore(name).getAll(); q.onsuccess = () => done(q.result); });
    const index = await all("index"), whole = new Map((await all("project")).map((x) => [x.id, JSON.parse(x.text)]));
    db.close();
    if (index.length !== whole.size) throw Error("A project without its row, or a row without its project");
    return index.sort((a, b) => b.changed - a.changed).map((row) => {
      const P = whole.get(row.id);
      if (P.id !== row.id || P.name !== row.name) throw Error("The row of " + row.name + " is not of its project");
      return { id: row.id, name: row.name, changed: row.changed, clips: row.clips, audio: row.audio, content: App.content({ ...App.sanitize(P), id: 0 }) };
    });
  });
  const now = (p = page) => p.evaluate(() => ({ id: App.P.id, name: App.P.name, content: App.content({ ...App.sanitize(App.P), id: 0 }) }));
  const place = async (id, p = page) => (await shelf(p)).find((x) => x.id === id);
  // The open project is in its own place as it is on the console.
  const inPlace = async (why, p = page) => { const P = await now(p), kept = await place(P.id, p); assert.ok(kept, why + ": the open project has a place"); assert.equal(kept.content, P.content, why + ": its place holds what the console shows"); return P; };

  // Recordings in the samples' own database, and the tabs that hold a place in the lock its clean-up waits for.
  const stored = (p = page) => p.evaluate(() => new Promise((done, fail) => {
    const r = indexedDB.open("musiclab3");
    r.onerror = () => fail(r.error);
    r.onsuccess = () => { const q = r.result.transaction("smp").objectStore("smp").getAllKeys(); q.onsuccess = () => { r.result.close(); done(q.result); }; };
  }));
  const kept = async (id, p = page) => { for (let i = 0; i < 200 && !(await stored(p)).includes(id); i++) await p.waitForTimeout(40); assert.ok((await stored(p)).includes(id), "the recording is stored"); };
  const places = (p = page) => p.evaluate(async () => { const q = await navigator.locks.query(), mine = (l) => l.name === "musiclab.tabs"; return q.held.filter(mine).map((l) => l.mode).join() + "/" + q.pending.filter(mine).length; });
  const settled = async (n, p = page) => { const want = Array(n).fill("shared").join() + "/0"; let is; for (let i = 0; i < 200 && (is = await places(p)) !== want; i++) await p.waitForTimeout(60); assert.equal(is, want, "the tabs have settled"); };
  const reload = async (p = page) => { await p.reload(); await ready(p); await settled(1, p); };

  // A project as somebody makes one: a name, notes of its own, a recording and a tempo, each an undo step.
  const make = async (name, k, p = page) => {
    const made = await p.evaluate(([name, k]) => {
      const tone = new AudioBuffer({ length: 24000, sampleRate: 48000 }), d = tone.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.sin(2 * Math.PI * 110 * k * i / 48000);
      App.P.name = name; App.P.tracks[1].clips[0] = Array.from({ length: k + 2 }, (_, i) => ({ s: i * 2, n: 30 + k * 5 + i, l: 1, v: 0.8, p: 1 })); App.commit();
      App.P.tracks[6].smp.id = App.addBuffer("TONE " + k, tone); App.P.tracks[6].clips[0] = [{ s: 0, n: 60, l: 8, v: 1, p: 1 }]; App.commit();
      App.P.bpm = 91 + 10 * k; App.commit(); App.refresh();
      return { id: App.P.id, name, sample: App.P.tracks[6].smp.id };
    }, [name, k]);
    await kept(made.sample, p);
    return { ...made, k, content: (await now(p)).content };
  };
  // Its recording as it was made, read back from the browser's store, and heard at its own pitch in a render of the
  // sampler's track alone: 110 Hz in the first project, 220 in the second, and so on.
  const sounds = async (made, p = page) => {
    const heard = await p.evaluate(async (k) => {
      await App.restoreSamples();
      const s = App.samples.get(App.P.tracks[6].smp.id), d = s.buffer.getChannelData(0).slice(); // a render may take the buffer over
      const alone = JSON.parse(JSON.stringify(App.P)); alone.tracks.forEach((T, t) => { if (t !== 6) T.clips = T.clips.map(() => []); });
      const { full, cut } = await App.Seq.renderSong({ project: alone }), x = full.getChannelData(0).subarray(cut + 4800, cut + 14400);
      let off = 0, waves = 0;
      for (let i = 0; i < 24000; i++) off = Math.max(off, Math.abs(d[i] - 0.5 * Math.sin(2 * Math.PI * 110 * k * i / 48000)));
      for (let i = 1; i < x.length; i++) waves += x[i - 1] < 0 && x[i] >= 0;
      return [App.P.tracks[6].smp.id, s.name, d.length, off < 1e-3, Math.max(...x) > 0.02, Math.round(waves / 22)];
    }, made.k);
    assert.deepEqual(heard, [made.sample, "TONE " + made.k, 24000, true, true, made.k], made.name + " has its recording, and it sounds");
  };

  /* ── three projects, made and opened through the menu ── */
  assert.deepEqual((await shelf()).map((x) => x.name), ["UNTITLED"], "a first visit keeps the project it opens with");
  const A = await make("NIGHT DRIVE", 1);
  await list();
  await button("New project").click();
  await isOpen("UNTITLED");
  assert.equal(await said(), "NEW PROJECT UNTITLED · NIGHT DRIVE STAYS IN PROJECTS");
  const B = await make("GLASS HARBOUR", 2);
  await list();
  await button("New project").click();
  await isOpen("UNTITLED");
  const C = await make("SIDE B", 3);
  assert.equal(new Set([A.id, B.id, C.id]).size, 3);
  assert.deepEqual((await shelf()).map((x) => [x.name, x.clips, x.audio]), [["SIDE B", 2, 72044], ["GLASS HARBOUR", 2, 72044], ["NIGHT DRIVE", 2, 72044]]);
  for (const made of [A, B, C]) assert.equal((await place(made.id)).content, made.content, made.name + " is kept as it was left");
  await list();
  const shown = await lines();
  assert.deepEqual(shown.map((r) => [r[0], ...r.slice(2)]), [["SIDE B", "121.0", "C MINOR", "2", "73 KB"], ["GLASS HARBOUR", "111.0", "C MINOR", "2", "73 KB"], ["NIGHT DRIVE", "101.0", "C MINOR", "2", "73 KB"]], "a row says name, tempo, key and what it holds");
  assert.ok(shown.every((r) => /^(TODAY|YESTERDAY) \d\d:\d\d$/.test(r[1])), "and when it was last changed: " + shown.map((r) => r[1]));
  assert.equal(await page.locator('.pj-row.on[aria-current="true"] strong').textContent(), "SIDE B", "the open one is marked");
  for (const what of ["Open", "Delete"]) {
    const b = button(what + " · SIDE B");
    assert.equal(await b.getAttribute("aria-disabled"), "true", what + " is out of use on the open project");
    assert.match(await b.getAttribute("data-why"), /^THIS PROJECT IS OPEN/);
  }
  await act("Open", "NIGHT DRIVE");
  await isOpen("NIGHT DRIVE");
  assert.equal(await said(), "OPENED NIGHT DRIVE · SIDE B STAYS IN PROJECTS");
  assert.deepEqual(await inPlace("opened"), { id: A.id, name: "NIGHT DRIVE", content: A.content });
  await sounds(A);

  /* ── undo crosses projects: every state goes to the project it is of ── */
  const before = await shelf();
  await button("UNDO").click();
  await isOpen("SIDE B");
  assert.deepEqual(await inPlace("one step back"), { id: C.id, name: "SIDE B", content: C.content }, "undo leads back to the project that was open");
  assert.deepEqual(await shelf(), before, "a step across changes no place, and no date");
  await button("UNDO").click();
  await page.waitForFunction(() => App.P.bpm === 120 && App.P.name === "SIDE B" && App.P.tracks[6].clips[0].length === 1);
  await inPlace("two steps back");
  await button("UNDO").click();
  await page.waitForFunction(() => App.P.tracks[6].smp.id === null);
  const early = await inPlace("three steps back");
  assert.equal(early.id, C.id);
  for (const made of [A, B]) assert.equal((await place(made.id)).content, made.content, made.name + " is not touched by another's undo");
  for (let i = 0; i < 3; i++) await button("REDO").click();
  await isOpen("NIGHT DRIVE");
  assert.deepEqual((await shelf()).map((x) => [x.id, x.content]).sort(), before.map((x) => [x.id, x.content]).sort(), "redo brings every place back to what it was");
  await page.evaluate(() => { App.P.tracks[1].clips[0][0].n = 71; App.commit(); App.refresh(); });
  A.content = (await inPlace("an edit after redo")).content;
  await button("UNDO").click(); await button("REDO").click();
  assert.equal((await inPlace("its own undo and redo")).content, A.content);

  /* ── a reload: the same project, all three as they were, and only the recording nobody uses goes ── */
  const loose = await page.evaluate(() => App.addBuffer("LOOSE", new AudioBuffer({ length: 4800, sampleRate: 48000 })));
  await kept(loose);
  const dated = await shelf();
  await settled(1);
  await reload();
  assert.deepEqual(await inPlace("after a reload"), { id: A.id, name: "NIGHT DRIVE", content: A.content });
  assert.deepEqual(await shelf(), dated, "a start changes nothing in the list, and no date");
  const left = await stored();
  assert.ok(!left.includes(loose), "a recording no project uses is cleared at the start");
  for (const made of [A, B, C]) assert.ok(left.includes(made.sample), "the recording of " + made.name + " is kept, open or not");
  await sounds(A);
  for (const made of [B, C]) {
    await list();
    await act("Open", made.name);
    await isOpen(made.name);
    assert.deepEqual(await inPlace("after a reload"), { id: made.id, name: made.name, content: made.content });
    await sounds(made);
  }
  // Looking around, closing the page in the middle of an edit, and a copy of the page's own that the database missed.
  await page.evaluate(() => App.select(3, 2));
  assert.deepEqual((await shelf()).map((x) => x.changed), dated.map((x) => x.changed), "a look changes no date");
  await page.evaluate(() => {
    const T = IDBDatabase.prototype.transaction; // the database stops answering: only localStorage has the last edit
    IDBDatabase.prototype.transaction = function (...a) { if (this.name === "musiclab.projects") throw new DOMException("gone", "UnknownError"); return T.apply(this, a); };
    App.P.bpm = 124; App.commit();
  });
  await reload();
  C.content = (await inPlace("a start puts right what the last page could not write")).content;
  assert.equal(await page.evaluate(() => App.P.bpm), 124);
  assert.equal((await shelf())[0].id, C.id, "and that is the last change");

  /* ── files: each opens as a project of its own ── */
  await list();
  const [download] = await Promise.all([page.waitForEvent("download"), act("Save file", "GLASS HARBOUR")]);
  assert.equal(await strip(), "PROJECT SAVED · GLASS HARBOUR.musiclab.json · 1 SAMPLE INCLUDED");
  const bytes = await require("node:fs/promises").readFile(await download.path()), raw = JSON.parse(bytes);
  assert.deepEqual(Object.keys(raw).filter((k) => k !== "samples").sort(), await page.evaluate(() => Object.keys(App.sanitize(App.newProject())).sort()), "a file is what it was: no id of this browser in it");
  assert.deepEqual([raw.name, raw.samples.map((s) => s.name)], ["GLASS HARBOUR", ["TONE 2"]]);
  await shut();
  const bring = async (label, name, buffer) => {
    const chooser = page.waitForEvent("filechooser"), was = (await now()).id;
    await file(label);
    await (await chooser).setFiles({ name, mimeType: "application/octet-stream", buffer });
    const go = page.locator("dialog[open] .confirm-action");
    await go.waitFor();
    const facts = await page.evaluate(() => [...document.querySelectorAll("dialog[open] dt")].map((t) => t.textContent + ": " + t.nextSibling.textContent));
    await go.click();
    await page.waitForFunction((id) => App.P.id !== id && !document.querySelector("dialog[open]"), was); // it opens once its recordings are stored
    return facts.at(-1);
  };
  const count = async () => (await shelf()).length;
  assert.equal(await bring(/^Open file/, "again.musiclab.json", bytes), "Stays in Projects: SIDE B");
  const first = await inPlace("a file");
  assert.equal(first.name, "GLASS HARBOUR");
  assert.equal(first.content, B.content);
  assert.equal(await count(), 4);
  // Undo at once after a file: the project that was open goes on in its own place, and the file's stays as it was read.
  await button("UNDO").click();
  await isOpen("SIDE B");
  await page.evaluate(() => { App.P.bpm = 122; App.commit(); App.refresh(); });
  C.content = (await inPlace("an edit after undoing a file")).content;
  assert.deepEqual([(await now()).id, (await place(first.id)).content, (await place(B.id)).content], [C.id, B.content, B.content]);
  // The same file again, this time with the id of a project kept here in it, as a file written by hand could have.
  await bring(/^Open file/, "again.musiclab.json", Buffer.from(JSON.stringify({ ...raw, id: B.id })));
  const second = await inPlace("the same file again");
  assert.equal(await count(), 5, "the same file twice is two projects");
  assert.equal(new Set([first.id, second.id, B.id]).size, 3);
  await sounds({ ...B, sample: await page.evaluate(() => App.P.tracks[6].smp.id) });
  await page.evaluate(() => { App.P.tracks[1].clips[0] = []; App.commit(); });
  await inPlace("an edit of the second");
  assert.deepEqual([(await place(first.id)).content, (await place(B.id)).content], [B.content, B.content], "an edit of one leaves the others alone");
  const midi = Buffer.from(await page.evaluate(async () => [...new Uint8Array(await App.Seq.midi().arrayBuffer())]));
  assert.equal(await bring(/^Import MIDI/, "tune.mid", midi), "Stays in Projects: GLASS HARBOUR");
  const tune = await inPlace("a MIDI file");
  assert.equal(await count(), 6);

  /* ── rename, copy, delete and undo, from the keyboard and by the menu of a row ── */
  await button("File").focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Projects…", "the first entry of FILE");
  await page.keyboard.press("Enter");
  await page.locator(".pj-row.on").waitFor();
  await page.waitForFunction(() => document.activeElement.matches(".pj-open"));
  const focused = () => page.evaluate(() => document.activeElement.getAttribute("aria-label"));
  const old = await place(A.id);
  const tab = engine === "webkit" ? "Alt+Tab" : "Tab"; // Option Tab is WebKit's Tab to every control
  for (let i = 0; i < 60 && await focused() !== "Rename · NIGHT DRIVE"; i++) await page.keyboard.press(tab);
  assert.equal(await focused(), "Rename · NIGHT DRIVE", "Tab reaches every button of every row");
  await page.keyboard.press("Enter");
  await page.locator("input.ed").waitFor();
  await page.keyboard.type("lost"); await page.keyboard.press("Escape");
  assert.deepEqual([await page.locator("dialog[open]").count(), await page.locator("input.ed").count(), await focused()], [1, 0, "Rename · NIGHT DRIVE"], "Escape leaves the name, and the dialog open");
  await page.keyboard.press("Enter");
  await page.keyboard.type("night train"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement.getAttribute("aria-label") === "Rename · NIGHT TRAIN");
  assert.equal(await strip(), "NIGHT DRIVE RENAMED NIGHT TRAIN");
  assert.equal(await page.locator("input.ed").count(), 0, "the same press of Enter opens no field again");
  A.name = "NIGHT TRAIN";
  assert.deepEqual(await place(A.id), { ...old, name: A.name, content: old.content.replace("NIGHT DRIVE", A.name) }, "a new name is no change of the music");

  await page.keyboard.press("Shift+F10");
  assert.deepEqual(await page.locator(".mn .mn-i").allTextContents(), ["Open", "Rename", "Duplicate", "Save file", "Delete"], "the menu of a row is its buttons");
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await page.waitForFunction(() => document.activeElement.getAttribute("aria-label") === "Open · NIGHT TRAIN 2");
  assert.equal(await strip(), "NIGHT TRAIN 2 ADDED · A COPY OF NIGHT TRAIN");
  assert.equal((await now()).id, tune.id, "a copy is not opened");
  const copy = (await shelf())[0];
  assert.deepEqual([copy.name, copy.id !== A.id, copy.content.replace("NIGHT TRAIN 2", "NIGHT TRAIN")], ["NIGHT TRAIN 2", true, (await place(A.id)).content]);

  const all = await shelf(), gone = async (id) => !(await shelf()).some((x) => x.id === id);
  assert.equal(await places(), "shared/0");
  await page.locator(".pj-row", { hasText: "SIDE B" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.waitForFunction(() => document.activeElement.getAttribute("aria-label") === "Undo delete · SIDE B");
  assert.ok(await gone(C.id), "deleted at once, with no question");
  assert.equal(await strip(), "SIDE B DELETED · UNDO DELETE BRINGS IT BACK UNTIL THIS DIALOG CLOSES");
  assert.equal(await places(), "shared,shared/0", "no clean-up of recordings can start while a deletion can be undone");
  await act("Delete", A.name);
  await page.waitForFunction(() => document.querySelectorAll(".pj-row.gone").length === 2);
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => document.querySelectorAll(".pj-row.gone").length === 1);
  assert.equal(await strip(), "NIGHT TRAIN IS BACK", "Ctrl Z brings back the last one deleted");
  await act("Undo delete", "SIDE B");
  await page.waitForFunction(() => !document.querySelector(".pj-row.gone"));
  assert.deepEqual(await shelf(), all, "undone, everything is as it was");
  await act("Delete", "SIDE B");
  await page.waitForFunction(() => document.querySelector(".pj-row.gone"));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  await settled(1);
  assert.ok(await gone(C.id) && (await stored()).includes(C.sample), "its recording waits for the next start");
  await list();
  assert.ok(!(await lines()).some((r) => r[0] === "SIDE B"), "and closing the dialog was the end of its undo");
  await shut();
  await reload();
  const after = await stored();
  assert.ok(!after.includes(C.sample), "the recording of a deleted project is cleared at the next start");
  assert.ok(after.includes(A.sample) && after.includes(B.sample), "those of the others are not");

  /* ── a reset and its way back stay in one place ── */
  await list(); await act("Open", A.name); await isOpen(A.name);
  const size = await count(), full = await inPlace("before a reset");
  await file(/^Reset project/); await page.locator("dialog[open] .confirm-action").click();
  await isOpen("UNTITLED");
  assert.deepEqual([(await inPlace("a reset")).id, await count()], [A.id, size], "a reset project keeps its place");
  await reload();
  await file(/^Restore last reset/); await page.locator("dialog[open] .confirm-action").click();
  await isOpen(A.name);
  assert.deepEqual([await inPlace("restored"), await count()], [full, size]);
  // With another project open it goes back to its place while that is blank, and gets one of its own when it is not.
  await file(/^Reset project/); await page.locator("dialog[open] .confirm-action").click(); await isOpen("UNTITLED");
  await list(); await act("Open", "NIGHT TRAIN 2"); await isOpen("NIGHT TRAIN 2");
  await file(/^Restore last reset/);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("dialog[open] dt")].map((t) => t.textContent + ": " + t.nextSibling.textContent)[2]), "Stays in Projects: NIGHT TRAIN 2");
  await page.locator("dialog[open] .confirm-action").click(); await isOpen(A.name);
  assert.deepEqual([await inPlace("restored from another project"), await count()], [full, size], "back in its own place, which was blank");
  assert.equal((await place(copy.id)).content, copy.content, "and the other project is untouched");
  await list(); await act("Open", "NIGHT TRAIN 2"); await isOpen("NIGHT TRAIN 2");
  await file(/^Restore last reset/); await page.locator("dialog[open] .confirm-action").click(); await isOpen(A.name);
  const again = await inPlace("restored a second time");
  assert.ok(again.id !== A.id && again.content === full.content && await count() === size + 1 && (await place(A.id)).content === full.content, "a place that holds work is not written over");

  /* ── two tabs ── */
  const other = watch(await page.context().newPage());
  await other.goto(url.href); await ready(other);
  await list(other); await act("Open", "NIGHT TRAIN 2", other); await isOpen("NIGHT TRAIN 2", other);
  const edit = (p, bpm) => p.evaluate((bpm) => { App.P.bpm = bpm; App.commit(); App.refresh(); }, bpm);
  // Each save goes over the other tab's in localStorage, so each tab first puts there what it finds. In whatever order
  // the two then write, a tab knows its own states again and takes none for the other's work.
  // Chromium hands each key of localStorage to the other tabs by itself: a tab can find the other's project there while
  // every other key still says what it wrote itself. (Two projects then came to be kept over and over, 2026-12-22.)
  for (const p of [page, other]) await p.evaluate(() => {
    const { getItem, setItem } = Storage.prototype, own = new Map();
    Storage.prototype.setItem = function (key, value) { own.set(key, value); return setItem.call(this, key, value); };
    Storage.prototype.getItem = function (key) { return key !== "musiclab.v3" && own.has(key) ? own.get(key) : getItem.call(this, key); };
    window.wholeStorage = () => Object.assign(Storage.prototype, { getItem, setItem });
  });
  const tabs = await count();
  for (const bpm of [131, 132, 133]) for (const wait of [0, 120, 320]) { await edit(page, bpm + wait / 1000); await edit(other, bpm + 10 + wait / 1000); await page.waitForTimeout(wait); }
  await shelf(); await shelf(other);
  await inPlace("this tab"); await inPlace("the other tab", other);
  assert.deepEqual([(await now()).id, (await now(other)).id, await count()], [again.id, copy.id, tabs], "different projects, each in its own place, and none split in two");
  for (const p of [page, other]) await p.evaluate(() => window.wholeStorage());
  await edit(other, 143);
  assert.equal(await page.evaluate(() => App.stored().id), copy.id, "a start opens what was changed last");
  // A tab that dies at once after an edit has it in localStorage alone. The next tab to write there puts it in its place.
  await other.evaluate(() => { IDBDatabase.prototype.transaction = () => { throw new DOMException("dead", "UnknownError"); }; App.P.bpm = 144; App.commit(); });
  const last = await now(other);
  await edit(page, 134);
  assert.equal((await place(copy.id)).content, last.content, "the last edit of a tab that died is kept");
  await other.reload(); await ready(other); await settled(2, other);
  await list(other); await act("Open", "NIGHT TRAIN 2", other); await isOpen("NIGHT TRAIN 2", other);
  assert.equal((await now(other)).content, last.content);
  // The same project in both. Unchanged here, it is left as the other tab has it; changed in both, there are two.
  await list(); await act("Open", "NIGHT TRAIN 2"); await isOpen("NIGHT TRAIN 2");
  await edit(other, 150);
  const theirs = await inPlace("edited there", other);
  await page.evaluate(() => { App.select(2, 1); App.flush(); });
  assert.equal((await place(copy.id)).content, theirs.content, "a look here writes nothing over their work");
  await list();
  assert.equal(await page.locator(".projects-dialog [role=status]").textContent(), "THE OPEN PROJECT HAS LATER CHANGES IN THIS LIST · OPEN BRINGS THEM TO THE CONSOLE");
  await act("Open", "NIGHT TRAIN 2"); await isOpen("NIGHT TRAIN 2");
  assert.deepEqual([(await now()).content, await said()], [theirs.content, "OPENED NIGHT TRAIN 2 · UNDO RETURNS TO THE STATE BEFORE"]);
  const many = await count();
  await edit(other, 151); await inPlace("edited there again", other);
  await edit(page, 77);
  const mine = await (async () => { await shelf(); return inPlace("edited here too"); })();
  assert.ok(mine.id !== copy.id, "the project edited in two tabs goes on here under another id");
  assert.equal(await said(), "NIGHT TRAIN 2 WAS CHANGED IN ANOTHER TAB TOO · BOTH ARE IN PROJECTS");
  assert.deepEqual([await count(), (await place(copy.id)).content], [many + 1, (await now(other)).content], "and both are kept");
  await button("UNDO").click();
  assert.equal((await inPlace("its undo goes along")).id, mine.id);
  assert.equal((await place(copy.id)).content, (await now(other)).content);
  await other.close();
  await settled(1);
  // A tab starts from what it read there a moment before this one saved its next edit: that later state stays in its place
  // (the edit was lost from it), and the new tab says where it is.
  const earlier = await page.evaluate(() => localStorage.getItem("musiclab.v3"));
  await edit(page, 152);
  const later = await inPlace("saved once more"), keeps = await count(), late = watch(await page.context().newPage());
  await late.addInitScript((text) => {
    const { getItem } = Storage.prototype; let first = true;
    Storage.prototype.getItem = function (key) { if (key !== "musiclab.v3" || !first) return getItem.call(this, key); first = false; return text; };
  }, earlier);
  await late.goto(url.href); await ready(late); await shelf(late);
  assert.notEqual((await now(late)).content, later.content, "it shows the state before");
  assert.deepEqual([(await place(later.id)).content, await count()], [later.content, keeps], "and leaves the later one in its place");
  assert.equal(await said(late), "THE LAST CHANGES OF " + later.name + " ARE IN FILE › PROJECTS… · OPEN IT THERE");
  await late.close(); await settled(1);
  // A tab still on the version before this one writes its project without an id. Its work gets one place, as it was last.
  const ours = await now(), number = await count();
  const olderTab = (bpm) => page.evaluate((bpm) => { const { id, state, ...P } = JSON.parse(localStorage.getItem("musiclab.v3")); localStorage.setItem("musiclab.v3", JSON.stringify({ ...P, name: "IN THE OLD TAB", bpm })); }, bpm);
  for (const bpm of [161, 162, 163]) { await olderTab(bpm); await edit(page, bpm - 100); }
  assert.deepEqual([(await inPlace("beside an older version")).id, await count()], [ours.id, number + 1]);
  assert.equal(await page.evaluate((text) => JSON.parse(text).bpm, (await shelf()).find((x) => x.name === "IN THE OLD TAB").content), 163, "what an older version did in another tab is kept too");

  /* ── a band song opens as a project of its own ── */
  await page.evaluate(() => { const S = App.KidsStore; S.enter(App.newProject); App.P.name = "BAND"; App.P.tracks[1].clips[0] = [{ s: 0, n: 48, l: 2, v: 0.8, p: 1 }]; App.commit(); if (!S.save(0)) throw Error("not saved"); S.leave(); });
  const desk = await inPlace("before the band"), was = await count();
  await page.locator("#kids-entry").click();
  await page.locator('#kids-root [data-k="shelf"]').click();
  const cover = await page.locator('#kids-root [data-k="slot"][data-index="0"]').boundingBox();
  await page.mouse.move(cover.x + cover.width / 2, cover.y + cover.height / 2); await page.mouse.down();
  await page.getByRole("dialog", { name: "Open band song?" }).waitFor(); await page.mouse.up();
  assert.match(await page.locator("dialog[open] dl").textContent(), /Stays in ProjectsNIGHT TRAIN 2$/);
  await page.locator("dialog[open] .confirm-action").click();
  await isOpen("BAND");
  const band = await inPlace("a band song");
  assert.ok(band.id !== desk.id && await count() === was + 1);
  assert.deepEqual(await place(desk.id).then((x) => [x.id, x.content]), [desk.id, desk.content]);

  /* ── a start that opens the band: no panel of the console is there, and every project and its recording is ── */
  const extra = await page.evaluate(() => App.addBuffer("LOOSE", new AudioBuffer({ length: 480, sampleRate: 48000 })));
  await kept(extra);
  const whole = await shelf(), needed = await page.evaluate(async () => { const ids = new Set(); for (const row of await new Promise((done) => { const r = indexedDB.open("musiclab.projects"); r.onsuccess = () => { const q = r.result.transaction("project").objectStore("project").getAll(); q.onsuccess = () => { r.result.close(); done(q.result); }; }; })) for (const id of App.sampleIds(App.sanitize(JSON.parse(row.text)))) ids.add(id); return [...ids]; });
  assert.ok(needed.includes(A.sample));
  await page.goto(url.href + "?kids"); await page.waitForFunction(() => App.Kids?.active && document.querySelector("#kids-root .kv-cell"));
  assert.equal(await page.locator("#ed canvas").count(), 0, "the console is not built");
  await settled(1);
  assert.deepEqual(await shelf(), whole, "a start of the band changes nothing in the list");
  const holds = await stored();
  assert.ok(!holds.includes(extra), "its clean-up runs too");
  for (const id of needed) assert.ok(holds.includes(id), "and keeps what any project uses");
  await page.evaluate(() => { void App.Kids.leave(); });
  await ready(page); await isOpen("BAND");
  assert.deepEqual(await inPlace("the console after the band"), band);
  await page.evaluate(() => { App.P.bpm = 98; App.commit(); App.refresh(); });
  assert.equal((await inPlace("an edit there")).id, band.id);
  assert.equal(await count(), whole.length, "it is still the same project");

  /* ── the version before this one: a project without an id, its recording and its last reset ── */
  {
    const context = await browser.newContext({ viewport: { width: 1100, height: 620 } }), p = watch(await context.newPage());
    await p.goto(url.href); await ready(p);
    const made = await make("FROM BEFORE", 4, p);
    await p.evaluate(async () => {
      const bare = (name) => { const P = JSON.parse(JSON.stringify(App.P)); delete P.id; P.name = name; return JSON.stringify(P); };
      localStorage.clear();
      localStorage.setItem("musiclab.v3", bare("FROM BEFORE")); localStorage.setItem("musiclab.v3.before-reset", bare("RESET BEFORE")); localStorage.setItem("musiclab.v3.refs", "5");
      Storage.prototype.setItem = () => {}; // nothing more is written by this page
      IDBDatabase.prototype.transaction = () => { throw new DOMException("closed", "InvalidStateError"); };
    });
    await reload(p);
    const P = await inPlace("a project saved before", p);
    assert.deepEqual([P.name, P.content, P.id !== made.id], ["FROM BEFORE", made.content, true], "it opens as it was, with a place of its own");
    await sounds(made, p);
    await file(/^Restore last reset/, p); await p.locator("dialog[open] .confirm-action").click();
    await isOpen("RESET BEFORE", p);
    assert.ok((await inPlace("a reset from before", p)).id !== P.id && (await place(P.id, p)).content === made.content, "a reset from before gets a place of its own too");
    assert.equal(await p.evaluate(() => localStorage.getItem("musiclab.v3.refs")), "6", "and the version before cleans no recordings it cannot place");
    await context.close();
  }

  /* ── a browser that keeps nothing, or has no room left ── */
  for (const [why, refuse, text] of [
    ["refused", () => { const open = IDBFactory.prototype.open; IDBFactory.prototype.open = function (name, ...a) { if (name === "musiclab.projects") throw new DOMException("denied", "SecurityError"); return open.call(this, name, ...a); }; }, "THIS BROWSER KEEPS NO PROJECTS HERE · PRIVATE WINDOW OR SITE DATA OFF · SAVE A FILE TO KEEP THIS ONE"],
    ["full", () => {
      // No room for a new state: the write fails as a full disk makes it fail, until a project has been deleted.
      const put = IDBObjectStore.prototype.put, del = IDBObjectStore.prototype.delete, error = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "error").get, failed = new WeakSet();
      window.room = true;
      Object.defineProperty(IDBTransaction.prototype, "error", { configurable: true, get() { return failed.has(this) ? new DOMException("no room", "QuotaExceededError") : error.call(this); } });
      IDBObjectStore.prototype.put = function (...a) { const r = put.apply(this, a); if (!window.room && this.name === "project") { failed.add(this.transaction); this.transaction.abort(); } return r; };
      IDBObjectStore.prototype.delete = function (...a) { if (this.name === "project") window.room = true; return del.apply(this, a); };
    }, "THE BROWSER'S STORAGE IS FULL · THE OPEN PROJECT IS NOT KEPT HERE · SAVE IT TO A FILE OR DELETE ANOTHER"],
  ]) {
    const context = await browser.newContext({ viewport: { width: 1100, height: 620 } }), p = watch(await context.newPage());
    await p.addInitScript(refuse);
    await p.goto(url.href); await ready(p);
    if (why === "full") { await make("KEPT", 1, p); await list(p); await button("New project", p).click(); await isOpen("UNTITLED", p); await p.evaluate(() => App.Projects.flush()); await p.evaluate(() => { window.room = false; }); }
    const loose = await p.evaluate(() => { App.P.name = "GOES ON"; App.P.bpm = 137; App.commit(); App.refresh(); return App.addBuffer("LOOSE", new AudioBuffer({ length: 480, sampleRate: 48000 })); });
    await kept(loose, p);
    await list(p);
    assert.equal(await p.locator(".projects-dialog [role=status]").textContent(), text, why + ": the dialog says so");
    assert.deepEqual((await lines(p))[0].slice(0, 3), ["GOES ON", "NOT KEPT", "137.0"], why + ": the open project is in the list all the same");
    for (const name of ["New project", "Duplicate · GOES ON"]) assert.deepEqual(await button(name, p).evaluate((b) => [b.getAttribute("aria-disabled"), b.dataset.why]), ["true", text], why + ": nothing leaves the console that could not come back");
    const [saved] = await Promise.all([p.waitForEvent("download"), act("Save file", "GOES ON", p)]);
    assert.equal(saved.suggestedFilename(), "GOES ON.musiclab.json", why + ": a file is still saved");
    if (why === "full") {
      await act("Delete", "KEPT", p);
      await p.waitForFunction(() => !document.querySelector(".projects-dialog [role=status]").textContent);
      assert.match((await lines(p)).find((r) => r[0] === "GOES ON")[1], /^(TODAY|YESTERDAY)/, "the room a deleted project leaves is used at once");
      assert.equal(await button("New project", p).getAttribute("aria-disabled"), null);
      await shut(p);
      await inPlace("once there is room", p);
    } else {
      await shut(p);
      const chooser = p.waitForEvent("filechooser");
      await file(/^Open file/, p);
      await (await chooser).setFiles({ name: "x.musiclab.json", mimeType: "application/json", buffer: bytes });
      await p.locator("dialog[open] .confirm-action").waitFor();
      assert.match(await p.locator("dialog[open] dl").textContent(), /ReplacesGOES ON · Undo available$/, "refused: a file replaces the open project, as it always did, and says so");
      await p.locator("dialog[open] .confirm-action").click(); await isOpen("GLASS HARBOUR", p);
      await button("UNDO", p).click(); await isOpen("GOES ON", p);
      await reload(p);
      assert.deepEqual(await p.evaluate(() => [App.P.name, App.P.bpm]), ["GOES ON", 137], "refused: a reload opens the project as before");
      assert.ok((await stored(p)).includes(loose), "refused: with the list unread, no recording is cleared");
    }
    await context.close();
  }

  // No room in localStorage, but in the database: the next start opens the state from before, says where the last changes
  // are, and never writes over them.
  {
    const context = await browser.newContext({ viewport: { width: 1100, height: 620 } }), p = watch(await context.newPage());
    await p.goto(url.href); await ready(p);
    await make("LONG ONE", 1, p); await shelf(p);
    await p.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("no room", "QuotaExceededError"); }; App.P.bpm = 155; App.commit(); });
    assert.equal(await said(p), "LOCAL SAVE FAILED · USE FILE › SAVE FILE");
    const last = await inPlace("kept in the database alone", p);
    await reload(p);
    await p.waitForFunction(() => /^THE LAST CHANGES OF LONG ONE ARE IN FILE › PROJECTS…/.test(document.querySelector(".st-m").textContent));
    assert.equal(await p.evaluate(() => App.P.bpm), 101);
    await p.evaluate(() => { App.select(1, 1); App.flush(); });
    assert.deepEqual((await shelf(p)).map((x) => x.content), [last.content], "a look leaves them alone");
    await list(p); await act("Open", "LONG ONE", p); await p.waitForFunction(() => App.P.bpm === 155 && !document.querySelector("dialog[open]"));
    await button("UNDO", p).click(); await p.waitForFunction(() => App.P.bpm === 101);
    await button("REDO", p).click(); await p.waitForFunction(() => App.P.bpm === 155);
    assert.deepEqual((await shelf(p)).map((x) => [x.id, x.content]), [[last.id, last.content]], "opened from the list, they are back");
    // and an edit of the older state is a project of its own
    await p.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("no room", "QuotaExceededError"); }; App.P.bpm = 160; App.commit(); });
    const newest = await inPlace("in the database alone again", p);
    await reload(p);
    await p.evaluate(() => { App.P.bpm = 80; App.commit(); });
    await shelf(p);
    const older = await inPlace("an edit of the older state", p);
    assert.ok(older.id !== newest.id && (await place(newest.id, p)).content === newest.content, "both are kept");
    await context.close();
  }

  /* ── a phone: every target a finger wide, and a held row opens its menu ── */
  {
    const context = await browser.newContext({ viewport: { width: 824, height: 384 }, hasTouch: true, ...(engine !== "firefox" && { isMobile: true }) }), p = watch(await context.newPage());
    await p.goto(url.href); await ready(p);
    await make("ON THE PHONE", 1, p);
    await p.evaluate(async () => { for (let i = 0; i < 6; i++) await App.ProjectFiles.open({ ...App.newProject(), id: App.uid(), name: "SONG " + i }, "OPEN"); });
    await p.locator("#top button.mnu", { hasText: "FILE" }).tap(); await p.getByRole("menuitem", { name: /^Projects/ }).tap();
    await p.locator(".pj-row.on").waitFor();
    const small = () => p.evaluate(() => [...document.querySelectorAll("dialog[open] button")].filter((b) => b.getClientRects().length).map((b) => [b.getAttribute("aria-label") || b.textContent, b.getBoundingClientRect()]).filter(([, r]) => r.width < 40 || r.height < 40 || r.right > innerWidth).map(([name, r]) => name + " " + Math.round(r.width) + "×" + Math.round(r.height)));
    assert.deepEqual(await small(), [], "every target is at least 40 px");
    assert.ok(await button("New project", p).evaluate((b) => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), "New project is on the screen however long the list");
    assert.ok(await p.evaluate(() => [...document.querySelectorAll(".pj-row:not(.rack-labels)")].every((r) => new Set([...r.children].map((c) => { const b = c.getBoundingClientRect(); return Math.round((b.top + b.bottom) / 2 / 4); })).size === 1)), "a project is one line");
    if (engine === "chromium") {
      const cdp = await context.newCDPSession(p), at = await p.locator(".pj-row", { hasText: "SONG 4" }).locator("strong").boundingBox();
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x + 20, y: at.y + 8 }] });
      await p.locator(".mn .mn-i").first().waitFor();
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else await button("More · SONG 4", p).tap();
    assert.deepEqual(await p.locator(".mn .mn-i").allTextContents(), ["Open", "Rename", "Duplicate", "Save file", "Delete"]);
    assert.ok(await p.locator(".mn .mn-i").evaluateAll((items) => items.every((i) => i.getBoundingClientRect().height >= 40)));
    await p.getByRole("menuitem", { name: "Delete" }).tap();
    await button("Undo delete · SONG 4", p).waitFor();
    assert.deepEqual(await small(), []);
    await button("Undo delete · SONG 4", p).tap();
    await button("Open · SONG 4", p).tap();
    await isOpen("SONG 4", p);
    await context.close();
  }

  assert.deepEqual(errors, []);
};
