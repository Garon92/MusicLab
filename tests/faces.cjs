"use strict";
// Two faces on one page (main.js): each opens on what both share and its own scripts, and never waits for the other's.
// Those follow in the background; whoever goes over before they are here waits on this face, which says so, and scripts
// that do not come leave this face as it was, with words, and are asked for again on the next try.
const assert = require("node:assert/strict");
const held = require("./held.cjs");
const fs = require("node:fs/promises"), path = require("node:path");

module.exports = async function faces(reference) {
  const docs = path.join(__dirname, "../docs"), html = await fs.readFile(path.join(docs, "index.html"), "utf8");
  // A module that keeps a part of the project is in both faces: a project read without it would lose that part, and the
  // recordings it names would be cleaned away.
  const tags = [...html.matchAll(/<script(?: type="text\/(console|band)")? src="\.\/js\/([a-z0-9-]+\.js)\?v=/g)].map(m => ({ face: m[1], file: m[2] }));
  assert.deepEqual(tags.map(t => t.file).sort(), (await fs.readdir(path.join(docs, "js"))).sort(), "every script is named on the page once");
  for (const t of tags) if (t.face) assert.ok(!/App\.extendProject\(/.test(await fs.readFile(path.join(docs, "js", t.file), "utf8")), t.file + " keeps a part of the project: it belongs to both faces");

  const browser = reference.context().browser(), base = new URL(reference.url()); base.search = ""; base.hash = "";
  const CONSOLE = /\/js\/(panels|workspace|finder|pocket)\.js/, BAND = /\/js\/(kids|kids-view|kids-link|kids-touch)\.js/;
  async function visit(address, scripts, how = "held", context) {
    const own = context || await browser.newContext({ viewport: { width: 1180, height: 820 } }), p = await own.newPage(), errors = [], held = [];
    p.setDefaultTimeout(12000); p.on("pageerror", e => errors.push(e.message));
    let open = false;
    await p.route(scripts, r => open ? r.fallback() : how === "lost" ? r.abort() : void held.push(r));
    await p.goto(base.href + address);
    return { p, errors, held, let: async () => { open = true; for (const r of held.splice(0)) await r.fallback(); }, close: () => own.close() };
  }
  const desk = p => p.waitForFunction(() => App.Kids?.active && !document.getElementById("kids-root").hidden && document.querySelector("#kids-root .kv-cell"));
  const hold = async (p, k) => {
    const b = await p.locator(`#kids-root [data-k="${k}"]:visible`).first().boundingBox();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await held(p); await p.mouse.up();
  };
  const says = (p, text) => p.waitForFunction(t => document.querySelector(".kv-flash.visible")?.textContent === t, text);
  const status = (p, text) => p.waitForFunction(t => document.querySelector("#st .st-m").textContent === t, text);
  // The console, drawn whole, with its keys and its history at work.
  const console_ = async p => {
    await p.waitForSelector("#ed canvas");
    assert.deepEqual(await p.evaluate(() => [!!App.Kids?.active, document.documentElement.classList.contains("face-kids"), document.querySelectorAll("#mx .cl").length, document.querySelectorAll("#fx .pm").length > 5, document.getElementById("app").inert]), [false, false, 64, true, false]);
    const grid = p.locator("#ed canvas"), b = await grid.boundingBox();
    await grid.click({ position: { x: b.width * .34, y: b.height * .24 } });
    await p.waitForFunction(() => App.P.tracks[0].clips[0].length === 1);
    await p.locator("#top .bt").filter({ hasText: "UNDO" }).click();
    await p.waitForFunction(() => App.P.tracks[0].clips[0].length === 0);
    await p.keyboard.press("Control+k"); await p.getByRole("combobox", { name: "Search commands" }).waitFor(); await p.keyboard.press("Escape");
  };

  // The band opens and plays while the console's scripts hang. Rodiče held says that the studio is on its way, and the
  // band goes on; when they come, the console is there, and the band is one press away again.
  {
    const v = await visit("?kids", CONSOLE), { p } = v;
    try {
      await desk(p); await p.waitForFunction(() => !App.whole && document.querySelector('script[type="text/console"]'));
      await p.locator('#kids-root [data-k="play"]:visible').first().click(); await p.waitForFunction(() => App.Seq.playing);
      await hold(p, "lock"); await says(p, "Studio se ještě načítá…");
      assert.deepEqual(await p.evaluate(() => [App.Kids.active, App.Seq.playing]), [true, true], "the band goes on while its parent waits");
      await v.let(); await console_(p); await p.waitForFunction(() => App.whole && !document.querySelector('script[type^="text/"]'));
      await p.locator("#kids-entry").click(); await desk(p);
      assert.deepEqual(v.errors, []);
    } finally { await v.close(); }
  }
  // Without a connection there is no studio to go to: the band says so and stays; back online the same hold leads there.
  {
    const v = await visit("?kids", CONSOLE, "lost"), { p } = v;
    try {
      await desk(p); await hold(p, "lock"); await says(p, "Studio se nenačetlo: zkus to znovu s internetem");
      assert.deepEqual(await p.evaluate(() => [App.Kids.active, document.documentElement.classList.contains("unloaded")]), [true, false], "nothing of the band is missing");
      await v.let(); await hold(p, "lock"); await console_(p);
      assert.deepEqual(v.errors, []);
    } finally { await v.close(); }
  }
  // The console opens while the band's scripts hang. KIDS says it is opening and opens it when they come; a song link
  // that came to the address meanwhile opens its song.
  {
    const v = await visit("", BAND), { p } = v;
    try {
      await console_(p); assert.equal(await p.evaluate(() => !!App.whole), false);
      await p.locator("#top .bt").filter({ hasText: /^FILE$/ }).click(); await p.getByRole("menuitem", { name: /^Export M4A/ }).waitFor(); await p.keyboard.press("Escape"); // m4a.js is both faces'
      await p.locator("#kids-entry").click(); await status(p, "OPENING POCKET BAND…");
      await v.let(); await desk(p);
      const link = await p.evaluate(async () => { const P = App.newProject(); App.KidsMusic.prepare(P); P.name = "ODKAZ"; App.KidsMusic.edit(P, 0, 0, 0, 0); P.chain = [0]; return App.KidsLink.encode(P); });
      assert.deepEqual(v.errors, []);
      const w = await visit("", BAND);
      try {
        await w.p.waitForSelector("#ed canvas"); await w.p.evaluate(code => { location.hash = "s" + code; }, link); await w.let();
        await desk(w.p); await w.p.waitForFunction(() => App.P.name === "ODKAZ"); assert.deepEqual(w.errors, []);
      } finally { await w.close(); }
    } finally { await v.close(); }
  }
  {
    const v = await visit("", BAND, "lost"), { p } = v;
    try {
      await console_(p); await p.locator("#kids-entry").click(); await status(p, "POCKET BAND DID NOT LOAD · CHECK THE CONNECTION AND PRESS KIDS AGAIN");
      assert.equal(await p.evaluate(() => document.documentElement.classList.contains("unloaded")), false, "nothing of the console is missing");
      await v.let(); await p.locator("#kids-entry").click(); await desk(p);
      assert.deepEqual(v.errors, []);
    } finally { await v.close(); }
  }
  // A tab whose band plays elsewhere goes to its own console the same way, with the words on its own screen.
  if (await reference.evaluate(() => !!navigator.locks)) {
    const a = await visit("?kids", /nothing-held/);
    try {
      await desk(a.p);
      const b = await visit("?kids", CONSOLE, "held", a.p.context());
      await b.p.waitForSelector(".kv-away:not([hidden])");
      await hold(b.p, "awayBack"); await b.p.waitForFunction(() => document.querySelector(".kv-away p").textContent === "Studio se ještě načítá…");
      await b.let(); await console_(b.p);
      assert.deepEqual([...a.errors, ...b.errors], []);
    } finally { await a.close(); }
  }
};
