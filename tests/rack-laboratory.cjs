/* Confirm lossless branch reconstruction, calibrated measurements and their console entry points. */
const assert=require("node:assert/strict");
module.exports=async function rackLaboratory(reference) {
  const page=await reference.context().browser().newPage({viewport:{width:1100,height:620}});
  const errors=[];
  page.on("pageerror", e=>errors.push(e.message));
  try {
    await page.goto(reference.url());
    await page.getByRole("button",{name:"ROUTING…"}).click();
    let dlg=page.getByRole("dialog",{name:"Mixer routing"});
    await dlg.getByLabel("Mixer channel").selectOption("t2");
    await dlg.getByLabel("Rack topology").selectOption("bands");
    await dlg.getByLabel("High crossover").fill("2400");
    await dlg.getByLabel("High crossover").press("Tab");
    await dlg.getByLabel("Edit branch").selectOption("2");
    await dlg.getByLabel("New branch effect").selectOption("room");
    await dlg.getByRole("button",{name:"Add branch effect"}).click();
    await dlg.getByRole("button",{name:"Solo",exact:true}).click();
    await dlg.getByRole("button",{name:"Close"}).click();
    await page.reload();
    const cfg=await page.evaluate(()=>App.P.rack.strips[2].split);
    assert.equal(cfg.mode,"bands");assert.equal(cfg.high,2400);assert.equal(cfg.paths[2].chain[0].type,"room");assert.equal(cfg.paths[2].solo,true);
    const metrics=await page.evaluate(async()=>{
      const P=App.newProject(),split=P.rack.strips[1].split,rate=24000,length=12000;
      async function render(mode,drive,solo=-1,room=false) {
        split.mode=mode;split.low=150;split.high=2000;
        split.paths.forEach((p,i)=>{p.solo=i===solo;p.chain=room && i===1?[{on:true,type:"room",value:.7}]:[];});
        const ctx=new OfflineAudioContext(4,length,rate),stems=["rack-in","post"].map(point=>({type:"track",index:1,point}));
        const E=App.Engine(ctx,()=>P,{offline:true,stems});E.syncAll();
        const buf=ctx.createBuffer(2,length,rate);
        for(let i=128;i<length;i++) {
          const s=.18*Math.sin(2*Math.PI*97*i/rate)+.1*Math.sin(2*Math.PI*4147*i/rate);
          buf.getChannelData(0)[i]=s;
          buf.getChannelData(1)[i]=drive==="mid"?s:drive==="side"?-s:.13*Math.cos(2*Math.PI*1107*i/rate);
        }
        const src=ctx.createBufferSource();src.buffer=buf;src.connect(E.rack.pickTap("track",1,"rack-in"));src.start();
        const out=await ctx.startRendering();
        let difference=0,peak=0,power=0;
        for(let c=0;c<2;c++){
          const before=out.getChannelData(c),after=out.getChannelData(c+2);
          for(let i=0;i<length;i++){const x=after[i];difference=Math.max(difference,Math.abs(x-before[i]));peak=Math.max(peak,Math.abs(x));power+=x*x;}
        }
        return {difference,peak,rms:Math.sqrt(power/(2*length))};
      }
      const neutral=[];
      for(const mode of ["off","parallel","bands","ms"])neutral.push(await render(mode,"stereo"));
      const midRejected=await render("ms","mid",1),sideRejected=await render("ms","side",0),wet=await render("ms","side",1,true);
      split.mode="off";
      const channel=P.rack.groups[0],test={type:"group",index:0,mode:"tone",level:-18,tone:1000,drive:"mid"};
      const plain=await App.SignalBench.measure(P,test);
      channel.chain=[{on:true,type:"saturate",value:1}];const hot=await App.SignalBench.measure(P,test);
      channel.chain=[{on:true,type:"lowpass",value:.45}];const filtered=await App.SignalBench.measure(P,{...test,mode:"sweep"});
      channel.chain=[{on:true,type:"compress",value:0}];const buffered=await App.SignalBench.measure(P,test);
      return {neutral,midRejected,sideRejected,wet,plain,hot,filtered,buffered};
    });
    for(const n of metrics.neutral){
      assert.ok(n.difference<2e-5 && n.rms>.06 && n.peak<.4,"Neutral stereo reconstruction "+JSON.stringify(n));
    }
    assert.ok(metrics.midRejected.rms<1e-6 && metrics.sideRejected.rms<1e-6);
    assert.ok(metrics.wet.rms>.005 && metrics.wet.difference>.01,"Room processes the isolated side signal");
    assert.ok(Math.abs(metrics.plain.points[0].db)<.02 && metrics.plain.thd<.01 && metrics.plain.latency===0);
    assert.ok(metrics.hot.thd>4 && metrics.hot.points[2].db>metrics.plain.points[2].db+20);
    assert.ok(metrics.filtered.points[0].db>-.2 && metrics.filtered.points.at(-1).db < -35);
    assert.ok(metrics.buffered.latency>3 && metrics.buffered.latency<12,"Measures compressor lookahead");
    for(const m of [metrics.plain,metrics.hot,metrics.filtered,metrics.buffered])assert.ok(m.points.every(p=>Number.isFinite(p.db)));
    const transitions=await page.evaluate(async()=>{
      const Q=App.newProject(), channel=Q.rack.groups[0], original=JSON.stringify(channel.split);
      channel.split.mode="ms";channel.split.paths[1].solo=true;
      channel.split.paths[1].chain=[{type:"room",value:.5,on:true}];
      const values=App.Scenes.capture(Q,[8],["effects"]);
      Q.scenes={items:[{id:"wide",name:"Side only",values}],cues:[{id:"wide",at:2,bars:.25}]};
      channel.split=JSON.parse(original);
      const P=App.sanitize(JSON.parse(JSON.stringify(Q))), scene=App.Scenes.session(P);
      const sr=24000,ctx=new OfflineAudioContext(2,sr,sr);
      const E=App.Engine(ctx,()=>P,{offline:true,stems:[{type:"group",index:0}]});E.syncAll();
      const tone=ctx.createConstantSource();tone.offset.value=.2;tone.connect(E.rack.pickTap("group",0,"rack-in"));tone.start();
      for(let step=0;step<12;step++)App.Scenes.schedule(E,scene,step,step*.07,(step+1)*.07);
      const data=(await ctx.startRendering()).getChannelData(0);
      const sample=time=>data[Math.floor(sr*time)];
      return {saved:P.scenes.items[0].values["rack.groups.0.split"],base:P.rack.groups[0].split.mode,
        start:sample(.09),middle:sample(.28),end:sample(.7)};
    });
    assert.equal(transitions.saved.paths[1].chain[0].type,"room");assert.equal(transitions.base,"off");
    assert.ok(Math.abs(transitions.start-.2)<.001 && Math.abs(transitions.middle-.1)<.002 && Math.abs(transitions.end)<.001,JSON.stringify(transitions));

    // Live AudioContext reached through a real transport gesture. Measure the
    // continuously sounding bus across two edits, including a polarity split.
    await page.getByRole("button",{name:"Play pattern or song",exact:true}).click();
    const switched=await page.evaluate(async()=>{
      const E=App.E, tap=E.rack.pickTap("group",0,"pre"), post=E.rack.pickTap("group",0,"post"),split=App.P.rack.groups[0].split;
      const tone=E.ctx.createConstantSource();tone.offset.value=.125;tone.connect(tap);tone.start();
      const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
      const writer=await E.record(post);await pause(150);
      split.mode="ms";split.paths[1].solo=true;E.rack.sync();await pause(150);
      split.mode="bands";split.paths[1].solo=false;E.rack.sync();await pause(150);
      const out=await writer.stop();tone.stop();tone.disconnect();const x=out.getChannelData(0);
      let delta=0,peak=0,down=false,up=false;
      for(let i=128;i<x.length;i++){
        // Capture starts and ends on quantum boundaries. Ignore the first block.
        peak=Math.max(peak,Math.abs(x[i]));delta=Math.max(delta,Math.abs(x[i]-x[i-1]));
        if(peak>.12 && x[i]<.005)down=true;
        if(down && x[i]>.12)up=true;
      }
      return {peak,delta,down,up};
    });
    assert.ok(switched.peak<.126 && switched.down && switched.up && switched.delta<.003,JSON.stringify(switched));
    await page.evaluate(()=>App.Seq.stop());
    await page.getByRole("button",{name:"BENCH…"}).click();dlg=page.getByRole("dialog",{name:"Signal bench"});
    await dlg.getByLabel("Bench path").selectOption("b0");
    await dlg.getByLabel("Test signal").selectOption("tone");
    await dlg.getByRole("button",{name:"Measure",exact:true}).click();
    await dlg.getByText(/Impulse peak delay/).waitFor();
    await dlg.getByRole("button",{name:"Hold A"}).click();
    await dlg.getByRole("button",{name:"Close"}).click();
    await page.getByRole("button",{name:"BENCH…"}).click();
    assert.match(await dlg.locator(".ref").innerText(),/A · BUS 1/);
    await dlg.getByRole("button",{name:"Clear A"}).click();
    assert.equal(await dlg.locator(".ref").count(),0);
    assert.deepEqual(errors,[]);
    // The delay's repeats land where its time says in every engine. Chromium and WebKit feed a feedback loop a block
    // late, so each trip round the loop took 128 frames more and a 1/4 at 120 BPM drifted 13 ms off the beat by the fifth
    // repeat; the loop's second delay now leaves room for that (App.loopLag, measured). A 1/2 at 40 BPM is the full 3 s,
    // not cut to 2.4. Feedback at 95 % stays finite and dies away; TONE says it does nothing while FEEDBACK is 0.
    const echo=await page.evaluate(async()=>{
      await App.compLagReady;
      const sr=48000,T=5,project=(bpm,dtime,dfb)=>{
        const P=App.newProject();P.bpm=bpm;P.tracks.forEach(t=>{t.dly=0;t.rev=0;});P.tracks[T].dly=1;
        Object.assign(P.tracks[T].syn,{w1:0,lv1:1,lv2:0,cut:20000,fenv:0,aa:.001,ad:.005,as:1,ar:.003,mode:0});
        Object.assign(P.fx,{dtime,dfb,dtone:16000,dwid:1});return P;
      };
      const repeats=async(bpm,dtime)=>{
        const dt=Math.min(3,[.125,1/6,.25,1/3,.375,.5,2/3,.75,1,2][dtime]*60/bpm),P=project(bpm,dtime,.7);
        const ctx=new OfflineAudioContext(2,Math.ceil((.2+dt*(dt>1?4.2:9))*sr),sr),E=App.Engine(ctx,()=>P,{offline:true,stems:[{type:"returns",index:0}]});
        E.syncAll();E.play(T,81,1,.1,.01);
        const b=await ctx.startRendering(),late=[];
        for(const c of [0,1]){
          const x=b.getChannelData(c);let i=0;
          for(let k=0;;k++){
            while(i<x.length && Math.abs(x[i])<1e-4)i++;if(i>=x.length)break;
            let pk=0;for(let j=i;j<Math.min(x.length,i+.03*sr);j++)pk=Math.max(pk,Math.abs(x[j]));
            let j=i;while(Math.abs(x[j])<pk/2)j++;
            late.push(j-Math.round((.1+(2*k+1+c)*dt)*sr));i+=Math.floor(dt*1.5*sr);
          }
        }
        return late;
      };
      const quarter=await repeats(120,8),short=await repeats(120,0),slow=await repeats(40,9);
      const P=project(120,0,.95),ctx=new OfflineAudioContext(2,12*sr,sr),E=App.Engine(ctx,()=>P,{offline:true});
      E.syncAll();for(let k=0;k<8;k++)E.play(T,60+k,1,.1+k*.05,.03);
      const b=await ctx.startRendering(),x=b.getChannelData(0),rms=(a,z)=>{let q=0;for(let i=a*sr;i<z*sr;i++)q+=x[i]*x[i];return Math.sqrt(q/((z-a)*sr));};
      let peak=0,finite=true;for(const v of x){if(!Number.isFinite(v))finite=false;peak=Math.max(peak,Math.abs(v));}
      App.P.fx.dfb=0;App.Fx.build();const idle=[...document.querySelectorAll("#fx .pm.idle")].map(e=>e.getAttribute("aria-label"));
      App.P.fx.dfb=.4;App.Fx.build();
      return {lag:App.loopLag,quarter,short,slow,finite,peak:20*Math.log10(peak),rms:20*Math.log10(rms(0,12)),first:rms(.5,1.5),last:rms(11,12),idle};
    });
    for(const [name,late] of [["1/4 at 120",echo.quarter],["1/32 at 120",echo.short],["1/2 at 40",echo.slow]]){
      assert.ok(late.length>=4 && Math.max(...late)-Math.min(...late)<=3 && Math.min(...late)>=0 && Math.max(...late)<=24,name+" repeats drift off their time: "+JSON.stringify(late)+" frames");
    }
    assert.ok(echo.finite && echo.peak<0 && echo.last<echo.first*.1,"feedback 95 % runs away: "+JSON.stringify(echo));
    assert.deepEqual(echo.idle,["DELAY FEEDBACK LOW-PASS"]);
    // The reverb's DECAY is the time its tail takes to fall 60 dB (Schroeder's backward integral, the fall from -5 to
    // -35 dB doubled), and DAMP makes the highs fall sooner than the lows. Both names say so.
    const verb=await page.evaluate(async()=>{
      const sr=48000,T=5,fall=async(rsize,rdamp)=>{
        const P=App.newProject();P.tracks.forEach(t=>{t.dly=0;t.rev=0;});P.tracks[T].rev=1;Object.assign(P.fx,{rsize,rdamp});
        const ctx=new OfflineAudioContext(1,Math.ceil((rsize+.4)*sr),sr),E=App.Engine(ctx,()=>P,{offline:true,stems:[{type:"returns",onlyTracks:[T]}]});
        E.syncAll();const burst=new AudioBuffer({length:96,sampleRate:sr}),d=burst.getChannelData(0);for(let i=0;i<96;i++)d[i]=Math.random()*2-1;
        const s=ctx.createBufferSource();s.buffer=burst;s.connect(E.tracks[T].instrument);s.start(.1);
        const x=(await ctx.startRendering()).getChannelData(0).subarray(.1*sr);
        const band=(lo,hi)=>{const lp=fc=>{const a=1-Math.exp(-2*Math.PI*fc/sr);let y=0,z=0;return x.map(v=>(y+=(v-y)*a,z+=(y-z)*a));},h=lp(hi),l=lp(lo);return h.map((v,i)=>v-l[i]);};
        const t30=y=>{const e=new Float64Array(y.length+1);for(let i=y.length-1;i>=0;i--)e[i]=e[i+1]+y[i]*y[i];const at=db=>e.findIndex(v=>10*Math.log10(v/e[0])<=db)/sr;return 2*(at(-35)-at(-5));};
        return {all:t30(x),low:t30(band(177,354)),high:t30(band(2828,5657))};
      };
      return {short:await fall(.5,0),long:await fall(2.2,0),damped:await fall(2.2,1),names:[App.DEF.fx.rsize.name,App.DEF.fx.rdamp.name]};
    });
    assert.ok([verb.short.all/.5,verb.long.all/2.2].every(r=>r>.94 && r<1.06),"the reverb's tail falls 60 dB in its DECAY: "+JSON.stringify(verb));
    // The tail is noise, new on every page: its narrow low band reads up to a tenth off, so both are held to DECAY itself.
    assert.ok(verb.damped.high<2.2*.88 && verb.damped.low>2.2*.89 && verb.damped.low<2.2*1.11,"DAMP makes the highs fall sooner and leaves the lows: "+JSON.stringify(verb));
    assert.deepEqual(verb.names,["REVERB DECAY · TIME TO FALL 60 DB","REVERB HIGH DAMPING · HOW MUCH SOONER THE HIGHS FALL"]);
    // A route's destination says what 100 % reaches there, and it does: the strip's low-pass stands open, so only a
    // route below 0 closes it (-100 % = 5 octaves under the top, -3 dB at 750 Hz); voice pitch 100 % = 2 octaves up.
    const reach=await page.evaluate(async()=>{
      const sr=48000,T=5,render=async(routes,hz)=>{
        const P=App.newProject();P.tracks.forEach(t=>{t.dly=0;t.rev=0;});P.rack.strips[T].routes=routes;P.rack.strips[T].macros[0]=1;
        Object.assign(P.tracks[T].syn,{w1:0,lv1:1,lv2:0,cut:20000,res:0,fenv:0,aa:.001,as:1,ar:.005,mode:0});
        const ctx=new OfflineAudioContext(2,1.2*sr,sr),E=App.Engine(ctx,()=>P,{offline:true,stems:[{type:"track",index:T,point:"post"}]});
        E.syncAll();E.play(T,69+12*Math.log2(hz/440),1,.1,1);const x=(await ctx.startRendering()).getChannelData(0);
        let q=0,up=0,first=-1,last=0;for(let i=.4*sr;i<sr;i++){q+=x[i]*x[i];if(x[i-1]<0 && x[i]>=0){const t=i-1-x[i-1]/(x[i]-x[i-1]);if(first<0)first=t;else up++;last=t;}}
        return {rms:Math.sqrt(q/(.6*sr)),hz:up*sr/(last-first)};
      };
      const open=(await render([],750)).rms,db=v=>20*Math.log10(v/open);
      const route=(target,high)=>[{source:"macro1",target,low:0,high}];
      App.P.rack.strips[T].routes=route("tone",1);const dlg=App.Rack.modulate(T),tip=dlg.querySelector('[aria-label="Route 1 destination"]').dataset.tip;dlg.close();App.P.rack.strips[T].routes=[];
      return {raise:db((await render(route("tone",1),750)).rms),close:db((await render(route("tone",-1),750)).rms),pitch:(await render(route("pitch",1),440)).hz,tip};
    });
    assert.ok(Math.abs(reach.raise)<.05 && Math.abs(reach.close+3)<.2 && Math.abs(reach.pitch-1760)<1 && /BELOW 0 CLOSES IT/.test(reach.tip),JSON.stringify(reach));
    assert.deepEqual(errors,[]);
    console.log("  Delay repeats on time · loop lag "+echo.lag+" frames · feedback 95 % peak "+echo.peak.toFixed(1)+" dBFS, RMS "+echo.rms.toFixed(1)+" dBFS");
    // Each insert's number says what it is, and the claim holds: a filter is 3 dB down at its cutoff and 12 dB an octave
    // past it, a shelf gives half its gain at its corner, the saturation leaves -12 dBFS where it came in.
    const says=await page.evaluate(async()=>{
      const sr=48000,T=5,types=["lowpass","highpass","lowshelf","highshelf","saturate","compress"];
      App.P.rack.strips[T].chain=types.map(type=>({type,value:.5,on:true}));
      const dlg=App.Rack.mixer(T),tips=types.map((_,j)=>dlg.querySelector('[aria-label^="Insert '+(j+1)+' · "]')?.dataset.tip||"");dlg.close();
      App.P.rack.strips[T].chain=[];
      const level=async(chain,hz,amp=1)=>{
        const P=App.newProject();P.tracks.forEach(t=>{t.dly=0;t.rev=0;});P.rack.strips[T].chain=chain;
        Object.assign(P.tracks[T].syn,{w1:0,lv1:amp,lv2:0,cut:20000,res:0,fenv:0,aa:.001,as:1,ar:.005,mode:0});
        const ctx=new OfflineAudioContext(2,1.2*sr,sr),E=App.Engine(ctx,()=>P,{offline:true,stems:[{type:"track",index:T,point:"post"}]});
        E.syncAll();E.play(T,69+12*Math.log2(hz/440),1,.1,1);const x=(await ctx.startRendering()).getChannelData(0);
        let q=0,p=0;for(let i=.4*sr;i<sr;i++){q+=x[i]*x[i];p=Math.max(p,Math.abs(x[i]));}return {rms:Math.sqrt(q/(.6*sr)),peak:p};
      };
      const gain=async(type,value,hz)=>20*Math.log10((await level([{type,value,on:true}],hz)).rms/(await level([],hz)).rms);
      const corner=30*600**.5,dry=(await level([],440)).peak,amp=.25/dry;
      return {tips,lp:[await gain("lowpass",.5,corner),await gain("lowpass",.5,2*corner)],hs:[await gain("highshelf",.7,4000),await gain("highshelf",.7,16000)],
        sat:20*Math.log10((await level([{type:"saturate",value:1,on:true}],440,amp)).peak/.25)};
    });
    assert.ok(says.tips.every(Boolean) && /3 DB DOWN HERE/.test(says.tips[0]) && /HALF THE DB AT 4 KHZ/.test(says.tips[3]) && /16:1 AT -48 DB/.test(says.tips[5]),JSON.stringify(says.tips));
    assert.ok(Math.abs(says.lp[0]+3)<.2 && Math.abs(says.lp[1]+12)<.6 && Math.abs(says.hs[0]-3)<.2 && Math.abs(says.hs[1]-6)<.2 && Math.abs(says.sat)<.2,JSON.stringify(says));
    // REDUCE's hint gives the make-up gain the browser adds at every level, and it is what is heard: the compressor's
    // part through the engine (COMP against 0, a quiet note, so nothing is reduced), the limiter's on its own node.
    const makeup=await page.evaluate(async()=>{
      const sr=48000,T=5,render=async comp=>{
        const P=App.newProject();P.tracks.forEach(t=>{t.dly=0;t.rev=0;});Object.assign(P.fx,{comp,mixDelay:0,mixReverb:0});
        Object.assign(P.tracks[T].syn,{w1:0,lv1:.01,lv2:0,cut:20000,res:0,fenv:0,aa:.001,as:1,ar:.005,mode:0});
        const ctx=new OfflineAudioContext(2,1.6*sr,sr),E=App.Engine(ctx,()=>P,{offline:true});
        E.syncAll();E.play(T,69,1,.1,1.4);const x=(await ctx.startRendering()).getChannelData(0);
        let q=0;for(let i=.8*sr;i<1.4*sr;i++)q+=x[i]*x[i];return Math.sqrt(q/(.6*sr));
      };
      const flat=await render(0),comp=[];
      for(const c of [.2,.5,1])comp.push([App.masterMakeup(c).comp,20*Math.log10(await render(c)/flat)]);
      const ctx=new OfflineAudioContext(1,sr,sr),o=ctx.createOscillator(),g=ctx.createGain(),lim=ctx.createDynamicsCompressor();
      g.gain.value=.003;lim.threshold.value=-2;lim.knee.value=0;lim.ratio.value=20;lim.attack.value=.001;lim.release.value=.08;
      o.connect(g).connect(lim).connect(ctx.destination);o.start();const y=(await ctx.startRendering()).getChannelData(0);
      let q=0;for(let i=.5*sr;i<sr;i++)q+=y[i]*y[i];
      const was=App.P.fx.comp;App.P.fx.comp=.2;App.Fx.build();const tip=document.querySelector("#fx .pm.ro")._tip();App.P.fx.comp=was;App.Fx.build();
      // Track sends are levels on the square law of LEVEL and ALL DLY: said and typed in dB, -INF at 0, stored as before.
      const d=App.DEF.trk.dly,sends={shown:[App.fmt(d,.3),App.fmt(d,0),App.fmt(App.DEF.trk.rev,.45)],typed:+App.parse(d,"-20.9").toFixed(3),inf:App.parse(d,"-INF"),lane:App.Automation.say("dly",.3)};
      App.P.rack.groups[0].level=.5;const dlg=App.Rack.mixer(0,"b0"),f=dlg.querySelector('[aria-label="Bus level"]'),bus=[f.closest("label").textContent,f.value];
      f.value="-80";f.dispatchEvent(new Event("change",{bubbles:true}));bus.push(App.P.rack.groups[0].level);dlg.close();App.P.rack.groups[0].level=1;
      return {comp,lim:[App.masterMakeup(0).lim,20*Math.log10(Math.sqrt(q/(.5*sr))/(.003/Math.SQRT2))],tip,sends,bus};
    });
    assert.ok(makeup.comp.every(([said,heard])=>Math.abs(said-heard)<.1) && Math.abs(makeup.lim[0]-makeup.lim[1])<.1,JSON.stringify(makeup));
    assert.match(makeup.tip,/MAKE-UP \+1\.7 DB \(COMP \+0\.6, LIMITER \+1\.1\)/);
    assert.deepEqual(makeup.sends,{shown:["-20.9","-INF","-13.9"],typed:.3,inf:0,lane:"-20.9 DB"});
    assert.deepEqual(makeup.bus,["Level · dB","-12",0]);
    console.log("  Master make-up "+makeup.comp.map(([s,h])=>s.toFixed(1)+"/"+h.toFixed(1)).join(" ")+" dB said/heard · limiter "+makeup.lim.map(v=>v.toFixed(2)).join("/")+" dB");
    console.log("  Rack and measurement bench: stereo reconstruction, branch DSP, transfer, harmonics, group delay and reference overlay", {peak:metrics.neutral[2].peak,rms:metrics.neutral[2].rms,compressorMs:metrics.buffered.latency});
  }finally{await page.close();}
};
