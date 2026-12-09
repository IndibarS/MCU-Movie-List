const {readFileSync,existsSync}=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const dagre=require('./dist/dagre.min.js'),js=readFileSync('dist/atlas.js','utf8'),md=readFileSync('dist/list.md','utf8');
const model=vm.runInNewContext(js.slice(js.indexOf('function parse('),js.indexOf('const fallColor'))+'parse(md)',{md});
assert.equal(model.nodes.size,111);assert.equal(model.edges.length,156);
const assets=JSON.parse(readFileSync('dist/posters.json','utf8'));const phases=[...model.nodes.values()].filter(n=>n.phase&&!n.upcoming);
assert.equal(phases.length,38);
for(const [id,p] of Object.entries(assets)) {assert(model.nodes.has(id),id);assert(existsSync('dist/'+p.image),id);assert(/^#[a-f\d]{6}$/i.test(p.accent),id);}
const g=new dagre.graphlib.Graph({multigraph:true}).setGraph({rankdir:'LR'}).setDefaultEdgeLabel(()=>({}));model.nodes.forEach(n=>g.setNode(n.id,{width:138,height:219}));model.edges.forEach((e,i)=>g.setEdge(e.from,e.to,{},String(i)));dagre.layout(g);assert(g.edges().every(e=>g.edge(e).points.length>=2));
console.log({nodes:model.nodes.size,edges:model.edges.length,posters:Object.keys(assets).length,mcuFilmPosters:phases.filter(n=>assets[n.id]).length});
const movies=[...model.nodes.values()].filter(n=>n.isMovie), movieIds=new Set(movies.map(n=>n.id)), movieEdges=model.edges.filter(e=>movieIds.has(e.from)&&movieIds.has(e.to));
assert(phases.every(n=>n.isMovie));assert(!movieIds.has('WandaVision_2021'));assert(!movieIds.has('Punisher_One_Last_Kill_2026'));assert(movieIds.has('XMen_2000'));assert(movieIds.has('Spider_Man_Brand_New_Day_2026'));
const html=readFileSync('dist/index.html','utf8'),css=readFileSync('dist/style.css','utf8');assert(!/id="(?:filter|gridbtn|mapbtn|grid)"/.test(html));assert(!/\.node\.dim/.test(css));assert(!/setAttribute\('opacity'/.test(js));
console.log({movieCards:movies.length,movieConnections:movieEdges.length});

assert(/id="findmovie"/.test(html));assert(/center\(n\.id,true\)/.test(js));

const router=require('./dist/circuit.js');
const posterSizer=vm.runInNewContext(js.slice(js.indexOf('function normalizedPosterSizes('),js.indexOf('function card('))+'normalizedPosterSizes');
const posterSizes=posterSizer([...model.nodes.values()],assets);
const start=performance.now(), board=router.layoutGraph(dagre,[...model.nodes.values()],model.edges,posterSizes);
assert.equal(board.routes.filter(Boolean).length,model.edges.length);
function checkClear(board){
 for(const points of board.routes){
  assert(points?.length>=2);
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i];assert(a.x===b.x||a.y===b.y);
   const minX=Math.min(a.x,b.x),maxX=Math.max(a.x,b.x),minY=Math.min(a.y,b.y),maxY=Math.max(a.y,b.y);
   for(const n of board.cards.values()){
    assert(!(minX<n.x+n.width/2&&maxX>n.x-n.width/2&&minY<n.y+n.height/2&&maxY>n.y-n.height/2),'Wire overlaps '+n.id);
   }
  }
 }
}
checkClear(board);
const mock=[['source',{x:144,y:240,width:138,height:219}],['blocked',{x:444,y:240,width:138,height:219}],['target',{x:744,y:240,width:138,height:219}]];
const detour=router.routeGraph(new Map(mock),[{from:'source',to:'target'}]);
checkClear(detour);assert(detour.routes[0].length>=4);
console.log({routes:board.routes.length,cardIntersections:0,elapsedMs:Math.round(performance.now()-start)});

const onward = new Map();
for(const e of model.edges){if(!onward.has(e.from))onward.set(e.from,[]);onward.get(e.from).push(e);}
const canReachWithout=(src,dst,skip)=>{
 const todo=[src],seen=new Set();
 while(todo.length){const n=todo.pop();if(seen.has(n))continue;seen.add(n);for(const e of onward.get(n)||[]){if(e===skip)continue;if(e.to===dst)return true;todo.push(e.to);}}
 return false;
};
assert.equal(model.trails.length,35);
for(const t of model.trails){assert(t.ids.slice(1).every((id,i)=>canReachWithout(t.ids[i],id,null)),t.name);}
for(const e of model.edges){
 assert(!canReachWithout(e.to,e.from,null),'Callback cycle '+e.from);
}
const spider=['Spider_Man_Homecoming_2017','Avengers_Infinity_War_2018','Avengers_Endgame_2019','Spider_Man_Far_From_Home_2019','Spider_Man_No_Way_Home_2021','Spider_Man_Brand_New_Day_2026'];
assert(spider.slice(1).every((id,i)=>canReachWithout(spider[i],id,null)));
assert((onward.get('Spider_Man_Homecoming_2017')||[]).some(e=>e.to==='Morbius_2022'),'Nonredundant Vulture branch was lost');
console.log('Verified character-specific steps, chronological wires, and distinct Spider-Man branches.');
for(const id of ['WandaVision_2021','Defenders_2017','Agent_Carter_2015','What_If_Season_3_2024','Friendly_Neighborhood_Spider_Man_2025','Marvel_Zombies_2025','Wonder_Man_2026','VisionQuest_2026'])assert(model.nodes.has(id)&&!model.nodes.get(id).isMovie,id);
const callbackYear=new Map([['Captain_America_The_Winter_Soldier_2014:Agents_of_SHIELD_2013',2014],['Cloak_and_Dagger_2018:Runaways_2017',2019]]);
for(const e of model.edges){
 const original=model.nodes.get(e.from),later=model.nodes.get(e.to);
 // Groot's First Steps was released later but takes place before Vol. 2.
 // Later I Am Groot shorts also predate Infinity War in-world.
 if(e.from==='I_Am_Groot_2022'&&e.to==='Avengers_Infinity_War_2018')continue;
 if(e.from==='I_Am_Groot_First_Steps_2022'&&e.to==='Guardians_of_the_Galaxy_Vol2_2017')continue;
 assert(Number(original.year.slice(0,4))<=(callbackYear.get(e.from+':'+e.to)??Number(later.year.slice(0,4))),'Reversed callback: '+e.from+' → '+e.to);
}
const vision=['Avengers_Age_of_Ultron_2015','Captain_America_Civil_War_2016','Avengers_Infinity_War_2018','Avengers_Endgame_2019','WandaVision_2021','VisionQuest_2026'];
assert(!model.edges.some(e=>e.from===vision[0]&&e.to===vision.at(-1)),'VisionQuest shortcut reappeared');
assert(vision.slice(1).every((id,i)=>canReachWithout(vision[i],id,null)),'Vision’s intermediate titles are no longer reachable in order');

const prune=vm.runInNewContext(js.slice(js.indexOf('function parse('),js.indexOf('const fallColor'))+'removeShortcutWires');
const edge=(from,to)=>({from,to});
const diamond=[edge('a','b'),edge('a','c'),edge('b','d'),edge('c','d')];
const shortcut=edge('a','d');
const phase=[{name:'Peter',ids:['a','b','d']},{name:'Peter',ids:['a','d']},{name:'Matt',ids:['a','c','d']}];
const kept=prune([...diamond,shortcut,edge('a','b')],phase);
const mixed=prune([...diamond,shortcut],[{name:'Matt',ids:['a','b','d']},{name:'Peter',ids:['a','d']}]);
assert(mixed.includes(shortcut),'A different character removed Peter’s route');
const parallel=prune([...diamond,shortcut],[...phase,{name:'Different event',kind:'event',ids:['a','d']}]);
assert(parallel.includes(shortcut),'The shared wire was removed despite a distinct event');
assert.equal(kept.length,4);
assert(diamond.every(e=>kept.includes(e)),'A real fork or join was lost');
assert.throws(()=>prune([...diamond,edge('d','a')]),/directed cycle/);
// The source graph must already be clean, not only the rendered graph.
const raw=md.split('\`\`\`mermaid')[1].split('\`\`\`')[0];
assert.equal(raw.split('\n').filter(l=>/-->|-\.->|\.->/.test(l)).length,model.edges.length);

const groot=['Guardians_of_the_Galaxy_2014','I_Am_Groot_First_Steps_2022','Guardians_of_the_Galaxy_Vol2_2017','I_Am_Groot_2022'];
assert(groot.slice(1).every((id,i)=>(onward.get(groot[i])||[]).some(e=>e.to===id)));

assert.equal(model.events.length,27);
const checkHops=t=>t.ids.slice(1).every((id,i)=>(onward.get(t.ids[i])||[]).some(e=>e.to===id));
assert([...model.trails,...model.events].every(checkHops),'An audited trail was detoured');
const sequels=onward.get('Spider_Man_No_Way_Home_2021');
assert(sequels.some(e=>e.to==='Spider_Man_Brand_New_Day_2026'));
assert(sequels.some(e=>e.to==='She_Hulk_2022'));

const whatIf='What_If_2021';
const zombieTrack=model.events.find(t=>t.name==='Thanos’s invasion (zombie timeline)');
assert.equal(zombieTrack.ids.join(':'),'Avengers_Infinity_War_2018:What_If_2021');
assert(onward.get('Avengers_Infinity_War_2018').some(e=>e.to===whatIf),'Alternate-world Thanos wire is missing');
assert(!model.edges.some(e=>e.to===whatIf&&['Avengers_Age_of_Ultron_2015','Avengers_Endgame_2019'].includes(e.from)),'Wrong anchor for What If');

assert.equal(model.trails.length,35);
const hasWire=(from,to)=>(onward.get(from)||[]).some(e=>e.to===to);
assert(hasWire('Loki_2021','Loki_Season_2_2023'));
assert(hasWire('Avengers_2012','Agents_of_SHIELD_2013'));
assert(hasWire('Incredible_Hulk_2008','Captain_America_Brave_New_World_2025'));
assert(hasWire('Ant_Man_and_the_Wasp_2018',whatIf));
assert(hasWire('Spider_Man_3_2007','Spider_Man_No_Way_Home_2021'));
assert(hasWire('Spider_Man_2_2004','Spider_Man_No_Way_Home_2021'));
assert(hasWire('Amazing_Spider_Man_2012','Spider_Man_No_Way_Home_2021'));
assert(!model.edges.some(e=>e.from==='Spider_Man_2002'&&e.to==='Spider_Man_No_Way_Home_2021'));
const raimi=model.trails.find(t=>t.name==='Peter Parker / Spider-Man (Raimi)');
assert.equal(raimi.ids.join(':'),'Spider_Man_2002:Spider_Man_2_2004:Spider_Man_3_2007:Spider_Man_No_Way_Home_2021');

const guardians=model.trails.find(t=>t.name==='Guardians of the Galaxy (team)');
assert.equal(guardians.ids.join(':'),'Guardians_of_the_Galaxy_2014:Guardians_of_the_Galaxy_Vol2_2017:Avengers_Infinity_War_2018:Avengers_Endgame_2019:Thor_Love_and_Thunder_2022:Guardians_Holiday_Special_2022:Guardians_of_the_Galaxy_Vol3_2023');
const variant=model.trails.find(t=>t.name==='Gamora (2014 variant)');
assert.equal(variant.ids.join(':'),'Avengers_Endgame_2019:Guardians_of_the_Galaxy_Vol3_2023');
assert.deepEqual([...model.trails.find(t=>t.name==="Groot (from Baby Groot)").ids],[...groot,"Avengers_Infinity_War_2018","Avengers_Endgame_2019"]);
assert(model.events.some(t=>t.name==='Morag Time Heist'&&checkHops(t)));
assert(!model.edges.some(e=>e.from==='Guardians_of_the_Galaxy_Vol2_2017'&&e.to==='Avengers_Endgame_2019'));

const rocket=model.trails.find(t=>t.name==='Rocket');
assert.equal(rocket.ids.join(':'),'Guardians_of_the_Galaxy_2014:Guardians_of_the_Galaxy_Vol2_2017:I_Am_Groot_2022:Avengers_Infinity_War_2018:Avengers_Endgame_2019');
assert(hasWire('I_Am_Groot_2022','Avengers_Infinity_War_2018'));
assert(!model.edges.some(e=>e.from==='I_Am_Groot_2022'&&e.to==='Avengers_Endgame_2019'));

const endgame='Avengers_Endgame_2019', quantumania='Ant_Man_and_the_Wasp_Quantumania_2023';
assert(hasWire(endgame,quantumania));
assert(!model.edges.some(e=>[endgame,quantumania].includes(e.from)&&e.to.startsWith('What_If_')||e.from.startsWith('What_If_')&&[endgame,quantumania].includes(e.to)));
assert(!raw.includes('.->'),'All callback wires in the source must be solid');
assert(!js.includes('stroke-dasharray'),'The Atlas must render all callback wires solid');

const zombieSpinoff=model.events.find(t=>t.name==='Marvel Zombies spin-off');
assert.equal(zombieSpinoff.ids.join(':'),'What_If_2021:Marvel_Zombies_2025');
assert(model.nodes.has('Marvel_Zombies_2025'));
assert(onward.get(whatIf).some(e=>e.to==='Marvel_Zombies_2025'&&/separate spin-off/i.test(e.label)));

const kamala=model.trails.find(t=>t.name==='Kamala Khan (character background)');
assert.equal(kamala.ids.join(':'),'Ms_Marvel_2022:Marvel_Zombies_2025');
assert(onward.get('Ms_Marvel_2022').some(e=>e.to==='Marvel_Zombies_2025'&&/^Character background:/.test(e.label)));
assert(hasWire('Ms_Marvel_2022','The_Marvels_2023'));

const [into,across,beyond]=['Spider_Man_Into_the_Spider_Verse_2018','Spider_Man_Across_the_Spider_Verse_2023','Spider_Man_Beyond_the_Spider_Verse_2027'];
assert([into,across,beyond].every(id=>assets[id]&&model.nodes.get(id).isMovie));
assert(model.nodes.get(beyond).upcoming);
assert(hasWire(into,across)&&hasWire(across,beyond)&&!hasWire(into,beyond));
assert(hasWire('Spider_Man_No_Way_Home_2021',across));
for(const from of ['Spider_Man_2002','Amazing_Spider_Man_2012']) {
 assert(onward.get(from).some(e=>e.to===across&&/^Archival callback:/.test(e.label)));
}

assert(hasWire('Spider_Man_Homecoming_2017',across));
assert(hasWire('Venom_Let_There_Be_Carnage_2021',across));
assert(!hasWire('Venom_2018',across),'Mrs. Chen’s earlier film must not bypass the sequel');
assert(!hasWire(across,'Spider_Man_No_Way_Home_2021'));
assert(/Watch for context → later callback/.test(html));


assert.equal(posterSizes.size,model.nodes.size);
const posterAreas=[];
for(const [id,size] of posterSizes){
 const p=assets[id],actualRatio=p.width/p.height;
 assert.equal(board.cards.get(id).width,size.width);
 assert.equal(board.cards.get(id).height,size.height);
 assert(Math.abs(size.width/size.height-actualRatio)<1e-10,id+' is stretched');
 posterAreas.push(size.width*size.height);
}
assert(Math.max(...posterAreas)-Math.min(...posterAreas)<1e-8);
assert(/\.art img\{[^}]*object-fit:contain/.test(css));
console.log({equalAreaPosters:posterSizes.size,areaPerPoster:Math.round(posterAreas[0])});

assert(css.includes('.node:has(img) .caption{display:none}'));
for(const [i,e] of model.edges.entries()){
 const pts=board.routes[i];
 for(const [p,id] of [[pts[0],e.from],[pts.at(-1),e.to]]){
  const card=board.cards.get(id);
  assert(Math.abs(Math.abs(p.x-card.x)-card.width/2)<1e-8);
  assert(Math.abs(p.y-card.y)<=card.height/2);
 }
}

const posterClip=css.match(/\.node\{([^}]*)\}/)?.[1];
const posterBorder=css.match(/\.node::after\{([^}]*)\}/)?.[1];
assert(posterClip?.includes('overflow:hidden')&&posterClip.includes('border-radius:5px'));
assert(posterBorder?.includes('inset:0')&&posterBorder.includes('border-radius:inherit'));

assert(/#world\{[^}]*--trace-width:2\.3px/.test(css));
assert(/\.circuit-wire\{[^}]*stroke-width:var\(--trace-width\)/.test(css));
assert(posterBorder.includes('box-shadow:inset 0 0 0 var(--trace-width) var(--ink)'));
assert(!/color-mix|opacity|filter/.test(posterBorder));
assert(!/opacity|filter/.test(css.match(/\.circuit-wire\{([^}]*)\}/)[1]));
