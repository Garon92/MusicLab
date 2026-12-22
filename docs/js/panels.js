/* MUSICLAB · panels — top bar, track/pattern matrix + song, device, master */
(() => {
  "use strict";
  const { DEF, PATS, pad2, clamp } = App, UI = App.UI, { h, btn } = UI;
  const $ = (id) => document.getElementById(id);
  const P = () => App.P;
  const KIND = { syn: "SYN", kit: "DRM", smp: "SMP" };
  const instruments = {syn:"Synth", kit:"Drums", smp:"Sampler"};
  const kindTip = (name) => "PLAY THE TRACK'S NOTES ON THE " + name.toUpperCase() + " · EACH DEVICE KEEPS ITS OWN SETTINGS";
  function changeKind(ti, kind) {
    const track = P().tracks[ti];
    if (track.kind === kind) return;
    App.releaseAll();
    App.E?.cutTrack(ti);
    track.kind = kind;
    App.commit();
    App.E?.syncTrack(ti);
    App.Dv.build(); App.Mx.sync(); App.Ed.sync();
    // An empty sampler plays nothing: the change says so, and what to do about it.
    const silent = kind === "smp" && track.smp.mode !== 3 && !track.smp.id;
    UI.msg("TRACK " + pad2(ti + 1) + " " + track.name + " IS NOW A " + instruments[kind].toUpperCase() + " · ITS NOTES STAY" + (silent ? " · LOAD… OR DROP AUDIO TO HEAR IT" : " · UNDO REVERTS"));
  }
  /* A button whose dialog holds something that shapes what is heard is lit, and its hint says what. Values a curve
     drives are marked on the value itself. One function knows the conditions; it runs after every finished edit. */
  const has = (key, b) => { b.dataset.has = key; return b; };
  App.lamps = () => {
    const p = P(), ti = p.sel.t, pi = p.sel.p, T = p.tracks[ti], strip = p.rack?.strips?.[ti], n = (k, one, many) => k + " " + (k === 1 ? one : many);
    const busy = (c) => c.chain.length || c.split.mode !== "off" || c.key !== "off";
    const routed = p.rack ? [...p.rack.strips.map((c, i) => (busy(c) || c.bus >= 0 ? pad2(i + 1) + " " + p.tracks[i].name : "")), ...p.rack.groups.map((g) => (busy(g) ? g.name : ""))].filter(Boolean) : [];
    const eq = strip?.eq, follow = p.harmony.follow.map((m, i) => (m !== "off" ? pad2(i + 1) : "")).filter(Boolean), a = p.arrangement;
    const lanes = (p.songCurves || []).reduce((k, bank) => k + Object.keys(bank).length, 0), regions = p.audio?.regions.length || 0;
    const song = [a.tempo.length && n(a.tempo.length, "TEMPO CHANGE", "TEMPO CHANGES"), a.meters.length && n(a.meters.length, "METER CHANGE", "METER CHANGES"), lanes && n(lanes, "SONG AUTOMATION LANE", "SONG AUTOMATION LANES"), a.sections.length && n(a.sections.length, "SECTION", "SECTIONS")].filter(Boolean);
    const curves = Object.keys(T.automation[pi]);
    const facts = {
      mod: strip?.routes.length ? n(strip.routes.length, "MODULATION ROUTE ACTS", "MODULATION ROUTES ACT") + " ON THIS TRACK" : "",
      routing: routed.length ? "INSERTS, SPLITS, BUSES OR SIDECHAIN ARE ACTIVE ON " + routed.slice(0, 4).join(", ") + (routed.length > 4 ? " AND " + (routed.length - 4) + " MORE" : "") : "",
      eq: eq && eq.on && eq.bands.some((b) => b.on && Math.abs(b.db) > 0.05) ? "THE EQ OF " + pad2(ti + 1) + " " + T.name + " IS SHAPING IT" : "",
      scenes: p.scenes?.items.length ? n(p.scenes.items.length, "SCENE", "SCENES") + " SAVED" + (p.scenes.cues.length ? " · " + n(p.scenes.cues.length, "CUE CHANGES", "CUES CHANGE") + " SETTINGS DURING THE SONG" : "") : "",
      chords: p.harmony.chords.length && follow.length ? (follow.length === 1 ? "TRACK " + follow[0] + " FOLLOWS THE CHORD TRACK: ITS NOTES ARE MOVED" : "TRACKS " + follow.join(", ") + " FOLLOW THE CHORD TRACK: THEIR NOTES ARE MOVED") + " AND THE LOOP IS AS LONG AS THE PROGRESSION" : "",
      audio: regions ? n(regions, "AUDIO REGION PLAYS", "AUDIO REGIONS PLAY") + " ON THE TIMELINE WITH EVERY PLAY" : "",
      arrange: song.length ? song.join(" · ") : "",
      update: App.Updates?.newer ? "MUSICLAB " + App.Updates.at.version + " IS OUT · THE LAST LINE INSTALLS IT" : "",
      auto: curves.length ? "THIS CLIP HAS " + n(curves.length, "CURVE", "CURVES") + " · EACH SETS ITS VALUE WHILE THE CLIP PLAYS" : "",
    };
    for (const b of document.querySelectorAll("[data-has]")) { const fact = facts[b.dataset.has] || ""; b.classList.toggle("has", !!fact); b.dataset.note = fact; }
    // A value under automation follows its curve while the clip or the song plays, whatever the control is set to.
    const songOn = App.Seq.songOn();
    for (const pm of document.querySelectorAll(".pm[data-midi-target]")) {
      const t = +pm.dataset.midiTrack, k = pm.dataset.midiTarget, clip = !!p.tracks[t]?.automation[pi][k], lane = songOn && !!p.songCurves?.[t]?.[k];
      pm.classList.toggle("auto", clip || lane);
      pm.dataset.why = clip ? "AUTOMATED IN CLIP " + pad2(t + 1) + "/" + PATS[pi] + " · THE CURVE SETS IT WHILE THE CLIP PLAYS · EDIT › AUTOMATION" : lane ? "DRIVEN BY A SONG AUTOMATION LANE · ARRANGE… › SONG AUTOMATION" : "";
    }
    // A tuning other than twelve equal steps retunes every pitched note: it is marked on SCALE.
    const std = App.InstrumentLab?.equal, t = p.tuning, plain = t && std && t.cents.length === std.length && t.cents.every((c, i) => Math.abs(c - std[i]) < 1e-6) && t.reference === 69 && Math.abs(t.hz - 440) < 1e-6;
    const tuned = !!t?.enabled && !plain, sc = document.querySelector("#top .pm.tun") || [...document.querySelectorAll("#top .pm")].find((e) => e.getAttribute("aria-label")?.startsWith("SCALE"));
    if (sc) { sc.classList.add("tun"); sc.classList.toggle("tuned", tuned); sc.dataset.why = tuned ? "PROJECT TUNING IS ON" + (p.tuning.name ? ": " + String(p.tuning.name).toUpperCase() : "") + " · FILE › PROJECT TUNING… SWITCHES IT" : ""; }
  };
  const dbN = (x, floor) => (x < 0.0005 ? 0 : clamp((20 * Math.log10(x) + floor) / floor, 0, 1));
  const mmss = (s) => pad2(Math.floor(s / 60)) + ":" + pad2(Math.floor(s % 60));
  const span = (e, key) => { const m = new RegExp(key + ":span (\\d+)").exec(e.getAttribute("style") || ""); return m ? +m[1] : 1; };
  // A module is a titled block of cells, always 3 rows tall. Unused cells are filled so the hairline grid stays closed.
  const mod = (title, cols, kids, extra, cls) => {
    const rows = cls === "pads" ? 2 : 3;
    let used = 0;
    for (const k of kids) used += span(k, "grid-column") * span(k, "grid-row");
    for (; used < cols * rows; used++) kids.push(h("div.fl"));
    // A module is an object like any other: its name answers a right-click, here with a reset of everything in it.
    const name = h("span", { text: title, tip: title + " · RIGHT-CLICK = RESET THIS MODULE'S VALUES · BRIGHT = SOMETHING IN IT IS CHANGED" });
    const el = h("div.md" + (cls ? "." + cls : ""), { style: `grid-column:span ${cols};--c:${cols}` }, h("div.md-t", null, name, extra), h("div.md-g", null, kids));
    name.oncontextmenu = () => {
      const values = [...el.querySelectorAll(".pm")].filter((p) => p.reset), changed = values.filter((p) => !p.classList.contains("df")).length;
      if (!values.length) return;
      UI.menu(name, [{ label: changed ? "Reset " + changed + (changed === 1 ? " value" : " values") + " to default" : "Nothing changed here", value: "reset", disabled: !changed, why: "EVERY VALUE IN " + title + " IS AT ITS DEFAULT", tip: "EVERY CHANGED VALUE IN " + title + " BACK TO ITS RESET VALUE, AS A RIGHT-CLICK ON EACH · UNDO REVERTS" }], () => {
        let any = false;
        for (const p of values) if (p.reset()) any = true;
        if (any) { App.commit(); App.refresh(); UI.msg(title + " BACK TO DEFAULT · UNDO REVERTS"); }
      }, { label: title });
    };
    return el;
  };
  // The same for a whole device and for a mixer strip. A device goes back to how a new project has it on that kind
  // of track; what is loaded into a sampler or a pad stays, only the settings go back.
  // A track's own sound (what it starts with: BASS is a bass) differs from its blank device on some tracks. Both are a
  // way back: `own` the track's sound, else the blank device. Samples stay.
  const ownSound = (ti, T) => T.kind === "syn" && JSON.stringify(App.origin(ti).syn) !== JSON.stringify(App.defs(App.DEF.syn));
  function resetDevice(ti, own = false) {
    const T = P().tracks[ti], fresh = App.newProject().tracks[ti];
    App.releaseAll(); App.E?.cutTrack(ti);
    if (T.kind === "syn") { T.syn = own ? JSON.parse(JSON.stringify(fresh.syn)) : App.defs(App.DEF.syn); T.arp = App.defs(App.DEF.arp); }
    else if (T.kind === "smp") { const { id, st, en, root, markers, warpSource, warpSpec, zones, mode, slices } = T.smp; T.smp = { ...fresh.smp, ...App.defs(App.DEF.smp), id, st, en, root, markers, warpSource, warpSpec, zones, mode, slices }; }
    else T.kit.pads = T.kit.pads.map((pad, i) => ({ ...App.newPad(i), id: pad.id, src: pad.src, st: pad.st, en: pad.en, name: pad.name }));
    App.commit(); App.E?.syncTrack(ti); App.refresh();
    UI.msg(own ? T.name + " IS BACK TO THE " + fresh.name + " PATCH · UNDO REVERTS" : ownSound(ti, T) ? T.name + " IS A BLANK SYNTH · UNDO REVERTS" : T.name + " DEVICE BACK TO DEFAULT · UNDO REVERTS");
  }
  // The strip goes back to how the track starts too: LEAD keeps its delay send, PAD its reverb.
  function resetStrip(ti) {
    const T = P().tracks[ti], home = App.origin(ti);
    for (const d of Object.values(App.DEF.trk)) T[d.k] = home[d.k] ?? d.def;
    App.commit(); App.refresh();
    UI.msg(T.name + " LEVEL, PAN, SENDS, MUTE AND SOLO BACK TO HOW THE TRACK STARTS · UNDO REVERTS");
  }

  /* ═════ TOP BAR ═════ */
  App.Top = (() => {
    const ICON = { play: '<svg viewBox="0 0 10 10"><path d="M2 1v8l7-4z"/></svg>', stop: '<svg viewBox="0 0 10 10"><path d="M2 2h6v6H2z"/></svg>' };
    const buf = new Float32Array(1024), pk = [0, 0], scaled = ["", ""]; // the meters' widths as last written
    let meterT = 0, holdT = 0; // the meter falls by the clock; the figure holds its peak as SIGNAL's LEVEL does
    let undoB, redoB, nameEl, playB, recB, tapeB, posEl, clickB, takeEl, sampEl, midiB, om, omL, omR, omT, pms = [], lastPos = "", hold = 0, taps = [];

    const tempo = () => {
      const first = P().arrangement.tempo[0];
      if (first?.at === 0) first.bpm = P().bpm; // a ramp that starts on bar 1 starts from the value shown here
      App.E && App.E.syncAll(); App.touch();
    };
    // One run of taps is one undo step. Each tap that moves the tempo is committed at once and replaces the step the
    // run made before (a commit held back until the tapping stopped went into whatever was edited meanwhile).
    let tapRun = null;
    const tap = () => {
      const now = performance.now();
      if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
      if (!taps.length) tapRun = {};
      taps.push(now);
      if (taps.length > 6) taps.shift();
      if (taps.length < 2) { UI.msg("TAP AGAIN IN TIME · THE TEMPO FOLLOWS YOUR TAPS"); return; }
      const bpm = clamp(Math.round((60000 * (taps.length - 1)) / (now - taps[0])), 40, 300);
      if (bpm !== P().bpm) { P().bpm = bpm; pms[0].paint(); tempo(); App.commit(false, tapRun); }
      UI.msg("TAP · " + bpm + " BPM");
    };

    function build() {
      const el = $("top");
      el.innerHTML = "";
      nameEl = h("button.tc.nm", { type: "button", tip: "PROJECT NAME · CLICK TO RENAME", "aria-label": "Rename project" });
      nameEl.onclick = (e) => UI.edit(nameEl, P().name, (s) => {
        const was = P().name;
        P().name = s.toUpperCase().slice(0, 28); App.commit(); sync();
        if (P().name !== was) UI.msg("PROJECT RENAMED " + P().name + " · SAVED FILES TAKE THIS NAME");
      }, 28, e.detail === 0);
      playB = h("button.bt.ic", { html: ICON.play, tip: "PLAY / STOP · SPACE", type: "button" });
      playB.onclick = () => App.playToggle();
      recB = btn("REC", "RECORD NOTES AND MAPPED CONTROLLERS INTO PLAYING CLIPS", () => {
        App.recArm = !App.recArm; sync();
        const keys = UI.touch ? "TAP THE ROW NAMES IN EDIT OR PLAY A MIDI KEYBOARD" : "PLAY THE KEYS"; // a phone has no keys to play
        UI.msg(!App.recArm ? "REC OFF" : App.Seq.playing ? "RECORDING · " + keys + " · NOTES LAND IN THE PLAYING CLIP" : "REC ARMED · PRESS PLAY, THEN " + keys);
      }, "rec.tog");
      tapeB = btn("TAPE", "RECORD WHAT YOU HEAR · CLICK = START · CLICK AGAIN = STOP AND KEEP THE TAPE · THE TRANSPORT'S STOP DOES NOT END IT", () => App.tape(), "rec.tog.tape");
      posEl = h("div.tc.pos", { tip: "POSITION · PATTERN  BAR . BEAT . STEP" });
      const redraw = () => { App.Ed.sync(); App.Mx.sync(); };
      const tonal = { cls: "in", done: () => App.Dv.build() }; // note names (Eb or D#) follow key + scale everywhere
      // Each value carries its name as a class: on a phone (pocket.js) the song's own settings move to the song's view.
      pms = [
        UI.param(DEF.top.bpm, P, tempo, { cls: "in.bpm" }),
        UI.param(DEF.top.swing, P, null, { cls: "in.swing" }),
        UI.param(DEF.top.sig, P, () => { redraw(); tempo(); }, { cls: "in.sig" }),
        UI.param(DEF.top.key, P, redraw, { ...tonal, cls: "in.key" }),
        UI.param(DEF.top.scale, P, () => { redraw(); pms[3].paint(); }, { ...tonal, cls: "in.scale" }),
      ];
      clickB = btn("CLICK", "METRONOME · NOT RECORDED", () => { P().click ^= 1; App.commit(); sync(); UI.msg(P().click ? "CLICK ON · NOT RECORDED" : "CLICK OFF"); }, "tog");
      // What TAPE recorded is the tape: kept here until the next one, saved by a click, dragged onto a track or pad.
      takeEl = h("div.tc.take.dg", { tip: "THE LAST TAPE · CLICK = SAVE WAV · DRAG ONTO A TRACK OR PAD = USE AS SAMPLE · RIGHT-CLICK = MENU" });
      takeEl.onpointerdown = (e) => { if (e.button === 0) UI.drag(e, { type: "take", data: 0, label: "TAPE", hint: "DROP ON A TRACK, A PAD OR THE SAMPLE VIEW = USE THE TAPE AS A SAMPLE", click: () => App.saveTake() }); };
      // A tape is the only copy of what was played: discarding or replacing it keeps the one before within reach.
      const bringBack = { label: "Bring back the tape before", value: "back", get disabled() { return !App.takeBefore; }, why: "NO EARLIER TAPE IN THIS TAB", tip: "SWAP IN THE TAPE THAT WAS LAST DISCARDED OR RECORDED OVER" };
      takeEl.oncontextmenu = () => UI.menu(takeEl, [{ label: "Save WAV", value: "save", key: "24-BIT", tip: "SAVE THE TAPE AS A 24-BIT WAV FILE" }, { label: "Discard tape", value: "drop", tip: "REMOVE THE TAPE FROM THE TOP BAR · RIGHT-CLICK TAPE BRINGS IT BACK" }, bringBack], (v) => {
        if (v === "save") App.saveTake(); else if (v === "back") App.swapTake(); else { App.takeBefore = App.take; App.take = null; sync(); UI.msg("TAPE DISCARDED · RIGHT-CLICK TAPE = BRING IT BACK"); }
      });
      tapeB.oncontextmenu = () => UI.menu(tapeB, [bringBack], () => App.swapTake(), { label: "Tape" });
      // A recording into a sampler runs on whatever is selected: it shows here, and a click here ends it.
      sampEl = btn("", "RECORDING INTO A SAMPLER · CLICK = STOP AND KEEP WHAT WAS RECORDED", () => App.recStop(), "rec.on.samp");
      omL = h("i"); omR = h("i"); omT = h("span.omv", { text: "-INF" });
      om = h("div.tc.om", { tip: "OUTPUT PEAK · DBFS, HELD 2.5 S · LEFT OVER RIGHT · RED = LIMITER IS HOLDING THE MIX DOWN, LOWER SOMETHING" }, h("span.l", { text: "OUT" }), h("span.omb", null, omL, omR), omT);
      midiB = btn("MIDI…", "MIDI DEVICES · CONTROLLER LEARN · CLOCK", () => App.midi(), "midi");
      const fileB = btn("FILE", "PROJECTS · OPEN, SAVE, IMPORT AND EXPORT · LIBRARY · TUNING · RESET", () =>
        UI.menu(fileB, [
          { label: "Projects…", value: "projects", tip: "EVERY PROJECT " + App.holder + " KEEPS · OPEN, NEW, RENAME, DUPLICATE, SAVE, DELETE" }, "-",
          { label: "Open file…", value: "open", key: "CTRL/CMD O", tip: "OPEN A .JSON PROJECT FILE AS A PROJECT OF ITS OWN · ASKS FIRST · UNDO RETURNS TO THIS ONE · CTRL/CMD O" }, { label: "Save file", value: "save", key: "CTRL/CMD S", tip: "SAVE THIS PROJECT AND ITS SAMPLES AS ONE PORTABLE .JSON FILE · CTRL/CMD S" },
          "-",
          { label: "Import MIDI…", value: "import-midi", key: ".MID", tip: "BUILD A PROJECT OF ITS OWN FROM A .MID FILE · ASKS FIRST · UNDO RETURNS TO THIS ONE" }, { label: "Export MIDI", value: "mid", key: ".MID", tip: "SAVE THE NOTES OF WHAT PLAY PLAYS AS A STANDARD MIDI FILE" },
          { label: "Export audio", value: "wav", key: "WAV + TAIL", tip: "RENDER WHAT PLAY PLAYS TO A 24-BIT WAV · IT RUNS ON UNTIL THE SOUND HAS DIED AWAY" }, { label: "Export M4A", value: "m4a", key: "SMALL + TAIL", disabled: !App.m4a.able, why: "THIS BROWSER WRITES NO M4A · EXPORT AUDIO SAVES A WAV", tip: "RENDER WHAT PLAY PLAYS TO AN M4A, ABOUT A TENTH OF THE WAV · TO SEND AND TO LISTEN TO" }, { label: "Export loop", value: "loop", key: "WAV EXACT", tip: "RENDER WHAT PLAY PLAYS TO A WAV EXACTLY AS LONG AS THE MUSIC · WHAT RINGS ON IS LAID OVER THE START, SO IT LOOPS" }, { label:"Export stems…", value:"stems", key:"WAV / ZIP", tip:"RENDER EACH TRACK OR GROUP BUS TO ITS OWN WAV · ALL IN ONE ZIP" }, "-", {label:"Material library…",value:"library", tip:"KEEP CLIPS AND PATTERNS WITH THEIR SOUNDS FOR ANY PROJECT · AUDITION AND INSERT THEM"}, "-",
          { label: "Project tuning…", value: "tuning", key:"SCALA", tip: "TUNE EVERY PITCHED TRACK TO A SCALE OF RATIOS OR CENTS · READS SCALA .SCL FILES" }, { label: "Reset project…", value: "new", tip: "START AGAIN FROM A NEW PROJECT · ASKS FIRST · RESTORE LAST RESET BRINGS THIS ONE BACK" }, { label: "Restore last reset…", value: "restore", disabled: !App.hasRecovery(), why: "NO RESET TO RESTORE · RESET PROJECT KEEPS WHAT IT REPLACES HERE", tip: "BRING BACK THE PROJECT THE LAST RESET REPLACED" },
          // the Android app alone has a version to show: a browser always runs the newest, and one on Android can get the app
          "-", ...(App.version ? version().rows : /Android/.test(navigator.userAgent) ? [{ label: "Android app", value: "apk", key: ".APK", tip: "DOWNLOAD MUSICLAB AS AN APP · THE WHOLE SCREEN, NO CONNECTION NEEDED · SAVE FILE TAKES A PROJECT ALONG" }] : [])
        ], v => v === "tuning" ? App.InstrumentLab.tuning() : v === "update" ? version().run() : v === "newest" ? App.getNewest() : v === "apk" ? App.getApp() : App.file(v)), "mnu");
      fileB.setAttribute("aria-label", "File"); has("update", fileB); fileB.setAttribute("aria-haspopup", "menu");
      undoB = btn("UNDO", "UNDO · CTRL/CMD Z", () => App.doUndo(-1));
      redoB = btn("REDO", "REDO · CTRL/CMD SHIFT Z", () => App.doUndo(1));
      el.append(
        h("div.tc.logo", { text: "MUSICLAB" }), nameEl,
        h("div.tc.grp", null, playB, recB, btn("CAPTURE…","RETRIEVE WHAT WAS JUST PLAYED ON THE KEYS OR MIDI · NO RECORDING NEEDED",()=>App.Retrospective.open(), "cap"), tapeB), posEl,
        pms[0], h("div.tc.tapc", null, btn("TAP", "TAP TEMPO", tap)), pms[1], pms[2], pms[3], pms[4], h("div.tc.clk", null, clickB),
        h("div.sp"), sampEl, takeEl, om,
        h("div.tc.grp", null, midiB, undoB, redoB, fileB),
      );
    }

    function history() {
      if (undoB) { undoB.disabled = !App.canUndo(); undoB.dataset.why = "NOTHING TO UNDO YET"; }
      if (redoB) { redoB.disabled = !App.canRedo(); redoB.dataset.why = "NOTHING TO REDO"; }
    }
    /* A newer version of the Android app (App.Updates, native.js). One row, in FILE and in FIND, says how things stand and
       does what comes next; the lamp on FILE is lit while a newer one waits, and the status line says each step. */
    const version = () => {
      const u = App.Updates, at = u.at, mine = "THIS IS " + App.version;
      const row = at.state === "loading" ? { label: "Stop the update", key: Math.round(at.done * 100) + " %", tip: "STOP FETCHING MUSICLAB " + at.version + " · THIS VERSION STAYS" }
        : u.newer ? { label: "Update to " + at.version, key: mine, tip: "FETCH MUSICLAB " + at.version + (at.size ? " · " + (at.size / 1e6).toFixed(1) + " MB" : "") + " · AND INSTALL IT OVER THIS ONE · ANDROID ASKS FIRST · PROJECTS STAY" }
        : { label: "Check for update", key: mine, tip: "ASK GITHUB WHETHER A NEWER MUSICLAB IS OUT" };
      return { ...row, run: () => (at.state === "loading" ? u.stop() : u.newer ? u.get() : u.check(true)), rows: [{ ...row, value: "update" },
        // the way round a download that keeps failing
        ...(at.state === "failed" && at.version && at.why !== "offline" ? [{ label: "Newest version online", value: "newest", tip: "OPEN THE PAGE OF MUSICLAB " + at.version + " IN THE BROWSER · INSTALL IT OVER THIS ONE, PROJECTS STAY" }] : [])] };
    };
    let step = ""; // of an update: what the console heard last
    // here: the console is the face on screen, so its status line may speak.
    function updated(here) {
      if (!nameEl) return;
      App.lamps();
      const u = App.Updates, at = u.at, was = step, name = "MUSICLAB " + at.version;
      step = at.state;
      if (!here) return;
      const text = at.state === "checking" ? "LOOKING FOR A NEWER MUSICLAB"
        : at.state === "current" ? was === "checking" && "MUSICLAB " + App.version + " IS THE NEWEST"
        : at.state === "loading" ? at.done < 1 ? "FETCHING " + name + " · " + Math.round(at.done * 100) + " %" : name + " IS HERE · " + (at.allowed ? "ANDROID ASKS BEFORE IT INSTALLS" : "THE FIRST TIME, CHOOSE SETTINGS AND ALLOW IT")
        : at.state === "failed" ? (at.version ? name + " WAS NOT FETCHED" : "NO ANSWER ABOUT A NEWER MUSICLAB") + (at.why === "offline" ? " · CHECK THE CONNECTION" : " · TRY AGAIN IN FILE")
        : (was === "checking" || was === "loading" || u.due) && name + (was === "loading" ? " WAITS IN FILE" : " IS OUT · FILE › UPDATE TO " + at.version + " INSTALLS IT · PROJECTS STAY");
      if (at.state === "found" && text) u.offered();
      if (text) UI.msg(text);
    }
    function sync() {
      if (!nameEl) return; // the band plays before the console was ever shown
      history();
      nameEl.textContent = P().name;
      playB.innerHTML = (App.Seq.playing ? ICON.stop : ICON.play) + (App.Seq.playing ? "STOP" : "PLAY");
      playB.setAttribute("aria-label", App.Seq.playing ? "Stop playback" : "Play pattern or song");
      for (const [b,on] of [[recB, App.recArm],[tapeB, App.taping],[clickB, P().click]]) b.setAttribute("aria-pressed", String(!!on));
      playB.classList.toggle("on", App.Seq.playing);
      recB.classList.toggle("on", !!App.recArm);
      // Notes are written on the step, or where they were played: the mode (set in GROOVE…) shows on the button.
      const free = P().groove && P().groove.quantize === false;
      recB.textContent = free ? "REC FREE" : "REC";
      recB.dataset.tip = "RECORD NOTES AND MAPPED CONTROLLERS INTO PLAYING CLIPS · " + (free ? "NOTES KEEP THE TIMING THEY WERE PLAYED WITH" : "NOTES SNAP TO THE NEAREST STEP") + " · GROOVE… › LIVE RECORDING CHANGES THAT";
      tapeB.classList.toggle("on", !!App.taping);
      if (!App.taping) tapeB.textContent = "TAPE";
      clickB.classList.toggle("on", !!P().click);
      sampEl.hidden = !App.recTo; sampTick();
      $("top").classList.toggle("busy", !!(App.take || App.taping || App.recTo)); // recordings in the bar: at laptop sizes the output bar makes room
      takeEl.hidden = !App.take;
      if (App.take) takeEl.textContent = "TAPE " + mmss(App.take.duration);
      midiB.classList.toggle("on", App.midiN > 0);
      // A clock that is not the console's own decides when things play: it is named on the button.
      const clock = App.MidiIO?.mode?.() || "internal";
      midiB.textContent = (App.midiN > 0 ? "MIDI " + App.midiN : "MIDI") + (clock === "follow" ? " EXT" : clock === "send" ? " SEND" : "") + "…";
      midiB.dataset.note = clock === "follow" ? "THE TRANSPORT FOLLOWS INCOMING MIDI CLOCK WHEN ONE ARRIVES" : clock === "send" ? "MIDI CLOCK IS SENT TO THE OUTPUT WHILE PLAYING" : "";
      midiB.setAttribute("aria-label", App.midiN > 0 ? "MIDI " + App.midiN : "MIDI");
      pms.forEach((p) => p.paint());
      // A map that takes over after bar 1 is marked on the value it overrides, with where to find it.
      const arr = P().arrangement;
      for (const [i, n, what] of [[0, arr.tempo.length, "TEMPO"], [2, arr.meters.length, "METER"]]) {
        pms[i].classList.toggle("map", n > 0);
        pms[i].dataset.why = n ? "THIS IS BAR 1 · " + n + " " + what + (n === 1 ? " CHANGE FOLLOWS" : " CHANGES FOLLOW") + " IN ARRANGE… › TEMPO & METER" : "";
      }
      pos(App.Seq.frame(App.heard()));
    }

    const sampTick = () => {
      const r = App.recTo;
      if (!r) return;
      const s = "REC " + pad2(r.ti + 1) + (r.pad != null ? "." + (r.pad + 1) : "") + " " + mmss(r.rec.seconds());
      if (sampEl.textContent !== s) sampEl.textContent = s;
    };
    function pos(c) {
      const p = P(), BS = c?.beatSteps || App.beatSteps(p), s = c?.inside ?? 0;
      // With a tempo or meter map, BPM and SIG show what the playhead is in; stopped, they are the values of bar 1.
      const a = p.arrangement, live = (i, on, text) => {
        const v = pms[i]?.firstChild && pms[i].querySelector(".v");
        if (!v) return;
        if (on) { if (v.textContent !== text) v.textContent = text; pms[i]._live = true; } else if (pms[i]._live) { pms[i]._live = false; pms[i].paint(); }
      };
      live(0, !!(c && a.tempo.length), c ? App.Conductor.bpm(p, c.absoluteStep).toFixed(1) : "");
      live(2, !!(c && a.meters.length), c ? App.SIGS[App.Conductor.meter(p, c.absoluteStep).sig].join("/") : "");
      // The letter is the pattern that plays. Launched clips and the replay of recorded launches play no one pattern, and say so here.
      const src = p.performance.source, what = src === "live" ? "LIVE" : src === "take" ? "REPLAY" : PATS[c ? c.pat : p.sel.p];
      const t = what + " " + String((c ? c.bar : 0) + 1).padStart(3, "0") + "." + (Math.floor(s / BS) + 1) + "." + ((s % BS) + 1);
      if (t !== lastPos) posEl.textContent = lastPos = t;
    }

    function frame() {
      const E = App.E;
      if (!E) return;
      const now = performance.now(), fall = clamp(now - (meterT || now), 0, 250) / (1000 / 60);
      meterT = now;
      let top = 0;
      [E.mL, E.mR].forEach((an, k) => {
        an.getFloatTimeDomainData(buf);
        let m = 0;
        for (let i = 0; i < 1024; i++) { const a = buf[i] < 0 ? -buf[i] : buf[i]; if (a > m) m = a; }
        pk[k] = Math.max(m, pk[k] * 0.9 ** fall);
        if (m > top) top = m;
        const w = dbN(pk[k], 60).toFixed(3);
        if (w !== scaled[k]) { scaled[k] = w; (k ? omR : omL).style.transform = "scaleX(" + w + ")"; }
      });
      // The highest peak of the last 2.5 s, as SIGNAL's LEVEL figure reads the same output: one signal, one number.
      if (top >= hold || now - holdT > 2500) { hold = top; holdT = now; }
      const t = App.fDb(hold);
      if (omT.textContent !== t) omT.textContent = t;
      om.classList.toggle("hot", E.limiting());
      if (App.taping) { const s = "TAPE " + mmss(App.taping.seconds()); if (tapeB.textContent !== s) tapeB.textContent = s; }
      sampTick();
    }

    return { build, sync, pos, frame, history, version, updated };
  })();

  /* ═════ MATRIX: tracks × patterns, mixer in the row header, song chain below ═════ */
  App.Mx = (() => {
    const heads = [], rows = [], cells = [], slots = [], lv = new Float32Array(8), shown = new Float32Array(8), mbuf = new Float32Array(512);
    let meterT = 0;
    const barsDef = { k: "bars", l: "BARS", name: "PATTERN LENGTH IN BARS · NOTES PAST THE END ARE KEPT BUT NOT PLAYED", min: 1, max: 16, def: 1, int: 1, f: (v) => v + (v === 1 ? " BAR" : " BARS") };
    let contextEl, grid, cv, cx, ph, songEl, songB, liveB, lenEl, phOn = false, runPat = -1, runSlot = -1;

    function build() {
      const el = $("mx");
      el.innerHTML = "";
      heads.length = rows.length = cells.length = slots.length = 0;
      grid = h("div.mx-g");
      // Follow both coordinates of the clip under the pointer without changing the editable clip.
      let aimed = [];
      function aim(cell) {
        if (cell === aimed[0]) return;
        for (const el of aimed) el.classList.remove("aim");
        const index = cells.indexOf(cell);
        aimed = index < 0 ? [] : [cell, rows[Math.floor(index / 8)].nm, heads[index % 8]];
        for (const el of aimed) el.classList.add("aim");
      }
      grid.onpointerover = e => aim(e.pointerType === "touch" ? null : e.target.closest(".cl"));
      grid.onpointerleave = () => aim(null);
      grid.onpointercancel = () => aim(null);
      grid.onfocusin = e => { if (e.target.matches(":focus-visible")) aim(e.target.closest(".cl")); };
      grid.onfocusout = () => aim(null);
      for (const [t, tip] of [
        ["TRACK", "TRACK · CLICK = SELECT · DOUBLE-CLICK = RENAME · DROP AUDIO = LOAD"], ["TYPE", "INSTRUMENT TYPE · CLICK ONE = CHOOSE · ALSO IN DEVICE"],
        ["M", "MUTE"], ["S", "SOLO"], ["LEVEL", "TRACK LEVEL · BAR BEHIND = LIVE SIGNAL"], ["PAN", "TRACK PAN"],
      ]) grid.append(h("div.mx-h", { text: t, tip }));
      for (let p = 0; p < 8; p++) {
        // The length is a value like any other: drag, wheel or type it. Shown capped to what the signature allows.
        const len = { get bars() { return Math.min(P().pats[p].bars, App.maxBars(P())); }, set bars(v) { P().pats[p].bars = v; } };
        const bars = UI.param(barsDef, () => len, () => { App.Ed.sync(); sync(); }, { cls: "c", of: "PATTERN " + PATS[p] });
        const e = h("div.mx-p.dg", { tip: "PATTERN " + PATS[p] + " · CLICK = SELECT · DRAG ONTO THE SONG ROW = ADD · DRAG ONTO ANOTHER PATTERN = COPY · RIGHT-CLICK = MENU" }, h("b", { text: PATS[p] }), bars);
        e.onpointerdown = (ev) => {
          if (ev.button !== 0 || ev.target.closest(".pm")) return;
          UI.drag(ev, { type: "pat", data: p, label: "PATTERN " + PATS[p], hint: "DROP ON THE SONG ROW = ADD TO THE SONG · ON ANOTHER PATTERN = COPY EVERY TRACK", click: () => App.select(P().sel.t, p) });
        };
        e.oncontextmenu = (ev) => { if (!ev.target.closest(".pm")) patMenu(e, p); };
        UI.drop(e, { pat: (src) => App.copyPattern(src, p), material:data=>App.Library.drop(data,{p}) });
        e.bars = bars;
        heads.push(e);
        grid.append(e);
      }
      for (let t = 0; t < 8; t++) {
        const T = () => P().tracks[t];
        const push = () => { App.E && App.E.syncTrack(t); App.touch(); };
        const drops = { file: (f) => App.dropFiles(f, { ti: t }), take: () => App.dropTake({ ti: t }) };
        const nm = h("div.mx-n.dg", { tip: "TRACK " + pad2(t + 1) + " · CLICK = SELECT · DOUBLE-CLICK = RENAME · DRAG ONTO ANOTHER TRACK = COPY THE DEVICE · DROP AUDIO = LOAD · RIGHT-CLICK = MENU" }, h("i", { text: pad2(t + 1) }), h("span"));
        const rename = () => UI.edit(nm, T().name, (s) => {
          const was = T().name;
          T().name = s.toUpperCase().slice(0, 10); App.commit(); sync(); App.Dv.build(); App.Ed.sync();
          if (T().name !== was) UI.msg("TRACK " + pad2(t + 1) + " " + was + " RENAMED " + T().name);
        }, 10);
        nm.onpointerdown = (ev) => {
          if (ev.button === 0) UI.drag(ev, { type: "track", data: t, label: "DEVICE " + pad2(t + 1) + " " + T().name, hint: "DROP ON ANOTHER TRACK = COPY THIS INSTRUMENT THERE · NOTES AND MIXER STAY", click: () => App.select(t) });
        };
        nm.ondblclick = rename;
        nm.oncontextmenu = () => trackMenu(nm, t, rename);
        UI.drop(nm, {...drops, track: (src) => App.copyDevice(src, t), material:data=>App.Library.drop(data,{ti:t})});
        // A list: a click opens it, like a right-click. Opening it selects nothing; the choice selects the track.
        const kd = h("div.mx-k", {tip:"INSTRUMENT TYPE · CLICK = CHOOSE · NOTES STAY · EACH TYPE KEEPS ITS OWN SETTINGS"});
        kd.onclick = kd.oncontextmenu = () => UI.menu(kd, Object.entries(instruments).map(([k, name]) => ({ label: name, value: k, on: P().tracks[t].kind === k, tip: kindTip(name) })), (k) => { App.select(t); changeKind(t, k); }, { label: "Instrument type" });
        const mB = h("button.mx-b.m", { text: "M", tip: "MUTE · ALT-CLICK = MUTE ALL THE OTHERS, AGAIN = NONE", type: "button" }), sB = h("button.mx-b.s", { text: "S", tip: "SOLO · ALT-CLICK = SOLO ONLY THIS ONE, AGAIN = NONE", type: "button" });
        // ALT makes the switch exclusive; a second ALT-click on the same row clears the whole column.
        const flip = (key, only) => (ev) => {
          const all = P().tracks;
          if (!ev.altKey) all[t][key] ^= 1;
          else {
            const alone = all.every((x, i) => !!x[key] === (only ? i === t : i !== t));
            all.forEach((x, i) => (x[key] = alone ? 0 : +(only ? i === t : i !== t)));
          }
          App.commit(); App.E && App.E.syncAll(); sync();
          // The switch says what it did, and with solo which tracks are left to hear.
          const name = pad2(t + 1) + " " + all[t].name, on = all.map((x, i) => (x[key] ? pad2(i + 1) : "")).filter(Boolean);
          const heard = key === "solo" ? (on.length ? " · HEARD: " + on.join(" ") : " · EVERY TRACK HEARD") : "";
          if (ev.altKey) UI.msg(!on.length ? "NO TRACK " + (key === "mute" ? "MUTED" : "SOLOED") : key === "mute" ? "ALL BUT " + name + " MUTED" : "ONLY " + name + " SOLOED");
          else UI.msg(name + (key === "mute" ? (all[t].mute ? " MUTED" : " UNMUTED") : all[t].solo ? " SOLO ON" : " SOLO OFF") + heard);
        };
        mB.onclick = flip("mute", false);
        sB.onclick = flip("solo", true);
        // A finger has no ALT: the switch's menu does what ALT-click does.
        for (const [b, key, only] of [[mB, "mute", false], [sB, "solo", true]]) b.oncontextmenu = () => {
          const alone = P().tracks.every((x, i) => !!x[key] === (only ? i === t : i !== t));
          const name = pad2(t + 1) + " " + T().name;
          pick(b, [{ label: alone ? (only ? "Clear every solo" : "Unmute every track") : only ? "Solo only this one" : "Mute all the others", value: "x", key: "ALT-CLICK",
            tip: alone ? (only ? "SOLO OFF ON EVERY TRACK · EVERY TRACK HEARD" : "EVERY TRACK UNMUTED") : only ? "SOLO ON " + name + " AND OFF ON EVERY OTHER TRACK" : "EVERY OTHER TRACK MUTED · " + name + " UNMUTED" }],
            { x: () => flip(key, only)({ altKey: true }) }, (only ? "Solo " : "Mute ") + pad2(t + 1) + " " + T().name);
        };
        const of = () => pad2(t + 1) + " " + T().name, vol = UI.param(DEF.trk.vol, T, push, { cls: "c", meter: true, of }), pan = UI.param(DEF.trk.pan, T, push, { cls: "c", of });
        grid.append(nm, kd, mB, sB, vol, pan);
        const row = { nm, kd, mB, sB, vol, pan, cl: [] };
        for (let p = 0; p < 8; p++) {
          const c = h("div.cl", { tip: "CLIP " + pad2(t + 1) + "/" + PATS[p] + " · CLICK = EDIT · DRAG = COPY TO ANOTHER CELL · RIGHT-CLICK = MENU" });
          c.onpointerdown = (ev) => {
            if (ev.button !== 0) return;
            c.touched = ev.pointerType === "touch";
            if (App.filled(t, p)) UI.drag(ev, { type: "clip", data: { t, p }, label: "CLIP " + pad2(t + 1) + "/" + PATS[p], hint: "DROP ON A CELL = COPY · ON A FILLED CELL = CHOOSE HOW TO COMBINE", click: () => App.select(t, p) });
            else if (!c.touched) App.select(t, p);
          };
          // A finger selects an empty cell when it lifts: one that went down to scroll the matrix selects nothing.
          c.onclick = () => { if (c.touched && !App.filled(t, p)) App.select(t, p); };
          c.oncontextmenu = () => clipMenu(c, t, p);
          UI.drop(c, { clip: (src) => App.copyClip(src, { t, p }), ...drops, material:data=>App.Library.drop(data,{ti:t,p}) });
          row.cl.push(c); cells.push(c);
          grid.append(c);
        }
        rows.push(row);
      }
      cv = h("canvas.mx-cv"); ph = h("div.mx-ph");
      grid.append(cv, ph);
      cx = cv.getContext("2d");

      // What the transport follows is always readable here: SONG (lit = the chain, unlit = the selected pattern), or
      // LIVE / REPLAY while launched clips or the replay of recorded launches have taken it over. One click gives it back.
      songB = btn("SONG", "", () => {
        const p = P();
        if (p.performance.source !== "arrangement") {
          App.Live.source("arrangement");
          UI.msg("TRANSPORT PLAYS " + (App.Seq.songOn() ? "THE SONG" : "PATTERN " + PATS[p.sel.p]) + " AGAIN · LIVE… LAUNCHES CLIPS");
          sync(); App.Top.sync(); return;
        }
        if (!p.chain.length) { UI.msg("NO SONG YET · DRAG PATTERN LETTERS ONTO THE SLOTS, OR ARRANGE… · THE SELECTED PATTERN LOOPS"); return; }
        p.song ^= 1;
        App.commit();
        if (App.Seq.playing) App.Seq.play();
        sync(); App.Top.sync();
        // What PLAY plays now: the song from its start slot, or the selected pattern on its own.
        UI.msg(p.song ? "SONG MODE ON · PLAY RUNS THE SONG FROM SLOT " + pad2(App.Seq.start() + 1) : "SONG MODE OFF · PATTERN " + PATS[p.sel.p] + " LOOPS");
      }, "sgb.tog");
      const arrange = has("arrange", btn("ARRANGE…", "SONG ORDER, SECTIONS, TEMPO AND METER MAP, SONG AUTOMATION", () => App.Song.open()));
      songEl = h("div.mx-s", null, songB, arrange, has("chords", btn("CHORDS…","SONG CHORD TRACK · TRACKS CAN FOLLOW ITS ROOTS OR CHORDS", () => App.Harmony.open())), has("audio", btn("AUDIO…","AUDIO TIMELINE, TAKES AND LOOPER", () => App.AudioStudio.open())));
      for (let i = 0; i < 32; i++) {
        const s = h("div.sl", { tip: "SONG SLOT · CLICK = START HERE · DRAG = MOVE · DROP A PATTERN TO INSERT" });
        s.onpointerdown = (ev) => {
          const ch = P().chain;
          if (ev.button !== 0) return;
          if (i >= ch.length) return;
          const rest = !!P().arrangement?.slots?.[i]?.rest; // empty bars: stored as pattern A, but they are no pattern
          UI.drag(ev, { type: "song", data: i, label: "SLOT " + pad2(i + 1) + " · " + (rest ? "EMPTY BARS" : PATS[ch[i]]), hint: "DROP ON ANOTHER SLOT = MOVE IT THERE", click: () => { App.Seq.startAt(i); if (!rest) App.select(P().sel.t, ch[i]); sync(); slotSaid(i, false); } });
        };
        s.oncontextmenu = () => { if (i < P().chain.length) slotMenu(s, i); };
        UI.drop(s, { pat: (p) => App.Song.insert(i, p), song: (j) => App.Song.move(j, i) });
        slots.push(s);
        songEl.append(s);
      }
      lenEl = h("div.mx-len", { tip: "SONG LENGTH" });
      songEl.append(lenEl);
      contextEl = h("span.ti");
      const process = btn("BATCH EDIT…", "BATCH EDIT NOTES, AUTOMATION, MIX OR INSTRUMENT SETTINGS", () => App.Operations.open());
      const phrase = btn("PHRASE…", "SET LENGTH, REPEAT, STRETCH OR COMBINE CLIPS AND PATTERNS", () => App.Phrases.open("clip"));
      liveB = btn("LIVE…", "", () => App.Live.open(), "tog");
      el.append(h("div.hd.matrix-head", null, h("span.tg", {text:"CLIP MATRIX"}), contextEl, h("span.sp"), liveB, process, phrase), grid, songEl);
    }

    /* ── every object answers a right-click with the things that can be done to it ── */
    const pick = (el, items, run, label) => UI.menu(el, items, (v) => run[v] && run[v](), { label });
    // Opening a clip's or a pattern's menu changes nothing: in pattern mode a new selection is cued, and a look at the
    // menu used to switch the loop that was playing. An item that works on the selection selects its object first.
    const clipMenu = (el, t, p) => {
      const has = App.filled(t, p), at = (fn) => () => { App.select(t, p); fn(); }, empty = "CLIP " + pad2(t + 1) + "/" + PATS[p] + " IS EMPTY";
      pick(el, [
        { label: "Duplicate to next free cell", value: "dup", disabled: !has, why: empty, tip: "COPY THIS CLIP TO THE NEXT EMPTY PATTERN OF TRACK " + pad2(t + 1) },
        { label: "Clear", value: "clear", disabled: !has, why: empty, tip: "REMOVE THE CLIP'S NOTES, CURVES AND LOOP LENGTH · UNDO BRINGS THEM BACK" },
        "-",
        { label: "Length, repeat, stretch…", value: "phrase", tip: "SET THE CLIP'S LENGTH, REPEAT OR STRETCH IT, OR COMBINE IT WITH OTHERS" },
        { label: "Batch edit…", value: "batch", tip: "QUANTIZE, SCALE, VELOCITY, LEGATO AND CLEAN-UP ON THIS CLIP OR A WIDER TARGET · PREVIEWED FIRST" },
        { label: "Save to library…", value: "lib", disabled: !has, why: empty, tip: "THE MATERIAL LIBRARY · SAVE MATERIAL KEEPS THIS CLIP WITH ITS SOUND FOR ANY PROJECT" },
      ], { dup: () => App.duplicateClip(t, p), clear: () => App.clearClip(t, p), phrase: at(() => App.Phrases.open("clip")), batch: at(() => App.Operations.open()), lib: at(() => App.Library.open()) },
      "Clip " + pad2(t + 1) + "/" + PATS[p]);
    };
    const patMenu = (el, p) => {
      const has = P().tracks.some((_, t) => App.filled(t, p)), at = (fn) => () => { App.select(P().sel.t, p); fn(); }, empty = "PATTERN " + PATS[p] + " IS EMPTY ON EVERY TRACK";
      pick(el, [
        { label: "Add to song", value: "song", disabled: P().chain.length >= 32, why: "SONG IS FULL · 32 SLOTS · REMOVE A SLOT FIRST", tip: "ADD PATTERN " + PATS[p] + " TO THE END OF THE SONG" },
        { label: "Duplicate to next free pattern", value: "dup", disabled: !has, why: empty, tip: "COPY EVERY TRACK OF PATTERN " + PATS[p] + " TO THE NEXT PATTERN THAT IS EMPTY" },
        { label: "Clear all tracks", value: "clear", disabled: !has, why: empty, tip: "REMOVE THE NOTES AND CURVES OF PATTERN " + PATS[p] + " ON EVERY TRACK · UNDO BRINGS THEM BACK" },
        "-",
        { label: "Length, repeat, stretch…", value: "phrase", tip: "SET THE PATTERN'S LENGTH, REPEAT OR STRETCH IT ON EVERY TRACK" },
        { label: "Save to library…", value: "lib", disabled: !has, why: empty, tip: "THE MATERIAL LIBRARY · CHOOSE WHOLE PATTERN, THEN SAVE MATERIAL KEEPS EVERY TRACK OF IT" },
      ], { song: () => App.Song.insert(P().chain.length, p), dup: () => App.duplicatePattern(p), clear: () => App.clearPattern(p), phrase: at(() => App.Phrases.open("pattern")), lib: at(() => App.Library.open()) },
      "Pattern " + PATS[p]);
    };
    // The track's menu as well: opening it selects nothing. The device it shows, or the editors that work on the
    // selected track (Patch…, Modulation…), select the track when they are chosen.
    const trackMenu = (el, t, rename) => {
      const T = P().tracks[t], at = (fn) => () => { App.select(t); fn(); };
      pick(el, [
        { label: "Rename", value: "rename", tip: "TYPE A NEW NAME FOR TRACK " + pad2(t + 1) + " · OR DOUBLE-CLICK THE NAME" },
        "-",
        ...Object.entries(instruments).map(([k, name]) => ({ label: name, value: k, on: T.kind === k, key: "DEVICE", tip: kindTip(name) })),
        "-",
        { label: "Patch…", value: "patch", tip: "LOAD AN INSTRUMENT SOUND OR COPY THE SOUND OF ANOTHER TRACK" }, { label: "Modulation…", value: "mod", tip: "ROUTE LFOS, MACROS, VELOCITY AND ENVELOPES TO THE DEVICE AND ITS MIXER STRIP" }, { label: "Routing…", value: "mix", tip: "THE TRACK'S INSERTS, BUS, PARALLEL AND BAND SPLITS AND SIDECHAIN" }, { label: "Track EQ…", value: "eq", tip: "FOUR PARAMETRIC BANDS OVER THE TRACK'S LIVE SPECTRUM" },
        "-",
        ...(ownSound(t, T) ? [{ label: "Back to " + App.origin(t).name + " patch", value: "own", tip: "THE SYNTH GOES BACK TO THE " + App.origin(t).name + " SOUND THE TRACK STARTS WITH · UNDO REVERTS" }, { label: "Blank synth", value: "device", tip: "A PLAIN SYNTH AT ITS DEFAULT VALUES IN PLACE OF THE TRACK'S SOUND · UNDO REVERTS" }] : [{ label: "Reset device to default", value: "device", tip: "THE DEVICE'S VALUES BACK TO DEFAULT · LOADED AUDIO STAYS · UNDO REVERTS" }]),
        { label: "Reset level, pan and sends", value: "strip", tip: "LEVEL, PAN, SENDS, MUTE AND SOLO BACK TO HOW THE TRACK STARTS · UNDO REVERTS" },
        { label: "Clear all clips", value: "clear", disabled: !T.clips.some((_, k) => App.filled(t, k)), why: "TRACK " + pad2(t + 1) + " HAS NO NOTES OR CURVES", tip: "REMOVE THE NOTES AND CURVES OF ALL EIGHT CLIPS OF TRACK " + pad2(t + 1) + " · UNDO BRINGS THEM BACK" },
      ], { rename, syn: at(() => changeKind(t, "syn")), kit: at(() => changeKind(t, "kit")), smp: at(() => changeKind(t, "smp")), patch: at(() => App.Patches.open()), mod: at(() => App.Rack.modulate()),
        mix: () => App.Rack.mixer(t), eq: () => App.ParametricEQ.open(t), own: () => resetDevice(t, true), device: () => resetDevice(t), strip: () => resetStrip(t), clear: () => App.clearTrack(t) },
      "Track " + pad2(t + 1) + " " + T.name);
    };
    // Where PLAY starts, said with each pick of a slot. "Start here" asks for the song from that slot: with song mode off
    // nothing would have changed, so it turns song mode on. A click on a slot with song mode off selects its pattern.
    const slotSaid = (i, turnedOn) => {
      const p = P(), what = "SLOT " + pad2(i + 1) + " (" + (p.arrangement?.slots?.[i]?.rest ? "EMPTY BARS" : PATS[p.chain[i]]) + ")";
      if (p.performance.source !== "arrangement") UI.msg((p.performance.source === "live" ? "LIVE" : "THE REPLAY") + " HAS THE TRANSPORT · THE SONG STARTS AT " + what + " WHEN IT HANDS IT BACK");
      else if (!App.Seq.songOn()) UI.msg(what + " · SONG MODE IS OFF, SO PLAY LOOPS PATTERN " + PATS[p.sel.p] + " · START HERE IN THE SLOT'S MENU PLAYS THE SONG FROM IT");
      else UI.msg((turnedOn ? "SONG MODE ON · " : "") + "PLAY STARTS AT " + what + (App.Seq.playing ? " · PLAYING FROM THERE" : ""));
    };
    const startHere = (i) => {
      const p = P(), turnOn = !p.song && p.performance.source === "arrangement";
      if (turnOn) { p.song = 1; App.commit(); }
      App.Seq.startAt(i); // while the song plays, it goes on from this slot
      sync(); App.Top.sync();
      slotSaid(i, turnOn);
    };
    const slotMenu = (el, i) => {
      const pat = P().chain[i], rest = !!P().arrangement?.slots?.[i]?.rest;
      pick(el, [
        { label: "Start here", value: "start", tip: "PLAY STARTS THE SONG FROM THIS SLOT · TURNS SONG MODE ON" }, { label: rest ? "Empty bars" : "Edit pattern " + PATS[pat], value: "edit", disabled: rest, why: "EMPTY BARS HOLD NO PATTERN TO EDIT", tip: rest ? "" : "SELECT PATTERN " + PATS[pat] + " IN THE MATRIX AND THE EDITOR" }, { label: "Remove from song", value: "remove", tip: "TAKE THIS SLOT OUT OF THE SONG · THE PATTERN STAYS" },
        "-", { label: "Arrange…", value: "arr", tip: "SONG ORDER, SECTIONS, TEMPO AND METER MAP, SONG AUTOMATION" },
      ], { start: () => startHere(i), edit: () => App.select(P().sel.t, pat), remove: () => App.Song.remove(i), arr: () => App.Song.open() },
      "Song slot " + pad2(i + 1));
    };

    function sync() {
      const p = P(), s = p.sel, any = p.tracks.some((x) => x.solo), cue = App.Seq.queued();
      barsDef.max = App.maxBars(p);
      contextEl.textContent = p.tracks[s.t].name + " / " + PATS[s.p];
      heads.forEach((e, k) => {
        e.classList.toggle("sel", k === s.p);
        e.classList.toggle("cue", cue === k);
        e.bars.paint();
      });
      rows.forEach((r, t) => {
        const T = p.tracks[t], on = t === s.t;
        r.nm.lastChild.textContent = T.name;
        r.kd.textContent = KIND[T.kind];
        r.kd.dataset.tip = instruments[T.kind].toUpperCase() + " · INSTRUMENT TYPE · CLICK = CHOOSE · NOTES STAY · EACH TYPE KEEPS ITS OWN SETTINGS"; // DRM, SYN, SMP spelled out

        r.nm.classList.toggle("sel", on); r.kd.classList.toggle("sel", on);
        r.nm.classList.toggle("off", !!T.mute || (any && !T.solo));
        r.mB.setAttribute("aria-label", "Mute " + T.name); r.mB.setAttribute("aria-pressed", String(!!T.mute));
        r.sB.setAttribute("aria-label", "Solo " + T.name); r.sB.setAttribute("aria-pressed", String(!!T.solo));
        r.mB.classList.toggle("on", !!T.mute); r.sB.classList.toggle("on", !!T.solo);
        r.vol.paint(); r.pan.paint();
        r.cl.forEach((c, k) => {
          c.classList.toggle("in-track", on);
          c.classList.toggle("in-pattern", k === s.p);
          c.classList.toggle("sel", on && k === s.p);
        });
      });
      // Lit only while the transport really follows the song; launched clips or the replay have taken it over otherwise.
      const src = p.performance.source, arranged = src === "arrangement", other = src === "take" ? "THE REPLAY OF LAUNCHES RECORDED IN LIVE…" : "CLIPS LAUNCHED IN LIVE…";
      songB.textContent = arranged ? "SONG" : src === "take" ? "REPLAY" : "LIVE";
      songB.classList.toggle("on", !arranged || (!!p.song && p.chain.length > 0));
      songB.classList.toggle("over", !arranged);
      songB.setAttribute("aria-label", arranged ? "Song mode" : "Transport source: " + (src === "take" ? "replay" : src) + ". Back to patterns");
      songB.dataset.tip = arranged ? (p.chain.length ? "SONG MODE · ON = PLAY THE CHAIN · OFF = LOOP THE SELECTED PATTERN" : "NO SONG YET · DROP PATTERN LETTERS ON THE SLOTS · THE SELECTED PATTERN LOOPS")
        : "THE TRANSPORT PLAYS " + other + ", NOT THE SELECTED PATTERN · CLICK = BACK TO PATTERN AND SONG";
      liveB.classList.toggle("on", !arranged); liveB.classList.toggle("over", !arranged); liveB.setAttribute("aria-pressed", String(!arranged));
      liveB.dataset.tip = arranged ? "LAUNCH CLIPS PER TRACK AND RECORD THE LAUNCHES · TAKES OVER THE TRANSPORT UNTIL IT STOPS"
        : "THE TRANSPORT PLAYS " + other + " · OPEN THE LAUNCHER · " + songB.textContent + " IN THE SONG ROW = BACK TO PATTERNS";
      songEl.classList.toggle("off", !p.song || !arranged);
      const spans=App.Conductor.layout(p,p.chain);
      slots.forEach((e, i) => {
        const has = i < p.chain.length;
        e.textContent = has ? spans[i].rest?"—":PATS[p.chain[i]] : "";
        e.dataset.tip = has ? "SLOT " + pad2(i+1) + " · CLICK = START HERE · DRAG = MOVE · RIGHT-CLICK = MENU" : "DROP A PATTERN HERE TO ADD IT TO THE SONG";
        e.classList.toggle("e", !has);
        e.classList.toggle("dg", has);
        e.classList.toggle("at", has && !!p.song && i === App.Seq.start());
      });
      const end=spans.at(-1)?.end||0,m=App.Conductor.position(p,end);
      const bars=m.bar+Number(m.inside>0); lenEl.textContent = p.chain.length ? bars+(bars===1?" BAR":" BARS") : "";
      draw();
    }

    // Clip thumbnails: one canvas laid over the 8×8 cell block.
    function draw() {
      if (!cv || cells.length < 64) return;
      // Recording can redraw just the thumbnails. Update the empty marks and grips before measuring the grid.
      cells.forEach((c, i) => c.classList.toggle("dg", App.filled(Math.floor(i / 8), i % 8)));
      const a = cells[0], b = cells[63], left = a.offsetLeft, top = a.offsetTop;
      if (!a.offsetWidth) return;
      cv.style.left = left + "px"; cv.style.top = top + "px";
      cv.style.width = b.offsetLeft + b.offsetWidth - left + "px"; cv.style.height = b.offsetTop + b.offsetHeight - top + "px";
      const D = UI.fit(cv), C = App.C, p = P(), any = p.tracks.some((x) => x.solo), m = Math.round(2.5 * D);
      cx.clearRect(0, 0, cv.width, cv.height);
      for (let t = 0; t < 8; t++) {
        const T = p.tracks[t], rowsUp = T.kind === "kit" || (T.kind === "smp" && T.smp.mode === 1);
        cx.fillStyle = T.mute || (any && !T.solo) ? C.t3 : t === p.sel.t ? C.t1 : C.t2;
        for (let k = 0; k < 8; k++) {
          const clip = T.clips[k];
          const curves = Object.values(T.automation[k]);
          if (!clip.length && !curves.length) continue;
          const c = cells[t * 8 + k], n = App.Live.length(p,t,k);
          const x0 = (c.offsetLeft - left) * D + m, y0 = (c.offsetTop - top) * D + m, w = c.offsetWidth * D - 2 * m, hh = c.offsetHeight * D - 2 * m;
          if (curves.length) {
            const lane = curves[0], y = value => y0 + hh * (1-value);
            cx.save();
            cx.strokeStyle = C.am; cx.globalAlpha = 0.7; cx.beginPath();
            cx.moveTo(x0,y(App.curveValue(lane,0)));
            for (const point of lane.points) {
              if (point.s > n) break;
              const x = x0+w*point.s/n;
              cx.lineTo(x,y(App.curveValue(lane,point.s,point.v,"left"))); cx.lineTo(x,y(point.v));
            }
            cx.lineTo(x0+w,y(App.curveValue(lane,n)));
            cx.stroke(); cx.restore();
          }
          let lo = 127, hi = 0;
          for (const nt of clip) { if (nt.n < lo) lo = nt.n; if (nt.n > hi) hi = nt.n; }
          if (rowsUp) { lo = Math.min(lo, 36); hi = Math.max(hi, 43); }
          const span = Math.max(11, hi - lo), nh = clamp(hh / (span + 1), 1.5 * D, 4 * D);
          for (const nt of clip) {
            if (nt.s >= n) continue;
            const f = (nt.n - lo) / span;
            cx.globalAlpha = 0.35 + 0.65 * nt.v;
            cx.fillRect(Math.round(x0 + (w * nt.s) / n), Math.round(y0 + (hh - nh) * (rowsUp ? f : 1 - f)), Math.max(1, Math.round((w * Math.min(nt.l, n - nt.s)) / n - D)), Math.round(nh));
          }
        }
      }
      cx.globalAlpha = 1;
    }

    // Where the playhead stands among the clip cells, from the layout.
    const measure = (p) => ({ top: cells[0].offsetTop, bottom: cells[56].offsetTop + cells[56].offsetHeight, left: cells[p].offsetLeft, width: cells[p].offsetWidth });
    function frame(c) {
      const E = App.E, now = performance.now(), fall = 0.86 ** (clamp(now - (meterT || now), 0, 250) / (1000 / 60)), heard = App.heard();
      meterT = now;
      const independent = c && (P().performance.source !== "arrangement" || c.lanes?.some(l => l && l.n !== App.patSteps(P(),c.pat)));
      // Read before anything is written in this frame (main.js calls this first): a size read after a write lays the
      // page out once more.
      let at = c && !independent ? measure(c.pat) : null;
      if (E) for (let t = 0; t < 8; t++) {
        E.tracks[t].an.getFloatTimeDomainData(mbuf);
        let m = 0;
        for (let i = 0; i < 512; i++) { const a = mbuf[i] < 0 ? -mbuf[i] : mbuf[i]; if (a > m) m = a; }
        lv[t] = Math.max(m, lv[t] * fall);
        const w = dbN(lv[t], 54);
        if (w !== shown[t]) { shown[t] = w; rows[t].vol.meter.style.transform = "scaleX(" + w.toFixed(3) + ")"; }
      }
      for (let ti=0;ti<8;ti++) {
        const row=rows[ti], lane=independent && c.lanes?.[ti];
        if (row.playCell && (!lane || row.playCell!==row.cl[lane.p])) {row.playCell.classList.remove("running-clip");row.playCell=null;}
        if (lane && lane.p>=0) {
          row.playCell=row.cl[lane.p];row.playCell.classList.add("running-clip");
          row.playCell.style.setProperty("--clip-phase",100*(lane.s+clamp((heard-c.t)/c.span,0,1))/lane.n+"%");
        }
      }
      const pat = c && !independent ? c.pat : -1, slot = c && App.Seq.songOn() ? c.si : -1;
      if (pat !== runPat) { heads[runPat] && heads[runPat].classList.remove("run"); heads[pat] && heads[pat].classList.add("run"); runPat = pat; sync(); if (at) at = measure(c.pat); }
      if (slot !== runSlot) { slots[runSlot] && slots[runSlot].classList.remove("now"); slots[slot] && slots[slot].classList.add("now"); runSlot = slot; }
      if (!c || independent) { if (phOn) { ph.style.display = "none"; phOn = false; } return; }
      const f = (c.step + clamp((heard - c.t) / c.sd, 0, 1)) / App.patSteps(P(), c.pat);
      if (!phOn) { ph.style.display = "block"; phOn = true; }
      ph.style.height = at.bottom - at.top + "px";
      ph.style.transform = `translate(${at.left + at.width * Math.min(f, 0.999)}px,${at.top}px)`;
    }

    return { build, sync, draw, frame, barsDef, patMenu }; // a pattern's menu, wherever its letter stands (the pocket song view)
  })();

  /* ═════ DEVICE: the selected track's instrument ═════ */
  App.Dv = (() => {
    let waves = [], padEls = [];
    // Pads whose note is sounding (sequence or keys) get a lamp.
    const hit = (notes) => padEls.forEach(e => e.classList.toggle("hit", notes.has(Number(e.dataset.note))));

    // Envelope shape. Time axis is compressed so both a 2 ms click and an 8 s swell stay readable.
    const envView = (get) => {
      const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), pl = document.createElementNS(NS, "polyline");
      svg.setAttribute("viewBox", "0 0 100 30");
      svg.setAttribute("preserveAspectRatio", "none");
      svg.append(pl);
      const wrap = h("div.ev", { style: "grid-column:span 2", tip: "ENVELOPE SHAPE" }, svg);
      wrap.paint = () => {
        const [a, d, s, r] = get(), k = (t) => Math.log10(1 + t * 60), xa = k(a), xd = k(d), xr = k(r), tot = xa + xd + xr + 0.7, X = (v) => (v / tot) * 100, ys = 3 + 24 * (1 - s);
        pl.setAttribute("points", [[0, 27], [X(xa), 3], [X(xa + xd), ys], [X(xa + xd + 0.7), ys], [100, 27]].map((q) => q[0].toFixed(1) + "," + q[1].toFixed(1)).join(" "));
      };
      wrap.paint();
      return wrap;
    };

    const waveView = (cols, getId, obj, o) => {
      const cv = h("canvas"), wrap = h("div.wv", { style: `grid-column:span ${cols};grid-row:span 2`, tip: "SAMPLE · DRAG A MARKER = START / END · CLICK = PLAY · DROP AUDIO FILE = LOAD · HEIGHT IS SCALED TO THE SAMPLE'S PEAK" }, cv);
      const cx = cv.getContext("2d");
      const paint = (wrap.paint = () => {
        if (!wrap.isConnected) return;
        const D = UI.fit(cv), W = cv.width, H = cv.height, C = App.C, S = App.samples.get(getId()), L = Math.max(1, Math.round(D));
        cx.fillStyle = C.r0; cx.fillRect(0, 0, W, H);
        if (!S) {
          cx.font = `500 ${Math.round(App.rem * D)}px ${App.FONT}`; cx.textAlign = "center"; cx.textBaseline = "middle"; cx.fillStyle = C.t3;
          cx.fillText(getId() ? "AUDIO MISSING · DROP FILE" : "DROP AUDIO FILE", W / 2, H / 2);
          return;
        }
        const pk = S.peaks, n = pk.length / 2, lo = Math.min(obj.st, obj.en), hi = Math.max(obj.st, obj.en), gain = 0.47 / Math.max(S.peak, 0.001);
        for (let x = 0; x < W; x++) {
          const i0 = Math.floor((x / W) * n), i1 = Math.min(n, Math.max(i0 + 1, Math.floor(((x + 1) / W) * n)));
          let a = 1, b = -1;
          for (let i = i0; i < i1; i++) { if (pk[i * 2] < a) a = pk[i * 2]; if (pk[i * 2 + 1] > b) b = pk[i * 2 + 1]; }
          const y0 = Math.floor((0.5 - b * gain) * H), y1 = Math.ceil((0.5 - a * gain) * H), f = x / W;
          cx.fillStyle = f >= lo && f <= hi ? C.t2 : C.ln2;
          cx.fillRect(x, y0, 1, Math.max(L, y1 - y0));
        }
        const k = o.slices ? o.slices() : 0;
        cx.fillStyle = C.t3;
        if (k) for (const f of App.AudioDSP.sliceEdges(obj).slice(1,-1)) cx.fillRect(Math.round(f * W), 0, L, H);
        if (o.grain && obj.mode===2) {
          const pos=lo+obj.gpos*(hi-lo);
          cx.fillStyle=C.t1;cx.fillRect(Math.round(pos*W),0,2*L,H);
        }
        cx.fillStyle = C.am;
        for (const f of [obj.st, obj.en]) cx.fillRect(Math.min(W - L, Math.round(f * W)), 0, L, H);
      });
      wrap.onpointerdown = (e) => {
        if (e.button !== 0 || !App.samples.get(getId())) return;
        const r = wrap.getBoundingClientRect(), fx = (ev) => clamp((ev.clientX - r.left) / r.width, 0, 1), f0 = fx(e);
        const ds = Math.abs(f0 - obj.st) * r.width, de = Math.abs(f0 - obj.en) * r.width;
        if (Math.min(ds,de)>9 && o.grain && obj.mode===2) {
          const move=ev=>{const a=Math.min(obj.st,obj.en),b=Math.max(obj.st,obj.en);
            obj.gpos=clamp((fx(ev)-a)/Math.max(.00001,b-a),0,1);paint();o.grain();};
          const end=()=>{wrap.removeEventListener("pointermove",move);wrap.removeEventListener("pointerup",end);wrap.removeEventListener("pointercancel",end);App.commit();};
          wrap.setPointerCapture(e.pointerId);move(e);o.audition();wrap.addEventListener("pointermove",move);wrap.addEventListener("pointerup",end);wrap.addEventListener("pointercancel",end);return;
        }
        if (Math.min(ds, de) > 9) { o.audition(); return; }
        const key = ds <= de ? "st" : "en";
        let ch = false;
        wrap.setPointerCapture(e.pointerId);
        const mv = (ev) => {
          const v = +fx(ev).toFixed(4);
          if (v === obj[key]) return; // markers may cross: the engine plays the span between them either way
          obj[key] = v; ch = true;
          paint(); o.change();
        };
        const up = () => { wrap.removeEventListener("pointermove", mv); wrap.removeEventListener("pointerup", up); wrap.removeEventListener("pointercancel", up); if (ch) App.commit(); };
        wrap.addEventListener("pointermove", mv); wrap.addEventListener("pointerup", up); wrap.addEventListener("pointercancel", up);
      };
      const base = wrap.dataset.tip;
      wrap._tip = () => { const S = App.samples.get(getId()); return (S ? S.name + " · " + S.buffer.duration.toFixed(2) + " S · PEAK " + App.fDb(S.peak) + " DB    " : "") + (wrap.dataset.tip || base) + " · RIGHT-CLICK = MENU"; };
      wrap.oncontextmenu = () => {
        const has = !!App.samples.get(getId()), whole = obj.st === 0 && obj.en === 1;
        UI.menu(wrap, [
          { label: "Load audio…", value: "load", tip: "LOAD AN AUDIO FILE · OR DROP ONE ON THE WAVEFORM" },
          ...(o.edit ? [{ label: "Slices and warp…", value: "edit", disabled: !has, why: "LOAD AUDIO FIRST", tip: "CUT THE SAMPLE INTO SLICES AND FIT IT TO THE TEMPO" }] : []),
          { label: "Reset start and end", value: "span", disabled: !has || whole, why: has ? "START AND END ALREADY SPAN THE WHOLE SAMPLE" : "LOAD AUDIO FIRST", tip: "START AND END BACK TO THE WHOLE SAMPLE" },
          { label: "Remove audio", value: "remove", disabled: !has && !getId(), why: "NOTHING IS LOADED", tip: "TAKE THE AUDIO OFF · UNDO PUTS IT BACK" },
        ], (v) => {
          if (v === "load") App.pickFile("audio/*", (f) => App.dropFiles(f, o.tg));
          else if (v === "edit") o.edit();
          else if (v === "span") { obj.st = 0; obj.en = 1; App.commit(); o.change(); paint(); App.E?.syncTrack(o.tg.ti); }
          else if (v === "remove") { o.remove(); App.commit(); App.E?.cutTrack(o.tg.ti); App.E?.syncTrack(o.tg.ti); build(); App.Ed.sync(); UI.msg("AUDIO REMOVED · UNDO REVERTS"); }
        }, { label: "Sample" });
      };
      UI.drop(wrap, { file: (f) => App.dropFiles(f, o.tg), take: () => App.dropTake(o.tg) });
      waves.push(wrap);
      return wrap;
    };

    const smpTools = (tg, id) => {
      const S = App.samples.get(id), r = App.recTo, on = !!r && r.ti === tg.ti && r.pad === tg.pad;
      return [
        h("span.sn", { text: S ? S.name : "", tip: S ? S.name + " · " + S.buffer.duration.toFixed(2) + " S · PEAK " + App.fDb(S.peak) + " DB" : "" }), h("span.sp"),
        btn("LOAD…", "LOAD AN AUDIO FILE · OR DROP ONE ON THE WAVEFORM", () => App.pickFile("audio/*", (f) => App.dropFiles(f, tg))),
        on
          ? btn("STOP", "STOP RECORDING", () => App.recStop(), "rec.on")
          : btn("REC", "RECORD INTO THIS SAMPLER · INPUT = MIC / LINE · OUTPUT = RESAMPLE THE MIX", (e) =>
              UI.menu(e.currentTarget, [{ label: "INPUT", value: "in", key: "MIC / LINE", tip: "RECORD THE MICROPHONE OR LINE INPUT INTO THIS SAMPLER" }, { label: "OUTPUT", value: "out", key: "RESAMPLE", tip: "RECORD WHAT THE CONSOLE PLAYS INTO THIS SAMPLER" }], (src) => App.recStart(tg, src)), "rec.mnu"),
      ];
    };

    function build() {
      const el = $("dv"), p = P(), ti = p.sel.t, T = p.tracks[ti];
      el.innerHTML = "";
      waves = []; padEls = [];
      const repaint = () => { for (const pm of el.querySelectorAll(".pm")) pm.paint && pm.paint(); };
      const push = () => { App.E && App.E.syncTrack(ti); App.touch(); repaint(); };
      // Values that are set but do nothing in the state the device is in, and what would wake them.
      const idle = (d, arp) => {
        const lfo = () => !d.ldest && "NO EFFECT WHILE DEST IS OFF", fenv = () => !d.fenv && "NO EFFECT WHILE ENV IS 0";
        const osc2 = () => d.lv2 === 0 && d.fm === 0 && "OSC 2 IS SILENT · RAISE ITS LEVEL OR FM", ar = () => arp && !arp.mode && "NO EFFECT WHILE THE ARP IS OFF";
        // FM bends osc 1, so it is heard only through osc 1's level; the octave also moves the sub.
        const osc1 = () => d.lv1 === 0 && "OSC 1 IS SILENT · RAISE ITS LEVEL";
        // A one-shot sampler plays to the end of its sample or slice and lets go at once: no release follows.
        const shot = () => d.shot && d.mode !== 2 && (d.mode === 1 || !d.loop) && "NO EFFECT IN 1-SHOT · THE SAMPLE PLAYS TO ITS END · TURN 1-SHOT OFF" + (d.mode === 1 ? "" : " OR LOOP ON");
        const rules = { lw: lfo, lrate: lfo, ldiv: lfo, lsync: lfo, ldep: lfo, fa: fenv, fd: fenv, fs: fenv, fr: () => fenv() || shot(), ar: shot, w2: osc2, semi2: osc2, fine2: osc2,
          w1: osc1, fm: () => osc1() && "FM BENDS OSC 1, WHICH IS SILENT · RAISE ITS LEVEL", oct1: () => d.lv1 === 0 && d.sub === 0 && "OSC 1 AND THE SUB ARE SILENT · RAISE A LEVEL",
          scan: () => d.frames?.length < 2 && "ONE FRAME: NOTHING TO SCAN · DUPLICATE A FRAME IN EDIT…",
          glide: () => d.mode === 0 && "GLIDE NEEDS MONO MODE", rate: ar, oct: ar, gate: ar,
          shot: () => d.loop && d.mode !== 1 && "NO EFFECT WHILE LOOP IS ON", loop: () => d.mode === 1 && "SLICES PLAY ONCE · LOOP IS FOR PITCH AND ZONES",
          slices: () => d.mode !== 1 && "ONLY IN SLICE MODE", root: () => d.mode === 1 && "ROOT IS FOR PITCH AND GRAIN" };
        // An empty sampler plays nothing: every value but its mode waits for a sample, or in ZONES for a zone. The reason
        // leads the value's hint, so it is short enough to leave the name, the value and the gestures on the line.
        if (d !== T.smp) return rules;
        const empty = () => (d.mode === 3 ? !d.zones?.length && "NO ZONES · ZONES… ADDS THEM"
          : !d.id && "NO SAMPLE · LOAD…, DROP OR REC");
        for (const k of Object.keys(DEF.smp)) if (k !== "mode") { const own = rules[k]; rules[k] = () => empty() || (own ? own() : ""); }
        return rules;
      };
      const kinds = Object.entries(instruments).map(([k,name]) =>
        btn(name.toUpperCase(), "INSTRUMENT TYPE · NOTES STAY · EACH TYPE KEEPS ITS OWN SETTINGS",
          () => changeKind(ti, k), T.kind === k ? "on" : "")).map((b, i) => (b.setAttribute("aria-pressed", String(Object.keys(instruments)[i] === T.kind)), b));
      const patch = btn("PATCH…", "LOAD AN INSTRUMENT SOUND OR COPY THE SOUND OF ANOTHER TRACK", () => App.Patches.open());
      // The synth's engine stands beside the instrument type: both decide what the panel below is. In a one-column
      // module its longest name was cut at laptop sizes and lost its list mark.
      const engine = T.kind === "syn" ? UI.param(DEF.syn.design, T.syn, push, { done: build }) : null;
      el.append(h("div.hd", null, h("span.tg", {text:"DEVICE"}), h("span.ti", {text:pad2(ti+1) + " " + T.name}), h("span.grp", null, kinds), engine, h("span.sp"), has("mod", btn("MODULATION…", "ROUTE LFOS, MACROS, VELOCITY AND ENVELOPES TO THIS DEVICE AND ITS MIXER STRIP", () => App.Rack.modulate())), patch));

      const body = h("div.dv-b");
      // A value goes back to, and is dim at, the sound this track starts with (BASS's cutoff is 600), not the blank device.
      const home = App.origin(ti), at = (part, dc) => (k) => () => (part ? home[part]?.[k] : home[k]) ?? dc[k].def;
      const tp = (k) => UI.param(DEF.trk[k], T, push, { def: at("", DEF.trk)(k) });
      const outMod = () => mod("FX", 1, [tp("drive"), tp("dly"), tp("rev")]);
      const filler = (n) => (n > 0 ? h("div.md.fl", { style: `grid-column:span ${n}` }) : null);
      // FILTER / ENV / LFO blocks are identical for synth and sampler
      const shared = (d, dc) => {
        const fe = envView(() => [d.fa, d.fd, d.fs, d.fr]), ae = envView(() => [d.aa, d.ad, d.as, d.ar]), own = at(T.kind, dc);
        const rule = idle(d), q = (k, cb, o) => UI.param(dc[k], d, () => { push(); cb && cb(); }, { ...o, idle: rule[k], def: own(k) });
        return [
          mod("FILTER", 2, [q("ftype"), q("cut"), q("res"), q("fenv"), q("ftrk")]),
          mod("FILTER ENV", 2, [q("fa", fe.paint), q("fd", fe.paint), q("fs", fe.paint), q("fr", fe.paint), fe]),
          mod("AMP ENV", 2, [q("aa", ae.paint), q("ad", ae.paint), q("as", ae.paint), q("ar", ae.paint), ae]),
          mod("LFO", 2, [q("lw"), d.lsync ? q("ldiv") : q("lrate"), q("lsync", null, { done: build }), q("ldest"), q("ldep")]),
        ];
      };

      if (T.kind === "syn") {
        const d = T.syn, rule = idle(d, T.arp), own = at("syn", DEF.syn), q = (k,o) => UI.param(DEF.syn[k], d, push, { ...o, idle: rule[k], def: own(k) });
        const a = (k) => UI.param(DEF.arp[k], T.arp, (key, v) => {
          App.touch(); repaint();
          if (key === "mode" && v) UI.msg("ARP PLAYS THE CLIP'S NOTES · NOTES PLAYED BY HAND SOUND AS THEY ARE");
        }, { idle: k === "mode" ? null : rule[k], def: at("arp", DEF.arp)(k) });
        body.append(
          ...(d.design === 0 ? [
            mod("OSC 1", 1, [q("w1"), q("oct1"), q("lv1")]),
            mod("OSC 2", 2, [q("w2"), q("lv2"), q("semi2"), q("fine2")]),
            mod("MIX", 1, [q("sub"), q("noise"), q("fm")])
          ] : [mod(d.design === 1 ? "PATCH GRAPH" : "WAVETABLE", 4,
            [h("div.inst-overview",{style:"grid-column:span 4;grid-row:span 2",text:d.design === 1 ? (App.InstrumentLab.heard(d.graph).size ? d.graph.nodes.length+" MODULE"+(d.graph.nodes.length===1?"":"S")+" / "+d.graph.cables.length+" CABLE"+(d.graph.cables.length===1?"":"S") : "SILENT: NOTHING REACHES OUTPUT") : d.frames.length+" FRAMES / "+App.InstrumentLab.PARTIALS+" PARTIALS"}),
              ...(d.design===2?[q("scan")]:[])],
            [btn(d.design===1?"WIRE…":"EDIT…",d.design===1?"WIRE AND EDIT THE SYNTH MODULES":"BUILD FRAMES FROM HARMONICS OR AUDIO",()=>App.InstrumentLab.open(d.design===1?"graph":"table",ti))])]),
          ...shared(d, DEF.syn),
          mod("VOICE", 2, [q("mode"), q("glide")]),
          mod("ARP", 2, [a("mode"), a("rate"), a("oct"), a("gate")]), outMod(),
        );
      } else if (T.kind === "smp") {
        const d = T.smp, tg = { ti };
        let st, en, position;
        const wv = waveView(4, () => d.id, d, {
          tg, grain:()=>{position?.paint();push();}, slices: () => (d.mode === 1 ? d.slices : 0), change: () => { st.paint(); en.paint(); },
          edit: () => App.AudioStudio.editSample(ti), remove: () => Object.assign(d, { id: "", st: 0, en: 1, markers: [], warpSource: "", warpSpec: null }),
          audition: () => { const E = App.audio(); E && E.play(ti, d.mode === 1 ? 36 : d.root, 0.9, 0, 4); },
        });
        const rule = idle(d);
        // A change of mode can leave the clip with nothing to play: it says so, and what to do.
        const entered = () => {
          const notes = T.clips.flat();
          if (d.mode === 3 && !d.zones.length) UI.msg("NO ZONES YET, SO NOTHING PLAYS · ZONES… › " + (App.samples.has(d.id) ? "ADD LOADED SAMPLE, OR IMPORT SAMPLES" : "IMPORT SAMPLES"));
          else if (d.mode === 1) { const out = notes.filter((nt) => nt.n < 36 || nt.n >= 36 + d.slices).length; if (out) UI.msg(out + (out === 1 ? " NOTE LIES" : " NOTES LIE") + " OUTSIDE THE " + d.slices + " SLICES AND STAY SILENT · CTRL/CMD A, THEN MOVE OR DELETE"); }
        };
        const q = (k, o) => UI.param(DEF.smp[k], d, (key) => {
          if (key === "slices" && d.markers?.length) UI.msg("CUSTOM SLICE POINTS REPLACED BY " + d.slices + " EQUAL SLICES · UNDO REVERTS");
          if (key === "mode") entered();
          push(); if (key === "st" || key === "en" || key === "slices") wv.paint(); if (key === "slices") { d.markers = []; App.Ed.sync(); }
        }, { ...o, idle: rule[k], def: at("smp", DEF.smp)(k) });
        st = q("st"); en = q("en");
        const mode=q("mode",{done:()=>{build();App.Ed.sync();App.Mx.draw();}});
        const zoning=d.mode===3, grain=d.mode===2;
        if(grain){
          position=UI.param(DEF.smp.gpos,d,()=>{push();wv.paint();},{idle:rule.gpos});
          wv.dataset.tip="GRAIN POSITION · DRAG THROUGH THE WAVEFORM · DRAG END MARKERS TO TRIM";
        }
        const summary=zoning?h("div.zone-summary",{style:"grid-column:span 4;grid-row:span 2","data-tip":"EACH KEY AND VELOCITY PLAYS THE SAMPLE MAPPED TO IT · UNMAPPED KEYS ARE SILENT · ZONES… EDITS THE MAP",
          text:(n=>n+(n===1?" ZONE · ":" ZONES · "))(d.zones.length)+(n=>n+(n===1?" SAMPLE":" SAMPLES"))(new Set(d.zones.map(z=>z.sample)).size)}):null;
        body.append(
          zoning ? mod("KEYMAP",4,[summary,st,en,q("tune"),q("rev")],[btn("ZONES…","ASSIGN KEYS, VELOCITIES AND ROUND ROBIN SAMPLES",()=>App.SamplerLab.zones(ti))])
            : mod("SAMPLE",4,[wv,st,en,q("root"),q("tune")],smpTools(tg,d.id)),
          mod(grain?"GRAINS":"PLAY",2,grain?[mode,position,q("gsize"),q("gdens"),q("gspray"),q("rev")]:
            zoning?[mode,q("shot"),q("loop")]:[mode,q("slices"),q("shot"),q("loop"),q("rev")],
            zoning?[]:[btn("EDIT…","TRANSIENT SLICES · WARP TEMPO · EDIT ANCHORS",()=>App.AudioStudio.editSample(ti))]),
          ...shared(d, DEF.smp),
          filler(2), outMod(),
        );
      } else {
        const kit=T.kit.pads;
        // A patch or a copied device can replace a 16-pad kit with an 8-pad kit.
        const k=p.sel.pad=Math.min(p.sel.pad,kit.length-1),pd=kit[k],tg={ti,pad:k};
        const first=k<8?0:8,bank=kit.slice(first,first+8);
        const bankButton=kit.length>8?btn(first?"9–16":"1–8","CHOOSE EIGHT PADS TO VIEW AND PLAY",e=>{
          const anchor=e.currentTarget;
          UI.menu(anchor,[0,8].map(start=>({label:start?"Pads 9–16":"Pads 1–8",value:String(start),on:first===start,tip:"SHOW AND PLAY PADS "+(start+1)+" TO "+(start+8)})),value=>{
            p.sel.pad=Number(value)+k%8;App.touch();build();App.Ed.draw();
            UI.msg("SHOWING PADS "+(Number(value)+1)+" TO "+(Number(value)+8));
          },{label:"Pad bank"});
        },"mnu"):null;
        if(bankButton)bankButton.setAttribute("aria-label","Pad bank");
        const pads = bank.map((x, within) => {
          const i=first+within;
          const e = h("div.pd.dg" + (i === k ? ".on" : ""), { tip: "PAD " + (i + 1) + " · CLICK = SELECT + PLAY · DRAG ONTO ANOTHER PAD = COPY THE SOUND, ALT = SWAP · DROP AUDIO = LOAD · RIGHT-CLICK = MENU" }, h("i", { text: i + 1 }), h("span", { text: x.name }), x.src ? h("u", { text: "SMP" }) : null);
          e.dataset.note=String(36+i);
          e.onpointerdown = (ev) => {
            if (ev.button !== 0) return;
            const E = App.audio();
            E && E.play(ti, 36 + i, 0.9);
            UI.drag(ev, { type: "pad", data: i, label: "PAD " + (i + 1) + " " + x.name, hint: "DROP ON ANOTHER PAD = COPY THIS SOUND THERE · HOLD ALT = SWAP THE TWO" });
            if (p.sel.pad !== i) { p.sel.pad = i; App.touch(); build(); App.Ed.draw(); }
          };
          e.oncontextmenu = () => padMenu(e, ti, i, () => UI.edit(e, x.name, (s) => { const was = x.name; x.name = s.toUpperCase().slice(0, 8); App.commit(); build(); App.Ed.sync(); if (x.name !== was) UI.msg("PAD " + (i + 1) + " " + was + " RENAMED " + x.name); }, 8));
          UI.drop(e, { file: (f) => App.dropFiles(f, { ti, pad: i }), take: () => App.dropTake({ ti, pad: i }), pad: (src, ev) => App.copyPad(ti, src, i, ev.altKey) });
          return e;
        });
        padEls = pads;
        const init=App.newPad(k);
        // What a synth pad's values do nothing for: a silent tone or noise, a sweep of 0 (CLAP, HAT and OPEN have no tone).
        const tone = () => !pd.src && pd.tone <= 0.001 && "TONE IS SILENT · RAISE ITS LEVEL", noise = () => pd.nz <= 0.001 && "NOISE IS SILENT · RAISE ITS LEVEL";
        // A SAMPLE pad with no audio plays nothing; its choke still cuts the pads it shares a group with.
        const bare = (x) => x.src && !x.id && "NO AUDIO ON THIS PAD YET, SO IT PLAYS NOTHING · LOAD…, DROP AUDIO ON THE PAD OR REC", none = () => bare(pd);
        const padIdle = { wave: tone, tune: tone, sweep: tone, dec: () => none() || tone(), swt: () => tone() || (pd.sweep === 0 && "NO EFFECT WHILE SWEEP IS 0"), col: noise, ndec: noise, burst: noise,
          st: none, en: none, pit: none, rev: none, pan: none, drive: none };
        const pp = (key, cb, o) => UI.param(DEF.pad[key], pd, (changed, v) => {
          // Back to the synth: the name and the long decay belonged to the audio that was loaded.
          if (changed === "src" && !v) { if (pd.dec === 4) pd.dec = init.dec; if (pd.id) pd.name = init.name; }
          App.touch(); repaint(); cb && cb();
        }, { ...o, idle: padIdle[key], def: () => init[key] });
        const levels = bank.map((pad,i) => UI.param(DEF.pad.lvl, pad, () => App.touch(), {label:pad.name,def:App.newPad(first+i).lvl,of:()=>"PAD "+(first+i+1)+" "+pad.name,idle:()=>bare(pad)}));
        body.append(mod("PADS", 4, pads, bankButton, "pads"));
        if (pd.src) {
          let st, en;
          const wv = waveView(5, () => pd.id, pd, { tg, change: () => { st.paint(); en.paint(); }, audition: () => { const E = App.audio(); E && E.play(ti, 36 + k, 0.9); },
            remove: () => Object.assign(pd, { ...init, lvl: pd.lvl }) });
          st = pp("st", wv.paint); en = pp("en", wv.paint);
          body.append(mod("SAMPLE", 5, [wv, st, en, pp("pit"), pp("dec"), pp("rev")], smpTools(tg, pd.id)));
        } else {
          body.append(
            mod("TONE", 3, [pp("wave"), pp("tune"), pp("tone"), pp("sweep"), pp("swt"), pp("dec")]),
            mod("NOISE", 2, [pp("nz"), pp("col"), pp("ndec"), pp("burst")]),
          );
        }
        body.append(mod("PAD " + (k + 1) + " · " + pd.name, 2, [pp("src", null, { done: () => { build(); App.Ed.draw(); } }), pp("chk"), pp("pan"), pp("drive")]), mod("KIT LEVELS", 4, levels, null, "pads"), filler(1), outMod());
      }
      el.append(body);
      requestAnimationFrame(paint);
      App.lamps();
    }

    function paint() { waves.forEach((w) => w.paint()); }
    // What can be done to a pad, wherever the pad is shown: here and on its row in the editor.
    const padMenu = (anchor, ti, i, rename) => UI.menu(anchor, [{ label: "Rename", value: "rename", tip: "TYPE A NEW NAME FOR PAD " + (i + 1) }, { label: "Load audio…", value: "load", tip: "PLAY AN AUDIO FILE ON PAD " + (i + 1) + " · OR DROP ONE ON IT" }, { label: "Back to init sound", value: "reset", tip: "PAD " + (i + 1) + " BACK TO ITS BUILT-IN " + App.newPad(i).name + " SOUND · ITS AUDIO AND SETTINGS GO · UNDO REVERTS" },
      { label: "Swap with pad", value: "swap", key: "ALT-DRAG", tip: "PAD " + (i + 1) + " TRADES ITS SOUND AND SETTINGS WITH THE PAD YOU PICK · THE NOTES STAY ON THEIR ROWS · UNDO REVERTS" }], (v) => {
      if (v === "rename") rename();
      else if (v === "load") App.pickFile("audio/*", (f) => App.dropFiles(f, { ti, pad: i }));
      // The pads to swap with, for a finger, which has no ALT to hold while it drags.
      else if (v === "swap") UI.menu(anchor, P().tracks[ti].kit.pads.map((x, j) => ({ label: "Pad " + (j + 1) + " " + x.name, value: j, disabled: j === i, why: "THIS IS PAD " + (i + 1) })), (j) => App.copyPad(ti, i, j, true), { label: "Swap pad " + (i + 1) + " with" });
      else App.resetPad(ti, i);
    }, { label: "Pad " + (i + 1) + " " + P().tracks[ti].kit.pads[i].name });
    return { build, paint, hit, padMenu };
  })();

  /* ═════ MASTER: send effects + output chain ═════ */
  App.Fx = (() => {
    let pms = [], grV, grB;
    function build() {
      const el = $("fx"), F = () => P().fx, push = () => { App.E && App.E.syncFx(); App.touch(); sync(); };
      el.innerHTML = "";
      pms = [];
      // The delay's TONE filters what goes round its loop, so it shapes the repeats only while there is feedback.
      const idle = { dtone: () => !F().dfb && "NO EFFECT WHILE FEEDBACK IS 0 · IT FILTERS THE REPEATS" };
      const q = (k) => { const e = UI.param(DEF.fx[k], F, push, { idle: idle[k] }); pms.push(e); return e; };
      grV = h("span.v", { text: "0.0" }); grB = h("i");
      const gr = h("div.pm.ro", { tip: "GAIN REDUCTION · DB · HOW MUCH COMPRESSOR + LIMITER PULL THE MIX DOWN" }, h("span.l", { text: "REDUCE" }), grV, h("span.b", null, grB));
      // The browser's compressors also raise everything that passes by a fixed make-up gain, which REDUCE does not show.
      gr._tip = () => { const m = App.masterMakeup(F().comp), say = (v) => "+" + v.toFixed(1);
        return "REDUCE " + grV.textContent + " DB · MAKE-UP " + say(m.comp + m.lim) + " DB (COMP " + say(m.comp) + ", LIMITER " + say(m.lim) + ") · REDUCE IS WHAT COMPRESSOR + LIMITER PULL THE MIX DOWN · THE BROWSER ADDS THE MAKE-UP AT EVERY LEVEL"; };
      el.append(
        h("div.hd", null, h("span.tg", { text: "MASTER" }), h("span.sp"),
          has("routing", btn("ROUTING…", "INSERT CHAINS, BUSES, PARALLEL AND BAND SPLITS, SIDECHAIN · PER TRACK AND BUS", () => App.Rack.mixer())),
          has("eq", btn("TRACK EQ…", "PARAMETRIC EQ OF THE SELECTED TRACK · FOUR BANDS OVER ITS LIVE SPECTRUM · THE EQ MODULE BELOW IS THE MASTER'S", () => App.ParametricEQ.open(P().sel.t))),
          has("scenes", btn("SCENES…", "SNAPSHOTS OF MIX AND DEVICE SETTINGS · RECALL, MORPH AND SONG CUES", () => App.Scenes.open()))),
        h("div.dv-b.f5", null,
          mod("DELAY / MIX SENDS", 2, [q("dtime"), q("dfb"), q("dtone"), q("dwid"), q("mixDelay"), q("mixReverb")]),
          mod("REVERB", 1, [...(P().impulse?.sample ? [h("div.inst-overview",{style:"grid-row:span 2",text:App.samples.get(P().impulse.sample)?.name || "CUSTOM IR",tip:"THE REVERB IS A RECORDED IMPULSE RESPONSE · IR… CHANGES OR REMOVES IT"})] : [q("rsize"), q("rdamp")]),
            h("div.md-cell",null,btn("IR…","IMPULSE RESPONSE · USE A RECORDED SPACE INSTEAD OF THE GENERATED REVERB",()=>App.SignalWorkshop.openImpulse()))]),
          mod("EQ", 1, [q("high"), q("mid"), q("low")]),
          mod("OUTPUT", 1, [q("comp"), gr, q("vol")])),
      );
      App.lamps();
    }
    function sync() { pms.forEach((p) => p.paint()); }
    function frame() {
      if (!App.E) return;
      const r = Math.min(0, App.E.reduction()), t = r > -0.05 ? "0.0" : r.toFixed(1);
      if (grV.textContent !== t) { grV.textContent = t; grB.style.width = clamp(-r / 20, 0, 1) * 100 + "%"; }
    }
    return { build, sync, frame };
  })();
})();
