/* The guide to a first beat (guide.js, on the status line), as a newcomer meets it: a browser that has never opened the
   console and a project nobody has touched. The whole way with real clicks, by the keyboard alone and with a finger on a
   phone; the steps in another order; an undo that brings its step back; SKIP and SKIP ALL; and that it stays away from a
   project with work, from the band and from anyone who has seen it. Run again from FIND it writes nothing to the project.
   At every step the line stands whole in the status line, what it speaks of is outlined, and the outline moves nothing.
   Every other suite opens as someone who has seen the guide (device.js); a context here says it is a newcomer. */
"use strict";
const assert = require("node:assert/strict");

module.exports = async function guide(reference) {
  const browser = reference.context().browser(), engine = browser.browserType().name(), chromium = engine === "chromium";
  const url = new URL(reference.url()); url.search = ""; url.hash = "";
  const TAB = engine === "webkit" ? "Alt+Tab" : "Tab"; // WebKit on a Mac reaches buttons with Option held
  const all = [];

  async function newcomer(width, height, options = {}, query = "") {
    const context = await browser.newContext({ viewport: { width, height }, storageState: { cookies: [], origins: [{ origin: url.origin, localStorage: [{ name: "musiclab.test.newcomer", value: "1" }] }] }, ...options });
    const page = await context.newPage(), errors = [];
    all.push({ context, errors });
    page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(url.href + query);
    await ready(page, !query);
    return page;
  }
  const ready = (page, console = true) => page.waitForFunction((console) => window.App?.P && App.whole && (!console || document.querySelector("#ed canvas")) && document.fonts.status === "loaded", console, { timeout: 20000 });
  // How long a state lasted, by the page's own clock: a slow machine is late with what a test asks from outside.
  const time = (page, from, to) => page.evaluate(([from, to]) => {
    const is = new Function("return " + from), over = new Function("return " + to);
    let start = 0;
    window.lasted = new Promise((done) => { const id = setInterval(() => { if (!start) { if (is()) start = performance.now(); } else if (over()) { clearInterval(id); done(performance.now() - start); } }, 10); });
  }, [from, to]);
  const lasted = (page) => page.evaluate(() => window.lasted);
  const leave = async (page) => { const i = all.findIndex((x) => x.context === page.context()), [{ context, errors }] = all.splice(i, 1); await context.close(); assert.deepEqual(errors, [], "no errors on the page"); };
  const line = (page) => page.evaluate(() => document.querySelector(".st-g [role=status]")?.firstChild?.textContent ?? "");
  const mark = (page) => page.evaluate(() => localStorage.getItem("musiclab.guide.v1"));
  const says = async (page, words) => {
    await page.waitForFunction((words) => document.querySelector(".st-g [role=status]")?.firstChild?.textContent === words, words)
      .catch(async () => assert.equal(await line(page), words, "the guide's line"));
  };
  const project = (page) => page.evaluate(() => JSON.stringify(App.sanitize(App.P)));
  const clip = (page, t, p = 0) => page.evaluate(([t, p]) => App.P.tracks[t].clips[p].map((n) => n.s + ":" + n.n).sort().join(" "), [t, p]);
  const outlined = (page) => page.evaluate(() => [...document.querySelectorAll(".guide-hit")].map((e) => e.classList.contains("guide-cells") ? "cells" : e.matches(".cl") ? "clip " + [...document.querySelectorAll("#mx .cl")].indexOf(e) : e.matches(".mx-p") ? "pattern " + e.textContent[0] : e.getAttribute("aria-label") || e.textContent.trim()));
  const at = async (page, step, row) => { const c = await page.evaluate(([s, r]) => App.Ed.cellAt(s, r), [step, row]); return [c.x, c.y]; };
  const draw = async (page, ...cells) => { for (const [step, row] of cells) await page.mouse.click(...(await at(page, step, row))); };
  const button = (page, name) => page.locator("#st .st-g").getByRole("button", { name, exact: true });
  // The rows of the note grid the frame lies over, by the middle of each row's cells.
  const rows = (page) => page.waitForSelector("#ed .guide-cells.guide-hit").then(() => page.evaluate(() => {
    const f = document.querySelector("#ed .guide-cells").getBoundingClientRect(), { start, end } = App.Ed.range(), out = [];
    for (let r = 0; r < App.Ed.rows(); r++) { const a = App.Ed.cellAt(start, r), b = App.Ed.cellAt(end - 1, r); if (a.y > f.top && a.y < f.bottom && a.x > f.left && b.x < f.right) out.push(r); }
    return out;
  }));

  // The line and its buttons stand whole in the status line, nothing overflows, and the outline takes no room: with it
  // and without it everything on the console stands in the same place. Checked at each of the sizes given.
  async function fits(page, sizes = [null]) {
    for (const size of sizes) {
      if (size) { await page.setViewportSize({ width: size[0], height: size[1] }); await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))); }
      const wrong = await page.evaluate(() => {
        const st = document.getElementById("st"), g = st.querySelector(".st-g"), text = g.querySelector("[role=status]"), out = [], s = st.getBoundingClientRect();
        const box = (e) => e.getBoundingClientRect(), places = () => JSON.stringify([...document.querySelectorAll("#app > *, #top .bt, #mx .cl, #dv .pm, #ed canvas, #st > *")].map((e) => { const r = box(e); return [r.x, r.y, r.width, r.height]; }));
        for (const e of [document.documentElement, document.getElementById("app"), st]) if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) out.push((e.id || e.tagName) + " overflows " + e.scrollWidth + "×" + e.scrollHeight + " in " + e.clientWidth + "×" + e.clientHeight);
        for (const e of [g, text, ...g.querySelectorAll("button")]) { const r = box(e); if (r.left < s.left - 0.5 || r.right > s.right + 0.5 || r.top < s.top - 0.5 || r.bottom > s.bottom + 0.5) out.push((e.textContent || e.className) + " outside the line"); }
        const range = document.createRange(); range.selectNode(text.firstChild); if (range.getClientRects().length !== 1) out.push("the line wraps");
        const els = [...document.querySelectorAll(".guide-hit")], before = places();
        els.forEach((e) => e.classList.remove("guide-hit")); if (places() !== before) out.push("the outline moves the layout"); els.forEach((e) => e.classList.add("guide-hit"));
        for (const e of els) if (getComputedStyle(e).outlineStyle !== "solid" || getComputedStyle(e).outlineWidth !== "2px") out.push("no outline on " + e.className);
        if (!els.length) out.push("nothing is outlined");
        return out;
      });
      assert.deepEqual(wrong, [], (await line(page)) + " at " + (size || Object.values(page.viewportSize())).join(" × "));
    }
  }
  const SIZES = [[1280, 720], [1100, 620]];

  /* ── the whole way with the mouse ── */
  const walk = await newcomer(1100, 620);
  await says(walk, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES");
  const blank = await project(walk);
  assert.deepEqual(await walk.evaluate(() => [...document.getElementById("st").children].map((e) => e.className.split(" ").find((c) => /^(find-console|bt|st-.)/.test(c)) && (e.id || e.className.split(" ").at(-1)))), ["find-console", "kids-entry", "st-g", "st-h", "st-m", "st-s"], "it stands beside FIND and KIDS");
  assert.equal(await walk.evaluate(() => document.querySelector(".st-h").textContent), "", "the idle hint gives way to it");
  await walk.locator("#top .ic").hover();
  assert.match(await walk.evaluate(() => document.querySelector(".st-h").textContent), /^PLAY \/ STOP/, "the hint of the control under the pointer stands next to it");
  assert.deepEqual([await outlined(walk), await rows(walk)], [["cells"], [0]], "the row of the kick is outlined");
  assert.equal(await walk.evaluate(() => getComputedStyle(document.querySelector(".guide-hit")).animationName), "guide-new", "and blinks as it comes");
  await fits(walk, SIZES);
  await draw(walk, [0, 0]); await walk.waitForTimeout(1500);
  assert.equal(await line(walk), "1/5 · CLICK ROW 01 KICK IN A FEW PLACES", "one note is not a few");
  await time(walk, 'App.P.tracks[0].clips[0].length === 2', '!document.querySelector(".st-g [role=status]").textContent.startsWith("1/5")');
  await draw(walk, [8, 0]); await says(walk, "2/5 · PRESS PLAY OR THE SPACE KEY");
  const pause = await lasted(walk); assert.ok(pause > 900, "the next step waits for a pause: " + pause + " ms");
  assert.deepEqual(await outlined(walk), ["Play pattern or song"]); await fits(walk, SIZES);
  // An undo takes a note back and its step with it; the guide adds no step of its own to the history.
  await walk.keyboard.press("ControlOrMeta+z"); await says(walk, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES");
  assert.equal(await clip(walk, 0), "0:36");
  await walk.keyboard.press("ControlOrMeta+z"); assert.equal(await clip(walk, 0), "");
  assert.equal(await walk.getByRole("button", { name: "UNDO", exact: true }).getAttribute("aria-disabled"), "true", "two notes, two undo steps");
  await walk.keyboard.press("ControlOrMeta+Shift+z"); await walk.keyboard.press("ControlOrMeta+Shift+z");
  await says(walk, "2/5 · PRESS PLAY OR THE SPACE KEY"); assert.equal(await clip(walk, 0), "0:36 8:36");
  await walk.locator("#top .ic").click();
  await says(walk, "3/5 · CLICK ROW 02 SNARE IN A FEW PLACES"); assert.deepEqual([await outlined(walk), await rows(walk)], [["cells"], [1]]); await fits(walk, SIZES);
  await draw(walk, [4, 1], [12, 1]);
  await says(walk, "4/5 · CLICK 02 BASS IN COLUMN A"); assert.deepEqual(await outlined(walk), ["clip 8"]); await fits(walk, SIZES);
  await walk.locator("#mx .cl").nth(8).click();
  await says(walk, "4/5 · CLICK THE GRID FOR A FEW NOTES"); assert.equal((await rows(walk)).length, await walk.evaluate(() => App.Ed.rows()), "the whole grid is outlined"); await fits(walk, SIZES);
  await draw(walk, [0, 6], [6, 4]);
  await says(walk, "5/5 · DRAG CUTOFF IN DEVICE UP OR DOWN"); assert.deepEqual(await outlined(walk), ["FILTER CUTOFF"]); await fits(walk, SIZES);
  const cutoff = await walk.locator('#dv .pm[data-midi-target="cutoff"]').boundingBox(), cx = cutoff.x + cutoff.width / 2, cy = cutoff.y + cutoff.height / 2;
  await walk.mouse.move(cx, cy); await walk.mouse.down(); await walk.mouse.move(cx, cy - 30, { steps: 6 });
  await walk.waitForTimeout(1500); assert.equal(await line(walk), "5/5 · DRAG CUTOFF IN DEVICE UP OR DOWN", "nothing moves while the value is held");
  await time(walk, 'document.querySelector(".st-g [role=status]")?.textContent.startsWith("THAT IS")', '!document.querySelector(".st-g")');
  await walk.mouse.up();
  await says(walk, "THAT IS YOUR BEAT · FILE SAVES IT · FIND SHOWS EVERYTHING ELSE");
  assert.deepEqual([await outlined(walk), await walk.locator("#st .st-g button").count(), await mark(walk)], [["File", "Find command"], 0, "done"]); await fits(walk, SIZES);
  // The beat is their own: the project is a new one with the notes that were clicked and the value that was dragged.
  assert.deepEqual([await clip(walk, 0), (await clip(walk, 1)).split(" ").map((n) => n.split(":")[0]).join()], ["0:36 12:37 4:37 8:36", "0,6"]);
  assert.equal(await walk.evaluate((blank) => {
    const P = App.sanitize(App.P), B = JSON.parse(blank);
    for (const Q of [P, B]) { Q.tracks[0].clips[0] = []; Q.tracks[1].clips[0] = []; Q.tracks[1].syn.cut = 0; delete Q.sel; delete Q.fold; Q.tracks.forEach((t) => delete t.lo); }
    return JSON.stringify(P) === JSON.stringify(B);
  }, blank), true, "nothing else was written");
  await walk.keyboard.press("Space"); // it is left alone from here: see the end

  /* ── by the keyboard alone ── */
  {
    const page = await newcomer(1280, 720);
    await says(page, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES");
    // To a screen reader it is a named group with a status in it; the line changes there, and says the keyboard's way too.
    const group = page.getByRole("group", { name: "Guide to a first beat" });
    assert.equal(await group.getByRole("status").textContent(), "1/5 · CLICK ROW 01 KICK IN A FEW PLACES · BY KEYBOARD: TAB TO REC AND PRESS ENTER TO RECORD NOTES");
    assert.deepEqual(await group.getByRole("button").evaluateAll((els) => els.map((e) => [e.textContent, e.getAttribute("aria-label"), e.tabIndex, !!e.dataset.tip])), [["SKIP", "Skip this step", 0, true], ["SKIP ALL", "Skip all, end the guide", 0, true]]);
    const tabTo = async (match) => { for (let i = 0; i < 260; i++) { await page.keyboard.press(TAB); if (await page.evaluate((m) => document.activeElement?.matches(m), match)) return; } assert.fail("Tab does not reach " + match); };
    await tabTo("#top .rec:not(.tape)");
    await says(page, "1/5 · TAB TO REC AND PRESS ENTER TO RECORD NOTES"); await fits(page);
    await page.keyboard.press("Enter"); await says(page, "1/5 · PRESS SPACE TO START"); assert.deepEqual(await outlined(page), ["Play pattern or song"]); await fits(page);
    await page.keyboard.press("Space"); await says(page, "1/5 · PRESS A FOR KICK, A FEW TIMES"); assert.deepEqual(await rows(page), [0]); await fits(page);
    // Played until two notes of it are in the clip: two hits on one step are one note.
    const until = async (key, t, n) => { for (let i = 0; i < 12 && (await clip(page, t)).split(" ").filter((x) => !n || x.endsWith(":" + n)).filter(Boolean).length < 2; i++) { await page.keyboard.press(key[i % key.length]); await page.waitForTimeout(370); } };
    await until("a", 0, 36); await says(page, "3/5 · PRESS S FOR SNARE, A FEW TIMES"); await fits(page); // PLAY is done: it runs
    await until("s", 0, 37); await says(page, "4/5 · PRESS 2 FOR 02 BASS"); await fits(page);
    await page.keyboard.press("2"); await says(page, "4/5 · PRESS A, S, D OR F FOR A FEW NOTES"); await fits(page);
    await until("asdf", 1); await says(page, "5/5 · CTRL/CMD K, TYPE CUTOFF, ENTER, THEN ARROWS"); await fits(page);
    await page.keyboard.press("ControlOrMeta+k"); await page.keyboard.type("cutoff"); await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "FILTER CUTOFF");
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowUp");
    await says(page, "THAT IS YOUR BEAT · FILE SAVES IT · FIND SHOWS EVERYTHING ELSE"); await fits(page);
    assert.ok(await page.evaluate(() => App.P.tracks[1].syn.cut > 600), "the arrows moved the value");
    await leave(page);
  }

  /* ── on a phone, with a finger ── */
  {
    const page = await newcomer(824, 384, { deviceScaleFactor: 2, hasTouch: true, ...(engine !== "firefox" && { isMobile: true }) });
    await says(page, "1/5 · TAP ROW 01 KICK IN A FEW PLACES");
    const view = (id) => page.waitForFunction((id) => App.Pocket.on() && App.Pocket.view() === id, id);
    const tap = async (sel, n = 0) => { const b = await page.locator(sel).nth(n).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
    const tapCells = async (...cells) => { for (const [step, row] of cells) { await page.touchscreen.tap(...(await at(page, step, row))); await page.waitForTimeout(60); } };
    // The buttons are a finger wide, and neither they nor the line cover what the step needs: it can be touched.
    const reach = async () => {
      await page.waitForFunction(() => document.querySelector(".guide-hit"));
      assert.deepEqual(await page.evaluate(() => {
        const out = [], g = document.querySelector(".st-g").getBoundingClientRect();
        for (const b of document.querySelectorAll(".st-g button")) { const r = b.getBoundingClientRect(); if (r.width < 39.5 || r.height < 39.5) out.push(b.textContent + " " + r.width + "×" + r.height); }
        for (const e of document.querySelectorAll(".guide-hit")) {
          const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2), own = e.classList.contains("guide-cells") ? e.parentNode : e;
          if (r.top < 0 || r.left < 0 || r.right > innerWidth + 0.5 || r.bottom > g.top + 0.5 || !own.contains(hit)) out.push(e.className + " is not in reach");
        }
        return out;
      }), [], await line(page));
      await fits(page);
    };
    await view("ed"); assert.deepEqual(await rows(page), [0]); await reach(); // CLIPS was in view: the grid came by itself
    await tapCells([0, 0], [8, 0]); await says(page, "2/5 · TAP PLAY"); await reach();
    await tap("#top .ic"); await says(page, "3/5 · TAP ROW 02 SNARE IN A FEW PLACES"); await reach();
    await tapCells([4, 1], [12, 1]); await says(page, "4/5 · TAP 02 BASS IN COLUMN A"); await view("mx"); assert.deepEqual(await outlined(page), ["clip 8"]); await reach();
    assert.equal(await page.evaluate(() => document.querySelector(".st-h").textContent), "", "the hint of the grid went with it");
    await tap("#mx .cl", 8); await says(page, "4/5 · TAP THE GRID FOR A FEW NOTES"); await view("ed"); await reach();
    // Whoever goes to another panel by themselves is let there, with the way back outlined.
    await tap('#pk-rail [data-view="sg"]'); await view("sg"); await page.waitForFunction(() => document.querySelector("#pk-rail .guide-hit")?.dataset.view === "ed");
    await page.waitForTimeout(700); assert.equal(await page.evaluate(() => App.Pocket.view()), "sg");
    await tap('#pk-rail [data-view="ed"]'); await view("ed");
    await tapCells([0, 5], [6, 3]); await says(page, "5/5 · SLIDE CUTOFF SIDEWAYS AND LISTEN"); await view("dv"); await reach();
    const c = await page.locator('#dv .pm[data-midi-target="cutoff"]').boundingBox(), x = c.x + c.width / 2, y = c.y + c.height / 2;
    if (chromium) {
      const cdp = await page.context().newCDPSession(page), touch = (type, x) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x == null ? [] : [{ x, y }] });
      await Promise.all([touch("touchStart", x), touch("touchMove", x + 7), touch("touchMove", x + 14)]); // on its way at once: on a slow machine a finger that waits is a hold
      for (let i = 3; i <= 8; i++) { await touch("touchMove", x + i * 7); await page.waitForTimeout(16); } await touch("touchEnd");
    } else { await page.touchscreen.tap(x, y); await page.keyboard.type("1200"); await page.keyboard.press("Enter"); } // other engines tap only: a tap types
    await says(page, "THAT IS YOUR BEAT · FILE SAVES IT · FIND SHOWS EVERYTHING ELSE"); await reach();
    assert.doesNotMatch(await page.evaluate(() => document.querySelector(".st-g").textContent), /CLICK|KEYBOARD/);
    // The smallest phone still shows the clip the fourth step asks for.
    await page.setViewportSize({ width: 780, height: 360 }); await page.evaluate(() => App.Guide.run());
    await says(page, "PATTERN A HAS ITS BEAT · TAP B TO MAKE ANOTHER"); await view("mx"); await reach();
    await tap("#mx .mx-p", 1); await says(page, "1/5 · TAP 01 DRUMS IN COLUMN B"); assert.deepEqual(await outlined(page), ["clip 1"]); await reach();
    await tap("#mx .cl", 1); await says(page, "1/5 · TAP ROW 01 KICK IN A FEW PLACES"); await view("ed"); await rows(page); await reach();
    await page.evaluate(() => { App.P.tracks[0].clips[1] = [0, 4, 8, 12].map((s) => ({ s, n: 36 + (s % 8 ? 1 : 0), l: 1, v: 0.8, p: 1 })); App.commit(); App.refresh(); });
    await says(page, "4/5 · TAP 02 BASS IN COLUMN B"); await view("mx"); await reach();
    await tap("#st .st-g button", 1); await page.waitForFunction(() => !App.Guide.on()); // the row is as low as before again
    assert.equal(await page.evaluate(() => document.getElementById("st").offsetHeight < 30 && document.getElementById("app").scrollHeight <= innerHeight), true);
    await leave(page);
  }

  /* ── in another order: what is there already is passed over ── */
  {
    const page = await newcomer(1280, 720);
    await says(page, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES");
    await page.locator("#mx .cl").nth(8).click(); await says(page, "1/5 · CLICK 01 DRUMS IN COLUMN A"); assert.deepEqual(await outlined(page), ["clip 0"]);
    await draw(page, [0, 6], [8, 4]);
    await page.locator('#dv .pm[data-midi-target="cutoff"]').hover(); await page.mouse.wheel(0, -300);
    await page.waitForFunction(() => App.P.tracks[1].syn.cut !== 600);
    await page.keyboard.press("Space"); await page.keyboard.press("1"); await says(page, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES");
    await draw(page, [4, 1], [12, 1]); await page.waitForTimeout(1500); assert.match(await line(page), /^1\/5/, "the kick is still to come");
    await draw(page, [0, 0], [8, 0]); await says(page, "THAT IS YOUR BEAT · FILE SAVES IT · FIND SHOWS EVERYTHING ELSE");
    await leave(page);
  }

  /* ── SKIP, one step after another, and the menu ── */
  {
    const page = await newcomer(1100, 620, { reducedMotion: "reduce" });
    await says(page, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES");
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".guide-hit")).animationName), "none", "nothing blinks with reduced motion");
    const before = await project(page);
    // What stands in the way of a step comes first: the pen, and the console when another panel is expanded.
    await page.locator("#ed").getByRole("button", { name: "SELECT", exact: true }).click(); await says(page, "1/5 · CLICK DRAW TO WRITE NOTES"); await fits(page);
    await page.locator("#ed").getByRole("button", { name: "DRAW", exact: true }).click(); await says(page, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES");
    await page.locator("#sg .view-toggle").click(); await page.waitForFunction(() => document.querySelector("#views .guide-hit")?.textContent.trim() === "FULL CONSOLE");
    await page.waitForTimeout(700); assert.equal(await page.evaluate(() => App.Workspace.focused()), "sg", "whoever expands a panel is let there"); await fits(page);
    await page.locator("#views .guide-hit").click(); assert.deepEqual(await rows(page), [0]);
    await button(page, "Skip this step").click(); await says(page, "3/5 · CLICK ROW 02 SNARE IN A FEW PLACES"); // PLAY waits until there is something to hear
    await button(page, "Skip this step").focus(); await page.keyboard.press("Enter"); await says(page, "4/5 · CLICK 02 BASS IN COLUMN A");
    await page.locator("#st .st-g").click({ button: "right", position: { x: 40, y: 10 } });
    assert.deepEqual(await page.locator(".mn [role=menuitem]").allTextContents(), ["Skip this step", "Skip all, end the guide"]);
    await page.getByRole("menuitem", { name: "Skip this step" }).click(); await says(page, "5/5 · DRAG TUNE IN DEVICE UP OR DOWN"); assert.deepEqual(await outlined(page), ["TONE PITCH"]); await fits(page);
    await button(page, "Skip this step").focus(); await page.keyboard.press("Enter");
    await says(page, "END OF THE GUIDE · FILE SAVES YOUR WORK · FIND SHOWS EVERYTHING ELSE"); await fits(page);
    assert.deepEqual([await mark(page), (await project(page)) === before, await page.evaluate(() => document.activeElement.textContent.trim())], ["done", true, "FIND"], "the steps skipped, nothing written, the focus on FIND");
    await page.getByRole("button", { name: "File", exact: true }).click(); await page.getByRole("menuitem", { name: /^Reset project/i }).click(); await page.locator("dialog[open] .confirm-action").click();
    await page.waitForFunction(() => !App.Guide.on(), null, { timeout: 5000 }); // a reset does not start an ended guide over
    await page.reload(); await ready(page); await page.waitForTimeout(600); assert.equal(await page.evaluate(() => App.Guide.on()), false, "and it does not come back");
    await leave(page);
  }

  /* ── SKIP ALL is for good; FIND runs it again on the open project and writes nothing to it ── */
  {
    const page = await newcomer(1100, 620);
    await says(page, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES");
    await page.reload(); await ready(page); await says(page, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES"); // not ended, not touched: it is there again
    await button(page, "Skip all, end the guide").focus(); await page.keyboard.press("Enter");
    assert.deepEqual(await page.evaluate(() => [App.Guide.on(), document.querySelectorAll(".st-g, .guide-hit, .guide-cells").length, document.querySelector(".st-m").textContent, document.activeElement.textContent.trim(), localStorage.getItem("musiclab.guide.v1")]),
      [false, 0, "GUIDE ENDED · FIND › GUIDE TO A FIRST BEAT RUNS IT AGAIN", "FIND", "skipped"]);
    await page.reload(); await ready(page); await page.waitForTimeout(600); assert.equal(await page.evaluate(() => App.Guide.on()), false, "SKIP ALL is for good");

    await draw(page, [0, 0], [8, 0], [4, 1]); await page.waitForFunction(() => App.P.tracks[0].clips[0].length === 3);
    const run = async () => { await page.keyboard.press("ControlOrMeta+k"); await page.keyboard.type("first beat"); await page.waitForFunction(() => document.querySelector(".find-map [aria-selected=true] strong")?.textContent === "Guide to a first beat"); await page.keyboard.press("Enter"); };
    const same = async (what, act) => { const now = () => page.evaluate(() => JSON.stringify(App.P)), was = await now(); await act(); assert.ok((await now()) === was, what); }; // the selection too
    await same("run again, the guide writes nothing", async () => { await run(); await says(page, "2/5 · PRESS PLAY OR THE SPACE KEY"); }); // the kicks are there
    await page.keyboard.press("ControlOrMeta+z"); assert.equal(await clip(page, 0), "0:36 8:36", "an undo takes back the last note, not the guide"); await page.keyboard.press("ControlOrMeta+Shift+z");
    await button(page, "Skip this step").click(); await says(page, "3/5 · CLICK ROW 02 SNARE IN A FEW PLACES");
    await draw(page, [12, 1]); await says(page, "4/5 · CLICK 02 BASS IN COLUMN A");
    await page.keyboard.press("2"); await says(page, "4/5 · CLICK THE GRID FOR A FEW NOTES"); await draw(page, [0, 6], [8, 4]);
    await says(page, "5/5 · PLAY, THEN DRAG CUTOFF IN DEVICE UP OR DOWN"); assert.deepEqual(await outlined(page), ["Play pattern or song", "FILTER CUTOFF"]); await fits(page, SIZES);
    await button(page, "Skip all, end the guide").click();
    // On a pattern that has its beat it leads to an empty one and starts there from 1.
    await same("nor on a pattern that has its beat", async () => { await run(); await says(page, "PATTERN A HAS ITS BEAT · CLICK B TO MAKE ANOTHER"); assert.deepEqual([await outlined(page), await page.evaluate(() => document.querySelector(".st-m").textContent)], [["pattern B"], ""], "without GUIDE ENDED beside it"); });
    await fits(page, SIZES);
    await page.locator("#mx .mx-p b").nth(1).click(); await says(page, "1/5 · CLICK 01 DRUMS IN COLUMN B");
    assert.equal((await clip(page, 0)) + " | " + (await clip(page, 0, 1)), "0:36 12:37 4:37 8:36 | ", "both patterns as they were");
    await button(page, "Skip all, end the guide").click();
    await leave(page);
  }

  /* ── a project with work, and the band ── */
  {
    const page = await newcomer(1100, 620);
    await says(page, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES");
    await draw(page, [0, 0]); await page.waitForFunction(() => App.P.tracks[0].clips[0].length === 1);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("musiclab.v3") || "{}").tracks?.[0].clips[0].length === 1);
    await page.reload(); await ready(page); await page.waitForFunction(() => localStorage.getItem("musiclab.guide.v1") === "work"); // remembered: a blank project later does not bring it
    assert.deepEqual([await page.evaluate(() => [App.Guide.on(), document.querySelectorAll(".st-g").length]), await clip(page, 0)], [[false, 0], "0:36"], "a project with work is left alone");
    await leave(page);
    // Another project in the place of the open one: a reset starts the guide over, an opened project with work ends it.
    const other = await newcomer(1100, 620), file = (label) => other.getByRole("button", { name: "File", exact: true }).click().then(() => other.getByRole("menuitem", { name: label }).click());
    await says(other, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES"); await draw(other, [0, 0], [8, 0]); await other.keyboard.press("Space"); await says(other, "3/5 · CLICK ROW 02 SNARE IN A FEW PLACES");
    await file(/^Reset project/i); await other.locator("dialog[open] .confirm-action").click(); await says(other, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES");
    await draw(other, [0, 0], [8, 0]); await says(other, "2/5 · PRESS PLAY OR THE SPACE KEY"); // the reset stopped the player
    // So does a new one from Projects, under a name and a place of its own; the beat begun before stays in the list.
    await file(/^Projects/i); await other.locator("dialog[open]").getByRole("button", { name: "New project", exact: true }).click();
    await other.waitForFunction(() => App.P.name === "UNTITLED 2" && !document.querySelector("dialog[open]")); await says(other, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES"); assert.equal(await clip(other, 0), "");
    const mine = await other.evaluate(() => { const P = App.sanitize(App.newProject()); P.name = "MINE"; P.tracks[2].clips[3] = [{ s: 0, n: 60, l: 4, v: 0.8, p: 1 }]; return JSON.stringify(P); });
    const [picker] = await Promise.all([other.waitForEvent("filechooser"), file(/^Open file/i)]);
    await picker.setFiles({ name: "MINE.json", mimeType: "application/json", buffer: Buffer.from(mine) });
    await other.waitForFunction(() => App.P.name === "MINE" || document.querySelector("dialog[open] .confirm-action")); if (await other.locator("dialog[open] .confirm-action").count()) await other.locator("dialog[open] .confirm-action").click();
    await other.waitForFunction(() => App.P.name === "MINE" && !App.Guide.on());
    assert.deepEqual([await other.evaluate(() => document.querySelectorAll(".st-g, .guide-hit").length), await mark(other)], [0, "work"], "it gives way to a project with work");
    await leave(other);
    const band = await newcomer(1100, 620, {}, "?kids");
    await band.waitForFunction(() => document.body.classList.contains("band-open"), null, { timeout: 20000 }); await band.waitForTimeout(600); // its sounds are in: until then it does not leave
    assert.deepEqual([await band.evaluate(() => [App.Guide.on(), document.querySelectorAll("#ed canvas").length]), await mark(band)], [[false, 0], null], "never in the band");
    await band.evaluate(() => App.Kids.leave()); await says(band, "1/5 · CLICK ROW 01 KICK IN A FEW PLACES"); // the console is built now: its own first opening
    await draw(band, [0, 0], [8, 0]); await says(band, "2/5 · PRESS PLAY OR THE SPACE KEY");
    await band.evaluate(() => App.Kids.enter()); await band.waitForFunction(() => App.Kids.active && document.body.classList.contains("band-open"), null, { timeout: 20000 });
    await band.evaluate(() => App.Kids.leave()); await says(band, "2/5 · PRESS PLAY OR THE SPACE KEY"); // back from the band it goes on where it was
    await leave(band);
  }

  /* ── the closing line of the first walk has left by itself, and everything with it ── */
  await walk.waitForFunction(() => !App.Guide.on(), null, { timeout: 20000 });
  const stayed = await lasted(walk); assert.ok(stayed > 11000, "it stays twelve seconds: " + stayed + " ms");
  assert.deepEqual(await walk.evaluate(() => [document.querySelectorAll(".st-g, .guide-hit, .guide-new, .guide-cells").length, App.P.tracks[0].clips[0].length]), [0, 4]);
  await walk.mouse.move(5, 5); await walk.reload(); await ready(walk); await walk.waitForTimeout(600);
  assert.deepEqual([await walk.evaluate(() => App.Guide.on()), await mark(walk)], [false, "done"], "it is not shown again");
  await leave(walk);
};
