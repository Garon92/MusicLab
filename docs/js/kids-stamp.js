/* Picture drags on the score and the song share one pointer and one drop. */
(() => {
  "use strict";
  let surface,send,events,drag,blockedClick;
  const PLACE_HOLD=900; // ms a place on the song strip is held to play the song from there, as long as other holds
  const pads='[data-k="pad"][data-row]',cells='[data-k="note"][data-col]';
  const effect='#kids-inline-sound [data-sound="pad"]',preview='[data-k="arrange"]',miniature=".kv-chain-print i";
  const sources=[pads,cells+'[aria-pressed="true"]','[data-k="pattern"]','[data-k="addPiece"]','[data-k="piece"]',miniature].join(",");
  function target(node=null,index=null,edge=""){
    if(node!==drag.target || edge!==drag.edge){
      if(drag.target){drag.target.classList.remove("kv-stamp-target");delete drag.target.dataset.dropEdge;}
      if(node){node.classList.add("kv-stamp-target");if(edge)node.dataset.dropEdge=edge;}
    }
    drag.target=node;drag.index=index;drag.edge=edge;
  }
  function reset(suppress=false){
    if(!drag)return;
    const {source,id,ghost,capture}=drag,painted=drag.kind==="paint" && drag.painting;
    if(suppress)blockedClick={id,until:performance.now()+850};
    clearTimeout(drag.turnTimer);clearTimeout(drag.holdTimer);source.classList.remove("holding");
    if(drag.frame)cancelAnimationFrame(drag.frame);
    target();ghost?.remove();source.classList.remove("kv-stamp-lift");
    surface.classList.remove("kv-stamping","kv-stamping-sound","kv-stamping-note","kv-stamping-pieces","kv-painting");
    drag.lane?.classList.remove("kv-stamp-lane");drag.zone?.classList.remove("kv-piece-zone");
    for(const letter of drag.letters||[])letter.classList.remove("kv-letter-zone");
    drag=null;
    if(capture.hasPointerCapture(id))capture.releasePointerCapture(id);
    if(painted)send("painted"); // however a stroke ends, what it painted is one step back
  }
  function start(e){
    // Another finger calls off this pointer's drag. Only a drag that had lifted loses its click: a finger that only
    // rested on a picture is still a tap when it lets go (kids-touch.js gives it the click the browser keeps back).
    if(drag && drag.id!==e.pointerId)reset(!!drag.ghost);
    const secondary=e.pointerType==="mouse" && (e.button===2 || (e.button===0 && e.ctrlKey));
    if((e.button!==0 && !secondary) || !e.isPrimary)return;
    blockedClick=null;
    const source=e.target.closest?.(secondary?cells+','+miniature+',[data-k="piece"]':sources);
    // A press on an empty beat may become a swipe that paints its row (paintTo); until it moves it is a tap or a hold.
    const blank=!secondary && !source && !drag?e.target.closest?.(cells+'[aria-pressed="false"]'):null;
    if(blank && !blank.closest("[inert]")){
      drag={id:e.pointerId,source:blank,capture:blank,kind:"paint",music:true,secondary:false,project:App.P,part:App.KidsMusic.part(App.P),
        pattern:App.P.sel.p,chain:null,row:Number(blank.dataset.row),col:Number(blank.dataset.col),lastCol:Number(blank.dataset.col),
        x:e.clientX,y:e.clientY,panel:null,board:blank.closest(".kv-board"),lane:blank.closest(".kv-lane"),ghost:null,target:null};
      try{blank.setPointerCapture(e.pointerId);}catch{}
      return;
    }
    if(drag || !source || source.disabled || source.closest("[inert]"))return;
    const mini=source.matches(miniature),kind=mini?"piece":source.dataset.k;
    // Armed pads belong to live recording as soon as they are pressed.
    if(kind==="pad" && surface.querySelector('[data-k="arm"]')?.getAttribute("aria-pressed")==="true")return;
    const music=kind==="pad" || kind==="note";
    drag={id:e.pointerId,source,capture:source,kind,music,secondary,project:App.P,part:App.KidsMusic.part(App.P),pattern:App.P.sel.p,
      chain:music?null:App.P.chain.slice(),row:Number(source.dataset.row),col:Number(source.dataset.col),
      sourceIndex:mini?Array.from(source.parentElement.children).indexOf(source):Number(source.dataset.index),
      x:e.clientX,y:e.clientY,panel:source.closest(".kv-sheet-arrange"),board:source.closest(".kv-board"),
      lane:source.closest(".kv-lane"),ghost:null,target:null};
    try{source.setPointerCapture(e.pointerId);}catch{} // Window listeners still receive an uncaptured mouse.
    // A place on the song strip held still plays the whole song from there (kids.js playFrom), and its ring fills while
    // it is held; moved, it is carried instead, and a short tap still brings its piece onto the board.
    if(mini && !secondary){
      source.style.setProperty("--hold-time",PLACE_HOLD+"ms");source.classList.add("holding");
      drag.holdTimer=setTimeout(()=>{
        if(!drag || drag.source!==source || drag.ghost || !validSource())return;
        const index=drag.sourceIndex,stopped=!App.Seq.playing;reset(true);
        if(send("playFrom",index) && stopped)App.KidsView.flash("startFrom",index+1); // heard at once while playing
      },PLACE_HOLD);
    }
    if(secondary){e.preventDefault();e.stopPropagation();}
  }
  function validSource(){
    if(drag.project!==App.P || surface.hidden)return false;
    // Page arrows can replace the original song tile during a drag. Once it is
    // lifted its position belongs to the chain snapshot, and the sheet owns capture.
    if(drag.ghost && drag.panel){
      if(drag.panel.hidden || !drag.panel.classList.contains("kv-sheet-arrange"))return false;
    }else if(!surface.contains(drag.source) || drag.source.closest("[hidden],[inert]"))return false;
    if(drag.music)return drag.part===App.KidsMusic.part(App.P) && drag.pattern===App.P.sel.p &&
      (drag.kind!=="note" || drag.source.getAttribute("aria-pressed")==="true");
    return App.P.chain.length===drag.chain.length && drag.chain.every((p,i)=>p===App.P.chain[i]);
  }
  function watchSource(){
    if(!validSource())reset(true);
    else drag.frame=requestAnimationFrame(watchSource);
  }
  function lift(){
    const {source,kind,music}=drag;
    clearTimeout(drag.holdTimer);source.classList.remove("holding");
    const image=kind==="pad"?".kv-row-picture svg":kind==="note"?".kv-note-image svg":":scope > svg";
    const art=source.querySelector(image);
    if(!art || (kind==="note" && !source.liftNote())){reset(true);return false;}
    const ghost=document.createElement("div");ghost.className="kv-stamp-ghost";ghost.setAttribute("aria-hidden","true");
    ghost.style.setProperty("--stamp-ink",getComputedStyle(source).getPropertyValue(music?"--row-ink":"--piece"));
    ghost.append(art.cloneNode(true));surface.append(ghost);drag.ghost=ghost;
    source.classList.add("kv-stamp-lift");
    surface.classList.add("kv-stamping",kind==="pad"?"kv-stamping-sound":kind==="note"?"kv-stamping-note":"kv-stamping-pieces");
    if(kind==="pad")drag.lane.classList.add("kv-stamp-lane");
    if(!music){
      ghost.classList.add("kv-piece-ghost");
      const pattern=kind==="piece"?drag.chain[drag.sourceIndex]:drag.sourceIndex;
      const letter=document.createElement("b");letter.textContent="ABCD"[pattern];ghost.append(letter);
      if(kind==="piece" || drag.chain.length<32){
        drag.zone=drag.panel?drag.panel.querySelector(".kv-chain-slots"):surface.querySelector(preview);
        drag.zone?.classList.add("kv-piece-zone");
      }
      // A piece letter may also land on another letter, which it copies: the other letters are outlined while it is carried.
      if(kind==="pattern"){
        drag.letters=Array.from(surface.querySelectorAll('[data-k="pattern"]')).filter(b=>b!==source);
        for(const letter of drag.letters)letter.classList.add("kv-letter-zone");
      }
      // The strip owns a carried place, which a turned page may hide; the sheet owned it the same way.
      const owner=drag.panel||(kind==="piece"?drag.zone:null);
      if(owner){
        try{owner.setPointerCapture(drag.id);drag.capture=owner;}catch{}
      }
    }
    drag.frame=requestAnimationFrame(watchSource);return true;
  }
  function aimSound(pointed){
    const cell=pointed?.closest(cells);
    if(drag.kind==="note"){
      const open=cell && drag.board.contains(cell) && cell.getAttribute("aria-pressed")==="false"?cell:null;
      target(open);
      const lane=open?.closest(".kv-lane")||drag.lane;
      if(drag.pictureLane!==lane){
        drag.ghost.replaceChildren(lane.querySelector(".kv-row-picture svg").cloneNode(true));
        drag.ghost.style.setProperty("--stamp-ink",getComputedStyle(lane).getPropertyValue("--row-ink"));
        drag.pictureLane=lane;
      }
      return;
    }
    // On the phone's face a sound carried onto a closed Efekty and held there opens its drawer, to land on the pad.
    turnWhenHeld(pointed?.closest('[data-k="effectsOpen"][aria-pressed="false"]')||null);
    const fx=pointed?.closest(effect);
    if(fx){target(fx);return;}
    // Crossing another row still stamps the picture the child picked up.
    target(cell && drag.board.contains(cell)?drag.lane.querySelector('[data-col="'+cell.dataset.col+'"]'):null);
  }
  function turnWhenHeld(button){
    if(drag.turn===button)return;
    clearTimeout(drag.turnTimer);drag.turn=button;
    if(!button)return;
    // Held over a page arrow, the carried piece turns a page, and another while it stays there.
    drag.turnTimer=setTimeout(()=>{
      if(!drag || !validSource() || !button.isConnected || button.disabled)return;
      button.click();drag.turn=null;
      if(drag.panel){drag.zone=drag.panel.querySelector(".kv-chain-slots");drag.zone.classList.add("kv-piece-zone");}
      aim(drag.pointerX,drag.pointerY);
    },550);
  }
  function miniAtGap(items,x,y){
    // Only bridge the narrow gutters. The unoccupied tail of the strip stays
    // an append target, even when the real pieces wrap onto a second row.
    let closest=null,distance=Infinity;
    for(const tile of items){
      const r=tile.getBoundingClientRect(),dx=Math.max(r.left-x,0,x-r.right),dy=Math.max(r.top-y,0,y-r.bottom);
      if(dx<=2 && dy<=2 && dx*dx+dy*dy<distance){
        closest=tile;distance=dx*dx+dy*dy;
      }
    }
    return closest;
  }
  function aimPieces(pointed,x,y){
    const letter=drag.kind==="pattern"?pointed?.closest('[data-k="pattern"]'):null;
    if(letter && drag.letters.includes(letter)){turnWhenHeld(null);target(letter,Number(letter.dataset.index));return;}
    const list=drag.zone;
    if(!list){target();return;}
    // A page arrow, or on the phone's face a closed Pořadí, held under a carried piece turns the page or opens the strip.
    const arrow=pointed?.closest('.kv-page-key,[data-k="orderOpen"][aria-pressed="false"]');
    turnWhenHeld(arrow && !arrow.disabled?arrow:null);
    if(arrow && list.contains(arrow)){target();return;}
    if(!pointed || !list.contains(pointed)){target();return;}
    const strip=drag.panel?list:list.querySelector(".kv-chain-print");
    const items=Array.from(drag.panel?strip.children:strip.querySelectorAll(":scope > i"));
    let tile=drag.panel?pointed.closest(".kv-piece,.kv-vacant"):pointed.closest(miniature);
    if(!tile){
      if(drag.panel)tile=items.find(item=>x<=item.getBoundingClientRect().right) || items.at(-1);
      // In the phone's Pořadí the places flow with the + in their row (the strip has no box of its own there), so its
      // gutters belong to the row around them.
      else if(strip.contains(pointed) || pointed===strip.parentElement && !strip.getClientRects().length)tile=miniAtGap(items,x,y);
    }
    if(tile && !tile.classList.contains("kv-vacant")){
      const box=tile.getBoundingClientRect(),after=x>box.left+box.width/2;
      const i=drag.panel?Number(tile.dataset.index):items.indexOf(tile);
      target(tile,i+(after?1:0),after?"after":"before");
    }else if(drag.panel){
      const vacant=items.find(item=>item.classList.contains("kv-vacant"));
      target(vacant || items.at(-1) || list,drag.chain.length,vacant || !items.length?"before":"after");
    }else if(items.length===32)target(items.at(-1),items.length,"after");
    else target(list,drag.chain.length,"append");
  }
  function canPullOut(pointed,x,y){
    if(!pointed || !surface.contains(pointed) || pointed.closest("[inert]") || drag.panel && !drag.panel.contains(pointed))return false;
    // Returning a note to a pictured source is the reverse of stamping it.
    if(drag.kind==="note")return !!pointed.closest(pads+',[data-k="track"]');
    if(drag.kind!=="piece" || drag.zone.contains(pointed))return false;
    // The score and banks accept a piece pulled off its strip. Crossing a
    // transport, effect control or page arrow while carrying it cancels the drop.
    const control=pointed.closest('button,summary,input,select,[role="slider"]');
    if(control && !control.matches([cells,pads,'[data-k="track"]','[data-k="pattern"]','[data-k="addPiece"]','[data-k="removePiece"]'].join(",")))return false;
    const r=drag.zone.getBoundingClientRect(),margin=14;
    return x<r.left-margin || x>r.right+margin || y<r.top-margin || y>r.bottom+margin;
  }
  function aim(x,y){
    const pointed=document.elementFromPoint(x,y);
    drag.pointerX=x;drag.pointerY=y;
    if(drag.music)aimSound(pointed);else aimPieces(pointed,x,y);
    drag.remove=!drag.target && canPullOut(pointed,x,y);
    drag.ghost.classList.toggle("kv-pull-out",drag.remove);
    drag.ghost.style.left=x+"px";drag.ghost.style.top=y+"px";
  }
  // A swipe from an empty beat paints its row once it has moved mostly sideways: that beat and every empty beat of the
  // row the finger passes get a note, by the finger's place across the board, so a hand drifting off the row still
  // paints it. Moving mostly up or down, or after a hold has answered, it stays a tap or a hold.
  function columnAt(x){
    const keys=Array.from(drag.lane.querySelectorAll(cells)),first=keys[0].getBoundingClientRect(),last=keys.at(-1).getBoundingClientRect();
    if(x<first.left)return 0;
    if(x>=last.right)return keys.length-1;
    const key=keys.find(k=>x<k.getBoundingClientRect().right);
    return key?Number(key.dataset.col):null;
  }
  function paintTo(e){
    if(!drag.painting){
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(Math.hypot(dx,dy)<(e.pointerType==="touch"?10:7))return;
      if(Math.abs(dx)<=Math.abs(dy) || !drag.source.liftNote()){reset();return;}
      drag.painting=true;surface.classList.add("kv-painting");
      send("paint",drag.row,drag.col);
    }
    e.preventDefault();
    const col=columnAt(e.clientX);
    if(col===null || col===drag.lastCol)return;
    for(let c=drag.lastCol;c!==col;){c+=Math.sign(col-c);send("paint",drag.row,c);}
    drag.lastCol=col;
  }
  function move(e){
    if(!drag || drag.id!==e.pointerId || drag.secondary)return;
    if(!validSource()){reset(true);return;}
    if(drag.kind==="paint"){paintTo(e);return;}
    if(!drag.ghost){
      const distance=e.pointerType==="touch"?10:7;
      if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<distance || !lift())return;
    }
    e.preventDefault();aim(e.clientX,e.clientY);
  }
  function remove(kind,row,col,index){
    if(kind==="note")send("removeNote",row,col);
    else App.KidsView.removePiece(index);
  }
  function end(e){
    if(!drag || drag.id!==e.pointerId)return;
    if(!validSource()){reset(true);return;}
    if(drag.secondary){
      const {source,kind,row,col,sourceIndex}=drag;
      const releasedOnSource=source.contains(document.elementFromPoint(e.clientX,e.clientY));
      reset(true);e.preventDefault();e.stopPropagation();
      if(releasedOnSource)remove(kind,row,col,sourceIndex);
      return;
    }
    if(drag.kind==="paint"){reset(!!drag.painting);return;}
    if(!drag.ghost){reset();return;}
    aim(e.clientX,e.clientY);
    const {kind,sourceIndex,row,col,target:to,index,remove:pullOut}=drag;reset(true);
    if(pullOut){remove(kind,row,col,sourceIndex);return;}
    if(!to)return;
    if(kind==="pad"){
      if(to.matches(effect))App.KidsSound.dropPicture(row,e.clientX,e.clientY);
      else send("stamp",row,Number(to.dataset.col));
    }else if(kind==="note")send("moveNote",row,col,Number(to.dataset.row),Number(to.dataset.col));
    else if(kind==="piece")App.KidsView.movePiece(sourceIndex,index>sourceIndex?index-1:index);
    else if(to.matches('[data-k="pattern"]')){
      // An empty piece is not copied over one with notes: its letter shakes and the toast says it is empty.
      const empty=!App.P.tracks.some(t=>t.clips[sourceIndex]?.length),letter=surface.querySelector('[data-k="pattern"][data-index="'+sourceIndex+'"]');
      if(empty){App.KidsView.nudge(letter);App.KidsView.flash("emptyPiece","ABCD"[sourceIndex]);}
      else if(send("copyPiece",sourceIndex,index))App.KidsView.flash("copied","ABCD"[sourceIndex]+"ABCD"[index]);
    }
    else App.KidsView.insertPiece(sourceIndex,index);
  }
  function cancel(e){
    if(drag && (e.pointerId==null || e.pointerId===drag.id))reset(true);
  }
  function click(e){
    if(!blockedClick || !e.detail)return;
    const {id,until}=blockedClick;
    if(performance.now()>until){blockedClick=null;return;}
    if(e.pointerId>0 && e.pointerId!==id)return;
    blockedClick=null;e.preventDefault();e.stopImmediatePropagation();
  }
  function mount(host,dispatch){
    unmount();surface=host;send=dispatch;events=new AbortController();
    for(const b of surface.querySelectorAll(pads)){
      b.classList.add("kv-stamp-source");
      b.setAttribute("aria-description","Ťuknutím si zvuk poslechneš. Přetáhni ho do rytmu nebo na plochu efektu.");
    }
    for(const b of surface.querySelectorAll('[data-k="pattern"]'))
      b.setAttribute("aria-description","Ťuknutím vybereš dílek. Přetažením do pořadí ho vložíš do písničky, přetažením na jiný dílek ho do něj zkopíruješ.");
    surface.querySelector(preview)?.setAttribute("aria-description","Dílek přesuneš tažením. Vytažením z pořadí nebo pravým kliknutím ho odebereš.");
    const options={capture:true,signal:events.signal};
    surface.addEventListener("pointerdown",start,options);
    surface.addEventListener("contextmenu",e=>{
      if(e.target.closest(cells+','+miniature+',[data-k="piece"]'))e.preventDefault();
    },options);
    surface.addEventListener("click",click,options);
    window.addEventListener("pointermove",move,{...options,passive:false});
    window.addEventListener("pointerup",end,options);
    window.addEventListener("pointercancel",cancel,options);
    surface.addEventListener("lostpointercapture",e=>{if(e.target===drag?.capture)cancel(e);},options);
    window.addEventListener("blur",cancel,{signal:events.signal});
    document.addEventListener("visibilitychange",()=>{if(document.hidden)reset(true);},options);
    window.addEventListener("keydown",e=>{if(drag && e.key==="Escape"){reset(true);e.preventDefault();e.stopPropagation();}},options);
  }
  function unmount(){
    if(!surface)return;
    reset();blockedClick=null;events.abort();
    for(const b of surface.querySelectorAll('.kv-stamp-source,[data-k="pattern"],'+preview)){b.classList.remove("kv-stamp-source");b.removeAttribute("aria-description");}
    surface=null;send=null;events=null;
  }
  App.KidsStamp={mount,unmount};
})();
