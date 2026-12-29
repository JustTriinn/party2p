/* party2p — Hot Potato map
   A new arena every round, grown from the round's seed: a winding tunnel with a roof you
   can run on, two towers with a broken bridge between them, stairs, low walls to hop and
   crates to hide behind, uneven steps to climb. Pure layout, collisions and rays; world.js draws it. Every client
   builds the same one from the same seed: use only the seeded rng, never Math.random.
   Without a seed it is the small open court behind the menu and the lobby.
   With more than UNDER_MIN in the round there are also tunnels below, see potato-dig.js.

   Everything lies on whole metres, because the bots' path grid (potato-nav.js) looks at
   the middle of 1 m cells: a wall must cover those middles or leave them well clear.
     boxes  {x,z,w,d,y0,y1}  solid, walkable on top; y0 above 0 = you can pass below
     ramps  {x,z,w,d,ax,s}   stairs from y0 up to y1, rising along ax ('x' or 'z') towards s
                             (1, -1); l = how long, n = how many steps */
import {clamp,mulberry32} from './utils.js';
import {BLAST,UNDER_MIN} from './constants.js';
import {dig,nearHole,SIDES,DEEP} from './potato-dig.js';

export const TOP=2.6,SLAB=.3;                   /* height of roofs, towers and bridge; how thick they are */
const M=4,RL=4,RW=2;                            /* side of a tower or a piece of tunnel; stairs, length and width */
const R=.32,FOOT=.24,STEP=.36;                  /* body radius, reach of the feet, highest step up without a jump */
const BODY=1.65,HEAD=1.85;                      /* room a body needs; where the head stops, a bit higher for the camera */
const SMALL=16,BIG=20;                          /* half the width of the arena; big for a Chaos lobby or a crowd */
export let tagMap=null;

/* The seed's lowest bit says how big the arena is, the next one if there are tunnels under
   it, so the seed is all that has to be sent. n = how many play. Never 0. */
export function tagSeed(seed,big,n){return Math.floor(seed/4)*4+(n>UNDER_MIN?2:0)+(big?1:0)||4;}
export function loadTag(seed){
  seed=seed>>>0;
  if(!tagMap||tagMap.seed!==seed)tagMap=seed?makeTag(seed):court();
  return tagMap;
}
function empty(seed,half){return {seed:seed,half:half,boxes:[],ramps:[],rail:[],rocks:[],tunnels:[],towers:[],bridges:[],walls:[],crates:[],ledges:[],holes:[],lamps:[],floor:0};}
function finish(m){
  /* the outer wall, for things that fly; players are simply kept inside */
  var h=m.half,e=h+.3;
  [[0,-e,2*h+1.2,.6],[0,e,2*h+1.2,.6],[-e,0,.6,2*h+1.2],[e,0,.6,2*h+1.2]].forEach(function(w){
    m.rail.push({x:w[0],z:w[1],w:w[2],d:w[3],y0:-1,y1:1.7});});
  m.solids=m.boxes.concat(m.rail);
  m.ramps.forEach(function(r){r.steps=steps(r);m.solids=m.solids.concat(r.steps);});
  /* what stands in or close to each 4 m square, so that a step looks at a few boxes, not at all */
  var n=Math.ceil(m.half/2)+2,g=[];
  for(var j=0;j<n;j++)for(var i=0;i<n;i++){
    var x=(i+.5)*4-n*2,z=(j+.5)*4-n*2,close=function(o){return Math.abs(x-o.x)<o.w/2+3&&Math.abs(z-o.z)<o.d/2+3;};
    g.push({boxes:m.boxes.filter(close),ramps:m.ramps.filter(close)});
  }
  m.gridN=n;m.grid=g;
  return m;
}
/* the boxes and ramps within a metre of here */
function local(m,x,z){
  if(!m.grid)return m;
  var i=Math.floor(x/4+m.gridN/2),j=Math.floor(z/4+m.gridN/2);
  return i<0||j<0||i>=m.gridN||j>=m.gridN?m:m.grid[j*m.gridN+i];
}
function court(){
  var m=empty(0,13.7);
  [[-7,-5,2.4,2.4,1.6,0],[7,-6,2.4,2.4,1.6,1],[-6,7,2.4,2.4,1.6,1],[6,6,2.4,2.4,1.6,0],[0,-9,3.4,1.6,1.2,2],[0,9,3.4,1.6,1.2,2]].forEach(function(o){
    var b={x:o[0],z:o[1],w:o[2],d:o[3],y0:0,y1:o[4],hue:o[5]};m.boxes.push(b);m.crates.push(b);});
  return finish(m);
}
/* the stairs as they look, for drawing and for rays. Feet follow a smooth slope through them. */
function steps(r){
  var out=[],l=r.l/r.n;
  for(var i=0;i<r.n;i++){
    var o=(i+.5-r.n/2)*l*r.s,x=r.ax==='x';
    out.push({x:r.x+(x?o:0),z:r.z+(x?0:o),w:x?l:r.w,d:x?r.d:l,y0:r.y0,y1:r.y0+(r.y1-r.y0)*(i+1)/r.n});
  }
  return out;
}
function rampTop(r,x,z){
  var t=(r.ax==='x'?x-r.x:z-r.z)*r.s/r.l+.5;
  return r.y0+(r.y1-r.y0)*clamp(t+.5/r.n,0,1);
}
/* ---- layout -------------------------------------------------------------- */
/* the stairs up to the 4 x 4 piece with its corner at (x,z), on side s; off = 0 to 2 m along it */
function rampAt(x,z,s,off){
  var u=SIDES[s],r={ax:u[0]?'x':'z',s:-(u[0]+u[1]),w:u[0]?RL:RW,d:u[0]?RW:RL,y0:0,y1:TOP,l:RL,n:8};
  r.x=u[0]?x+(u[0]>0?M+RL/2:-RL/2):x+off+RW/2;
  r.z=u[1]?z+(u[1]>0?M+RL/2:-RL/2):z+off+RW/2;
  return r;
}
function rect(o){return [o.x-o.w/2,o.z-o.d/2,o.x+o.w/2,o.z+o.d/2];}
function hits(a,b,gap){return a[0]<b[2]+gap&&a[2]>b[0]-gap&&a[1]<b[3]+gap&&a[3]>b[1]-gap;}

function makeTag(seed){
  var rng=mulberry32(seed),m;
  /* now and then a layout does not fit: roll the next one from the same stream */
  for(var t=0;t<60;t++){m=layout(seed,rng,t>40);if(m)return finish(m);}
  return finish(empty(seed,seed&1?BIG:SMALL));
}
function layout(seed,rng,easy){
  var big=seed&1,m=empty(seed,big?BIG:SMALL),lim=m.half-2,taken=[];
  function int(a,b){return a+Math.floor(rng()*(b-a+1));}
  /* Put a piece, built around its own corner, somewhere free: 2 m from everything else
     and from the outer wall, so nothing ever closes off a corner. */
  function place(p,tries){
    var x0=1e9,z0=1e9,x1=-1e9,z1=-1e9;
    p.rects.forEach(function(r){x0=Math.min(x0,r[0]);z0=Math.min(z0,r[1]);x1=Math.max(x1,r[2]);z1=Math.max(z1,r[3]);});
    if(x1-x0>2*lim||z1-z0>2*lim)return false;
    for(var t=0;t<tries;t++){
      var dx=int(-lim-x0,lim-x1),dz=int(-lim-z0,lim-z1);
      var at=p.rects.map(function(r){return [r[0]+dx,r[1]+dz,r[2]+dx,r[3]+dz];});
      if(at.some(function(r){return taken.some(function(q){return hits(r,q,2);});}))continue;
      taken=taken.concat(at);
      p.boxes.concat(p.ramps).forEach(function(b){b.x+=dx;b.z+=dz;});
      (p.marks||[]).forEach(function(b){b.x+=dx;b.z+=dz;});
      m.boxes=m.boxes.concat(p.boxes);m.ramps=m.ramps.concat(p.ramps);
      return true;
    }
    return false;
  }
  /* ---- two towers and the broken bridge ---- */
  function bridge(){
    var p={rects:[],boxes:[],ramps:[],marks:[]},alongX=rng()<.5,L=big?int(7,9):int(6,8),gap=2.4,ends=[0,M+L];
    function box(u,v,lu,lv,y0,y1,kind){       /* u along the bridge, v across, as corner and size */
      var b=alongX?{x:u+lu/2,z:v+lv/2,w:lu,d:lv}:{x:v+lv/2,z:u+lu/2,w:lv,d:lu};
      b.y0=y0;b.y1=y1;b.kind=kind;p.boxes.push(b);return b;
    }
    ends.forEach(function(u,i){
      var open=rng()<.55,parts=[];
      if(open){                               /* on four legs, with room to run through */
        parts.push(box(u,0,M,M,TOP-SLAB,TOP,'roof'));
        [[0,0],[M-.5,0],[0,M-.5],[M-.5,M-.5]].forEach(function(c){parts.push(box(u+c[0],c[1],.5,.5,0,TOP-SLAB,'leg'));});
      }else parts.push(box(u,0,M,M,0,TOP,'tower'));
      m.towers.push({parts:parts,open:open,hue:int(0,2)});
      /* stairs on any side but the bridge's */
      var facing=alongX?(i?2:0):(i?3:1),s=(facing+int(1,3))%4;
      p.ramps.push(rampAt(alongX?u:0,alongX?0:u,s,int(0,2)));
      var c=box(u,0,M,M,0,0);p.boxes.pop();p.rects.push(rect(c));
    });
    var half=(L-gap)/2,shift=(int(0,2)-1)*.5,a=half+shift;
    /* keep the hole's middle on a cell border */
    var mid=Math.round(M+a+gap/2);a=mid-gap/2-M;
    var one=box(M,1,a,RW,TOP-SLAB,TOP,'deck'),two=box(M+a+gap,1,L-gap-a,RW,TOP-SLAB,TOP,'deck');
    m.bridges.push({alongX:alongX,parts:[one,two]});
    p.rects.push([Math.min(rect(one)[0],rect(two)[0]),Math.min(rect(one)[1],rect(two)[1]),Math.max(rect(one)[2],rect(two)[2]),Math.max(rect(one)[3],rect(two)[3])]);
    p.ramps.forEach(function(r){p.rects.push(rect(r));});
    if(hits(rect(p.ramps[0]),rect(p.ramps[1]),2))return false;
    return place(p,80);
  }
  /* ---- a tunnel: 4 x 4 pieces in a row that may turn corners ---- */
  function tunnel(n){
    var p={rects:[],boxes:[],ramps:[]},cells=[[0,0]],dir=int(0,3),i,s;
    var dirs=[dir];
    for(i=1;i<n;i++){
      if(i>1&&rng()<.5)dir=(dir+(rng()<.5?1:3))%4;
      var c=cells[i-1],q=[c[0]+SIDES[dir][0],c[1]+SIDES[dir][1]];
      /* no doubling back beside itself */
      if(cells.some(function(e,k){return k<i-1&&Math.abs(e[0]-q[0])+Math.abs(e[1]-q[1])<2;}))return false;
      cells.push(q);dirs[i]=dir;
    }
    var open=cells.map(function(){return {};});
    open[0][(dirs[1]+2)%4]=2;open[n-1][dirs[n-1]]=2;        /* both ends */
    for(i=1;i<n;i++){open[i-1][dirs[i]]=2;open[i][(dirs[i]+2)%4]=2;}
    /* one or two side doors, so that nobody can be corked up inside */
    var mids=[];for(i=0;i<n;i++)for(s=0;s<4;s++)if(!open[i][s])mids.push([i,s]);
    /* never sort by chance here: browsers sort differently and would build different maps */
    for(i=mids.length-1;i>0;i--){var o=int(0,i),t=mids[i];mids[i]=mids[o];mids[o]=t;}
    var keep=[];
    function front(i,s,deep){                                /* the ground outside an opening */
      var u=SIDES[s],x=cells[i][0]*M,z=cells[i][1]*M;
      return [x+(u[0]>0?M:u[0]<0?-deep:0),z+(u[1]>0?M:u[1]<0?-deep:0),x+(u[0]>0?M+deep:u[0]<0?0:M),z+(u[1]>0?M+deep:u[1]<0?0:M)];
    }
    var body=cells.map(function(c){return [c[0]*M,c[1]*M,c[0]*M+M,c[1]*M+M];});
    function clearOf(r,own){return body.every(function(b,k){return k===own||!hits(r,b,1);})&&keep.every(function(b){return !hits(r,b,.5);});}
    keep.push(front(0,(dirs[1]+2)%4,2),front(n-1,dirs[n-1],2));
    var doors=n>3?2:1;
    while(doors&&mids.length){
      var e=mids.pop(),f=front(e[0],e[1],2);
      if(!body.every(function(b,k){return k===e[0]||!hits(f,b,0);}))continue;
      open[e[0]][e[1]]=1;keep.push(f);doors--;
    }
    /* ways up to the roof: stairs, and sometimes a crate to climb from or more stairs */
    var ways=rng()<.6?2:1;
    while(ways&&mids.length){
      var g=mids.pop(),r=rampAt(cells[g[0]][0]*M,cells[g[0]][1]*M,g[1],int(0,2));
      if(!clearOf(rect(r),g[0])||p.ramps.some(function(q){return hits(rect(q),rect(r),2);}))continue;
      p.ramps.push(r);ways--;
    }
    if(!p.ramps.length)return false;
    cells.forEach(function(c,k){
      var x=c[0]*M,z=c[1]*M;
      function wall(s,a,l){                                  /* from a, l metres long, along side s */
        var u=SIDES[s],T=.5;
        p.boxes.push(u[0]?{x:x+(u[0]>0?M-T/2:T/2),z:z+a+l/2,w:T,d:l,y0:0,y1:TOP-SLAB,kind:'wall'}:
          {x:x+a+l/2,z:z+(u[1]>0?M-T/2:T/2),w:l,d:T,y0:0,y1:TOP-SLAB,kind:'wall'});
      }
      for(s=0;s<4;s++){
        if(!open[k][s])wall(s,0,M);
        else if(open[k][s]===1){wall(s,0,1);wall(s,3,1);}
      }
      /* where it turns, a post closes the inner corner */
      for(s=0;s<4;s++)if(open[k][s]&&open[k][(s+1)%4]){
        var u=SIDES[s],v=SIDES[(s+1)%4];
        p.boxes.push({x:x+M/2+(u[0]+v[0])*(M/2-.25),z:z+M/2+(u[1]+v[1])*(M/2-.25),w:.5,d:.5,y0:0,y1:TOP-SLAB,kind:'wall'});
      }
      p.boxes.push({x:x+M/2,z:z+M/2,w:M,d:M,y0:TOP-SLAB,y1:TOP,kind:'roof'});
      p.rects.push(body[k]);
    });
    p.ramps.forEach(function(r){p.rects.push(rect(r));});
    p.boxes=merge(p.boxes);
    p.marks=cells.map(function(c){return {x:c[0]*M+M/2,z:c[1]*M+M/2};});
    if(!place(p,80))return false;
    m.tunnels.push({parts:p.boxes,lamps:p.marks});
    return true;
  }
  /* ---- low walls, straight or with a corner ---- */
  function low(){
    var l=int(3,big?6:5),x=rng()<.5,p={rects:[],boxes:[],ramps:[]},T=.6;
    var a=x?{x:l/2,z:.5,w:l,d:T}:{x:.5,z:l/2,w:T,d:l};
    p.boxes.push(a);p.rects.push(x?[0,0,l,1]:[0,0,1,l]);
    if(rng()<.45){
      var n=int(2,3),end=rng()<.5?0:l-1,up=rng()<.5?1:-1;
      var c=.5+up*(T/2+(n-.2)/2);                            /* starts at the face of the first */
      p.boxes.push(x?{x:end?l-T/2:T/2,z:c,w:T,d:n-.2}:{x:c,z:end?l-T/2:T/2,w:n-.2,d:T});
      p.rects.push(x?[end,Math.min(0,up*n),end+1,Math.max(1,up*n+1)]:[Math.min(0,up*n),end,Math.max(1,up*n+1),end+1]);
    }
    p.boxes.forEach(function(b){b.y0=0;b.y1=1;b.kind='low';});
    if(!place(p,40))return false;
    m.walls=m.walls.concat(p.boxes);return true;
  }
  function crate(){
    var p={rects:[[0,0,2,2]],boxes:[{x:1,z:1,w:2,d:2,y0:0,y1:1.35,kind:'crate'}],ramps:[]};
    if(!place(p,40))return false;
    p.boxes[0].hue=int(0,2);m.crates.push(p.boxes[0]);return true;
  }
  /* ---- uneven steps (Josh, 2026-12-29): platforms of different size and height in a crooked
     row, each one a jump from the last, some across a gap of a metre. It mostly goes up, never down twice in a row. ---- */
  function climb(n){
    var p={rects:[],boxes:[],ramps:[]},row=[{x:0,z:0,w:int(2,3),d:int(2,3),y:.6+int(0,3)*.1}],dir=int(0,3),parts=[];
    for(var t=0;t<60&&row.length<n;t++){
      var a=row[row.length-1],to=rng()<.45?(dir+(rng()<.5?1:3))%4:dir,u=SIDES[to],gap=rng()<.35?1:0,q={w:int(2,3),d:int(2,3)};
      /* sideways it may stick out, but at least 2 m of it face the last one */
      q.x=u[0]?a.x+(u[0]>0?a.w+gap:-q.w-gap):a.x+int(2-q.w,a.w-2);
      q.z=u[1]?a.z+(u[1]>0?a.d+gap:-q.d-gap):a.z+int(2-q.d,a.d-2);
      /* a metre from all the others, so that it never closes a ring */
      var r=[q.x,q.z,q.x+q.w,q.z+q.d];
      if(row.some(function(o){return o!==a&&hits(r,[o.x,o.z,o.x+o.w,o.z+o.d],1);}))continue;
      var rise=a.up&&rng()<.25?-.5:gap?.5+int(0,3)*.1:.5+int(0,7)*.1;
      if(a.y+rise>4.6)rise=-.5;                                /* high enough */
      q.y=Math.round((a.y+rise)*10)/10;q.up=rise>0;dir=to;row.push(q);
    }
    if(row.length<n)return false;
    var top=row[0];
    row.forEach(function(q){
      var x=q.x+q.w/2,z=q.z+q.d/2,legs=q.y>=TOP&&q.w===3&&q.d===3,o={x:x,z:z,w:q.w,d:q.d,y0:legs?q.y-SLAB:0,y1:q.y,kind:legs?'roof':'ledge'},l=[o];
      /* a high wide one stands on four legs, with room to run through */
      if(legs)[[-1,-1],[1,-1],[-1,1],[1,1]].forEach(function(c){l.push({x:x+c[0]*1.25,z:z+c[1]*1.25,w:.5,d:.5,y0:0,y1:q.y-SLAB,kind:'leg'});});
      p.boxes=p.boxes.concat(l);p.rects.push([q.x,q.z,q.x+q.w,q.z+q.d]);
      parts.push({parts:l,legs:legs,hue:int(0,2)});
      if(q.y>top.y){top=q;parts.top=o;}
    });
    if(!place(p,80))return false;
    m.ledges=m.ledges.concat(parts);
    m.rocks.push({x:parts.top.x,z:parts.top.z,y:parts.top.y1});most++;      /* a rock for whoever climbs it */
    return true;
  }
  var i,k,want=big&&!easy?2:1,most=big?10:6;
  for(i=0;i<want;i++)if(!bridge())return null;
  for(i=0;i<want;i++){
    for(k=0;k<12;k++)if(tunnel(big?(easy?3:4):3))break;
    if(k===12)return null;
  }
  if(seed&2&&!dig(m,int,function(r){return taken.every(function(q){return !hits(r,q,2);});},function(r){taken.push(r);},
    big&&!easy?4:easy?2:3,big?9:7))return null;
  for(i=0;i<(big?2:1);i++){
    for(k=0;k<24;k++)if(climb(k<8?6:k<16?5:4))break;
    if(k===24&&!i)return null;
  }
  for(i=0;i<(big?9:5);i++)low();
  for(i=0;i<(big?6:3);i++)crate();
  /* ---- rocks to throw: on open ground, and one up on each tower pair ---- */
  m.bridges.forEach(function(b){
    var t=b.parts[int(0,1)];m.rocks.push({x:t.x,z:t.z,y:TOP});
  });
  if(m.chamber)[-1,1].slice(big?0:1).forEach(function(s){
    var o=m.chamber.half-1;most++;m.rocks.push({x:m.chamber.x+s*o,z:m.chamber.z-s*o,y:m.floor});
  });
  for(i=0;i<400&&m.rocks.length<most;i++){
    var x=int(-lim-1,lim)+.5,z=int(-lim-1,lim)+.5;
    if(m.rocks.every(function(r){var d=i<200?9:5;return (r.x-x)*(r.x-x)+(r.z-z)*(r.z-z)>d*d;})&&!solidIn(m,x,0,z,.8)&&!nearHole(m,x,z,.8))m.rocks.push({x:x,z:z,y:0});
  }
  return m;
}
/* join walls that run on in one line, or a body sliding along would catch on every seam */
function merge(boxes){
  var out=[];
  boxes.forEach(function(b){
    for(var again=true;again;){
      again=false;
      for(var i=0;i<out.length;i++){
        var o=out[i];if(o.kind!==b.kind||o.y0!==b.y0)continue;
        var x=o.z===b.z&&o.d===b.d&&Math.abs(Math.abs(o.x-b.x)-(o.w+b.w)/2)<.01;
        var z=o.x===b.x&&o.w===b.w&&Math.abs(Math.abs(o.z-b.z)-(o.d+b.d)/2)<.01;
        if(!x&&!z)continue;
        out.splice(i,1);again=true;
        if(x){var a=Math.min(o.x-o.w/2,b.x-b.w/2);b=Object.assign({},b,{w:o.w+b.w,x:a+(o.w+b.w)/2});}
        else{var c=Math.min(o.z-o.d/2,b.z-b.d/2);b=Object.assign({},b,{d:o.d+b.d,z:c+(o.d+b.d)/2});}
        break;
      }
    }
    out.push(b);
  });
  return out;
}
/* n starting places spread over the arena, player k's as [x,z] */
export function tagSpawn(k,n){
  var h=tagMap.half,a=k/Math.max(1,n)*Math.PI*2,x=0,z=0;
  for(var r=.72;r<1;r+=.03){
    x=Math.sin(a)*h*r;z=Math.cos(a)*h*r;
    if(!solidIn(tagMap,x,0,z,.7)&&!nearHole(tagMap,x,z,.7))return [x,z];
  }
  /* the lane along the outer wall is always free */
  var q=(h-1)/Math.max(Math.abs(Math.sin(a)),Math.abs(Math.cos(a)));
  return [Math.sin(a)*q,Math.cos(a)*q];
}
/* ---- moving -------------------------------------------------------------- */
/* is a body of radius r with its feet at y in something it cannot step onto? */
function solidIn(m,x,y,z,r){
  var i,o;m=local(m,x,z);
  for(i=0;i<m.boxes.length;i++){
    o=m.boxes[i];
    if(o.y0<y+BODY&&o.y1>y+STEP&&Math.abs(x-o.x)<o.w/2+r&&Math.abs(z-o.z)<o.d/2+r)return true;
  }
  for(i=0;i<m.ramps.length;i++){
    o=m.ramps[i];
    if(Math.abs(x-o.x)<o.w/2+r&&Math.abs(z-o.z)<o.d/2+r&&o.y0<y+BODY&&rampTop(o,x,z)>y+STEP)return true;
  }
  return false;
}
export function tagSolid(x,y,z,r){return solidIn(tagMap,x,y,z,r);}
/* surface under feet at y, or null outside the arena */
export function tagGround(x,y,z,prevY){
  var best=Math.abs(x)<=tagMap.half&&Math.abs(z)<=tagMap.half?tagMap.floor:null,from=Math.max(y,prevY==null?y:prevY)+STEP,i,o,t,m=local(tagMap,x,z);
  for(i=0;i<m.boxes.length;i++){
    o=m.boxes[i];
    if(o.y1>best&&o.y1<=from&&Math.abs(x-o.x)<o.w/2+FOOT&&Math.abs(z-o.z)<o.d/2+FOOT)best=o.y1;
  }
  for(i=0;i<m.ramps.length;i++){
    o=m.ramps[i];
    if(Math.abs(x-o.x)<o.w/2+FOOT&&Math.abs(z-o.z)<o.d/2+FOOT){t=rampTop(o,x,z);if(t>best&&t<=from)best=t;}
  }
  return best;
}
function pushOut(p){
  var i,o,dx,dz,hw,hd,m=local(tagMap,p.x,p.z);
  for(i=0;i<m.boxes.length;i++){
    o=m.boxes[i];dx=p.x-o.x;dz=p.z-o.z;hw=o.w/2+R;hd=o.d/2+R;
    if(p.y>=o.y1-STEP||p.y+BODY<=o.y0||Math.abs(dx)>=hw||Math.abs(dz)>=hd)continue;
    if(hw-Math.abs(dx)<hd-Math.abs(dz))p.x=o.x+(dx>=0?hw:-hw);
    else p.z=o.z+(dz>=0?hd:-hd);
  }
  for(i=0;i<m.ramps.length;i++){
    o=m.ramps[i];dx=p.x-o.x;dz=p.z-o.z;hw=o.w/2+R;hd=o.d/2+R;
    if(Math.abs(dx)>=hw||Math.abs(dz)>=hd||p.y+BODY<=o.y0||p.y>=rampTop(o,p.x,p.z)-STEP)continue;
    /* off the side, or the tall end; the low end is where you walk on */
    var along=o.ax==='x'?dx:dz,tall=(o.ax==='x'?hw:hd)-along*o.s,side=(o.ax==='x'?hd-Math.abs(dz):hw-Math.abs(dx));
    if(tall<side){if(o.ax==='x')p.x=o.x+o.s*hw;else p.z=o.z+o.s*hd;}
    else if(o.ax==='x')p.z=o.z+(dz>=0?hd:-hd);
    else p.x=o.x+(dx>=0?hw:-hw);
  }
  var e=tagMap.half-.5;p.x=clamp(p.x,-e,e);p.z=clamp(p.z,-e,e);
}
/* walls, floor and ceiling, after p has moved sideways. The jump itself is the caller's. */
export function tagStep(p,dt,grav){
  pushOut(p);
  var prevY=p.y,was=p.grounded,i,o,m=local(tagMap,p.x,p.z);
  p.vy-=grav*dt;p.y+=p.vy*dt;
  if(p.vy>0)for(i=0;i<m.boxes.length;i++){
    o=m.boxes[i];
    if(o.y0>tagMap.floor&&p.y+HEAD>o.y0&&prevY+BODY<=o.y0&&Math.abs(p.x-o.x)<o.w/2+FOOT&&Math.abs(p.z-o.z)<o.d/2+FOOT){
      p.y=Math.max(Math.min(prevY,o.y0-BODY),o.y0-HEAD);p.vy=0;}
  }
  var g=tagGround(p.x,p.y,p.z,prevY);
  p.wasGround=was;p.grounded=false;
  /* walking down stairs the feet stay on them */
  if(g!==null&&p.vy<=0&&(p.y<=g+.001||(was&&p.y-g<STEP))){p.y=g;p.vy=0;p.grounded=true;}
}
/* ---- rays ---------------------------------------------------------------- */
/* how far a ray gets, at most max, before it meets something solid or the floor */
export function tagRay(ox,oy,oz,dx,dy,dz,max){
  var best=max,i,o,t0,t1,a,b;
  if(dy<-1e-7&&oy>tagMap.floor)best=Math.min(best,(tagMap.floor-oy)/dy);
  for(i=0;i<tagMap.solids.length;i++){
    o=tagMap.solids[i];t0=0;t1=best;
    if(Math.abs(dx)>1e-7){a=(o.x-o.w/2-ox)/dx;b=(o.x+o.w/2-ox)/dx;t0=Math.max(t0,Math.min(a,b));t1=Math.min(t1,Math.max(a,b));}
    else if(Math.abs(ox-o.x)>o.w/2)continue;
    if(t0>t1)continue;
    if(Math.abs(dz)>1e-7){a=(o.z-o.d/2-oz)/dz;b=(o.z+o.d/2-oz)/dz;t0=Math.max(t0,Math.min(a,b));t1=Math.min(t1,Math.max(a,b));}
    else if(Math.abs(oz-o.z)>o.d/2)continue;
    if(t0>t1)continue;
    if(Math.abs(dy)>1e-7){a=(o.y0-oy)/dy;b=(o.y1-oy)/dy;t0=Math.max(t0,Math.min(a,b));t1=Math.min(t1,Math.max(a,b));}
    else if(oy<o.y0||oy>o.y1)continue;
    if(t0<=t1&&t0<best)best=t0;
  }
  return best;
}
/* nothing solid between two points */
export function tagClear(ax,ay,az,bx,by,bz){
  var dx=bx-ax,dy=by-ay,dz=bz-az,l=Math.hypot(dx,dy,dz);
  return l<.01||tagRay(ax,ay,az,dx/l,dy/l,dz/l,l)>=l-.02;
}
/* ---- under the ground ---- */
/* feet at this height are down in the tunnels, or most of the way down the stairs */
export function tagUnder(y){return y<-DEEP*.45;}
/* does a potato that bursts at h reach q? Not through the ground */
export function blastHits(h,q){
  return Math.hypot(q.x-h.x,q.y-h.y,q.z-h.z)<BLAST&&
    ((h.y>-.3&&q.y>-.3)||tagClear(h.x,h.y+1.25,h.z,q.x,q.y+1.25,q.z)||tagUnder(h.y)===tagUnder(q.y));
}
