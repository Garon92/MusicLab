/* The illustrated instrument. Sound, projects and transport live in the controller. */
(() => {
  "use strict";
  const colour=["#ef9980","#b0b5e9","#eac565","#8bceb7","#acd28c","#b1c7e8","#efb589","#9ad4d1","#8fc295","#efafba","#dec08c","#aba9df"];
  const parts=["Drums","Bass","Melody","Voice",...App.KidsWorld.groups.map(g=>g.name)];
  const partLabels=["Bubny","Basa","Melodie","Hlas",...App.KidsWorld.groups.map(g=>g.label)];
  const partLabel=i=>partLabels[i];
  const soundLabels=Object.fromEntries(App.KidsWorld.groups.flatMap(g=>g.sounds.map(s=>[s.id,s.label])));
  const patterns=["Slunce","Měsíc","List","Drak"];
  const letter=i=>String.fromCharCode(65+i);
  const ink="#23303b";
  const symbols={
    play:'<path d="M11 6Q10 5 10 8v24q0 3 3 1l19-12q2-1 0-3Z" fill="currentColor" stroke-linejoin="round"/>',
    stop:'<rect x="8.5" y="8.5" width="23" height="23" rx="4" fill="currentColor"/>',
    dice:'<g transform="rotate(-10 20 20)"><rect x="6" y="6" width="28" height="28" rx="6"/><g fill="currentColor" stroke="none"><circle cx="13" cy="13" r="2.6"/><circle cx="27" cy="13" r="2.6"/><circle cx="20" cy="20" r="2.6"/><circle cx="13" cy="27" r="2.6"/><circle cx="27" cy="27" r="2.6"/></g></g>',
    mic:'<rect x="15" y="4" width="10" height="21" rx="5" fill="currentColor"/><path d="M10 18a10 10 0 0 0 20 0M20 29v6m-6 0h12"/>',
    undo:'<path d="M15 8 6 17l9 8M8 17h13c8 0 12 4 12 10 0 4-2 6-4 8"/>',
    erase:'<path d="m8 24 15-16a3 3 0 0 1 4 0l6 6a3 3 0 0 1 0 4L18 33h-6l-5-5a3 3 0 0 1 1-4Z"/><path d="m14 18 12 11M21 33h14"/>',
    star:'<path d="m20 4 5 10 11 2-8 8 1.5 11L20 30l-10 5 2-11-8-8 11-2Z" fill="currentColor"/>',
    shelf:'<path d="M8 11V6h24v5M5 16v-5h30v5"/><rect x="4" y="16" width="32" height="20" rx="4"/><path d="M23 28V20l6 1"/><ellipse cx="20" cy="29" rx="3" ry="2" fill="currentColor"/>',
    // A song's sleeve going into the shelf's crate: keeping a song on the shelf, never the arrow of a file that leaves.
    keep:'<g transform="rotate(-9 20 20)"><path d="M10 24V4h19v20" fill="#fff2c8"/><path d="M21.5 15V8l4 1"/><ellipse cx="19" cy="15" rx="2.6" ry="2" fill="currentColor"/></g><rect x="4" y="21" width="32" height="14" rx="4" fill="#81bda7"/><path d="M14 28h12"/>',
    sheet:'<path d="M8 4h17l7 7v24H8Zm16 0v9h8M12 19h15m-15 5h15m-15 5h10"/>',
    trash:'<path d="M7 11h26M16 10V6h8v4M10 13l2 21h16l2-21M16 17l1 12m7-12-1 12"/>',
    chain:'<rect x="2" y="8" width="11" height="11" rx="3"/><rect x="27" y="8" width="11" height="11" rx="3"/><rect x="15" y="25" width="11" height="11" rx="3"/><path d="M13 13h7c4 0 5 5 2 8l-2 4"/>',
    loop:'<path d="M9 13a12 12 0 0 1 22 5M31 27a12 12 0 0 1-22-5M31 9v9h-9M9 31v-9h8"/>',
    song:'<g stroke-width="2.2"><path d="M2 9q9-3 18 1 9-4 18-1v23q-9-3-18 1-9-4-18-1Z" fill="#81bda7"/><path d="M4 6q8-2 16 3 8-5 16-3v22q-8-2-16 2-8-4-16-2Z" fill="#fff2c8"/><path d="M20 9v21M12 20v-7l4 1m11 6v-7l5-1v7"/><g fill="currentColor" stroke="none"><ellipse cx="10" cy="20" rx="2.6" ry="2.2"/><ellipse cx="25" cy="20" rx="2.6" ry="2.2"/><ellipse cx="30" cy="19" rx="2.6" ry="2.2"/></g></g>',
    lock:'<rect x="9" y="17" width="22" height="17" rx="2"/><path d="M14 17v-5a6 6 0 0 1 12 0v5M20 24v4"/>',
    back:'<path d="m23 8-12 12 12 12M12 20h22"/>',
    next:'<path d="m15 9 11 11-11 11"/>',
    chair:'<path d="M12 5v17h17m-17 0-2 13m19-13 2 13M12 14h15"/><path d="M27 22v-4" stroke-width="2.4"/>',
    more:'<path d="M8 12h24M8 20h24M8 28h24"/>',
    close:'<path d="M11 11 29 29M29 11 11 29"/>',
    fx:'<path d="m7 33 19-19"/><path d="m27 4 2.2 4.8L34 11l-4.8 2.2L27 18l-2.2-4.8L20 11l4.8-2.2Z" fill="currentColor"/><path d="m33 21 1.2 2.6 2.8 1.4-2.8 1.2L33 29l-1.2-2.8L29 25l2.8-1.4Z" fill="currentColor"/>',
    copy:'<rect x="5" y="12" width="19" height="23" rx="4"/><path d="M15 12V8a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3h-8"/>',
    prev:'<path d="M25 9 14 20l11 11"/>',
    plus:'<path d="M20 7v26M7 20h26"/>',
    minus:'<path d="M8 20h24"/>',
    newSong:'<path d="M8 31V8h16l6 6v5M23 8v7h7M27 22v12m-6-6h12"/><circle cx="13" cy="28" r="4" fill="currentColor"/><path d="M17 27V17"/>',
    wave:'<path d="M4 20h4l3-8 5 17 5-23 5 26 4-14 2 2h4"/>',
    record:'<circle cx="20" cy="20" r="10" fill="currentColor"/>',
    sound:'<path d="M5 11q7-10 16-6m-13 9q4-6 11-5m-7 9q2-3 6-3m4 16-7-8q-2-3 0-4 2-1 4 1l2 2-4-10q-1-3 2-4 2 0 3 3l4 9 4-2 4 4 1 6-5 6Z" fill="none"/>',
    spark:'<path d="M20 3q1 14 15 17-14 2-15 17Q18 23 5 20 18 16 20 3Z" fill="currentColor"/>',
    warn:'<path d="m20 5 16 29H4Zm0 9v8"/><circle cx="20" cy="28" r="1" fill="currentColor"/>',
    check:'<path d="m6 20 10 10 18-21"/>',
    drum:'<ellipse cx="20" cy="14" rx="14" ry="6"/><path d="M6 14v14c8 7 21 7 28 0V14M11 21l4 9 6-10 6 9 4-10"/>',
    bass:'<path d="m19 22 12-15 3 2-12 15c2 5 1 8-2 10-5 3-11-1-12-5-1-5 3-10 7-8Z"/><circle cx="17" cy="26" r="2"/><path d="m29 9 4 3"/>',
    melody:'<path d="m4 23 23-5 6 6-23 7ZM9 23l6 6m1-7 5 6m0-7 5 5M12 14l12-5"/><circle cx="10" cy="15" r="3" fill="currentColor"/>',
    rename:'<path d="m8 32 3-9L27 7l6 6-16 16Z" fill="#f4c65c"/><path d="m24 10 6 6M8 32l9-3"/><path d="M21 34h12"/>',
    download:'<path d="M20 5v19m-8-8 8 8 8-8"/><path d="M6 26v7h28v-7"/>',
    share:'<circle cx="11" cy="20" r="5" fill="#8bceb7"/><circle cx="29" cy="10" r="5" fill="#f2a58b"/><circle cx="29" cy="30" r="5" fill="#b0b5e9"/><path d="m15.5 17.5 9-5m-9 10 9 5"/>',
    // A file on its way to somebody, apart from Sdílet, which passes on a link.
    send:'<path d="M35 5 4 17l11 6 6 12Z" fill="#fff2c8"/><path d="M35 5 15 23l-1 11 5-6"/>',
    pads:'<rect x="5" y="5" width="12" height="12" rx="3"/><rect x="23" y="5" width="12" height="12" rx="3"/><rect x="5" y="23" width="12" height="12" rx="3"/><rect x="23" y="23" width="12" height="12" rx="3"/>',
    stage:'<path d="M3 6h34v4H3Z" fill="#d9614e"/><path d="M4 10v24q7-3 9-12 1-7-2-12Zm32 0v24q-7-3-9-12-1-7 2-12Z" fill="#e9795e"/><path d="M3 34h34" stroke-width="3"/><g fill="currentColor" stroke="none"><circle cx="15" cy="24" r="3"/><circle cx="20" cy="20.5" r="3.2"/><circle cx="25" cy="24" r="3"/><path d="M11 33q0-6 4-6t4 6Zm5 0q0-8 4-8t4 8Zm5 0q0-6 4-6t4 6Z"/></g>',
    notes:'<rect x="4" y="6" width="32" height="28" rx="5"/><path d="M4 15h32M4 25h32M15 6v28M25 6v28" stroke-width="1.6"/><circle cx="10" cy="20" r="3" fill="currentColor"/><circle cx="20" cy="10.5" r="3" fill="currentColor"/><circle cx="30" cy="29.5" r="3" fill="currentColor"/>'
  };
  function svg(content,view="0 0 40 40",cls=""){
    return '<svg class="'+cls+'" viewBox="'+view+'" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+content+'</svg>';
  }
  const icon=k=>svg(symbols[k]||"");
  const paper="#fff5df",shadow="#434664";
  const tokens=[
    '<g fill="currentColor" stroke="none"><circle cx="20" cy="20" r="8"/><path d="m20 1 2.6 7-2.6 2.2L17.5 8Zm0 38-2.5-7 2.5-2 2.6 2ZM1 20l7-2.6 2.2 2.6L8 22.5Zm38 0-7 2.5-2-2.5 2-2.6ZM6 6l7 3-1 4-4-1Zm28 28-7-3 1-4 4 1Zm0-28-3 7-4-1 1-4ZM6 34l3-7 4 1-1 4Z"/></g>',
    '<path d="M29 7C11 5 6 26 24 31c3 1 6 0 9-1-7 10-25 8-29-5C0 10 15 0 29 7Z" fill="currentColor" stroke="none"/><path d="m30 9 1.7 4.3 4.4 1.7-4.4 1.7L30 21l-1.7-4.3-4.3-1.7 4.3-1.7Z" fill="currentColor" stroke="none"/>',
    '<path d="M20 33C9 33 3 25 4 11c10 1 17 7 16 18C18 14 25 7 37 4c2 17-4 27-17 29Z" fill="currentColor" stroke="none"/><path d="M20 35v-5"/>',
    '<path d="M21 2 33 14 21 29 9 14Z" fill="currentColor" stroke="none"/><path d="M21 3v25M10 14h22" stroke="#fff6df" stroke-width="1.6"/><path d="M21 29q-5 3-1 6t-3 5" stroke-width="2"/><path d="m15 31 4 2-4 2Zm8 4-4 1.6 4 1.6Z" fill="currentColor" stroke="none"/>'
  ];
  const patternIcon=i=>svg(tokens[i%4]);
  const eyes=(x,y)=>'<g fill="'+ink+'" stroke="none"><ellipse cx="'+x+'" cy="'+y+'" rx="2.4" ry="3.6"/><ellipse cx="'+(x+15)+'" cy="'+(y-1)+'" rx="2.4" ry="3.6"/></g>';
  const mouth=(x,y)=>'<g transform="translate('+x+' '+y+')"><ellipse class="kv-mouth" cx="0" cy="0" rx="4.9" ry="3.2" fill="'+ink+'" stroke="none"/></g>';
  function hat(id,x,y,who){
    if(id===0){
      const signature=[
        '<path d="M-15 1q-1-8 2-10l18-3q6 1 8 9l-8 5Z" fill="#e96651"/><path d="m-15-3 29-3 2 6-28 4Z" fill="#364758"/><path d="M3-12q0-9 7-12 1 9-7 12Z" fill="#f5ca62"/>',
        '<path d="M-15 2q-1-12 8-15 13-6 20 8l-3 6Z" fill="#717cb5"/><path d="m-17-2 26-4 5 5-28 6Z" fill="#515f86"/><path d="m-6-11 0 6m6-8 2 7m4-5 3 4" fill="none" stroke-width="1.5"/>',
        '<path d="M-10-3q-13-4-15-13 11-1 17 9-2-13 3-18 9 5 5 18 8-10 13-8 1 10-11 14Z" fill="#e9795e"/><path d="m-13-1 23-4 2 5-23 5Z" fill="#9fa9e1"/>',
        '<path d="M-22 17c-2-31 40-37 43-2" fill="none" stroke-width="5"/><path d="M-21 9q-8 0-8 8l1 9q1 5 7 4l4-3-1-17Z" fill="#d89465"/><path d="M18 7q7-2 10 5l1 9q-1 6-8 6l-4-4Z" fill="#d89465"/><path d="M24 26q0 9-14 10" fill="none"/><rect x="6" y="33" width="7" height="4" rx="2" fill="#23303b"/>'
      ];
      return '<g transform="translate('+x+' '+y+')">'+signature[who]+'</g>';
    }
    const items=[
      '<path d="m-13-2 4-6 11-2 6 4-2 4Z" fill="'+shadow+'"/><path d="m-15 0 30-3"/>',
      '<path d="m-11 1 7-17 12 12Z" fill="#ffdd71"/><path d="m-5-9 7 1"/><circle cx="-4" cy="-16" r="3" fill="'+paper+'"/>',
      '<path d="M-15 4q0-15 14-15T15 2" fill="none"/><rect x="-18" y="-1" width="6" height="10" rx="2" fill="#83c5ed"/><rect x="13" y="-3" width="6" height="10" rx="2" fill="#83c5ed"/>',
      '<path d="m-14 0-5-15 12 6 6-12 7 12 10-7-2 15Z" fill="#ffce57"/><circle cx="0" cy="-6" r="2" fill="#fe8d70" stroke="none"/>'
    ];
    return '<g transform="translate('+x+' '+y+')">'+items[id%4]+'</g>';
  }
  function character(i,variant=0){
    if(i>=4)return App.KidsPictures.cover(i-4);
    const images=[
      '<path d="m35 78-3 17 20 1 6-16m14-1 6 16 20-1-8-18" fill="'+shadow+'"/><path d="M26 73c-1-18 4-35 15-42 9-5 31-8 44-1 15 9 18 31 13 47-12 15-60 18-72-4Z" fill="#ff8b67"/><path d="M33 53q-5-5-7-1t6 8m66-5 7-5q-1 8-7 12" fill="#ff8b67"/>'+eyes(53,46)+mouth(63,57)+'<g fill="#d45e4c" stroke="none"><ellipse cx="44" cy="55" rx="5" ry="2"/><ellipse cx="78" cy="52" rx="5" ry="2"/></g><path d="M33 70q-3 16 12 11m52-15q3 12-8 14" fill="#ff8b67"/><path d="m38 78 18-16m34 13L77 59"/><circle cx="57" cy="61" r="3" fill="#fff0c9"/><circle cx="77" cy="58" r="3" fill="#fff0c9"/><path d="M44 80v14q23 12 46-2V78Z" fill="#72bea9"/><ellipse cx="67" cy="79" rx="23" ry="6" fill="#ffefd3"/><path d="m48 84 5 12 7-10 7 13 8-13 6 10 6-13" fill="none"/>'+hat(variant,60,29,0),
      '<path d="m49 81-3 14 12 1 3-14m11-1 4 14 13-1-6-15" fill="#675b98"/><path d="M38 43c3-14 16-22 31-21 17 0 25 10 25 21v26c0 18-11 24-30 22-21-2-27-10-27-26Z" fill="#a0a5ef"/><path d="M39 46q-11-6-9 3 1 9 9 10m54-15q10-5 8 4-1 8-8 11" fill="#a0a5ef"/><path d="m50 37 7-2m8-2 8 2"/>'+eyes(52,43)+mouth(61,55)+'<path d="M43 70q-1 10 11 13m26-18 10 7" fill="none"/><path d="M62 72q-15-6-19 4c-6 15 16 24 26 12 3-4 2-9 1-12l24-25-6-4Z" fill="#ec775e"/><path d="m86 49 9-11 8 6-9 10Zm-21 33 23-29"/><circle cx="59" cy="80" r="4" fill="#ffd995"/><path d="m47 83 8 5m32-18 6-7" fill="none"/>'+hat(variant,65,23,1),
      '<path d="M51 79v14l-10 3m33-18 3 12 12 3" fill="none"/><path d="M38 71q-16-4-19-20l17 7q-6-9-5-15l12 8" fill="#e99546"/><path d="M36 66q-4-21 19-37c17-12 40-7 40 13l5 9-7 2c-4 27-23 43-41 36-9-3-14-11-16-23Z" fill="#f7c954"/><path d="m92 41 15 6-13 6Z" fill="#ef815b"/>'+eyes(67,40)+mouth(81,54)+'<path d="m40 65 12 7 8-2m12 7 8 3" fill="none"/><path d="m48 78 18-15m12 16 10-15"/><circle cx="67" cy="61" r="3" fill="#94b6e9"/><circle cx="88" cy="63" r="3" fill="#94b6e9"/><path d="m37 88 54-8 12 6-55 12Z" fill="#76bfb0"/><path d="m47 87 10 8m2-10 10 8m0-10 10 8m1-10 9 7" fill="none"/>'+hat(variant,70,24,2),
      '<path d="m47 79-4 16 15-1 3-14m12-1 7 15 14-2-9-15" fill="#3e8890"/><path d="M29 65q-8-12 3-20-2-12 12-16 5-13 19-8 13-7 21 4 16-3 18 11 12 3 8 16 5 15-8 22-2 14-18 13-9 9-22 2-13 6-19-7-13-1-14-17Z" fill="#77cbb1"/><path d="M41 67q0 10 12 10m34-9q8 5 12 0" fill="none"/>'+eyes(53,46)+mouth(64,57)+'<path d="m76 78 10-22 7 3-10 23Z" fill="#7581aa"/><ellipse cx="89" cy="53" rx="7" ry="9" transform="rotate(23 89 53)" fill="#f4bc63"/><path d="m84 49 10 4m-11 0 10 4" fill="none"/><path d="M81 82q5 7 17 6m0 0q11-1 12 5" fill="none"/>'+hat(variant,66,22,3)
    ];
    const air=[
      '<path d="m20 28 4 7m1-13 4 5m70 2 6-5m-4 11 7-2"/>',
      '<path d="m23 31 3-5 2 5 5 2-5 2-2 5-2-5-5-2Zm78 29 2-3 2 3 3 1-3 2-2 3-1-3-3-2Z"/>',
      '<path d="m10 69 10 5m-3-13 5 4m76-37 3-7m3 11 6-4"/>',
      '<path d="M22 43q-7 5-4 13m-2-19q-10 7-7 20m99-20q7 5 6 12m1-19q10 7 10 19"/>'
    ];
    return svg('<g stroke="'+ink+'" stroke-width="1.6" opacity=".50">'+air[i]+'</g><g stroke="'+ink+'" stroke-width="2.3"><ellipse cx="66" cy="98" rx="41" ry="4" fill="'+ink+'" opacity=".14" stroke="none"/>'+images[i]+'</g>',"0 0 132 105","kv-character");
  }
  function element(tag,cls,parent){
    const el=document.createElement(tag);if(cls)el.className=cls;if(parent)parent.append(el);return el;
  }
  let host,send,model,deck,modal,board,toast,thumb,tempo,play,armButton,recordButton,chainPreview;
  let suggestedBeat,suggestionTimer;
  function clearSuggestion(){
    clearTimeout(suggestionTimer);suggestedBeat?.classList.remove("kv-suggested-beat");suggestedBeat=null;
  }
  // The preview, its picture and the number over it move together. Only a moving mouse or hovering pen points:
  // a touch can leave :hover behind, and a drop can put an empty cell under a pointer that hasn't moved.
  let aimedCell=null,keyboardAim=false;
  function aim(cell){
    if(aimedCell===cell)return;
    if(cell && suggestedBeat)clearSuggestion();
    for(const beat of [aimedCell,cell]){
      if(!beat)continue;
      const {row,col}=beat.dataset;
      for(const node of [beat,pads[row],lights[col]])node.classList.toggle("kv-aim",beat===cell);
    }
    aimedCell=cell;
  }
  function pointAtBeat(e){
    if(e.buttons || (e.pointerType!=="mouse" && e.pointerType!=="pen"))return;
    keyboardAim=false;
    aim(e.target.closest(".kv-cell"));
  }
  // The pad is the leftmost key of each row. Moving through the score never sounds or writes a note.
  function moveOnScore(e){
    if(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented)return;
    let row=Number(e.target.dataset.row),col=Number(e.target.dataset.col??-1);
    switch(e.key){
      case "ArrowUp":row--;break;
      case "ArrowDown":row++;break;
      case "ArrowLeft":col--;break;
      case "ArrowRight":col++;break;
      default:return;
    }
    e.preventDefault();
    const next=col===-1?pads[row]:cells[row]?.[col];
    next?.focus({preventScroll:true});
  }
  // What follows each card's sound on every frame: its lamp and, on a musician, the mouth (frame). The level is set on
  // them alone, so a frame restyles a few small shapes and not every picture on the desk.
  let followers=[],amplitudes=[];
  let partButtons=[],pads=[],cells=[],patternButtons=[],lights=[],chainSlots=[],pageKind="",pageTrack=0,chainPage=0,chainIndex=-1,dialogSignature="",lastFocus=null,lastStep=-1,lastPlayPattern=-1,lastFeedback,toastTimer;
  let mainButtons={},lastFrame={},lockJobs=new Set();
  // A phone, or a short tablet, on its side, below the desk's 1024 × 700 (1100 × 620 on a computer): the same band in
  // the phone's face (kv-phone in kids.css). The board stands in the middle as on the desk, the sources in a column at
  // the left, A–D with Pořadí, Efekty and Kapela at the right, and Pořadí, Efekty and Více open as drawers over the
  // beats. The controls that do not fit the thin header move into Více while the face lasts, and back after it.
  const PHONE="(orientation: landscape) and (max-width: 1023px), (orientation: landscape) and (max-height: 619px), (orientation: landscape) and (max-width: 1099px) and (max-height: 699px)";
  let phoneQuery=null,phoneOn=false,moves=[],drawers={},drawerOpen="";
  const homes=new Map();
  // Held upright, or a window smaller than the phone's face: a picture of a phone turning asks to turn it on its side
  // (kids.css shows it on this query). The band plays on under it, out of reach, and is there as it was.
  const TURN="(orientation: portrait), (max-width: 599px), (max-height: 319px)";
  let turn=null,turnQuery=null;
  // A hold begun before the turn ends with it: nothing changes out of sight under the picture.
  function turned(){const covered=!!turnQuery?.matches;if(host)host.inert=covered;const room=document.getElementById("kids-sound");if(room)room.inert=covered;if(covered)stops();}
  // The song strip keeps every place as wide and as tall as a key: as many places as fit stand on it, in more rows while
  // the six rows of the board stay a key tall above it, and a longer song turns in pages with the arrows at its ends.
  // A place just put in or moved brings its page; nothing on the strip scrolls.
  let stripPer=32,stripFocus=-1;
  // The strip is laid out on the next frame, not inside the observer: laying it out changes its own size (rows, pages,
  // arrows), which inside the callback is a resize loop the browser reports as an error (WebKit does).
  let stripFrame=0;
  const stripSize=new ResizeObserver(()=>{if(!stripFrame)stripFrame=requestAnimationFrame(()=>{stripFrame=0;stripLayout();});});
  // Sizes the desk takes from its own boxes when they change, not on every frame: the shorter side of a beat's cell,
  // which all the cells share, for the sockets (kids.css .kv-socket), and each musician's card for its picture, whose
  // mouth moves with the sound (.kv-character-wrap). A box hidden for the moment keeps the size it had.
  const sizes=new ResizeObserver(entries=>{
    for(const e of entries){
      const {width:w,height:h}=e.contentRect;if(!w || !h)continue;
      if(e.target.classList.contains("kv-cell"))e.target.closest(".kv-score")?.style.setProperty("--cell",Math.min(w,h)+"px");
      else{e.target.style.setProperty("--face-w",1.2*w+"px");e.target.style.setProperty("--face-h",h+"px");}
    }
  });
  function stripLayout(){
    const seq=chainPreview?.querySelector(".kv-sequence");if(!seq?.isConnected || !seq.clientWidth || !mainButtons.append)return;
    const tiles=Array.from(seq.querySelector(".kv-chain-print").children),prev=mainButtons.chainPrev,next=mainButtons.chainNext;
    // A place is a key wide: measured on a piece letter, which is always shown (the + is not, in a full song).
    const unit=patternButtons[0]?.getBoundingClientRect().height||64,gap=parseFloat(getComputedStyle(seq).columnGap)||4;
    const step=unit+gap,print=seq.querySelector(".kv-chain-print"),cell=cells[0]?.[0];
    let rows=Math.max(1,parseInt(chainPreview.style.getPropertyValue("--strip-rows"))||1);
    const room=seq.clientWidth-(mainButtons.append.hidden?0:unit+gap),fit=w=>Math.max(1,Math.floor((w+gap)/(unit+gap)));
    const beat=cell?.getBoundingClientRect().height;
    if(phoneOn){
      // In the phone's Pořadí drawer the places fill as many rows as its height gives; a longer song turns in pages.
      rows=Math.max(1,Math.floor((seq.clientHeight+gap)/step));
      chainPreview.style.setProperty("--strip-rows",rows);
    }else if(beat){
      // The strip's rows follow the whole song, never the page shown: as many as all its places need beside the +
      // (counted with the + even in a full song, so the 32nd place takes no row away), while the board's six rows keep
      // 64 px each above them. The strip keeps that height on every page, so the board changes only when a place that
      // needs another row comes or goes. What the strip holds now (rows-1 more rows) is added back to the board's
      // spare, and a few px keep the count from flickering between two.
      const spare=6*(beat-64)+(rows-1)*step-6,need=Math.ceil(Math.max(1,tiles.length)/fit(seq.clientWidth-unit-gap));
      rows=Math.max(1,Math.min(need,4,1+Math.floor(spare/step)));
      chainPreview.style.setProperty("--strip-rows",rows);
    }
    let per=fit(room)*rows;const paged=tiles.length>per;
    if(paged)per=fit(room-2*(unit+gap))*rows;
    // Paged, the places take the width of whole rows and stand with the arrows in the middle of the strip, so neither
    // a gap before the arrow nor a short last page moves anything; small dots under its name say which page of how many.
    print.style.width=paged?(per/rows*step-gap)+"px":"";chainPreview.classList.toggle("kv-paged",paged);
    const pages=Math.max(1,Math.ceil(tiles.length/per));
    if(stripFocus>=0){chainPage=Math.floor(stripFocus/per);stripFocus=-1;}
    chainPage=App.clamp(chainPage,0,pages-1);stripPer=paged?per:tiles.length||1;
    tiles.forEach((t,k)=>t.classList.toggle("kv-off-page",paged && Math.floor(k/per)!==chainPage));
    prev.hidden=next.hidden=!paged;prev.disabled=chainPage===0;next.disabled=chainPage>=pages-1;
    const from=chainPage*per+1,to=Math.min(tiles.length,from+per-1);
    label(prev,"Předchozí dílky písničky · teď "+from+" až "+to+" z "+tiles.length);label(next,"Další dílky písničky · teď "+from+" až "+to+" z "+tiles.length);
    chainPreview.dataset.page=paged?String(chainPage):"";
    const dots=mainButtons.stripDots;dots.hidden=!paged;
    if(paged){
      if(dots.childElementCount!==pages)dots.innerHTML="<i></i>".repeat(pages);
      Array.from(dots.children).forEach((dot,k)=>dot.classList.toggle("on",k===chainPage));
    }
    if(lastFrame)stripPlaying(lastFrame);
  }
  function turnStrip(d){chainPage+=d;stripLayout();}
  // The arrow towards the place that is playing, when that place is on another page, breathes as the place would.
  function stripPlaying(f){
    if(!mainButtons.chainPrev)return;
    if(mainButtons.chainPrev.hidden){mainButtons.chainPrev?.classList.remove("sounding");mainButtons.chainNext?.classList.remove("sounding");return;}
    const slot=model?.playing && model.song?f.slot??-1:-1,first=chainPage*stripPer;
    mainButtons.chainPrev.classList.toggle("sounding",slot>=0 && slot<first);
    mainButtons.chainNext.classList.toggle("sounding",slot>=first+stripPer);
  }
  // The band on stage: everyone with notes in what PLAY plays (this piece or the whole song). Each hops on its own notes.
  let stage,stageFloor,stageRiser,stageOn=false,stageMembers=new Map(),stageKeys=[],stageList=[],lastBeat="",lastResting="";
  const stageSize=new ResizeObserver(()=>{if(stageOn&&stageList.length)App.KidsStage.arrange(stageFloor,stageList,stageRiser);});
  // The sound up close: a tap on the header's screens swaps the notes for eight screens (kids-scopes.js draws seven).
  let scopes,bandMeter,scopesOn=false,lastMeter=0;
  const SCREENS=[["scope","Vlna","Zvuková vlna zblízka"],["spectrum","Hloubky a výšky","Hluboké a vysoké tóny ve zvuku"],["waterfall","Vodopád","Hluboké a vysoké tóny v čase, nové vpravo"],["keys","Tóny","Které tóny zní, na klávesách"],
    ["rhythm","Doby","Jak silně zní každá z osmi dob dílku"],["loudness","Síla zvuku","Jak silně kapela hrála v posledních vteřinách"],["stereo","Vlevo a vpravo","Odkud zvuk zní, zleva nebo zprava"],["band","Kdo hraje","Jak nahlas hraje každý hudebník a sada"]];
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const memberKey=(part,row)=>part<4?String(part):part+":"+row;
  // A picture plays its note: a squash, a hop and back, in the time of one beat. The hop before it on the same picture
  // is kept to be cut short: asking the picture for its animations works out the style of the whole desk first, once for
  // every picture that hops on a beat.
  const bops=new WeakMap();
  function bop(el,height=11){
    if(!el?.animate)return;
    const beat=60/(App.KidsMusic.tempos[model?.tempo??1]||100)/2,duration=App.clamp(beat*900,140,320);
    const before=bops.get(el);if(before && before.playState!=="finished")before.cancel();
    const a=el.animate(reduced.matches?[{filter:"brightness(1.3)"},{filter:"none"}]:[
      {transform:"translateY(0) scale(1,1)"},{transform:"translateY(3%) scale(1.08,.9)",offset:.18},
      {transform:"translateY(-"+height+"%) scale(.95,1.07)",offset:.5},{transform:"translateY(0) scale(1,1)"}],{duration,easing:"ease-out"});
    a.id="kv-bop";bops.set(el,a);
  }
  // A note that rises from a member on stage as it plays.
  function sing(member,part){
    if(reduced.matches||!member)return;
    const note=element("i","kv-sung",member);note.style.setProperty("--note",colour[part]);note.style.left=(30+Math.random()*40)+"%";
    note.innerHTML=svg('<path d="M15 29V8l12-3v18" fill="none"/><ellipse cx="11" cy="29" rx="5" ry="4" fill="var(--note)"/><ellipse cx="23" cy="24" rx="5" ry="4" fill="var(--note)"/>');
    note.animate([{opacity:0,transform:"translate(-50%,0) scale(.6)"},{opacity:1,transform:"translate(-50%,-30%) scale(1)",offset:.2},{opacity:0,transform:"translate(-50%,-160%) scale(.9) rotate(12deg)"}],{duration:900,easing:"ease-out"}).onfinish=()=>note.remove();
  }
  // What the middle of the desk shows: the notes (""), the band on stage or the screens up close.
  function showView(next){
    const was=stageOn?"stage":scopesOn?"scopes":"";
    if(!model||next===was)return;
    if(next&&model.armed)call("disarm");
    if(next)closeDrawer();
    stageOn=next==="stage";scopesOn=next==="scopes";lastResting="";
    const main=host.querySelector(".kv-main");main.classList.toggle("kv-show-stage",stageOn);main.classList.toggle("kv-show-scopes",scopesOn);
    stage.hidden=!stageOn;scopes.hidden=!scopesOn;
    render(model);if(stageOn&&stageList.length)App.KidsStage.arrange(stageFloor,stageList,stageRiser);
    (stageOn?stage.querySelector(".kv-member,[data-k=stageBack]"):was==="stage"&&!next?mainButtons.stage:null)?.focus({preventScroll:true});
  }
  const toggleStage=on=>showView(on?"stage":"");
  // The phone's face: the desk, or the phone's (on PHONE). Each control that does not fit the phone's thin header, and
  // the song strip and the effects, move into a drawer, a marker keeping their place on the desk to come back to.
  function face(){
    const phone=!!phoneQuery?.matches;
    if(!host || phone===phoneOn)return;
    phoneOn=phone;closeDrawer();host.classList.toggle("kv-phone",phone);
    if(mainButtons.sources){delete mainButtons.sources.dataset.shown;mainButtons.sources.scrollTop=0;}
    for(const [el,place] of moves){
      if(phone){let mark=homes.get(el);if(!mark){mark=document.createComment("");homes.set(el,mark);}el.before(mark);place.append(el);}
      else homes.get(el)?.replaceWith(el);
    }
    if(model)render(model);
  }
  // A drawer opens over the beats, beside the sources and the pads, so a piece carried from A–D lands in Pořadí and a
  // sound carried from its pad lands in Efekty. One is open at a time; its button stays pressed while it is.
  const openers={more:"more",order:"orderOpen",effects:"effectsOpen"};
  function drawer(name,title,graphic){
    const d=element("section","kv-drawer kv-drawer-"+name,deck);d.hidden=true;d.dataset.drawer=name;d.setAttribute("role","region");label(d,title);
    const head=element("div","kv-drawer-head",d);
    element("span","kv-drawer-sign",head).innerHTML=icon(graphic);
    element("h2","kv-drawer-title",head).textContent=title;
    caption(button(head,"Zavřít: "+title,"drawerClose",icon("close"),()=>closeDrawer(true),"kv-drawer-close"),"Zavřít");
    return {el:d,body:element("div","kv-drawer-body",d)};
  }
  function openDrawer(name){
    if(!phoneOn || !drawers[name] || !model)return;
    closeDrawer();showView("");drawerOpen=name;drawers[name].el.hidden=false;pressed(mainButtons[openers[name]],true);
    // A keyboard can still play the pictures beside a drawer, never edit the beats hidden behind it.
    for(const keys of board.querySelectorAll(".kv-step-keys"))keys.inert=true;
    if(name==="order")stripLayout();
  }
  function closeDrawer(focus=false){
    if(!drawerOpen)return;
    const name=drawerOpen;drawerOpen="";drawers[name].el.hidden=true;pressed(mainButtons[openers[name]],false);
    for(const keys of board.querySelectorAll(".kv-step-keys"))keys.inert=false;
    if(name==="effects")App.KidsSound?.release();
    if(focus)mainButtons[openers[name]]?.focus({preventScroll:true});
  }
  const toggleDrawer=name=>drawerOpen===name?closeDrawer(true):openDrawer(name);
  // Android's back gesture and Escape (kids.js back): the top-most thing open on the face closes, and says so with true.
  // On a sheet that is a name being typed (left as it was, as Zrušit leaves it), then the sheet (leavePage).
  function back(){
    if(!host || !model)return false;
    if(newsOn && !pageKind){closeNews();return true;}
    if(pageKind){
      const renaming=modal.querySelector('.kv-rename-row [data-k="renameCancel"]');
      if(renaming)renaming.click();else leavePage();
      return true;
    }
    const menu=deck.querySelector(".kv-header-menu[open]");
    if(menu){menu.open=false;menu.querySelector("summary")?.focus({preventScroll:true});return true;}
    if(drawerOpen){closeDrawer(true);return true;}
    if(stageOn||scopesOn){showView("");return true;}
    if(model.armed){call("disarm");return true;}
    return false;
  }
  function renderStage(state){
    const b=mainButtons.stage,away=stageOn||scopesOn,goal=away?"notes":"stage";
    if(b.dataset.goal!==goal){
      b.dataset.goal=goal;setIcon(b,goal);caption(b,away?"Noty":"Kapela");
      label(b,away?"Zpět k notám":"Kapela: kdo hraje, ten skáče");
    }
    pressed(mainButtons.scopes,scopesOn);
    if(scopesOn)renderScopes(state);
    if(!stageOn)return;
    // This piece, or every piece of the song when PLAY plays the song.
    const scope=state.song&&state.chain.length?[...new Set(state.chain)]:[state.pattern],found=new Map();
    for(const p of scope)for(const beat of state.hits[p])for(const [part,row] of beat){const key=memberKey(part,row);if(!found.has(key))found.set(key,[part,row]);}
    const list=[...found.entries()].sort((a,b)=>a[1][0]-b[1][0]||a[1][1]-b[1][1]);
    stageKeys=state.hits.map(beats=>new Set(beats.flat().map(([part,row])=>memberKey(part,row))));
    const signature=list.map(([k])=>k).join(",")+"|"+(state.costumes||[]).join(",");
    stage.querySelector(".kv-stage-scope").textContent=state.song&&state.chain.length?"Celá písnička":"Dílek "+letter(state.pattern);
    stage.classList.toggle("grooving",!!state.playing);stage.style.setProperty("--groove",(60/(App.KidsMusic.tempos[state.tempo]||100)).toFixed(3)+"s");
    if(stage.dataset.members===signature){seat(state);return;}
    stage.dataset.members=signature;stageMembers.clear();stageFloor.replaceChildren();lastResting="";stageList=[];
    stage.classList.toggle("empty",!list.length);
    stageRiser=element("i","kv-stage-riser",stageFloor);stageRiser.setAttribute("aria-hidden","true");
    for(const [key,[part,row]] of list){
      const sound=part>=4?App.KidsWorld.groups[part-4].sounds[row]:null,name=sound?sound.label:partLabel(part);
      const picture=sound?App.KidsPictures.sound(sound.id):character(part,state.costumes?.[part]||0);
      // A tap plays the member's sound, or stands a seated member up; a hold sits it down (its whole collection or
      // musician), silent until a tap brings it back.
      const m=button(stageFloor,"Zahrát: "+name,"member",'<span class="kv-member-figure">'+picture+'</span><span class="kv-member-name">'+name+'</span>',null,"kv-member"+(part<4?" kv-member-musician":""));
      hold(m,900,()=>{
        if(model.resting?.[part])sit(part,false);
        call("hear",part,part<4?2:row);App.KidsStage.act(m,part,row,.3);sing(m,part);
      },()=>sit(part,true));
      m.dataset.key=key;m.style.setProperty("--part",colour[part]);stageMembers.set(key,m);stageList.push({key,part,el:m});
    }
    App.KidsStage.arrange(stageFloor,stageList,stageRiser);seat(state);
  }
  // A card chosen on the desk brings its player back first when it sits.
  function choose(i){if(model?.resting?.[i])sit(i,false);call("track",i);}
  // A member whose part sits rests on its chair: dim, silent and still on the beat, until a tap stands it up.
  function seat(state){
    for(const [key,m] of stageMembers){
      const on=!!state.resting?.[parseInt(key)];
      if(m.classList.contains("kv-seated")===on)continue;
      m.classList.toggle("kv-seated",on);label(m,(on?"Sedí: ":"Zahrát: ")+m.querySelector(".kv-member-name").textContent);
    }
  }
  // A player sits down or stands up, as one collection or one musician, and the toast says who: when only one part of
  // those on stage is left playing, "Teď jen bubny!".
  function sit(part,on){
    call("rest",part,on);
    if(!!model?.resting?.[part]!==on)return;
    const playing=[...new Set([...stageMembers.keys()].map(k=>parseInt(k)))].filter(p=>!model.resting?.[p]);
    if(on && playing.length===1)flash("onlyOne",partLabel(playing[0]).toLocaleLowerCase("cs"));
    else flash(on?"seated":"standing",partLabel(part));
  }
  // Who plays: everyone with notes in what PLAY plays, the four musicians when nobody has any yet.
  function renderScopes(state){
    const scope=state.song&&state.chain.length?[...new Set(state.chain)]:[state.pattern],found=new Set();
    for(const p of scope)for(const beat of state.hits[p])for(const [part] of beat)found.add(part);
    const list=found.size?[...found].sort((a,b)=>a-b):[0,1,2,3],seated=list.filter(i=>state.resting?.[i]); // a seated player shows on its chair
    const signature=list.join(",")+"|"+(state.costumes||[]).join(",")+"|"+seated.join(",");
    if(bandMeter.dataset.parts===signature)return;
    bandMeter.dataset.parts=signature;bandMeter.style.setProperty("--count",list.length);
    bandMeter.innerHTML=list.map(i=>'<span class="kv-band-voice'+(seated.includes(i)?' kv-seated':'')+'" data-part="'+i+'" style="--part:'+colour[i]+'"><span class="kv-band-bar"><i></i></span><span class="kv-band-face">'+character(i,state.costumes?.[i]||0)+'</span></span>').join("");
    label(bandMeter,"Kdo hraje: "+(list.filter(i=>!seated.includes(i)).map(partLabel).join(", ")||"nikdo")+(seated.length?" · Sedí: "+seated.map(partLabel).join(", "):""));
  }
  // Called on every beat that passes while PLAY runs: everyone with a note on it hops, wherever they are shown.
  function beatHits(pattern,beat){
    const hits=model.hits?.[pattern]?.[beat]||[],parts=new Set();
    const together=new Set();
    for(const [part,row] of hits){
      if(model.resting?.[part])continue; // a seated player is silent, and still
      parts.add(part);
      if(stageOn){const m=stageMembers.get(memberKey(part,row));if(m){App.KidsStage.act(m,part,row,60/(App.KidsMusic.tempos[model.tempo]||100)/2);sing(m,part);together.add(memberKey(part,row));}}
      else if(part===model.track&&pattern===model.pattern){bop(pads[row]?.querySelector(".kv-row-picture"),10);bop(cells[row]?.[beat]?.querySelector(".kv-note-image"),8);}
    }
    if(!stageOn)for(const part of parts)bop(partButtons[part]?.querySelector(".kv-character-wrap"),7);
    else if(together.size>1)App.KidsStage.beat(stage,stageMembers,together); // some meetings make a little scene
  }
  const stops=()=>{aim(null);keyboardAim=false;for(const cancel of [...lockJobs])cancel();};
  const call=(action,...args)=>send?.(action,...args);
  function button(parent,label,key,html,act,cls=""){
    const b=element("button","kv-button "+cls,parent);b.type="button";b.dataset.k=key;b.setAttribute("aria-label",label);b.innerHTML=html;
    if(act)b.addEventListener("click",act);
    return b;
  }
  function label(el,text){el.setAttribute("aria-label",text);}
  function caption(el,text){
    let strip=el.querySelector(":scope > .kv-caption");
    if(!strip){strip=element("span","kv-caption",el);el.classList.add("kv-captioned");}
    if(strip.textContent!==text)strip.textContent=text;
    return el;
  }
  function historyPair(parent){
    const pair=element("div","kv-history",parent);pair.setAttribute("role","group");label(pair,"Historie úprav písničky");
    const step=(action,name,hint,shortcuts)=>{
      const b=caption(button(pair,hint,action,icon("undo"),()=>call(action)),name);
      b.setAttribute("aria-keyshortcuts",shortcuts);
      return b;
    };
    const undo=step("undo","Zpět","Zpět o jednu úpravu","Control+Z Meta+Z");
    const redo=step("redo","Vpřed","Vpřed o jednu úpravu","Control+Shift+Z Meta+Shift+Z Control+Y");
    const sync=()=>{undo.disabled=!model?.canUndo;redo.disabled=!model?.canRedo;};
    sync();return sync;
  }
  function pressed(el,on){el.setAttribute("aria-pressed",String(!!on));}
  function ring(b){
    const el=element("span","kv-hold",b);
    el.innerHTML=svg('<circle cx="20" cy="20" r="16" pathLength="100"/>');return el;
  }
  // The click that ends one finger's press goes nowhere: a hold has acted while the finger was still down, and what it
  // opened may stand under the finger (the wardrobe's costume, the next song's Smazat, a button of the console), or a
  // tap only closed a menu. The watch ends with that click, or soon after the finger lifts if none comes. The browser's
  // click is the finger's whatever pointer it names (WebKit names the mouse after a touch); one this page sends
  // (kids-touch.js) is the finger's when it carries its pointer; a key's click (detail 0) never is.
  function eatRelease(id,after){
    let lifted=false,timer=0;
    const opts={capture:true},
      end=()=>{
        clearTimeout(timer);removeEventListener("click",eat,opts);removeEventListener("pointerup",lift,opts);removeEventListener("pointercancel",lift,opts);
        removeEventListener("pointerdown",next,opts);removeEventListener("blur",end);after?.();
      },
      eat=e=>{if(!e.detail || !e.isTrusted && e.pointerId!==id)return;e.preventDefault();e.stopImmediatePropagation();end();},
      lift=e=>{if(e.pointerId!==id || lifted)return;lifted=true;timer=setTimeout(end,400);},
      next=()=>{if(lifted)end();};
    addEventListener("click",eat,opts);addEventListener("pointerup",lift,opts);addEventListener("pointercancel",lift,opts);
    addEventListener("pointerdown",next,opts);addEventListener("blur",end);
  }
  function hold(b,ms,short,long){
    let timer,active=false,done=false,lastInput="",origin=null,pointer=0;
    ring(b);
    function cancel(){
      clearTimeout(timer);active=false;origin=null;b.classList.remove("holding");lockJobs.delete(cancel);
    }
    function start(type,e){
      if(active || b.disabled)return;
      done=false;lastInput=type;active=true;origin=type==="pointer"?[e.clientX,e.clientY]:null;pointer=e.pointerId;lockJobs.add(cancel);
      b.style.setProperty("--hold-time",ms+"ms");b.classList.add("holding");
      timer=setTimeout(()=>{
        if(!active)return;
        done=true;cancel();
        if(lastInput==="pointer")eatRelease(pointer,()=>{done=false;});
        long();
      },ms);
    }
    b.addEventListener("pointerdown",e=>{if(e.button!==0)return;start("pointer",e);try{b.setPointerCapture(e.pointerId);}catch{}});
    b.addEventListener("pointermove",e=>{if(!active||!origin)return;const r=b.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom||Math.hypot(e.clientX-origin[0],e.clientY-origin[1])>28){done=true;cancel();}});
    b.addEventListener("pointerup",cancel);
    for(const name of ["pointercancel","lostpointercapture"]){b.addEventListener(name,()=>{if(active){done=true;cancel();}});}
    b.addEventListener("blur",()=>{if(active && lastInput==="key"){done=true;cancel();}});
    b.addEventListener("keydown",e=>{if(e.key!=="Enter")return;e.preventDefault();e.stopPropagation();if(!e.repeat)start("key",e);});
    b.addEventListener("keyup",e=>{if(e.key!=="Enter")return;e.preventDefault();e.stopPropagation();if(active&&!done&&lastInput==="key")short?.();cancel();});
    b.addEventListener("click",e=>{e.preventDefault();if(!done)short?.();done=false;});
    b.addEventListener("contextmenu",e=>e.preventDefault());
    return ()=>{
      if(!active || done || lastInput!=="pointer")return false;
      done=true;cancel();return true;
    };
  }
  // A button that needs a hold shakes when it is only tapped.
  function nudge(b){
    if(reduced.matches||!b?.animate)return;
    b.animate([{transform:"rotate(0)"},{transform:"rotate(-6deg)"},{transform:"rotate(5deg)"},{transform:"rotate(-3deg)"},{transform:"rotate(0)"}],{duration:380,easing:"ease-out"});
  }
  function setIcon(b,name){
    if(b.dataset.icon===name)return;
    b.querySelector(":scope > svg")?.remove();b.insertAdjacentHTML("afterbegin",icon(name));b.dataset.icon=name;
  }
  // The message stands over what is shown: the larger effect room covers the desk while it is open (kids-sound.js),
  // and closing the room takes it back to the desk.
  function toastHome(){
    const room=document.querySelector("#kids-sound.ks-room:not([hidden])"),home=room||host;
    if(toast && home && toast.parentElement!==home)home.append(toast);
  }
  // Sound that does not start (kids.js checkSound): no Web Audio, a refused one, or one that stays asleep after a tap.
  // The shelf shows no message over its covers and says this one in its own status line instead.
  const soundTrouble={noAudio:"Tenhle prohlížeč neumí přehrát zvuk: otevři kapelu v jiném",audioFailed:"Zvuk se nezapnul: otevři kapelu znovu",
    audioAsleep:"Zvuk se nespustil: ťukni ještě jednou, nebo otevři kapelu znovu"};
  // The console's scripts still on their way when a parent holds Rodiče (kids.js), or gone with the connection.
  const studio={studioWait:"Studio se ještě načítá…",studioMissing:"Studio se nenačetlo: zkus to znovu s internetem"};
  function flash(type,subject){
    if(!host||!type)return;
    if(pageKind==="shelf"||pageKind==="replace"){const said=soundTrouble[type]||studio[type];if(said)note(said);return;}
    // A refused microphone is allowed again where it was refused: in the Android app's settings (native.js), else in the browser.
    const allow=App.inApp?"v nastavení aplikace":"v prohlížeči",here=App.inApp?"v aplikaci":"v prohlížeči";
    const messages={linked:["share","Písnička z odkazu je otevřená"],kept:["shelf","Rozdělaná písnička je na poličce"],updated:["shelf","Změny jsou uložené na poličce"],gone:["trash","Smazaná písnička odešla"],saved:["star","Písnička uložena"],restored:["shelf","Písnička je zpátky"],recorded:["mic","Hlas nahrán"],crossed:["shelf","Je otevřená jiná písnička"],blank:["shelf","Je otevřená prázdná písnička"],
      wholeSong:["play","Přehrát teď zahraje celou písničku"],voiceLeft:["mic","Nahraný hlas zůstal u autora, noty zpívá hlas kapely"],
      downloaded:["download","Písnička je stažená"],downloadFailed:["warn","Stažení se nepovedlo"],error:["warn","Akce se nepovedla"],badLink:["share","Odkaz na písničku je neúplný"],
      micError:["mic","Mikrofon není dostupný"],micDenied:["mic","Mikrofon je zakázaný: povol ho "+allow],quiet:["mic","Nebyl slyšet žádný hlas"],
      // Storage the browser refuses (site data off, some private windows) or that is full: the songs or the voice stay only
      // until the page closes. The shelf says what to do instead (updateShelfStatus).
      storageBlocked:["warn","Písničky se neuloží: prohlížeč to nedovolí"],storageFull:["warn","Písničky se neuloží: "+here+" je plno"],
      voiceBlocked:["mic","Hlas se neuloží: prohlížeč to nedovolí"],voiceFull:["mic","Hlas se neuloží: "+here+" je plno"],
      unloaded:["warn","Kapela se nenačetla celá: otevři ji znovu"],
      studioWait:["lock",studio.studioWait],studioMissing:["warn",studio.studioMissing],
      noAudio:["warn",soundTrouble.noAudio],audioFailed:["warn",soundTrouble.audioFailed],audioAsleep:["warn",soundTrouble.audioAsleep]};
    const [mark,message]=type==="erased"?["erase","Vymazáno · "+subject]:type==="seated"?["chair","Sedí: "+subject]:type==="standing"?["play","Hraje: "+subject]:type==="onlyOne"?["chair","Teď jen "+subject+"!"]:type==="startFrom"?["play","Přehrát začne od "+subject+". místa"]:type==="copied"?["copy","Dílek "+subject[0]+" je zkopírovaný do "+subject[1]]:type==="missing"?["warn",subject]:type==="emptyPiece"?["copy","Dílek "+subject+" je prázdný"]:messages[type]||["check","Hotovo"];
    const named={kept:"Rozdělaná písnička je na poličce: ",updated:"Změny jsou uložené: ",crossed:"Otevřená písnička: ",linked:"Písnička z odkazu je otevřená: "}[type]; // which song went where
    const bad=["error","micError","micDenied","quiet","badLink","downloadFailed","missing","storageBlocked","storageFull","voiceBlocked","voiceFull","unloaded","studioMissing","noAudio","audioFailed","audioAsleep"].includes(type),long=bad||type==="kept"||type==="updated"||type==="gone"||["crossed","blank","linked","wholeSong","voiceLeft","studioWait"].includes(type);
    toastHome();toast.innerHTML=icon(mark);const words=element("span","",toast);words.textContent=named&&subject?named+subject:message;
    if(named&&subject){toast.style.whiteSpace="nowrap";if(toast.scrollWidth>toast.clientWidth+1)words.textContent=message;toast.style.whiteSpace="";}
    toast.classList.toggle("bad",bad);toast.classList.remove("visible");
    void toast.offsetWidth;toast.classList.add("visible");clearTimeout(toastTimer);
    toast.classList.toggle("long",long);
    toastTimer=setTimeout(()=>toast?.classList.remove("visible"),long?3200:1000);
  }
  function show(kind,trigger){
    if(!model)return;
    if(model.armed)call("disarm");
    closeDrawer();clearSuggestion();
    App.KidsSound.release();lastFocus=trigger||document.activeElement;pageKind=kind;dialogSignature="";chainIndex=-1;
    stops();deck.inert=true;modal.hidden=false;renderPanel();
    modal.querySelector('[data-k="back"]')?.focus({preventScroll:true});
  }
  function closePanel(){
    if(!pageKind)return;
    const restoring=pending?.action==="restore"; // a backup's song waits for a place: leaving the question ends the restore
    stops();pageKind="";pending=null;shelfNote=null;dialogSignature="";chainSlots=[];modal.hidden=true;modal.replaceChildren();deck.inert=false;
    if(lastFocus?.isConnected)lastFocus.focus({preventScroll:true});lastFocus=null;
    if(restoring)call("restoreStop"); // as Zrušit does: the shelf says what came in
  }
  // Zpátky and back: the backup page, reached from the shelf, returns to the shelf; every other sheet goes back to the music.
  function leavePage(){
    if(pageKind!=="backup"){closePanel();return;}
    stops();pageKind="shelf";pending=null;shelfNote=null;dialogSignature="";renderPanel();
    modal.querySelector('[data-k="backup"]')?.focus({preventScroll:true});
  }
  function makeHeader(name,graphic){
    modal.replaceChildren();modal.className="kv-sheet kv-sheet-"+pageKind;modal.setAttribute("aria-label",name);
    const top=element("div","kv-sheet-head",modal);
    caption(button(top,pageKind==="backup"?"Zpátky k písničkám":"Zpátky k hudbě","back",icon("back"),leavePage,"kv-dark"),"Zpátky");
    const sign=element("div","kv-sign",top);sign.innerHTML=icon(graphic);
    element("h2","kv-sheet-title",top).textContent=name;
    const hardware=element("span","kv-slots",top);hardware.setAttribute("aria-hidden","true");
    return element("div","kv-sheet-body",modal);
  }
  function sleeve(i,item,tint=colour[i]){
    const motif=Array.isArray(item?.motif)?item.motif.slice(0,8):[];
    const bars=motif.map(v=>'<i style="--hit:'+Math.max(0,Math.min(1,(Number(v)||0)/4))+'"></i>').join("");
    const pictures=item.sounds.map(sound=>typeof sound==="string"?App.KidsPictures.sound(sound):character(sound,item.costumes[sound])).join("");
    return '<span class="kv-sleeve" aria-hidden="true" style="--sleeve:'+tint+'"><span class="kv-disc"></span><span class="kv-cover"><span class="kv-cover-pictures">'+(pictures||icon("sheet"))+'</span><span class="kv-song-print">'+bars+'</span></span></span>';
  }
  // pending: what waits while the shelf asks where unsaved work goes (a new song, another cover or a link).
  // shelfNote: what the shelf last said in answer to a tap (a new name, a link to copy, how to hold a button). It is
  // part of what the status line shows on its own page, so a repaint keeps it, until the next message replaces it.
  // send: the file it speaks of (kids.js downloadSong), with a key beside it that passes it on.
  let replaceAt=-1,replaceTarget=null,pending=null,shelfNote=null;
  function note(text,link,send){shelfNote={text,link,send,page:pageKind};const s=modal.querySelector(".kv-song-status");if(s)updateShelfStatus(s);}
  function songAction(parent,text,key,picture,action,cls=""){
    return button(parent,text,key,icon(picture)+'<span>'+text+'</span>',action,"kv-song-action "+cls);
  }
  // The name a cover shows: the song's own, or the pictures it plays most ("Kráva a ovce"); "" when it has neither.
  function songTitle(item){
    if(!item)return "";
    if(item.name && !["POCKET BAND","UNTITLED"].includes(item.name))return item.name;
    return item.sounds.map(sound=>typeof sound==="string"?soundLabels[sound]:partLabel(sound)).map((name,index)=>index?name.toLocaleLowerCase("cs"):name).join(" a ");
  }
  // Unsaved work has no free place on the shelf: the shelf asks where it goes, and the action waits for the answer.
  function keep(action,arg){
    if(!model)return;
    pending={action,arg};replaceAt=-1;replaceTarget=null;shelfNote=null;
    if(!pageKind){show("replace");return;}
    pageKind="replace";dialogSignature="";renderPanel();modal.querySelector('[data-k="back"]')?.focus({preventScroll:true});
  }
  // The action that waited, carried out: "kept" once the work is on the shelf, "discard" when it is let go.
  function resume(choice){
    const next=pending;if(!next)return false;
    return next.action==="new"?call("new",choice):call(next.action,next.arg,choice);
  }
  function shelfPanel(shelf){
    // restoring: the shelf asks where a song from a backup goes, as it asks for unsaved work.
    const replace=pageKind==="replace",keeping=replace&&!!pending,restoring=keeping&&pending.action==="restore";
    const inner=makeHeader(restoring?"Kam dát písničku ze zálohy?":keeping?"Kam dát rozdělanou písničku?":replace?"Vyber písničku k přepsání":"Moje písničky","shelf");
    const actions=element("div","kv-song-actions",inner);
    const firstFree=shelf.findIndex(item=>!item);
    if(replace){
      // Asked about unsaved work, Zrušit leaves everything as it was and drops the action that waited; asked about a
      // backup's song, it brings no more of them. Its cross keeps it apart from Zpátky's arrow beside it.
      const cancel=songAction(actions,"Zrušit","cancelReplace","close",()=>{
        if(restoring){call("restoreStop");return;}
        if(keeping){closePanel();return;}
        pageKind="shelf";renderPanel();modal.querySelector('[data-k="save"]').focus();
      });
      if(restoring)label(cancel,"Zrušit obnovení ze zálohy");
      if(replaceAt>=0 && replaceTarget===shelf[replaceAt]){
        // Writing over a song is a hold, as Smazat and Zahodit are: a tap only shakes the button.
        const over=songAction(actions,"Přepsat písničku "+(replaceAt+1),"confirmReplace","keep",null,"kv-save");
        hold(over,1200,()=>{nudge(over);note("Podrž Přepsat, až se kruh zaplní.");},()=>{
          if(restoring){call("restoreTo",replaceAt,replaceTarget);return;}
          if(!call("saveTo",replaceAt,replaceTarget))return;
          if(keeping){if(resume("kept"))closePanel();return;}
          pageKind="shelf";renderPanel();modal.querySelector('[data-k="save"]').focus();
        });
        label(over,"Přepsat písničku "+(replaceAt+1)+" · podržet");
      }
      if(keeping){
        // Letting the work go is a hold, as Smazat is: a tap only shakes the button.
        const drop=songAction(actions,"Zahodit","discardWork","trash",null,"kv-discard-song");
        hold(drop,1200,()=>{nudge(drop);note("Podrž Zahodit, až se kruh zaplní.");},()=>{if(restoring)call("restoreSkip");else if(resume("discard"))closePanel();});
        label(drop,(restoring?"Zahodit písničku ze zálohy":"Zahodit rozdělanou písničku")+" · podržet");
      }
      if(restoring){
        // The song that waits for a place, as its cover will show it: two songs of one name still look apart.
        const coming=element("div","kv-incoming",actions);
        coming.innerHTML=sleeve(-1,pending.arg,"#e9dcbf");
        const info=element("span","kv-song-info",coming);
        element("strong","",info).textContent=songTitle(pending.arg)||"Písnička";
        element("span","",info).textContent="Ze zálohy";
      }
    }else{
      const save=songAction(actions,model.slot>=0?"Uložit změny":"Uložit písničku","save","keep",()=>{
        if(model.slot>=0 || firstFree>=0){call("save");return;}
        replaceAt=-1;replaceTarget=null;pending=null;pageKind="replace";renderPanel();modal.querySelector('[data-k="slot"]')?.focus();
      },"kv-save");
      // The dot the song's name on the strip carries: changes its cover does not show yet.
      if(model.slot>=0 && model.changed){save.classList.add("kv-changed");save.setAttribute("aria-description","Změny ještě nejsou na poličce.");}
      songAction(actions,"Nová písnička","new","newSong",()=>{if(call("new"))closePanel();});
      // The open song: its name, its sound as a file, and a link that opens it anywhere.
      songAction(actions,"Přejmenovat","rename","rename",()=>renameRow(inner),"kv-rename-song");
      // The song as a file. Where the browser makes both kinds (m4a.js), the large key gives the small one, to send, and
      // the key beside it the WAV, in full quality for other programs. The file is made in kids.js, which says when it
      // is ready: the shelf may be closed meanwhile.
      const files=element("div","kv-files",actions),both=!!App.m4a?.able;
      label(songAction(files,"Stáhnout","download","download",()=>void saveSong(!both),"kv-download-song"),both?"Stáhnout písničku jako malý zvukový soubor":"Stáhnout písničku jako zvuk");
      if(both){
        const wav=button(files,"Stáhnout písničku jako WAV v plné kvalitě","downloadWav","<span>WAV</span>",()=>void saveSong(true),"kv-song-action kv-download-song");
        wav.title="Plná kvalita na další úpravy, velký soubor";
      }
      // The link goes where the device sends things, else onto the clipboard, else it stands here to be copied by hand.
      // A recorded voice does not travel in the link: the note says so only when the song has one.
      const share=songAction(actions,"Sdílet","share","share",async()=>{
        const got=await call("share");if(!got)return;
        const heard="Kdo ho otevře, uslyší tuhle písničku"+(model.hasVoice?" (bez nahraného hlasu).":".");
        if(got.how==="shared")note("Odkaz je nasdílený. "+heard);
        else if(got.how==="copied")note("Odkaz je zkopírovaný. "+heard);
        else note("Zkopíruj si odkaz:",got.link);
      },"kv-share-song");
      label(share,"Sdílet písničku odkazem");
      // For parents, in the sheet's corner as Rodiče is on the desk and held for two seconds as it is: every song on the
      // shelf and its recorded voice in one file, and back from it.
      const head=modal.querySelector(".kv-sheet-head");head.querySelector(".kv-slots")?.remove();
      const keepAll=caption(button(head,"Záloha písniček pro rodiče · podržet dvě sekundy","backup",icon("lock"),null,"kv-backup-song"),"Záloha");
      element("span","kv-lock-time",keepAll).textContent="2 s";
      hold(keepAll,2000,()=>{nudge(keepAll);note("Podrž Zálohu, až se kruh zaplní.");},()=>show("backup",mainButtons.shelf));
    }
    const count=element("span","kv-saved-count",modal.querySelector(".kv-sheet-title"));
    count.textContent=shelf.filter(Boolean).length+" / 8";
    const list=element("div","kv-shelf-grid",inner);
    for(const [i,saved] of shelf.entries()){
      // The song deleted last keeps its place: its cover stands there faded, with Vrátit where Smazat was, so the covers
      // after it stay where they are and what was deleted can still be seen.
      const gone=!saved && !replace && i===model.lastRemoval,item=saved||gone&&model.removed;
      if(!item)continue;
      const card=element("div","kv-song-card",list),number="Písnička "+(i+1);
      const title=songTitle(item);
      const name=title?number+" · "+title:number;
      const words=(at,says)=>{const info=element("span","kv-song-info",at);element("strong","",info).textContent=title?(i+1)+" · "+title:number;element("span","",info).textContent=says;};
      if(gone){
        card.classList.add("kv-song-gone");
        const place=element("div","kv-slot filled",card);place.innerHTML=sleeve(i,item);words(place,"Smazaná");
        label(songAction(card,"Vrátit","restoreSlot","undo",()=>{
          if(call("restoreRemoval",i))modal.querySelector('[data-k="slot"][data-index="'+i+'"]')?.focus();
        },"kv-remove-song kv-restore-song"),"Vrátit smazání: "+name);
        continue;
      }
      // The cover a child chose to open is not offered for overwriting by the work it replaces.
      const opening=keeping && pending.action==="load" && pending.arg===i;
      card.classList.toggle("kv-current-song",model.slot===i);
      const b=button(card,(replace?"Vybrat k přepsání: ":"Otevřít: ")+name,"slot",sleeve(i,item),null,"kv-slot filled");
      b.dataset.index=i;pressed(b,replace?replaceAt===i:model.slot===i);b.disabled=opening;
      words(b,opening?"Otevře se":replace?"Vybrat":model.slot===i?"Otevřít znovu":"Otevřít");
      if(replace){b.onclick=()=>{replaceAt=i;replaceTarget=item;renderPanel();modal.querySelector('[data-k="confirmReplace"]')?.focus();};}
      else{
        hold(b,2000,()=>{if(call("load",i))closePanel();},()=>{closePanel();call("import",i);}); // held: the console's question
        const trash=songAction(card,"Smazat","removeSlot","trash",null,"kv-remove-song");
        hold(trash,1200,()=>{nudge(trash);note("Podrž Smazat, až se kruh zaplní.");},()=>{
          if(call("removeSlot",i,item))modal.querySelector('[data-k="restoreSlot"]')?.focus();
        });
        trash.dataset.index=i;label(trash,"Smazat: "+name+" · podržet");
      }
    }
    if(!list.childElementCount){
      const empty=element("div","kv-empty-book",list);
      empty.innerHTML=icon("shelf")+'<span>Zatím tu není žádná písnička.</span>';
    }
    const status=element("div","kv-song-status",inner);
    status.setAttribute("role","status");
    updateShelfStatus(status);
  }
  // The open song as a file: what was saved, how large it is and, where the device passes files on, a key that sends it.
  const large=n=>n<95000?Math.max(1,Math.round(n/1000))+" kB":(n/1e6).toFixed(1).replace(".",",")+" MB";
  const savedAs=got=>"Staženo: "+got.file+" · "+large(got.size);
  async function saveSong(whole){
    shelfNote=null;
    const got=await call("download",whole);
    if(got && pageKind==="shelf")note(savedAs(got),null,App.canShareFile?.(got.blob,got.file)?got:null);
  }
  async function sendFile(got){
    const how=await App.shareFile(got.blob,got.file,got.title);
    if(how==="failed" && pageKind==="shelf")note("Odtud se soubor poslat nepodařilo. Najdeš ho mezi staženými: "+got.file+".");
  }
  // A name typed in place: Enter or Hotovo keeps it, Escape or Zrušit leaves the old one.
  function renameRow(inner){
    if(inner.querySelector(".kv-rename-row"))return;
    const row=element("div","kv-rename-row",inner),field=element("input","kv-rename-field",row);
    inner.insertBefore(row,inner.querySelector(".kv-shelf-grid"));
    Object.assign(field,{type:"text",maxLength:28,placeholder:"Název písničky",value:["POCKET BAND","UNTITLED"].includes(App.P.name)?"":App.P.name});label(field,"Název písničky");
    const done=()=>{const name=field.value.trim();if(!name){field.focus();return;}row.remove();if(call("rename",name))note("Písnička se jmenuje "+name.slice(0,28)+".");};
    const cancel=()=>{row.remove();modal.querySelector('[data-k="rename"]')?.focus({preventScroll:true});};
    caption(button(row,"Uložit název","renameDone",icon("check"),done,"kv-save"),"Hotovo");
    caption(button(row,"Zrušit přejmenování","renameCancel",icon("back"),cancel),"Zrušit");
    field.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();done();}else if(e.key==="Escape"){e.preventDefault();e.stopPropagation();cancel();}else e.stopPropagation();});
    field.focus();
  }
  function updateShelfStatus(status){
    let next="",link=null,send=null;
    // A note is cleared by every message after it, so while there is one it is the latest thing said.
    if(shelfNote?.page===pageKind)({text:next,link,send}=shelfNote);
    else if(model.feedback==="error")next="Písničky se nepodařilo změnit.";
    // Where the browser keeps nothing, the song can still leave as a file or a link; where it is full, an old song can go.
    else if(model.feedback==="storageBlocked" || model.feedback==="storageFull")next=(model.feedback==="storageFull"?(App.inApp?"V aplikaci":"V prohlížeči")+" je plno. ":"Prohlížeč nedovolí písničky uložit. ")+
      (model.feedback==="storageFull" && model.shelf?.some(Boolean)?"Smaž starou písničku, nebo si tuhle stáhni.":"Stáhni si písničku, nebo ji pošli odkazem.");
    else if(model.feedback==="downloadFailed")next="Stažení se nepovedlo.";
    else if(model.downloading)next="Připravuji zvuk…";
    else if(model.feedback==="restored")next="Písnička je zpátky.";
    else if(model.feedback==="saved" && model.slot>=0)next="Písnička "+(model.slot+1)+" je uložená.";
    else if(model.downloaded)next=savedAs(model.downloaded);
    else if(pageKind==="replace" && pending)next=(pending.action==="restore"?"Ze zálohy: "+(songTitle(pending.arg)||"Písnička")+". ":"")+"Na poličce není volné místo. Vyber písničku, kterou nahradí, nebo podrž Zahodit.";
    else if(model.lastRemoval>=0)next="Písnička "+(model.lastRemoval+1)+" je smazaná.";
    const shown=next+"\n"+(link||"")+(send?"\nsend":"");
    if(status.dataset.shown!==shown){
      const held=status.contains(document.activeElement);
      status.dataset.shown=shown;status.replaceChildren();
      if(next)element("span","",status).textContent=next;
      if(link){const field=element("input","kv-share-link",status);field.readOnly=true;field.value=link;label(field,"Odkaz na písničku");field.select();}
      if(send)label(songAction(status,"Poslat","sendFile","send",()=>void sendFile(send),"kv-share-song"),"Poslat soubor "+send.file);
      if(held)modal.querySelector('[data-k="back"]')?.focus({preventScroll:true});
    }
    for(const down of modal.querySelectorAll('[data-k^="download"]'))down.disabled=!!model.downloading;
  }
  // The backup page, reached by holding Záloha: save every song in one file, or bring songs back from one.
  function backupPanel(){
    const inner=makeHeader("Záloha písniček","lock");
    element("p","kv-backup-note",inner).textContent="Všechny písničky z poličky i nahrané hlasy v jednom souboru.";
    const actions=element("div","kv-song-actions kv-backup-actions",inner),status=element("div","kv-song-status",inner);status.setAttribute("role","status");
    const say=text=>{if(status.isConnected)status.textContent=text||"";};
    songAction(actions,"Uložit zálohu","saveBackup","download",()=>{say("Připravuji zálohu…");Promise.resolve(call("backup")).then(say);},"kv-download-song");
    songAction(actions,"Obnovit ze zálohy","restoreBackup","undo",()=>App.pickFile(".json,application/json",files=>{
      say("Čtu zálohu…");Promise.resolve(call("restoreBackup",files[0])).then(text=>{if(text)said(text);});
    },false),"kv-restore-song");
    // On the web, the band as an app for Android and the way to the author's other sites and games: here, behind the
    // parents' hold, never where a child taps. (An Android browser offers the app on the cover too, mount below.)
    if(!App.version){
      const more=element("p","kv-backup-note kv-author",inner);
      const way=(before,text,href)=>{const line=element("span","",more),link=element("a","",line);line.prepend(before);link.href=href;link.textContent=text;return link;};
      way("Aplikace pro Android: ","stáhnout MusicLab.apk",App.apk).dataset.k="apk";
      way("Od stejného autora: ","další weby a hry na garon.cz","https://garon.cz/");
      return;
    }
    // The Android app says its version here and looks for a newer one as the page opens (App.Updates, native.js).
    const row=element("div","kv-version",inner);row.setAttribute("role","status");
    if(App.Updates && App.Updates.at.state!=="loading")App.Updates.check(true);
    drawVersion(row);
  }
  /* A newer version of the Android app. Its offer comes by itself to a band at rest, just opened or come back to, once a
     day at most: a card over the foot of the board, gone with the first tap beside it. The parents' page always says how
     things stand. Both have the one key that fetches it; Android asks before it installs anything. */
  let news=null,newsOn=false,handled=true;
  function versionSays(card){
    const at=App.Updates?.at||{state:""},mine="Tahle aplikace má verzi "+App.version+".",offline=at.why==="offline"&&"Zkontroluj připojení k internetu.";
    const get=["Aktualizovat","updateGet",()=>App.Updates.get()],again=["Zkusit znovu","updateGet",()=>App.Updates.get()];
    switch(at.state){
      case "found":return {text:card?"Je tu nová verze "+at.version:"Je tu nová verze "+at.version+", tahle je "+App.version+".",more:card?(at.size?large(at.size)+" · písničky":"Písničky")+" zůstanou":"Písničky zůstanou.",act:get};
      case "loading":return at.done>=1?{text:"Otevírám instalaci",more:at.allowed?"Android se ještě zeptá.":"Napoprvé zvol Nastavení a povol to."}:{text:"Stahuji verzi "+at.version,done:at.done,act:card?null:["Zrušit","updateStop",()=>App.Updates.stop()]};
      case "failed":return at.version?{text:"Verze "+at.version+" se nestáhla"+(card?"":"."),more:offline||"Zatím zůstává verze "+App.version+".",act:again,page:!card&&!offline}:{text:mine,more:"Jestli je novější, se nepodařilo zjistit."+(offline?" "+offline:""),act:["Zkusit znovu","updateCheck",()=>App.Updates.check(true)]};
      case "current":return {text:mine,more:"Novější není."};
      case "checking":return {text:mine,more:"Hledám novější…"};
      default:return {text:mine};
    }
  }
  function drawVersion(box,card){
    const says=versionSays(card),loading=says.done!=null,shown=JSON.stringify({...says,done:loading,act:says.act?.[0]});
    if(box.dataset.shown!==shown){
      const held=box.contains(document.activeElement);
      box.dataset.shown=shown;box.replaceChildren();
      if(card)element("span","kv-news-sign",box).innerHTML=icon("download");
      const words=element("p","kv-version-words",box);
      element("strong","",words).textContent=says.text;
      if(loading)element("span","kv-version-bar",words);
      const more=element("span","kv-version-more",words);if(says.more)more.textContent=says.more;
      if(says.act)button(box,says.act[0],says.act[1],"<span>"+says.act[0]+"</span>",says.act[2],"kv-version-act");
      if(says.page)button(box,"Otevřít v prohlížeči stránku s nejnovější verzí","newest","<span>V prohlížeči</span>",()=>App.getNewest());
      if(card)button(box,loading?"Zrušit stahování":"Teď ne","newsClose",icon("close"),()=>{if(App.Updates.at.state==="loading")App.Updates.stop();closeNews();},"kv-news-close");
      if(held)(box.querySelector("button")||(card?play:modal.querySelector('[data-k="back"]')))?.focus({preventScroll:true});
    }
    if(loading){
      const percent=Math.round(says.done*100);
      box.querySelector(".kv-version-bar").style.setProperty("--done",percent+"%");box.querySelector(".kv-version-more").textContent=percent+" %";
    }
  }
  function closeNews(){
    if(!newsOn)return;
    const held=news.contains(document.activeElement);
    newsOn=false;news.hidden=true;news.replaceChildren();delete news.dataset.shown;
    if(held)play.focus({preventScroll:true});
  }
  function offerNews(){
    if(newsOn || handled || !App.Updates?.due || !model || model.playing || model.armed || pageKind || drawerOpen || stageOn || scopesOn || document.hidden)return;
    newsOn=true;news.hidden=false;App.Updates.offered();drawVersion(news,true);
  }
  // The app told something new of its version (native.js).
  function updated(){
    if(!host || !model)return;
    if(newsOn){if(["found","loading","failed"].includes(App.Updates.at.state))drawVersion(news,true);else closeNews();}
    const row=pageKind==="backup" && modal.querySelector(".kv-version");if(row)drawVersion(row);
    offerNews();
  }
  // The band has just come onto the screen, nobody has touched it yet.
  function arrived(){handled=false;}
  function touchedNews(e){
    if(e.key==="Tab")return; // on its way to the card, maybe
    handled=true;
    if(newsOn && App.Updates.at.state!=="loading" && !(e.target instanceof Node && news.contains(e.target)))closeNews();
  }
  // What a finished shelf action says, on the shelf where its songs now stand.
  function said(text){
    if(!model)return;
    if(!pageKind)show("shelf");else if(pageKind!=="shelf"){pending=null;pageKind="shelf";dialogSignature="";renderPanel();}
    note(text);
  }
  function renderPanel(){
    if(!pageKind || !model)return;
    const previous=modal.contains(document.activeElement)?{k:document.activeElement.dataset.k,index:document.activeElement.dataset.index,row:document.activeElement.dataset.row}:null;
    const chain=model.chain||[],shelf=model.shelf||[];
    const onShelf=pageKind==="shelf"||pageKind==="replace";
    let signature=pageKind;
    if(pageKind==="wardrobe")signature+=pageTrack+"."+model.costumes?.[pageTrack]+"."+!!model.hasVoice;
    if(onShelf)signature+=[shelf.map(item=>item?.revision||0).join(","),model.slot,model.lastRemoval,replaceAt,replaceTarget?.revision,!!model.changed].join(".");
    if(dialogSignature===signature){
      if(onShelf)updateShelfStatus(modal.querySelector(".kv-song-status"));
      return;
    }
    dialogSignature=signature;chainSlots=[];
    if(pageKind==="backup")backupPanel();
    else if(pageKind==="wardrobe"){
      const inner=makeHeader("Zvuky hudebníka · "+App.KidsView.partLabel(pageTrack),"spark"),list=element("div","kv-costumes",inner);
      // The wardrobe stays open and each costume plays as it is tapped, so all four can be heard side by side;
      // Zpátky keeps the last one chosen. Each says under its picture what it sounds like.
      for(let i=0;i<4;i++){
        const name=costumeName(pageTrack,i,model.hasVoice);
        const b=caption(button(list,App.KidsView.partLabel(pageTrack)+": "+name,"costume",character(pageTrack,i),()=>{
          if(model.costumes?.[pageTrack]===i)call("hear",pageTrack,2);else call("costume",pageTrack,i);
        },"kv-costume"),name);
        b.dataset.index=i;b.style.setProperty("--part",colour[pageTrack]);pressed(b,model.costumes?.[pageTrack]===i);
      }
    }else if(onShelf){
      shelfPanel(shelf);
    }
    if(previous?.k){
      const target=Array.from(modal.querySelectorAll("[data-k]")).find(b=>b.dataset.k===previous.k && b.dataset.index===previous.index && b.dataset.row===previous.row && !b.disabled);
      (target||modal.querySelector('[data-k="restoreSlot"]')||modal.querySelector('[data-k="save"]'))?.focus({preventScroll:true});
    }
  }
  // Each change of the order says, for every place, which place it was (null for a new one): a song that is playing
  // goes on from the place that was playing (kids.js playOn), and the strip shows the page of the place just moved.
  const places=chain=>chain.map((_,k)=>k);
  function movePiece(from,to){
    const c=(model.chain||[]).slice(),order=places(c);if(c[from]===undefined||to<0||to>=c.length||to===from)return;
    const [p]=c.splice(from,1);c.splice(to,0,p);order.splice(to,0,...order.splice(from,1));
    chainIndex=to;stripFocus=to;call("chain",c,order);
  }
  function removePiece(index){
    const chain=model.chain.slice(),order=places(chain);
    if(!Number.isInteger(index) || index<0 || index>=chain.length)return;
    chain.splice(index,1);order.splice(index,1);
    if(chainIndex>index)chainIndex--;
    else if(chainIndex===index)chainIndex=Math.min(index,chain.length-1);
    call("chain",chain,order);
  }
  function insertPiece(pattern,at){
    const chain=model.chain.slice(),order=places(chain);
    if(chain.length>=32 || at<0 || at>chain.length)return;
    chain.splice(at,0,pattern);order.splice(at,0,null);chainIndex=at;stripFocus=at;call("chain",chain,order);
  }
  const drumNames=["Hi-hat","Clap","Snare","Kick","Open hat","Tom"],pitches=["highest","high","upper middle","lower middle","low","lowest"];
  const drumDrawings=[
    '<path d="M6 15q14-6 28 0-14 3-28 0Z" fill="#f4cb68"/><path d="M6 17q14 6 28 0-14-3-28 0Z" fill="#f4cb68"/><path d="M20 5v10m0 3v16m-7 3 7-3 7 3"/>',
    '<path d="M6 26 4 16q0-3 2-3l3 8-2-13q1-3 3-1l4 12-2-14q1-3 3-1l5 14-2-11q2-2 4 1l4 13 4-4q4-3 5 1l-5 12q-6 9-15 6Z" fill="#edb887"/><path d="m27 5-1 4m7-2-3 5m7 1-4 3"/>',
    '<path d="M5 18q15-6 30-1v12q-14 7-30 0Z" fill="#d58d78"/><ellipse cx="20" cy="17" rx="15" ry="5" fill="#f6e7bb"/><path d="m8 22 3 8 5-9 5 10 6-10 4 7M23 5l-5 9m13-6-8 7"/>',
    '<ellipse cx="31" cy="19" rx="6" ry="13" fill="#9c6f5d"/><path d="M19 6h12v26H19Z" fill="#bb8a77" stroke="none"/><path d="M19 6h12M19 32h12"/><ellipse cx="19" cy="19" rx="7" ry="13" fill="#f7e1ac"/><path d="M4 37h9l-1-3H5Z" fill="#aabdc0"/><path d="m7 34 4-12"/><circle cx="11.5" cy="20.5" r="2.8" fill="#273a40" stroke="none"/><path d="m22 32-2 5m11-5 2 5"/>',
    '<path d="M4 17q16-8 32-1-15 6-32 1Z" fill="#e6b75e"/><ellipse cx="20" cy="13.6" rx="3" ry="1.6" fill="#c9952f" stroke-width="1.6"/><path d="M20 17v17m-7 3 7-3 7 3"/><path d="m30 6 3-3m1 8 4-1M8 7 5 4" stroke-width="2"/>',
    '<path d="M7 11q12-6 26 0l-2 19q-11 6-22-1Z" fill="#82b7ad"/><ellipse cx="20" cy="12" rx="13" ry="5" fill="#fff0ce"/><path d="m10 18 4 11 5-11 5 12 6-12M24 6l9-5"/>'
  ];
  function rowName(part,row){
    if(part>=4)return App.KidsWorld.groups[part-4].sounds[row].name;
    return part===0?drumNames[row]:parts[part]+" "+pitches[row];
  }
  function rowLabel(part,row){
    if(part>=4)return soundLabels[App.KidsWorld.groups[part-4].sounds[row].id];
    return (part===0?["Hajtka","Tlesk","Bubínek","Kopák","Činel","Tom"]:["Nejvýš","Vysoko","Trochu výš","Trochu níž","Nízko","Nejníž"])[row];
  }
  // What each musician's four sounds are like (kids-music.js costumes), as the wardrobe captions them, measured on a
  // bounce: the drums ordinary, with the deepest and longest kick, all short, or with a beeping hi-hat; the bass a soft
  // triangle, a buzzing square, a quacking filter sweep or a near-pure sine; the melody a soft plink, a breathy flute, a
  // buzzing square or a ringing bell; the voice before it is recorded nasal, bright, deep or soft, and once recorded
  // as it was, an octave up, an octave down or backwards.
  const costumeNames=[["Obyčejné","Hluboké","Krátké","Pípavé"],["Měkká","Bzučivá","Kvákavá","Hluboká"],["Měkká","Foukaná","Bzučivá","Zvonivá"],["Huhňavý","Jasný","Hluboký","Jemný"]];
  const costumeName=(part,i,recorded)=>(part===3 && recorded?["Obyčejný","Vysoký","Hluboký","Pozpátku"]:costumeNames[part])?.[i]||"";
  function rowArt(part,row){
    if(part>=4)return App.KidsPictures.sound(App.KidsWorld.groups[part-4].sounds[row].id);
    if(part===0)return svg(drumDrawings[row]);
    const n=App.KidsMusic.rows,mine=n-1-row,bars=Array.from({length:n},(_,i)=>{
      const x=3+i*5.8,y=36-(i+1)*4.3,on=i===mine;
      return '<rect x="'+x+'" y="'+y+'" width="4.8" height="'+(36-y)+'" rx="1.6" fill="'+(on?colour[part]:"#c9cfc4")+'" stroke="'+(on?ink:"none")+'" stroke-width="1.5"/>';
    }).join(""),x=3+mine*5.8+2.4,top=36-(mine+1)*4.3-4.6;
    const note='<ellipse cx="'+x+'" cy="'+top+'" rx="3.3" ry="2.7" fill="'+ink+'" stroke="none"/><path d="M'+(x+3)+' '+top+'v-9" stroke="'+ink+'" stroke-width="1.8"/>';
    return svg('<g transform="translate(1 1) scale(.42)" stroke-width="3.4">'+symbols[["","bass","melody","mic"][part]]+'</g>'+bars+note);
  }
  // A screen in the header; the header's screens together are the button that opens them up close.
  function scope(parent,type){
    const monitor=element("span","kv-monitor kv-monitor-"+type,parent),face=element("span","kv-glass",monitor);
    const cv=element("canvas","",face);cv.dataset.kidScreen=type;cv.setAttribute("aria-hidden","true");
    return monitor;
  }
  // A tap outside an open menu only closes it: it puts no note on the beat it lands on and presses nothing under it.
  // Another menu's button opens that menu at once.
  function dismissTools(e){
    keyboardAim=false;aim(null);
    const open=deck?.querySelector(".kv-header-menu[open]");
    if(!open || open.contains(e.target))return;
    open.open=false;
    if(e.target.closest?.(".kv-header-menu>summary"))return;
    e.stopImmediatePropagation();eatRelease(e.pointerId);
  }
  function headerMenu(parent,key,name,cls){
    const details=element("details","kv-header-menu "+cls,parent);details.name="kids-header";
    const trigger=element("summary","kv-button",details);trigger.dataset.k=key;label(trigger,name);
    const tray=element("div","kv-menu-tray",details);tray.setAttribute("role","group");label(tray,name);
    function close(){
      details.open=false;trigger.focus({preventScroll:true});
    }
    details.addEventListener("focusout",e=>{if(e.relatedTarget&&!details.contains(e.relatedTarget))details.open=false;});
    details.addEventListener("keydown",e=>{
      if(e.key==="Escape"&&details.open){e.preventDefault();e.stopPropagation();close();return;}
      if(e.code==="Space"){e.stopPropagation();return;}
      if(e.key!=="ArrowDown"&&e.key!=="ArrowUp")return;
      e.preventDefault();e.stopPropagation();details.open=true;
      const choices=Array.from(tray.querySelectorAll("button:not(:disabled)")),i=choices.indexOf(e.target);
      if(!choices.length)return;
      const first=choices.find(b=>b.getAttribute("aria-pressed")==="true")||choices[e.key==="ArrowDown"?0:choices.length-1];
      (i<0?first:choices[(i+(e.key==="ArrowDown"?1:-1)+choices.length)%choices.length]).focus({preventScroll:true});
    });
    return {trigger,tray,close};
  }
  function playbackMenu(parent){
    const {trigger,tray,close}=headerMenu(parent,"song","Co přehrát","kv-play-menu");
    mainButtons.song=trigger;trigger.classList.add("kv-play-scope");
    mainButtons.scopeDisplay=element("span","kv-scope-choice",trigger);mainButtons.scopeDisplay.setAttribute("aria-hidden","true");
    for(const [key,whole] of [["songPiece",false],["songAll",true]]){
      const text=whole?"Celá písnička":"Dílek A";
      const b=button(tray,text,key,whole?icon("song"):patternIcon(0),()=>{
        close();if(!!model.song!==whole)call("song",whole);
      },"kv-menu-choice");
      caption(b,text);mainButtons[key]=b;
    }
  }
  function rhythmTools(header){
    const {trigger,tray,close}=headerMenu(header,"rhythmTools","Upravit rytmus","kv-rhythm-tools");
    mainButtons.rhythm=trigger;trigger.classList.add("kv-rhythm-trigger");
    trigger.innerHTML=icon("pads");caption(trigger,"Rytmus");
    mainButtons.editScope=element("strong","kv-edit-scope",tray);
    function act(k){close();call(k);}
    armButton=button(tray,"Hrát na obrázky","arm",icon("record"),()=>{
      act("arm");if(model.armed)mainButtons.finish.focus({preventScroll:true});
    },"kv-arm kv-captioned");
    const text=element("span","kv-caption",armButton);
    element("strong","",text).textContent="Hrát na obrázky";
    mainButtons.tapHint=element("small","",text);
    caption(button(tray,"Vylosovat rytmus","random",icon("dice"),()=>act("random"),"kv-random"),"Vylosovat rytmus");
    mainButtons.finish=caption(button(header,"Dokončit zápis not","finishTaps",icon("check"),()=>{
      call("disarm");trigger.focus({preventScroll:true});
    },"kv-rhythm-finish"),"Hotovo");
  }
  function eraser(header){
    const {trigger,tray,close}=headerMenu(header,"eraser","Vymazat noty","kv-eraser-tools");
    trigger.innerHTML=icon("erase");caption(trigger,"Guma");
    mainButtons.eraseScope=element("strong","kv-edit-scope",tray);
    for(const [action,scope] of [["eraseRow","Jeden řádek"],["erase","Všechny řádky"],["erasePiece","Všechny noty"],["eraseSourceInBand","Ve všech čtyřech dílcích"]]){
      const b=button(tray,scope,action,"",()=>{
        const name=b.querySelector("strong").textContent;
        close();call(action);flash("erased",name);
      },"kv-erase kv-captioned");
      const desc=element("span","kv-caption",b);
      element("strong","",desc);element("small","",desc).textContent=scope;
      mainButtons[action]=b;
    }
  }
  function eraseTarget(b,identity,picture,name,description,available){
    if(b.dataset.target!==identity){
      b.dataset.target=identity;b.querySelector("svg")?.remove();b.insertAdjacentHTML("afterbegin",picture());
      b.querySelector("strong").textContent=name;
    }
    label(b,description);b.disabled=!available;
  }
  function mount(container,dispatch){
    if(host)unmount();
    host=container;send=dispatch;host.classList.add("kids-surface");host.setAttribute("aria-label","Dětská hudební laboratoř");host.lang="cs";
    deck=element("div","kv-shell",host);
    const header=element("header","kv-header",deck);
    const transport=element("div","kv-transport",header);
    play=caption(button(transport,"Přehrát","play",icon("play"),()=>call("play"),"kv-play"),"Přehrát");
    mainButtons={};
    playbackMenu(transport);
    const tempoBox=element("div","kv-tempo",transport);
    tempoBox.innerHTML='<div class="kv-tempo-track"><i></i><i></i><i></i><i></i></div><div class="kv-tempo-thumb"></div>';
    thumb=tempoBox.querySelector(".kv-tempo-thumb");
    element("span","kv-tempo-name",tempoBox).textContent="Rychlost";
    tempo=element("input","kv-tempo-input",tempoBox);tempo.type="range";tempo.min=0;tempo.max=3;tempo.step=1;tempo.dataset.k="tempo";label(tempo,"Rychlost přehrávání");
    tempo.oninput=()=>{if(+tempo.value!==model.tempo)call("tempo",+tempo.value);};
    // Master volume: the same kind of slider as the speed, a speaker with more waves the louder it plays.
    const volumeBox=element("div","kv-tempo kv-volume",transport);
    volumeBox.innerHTML='<div class="kv-tempo-track"><i></i><i></i><i></i><i></i><i></i></div><div class="kv-tempo-thumb"></div>';
    mainButtons.volumeThumb=volumeBox.querySelector(".kv-tempo-thumb");
    element("span","kv-tempo-name",volumeBox).textContent="Hlasitost";
    mainButtons.volume=element("input","kv-tempo-input",volumeBox);Object.assign(mainButtons.volume,{type:"range",min:0,max:4,step:1});mainButtons.volume.dataset.k="volume";label(mainButtons.volume,"Hlasitost");
    mainButtons.volume.oninput=()=>{if(+mainButtons.volume.value!==model.volume)call("volume",+mainButtons.volume.value);};
    recordButton=mainButtons.mic=caption(button(transport,"Nahrát hlas","mic",icon("mic"),()=>call("mic"),"kv-mic"),"Nahrát hlas");
    const editTools=element("div","kv-edit-tools",header);
    rhythmTools(editTools);eraser(editTools);
    const output=mainButtons.scopes=element("button","kv-output",header);output.type="button";output.dataset.k="scopes";
    label(output,"Zvuk zblízka: osm obrazovek");output.addEventListener("click",()=>showView(scopesOn?"":"scopes"));
    scope(output,"wave");scope(output,"bands");
    const group=element("div","kv-utilities",header);
    mainButtons.syncHistory=historyPair(group);
    mainButtons.shelf=caption(button(group,"Moje písničky","shelf",icon("shelf"),e=>show("shelf",e.currentTarget),"kv-shelf"),"Písničky");
    const lock=caption(button(group,"Pro rodiče: podržet dvě sekundy pro návrat do studia","lock",icon("lock"),null,"kv-lock"),"Rodiče");
    element("span","kv-lock-time",lock).textContent="2 s";hold(lock,2000,()=>nudge(lock),()=>call("exit"));
    // The phone's face opens Více from the header, where Hotovo stands while pictures are played in.
    mainButtons.more=caption(button(header,"Více: hlasitost, hlas, rytmus, guma, písničky a rodiče","more",icon("more"),()=>toggleDrawer("more"),"kv-more"),"Více");
    const main=element("main","kv-main",deck),sources=element("div","kv-sources",main);
    sources.setAttribute("role","group");label(sources,"Výběr sady zvuků nebo hudebníka");
    for(const heading of ["Sady","Hudebníci"])element("span","kv-sources-title",sources).textContent=heading;
    partButtons=[];
    for(const i of [4,8,0,5,9,1,6,10,2,7,11,3]){
      const b=button(sources,(i>=4?"Vybrat sadu: ":"Vybrat hudebníka: ")+partLabel(i),"track",'<span class="kv-character-wrap"></span><span class="kv-source-title">'+partLabel(i)+'</span><span class="kv-source-print" aria-hidden="true">'+ '<i></i>'.repeat(8)+'</span><i class="kv-source-lamp"></i>',null,"kv-musician");
      b.dataset.index=i;b.style.setProperty("--part",colour[i]);
      if(i<4){
        hold(b,900,()=>choose(i),()=>{pageTrack=i;show("wardrobe",b);});
        b.classList.add("kv-holdable");b.setAttribute("aria-description","Podrž pro další zvuky hudebníka.");
      }
      else b.addEventListener("click",()=>choose(i));
      partButtons[i]=b;
      if(i<4)sizes.observe(b.querySelector(".kv-character-wrap"));
    }
    board=element("div","kv-board",main);board.setAttribute("role","group");
    board.setAttribute("aria-description","Šipkami se posouváš mezi zvuky a políčky. Enter přehraje zvuk nebo přidá či odebere notu.");
    const headerRow=element("div","kv-score-head",board);headerRow.setAttribute("aria-hidden","true");
    const sourceTag=element("div","kv-board-title",headerRow);
    element("span","kv-board-cover",sourceTag);
    element("strong","kv-board-name",sourceTag);
    const beats=element("div","kv-beats",headerRow);lights=[];
    for(let c=0;c<8;c++){const tick=element("i",c%2?"":"major",beats);tick.textContent=c+1;lights.push(tick);}
    const score=element("div","kv-score",board);cells=[];pads=[];
    score.addEventListener("pointermove",pointAtBeat);
    score.addEventListener("pointerleave",()=>aim(null));
    score.addEventListener("focusin",e=>{if(keyboardAim)aim(e.target.closest(".kv-cell"));});
    score.addEventListener("focusout",()=>aim(null));
    score.addEventListener("keydown",e=>{keyboardAim=true;moveOnScore(e);});
    for(let row=0;row<App.KidsMusic.rows;row++){
      const lane=element("div","kv-lane",score);
      const pad=button(lane,"Přehrát zvuk "+(row+1),"pad",'<span class="kv-row-picture"></span><span class="kv-pad-name"></span><i class="kv-pad-lamp"></i>',null,"kv-row-pad");
      pad.dataset.row=row;pads.push(pad);
      const hit=()=>{
        call("pad",row);
        if(model.armed && !board.classList.contains("kv-counting"))board.classList.remove("kv-cue"); // tapped after the count-in: the cue has done its work
        pad.classList.remove("hit");
        void pad.offsetWidth;
        pad.classList.add("hit");
        clearSuggestion();
        if(!model.playing && !model.missing?.[model.track] && !model.patternMotifs[model.pattern].some(Boolean)){
          suggestedBeat=cells[row][0];
          suggestedBeat.classList.add("kv-suggested-beat");
          suggestionTimer=setTimeout(clearSuggestion,2500);
        }
      };
      pad.addEventListener("pointerdown",e=>{if(e.button===0)hit();});
      pad.addEventListener("click",e=>{if(!e.detail)hit();});
      const notes=element("div","kv-step-keys",lane);cells[row]=[];
      for(let c=0;c<8;c++){
        const b=button(notes,"Políčko "+(c+1),"note",'<span class="kv-socket"><i class="kv-idle-dot"></i><span class="kv-note-image"></span></span>',null,"kv-cell");
        b.dataset.row=row;b.dataset.col=c;
        b.liftNote=hold(b,900,()=>call("note",row,c),()=>call("expression",row,c));cells[row].push(b);
      }
    }
    sizes.observe(cells[0][0]);
    const effects=element("aside","kv-effects",main);effects.id="kids-inline-sound";label(effects,"Efekty zvuku");
    stage=element("section","kv-stage",main);stage.hidden=true;label(stage,"Kapela na pódiu");
    element("div","kv-stage-valance",stage).setAttribute("aria-hidden","true");
    element("span","kv-stage-scope",stage).setAttribute("aria-hidden","true");
    stageFloor=element("div","kv-stage-floor",stage);stageSize.observe(stageFloor);
    const waiting=element("div","kv-stage-empty",stage);
    waiting.innerHTML='<span class="kv-stage-chairs">'+svg('<path d="M10 40V22h14v18M10 30h14M44 40V22h14v18M44 30h14M78 40V22h14v18M78 30h14" stroke-width="2.6"/><path d="M7 22h20M41 22h20M75 22h20" stroke-width="3.4"/>',"0 0 102 44")+'</span><strong>Kapela čeká na noty</strong>';
    caption(button(waiting,"Zpět k notám","stageBack",icon("notes"),()=>toggleStage(false),"kv-captioned"),"K notám");
    scopes=element("section","kv-scopes",main);scopes.hidden=true;label(scopes,"Zvuk zblízka");
    for(const [type,name,description] of SCREENS){
      const cell=element("figure","kv-scope kv-scope-"+type,scopes),face=element("div","kv-glass",cell);
      if(type==="band"){bandMeter=element("div","kv-band-meter",face);bandMeter.setAttribute("role","img");}
      else{const cv=element("canvas","",face);cv.dataset.kidScreen=type;cv.setAttribute("role","img");label(cv,description);}
      element("figcaption","",cell).textContent=name;
    }
    const foot=element("footer","kv-bottom",deck);
    const bank=element("div","kv-patterns",foot);bank.setAttribute("role","group");label(bank,"Dílky písničky");element("strong","kv-foot-label",bank).textContent="Dílky písničky";patternButtons=[];
    for(let i=0;i<4;i++){
      const b=button(bank,"Dílek "+letter(i)+" · "+patterns[i],"pattern",patternIcon(i)+'<span class="kv-pattern-letter">'+letter(i)+'</span><span class="kv-pattern-print" aria-hidden="true">'+ '<i></i>'.repeat(8)+'</span>',()=>call("pattern",i),"kv-pattern");
      b.dataset.index=i;b.style.setProperty("--piece",colour[i]);patternButtons.push(b);
    }
    const song=element("div","kv-song-strip",foot);
    chainPreview=element("div","kv-arrange",song);chainPreview.dataset.k="arrange";chainPreview.setAttribute("role","group");
    // The order of the song is set here, by dragging: a piece from A–D onto the strip, a picture along it, one off it.
    // The song the strip is the order of: its place on the shelf and its name, as its cover reads them.
    const chainName=element("span","kv-chain-name",chainPreview);element("strong","kv-open-song",chainName);element("span","",chainName).textContent="Pořadí dílků";
    mainButtons.stripDots=element("span","kv-strip-dots",chainName);mainButtons.stripDots.setAttribute("aria-hidden","true");mainButtons.stripDots.hidden=true;
    const sequence=element("div","kv-sequence",chainPreview);
    mainButtons.chainPrev=button(sequence,"Předchozí dílky písničky","chainPrev",icon("prev"),()=>turnStrip(-1),"kv-page-key kv-chain-turn");
    element("span","kv-chain-print",sequence).setAttribute("aria-hidden","true");
    mainButtons.chainNext=button(sequence,"Další dílky písničky","chainNext",icon("next"),()=>turnStrip(1),"kv-page-key kv-chain-turn");
    mainButtons.chainPrev.hidden=mainButtons.chainNext.hidden=true;
    mainButtons.append=button(sequence,"Přidat dílek","appendSlot",icon("plus"),()=>insertPiece(model.pattern,model.chain.length),"kv-chain-add");
    stripSize.observe(chainPreview);stripSize.observe(board); // a window that only grows taller still gives the strip rows
    // A tap on a place in the song brings that piece onto the board.
    chainPreview.addEventListener("click",e=>{const t=e.target.closest(".kv-chain-print i");if(t)call("pattern",+t.dataset.pattern);});
    // The phone's face keeps the song strip and the effects in drawers, opened beside A–D.
    mainButtons.orderOpen=caption(button(foot,"Pořadí dílků v písničce","orderOpen",icon("chain"),()=>toggleDrawer("order"),"kv-rail-key"),"Pořadí");
    mainButtons.effectsOpen=caption(button(foot,"Efekty pro celou kapelu","effectsOpen",icon("fx"),()=>toggleDrawer("effects"),"kv-rail-key"),"Efekty");
    // The band: beside the pieces and the song it plays, and still there while the stage is shown.
    mainButtons.stage=button(foot,"Kapela","stage","",()=>showView(stageOn||scopesOn?"":"stage"),"kv-captioned kv-stage-toggle");
    element("span","kv-caption",mainButtons.stage);
    for(const k of ["more","orderOpen","effectsOpen"])pressed(mainButtons[k],false);
    const take=k=>deck.querySelector('[data-k="'+k+'"]'); // what the phone's face moves, found where the desk built it
    mainButtons.sources=sources;mainButtons.eraserMenu=deck.querySelector(".kv-eraser-tools");mainButtons.random=take("random");
    drawers={more:drawer("more","Více","more"),order:drawer("order","Pořadí dílků","chain"),effects:drawer("effects","Efekty","fx")};
    // Více: the volume, the voice, the shelf and the parents' lock, playing pictures in and a rhythm by chance at the left;
    // the eraser's four choices at the right, under its name.
    const moreBody=drawers.more.body,moreVolume=element("div","kv-more-row kv-more-volume",moreBody),moreKeys=element("div","kv-more-row kv-more-keys",moreBody);
    const moreRhythm=element("div","kv-more-row kv-more-rhythm",moreBody),moreErase=element("div","kv-more-erase",moreBody);
    element("strong","kv-more-label",moreErase).innerHTML=icon("erase")+"<span>Guma</span>";
    moves=[[volumeBox,moreVolume],[recordButton,moreKeys],[mainButtons.shelf,moreKeys],[take("lock"),moreKeys],[armButton,moreRhythm],[mainButtons.random,moreRhythm],
      ...["eraseRow","erase","erasePiece","eraseSourceInBand"].map(k=>[mainButtons[k],moreErase]),[effects,drawers.effects.body],[song,drawers.order.body]];
    // What a tap in Více starts is seen on the board: the drawer gives it back (the shelf closes it as a sheet).
    for(const b of [armButton,mainButtons.random,mainButtons.eraseRow,mainButtons.erase,mainButtons.erasePiece,mainButtons.eraseSourceInBand])b.addEventListener("click",()=>{if(drawerOpen==="more")closeDrawer();});
    modal=element("section","kv-sheet",host);modal.hidden=true;modal.setAttribute("role","region");
    toast=element("div","kv-flash",host);
    news=element("section","kv-news",host);news.hidden=true;news.setAttribute("role","status");label(news,"Nová verze aplikace");arrived();
    turn=element("div","kv-turn",host.parentElement||host);turn.setAttribute("role","status");
    turn.innerHTML='<span class="kv-turn-picture" aria-hidden="true">'+svg('<g class="kv-turn-tablet"><rect x="30" y="20" width="44" height="70" rx="7" fill="#fff6df"/>'+
      '<rect x="36" y="28" width="32" height="54" rx="3" fill="#cfe9dc" stroke-width="2"/><circle cx="44" cy="40" r="4" fill="#ef9980" stroke="none"/>'+
      '<circle cx="55" cy="54" r="4" fill="#eac565" stroke="none"/><circle cx="48" cy="68" r="4" fill="#8bceb7" stroke="none"/></g>'+
      '<path class="kv-turn-arrow" d="M96 40a40 40 0 0 1-8 46m4-9-4 9-9-3" stroke-width="4"/>',"0 0 120 110")+'</span>'+
      '<strong class="kv-turn-title"><span class="kv-turn-upright">Otoč na šířku</span><span class="kv-turn-small">Zvětši okno</span></strong>'+
      '<small class="kv-turn-note"><span class="kv-turn-upright">Kapela hraje na šířku, na telefonu i na tabletu.</span><span class="kv-turn-upright kv-turn-computer">Na počítači stačí okno širší než vyšší.</span>'+
      '<span class="kv-turn-small">Kapela se vejde do okna aspoň 600 × 320.</span></small>';
    // An Android browser cannot make its window larger, its bars take the height a phone on its side is short of: there
    // the cover says so and offers the app. It is the one way out of the band outside the parents' page, and it shows
    // only where nothing can be played.
    if(App.offerApp){
      const words=turn.querySelector(".kv-turn-note");turn.classList.add("kv-turn-android");
      turn.querySelector(".kv-turn-title .kv-turn-small").textContent="Kapela se sem nevejde";
      words.querySelector(".kv-turn-small").textContent="Lišty prohlížeče jí berou výšku.";
      element("span","",words).textContent="V appce má celou obrazovku a hraje i bez internetu.";
      const get=element("a","kv-turn-app",turn);get.href=App.apk;get.innerHTML=icon("download")+"<span>Stáhnout appku pro Android</span>";
    }
    turnQuery=matchMedia(TURN);turnQuery.addEventListener("change",turned);turned();toast.setAttribute("role","status");
    phoneQuery=matchMedia(PHONE);phoneQuery.addEventListener("change",face);face();
    host.addEventListener("keydown",keys);host.addEventListener("pointerdown",dismissTools,true);window.addEventListener("blur",stops);window.addEventListener("keydown",historyKey);
    host.addEventListener("pointerdown",touchedNews,true);host.addEventListener("keydown",touchedNews,true);
    return host;
  }
  function historyKey(e){
    // Escape closes the top-most thing open on the face wherever the focus is, as Android's back gesture does
    // (App.Kids.back), as long as nothing else on the page takes the key first.
    if(model && e.key==="Escape" && !e.defaultPrevented && !document.querySelector("dialog[open]")){
      if((App.Kids?.back||back)())e.preventDefault();
      return;
    }
    if(!model || e.defaultPrevented || e.isComposing || e.altKey || !(e.ctrlKey || e.metaKey))return;
    if(e.target.closest?.('textarea,input:not([type="range"]),[contenteditable="true"]'))return;
    const key=e.key.toLowerCase();
    if(key!=="z" && !(key==="y" && e.ctrlKey && !e.shiftKey))return;
    e.preventDefault();
    if(!e.repeat && !pageKind)call(key==="y"||e.shiftKey?"redo":"undo");
  }
  function keys(e){
    if(e.key==="Tab")keyboardAim=true;
    // Escape ends playing pictures in with the focus where it was: on the rhythm menu (back does the rest, historyKey).
    if(!host?.contains(e.target) || e.key!=="Escape" || pageKind || stageOn || scopesOn || drawerOpen || !model?.armed || deck.querySelector(".kv-header-menu[open]"))return;
    e.preventDefault();e.stopPropagation();call("disarm");(phoneOn?mainButtons.more:mainButtons.rhythm).focus({preventScroll:true});
  }
  function render(state){
    if(!host||!state)return;
    // A repaint for something else (a collection's sounds arriving, a message) leaves the faint cue of where a note
    // could go; another source or piece, a note, or the band playing takes it away.
    if(suggestedBeat && (!model || state.track!==model.track || state.pattern!==model.pattern || state.playing || state.armed || state.patternMotifs?.[state.pattern]?.some(Boolean)))clearSuggestion();
    model=state;toastHome();
    host.style.setProperty("--part",colour[state.track]||colour[0]);
    const frameTrack=state.track||0;
    const costume=state.costumes?.[frameTrack]||0,boardSource=frameTrack+"."+costume;
    // A collection whose sounds are still on their way: its pads and beats wait faded, as its card does, and come alive
    // with a small hop, one after another, when the sounds are in.
    const waiting=!!state.arriving?.[frameTrack];
    if(!waiting && board.classList.contains("kv-arriving") && board.dataset.waitedFor===boardSource)
      pads.forEach((pad,r)=>setTimeout(()=>bop(pad.querySelector(".kv-row-picture"),14),r*55));
    board.classList.toggle("kv-arriving",waiting);if(waiting)board.dataset.waitedFor=boardSource;
    board.classList.toggle("kv-seated",!!state.resting?.[frameTrack]); // its player sits: the pads are silent
    if(board.dataset.source!==boardSource){
      board.dataset.source=boardSource;
      board.querySelector(".kv-board-cover").innerHTML=character(frameTrack,costume);
      board.querySelector(".kv-board-name").textContent=partLabel(frameTrack);
      label(board,partLabel(frameTrack)+", poslech zvuků a jejich rytmus");
    }
    const playText=state.playing?"Zastavit":"Přehrát";
    play.dataset.active=!!state.playing;setIcon(play,state.playing?"stop":"play");label(play,playText);caption(play,playText);pressed(play,state.playing);
    tempo.value=state.tempo??1;tempo.parentElement.style.setProperty("--tempo",tempo.value);
    if(thumb.dataset.speed!==tempo.value){
      thumb.dataset.speed=tempo.value;thumb.innerHTML=App.KidsPictures.tempo(+tempo.value);
      const name=["Šnek","Želva","Zajíc","Raketa"][+tempo.value],bpm=App.KidsMusic.tempos[+tempo.value];
      tempo.setAttribute("aria-valuetext",name+", "+bpm+" úderů za minutu");
    }
    const vol=state.volume??4,volumeInput=mainButtons.volume;
    volumeInput.value=vol;volumeInput.parentElement.style.setProperty("--tempo",vol);
    if(mainButtons.volumeThumb.dataset.level!==String(vol)){
      mainButtons.volumeThumb.dataset.level=vol;volumeInput.setAttribute("aria-valuetext",["Potichu","Tišeji","Středně","Hlasitěji","Nahlas"][vol]);
      const waves=["M25 16q3 4 0 8","M29 12q6 8 0 16","M33 8q9 12 0 24"].slice(0,[0,1,2,3,3][vol]).join("");
      mainButtons.volumeThumb.innerHTML=svg('<path d="M5 15h6l8-7v24l-8-7H5Z" fill="#273a40" stroke="none"/>'+(waves?'<path d="'+waves+'" stroke-width="'+(vol===4?3.4:2.6)+'"/>':""));
    }
    const micText={pending:"Zrušit žádost",recording:"Ukončit nahrávání",saving:"Ukládám hlas"}[state.micState]||"Nahrát hlas";
    pressed(recordButton,state.micState==="recording");recordButton.classList.toggle("recording",state.micState==="recording");label(recordButton,micText);
    caption(recordButton,{pending:"Zrušit",recording:"Zastavit",saving:"Ukládám"}[state.micState]||"Nahrát hlas");recordButton.classList.toggle("has-voice",!!state.hasVoice);
    mainButtons.syncHistory();
    mainButtons.mic.disabled=state.micState==="saving";
    const scopeName=App.KidsView.partLabel(frameTrack)+" · dílek "+letter(state.pattern);
    if(mainButtons.editScope.textContent!==scopeName)mainButtons.editScope.textContent=scopeName;
    const pieceName="Dílek "+letter(state.pattern),piece=mainButtons.songPiece;
    if(piece.dataset.pattern!==String(state.pattern)){
      piece.dataset.pattern=state.pattern;piece.style.setProperty("--piece",colour[state.pattern]);
      piece.innerHTML=patternIcon(state.pattern);caption(piece,pieceName);label(piece,pieceName);
    }
    pressed(piece,!state.song);pressed(mainButtons.songAll,state.song);
    mainButtons.songAll.disabled=!state.chain.length;
    mainButtons.songAll.title=state.chain.length?"":"Nejdřív přidej dílek do písničky.";
    const display=mainButtons.scopeDisplay,mark=state.song?"song":String(state.pattern);
    if(display.dataset.mark!==mark){
      display.dataset.mark=mark;display.innerHTML=state.song?icon("song"):patternIcon(state.pattern);
      const current=state.song?"Písnička":pieceName;
      element("span","",display).textContent=current;label(mainButtons.song,"Co přehrát · "+current);
    }
    // A song from the shelf is named as its cover reads, and a dot after the name, as on Uložit změny, says it has changes
    // the cover does not show yet. Other work is named by what it plays, as its cover will be.
    const saved=state.slot>=0?state.shelf?.[state.slot]:null,named=saved?songTitle(saved):state.title;
    const open=state.slot>=0?(named?(state.slot+1)+" · "+named:"Písnička "+(state.slot+1)):named||"Nová písnička",openSong=chainPreview.querySelector(".kv-open-song");
    const changed=state.slot>=0 && !!state.changed;
    if(openSong.textContent!==open || openSong.classList.contains("kv-changed")!==changed){
      openSong.textContent=open;openSong.classList.toggle("kv-changed",changed);openSong.title=open+(changed?" · změny ještě nejsou na poličce":"");
    }
    mainButtons.tapHint.textContent="Ťukej vlevo. Noty se zapíšou do dílku "+letter(state.pattern)+".";
    label(armButton,"Hrát na obrázky vlevo. Noty se zapíšou do dílku "+letter(state.pattern)+".");
    const away=stageOn||scopesOn; // the board is not shown, so neither are the tools that write on it
    mainButtons.rhythm.parentElement.hidden=!!state.armed||away;mainButtons.finish.hidden=!state.armed||away;
    mainButtons.more.hidden=!!state.armed; // the phone's Hotovo stands in its place while pictures are played in
    if(phoneOn && mainButtons.sources.dataset.shown!==String(frameTrack)){
      // The column of sources a finger swipes brings the chosen one into sight.
      const rail=mainButtons.sources,card=partButtons[frameTrack].getBoundingClientRect(),box=rail.getBoundingClientRect();rail.dataset.shown=frameTrack;
      if(card.top<box.top)rail.scrollTop-=box.top-card.top+4;else if(card.bottom>box.bottom)rail.scrollTop+=card.bottom-box.bottom+4;
    }
    mainButtons.eraserMenu.hidden=away; // its choices stand in Více on the phone's face
    // The cue to tap the pictures comes with Hrát na obrázky; on a phone too short for the board's header row it stands
    // on the board itself until the pictures are tapped after the count-in (the pad's hit), as it covers beats there
    // (kids.css kv-cue).
    if(!!state.armed!==board.classList.contains("kv-live-input"))board.classList.toggle("kv-cue",!!state.armed);
    board.classList.toggle("kv-live-input",!!state.armed);
    const row=state.row??0,rowName=rowLabel(frameTrack,row);
    mainButtons.eraseScope.textContent="Vymazat noty";
    eraseTarget(mainButtons.eraseRow,frameTrack+"."+row,()=>rowArt(frameTrack,row),rowName,"Vymazat řádek "+rowName+" · "+scopeName,state.canEraseRow);
    mainButtons.eraseRow.querySelector("small").textContent="Jeden řádek · dílek "+letter(state.pattern);
    eraseTarget(mainButtons.erase,boardSource,()=>character(frameTrack,costume),partLabel(frameTrack),"Vymazat všechny řádky · "+scopeName,state.canEraseSource);
    mainButtons.erase.querySelector("small").textContent="Všechny řádky · dílek "+letter(state.pattern);
    eraseTarget(mainButtons.erasePiece,String(state.pattern),()=>patternIcon(state.pattern),pieceName,"Vymazat všechny noty · "+pieceName,state.canErasePiece);
    eraseTarget(mainButtons.eraseSourceInBand,boardSource,()=>character(frameTrack,costume),partLabel(frameTrack)+" · A–D","Vymazat všechny řádky · "+partLabel(frameTrack)+" · ve všech dílcích A až D",state.canEraseSourceInBand);
    const elapsedSignal=state.feedback;if(elapsedSignal && elapsedSignal!==lastFeedback){
      shelfNote=null;flash(typeof elapsedSignal==="string"?elapsedSignal:elapsedSignal.type,elapsedSignal.subject);
      // A voice recorded from Více is seen on the board, as the other tools of Více are; one not heard leaves the mic at hand.
      if(elapsedSignal==="recorded" && drawerOpen==="more")closeDrawer(true);
    }
    lastFeedback=elapsedSignal;
    pressed(armButton,state.armed);
    for(let i=0;i<parts.length;i++){
      const c=state.costumes?.[i]||0,b=partButtons[i],wrap=b.querySelector(".kv-character-wrap");
      if(wrap.dataset.variant!==String(c)){
        wrap.innerHTML=character(i,c);wrap.dataset.variant=c;
        followers[i]=[b.querySelector(".kv-source-lamp"),wrap.querySelector(".kv-mouth")].filter(Boolean);amplitudes[i]=null;
      }
      pressed(b,i===frameTrack);b.classList.toggle("populated",!!state.partHasNotes?.[i]);b.classList.toggle("arriving",!!state.arriving?.[i]);b.classList.toggle("missing",!!state.missing?.[i]);
      if(b.classList.contains("kv-seated")!==!!state.resting?.[i]){
        b.classList.toggle("kv-seated",!!state.resting?.[i]);
        b.setAttribute("aria-description",(state.resting?.[i]?"Sedí: ťuknutím zase hraje. ":"")+(i<4?"Podrž pro další zvuky hudebníka.":""));
      }
      const motif=state.partMotifs?.[i]||[],key=motif.join(",");
      if(b.dataset.motif!==key){
        b.dataset.motif=key;
        b.querySelectorAll(".kv-source-print i").forEach((v,s)=>v.classList.toggle("used",!!motif[s]));
      }
    }
    for(const [i,b] of patternButtons.entries()){
      pressed(b,state.pattern===i);
      b.querySelectorAll(".kv-pattern-print i").forEach((bar,c)=>bar.style.setProperty("--count",Math.min(4,state.patternMotifs?.[i]?.[c]||0)));
    }
    const chain=state.chain||[],chainKey=chain.join(",");
    if(chainPreview.dataset.chain!==chainKey){
      chainPreview.dataset.chain=chainKey;delete chainPreview.dataset.slot;
      // A place held plays the song from there (kids-stamp.js): it wears the ring that fills while a hold lasts.
      const ring='<span class="kv-hold" aria-hidden="true">'+svg('<circle cx="20" cy="20" r="16" pathLength="100"/>')+'</span>';
      chainPreview.querySelector(".kv-chain-print").innerHTML=chain.map(i=>'<i style="--piece:'+colour[i]+'" data-pattern="'+i+'"><b>'+letter(i)+'</b>'+patternIcon(i)+ring+'</i>').join("");
      label(chainPreview,"Pořadí dílků: "+(chain.length?chain.map(letter).join(", "):"prázdné"));
    }
    if(chain.length===32 && document.activeElement===mainButtons.append)mainButtons.append.blur();
    // The place PLAY starts from, chosen by a hold while the band is stopped, breathes until it plays or the order changes.
    chainPreview.querySelectorAll(".kv-chain-print i").forEach((t,k)=>{t.classList.toggle("current",+t.dataset.pattern===state.pattern);t.classList.toggle("kv-start",k===state.startFrom);});
    mainButtons.append.hidden=chain.length===32;
    label(mainButtons.append,"Přidat dílek "+letter(state.pattern)+" na konec písničky");
    stripLayout();
    for(let r=0;r<pads.length;r++){
      const pad=pads[r],name=rowLabel(frameTrack,r),art=rowArt(frameTrack,r),rowInk=["#9bc5cf","#ecc37d","#c0aece","#b4cc98","#e4a69d","#a8bdde"][r];
      if(pad.dataset.part!==String(frameTrack)){
        pad.dataset.part=frameTrack;pad.querySelector(".kv-row-picture").innerHTML=art;pad.querySelector(".kv-pad-name").textContent=name;
        label(pad,"Přehrát zvuk: "+name);
        for(const cell of cells[r])cell.querySelector(".kv-note-image").innerHTML=art;
      }
      const selected=r===(state.row??0);
      pad.setAttribute("aria-current",String(selected));pad.parentElement.classList.toggle("kv-selected-row",selected);
      pad.parentElement.style.setProperty("--row-ink",rowInk);
      for(let c=0;c<8;c++){
        const b=cells[r][c],v=state.grid?.[r]?.[c],expression=state.expression?.[r]?.[c]??(v?Number(v)-1:0);
        const stamp=frameTrack+":"+v;
        if(b.dataset.mark!==stamp){
          if(aimedCell===b)aim(null);
          b.dataset.mark=stamp;pressed(b,!!v);b.dataset.expression=String(expression);
          label(b,name+", políčko "+(c+1)+(expression===1?", důraz":expression===2?", prodloužený zvuk":"")+(v?", odebrat":", přidat"));
          b.setAttribute("aria-description",v?"Tažením notu přesuneš. Přetažením k obrázkům zvuků nebo pravým kliknutím ji odebereš.":"Tažením po řádku namaluješ noty na všechna prázdná políčka, přes která přejedeš.");
        }
      }
    }
    renderStage(state);renderPanel();frame(lastFrame);
    offerNews(); // what was heard of a newer version before the band was here
  }
  function frame(f={}){
    if(!host||!model)return;lastFrame=f;
    for(let i=0;i<parts.length;i++){
      const energy=Math.max(0,Math.min(1,Number(f.levels?.[i])||0)),value=String(+energy.toFixed(3));
      if(amplitudes[i]!==value){amplitudes[i]=value;for(const el of followers[i]||[])el.style.setProperty("--amplitude",value);}
    }
    const beatKey=model.playing&&f.step>=0&&f.pattern!=null?f.pattern+":"+f.step:"";
    if(beatKey!==lastBeat){lastBeat=beatKey;if(beatKey)beatHits(f.pattern,f.step);}
    if(stageOn){
      const resting=model.playing&&model.song&&f.pattern!=null?String(f.pattern):"";
      if(resting!==lastResting){lastResting=resting;for(const [key,m] of stageMembers)m.classList.toggle("resting",!!resting&&!stageKeys[+resting]?.has(key));}
    }
    // Each bar jumps up with its strip and falls back slowly, as a level meter does: by half in about 160 ms, at
    // any frame rate.
    const now=performance.now(),fall=.93**(App.clamp(now-(lastMeter||now),0,250)/16.7);lastMeter=now;
    // The level is set on the bar alone: on the voice it would restyle the whole face beside it on every frame.
    if(scopesOn)for(const voice of bandMeter.children){
      voice.shown=Math.max(App.clamp(Number(f.levels?.[+voice.dataset.part])||0,0,1),(voice.shown||0)*fall);
      const level=String(+voice.shown.toFixed(3)),bar=voice.bar||=voice.querySelector(".kv-band-bar i");
      if(bar.style.getPropertyValue("--level")!==level){bar.style.setProperty("--level",level);voice.classList.toggle("on",+level>.04);}
    }
    board.classList.toggle("kv-counting",!!f.counting); // the count-in before Hrát na obrázky writes
    const step=model.playing && (f.pattern??model.pattern)===model.pattern ? (f.step??-1) : -1;
    if(step!==lastStep){
      for(let i=0;i<8;i++){lights[i].classList.toggle("lit",i===step);for(const row of cells)row[i].classList.toggle("beat",i===step);}
      for(const source of partButtons){
        const bars=source.querySelector(".kv-source-print").children;
        if(lastStep>=0)bars[lastStep]?.classList.remove("playhead");
        if(step>=0)bars[step]?.classList.add("playhead");
      }
      lastStep=step;
    }
    const playPattern=model.playing?f.pattern??model.pattern:-1;
    if(lastPlayPattern!==playPattern){patternButtons.forEach((b,i)=>b.classList.toggle("sounding",i===playPattern));lastPlayPattern=playPattern;}
    const playingSlot=model.playing && model.song?f.slot:-1;
    if(chainPreview.dataset.slot!==String(playingSlot)){
      chainPreview.dataset.slot=String(playingSlot);
      Array.from(chainPreview.querySelector(".kv-chain-print").children).forEach((piece,i)=>piece.classList.toggle("sounding",i===playingSlot));
      stripPlaying(f);
    }
    for(const [i,b] of chainSlots)b.classList.toggle("sounding",model.playing&&model.song&&i===f.slot);
    if(recordButton&&model.recording){
      recordButton.style.setProperty("--mic-level",String(Math.max(0,Math.min(1,f.micLevel||0))));
      recordButton.style.setProperty("--record-arc",(Math.max(0,Math.min(1,f.recordProgress||0))*360)+"deg");
    }
  }
  function unmount(){
    if(!host)return;
    turnQuery?.removeEventListener("change",turned);turnQuery=null;turned();turn?.remove();turn=null;
    phoneQuery?.removeEventListener("change",face);phoneQuery=null;phoneOn=false;moves=[];drawers={};drawerOpen="";homes.clear();host.classList.remove("kv-phone");stops();clearSuggestion();clearTimeout(toastTimer);cancelAnimationFrame(stripFrame);stripFrame=0;
    host.removeEventListener("keydown",keys);host.removeEventListener("pointerdown",dismissTools,true);host.removeEventListener("pointerdown",touchedNews,true);host.removeEventListener("keydown",touchedNews,true);news=null;newsOn=false;window.removeEventListener("blur",stops);window.removeEventListener("keydown",historyKey);host.replaceChildren();host.classList.remove("kids-surface");
    host=null;send=null;model=null;pageKind="";lastFocus=null;lastStep=-1;lastPlayPattern=-1;lastFeedback=null;lastFrame={};
    if(stageFloor)stageSize.unobserve(stageFloor);
    stripSize.disconnect();sizes.disconnect();stripFocus=-1;chainPage=0;
    stage=stageFloor=stageRiser=scopes=bandMeter=null;stageOn=scopesOn=false;stageMembers=new Map();stageKeys=[];stageList=[];lastBeat="";lastResting="";
    cells=[];partButtons=[];followers=[];amplitudes=[];patternButtons=[];lights=[];chainSlots=[];pads=[];mainButtons={};
  }
  App.KidsView={studio,mount,render,frame,flash,nudge,hold,unmount,back,updated,arrived,keep,songTitle,said,historyPair,icon,movePiece,insertPiece,removePiece,character,rowArt,rowName,partName:i=>parts[i],partColour:i=>colour[i],partLabel,rowLabel,costumeName};
})();
