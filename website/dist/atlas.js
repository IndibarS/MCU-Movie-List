'use strict';
const repo='https://raw.githubusercontent.com/IndibarS/MCU-Movie-List/main/list.md';
const $=id=>document.getElementById(id), svgNS='http://www.w3.org/2000/svg';
const palette=['#ff687d','#7cc8ed','#ffb16c','#67d6bb','#c69df6','#f1ca62'];
let model, posters={}, posterSizes=new Map(), visible=[], drawn=[], active=null, dims={w:1,h:1}, view={k:1,x:0,y:0}, positions=new Map(), moved=false;
function parse(md){
 const match=md.match(/```mermaid\s*([\s\S]*?)```/i);if(!match)throw Error('Missing Mermaid graph');
 let phase=0,isMovie=true;const nodes=new Map(), edges=[];
 for(const row of match[1].split('\n')){
   const l=row.trim(),p=l.match(/^%% MCU Phase (\d+)/);if(p){phase=+p[1];isMovie=true;continue}
   if(l.startsWith('%%')){phase=0;if(/^%% (?:MCU|Marvel) series and specials/i.test(l))isMovie=false;else if(/^%% (?:Tom Hardy|Morbius|Tobey Maguire|Andrew Garfield)/i.test(l))isMovie=true;continue}
   const n=l.match(/^(\w+)\["(.+)"\]$/);
   if(n){const t=n[2].match(/^(.*) \((\d{4}.*?)\)$/);const upcoming=/upcoming/i.test(n[2]);nodes.set(n[1],{id:n[1],title:t?.[1]??n[2],year:t?.[2]?.replace(', upcoming','')??'',phase,upcoming,isMovie});continue}
   const e=l.match(/^(\w+)\s+(?:(-->|-\.->)(?:\|([^|]*)\|)?\s*|(--|-\.)\s+(.+?)\s*(-->|\.->)\s+)(\w+)$/);
   if(e)edges.push({from:e[1],to:e[7],label:e[3]||e[5]||'Story connection'});
 }
 if(!nodes.size||!edges.length||edges.some(e=>!nodes.has(e.from)||!nodes.has(e.to)))throw Error('Invalid graph');
 let trails=[];
 const data=md.match(/<!-- ATLAS_TRAILS\s*([\s\S]*?)\s*END_ATLAS_TRAILS -->/);
 if(data){
  try{
   const rows=JSON.parse(data[1]);
   if(Array.isArray(rows))trails=rows.filter(t=>t&&typeof t.name==='string'&&typeof t.note==='string'&&Array.isArray(t.ids)&&t.ids.length>=2&&t.ids.every(id=>nodes.has(id)));
  }catch{}
 }
 let events=[];
 const eventData=md.match(/<!-- ATLAS_EVENTS\s*([\s\S]*?)\s*END_ATLAS_EVENTS -->/);
 if(eventData){
  try{
   const rows=JSON.parse(eventData[1]);
   if(Array.isArray(rows))events=rows.filter(t=>t&&typeof t.name==='string'&&typeof t.note==='string'&&Array.isArray(t.ids)&&t.ids.length>=2&&t.ids.every(id=>nodes.has(id)));
  }catch{}
 }
 return {nodes,edges:removeShortcutWires(edges,[...trails,...events]),trails,events};
}
// Reject cycles, and remove a shortcut only through the same named context.
function removeShortcutWires(edges,tracks=[]){
 const outgoing=new Map(), incoming=new Map(), unique=[];
 for(const e of edges){
  if(!outgoing.has(e.from))outgoing.set(e.from,new Map());
  const wire=outgoing.get(e.from);
  if(wire.has(e.to))continue;
  wire.set(e.to,e);unique.push(e);
  if(!incoming.has(e.from))incoming.set(e.from,0);
  incoming.set(e.to,(incoming.get(e.to)||0)+1);
 }
 const queue=[...incoming].filter(([,degree])=>degree===0).map(([id])=>id);
 for(let i=0;i<queue.length;i++){
  for(const next of outgoing.get(queue[i])?.keys()||[]){
   const degree=incoming.get(next)-1;incoming.set(next,degree);
   if(degree===0)queue.push(next);
  }
 }
 if(queue.length!==incoming.size)throw Error('The callback arrows contain a directed cycle.');
 const key=e=>e.from+':'+e.to, scopes=new Map();
 for(const t of tracks){
  const scope=(t.kind||'character')+':'+t.name;
  for(let i=1;i<t.ids.length;i++){
   const k=t.ids[i-1]+':'+t.ids[i];
   if(!scopes.has(k))scopes.set(k,new Set());
   scopes.get(k).add(scope);
  }
 }
 return unique.filter(edge=>{
  const tags=scopes.get(key(edge));if(!tags?.size)return true;
  return ![...tags].every(scope=>{
   const seen=new Set(), stack=[edge.from];
   while(stack.length){
    const at=stack.pop();if(seen.has(at))continue;seen.add(at);
    for(const next of outgoing.get(at)?.values()||[]){
     if(next===edge||!scopes.get(key(next))?.has(scope))continue;
     if(next.to===edge.to)return true;
     stack.push(next.to);
    }
   }
   return false;
  });
 });
}
const fallColor=n=>palette[n.phase ? (n.phase-1)%6 : [...n.id].reduce((a,c)=>a+c.charCodeAt(0),0)%6];
const color=n=>posters[n.id]?.accent||fallColor(n);
const specials=new Set(['Werewolf_by_Night_2022','Guardians_Holiday_Special_2022','Punisher_One_Last_Kill_2026','All_Hail_The_King_2014']);
const meta=n=>[n.year,n.upcoming?'Upcoming':n.phase?'Phase '+n.phase:n.isMovie?'':specials.has(n.id)?'Special':'Series'].filter(Boolean).join(' · ');
function transform(){ $('world').style.transform='translate('+view.x+'px,'+view.y+'px) scale('+view.k+')' }
function fit(){
 const el=$('map');if(!el.clientWidth)return;view.k=Math.min(1.1,Math.max(.035,Math.min((el.clientWidth-30)/dims.w,(el.clientHeight-30)/dims.h)));
 view.x=(el.clientWidth-dims.w*view.k)/2;view.y=(el.clientHeight-dims.h*view.k)/2;transform();
}
function center(id,searchZoom=false){
 const p=positions.get(id),el=$('map');if(!p||!el.clientWidth)return;
 view.k=searchZoom?Math.min(1.45,el.clientWidth/224,el.clientHeight/264):(el.clientWidth>720?.81:.69);view.x=el.clientWidth/2-p.x*view.k;view.y=el.clientHeight/2-p.y*view.k;transform();
}
function zoom(f,x=$('map').clientWidth/2,y=$('map').clientHeight/2){
 const next=Math.min(2.5,Math.max(.035,view.k*f));view.x=x-(x-view.x)*next/view.k;view.y=y-(y-view.y)*next/view.k;view.k=next;transform();
}
const around=id=>model.edges.filter(e=>e.from===id||e.to===id);
// Equal visible artwork area, with no shared frame or forced aspect ratio.
function normalizedPosterSizes(nodes,assets,area=12000){
 const ratios=new Map();
 for(const n of nodes){
  const p=assets[n.id], ratio=p?.width/p?.height;
  if(p?.image&&Number.isFinite(ratio)&&ratio>0)ratios.set(n.id,ratio);
 }
 return new Map([...ratios].map(([id,r])=>[id,{width:Math.sqrt(area*r),height:Math.sqrt(area/r)}]));
}

function card(n){
 const b=document.createElement('button');b.className='node';b.type='button';b.dataset.id=n.id;b.style.setProperty('--ink',color(n));b.setAttribute('aria-label',n.title+', '+meta(n));b.title=n.title;
 const art=document.createElement('span');art.className='art';const mon=document.createElement('span');mon.className='monogram';mon.textContent=n.title.split(/\s+/).slice(0,3).map(w=>w[0]).join('');mon.setAttribute('aria-hidden','true');art.append(mon);
 if(posters[n.id]?.image){
  const img=document.createElement('img');
  img.src=posters[n.id].image;img.alt='';img.loading='lazy';img.decoding='async';img.onerror=()=>img.remove();art.append(img)
 }
 const label=document.createElement('span'),m=document.createElement('small');label.className='caption';m.textContent=meta(n);label.append(m,document.createTextNode(n.title));b.append(art,label);b.addEventListener('click',()=>{if(!moved){select(n.id,false);if(innerWidth<=760)$('detail').scrollIntoView({block:'nearest'})}});return b;
}
function render(){
 visible=[...model.nodes.values()];posterSizes=normalizedPosterSizes(visible,posters);drawn=model.edges;$('empty').hidden=!!visible.length;
 $('titles').textContent=visible.length;$('links').textContent=drawn.length;
 $('movie-titles').replaceChildren(...[...visible].sort((a,b)=>a.title.localeCompare(b.title)).map(n=>{const o=document.createElement('option');o.value=searchLabel(n);return o}));

 const board=CircuitRoutes.layoutGraph(dagre,visible,drawn,posterSizes);
 dims={w:board.width,h:board.height};positions=board.cards;
 const canvas=$('lines');canvas.setAttribute('width',dims.w);canvas.setAttribute('height',dims.h);
 const layer=$('nodes');canvas.replaceChildren();layer.replaceChildren();
 const paths=document.createDocumentFragment(),pads=document.createDocumentFragment();
 drawn.forEach((e,i)=>{
  const pts=board.routes[i];if(!pts)return;
  const path=pts.map((p,j)=>(j?'L':'M')+p.x+' '+p.y).join(' ');
  const ink=color(model.nodes.get(e.from)), wire=document.createElementNS(svgNS,'path');
  wire.setAttribute('d',path);wire.setAttribute('class','circuit-wire');wire.setAttribute('stroke',ink);
  wire.dataset.from=e.from;wire.dataset.to=e.to;
  paths.append(wire);
  for(const p of [pts[0],pts.at(-1)]){
   const pad=document.createElementNS(svgNS,'rect');
   pad.setAttribute('x',p.x-3.5);pad.setAttribute('y',p.y-3.5);pad.setAttribute('width',7);pad.setAttribute('height',7);pad.setAttribute('fill',ink);pads.append(pad);
  }
 });
 canvas.append(paths,pads);
   for(const n of visible){const p=positions.get(n.id),b=card(n);b.style.left=p.x-p.width/2+'px';b.style.top=p.y-p.height/2+'px';b.style.width=p.width+'px';b.style.height=p.height+'px';layer.append(b)}
 fit();
 paint();
}
function paint(){
 for(const b of document.querySelectorAll('.node'))b.classList.toggle('selected',active===b.dataset.id);

}
function make(tag,text,cls){const d=document.createElement(tag);if(text)d.textContent=text;if(cls)d.className=cls;return d}
function select(id,move=true,keepTrails=false){
 const n=model.nodes.get(id);if(!n)return;active=id;history.replaceState(null,'','#'+encodeURIComponent(id));
 const panel=$('detail');panel.hidden=false;panel.replaceChildren();const head=make('div',null,'detail-head'),close=make('button','×');close.id='close';close.setAttribute('aria-label','Close selected title');close.onclick=()=>{panel.hidden=true;active=null;history.replaceState(null,'',location.pathname+location.search);paint()};head.append(make('h2',n.title),close);panel.append(head,make('p',meta(n)));
 const actions=make('div',null,'actions');
 const imdb=make('a','Find on IMDb');imdb.href='https://www.imdb.com/find/?s=tt&q='+encodeURIComponent(n.title+' '+n.year.slice(0,4));imdb.target='_blank';imdb.rel='noopener';actions.append(imdb);
 if(posters[id]?.source){const link=make('a',posters[id].credit||'Poster source');link.href=posters[id].source;link.target='_blank';link.rel='noopener';actions.append(link)}panel.append(actions);
 for(const [heading,group] of [['Character trails',model.trails],['Event trails',model.events]]){
  const trails=group.filter(t=>t.ids.includes(id));if(!trails.length)continue;
  const box=make('details',null,'character-trails');box.open=keepTrails;
  box.append(make('summary',heading+' ('+trails.length+')'));
  for(const t of trails){
   const p=make('section',null,'trail');p.append(make('h3',t.name));
   const list=make('ol',null,'trail-stops');
   t.ids.forEach(hop=>{
    const item=make('li');
    if(hop===id){const here=make('strong',model.nodes.get(hop).title);here.setAttribute('aria-current','step');item.append(here);}
    else{const b=make('button',model.nodes.get(hop).title);b.type='button';b.onclick=()=>select(hop,true,true);item.append(b);}
    list.append(item);
   });
   p.append(list,make('p',t.note));box.append(p);
  }
  panel.append(box);
 }
 const edges=around(id);panel.append(make('h3','Connections · '+edges.length));const ul=make('ul');
 for(const e of edges){const other=e.from===id?e.to:e.from,li=make('li'),b=make('button',model.nodes.get(other).title);b.onclick=()=>select(other);li.append(b,make('small',e.label));ul.append(li)}
 if(!edges.length)panel.append(make('p','No connections are listed for this title yet.'));else panel.append(ul);
 if(move)center(id);paint();
}
let points=new Map(),initialDist=0;
const map=$('map');
map.addEventListener('pointerdown',e=>{if(e.target.closest('.zoom'))return;if(!points.size)moved=false;points.set(e.pointerId,[e.clientX,e.clientY]);if(points.size===2){const [a,b]=[...points.values()];initialDist=Math.hypot(a[0]-b[0],a[1]-b[1])}},true);
map.addEventListener('pointermove',e=>{
 const old=points.get(e.pointerId);if(!old)return;
 const dx=e.clientX-old[0],dy=e.clientY-old[1];if(!moved&&points.size===1&&Math.hypot(dx,dy)<5)return;
 points.set(e.pointerId,[e.clientX,e.clientY]);moved=true;map.classList.add('drag');if(!map.hasPointerCapture(e.pointerId))map.setPointerCapture(e.pointerId);
 if(points.size===2){const [a,b]=[...points.values()],dist=Math.hypot(a[0]-b[0],a[1]-b[1]),r=map.getBoundingClientRect();if(initialDist>0&&dist>0)zoom(dist/initialDist,(a[0]+b[0])/2-r.left,(a[1]+b[1])/2-r.top);initialDist=dist}
 else{view.x+=dx;view.y+=dy;transform()}
});
window.addEventListener('pointerup',e=>{points.delete(e.pointerId);if(!points.size){map.classList.remove('drag');setTimeout(()=>{if(!points.size)moved=false},25)}});
window.addEventListener('pointercancel',e=>{points.delete(e.pointerId);map.classList.remove('drag')});
map.addEventListener('wheel',e=>{if(e.target.closest('.zoom'))return;e.preventDefault();const r=map.getBoundingClientRect();zoom(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top)},{passive:false});
map.addEventListener('keydown',e=>{if(e.target!==map)return;const delta={ArrowLeft:[55,0],ArrowRight:[-55,0],ArrowUp:[0,55],ArrowDown:[0,-55]}[e.key];if(delta){e.preventDefault();view.x+=delta[0];view.y+=delta[1];transform()}else if(e.key==='+')zoom(1.25);else if(e.key==='-')zoom(.8)});
$('plus').onclick=()=>zoom(1.25);$('minus').onclick=()=>zoom(.8);$('fit').onclick=fit;

const searchLabel=n=>n.year?n.title+' ('+n.year+')':n.title;
const normalize=s=>s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function jumpTo(n){
 select(n.id,false);
 center(n.id,true);
 $('search-status').textContent='Centered on '+n.title+'.';
}
$('query').addEventListener('input',()=>{
 $('search-status').textContent='';
 const exact=visible.find(n=>searchLabel(n)===$('query').value);
 if(exact)jumpTo(exact);
});
$('findmovie').addEventListener('submit',e=>{
 e.preventDefault();
 const q=normalize($('query').value);if(!q)return;
 const title=n=>normalize(n.title), label=n=>normalize(searchLabel(n));
 const n=visible.find(n=>label(n)===q)||visible.find(n=>title(n)===q)||visible.find(n=>title(n).startsWith(q))||visible.find(n=>title(n).includes(q));
 if(!n){$('search-status').textContent='No title found.';return}
 jumpTo(n);
});
(async()=>{
 try{
  const loadGraph=async (url,options)=>{const r=await fetch(url,options);if(!r.ok)throw Error('Could not load movie list');return parse(await r.text());};
  try{
   model=await loadGraph('../../list.md');
   $('sync').textContent='Connections loaded from the repository movie list.';
  }catch{
   model=await loadGraph(repo,{signal:AbortSignal.timeout(4500)});
   $('sync').textContent='Connections loaded from GitHub main.';
  }
  posters=await fetch('./posters.json').then(r=>r.ok?r.json():{}).catch(()=>({}));
  $('poster-note').textContent='Poster sources are credited per title. Unavailable artwork uses title cards.';
  const target=location.hash.slice(1);const deepLink=model.nodes.has(target);
  if(deepLink)$('detail').hidden=false;
  render();
  if(deepLink)select(target,true);else center('Spider_Man_Brand_New_Day_2026');
 }catch(e){$('sync').textContent='Could not load the atlas.';$('empty').textContent='The atlas could not load. Reload to try again.';$('empty').hidden=false;console.error(e)}
})();
