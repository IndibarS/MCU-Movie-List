/* Raster overview for very distant zoom. The live map remains the interaction layer. */
(function(root){
'use strict';
const START=.21,FULL=.16;
function create({world,nodes,lines,width,height,onReady}){
 let building=false,disabled=false,previous=-1;
 const idle=f=>typeof requestIdleCallback==='function'?requestIdleCallback(f,{timeout:250}):setTimeout(f,16);
 const frameIds=()=>Array.from(nodes.children);
 function rect(ctx,x,y,w,h,r){
  ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);
 }
 function centered(ctx,msg,x,y,max){
  ctx.textAlign='center';ctx.fillText(msg,x,y,max);ctx.textAlign='left';
 }
 function paintCard(ctx,card){
  const x=parseFloat(card.style.left),y=parseFloat(card.style.top),w=parseFloat(card.style.width),h=parseFloat(card.style.height);
  const ink=card.style.getPropertyValue('--ink')||'#dcbcff',season=card.classList.contains('season-frame');
  ctx.save();rect(ctx,x,y,w,h,5);ctx.clip();ctx.fillStyle='#201928';ctx.fillRect(x,y,w,h);
  if(season){
   const backdrop=card.querySelector('.season-backdrop'),poster=card.querySelector('.season-art');
   if(backdrop?.dataset.baked==='true')ctx.drawImage(backdrop,x,y,w,h);
   const pw=parseFloat(card.style.getPropertyValue('--poster-w')),ph=parseFloat(card.style.getPropertyValue('--poster-h'));
   if(poster?.naturalWidth){
    const px=x+12,py=y+(h-54-ph)/2;
    ctx.save();rect(ctx,px,py,pw,ph,5);ctx.clip();ctx.drawImage(poster,px,py,pw,ph);
    ctx.strokeStyle=ink;ctx.lineWidth=3;ctx.stroke();ctx.restore();
   }
   const head=card.querySelector('.season-heading'),name=head?.querySelector('small')?.textContent,seasonName=head?.querySelector('strong')?.textContent,left=x+pw+24;
   if(name&&seasonName){
    ctx.fillStyle='#bfb4cd';ctx.font='700 14px system-ui';ctx.fillText(name,left,y+(h-54)/2-5,Math.max(1,w-pw-36));
    ctx.fillStyle='#fbf7ff';ctx.font='700 20px system-ui';ctx.fillText(seasonName,left,y+(h-54)/2+18,Math.max(1,w-pw-36));
   }
   const rows=card.querySelector('.season-episodes');ctx.fillStyle='#100d1726';ctx.fillRect(x,y+h-54,w,54);
   ctx.fillStyle='#ffffff24';ctx.fillRect(x,y+h-54,w,1);
   const chips=[...rows.querySelectorAll('.episode-row')];
   const gaps=chips.reduce((s,c)=>s+(parseFloat(c.style.marginLeft)||0),0);
   let slot=x+(w-chips.length*48-gaps)/2;
   for(const chip of chips){
    slot+=parseFloat(chip.style.marginLeft)||0;
    const docked=chip.classList.contains('has-wire'),cy=y+h-48;
    rect(ctx,slot+5,cy,38,32,4);ctx.fillStyle='#100d1780';ctx.fill();
    ctx.strokeStyle=docked?ink:'#ffffff36';ctx.lineWidth=1;ctx.stroke();
    ctx.fillStyle=docked?ink:'#bfb4cd';ctx.font='700 12px monospace';centered(ctx,chip.textContent,slot+24,cy+20,36);
    slot+=48;
   }
  }else{
   const img=card.querySelector('img');
   if(img?.naturalWidth){
    const s=Math.min(w/img.naturalWidth,h/img.naturalHeight),iw=s*img.naturalWidth,ih=s*img.naturalHeight;
    ctx.drawImage(img,x+(w-iw)/2,y+(h-ih)/2,iw,ih);
   }else{
    ctx.fillStyle='#fbf7ff';ctx.font='800 32px system-ui';centered(ctx,card.querySelector('.monogram')?.textContent??'',x+w/2,y+h/2,w-8);
    ctx.font='650 11px system-ui';centered(ctx,card.title,x+w/2,y+h-8,w-6);
   }
  }
  ctx.strokeStyle=ink;ctx.lineWidth=4.6;rect(ctx,x,y,w,h,5);ctx.stroke();ctx.restore();
 }
 const strokePaths=new WeakMap();
 function paintWire(ctx,el,level){
  if(el.localName==='path'){
   let path=strokePaths.get(el);
   if(!path){path=new Path2D(el.getAttribute('d'));strokePaths.set(el,path)}
   ctx.strokeStyle=el.getAttribute('stroke');ctx.lineWidth=Math.max(2.3,1.5/level);ctx.stroke(path);
  }else if(el.localName==='rect'){
   ctx.fillStyle=el.getAttribute('fill');
   ctx.fillRect(+el.getAttribute('x'),+el.getAttribute('y'),+el.getAttribute('width'),+el.getAttribute('height'));
  }else if(el.localName==='polygon'){
   const pts=el.getAttribute('points').split(' ').map(p=>p.split(',').map(Number));
   ctx.beginPath();for(let i=0;i<pts.length;i++)i?ctx.lineTo(...pts[i]):ctx.moveTo(...pts[i]);
   ctx.closePath();ctx.fillStyle=el.getAttribute('fill');ctx.fill();
  }
 }
 function waitImage(img){
  if(img.complete&&img.naturalWidth)return Promise.resolve();
  img.loading='eager';
  if(img.decode)return img.decode().catch(()=>{});
  return new Promise(resolve=>{
   if(img.complete){resolve();return}
   img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true});
  });
 }
 const TILE=256,GUTTER=2,CACHE_LIMIT=72;
 // The cheapest level spans the whole board. Finer levels are filled near the viewport.
 const base=Math.min(.0625,2**Math.floor(Math.log2(768/Math.max(width,height))));
 const cache=new Map(),overlay=document.createElement('div');
 overlay.className='atlas-overview';overlay.setAttribute('aria-hidden','true');
 overlay.style.width=width+'px';overlay.style.height=height+'px';world.prepend(overlay);
 let scene=null,camera=null,plan=null,displayed='',scheduled=false,clock=0;
 function clipView(cam){
  const {left,top,right,bottom}=cam;
  return {left:Math.max(0,left),top:Math.max(0,top),right:Math.min(width,right),bottom:Math.min(height,bottom)};
 }
 function tilesFor(level,v,pad=0){
  const result=[],size=TILE/level;
  if(v.left>=v.right||v.top>=v.bottom)return result;
  const lastCol=Math.ceil(width/size)-1,lastRow=Math.ceil(height/size)-1;
  const firstX=Math.max(0,Math.floor(v.left/size)-pad),lastX=Math.min(lastCol,Math.ceil(v.right/size)-1+pad);
  const firstY=Math.max(0,Math.floor(v.top/size)-pad),lastY=Math.min(lastRow,Math.ceil(v.bottom/size)-1+pad);
  for(let row=firstY;row<=lastY;row++)for(let col=firstX;col<=lastX;col++){
   const x=col*size,y=row*size;
   result.push({id:level+':'+col+':'+row,level,x,y,w:Math.min(size,width-x),h:Math.min(size,height-y)});
  }
  return result;
 }
 const baseTiles=tilesFor(base,{left:0,top:0,right:width,bottom:height});
 const baseIDs=new Set(baseTiles.map(t=>t.id));
 function index(el,wire){
  const b=wire?el.getBBox():{x:parseFloat(el.style.left),y:parseFloat(el.style.top),width:parseFloat(el.style.width),height:parseFloat(el.style.height)};
  const slop=wire?5:0;
  return {el,x:b.x-slop,y:b.y-slop,r:b.x+b.width+slop,b:b.y+b.height+slop,wire};
 }
 function bake(tile){
  const cell=document.createElement('div'),pic=document.createElement('canvas');
  cell.className='atlas-tile';pic.className='atlas-tile-image';
  cell.style.left=tile.x+'px';cell.style.top=tile.y+'px';cell.style.width=tile.w+'px';cell.style.height=tile.h+'px';
  const {x,y,level,w,h}=tile,g=GUTTER/level;
  pic.width=Math.ceil(w*level)+2*GUTTER;pic.height=Math.ceil(h*level)+2*GUTTER;
  pic.style.left=-g+'px';pic.style.top=-g+'px';pic.style.width=(pic.width/level)+'px';pic.style.height=(pic.height/level)+'px';
  const ctx=pic.getContext('2d');if(!ctx)throw Error('Tile canvas unavailable');
  ctx.setTransform(level,0,0,level,GUTTER-x*level,GUTTER-y*level);ctx.imageSmoothingQuality='high';
  for(const item of scene){
   if(item.x>=x+w+g||item.r<=x-g||item.y>=y+h+g||item.b<=y-g)continue;
   if(item.wire)paintWire(ctx,item.el,level);else paintCard(ctx,item.el);
  }
  cell.append(pic);cache.set(tile.id,{cell,tick:++clock});
 }
 function choose(cam){
  const clipped=clipView(cam),density=Math.min(root.devicePixelRatio||1,1.5);
  let level=Math.max(base,Math.min(.25,2**Math.ceil(Math.log2(cam.k*density))));
  while(level>base&&tilesFor(level,clipped).length>30)level/=2;
  return {level,clipped,required:tilesFor(level,clipped)};
 }
 function pendingPlan(){
  if(!scene||!camera||camera.k>=START||!plan?.required.length)return [];
  const {clipped,level,required}=plan;
  const x=(clipped.left+clipped.right)/2,y=(clipped.top+clipped.bottom)/2;
  const dist=t=>Math.abs(t.x+t.w/2-x)+Math.abs(t.y+t.h/2-y);
  const unique=new Map();
  for(const t of [...baseTiles,...[...required].sort((a,b)=>dist(a)-dist(b)),...tilesFor(level,clipped,1).sort((a,b)=>dist(a)-dist(b)).slice(0,36)]){
   if(!cache.has(t.id))unique.set(t.id,t);
  }
  return [...unique.values()];
 }
 function schedule(){
  if(scheduled||disabled)return;
  const work=pendingPlan();
  if(!work.length)return;
  scheduled=true;
  idle(deadline=>{
   scheduled=false;
   try{
    const current=pendingPlan();
    for(let i=0;i<Math.min(3,current.length)&&(!i||!deadline||deadline.timeRemaining()>3);i++)bake(current[i]);
    onReady();schedule();
   }catch(e){disabled=true;onReady();console.warn('Atlas tiles could not be cached',e)}
  });
 }
 async function prepare(){
  if(disabled||building||scene||typeof Path2D!=='function')return;
  building=true;
  try{
   await Promise.all([...nodes.querySelectorAll('img')].map(waitImage));
   await new Promise(resolve=>{
    const until=performance.now()+2500;
    const ready=()=>{
     if(!nodes.querySelector('.season-backdrop:not([data-baked="true"])')||performance.now()>=until)resolve();
     else idle(ready);
    };
    idle(ready);
   });
   if(nodes.querySelector('.season-backdrop:not([data-baked="true"])'))return;
   scene=[...frameIds().map(el=>index(el,false)),...[...lines.querySelectorAll('.circuit-wire, .circuit-start, .circuit-arrow')].map(el=>index(el,true))];
   schedule();
  }catch(e){disabled=true;console.warn('Atlas tiles could not be prepared',e)}
  finally{building=false}
 }
 function bestReady(){
  if(disabled||!plan?.required.length)return null;
  // Until every finer tile is ready, display complete coverage from a coarser level.
  for(let l=plan.level;l>=base;l/=2){
   const keys=tilesFor(l,plan.clipped);
   if(keys.length&&keys.every(k=>cache.has(k.id)))return {level:l,keys};
  }
  return null;
 }
 function trim(protectedIDs){
  if(cache.size<=CACHE_LIMIT)return;
  const candidates=[...cache].filter(([id])=>!baseIDs.has(id)&&!protectedIDs.has(id)).sort((a,b)=>a[1].tick-b[1].tick);
  for(const [id] of candidates){if(cache.size<=CACHE_LIMIT)break;cache.delete(id)}
 }
 function update(view){
  const k=view.k;
  if(k<START){
   const host=world.parentElement;
   camera={k,left:-view.x/k,top:-view.y/k,right:(host.clientWidth-view.x)/k,bottom:(host.clientHeight-view.y)/k};
   plan=choose(camera);
   if(!scene&&!building)void prepare();
   schedule();
  }else{camera=null;plan=null}
  const ready=bestReady(),mix=ready?Math.min(1,Math.max(0,(START-k)/(START-FULL))):0;
  if(ready){
   const signature=ready.keys.map(x=>x.id).join(',');
   if(signature!==displayed){
    displayed=signature;
    overlay.replaceChildren(...ready.keys.map(k=>cache.get(k.id).cell));
    overlay.dataset.tileLevel=String(ready.level);
   }
  }
  const protectedIDs=new Set();
  for(const t of [...(plan?.required??[]),...(ready?.keys??[])]){
   const entry=cache.get(t.id);if(entry)entry.tick=++clock;protectedIDs.add(t.id);
  }
  trim(protectedIDs);overlay.dataset.cachedTiles=String(cache.size);
  if(mix!==previous){
   previous=mix;
   world.classList.toggle('has-baked-overview',mix>0);
   world.style.setProperty('--atlas-live',String(1-mix));
  }
 }
 return {update};
}
root.AtlasOverview={create};
})(globalThis);
