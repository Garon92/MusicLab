/* MusicLab for Android (android/) lends the page window.MusicLabAndroid before it loads; docs/js/native.js is the
   page's side of it. Here a stand-in takes the app's place: files leave in pieces, a share and a song link carry the
   public address, the back gesture asks the face on screen, the music stops and the screen sleeps when the app leaves,
   the version shows beside the way to the newest one, and the app hears the face and when it is ready. In a browser without the bridge, native.js changes nothing. */
"use strict";
const assert = require("node:assert/strict");
const held = require("./held.cjs");

// The app's bridge as the page sees it: synchronous calls, written down, and the pieces of every file kept.
function standIn() {
  if (window.MusicLabAndroid) return; // WebKit runs this again in a page that stays after a 204, and the page keeps the first
  const calls = [], files = {};
  let count = 0, shares = true;
  window.MusicLabAndroid = {
    saveBegin(name, mime) { const token = "file" + ++count; files[token] = { name, mime, pieces: [], done: false }; calls.push(["saveBegin", name]); return token; },
    saveChunk(token, piece) { if (!files[token]) return false; files[token].pieces.push(piece); return true; },
    saveEnd(token) { if (!files[token]) return false; files[token].done = true; calls.push(["saveEnd", files[token].name]); return true; },
    saveAbort(token) { calls.push(["saveAbort", token]); },
    share(title, text) { calls.push(["share", title, text]); return shares; },
    setMode(mode) { calls.push(["setMode", mode]); },
    keepAwake(on) { calls.push(["keepAwake", on]); },
    ready() { calls.push(["ready"]); },
    corner() { return 12; },
    version() { return "1.65"; },
  };
  window.androidStandIn = { calls, files, refuseShares() { shares = false; } };
}

module.exports = async function android(reference) {
  const browser = reference.context().browser();
  const plain = await reference.evaluate(() => ({ android: document.documentElement.classList.contains("android"), site: App.siteAddress ?? null,
    back: typeof window.MusicLabBack, pause: typeof window.MusicLabPause, kept: !!Object.getOwnPropertyDescriptor(App, "download")?.get }));
  assert.deepEqual(plain, { android: false, site: null, back: "undefined", pause: "undefined", kept: false }, "native.js stays out of a browser");

  const context = await browser.newContext({ viewport: { width: 1100, height: 620 } });
  await context.addInitScript(standIn);
  const page = await context.newPage(), errors = [], downloads = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("download", d => downloads.push(d.suggestedFilename()));
  page.setDefaultTimeout(9000);
  const calls = (name) => page.evaluate(name => window.androidStandIn.calls.filter(c => c[0] === name), name);
  try {
    const url = new URL(reference.url()); url.search = ""; url.hash = "";
    await page.goto(url.href);
    await page.waitForFunction(() => window.androidStandIn.calls.some(c => c[0] === "ready"));
    assert.deepEqual(await calls("setMode"), [["setMode", "pro"]]);
    assert.deepEqual(await page.evaluate(() => ({ android: document.documentElement.classList.contains("android"), site: App.siteAddress,
      corner: getComputedStyle(document.documentElement).getPropertyValue("--corner").trim(), area: MusicLabSafeArea() })),
    { android: true, site: "https://garon92.github.io/MusicLab/", corner: "12px", area: { cover: false, top: 0, right: 0, bottom: 0, left: 0 } });
    assert.equal(await page.evaluate(() => navigator.serviceWorker.register("./sw.js").then(() => "registered", e => e.message)), "MusicLab for Android has no service worker");

    // A refused microphone is allowed in the device's settings in the app, as Android's own notice says, and in the
    // browser elsewhere; a missing one is said apart. Every place in the console that opens the input says it alike.
    await page.evaluate(() => { const devices = navigator.mediaDevices; window.refusedInput = { devices, name: "NotAllowedError" };
      Object.defineProperty(devices, "getUserMedia", { configurable: true, value: async () => { throw new DOMException("refused", refusedInput.name); } }); });
    const input = page.locator("#sg").getByRole("button", { name: "INPUT", exact: true }), status = page.locator("#st .st-m");
    const inputSays = async () => { await page.evaluate(() => { document.querySelector("#st .st-m").textContent = ""; }); await input.click(); await page.waitForFunction(() => document.querySelector("#st .st-m").textContent); return status.textContent(); };
    assert.equal(await inputSays(), "MICROPHONE BLOCKED · ALLOW IT FOR MUSICLAB IN THE DEVICE SETTINGS");
    assert.equal(await page.evaluate(async () => { try { await App.E.openInput(); } catch (e) { return App.inputTrouble(e); } }), "MICROPHONE BLOCKED · ALLOW IT FOR MUSICLAB IN THE DEVICE SETTINGS");
    await page.evaluate(() => document.documentElement.classList.remove("android"));
    assert.equal(await inputSays(), "MICROPHONE BLOCKED · ALLOW IT FOR THIS PAGE IN THE BROWSER");
    await page.evaluate(() => { document.documentElement.classList.add("android"); refusedInput.name = "NotFoundError"; });
    assert.equal(await inputSays(), "NO MICROPHONE FOUND · CONNECT ONE AND TRY AGAIN");
    await page.evaluate(() => { delete refusedInput.devices.getUserMedia; document.querySelector("#st .st-m").textContent = ""; });

    // A file leaves in base64 pieces of 512 KiB at most and comes back whole.
    const sent = await page.evaluate(async () => {
      const bytes = new Uint8Array(1024 * 1024 + 5);
      for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + 7) & 255;
      const ok = await App.download(new Blob([bytes], { type: "audio/wav" }), "Kráva a prase.wav");
      const file = Object.values(window.androidStandIn.files).find(f => f.name === "Kráva a prase.wav");
      const back = Uint8Array.from(file.pieces.map(atob).join(""), c => c.charCodeAt(0));
      return { ok, mime: file.mime, pieces: file.pieces.length, longest: Math.max(...file.pieces.map(p => p.length)), done: file.done,
        whole: back.length === bytes.length && back.every((v, i) => v === bytes[i]) };
    });
    assert.deepEqual(sent, { ok: true, mime: "audio/wav", pieces: 3, longest: 524288, done: true, whole: true });
    // Every save of the console goes the same way, its own link with a download attribute included: File → Save file.
    await page.evaluate(() => { App.P.name = "ANDROID"; return App.file("save"); });
    await page.waitForFunction(() => Object.values(window.androidStandIn.files).some(f => f.name === "ANDROID.musiclab.json" && f.done));
    assert.equal(await page.evaluate(() => JSON.parse(decodeURIComponent(escape(Object.values(window.androidStandIn.files).find(f => f.name === "ANDROID.musiclab.json").pieces.map(atob).join("")))).app), "MUSICLAB");
    await page.evaluate(() => { const a = document.createElement("a"); a.href = "data:text/plain,detached"; a.download = "Odpojený.txt"; a.click(); });
    await page.waitForFunction(() => Object.values(window.androidStandIn.files).some(f => f.name === "Odpojený.txt" && f.done));
    assert.deepEqual(downloads, [], "the browser itself saved nothing");

    // Android's share sheet, with the app's own address written as the site's; the page's own way if the sheet fails.
    const own = "https://appassets.androidplatform.net/www/index.html#sBabc";
    assert.equal(await page.evaluate(own => App.share({ title: "Pocket Band", text: "Poslechni si", url: own }), own), "shared");
    assert.deepEqual((await calls("share")).at(-1), ["share", "Pocket Band", "Poslechni si\nhttps://garon92.github.io/MusicLab/#sBabc"]);
    assert.equal(await page.evaluate(own => { window.androidStandIn.refuseShares(); App.share = async d => "copied " + d.url; return App.share({ url: own }); }, own),
      "copied https://garon92.github.io/MusicLab/#sBabc");

    // The app cannot see that a newer version is out: FILE says which one this is and leads to the page of the newest.
    const opened = [];
    await page.route("https://github.com/**", route => { opened.push(route.request().url()); return route.fulfill({ status: 204 }); }); // 204: the page stays, as in the app
    const NEWEST = "https://github.com/Garon92/MusicLab/releases/latest";
    await page.locator("#top .bt").filter({ hasText: /^FILE$/ }).click();
    const newest = page.getByRole("menuitem", { name: /^Newest version/i });
    assert.match(await newest.innerText(), /THIS IS 1\.65/i);
    await newest.click();
    for (let i = 0; i < 40 && !opened.length; i++) await page.waitForTimeout(50);
    assert.deepEqual(opened.splice(0), [NEWEST]);

    // The band: the app hears the face, and a song link it shares points at the site.
    await page.keyboard.press("Escape");
    await page.evaluate(() => App.Kids.enter());
    await page.waitForFunction(() => App.Kids.active && document.body.classList.contains("band-open"));
    assert.deepEqual((await calls("setMode")).at(-1), ["setMode", "kids"]);
    assert.equal(await page.evaluate(() => App.Kids.dispatch("share")), null, "an empty song shares no link");
    assert.match(await page.locator("#kids-root").innerText(), /Písnička je zatím prázdná/, "the shelf says why");
    assert.equal(await page.evaluate(() => App.Kids.back()), true, "and back closes the shelf it opened to say so");
    await page.evaluate(() => App.Kids.dispatch("note", 0, 0));
    const link = await page.evaluate(async () => { navigator.clipboard.writeText = async () => {}; return (await App.Kids.dispatch("share")).link; });
    assert.match(link, /^https:\/\/garon92\.github\.io\/MusicLab\/#sB[\w-]+$/);

    // The band's version stands on the parents' page, behind the hold of Záloha.
    await page.locator('#kids-root [data-k="shelf"]').filter({ visible: true }).click();
    const lock = await page.locator('#kids-root [data-k="backup"]').filter({ visible: true }).boundingBox();
    await page.mouse.move(lock.x + lock.width / 2, lock.y + lock.height / 2); await page.mouse.down(); await held(page); await page.mouse.up();
    assert.match(await page.locator("#kids-root .kv-version").innerText(), /verzi 1\.65\./);
    assert.equal(await page.locator("#kids-root .kv-author").count(), 0, "the way to the author's other sites is the web's");
    await page.locator('#kids-root [data-k="newest"]').click();
    for (let i = 0; i < 40 && !opened.length; i++) await page.waitForTimeout(50);
    assert.deepEqual(opened, [NEWEST]);
    while (await page.evaluate(() => App.Kids.back()));

    // Back: true only when the face on screen closed something; with nothing open the app steps back.
    assert.deepEqual(await page.evaluate(() => {
      const had = App.Kids.back, answers = [MusicLabBack()];
      App.Kids.back = () => true; answers.push(MusicLabBack());
      App.Kids.back = () => { throw Error("broken"); }; answers.push(MusicLabBack());
      if (had) App.Kids.back = had; else delete App.Kids.back;
      return answers;
    }), [false, true, false]);
    await page.evaluate(() => App.Kids.leave());
    await page.waitForFunction(() => !document.body.classList.contains("band-open"));
    assert.deepEqual((await calls("setMode")).at(-1), ["setMode", "pro"]);
    assert.deepEqual(await page.evaluate(() => { const had = App.back, answers = [];
      App.back = () => true; answers.push(MusicLabBack()); App.back = () => "yes"; answers.push(MusicLabBack());
      if (had) App.back = had; else delete App.back; return answers; }), [true, false]);

    // Playing keeps the screen on; leaving the app stops the transport and rests the audio clock until it comes back.
    await page.mouse.click(550, 600);
    await page.evaluate(() => { App.audio(); App.playToggle(); });
    await page.waitForFunction(() => App.Seq.playing && window.androidStandIn.calls.some(c => c[0] === "keepAwake" && c[1] === true));
    await page.evaluate(() => { MusicLabPause(); }); // the clock stops and starts in the browser's own time
    await page.waitForFunction(() => !App.Seq.playing && App.E.ctx.state === "suspended");
    await page.waitForFunction(() => window.androidStandIn.calls.filter(c => c[0] === "keepAwake").at(-1)[1] === false);
    await page.evaluate(() => { MusicLabResume(); });
    await page.waitForFunction(() => App.E.ctx.state === "running");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
};
