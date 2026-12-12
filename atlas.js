'use strict';
const $=id=>document.getElementById(id), svgNS='http://www.w3.org/2000/svg';
// The chip bottom sits 16 board pixels above the season frame’s bottom edge.
const EPISODE_DOCK_INSET=16;
const palette=['#ff687d','#7cc8ed','#ffb16c','#67d6bb','#c69df6','#f1ca62'];
let model, posters={}, visible=[], drawn=[], active=null, dims={w:1,h:1}, view={k:1,x:0,y:0}, positions=new Map(), moved=false;
function readAtlas(data){
 if(data?.schemaVersion!==1||!Array.isArray(data.titles)||!Array.isArray(data.connections))throw Error('Invalid Atlas data');
 const {titles}=data,connections=[...data.connections];
 const nodes=new Map(), frames=new Map(), seriesById=new Map();
 function add(node){
  if(!node?.id||nodes.has(node.id))throw Error('Duplicate or missing Atlas node ID');
  nodes.set(node.id,node);
 }
 for(const series of titles){
  if(!series.seasons?.length){add(series);continue}
  seriesById.set(series.id,series);
  series.firstEpisode=null;series.frameIds=[];
   for(const {number,poster,posterSize,episodes} of series.seasons){
   const id=series.id+'_S'+String(number).padStart(2,'0');
   if(frames.has(id)||!Array.isArray(episodes))throw Error('Invalid Atlas season');
   const frame={id,series,number,poster,posterSize,episodes:[]};
   frames.set(id,frame);series.frameIds.push(id);
   for(const [i,{title,year,episodeNumber}] of episodes.entries()){
    const key='S'+number+'E'+String(episodeNumber??i+1).padStart(2,'0');
    const episode={id:series.id+'_'+key,title,year,episode:key,seriesId:series.id,seriesTitle:series.title,frameId:id,index:i,offset:24+48*i-24*episodes.length};
    add(episode);frame.episodes.push(episode);
    series.firstEpisode??=episode.id;
   }
  }
 }
 if(!nodes.size||!connections.length||connections.some(e=>!nodes.has(e.from)||!nodes.has(e.to)||typeof e.label!=='string'))throw Error('Invalid Atlas graph');
 const outgoing=new Map([...nodes.keys()].map(id=>[id,new Set()]));
 const indegree=new Map([...nodes.keys()].map(id=>[id,0]));
 for(const {from,to} of connections){
  if(outgoing.get(from).has(to))throw Error('Duplicate Atlas connection');
  outgoing.get(from).add(to);
  indegree.set(to,indegree.get(to)+1);
 }
 for(const s of seriesById.values()){
  for(let i=1;i<s.frameIds.length;i++){
   const from=frames.get(s.frameIds[i-1]).episodes.at(-1),to=frames.get(s.frameIds[i]).episodes[0];
   if(!from||!to||outgoing.get(from.id).has(to.id))continue;
   connections.push({from:from.id,to:to.id,label:'Continue with the next season.'});
   outgoing.get(from.id).add(to.id);indegree.set(to.id,indegree.get(to.id)+1);
  }
 }
 const ready=[...nodes.keys()].filter(id=>indegree.get(id)===0);
 for(let i=0;i<ready.length;i++){
  for(const next of outgoing.get(ready[i])){
   indegree.set(next,indegree.get(next)-1);
   if(indegree.get(next)===0)ready.push(next);
  }
 }
 if(ready.length!==nodes.size)throw Error('Atlas connections contain a cycle');
 return {nodes,edges:connections,frames,seriesById,titleCount:titles.length};
}
const fallColor=n=>palette[n.phase ? (n.phase-1)%6 : [...n.id].reduce((a,c)=>a+c.charCodeAt(0),0)%6];
const color=n=>posters[n.seriesId??n.id]?.accent||fallColor(model.seriesById.get(n.seriesId)??n);
const displayTitle=n=>n.episode?n.episode+' · '+n.title:n.title;
const specials=new Set(['Werewolf_by_Night_2022','Guardians_Holiday_Special_2022','Punisher_One_Last_Kill_2026','All_Hail_The_King_2014']);
const meta=n=>[n.year,n.upcoming?'Upcoming':n.phase?'Phase '+n.phase:n.isMovie?'':specials.has(n.id)?'Special':'Series'].filter(Boolean).join(' · ');
// Apply only the latest camera state once per display frame.
const world=$('world'),lineLayer=$('lines');
let viewFrame=null,overviewLayer=null,lastTraceZoom=null;
function transform(){
 if(viewFrame!==null)return;
 viewFrame=requestAnimationFrame(()=>{
  viewFrame=null;
  world.style.transform='translate('+view.x+'px,'+view.y+'px) scale('+view.k+')';
  if(view.k!==lastTraceZoom){
   lastTraceZoom=view.k;
   // A one-CSS-pixel floor, independent of which poster tiles are ready.
   lineLayer.style.setProperty('--wire-min',`${1/view.k}px`);
  }
  overviewLayer?.update(view);
 });
}
function fit(){
 const el=$('map');if(!el.clientWidth)return;view.k=Math.min(1.1,Math.max(.035,Math.min((el.clientWidth-30)/dims.w,(el.clientHeight-30)/dims.h)));
 view.x=(el.clientWidth-dims.w*view.k)/2;view.y=(el.clientHeight-dims.h*view.k)/2;transform();
}
function center(id,searchZoom=false){
 const p=positions.get(episodeTarget(id)),el=$('map');if(!p||!el.clientWidth)return;
 view.k=searchZoom?Math.min(1.45,el.clientWidth/224,el.clientHeight/264):(el.clientWidth>720?.81:.69);view.x=el.clientWidth/2-p.x*view.k;view.y=el.clientHeight/2-p.y*view.k;transform();
}
function zoom(f,x=$('map').clientWidth/2,y=$('map').clientHeight/2){
 const next=Math.min(2.5,Math.max(.035,view.k*f));if(next===view.k)return;view.x=x-(x-view.x)*next/view.k;view.y=y-(y-view.y)*next/view.k;view.k=next;transform();
}
const around=id=>model.edges.filter(e=>e.from===id||e.to===id);
const episodeTarget=id=>model.seriesById.get(id)?.firstEpisode??id;
// Movies and seasons share the same visible artwork area at their native ratios.
function normalizedPosterSize(asset){
 const ratio=asset?.width/asset?.height,area=12000;
 return Number.isFinite(ratio)&&ratio>0?{width:Math.sqrt(area*ratio),height:Math.sqrt(area/ratio)}:null;
}
function normalizedPosterSizes(nodes,assets){
 const sizes=new Map();
 for(const n of nodes){
  const asset=assets[n.id],size=asset?.image&&normalizedPosterSize(asset);
  if(size)sizes.set(n.id,size);
 }
 return sizes;
}
function card(n){
 const b=document.createElement('button');b.className='node';b.type='button';b.dataset.id=n.id;b.style.setProperty('--ink',color(n));b.setAttribute('aria-label',n.title+', '+meta(n));b.title=n.title;
 const art=document.createElement('span');art.className='art';const mon=document.createElement('span');mon.className='monogram';mon.textContent=n.title.split(/\s+/).slice(0,3).map(w=>w[0]).join('');mon.setAttribute('aria-hidden','true');art.append(mon);
 if(posters[n.id]?.image){
  const img=document.createElement('img');
  img.draggable=false;img.referrerPolicy='no-referrer';img.src=posters[n.id].image;img.alt='';img.loading='lazy';img.decoding='async';img.onerror=()=>img.remove();art.append(img)
 }
 const label=document.createElement('span'),m=document.createElement('small');label.className='caption';m.textContent=meta(n);label.append(m,document.createTextNode(n.title));b.append(art,label);
 b.addEventListener('click',e=>{if(!moved||e.detail===0){if(active===n.id)dismissDetail();else select(n.id,false)}});return b;
}
// Make a small reusable texture per poster, then bake each frame at its own aspect ratio.
// No pixel readback is needed, so regular cross-origin image URLs still work.
const posterThumbnails=new Map(),backdropQueue=[];
let bakingScheduled=false;
function scheduleBackdrops(){
 if(bakingScheduled||!backdropQueue.length)return;
 bakingScheduled=true;
 if(typeof requestIdleCallback==='function')requestIdleCallback(bakeBackdrops,{timeout:350});
 else setTimeout(bakeBackdrops,16);
}
function bakeBackdrops(deadline){
 bakingScheduled=false;
 for(let i=0;i<4&&backdropQueue.length&&(!i||!deadline||deadline.timeRemaining()>3);i++){
  const {art,canvas,frame}=backdropQueue.shift(),key=art.currentSrc||art.src;
  if(!canvas.isConnected||!art.naturalWidth||!art.naturalHeight)continue;
  let small=posterThumbnails.get(key);
  if(!small){
   small=document.createElement('canvas');
   const scale=64/Math.max(art.naturalWidth,art.naturalHeight);
   small.width=Math.max(1,Math.round(art.naturalWidth*scale));
   small.height=Math.max(1,Math.round(art.naturalHeight*scale));
   const thumb=small.getContext('2d');
   if(!thumb)continue;
   thumb.imageSmoothingQuality='high';
   thumb.drawImage(art,0,0,small.width,small.height);
   posterThumbnails.set(key,small);
  }
  const layout=positions.get(frame.id);
  const scale=Math.min(1/2,240/layout.width,112/layout.height);
  canvas.width=Math.max(1,Math.round(layout.width*scale));
  canvas.height=Math.max(1,Math.round(layout.height*scale));
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)continue;
  const w=canvas.width,h=canvas.height,overscan=6;
  const fill=Math.max((w+2*overscan)/small.width,(h+2*overscan)/small.height);
  const sw=small.width*fill,sh=small.height*fill;
  ctx.imageSmoothingQuality='high';
  ctx.filter='blur(1.6px)';
  ctx.drawImage(small,(w-sw)/2,(h-sh)*.38,sw,sh);
  ctx.filter='none';
  const shade=ctx.createLinearGradient(0,0,w,0);
  shade.addColorStop(0,'#100d1768');
  shade.addColorStop(.52,'#100d17bd');
  shade.addColorStop(1,'#100d17dd');
  ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
  canvas.dataset.baked='true';
 }
 scheduleBackdrops();
}
function queueBackdrop(art,canvas,frame){
 const enqueue=()=>{
  backdropQueue.push({art,canvas,frame});scheduleBackdrops();
 };
 if(art.complete&&art.naturalWidth)enqueue();
 else art.addEventListener('load',enqueue,{once:true});
}
function seasonCard(frame,portDocks){
 const {series,number,episodes}=frame, card=make('section',null,'season-frame'),poster=frame.poster??posters[series.id]?.image;
 card.style.setProperty('--ink',color(series));
 card.style.setProperty('--poster-w',frame.art.width+'px');
 card.style.setProperty('--poster-h',frame.art.height+'px');
 const name=series.title.replace(/\s+Seasons? \d+.*$/,'');
 card.setAttribute('aria-label',name+' · Season '+number);
 // Punch a small opening in the decorative outline under each wired chip.
 const width=positions.get(frame.id).width,stops=['var(--ink) 0px'];
 for(const episode of episodes){
  const offsets=portDocks.get(episode.id);
  if(!offsets?.length)continue;
  const left=width/2+Math.min(...offsets)-7,right=width/2+Math.max(...offsets)+7;
  stops.push('var(--ink) '+left+'px','transparent '+left+'px','transparent '+right+'px','var(--ink) '+right+'px');
 }
 if(stops.length>1)card.style.setProperty('--dock-line','linear-gradient(to right,'+stops.join(',')+',var(--ink) 100%)');
 if(poster){
  const aside=make('canvas',null,'season-backdrop');aside.setAttribute('aria-hidden','true');
  const art=make('img',null,'season-art');art.alt='';art.decoding='async';art.draggable=false;art.referrerPolicy='no-referrer';
  art.onerror=()=>{art.remove();aside.remove()};art.src=poster;
  card.append(aside,art);queueBackdrop(art,aside,frame);
 }
 const heading=make('header',null,'season-heading');
 heading.append(make('small',name),make('strong','Season '+number));
 const rows=make('div',null,'season-episodes');
 if(!episodes.length)rows.append(make('span','Episode guide not available','episode-guide-empty'));
 for(const n of episodes){
  const b=make('button',null,'episode-row');b.type='button';b.title=displayTitle(n);b.dataset.id=n.id;
  b.setAttribute('aria-label',displayTitle(n));
  if(n.gapBefore)b.style.marginLeft=n.gapBefore+'px';
  b.append(make('span',n.episode.slice(n.episode.indexOf('E')),'episode-code'));
  if(drawn.some(e=>e.from===n.id||e.to===n.id))b.classList.add('has-wire');
  b.addEventListener('click',e=>{if(!moved||e.detail===0){if(active===n.id)dismissDetail();else select(n.id,false)}});
  rows.append(b);
 }
 card.append(heading,rows);return card;
}
function boardData(model,posters){
 const singles=[...model.nodes.values()].filter(n=>!n.episode);
 const sizes=normalizedPosterSizes(singles,posters);
 const frames=[...model.frames.values()], embedded=new Map();
 // If a film bridges consecutive episodes, reserve its own slot under their gap.
 const incoming=new Map(),outgoing=new Map();
 for(const e of model.edges){
  if(!incoming.has(e.to))incoming.set(e.to,[]);
  if(!outgoing.has(e.from))outgoing.set(e.from,[]);
  incoming.get(e.to).push(e.from);outgoing.get(e.from).push(e.to);
 }
 const candidates=new Map();
 for(const film of singles.filter(n=>n.isMovie)){
  for(const a of incoming.get(film.id)??[])for(const b of outgoing.get(film.id)??[]){
   const lo=model.nodes.get(a),hi=model.nodes.get(b);
   if(!lo.frameId||lo.frameId!==hi.frameId||hi.index!==lo.index+1||(outgoing.get(a)??[]).includes(b))continue;
   if(!candidates.has(lo.frameId))candidates.set(lo.frameId,[]);
   candidates.get(lo.frameId).push({film,lo,hi});
  }
 }
 for(const f of frames){
  f.art=normalizedPosterSize(f.poster?f.posterSize:posters[f.series.id])??normalizedPosterSize({width:2,height:3});
  f.width=Math.max(288,24+48*f.episodes.length,Math.ceil((f.art.width+148)/12)*12);
  f.height=12*Math.ceil((Math.max(110,f.art.height+20)+54)/12);
  const options=candidates.get(f.id)??[], choice=options.length===1?options[0]:null;
  if(choice&&!embedded.has(choice.film.id)){
   const movieSize=sizes.get(choice.film.id)??{width:90,height:135};
   const gap=48*Math.ceil(Math.max(144,movieSize.width+62)/48);
   const width=f.width+gap;
   for(const n of f.episodes){
    n.gapBefore=n===choice.hi?gap:0;
    n.offset=24+48*n.index-(48*f.episodes.length+gap)/2+(n.index>=choice.hi.index?gap:0);
   }
   const extra=Math.ceil((movieSize.height+84)/24)*24;
   embedded.set(choice.film.id,{frame:f,offset:(choice.lo.offset+choice.hi.offset)/2,extra,movieSize});
   sizes.set(f.id,{width,height:f.height+extra});
  }else sizes.set(f.id,{width:f.width,height:f.height});
 }
 const tiles=singles.concat(frames), wires=[];
 for(const e of model.edges){
  const from=model.nodes.get(e.from),to=model.nodes.get(e.to),a=from.frameId??from.id,b=to.frameId??to.id;
  if(a!==b)wires.push({edge:e,from:a,to:b,fromPort:from.episode?{axis:'bottom',offset:from.offset}:null,toPort:to.episode?{axis:'bottom',offset:to.offset}:null});
 }
 // Fan incoming and outgoing wires into separate contacts on the same chip.
 const contacts=new Map(),portDocks=new Map();
 function register(id,port,incoming){
  if(!port)return;
  if(!contacts.has(id))contacts.set(id,{incoming:[],outgoing:[]});
  contacts.get(id)[incoming?'incoming':'outgoing'].push(port);
 }
 for(const wire of wires){
  register(wire.edge.from,wire.fromPort,false);register(wire.edge.to,wire.toPort,true);
 }
 for(const [id,{incoming,outgoing}] of contacts){
  const group=[...incoming,...outgoing],count=group.length;
  if(count>1)group.forEach((port,i)=>port.offset+=12*(Math.round(2*i/(count-1))-1));
  portDocks.set(id,group.map(p=>p.offset));
 }
 const rankTiles=tiles.filter(n=>!embedded.has(n.id));
 const rankEdges=wires.map(w=>({from:embedded.get(w.from)?.frame.id??w.from,to:embedded.get(w.to)?.frame.id??w.to})).filter(e=>e.from!==e.to);
 const place=locations=>{
  for(const [id,{frame,offset,extra,movieSize}] of embedded){
   const p=locations.get(frame.id);
   p.height=frame.height;p.y-=extra/2;
   locations.set(id,{x:p.x+offset,y:p.y+p.height/2+60+movieSize.height/2,...movieSize,layoutGroup:frame.id});
  }
 };
 return {tiles,sizes,wires,rankTiles,rankEdges,place,portDocks};
}
function render(){
 visible=[...new Map([...model.seriesById,...model.nodes]).values()];
 const {tiles,sizes,wires,rankTiles,rankEdges,place,portDocks}=boardData(model,posters);
 drawn=wires.map(w=>w.edge);
 $('empty').hidden=!!tiles.length;
 $('titles').textContent=model.titleCount;$('links').textContent=drawn.length;
 const board=CircuitRoutes.layoutGraph(dagre,rankTiles,wires,sizes,{rankEdges,place});
 dims={w:board.width,h:board.height};positions=board.cards;
 const canvas=$('lines');canvas.setAttribute('width',dims.w);canvas.setAttribute('height',dims.h);
 const layer=$('nodes');canvas.replaceChildren();layer.replaceChildren();
 const paths=document.createDocumentFragment(),pads=document.createDocumentFragment();
 for(const frame of model.frames.values()){
  const p=positions.get(frame.id);
  for(const n of frame.episodes)positions.set(n.id,{x:p.x+n.offset,y:p.y+p.height/2-34});
  if(frame.id===frame.series.frameIds[0]){
   positions.set(frame.series.id,positions.get(frame.series.firstEpisode));
  }
 }
 wires.forEach(({edge:e,fromPort,toPort},i)=>{
  const route=board.routes[i];if(!route||route.length<2)return;
  const pts=route.map(p=>({...p})),start=pts[0],next=pts[1],tip=pts.at(-1),prev=pts.at(-2);
  // Pass through the open frame border and meet the actual episode button.
  if(fromPort)start.y-=EPISODE_DOCK_INSET;
  if(toPort)tip.y-=EPISODE_DOCK_INSET;
  const d=Math.hypot(tip.x-prev.x,tip.y-prev.y);
  if(!d)return;
  const x=(tip.x-prev.x)/d,y=(tip.y-prev.y)/d,l=Math.min(9,d);
  const bx=tip.x-l*x,by=tip.y-l*y;
  const shaft=pts.slice(0,-1).concat({x:bx+.15*x,y:by+.15*y});
  const path=shaft.map((p,j)=>(j?'L':'M')+p.x+' '+p.y).join(' ');
  const ink=color(model.nodes.get(e.from)),wire=document.createElementNS(svgNS,'path');
  wire.setAttribute('d',path);wire.setAttribute('class','circuit-wire');wire.setAttribute('stroke',ink);
  wire.dataset.from=e.from;wire.dataset.to=e.to;paths.append(wire);
  const size=7,sd=Math.hypot(next.x-start.x,next.y-start.y)||1;
  const sx=start.x+(next.x-start.x)/sd*size/2,sy=start.y+(next.y-start.y)/sd*size/2;
  const pad=document.createElementNS(svgNS,'rect');
  pad.setAttribute('class','circuit-start');pad.setAttribute('x',sx-size/2);pad.setAttribute('y',sy-size/2);
  pad.setAttribute('width',size);pad.setAttribute('height',size);pad.setAttribute('fill',ink);pads.append(pad);
  const arrow=document.createElementNS(svgNS,'polygon');arrow.setAttribute('class','circuit-arrow');
  arrow.dataset.from=e.from;arrow.dataset.to=e.to;
  arrow.setAttribute('points',tip.x+','+tip.y+' '+(bx+4.5*y)+','+(by-4.5*x)+' '+(bx-4.5*y)+','+(by+4.5*x));
  arrow.setAttribute('fill',ink);pads.append(arrow);
 });
 canvas.append(paths,pads);
   for(const n of tiles){const p=positions.get(n.id),b=n.episodes?seasonCard(n,portDocks):card(n);b.style.left=p.x-p.width/2+'px';b.style.top=p.y-p.height/2+'px';b.style.width=p.width+'px';b.style.height=p.height+'px';layer.append(b)}
 overviewLayer=globalThis.AtlasOverview?.create({world,nodes:layer,width:dims.w,height:dims.h,onReady:transform});
 fit();
 paint();
}
function paint(){
 for(const b of document.querySelectorAll('.node, .episode-row'))b.classList.toggle('selected',active===b.dataset.id);

}
function make(tag,text,cls){const d=document.createElement(tag);if(text)d.textContent=text;if(cls)d.className=cls;return d}
function dismissDetail(){
 if(active===null)return;
 $('detail').hidden=true;
 active=null;
 history.replaceState(null,'',location.pathname+location.search);
 paint();
}
function select(id,move=true){
 id=episodeTarget(id);
 const n=model.nodes.get(id);if(!n)return;active=id;history.replaceState(null,'','#'+encodeURIComponent(id));
 const panel=$('detail');panel.hidden=false;panel.replaceChildren(make('h2',displayTitle(n)));
 const series=model.seriesById.get(n.seriesId)??n;
 if(n.episode)panel.append(make('p',n.seriesTitle+' · '+n.year));
 const actions=make('div',null,'actions');
 const imdb=make('a','Find on IMDb');imdb.href='https://www.imdb.com/find/?s=tt&q='+encodeURIComponent(series.title+' '+series.year.slice(0,4));imdb.target='_blank';imdb.rel='noopener';actions.append(imdb);
 if(n.episode||series.seasons?.length){
  const credit=make('a','Episode data: TVmaze');credit.href='https://www.tvmaze.com/';credit.target='_blank';credit.rel='noopener';actions.append(credit);
 }
 panel.append(actions);
 const edges=around(id).filter(e=>!n.frameId||(model.nodes.get(e.from===id?e.to:e.from).frameId!==n.frameId));panel.append(make('h3','Connections · '+edges.length));const ul=make('ul');
 for(const e of edges){const other=e.from===id?e.to:e.from,li=make('li'),target=model.nodes.get(other),b=make('button',target.episode?target.seriesTitle+' · '+displayTitle(target):target.title);b.onclick=()=>select(other);li.append(b,make('small',e.label));ul.append(li)}
 if(!edges.length)panel.append(make('p',n.episode?'No connections outside this season.':'No connections are listed for this title yet.'));else panel.append(ul);
 if(move)center(id);paint();
}
let points=new Map(),initialDist=0;
const map=$('map');
document.addEventListener('click',e=>{
 const from=selector=>e.composedPath().some(el=>el.matches?.(selector));
 if(active===null||from('#detail, .node, .episode-row, .search-option, .search-go'))return;
 // Releasing a drag must not count as an outside click.
 if(moved&&e.detail!==0&&from('#map')&&!from('.zoom'))return;
 dismissDetail();
});
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||e.defaultPrevented||active===null)return;
 e.preventDefault();
 dismissDetail();
 map.focus({preventScroll:true});
});
const searchDock=$('search-dock'),searchToggle=$('search-toggle'),searchQuery=$('query');
function setSearchOpen(open){
 searchDock.classList.toggle('is-open',open);
 searchToggle.setAttribute('aria-expanded',String(open));
}
searchToggle.onclick=()=>{
 const opening=!searchDock.classList.contains('is-open');
 setSearchOpen(opening);
 if(opening)searchQuery.focus();
};
document.addEventListener('pointermove',e=>{
 if(e.pointerType==='touch'||points.size||e.buttons)return;
 searchDock.classList.toggle('near-top',e.clientY<=48);
});
document.documentElement.addEventListener('pointerleave',()=>searchDock.classList.remove('near-top'));
// These keys belong to the Atlas whenever its page has keyboard focus.
document.addEventListener('keydown',e=>{
 if(!e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return;
 const find=e.key.toLowerCase()==='f';
 const zoomIn=e.key==='+'||e.key==='='||e.code==='NumpadAdd';
 const zoomOut=e.key==='-'||e.code==='NumpadSubtract';
 if(!find&&!zoomIn&&!zoomOut)return;
 e.preventDefault();
 if(points.size)return;
 if(find){
  if(getComputedStyle(searchToggle).display!=='none')setSearchOpen(true);
  searchQuery.focus({preventScroll:true});
  searchQuery.select();
 }else{
  zoom(zoomIn?1.25:.8);
 }
},true);
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||points.size)return;
 if([...e.key].length!==1||!e.key.trim()||['+','-'].includes(e.key))return;
 const target=e.target;
 if(target?.isContentEditable||target?.closest?.('input, textarea, select, [role="textbox"]'))return;
 e.preventDefault();
 if(getComputedStyle(searchToggle).display!=='none')setSearchOpen(true);
 searchQuery.focus({preventScroll:true});
 // The first key was pressed outside the input, so put it there ourselves.
 searchQuery.value=e.key;
 searchQuery.setSelectionRange(e.key.length,e.key.length);
 searchQuery.dispatchEvent(new Event('input',{bubbles:true}));
});
searchDock.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return;
 e.preventDefault();
 hideMatches();
 setSearchOpen(false);
 searchDock.classList.remove('near-top');
 if(getComputedStyle(searchToggle).display!=='none')searchToggle.focus();
 else map.focus({preventScroll:true});
});
map.addEventListener('dragstart',e=>e.preventDefault());
map.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('.zoom'))return;if(!points.size){moved=false;document.body.classList.add('map-pressed');searchDock.classList.remove('near-top');setSearchOpen(false)}points.set(e.pointerId,[e.clientX,e.clientY]);if(points.size===2){moved=true;const [a,b]=[...points.values()];initialDist=Math.hypot(a[0]-b[0],a[1]-b[1])}},true);
map.addEventListener('pointermove',e=>{
 const old=points.get(e.pointerId);if(!old)return;
 const dx=e.clientX-old[0],dy=e.clientY-old[1];if(!moved&&points.size===1&&Math.hypot(dx,dy)<5)return;
 points.set(e.pointerId,[e.clientX,e.clientY]);moved=true;map.classList.add('drag');if(!map.hasPointerCapture(e.pointerId))map.setPointerCapture(e.pointerId);
 if(points.size===2){const [a,b]=[...points.values()],dist=Math.hypot(a[0]-b[0],a[1]-b[1]),r=map.getBoundingClientRect();if(initialDist>0&&dist>0)zoom(dist/initialDist,(a[0]+b[0])/2-r.left,(a[1]+b[1])/2-r.top);initialDist=dist}
 else{view.x+=dx;view.y+=dy;transform()}
});
// Keep a drag from turning into a click at release. The next press resets it.
function releasePointer(e){
 if(!points.delete(e.pointerId))return;
 if(e.type==='pointercancel')moved=true;
 if(!points.size){map.classList.remove('drag');document.body.classList.remove('map-pressed')}
}
window.addEventListener('pointerup',releasePointer);
window.addEventListener('pointercancel',releasePointer);
window.addEventListener('blur',()=>{
 if(!points.size)return;
 points.clear();moved=true;
 map.classList.remove('drag');document.body.classList.remove('map-pressed');
});
map.addEventListener('wheel',e=>{if(e.target.closest('.zoom'))return;e.preventDefault();const r=map.getBoundingClientRect();zoom(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top)},{passive:false});
map.addEventListener('keydown',e=>{if(e.target!==map)return;const delta={ArrowLeft:[55,0],ArrowRight:[-55,0],ArrowUp:[0,55],ArrowDown:[0,-55]}[e.key];if(delta){e.preventDefault();view.x+=delta[0];view.y+=delta[1];transform()}else if(e.key==='+')zoom(1.25);else if(e.key==='-')zoom(.8)});
$('plus').onclick=()=>zoom(1.25);$('minus').onclick=()=>zoom(.8);$('fit').onclick=fit;

const normalize=s=>s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const searchMenu=$('search-menu'),searchResults=$('search-results'),searchEmpty=$('search-empty'),searchClear=$('search-clear');
let matches=[],highlighted=-1;
function searchRank(n,q){
 const title=normalize(n.title),label=normalize([n.seriesTitle,n.episode,n.title,n.year].filter(Boolean).join(' '));
 if(q===title||q===label)return 0;
 if(title.startsWith(q))return 1;
 if(title.includes(' '+q))return 2;
 if(title.includes(q))return 3;
 if(label.includes(q))return 4;
 if(q.split(' ').every(word=>label.includes(word)))return 5;
 return Infinity;
}
function highlightMatch(next,scroll=false){
 highlighted=next;
 for(const option of searchResults.children)option.setAttribute('aria-selected',String(option.id==='result-'+next));
 if(next<0){searchQuery.removeAttribute('aria-activedescendant');return}
 const option=searchResults.children[next];
 searchQuery.setAttribute('aria-activedescendant',option.id);
 if(scroll)option.scrollIntoView({block:'nearest'});
}
function hideMatches(){
 searchMenu.hidden=true;
 searchQuery.setAttribute('aria-expanded','false');
 highlightMatch(-1);
}
function refreshMatches(){
 const q=normalize(searchQuery.value);
 searchClear.hidden=!searchQuery.value;
 searchResults.replaceChildren();
 if(!q){
  matches=[];hideMatches();$('search-status').textContent='';return;
 }
 matches=visible.map(n=>({n,rank:searchRank(n,q)})).filter(item=>Number.isFinite(item.rank))
  .sort((a,b)=>a.rank-b.rank||a.n.title.localeCompare(b.n.title)||a.n.year.localeCompare(b.n.year))
  .slice(0,6).map(item=>item.n);
 for(const [i,n] of matches.entries()){
  const option=make('li',null,'search-option');
  option.id='result-'+i;option.setAttribute('role','option');
  option.style.setProperty('--ink',color(n));
  option.append(make('span',null,'search-dot'),make('span',displayTitle(n),'search-title'),make('span',n.episode?n.seriesTitle:n.year,'search-year'));
  option.addEventListener('pointerenter',()=>highlightMatch(i));
  option.addEventListener('pointerdown',e=>e.preventDefault());
  option.addEventListener('click',()=>jumpTo(n));
  searchResults.append(option);
 }
 searchMenu.hidden=false;searchEmpty.hidden=matches.length>0;
 searchQuery.setAttribute('aria-expanded',String(matches.length>0));
 highlightMatch(matches.length?0:-1);
 $('search-status').textContent=matches.length===0?'No matching titles.':matches.length+' matching titles.';
}
function jumpTo(n){
 select(n.id,false);
 center(n.id,true);
 searchQuery.value=displayTitle(n);
 searchClear.hidden=false;
 hideMatches();
 setSearchOpen(false);
 searchDock.classList.remove('near-top');
 map.focus({preventScroll:true});
 $('search-status').textContent='Centered on '+n.title+'.';
}
searchQuery.addEventListener('focus',refreshMatches);
searchQuery.addEventListener('input',refreshMatches);
searchQuery.addEventListener('keydown',e=>{
 if(e.isComposing||!['ArrowDown','ArrowUp'].includes(e.key))return;
 if(searchMenu.hidden)refreshMatches();
 if(!matches.length)return;
 e.preventDefault();
 const delta=e.key==='ArrowDown'?1:-1;
 highlightMatch((highlighted+delta+matches.length)%matches.length,true);
});
searchClear.onclick=()=>{
 searchQuery.value='';searchQuery.focus({preventScroll:true});refreshMatches();
};
document.addEventListener('pointerdown',e=>{if(!searchDock.contains(e.target))hideMatches()});
searchDock.addEventListener('focusout',e=>{if(!searchDock.contains(e.relatedTarget))hideMatches()});
$('findmovie').addEventListener('submit',e=>{
 e.preventDefault();
 if(!normalize(searchQuery.value))return;
 if(searchMenu.hidden)refreshMatches();
 if(matches.length)jumpTo(matches[Math.max(0,highlighted)]);
});
(async()=>{
 try{
  const response=await fetch('./atlas.json');
  if(!response.ok)throw Error('Could not load Atlas data');
  const data=await response.json();
  model=readAtlas(data);posters=data.posters??{};
  const target=episodeTarget(location.hash.slice(1));const deepLink=model.nodes.has(target);
  if(deepLink)$('detail').hidden=false;
  render();
  if(document.activeElement===searchQuery)refreshMatches();
  if(deepLink)select(target,true);else center('Spider_Man_Brand_New_Day_2026');
 }catch(e){$('empty').textContent='The atlas could not load. Reload to try again.';$('empty').hidden=false;console.error(e)}
})();
