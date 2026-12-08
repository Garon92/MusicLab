/* The slot chain, captured launches, harmony, audio and curves share a musical ruler. */
(() => {
  "use strict";
  const {h,btn}=App.UI, copy=x=>JSON.parse(JSON.stringify(x)), limit=32;
  const pad=n=>String(n+1).padStart(2,"0"), label=(text,ctl)=>h("label.arr-field",null,text,ctl);
  const num=(name,min,max,value,step=1)=>h("input",{"aria-label":name,type:"number",min,max,step,value,required:true});
  const selector=(name,items)=>h("select",{"aria-label":name},items.map(([v,text])=>h("option",{value:v,text})));
  const row=(...items)=>h("div.arr-row",null,...items);
  const ranges=P=>App.Conductor.layout(P,P.chain);
  // A slot added, moved or taken out (keep) while a pattern loops on its own, or launched clips play, does not touch
  // what plays: the loop runs on and song mode stays as it was. Only while nothing plays does a first slot turn it on.
  function apply(P,draft,first,keep=false){
    const running=App.Seq.playing, restart=running && (!keep || App.Seq.songOn());
    if(restart)App.Seq.stop();
    const wasEmpty=!P.chain.length;
    for(const k of ["chain","arrangement","harmony","audio","performance","scenes","songCurves","pats","tracks"])if(draft[k])P[k]=draft[k];
    App.Conductor.settle(P); // a tempo or meter set on bar 1 is the project's own BPM and SIG
    if(!P.chain.length || wasEmpty)P.song=restart || !running ? Number(!!P.chain.length) : 0;
    App.Seq.startAt(App.clamp(first,0,Math.max(0,P.chain.length-1)));
    App.commit();App.refresh();
    if(restart)App.Seq.play();
  }
  const entries=P=>P.chain.map((p,old)=>({p,old}));
  function change(transform,start) {
    const P=App.P,draft=copy(P), order=entries(P);transform(order);
    try{App.Arrangement.relocate(draft,order);apply(P,draft,start(order),true);return true;}
    catch(e){App.UI.msg(e.message);return false;}
  }
  // What PLAY does after an edit of the chain, said with it: a mode that changed, a loop that goes on, a restart.
  const after=(P,wasOn,playing)=>!wasOn && App.Seq.songOn() ? " · SONG MODE ON · PLAY STARTS AT SLOT "+pad(App.Seq.start())
    : wasOn && !App.Seq.songOn() ? " · THE SONG IS EMPTY · PLAY LOOPS PATTERN "+App.PATS[P.sel.p]
    : !playing ? "" : App.Seq.songOn() ? " · THE SONG PLAYS FROM SLOT "+pad(App.Seq.start())
    : P.performance.source==="arrangement" ? " · PATTERN "+App.PATS[App.Seq.pat()]+" KEEPS LOOPING · SONG = PLAY THE SONG" : "";
  function insert(at,p) {
    const P=App.P, start=App.Seq.start(), i=Math.min(at,P.chain.length), wasOn=App.Seq.songOn(), playing=App.Seq.playing;
    if(P.chain.length>=limit){App.UI.msg("SONG IS FULL · 32 SLOTS");return;}
    if(change(order=>order.splice(i,0,{p}),()=>start ? start+Number(i<=start) : 0))App.UI.msg("ADDED "+App.PATS[p]+" TO SONG · SLOT "+pad(i)+after(App.P,wasOn,playing));
  }
  function move(from,to) {
    if(from===to || App.P.chain[from]==null)return;
    const start=App.Seq.start(), wasOn=App.Seq.songOn(), playing=App.Seq.playing, to2=Math.min(to,App.P.chain.length-1);
    if(change(order=>{const item=order.splice(from,1)[0];order.splice(Math.min(to,order.length),0,item);},order=>order.findIndex(e=>e.old===start)))
      App.UI.msg("SLOT "+pad(from)+" MOVED TO "+pad(to2)+after(App.P,wasOn,playing));
  }
  // Taking a slot out closes the gap: everything on the song ruler after it moves earlier with it.
  function remove(at) {
    if(App.P.chain[at]==null)return;
    const start=App.Seq.start(), wasOn=App.Seq.songOn(), playing=App.Seq.playing, rest=!!App.P.arrangement?.slots?.[at]?.rest, name=rest ? "EMPTY BARS" : App.PATS[App.P.chain[at]];
    if(change(order=>order.splice(at,1),()=>Math.max(0,start-Number(at<start))))App.UI.msg("SLOT "+pad(at)+" ("+name+") REMOVED FROM THE SONG"+after(App.P,wasOn,playing));
  }

  function chart(canvas,P,first,last,onPick,onMove) {
    const C=App.Conductor, slots=ranges(P), end=Math.max(slots.at(-1)?.end||0,App.SongCurves.end(P),App.AudioStudio.durationSteps(P),App.Arrangement.chordList(P).at(-1)?.end||0,
      P.performance.take.events.length ? P.performance.take.steps : 0,...P.arrangement.tempo.map(e=>e.at+1),...P.arrangement.meters.map(e=>e.at+1),1);
    const ctx=canvas.getContext("2d"),width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width||!height)return;
    const dpr=window.devicePixelRatio||1;canvas.width=width*dpr;canvas.height=height*dpr;ctx.scale(dpr,dpr);
    const margin=83,span=width-margin-3,rh=height/13, x=s=>margin+span*s/end;
    const rect=(a,b,y,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x(a),y,Math.max(1,x(b)-x(a)-1),h);};
    ctx.clearRect(0,0,width,height);ctx.font="10px 'IBM Plex Mono', monospace";App.lettering?.(ctx,()=>chart(canvas,P,first,last,onPick,onMove));ctx.textBaseline="middle";
    const line=(r,text)=>{ctx.fillStyle=App.C.t2;ctx.fillText(text,2,(r+.5)*rh,margin-4);ctx.fillStyle=App.C.ln2;ctx.fillRect(margin,(r+1)*rh-1,span,1);};
    line(0,"BARS");line(1,"SECTIONS");line(2,"CHORDS");P.tracks.forEach((t,i)=>line(i+3,t.name));line(11,"REPLAY / CUES");line(12,"TEMPO / METER");
    for(const s of P.arrangement.sections){const a=slots[s.first],b=slots[s.first+s.count-1];if(!a||!b)continue;rect(a.from,b.end,rh+1,rh-2,App.C.ln2);ctx.fillStyle=App.C.t1;ctx.fillText(s.name,x(a.from)+2,rh*1.5,Math.max(1,x(b.end)-x(a.from)-4));}
    for(const c of App.Arrangement.chordList(P))if(!c.ch.rest){
      rect(c.from,c.end,2*rh+1,rh-2,App.C.ln2);ctx.fillStyle=App.C.t1;ctx.fillText(App.NOTES[c.ch.root]+" "+c.ch.type,x(c.from)+2,2.5*rh,Math.max(1,x(c.end)-x(c.from)-4));
    }
    const thumbnails=new Map();
    for(const [i,s] of slots.entries()){
      ctx.fillStyle=App.C.ln3;ctx.fillRect(x(s.from),rh,1,rh*11);
      if(i>=first&&i<=last){ctx.fillStyle="rgba(245,185,81,.12)";ctx.fillRect(x(s.from),0,x(s.end)-x(s.from),height);}
      if(s.rest)continue;
      for(let ti=0;ti<8;ti++){
        const t=P.tracks[ti], y=(3+ti)*rh;
        const notes=t.clips[s.p], curves=Object.values(t.automation[s.p]), n=P.performance.loops[ti][s.p] || (s.offset?App.patSteps(P,s.p):s.end-s.from);
        if(notes.length){
          rect(s.from,s.end,y+1,rh*.4,App.C.ln2);
          let hits=thumbnails.get(notes);
          if(!hits){hits=new Float32Array(App.MAX_STEPS);for(const nt of notes)for(let j=nt.s;j<Math.min(hits.length,nt.s+nt.l);j++)hits[j]=Math.max(hits[j],nt.v);thumbnails.set(notes,hits);}
          for(let step=s.from;step<s.end;step++){
            const v=hits[(s.offset+step-s.from)%n];if(v)rect(step,step+1,y+1+rh*.15*(1-v),Math.max(2,rh*.19),App.C.t1);
          }
        }
        if(curves.length){
          const lane=curves[0], x0=Math.round(x(s.from)),x1=Math.round(x(s.end));
          ctx.strokeStyle=App.C.am;ctx.beginPath();
          for(let px=x0;px<=x1;px+=2){
            const step=((px-margin)/span*end-s.from+s.offset)%n, v=App.curveValue(lane,Math.max(0,step));
            const py=y+rh*(.94-.34*v);if(px===x0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
          }ctx.stroke();
        }
      }
    }
    for(const [ti,bank] of (P.songCurves||[]).entries()){
      const points=Object.values(bank)[0];if(!points)continue;
      const y=(3+ti)*rh;ctx.strokeStyle=App.C.am;ctx.beginPath();
      for(let px=0;px<=span;px+=2){const py=y+rh*(.94-.34*App.SongCurves.value(points,px/span*end));if(px)ctx.lineTo(margin+px,py);else ctx.moveTo(margin,py);}
      ctx.stroke();
    }
    for(const r of P.audio.regions)rect(r.at,C.step(P,C.time(P,r.at)+r.len*r.repeats),(3+r.track)*rh+rh*.49,rh*.28,r.mute?App.C.ln3:App.C.t3);
    for(const e of P.performance.take.events)rect(e.at,Math.min(end,e.at+1),rh*11+2,rh-4,e.p<0?App.C.t3:App.C.t2);
    for(const e of P.scenes?.cues||[])rect(e.at,e.at+1,rh*11+2,3,App.C.am);
    for(const e of [...P.arrangement.tempo,...P.arrangement.meters])rect(e.at,e.at+1,rh*12+2,rh-4,App.C.am);
    // Each change reads beside its mark: the BPM it sets (and a ramp), the meter it sets.
    const marks=new Map();for(const e of P.arrangement.tempo)marks.set(e.at,[+e.bpm.toFixed(2)+" BPM"+(e.ramp?" ramp":"")]);
    for(const e of P.arrangement.meters)marks.set(e.at,[...(marks.get(e.at)||[]),App.SIGS[e.sig].join("/")]);
    const ats=[...marks.keys()].sort((a,b)=>a-b);ctx.fillStyle=App.C.t1;
    ats.forEach((at,i)=>{const left=x(at+1)+2,right=i+1<ats.length?x(ats[i+1])-2:margin+span;if(right-left>12)ctx.fillText(marks.get(at).join(" · "),left,12.5*rh,right-left);});
    const stride=Math.max(1,Math.ceil((C.position(P,end).bar+1)/(span/48)));
    for(let b=0;C.barStart(P,b)<end;b+=stride){const a=C.barStart(P,b);ctx.fillStyle=App.C.t1;ctx.fillText(String(b+1),x(a)+2,rh*.5);}
    const locate=e=>{const at=(e.clientX-canvas.getBoundingClientRect().left-margin)/span*end;return slots.findIndex(s=>at>=s.from&&at<s.end);};
    canvas.onpointerdown=e=>{
      const i=locate(e);if(i<0 || e.button!==0)return;
      const section=e.offsetY>=rh && e.offsetY<rh*2 ? P.arrangement.sections.find(s=>i>=s.first&&i<s.first+s.count) : null;
      const a=section?.first ?? (i>=first&&i<=last?first:i), b=section?section.first+section.count-1:(i>=first&&i<=last?last:i);
      const start=e.clientX;canvas.setPointerCapture(e.pointerId);
      canvas.onpointerup=up=>{
        canvas.onpointerup=null;const j=locate(up);
        if(j>=0 && Math.abs(up.clientX-start)>5 && !up.shiftKey){if(j<a||j>b)onMove(a,b,j);return;}
        if(section && !up.shiftKey){onPick(a,false);onPick(b,true);}else onPick(i,up.shiftKey);
      };
      canvas.onpointercancel=()=>{canvas.onpointerup=null;};
    };
  }
  function open(startTab) {
    const P=App.P,D=copy(P), node=App.Workspace.begin("Song arrangement"), A=D.arrangement,C=App.Conductor;
    let first=App.clamp(App.Seq.start(),0,Math.max(0,D.chain.length-1)),last=first,anchor=first,dirty=false,tab=startTab==="conductor"?"map":startTab==="automation"?"automation":"song", resize;
    const body=h("div.dlg-body.song-editor"), center=h("div.arr-content"), summary=h("output.arr-summary"),status=h("output.arr-status",{role:"status"});
    const grid=h("div.song-slots",{role:"group","aria-label":"Song slots"}), cv=h("canvas.arr-timeline",{role:"img","aria-label":"Song timeline with sections, chords, eight tracks, the replay of recorded launches, scene cues, tempo and meter",tip:"CLICK = SELECT A SLOT · SHIFT-CLICK = A RANGE · DRAG A SECTION OR THE SELECTED RANGE = MOVE IT ACROSS ALL LANES"});
    const gap=selector("Insert position",[["after","After selection"],["before","Before selection"]]);
    const copies=num("Additional copies",1,31,1), blank=num("Empty · bars",1,16,4), cut=num("Split · bar",2,8192,2);
    const name=h("input",{type:"text",maxlength:32,placeholder:"Name","aria-label":"Section name"});
    const sections=selector("Named section",[]),sectionPicker=label("Section",sections);
    const at=num("Conductor bar",1,8192,1),tempo=num("Conductor BPM",40,300,D.bpm,.01);
    const shape=selector("Tempo transition",[["hold","Hold"],["ramp","Ramp to the next change"]]);const signature=selector("Conductor meter",App.SIGS.map((v,i)=>[i,v.join("/")]));signature.value=D.sig;
    const tempoList=selector("Tempo changes",[]),meterList=selector("Meter changes",[]);
    tempoList.size=4;meterList.size=4;
    // A button that cannot act now says why (data-why), in the strip under the pointer and on a press.
    const button=(text,hint,fn,enabled=true,why="")=>{const b=btn(text,hint,fn);b.disabled=!enabled;if(!enabled)b.dataset.why=why;return b;};
    const select=(i,shift=false)=>{if(shift){first=Math.min(i,anchor);last=Math.max(i,anchor);}else first=last=anchor=i;render();};
    const current=()=>entries(D), where=()=>D.chain.length?(gap.value==="before"?first:last+1):0;
    // Each edit of the draft says what it did, and that Apply arrangement keeps it.
    const keeps=" · Apply arrangement keeps it", named=(a,b)=>(a===b?"Slot "+pad(a):"Slots "+pad(a)+"–"+pad(b));
    function edit(order,a,b=a,said="") {
      if(order.length>limit){status.textContent="Song holds 32 slots.";return;}
      // The selection always names slots that exist, whatever range the edit asked to select.
      try{App.Arrangement.relocate(D,order);const top=Math.max(0,D.chain.length-1);dirty=true;first=anchor=App.clamp(a,0,top);last=App.clamp(b,first,top);status.textContent=said && said+keeps;render();}
      catch(e){status.textContent=e.message;}
    }
    function dragRange(a,b,target){
      const order=current(),count=b-a+1,chunk=order.splice(a,count);
      const at=target<a?target:target-count+1;
      order.splice(at,0,...chunk);edit(order,at,at+count-1,named(a,b)+" moved to "+pad(at));
    }
    function add(p){const list=current(), i=where();list.splice(i,0,{p});edit(list,i,i,"Pattern "+App.PATS[p]+" inserted at slot "+pad(i));}
    function shift(by){const list=current(), n=last-first+1, i=first+by, was=named(first,last);list.splice(i,0,...list.splice(first,n));edit(list,i,i+n-1,was+" moved "+(by<0?"earlier":"later"));}
    function mark(){
      const title=name.value.trim();if(!title){name.focus();status.textContent="Enter a section name.";return;}
      A.sections=A.sections.filter(s=>s.first+s.count<=first || s.first>last);A.sections.push({name:title,first,count:last-first+1});
      A.sections.sort((a,b)=>a.first-b.first);dirty=true;render();status.textContent=named(first,last)+" named "+title+keeps;
    }
    // Meter changes are stored in steps. Setting, changing or removing one alters the width of the bars after it,
    // so each later change goes back onto the bar number it was on; left where it was, it would cut a bar short.
    const laterMeters=from=>A.meters.filter(m=>m.at>from).map(m=>({sig:m.sig,bar:C.position(D,m.at).bar}));
    function setMeters(head,bar,later) {
      // Tempo points are stored in steps too: each goes back onto its bar (and its place inside it) once the bars moved.
      const before=A.meters, tempoBefore=A.tempo, anchored=A.tempo.map(t=>({...t,...(p=>({bar:p.bar,inside:p.inside}))(C.position(D,t.at))}));
      A.meters=head;
      for(const m of later){bar=Math.max(m.bar,bar+1);A.meters=[...A.meters,{at:C.barStart(D,bar),sig:m.sig}];}
      A.tempo=anchored.map(({bar,inside,...t})=>({...t,at:Math.min(65536,C.barStart(D,bar)+inside)})).sort((a,b)=>a.at-b.at);
      if(A.meters.every(m=>m.at<=65536))return true;
      A.meters=before;A.tempo=tempoBefore;status.textContent="Change exceeds the conductor timeline.";return false;
    }
    function setCue(type) {
      if(!at.reportValidity() || type==="tempo"&&!tempo.reportValidity())return;
      const bar=at.valueAsNumber-1,step=C.barStart(D,bar);
      if(step>65536){status.textContent="Change exceeds the conductor timeline.";return;}
      if(type==="tempo")A.tempo=[...A.tempo.filter(m=>m.at!==step),{at:step,bpm:tempo.valueAsNumber,ramp:shape.value==="ramp"}].sort((a,b)=>a.at-b.at);
      else if(!setMeters([...A.meters.filter(m=>m.at<step),{at:step,sig:+signature.value}],bar,laterMeters(step)))return;
      dirty=true;render();
      status.textContent=(type==="tempo"?+tempo.valueAsNumber.toFixed(2)+" BPM":App.SIGS[+signature.value].join("/"))+" from bar "+(bar+1)+keeps;
    }
    function delCue(type,sel){
      if(sel.selectedIndex<0)return;
      const gone=+sel.value,bar=C.position(D,gone).bar+1;
      if(type==="tempo")A.tempo=A.tempo.filter(e=>e.at!==gone);
      else{const head=A.meters.filter(m=>m.at<gone),last=head.at(-1);if(!setMeters(head,last?C.position(D,last.at).bar:-1,laterMeters(gone)))return;}
      dirty=true;render();
      status.textContent=(type==="tempo"?"Tempo":"Meter")+" change at bar "+bar+" deleted"+keeps;
    }
    function listCues(type,sel){
      const before=sel.value;
      sel.replaceChildren(...A[type].map(e=>h("option",{value:e.at,text:"Bar "+(C.position(D,e.at).bar+1)+"  ·  "+(type==="tempo"?+e.bpm.toFixed(2)+" BPM  "+(e.ramp?"ramp to next":"hold"):App.SIGS[e.sig].join("/"))})));
      if([...sel.options].some(e=>e.value===before))sel.value=before;
    }
    function loadCue(type,sel){const e=A[type].find(c=>c.at===+sel.value);if(!e)return;at.value=C.position(D,e.at).bar+1;if(type==="tempo"){tempo.value=e.bpm;shape.value=e.ramp?"ramp":"hold";}else signature.value=e.sig;}
    const drops={};
    const pickable=(type,sel)=>drops[type] && App.UI.able(drops[type],sel.selectedIndex>=0,A[type].length?"NO "+(type==="tempo"?"TEMPO":"METER")+" CHANGE PICKED · CLICK ONE IN THE LIST":"NO "+(type==="tempo"?"TEMPO":"METER")+" CHANGE YET · SET ONE ABOVE");
    tempoList.onchange=()=>{loadCue("tempo",tempoList);pickable("tempo",tempoList);};meterList.onchange=()=>{loadCue("meters",meterList);pickable("meters",meterList);};
    const save=btn("Apply arrangement","Apply all timeline edits as one undo step",()=>{
      // A slot of empty bars is stored as pattern A and stands for no pattern: selecting it leaves the editor where it is.
      if(App.P!==P){node.close();return;}apply(P,D,Math.min(App.Seq.start(),Math.max(0,D.chain.length-1)));if(P.chain[first]!=null && !P.arrangement.slots?.[first]?.rest)App.select(P.sel.t,P.chain[first]);node.close();
      const map=P.arrangement.tempo.length+P.arrangement.meters.length;
      App.UI.msg("ARRANGEMENT APPLIED · "+P.chain.length+(P.chain.length===1?" SLOT":" SLOTS")+(map?" · TEMPO / METER MAP: "+map+(map===1?" CHANGE":" CHANGES")+" AFTER BAR 1":"")+" · UNDO REVERTS");
    },"confirm-action");
    const tabs=[["song","Arrangement","THE SONG'S SLOTS · INSERT, MOVE, REPEAT, NAME AND SPLIT THEM"],["map","Tempo & meter","TEMPO AND METER CHANGES, EACH FROM A BAR ON"],
      ["automation","Song automation","CURVES ALONG THE WHOLE SONG · IN SONG MODE THEY OVERRIDE A CLIP'S CURVES"]].map(([id,title,hint])=>{
      const b=button(title,hint,()=>{if(tab!==id)status.textContent="";tab=id;render();});b.dataset.section=id;return b;
    });
    function render(){
      for(const b of tabs)b.setAttribute("aria-pressed",String(b.dataset.section===tab));
      const slots=ranges(D), end=slots.at(-1)?.end||0, n=D.chain.length, selection=n?last-first+1:0;
      const secs=Math.round(C.time(D,end));
      const reach=C.position(D,end),bars=reach.bar+Number(reach.inside>0); // a bar begun counts, as under the song row
      summary.textContent=n+" / 32 slots · "+bars+(bars===1?" bar":" bars")+" · "+Math.floor(secs/60)+":"+String(secs%60).padStart(2,"0");save.disabled=!dirty;save.dataset.why=dirty?"":"NOTHING CHANGED YET · EDIT THE SONG ABOVE FIRST";
      center.replaceChildren();center.classList.remove("song-envelope-controls");
      if(tab==="song"){
        grid.replaceChildren();
        for(const [i,s] of slots.entries()){
          const b=button("", "Select slot · Shift-click a range",e=>{select(i,e.shiftKey);grid.children[i]?.focus({preventScroll:true});});
          b.className="bt arr-slot";b.setAttribute("aria-label","Slot "+pad(i)+", "+(s.rest?"empty":"pattern "+App.PATS[s.p]));
          b.setAttribute("aria-pressed",String(i>=first&&i<=last));b.append(h("small",{text:pad(i)}),h("b",{text:s.rest?"—":App.PATS[s.p]}));grid.append(b);
          // A finger has no SHIFT: a slot's menu ends the range there.
          b.oncontextmenu=()=>App.UI.menu(b,[{label:"Select slots "+pad(Math.min(anchor,i))+"–"+pad(Math.max(anchor,i)),value:"range",key:"SHIFT-CLICK",tip:"SLOTS "+pad(Math.min(anchor,i))+" TO "+pad(Math.max(anchor,i))+" SELECTED TOGETHER · WHAT ARRANGE DOES NEXT WORKS ON ALL OF THEM",disabled:anchor===i,why:"THE RANGE STARTS AT THIS SLOT · ANOTHER SLOT'S MENU ENDS IT THERE"}],()=>{select(i,true);grid.children[i]?.focus({preventScroll:true});},{label:"Slot "+pad(i)});
        }
        if(!n)grid.append(h("span.arr-empty",{text:"Empty song · insert a pattern or empty bars"}));
        sections.replaceChildren(h("option",{value:"",text:"Select section"}),...A.sections.map((s,i)=>h("option",{value:i,text:s.name+" · "+pad(s.first)+"–"+pad(s.first+s.count-1)})));
        const selected=A.sections.findIndex(s=>s.first===first && s.count===selection);if(selected>=0)sections.value=selected;
        sections.onchange=()=>{const s=A.sections[+sections.value];if(sections.value!==""&&s){first=anchor=s.first;last=first+s.count-1;name.value=s.name;render();}};
        const full="THE SONG HOLDS 32 SLOTS · REMOVE ONE FIRST", none=n?"":"THE SONG IS EMPTY · INSERT A PATTERN FIRST";
        const bank=h("div.arr-bank",{role:"group","aria-label":"Insert pattern"},...Array.from(App.PATS,(v,i)=>button(v,"Insert pattern "+v,()=>add(i),n<limit,full)));
        const played=App.songPatterns(D);
        const unused=D.pats.findIndex((pat,i)=>pat.bars===1 && !played.includes(i) && !D.tracks.some(t=>t.clips[i].length||Object.keys(t.automation[i]).length));
        center.append(grid,row(gap,bank,label("Empty · bars",blank),button("Insert empty bars","Insert empty bars at the insert position · what follows moves later",()=>{
          if(blank.reportValidity()){const list=current(),i=where();list.splice(i,0,{p:0,rest:true,bars:+blank.value});edit(list,i,i,blank.value+(+blank.value===1?" empty bar":" empty bars")+" inserted at slot "+pad(i));}
        },n<limit,full)),row(h("b",{text:n?"Slot "+pad(first)+(last!==first?"–"+pad(last):""):"No slots"}),
          button("Earlier","Move the selected slots one place earlier, with everything on them",()=>shift(-1),first>0,none||"THE SELECTION IS AT THE START OF THE SONG"),
          button("Later","Move the selected slots one place later, with everything on them",()=>shift(1),last<n-1,none||"THE SELECTION IS AT THE END OF THE SONG"),
          button("Remove","Take the selected slots out of the song · what follows moves earlier",()=>{const list=current(),was=named(first,last);list.splice(first,selection);edit(list,Math.max(0,Math.min(first,list.length-1)),undefined,was+" removed");},!!n,none),
          button("Make variation","Copy this slot's pattern to a free pattern, so this slot can change on its own",()=>{
            const src=D.chain[first];D.pats[unused]=copy(D.pats[src]);for(const t of D.tracks){t.clips[unused]=copy(t.clips[src]);t.automation[unused]=copy(t.automation[src]);}
            for(const loops of D.performance.loops)loops[unused]=loops[src];D.chain[first]=unused;dirty=true;render();
            status.textContent="Slot "+pad(first)+" now plays pattern "+App.PATS[unused]+", a copy of "+App.PATS[src]+keeps;
          },selection===1 && !slots[first].rest && unused>=0,none||(selection!==1?"SELECT ONE SLOT":slots[first].rest?"EMPTY BARS HAVE NO PATTERN TO COPY":"NO FREE PATTERN · EVERY ONE IS IN THE SONG OR HOLDS NOTES")),label("Added copies",copies),button("Repeat range","Repeat the selected slots, with everything on them, right after them",()=>{
            if(!copies.reportValidity())return;const list=current(),span=list.slice(first,last+1),extra=[],was=named(first,last);
            for(let k=0;k<+copies.value;k++)extra.push(...span);list.splice(last+1,0,...extra);edit(list,last+1,last+extra.length,was+" repeated "+copies.value+(+copies.value===1?" time":" times"));
          },selection>0 && n+selection*Number(copies.value)<=limit,none||"THE COPIES WOULD PASS 32 SLOTS")),row(sectionPicker,label("Name",name),button("Name range","Name the selected slots as one section",mark,!!selection,none),label("Split · bar",cut),
          button("Split slot","Cut the selected slot in two at this bar of the song",()=>{
            const s=slots[first],mid=C.barStart(D,+cut.value-1),left=mid-s.from;
            if(!cut.reportValidity()||left<=0||mid>=s.end){status.textContent="Choose a bar inside the selected slot.";return;}
            const list=current(),was=first;list.splice(first,1,{...list[first],len:left},{...list[first],skip:left,len:s.end-mid});edit(list,first,first,"Slot "+pad(was)+" split at bar "+cut.value);
          },selection===1 && n<limit,none||(selection!==1?"SELECT ONE SLOT":full))));
      }else if(tab==="automation"){
        App.SongCurves.editor(center,D,()=>{dirty=true;save.disabled=false;save.dataset.why="";requestAnimationFrame(()=>chart(cv,D,first,last,select,dragRange));});
      }else{
        listCues("tempo",tempoList);listCues("meters",meterList);
        drops.tempo=button("Delete tempo","Delete the tempo change picked in the list",()=>delCue("tempo",tempoList));drops.meters=button("Delete meter","Delete the meter change picked in the list",()=>delCue("meters",meterList));
        pickable("tempo",tempoList);pickable("meters",meterList);
        center.append(row(label("At · bar",at),label("BPM",tempo),label("Transition",shape),button("Set tempo","Set the BPM from this bar · a ramp glides to the next tempo change",()=>setCue("tempo")),label("Meter",signature),button("Set meter","Set the meter from this bar",()=>setCue("meters"))),
          h("div.arr-maps",null,h("div",null,label("Tempo changes",tempoList),drops.tempo),h("div",null,label("Meter changes",meterList),drops.meters)));
      }
      requestAnimationFrame(()=>chart(cv,D,first,last,select,dragRange));
    }
    copies.oninput=render;
    body.append(h("h2",{text:"Song arrangement"}),summary,cv,h("p.dlg-tip",{text:"THE SONG FROM ITS PATTERNS · BRIGHT = NOTES · DIM = AUDIO · AMBER = CURVES, CUES, TEMPO"}),h("div.arr-tabs",{role:"group","aria-label":"Arrangement view"},...tabs),center,status,h("div.dlg-buttons",null,btn("Cancel","Discard pending arrangement edits",()=>node.close()),save));
    node.dirty=()=>dirty && "THE ARRANGEMENT EDITS · APPLY ARRANGEMENT KEEPS THEM";
    node.classList.add("arr-dialog","arr-full");node.append(body);render();node.showModal();
    resize=new ResizeObserver(()=>chart(cv,D,first,last,select,dragRange));resize.observe(cv);node.addEventListener("close",()=>resize.disconnect(),{once:true});
  }
  App.Song={open,insert,move,remove};
})();
