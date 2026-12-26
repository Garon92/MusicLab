/* MusicLab for Android (android/) lends the page window.MusicLabAndroid before it loads; docs/js/native.js is the
   page's side of it. Here a stand-in takes the app's place: files leave in pieces, to Downloads or to another app, a
   share and a song link carry the public address, the back gesture asks the face on screen, the music stops and the
   screen sleeps when the app leaves, a newer version is offered, fetched and stopped in both faces, and the app hears
   the face and when it is ready. In a browser without the bridge, native.js changes nothing. What the app itself does
   with a newer version (Updates.kt) the test says for it, step by step. An Android browser offers the app on the covers
   that ask to turn the phone; no other browser does, nor the app itself. */
"use strict";
const assert = require("node:assert/strict");
const held = require("./held.cjs");
const PIXEL = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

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
    saveShare(token, title) { if (!files[token]) return false; files[token].done = true; calls.push(["saveShare", files[token].name, title]); return shares; },
    share(title, text) { calls.push(["share", title, text]); return shares; },
    setMode(mode) { calls.push(["setMode", mode]); },
    keepAwake(on) { calls.push(["keepAwake", on]); },
    ready() { calls.push(["ready"]); },
    corner() { return 12; },
    version() { return "1.65"; },
    updateCheck(now) { calls.push(["updateCheck", now]); },
    updateGet() { calls.push(["updateGet"]); },
    updateStop() { calls.push(["updateStop"]); },
  };
  window.androidStandIn = { calls, files, refuseShares(no = true) { shares = !no; } };
}

// What a cover shows once the window has its new size (a frame later in WebKit): its words, the keys on it and the offer.
// A cover holds when all of it is in the window, one thing under the other.
const cover = (page) => page.evaluate(async () => {
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  const shown = e => e.getClientRects().length > 0, box = e => e.getBoundingClientRect();
  const parts = [...document.querySelectorAll(".kv-turn > *, #kids-way, #app-way > *")].filter(shown), at = parts.map(box).sort((a, b) => a.top - b.top);
  const get = [...document.querySelectorAll(".kv-turn-app, #app-way a")].filter(shown), r = get[0] && box(get[0]);
  return { title: [...document.querySelectorAll(".kv-turn-title span")].filter(shown).map(e => e.textContent).join("|"),
    holds: at.every((r, i) => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && (!i || r.top >= at[i - 1].bottom)),
    offers: get.map(a => a.textContent + " " + a.href), finger: !r || (r.height >= 48 && get[0].contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) };
});
async function offer(browser, address) {
  const engine = browser.browserType().name(), APK = "https://github.com/Garon92/MusicLab/releases/latest/download/MusicLab.apk";
  for (const [userAgent, android] of [[PIXEL, true], [IPHONE, false]]) for (const band of [true, false]) {
    const context = await browser.newContext({ viewport: { width: 384, height: 747 }, userAgent, hasTouch: true, ...(engine !== "firefox" && { isMobile: true }) });
    const page = await context.newPage(), errors = [], asked = [];
    page.on("pageerror", e => errors.push(e.message)); page.setDefaultTimeout(9000);
    try {
      await page.route("https://github.com/**", route => { asked.push(route.request().url()); return route.fulfill({ status: 204 }); }); // 204: the page stays, as when a file is saved
      await page.goto(address + (band ? "?kids" : ""));
      await page.waitForFunction(band => band ? App.Kids?.active && document.querySelector(".kv-turn") : document.getElementById("kids-way") && document.querySelector("#ed canvas"), band);
      const low = android ? "Kapela se sem nevejde" : "Zvětši okno", label = band ? "Stáhnout appku pro Android" : "GET THE ANDROID APP";
      // Upright on a phone, a small one and a tablet; on its side under the browser's bars, where the console plays on.
      for (const [width, height, title, covered = true] of [[384, 747, "Otoč na šířku"], [320, 520, "Otoč na šířku"], [800, 1180, "Otoč na šířku"], [824, 304, low, band], [640, 240, low, band]]) {
        await page.setViewportSize({ width, height });
        assert.deepEqual(await cover(page), { title: band ? title : "", holds: true, offers: android && covered ? [label + " " + APK] : [], finger: true }, (band ? "the band" : "the console") + (android ? " on Android" : " on an iPhone") + " at " + width + "×" + height);
      }
      if (band) { await page.setViewportSize({ width: 824, height: 384 }); assert.deepEqual((await cover(page)).offers, [], "no offer where the band plays"); }
      await page.setViewportSize({ width: 384, height: 747 });
      if (android) {
        await page.locator(band ? ".kv-turn-app" : "#app-way a").tap();
        for (let i = 0; i < 30 && !asked.length; i++) await page.waitForTimeout(100); // WebKit follows a link a moment later
        assert.deepEqual(asked, [APK], "the offer leads to the newest APK");
      }
      if (!band) { await page.locator("#kids-way").tap(); await page.waitForFunction(() => document.body.classList.contains("band-open")); assert.equal(await page.locator("#app-way:visible").count(), 0, "the console's offer goes once the band is open"); }
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
}

module.exports = async function android(reference) {
  const browser = reference.context().browser();
  const plain = await reference.evaluate(() => ({ android: document.documentElement.classList.contains("android"), site: App.siteAddress ?? null,
    back: typeof window.MusicLabBack, pause: typeof window.MusicLabPause, kept: !!Object.getOwnPropertyDescriptor(App, "download")?.get }));
  assert.deepEqual(plain, { android: false, site: null, back: "undefined", pause: "undefined", kept: false }, "native.js stays out of a browser");

  const home = new URL(reference.url()); home.search = ""; home.hash = "";
  await offer(browser, home.href);

  const context = await browser.newContext({ viewport: { width: 1100, height: 620 }, userAgent: PIXEL });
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
    assert.deepEqual(await page.evaluate(() => [App.offerApp, !!document.querySelector("#app-way, .kv-turn-app")]), [false, false], "the app does not offer itself");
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
    // No browser is in sight here, so no message speaks of one: MusicLab keeps the projects.
    await page.locator("#top .bt").filter({ hasText: /^FILE$/ }).click(); await page.getByRole("menuitem", { name: /^Projects/ }).hover();
    await page.waitForFunction(() => /EVERY PROJECT MUSICLAB KEEPS/.test(document.querySelector("#st").textContent)); await page.getByRole("menuitem", { name: /^Projects/ }).click();
    assert.match(await page.locator("dialog[open]").textContent(), /THE PROJECTS MUSICLAB KEEPS/); await page.keyboard.press("Escape"); await page.locator("dialog[open]").waitFor({ state: "detached" });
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

    /* A newer version. The app looks for one as the page opens; the last row of FILE says which version this is and does
       what comes next, the lamp on FILE is lit while a newer one waits, and the status line says every step. */
    const opened = [];
    await page.route("https://github.com/**", route => { opened.push(route.request().url()); return route.fulfill({ status: 204 }); }); // 204: the page stays, as in the app
    const NEWEST = "https://github.com/Garon92/MusicLab/releases/latest", OUT = { version: "1.70", size: 2447077 };
    const app = step => page.evaluate(step => MusicLabUpdate(step), step), forget = () => page.evaluate(() => localStorage.removeItem("musiclab.update.v1"));
    const file = page.locator("#top .bt").filter({ hasText: /^FILE$/ }), lamp = () => file.evaluate(b => [b.classList.contains("has"), b.dataset.note]);
    const says = async step => { await page.evaluate(() => { document.querySelector("#st .st-m").textContent = ""; }); await app(step); return status.textContent(); };
    const last = async pick => { // FILE's own last rows, below the line; the picked one pressed
      await file.click();
      const rows = await page.locator(".mn").evaluate(m => [...m.children].slice([...m.children].findLastIndex(e => e.getAttribute("role") !== "menuitem") + 1).map(e => [...e.children].map(c => c.textContent).filter(Boolean).join(" · ")));
      if (pick) await page.getByRole("menuitem", { name: pick }).click(); else await page.keyboard.press("Escape");
      return rows;
    };
    assert.deepEqual(await calls("updateCheck"), [["updateCheck", false]], "the app looks by itself as the page opens");
    assert.deepEqual([await last(/^Check for update/), await calls("updateCheck"), await lamp()], [["Check for update · THIS IS 1.65"], [["updateCheck", false], ["updateCheck", true]], [false, ""]]);
    assert.equal(await says({ state: "checking" }), "LOOKING FOR A NEWER MUSICLAB");
    assert.equal(await says({ state: "current" }), "MUSICLAB 1.65 IS THE NEWEST");
    assert.equal(await says({ state: "failed", why: "offline" }), "NO ANSWER ABOUT A NEWER MUSICLAB · CHECK THE CONNECTION");
    assert.deepEqual(await last(), ["Check for update · THIS IS 1.65"], "nothing to install, so nothing is offered");
    assert.equal(await says({ state: "found", ...OUT }), "MUSICLAB 1.70 IS OUT · FILE › UPDATE TO 1.70 INSTALLS IT · PROJECTS STAY");
    assert.equal(await says({ state: "found", ...OUT }), "", "it says so once a day, not at every return");
    assert.deepEqual([await lamp(), await last(/^Update to 1\.70/), await calls("updateGet")], [[true, "MUSICLAB 1.70 IS OUT · THE LAST LINE INSTALLS IT"], ["Update to 1.70 · THIS IS 1.65"], [["updateGet"]]]);
    assert.equal(await says({ state: "loading", ...OUT, done: .42 }), "FETCHING MUSICLAB 1.70 · 42 %");
    assert.deepEqual([await last(/^Stop the update/), await calls("updateStop")], [["Stop the update · 42 %"], [["updateStop"]]]);
    assert.equal(await says({ state: "found", ...OUT }), "MUSICLAB 1.70 WAITS IN FILE");
    assert.equal(await says({ state: "loading", ...OUT, done: 1, allowed: false }), "MUSICLAB 1.70 IS HERE · THE FIRST TIME, CHOOSE SETTINGS AND ALLOW IT");
    assert.equal(await says({ state: "loading", ...OUT, done: 1 }), "MUSICLAB 1.70 IS HERE · ANDROID ASKS BEFORE IT INSTALLS");
    assert.equal(await says({ state: "failed", ...OUT, why: "offline" }), "MUSICLAB 1.70 WAS NOT FETCHED · CHECK THE CONNECTION");
    assert.deepEqual(await last(), ["Update to 1.70 · THIS IS 1.65"], "without a connection the release's page would not open either");
    assert.equal(await says({ state: "failed", ...OUT, why: "failed" }), "MUSICLAB 1.70 WAS NOT FETCHED · TRY AGAIN IN FILE");
    assert.deepEqual(await last(/^Newest version online/), ["Update to 1.70 · THIS IS 1.65", "Newest version online"], "a download that fails with a connection has a way round it");
    for (let i = 0; i < 40 && !opened.length; i++) await page.waitForTimeout(50);
    assert.deepEqual(opened.splice(0), [NEWEST]);
    // FIND has the same row, under its own words.
    await page.keyboard.press("Control+k"); await page.getByRole("combobox", { name: "Search commands" }).fill("nová verze");
    assert.match(await page.locator("dialog[open]").innerText(), /Update to 1\.70/i); await page.keyboard.press("Escape");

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

    /* A newer version in the band: a card over the foot of a board at rest, once a day at most, gone with the first touch
       beside it. The console has offered this one today, so the band says nothing of it yet. */
    const key = k => page.locator('#kids-root [data-k="' + k + '"]').filter({ visible: true }), words = async at => (await at.innerText()).replace(/\s+/g, " ").trim();
    const card = page.locator("#kids-root .kv-news"), back = () => page.evaluate(() => MusicLabBack()), again = async () => { await forget(); await page.evaluate(() => MusicLabResume()); };
    while (await back());
    await page.evaluate(() => MusicLabResume()); await app({ state: "found", ...OUT }); assert.equal(await card.isVisible(), false, "one offer a day in the whole app");
    await again(); await app({ state: "found", ...OUT });
    assert.equal(await words(card), "Je tu nová verze 1.70 2,4 MB · písničky zůstanou Aktualizovat"); assert.equal(await words(key("newsClose")), "");
    await page.locator("#kids-root .kv-board-title").click(); assert.equal(await card.isVisible(), false, "a touch beside it puts it away");
    await app({ state: "found", ...OUT }); assert.equal(await card.isVisible(), false, "and it does not come back");
    // A band that somebody is already playing with, or that plays, is left alone.
    await again(); await page.locator("#kids-root .kv-board-title").click(); await app({ state: "found", ...OUT }); assert.equal(await card.isVisible(), false, "no card under a playing hand");
    await page.evaluate(() => { App.Kids.dispatch("play"); MusicLabResume(); }); await page.waitForFunction(() => App.Seq.playing); await app({ state: "found", ...OUT }); assert.equal(await card.isVisible(), false, "nor over a playing band");
    await page.evaluate(() => App.Kids.dispatch("play")); await page.waitForFunction(() => !App.Seq.playing);
    // Fetched from the card: the way there, a stop, a failure that can be tried again, and Android's installer.
    await again(); await app({ state: "found", ...OUT }); const got = (await calls("updateGet")).length; await key("updateGet").click();
    assert.equal((await calls("updateGet")).length, got + 1); await app({ state: "loading", ...OUT, done: .3 });
    assert.equal(await words(card), "Stahuji verzi 1.70 30 %"); await page.locator("#kids-root .kv-board-title").click(); assert.equal(await card.isVisible(), true, "a download stays in sight");
    await app({ state: "failed", ...OUT, why: "offline" }); assert.equal(await words(card), "Verze 1.70 se nestáhla Zkontroluj připojení k internetu. Zkusit znovu");
    await app({ state: "loading", ...OUT, done: 1, allowed: false }); assert.equal(await words(card), "Otevírám instalaci Napoprvé zvol Nastavení a povol to.");
    await app({ state: "loading", ...OUT, done: 1 }); assert.equal(await words(card), "Otevírám instalaci Android se ještě zeptá.");
    await app({ state: "loading", ...OUT, done: .6 }); const stops = (await calls("updateStop")).length; await key("newsClose").click();
    assert.deepEqual([(await calls("updateStop")).length, await card.isVisible()], [stops + 1, false], "the cross stops the download and puts the card away");
    await again(); await app({ state: "found", ...OUT }); assert.deepEqual([await back(), await card.isVisible(), await back()], [true, false, false], "Android's back closes the card first");

    // The parents' page, behind the hold of Záloha, looks at once and always says how things stand.
    const shelf = async () => { await key("shelf").click(); const lock = await key("backup").boundingBox(); await page.mouse.move(lock.x + lock.width / 2, lock.y + lock.height / 2); await page.mouse.down(); await held(page); await page.mouse.up(); };
    await app({ state: "" }); const looks = (await calls("updateCheck")).length; await shelf();
    const row = page.locator("#kids-root .kv-version");
    assert.deepEqual([(await calls("updateCheck")).slice(looks), await words(row)], [[["updateCheck", true]], "Tahle aplikace má verzi 1.65."]);
    await app({ state: "checking" }); assert.equal(await words(row), "Tahle aplikace má verzi 1.65. Hledám novější…");
    await app({ state: "current" }); assert.equal(await words(row), "Tahle aplikace má verzi 1.65. Novější není.");
    await app({ state: "failed", why: "offline" }); assert.equal(await words(row), "Tahle aplikace má verzi 1.65. Jestli je novější, se nepodařilo zjistit. Zkontroluj připojení k internetu. Zkusit znovu");
    await app({ state: "failed", why: "failed" }); assert.equal(await words(row), "Tahle aplikace má verzi 1.65. Jestli je novější, se nepodařilo zjistit. Zkusit znovu");
    await app({ state: "found", ...OUT }); assert.equal(await words(row), "Je tu nová verze 1.70, tahle je 1.65. Písničky zůstanou. Aktualizovat");
    await app({ state: "loading", ...OUT, done: .5 }); assert.equal(await words(row), "Stahuji verzi 1.70 50 % Zrušit");
    await app({ state: "failed", ...OUT, why: "failed" }); assert.equal(await words(row), "Verze 1.70 se nestáhla. Zatím zůstává verze 1.65. Zkusit znovu V prohlížeči");
    assert.deepEqual([await card.isVisible(), await page.locator("#kids-root .kv-author").count()], [false, 0], "no card over the page, and no way to other sites or to the app one is in");
    await key("newest").click();
    for (let i = 0; i < 40 && !opened.length; i++) await page.waitForTimeout(50);
    assert.deepEqual(opened, [NEWEST]);
    while (await back());

    // The song as a file goes to Downloads, and from the shelf's word about it straight to another app, the same bytes.
    await page.evaluate(() => window.androidStandIn.refuseShares(false)); await key("shelf").click(); await key("download").click(); await key("sendFile").waitFor({ timeout: 60000 });
    const song = await page.evaluate(() => { const f = Object.values(window.androidStandIn.files).at(-1); return { name: f.name, size: atob(f.pieces.at(-1)).length + (f.pieces.length - 1) * 393216 }; });
    assert.match(song.name, /\.(m4a|wav)$/); await key("sendFile").click(); await page.waitForFunction(() => window.androidStandIn.calls.some(c => c[0] === "saveShare"));
    assert.deepEqual([(await calls("saveShare"))[0].slice(0, 2), await page.evaluate(() => { const [a, b] = Object.values(window.androidStandIn.files).slice(-2); return [a.name === b.name, a.pieces.join() === b.pieces.join()]; })], [["saveShare", song.name], [true, true]]);
    await page.evaluate(() => window.androidStandIn.refuseShares()); await key("sendFile").click();
    await page.waitForFunction(name => document.querySelector("#kids-root .kv-song-status").textContent === "Odtud se soubor poslat nepodařilo. Najdeš ho mezi staženými: " + name + ".", song.name);
    while (await back());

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
