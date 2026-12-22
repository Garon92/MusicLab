"use strict";

const assert = require("node:assert/strict"), {isDeepStrictEqual} = require("node:util");
const held = require("./held.cjs"), loud = require("./loud.cjs");
const sizes = [[1100,620],[1280,720],[1366,768],[1600,900],[1920,1080],[2560,1080]];

// What the page comes to show: waited for as long as a slow machine may take, then judged as it stands.
async function comes(page,read,want,message) {
  let shown=await page.evaluate(read);
  for(const end=Date.now()+10000;!isDeepStrictEqual(shown,want) && Date.now()<end;shown=await page.evaluate(read))await page.waitForTimeout(40);
  assert.deepEqual(shown,want,message);
}

async function checkPanel(page, label, controlScope="") {
  const issues = await page.evaluate(async (controlScope) => {
    await new Promise(requestAnimationFrame);
    const errors=[],root=document.getElementById("kids-root");
    const band=root.querySelector(".kids-surface");
    for(const el of [document.documentElement,document.body,root,band]) {
      if(!el || el.hidden)continue;
      if(el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+1)
        errors.push((el.id||el.nodeName)+" overflows by "+(el.scrollWidth-el.clientWidth)+"/"+(el.scrollHeight-el.clientHeight));
    }
    const scope=controlScope?root.querySelector(controlScope):root;
    for(const el of scope.querySelectorAll("button,input,select,summary,[role=button],.kv-chain-print i")) {
      if(el.closest("[hidden],[inert]") || !el.getClientRects().length)continue;
      if(el.closest("details:not([open])") && !el.closest("summary"))continue;
      const r=el.getBoundingClientRect(),id=el.getAttribute("aria-label")||el.dataset.k||el.tagName;
      if(!el.getAttribute("aria-label") && !el.textContent.trim())errors.push("Unlabelled "+id);
      if(r.width<63.95 || r.height<63.95)errors.push(id+" measures "+r.width.toFixed(1)+"×"+r.height.toFixed(1));
      if(r.x<-.5 || r.y<-.5 || r.right>innerWidth+.5 || r.bottom>innerHeight+.5)errors.push(id+" outside viewport");
      const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      if(!el.disabled && (!hit || !el.contains(hit)))errors.push(id+" is covered at the centre");
      if(el.closest(".kv-menu-tray")){
        const caption=el.querySelector(".kv-caption"),picture=el.querySelector("svg").getBoundingClientRect();
        const range=document.createRange();range.selectNodeContents(caption);
        for(const text of range.getClientRects()){
          if(text.left<picture.right || text.right>r.right-3 || text.top<r.top+2 || text.bottom>r.bottom-2)
            errors.push(id+" caption overlaps its picture or leaves its button");
        }
      }
    }
    return errors;
  },controlScope);
  assert.deepEqual(issues,[],label+" "+page.viewportSize().width+"×"+page.viewportSize().height+" "+issues.join(", "));
}

async function checkBeatPreview(page,key,cell) {
  const pads=key("pad"),suggested=page.locator(".kv-suggested-beat");
  const aim=()=>page.evaluate(()=>{
    const board=document.querySelector(".kv-board");
    const row=board.querySelector(".kv-row-pad.kv-aim"),beat=board.querySelector(".kv-beats i.kv-aim"),note=board.querySelector(".kv-cell.kv-aim");
    if(!note || !row || !beat)return [];
    return [+row.dataset.row,+beat.textContent,+note.dataset.row,+note.dataset.col,board.querySelectorAll(".kv-aim").length];
  });
  await pads.nth(0).tap();await pads.nth(1).tap();
  assert.equal(await suggested.count(),1,"trying a second sound takes the first suggestion away");
  assert.equal(await suggested.getAttribute("data-row"),"1");
  await cell(2,4).hover();
  assert.deepEqual(await aim(),[2,5,2,4,3],"the picture and beat number follow the pointer");
  assert.ok(await cell(2,4).locator(".kv-note-image").isVisible(),"the empty beat previews its sound");
  assert.equal(await suggested.count(),0,"the pointer takes over from the suggestion");
  await pads.first().focus();
  await page.keyboard.press("ArrowRight");await page.keyboard.press("ArrowDown");
  assert.deepEqual(await aim(),[1,1,1,0,3],"the keyboard follows the same row and beat");
  assert.equal(await page.locator(".kv-cell[aria-pressed=true]").count(),0);
  await page.keyboard.press("Enter");
  assert.equal(await cell(1,0).getAttribute("aria-pressed"),"true");
  await cell(1,0).tap();
  assert.equal(await cell(1,0).getAttribute("aria-pressed"),"false");
  assert.equal(await page.locator(".kv-aim").count(),0,"a finger leaves no ghost note on the empty beat");
  assert.equal(await page.locator(".kv-cell .kv-note-image:visible").count(),0);
  const size=page.viewportSize();
  await page.setViewportSize({width:824,height:384});
  await key("more").tap();
  await pads.first().press("ArrowRight");
  assert.ok(await pads.first().evaluate(pad=>pad===document.activeElement),"the keyboard stays out of beats covered by a drawer");
  await page.keyboard.press("Escape");
  await page.setViewportSize(size);
}

async function checkDeskDrags(page) {
  const row=page.locator('.kv-row-pad[data-row="1"]');
  const note=(r,c)=>page.locator('.kv-cell[data-row="'+r+'"][data-col="'+c+'"]');
  const undo=page.locator('#kids-band [data-k="undo"]');
  const track=()=>page.evaluate(()=>{
    const t=App.P.tracks[App.P.sel.t];return {dly:App.P.fx.mixDelay,rev:App.P.fx.mixReverb,notes:t.clips[0]}; // the band's echo
  });
  async function move(from,to,x=.5,y=.5,hover){
    const a=await from.boundingBox(),b=await to.boundingBox();
    await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
    try{
      await page.mouse.move(b.x+b.width*x,b.y+b.height*y,{steps:6});
      if(hover)await hover();
    }finally{await page.mouse.up();}
  }
  const initial=await track(),field=page.locator('#kids-inline-sound .ks-trail');
  await page.evaluate(()=>{
    window.previousAudition=App.KidsMusic.audition;window.droppedPreviews=[];
    App.KidsMusic.audition=(part,row,...args)=>{
      window.droppedPreviews.push({row,amount:App.P.fx.mixDelay});
      window.previousAudition(part,row,...args);
    };
  });
  try{
    await move(row,field,.65,.25,async()=>{
      assert.deepEqual(await track(),initial,"hovering previews the destination without editing sound");
      assert.equal(await page.locator('#kids-inline-sound .ks-pad.kv-stamp-target').count(),1);
      await page.keyboard.press("Escape");
    });
    assert.deepEqual(await track(),initial);
    await move(row,field,.65,.25);
    const placed=await track(),preview=await page.evaluate(()=>window.droppedPreviews.at(-1));
    assert.ok(Math.abs(placed.dly-.65)<.015 && Math.abs(placed.rev-.75)<.015,"drop sets both axes at the release point");
    assert.equal(preview.row,1);assert.equal(preview.amount,placed.dly);assert.deepEqual(placed.notes,[]);
    await undo.click();assert.deepEqual(await track(),initial);
  }finally{await page.evaluate(()=>{App.KidsMusic.audition=window.previousAudition;});}
  const src=note(0,1),dest=note(2,4),other=note(1,5);
  await src.tap();await other.tap();
  const plain=await track(),a=await src.boundingBox(),b=await dest.boundingBox();
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
  try{
    await page.waitForFunction(()=>App.P.tracks[App.P.sel.t].clips[0][0].v>.84);
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:6});
    assert.equal(await page.locator(".kv-stamp-ghost").count(),0,"holding for an accent finishes that gesture");
  }finally{await page.mouse.up();}
  const accented=await track();
  assert.equal(accented.notes[0].s,plain.notes[0].s);assert.equal(accented.notes[0].n,plain.notes[0].n);
  await undo.click();assert.deepEqual(await track(),plain);
  await page.evaluate(()=>{
    const t=App.P.tracks[App.P.sel.t];Object.assign(t.clips[0][0],{p:.72,v:.9,l:2,r:2});App.commit();App.refresh();
  });
  const two=await track();
  await move(src,other);assert.deepEqual(await track(),two,"dropping on an occupied beat preserves both notes");
  await move(src,dest,.5,.5,async()=>{
    const expected=await page.locator('.kv-row-pad[data-row="2"] .kv-row-picture svg').evaluate(svg=>svg.outerHTML);
    assert.equal(await page.locator(".kv-stamp-ghost svg").evaluate(svg=>svg.outerHTML),expected);
    assert.deepEqual(await track(),two,"the picture at the pointer previews the new sound before release");
  });
  const moved=await track();
  assert.deepEqual(moved.notes,[{...two.notes[0],n:38,s:8},two.notes[1]],"changing row and beat preserves the note's articulation");
  await undo.click();assert.deepEqual(await track(),two);
  await src.tap();await other.tap();assert.deepEqual(await track(),initial);
}

async function checkEraser(page,key) {
  const clips=()=>page.evaluate(()=>App.P.tracks.map(t=>t.clips));
  const initial=await clips();
  await page.evaluate(()=>{
    const music=App.KidsMusic;
    for(const [part,section,row,beat] of [[4,0,0,1],[4,0,0,6],[4,0,5,3],[8,0,0,2],[6,0,2,2],[4,1,0,1],[8,1,3,4],[4,3,4,3]]){
      music.edit(App.P,part,section,row,beat);
    }
    const shared=App.P.tracks[music.tracks[4]];
    for(const p of [4,7])shared.clips[p].push({...shared.clips[0][0]});
    shared.automation[0].pan={mode:"linear",points:[{s:0,v:-.42},{s:8,v:.42}]};
    App.commit();App.Kids.dispatch("track",4);App.Kids.dispatch("pad",0);
  });
  const full=await clips();
  const automation=()=>page.evaluate(()=>App.P.tracks[App.KidsMusic.tracks[4]].automation[0]);
  const movement=await automation();
  const counts=()=>page.evaluate(()=>[4,8,6].map(p=>App.KidsMusic.grid(App.P,p,0).flat().filter(Boolean).length));
  for(const [action,expected] of [["eraseRow",[1,1,1]],["erase",[0,1,1]],["erasePiece",[0,0,0]]]){
    await key("eraser").tap();await key(action).tap();
    assert.deepEqual(await counts(),expected,action+" affects precisely the pictured target, including when two sources share a console strip");
    assert.deepEqual((await clips()).map(t=>t.slice(1)),full.map(t=>t.slice(1)),"other pieces are kept");
    assert.deepEqual(await automation(),movement,"erasing notes leaves the recorded effect movement in place");
    await key("undo").tap();assert.deepEqual(await clips(),full,"one Undo restores all deleted notes");
  }
  const withoutSource=await page.evaluate(()=>App.P.tracks.map((t,ti)=>t.clips.map((clip,p)=>
    ti===App.KidsMusic.tracks[4] && p<4?clip.filter(n=>!App.KidsMusic.owns(4,n.n)):clip)));
  await key("pattern",'[data-index="2"]').tap();
  await key("eraser").tap();assert.ok(await key("erase").isDisabled(),"this piece has no farm notes");
  await key("eraseSourceInBand").tap();
  assert.deepEqual(await clips(),withoutSource,"remove the farm across A–D, keep both shared-strip partners in A/B and console pieces E–H");
  assert.deepEqual(await automation(),movement);
  await key("eraser").tap();assert.ok(await key("eraseSourceInBand").isDisabled());await key("eraser").tap();
  await key("undo").tap();assert.deepEqual(await clips(),full,"one Undo restores the farm across all four pieces");
  await key("pattern",'[data-index="0"]').tap();
  await key("undo").tap();assert.deepEqual(await clips(),initial);
}

// A tap counts while another finger rests on the glass, and two beats tapped at once both count: the browser gives such
// touches no click, kids-touch.js does. Browser touches through CDP, since Playwright's tap moves one finger only.
async function checkCrowdedTaps(page,key,cell,item) {
  if(page.context().browser().browserType().name()!=="chromium")return;
  const cdp=await page.context().newCDPSession(page);
  const centre=async(target,id)=>{const r=await target.boundingBox();return {x:r.x+r.width/2,y:r.y+r.height/2,id,radiusX:4,radiusY:4};};
  const touch=(type,points)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:points});
  const rest=await centre(page.locator("#kids-band .kv-foot-label"),1);
  const settle=()=>page.waitForTimeout(220); // the browser's own click has 60 ms to come before kids-touch.js sends one
  async function besideRest(target,ms=80){
    await touch("touchStart",[rest]);await page.waitForTimeout(120);
    await touch("touchStart",[rest,await centre(target,2)]);await page.waitForTimeout(ms);
    await touch("touchEnd",[rest]);await touch("touchEnd",[]);await settle();
  }
  const grid=()=>page.evaluate(()=>App.KidsMusic.grid(App.P,App.KidsMusic.part(App.P),App.P.sel.p).map(r=>r.join("")).join("|"));
  const pressed=(r,c)=>cell(r,c).getAttribute("aria-pressed");
  try{
    await page.evaluate(()=>{
      window.crowdedSounds=0;const hear=window.crowdedHear=App.KidsMusic.audition;
      App.KidsMusic.audition=function(...args){window.crowdedSounds++;return hear.apply(this,args);};
    });
    const sounds=()=>page.evaluate(()=>window.crowdedSounds);
    await besideRest(item("pattern",3));assert.equal(await page.evaluate(()=>App.P.sel.p),3,"a piece chosen beside a resting finger");
    const empty=await grid();
    await besideRest(cell(1,1));assert.equal(await pressed(1,1),"true","a beat tapped beside a resting finger");
    assert.equal(await sounds(),1,"one tap, one sound");
    await besideRest(key("pad",'[data-row="2"]'));assert.equal(await sounds(),2,"a pad beside a resting finger sounds once");
    await besideRest(key("play"));assert.equal(await page.evaluate(()=>App.Seq.playing),true);
    await besideRest(key("play"));assert.equal(await page.evaluate(()=>App.Seq.playing),false);
    await besideRest(cell(1,1),1100);
    assert.deepEqual([await pressed(1,1),await cell(1,1).getAttribute("data-expression")],["true","1"],"a hold beside a resting finger is an accent, not a tap");
    await besideRest(cell(1,1));assert.equal(await pressed(1,1),"false");
    for(const on of ["true","false"]){
      const a=await centre(cell(4,1),3),b=await centre(cell(5,6),4);
      await touch("touchStart",[a]);await page.waitForTimeout(30);await touch("touchStart",[a,b]);await page.waitForTimeout(90);
      await touch("touchEnd",[b]);await touch("touchEnd",[]);await settle();
      assert.deepEqual([await pressed(4,1),await pressed(5,6)],[on,on],"two beats tapped at once both count");
    }
    // A hand resting on a card while the other hand taps a beat is no tap when it lifts: the card is not chosen.
    const part=await page.evaluate(()=>App.KidsMusic.part(App.P)),palm=await centre(item("track",5),5);
    const beat=await centre(cell(4,2),6); // a touchEnd lists the finger that lifts: the beat first, the palm 1.4 s on
    await touch("touchStart",[palm]);await page.waitForTimeout(150);
    await touch("touchStart",[palm,beat]);await page.waitForTimeout(80);await touch("touchEnd",[beat]);
    await page.waitForTimeout(1200);await touch("touchEnd",[]);await settle();
    assert.equal(await pressed(4,2),"true","the beat counts");
    assert.equal(await page.evaluate(()=>App.KidsMusic.part(App.P)),part,"a hand resting on a card is no tap when it lifts");
    await besideRest(cell(4,2));
    assert.equal(await grid(),empty);
  }finally{
    await page.evaluate(()=>{App.KidsMusic.audition=window.crowdedHear;});await cdp.detach();
  }
  await item("pattern",0).tap();
}

// Captions a parent reads are 13px or more at every size, and the song strip's name stands clear of its frame.
async function checkReadable(page,menu="") {
  const issues=await page.evaluate(menu=>{
    const out=[],desk=document.querySelector(menu||"#kids-band .kv-shell"),walk=document.createTreeWalker(desk,NodeFilter.SHOW_TEXT);
    while(walk.nextNode()){
      const text=walk.currentNode,el=text.parentElement;
      if(!text.textContent.trim() || el.closest("[hidden]") || !menu && el.closest(".kv-menu-tray") || !el.getClientRects().length)continue;
      const size=parseFloat(getComputedStyle(el).fontSize);if(size<12.95)out.push(text.textContent.trim()+" "+size+"px");
    }
    const strip=document.querySelector(".kv-arrange"),name=strip.querySelector(".kv-chain-name");
    if(!menu && name.getBoundingClientRect().left-strip.getBoundingClientRect().left<8)out.push("Pořadí dílků touches its frame");
    return out;
  },menu);
  assert.deepEqual(issues,[],"readable captions at "+page.viewportSize().width+"×"+page.viewportSize().height);
}

// Captions outside the desk read at 13px too: on the stage with a band on it, on the screens up close, on the shelf and
// in the larger effect room.
async function checkReadableViews(page,key) {
  await page.evaluate(()=>{App.Kids.dispatch("pattern",3);for(const p of [0,1,2,4,5,9]){App.Kids.dispatch("track",p);App.Kids.dispatch("note",p%6,p%8);}});
  await key("stage").tap();await checkReadable(page);await key("stage").tap();
  await key("scopes").tap();await checkReadable(page);await key("scopes").tap();
  await key("shelf").tap();await checkReadable(page,"#kids-band .kv-sheet");await key("back").tap();
  await key("sound").tap();await page.locator("#kids-sound [data-sound=pad]").waitFor();await checkReadable(page,"#kids-sound");
  await page.keyboard.press("Escape");await page.locator("#kids-inline-sound [data-sound=pad]").waitFor();
  await page.evaluate(()=>{App.Kids.dispatch("erasePiece");App.Kids.dispatch("pattern",0);App.Kids.dispatch("track",4);});
}

// Held upright, or in a window smaller than a phone on its side, the band is covered by a picture of a tablet turning
// and "Otoč na šířku". It plays on underneath, out of reach, and is there as it was when it is turned back.
async function checkTurn(page,key) {
  await page.setViewportSize({width:1366,height:768});
  await page.evaluate(()=>{App.Kids.dispatch("pattern",2);App.Kids.dispatch("track",1);App.Kids.dispatch("note",2,3);});
  await key("play").tap();await page.waitForFunction(()=>App.Seq.playing);
  // WebKit applies a new window size a frame later: look after two frames.
  const look=()=>page.evaluate(async()=>{
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const t=document.querySelector("#kids-root .kv-turn"),r=t.getBoundingClientRect(),play=document.querySelector('#kids-band [data-k="play"]').getBoundingClientRect();
    const hit=document.elementFromPoint(play.x+play.width/2,play.y+play.height/2),shown=e=>getComputedStyle(e).display!=="none";
    return {shown:shown(t),whole:r.width>=innerWidth-.5 && r.height>=innerHeight-.5,covers:t.contains(hit),inert:document.getElementById("kids-band").inert,phone:document.getElementById("kids-band").classList.contains("kv-phone"),
      title:[...t.querySelectorAll(".kv-turn-title span")].filter(shown).map(e=>e.textContent).join("|"),captions:Math.min(...[...t.querySelectorAll(".kv-turn-title span,.kv-turn-note span")].filter(shown).map(e=>parseFloat(getComputedStyle(e).fontSize))),
      playing:App.Seq.playing,part:App.P.sel.kidsPart,piece:App.P.sel.p};
  });
  const was=await look();
  // Upright, or smaller than a phone on its side, a picture covers the band; the band plays on under it.
  for(const [width,height,title] of [[768,1024,"Otoč na šířku"],[600,960,"Otoč na šířku"],[390,844,"Otoč na šířku"],[560,300,"Zvětši okno"]]){
    await page.setViewportSize({width,height});const seen=await look();
    assert.ok(seen.shown && seen.whole && seen.covers && seen.inert && seen.title===title && seen.captions>=13 && seen.playing,"a picture asks to turn the band on its side at "+width+"×"+height+": "+JSON.stringify(seen));
  }
  // On its side below the desk's 1024 × 700 the band is the phone's face (mobile-kids.cjs); from there it is the desk.
  for(const [width,height,phone] of [[960,600,true],[1023,768,true],[1024,619,true],[1099,699,true],[1024,700,false],[1100,620,false],[1366,768,false]]){
    await page.setViewportSize({width,height});const seen=await look();
    assert.ok(!seen.shown && !seen.inert && !seen.covers && seen.phone===phone && seen.playing && seen.part===was.part && seen.piece===was.piece,"the band as it was at "+width+"×"+height+": "+JSON.stringify(seen));
  }
  await key("play").tap();await page.waitForFunction(()=>!App.Seq.playing);
  await page.evaluate(()=>{App.Kids.dispatch("erasePiece");App.Kids.dispatch("pattern",0);App.Kids.dispatch("track",4);});
  await page.setViewportSize({width:1100,height:620});
}

// An accent and a long note wear marks a child tells apart: a round badge in a corner, a bar along the note's foot.
async function checkMarks(page,item) {
  await item("pattern",3).tap();
  await page.evaluate(()=>{App.Kids.dispatch("expression",0,0);App.Kids.dispatch("expression",0,1);App.Kids.dispatch("expression",0,1);});
  const [accent,long]=await page.evaluate(()=>[0,1].map(c=>{
    const socket=document.querySelector('.kv-cell[data-row="0"][data-col="'+c+'"] .kv-socket'),mark=getComputedStyle(socket,"::after"),box=socket.getBoundingClientRect();
    return {expression:socket.parentElement.dataset.expression,w:parseFloat(mark.width)/box.width,h:parseFloat(mark.height)/box.height,round:mark.borderRadius==="50%",px:parseFloat(mark.width)};
  }));
  assert.deepEqual([accent.expression,long.expression],["1","2"]);
  assert.ok(accent.round && accent.w>=.25 && Math.abs(accent.w-accent.h)<.01 && accent.px>=14,"an accent is a round badge "+JSON.stringify(accent));
  assert.ok(!long.round && long.w>=.7 && long.h<=.16,"a long note is a bar along the foot "+JSON.stringify(long));
  await page.evaluate(()=>{App.Kids.dispatch("note",0,0);App.Kids.dispatch("note",0,1);});
  await item("pattern",0).tap();
}

// The open song's name stands on one line on the top edge of the strip's frame: whole, inside the frame, clear of the
// board above it, at 13px, and costing the strip no place.
async function checkSongName(page) {
  await page.evaluate(()=>App.Kids.dispatch("rename","Sklenička a kráva"));
  for(const [width,height] of [[1100,620],[1366,768],[1024,768]]){
    await page.setViewportSize({width,height});
    const tag=await page.evaluate(()=>{
      const t=document.querySelector("#kids-band .kv-open-song"),r=t.getBoundingClientRect(),strip=document.querySelector(".kv-arrange").getBoundingClientRect();
      const board=document.querySelector(".kv-board").getBoundingClientRect(),place=document.querySelector(".kv-chain-print i").getBoundingClientRect();
      return {text:t.textContent,height:r.height,whole:t.scrollWidth<=t.clientWidth+1,inside:r.left>=strip.left && r.right<=strip.right,
        clear:r.top>=board.bottom,edge:r.top<strip.top && r.bottom>strip.top,free:r.bottom<=place.top+1,size:parseFloat(getComputedStyle(t).fontSize)};
    });
    assert.ok(/Sklenička a kráva/.test(tag.text) && tag.height<=24 && tag.whole && tag.inside && tag.clear && tag.edge && tag.free && tag.size>=13,
      "the song's name on one line on the strip's edge at "+width+"×"+height+" "+JSON.stringify(tag));
  }
  await page.setViewportSize({width:1100,height:620});
  await page.evaluate(()=>App.Kids.dispatch("undo"));
}

// A collection whose sounds are still on their way: its pads and beats wait faded on the board, as its card does, and
// hop when the sounds are in.
async function checkArriving(page,item) {
  await page.evaluate(()=>{const real=window.realLoaded=App.KidsWorld.loaded;App.KidsWorld.loaded=g=>g!==5 && real(g);});
  await item("track",9).tap();
  await comes(page,()=>[document.querySelector(".kv-board").classList.contains("kv-arriving"),+getComputedStyle(document.querySelector(".kv-row-pad")).opacity,
    +getComputedStyle(document.querySelector(".kv-step-keys")).opacity],[true,.38,.38],"a board whose sounds are on their way waits faded");
  // A hop is over in a blink: it is noted as it starts, not looked for after a pause a slow machine stretches.
  await page.evaluate(()=>{const {animate}=Element.prototype,hopped=window.hopped=new Set();window.noHops=()=>{Element.prototype.animate=animate;};
    Element.prototype.animate=function(...a){const x=animate.apply(this,a);queueMicrotask(()=>{if(x.id==="kv-bop")hopped.add(this);});return x;};
    App.KidsWorld.loaded=window.realLoaded;App.Kids.dispatch("pattern",App.P.sel.p);});
  await comes(page,()=>[document.querySelector(".kv-board").classList.contains("kv-arriving"),window.hopped.has(document.querySelector(".kv-row-picture"))],[false,true],"and comes alive when they are in");
  await page.evaluate(()=>window.noHops());
  await item("track",4).tap();
}

// A song of 32 places at the smallest size: each place a key wide and tall on its page of the strip.
async function checkLongSong(page,key) {
  await page.setViewportSize({width:1100,height:620});
  await page.evaluate(()=>App.Kids.dispatch("chain",Array.from({length:32},(_,i)=>i%4)));
  while(await key("chainPrev").isVisible() && !await key("chainPrev").isDisabled())await key("chainPrev").tap();
  let seen=0;
  for(let turn=0;turn<12;turn++){
    await checkPanel(page,"Song strip page "+(turn+1),".kv-arrange");
    seen+=await page.locator("#kids-band .kv-chain-print i").evaluateAll(els=>els.filter(e=>e.getClientRects().length).length);
    if(await key("chainNext").isDisabled())break;
    await key("chainNext").tap();
  }
  assert.equal(seen,32,"every place of a 32-piece song stands on a page of the strip");
  await page.evaluate(()=>App.Kids.dispatch("undo"));
}

// Pocket Band on tablets, below the console's 1100 × 620: nothing overflows and every target keeps 64 px, on the desk,
// on the stage with a band on it, on the screens up close, on the shelf and in the larger effect room.
async function checkTablets(page,key) {
  await page.evaluate(()=>{App.Kids.dispatch("pattern",3);for(const p of [0,1,2,4,5,9]){App.Kids.dispatch("track",p);App.Kids.dispatch("note",p%6,p%8);}});
  for(const [width,height] of [[1024,700],[1024,768],[1080,810],[1180,820]]){
    await page.setViewportSize({width,height});
    await checkPanel(page,"Tablet desk");await checkReadable(page);
    const fx=await page.evaluate(()=>{
      const pad=document.querySelector("#kids-inline-sound .ks-pad").getBoundingClientRect(),panel=document.querySelector("#kids-inline-sound .ks-shell").getBoundingClientRect();
      const ends=[...document.querySelectorAll("#kids-inline-sound .ks-end")].map(e=>e.getBoundingClientRect()),apart=(a,b)=>a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top;
      return {width:pad.width,inside:ends.every(e=>e.left>=panel.left+3 && e.right<=panel.right-3),clear:ends.every(e=>apart(e,pad)),apart:ends.every((a,i)=>ends.every((b,j)=>i===j||apart(a,b)))};
    });
    assert.ok(fx.width>=190 && fx.inside && fx.clear && fx.apart,"the effect pad takes the panel's width, its names clear of the frame and of each other "+JSON.stringify(fx));
    await key("stage").tap();assert.ok(await page.locator("#kids-band .kv-member").count()>=6);await checkPanel(page,"Tablet stage");await checkReadable(page);await key("stage").tap();
    await key("scopes").tap();await checkPanel(page,"Tablet screens");await checkReadable(page);await key("scopes").tap();
    await key("shelf").tap();await checkPanel(page,"Tablet shelf");await checkReadable(page,"#kids-band .kv-sheet");await key("back").tap();
    await key("sound").tap();await page.locator("#kids-sound [data-sound=pad]").waitFor();await checkPanel(page,"Tablet effect room");await checkReadable(page,"#kids-sound");
    assert.deepEqual(await page.locator("#kids-sound").evaluate((root=>{
      const out=[];
      for(const key of root.querySelectorAll(".ks-echo-controls:not([hidden]) .ks-key")){
        const name=key.querySelector(".ks-key-name"),range=document.createRange();range.selectNodeContents(name);
        const text=range.getBoundingClientRect(),b=key.getBoundingClientRect(),dot=getComputedStyle(key,"::after");
        const top=b.top+parseFloat(dot.top),left=b.right-parseFloat(dot.right)-parseFloat(dot.width);
        if(text.top<top+parseFloat(dot.height)+14 && text.right>left)out.push("Echo level dots cover "+name.textContent);
      }
      return out;
      })),[],"the echo level dots stand clear of their names at "+width+"×"+height);
    await page.keyboard.press("Escape");await page.locator("#kids-inline-sound [data-sound=pad]").waitFor();
  }
  await page.setViewportSize({width:1100,height:620});
  await page.evaluate(()=>{App.Kids.dispatch("erasePiece");App.Kids.dispatch("pattern",0);App.Kids.dispatch("track",4);});
}

// The band on a tablet, walked by touch as a family would (in its own context, so the shelf it fills stays its own). A
// tap outside an open menu only closes it, and another menu's button opens that menu. A finger on a drawn step of
// Rychlost or Hlasitost sets that step. The effect pad's names stand apart when a long song leaves the pad short. The cue
// over the pictures reads at 13 px inside its corner. The shelf's row of actions keeps inside its sheet with Vrátit
// smazání at its end. A hold begun before the tablet turns upright does nothing under the picture. Where touch comes
// through CDP (Chromium, a real finger): the click a hold's release makes goes nowhere, so the wardrobe's costume and
// the next song's Smazat under the finger stay as they were, and two fingers pinching never zoom the band.
async function checkTabletWalk(browser,href) {
  const engine=browser.browserType().name(),chromium=engine==="chromium";
  const context=await browser.newContext({hasTouch:true,viewport:{width:1024,height:768},...(engine!=="firefox" && {isMobile:true})});
  const page=await context.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
  page.setDefaultTimeout(15000);
  const key=(k,attrs="")=>page.locator('#kids-root [data-k="'+k+'"]'+attrs).filter({visible:true});
  const cell=(row,col)=>key("note",'[data-row="'+row+'"][data-col="'+col+'"]');
  const grid=()=>page.evaluate(()=>App.KidsMusic.grid(App.P,App.KidsMusic.part(App.P),App.P.sel.p).map(r=>r.map(v=>v?1:0).join("")).join("|"));
  const centre=async loc=>{const r=await loc.boundingBox();assert.ok(r);return {x:r.x+r.width/2,y:r.y+r.height/2};};
  const frames=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const menus=()=>page.locator("#kids-root .kv-header-menu[open]>summary").evaluateAll(s=>s.map(e=>e.dataset.k));
  let cdp=null;
  // One finger down and up: a real touch through CDP in Chromium, the mouse elsewhere.
  const finger=async(type,at)=>{
    if(cdp)return cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x:at.x,y:at.y,id:1,radiusX:6,radiusY:6,force:1}]});
    if(type==="touchStart"){await page.mouse.move(at.x,at.y);await page.mouse.down();}else await page.mouse.up();
  };
  try{
    await page.goto(href);
    await page.waitForFunction(()=>App.Kids?.active && document.querySelector("#kids-root .kv-cell"));
    if(chromium)cdp=await context.newCDPSession(page);
    await page.evaluate(()=>{
      window.tabletSounds=0;const hear=App.KidsMusic.audition;
      App.KidsMusic.audition=function(...args){window.tabletSounds++;return hear.apply(this,args);};
    });
    // A tap outside an open menu only closes it: no note on the beat it lands on, no sound from the picture.
    const empty=await grid();
    await key("rhythmTools").tap();await cell(2,3).tap();
    assert.deepEqual([await menus(),await grid()],[[],empty],"a tap on a beat outside an open menu only closes the menu");
    await key("eraser").tap();await key("pad",'[data-row="1"]').tap();
    assert.deepEqual([await menus(),await page.evaluate(()=>window.tabletSounds)],[[],0],"a tap on a picture outside an open menu only closes the menu");
    await cell(2,3).tap();assert.equal(await cell(2,3).getAttribute("aria-pressed"),"true","the next tap places the note");
    await key("song").tap();await key("eraser").tap();
    assert.deepEqual(await menus(),["eraser"],"another menu's button opens that menu at once");
    await key("eraser").tap();
    // Rychlost and Hlasitost: a finger on each drawn step sets that step, in every browser.
    for(const [k,n] of [["tempo",4],["volume",5]]){
      const box=await key(k).evaluate(e=>{const r=e.parentElement.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};});
      const at=v=>[box.x+box.width*(.18+v*.64/(n-1)),box.y+box.height*.4],was=+await key(k).inputValue(),steps=[];
      for(let v=0;v<n;v++){await page.touchscreen.tap(...at(v));steps.push(+await key(k).inputValue());}
      assert.deepEqual(steps,[...Array(n).keys()],"a finger on each drawn step of "+k+" sets that step");
      await page.touchscreen.tap(...at(was));
    }
    // A long song on the desk leaves the effect pad short: the names of its left and right ends stand apart under it.
    for(const [width,height,places] of [[1366,768,12],[1366,1024,32],[1440,1080,32]]){
      await page.setViewportSize({width,height});
      await page.evaluate(n=>App.Kids.dispatch("chain",Array.from({length:n},(_,k)=>k%4)),places);
      await page.waitForTimeout(150);await frames();
      const ends=await page.evaluate(()=>{
        const panel=document.querySelector("#kids-inline-sound .ks-shell").getBoundingClientRect(),pad=document.querySelector("#kids-inline-sound .ks-pad").getBoundingClientRect();
        const [a,b]=[...document.querySelectorAll("#kids-inline-sound .ks-axis-x .ks-end")].map(e=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect();});
        return {gap:Math.round(b.left-a.right),inside:a.left>=panel.left+3 && b.right<=panel.right-3,under:a.top>=pad.bottom-.5 && b.top>=pad.bottom-.5};
      });
      assert.ok(ends.gap>=12 && ends.inside && ends.under,"the effect pad's names apart at "+width+"×"+height+" with "+places+" places "+JSON.stringify(ends));
    }
    await page.evaluate(()=>App.Kids.dispatch("chain",[]));
    // Hrát na obrázky: "Ťukej sem" over the pictures at 13 px, inside its corner, on tablets and the smallest desk.
    await page.evaluate(()=>App.Kids.dispatch("arm"));
    await page.waitForFunction(()=>document.querySelector("#kids-root .kv-board.kv-live-input"));
    for(const [width,height] of [[1024,700],[1024,768],[1100,620],[1180,820],[1366,768]]){
      await page.setViewportSize({width,height});await frames();
      const cue=await page.evaluate(()=>{
        // Measured from the corner's start: an overflow centred in it would count only its half on the far side.
        const t=document.querySelector("#kids-root .kv-board-title"),words=getComputedStyle(t,"::after"),style=t.style.cssText;
        t.style.justifyContent=t.style.alignItems="flex-start";
        const inside=t.scrollWidth<=t.clientWidth+1 && t.scrollHeight<=t.clientHeight+1;t.style.cssText=style;
        return {words:words.content,size:parseFloat(words.fontSize),inside};
      });
      assert.ok(cue.words==='"Ťukej sem"' && cue.size>=13 && cue.inside,"the cue over the pictures at "+width+"×"+height+" "+JSON.stringify(cue));
    }
    await page.evaluate(()=>{App.Kids.dispatch("disarm");if(App.Seq.playing)App.Kids.dispatch("play");});
    // The shelf's row of actions keeps inside its sheet, with a deleted song's place among the covers.
    await page.setViewportSize({width:1024,height:768});
    await key("shelf").tap();await key("save").tap();
    await page.evaluate(()=>App.Kids.dispatch("removeSlot",0,App.KidsStore.slots()[0]));
    await key("restoreSlot").waitFor();
    for(const [width,height] of [[1024,700],[1024,768],[1080,810]]){
      await page.setViewportSize({width,height});await frames();
      assert.deepEqual(await page.evaluate(()=>{
        const sheet=document.querySelector("#kids-root .kv-sheet-shelf"),s=sheet.getBoundingClientRect(),cs=getComputedStyle(sheet),row=sheet.querySelector(".kv-song-actions");
        const left=s.left+parseFloat(cs.borderLeftWidth)+parseFloat(cs.paddingLeft)-.5,right=s.right-parseFloat(cs.borderRightWidth)-parseFloat(cs.paddingRight)+.5;
        return {overflow:row.scrollWidth-row.clientWidth,out:[...row.children].filter(b=>{const r=b.getBoundingClientRect();return r.left<left || r.right>right;}).map(b=>b.dataset.k)};
      }),{overflow:0,out:[]},"the shelf's row of actions inside its sheet at "+width+"×"+height);
    }
    await key("back").tap();
    // A hold begun before the tablet turns upright ends with the turn: no accent, and Rodiče does not leave, under the
    // picture.
    await page.setViewportSize({width:1024,height:768});await frames();
    await page.evaluate(()=>App.Kids.dispatch("note",0,0));
    for(const [target,ms] of [[cell(0,0),1100],[key("lock"),2300]]){
      await finger("touchStart",await centre(target));await page.waitForTimeout(250);
      await page.setViewportSize({width:768,height:1024});await frames();await page.waitForTimeout(ms);
      await finger("touchEnd");
      await page.setViewportSize({width:1024,height:768});await frames();
    }
    assert.deepEqual(await page.evaluate(()=>{const c=document.querySelector('#kids-root [data-k="note"][data-row="0"][data-col="0"]');return [App.Kids.active,c?.getAttribute("aria-pressed"),c?.dataset.expression];}),
      [true,"true","0"],"holds begun before the turn do nothing under the picture");
    if(cdp){
      // The click a finger's release makes after a hold goes nowhere: the costume under it stays, and so does the word
      // that the song was deleted when the next song's Smazat slides under it.
      await page.setViewportSize({width:1180,height:820});await frames();
      await page.evaluate(()=>{App.Kids.dispatch("costume",1,2);window.tabletClicks=0;document.addEventListener("click",()=>window.tabletClicks++);});
      await finger("touchStart",await centre(key("track",'[data-index="1"]')));await held(page);await finger("touchEnd");await page.waitForTimeout(250);
      assert.deepEqual(await page.evaluate(()=>[!!document.querySelector("#kids-root .kv-sheet-wardrobe:not([hidden])"),App.KidsMusic.costumes(App.P)[1],window.tabletClicks]),[true,2,0],
        "a held musician opens its costumes, and the finger lifting there chooses none");
      await key("back").tap();
      await page.evaluate(()=>{const d=App.Kids.dispatch;d("restoreRemoval",0);d("new","discard");d("stamp",1,1);d("save");});
      await key("shelf").tap();await page.evaluate(()=>{window.tabletClicks=0;});
      await finger("touchStart",await centre(key("removeSlot",'[data-index="0"]')));await held(page);await finger("touchEnd");await page.waitForTimeout(250);
      assert.deepEqual([await key("slot").count(),await page.locator("#kids-root .kv-song-status").textContent(),await page.evaluate(()=>window.tabletClicks)],[1,"Písnička 1 je smazaná.",0],
        "Smazat held deletes the song, and the finger lifting from the next song's Smazat says nothing over it");
      await key("back").tap();
      // Two fingers pinching on the band, or on the picture that asks to turn it, never zoom it.
      for(const [target,upright] of [[key("play"),false],[page.locator("#kids-root .kv-arrange"),false],[key("track",'[data-index="5"]'),false],[page.locator(".kv-turn"),true]]){
        if(upright){await page.setViewportSize({width:820,height:1180});await frames();}
        const c=await centre(target);
        await cdp.send("Input.synthesizePinchGesture",{x:c.x,y:c.y,scaleFactor:2,relativeSpeed:800,gestureSourceType:"touch"});
        assert.equal(await page.evaluate(()=>visualViewport.scale),1,"two fingers pinching never zoom the band"+(upright?" (upright)":""));
      }
    }
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
}

// A walk as a first-time user found things said two ways. Each stays settled: Hajtka on the drummer's first row, noty
// for placed notes and hudebník for the four players, Škytnutí beside Krknutí, a picture for keeping a song that is not
// the file's arrow, the strip named as the cover reads with a dot for changes the cover does not show yet, the voice
// named only when the song has one, a backup's song shown while it waits for a place, and no caption over its frame.
async function checkWords(browser,href) {
  const context=await browser.newContext({hasTouch:true,viewport:{width:1100,height:620}});
  const page=await context.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  const key=(k,attrs="")=>page.locator('#kids-root [data-k="'+k+'"]'+attrs).filter({visible:true});
  const words=async loc=>(await loc.innerText()).replace(/\s+/g," ").trim();
  const status=()=>words(page.locator("#kids-root .kv-song-status"));
  const picture=k=>key(k).evaluate(b=>b.querySelector("svg").innerHTML);
  const dotted=loc=>loc.evaluate(e=>e.classList.contains("kv-changed"));
  async function hold(target,ms){
    const r=await target.boundingBox();assert.ok(r);
    await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.waitForTimeout(ms);await page.mouse.up();
  }
  try{
    await page.goto(href);
    await page.waitForFunction(()=>App.Kids?.active && document.querySelector("#kids-root .kv-cell"));
    await page.mouse.click(5,5);
    await key("rhythmTools").click();
    assert.equal(await words(key("arm").locator("small")),"Ťukej vlevo. Noty se zapíšou do dílku A.");
    assert.equal(await page.locator('#kids-root [data-k="finishTaps"]').getAttribute("aria-label"),"Dokončit zápis not");
    await key("rhythmTools").click();await key("eraser").click();
    assert.deepEqual((await page.locator("#kids-root .kv-eraser-tools[open] .kv-erase small").allInnerTexts()).map(t=>t.replace(/\s+/g," ")),
      ["Jeden řádek · dílek A","Všechny řádky · dílek A","Všechny noty","Ve všech čtyřech dílcích"],"Guma names what is erased");
    assert.equal(await key("erase").getAttribute("aria-label"),"Vymazat všechny řádky · Farma · dílek A");
    await key("eraser").click();
    const drums=key("track",'[data-index="0"]');
    assert.equal(await drums.getAttribute("aria-label"),"Vybrat hudebníka: Bubny");
    await drums.click();assert.equal(await words(key("pad",'[data-row="0"]')),"Hajtka");
    await hold(drums,1200);
    assert.equal(await words(page.locator("#kids-root .kv-sheet-title")),"Zvuky hudebníka · Bubny");
    await key("back").click();
    await key("track",'[data-index="9"]').click();assert.equal(await words(key("pad",'[data-row="2"]')),"Škytnutí");
    await key("track",'[data-index="4"]').click();

    // The strip names a song from the shelf as its cover reads; a dot, there and on Uložit změny, says the song has
    // changes the cover does not show yet.
    const strip=page.locator("#kids-root .kv-open-song");
    await key("note",'[data-row="0"][data-col="0"]').click();
    await key("shelf").click();
    const filePicture=await picture("download");
    assert.notEqual(await picture("save"),filePicture,"keeping a song is not the picture of a file that leaves");
    await key("save").click();await key("back").click();
    assert.deepEqual([await words(strip),await dotted(strip)],["1 · Kráva",false]);
    await key("note",'[data-row="1"][data-col="2"]').click();await key("note",'[data-row="1"][data-col="4"]').click();
    assert.deepEqual([await words(strip),await dotted(strip)],["1 · Kráva",true],"the cover's name, and a dot for what it does not show");
    await key("shelf").click();
    assert.equal(await words(page.locator('#kids-root [data-k="slot"][data-index="0"] .kv-song-info strong')),"1 · Kráva");
    assert.ok(await dotted(key("save")),"Uložit změny carries the same dot");
    await key("save").click();assert.equal(await dotted(key("save")),false);
    await key("back").click();
    assert.deepEqual([await words(strip),await dotted(strip)],["1 · Prase a kráva",false]);

    // The link's note names the recorded voice only when the song has one.
    await page.evaluate(()=>{Object.defineProperty(navigator,"share",{value:undefined,configurable:true});navigator.clipboard.writeText=async text=>{window.copiedLink=text;};});
    await key("shelf").click();await key("share").click();
    await page.waitForFunction(()=>/zkopírovaný/.test(document.querySelector("#kids-root .kv-song-status")?.textContent));
    assert.equal(await status(),"Odkaz je zkopírovaný. Kdo ho otevře, uslyší tuhle písničku.");
    await key("backup").click();
    assert.equal(await status(),"Podrž Zálohu, až se kruh zaplní.");
    await key("back").click();
    await page.evaluate(async()=>{
      const voice=new AudioBuffer({length:9600,sampleRate:48000});voice.getChannelData(0).fill(.2);
      App.P.tracks[App.KidsMusic.tracks[3]].smp.id=await App.storeBuffer("MY VOICE",voice);App.commit();App.Kids.dispatch("track",4);
    });
    await key("shelf").click();await key("share").click();
    await page.waitForFunction(()=>/hlasu/.test(document.querySelector("#kids-root .kv-song-status")?.textContent));
    assert.equal(await status(),"Odkaz je zkopírovaný. Kdo ho otevře, uslyší tuhle písničku (bez nahraného hlasu).");
    await hold(key("backup"),2300);await page.locator("#kids-root .kv-sheet-backup:not([hidden])").waitFor();
    assert.equal(await picture("saveBackup"),filePicture,"a backup leaves as a file");
    assert.deepEqual(await page.locator("#kids-root a[href^='https:']").evaluateAll(links=>links.map(a=>[a.href,a.checkVisibility(),a.closest(".kv-sheet-backup")!==null])),
      [["https://github.com/Garon92/MusicLab/releases/latest/download/MusicLab.apk",true,true],["https://garon.cz/",true,true]],"the app for Android and the author's other sites are on the parents' page and nowhere else");
    await page.evaluate(()=>{while(document.querySelector("#kids-root .kv-sheet:not([hidden])") && App.Kids.back());}); // back to the desk

    // A backup's song that finds the shelf full is shown as its cover will look. Zrušit is a cross, apart from Zpátky's
    // arrow; Zahodit says it lets that song go; and Zpátky ends the restore as Zrušit does, with a word of what came in.
    assert.ok(await page.evaluate(async()=>{
      const real=App.download;let file=null;App.download=blob=>{file=blob;};
      try{await App.Kids.dispatch("backup");}finally{App.download=real;}
      const d=App.Kids.dispatch;d("stamp",5,7);d("save");
      for(let i=1;i<8;i++){d("new","discard");d("track",4+i%8);d("stamp",i%6,i);d("save");}
      d("new","discard");window.bandBackup=file;return file instanceof Blob && App.KidsStore.slots().every(Boolean);
    }),"a backup of one song, and every place on the shelf taken by another");
    await page.evaluate(()=>App.Kids.dispatch("restoreBackup",window.bandBackup));
    await page.waitForFunction(()=>document.querySelector("#kids-root .kv-sheet-replace:not([hidden]) .kv-sheet-title")?.textContent.startsWith("Kam dát písničku ze zálohy?"));
    assert.deepEqual([await words(page.locator("#kids-root .kv-incoming .kv-song-info")),await page.locator("#kids-root .kv-incoming .kv-cover").count()],
      ["Prase a kráva Ze zálohy",1],"the backup's song by its name and its cover");
    assert.notEqual(await picture("cancelReplace"),await picture("back"),"Zrušit and Zpátky look apart");
    assert.equal(await key("discardWork").getAttribute("aria-label"),"Zahodit písničku ze zálohy · podržet");
    assert.match(await status(),/^Ze zálohy: Prase a kráva\. /);
    await key("back").click();
    await page.waitForFunction(()=>document.querySelector("#kids-root .kv-sheet-shelf:not([hidden])") && document.querySelector("#kids-root .kv-song-status")?.textContent==="Ze zálohy nepřibylo nic nového.");
    await key("back").click();

    // Every caption stays inside its key's frame, and the hold's length clear of the lock, on desktops and tablets.
    for(const [width,height] of [[1366,768],[1024,768],[1180,820]]){
      await page.setViewportSize({width,height});
      for(const room of [false,true]){
        if(room){await page.locator('#kids-root [aria-label="Zvětšit"]').click();await page.locator("#kids-root .ks-room").waitFor();}
        const out=await page.evaluate(room=>{
          const found=[];
          for(const host of document.querySelectorAll("#kids-root button")){
            const box=host.getBoundingClientRect();if(!box.width || host.closest("[hidden],[inert]"))continue;
            const s=getComputedStyle(host),inner={l:box.left+parseFloat(s.borderLeftWidth),r:box.right-parseFloat(s.borderRightWidth),t:box.top+parseFloat(s.borderTopWidth),b:box.bottom-parseFloat(s.borderBottomWidth)};
            const walk=document.createTreeWalker(host,NodeFilter.SHOW_TEXT);let n;
            while((n=walk.nextNode())){
              if(!n.textContent.trim() || n.parentElement.closest(".kv-lock-time,[aria-hidden=true]"))continue;
              const range=document.createRange();range.selectNodeContents(n);
              for(const t of range.getClientRects())if(Math.max(t.right-inner.r,inner.l-t.left,t.bottom-inner.b,inner.t-t.top)>.5)found.push(n.textContent.trim());
            }
          }
          const time=document.querySelector("#kids-root .kv-header .kv-lock-time");
          if(time && !room){
            const t=time.getBoundingClientRect(),lock=time.parentElement.querySelector("svg path").getBoundingClientRect();
            if(t.left<lock.right+3.5 && t.bottom>lock.top)found.push("2 s on the lock"); // half the stroke and 2 px between
          }
          return found;
        },room);
        assert.deepEqual(out,[],"captions inside their frames"+(room?" in the effects room":"")+" at "+width+"×"+height);
        if(room)await page.keyboard.press("Escape");
      }
    }
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
}

module.exports = async function kidsUI(reference) {
  const context=await reference.context().browser().newContext({hasTouch:true,viewport:{width:1100,height:620}});
  const page=await context.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
  page.setDefaultTimeout(15000);
  const url=new URL(reference.url());url.search="";
  const base=page.locator("#kids-root");
  const key=(k,attrs="")=>base.locator('[data-k="'+k+'"]'+attrs).filter({visible:true});
  const item=(k,i)=>key(k,'[data-index="'+i+'"]');
  const cell=(row,col)=>key("note",'[data-row="'+row+'"][data-col="'+col+'"]');
  async function held(target,until) {
    const r=await target.boundingBox();assert.ok(r);
    await page.mouse.move(r.x+r.width/2,r.y+r.height/2);
    await page.mouse.down();
    try{await until();}finally{await page.mouse.up();}
  }
  const visibleKids=()=>page.waitForFunction(()=>App.Kids.active && document.querySelector("#kids-root .kv-cell"));
  // Rodiče held for two seconds leads to the console, with no question in between.
  async function parentsLeave(){
    await held(key("lock"),()=>page.waitForFunction(()=>!App.Kids.active));
  }
  try {
    await checkWords(reference.context().browser(),new URL("?kids",reference.url()).href);
    await checkTabletWalk(reference.context().browser(),new URL("?kids",reference.url()).href);
    await page.goto(url.href);await page.waitForSelector("#ed canvas");
    const adult=await page.evaluate(()=>{
      const p=App.P;p.name="DESK ORIGINAL";p.bpm=132;p.tracks[1].clips[1]=[{n:41,s:1,l:2,p:1,v:.87}];App.commit();App.refresh();
      const devices=navigator.mediaDevices;window.kidMicProbe={devices,requests:0};
      const input={id:"keys",name:"Desk keys",state:"connected"},output={id:"rack",name:"Desk synth",state:"connected",send(){kidMidi.sent++;},clear(){}};
      window.kidMidi={input,sent:0};Object.defineProperty(navigator,"requestMIDIAccess",{configurable:true,value:async()=>({
        inputs:new Map([["keys",input]]),outputs:new Map([["rack",output]])
      })});
      Object.defineProperty(devices,"getUserMedia",{configurable:true,value:async()=>{
        const probe=window.kidMicProbe,ctx=App.E.ctx,out=ctx.createMediaStreamDestination();
        probe.requests++;const sine=ctx.createOscillator(),gain=ctx.createGain();
        sine.frequency.value=311;gain.gain.value=.24;sine.connect(gain).connect(out);sine.start();
        Object.assign(probe,{sine,out,track:out.stream.getAudioTracks()[0],start:ctx.currentTime});
        if(probe.defer){probe.defer=false;await new Promise(resolve=>probe.grant=resolve);}
        return out.stream;
      }});
      return App.sanitize(p);
    });
    await page.getByRole("button",{name:"MIDI",exact:true}).tap();
    const midi=page.getByRole("dialog");
    await midi.getByRole("button",{name:"Connect devices"}).tap();
    await midi.getByLabel("Output",{exact:true}).selectOption("rack");
    await midi.getByLabel("Clock",{exact:true}).selectOption("follow");
    await midi.getByRole("button",{name:"Close",exact:true}).tap();
    await page.getByRole("button",{name:/^TAPE(?: |$)/i}).tap();
    await page.waitForFunction(()=>App.taping?.seconds()>.12);
    // Start a console input permission request, then make the recorder's real
    // final block arrive just after the user has clicked into the band.
    await page.evaluate(()=>{
      kidMicProbe.defer=true;void App.recStart({ti:6},"in");
      const rec=App.taping, stop=rec.stop.bind(rec);
      rec.stop=async()=>{const buf=await stop();await new Promise(r=>window.finishTapeBlock=r);return buf;};
    });
    await page.getByRole("button",{name:/^TAPE(?: |$)/i}).tap();
    await page.waitForFunction(()=>kidMicProbe.grant && window.finishTapeBlock);
    const [priorChooser]=await Promise.all([page.waitForEvent("filechooser"),page.evaluate(()=>App.pickFile(".wav",()=>{window.staleFileChosen=true;}))]);
    await page.locator("#kids-entry").tap();
    await page.keyboard.press("Control+k");await page.keyboard.press("Space");
    assert.equal(await page.locator("dialog[open]").count(),0);
    assert.ok(await page.evaluate(()=>{
      kidMidi.input.onmidimessage({data:[0xfa],currentTarget:kidMidi.input});
      return document.getElementById("app").inert && App.Kids.entering && !App.Seq.playing;
    }));
    await page.evaluate(()=>finishTapeBlock());
    await visibleKids();
    assert.ok(await page.evaluate(()=>{window.parkedBandTestTake=App.take;return !App.taping && App.take?.duration>.1;}));
    assert.ok(await page.evaluate(()=>{
      kidMidi.sent=0;let notes=0;const play=App.noteOn;
      App.noteOn=()=>notes++;
      try{
        for(const data of [[0xfa],[0x90,48,117]])kidMidi.input.onmidimessage({data,currentTarget:kidMidi.input});
        App.MidiIO.live(0,36,1);
        return !App.Seq.playing && notes===0 && kidMidi.sent===0;
      }finally{App.noteOn=play;}
    }));
    await priorChooser.setFiles({name:"late.wav",mimeType:"audio/wav",buffer:Buffer.from([0])});
    assert.equal(await page.evaluate(()=>!!window.staleFileChosen),false);
    await page.evaluate(()=>{kidMicProbe.grant();kidMicProbe.sine.stop();});
    await page.waitForFunction(()=>kidMicProbe.track.readyState==="ended" && !App.E.input && !App.recTo);
    assert.ok(await page.evaluate(()=>{
      const dt=new DataTransfer(),root=document.getElementById("kids-band");
      dt.items.add(new File([JSON.stringify(App.newProject())],"foreign.json",{type:"application/json"}));
      const drop=new DragEvent("drop",{dataTransfer:dt,cancelable:true,bubbles:true});
      let reachedConsole=false;const observe=()=>{reachedConsole=true;};
      window.addEventListener("drop",observe);root.dispatchEvent(drop);window.removeEventListener("drop",observe);
      return drop.defaultPrevented && !reachedConsole;
    }));
    assert.equal(await key("note").count(),48);
    assert.equal(await key("track").count(),12);assert.equal(await key("pad").count(),6);
    assert.equal(await key("pattern").count(),4);assert.equal(await page.locator("#kids-band .kv-output canvas[data-kid-screen]").count(),2);
    assert.equal(await key("pad",'[data-row="0"]').getAttribute("aria-label"),"Přehrát zvuk: Kráva");
    for(const [k,title] of [["play","Přehrát"],["rhythmTools","Rytmus"],["mic","Nahrát hlas"],["undo","Zpět"],["redo","Vpřed"],["shelf","Písničky"]])
      assert.equal((await key(k).innerText()).trim(),title);
    assert.equal(await page.locator("#kids-inline-sound [data-sound=pad]").isVisible(),true);
    assert.equal(await page.evaluate(()=>App.P.tracks.every(t=>t.clips.every(c=>!c.length))),true);
    const chosen=cell(1,3),pressed=()=>chosen.getAttribute("aria-pressed");
    assert.ok(await key("undo").isDisabled() && await key("redo").isDisabled());
    await chosen.tap();await key("undo").tap();assert.equal(await pressed(),"false");
    await key("redo").tap();assert.equal(await pressed(),"true");assert.ok(await key("redo").isDisabled());
    await page.keyboard.press("Meta+z");assert.equal(await pressed(),"false");
    await page.keyboard.press("Meta+Shift+z");assert.equal(await pressed(),"true");
    await page.keyboard.press("Control+z");await page.keyboard.press("Control+y");assert.equal(await pressed(),"true");
    await page.keyboard.press("Control+z");await cell(2,1).tap();
    assert.ok(await key("redo").isDisabled(),"a new edit replaces the abandoned music branch");
    await key("undo").tap();
    await checkBeatPreview(page,key,cell);
    await key("lock").tap();assert.ok(await page.evaluate(()=>App.Kids.active));
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});await checkPanel(page,"Band");await checkReadable(page);await checkReadableViews(page,key);
      await key("song").tap();await checkPanel(page,"Playback choices",".kv-play-menu[open]");
      await key("rhythmTools").tap();await checkPanel(page,"Rhythm choices",".kv-rhythm-tools[open]");await checkReadable(page,".kv-rhythm-tools[open] .kv-menu-tray");
      assert.equal(await key("songAll").count(),0);
      await key("eraser").tap();await checkPanel(page,"Eraser targets",".kv-eraser-tools[open]");await checkReadable(page,".kv-eraser-tools[open] .kv-menu-tray");
      assert.ok(await key("erasePiece").isDisabled());assert.ok(await key("eraseSourceInBand").isDisabled());await key("eraser").tap();
    }
    await checkLongSong(page,key);
    await checkTablets(page,key);
    await checkSongName(page);
    await checkTurn(page,key);
    // Below 1100 × 620 the console says so in English along the bottom; that note is not the band's to wear.
    await page.setViewportSize({width:1024,height:768});
    assert.equal(await page.evaluate(()=>getComputedStyle(document.body,"::after").content),"none","the console's size note never covers the band");
    await page.setViewportSize({width:1100,height:620});
    await key("song").tap();assert.equal(await key("songPiece").getAttribute("aria-pressed"),"true");
    await key("songAll").tap();assert.ok(await page.evaluate(()=>App.P.song));
    await key("song").press("ArrowDown");assert.equal(await key("songAll").evaluate(el=>el===document.activeElement),true);
    await key("songAll").press("ArrowUp");await key("songPiece").press("Space");
    assert.equal(await page.evaluate(()=>App.P.song),0);assert.equal(await page.evaluate(()=>App.Seq.playing),false);
    await key("play").tap();await key("rhythmTools").press("ArrowDown");await key("arm").press("Escape");
    assert.equal(await page.locator(".kv-empty-hint").count(),0,"playing an empty grid never draws a floating pointer");
    assert.equal(await key("arm").count(),0);assert.equal(await key("rhythmTools").evaluate(el=>el===document.activeElement),true);
    await key("song").tap();await page.locator(".kv-beats").click();assert.equal(await key("songAll").count(),0);
    assert.ok(await page.evaluate(()=>App.Seq.playing));await key("play").tap();
    await checkDeskDrags(page);
    await checkEraser(page,key);
    await checkCrowdedTaps(page,key,cell,item);
    await checkMarks(page,item);
    await checkArriving(page,item);
    // The source, its six row pads, its steps and its effects stay on this desk.
    // Compose two different collections, then verify that switching keeps the
    // previous rhythm visible in its eight-beat miniature on the source card.
    for(const [source,track,row,step,name] of [[4,3,0,1,"Kráva"],[6,5,2,4,"Klíče"]]){
      await item("track",source).tap();const pad=key("pad",'[data-row="'+row+'"]');
      assert.equal(await pad.getAttribute("aria-label"),"Přehrát zvuk: "+name);
      const bounds=await pad.boundingBox(),note=await cell(row,step).boundingBox();
      assert.ok(Math.abs(bounds.y+bounds.height/2-note.y-note.height/2)<1,"played picture sits on its own row");
      await pad.tap();await cell(row,step).tap();assert.match(await cell(row,step).getAttribute("aria-label"),new RegExp(name));
      assert.equal(await item("track",source).locator(".kv-source-print .used").count(),1);
      assert.equal(await page.evaluate(([t,c])=>App.P.tracks[t].clips[0][0].s===c*2,[track,step]),true);
      assert.equal(await page.locator("#kids-inline-sound [data-sound=pad]").isVisible(),true);
    }
    await item("track",4).tap();assert.equal(await cell(0,1).getAttribute("aria-pressed"),"true");
    assert.equal(await item("track",6).locator(".kv-source-print .used").count(),1);
    // Read the live level and the character animation in the same display frames.
    await page.evaluate(()=>{
      window.bandMeter={part:0,audio:0,mouth:0};
      const sample=()=>{
        if(!App.Kids.active)return;
        const m=window.bandMeter;m.audio=Math.max(m.audio,App.KidsMusic.levels()[m.part]);
        const el=document.querySelector('.kv-musician[data-index="'+m.part+'"]');
        m.mouth=Math.max(m.mouth,Number(el?.querySelector(".kv-mouth")?.style.getPropertyValue("--amplitude")||0));
        requestAnimationFrame(sample);
      };sample();
    });
    for(let t=0;t<4;t++){
      await item("track",t).tap();
      await page.evaluate(i=>Object.assign(window.bandMeter,{part:i,audio:0,mouth:0}),t);
      await loud(page,t,.005,again=>again?page.evaluate(t=>App.KidsMusic.audition(t,3),t):cell(3,2*t).tap(),([,level])=>bandMeter.audio>level && bandMeter.mouth>level);
      assert.equal(await cell(3,2*t).getAttribute("aria-pressed"),"true");
    }
    assert.equal(await page.evaluate(()=>window.kidMicProbe.requests),1);
    // A held note changes articulation. A held player opens the sound wardrobe.
    await held(cell(3,6),()=>page.waitForFunction(()=>App.P.tracks[6].clips[0][0]?.v>.85));
    await held(item("track",3),()=>key("costume").first().waitFor());
    await checkPanel(page,"Sound wardrobe");
    // The wardrobe stays open: each costume plays as it is tapped, so the four can be compared; Zpátky keeps the last.
    await page.evaluate(()=>{
      window.wardrobeSounds=0;const hear=window.wardrobeHear=App.KidsMusic.audition;
      App.KidsMusic.audition=function(...args){window.wardrobeSounds++;return hear.apply(this,args);};
    });
    for(const i of [1,2,2])await item("costume",i).tap();
    assert.deepEqual(await page.evaluate(()=>{App.KidsMusic.audition=window.wardrobeHear;return [window.wardrobeSounds,App.KidsMusic.costumes(App.P)[3]];}),[3,2],"each costume tapped in the wardrobe plays");
    assert.equal(await item("costume",2).getAttribute("aria-pressed"),"true");
    await key("back").tap();
    assert.equal(await base.locator(".kv-musician.kv-holdable").count(),4,"the four musicians wear the mark of a hold");
    await key("eraser").tap();await checkPanel(page,"Eraser actions",".kv-eraser-tools[open]");
    assert.match(await key("erase").getAttribute("aria-label"),/Hlas.*dílek A/);
    await key("erase").tap();assert.equal(await page.evaluate(()=>App.P.tracks[6].clips[0].length),0);
    await key("undo").tap();assert.equal(await page.evaluate(()=>App.P.tracks[6].clips[0].length),1);
    await key("rhythmTools").tap();await key("random").tap();assert.ok(await page.evaluate(()=>App.P.tracks[6].clips[0].length));
    await key("undo").tap();assert.equal(await page.evaluate(()=>App.P.tracks[6].clips[0].length),1);
    await checkPanel(page,"Live pads on score");await key("song").tap();await key("songAll").tap();
    await key("rhythmTools").tap();assert.match(await key("arm").getAttribute("aria-label"),/obrázky vlevo.*dílku A/);await key("arm").tap();
    assert.ok(await key("finishTaps").isVisible());assert.equal(await page.evaluate(()=>App.P.song),0,"the take records the pictured piece");
    assert.equal(await page.locator(".kv-live-input").count(),1);
    await page.waitForFunction(()=>App.Seq.playing && App.Seq.frame()?.step>=1);
    await key("pad",'[data-row="0"]').tap();
    assert.equal(await page.evaluate(()=>App.P.tracks[6].clips[0].length),2);
    await key("finishTaps").tap();assert.equal(await page.locator(".kv-live-input").count(),0);
    assert.equal(await page.evaluate(()=>App.Seq.playing),true);await key("play").tap();
    const tempo=key("tempo"), bounds=await tempo.boundingBox();
    // While the band is stopped a new speed is heard at once: four soft hi-hat ticks a beat apart at that speed.
    await page.evaluate(()=>{
      window.speedTicks=[];window.tickCalls=0;const play=window.speedPlay=App.E.play,ticks=window.speedTicksFn=App.KidsMusic.ticks;
      App.E.play=function(i,note,vel,t,...rest){window.speedTicks.push({i,note,vel,t});return play.call(this,i,note,vel,t,...rest);};
      App.KidsMusic.ticks=(...args)=>{window.tickCalls++;return ticks(...args);};
    });
    await loud(page,0,.001,async again=>{
      // Only a new speed is heard: once more means by way of the slowest.
      if(again){await tempo.tap({position:{x:6,y:Math.floor(bounds.height/2)}});await page.evaluate(()=>{window.speedTicks.length=window.tickCalls=0;});}
      await tempo.tap({position:{x:Math.floor(bounds.width-6),y:Math.floor(bounds.height/2)}});
      assert.equal(await page.evaluate(()=>App.P.bpm),148);
    });
    const speedTicks=await page.evaluate(()=>window.speedTicks.splice(0));
    assert.ok(speedTicks.length===4 && speedTicks.every(t=>t.i===0 && t.note===39 && t.vel<=.5),"four soft hi-hat ticks "+JSON.stringify(speedTicks));
    assert.ok(speedTicks.slice(1).every((t,k)=>Math.abs(t.t-speedTicks[k].t-30/148)<.002),"a beat apart at the new speed");
    await key("play").tap();await tempo.tap({position:{x:6,y:Math.floor(bounds.height/2)}});await key("play").tap();
    assert.deepEqual(await page.evaluate(()=>[App.P.bpm,window.tickCalls]),[76,1],"while the band plays, the music itself has the new speed");
    await tempo.tap({position:{x:Math.floor(bounds.width-6),y:Math.floor(bounds.height/2)}});
    await page.evaluate(()=>{App.E.play=window.speedPlay;App.KidsMusic.ticks=window.speedTicksFn;});
    assert.equal(await page.evaluate(()=>App.P.bpm),148);
    assert.equal(await tempo.getAttribute("aria-valuetext"),"Raketa, 148 úderů za minutu");
    assert.equal(await tempo.evaluate(el=>getComputedStyle(el.parentElement).outlineStyle),"none","adjusting tempo by touch leaves its pill clear");
    await item("pattern",1).tap();await cell(2,1).tap();
    assert.equal(await key("appendPiece").count(),0,"there is one add action at the end of the strip");
    await key("appendSlot").tap();
    assert.deepEqual(await page.evaluate(()=>App.P.chain),[0,1],"append the selected piece without leaving the score");
    assert.deepEqual(await page.locator(".kv-chain-print i>b").allTextContents(),["A","B"],"every piece shows its letter in running order");
    // The song strip is the only place for the order: nothing opens from it, a tap on a place selects its piece.
    assert.equal(await key("openArrange").count(),0);
    await page.locator(".kv-chain-print i").first().tap();
    assert.equal(await item("pattern",0).getAttribute("aria-pressed"),"true");assert.equal(await page.locator(".kv-sheet:not([hidden])").count(),0);
    assert.deepEqual(await page.locator(".kv-chain-print i.current").count(),1,"the edited piece's places in the song are marked");
    await item("pattern",1).tap();
    // Space is the transport. The desktop note and file shortcuts remain parked.
    await page.keyboard.press("Space");await page.waitForFunction(()=>App.Seq.playing && App.Seq.frame()?.step>=1);
    await page.keyboard.press("Space");await page.waitForFunction(()=>!App.Seq.playing);
    await page.keyboard.press("Control+k");assert.equal(await page.locator("dialog[open]").count(),0);
    await key("mic").tap();await page.waitForFunction(()=>App.KidsMusic.recording()==="recording" && App.E.ctx.currentTime-kidMicProbe.start>.37);
    await key("mic").tap();await page.waitForFunction(()=>App.P.tracks[6].smp.id && App.KidsMusic.recording()==="idle");
    const voice=await page.evaluate(()=>{
      const probe=window.kidMicProbe,part=App.P.tracks[6];probe.sine.stop();
      return {id:part.smp.id,seconds:App.samples.get(part.smp.id).buffer.duration,count:probe.requests,ended:probe.track.readyState};
    });
    assert.ok(voice.seconds>.12 && voice.seconds<=6);assert.equal(voice.count,2);assert.equal(voice.ended,"ended");
    await key("shelf").tap();await key("save").tap();await page.waitForFunction(()=>App.KidsStore.slot===0);
    const savedCover=await item("slot",0).elementHandle(),shelfStatus=base.locator(".kv-song-status");
    assert.equal(await shelfStatus.textContent(),"Písnička 1 je uložená.");
    await page.waitForFunction(()=>document.querySelector(".kv-song-status")?.textContent==="");
    assert.ok(await savedCover.evaluate(el=>el.isConnected),"the saved cover stays under the pointer after the status clears");
    await savedCover.dispose();
    const expected=await page.evaluate(()=>{const P=App.P;return {notes:P.tracks.map(t=>t.clips.slice(0,4)),chain:P.chain,costumes:P.kidsBand.costumes};});
    await page.keyboard.press("Control+z");
    assert.equal(await page.evaluate(()=>App.P.tracks[6].smp.id),voice.id,"a shelf shortcut leaves the song open as saved");
    await key("back").tap();await key("undo").tap();
    assert.equal(await page.evaluate(()=>App.P.tracks[6].smp.id),null,"one step back from Save undoes the last musical edit");
    assert.equal(await page.evaluate(()=>App.KidsStore.read(0).tracks[6].smp.id),voice.id,"the saved recording stays on its shelf");
    await key("redo").tap();assert.equal(await page.evaluate(()=>App.P.tracks[6].smp.id),voice.id);
    await key("shelf").tap();await checkPanel(page,"Shelf");await checkReadable(page,"#kids-band .kv-sheet");await key("new").tap(); // Smazat on a saved cover too
    assert.ok(await page.evaluate(()=>App.P.tracks.every(t=>t.clips.every(c=>!c.length))));
    await key("shelf").tap();await item("slot",0).tap();await page.waitForFunction(id=>App.P.tracks[6].smp.id===id,voice.id);
    assert.equal(await page.evaluate(()=>kidMidi.sent),0,"The band sent notes or transport to the console's MIDI port");
    await page.evaluate(()=>{kidMicProbe.defer=true;kidMicProbe.grant=null;});
    await key("mic").tap();await page.waitForFunction(()=>App.KidsMusic.recording()==="pending" && kidMicProbe.grant);
    await parentsLeave();
    await page.evaluate(()=>{kidMicProbe.grant();kidMicProbe.sine.stop();});
    await page.waitForFunction(()=>kidMicProbe.track.readyState==="ended" && !App.E.input && App.KidsMusic.recording()==="idle");
    assert.equal(await page.evaluate(()=>App.take===window.parkedBandTestTake && App.canUndo()),true);
    assert.deepEqual(await page.evaluate(()=>App.sanitize(App.P)),adult);
    await page.locator("#kids-entry").tap();await visibleKids();
    // A clean navigation without a query exercises the remembered preference and
    // decodes the saved voice from IndexedDB again. The captured audio is local.
    await page.goto(url.href);await visibleKids();
    await page.waitForFunction(id=>App.samples.has(id) && App.P.tracks[6].smp.id===id,voice.id);
    const start=Date.now();
    await parentsLeave();
    assert.ok(Date.now()-start>=1850,"Short lock hold exited early");
    assert.deepEqual(await page.evaluate(()=>App.sanitize(App.P)),adult);
    // Direct bookmark entry and an explicit exit transfer. Use the short tap to
    // load songs and the two-second shelf hold to reach the adult confirmation.
    url.search="?kids";await page.goto(url.href);await visibleKids();
    await key("shelf").tap();
    const confirm=page.getByRole("dialog",{name:"Open band song?"});
    // The cover held for two seconds leads straight to the console's own question.
    const coverToConsole=()=>held(item("slot",0),()=>confirm.waitFor());
    await coverToConsole();
    await confirm.getByRole("button",{name:"Cancel",exact:true}).click();await visibleKids();
    await key("shelf").tap();await coverToConsole();
    await confirm.getByRole("button",{name:"Open in console",exact:true}).click();
    await page.waitForFunction(id=>!App.Kids.active && App.P.tracks[6].smp.id===id && App.samples.has(id),voice.id);
    const imported=await page.evaluate(async()=>{
      const P=App.P,buf=await App.Seq.bounce();let sum=0,peak=0;
      for(const v of buf.getChannelData(0)){if(!Number.isFinite(v))throw Error("Non-finite recorded song");sum+=v*v;peak=Math.max(peak,Math.abs(v));}
      return {shape:{notes:P.tracks.map(t=>t.clips.slice(0,4)),chain:P.chain,costumes:P.kidsBand.costumes},
        rms:Math.sqrt(sum/buf.length),peak};
    });
    assert.deepEqual(imported.shape,expected);assert.ok(imported.rms>.0005 && imported.peak>.01 && imported.peak<=1);
    // The second sample family on a strip is editable in the ordinary console.
    await page.evaluate(()=>App.select(4,0));
    const bank=page.getByRole("button",{name:"Pad bank",exact:true});
    await bank.click();await page.getByRole("menuitem",{name:"Pads 9–16"}).click();
    const highPad=page.locator('#dv .pd[data-note="51"]');
    await highPad.click();assert.equal(await page.evaluate(()=>App.P.sel.pad),15);
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});
      assert.equal(await bank.evaluate(b=>{
        const module=b.closest(".md"),square=module.querySelectorAll(".pd");
        return square.length===8 && [...square].every(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
      }),true,"all upper-bank pads are playable at "+width+"×"+height);
    }
    await page.evaluate(()=>App.select(0,0));
    assert.equal(await bank.count(),0);assert.equal(await page.evaluate(()=>App.P.sel.pad),7);
    await page.getByRole("button",{name:"UNDO",exact:true}).click();
    await page.waitForFunction(()=>App.P.name==="DESK ORIGINAL");
    assert.deepEqual(await page.evaluate(()=>App.sanitize(App.P)),adult);
    assert.deepEqual(errors,[]);
    // The band on a laptop, with a mouse and no touch (1366 × 768). Sound that cannot start is said in the band's own
    // words, on the desk, in the shelf's status line and over the effect room, and the message goes back to the desk with
    // the room; working sound says nothing.
    {
      const browser=reference.context().browser(),href=new URL("?kids",reference.url()).href;
      const open=async init=>{
        const ctx=await browser.newContext({viewport:{width:1366,height:768}});if(init)await ctx.addInitScript(init);
        const p=await ctx.newPage(),errs=[];p.on("pageerror",e=>errs.push(e.message));p.setDefaultTimeout(15000);
        await p.goto(href);await p.waitForFunction(()=>App.Kids?.active && document.querySelector("#kids-root .kv-cell"),null,{timeout:30000});
        return {ctx,p,errs,k:(s,attrs="")=>p.locator('#kids-root [data-k="'+s+'"]'+attrs).filter({visible:true})};
      };
      const words={noAudio:"Tenhle prohlížeč neumí přehrát zvuk: otevři kapelu v jiném",audioFailed:"Zvuk se nezapnul: otevři kapelu znovu",
        audioAsleep:"Zvuk se nespustil: ťukni ještě jednou, nebo otevři kapelu znovu"};
      const shown=(p,text,where)=>p.waitForFunction(([where,text])=>document.querySelector(where+" .kv-flash.visible")?.textContent===text,[where,text],{timeout:6000});
      for(const [trouble,init] of [["noAudio","delete window.AudioContext;delete window.webkitAudioContext;"],
        ["audioFailed",'window.AudioContext=function(){throw new DOMException("No output","NotSupportedError");};delete window.webkitAudioContext;'],
        ["audioAsleep","{const Real=window.AudioContext||window.webkitAudioContext;window.AudioContext=class extends Real{constructor(o){super(o);this.suspend();}"+
          'resume(){return Promise.reject(new DOMException("Not allowed","NotAllowedError"));}};}']]){
        const {ctx,p,errs,k}=await open(init);
        try{
          if(trouble==="noAudio"){await p.locator('#kids-root .kv-row-pad[data-row="0"]').click();await shown(p,words[trouble],"#kids-band");}
          else if(trouble==="audioFailed"){
            await k("shelf").click();await p.waitForFunction(text=>document.querySelector("#kids-root .kv-song-status")?.textContent===text,words[trouble]);
          }else{
            await k("sound").click();await shown(p,words[trouble],"#kids-sound");
            await p.keyboard.press("Escape");
            await p.waitForFunction(()=>document.querySelector("#kids-band .kv-flash") && !document.querySelector("#kids-sound.ks-room:not([hidden])"));
          }
          assert.deepEqual(errs,[],trouble);
        }finally{await ctx.close();}
      }
      // A key under the mouse lightens and its edge deepens; an empty song makes no silent file, and the shelf says how to
      // fill it; each costume says under its picture what it sounds like, and a recorded voice has four of its own.
      const {ctx,p,errs,k}=await open();
      try{
        await p.evaluate(words=>{
          window.soundWords=[];
          new MutationObserver(()=>{const t=document.querySelector("#kids-root .kv-flash.visible")?.textContent;if(words.includes(t))soundWords.push(t);})
            .observe(document.getElementById("kids-root"),{subtree:true,childList:true,characterData:true,attributes:true});
        },Object.values(words));
        const mic=k("mic");await mic.hover();
        assert.match(await mic.evaluate(b=>getComputedStyle(b).filter),/^brightness\(1\.06\) drop-shadow/);
        await p.locator('#kids-root .kv-row-pad[data-row="0"]').click();
        let files=0;p.on("download",()=>files++);
        await k("shelf").click();
        await k("download").click();
        await p.waitForFunction(()=>document.querySelector("#kids-root .kv-song-status")?.textContent==="Písnička je zatím prázdná: přidej do ní noty.");
        assert.equal(files,0);
        await k("back").click();
        const wardrobe=async part=>{
          const r=await k("track",'[data-index="'+part+'"]').boundingBox();
          await p.mouse.move(r.x+r.width/2,r.y+r.height/2);await p.mouse.down();
          try{await p.locator("#kids-root .kv-costume").first().waitFor();}finally{await p.mouse.up();}
          const keys=await p.locator("#kids-root .kv-costume").evaluateAll(list=>list.map(b=>{
            const c=b.querySelector(".kv-caption"),r=c.getBoundingClientRect(),k=b.getBoundingClientRect();
            return [b.getAttribute("aria-label"),c.textContent,r.width>0 && r.left>=k.left-.5 && r.right<=k.right+.5 && r.top>=k.top-.5 && r.bottom<=k.bottom+.5 && parseFloat(getComputedStyle(c).fontSize)>=13];
          }));
          await p.keyboard.press("Escape");await p.locator("#kids-root .kv-costume").first().waitFor({state:"hidden"});
          return keys;
        };
        const named=(musician,names)=>names.split(" ").map(name=>[musician+": "+name,name,true]);
        for(const [part,[musician,names]] of [["Bubny","Obyčejné Hluboké Krátké Pípavé"],["Basa","Měkká Bzučivá Kvákavá Hluboká"],
          ["Melodie","Měkká Foukaná Bzučivá Zvonivá"],["Hlas","Huhňavý Jasný Hluboký Jemný"]].entries())assert.deepEqual(await wardrobe(part),named(musician,names));
        await p.evaluate(async()=>{
          const buffer=new AudioBuffer({length:4800,numberOfChannels:1,sampleRate:48000});buffer.getChannelData(0).fill(.1);
          App.P.tracks[6].smp.id=await App.storeBuffer("MY VOICE",buffer);App.Kids.dispatch("track",3);
        });
        assert.deepEqual(await wardrobe(3),named("Hlas","Obyčejný Vysoký Hluboký Pozpátku"));
        // The meters read each strip's own signal in decibels, -48 to -6 dBFS RMS over their height: a tone into the bass's
        // strip at -40, -20 and -6 dBFS reads a fifth, two thirds and the top.
        const meter=await p.evaluate(async()=>{
          const E=App.E,an=E.tracks[App.KidsMusic.tracks[1]].an,tone=E.ctx.createOscillator(),gain=E.ctx.createGain(),read=[];
          tone.frequency.value=375;tone.connect(gain).connect(an);tone.start();
          for(const db of [-40,-20,-6]){gain.gain.value=Math.SQRT2*10**(db/20);await new Promise(r=>setTimeout(r,150));read.push(+App.KidsMusic.levels()[1].toFixed(3));}
          tone.stop();tone.disconnect();return read;
        });
        assert.ok(Math.abs(meter[0]-8/42)<.02 && Math.abs(meter[1]-28/42)<.02 && meter[2]>.97,"the meter in decibels: "+meter);
        // The band draws and writes at the time heard (App.heard): with 0.2 s of output latency the count-in, the lit beat and
        // the stage show the place of 0.2 s before the clock and a tap lands on the beat heard; with none nothing moves.
        await k("track",'[data-index="0"]').click();
        for(let col=0;col<8;col++)await p.locator('#kids-root .kv-cell[data-row="'+col%6+'"][data-col="'+col+'"]').click();
        const X=await p.evaluate(async()=>{
          const ctx=App.E.ctx,act=App.KidsStage.act;window.acts=[];
          App.KidsStage.act=function(m,part,row){if(part===0)acts.push(row);return act.apply(this,arguments);};
          window.look=async(at,latency)=>{
            Object.defineProperty(ctx,"currentTime",{get:()=>at,configurable:true});
            Object.defineProperty(ctx,"outputLatency",{get:()=>latency,configurable:true});
            Object.defineProperty(ctx,"baseLatency",{get:()=>0,configurable:true});
            ctx.getOutputTimestamp=()=>({contextTime:at-.01,performanceTime:performance.now()-10}); // as WebKit's: nothing of the speakers
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            return [...document.querySelectorAll("#kids-root .kv-beats i")].findIndex(i=>i.classList.contains("lit"))+(document.querySelector("#kids-root .kv-counting")?" counting":"");
          };
          window.unlook=()=>{for(const key of ["currentTime","outputLatency","baseLatency","getOutputTimestamp"])delete ctx[key];};
          const at=ctx.currentTime;await look(at,0);return at;
        });
        await p.locator("#kids-root .kv-rhythm-trigger").click();await k("arm").click(); // Rytmus › Hrát na obrázky: one bar counted in from X + 0.1 s
        const counted=await p.evaluate(async X=>{
          const C=App.Conductor,P=App.P,eighth=(C.time(P,C.position(P,0).barSteps)-C.time(P,0))/8,T=X+.1+2.3*eighth;
          const looks=[await look(T,0),await look(T,.2),await look(T-.2,0)];unlook();
          return [...looks,Math.floor(2.3-.2/eighth)+" counting"];
        },X);
        assert.deepEqual(counted.slice(0,3),["2 counting",counted[3],counted[3]],"the count-in as heard: "+counted);
        // The loop plays a second: told by the steps it has played, as a slow page learns of them after its clock does.
        await p.waitForFunction(()=>App.Seq.frame()?.t-App.Seq.frame(0)?.t>=1);
        const beat=await p.evaluate(async()=>{
          let c=App.Seq.frame();if(c.step%2)c=App.Seq.frame(c.t-1e-4); // a frame that begins a beat
          const T=c.t+.3*c.sd;return {m:c.step/2,T,T2:c.t-.6*c.sd,lit:[await look(T,0),await look(T,.2),await look(T-.2,0)]};
        });
        const light=b=>String((b%8+8)%8);
        assert.deepEqual(beat.lit,[light(beat.m),light(beat.m-1),light(beat.m-1)],"the lit beat as heard: "+JSON.stringify(beat));
        await k("track",'[data-index="1"]').click();
        const steps=await p.evaluate(T2=>{const ti=App.KidsMusic.tracks[1],col=at=>Math.round(App.Seq.now(ti,at).step/2)%8;return [col(T2-.2),col(T2)];},beat.T2);
        const tapped=[];
        for(const [row,latency] of [[0,.2],[1,0]]){
          await p.evaluate(([at,latency])=>look(at,latency),[beat.T2,latency]);
          await p.locator('#kids-root .kv-row-pad[data-row="'+row+'"]').click();
          tapped.push(+await p.locator('#kids-root .kv-cell[data-row="'+row+'"][aria-pressed="true"]').getAttribute("data-col"));
        }
        assert.ok(steps[0]!==steps[1],"the beat heard is not the clock's: "+steps);
        assert.deepEqual(tapped,steps,"a tap lands on the beat heard");
        await k("stage").click();
        const acted=await p.evaluate(async({T})=>{
          await look(T,0);acts.length=0;
          await look(T,.2);const heard=acts.splice(0);await look(T-.2,0);const still=acts.splice(0);await look(T,0);
          unlook();return {heard,still,back:acts.splice(0)};
        },beat);
        const drum=b=>((b%8+8)%8)%6;
        assert.deepEqual(acted,{heard:[drum(beat.m-1)],still:[],back:[drum(beat.m)]},"the stage acts on the beat heard");
        await k("stage").click();await k("play").click();await p.waitForFunction(()=>!App.Seq.playing);
        assert.deepEqual(await p.evaluate(()=>soundWords),[],"working sound says nothing");
        // A small laptop (1024 × 600) has the phone's face: the effect drawer pictures its scenes as large as the musicians
        // beside it and its tools as the rail does, and at the main phone's size every picture and name still fits its key.
        for(const [width,height] of [[1024,600],[824,384]]){
          await p.setViewportSize({width,height});await p.waitForFunction(()=>document.querySelector("#kids-root .kv-phone"));
          if(!await p.locator("#kids-root .kv-drawer-effects .ks-key").first().isVisible())await k("effectsOpen").click();
          const m=await p.evaluate(()=>{
            const box=e=>e.getBoundingClientRect(),keys=[...document.querySelectorAll("#kids-root .kv-drawer-effects .ks-key")];
            const least=list=>Math.min(...list.map(k=>box(k.querySelector("svg")).width));
            return {scene:least(keys.filter(k=>k.dataset.mode)),tool:least(keys.filter(k=>!k.dataset.mode)),
              source:box(document.querySelector("#kids-root .kv-sources .kv-musician .kv-character-wrap svg")).width,
              rail:box(document.querySelector("#kids-root .kv-bottom .kv-rail-key>svg")).width,
              fit:keys.every(k=>[...k.children].every(c=>{const a=box(c),b=box(k);return a.width>0 && a.left>=b.left-.5 && a.right<=b.right+.5 && a.top>=b.top-.5 && a.bottom<=b.bottom+.5;}))};
          });
          assert.ok(m.source>30 && m.scene>=m.source*.85 && m.tool>=m.rail-.5 && m.fit,width+"×"+height+" "+JSON.stringify(m));
        }
        assert.deepEqual(errs,[]);
      }finally{await ctx.close();}
    }
    // A song plays and the desk spends only on what moves (kids.css, kids-view.js sizes, kids-scopes.js). A musician's
    // picture has its card's size in px and is no grid item, so its moving mouth lays out that picture alone; the sockets
    // take their cell's size once per resize; the ring of the piece that plays only fades; a member pressed on stage sinks
    // where it stands. The spectrum is worked out only while a screen that reads it is shown, and a screen shown again
    // starts from the sound of now: no petal, no peak and no colour from before it was hidden.
    {
      const browser=reference.context().browser();
      const ctx=await browser.newContext({viewport:{width:1366,height:768}});
      const p=await ctx.newPage(),errs=[];p.on("pageerror",e=>errs.push(e.message));p.setDefaultTimeout(15000);
      try{
        await p.goto(new URL("?kids",reference.url()).href);
        await p.waitForFunction(()=>App.Kids?.active && document.querySelector("#kids-root .kv-cell"),null,{timeout:30000});
        const k=(s,attrs="")=>p.locator('#kids-root [data-k="'+s+'"]'+attrs).filter({visible:true});
        const frames=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        await k("note",'[data-row="3"][data-col="0"]').click(); // a kick on 1
        await k("track",'[data-index="2"]').click();await k("note",'[data-row="2"][data-col="2"]').click();await k("note",'[data-row="2"][data-col="6"]').click();
        const sizes=()=>p.evaluate(()=>{
          const box=e=>e.getBoundingClientRect(),near=(a,b)=>Math.abs(a-b)<.6,out=[];
          for(const card of document.querySelectorAll("#kids-root .kv-musician")){
            const wrap=card.querySelector(".kv-character-wrap"),face=wrap.querySelector("svg"),w=box(wrap),f=box(face);
            if(+card.dataset.index<4 && !(getComputedStyle(wrap).display==="block" && near(parseFloat(wrap.style.getPropertyValue("--face-w")),1.2*w.width)
              && near(parseFloat(wrap.style.getPropertyValue("--face-h")),w.height) && near(f.width,1.2*w.width) && near(f.height,w.height) && near(f.left+f.width/2,w.left+w.width/2)))
              out.push("face "+card.dataset.index+" "+[w.width,w.height,f.width,f.height].map(v=>v.toFixed(1)));
          }
          const cell=document.querySelector("#kids-root .kv-cell"),c=box(cell),side=Math.min(c.width,c.height)-4;
          for(const s of document.querySelectorAll("#kids-root .kv-socket")){
            const on=s.closest(".kv-cell").getAttribute("aria-pressed")==="true",want=on?Math.min(.92*side,128):Math.min(.64*side,53);
            if(!near(box(s).width,want) || !near(box(s).height,want))out.push("socket "+box(s).width.toFixed(1)+" for "+want.toFixed(1));
          }
          return [...new Set(out)];
        });
        assert.deepEqual(await sizes(),[],"pictures and sockets fit their cards and cells at 1366×768");
        await p.setViewportSize({width:1180,height:820});await frames();
        assert.deepEqual(await sizes(),[],"pictures and sockets follow a resize to 1180×820");
        // The spectrum while only the wave is shown (the filter bank stands in the header from 1401 px): none.
        await p.evaluate(()=>{const a=App.E?.anF||App.audio().anF,read=a.getFloatFrequencyData.bind(a);window.spectra=0;a.getFloatFrequencyData=b=>{window.spectra++;return read(b);};});
        await k("play").click();await p.waitForFunction(()=>App.Seq.playing);
        await p.waitForTimeout(700);
        assert.equal(await p.evaluate(()=>window.spectra),0,"no spectrum while no screen reads it");
        const ring=await p.evaluate(async()=>{
          const piece=document.querySelector("#kids-root .kv-pattern.sounding"),colours=new Set();
          for(let i=0;i<12;i++){colours.add(getComputedStyle(piece).outlineColor);await new Promise(requestAnimationFrame);}
          const a=document.getAnimations().find(a=>a.animationName==="kv-breathe");
          return {colours:[...colours],fades:a?.effect.pseudoElement==="::after" && a.effect.getKeyframes().every(f=>Object.keys(f).filter(k=>!["offset","computedOffset","easing","composite"].includes(k)).join()==="opacity")};
        });
        assert.deepEqual(ring,{colours:["rgb(240, 165, 58)"],fades:true},"the ring of the piece that plays fades over itself");
        await p.setViewportSize({width:1600,height:900});await frames();
        await comes(p,()=>window.spectra>0,true,"the header's filter bank reads the spectrum at 1600 px");
        await p.setViewportSize({width:1366,height:768});await frames();
        // The screens up close while the melody plays: the waterfall warms and the flower has its petal on 1.
        await k("scopes").click();
        await p.waitForFunction(()=>+document.querySelector('#kids-root [data-kid-screen="waterfall"]').dataset.heat>.3 && +document.querySelector('#kids-root [data-kid-screen="rhythm"]').dataset.beats.split(",")[0]>.5);
        await k("scopes").click();await k("play").click();await p.waitForFunction(()=>!App.Seq.playing);
        await p.waitForFunction(()=>+document.querySelector('#kids-root .kv-header [data-kid-screen="wave"]').dataset.level<5e-4); // the echoes have rung out
        const before=await p.evaluate(()=>{const n=window.spectra;for(const c of document.querySelectorAll("#kids-root .kv-scopes canvas"))delete c.dataset.level;return n;});
        await p.waitForTimeout(300);
        assert.equal(await p.evaluate(()=>window.spectra),before,"no spectrum while the screens are away");
        await k("scopes").click();
        const again=await p.evaluate(async()=>{
          const screen=s=>document.querySelector('#kids-root [data-kid-screen="'+s+'"]');
          while(!screen("waterfall").dataset.level)await new Promise(requestAnimationFrame);
          return {heat:+screen("waterfall").dataset.heat,beats:screen("rhythm").dataset.beats,smoothing:App.E.anF.smoothingTimeConstant};
        });
        assert.ok(again.heat<.1 && /^(0\.00,){7}0\.00$/.test(again.beats) && again.smoothing===.55,"screens shown again start from now: "+JSON.stringify(again));
        // A member pressed on stage sinks where it stands, with no key's edge under it.
        await k("scopes").click();await k("stage").click();
        const member=k("member").first();await member.click({trial:true}); // no click: waits until it stands still
        const r=await member.boundingBox();
        await p.mouse.move(r.x+r.width/2,r.y+r.height/2);await p.mouse.down();
        const pressed=await member.evaluate(m=>({box:m.getBoundingClientRect().toJSON(),shadow:getComputedStyle(m).boxShadow}));
        await p.mouse.up();
        const dx=pressed.box.x-r.x,dy=pressed.box.y-r.y;
        assert.ok(Math.abs(dx)<.6 && dy>-.6 && dy<3.1 && pressed.shadow==="none","a pressed member keeps its place: "+JSON.stringify({dx,dy,shadow:pressed.shadow}));
        assert.deepEqual(errs,[]);
      }finally{await ctx.close();}
    }
    console.log("Kids studio · touch targets and six viewports, inline picture rows and effects, independent kit rhythms, four audible characters, costumes, arrangement, shelf handoff and Undo, a picture to turn the band on its side over a band that plays on, the phone's face below the desk's size, captions of 13 px on the stage, the screens, the shelf and in the effect room, a tablet walked by touch (a hold's lift and a tap outside a menu pressing nothing, holds ended by a turn, no pinch, the sliders' drawn steps, the effect names, the cue and the shelf's row) · virtual mic "+voice.seconds.toFixed(2)+" s · console bounce peak "+imported.peak.toFixed(4)+", RMS "+imported.rms.toFixed(4));
  }finally{await context.close();}
};
