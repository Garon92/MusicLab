/* The band on stage and the pictures that play their notes. KAPELA shows everyone with notes in what PLAY plays; each
   picture, on the desk and on the stage, hops on the beats where it has a note and on no other. */
"use strict";
const assert = require("node:assert/strict");
const sizes = [[1100,620],[1280,720],[1366,768],[1600,900],[1920,1080],[2560,1080]];

module.exports = async function kidsStage(reference) {
  const context = await reference.context().browser().newContext({ viewport: { width: 1100, height: 620 } });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.setDefaultTimeout(8000);
  const url = new URL(reference.url()); url.search = "?kids";
  const key = (k, attrs = "") => page.locator('#kids-root [data-k="' + k + '"]' + attrs).filter({ visible: true });
  const cell = (row, col) => key("note", '[data-row="' + row + '"][data-col="' + col + '"]');
  // Every hop is logged with the beat it fell on and what hopped: a source card, a row picture, a note or a member.
  const listen = () => page.evaluate(() => {
    window.hops = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const a = animate.call(this, frames, options), el = this;
      queueMicrotask(() => {
        if (!["kv-bop", "kv-act"].includes(a.id) || !App.Seq.playing) return; // a hop on the desk, a member's own motion on stage
        const pos = App.Seq.pos, member = el.closest(".kv-member"), card = el.closest(".kv-musician"), lane = el.closest(".kv-lane");
        const what = member ? "member " + member.dataset.key : card ? "card " + card.dataset.index : el.closest(".kv-row-pad") ? "pad " + [...lane.parentNode.children].indexOf(lane) : "note " + el.closest(".kv-cell")?.dataset.row + "." + el.closest(".kv-cell")?.dataset.col;
        hops.push({ pat: pos?.pat, beat: Math.floor((pos?.step ?? 0) / 2) % 8, what });
      });
      return a;
    };
  });
  // What should hop on each beat, read from the notes themselves.
  const expected = (pattern, view) => page.evaluate(([pattern, view]) => {
    const M = App.KidsMusic, P = App.P, part = M.part(P), beats = Array.from({ length: 8 }, () => new Set());
    M.tracks.forEach((_, source) => M.grid(P, source, pattern).forEach((cols, row) => cols.forEach((v, col) => {
      if (!v || M.resting(P, source)) return; // a seated player keeps still
      if (view === "stage") beats[col].add("member " + (source < 4 ? source : source + ":" + row));
      else {
        beats[col].add("card " + source);
        if (source === part && pattern === P.sel.p) { beats[col].add("pad " + row); beats[col].add("note " + row + "." + col); }
      }
    })));
    return beats.map(s => [...s].sort());
  }, [pattern, view]);
  const heard = (pattern) => page.evaluate(pattern => {
    const beats = Array.from({ length: 8 }, () => new Set());
    for (const h of hops) if (h.pat === pattern) beats[h.beat].add(h.what);
    return beats.map(s => [...s].sort());
  }, pattern);
  async function playFor(ms) {
    await key("play").click();
    await page.waitForFunction(() => App.Seq.playing);
    await page.waitForTimeout(ms);
    await key("play").click();
    await page.waitForFunction(() => !App.Seq.playing);
  }
  async function layout(label) {
    const issues = await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      const errors = [], root = document.getElementById("kids-root");
      for (const el of [document.documentElement, document.body, root, root.querySelector(".kids-surface"), root.querySelector(".kv-stage")])
        if (el && !el.hidden && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) errors.push((el.id || el.className || el.nodeName) + " overflows");
      for (const el of root.querySelectorAll("button,summary")) {
        if (el.closest("[hidden],[inert]") || !el.getClientRects().length || el.closest("details:not([open])") && !el.closest("summary")) continue;
        const r = el.getBoundingClientRect(), id = el.getAttribute("aria-label") || el.dataset.k;
        if (r.width < 63.95 || r.height < 63.95) errors.push(id + " measures " + r.width.toFixed(1) + "×" + r.height.toFixed(1));
        if (r.x < -.5 || r.y < -.5 || r.right > innerWidth + .5 || r.bottom > innerHeight + .5) errors.push(id + " outside viewport");
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (!el.disabled && (!hit || !el.contains(hit))) errors.push(id + " is covered at the centre");
      }
      return errors;
    });
    assert.deepEqual(issues, [], label + " " + page.viewportSize().width + "×" + page.viewportSize().height + " " + issues.join(", "));
  }
  try {
    await page.goto(url.href);
    await page.waitForFunction(() => App.Kids.active && document.querySelector("#kids-root .kv-cell"));
    await page.mouse.click(5, 5);
    await page.evaluate(() => App.Kids.dispatch("tempo", 3));
    // Desk: a cow and a pig on the farm, a kick and a snare in the drums.
    await key("track", '[data-index="4"]').click(); await cell(0, 0).click(); await cell(1, 2).click();
    await key("track", '[data-index="0"]').click(); await cell(3, 0).click(); await cell(2, 4).click();
    await listen(); await playFor(1900);
    assert.deepEqual(await heard(0), await expected(0, "desk"), "on the desk, each card, row picture and note hops on its own beats");

    // Stage: the same four, standing together. Tapping one plays it.
    await key("stage").click();
    assert.equal(await key("stage").textContent(), "Noty", "the button says where it leads back to");
    assert.deepEqual(await page.locator(".kv-member").evaluateAll(m => m.map(x => x.dataset.key + " " + x.textContent)), ["0 Bubny", "4:0 Kráva", "4:1 Prase"]);
    assert.equal(await page.locator(".kv-stage-scope").textContent(), "Dílek A");
    assert.ok(await key("rhythmTools").count() === 0 && await key("eraser").count() === 0, "tools that write notes rest while the band plays");
    await page.locator('.kv-member[data-key="4:0"]').click();
    await page.waitForFunction(() => App.KidsMusic.levels()[4] > 0.01, null, { timeout: 3000 });
    await listen(); await playFor(1900);
    assert.deepEqual(await heard(0), await expected(0, "stage"), "on stage, each member moves on its own notes");
    // Each moves its own way, and the band grooves to the beat while PLAY runs.
    assert.deepEqual(await page.evaluate(() => [[0, 0], [4, 0], [4, 3], [5, 3], [5, 4], [11, 3]].map(([p, r]) => App.KidsStage.motionOf(p, r))), ["drum", "nod", "stretch", "boing", "turn", "lift"]);
    await key("play").click();
    await page.waitForFunction(() => document.querySelector(".kv-stage").classList.contains("grooving") && getComputedStyle(document.querySelector(".kv-member .kv-member-figure svg")).animationName === "kv-groove");
    await key("play").click();
    await page.waitForFunction(() => !document.querySelector(".kv-stage").classList.contains("grooving"));
    for (const [width, height] of sizes) { await page.setViewportSize({ width, height }); await layout("Stage"); }
    await page.setViewportSize({ width: 1100, height: 620 });
    // They stand as a crowd, not in a grid: the musician on a riser at the back, the farm animals nearer and lower.
    const stand = await page.evaluate(() => ({ riser: !document.querySelector(".kv-stage-riser").hidden, ...Object.fromEntries([...document.querySelectorAll(".kv-member")].map(m => { const r = m.getBoundingClientRect(); return [m.dataset.key, { feet: r.bottom, z: +m.style.zIndex }]; })) }));
    assert.ok(stand["4:0"].feet > stand["0"].feet + 20 && stand["4:0"].z > stand["0"].z && stand.riser, JSON.stringify(stand));
    // When a cow and a rooster play on the same beat, the sun comes up.
    await page.evaluate(() => { App.Kids.dispatch("track", 4); App.Kids.dispatch("stamp", 3, 0); window.scenes = []; const beat = App.KidsStage.beat; App.KidsStage.beat = (...a) => { const r = beat(...a); scenes.push(...r); return r; }; });
    await playFor(600);
    assert.ok(await page.evaluate(() => scenes.includes("sunrise")), "a cow and a rooster on one beat make the sun come up");
    await page.evaluate(() => { App.Kids.dispatch("undo"); });

    // A member held sits down on a chair with its whole collection (or a musician alone): silent in the band and in the
    // file it makes, still on its beats, until a tap stands it up. One step back, and kept with the song.
    const sitting = () => page.evaluate(() => {
      const M = App.KidsMusic, pads = App.P.tracks[M.tracks[4]].kit.pads, level = (g, r) => pads[App.KidsWorld.padIndex(g, r)].lvl;
      return { seated: [...document.querySelectorAll(".kv-member.kv-seated")].map(m => m.dataset.key), resting: M.tracks.flatMap((_, k) => M.resting(App.P, k) ? [k] : []),
        farm: [0, 1, 2, 3, 4, 5].map(r => level(0, r)), neighbour: [0, 1, 2, 3, 4, 5].map(r => level(4, r)), toast: document.querySelector(".kv-flash")?.textContent };
    });
    async function holdMember(k) {
      const b = await page.locator('.kv-member[data-key="' + k + '"]').boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
      try { await page.waitForFunction(k => document.querySelector('.kv-member[data-key="' + k + '"]').classList.contains("holding"), k); await page.waitForTimeout(1000); }
      finally { await page.mouse.up(); }
    }
    const render = () => page.evaluate(async () => {
      const P = App.sanitize(App.P); P.song = 0; await App.restoreSamples(P);
      const { full, cut } = await App.Seq.renderSong({ project: P }); let peak = 0;
      for (let c = 0; c < full.numberOfChannels; c++) for (const v of full.getChannelData(c).subarray(cut)) { if (!Number.isFinite(v)) throw Error("A sample that is not a number"); peak = Math.max(peak, Math.abs(v)); }
      return peak;
    });
    const standing = await page.evaluate(() => JSON.stringify(App.sanitize(App.P)));
    await holdMember("4:0");
    let seat = await sitting();
    assert.deepEqual([seat.seated, seat.resting, seat.farm, seat.neighbour, seat.toast], [["4:0", "4:1"], [4], [0, 0, 0, 0, 0, 0], [.9, .9, .9, .9, .9, .9], "Teď jen bubny!"],
      "the farm sits as one, the collection sharing its strip plays on, and only the drums are left " + JSON.stringify(seat));
    await layout("Seated stage");
    await page.evaluate(() => App.Kids.dispatch("undo"));
    assert.equal(await page.evaluate(() => JSON.stringify(App.sanitize(App.P))), standing, "one Zpět stands the farm up as it was");
    await page.evaluate(() => App.Kids.dispatch("redo"));
    assert.deepEqual((await sitting()).seated, ["4:0", "4:1"]);
    await page.waitForFunction(() => App.KidsMusic.levels()[4] < .002, null, { timeout: 4000 });
    await listen(); await key("play").click(); await page.waitForFunction(() => App.Seq.playing);
    const farmPeak = await page.evaluate(async () => { let peak = 0; const end = performance.now() + 1900; while (performance.now() < end) { peak = Math.max(peak, App.KidsMusic.levels()[4]); await new Promise(requestAnimationFrame); } return peak; });
    await key("play").click(); await page.waitForFunction(() => !App.Seq.playing);
    assert.deepEqual(await heard(0), await expected(0, "stage"), "the drums move on their notes and the seated farm keeps still");
    assert.ok((await heard(0)).flat().length > 0 && farmPeak < .003, "the seated farm is silent while the drums play: " + farmPeak);
    await holdMember("0");
    seat = await sitting();
    assert.deepEqual([seat.resting, seat.toast], [[0, 4], "Sedí: Bubny"]);
    assert.ok(await render() < 1e-4, "a file made while everyone sits is silent");
    await page.locator('.kv-member[data-key="4:0"]').click();
    seat = await sitting();
    assert.deepEqual([seat.seated, seat.resting, seat.farm, seat.toast], [["0"], [0], [.9, .9, .9, .9, .9, .9], "Hraje: Farma"], "a tap stands the farm up " + JSON.stringify(seat));
    await page.waitForFunction(() => App.KidsMusic.levels()[4] > .01, null, { timeout: 3000 }); // and plays its sound
    assert.ok(await render() > .01, "the farm standing is in the file while the drums sit");
    assert.deepEqual(await page.evaluate(() => { const Q = App.sanitize(JSON.parse(JSON.stringify(App.P))); return App.KidsMusic.tracks.flatMap((_, k) => App.KidsMusic.resting(Q, k) ? [k] : []); }), [0], "who sits is kept with the song");
    await page.keyboard.press("Escape");
    assert.deepEqual(await page.locator(".kv-musician.kv-seated").evaluateAll(b => b.map(x => x.dataset.index)), ["0"], "on the desk the drums' card shows the chair");
    await key("track", '[data-index="0"]').click();
    assert.deepEqual([(await sitting()).resting, await page.locator(".kv-musician.kv-seated").count()], [[], 0], "a tap on the card brings the drums back");
    await key("stage").click();

    // A song: the band is everyone in it; while piece A plays, a frog that only has notes in B sits back.
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".kv-stage").isHidden(), true, "Escape leaves the stage");
    await key("pattern", '[data-index="1"]').click();
    await key("track", '[data-index="5"]').click(); await cell(3, 1).click();
    await page.evaluate(() => { App.Kids.dispatch("chain", [0, 1]); App.Kids.dispatch("song", true); });
    await key("stage").click();
    assert.equal(await page.locator(".kv-stage-scope").textContent(), "Celá písnička");
    assert.deepEqual(await page.locator(".kv-member").evaluateAll(m => m.map(x => x.dataset.key)), ["0", "4:0", "4:1", "5:3"]);
    await key("play").click();
    await page.waitForFunction(() => App.Seq.pos?.pat === 0 && document.querySelector('.kv-member[data-key="5:3"]').classList.contains("resting"));
    assert.equal(await page.locator('.kv-member[data-key="4:0"]').evaluate(m => m.classList.contains("resting")), false);
    await page.waitForFunction(() => App.Seq.pos?.pat === 1 && !document.querySelector('.kv-member[data-key="5:3"]').classList.contains("resting") && document.querySelector('.kv-member[data-key="4:0"]').classList.contains("resting"), null, { timeout: 5000 });
    await key("play").click();
    await page.waitForFunction(() => !document.querySelector(".kv-member.resting"));

    // An empty piece: the stage says the band waits for notes and leads back to them.
    await page.evaluate(() => App.Kids.dispatch("song", false));
    await page.keyboard.press("Escape");
    await key("pattern", '[data-index="2"]').click(); await key("stage").click();
    assert.equal(await page.locator(".kv-stage-empty").isVisible(), true);
    await layout("Empty stage");
    await key("stageBack").click();
    assert.equal(await page.locator(".kv-cell").first().isVisible(), true);
    assert.deepEqual(errors, []);
    console.log("Kids stage · the band of a piece and of a song as a crowd on a riser, members resting outside their piece, a held member sitting silent with its collection in the band and in the file until a tap, in one step back, hops on the desk and each member's own motion on stage on its notes, a groove while playing, a scene when two meet, six viewports, empty stage");
  } finally { await context.close(); }
};
