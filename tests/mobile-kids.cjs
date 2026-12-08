/* Pocket Band on a phone on its side: the same band in one landscape screen, played with real touch. The board stands in
   the middle as on the desk, the sources in a column at the left, A–D with Pořadí, Efekty and Kapela at the right;
   Pořadí, Efekty and Více open as drawers over the beats, and App.Kids.back (Android's back gesture, Escape) closes
   the top-most thing open. Held upright, a picture asks to turn the phone on its side. Touches go through the DevTools
   protocol in Chromium (real touch: taps, holds and carries); another engine taps with its touchscreen and holds and
   carries with the mouse, the same pointer events from another pointer. */
"use strict";
const assert = require("node:assert/strict");
const main = [824, 384], sizes = [[824, 384], [800, 360], [780, 360], [915, 412], [1024, 600]];

module.exports = async function mobileKids(reference) {
  const browser = reference.context().browser(), engine = browser.browserType().name(), chromium = engine === "chromium";
  const context = await browser.newContext({ viewport: { width: main[0], height: main[1] }, ...(engine !== "firefox" && { isMobile: true }), hasTouch: true, deviceScaleFactor: 3 });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.setDefaultTimeout(8000);
  const url = new URL(reference.url()); url.search = "?kids"; url.hash = "";
  const key = (k, attrs = "") => page.locator('#kids-root [data-k="' + k + '"]' + attrs).filter({ visible: true });
  const cell = (row, col) => key("note", '[data-row="' + row + '"][data-col="' + col + '"]');
  // A card scrolled out of the column of sources is brought into it first, as a finger swiping the column would.
  const center = async (locator) => { await locator.scrollIntoViewIfNeeded(); const b = await locator.boundingBox(); assert.ok(b, "no box"); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const settle = () => page.waitForTimeout(260); // a drawer slides in for 180 ms
  let cdp;
  // One finger, as a phone sends it: down, moves, up (in another engine, the mouse).
  const finger = async (type, x = 0, y = 0) => {
    if (cdp) return cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1, radiusX: 6, radiusY: 6, force: 1 }] });
    if (type === "touchStart") { await page.mouse.move(x, y); await page.mouse.down(); } else if (type === "touchMove") await page.mouse.move(x, y); else await page.mouse.up();
  };
  async function tap(locator) { const c = await center(locator); await page.touchscreen.tap(c.x, c.y); }
  async function hold(locator, ms) { const c = await center(locator); await finger("touchStart", c.x, c.y); await page.waitForTimeout(ms); await finger("touchEnd"); }
  async function carry(from, to, { steps = 10, wait = 0, via = null } = {}) {
    await finger("touchStart", from.x, from.y);
    const path = via ? [via, to] : [to];
    let at = from;
    for (const [n, point] of path.entries()) {
      for (let i = 1; i <= steps; i++) { await finger("touchMove", at.x + (point.x - at.x) * i / steps, at.y + (point.y - at.y) * i / steps); await page.waitForTimeout(16); }
      at = point;
      if (n === 0 && via) await page.waitForTimeout(wait);
    }
    await page.waitForTimeout(60); await finger("touchEnd"); await page.waitForTimeout(120);
  }
  const notes = () => page.evaluate(() => { const M = App.KidsMusic, P = App.P; return M.grid(P, M.part(P), P.sel.p).map(r => r.map(v => v ? 1 : 0).join("")); });
  const opened = () => page.evaluate(() => ({ drawer: [...document.querySelectorAll("#kids-band .kv-drawer")].filter(d => !d.hidden).map(d => d.dataset.drawer).join(","),
    sheet: document.querySelector("#kids-band .kv-sheet:not([hidden])")?.className.replace("kv-sheet ", "") || "", menu: !!document.querySelector("#kids-band .kv-header-menu[open]"),
    stage: !document.querySelector("#kids-band .kv-stage").hidden, scopes: !document.querySelector("#kids-band .kv-scopes").hidden, room: !document.getElementById("kids-sound").hidden }));
  const shut = { drawer: "", sheet: "", menu: false, stage: false, scopes: false, room: false };
  async function closesWithBack(what) {
    assert.equal(await page.evaluate(() => App.Kids.back()), true, "back closes " + what);
    assert.deepEqual(await opened(), shut, "nothing is left open after " + what);
    assert.equal(await page.evaluate(() => App.Kids.back()), false, "with nothing open back says so (" + what + ")");
  }
  // The phone's face at one size: nothing overflows, every target keeps 48 px, inside the screen and uncovered, every
  // word inside its button, every caption 13 px, the board's 6 × 8 beats at least 48 px; in the column of sources only
  // the cards in sight count.
  async function layout(label) {
    const issues = await page.evaluate(async () => {
      await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame);
      const out = [], root = document.getElementById("kids-root"), band = document.getElementById("kids-band"), rail = band.querySelector(".kv-sources").getBoundingClientRect();
      if (!band.classList.contains("kv-phone")) out.push("not the phone's face");
      for (const el of [document.documentElement, document.body, root, band, band.querySelector(".kv-shell"), ...band.querySelectorAll(".kv-drawer:not([hidden])")])
        if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) out.push((el.id || el.className) + " overflows");
      for (const el of band.querySelectorAll("button,summary,input[type=range]")) {
        if (el.closest("[hidden],[inert]") || !el.getClientRects().length || el.closest("details:not([open])") && !el.closest("summary")) continue;
        const target = el.matches("input") ? el.parentElement : el, r = target.getBoundingClientRect(), id = el.dataset.k || el.getAttribute("aria-label");
        if (el.closest(".kv-sources") && (r.top < rail.top - .5 || r.bottom > rail.bottom + .5)) continue; // scrolled out of the column
        if (r.width < 47.9 || r.height < 47.9) out.push(id + " measures " + r.width.toFixed(1) + "×" + r.height.toFixed(1));
        if (r.x < -.5 || r.y < -.5 || r.right > innerWidth + .5 || r.bottom > innerHeight + .5) out.push(id + " outside the screen");
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2), under = el.matches(".kv-cell") && hit?.closest(".kv-drawer"); // a drawer lies over the beats
        if (!el.disabled && !el.matches("input") && !under && (!hit || !el.contains(hit))) out.push(id + " is covered at its centre");
        if (el.matches("input")) continue;
        // A word in the button's flow stays inside it; a tag hung on it (a member's name on the stage) stands apart.
        const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), hung = e => e && e !== el && (getComputedStyle(e).position === "absolute" || hung(e.parentElement));
        while (words.nextNode()) {
          if (!words.currentNode.textContent.trim() || hung(words.currentNode.parentElement)) continue;
          const range = document.createRange(); range.selectNodeContents(words.currentNode);
          for (const t of range.getClientRects())
            if (t.width && (t.left < r.left - .5 || t.right > r.right + .5 || t.top < r.top - .5 || t.bottom > r.bottom + .5)) out.push(JSON.stringify(words.currentNode.textContent.trim().slice(0, 20)) + " runs out of " + id);
        }
      }
      const walk = document.createTreeWalker(band, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const t = walk.currentNode, e = t.parentElement;
        if (!t.textContent.trim() || e.closest("[hidden]") || !e.getClientRects().length) continue;
        const size = parseFloat(getComputedStyle(e).fontSize); if (size < 12.95) out.push(JSON.stringify(t.textContent.trim().slice(0, 20)) + " at " + size + "px");
      }
      const beats = [...band.querySelectorAll(".kv-cell")].filter(c => c.getClientRects().length).map(c => c.getBoundingClientRect());
      if (beats.length && (beats.length !== 48 || beats.some(b => b.width < 47.9 || b.height < 47.9))) out.push("beats: " + beats.length + ", smallest " + Math.min(...beats.map(b => b.width)).toFixed(1) + "×" + Math.min(...beats.map(b => b.height)).toFixed(1));
      return [...new Set(out)];
    });
    assert.deepEqual(issues, [], label + " at " + page.viewportSize().width + "×" + page.viewportSize().height + ": " + issues.join(", "));
  }
  try {
    await page.goto(url.href);
    await page.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    cdp = chromium ? await context.newCDPSession(page) : null;

    // Every size: the desk of the phone's face and each drawer on it. The short tablet shows the beat numbers too.
    await page.evaluate(() => { for (const [t, r, c] of [[0, 3, 0], [0, 1, 4], [4, 0, 2]]) { App.Kids.dispatch("track", t); App.Kids.dispatch("note", r, c); } App.Kids.dispatch("track", 4); App.Kids.dispatch("chain", Array.from({ length: 32 }, (_, k) => k % 4)); });
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height }); await page.waitForTimeout(150);
      await layout("Desk");
      assert.equal(await page.locator(".kv-beats").isVisible(), height >= 380, "the beat numbers stand over the board where the height allows");
      // The column holds the sets under Sady, then the musicians under Hudebníci, as the tablet does, each heading whole.
      assert.deepEqual(await page.evaluate(() => {
        const column = document.querySelector("#kids-band .kv-sources");
        return [...column.children].sort((a, b) => a.offsetTop - b.offsetTop).map(e => e.matches(".kv-sources-title") ? e.textContent + (e.scrollWidth > e.clientWidth ? " cut" : "") : +e.dataset.index);
      }), ["Sady", 4, 8, 5, 9, 6, 10, 7, 11, "Hudebníci", 0, 1, 2, 3], "the column groups the sets and the musicians under their headings at " + width + "×" + height);
      for (const opener of ["more", "orderOpen", "effectsOpen"]) { await tap(key(opener)); await settle(); await layout("Drawer " + opener); await tap(key("drawerClose")); }
      // Nahrát hlas, Písničky and Rodiče wear in Více pictures as large as the header's, growing with a taller screen.
      await tap(key("more")); await settle();
      const pictures = await page.evaluate(() => {
        const size = b => Math.round(b.querySelector(":scope > svg").getBoundingClientRect().width);
        return { more: [...document.querySelectorAll("#kids-band .kv-more-keys .kv-captioned")].map(size), header: size(document.querySelector('#kids-band .kv-header [data-k="undo"]')) };
      });
      await tap(key("drawerClose"));
      assert.ok(pictures.more.length === 3 && pictures.more.every(w => w === pictures.header), "Více's pictures as large as the header's at " + width + "×" + height + ": " + JSON.stringify(pictures));
      // Hrát na obrázky where the beat numbers stand over the board: "Ťukej sem" in the corner over the pictures, at
      // 13 px on one line inside it.
      if (height >= 380) {
        await page.evaluate(() => App.Kids.dispatch("arm"));
        await page.waitForFunction(() => document.querySelector("#kids-band .kv-board.kv-live-input"));
        const cue = await page.evaluate(() => {
          // Measured from the corner's start: an overflow centred in it would count only its half on the far side.
          const t = document.querySelector("#kids-band .kv-board-title"), words = getComputedStyle(t, "::after"), style = t.style.cssText;
          t.style.justifyContent = t.style.alignItems = "flex-start";
          const inside = t.scrollWidth <= t.clientWidth + 1 && t.scrollHeight <= t.clientHeight + 1; t.style.cssText = style;
          return { words: words.content, size: parseFloat(words.fontSize), inside };
        });
        await page.evaluate(() => { App.Kids.dispatch("disarm"); if (App.Seq.playing) App.Kids.dispatch("play"); });
        await page.waitForFunction(() => !App.Seq.playing);
        assert.deepEqual(cue, { words: '"Ťukej sem"', size: 13, inside: true }, "the cue over the pictures at " + width + "×" + height);
      }
      // In Pořadí the + follows the last place, in whichever row it stands, where the next piece will land.
      await page.evaluate(() => App.Kids.dispatch("chain", Array.from({ length: 13 }, (_, k) => k % 4)));
      await tap(key("orderOpen")); await settle();
      assert.equal(await page.evaluate(() => {
        const strip = document.querySelector("#kids-band .kv-drawer-order .kv-arrange"), places = [...strip.querySelectorAll(".kv-chain-print i")].map(p => p.getBoundingClientRect());
        const last = places.at(-1), add = strip.querySelector('[data-k="appendSlot"]').getBoundingClientRect();
        return Math.abs(add.top - last.top) < 2 && add.left > last.right - .5 && add.left - last.right < 12 || add.top > last.bottom - .5 && Math.abs(add.left - places[0].left) < 2;
      }), true, "the + follows the last place of a song in two rows at " + width + "×" + height);
      await tap(key("drawerClose"));
      await page.evaluate(() => App.Kids.dispatch("chain", Array.from({ length: 32 }, (_, k) => k % 4)));
      // The larger effect room: the words at the ends of its horizontal axis stand apart and inside it in every scene,
      // and its two screens are named as the screens view names them.
      await tap(key("effectsOpen")); await settle(); await tap(key("sound"));
      await page.waitForFunction(() => !document.getElementById("kids-sound").hidden);
      for (const mode of ["spin", "motion", "colour", "echo"]) { // the echo last, as the room was
        await tap(page.locator('#kids-sound [data-mode="' + mode + '"]').filter({ visible: true }));
        const ends = await page.evaluate(() => {
          const axis = document.querySelector("#kids-sound .ks-axis-x"), box = axis.getBoundingClientRect();
          const [a, b] = [...axis.querySelectorAll(".ks-end")].map(e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); });
          return { gap: Math.round(b.left - a.right), inside: a.left >= box.left - .5 && b.right <= box.right + .5 && a.left >= 0 && b.right <= innerWidth };
        });
        assert.ok(ends.gap >= 8 && ends.inside, "the words of the " + mode + " axis stand apart inside it at " + width + "×" + height + ": " + JSON.stringify(ends));
      }
      assert.deepEqual(await page.evaluate(() => [[...document.querySelectorAll("#kids-sound .ks-screen>span")].map(s => s.textContent), [...document.querySelectorAll("#kids-band .kv-scopes figcaption")].slice(0, 2).map(s => s.textContent)]),
        [["Vlna", "Hloubky a výšky"], ["Vlna", "Hloubky a výšky"]], "the room names its screens as the screens view does");
      assert.equal(await page.evaluate(() => App.Kids.back()), true); await tap(key("drawerClose"));
      // The shelf with a name being typed: Hotovo and Zrušit hold their words; back leaves the old name, a second back
      // closes the shelf.
      const name = await page.evaluate(() => App.P.name);
      await tap(key("more")); await settle(); await tap(key("shelf")); await tap(key("rename"));
      await page.keyboard.type("Ovce");
      await layout("Shelf renaming");
      assert.equal(await page.evaluate(() => App.Kids.back()), true);
      assert.deepEqual([(await opened()).sheet, await page.locator("#kids-band .kv-rename-row").count(), await page.evaluate(() => App.P.name)], ["kv-sheet-shelf", 0, name],
        "back while a name is typed leaves the name as it was and the shelf open");
      await closesWithBack("the shelf after a name left as it was");
    }
    await page.evaluate(() => { App.Kids.dispatch("chain", []); App.Kids.dispatch("erasePiece"); });
    await page.setViewportSize({ width: main[0], height: main[1] }); await page.waitForTimeout(150);

    // Held upright the band is covered by a picture asking to turn it, and is there as it was when turned back. A turn
    // reaches the page's media queries at its next frame (WebKit's later than Chromium's), so the checks wait for two.
    const frames = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    await page.setViewportSize({ width: main[1], height: main[0] }); await frames();
    assert.deepEqual(await page.evaluate(() => { const t = document.querySelector(".kv-turn"); return [getComputedStyle(t).display !== "none", t.querySelector(".kv-turn-upright").textContent, document.getElementById("kids-band").inert]; }),
      [true, "Otoč na šířku", true], "upright, a picture asks to turn the phone on its side");
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".kv-turn-note > span")].filter(s => s.getClientRects().length).map(s => s.textContent)),
      ["Kapela hraje na šířku, na telefonu i na tabletu."], "on a phone the cover leaves out what a computer's window needs");
    await page.setViewportSize({ width: main[0], height: main[1] }); await frames();
    assert.deepEqual(await page.evaluate(() => [getComputedStyle(document.querySelector(".kv-turn")).display, document.getElementById("kids-band").inert, document.getElementById("kids-band").classList.contains("kv-phone")]), ["none", false, true]);

    // Back closes the top-most thing open: each drawer, a menu, the stage, the screens, the shelf, the costumes, the
    // larger effect room; Escape does the same. With nothing open it says false, for Android to leave.
    assert.deepEqual(await opened(), shut); assert.equal(await page.evaluate(() => App.Kids.back()), false);
    for (const opener of ["more", "orderOpen", "effectsOpen"]) {
      await tap(key(opener)); await settle();
      assert.equal(await key(opener).getAttribute("aria-pressed"), "true");
      await closesWithBack("the drawer of " + opener);
      assert.equal(await key(opener).getAttribute("aria-pressed"), "false");
    }
    await tap(key("song")); assert.equal((await opened()).menu, true); await closesWithBack("the menu of what plays");
    await tap(key("stage")); assert.equal((await opened()).stage, true); await closesWithBack("the stage");
    await tap(key("scopes")); assert.equal((await opened()).scopes, true); await closesWithBack("the screens");
    await tap(key("more")); await settle(); await tap(key("shelf"));
    assert.deepEqual([(await opened()).sheet, (await opened()).drawer], ["kv-sheet-shelf", ""], "the shelf opens over the drawer it was opened from");
    await closesWithBack("the shelf");
    // Záloha held on the shelf opens the backup page, which leads back to the shelf: its Zpátky, at Záloha, and back.
    await tap(key("more")); await settle(); await tap(key("shelf"));
    await hold(key("backup"), 2300);
    assert.equal((await opened()).sheet, "kv-sheet-backup", "Záloha held for two seconds opens the backup page");
    await tap(key("back"));
    assert.deepEqual([(await opened()).sheet, await page.evaluate(() => document.activeElement?.dataset.k)], ["kv-sheet-shelf", "backup"], "Zpátky on the backup page returns to the shelf, at Záloha");
    await hold(key("backup"), 2300);
    assert.equal(await page.evaluate(() => App.Kids.back()), true);
    assert.equal((await opened()).sheet, "kv-sheet-shelf", "back on the backup page returns to the shelf");
    await closesWithBack("the shelf after the backup page");
    await hold(key("track", '[data-index="0"]'), 1100);
    assert.equal((await opened()).sheet, "kv-sheet-wardrobe", "a held musician opens its costumes");
    await closesWithBack("the costumes");
    await tap(key("effectsOpen")); await settle(); await tap(key("sound"));
    await page.waitForFunction(() => !document.getElementById("kids-sound").hidden);
    assert.equal(await page.evaluate(() => App.Kids.back()), true);
    assert.deepEqual(await opened(), { ...shut, drawer: "effects" }, "back from the larger room comes back to the drawer it was opened from");
    await closesWithBack("the drawer under the larger effect room");
    await tap(key("orderOpen")); await settle(); await page.keyboard.press("Escape");
    assert.deepEqual(await opened(), shut, "Escape closes the drawer as back does");

    // The board as on the desk: a tap places a note, a hold accents it, a swipe along a row paints it, a pad's picture
    // carried to a beat stamps it, a note carried to another beat moves there.
    await tap(cell(0, 0));
    assert.equal((await notes())[0], "10000000", "a tap places a note");
    await hold(cell(0, 0), 1100);
    assert.equal(await cell(0, 0).getAttribute("data-expression"), "1", "a hold accents it");
    await carry(await center(cell(2, 1)), await center(cell(2, 6)));
    assert.equal((await notes())[2], "01111110", "a swipe along a row paints every empty beat it crosses");
    await page.evaluate(() => App.Kids.dispatch("undo"));
    assert.equal((await notes())[2], "00000000", "and one Zpět takes the whole stroke back");
    await carry(await center(key("pad", '[data-row="4"]')), await center(cell(4, 3)));
    assert.equal((await notes())[4], "00010000", "a pad's picture carried to a beat stamps it");
    await carry(await center(cell(4, 3)), await center(cell(5, 6)));
    assert.deepEqual([(await notes())[4], (await notes())[5]], ["00000000", "00000010"], "a note carried to another beat moves there");

    // A sound carried onto the closed Efekty and held there opens the effects, and plays through the pad where it lands.
    await tap(key("effectsOpen")); await settle();
    const fxPad = page.locator("#kids-band .ks-pad"), padBox = await fxPad.boundingBox(), onPad = { x: padBox.x + padBox.width * .8, y: padBox.y + padBox.height * .3 };
    await tap(key("drawerClose"));
    await carry(await center(key("pad", '[data-row="2"]')), onPad, { via: await center(key("effectsOpen")), wait: 800 });
    assert.deepEqual(await page.evaluate(() => [[...document.querySelectorAll("#kids-band .kv-drawer")].filter(d => !d.hidden).map(d => d.dataset.drawer).join(), +App.P.fx.mixDelay > 0, +App.P.fx.mixReverb > 0]),
      ["effects", true, true], "the sound held over Efekty opens it and lands on the pad, which sets the echo where it lands");
    await page.evaluate(() => { App.Kids.dispatch("undo"); App.Kids.back(); });

    // The song: a letter carried into Pořadí goes into the song, a letter held over the closed Pořadí opens it to land, a
    // place carried along the strip moves, and a place held plays the song from there.
    await tap(key("orderOpen")); await settle();
    const strip = page.locator("#kids-band .kv-arrange");
    await carry(await center(key("pattern", '[data-index="1"]')), await center(strip));
    assert.deepEqual(await page.evaluate(() => App.P.chain), [1], "B carried into the strip goes into the song");
    const into = await center(strip); // where the strip stands while its drawer is open
    await tap(key("drawerClose"));
    await carry(await center(key("pattern", '[data-index="0"]')), into, { via: await center(key("orderOpen")), wait: 800 });
    assert.deepEqual([await page.evaluate(() => App.P.chain), (await opened()).drawer], [[1, 0], "order"], "A held over Pořadí opens the strip, and lands on it");
    const places = page.locator("#kids-band .kv-chain-print i");
    const last = await places.nth(1).boundingBox();
    await carry(await center(places.nth(0)), { x: last.x + last.width * .85, y: last.y + last.height / 2 });
    assert.deepEqual(await page.evaluate(() => App.P.chain), [0, 1], "a place carried along the strip moves");
    const [first, second] = [await places.nth(0).boundingBox(), await places.nth(1).boundingBox()];
    await carry(await center(key("pattern", '[data-index="2"]')), { x: (first.x + first.width + second.x) / 2, y: first.y + first.height / 2 });
    assert.deepEqual(await page.evaluate(() => App.P.chain), [0, 2, 1], "a letter carried onto the gap between two places lands between them");
    await page.evaluate(() => App.Kids.dispatch("undo"));
    await hold(places.nth(1), 1100);
    assert.deepEqual(await page.evaluate(() => [App.P.song, App.Seq.playing, [...document.querySelectorAll("#kids-band .kv-chain-print i")].findIndex(t => t.classList.contains("kv-start"))]), [1, false, 1],
      "a place held while the band is stopped is where the whole song will start");
    await tap(key("drawerClose"));

    // Playing plays the notes: the drums' level rises on their beats, and the place held is where the song starts.
    await tap(cell(0, 0));
    await tap(key("track", '[data-index="0"]')); await tap(cell(3, 0)); await tap(cell(3, 4));
    await page.waitForFunction(() => App.KidsMusic.levels()[0] < .02, null, { timeout: 4000 });
    await tap(key("play"));
    await page.waitForFunction(() => App.Seq.playing && App.Seq.frame()?.si === 1, null, { timeout: 4000 });
    await page.waitForFunction(() => App.KidsMusic.levels()[0] > .02, null, { timeout: 4000 });
    await tap(key("play"));
    await page.waitForFunction(() => !App.Seq.playing);

    // Hrát na obrázky from a stopped band on a phone too short for the beat numbers: the column moving through the
    // count-in takes their colour, and "Ťukej sem" stands on the board beside the pictures until they are tapped.
    await page.setViewportSize({ width: 780, height: 360 }); await page.waitForTimeout(150);
    const board = () => page.evaluate(() => {
      const b = document.querySelector("#kids-band .kv-board"), beat = b.querySelector(".kv-cell.beat"), cue = getComputedStyle(b, "::after");
      const shown = !["none", "normal", ""].includes(cue.content);
      return { beat: beat && getComputedStyle(beat).backgroundColor, cue: shown ? cue.content : "", beside: !shown || b.getBoundingClientRect().left + parseFloat(cue.left) >= b.querySelector(".kv-row-pad").getBoundingClientRect().right };
    });
    await tap(key("more")); await settle(); await tap(key("arm"));
    await page.waitForFunction(() => document.querySelector("#kids-band .kv-board.kv-counting .kv-cell.beat"));
    assert.deepEqual([await board(), await page.locator("#kids-band .kv-score-head").isVisible()], [{ beat: "rgb(247, 160, 124)", cue: '"← Ťukej sem"', beside: true }, false],
      "the count-in moves across the board in the beat numbers' colour, the cue beside the pictures, the header row still away");
    await page.waitForFunction(() => !document.querySelector("#kids-band .kv-board.kv-counting") && document.querySelector("#kids-band .kv-board .kv-cell.beat"), null, { timeout: 6000 });
    assert.deepEqual(await board(), { beat: "rgb(255, 215, 124)", cue: '"← Ťukej sem"', beside: true }, "the loop writes in its own colour, the cue still there");
    await tap(key("pad", '[data-row="1"]'));
    assert.equal((await board()).cue, "", "the first tap after the count-in takes the cue away");
    await tap(key("finishTaps"));
    if (await page.evaluate(() => App.Seq.playing)) await tap(key("play"));
    await page.waitForFunction(() => !App.Seq.playing);

    // Nahrát hlas in Více: a refused microphone says where to allow it (in the browser, or in the Android app's
    // settings) and leaves Více open to try again; a voice recorded closes Více, the voice's rows on the board.
    await page.evaluate(() => {
      const devices = navigator.mediaDevices; window.phoneMic = { devices, deny: true };
      Object.defineProperty(devices, "getUserMedia", { configurable: true, value: async () => {
        if (phoneMic.deny) throw new DOMException("Permission denied", "NotAllowedError");
        const ctx = App.E.ctx, osc = ctx.createOscillator(), gain = ctx.createGain(), out = ctx.createMediaStreamDestination();
        osc.frequency.value = 307; gain.gain.value = .28; osc.connect(gain).connect(out); osc.start(); phoneMic.osc = osc;
        return out.stream;
      } });
    });
    const saying = text => page.waitForFunction(text => document.querySelector("#kids-band .kv-flash.visible")?.textContent === text, text, { timeout: 6000 });
    await tap(key("more")); await settle(); await tap(key("mic"));
    await saying("Mikrofon je zakázaný: povol ho v prohlížeči");
    assert.equal((await opened()).drawer, "more", "a refused microphone leaves Více open to try again");
    await page.waitForTimeout(1200); // the band's word passes before the next
    await page.evaluate(() => document.documentElement.classList.add("android"));
    await tap(key("mic"));
    await saying("Mikrofon je zakázaný: povol ho v nastavení aplikace");
    await page.evaluate(() => { document.documentElement.classList.remove("android"); phoneMic.deny = false; });
    await page.waitForTimeout(1200);
    await tap(key("mic"));
    await page.waitForFunction(() => App.KidsMusic.recording() === "recording" && App.KidsMusic.micLevel() > .1);
    await page.waitForTimeout(400);
    await tap(key("mic"));
    await saying("Hlas nahrán");
    assert.deepEqual([(await opened()).drawer, await page.locator('#kids-band .kv-musician[data-index="3"]').getAttribute("aria-pressed")], ["", "true"],
      "a voice recorded closes Více, with the voice on the board");
    await page.evaluate(() => { phoneMic.osc.stop(); delete phoneMic.devices.getUserMedia; });
    await page.setViewportSize({ width: main[0], height: main[1] }); await page.waitForTimeout(150);

    // The stage: the band of the piece, a tap plays a member, a hold sits its part down until a tap stands it up.
    await page.evaluate(() => App.Kids.dispatch("song", false));
    await tap(key("stage")); await page.waitForFunction(() => document.querySelectorAll("#kids-band .kv-member").length > 0);
    await layout("Stage");
    const drummer = page.locator('#kids-band .kv-member[data-key="0"]');
    await page.waitForFunction(() => App.KidsMusic.levels()[0] < .02, null, { timeout: 4000 });
    await tap(drummer);
    await page.waitForFunction(() => App.KidsMusic.levels()[0] > .02, null, { timeout: 3000 });
    await hold(drummer, 1100);
    assert.deepEqual(await page.evaluate(() => [App.KidsMusic.resting(App.P, 0), document.querySelector('#kids-band .kv-member[data-key="0"]').classList.contains("kv-seated")]), [true, true], "a held member sits down");
    await tap(drummer);
    assert.equal(await page.evaluate(() => App.KidsMusic.resting(App.P, 0)), false, "and a tap stands it up");
    await closesWithBack("the stage with its band");

    // A cover held on the shelf asks the console's question; after a finger's hold its strip speaks of a tap and of
    // back, and back (App.back, as Android's gesture) changes nothing and brings the band again.
    await tap(key("more")); await settle(); await tap(key("shelf")); await tap(key("save"));
    await hold(key("slot", '[data-index="0"]'), 2300);
    await page.waitForFunction(() => document.querySelector("dialog[open]"));
    assert.equal(await page.locator("dialog[open] .dlg-tip").textContent(), chromium ? "TAP THE THICK BUTTON TO GO ON · CANCEL OR BACK CHANGES NOTHING" : "THE THICK BUTTON GOES AHEAD · CANCEL OR ESC CHANGES NOTHING",
      "the console's question speaks to the hand that held the cover: a finger, or the mouse");
    assert.equal(await page.evaluate(() => App.back()), true);
    await page.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    assert.deepEqual(errors, []);
    console.log("Pocket Band on a phone · landscape at 824×384, 800×360, 780×360, 915×412 and a short tablet, every target 48 px, every word inside its button and every caption 13 px, the sources grouped under their headings, three drawers with the + after the last place, Více's pictures as large as the header's, the cue in its corner, the larger room's axes apart, back and Escape closing what is open (a name being typed first, the backup page to the shelf), the upright cover, real touch on the board, the strip, the effects and the stage, the count-in and its cue on a short phone, a refused and a recorded voice, playing heard, the console's question to a finger · " + engine + (chromium ? " touch" : " taps, the mouse holding and carrying"));
  } finally { await context.close(); }
};
