/* MUSICLAB · main — boot, selection, clip + song actions, samples, keys, MIDI, files, frame loop */
(() => {
  "use strict";
  const { clamp, pad2 } = App, UI = App.UI, Seq = App.Seq;
  let session = 0;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const clock = () => { const d = new Date(); return pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()); };
  // A canvas keeps the glyphs it drew: text written before the console's font had come stayed in a system font. A canvas
  // that writes says how it draws, after setting its font; if that font is not in yet, it draws again once it is. WebKit
  // counts a face still on its way as present, so while the page fetches fonts the canvas also waits for them all.
  const lettering = new Map();
  App.lettering = (ctx, draw) => {
    const fonts = document.fonts;
    if (!fonts || (fonts.status === "loaded" && fonts.check(ctx.font))) return;
    const cv = ctx.canvas, asked = lettering.has(cv);
    lettering.set(cv, draw); // the latest way to draw it
    const settle = () => requestAnimationFrame(() => { const again = lettering.get(cv); lettering.delete(cv); if (again && cv.isConnected) again(); });
    if (!asked) Promise.all([fonts.load(ctx.font), fonts.ready]).then(settle, settle);
  };

  function theme() {
    const s = getComputedStyle(document.documentElement), v = (n) => s.getPropertyValue(n).trim();
    App.C = {
      pn: v("--pn"), ln: v("--ln"), ln2: v("--ln2"), ln3: v("--ln3"), t1: v("--t1"), t2: v("--t2"), t3: v("--t3"), am: v("--am"), rd: v("--rd"),
      r0: v("--r0"), r1: v("--r1"), r2: v("--r2"), r3: v("--r3"), hv: "rgba(255,180,0,0.075)", fill: "rgba(100,217,158,0.26)", fade: "rgba(13,23,24,0.3)",
    };
    App.FONT = '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
    App.rem = parseFloat(s.fontSize) || 10;
  }

  /* ── audio starts on the first gesture; browsers refuse sound before one ── */
  App.audio = () => {
    if (App.E) { if (App.E.ctx.state !== "running") App.E.ctx.resume().catch(() => UI.msg("AUDIO SUSPENDED · CLICK PLAY TO RESUME")); return App.E; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { UI.msg("THIS BROWSER HAS NO WEB AUDIO"); return null; }
    App.session("playback");
    try { App.E = App.Engine(new AC({ latencyHint: "interactive" }), () => App.P); } catch (e) { UI.msg("AUDIO OUTPUT FAILED TO START"); return null; }
    if(App.Kids?.active){App.KidsMusic.sync();App.E.source("out");}
    else {App.E.syncAll();if(built)App.Sg.source();}
    return App.E;
  };
  // Why the input did not open, said alike wherever it is opened: the permission (the browser's, or in the Android app
  // the device's, as its own notice says), no microphone at all, or one that another program holds.
  App.inputTrouble = (e) => e?.name === "NotAllowedError" || e?.name === "SecurityError"
    ? "MICROPHONE BLOCKED · ALLOW IT " + (App.inApp ? "FOR MUSICLAB IN THE DEVICE SETTINGS" : "FOR THIS PAGE IN THE BROWSER")
    : e?.name === "NotFoundError" || e?.name === "OverconstrainedError" ? "NO MICROPHONE FOUND · CONNECT ONE AND TRY AGAIN"
    : e?.name === "NotReadableError" || e?.name === "AbortError" ? "MICROPHONE BUSY · CLOSE THE PROGRAM THAT USES IT AND TRY AGAIN"
    : "INPUT UNAVAILABLE · CHECK THE MICROPHONE AND TRY AGAIN";

  App.refresh = () => {
    App.E && App.E.syncAll();
    App.Top.sync(); App.Mx.sync(); App.Ed.sync(); App.Dv.build(); App.Fx.build(); App.Sg.source();
    App.AudioStudio?.sync();
    App.lamps?.();
    App.restoreSamples().then((n) => { if (n) { App.Dv.build(); if(App.P.impulse?.sample){ App.E?.syncFx(); App.Fx.build(); } } }); // the sample name and waveform appear once decoded
  };
  App.doUndo = d => {
    App.releaseAll();
    App.recClose?.(); App.Ed.settle?.(); // a recording pass or a move still in progress becomes its own step first
    if (!(d<0 ? App.canUndo() : App.canRedo())) { UI.msg(d<0 ? "NOTHING TO UNDO" : "NOTHING TO REDO");return; }
    const running=Seq.playing, slot=Seq.frame()?.si, before=App.P, shape=running && Seq.shape(before);
    // A step that leaves the song's structure alone (a level, a note, a sound) does not interrupt what is playing.
    const peek = d<0 ? App.undoPeek?.(-1) : App.undoPeek?.(1);
    const keep = running && peek && !peek.projectChange && Seq.shape(peek.project) === shape;
    if (running && !keep) Seq.stop();
    if (d<0 ? App.undo() : App.redo()) {
      session++; resetTools(!App.historyCrossedProject);
      if (keep) Seq.rebind(); else App.E?.panic(true);
      App.Ed.keep(); // a selection follows the notes this step changed
      App.refresh();
      if (running && !keep) Seq.play(slot);
      // A step that replaced the whole project is named by what replaced it: its first difference (a scale, a name)
      // said nothing about a reset or an import being taken back.
      const whole = peek?.projectChange;
      UI.msg((d < 0 ? "UNDONE" : "REDONE") + (whole ? " · " + (typeof whole === "string" ? whole : "WHOLE PROJECT") : whatChanged(before, App.P)));
    }
  };
  // What an undo or redo touched, read off the two projects, so the status line can say where to look.
  const whatChanged = (a, b) => {
    const skip = (path, k) => (!path.length && (k === "sel" || k === "fold")) || (path.length === 2 && path[0] === "tracks" && k === "lo");
    const diff = (x, y, path) => {
      if (x === y) return null;
      if (!x || !y || typeof x !== "object" || typeof y !== "object" || Array.isArray(x) !== Array.isArray(y)) return path;
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) { if (skip(path, k)) continue; const hit = diff(x[k], y[k], [...path, k]); if (hit) return hit; }
      return null;
    };
    const p = diff(a, b, []);
    if (!p || !p.length) return "";
    // Notes or curves that changed are what the step was about, named as a whole when it touched several clips (a pattern
    // cleared or copied, a batch, a paste); a pattern that grew with them is said after. The first difference alone named
    // one track of a pattern, or the length a paste had stretched and not the notes.
    if (p[0] === "pats" || (p[0] === "tracks" && (p[2] === "clips" || p[2] === "automation"))) {
      for (const part of ["clips", "automation"]) {
        const touched = [];
        a.tracks.forEach((T, t) => T[part].forEach((c, q) => { if (JSON.stringify(c) !== JSON.stringify(b.tracks[t]?.[part]?.[q])) touched.push([t, q]); }));
        if (!touched.length) continue;
        const ts = [...new Set(touched.map(x => x[0]))], ps = [...new Set(touched.map(x => x[1]))], word = part === "clips" ? "NOTES" : "AUTOMATION";
        const grew = b.pats.map((x, i) => (x.bars !== a.pats[i]?.bars ? App.PATS[i] : "")).filter(Boolean);
        return " · " + word + (ts.length === 1 && ps.length === 1 ? " " + pad2(ts[0] + 1) + "/" + App.PATS[ps[0]]
          : ps.length === 1 ? " OF PATTERN " + App.PATS[ps[0]] + " · " + ts.length + " TRACKS"
          : ts.length === 1 ? " OF " + pad2(ts[0] + 1) + " " + (b.tracks[ts[0]] || a.tracks[ts[0]]).name + " · " + ps.length + " PATTERNS"
          : " · " + ts.length + " TRACKS IN " + ps.length + " PATTERNS") + (grew.length ? " · LENGTH OF PATTERN " + grew.join(", ") : "");
      }
    }
    const [top, i, part, q] = p, T = top === "tracks" ? b.tracks[i] || a.tracks[i] : null, tn = T ? pad2(+i + 1) + " " + T.name : "";
    const names = { bpm: "TEMPO", swing: "SWING", sig: "SIGNATURE", key: "KEY", scale: "SCALE", click: "CLICK", fx: "MASTER EFFECTS", rack: "ROUTING, MODULATION OR EQ", harmony: "CHORDS", audio: "AUDIO TIMELINE",
      scenes: "SCENES", performance: "LIVE", tuning: "TUNING", name: "PROJECT NAME", groove: "GROOVE", rules: "NOTE RULES", songCurves: "SONG AUTOMATION", chain: "SONG", song: "SONG MODE", arrangement: "ARRANGEMENT", impulse: "REVERB IMPULSE" };
    const what = top === "tracks" ? (part === "clips" ? "NOTES " + pad2(+i + 1) + "/" + App.PATS[q] : part === "automation" ? "AUTOMATION " + pad2(+i + 1) + "/" + App.PATS[q]
        : ["syn", "smp", "kit", "arp", "kind"].includes(part) ? "DEVICE OF " + tn : part === "name" ? "TRACK NAME " + pad2(+i + 1) : "MIXER STRIP " + tn)
      : top === "pats" ? "LENGTH OF PATTERN " + App.PATS[i] : names[top] || String(top).toUpperCase();
    return " · " + what;
  };

  /* ── selection ── */
  const held = new Map(); // key or MIDI id → sounding note
  const releaseAll = (App.releaseAll = () => { for (const id of [...held.keys()]) App.noteOff(id); });
  App.select = (t, p) => {
    const s = App.P.sel;
    if (p == null) p = s.p;
    if (s.t === t && s.p === p) return;
    const ct = s.t !== t, cp = s.p !== p;
    if (ct) releaseAll();
    s.t = t; s.p = p;
    if(ct)s.pad=Math.min(s.pad,App.P.tracks[t].kit.pads.length-1);
    App.touch();
    if (cp) Seq.cue(p);
    // Launched clips and the replay do not follow the selection: say what plays and how to get the pattern back.
    if (cp && Seq.playing && App.P.performance.source !== "arrangement")
      UI.msg((App.P.performance.source === "take" ? "THE REPLAY KEEPS" : "THE LAUNCHED CLIPS KEEP") + " PLAYING · CLICK " + (App.P.performance.source === "take" ? "REPLAY" : "LIVE") + " IN THE SONG ROW TO PLAY PATTERN " + App.PATS[p]);
    App.Mx.sync(); App.Ed.sync(); App.Top.pos(Seq.frame(App.heard()));
    if (ct) { App.Dv.build(); App.Sg.source(); }
    App.lamps();
  };

  /* ── clips, patterns, song ── */
  const redraw = () => { App.Mx.sync(); App.Ed.sync(); };
  function copyMaterial(source, from, target, to) {
    const loops = App.P.performance?.loops;
    if (loops) loops[App.P.tracks.indexOf(target)][to] = loops[App.P.tracks.indexOf(source)][from];
    target.clips[to] = clone(source.clips[from]);
    target.automation[to] = clone(source.automation[from]);
  }
  App.copyClip = (a, b) => {
    if (a.t === b.t && a.p === b.p) return;
    const P = App.P;
    if (P.tracks[b.t].clips[b.p].length || Object.keys(P.tracks[b.t].automation[b.p]).length) {
      App.select(b.t,b.p);
      App.Phrases.open("clip",{op:"overlay",track:a.t,pattern:a.p});
      return;
    }
    copyMaterial(P.tracks[a.t], a.p, P.tracks[b.t], b.p);
    const grew = P.pats[b.p].bars < P.pats[a.p].bars;
    if (grew) P.pats[b.p].bars = P.pats[a.p].bars;
    App.commit();
    redraw();
    App.select(b.t, b.p);
    const at = (x) => pad2(x.t + 1) + "/" + App.PATS[x.p];
    UI.msg("CLIP " + at(a) + " COPIED TO " + at(b) + (grew ? " · PATTERN " + App.PATS[b.p] + " IS NOW " + P.pats[b.p].bars + " BARS ON EVERY TRACK" : "") + " · UNDO REVERTS");
  };
  App.copyPattern = (a, b) => {
    if (a === b) return;
    const P = App.P;
    if (P.tracks.some(t => t.clips[b].length || Object.keys(t.automation[b]).length)) {
      App.select(P.sel.t,b);
      App.Phrases.open("pattern",{op:"overlay",pattern:a,track:P.sel.t});
      return;
    }
    for (const T of P.tracks) copyMaterial(T,a,T,b);
    P.pats[b].bars = P.pats[a].bars;
    App.commit();
    redraw();
    App.select(P.sel.t, b);
    UI.msg("PATTERN " + App.PATS[a] + " COPIED TO " + App.PATS[b] + " · EVERY TRACK · UNDO REVERTS");
  };
  // Clearing removes what the cell plays: its notes, its curves and its own loop length.
  const filled = (T, p) => T.clips[p].length > 0 || Object.keys(T.automation[p]).length > 0;
  const wipe = (ti, p) => {
    const P = App.P, T = P.tracks[ti];
    T.clips[p] = []; T.automation[p] = {};
    if (P.performance?.loops) P.performance.loops[ti][p] = 0;
  };
  const cleared = (what) => { App.commit(); redraw(); UI.msg(what + " CLEARED · UNDO BRINGS IT BACK"); };
  App.filled = (t, p) => filled(App.P.tracks[t], p);
  App.clearClip = (t, p) => { if (!filled(App.P.tracks[t], p)) return; wipe(t, p); cleared("CLIP " + pad2(t + 1) + "/" + App.PATS[p]); };
  App.clearPattern = (p) => {
    const P = App.P;
    if (!P.tracks.some((T) => filled(T, p))) return;
    for (let t = 0; t < 8; t++) wipe(t, p);
    cleared("PATTERN " + App.PATS[p]);
  };
  App.clearTrack = (t) => {
    const T = App.P.tracks[t];
    if (!T.clips.some((_, p) => filled(T, p))) return;
    for (let p = 0; p < 8; p++) wipe(t, p);
    cleared("TRACK " + pad2(t + 1) + " " + T.name);
  };
  // The first pattern after this one that the target has nothing in, so a copy never lands on material.
  const nextFree = (p, test) => { for (let k = 1; k < 8; k++) { const q = (p + k) % 8; if (!test(q)) return q; } return -1; };
  App.duplicateClip = (t, p) => {
    const q = nextFree(p, (k) => filled(App.P.tracks[t], k));
    if (q < 0) { UI.msg("NO EMPTY CELL ON THIS TRACK"); return; }
    App.copyClip({ t, p }, { t, p: q });
  };
  App.duplicatePattern = (p) => {
    const P = App.P, q = nextFree(p, (k) => P.tracks.some((T) => filled(T, k)));
    if (q < 0) { UI.msg("NO EMPTY PATTERN"); return; }
    App.copyPattern(p, q);
  };
  // One instrument on another track: the device and its samples, not the notes or the mixer strip.
  App.copyDevice = (a, b) => {
    if (a === b) return;
    const P = App.P, A = P.tracks[a], B = P.tracks[b];
    releaseAll();
    App.E?.panic();
    B.kind = A.kind; B.syn = clone(A.syn); B.smp = clone(A.smp); B.kit = clone(A.kit); B.arp = clone(A.arp);
    // MODULATION… is part of the device: its routes, macros and LFO go along. Inserts, sends and the EQ are the strip's.
    const from = P.rack?.strips?.[a], to = P.rack?.strips?.[b];
    if (from && to) for (const k of ["routes", "macros", "macroNames", "lfoRate", "lfoBeats", "lfoWave"]) to[k] = clone(from[k]);
    App.commit();
    App.E?.syncTrack(b);
    if (P.sel.t === b) { App.Dv.build(); App.Sg.source(); }
    redraw();
    App.select(b);
    UI.msg("DEVICE OF " + pad2(a + 1) + " " + A.name + " COPIED TO " + pad2(b + 1) + " " + B.name + " WITH ITS MODULATION · UNDO REVERTS");
  };
  App.copyPad = (ti, a, b, swap) => {
    if (a === b) return;
    const P = App.P, pads = P.tracks[ti].kit.pads, from = clone(pads[a]), to = clone(pads[b]);
    pads[b] = from;
    if (swap) pads[a] = to;
    P.sel.pad = b;
    App.commit();
    App.E?.syncTrack(ti);
    App.Dv.build(); App.Ed.sync();
    UI.msg("PAD " + (a + 1) + (swap ? " AND " + (b + 1) + " SWAPPED" : " COPIED TO PAD " + (b + 1)) + " · UNDO REVERTS");
  };
  App.resetPad = (ti, i) => {
    const P = App.P, fresh = App.newPad(i);
    P.tracks[ti].kit.pads[i] = fresh;
    App.commit();
    App.E?.syncTrack(ti);
    App.Dv.build(); App.Ed.sync();
    UI.msg("PAD " + (i + 1) + " BACK TO " + fresh.name + " · UNDO REVERTS");
  };

  /* ── samples ── */
  const AUDIO = /\.(wav|mp3|ogg|oga|flac|m4a|aac|aif|aiff|webm|opus)$/i;
  // A pad is named after its sound in eight characters. Letters stay as they are written (the console's font has the
  // accented ones; a name in decomposed form is joined first), and an underscore or a dot parts words as a space does.
  const names = (list) => list.slice(0, 2).map((f) => f.name).join(", ") + (list.length > 2 ? " AND " + (list.length - 2) + " MORE" : "");
  const padName = (name) => name.normalize("NFC").toUpperCase().replace(/[_.]+/g, " ").replace(/[^\p{L}\p{N} #+-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 8).trim() || "SAMPLE";
  const assign = (tg, id) => {
    const T = App.P.tracks[tg.ti], S = App.samples.get(id);
    if (tg.pad != null) Object.assign(T.kit.pads[tg.pad], { src: 1, id, st: 0, en: 1, dec: 4, pit: 0, rev: 0, name: padName(S.name) });
    else {
      if (T.kind !== "smp") { T.kind = "smp"; UI.msg("TRACK " + pad2(tg.ti + 1) + " IS NOW A SAMPLER · UNDO REVERTS"); }
      Object.assign(T.smp, { id, st:0, en:1, markers:[], warpSource:"", warpSpec:{from:App.P.bpm,to:App.P.bpm,anchors:[]} });
      // A hit plays to its end whatever the note's length (1-SHOT). A long recording must not: one click would play
      // the whole of it and every pass of a loop would lay another copy on top. It plays for as long as its note lasts.
      T.smp.shot = S.buffer.duration > LONG ? 0 : 1;
      if (S.buffer.duration > LONG) T.smp.loop = 0;
    }
  };
  const LONG = 6; // seconds: beyond this a sample is a recording, not a hit
  const mmss = (sec) => Math.floor(sec / 60) + ":" + String(Math.floor(sec % 60)).padStart(2, "0");
  const landed = (tg) => {
    App.commit();
    App.E?.cutTrack(tg.ti); // what the track was sounding with the audio it had stops here
    App.E && App.E.syncTrack(tg.ti);
    if (tg.pad != null && tg.ti === App.P.sel.t) App.P.sel.pad = tg.pad;
    App.Mx.sync(); App.Ed.sync(); App.Dv.build();
  };
  App.assignBufferToSampler = (ti,id) => {
    if(!App.P.tracks[ti] || !App.samples.has(id))throw Error("Sample or destination is unavailable.");
    assign({ti},id); App.P.tracks[ti].smp.mode=0; landed({ti});
  };
  // A drop on a drum track fills pads; several files fill consecutive pads.
  const resolve = (tg) => {
    const P = App.P;
    if (!tg) tg = { ti: P.sel.t };
    if (P.tracks[tg.ti].kind === "kit" && tg.pad == null) tg = { ti: tg.ti, pad: tg.ti === P.sel.t ? P.sel.pad : 0 };
    return tg;
  };
  App.dropFiles = async (files, tg) => {
    if (App.Kids?.active || App.Kids?.entering || !built) return;
    // A project or a MIDI file is opened alone: the files dropped with it are named in its dialog as left out.
    const proj = files.find((f) => /\.json$/i.test(f.name));
    if (proj) { await openFile(proj,false,files.filter((f) => f !== proj)); return; }
    const midi = files.find(f => /\.midi?$/i.test(f.name) || /^(audio\/(x-)?midi)$/i.test(f.type));
    if (midi) { await openFile(midi,true,files.filter((f) => f !== midi)); return; }
    const generation = session;
    const audio = files.filter((f) => f.type.startsWith("audio/") || AUDIO.test(f.name)), foreign = files.filter((f) => !audio.includes(f));
    if (!audio.length) { UI.msg((files.length === 1 ? files[0].name + " IS" : "THESE FILES ARE") + " NOT AUDIO · NOTHING LOADED"); return; }
    tg = resolve(tg);
    const pads = App.P.tracks[tg.ti].kit.pads.length, failed = [], left = [];
    let n = 0, last = tg;
    for (const f of audio) {
      // A sampler holds one sound and a run of pads ends at the last pad: what is past them is said, not dropped unsaid.
      if (tg.pad != null ? tg.pad + n >= pads : n) { left.push(f); continue; }
      try {
        const id = await App.addSample(f.name.normalize("NFC").replace(/\.[^.]+$/, "").toUpperCase().slice(0, 40), f);
        if (generation !== session) return;
        last = { ti: tg.ti, pad: tg.pad != null ? tg.pad + n : undefined };
        assign(last, id);
        n++;
      } catch (e) { if (generation !== session) return; failed.push(f); }
    }
    // What did not land, and why: a file this browser cannot decode (damaged, or a format it does not read), one that is
    // not audio, and those past the place the drop filled.
    const rest = [failed.length && "CANNOT DECODE " + names(failed) + (n ? "" : " · DAMAGED, OR A FORMAT " + App.holder + " DOES NOT READ"), foreign.length && names(foreign) + " NOT AUDIO",
      left.length && left.length + (left.length === 1 ? " FILE" : " FILES") + " LEFT OUT · " + (tg.pad != null ? "NO PAD AFTER " + pads : "A SAMPLER HOLDS ONE SOUND")].filter(Boolean).join(" · ");
    if (!n) { UI.msg(rest + " · NOTHING LOADED"); return; }
    landed(last);
    // Every drop says where it landed: on a drum track that is a pad, and it replaced what the pad had.
    const T = App.P.tracks[last.ti], name = App.samples.get(last.pad != null ? T.kit.pads[last.pad].id : T.smp.id)?.name || "AUDIO";
    const S = App.samples.get(last.pad != null ? T.kit.pads[last.pad].id : T.smp.id), long = last.pad == null && S && S.buffer.duration > LONG;
    UI.msg(n > 1 ? n + " FILES LOADED ONTO PADS " + (tg.pad + 1) + " TO " + (tg.pad + n) + " OF " + pad2(last.ti + 1) + " " + T.name + (rest ? " · " + rest : "") + " · UNDO REVERTS"
      : long ? name + " · " + mmss(S.buffer.duration) + " OF AUDIO IN SAMPLER " + pad2(last.ti + 1) + (rest ? " · " + rest : "") + " · A NOTE PLAYS IT FROM START FOR AS LONG AS THE NOTE · AS A BACKING TRACK: AUDIO… › DROP IT ON A LANE"
      : name + " LOADED " + (last.pad != null ? "ONTO PAD " + (last.pad + 1) + " OF " : "INTO ") + pad2(last.ti + 1) + " " + T.name + (rest ? " · " + rest : "") + " · UNDO REVERTS");
  };

  /* ── tape: the output as audio ── */
  let tapeJob = null;
  App.tape = () => {
    if (!tapeJob) tapeJob = toggleTape().finally(() => { tapeJob = null; App.Top.sync(); });
    return tapeJob;
  };
  async function toggleTape() {
    const E = App.audio();
    if (!E) return;
    const generation = session;
    try {
      if (App.taping) {
        const r = App.taping;
        App.taping = null;
        const take = await r.stop();
        if (generation !== session) return;
        if (App.take) App.takeBefore = App.take; // the one it replaces stays within reach (right-click the tape or TAPE)
        App.take = take; App.takeKept = false;
        UI.msg("TAPE " + pad2(Math.floor(take.duration / 60)) + ":" + pad2(Math.floor(take.duration % 60)) + " KEPT AT THE RIGHT OF THE TOP BAR · CLICK IT = SAVE WAV · DRAG IT ONTO A TRACK OR PAD = SAMPLE" + (App.takeBefore ? " · RIGHT-CLICK = THE TAPE BEFORE" : ""));
      } else {
        const rec = await E.record(E.out);
        if (generation !== session) await rec.stop();
        else { App.taping = rec; UI.msg("TAPE ROLLING · TAPE AGAIN STOPS AND KEEPS IT · STOPPING THE TRANSPORT DOES NOT END IT"); }
      }
    } catch { UI.msg("TAPE RECORDING FAILED"); }
  }
  const download = (blob, name) => {
    const a = document.createElement("a"), url = URL.createObjectURL(blob);
    a.href = url; a.download = name.replace(/[\\/:*?"<>|]/g, "-");
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return a.download;
  };
  App.download = download;
  /* A link to pass on: the system's share sheet where the browser has one, else the clipboard, else the caller shows the
     link to copy by hand. Resolves "shared", "copied" or "shown". Every file saved goes through App.download and every
     link shared through App.share, so an app around the page can put its own in their place. */
  App.share = async ({ title, text, url }) => {
    const data = { title, text, url };
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      try { await navigator.share(data); return "shared"; } catch { /* refused or dismissed: the clipboard next */ }
    }
    try { await navigator.clipboard.writeText(url); return "copied"; } catch { return "shown"; }
  };
  /* The file itself to another app: the system's sheet, where the browser gives it files. Resolves "shared", "left" when
     the sheet was closed, or "failed". */
  const asFile = (blob, name) => new File([blob], name.replace(/[\\/:*?"<>|]/g, "-"), { type: blob.type });
  // The Android app, always the newest: from a browser the band's parents' page and FIND lead to it. In an Android browser
  // (App.offerApp; native.js has set App.version in the app itself) FILE does too, and so do both covers that ask to turn
  // the phone: under the browser's bars a phone on its side is often too low for the band, and the app has the whole screen.
  App.apk = "https://github.com/Garon92/MusicLab/releases/latest/download/MusicLab.apk";
  App.offerApp = !App.version && /Android/.test(navigator.userAgent);
  App.getApp = () => { UI.msg("DOWNLOADING MUSICLAB.APK · OPEN IT ON AN ANDROID PHONE OR TABLET TO INSTALL"); location.href = App.apk; };
  App.canShareFile = (blob, name) => { try { return !!navigator.canShare?.({ files: [asFile(blob, name)] }); } catch { return false; } };
  App.shareFile = async (blob, name, title) => {
    try { await navigator.share({ files: [asFile(blob, name)], title }); return "shared"; } catch (e) { return e?.name === "AbortError" ? "left" : "failed"; }
  };
  App.saveTake = () => { if (App.take) { const file = download(App.wav(App.take), App.P.name + " TAPE " + clock() + ".wav"); App.takeKept = true; UI.msg("TAPE SAVED · " + file); } };
  App.swapTake = () => { if (!App.takeBefore) return; [App.take, App.takeBefore] = [App.takeBefore, App.take]; App.takeKept = false; App.Top.sync(); UI.msg("THE TAPE BEFORE IS BACK · RIGHT-CLICK AGAIN SWAPS THEM"); };
  App.dropTake = (tg) => {
    if (!App.take) return;
    tg = resolve(tg);
    assign(tg, App.addBuffer("TAPE " + clock(), App.take));
    landed(tg); App.takeKept = true;
    UI.msg("TAPE IS NOW THE SAMPLE OF TRACK " + pad2(tg.ti + 1) + (tg.pad != null ? " PAD " + (tg.pad + 1) : "") + " · UNDO REVERTS");
  };

  // Record straight into a sampler or pad. Leading silence is cut so the sample starts on the sound.
  const trim = (buf) => {
    const a = buf.getChannelData(0), b = buf.numberOfChannels > 1 ? buf.getChannelData(1) : a;
    let i = 0;
    while (i < a.length && Math.abs(a[i]) < 0.004 && Math.abs(b[i]) < 0.004) i++;
    i = Math.max(0, i - Math.floor(buf.sampleRate * 0.004));
    if (i === 0 || a.length - i < 64) return buf;
    const out = new AudioBuffer({ length: a.length - i, sampleRate: buf.sampleRate, numberOfChannels: buf.numberOfChannels });
    for (let c = 0; c < buf.numberOfChannels; c++) out.getChannelData(c).set(buf.getChannelData(c).subarray(i));
    return out;
  };
  let recPending = null, samplerStop = null;
  App.recStart = async (tg,src) => {
    const E = App.audio(), generation = session;
    if (!E || App.recTo || recPending || samplerStop) return;
    const request = recPending = {};
    try {
      const node = src === "in" ? await E.openInput() : E.out;
      if (generation !== session) return;
      const capture = await E.record(node);
      if (generation !== session) { await capture.stop(); return; }
      App.recTo = {ti:tg.ti,pad:tg.pad,src,rec:capture};
      App.Dv.build(); App.Top.sync();
      UI.msg("RECORDING " + (src === "in" ? "THE INPUT" : "THE OUTPUT") + " INTO TRACK " + pad2(tg.ti + 1) + " · STOP ON THE DEVICE OR ON REC IN THE TOP BAR");
    } catch (e) { if (generation === session) UI.msg(src === "in" ? App.inputTrouble(e) : "RECORDING UNAVAILABLE · RELOAD THE PAGE AND TRY AGAIN"); }
    finally { if (recPending === request) recPending = null; }
  };
  App.recStop = () => {
    if (!App.recTo) return samplerStop;
    const r = App.recTo;
    App.recTo = null;
    samplerStop = finishSampler(r, session).finally(() => { samplerStop = null; App.Dv.build(); App.Top.sync(); });
    return samplerStop;
  };
  async function finishSampler(r, generation) {
    try {
      const buf = trim(await r.rec.stop());
      if (generation !== session) return;
      if (buf.length < 64) { UI.msg("NOTHING RECORDED"); return; }
      assign(r,App.addBuffer((r.src === "in" ? "INPUT " : "RESAMPLE ") + clock(),buf)); landed(r);
      UI.msg(buf.duration.toFixed(2) + " S RECORDED INTO TRACK " + pad2(r.ti + 1) + (r.pad != null ? " PAD " + (r.pad + 1) : "") + " · UNDO REVERTS");
    } catch { UI.msg("RECORDING COULD NOT BE SAVED"); }
  }

  /* ── projects, recovery and interchange ─────────────────────── */
  const backupKey = "musiclab.v3.before-reset";
  let backup = null, backupTake = null, backupStored = true, fileRequest = 0;
  const b64 = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  const unb64 = (data, type) => {
    const binary = atob(data), bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: type || "audio/wav" });
  };
  const noteCount = p => p.tracks.reduce((n,t) => n+t.clips.reduce((k,c)=>k+c.length,0),0);
  const projectStats = p => [[noteCount(p),"note"],[p.tracks.reduce((n,t) => n + t.automation.reduce((sum,lanes) => sum + Object.keys(lanes).length,0),0),"curve"],[App.sampleIds(p).size,"sample"],[p.chain.length,"song slot"]]
    .map(([n,label]) => n + " " + label + (n === 1 ? "" : "s")).join(" · ");

  function lastReset() {
    if (!backup) {
      try { backup = App.sanitize(JSON.parse(localStorage.getItem(backupKey))); } catch { /* Storage is optional. */ }
    }
    return backup;
  }
  App.hasRecovery = () => !!lastReset();

  function rememberReset() {
    const previous = clone(App.P);
    const blank = App.sanitize({...App.newProject(), id:previous.id});
    blank.sel = previous.sel;
    if (JSON.stringify(App.sanitize(previous)) === JSON.stringify(blank) && lastReset() && !App.take) return false;
    backup = previous; backupTake = App.take || null;
    return true;
  }
  function persistRecovery() {
    try { localStorage.setItem(backupKey,JSON.stringify(backup)); backupStored = true; }
    catch {
      backupStored = false;
      try { localStorage.removeItem(backupKey); } catch { /* Storage is unavailable. */ }
    }
  }

  async function packProject(project) {
    const out = clone(project);
    delete out.id; // its place in this browser means nothing elsewhere
    out.samples = [];
    for (const id of App.sampleIds(out)) {
      const blob = await App.sampleBlob(id);
      if (!blob) throw Error("SAMPLE MISSING · RELOAD IT BEFORE SAVING");
      out.samples.push({id, name:await App.sampleName(id), type:blob.type || "audio/wav", data:await b64(blob)});
    }
    return out;
  }
  // A project file is written and read in pieces, so its size is not bound by the longest string a browser allows.
  // The pieces are whole triplets of bytes going out and whole quartets of characters coming in, so they join cleanly.
  const TRIPLETS = 3 << 20, QUARTETS = 4 << 20;
  // A file leaves out a sample this browser no longer has rather than the whole project: the notes and every other sound
  // are kept, the place keeps its reference (a browser that still has that audio plays it) and `missing` names it.
  async function projectBlob(project) {
    const out = clone(project);
    delete out.samples; delete out.id;
    const parts = [JSON.stringify(out).slice(0,-1) + ',"samples":['], missing = [];
    let count = 0;
    for (const id of App.sampleIds(out)) {
      const blob = await App.sampleBlob(id).catch(() => null);
      if (!blob) { missing.push(id); continue; }
      parts.push((count++ ? "," : "") + JSON.stringify({id, name:await App.sampleName(id), type:blob.type || "audio/wav"}).slice(0,-1) + ',"data":"');
      for (let at = 0; at < blob.size; at += TRIPLETS) parts.push(await b64(blob.slice(at,at + TRIPLETS)));
      parts.push('"}');
    }
    parts.push("]}");
    return {blob:new Blob(parts,{type:"application/json"}), count, missing};
  }
  // Where a project uses these samples, by sampler and pad. One used only elsewhere (the audio timeline, an impulse, a
  // zone) is counted, not placed.
  function emptied(P, ids) {
    const at = [];
    P.tracks.forEach((T, t) => {
      if (ids.has(T.smp.id)) at.push(pad2(t + 1) + " " + T.name);
      T.kit.pads.forEach((pd, k) => { if (ids.has(pd.id)) at.push(pad2(t + 1) + " " + T.name + " PAD " + (k + 1)); });
    });
    if (!at.length) return ids.size === 1 ? "ITS PLACE STAYS EMPTY" : "THEIR PLACES STAY EMPTY";
    return at.slice(0, 3).join(", ") + (at.length > 3 ? " AND " + (at.length - 3) + " MORE" : "") + (at.length === 1 ? " STAYS EMPTY" : " STAY EMPTY");
  }
  const lostSamples = (P, ids, why) => ids?.length ? " · " + ids.length + (ids.length === 1 ? " SAMPLE " : " SAMPLES ") + why + ": " + emptied(P, new Set(ids)) : "";
  async function saveProject(P = App.P) {
    const name = P.name, {blob,count,missing} = await projectBlob(P);
    const file = download(blob,name + ".musiclab.json");
    const said = "PROJECT SAVED · " + file + " · " + count + " SAMPLE" + (count === 1 ? "" : "S") + " INCLUDED" + lostSamples(P, missing, "MISSING IN " + App.holder);
    UI.msg(said);
    return said;
  }
  async function fromBase64(text, type) {
    const parts = [];
    for (let at = 0; at < text.size; at += QUARTETS) {
      const binary = atob(await text.slice(at,at + QUARTETS).text()), bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      parts.push(bytes);
    }
    return new Blob(parts,{type:type || "audio/wav"});
  }
  const sameBytes = async (a, b) => {
    if (a.size !== b.size) return false;
    for (let at = 0; at < a.size; at += TRIPLETS) if (await b64(a.slice(at,at + TRIPLETS)) !== await b64(b.slice(at,at + TRIPLETS))) return false;
    return true;
  };
  // A large file is never held as one string. One pass over its bytes finds the top-level "samples" list and where
  // each sample's audio lies; the project around the list parses as usual and the audio is decoded from its place.
  async function readProject(file) {
    if (file.size < App.ProjectFiles.streamFrom) { const raw = JSON.parse(await file.text()); return {raw, entries:raw?.samples}; }
    const entries = [], STEP = 8 << 20;
    let depth = 0, inString = false, escaped = false, text = "", last = "", key = "", list = null, entry = null, audio = false;
    for (let base = 0; base < file.size; base += STEP) {
      const bytes = new Uint8Array(await file.slice(base,base + STEP).arrayBuffer());
      for (let i = 0; i < bytes.length; i++) {
        if (audio) { // base64 has no quotes or escapes: jump to where the audio ends
          const end = bytes.indexOf(34,i);
          if (end < 0) break;
          i = end; entry.to = base + i; audio = inString = false; last = null; continue;
        }
        const c = bytes[i];
        if (inString) {
          if (escaped) escaped = false;
          else if (c === 92) escaped = true;
          else if (c === 34) { inString = false; last = text; }
          else if (text !== null) text = text.length < 8 ? text + String.fromCharCode(c) : null; // only short keys matter
        } else if (c === 34) {
          inString = true; escaped = false; text = "";
          if (entry && depth === 3 && key === "data" && entry.from == null) { entry.from = base + i + 1; audio = true; }
        } else if (c === 58) key = last;
        else if (c === 44) key = "";
        else if (c === 123 || c === 91) {
          depth++;
          if (c === 91 && depth === 2 && key === "samples" && !list) list = {start:base + i};
          else if (c === 123 && depth === 3 && list && list.end == null) entry = {start:base + i};
          key = "";
        } else if (c === 125 || c === 93) {
          if (c === 125 && depth === 3 && entry) { entry.end = base + i + 1; entries.push(entry); entry = null; }
          else if (c === 93 && depth === 2 && list && list.end == null) list.end = base + i + 1;
          depth--;
        }
      }
    }
    if (!list || list.end == null) throw SyntaxError("No sample list");
    const raw = JSON.parse(await new Blob([file.slice(0,list.start),"[]",file.slice(list.end)]).text());
    const read = [];
    for (const e of entries) {
      const whole = e.from == null || e.to == null;
      const item = JSON.parse(await (whole ? file.slice(e.start,e.end) : new Blob([file.slice(e.start,e.from),file.slice(e.to,e.end)])).text());
      if (!whole) item.base64 = file.slice(e.from,e.to);
      read.push(item);
    }
    return {raw, entries:read};
  }

  async function finishRecordings() {
    if (App.recTo || samplerStop) await App.recStop();
    if (tapeJob) await tapeJob;
    if (App.taping) await App.tape();
  }

  function resetTools(keepRecent=false) {
    App.AudioStudio?.reset(); App.Live?.reset(); App.Groove?.reset(); App.MidiIO?.reset(); App.Library?.stop(); App.Rules?.reset(); if(keepRecent)App.Retrospective?.rebind();else App.Retrospective?.reset(); App.Scenes?.reset?.();
  }
  // `what` names the step for undo and redo: the reset, the file or the import that replaced the project.
  function installProject(project, take = null, what = true) {
    session++;
    App.releaseAll(); Seq.stop(); Seq.startAt(0);
    App.E?.panic(true); App.Sg.reset(); App.E?.closeInput();
    App.recArm = false; App.take = take; octave = 4;
    resetTools(); App.Ed.reset?.();
    if (project.performance?.source === "live") project.performance.source = "arrangement"; // a launcher session ends with the transport
    App.P = project;
    App.commit(what); App.Projects?.flush(); // this one and the one it replaces, each to its place in Projects
    App.refresh(); App.Workspace.focus("");
    App.Guide?.opened();
  }
  // Another project on the console, from Projects or from the band. False when something else was asked for meanwhile.
  async function openProject(project, what) {
    const request = ++fileRequest;
    await finishRecordings();
    if (request !== fileRequest) return false;
    App.commit(); installProject(project, App.take, what);
    return true;
  }

  async function resetProject() {
    const response = await App.Workspace.decide({
      title:"Reset project?", rows:[
        ["Project",App.P.name],["Current contents",projectStats(App.P)],
        ["Reset to","Empty clips · default instruments, mixer and transport"],
        ["Recovery","Undo · File › Restore last reset"],
        ...(App.taping || App.recTo || App.take ? [["Tape / input","Recordings stop · last tape kept in this tab"]] : [])
      ], actions:[{label:"Save a copy",id:"save",tip:"Save this project to a file and reset nothing"},
        {label:"Reset project",id:"reset",primary:true,tip:"Replace this project with a blank one · Undo or File › Restore last reset brings it back"}]
    });
    if (response === "save") return saveProject();
    if (response !== "reset") return;
    const request = ++fileRequest;
    await finishRecordings();
    if (request !== fileRequest) return;
    App.commit();
    const changed = rememberReset();
    installProject({...App.newProject(), id:App.P.id}, App.take, "RESET"); // the same place in Projects · the dialog says the tape is kept: it is, where it was
    if (changed) persistRecovery();
    UI.msg(backupStored ? "BLANK PROJECT · UNDO OR FILE › RESTORE LAST RESET" : "BLANK PROJECT · RECOVERY AVAILABLE IN THIS TAB ONLY");
  }

  async function restoreReset() {
    const prev = lastReset();
    if (!prev) { UI.msg("NO RESET TO RESTORE"); return; }
    const here = !!prev.id && prev.id === App.P.id; // the project that was reset is still the open one
    const choice = await App.Workspace.decide({title:"Restore last reset?",rows:[
      ["Restore",prev.name],["Contents",projectStats(prev)],here ? ["Replaces",App.P.name] : await App.Projects.leaving(),
      ["Recovery","Undo returns to the current project"]
    ],actions:[{id:"restore",label:"Restore project",primary:true,tip:"Bring back the project from before the last reset · Undo returns to this one"}]});
    if (choice !== "restore") return;
    const request = ++fileRequest;
    await finishRecordings();
    if (request !== fileRequest) return;
    const project = clone(prev);
    // It goes back to its own place in Projects, unless that holds other work since: then it gets a new one.
    if (!here && !await App.Projects.vacant(prev.id)) project.id = App.uid();
    if (request !== fileRequest) return;
    App.commit(); installProject(project,App.take || backupTake,"RESTORE " + prev.name);
    UI.msg("RESTORED " + prev.name);
  }

  // A sample the file does not carry and this browser does not have, or one it carries that will not decode here (a format
  // another browser reads, damaged data), leaves its place empty and the rest of the project comes in: `report.missing`
  // and `report.unreadable` name them for the caller to say. The first console saved a file without a sample it could
  // not find; such a file opens.
  async function importSamples(project, entries, report = {}) {
    const packed = new Map();
    let stored = true;
    report.missing = []; report.unreadable = [];
    for (const item of Array.isArray(entries) ? entries : []) {
      if (item && typeof item.id === "string" && (item.base64 instanceof Blob || typeof item.data === "string")) packed.set(item.id,item);
    }
    for (const id of App.sampleIds(project)) {
      const item = packed.get(id);
      const existing = await App.sampleBlob(id).catch(()=>null);
      if (!item) {
        if (!existing) report.missing.push(id);
        continue;
      }
      let dest = id;
      try {
        const blob = item.base64 instanceof Blob ? await fromBase64(item.base64,item.type) : unb64(item.data,item.type);
        if (existing && (await sameBytes(existing,blob) || await App.sameAudio(id,blob))) continue;
        if (existing) dest = App.uid();
        if (!await App.importSample(dest,String(item.name || "SAMPLE").slice(0,40),blob)) stored = false;
      } catch {
        // Left under its own ID, a place would play the other audio this browser keeps under it.
        const gone = existing ? App.uid() : id;
        if (gone !== id) App.remapSample(project,id,gone);
        report.unreadable.push(gone);
        continue;
      }
      if (dest !== id) App.remapSample(project,id,dest);
    }
    return stored;
  }

  App.ProjectFiles = {pack:packProject, importSamples, blob:projectBlob, read:readProject, streamFrom:64 << 20, save:saveProject, open:openProject};

  // An editor holding a draft keeps it: a save would leave the draft out, and a project opened would close it unapplied.
  function draftHeld(what, then) {
    const dlg = document.querySelector("dialog.console-dialog[open]"), draft = dlg?.dirty?.();
    if (draft) App.Workspace.note(dlg, what + " · NOT APPLIED YET: " + (typeof draft === "string" ? draft : "THIS EDITOR'S DRAFT") + " · " + then);
    return !!draft;
  }
  async function openFile(file, isMidi, others = []) {
    if (draftHeld(file.name + " NOT OPENED", "THEN OPEN IT AGAIN")) return;
    const request = ++fileRequest, generation = session;
    const current = () => request === fileRequest && generation === session;
    try {
      let project, entries, summary, absent = [];
      if (isMidi) {
        const result = App.MidiImport.read(await file.arrayBuffer(),file.name);
        project = result.project; summary = result.summary;
      } else {
        const read = await readProject(file), raw = read.raw;
        // A Pocket Band backup is the band's shelf: opened as a project it was a blank one, and its songs went nowhere.
        if (raw?.app === "MUSICLAB" && Array.isArray(raw.bandShelf)) throw Error("A POCKET BAND BACKUP · RESTORE IT IN THE BAND: KIDS › PÍSNIČKY › HOLD ZÁLOHA");
        project = raw?.app === "MUSICLAB" && raw.v === 3 ? App.sanitize(raw) : null;
        if (!project) throw Error("NOT A MUSICLAB PROJECT");
        entries = read.entries;
        // A sample neither in the file nor in this browser is said before the project replaces this one.
        const carried = new Set((Array.isArray(entries) ? entries : []).map(e => e?.id));
        for (const id of App.sampleIds(project)) if (!carried.has(id) && !await App.sampleBlob(id).catch(() => null)) absent.push(id);
      }
      project.id = App.uid(); // always a project of its own: the same file twice makes two
      const left = await App.Projects.leaving(), stays = left[0] !== "Replaces";
      if (!current()) return;
      const rows = [["File",file.name],["Project",project.name],["Contents",projectStats(project)]];
      if (summary) rows.push(["MIDI mapping",summary]);
      if (absent.length) rows.push(["Missing",absent.length + (absent.length === 1 ? " sample is" : " samples are") + " not in the file · " + emptied(project,new Set(absent))]);
      if (others.length) rows.push(["Left out",names(others) + " · audio goes onto a track, a pad or an audio lane, dropped without a project"]);
      rows.push(left);
      const choice = await App.Workspace.decide({title:isMidi?"Import MIDI?":"Open project?",rows,
        actions:[{id:"open",label:isMidi?"Import MIDI":"Open project",primary:true,
          tip:(isMidi?"Build a project from the MIDI file":"Open the project in the file")+(stays?" · This one stays in Projects":" in place of this one · Undo brings this one back")}]});
      if (!current() || choice !== "open") return;
      const report = {}, samplesStored = isMidi || await importSamples(project,entries,report);
      if (!current()) return;
      await finishRecordings();
      if (!current()) return;
      App.commit();installProject(project,App.take,isMidi ? "MIDI IMPORT " + project.name : "OPEN " + project.name); // the take is a recording of what was heard, not part of the project it replaces
      // What came in: a MIDI file's tracks, bars and patterns; a project's samples that did not.
      UI.msg((isMidi ? "MIDI IMPORTED · " + project.name + " · " + summary.split("\n")[0] : "OPENED " + project.name) + lostSamples(project, report.missing, "NOT IN THE FILE")
        + lostSamples(project, report.unreadable, App.holder + " CANNOT DECODE") + (samplesStored ? "" : " · SAMPLES IN THIS TAB ONLY · SAVE A PROJECT COPY")
        + (others.length ? " · " + others.length + (others.length === 1 ? " OTHER FILE" : " OTHER FILES") + " LEFT OUT" : ""));
    } catch (e) {
      // Said with the file's name, and that the project on the console is still the one it was.
      if (current()) UI.msg(file.name + " · " + (e instanceof SyntaxError ? "DAMAGED OR CUT SHORT" : String(e.message || "CANNOT BE READ").replace(/\.$/, "")) + " · NOTHING CHANGED");
    }
  }
  App.pickFile = (accept, cb, multiple = true) => {
    const inp = document.getElementById("file"), project = App.P, generation = session;
    inp.accept = accept; inp.multiple = multiple; inp.value = "";
    inp.onchange = () => { if (generation === session && project === App.P && inp.files.length) cb([...inp.files]); };
    inp.click();
  };
  App.file = async (v) => {
    const name = App.P.name;
    try {
      if (v === "stems") return await App.Rack.stems();
      if (v === "library") return await App.Library.open();
      if (v === "projects") return void App.Projects.open();
      if (v === "new") return await resetProject();
      if (v === "restore") return await restoreReset();
      if (v === "open") App.pickFile(".json,application/json", f=>openFile(f[0],false),false);
      else if (v === "import-midi") App.pickFile(".mid,.midi,audio/midi", f=>openFile(f[0],true),false);
      else if (v === "save") await saveProject();
      else if (["mid", "wav", "m4a", "loop"].includes(v)) {
        // An export says what it took: the song, one pattern, launched clips or the replay. An empty source is not exported.
        const P = App.P, src = P.performance.source, song = Seq.songOn(), bank = song ? App.songPatterns(P) : [P.sel.p];
        const what = src === "live" ? "LAUNCHED CLIPS · " + P.performance.bars + (P.performance.bars === 1 ? " BAR" : " BARS") : src === "take" ? "REPLAY · " + P.performance.take.steps + " STEPS" : song ? "SONG · " + P.chain.length + (P.chain.length === 1 ? " SLOT" : " SLOTS") : "PATTERN " + App.PATS[P.sel.p];
        const empty = src === "arrangement" && !bank.some(p => P.tracks.some(t => t.clips[p].length)) && !(v !== "mid" && App.AudioStudio.durationSteps(P));
        if (empty) { UI.msg("NOTHING TO EXPORT · " + (song ? "THE SONG'S PATTERNS ARE" : "PATTERN " + App.PATS[P.sel.p] + " IS") + " EMPTY"); return; }
        if (v === "mid") {
          // Each export says the file it wrote and how long it is: here the bars and seconds the file spans.
          const steps = Seq.projectSteps(P), at = App.Conductor.position(P, steps), bars = at.bar + Number(at.inside > 0), span = bars + (bars === 1 ? " BAR" : " BARS");
          UI.msg("MIDI EXPORTED · " + download(Seq.midi(), name + ".mid") + " · " + (what.endsWith(span) ? what : what + " · " + span) + " · " + App.Conductor.time(P, steps).toFixed(1) + " S");
          return;
        }
        UI.msg("RENDERING " + what);
        if (v === "loop") {
          const L = await Seq.bounceLoop();
          const file = download(L.blob, name + " loop.wav");
          UI.msg("LOOP EXPORTED · " + file + " · " + what + " · " + L.duration.toFixed(3) + " S EXACT" + (L.folded > 0.05 ? " · " + L.folded.toFixed(1) + " S OF TAIL LAID OVER THE START" : "") + (L.trim < -0.05 ? " · LEVEL " + L.trim.toFixed(1) + " DB TO FIT" : "") + " · 24 BIT " + L.sampleRate/1000 + " KHZ");
          return;
        }
        const small = v === "m4a", {blob,duration,music,sampleRate,trim} = await (small ? Seq.bounceM4a(name) : Seq.bounceWav());
        if (!blob) throw Error("THIS BROWSER DID NOT MAKE THE M4A · EXPORT AUDIO SAVES A WAV");
        const file = download(blob,name + (small ? ".m4a" : ".wav"));
        UI.msg((small ? "M4A" : "WAV") + " EXPORTED · " + file + " · " + what + " · " + (music && duration > music + 0.05 ? music.toFixed(1) + " S + " + (duration - music).toFixed(1) + " S TAIL" : duration.toFixed(1) + " S")
          + (small ? " · " + (blob.size < 95e3 ? Math.ceil(blob.size/1e3) + " KB" : (blob.size/1e6).toFixed(1) + " MB") + (trim < -0.05 ? " · LEVEL " + trim.toFixed(1) + " DB TO FIT" : "") : " · 24 BIT " + sampleRate/1000 + " KHZ"));
      }
    } catch (e) { UI.msg(e.message || "FILE OPERATION FAILED"); }
  };

  /* ── playing notes: computer keys + MIDI, optionally written into the running pattern ── */
  const KEYS = ["KeyA", "KeyW", "KeyS", "KeyE", "KeyD", "KeyF", "KeyT", "KeyG", "KeyY", "KeyH", "KeyU", "KeyJ", "KeyK", "KeyO", "KeyL", "KeyP", "Semicolon"];
  const PADS = ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI"];
  let octave = 4;
  const rowCount = (T) => (T.kind === "kit" ? T.kit.pads.length : T.kind === "smp" && T.smp.mode === 1 ? T.smp.slices : 0);
  const noteFor = (code) => {
    const T = App.P.tracks[App.P.sel.t], rows = rowCount(T);
    if (rows) { const i = PADS.indexOf(code); return i >= 0 && i < rows ? 36 + i : null; }
    const i = KEYS.indexOf(code);
    return i < 0 ? null : clamp(12 * (octave + 1) + i, 0, 127);
  };
  const recNote = (ti, note, vel) => {
    const c = App.recArm && Seq.playing ? Seq.now(ti, App.heard()) : null; // the step heard when the key went down
    if (!c) return null;
    const P = App.P, n = c.n || App.Live.length(P,ti,c.pat), near = Math.round(c.step), s = near % n, clip = P.tracks[ti].clips[c.pat];
    for (let i = clip.length - 1; i >= 0; i--) if (clip[i].n === note && clip[i].s === s) clip.splice(i, 1);
    const nt = { s, n: note, l: 1, v: Math.round(vel * 100) / 100, p: 1 };
    const offset = App.Groove.recordOffset(c);
    if (offset) nt.off = offset;
    clip.push(nt);
    App.recWrote(ti, c.pat, "notes");
    // Snapped forward, the playhead reaches this note in a moment: it was just heard, so skip that one trigger.
    if (near > c.step) Seq.skip.set(nt, App.E.ctx.currentTime + c.sd);
    App.Ed.draw(); App.Mx.draw();
    return { nt, clip, t0: App.E.ctx.currentTime, sd: c.sd, n };
  };
  // A pass of recording is one undo step, however many notes it holds: it is closed when the playing pauses,
  // when the transport stops and before an undo.
  let recOpen = false, recT = 0;
  const recClose = (App.recClose = () => { clearTimeout(recT); if (recOpen) { recOpen = false; App.commit(); if (written) written.passes++; } });
  // What one run of the transport with REC armed wrote, said when it stops: the line said "RECORDING INTO …" till then.
  // Notes from here, controller points from midi-io.js.
  let written = null;
  App.recWrote = (ti, pat, kind) => { (written ||= { notes: 0, points: 0, clips: new Set(), passes: 0 })[kind]++; written.clips.add(pad2(ti + 1) + "/" + App.PATS[pat]); };
  const taken = () => {
    const t = written; written = null;
    if (!t) return "NOTHING RECORDED · REC STAYS ARMED";
    const what = [t.notes && t.notes + (t.notes === 1 ? " NOTE" : " NOTES"), t.points && t.points + (t.points === 1 ? " CONTROLLER POINT" : " CONTROLLER POINTS")].filter(Boolean).join(" AND ");
    return "RECORDED " + what + " INTO " + [...t.clips].join(", ") + (t.passes > 1 ? " IN " + t.passes + " PASSES · UNDO TAKES BACK ONE PASS AT A TIME" : " · UNDO REVERTS");
  };
  App.noteOn = (note, vel, id) => {
    const E = App.audio();
    if (held.has(id)) return;
    App.Groove.tap(vel);
    if (!E) return;
    const P = App.P, ti = P.sel.t, T = P.tracks[ti];
    const same = [...held.values()].find(key => key.ti === ti && key.note === note);
    if (same) { held.set(id, same); return; }
    if (T.kind === "kit" && note >= 36 && note < 36+T.kit.pads.length && P.sel.pad !== note - 36) { P.sel.pad = note - 36; App.Dv.build(); App.Ed.draw(); }
    E.noteOn(ti, note, vel);
    App.Ed.reveal(note); // what is played is seen: the grid comes to the octave of the keys
    if (App.recArm && !Seq.playing) UI.msg("REC IS ARMED BUT THE TRANSPORT IS STOPPED · PRESS PLAY TO RECORD WHAT YOU PLAY");
    if (!id.startsWith("m:")) App.MidiIO.live(ti,note,vel);
    App.Ed.key(note, true);
    held.set(id, { ti, note, rec: recNote(ti, note, vel), recent: App.Retrospective.start(ti,note,vel) });
  };
  App.noteOff = (id) => {
    const d = held.get(id);
    if (!d) return;
    held.delete(id);
    if ([...held.values()].includes(d)) return;
    if (!id.startsWith("m:")) App.MidiIO.live(d.ti,d.note,0);
    App.Retrospective.end(d.recent);
    App.Ed.key(d.note, false);
    App.E && App.E.noteOff(d.ti, d.note);
    if (d.rec) {
      // Held past the end of the clip, the note stops at the end: a longer one could not be seen or shortened.
      d.rec.nt.l = clamp(Math.round((App.E.ctx.currentTime - d.rec.t0) / d.rec.sd), 1, Math.max(1, d.rec.n - d.rec.nt.s));
      d.rec.clip.sort((a, b) => a.s - b.s || a.n - b.n);
      recOpen = true; App.touch();
      clearTimeout(recT); recT = setTimeout(recClose, 2000);
      App.Ed.draw(); App.Mx.draw();
    }
  };

  App.silence = () => { const was = App.recArm && Seq.playing; releaseAll(); App.recClose(); Seq.stop(); App.Live.rest(); App.E?.panic(true); UI.msg("TRANSPORT STOPPED · ALL SOUND OFF" + (was ? " · " + taken() : "")); };
  App.playToggle = () => {
    if (!Seq.playing) {
      const P = App.P, bank = Seq.songOn() ? App.songPatterns(P) : [P.sel.p];
      if (!bank.some(p => P.tracks.some(t => t.clips[p].length)) && !P.click && !App.AudioStudio.durationSteps(P) && P.performance.source === "arrangement")
        UI.msg(App.recArm ? "RECORDING INTO PATTERN " + App.PATS[P.sel.p] + " · " + (UI.touch ? "TAP THE ROW NAMES IN EDIT OR PLAY A MIDI KEYBOARD" : "PLAY THE KEYS") : "EMPTY " + (Seq.songOn() ? "SONG" : "PATTERN") + " · CLICK THE NOTE GRID OR ARM REC AND PLAY");
      // The launcher and the replay replace the song as what PLAY plays. Say so, since nothing else on the console does.
      else if (P.performance.source === "take") UI.msg("PLAYING THE REPLAY · CLICK REPLAY IN THE SONG ROW TO PLAY PATTERNS AGAIN");
      // With REC armed the line said to press play: once it plays, it says it records, and where the notes land.
      else if (App.recArm) UI.msg("RECORDING · " + (UI.touch ? "TAP THE ROW NAMES IN EDIT OR PLAY A MIDI KEYBOARD" : "PLAY THE KEYS") + " · NOTES LAND IN THE PLAYING CLIP OF " + pad2(P.sel.t + 1) + " " + P.tracks[P.sel.t].name);
    }
    const recording = Seq.playing && App.recArm;
    if (Seq.playing) App.recClose(); // stopping closes the recording pass
    if (!Seq.playing) written = null; // a new run with REC armed counts afresh
    const took = App.Live.took(), now = Seq.toggle(), rolling = now !== "playing" && App.taping ? " · TAPE STILL ROLLING · TAPE AGAIN STOPS AND KEEPS IT" : "";
    // A stop that ended a recording of launches says what it kept before what plays now.
    const kept = App.Live.took() !== took ? App.Live.took().text + " · " : "";
    if (now === "rested") UI.msg(kept + "LIVE ENDED · PLAY IS " + (Seq.songOn() ? "THE SONG" : "PATTERN " + App.PATS[App.P.sel.p]) + " AGAIN" + rolling);
    else if (recording) UI.msg(taken() + rolling);
    else if (rolling) UI.msg(rolling.slice(3)); // the tape outlives the transport: said at the stop, where one expects a take
  };
  window.addEventListener("keydown", (e) => {
    if(App.Kids?.entering)return;
    if (App.Kids?.active) {
      if(e.code==="Space" && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.("summary,select")){
        e.preventDefault();if(!e.repeat)App.Kids.play();
      }
      return;
    }
    if (!built) return; // the band is on its way, or the console is
    if (!e.defaultPrevented && e.target.closest?.("dialog[data-instrument-keys]") && !e.target.closest?.("input,textarea,select,[contenteditable=true]") && !(e.ctrlKey || e.metaKey || e.altKey)) {
      const n=noteFor(e.code);
      if (n!=null) {e.preventDefault();if(!e.repeat)App.noteOn(n,.8,e.code);}
      return;
    }
    // Ctrl/Cmd S saves and Ctrl/Cmd O opens a project from anywhere on the console: in a dialog, a menu or a field they
    // were the browser's Save Page and Open File. An editor holding a draft keeps it and says so, as its undo does; the
    // dialog's strip says what was saved.
    const fileKey = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !e.defaultPrevented && { s: "save", o: "open" }[String(e.key).toLowerCase()];
    if (fileKey) {
      e.preventDefault();
      if (e.repeat) return;
      const dlg = document.querySelector("dialog.console-dialog[open]");
      if (draftHeld(fileKey === "save" ? "NOTHING SAVED" : "NOTHING OPENED", "THEN CTRL/CMD " + String(e.key).toUpperCase())) return;
      if (e.target.matches?.("input:not([type=checkbox],[type=range],[type=radio]),textarea,[contenteditable=true]")) e.target.blur(); // a value being typed commits first
      App.file(fileKey).then(() => { if (fileKey === "save" && dlg?.open) App.Workspace.note(dlg, document.querySelector(".st-m")?.textContent || ""); });
      return;
    }
    if (e.defaultPrevented || document.querySelector("dialog[open],[role=dialog]") ||
        e.target.closest?.("input,textarea,select,[contenteditable=true]")) return;
    if (UI.menuOpen() || document.querySelector(".pop,.mn")) {
      if (e.key === "Escape") { e.preventDefault(); UI.closeMenu(true); }
      return;
    }
    // SPACE is the transport wherever the last click was. A button keeps the focus after its dialog or menu closes,
    // and would otherwise take the key and open it again; ENTER still presses a focused button.
    const onButton = e.target.closest?.("button");
    if (e.code === "Space" && onButton && !(e.ctrlKey || e.metaKey || e.altKey)) onButton.blur();
    else if (e.target.closest?.("button,[role=slider],[role=switch]") && e.key === "Enter") return; // a focused value leaves SPACE to the transport too
    // Notes shown as selected answer the editor's keys wherever the focus is (Delete, arrows, Ctrl/Cmd A and D, Escape).
    if (!e.target.closest?.("#ed") && App.Ed.keys(e)) return;
    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === "z") { e.preventDefault(); App.doUndo(e.shiftKey ? 1 : -1); }
      else if (k === "y") { e.preventDefault(); App.doUndo(1); }
      return;
    }
    if (e.altKey) return;
    const s = App.P.sel, said = () => UI.msg("TRACK " + pad2(App.P.sel.t + 1) + " " + App.P.tracks[App.P.sel.t].name + " · EDITING " + pad2(App.P.sel.t + 1) + "/" + App.PATS[App.P.sel.p]);
    switch (e.code) {
      case "Space": e.preventDefault(); if (!e.repeat) App.playToggle(); return;
      case "Escape": if (App.Workspace.focused()) App.Workspace.focus(""); else App.silence(); return;
      case "Delete": case "Backspace": UI.msg("NO NOTES SELECTED · CTRL/CMD A SELECTS ALL · A WHOLE CLIP: RIGHT-CLICK IT › CLEAR"); return;
      case "ArrowLeft": e.preventDefault(); App.select(s.t, (s.p + 7) % 8); UI.msg("PATTERN " + App.PATS[App.P.sel.p]); return;
      case "ArrowRight": e.preventDefault(); App.select(s.t, (s.p + 1) % 8); UI.msg("PATTERN " + App.PATS[App.P.sel.p]); return;
      // The arrows up and down choose a track, and say which: the editor shows another clip after them. With SHIFT the
      // editor takes them first and moves the clip in view; they reach here only where it cannot (curves open).
      case "ArrowUp": case "ArrowDown": {
        e.preventDefault();
        App.select(clamp(s.t + (e.code === "ArrowUp" ? -1 : 1), 0, 7));
        said();
        return;
      }
    }
    if (/^Digit[1-8]$/.test(e.code)) { App.select(+e.code[5] - 1); said(); return; }
    if (e.repeat) return;
    if (e.code === "KeyZ" || e.code === "KeyX") {
      const T = App.P.tracks[App.P.sel.t];
      // Pads and slices sit on fixed keys: there is no octave to move, and saying so beats a number that changes nothing.
      if (T.kind === "kit" || (T.kind === "smp" && T.smp.mode === 1)) { UI.msg("A S D F G H J K PLAY THE " + (T.kind === "kit" ? "PADS" : "SLICES") + " · Z AND X MOVE THE OCTAVE ON PITCHED TRACKS"); return; }
      octave = clamp(octave + (e.code === "KeyX" ? 1 : -1), 0, 8);
      UI.msg("KEYS START AT C" + octave + " · THE GRID COMES TO THE NOTES YOU PLAY");
      return;
    }
    const n = noteFor(e.code);
    if (n != null) { e.preventDefault(); App.noteOn(n, 0.8, e.code); }
  });
  window.addEventListener("keyup", (e) => App.noteOff(e.code));
  window.addEventListener("blur", releaseAll);

  App.midiN = 0;
  App.midi = () => App.MidiIO.open();
  App.releaseMidi = ids => {
    for (const key of [...held.keys()]) if (key.startsWith("m:") && !ids.some(id => key.startsWith("m:"+id+":"))) App.noteOff(key);
  };

  /* ── frame loop ── */
  let sysT = 0;
  const readout = document.querySelector(".st-s");
  function frame(ts) {
    requestAnimationFrame(frame);
    if(App.Kids?.active){App.Kids.frame(Seq.frame(App.heard()),ts);return;} // the band too draws the place heard
    if(!built)return;
    const c = Seq.frame(App.heard()); // the console draws the place that is heard, not the one the clock has rendered
    // What is read from the layout is read before anything is written: a read after a write lays the page out again.
    const signal = App.Sg.shown();
    App.Mx.frame(c); App.Top.pos(c); App.Top.frame(); App.Ed.frame(c); App.Fx.frame(); App.Sg.frame(signal);
    if (ts - sysT < 500) return;
    sysT = ts;
    const E = App.E;
    if (!E) { UI.sys("AUDIO STARTS ON FIRST CLICK OR KEY"); return; }
    const lat = Math.round(((E.ctx.baseLatency || 0) + (E.ctx.outputLatency || 0)) * 1000);
    // The readout says what its numbers are, like any other thing on the console.
    readout.dataset.tip ||= "AUDIO ENGINE · SAMPLE RATE · OUTPUT LATENCY TO THE SPEAKERS" + (E.ctx.renderCapacity ? " · DSP LOAD OF THE AUDIO THREAD" : "") + " · VOICES SOUNDING NOW";
    UI.sys((E.ctx.sampleRate / 1000).toFixed(1) + " KHZ · " + lat + " MS" + (E.ctx.renderCapacity ? " · DSP " + Math.round(E.load * 100) + "%" : "") + " · " + E.voices.length + (E.voices.length === 1 ? " VOICE" : " VOICES"));
    // runaway guards: a forgotten recording must not eat the machine's memory
    if (App.recTo && App.recTo.rec.seconds() > 300) App.recStop();
    if (App.taping && App.taping.seconds() > 1800) App.tape();
  }

  /* ── Two faces, one page. What both run on is in the page: the model with every part of a project, the sound, the
     files. Each face has scripts of its own besides (index.html keeps them under a type no browser runs). The face that
     opens gets its own at once and never waits for the other's: those come in the background once it stands, every one
     fetched before the first runs, so a connection lost on the way leaves nothing half there. A script that did not come
     goes back to its place in the page, for the next try. ── */
  const coming = {}, here = {}, FIRST = document.documentElement.classList.contains("face-kids") ? "band" : "console";
  // Into the browser's own store, from where the script tag takes it. (A preload that failed once fails for good on the
  // same page, so the next try would not even ask.)
  const fetched = async (src) => { const r = await fetch(src, { priority: "low" }); if (!r.ok) throw new Error("NOT FETCHED: " + src); await r.arrayBuffer(); };
  const run = (tag) => new Promise((done, fail) => {
    const script = document.createElement("script");
    script.async = false; // in the order of the page, whichever comes first
    script.onload = done; script.onerror = () => { script.replaceWith(tag); fail(new Error("NOT LOADED: " + tag.src)); };
    script.src = tag.src;
    tag.replaceWith(script);
  });
  const load = (face) => coming[face] ||= (async () => {
    const own = [...document.querySelectorAll('script[type="text/' + face + '"]')];
    if (face !== FIRST && location.protocol !== "file:") await Promise.all(own.map((tag) => fetched(tag.src)));
    const lost = (await Promise.allSettled(own.map(run))).find((r) => r.status === "rejected"); // the rest runs all the same
    if (lost) throw lost.reason;
    here[face] = true;
    App.whole = !!(here.band && here.console);
  })().catch((e) => { delete coming[face]; throw e; });

  /* The console's panels are built when the console is first shown: at the start, or when the band gives it the screen. */
  let built = false;
  const relayout = () => { if (!built) return; theme(); App.Mx.draw(); App.Ed.draw(); App.Dv.paint(); App.Sg.resize(); };
  function build() {
    built = true;
    App.Top.build(); App.Mx.build(); App.Ed.build(); App.Dv.build(); App.Fx.build(); App.Sg.build();
    App.Workspace.init();
    // The panels draw again whenever a font arrives; the weight the dialogs' canvases write in, which no page text asks
    // for, is fetched at once rather than by the first canvas that writes.
    if (document.fonts) {
      document.fonts.ready.then(relayout); document.fonts.addEventListener("loadingdone", relayout);
      for (const weight of [400, 500]) document.fonts.load(weight + " 1em " + App.FONT).catch(() => {});
    }
    App.Guide?.init(); // the way to a first beat, for whoever opens the console for the first time (guide.js)
  }
  // What the band asks of the console it takes the screen from and gives it back to.
  const bridge = {
    get ready() { return built || !!here.console; }, // its scripts are here
    get built() { return built; },
    load: () => load("console"),
    async park(){
      if(!built)return null; // the band opened first: nothing of the console is under way
      ++fileRequest;
      UI.closeMenu();UI.flush();releaseAll();App.Ed.settle?.();App.recClose();
      await finishRecordings();
      await App.AudioStudio.park();
      const parked={armed:App.recArm,slot:Seq.start(),focus:App.Workspace.focused()};
      Seq.stop(true);App.Live.finish();App.MidiIO.stop();App.MidiIO.reset();App.Library.stop();App.Scenes.reset();
      ++session;recPending=null;App.recArm=false;
      if(App.Sg.mode()==="in")App.Sg.reset();
      App.E?.panic(true);App.E?.monitor(false);App.E?.closeInput();Seq.startAt(0);App.commit();
      return parked;
    },
    resume(parked){
      const fresh=!built;if(fresh)build();
      ++session;App.recArm=!!parked?.armed;Seq.startAt(parked?.slot||0);
      App.refresh();if(fresh){App.Top.history();App.Pocket.start();}
      App.Workspace.focus(parked?.focus||"");UI.msg(parked?"CONSOLE PROJECT RESTORED":"");
    },
    install:(project)=>openProject({...project,id:App.uid()},"BAND SONG " + project.name)
  };
  // The band's scripts, and the band told of the page: `opens` when this start is the band's.
  let band = null, bandHere = false;
  const readyBand = (opens = false) => band ||= load("band").then(() => { bandHere = true; return App.Kids.init(bridge, opens); }).catch((e) => { band = null; throw e; });
  // The way to the band, for KIDS, FIND and the button on a small window's notice: at once when its scripts are here,
  // else as soon as they are.
  App.openBand = async () => {
    if (!bandHere) {
      UI.msg("OPENING POCKET BAND…");
      try { await readyBand(); } catch { UI.msg("POCKET BAND DID NOT LOAD · CHECK THE CONNECTION AND PRESS KIDS AGAIN"); return; }
      UI.msg("");
    }
    return App.Kids.enter();
  };
  App.Kids = { active: false, entering: FIRST === "band", enter: App.openBand }; // until kids.js puts the band in its place
  function waysToBand() {
    const entry = document.getElementById("kids-entry"), enter = () => void App.openBand();
    entry.addEventListener("click", enter);
    entry.addEventListener("contextmenu", (e) => { e.preventDefault(); UI.menu(entry, [{ label: "Open kids studio", value: "open" }], enter); });
    // Where the console asks to be turned or made larger, its notice covers the KIDS entry, and an installed app has no
    // address to type ?kids into: one large way back to the band stands above the notice (style.css shows it only there).
    const way = document.createElement("button");
    way.type = "button"; way.id = "kids-way"; way.textContent = "OPEN POCKET BAND";
    way.dataset.tip = "THE CONSOLE WANTS A WINDOW ON ITS SIDE · THE KIDS' BAND IS ONE TAP AWAY";
    way.addEventListener("click", enter);
    document.body.append(way);
    // On Android the app is offered below it. It opens on the band, so the way from there to the console is said with it.
    if (App.offerApp) {
      const offer = document.createElement("div"), get = document.createElement("a"), note = document.createElement("p");
      offer.id = "app-way"; get.href = App.apk; get.textContent = "GET THE ANDROID APP";
      note.textContent = "OPENS ON POCKET BAND · HOLD RODIČE 2 S FOR THE CONSOLE";
      offer.append(get, note); document.body.append(offer);
    }
  }

  function boot() {
    theme();
    const stored = App.stored();
    App.P = stored || App.newProject();
    if (App.P.performance.source === "live") App.P.performance.source = "arrangement"; // a launcher session ends with the transport
    UI.init();
    if (FIRST === "console") build();
    App.commit();
    if (built) { App.refresh(); App.Pocket.start(); }
    // Only a project that was read back says which recordings are still in use.
    App.tidySamples(stored ? [stored, lastReset()] : null).then((n) => { if (n) UI.msg("STORAGE · " + n + " UNUSED SAMPLE" + (n === 1 ? "" : "S") + " CLEARED"); }).catch(() => {});
    window.addEventListener("resize", relayout);
    window.addEventListener("pointerdown", () => App.audio(), true);
    window.addEventListener("pagehide", () => { App.flush(); App.Projects?.flush(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) { releaseAll(); App.flush(); App.Projects?.flush(); } });
    waysToBand();
    // The other face's scripts follow once this one stands, in its first quiet moment.
    const quiet = (then) => (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(() => then().catch(() => {}), { timeout: 2000 });
    if (FIRST === "band") readyBand(true).then(() => quiet(() => load("console")), () => {});
    else quiet(() => readyBand());
    requestAnimationFrame(frame);
    face();
    // Offline: sw.js keeps the site for the next start without a connection. On https only, or when a test asks for it
    // with ?sw: local work and the suites run without a worker in the way. Never from a file.
    if ("serviceWorker" in navigator && location.protocol !== "file:" && (location.protocol === "https:" || new URLSearchParams(location.search).has("sw"))) {
      const register = () => navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {});
      if (document.readyState === "complete") register(); else window.addEventListener("load", register, { once: true });
    }
  }
  /* The face in the page's head. Installed from the band, the site is Pocket Band (its manifest, icon, colour and home
     screen name); from the console, MUSICLAB. index.html sets it before the first frame; this follows the face when it
     changes: html.face-kids while the band loads, body.band-open while it is shown. */
  function face() {
    const update = () => {
      const kids = document.documentElement.classList.contains("face-kids") || document.body.classList.contains("band-open");
      for (const e of document.head.querySelectorAll("[data-kids]")) {
        const attribute = e.tagName === "LINK" ? "href" : "content";
        if (e.dataset.console == null) e.dataset.console = e.getAttribute(attribute);
        const want = kids ? e.dataset.kids : e.dataset.console;
        if (e.getAttribute(attribute) !== want) e.setAttribute(attribute, want);
      }
    };
    for (const target of [document.documentElement, document.body]) new MutationObserver(update).observe(target, { attributes: true, attributeFilter: ["class"] });
    update();
  }
  // A script that does not come marks the page (html.unloaded in index.html), which says so; what can start still does.
  load(FIRST).then(boot, boot);
})();
