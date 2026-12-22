"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");

// A first visit in a fresh browser, as a walk through loading, offline and error states found it wanting: a song link
// opened its desk before the link's sounds had come; one sound that hung kept the band behind its dots for good; taps
// on a sound still on its way sounded all at once when it came; sounds that did not come for want of a connection asked
// for taps that could not help; and a script that did not come left both faces empty with nothing said.
async function firstVisits(browser,reference,errors,code){
  const base=new URL(reference.url());base.search="";base.hash="";
  const visit=async(address,setup,waitUntil="load")=>{
    const context=await browser.newContext({viewport:{width:1180,height:820}}),p=await context.newPage();
    p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(9000);
    if(setup)await setup(p);
    await p.goto(address,{waitUntil});
    return {context,p};
  };
  const shown=p=>p.evaluate(()=>!document.getElementById("kids-root").hidden && !!document.querySelector("#kids-root .kv-cell"));
  const holding=async(p,sounds)=>{
    const held=[];let open=false;
    // fallback, not continue: a request let go here goes on to whatever serves the page (a runner may route it).
    await p.route(sounds,r=>open?r.fallback():held.push(r));
    return async()=>{open=true;for(const r of held.splice(0))await r.fallback();};
  };
  const space=/audio\/kids\/(laser|ufo|robot|rocket|star|radar)\.flac/;
  // A song link of the space collection: its desk waits behind the dots until those sounds are in, then opens the song.
  {
    let release;
    const {context,p}=await visit(base.href+"#s"+code,async p=>{release=await holding(p,space);});
    try {
      await p.waitForFunction(()=>window.App?.Kids?.active);await p.waitForTimeout(1500);
      assert.deepEqual([await shown(p),await p.evaluate(()=>App.KidsWorld.loaded(7))],[false,false],"the link's desk waits for the link's sounds");
      await release();
      await p.waitForFunction(()=>!document.getElementById("kids-root").hidden && document.querySelector("#kids-root .kv-cell"),null,{timeout:20000});
      assert.equal(await p.evaluate(()=>App.KidsWorld.loaded(7)),true,"the desk of a link opens with the link's sounds in");
      await p.waitForFunction(()=>App.P.name==="VESMÍR");
    } finally {await context.close();}
  }
  // A cow that never comes: after ten seconds the desk is there all the same, the farm faded on its card. Five taps on
  // the cow's pad while it is on its way sound once at most when it comes, not as one loud pile.
  {
    let release;
    const {context,p}=await visit(base.href+"?kids",async p=>{release=await holding(p,/audio\/kids\/cow\.flac/);});
    try {
      await p.waitForFunction(()=>window.App?.Kids?.active);await p.waitForTimeout(3000);
      assert.equal(await shown(p),false,"a hung sound keeps the dots for a while");
      await p.waitForFunction(()=>!document.getElementById("kids-root").hidden && document.querySelector("#kids-root .kv-cell"),null,{timeout:15000});
      assert.equal(await p.locator('#kids-root [data-k="track"][data-index="4"]').evaluate(b=>b.classList.contains("arriving")),true,"the desk shows with the farm still on its way");
      const cow=p.locator("#kids-root .kv-row-pad").first();
      for(let i=0;i<5;i++){await cow.click();await p.waitForTimeout(90);}
      await release();
      const most=await p.evaluate(async()=>{
        const until=performance.now()+4000;let most=0;
        while(performance.now()<until){most=Math.max(most,App.E?.voices.length||0);await new Promise(r=>setTimeout(r,15));if(App.KidsWorld.loaded(0) && performance.now()>until-2500)break;}
        return most;
      });
      assert.ok(most<=1,"taps on a sound on its way never sound together: "+most+" voices");
    } finally {await context.close();}
  }
  // Offline: the sounds that did not come say that they come once connected, and they do when the device is back.
  {
    const {context,p}=await visit(base.href+"?kids",p=>p.route(/\/audio\/kids\//,r=>r.abort()));
    try {
      await p.waitForFunction(()=>!document.getElementById("kids-root").hidden && document.querySelector("#kids-root .kv-cell"),null,{timeout:15000});
      await p.waitForFunction(()=>App.KidsWorld.missing(0));
      await p.evaluate(()=>Object.defineProperty(navigator,"onLine",{configurable:true,get:()=>false}));
      await p.waitForTimeout(1300); // the word about the sounds at the start passes first
      await p.locator('#kids-root [data-k="track"][data-index="4"]').click();
      await p.waitForFunction(()=>document.querySelector(".kv-flash.visible")?.textContent==="Zvuky sady Farma se nenačetly: chybí internet. Přijdou, až se připojíš.");
      await p.unroute(/\/audio\/kids\//);
      await p.evaluate(()=>{delete navigator.onLine;window.dispatchEvent(new Event("online"));});
      await p.waitForFunction(()=>App.KidsWorld.groups.every((_,g)=>App.KidsWorld.loaded(g)),null,{timeout:20000});
    } finally {await context.close();}
  }
  // A script that did not come: the console's status line and the band's paper say so, in the face's own words.
  const before=errors.length;
  for(const [blocked,address] of [[/\/js\/main\.js/,base.href],[/\/js\/main\.js/,base.href+"?kids"],[/\/js\/kids-view\.js/,base.href+"?kids"]]){
    const {context,p}=await visit(address,p=>p.route(blocked,r=>r.abort()));
    try {
      await p.waitForLoadState("load");await p.waitForTimeout(400);
      const said=await p.evaluate(()=>[document.documentElement.classList.contains("unloaded"),getComputedStyle(document.querySelector("#st .st-m"),"::before").content,
        document.getElementById("kids-root").hidden?getComputedStyle(document.body,"::before").content:getComputedStyle(document.getElementById("kids-band"),"::before").content]);
      assert.deepEqual(said,[true,'"MUSICLAB DID NOT LOAD WHOLE · CHECK THE CONNECTION AND RELOAD THE PAGE"',
        address.includes("kids")?'"Kapela se nenačetla celá. Zkontroluj internet a otevři ji znovu."':"none"],"a script that did not come is said: "+blocked);
    } finally {await context.close();}
  }
  errors.splice(before); // the pages without their scripts fail as they must
  // While the console's scripts come, its status line says it is loading and its frame shows no slab of grid lines.
  {
    let release;
    const {context,p}=await visit(base.href,async p=>{release=await holding(p,/\/js\/main\.js/);},"commit");
    try {
      await p.waitForFunction(()=>document.querySelector("#st .st-m"));
      assert.deepEqual(await p.evaluate(()=>[getComputedStyle(document.querySelector("#st .st-m"),"::before").content,getComputedStyle(document.querySelector(".find-console")).display,
        getComputedStyle(document.getElementById("sg")).backgroundColor===getComputedStyle(document.getElementById("ed")).backgroundColor]),['"LOADING THE CONSOLE"',"none",true]);
      await release();
      await p.waitForFunction(()=>document.querySelector("#ed canvas"));
      assert.deepEqual(await p.evaluate(()=>[getComputedStyle(document.querySelector("#st .st-m"),"::before").content,getComputedStyle(document.querySelector(".find-console")).display]),["none","flex"]);
    } finally {await context.close();}
  }
}

module.exports=async function kidsWorld(reference){
  const browser=reference.context().browser(), context=await browser.newContext({viewport:{width:1280,height:720}});
  const page=await context.newPage(), errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  try {
    await page.goto(reference.url());
    await page.waitForFunction(()=>window.App?.KidsWorld && App.P);
    const initial=await page.evaluate(async()=>{
      const M=App.KidsMusic,W=App.KidsWorld,legacy=App.newProject();
      legacy.kidsBand={costumes:[1,2,0,0]};
      M.edit(legacy,2,0,1,3);
      legacy.tracks[5].clips[2].push({s:2,n:61,v:.5,p:1,l:3});
      const old=JSON.stringify(legacy.tracks[5]),melody=JSON.stringify(legacy.tracks[2]);
      M.prepare(legacy);
      const P=App.P=M.newProject(), ids=[...App.sampleIds(P)];
      const v1=M.newProject();v1.kidsBand.world=1;
      for(const ti of [3,4,5,7])v1.tracks[ti].kit.pads.length=8;
      Object.assign(v1.tracks[3].kit.pads[5],{name:"MY PAD",id:"myCustomRecording",src:1});
      const firstEight=JSON.stringify(v1.tracks[3].kit.pads);
      v1.tracks[3].clips[0].push({s:0,n:41,l:1,v:.5,p:1});
      M.prepare(v1);
      const migrated=v1.tracks[3].kit.pads.length===16 && firstEight===JSON.stringify(v1.tracks[3].kit.pads.slice(0,8)) &&
        v1.tracks[3].clips[0][0].n===41 && App.sampleIds(v1).has("myCustomRecording");
      const liveBefore=!!App.E;
      await W.ready(P);
      const samples=W.groups.flatMap((g,i)=>g.sounds.map((s,row)=>{
        const track=P.tracks[M.tracks[4+i]],pad=track.kit.pads[M.pitch(4+i,row)-36],audio=App.samples.get(pad.id);
        const x=audio.buffer.getChannelData(0);
        let sum=0,slope=0,peak=0,hash=2166136261;
        for(let j=0;j<x.length;j++){
          const v=x[j];sum+=v*v;peak=Math.max(peak,Math.abs(v));
          hash=Math.imul(hash^Math.round(v*32767),16777619);
          if(j)slope+=(v-x[j-1])**2;
        }
        return {id:s.id,sampleId:s.sampleId,pad:pad.id,rms:Math.sqrt(sum/x.length),peak,
          duration:audio.buffer.duration,hash:hash>>>0,bytes:audio.blob.size,
          brightness:Math.sqrt(slope/sum)*audio.buffer.sampleRate/(2*Math.PI)};
      }));
      return {migrated,liveBefore,liveAfter:!!App.E,selected:P.sel.t,blank:P.tracks.every(t=>t.clips.every(c=>!c.length)),
        tracks:M.tracks,ids,defaults:App.sampleIds(App.newProject()).size,
        old:old===JSON.stringify(legacy.tracks[5]),melody:melody===JSON.stringify(legacy.tracks[2]),
        oldKits:[3,4,7].every(i=>legacy.tracks[i].kind==="kit"),oldCostumes:M.costumes(legacy),samples};
    });
    assert.equal(initial.liveBefore,false);assert.equal(initial.liveAfter,false,"preparing the samples opens no live audio context");
    assert.equal(initial.defaults,0);assert.equal(initial.selected,3);assert.equal(initial.blank,true);
    assert.deepEqual(initial.tracks,[0,1,2,6,3,4,5,7,3,4,5,7]);assert.ok(initial.migrated);
    assert.equal(initial.old,true);assert.equal(initial.melody,true);assert.equal(initial.oldKits,true);
    assert.deepEqual(initial.oldCostumes,[1,2,0,0]);
    const sounds=("cow pig sheep rooster horse duck dog cat bird frog owl cricket doorbell clock keys glass kettle knock "+
      "train bike-bell horn rain siren thunder elephant monkey tiger parrot snake toucan burp fart hiccup sneeze raspberry giggle "+
      "squeak spring rattle whistle top musicbox laser ufo robot rocket star radar").split(" ");
    assert.deepEqual(initial.samples.map(s=>s.id),sounds);assert.equal(new Set(initial.ids).size,48);
    assert.equal(new Set(initial.samples.map(s=>s.hash)).size,48,"all forty-eight pads have distinct PCM");
    for(const s of initial.samples){
      assert.equal(s.pad,s.sampleId);assert.ok(s.rms>.01 && s.rms<.8 && s.peak>.1 && s.peak<=1,s.id+" usable level");
      assert.ok(s.duration>.08 && s.duration<4 && s.bytes>1000,s.id+" short playable one-shot");
    }
    const sample=id=>initial.samples.find(s=>s.id===id);
    // A jingling key and a bicycle bell put much more energy in the upper
    // harmonics than a bark, and the clock's short ticks have sharp transients.
    assert.ok(sample("keys").brightness>3*sample("dog").brightness);
    assert.ok(sample("bike-bell").brightness>3*sample("cow").brightness);
    assert.ok(sample("clock").peak/sample("clock").rms>8);
    // A real click unlocks the live engine; the first manual hit on each strip
    // reaches its audio meter. Each logical family measures only its own audio.
    await page.getByRole("button",{name:"Play pattern or song",exact:true}).click();
    await page.getByRole("button",{name:"Stop playback",exact:true}).click();
    for(let part=4;part<12;part++){
      // Struck again until the meter is caught: a busy machine draws too seldom to see every short sound.
      for(let tries=0;;tries++){
        await page.evaluate(part=>App.KidsMusic.audition(part,0),part);
        if(await page.waitForFunction(part=>App.KidsMusic.levels()[part]>.006,part,{timeout:4000}).then(()=>true,()=>false))break;
        assert.ok(tries<5,"the meter of part "+part+" moves");
      }
      if(part<8) assert.equal(await page.evaluate(i=>App.KidsMusic.levels()[i+4],part),0,"idle partner meter");
    }
    const summary=await page.evaluate(async()=>{
      const P=App.P,M=App.KidsMusic,parts=[4,5,6,7,8,9,10,11], strips=[3,4,5,7];
      for(const part of parts){
        for(let row=0;row<M.rows;row++)M.edit(P,part,0,row,row);
      }
      const notes=parts.map(part=>P.tracks[M.tracks[part]].clips[0].filter(n=>M.owns(part,n.n)).map(n=>[n.s,n.n]));
      const unchanged=JSON.stringify(P.tracks[M.tracks[5]].clips[0]);
      M.edit(P,8,1,5,0);M.edit(P,8,1,4,0);
      M.variation(P,4,1);M.clear(P,4,1);M.clearRow(P,8,1,4);
      const independent=P.tracks[3].clips[1].length===1 && P.tracks[3].clips[1][0].n===51;
      M.clear(P,8,1);
      M.edit(P,7,3,2,0,true);M.edit(P,7,3,2,0,true);
      const double=P.tracks[7].clips[3][0].r;
      const {full,cut}=await App.Seq.renderSong({project:P,stems:strips.map(index=>({type:"track",index,point:"post"}))});
      const mixes=strips.map((_,i)=>{
        const x=full.getChannelData(i*2);let peak=0,sum=0;
        for(let t=cut;t<x.length;t++){sum+=x[t]*x[t];peak=Math.max(peak,Math.abs(x[t]));}
        return {peak,rms:Math.sqrt(sum/(x.length-cut))};
      });
      const bytes=await App.Seq.midi().arrayBuffer(), restored=App.MidiImport.read(bytes,"band.mid").project;
      const midi=restored.tracks.filter(t=>t.kind==="kit"&&t.clips[0].length).map(t=>[t.kit.pads.length,...new Set(t.clips[0].map(n=>n.n).sort((a,b)=>a-b))]);
      // Without our private track hint ordinary GM shakers and toms keep the
      // mappings used when importing percussion from other sequencers.
      const genericBytes=new Uint8Array(bytes.slice(0)),marker=new TextEncoder().encode("MusicLab Kit 16");
      for(let i=0;i<=genericBytes.length-marker.length;i++){
        if(genericBytes[i]===marker[0] && marker.every((v,k)=>genericBytes[i+k]===v))genericBytes[i]=88;
      }
      const generic=App.MidiImport.read(genericBytes.buffer,"other.mid").project.tracks.filter(t=>t.clips[0].length)
        .every(t=>t.kit.pads.length===8 && t.clips[0].every(n=>n.n<=43) && t.clips[0].some(n=>n.n===41));
      const master=await App.Seq.renderSong({project:P}),x=master.full.getChannelData(0);
      let peak=0,sum=0;for(let i=master.cut;i<x.length;i++){peak=Math.max(peak,Math.abs(x[i]));sum+=x[i]*x[i];}
      const rms=Math.sqrt(sum/(x.length-master.cut));
      // Exercise the regular incremental writer and reader, including a conflicting
      // inbound sample ID. The original cows and the newly imported audio coexist.
      const threshold=App.ProjectFiles.streamFrom;App.ProjectFiles.streamFrom=1;
      try {
        const {blob,count}=await App.ProjectFiles.blob(P),{raw,entries}=await App.ProjectFiles.read(blob);
        const saved=App.sanitize(raw),stored=await App.ProjectFiles.importSamples(saved,entries);
        const original=saved.tracks[3].kit.pads[10].id;
        const pig=entries.find(e=>e.id===saved.tracks[3].kit.pads[1].id);
        const changed=entries.map(e=>e.id===original?{...pig,id:original}:e);
        const different=App.sanitize(saved),remapped=await App.ProjectFiles.importSamples(different,changed);
        const reference=different.tracks[3].kit.pads[10].id;
        // A project from when these sounds were WAV files carries the same recording in other bytes: its pads keep theirs.
        const older=App.sanitize(saved),bank=[...App.sampleIds(older)],kept=App.samples.size;
        const waves=await Promise.all(bank.map(async id=>{
          const bytes=new Uint8Array(await App.wav(App.samples.get(id).buffer,0).arrayBuffer());let text="";
          for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
          return {id,name:"Older",type:"audio/wav",data:btoa(text)};
        }));
        await App.ProjectFiles.importSamples(older,waves);
        const wavs=JSON.stringify([...App.sampleIds(older)])===JSON.stringify(bank) && App.samples.size===kept;
        return {wavs,notes,midi,generic,independent,kept:unchanged===JSON.stringify(P.tracks[M.tracks[5]].clips[0]),double,mixes,peak,rms,
          count,stored,remapped,conflict:reference!==original && !!App.samples.get(reference),same:[...App.sampleIds(saved)].every(id=>App.sampleIds(P).has(id))};
      } finally {App.ProjectFiles.streamFrom=threshold;}
    });
    assert.ok(summary.kept);assert.equal(summary.double,2);
    assert.ok(summary.independent);assert.ok(summary.generic);
    for(const [i,notes] of summary.notes.entries())assert.deepEqual(notes,(i<4?[36,37,38,39,44,45]:[46,47,48,49,50,51]).map((n,r)=>[r*2,n]));
    assert.equal(summary.midi.length,4);
    for(const kit of summary.midi)assert.deepEqual(kit,[16,36,37,38,39,44,45,46,47,48,49,50,51]);
    for(const m of summary.mixes)assert.ok(m.peak>.012 && m.rms>.001 && Number.isFinite(m.rms),JSON.stringify(m));
    assert.ok(summary.rms>.001 && summary.peak>.015 && summary.peak<1,JSON.stringify(summary));
    assert.equal(summary.count,48);assert.ok(summary.stored && summary.remapped && summary.same && summary.conflict);
    assert.ok(summary.wavs,"the band's sounds from a project saved with WAV files are the ones this version has");

    const file=async(p,name)=>{await p.getByRole("button",{name:"File",exact:true}).click();await p.getByRole("menuitem",{name}).click();};
    const [exported]=await Promise.all([page.waitForEvent("download"),file(page,/Save project/i)]);
    const copy=await fs.readFile(await exported.path()), fresh=await browser.newContext();
    try {
      const receiver=await fresh.newPage();receiver.on("pageerror",e=>errors.push(e.message));
      // A recipient with neither a sample database nor the installed library
      // can open the exported project using its embedded audio.
      await receiver.route("**/audio/kids/*.flac",route=>route.abort());
      await receiver.goto(reference.url());
      const [picker]=await Promise.all([receiver.waitForEvent("filechooser"),file(receiver,/Open project/i)]);
      await picker.setFiles({name:"Band.musiclab.json",mimeType:"application/json",buffer:copy});
      await receiver.locator("dialog[open] .confirm-action").click();
      await receiver.waitForFunction(()=>App.P.name==="POCKET BAND" && [...App.sampleIds(App.P)].every(id=>App.samples.has(id)));
      const imported=await receiver.evaluate(()=>App.KidsMusic.tracks.slice(4).map((ti,i)=>App.P.tracks[ti].clips[0].filter(n=>App.KidsMusic.owns(i+4,n.n)).map(n=>[n.s,n.n])));
      assert.deepEqual(imported,summary.notes);
    } finally {await fresh.close();}
    // A separate load sees only the disk cache, including after the local
    // file goes away. No installed sound depends on a microphone or remote URL.
    await page.route("**/audio/kids/*.flac",route=>route.abort());
    const local=await page.evaluate(async()=>{
      const P=App.P,M=App.KidsMusic;App.samples.clear();
      const n=await App.restoreSamples(P);
      const S=App.KidsStore;S.enter(M.newProject);M.edit(App.P,4,0,0,0);S.save(2);S.leave();
      return n;
    });
    assert.equal(local,48);
    await page.reload();await page.waitForFunction(()=>window.App?.whole);
    const shelf=await page.evaluate(async()=>{
      const P=App.KidsStore.read(2);await App.KidsWorld.ready(P);
      const id=P.tracks[3].kit.pads[0].id;
      return {note:P.tracks[3].clips[0][0].n,bytes:(await App.sampleBlob(id)).size,count:[...App.sampleIds(P)].filter(v=>App.samples.has(v)).length};
    });
    assert.equal(shelf.count,48);assert.equal(shelf.note,36);assert.ok(shelf.bytes>1000);
    const view=await page.evaluate(()=>{
      const M=App.KidsMusic,S=App.KidsStore;S.enter(M.newProject);
      M.select(App.P,4);M.edit(App.P,4,0,2,2);App.commit();
      M.select(App.P,8);App.commit();
      M.edit(App.P,8,0,5,7);App.commit();
      App.undo();
      const first=M.part(App.P)===8 && !M.grid(App.P,8,0)[5][7] && M.grid(App.P,4,0)[2][2];
      App.undo();
      const second=M.part(App.P)===8 && !M.grid(App.P,4,0)[2][2];
      App.redo();App.redo();
      const restored=M.part(App.sanitize(App.P))===8 && M.grid(App.P,8,0)[5][7];
      S.leave();
      return !!(first && second && restored);
    });
    assert.ok(view,"selection of a paired source survives undo without adding a checkpoint");
    assert.deepEqual(errors,[]);
    await firstVisits(browser,reference,errors,await page.evaluate(()=>{
      const M=App.KidsMusic,P=M.newProject();M.edit(P,11,0,0,0);M.edit(P,11,0,2,4);P.name="VESMÍR";return App.KidsLink.encode(P);
    }));
    assert.deepEqual(errors,[]);
    console.log("Sound library · 48 distinct one-shots, 8 independently editable sample banks, 16-pad MIDI, streaming project/ID collision, offline shelf, first visits (a link's sounds, a hung sound, late taps, offline, scripts that did not come) · peak "+
      summary.peak.toFixed(4)+" RMS "+summary.rms.toFixed(4));
  } finally {await context.close();}
};
