/* Defects found by three independent reviews of the console on 2026-11-26 stay fixed. Each block says what used to
   happen. Driven with real keys and clicks where the defect was in a gesture, measured offline where it was in the sound. */
"use strict";
const assert = require("node:assert/strict");
const held = require("./held.cjs");

module.exports = async function regressions(page) {
  const state = (fn, arg) => page.evaluate(fn, arg);
  const close = () => state(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); App.UI.closeMenu(); App.Workspace.focus(""); });
  await close();
  await page.setViewportSize({ width: 1600, height: 900 });
  await state(() => { App.P.name = "TO RESET"; App.commit(); App.file("new"); });
  await page.locator("dialog[open] .confirm-action").click();
  await page.waitForFunction(() => App.P.name === "UNTITLED" && !document.querySelector("dialog[open]"));
  const cell = (step, row) => state(([s, r]) => App.Ed.cellAt(s, r), [step, row]);
  const hats = () => state(() => App.P.tracks[0].clips[0].filter(n => n.n === 39).map(n => n.s).join(","));

  // Arrow keys erased every same-pitch note a selection passed over, and wrote an undo step per press. The page keeps
  // what the clip holds after each key: a move lands 350 ms after the last one, so where a slow machine lets the keys
  // come further apart than that, they are pressed again.
  await state(() => {
    window.moves1 = [];
    addEventListener("keydown", () => setTimeout(() => moves1.push({ at: performance.now(), hats: App.P.tracks[0].clips[0].filter(n => n.n === 39).map(n => n.s).join(",") })), true); // once the grid has had the key
  });
  let moves = [];
  for (let go = 0; go < 6 && !(moves.length && moves.every((m, i) => !i || m.at - moves[i - 1].at < 340)); go++) {
    await state(() => { App.P.tracks[0].clips[0] = Array.from({ length: 8 }, (_, s) => ({ s, n: 39, l: 1, v: 0.8, p: 1 })); App.select(0, 0); App.commit(); App.refresh(); });
    const first = await cell(0, 3);
    await page.mouse.click(first.x, first.y);
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => moves1.length === 4);
    moves = await state(() => moves1.splice(0));
  }
  assert.equal(moves.at(-1).hats, "4,1,2,3,4,5,6,7", "a moving selection leaves the notes it passes alone");
  await page.waitForFunction(() => App.P.tracks[0].clips[0].length === 7);
  assert.equal(await hats(), "1,2,3,4,5,6,7", "where it lands, it replaces what was there");
  await page.keyboard.press("Control+z");
  assert.equal(await hats(), "0,1,2,3,4,5,6,7", "the whole move is one undo step");

  // A value field left without typing rewrote the value (0.8 became 0.7989) as an undo step and dropped redo;
  // after typing a value, SPACE reopened the field instead of starting the transport.
  await state(() => { App.P.tracks[0].mute = 1; App.commit(); App.doUndo(-1); });
  assert.ok(await state(() => App.canRedo()));
  await page.locator("#mx .pm.c").first().click();
  await page.locator("input.ed").waitFor();
  await page.mouse.click(800, 880);
  assert.equal(await state(() => App.P.tracks[0].vol), 0.8, "an untouched value is not rounded to what the field displays");
  assert.ok(await state(() => App.canRedo()), "and looking at it does not cost the redo history");
  await page.locator("#top .pm.in").first().click();
  await page.keyboard.type("100");
  await page.keyboard.press("Enter");
  assert.equal(await state(() => App.P.bpm), 100);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => App.Seq.playing);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !App.Seq.playing);

  // Undo took the view back with it, and a change of view alone counted as an undo step.
  await state(() => { App.P.fold = 1; App.P.tracks[3].lo = 72; App.commit(); });
  await page.locator("#mx .mx-b.m").nth(4).click();
  await page.getByRole("button", { name: "UNDO", exact: true }).click();
  assert.deepEqual(await state(() => [App.P.tracks[4].mute, App.P.fold, App.P.tracks[3].lo]), [0, 1, 72], "undo reverts the edit and leaves the view");

  // A note played by hand cut notes the sequencer had already scheduled on a mono track or in a choke group.
  await page.mouse.click(5, 5);
  const kept = await state(() => {
    const E = App.audio(), t = E.ctx.currentTime;
    E.play(1, 36, 0.8, t + 0.6, 0.2);   // BASS is mono: scheduled for later
    E.play(0, 39, 0.8, t + 0.6, 0.1);   // closed hat, choke group 1: scheduled for later
    E.play(1, 43, 0.8, 0, 0.1);         // played now on the same mono track
    E.play(0, 40, 0.8, 0, 0.1);         // open hat now, same choke group
    const later = E.voices.filter(v => v.t0 > t + 0.5);
    return { later: later.length, alive: later.filter(v => !v.dead && v.tEnd > v.t0).length };
  });
  assert.deepEqual(kept, { later: 2, alive: 2 }, "scheduled notes survive a note played now");
  await state(() => App.E.panic(true));

  // A modular patch with an audio-rate cable on a resonator's pitch input went to NaN and silenced every track until reload.
  await state(() => { App.select(5, 0); App.InstrumentLab.open("graph", 5); });
  const dialog = page.locator("dialog[open]").last();
  const pick = (name, value) => dialog.getByRole("combobox", { name, exact: true }).selectOption(value);
  const press = name => dialog.getByRole("button", { name, exact: true }).click();
  await pick("Module type", "reson"); await press("Add module");
  await pick("Module type", "osc"); await press("Add module");
  for (const [from, to, port] of [["osc1", "reson1", "audio"], ["osc2", "reson1", "pitch"], ["reson1", "out", "audio"]]) {
    await pick("Cable source", from); await pick("Cable destination", to); await pick("Cable input", port); await press("Connect");
  }
  await press("Select module osc2");
  await pick("Waveform", "sawtooth");
  await dialog.getByRole("spinbutton", { name: "Pitch ratio", exact: true }).fill("2");
  await page.keyboard.press("Tab");
  await close();
  const patch = await state(async () => {
    const P = App.P;
    P.tracks.forEach(t => (t.clips[0] = []));
    P.tracks[5].clips[0] = [{ s: 0, n: 60, l: 8, v: 0.9, p: 1 }];
    P.song = 0; App.select(5, 0); App.commit(); App.refresh();
    const x = (await App.Seq.bounce()).getChannelData(0);
    let bad = 0, peak = 0;
    for (let i = 0; i < x.length; i++) { if (!Number.isFinite(x[i])) bad++; else if (Math.abs(x[i]) > peak) peak = Math.abs(x[i]); }
    return { bad, peak: +peak.toFixed(3) };
  });
  assert.equal(patch.bad, 0, "the patch renders finite samples");
  assert.ok(patch.peak > 0.01 && patch.peak <= 1, "at a sane level: " + JSON.stringify(patch));

  // The mix arrived later than the stems by the look-ahead of the master's two compressors (12 ms in Chromium and WebKit).
  const edges = await state(async () => {
    const sr = 48000, b = new AudioBuffer({ length: sr, sampleRate: sr, numberOfChannels: 1 }), d = b.getChannelData(0);
    for (let k = 0; k < 8; k++) d[sr / 2 + k] = 0.8 * (1 - k / 8);
    const P = App.P;
    P.tracks.forEach(t => (t.clips[0] = []));
    App.AudioStudio.addRegion(App.addBuffer("CLICK", b), 6, 0);
    P.tracks[6].vol = 1; P.fx.comp = 0; App.commit();
    const top = x => { let at = 0; for (let i = 1; i < x.length; i++) if (Math.abs(x[i]) > Math.abs(x[at])) at = i; return at; };
    const mix = await App.Seq.renderSong(), stem = await App.Seq.renderSong({ stems: [{ type: "track", index: 6, point: "post" }] });
    return { mix: top(mix.full.getChannelData(0).subarray(mix.cut)), stem: top(stem.full.getChannelData(0).subarray(stem.cut)), rate: mix.full.sampleRate };
  });
  assert.ok(Math.abs(edges.mix - edges.stem) <= 2, "mix and stem are aligned: " + JSON.stringify(edges));
  assert.ok(Math.abs(edges.mix - edges.rate / 2) <= 4, "and the click is where it was placed: " + JSON.stringify(edges));

  const reset = async () => {
    await state(() => { App.P.name = "TO RESET"; App.commit(); App.file("new"); });
    await page.locator("dialog[open] .confirm-action").click();
    await page.waitForFunction(() => App.P.name === "UNTITLED" && !document.querySelector("dialog[open]"));
  };
  await reset();

  // Removing the last zone left the sampler in zone mode with nothing mapped: silent, with its own sample still loaded.
  await state(() => {
    const b = new AudioBuffer({ length: 4800, sampleRate: 48000 }); b.getChannelData(0).fill(0.2);
    const id = App.addBuffer("TONE", b);
    Object.assign(App.P.tracks[6].smp, { id, mode: 3, zones: [{ sample: id, root: 60, lo: 0, hi: 127, vl: 1, vh: 127 }] });
    App.select(6, 0); App.commit(); App.refresh(); App.SamplerLab.zones(6);
  });
  await page.locator("dialog[open]").getByRole("button", { name: "Remove zone", exact: true }).click();
  assert.deepEqual(await state(() => [App.P.tracks[6].smp.zones.length, App.P.tracks[6].smp.mode]), [0, 0], "with no zone left the sampler plays its own sample");
  assert.match(await page.locator("dialog[open] .ast-status").textContent(), /plays its own sample/);
  await close();

  // A slot of empty bars went into a MIDI file as "Pattern A" and came back as a pattern of its own.
  const rest = await state(async () => {
    const P = App.P;
    P.tracks[0].clips[0] = [{ s: 0, n: 36, l: 1, v: 0.8, p: 1 }];
    P.tracks[0].clips[1] = [{ s: 4, n: 38, l: 1, v: 0.8, p: 1 }];
    P.chain = [0, 0, 1]; P.arrangement.slots = [null, { offset: 0, steps: 32, rest: true }, null]; P.song = 1;
    App.P = App.sanitize(P); App.commit(); App.refresh();
    const bytes = await App.Seq.midi().arrayBuffer();
    const marks = [...new TextDecoder("latin1").decode(bytes).matchAll(/MusicLab (Pattern [A-H]|Rest)/g)].map(m => m[1]);
    const back = App.MidiImport.read(bytes, "rest.mid").project, spans = p => App.Conductor.layout(p, p.chain).map(s => [s.from, s.end, !!s.rest].join());
    return { marks, chain: back.chain, played: App.songPatterns(back), same: spans(back).join(" ") === spans(App.P).join(" "), length: spans(back).pop() };
  });
  assert.deepEqual(rest.marks, ["Pattern A", "Rest", "Pattern B"], "empty bars are named as a rest");
  assert.deepEqual([rest.chain, rest.played, rest.same, rest.length], [[0, 0, 1], [0, 1], true, "48,64,false"], "and come back as empty bars: " + JSON.stringify(rest));
  await reset();

  // A project was saved and opened as one string, which no browser allows past about half a gigabyte. It is written
  // and read in pieces now: the file stays what it was, byte for byte, and the pieced reader returns the same project.
  const big = await state(async () => {
    const sr = 48000, tone = k => {
      const b = new AudioBuffer({ length: sr * 12, sampleRate: sr, numberOfChannels: 2 });
      for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = Math.sin(i * (ch ? 0.031 : 0.02) * k) * 1.3; }
      return b;
    };
    const ids = [App.addBuffer("LONG A", tone(1), { floating: true }), App.addBuffer('LONG "B" \\ [x]', tone(1.7), { floating: true })];
    App.P.tracks[6].smp.id = ids[0]; App.P.tracks[7].smp.id = ids[1]; App.P.name = "BIG"; App.commit();
    const { blob, count } = await App.ProjectFiles.blob(App.P), text = await blob.text(), whole = JSON.parse(text);
    App.ProjectFiles.streamFrom = 0;
    const pieced = await App.ProjectFiles.read(new File([blob], "big.musiclab.json"));
    const audio = await Promise.all(pieced.entries.map(async (e, i) => e.id === whole.samples[i].id && e.name === whole.samples[i].name && (await e.base64.text()) === whole.samples[i].data));
    return { ids, count, size: blob.size, asBefore: text === JSON.stringify(await App.ProjectFiles.pack(App.P)),
      project: JSON.stringify({ ...whole, samples: [] }) === JSON.stringify(pieced.raw), audio, text };
  });
  assert.ok(big.size > 12e6 && big.count === 2, "the file spans several pieces: " + big.size);
  assert.deepEqual([big.asBefore, big.project, big.audio], [true, true, [true, true]], "written and read in pieces without a change");
  // Opened through FILE with the samples gone from this browser: the pieced reader has to bring the audio back.
  await reset();
  await state(async (ids) => {
    for (const id of ids) App.samples.delete(id);
    const db = await new Promise((done, fail) => { const r = indexedDB.open("musiclab3"); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });
    await new Promise((done, fail) => { const t = db.transaction("smp", "readwrite"); ids.forEach(id => t.objectStore("smp").delete(id)); t.oncomplete = done; t.onabort = () => fail(t.error); });
    db.close();
  }, big.ids);
  const chooser = page.waitForEvent("filechooser");
  await state(() => { App.file("open"); });
  await (await chooser).setFiles({ name: "big.musiclab.json", mimeType: "application/json", buffer: Buffer.from(big.text) });
  await page.locator("dialog[open] .confirm-action").click();
  await page.waitForFunction(() => App.P.name === "BIG" && !document.querySelector("dialog[open]"));
  const opened = await state(async (ids) => {
    await App.restoreSamples();
    // Audio opens at the rate of the output device (44.1 kHz on Bluetooth headphones), so it is compared in time: the
    // twelve seconds, and the tone at the moment of the 1000th frame, read from the function it was made of at 48 kHz.
    const a = App.samples.get(ids[0]), b = App.samples.get(ids[1]), at = 1000 * 48000 / b.buffer.sampleRate;
    return { names: [a?.name, b?.name], seconds: [+a?.buffer.duration.toFixed(3), +b?.buffer.duration.toFixed(3)], channels: a?.buffer.numberOfChannels,
      over: +Math.max(...a.buffer.getChannelData(0).subarray(0, 4800)).toFixed(2), off: +Math.abs(b.buffer.getChannelData(1)[1000] - Math.sin(at * 0.031 * 1.7) * 1.3).toFixed(2), rate: b.buffer.sampleRate };
  }, big.ids);
  assert.deepEqual(opened, { names: ["LONG A", 'LONG "B" \\ [x]'], seconds: [12, 12], channels: 2, over: 1.3, off: 0, rate: opened.rate }, "the opened project has its audio, unclipped: " + JSON.stringify(opened));
  await state(() => { App.ProjectFiles.streamFrom = 64 << 20; });
  await reset();

  // Recordings no project could reach any more stayed in the browser's store for good. They leave at start-up now,
  // but only when no other tab is open: an undo history elsewhere may still lead back to them.
  const inStore = () => state(() => new Promise((done, fail) => {
    const r = indexedDB.open("musiclab3");
    r.onerror = () => fail(r.error);
    r.onsuccess = () => { const q = r.result.transaction("smp").objectStore("smp").getAllKeys(); q.onsuccess = () => { r.result.close(); done(q.result); }; };
  }));
  // Every open tab holds a shared place; a tab that has just started first asks for the store alone and waits a moment.
  const tabs = async (n) => {
    for (let i = 0; i < 150; i++) {
      const q = await state(async () => { const all = await navigator.locks.query(), mine = l => l.name === "musiclab.tabs"; return [all.held.filter(mine).map(l => l.mode).join(), all.pending.filter(mine).length]; });
      if (q[0] === Array(n).fill("shared").join() && !q[1]) return;
      await page.waitForTimeout(100);
    }
    assert.fail("the tabs did not settle");
  };
  const store = await state(() => {
    const b = new AudioBuffer({ length: 4800, sampleRate: 48000 }); b.getChannelData(0).fill(0.1);
    const used = App.addBuffer("USED", b), loose = App.addBuffer("LOOSE", b);
    App.P.tracks[6].smp.id = used; App.commit(); App.flush();
    return { used, loose };
  });
  await tabs(1);
  for (const id of [store.used, store.loose]) assert.ok((await inStore()).includes(id), "both recordings are stored");
  const [other] = await Promise.all([page.waitForEvent("popup"), state(() => { window.open(location.href); })]); // a second tab on the same storage
  await other.waitForSelector("#ed canvas");
  await tabs(2);
  await page.reload();
  await page.waitForSelector("#ed canvas");
  await tabs(2);
  assert.ok((await inStore()).includes(store.loose), "nothing is cleared while another tab is open");
  await other.close();
  await page.reload();
  await page.waitForSelector("#ed canvas");
  await tabs(1);
  const after = await inStore();
  assert.ok(!after.includes(store.loose), "a recording nothing refers to is cleared at start-up");
  assert.ok(after.includes(store.used), "one the project uses is kept");
  assert.ok(big.ids.every(id => after.includes(id)), "and so is the audio FILE › RESTORE LAST RESET would bring back");
  await page.waitForFunction((id) => App.samples.has(id), store.used);

  await reset();

  // A take from the microphone landed late by the way out and the way in, and nothing moved it back. A stand-in
  // microphone on the engine's own clock clicks every 250 ms: with 100 ms of input delay set, the clicks of a pass
  // have to sit 100 ms earlier in the layer than they do with none. (The real figure needs real devices.)
  await page.mouse.click(5, 5);
  await state(() => {
    const E = App.audio(), ctx = E.ctx, sr = ctx.sampleRate;
    const b = new AudioBuffer({ length: Math.round(sr / 4), sampleRate: sr }); b.getChannelData(0).fill(0.9, 0, 24);
    const clicks = new AudioBufferSourceNode(ctx, { buffer: b, loop: true }), line = ctx.createMediaStreamDestination();
    clicks.connect(line); clicks.start(Math.ceil(ctx.currentTime * 4 + 1) / 4);
    // WebKit drops a device object nothing refers to, and a stand-in defined on it goes with it: hold the object.
    window.standIn = { devices: navigator.mediaDevices, clicks, line };
    Object.defineProperty(window.standIn.devices, "getUserMedia", { configurable: true, value: async () => line.stream });
    E.closeInput();
    App.P.bpm = 120; App.commit(); App.refresh(); App.AudioStudio.open();
  });
  const studio = page.locator("dialog[open]").last(), layers = n => page.waitForFunction(count => App.P.audio.regions.filter(r => r.layer).length === count, n, { timeout: 15000 });
  await studio.getByRole("button", { name: "Looper", exact: true }).click();
  await studio.getByRole("combobox", { name: "Record source", exact: true }).selectOption("mic");
  await studio.getByRole("combobox", { name: "Loop bars", exact: true }).selectOption("1");
  const delay = async ms => { const f = studio.getByRole("spinbutton", { name: "Input delay · ms", exact: true }); await f.fill(String(ms)); await f.press("Tab"); };
  await delay(0);
  await studio.getByRole("button", { name: "Play loop", exact: true }).click();
  for (const [count, ms] of [[1, 0], [2, 0], [3, 100]]) { // an input that has just opened is still settling: the first pass does not count
    await delay(ms);
    await studio.getByRole("button", { name: "Overdub layer", exact: true }).click();
    await layers(count);
  }
  const moved = await state(() => {
    const said = document.querySelector("dialog[open] .ast-status").textContent;
    const at = App.P.audio.regions.filter(r => r.layer).slice(1).map(r => {
      const buf = App.samples.get(r.takes[r.take].sample).buffer, x = buf.getChannelData(0), sr = buf.sampleRate;
      let first = -1;
      for (let i = sr / 10; i < x.length && first < 0; i++) if (Math.abs(x[i]) > 0.2 && Math.abs(x[i - 200]) < 0.02) first = i;
      return { at: (first / sr) % 0.25, seconds: +buf.duration.toFixed(3), tail: Math.max(...x.subarray(x.length - sr / 2).map(Math.abs)) > 0.2 };
    });
    const shift = ((at[0].at - at[1].at) % 0.25 + 0.25) % 0.25;
    return { said, shift: +(shift * 1000).toFixed(1), seconds: at.map(a => a.seconds), tails: at.map(a => a.tail) };
  });
  assert.ok(Math.abs(moved.shift - 100) < 4, "the layer moved earlier by the input delay: " + JSON.stringify(moved));
  assert.deepEqual([moved.seconds, moved.tails], [[2, 2], [true, true]], "and still holds its whole pass, to the end: " + JSON.stringify(moved));
  assert.match(moved.said, /MOVED 100 MS EARLIER/);
  await state(() => { delete window.standIn.devices.getUserMedia; window.standIn.clicks.stop(); localStorage.removeItem("musiclab.input-delay"); });
  await close();
  await state(() => App.E.closeInput());

  // A note's velocity, probability and repeats could not be read as numbers, typed or reset. The readout over the lane
  // showed where the pointer was, not what the note had, and stood still during a drag; a right-click did nothing.
  // They are console values now, next to the selection, and the lane answers the same gestures.
  await state(() => { App.P.tracks[0].clips[0] = [0, 4, 8, 12].map((s, i) => ({ s, n: 36 + (i % 2), l: 1, v: 0.8, p: 1, r: 1 })); App.select(0, 0); App.commit(); App.refresh(); });
  const noteValues = () => state(() => [document.querySelector("#ed .ed-note .tg").textContent, ...[...document.querySelectorAll("#ed .ed-note .pm .v")].map(v => v.textContent)].join(" "));
  const second = () => state(() => { const n = App.P.tracks[0].clips[0][1]; return [Math.round(n.v * 100), Math.round(n.p * 100), n.r || 1, n.l].join("/"); });
  const value = name => page.locator("#ed .ed-note .pm", { hasText: name });
  assert.equal(await noteValues(), "NEXT NOTE 80% 100% 1 1", "with nothing selected the values are those of the next note drawn");
  const snare = await cell(4, 1);
  await page.mouse.click(snare.x, snare.y);
  assert.equal(await noteValues(), "SELECTED 80% 100% 1 1");
  const prob = await value("PROB").boundingBox();
  await page.mouse.move(prob.x + prob.width / 2, prob.y + prob.height / 2); await page.mouse.down();
  await page.mouse.move(prob.x + prob.width / 2 - 60, prob.y + prob.height / 2, { steps: 5 }); await page.mouse.up();
  assert.equal(await second(), "80/65/1/1", "a drag on the value sets the note");
  await value("VEL").click(); await page.keyboard.type("45"); await page.keyboard.press("Enter");
  assert.equal(await second(), "45/65/1/1", "a typed value sets the note");
  await value("PROB").click({ button: "right" });
  assert.equal(await second(), "45/100/1/1", "a right-click puts it back to its default");
  assert.deepEqual(await state(() => [...document.querySelectorAll("#ed .ed-note .pm")].map(p => p.classList.contains("df"))), [false, true, true, true], "and only what differs from its default is bright");
  await state(() => [...document.querySelectorAll("#ed .ed-tools .bt")].find(b => b.textContent === "PROB").click());
  const laneY = await state(() => document.querySelector("#ed canvas").getBoundingClientRect().bottom - 14);
  await page.mouse.move(snare.x, laneY); await page.mouse.down(); await page.mouse.move(snare.x, laneY - 18, { steps: 3 });
  assert.match(await state(() => document.querySelector("#ed .rd").textContent), /PROBABILITY 6\d%$/, "the readout follows a drag in the lane and shows the note's value");
  await page.mouse.up();
  assert.match(await second(), /^45\/6\d\/1\/1$/);
  await page.mouse.click(snare.x, laneY, { button: "right" });
  assert.equal(await second(), "45/100/1/1", "a right-click in the lane resets the note under it");
  await page.mouse.wheel(0, 120);
  await page.waitForFunction(() => App.P.tracks[0].clips[0][1].p === 0.95, null, { timeout: 4000 });
  // The pattern's length is set where the editor shows it, and what only a pitched track has is not shown on pads.
  assert.deepEqual(await state(() => [...document.querySelectorAll("#ed .ed-tools .grp")].filter(g => g.hidden).length), 2, "chords, octaves and the scale fold are absent on a drum track");
  const len = page.locator("#ed .ed-tools .pm", { hasText: "LENGTH" });
  await len.click(); await page.keyboard.type("2"); await page.keyboard.press("Enter");
  assert.deepEqual(await state(() => [App.P.pats[0].bars, document.querySelector("#mx .mx-p .pm .v").textContent]), [2, "2 BARS"], "the length typed in the editor is the pattern's, as on its letter");
  await state(() => App.select(2, 0));
  assert.equal(await state(() => [...document.querySelectorAll("#ed .ed-tools .grp")].filter(g => g.hidden).length), 0);
  await reset();

  // Clips launched in LIVE… kept the transport for good. PLAY went on playing them, or silence once they were stopped,
  // whatever pattern was selected; with an empty song the SONG button could not hand the transport back; and nothing
  // on the console said who had it. A session ends with the player's stop now, and the console names it while it runs.
  const who = () => state(() => [App.P.performance.source, document.querySelector(".sgb").textContent, document.querySelector("#top .pos").textContent.split(" ")[0], App.Seq.playing]);
  await state(() => { App.P.tracks[0].clips[1] = [{ s: 0, n: 38, l: 1, v: 0.8, p: 1 }]; App.select(0, 1); App.commit(); App.refresh(); App.Live.launch([0], 0); });
  await page.waitForFunction(() => App.Seq.frame()?.lanes?.[0]?.p === 0);
  assert.deepEqual(await who(), ["live", "LIVE", "LIVE", true], "the console says launched clips are playing");
  await page.keyboard.press("Space");
  assert.deepEqual(await who(), ["arrangement", "SONG", "B", false], "the player's stop ends the session");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => App.Seq.frame()?.lanes?.[0]?.p === 1);
  await state(() => App.Live.launch([0], 0));
  await page.waitForFunction(() => App.Seq.frame()?.lanes?.[0]?.p === 0);
  await page.locator("#mx .sgb").click();
  await page.waitForFunction(() => App.Seq.frame()?.lanes?.[0]?.p === 1);
  assert.deepEqual(await who(), ["arrangement", "SONG", "B", true], "and the song row hands the transport back at once, with no song to return to");
  await page.keyboard.press("Space");
  await state(() => { App.P.performance.source = "live"; App.commit(); App.flush(); });
  await page.reload();
  await page.waitForSelector("#ed canvas");
  assert.equal(await state(() => App.P.performance.source), "arrangement", "a project never opens with the launcher holding the transport");
  // Found by the suite on a slow machine: the scheduler takes a launch before its bar is heard, and a recording of
  // launches stopped in that moment lost it and kept the older replay.
  const taken = await state(() => {
    const P = App.P; P.performance.quant = "bar"; P.performance.take = { steps: 16, origin: 0, events: [] };
    App.Live.record(); App.Live.launch([0], 1);
    const bar = App.Seq.nextGrid("bar").step; App.Live.frames(P, bar, true); // as the scheduler does, ahead of the sound
    App.Live.record(); const { steps, events } = P.performance.take; App.Seq.stop(); App.Live.rest();
    return { bar, steps, last: events.at(-1), said: App.Live.took().text };
  });
  assert.deepEqual([taken.last, taken.steps], [{ at: taken.bar, t: 0, p: 1, offset: 0 }, taken.bar + 16], "a launch on its way is in the replay: " + JSON.stringify(taken));

  // Reported from use: a list inside a popup (AUTOMATION › Shape › the shape list) closed its own popup when it opened,
  // lost the field it hangs from and jumped to the corner of the window.
  await state(() => { App.select(0, 0); });
  await page.getByRole("button", { name: "AUTOMATION", exact: true }).click();
  await page.getByRole("button", { name: "Shape", exact: true }).click();
  const shapeList = page.getByRole("combobox", { name: "Curve shape", exact: true }), shapeAt = await shapeList.boundingBox();
  await shapeList.click();
  const hung = await state(() => { const m = document.querySelector(".mn").getBoundingClientRect(); return { popup: !!document.querySelector(".pop"), x: m.left, y: m.top }; });
  assert.ok(hung.popup && Math.abs(hung.x - shapeAt.x) < 3 && hung.y > shapeAt.y && hung.y < shapeAt.y + shapeAt.height + 6, "the list opens under its field and the popup stays: " + JSON.stringify(hung));
  await page.getByRole("menuitem", { name: "Sine", exact: true }).click();
  assert.deepEqual(await state(() => [!!document.querySelector(".pop"), document.querySelector(".pop select").value]), [true, "sine"]);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "DRAW", exact: true }).click();

  // Reported from use: the wheel could not land on 15% (a notch was 1.2% and the display rounds). A value now sits on
  // the grid its display shows, and a notch moves it by whole units of that grid.
  await state(() => { App.P.fx.dfb = 0.4; App.commit(); App.refresh(); });
  await page.locator('#fx .pm[aria-label="DELAY FEEDBACK"]').hover();
  // The browser delivers wheel events asynchronously. Check each exact value before sending the next notch.
  for (const percent of ["41%", "42%", "43%", "44%", "45%"]) {
    await page.mouse.wheel(0, -120);
    await page.waitForFunction(value => document.querySelector('#fx .pm[aria-label="DELAY FEEDBACK"] .v').textContent === value, percent, {timeout:3000});
  }
  await page.waitForFunction(() => Math.abs(App.P.fx.dfb - 0.45) < 1e-9);

  // A number field in a dialog was the browser's own, which writes 0,5 on a Czech machine beside the console's 0.5.
  // It is the console's field now: a point always, and a typed comma is read as one.
  await state(() => { App.select(1, 0); App.Rack.mixer(1); });
  const ratio = page.locator("dialog[open]").last().getByRole("spinbutton", { name: "Sidechain ratio", exact: true });
  assert.equal(await ratio.evaluate((e) => e.type), "text", "no browser-drawn number field");
  await ratio.fill("2,5"); await ratio.press("Tab");
  assert.deepEqual(await state(() => [App.P.rack.strips[1].ratio, document.querySelector('dialog[open] input[aria-label="Sidechain ratio"]').value]), [2.5, "2.5"]);
  await ratio.focus(); await page.keyboard.press("ArrowUp");
  await page.waitForFunction(() => App.P.rack.strips[1].ratio === 2.6, null, { timeout: 4000 });
  await close();
  await reset();

  // Loading files on pads 9–16 used to stop immediately at the old eight-pad limit.
  await state(() => { App.P.tracks[0].kit=App.newKit(16);App.P.sel.pad=14;App.commit();App.refresh(); });
  await page.locator('#dv .pd[data-note="50"]').click({button:"right"});
  const [padFiles]=await Promise.all([page.waitForEvent("filechooser"),page.getByRole("menuitem",{name:"Load audio…"}).click()]);
  await padFiles.setFiles(["cow","pig","sheep"].map(name=>require.resolve("../docs/audio/kids/"+name+".flac")));
  await page.waitForFunction(()=>App.P.tracks[0].kit.pads[15].name==="PIG");
  assert.deepEqual(await state(()=>App.P.tracks[0].kit.pads.filter(p=>p.id).map(p=>p.name)),["COW","PIG"]);
  await page.getByRole("button",{name:"UNDO",exact:true}).click();
  assert.equal(await state(()=>App.P.tracks[0].kit.pads.filter(p=>p.id).length),0);
  await reset();

  // Reported from use: an mp3 dropped into a sampler was treated as a hit. One click on a note played the whole of it,
  // deleting the note or the audio did not stop it, and a loop laid copy over copy. A long recording now plays for
  // as long as its note; a deleted note and removed audio stop sounding.
  await page.mouse.click(5, 5);
  await state(async () => {
    const sr = 22050, b = new AudioBuffer({ length: sr * 12, sampleRate: sr }), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.sin(i * 0.05) * 0.4;
    App.select(6, 0);
    await App.dropFiles([new File([await App.wav(b).arrayBuffer()], "song.wav", { type: "audio/wav" })], { ti: 6 });
  });
  assert.equal(await state(() => App.P.tracks[6].smp.shot), 0, "a long recording is not a one-shot");
  assert.match(await state(() => document.querySelector(".st-m").textContent), /0:12 OF AUDIO .* AUDIO…/, "and the console says what it is for");
  const sounding = () => state(() => App.E.voices.filter(v => v.ti === 6 && !v.dead).length);
  const spot = await cell(2, 10);
  await page.mouse.click(spot.x, spot.y);
  await page.waitForFunction(() => App.E.voices.filter(v => v.ti === 6).length === 0, null, { timeout: 4000 });
  await state(() => { App.P.tracks[6].smp.shot = 1; App.commit(); App.E.syncTrack(6); }); // chosen by hand: it plays on
  await page.mouse.click(spot.x + 90, spot.y);
  await page.waitForTimeout(500);
  assert.ok(await sounding() > 0, "a one-shot plays on after the click");
  await page.mouse.click(spot.x + 90, spot.y, { button: "right" });
  await page.waitForFunction(() => App.E.voices.filter(v => v.ti === 6).length === 0, null, { timeout: 3000 });
  await page.mouse.click(spot.x + 180, spot.y);
  await page.waitForTimeout(300);
  await page.locator("#dv .wv").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Remove audio" }).click();
  await page.waitForFunction(() => App.E.voices.filter(v => v.ti === 6).length === 0, null, { timeout: 3000 });
  await reset();

  // The first recording on a page was cut in the wrong place: the recorder's first block read frame 0 in WebKit
  // whatever the time was (a take came back half silent or "too short") and one block early in Chromium. A click
  // put on an exact frame of a context that has been running for a while has to be found on that frame.
  const fresh = await page.context().browser().newPage({ viewport: { width: 1100, height: 620 } });
  await fresh.goto(page.url());
  await fresh.waitForSelector("#ed canvas");
  await fresh.mouse.click(5, 5);
  await fresh.waitForFunction(() => App.E && App.E.ctx.currentTime > 1);
  const placed = await fresh.evaluate(async () => {
    const E = App.E, ctx = E.ctx, sr = ctx.sampleRate, out = ctx.createGain();
    const b = new AudioBuffer({ length: 64, sampleRate: sr }); b.getChannelData(0).fill(0.9, 0, 8);
    const rec = await E.record(out), at = Math.ceil((ctx.currentTime + 0.1) * sr) / sr;
    const click = new AudioBufferSourceNode(ctx, { buffer: b }); click.connect(out); click.start(at);
    await new Promise(r => setTimeout(r, 400));
    const x = (await rec.stop()).getChannelData(0);
    let i = 0; while (i < x.length && Math.abs(x[i]) < 0.5) i++;
    return { found: i < x.length, framesOff: Math.round((rec.firstTime() + i / sr - at) * sr), contextSeconds: +at.toFixed(2) };
  });
  await fresh.close();
  assert.ok(placed.found && Math.abs(placed.framesOff) <= 1, "the first recording on a page knows which frame it starts on: " + JSON.stringify(placed));

  // ── What four walkthroughs of the console as a first-time user found (2026-11-26). ──
  await reset();
  const hintNow = () => state(() => document.querySelector(".st-h").textContent), saidNow = () => state(() => document.querySelector(".st-m").textContent);
  const stripNow = () => state(() => [...document.querySelectorAll("dialog[open]")].pop()?.dataset.st || "");
  const kickSteps = () => state(() => App.P.tracks[0].clips[0].map(n => n.s).join(","));

  // SPACE after closing a dialog opened it again: the button that had opened it kept the focus and took the key.
  await page.getByRole("button", { name: "GROOVE…", exact: true }).click();
  await page.locator("dialog[open]").waitFor();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  await page.keyboard.press("Space");
  await page.waitForFunction(() => App.Seq.playing);
  assert.equal(await state(() => document.querySelectorAll("dialog[open]").length), 0, "SPACE is the transport, not the last button pressed");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !App.Seq.playing);

  // Delete and Ctrl/Cmd A reached the notes shown as selected only while the focus was inside the editor.
  await state(() => { App.P.tracks[0].clips[0] = [0, 4, 8].map(s => ({ s, n: 36, l: 1, v: 0.8, p: 1 })); App.select(0, 0); App.commit(); App.refresh(); });
  const midKick = await cell(4, 0);
  await page.mouse.click(midKick.x, midKick.y);
  await state(() => document.activeElement.blur());
  await page.keyboard.press("Delete");
  assert.equal(await kickSteps(), "0,8", "Delete takes the selected note wherever the focus is");
  await page.keyboard.press("Control+a");
  assert.equal(await state(() => App.Ed.selected().size), 2, "and so does select all");
  await page.keyboard.press("Escape");

  // A button that could not be used was dead to the pointer and gave no reason.
  const redoB = page.getByRole("button", { name: "REDO", exact: true });
  assert.equal(await redoB.getAttribute("aria-disabled"), "true");
  await redoB.hover();
  assert.match(await hintNow(), /^NOTHING TO REDO/, "a button that cannot be used says why under the pointer");
  const redoAt = await redoB.boundingBox();
  await page.mouse.click(redoAt.x + redoAt.width / 2, redoAt.y + redoAt.height / 2); // the real pointer: a locator waits for it to be enabled
  assert.match(await saidNow(), /NOTHING TO REDO/, "and when it is pressed");

  // A typed time was read as milliseconds while the display showed seconds: 3 typed over 2.20S gave 3 ms.
  await page.locator('#fx .pm[aria-label^="REVERB DECAY"]').click();
  await page.locator("input.ed").waitFor();
  await page.keyboard.type("3");
  await page.keyboard.press("Enter");
  assert.equal(await state(() => App.P.fx.rsize), 3, "a bare number is read in the unit the value is shown in");

  // Controls with no effect in the present state looked live; a dialog that shaped the sound lit nothing.
  await state(() => App.select(1, 0));
  const lfoRateEl = page.locator('#dv .pm[aria-label="LFO RATE"]');
  assert.ok(await lfoRateEl.evaluate(e => e.classList.contains("idle")), "the LFO is dim while it has no destination");
  await lfoRateEl.hover();
  assert.match(await hintNow(), /^NO EFFECT WHILE DEST IS OFF/);
  await state(() => { App.P.tracks[1].syn.ldest = 2; App.P.rack.strips[1].eq.bands[0].db = 4; App.commit(); App.refresh(); });
  assert.ok(!(await lfoRateEl.evaluate(e => e.classList.contains("idle"))), "and live once it has one");
  const eqLampEl = page.locator('[data-has="eq"]');
  assert.ok(await eqLampEl.evaluate(b => b.classList.contains("has") && /EQ OF 02/.test(b.dataset.note)), "TRACK EQ… is lit while the EQ shapes the track, and says so");
  await state(() => { App.P.rack.strips[1].eq.bands[0].db = 0; App.commit(); App.refresh(); });
  assert.ok(!(await eqLampEl.evaluate(b => b.classList.contains("has"))));

  // Undo while playing restarted the loopFile even for a level change.
  await state(() => { App.P.pats[0].bars = 4; App.select(0, 0); App.commit(); App.refresh(); App.P.tracks[0].vol = 0.5; App.commit(); App.refresh(); document.activeElement.blur(); });
  await page.keyboard.press("Space");
  await page.waitForFunction(() => App.Seq.playing && App.Seq.pos && App.Seq.pos.runStep >= 6);
  await page.keyboard.press("Control+z");
  const stillGoing = await state(() => ({ playing: App.Seq.playing, step: App.Seq.now()?.runStep ?? App.Seq.pos?.runStep, vol: App.P.tracks[0].vol }));
  assert.ok(stillGoing.playing && stillGoing.step >= 6 && stillGoing.vol !== 0.5, "a step that leaves the song's shape alone does not interrupt it: " + JSON.stringify(stillGoing));
  assert.match(await saidNow(), /^UNDONE · /, "and undo says what it took back");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !App.Seq.playing);

  // Esc on CHORDS… or ARRANGE… dropped an unapplied draft without a word.
  await page.getByRole("button", { name: "CHORDS…", exact: true }).click();
  await page.locator("dialog[open]").last().getByRole("combobox", { name: "Harmony for BASS", exact: true }).selectOption("root");
  await page.keyboard.press("Escape");
  assert.match(await stripNow(), /^NOT APPLIED YET/, "the first Esc says what closing would lose");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  assert.equal(await state(() => App.P.harmony.follow[1]), "off");

  // Duplicate put the copy one selection-span later: off the beat for a shortNote note.
  await state(() => { App.P.tracks[0].clips[0] = [{ s: 1, n: 36, l: 1, v: 0.8, p: 1 }]; App.select(0, 0); App.commit(); App.refresh(); });
  const shortNote = await cell(1, 0);
  await page.mouse.click(shortNote.x, shortNote.y);
  await page.keyboard.press("Control+d");
  assert.equal(await kickSteps(), "1,5", "a duplicate lands a whole beat later");

  // With FOLD on, notes outside the scale lost their rows: they could not be selected or deleted.
  await state(() => { const P = App.P, lo = P.tracks[1].lo; P.fold = 1; P.tracks[1].clips[0] = [1, 2, 3].map(k => ({ s: k, n: lo + k, l: 1, v: 0.8, p: 1 })); App.select(1, 0); App.commit(); App.refresh(); });
  await page.keyboard.press("Control+a");
  assert.equal(await state(() => App.Ed.selected().size), 3, "a folded view keeps the rows that hold notes");
  await page.keyboard.press("Delete");
  assert.equal(await state(() => App.P.tracks[1].clips[0].length), 0);
  await state(() => { App.P.fold = 0; App.commit(); App.refresh(); });

  // The slot the song starts from moved when a pattern was inserted before it.
  await state(() => { const P = App.P; P.chain = [0, 1, 2]; P.song = 1; App.commit(); App.refresh(); App.Seq.startAt(2); App.Song.insert(0, 3); });
  assert.deepEqual(await state(() => [App.P.chain.join(""), App.P.chain[App.Seq.start()]]), ["3012", 2], "the start stays on its pattern");
  await state(() => { App.P.chain = []; App.P.song = 0; App.commit(); App.refresh(); App.Seq.startAt(0); });

  // WIRE…: hints repeated the labels, nothing warned when no cable reached OUTPUT, and Ctrl/Cmd Z did nothing inside.
  await state(() => { App.select(1, 0); App.InstrumentLab.open("graph"); });
  const wireDlg = () => page.locator("dialog[open]").last(), cableCount = () => state(() => App.P.tracks[1].syn.graph.cables.length);
  await wireDlg().getByRole("button", { name: "Add module", exact: true }).hover();
  assert.match(await stripNow(), /UNTIL A CABLE JOINS IT/, "a control says what it does, not its own name");
  await wireDlg().locator(".il-cables button").click();
  assert.match(await wireDlg().locator(".il-status").textContent(), /^NOTHING REACHES OUTPUT/);
  assert.match(await page.locator("#dv .inst-overview").textContent(), /^SILENT/, "the console says so too");
  await wireDlg().getByRole("button", { name: "Connect", exact: true }).click();
  assert.deepEqual([await cableCount(), await wireDlg().locator(".il-status").textContent()], [1, ""]);
  await wireDlg().getByRole("button", { name: "Connect", exact: true }).click();
  assert.match(await wireDlg().locator(".il-status").textContent(), /ALREADY THERE/, "a refused cable says why");
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => App.P.tracks[1].syn.graph.cables.length === 0 && document.querySelectorAll("dialog[open]").length === 1);
  assert.match(await stripNow(), /^UNDONE/, "Ctrl/Cmd Z steps back and the editor stays open");
  await wireDlg().locator(".il-board .bt").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Connect to output", exact: true }).click();
  assert.equal(await cableCount(), 1, "a module answers a right-click");
  await close();
  await page.getByRole("button", { name: "GROOVE…", exact: true }).click();
  await page.keyboard.press("Control+z");
  assert.match(await stripNow(), /^UNDO WORKS ON THE CONSOLE/, "a dialog that cannot step back says where undo is");
  // Whether recorded notes snap to the step was set in here and shown nowhere on the console.
  await page.locator("dialog[open]").last().getByRole("combobox", { name: "Live recording timing", exact: true }).selectOption("off");
  await close();
  assert.equal(await page.locator("#top .bt", { hasText: /^REC/ }).first().textContent(), "REC FREE");
  await reset();

  // Audio export always ran on into the tail: there was no file of exactly the loop's length. Export loopFile is that
  // longNote to the frame, with what rings on laid back over the start.
  const loopFile = await state(async () => {
    const P = App.P, T = P.tracks[1]; // the bass patch has nothing random in it, so two renders agree to the sample
    T.clips[0] = [{ s: 0, n: 48, l: 2, v: 0.9, p: 1 }, { s: 12, n: 55, l: 2, v: 0.9, p: 1 }]; T.rev = 0; T.dly = 0.5; App.select(1, 0); App.commit();
    const plain = await App.Seq.bounce(), L = await App.Seq.bounceLoop();
    const file = await new OfflineAudioContext(2, 1, plain.sampleRate).decodeAudioData(await L.blob.arrayBuffer());
    const n = file.length, a = plain.getChannelData(0), b = file.getChannelData(0), k = 10 ** (L.trim / 20);
    let worst = 0, peak = 0, finite = true;
    for (let i = 0; i < n; i++) {
      let want = 0; for (let j = i; j < a.length; j += n) want += a[j];
      worst = Math.max(worst, Math.abs(want * k - b[i])); peak = Math.max(peak, Math.abs(b[i])); finite = finite && Number.isFinite(b[i]);
    }
    return { frames: n, want: Math.round(App.Conductor.time(P, 16) * plain.sampleRate), plain: plain.length, worst, peak, finite };
  });
  assert.ok(loopFile.frames === loopFile.want && loopFile.plain > loopFile.frames && loopFile.finite && loopFile.peak > 0.01 && loopFile.peak <= 1 && loopFile.worst < 1e-3, "a loop file is exactly as long as the loop and holds its own tail: " + JSON.stringify(loopFile));

  // A note could not be stretched past the page in view. Held at the edge, the page turns under it.
  await state(() => { const P = App.P; P.pats[0].bars = 8; P.tracks[1].clips[0] = [{ s: 60, n: P.tracks[1].lo + 6, l: 2, v: 0.8, p: 1 }]; App.select(1, 0); App.commit(); App.refresh(); });
  const longNote = () => state(() => App.P.tracks[1].clips[0].map(n => n.s + "+" + n.l).join(","));
  const noteRow = await state(() => { // the row that holds the note: where the grid answers with it
    const box = document.querySelector("#ed canvas").getBoundingClientRect();
    for (let r = 0; r < 40; r++) { const c = App.Ed.cellAt(60, r); if (c.y > box.bottom) break; document.querySelector("#ed canvas").dispatchEvent(new PointerEvent("pointermove", { clientX: c.x, clientY: c.y, bubbles: true })); if (document.querySelector("#ed .rd").textContent.includes(App.noteName(App.P.tracks[1].lo + 6))) return r; }
    return -1;
  });
  assert.ok(noteRow >= 0, "the note's row is in view");
  const noteTail = await cell(61, noteRow), cellAfter = await cell(62, noteRow), edCanvas = await page.locator("#ed canvas").boundingBox();
  await page.mouse.move(cellAfter.x - (cellAfter.x - noteTail.x) * 0.45, noteTail.y);
  await page.mouse.down();
  await page.mouse.move(edCanvas.x + edCanvas.width - 1, noteTail.y, { steps: 4 });
  assert.equal(await longNote(), "60+4", "the note reaches the end of the page");
  await page.waitForFunction(() => /^5/.test(document.querySelector(".ed-page").textContent), null, { timeout: 4000 });
  const cellOnNext = await cell(72, noteRow);
  await page.mouse.move(cellOnNext.x, cellOnNext.y, { steps: 4 });
  await page.mouse.up();
  assert.equal(await longNote(), "60+13", "and goes on to where it is dropped on the next page");
  await page.keyboard.press("Control+z");
  assert.equal(await longNote(), "60+2", "as one undo step");

  // A pad's row in the editor had no menu, though the pad on the device had one.
  await state(() => App.select(0, 0));
  const padRowAt = await cell(0, 2), edFrame = await page.locator("#ed canvas").boundingBox();
  await page.mouse.click(edFrame.x + 20, padRowAt.y, { button: "right" });
  assert.deepEqual(await state(() => [document.querySelector(".mn").getAttribute("aria-label"), ...[...document.querySelectorAll(".mn .mn-i")].map(b => b.textContent)]), ["Pad 3 CLAP", "Rename", "Load audio…", "Back to init sound", "Swap with padALT-DRAG"]);
  await page.keyboard.press("Escape");


  // ── What a first-session audit of the console found (2026-11-30). ──
  await reset();
  const letter = p => page.locator("#mx .mx-p").nth(p), cellAt = (t, p) => page.locator("#mx .cl").nth(t * 8 + p);
  const undoB = page.getByRole("button", { name: "UNDO", exact: true });

  // A right-click on a pattern letter or a clip, only to see its menu, selected it and switched the loop that played.
  await state(() => { App.P.tracks[0].clips[0] = [0, 4, 8, 12].map(s => ({ s, n: 36, l: 1, v: 0.8, p: 1 })); App.select(0, 0); App.commit(); App.refresh(); });
  await page.keyboard.press("Space");
  await page.waitForFunction(() => App.Seq.playing);
  for (const target of [letter(3), cellAt(5, 6)]) {
    await target.click({ button: "right", position: { x: 20, y: 10 } });
    await page.locator(".mn").waitFor();
    await page.keyboard.press("Escape");
    assert.deepEqual(await state(() => [App.P.sel.t, App.P.sel.p, App.Seq.queued(), App.Seq.pat()]), [0, 0, null, 0], "a look at a menu leaves the selection and the loop alone");
  }

  // Add to song while a pattern looped turned song mode on behind it and restarted the transport on the new slot.
  await letter(1).click({ button: "right", position: { x: 20, y: 10 } });
  await page.locator(".mn").getByRole("menuitem", { name: "Add to song" }).click();
  assert.deepEqual(await state(() => [App.P.chain.join(), App.P.song, App.Seq.playing, App.Seq.pat()]), ["1", 0, true, 0], "the loop plays on");
  assert.match(await saidNow(), /^ADDED B TO SONG · SLOT 01 · PATTERN A KEEPS LOOPING/, "and the line says where the pattern went and what plays");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !App.Seq.playing);
  await state(() => App.Song.remove(0));
  await letter(1).click({ button: "right", position: { x: 20, y: 10 } });
  await page.locator(".mn").getByRole("menuitem", { name: "Add to song" }).click();
  assert.match(await saidNow(), /^ADDED B TO SONG · SLOT 01 · SONG MODE ON · PLAY STARTS AT SLOT 01/, "with nothing playing, the first slot turns song mode on and says so");
  await state(() => App.Song.remove(0));
  assert.match(await saidNow(), /REMOVED FROM THE SONG · THE SONG IS EMPTY/);

  // The TYPE cell said CLICK = CHOOSE, but a click only selected the track: the list opened on a right-click alone.
  await page.locator("#mx .mx-k").nth(5).click();
  assert.deepEqual(await page.locator(".mn .mn-i").allTextContents(), ["Synth", "Drums", "Sampler"]);
  assert.equal(await state(() => App.P.sel.t), 0, "opening the list selects nothing");
  await page.locator(".mn").getByRole("menuitem", { name: "Sampler" }).click();
  assert.deepEqual(await state(() => [App.P.tracks[5].kind, App.P.sel.t]), ["smp", 5], "a choice changes the device and shows it");
  // An edit that changed something said nothing: the type of a track, a clip moved by MOVE, a rename, mute and solo.
  assert.match(await saidNow(), /^TRACK 06 SYNTH IS NOW A SAMPLER · ITS NOTES STAY · LOAD… OR DROP AUDIO TO HEAR IT/, "an empty sampler says how to hear it");
  await undoB.click();
  await state(() => { App.P.tracks[1].clips[0] = [{ s: 0, n: 40, l: 1, v: 0.8, p: 1 }]; App.select(1, 0); App.commit(); App.refresh(); });
  await page.locator("#ed").getByRole("button", { name: "Move one row up" }).click({ modifiers: ["Shift"] });
  assert.match(await saidNow(), /^CLIP 02\/A UP 12 ST · AN OCTAVE/);
  await page.locator("#mx .mx-b.m").nth(1).click();
  assert.match(await saidNow(), /^02 BASS MUTED/);
  await page.locator("#mx .mx-b.m").nth(1).click();
  await page.locator("#mx .mx-b.s").nth(2).click();
  assert.match(await saidNow(), /^03 LEAD SOLO ON · HEARD: 03/);
  await page.locator("#mx .mx-b.s").nth(2).click();
  assert.match(await saidNow(), /^03 LEAD SOLO OFF · EVERY TRACK HEARD/);
  await page.locator("#mx .mx-n").nth(1).dblclick();
  await page.keyboard.type("SUB"); await page.keyboard.press("Enter");
  assert.match(await saidNow(), /^TRACK 02 BASS RENAMED SUB/);
  await page.getByRole("button", { name: "Rename project" }).click();
  await page.keyboard.type("FIRST TRY"); await page.keyboard.press("Enter");
  assert.match(await saidNow(), /^PROJECT RENAMED FIRST TRY/);
  // A launch in LIVE… said nothing either, and the status line is under the launcher: its own strip says it.
  await page.getByRole("button", { name: "LIVE…", exact: true }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Launch track 1 clip A" }).click();
  assert.match(await stripNow(), /^01 DRUMS \/ A LAUNCHED · LIVE HAS THE TRANSPORT/);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !App.Seq.playing && App.P.performance.source === "arrangement");

  // An item that could not be used said NOT AVAILABLE NOW and no reason.
  await state(() => { const P = App.P; P.chain = Array(32).fill(0); P.arrangement.slots = P.chain.map(() => null); App.commit(); App.refresh(); });
  await letter(0).click({ button: "right", position: { x: 20, y: 10 } });
  await page.locator(".mn .mn-i", { hasText: "Add to song" }).hover();
  assert.match(await hintNow(), /^SONG IS FULL · 32 SLOTS/);
  await page.keyboard.press("Escape");
  await state(() => { const P = App.P; P.chain = []; P.arrangement.slots = []; P.song = 0; App.commit(); App.refresh(); });
  await cellAt(2, 4).click({ button: "right" });
  await page.locator(".mn .mn-i", { hasText: "Clear" }).hover();
  assert.match(await hintNow(), /^CLIP 03\/E IS EMPTY/);
  await page.keyboard.press("Escape");

  // Undo after a reset said UNDONE · SONG, and after an import UNDONE · PROJECT NAME: whatever differed first.
  await reset();
  await undoB.click();
  assert.equal(await saidNow(), "UNDONE · RESET");
  await page.getByRole("button", { name: "REDO", exact: true }).click();
  assert.equal(await saidNow(), "REDONE · RESET");
  await state(() => { App.P.tracks[1].clips[0] = [{ s: 0, n: 48, l: 2, v: 0.8, p: 1 }]; App.commit(); });
  const midiBytes = await state(async () => [...new Uint8Array(await App.Seq.midi().arrayBuffer())]);
  await page.getByRole("button", { name: "File", exact: true }).click();
  const midiChooser = page.waitForEvent("filechooser");
  await page.locator(".mn").getByRole("menuitem", { name: /^Import MIDI/ }).click();
  await (await midiChooser).setFiles({ name: "LOOP.mid", mimeType: "audio/midi", buffer: Buffer.from(midiBytes) });
  await page.locator("dialog[open] .confirm-action").click();
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  await undoB.click();
  assert.match(await saidNow(), /^UNDONE · MIDI IMPORT /, "the import is what comes undone");

  // At 1100 × 620 the piano roll shows twelve rows. A clip whose notes lay above them opened empty, and a clip moved
  // up an octave went out of sight: the view was checked against the full 24 rows.
  await page.setViewportSize({ width: 1100, height: 620 });
  await state(() => { const T = App.P.tracks[2]; T.lo = 60; T.clips[1] = [74, 76, 78].map((n, k) => ({ s: k * 4, n, l: 2, v: 0.8, p: 1 })); App.commit(); App.refresh(); });
  await cellAt(2, 1).click();
  const inView = () => state(() => { const T = App.P.tracks[App.P.sel.t], rows = App.Ed.rows(); return T.clips[App.P.sel.p].every(nt => nt.n >= T.lo && nt.n < T.lo + rows); });
  assert.equal(await state(() => App.Ed.rows()), 12, "twelve rows at 1100 × 620");
  assert.ok(await inView(), "a clip opens on its notes");
  await page.locator("#ed").getByRole("button", { name: "Move one row up" }).click({ modifiers: ["Shift"] });
  assert.ok(await inView(), "and they stay in sight when the clip moves up an octave");

  // A six-letter choice and its list mark were wider than a module's cell: at 1100 × 620 the mark was cut off.
  await state(() => { App.P.tracks[2].syn.w2 = 3; App.select(2, 0); App.commit(); App.refresh(); });
  assert.deepEqual(await state(() => {
    const e = [...document.querySelectorAll("#dv .md-g .pm.en")].find(x => /^OSC 2 WAVEFORM/.test(x.getAttribute("aria-label"))), v = e.querySelector(".v"), l = e.querySelector(".l");
    return [v.textContent, v.scrollWidth <= v.clientWidth, parseFloat(getComputedStyle(l, "::after").width) > 0, l.getBoundingClientRect().right <= e.getBoundingClientRect().right];
  }), ["SQUARE", true, true, true], "the value is whole and its mark inside the cell");

  // The confirmation dialogs' strip was cut mid-sentence; five dialogs said nothing of what they are for.
  for (const [width, height] of [[1100, 620], [1600, 900]]) {
    await page.setViewportSize({ width, height });
    await state(() => { App.file("new"); }); // never wait for the opener: a confirmation answers only when it closes
    await page.locator("dialog[open]").waitFor();
    assert.ok(await state(() => {
      const d = document.querySelector("dialog[open]"), s = getComputedStyle(d, "::after"), pen = document.createElement("canvas").getContext("2d"), text = d.querySelector(".dlg-tip").textContent;
      pen.font = s.fontWeight + " " + s.fontSize + " " + s.fontFamily;
      return pen.measureText(text).width + (parseFloat(s.letterSpacing) || 0) * text.length <= d.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) + 1;
    }), "the confirmation's strip is whole at " + width + " × " + height);
    await page.keyboard.press("Escape");
  }
  for (const open of ["App.Rack.mixer()", "App.Phrases.open()", "App.Cycles.open()", "App.Groove.open()", "App.InstrumentLab.open('table',2)"]) {
    await close();
    await state(code => { (0, eval)(code); }, open);
    assert.ok(await state(() => [...[...document.querySelectorAll("dialog[open]")].pop().querySelectorAll(".dlg-tip")].some(n => n.textContent.trim())), open + " says what it is for");
  }
  await close();

  // Four taps on TAP were one undo step only if nothing else was edited within two seconds: a CLICK pressed right after
  // took the tempo with it into its own undo step.
  const tapB = page.getByRole("button", { name: "TAP", exact: true }), bpm0 = await state(() => App.P.bpm);
  for (let i = 0; i < 4; i++) { await tapB.click(); await page.waitForTimeout(250); }
  const tapped = await state(() => App.P.bpm);
  assert.notEqual(tapped, bpm0);
  await page.getByRole("button", { name: "CLICK", exact: true }).click();
  await undoB.click();
  assert.deepEqual(await state(() => [App.P.click, App.P.bpm]), [0, tapped], "undo takes the click back alone");
  await undoB.click();
  assert.equal(await state(() => App.P.bpm), bpm0, "and then the whole run of taps at once");

  // PITCH read the default LEAD an octave low on G4 and D5 now and then: on the decimated copy its first peak was
  // sampled off its top and fell under the bar. Every window of a held, rendered note names the note.
  const octaves = await state(async () => {
    const wrong = {};
    for (const n of [67, 74]) {
      const P = App.newProject(); P.tracks[2].clips[0] = [{ s: 0, n, l: 16, v: 0.8, p: 1 }];
      const { full, cut } = await App.Seq.renderSong({ project: P }), L = full.getChannelData(0), R = full.getChannelData(1), sr = full.sampleRate, f = 440 * 2 ** ((n - 69) / 12);
      wrong[n] = 0;
      for (let t = 0.08; t < 1.8; t += 0.02) {
        const s = cut + Math.round(t * sr), w = new Float32Array(4104);
        for (let i = 0; i < w.length; i++) w[i] = 0.5 * (L[s + i] + R[s + i]);
        const hz = App.Sg.pitch(w, sr);
        if (!hz || Math.abs(1200 * Math.log2(hz / f)) > 50) wrong[n]++;
      }
    }
    return wrong;
  });
  assert.deepEqual(octaves, { 67: 0, 74: 0 }, "the readout names G4 and D5 in every window");
  await reset();

  // ── Install and offline (2026-11-30): the site installs as an app from either face and keeps working offline. ──
  // The track's own menu selected its track when it was opened, as the letters and clips did.
  await state(() => App.select(0, 0));
  await page.locator("#mx .mx-n").nth(4).click({ button: "right" });
  await page.locator(".mn").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await state(() => App.P.sel.t), 0, "a look at a track's menu selects nothing");
  await page.locator("#mx .mx-n").nth(4).click({ button: "right" });
  await page.locator(".mn").getByRole("menuitem", { name: "Patch…" }).click();
  assert.equal(await state(() => App.P.sel.t), 4, "Patch… works on the track whose menu it is");
  await close();
  await state(() => App.select(0, 0));

  // Each face is an app: installed from the console it is MUSICLAB, from the band Pocket Band, each with its manifest,
  // its icons in the stated sizes and its home screen name. The page's head follows the face.
  const manifestOf = () => state(async () => {
    const head = s => document.head.querySelector(s), link = head("link[rel=manifest]"), url = new URL(link.getAttribute("href"), location.href);
    const m = await (await fetch(url, { cache: "no-store" })).json();
    const size = src => new Promise(done => { const i = new Image(); i.onload = () => done(i.naturalWidth + "x" + i.naturalHeight); i.onerror = () => done("broken"); i.src = new URL(src, url).href; });
    const icons = await Promise.all(m.icons.map(async i => [i.sizes, i.type, await size(i.src)]));
    return { name: m.name, start: new URL(m.start_url, url).search, display: m.display, orientation: m.orientation, colour: m.theme_color, icons,
      touch: await size(head("link[rel=apple-touch-icon]").href), title: head("meta[name=apple-mobile-web-app-title]").content, theme: head("meta[name=theme-color]").content };
  });
  const pngs = [["192x192", "image/png", "192x192"], ["512x512", "image/png", "512x512"]];
  assert.deepEqual(await manifestOf(), { name: "MUSICLAB", start: "", display: "standalone", orientation: "landscape", colour: "#020403", icons: pngs, touch: "180x180", title: "MUSICLAB", theme: "#020403" });
  await state(() => App.Kids.enter());
  await page.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
  assert.deepEqual(await manifestOf(), { name: "Pocket Band", start: "?kids", display: "standalone", orientation: "landscape", colour: "#ead3ae", icons: pngs, touch: "180x180", title: "Pocket Band", theme: "#ead3ae" });
  await state(() => App.Kids.leave());
  assert.equal(await state(() => document.head.querySelector("link[rel=manifest]").getAttribute("href")), "./manifest.webmanifest", "the console's manifest comes back with the console");
  assert.equal(await state(async () => navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).length : 0), 0, "without ?sw on http no worker is registered");

  // With the worker (opted in by ?sw), the band and the console start again offline, and each plays. Chromium only:
  // Playwright routes and watches a worker's own requests there alone, and the deploy below is made by routing.
  const appContext = page.context().browser().browserType().name() === "chromium" ? await page.context().browser().newContext({ viewport: { width: 1180, height: 820 } }) : null;
  if (appContext) {
    const app = await appContext.newPage();
    const base = new URL(page.url()); base.hash = "";
    const heard = () => app.evaluate(async () => { let peak = 0; const a = App.E.anL, b = new Float32Array(a.fftSize); for (let k = 0; k < 40; k++) { a.getFloatTimeDomainData(b); for (const x of b) peak = Math.max(peak, Math.abs(x)); await new Promise(r => setTimeout(r, 25)); } return peak; });
    try {
      base.search = "?kids&sw";
      await app.goto(base.href);
      await app.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell") && navigator.serviceWorker.controller && App.KidsWorld.loaded(0), null, { timeout: 30000 });
      await appContext.setOffline(true);
      await app.reload();
      await app.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"), null, { timeout: 20000 });
      await app.locator('#kids-root [data-k="track"][data-index="4"]').click();
      await app.locator('#kids-root .kv-row-pad[data-row="0"]').first().click();
      assert.ok(await heard() > 0.005, "offline, the band starts and its cow is heard");
      await app.evaluate(() => App.Kids.leave());
      await app.reload();
      await app.waitForSelector("#ed canvas");
      const key = await app.evaluate(() => App.Ed.cellAt(0, 0));
      await app.mouse.click(key.x, key.y);
      assert.ok(await heard() > 0.005, "and so does the console, with the note drawn on its grid");
      // A deploy seen online: the page comes from the network, and a file with a new stamp is fetched, not taken from
      // the cache; the stamp it replaced leaves the cache.
      await appContext.setOffline(false);
      const html = await app.evaluate(() => fetch("./", { cache: "no-store" }).then(r => r.text()));
      const old = html.match(/\.\/js\/finder\.js\?v=([0-9a-f]+)/)[1], fetched = [];
      const deployed = html.replace(/finder\.js\?v=[0-9a-f]+/, "finder.js?v=feedbeef00").replace("<title>MUSICLAB</title>", '<title>MUSICLAB</title><meta name="deploy" content="new" />');
      await appContext.route(url => { const u = new URL(url); return u.origin === base.origin && (u.pathname === base.pathname || u.pathname === base.pathname + "index.html"); }, route => route.fulfill({ body: deployed, contentType: "text/html" }));
      await appContext.route(/finder\.js\?v=feedbeef00/, route => { fetched.push(!!route.request().serviceWorker()); return route.fallback(); });
      await app.reload();
      await app.waitForSelector("#ed canvas");
      assert.equal(await app.evaluate(() => document.querySelector("meta[name=deploy]")?.content), "new", "online, the page is the network's");
      assert.ok(fetched.length > 0, "the new stamp was fetched");
      let swapped = false; // the worker restocks after the page has been answered: polled, as a promise is not a condition
      for (let i = 0; i < 50 && !swapped; i++) {
        swapped = await app.evaluate(async old => {
          const name = (await caches.keys()).find(k => k.startsWith("musiclab-site-")), keys = (await (await caches.open(name)).keys()).map(k => k.url);
          return keys.some(k => k.includes("finder.js?v=feedbeef00")) && !keys.some(k => k.includes("finder.js?v=" + old));
        }, old);
        if (!swapped) await app.waitForTimeout(100);
      }
      assert.ok(swapped, "the cache keeps the new stamp and lets the one it replaced go");
    } finally { await appContext.close(); }
  }

  // ── A third walk through the console as a newcomer (2026-11-30). ──
  await reset();
  const pressAt = async loc => { const b = await loc.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }; // the real pointer: a locator waits for an enabled control
  // About thirty controls in fifteen dialogs said only NOT AVAILABLE NOW when out of use, and two fields were natively
  // disabled, dead to the pointer. Each now says why, under the pointer and on a press (console-rules holds every dialog).
  await state(() => App.Song.open());
  let dlg = page.locator("dialog[open]").last();
  await dlg.getByRole("button", { name: "Earlier", exact: true }).hover();
  assert.match(await stripNow(), /^THE SONG IS EMPTY · INSERT A PATTERN FIRST/, "a button out of use says why under the pointer");
  await pressAt(dlg.getByRole("button", { name: "Apply arrangement", exact: true }));
  assert.match(await stripNow(), /^NOTHING CHANGED YET/, "and in the strip when it is pressed, the status line being under the dialog");
  await close();
  await state(() => App.Patches.open());
  await page.locator("dialog[open]").getByRole("button", { name: "Save current sound", exact: true }).hover();
  assert.match(await stripNow(), /^TYPE A NAME FOR THE SOUND FIRST/);
  await close();
  await state(() => App.SignalBench.open());
  const frequency = page.locator("dialog[open]").getByLabel("Test frequency");
  assert.deepEqual(await frequency.evaluate(e => [e.disabled, e.getAttribute("aria-disabled")]), [false, "true"], "held out of use, not dead to the pointer");
  await frequency.hover();
  assert.match(await stripNow(), /^THE SWEEP RUNS 20 HZ TO 20 KHZ/);
  await close();
  await state(() => App.Harmony.open());
  await page.locator("dialog[open]").getByLabel("Harmony for DRUMS").hover();
  assert.match(await stripNow(), /^DRUMS PLAY PADS, NOT PITCHES/);
  await close();

  // SONG, CLICK and FIND's two switches changed what plays without a word.
  await page.getByRole("button", { name: "CLICK", exact: true }).click();
  assert.equal(await saidNow(), "CLICK ON · NOT RECORDED");
  await page.getByRole("button", { name: "CLICK", exact: true }).click();
  assert.equal(await saidNow(), "CLICK OFF");
  await page.mouse.move(5, 5);
  for (const [query, line] of [["metronome", "CLICK ON · NOT RECORDED"], ["record notes", "REC ARMED · PRESS PLAY, THEN PLAY THE KEYS"]]) {
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill(query);
    await page.keyboard.press("Enter");
    assert.equal(await saidNow(), line, "FIND's " + query + " goes through the button and says what it did");
  }
  assert.deepEqual(await state(() => [App.P.click, App.recArm]), [1, true]);
  await page.getByRole("button", { name: "CLICK", exact: true }).click();
  // A song slot's Start here did nothing while SONG was off: it turns song mode on and says where PLAY starts.
  await state(() => { const P = App.P; P.tracks[0].clips[0] = [0, 4, 8, 12].map(s => ({ s, n: 36, l: 1, v: 0.8, p: 1 })); P.tracks[1].clips[1] = [{ s: 0, n: 40, l: 2, v: 0.8, p: 1 }]; App.commit(); App.refresh(); App.Song.insert(0, 0); App.Song.insert(1, 1); });
  const songB = page.locator("#mx .bt.tog", { hasText: "SONG" });
  await songB.click();
  assert.equal(await saidNow(), "SONG MODE OFF · PATTERN A LOOPS");
  await page.locator("#mx .sl").nth(1).click({ button: "right" });
  await page.locator(".mn").getByRole("menuitem", { name: "Start here" }).click();
  assert.equal(await saidNow(), "SONG MODE ON · PLAY STARTS AT SLOT 02 (B)");
  assert.deepEqual(await state(() => [App.P.song, App.Seq.start()]), [1, 1]);
  await songB.click();
  // Stopping a recording left "RECORDING INTO PATTERN …" on the line: the take is reported, or that nothing came of it.
  await state(() => App.select(2, 2));
  await page.keyboard.press("Space");
  await page.waitForFunction(() => App.Seq.playing && App.Seq.now(App.P.sel.t)); // keys count once the playhead has a place
  for (const k of ["a", "d", "g"]) { await page.keyboard.down(k); await page.waitForTimeout(150); await page.keyboard.up(k); await page.waitForTimeout(120); }
  await page.keyboard.press("Space");
  assert.equal(await saidNow(), "RECORDED 3 NOTES INTO 03/C · UNDO REVERTS");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => App.Seq.playing);
  await page.keyboard.press("Space");
  assert.equal(await saidNow(), "NOTHING RECORDED · REC STAYS ARMED");
  await page.locator("#top .bt.rec", { hasText: /^REC/ }).click();

  // Undo of an edit on several tracks named only the first: UNDONE · NOTES 01/A after clearing all of pattern A.
  await state(() => { const P = App.P; P.tracks[2].clips[0] = [{ s: 2, n: 72, l: 2, v: 0.8, p: 1 }]; P.tracks[1].clips[0] = [{ s: 0, n: 40, l: 2, v: 0.8, p: 1 }]; App.commit(); App.refresh(); });
  await page.locator("#mx .mx-p").nth(0).click({ button: "right", position: { x: 20, y: 10 } });
  await page.locator(".mn").getByRole("menuitem", { name: "Clear all tracks" }).click();
  await page.getByRole("button", { name: "UNDO", exact: true }).click();
  assert.equal(await saidNow(), "UNDONE · NOTES OF PATTERN A · 3 TRACKS");
  {
    const a = await page.locator("#mx .mx-p").nth(0).boundingBox(), e = await page.locator("#mx .mx-p").nth(4).boundingBox();
    await page.mouse.move(a.x + 14, a.y + a.height / 2); await page.mouse.down();
    await page.mouse.move(a.x + 30, a.y + 20, { steps: 3 }); await page.mouse.move(e.x + 14, e.y + e.height / 2, { steps: 8 }); await page.mouse.up();
  }
  assert.match(await saidNow(), /^PATTERN A COPIED TO E/);
  await page.getByRole("button", { name: "UNDO", exact: true }).click();
  assert.equal(await saidNow(), "UNDONE · NOTES OF PATTERN E · 3 TRACKS");

  // FIND "transpose" or "octave" did not reach the MOVE arrows, which transpose a clip (Shift: an octave).
  for (const query of ["transpose", "octave"]) {
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "Search commands" }).fill(query);
    await page.getByRole("option", { name: /Transpose \/ move/ }).click();
    assert.equal(await state(() => document.activeElement?.getAttribute("aria-label")), "Move one row up", query + " leads to MOVE");
  }
  await reset();

  // ── A fourth walk through the console as a newcomer (2026-11-30). ──
  await reset();
  // Shift+Up with nothing selected took the editor to another track without a word, and Ctrl/Cmd A then Delete emptied
  // the drums unseen. Shift+Up/Down now moves the clip in view an octave, as MOVE does; Up/Down say the track they take.
  await state(() => { const P = App.P; P.tracks[0].clips[0] = [0, 4, 8, 12].map(s => ({ s, n: 36, l: 1, v: 0.9, p: 1 })); P.tracks[1].clips[0] = [{ s: 0, n: 40, l: 2, v: 0.8, p: 1 }, { s: 4, n: 43, l: 2, v: 0.8, p: 1 }]; App.select(1, 0); App.commit(); App.refresh(); });
  await page.mouse.move(800, 20);
  await page.keyboard.press("Shift+ArrowUp");
  assert.deepEqual(await state(() => [document.querySelector("#ed .ti").textContent, App.P.tracks[1].clips[0].map(n => n.n).join(",")]), ["02 BASS / A", "52,55"], "the clip in view moved an octave and the editor stayed on it");
  assert.equal(await saidNow(), "CLIP 02/A UP 12 ST · AN OCTAVE · UNDO REVERTS");
  await page.keyboard.press("ArrowUp");
  assert.equal(await saidNow(), "TRACK 01 DRUMS · EDITING 01/A", "a track taken by the arrows is said");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  assert.equal(await saidNow(), "4 NOTES DELETED FROM 01/A · UNDO REVERTS", "and so is what Delete took");
  await page.keyboard.press("Control+z");
  // FIND kept itself open on the first Escape while text was typed (the field only emptied itself).
  await page.keyboard.press("Control+k");
  await page.keyboard.type("reverb");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("dialog.find-dialog[open]").count(), 0, "the first Escape closes the map");
  // LIVE… showed "01 / C" with nothing to say what it was: the clip the loop field sets.
  await state(() => App.Live.open());
  assert.ok(await state(() => [...document.querySelectorAll("dialog[open] .pf-field")].some(f => /^loop of\s*\d\d\/[A-H]$/i.test(f.textContent.trim()))), "the loop's clip has a caption");
  await close();

  // Each track's own sound is its reset: BASS's cutoff is 600. A new project showed a dozen of BASS's values bright,
  // right-click took them to the blank synth's, and Reset device turned BASS into a plain saw still named BASS.
  await state(() => App.select(1, 0));
  assert.deepEqual(await state(() => [...document.querySelectorAll("#dv .pm:not(.df)")].filter(e => e.getClientRects().length).map(e => e.getAttribute("aria-label"))), [], "a new BASS shows nothing changed");
  const cutoff = page.locator("#dv .pm[aria-label='FILTER CUTOFF']");
  await cutoff.hover();
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(30); }
  await page.waitForFunction(() => App.P.tracks[1].syn.cut !== 600 && !document.querySelector("#dv .pm[aria-label='FILTER CUTOFF']").classList.contains("df"));
  await cutoff.click({ button: "right" });
  assert.deepEqual(await state(() => [App.P.tracks[1].syn.cut, document.querySelector("#dv .pm[aria-label='FILTER CUTOFF']").classList.contains("df")]), [600, true], "right-click goes back to the track's own cutoff");
  await page.locator("#mx .mx-n").nth(1).click({ button: "right" });
  await page.locator(".mn").getByRole("menuitem", { name: "Blank synth" }).click();
  assert.ok(await state(() => JSON.stringify(App.P.tracks[1].syn) === JSON.stringify(App.defs(App.DEF.syn))), "the blank synth is the second way back");
  assert.equal(await saidNow(), "BASS IS A BLANK SYNTH · UNDO REVERTS");
  await page.locator("#mx .mx-n").nth(1).click({ button: "right" });
  await page.locator(".mn").getByRole("menuitem", { name: "Back to BASS patch" }).click();
  assert.deepEqual(await state(() => [App.P.tracks[1].syn.cut, App.P.tracks[1].syn.sub]), [600, 0.25], "the track's own patch the first");
  assert.equal(await saidNow(), "BASS IS BACK TO THE BASS PATCH · UNDO REVERTS");

  // Copy and paste: notes copied from one clip land in the clip in view at the step under the pointer, on any track or
  // pattern, as one undo step; pitches stay, and a note outside a kit's pads is counted.
  await state(() => App.select(0, 0));
  await page.mouse.move(800, 20);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+c");
  assert.equal(await saidNow(), "4 NOTES COPIED FROM 01/A · CTRL/CMD V PASTES AT THE STEP UNDER THE POINTER");
  await state(() => App.select(2, 1));
  { const at = await cell(4, 5); await page.mouse.move(at.x, at.y); }
  await page.keyboard.press("Control+v");
  assert.equal(await saidNow(), "4 NOTES PASTED INTO 03/B AT 1.2.1 · PATTERN B IS NOW 2 BARS · UNDO REVERTS");
  assert.equal(await state(() => App.P.tracks[2].clips[1].map(n => n.s + ":" + n.n).join(" ")), "4:36 8:36 12:36 16:36", "the drum's pitches kept on the lead");
  await page.mouse.move(800, 20);
  await page.keyboard.press("Control+z");
  assert.deepEqual([await saidNow(), await state(() => App.P.tracks[2].clips[1].length)], ["UNDONE · NOTES 03/B · LENGTH OF PATTERN B", 0], "one undo step, named after the notes");
  await state(() => { App.P.tracks[2].clips[0] = [{ s: 0, n: 72, l: 1, v: 0.8, p: 1 }, { s: 2, n: 38, l: 1, v: 0.8, p: 1 }]; App.select(2, 0); App.commit(); App.refresh(); });
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+c");
  await state(() => App.select(0, 2));
  await page.keyboard.press("Control+v");
  assert.equal(await saidNow(), "2 NOTES PASTED INTO 01/C AT 1.1.1 · 1 OUTSIDE THE KIT'S 8 PADS, SILENT · UNDO REVERTS");

  // TAPE did not say it was rolling, and its tip's "STOP = TAKE" read as the transport's stop, which does not end it.
  await page.getByRole("button", { name: "TAPE", exact: true }).click();
  await page.waitForFunction(() => !!App.taping);
  assert.match(await saidNow(), /^TAPE ROLLING · TAPE AGAIN STOPS AND KEEPS IT/);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => App.Seq.playing);
  await page.keyboard.press("Space");
  assert.equal(await saidNow(), "TAPE STILL ROLLING · TAPE AGAIN STOPS AND KEEPS IT", "a stop of the transport says the tape goes on");
  await page.locator("#top .bt.rec", { hasText: "TAPE" }).click();
  await page.waitForFunction(() => !App.taping && App.take);
  // A WAV ran on for seconds of near silence after the music: the tail below about -90 dBFS goes, the loop stays exact.
  const tail = await state(async () => {
    const P = App.P; P.tracks.forEach(t => { t.clips = t.clips.map(() => []); }); P.tracks[0].clips[0] = [{ s: 0, n: 36, l: 1, v: 0.9, p: 1 }]; P.chain = []; P.song = 0; App.select(0, 0); App.commit();
    const music = App.Conductor.time(P, App.Seq.projectSteps(P)), { full, cut } = await App.Seq.renderSong(), wav = await App.Seq.bounceWav(), loop = await App.Seq.bounceLoop();
    const file = await new OfflineAudioContext(2, 1, wav.sampleRate).decodeAudioData(await wav.blob.arrayBuffer()), end = file.getChannelData(0).subarray(file.length - 64);
    return { music, file: file.duration, rendered: (full.length - cut) / full.sampleRate, last: Math.max(...end.map(Math.abs)), loop: loop.frames, exact: Math.round(music * loop.sampleRate) };
  });
  assert.ok(tail.rendered - tail.file > 1 && tail.file >= tail.music && tail.file < tail.music + 0.5 && tail.last < 1e-4, "the file ends where the sound does: " + JSON.stringify(tail));
  assert.equal(tail.loop, tail.exact, "and the loop file stays exactly as long as the music");
  await reset();

  // Reported from use: reloading into the kids' face showed the console's green for a moment before the kids' paper.
  // The paper goes down before the first frame now: when the page's own scripts have run, the console is still hidden.
  const reload = await page.context().browser().newPage({ viewport: { width: 1100, height: 620 } });
  await reload.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
    window.firstLook = { app: getComputedStyle(document.getElementById("app")).display, paper: getComputedStyle(document.body).backgroundColor, kids: !document.getElementById("kids-root").hidden };
  }));
  const kidsUrl = new URL(page.url()); kidsUrl.search = "?kids";
  await reload.goto(kidsUrl.href);
  await reload.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
  assert.deepEqual(await reload.evaluate(() => window.firstLook), { app: "none", paper: "rgb(234, 211, 174)", kids: false }, "before the kids' face is up, the console is not shown");
  await reload.evaluate(() => App.Kids.leave());
  assert.deepEqual(await reload.evaluate(() => [document.documentElement.classList.contains("face-kids"), getComputedStyle(document.getElementById("app")).display]), [false, "grid"], "and it comes back when the console does");
  await reload.close();

  // A walk through the kids' face as a child found: a slow tap on an empty beat made an accented note, a new song threw
  // away work that was never saved, and the effect's place read "Jen dílek a".
  const kidsPage = await page.context().browser().newPage({ viewport: { width: 1366, height: 768 } });
  try {
    const kidsAt = new URL(page.url()); kidsAt.search = "?kids";
    await kidsPage.goto(kidsAt.href);
    await kidsPage.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    const slow = await kidsPage.locator('#kids-root [data-k="note"][data-row="0"][data-col="0"]').boundingBox();
    await kidsPage.mouse.move(slow.x + slow.width / 2, slow.y + slow.height / 2); await kidsPage.mouse.down(); await kidsPage.waitForTimeout(650); await kidsPage.mouse.up();
    assert.deepEqual(await kidsPage.evaluate(() => App.KidsMusic.grid(App.P, App.KidsMusic.part(App.P), 0)[0][0]), 1, "a slow tap places a plain note");
    assert.equal(await kidsPage.evaluate(() => App.KidsStore.slot), -1);
    await kidsPage.locator('#kids-root [data-k="shelf"]').click();
    await kidsPage.locator('#kids-root [data-k="new"]').click();
    const kept = await kidsPage.evaluate(() => App.KidsStore.slots().findIndex(Boolean));
    assert.ok(kept >= 0 && await kidsPage.evaluate(i => App.KidsMusic.grid(App.KidsStore.read(i), App.KidsMusic.part(App.KidsStore.read(i)), 0)[0][0] === 1, kept), "the unsaved song went onto the shelf before the new one replaced it");
    await kidsPage.evaluate(() => { App.KidsStore.remove(App.KidsStore.slots().findIndex(Boolean), App.KidsStore.slots().find(Boolean)); });
    // (The effect room no longer has a place to choose: it acts on the whole band and says so.)
    assert.equal(await kidsPage.locator("#kids-inline-sound .ks-target-name").innerText(), "Celá kapela");
  } finally { await kidsPage.close(); }

  // Reported from use: some kids' sounds were off. They were replaced, but a browser that had played the old ones kept
  // them for ever. A kept copy of a bundled sound now stands only until the sound's version changes; offline it stays.
  const sounds = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    const soundPage = await sounds.newPage();
    await soundPage.goto(page.url());
    await soundPage.waitForFunction(() => window.App?.KidsWorld && App.P);
    const id = "mlband01cow", stale = await soundPage.evaluate(async (id) => {
      // An old copy, as an earlier build left it: a different sound, no version.
      const old = new AudioBuffer({ length: 2400, sampleRate: 24000 }); old.getChannelData(0).fill(0.25, 0, 1200);
      const blob = App.wav(old, 0);
      await App.restoreSample("mlband01dog"); // the app has opened and laid out its store before the old copy goes in
      // A browser profile that keeps nothing (WebKit's ephemeral one, like a private Safari window) cannot store audio
      // there at all; the app then fetches each sound every time and there is no old copy to replace.
      return new Promise((ok) => { const r = indexedDB.open("musiclab3", 1);
        r.onsuccess = () => { const t = r.result.transaction("smp", "readwrite"), q = t.objectStore("smp").put({ id, name: "Cow", blob }); t.oncomplete = () => ok(blob.size); q.onerror = () => ok(0); }; r.onerror = () => ok(0); });
    }, id);
    if (stale) {
    await soundPage.reload(); await soundPage.waitForFunction(() => window.App?.KidsWorld && App.P);
    const fresh = await soundPage.evaluate(async (id) => { await App.restoreSample(id); return App.samples.get(id).buffer.duration; }, id);
    assert.ok(fresh > 0.5, "the replaced cow is fetched over the old copy: " + fresh);
    // Without a connection, an older kept copy still plays rather than nothing.
    await soundPage.evaluate(async (id) => {
      const old = new AudioBuffer({ length: 2400, sampleRate: 24000 }); old.getChannelData(0).fill(0.25, 0, 1200);
      await new Promise((ok, no) => { const r = indexedDB.open("musiclab3", 1);
        r.onsuccess = () => { const t = r.result.transaction("smp", "readwrite"); t.objectStore("smp").put({ id, name: "Cow", blob: App.wav(old, 0) }); t.oncomplete = ok; t.onerror = no; }; r.onerror = no; });
      App.samples.delete(id);
    }, id);
    await soundPage.route("**/audio/kids/cow.flac*", r => r.abort("internetdisconnected")); // the file cannot be fetched
    assert.equal(await soundPage.evaluate(async (id) => { await App.restoreSample(id); return +App.samples.get(id)?.buffer.duration.toFixed(2); }, id), 0.1, "offline, the kept copy plays");
    }
  } finally { await sounds.close(); }

  // Reported from use: the kids' face had no master volume. Hlasitost sets how loud the band plays, at most the level
  // set for children's ears; the browser keeps it across a reload and a new song, and Zpět does not take it back.
  const loudPage = await page.context().browser().newPage({ viewport: { width: 1100, height: 620 } });
  try {
    const at = new URL(page.url()); at.search = "?kids";
    await loudPage.goto(at.href);
    await loudPage.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    await loudPage.mouse.click(5, 5);
    const slider = loudPage.locator('#kids-root [data-k="volume"]');
    const box = await slider.boundingBox();
    await loudPage.mouse.click(box.x + box.width * 0.18, box.y + box.height / 2); // the quiet end
    // The output level is set on the audio clock; WebKit reports it once the audio thread has taken it.
    await loudPage.waitForFunction(() => Math.abs(App.E.out.gain.value - App.P.fx.vol ** 2) < 1e-3 && App.P.fx.vol < App.KidsMusic.masterMax, null, { timeout: 3000 });
    const quiet = await loudPage.evaluate(() => ({ step: +document.querySelector('[data-k="volume"]').value, vol: App.P.fx.vol, gain: App.E.out.gain.value, max: App.KidsMusic.masterMax }));
    assert.ok(quiet.step <= 1 && quiet.vol < quiet.max * 0.6 && Math.abs(quiet.gain - quiet.vol ** 2) < 1e-3, JSON.stringify(quiet));
    await loudPage.locator('#kids-root [data-k="note"][data-row="0"][data-col="0"]').click();
    await loudPage.keyboard.press("Control+z");
    assert.equal(await loudPage.evaluate(() => App.P.fx.vol), quiet.vol, "Zpět takes back the note, not the volume");
    await loudPage.reload(); await loudPage.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    assert.equal(await loudPage.evaluate(() => App.P.fx.vol), quiet.vol, "the volume survives a reload");
    await loudPage.evaluate(() => App.Kids.dispatch("new"));
    assert.equal(await loudPage.evaluate(() => App.P.fx.vol), quiet.vol, "and a new song");
    await loudPage.evaluate(() => App.Kids.dispatch("volume", 4));
    assert.equal(await loudPage.evaluate(() => App.P.fx.vol), await loudPage.evaluate(() => App.KidsMusic.masterMax), "the loudest step is the ceiling for children's ears");
  } finally { await loudPage.close(); }

  // Reported from use: a recorded voice played only its first few hundred milliseconds, however long it was. Each note
  // was one sixteenth and the voice plays only while its note lasts. A recorded voice now sings each note until its
  // next one, round to the first again, and its notes are plain or accented.
  const voicePage = await page.context().browser().newPage({ viewport: { width: 1100, height: 620 } });
  try {
    const at = new URL(page.url()); at.search = "?kids";
    await voicePage.goto(at.href);
    await voicePage.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    const sung = await voicePage.evaluate(async () => {
      const sr = 24000, buf = new AudioBuffer({ length: sr * 2, sampleRate: sr }), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = .4 * Math.sin(2 * Math.PI * 220 * i / sr);
      const P = App.P, M = App.KidsMusic; P.tracks[6].smp.id = await App.storeBuffer("MY VOICE", buf); M.costume(P, 3, 0);
      App.Kids.dispatch("track", 3); App.Kids.dispatch("stamp", 2, 0); App.Kids.dispatch("stamp", 3, 4); App.Kids.dispatch("expression", 3, 4);
      const lengths = P.tracks[6].clips[0].map(n => n.s + ":" + n.l).join(" "), grid = M.grid(P, 3, 0)[3][4];
      const { full, cut } = await App.Seq.renderSong({ project: App.sanitize(P), stems: [{ type: "track", index: 6 }] });
      const x = full.getChannelData(0), win = Math.round(full.sampleRate * .02); let silent = 0, windows = 0;
      for (let i = cut + win; i + win < cut + Math.round(full.sampleRate * 2.3); i += win) { let m = 0; for (let k = i; k < i + win; k++) m = Math.max(m, Math.abs(x[k])); windows++; if (m < .01) silent++; }
      return { lengths, grid, silent, windows };
    });
    assert.deepEqual([sung.lengths, sung.grid, sung.silent], ["0:8 8:8", 2, 0], "each note sings to the next, an accent stays an accent, and the voice never falls silent between them: " + JSON.stringify(sung));
  } finally { await voicePage.close(); }

  // A walk through the whole site found: the kids' face showed nothing but dots until all 48 of its sounds had come
  // (2.5 MB, ten seconds on a slow connection), its address became ?kids= and its tab read MUSICLAB, and its screens
  // went on drawing silence thirty times a second. The desk now opens on the sounds the song needs, the others follow
  // with their cards marked; the address and the tab read as they should; still screens rest until something sounds.
  const firstVisit = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    const p = await firstVisit.newPage(), held = [];
    let released = false; // the space sounds wait until released; any asked for after that go straight through
    // fallback, not continue: a request held here goes on to whatever serves the page (a test runner may route it).
    await p.route(/audio\/kids\/(laser|ufo|robot|rocket|star|radar)\.flac/, r => released ? r.fallback() : held.push(r));
    const at = new URL(page.url()); at.search = "?kids";
    await p.goto(at.href);
    await p.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    const card = i => p.locator('#kids-root [data-k="track"][data-index="' + i + '"]');
    assert.deepEqual([await card(11).evaluate(b => b.classList.contains("arriving")), await card(4).evaluate(b => b.classList.contains("arriving"))], [true, false], "the desk is up on the farm while the space sounds are on their way, and their card says so");
    assert.deepEqual([new URL(p.url()).search, await p.title()], ["?kids", "Pocket Band"], "the address reads ?kids and the tab names the band");
    await card(11).click(); // a child picks the space collection before it has come
    released = true; for (const r of held.splice(0)) await r.fallback();
    // Decoding 48 sounds takes WebKit about five seconds on a busy machine, even from this one.
    await p.waitForFunction(() => !document.querySelector("#kids-root .kv-musician.arriving") && App.samples.has("mlband01laser"), null, { timeout: 20000 });
    await p.evaluate(() => { App.P.name = "RAKETA"; App.commit(); App.Kids.dispatch("track", 11); });
    assert.equal(await p.title(), "RAKETA · Pocket Band", "a named song names the tab");
    // A song link pasted into a tab that already shows the band changes only what follows #, and nothing opened.
    const code = await p.evaluate(() => { const P = App.sanitize(App.P); P.name = "Z ODKAZU"; return App.KidsLink.encode(P); });
    await p.evaluate(c => { location.hash = "#s" + c; }, code);
    await p.waitForFunction(() => App.P.name === "Z ODKAZU" && !location.hash, null, { timeout: 5000 });
    // Stopped and silent, the screens are drawn some ninety times after anything changes, three seconds where the frames
    // are quick, and then rest: more than a second of frames goes by without a stroke.
    await p.locator('#kids-root [data-k="scopes"]').click();
    const draws = await p.evaluate(async () => {
      let n = 0; const fill = CanvasRenderingContext2D.prototype.fillRect;
      CanvasRenderingContext2D.prototype.fillRect = function (...a) { n++; return fill.apply(this, a); };
      let drawn = 0, calm = 0, since = performance.now(), last = 0;
      while ((calm < 40 || performance.now() - since < 1200) && drawn < 130) {
        await new Promise(r => requestAnimationFrame(r));
        if (n === last) calm++; else { drawn++; calm = 0; since = performance.now(); last = n; }
      }
      CanvasRenderingContext2D.prototype.fillRect = fill;
      return { drawn, calm };
    });
    assert.ok(draws.drawn > 10 && draws.drawn < 130 && draws.calm >= 40, "the screens settle, then rest: " + JSON.stringify(draws));
    // Every sound of every collection in one piece put 52 on stage in four rows: they piled up at the front, half of
    // them under another's middle, where a tap reached the wrong one. A large crowd stands in more rows now.
    await p.keyboard.press("Escape");
    await p.evaluate(() => { for (let part = 0; part < 12; part++) { App.Kids.dispatch("track", part); for (let row = 0; row < 6; row++) App.Kids.dispatch("note", row, (row + part) % 8); } });
    await p.locator('#kids-root [data-k="stage"]').click();
    const crowd = await p.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      const m = [...document.querySelectorAll(".kv-member")], floor = document.querySelector(".kv-stage-floor").getBoundingClientRect();
      const hidden = m.filter(x => { const r = x.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !hit || !x.contains(hit); }).length;
      const outside = m.filter(x => { const r = x.getBoundingClientRect(); return r.left < floor.left - 2 || r.right > floor.right + 2 || r.bottom > floor.bottom + 2; }).length;
      return [m.length, hidden, outside];
    });
    assert.deepEqual(crowd, [52, 0, 0], "everyone on a full stage can be tapped and stands on it");
    await p.locator('#kids-root [data-k="stage"]').click();
    await p.evaluate(() => App.Kids.leave());
    assert.deepEqual([new URL(p.url()).search, await p.title()], ["", "MUSICLAB"], "the console takes its own address and name back");
  } finally { await firstVisit.close(); }

  // An audit of how Pocket Band keeps, moves and records songs found: a song link with a full stop or a bracket after
  // it, as a message leaves it, hung on the waiting dots for ever; a cut link said only "Akce se nepovedla" and stayed
  // in the address to fail again; and a link pasted into a chat previewed as the adult console. The code is read up to
  // its last base64url letter, a page that will not show the band lets the console show, a broken link says so and
  // leaves the address, and the page carries the band's preview.
  const songLinks = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    const p = await songLinks.newPage(), at = new URL(page.url()); at.search = "?kids"; at.hash = "";
    await p.goto(at.href);
    await p.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    const link = await p.evaluate(async () => {
      const d = App.Kids.dispatch; d("track", 0); d("stamp", 3, 0); d("stamp", 1, 4);
      const P = App.sanitize(App.P); P.name = "TEČKA"; return location.origin + location.pathname + "#s" + await App.KidsLink.encode(P);
    });
    for (const tail of [".", ")", "%20"]) {
      await p.evaluate(() => App.Kids.dispatch("new", "discard"));
      await p.goto(link + tail);
      await p.waitForFunction(() => App.Kids.active && App.P.name === "TEČKA" && !location.hash, null, { timeout: 8000 });
    }
    await p.goto(link.slice(0, -5));
    await p.waitForFunction(() => App.Kids.active && document.querySelector(".kv-flash.visible.bad"), null, { timeout: 8000 });
    assert.deepEqual(await p.evaluate(() => [document.querySelector(".kv-flash").textContent, location.hash]), ["Odkaz na písničku je neúplný", ""], "a cut link says so and leaves the address");
    const preview = await p.evaluate(async () => {
      const og = k => document.querySelector('meta[property="og:' + k + '"]')?.content;
      const image = await createImageBitmap(await (await fetch("./assets/pocket-band.png")).blob());
      return [og("type"), og("title"), !!og("description"), og("image"), image.width, image.height];
    });
    assert.deepEqual(preview, ["website", "Pocket Band", true, "https://garon92.github.io/MusicLab/assets/pocket-band.png", 1200, 630], "a link previews as the band");
    // As if the early script had taken the address for a link that the band does not open: the console shows.
    const plain = await songLinks.browser().newPage({ viewport: { width: 1100, height: 620 } });
    try {
      await plain.addInitScript(() => {
        const paper = () => { document.documentElement.classList.add("face-kids"); window.paperLaid = true; };
        if (document.documentElement) paper();
        else new MutationObserver((_, watch) => { if (document.documentElement) { paper(); watch.disconnect(); } }).observe(document, { childList: true });
      });
      const consoleAt = new URL(page.url()); consoleAt.search = ""; consoleAt.hash = "";
      await plain.goto(consoleAt.href);
      await plain.waitForFunction(() => window.paperLaid && window.App?.P && !App.Kids.active && !document.documentElement.classList.contains("face-kids") && getComputedStyle(document.getElementById("app")).display === "grid", null, { timeout: 8000 });
    } finally { await plain.context().close(); }
  } finally { await songLinks.close(); }

  // The audit found work thrown away without a word: changes to a song from the shelf when another song replaced it,
  // all unsaved work once the shelf was full, a recorded voice with no notes yet, and a song whose place had just been
  // deleted came back as a copy. Changes go back to their own place, a full shelf asks where the work goes (or lets it
  // go on a hold), a voice or a name of its own is work, and a deleted song stays deleted unless it is changed again.
  const keeping = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    const p = await keeping.newPage(), at = new URL(page.url()); at.search = "?kids"; at.hash = "";
    const key = (k, more = "") => p.locator('#kids-root [data-k="' + k + '"]' + more).filter({ visible: true });
    const said = text => p.waitForFunction(t => document.querySelector(".kv-flash.visible")?.textContent.startsWith(t), text, { timeout: 4000 }); // the message goes on to name the song
    const songs = () => p.evaluate(() => App.KidsStore.slots().map(s => s && s.notes));
    await p.goto(at.href);
    await p.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    await p.evaluate(() => { const d = App.Kids.dispatch; d("track", 0); d("stamp", 0, 0); d("save"); d("new"); d("stamp", 5, 5); d("save"); });
    await key("note", '[data-row="2"][data-col="2"]').click(); // a change to song 2, not saved
    await key("shelf").click(); await key("slot", '[data-index="0"]').click();
    await said("Změny jsou uložené: 2 · ");
    assert.deepEqual(await songs(), [1, 2, null, null, null, null, null, null], "the change went into the song's own place before song 1 opened");
    await p.evaluate(async () => {
      const d = App.Kids.dispatch; d("new"); d("rename", "JEN JMÉNO"); d("new");
      const voice = new AudioBuffer({ length: 4800, sampleRate: 48000 }); voice.getChannelData(0).fill(.2);
      App.P.tracks[App.KidsMusic.tracks[3]].smp.id = await App.storeBuffer("MY VOICE", voice); App.commit(); d("new");
    });
    assert.deepEqual(await p.evaluate(() => [App.KidsStore.read(2)?.name, !!App.KidsStore.read(3)?.tracks[App.KidsMusic.tracks[3]].smp.id]), ["JEN JMÉNO", true], "a name of its own and a recorded voice are kept");
    await p.evaluate(() => App.Kids.dispatch("load", 3));
    await key("shelf").click(); await held(key("removeSlot", '[data-index="3"]'), 1400);
    await key("new").click();
    assert.deepEqual(await songs(), [1, 2, 0, null, null, null, null, null], "the song whose place was deleted is not kept again");
    await key("shelf").click(); await key("restoreSlot").click();
    assert.equal((await songs()).filter(n => n !== null).length, 4, "and Vrátit brings back one copy");
    await key("back").click();
    await p.evaluate(() => { const d = App.Kids.dispatch; for (let i = 4; i < 8; i++) { d("new"); d("stamp", i % 6, i); d("save"); } d("new"); });
    await key("note", '[data-row="4"][data-col="6"]').click(); // unsaved work, and every place taken
    await key("shelf").click(); await key("new").click();
    assert.deepEqual(await p.evaluate(() => [document.querySelector(".kv-sheet-title")?.firstChild?.textContent, App.KidsMusic.grid(App.P, App.KidsMusic.part(App.P), 0)[4][6]]), ["Kam dát rozdělanou písničku?", 1], "a full shelf asks before the work is replaced");
    await key("cancelReplace").click();
    assert.equal(await p.evaluate(() => App.KidsMusic.grid(App.P, App.KidsMusic.part(App.P), 0)[4][6]), 1, "Zrušit keeps the work on the desk");
    await key("shelf").click(); await key("new").click();
    await key("slot", '[data-index="5"]').click(); await held(key("confirmReplace"), 1400); // writing over a song is a hold
    await said("Rozdělaná písnička je na poličce: 6 · ");
    assert.deepEqual([await p.evaluate(() => { const kept = App.KidsStore.read(5); return App.KidsMusic.grid(kept, App.KidsMusic.part(kept), 0)[4][6]; }), await p.evaluate(() => App.KidsStore.slot)], [1, -1], "the work went into the chosen place and a new song opened");
    await key("note", '[data-row="0"][data-col="7"]').click();
    await key("shelf").click(); await key("slot", '[data-index="1"]').click();
    assert.ok(await key("slot", '[data-index="1"]').isDisabled(), "the cover being opened is not offered for the work");
    await held(key("discardWork"), 1400);
    assert.deepEqual(await p.evaluate(() => [App.KidsStore.slot, !document.querySelector(".kv-sheet:not([hidden])")]), [1, true], "held, Zahodit lets the work go and opens the song");
    async function held(target, ms) {
      const r = await target.boundingBox();
      await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.down(); await p.waitForTimeout(ms); await p.mouse.up();
    }
  } finally { await keeping.close(); }

  // The audit found that Stáhnout wrote the band's volume into the file (-20 dBFS at the loudest step, -41 at the
  // quietest), that closing the shelf while the file was made threw, that the console's question named a song
  // "POCKET BAND" while its cover read "Kráva a ovce", and that a refused microphone read as a missing one.
  const files = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 }, acceptDownloads: true });
  try {
    await files.addInitScript(() => { delete window.AudioEncoder; }); // the WAV in every engine; m4a.cjs has the M4A
    const p = await files.newPage(), at = new URL(page.url()), thrown = []; at.search = "?kids"; at.hash = "";
    const key = (k, more = "") => p.locator('#kids-root [data-k="' + k + '"]' + more).filter({ visible: true });
    p.on("pageerror", e => thrown.push(e.message));
    await p.addInitScript(() => { window.refusedMic = navigator.mediaDevices; Object.defineProperty(window.refusedMic, "getUserMedia", { configurable: true, value: async () => { throw new DOMException("Permission denied", "NotAllowedError"); } }); });
    await p.goto(at.href);
    await p.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    await p.mouse.click(5, 5);
    await p.evaluate(() => { const d = App.Kids.dispatch; d("track", 4); d("stamp", 0, 0); d("stamp", 2, 4); d("chain", [0, 0, 0, 0, 0, 0, 0, 0]); d("song", true); });
    const level = async () => {
      await key("shelf").click();
      const [file] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), key("download").click()]);
      const b = require("fs").readFileSync(await file.path());
      let peak = 0, energy = 0, n = 0;
      for (let i = 44; i + 3 <= b.length; i += 3, n++) { const v = b.readIntLE(i, 3) / 8388608; peak = Math.max(peak, Math.abs(v)); energy += v * v; }
      await key("back").click();
      return [+(20 * Math.log10(peak)).toFixed(1), +(10 * Math.log10(energy / n)).toFixed(1)];
    };
    const loud = await level();
    await p.evaluate(() => App.Kids.dispatch("volume", 0));
    const quiet = await level();
    assert.ok(loud[0] === -1 && quiet[0] === -1 && loud[1] === quiet[1] && loud[1] > -40, "the file peaks at -1 dBFS whatever Hlasitost says: " + loud + " / " + quiet);
    await key("shelf").click();
    // The render waits until the shelf has been looked at: it can be done before a slow machine has clicked three times.
    await p.evaluate(() => {
      const render = App.Seq.renderSong, looked = new Promise(go => { window.letFileGo = go; });
      App.Seq.renderSong = async (...a) => { App.Seq.renderSong = render; await looked; return render.apply(App.Seq, a); };
    });
    const coming = p.waitForEvent("download", { timeout: 30000 });
    await key("download").click(); await key("back").click(); await key("shelf").click();
    assert.deepEqual([await key("download").isDisabled(), await p.locator(".kv-song-status").innerText()], [true, "Připravuji zvuk…"], "the shelf, closed and opened while the file is made, says so and lets no second one start");
    await key("back").click(); await p.evaluate(() => window.letFileGo()); await coming;
    await key("shelf").click(); await key("save").click();
    const cover = await p.locator('.kv-slot[data-index="0"] .kv-song-info>strong').innerText();
    const r = await key("slot", '[data-index="0"]').boundingBox();
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.down(); await held(p); await p.mouse.up();
    await p.waitForFunction(() => document.querySelector("dialog[open]"));
    assert.ok((await p.locator("dialog[open]").innerText()).toLowerCase().includes(cover.replace(/^1 · /, "").toLowerCase()), "the console asks about the song by its cover's name: " + cover);
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    await key("mic").click();
    await p.waitForFunction(() => document.querySelector(".kv-flash.visible")?.textContent === "Mikrofon je zakázaný: povol ho v prohlížeči", null, { timeout: 4000 });
    assert.deepEqual(thrown, [], "nothing threw");
  } finally { await files.close(); }

  // A button does not take the font around it, so the covers' names stood in the browser's Arial on a shelf in Nunito.
  // The audit found the shelf clipped: the key that brings a deleted song back hung over the panel's right edge at 1100x620, 1920x1080 and
  // 2560x1080, the status line fell off its bottom with eight songs and the rename row open, a long name was cut to
  // one line, and a link to copy vanished at the next repaint.
  const shelfSizes = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    const p = await shelfSizes.newPage(), at = new URL(page.url()); at.search = "?kids"; at.hash = "";
    const key = (k, more = "") => p.locator('#kids-root [data-k="' + k + '"]' + more).filter({ visible: true });
    await p.goto(at.href);
    await p.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    await p.evaluate(() => { const d = App.Kids.dispatch; for (let i = 0; i < 8; i++) { d("new", "discard"); d("track", 4 + i % 8); d("stamp", i % 6, i); d("rename", i === 2 ? "Písnička pro babičku a dědu" : "Píseň " + (i + 1)); d("save"); } });
    await key("shelf").click();
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".kv-sheet:not([hidden]) *")].filter(e => e.getClientRects().length && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) &&
      !/^"?Nunito/.test(getComputedStyle(e).fontFamily)).map(e => e.textContent)), [], "every word on the shelf is in the band's own font");
    const smazat = await key("removeSlot", '[data-index="4"]').boundingBox();
    await p.mouse.move(smazat.x + smazat.width / 2, smazat.y + smazat.height / 2); await p.mouse.down(); await held(p); await p.mouse.up();
    await key("restoreSlot").waitFor();
    for (const [width, height] of [[1100, 620], [1280, 720], [1366, 768], [1600, 900], [1920, 1080], [2560, 1080]]) {
      await p.setViewportSize({ width, height });
      await p.evaluate(() => new Promise(requestAnimationFrame));
      const inside = await p.evaluate(() => document.querySelector('[data-k="restoreSlot"]').getBoundingClientRect().right <= document.querySelector(".kv-sheet:not([hidden])").getBoundingClientRect().right + .5 &&
        [...document.querySelectorAll(".kv-song-actions .kv-song-action>span")].every(s => Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight)) <= s.textContent.trim().split(/\s+/).length)); // and no word is broken to get there
      await key("rename").click();
      const fit = await p.evaluate(() => {
        const body = document.querySelector(".kv-sheet-body").getBoundingClientRect(), status = document.querySelector(".kv-song-status").getBoundingClientRect();
        const name = document.querySelectorAll(".kv-song-info>strong")[2], lines = Math.round(name.getBoundingClientRect().height / parseFloat(getComputedStyle(name).lineHeight));
        return [status.height > 0 && status.bottom <= body.bottom + .5, lines <= 2 && name.scrollHeight <= name.clientHeight + 1];
      });
      await p.keyboard.press("Escape");
      assert.deepEqual([inside, ...fit], [true, true, true], width + "x" + height + ": Vrátit inside with every word whole, the status line in view with the rename row open, the long name whole");
    }
    // Neither a share sheet (WebKit's would stay open, headless) nor a clipboard: the link is shown to copy by hand.
    await p.evaluate(() => { Object.defineProperty(navigator, "share", { value: undefined, configurable: true }); navigator.clipboard.writeText = async () => { throw Error("no clipboard here"); }; });
    await key("share").click();
    await p.waitForFunction(() => document.querySelector(".kv-share-link"));
    await p.evaluate(() => { App.Kids.dispatch("track", 1); App.Kids.dispatch("track", 0); }); // repaints
    assert.ok(await p.locator(".kv-share-link").isVisible(), "the link to copy stays through repaints");
  } finally { await shelfSizes.close(); }

  // The desk walk found that Zpět and Vpřed stopped a playing loop and ended Hrát na obrázky, that arming restarted a
  // loop already running, and that Hotovo left Co přehrát on the piece when the whole song had been chosen.
  const liveUndo = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    const p = await liveUndo.newPage(), at = new URL(page.url()); at.search = "?kids"; at.hash = "";
    const key = (k, more = "") => p.locator('#kids-root [data-k="' + k + '"]' + more).filter({ visible: true });
    const transport = () => p.evaluate(() => [App.Seq.playing, App.Seq.runId]);
    await p.goto(at.href);
    await p.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    await p.mouse.click(5, 5);
    // The piece's loop, chosen in Co přehrát: a second place in Pořadí makes PLAY play the whole song.
    await p.evaluate(() => { const d = App.Kids.dispatch; d("track", 0); d("stamp", 0, 0); d("stamp", 2, 4); d("chain", [0, 0]); d("song", false); });
    await key("play").click();
    await p.waitForFunction(() => App.Seq.playing);
    const running = await transport();
    await key("note", '[data-row="4"][data-col="6"]').click();
    await key("undo").click();
    await p.keyboard.press("Control+Shift+z");
    assert.deepEqual([await transport(), await p.evaluate(() => App.KidsMusic.grid(App.P, 0, 0)[4][6])], [running, 1], "Zpět and Vpřed change the notes under the running loop");
    await key("rhythmTools").click(); await key("arm").click();
    assert.deepEqual([await transport(), await key("finishTaps").isVisible()], [running, true], "Hrát na obrázky joins the loop that is running");
    await key("note", '[data-row="5"][data-col="1"]').click();
    await p.keyboard.press("Control+z");
    assert.deepEqual([await transport(), await key("finishTaps").isVisible()], [running, true], "Zpět while tapping keeps the loop and the tapping going");
    await key("finishTaps").click();
    await p.evaluate(() => App.Kids.dispatch("song", true));
    await key("rhythmTools").click(); await key("arm").click();
    assert.equal(await p.evaluate(() => App.P.song), 0, "taps are written into the piece on the board");
    await key("finishTaps").click();
    assert.deepEqual(await p.evaluate(() => [App.P.song, App.Seq.playing, App.Seq.songOn(), document.querySelector(".kv-scope-choice").textContent]), [1, true, true, "Písnička"], "Hotovo gives the whole song back to Přehrát");
  } finally { await liveUndo.close(); }

  // A walk as a child found that "Hrát na obrázky" on an empty piece looped in silence: nothing to play along to. The
  // drummer's hi-hat now ticks each beat while pictures are played into a piece, on the live engine only.
  const pulsePage = await page.context().browser().newPage({ viewport: { width: 1100, height: 620 } });
  try {
    const at = new URL(page.url()); at.search = "?kids";
    await pulsePage.goto(at.href);
    await pulsePage.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    await pulsePage.mouse.click(5, 5);
    await pulsePage.evaluate(() => App.Kids.dispatch("arm"));
    await pulsePage.waitForFunction(() => App.Seq.playing && App.KidsMusic.levels()[0] > .01, null, { timeout: 20000, polling: 20 }); // a tick is short, and a slow machine draws few frames
    assert.deepEqual(await pulsePage.evaluate(() => App.P.tracks.map(t => t.clips[0].length).reduce((a, b) => a + b)), 0, "the tick writes no note");
    await pulsePage.evaluate(() => App.Kids.dispatch("disarm"));
    // Silent for longer than a beat, by the audio clock: under load the last tick is heard a while after the press.
    const silent = await pulsePage.evaluate(async () => {
      const ctx = App.E.ctx, end = performance.now() + 15000; let loud = ctx.currentTime;
      while (ctx.currentTime - loud < 1.2 && performance.now() < end) { if (App.KidsMusic.levels()[0] >= .005) loud = ctx.currentTime; await new Promise(r => setTimeout(r, 25)); }
      return ctx.currentTime - loud;
    });
    assert.ok(silent >= 1.2, "and stops with Hotovo: silent for " + silent + " s");
  } finally { await pulsePage.close(); }

  // An audit found that two tabs on one draft lost the work of one of them. The band now plays in one tab at a time:
  // another tab says where it plays, and Hrát tady takes it over once the tab that played has written its draft.
  const twoTabs = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    const at = new URL(page.url()); at.search = "?kids"; at.hash = "";
    const a = await twoTabs.newPage(), b = await twoTabs.newPage();
    const notes = p => p.evaluate(() => App.P.tracks.reduce((n, t) => n + t.clips.reduce((m, c) => m + c.length, 0), 0));
    const away = p => p.evaluate(() => !App.Kids.active && !!document.querySelector(".kv-away:not([hidden])"));
    const desk = p => p.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    await a.goto(at.href); await desk(a);
    await a.locator('#kids-root [data-k="note"][data-row="0"][data-col="0"]').click();
    await a.locator('#kids-root [data-k="note"][data-row="2"][data-col="4"]').click();
    await b.goto(at.href);
    await b.waitForFunction(() => document.querySelector(".kv-away:not([hidden])"));
    assert.deepEqual(await b.evaluate(() => [App.Kids.active, document.querySelector(".kv-away h1").textContent, document.querySelector('.kv-away [data-k="here"]').textContent]),
      [false, "Pocket Band hraje v jiné kartě", "Hrát tady"], "a second tab says where the band plays");
    await b.locator('.kv-away [data-k="here"]').click(); await desk(b);
    assert.deepEqual([await notes(b), await away(a)], [2, true], "Hrát tady brings the band over with its notes, and the first tab steps aside");
    await b.locator('#kids-root [data-k="note"][data-row="5"][data-col="7"]').click();
    await a.locator('.kv-away [data-k="here"]').click(); await desk(a);
    assert.deepEqual([await notes(a), await away(b)], [3, true], "and back, with what was played meanwhile");
    let held = [];
    for (let i = 0; i < 50 && held.filter(l => l === "musiclab.tabs:shared").length < 2; i++) {
      held = await a.evaluate(async () => (await navigator.locks.query()).held.map(l => l.name + ":" + l.mode).sort());
      await a.waitForTimeout(100);
    }
    assert.deepEqual(held, ["musiclab.kids.band:exclusive", "musiclab.tabs:shared", "musiclab.tabs:shared"], "the band's lock is one tab's, the console's own is both tabs'");
  } finally { await twoTabs.close(); }

  // Holding Rodiče for two seconds asked a sum before the console; the owner found the sum pointless. The hold alone
  // goes to the console now: a tap only shakes the lock, a hold let go early stays in the band, and nothing is asked.
  const lockPage = await page.context().browser().newPage({ viewport: { width: 1100, height: 620 } });
  try {
    const at = new URL(page.url()); at.search = "?kids"; at.hash = "";
    const key = (k, more = "") => lockPage.locator('#kids-root [data-k="' + k + '"]' + more).filter({ visible: true });
    await lockPage.goto(at.href);
    await lockPage.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    const press = async ms => {
      const r = await key("lock").boundingBox();
      await lockPage.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await lockPage.mouse.down(); await lockPage.waitForTimeout(ms); await lockPage.mouse.up();
    };
    await key("lock").click(); await press(1200);
    assert.deepEqual(await lockPage.evaluate(() => [App.Kids.active, !!document.querySelector("#kids-root .kv-sheet:not([hidden])")]), [true, false], "a tap or a short hold stays in the band and asks nothing");
    await press(2200);
    await lockPage.waitForFunction(() => !App.Kids.active && getComputedStyle(document.getElementById("app")).display === "grid", null, { timeout: 4000 });
    assert.equal(await lockPage.evaluate(() => document.documentElement.classList.contains("face-kids") || new URL(location.href).searchParams.has("kids")), false, "the hold alone reaches the console");
  } finally { await lockPage.close(); }

  // A walk found that Hrát na obrázky from a stopped band began at once, with no time to find the beat. It now counts in
  // one bar of the drummer's ticks with the beat numbers lit, then starts the loop on beat 1 and writes taps from there;
  // a tap during the count-in sounds but is not written.
  const countPage = await page.context().browser().newPage({ viewport: { width: 1100, height: 620 } });
  try {
    const at = new URL(page.url()); at.search = "?kids"; at.hash = "";
    const key = (k, more = "") => countPage.locator('#kids-root [data-k="' + k + '"]' + more).filter({ visible: true });
    const notes = () => countPage.evaluate(() => App.P.tracks.reduce((n, t) => n + t.clips.reduce((m, c) => m + c.length, 0), 0));
    await countPage.goto(at.href);
    await countPage.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    await countPage.mouse.click(5, 5);
    await key("rhythmTools").click();
    await countPage.evaluate(() => {
      window.firstLoopStep = null; window.armedAt = null;
      // Where the loop began, from the first step this page sees of it: a slow machine may draw the second one first.
      const from0 = (step) => App.Conductor.time(App.P, step) - App.Conductor.time(App.P, 0);
      const look = () => { const f = App.Seq.frame(); if (f) window.firstLoopStep = { step: f.absoluteStep, t: f.straightTime - from0(f.absoluteStep) }; else requestAnimationFrame(look); };
      requestAnimationFrame(look);
      // Counted from the press itself: a loaded machine can take a while to deliver Playwright's click.
      addEventListener("pointerdown", () => { window.armedAt = App.E.ctx.currentTime; }, { capture: true, once: true });
    });
    await key("arm").click();
    // The page itself taps as it sees the count: a click sent to a slow machine lands after the bar, where it is written.
    const early = await countPage.evaluate(() => new Promise((done) => {
      const look = () => {
        if (!document.querySelector("#kids-root .kv-board.kv-counting .kv-beats .lit")) return void requestAnimationFrame(look);
        const began = App.Seq.frame(), pad = [...document.querySelectorAll('#kids-root [data-k="pad"][data-row="1"]')].find((b) => b.offsetParent);
        pad.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 1, isPrimary: true }));
        done({ began, hit: pad.className, notes: App.P.tracks.reduce((n, t) => n + t.clips.reduce((m, c) => m + c.length, 0), 0) });
      };
      look();
    }));
    assert.equal(early.began, null, "the beat numbers light while the loop has not begun");
    assert.match(early.hit, /\bhit\b/, "the pad took the tap");
    assert.equal(early.notes, 0, "a tap during the count-in is not written");
    await countPage.waitForFunction(() => window.firstLoopStep, null, { timeout: 6000 });
    const loop = await countPage.evaluate(() => ({ ...window.firstLoopStep, armedAt: window.armedAt, bar: App.Conductor.time(App.P, 16) - App.Conductor.time(App.P, 0) }));
    const lead = loop.t - loop.armedAt;
    assert.ok(loop.step < 8 && lead >= loop.bar - 1e-6 && lead < loop.bar + .3, "the loop starts on beat 1 one bar later: " + JSON.stringify({ ...loop, lead }));
    // A tap is written once the loop is heard (App.heard), an output latency after the clock reaches it: a click sent
    // as the clock gets there can still land in the count-in.
    await countPage.waitForFunction((t) => App.heard() >= t, loop.t);
    await key("pad", '[data-row="1"]').click();
    assert.equal(await notes(), 1, "taps in the loop are written");
  } finally { await countPage.close(); }

  // A walk found that the desk never said which song was open, an unnamed song downloaded as "Pisnicka.wav", and the
  // shelf's messages did not say which song went where. All three name the song as its cover does.
  const namePage = await page.context().browser().newPage({ viewport: { width: 1100, height: 620 }, acceptDownloads: true });
  try {
    const at = new URL(page.url()); at.search = "?kids"; at.hash = "";
    const key = (k, more = "") => namePage.locator('#kids-root [data-k="' + k + '"]' + more).filter({ visible: true });
    const open = () => namePage.locator("#kids-root .kv-open-song").innerText();
    const said = text => namePage.waitForFunction(t => document.querySelector(".kv-flash.visible")?.textContent === t, text, { timeout: 4000 });
    await namePage.addInitScript(() => { delete window.AudioEncoder; }); // the WAV in every engine; m4a.cjs has the M4A
    await namePage.goto(at.href);
    await namePage.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    await namePage.mouse.click(5, 5);
    assert.equal(await open(), "Nová písnička");
    for (const [row, col] of [[0, 0], [1, 2], [1, 4]]) await key("note", '[data-row="' + row + '"][data-col="' + col + '"]').click(); // a cow and two pigs
    assert.equal(await open(), "Prase a kráva", "the desk names the open song as its cover would");
    await key("shelf").click();
    const [file] = await Promise.all([namePage.waitForEvent("download", { timeout: 30000 }), key("download").click()]);
    assert.equal(file.suggestedFilename().normalize("NFC"), "Prase a kráva.wav"); // WebKit spells the accents decomposed
    await key("new").click();
    await said("Rozdělaná písnička je na poličce: 1 · Prase a kráva"); // the kept song says where it went
    await key("shelf").click(); await key("slot", '[data-index="0"]').click();
    assert.equal(await open(), "1 · Prase a kráva");
    // The name is a tag on the strip's top edge: whole on one line, inside the window, over no place of the strip and
    // no beat of the board.
    const fits = await namePage.evaluate(() => {
      const tag = document.querySelector(".kv-open-song"), name = tag.getBoundingClientRect(), strip = document.querySelector(".kv-arrange").getBoundingClientRect();
      const over = [...document.querySelectorAll(".kv-chain-print i, #kids-root .kv-cell")].some(el => { const r = el.getBoundingClientRect(); return r.width && r.left < name.right - 2 && r.right > name.left + 2 && r.top < name.bottom - 2 && r.bottom > name.top + 2; }); // touching is fine
      return { whole: tag.scrollWidth <= tag.clientWidth + 1, inside: name.left >= strip.left - 1 && name.right <= strip.right + 1 && name.top >= 0 && name.bottom <= innerHeight, over };
    });
    assert.deepEqual(fits, { whole: true, inside: true, over: false }, "the name sits whole on the song strip's edge at 1100x620");
    await key("note", '[data-row="3"][data-col="6"]').click();
    await namePage.waitForTimeout(1200);
    await key("shelf").click(); await key("new").click();
    await said("Změny jsou uložené: 1 · Prase a kráva");
    await namePage.evaluate(() => { App.Kids.dispatch("load", 0); App.Kids.dispatch("rename", 'a/b:c*?"<>|. '); });
    await key("shelf").click();
    const [named] = await Promise.all([namePage.waitForEvent("download", { timeout: 30000 }), key("download").click()]);
    assert.equal(named.suggestedFilename(), "abc.wav", "characters a file system refuses are left out");
  } finally { await namePage.close(); }

  // A change of the song's order while it played stopped the band and started it again on the same beat: everything
  // ringing was cut, and some 60 ms went silent. The scheduler only moves on to where the playing place stands now.
  const orderPage = await page.context().browser().newPage({ viewport: { width: 1100, height: 620 } });
  try {
    const at = new URL(page.url()); at.search = "?kids";
    await orderPage.goto(at.href);
    await orderPage.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    await orderPage.mouse.click(5, 5);
    await orderPage.evaluate(() => { const d = App.Kids.dispatch; d("track", 2); for (let c = 0; c < 8; c++) d("note", 2, c); d("chain", [0, 1, 0]); d("song", true); });
    await orderPage.locator('#kids-root [data-k="play"]').click();
    await orderPage.waitForFunction(() => App.Seq.frame()?.si === 1, null, { timeout: 10000 });
    const cut = await orderPage.evaluate(async () => {
      let stops = 0, panics = 0; const stop = App.Seq.stop, panic = App.E.panic;
      App.Seq.stop = (...a) => { stops++; return stop(...a); }; App.E.panic = (...a) => { panics++; return panic(...a); };
      App.Kids.dispatch("chain", [1, 0, 1, 0], [null, 0, 1, 2]); // a place put in at the front while the second plays
      await new Promise(r => setTimeout(r, 400));
      App.Seq.stop = stop; App.E.panic = panic;
      return { stops, panics, playing: App.Seq.playing, si: App.Seq.frame()?.si };
    });
    assert.deepEqual(cut, { stops: 0, panics: 0, playing: true, si: 2 }, "the song plays on through a change of its order, nothing stopped or cut");
    // Zpět gives the old order back while it plays: the same piece plays on where it stands again, nothing cut. It
    // restarted the song at the same place number, where another piece stood.
    const back = await orderPage.evaluate(async () => {
      let stops = 0, panics = 0; const stop = App.Seq.stop, panic = App.E.panic;
      App.Seq.stop = (...a) => { stops++; return stop(...a); }; App.E.panic = (...a) => { panics++; return panic(...a); };
      const was = App.Seq.frame(); App.Kids.dispatch("undo");
      await new Promise(r => setTimeout(r, 400));
      App.Seq.stop = stop; App.E.panic = panic;
      const f = App.Seq.frame();
      return { stops, panics, chain: App.P.chain.join(""), samePiece: f?.pat === was?.pat, place: f?.si };
    });
    assert.deepEqual(back, { stops: 0, panics: 0, chain: "010", samePiece: true, place: 1 }, "Zpět of a new order plays on from the same piece " + JSON.stringify(back));
    await orderPage.locator('#kids-root [data-k="play"]').click();
    // The beat tick falls on every numbered beat, as the speed preview does: eight in the count-in's bar, eight a loop.
    await orderPage.evaluate(() => { App.Kids.dispatch("song", false); window.ticks = []; const tick = App.KidsMusic.tick; App.KidsMusic.tick = (E, t, first) => { window.ticks.push(t); return tick(E, t, first); }; });
    await orderPage.locator('#kids-root [data-k="rhythmTools"]').click();
    await orderPage.locator('#kids-root [data-k="arm"]').click();
    await orderPage.waitForFunction(() => window.ticks.length >= 16, null, { timeout: 15000 });
    const pulse = await orderPage.evaluate(() => { const t = window.ticks.slice(0, 16), gaps = t.slice(1).map((v, i) => v - t[i]), beat = App.Conductor.time(App.P, 2) - App.Conductor.time(App.P, 0); return { even: gaps.every(g => Math.abs(g - beat) < .01), beat: +beat.toFixed(3) }; });
    assert.ok(pulse.even, "one tick on each numbered beat through the count-in into the loop " + JSON.stringify(pulse));
    await orderPage.evaluate(() => App.Kids.dispatch("disarm"));
    await orderPage.locator('#kids-root [data-k="play"]').click();
  } finally { await orderPage.close(); }

  // A walk found that the screen of a tab whose band played elsewhere had no way to its console at all. With the sum gone,
  // a filled shelf cover held for two seconds goes straight to the console's question, and that screen's Zpátky do studia
  // is a two-second hold to this tab's console, as Rodiče is: a tap only shakes it.
  const bandAt = () => { const at = new URL(page.url()); at.search = "?kids"; at.hash = ""; return at.href; };
  const bandKey = (p, k, more = "") => p.locator('#kids-root [data-k="' + k + '"]' + more).filter({ visible: true });
  const pressFor = async (p, target, ms) => { const r = await target.boundingBox(); await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.down(); await p.waitForTimeout(ms); await p.mouse.up(); };
  const onDesk = p => p.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
  const holes = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    const a = await holes.newPage();
    await a.goto(bandAt()); await onDesk(a);
    await bandKey(a, "note", '[data-row="0"][data-col="0"]').click();
    await bandKey(a, "shelf").click(); await bandKey(a, "save").click();
    await pressFor(a, bandKey(a, "slot", '[data-index="0"]'), 2200);
    await a.waitForFunction(() => !App.Kids.active && document.querySelector("dialog[open]")?.textContent.includes("Open band song?"), null, { timeout: 5000 });
    await a.keyboard.press("Escape"); await onDesk(a); // the console's question declined: back in the band
    const b = await holes.newPage();
    await b.goto(bandAt()); await b.waitForFunction(() => document.querySelector(".kv-away:not([hidden])"));
    const back = b.locator('.kv-away [data-k="awayBack"]');
    await back.click(); await pressFor(b, back, 1200);
    assert.deepEqual(await b.evaluate(() => [App.Kids.active, !!document.querySelector(".kv-away:not([hidden])"), document.getElementById("app").hidden]), [false, true, true], "a tap or a short hold stays on the band's screen");
    await pressFor(b, back, 2200);
    await b.waitForFunction(() => !App.Kids.active && !document.getElementById("app").hidden && getComputedStyle(document.getElementById("app")).display === "grid");
  } finally { await holes.close(); }

  // At 1024 × 768 the band left for a console under its "BUILT FOR A WINDOW OF 1100 × 620 OR LARGER" notice, which also
  // covered the KIDS entry: a dead end, after a reload too. Rodiče held goes to the console at any size now: sideways below
  // the console's size that is the pocket layout (pocket.js), KIDS in its transport row; upright the console asks to be
  // turned, and its notice carries one large way back to the band.
  const small = await page.context().browser().newPage({ viewport: { width: 1024, height: 768 } });
  try {
    await small.goto(bandAt()); await onDesk(small);
    await pressFor(small, bandKey(small, "lock"), 2200);
    await small.waitForFunction(() => !App.Kids.active && !document.getElementById("app").hidden, null, { timeout: 4000 });
    const kids = small.locator("#top #kids-entry");
    assert.ok(await small.evaluate(() => document.documentElement.classList.contains("pocket")) && await kids.isVisible(), "the pocket console keeps the way to the band");
    await kids.click(); await onDesk(small);
    await small.evaluate(() => App.Kids.leave());
    await small.setViewportSize({ width: 768, height: 1024 });
    const way = small.locator("#kids-way");
    assert.ok(await way.isVisible(), "upright, the console's notice offers the band");
    await way.click(); await onDesk(small);
    assert.equal(await way.isVisible(), false, "and the offer goes once the band is open");
  } finally { await small.close(); }

  // A tab waiting on "Pocket Band hraje v jiné kartě" stayed so after the tab that played had closed. It watches the band's
  // lock now and takes the band, with its song, as soon as nobody holds it.
  const waiting = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    const a = await waiting.newPage(), b = await waiting.newPage();
    await a.goto(bandAt()); await onDesk(a);
    await bandKey(a, "note", '[data-row="3"][data-col="2"]').click();
    await b.goto(bandAt()); await b.waitForFunction(() => document.querySelector(".kv-away:not([hidden])"));
    await a.close();
    await b.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"), null, { timeout: 5000 });
    assert.equal(await b.evaluate(() => App.KidsMusic.grid(App.P, App.KidsMusic.part(App.P), 0)[3][2]), 1, "the waiting tab takes the band and the song it was playing");
  } finally { await waiting.close(); }

  // The walk found work going astray. A rename made no step back, so Zpět on a later note took the name back and Nová wrote
  // the unnamed song over the saved one; a deleted song came back as a copy after a reload; the same link opened again
  // and again stacked copies of one song on the shelf; and the link's message cut the "kept" message short.
  const astray = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    const p = await astray.newPage();
    const filled = () => p.evaluate(() => App.KidsStore.slots().filter(Boolean).length);
    await p.goto(bandAt()); await onDesk(p);
    await bandKey(p, "note", '[data-row="1"][data-col="1"]').click();
    await bandKey(p, "shelf").click(); await bandKey(p, "save").click();
    await bandKey(p, "rename").click(); await p.keyboard.type("Moje"); await p.keyboard.press("Enter");
    await bandKey(p, "back").click();
    await bandKey(p, "note", '[data-row="3"][data-col="5"]').click();
    await bandKey(p, "undo").click();
    await bandKey(p, "shelf").click(); await bandKey(p, "new").click();
    assert.deepEqual(await p.evaluate(() => [App.KidsStore.read(0).name, App.KidsStore.slots().filter(Boolean).length]), ["Moje", 1], "the saved song keeps its new name");
    await bandKey(p, "note", '[data-row="0"][data-col="0"]').click(); await bandKey(p, "note", '[data-row="2"][data-col="4"]').click();
    await bandKey(p, "shelf").click(); await bandKey(p, "save").click();
    await pressFor(p, bandKey(p, "removeSlot", '[data-index="1"]'), 1400);
    await p.reload(); await onDesk(p);
    await bandKey(p, "shelf").click(); await bandKey(p, "new").click();
    assert.equal(await filled(), 1, "a deleted song stays deleted across a reload");
    await p.waitForFunction(() => document.querySelector(".kv-flash.visible")?.textContent === "Smazaná písnička odešla", null, { timeout: 4000 }); // and goes with a word
    const link = await p.evaluate(async () => { const P = App.sanitize(App.P); P.tracks[0].clips[0] = [{ s: 0, n: 36, l: 1, v: .8, p: 1 }]; return location.origin + location.pathname + "#s" + await App.KidsLink.encode(P); });
    await bandKey(p, "note", '[data-row="5"][data-col="7"]').click(); // work of its own, not saved
    await p.evaluate(() => { window.told = []; new MutationObserver(() => { const t = document.querySelector(".kv-flash.visible")?.textContent; if (t && window.told.at(-1) !== t) window.told.push(t); }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); });
    await p.evaluate(h => { location.hash = h; }, new URL(link).hash);
    await p.waitForFunction(() => window.told.includes("Písnička z odkazu je otevřená"), null, { timeout: 6000 });
    const told = await p.evaluate(() => window.told);
    assert.ok(told.length >= 2 && told.at(-2).startsWith("Rozdělaná písnička je na poličce: 2 · ") && told.at(-1) === "Písnička z odkazu je otevřená", "the kept work is told in full before the link: " + JSON.stringify(told));
    for (let k = 0; k < 3; k++) { // each time until the link's own message: the song from it is open and kept or not
      await p.goto(link);
      await p.waitForFunction(() => App.Kids.active && document.querySelector(".kv-flash.visible")?.textContent === "Písnička z odkazu je otevřená", null, { timeout: 8000 });
    }
    assert.equal(await filled(), 3, "the song from the link is kept once, however often it is opened");
  } finally { await astray.close(); }

  // A sound collection that never arrived stayed "on the way" for ever, with only "Akce se nepovedla" to say so. The band
  // now names the collection, and a tap on its card fetches its sounds again.
  const lost = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    let blocked = true;
    await lost.route(/\/audio\/kids\/(laser|ufo|robot|rocket|star|radar)\.flac/, r => blocked ? r.abort("internetdisconnected") : r.fallback());
    const p = await lost.newPage();
    await p.goto(bandAt()); await onDesk(p);
    await p.waitForFunction(() => document.querySelector(".kv-flash.visible.bad")?.textContent === "Zvuky sady Vesmír se nenačetly. Ťukni na ni znovu.", null, { timeout: 20000 });
    blocked = false;
    await bandKey(p, "track", '[data-index="11"]').click();
    await p.waitForFunction(() => App.KidsWorld.loaded(7) && !App.KidsWorld.missing(7), null, { timeout: 8000 });
  } finally { await lost.close(); }

  // A walk found that a waiting tab that took the band by itself made the band the browser's face again: a parent who had
  // left for the studio in another tab found that tab back on "hraje v jiné kartě" after a reload. The waiting tab's way to
  // the studio was a small underlined word. The takeover now leaves the remembered face alone, and the way is a key dressed
  // as Rodiče and held as it is, at every size.
  const faces = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    const a = await faces.newPage(), b = await faces.newPage();
    await a.goto(bandAt()); await onDesk(a);
    await b.goto(bandAt()); await b.waitForFunction(() => document.querySelector(".kv-away:not([hidden])"));
    assert.deepEqual(await b.evaluate(() => { const k = document.querySelector('.kv-away [data-k="awayBack"]'); return [k.classList.contains("kv-button"), k.querySelector(".kv-caption").textContent, k.querySelector(".kv-lock-time").textContent, !!k.querySelector(".kv-hold"), k.getBoundingClientRect().height >= 64]; }),
      [true, "Zpátky do studia", "2 s", true, true], "the waiting tab's way to the studio is a key held as Rodiče is");
    await pressFor(a, bandKey(a, "lock"), 2200);
    await b.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"), null, { timeout: 6000 });
    await a.reload();
    await a.waitForFunction(() => window.App?.P && document.getElementById("kids-entry") && !App.Kids.active && !document.documentElement.classList.contains("face-kids"), null, { timeout: 8000 });
    const c = await faces.newPage();
    await c.setViewportSize({ width: 1024, height: 768 });
    await c.goto(bandAt()); await c.waitForFunction(() => document.querySelector(".kv-away:not([hidden])"));
    assert.equal(await c.locator('.kv-away [data-k="awayBack"]').isVisible(), true, "the way to the studio is there at every size");
  } finally { await faces.close(); }

  // A walk found work that did not stay consistent: a step back over the rename of a saved song left the strip and the
  // cover with two names, and Nová wrote the old one back; a deleted song that was still open went without a word after a
  // reload; and a collection that never came looked "on the way" for ever while notes went onto it in silence.
  const consistent = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    let blocked = true;
    await consistent.route(/\/audio\/kids\/(laser|ufo|robot|rocket|star|radar)\.flac/, r => blocked ? r.abort("internetdisconnected") : r.fallback());
    const p = await consistent.newPage();
    await p.goto(bandAt()); await onDesk(p);
    await bandKey(p, "note", '[data-row="0"][data-col="0"]').click();
    await bandKey(p, "shelf").click(); await bandKey(p, "save").click();
    for (const name of ["Moje kravička", "Nové jméno"]) { await bandKey(p, "rename").click(); await p.locator(".kv-rename-field").fill(""); await p.keyboard.type(name); await p.keyboard.press("Enter"); }
    await bandKey(p, "back").click(); await bandKey(p, "undo").click();
    assert.deepEqual([await p.locator("#kids-root .kv-open-song").innerText(), await p.evaluate(() => App.KidsStore.read(0).name)], ["1 · Moje kravička", "Moje kravička"], "a step back over a rename renames the saved copy too");
    await bandKey(p, "shelf").click(); await bandKey(p, "new").click();
    assert.equal(await p.evaluate(() => App.KidsStore.read(0).name), "Moje kravička");
    await bandKey(p, "shelf").click(); await bandKey(p, "slot", '[data-index="0"]').click();
    await bandKey(p, "shelf").click(); await pressFor(p, bandKey(p, "removeSlot", '[data-index="0"]'), 1400);
    await p.reload(); await onDesk(p);
    await bandKey(p, "shelf").click(); await bandKey(p, "new").click();
    await p.waitForFunction(() => document.querySelector(".kv-flash.visible")?.textContent === "Smazaná písnička odešla", null, { timeout: 4000 });
    await p.waitForFunction(() => App.KidsWorld.missing(7), null, { timeout: 20000 });
    const card = bandKey(p, "track", '[data-index="11"]');
    assert.deepEqual(await card.evaluate(b => [b.classList.contains("missing"), b.classList.contains("arriving"), getComputedStyle(b, "::after").content]), [true, false, '"!"'], "a collection that did not come is marked, not shown on its way");
    await card.click();
    await p.evaluate(() => { window.said = []; new MutationObserver(() => window.said.push(document.querySelector(".kv-flash").textContent)).observe(document.querySelector(".kv-flash"), { childList: true }); });
    await bandKey(p, "pad", '[data-row="0"]').click();
    await bandKey(p, "note", '[data-row="0"][data-col="0"]').click();
    const named = "Zvuky sady Vesmír se nenačetly. Ťukni na ni znovu.";
    const told = await p.evaluate(() => window.said);
    assert.ok(told.length >= 2 && told.every(t => t === named) && await p.evaluate(() => App.KidsMusic.grid(App.P, 11, 0)[0][0]) === 0, "its pad says why it is silent, and a beat on it gets no silent note: " + JSON.stringify(told));
  } finally { await consistent.close(); }

  // A walk found that Zpět was gone after a reload: erasing everything and reloading lost the notes for good. The last
  // steps are kept with the draft now, and a tab that takes the band over brings them along.
  const steps = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  try {
    const a = await steps.newPage();
    const notes = q => q.evaluate(() => App.P.tracks.reduce((n, t) => n + t.clips.reduce((m, c) => m + c.length, 0), 0));
    await a.goto(bandAt()); await onDesk(a);
    for (const [row, col] of [[0, 0], [1, 2], [2, 4], [3, 6]]) await bandKey(a, "note", '[data-row="' + row + '"][data-col="' + col + '"]').click();
    await bandKey(a, "eraser").click(); await bandKey(a, "erasePiece").click();
    await a.waitForTimeout(600); // the steps are written a moment after the last change
    await a.reload(); await onDesk(a);
    assert.equal(await notes(a), 0);
    await bandKey(a, "undo").click();
    assert.equal(await notes(a), 4, "Zpět brings the erased notes back after a reload");
    const b = await steps.newPage();
    await b.goto(bandAt()); await b.waitForFunction(() => document.querySelector(".kv-away:not([hidden])"));
    await b.locator('.kv-away [data-k="here"]').click(); await onDesk(b);
    await bandKey(b, "undo").click();
    assert.equal(await notes(b), 3, "and in the tab that takes the band over");
  } finally { await steps.close(); }

  // There was no way to keep the shelf anywhere but in the browser. Záloha, held for two seconds, saves every song and its
  // recorded voice in one project file; Obnovit ze zálohy puts them back onto free places and asks when the shelf is full.
  const backups = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 }, acceptDownloads: true });
  try {
    const p = await backups.newPage();
    const backupPage = async q => {
      await bandKey(q, "shelf").click(); await pressFor(q, bandKey(q, "backup"), 2200);
      await q.waitForSelector("#kids-root .kv-sheet-backup:not([hidden])");
    };
    await p.goto(bandAt()); await onDesk(p);
    await p.evaluate(async () => {
      const voice = new AudioBuffer({ length: 9600, sampleRate: 48000 }); voice.getChannelData(0).fill(.2);
      App.P.tracks[App.KidsMusic.tracks[3]].smp.id = await App.storeBuffer("MY VOICE", voice); App.commit();
      const d = App.Kids.dispatch; d("track", 3); d("stamp", 2, 0); d("save"); d("new"); d("track", 4); d("stamp", 4, 4); d("save");
    });
    await backupPage(p);
    const [file] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), bandKey(p, "saveBackup").click()]);
    assert.match(file.suggestedFilename().normalize("NFC"), /^Pocket Band – záloha \d{4}-\d\d-\d\d\.json$/); // WebKit spells the accents decomposed
    const saved = JSON.parse(require("fs").readFileSync(await file.path(), "utf8"));
    assert.deepEqual([saved.bandShelf.length, saved.samples.length], [2, 1], "both songs and the one recorded voice are in the file");
    const q = await backups.browser().newPage({ viewport: { width: 1100, height: 620 } });
    try {
      await q.goto(bandAt()); await onDesk(q);
      await q.evaluate(() => { const d = App.Kids.dispatch; for (let i = 0; i < 7; i++) { d("new", "discard"); d("track", 4 + i % 8); d("stamp", i % 6, i); d("save"); } d("new", "discard"); });
      await backupPage(q);
      const [chooser] = await Promise.all([q.waitForEvent("filechooser"), bandKey(q, "restoreBackup").click()]);
      await chooser.setFiles(await file.path());
      await q.waitForFunction(() => document.querySelector(".kv-sheet-replace:not([hidden]) .kv-sheet-title")?.textContent.startsWith("Kam dát písničku ze zálohy?"), null, { timeout: 10000 });
      await bandKey(q, "slot", '[data-index="2"]').click(); await pressFor(q, bandKey(q, "confirmReplace"), 1400);
      await q.waitForFunction(() => document.querySelector(".kv-song-status")?.textContent === "Písničky ze zálohy jsou na poličce: 8 a 3.", null, { timeout: 5000 });
      assert.ok(await q.evaluate(async () => { const id = App.KidsStore.read(7).tracks[App.KidsMusic.tracks[3]].smp.id; await App.restoreSample(id); return !!id && App.samples.has(id); }), "the recorded voice comes back with its song");
    } finally { await q.context().close(); }
  } finally { await backups.close(); }

  // The band saved its files and shared its links in ways of its own. Every file now goes through App.download and every
  // link through App.share, so an app around the page can put its own in their place: the song's WAV and the shelf's
  // backup keep their names, and a link goes to the system's share sheet, else the clipboard, else stands on the shelf.
  const ways = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 }, acceptDownloads: true });
  try {
    await ways.addInitScript(() => { delete window.AudioEncoder; }); // the WAV in every engine; m4a.cjs has the M4A
    const p = await ways.newPage();
    await p.goto(bandAt()); await onDesk(p);
    await p.evaluate(() => {
      const d = App.Kids.dispatch; d("track", 4); d("stamp", 0, 0); d("save");
      const real = App.download; window.saved = []; App.download = (blob, name) => { window.saved.push(name); return real(blob, name); };
    });
    const title = await p.evaluate(() => App.KidsView.songTitle(App.KidsStore.describe(App.P)));
    await bandKey(p, "shelf").click();
    const [wav] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), bandKey(p, "download").click()]);
    await pressFor(p, bandKey(p, "backup"), 2200);
    await p.waitForSelector("#kids-root .kv-sheet-backup:not([hidden])");
    const [kept] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), bandKey(p, "saveBackup").click()]);
    const saved = await p.evaluate(() => window.saved);
    assert.deepEqual([saved.length, saved[0], wav.suggestedFilename().normalize("NFC")], [2, title + ".wav", title + ".wav"], "the song's WAV goes through App.download under its name");
    assert.ok(/^Pocket Band – záloha \d{4}-\d\d-\d\d\.json$/.test(saved[1]) && kept.suggestedFilename().normalize("NFC") === saved[1], "and so does the backup: " + saved[1]);
    // The order of the ways, with the system's sheet and the clipboard stood in for on the navigator itself.
    const order = await p.evaluate(async () => {
      const nav = navigator, clip = nav.clipboard, calls = [], results = [], link = { title: "Kos", text: "Kos · písnička z Pocket Band", url: location.origin + "/#sAAA" };
      const set = (share, canShare, writeText) => {
        Object.defineProperty(nav, "share", { configurable: true, value: share });
        Object.defineProperty(nav, "canShare", { configurable: true, value: canShare });
        Object.defineProperty(clip, "writeText", { configurable: true, value: writeText });
      };
      const copy = async text => { calls.push("copy " + text.slice(-5)); };
      set(async data => { calls.push("share " + data.title); }, () => true, copy); results.push(await App.share(link));
      set(async () => { calls.push("dismissed"); throw new DOMException("Share canceled", "AbortError"); }, () => true, copy); results.push(await App.share(link));
      set(async () => { calls.push("asked anyway"); }, () => false, copy); results.push(await App.share(link));
      set(undefined, undefined, async () => { calls.push("refused"); throw new DOMException("Write permission denied", "NotAllowedError"); }); results.push(await App.share(link));
      delete nav.share; delete nav.canShare; delete clip.writeText;
      return { results, calls };
    });
    assert.deepEqual(order, { results: ["shared", "copied", "copied", "shown"], calls: ["share Kos", "dismissed", "copy #sAAA", "copy #sAAA", "refused"] },
      "the share sheet, then the clipboard, then the link shown");
    // Sdílet on the shelf says which way the link went.
    await p.locator("#kids-root .kv-sheet-backup [data-k=\"back\"]").click();
    await p.waitForSelector("#kids-root .kv-sheet-shelf:not([hidden])"); // back from Záloha lands on the shelf
    await p.evaluate(() => { window.sent = null; Object.defineProperty(navigator, "share", { configurable: true, value: async data => { window.sent = data; } }); });
    await bandKey(p, "share").click();
    await p.waitForFunction(() => window.sent && /nasdílený/.test(document.querySelector(".kv-song-status").textContent));
    const sent = await p.evaluate(() => window.sent);
    assert.ok(sent.title === title && sent.text === title + " · písnička z Pocket Band" && /\/#s[AB][\w-]+$/.test(sent.url), "the sheet gets the song's name and its link: " + JSON.stringify(sent));
    // Not delete: WebKit's own share sheet would come back from the prototype, and headless it never closes.
    await p.evaluate(() => { Object.defineProperty(navigator, "share", { configurable: true, value: undefined }); Object.defineProperty(navigator.clipboard, "writeText", { configurable: true, value: async () => { throw new DOMException("Write permission denied", "NotAllowedError"); } }); });
    await bandKey(p, "share").click();
    await p.waitForFunction(url => document.querySelector(".kv-song-status .kv-share-link")?.value === url && /Zkopíruj si odkaz/.test(document.querySelector(".kv-song-status").textContent), sent.url);
  } finally { await ways.close(); }

  // ── What a sixth walk through the console as a first-time user found (2026-12-08). ──
  await reset();
  await page.setViewportSize({ width: 1100, height: 620 });

  // The status line ran each hint's parts together: the runs of spaces that set a reason apart from what a control is,
  // or a value from its gestures, collapsed to one space. UNDO and REDO also named CTRL alone, where Cmd works as well.
  const redo6 = page.getByRole("button", { name: "REDO", exact: true });
  await state(() => App.UI.msg("")); // a message stands in the hint's place while it lasts
  await redo6.hover();
  const gap6 = await state(() => {
    const el = document.querySelector(".st-h"), width = () => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width; };
    const wide = width(); el.style.whiteSpace = "nowrap"; const narrow = width(); el.style.whiteSpace = "";
    return { text: el.textContent, more: Math.round(wide - narrow), em: parseFloat(getComputedStyle(el).fontSize) };
  });
  assert.ok(gap6.text === "NOTHING TO REDO    REDO · CTRL/CMD SHIFT Z" && gap6.more > gap6.em, "a reason stands apart from what the control is: " + JSON.stringify(gap6));
  await page.getByRole("button", { name: "UNDO", exact: true }).hover();
  assert.match(await hintNow(), /UNDO · CTRL\/CMD Z$/, "UNDO names the key on both systems");
  await state(() => App.AudioStudio.open());
  await page.locator("dialog[open]").last().getByRole("button", { name: "Record take", exact: true }).hover();
  assert.match(await stripNow(), /^SELECT A REGION FIRST · A TAKE IS ANOTHER PASS OF IT {4}RECORD ONE ALTERNATE PASS/);
  assert.equal(await state(() => getComputedStyle([...document.querySelectorAll("dialog[open]")].pop(), "::after").whiteSpace), "pre", "and so does a dialog's strip");

  // AUDIO… › Record region recorded in silence: the transport stood still, its own button was locked while the
  // recording ran, and the region landed without a word on where. A stopped transport now plays along from the cursor
  // and stops with the recording, the music where it lies (from step 2, the kick on 4 comes two steps in); past the end
  // of the music nothing does, and the status says so while it records. In a page of its own: by this point WebKit's
  // worker clock in the long-lived page ticks about once a second, and a transport needs it past its first step.
  await close();
  const rec6 = await page.context().browser().newPage({ viewport: { width: 1100, height: 620 } });
  try {
    const at6 = new URL(page.url()); at6.search = ""; at6.hash = "";
    await rec6.goto(at6.href); await rec6.waitForSelector("#ed canvas"); await rec6.mouse.click(5, 5);
    await rec6.evaluate(() => { App.P.tracks[0].clips[0] = [0, 4, 8, 12].map(s => ({ s, n: 36, l: 1, v: 0.9, p: 1 })); App.select(0, 0); App.commit(); App.refresh(); App.AudioStudio.open(); });
    // A machine that stands still for a third of a second as the transport starts strikes the first kick late, and the
    // recording holds it as it sounded: how late the console struck it is known, and taken off.
    await rec6.evaluate(() => { const E = App.audio(), play = E.play; window.struck6 = []; E.play = function (ti, note, velocity, time) { const v = play.apply(this, arguments); if (ti === 0) window.struck6.push((v.t0 - time) * 1000); return v; }; });
    const studio6 = rec6.locator("dialog[open]").last(), sb6 = name => studio6.getByRole("button", { name, exact: true });
    await studio6.getByRole("combobox", { name: "Record source", exact: true }).selectOption("track");
    const cursor6 = studio6.getByRole("spinbutton", { name: "Cursor · step", exact: true });
    await cursor6.fill("2"); await cursor6.press("Tab");
    await sb6("Record region").click();
    await rec6.waitForFunction(() => App.Seq.playing && App.Seq.frame()?.absoluteStep >= 6, null, { timeout: 15000 });
    await sb6("Stop recording").click();
    await rec6.waitForFunction(() => App.P.audio.regions.length === 1 && !document.querySelector("dialog[open] .ast-status").textContent.startsWith("RECORDING ·"), null, { timeout: 15000 });
    const landed6 = await rec6.evaluate(() => {
      const r = App.P.audio.regions[0], buffer = App.samples.get(r.takes[0].sample).buffer, x = buffer.getChannelData(0);
      let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
      let k = 0; while (k < x.length && Math.abs(x[k]) < peak * 0.1) k++;
      const kick = (App.Conductor.time(App.P, 4) - App.Conductor.time(App.P, 2)) * 1000;
      return { at: r.at, track: r.track, peak: +peak.toFixed(3), late: +(k / buffer.sampleRate * 1000 - kick - window.struck6[0]).toFixed(2), struck: +window.struck6[0].toFixed(2), playing: App.Seq.playing, said: document.querySelector("dialog[open] .ast-status").textContent };
    });
    assert.ok(landed6.at === 2 && landed6.track === 0 && landed6.peak > 0.05 && Math.abs(landed6.late) < (landed6.struck ? 14 : 3) && !landed6.playing, // a late note starts with the output's next buffer
      "the region holds the beat where it was made over, and the transport stopped with it: " + JSON.stringify(landed6));
    assert.match(landed6.said, /^RECORDING ADDED AS PRINT 01 1 · 01 DRUMS AT 1\.1\.3 · \d+\.\d S$/, "it says what it made and where it landed");
    await cursor6.fill("64"); await cursor6.press("Tab");
    await sb6("Record region").click();
    await rec6.waitForFunction(() => /^RECORDING · \d+\.\d S · NOTHING HEARD YET · STOP TO PLACE REGION · PAST THE END OF THE MUSIC/.test(document.querySelector("dialog[open] .ast-status").textContent), null, { timeout: 15000 });
    assert.equal(await rec6.evaluate(() => App.Seq.playing), false, "past the end of the music nothing plays along");
    await sb6("Stop recording").click();
    await rec6.waitForFunction(() => /^NOTHING WAS PLAYING/.test(document.querySelector("dialog[open] .ast-status").textContent), null, { timeout: 15000 });
  } finally { await rec6.close(); }

  // A menu item's hint was only its own label in capitals: Export audio and Export loop, Low-pass and Voice cutoff,
  // Back to BASS patch and Blank synth read alike on the status line.
  const menu6 = async (open) => {
    await open();
    await page.locator(".mn .mn-i").first().waitFor();
    const items = await state(() => [...document.querySelectorAll(".mn .mn-i")].map(b => [b.firstChild.textContent, b.dataset.tip || ""]));
    await state(() => App.UI.closeMenu());
    return items;
  };
  const bare6 = items => items.filter(([label, tip]) => tip === label.toUpperCase()).map(([label]) => label);
  await state(() => { App.Song.insert(0, 0); App.select(0, 0); App.commit(); App.refresh(); });
  const menus6 = {
    file: await menu6(() => page.locator("#top button.mnu", { hasText: "FILE" }).click()),
    track: await menu6(() => page.locator("#mx .mx-n").nth(1).click({ button: "right" })),
    clip: await menu6(() => page.locator("#mx .cl").first().click({ button: "right" })),
    pattern: await menu6(() => page.locator("#mx .mx-p b").first().click({ button: "right" })),
    slot: await menu6(() => page.locator("#mx .sl").first().click({ button: "right" })),
    pad: await menu6(() => page.locator("#dv .pd").first().click({ button: "right" })),
  };
  await state(() => { App.select(1, 0); App.refresh(); App.Automation.open(); });
  menus6.lanes = await menu6(() => page.getByRole("button", { name: "Automation target", exact: true }).click());
  await state(() => App.Automation.close?.());
  await close();
  for (const [name, items] of Object.entries(menus6)) assert.deepEqual(bare6(items), [], "every item of the " + name + " menu says what it does: " + JSON.stringify(items));
  const tip6 = (items, label) => items.find(([l]) => l === label)?.[1] || "";
  assert.match(tip6(menus6.file, "Export loop"), /EXACTLY AS LONG AS THE MUSIC/);
  assert.match(tip6(menus6.lanes, "Low-pass"), /AFTER THE DEVICE/);
  assert.match(tip6(menus6.lanes, "Voice cutoff"), /DEVICE'S OWN FILTER/);
  assert.match(tip6(menus6.track, "Blank synth"), /DEFAULT VALUES/);

  // OSC 1 OCTAVE was shown in semitones (+1 ST), and its range was given in them.
  await state(() => { App.select(1, 0); App.refresh(); });
  const octave6 = page.locator("#dv .pm").filter({ has: page.locator(".l", { hasText: /^OCTAVE$/ }) }).first();
  await octave6.hover();
  await page.mouse.wheel(0, -100);
  await page.waitForFunction(() => App.P.tracks[1].syn.oct1 === 1);
  await page.mouse.move(2, 2); await octave6.hover();
  assert.match(await hintNow(), /^OSC 1 OCTAVE {2}\+1 OCT {4}/, "a notch is an octave, and it reads in octaves");
  assert.deepEqual(await state(() => [App.fmt(App.DEF.syn.fenv, 1.5) + App.UNIT.oct, App.nudge(App.DEF.syn.oct1, 1, -1, false)]), ["+1.50 OCT", 0], "a fractional octave keeps its decimals");

  // At 1100 × 620 a selection's count widened the editor's lower row, and FILL's name spilled out of its frame.
  await state(() => { App.P.tracks[1].clips[0] = [0, 4, 8, 12].map(s => ({ s, n: 40, l: 1, v: 0.8, p: 1 })); App.select(1, 0); App.commit(); App.refresh(); });
  await page.keyboard.press("Control+a");
  const fill6 = await state(() => {
    const row = document.querySelector("#ed .ed-actions"), b = [...row.querySelectorAll("button")].find(x => x.textContent.trim() === "FILL"), rb = row.getBoundingClientRect(), fb = b.getBoundingClientRect();
    return { selected: App.Ed.selected().size, spill: b.scrollWidth - b.clientWidth, row: row.scrollWidth - row.clientWidth, inside: fb.right <= rb.right + 1 };
  });
  assert.ok(fill6.selected === 4 && fill6.spill <= 0 && fill6.row <= 1 && fill6.inside, "FILL keeps its frame beside a selection: " + JSON.stringify(fill6));
  await page.keyboard.press("Escape");

  // A note the clip's end cut short set the length of every note drawn after it: a 4 drawn became a 2 from then on.
  await state(() => { App.P.tracks[1].clips[0] = []; App.select(1, 0); App.commit(); App.refresh(); });
  const low6 = await state(() => App.Ed.rows() - 2), from6 = await cell(0, low6), to6 = await cell(3, low6);
  await page.mouse.move(from6.x, from6.y); await page.mouse.down(); await page.mouse.move(to6.x, to6.y, { steps: 6 }); await page.mouse.up();
  for (const [s, r] of [[14, low6 - 2], [6, low6 - 4]]) { const c = await cell(s, r); await page.mouse.click(c.x, c.y); }
  assert.equal(await state(() => App.P.tracks[1].clips[0].map(n => n.s + "+" + n.l).join(",")), "0+4,6+4,14+2", "the next note keeps the length that was drawn");

  // Export loop said seconds of tail lay over the start when nothing rang on: it counted the whole silent render.
  const loop6 = await state(async () => {
    const P = App.P; P.tracks.forEach(t => { t.clips = t.clips.map(() => []); }); P.tracks[0].clips[0] = [{ s: 0, n: 36, l: 1, v: 0.9, p: 1 }]; P.chain = []; P.song = 0; App.select(0, 0); App.commit();
    const music = App.Conductor.time(P, App.Seq.projectSteps(P)), wav = await App.Seq.bounceWav(), loop = await App.Seq.bounceLoop();
    return { music, wav: wav.duration, folded: loop.folded };
  });
  assert.ok(loop6.folded <= loop6.wav - loop6.music + 0.001 && loop6.folded >= loop6.wav - loop6.music - 0.03, "the loop's tail is the one the WAV export hears: " + JSON.stringify(loop6));
  await Promise.all([page.waitForEvent("download", { timeout: 30000 }), state(() => App.file("loop"))]);
  await page.waitForFunction(() => /^LOOP EXPORTED/.test(document.querySelector(".st-m").textContent), null, { timeout: 30000 });
  assert.doesNotMatch(await saidNow(), /TAIL/, "and a loop with nothing ringing on says nothing of a tail");

  // FIND listed Modular and Wavetable under a SOURCE control the device does not have, and the track EQ under the
  // master's own EQ. The EQ had three names (TRACK EQ…, Parametric EQ…, PARAMETRIC EQ) and a second button in Routing.
  await page.keyboard.press("Control+k");
  const find6 = page.getByRole("combobox", { name: "Search commands" });
  const path6 = async (query, label) => { await find6.fill(query); return state(l => { const o = [...document.querySelectorAll(".find-option")].find(x => x.querySelector("strong").textContent === l); return o && o.closest(".find-group").getAttribute("aria-label") + " / " + o.querySelector("small").textContent; }, label); };
  assert.deepEqual([await path6("wavetable", "Wavetable instrument"), await path6("modular", "Modular instrument"), await path6("equalizer", "Track EQ")],
    ["Device / Engine", "Device / Engine", "Master / Track EQ"], "FIND points at the controls that are there");
  await close();
  await page.getByRole("button", { name: "TRACK EQ…", exact: true }).click();
  await page.getByRole("dialog", { name: "Track EQ" }).waitFor();
  await close();
  assert.ok(menus6.track.some(([l]) => l === "Track EQ…") && !menus6.track.some(([l]) => /parametric/i.test(l)), "the track's menu gives it the same name");
  await page.getByRole("button", { name: "ROUTING…", exact: true }).click();
  await page.locator("dialog[open]").getByRole("combobox", { name: "Mixer channel" }).waitFor();
  assert.equal(await page.locator("dialog[open] button").filter({ hasText: /EQ/i }).count(), 0, "and Routing holds no second way to it");
  await close();

  // Moving selected notes said nothing, though moving a whole clip did; keys 1–8 chose a track in silence where the
  // arrows named it.
  await state(() => { App.P.tracks[0].clips[0] = [0, 4, 8, 12].map(s => ({ s, n: 36, l: 1, v: 0.8, p: 1 })); App.select(0, 0); App.commit(); App.refresh(); });
  await page.keyboard.press("Control+a");
  await page.keyboard.press("ArrowRight");
  assert.equal(await saidNow(), "4 NOTES 1 STEP LATER · THE FIRST NOW AT 1.1.2 · UNDO REVERTS");
  await page.waitForTimeout(450); // the keys rest: the move lands, and the next press counts from there
  await page.keyboard.press("ArrowDown");
  assert.equal(await saidNow(), "4 NOTES KICK › SNARE · THE FIRST NOW AT 1.1.2 · UNDO REVERTS");
  await page.waitForTimeout(450);
  const grab6 = await cell(1, 1), drop6 = await cell(3, 1);
  await page.mouse.move(grab6.x, grab6.y); await page.mouse.down(); await page.mouse.move(drop6.x, drop6.y, { steps: 6 }); await page.mouse.up();
  assert.equal(await saidNow(), "4 NOTES 2 STEPS LATER · THE FIRST NOW AT 1.1.4 · UNDO REVERTS", "a drag says it as well");
  await page.keyboard.press("Escape");
  await page.mouse.move(2, 2);
  await page.keyboard.press("3");
  assert.match(await saidNow(), /^TRACK 03 \S+ · EDITING 03\/A$/, "a digit names the track it chose");

  // "2 BAR": the pattern's length and the song's went without their plural.
  await state(() => { App.P.pats[0].bars = 2; App.P.chain = [0, 0]; App.P.song = 1; App.commit(); App.refresh(); });
  assert.deepEqual(await state(() => [...document.querySelectorAll("#mx .mx-p .pm .v")].slice(0, 2).map(v => v.textContent).concat(document.querySelector("#mx .mx-len").textContent)),
    ["2 BARS", "1 BAR", "4 BARS"], "a count of bars takes its plural");

  // The README put Wavetable in the synth's Voice section and the track EQ under Master → EQ….
  const readme6 = require("fs").readFileSync(require("path").join(__dirname, "../README.md"), "utf8");
  assert.ok(!/Voice section/.test(readme6) && /\*\*Engine → Wavetable\*\*/.test(readme6) && !/Master → EQ…/.test(readme6) && /Master → Track EQ…/.test(readme6), "the README names the controls the console shows");
  await page.setViewportSize({ width: 1600, height: 900 });

  // ── A song in a background tab (2026-12-08). ──
  // The transport scheduled .12 s past each tick of its worker clock, and the clock of a page in the background can
  // come about once a second (WebKit slows a page left behind others so): the song sounded about .2 s of every second.
  // In a page of its own, whose clock is fresh, the worker is set to a tick a second through the prototype it is posted
  // by, and what sounds is read from the notes the engine starts, on the audio clock. Every step strikes its pad twice
  // (the second stroke still waits in the queue when a tick has scheduled up to it) and the four steps of a beat strike
  // four pads in turn, so a step lost, sounded twice or out of turn shows in the order of the pads. A recording on the
  // timeline plays under it all, and where it starts and stops is read from the sources the engine starts.
  const slow7 = await page.context().browser().newPage({ viewport: { width: 1100, height: 620 } });
  try {
    const at7 = new URL(page.url()); at7.search = ""; at7.hash = "";
    await slow7.goto(at7.href); await slow7.waitForSelector("#ed canvas"); await slow7.mouse.click(5, 5);
    await slow7.evaluate(() => {
      const P = App.P; P.bpm = 120; P.swing = 0;
      P.tracks[0].clips[0] = Array.from({ length: 16 }, (_, s) => ({ s, n: 36 + s % 4, l: 1, v: 0.9, p: 1, r: 2 }));
      const tape = new AudioBuffer({ length: 32 * 48000, sampleRate: 48000 }); tape.getChannelData(0).fill(0.01);
      App.AudioStudio.addRegion(App.addBuffer("TAPE", tape), 7, 0);
      App.select(0, 0); App.commit(); App.refresh();
      const send = Worker.prototype.postMessage, E = App.audio(), play = E.play;
      window.clock7 = { worker: null, set: ms => send.call(window.clock7.worker, ms) };
      Worker.prototype.postMessage = function (data, ...rest) { if (typeof data === "number") window.clock7.worker = this; return send.call(this, data, ...rest); };
      window.heard7 = [];
      E.play = function (ti, note, velocity, time) { const v = play.apply(this, arguments); if (ti === 0) window.heard7.push({ note, asked: time, t0: v?.t0, at: E.ctx.currentTime }); return v; };
      window.tape7 = [];
      const { start, stop } = AudioBufferSourceNode.prototype;
      AudioBufferSourceNode.prototype.start = function (when, offset) { if (this.buffer === tape) window.tape7.push({ start: when, offset, at: this.context.currentTime }); return start.apply(this, arguments); };
      AudioBufferSourceNode.prototype.stop = function () { if (this.buffer === tape) window.tape7.push({ stop: true, at: this.context.currentTime }); return stop.apply(this, arguments); };
    });
    // Storing half a minute of recording holds a loaded page up for a second: PLAY waits until its timers come evenly.
    await slow7.evaluate(async () => {
      for (let i = 0, even = 0; i < 400 && even < 20; i++) { const t = performance.now(); await new Promise(r => setTimeout(r, 25)); even = performance.now() - t < 60 ? even + 1 : 0; }
      // When each tick came, by the very reading of the clock the scheduler goes by, the first after the worker's word: a
      // slow machine may stand still between that reading and one of this check's own. PLAY's own tick is the first of
      // them, and it may take a while itself: the wait for the next one counts from its beginning.
      const E = App.E; window.ticks7 = [];
      const read = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, "currentTime").get;
      let next = true;
      Object.defineProperty(E.ctx, "currentTime", { configurable: true, get() { const t = read.call(this); if (next && App.Seq.playing) { next = false; window.ticks7.push(t); } return t; } });
      App.Seq.play();
      window.clock7.worker.addEventListener("message", () => { next = true; }, true);
    });
    // From the last stroke heard before: the waits between strokes that are not a stroke apart (120 BPM: a sixteenth
    // of .125 s struck twice), the strokes that began later than asked (scheduled too late, or all at once), how far
    // ahead of the clock the furthest was scheduled, and whether the pads keep their turn.
    // Time passes here by the audio clock, which a machine under load holds back as well: `from` is where it began.
    const pass7 = async ms => slow7.waitForFunction(t => App.E.ctx.currentTime >= t, await slow7.evaluate(() => App.E.ctx.currentTime) + ms / 1000, { polling: 50, timeout: ms + 30000 });
    let last7 = null, from7 = 0;
    const hear7 = async ms => {
      const from = from7;
      await pass7(ms);
      const [notes, now] = await slow7.evaluate(() => [window.heard7.splice(0), App.E.ctx.currentTime]), all = last7 ? [last7, ...notes] : notes;
      last7 = notes.at(-1) || last7; from7 = now;
      const runs = [];
      for (const n of all) if (runs.at(-1)?.note === n.note) runs.at(-1).n++; else runs.push({ note: n.note, n: 1 });
      return {
        strokes: notes.length, notes, from,
        waits: all.slice(1).map((n, i) => n.t0 - all[i].t0).filter(w => Math.abs(w - 0.0625) > 1e-4).map(w => +w.toFixed(3)),
        late: notes.filter(n => !(Math.abs(n.t0 - n.asked) < 1e-6)).length,
        lead: +Math.max(...notes.map(n => n.t0 - n.at)).toFixed(3),
        turn: runs.every((r, i) => (i === 0 || i === runs.length - 1 || r.n === 2) && (i === 0 || r.note === 36 + (runs[i - 1].note - 35) % 4)),
      };
    };
    const show7 = ({ notes, from, ...rest }) => JSON.stringify(rest);
    // The longest wait between two ticks, of those that ended since one moment and before another.
    const gap7 = (since, until = 1e9) => slow7.evaluate(([a, b]) => Math.max(0, ...window.ticks7.slice(1).map((t, i) => t >= a && t < b ? t - window.ticks7[i] : 0)), [since, until]);
    // The music at a clock of 25 ms, and how far ahead it may be scheduled: the old reach of .12 s and half a step past it,
    // unless the page itself held a tick back (a machine under load), when the reach covers that wait for two seconds. A
    // page held back for longer than the clock reaches ahead strikes late or pauses whatever the app does: listen again.
    const steady7 = async () => {
      for (let go = 1; ; go++) {
        const heard = await hear7(1500), gap = await gap7(heard.from - 2), within = +(Math.max(0.12, 2 * gap) + 0.0625 + 0.01).toFixed(3);
        if (heard.strokes >= 20 && !heard.waits.length && !heard.late || gap <= 0.06 || go === 6) return { ...heard, within };
      }
    };
    // The recording since a moment: how often it was stopped and started, and the step its first start is from, with
    // the pad struck at that moment (the pad of that step when the two agree).
    const tape7 = (since, notes) => slow7.evaluate(since => window.tape7.filter(x => x.at >= since), since).then(list => {
      const starts = list.filter(x => "start" in x), first = starts[0], step = first ? first.offset / 0.125 : -1;
      return { stops: list.length - starts.length, starts: starts.length, step: +step.toFixed(4), pad: notes.find(n => Math.abs(n.t0 - first?.start) < 1e-6)?.note, pads: 36 + Math.round(step) % 4 };
    });
    const a7 = await steady7();
    assert.ok(a7.strokes >= 20 && !a7.waits.length && !a7.late && a7.turn && a7.lead <= a7.within,
      "a clock at 25 ms: every stroke in turn and on time, scheduled no further ahead than before: " + show7(a7));
    // The tab is hidden and its clock slows to a tick a second: the music was scheduled the whole way ahead at once.
    await slow7.evaluate(() => {
      for (const [key, value] of [["hidden", true], ["visibilityState", "hidden"]]) Object.defineProperty(document, key, { configurable: true, get: () => value });
      document.dispatchEvent(new Event("visibilitychange"));
      window.clock7.set(1000);
    });
    const b7 = await hear7(4000);
    assert.ok(b7.strokes >= 56 && !b7.waits.length && !b7.late && b7.turn && b7.lead > 1,
      "hidden, with a tick a second: every step of every beat sounds, on time, for seconds: " + show7(b7));
    // Shown again with the clock at 25 ms: the music runs on, and the reach falls back to what it was two seconds later
    // (what was scheduled until then lasts for two more).
    await slow7.evaluate(() => {
      delete document.hidden; delete document.visibilityState;
      document.dispatchEvent(new Event("visibilitychange"));
      window.clock7.set(25);
    });
    const c7 = await hear7(3500), near7 = await steady7();
    assert.ok(!c7.waits.length && !c7.late && c7.turn, "shown again, the music goes on: " + show7(c7));
    assert.ok(near7.strokes >= 3 && !near7.waits.length && !near7.late && near7.turn && near7.lead <= near7.within, "and the reach comes back to a moment: " + show7(near7));
    // A slow clock in a page that says nothing of being hidden (as WebKit's page behind others): the first slow tick
    // finds the music run out, which then goes on from where it stopped, from then, and stays whole. The recording
    // that played on through the pause starts again with the music, from the step the music goes on with. (A page held
    // back in the last two seconds still reaches further, which shortens the pause: that is no trial, and it goes again.)
    // Each go plays from the beginning: the recording is as long as the loop, and a slow machine comes to its end, where
    // it stops by itself and begins again with the music.
    let slowed7 = 0, d7 = null;
    for (let go = 1; ; go++) {
      await slow7.evaluate(() => App.Seq.play());
      for (let i = 0; i < 20; i++) { await hear7(250); if (await gap7(from7 - 2) <= 0.15) break; }
      slowed7 = await slow7.evaluate(() => { window.clock7.set(1000); return App.E.ctx.currentTime; });
      d7 = await hear7(3500);
      if (await gap7(slowed7 - 2, slowed7 + 0.5) <= 0.15 || go === 6) break;
      await slow7.evaluate(() => window.clock7.set(25));
    }
    const dt7 = await tape7(slowed7, d7.notes), dg7 = await gap7(slowed7);
    assert.ok(d7.waits.length === 1 && d7.waits[0] > 0.5 && d7.waits[0] < dg7 && !d7.late && d7.turn && d7.strokes >= 30,
      "a slow clock unannounced costs one pause at its first slow tick, and no stroke: " + show7(d7) + " within " + dg7);
    assert.ok(dt7.stops === 1 && dt7.starts === 1 && Number.isInteger(dt7.step) && dt7.pad === dt7.pads, "and the recording goes on with the music: " + JSON.stringify(dt7));
    // The clock stops for three seconds (a frozen page, a computer asleep): the music resumes from then without
    // sounding the gap at once, nothing in it late, the pads in their turn, the recording again with it.
    await slow7.evaluate(() => window.clock7.set(0));
    await pass7(3000);
    const woke7 = await slow7.evaluate(() => { window.clock7.set(25); return App.E.ctx.currentTime; });
    const e7 = await hear7(1500), after7 = e7.notes.filter(n => n.at >= woke7), et7 = await tape7(woke7, e7.notes);
    assert.ok(e7.waits.length === 1 && !e7.late && e7.turn && after7.length >= 10 && after7.every(n => n.t0 >= woke7),
      "a clock that stopped resumes the music from then: " + show7(e7));
    assert.ok(et7.stops === 1 && et7.starts === 1 && Number.isInteger(et7.step) && et7.pad === et7.pads, "and the recording with it: " + JSON.stringify(et7));
    await slow7.evaluate(() => App.Seq.stop());
  } finally { await slow7.close(); }

  await reset();
  // Numbers that must be true. The spectrum sat 13.6 dB low (a full-scale sine peaked at -13.6 on its axis), its hover
  // read one bin of the many under a pixel and said -200 DB over silence, the correlation said +0.00 over silence, the
  // console's meters fell twice as fast on a 120 Hz screen as on a 60 Hz one, the OUT figure fell away from a peak that
  // SIGNAL's LEVEL still held, a WAV exported while one pattern played and the next waited gave the length of the one
  // that played, the song dialog counted a bar begun as none, and a 6/8 MIDI file clicked quarters.
  {
    await close();
    await state(() => { App.Seq.stop(); App.Sg.reset(); });
    await page.locator("#sg button", { hasText: "OUT" }).first().click(); // a real gesture starts the audio
    await page.waitForFunction(() => App.E?.ctx.state === "running");
    await state(() => {
      const C2 = CanvasRenderingContext2D.prototype, keep = { fillText: C2.fillText, fillRect: C2.fillRect, lineTo: C2.lineTo };
      const n = (window.num9 = { keep, rec: null, now: performance.now.bind(performance) });
      for (const k of Object.keys(keep)) C2[k] = function (...a) {
        if (n.rec && this.canvas === n.rec.canvas) n.rec[k].push([...a.map(v => typeof v === "number" ? v : String(v)), String(this.fillStyle)]);
        return keep[k].apply(this, a);
      };
      const E = App.E;
      Object.assign(n, { osc: E.ctx.createOscillator(), level: E.ctx.createGain(), wide: E.ctx.createChannelMerger(2), flip: E.ctx.createGain() });
      n.osc.frequency.value = 1000; n.flip.gain.value = -1; n.osc.connect(n.level); n.osc.start();
      // What the next drawn frame of one SIGNAL canvas holds.
      n.frame = (i) => new Promise(done => {
        const canvas = document.querySelectorAll("#sg canvas")[i], r = (n.rec = { canvas, fillText: [], fillRect: [], lineTo: [] });
        requestAnimationFrame(() => requestAnimationFrame(() => { n.rec = null; done({ fillText: r.fillText, fillRect: r.fillRect, lineTo: r.lineTo, W: canvas.width, H: canvas.height }); }));
      });
    });
    // The displays settle frame by frame (the analyser smooths from one reading to the next): so long, and so many frames.
    const settle9 = (ms) => state(async (ms) => { const from = performance.now(); for (let n = 0; n < 40 || performance.now() - from < ms; n++) await new Promise(r => requestAnimationFrame(r)); }, ms);
    const spectrum9 = () => state(async () => {
      const f = await window.num9.frame(1), line = f.lineTo.slice(-(f.W - 1)); // the stroke of the last frame
      let top = line[0];
      for (const p of line) if (p[1] < top[1]) top = p;
      return { x: +top[0].toFixed(1), db: +(top[1] / f.H * -96).toFixed(2), mark: +(Math.log(1000 / 20) / Math.log(1000) * f.W).toFixed(1) };
    });
    const level9 = () => state(async () => {
      const f = await window.num9.frame(4), t = f.fillText, y0 = t.filter(e => e[0] === "0").at(-1)[2], y60 = t.filter(e => e[0] === "-60").at(-1)[2];
      const g = document.createElement("canvas").getContext("2d"); g.fillStyle = App.C.t2;
      return { figures: t.slice(-4).map(e => e[0]).join(" "), rms: f.fillRect.filter(e => e.at(-1) === g.fillStyle).slice(-2).map(e => +((e[1] - y0) / (y60 - y0) * -60).toFixed(2)) };
    });
    const phase9 = () => state(async () => (await window.num9.frame(3)).fillText.at(-1)[0]);
    const hover9 = async () => {
      const box = await page.locator("#sg canvas").nth(1).boundingBox();
      await page.mouse.move(box.x + box.width * Math.log(50) / Math.log(1000), box.y + box.height / 2);
      await settle9(120);
      return state(() => document.querySelector(".st-h").textContent);
    };
    await state(() => { const n = window.num9; n.level.gain.value = 1; n.level.connect(App.E.tap); });
    await settle9(500);
    let s9 = await spectrum9(), l9 = await level9();
    assert.ok(Math.abs(s9.x - s9.mark) < 1.5 && Math.abs(s9.db) < 1, "a full-scale 1 kHz sine peaks on the 1K mark at 0 dB: " + JSON.stringify(s9));
    assert.ok(l9.figures === "L 0.0 R 0.0" && l9.rms.length === 2 && l9.rms.every(v => Math.abs(v + 3.01) < 0.6), "reads 0.0 dBFS peak with its RMS at -3 dB: " + JSON.stringify(l9));
    // A 16-bit recording at full scale peaks a hair under it and read -0.0; so did a level just short of its zero.
    assert.deepEqual(await state(() => [App.fDb(32767 / 32768), App.fDb(0.99), App.fmt({ u: "db" }, -0.04), App.fmt({ u: "db" }, 0.04), App.fmt({ u: "db" }, 1.5)]), ["0.0", "-0.1", "0.0", "0.0", "+1.5"], "what rounds to nothing carries no sign");
    assert.equal(await phase9(), "+1.00", "the same signal on both sides correlates +1");
    await state(() => { window.num9.level.gain.value = 0.5; });
    await settle9(2800); // past the 2.5 s the figure holds a peak
    s9 = await spectrum9(); l9 = await level9();
    assert.ok(Math.abs(s9.x - s9.mark) < 1.5 && Math.abs(s9.db + 6.02) < 1, "a 1 kHz sine at -6 dBFS peaks on the 1K mark at -6: " + JSON.stringify(s9));
    assert.ok(l9.figures === "L -6.0 R -6.0" && l9.rms.every(v => Math.abs(v + 9.03) < 0.6), "reads -6.0 peak with its RMS at -9: " + JSON.stringify(l9));
    assert.match(await hover9(), /SIGNAL HERE -[567] DB/, "the hover reads what the curve shows under the pointer");
    // At laptop width 1 kHz falls in the right half of a pixel. Rounding up read its quieter neighbour,
    // and enlarging a held plot used the enlarged width to sample the original bins.
    const size9 = page.viewportSize(), hold9 = page.locator("#sg button", { hasText: "HOLD" });
    await page.setViewportSize({ width: 1100, height: 620 });
    assert.match(await hover9(), /SIGNAL HERE -[567] DB/, "the spectrum reads the pixel under the pointer at laptop width");
    await hold9.click();
    const held9 = await hover9();
    await page.locator("#sg .view-toggle").click();
    assert.match(held9, /SIGNAL HERE -[567] DB/, "HOLD keeps the measured peak");
    assert.equal((await hover9()).split("SIGNAL HERE ")[1], held9.split("SIGNAL HERE ")[1], "the same frequency reads the same held level when enlarged");
    await page.keyboard.press("Escape");
    await hold9.click();
    await page.setViewportSize(size9);
    await state(() => { const n = window.num9; n.level.disconnect(); n.level.connect(n.wide, 0, 0); n.level.connect(n.flip).connect(n.wide, 0, 1); n.wide.connect(App.E.tap); });
    await settle9(300);
    assert.equal(await phase9(), "-1.00", "an inverted copy on the right correlates -1");
    await state(() => { const n = window.num9; n.wide.disconnect(); n.level.disconnect(); n.flip.disconnect(); });
    // The test tone went straight to SIGNAL, bypassing OUT. Let its 2.5 s peak expire before comparing both meters
    // on the quieter master output below. That comparison freezes performance.now while the meters settle.
    await settle9(2800);
    assert.equal(await phase9(), "--", "silence has no correlation to show");
    const quiet9 = await hover9();
    assert.ok(/SIGNAL HERE (-INF|UNDER -96 DB)/.test(quiet9) && !/-200|NAN|INFINITY/i.test(quiet9.replace("-INF", "")), "silence reads as silence under the pointer: " + quiet9);
    await page.mouse.move(800, 880);
    // Half a second of frames at 120 Hz leaves the meters where half a second at 60 Hz does, and the OUT figure keeps
    // its peak 2.5 s, the same figure SIGNAL's LEVEL holds for the same output. The page's clock stands still between
    // the frames driven here, so its own frames change nothing.
    const fall9 = (hz) => state(async (hz) => {
      const n = window.num9, E = App.E, wait = ms => new Promise(r => setTimeout(r, ms));
      const shows = (e) => +(e.style.transform.match(/[\d.]+/)?.[0] ?? 0);
      const bar = () => shows(document.querySelector("#top .omb i")), strip = () => shows([...document.querySelectorAll("#mx *")].find(e => e.meter).meter);
      const figure = () => document.querySelector("#top .omv").textContent;
      performance.now = n.now;
      n.level.gain.value = 0.5; n.level.connect(E.out); n.level.connect(E.tracks[0].an);
      await wait(400);
      for (let i = 0; i < 400 && !(bar() > 0.8 && strip() > 0.8); i++) await wait(25); // both show the tone
      let clock = n.now();
      performance.now = () => clock;
      n.level.disconnect();
      await wait(250);
      const f = await n.frame(4), held = f.fillText.slice(-4).map(e => e[0]);
      const start = { bar: bar(), strip: strip(), figure: figure(), signal: held[1] === held[3] ? held[1] : held.join(" ") };
      for (let i = 0; i < hz / 2; i++) { clock += 1000 / hz; App.Top.frame(); App.Mx.frame(null); App.Sg.frame(); }
      const half = { bar: +bar().toFixed(3), strip: +strip().toFixed(3), figure: figure() };
      clock += 2100; App.Top.frame();
      const late = figure();
      performance.now = n.now;
      return { start, half, late };
    }, hz);
    const fast9 = await fall9(120), slow9 = await fall9(60);
    for (const r of [fast9, slow9]) {
      assert.ok(r.start.figure !== "-INF" && r.start.figure === r.start.signal, "the OUT figure is SIGNAL's figure for the same output: " + JSON.stringify(r.start));
      assert.ok(r.half.figure === r.start.figure && r.late === "-INF", "the OUT figure holds its peak 2.5 s, then lets go: " + JSON.stringify(r));
      // by the clock: the OUT bar 0.9 and a strip 0.86 for each 60th of a second, on scales of 60 and 54 dB
      assert.ok(Math.abs(r.half.bar - Math.max(0, r.start.bar + 30 * 20 * Math.log10(0.9) / 60)) < 0.03 &&
        Math.abs(r.half.strip - Math.max(0, r.start.strip + 30 * 20 * Math.log10(0.86) / 54)) < 0.03, "the bars fall by the clock: " + JSON.stringify(r));
    }
    const fell9 = (r, k) => r.start[k] - r.half[k]; // each from where it was: a slow machine starts the two a little apart
    assert.ok(["bar", "strip"].every(k => Math.abs(fell9(fast9, k) - fell9(slow9, k)) < 0.03),
      "the meters fall as far in half a second at 120 Hz as at 60 Hz: " + JSON.stringify([fast9, slow9]));
    await state(() => { const n = window.num9; n.osc.stop(); n.level.disconnect(); Object.assign(CanvasRenderingContext2D.prototype, n.keep); performance.now = n.now; delete window.num9; });
    // OUT, TRACK and INPUT lit the source analysed but did not say which (aria-pressed): they say it, as every lit choice does.
    const source9 = () => state(() => [...document.querySelectorAll("#sg .grp button")].map(b => b.textContent + "=" + b.getAttribute("aria-pressed")).join(" "));
    await page.locator("#sg .grp button", { hasText: "TRACK" }).click();
    const track9 = await source9();
    await page.locator("#sg .grp button", { hasText: "OUT" }).click();
    assert.deepEqual([track9, await source9()], ["OUT=false TRACK=true INPUT=false", "OUT=true TRACK=false INPUT=false"], "the source buttons say which one is analysed");
    // The bench's plot said its readout only once the pointer had left and come back, in Hz and dB in the strip; it says
    // it on the first move over the plot, in the console's units, and a harmonic nothing reached is no -140.00 dB.
    await page.locator("#sg button", { hasText: "BENCH" }).click();
    const bench9 = page.locator("dialog[open]");
    await bench9.locator("button", { hasText: "Measure" }).click();
    await page.waitForFunction(() => /Impulse peak delay/.test(document.querySelector("dialog[open] .bench-stats").textContent), null, { timeout: 30000 });
    const plot9 = await bench9.locator("canvas.bench-plot").boundingBox(), over9 = (f) => plot9.x + 40 + Math.log(f / 19) / Math.log(21000 / 19) * (plot9.width - 56);
    await page.mouse.move(plot9.x + plot9.width / 2, plot9.y - 30);
    await page.mouse.move(over9(1000), plot9.y + plot9.height / 2, { steps: 4 });
    assert.equal(await state(() => document.querySelector("dialog[open]").dataset.st), "1.04 KHZ · 0.00 DB RELATIVE TO INPUT", "the bench reads the point under the pointer at once");
    await bench9.locator("select[aria-label='Test signal']").selectOption("tone");
    await bench9.locator("button", { hasText: "Measure" }).click();
    await page.waitForFunction(() => /THD/.test(document.querySelector("dialog[open] .bench-stats").textContent), null, { timeout: 30000 });
    await page.mouse.move(plot9.x + 40 + (plot9.width - 56) * 0.25, plot9.y + plot9.height / 2, { steps: 4 });
    assert.equal(await state(() => document.querySelector("dialog[open]").dataset.st), "H3 · 3.00 KHZ · NOTHING MEASURED", "an empty path leaves no third harmonic to read");
    await page.mouse.move(800, 880);
    await close();
    // An export renders the selected pattern, and says that pattern's length even while another one plays to its end.
    await state(() => {
      const P = App.P; P.bpm = 40; P.pats[0].bars = 1; P.pats[1].bars = 2;
      for (const p of [0, 1]) P.tracks[0].clips[p] = [{ s: 0, n: 36, l: 1, v: 0.9, p: 1 }];
      App.select(0, 0); App.commit(); App.refresh(); App.Seq.play(); App.select(0, 1);
    });
    assert.ok(await state(() => App.Seq.queued() === 1 && App.Seq.pos?.pat !== 1), "pattern B waits while A plays");
    const [wav9] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), state(() => App.file("wav"))]);
    await page.waitForFunction(() => /WAV EXPORTED/.test(document.querySelector(".st-m").textContent), null, { timeout: 60000 });
    const said9 = await state(() => document.querySelector(".st-m").textContent);
    await state(() => App.Seq.stop());
    const bytes9 = require("fs").readFileSync(await wav9.path());
    let at9 = 12;
    while (bytes9.toString("ascii", at9, at9 + 4) !== "data") at9 += 8 + bytes9.readUInt32LE(at9 + 4);
    const seconds9 = bytes9.readUInt32LE(at9 + 4) / 6 / bytes9.readUInt32LE(24), told9 = said9.match(/PATTERN B · ([\d.]+) S(?: \+ ([\d.]+) S TAIL)?/);
    assert.ok(told9 && +told9[1] === 12 && Math.abs(+told9[1] + +(told9[2] || 0) - seconds9) < 0.06,
      "the WAV of pattern B says B's 12.0 S of music and the file's length: " + said9 + " · file " + seconds9.toFixed(3) + " S");
    // The WAV and loop exports named no file, where the MIDI export does: each names the file it wrote.
    assert.ok(said9.startsWith("WAV EXPORTED · " + wav9.suggestedFilename() + " · PATTERN B · "), "the WAV export names its file: " + said9);
    const [loop9] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), state(() => App.file("loop"))]);
    await page.waitForFunction(() => /LOOP EXPORTED/.test(document.querySelector(".st-m").textContent), null, { timeout: 60000 });
    const looped9 = await state(() => document.querySelector(".st-m").textContent);
    assert.ok(looped9.startsWith("LOOP EXPORTED · " + loop9.suggestedFilename() + " · PATTERN B · "), "the loop export names its file: " + looped9);
    // The loop export said 5.5 S of tail where the WAV export of the same render said 5.6 S TAIL: it left out the fade the
    // WAV ends with. Two renders with the same noise (the reverb is drawn from it) say one tail.
    const tails9 = await state(async () => {
      const random = Math.random, seeded = () => { let x = 7; Math.random = () => (x = (x * 16807) % 2147483647) / 2147483647; };
      App.P.tracks[0].rev = 0.6; App.P.tracks[0].clips[1].push({ s: 31, n: 36, l: 1, v: 0.9, p: 1 }); // a last kick into the reverb
      try { seeded(); const wav = await App.Seq.bounceWav(); seeded(); const loop = await App.Seq.bounceLoop(); return { tail: wav.duration - wav.music, folded: loop.folded }; }
      finally { Math.random = random; }
    });
    assert.ok(tails9.tail > 0.5 && Math.abs(tails9.tail - tails9.folded) < 0.002, "the loop lays over its start the tail the WAV export ends with: " + JSON.stringify(tails9));
    // The song row and the song dialog count the same bars: a bar begun is a bar.
    const song9 = await state(() => {
      const P = App.P; P.bpm = 120; P.pats[0].bars = 1; P.chain = [0, 0]; P.arrangement.slots = [null, { offset: 0, steps: 4, rest: false }];
      App.commit(); App.refresh(); App.Song.open();
      const said = { row: document.querySelector(".mx-len").textContent, dialog: document.querySelector("dialog[open] .arr-summary").textContent };
      document.querySelector("dialog[open]").close();
      return said;
    });
    assert.ok(song9.row === "2 BARS" && / 2 bars /.test(song9.dialog), "a song of a bar and a quarter is two bars in both places: " + JSON.stringify(song9));
    // A 6/8 file clicks the dotted quarter the console counts and clicks; 4/4 a quarter.
    const clicks9 = await state(async () => {
      const read = async () => { const b = new Uint8Array(await App.Seq.midi().arrayBuffer()); for (let i = 0; i < b.length - 7; i++) if (b[i] === 0xff && b[i + 1] === 0x58 && b[i + 2] === 4) return [b[i + 3], 2 ** b[i + 4], b[i + 5]]; };
      App.P.sig = 7; const six = await read(); App.P.sig = 2; const four = await read();
      return { six, four };
    });
    assert.deepEqual(clicks9, { six: [6, 8, 36], four: [4, 4, 24] }, "MIDI clocks per click follow the beat");
    // The MIDI export said only what it took: it says the file it wrote and how long that is, in bars and seconds.
    await state(() => { App.P.song = true; App.commit(); App.refresh(); });
    const [mid9] = await Promise.all([page.waitForEvent("download"), state(() => App.file("mid"))]);
    const midi9 = require("fs").readFileSync(await mid9.path()), ppq9 = midi9.readUInt16BE(12);
    let i9 = 22, end9 = 0; // the conductor track, after its header: the last delta reaches the end of the music
    const vlq9 = () => { let n = 0, b; do { b = midi9[i9++]; n = n * 128 + (b & 127); } while (b & 128); return n; };
    for (let type = 0; type !== 0x2f;) { end9 += vlq9(); assert.equal(midi9[i9++], 0xff, "the conductor track holds meta events only"); type = midi9[i9++]; const len = vlq9(); i9 += len; }
    assert.equal(await state(() => document.querySelector(".st-m").textContent), "MIDI EXPORTED · " + mid9.suggestedFilename() + " · SONG · 2 SLOTS · " +
      Math.ceil(end9 / (4 * ppq9)) + " BARS · " + (end9 / ppq9 * 60 / 120).toFixed(1) + " S", "the MIDI export names its file and says its bars and seconds");
    assert.equal(end9, 5 * ppq9, "a song of a bar and a quarter is that long in the file");
    // Saving the project said how many samples went in, but not where: it names its file, as every export does.
    const [project9] = await Promise.all([page.waitForEvent("download"), state(() => App.file("save"))]);
    assert.ok((await state(() => document.querySelector(".st-m").textContent)).startsWith("PROJECT SAVED · " + project9.suggestedFilename() + " · "),
      "saving the project names its file");
    // The console drew the place the clock had rendered, ahead of the music by the output's latency (0.2 s through a
    // wireless speaker is more than a sixteenth at 120 BPM), and a note played along with the music landed where the clock
    // was. It draws the place heard, by the output timestamp or else the latencies, and places a played note there; with
    // no latency nothing moves. The clock stands still at T for each look.
    const look9 = await state(async () => {
      const P = App.P, ctx = App.E.ctx, frames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      P.song = false; P.swing = 0; P.bpm = 120; P.pats[0].bars = 1; P.tracks[0].clips[0] = []; App.select(0, 0); App.commit(); App.refresh();
      App.Seq.play();
      while (!App.Seq.frame()) await new Promise(r => setTimeout(r, 5));
      const c0 = App.Seq.frame(); // every later step follows this one by a sixteenth
      while (ctx.currentTime < c0.t + 1.1) await new Promise(r => setTimeout(r, 20)); // a second of music, by its own clock
      const k = Math.floor(c0.step + (ctx.currentTime - c0.t) / c0.sd) - 1, T = c0.t + (k - c0.step + 0.4) * c0.sd;
      const look = (window.look9 = async (at, stamp, latency) => {
        Object.defineProperty(ctx, "currentTime", { get: () => at, configurable: true });
        Object.defineProperty(ctx, "outputLatency", { get: () => latency, configurable: true });
        Object.defineProperty(ctx, "baseLatency", { get: () => 0, configurable: true });
        // with no stamp, one like WebKit's: the output at the clock itself, which says nothing of the speakers
        ctx.getOutputTimestamp = () => ({ contextTime: at - stamp - 0.01, performanceTime: performance.now() - 10 });
        await frames();
        const x = (sel) => +/translateX?\(([-\d.]+)px/.exec(document.querySelector(sel).style.transform)[1];
        return { heard: App.heard(), pos: document.querySelector(".tc.pos").textContent, ed: x(".ed-ph"), row: x(".mx-ph") };
      });
      const zero = await look(T, 0, 0), stamp = await look(T, 0.2, 0), ref = await look(T - 0.2, 0, 0), latency = await look(T, 0, 0.2);
      return { T, k, zero, stamp, latency, ref };
    });
    const { T: T9, k: k9 } = look9, at9s = (s) => "A 001." + (Math.floor((s % 16) / 4) + 1) + "." + ((s % 16) % 4 + 1);
    assert.ok(look9.zero.heard === T9 && look9.zero.pos === at9s(k9), "with no latency the place is the clock's: " + JSON.stringify(look9));
    assert.ok(Math.abs(look9.stamp.heard - (T9 - 0.2)) < 0.002 && Math.abs(look9.latency.heard - (T9 - 0.2)) < 1e-9, "the time heard is 0.2 s behind the clock: " + JSON.stringify(look9));
    for (const w of [look9.stamp, look9.latency]) {
      assert.ok(w.pos === at9s(k9 - 2) && w.pos === look9.ref.pos && Math.abs(w.ed - look9.ref.ed) < 1 && Math.abs(w.row - look9.ref.row) < 0.3,
        "0.2 s of latency draws the place of 0.2 s ago: " + JSON.stringify(look9));
    }
    assert.ok(Math.abs(look9.zero.ed - look9.ref.ed) > 20 && Math.abs(look9.zero.row - look9.ref.row) > 1, "the two places are apart: " + JSON.stringify(look9));
    // A key played along with what is heard lands on the step heard: 0.2 s behind T is step k-1, at T step k.
    await page.locator("button.rec.tog:not(.tape)").click();
    await page.keyboard.press("KeyA");
    await state((T) => window.look9(T, 0, 0), look9.T);
    await page.keyboard.press("KeyA");
    const steps9 = await state(() => App.P.tracks[0].clips[0].map(nt => nt.s));
    await page.locator("button.rec.tog:not(.tape)").click();
    await state(() => { const ctx = App.E.ctx; for (const k of ["currentTime", "outputLatency", "baseLatency", "getOutputTimestamp"]) delete ctx[k]; delete window.look9; App.Seq.stop(); });
    assert.deepEqual(steps9, [(k9 - 1) % 16, k9 % 16], "a played note lands on the step heard when the key went down");
    await reset();
  }

  // Files that came in or went out short of something were lost whole, or said nothing of what they left. A project
  // whose sample was neither in the file nor in this browser (the first console saved such files) would not open, nor
  // one whose sample would not decode here; saving with a sample gone from this browser refused the whole project, and
  // the band's backup with it; a band backup opened on the console became a blank project. Of several files dropped,
  // those past the last pad, a second on a sampler and one that would not decode went unsaid; on an audio lane one bad
  // file took every other down with it. Pad names lost their accented letters.
  {
    const line10 = () => state(() => document.querySelector(".st-m").textContent);
    const wav10 = (freq) => {
      const sr = 22050, n = 2205, b = Buffer.alloc(44 + n * 2);
      b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
      b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
      for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(9000 * Math.sin(2 * Math.PI * freq * i / sr)), 44 + 2 * i);
      return b.toString("base64");
    };
    const broken10 = Buffer.from("no sound in here, only words".repeat(8)).toString("base64");
    // What the system does with files dragged in: over the element at the middle of the target, then let go there.
    const drop10 = (selector, files) => state(({ selector, files }) => {
      const r = document.querySelector(selector).getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, dt = new DataTransfer();
      for (const f of files) dt.items.add(new File([Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))], f.name, { type: "audio/wav" }));
      const at = document.elementFromPoint(x, y);
      for (const type of ["dragenter", "dragover", "drop"]) at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
    }, { selector, files });
    const open10 = async (name, text) => {
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"), state(() => { App.file("open"); })]);
      await chooser.setFiles({ name, mimeType: "application/json", buffer: Buffer.from(text) });
    };
    await page.mouse.click(5, 5);
    const here10 = await state(() => {
      const b = new AudioBuffer({ length: 2400, sampleRate: 48000 }); b.getChannelData(0).fill(0.3);
      App.P.tracks[7].smp.id = App.addBuffer("HERE", b); App.P.name = "BEFORE"; App.commit();
      return App.P.tracks[7].smp.id;
    });
    // A sample that is nowhere, and one in the file that will not decode under an ID this browser keeps for other audio.
    const holes10 = await state(({ here, broken }) => {
      const P = App.newProject(); P.name = "HOLES"; P.tracks[1].clips[0] = [{ s: 0, n: 40, l: 2, v: 0.8, p: 1 }];
      P.tracks[6].smp.id = "gone00000000"; P.tracks[7].smp.id = here;
      return JSON.stringify({ ...P, samples: [{ id: here, name: "BROKEN", type: "audio/wav", data: broken }] });
    }, { here: here10, broken: broken10 });
    await open10("holes.musiclab.json", holes10);
    await page.waitForSelector("dialog[open] .confirm-action");
    assert.match(await state(() => document.querySelector("dialog[open] .dlg-facts").textContent), /Missing1 sample is not in the file · 07 SAMPLE A STAYS EMPTY/, "the dialog says what the file lacks");
    await page.locator("dialog[open] .confirm-action").click();
    await page.waitForFunction(() => App.P.name === "HOLES");
    assert.equal(await line10(), "OPENED HOLES · 1 SAMPLE NOT IN THE FILE: 07 SAMPLE A STAYS EMPTY · 1 SAMPLE THIS BROWSER CANNOT DECODE: 08 SAMPLE B STAYS EMPTY", "it opens and says what stays empty");
    assert.deepEqual(await state((here) => [App.P.tracks[1].clips[0].length, App.P.tracks[7].smp.id !== here, App.samples.has(App.P.tracks[7].smp.id)], here10), [1, true, false],
      "the notes are there, and the place whose audio would not decode does not play the other audio kept under its ID");
    // Saved with both samples gone from this browser: the file keeps the notes and the places, and says what it lacks.
    const [kept10] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Control+s")]);
    assert.equal(await line10(), "PROJECT SAVED · " + kept10.suggestedFilename() + " · 0 SAMPLES INCLUDED · 2 SAMPLES MISSING IN THIS BROWSER: 07 SAMPLE A, 08 SAMPLE B STAY EMPTY", "saving goes ahead and says what is missing");
    const file10 = JSON.parse(require("fs").readFileSync(await kept10.path(), "utf8"));
    assert.deepEqual([file10.tracks[1].clips[0].length, file10.tracks[6].smp.id, file10.samples.length], [1, "gone00000000", 0], "the file holds the notes and the place");
    await page.keyboard.press("Control+z");
    assert.equal(await state(() => App.P.name), "BEFORE", "the project it replaced comes back with undo");
    // A band backup is not opened as a blank project, nor is a file that is not a project or is cut short.
    await open10("Pocket Band – záloha.json", JSON.stringify({ ...JSON.parse(holes10), name: "POCKET BAND – ZÁLOHA", samples: [], bandShelf: [{ slot: 0, project: JSON.parse(holes10) }] }));
    await page.waitForFunction(() => / · NOTHING CHANGED$/.test(document.querySelector(".st-m").textContent));
    assert.equal(await line10(), "Pocket Band – záloha.json · A POCKET BAND BACKUP · RESTORE IT IN THE BAND: KIDS › PÍSNIČKY › HOLD ZÁLOHA · NOTHING CHANGED");
    await open10("other.json", '{"hello":1}');
    await page.waitForFunction(() => document.querySelector(".st-m").textContent === "other.json · NOT A MUSICLAB PROJECT · NOTHING CHANGED");
    await open10("cut.musiclab.json", holes10.slice(0, 200));
    await page.waitForFunction(() => document.querySelector(".st-m").textContent === "cut.musiclab.json · DAMAGED OR CUT SHORT · NOTHING CHANGED");
    assert.ok(await state(() => App.P.name === "BEFORE" && !document.querySelector("dialog[open]")), "and nothing changed");
    // A project dropped with audio opened alone and left the audio out unsaid: its dialog names it and where audio goes.
    const json10 = Buffer.from(holes10).toString("base64");
    await drop10("#mx", [{ name: "holes.musiclab.json", b64: json10 }, { name: "kick.wav", b64: wav10(100) }]);
    await page.waitForSelector("dialog[open] .confirm-action");
    assert.match(await state(() => document.querySelector("dialog[open] .dlg-facts").textContent), /Left outkick\.wav · audio goes onto a track, a pad or an audio lane, dropped without a project/);
    await page.locator("dialog[open]").getByRole("button", { name: "Cancel", exact: true }).click();
    // Four files on pad 7 of eight: the name keeps its letters (given decomposed, as a Mac writes it), the file that will
    // not decode and the one past the last pad are said, and the whole drop is one undo step.
    await state(() => { App.select(0, 0); App.P.sel.pad = 6; App.Dv.build(); });
    await drop10('#dv .pd[data-note="42"]', [{ name: "Šťastný_bubeník.wav", b64: wav10(220) }, { name: "broken.wav", b64: broken10 }, { name: "hat.v2.wav", b64: wav10(880) }, { name: "late.wav", b64: wav10(440) }]);
    await page.waitForFunction(() => /UNDO REVERTS$/.test(document.querySelector(".st-m").textContent));
    assert.equal(await line10(), "2 FILES LOADED ONTO PADS 7 TO 8 OF 01 DRUMS · CANNOT DECODE broken.wav · 1 FILE LEFT OUT · NO PAD AFTER 8 · UNDO REVERTS", "the drop says what did not land and why");
    assert.deepEqual(await state(() => App.P.tracks[0].kit.pads.slice(6).map(p => p.name)), ["ŠŤASTNÝ", "HAT V2"], "pad names keep their letters");
    await page.keyboard.press("Control+z");
    assert.deepEqual(await state(() => App.P.tracks[0].kit.pads.slice(6).map(p => p.name)), ["RIM", "BLIP"], "one undo takes the drop back");
    // Two files on a sampler: it holds the first, and says the second was left out.
    await state(() => { App.select(6, 0); });
    await drop10("#dv .wv", [{ name: "one.wav", b64: wav10(330) }, { name: "two.wav", b64: wav10(660) }]);
    await page.waitForFunction(() => /UNDO REVERTS$/.test(document.querySelector(".st-m").textContent));
    assert.equal(await line10(), "ONE LOADED INTO 07 SAMPLE A · 1 FILE LEFT OUT · A SAMPLER HOLDS ONE SOUND · UNDO REVERTS");
    // On an audio lane the files that decode are placed and the one that does not is named; a file let go beside every
    // target of an open dialog says it landed nowhere.
    await state(() => App.AudioStudio.open());
    const lane10 = () => state(() => App.P.audio.regions.length);
    const before10 = await lane10();
    await drop10("canvas.ast-timeline", [{ name: "a.wav", b64: wav10(200) }, { name: "bad.wav", b64: broken10 }, { name: "b.wav", b64: wav10(300) }]);
    await page.waitForFunction(() => / · UNDO REVERTS$/.test(document.querySelector("dialog[open] .ast-status")?.textContent));
    assert.match(await state(() => document.querySelector("dialog[open] .ast-status").textContent), /^2 FILES PLACED ON \d\d .+ AT [\d.]+ · CANNOT DECODE bad\.wav · UNDO REVERTS$/);
    assert.equal(await lane10(), before10 + 2, "the two that decode are on the lane");
    await drop10("dialog[open] .ast-toolbar", [{ name: "c.wav", b64: wav10(500) }]);
    assert.equal(await line10(), "NOTHING LOADED · WITH A DIALOG OPEN, DROP AUDIO ON AN OUTLINED TARGET");
    // Ctrl/Cmd S in a dialog was the browser's Save Page: it saves the project, and the dialog's strip says what it wrote.
    // An editor holding a draft saves nothing and says what is not applied yet.
    const [inDialog10] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Control+s")]);
    await page.waitForFunction(() => /^PROJECT SAVED · /.test(document.querySelector("dialog[open]")?.dataset.notice || ""));
    const strip10 = await state(() => document.querySelector("dialog[open]").dataset.notice);
    assert.ok(strip10.startsWith("PROJECT SAVED · " + inDialog10.suggestedFilename() + " · ") && strip10 === await line10(), strip10);
    // Ctrl/Cmd O was the browser's Open File: from a dialog too it is the console's Open, which asks before it replaces.
    const [pick10] = await Promise.all([page.waitForEvent("filechooser"), page.keyboard.press("Control+o")]);
    await pick10.setFiles({ name: "holes.musiclab.json", mimeType: "application/json", buffer: Buffer.from(holes10) });
    await page.waitForFunction(() => document.querySelector("dialog[open]")?.getAttribute("aria-label") === "Open project?");
    await page.locator("dialog[open]").getByRole("button", { name: "Cancel", exact: true }).click();
    await close();
    await state(() => App.Harmony.open());
    await page.locator("dialog[open]").getByRole("button", { name: "Insert", exact: true }).click();
    let saved10 = 0; const count10 = () => saved10++; page.on("download", count10);
    await page.keyboard.press("Control+s"); await page.waitForTimeout(400); page.off("download", count10);
    assert.deepEqual([saved10, await state(() => document.querySelector("dialog[open]").dataset.notice)], [0, "NOTHING SAVED · NOT APPLIED YET: THE CHORDS AND TRACK ASSIGNMENTS · APPLY CHORDS KEEPS THEM · THEN CTRL/CMD S"]);
    // Nor does Ctrl/Cmd O or a project dropped on it close the editor unapplied: the draft stays, and the strip says so.
    let picked10 = 0; const chose10 = () => picked10++; page.on("filechooser", chose10);
    await page.keyboard.press("Control+o");
    assert.equal(await state(() => document.querySelector("dialog[open]").dataset.notice), "NOTHING OPENED · NOT APPLIED YET: THE CHORDS AND TRACK ASSIGNMENTS · APPLY CHORDS KEEPS THEM · THEN CTRL/CMD O");
    await drop10("dialog[open] .dlg-buttons", [{ name: "holes.musiclab.json", b64: json10 }]);
    await page.waitForFunction(() => / NOT OPENED · /.test(document.querySelector("dialog[open]")?.dataset.notice || ""));
    assert.equal(await state(() => document.querySelector("dialog[open]").dataset.notice), "holes.musiclab.json NOT OPENED · NOT APPLIED YET: THE CHORDS AND TRACK ASSIGNMENTS · APPLY CHORDS KEEPS THEM · THEN OPEN IT AGAIN");
    await page.waitForTimeout(400); page.off("filechooser", chose10);
    assert.deepEqual([picked10, await state(() => document.querySelector("dialog[open]")?.dirty?.())], [0, "THE CHORDS AND TRACK ASSIGNMENTS · APPLY CHORDS KEEPS THEM"], "the editor and its draft stay");
    await close();
    // Ctrl/Cmd S while a value is typed was the browser's too: what was typed is committed, and the file takes it.
    await page.getByRole("button", { name: "Rename project" }).click();
    await page.keyboard.type("TYPED NAME");
    const [typed10] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Control+s")]);
    assert.deepEqual([await state(() => App.P.name), /^TYPED.NAME\.musiclab\.json$/.test(typed10.suggestedFilename())], ["TYPED NAME", true]);
    // The band's backup went nowhere when one recorded voice had gone from the browser, and a backup missing one would not
    // restore: both go ahead now, and say how many voices stayed behind.
    const bands10 = await page.context().browser().newContext({ viewport: { width: 1100, height: 620 }, acceptDownloads: true });
    try {
      const p = await bands10.newPage();
      await p.goto(bandAt()); await onDesk(p);
      await p.evaluate(async () => {
        const voice = new AudioBuffer({ length: 4800, sampleRate: 48000 }); voice.getChannelData(0).fill(.2);
        const id = await App.storeBuffer("MY VOICE", voice);
        App.P.tracks[App.KidsMusic.tracks[3]].smp.id = id; App.commit();
        const d = App.Kids.dispatch; d("track", 3); d("stamp", 2, 0); d("save"); d("new"); d("track", 4); d("stamp", 4, 4); d("save");
        App.samples.delete(id);
        await new Promise((done, fail) => { const r = indexedDB.open("musiclab3"); r.onerror = () => fail(r.error); r.onsuccess = () => { const t = r.result.transaction("smp", "readwrite"); t.objectStore("smp").delete(id); t.oncomplete = () => { r.result.close(); done(); }; }; });
      });
      const [backup10, said10] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), p.evaluate(() => App.Kids.dispatch("backup"))]);
      assert.equal(said10, "Záloha je stažená: 2 písničky · 1 nahraný hlas v ní chybí.");
      const shelf10 = require("fs").readFileSync(await backup10.path(), "utf8");
      assert.deepEqual([JSON.parse(shelf10).bandShelf.length, JSON.parse(shelf10).samples.length], [2, 0], "both songs are in the file");
      const q = await page.context().browser().newPage({ viewport: { width: 1100, height: 620 } });
      try {
        await q.goto(bandAt()); await onDesk(q);
        const back10 = await q.evaluate(async (text) => App.Kids.dispatch("restoreBackup", new File([text], "zaloha.json", { type: "application/json" })), shelf10);
        assert.equal(back10, "Písničky ze zálohy jsou na poličce: 1 a 2 · 1 nahraný hlas se nepodařilo načíst.", "the songs come back, and the voice that did not is said");
      } finally { await q.context().close(); }
    } finally { await bands10.close(); }
    await reset();
  }
  {
    // An idle console drew all five SIGNAL displays on every frame of silence, a third of a slow phone's time spent on
    // pictures that did not change. Once silence has settled they rest: what they show is what a frame would draw, and a
    // sound wakes them.
    const idle11 = await page.context().browser().newContext({ viewport: { width: 1366, height: 768 } });
    try {
      const p = await idle11.newPage();
      await p.goto(page.url()); await p.waitForFunction(() => App.P && document.querySelector("#sg canvas"));
      await p.evaluate(() => {
        window.sgDraws = 0;
        const C = CanvasRenderingContext2D.prototype;
        for (const k of ["fillRect", "putImageData", "drawImage", "stroke", "fillText"]) { const f = C[k]; C[k] = function (...a) { if (this.canvas.closest("#sg")) window.sgDraws++; return f.apply(this, a); }; }
        App.audio();
      });
      const draws = () => p.evaluate(() => window.sgDraws);
      let rested = false;
      for (let i = 0; i < 60 && !rested; i++) { const n = await draws(); await p.waitForTimeout(500); rested = n > 0 && (await draws()) === n; }
      assert.ok(rested, "the SIGNAL displays rest in settled silence");
      // To a shade: WebKit's canvas gives a column that has been moved some hundred times one unit more of blue.
      const apart = await p.evaluate(async () => {
        const pixels = () => [...document.querySelectorAll("#sg canvas")].map(c => c.getContext("2d").getImageData(0, 0, c.width, c.height).data), still = pixels();
        await new Promise(r => { App.Sg.sync(); requestAnimationFrame(() => requestAnimationFrame(r)); }); // drawn once more from silence
        return pixels().map((now, i) => (now.length === still[i].length ? now.reduce((most, v, k) => Math.max(most, Math.abs(v - still[i][k])), 0) : -1));
      });
      assert.ok(apart.length === 5 && apart.every(d => d >= 0 && d <= 2), "a resting display shows what a frame of silence draws: " + apart);
      const before = await draws();
      await p.evaluate(() => App.E.play(1, 60, 0.9));
      await p.waitForFunction(n => window.sgDraws > n, before, { timeout: 4000 });
    } finally { await idle11.close(); }
    // Every picture that hopped on a beat asked the page for its animations, and every member on stage measured itself:
    // each of those laid the whole desk out again, many times a beat (the band at a laptop's size fell to 4 frames a second).
    const band11 = await page.context().browser().newContext({ viewport: { width: 1366, height: 768 } });
    try {
      const p = await band11.newPage();
      await p.goto(bandAt()); await onDesk(p);
      await p.evaluate(async () => {
        await Promise.all(App.KidsWorld.groups.map((_, g) => App.KidsWorld.hurry(g)));
        const d = App.Kids.dispatch;
        for (let t = 0; t < App.KidsMusic.tracks.length; t++) { d("track", t); for (let c = 0; c < 8; c++) d("stamp", (c + t) % 3, c); }
        d("track", 0);
        // Only a hop counts: a scene the members act out may measure where they stand, once a scene.
        window.measured11 = 0; const by = /(?:^|\s)(?:at )?(?:act|bop)(?: \(|@)/m;
        for (const k of ["getAnimations", "getBoundingClientRect"]) { const f = Element.prototype[k]; Element.prototype[k] = function (...a) { if (App.Seq.playing && by.test(new Error().stack)) window.measured11++; return f.apply(this, a); }; }
        window.hops11 = 0;
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (...a) { const x = animate.apply(this, a); queueMicrotask(() => { if (x.id === "kv-bop" || x.id === "kv-act") window.hops11++; }); return x; };
        d("play");
      });
      await p.waitForFunction(() => window.hops11 > 20, null, { timeout: 8000 });
      await bandKey(p, "stage").first().click();
      await p.evaluate(() => { window.hops11 = 0; });
      await p.waitForFunction(() => window.hops11 > 20, null, { timeout: 8000 });
      assert.equal(await p.evaluate(() => { App.Kids.dispatch("play"); return window.measured11; }), 0, "the band hops on the desk and on stage without measuring the page");
    } finally { await band11.close(); }
  }
  {
    // Fresh eyes at a laptop: the mouse's right button deleted notes, and put a lane's value back, without a word on the
    // status line, where a held finger said what it took; the PHASE figure smeared, the display's fade leaving its last
    // few values under the new one; FIND listed the master's two whole-mix sends as one cut line, SEND THE WHOLE DRY MIX
    // TO …, and its three EQ bands as a single MASTER EQ, so MID and LOW could not be found.
    await reset();
    await state(() => { App.P.tracks[0].clips[0] = Array.from({ length: 9 }, (_, s) => ({ s, n: 39, l: 1, v: s === 8 ? 0.5 : 0.8, p: 1 })); App.select(0, 0); App.commit(); App.refresh(); });
    const at12 = (step) => cell(step, 3);
    let c12 = await at12(2);
    await page.mouse.click(c12.x, c12.y, { button: "right" });
    assert.equal(await saidNow(), "HAT AT 1.1.3 DELETED · UNDO REVERTS", "a right-click says which note it took");
    const [from12, to12] = [await at12(4), await at12(6)];
    await page.mouse.move(from12.x, from12.y); await page.mouse.down({ button: "right" });
    await page.mouse.move(to12.x, to12.y, { steps: 6 }); await page.mouse.up({ button: "right" });
    assert.equal(await saidNow(), "3 NOTES DELETED FROM 01/A · UNDO REVERTS", "a right-drag says how many");
    const lane12 = await state(() => { const r = document.querySelector("#ed canvas").getBoundingClientRect(); return r.bottom - 4; });
    c12 = await at12(8);
    await page.mouse.click(c12.x, lane12, { button: "right" });
    assert.equal(await saidNow(), "VELOCITY AT 1.3.1 BACK TO 80% · UNDO REVERTS", "a lane put back by the right button says so");
    assert.deepEqual(await state(() => App.P.tracks[0].clips[0].map(n => n.s + ":" + n.v).join(" ")), "0:0.8 1:0.8 3:0.8 7:0.8 8:0.8");
    await page.keyboard.press("Control+k");
    const find12 = page.getByRole("combobox", { name: "Search commands" });
    const labels12 = async (query) => { await find12.fill(query); return state(() => [...document.querySelectorAll(".find-option strong")].map(s => s.textContent)); };
    const sends12 = await labels12("send");
    assert.ok(["MIX DELAY SEND", "MIX REVERB SEND", "DELAY SEND", "REVERB SEND"].every(l => sends12.includes(l)) && new Set(sends12).size === sends12.length, "the four sends read apart: " + sends12.join(", "));
    const eq12 = await labels12("master eq");
    assert.ok(["MASTER EQ LOW", "MASTER EQ MID", "MASTER EQ HIGH"].every(l => eq12.includes(l)), "each master EQ band is found: " + eq12.join(", "));
    await close();
    // The PHASE figure, made to change on every frame: once drawn, only the newest one stands where it is written.
    const ghost12 = await state(() => new Promise((done) => {
      const proto = CanvasRenderingContext2D.prototype, fill = proto.fillText;
      let phase = null, n = 0;
      const end = (v) => { proto.fillText = fill; clearTimeout(late); done(v); }, late = setTimeout(() => end(-1), 6000);
      proto.fillText = function (t, x, y, ...rest) {
        if (t === "PHASE") phase = this.canvas;
        if (this.canvas !== phase || !/^(?:[+-]\d\.\d\d|--)$/.test(t)) return fill.call(this, t, x, y, ...rest);
        t = ++n % 2 ? "+0.11" : "-0.88";
        fill.call(this, t, x, y, ...rest);
        if (n < 8) return;
        // What stands there now, against the same figure written again on a clean ground by the same canvas.
        const w = Math.ceil(this.measureText(t).width) + 2, h = Math.ceil(parseFloat(/([\d.]+)px/.exec(this.font)[1])) + 2, box = [Math.floor(x) - w + 1, Math.floor(y) - 1, w, h];
        const shown = this.getImageData(...box);
        this.save(); this.fillStyle = App.C.pn; this.fillRect(...box); this.restore();
        fill.call(this, t, x, y);
        const a = shown.data, b = this.getImageData(...box).data;
        this.putImageData(shown, box[0], box[1]);
        let off = 0;
        for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 24) off++;
        end(off);
      };
      App.E.play(1, 48, 0.9, undefined, 1); // a sound keeps the displays drawing
    }));
    assert.equal(ghost12, 0, "the PHASE figure stands on a clean ground (-1: the display never drew it)");
  }
  // A review found: with motion reduced, the playing piece's ring on the desk still breathed, because the rule that
  // stops it lost to the ring's own, more specific selector.
  {
    const calm = await page.context().browser().newPage({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce" });
    try {
      const at = new URL(page.url()); at.search = "?kids"; at.hash = "";
      await calm.goto(at.href);
      await calm.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-pattern"));
      const rings = () => calm.evaluate(() => [".kv-pattern:not(.kv-letter-zone)", ".kv-chain-turn", ".kv-chain-print i"].map((sel) => {
        const el = document.querySelector("#kids-root " + sel); if (!el) return sel + " missing";
        el.classList.add("sounding"); const name = getComputedStyle(el, "::after").animationName; el.classList.remove("sounding");
        return name;
      }));
      assert.deepEqual(await rings(), ["none", "none", "none"], "with motion reduced no ring breathes");
      await calm.emulateMedia({ reducedMotion: "no-preference" });
      assert.deepEqual(await rings(), ["kv-breathe", "kv-breathe", "kv-breathe"], "and every ring breathes when motion is allowed");
    } finally { await calm.close(); }
  }
  // Firefox left the console's letter-spacing out of a closed list's width yet drew it, so a dialog list showing its
  // longest choice ended in "…" there (Groove's CAPTURE INPUT read PAD / KEYS / MI…, the EQ's BAND list BAND…).
  for (const open of ["App.Groove.open()", "App.ParametricEQ.open()"]) {
    await close();
    await state(code => { (0, eval)(code); }, open);
    const short = await state(() => [...[...document.querySelectorAll("dialog[open]")].pop().querySelectorAll("select:not([size])")].filter(s => s.offsetWidth).map(s => {
      const cs = getComputedStyle(s), probe = document.body.appendChild(document.createElement("span"));
      Object.assign(probe.style, { position: "absolute", visibility: "hidden", whiteSpace: "pre", fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, letterSpacing: cs.letterSpacing, textTransform: cs.textTransform });
      const need = Math.max(...[...s.options].map(o => { probe.textContent = o.text; return probe.getBoundingClientRect().width; }));
      probe.remove();
      const room = s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      return need > room + 1 ? s.getAttribute("aria-label") + " needs " + need.toFixed(1) + " px, has " + room.toFixed(1) : "";
    }).filter(Boolean));
    assert.deepEqual(short, [], open + ": every choice of a closed list fits it");
  }
  await close();
  // Edits that changed the project and left the status line silent: a pad renamed from its menu or by a double-click on
  // its row in the editor, an automation point added with Enter or deleted, a curve written by SHAPE or turned between
  // linear and step, and a controller assignment removed in MIDI CONNECTIONS.
  {
    await close();
    const said = () => state(() => document.querySelector(".st-m").textContent);
    const hush = () => state(() => { document.querySelector(".st-m").textContent = ""; });
    const frames = () => state(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await state(() => {
      let ti = App.P.tracks.findIndex(t => t.kind === "kit");
      if (ti < 0) { ti = 0; App.P.tracks[0].kind = "kit"; App.commit(); App.refresh(); }
      App.select(ti); App.Workspace.focus("");
    });
    const pad = page.locator(".pd.dg").nth(1), i = await pad.evaluate(e => +e.dataset.note - 36);
    const was = await state(j => App.P.tracks[App.P.sel.t].kit.pads[j].name, i);
    await hush();
    await pad.click({ button: "right" });
    await page.locator(".mn").getByRole("menuitem", { name: "Rename" }).click();
    await page.locator("input.ed").fill("TESTPAD"); await page.keyboard.press("Enter");
    assert.equal(await said(), "PAD " + (i + 1) + " " + was + " RENAMED TESTPAD", "a pad renamed from its menu says so");
    await state(() => App.Workspace.focus("ed")); await frames();
    const grid = await page.locator("#ed canvas").first().boundingBox();
    let typed = null;
    for (let y = 24; y < grid.height - 10 && typed === null; y += 12) {
      await page.mouse.dblclick(grid.x + 12, grid.y + y);
      if (await page.locator("input.ed").count()) typed = await page.locator("input.ed").inputValue();
    }
    assert.ok(typed !== null, "a double-click on a pad's row in the editor opens its name");
    await hush();
    await page.locator("input.ed").fill("EDGEPAD"); await page.keyboard.press("Enter");
    assert.match(await said(), new RegExp("^PAD \\d+ " + typed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " RENAMED EDGEPAD$"), "and a pad renamed there says so");
    await state(() => App.Automation.open()); await frames();
    await page.locator(".auto-panel canvas").first().focus();
    await hush(); await page.keyboard.press("Enter");
    assert.match(await said(), / POINT (ADDED|SET) AT \d+\.\d+\.\d+ · .+ · UNDO REVERTS$/, "a point added with Enter says where and at what value");
    await hush(); await page.keyboard.press("Delete");
    assert.match(await said(), / POINT AT \d+\.\d+\.\d+ DELETED · UNDO REVERTS$/, "a point deleted says where it was");
    await hush();
    await page.getByRole("button", { name: "Shape", exact: true }).click();
    await page.getByRole("button", { name: "Write whole lane", exact: true }).click();
    assert.match(await said(), /^[A-Z]+ WRITTEN ON THE .+ CURVE OF \d\d\/[A-H] · \d+ TO \d+%( · \d+ CYCLES)? · UNDO REVERTS$/, "a curve written by SHAPE says what and where");
    await hush();
    await page.getByRole("button", { name: "Curve interpolation", exact: true }).click();
    await page.locator(".mn").getByRole("menuitem", { name: "step" }).click();
    assert.match(await said(), / CURVE OF \d\d\/[A-H] NOW STEP · UNDO REVERTS$/, "a curve turned to steps says so");
    await state(() => App.Automation.close());
    await close();
    await state(() => { App.P.midiIO.bindings.push({ port: "test", ch: 0, cc: 7, ti: 0, key: "vol" }); App.commit(); App.MidiIO.open(); });
    await hush();
    await page.locator("dialog[open]").getByRole("button", { name: "Remove", exact: true }).last().click();
    assert.match(await said(), /^ASSIGNMENT CC 7 › 01 .+ \/ .+ REMOVED · UNDO REVERTS$/, "a controller assignment removed says which");
    await close();
  }
  // The sample editor's Equal slices, + Slice and − Slice changed the slice map and said nothing: each now says what it
  // did, where and how many slices there are, in the editor's own status as its other actions do.
  {
    await close();
    await state(() => {
      const b = new AudioBuffer({ length: 48000, sampleRate: 48000 }); b.getChannelData(0).fill(0.2);
      Object.assign(App.P.tracks[6].smp, { id: App.addBuffer("SLICED", b), mode: 1, slices: 4, markers: [], st: 0, en: 1, warpSource: "", warpSpec: null });
      App.select(6, 0); App.commit(); App.refresh(); App.AudioStudio.editSample(6);
    });
    const editor = page.locator("dialog[open]"), status = () => editor.locator(".ast-status").textContent();
    await editor.getByRole("button", { name: "Equal slices", exact: true }).click();
    assert.equal(await status(), "4 EQUAL SLICES · UNDO REVERTS", "Equal slices says so");
    await editor.getByRole("button", { name: "+ Slice", exact: true }).click();
    assert.equal(await status(), "BOUNDARY 1 ADDED AT 0.125 S · 5 SLICES · UNDO REVERTS", "+ Slice says where the new boundary stands");
    await editor.getByRole("button", { name: "− Slice", exact: true }).click();
    assert.equal(await status(), "BOUNDARY 1 AT 0.125 S REMOVED · 4 SLICES · UNDO REVERTS", "− Slice says which boundary went");
    assert.deepEqual(await state(() => [App.P.tracks[6].smp.slices, App.P.tracks[6].smp.markers.map(m => +m.toFixed(3))]), [4, [0.25, 0.5, 0.75]], "and the map is even again");
    await close();
  }
  // Track EQ's EQ on and Band on switches changed what is heard and said nothing: each now says whose EQ, which band
  // and what it is now, as MUTE and CLICK do.
  {
    await close();
    const whose = await state(() => {
      const eq = App.P.rack.strips[0].eq; eq.on = true; eq.bands[0].on = true; App.commit();
      App.select(0, 0); App.ParametricEQ.open(0, 0);
      return App.pad2(1) + " " + App.P.tracks[0].name + " EQ";
    });
    const eqDialog = page.locator("dialog[open]"), line = () => state(() => document.querySelector(".st-m").textContent);
    for (const [button, now] of [["EQ on", " BYPASSED"], ["EQ bypassed", " ON"], ["Band on", " BAND 1 BYPASSED"], ["Band bypassed", " BAND 1 ON"]]) {
      await eqDialog.getByRole("button", { name: button, exact: true }).click();
      assert.equal(await line(), whose + now, button + " says what it did");
    }
    assert.deepEqual(await state(() => [App.P.rack.strips[0].eq.on, App.P.rack.strips[0].eq.bands[0].on]), [true, true], "and both are back on");
    await close();
  }
  // A long hint at 1100 px lost its gestures to the engine's readout (RIGHT-CLICK = RES...): the readout gives way while
  // the hint needs the line, on every screen and not only on a phone, and comes back with a short one.
  {
    const narrow = await page.context().browser().newPage({ viewport: { width: 1100, height: 620 } });
    await narrow.goto(page.url());
    await narrow.waitForFunction(() => document.querySelector("#ed canvas") && document.querySelector(".st-s").textContent.trim());
    const line = (text) => narrow.evaluate(async (text) => {
      App.UI.hint(text); await new Promise((r) => setTimeout(r, 80));
      const h = document.querySelector(".st-h"), s = document.querySelector(".st-s");
      return { whole: h.scrollWidth <= h.clientWidth + 1, readout: getComputedStyle(s).display !== "none", width: h.clientWidth, text: h.textContent.trim() };
    }, text);
    const long = await line("A HINT THAT NEEDS THE LINE · ".repeat(5) + "RIGHT-CLICK = RESET"), short = await line("A SHORT HINT");
    await narrow.close();
    assert.ok(long.whole && !long.readout && /RESET$/.test(long.text), "a long hint has the whole line: " + JSON.stringify(long));
    assert.ok(short.whole && short.readout, "and a short one leaves the readout: " + JSON.stringify(short));
    // On a phone an empty sampler's values led with a reason of 73 letters and lost their value off the line's end: the
    // reason is short now, and an idle value there says why, its name and its value, without the gestures.
    const phone = await page.context().browser().newPage({ viewport: { width: 824, height: 384 } });
    await phone.goto(page.url());
    await phone.waitForFunction(() => document.querySelector("#ed canvas") && document.documentElement.classList.contains("pocket"));
    const idle = await phone.evaluate(async () => {
      const T = App.P.tracks.findIndex((t) => t.kind === "smp"); App.select(T, 0); App.Dv.build(); App.Workspace.focus("dv");
      await new Promise((r) => setTimeout(r, 120));
      const out = [];
      for (const el of document.querySelectorAll("#dv .pm.idle")) {
        if (!el.offsetParent) continue; el.focus(); await new Promise((r) => setTimeout(r, 30));
        const h = document.querySelector(".st-h"); out.push({ whole: h.scrollWidth <= h.clientWidth + 1, text: h.textContent.trim() });
      }
      return out;
    });
    await phone.close();
    assert.ok(idle.length > 10 && idle.every((v) => v.whole && /^NO SAMPLE · LOAD/.test(v.text)), "an empty sampler's values fit a phone's line: " + JSON.stringify(idle.filter((v) => !v.whole).slice(0, 3)));
  }
  console.log("Regressions ·arrow-key moves, untouched values, view outside undo, scheduled notes kept, modular patch finite, mix aligned with stems, last zone, MIDI rests, pieced project files, sample store cleared, input delay, note values, launcher hands the transport back, lists in popups, wheel grid, console number fields, long audio in a sampler, first recording on its frame, transport after a dialog, editor keys from anywhere, reasons on unavailable buttons, typed time unit, idle and lit controls, undo while playing, draft guard, duplicate on the beat, folded rows, song start slot, module wiring, loop export, page turn on drag, pad row menu, no console under a reload into the kids' face, kids' slow tap, unsaved song kept, piece name, replaced kids' sounds reach a browser that kept the old ones, kids' master volume, a recorded voice sings to its next note, console menus that change nothing, a loop kept by Add to song, the TYPE list on a click, every edit reported, reasons on disabled items, undo named after what it undoes, notes in view at 1100 × 620, list marks in their cells, dialog tips, one undo per tap run, PITCH on its octave, the kids' desk before all its sounds, its address and tab, a link pasted into an open tab, still screens rest, a full stage, links with a stray character, work never thrown away, downloads at full level, a shelf that fits, undo under a running loop, a pulse to play along to, a track menu that changes nothing, a manifest per face, offline with the worker and fresh after a deploy, one band per browser, a parents' gate, a count-in, the open song named, a change of order with nothing cut, Zpět of an order, a tick on every beat, the gate on every way out, a way back from a small window, a waiting tab that takes the band, a rename kept, a deletion kept, one copy of a link, sounds that did not come, reasons on every control out of use, SONG CLICK and takes reported, undo of several tracks named, transpose found, the remembered face kept by a takeover, the gate sheet on the waiting screen, a rename undone on the shelf too, a deleted song that says it went, a badge for sounds that did not come, Zpět across a reload, a shelf backup, no silent track jump, a deletion reported, FIND on one Escape, each track's own sound as its reset, copy and paste of notes, a tape that says it rolls, a WAV without its silent tail, hints set apart, recording over the music, menu hints, octaves, FILL beside a selection, the drawn length kept, a loop's true tail, FIND paths, one track EQ, moved notes said, plural bars, a whole song from a slow clock");
};
