
/* Orthogonal, obstacle-aware routing for movie cards. No dependencies. */
(function(root){
'use strict';
const STEP=12, CLEAR=12, MARGIN=60;
class MinHeap{
 constructor(){this.ids=[];this.priorities=[];this.costs=[]}
 push(id,priority,cost){
  let i=this.ids.length;
  while(i){const p=(i-1)>>1;if(this.priorities[p]<=priority)break;
   this.ids[i]=this.ids[p];this.priorities[i]=this.priorities[p];this.costs[i]=this.costs[p];i=p;}
  this.ids[i]=id;this.priorities[i]=priority;this.costs[i]=cost;
 }
 pop(){
  const id=this.ids[0],cost=this.costs[0], tail=this.ids.pop(),p=this.priorities.pop(),c=this.costs.pop(),n=this.ids.length;
  if(n){let i=0;while(2*i+1<n){let j=2*i+1;if(j+1<n&&this.priorities[j+1]<this.priorities[j])j++;
    if(this.priorities[j]>=p)break;this.ids[i]=this.ids[j];this.priorities[i]=this.priorities[j];this.costs[i]=this.costs[j];i=j;}
   this.ids[i]=tail;this.priorities[i]=p;this.costs[i]=c;}
  return [id,cost];
 }
 get size(){return this.ids.length;}
}
function compact(points){
 const out=[];
 for(const p of points){
  const last=out[out.length-1],prior=out[out.length-2];
  if(last&&p.x===last.x&&p.y===last.y)continue;
  if(prior&&((prior.x===last.x&&last.x===p.x)||(prior.y===last.y&&last.y===p.y)))out.pop();
  out.push(p);
 }
 return out;
}
function routeGraph(input,edges){
 const cards=new Map([...input].map(([id,p])=>[id,{id,x:Math.round(p.x/STEP)*STEP,y:Math.round(p.y/STEP)*STEP,width:p.width,height:p.height}]));
 const limits=[...cards.values()];
 const w=Math.max(MARGIN,...limits.map(n=>n.x+n.width/2+MARGIN));
 const h=Math.max(MARGIN,...limits.map(n=>n.y+n.height/2+MARGIN));
 const cols=Math.ceil(w/STEP)+1,rows=Math.ceil(h/STEP)+1,size=cols*rows;
 const blocked=new Uint8Array(size), lanes=[new Uint8Array(size),new Uint8Array(size)];
 const costs=new Float64Array(size*2),parents=new Int32Array(size*2);
 costs.fill(Infinity);
 let touched=[];
 for(const n of limits){
  const x0=Math.max(0,Math.ceil((n.x-n.width/2-CLEAR)/STEP)),x1=Math.min(cols-1,Math.floor((n.x+n.width/2+CLEAR)/STEP));
  const y0=Math.max(0,Math.ceil((n.y-n.height/2-CLEAR)/STEP)),y1=Math.min(rows-1,Math.floor((n.y+n.height/2+CLEAR)/STEP));
  for(let y=y0;y<=y1;y++)blocked.fill(1,y*cols+x0,y*cols+x1+1);
 }
 const groups=new Map(), pairs=edges.map((e,i)=>{
  const a=cards.get(e.from),b=cards.get(e.to);
  const ax=a.x+(e.fromPort?.offset??0),bx=b.x+(e.toPort?.offset??0);
  const side=ax<=bx?1:-1,otherSide=ax===bx?side:-side;
  const from={node:a,other:b,side,i,port:e.fromPort},to={node:b,other:a,side:otherSide,i,port:e.toPort};
  for(const p of [from,to]){
   const key=p.node.id+':'+(p.port?.axis??p.side);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);
  }
  return {from,to,i,length:Math.abs(a.x-b.x)+Math.abs(a.y-b.y)};
 });
 for(const group of groups.values()){
  group.sort((p,q)=>p.other.y-q.other.y||p.other.x-q.other.x||p.i-q.i);
  const available=Math.max(0,Math.floor((group[0].node.height/2-12)/STEP));
  group.forEach((p,j)=>{
   const n=p.node,k=group.length,offset=k<2?0:k<=2*available+1?j-Math.floor(k/2):Math.round(-available+2*available*j/(k-1));
   const bottom=p.port?.axis==='bottom';
   if(bottom){
    p.x=n.x+p.port.offset;p.y=n.y+n.height/2;
    p.gx=p.x/STEP;p.gy=Math.ceil((p.y+CLEAR+1)/STEP);
   }else{
    p.x=n.x+p.side*n.width/2;p.y=n.y+offset*STEP;
    p.gx=p.side>0?Math.ceil((p.x+CLEAR+1)/STEP):Math.floor((p.x-CLEAR-1)/STEP);p.gy=p.y/STEP;
   }
   p.axis=bottom?1:0;p.index=p.gy*cols+p.gx;
  });
 }
 function search(s,t){
  if(s.gx<0||t.gx<0||blocked[s.index]||blocked[t.index])return null;
  for(const state of touched)costs[state]=Infinity;
  touched=[];
  const start=s.index*2+s.axis,heap=new MinHeap();costs[start]=0;parents[start]=-1;touched.push(start);
  // Favor forward progress across the large board; obstacle and lane costs still apply.
  const estimate=(x,y)=>(Math.abs(x-t.gx)+Math.abs(y-t.gy))*STEP*1.55;
  heap.push(start,estimate(s.gx,s.gy),0);
  while(heap.size){
   const [state,g]=heap.pop();if(costs[state]!==g)continue;
   const at=state>>1,ori=state&1,x=at%cols,y=(at-x)/cols;
   if(at===t.index){
    const steps=[];for(let p=state;p>=0;p=parents[p])steps.push(p>>1);steps.reverse();
    for(let q=1;q<steps.length;q++){const a=steps[q-1],b=steps[q],k=Math.abs(a-b)===1?0:1;
     if(lanes[k][a]<250)lanes[k][a]++;if(lanes[k][b]<250)lanes[k][b]++;
    }
    return steps.map(j=>({x:(j%cols)*STEP,y:Math.floor(j/cols)*STEP}));
   }
   for(let k=0;k<4;k++){
    const nx=x+(k===0?1:k===1?-1:0),ny=y+(k===2?1:k===3?-1:0);
    if(nx<0||nx>=cols||ny<0||ny>=rows)continue;
    const n=ny*cols+nx;if(blocked[n])continue;
    const dir=k<2?0:1,next=n*2+dir;
    const shared=lanes[dir][n]+lanes[dir][at], crossing=lanes[1-dir][n];
    const ng=g+STEP+(ori!==dir?33:0)+(n===t.index&&dir!==t.axis?33:0)+shared*17+crossing*7;
    if(ng>=costs[next])continue;
    if(costs[next]===Infinity)touched.push(next);
    costs[next]=ng;parents[next]=state;heap.push(next,ng+estimate(nx,ny),ng);
   }
  }
  return null;
 }
 const routes=new Array(edges.length);
 for(const {from,to,i} of pairs.sort((a,b)=>a.length-b.length||a.i-b.i)){
  const path=search(from,to);
  routes[i]=path?compact([{x:from.x,y:from.y},...path,{x:to.x,y:to.y}]):null;
 }
 return {cards,routes,width:(cols-1)*STEP,height:(rows-1)*STEP};
}

// Tighten rank slack while retaining graph direction and clearance.
function snugX(locations,edges,pull=320){
 const boxes=[...locations].map(([id,p])=>({id,p,x:p.x,y:p.y,w:p.width,h:p.height,ins:[],outs:[],flow:0}))
  .sort((a,b)=>a.x-b.x||a.y-b.y);
 const byId=new Map(boxes.map(b=>[b.id,b]));
 function keepApart(a,b,gap){
  const distance=Math.min(b.x-a.x,(a.w+b.w)/2+gap);
  a.outs.push([b,distance]);b.ins.push([a,distance]);
 }
 for(let i=0;i<boxes.length;i++){
  const a=boxes[i];
  for(let k=i+1;k<boxes.length;k++){
   const b=boxes[k];
   if(Math.abs(a.y-b.y)<(a.h+b.h)/2+32)keepApart(a,b,42);
  }
 }
 for(const {v,w} of edges){
  const a=byId.get(v),b=byId.get(w);
  if(a.x>=b.x)continue;
  keepApart(a,b,45);
  a.flow++;b.flow--;
 }
 const worldEnd=Math.max(...boxes.map(b=>b.x+b.w/2));
 function sweep(order){
  for(const a of order){
   let lo=MARGIN+a.w/2,hi=worldEnd-a.w/2;
   for(const [b,d] of a.ins)lo=Math.max(lo,b.p.x+d);
   for(const [b,d] of a.outs)hi=Math.min(hi,b.p.x-d);
   if(lo<=hi)a.p.x=Math.min(hi,Math.max(lo,a.x+pull*a.flow));
  }
 }
 for(let i=0;i<3;i++){sweep(boxes);sweep([...boxes].reverse())}
}

 // Compact the vertical lanes locally, not just the horizontal ranks.
 // Boxes are still in their original up/down order where their columns overlap.
 function snugY(locations,edges){
  const corridor=2*CLEAR+4*STEP;
  const boxes=[...locations].map(([id,p])=>({id,p,y:p.y,lo:[],hi:[],near:[]}))
   .sort((a,b)=>a.y-b.y||a.p.x-b.p.x);
  const byId=new Map(boxes.map(a=>[a.id,a]));
  for(let i=0;i<boxes.length;i++){
   const a=boxes[i];
   for(let j=i+1;j<boxes.length;j++){
    const b=boxes[j];
    if(Math.abs(a.p.x-b.p.x)>=(a.p.width+b.p.width)/2+corridor)continue;
    const d=(a.p.height+b.p.height)/2+corridor;
    a.hi.push([b,d]);b.lo.push([a,d]);
   }
   a.p.y=Math.max(MARGIN+a.p.height/2,...a.lo.map(([b,d])=>b.p.y+d));
  }
  for(const {v,w} of edges){
   const a=byId.get(v),b=byId.get(w);
   if(!a.near.includes(b))a.near.push(b);
   if(!b.near.includes(a))b.near.push(a);
  }
  const bottom=Math.max(MARGIN,...boxes.map(a=>a.p.y+a.p.height/2));
  const originalBottom=Math.max(MARGIN,...boxes.map(a=>a.y+a.p.height/2));
  if(bottom>=originalBottom){for(const a of boxes)a.p.y=a.y;return}
  function sweep(order){
   for(const a of order){
    if(!a.near.length)continue;
    const lo=Math.max(MARGIN+a.p.height/2,...a.lo.map(([b,d])=>b.p.y+d));
    const hi=Math.min(bottom-a.p.height/2,...a.hi.map(([b,d])=>b.p.y-d));
    const ys=a.near.map(b=>b.p.y).sort((a,b)=>a-b);
    const target=(ys[Math.floor(ys.length/2)]+ys[Math.floor((ys.length-1)/2)])/2;
    a.p.y=Math.min(hi,Math.max(lo,target));
   }
  }
  const reverse=[...boxes].reverse();
  for(let i=0;i<4;i++){sweep(reverse);sweep(boxes)}
 }


 // Post-compaction with separation constraints. A film nested under a
 // season moves with it so its episode ports keep their relative positions.
 function packColumns(locations,edges){
  const blocks=new Map(),corridor=2*(CLEAR+2*STEP);
  const cards=[...locations].map(([id,p])=>{
   const group=p.layoutGroup??id, origin=locations.get(group).x;
   if(!blocks.has(group))blocks.set(group,{origin,x:-Infinity,arcs:new Map()});
   const block=blocks.get(group),dx=p.x-origin;
   block.x=Math.max(block.x,MARGIN+p.width/2-dx);
   return {id,p,block,dx};
  }).sort((a,b)=>a.p.x-b.p.x);
  const byId=new Map(cards.map(c=>[c.id,c]));
  function separate(a,b,gap){
   if(a.block===b.block)return;
   const needed=Math.min(b.p.x-a.p.x,gap)+a.dx-b.dx;
   a.block.arcs.set(b.block,Math.max(needed,a.block.arcs.get(b.block)??-Infinity));
  }
  for(let i=0;i<cards.length;i++)for(let j=i+1;j<cards.length;j++){
   const a=cards[i],b=cards[j];
   if(Math.abs(a.p.y-b.p.y)<(a.p.height+b.p.height)/2+corridor)
    separate(a,b,(a.p.width+b.p.width)/2+corridor);
  }
  for(const e of edges){
   const a=byId.get(e.from),b=byId.get(e.to);
   // Source exit and destination entry must not trade places when compressed.
   const out=e.fromPort?.offset??a.p.width/2;
   const entry=e.toPort?.offset??-b.p.width/2;
   separate(a,b,out-entry+corridor);
  }
  // Bounds are feasible at the original coordinates; relaxation finds the
  // earliest positions that satisfy all the constraints, even across groups.
  const all=[...blocks.values()];
  for(const b of all)b.floor=b.x;
  for(let pass=0;pass<all.length;pass++){
   let changed=false;
   for(const a of all)for(const [b,d] of a.arcs){
    if(a.x+d>b.x+.001){b.x=a.x+d;changed=true}
   }
   if(!changed)break;
  }

  const edge=Math.max(...cards.map(a=>a.block.x+a.dx+a.p.width/2));
  for(const b of all){b.ceil=Infinity;b.ins=[];b.flow=0}
  for(const a of cards)a.block.ceil=Math.min(a.block.ceil,edge-a.dx-a.p.width/2);
  for(const a of all)for(const [b,d] of a.arcs)b.ins.push([a,d]);
  for(const e of edges){
   const a=byId.get(e.from).block,b=byId.get(e.to).block;
   if(a!==b){a.flow++;b.flow--}
  }
  const reverse=[...all].reverse();
  function align(order){
   for(const a of order){
    if(a.flow>0)a.x=Math.min(a.ceil,...[...a.arcs].map(([b,d])=>b.x-d));
    if(a.flow<0)a.x=Math.max(a.floor,...a.ins.map(([b,d])=>b.x+d));
   }
  }
  for(let pass=0;pass<4;pass++){align(reverse);align(all)}
  const before=Math.max(...cards.map(a=>a.p.x+a.p.width/2));
  if(edge+STEP>=before)return false;
  for(const a of cards)a.p.x=a.block.x+a.dx;
  return true;
 }

function layoutGraph(dagre,nodes,edges,cardSizes=new Map(),{rankEdges=edges,place}={}){
 function arrange(tight,compactLanes=false,pack=false){
 const graph=new dagre.graphlib.Graph({multigraph:true})
  .setGraph({rankdir:'LR',ranksep:tight?60:108,nodesep:tight?48:60,edgesep:tight?12:18,marginx:60,marginy:60})
  .setDefaultEdgeLabel(()=>({}));
 for(const n of nodes)graph.setNode(n.id,cardSizes.get(n.id)??{width:90,height:135});
 // A season can send and receive separate episode wires to the same movie.
 // Keep rank constraints acyclic, while routing every real wire below.
 const next=new Map(nodes.map(n=>[n.id,new Set()]));
 function reaches(from,to){
  const seen=new Set(),queue=[from];
  for(let i=0;i<queue.length;i++){
   const id=queue[i];if(id===to)return true;
   for(const n of next.get(id))if(!seen.has(n)){seen.add(n);queue.push(n)}
  }
  return false;
 }
 rankEdges.forEach((e,i)=>{
  if(reaches(e.to,e.from))return;
  graph.setEdge(e.from,e.to,{weight:2},String(i));next.get(e.from).add(e.to);
 });
 dagre.layout(graph);
 const locations=new Map(graph.nodes().map(id=>[id,graph.node(id)]));
 if(tight)snugX(locations,graph.edges());
 if(compactLanes)snugY(locations,graph.edges());
 if(place)place(locations);
 if(pack&&!packColumns(locations,edges))return null;
 return routeGraph(locations,edges);
 }
 function valid(board){
  if(!board||!board.routes.every(p=>p&&p[0].x<p.at(-1).x))return false;
  const cards=[...board.cards.values()];
  for(let i=0;i<cards.length;i++)for(let j=0;j<i;j++){
   const a=cards[i],b=cards[j];
   if(Math.abs(a.x-b.x)<(a.width+b.width)/2&&Math.abs(a.y-b.y)<(a.height+b.height)/2)return false;
  }
  return true;
 }
 const packed=arrange(true,true,true);
 if(valid(packed))return packed;
 const compact=arrange(true,true);
 if(valid(compact))return compact;
 // Retry the original lane placement, then the spacious layout if needed.
 const original=arrange(true);
 return valid(original)?original:arrange(false);
}
const api={routeGraph,layoutGraph};

if(typeof module==='object'&&module.exports)module.exports=api;else root.CircuitRoutes=api;
})(globalThis);
