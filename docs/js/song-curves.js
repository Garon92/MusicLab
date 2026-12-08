/* Absolute automation on the song ruler. Split segments retain their curvature. */
(() => {
  "use strict";
  const {h,btn}=App.UI, {clamp}=App, maxTime=65536, maxPoints=2048;
  const tidy=x=>Math.round(x*1e6)/1e6;
  function clean(points) {
    const sorted=new Map();
    for(const p of (Array.isArray(points)?points:[]).slice(0,maxPoints)){
      if(!p || !Number.isFinite(p.s) || !Number.isFinite(p.v))continue;
      const s=clamp(Math.round(p.s),0,maxTime);
      sorted.set(s,{s,v:clamp(p.v,0,1),bend:Number.isFinite(p.bend)?clamp(p.bend,-1,1):0,
        ...(p.hold?{hold:true}:{}),...(Number.isFinite(p.in)?{in:clamp(p.in,0,1)}:{})});
    }
    return [...sorted.values()].sort((a,b)=>a.s-b.s);
  }
  App.extendProject({load(P,raw){
    P.songCurves=Array.from({length:8},(_,i)=>{
      const bank={};
      for(const k of App.automationKeys){const points=clean(raw.songCurves?.[i]?.[k]);if(points.length)bank[k]=points;}
      return bank;
    });
  }});
  function index(points,s){
    let lo=0,hi=points.length;
    while(lo<hi){const m=(lo+hi)>>1;if(points[m].s<=s)lo=m+1;else hi=m;}
    return lo-1;
  }
  function value(points,s,left=false){
    const i=index(points,s),a=points[i],b=points[i+1];
    if(!a)return b.in??b.v;
    if(left && a.s===s)return points[i-1]?.hold?points[i-1].v:a.in??a.v;
    if(!b || a.hold)return a.v;
    const x=(s-a.s)/(b.s-a.s);
    return a.v+((b.in??b.v)-a.v)*(x+a.bend*x*(1-x));
  }
  const end=P=>Math.max(0,...(P.songCurves||[]).flatMap(bank=>Object.values(bank).map(l=>l.at(-1)?.s||0)));
  // The engine, MIDI writer and macro rack accept local clip coordinates. Compile
  // one window at a time so the song ruler can cross any clip or slot boundary.
  function schedule(E,P,ti,clip,step,at,t,next,enabled){
    const track=P.tracks[ti], bank=enabled && P.songCurves?.[ti], keys=bank && Object.keys(bank);
    if(!keys?.length){E.automate?.(ti,track,clip,step,t,next);return;}
    const divisions=keys.some(k=>bank[k][index(bank[k],at)]?.bend)?4:1;
    for(let j=0;j<divisions;j++){
      const a=j/divisions,b=(j+1)/divisions,lanes={};
      for(const k of App.automationKeys){
        const p=bank[k], c=clip?.[k]; if(!p && !c)continue;
        const get=(x,left)=>p?value(p,at+x,left):App.curveValue(c,step+x,0,left?"left":"right");
        const initial=get(a,false),last=get(b,false),incoming=get(b,true);
        lanes[k]={mode:p?(p[index(p,at+a)]?.hold?"step":"linear"):App.curveShape(c,step+a),
          points:[{s:0,v:initial},{s:1,v:last,in:incoming}]};
      }
      E.automate?.(ti,track,lanes,0,t+(next-t)*a,t+(next-t)*b);
    }
  }
  // Reconstruct a range from exact boundary values and the quadratic midpoint.
  // A distinct incoming value preserves instantaneous jumps at splice points.
  function splice(points,parts){
    if(!points.length)return [];
    const result=new Map(),last=points.at(-1).s;
    let previous;
    for(const part of parts){
      const from=part.from,to=part.to, scale=part.scale||1;
      if(from==null){
        const v=previous??value(points,parts.find(p=>p.from!=null)?.from||0);
        result.set(to,{s:to,v,hold:true,bend:0});previous=v;continue;
      }
      const right=Number.isFinite(part.len)?from+part.len:Math.max(from,last);
      const bounds=[from,...points.filter(p=>p.s>from && p.s<right).map(p=>p.s),...(right>from?[right]:[])];
      for(let i=0;i<bounds.length;i++){
        const a=bounds[i],b=bounds[i+1],s=to+Math.round((a-from)*scale),v=value(points,a),original=points[index(points,a)];
        const incoming=i===0 && previous!=null?previous:value(points,a,true);
        const p={s,v,bend:0};
        if(Math.abs(incoming-v)>1e-7)p.in=incoming;
        if(b!=null){
          const stop=value(points,b,true);
          if(original?.hold)p.hold=true;
          else if(Math.abs(stop-v)>1e-8)p.bend=clamp(tidy(4*(value(points,(a+b)/2)-v)/(stop-v)-2),-1,1);
        }
        result.set(s,p);
      }
      previous=value(points,right,true);
    }
    if(result.size>maxPoints || [...result.keys()].some(s=>s>maxTime))throw Error("Automation exceeds the song lane capacity.");
    return [...result.values()].sort((a,b)=>a.s-b.s);
  }
  function relocate(P,parts){
    return (P.songCurves||[]).map(bank=>Object.fromEntries(Object.entries(bank).map(([k,p])=>[k,splice(p,parts)])));
  }
  function editRange(points,a,b,copies,stretch){
    if(!(b>a))throw Error("Choose a range with a positive length.");
    const parts=[{from:0,to:0,len:a}];let offset=a;
    for(let i=0;i<copies;i++){parts.push({from:a,to:offset,len:b-a,scale:stretch});offset+=Math.round((b-a)*stretch);}
    parts.push({from:b,to:offset,len:Infinity});return splice(points,parts);
  }
  const field=(label,ctl)=>h("label.arr-field",null,label,ctl);
  const num=(name,value,min,max,step=1)=>h("input",{type:"number","aria-label":name,value,min,max,step,required:true});
  function editor(host,D,changed){
    host.classList.add("song-envelope-controls");
    // A lane is named as the clip's lane of the same control is (automation.js), and opens on the selected track's first lane.
    let ti=D.sel.t,key=App.automationKeys.find(k=>D.songCurves[ti][k])||"vol",picked=null,span=Math.min(maxTime,Math.max(App.spb(D)*4,App.Conductor.layout(D,D.chain).at(-1)?.end||0,end(D)));
    const label=(k,i=ti)=>App.Automation?.label(k,i)||k, count=(i,k)=>D.songCurves[i][k]?.length||0, lanes=i=>Object.keys(D.songCurves[i]).length;
    const track=h("select",{"aria-label":"Automation track"}), target=h("select",{"aria-label":"Song automation target"});
    // Both lists say where the points are, so a lane can be found again to change it or to clear it.
    function lists(){
      track.replaceChildren(...D.tracks.map((t,i)=>h("option",{value:i,text:App.pad2(i+1)+" "+t.name+(lanes(i)?" · "+lanes(i)+(lanes(i)===1?" lane":" lanes"):"")})));track.value=ti;
      const keys=App.automationKeys.filter(k=>k!=="cutoff" || D.tracks[ti].kind!=="kit" || count(ti,k));
      if(!keys.includes(key))key="vol";
      target.replaceChildren(...keys.map(k=>h("option",{value:k,text:label(k)+(count(ti,k)?" · "+count(ti,k)+(count(ti,k)===1?" point":" points"):"")})));target.value=key;
    }
    const canvas=h("canvas.song-curve-plot",{tabindex:0,role:"application","aria-label":"Song envelope. Click to add, drag a point, right-click to delete."});
    const view=num("View · steps",span,1,maxTime), pos=num("Point · step",0,0,maxTime),level=num("Point value · %",50,0,100,.1), bend=num("Outgoing bend · %",0,-100,100);
    const mode=h("select",{"aria-label":"Outgoing interpolation"},[h("option",{value:"curve",text:"Ramp"}),h("option",{value:"hold",text:"Hold"})]);
    const start=num("Range from · step",0,0,maxTime),stop=num("Range to · step",Math.min(App.spb(D),span),1,maxTime),repeat=num("Additional copies",1,1,31),scaled=num("Stretched length · steps",stop.value,1,maxTime);
    const status=h("output.arr-status",{role:"status"}), read=h("output.arr-status");
    const points=()=>D.songCurves[ti][key]||[];
    const set=ps=>{const was=count(ti,key);if(ps.length)D.songCurves[ti][key]=ps;else delete D.songCurves[ti][key];if(was!==ps.length)lists();changed();};
    const row=(...children)=>h("div.arr-row",null,...children);
    const parsePoint=()=>({s:+pos.value,v:+level.value/100,bend:+bend.value/100,...(mode.value==="hold"?{hold:true}:{})});
    function draw(){
      const r=canvas.getBoundingClientRect();if(!r.width || !r.height)return;
      const d=devicePixelRatio||1;canvas.width=Math.round(r.width*d);canvas.height=Math.round(r.height*d);
      const g=canvas.getContext("2d");g.scale(d,d);const w=r.width,ht=r.height;
      const x=s=>9+(w-18)*s/span,y=v=>ht-19-(ht-28)*v;
      const ps=points(), active=picked==null?null:ps.find(p=>p.s===picked);
      g.fillStyle=App.C.r1;g.fillRect(0,0,w,ht);g.font="10px 'IBM Plex Mono',monospace";App.lettering?.(g,draw);
      const n=App.Conductor.position(D,span).bar+1,stride=Math.max(1,Math.ceil(n/(w/68)));
      for(let bar=0;bar<n;bar+=stride){const s=App.Conductor.barStart(D,bar);g.fillStyle=App.C.ln2;g.fillRect(x(s),4,1,ht-20);g.fillStyle=App.C.t2;const t="BAR "+(bar+1);if(x(s)+3+g.measureText(t).width<w)g.fillText(t,x(s)+3,ht-4);}
      if(ps.length){g.strokeStyle=App.C.t1;g.lineWidth=2;g.beginPath();for(let px=0;px<=w-18;px++){const yy=y(value(ps,span*px/(w-18)));if(px)g.lineTo(9+px,yy);else g.moveTo(9,yy);}g.stroke();}
      for(const p of ps){if(p.s>span)break;g.fillStyle=p.s===picked?App.C.am:App.C.t1;g.fillRect(x(p.s)-3,y(p.v)-3,7,7);}
      const at=s=>{const m=App.Conductor.position(D,s);return "bar "+(m.bar+1)+"."+(Math.floor(m.inside/m.beatSteps)+1)+"."+(m.inside%m.beatSteps+1);};
      // The value in the unit of what it moves (Hz, dB, pan), as the clip's lane reads it.
      const unit=v=>{const t=App.Automation?.say(key,v);return t && !/%$/.test(t)?" = "+t:"";};
      read.textContent=ps.length+(ps.length===1?" point · ":" points · ")+(active?at(active.s)+" · step "+active.s+" · "+(active.v*100).toFixed(1)+"%"+unit(active.v):"click to add a point");
    }
    function focusPoint(p){picked=p?.s??null;if(p){pos.value=p.s;level.value=tidy(p.v*100);bend.value=tidy(p.bend*100);mode.value=p.hold?"hold":"curve";}
      App.UI.able(drop,picked!==null,points().length?"NO POINT SELECTED · CLICK ONE ON THE PLOT":"THIS LANE HAS NO POINT YET · CLICK THE PLOT TO ADD ONE");
      App.UI.able(clear,points().length>0,"THIS LANE HAS NO POINT YET · NOTHING TO CLEAR");draw();}
    function put(p,old=picked){
      const ps=points().filter(k=>k.s!==old && k.s!==p.s);
      if(ps.length>=maxPoints){status.textContent="Maximum 2048 points per lane.";return;}
      set([...ps,p].sort((a,b)=>a.s-b.s));focusPoint(p);
    }
    const where=s=>{const m=App.Conductor.position(D,s);return "bar "+(m.bar+1)+"."+(Math.floor(m.inside/m.beatSteps)+1)+"."+(m.inside%m.beatSteps+1);};
    function del(){if(picked===null)return;const s=picked;set(points().filter(p=>p.s!==s));focusPoint(null);status.textContent="Point at "+where(s)+" deleted · Apply arrangement keeps it";}
    // A click lands on the grid the value field shows: tenths of a percent.
    const coord=e=>{const r=canvas.getBoundingClientRect();return {s:clamp(Math.round((e.clientX-r.left-9)/(r.width-18)*span),0,span),v:clamp(Math.round((r.bottom-e.clientY-19)/(r.height-28)*1000)/1000,0,1)};};
    let drag=null;
    canvas.onpointerdown=e=>{
      if(e.button!==0 && e.button!==2)return;
      const at=coord(e),r=canvas.getBoundingClientRect(),best=points().find(p=>Math.abs(p.s-at.s)*(r.width-18)/span<9 && Math.abs(p.v-at.v)*(r.height-28)<10);
      if(e.button===2){if(best){focusPoint(best);del();}return;}
      canvas.setPointerCapture(e.pointerId);
      if(best)focusPoint(best);else put({...at,bend:0},null);
      drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    };
    canvas.oncontextmenu=e=>e.preventDefault();
    canvas.onpointermove=e=>{
      if(!drag || e.pointerId!==drag.id || Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y)<2)return;
      const ps=points(),i=ps.findIndex(p=>p.s===picked);if(i<0)return;
      // A dragged point stops beside its neighbours instead of replacing them.
      const at=coord(e);at.s=clamp(at.s,(ps[i-1]?.s ?? -1)+1,(ps[i+1]?.s ?? maxTime+1)-1);
      put({...ps[i],...at});
    };
    canvas.onlostpointercapture=()=>{drag=null;};
    canvas.onkeydown=e=>{
      if(e.key==="Delete" || e.key==="Backspace"){e.preventDefault();del();}
      if(["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();const ps=points(),i=ps.findIndex(p=>p.s===picked);focusPoint(ps[clamp(i+(e.key==="ArrowLeft"?-1:1),0,ps.length-1)]);}
    };
    const selectLane=()=>{ti=+track.value;key=target.value;lists();focusPoint(points()[0]);status.textContent="";};
    // Value, shape and bend of the selected point act like a drag on the plot: a change is applied when it is made.
    // A step typed here names another place: that is a new point, and Set point adds it.
    for(const el of [level,bend,mode])el.addEventListener("change",()=>{
      if(picked===null || +pos.value!==picked || ![level,bend].every(f=>f.checkValidity()))return;
      put(parsePoint(),picked);
    });
    track.value=ti;track.onchange=target.onchange=selectLane;
    view.onchange=()=>{if(view.reportValidity()){span=+view.value;draw();}};
    function range(isRepeat){
      const inputs=[start,stop,isRepeat?repeat:scaled];if(!inputs.every(el=>el.reportValidity()))return;
      if(!points().length){status.textContent="Add points to this lane first.";return;}
      try{const a=+start.value,b=+stop.value,scale=isRepeat?1:+scaled.value/(b-a);
        const result=editRange(points(),a,b,isRepeat?+repeat.value+1:1,scale);set(result);span=Math.max(span,result.at(-1).s);view.value=span;focusPoint(null);
        status.textContent="Steps "+a+"–"+b+(isRepeat?" repeated "+repeat.value+(+repeat.value===1?" more time":" more times"):" stretched to "+scaled.value+" steps")+" · later points moved · Apply arrangement keeps it";
      }catch(e){status.textContent=e.message;}
    }
    const drop=btn("Delete point","Remove the selected point · DELETE OR BACKSPACE ON THE PLOT DOES TOO",del);
    // The whole lane goes in one press: what was moved by it is left at its own value again.
    const clear=btn("Clear lane","Remove every point of this lane · the control keeps its own value again",()=>{
      const n=points().length;if(!n)return;const name=label(key);set([]);focusPoint(null);
      status.textContent=name+" lane of "+App.pad2(ti+1)+" "+D.tracks[ti].name+" cleared · "+n+(n===1?" point":" points")+" · Apply arrangement keeps it";
    });
    host.append(row(field("Track",track),field("Target",target),field("View · steps",view),read),canvas,
      row(field("Point · step",pos),field("Value · %",level),field("Shape",mode),field("Bend · %",bend),
        btn("Set point","Add a point at this step, or move the selected one there · value, shape and bend of a selected point apply as they change",()=>{if([pos,level,bend].every(el=>el.reportValidity())){const p=parsePoint();span=Math.max(span,p.s);view.value=span;put(p,p.s);}}),drop,clear),
      row(field("From · step",start),field("To · step",stop),field("Added copies",repeat),btn("Repeat range","Repeat the range and shift later points",()=>range(true)),
        field("Length · steps",scaled),btn("Stretch range","Fit range to this many steps and shift later points",()=>range(false))),
      h("p.dlg-tip",{text:"SONG LANES OVERRIDE CLIP LANES IN SONG MODE"}),status);
    lists();selectLane();requestAnimationFrame(draw);
    const observer=new ResizeObserver(()=>canvas.isConnected?draw():observer.disconnect());observer.observe(canvas);
  }
  App.SongCurves={value,end,schedule,relocate,editRange,editor};
})();
