/* Stáhnout in Pocket Band: the song as an M4A where the browser encodes AAC (docs/js/m4a.js), with a key for the WAV
   beside it, and the WAV alone where it does not or where anything on the way fails; and Export M4A in the console.
   Safari and Google Chrome encode; Firefox and a Chromium without the codec do not. There a stand-in plays back packets
   that a real encoder made, so the file, the shelf and the failures are checked in every engine; where there is a real
   encoder its file is compared with the render it was made of. */
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs");

// The chirp that m4a.js measures an encoder's delay with, as Google Chrome's encoder gave it back (48 kHz, stereo): two
// packets of silence before it, five after it and what was left in the encoder. The first of them is silence.
const CHIRP = ["IQADQGgc", "IQADQGgc", "ISADQGgc",
  "IU3g////////B//bQ+uMw16khCX0EvlCEfn19eOn3//u9Pb97L/+P79/v5/95J+35/un/Ih1YFEh5UCjIGbI5nj5PRb4lmoJCRD/KkoBKlL4SeEkzs6CSnYMlZzqKthE4VStJl2SCZU4+fQo7XiSwTgebM/tFXhF6wtx1U0xGE8lKgLNPIXbEYoTZHJxGUXF+8SWpEYNwkqWRLAJBURAjJxMgh/Vfwfgvhe3uMdxc9ZDHGGY1h/lOaatgkE/9XAxSEQwsfO5exK9hTdUmf+m7dhw+D4Pg5+h8BDqwKJDyoFH",
  "IU0GOVmraQhLrK0ErWwkdBG6CB8+fn7d/6/r/h/5/bnfr+39P+/1/3rPzj/t3/t/z57qb9/7c//kUnfr8o620ST1pUMf8CQRkQG4r1F6oRkqbn0GUllREwiajezuz0m8nyrf5ZZSJCkhnuXKURkaAx0ot4jt7Gbr76LT6fyWoQFiQohRtq4zlW247GlElErlL9jQFUnPcuabCfn6T4xRGAGmeFwaVGlRyMuoy9p3cyv8HZJPzbb2u74EwzmdnZ2eSbVo7fhJj5P3r13bSWjukJo/7/v+/7/v+AAAAAAAAAAAAAR1toknrSoY/4c=",
  "IWADQGgc", "IQADQGgc", "IQADQGgc", "IQADQGgc", "IQADQGgc", "IQADQGgc"];
// The decoder's configuration as Safari hands it over, inside the descriptors that stand around it in a file: 11 90.
const DESCRIPTION = "038080802200000004808080144014001800000000000002ee0005808080021190068080800102";

/* WebCodecs' AAC encoder, stood in for: it takes the pieces one after another and late, as a real one does, and answers
   with the packets above and then silence. window.encoder says how it goes ("works", or how it fails) and what it saw. */
function standIn([chirp, description]) {
  const packets = chirp.map(p => Uint8Array.from(atob(p), c => c.charCodeAt(0))), about = Uint8Array.from(description.match(/../g), h => parseInt(h, 16));
  const seen = window.encoder = { goes: "works", most: 0, made: 0, open: 0, asked: [] };
  window.AudioEncoder = class {
    static async isConfigSupported(config) { seen.asked = [config.codec, config.bitrate, config.bitrateMode]; return { supported: config.codec === "mp4a.40.2", config }; }
    constructor(on) { Object.assign(this, { on, state: "unconfigured", encodeQueueSize: 0, waiting: [], given: 0, ondequeue: null }); seen.made++; seen.open++; }
    configure(config) { this.state = "configured"; this.config = config; }
    give(count) {
      for (; count > 0; count--, this.given++) {
        const bytes = seen.goes === "deaf" ? packets[0] : packets[this.given] || packets[0];
        this.on.output({ byteLength: bytes.length, copyTo: to => to.set(bytes) }, this.given ? {} : { decoderConfig: { codec: "mp4a.40.2", sampleRate: this.config.sampleRate, numberOfChannels: 2, description: about.buffer } });
      }
    }
    encode(piece) {
      seen.most = Math.max(seen.most, ++this.encodeQueueSize);
      if (seen.goes === "asleep") return;
      this.waiting.push(piece.numberOfFrames / 1024);
      setTimeout(() => {
        if (this.state !== "configured") return;
        if (seen.goes === "breaks") { this.close(); this.on.error(new DOMException("Encoding failed", "EncodingError")); return; }
        this.give(Math.floor(this.waiting.shift())); this.encodeQueueSize--; this.ondequeue?.();
      }, 1);
    }
    flush() { return seen.goes === "asleep" ? new Promise(() => {}) : new Promise(done => { const wait = () => { if (this.waiting.length && this.state === "configured") setTimeout(wait, 1); else { this.give(3); done(); } }; wait(); }); }
    close() { if (this.state === "closed") throw new DOMException("Closed already", "InvalidStateError"); this.state = "closed"; seen.open--; }
  };
}

/* ── An M4A, read as a player reads it: by its boxes and tables. ── */
function boxes(b, from, to) {
  const out = [];
  for (let at = from; at < to; at = out.at(-1).end) {
    const size = b.readUInt32BE(at), name = b.toString("latin1", at + 4, at + 8);
    assert.ok(size >= 8 && at + size <= to, "the box " + name + " ends inside what holds it");
    out.push({ name, at: at + 8, end: at + size });
  }
  return out;
}
function read(b) {
  const find = path => path.split("/").reduce((into, name) => {
    const hit = boxes(b, into.at + (into.name === "meta" ? 4 : 0), into.end).find(x => x.name === name);
    assert.ok(hit, "the file has " + path); return hit;
  }, { name: "", at: 0, end: b.length });
  const word = (box, n) => b.readUInt32BE(box.at + 4 * n), table = "moov/trak/mdia/minf/stbl/";
  const mvhd = find("moov/mvhd"), mdhd = find("moov/trak/mdia/mdhd"), elst = find("moov/trak/edts/elst"), data = find("mdat");
  const stsd = find(table + "stsd"), stts = find(table + "stts"), stsc = find(table + "stsc"), stsz = find(table + "stsz"), stco = find(table + "stco");
  const sizes = Array.from({ length: word(stsz, 2) }, (_, i) => word(stsz, 3 + i)), runs = Array.from({ length: word(stsc, 1) }, (_, i) => [word(stsc, 2 + 3 * i), word(stsc, 3 + 3 * i)]), packets = [];
  let next = data.at;
  for (let chunk = 1; chunk <= word(stco, 1); chunk++) {
    let at = word(stco, 1 + chunk); assert.equal(at, next, "chunk " + chunk + " starts where the one before it ends");
    for (let left = runs.filter(r => r[0] <= chunk).at(-1)[1]; left > 0; left--) { const size = sizes[packets.length]; packets.push(b.subarray(at, at + size)); at += size; }
    next = at;
  }
  assert.equal(next, data.end, "the packets fill the data to its end"); assert.equal(packets.length, sizes.length);
  assert.deepEqual([word(stts, 1), word(stts, 2), word(stts, 3), word(mdhd, 4)], [1, packets.length, 1024, packets.length * 1024], "every packet lasts 1024 frames");
  const setup = b.indexOf(Buffer.from([5, 2]), b.indexOf("esds", stsd.at, "latin1"));
  let title = "";
  if (boxes(b, find("moov").at, find("moov").end).some(x => x.name === "udta")) { const text = find("moov/udta/meta/ilst/\xa9nam/data"); title = b.toString("utf8", text.at + 8, text.end); }
  return { order: boxes(b, 0, b.length).map(x => x.name).join(" "), brand: b.toString("latin1", 8, 12), scales: [word(mvhd, 3), word(mdhd, 3)], frames: word(elst, 2), delay: word(elst, 3),
    lasts: word(mvhd, 4), config: b.toString("hex", setup + 2, setup + 4), packets, title };
}

module.exports = async function m4a(reference) {
  const browser = reference.context().browser(), engine = browser.browserType().name(), errors = [], said = [];
  const url = new URL(reference.url()); url.search = "?kids"; url.hash = "";
  const encodes = await reference.evaluate(async () => typeof AudioEncoder === "function" &&
    (await AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, bitrate: 192000, bitrateMode: "constant" })).supported);

  // A band with a song on its shelf that sounds from its first frame, and what Stáhnout hands over kept on the page.
  async function band(options, script, arg, songs = 1) {
    const context = await browser.newContext({ acceptDownloads: true, ...options });
    if (script) await context.addInitScript(script, arg);
    const page = await context.newPage();
    page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (/^M4A · /.test(m.text())) said.push(m.text().slice(6)); });
    page.setDefaultTimeout(90000); // nothing here follows the clock, and Firefox on a busy machine takes its time
    // A device that passes files on: what it is given is kept here, and its sheet can be closed or refuse.
    await context.addInitScript(() => {
      const sheet = window.sheet = { goes: "well", got: [] };
      Object.defineProperty(navigator, "canShare", { configurable: true, value: d => sheet.goes !== "missing" && d.files?.length === 1 });
      Object.defineProperty(navigator, "share", { configurable: true, value: async d => { if (sheet.goes !== "well") throw new DOMException("", sheet.goes === "closed" ? "AbortError" : "NotAllowedError"); sheet.got.push(d); } });
    });
    await page.goto(url.href);
    await page.waitForFunction(() => App.Kids?.active && document.querySelector("#kids-root .kv-cell"));
    await page.mouse.click(5, 5);
    await page.evaluate(songs => {
      const d = App.Kids.dispatch;
      for (let i = 1; i < songs; i++) { d("new", "discard"); d("track", 3 + i); d("stamp", 1, 4); d("rename", "Píseň " + i); d("save"); } // they fill the shelf
      d("new", "discard");
      d("track", 0); for (const [row, col] of [[3, 0], [0, 1], [2, 2], [3, 4], [0, 5], [2, 6], [0, 7]]) d("stamp", row, col);
      d("track", 1); for (const [row, col] of [[4, 0], [3, 2], [4, 4], [2, 6]]) d("stamp", row, col);
      d("track", 4); d("stamp", 1, 4); d("chain", [0, 0]); d("song", true); d("rename", "Písnička pro babičku a dědu"); d("save");
      window.saved = []; window.given = [];
      const download = App.download, make = App.m4a;
      App.download = (blob, name) => { saved.push({ blob, name }); return download(blob, name); };
      App.m4a = Object.assign((...all) => { given.push(all); return make(...all); }, make);
    }, songs);
    const key = k => page.locator('#kids-root [data-k="' + k + '"]').filter({ visible: true }), press = k => options.hasTouch ? key(k).tap() : key(k).click();
    const says = () => page.evaluate(() => [...document.querySelector("#kids-root .kv-song-status").children].map(e => e.textContent));
    const shows = text => page.waitForFunction(text => document.querySelector("#kids-root .kv-song-status > span")?.textContent === text, text);
    const take = async k => {
      const [file] = await Promise.all([page.waitForEvent("download"), press(k)]);
      const name = file.suggestedFilename().normalize("NFC"), bytes = fs.readFileSync(await file.path()); // WebKit spells the accents decomposed
      await shows(savedAs(name, bytes)); // the message names the file there is, and its size
      return { name, bytes };
    };
    return { context, page, key, press, says, shows, take };
  }
  const savedAs = (name, bytes) => "Staženo: " + name + " · " + (bytes.length < 95000 ? Math.round(bytes.length / 1000) + " kB" : (bytes.length / 1e6).toFixed(1).replace(".", ",") + " MB");
  const isWav = (file, name) => assert.ok(file.name === name && file.bytes.toString("latin1", 0, 4) === "RIFF" && file.bytes.toString("latin1", 8, 12) === "WAVE" && file.bytes.readUInt16LE(34) === 24, name + " is the 24-bit WAV: " + file.name);
  const works = encodes ? [null, null] : [standIn, [CHIRP, DESCRIPTION]], NAME = "Písnička pro babičku a dědu";

  // ── The container, whatever the number of packets: a part of a chunk, whole ones, one packet over. ──
  for (const count of [1, 21, 22, 23, 44, 45]) {
    const file = read(Buffer.from(await reference.evaluate(async count => {
      const packets = Array.from({ length: count }, (_, i) => new Uint8Array(6 + i * 37 % 300).fill(i));
      return [...new Uint8Array(await App.m4a.container({ packets, config: [0x11, 0x90], rate: 48000, delay: 300, frames: count * 1024 - 400, title: "Žluťoučký kůň" }).arrayBuffer())];
    }, count)));
    assert.deepEqual([file.order, file.brand, file.scales, file.delay, file.frames, file.lasts, file.config, file.title], ["ftyp moov mdat", "M4A ", [48000, 48000], 300, count * 1024 - 400, count * 1024 - 400, "1190", "Žluťoučký kůň"], count + " packets");
    assert.ok(file.packets.length === count && file.packets.every((p, i) => p.length === 6 + i * 37 % 300 && p.every(v => v === i)), "each of " + count + " packets lies where the tables say");
  }

  let report = "";
  // ── On the desk: the small file, what it holds, the WAV beside it, and the file sent on. ──
  {
    const { context, page, key, press, says, shows, take } = await band({ viewport: { width: 1100, height: 620 } }, ...works, 8);
    try {
      await press("shelf");
      assert.deepEqual([await key("slot").count(), await key("download").getAttribute("aria-label"), await key("downloadWav").getAttribute("aria-label"), await key("sendFile").count()],
        [8, "Stáhnout písničku jako malý zvukový soubor", "Stáhnout písničku jako WAV v plné kvalitě", 0], "both kinds are offered from the start, and nothing to send yet");
      const small = await take("download"), file = read(small.bytes);
      assert.equal(small.name, NAME + ".m4a");
      assert.deepEqual([file.order, file.brand, file.config, file.title], ["ftyp moov mdat", "M4A ", "1190", NAME], "an M4A that can start before it is whole, with the song's name in it");
      const heard = await page.evaluate(async () => {
        const [buffer, first] = given.at(-1), rate = buffer.sampleRate, made = saved.at(-1), frames = buffer.length - first;
        const sound = await new OfflineAudioContext(2, 1, rate).decodeAudioData(await made.blob.arrayBuffer());
        const rms = (d, from, to) => { let s = 0; for (let i = from; i < to; i++) s += d[i] * d[i]; return 10 * Math.log10(s / (to - from) + 1e-15); };
        const sides = [0, 1].map(k => {
          const a = buffer.getChannelData(k).subarray(first), b = sound.getChannelData(k), n = Math.min(a.length, b.length);
          let place = 0, best = 0; // where the file's first moments lie on the render's
          for (let lag = -480; lag <= 480; lag++) { let both = 0, x = 1e-9, y = 1e-9; for (let i = 0; i < 4096; i++) { const v = b[i + lag] || 0; both += a[i] * v; x += a[i] * a[i]; y += v * v; } const m = both / Math.sqrt(x * y); if (m > best) { best = m; place = lag; } }
          return { place, best, level: rms(b, 0, n) - rms(a, 0, n), start: rms(b, 0, 1024) - rms(a, 0, 1024), end: rms(b, n - 4096, n), finite: b.every(Number.isFinite), peak: b.reduce((m, v) => Math.max(m, Math.abs(v)), 0) };
        });
        return { rate, frames, type: made.blob.type, decoded: sound.length, wav: App.wav(buffer, first).size, sides };
      });
      assert.deepEqual([heard.type, file.scales, file.frames], ["audio/mp4", [heard.rate, heard.rate], heard.frames], "as long as the render, to the frame");
      assert.ok(file.packets.length === Math.ceil((file.delay + file.frames) / 1024), "no packet more than the song needs");
      // Firefox decodes with the system's own decoder: on a Mac the rest of the last packet stays, elsewhere the delay may too.
      assert.ok(Math.abs(heard.decoded - heard.frames) <= (engine === "firefox" ? file.delay + 1023 : 1), "decoded to " + heard.decoded + " of " + heard.frames + " frames");
      if (encodes) {
        for (const s of heard.sides) assert.ok(Math.abs(s.place) <= 2 && s.best > .99 && Math.abs(s.level) < .5 && Math.abs(s.start) < .5 && s.finite && s.peak < 1, "the file sounds as the render does, from its first frame: " + JSON.stringify(heard));
        assert.ok(small.bytes.length < heard.wav / 6, "small: " + small.bytes.length + " against " + heard.wav);
      } else {
        const seen = await page.evaluate(() => encoder);
        assert.ok(seen.most > 1 && seen.most <= 8 && seen.made === 2 && seen.open === 0, "the encoder is never handed the whole song at once, and is let go: " + JSON.stringify(seen));
        assert.deepEqual([seen.asked, file.delay], [["mp4a.40.2", 192000, "constant"], 2112], "asked for 192 kbit/s, and its delay measured");
      }
      report = (heard.frames / heard.rate).toFixed(1) + " s in " + Math.round(small.bytes.length / 1000) + " kB against " + Math.round(heard.wav / 1000) + ", " +
        (encodes ? "start " + heard.sides[0].place + " frames off, length " + (heard.decoded - heard.frames) + ", level " + heard.sides[0].level.toFixed(3) + " dB" : "the encoder stood in for");
      // The keys of the two kinds and the one that sends the file, targets as large as the shelf's others, and the shelf
      // keeps inside the window.
      assert.deepEqual(await says(), [savedAs(small.name, small.bytes), "Poslat"]);
      assert.equal(await key("sendFile").getAttribute("aria-label"), "Poslat soubor " + NAME + ".m4a");
      for (const [width, height] of [[1100, 620], [1024, 768], [1366, 768], [2560, 1080]]) {
        await page.setViewportSize({ width, height });
        const at = await page.evaluate(() => ["download", "downloadWav", "sendFile"].map(k => {
          const r = document.querySelector('[data-k="' + k + '"]').getBoundingClientRect(), sheet = document.querySelector(".kv-sheet:not([hidden])").getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return [r.width >= 63.95 && r.height >= 63.95, r.left > sheet.left && r.right < sheet.right && r.bottom < sheet.bottom && sheet.top >= 0 && sheet.bottom <= innerHeight, top.closest("[data-k]")?.dataset.k].join();
        }));
        assert.deepEqual(at, ["true,true,download", "true,true,downloadWav", "true,true,sendFile"], "large, inside and free at " + width + "x" + height + " with eight songs");
      }
      // The very file that was saved goes on; a sheet closed again says nothing, one that fails says where the file is.
      await page.setViewportSize({ width: 1100, height: 620 }); await press("sendFile");
      assert.deepEqual(await page.evaluate(async () => { const [{ files: [f], title }] = sheet.got, a = new Uint8Array(await f.arrayBuffer()), b = new Uint8Array(await saved.at(-1).blob.arrayBuffer()); return [f.name.normalize("NFC"), f.type, title, a.length === b.length && a.every((v, i) => v === b[i])]; }), [NAME + ".m4a", "audio/mp4", NAME, true]);
      // The key stands until the shelf says something else: a parent has time to read it.
      await page.waitForTimeout(6300); await page.evaluate(() => { sheet.goes = "closed"; }); await press("sendFile"); await page.waitForTimeout(100);
      assert.deepEqual(await says(), [savedAs(small.name, small.bytes), "Poslat"]);
      await page.evaluate(() => { sheet.goes = "badly"; }); await press("sendFile"); await shows("Odtud se soubor poslat nepodařilo. Najdeš ho mezi staženými: " + NAME + ".m4a.");
      await page.evaluate(() => { sheet.goes = "well"; }); await take("download");
      await key("removeSlot").first().click(); // a tap, not a hold: only a hint
      assert.deepEqual([(await says()).length, await key("sendFile").count()], [1, 0], "a later message takes its place");
      // One file is made at a time, and both keys wait where they are.
      const coming = page.waitForEvent("download"); await press("downloadWav");
      assert.deepEqual([await says(), await key("downloadWav").isDisabled(), await key("download").isDisabled()], [["Připravuji zvuk…"], true, true]);
      const whole = await coming, wav = { name: whole.suggestedFilename().normalize("NFC"), bytes: fs.readFileSync(await whole.path()) }; await shows(savedAs(wav.name, wav.bytes));
      isWav(wav, NAME + ".wav");
      // Where the device passes no files on, the word about the file stands alone.
      await page.evaluate(() => { sheet.goes = "missing"; }); const alone = await take("download");
      assert.deepEqual([await says(), await key("downloadWav").isDisabled(), await key("download").isDisabled()], [[savedAs(alone.name, alone.bytes)], false, false]);
    } finally { await context.close(); }
  }

  // ── On a phone with a full shelf the covers scroll, and what the shelf says stands in its head, over no song. ──
  {
    const { context, page, key, press, take } = await band({ viewport: { width: 824, height: 384 }, hasTouch: true, ...(engine !== "firefox" && { isMobile: true }) }, ...works, 8);
    try {
      await press("more"); await page.waitForTimeout(300); await press("shelf");
      const at = k => page.evaluate(k => {
        const el = document.querySelector(k), r = el.getBoundingClientRect(), body = document.querySelector(".kv-sheet-body"), box = body.getBoundingClientRect(), sheet = document.querySelector(".kv-sheet:not([hidden])").getBoundingClientRect(), top = document.elementFromPoint(r.x + Math.min(r.width / 2, 60), r.y + r.height / 2);
        return { scrolls: body.scrollHeight > body.clientHeight + 40, large: r.height >= 48 && r.width >= 48, where: r.bottom <= box.top + 1 && r.top >= sheet.top ? "head" : r.top >= box.top && r.bottom <= box.bottom + 1 ? "body" : "cut", free: el.contains(top) };
      }, k);
      for (const [width, height] of [[824, 384], [780, 360]]) {
        await page.setViewportSize({ width, height });
        assert.equal((await take("download")).name, NAME + ".m4a");
        for (const k of ["download", "downloadWav"]) assert.deepEqual(await at('[data-k="' + k + '"]'), { scrolls: true, large: true, where: "body", free: true }, k + " at " + width + "x" + height + " with eight songs");
        for (const k of ['[data-k="sendFile"]', ".kv-song-status"]) assert.deepEqual(await at(k), { scrolls: true, large: true, where: "head", free: true }, k + " at " + width + "x" + height);
        // One row of keys: Poslat begins and ends with Zpátky, whatever the height of the screen.
        assert.deepEqual(await page.evaluate(() => { const [back, send] = ["back", "sendFile"].map(k => document.querySelector('.kv-sheet:not([hidden]) [data-k="' + k + '"]').getBoundingClientRect());
          return [Math.abs(back.top - send.top) < .5, Math.abs(back.bottom - send.bottom) < .5]; }), [true, true], "in line at " + width + "x" + height);
        assert.deepEqual(await page.evaluate(() => { const s = document.querySelector(".kv-song-status"), t = s.firstElementChild, a = s.getBoundingClientRect(), b = t.getBoundingClientRect(), lock = document.querySelector('[data-k="backup"]').getBoundingClientRect(); return [b.top >= a.top && b.bottom <= a.bottom, a.right <= lock.left, document.querySelector(".kv-song-actions").scrollWidth <= document.querySelector(".kv-song-actions").clientWidth]; }), [true, true, true], "the words whole beside Záloha, and the row of keys whole at " + width + "x" + height);
      }
      isWav(await take("downloadWav"), NAME + ".wav");
    } finally { await context.close(); }
  }

  // ── No encoder, one that breaks, one that gives back something else than it was given, one that never answers: the
  // child gets the WAV each time, and no encoder is left open. ──
  {
    const { context, page, key, press, says, take } = await band({ viewport: { width: 1100, height: 620 } }, standIn, [CHIRP, DESCRIPTION]);
    try {
      await press("shelf");
      for (const [goes, why] of [["missing", []], ["breaks", ["Encoding failed"]], ["deaf", ["THE CHIRP WAS NOT FOUND"]], ["asleep", ["THE ENCODER DOES NOT ANSWER"]]]) {
        await page.evaluate(goes => {
          encoder.goes = goes; window.kept ||= { encoder: AudioEncoder, wait: setTimeout };
          if (goes === "missing") delete window.AudioEncoder; else window.AudioEncoder = kept.encoder;
          if (goes === "asleep") window.setTimeout = (f, ms, ...more) => kept.wait.call(window, f, ms === 10000 ? 50 : ms, ...more); // its ten seconds, shortened
        }, goes);
        const wav = await take("download"); isWav(wav, NAME + ".wav");
        assert.deepEqual([await says(), await page.evaluate(() => encoder.open), said.splice(0)], [[savedAs(wav.name, wav.bytes), "Poslat"], 0, why], "an encoder that is " + goes);
      }
      // A failure is not kept: the next song may fare better.
      await page.evaluate(() => { encoder.goes = "works"; window.setTimeout = kept.wait; });
      assert.equal((await take("download")).name, NAME + ".m4a");
    } finally { await context.close(); }
  }

  // ── The console's Export M4A: what PLAY plays, as long as Export audio makes it and turned down to -1 dBFS where the
  // mix is hotter; out of use, with the reason, in a browser that makes none. ──
  for (const able of [true, false]) {
    const context = await browser.newContext({ viewport: { width: 1100, height: 620 }, acceptDownloads: true });
    if (!able) await context.addInitScript(() => { delete window.AudioEncoder; }); else if (works[0]) await context.addInitScript(...works);
    const page = await context.newPage(), row = page.getByRole("menuitem", { name: /^Export M4A/ }), status = page.locator("#st .st-m"); page.on("pageerror", e => errors.push(e.message)); page.setDefaultTimeout(90000);
    try {
      const pro = new URL(url); pro.search = ""; await page.goto(pro.href); await page.waitForSelector("#ed canvas"); await page.mouse.click(550, 600);
      await page.evaluate(() => { const P = App.P; P.name = "HOT MIX"; P.fx.vol = 1; P.fx.comp = 0;
        for (const T of P.tracks.slice(0, 5)) { T.vol = 1; T.clips[0] = T.kind === "kit" ? [36, 38, 40, 42].flatMap(n => [0, 4, 8, 12].map(s => ({ s, n, l: 1, v: 1, p: 1 }))) : [36, 43, 48].map(n => ({ s: 0, n, l: 8, v: 1, p: 1 })); }
        App.commit(); App.refresh(); });
      await page.locator("#top .bt").filter({ hasText: /^FILE$/ }).click();
      if (!able) {
        assert.equal(await row.getAttribute("aria-disabled"), "true"); await row.hover();
        await page.waitForFunction(() => /THIS BROWSER WRITES NO M4A · EXPORT AUDIO SAVES A WAV/.test(document.querySelector("#st .st-m").textContent + document.querySelector("#st .st-h").textContent));
        continue;
      }
      const [saved] = await Promise.all([page.waitForEvent("download"), row.click()]), bytes = fs.readFileSync(await saved.path()), file = read(bytes);
      await page.waitForFunction(() => /^M4A EXPORTED/.test(document.querySelector("#st .st-m").textContent));
      const size = bytes.length < 95e3 ? Math.ceil(bytes.length / 1e3) + " KB" : (bytes.length / 1e6).toFixed(1) + " MB", said = await status.textContent();
      assert.deepEqual([saved.suggestedFilename(), file.title, said.startsWith("M4A EXPORTED · HOT MIX.m4a · PATTERN A · "), said.includes(" · " + size), / · LEVEL [-−]\d\.\d DB TO FIT$/.test(said)], ["HOT MIX.m4a", "HOT MIX", true, true, true], said);
      // The drums' noise is made by chance, afresh in every render, and moves the peak of a mix by a quarter of a dB: both get the same.
      const same = await page.evaluate(async () => {
        const chance = Math.random, again = () => { let x = 7; Math.random = () => (x = x * 16807 % 2147483647) / 2147483647; }, make = App.m4a; let peak = 0, frames = 0; App.m4a = async (b, first) => { frames = b.length - first; for (const c of [0, 1]) for (const v of b.getChannelData(c).subarray(first)) peak = Math.max(peak, Math.abs(v)); return new Blob(); };
        again(); const small = await App.Seq.bounceM4a("X"); App.m4a = make; again(); const wav = await App.Seq.bounceWav(), d = new DataView(await wav.blob.arrayBuffer()); let loud = 0; Math.random = chance;
        for (let i = 44; i + 2 < d.byteLength; i += 3) loud = Math.max(loud, Math.abs(((d.getInt8(i + 2) << 16) | d.getUint16(i, true)) / 8388608));
        return { peak: 20 * Math.log10(peak), loud: 20 * Math.log10(loud), trim: small.trim, frames, wav: (d.byteLength - 44) / 6 };
      });
      assert.ok(same.frames === same.wav && file.frames === same.frames && same.loud > -.9 && Math.abs(same.peak + 1) < .01 && Math.abs(same.trim + 1 + same.loud) < .01, "as long as the WAV, and a mix near full scale comes down to -1 dBFS: " + JSON.stringify(same));
      report += "; the console's " + same.loud.toFixed(1) + " dBFS as " + same.peak.toFixed(1);
    } finally { await context.close(); }
  }
  assert.deepEqual(errors, []);
  console.log("Song as an M4A · " + report + "; the WAV beside it on the desk and a phone, and alone where there is no encoder or it fails");
};
