/* Independent songbook and draft. Audio lives in the project's usual sample store. */
(() => {
  "use strict";
  const prefix = "musiclab.kids.v1.", draftKey = prefix + "draft", modeKey = prefix + "mode", stepsKey = prefix + "steps";
  const size = 8, slotKey = index => prefix + "slot." + index;
  const validSlot = n => Number.isInteger(n) && n >= 0 && n < size;
  let adult = null, journal = null, remembered = null;
  // All edits of an open song share its shelf destination, including edits made before its first save.
  let home = {slot:-1, version:null};
  const removals = new Map();
  let lastDraft = null, volatile = false, silent = false;
  // The song on the desk whose shelf place was deleted is let go with it, unless it changes afterwards. Its mark (a short
  // hash of what the song is) travels with the draft, so a reload or another tab taking the band over still knows it.
  let letGoMark = null;
  const previews = Array(size).fill(null);
  let previewRevision = 0;

  function soundProject(text) {
    const data = JSON.parse(text);
    if (data?.app !== "MUSICLAB" || data.v !== 3 || !Array.isArray(data.tracks)) throw Error("Invalid stored song");
    return App.sanitize(data);
  }
  function readDraft(text) {
    const data = JSON.parse(text);
    if (data?.project?.app !== "MUSICLAB" || data.project.v !== 3) throw Error("Invalid song draft");
    const project = App.sanitize(data.project);
    if (!project) throw Error("Invalid song draft");
    return {project, slot:validSlot(data.slot) ? data.slot : -1, version:data.version, letGo:typeof data.letGo === "string" ? data.letGo : null};
  }
  // Why nothing could be kept, when the browser said so: it refuses its storage ("blocked": site data turned off, some
  // private windows) or the storage is full ("full"). The band says that in words of its own, not as a failed action, as
  // the music on the desk is unharmed. A write that goes through again clears it.
  let refused = "";
  const cause = e => !(e instanceof DOMException) ? "" : e.name === "QuotaExceededError" || e.code === 22 || e.code === 1014 ? "full" : "blocked";
  function failure(error) {
    const why = cause(error);
    if (why) refused = why;
    window.dispatchEvent(new CustomEvent("kids-storage-error", {detail:why}));
    return false;
  }
  // Each shelf space has its own atomic record. Updating one never serializes or
  // rewrites its neighbours, even when another tab has its songbook open.
  function put(key, value) {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  }
  function writeDraft(project, index = linkedSlot(), version = home.version) {
    if (silent) return true; // another tab has taken the band over and writes the draft now
    const next = '{"slot":'+index+',"version":'+JSON.stringify(index<0 ? null : version??null)+(letGoMark ? ',"letGo":'+JSON.stringify(letGoMark) : '')+',"project":'+project+'}';
    if (next === lastDraft && !volatile) return true;
    try {
      put(draftKey,next);
      lastDraft = next; volatile = false; refused = "";
      return true;
    } catch (error) {
      volatile = true;
      return failure(error);
    }
  }

  // A saved version is a regular project for older readers. A deletion or its
  // restoration writes to that version's own key, even in a tab that has yet
  // to receive the storage event for a newer occupant of the shelf space.
  const overridePrefix=prefix+"undo.", writtenOverrides=new Map();
  const overrideKey=(index,version)=>overridePrefix+index+"."+version;
  const versionTag=/^\{"_bandShelfVersion":"([a-z0-9-]+)",/;
  const tag=raw=>raw?.match(versionTag)?.[1];
  const withoutTag=raw=>raw?.replace(versionTag,"{") ?? null;
  const versioned=raw=>'{"_bandShelfVersion":"'+crypto.getRandomValues(new Uint32Array(4)).join('-')+'",'+raw.slice(1);
  function slotState(index) {
    const base=localStorage.getItem(slotKey(index)), version=tag(base);
    const key=version ? overrideKey(index,version) : null;
    const override=key ? localStorage.getItem(key) : null;
    return {base,key,value:override===null ? base : override==="null" ? null : override};
  }
  function linkedSlot() {
    if (!validSlot(home.slot)) return -1;
    try {
      const state=slotState(home.slot);
      return state.value!==null && (tag(state.base)??null)===home.version ? home.slot : -1;
    } catch { return -1; }
  }
  function updateVersion(index, previous, version) {
    for (const entry of journal.st) {
      const dest=entry.destination;
      if (dest.slot===index && dest.version===previous) dest.version=version;
    }
  }
  function writeShelf(index, state, key, value, nextSlot, version, project=JSON.stringify(App.P)) {
    try {
      const previousDraft=localStorage.getItem(draftKey), previousLocal=lastDraft, previousVolatile=volatile;
      if (!writeDraft(project,nextSlot,version)) return false;
      try { put(key,value); }
      catch (error) {
        if (localStorage.getItem(draftKey)===lastDraft) put(draftKey,previousDraft);
        lastDraft=previousLocal;volatile=previousVolatile;return failure(error);
      }
      const keep=key===state.key && value!==null ? key : null;
      for (const unused of [writtenOverrides.get(index),state.key]) {
        if (unused && unused!==keep) {
          try { localStorage.removeItem(unused); } catch { /* The exclusive sweep can retry. */ }
        }
      }
      if (keep) writtenOverrides.set(index,keep); else writtenOverrides.delete(index);
      return true;
    } catch (error) { return failure(error); }
  }
  window.addEventListener("storage",e=>{
    const match=e.key?.match(/^musiclab\.kids\.v1\.slot\.([0-7])$/), version=tag(e.oldValue);
    if (!match || !version || tag(e.newValue)===version) return;
    const i=Number(match[1]),unused=overrideKey(i,version);
    if (writtenOverrides.get(i)!==unused) return;
    try { localStorage.removeItem(unused);writtenOverrides.delete(i); } catch {}
  });
  /* Zpět survives a reload: the last steps of the band's history are kept beside the draft (audio by its ID, as in the
     draft). Each step is a tree of references into one pool of unique values, the top-level fields and each track's
     fields, so thirty steps that differ in a few notes cost about one song, not thirty. The steps are written a moment
     after the history changes and at once when the band leaves or hands itself over; a step back rebuilds the exact
     text of the step it was. Storage that is full keeps fewer steps, or none: the draft always goes first. */
  const KEEP = 30;
  const noView = function (k, v) { return ((k === "sel" || k === "fold") && this.tracks) || (k === "lo" && this.clips) ? undefined : v; };
  const musical = function (k, v) { return noView.call(this, k, v) === undefined || (k === "vol" && "mixDelay" in this) ? undefined : v; };
  function hash(text) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  // A value as a tree of references: objects to `depth` levels keep their keys and arrays of objects their items, both
  // as pooled nodes (so an unchanged track costs a new step nothing), and the rest is one pooled value under the hash
  // of its text.
  function packValue(value, depth, pool) {
    let node = null;
    if (depth > 0 && value && typeof value === "object") {
      if (Array.isArray(value)) { if (value.length && value.every(x => x && typeof x === "object" && !Array.isArray(x))) node = {a:value.map(x => packValue(x, depth - 1, pool))}; }
      else { const k = Object.keys(value); node = {k, v:k.map(key => packValue(value[key], depth - 1, pool))}; }
    }
    if (node) { const id = "n" + hash(JSON.stringify(node)); pool.nodes[id] = node; return id; }
    const text = JSON.stringify(value) ?? "null", id = "v" + hash(text);
    pool.values[id] = value; return id;
  }
  function unpackValue(id, pool) {
    if (id in pool.values) return pool.values[id];
    const node = pool.nodes[id];
    if (!node) throw Error("A kept step lost a value");
    if (node.a) return node.a.map(x => unpackValue(x, pool));
    const out = {}; node.k.forEach((key, n) => { out[key] = unpackValue(node.v[n], pool); }); return out;
  }
  let stepsTimer = 0, stepsWritten = null;
  const packed = new WeakMap(); // a history entry's root and the pooled nodes and values it uses, made once per entry
  function stepsText(limit = KEEP) {
    const st = journal?.st || [];
    if (!st.length) return null;
    const from = Math.max(0, Math.min(journal.i - Math.floor(limit * .8), st.length - limit)), kept = st.slice(from, from + limit), pool = {nodes:{}, values:{}};
    const steps = kept.map(e => {
      let made = packed.get(e);
      if (!made) { const own = {nodes:{}, values:{}}; made = {s:packValue(JSON.parse(e.data), 3, own), own}; packed.set(e, made); }
      Object.assign(pool.nodes, made.own.nodes); Object.assign(pool.values, made.own.values);
      return {p:e.projectChange ? 1 : 0, d:e.destination ? {slot:e.destination.slot, version:e.destination.version ?? null} : null, s:made.s};
    });
    return JSON.stringify({v:2, i:journal.i - from, steps, pool});
  }
  // The kept steps' songs, for the start-up cleanup of recordings that nothing reaches any more.
  function keptProjects() {
    const raw = localStorage.getItem(stepsKey), data = raw && JSON.parse(raw);
    return data?.v === 2 && Array.isArray(data.steps) ? data.steps.map(x => unpackValue(x.s, data.pool)) : [];
  }
  function writeSteps() {
    clearTimeout(stepsTimer); stepsTimer = 0;
    if (silent || !journal) return;
    for (const limit of [KEEP, 10, 3]) {
      const text = stepsText(limit);
      if (text === stepsWritten) return;
      try { if (text === null) localStorage.removeItem(stepsKey); else localStorage.setItem(stepsKey, text); stepsWritten = text; return; }
      catch { /* full storage: fewer steps */ }
    }
    try { localStorage.removeItem(stepsKey); } catch {}
    stepsWritten = null;
  }
  const soonSteps = () => { clearTimeout(stepsTimer); stepsTimer = setTimeout(writeSteps, 400); };
  // A page closed or put away just after a step (a reload, the app swiped off the screen) keeps that step: the steps are
  // written with the draft at once, or a draft they no longer lead to would leave Zpět with nothing after the reload.
  const keepNow = () => { if (adult) { App.flush(); writeSteps(); } };
  window.addEventListener("pagehide", keepNow);
  document.addEventListener("visibilitychange", () => { if (document.hidden) keepNow(); });
  // The kept steps as history entries again, when they still lead to this draft; else none.
  function readSteps(project) {
    try {
      const raw = localStorage.getItem(stepsKey), data = raw && JSON.parse(raw);
      if (data?.v !== 2 || !Array.isArray(data.steps) || !Number.isInteger(data.i) || data.i < 0 || data.i >= data.steps.length) return null;
      const st = data.steps.map(x => ({data:JSON.stringify(unpackValue(x.s, data.pool)), projectChange:!!x.p, destination:x.d && validSlot(x.d.slot) ? {slot:x.d.slot, version:x.d.version ?? null} : {slot:-1, version:null}}));
      if (JSON.stringify(App.sanitize(JSON.parse(st[data.i].data)), musical) !== JSON.stringify(project, musical)) return null; // another song's steps
      stepsWritten = raw;
      return {st, i:data.i};
    } catch { return null; }
  }
  const store = {
    destination: () => home,
    write(project) { const done = writeDraft(project); soonSteps(); return done; },
    restore(project, destination) {
      home=destination;
      writeDraft(project); // Musical Undo and Redo also work in a memory-only session.
      soonSteps();
      return true;
    }
  };

  function enter(makeBlank) {
    if (adult) return App.P;
    let raw = null;
    try { raw = localStorage.getItem(draftKey); } catch {}
    let draft;
    if (remembered && (volatile || raw === lastDraft)) draft = {project:remembered};
    else {
      if (raw != null) {
        try { draft = readDraft(raw); } catch { failure(); }
      }
      draft ||= {project:makeBlank(),slot:-1};
      home={slot:draft.slot,version:draft.version??null};letGoMark=draft.letGo??null;
      if (draft.version===undefined && validSlot(home.slot)) {
        try { home.version=tag(slotState(home.slot).base)??null; } catch { home.slot=-1; }
      }
      journal = App.makeHistory(store);
      lastDraft = raw; volatile = false;
      const kept = readSteps(draft.project);
      if (kept) {
        // The step that is the draft is where the band stands: no new step for it, unless the draft holds more.
        journal.st = kept.st; journal.i = kept.i; journal.st[kept.i].destination = home;
        const same = JSON.stringify(App.sanitize(JSON.parse(kept.st[kept.i].data)), musical) === JSON.stringify(draft.project, musical);
        journal.key = JSON.stringify(same ? draft.project : JSON.parse(kept.st[kept.i].data), noView);
      }
    }
    adult = {project:App.P,history:App.swapHistory(journal)};
    App.P = draft.project;
    remembered = null;
    App.commit();
    return App.P;
  }
  function leave() {
    if (!adult) return false;
    App.flush(); writeSteps();
    remembered = App.P;
    App.swapHistory(adult.history);
    App.P = adult.project;
    adult = null;
    return true;
  }

  function save(index, preview) {
    if (!adult || !validSlot(index)) return false;
    const after = JSON.stringify(App.P);
    let state;
    try { state=slotState(index); } catch (error) { return failure(error); }
    if (preview===null && state.value!==null) return failure();
    if (preview && (previews[index]?.info!==preview || previews[index].raw!==state.value)) return failure();
    const oldVersion=tag(state.base)??null;
    if (state.value!==null && index===home.slot && oldVersion!==home.version && !preview) return failure();
    const same=withoutTag(state.value)===after, next=same ? state.base : versioned(after), version=tag(next)??null;
    if (same ? !writeDraft(after,index,version) : !writeShelf(index,state,slotKey(index),next,index,version,after)) return false;
    // An in-place save also updates the destination of other visits to this song.
    if (state.value!==null && home.slot===index && home.version===oldVersion) {
      updateVersion(index,oldVersion,version);
    }
    // Each step belongs to the song it was made in: a song that comes to a place (its first save, or a save into
    // another place) takes it from this step on, and the steps before stay with what they were (the unsaved draft,
    // another place). Zpět back past this save opens that again, so no later save or switch writes it over this place.
    if (home.slot!==index && journal?.st[journal.i]) { home={slot:index,version}; journal.st[journal.i].destination=home; }
    else { home.slot=index;home.version=version; }
    removals.delete(index);
    return true;
  }
  // A song from a backup onto a shelf place, as save puts the open song there: into an empty place (preview null), or
  // over the song a parent chose (its preview). The open song stays as it is; it is no longer that place's song.
  function place(index, project, preview) {
    if (!adult || !validSlot(index) || !project) return false;
    let state;
    try { state=slotState(index); } catch (error) { return failure(error); }
    if (preview===null && state.value!==null) return failure();
    if (preview && (previews[index]?.info!==preview || previews[index].raw!==state.value)) return failure();
    if (!writeShelf(index,state,slotKey(index),versioned(JSON.stringify(project)),linkedSlot()===index ? -1 : linkedSlot(),home.version)) return false;
    removals.delete(index);
    return true;
  }
  // A new name for a song on the shelf. Only its saved copy changes; when it is the open song, its name changes too,
  // and its other unsaved edits stay unsaved.
  function rename(index, name, preview) {
    if (!adult || !validSlot(index) || typeof name !== "string" || !name.trim()) return false;
    let state, project;
    try { state=slotState(index); } catch (error) { return failure(error); }
    if (state.value===null) return false;
    if (preview && (previews[index]?.info!==preview || previews[index].raw!==state.value)) return failure();
    try { project=soundProject(state.value); } catch { return failure(); }
    project.name=name.trim().slice(0,28);
    const oldVersion=tag(state.base)??null, next=versioned(JSON.stringify(project)), version=tag(next);
    const open=linkedSlot()===index;
    if (open) App.P.name=project.name;
    if (!writeShelf(index,state,slotKey(index),next,open?index:linkedSlot(),open?version:home.version,JSON.stringify(App.P))) return false;
    updateVersion(index,oldVersion,version);
    if (open) home.version=version;
    removals.delete(index);
    return true;
  }
  // What a song is, leaving out what is only on screen (the selection, folded rows, each track's view) and the band's
  // volume, which belongs to the listener. Both sides go through sanitize, so a song read back from the shelf and the
  // same song on the desk give the same text whatever order their fields were written in.
  function fingerprint(project) {
    const clean = App.sanitize(JSON.parse(typeof project === "string" ? project : JSON.stringify(project)));
    return JSON.stringify(clean, function (k, v) {
      return ((k === "sel" || k === "fold") && this.tracks) || (k === "lo" && this.clips) || (k === "vol" && "mixDelay" in this) ? undefined : v;
    });
  }
  // A short hash of a fingerprint (53-bit cyrb53): enough to tell one song from another without keeping a copy.
  function mark(project) {
    const text = fingerprint(project);
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  // Let the open song go with its deleted place (or forget that, with null); written with the draft at once.
  function letGo(project) {
    if (!project && !letGoMark) return;
    letGoMark = project ? mark(project) : null;
    writeDraft(JSON.stringify(App.P));
  }
  // The place of a shelf song that is the same song as this one, or -1: such a song is on the shelf already.
  function onShelf(project) {
    const own = mark(project);
    for (let i = 0; i < size; i++) {
      try { const raw = withoutTag(slotState(i).value); if (raw !== null && mark(raw) === own) return i; } catch { /* an unreadable place holds nothing of ours */ }
    }
    return -1;
  }
  // Whether the open song differs from its saved copy in this shelf place.
  function changed(index) {
    try {
      const raw = withoutTag(slotState(index).value);
      return raw === null || fingerprint(raw) !== fingerprint(App.P);
    } catch { return true; }
  }
  function read(index) {
    if (!validSlot(index)) return null;
    try {
      const raw = slotState(index).value;
      return raw == null ? null : soundProject(raw);
    } catch (error) { failure(error); return null; }
  }
  function remove(index, preview) {
    if (!adult || !validSlot(index)) return false;
    try {
      const state=slotState(index);
      if (!state.value) return false;
      if (preview && (previews[index]?.info!==preview || previews[index].raw!==state.value)) return failure();
      const active=linkedSlot(), nextSlot=active===index ? -1 : active;
      let before=state.value, version=tag(state.base);
      if (state.key) {
        if (!writeShelf(index,state,state.key,"null",nextSlot,home.version)) return false;
      } else {
        // Prepare the deletion under a fresh version first. A failed write leaves
        // the plain legacy song visible and its existing draft link valid.
        before=versioned(before);version=tag(before);
        const mask=overrideKey(index,version);
        put(mask,"null");
        if (!writeShelf(index,state,slotKey(index),before,nextSlot,home.version)) {
          put(mask,null);
          return false;
        }
        writtenOverrides.set(index,mask);
        updateVersion(index,null,version);
      }
      removals.delete(index);
      removals.set(index,{version,before});
      return true;
    } catch (error) { return failure(error); }
  }
  function lastRemoval() {
    if (!adult) return -1;
    try {
      for (const index of [...removals.keys()].reverse()) {
        const state=slotState(index);
        if (tag(state.base)===removals.get(index).version && state.value===null) return index;
        removals.delete(index);
      }
    } catch { /* The storage may be temporarily unavailable. */ }
    return -1;
  }
  // That song as its cover shows it, worked out once for each removal.
  let gone = {version:null,info:null};
  function removed() {
    const index=lastRemoval();
    if (index<0) return null;
    const {version,before}=removals.get(index);
    if (gone.version!==version) {
      gone={version,info:{name:"",motif:[],sounds:[],costumes:[]}};
      try { gone.info=describe(soundProject(before)); } catch { /* a song that cannot be read keeps its place, with no picture */ }
    }
    return gone.info;
  }
  function restoreRemoval(expected) {
    const index=lastRemoval();
    if (index<0 || (expected!==undefined && expected!==index)) return false;
    try {
      const edit=removals.get(index),state=slotState(index);
      if (state.value!==null || tag(state.base)!==edit.version) return failure();
      const slot=home.slot===index && home.version===edit.version ? index : linkedSlot();
      if (!writeShelf(index,state,state.key,edit.before===state.base?null:edit.before,slot,home.version)) return false;
      removals.delete(index);
      return true;
    } catch (error) { return failure(error); }
  }
  function replace(project, index, version=null) {
    if (!adult || !project) return false;
    home={slot:index,version};
    App.P = project;
    App.commit(true);
    return true;
  }
  function load(index) {
    if (!validSlot(index)) return false;
    try {
      const state=slotState(index);
      return !!state.value && replace(soundProject(state.value),index,tag(state.base)??null);
    } catch (error) { return failure(error); }
  }

  // What a cover shows of a song: its name, how many notes in how many pieces, on which beats, and the two most-used
  // recorded sounds or band players (the cover's pictures and, for a song without a name of its own, its title).
  function describe(P) {
    const library = new Map(App.KidsWorld.groups.flatMap(group=>group.sounds.map(sound=>[sound.sampleId,sound.id])));
    const motif = Array(8).fill(0), banks = new Set(), counts = new Map();
    let notes = 0;
    for (const [ti,track] of P.tracks.entries()) {
      const part = App.KidsMusic.tracks.indexOf(ti);
      const hits = new Set();
      for (const [pat,clip] of track.clips.entries()) {
        if (clip.length) banks.add(pat);
        for (const n of clip) {
          hits.add(Math.floor(n.s / 2) % 8);
          if (!n.p || !n.v) continue;
          let sound;
          if (track.kind==="kit") {
            const pad=track.kit.pads[n.n-36];
            if (pad) sound=pad.src ? library.get(pad.id) : 0;
          } else if (track.kind==="smp") {
            if (track.smp.id) sound=library.get(track.smp.id) ?? (part===3 ? 3 : undefined);
          } else if (part>=0 && part<4) sound=part;
          if (sound!==undefined) counts.set(sound,(counts.get(sound)||0)+1);
        }
        notes += clip.length;
      }
      for (const step of hits) motif[step]++;
    }
    const sounds=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,2).map(([sound])=>sound);
    return {name:P.name,notes,patternCount:banks.size,motif,sounds,costumes:App.KidsMusic.costumes(P)};
  }
  function slots() {
    return Array.from({length:size}, (_,i) => {
      try {
        const raw = slotState(i).value;
        if (raw == null) { previews[i] = null; return null; }
        if (raw === previews[i]?.raw) return previews[i].info;
        // The cover is derived from the notes each time the stored song changes.
        const info = {slot:i,...describe(soundProject(raw)),revision:++previewRevision};
        previews[i] = {raw,info};
        return info;
      } catch { return null; }
    });
  }
  // A shelf backup is a project file that carries the shelf's songs in `bandShelf`: its recordings travel in the file
  // and come back through the usual sample import (the collections' own sounds come with the app, not in the file).
  const bundled = () => new Set(App.KidsWorld.groups.flatMap(g => g.sounds.map(s => s.sampleId)));
  App.extendProject({
    sampleIds(P, ids) {
      if (!Array.isArray(P.bandShelf)) return;
      const own = bundled();
      for (const song of P.bandShelf) if (song?.project?.tracks) for (const id of App.sampleIds(song.project)) if (!own.has(id)) ids.add(id);
    },
    remapSample(P, from, to) { if (Array.isArray(P.bandShelf)) for (const song of P.bandShelf) if (song?.project?.tracks) App.remapSample(song.project, from, to); },
  });
  App.extendProject({storedProjects() {
    const projects = [];
    const draft = localStorage.getItem(draftKey);
    if (draft !== null) projects.push(readDraft(draft).project);
    const activeOverrides=new Set();
    for (let i=0;i<size;i++) {
      const {base,key,value}=slotState(i);
      // After a reload the session deletion history is gone. Reclaim a deleted record and
      // its recording during the existing exclusive, cross-tab cleanup.
      if (base!==null && value===null && removals.get(i)?.version!==tag(base)) {
        put(slotKey(i),null);
        continue;
      }
      if (key) activeOverrides.add(key);
      if (base!==null) projects.push(soundProject(base));
      if (value!==null && value!==base) projects.push(soundProject(value));
    }
    // This sweep runs with the tab lock held exclusively. Discard a late Undo
    // that arrived after its slot was overwritten and can no longer be read.
    for (let i=localStorage.length-1;i>=0;i--) {
      const key=localStorage.key(i);
      if (key?.startsWith(overridePrefix) && !activeOverrides.has(key))localStorage.removeItem(key);
    }
    if (adult) projects.push(adult.project);
    if (remembered) projects.push(remembered);
    for (const records of [adult?.history.st, journal?.st]) {
      for (const entry of records || []) projects.push(JSON.parse(entry.data));
    }
    for (const edit of removals.values()) projects.push(soundProject(edit.before));
    projects.push(...keptProjects()); // what Zpět can still bring back after a reload
    // Throwing on malformed or unreadable storage aborts this sweep before it
    // deletes anything. A later launch can retry once all roots are readable.
    return projects;
  }});
  App.KidsStore = {
    enter,leave,read,save,place,remove,restoreRemoval,slots,describe,load,rename,changed,fingerprint,
    silence(on) { silent = !!on; },
    letGo, onShelf,
    letGone: project => !!letGoMark && mark(project) === letGoMark,
    // A band handed over by another tab comes with the draft that tab wrote last, in case this tab's view of the
    // storage has not caught up with that write yet.
    draftText() { try { return localStorage.getItem(draftKey); } catch { return null; } },
    stepsText() { writeSteps(); try { return localStorage.getItem(stepsKey); } catch { return null; } },
    adopt(text, steps) {
      for (const [key, value] of [[draftKey, text], [stepsKey, steps]]) {
        if (typeof value === "string") try { if (localStorage.getItem(key) !== value) localStorage.setItem(key, value); } catch { /* the stored copy stands */ }
      }
    },
    get active() { return !!adult; },
    get slot() { return linkedSlot(); },
    get durable() { return !volatile; },
    get refused() { return refused; },
    fresh:makeBlank => adult ? replace(makeBlank(),-1) : false,
    undo:() => !!adult && App.undo(),
    canUndo:() => !!adult && App.canUndo(),
    redo:() => !!adult && App.redo(),
    canRedo:() => !!adult && App.canRedo(),
    get lastRemoval() { return lastRemoval(); },
    get removed() { return removed(); },
    preferred() {
      try { return localStorage.getItem(modeKey) === "kids"; } catch { return false; }
    },
    prefer(on) {
      try { put(modeKey,on ? "kids" : null); return true; } catch (error) { return failure(error); }
    }
  };
})();
