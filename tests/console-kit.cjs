/* One language for every control. The value control on the console and the fields in every dialog answer the same
   gestures (drag, wheel, type, right-click reset), a list always opens the console's own menu, every object has a
   right-click menu, and a drag outlines the places that will take it. Driven with real pointer and key events. */
"use strict";
const assert = require("node:assert/strict");

module.exports = async function consoleKit(page) {
  const close = () => page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); App.UI.closeMenu(); App.Workspace.focus(""); });
  const state = fn => page.evaluate(fn);
  const centre = async locator => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  // A drag with real pointer events; `during` runs while the load is in the air.
  const drag = async (from, to, during, modifiers = []) => {
    const a = await centre(from), b = await centre(to);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(a.x + 8, a.y + 8, { steps: 2 });
    for (const key of modifiers) await page.keyboard.down(key);
    await page.mouse.move(b.x, b.y, { steps: 6 });
    if (during) await during();
    await page.mouse.up();
    for (const key of modifiers) await page.keyboard.up(key);
  };
  const wheel = async (locator, notches) => {
    await locator.hover();
    for (let i = 0; i < Math.abs(notches); i++) { await page.mouse.wheel(0, notches > 0 ? -120 : 120); await page.waitForTimeout(20); }
  };
  const menuItem = name => page.locator(".mn").getByRole("menuitem", { name });

  await close();
  await page.setViewportSize({ width: 1600, height: 900 });
  await state(() => { App.P.name = "TO RESET"; App.commit(); App.file("new"); }); // never wait for the opener: a confirmation answers only when it closes
  await page.locator("dialog[open] .confirm-action").click();
  await page.waitForFunction(() => App.P.name === "UNTITLED" && !document.querySelector("dialog[open]"));
  await state(() => { App.P.tracks[0].clips[0] = [{ s: 0, n: 36, l: 1, v: 1, p: 1 }, { s: 4, n: 38, l: 1, v: 0.8, p: 1 }]; App.select(0, 0); App.commit(); App.refresh(); });
  // On a free beat, Shift changes the pen to a selection box without moving the mouse. Neither writes a note.
  const penPoint = await state(() => App.Ed.cellAt(8, 0));
  await page.mouse.move(penPoint.x, penPoint.y);
  const beatPixel = () => state(() => {
    App.Ed.draw();
    const cv = document.querySelector(".ed-b canvas"), r = cv.getBoundingClientRect(), pt = App.Ed.cellAt(8, 0);
    return [...cv.getContext("2d").getImageData((pt.x - r.left) * cv.width / r.width, (pt.y - r.top) * cv.height / r.height, 1, 1).data];
  });
  const preview = await beatPixel();
  await page.keyboard.down("Shift");
  assert.notDeepEqual(await beatPixel(), preview, "Shift clears the pen preview");
  await page.keyboard.up("Shift");
  assert.deepEqual(await beatPixel(), preview, "releasing Shift brings the preview back");
  assert.equal(await state(() => App.P.tracks[0].clips[0].length), 2);
  // Pointing at another clip shows both coordinates but leaves the selected clip in the editor.
  await page.locator(".mx-g .cl").nth(19).hover();
  assert.deepEqual(await state(() => [
    document.querySelector(".mx-n.aim i").textContent, document.querySelector(".mx-p.aim b").textContent,
    App.P.sel.t, App.P.sel.p
  ]), ["03", "D", 0, 0]);
  // Each panel stays reachable from an expanded view, even after the device rebuilds its header.
  await page.locator("#mx .view-toggle").press("Enter");
  for (const id of ["ed", "sg", "fx", "dv"]) {
    await page.locator('#views [aria-controls="' + id + '"]').click();
    assert.equal(await page.locator("#app").getAttribute("data-focus"), id);
    assert.equal(await page.locator("#views [aria-pressed=true]").getAttribute("aria-controls"), id);
  }
  await state(() => App.Dv.build());
  await page.locator("#views button").first().press("Enter");
  assert.ok(await page.locator("#dv .view-toggle").evaluate(el => el === document.activeElement));
  assert.equal(await page.locator("#views").isVisible(), false);
  assert.deepEqual(await state(() => [App.P.sel.t, App.P.sel.p]), [0, 0]);

  /* ── every object answers a right-click with what can be done to it ── */
  const cell = (t, p) => page.locator("#mx .cl").nth(t * 8 + p);
  const head = p => page.locator("#mx .mx-p").nth(p);
  const track = t => page.locator("#mx .mx-n").nth(t);
  await cell(0, 0).click({ button: "right" });
  assert.deepEqual(await page.locator(".mn .mn-i").allTextContents(), ["Duplicate to next free cell", "Clear", "Length, repeat, stretch…", "Batch edit…", "Save to library…"]);
  await menuItem("Duplicate to next free cell").click();
  assert.equal(await state(() => App.P.tracks[0].clips[1].length), 2, "the clip landed in the next free cell");
  assert.deepEqual(await state(() => [App.P.sel.t, App.P.sel.p]), [0, 1]);
  await cell(0, 1).click({ button: "right" });
  await menuItem("Clear").click();
  assert.equal(await state(() => App.P.tracks[0].clips[1].length), 0);
  await page.getByRole("button", { name: "UNDO", exact: true }).click();
  assert.equal(await state(() => App.P.tracks[0].clips[1].length), 2, "clearing is one undo step");
  await cell(0, 2).click({ button: "right" });
  assert.ok(await menuItem("Clear").isDisabled(), "an empty cell has nothing to clear");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".mn").count(), 0);

  await head(1).click({ button: "right", position: { x: 20, y: 10 } });
  await menuItem("Add to song").click();
  await page.waitForFunction(() => App.P.chain.length === 1 && App.P.chain[0] === 1);
  await page.locator("#mx .sl").first().click({ button: "right" });
  await menuItem("Remove from song").click();
  await page.waitForFunction(() => App.P.chain.length === 0);

  await track(4).click({ button: "right" });
  assert.ok((await page.locator(".mn .mn-i.on").textContent()).startsWith("Synth"), "the menu marks the device the track has");
  await menuItem(/^Sampler/).click();
  assert.equal(await state(() => App.P.tracks[4].kind), "smp");
  await page.getByRole("button", { name: "UNDO", exact: true }).click();
  assert.equal(await state(() => App.P.tracks[4].kind), "syn");

  /* ── the pattern length is a value on the pattern letter ── */
  const bars = head(2).locator(".pm"), selectedBefore = await state(() => App.P.sel.p);
  await wheel(bars, 3);
  assert.equal(await state(() => App.P.pats[2].bars), 4);
  assert.equal((await bars.locator(".v").textContent()).trim(), "4 BARS");
  await bars.click({ button: "right" });
  assert.equal(await state(() => App.P.pats[2].bars), 1, "right-click puts a value back");
  assert.equal(await state(() => App.P.sel.p), selectedBefore, "adjusting a length neither selects nor drags the pattern");

  /* ── ALT makes mute and solo exclusive ── */
  const solo = t => page.locator("#mx .mx-b.s").nth(t), mute = t => page.locator("#mx .mx-b.m").nth(t);
  const flags = key => page.evaluate(k => App.P.tracks.map(t => +t[k]).join(""), key);
  await solo(1).click();
  await solo(3).click({ modifiers: ["Alt"] });
  assert.equal(await flags("solo"), "00010000");
  await solo(3).click({ modifiers: ["Alt"] });
  assert.equal(await flags("solo"), "00000000");
  await mute(2).click({ modifiers: ["Alt"] });
  assert.equal(await flags("mute"), "11011111");
  await mute(2).click({ modifiers: ["Alt"] });
  assert.equal(await flags("mute"), "00000000");

  /* ── a drag shows where it can land, Escape calls it off ── */
  let outlined = 0;
  await drag(cell(0, 0), cell(3, 4), async () => {
    outlined = await page.locator(".dt").count();
    assert.equal(await page.locator(".gh").count(), 1, "the load follows the pointer");
    assert.ok(await cell(3, 4).evaluate(e => e.classList.contains("dz")), "the cell under the pointer is lit");
  });
  assert.ok(outlined >= 64, "every cell that takes a clip is outlined: " + outlined);
  assert.equal(await page.locator(".dt, .dz, .gh").count(), 0, "the outlines go when the drag ends");
  assert.equal(await state(() => App.P.tracks[3].clips[4].length), 2);
  {
    const a = await centre(cell(0, 0)), b = await centre(cell(5, 5));
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".dt, .dz, .gh").count(), 0, "Escape ends the drag");
    await page.mouse.up();
    assert.equal(await state(() => App.P.tracks[5].clips[5].length), 0, "and nothing is copied");
  }
  // A device onto another track; a pad onto another pad, ALT swaps.
  await drag(track(1), track(5));
  assert.ok(await state(() => JSON.stringify(App.P.tracks[5].syn) === JSON.stringify(App.P.tracks[1].syn) && App.P.tracks[5].kind === App.P.tracks[1].kind), "the device was copied");
  assert.equal(await state(() => App.P.tracks[5].name), "SYNTH", "the track keeps its name");
  await state(() => App.select(0, 0));
  const pad = i => page.locator("#dv .pd").nth(i);
  await drag(pad(0), pad(2));
  assert.deepEqual(await state(() => App.P.tracks[0].kit.pads.map(p => p.name).slice(0, 3)), ["KICK", "SNARE", "KICK"]);
  await drag(pad(1), pad(3), null, ["Alt"]);
  assert.deepEqual(await state(() => App.P.tracks[0].kit.pads.map(p => p.name).slice(0, 4)), ["KICK", "HAT", "KICK", "SNARE"]);
  await pad(2).click({ button: "right" });
  await menuItem("Back to init sound").click();
  assert.equal(await state(() => App.P.tracks[0].kit.pads[2].name), "CLAP");

  /* ── dialog fields: a list opens the console menu, never the browser's ── */
  await state(() => App.Rack.mixer(1));
  const dialog = page.locator("dialog[open]").last();
  assert.equal(await dialog.locator(".dlg-hd .tg").textContent(), "Mixer routing");
  assert.equal(await dialog.getByRole("button", { name: "Close", exact: true }).count(), 1, "one way out, in the frame");
  const key = () => dialog.locator('select[aria-label="Sidechain key"]'); // the open list is labelled after its field
  assert.deepEqual(await key().evaluate(sel => ["pointerdown", "mousedown"].map(type => {
    const e = new (type === "pointerdown" ? PointerEvent : MouseEvent)(type, { bubbles: true, cancelable: true, button: 0 });
    sel.dispatchEvent(e); return e.defaultPrevented;
  })), [true, true], "the browser's own list is suppressed");
  // The made-up press has no release: end it, or the next real move of the pointer counts as a drag on the list.
  await key().evaluate(sel => sel.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true })));
  await page.mouse.move(2, 2); await page.mouse.up();
  await state(() => App.UI.closeMenu());
  await key().click();
  const list = dialog.locator(".mn");
  await list.waitFor();
  assert.equal(await list.locator(".mn-i").count(), await key().evaluate(sel => sel.options.length), "one row per option");
  assert.equal(await list.locator(".mn-i.on").count(), 1, "the current choice is marked");
  const second = await key().evaluate(sel => sel.options[1].value);
  await list.locator(".mn-i").nth(1).click();
  assert.equal(await key().inputValue(), second);
  assert.equal(await state(() => App.P.rack.strips[1].key), second, "picking fires the field's change");
  await key().click(); await list.waitFor();
  await key().click();
  assert.equal(await list.count(), 0, "pressing the open list's field closes it");
  await key().focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(await key().evaluate(sel => sel.selectedIndex), 2, "arrow keys step a list");
  await page.keyboard.press("Enter");
  await list.waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await list.count(), 0);
  assert.ok(await dialog.isVisible(), "Escape closed the list, not the dialog");
  await wheel(key(), 1);
  assert.equal(await key().evaluate(sel => sel.selectedIndex), 3, "the wheel steps a list");
  await key().click({ button: "right" });
  assert.equal(await key().evaluate(sel => sel.selectedIndex), 0, "right-click returns a field to the value it appeared with, across the dialog's redraws");
  assert.equal(await state(() => App.P.rack.strips[1].key), "off");

  /* ── a number is dragged, wheeled, typed and reset like a console value ── */
  const threshold = () => dialog.getByLabel("Sidechain threshold");
  const start = +(await threshold().inputValue());
  assert.ok(+(await threshold().evaluate(e => getComputedStyle(e).getPropertyValue("--n"))) > 0, "the bar under a number shows where it stands");
  await threshold().hover();
  await page.waitForFunction(() => /DRAG \/ WHEEL \/ ARROWS = ADJUST/.test(document.querySelector("dialog[open]").dataset.st));
  assert.match(await dialog.getAttribute("data-st"), /^Sidechain threshold {2}-?\d/, "the strip names the field and its value");
  // Notches less than 350 ms apart are one turn of the wheel. A busy machine can spread them further: turned again then.
  await state(() => { window.notches = []; addEventListener("wheel", () => window.notches.push(performance.now()), true); });
  let wheeled;
  for (let turn = 0; turn < 8; turn++) {
    await state(() => { window.notches.length = 0; });
    await wheel(threshold(), 3);
    wheeled = +(await threshold().inputValue());
    assert.ok(wheeled > start, "wheel up raises the value: " + start + " to " + wheeled);
    await page.waitForFunction(v => App.P.rack.strips[1].threshold === v, wheeled);
    if (await state(() => window.notches.slice(1).every((t, i) => t - window.notches[i] < 300))) break;
    await page.evaluate(v => { while (App.P.rack.strips[1].threshold !== v) App.doUndo(-1); App.Rack.mixer(1); }, start);
  }
  await state(() => App.doUndo(-1));
  assert.equal(await state(() => App.P.rack.strips[1].threshold), start, "three notches of the wheel are one undo step");
  await state(() => App.doUndo(1));
  assert.equal(await state(() => App.P.rack.strips[1].threshold), wheeled);
  await state(() => App.Rack.mixer(1)); // undo replaced the project under the open editor; a user cannot do that, so open it afresh
  {
    const c = await centre(threshold());
    await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x + 40, c.y, { steps: 4 });
    assert.ok(await threshold().evaluate(e => e.classList.contains("dr")), "the field shows it is being dragged");
    await page.mouse.up();
  }
  const dragged = +(await threshold().inputValue());
  assert.ok(dragged > wheeled, "dragging right raises the value: " + wheeled + " to " + dragged);
  assert.equal(await state(() => App.P.rack.strips[1].threshold), dragged, "the drag is applied when it ends");
  await threshold().click();
  await page.keyboard.type("-12");
  await page.keyboard.press("Enter");
  assert.equal(await state(() => App.P.rack.strips[1].threshold), -12, "a click selects the value for typing");
  await page.mouse.move(4, 4);
  await threshold().click({ button: "right" });
  assert.equal(+(await threshold().inputValue()), -30, "right-click resets a number to the default it names, not to what it happened to show first");
  await page.waitForFunction(() => document.querySelector('dialog[open] input[aria-label="Sidechain threshold"]').classList.contains("df"), null, { timeout: 2000 });
  assert.equal(await state(() => App.P.rack.strips[1].threshold), -30);

  // A number never reaches its editor empty or out of range: empty goes back to the last good value, the rest is pulled in.
  await threshold().fill("");
  await page.keyboard.press("Tab");
  assert.equal(+(await threshold().inputValue()), -30, "an emptied number returns to its last value");
  assert.equal(await state(() => App.P.rack.strips[1].threshold), -30, "and the editor never hears of it");
  await threshold().fill("999");
  await page.keyboard.press("Tab");
  assert.equal(+(await threshold().inputValue()), 0, "a number past its limit stops at the limit");
  assert.equal(await state(() => App.P.rack.strips[1].threshold), 0);
  assert.ok(await state(() => Number.isFinite(App.P.rack.strips[1].threshold)));

  // A drag that leaves the dialog is not a wish to close it; a click on the backdrop is.
  {
    const box = await dialog.boundingBox(), c = await centre(threshold());
    await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(box.x - 30, c.y, { steps: 4 }); await page.mouse.up();
    assert.ok(await dialog.isVisible(), "a drag released on the backdrop leaves the dialog open");
    await page.mouse.click(box.x - 30, box.y + 20);
    assert.equal(await page.locator("dialog[open]").count(), 0, "a click on the backdrop closes it");
  }

  /* ── a list longer than the window breaks into columns instead of scrolling ── */
  await close();
  await page.setViewportSize({ width: 1100, height: 620 });
  await state(() => App.InstrumentLab.tuning());
  await page.locator("dialog[open]").getByLabel("Reference MIDI note").click();
  const long = await page.locator("dialog[open] .mn").evaluate(m => {
    const r = m.getBoundingClientRect(), items = [...m.querySelectorAll(".mn-i")];
    return { n: items.length, cols: m.classList.contains("cols"), inside: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth,
      scrolls: m.scrollHeight > m.clientHeight + 1 || m.scrollWidth > m.clientWidth + 1, columns: new Set(items.map(i => Math.round(i.getBoundingClientRect().left))).size };
  });
  assert.ok(long.n > 100 && long.cols && long.columns > 1 && long.inside && !long.scrolls, "128 choices on one screen: " + JSON.stringify(long));
  await page.keyboard.type("A4");
  assert.equal((await page.locator("dialog[open] .mn .mn-i:focus span").first().textContent()).slice(0, 2), "A4", "typing jumps to a choice");
  await page.keyboard.press("Escape");
  /* ── a dialog button with nothing to act on says why, every edit says what it did, and an editor that applies each
     change at once steps back inside on Ctrl/Cmd Z ── */
  await close();
  {
    const top = () => page.locator("dialog[open]").last();
    const open = async fn => { await close(); await state(fn); await top().waitFor(); return top(); };
    const b = name => top().getByRole("button", { name, exact: true });
    const why = async name => [await b(name).getAttribute("aria-disabled"), await b(name).getAttribute("data-why")];
    const strip = () => top().getAttribute("data-st");
    const undo = async (focus, keys = "Control+z") => { await focus.focus(); await page.keyboard.press(keys); await page.waitForTimeout(60); };

    // Chords: nothing to update, move or remove until there is a chord; the first one cannot go earlier.
    await state(() => { App.P.harmony.chords = []; App.commit(); });
    await open(() => App.Harmony.open());
    assert.deepEqual(await why("Update"), ["true", "NO CHORD YET · INSERT ONE FIRST"]);
    await b("Remove").click({ force: true }); // Playwright waits for a control out of use; the pointer still reaches it
    assert.match(await strip(), /^NO CHORD YET · INSERT ONE FIRST/, "a press on a button out of use says why in the strip");
    await b("Insert").click();
    assert.equal(await b("Update").getAttribute("aria-disabled"), null);
    assert.deepEqual(await why("Earlier"), ["true", "THE FIRST CHORD · NOTHING COMES BEFORE IT"]);
    assert.ok(await b("Apply chords").isVisible(), "the main button is named after the dialog");

    // The replay: an empty one cannot be made what PLAY plays.
    await open(() => App.Live.open("take"));
    assert.deepEqual(await why("Apply replay"), ["true", "THE REPLAY HAS NO LAUNCH · ADD ONE ABOVE FIRST"]);
    assert.equal(await b("Remove").getAttribute("aria-disabled"), "true");
    await b("Add").click();
    assert.equal(await b("Apply replay").getAttribute("aria-disabled"), null);
    assert.equal(await b("Remove").getAttribute("aria-disabled"), null);
    await open(() => App.Live.open());
    assert.deepEqual(await why("Stop all"), ["true", "NOTHING IS PLAYING · LAUNCH A CLIP FIRST"]);

    // Groove: Tap counts only while a capture runs.
    await open(() => App.Groove.open());
    assert.deepEqual(await why("Tap"), ["true", "PRESS CAPTURE GROOVE FIRST · THEN EACH TAP IS ONE HIT"]);
    await b("Capture groove").click();
    assert.equal(await b("Tap").getAttribute("aria-disabled"), null);
    await b("Finish capture").click();

    // Note rules on an empty clip, and a song lane without points.
    await state(() => { App.P.tracks[2].clips[5] = []; App.select(2, 5); App.commit(); });
    await open(() => App.Rules.open());
    assert.deepEqual(await why("Apply rule"), ["true", "THIS CLIP HAS NO NOTES YET · WRITE SOME IN THE EDITOR FIRST"]);
    await state(() => App.select(0, 0));
    await open(() => App.Song.open("automation"));
    assert.equal(await b("Delete point").getAttribute("aria-disabled"), "true");
    await b("Set point").click();
    assert.equal(await b("Delete point").getAttribute("aria-disabled"), null, "a point set is a point selected");
    await b("Delete point").click();
    assert.equal(await b("Delete point").getAttribute("aria-disabled"), "true");
    await b("Tempo & meter").click();
    await b("Set tempo").click();
    assert.match(await top().locator("output.arr-status").textContent(), /^[\d.]+ BPM from bar 1 · Apply arrangement keeps it$/);

    // A phase is not a pitch: its hint reads no note name.
    await open(() => App.Cycles.open());
    await top().getByLabel("Pitch phase", { exact: true }).hover();
    assert.match(await strip(), /^Pitch phase {2}\d+ {4}/, "the phase reads as a number: " + await strip());

    // Track EQ: a gain typed in is one step, and Ctrl/Cmd Z inside takes it back with the dialog still open.
    await open(() => App.ParametricEQ.open(0));
    await top().getByLabel("Gain · dB", { exact: true }).fill("6");
    await top().getByLabel("Gain · dB", { exact: true }).press("Enter");
    assert.equal(await state(() => App.P.rack.strips[0].eq.bands[0].db), 6);
    await undo(top().locator("canvas.eq-spectrum"));
    assert.equal(await state(() => App.P.rack.strips[0].eq.bands[0].db), 0);
    assert.equal(await page.locator("dialog[open]").count(), 1, "the EQ opens again on the project that came back");
    assert.equal(await top().getByLabel("Gain · dB", { exact: true }).inputValue(), "0");
    assert.match(await strip(), /^UNDONE/, "and its strip says what the step took back");
    await undo(top().locator("canvas.eq-spectrum"), "Control+Shift+z");
    assert.equal(await state(() => App.P.rack.strips[0].eq.bands[0].db), 6);
    await state(() => { App.P.rack.strips[0].eq.bands[0].db = 0; App.commit(); });

    // Routing keeps the channel it was on, and an insert added says where it went.
    await open(() => App.Rack.mixer());
    await top().getByLabel("Mixer channel", { exact: true }).selectOption("t1");
    await b("Add insert").click();
    assert.match(await strip(), /^INSERT 1 ADDED · /);
    assert.equal(await state(() => App.P.rack.strips[1].chain.length), 1);
    await undo(b("Add insert"));
    assert.equal(await state(() => App.P.rack.strips[1].chain.length), 0);
    assert.equal(await top().getByLabel("Mixer channel", { exact: true }).inputValue(), "t1", "undo stays on the channel it was on");

    // Modulation: a route added is named, and Ctrl/Cmd Z takes it away again.
    await state(() => App.select(0, 0));
    await open(() => App.Rack.modulate());
    await b("Add route").click();
    assert.match(await strip(), /^ROUTE 1 ADDED TO 01 DRUMS · MACRO 1 TO REVERB SEND/);
    await undo(b("Add route"));
    assert.equal(await state(() => App.P.rack.strips[0].routes.length), 0);
    assert.equal(await page.locator("dialog[open]").count(), 1);

    // Project tuning: a field steps back inside; typed intervals are a draft that Apply intervals keeps.
    await open(() => App.InstrumentLab.tuning());
    const hz = await state(() => App.P.tuning.hz);
    await top().getByLabel("Reference frequency", { exact: true }).fill("432");
    await top().getByLabel("Reference frequency", { exact: true }).press("Enter");
    assert.equal(await state(() => App.P.tuning.hz), 432);
    await undo(b("Apply intervals"));
    assert.equal(await state(() => App.P.tuning.hz), hz);
    await top().getByLabel("Scale intervals", { exact: true }).fill("200.0 400.0 1200.0");
    await top().getByRole("button", { name: "Close", exact: true }).click();
    assert.match(await strip(), /^NOT APPLIED YET: THE EDITED SCALE/, "closing with typed intervals asks first");
    assert.ok(await b("Apply intervals").evaluate(e => e.classList.contains("confirm-action")));
    await b("Apply intervals").click();
    assert.equal(await state(() => App.P.tuning.cents.length), 3);
    assert.match(await strip(), /^SCALE APPLIED · .* · 3 DEGREES · THE PROJECT PLAYS IN IT/);

    // Wavetable: a frame copied says which, and where.
    await open(() => { const i = App.P.tracks.findIndex(t => t.kind === "syn"); App.select(i, 0); App.InstrumentLab.open("table", i); });
    await b("Duplicate frame").click();
    assert.match(await strip(), /^FRAME 1 COPIED TO FRAME 2 · /);
    await close();
  }

  await close();
  await page.setViewportSize({ width: 1600, height: 900 });
  // The up and down MOVE arrows of the editor have a menu of their two moves: a row, or an octave as SHIFT-click does.
  await state(() => { const t = App.P.tracks.findIndex(x => x.kind === "syn"); App.P.tracks[t].clips[7] = [{ s: 0, n: 48, l: 2, v: 0.8, p: 1 }]; App.select(t, 7); App.commit(); App.refresh(); });
  await page.locator('#ed [aria-label="Move one row down"]').click({ button: "right" });
  assert.deepEqual(await page.locator(".mn .mn-i").evaluateAll(b => b.map(e => [e.firstChild.textContent, e.querySelector(".k")?.textContent || ""])), [["Move one row down", ""], ["Move an octave down", "SHIFT-CLICK"]]);
  await menuItem("Move an octave down").click();
  assert.equal(await state(() => App.P.tracks[App.P.sel.t].clips[7][0].n), 36, "the arrow's menu moves the clip an octave");
  await page.locator('#ed [aria-label="Move one row down"]').click({ modifiers: ["Shift"] });
  assert.equal(await state(() => App.P.tracks[App.P.sel.t].clips[7][0].n), 24, "as SHIFT-click on the arrow does");
  await state(() => App.UI.closeMenu());
  await state(() => { App.P.name = "TO RESET"; App.commit(); App.file("new"); }); // never wait for the opener: a confirmation answers only when it closes
  await page.locator("dialog[open] .confirm-action").click();
  await page.waitForFunction(() => App.P.name === "UNTITLED" && !document.querySelector("dialog[open]"));
  /* ── the console by keyboard alone: Tab, focus, keys, names and the map of keys ── */
  {
    // WebKit on a Mac tabs to fields only; Option Tab reaches every control, as Safari's users do.
    const TAB = page.context().browser().browserType().name() === "webkit" ? "Alt+Tab" : "Tab";
    const focused = () => state(() => { const e = document.activeElement; return e === document.body ? "" : (e.closest(".mn") ? "MENU " : "") + (e.getAttribute("aria-label") || e.textContent).trim(); });
    const focusOn = (sel) => page.evaluate((s) => document.querySelector(s).focus(), sel);
    await close();
    // Tab goes through the panels in the order they stand, never onto something hidden, always drawn in amber.
    await focusOn('#top [aria-label="Rename project"]');
    const panels = ["top", "mx", "sg", "ed", "dv", "fx", "st"], walk = [];
    for (let i = 0; i < 150; i++) {
      await page.keyboard.press(TAB);
      const f = await state(() => { const e = document.activeElement, cs = getComputedStyle(e), r = e.getBoundingClientRect();
        return { panel: e.closest("#app > *")?.id, seen: r.width > 2 && r.height > 2 && !e.closest("[hidden]") && cs.visibility !== "hidden", ring: e.matches(":focus-visible") && cs.outlineStyle === "solid" && cs.outlineColor === "rgb(255, 180, 0)" }; });
      if (!f.panel) break;
      walk.push(f);
    }
    assert.ok(walk.length > 120, "Tab reaches the console's controls: " + walk.length);
    assert.deepEqual([...new Set(walk.map((f) => f.panel))], panels.slice(0, [...new Set(walk.map((f) => f.panel))].length), "Tab goes panel by panel as they stand");
    assert.ok(walk.every((f) => f.seen && f.ring), "every stop is on screen with the amber frame");
    // Every control says what it is and whose it is; a switch says its state, a value its unit, a list button its list.
    const names = await state(() => {
      const tab = [...document.querySelectorAll("#app [tabindex='0'], #app button")].filter((e) => e.getClientRects().length && e.tabIndex >= 0);
      const name = (e) => (e.getAttribute("aria-label") || e.textContent).trim(), count = {};
      for (const e of tab) { const k = e.closest("#app > *").id + " " + name(e); count[k] = (count[k] || 0) + 1; }
      return { short: tab.filter((e) => name(e).length < 2).map(name), twice: Object.keys(count).filter((k) => count[k] > 1),
        tog: [...document.querySelectorAll("#app button.tog")].filter((b) => b.getAttribute("aria-pressed") !== String(b.classList.contains("on"))).map(name),
        lanes: ["VEL", "PROB", "RPT"].map((t) => [...document.querySelectorAll("#ed button")].find((b) => b.textContent === t).getAttribute("aria-pressed")),
        kinds: [...document.querySelectorAll("#dv .hd .grp button")].map((b) => b.textContent + "=" + b.getAttribute("aria-pressed")),
        euclid: [...document.querySelectorAll("#ed button.mnu")].every((b) => b.getAttribute("aria-haspopup") === "menu"),
        tempo: document.querySelector("#top .pm.bpm").getAttribute("aria-valuetext"), level: document.querySelector("#mx .pm.c[data-midi-target=vol]").getAttribute("aria-label") + " = " + document.querySelector("#mx .pm.c[data-midi-target=vol]").getAttribute("aria-valuetext") };
    });
    assert.deepEqual([names.short, names.twice, names.tog], [[], [], []], "no nameless, twin or silent control");
    assert.deepEqual([names.lanes, names.euclid], [["true", "false", "false"], true]);
    assert.ok(names.kinds.some((k) => k.endsWith("=true")) && names.kinds.every((k) => /=(true|false)$/.test(k)), names.kinds.join());
    assert.equal(names.tempo, "120.0 BPM");
    assert.match(names.level, /^TRACK LEVEL · 01 \w+ = -?[\d.]+ DB$/);
    // A focused value: the arrows step it (SHIFT finer), Enter types it, Escape keeps it, SPACE stays the transport,
    // and SHIFT F10 does what a right-click does.
    await focusOn("#top .pm.bpm");
    await page.keyboard.press("ArrowUp"); await page.keyboard.press("Shift+ArrowUp");
    assert.equal(await state(() => App.P.bpm), 121.1);
    await page.keyboard.press("Enter");
    await page.keyboard.type("a90");
    assert.equal(await state(() => document.querySelector("input.ed")?.value), "a90", "typed keys go into the entry, no note");
    await page.keyboard.press("Escape");
    assert.deepEqual([await state(() => App.P.bpm), await focused()], [121.1, "TEMPO"], "Escape keeps the value and the focus");
    await page.keyboard.press("Enter"); await page.keyboard.type("133"); await page.keyboard.press("Enter");
    assert.deepEqual([await state(() => App.P.bpm), await focused()], [133, "TEMPO"]);
    await page.keyboard.press("Space");
    await page.waitForFunction(() => App.Seq.playing);
    await page.keyboard.press("Space");
    await page.waitForFunction(() => !App.Seq.playing);
    assert.equal(await focused(), "TEMPO", "SPACE plays and stops with a value focused");
    await page.keyboard.press("Shift+F10");
    assert.deepEqual([await state(() => App.P.bpm), await state(() => !!document.querySelector(".mn"))], [120, false], "SHIFT F10 resets a value");
    // A list by keyboard: Enter opens it, the arrows move, Enter picks, Escape closes; the focus comes back each time.
    await focusOn("#top .pm.sig");
    await page.keyboard.press("Enter");
    assert.equal(await focused(), "MENU 4/4");
    assert.equal(await state(() => document.activeElement.getAttribute("aria-current")), "true", "the list says which choice is current");
    await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter");
    assert.deepEqual([await state(() => document.querySelector("#top .pm.sig .v").textContent), await focused()], ["5/4", "TIME SIGNATURE · 5/4"]);
    await state(() => App.doUndo(-1));
    await focusOn('#top [aria-label="File"]');
    await page.keyboard.press("Enter"); await page.keyboard.press("ArrowDown");
    assert.equal(await focused(), "MENU Open file…CTRL/CMD O");
    await page.keyboard.press("Escape");
    assert.deepEqual([await focused(), await state(() => !!document.querySelector(".mn"))], ["File", false]);
    // SHIFT F10 opens a button's menu: what ALT-click does on M is reached without the mouse.
    await focusOn("#mx .mx-b.m");
    await page.keyboard.press("Shift+F10");
    assert.match(await focused(), /^MENU /);
    assert.ok((await page.locator(".mn .mn-i").allTextContents()).some((t) => /others/i.test(t)));
    await page.keyboard.press("Escape");
    assert.match(await focused(), /^Mute /);
    // A dialog takes the focus, keeps Tab inside both ways round, and gives the focus back when it closes.
    await page.evaluate(() => [...document.querySelectorAll("#mx button")].find((b) => /BATCH/.test(b.textContent)).focus());
    await page.keyboard.press("Enter");
    await page.waitForSelector("dialog[open]");
    const inDialog = () => state(() => !!document.activeElement.closest("dialog[open]"));
    assert.ok(await inDialog(), "the dialog has the focus");
    for (let i = 0; i < 30; i++) { await page.keyboard.press(TAB); assert.ok(await inDialog(), "Tab stays in the dialog"); }
    for (let i = 0; i < 30; i++) { await page.keyboard.press("Shift+" + TAB); assert.ok(await inDialog(), "Shift Tab stays in the dialog"); }
    await page.keyboard.press("Escape");
    // The focus comes back in the dialog's close event, a task after it stops being open: wait for that, not the attribute.
    await page.waitForFunction(() => !document.querySelector("dialog.console-dialog"));
    assert.equal(await focused(), "BATCH EDIT…", "closing gives the focus back");
    await page.keyboard.press(TAB);
    assert.deepEqual([await focused(), await state(() => document.querySelector(".st-h").textContent)], ["PHRASE…", await state(() => [...document.querySelectorAll("#mx button")].find((b) => /PHRASE/.test(b.textContent)).dataset.tip)], "the status line follows the keyboard's focus");
    // Once a dialog has closed, a browser says again what lies under the pointer at rest: the line stays with the keyboard's
    // control (it went back to its idle hint), and follows the pointer when that moves.
    const rest = await page.locator("#mx .mx-p").nth(0).boundingBox();
    await state(() => addEventListener("pointermove", (e) => (window.rests = { bubbles: true, screenX: e.screenX, screenY: e.screenY, clientX: e.clientX, clientY: e.clientY }), true));
    await page.mouse.move(rest.x + 20, rest.y + 10);
    await page.keyboard.press("Shift+" + TAB); await page.keyboard.press(TAB);
    const hinted = () => state(() => [document.activeElement.textContent, document.querySelector(".st-h").textContent]), keys = await hinted();
    await state(() => document.elementFromPoint(window.rests.clientX, window.rests.clientY).dispatchEvent(new PointerEvent("pointerover", window.rests)));
    assert.deepEqual([keys[0], await hinted()], ["PHRASE…", keys], "a pointer at rest takes no hint from the keyboard");
    await state(() => { const under = document.elementFromPoint(window.rests.clientX, window.rests.clientY); under.dispatchEvent(new WheelEvent("wheel", { bubbles: true })); under.dispatchEvent(new PointerEvent("pointerover", window.rests)); });
    assert.notEqual((await hinted())[1], keys[1], "what the wheel brings under it says what it is");
    await page.keyboard.press("Shift+" + TAB); await page.keyboard.press(TAB);
    assert.deepEqual(await hinted(), keys);
    await page.mouse.move(rest.x + 24, rest.y + 12); await page.mouse.move(rest.x + rest.width + 200, rest.y + 200); await page.mouse.move(rest.x + 20, rest.y + 10);
    assert.notEqual((await hinted())[1], keys[1], "a pointer that moves does");
    // The map of keys is true: the keys it lists play, and the keyboard's own keys are on it.
    const map = await state(async () => { App.Finder.open(); await new Promise((r) => setTimeout(r, 50));
      const rows = Object.fromEntries([...document.querySelectorAll(".find-map .find-option")].map((o) => [o.querySelector("strong").textContent, o.querySelector("small").textContent]));
      document.querySelector("dialog.find-dialog").close(); return rows; });
    assert.deepEqual([map["Play notes"], map["Right-click by key"], map["Run the dialog"], map["Any value"], map["Type a value"]],
      ["A–; · W E T Y U O P", "SHIFT F10", "CTRL/CMD ENTER", "DRAG · WHEEL · ARROWS", "CLICK IT · ENTER"]);
    await state(() => { const t = App.P.tracks.findIndex((x) => x.kind === "syn"); App.select(t, 0); window.__notes = []; const on = App.noteOn; App.noteOn = (n, ...a) => (window.__notes.push(n), on(n, ...a)); window.__on = on; document.activeElement.blur(); });
    for (const key of ["a", "k", "l", ";", "o", "p"]) { await page.keyboard.down(key); await page.keyboard.up(key); }
    assert.deepEqual(await state(() => { App.noteOn = window.__on; return window.__notes.map((n) => n - window.__notes[0]); }), [0, 12, 14, 16, 13, 15], "A K L ; O P play C C D E C# D#");
    // CTRL/CMD D says where the copy landed, as every edit does.
    await state(() => { App.P.tracks[App.P.sel.t].clips[0] = [{ s: 0, n: 60, l: 1, v: 1, p: 1 }, { s: 4, n: 62, l: 1, v: 1, p: 1 }]; App.commit(); App.refresh(); });
    await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.press("ControlOrMeta+d");
    assert.equal(await state(() => document.querySelector(".st-m").textContent), "2 NOTES COPIED, THE FIRST TO 1.3.1 · THE COPY IS SELECTED · UNDO REVERTS");
    await page.keyboard.press("Escape");
    // LIVE: what SHIFT-click does to a clip is in the clip's menu, for a finger and for the keyboard.
    await state(() => App.Live.open());
    await page.waitForSelector("dialog.pf-dialog[open]");
    assert.equal(await page.locator("dialog[open] .pf-grid > button").first().getAttribute("aria-label"), "Launch column A on every track");
    const clip = page.locator('dialog[open] [aria-label="Launch track 3 clip C"]');
    await clip.click({ button: "right" });
    assert.deepEqual(await page.locator(".mn .mn-i").evaluateAll((b) => b.map((e) => [e.firstChild.textContent, e.querySelector(".k")?.textContent || "", !!e.dataset.tip])), [["Launch", "", true], ["Set its loop length", "SHIFT-CLICK", true]]);
    await page.keyboard.press("Escape");
    await clip.focus();
    await page.keyboard.press("Shift+F10"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter");
    assert.deepEqual([await focused(), await page.locator("dialog[open] .pf-line b").first().textContent(), await state(() => App.P.performance.source)], ["Clip loop · steps", "03/C", "arrangement"], "the loop field is aimed at the clip and nothing launched");
    await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.type("12"); await page.keyboard.press(TAB);
    assert.equal(await state(() => App.P.performance.loops[2][2]), 12, "the loop typed lands on that clip");
    assert.match(await page.locator("dialog[open]").getAttribute("data-st"), /LOOP · STEPS NOW SETS 03\/C/);
    await close();
    await state(() => { App.P.performance.loops[2][2] = 0; App.commit(); });
  }

  /* ── one word for one thing: a lane is named alike in every editor that draws it, the chord dialog is the chord track
     its lamp and messages speak of, a list of passes is called what it holds, and a lamp says one track in the singular ── */
  await close();
  {
    const top = () => page.locator("dialog[open]").last();
    const open = async fn => { await close(); await state(fn); await top().waitFor(); return top(); };
    const options = (label) => top().getByLabel(label, { exact: true }).evaluate((s) => [...s.options].map((o) => o.textContent));
    assert.deepEqual(await state(() => ["vol", "filter", "cutoff"].map((k) => App.Automation.label(k))), ["Level", "Low-pass", "Voice cutoff"]);
    // A track is numbered as its name shows it, a type's three letters are spelled out, and no hint only repeats a name.
    assert.match(await state(() => document.querySelectorAll("#mx .mx-n")[1].dataset.tip), /^TRACK 02 · /);
    assert.ok(await state(() => [...document.querySelectorAll("#mx .mx-k")].every((k, i) => k.textContent + " " + k.dataset.tip.split(" · ")[0] === { syn: "SYN SYNTH", kit: "DRM DRUMS", smp: "SMP SAMPLER" }[App.P.tracks[i].kind])), "each type's letters are spelled out in its hint");
    assert.match(await state(() => [...document.querySelectorAll("#sg [data-tip]")].map((e) => e.dataset.tip).find((t) => t.startsWith("SPECTROGRAM"))), /^SPECTROGRAM · FREQUENCY UP, TIME ACROSS/);
    await open(() => App.Operations.open());
    await top().getByRole("button", { name: "Clean up", exact: true }).click();
    await top().getByLabel("Operation", { exact: true }).selectOption("clear");
    await top().getByLabel("Material", { exact: true }).selectOption("curves");
    assert.deepEqual((await options("Automation lane")).slice(1, 7), ["Level", "Pan", "Low-pass", "Delay send", "Reverb send", "Voice cutoff"], "batch edit names each lane as the editor does");
    await state(() => { const P = App.P; P.harmony.chords = [{ root: 0, type: "maj", bars: 1 }, { root: 7, type: "min", bars: 2 }]; P.harmony.follow = P.harmony.follow.map((_, i) => (i === 1 ? "root" : "off")); App.commit(); App.refresh(); });
    await open(() => App.Harmony.open());
    assert.equal(await top().getAttribute("aria-label"), "Chord track");
    assert.deepEqual((await options("Chord progression")).map((t) => t.replace(/\s+/g, " ")), ["BAR 01 C maj 1 bar", "BAR 02 G min 2 bars"]);
    assert.equal(await top().locator(".pf-line output").first().textContent(), "3 bars", "the progression is as long as three bars");
    await top().getByRole("button", { name: "Remove", exact: true }).click();
    assert.equal(await top().locator(".dlg-body > output").last().textContent(), "C maj removed · Apply chords keeps it");
    await close();
    assert.match(await state(() => document.querySelector('[data-has="chords"]').dataset.note), /^TRACK 02 FOLLOWS THE CHORD TRACK: ITS NOTES ARE MOVED/);
    await state(() => { App.P.harmony.chords = []; App.P.harmony.follow.fill("off"); App.P.groove.slots = []; App.P.groove.name = ""; App.commit(); App.refresh(); });
    await open(() => App.Groove.open());
    const apply = top().getByRole("button", { name: "Apply groove", exact: true });
    assert.deepEqual([await apply.getAttribute("aria-disabled"), await apply.getAttribute("data-why")], ["true", "NO TEMPLATE YET · PRESS FROM CLIP OR CAPTURE GROOVE"]);
    await state(() => { App.P.tracks[App.P.sel.t].clips[App.P.sel.p] = [{ s: 0, n: 60, l: 1, v: .9, p: 1 }]; App.commit(); });
    await open(() => App.Groove.open());
    await top().getByRole("button", { name: "From clip", exact: true }).click();
    assert.equal(await top().getByRole("button", { name: "Apply groove", exact: true }).getAttribute("aria-disabled"), null, "a template makes it usable");
    await open(() => App.Rules.open());
    assert.equal(await top().locator("label.tool-field", { has: page.getByLabel("Heard pass") }).evaluate((l) => l.firstChild.textContent), "Heard pass");
    assert.deepEqual(await options("Rule target"), ["0 selected notes", "All 1 note of the clip"]);
    await close();
    // A cycle's step field says what a step holds, with an example; its hint is no longer replaced by a shorter one.
    const was = await state(() => [App.P.sel.t, App.P.sel.p]);
    await state(() => App.select(App.P.tracks.findIndex((t) => t.kind === "syn"), App.P.sel.p));
    await open(() => App.Cycles.open());
    assert.equal(await top().getByLabel("Pitch steps", { exact: true }).getAttribute("data-tip"), "Note names or MIDI keys, as C4 D#4 or 60 · a dash is a rest · space between · for example C3 E3 G3 -");
    await close();
    await page.evaluate(([t, p]) => App.select(t, p), was);
    await state(() => { App.P.tracks[App.P.sel.t].clips[App.P.sel.p] = []; App.P.groove.slots = []; App.P.groove.name = ""; App.commit(); App.refresh(); });
  }

  console.log("Console kit · object menus, the MOVE arrows' octave, pattern length, exclusive mute and solo, drags with outlined targets, console lists and number gestures in dialogs, columned menus");
};
