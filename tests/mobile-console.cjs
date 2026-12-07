/* The console on a phone held sideways (pocket.js, pocket.css), driven with a finger at the four phone sizes: every
   panel is reached from the rail, a beat is tapped into the grid and heard on the output, a value is slid with a finger,
   a held finger opens an object's menu and deletes a note, a dialog fills the screen and closes, App.back() closes the
   top-most thing and says when nothing was open, the beat is saved and exported from FILE, and nothing overflows. Upright,
   the console asks to be turned.
   Touches go through the DevTools protocol in Chromium (real touch input, holds and slides); other engines tap only. */
"use strict";
const assert = require("node:assert/strict");

const PHONES = [[824, 384], [800, 360], [780, 360], [915, 412]]; // a Galaxy S23 Ultra first, the main one
const PANELS = ["mx", "song", "ed", "dv", "fx", "sg"];

module.exports = async function mobileConsole(reference) {
  const browser = reference.context().browser(), engine = browser.browserType().name(), chromium = engine === "chromium";
  const url = new URL(reference.url()); url.search = ""; url.hash = "";
  const seen = [];

  async function phone([width, height], upright = false) {
    const viewport = upright ? { width: height, height: width } : { width, height };
    const context = await browser.newContext({ viewport, deviceScaleFactor: 3, hasTouch: true, ...(engine !== "firefox" && { isMobile: true }), acceptDownloads: true });
    const page = await context.newPage(), errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.setDefaultTimeout(8000);
    await page.goto(url.href);
    await page.waitForFunction(() => window.App?.P && document.querySelector("#ed canvas") && document.fonts.status === "loaded");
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
    };
    finger.press = async (loc) => finger.tap(...(await center(loc)));
    return { context, page, errors, finger, center };
  }
  const said = (page) => page.evaluate(() => document.querySelector(".st-m").textContent);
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
      }
      // SONG holds the song's own settings, moved from the transport row, and the patterns to add.
      await finger.press(page.locator('#pk-rail [data-view="song"]'));
      for (const sel of [".nm", ".pm.swing", ".pm.sig", ".pm.key", ".pm.scale", ".clk", ".tapc"]) assert.ok(await page.locator("#mx .pk-proj " + sel).isVisible(), sel + " in SONG" + at);
      await finger.press(page.locator("#mx .pk-pat").nth(1));
      assert.deepEqual([await page.evaluate(() => App.P.chain.join()), await said(page)], ["1", "ADDED B TO SONG · SLOT 01 · SONG MODE ON · PLAY STARTS AT SLOT 01"], "a tapped letter joins the song" + at);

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
      assert.deepEqual(await page.evaluate(() => [App.back(), !!document.querySelector("dialog[open]")]), [true, false], "back closes it" + at);
      await finger.press(page.locator('#pk-rail [data-view="song"]'));
      await finger.press(page.locator("#mx .mx-s .bt", { hasText: "ARRANGE" }));
      await page.waitForSelector("dialog[open][aria-label='Song arrangement']");
      assert.deepEqual(await page.evaluate(() => { const d = document.querySelector("dialog[open]"), r = d.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), getComputedStyle(d.querySelector(".dlg-body")).overflowY]; }),
        [size[0], size[1], "auto"], "a dialog fills the screen and scrolls" + at);
      await finger.press(page.locator("dialog[open] .dlg-x"));
      assert.equal(await page.locator("dialog[open]").count(), 0, "its × closes it" + at);

      await finger.press(page.locator("#top .bt.ic"));
      await page.waitForFunction(() => !App.Seq.playing);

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

  // Upright, the console asks to be turned and keeps the way to the band; the desktop console has no pocket layout.
  {
    const { context, page } = await phone(PHONES[0], true);
    try {
      assert.deepEqual(await page.evaluate(() => [document.documentElement.classList.contains("pocket"), getComputedStyle(document.body, "::after").content, !!document.getElementById("kids-way")?.getClientRects().length]),
        [false, '"TURN TO LANDSCAPE"', true], "upright: turn the phone, or open the band");
    } finally { await context.close(); }
  }
  assert.equal(await reference.evaluate(() => document.documentElement.classList.contains("pocket") || !!document.querySelector("#pk-rail")?.getClientRects().length), false, "the console on a desktop is untouched");
  console.log("Mobile console · " + seen.join(", ") + " · " + engine + (chromium ? " touch: taps, holds and slides" : " taps") + " · six panels from the rail, a tapped beat heard, a slid level, held menus, full-screen dialogs, back, saved and exported, upright notice");
};
