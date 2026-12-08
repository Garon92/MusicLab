/* The console on a phone held sideways (pocket.js, pocket.css), driven with a finger at the four phone sizes: every
   panel is reached from the rail, a beat is tapped into the grid and heard on the output, a value is slid with a finger,
   a held finger opens an object's menu and deletes a note, a dialog fills the screen and closes, App.back() closes the
   top-most thing and says when nothing was open, the beat is saved and exported from FILE, and nothing overflows. Upright,
   the console asks to be turned.
   A finger is spoken to as a finger: no hint, message or dialog strip seen on the way names a click, SHIFT, ALT, CTRL, the
   wheel or ESC, and FIND gives the finger's way. A value takes a sideways slide, so a swipe up or down scrolls the panel; a
   double tap renames a track; the row names play and record with REC; held, M and S, SELECT, a pad and an ARRANGE slot
   offer what a key does with a mouse; the whole song fits the screen and a slot moves to the other row; the status line
   keeps its words whole. On a pitched track a slide up or down from an empty step scrolls the rows.
   A tablet gets the whole console, played the same way: see the end.
   Touches go through the DevTools protocol in Chromium (real touch input, holds and slides); other engines tap only. */
"use strict";
const assert = require("node:assert/strict");

const PHONES = [[824, 384], [800, 360], [780, 360], [915, 412]]; // a Galaxy S23 Ultra first, the main one
const PANELS = ["mx", "song", "ed", "dv", "fx", "sg"];
// What a mouse or a keyboard does, where a finger is meant: a CLICK that is not the metronome (THE CLICK, CLICK ON or OFF,
// a part that ends with it), SHIFT, ALT, CTRL, CMD, the wheel and ESC.
const DESK = /(?<!THE |ONE )\bCLICKS?\b(?!\s+(?:ON|OFF)\b|\s*(?:$|·|\s\s))|SHIFT|\bALT\b|CTRL|CMD|\bWHEEL\b|\bESC\b/i;

module.exports = async function mobileConsole(reference) {
  const browser = reference.context().browser(), engine = browser.browserType().name(), chromium = engine === "chromium";
  const url = new URL(reference.url()); url.search = ""; url.hash = "";
  const seen = [];

  async function phone([width, height], upright = false, scale = 3) {
    const viewport = upright ? { width: height, height: width } : { width, height };
    const context = await browser.newContext({ viewport, deviceScaleFactor: scale, hasTouch: true, ...(engine !== "firefox" && { isMobile: true }), acceptDownloads: true });
    const page = await context.newPage(), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.setDefaultTimeout(8000);
    await page.goto(url.href);
    await page.waitForFunction(() => window.App?.P && document.querySelector("#ed canvas") && document.fonts.status === "loaded");
    // Every hint, message and dialog strip shown after a finger's press is kept, to be read for a mouse's words.
    await page.evaluate(() => {
      const seen = (window.saidToFinger = new Set()), st = document.getElementById("st");
      const keep = () => {
        if (!App.UI.touch) return;
        for (const e of st.querySelectorAll(".st-h, .st-m")) if (e.textContent) seen.add(e.textContent);
        for (const d of document.querySelectorAll("dialog.console-dialog[open]")) if (d.dataset.st) seen.add(d.dataset.st);
      };
      new MutationObserver(keep).observe(st, { childList: true, subtree: true, characterData: true });
      new MutationObserver(keep).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-st"] });
    });
    const cdp = chromium ? await context.newCDPSession(page) : null;
    const touch = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y]) => ({ x, y, radiusX: 4, radiusY: 4, force: 1 })) });
    const center = async (loc) => { const b = await loc.boundingBox(); assert.ok(b, "on screen"); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const finger = {
      tap: async (x, y) => { if (!cdp) { await page.touchscreen.tap(x, y); return; } await touch("touchStart", [[x, y]]); await page.waitForTimeout(30); await touch("touchEnd", []); await page.waitForTimeout(40); },
      hold: async (x, y) => { await touch("touchStart", [[x, y]]); await page.waitForTimeout(750); await touch("touchEnd", []); await page.waitForTimeout(60); },
      slide: async (x, y, dx, dy, rest = 0) => {
        await touch("touchStart", [[x, y]]); if (rest) await page.waitForTimeout(rest);
        for (let i = 1; i <= 12; i++) { await touch("touchMove", [[x + (dx * i) / 12, y + (dy * i) / 12]]); await page.waitForTimeout(16); }
        await touch("touchEnd", []); await page.waitForTimeout(60);
      },
      // A quick tap that wanders a few pixels before it lifts, well inside the hold's half second.
      wobble: async (x, y, dx, dy) => {
        await touch("touchStart", [[x, y]]);
        for (let i = 1; i <= 3; i++) await touch("touchMove", [[x + (dx * i) / 3, y + (dy * i) / 3]]);
        await touch("touchEnd", []); await page.waitForTimeout(60);
      },
    };
    finger.press = async (loc) => finger.tap(...(await center(loc)));
    return { context, page, errors, finger, center };
  }
  const said = (page) => page.evaluate(() => document.querySelector(".st-m").textContent);
  // The words on the status line are whole: the engine's readout gives way to a hint or a message that needs the room.
  const whole = (page) => page.evaluate(() => {
    const w = document.querySelector("#st .st-m:not(:empty)") || document.querySelector("#st .st-h");
    return w.scrollWidth > w.clientWidth + 1 ? [w.textContent + " " + w.scrollWidth + ">" + w.clientWidth] : [];
  });
  const menu = (page) => page.evaluate(() => [...document.querySelectorAll(".mn .mn-i")].map((b) => b.textContent + (b.getAttribute("aria-disabled") ? " (off)" : "")));
  // Nothing wider or taller than the screen: the page, the console's frame, the transport row and the rail.
  const fits = (page) => page.evaluate(() => {
    const d = document.documentElement, out = [];
    if (d.scrollWidth > innerWidth || d.scrollHeight > innerHeight) out.push("page " + d.scrollWidth + "×" + d.scrollHeight);
    for (const sel of ["#app", "#top", "#st", "#pk-rail"]) {
      const e = document.querySelector(sel), r = e.getBoundingClientRect();
      if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(sel + " outside the screen");
      if (sel !== "#app" && e.scrollWidth > e.clientWidth + 1) out.push(sel + " cut " + e.scrollWidth + ">" + e.clientWidth);
    }
    return out;
  });
  // Every control a finger presses in the frame and in the panel in view is at least 40 px each way.
  const small = (page) => page.evaluate(() => {
    const panel = document.querySelector("#app > section:not([hidden])");
    const hits = [...document.querySelectorAll("#top .bt, #top .pm, #pk-rail .bt")].concat([...panel.querySelectorAll(".bt, .pm, .cl, .sl, .pd, .pk-pat, .mx-b, .mx-n")]);
    return hits.filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden").map((e) => [e, e.getBoundingClientRect()])
      .filter(([e, r]) => r.width && (r.height < 39.5 || r.width < 39.5)).map(([e, r]) => (e.getAttribute("aria-label") || e.textContent.trim()).slice(0, 24) + " " + Math.round(r.width) + "×" + Math.round(r.height));
  });

  for (const size of PHONES) {
    const at = " at " + size.join(" × ");
    const { context, page, errors, finger, center } = await phone(size);
    try {
      assert.ok(await page.evaluate(() => document.documentElement.classList.contains("pocket") && App.Pocket.on()), "a phone held sideways gets the pocket layout" + at);
      // The transport row keeps what plays, records, undoes and files the work, and FIND and KIDS.
      for (const name of [/^PLAY$/, /^REC$/, /^UNDO$/, /^REDO$/, /^FILE$/, /^FIND$/, /^KIDS$/]) {
        const b = page.locator("#top .bt").filter({ hasText: name, visible: true });
        assert.equal(await b.count(), 1, String(name) + " in the transport row" + at);
      }
      assert.ok(await page.locator("#top .pos").isVisible() && await page.locator("#top .pm.bpm").isVisible(), "the position and the tempo too" + at);
      for (const gone of [".logo", ".cap", ".tape", ".midi"]) assert.equal(await page.locator("#top " + gone).filter({ visible: true }).count(), 0, gone + " is left out" + at);

      // Every panel from the rail, each alone and in full, with nothing cut and every target a finger wide.
      for (const id of PANELS) {
        await finger.press(page.locator('#pk-rail [data-view="' + id + '"]'));
        await page.waitForFunction((id) => App.Pocket.view() === id, id);
        const shown = await page.evaluate(() => [...document.querySelectorAll("#app > section:not([hidden])")].map((e) => e.id));
        assert.deepEqual(shown, [id === "song" ? "mx" : id], "one panel at a time: " + id + at);
        assert.deepEqual(await fits(page), [], "nothing overflows in " + id + at);
        assert.deepEqual(await small(page), [], "every target in " + id + " is 40 px or more" + at);
        assert.equal(await page.locator('#pk-rail [data-view="' + id + '"]').getAttribute("aria-pressed"), "true");
        assert.deepEqual(await whole(page), [], "the status line keeps the words of " + id + " whole" + at);
        if (id === "song") assert.ok(await page.evaluate(() => { const m = document.getElementById("mx"); return m.scrollHeight <= m.clientHeight + 1; }), "the whole song, 32 slots, fits the screen" + at);
      }
      // SONG holds the song's own settings, moved from the transport row, and the patterns to add.
      await finger.press(page.locator('#pk-rail [data-view="song"]'));
      for (const sel of [".nm", ".pm.swing", ".pm.sig", ".pm.key", ".pm.scale", ".clk", ".tapc"]) assert.ok(await page.locator("#mx .pk-proj " + sel).isVisible(), sel + " in SONG" + at);
      await finger.press(page.locator("#mx .pk-pat").nth(1));
      assert.deepEqual([await page.evaluate(() => App.P.chain.join()), await said(page)], ["1", "ADDED B TO SONG · SLOT 01 · SONG MODE ON · PLAY STARTS AT SLOT 01"], "a tapped letter joins the song" + at);
      if (chromium) {
        // The slots stand on two rows, and a slot is carried to a slot on the other row.
        await page.evaluate(() => { for (let i = 0; i < 17; i++) App.Song.insert(App.P.chain.length, 2 + (i % 5)); });
        const [[ax, ay], [bx, by]] = [await center(page.locator("#mx .mx-s .sl").nth(0)), await center(page.locator("#mx .mx-s .sl").nth(17))];
        assert.ok(by > ay + 30, "slot 18 is on the second row" + at);
        await finger.slide(ax, ay, bx - ax, by - ay);
        assert.ok(await page.evaluate(() => App.P.chain.indexOf(1) >= 16), "slot 01 moved to the second row" + at + ": " + await page.evaluate(() => App.P.chain.join()));
        await page.evaluate(() => { while (App.P.chain.length) App.Song.remove(0); App.Song.insert(0, 1); });
      }

      // A beat tapped into the drum grid: one bar a page, a note per tap.
      await finger.press(page.locator('#pk-rail [data-view="ed"]'));
      await page.evaluate(() => { App.Song.remove(0); App.select(0, 0); });
      const beat = [[0, 0], [4, 0], [8, 0], [12, 0], [4, 1], [12, 1], [2, 3], [6, 3], [10, 3], [14, 3]];
      for (const [s, r] of beat) { const c = await page.evaluate(([s, r]) => App.Ed.cellAt(s, r), [s, r]); await finger.tap(c.x, c.y); }
      assert.equal(await page.evaluate(() => App.P.tracks[0].clips[0].map((n) => n.s + ":" + n.n).join(" ")), "0:36 2:39 4:36 4:37 6:39 8:36 10:39 12:36 12:37 14:39", "a note per tap" + at);
      assert.equal(await page.evaluate(() => App.Ed.range().end - App.Ed.range().start), 16, "a page is one bar" + at);

      // Played: PLAY is pressed with a finger, and the output meter reads what the drums send.
      await finger.press(page.locator("#top .bt.ic"));
      await page.waitForFunction(() => App.Seq.playing && App.E?.ctx.state === "running");
      await page.waitForFunction(() => { const b = new Float32Array(1024); App.E.mL.getFloatTimeDomainData(b); return b.some((v) => Math.abs(v) > 0.01); }, null, { timeout: 6000 });
      await page.waitForFunction(() => document.querySelector("#top .omv").textContent !== "-INF");
      // The engine's readout says what its numbers are, and counts one voice as one.
      await page.waitForFunction(() => document.querySelector("#st .st-s").dataset.tip);
      assert.match(await page.locator("#st .st-s").textContent(), / · (?:1 VOICE|(?!1 )\d+ VOICES)$/, "the readout counts its voices" + at);
      assert.match(await page.locator("#st .st-s").getAttribute("data-tip"), /^AUDIO ENGINE · SAMPLE RATE · OUTPUT LATENCY TO THE SPEAKERS( · DSP LOAD OF THE AUDIO THREAD)? · VOICES SOUNDING NOW$/);

      if (chromium) {
        // A held finger is the right-click: on a note it deletes the note, and the press draws nothing.
        const hat = await page.evaluate(() => App.Ed.cellAt(14, 3));
        await finger.hold(hat.x, hat.y);
        assert.equal(await said(page), "HAT AT 1.4.3 DELETED · UNDO REVERTS", "a held note goes" + at);
        assert.equal(await page.evaluate(() => App.P.tracks[0].clips[0].length), 9);
        // A finger that rests on an empty step before it stretches the note keeps the note: that hold is no right-click.
        const [from, to] = await page.evaluate(() => [App.Ed.cellAt(1, 2), App.Ed.cellAt(3, 2)]);
        await finger.slide(from.x, from.y, to.x - from.x, 0, 700);
        assert.equal(await page.evaluate(() => App.P.tracks[0].clips[0].filter((n) => n.n === 38).map((n) => n.s + "/" + n.l).join()), "1/3", "a rested note is stretched, not lost" + at);
        // A level slid with a finger, one undo step; held still, it goes back to where it starts and types nothing.
        await finger.press(page.locator('#pk-rail [data-view="mx"]'));
        const level = page.locator('#mx [data-midi-target=vol][data-midi-track="1"]');
        const [lx, ly] = await center(level), before = await page.evaluate(() => App.P.tracks[1].vol);
        await finger.slide(lx, ly, 60, 0);
        const after = await page.evaluate(() => App.P.tracks[1].vol);
        assert.ok(after > before, "a level slides with a finger" + at + ": " + before + " → " + after);
        await finger.hold(lx, ly);
        assert.deepEqual([await page.evaluate(() => App.P.tracks[1].vol), await page.locator("input.ed").count()], [before, 0], "held still, it is reset, not typed" + at);
        // A clip's menu by a held finger, closed by back.
        await page.evaluate(() => document.getElementById("mx").scrollTop = 0);
        const [cx, cy] = await center(page.locator("#mx .cl").nth(2));
        await finger.hold(cx, cy);
        assert.ok(await page.locator(".mn").getByRole("menuitem", { name: "Duplicate to next free cell" }).isVisible(), "a held clip opens its menu" + at);
        assert.deepEqual(await page.evaluate(() => [App.back(), !!document.querySelector(".mn")]), [true, false], "back closes the menu" + at);
      }

      // A tap on the selected clip opens it in EDIT; back goes to CLIPS, then says nothing was open.
      await finger.press(page.locator('#pk-rail [data-view="mx"]'));
      await page.evaluate(() => document.getElementById("mx").scrollTop = 0);
      await finger.press(page.locator("#mx .cl.sel"));
      assert.equal(await page.evaluate(() => App.Pocket.view()), "ed", "a selected clip tapped again opens EDIT" + at);
      assert.deepEqual(await page.evaluate(() => [App.back(), App.Pocket.view(), App.back()]), [true, "mx", false], "back leaves EDIT, then has nothing to close" + at);

      // A dialog fills the screen and closes by back; a finger's tap leaves its text fields alone, so no keyboard.
      await finger.press(page.locator("#top .bt", { hasText: /^FIND$/ }));
      await page.waitForSelector("dialog.find-dialog[open]");
      assert.deepEqual(await page.evaluate(() => { const r = document.querySelector("dialog[open]").getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), document.activeElement.tagName]; }),
        [0, 0, size[0], size[1], "DIALOG"], "FIND fills the screen, its field unfocused" + at);
      // FIND gives the finger's way to each tool and leaves out what a finger cannot do.
      const map = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".find-map .find-option")].map((o) => [o.querySelector("strong").textContent, o.querySelector("small").textContent])));
      assert.deepEqual([map["Object menu"], map["Any value"], map["Rename"], map["Mute / solo alone"], map["Select all notes"], "Fine adjustment" in map], ["HOLD", "SLIDE SIDEWAYS", "DOUBLE-TAP", "HOLD M OR S", "HOLD SELECT", false], "FIND speaks of fingers" + at);
      assert.deepEqual(Object.values(map).filter((k) => DESK.test(k)), [], "no key or mouse words on FIND's map" + at);
      assert.deepEqual(await page.evaluate(() => [App.back(), !!document.querySelector("dialog[open]")]), [true, false], "back closes it" + at);
      await finger.press(page.locator('#pk-rail [data-view="song"]'));
      await finger.press(page.locator("#mx .mx-s .bt", { hasText: "ARRANGE" }));
      await page.waitForSelector("dialog[open][aria-label='Song arrangement']");
      assert.deepEqual(await page.evaluate(() => { const d = document.querySelector("dialog[open]"), r = d.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), getComputedStyle(d.querySelector(".dlg-body")).overflowY]; }),
        [size[0], size[1], "auto"], "a dialog fills the screen and scrolls" + at);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("dialog[open] .arr-bank > .bt")].filter((b) => b.getBoundingClientRect().width < 43.5).map((b) => b.textContent)), [], "ARRANGE's letters are a finger wide" + at);
      await finger.press(page.locator("dialog[open] .dlg-x"));
      assert.equal(await page.locator("dialog[open]").count(), 0, "its × closes it" + at);

      await finger.press(page.locator("#top .bt.ic"));
      await page.waitForFunction(() => !App.Seq.playing);

      if (size === PHONES[0]) {
        // REC with a finger: the row names in EDIT play the track, and while the transport runs they are recorded.
        await finger.press(page.locator('#pk-rail [data-view="ed"]'));
        await page.evaluate(() => App.select(0, 2));
        await finger.press(page.locator("#top .bt", { hasText: /^REC$/ }));
        assert.equal(await said(page), "REC ARMED · PRESS PLAY, THEN TAP THE ROW NAMES IN EDIT OR PLAY A MIDI KEYBOARD", "REC says what a finger plays" + at);
        await finger.press(page.locator("#top .bt.ic"));
        await page.waitForFunction(() => App.Seq.playing && App.Seq.now(0));
        const kick = await page.evaluate(() => [document.querySelector("#ed canvas").getBoundingClientRect().left + 20, App.Ed.cellAt(0, 0).y]);
        for (let i = 0; i < 4; i++) { await finger.tap(...kick); await page.waitForTimeout(250); }
        await finger.press(page.locator("#top .bt.ic"));
        await page.waitForFunction(() => !App.Seq.playing);
        const took = await page.evaluate(() => App.P.tracks[0].clips[2].filter((n) => n.n === 36).length);
        assert.ok(took >= 3, "the tapped row is recorded" + at + ": " + took + " notes");
        assert.equal(await said(page), "RECORDED " + took + " NOTES INTO 01/C · UNDO REVERTS");
        await finger.press(page.locator("#top .bt", { hasText: /^REC$/ }));
        await page.evaluate(() => App.select(0, 0));
      }
      if (chromium && size === PHONES[0]) {
        const choose = (name) => finger.press(page.locator(".mn .mn-i", { hasText: name }));
        // Held, M and S do what ALT-click does with a mouse, and their menus name no key.
        await finger.press(page.locator('#pk-rail [data-view="mx"]'));
        await page.evaluate(() => document.getElementById("mx").scrollTop = 0);
        const flags = (key) => page.evaluate((key) => App.P.tracks.map((t) => +!!t[key]).join(""), key);
        const [m2, s3] = [await center(page.locator("#mx .mx-b.m").nth(1)), await center(page.locator("#mx .mx-b.s").nth(2))];
        await finger.hold(...m2);
        assert.deepEqual(await menu(page), ["Mute all the others"], "a held M mutes the others" + at);
        await choose("Mute all the others");
        assert.equal(await flags("mute"), "10111111");
        await finger.hold(...m2); await choose("Unmute every track");
        assert.equal(await flags("mute"), "00000000");
        await finger.hold(...s3);
        assert.deepEqual(await menu(page), ["Solo only this one"], "a held S solos only its track" + at);
        await choose("Solo only this one");
        assert.equal(await flags("solo"), "00100000");
        await finger.hold(...s3); await choose("Clear every solo");
        assert.equal(await flags("solo"), "00000000");

        // A double tap renames a track where its name stands, on CLIPS; one tap on the selected name opens its DEVICE.
        const [nx, ny] = await center(page.locator("#mx .mx-n").nth(3));
        await finger.tap(nx, ny); await page.waitForTimeout(60); await finger.tap(nx, ny);
        const typing = await (await page.waitForSelector("input.ed")).boundingBox();
        assert.ok(typing.width >= 40 && Math.abs(typing.y + typing.height / 2 - ny) < 12, "the name is typed where it stands" + at);
        await page.keyboard.type("RIFF"); await page.keyboard.press("Enter");
        assert.deepEqual(await page.evaluate(() => [App.P.tracks[3].name, App.Pocket.view()]), ["RIFF", "mx"], "a double-tapped name is renamed on CLIPS" + at);
        await page.waitForTimeout(600); // past the double tap
        await finger.tap(nx, ny);
        await page.waitForFunction(() => App.Pocket.view() === "dv");

        // On DEVICE a swipe up over a value scrolls the panel and leaves the sound alone; a slide sideways sets the value.
        await page.evaluate(() => App.select(1, 0));
        const bass = () => page.evaluate(() => JSON.stringify(App.P.tracks[1])), sound = await bass();
        const [vx, vy] = await page.evaluate(() => { const r = [...document.querySelectorAll("#dv .md-g .pm")].map((e) => e.getBoundingClientRect()).find((r) => r.width && r.top > innerHeight * 0.45 && r.bottom < innerHeight * 0.8); return [r.left + r.width / 2, r.top + r.height / 2]; });
        await finger.slide(vx, vy, 0, -120);
        await page.waitForTimeout(300);
        assert.deepEqual([await page.evaluate(() => document.getElementById("dv").scrollTop > 40), await bass() === sound], [true, true], "a swipe up over a value scrolls DEVICE and sets nothing" + at);
        await page.evaluate(() => document.getElementById("dv").scrollTop = 0);
        const [wx, wy] = await center(page.locator("#dv .md-g .pm").nth(2));
        await finger.slide(wx - 20, wy, 60, 0);
        assert.notEqual(await bass(), sound, "a slide sideways sets a value" + at);
        assert.match(await page.evaluate(() => document.querySelector(".st-h").textContent), /SLIDE SIDEWAYS = ADJUST/, "and its hint says so" + at);
        await page.evaluate(() => App.undo());

        // SELECT: a tap takes a note out of the selection or adds it; held, the tool selects all, copies and pastes.
        await finger.press(page.locator('#pk-rail [data-view="ed"]'));
        await page.evaluate(() => App.select(0, 0));
        const select = page.locator("#ed .bt", { hasText: /^SELECT$/ }), picked = () => page.evaluate(() => App.Ed.selected().size);
        await finger.press(select);
        await finger.hold(...(await center(select)));
        assert.deepEqual(await menu(page), ["Select all notes", "Copy notes (off)", "Paste notes (off)"], "a held SELECT has its keys' menu" + at);
        await choose("Select all notes");
        const all = await page.evaluate(() => App.P.tracks[0].clips[0].length), first = await page.evaluate(() => App.Ed.cellAt(0, 0));
        assert.equal(await picked(), all, "every note selected" + at);
        await finger.tap(first.x, first.y);
        assert.deepEqual([await picked(), await page.evaluate(() => [...App.Ed.selected()].some((n) => n.s === 0 && n.n === 36))], [all - 1, false], "a tap takes a note out" + at);
        await finger.tap(first.x, first.y);
        assert.equal(await picked(), all, "and another puts it back" + at);
        await finger.hold(...(await center(select))); await choose("Copy notes");
        assert.equal(await said(page), all + " NOTES COPIED FROM 01/A · HOLD SELECT = PASTE AT THE START OF THE PAGE");
        await page.evaluate(() => App.select(0, 3));
        await finger.hold(...(await center(select))); await choose("Paste notes");
        assert.equal(await page.evaluate(() => App.P.tracks[0].clips[3].length), all, "held SELECT pastes" + at);

        // A pad's menu swaps it with another, as ALT and a drag do with a mouse.
        await page.evaluate(() => App.select(0, 0));
        const snare = await page.evaluate(() => [document.querySelector("#ed canvas").getBoundingClientRect().left + 20, App.Ed.cellAt(0, 1).y]);
        await finger.hold(...snare);
        assert.ok((await menu(page)).includes("Swap with pad"), "a pad's menu swaps" + at);
        await choose("Swap with pad"); await choose("Pad 3 CLAP");
        assert.equal(await page.evaluate(() => App.P.tracks[0].kit.pads.slice(0, 3).map((p) => p.name).join()), "KICK,CLAP,SNARE", "pads 2 and 3 swapped" + at);
        await page.evaluate(() => App.undo());
        await finger.press(page.locator("#ed .bt", { hasText: /^DRAW$/ }));

        // On a pitched track a slide down from an empty step brings higher rows in, a slide up lower ones; no note stays.
        await page.evaluate(() => App.select(1, 5));
        const rows = () => page.evaluate(() => [App.P.tracks[1].lo, App.P.tracks[1].clips[5].length]);
        const [low] = await rows(), from = await page.evaluate(() => App.Ed.cellAt(9, 1)), row = await page.evaluate(() => App.Ed.cellAt(9, 2).y - App.Ed.cellAt(9, 1).y);
        await finger.slide(from.x, from.y, 0, 3 * row);
        assert.deepEqual(await rows(), [low + 3, 0], "a slide down scrolls three rows up the scale and draws nothing" + at);
        await finger.slide(from.x, from.y + 3 * row, 0, -3 * row);
        assert.deepEqual(await rows(), [low, 0], "and a slide up scrolls them back" + at);
        await page.evaluate(() => App.select(0, 0));

        // ARRANGE: a slot's menu ends a range at it, as SHIFT-click does.
        await page.evaluate(() => { for (const p of [0, 1, 2, 3]) App.Song.insert(App.P.chain.length, p); });
        await finger.press(page.locator('#pk-rail [data-view="song"]'));
        await finger.press(page.locator("#mx .mx-s .bt", { hasText: "ARRANGE" }));
        await page.waitForSelector("dialog[open][aria-label='Song arrangement']");
        await finger.press(page.locator("dialog[open] .arr-slot").nth(1));
        await finger.hold(...(await center(page.locator("dialog[open] .arr-slot").nth(3))));
        assert.deepEqual(await menu(page), ["Select slots 02–04"], "a held slot ends a range" + at);
        await choose("Select slots 02–04");
        assert.equal(await page.evaluate(() => [...document.querySelectorAll("dialog[open] .arr-slot[aria-pressed=true]")].map((b) => b.querySelector("small").textContent).join()), "02,03,04");
        await finger.press(page.locator("dialog[open] .dlg-x"));
        assert.equal(await page.locator("dialog[open]").count(), 0);
        await page.evaluate(() => { while (App.P.chain.length) App.Song.remove(0); });
      }
      const [heard, mouse] = await page.evaluate((re) => [window.saidToFinger.size, [...window.saidToFinger].filter((t) => new RegExp(re, "i").test(t))], DESK.source);
      assert.ok(heard > 10, "the walk's words were heard" + at + ": " + heard);
      assert.deepEqual(mouse, [], "every hint and message seen speaks to a finger" + at);

      // Saved and exported from the FILE menu with a finger: the project as JSON, the beat as a WAV that sounds.
      const file = async (item) => {
        await finger.press(page.locator("#top .bt", { hasText: /^FILE$/ }));
        const got = page.waitForEvent("download", { timeout: 20000 });
        await finger.press(page.locator(".mn .mn-i", { hasText: item }));
        return got;
      };
      const saved = await file("Save project");
      assert.match(saved.suggestedFilename(), /\.json$/, "the project is saved" + at);
      if (size === PHONES[0]) {
        const wav = await file("Export audio"), bytes = require("node:fs").readFileSync(await wav.path());
        assert.equal(bytes.toString("ascii", 0, 4) + bytes.toString("ascii", 8, 12), "RIFFWAVE", "the beat is exported as a WAV" + at);
        let peak = 0;
        for (let i = 44; i + 3 <= bytes.length; i += 3) peak = Math.max(peak, Math.abs(bytes.readIntLE(i, 3)) / 8388608);
        assert.ok(peak > 0.05 && peak < 1, "and the WAV sounds: peak " + peak.toFixed(3));
      }
      assert.deepEqual(await fits(page), [], "nothing overflows at the end" + at);
      assert.deepEqual(errors, [], "no page errors" + at);
      seen.push(size.join("×"));
    } finally { await context.close(); }
  }

  // A tablet gets the whole console, played by finger. A dialog opened by a tap says what it is for, and its × is a
  // finger's size; pitch rows and menu choices are a finger high. With touch input: a grip is carried by one finger (the
  // browser took that slide to pan the page and cancelled the drag), a tap that wobbles is still a tap, a held control
  // reads its hint over the last message, the grid's readout stays after the finger lifts, a slide up or down from an
  // empty step scrolls the rows and draws nothing, and a held MOVE arrow moves an octave.
  {
    const size = [1180, 820], at = " on a tablet at " + size.join(" × ");
    const { context, page, errors, finger, center } = await phone(size, false, 2);
    try {
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains("pocket")), false, "a tablet gets the whole console" + at);
      await page.evaluate(() => { const c = App.P.tracks[0].clips[0]; for (const s of [0, 4, 8, 12]) c.push({ s, n: 36, l: 1, v: 0.8, p: 1 }); App.commit(); App.refresh(); });
      await finger.press(page.locator("#mx .bt", { hasText: "BATCH EDIT…" }));
      await page.waitForSelector("dialog[open]");
      const [strip, purpose, x] = await page.evaluate(() => {
        const d = document.querySelector("dialog[open]"), b = d.querySelector(".dlg-x").getBoundingClientRect();
        return [d.dataset.st, App.UI.fingers([...d.querySelectorAll(".dlg-tip")].map((n) => n.textContent.trim()).filter(Boolean).join(" · ")), [b.width, b.height]];
      });
      assert.equal(strip, purpose, "a dialog opened by a tap says what it is for, not what its first field is" + at);
      assert.ok(x[0] >= 44 && x[1] >= 36, "its × is a finger's size" + at + ": " + x.join(" × "));
      await finger.press(page.locator("dialog[open] .dlg-x"));
      assert.equal(await page.locator("dialog[open]").count(), 0, "and a tap on it closes the dialog" + at);
      await page.evaluate(() => App.select(1, 1));
      const [rows, high] = await page.evaluate(() => [App.Ed.rows(), App.Ed.cellAt(0, 1).y - App.Ed.cellAt(0, 0).y]);
      assert.ok(rows >= 12 && high >= 19, "pitch rows are a finger high, twelve or more in view" + at + ": " + rows + " of " + high.toFixed(1) + " px");

      if (chromium) {
        const sel = () => page.evaluate(() => App.P.sel.t + "/" + App.P.sel.p);
        // One finger carries a clip to a cell and a letter to the song row: nothing pans, nothing cancels.
        const [ax, ay] = await center(page.locator("#mx .cl").nth(0)), [bx, by] = await center(page.locator("#mx .cl").nth(1));
        await finger.slide(ax, ay, bx - ax, by - ay);
        assert.equal(await page.evaluate(() => App.P.tracks[0].clips[1].length), 4, "a clip dragged by a finger is copied" + at);
        const [lx, ly] = await center(page.locator("#mx .mx-p b").nth(0)), [sx, sy] = await center(page.locator("#mx .sl").nth(0));
        await finger.slide(lx, ly, sx - lx, sy - ly);
        assert.equal(await page.evaluate(() => App.P.chain.join()), "0", "a letter dragged by a finger joins the song" + at);
        // A tap that wanders 8 px is a tap, not a drag that lands where it began.
        await page.evaluate(() => App.select(2, 2));
        await finger.wobble(ax, ay, 7, 4);
        assert.deepEqual([await sel(), await page.locator(".gh").count()], ["0/0", 0], "a wobbling tap selects the clip" + at);
        // Held, a control without a menu says what it does, even right after a message.
        await finger.press(page.locator("#mx .mx-b.m").nth(1));
        assert.equal(await said(page), "02 BASS MUTED");
        await finger.hold(...(await center(page.locator("#ed .bt", { hasText: "CYCLES…" }))));
        assert.deepEqual(await page.evaluate(() => [document.querySelector(".st-m").textContent, document.querySelector(".st-h").textContent]), ["", "INDEPENDENT PITCH, ACCENT AND GATE CLOCKS · AUDITION AND PRINT"], "a held control reads its hint over the last message" + at);
        await finger.press(page.locator("#mx .mx-b.m").nth(1));
        // The grid: a tapped step keeps its readout and hint once the finger lifts, until it presses elsewhere.
        await page.evaluate(() => App.select(1, 1));
        const cell = await page.evaluate(() => App.Ed.cellAt(2, 4));
        await finger.tap(cell.x, cell.y);
        const read = () => page.evaluate(() => [document.querySelector("#ed .rd").textContent, document.querySelector(".st-h").textContent]);
        const [readout, hint] = await read();
        assert.ok(readout && /SLIDE UP OR DOWN = SCROLL PITCH$/.test(hint), "the readout and the grid's hint stay after the finger lifts" + at + ": " + readout + " | " + hint);
        await finger.press(page.locator("#ed .ed-tools .tg").first());
        assert.ok(!(await read())[0], "and go when it presses elsewhere" + at);
        // A slide down from an empty step brings higher rows in, a slide up lower ones; no note is drawn on the way.
        const lo = () => page.evaluate(() => [App.P.tracks[1].lo, App.P.tracks[1].clips[1].length]), [low, notes] = await lo();
        const from = await page.evaluate(() => App.Ed.cellAt(10, 2));
        await finger.slide(from.x, from.y, 0, 4 * high);
        assert.deepEqual(await lo(), [low + 4, notes], "a slide down scrolls four rows and draws nothing" + at);
        await finger.slide(from.x, from.y + 4 * high, 0, -4 * high);
        assert.deepEqual(await lo(), [low, notes], "a slide up scrolls them back" + at);
        // The MOVE arrows' menu: one row, or an octave, which a finger cannot reach with SHIFT.
        await page.evaluate(() => { App.P.tracks[1].clips[1] = [{ s: 0, n: 48, l: 2, v: 0.8, p: 1 }]; App.commit(); App.refresh(); });
        await finger.hold(...(await center(page.locator('#ed [aria-label="Move one row up"]'))));
        assert.deepEqual(await menu(page), ["Move one row up", "Move an octave up"], "a held up arrow offers the octave" + at);
        assert.ok(await page.evaluate(() => [...document.querySelectorAll(".mn .mn-i")].every((b) => b.getBoundingClientRect().height >= 40)), "menu choices are a finger high" + at);
        await finger.press(page.locator(".mn .mn-i", { hasText: "octave" }));
        assert.deepEqual([await page.evaluate(() => App.P.tracks[1].clips[1][0].n), await said(page)], [60, "CLIP 02/B UP 12 ST · AN OCTAVE · UNDO REVERTS"], "the clip went up an octave" + at);
        const [heard, mouse] = await page.evaluate((re) => [window.saidToFinger.size, [...window.saidToFinger].filter((t) => new RegExp(re, "i").test(t))], DESK.source);
        assert.ok(heard > 5, "the tablet's words were heard" + at + ": " + heard);
        assert.deepEqual(mouse, [], "every hint and message seen speaks to a finger" + at);
      }
      assert.deepEqual(errors, [], "no page errors" + at);
      seen.push("tablet " + size.join("×"));
    } finally { await context.close(); }
  }

  // Upright, the console asks to be turned and keeps the way to the band; the desktop console has no pocket layout.
  {
    const { context, page } = await phone(PHONES[0], true);
    try {
      assert.deepEqual(await page.evaluate(() => [document.documentElement.classList.contains("pocket"), getComputedStyle(document.body, "::after").content, !!document.getElementById("kids-way")?.getClientRects().length]),
        [false, '"TURN TO LANDSCAPE"', true], "upright: turn the phone, or open the band");
    } finally { await context.close(); }
  }
  assert.equal(await reference.evaluate(() => document.documentElement.classList.contains("pocket") || !!document.querySelector("#pk-rail")?.getClientRects().length), false, "the console on a desktop is untouched");
  console.log("Mobile console · " + seen.join(", ") + " · " + engine + (chromium ? " touch: taps, holds and slides" : " taps") + " · six panels from the rail, a tapped beat heard, a slid level, held menus, full-screen dialogs, back, saved and exported, upright notice" +
    " · a finger's words, a tapped row recorded" + (chromium ? ", a swipe that scrolls, a double-tap rename, M S SELECT pad and slot menus, a slot to the other row, rows slid on the grid" : "") +
    " · the tablet's whole console: a dialog's purpose and ×, pitch rows" + (chromium ? ", grips carried, a wobbling tap, a held hint, the kept readout, rows slid, the octave menu" : ""));
};
