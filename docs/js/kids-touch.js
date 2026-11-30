/* A tap counts while another finger touches the screen. A browser makes a click of a touch only while that touch is
   the one finger down, so a second finger, or a hand resting on the glass, swallows a child's taps on beats, cards and
   buttons, though their pointer events still arrive. A touch that went up on the control it went down on, without
   wandering and without being held, while another touch was down, gets the click the browser kept back, unless the
   browser's own click comes first. The click carries detail 1 and the touch's pointer: the pads, which play on
   pointerdown and take only a key's click (detail 0), never sound twice; a hold button runs its short action on it as
   on any click; a drag that lifted has wandered, and kids-stamp.js still blocks the pointer whose drag it called off. */
(() => {
  "use strict";
  const WANDER=10,WAIT=60,LATE=300; // px a tap may move, ms the browser's own click has to come, ms a late one is matched
  const controls='button,summary,[role=button],[data-k],[data-sound],.kv-chain-print i';
  const touches=new Map(); // touch pointers down in the band: where and when each went down, on what, and whether it had company
  let owed=[]; // clicks this file sent or is about to send, kept a moment to meet the browser's own if it comes late
  const banded=el=>!!App.Kids?.active && !!el?.closest?.("#kids-root");
  const controlOf=el=>el?.closest?.(controls)||null;
  // How long a hold button waits before its long action (kids-view.js hold() sets it on the button as it starts).
  const holdTime=control=>parseFloat(control.style.getPropertyValue("--hold-time"))||Infinity;
  function forget(){touches.clear();}
  addEventListener("pointerdown",e=>{
    if(e.pointerType!=="touch" || !banded(e.target))return;
    const control=controlOf(e.target),crowded=touches.size>0;
    for(const t of touches.values())t.crowded=true;
    owed=owed.filter(job=>job.control!==control); // a new press on that control is a new tap, never a late click
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY,at:e.timeStamp,control,crowded,wandered:false});
  },true);
  addEventListener("pointermove",e=>{
    const t=touches.get(e.pointerId);
    if(t && !t.wandered && Math.hypot(e.clientX-t.x,e.clientY-t.y)>=WANDER)t.wandered=true;
  },true);
  addEventListener("pointercancel",e=>touches.delete(e.pointerId),true);
  addEventListener("pointerup",e=>{
    const t=touches.get(e.pointerId);touches.delete(e.pointerId);
    if(!t?.crowded || t.wandered || !t.control?.isConnected)return;
    const r=t.control.getBoundingClientRect();
    if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)return; // it went up somewhere else
    if(e.timeStamp-t.at>=holdTime(t.control))return; // a hold: its own long action has answered it
    if(owed.some(job=>job.control===t.control && !job.sent))return; // two fingers on one control are one tap
    const job={control:t.control,pointerId:e.pointerId,x:e.clientX,y:e.clientY,sent:0,answered:false};
    owed.push(job);
    setTimeout(()=>{
      if(job.answered)return; // the browser clicked after all
      job.sent=performance.now();
      const c=job.control;
      if(!App.Kids?.active || !c.isConnected || c.disabled || c.closest("[inert],[hidden]"))return;
      c.dispatchEvent(new PointerEvent("click",{bubbles:true,cancelable:true,composed:true,view:window,detail:1,
        pointerId:job.pointerId,pointerType:"touch",clientX:job.x,clientY:job.y,button:0}));
    },WAIT);
  },true);
  // The browser's own click for a tap this file answers: before ours, ours stays home; after ours, it goes no further.
  addEventListener("click",e=>{
    if(!e.isTrusted || !owed.length)return;
    const now=performance.now();
    owed=owed.filter(job=>!job.sent || now-job.sent<LATE);
    const job=owed.find(job=>job.control.contains(e.target));
    if(!job)return;
    owed.splice(owed.indexOf(job),1);
    if(!job.sent){job.answered=true;return;}
    e.preventDefault();e.stopImmediatePropagation();
  },true);
  addEventListener("blur",forget);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)forget();});
})();
