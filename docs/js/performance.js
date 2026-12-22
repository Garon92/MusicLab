/* Independent clip clocks, quantized launches and the replay: launches recorded in the launcher, played back and edited.
   The replay is stored as performance.take and chosen as the source "take". */
(() => {
  "use strict";
  const {h,btn} = App.UI;
  const limit = 8192;
  const int = (x,lo,hi,fallback) => Number.isFinite(x) ? App.clamp(Math.round(x),lo,hi) : fallback;
  const lane = (p=-1,start=0,offset=0) => ({p,start,offset});
  const memo = new WeakMap();
  let heads = [], pending = [], capture = null;
  // What the last recording of launches kept, said where it ends: a new object each time, so a stop can tell it is new.
  let took = { text: "" };
  const cleanEvent = (e,max) => e && Number.isInteger(e.t) && e.t >= 0 && e.t < 8 && Number.isInteger(e.p) && e.p >= -1 && e.p < 8
    ? {at:int(e.at,0,max-1,0),t:e.t,p:e.p,offset:int(e.offset,0,255,0)} : null;
  function normalize(events,steps) {
    const unique = new Map();
    for (const raw of events) {
      const e = cleanEvent(raw,steps);
      if (e) unique.set(e.at*8+e.t,e);
    }
    return Array.from(unique.values()).sort((a,b)=>a.at-b.at || a.t-b.t);
  }
  App.extendProject({load(P,raw) {
    const x = raw.performance || {}, t = x.take || {}, steps = int(t.steps,1,limit,16);
    P.performance = {
      source:["live","take"].includes(x.source) ? x.source : "arrangement",
      quant:["step","beat","bar"].includes(x.quant) ? x.quant : "bar",
      active:Array.from({length:8},(_,i)=>int(x.active?.[i],-1,7,-1)),
      loops:Array.from({length:8},(_,i)=>Array.from({length:8},(_,p)=>int(x.loops?.[i]?.[p],0,256,0))),
      bars:int(x.bars,1,64,4),
      take:{steps,origin:int(t.origin,0,0x7fffffff,0),events:normalize(Array.isArray(t.events) ? t.events.slice(0,limit*8) : [],steps)}
    };
  }});
  function length(P,ti,pi) {
    return P.performance?.loops[ti]?.[pi] || App.patSteps(P,pi);
  }
  function reset() { heads=[]; pending=[]; capture=null; }
  function start(P) { heads=P.performance.active.map(p=>lane(p)); pending=[]; }
  function quantSteps(P) { return ["bar","beat"].includes(P.performance.quant) ? P.performance.quant : 1; }
  function source(value) {
    const P=App.P, running=App.Seq.playing;
    if (P.performance.source === value) return;
    if (running) App.Seq.stop();
    P.performance.source=value;
    App.commit();
    if (running) App.Seq.play();
    App.Top.sync(); App.Mx.sync();
  }
  // A launch takes the transport over from the pattern and the song, and it lasts until the transport is stopped:
  // after that PLAY plays what the console shows again. A new session starts with nothing else running.
  function rest() {
    const S=App.P.performance;
    if (S.source !== "live") return false;
    S.source="arrangement"; App.touch(); App.Top.sync(); App.Mx.sync();
    return true;
  }
  function launch(tracks,p) {
    const P=App.P, S=P.performance, took=S.source !== "live", running=App.Seq.playing;
    if (S.source !== "live") { if (App.Seq.playing) App.Seq.stop(); S.active.fill(-1); }
    S.source="live";
    if (App.Seq.playing) {
      const due=App.Seq.nextGrid(quantSteps(P)).step;
      pending=pending.filter(e=>!tracks.includes(e.t));
      for (const t of tracks) pending.push({at:due,t,p,offset:0});
    }
    for (const t of tracks) S.active[t]=p;
    // A launch is playing, not editing: it is saved with the project but is not an undo step,
    // so a long session at the launcher leaves the edit history as it was.
    App.touch();
    if (!App.Seq.playing && p >= 0) App.Seq.play();
    App.Top.sync(); App.Mx.sync();
    // What was launched and when it starts, on the status line and in the launcher's strip, which covers it.
    const what=tracks.length===8 ? (p<0 ? "EVERY TRACK STOPS" : "COLUMN "+App.PATS[p]+" LAUNCHED ON EVERY TRACK")
      : tracks.map(t=>App.pad2(t+1)+" "+P.tracks[t].name).join(", ")+(p<0 ? " STOPS" : " / "+App.PATS[p]+" LAUNCHED");
    const q=quantSteps(P), when=running && !took ? " · ON THE NEXT "+(q===1 ? "STEP" : q.toUpperCase()) : App.Seq.playing ? " · LIVE HAS THE TRANSPORT · STOP ENDS IT" : "";
    App.UI.msg(what+when);
    const dialog=[...document.querySelectorAll("dialog.console-dialog[open]")].pop();
    if (dialog) App.Workspace.note(dialog,what+when);
  }
  function readTake(take,at) {
    let byTrack=memo.get(take);
    if (!byTrack) {
      byTrack=Array.from({length:8},()=>[]);
      take.events.forEach(e=>byTrack[e.t].push(e));
      memo.set(take,byTrack);
    }
    return byTrack.map(list=>{
      let lo=0,hi=list.length;
      while (lo<hi) { const mid=(lo+hi)>>1; if (list[mid].at<=at) lo=mid+1; else hi=mid; }
      const e=list[lo-1];
      return e ? lane(e.p,e.at,e.offset) : lane();
    });
  }
  function positions(P,banks,at) {
    return banks.map((c,t)=>{
      if(c.p<0)return null;
      const n=length(P,t,c.p), elapsed=at-c.start+c.offset;
      return {p:c.p,s:elapsed%n,n,pass:1+Math.floor(elapsed/n)};
    });
  }
  function frames(P,at,live=false) {
    const S=P.performance;
    if (S.source === "take") return positions(P,readTake(S.take,at),at);
    if (S.source !== "live") return null;
    if (!live) return positions(P,S.active.map(p=>lane(p)),at);
    if(heads.length!==8)start(P);
    if (capture && capture.from==null) {
      capture.from=at;
      heads.forEach((c,t)=>{ if (c.p>=0) capture.events.push({at:0,t,p:c.p,offset:(at-c.start+c.offset)%length(P,t,c.p)}); });
    }
    if (capture && at-capture.from>=limit) finish(at);
    for (const e of pending.filter(e=>e.at<=at)) {
      heads[e.t]=lane(e.p,at);
      if (capture) capture.events.push({...e,at:at-capture.from});
    }
    pending=pending.filter(e=>e.at>at);
    return positions(P,heads,at);
  }
  function transitions(P,at,live) {
    const S=P.performance;
    if(S.source==="arrangement")return [];
    if(at===0 || (S.source==="take" && at===S.take.steps))return [0,1,2,3,4,5,6,7];
    const clocks=S.source==="take" ? readTake(S.take,at) : live ? heads : [];
    return clocks.flatMap((c,i)=>c.start===at?[i]:[]);
  }
  // Stopping a recording keeps a launch still waiting for its bar, beat or step: it is in the replay where it will start.
  function settle() {
    if (!capture) return;
    if (capture.from==null || !pending.length) { finish(); return; }
    for (const e of pending) capture.events.push({...e,at:e.at-capture.from});
    finish(Math.max(...pending.map(e=>e.at))+1);
  }
  function record() {
    if (capture) { settle(); return; }
    if (App.P.performance.source !== "live") { App.P.performance.active.fill(-1); source("live"); }
    capture={from:null,events:[]};
    if (!App.Seq.playing) App.Seq.play();
  }
  function finish(end) {
    if (!capture) return;
    const c=capture; capture=null;
    // The scheduler works ahead of what is heard: a launch it has taken already belongs to the replay, though the stop
    // comes a moment before its bar.
    const last=c.events.reduce((n,e)=>Math.max(n,e.at),0);
    const at=end ?? Math.max(App.Seq.frame()?.absoluteStep ?? c.from,c.from+last)+1;
    // A replay ends on the launch grid, so it loops in time: the stop is rounded up to the next bar, beat or step.
    const unit=App.P.performance.quant==="bar"?App.spb(App.P):App.P.performance.quant==="beat"?App.beatSteps(App.P):1;
    const steps=int(Math.ceil((at-c.from)/unit)*unit,1,limit,1), events=c.from==null?[]:normalize(c.events.filter(e=>e.at<steps),steps);
    // Nothing launched or stopped while it recorded: the replay there was stays, and that is said.
    if (!events.length) { took={text:"NOTHING WAS LAUNCHED · THE REPLAY IS AS IT WAS"}; App.UI.msg(took.text); return; }
    App.P.performance.take={steps,origin:c.from,events};
    App.commit();
    const n=events.filter(e=>e.p>=0).length, stops=events.length-n;
    took={text:"REPLAY RECORDED · "+n+(n===1?" LAUNCH":" LAUNCHES")+(stops?" AND "+stops+(stops===1?" STOP":" STOPS"):"")+" IN "+steps+(steps===1?" STEP":" STEPS")+" · LIVE… › TRANSPORT › REPLAY PLAYS IT"};
    App.UI.msg(took.text);
  }
  const field = (label,control) => h("label.pf-field",null,h("span",{text:label}),control);
  function select(label,options,value,onchange) {
    const el=h("select",{"aria-label":label},options.map(([v,text])=>h("option",{value:v,text})));
    el.value=value;
    if (onchange) el.onchange=()=>onchange(el.value);
    return el;
  }
  const num=(label,min,max,value)=>h("input",{type:"number","aria-label":label,min,max,step:1,value,required:true});
  function open(initial="launcher") {
    const P=App.P,S=P.performance,node=App.Workspace.begin("Live performance"),body=h("div.dlg-body.pf-body"),stage=h("div.pf-stage");
    let tab=initial==="take"?"take":"launcher",focusT=P.sel.t,focusP=P.sel.p,update=()=>{};
    // A change of what PLAY plays says so. An empty replay would make it play nothing: it is refused, and why is said.
    const mode=select("Transport source",[["arrangement","Pattern / song"],["live","Live clips"],["take","Replay"]],S.source,v=>{
      if(v==="take" && !S.take.events.length){mode.value=S.source;App.Workspace.tell(node,"THE REPLAY HOLDS NO LAUNCH · RECORD LAUNCHES IN THE CLIP LAUNCHER FIRST");return;}
      source(v);
      App.Workspace.tell(node,v==="take"?"PLAY PLAYS THE REPLAY · REPLAY IN THE SONG ROW GOES BACK TO PATTERNS":v==="live"?"LIVE HAS THE TRANSPORT · CLICK A CLIP TO LAUNCH IT · STOP ENDS IT"
        :"PLAY PLAYS "+(App.Seq.songOn()?"THE SONG":"PATTERN "+App.PATS[P.sel.p])+" AGAIN");
    });
    const tabs=select("Performance view",[["launcher","Clip launcher"],["take","Edit replay"]],tab,v=>{tab=v;render();});
    const about=h("p.dlg-tip");
    body.append(h("div.pf-line",null,field("Transport",mode),field("View",tabs)),stage,about);
    function launcher() {
      const grid=h("div.pf-grid",{"aria-label":"Live clip launcher"}),cells=[];
      grid.append(h("span",{text:"SCENE"}));
      const indices=Array.from({length:8},(_,i)=>i);
      for (const p of indices) { const b=btn(App.PATS[p],"LAUNCH COLUMN "+App.PATS[p]+" ON EVERY TRACK",()=>launch(indices,p)); b.setAttribute("aria-label","Launch column "+App.PATS[p]+" on every track"); grid.append(b); }
      grid.append(h("span"));
      for (const t of indices) {
        grid.append(h("span.pf-track",{text:App.pad2(t+1)+" "+P.tracks[t].name}));
        for (const p of indices) {
          // The clip the loop field sets. A finger has no SHIFT: the clip's menu chooses it too, and the keyboard goes on to the field.
          const aim=()=>{focusT=t; focusP=p; loop.value=S.loops[t][p]; target.textContent=App.pad2(t+1)+"/"+App.PATS[p];};
          const b=btn(App.PATS[p],"LAUNCH CLIP · SHIFT-CLICK = SET ITS LOOP LENGTH · RIGHT-CLICK = MENU",e=>{
            aim();
            if (!e.shiftKey) launch([t],p);
            else App.Workspace.tell(node,"LOOP · STEPS NOW SETS "+App.pad2(t+1)+"/"+App.PATS[p]+" · NOTHING LAUNCHED");
            sync();
          });
          b.oncontextmenu=()=>App.UI.menu(b,[
            {label:"Launch",value:"launch",tip:"LAUNCH "+App.pad2(t+1)+"/"+App.PATS[p]+" ON ITS TRACK"+(App.Seq.playing?" AT THE NEXT "+(quantSteps(P)===1?"STEP":quantSteps(P).toUpperCase()):"")},
            {label:"Set its loop length",value:"loop",key:"SHIFT-CLICK",tip:"LOOP · STEPS BELOW SETS THIS CLIP · NOTHING IS LAUNCHED"}],v=>{
            aim(); sync();
            if(v==="launch"){launch([t],p);return;}
            App.Workspace.tell(node,"LOOP · STEPS NOW SETS "+App.pad2(t+1)+"/"+App.PATS[p]+" · NOTHING LAUNCHED");
            if(!App.UI.touch)loop.focus({preventScroll:true}); // the keyboard goes on to the field; a finger's keyboard stays down
          },{label:"Clip "+App.pad2(t+1)+"/"+App.PATS[p]});
          b.setAttribute("aria-label","Launch track "+(t+1)+" clip "+App.PATS[p]);
          b.classList.toggle("pf-filled",!!P.tracks[t].clips[p].length);
          cells.push({b,t,p}); grid.append(b);
        }
        {const stop=btn("","Stop track "+(t+1)+" at the launch boundary",()=>launch([t],-1),"sq");stop.setAttribute("aria-label","Stop track "+(t+1));grid.append(stop);}
      }
      const quant=select("Launch quantization",[["step","1 step"],["beat","1 beat"],["bar","1 bar"]],S.quant,v=>{S.quant=v;App.commit();});
      const loop=num("Clip loop · steps",0,256,S.loops[focusT][focusP]);
      loop.dataset.tip="THIS CLIP TURNS ROUND AFTER SO MANY STEPS · 0 = AS LONG AS ITS PATTERN · ALSO SHOWN IN THE EDITOR'S HEADER";loop.dataset.reset=0;
      const target=h("b",{text:App.pad2(focusT+1)+"/"+App.PATS[focusP],tip:"THE CLIP THE LOOP FIELD SETS · SHIFT-CLICK A CLIP IN THE GRID, OR SET ITS LOOP LENGTH IN ITS MENU, TO CHOOSE IT WITHOUT LAUNCHING IT"});
      loop.onchange=()=>{S.loops[focusT][focusP]=int(loop.valueAsNumber,0,256,0);loop.value=S.loops[focusT][focusP];App.commit();App.Ed.sync();App.Mx.sync();};
      const bars=num("Live export · bars",1,64,S.bars);
      bars.dataset.tip="HOW MANY BARS OF THE LAUNCHED CLIPS FILE › EXPORT AUDIO RENDERS WHILE A SESSION RUNS";bars.dataset.reset=4;
      bars.onchange=()=>{S.bars=int(bars.valueAsNumber,1,64,4);bars.value=S.bars;App.commit();};
      // Recording launches is red, and filled while it records; the strip under the grid counts what it has.
      const rec=btn("Record launches","RECORD THE CLIPS YOU LAUNCH AND STOP, AND WHEN · STOP RECORDING KEEPS THEM AS THE REPLAY",()=>{
        record();sync();
        App.Workspace.tell(node,capture?"RECORDING LAUNCHES · LAUNCH OR STOP CLIPS · STOP RECORDING KEEPS THEM AS THE REPLAY":took.text);
      },"rec");
      const said=h("output",{role:"status"});
      let recording=false;
      const halt=btn("Stop all","Stop the transport and end this launcher session · PLAY is the pattern or the song again",()=>{
        const was=!!capture;
        if(App.Seq.playing)App.playToggle();sync();said.textContent=(was?took.text+" · ":"")+"ALL TRACKS STOPPED · PLAY IS THE PATTERN OR THE SONG AGAIN";
      });
      function sync() {
        const frame=App.Seq.frame(App.heard());
        if(mode.value!==S.source)mode.value=S.source;
        for (const {b,t,p} of cells) {
          b.classList.toggle("pf-playing",!!(S.source==="live" && frame?.lanes?.[t]?.p===p));
          b.classList.toggle("pf-queued",!!pending.find(e=>e.t===t&&e.p===p));
          const pressed=String(S.source==="live" && S.active[t]===p);
          if(b.getAttribute("aria-pressed")!==pressed)b.setAttribute("aria-pressed",pressed);
        }
        if(App.UI.off(halt)===App.Seq.playing)App.UI.able(halt,App.Seq.playing,"NOTHING IS PLAYING · LAUNCH A CLIP FIRST");
        const label=capture?"Stop recording":"Record launches";
        if(rec.textContent!==label)rec.textContent=label;
        rec.classList.toggle("on",!!capture);
        rec.dataset.tip=capture?"STOP RECORDING · THE LAUNCHES BECOME THE REPLAY · THE CLIPS PLAY ON":"RECORD THE CLIPS YOU LAUNCH AND STOP, AND WHEN · STOP RECORDING KEEPS THEM AS THE REPLAY";
        // While it records, how far it has come; once it has stopped, by this button or the transport's stop, what it kept.
        if(capture){
          const f=App.Seq.frame(App.heard()),steps=f && capture.from!=null?Math.max(0,f.absoluteStep-capture.from+1):0,n=capture.events.length;
          const now="RECORDING LAUNCHES · "+steps+(steps===1?" STEP":" STEPS")+" · "+n+(n===1?" LAUNCH":" LAUNCHES")+(pending.length?" · "+pending.length+" QUEUED":"");
          if(said.textContent!==now)said.textContent=now;
          recording=true;
        } else if(recording){recording=false;said.textContent=took.text;}
      }
      stage.append(grid,h("div.pf-line",null,field("Launch on",quant),field("Loop of",target),field("Loop · steps",loop)),
        h("div.pf-line",null,rec,halt,field("Live export · bars",bars),said));
      update=sync;sync();
    }
    function arrangement() {
      const draft=S.take.events.map(e=>({...e})),steps=num("Replay length · steps",1,limit,S.take.steps);
      const list=h("select.pf-take-list",{size:7,"aria-label":"Launch events"}),at=num("Event step",1,limit,1),offset=num("Clip start offset",0,255,0);
      at.dataset.tip="WHEN THE LAUNCH HAPPENS, IN STEPS FROM THE START OF THE REPLAY";offset.dataset.tip="WHERE INSIDE THE CLIP THE LAUNCH STARTS, IN STEPS · 0 = ITS BEGINNING";offset.dataset.reset=0;
      const track=select("Event track",P.tracks.map((t,i)=>[i,App.pad2(i+1)+" "+t.name]),0);
      const clip=select("Event clip",[[-1,"Stop track"],...Array.from(App.PATS,(p,i)=>[i,"Clip "+p])],0);
      const status=h("output",{text:""});
      function draw(i=0) {
        list.replaceChildren(...draft.map((e,j)=>h("option",{value:j,text:"STEP "+String(e.at+1).padStart(4,"0")+"   "+App.pad2(e.t+1)+" "+P.tracks[e.t].name+"   "+(e.p<0?"STOP":"CLIP "+App.PATS[e.p]+"  +"+e.offset)})));
        list.selectedIndex=Math.min(i,draft.length-1); read(); ready();
      }
      // What needs an event says so while there is none: an empty take would make PLAY play nothing.
      function ready() {
        const none="NO EVENT SELECTED · ADD ONE OR PICK ONE IN THE LIST";
        App.UI.able(change,list.selectedIndex>=0,none);App.UI.able(drop,list.selectedIndex>=0,none);
        App.UI.able(apply,draft.length>0,"THE REPLAY HAS NO LAUNCH · ADD ONE ABOVE FIRST");
      }
      function read() {const e=draft[list.selectedIndex];if (e) {at.value=e.at+1;track.value=e.t;clip.value=e.p;offset.value=e.offset;}}
      list.onchange=()=>{read();ready();};
      function put(replace) {
        if (!at.reportValidity()||!offset.reportValidity()) return;
        const e={at:at.valueAsNumber-1,t:+track.value,p:+clip.value,offset:offset.valueAsNumber};
        if (replace && list.selectedIndex<0) return;
        if (replace) draft.splice(list.selectedIndex,1);
        const dup=draft.findIndex(x=>x.at===e.at&&x.t===e.t);if (dup>=0) draft.splice(dup,1);
        draft.push(e);draft.sort((a,b)=>a.at-b.at||a.t-b.t);
        steps.value=Math.max(+steps.value,e.at+1);draw(draft.indexOf(e));status.textContent="Edited";
      }
      const apply=btn("Apply replay","MAKE THIS REPLAY WHAT PLAY PLAYS · REPLAY IN THE SONG ROW GOES BACK TO THE PATTERNS",()=>{
        if (!steps.reportValidity()) return;
        if (draft.some(e=>e.at>=+steps.value)) {status.textContent="Move or remove events past the end first";return;}
        if (App.Seq.playing) App.Seq.stop();
        S.take={steps:+steps.value,origin:S.take.origin,events:normalize(draft,+steps.value)};S.source="take";App.commit();App.Top.sync();App.Mx.sync();mode.value="take";
        status.textContent="APPLIED · PLAY PLAYS THIS REPLAY · "+S.take.events.length+(S.take.events.length===1?" EVENT":" EVENTS")+" IN "+S.take.steps+" STEPS";
        App.Workspace.tell(node,status.textContent+" · REPLAY IN THE SONG ROW GOES BACK TO PATTERNS");
      },"confirm-action");
      const change=btn("Update","Replace selected event",()=>put(true));
      const drop=btn("Remove","Remove selected event",()=>{const i=list.selectedIndex;if(i>=0){draft.splice(i,1);draw(i);status.textContent="Edited";}});
      stage.append(list,h("div.pf-line",null,field("At · step",at),field("Track",track),field("Launch",clip),field("Offset · steps",offset)),
        h("div.pf-line",null,btn("Add","Insert a launch or stop",()=>put(false)),change,drop),
        h("div.pf-line",null,field("Replay length · steps",steps),apply,status));draw();update=()=>{};
      node.dirty=()=>tab==="take" && JSON.stringify(normalize(draft,+steps.value||1))!==JSON.stringify(S.take.events) && "THE EDITED REPLAY · APPLY REPLAY KEEPS IT";
    }
    function render() {
      stage.replaceChildren();node.dirty=null;if(tab==="take")arrangement();else launcher();
      about.textContent=tab==="take"?"THE REPLAY'S LAUNCHES AS A LIST · APPLY REPLAY MAKES IT WHAT PLAY PLAYS":"CLICK A CLIP = LAUNCH IT ON ITS TRACK · A TOP-ROW LETTER = THE WHOLE COLUMN";
    }
    node.classList.add("pf-dialog");node.append(body);render();node.showModal();
    const timer=setInterval(()=>{if(App.P!==P){node.close();return;}update();},100);
    node.addEventListener("close",()=>{
      clearInterval(timer);
      // Launches are made only here: leaving ends a recording of them, and what it kept is said first.
      const kept=App.P===P && capture ? (settle(),took.text+" · ") : "";
      // Leaving the launcher does not stop it: the console says so, and where to hand the transport back.
      if(App.P===P && S.source==="live" && App.Seq.playing)App.UI.msg(kept+"LAUNCHED CLIPS PLAY UNTIL YOU STOP · THEN PLAY IS THE PATTERN AGAIN · LIVE IN THE SONG ROW = BACK NOW");
      else if(App.P===P && S.source==="take")App.UI.msg(kept+"PLAY PLAYS THE REPLAY · CLICK REPLAY IN THE SONG ROW TO PLAY PATTERNS AGAIN");
      else if(App.P===P){rest();if(kept)App.UI.msg(kept.slice(0,-3));}
    },{once:true});
  }
  App.Live={open,length,start,reset,launch,rest,source,record,finish,frames,transitions,field,select,num,took:()=>took};
})();
