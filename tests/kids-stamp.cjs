"use strict";
const assert=require("node:assert/strict");

module.exports=async function kidsStamp(reference){
  const browser=reference.context().browser();
  const context=await browser.newContext({hasTouch:true,viewport:{width:1100,height:620}});
  const page=await context.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(8000);
  const root=page.locator("#kids-band");
  const control=k=>root.locator('[data-k="'+k+'"]');
  const pad=row=>root.locator('[data-k="pad"][data-row="'+row+'"]');
  const note=(row,col)=>root.locator('[data-k="note"][data-row="'+row+'"][data-col="'+col+'"]');
  const ghost=root.locator(".kv-stamp-ghost");
  const notes=()=>page.evaluate(()=>App.P.tracks[App.P.sel.t].clips[App.P.sel.p].map(n=>({...n})));
  const center=async el=>{const r=await el.boundingBox();return {x:r.x+r.width/2,y:r.y+r.height/2};};
  async function drag(row,over,col,finish){
    const from=await center(pad(row)),to=await center(note(over,col));
    await page.mouse.move(from.x,from.y);await page.mouse.down();
    try{
      await page.mouse.move(to.x,to.y,{steps:5});await ghost.waitFor();
      assert.equal(await note(row,col).evaluate(el=>el.classList.contains("kv-stamp-target")),true);
      if(row!==over)assert.equal(await note(over,col).evaluate(el=>el.classList.contains("kv-stamp-target")),false);
      assert.equal(await ghost.locator("svg").evaluate(el=>el.outerHTML),await pad(row).locator(".kv-row-picture svg").evaluate(el=>el.outerHTML));
      if(finish)await finish();
    }finally{await page.mouse.up();}
    await ghost.waitFor({state:"detached"});
    assert.equal(await root.locator(".kv-stamp-target").count(),0);
  }
  try{
    const url=new URL(reference.url());url.search="?kids";await page.goto(url.href);
    await pad(0).waitFor();await page.waitForFunction(()=>App.Kids.active);
    const suggestion=root.locator(".kv-suggested-beat");
    assert.equal(await suggestion.count(),0);
    await root.getByRole("button",{name:"Vybrat sadu: Zvířata"}).tap();
    assert.equal(await root.locator(".kv-board-name").innerText(),"Zvířata");
    assert.deepEqual(await root.locator(".kv-pad-name").allTextContents(),["Pes","Kočka","Pták","Žába","Sova","Cvrček"]);
    assert.deepEqual(await root.locator(".kv-beats i").allTextContents(),["1","2","3","4","5","6","7","8"]);
    await root.getByRole("button",{name:"Vybrat sadu: Farma"}).tap();
    assert.equal(await pad(1).getAttribute("aria-label"),"Přehrát zvuk: Prase");
    assert.equal(await pad(1).locator(".kv-pad-name").innerText(),"Prase");
    await pad(2).tap();assert.deepEqual(await notes(),[],"a tap auditions without writing a beat");
    const cue=await suggestion.evaluate(b=>({
      row:b.dataset.row,col:b.dataset.col,pressed:b.getAttribute("aria-pressed"),
      picture:b.querySelector(".kv-note-image svg").outerHTML,edge:getComputedStyle(b.querySelector(".kv-socket")).borderTopStyle
    }));
    assert.deepEqual(cue,{row:"2",col:"0",pressed:"false",picture:await pad(2).locator(".kv-row-picture svg").evaluate(s=>s.outerHTML),edge:"dashed"});
    await control("pattern").nth(1).tap();assert.equal(await suggestion.count(),0);
    await control("pattern").first().tap();await pad(0).tap();
    await control("play").tap();assert.equal(await suggestion.count(),0);await control("play").tap();
    await drag(1,3,6);
    const stamped=await notes();
    assert.deepEqual(stamped.map(n=>[n.n,n.s]),[[37,12]],"drop a pig on beat 7, even across another row");
    await pad(2).tap();assert.equal(await suggestion.count(),0,"occupied scores only show the child's own notes");
    await drag(1,3,6);assert.deepEqual(await notes(),stamped,"occupied notes keep their duration and expression");
    await control("undo").click();assert.deepEqual(await notes(),[],"one completed stamp makes one undo step");
    assert.equal(await control("undo").isDisabled(),true);
    await drag(2,1,1,async()=>{const out=await center(control("shelf"));await page.mouse.move(out.x,out.y);});
    assert.deepEqual(await notes(),[]);assert.equal(await page.evaluate(()=>App.KidsStore.slots().some(Boolean)),false);
    await drag(0,0,4,async()=>{await page.keyboard.press("Escape");});
    assert.deepEqual(await notes(),[],"an abandoned stamp leaves the clip empty");
    // Changing the pattern with another input while the original mouse is still held
    // cancels the old ghost before releasing; it cannot write into the next pattern.
    await drag(2,3,4,async()=>{
      await page.evaluate(()=>App.Kids.dispatch("pattern",1));
      await ghost.waitFor({state:"detached"});
    });
    assert.deepEqual(await notes(),[]);
    await drag(5,2,6,async()=>{
      await page.evaluate(()=>App.Kids.dispatch("track",8));
      await ghost.waitFor({state:"detached"});
    });
    assert.deepEqual(await notes(),[],"changing families on the same strip cancels the old stamp");
    await root.getByRole("button",{name:"Vybrat sadu: Farma"}).tap();
    await drag(0,3,2,async()=>{
      await control("shelf").evaluate(b=>b.click());
      await ghost.waitFor({state:"detached"});
    });
    await control("back").click();assert.deepEqual(await notes(),[],"opening the shelf cancels the stamp");
    if(browser.browserType().name()==="chromium"){
      // Playwright's tap cannot move a touch point. Send a real browser touch
      // sequence through CDP to exercise capture, cancellation and generated clicks.
      const cdp=await context.newCDPSession(page),start=await center(pad(3)),target=await center(note(1,5));
      const touch=(type,point)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:point?[{...point,id:1,radiusX:4,radiusY:4}]:[]});
      await touch("touchStart",start);await touch("touchMove",target);await ghost.waitFor();
      await touch("touchCancel");await ghost.waitFor({state:"detached"});assert.deepEqual(await notes(),[]);
      await touch("touchStart",start);await touch("touchMove",target);await ghost.waitFor();await touch("touchEnd");
      await page.waitForFunction(()=>App.P.tracks[App.P.sel.t].clips[App.P.sel.p].length===1);
      assert.deepEqual((await notes()).map(n=>[n.n,n.s]),[[39,10]]);
      // the browser makes the tap's click in its own time, after the touch has been handed over
      await control("undo").tap();await page.waitForFunction(()=>!App.P.tracks[App.P.sel.t].clips[App.P.sel.p].length);await cdp.detach();
    }
    // A second tap on the same picture takes it out without sounding it again.
    await page.evaluate(()=>{const original=App.KidsMusic.audition;window.testStampAuditions=0;
      App.KidsMusic.audition=(...args)=>{window.testStampAuditions++;return original(...args);};
    });
    await note(1,2).tap();assert.equal(await note(1,2).getAttribute("aria-label"),"Prase, políčko 3, odebrat");
    await note(1,2).tap();assert.equal(await note(1,2).getAttribute("aria-label"),"Prase, políčko 3, přidat");
    assert.deepEqual(await notes(),[]);assert.equal(await page.evaluate(()=>window.testStampAuditions),1);
    await note(1,2).click({button:"right"});assert.deepEqual(await notes(),[],"a secondary click never adds a note");
    await note(1,2).click({modifiers:["Control"]});assert.deepEqual(await notes(),[],"Control-click never adds a note either");
    await note(1,2).tap();const keep=await notes();
    await note(1,2).click({button:"right"});assert.deepEqual(await notes(),[]);
    await control("undo").tap();assert.deepEqual(await notes(),keep,"one Undo restores the exact removed note");
    const start=await center(note(1,2)),home=await center(pad(1));
    await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(home.x,home.y,{steps:5});
    await root.locator(".kv-stamp-ghost.kv-pull-out").waitFor();await page.mouse.up();
    assert.deepEqual(await notes(),[],"return a placed note to its sound pad");
    await control("rhythmTools").click();await control("arm").click();
    await page.waitForFunction(()=>{const c=App.Seq.now(App.P.sel.t);return c && c.step>=1 && c.step<4;});
    const from=await center(pad(0)),to=await center(note(2,7));
    await page.mouse.move(from.x,from.y);await page.mouse.down();
    try{
      const running=await notes();assert.equal(running.length,1,"armed pads record on press");
      await page.mouse.move(to.x,to.y,{steps:4});assert.equal(await ghost.count(),0);
    }finally{await page.mouse.up();}
    await control("play").click();
    const recorded=await notes();assert.equal(recorded.length,1);assert.equal(recorded[0].n,36);assert.notEqual(recorded[0].s,14);
    await songDrags(page,root,control,center);
    await copyAndPaint(page,root,control,center,note);
    await songPlaysOn(page,root,control,center);
    await playFromPlace(page,root,control,center);
    await stripSteady(page,control);
    assert.deepEqual(errors,[]);
    console.log("Picture score · sound stamps, cancellation and live pads; song inserts, reordering on the strip, a tap that selects a place's piece, right-click and pull-out removals, one Undo, all 32 places a key wide on the pages of the strip in six sizes, a letter copied onto another, rows painted by a swipe, a song that plays on through changes of its order, a held place the song plays from, page dots"+(browser.browserType().name()==="chromium"?", native touch and pen drags":""));
  }finally{await context.close();}
};

async function songDrags(page,root,key,center){
  const chain=()=>page.evaluate(()=>App.P.chain.slice()),icon=i=>key("pattern").nth(i);
  const mini=root.locator(".kv-chain-print i"),sheet=root.locator(".kv-sheet-arrange:not([hidden])");
  const setChain=value=>page.evaluate(c=>App.Kids.dispatch("chain",c),value);
  const ghost=root.locator(".kv-piece-ghost");
  async function pickup(source){
    const p=await center(source);await page.mouse.move(p.x,p.y);await page.mouse.down();
    await page.mouse.move(p.x+12,p.y,{steps:2});await ghost.waitFor();
  }
  async function over(el,side=.5){
    const box=await el.boundingBox();assert.ok(box);
    await page.mouse.move(box.x+box.width*side,box.y+box.height/2,{steps:5});
  }
  async function place(source,to,side=.5){
    await pickup(source);await over(to,side);await page.mouse.up();
    await ghost.waitFor({state:"detached"});
  }
  await setChain([0]);await icon(1).tap();assert.deepEqual(await chain(),[0],"a tap still selects the pattern");
  assert.ok((await mini.first().boundingBox()).width>=63.95,"every place in the song is a key wide");
  const plus=key("appendSlot");assert.ok(await plus.isVisible());
  await place(icon(2),key("arrange"),.9);assert.deepEqual(await chain(),[0,2]);
  assert.equal(await icon(1).getAttribute("aria-pressed"),"true","dragging a different piece leaves the edited pattern selected");
  assert.equal(await sheet.count(),0,"the chain stays on the score after a drop");
  await key("undo").click();assert.deepEqual(await chain(),[0],"one drop has one undo");
  await place(icon(2),plus);assert.deepEqual(await chain(),[0,2],"the inline addition slot accepts the held piece");
  await key("undo").click();
  await place(icon(3),mini.first(),.2);assert.deepEqual(await chain(),[3,0],"drop at a visible boundary");
  await pickup(icon(2));await over(key("arrange"),.9);await page.keyboard.press("Escape");await page.mouse.up();
  assert.deepEqual(await chain(),[3,0]);assert.equal(await icon(1).getAttribute("aria-pressed"),"true");
  await place(icon(2),key("shelf"));assert.deepEqual(await chain(),[3,0],"invalid drop never opens the sheet or changes the chain");
  await place(mini.first(),mini.last(),.8);
  assert.deepEqual(await chain(),[0,3]);assert.equal(await sheet.count(),0,"reorder the main strip without opening the editor");
  await key("undo").click();assert.deepEqual(await chain(),[3,0],"the main strip move has a single undo");
  await place(mini.first(),key("arrange"),.9);assert.deepEqual(await chain(),[0,3],"empty strip tail moves to the end");
  await key("undo").click();assert.deepEqual(await chain(),[3,0]);
  await mini.first().click({button:"right"});assert.deepEqual(await chain(),[0]);assert.equal(await sheet.count(),0);
  await key("undo").click();assert.deepEqual(await chain(),[3,0]);
  await mini.first().click({modifiers:["Control"]});assert.deepEqual(await chain(),[0],"Control-click also removes the occurrence once");
  await key("undo").click();assert.deepEqual(await chain(),[3,0]);
  const boardCell=root.locator('.kv-cell[data-row="2"][data-col="3"]');
  await pickup(mini.first());await over(boardCell);
  await root.locator(".kv-piece-ghost.kv-pull-out").waitFor();assert.deepEqual(await chain(),[3,0],"the minus badge previews removal");
  await page.keyboard.press("Escape");await page.mouse.up();assert.deepEqual(await chain(),[3,0]);
  await pickup(mini.first());await page.mouse.move(-2,-2);await page.mouse.up();
  assert.deepEqual(await chain(),[3,0],"releasing outside the application cancels the drop");
  await place(mini.first(),key("shelf"));assert.deepEqual(await chain(),[3,0],"another command is not a deletion target");
  await place(mini.first(),boardCell);assert.deepEqual(await chain(),[0]);assert.equal(await sheet.count(),0);
  await key("undo").click();assert.deepEqual(await chain(),[3,0],"pulling out one occurrence makes one undo checkpoint");
  // There is no separate editor: a tap on a place in the song brings that piece onto the board.
  await mini.first().tap();assert.equal(await icon(3).getAttribute("aria-pressed"),"true","a tap on a place in the song selects its piece");
  assert.equal(await sheet.count(),0);assert.deepEqual(await chain(),[3,0]);
  await place(icon(1),mini.nth(1),.2);assert.deepEqual(await chain(),[3,1,0],"place a new piece at the marked edge of the strip");
  await place(mini.first(),mini.last(),.8);assert.deepEqual(await chain(),[1,0,3],"reorder on the strip");
  await key("undo").click();await key("undo").click();assert.deepEqual(await chain(),[3,0]);
  // A song longer than the strip turns in pages: a place carried onto an arrow and held there turns to where it goes.
  await setChain([0,1,2,3,0,1,2,3,1,2]);assert.equal(await key("chainNext").isVisible(),true);
  await pickup(mini.first());await over(key("chainNext"));
  await page.waitForFunction(()=>document.querySelector('[data-k="chainNext"]').disabled);
  await over(mini.last(),.8);await page.mouse.up();await ghost.waitFor({state:"detached"});
  assert.deepEqual(await chain(),[1,2,3,0,1,2,3,1,2,0],"a long song turns in pages: carry one piece to its end");
  await key("undo").click();assert.deepEqual(await chain(),[0,1,2,3,0,1,2,3,1,2],"one move, one undo");
  const full=Array.from({length:32},(_,i)=>i%4);
  await setChain(full);await place(icon(1),key("arrange"),.9);
  assert.deepEqual(await chain(),full,"full chain preserves all 32 slots");
  assert.equal(await plus.isVisible(),false);
  // Carried on, a page at a time, to the page with the 17th and 18th places, and dropped in the gap between them.
  await firstPage(key);await pickup(mini.first());
  while(!await mini.nth(17).isVisible()){
    const was=await key("arrange").getAttribute("data-page");
    await over(key("chainNext"));await page.waitForFunction(p=>document.querySelector('[data-k="arrange"]').dataset.page!==p,was);
    await over(key("arrange"),.02);
  }
  const first=await mini.nth(16).boundingBox(),second=await mini.nth(17).boundingBox();
  await page.mouse.move((first.x+first.width+second.x)/2,first.y+first.height/2,{steps:5});
  await page.mouse.up();await ghost.waitFor({state:"detached"});
  const reordered=full.slice();reordered.splice(16,0,reordered.shift());
  assert.deepEqual(await chain(),reordered,"a page on, the gap picks the nearest boundary even when all 32 slots are used");
  assert.equal(await sheet.count(),0);await key("undo").click();assert.deepEqual(await chain(),full);
  // At every size each of the 32 places stands a key wide and tall on some page, inside a strip that never overflows.
  for(const [width,height] of [[1100,620],[1280,720],[1366,768],[1600,900],[1920,1080],[2560,1080]]){
    await page.setViewportSize({width,height});await firstPage(key);
    const seen=new Set();
    for(let turn=0;turn<16;turn++){
      const shown=await key("arrange").evaluate(el=>{
        const bounds=el.getBoundingClientRect();
        if(el.scrollHeight>el.clientHeight+1 || el.scrollWidth>el.clientWidth+1)return null;
        return Array.from(el.querySelectorAll(".kv-chain-print i")).map((tile,i)=>{
          if(!tile.getClientRects().length)return -1;
          const r=tile.getBoundingClientRect();
          return r.width<63.95 || r.height<63.95 || r.left<bounds.left || r.right>bounds.right || r.top<bounds.top || r.bottom>bounds.bottom?-2:i;
        });
      });
      assert.ok(shown && !shown.includes(-2),"every place a key wide inside the strip at "+width+"×"+height);
      shown.filter(i=>i>=0).forEach(i=>seen.add(i));
      if(await key("chainNext").isHidden() || await key("chainNext").isDisabled())break;
      await key("chainNext").click();
    }
    assert.equal(seen.size,32,"all 32 places can be reached at "+width+"×"+height);
  }
  await page.setViewportSize({width:1100,height:620});
  await setChain([1,1,2]);await mini.nth(1).click({button:"right"});assert.deepEqual(await chain(),[1,2],"only the picked occurrence is removed");
  await setChain([1]);await page.evaluate(()=>App.Kids.dispatch("song",true));await key("play").tap();
  const sourceNotes=()=>page.evaluate(()=>App.P.tracks.map(t=>t.clips));
  const beforeLast=await sourceNotes();await mini.first().click({button:"right"});
  assert.deepEqual(await chain(),[]);assert.deepEqual(await sourceNotes(),beforeLast);
  assert.equal(await page.evaluate(()=>!!App.P.song || App.Seq.playing),false,"removing the last playing slot leaves an empty song and stops it");
  await key("song").tap();assert.equal(await key("songAll").isDisabled(),true);await key("song").tap();
  await page.evaluate(()=>App.Kids.dispatch("song",true));assert.deepEqual(await chain(),[],"choosing a playback mode cannot silently reinsert the last deleted piece");
  await key("undo").click();assert.deepEqual(await chain(),[1]);assert.ok(await page.evaluate(()=>App.P.song));
  if(page.context().browser().browserType().name()==="chromium"){
    await setChain([0,1]);const cdp=await page.context().newCDPSession(page);
    const touch=(type,point)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:point?[{...point,id:1,radiusX:4,radiusY:4}]:[]});
    try{
      await touch("touchStart",await center(icon(3)));await touch("touchMove",await center(key("arrange")));await ghost.waitFor();await touch("touchCancel");
      assert.deepEqual(await chain(),[0,1]);
      await touch("touchStart",await center(icon(3)));await touch("touchMove",await center(key("arrange")));await ghost.waitFor();await touch("touchEnd");
      assert.deepEqual(await chain(),[0,1,3]);
      await touch("touchStart",await center(mini.last()));await touch("touchMove",await center(boardCell));
      await root.locator(".kv-piece-ghost.kv-pull-out").waitFor();await touch("touchCancel");assert.deepEqual(await chain(),[0,1,3]);
      await touch("touchStart",await center(mini.last()));await touch("touchMove",await center(boardCell));await ghost.waitFor();await touch("touchEnd");
      assert.deepEqual(await chain(),[0,1]);await key("undo").tap();assert.deepEqual(await chain(),[0,1,3]);
      const firstMini=await mini.first().boundingBox();
      await touch("touchStart",await center(mini.last()));
      await touch("touchMove",{x:firstMini.x+firstMini.width*.2,y:firstMini.y+firstMini.height/2});await ghost.waitFor();await touch("touchEnd");
      assert.deepEqual(await chain(),[3,0,1],"a touch moves an existing main-strip picture");
      assert.equal(await sheet.count(),0);await key("undo").tap();assert.deepEqual(await chain(),[0,1,3]);
      const from=await center(icon(2)),to=await center(key("arrange"));
      await cdp.send("Input.dispatchMouseEvent",{type:"mousePressed",...from,button:"left",buttons:1,clickCount:1,pointerType:"pen"});
      await cdp.send("Input.dispatchMouseEvent",{type:"mouseMoved",...to,button:"left",buttons:1,pointerType:"pen"});
      await ghost.waitFor();
      await cdp.send("Input.dispatchMouseEvent",{type:"mouseReleased",...to,button:"left",buttons:0,clickCount:1,pointerType:"pen"});
      assert.deepEqual(await chain(),[0,1,3,2],"a pen drag appends one piece");
    }finally{await cdp.detach();}
  }
}

// The first page of the song strip.
async function firstPage(key){
  // After a change of window size the strip is laid out on the next frame: let it settle before reading the arrows.
  await key("arrange").evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  while(await key("chainPrev").isVisible() && !await key("chainPrev").isDisabled())await key("chainPrev").click();
}

// A piece letter dropped on another copies every part's notes into it; a swipe from an empty beat paints its row.
async function copyAndPaint(page,root,key,center,note){
  const letter=i=>key("pattern").nth(i);
  const piece=p=>page.evaluate(p=>App.P.tracks.map(t=>t.clips[p].map(n=>[n.n,n.s,n.l,+n.v.toFixed(2)])),p);
  const sounds=()=>page.evaluate(()=>window.paintSounds);
  await page.evaluate(()=>{
    App.Kids.dispatch("chain",[0]);App.Kids.dispatch("song",false);
    for(const t of App.P.tracks)for(let p=0;p<4;p++)t.clips[p]=[];App.commit();
    App.Kids.dispatch("pattern",2);App.Kids.dispatch("track",4);App.Kids.dispatch("note",5,7); // C holds a note of its own
    App.Kids.dispatch("pattern",0);App.Kids.dispatch("note",0,0);App.Kids.dispatch("expression",2,3);
    App.Kids.dispatch("track",1);App.Kids.dispatch("note",3,6);App.Kids.dispatch("track",4);
    window.paintSounds=0;const hear=window.paintHear=App.KidsMusic.audition;
    App.KidsMusic.audition=function(...args){window.paintSounds++;return hear.apply(this,args);};
  });
  const a=await piece(0),from=await center(letter(0)),to=await center(letter(2));
  await page.mouse.move(from.x,from.y);await page.mouse.down();
  try{
    await page.mouse.move(to.x,to.y,{steps:6});
    assert.deepEqual(await root.locator(".kv-letter-zone").evaluateAll(els=>els.map(e=>e.dataset.index+(e.classList.contains("kv-stamp-target")?"*":""))),
      ["1","2*","3"],"while a letter is carried the others are outlined, the one under the finger the most");
  }finally{await page.mouse.up();}
  assert.deepEqual(await piece(2),a,"every part of A is now in C, and what C held is gone");
  assert.equal(await letter(2).getAttribute("aria-pressed"),"true","the copy comes onto the board");
  assert.equal(await root.locator(".kv-flash").innerText(),"Dílek A je zkopírovaný do C");
  await key("undo").click();assert.equal((await piece(2)).flat().length,1,"one Undo gives C back what it held");
  await key("redo").click();assert.deepEqual(await piece(2),a);
  const steps=await page.evaluate(()=>App.KidsStore.canRedo());
  await page.mouse.move(to.x,to.y);await page.mouse.down();await page.mouse.move(to.x+14,to.y,{steps:3});await page.mouse.move(to.x,to.y,{steps:3});await page.mouse.up();
  assert.deepEqual(await piece(2),a,"a letter dropped on itself does nothing");assert.equal(await page.evaluate(()=>App.KidsStore.canRedo()),steps);
  // An empty piece is not copied over one with notes: its letter shakes, the toast says it is empty, nothing changes.
  assert.equal((await piece(3)).flat().length,0);
  const d=await center(letter(3));
  // The shake is short: it is noted as it starts, not looked for after the questions below.
  await letter(3).evaluate(b=>{window.shook=0;b.animate=function(...a){window.shook++;return Element.prototype.animate.apply(this,a);};});
  await page.mouse.move(d.x,d.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:6});await page.mouse.up();
  assert.deepEqual(await piece(2),a,"C keeps its notes");assert.equal(await page.evaluate(()=>App.KidsStore.canRedo()),steps,"and no step is made");
  assert.equal(await root.locator(".kv-flash").innerText(),"Dílek D je prázdný");
  assert.equal(await letter(3).evaluate(b=>{delete b.animate;return window.shook;}),1,"the empty letter shakes, once");
  // A swipe from an empty beat along its row: every empty beat it crosses gets a note that sounds; one step back.
  await letter(3).tap();await page.evaluate(()=>App.Kids.dispatch("note",2,4));
  const row=()=>page.evaluate(()=>App.KidsMusic.grid(App.P,App.KidsMusic.part(App.P),App.P.sel.p)[2].join(""));
  const heard=await sounds(),start=await center(note(2,1)),end=await center(note(2,6));
  await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y+10,{steps:5});await page.mouse.up();
  assert.equal(await row(),"01111110","a beat already filled stays as it was");
  assert.equal(await sounds()-heard,5,"each new note sounds as it lands");
  await key("undo").click();assert.equal(await row(),"00001000","the whole stroke is one step back");
  if(page.context().browser().browserType().name()==="chromium"){
    const cdp=await page.context().newCDPSession(page);
    const touch=(type,p)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:p?[{...p,id:1,radiusX:4,radiusY:4}]:[]});
    const a6=await center(note(2,6)),a1=await center(note(2,1));
    await touch("touchStart",a6);for(let k=1;k<=6;k++)await touch("touchMove",{x:a6.x+(a1.x-a6.x)*k/6,y:a6.y});await touch("touchEnd");
    await page.waitForFunction(()=>App.KidsMusic.grid(App.P,App.KidsMusic.part(App.P),App.P.sel.p)[2].join("")==="01111110");
    await key("undo").tap();assert.equal(await row(),"00001000","a finger paints the other way too");await cdp.detach();
  }
  await note(2,2).tap();assert.equal(await row(),"00101000","a tap still places one note");
  await note(2,2).tap();assert.equal(await row(),"00001000","and a second tap takes it out");
  const up=await center(note(2,6));
  await page.mouse.move(up.x,up.y);await page.mouse.down();await page.mouse.move(up.x,up.y-46,{steps:4});await page.mouse.up();
  assert.equal(await row(),"00001000","a press that moves up or down paints nothing");
  await page.evaluate(()=>{App.KidsMusic.audition=window.paintHear;});
}

// While the whole song plays, a change of its order lets it play on from the place that was playing, at its new
// position and on the beat it was on; a place taken out hands on to the place that now stands there.
async function songPlaysOn(page,root,key,center){
  const mini=root.locator(".kv-chain-print i"),ghost=root.locator(".kv-piece-ghost");
  const at=()=>page.evaluate(()=>{const f=App.Seq.frame();return f?{si:f.si,step:f.step,pat:f.pat,t:App.E.ctx.currentTime*App.P.bpm/15}:null;});
  // On its beat: as many steps on as the clock has gone since, however long this machine took between the two looks.
  const onBeat=(a,b)=>Math.abs((b.step-a.step)-(b.t-a.t))<=1.6;
  const settled=()=>page.waitForFunction(()=>!!App.Seq.frame());
  async function drop(source,target,side=.5){
    const a=await center(source),b=await target.boundingBox();
    await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(a.x+12,a.y,{steps:2});await ghost.waitFor();
    await page.mouse.move(b.x+b.width*side,b.y+b.height/2,{steps:3});
    const before=await at();await page.mouse.up();await ghost.waitFor({state:"detached"});await settled();
    return {before,after:await at()};
  }
  await page.evaluate(()=>{App.Kids.dispatch("chain",[0,1,2,3]);App.Kids.dispatch("song",true);});
  await key("play").click();
  const near=(slot,a,b)=>page.waitForFunction(([s,a,b])=>{const f=App.Seq.frame();return f && f.si===s && f.step>=a && f.step<=b;},[slot,a,b],{timeout:15000});
  await near(2,2,7);
  let {before,after}=await drop(key("pattern").nth(3),mini.first(),.2);
  assert.deepEqual(await page.evaluate(()=>App.P.chain),[3,0,1,2,3]);
  assert.ok(before.si===2 && after.si===3 && after.pat===2 && onBeat(before,after),
    "a piece put in before C: C plays on at its new place, on its beat "+JSON.stringify([before,after]));
  await near(1,2,7);
  ({before,after}=await drop(mini.nth(1),mini.last(),.8));
  assert.deepEqual(await page.evaluate(()=>App.P.chain),[3,1,2,3,0]);
  assert.ok(before.si===1 && after.si===4 && after.pat===0 && onBeat(before,after),
    "the playing place carried to the end plays on there "+JSON.stringify([before,after]));
  await near(1,2,7);
  // What the scheduler had already sent of the place taken out (a tenth of a second) still sounds, with no gap after.
  before=await at();await mini.nth(1).click({button:"right"});await settled();
  await page.waitForFunction(()=>App.Seq.frame()?.pat===2,null,{timeout:3000});after=await at();
  assert.deepEqual(await page.evaluate(()=>App.P.chain),[3,2,3,0]);
  assert.ok(after.si===1 && after.pat===2 && onBeat(before,after),
    "the playing place taken out hands on to the place now standing there "+JSON.stringify([before,after]));
  await key("play").click();
}

// The strip's rows follow the whole song, never the page shown: as places are added one by one the board keeps its
// height until a place needs another row, it stays put as the pages turn, and a short song keeps the big board.
// A place held on the song strip plays the whole song from there. Stopped, it is where PLAY starts, once, and it
// breathes until then or until the order changes; playing, the song goes there at once and plays on. A tap on a place
// still chooses its piece, and a drag still carries it.
async function playFromPlace(page,root,key,center){
  const mini=root.locator(".kv-chain-print i");
  const marked=()=>mini.evaluateAll(t=>t.flatMap((x,i)=>x.classList.contains("kv-start")?[i]:[]));
  const at=()=>page.evaluate(()=>App.Seq.frame()?.si??null);
  const place=s=>page.waitForFunction(s=>App.Seq.frame()?.si===s,s,{timeout:6000});
  async function hold(i,during){
    const c=await center(mini.nth(i));await page.mouse.move(c.x,c.y);await page.mouse.down();
    try{
      await page.waitForTimeout(350);
      if(during)await during(i);
      await page.waitForFunction(()=>!document.querySelector("#kids-band .kv-chain-print i.holding"),null,{timeout:2000});
    }finally{await page.mouse.up();}
  }
  await page.evaluate(()=>{App.Kids.dispatch("song",false);App.Kids.dispatch("chain",[0,1,2,3,0,1]);});
  await hold(3,async i=>{
    const ring=await mini.nth(i).evaluate(t=>({holding:t.classList.contains("holding"),ring:getComputedStyle(t.querySelector(".kv-hold")).visibility}));
    assert.deepEqual(ring,{holding:true,ring:"visible"},"a held place fills its ring");
  });
  assert.deepEqual([await marked(),await page.evaluate(()=>[App.P.song,App.Seq.playing,document.querySelector("#kids-band .kv-flash").textContent])],[[3],[1,false,"Přehrát začne od 4. místa"]],
    "held while stopped: the whole song will start at the fourth place, which breathes, and the band says so");
  assert.equal(await mini.nth(3).evaluate(t=>getComputedStyle(t,"::after").animationName),"kv-breathe","the place breathes (its ring, drawn over it)");
  await key("play").click();await place(3);
  assert.deepEqual(await marked(),[],"PLAY starts there and the place stops breathing");
  await key("play").click();await key("play").click();await place(0);
  assert.ok(await at()===0,"once: the next PLAY starts the song at its beginning");
  const run=await page.evaluate(()=>App.Seq.runId);
  await hold(4);await place(4);
  assert.deepEqual(await page.evaluate(run=>[App.Seq.playing,App.Seq.runId===run],run),[true,true],"held while playing: the song goes on from the fifth place, with no stop");
  await key("play").click();
  await mini.nth(2).click();
  assert.deepEqual([await page.evaluate(()=>App.P.sel.p),await marked()],[2,[]],"a tap still chooses the place's piece");
  const c=await center(mini.nth(1));await page.mouse.move(c.x,c.y);await page.mouse.down();await page.waitForTimeout(300);await page.mouse.up();
  assert.deepEqual([await page.evaluate(()=>App.P.sel.p),await marked()],[1,[]],"a short hold is a tap");
  await hold(5);assert.deepEqual(await marked(),[5]);
  await page.evaluate(()=>App.Kids.dispatch("chain",[1,0,2,3,0,1]));
  assert.deepEqual(await marked(),[],"a new order forgets the place");
  await key("play").click();await place(0);await key("play").click();
  await hold(2);assert.deepEqual(await marked(),[2]);
  const from=await center(mini.nth(0)),to=await mini.nth(4).boundingBox();
  await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(from.x+14,from.y,{steps:2});
  await root.locator(".kv-piece-ghost").waitFor();await page.mouse.move(to.x+to.width*.8,to.y+to.height/2,{steps:4});await page.mouse.up();
  await root.locator(".kv-piece-ghost").waitFor({state:"detached"});
  assert.deepEqual([await page.evaluate(()=>App.P.chain),await marked()],[[0,2,3,0,1,1],[]],"a place carried along the strip moves, and the order it makes forgets the held place");
}
async function stripSteady(page,key){
  const look=()=>page.evaluate(()=>{
    const beat=document.querySelector('#kids-band [data-k="note"]').getBoundingClientRect().height,prev=document.querySelector('[data-k="chainPrev"]'),next=document.querySelector('[data-k="chainNext"]');
    // The places of a page stand between the arrows with no gap of their own; dots under the strip's name count the pages.
    const shown=[...document.querySelectorAll("#kids-band .kv-chain-print i")].filter(t=>t.getClientRects().length).map(t=>t.getBoundingClientRect());
    const dots=document.querySelector("#kids-band .kv-strip-dots"),lit=[...dots.children].findIndex(d=>d.classList.contains("on"));
    return {beat:+beat.toFixed(1),rows:+document.querySelector('[data-k="arrange"]').style.getPropertyValue("--strip-rows"),
      arrows:prev.hidden?"":[prev,next].map(b=>{const r=b.getBoundingClientRect();return Math.round(r.x)+","+Math.round(r.y);}).join("/"),
      before:prev.hidden?0:Math.round(Math.min(...shown.map(r=>r.left))-prev.getBoundingClientRect().right),after:prev.hidden?0:Math.round(next.getBoundingClientRect().left-Math.max(...shown.map(r=>r.right))),
      dots:dots.hidden?"":dots.children.length+":"+lit,dotSize:dots.hidden?0:Math.min(...[...dots.children].map(d=>d.getBoundingClientRect().height))};
  });
  const settle=()=>page.waitForTimeout(110); // the strip is laid out on the next frame after a resize
  const song=n=>page.evaluate(n=>App.Kids.dispatch("chain",Array.from({length:n},(_,i)=>i%4)),n);
  for(const [width,height] of [[1920,1080],[1366,768],[1100,620]]){
    await page.setViewportSize({width,height});await song(1);await settle();
    let was=await look();const steps=[],short=was.beat;
    if(width===1920)assert.ok(was.beat>=115,"a short song keeps the big board at 1920×1080: "+was.beat);
    for(let n=2;n<=32;n++){
      await song(n);await settle();const now=await look();
      if(now.beat!==was.beat){
        assert.ok(now.rows===was.rows+1,"the board changes only when a place needs another row ("+n+" places at "+width+"×"+height+")");
        steps.push(n);
      }else assert.equal(now.rows,was.rows);
      was=now;
    }
    assert.ok(steps.length<=3,"rows at "+width+"×"+height+" come at "+steps);
    for(let n=31;n>=1;n-=10){await song(n);await settle();}
    assert.equal((await look()).beat,short,"taking places out gives the rows back to the board");
    await song(30);await settle();await firstPage(key);
    const beats=new Set(),arrows=new Set();
    for(let turn=0;turn<10;turn++){
      const seen=await look();beats.add(seen.beat);if(seen.arrows)arrows.add(seen.arrows);
      const last=await key("chainNext").isHidden() || await key("chainNext").isDisabled();
      if(seen.arrows){
        const pages=+seen.dots.split(":")[0];
        assert.ok(seen.dots===pages+":"+turn && pages>=2 && seen.dotSize>=5,"page "+(turn+1)+" of "+pages+" is the dot lit under the strip's name at "+width+"×"+height+": "+JSON.stringify(seen));
        assert.ok(seen.before>=0 && seen.before<=9 && (last || seen.after>=0 && seen.after<=9 && Math.abs(seen.before-seen.after)<=1),"the places stand between the arrows with no gap of their own at "+width+"×"+height+": "+JSON.stringify(seen));
      }else assert.equal(seen.dots,"","one page needs no dots");
      if(last)break;
      await key("chainNext").click();await settle();
    }
    assert.equal(beats.size,1,"the board keeps its height as the pages turn at "+width+"×"+height+": "+[...beats]);
    assert.ok(arrows.size<=1,"the arrows stay where they are at "+width+"×"+height+": "+[...arrows]);
  }
  await page.setViewportSize({width:1100,height:620});
}
