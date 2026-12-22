/* Stáhnout in Pocket Band: the song as an M4A where the browser encodes AAC (docs/js/m4a.js), with the WAV one more tap
   away, and the WAV alone where it does not or where anything on the way fails. Safari and Google Chrome encode; Firefox
   and a Chromium without the codec do not. There a stand-in plays back packets that a real encoder made, so the file,
   the shelf and the failures are checked in every engine; where there is a real encoder its file is compared with the
   render it was made of. */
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
      const name = file.suggestedFilename().normalize("NFC"); // WebKit spells the accents decomposed
      await shows("Staženo: " + name); // the message names the file there is
      return { name, bytes: fs.readFileSync(await file.path()) };
    };
    return { context, page, key, press, says, shows, take };
  }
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
  // ── On the desk: the small file, what it holds, and the WAV beside its name. ──
  {
    const { context, page, key, press, says, shows, take } = await band({ viewport: { width: 1100, height: 620 } }, ...works, 8);
    try {
      await press("shelf");
      assert.deepEqual([await key("slot").count(), await key("downloadWav").count()], [8, 0], "nothing offers a WAV before there is a small file");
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
      // The WAV stands beside the name, a target as large as the shelf's others, and the shelf keeps inside the window.
      assert.deepEqual(await says(), ["Staženo: " + NAME + ".m4a", "WAV v plné kvalitě"]);
      assert.equal(await key("downloadWav").getAttribute("aria-label"), "Stáhnout WAV v plné kvalitě");
      for (const [width, height] of [[1100, 620], [1024, 768], [1366, 768], [2560, 1080]]) {
        await page.setViewportSize({ width, height });
        const at = await page.evaluate(() => {
          const r = document.querySelector('[data-k="downloadWav"]').getBoundingClientRect(), sheet = document.querySelector(".kv-sheet:not([hidden])").getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return { size: r.width >= 64 && r.height >= 63.95, inside: r.right < sheet.right && r.bottom < sheet.bottom && sheet.top >= 0 && sheet.bottom <= innerHeight, free: top.closest("[data-k]")?.dataset.k };
        });
        assert.deepEqual(at, { size: true, inside: true, free: "downloadWav" }, "the WAV's key at " + width + "x" + height + " with eight songs");
      }
      // The offer stands until the shelf says something else: a parent has time to read it.
      await page.setViewportSize({ width: 1100, height: 620 }); await page.waitForTimeout(6300);
      assert.equal(await key("downloadWav").count(), 1);
      await key("removeSlot").first().click(); // a tap, not a hold: only a hint
      assert.deepEqual([(await says()).length, await key("downloadWav").count()], [1, 0], "a later message takes its place");
      // While the WAV is made its key stays where it is, out of use, and one file is made at a time.
      await take("download");
      const coming = page.waitForEvent("download"); await press("downloadWav");
      assert.deepEqual([await says(), await key("downloadWav").isDisabled(), await key("download").isDisabled()], [["Připravuji zvuk…", "WAV v plné kvalitě"], true, true]);
      const whole = await coming; await shows("Staženo: " + NAME + ".wav");
      isWav({ name: whole.suggestedFilename().normalize("NFC"), bytes: fs.readFileSync(await whole.path()) }, NAME + ".wav");
      assert.deepEqual([await key("downloadWav").count(), await key("download").isDisabled()], [0, false], "and the offer is gone once it is taken");
    } finally { await context.close(); }
  }

  // ── On a phone with a full shelf the covers scroll, and what the shelf says stays in sight with the WAV beside it. ──
  {
    const { context, page, key, press, take } = await band({ viewport: { width: 824, height: 384 }, hasTouch: true, ...(engine !== "firefox" && { isMobile: true }) }, ...works, 8);
    try {
      await press("more"); await page.waitForTimeout(300); await press("shelf");
      const at = k => page.evaluate(k => {
        const el = document.querySelector(k), r = el.getBoundingClientRect(), body = document.querySelector(".kv-sheet-body"), box = body.getBoundingClientRect(), top = document.elementFromPoint(r.x + Math.min(r.width / 2, 60), r.y + r.height / 2);
        return { scrolls: body.scrollHeight > body.clientHeight + 40, tall: r.height >= 48, inside: r.top >= box.top && r.bottom <= box.bottom + 1, free: el.contains(top) };
      }, k);
      assert.equal((await take("download")).name, NAME + ".m4a");
      assert.deepEqual(await at('[data-k="downloadWav"]'), { scrolls: true, tall: true, inside: true, free: true }, "the WAV's key on a phone with eight songs");
      isWav(await take("downloadWav"), NAME + ".wav");
      assert.deepEqual(await at(".kv-song-status"), { scrolls: true, tall: false, inside: true, free: true }, "the message in sight without scrolling");
    } finally { await context.close(); }
  }

  // ── No encoder, one that breaks, one that gives back something else than it was given, one that never answers: the
  // child gets the WAV each time, no second key offers it again, and no encoder is left open. ──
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
        isWav(await take("download"), NAME + ".wav");
        assert.deepEqual([await says(), await page.evaluate(() => encoder.open), said.splice(0)], [["Staženo: " + NAME + ".wav"], 0, why], "an encoder that is " + goes);
      }
      // A failure is not kept: the next song may fare better.
      await page.evaluate(() => { encoder.goes = "works"; window.setTimeout = kept.wait; });
      assert.deepEqual([(await take("download")).name, await key("downloadWav").count()], [NAME + ".m4a", 1]);
    } finally { await context.close(); }
  }
  assert.deepEqual(errors, []);
  console.log("Song as an M4A · " + report + "; the WAV one tap away on the desk and a phone, and alone where there is no encoder or it fails");
};
