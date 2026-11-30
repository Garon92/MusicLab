/* Each pictured one-shot has a stable sample ID and an ordinary editable kit pad.
   Keep the first eight pad assignments intact when upgrading an existing kit. */
(() => {
  "use strict";
  const makeGroup=(id,name,label,items)=>({id,name,label,sounds:items.map(([id,name,label])=>({
    id,name,label,sampleId:"mlband01"+id.replaceAll("-","")
  }))});
  const groups=[
    makeGroup("farm","Farm","Farma",[["cow","Cow","Kráva"],["pig","Pig","Prase"],["sheep","Sheep","Ovce"],["rooster","Rooster","Kohout"],["horse","Horse","Kůň"],["duck","Duck","Kachna"]]),
    makeGroup("wild","Animals","Zvířata",[["dog","Dog","Pes"],["cat","Cat","Kočka"],["bird","Bird","Pták"],["frog","Frog","Žába"],["owl","Owl","Sova"],["cricket","Cricket","Cvrček"]]),
    makeGroup("home","Home","Doma",[["doorbell","Doorbell","Zvonek"],["clock","Clock","Hodiny"],["keys","Keys","Klíče"],["glass","Glass","Sklenička"],["kettle","Kettle","Konvice"],["knock","Knock","Klepání"]]),
    makeGroup("travel","Outdoors","Venku",[["train","Train","Vlak"],["bike-bell","Bike bell","Zvonek kola"],["horn","Car horn","Klakson"],["rain","Rain","Déšť"],["siren","Siren","Siréna"],["thunder","Thunder","Hrom"]]),
    makeGroup("jungle","Jungle","Džungle",[["elephant","Elephant","Slon"],["monkey","Monkey","Opice"],["tiger","Tiger","Tygr"],["parrot","Parrot","Papoušek"],["snake","Snake","Had"],["toucan","Toucan","Tukan"]]),
    makeGroup("silly","Silly","Legrace",[["burp","Burp","Krknutí"],["fart","Fart","Prdík"],["hiccup","Hiccup","Škyt"],["sneeze","Sneeze","Kýchnutí"],["raspberry","Raspberry","Prsknutí"],["giggle","Giggle","Chichot"]]),
    makeGroup("toys","Toys","Hračky",[["squeak","Squeaker","Kačenka"],["spring","Spring","Pružina"],["rattle","Rattle","Chrastítko"],["whistle","Whistle","Píšťalka"],["top","Spinning top","Káča"],["musicbox","Music box","Hrací skříňka"]]),
    makeGroup("space","Space","Vesmír",[["laser","Laser","Laser"],["ufo","Flying saucer","UFO"],["robot","Robot","Robot"],["rocket","Rocket","Raketa"],["star","Star","Hvězda"],["radar","Radar","Radar"]])
  ];
  // Raise SOUNDS whenever the audio of these files changes: a browser that kept the older copy fetches the new one
  // once, and without a connection it keeps playing what it has.
  const SOUNDS=2;
  const assets=new Map(groups.flatMap(g=>g.sounds.map(s=>[s.sampleId,{name:s.name,url:"./audio/kids/"+s.id+".wav?v="+SOUNDS,version:SOUNDS}])));
  App.extendProject({bundledSample:id=>assets.get(id)});
  const padIndex=(group,row)=>group>=4?10+row:row<4?row:4+row;
  function install(track,index,extendOnly=false){
    const group=groups[index];
    if(!extendOnly){
      track.kind="kit";track.name=group.name.toUpperCase();track.lo=36;
      track.vol=.83;track.rev=.035;track.dly=0;
    }
    const pads=track.kit.pads;
    const stock=App.newKit(16).pads;
    while(pads.length<16)pads.push(stock[pads.length]);
    // The original world always assigned four samples. Upgrading keeps all
    // eight old pad definitions, including user replacements on pads 5–8.
    group.sounds.forEach((sound,row)=>{
      const k=padIndex(index,row);
      if(extendOnly && k<8)return;
      Object.assign(pads[k],{name:sound.name.toUpperCase().slice(0,8),src:1,id:sound.sampleId,lvl:.9,dec:4,chk:0,st:0,en:1,pit:0,pan:0});
    });
  }
  async function ready(P){
    const ids=Array.from(App.sampleIds(P)).filter(id=>assets.has(id));
    await Promise.all(ids.map(id=>App.restoreSample(id)));
  }
  /* On a first visit the 48 sounds are 2.5 MB, ten seconds on a slow connection. The desk opens once the collections
     the song plays and the one on the board are in; the others then load one after another, a collection a child
     picks goes first, and each card shows until then that its sounds are still on the way. */
  const loaded=g=>groups[g].sounds.every(s=>App.samples.has(s.sampleId));
  const loading=new Map();
  function load(g){
    if(!loading.has(g))loading.set(g,Promise.all(groups[g].sounds.map(s=>App.restoreSample(s.sampleId))).catch(error=>{loading.delete(g);throw error;}));
    return loading.get(g);
  }
  function needed(P){
    const M=App.KidsMusic,first=new Set(),selected=M.part(P);
    if(selected>=4)first.add(selected-4);
    for(let part=4;part<12;part++)for(let p=0;p<4;p++)if(M.grid(P,part,p).some(row=>row.some(Boolean)))first.add(part-4);
    return [...first];
  }
  let queue=[],running=null;
  function prefetch(onEach){
    queue=groups.map((_,g)=>g).filter(g=>!loaded(g));
    running??=(async()=>{
      let failed=null;
      const next=async()=>{while(queue.length){const g=queue.shift();try{await load(g);}catch(error){failed=error;}onEach?.(g);}};
      await Promise.all([next(),next()]); // two collections at a time: sooner done, and the one a child picks still comes next
      running=null;if(failed)throw failed;
    })();
    return running;
  }
  const hurry=g=>{if(!loaded(g)){queue=queue.filter(x=>x!==g);return load(g);}return Promise.resolve();};
  App.KidsWorld={groups,install,padIndex,ready,loaded,load,needed,prefetch,hurry};
})();
