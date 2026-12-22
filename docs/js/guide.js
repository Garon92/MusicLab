/* MUSICLAB · guide — the way to a first beat, for someone who has never seen the console. One line beside FIND and KIDS
   says what to do next, SKIP passes a step and SKIP ALL ends the guide for good, and what the step speaks of is
   outlined. Nothing is written for the person: the beat is their own.
   A step is done by what the project and the transport are now, whatever was used to get there. So a step already done is
   passed over, the steps can be done in any order, and an undo brings its step back.
   It starts by itself once: at the console's first opening in this browser, on an untouched new project, never in the
   band. Whoever has work here already knows the console. FIND runs it again on the open project. At load this file only
   defines App.Guide; main.js calls init() when it has built the console. */
(() => {
  "use strict";
  const UI = App.UI, { h, btn } = UI, { pad2, PATS } = App;
  const SEEN = "musiclab.guide.v1"; // how it ended in this browser: "done", "skipped", or "work" where there was some
  const FEW = 2;       // notes that make a step done: one is a try, two are a rhythm
  const TICK = 150;    // ms between two looks at the project
  const REST = 1200;   // ms without another note or another value before the next step comes, so it never cuts a row short
  const CALM = 400;    // ms since the last press before a panel is turned: the second tap of a double tap lands where it was meant
  const STAY = 12000;  // ms the closing line stays
  const $ = (sel) => document.querySelector(sel);

  let on = false, timer = 0, closing = 0, box = null, text = null, said = "", marks = [], ears = null;
  let skipped = new Set(), at = -1, heard = false, home = 0, begun = 0, sign = "", since = 0, turned = "";
  let pressed = false, touched = -Infinity, keyed = false, news = false;

  const seen = () => { try { return !!localStorage.getItem(SEEN); } catch { return false; } };
  const remember = (how) => { try { localStorage.setItem(SEEN, how); } catch { /* Storage is optional. */ } };
  const phone = () => !!App.Pocket?.on();
  // What a new project is, whatever its name, its place in Projects and what of it is in view.
  const blank = (P) => App.content({ ...App.sanitize(JSON.parse(JSON.stringify(P))), id: undefined, name: undefined });
  const untouched = () => blank(App.P) === blank(App.newProject());

  /* ── what the project holds: `home` is the pattern the beat is made in ── */
  const first = (kind) => App.P.tracks.findIndex((t) => t.kind === kind);
  const notes = (t, n) => (t < 0 ? 0 : App.P.tracks[t].clips[home].filter((x) => n == null || x.n === n).length);
  const total = () => App.P.tracks.reduce((sum, t) => sum + t.clips.reduce((k, c) => k + c.length, 0), 0);
  const sounds = (p = home) => App.P.tracks.some((t) => t.clips[p].length);
  // What DEVICE sets on a track: its instrument's values, the arpeggiator's and the FX module's.
  const device = (T) => {
    const read = (dict, o) => Object.keys(dict).map((k) => o[k]);
    return [T.kind, T.drive, T.dly, T.rev, T.kind === "kit" ? T.kit.pads.map((p) => read(App.DEF.pad, p)) : read(App.DEF[T.kind], T[T.kind]), T.kind === "syn" ? read(App.DEF.arp, T.arp) : ""].join();
  };
  const devices = () => App.P.tracks.map(device);
  const name = (t) => pad2(t + 1) + " " + App.P.tracks[t].name;

  /* ── what a step speaks of ── */
  const play = () => $("#top .ic"), rec = () => $("#top .rec:not(.tape,.samp)");
  const top = (word) => [...document.querySelectorAll("#top .bt")].find((b) => b.textContent.trim() === word);
  // The value one drag of which is heard at once: the filter of a synth, the pitch of a drum.
  const knob = () => $('#dv .pm[data-midi-target="cutoff"]') || $('#dv .pm[aria-label^="TONE PITCH"]');
  // The note grid is drawn, so its rows are no elements to outline: this frame lies over the cells of one row, or of all
  // of them, and the pointer goes through it.
  const frame = h("div.guide-cells", { "aria-hidden": "true" });
  const cells = (row) => {
    const cv = $("#ed .ed-b canvas"), body = cv?.parentNode, r = body?.getBoundingClientRect();
    if (!cv?.clientWidth) return null;
    const T = App.P.tracks[App.P.sel.t], start = App.Ed.range().start, a = App.Ed.cellAt(start, 0), b = App.Ed.cellAt(start + 1, 1);
    const wide = b.x - a.x, tall = b.y - a.y, left = Math.round(a.x - 0.3 * wide - r.left), upper = a.y - tall / 2 - r.top;
    const from = Math.round(upper + (row ?? 0) * tall), to = Math.round(upper + (row == null ? (T.kind === "kit" ? T.kit.pads.length : App.Ed.rows()) : row + 1) * tall);
    const css = `left:${left}px;top:${from}px;width:${Math.round(r.width) - left}px;height:${to - from}px`;
    if (frame.style.cssText.replace(/\s/g, "") !== css + ";") frame.style.cssText = css;
    if (frame.parentNode !== body) body.append(frame);
    return frame;
  };

  /* ── the steps: done() reads the project, now() says what to do next, by the pointer and by the keys, and where ── */
  const word = () => (UI.touch ? "TAP" : "CLICK");
  // The clip first: the track's cell in the column of the beat, and the editor's pen in the hand.
  const clip = (t) => {
    const s = App.P.sel, key = "PRESS " + (t + 1) + " FOR " + name(t);
    if (s.p !== home || s.t !== t) return { say: word() + " " + name(t) + " IN COLUMN " + PATS[home], keys: s.p === home ? key : "LEFT / RIGHT TO PATTERN " + PATS[home] + ", THEN " + key, at: document.querySelectorAll("#mx .cl")[t * 8 + home], panel: "mx" };
    if (!keyed && (App.Automation.active() || $("#ed .ed-b canvas")?.dataset.tool === "select")) return { say: word() + " DRAW TO WRITE NOTES", keys: "", at: $("#ed .ed-tools .bt"), panel: "ed" };
    return null;
  };
  // By the keyboard notes are played in: REC first, then the transport, then the keys, one thing to a line.
  const typed = (keys) => (!App.recArm ? { keys: "TAB TO REC AND PRESS ENTER TO RECORD NOTES", by: rec() } : !App.Seq.playing ? { keys: "PRESS SPACE TO START", by: play() } : { keys });
  const hits = (pad) => ({
    sign: () => notes(first("kit"), 36 + pad),
    done: () => first("kit") < 0 || notes(first("kit"), 36 + pad) >= FEW,
    now() {
      const t = first("kit"), label = pad2(pad + 1) + " " + App.P.tracks[t].kit.pads[pad].name;
      return clip(t) || { say: word() + " ROW " + label + " IN A FEW PLACES", ...typed("PRESS " + "ASDFGHJK"[pad] + " FOR " + label.slice(3) + ", A FEW TIMES"), at: cells(pad), panel: "ed" };
    },
  });
  const STEPS = [
    hits(0),
    {
      sign: () => "",
      done: () => heard || !sounds(), // with nothing to hear yet it waits for the notes
      now: () => ({ say: UI.touch ? "TAP PLAY" : "PRESS PLAY OR THE SPACE KEY", keys: "PRESS SPACE TO PLAY", at: play() }),
    },
    hits(1),
    {
      sign: () => notes(first("syn")),
      done: () => first("syn") < 0 || notes(first("syn")) >= FEW,
      now: () => clip(first("syn")) || { say: word() + " THE GRID FOR A FEW NOTES", ...typed("PRESS A, S, D OR F FOR A FEW NOTES"), at: cells(), panel: "ed" },
    },
    {
      sign: () => devices().join(),
      done: () => devices().some((d, i) => d !== device(App.origin(i))),
      now() {
        // On a track that plays, or the change would not be heard.
        const s = App.P.sel, plays = (t) => t >= 0 && App.P.tracks[t].kind !== "smp" && notes(t) > 0, t = plays(s.t) ? s.t : [first("syn"), first("kit")].find(plays) ?? s.t;
        if (s.t !== t || s.p !== home) return clip(t);
        const el = knob(), what = el?.querySelector(".l").textContent || "A VALUE", quiet = !App.Seq.playing && sounds();
        return {
          say: (quiet ? (UI.touch ? "TAP PLAY, THEN " : "PLAY, THEN ") : "") + (UI.touch && phone() ? "SLIDE " + what + " SIDEWAYS" + (quiet ? "" : " AND LISTEN") : "DRAG " + what + " IN DEVICE UP OR DOWN"),
          keys: (quiet ? "SPACE, " : "") + "CTRL/CMD K, TYPE " + what + ", ENTER, THEN ARROWS", at: [quiet && play(), el || $("#dv")], panel: "dv",
        };
      },
    },
  ];
  // Run again on a pattern that has its beat, the guide first leads to an empty one and starts there from 1.
  const another = () => {
    if (!begun || total() !== begun || skipped.has(-1) || ![0, 2, 3].every((i) => STEPS[i].done())) return null;
    const p = [...PATS].findIndex((_, i) => !sounds(i));
    return p < 0 ? null : { say: "PATTERN " + PATS[home] + " HAS ITS BEAT · " + word() + " " + PATS[p] + " TO MAKE ANOTHER", keys: "LEFT / RIGHT TO PATTERN " + PATS[p] + " TO MAKE ANOTHER", at: document.querySelectorAll("#mx .mx-p")[p], panel: "mx" };
  };

  /* ── the line, the outline and the panel ── */
  function say(line, keys = "") {
    if (line + keys === said) return false;
    said = line + keys;
    // A screen reader hears the way by the keyboard too: the line itself changes to it once Tab is used.
    text.replaceChildren(line, keys && !UI.touch ? h("span.st-k", { text: " · BY KEYBOARD: " + keys }) : "");
    return true;
  }
  function mark(els, fresh = false) {
    els = els.filter((e) => e && e.getClientRects().length);
    for (const e of marks) if (!els.includes(e)) e.classList.remove("guide-hit", "guide-new");
    for (const e of els) {
      if (fresh) { e.classList.remove("guide-new"); void e.offsetWidth; } // the same frame on another row blinks again
      e.classList.add("guide-hit"); if (fresh) e.classList.add("guide-new");
    }
    marks = els;
  }
  // On a phone one panel fills the screen, and on the console one may be expanded: the panel a step needs comes by
  // itself, once for each line, and the hint of what was touched before goes with the panel it was in. Whoever leaves the
  // panel after that, or had it in view when the line came, is let go and has the way back outlined.
  const shown = (panel) => !panel || (phone() ? App.Pocket.view() === panel : [panel, ""].includes(App.Workspace.focused()));
  const way = (panel) => $(phone() ? '#pk-rail [data-view="' + panel + '"]' : "#views button"); // FULL CONSOLE, over an expanded panel
  function turn(line, panel) {
    const key = line + phone();
    if (key === turned) return;
    if (!shown(panel)) {
      if (performance.now() - touched < CALM) return;
      App.Workspace.focus(phone() ? panel : ""); UI.tipEl = null; UI.hint(null);
    }
    turned = key;
  }

  // The band plays a project of its own, and an open menu or dialog has the word.
  const busy = () => App.Kids?.active || App.Kids?.entering || document.readyState === "loading" || UI.menuOpen() || $("dialog[open]");
  // The console shows for the first time in this browser: the guide is for a project nobody has touched.
  function wait() {
    if (busy()) return;
    clearInterval(timer);
    if (!App.hasRecovery() && untouched()) begin(); else remember("work");
  }
  function look() {
    if (!on || busy()) return;
    const now = performance.now(), s = App.P.sel;
    if (closing) { if (now > closing) stop(); else mark([top("FILE"), $(".find-console")]); return; }
    if (total() === begun && home !== s.p) { home = s.p; heard = false; } // nothing drawn yet: the guide goes along to the pattern picked
    heard = sounds() && (heard || App.Seq.playing);
    if (pressed) return; // nothing moves in the middle of a drag
    if (at >= 0 && String(STEPS[at].sign()) !== sign) { sign = String(STEPS[at].sign()); since = now; }
    const lead = another();
    let next = lead ? -1 : STEPS.findIndex((step, i) => !skipped.has(i) && !step.done());
    if (next !== at && at >= 0 && !skipped.has(at) && sign && STEPS[at].done() && now - since < REST) next = at;
    if (next < 0 && !lead) return finish();
    if (next !== at) { at = next; sign = at < 0 ? "" : String(STEPS[at].sign()); since = now; }
    const step = lead || STEPS[at].now(), line = (at < 0 ? "" : at + 1 + "/" + STEPS.length + " · ") + ((keyed && step.keys) || step.say);
    if (say(line, keyed ? "" : step.keys)) news = true;
    turn(line, step.panel);
    const els = keyed && step.by ? [step.by] : [step.at].flat(), here = shown(step.panel) || els[0] === step.by;
    mark(here ? els : [...els, way(step.panel)], news);
    if (!news || !here || !marks.length) return; // the outline blinks where the step is done, once its panel has come
    news = false;
    if (phone() && /mx|dv/.test(step.panel)) marks.at(-1).scrollIntoView({ block: "nearest" });
  }

  function begin() {
    stop(); clearInterval(timer);
    on = true; skipped = new Set(); at = -1; heard = keyed = pressed = news = false; home = App.P.sel.p; begun = total(); sign = said = turned = "";
    const skip = btn("SKIP", "SKIP THIS STEP · THE NEXT ONE COMES", () => { skipped.add(at); touched = -Infinity; look(); });
    const all = btn("SKIP ALL", "END THE GUIDE FOR GOOD · FIND › GUIDE TO A FIRST BEAT RUNS IT AGAIN", end);
    skip.setAttribute("aria-label", "Skip this step"); all.setAttribute("aria-label", "Skip all, end the guide");
    // The line comes at the first look: a screen reader announces what changes in a status, not one that arrives with its text.
    box = h("div.st-g", { role: "group", "aria-label": "Guide to a first beat", tip: "WHAT TO USE IS OUTLINED · THE STEPS WORK IN ANY ORDER · RIGHT-CLICK = MENU" }, text = h("span", { role: "status" }), skip, all);
    box.oncontextmenu = () => UI.menu(box, [{ label: "Skip this step", value: skip, tip: skip.dataset.tip }, { label: "Skip all, end the guide", value: all, tip: all.dataset.tip }], (b) => b.click(), { label: "Guide" });
    $("#st .st-h").before(box);
    ears = new AbortController();
    const hear = (type, fn) => addEventListener(type, fn, { capture: true, signal: ears.signal });
    hear("pointerdown", () => { pressed = true; keyed = false; touched = performance.now(); });
    for (const type of ["pointerup", "pointercancel"]) hear(type, () => { pressed = false; touched = performance.now(); });
    hear("pointermove", (e) => { if (!e.buttons) pressed = false; });
    hear("keydown", (e) => { if (e.key === "Tab") keyed = true; }); // whoever moves by Tab is told the keyboard's way
    timer = setInterval(look, TICK);
    resized();
  }
  // Its row on a phone is a finger high while it runs, so the panels above are measured again.
  const resized = () => { UI.tip(); if (phone()) dispatchEvent(new Event("resize")); };
  // A button that goes from under the keyboard's focus hands it to FIND beside it.
  const handOver = () => { if (box.contains(document.activeElement)) $(".find-console").focus({ preventScroll: true }); };
  function finish() {
    remember("done");
    closing = performance.now() + STAY;
    handOver();
    box.querySelectorAll("button").forEach((b) => b.remove()); box.oncontextmenu = null; delete box.dataset.tip;
    say(sounds() ? "THAT IS YOUR BEAT · FILE SAVES IT · FIND SHOWS EVERYTHING ELSE" : "END OF THE GUIDE · FILE SAVES YOUR WORK · FIND SHOWS EVERYTHING ELSE");
    mark([top("FILE"), $(".find-console")], true);
  }
  function end() {
    remember("skipped");
    handOver(); stop();
    UI.msg("GUIDE ENDED · FIND › GUIDE TO A FIRST BEAT RUNS IT AGAIN");
  }
  function stop() {
    if (!on) return;
    clearInterval(timer); on = false; closing = 0;
    ears.abort(); mark([]); frame.remove(); box.remove();
    resized();
  }

  App.Guide = {
    on: () => on,
    // Called once, when the console has been built: at the start, or when the band first gives it the screen.
    init() { if (!seen()) timer = setInterval(wait, TICK); },
    // From FIND, on the project that is open. It writes nothing to it.
    run() { UI.msg(""); begin(); }, // GUIDE ENDED may still be on the line
    // Another project has come in the place of this one: on a blank one the guide starts over, to one with work it gives way.
    opened() {
      if (!on) return;
      if (closing) stop(); else if (untouched()) begin(); else { remember("work"); stop(); }
    },
  };
})();
