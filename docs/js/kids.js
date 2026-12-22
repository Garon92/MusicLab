/* Switch between two projects inside one audio workstation. The console and the band keep separate histories. */
(() => {
  "use strict";
  const music=App.KidsMusic,store=App.KidsStore;
  let bridge,root,surface,sound,entry,parked=null,switching=false,armed=false,armSong=false,recordSince=0,ready=false;
  // The place on the song strip PLAY starts from, chosen by holding it while the band is stopped: kept while that order
  // of the song stands, used once.
  let startFrom=-1,startOrder="";
  const startPlace=()=>startFrom>=0 && !!App.P.song && App.P.chain.join(",")===startOrder?startFrom:-1;
  let shelves=[],signalFrame=0,feedback="",feedbackTimer=0,noticeEpoch=0,countIn=null,refusalSaid=false;
  const lastRows=music.tracks.map(()=>0),BEAT=2; // a numbered beat on the board is two steps
  const WAIT=10000; // the longest the band waits behind its dots for the sounds of the song it opens with
  // How loud the band plays is the listener's choice, not the song's: the browser keeps it, Zpět does not take it back,
  // and opening another song keeps it. Five steps up to the ceiling set for children's ears.
  const VOLUME="musiclab.kids.v1.volume",levels=[.3,.5,.68,.84,1],consoleTitle=document.title;
  let volume=(()=>{try{const raw=localStorage.getItem(VOLUME),v=Number(raw);return raw!==null && Number.isInteger(v) && v>=0 && v<5?v:4;}catch{return 4;}})();
  const loudness=()=>music.masterMax*levels[volume];
  const pieces=[0,1,2,3];
  const valid=(n,max)=>Number.isInteger(n) && n>=0 && n<max;
  const part=()=>music.part(App.P);
  const pattern=()=>App.clamp(App.P.sel.p,0,3);
  function updateShelves(){shelves=store.slots();}
  // A song is named as its cover names it: its own name, or the pictures it plays most ("Kráva a prase").
  const openTitle=()=>App.KidsView.songTitle(store.describe(App.P));
  const coverName=i=>{const t=App.KidsView.songTitle(shelves[i]);return t?(i+1)+" · "+t:"Písnička "+(i+1);};
  // A file is called as the song is, without the characters a file system refuses.
  const fileName=title=>title.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g,"").replace(/\s+/g," ").replace(/^[\s.]+|[\s.]+$/g,"")||"Písnička";
  /* A song travels in a link: what it plays, as short as it can be (kids-link.js), written after #s in the address,
     a part that never reaches a server. The recorded voice does not fit and stays at home; its notes come along.
     The code is the run of base64url after #s and its format letter (or the earlier #song=): a full stop, a bracket
     or a space that a message left behind it is not part of it. The early script in index.html reads it the same way. */
  const sharedCode=()=>{const m=location.hash.match(/^#s(?:([ABJ][\w-]+)|ong=([zj][\w-]+))/);return m?m[1]||m[2]:null;};
  const shareable=()=>[...new Set(music.tracks)];
  const voiceLeft=new WeakSet(); // songs from links whose recorded voice stayed with their author
  const EFFECT_ROUTES=[["macro2","tone",-1],["macro1","drive",.85],["macro4","vibratoRate",1],["macro3","vibratoDepth",1]];
  async function shareLink(){
    const url=new URL(App.siteAddress||location.pathname,location.origin); // the app's own address is private (native.js)
    url.hash="s"+await App.KidsLink.encode(App.P);
    return url.href;
  }
  function songFrom(data){
    const num=(v,lo,hi,d)=>Number.isFinite(+v)?App.clamp(+v,lo,hi):d,int=(v,n)=>Number.isInteger(v)&&v>=0&&v<n;
    if(data?.v!==1)throw Error("Unknown song link");
    const P=music.newProject();
    if(typeof data.name==="string" && data.name.trim())P.name=data.name.trim().slice(0,28);
    if(int(data.tempo,4))music.tempo(P,data.tempo);
    (Array.isArray(data.costumes)?data.costumes:[]).slice(0,4).forEach((c,i)=>{if(int(c,4)&&c)music.costume(P,i,c);});
    P.chain=(Array.isArray(data.chain)?data.chain:[]).filter(p=>int(p,4)).slice(0,32);
    P.song=P.chain.length>1 || data.song && P.chain.length?1:0;P.arrangement.slots=P.chain.map(()=>null); // an order plays whole, as its WAV does
    if(int(data.piece,4))P.sel.p=data.piece;
    shareable().forEach((ti,k)=>{
      for(let p=0;p<4;p++){
        const list=Array.isArray(data.notes?.[k]?.[p])?data.notes[k][p]:[];
        P.tracks[ti].clips[p]=list.slice(0,256).filter(n=>Array.isArray(n)&&int(n[0],256)&&int(n[1],128))
          .map(([s,n,l,v,pr,r])=>({s,n,l:Math.round(num(l,1,64,1)),v:num(v,.05,1,.8),p:num(pr,0,1,1),...(int(r,9)&&r>1?{r}:{})}));
      }
    });
    // A link opens on music to see, not on an empty grid: the piece that was on the board, else the first piece of the
    // song that has notes, and on it the first musician or set that plays there.
    const plays=(p,k)=>P.tracks[music.tracks[k]].clips[p].some(n=>music.owns(k,n.n)),heard=p=>music.tracks.some((_,k)=>plays(p,k));
    if(!heard(P.sel.p))P.sel.p=[...P.chain,...pieces].find(heard)??P.sel.p;
    const who=music.tracks.findIndex((_,k)=>plays(P.sel.p,k));if(who>=0)music.select(P,who);
    const fx=Array.isArray(data.fx)?data.fx:[];
    P.fx.mixDelay=num(fx[0],0,1,0);P.fx.mixReverb=num(fx[1],0,1,0);if(int(fx[2],10))P.fx.dtime=fx[2];P.fx.dfb=num(fx[3],0,.95,P.fx.dfb);
    const macros=[0,1,2,3].map(j=>num(data.macros?.[j],0,1,0)),spin=Array.isArray(data.spin)?[num(data.spin[0],.25,6,1),num(data.spin[1],0,1,0)]:null;
    for(const ti of shareable()){
      const s=P.rack.strips[ti];s.macros=macros.slice();
      for(const [source,target,high] of EFFECT_ROUTES)if(!s.routes.some(r=>r.source===source&&r.target===target))s.routes.push({source,target,low:0,high});
      if(spin && spin[1]>0){Object.assign(s,{lfoRate:spin[0],lfoBeats:0,lfoWave:"sine"});s.routes.push({source:"lfo",target:"pan",low:-spin[1],high:spin[1]},{source:"lfo",target:"level",low:-.55*spin[1],high:0});}
    }
    return App.sanitize(P);
  }
  async function openShared(code){
    // A reload does not open the link again, nor say again that it was broken.
    history.replaceState(history.state,"",location.pathname+location.search);
    let P;
    try{const data=await App.KidsLink.decode(code);P=songFrom(data);if(data.voice===1)voiceLeft.add(P);}catch{flash("badLink");return false;}
    return dispatch("openShared",P);
  }
  // The loudest moment of a file at -1 dBFS: what the file holds no longer depends on how loud the band was set.
  function normalise(buffer,from){
    const data=Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c));
    let peak=0;
    for(const d of data)for(let i=from;i<d.length;i++){const v=d[i];if(!Number.isFinite(v))d[i]=0;else if(Math.abs(v)>peak)peak=Math.abs(v);}
    if(!(peak>0))return;
    const gain=10**(-1/20)/peak;
    for(const d of data)for(let i=from;i<d.length;i++)d[i]*=gain;
  }
  // The open song as sound, the whole song when it has an order of pieces, else the piece on the board. The file is
  // made at full level, not at the band's volume under the ceiling for children's ears, and is then normalised. It is an
  // M4A, small enough to send in a chat, where the browser can make one (m4a.js), else a WAV; `whole` asks for the WAV.
  // One file at a time: the shelf can be closed and opened again while it is made. The shelf gets the file itself too,
  // so that it can be sent from there (KidsView saveSong).
  let downloading=false,downloaded=null,downloadTimer=0;
  // What PLAY would play has no note in it, and a file of it would be silence: the shelf says so instead (KidsView
  // said), and how to fill it.
  function silent(){
    const P=App.P,played=P.chain.length?[...new Set(P.chain)]:[pattern()];
    if(P.tracks.some(t=>played.some(p=>t.clips[p]?.length)))return false;
    App.KidsView.said("Písnička je zatím prázdná: přidej do ní noty.");return true;
  }
  async function downloadSong(whole){
    if(downloading || silent())return null;
    downloading=true;downloaded=null;clearTimeout(downloadTimer);paint();
    try{
      const P=App.sanitize(App.P);P.song=P.chain.length?1:0;P.fx.vol=1;
      await App.restoreSamples(P);
      const {full,cut}=await App.Seq.renderSong({project:P});
      normalise(full,cut);
      const title=App.KidsView.songTitle(store.describe(P))||"Písnička",small=whole?null:await App.m4a?.(full,cut,title);
      const file=fileName(title)+(small?".m4a":".wav"),blob=small||App.wav(full,cut);
      App.download(blob,file);
      downloaded={file,size:blob.size};downloadTimer=setTimeout(()=>{downloaded=null;paint();},6000);
      return {file,size:blob.size,blob,title};
    }catch{flash("downloadFailed");return null;}
    finally{downloading=false;if(downloaded)flash("downloaded");else paint();}
  }
  /* A shelf backup for parents, behind a two-second hold: one project file holding every saved song and its recorded voice
     (ProjectFiles writes and reads it in pieces). Restoring puts each song onto a free place, as unsaved work goes there,
     skips one the shelf holds already, and asks, as for unsaved work, when no place is free. */
  const count=n=>n+" "+(n===1?"písnička":n>1&&n<5?"písničky":"písniček");
  const voices=n=>n+" "+(n===1?"nahraný hlas":n>1&&n<5?"nahrané hlasy":"nahraných hlasů");
  // A recorded voice this browser no longer has does not stop the backup, nor one the browser cannot read stop the
  // restore: every song goes, and the page says how many voices stayed behind.
  async function backup(){
    const carrier=App.newProject();carrier.name="POCKET BAND – ZÁLOHA";carrier.bandShelf=[];
    for(let i=0;i<8;i++){const song=store.read(i);if(song)carrier.bandShelf.push({slot:i,project:song});}
    if(!carrier.bandShelf.length)return "Na poličce zatím není co zálohovat.";
    const {blob,missing}=await App.ProjectFiles.blob(carrier),day=new Date();
    const date=day.getFullYear()+"-"+String(day.getMonth()+1).padStart(2,"0")+"-"+String(day.getDate()).padStart(2,"0");
    App.download(blob,"Pocket Band – záloha "+date+".json");
    // The open song is in it as the shelf holds it: work not saved there yet is not, and the parent is told so.
    const slot=store.slot,left=slot>=0?(store.changed(slot)?" Změny písničky "+(slot+1)+" v ní nejsou: nejdřív je ulož.":""):
      worth(App.P) && store.onShelf(App.P)<0?" Rozdělaná písnička v ní není: nejdřív ji ulož.":"";
    return "Záloha je stažená: "+count(carrier.bandShelf.length)+(missing.length?" · "+voices(missing.length)+" v ní chybí":"")+"."+left;
  }
  let restoring=null; // a backup's songs still to be placed, and the places they took
  async function restoreBackup(file){
    let raw,entries;
    try{({raw,entries}=await App.ProjectFiles.read(file));}catch{return "Tenhle soubor se nepodařilo přečíst.";}
    if(raw?.app!=="MUSICLAB" || !Array.isArray(raw.bandShelf))return "Tohle není záloha Pocket Band.";
    const carrier={...App.newProject(),bandShelf:raw.bandShelf.slice(0,8).map(x=>({project:App.sanitize(x?.project)})).filter(x=>x.project)},report={};
    try{await App.ProjectFiles.importSamples(carrier,entries,report);}catch{return "Nahrané hlasy ze zálohy se nepodařilo načíst.";}
    restoring={songs:carrier.bandShelf.map(x=>{music.prepare(x.project);return x.project;}),placed:[],skipped:0,lost:new Set([...report.missing,...report.unreadable])};
    return restoreNext();
  }
  // The next of a backup's songs onto the shelf; null while the shelf asks where one goes.
  function restoreNext(){
    while(restoring?.songs.length){
      const song=restoring.songs[0];
      if(store.onShelf(song)>=0){restoring.songs.shift();restoring.skipped++;continue;}
      const free=shelves.findIndex((x,k)=>!x && k!==store.lastRemoval);
      if(free<0){paint();App.KidsView.keep("restore",store.describe(song));return null;} // the covers placed so far show
      if(!store.place(free,song,null)){restoring=null;updateShelves();return "Písničky se nepodařilo změnit.";}
      restoring.placed.push(free);restoring.songs.shift();updateShelves();
    }
    if(!restoring)return null;
    const {placed,skipped,lost}=restoring;restoring=null;
    const unheard=new Set(placed.flatMap(i=>{const song=store.read(i);return song?[...App.sampleIds(song)].filter(id=>lost.has(id)):[];})).size; // voices of songs now on the shelf
    const where=placed.map(i=>i+1),list=where.length>1?where.slice(0,-1).join(", ")+" a "+where.at(-1):String(where[0]);
    return (placed.length===1?"Písnička ze zálohy je na poličce: "+coverName(placed[0]):placed.length?"Písničky ze zálohy jsou na poličce: "+list:"Ze zálohy nepřibylo nic nového")+
      (skipped?" · "+count(skipped)+" už tam "+(skipped===1?"byla":skipped<5?"byly":"bylo"):"")+(unheard?" · "+voices(unheard)+" se nepodařilo načíst":"")+".";
  }
  function state(){
    const P=App.P,who=part(),pi=pattern(),grid=music.grid(P,who,pi);
    const eraseRowPitch=music.pitch(who,lastRows[who]),sourceClips=P.tracks[music.tracks[who]].clips,clip=sourceClips[pi];
    const patternMotifs=pieces.map(()=>Array(8).fill(0));
    const partMotifs=music.tracks.map((ti,source)=>{
      const partMotif=Array(8).fill(0);
      const clips=P.tracks[ti].clips;
      patternMotifs.forEach((motif,p)=>{
        for(const n of clips[p])if(n.s>=0 && n.s<16 && music.owns(source,n.n)){
          const beat=Math.floor(n.s/2);motif[beat]++;
          if(p===pi)partMotif[beat]++;
        }
      });
      return partMotif;
    });
    // Who plays on each beat of each piece, as [part,row] pairs: the band on stage and the hopping pictures read it.
    const hits=pieces.map(p=>{
      const beats=Array.from({length:8},()=>[]);
      music.tracks.forEach((_,source)=>music.grid(P,source,p).forEach((cols,row)=>cols.forEach((v,col)=>{if(v)beats[col].push([source,row]);})));
      return beats;
    });
    return {track:who,pattern:pi,row:lastRows[who],patternMotifs,partMotifs,hits,partHasNotes:partMotifs.map(hits=>hits.some(Boolean)),arriving:music.tracks.map((_,i)=>i>=4&&!App.KidsWorld.loaded(i-4)&&!App.KidsWorld.missing(i-4)),missing:music.tracks.map((_,i)=>i>=4&&App.KidsWorld.missing(i-4)),grid,expression:grid.map(row=>row.map(v=>Math.max(0,v-1))),
      canEraseRow:clip.some(n=>n.n===eraseRowPitch),canEraseSource:clip.some(n=>music.owns(who,n.n)),canErasePiece:P.tracks.some(t=>t.clips[pi].length),
      canEraseSourceInBand:pieces.some(p=>sourceClips[p].some(n=>music.owns(who,n.n))),
      costumes:music.costumes(P),tempo:music.tempoIndex(P),volume,playing:App.Seq.playing,song:!!P.song,chain:P.chain.slice(),
      armed,micState:music.recording(),recording:music.recording()==="recording",hasVoice:!!P.tracks[6].smp.id,canUndo:store.canUndo(),canRedo:store.canRedo(),shelf:shelves,
      slot:store.slot,lastRemoval:store.lastRemoval,removed:store.removed,feedback,downloading,downloaded,title:openTitle(),changed:unsaved(),
      resting:music.tracks.map((_,k)=>music.resting(P,k)),startFrom:startPlace()};
  }
  // Whether the song open from the shelf has changes its cover does not show yet. Both sides are read through sanitize,
  // so it is worked out again only when the song or its cover is no longer what it was at the last paint.
  let changes={key:"",value:false};
  function unsaved(){
    const slot=store.slot;if(slot<0)return false;
    const key=slot+" "+(shelves[slot]?.revision??"")+" "+JSON.stringify(App.P);
    if(changes.key!==key)changes={key,value:store.changed(slot)};
    return changes.value;
  }
  // The tab and the history name the band and the open song, as the console's tab names MUSICLAB.
  function title(){
    const name=["POCKET BAND","UNTITLED"].includes(App.P.name)?"":App.P.name,next=name?name+" · Pocket Band":"Pocket Band";
    if(document.title!==next)document.title=next;
  }
  function paint(){if(store.active && ready){App.KidsView.render(state());App.KidsSound.paint();title();}}
  // A step that could not be kept because the browser refuses its storage or has none left says that, not that it failed.
  function flash(value){
    if(value==="error" && store.refused)value=store.refused==="full"?"storageFull":"storageBlocked";
    clearTimeout(feedbackTimer);feedback=value;paint();
    feedbackTimer=setTimeout(()=>{feedback="";paint();},1100);
  }
  // The address reads ?kids as it was typed (URLSearchParams would write ?kids=), so it stays clean to bookmark.
  // remember: whether the browser keeps this face for its next visit. A band that comes to a waiting tab by itself does
  // not change that, so a parent who went to the console in another tab still finds the console there on a reload.
  function preference(on,remember=true){
    if(remember)store.prefer(on);
    const rest=new URLSearchParams(location.search);rest.delete("kids");
    const query=[on?"kids":"",rest.toString()].filter(Boolean).join("&");
    history.replaceState(history.state,"",location.pathname+(query?"?"+query:"")+location.hash);
  }
  function prepare(resetRows=true){
    music.prepare(App.P);App.P.fx.vol=loudness();
    if(resetRows)lastRows.fill(0);
    if(!music.tracks.includes(App.P.sel.t))App.P.sel.t=0;
    if(!valid(App.P.sel.p,4))App.P.sel.p=0;
    music.sync();App.E?.source("out");App.E?.monitor(false);
  }
  // PLAY goes on from the beat it is on, now on the piece, now on the song at this piece's place, instead of starting
  // over: Hrát na obrázky and Hotovo change what plays, not where the beat is.
  function carryOn(){
    if(!App.Seq.playing)return;
    const c=App.Seq.frame(),P=App.P,piece=pattern();
    if(!c){App.Seq.play();return;}
    const beat=(c.step+1)%App.patSteps(P,piece);
    if(!App.Seq.songOn()){App.Seq.play(undefined,beat);return;}
    const slot=Math.max(0,P.chain.indexOf(piece));let at=0;
    for(let k=0;k<slot;k++)at+=App.patSteps(P,P.chain[k]);
    App.Seq.play(slot,at+beat);
  }
  // The whole song plays on when its order changes under it: from the place that was playing, now at its new position,
  // on the beat it was on, with no stop and nothing cut off (the scheduler only moves on to where that place stands).
  // ahead is where it stood under the old order; order lists, for each place now on the strip, the place it was (null
  // for one just put in). A place taken out hands on to the place that now stands where it was, and after the last place
  // the song begins again.
  function playOn(ahead,order){
    const P=App.P,place=old=>{
      let slot=Array.isArray(order)?order.indexOf(old):old;
      if(slot<0 && Array.isArray(order))slot=order.findIndex(o=>o!==null && o>old);
      return slot<0 || slot>=P.chain.length?0:slot;
    },slot=place(ahead.slot);
    let at=0;for(let k=0;k<slot;k++)at+=App.patSteps(P,P.chain[k]);
    App.Seq.seek(at+Math.min(ahead.step,App.patSteps(P,P.chain[slot])-1),place);
  }
  // Hrát na obrázky loops the piece on the board. When the whole song was chosen, it stays chosen underneath: what is
  // saved and what Zpět steps through keep it, and Hotovo gives it back to PLAY.
  function commit(){
    if(!armSong || !App.P.chain.length)return App.commit();
    App.P.song=1;try{return App.commit();}finally{App.P.song=0;}
  }
  // From a stopped band, Hrát na obrázky counts in one bar first: the drummer's tick on each beat while the beat numbers
  // light in turn. The loop then starts on beat 1, on the audio clock, and taps are written from there; a tap during the
  // count-in sounds but is not written.
  function countInBar(){
    const E=App.audio();if(!E)return;
    const P=App.P,C=App.Conductor,m=C.position(P,0),beat=C.time(P,BEAT)-C.time(P,0),bar=C.time(P,m.barSteps)-C.time(P,0);
    const start=E.ctx.currentTime+.1;
    for(let k=0;k*BEAT<m.barSteps;k++)music.tick(E,start+k*beat,k===0);
    countIn={start,end:start+bar};
    App.Seq.play(undefined,undefined,start+bar);
  }
  const countingIn=()=>!!countIn && !!App.E && App.E.ctx.currentTime<countIn.end;
  function endArm(carry){
    if(countingIn())App.E.releaseClip(music.tracks[0],App.E.ctx.currentTime); // the count-in's ticks still to come are called off
    armed=false;countIn=null;
    if(!armSong)return;
    armSong=false;
    if(App.P.chain.length){changeSong(true);App.touch();if(carry)carryOn();}
  }
  function stop(){
    endArm(false);App.Seq.stop(true);App.E?.panic(true);App.Seq.startAt(0);startFrom=-1;
  }
  function play(){
    if(App.Seq.playing){App.KidsSound.release();endArm(false);App.Seq.stop(true);}
    else {App.Seq.startAt(Math.max(0,startPlace()));startFrom=-1;App.Seq.play();} // from a held place, once
    paint();
  }
  function soundPage(expanded,restoreFocus=false){
    const api={part,pattern,row:()=>lastRows[part()],selectRow:row=>{lastRows[part()]=row;},
      play,paint,expand:()=>soundPage(true),back:()=>soundPage(false,true)};
    App.KidsSound.release();
    sound.hidden=!expanded;
    surface.hidden=expanded;
    const host=expanded?sound:surface.querySelector("#kids-inline-sound");
    App.KidsSound.open(host,api,{compact:!expanded});
    if(ready)paint(); // a message shown in the room comes back to the desk with it (KidsView toastHome)
    if(restoreFocus)surface.querySelector('[data-k="sound"]')?.focus({preventScroll:true});
  }
  // A collection whose sounds did not come cannot be heard: no note is written on it, and the band says why, each time
  // it is asked (a pad, a beat, a swipe, Vylosovat rytmus), while its sounds are fetched again.
  const unheard=who=>who>=4 && App.KidsWorld.missing(who-4);
  function whyUnheard(who){sayMissing([who-4]);App.KidsWorld.hurry(who-4).then(paint,()=>{});}
  // Sounds that did not come are named: which collection (or all of them), and that a tap on its card tries again. A
  // device that knows it is offline is told that they come once it is connected: they are fetched again by themselves.
  function sayMissing(gs){
    if(!gs?.length)return;
    const names=gs.map(g=>App.KidsWorld.groups[g].label),list=names.length>1?names.slice(0,-1).join(", ")+" a "+names.at(-1):names[0];
    const which=gs.length===App.KidsWorld.groups.length?"Zvuky všech sad":names.length>1?"Zvuky sad "+list:"Zvuky sady "+list;
    flash({type:"missing",subject:which+" se nenačetly"+(navigator.onLine===false?": chybí internet. Přijdou, až se připojíš.":names.length>1?". Ťukni na ně znovu.":". Ťukni na ni znovu.")});
  }
  /* Sound that does not start: the browser has no Web Audio, refuses to open it, or keeps it asleep after a tap (a
     setting, another app holding the sound). The console says so in its status line, which the band covers, so the band
     says it on the desk or in the effect room, with what to do: after each tap or Enter and Space, once the browser has
     had two seconds to wake it, and not again while the words still show. */
  let soundWatch=0,soundSaid=-1e4;
  function checkSound(e){
    if(!store.active || !ready || !e.isTrusted || e.type==="keydown" && e.key!=="Enter" && e.key!==" ")return;
    if(e.type==="keydown")App.audio(); // a pointer has started it already (main.js); a key that plays starts it as well
    clearInterval(soundWatch);
    const since=performance.now();
    soundWatch=setInterval(()=>{
      const AC=window.AudioContext||window.webkitAudioContext,running=App.E?.ctx.state==="running";
      if(!store.active || running){clearInterval(soundWatch);return;}
      if(AC && App.E && performance.now()-since<2000)return; // still waking: a new context starts in a moment
      clearInterval(soundWatch);
      if(performance.now()-soundSaid<3400)return;
      soundSaid=performance.now();flash(!AC?"noAudio":!App.E?"audioFailed":"audioAsleep");
    },100);
  }
  async function hydrate(){
    const P=App.P,epoch=++noticeEpoch;
    for(const g of App.KidsWorld.needed(P))App.KidsWorld.hurry(g).catch(()=>{}); // what the opened song plays comes first
    try{await App.restoreSamples(P);}catch{if(store.active && P===App.P && epoch===noticeEpoch)flash("error");return;}
    if(store.active && P===App.P && epoch===noticeEpoch){music.sync();paint();}
  }
  /* One band per browser: two tabs on one draft lost the work of one of them. The tab that plays holds a lock; another
     tab says where the band plays, and Hrát tady takes it over: the tab that played writes its draft, steps aside to
     that screen itself and lets the lock go. A tab that does not answer within three seconds is overruled and writes
     nothing more. The console's own lock (musiclab.tabs) is another one. Without Web Locks each tab plays as before. */
  const BAND="musiclab.kids.band",channel=typeof BroadcastChannel==="function"?new BroadcastChannel(BAND):null;
  let letGo=null,away=null,awayShown=false;
  function claim(options={ifAvailable:true}){
    if(!navigator.locks)return Promise.resolve(()=>{});
    return new Promise(resolve=>{
      let held=false;
      navigator.locks.request(BAND,options,lock=>{
        if(!lock){resolve(null);return;}
        held=true;return new Promise(release=>resolve(release));
      }).catch(()=>{if(held)overruled();else resolve(null);});
    });
  }
  function letBandGo(){const release=letGo;letGo=null;release?.();}
  // A reload asks while the page it replaces still holds the band for a moment, so a first claim waits briefly.
  function soon(ms){const stop=new AbortController();setTimeout(()=>stop.abort(),ms);return {signal:stop.signal};}
  function overruled(){
    if(!letGo)return;
    letGo=null;store.silence(true); // the tab that took the band over writes the draft from now on
    stepAside(false);
  }
  function stepAside(handing=true){
    if(store.active){
      ++noticeEpoch;clearTimeout(feedbackTimer);feedback="";ready=false;
      App.KidsSound.close();music.dispose();stop();App.KidsStamp.unmount();App.KidsView.unmount();store.leave(); // writes the draft
    }
    if(handing)channel?.postMessage({type:"handed",draft:store.draftText(),steps:store.stepsText()});
    showAway();letBandGo();
  }
  // The screen of a tab whose band plays elsewhere: the band, where it is, one large button to bring it here, and a small
  // way to this tab's console, held for two seconds as Rodiče is on the desk. It watches the band's lock, so when the tab
  // that plays closes or leaves for its console, the band comes here by itself (not under a parent's hold) and the screen
  // never says it plays elsewhere when it does not.
  let watching=0;
  function showAway(){
    const consoleRoot=document.getElementById("app");consoleRoot.hidden=true;consoleRoot.inert=true;
    document.documentElement.classList.add("face-kids");root.hidden=false;surface.hidden=true;sound.hidden=true;
    if(!away){
      away=document.createElement("section");away.className="kids-surface kv-away";away.setAttribute("aria-labelledby","kids-away-title");
      away.innerHTML='<div class="kv-away-main"><div class="kv-away-band" aria-hidden="true">'+[0,1,2,3].map(i=>'<span>'+App.KidsView.character(i,0)+'</span>').join("")+'</div>'+
        '<h1 id="kids-away-title">Pocket Band hraje v jiné kartě</h1><p>Ťukni a kapela přejde sem.</p></div>';
      const main=away.querySelector(".kv-away-main");
      const here=document.createElement("button");here.type="button";here.className="kv-button kv-away-here";here.dataset.k="here";
      here.innerHTML=App.KidsView.icon("play")+"<span>Hrát tady</span>";here.addEventListener("click",()=>void takeOver());
      const home=document.createElement("button");home.type="button";home.className="kv-button kv-captioned kv-away-back";home.dataset.k="awayBack";
      home.setAttribute("aria-label","Pro rodiče: podržet dvě sekundy pro návrat do studia");
      home.innerHTML=App.KidsView.icon("lock")+'<span class="kv-caption">Zpátky do studia</span><span class="kv-lock-time">2 s</span>';
      const word=away.querySelector("p"),said=word.textContent;
      App.KidsView.hold(home,2000,()=>App.KidsView.nudge(home),async()=>{
        if(await consoleHere(type=>{word.textContent=App.KidsView.studio[type];}) && awayShown && !switching){word.textContent=said;backToConsole();}
      });
      main.append(here,home);root.append(away);
    }
    away.hidden=false;awayShown=true;document.title="Pocket Band";
    away.querySelector('[data-k="here"]').focus({preventScroll:true});
    clearInterval(watching);
    if(navigator.locks?.query)watching=setInterval(async()=>{
      if(!awayShown || switching || away.querySelector(".holding"))return;
      try{const {held=[],pending=[]}=await navigator.locks.query();if([...held,...pending].some(l=>l.name===BAND))return;}catch{return;}
      if(awayShown && !switching && !away.querySelector(".holding")){clearInterval(watching);void enter(true,null,false);}
    },1000);
  }
  function hideAway(){if(away)away.hidden=true;awayShown=false;clearInterval(watching);}
  // This tab's console, from the band's screen. The browser keeps the band as its face, for the tab that plays it.
  function backToConsole(){
    hideAway();root.hidden=true;const consoleRoot=document.getElementById("app");consoleRoot.hidden=false;consoleRoot.inert=false;
    document.documentElement.classList.remove("face-kids");document.title=consoleTitle;
    const rest=new URLSearchParams(location.search);rest.delete("kids");
    history.replaceState(history.state,"",location.pathname+(rest.toString()?"?"+rest:"")+location.hash);
    if(parked || !bridge.built){bridge.resume(parked);parked=null;}
    entry.focus({preventScroll:true});
  }
  // The console's own scripts come in the background after a band that opened first (main.js). Whoever holds the way to
  // the console before they are here waits for them on this screen, which says so (say) until they come; without them
  // there is nothing to go to, and it says that.
  async function consoleHere(say){
    if(bridge.ready)return true;
    const word=()=>say?.("studioWait"),soon=setTimeout(word,300),again=setInterval(word,3000);
    try{await bridge.load();return true;}
    catch{say?.("studioMissing");return false;}
    finally{clearTimeout(soon);clearInterval(again);}
  }
  // The band did not open: the console shows, so the page never hangs on the waiting dots.
  async function fallBack(){
    if(!await consoleHere())document.documentElement.classList.add("unloaded"); // the console's status line says so
    if(store.active || switching || awayShown)return;
    document.documentElement.classList.remove("face-kids");
    if(bridge.ready && !bridge.built)bridge.resume(null);
  }
  async function takeOver(auto=true){
    if(store.active || switching)return;
    switching=true;
    const here=away?.querySelector('[data-k="here"]');if(here)here.disabled=true;
    let release=null,handed=null,steps=null;
    const answer=e=>{if(e.data?.type==="handed"){handed=e.data.draft;steps=e.data.steps;}};
    channel?.addEventListener("message",answer);
    try{
      channel?.postMessage("take");
      const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),3000);
      release=await claim({signal:stop.signal});clearTimeout(timer);
      // The tab that stepped aside sent its draft before it let go; give the message a moment to arrive.
      for(let i=0;release && handed===null && i<20;i++)await new Promise(r=>setTimeout(r,25));
      if(!release)release=await claim({steal:true});
    }finally{switching=false;if(here)here.disabled=false;channel?.removeEventListener("message",answer);}
    if(!release)return;
    store.adopt(handed,steps); // the draft and the steps Zpět can take, as the other tab left them
    await enter(auto,release);
  }
  async function enter(auto=false,claimed=null,remember=true){
    if(store.active || switching || document.querySelector("dialog[open]")){claimed?.();return;} // a lock taken for nothing goes back
    const consoleRoot=document.getElementById("app");
    switching=true;consoleRoot.inert=true; // the console takes nothing more from the moment KIDS is pressed
    const release=claimed||await claim(soon(900));
    if(!release){
      switching=false;
      // A song link is a wish to hear it here, so it takes the band over; otherwise the tab says where the band plays.
      if(sharedCode())return takeOver(auto);
      showAway();return;
    }
    letGo=release;store.silence(false);hideAway();
    try{
      if(!parked)parked=await bridge.park(); // a tab that stepped aside keeps its console parked
      refusalSaid=false;store.enter(music.newProject);prepare();
      // A bookmarked studio must be playable on its very first tap, including on a cold cache: the sounds the song
      // plays and the collection on the board are in before the desk shows, and so are those of a song link, which
      // opens on the desk just after; the others follow (KidsWorld.prefetch). A sound that hangs does not keep the band
      // behind its dots: after WAIT the desk shows, and a collection still on the way waits faded on its card.
      const wanted=new Set(App.KidsWorld.needed(App.P)),code=sharedCode();
      if(code)try{for(const g of App.KidsWorld.needed(songFrom(await App.KidsLink.decode(code))))wanted.add(g);}catch{/* a broken link says so on the desk */}
      await Promise.race([Promise.allSettled([...wanted].map(App.KidsWorld.load)),new Promise(done=>setTimeout(done,WAIT))]);
      root.hidden=false;consoleRoot.hidden=true;
      document.body.classList.add("band-open");updateShelves();
      App.KidsView.mount(surface,dispatch);App.KidsStamp.mount(surface,dispatch);surface.hidden=false;sound.hidden=true;
      ready=true;preference(true,remember);paint();soundPage(false);hydrate();
      // Said when the desk is there to say it: a script that did not come (html.unloaded), else storage that keeps nothing.
      if(document.documentElement.classList.contains("unloaded"))flash("unloaded");
      else if(store.refused && !refusalSaid){refusalSaid=true;flash("error");}
      App.KidsWorld.prefetch(()=>{if(store.active)paint();}).catch(e=>{if(store.active)sayMissing(e.groups);});
      if(sharedCode())void openShared(sharedCode());
      sayMissing(App.KidsWorld.needed(App.P).filter(App.KidsWorld.missing));
      if(!auto)surface.querySelector('[data-k="play"]')?.focus({preventScroll:true});
    }finally{switching=false;if(!store.active){letBandGo();consoleRoot.inert=false;void fallBack();}}
  }
  async function leave(){
    if(!store.active || switching)return;
    if(!bridge.ready && !(await consoleHere(flash) && store.active && !switching))return; // at once when the console is here
    ++noticeEpoch;clearTimeout(feedbackTimer);feedback="";ready=false;
    App.KidsSound.close();music.dispose();stop();App.KidsStamp.unmount();App.KidsView.unmount();store.leave();letBandGo();
    root.hidden=true;const consoleRoot=document.getElementById("app");consoleRoot.hidden=false;consoleRoot.inert=false;
    document.body.classList.remove("band-open");document.documentElement.classList.remove("face-kids");preference(false);document.title=consoleTitle;
    bridge.resume(parked);parked=null;entry.focus({preventScroll:true});
  }
  // The song is named as its cover names it: its own name, or the pictures it plays most.
  async function confirmImport(kid,index,title=kid.name){
    const left=await App.Projects.leaving();
    return App.Workspace.decide({title:"Open band song?",rows:[
      ["Shelf",String(index+1)+" / 8"],["Song",title],left
    ],actions:[{id:"open",label:"Open in console",primary:true}]});
  }
  async function toConsole(index){
    const kid=store.read(index);if(!kid){flash("error");return;}
    const title=App.KidsView.songTitle(shelves[index])||"Písnička "+(index+1);
    await leave();if(store.active)return;
    const choice=await confirmImport(kid,index,title);
    if(choice==="open"){if(await bridge.install(kid))App.UI.msg("BAND SONG OPENED FROM SHELF "+(index+1)+" · UNDO RETURNS TO YOUR PROJECT");}
    else await enter();
  }
  function livePad(row){
    if(!valid(row,music.rows))return;
    const P=App.P,who=part();
    music.audition(who,row);
    // A tap is written on the step heard when it came (App.heard), so one played along with the music lands where the
    // music was; one made while the count-in is still heard sounds and is not written.
    const heard=App.heard();
    if(!armed || !App.Seq.playing || countIn && heard<countIn.end || unheard(who))return;
    const track=music.tracks[who],clock=App.Seq.now(track,heard),p=pattern();
    const beat=Math.round((clock?.step??0)/2),col=beat%8;
    if(music.grid(P,who,p)[row][col])return;
    music.edit(P,who,p,row,col);
    // The pad already sounded under the finger. When the nearest beat lies
    // ahead of the audio scheduler, let its first sequenced hit wait one lap.
    if(clock && 2*beat>clock.step){
      const note=P.tracks[track].clips[p].find(n=>n.n===music.pitch(who,row) && n.s===2*col);
      if(note)App.Seq.skip.set(note,App.E.ctx.currentTime+clock.sd+.005);
    }
    commit();
  }
  function changeSong(on){
    App.P.song=on?1:0;App.P.arrangement.slots=App.P.chain.map(()=>null);
  }
  // Work worth keeping: a note, a recorded voice or a name of its own.
  const worth=P=>P.tracks.some(t=>t.clips.some(c=>c.length)) || !!P.tracks[music.tracks[3]].smp.id || !["POCKET BAND","UNTITLED"].includes(P.name);
  // Nothing a child made is thrown away without a word. Before a new song, another cover or a link replaces the open
  // one, a song from the shelf takes its changes back to its own place and other work goes onto the first free place.
  // With no place free the shelf asks where it goes, or whether to let it go (choice "discard"); the action waits.
  // A song whose place was just deleted is let go with it, unless it was changed afterwards (the store keeps that mark
  // with the draft, across a reload and a takeover), and a song the shelf holds already is not kept a second time.
  function keepWork(choice){
    if(choice==="discard")return {ok:true};
    const slot=store.slot;
    if(slot>=0){
      if(!store.changed(slot))return {ok:true,note:choice==="kept"?"kept":"",place:slot};
      if(!store.save(slot,shelves[slot]))return {ok:false};
      updateShelves();return {ok:true,note:"updated",place:slot};
    }
    if(!worth(App.P) || store.onShelf(App.P)>=0)return {ok:true};
    if(store.letGone(App.P))return {ok:true,note:"gone"}; // it goes, and says so: also after a reload, when Vrátit smazání is gone
    const free=shelves.findIndex((x,k)=>!x && k!==store.lastRemoval); // a deleted song's place stays free for Vrátit smazání
    if(free<0)return {ok:false,ask:true};
    if(!store.save(free,null))return {ok:false};
    updateShelves();return {ok:true,note:"kept",place:free};
  }
  function dispatch(action,...args){
    if(!store.active || switching)return;
    const P=App.P,who=part(),pi=pattern(),[i,j]=args;
    switch(action){
      case "exit":leave();return;
      case "import":if(valid(i,8))void toConsole(i);return;
      case "sound":soundPage(true);return;
      case "track":
        if(!valid(i,music.tracks.length))return;
        App.KidsSound.release();music.select(P,i);App.touch();paint();
        if(i>=4)App.KidsWorld.hurry(i-4).then(paint,()=>{if(store.active){sayMissing([i-4]);paint();}}); // comes next, or is tried again
        music.audition(i,lastRows[i]);return;
      case "pattern":
        if(!valid(i,4))return;
        App.KidsSound.release();P.sel.p=i;endArm(true);if(App.Seq.playing && !P.song)App.Seq.cue(i);App.touch();paint();return;
      case "stamp":{
        if(!valid(i,music.rows)||!valid(j,8))return;
        lastRows[who]=i;
        if(music.grid(P,who,pi)[i][j]){paint();return;}
        if(unheard(who)){whyUnheard(who);return;}
        music.edit(P,who,pi,i,j);break;
      }
      case "moveNote":{
        const strength=music.moveNote(P,who,pi,...args);
        if(!strength)return;
        const toRow=args[2];lastRows[who]=toRow;
        music.audition(who,toRow,strength);break;
      }
      case "removeNote":
        if(!valid(i,music.rows)||!valid(j,8)||!music.grid(P,who,pi)[i][j])return;
        music.edit(P,who,pi,i,j);break;
      case "note":case "expression":{
        if(!valid(i,music.rows)||!valid(j,8))return;
        lastRows[who]=i;
        if(unheard(who) && !music.grid(P,who,pi)[i][j]){whyUnheard(who);return;}
        const intensity=music.edit(P,who,pi,i,j,action==="expression");
        if(intensity)music.audition(who,i,intensity);
        break;
      }
      case "pad":if(valid(i,music.rows)){lastRows[who]=i;if(unheard(who))whyUnheard(who);livePad(i);paint();}return;
      case "hear":if(valid(i,music.tracks.length)&&valid(j,music.rows))music.audition(i,j);return; // a member on stage plays its sound
      case "arm":
        // Record the piece printed on the button and shown in the grid, even if the transport had a different piece
        // queued in the song. A loop that is already running goes on; the song goes on as this piece, on the same beat.
        if(armed)return;
        if(P.song){armSong=true;changeSong(false);}
        if(!App.Seq.playing){startFrom=-1;App.Seq.startAt(0);countInBar();}else if(armSong)carryOn(); // the loop, not a held place
        armed=App.Seq.playing;if(!armed)endArm(false);
        paint();return;
      case "disarm":endArm(true);paint();return;
      case "costume":
        if(!valid(i,4)||!valid(j,4))return;
        music.costume(P,i,j);music.audition(i,2);break;
      case "tempo":
        if(!valid(i,4))return;music.tempo(P,i);App.E?.syncFx();
        if(!App.Seq.playing)music.ticks(); // a new speed is heard at once, also while stopped, as Hlasitost is
        break;
      case "volume":
        if(!valid(i,5))return;
        volume=i;try{localStorage.setItem(VOLUME,String(i));}catch{}
        P.fx.vol=loudness();music.sync();App.touch();paint();
        if(!App.Seq.playing)music.audition(who,lastRows[who]); // a change is heard at once, also while stopped
        return;
      case "play":play();return;
      case "song":{
        if(i && !P.chain.length)return;
        const running=App.Seq.playing;stop();changeSong(!!i);if(running)App.Seq.play();break;
      }
      case "chain":{
        if(!Array.isArray(i)||i.length>32||!i.every(v=>valid(v,4)))return;
        const running=App.Seq.playing && P.song,ahead=running?App.Seq.ahead():null;
        // The second place on the strip makes a song of the pieces: PLAY plays it whole from then on, and says so once.
        // Co přehrát still picks one piece; Hrát na obrázky keeps its piece until Hotovo gives the song back to PLAY.
        const whole=!P.song && !armSong && P.chain.length<2 && i.length>1;
        P.chain=i.slice();changeSong(!!P.song && i.length>0);
        if(running && !P.song)stop(); // with no place left the song stops, as before
        else if(running && ahead)playOn(ahead,j);
        if(whole){
          if(armed)armSong=true;
          else {const loop=App.Seq.playing;changeSong(true);if(loop)carryOn();}
          flash("wholeSong");
        }
        break;
      }
      case "random":if(unheard(who)){whyUnheard(who);return;}music.variation(P,who,pi);music.audition(who,2);break;
      case "rest":if(!valid(i,music.tracks.length) || !music.rest(P,i,!!j))return false;break; // a player sits down or stands up
      case "playFrom":{
        // A held place on the song strip: the whole song plays from there. Playing, the scheduler goes there (as a new
        // order does); stopped, PLAY will start there, and the place breathes until it does or the order changes.
        if(!valid(i,P.chain.length))return false;
        if(armed)endArm(false);
        const whole=!P.song;if(whole)changeSong(true);
        let at=0;for(let k=0;k<i;k++)at+=App.patSteps(P,P.chain[k]);
        if(App.Seq.playing){App.Seq.seek(at);startFrom=-1;}
        else {App.Seq.startAt(i);startFrom=i;startOrder=P.chain.join(",");}
        if(whole)commit();paint();return true;
      }
      case "copyPiece":{
        // A piece letter dropped on another: every part's notes of the one take the place of the other's, in one step
        // back, and the copy comes onto the board to be changed.
        if(!valid(i,4)||!valid(j,4)||i===j || !P.tracks.some(T=>T.clips[i].length))return false; // an empty piece copies nothing
        for(const T of P.tracks)T.clips[j]=T.clips[i].map(n=>({...n}));
        music.legato(P);App.KidsSound.release();P.sel.p=j;endArm(true);if(App.Seq.playing && !P.song)App.Seq.cue(j);
        commit();paint();return true;
      }
      case "paint":{
        // A swipe along a row from an empty beat: each empty beat it crosses gets a note that sounds as it lands. The
        // stroke is saved as it goes and becomes one step back when it ends (painted).
        if(!valid(i,music.rows)||!valid(j,8)||music.grid(P,who,pi)[i][j])return false;
        if(unheard(who)){whyUnheard(who);return false;}
        lastRows[who]=i;music.edit(P,who,pi,i,j);music.audition(who,i);App.touch();paint();return true;
      }
      case "painted":commit();paint();return;
      case "eraseRow":if(!music.clearRow(P,who,pi,lastRows[who]))return;break;
      case "erase":if(!music.clear(P,who,pi))return;break;
      case "eraseSourceInBand":{
        let changed=false;
        for(const p of pieces)if(music.clear(P,who,p))changed=true;
        if(!changed)return;
        break;
      }
      case "erasePiece":{
        if(!P.tracks.some(t=>t.clips[pi].length))return;
        for(const t of P.tracks)t.clips[pi].length=0;
        break;
      }
      case "mic":
        void music.record((mode,error)=>{
          if(!store.active)return;if(mode==="recording")recordSince=performance.now();
          // A refused microphone is the browser's setting (the app's, in the Android app), which a parent can change: say
          // so, apart from a missing one.
          if(error)flash(error==="empty"?"quiet":error==="storage"?"voiceBlocked":error==="storageFull"?"voiceFull":error==="denied"?"micDenied":"micError");else paint();
        },()=>{if(store.active){music.select(P,3);commit();App.E?.syncTrack(6);music.audition(3,3);flash("recorded");}});return;
      // The link goes where the device sends things, else onto the clipboard, else the shelf shows it (App.share).
      // A link to a song with no note would open nothing: the shelf says so, as Stáhnout does.
      case "share":if(silent())return null;return shareLink().then(async link=>{
        const title=openTitle();
        return {link,how:await App.share({title:title||"Pocket Band",text:(title?title+" · ":"")+"písnička z Pocket Band",url:link})};
      });
      case "download":return downloadSong(!!i);
      case "rename":{
        if(typeof i!=="string" || !i.trim())return false;
        const name=i.trim().slice(0,28),slot=store.slot;
        if(slot>=0){if(!store.rename(slot,name,shelves[slot])){updateShelves();flash("error");return false;}}
        else P.name=name;
        commit(); // a step back of its own: Zpět on a later note keeps the name
        updateShelves();paint();return true;
      }
      case "undo":case "redo":{
        App.KidsSound.release();
        const d=action==="undo"?-1:1;
        if(d<0?!store.canUndo():!store.canRedo())return;
        music.cancelRecording();
        // As on the console: a step that leaves the order of the song alone changes the notes under the running loop,
        // and Hrát na obrázky goes on; any other step plays on from the same place in the song.
        const running=App.Seq.playing,slot=App.Seq.frame()?.si,peek=App.undoPeek(d);
        const shape=Q=>App.Seq.shape(armSong?{...Q,song:0}:Q);
        const keep=running && !!peek && !peek.projectChange && shape(peek.project)===App.Seq.shape(P);
        // A step that gives back another order of the song: the same piece plays on, on its beat, wherever it now
        // stands (the n-th A stays the n-th A), as when the order is changed by hand. Nothing stops or is cut.
        const ahead=running && !keep && !!peek && !peek.projectChange && !armSong && P.song && peek.project.song
          && App.Seq.shape({...peek.project,chain:P.chain,arrangement:P.arrangement})===App.Seq.shape(P)?App.Seq.ahead():null;
        const before=P.chain.slice();
        if(running && !keep && !ahead)App.Seq.stop(true);
        const named=P.name;
        if(!store[action]()){flash("error");return false;}
        // A rename of a song on the shelf renames its saved copy too, so a step back over it does the same: the cover and
        // the strip keep one name, and nothing writes the other back later.
        const place=store.slot;
        if(!App.historyCrossedProject && place>=0 && App.P.name!==named && shelves[place]?.name===named){store.rename(place,App.P.name,shelves[place]);updateShelves();}
        if(App.historyCrossedProject){armed=false;armSong=false;} // another whole song: nothing of it was being written
        else if(armSong)App.P.song=0; // the piece's loop goes on under the notes that came back
        prepare(App.historyCrossedProject);
        if(keep)App.Seq.rebind();
        else if(ahead && App.P.chain.length){
          const now=App.P.chain,follow=old=>{
            const piece=before[old],nth=before.slice(0,old).filter(p=>p===piece).length;
            let found=-1,seen=0;for(let k=0;k<now.length;k++)if(now[k]===piece){if(seen++===nth){found=k;break;}found=k;}
            return found<0?Math.min(old,now.length-1):found;
          },to=follow(ahead.slot);
          let at=0;for(let k=0;k<to;k++)at+=App.patSteps(App.P,now[k]);
          App.Seq.rebind();App.Seq.seek(at+Math.min(ahead.step,App.patSteps(App.P,now[to])-1),follow);
        }
        else if(running){App.E?.panic(true);App.Seq.play(slot);}
        updateShelves();paint();hydrate();
        // Another whole song came back (before a new one, a cover or a link): the band says which, as it does when one
        // goes onto the shelf, or that it is empty (Zpět just after a link opened), so Vpřed is seen as the way back.
        if(App.historyCrossedProject)flash(worth(App.P)?{type:"crossed",subject:store.slot>=0?coverName(store.slot):openTitle()}:"blank");
        return true;
      }
      case "new":case "load":case "openShared":{
        const choice=action==="new"?i:j;
        if(action==="load" && !valid(i,8) || action==="openShared" && !i)return;
        App.KidsSound.release();music.cancelRecording();stop();
        const kept=keepWork(choice);
        if(kept.ask){App.KidsView.keep(action,action==="new"?undefined:i);paint();return false;}
        if(!kept.ok){flash("error");return false;}
        const ok=action==="load"?store.load(i):action==="openShared"?store.fresh(()=>i):store.fresh(music.newProject);
        if(!ok){flash("error");return false;}
        store.letGo(null);
        prepare();updateShelves();paint();hydrate();
        if(kept.note)setTimeout(()=>flash(kept.place>=0?{type:kept.note,subject:coverName(kept.place)}:kept.note)); // which song went where
        // After the message of what was kept, not over it; with the name the song was given, which a phone shows only
        // behind Pořadí.
        const given=["POCKET BAND","UNTITLED"].includes(App.P.name)?"":App.P.name;
        if(action==="openShared")setTimeout(()=>flash({type:"linked",subject:given}),kept.note?3300:1200);
        if(action==="openShared" && voiceLeft.has(i))setTimeout(()=>flash("voiceLeft"),kept.note?6600:4500); // its voice notes sing in the band's voice
        return true;
      }
      case "save":case "saveTo":{
        const slot=action==="saveTo"?i:store.slot>=0?store.slot:shelves.findIndex(x=>!x);
        const preview=action==="saveTo"?j:store.slot>=0?shelves[slot]:null;
        if(!valid(slot,8) || !store.save(slot,preview)){updateShelves();flash("error");return;}
        updateShelves();flash("saved");return true;
      }
      case "backup":return backup().catch(()=>"Zálohu se nepodařilo uložit.");
      case "restoreBackup":return i instanceof Blob?restoreBackup(i).finally(paint):undefined; // the shelf shows the songs it names
      case "restoreTo":case "restoreSkip":case "restoreStop":{
        // The shelf asked where a backup's song goes: over the chosen cover, nowhere (Zahodit), or no further (Zrušit).
        if(!restoring)return;
        const song=restoring.songs[0];
        if(action==="restoreTo"){if(!valid(i,8)||!store.place(i,song,j)){updateShelves();flash("error");return;}restoring.placed.push(i);restoring.songs.shift();updateShelves();}
        else if(action==="restoreSkip")restoring.songs.shift();
        else restoring.songs.length=0;
        const said=restoreNext();if(said)App.KidsView.said(said);paint();return true;
      }
      case "removeSlot":{
        if(!valid(i,8) || !shelves[i])return;
        const open=store.slot===i;
        if(!store.remove(i,j||shelves[i])){updateShelves();flash("error");return;}
        if(open)store.letGo(App.P); // the song on the desk went with its place
        updateShelves();flash("removed");return true;
      }
      case "restoreRemoval":{
        const ok=store.restoreRemoval(i);
        if(ok && store.slot>=0)store.letGo(null);
        updateShelves();flash(ok?"restored":"error");return ok;
      }
      default:return;
    }
    commit();paint();
  }
  // c is the frame heard (main.js, App.heard): the beats, the stage and the screens show what the speakers play, not
  // what the clock has rendered a moment before. The count-in's beat numbers light by the time heard as well, until the
  // loop's first beat is heard, though the clock has reached it already.
  function frame(c,now){
    if(!ready)return;
    let step=c?Math.floor(c.step/2)%8:-1,counting=false;
    if(countIn && App.E){
      const t=App.heard()-countIn.start,length=countIn.end-countIn.start;
      if(t<length){counting=true;step=t<0?-1:Math.floor(t/length*8);}
    }
    const mic=music.recording(), f={step,counting,pattern:c?.pat,slot:c?.si,levels:music.levels(),
      micLevel:music.micLevel(),recordProgress:mic==="recording"?Math.min(1,(now-recordSince)/6000):0};
    if(sound.hidden)App.KidsView.frame(f);
    App.KidsSound.frame(c,f.levels);
    if(now-signalFrame>=32){App.KidsScopes.draw(root,f);signalFrame=now;}
  }
  // opens: this start is the band's (the page's first script saw ?kids, a song link or the remembered face). A console
  // that stands already never gives way to the band by itself. Answers when the band is on screen or will not be.
  function init(api,opens=false){
    bridge=api;root=document.getElementById("kids-root");surface=document.getElementById("kids-band");sound=document.getElementById("kids-sound");
    // File drops belong to the console. Internal piece drags still reach the arrangement.
    for(const event of ["dragover","drop"])root.addEventListener(event,e=>{
      if(e.dataTransfer?.types.includes("Files")){e.preventDefault();e.stopPropagation();}
    });
    for(const type of ["pointerdown","keydown"])root.addEventListener(type,checkSound,true);
    entry=document.getElementById("kids-entry"); // main.js gives it, and the button on a small window's notice, their clicks
    // A sound that cannot play because its collection did not come says which collection, not that something failed.
    // (As an object: a sound that failed is not the storage's doing, so flash does not say it as such.)
    window.addEventListener("kids-audio-error",()=>{if(!store.active)return;if(unheard(part()))sayMissing([part()-4]);else flash({type:"error"});});
    // Storage the browser refuses or that is full is said once while the band is open: every step after it still plays,
    // and only a song to be kept on the shelf says it again (flash). Another failure says that it failed.
    window.addEventListener("kids-storage-error",e=>{if(!store.active || !ready || e.detail && refusalSaid)return;if(e.detail)refusalSaid=true;flash("error");});
    // Sounds that did not come for want of a connection are fetched again as soon as the device is back online.
    window.addEventListener("online",()=>{
      if(!store.active)return;
      const lost=App.KidsWorld.groups.map((_,g)=>g).filter(App.KidsWorld.missing);
      if(lost.length)Promise.allSettled(lost.map(App.KidsWorld.hurry)).then(()=>{if(store.active)paint();});
    });
    window.addEventListener("storage",e=>{if(store.active && e.key?.includes("kids")){updateShelves();paint();}});
    document.addEventListener("visibilitychange",()=>{if(document.hidden && store.active){music.cancelRecording();App.KidsSound.release();paint();}});
    window.addEventListener("pagehide",()=>{if(store.active){music.cancelRecording();App.KidsSound.release();}});
    // A song link pasted into a tab that is already open changes only the part after #, and the page is not loaded
    // again: the song opens all the same, in the kids' face if the console was showing.
    window.addEventListener("hashchange",()=>{const code=sharedCode();if(!code)return;if(store.active && ready)void openShared(code);else void enter(true);});
    channel?.addEventListener("message",e=>{if(e.data==="take" && letGo && store.active && !switching)stepAside();}); // another tab's Hrát tady
    // A song link opens the kids' face, also one that came to the console's address before this script did. The paper the
    // early script laid down for the band never stays without it.
    if(!opens){if(sharedCode())void enter(true);return Promise.resolve();}
    const opening=new URL(location.href).searchParams.has("kids")||store.preferred()||sharedCode()?enter(true):null;
    return Promise.resolve(opening).finally(()=>{if(!store.active && !switching && !awayShown)return fallBack();});
  }
  // Called by the sequencer on every step it schedules: while a child plays pictures into a piece, the drummer's
  // hi-hat ticks each beat on the live engine (never in a rendered file), so even an empty loop has a pulse.
  // The tick falls on every numbered beat of the board (two steps), as the speed preview does: the count-in, the loop
  // and the preview keep one pulse.
  function pulse(E,t,meter){
    if(E!==App.E || !armed || !store.active || meter.inside%BEAT)return;
    music.tick(E,t,meter.inside===0);
  }
  App.Kids={get active(){return store.active;},get entering(){return switching && !store.active || awayShown;},init,enter,leave,dispatch,frame,play,pulse,confirmImport};
  // Android's back gesture (and Escape): the top-most thing open on the face closes, the larger effect room first, and
  // true says so; false when nothing was open, so the app may leave.
  App.Kids.back=()=>{
    if(!store.active || switching)return false;
    if(sound && !sound.hidden){soundPage(false,true);return true;}
    return !!App.KidsView.back();
  };
})();
