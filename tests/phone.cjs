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
  console.log("Phone · sound past the ring switch, a microphone under its own session, a screen that stays on, rest off screen");
};
