/* What the page asks of a phone (docs/js/phone.js), against stand-ins for the calls a browser may lack: the audio
   session that lets an iPhone on silent be heard, the screen that stays on while music plays, and the rest an iPhone's
   page takes when it leaves the screen. A test cannot press a ring switch: what is checked is what the page asks for,
   and when. */
"use strict";
const assert = require("node:assert/strict");

// WebKit's audio session as its source has it: a microphone opens under "auto" and "play-and-record" only.
function standIns({ touch, refuse }) {
  const log = window.phoneLog = [], locks = window.phoneLocks = [];
  let type = "auto", hidden = false;
  Object.defineProperty(navigator, "audioSession", { configurable: true, value: { get type() { return type; }, set type(v) { type = v; log.push("session " + v); } } });
  Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, get: () => touch });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  window.leave = (gone) => { hidden = gone; if (gone) for (const l of locks) if (!l.released) l.drop(); document.dispatchEvent(new Event("visibilitychange")); };
  Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { async request(kind) {
    log.push("lock " + kind);
    if (refuse) throw new DOMException("saving the battery", "NotAllowedError");
    const l = new EventTarget(); l.released = false;
    l.drop = () => { if (!l.released) { l.released = true; l.dispatchEvent(new Event("release")); } };
    l.release = async () => { log.push("unlock"); l.drop(); };
    locks.push(l); return l;
  } } });
  const devices = window.phoneDevices = navigator.mediaDevices; // WebKit drops a wrapper nothing refers to
  window.phoneMic = { answer: "stream" };
  if (devices) Object.defineProperty(devices, "getUserMedia", { configurable: true, value: async () => {
    log.push("mic under " + type);
    if (type !== "auto" && type !== "play-and-record") throw new DOMException("AudioSession category is not compatible with audio capture.", "InvalidStateError");
    if (phoneMic.answer !== "stream") throw new DOMException("refused", phoneMic.answer);
    return App.E.ctx.createMediaStreamDestination().stream;
  } });
}

module.exports = async function phone(reference) {
  const browser = reference.context().browser(), base = new URL(reference.url()); base.search = ""; base.hash = "";
  // A browser without these calls carries on as before: nothing is asked and nothing fails.
  assert.deepEqual(await reference.evaluate(() => [typeof App.session, typeof App.screenOn, typeof App.rest, typeof App.wake]), ["function", "function", "function", "function"]);

  const open = async (setting, path = "") => {
    const context = await browser.newContext({ viewport: { width: 1100, height: 620 } }), errors = [];
    await context.addInitScript(standIns, { touch: 5, refuse: false, ...setting });
    const page = await context.newPage(); page.setDefaultTimeout(9000);
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(base.href + path);
    await page.waitForFunction(() => App.Seq && App.P && (App.Kids.active || document.querySelector("#ed canvas")));
    const log = (from) => page.evaluate(from => window.phoneLog.filter(line => !from || line.startsWith(from)), from);
    return { context, page, errors, log };
  };

  // Sound on a silent iPhone: "playback" is set once the first touch starts the sound, not before. The microphone opens
  // under "play-and-record", and "playback" comes back when it closes, when it is refused and when it is closed while
  // the browser still asks.
  {
    const { context, page, errors, log } = await open({});
    assert.deepEqual(await log("session"), [], "nothing is asked for before the first touch");
    await page.locator("#top .bt").filter({ hasText: /^PLAY$/ }).click();
    await page.waitForFunction(() => App.Seq.playing && App.E.ctx.state === "running");
    assert.deepEqual(await log("session"), ["session playback"]);
    await page.waitForFunction(() => phoneLog.includes("lock screen")); // asked for by a timer of its own while it plays: not in the middle of what follows
    const mic = (answer) => page.evaluate(async (answer) => { phoneLog.length = 0; phoneMic.answer = answer; try { await App.E.openInput(); return "open"; } catch (e) { return e.name; } }, answer);
    assert.equal(await mic("stream"), "open");
    assert.deepEqual(await log(), ["session play-and-record", "mic under play-and-record"]);
    await page.evaluate(() => { phoneLog.length = 0; App.E.closeInput(); });
    assert.deepEqual(await log(), ["session playback"]);
    assert.equal(await mic("NotAllowedError"), "NotAllowedError");
    assert.deepEqual(await log(), ["session play-and-record", "mic under play-and-record", "session playback"], "a refused microphone leaves the sound as it was");
    assert.equal(await page.evaluate(async () => { phoneLog.length = 0; phoneMic.answer = "stream"; const asked = App.E.openInput(); App.E.closeInput(); try { await asked; return "open"; } catch (e) { return e.message; } }), "INPUT CLOSED");
    assert.equal(await page.evaluate(() => navigator.audioSession.type), "playback");
    assert.deepEqual(errors, []);
    await context.close();
  }

  // The screen: asked once while the music plays, let go when it stops, asked again when the page comes back, and never
  // over and over where the browser refuses.
  {
    const { context, page, errors, log } = await open({ touch: 0 }), play = page.locator("#top .bt").filter({ hasText: /^(PLAY|STOP)$/ }).first();
    await page.waitForTimeout(600);
    assert.deepEqual(await log("lock"), [], "a silent page lets the screen sleep");
    await play.click();
    await page.waitForFunction(() => phoneLocks.length === 1 && !phoneLocks[0].released);
    await page.evaluate(() => leave(true));
    assert.equal(await page.evaluate(() => App.Seq.playing), true, "with no touch the music goes on behind another tab");
    await page.waitForTimeout(600);
    assert.equal((await log("lock")).length, 1, "nothing is asked for out of sight");
    await page.evaluate(() => leave(false));
    await page.waitForFunction(() => phoneLocks.length === 2 && !phoneLocks[1].released);
    await play.click();
    await page.waitForFunction(() => !App.Seq.playing && phoneLocks.every(l => l.released));
    // Started and stopped before the browser has answered: the lock that comes late is let go at once.
    await page.evaluate(async () => { App.screenOn(true); App.screenOn(false); await new Promise(r => setTimeout(r, 50)); });
    assert.equal(await page.evaluate(() => phoneLocks.every(l => l.released)), true);
    assert.deepEqual(errors, []);
    await context.close();
  }
  {
    const { context, page, errors, log } = await open({ refuse: true });
    await page.locator("#top .bt").filter({ hasText: /^PLAY$/ }).click();
    await page.waitForFunction(() => App.Seq.playing && phoneLog.includes("lock screen"));
    await page.waitForTimeout(1200);
    assert.equal((await log("lock")).length, 1, "a refusal is taken once");
    assert.deepEqual(errors, []);
    await context.close();
  }

  // Leaving the screen of an iPhone, in both faces: the transport stops and the clock rests, and the clock goes on when
  // the page is back. The music waits for its button.
  for (const path of ["", "?kids"]) {
    const { context, page, errors } = await open({}, path);
    const play = path ? page.locator('[data-k="play"]').first() : page.locator("#top .bt").filter({ hasText: /^PLAY$/ });
    await play.click();
    await page.waitForFunction(() => App.Seq.playing && App.E.ctx.state === "running");
    await page.evaluate(() => leave(true));
    await page.waitForFunction(() => !App.Seq.playing && App.E.ctx.state === "suspended", null, { timeout: 4000 });
    await page.evaluate(() => leave(false));
    await page.waitForFunction(() => App.E.ctx.state === "running");
    assert.equal(await page.evaluate(() => App.Seq.playing), false);
    assert.deepEqual(errors, [], path);
    await context.close();
  }
  // A tap right after a drag counts. Chromium on Android, Windows and Linux throws whatever a finger lets go of while it
  // moves, and the next tap only stopped that throw: no click, for a picture thrown onto the board, a stroke on the
  // effect pad, a value slid on the console. A Mac's Chromium throws nothing: there this only checks that taps work.
  if (browser.browserType().name() === "chromium") for (const [query, width, height, isMobile] of [["?kids", 1180, 820, false], ["", 824, 384, true], ["", 1366, 768, false]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile }), page = await context.newPage(), errors = [];
    page.setDefaultTimeout(9000); page.on("pageerror", e => errors.push(e.message));
    await page.goto(base.href + query);
    await page.waitForFunction(() => App.P && (App.Kids?.active ? document.querySelector("#kids-root:not([hidden]) .kv-cell") : document.querySelector("#mx .cl")));
    const cdp = await context.newCDPSession(page), nap = ms => page.waitForTimeout(ms);
    const touch = (type, at) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1], id: 1, radiusX: 4, radiusY: 4 }] : [] });
    const on = async (selector, n = 0, fx = .5, fy = .5) => { const b = await page.locator(selector).nth(n).boundingBox(); return [b.x + b.width * fx, b.y + b.height * fy]; };
    const thrown = async (from, to) => { await touch("touchStart", from); for (let k = 1; k <= 6; k++) { await touch("touchMove", from.map((v, i) => v + (to[i] - v) * k / 6)); await nap(16); } await touch("touchEnd"); };
    const tap = async at => { await page.evaluate(() => { window.tapped = 0; addEventListener("click", () => window.tapped++, { capture: true, once: true }); }); await nap(60); await touch("touchStart", at); await touch("touchEnd"); await page.waitForFunction(() => window.tapped, null, { timeout: 2000 }).catch(() => {}); return page.evaluate(() => window.tapped); };
    if (query) {
      await thrown(await on("#kids-root .kv-row-pad"), await on('#kids-root .kv-cell[data-row="0"][data-col="5"]'));
      await page.waitForFunction(() => App.P.tracks[App.P.sel.t].clips[App.P.sel.p].length === 1);
      assert.equal(await tap(await on('#kids-root [data-k="undo"]:visible')), 1, "Zpět right after a picture was thrown onto the board");
      await page.waitForFunction(() => !App.P.tracks[App.P.sel.t].clips[App.P.sel.p].length);
      await nap(500);
      await thrown(await on("#kids-root .ks-pad:visible", 0, .2, .7), await on("#kids-root .ks-pad:visible", 0, .8, .3));
      assert.equal(await tap(await on('#kids-root [data-k="pattern"]:visible', 1)), 1, "a piece's letter right after a stroke on the effect pad");
      await page.waitForFunction(() => App.P.sel.p === 1);
    } else {
      const bpm = "#top .pm:visible", at = await on(bpm), was = await page.evaluate(() => App.P.bpm);
      await thrown(at, [at[0] + 80, at[1] + (isMobile ? 0 : 4)]);
      assert.notEqual(await page.evaluate(() => App.P.bpm), was, "the value follows the finger at " + width);
      assert.equal(await tap(await on("#top .bt:visible", 0)), 1, "a button right after a value was slid at " + width);
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log("Phone · sound past the ring switch, a microphone under its own session, a screen that stays on, taps after a drag, rest off screen");
};
