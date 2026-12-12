/* Raster overview for very distant zoom. The live map remains the interaction layer. */
(function(root){
'use strict';
const START=.15,FULL=.105,PIXEL_LIMIT=3_000_000,MAX_SIDE=3072;
function create({world,nodes,lines,width,height,onReady}){
 let bitmap=null,building=false,disabled=false,previous=-1;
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
 function paintWire(ctx,el){
  if(el.localName==='path'){
   ctx.strokeStyle=el.getAttribute('stroke');ctx.lineWidth=2.3;ctx.stroke(new Path2D(el.getAttribute('d')));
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
 async function prepare(){
  if(disabled||building||bitmap||typeof Path2D!=='function')return;
  building=true;
  try{
   const cards=frameIds();
   await Promise.all([...nodes.querySelectorAll('img')].map(waitImage));
   // Decode completion and background baking are separate. Give the small backdrops
   // priority before publishing a complete overview rather than showing placeholders.
   await new Promise(resolve=>{
    const until=performance.now()+2500;
    const ready=()=>{
     if(!nodes.querySelector('.season-backdrop:not([data-baked="true"])')||performance.now()>=until)resolve();
     else idle(ready);
    };
    idle(ready);
   });
   if(nodes.querySelector('.season-backdrop:not([data-baked="true"])')){building=false;return}
   const pic=document.createElement('canvas'),s=Math.min(.18,MAX_SIDE/Math.max(width,height),Math.sqrt(PIXEL_LIMIT/(width*height)));
   pic.className='atlas-overview';pic.setAttribute('aria-hidden','true');
   pic.width=Math.max(1,Math.floor(width*s));pic.height=Math.max(1,Math.floor(height*s));
   pic.style.width=width+'px';pic.style.height=height+'px';
   const ctx=pic.getContext('2d');
   if(!ctx){building=false;disabled=true;return}
   ctx.setTransform(pic.width/width,0,0,pic.height/height,0,0);ctx.imageSmoothingQuality='high';
   const wires=[...lines.children];let i=0;
   function batch(deadline){
    try{
     for(let n=0;n<16&&i<cards.length+wires.length&&(!n||!deadline||deadline.timeRemaining()>3);n++,i++){
      if(i<cards.length)paintCard(ctx,cards[i]);else paintWire(ctx,wires[i-cards.length]);
     }
     if(i<cards.length+wires.length)idle(batch);
     else{bitmap=pic;world.prepend(pic);building=false;onReady()}
    }catch(e){building=false;disabled=true;console.warn('Atlas overview could not be cached',e)}
   }
   idle(batch);
  }catch(e){building=false;disabled=true;console.warn('Atlas overview could not be cached',e)}
 }
 function update(zoom){
  if(zoom<START&&!bitmap&&!building)void prepare();
  const mix=bitmap?Math.min(1,Math.max(0,(START-zoom)/(START-FULL))):0;
  if(mix===previous)return;previous=mix;
  world.classList.toggle('has-baked-overview',mix>0);
  world.style.setProperty('--atlas-live',String(1-mix));
 }
 return {update};
}
root.AtlasOverview={create};
})(globalThis);
