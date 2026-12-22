/* The console's rules hold in every dialog, whatever feature drew it: nothing scrolls or leaves the screen, every control
   speaks the console's language (palette, capitals, no radius, no browser-default widgets, a unit written one way),
   explanations live in the status strip, and a list that outgrows its box is paged. Runs last, on the project the
   other suites left behind. */
"use strict";
const assert = require("node:assert/strict");

// Each state is opened in the page; the optional third item is a tab inside the dialog, the fourth what a dialog that
// reads the browser's storage first shows once it has.
const states = [
  ["arrange", "App.Song.open()"], ["conductor", "App.Song.open('conductor')"], ["song automation", "App.Song.open('automation')"],
  ["chords", "App.Harmony.open()"], ["audio", "App.AudioStudio.open()"], ["looper", "App.AudioStudio.open()", "Looper"],
  ["transcribe", "App.AudioStudio.openTranscription()"], ["resample", "App.AudioStudio.openResample()"], ["spectral", "App.AudioStudio.openSpectral()"],
  ["capture", "App.Retrospective.open()"], ["live", "App.Live.open()"], ["live take", "App.Live.open('take')"],
  ["phrase", "App.Phrases.open()"], ["batch", "App.Operations.open()"], ["batch clean up", "App.Operations.open()", "Clean up"],
  ["batch mix", "App.Operations.open()", "Mix"], ["batch defaults", "App.Operations.open()", "Defaults"],
  ["cycles", "App.Cycles.open()"], ["rules", "App.Rules.open()"], ["groove", "App.Groove.open()"], ["patches", "App.Patches.open()"],
  ["modular", "{const i=App.P.tracks.findIndex(t=>t.kind==='syn');if(i>=0){App.select(i,0);App.InstrumentLab.open('graph',i);}}"],
  ["wavetable", "{const i=App.P.tracks.findIndex(t=>t.kind==='syn');if(i>=0){App.select(i,0);App.InstrumentLab.open('table',i);}}"],
  ["tuning", "App.InstrumentLab.tuning()"], ["modulation", "App.Rack.modulate()"], ["mixer", "App.Rack.mixer()"],
  ["zones", "{const i=App.P.tracks.findIndex(t=>t.kind==='smp');if(i>=0){App.select(i,0);App.SamplerLab.zones(i);}}"],
  ["impulse", "App.SignalWorkshop.openImpulse()"], ["bench", "App.SignalBench.open()"], ["scenes", "App.Scenes.open()"],
  ["track eq", "App.ParametricEQ.open(App.P.sel.t)"], ["midi", "App.MidiIO.open()"], ["library", "App.Library.open()"], ["projects", "App.Projects.open()", "", ".pj-row.on"],
  ["open band song", "App.Kids.confirmImport(App.P,0)", "", "dialog[open]"], ["stems", "App.file('stems')"], ["reset", "App.file('new')"], ["find", "App.Finder.open()"],
];

// What breaks a rule in the dialog on top, as short sentences; an empty list is a dialog that fits the console.
const audit = () => {
  const unexplained = (root) => window.__unexplained(root);
  const d = [...document.querySelectorAll("dialog[open]")].pop();
  if (!d) return null;
  const shown = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  const name = e => (e.tagName.toLowerCase() + "." + String(e.className || "").split(" ")[0]) + (e.getAttribute("aria-label") ? " “" + e.getAttribute("aria-label") + "”" : "");
  const r = d.getBoundingClientRect(), all = [d, ...d.querySelectorAll("*")].filter(shown), bad = [];
  if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push("leaves the screen: " + Math.round(r.width) + "×" + Math.round(r.height));
  // A value that never came reads as a word of its own (the conductor once said AT · BAR [OBJECT OBJECT]): no dialog
  // writes or names anything UNDEFINED, NAN, NULL, INFINITY or [OBJECT OBJECT], in its text or in what it says aloud.
  const leak = /\b(undefined|nan|null|infinity)\b|\[object object\]/i;
  for (const line of d.innerText.split("\n")) if (leak.test(line)) bad.push("says " + line.trim());
  for (const e of all) for (const a of ["aria-label", "data-tip", "title", "data-why"]) if (leak.test(e.getAttribute(a) || "")) bad.push(name(e) + " " + a + " says " + e.getAttribute(a));
  for (const e of all) {
    const s = getComputedStyle(e), b = e.getBoundingClientRect();
    if (/(auto|scroll)/.test(s.overflowX + s.overflowY)) bad.push("can scroll: " + name(e));
    else if (e.tagName === "TEXTAREA" && e.scrollHeight > e.clientHeight + 1) bad.push("text runs past its box: " + name(e));
    if (e !== d && (b.right > r.right + 1 || b.bottom > r.bottom + 1 || b.left < r.left - 1 || b.top < r.top - 1)) bad.push("outside the dialog: " + name(e));
    if (parseFloat(s.borderTopLeftRadius) > 0) bad.push("rounded: " + name(e));
    if (!/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)) continue;
    const kind = e.type || e.tagName.toLowerCase();
    if (kind === "file" || kind === "hidden") continue;
    if (s.appearance !== "none" && !(kind === "number" && s.appearance === "textfield")) bad.push("browser-default " + kind + ": " + name(e));
    if (!/IBM Plex Mono/.test(s.fontFamily)) bad.push("foreign font: " + name(e));
    if (!/^(range|checkbox)$/.test(kind) && s.textTransform !== "uppercase") bad.push("mixed case: " + name(e));
    const [red, green, blue] = (s.backgroundColor.match(/\d+/g) || []).map(Number);
    if (Math.max(red, green, blue) > 200 && kind !== "checkbox") bad.push("light field: " + name(e));
  }
  // The strip is the only place that spells things out: no paragraph of help in the layout, and the strip has a line.
  for (const e of d.querySelectorAll("p,small")) {
    if (shown(e) && !e.hasAttribute("role") && e.textContent.trim().split(/\s+/).length > 9) bad.push("help written into the dialog: “" + e.textContent.trim().slice(0, 40) + "…”");
  }
  if (!(d.dataset.st || "").trim()) bad.push("empty status strip");
  // Every dialog says what it is for in its strip (a hidden p.dlg-tip), and that line is not cut off at the right.
  const tips = [...d.querySelectorAll(".dlg-tip")].map(n => n.textContent.trim()).filter(Boolean);
  if (!tips.length) bad.push("no p.dlg-tip says what the dialog is for");
  const rest = d.dataset.notice || tips.join(" · "), s = getComputedStyle(d, "::after"), pen = document.createElement("canvas").getContext("2d");
  pen.font = s.fontWeight + " " + s.fontSize + " " + s.fontFamily;
  const room = d.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
  if (pen.measureText(rest).width + (parseFloat(s.letterSpacing) || 0) * rest.length > room + 1) bad.push("strip cut: “" + rest.slice(0, 40) + "…”");
  bad.push(...unexplained(d), ...window.__units(d));
  return [...new Set(bad)];
};
// One way to name a unit: a label or a column heading names a quantity as NAME · UNIT, the unit last and spelled one way
// (or the unit alone where it is the name: BPM, BAR), never in brackets or run into the name ("VALUE %", "LOOP BARS").
// What a list offers and what a field is called (its strip) spell a unit the same way. Runs in the page, as shown: capitals.
function units(d) {
  const shown = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  const UNIT = /^(DB|DBFS|HZ|KHZ|MS|S|ST|CT|OCT|%|BPM|STEPS?|BARS?|BEATS?)$/, bad = [];
  const BRACKET = /\(\s*(DB|DBFS|HZ|KHZ|MS|S|ST|CT|OCT|%|BPM|STEPS?|BARS?|BEATS?|SECS?|CENTS?|SEMITONES?)\s*\)/;
  const OTHER = /(^|[^A-Z])(SECS?|SECONDS?|MSEC|CENTS?|SEMIS?|SEMITONES?|PERCENT|OCTAVES?|DECIBELS?|HERTZ)(?![A-Z])|\bIN (STEPS|BARS|BEATS|SECONDS|HZ|DB|MS)\b/;
  const up = s => String(s || "").replace(/\s+/g, " ").trim().toUpperCase();
  const own = e => up([...e.childNodes].filter(n => n.nodeType === 3 || n.nodeType === 1 && /^(SPAN|B|SMALL)$/.test(n.tagName) && !n.querySelector("input, select, textarea")).map(n => n.textContent).join(" "));
  const spelled = (t, what) => {
    if (BRACKET.test(t)) bad.push(what + " with its unit in brackets: " + t);
    else if (OTHER.test(t)) bad.push(what + " spelling a unit another way: " + t);
  };
  const named = (t, what) => {
    if (!t) return;
    spelled(t, what);
    const parts = t.split(" · ");
    parts.forEach((p, i) => {
      const words = p.split(" ");
      if (i < parts.length - 1 && UNIT.test(words.at(-1))) bad.push(what + " with its unit before the end: " + t);
      else if (i && i === parts.length - 1 && words.length > 1 && words.some(w => UNIT.test(w))) bad.push(what + " with more than a unit after its dot: " + t);
      else if (parts.length === 1 && words.length > 1 && UNIT.test(words.at(-1))) bad.push(what + " running its unit into the name: " + t);
    });
  };
  for (const e of d.querySelectorAll("label")) if (shown(e)) named(own(e), "a label");
  for (const e of d.querySelectorAll(".rack-labels > *, th")) if (shown(e)) named(up(e.textContent), "a column");
  for (const e of d.querySelectorAll("option")) spelled(up(e.textContent), "a choice");
  for (const e of d.querySelectorAll("input, select, textarea")) if (shown(e)) spelled(up(e.getAttribute("aria-label")), "a field's name");
  return bad;
}
// A control that cannot be used keeps the pointer (aria-disabled, never the native attribute, which leaves it dead to
// the pointer and silent) and says why in data-why; so does a choice a list holds out of use. Runs in the page.
function unexplained(root = document.getElementById("app")) {
  const shown = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  const name = e => (e.tagName.toLowerCase() + " “" + (e.getAttribute("aria-label") || e.textContent.trim()).slice(0, 30) + "”");
  const bad = [];
  for (const e of root.querySelectorAll("button, input, select, textarea, [aria-disabled=true]")) {
    if (!shown(e) || e.type === "file" || e.type === "hidden") continue;
    if (e.matches(":disabled")) bad.push("dead to the pointer (natively disabled): " + name(e));
    else if (e.getAttribute("aria-disabled") === "true" && !(e.dataset.why || "").trim()) bad.push("out of use without a reason: " + name(e));
  }
  for (const o of root.querySelectorAll("select option:disabled")) if (!(o.dataset.why || "").trim()) bad.push("a choice out of use without a reason: “" + o.textContent.trim().slice(0, 30) + "”");
  return bad;
}

module.exports = async function consoleRules(page) {
  const close = () => page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); App.UI.closeMenu(); App.Workspace.focus(""); });
  let audited = 0;
  await close();
  await page.evaluate(`window.__unexplained = ${unexplained}; window.__units = ${units}`); // the dialog audit below calls them in the page
  assert.deepEqual(await page.evaluate(() => window.__unexplained()), [], "every control of the console that is out of use says why");
  // The status line says a console value as a number, a space and its unit (2.20 S, 450 MS, 1.80 KHZ, -3.9 DB, +5 CT), as
  // its faces' names spell units: in capitals, never in brackets or another word.
  assert.deepEqual(await page.evaluate(() => {
    const bad = [], form = /^([+-]?\d+(\.\d+)?|-INF) (HZ|KHZ|S|MS|DB|ST|CT|OCT|BPM)$/;
    for (const group of Object.values(App.DEF)) for (const d of Object.values(group)) {
      if (/\(\s*(DB|HZ|MS|S|ST|CT|OCT|%|BPM|CENTS|SEMITONES)\s*\)|CENTS|SEMITONES|PERCENT|\bSEC\b|\b(Hz|kHz|dB|ms)\b/.test(d.name)) bad.push(d.name);
      if (d.f || d.opts || d.bool || !["hz", "t", "gain", "db", "st", "ct", "oct", "bpm"].includes(d.u)) continue;
      for (const v of [d.min, d.def, d.max]) if (!form.test(App.said(d, v))) bad.push(d.name + " = " + App.said(d, v));
    }
    const tone = App.DEF.fx.dtone, face = [...document.querySelectorAll("#app .pm")].find(e => e.getAttribute("aria-label") === tone.name);
    if (!face?._tip().includes(tone.name + "  " + App.said(tone, App.P.fx.dtone) + "    ")) bad.push("the status line: " + face?._tip());
    return bad;
  }), [], "every console value is said with its unit one way");
  // More projects than one page of the list shows.
  await page.evaluate(async () => {
    for (let i = 1; i <= 24; i++) { App.P = App.sanitize({ ...App.newProject(), id: App.uid(), name: "A PROJECT WITH A LONG NAME " + i, bpm: 120.5 + i, scale: i % 14 }); App.commit(true); await App.Projects.flush(); }
    App.refresh();
  });
  for (const [width, height] of [[1100, 620], [1600, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    for (const [label, opener, tab, shows] of states) {
      await close();
      // Never wait for what the opener returns: a confirmation answers only when it closes.
      const failure = await page.evaluate(code => { try { (0, eval)(code); return null; } catch (e) { return e.message; } }, opener);
      assert.equal(failure, null, label + " opens");
      if (shows) await page.locator(shows).first().waitFor();
      await page.waitForTimeout(60);
      if (tab) {
        await page.locator("dialog[open]").last().getByRole("button", { name: tab, exact: true }).click();
        await page.waitForTimeout(60);
      }
      const bad = await page.evaluate(audit);
      if (bad === null) continue; // No instrument of that kind in this project.
      assert.deepEqual(bad, [], label + " at " + width + "×" + height);
      audited++;
    }
  }
  await close();

  // A selection of notes puts its count and values in the editor's lower row: at every size the console supports both
  // rows of tools still fit and no button or value is cut (FILL spilled out of its frame at 1100 × 620).
  const kept = await page.evaluate(() => {
    const t = App.P.tracks.findIndex(x => x.kind === "syn"), p = App.P.sel.p, was = { sel: [App.P.sel.t, p], t, p, clip: JSON.stringify(App.P.tracks[t].clips[p]) };
    App.P.tracks[t].clips[p] = [0, 3, 6, 10, 14].map((s, i) => ({ s, n: 48 + i * 3, l: 2, v: 0.8, p: 1 }));
    App.select(t, p); App.commit(); App.refresh();
    return was;
  });
  await page.locator("#ed canvas").focus();
  await page.keyboard.press("Control+a");
  for (const [width, height] of [[1100, 620], [1280, 720], [1366, 768], [1600, 900], [1920, 1080], [2560, 1080]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(60);
    const fit = await page.evaluate(() => {
      const bad = [];
      for (const row of document.querySelectorAll("#ed .hd")) {
        const rb = row.getBoundingClientRect();
        if (row.scrollWidth > row.clientWidth + 1) bad.push(row.className + " overflows by " + (row.scrollWidth - row.clientWidth) + " px");
        for (const e of row.querySelectorAll("button, .pm")) {
          if (!e.getClientRects().length) continue;
          const b = e.getBoundingClientRect(), name = (e.getAttribute("aria-label") || e.textContent).trim().slice(0, 24);
          if (e.scrollWidth > e.clientWidth + 1) bad.push(name + " is cut");
          if (b.left < rb.left - 1 || b.right > rb.right + 1) bad.push(name + " leaves its row");
        }
      }
      return { selected: App.Ed.selected().size, bad };
    });
    assert.deepEqual(fit, { selected: 5, bad: [] }, "the editor's tools fit beside a selection at " + width + " × " + height);
  }
  await page.keyboard.press("Escape");
  await page.evaluate(was => { App.P.tracks[was.t].clips[was.p] = JSON.parse(was.clip); App.select(...was.sel); App.commit(); App.refresh(); }, kept);
  await page.setViewportSize({ width: 1100, height: 620 });

  // Any list a dialog holds is paged once it outgrows its box; the newest row opens its page; wheel and pager turn pages.
  await page.evaluate(() => {
    const { h, btn } = App.UI, node = App.Workspace.begin("Paging check"), list = h("div.tool-list");
    const add = () => list.append(h("div.tool-item", null, h("span", { text: "ROW " + (list.querySelectorAll(".tool-item").length + 1) })));
    for (let i = 0; i < 40; i++) add();
    node.append(h("div.dlg-body", null, h("h2", { text: "Paging check" }), list, btn("Add row", "ADD A ROW TO THE LIST", add), h("p.dlg-tip", { text: "WHAT THIS DIALOG IS FOR" })));
    node.showModal();
  });
  const dialog = page.locator("dialog[open]").last(), pager = dialog.locator(".pg b");
  await pager.waitFor();
  const rows = () => page.evaluate(() => [...document.querySelectorAll("dialog[open] .tool-item")].filter(e => e.getClientRects().length).map(e => e.textContent));
  const first = await rows();
  assert.equal(first[0], "ROW 1");
  assert.ok(first.length > 2 && first.length < 40, "one page of rows: " + first.length);
  assert.equal(await pager.textContent(), "1–" + first.length + " / 40");
  assert.deepEqual(await page.evaluate(audit), [], "a paged list scrolls nowhere");
  await dialog.getByRole("button", { name: "Next rows" }).click();
  assert.equal((await rows())[0], "ROW " + (first.length + 1));
  const box = await dialog.locator(".tool-list").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -120);
  await page.waitForFunction(text => document.querySelector("dialog[open] .pg b")?.textContent === text, "1–" + first.length + " / 40");
  await dialog.getByRole("button", { name: "Add row" }).click();
  await page.waitForFunction(() => /\/ 41$/.test(document.querySelector("dialog[open] .pg b")?.textContent));
  assert.equal((await rows()).pop(), "ROW 41", "a new row opens the page it lands on");
  assert.ok(await dialog.getByRole("button", { name: "Next rows" }).isDisabled());

  // The strip says what the dialog is for, and names the control under the pointer.
  await page.mouse.move(2, 2);
  await page.waitForFunction(() => document.querySelector("dialog[open]").dataset.st === "WHAT THIS DIALOG IS FOR");
  await dialog.getByRole("button", { name: "Add row" }).hover();
  await page.waitForFunction(() => document.querySelector("dialog[open]").dataset.st === "ADD A ROW TO THE LIST");
  await page.keyboard.press("Escape");

  // Find is the map of the console: every panel's tools on one screen, nothing scrolled, the selection moved by keys.
  await page.keyboard.press("Control+k");
  for (let i = 0; i < 13; i++) await page.keyboard.press("ArrowDown");
  const found = await page.evaluate(() => {
    const dlg = document.querySelector("dialog.find-dialog"), map = dlg.querySelector(".find-map"), selected = map.querySelector("[aria-selected=true]");
    const box = dlg.getBoundingClientRect(), rows = [...map.querySelectorAll(".find-option")];
    return {
      id: selected?.id, count: dlg.querySelector(".find-count").textContent, groups: [...map.querySelectorAll("h3")].map(e => e.textContent),
      inside: rows.every(r => { const b = r.getBoundingClientRect(); return b.height > 0 && b.top >= box.top && b.bottom <= box.bottom - (parseFloat(getComputedStyle(dlg, "::after").height) || 0) + 1 && b.left >= box.left && b.right <= box.right; }),
      cut: rows.flatMap(r => [...r.children]).filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent), strip: dlg.dataset.st,
    };
  });
  assert.equal(found.id, "find-option-13"); assert.match(found.count, /^14 \/ \d+$/);
  assert.ok(found.inside, "every row of the map is on screen at 1100 × 620");
  assert.deepEqual(found.cut, [], "no label of the map is cut off");
  // The map is laid out anew at every size, and its columns grow slower than its type: a label that fitted at
  // 1100 × 620 was cut from 1280 × 720 up. Every size the console supports is checked.
  for (const [width, height] of [[1280, 720], [1366, 768], [1600, 900], [1920, 1080], [2560, 1080], [1100, 620]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => document.querySelector("dialog.find-dialog .find-option"));
    const fit = await page.evaluate(() => {
      const dlg = document.querySelector("dialog.find-dialog"), box = dlg.getBoundingClientRect(), strip = parseFloat(getComputedStyle(dlg, "::after").height) || 0;
      const rows = [...dlg.querySelectorAll(".find-map .find-option")];
      return { inside: rows.every(r => { const b = r.getBoundingClientRect(); return b.height > 0 && b.top >= box.top && b.bottom <= box.bottom - strip + 1 && b.left >= box.left && b.right <= box.right; }),
        cut: rows.flatMap(r => [...r.children]).filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent), left: dlg.querySelector(".find-map > .find-more")?.textContent || "" };
    });
    assert.deepEqual(fit, { inside: true, cut: [], left: "" }, "the whole map fits, uncut, at " + width + " × " + height);
  }
  // At its longest, in the Android app with a reset to restore, no row is left out either: the version the app shows
  // took the last line, and the map then dropped thirty rows as "weaker matches" of a search nobody had typed.
  const longest = await page.evaluate(() => {
    document.querySelector("dialog.find-dialog").close();
    window.wasRecovery = App.hasRecovery; App.hasRecovery = () => true; App.version = "1.99"; App.Updates = { at: { state: "", version: "", size: 0, done: 0, why: "" }, newer: false, check() {} }; App.Finder.open();
    const rows = [...document.querySelectorAll(".find-map .find-option strong")].map(e => e.textContent);
    return [rows.includes("Restore last reset"), rows.includes("Check for update"), document.querySelector(".find-map > .find-more")?.textContent || ""];
  });
  assert.deepEqual(longest, [true, false, ""], "the map at its longest");
  await page.keyboard.type("version");
  await page.waitForFunction(() => document.querySelector(".find-map [aria-selected=true] strong")?.textContent === "Check for update");
  await page.evaluate(() => { document.querySelector("dialog.find-dialog").close(); App.hasRecovery = window.wasRecovery; delete App.version; delete App.Updates; App.Finder.open(); });
  for (let i = 0; i < 13; i++) await page.keyboard.press("ArrowDown"); // back to the row the next check goes on from
  for (const group of ["Transport", "Clip matrix", "Song", "Edit", "Device", "Master", "Signal", "File", "Keys", "Gestures"]) assert.ok(found.groups.includes(group), group + " is on the map");
  assert.match(found.strip, /ENTER = GO$/);
  assert.deepEqual(await page.evaluate(audit), []);
  // Sideways keys cross to the neighbouring column; typing narrows the map to what matches.
  const before = found.id;
  await page.keyboard.press("ArrowRight");
  assert.notEqual(await page.evaluate(() => document.querySelector(".find-map [aria-selected=true]").id), before);
  await page.keyboard.type("sidech");
  assert.equal(await page.evaluate(() => document.querySelector(".find-map [aria-selected=true] strong").textContent), "Sidechain");
  assert.deepEqual(await page.evaluate(audit), []);
  // A query that matches nearly everything still fits: the weakest matches make room and are counted.
  await page.getByRole("combobox", { name: "Search commands" }).fill("e");
  const broad = await page.evaluate(() => {
    const dlg = document.querySelector("dialog.find-dialog"), body = dlg.querySelector(".dlg-body"), box = dlg.getBoundingClientRect();
    const strip = parseFloat(getComputedStyle(dlg, "::after").height) || 0;
    return { fits: [...dlg.querySelectorAll(".find-option, .find-more")].every(r => r.getBoundingClientRect().bottom <= box.bottom - strip + 1),
      rows: dlg.querySelectorAll(".find-option").length, note: dlg.querySelector(".find-map > .find-more")?.textContent || "" };
  });
  assert.ok(broad.fits && broad.rows > 30, "a broad query fits the smallest window: " + JSON.stringify(broad));
  assert.match(broad.note, /weaker matches/);
  assert.deepEqual(await page.evaluate(audit), []);
  await page.getByRole("combobox", { name: "Search commands" }).fill("kids");
  await page.getByRole("option", { name: /Kids music studio/i }).waitFor();
  assert.ok(await page.getByRole("group", {name:"Studio",exact:true}).isVisible());
  await page.keyboard.press("Enter");
  await page.locator('#kids-band [data-k="play"]').waitFor();
  await page.evaluate(() => App.Kids.leave());
  await page.setViewportSize({ width: 1600, height: 900 });
  // The console's look, measured. Expanding the device or the master grows its modules' values, never the top bar's or
  // the device header's; the expanded device fills its panel with whole rows of modules (a grid of eight left a slab of
  // line colour beside them); the signal header is as tall as every panel header beside it; the song length stays on
  // one line; a readout (REDUCE) is no change, so it does not light its module's name, and its bar is red (limiting).
  const look = await page.evaluate(() => ({ chain: [...App.P.chain], song: App.P.song, sel: [App.P.sel.t, App.P.sel.p] }));
  for (const [width, height] of [[1100, 620], [1366, 768], [1600, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    for (const kind of ["syn", "kit", "smp"]) {
      if (!(await page.evaluate(kind => { const t = App.P.tracks.findIndex(x => x.kind === kind); App.Workspace.focus(""); if (t >= 0) { App.select(t, 0); App.refresh(); } return t >= 0; }, kind))) continue;
      await page.waitForTimeout(60);
      const sizes = () => page.evaluate(() => [...document.querySelectorAll("#top .pm .v, #dv > .hd .pm .v")].map(e => e.getAttribute("class") + " " + getComputedStyle(e).fontSize));
      const full = await sizes();
      for (const view of ["dv", "fx"]) {
        await page.evaluate(view => App.Workspace.focus(view), view);
        await page.waitForTimeout(60);
        assert.deepEqual(await sizes(), full, "expanding " + view + " leaves the top bar's and the device header's values as they were at " + width + "×" + height);
      }
      await page.evaluate(() => App.Workspace.focus("dv"));
      await page.waitForTimeout(60);
      const filled = await page.evaluate(() => {
        const box = document.querySelector("#dv .dv-b").getBoundingClientRect(), rows = new Map();
        for (const m of document.querySelectorAll("#dv .dv-b > .md")) {
          if (!m.getClientRects().length) continue;
          const b = m.getBoundingClientRect(), row = rows.get(Math.round(b.top)) || { right: 0, bottom: 0 };
          rows.set(Math.round(b.top), { right: Math.max(row.right, b.right), bottom: Math.max(row.bottom, b.bottom) });
        }
        const bad = [...rows.values()].filter(r => r.right < box.right - 1).map(r => "a row ends " + Math.round(box.right - r.right) + " px short");
        if (Math.max(...[...rows.values()].map(r => r.bottom)) < box.bottom - 1) bad.push("the rows end above the panel's foot");
        const heights = [...rows.values()].map(r => r.bottom).sort((a, b) => a - b).map((y, i, a) => y - (a[i - 1] ?? box.top));
        if (Math.max(...heights) - Math.min(...heights) > 2) bad.push("rows of unequal height " + heights.map(Math.round));
        return bad;
      });
      assert.deepEqual(filled, [], "the expanded " + kind + " device fills its panel at " + width + "×" + height);
    }
    const heads = await page.evaluate(async () => {
      const wait = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      App.Workspace.focus(""); await wait();
      const body = s => document.querySelector(s).getBoundingClientRect().top, out = { lines: Math.abs(body("#mx .mx-g") - body("#sg > .sp-p")) };
      const tall = {};
      for (const v of ["mx", "sg"]) { App.Workspace.focus(v); await wait(); tall[v] = body(v === "mx" ? "#mx .mx-g" : "#sg > .sp-p"); }
      App.Workspace.focus(""); out.expanded = Math.abs(tall.mx - tall.sg);
      return out;
    });
    assert.ok(heads.lines < 0.6 && heads.expanded < 0.6, "the signal header's line meets the clip matrix header's, expanded or not, at " + width + "×" + height + ": " + JSON.stringify(heads));
    const song = await page.evaluate(async () => {
      App.P.chain = Array.from({ length: 32 }, (_, i) => i % 8); App.P.song = 1; App.refresh();
      await new Promise(r => requestAnimationFrame(r));
      const len = document.querySelector(".mx-len"), range = document.createRange(); range.selectNodeContents(len);
      const lines = new Set([...range.getClientRects()].map(r => Math.round(r.top))).size, b = len.getBoundingClientRect(), t = range.getBoundingClientRect();
      const filled = getComputedStyle(document.querySelector(".mx-s > .sl"), "::before").content;
      App.P.chain = []; App.refresh();
      await new Promise(r => requestAnimationFrame(r));
      return { text: len.textContent || "", lines, inside: t.left >= b.left - 0.5 && t.right <= b.right + 0.5, filled, empty: getComputedStyle(document.querySelector(".mx-s > .sl"), "::before").content };
    });
    assert.deepEqual([song.lines, song.inside, /^(none|normal)?$/.test(song.filled)], [1, true, true], "the song length stays on one line in its box, and a song with slots carries no hint, at " + width + "×" + height);
    assert.match(song.empty, /PATTERN/, "an empty song says what goes into it");
  }
  await page.evaluate(was => { App.Workspace.focus(""); App.P.chain = was.chain; App.P.song = was.song; App.select(...was.sel); App.refresh(); }, look);
  // A panel header's button keeps its text inside its frame: seven controls squeezed into the signal header until
  // BENCH… and HOLD wrote over their own frame lines (1100 × 620) or touched them (from 1450 px up).
  for (const [width, height] of [[1100, 620], [1280, 720], [1366, 768], [1600, 900], [1920, 1080], [2560, 1080]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(60);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("#app > section .hd .bt")].filter(b => b.getClientRects().length).flatMap(b => {
      const box = b.getBoundingClientRect(), walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), out = [];
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const range = document.createRange(); range.selectNodeContents(n); const t = range.getBoundingClientRect();
        if (t.width && (t.left < box.left + 2.5 || t.right > box.right - 2.5)) out.push((b.getAttribute("aria-label") || b.textContent).trim() + " " + (t.left - box.left - 1).toFixed(1) + "/" + (box.right - 1 - t.right).toFixed(1));
      }
      return out;
    })), [], "every panel header's button keeps its text off its frame at " + width + "×" + height);
  }
  assert.deepEqual(await page.evaluate(() => {
    const bad = [], colour = v => { const i = document.body.appendChild(document.createElement("i")); i.style.color = "var(" + v + ")"; const c = getComputedStyle(i).color; i.remove(); return c; };
    const t1 = colour("--t1"), rd = colour("--rd");
    for (const m of document.querySelectorAll("#app .md")) {
      const name = m.querySelector(".md-t > span:first-child"), bright = name && getComputedStyle(name).color === t1;
      if (name && bright !== !!m.querySelector(".pm:not(.df, .ro)")) bad.push(name.textContent + (bright ? " is lit with nothing changed" : " is dim with a value changed"));
    }
    const bar = document.querySelector("#fx .pm.ro .b i");
    if (bar && getComputedStyle(bar).backgroundColor !== rd) bad.push("REDUCE's bar is not red");
    return bad;
  }), [], "a module's name is bright only for a changed value, and gain reduction is drawn red");
  // In a dialog a switch's lamp stands before its name, as on the console, and a word standing in a row of fields
  // (a count, a readout) sits on the controls' line (NO SLOTS, 0 LAYERS, 100% sat three pixels low). A small framed box
  // says button, so a word or number that cannot be clicked has no frame (the cycle sequencer's steps and the groove's
  // offsets had one), and every character shown is one the console's font holds (no glyph from a system font).
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.evaluate(() => {
    const ranges = [...document.fonts].filter(f => /Plex/.test(f.family)).flatMap(f => f.unicodeRange.split(",").map(s => s.trim().replace(/^U\+/i, "").split("-").map(x => parseInt(x, 16))));
    window.__inFont = ch => ranges.length > 0 && (ch.codePointAt(0) < 32 || ranges.some(([a, b]) => ch.codePointAt(0) >= a && ch.codePointAt(0) <= (b ?? a)));
  });
  const groove = await page.evaluate(() => JSON.stringify(App.P.groove));
  for (const [label, opener, tab, shows] of states) {
    await close();
    if (label === "groove") await page.evaluate(() => Object.assign(App.P.groove, { name: "CLIP B", slots: Array.from({ length: 16 }, (_, i) => i % 3 ? { off: (i % 5 - 2) / 10, v: 0.8 } : null) }));
    await page.evaluate(code => { try { (0, eval)(code); } catch { /* opened above */ } }, opener);
    if (shows) await page.locator(shows).first().waitFor();
    await page.waitForTimeout(60);
    if (tab) { await page.locator("dialog[open]").last().getByRole("button", { name: tab, exact: true }).click(); await page.waitForTimeout(60); }
    const placed = await page.evaluate(() => {
      const d = [...document.querySelectorAll("dialog[open]")].pop(), bad = [], shown = e => e.getClientRects().length > 0;
      if (!d) return bad;
      for (const e of d.querySelectorAll("*")) {
        if (!shown(e) || e.matches("button, input, select, textarea, a, label, canvas, [role=button], [tabindex]") || e.closest("button, label, svg")) continue;
        const s = getComputedStyle(e), b = e.getBoundingClientRect();
        if (b.width < 200 && b.height < 48 && ["Top", "Right", "Bottom", "Left"].every(k => parseFloat(s["border" + k + "Width"]) > 0 && s["border" + k + "Style"] === "solid")
          && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) bad.push("framed like a button: “" + e.textContent.trim().slice(0, 20) + "”");
      }
      const walk = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) for (const ch of n.textContent + (d.dataset.st || "")) if (!window.__inFont(ch)) bad.push("a glyph the font lacks: " + ch);
      for (const l of d.querySelectorAll("label:has(> input[type=checkbox])")) {
        if (!shown(l)) continue;
        const lamp = l.querySelector(":scope > input[type=checkbox]").getBoundingClientRect(), walk = document.createTreeWalker(l, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const range = document.createRange(); range.selectNodeContents(n);
          if (n.textContent.trim() && range.getBoundingClientRect().right <= lamp.left + 1) { bad.push("a name before its lamp: " + l.textContent.trim()); break; }
        }
      }
      for (const row of d.querySelectorAll(".rack-row, .tool-fields, .arr-row, .pf-line, .ast-toolbar, .ast-inspect, .ast-subhead, .il-row, .il-wiring, .il-inspect")) {
        const fields = [...row.children].filter(k => shown(k) && k.matches("button, select, input, label:has(input, select)")).map(k => (k.matches("label") ? k.querySelector("input, select") : k).getBoundingClientRect());
        for (const k of row.querySelectorAll(":scope > :is(b, strong, small, output)")) {
          if (!shown(k) || !k.textContent.trim() || !fields.length) continue;
          const range = document.createRange(); range.selectNodeContents(k);
          const t = range.getClientRects()[0], mid = (t.top + t.bottom) / 2;
          const f = fields.reduce((a, c) => Math.abs((c.top + c.bottom) / 2 - mid) < Math.abs((a.top + a.bottom) / 2 - mid) ? c : a);
          if (Math.abs(mid - (f.top + f.bottom) / 2) > 1.5 && f.bottom > t.top - 30 && f.top < t.bottom + 30) bad.push("“" + k.textContent.trim().slice(0, 20) + "” off the line by " + (mid - (f.top + f.bottom) / 2).toFixed(1) + " px");
        }
      }
      return [...new Set(bad)];
    });
    assert.deepEqual(placed, [], label + ": lamps first, words on the line, no frame on what cannot be clicked, every glyph in the font");
  }
  await close();
  await page.evaluate(was => Object.assign(App.P.groove, JSON.parse(was)), groove);
  assert.equal(await page.evaluate(async () => {
    try { await App.AudioDSP.warp(new AudioBuffer({ length: 64, sampleRate: 44100 }), 0.1); return "no refusal"; } catch (e) { return [...e.message].filter(ch => !window.__inFont(ch)).join(""); }
  }), "", "a stretch out of range is refused in glyphs the font holds (1/8, not a fraction sign)");
  // The audio studio says how its timeline is used in its strip, from the timeline itself, not in amber in its body.
  await page.evaluate(() => App.AudioStudio.open());
  const studio = page.locator("dialog[open]").last();
  assert.equal(await studio.locator(".ast-status").textContent(), "", "the audio studio writes no usage hint into its body");
  await studio.locator("canvas.ast-timeline").hover();
  await page.waitForFunction(() => /DROP AUDIO ON A LANE/.test([...document.querySelectorAll("dialog[open]")].pop()?.dataset.st || ""), null, { timeout: 5000 });
  await close();
  // Audio to notes with no audio yet opens the studio and says what it needs in the console's capitals, as every status does.
  await page.evaluate(() => App.AudioStudio.openTranscription());
  const needs = (await page.locator("dialog[open] .ast-status").last().textContent()).trim();
  assert.ok(/MELODY/.test(needs) && needs === needs.toUpperCase(), "audio to notes without audio asks for a melody in capitals: " + needs);
  await close();
  // Colour by meaning (green carries signal data, amber marks selection and playback): the selected pattern letter and
  // the selected pad are amber, as a selected track, clip or note is; PLAY while playing and the playing song slot are
  // amber; the slot the song starts from is outlined, so it stays apart from the slot playing; a sounding pad is ringed
  // green, over its selection too. The playing states are drawn each frame while the transport runs: they are set here.
  // A value in a panel header has its bar and no frame (a frame says button).
  const held = await page.evaluate(() => ({ chain: [...App.P.chain], song: App.P.song, sel: [App.P.sel.t, App.P.sel.p],
    design: App.P.tracks.map(t => t.syn.design), mode: App.P.tracks.map(t => t.smp.mode) }));
  assert.deepEqual(await page.evaluate(async () => {
    const colour = v => { const i = document.body.appendChild(document.createElement("i")); i.style.color = v; const c = getComputedStyle(i).color; i.remove(); return c; };
    const am = colour("var(--am)"), t1 = colour("var(--t1)"), black = colour("#000"), bad = [], cs = e => getComputedStyle(e);
    App.P.chain = [0, 1, 1, 2]; App.P.song = 1; App.select(App.P.tracks.findIndex(t => t.kind === "kit"), 1); App.refresh();
    await new Promise(r => requestAnimationFrame(r));
    const letter = document.querySelector(".mx-p.sel"), pad = document.querySelector(".pd.on"), other = document.querySelector(".pd:not(.on)");
    const start = document.querySelector(".mx-s .sl.at"), now = [...document.querySelectorAll(".mx-s .sl")].find(s => s !== start && !s.classList.contains("e")), play = document.querySelector("#top .bt.ic");
    if (cs(letter).backgroundColor !== am || cs(letter).color !== black) bad.push("the selected pattern letter is not amber");
    letter.classList.add("cue");
    if (getComputedStyle(letter.querySelector(".pm .v"), "::before").color !== black) bad.push("NEXT on the selected letter is not dark on its amber");
    letter.classList.remove("cue");
    if (cs(pad).backgroundColor !== am) bad.push("the selected pad is not amber");
    if (!start || cs(start).backgroundColor === am || !cs(start).boxShadow.includes(am)) bad.push("the slot the song starts from is not outlined in amber");
    now.classList.add("now"); play.classList.add("on"); pad.classList.add("hit"); other.classList.add("hit");
    if (cs(now).backgroundColor !== am || cs(now).color !== black) bad.push("the playing slot is not amber");
    if (cs(play).backgroundColor !== am) bad.push("PLAY while playing is not amber");
    if (!cs(pad).boxShadow.includes(t1) || !cs(other).boxShadow.includes(t1)) bad.push("a sounding pad is not ringed green");
    start.classList.add("now");
    if (cs(start).backgroundColor !== am || !cs(start).boxShadow.includes(black)) bad.push("the start slot playing is not filled and ringed");
    now.classList.remove("now"); start.classList.remove("now"); play.classList.remove("on"); pad.classList.remove("hit"); other.classList.remove("hit");
    App.select(App.P.tracks.findIndex(t => t.kind === "syn"), 0); App.refresh();
    await new Promise(r => requestAnimationFrame(r));
    for (const v of document.querySelectorAll(":is(#ed, #dv) .hd .pm")) {
      if (!v.getClientRects().length) continue;
      const s = cs(v), name = v.querySelector(".l")?.textContent || "a value";
      if (["Top", "Right", "Bottom", "Left"].some(k => parseFloat(s["border" + k + "Width"]) > 0)) bad.push(name + " in a panel header has a frame");
      if (!v.querySelector(".b")?.getClientRects().length) bad.push(name + " in a panel header has no bar");
    }
    const walk = document.createTreeWalker(document.getElementById("app"), NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) for (const ch of n.textContent) if (!window.__inFont(ch)) bad.push("a glyph the font lacks: " + ch);
    return [...new Set(bad)];
  }), [], "selection and playback are amber, a sounding pad green, a header's value unframed");
  // A module's cells are the panel's ground up to the hairlines: a button or an overview in a cell does not stand on a
  // slab of line colour (IR…, the patch graph's and the key map's summaries). Expanded, names and labels grow with their
  // values as far as the cells allow, every one whole in its cell. A queued pattern says NEXT in its length's place
  // (beside the letter NEXT ran out of the cell). Nothing scrolls.
  await page.evaluate(() => { for (const t of App.P.tracks) { if (t.kind === "syn") t.syn.design = 1; if (t.kind === "smp") t.smp.mode = 3; } App.refresh(); });
  for (const [width, height] of [[1100, 620], [1280, 720], [1366, 768], [1600, 900], [1920, 1080], [2560, 1080]]) {
    await page.setViewportSize({ width, height });
    assert.deepEqual(await page.evaluate(async () => {
      const wait = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), bad = [], px = e => parseFloat(getComputedStyle(e).fontSize);
      const whole = e => { const r = document.createRange(); r.selectNodeContents(e); const t = r.getBoundingClientRect(), b = e.closest(".pm, .pd, .md-t, .mx-p").getBoundingClientRect(); return !t.width || t.left >= b.left - 0.5 && t.right <= b.right + 0.5 && t.top >= b.top - 0.5 && t.bottom <= b.bottom + 0.5; };
      for (const kind of ["syn", "kit", "smp"]) {
        App.select(App.P.tracks.findIndex(t => t.kind === kind), 0); App.refresh();
        for (const view of ["", "dv", "fx"]) {
          App.Workspace.focus(view); await wait();
          const de = document.documentElement;
          if (de.scrollWidth > de.clientWidth || de.scrollHeight > de.clientHeight) bad.push("the page scrolls");
          for (const g of document.querySelectorAll("#dv .md-g, #fx .md-g")) {
            if (!g.getClientRects().length) continue;
            const r = g.getBoundingClientRect(), cells = [...g.children].filter(k => k.getClientRects().length), name = g.parentElement.querySelector(".md-t > span").textContent;
            if (cells.some(k => !/^rgb\(/.test(getComputedStyle(k).backgroundColor))) bad.push(name + ": a cell without the panel's ground");
            const boxes = cells.map(k => k.getBoundingClientRect());
            for (let i = 1; i < 16; i++) for (let j = 1; j < 9; j++) {
              const x = r.left + r.width * i / 16, y = r.top + r.height * j / 9;
              if (document.elementFromPoint(x, y) === g && !boxes.some(k => x >= k.left - 1.5 && x <= k.right + 1.5 && y >= k.top - 1.5 && y <= k.bottom + 1.5)) { bad.push(name + ": line colour inside a cell"); i = j = 99; }
            }
          }
          if (!view) continue;
          for (const pm of document.querySelectorAll(`#${view} .md .pm`)) {
            const l = pm.querySelector(".l"), v = pm.querySelector(".v");
            if (!l || !v || !pm.getClientRects().length || !l.getClientRects().length) continue;
            if (px(v) / px(l) > 1.6) bad.push(view + ": " + l.textContent + " stays " + px(l) + " px under a value of " + px(v));
            for (const t of [l, v]) if (!whole(t)) bad.push(view + " " + kind + ": " + t.textContent + " leaves its cell");
          }
          for (const t of document.querySelectorAll(`#${view} :is(.md-t > span:first-child, .pd span, .pd i)`)) if (t.getClientRects().length && !whole(t)) bad.push(view + " " + kind + ": " + t.textContent + " leaves its cell");
        }
      }
      App.Workspace.focus(""); await wait();
      const p = document.querySelectorAll(".mx-p")[2], b = p.querySelector("b"), range = document.createRange();
      p.classList.add("cue"); range.selectNodeContents(b);
      const lines = new Set([...range.getClientRects()].map(q => Math.round(q.top))).size, next = getComputedStyle(p.querySelector(".pm .v"), "::before").content;
      if (lines !== 1 || !whole(b)) bad.push("a queued pattern's letter leaves its cell");
      if (!/NEXT/.test(next)) bad.push("a queued pattern does not say NEXT");
      p.classList.remove("cue");
      return [...new Set(bad)];
    }), [], "module cells on the panel's ground, expanded labels in proportion and whole, a queued letter in its cell, at " + width + "×" + height);
  }
  await page.evaluate(was => {
    App.P.tracks.forEach((t, i) => { t.syn.design = was.design[i]; t.smp.mode = was.mode[i]; });
    App.Workspace.focus(""); App.P.chain = was.chain; App.P.song = was.song; App.select(...was.sel); App.refresh();
  }, held);
  // The console's font in its canvases. A canvas keeps the glyphs it drew, and the weight the dialogs' canvases write in
  // was asked for only by the first of them, so the arrangement, the audio timeline and the key map came out in a system
  // font. With the font held back (a slow link, a dialog opened at once), every canvas that wrote before it came writes
  // again once it has; the EQ and the key map write in the console's font (the EQ at the console's scale), no system one.
  const slow = await page.context().browser().newContext({ viewport: { width: 1366, height: 768 } });
  try {
    await slow.addInitScript(() => {
      // Whether the face a font writes Latin in has come: WebKit's fonts.check counts a face still on its way as present.
      const fontIn = window.__fontIn = font => {
        if (!/IBM Plex Mono/.test(font)) return document.fonts.check(font);
        const weight = (/(?:^|\s)([1-9]00|bold)\s/.exec(font) || [, "400"])[1], same = w => String(w).replace("normal", "400").replace("bold", "700") === weight.replace("bold", "700");
        const faces = [...document.fonts].filter(f => /IBM Plex Mono/.test(f.family) && same(f.weight) && /^U\+0+-/i.test(f.unicodeRange.trim()));
        return faces.length > 0 && faces.every(f => f.status === "loaded");
      };
      const seen = window.__lettered = new Map(), fill = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (...a) {
        const s = seen.get(this.canvas) || { early: false };
        s.font = this.font; s.ok = fontIn(this.font); s.early ||= !s.ok; seen.set(this.canvas, s);
        return fill.apply(this, a);
      };
    });
    for (const [label, opener] of [["audio studio", "App.AudioStudio.open()"], ["arrangement", "App.Song.open()"], ["track eq", "App.ParametricEQ.open(0)"],
      ["key map", "{const i=App.P.tracks.findIndex(t=>t.kind==='smp');App.select(i,0);App.SamplerLab.zones(i);}"]]) {
      const late = await slow.newPage();
      let send; const fonts = new Promise(r => (send = r));
      await late.route(/\.woff2(\?.*)?$/, async route => { await fonts; await route.fallback(); });
      await late.goto(page.url(), { waitUntil: "domcontentloaded" });
      await late.waitForFunction(() => window.App?.P && document.querySelector("#ed canvas"), null, { timeout: 45000 });
      await late.evaluate(code => (0, eval)(code), opener);
      await late.waitForTimeout(150);
      assert.ok(await late.evaluate(() => [...window.__lettered].some(([c, s]) => c.closest("dialog[open]") && s.early)), label + ": its canvas wrote while the font was held back");
      send();
      await late.waitForFunction(() => window.__fontIn('10px "IBM Plex Mono"') && window.__fontIn('500 10px "IBM Plex Mono"'), null, { timeout: 15000 });
      const wrong = () => late.evaluate(() => [...window.__lettered].filter(([c]) => c.isConnected && c.getClientRects().length).flatMap(([c, s]) => {
        const name = (c.closest("dialog") ? "dialog " : "console ") + (c.getAttribute("class") || c.parentElement.className), out = [];
        if (!s.ok) out.push(name + " kept the glyphs it drew before the font came: " + s.font);
        if (c.closest("dialog") && !/IBM Plex Mono/.test(s.font)) out.push(name + " writes in a system font: " + s.font);
        if (c.closest(".eq-dialog") && parseFloat(s.font.match(/(\d+(\.\d+)?)px/)[1]) !== Math.max(9, Math.round(App.rem))) out.push(name + " writes at a size of its own: " + s.font);
        return out;
      }));
      for (let i = 0; i < 40 && (await wrong()).length; i++) await late.waitForTimeout(100); // a busy machine draws again later
      assert.deepEqual(await wrong(), [], label + ": every canvas writes in the console's font once it has come");
      await late.close();
    }
  } finally { await slow.close(); }
  await page.setViewportSize({ width: 1600, height: 900 });
  console.log("Console rules held in " + audited + " dialog states at three sizes · the editor beside a selection at six · paging, status strip and command window");
};
