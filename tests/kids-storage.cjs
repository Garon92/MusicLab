"use strict";

const assert = require("node:assert/strict");
const held = require("./held.cjs");

module.exports = async function kidsStorage(reference) {
  const context = await reference.context().browser().newContext({viewport:{width:1100,height:620}});
  const errors = [];
  const url = new URL(reference.url()); url.search = "";
  const open = async () => {
    const page = await context.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(url.href);
    await page.waitForFunction(() => window.App?.P && App.KidsStore);
    return page;
  };
  try {
    const page = await open();
    const result = await page.evaluate(async () => {
      const S = App.KidsStore, P = App.P;
      P.name = "DESK TAKE"; App.commit(); P.bpm = 165; App.commit();
      const adult = localStorage.getItem("musiclab.v3");
      const factory = () => {
        const song = App.newProject(); song.name = "BAND"; return song;
      };
      const tone = new AudioBuffer({length:4800,sampleRate:48000,numberOfChannels:1});
      for (let i=0;i<tone.length;i++) tone.getChannelData(0)[i] = .25*Math.sin(i*2*Math.PI*200/48000);
      S.enter(factory);
      function check(condition, message) {
        if (!condition) throw Error(message);
      }
      check(!S.canUndo() && !S.canRedo() && !App.P.tracks.some(t => t.clips.some(clip=>clip.length)),
        "Fresh band history starts empty");
      App.P.tracks[6].smp.id = await App.storeBuffer("BAND VOICE",tone);
      App.P.tracks[6].clips[0].push({s:2,n:60,l:2,v:.8,p:1});
      App.commit();
      const voice = App.P.tracks[6].smp.id;
      check(S.save(0), "Save the recorded band");
      const firstSave = JSON.stringify(S.read(0));
      // Follow the child's sequence: keep the recording, undo the note, save a second copy, and redo.
      check(S.undo() && !App.P.tracks[6].smp.id && !App.P.tracks[6].clips[0].length && !S.canUndo(),
        "Undo immediately after Save undoes the recording edit");
      // Each step belongs to the song it was made in: the step before the first save is the unsaved draft again.
      check(S.slot===-1 && JSON.stringify(S.read(0))===firstSave, "Undo past the first save opens the unsaved draft, and the saved take stays intact");
      check(S.save(2) && S.canRedo() && !S.canUndo(), "Saving an undone draft in another slot keeps its forward history");
      check(S.redo() && !S.canRedo() && App.P.tracks[6].smp.id===voice && App.P.tracks[6].clips[0].length===1 && S.slot===0,
        "Redo recovers the recording, the song of the first place");
      check(!S.read(2).tracks[6].smp.id && JSON.stringify(S.read(0))===firstSave, "Redo leaves both saved copies intact");
      check(S.remove(2,S.slots()[2]) && S.slot===0 && S.save(0), "The empty copy goes, and the recording stays the song of its first place");

      App.P.bpm = 121; App.commit();
      check(S.read(0).bpm===120 && S.save(0) && S.read(0).bpm===121, "Overwriting updates the shelf only on Save");
      check(S.undo() && App.P.bpm===120 && S.read(0).bpm===121 && S.canRedo(),
        "Undo after an overwrite preserves the new snapshot");
      check(S.save(0) && S.canRedo() && S.redo() && App.P.bpm===121 && S.read(0).bpm===120,
        "Updating an existing slot while undone keeps forward edits");
      check(S.undo() && App.P.bpm===120 && JSON.stringify(S.read(0))===firstSave,
        "Both copies of the first recording are unchanged");

      S.fresh(factory); App.P.name = "OTHER BAND"; App.commit(); S.save(1);
      check(S.load(0) && App.P.tracks[6].smp.id===voice && S.slot===0, "Load the saved recording");
      check(S.undo() && App.P.name==="OTHER BAND" && S.slot===1, "Undo load recovers the previous draft and its slot");
      check(S.redo() && App.P.tracks[6].smp.id===voice && S.slot===0 && S.undo(),
        "Redo load recovers the selected recording and its slot");

      App.P.bpm=133;App.commit();
      check(S.remove(0,S.slots()[0]) && !S.read(0) && S.lastRemoval===0, "Delete a saved song explicitly");
      check(S.undo() && App.P.bpm===120 && !S.read(0) && S.lastRemoval===0,
        "Undo changes the draft while the deleted song stays off the shelf");
      check(S.restoreRemoval() && JSON.stringify(S.read(0))===firstSave && S.canRedo(),
        "Shelf recovery restores the recording without touching forward edits");
      check(S.redo() && App.P.bpm===133 && S.slot===1, "Return to the latest draft");
      check(S.remove(1) && S.slot===-1 && App.P.name==="OTHER BAND" && S.remove(0),
        "Deleting the active save detaches its draft");
      check(S.lastRemoval===0 && S.restoreRemoval() && S.lastRemoval===1 && S.restoreRemoval() && S.slot===1,
        "Restore successive deletions and reattach the open song");

      // Open the old unversioned save twice. Each visit remembers this shelf destination.
      const legacyKey="musiclab.kids.v1.slot.7", legacySong=JSON.stringify({...App.P,name:"LEGACY SONG"});
      localStorage.setItem(legacyKey,legacySong);
      check(S.load(7), "Visit an unversioned song"); App.P.bpm=145;App.commit();
      check(S.load(7) && App.P.bpm===133 && S.slot===7, "Second visit opens the saved version");
      const beforeDraft=localStorage.getItem("musiclab.kids.v1.draft"), beforeRemoval=S.lastRemoval;
      const originalSet=Storage.prototype.setItem;
      for(const blocked of ["musiclab.kids.v1.draft",legacyKey,"musiclab.kids.v1.undo.7."]){
        let failed=false;
        Storage.prototype.setItem=function(key,value){
          if(key.startsWith(blocked)){failed=true;throw new DOMException("Full","QuotaExceededError");}
          return originalSet.call(this,key,value);
        };
        try {check(!S.remove(7) && failed,"Failed legacy deletion at "+blocked);}
        finally {Storage.prototype.setItem=originalSet;}
        check(localStorage.getItem(legacyKey)===legacySong && localStorage.getItem("musiclab.kids.v1.draft")===beforeDraft,
          "Failed deletion preserves the exact legacy song and persisted draft");
        check(S.slot===7 && S.read(7)?.name==="LEGACY SONG" && S.lastRemoval===beforeRemoval,
          "Failed deletion keeps the old song selected and adds no shelf recovery");
        check(!Object.keys(localStorage).some(key=>key.startsWith("musiclab.kids.v1.undo.7.")),
          "A failed migration leaves no pending deletion marker");
      }
      check(S.remove(7) && !S.read(7) && S.slot===-1 && S.restoreRemoval(7) && S.slot===7,
        "Successful legacy deletion and restoration reattach the active draft");
      check(S.undo() && App.P.bpm===145 && S.slot===7 && S.redo() && App.P.bpm===133 && S.slot===7,
        "Both older visits stay attached to the restored legacy song");
      check(S.remove(7) && S.undo() && S.slot===-1 && S.undo() && S.slot===-1 && S.undo() && S.slot===1 && App.P.name==="OTHER BAND",
        "Both legacy visits detach after deletion and the other song keeps its own slot");
      // The previous build could keep a visible replacement under the version's undo key.
      const version = "older-save";
      localStorage.setItem("musiclab.kids.v1.slot.3", JSON.stringify({_bandShelfVersion:version, ...App.P}));
      localStorage.setItem("musiclab.kids.v1.undo.3."+version, JSON.stringify({...App.P,name:"VISIBLE OLD TAKE"}));
      check(S.read(3).name==="VISIBLE OLD TAKE" && S.remove(3) && S.restoreRemoval() && S.read(3).name==="VISIBLE OLD TAKE" && S.remove(3),
        "A legacy shelf override keeps the song the child saw");
      const stale=S.slots()[1];
      check(S.save(1) && !S.remove(1,stale) && !S.save(1,stale) && S.read(1).bpm===133,
        "An old cover cannot remove or overwrite the newer save");
      check(S.fresh(factory) && S.slot===-1 && S.undo() && App.P.name==="OTHER BAND" && S.slot===1 && S.redo() && S.slot===-1,
        "New song and its slot can be undone and redone");
      App.P.bpm=140;App.commit();S.undo();
      check(S.canRedo() && S.save(6), "Saving keeps the way forward");
      App.P.bpm=141;App.commit();
      check(!S.canRedo() && S.read(6).bpm===120 && S.remove(6),
        "A new musical edit branches the draft but leaves its saved snapshot alone");
      const orphan = await App.storeBuffer("UNREFERENCED",tone);
      check(S.slots().filter(Boolean).length===2 && S.slots()[0].motif[1]===1 && !S.read(2),
        "Shelf and draft contain the intended songs");
      // Either write can hit quota. The offered song, selected slot and
      // persisted draft must all survive the failed replacement.
      const set=Storage.prototype.setItem;
      let atomic=true;
      for(const blocked of ["musiclab.kids.v1.draft","musiclab.kids.v1.slot.1"]){
        const draft=localStorage.getItem("musiclab.kids.v1.draft");
        Storage.prototype.setItem=function(key,value){
          if(key===blocked)throw new DOMException("Full","QuotaExceededError");
          return set.call(this,key,value);
        };
        try { atomic=atomic && !S.save(1) && S.read(1).name==="OTHER BAND" && S.slot===-1 &&
          localStorage.getItem("musiclab.kids.v1.draft")===draft; }
        finally { Storage.prototype.setItem=set; }
      }
      App.flush();
      const cleanPaper = localStorage.getItem("musiclab.v3") === adult;
      const oneEdit = S.canUndo();
      S.leave();
      const consoleCopy = App.P === P && P.name === "DESK TAKE" && P.bpm === 165;
      const consoleUndo = App.undo() && App.P.name === "DESK TAKE" && App.P.bpm === 120;
      App.redo();
      S.enter(factory);
      const resume = S.canUndo() === oneEdit && App.P.name === "BAND" && S.slot === -1;
      S.leave();
      return {voice,orphan,atomic,cleanPaper,consoleCopy,consoleUndo,resume};
    });
    for(const flag of ["atomic","cleanPaper","consoleCopy","consoleUndo","resume"])assert.equal(result[flag],true,flag);
    await page.close();

    const reload = await open();
    // Wait for the real startup sweep to prove our unselected shelf voice was
    // retained by reachability, independently of decoded buffers in the old tab.
    await reload.waitForFunction(async id => !(await App.sampleBlob(id)),result.orphan);
    const durable = await reload.evaluate(async voice => {
      const S = App.KidsStore, song = S.read(0), adult = App.P;
      await App.restoreSamples(song);
      const decoded = App.samples.get(voice)?.buffer, count = decoded?.length || 0;
      const peak = decoded?.getChannelData(0).reduce((prev,v)=>Math.max(prev,Math.abs(v)),0) || 0;
      const threshold=App.ProjectFiles.streamFrom;App.ProjectFiles.streamFrom=1;
      try {
        const childFile=await App.ProjectFiles.blob(song), child=await App.ProjectFiles.read(childFile.blob);
        const adultFile=await App.ProjectFiles.blob(adult);
        return {peak,count,sample:child.raw.tracks[6].smp.id,entry:child.entries[0].id,childCount:childFile.count,adultCount:adultFile.count,refs:+localStorage.getItem("musiclab.v3.refs"),adult:adult.name};
      } finally {App.ProjectFiles.streamFrom=threshold;}
    },result.voice);
    assert.ok(durable.count>=4000 && durable.peak>.22);
    assert.equal(durable.sample,result.voice);assert.equal(durable.entry,result.voice);
    assert.equal(durable.childCount,1);assert.equal(durable.adultCount,0);
    assert.ok(durable.refs>=3);assert.equal(durable.adult,"DESK TAKE");
    assert.equal(await reload.evaluate(()=>localStorage.getItem("musiclab.kids.v1.slot.7")),null,"The exclusive startup sweep released the deleted shelf space");

    const staleDeletion=await reload.evaluate(()=>{
      const S=App.KidsStore;S.enter(App.newProject);
      if(!S.load(0)||!S.save(4)||!S.remove(4))throw Error("Cannot seed the shared deletion");
      const keys=Object.keys(localStorage).filter(key=>key==="musiclab.kids.v1.slot.4" || key.startsWith("musiclab.kids.v1.undo.4."));
      return Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)]));
    });
    const sibling=await open();
    const secondSaved=await sibling.evaluate(()=>{
      App.P.name="DESK IN ANOTHER TAB";App.commit();
      const S=App.KidsStore;S.enter(App.newProject);
      return S.load(1) && S.save(4) && S.read(4).name==="OTHER BAND";
    });
    assert.ok(secondSaved,"The second tab completed its save");
    // A lagging WebKit storage snapshot can still show a deleted version after
    // the other tab saves here. A restore may act only on the deleted version.
    await reload.evaluate(snapshot=>{
      const get=Storage.prototype.getItem;
      Storage.prototype.getItem=function(key){
        if(key==="musiclab.kids.v1.slot.4" || key.startsWith("musiclab.kids.v1.undo.4."))return snapshot[key]??null;
        return get.call(this,key);
      };
      try {App.KidsStore.restoreRemoval();} finally {Storage.prototype.getItem=get;}
    },staleDeletion);
    await reload.waitForFunction(()=>App.KidsStore.read(4)?.name==="OTHER BAND");
    assert.equal(await sibling.evaluate(()=>App.KidsStore.read(4)?.name),"OTHER BAND","A stale restore did not replace the other tab's save");
    assert.ok(await reload.evaluate(()=>App.KidsStore.save(5)));
    await sibling.waitForFunction(()=>App.KidsStore.read(5)?.name==="BAND");
    assert.ok(await reload.evaluate(()=>{
      const S=App.KidsStore;
      App.P.bpm=150;App.commit();
      window.coverBeforeDelete=S.slots()[5];
      return S.remove(5,window.coverBeforeDelete);
    }));
    await sibling.waitForFunction(()=>!App.KidsStore.read(5));
    assert.ok(await sibling.evaluate(()=>App.KidsStore.save(5)));
    await reload.waitForFunction(()=>App.KidsStore.read(5)?.name==="OTHER BAND");
    const concurrent=await reload.evaluate(()=>{
      const S=App.KidsStore,version=localStorage.getItem("musiclab.kids.v1.slot.5");
      const protectedShelf=!S.remove(5,window.coverBeforeDelete) && !S.save(5,window.coverBeforeDelete) && !S.restoreRemoval();
      const draftHistory=S.undo() && App.P.bpm===120 && S.redo() && App.P.bpm===150;
      const unchanged=localStorage.getItem("musiclab.kids.v1.slot.5")===version && S.read(5)?.name==="OTHER BAND";
      S.leave();App.flush();
      return {protectedShelf,draftHistory,unchanged,desk:App.P.name};
    });
    assert.deepEqual(concurrent,{protectedShelf:true,draftHistory:true,unchanged:true,desk:"DESK TAKE"});
    await reload.waitForFunction(()=>App.stored().name==="DESK IN ANOTHER TAB");
    assert.equal(await sibling.evaluate(()=>App.stored().name),"DESK IN ANOTHER TAB");
    const capacity=await sibling.evaluate(()=>{
      const S=App.KidsStore;
      for(let i=0;i<8;i++)if(!S.read(i)){App.P.name="SLOT "+i;App.commit();if(!S.save(i))return false;}
      for(let i=0;i<12;i++){
        const name="TAKE "+i;
        App.P.name=name; App.commit();
        if(!S.save(6) || !S.undo() || S.read(6).name!==name)return false;
      }
      const masks=Object.keys(localStorage).filter(k=>k.startsWith("musiclab.kids.v1.undo.6."));
      return masks.length<=1 && S.slots().length===8 && S.slots().every(Boolean) && !S.save(8) && !S.read(-1) && S.read(0).name==="BAND";
    });
    assert.ok(capacity,"Eight identifiable songs coexist without reusing an occupied slot");
    const covers=await sibling.evaluate(()=>{
      const S=App.KidsStore,M=App.KidsMusic;
      S.fresh(M.newProject);
      M.edit(App.P,4,0,0,0);M.edit(App.P,4,0,0,2);M.edit(App.P,7,1,0,1);App.commit();S.save(6);
      const duet=S.slots()[6].sounds;
      const farm=App.P.tracks[M.tracks[4]].kit.pads;
      farm[0].id=farm[1].id;App.commit();S.save(7);
      const swapped=S.slots()[7].sounds;
      S.fresh(M.newProject);M.edit(App.P,1,2,1,5);M.costume(App.P,1,2);App.commit();S.save(7);
      return {duet,swapped,bass:S.slots()[7].sounds,costume:S.slots()[7].costumes[1]};
    });
    assert.deepEqual(covers,{duet:["cow","train"],swapped:["pig","train"],bass:[1],costume:2});
    const futureVoice=await sibling.evaluate(async()=>{
      // A newer build can keep this sample somewhere this version cannot read.
      localStorage.setItem("musiclab.v3.refs","999");
      return App.storeBuffer("FUTURE PROJECT",new AudioBuffer({length:1000,sampleRate:48000,numberOfChannels:1}));
    });
    await reload.close();await sibling.close();
    const older=await open();
    await older.waitForFunction(async()=> (await navigator.locks.query()).held.some(l=>l.name==="musiclab.tabs" && l.mode==="shared"));
    assert.ok(await older.evaluate(async id=>!!(await App.sampleBlob(id)),futureVoice),"An older build swept a newer build's recording");
    await older.locator("#kids-entry").click();
    const kids=older.locator("#kids-root"),songs=kids.locator('[data-k="shelf"]');
    await songs.click();
    const sheet=kids.getByRole("region",{name:"Moje písničky",exact:true});
    assert.equal(await sheet.locator('[data-k="slot"]').count(),8);
    assert.equal(await sheet.locator('[data-k="removeSlot"]').count(),8);
    const badTargets=await sheet.locator("button").evaluateAll(buttons=>buttons.filter(button=>{
      const r=button.getBoundingClientRect();
      const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return r.width<63.95 || r.height<63.95 || !button.contains(hit);
    }).map(button=>button.getAttribute("aria-label")));
    assert.deepEqual(badTargets,[],"All eight songs and their individual actions fit the smallest desktop");
    assert.ok(await sheet.getByRole("button",{name:"Otevřít: Písnička 7 · Kráva a vlak",exact:true}).isVisible());
    assert.equal(await sheet.locator('[data-k="slot"][data-index="6"] .kv-cover-pictures svg').count(),2);
    assert.ok(await sheet.getByRole("button",{name:"Otevřít: Písnička 8 · Basa",exact:true}).isVisible());
    // A tap only shakes Smazat; the song goes away on a hold.
    const trash=sheet.getByRole("button",{name:"Smazat: Písnička 1 · BAND · podržet",exact:true});
    await trash.click();
    assert.equal(await older.evaluate(()=>App.KidsStore.read(0)?.name),"BAND","a tap on Smazat deletes nothing");
    const bin=await trash.boundingBox();
    await older.mouse.move(bin.x+bin.width/2,bin.y+bin.height/2);await older.mouse.down();
    await older.waitForFunction(()=>App.KidsStore.read(0)===null);await older.mouse.up();
    assert.equal(await sheet.locator(":focus").getAttribute("data-k"),"restoreSlot");
    await older.keyboard.press("Enter");
    assert.equal(await older.evaluate(()=>App.KidsStore.read(0).name),"BAND");
    assert.equal(await sheet.locator('[role="status"]').textContent(),"Písnička je zpátky.");
    assert.equal(await sheet.locator(":focus").getAttribute("data-index"),"0");
    await sheet.getByRole("button",{name:"Nová písnička",exact:true}).click();
    await songs.click();
    await sheet.getByRole("button",{name:"Uložit písničku",exact:true}).click();
    const replace=kids.getByRole("region",{name:"Vyber písničku k přepsání",exact:true});
    await replace.locator('[data-k="slot"][data-index="0"]').click();
    assert.equal(await older.evaluate(()=>App.KidsStore.read(0).name),"BAND");
    const over=replace.getByRole("button",{name:"Přepsat písničku 1 · podržet",exact:true});
    await over.click(); // writing over a song is a hold: a tap only shakes the button
    assert.equal(await older.evaluate(()=>App.KidsStore.read(0).name),"BAND");
    {const b=await over.boundingBox(),pg=over.page();await pg.mouse.move(b.x+b.width/2,b.y+b.height/2);await pg.mouse.down();await held(pg);await pg.mouse.up();}
    await older.waitForFunction(()=>App.KidsStore.read(0).name==="POCKET BAND");
    assert.equal(await older.evaluate(()=>App.KidsStore.read(0).name),"POCKET BAND");
    assert.deepEqual(await older.evaluate(()=>App.KidsStore.slots()[0].sounds),[]);
    assert.deepEqual(errors,[]);

    // A browser that keeps nothing (site data turned off, some private windows) or has no room left: the band says so
    // once when its desk shows, not "Akce se nepovedla" on every tap; the shelf says what to do instead; and a voice
    // that cannot be kept says why. Every tap still plays.
    const refusing={
      blocked:()=>Object.defineProperty(window,"localStorage",{configurable:true,get(){throw new DOMException("The operation is insecure.","SecurityError");}}),
      full:()=>{Storage.prototype.setItem=function(){throw new DOMException("The quota has been exceeded.","QuotaExceededError");};},
    };
    for(const [why,init] of Object.entries(refusing)){
      const refused=await reference.context().browser().newContext({viewport:{width:1180,height:820}});
      try {
        await refused.addInitScript(init);
        const p=await refused.newPage();p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(9000);
        const said=[];await p.exposeFunction("bandSaid",text=>said.push(text));
        await p.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{
          const watch=()=>{const f=document.querySelector(".kv-flash");if(!f)return setTimeout(watch,20);let last="";
            new MutationObserver(()=>{const now=f.classList.contains("visible")?f.textContent:"";if(now && now!==last)bandSaid(now);last=now;}).observe(f,{attributes:true,childList:true,subtree:true});};
          watch();
        }));
        const at=new URL(url.href);at.search="?kids";
        await p.goto(at.href);
        await p.waitForFunction(()=>App.Kids.active && document.querySelector("#kids-root .kv-cell"));
        const word=why==="full"?"Písničky se neuloží: v prohlížeči je plno":"Písničky se neuloží: prohlížeč to nedovolí";
        await p.waitForFunction(word=>document.querySelector(".kv-flash.visible")?.textContent===word,word);
        for(let c=0;c<4;c++){await p.locator("#kids-root .kv-cell").nth(c).click();await p.waitForTimeout(120);}
        assert.equal(await p.evaluate(()=>App.KidsMusic.grid(App.P,App.KidsMusic.part(App.P),0).flat().filter(Boolean).length),4,"every tap still writes its beat");
        await p.locator('#kids-root [data-k="shelf"]').click();
        await p.locator('#kids-root [data-k="save"]').click();
        await p.waitForFunction(()=>/Stáhni si písničku, nebo ji pošli odkazem\./.test(document.querySelector('#kids-root [role="status"]')?.textContent||""));
        assert.equal(await p.locator('#kids-root [role="status"]').first().textContent(),(why==="full"?"V prohlížeči je plno. ":"Prohlížeč nedovolí písničky uložit. ")+"Stáhni si písničku, nebo ji pošli odkazem.");
        assert.deepEqual(said.filter(t=>t!==word),[],"nothing else was said: "+JSON.stringify(said));
        // A recorded voice the browser cannot keep is not used, and the band says why.
        await p.evaluate(why=>{
          App.storeBuffer=async()=>{throw new DOMException("no",why==="full"?"QuotaExceededError":"InvalidStateError");};
          const devices=navigator.mediaDevices;window.refusedVoice={devices};
          Object.defineProperty(devices,"getUserMedia",{configurable:true,value:async()=>{
            const ctx=App.E.ctx,osc=ctx.createOscillator(),gain=ctx.createGain(),out=ctx.createMediaStreamDestination();
            osc.frequency.value=307;gain.gain.value=.28;osc.connect(gain).connect(out);osc.start();refusedVoice.osc=osc;return out.stream;
          }});
        },why);
        await p.keyboard.press("Escape");await p.waitForTimeout(1300);
        await p.locator('#kids-root [data-k="mic"]').click();
        await p.waitForFunction(()=>App.KidsMusic.recording()==="recording" && App.KidsMusic.micLevel()>.1);
        await p.waitForTimeout(400);
        await p.locator('#kids-root [data-k="mic"]').click();
        await p.waitForFunction(text=>document.querySelector(".kv-flash.visible")?.textContent===text,why==="full"?"Hlas se neuloží: v prohlížeči je plno":"Hlas se neuloží: prohlížeč to nedovolí");
        await p.evaluate(()=>refusedVoice.osc.stop());
      } finally {await refused.close();}
    }
    assert.deepEqual(errors,[]);
    // The family's way from one screen to the next: Zpět over another song says which song is open, a backup says what it
    // leaves out, a reload just after a note keeps Zpět, and a restored backup shows the covers it names.
    {
      const story = await reference.context().browser().newContext({viewport:{width:1100,height:620},acceptDownloads:true});
      try {
        const band = new URL(reference.url()); band.search = "?kids";
        const visit = async () => { const q = await story.browser().newPage({viewport:{width:1100,height:620},acceptDownloads:true}); q.on("pageerror", e => errors.push("story: " + e.message));
          await q.goto(band.href); await q.waitForFunction(() => App.Kids?.active && document.querySelector("#kids-root .kv-cell")); return q; };
        const p = await story.newPage(); p.on("pageerror", e => errors.push("story: " + e.message));
        await p.goto(band.href); await p.waitForFunction(() => App.Kids?.active && document.querySelector("#kids-root .kv-cell"));
        const key = (q, k, more = "") => q.locator('#kids-root [data-k="' + k + '"]' + more).filter({visible:true});
        const told = (q, text) => q.waitForFunction(t => document.querySelector(".kv-flash.visible")?.textContent === t, text, {timeout:5000});
        await p.evaluate(() => { const d = App.Kids.dispatch; d("track", 0); d("stamp", 0, 0); d("rename", "Kravička"); d("save"); d("new"); d("track", 1); d("stamp", 2, 2); d("load", 0); });
        await key(p, "undo").click(); await told(p, "Otevřená písnička: 2 · Basa");
        await key(p, "redo").click(); await told(p, "Otevřená písnička: 1 · Kravička");
        await p.evaluate(() => App.Kids.dispatch("stamp", 5, 7));
        const [, changed] = await Promise.all([p.waitForEvent("download"), p.evaluate(() => App.Kids.dispatch("backup"))]);
        assert.equal(changed, "Záloha je stažená: 2 písničky. Změny písničky 1 v ní nejsou: nejdřív je ulož.");
        await p.evaluate(() => { const d = App.Kids.dispatch; d("new"); d("track", 4); d("stamp", 0, 0); });
        const [file, fresh] = await Promise.all([p.waitForEvent("download"), p.evaluate(() => App.Kids.dispatch("backup"))]);
        assert.equal(fresh, "Záloha je stažená: 2 písničky. Rozdělaná písnička v ní není: nejdřív ji ulož.");
        // (Once every collection has come: a fetch a reload cuts off is an error of its own in WebKit.)
        await p.waitForFunction(() => App.KidsWorld.groups.every((_, g) => App.KidsWorld.loaded(g)), null, {timeout:20000});
        await p.evaluate(() => { const d = App.Kids.dispatch; d("track", 2); d("stamp", 1, 1); d("stamp", 3, 5); });
        await p.reload(); await p.waitForFunction(() => App.Kids?.active && document.querySelector("#kids-root .kv-cell"));
        assert.deepEqual(await p.evaluate(() => [App.KidsStore.canUndo(), App.Kids.dispatch("undo"), App.KidsMusic.grid(App.P, 2, App.P.sel.p).flat().filter(Boolean).length]), [true, true, 1],
          "a reload at once after two notes keeps the steps: Zpět takes back the last one");
        const q = await visit();
        await key(q, "shelf").click();
        const hold = await key(q, "backup").boundingBox();
        await q.mouse.move(hold.x + hold.width / 2, hold.y + hold.height / 2); await q.mouse.down(); await held(q); await q.mouse.up();
        const [chooser] = await Promise.all([q.waitForEvent("filechooser"), key(q, "restoreBackup").click()]);
        await chooser.setFiles(await file.path());
        await q.waitForFunction(() => document.querySelector(".kv-song-status")?.textContent === "Písničky ze zálohy jsou na poličce: 1 a 2.", null, {timeout:10000});
        assert.deepEqual(await key(q, "slot").evaluateAll(b => b.map(x => x.querySelector(".kv-song-info strong").textContent)), ["1 · Kravička", "2 · Basa"], "the shelf shows the covers it names");
        // Zpět all the way back past a saved song, a new note, then Nová písnička: the saved song stays as it was saved
        // (the start belongs to the unsaved draft), and the new start goes onto a free place of its own.
        const r = await visit();
        await r.evaluate(() => { const d = App.Kids.dispatch; d("track", 0); for (let c = 0; c < 6; c++) d("stamp", c % 6, c); d("rename", "Moje první"); d("save"); });
        const notes = q => q.evaluate(i => { const s = App.KidsStore.read(i); return s && s.name + " " + s.tracks.reduce((a, t) => a + t.clips.reduce((b, c) => b + c.length, 0), 0); }, 0);
        while (await r.evaluate(() => App.KidsStore.canUndo())) await key(r, "undo").click();
        assert.deepEqual(await r.evaluate(() => [App.KidsStore.slot, App.P.name]), [-1, "POCKET BAND"], "the start is the unsaved draft, not the first place");
        await key(r, "note", '[data-row="2"][data-col="2"]').click();
        await key(r, "shelf").click(); await key(r, "new").click();
        await told(r, "Rozdělaná písnička je na poličce: 2 · Bubny");
        assert.deepEqual([await notes(r), await r.evaluate(() => App.KidsStore.read(1).tracks[0].clips[0].length)], ["Moje první 6", 1], "the saved song is whole, the new start is song 2");
        await r.evaluate(() => { while (App.KidsStore.canUndo()) App.Kids.dispatch("undo"); App.Kids.dispatch("new"); });
        assert.equal(await notes(r), "Moje první 6", "nor does an emptied start write over it");
        await r.evaluate(() => { const d = App.Kids.dispatch; d("new"); d("track", 1); d("stamp", 1, 1); d("save"); d("undo"); });
        assert.equal(await r.evaluate(() => App.KidsStore.slot), -1, "Zpět past a first save is the unsaved draft");
        await key(r, "redo").click();
        assert.deepEqual(await r.evaluate(() => [App.KidsStore.slot, App.KidsStore.changed(2)]), [2, false], "and Vpřed to the saved step opens its place again");
        assert.deepEqual(errors,[]);
      } finally { await story.close(); }
    }
    console.log("Kids songbook · durable saves and overwrites, independent draft undo/redo, reversible shelf deletion, eight songs, multi-tab conflicts, streamed file and voice recovery, storage refused or full said once");
  } finally { await context.close(); }
};
