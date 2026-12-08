/* Signal routing editors and aligned, pre-master WAV stems. */
(() => {
  "use strict";
  const waves = ["sine","triangle","sawtooth","square"];
  const divisions = [[0,"Free · Hz"],[.25,"1/16"],[.5,"1/8"],[1,"1/4"],[2,"1/2"],[4,"1/1"],[8,"2/1"]];
  const effects = {lowpass:"Low-pass",highpass:"High-pass",lowshelf:"Low shelf",highshelf:"High shelf",saturate:"Saturation",compress:"Compressor"};
  const branchEffects = {...effects,room:"Room reverb"};
  const targets = {scan:"Wavetable scan",cutoff:"Voice cutoff",pitch:"Voice pitch",vibratoDepth:"Vibrato depth · 0–150 ct",vibratoRate:"Vibrato rate · 2–10 Hz",tone:"Strip filter",drive:"Distortion",release:"Amp release",level:"Strip level",pan:"Pan",dly:"Delay send",rev:"Reverb send"};
  // What a route's 100 % does at each destination (rack-dsp.js: cents, gain or send added to the value at rest).
  const reach = {scan:"THROUGH THE WAVETABLE · 100 % = THE WHOLE TABLE", cutoff:"THE DEVICE'S OWN FILTER · 100 % = 5 OCTAVES UP",
    pitch:"EVERY VOICE · 100 % = 2 OCTAVES UP", vibratoDepth:"VIBRATO WIDTH · 100 % = 150 CENTS EACH WAY", vibratoRate:"VIBRATO SPEED · 0 = 2 HZ · 100 % = 10 HZ",
    tone:"THE STRIP'S LOW-PASS, OPEN UNLESS ITS LANE CLOSES IT · BELOW 0 CLOSES IT · -100 % = 5 OCTAVES DOWN",
    drive:"PARALLEL SATURATION · 100 % = FULLY SATURATED", release:"THE AMP RELEASE · ABOVE 0 LONGER · BELOW 0 SHORTER",
    level:"THE STRIP'S GAIN · 100 % = +6 DB · -100 % = SILENT", pan:"ADDED TO THE PAN · 100 % = FULL RIGHT FROM CENTRE",
    dly:"ADDED TO THE DELAY SEND · 100 % = A FULL SEND, 0 DB", rev:"ADDED TO THE REVERB SEND · 100 % = A FULL SEND, 0 DB"};
  const trackIds = Array.from({length:8}, (_,i) => "track"+i);
  const kickIds = trackIds.map((_,i) => "kick"+i);
  const macroIds = ["macro1","macro2","macro3","macro4"];
  const sources = [...macroIds,"lfo","velocity","mic",...trackIds,...kickIds];
  const limit = (n,lo,hi,fallback) => Number.isFinite(n) ? App.clamp(n,lo,hi) : fallback;
  const choice = (x,list,otherwise) => list.includes(x) ? x : otherwise;
  const items = (x,max) => Array.isArray(x) ? x.slice(0,max) : [];
  function cleanChain(raw,types=effects) {
    return items(raw,8).filter(f => f && Object.hasOwn(types,f.type)).map(f => ({
      type:f.type, value:limit(f.value,0,1,.5), on:f.on !== false
    }));
  }
  const splitModes = {off:"Serial",parallel:"Parallel A / B",bands:"Three bands",ms:"Mid / Side"};
  const branchNames = {parallel:["A","B"],bands:["Low","Mid","High"],ms:["Mid","Side"]};
  function cleanSplit(raw) {
    const low=limit(raw?.low,30,8000,180);
    return {mode:choice(raw?.mode,Object.keys(splitModes),"off"),low,high:limit(raw?.high,low+20,18000,Math.max(3200,low+20)),
      paths:Array.from({length:3},(_,i)=>{
        const p=raw?.paths?.[i];
        return {chain:cleanChain(p?.chain,branchEffects),db:limit(p?.db,-60,12,0),solo:p?.solo===true};
      })};
  }
  function channel(raw) {
    return {chain:cleanChain(raw?.chain),split:cleanSplit(raw?.split), key:choice(raw?.key,[...trackIds,...kickIds,"mic"],"off"),
      threshold:limit(raw?.threshold,-60,0,-30), ratio:limit(raw?.ratio,1,20,6),
      depth:limit(raw?.depth,0,1,.75), release:limit(raw?.release,.012,.6,.09)};
  }
  function model(raw) {
    const strips = trackIds.map((_,i) => {
      const r = raw?.strips?.[i];
      const routes = items(r?.routes,16).filter(x => x && sources.includes(x.source) && Object.hasOwn(targets,x.target))
        .map(x => ({source:x.source, target:x.target, low:limit(x.low,-1,1,0), high:limit(x.high,-1,1,1)}));
      return {...channel(r),eq:App.ParametricEQ.model(r?.eq),routes, bus:Math.round(limit(r?.bus,-1,3,-1)),
        lfoRate:limit(r?.lfoRate,.02,30,1), lfoBeats:choice(r?.lfoBeats,divisions.map(d => d[0]),0), lfoWave:choice(r?.lfoWave,waves,"sine"),
        macros:macroIds.map((_,j) => limit(r?.macros?.[j],0,1,0)),
        macroNames:macroIds.map((_,j) => typeof r?.macroNames?.[j] === "string" ? r.macroNames[j].trim().slice(0,20) : "")};
    });
    const groups = Array.from({length:4}, (_,i) => {
      const r = raw?.groups?.[i], name = typeof r?.name === "string" && r.name.trim() ? r.name.trim().slice(0,20) : "BUS "+(i+1);
      return {...channel(r),name,level:limit(r?.level,0,1,1)};
    });
    return {strips,groups};
  }
  App.extendProject({load(P,raw){ P.rack = model(raw.rack); }});
  const {h,btn} = App.UI;
  const trackName = i => App.pad2(i+1)+" "+App.P.tracks[i].name; // as the console writes a track: "01 DRUMS"
  const options = obj => Object.entries(obj);
  const trackOptions = () => App.P.tracks.map((_,i) => [String(i),trackName(i)]);
  const groupOptions = () => App.P.rack.groups.map((g,i) => [String(i),g.name]);
  const sourceOptions = () => [...trackOptions().map(([i,label]) => ["track"+i,label+" · audio"]),
    ...trackOptions().filter(([i]) => App.P.tracks[+i].kind === "kit").map(([i,label]) => ["kick"+i,label+" · pad 1"]),
    ["mic","Mic input"]];
  const change = () => { App.E?.rack.sync(); App.commit(); };
  const getMacro = (ti,i) => App.P?.rack?.strips[ti]?.macros[i] ?? 0;
  const macroLabel = (ti,i) => {
    const name = App.P?.rack?.strips[ti]?.macroNames?.[i];
    return "Macro "+(i+1)+(name ? " · "+name : "");
  };
  function setMacro(ti,i,value,{commit=false}={}) {
    const strip = App.P?.rack?.strips[ti];
    if (!strip || !Number.isInteger(i) || i<0 || i>3 || !Number.isFinite(value)) return;
    strip.macros[i] = App.clamp(value,0,1);
    App.E?.rack.macro(ti,i,strip.macros[i]);
    const el = document.querySelector('.rack-macros input[data-midi-track="'+ti+'"][data-midi-target="'+macroIds[i]+'"]');
    if (el) { el.value = strip.macros[i]; el.nextElementSibling.textContent = Math.round(strip.macros[i]*100)+"%"; }
    if (commit) App.commit();
  }
  function select(label,entries,value,fn) {
    const el = h("select",{"aria-label":label});
    for (const [key,name] of entries) el.append(h("option",{value:key,text:name}));
    el.value = value;
    el.onchange = () => fn(el.value);
    return el;
  }
  // `def` is where a right-click returns the field: the value a fresh strip, bus or insert has.
  function number(label,value,min,max,step,fn,def) {
    const el = h("input",{type:"number","aria-label":label,value,min,max,step});
    if (def != null) el.dataset.reset = def;
    el.onchange = () => {
      let x = el.valueAsNumber; if (!Number.isFinite(x)) x = value;
      x = App.clamp(x,min,max); el.value = x; value = x; fn(x);
    };
    return el;
  }
  const field = (label,el) => h("label.rack-field",null,h("span",{text:label}),el);
  const section = (title,...content) => h("section.rack-section",null,h("h3",{text:title}),...content);
  // Every edit in these editors is committed at once, so Ctrl/Cmd Z steps back and opens them again (again).
  function editor(title,build,again) {
    const dialog = App.Workspace.begin(title); dialog.classList.add("rack-dialog");
    const body = h("div.dlg-body"), center = h("div.rack-content");
    body.append(center); dialog.append(body);
    const draw = () => center.replaceChildren(...build(draw,dialog));
    draw(); dialog.again = again; dialog.showModal();
    return dialog;
  }
  function modulate(track = App.P.sel.t) {
    let ti = track;
    return editor("Modulation matrix",(draw,dialog) => {
      const s = App.P.rack.strips[ti];
      const macros = h("div.rack-macros");
      s.macros.forEach((value,j) => {
        const el = h("input",{type:"range",min:0,max:1,step:.001,value,"aria-label":"Macro "+(j+1),
          "data-midi-target":macroIds[j],"data-midi-track":ti,"data-reset":0});
        const output = h("output",{text:Math.round(value*100)+"%"});
        el.oninput = () => { setMacro(ti,j,+el.value); App.MidiIO?.record(ti,macroIds[j],+el.value); };
        el.onchange = () => App.commit();
        const name=h("input",{type:"text",value:s.macroNames[j],placeholder:"Name",maxlength:20,"aria-label":"Macro "+(j+1)+" name"});
        name.onchange=() => {
          name.value = s.macroNames[j] = name.value.trim().slice(0,20);
          for (const opt of name.closest("dialog").querySelectorAll('.rack-route option[value="'+macroIds[j]+'"]')) opt.textContent=macroLabel(ti,j);
          App.commit();
        };
        macros.append(h("div",null,h("span",{text:"Macro "+(j+1)}),name,el,output));
      });
      const settings = h("div.rack-row",null,
        field("Instrument",select("Modulation track",trackOptions(),ti,v => { ti=+v; draw(); })),
        field("Mod LFO shape",select("LFO shape",waves.map(w => [w,w]),s.lfoWave,v => { s.lfoWave=v; change(); })),
        field("Mod LFO clock",select("LFO clock",divisions,s.lfoBeats,v => {s.lfoBeats=+v; change(); draw();})),
        !s.lfoBeats && field("Mod LFO rate · Hz",number("LFO rate",s.lfoRate,.02,30,.01,v => { s.lfoRate=v; change(); },1)));
      const list = h("div.rack-list");
      const src = [...macroIds.map((id,j) => [id,macroLabel(ti,j)]),["lfo","LFO"],["velocity","Last velocity"],...sourceOptions()];
      const heading = h("div.rack-route.rack-labels",null,...["Source","Destination","Start · %","End · %",""].map(text => h("span",{text})));
      if (s.routes.length) list.append(heading);
      s.routes.forEach((r,j) => {
        const write = (key,val) => { r[key]=val; change(); };
        const source = select("Route "+(j+1)+" source",src,r.source,v => {write("source",v); draw();});
        const dest = select("Route "+(j+1)+" destination",options(targets),r.target,v => { write("target",v); dest.dataset.tip = reach[v]; });
        dest.dataset.tip = reach[r.target];
        if (App.P.tracks[ti].kind === "kit") for (const opt of dest.options) {
          if (["cutoff","release"].includes(opt.value)) { opt.disabled = true; opt.textContent += " · SYN/SMP"; opt.dataset.why = "A DRUM KIT HAS NO SHARED FILTER OR RELEASE · ITS PADS HAVE THEIR OWN"; }
        }
        list.append(h("div.rack-route",null,source,dest,
          number("Route "+(j+1)+" start",Math.round(r.low*100),-100,100,1,v => write("low",v/100),0),
          number("Route "+(j+1)+" end",Math.round(r.high*100),-100,100,1,v => write("high",v/100),100),
          btn("×","Remove modulation route "+(j+1),() => {s.routes.splice(j,1); change(); draw(); App.Workspace.tell(dialog,"ROUTE "+(j+1)+" REMOVED FROM "+trackName(ti)+" · "+s.routes.length+" LEFT");})));
      });
      const add = btn("Add route","Connect another source to an instrument, insert or mixer parameter",() => {
        const r = {source:"macro1",target:App.P.tracks[ti].kind === "kit" ? "rev" : "cutoff",low:0,high:1};
        s.routes.push(r); change(); draw();
        App.Workspace.tell(dialog,"ROUTE "+s.routes.length+" ADDED TO "+trackName(ti)+" · "+(macroLabel(ti,0)+" TO "+targets[r.target]).toUpperCase()+" · CHANGE BOTH IN ITS ROW");
      }); add.disabled = s.routes.length >= 16; add.dataset.why = "16 ROUTES IS THE MOST · REMOVE ONE FIRST";
      const help = h("p.dlg-tip",{text:s.routes.some(r => r.source === "mic")
        ? "MIC = LIVE INPUT · OPEN IN IN SIGNAL · OFFLINE RENDERS HEAR SILENCE"
        : "MACROS, LFO, VELOCITY OR AUDIO MOVE THIS TRACK'S SOUND · SWAP START, END TO INVERT"});
      return [settings,section("Macros",macros),section("Routes",list,add,help)];
    },() => modulate(ti));
  }
  // What an insert's number is and what it does (rack-dsp.js makeEffect, measured in rack-laboratory).
  const insertSays = {lowpass:"CUTOFF · 3 DB DOWN HERE · 12 DB DOWN AN OCTAVE ABOVE", highpass:"CUTOFF · 3 DB DOWN HERE · 12 DB DOWN AN OCTAVE BELOW",
    lowshelf:"GAIN BELOW 180 HZ · HALF THE DB AT 180 HZ", highshelf:"GAIN ABOVE 4 KHZ · HALF THE DB AT 4 KHZ",
    saturate:"DRIVE · A SIGNAL AT -12 DBFS LEAVES AT THE LEVEL IT CAME IN", compress:"THRESHOLD · ITS RATIO GOES WITH IT, 1:1 AT 0 DB TO 16:1 AT -48 DB",
    room:"WET SHARE OF A ROOM THAT FALLS 60 DB IN 0.75 S · THE DRY PART FALLS AS IT RISES"};
  function insertEditor(chain,draw,branch=false) {
    const types=branch?branchEffects:effects;
    const inserts = h("div.rack-list");
    chain.forEach((f,j) => {
      const move = d => { [chain[j+d],chain[j]] = [f,chain[j+d]]; change(); draw(); };
      const up = btn("↑","Move insert earlier",() => move(-1)), down = btn("↓","Move insert later",() => move(1));
      up.disabled = j === 0; down.disabled = j === chain.length-1; up.dataset.why = "THE FIRST INSERT"; down.dataset.why = "THE LAST INSERT";
      const enabled = btn(f.on ? "On" : "Bypass","Toggle insert "+(j+1),() => {f.on=!f.on; change(); draw();});
      enabled.setAttribute("aria-pressed",String(f.on));
      const filter = ["lowpass","highpass"].includes(f.type), shelf = f.type.endsWith("shelf");
      const db = f.type === "compress";
      const label = filter ? "Hz" : shelf || db ? "dB" : "%";
      const physical = v => filter ? Math.round(30*600**v) : shelf ? Math.round((v*30-15)*10)/10 : db ? -Math.round(48*v) : Math.round(v*100);
      const normalized = x => filter ? Math.log(x/30)/Math.log(600) : shelf ? (x+15)/30 : db ? -x/48 : x/100;
      const value = number("Insert "+(j+1)+" · "+label,physical(f.value),Math.min(physical(0),physical(1)),Math.max(physical(0),physical(1)),shelf ? .1 : 1,
        v => {f.value=normalized(v); change();},physical(.5));
      if (insertSays[f.type]) value.dataset.tip = insertSays[f.type];
      inserts.append(h("div.rack-insert",null,enabled,h("span",{text:(j+1)+" · "+types[f.type]}),value,h("small",{text:label}),up,down,
        btn("×","Remove insert "+(j+1),e => {const dlg=e.currentTarget.closest("dialog"); chain.splice(j,1); change(); draw();
          App.Workspace.tell(dlg,"INSERT "+(j+1)+" REMOVED · "+types[f.type].toUpperCase()+" · "+chain.length+" LEFT");})));
    });
    const type = select(branch ? "New branch effect" : "New insert effect",options(types),"lowpass",() => {});
    const add = btn(branch ? "Add branch effect" : "Add insert","Append the selected processor to this path",() => {
      chain.push({type:type.value,value:.5,on:true}); const dlg=add.closest("dialog"); change(); draw();
      App.Workspace.tell(dlg,"INSERT "+chain.length+" ADDED · "+types[type.value].toUpperCase()+" AT THE END OF THE "+(branch?"BRANCH":"CHAIN"));
    }); add.disabled=chain.length>=8; add.dataset.why="EIGHT INSERTS IS THE MOST";
    return [inserts,h("div.rack-row",null,type,add)];
  }
  function mixer(track = App.P.sel.t, at = "t"+track, from = 0) {
    let path = at, branch = from;
    return editor("Mixer routing",draw => {
      const isTrack = path[0] === "t", i = +path.slice(1);
      const r = App.P.rack, c = isTrack ? r.strips[i] : r.groups[i];
      const pick = [...trackOptions().map(([k,v]) => ["t"+k,v]),...groupOptions().map(([k,v]) => ["b"+k,v])];
      const controls = h("div.rack-row",null,field("Channel", select("Mixer channel",pick,path,v => {path=v; branch=0; draw();})));
      if (isTrack) controls.append(field("Output",select("Track output",[["-1","Master"],...groupOptions()],c.bus,v => {c.bus=+v; change(); draw();})));
      else {
        const name = h("input",{"aria-label":"Bus name",maxlength:20,value:c.name});
        name.onchange = () => {
          name.value = c.name = name.value.trim().slice(0,20) || "BUS "+(i+1);
          controls.querySelector('option[value="'+path+'"]').textContent=c.name; change();
        };
        // A fader on the track level's law (the square of the stored value), said in dB; the bottom, -80, is silence.
        const level = number("Bus level",Math.max(-80,Math.round(400*Math.log10(Math.max(c.level,1e-9)))/10),-80,0,.1,v => {c.level=v <= -80 ? 0 : 10**(v/40); change();},0);
        level.dataset.tip = "BUS LEVEL · DB · -80 = SILENT";
        controls.append(field("Bus name",name),field("Level · dB",level));
      }
      controls.append(btn("Scenes…","Capture or morph selected device and mix settings",() => App.Scenes.open(isTrack?i:8+i)));
      const split=c.split;
      const topology=h("div.rack-row",null,field("Topology",select("Rack topology",options(splitModes),split.mode,v=>{
        split.mode=v; branch=0; change(); draw();
      })));
      const paths=[];
      if(split.mode!=="off"){
        const names=branchNames[split.mode];
        branch=Math.min(branch,names.length-1);
        const active=split.paths[branch];
        if(split.mode==="bands"){
          topology.append(field("Low split · Hz",number("Low crossover",split.low,30,Math.min(8000,split.high-20),1,v=>{split.low=v;change();draw();},180)),
            field("High split · Hz",number("High crossover",split.high,split.low+20,18000,1,v=>{split.high=v;change();draw();},3200)));
        }
        const solo=btn("Solo","Hear this branch alone at its mix level",()=>{active.solo=!active.solo;change();draw();});
        solo.setAttribute("aria-pressed",String(active.solo));solo.classList.toggle("on",active.solo);
        paths.push(h("div.rack-row",null,
          field("Branch",select("Edit branch",names.map((name,j)=>[j,name+(split.paths[j].solo?" · solo":"")]),branch,v=>{branch=+v;draw();})),
          field("Gain · dB",number("Branch gain",active.db,-60,12,.5,v=>{active.db=v;change();},0)),solo),
          ...insertEditor(active.chain,draw,true));
      }
      const side = h("div.rack-row",null,field("Key input",select("Sidechain key",[["off","Off"],...sourceOptions()],c.key,v => {c.key=v; change(); draw();})),
        field("Threshold · dB",number("Sidechain threshold",c.threshold,-60,0,.5,v => {c.threshold=v; change();},-30)),
        field("Ratio",number("Sidechain ratio",c.ratio,1,20,.1,v => {c.ratio=v; change();},6)),
        field("Depth · %",number("Sidechain depth",Math.round(c.depth*100),0,100,1,v => {c.depth=v/100; change();},75)),
        field("Response · ms",number("Sidechain response",Math.round(c.release*1000),12,600,1,v => {c.release=v/1000; change();},90)));
      const members = isTrack ? "" : App.P.tracks.map((t,j) => r.strips[j].bus === i ? t.name : "").filter(Boolean).join(" + ");
      return [controls,...(isTrack?[]:[h("p.rack-note",{text:"Inputs · "+(members || "No tracks assigned")})]),
        section("Insert chain",...insertEditor(c.chain,draw)), // the track EQ after the inserts opens from TRACK EQ… in MASTER
        section("Split after inserts",topology,...paths),
        section("Sidechain compressor",side,h("p.dlg-tip",{text:c.key === "mic" ? "A MIC KEY NEEDS THE LIVE INPUT · OPEN IN IN SIGNAL"
          : "WHERE THIS CHANNEL GOES, AND ITS INSERTS, SPLIT AND SIDECHAIN"}))];
    },() => mixer(track,path,branch));
  }
  const crcTable = Uint32Array.from({length:256},(_,i) => {
    let x=i; for (let j=0;j<8;j++) x=(x>>>1) ^ ((x&1) ? 0xedb88320 : 0);
    return x>>>0;
  });
  // Stored ZIP uses standard WAV files without another compression pass.
  async function archive(files) {
    const parts=[], central=[], encoder = new TextEncoder();
    let offset=0,centralSize=0;
    const header = size => new DataView(new ArrayBuffer(size));
    for (const {name,blob} of files) {
      const filename = encoder.encode(name);
      let checksum = 0xffffffff;
      const reader = blob.stream().getReader();
      while (true) {
        const {done,value} = await reader.read(); if (done) break;
        for (const byte of value) checksum = (checksum>>>8)^crcTable[(checksum^byte)&255];
      }
      checksum = (checksum^0xffffffff)>>>0;
      const local = header(30), dir = header(46);
      local.setUint32(0,0x04034b50,true); local.setUint16(4,20,true);
      dir.setUint32(0,0x02014b50,true); dir.setUint16(4,20,true); dir.setUint16(6,20,true);
      for (const [view,base] of [[local,6],[dir,8]]) {
        view.setUint16(base,0x800,true); view.setUint16(base+6,33,true); // UTF-8, epoch 1980-01-01
        view.setUint32(base+8,checksum,true); view.setUint32(base+12,blob.size,true);
        view.setUint32(base+16,blob.size,true); view.setUint16(base+20,filename.length,true);
      }
      dir.setUint32(42,offset,true);
      parts.push(local,filename,blob); central.push(dir,filename);
      offset += 30+filename.length+blob.size; centralSize += 46+filename.length;
    }
    const end = header(22); end.setUint32(0,0x06054b50,true);
    end.setUint16(8,files.length,true); end.setUint16(10,files.length,true);
    end.setUint32(12,centralSize,true); end.setUint32(16,offset,true);
    return new Blob([...parts,...central,end],{type:"application/zip"});
  }
  const safe = s => s.replace(/[\\/:*?"<>|\x00-\x1f]/g,"-").trim().slice(0,64);
  const stemsFor = mode => {
    const rack = App.P.rack;
    const assign = (type,index,name) => ({type,index,name,key:type+index});
    const tracks = App.P.tracks.flatMap((t,i) => mode === "tracks" || rack.strips[i].bus < 0 ?
      [assign("track",i,"TRK "+App.pad2(i+1)+" · "+App.P.tracks[i].name)] : []); // also the file's name in the ZIP
    const buses = mode === "groups" ? rack.groups.flatMap((g,i) => rack.strips.some(t => t.bus===i)
      ? [assign("group",i,"GRP "+(i+1)+" · "+g.name)] : []) : [];
    return [...buses,...tracks,assign("returns",0,"FX RETURNS")];
  };
  async function renderStems(stems) {
    if (!stems.length) throw Error("Choose a stem");
    const {full,cut} = await App.Seq.renderSong({stems});
    const files = stems.map((s,i) => {
      const stereo = {numberOfChannels:2,length:full.length,sampleRate:full.sampleRate,
        getChannelData:c => full.getChannelData(2*i+c)};
      return {name:safe(s.name)+".wav",blob:App.wav(stereo,cut)};
    });
    return archive(files);
  }
  function stems() {
    let mode="tracks", selected=new Set(stemsFor(mode).map(s => s.key)), busy=false;
    editor("Export stems",(draw,dialog) => {
      const all=stemsFor(mode);
      const modePick = select("Stem grouping",[["tracks","Individual tracks"],["groups","Group buses + direct tracks"]],mode,v => {
        mode=v; selected=new Set(stemsFor(mode).map(s => s.key)); draw();
      });
      const list=h("div.rack-stems"), status=h("p.rack-note",{role:"status"});
      const exportBtn = btn("Export WAVs · ZIP","Render selected stereo WAVs in one shared pass",async () => {
        if (busy || !selected.size) return;
        busy=true; const rendering="RENDERING THE STEMS · A MOMENT";
        App.UI.able(modePick,false,rendering); App.UI.able(exportBtn,false,rendering);
        list.querySelectorAll("input").forEach(el => App.UI.able(el,false,rendering));
        const name=App.P.name, requested=all.filter(s => selected.has(s.key));
        status.textContent="Rendering "+requested.length+" stems…";
        try {
          const blob=await renderStems(requested);
          if (!dialog.open) return;
          App.download(blob,name+" STEMS.zip");
          App.UI.msg(requested.length+" ALIGNED STEMS EXPORTED"); dialog.close();
        } catch (e) {
          if (!dialog.open) return;
          const msg=e?.message || "Render failed"; draw();
          dialog.querySelector('[role="status"]').textContent=msg;
        } finally { busy=false; }
      },"confirm-action");
      const none="TICK ONE STEM OR MORE BELOW";
      exportBtn.disabled=!selected.size; exportBtn.dataset.why=none;
      all.forEach(s => {
        const cb=h("input",{type:"checkbox","aria-label":s.name}); cb.checked=selected.has(s.key);
        cb.onchange=() => { if(cb.checked) selected.add(s.key); else selected.delete(s.key); exportBtn.disabled=!selected.size; exportBtn.dataset.why=none; };
        list.append(h("label",null,cb,h("span",{text:s.name})));
      });
      return [field("Render outputs",modePick),section("Stereo WAV · 24 bit",list),
        h("p.dlg-tip",{text:mode==="tracks" ? "ALIGNED WAVS IN ONE ZIP · TRACKS AFTER INSERTS, BEFORE BUSES · FX ON RETURNS"
          : "ALIGNED WAVS IN ONE ZIP · BUSES, UNGROUPED TRACKS AND SHARED FX, BEFORE MASTER"}),
        h("div.dlg-buttons",null,status,exportBtn)];
    });
  }
  const tailSeconds = P => Math.max(0,...P.rack.strips.map((s,i) => {
    if (!s.routes.some(r => r.target === "release")) return 0;
    const t=P.tracks[i]; return t.kind === "kit" ? 0 : 6*t[t.kind].ar+.04;
  }));
  App.Rack={model,cleanSplit,getMacro,macroLabel,setMacro,modulate,mixer,stems,renderStems,tailSeconds};
})();
