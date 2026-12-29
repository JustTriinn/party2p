/* party2p — Hot Potato bots (host only)
   The arena becomes a graph of 1 m cells, one node for every floor a cell has: the ground,
   a roof, a bridge, a platform, a tunnel below. Links are walked, dropped down, or jumped (onto a low wall or a crate,
   over the hole in a bridge or between uneven steps). A few times a second one search from the holder gives the way
   and the distance to everyone. The holder follows it to the nearest bean. The others pick
   the spot nearby that is furthest from the holder along the paths, not as the crow flies,
   and that they reach first. That is what gets them through tunnels and up stairs.
   They look again every DIFFS.br seconds, which is their reaction time. State is p.pb. */
import {DIFFS,BLAST,GRAV,HOLDSPD,SPD} from './constants.js';
import {clamp,rnd,pick,now} from './utils.js';
import {S,G,players,aliveList,holdBoost} from './state.js';
import {tagMap,tagSolid,tagGround,tagClear,tagUnder} from './potato-map.js';
import {giveBot} from './give.js';
import {ROCK_V,rockSpots,rockThrow} from './rocks.js';

const WALK=0,JUMPS=1,GAP=2,FALL=3;              /* kinds of link */
var nav=null;
function walkLine(ax,ay,az,bx,by,bz){
  /* can feet get from a to b in a straight line without a jump? */
  var l=Math.hypot(bx-ax,bz-az),n=Math.max(1,Math.ceil(l/.24)),y=ay;
  for(var i=1;i<=n;i++){
    var x=ax+(bx-ax)*i/n,z=az+(bz-az)*i/n,g=tagGround(x,y,z);
    if(g===null||y-g>.36||tagSolid(x,g,z,.31))return false;
    y=g;
  }
  return Math.abs(y-by)<.3;
}
function build(){
  var h=tagMap.half,N=2*h,nodes=[],cells=[],i,j,k;
  var m=tagMap,built=m.boxes.filter(function(o){return o.kind!=='earth'&&o.kind!=='slab';}),things=built.concat(m.ramps);
  function busy(x,z){                            /* anything but bare ground near here? */
    return things.some(function(o){return Math.abs(x-o.x)<o.w/2+1.9&&Math.abs(z-o.z)<o.d/2+1.9;});
  }
  for(j=0;j<N;j++)for(i=0;i<N;i++){
    var x=i-h+.5,z=j-h+.5,c=[],b=busy(x,z),dug=m.open?m.open[j*N+i]:0,ys=dug===2?[]:[0];
    if(dug===1)ys.push(m.floor);
    if(b){
      built.forEach(function(o){if(Math.abs(x-o.x)<=o.w/2&&Math.abs(z-o.z)<=o.d/2)ys.push(o.y1);});
      m.ramps.forEach(function(o){if(Math.abs(x-o.x)<=o.w/2&&Math.abs(z-o.z)<=o.d/2)ys.push(tagGround(x,3,z));});
    }
    ys.forEach(function(y){
      if((b||y<0)&&tagSolid(x,y,z,.33))return;
      if(c.some(function(q){return Math.abs(nodes[q].y-y)<.2;}))return;
      c.push(nodes.length);nodes.push({x:x,y:y,z:z,i:i,j:j,b:b||y<0,to:[],room:0});
    });
    cells.push(c);
  }
  function at(i,j){return i<0||j<0||i>=N||j>=N?[]:cells[j*N+i];}
  nodes.forEach(function(a,n){
    var gapDirs=[];
    for(var di=-1;di<=1;di++)for(var dj=-1;dj<=1;dj++){
      if(!di&&!dj)continue;
      var len=di&&dj?1.414:1,flat=false;
      at(a.i+di,a.j+dj).forEach(function(k){
        var b=nodes[k],dh=b.y-a.y;
        if((!a.b&&!b.b)||walkLine(a.x,a.y,a.z,b.x,b.y,b.z)){a.to.push([k,len,WALK]);flat=true;return;}
        if(dh>.3&&dh<=1.4&&len===1&&!tagSolid(a.x,a.y+dh,a.z,.33))a.to.push([k,len+1.2,JUMPS]);
        else if(dh<-.3&&Math.abs(tagGround(b.x,a.y,b.z)-b.y)<.3&&!tagSolid(b.x,a.y,b.z,.33)&&(len===1||!tagSolid((a.x+b.x)/2,a.y,(a.z+b.z)/2,.33)))a.to.push([k,len+.35,FALL]);
      });
      if(!flat&&len===1&&a.y>.4)gapDirs.push([di,dj]);
    }
    gapDirs.forEach(function(d){
      /* from one uneven step to the next, a metre away and higher or lower */
      at(a.i+d[0]*2,a.j+d[1]*2).forEach(function(k){
        var b=nodes[k],dh=b.y-a.y,hi=Math.max(a.y,b.y);
        if(b.y>.4&&Math.abs(dh)>=.1&&dh<=1&&dh>=-1&&!tagSolid(a.x,hi,a.z,.33)&&!tagSolid((a.x+b.x)/2,hi,(a.z+b.z)/2,.33))a.to.push([k,3+Math.max(0,dh),GAP]);
      });
      if(a.y>2)for(var s=2;s<=4;s++){
        var hit=at(a.i+d[0]*s,a.j+d[1]*s).find(function(k){return Math.abs(nodes[k].y-a.y)<.1;});
        if(hit!==undefined){if(!tagSolid((a.x+nodes[hit].x)/2,a.y,(a.z+nodes[hit].z)/2,.33))a.to.push([hit,s+1,GAP]);break;}
      }
    });
  });
  nav={map:m,h:h,N:N,nodes:nodes,cells:cells,far:mkField(nodes.length),near:mkField(nodes.length),t:-9,who:null};
  /* room = how much there is to run to from here: little in a corner */
  nodes.forEach(function(a,n){
    search(nav.near,n,4.5);a.room=nav.near.seen.length;
  });
  var most=nodes.reduce(function(v,a){return Math.max(v,a.room);},1);
  nodes.forEach(function(a){a.room/=most;});
  return nav;
}
/* the graph of the arena in play; made during the countdown, see applyRound */
export function potatoNav(){return nav&&nav.map===tagMap?nav:build();}

/* ---- shortest ways from one node ---- */
function mkField(n){return {cost:new Float64Array(n).fill(Infinity),from:new Int32Array(n),kind:new Uint8Array(n),seen:[],start:-1};}
var heap=[];
function push(k,f){
  var i=heap.length;heap.push([f,k]);
  while(i){var p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;var t=heap[p];heap[p]=heap[i];heap[i]=t;i=p;}
}
function pop(){
  var top=heap[0],last=heap.pop();if(!heap.length)return top;
  heap[0]=last;
  for(var i=0;;){
    var l=2*i+1,m=i;
    if(l<heap.length&&heap[l][0]<heap[m][0])m=l;
    if(l+1<heap.length&&heap[l+1][0]<heap[m][0])m=l+1;
    if(m===i)break;
    var t=heap[m];heap[m]=heap[i];heap[i]=t;i=m;
  }
  return top;
}
/* may(node, cost): false = do not go there */
function search(f,start,max,may){
  var nodes=nav.nodes,i;
  for(i=0;i<f.seen.length;i++)f.cost[f.seen[i]]=Infinity;
  f.seen.length=0;f.start=start;heap.length=0;
  f.cost[start]=0;f.from[start]=-1;f.seen.push(start);push(start,0);
  while(heap.length){
    var e=pop(),k=e[1];if(e[0]>f.cost[k])continue;
    var to=nodes[k].to;
    for(i=0;i<to.length;i++){
      var q=to[i][0],c=e[0]+to[i][1];
      if(c>=f.cost[q]||c>max||(may&&!may(q,c)))continue;
      if(f.cost[q]===Infinity)f.seen.push(q);
      f.cost[q]=c;f.from[q]=k;f.kind[q]=to[i][2];push(q,c);
    }
  }
  return f;
}
/* the node a player stands on, or falls to */
function nodeOf(p){
  var h=nav.h,i=Math.floor(p.x+h),j=Math.floor(p.z+h),best=-1,bd=1e9;
  for(var a=-1;a<=1;a++)for(var b=-1;b<=1;b++){
    var x=i+a,z=j+b;if(x<0||z<0||x>=nav.N||z>=nav.N)continue;
    nav.cells[z*nav.N+x].forEach(function(k){
      var n=nav.nodes[k],dy=n.y-p.y,d=Math.hypot(n.x-p.x,n.z-p.z)+(dy>.7?9:Math.abs(dy)*(dy>0?2:.6));
      if(d<bd){bd=d;best=k;}
    });
  }
  return best;
}
/* list of [x, y, z, kind of link leading there] */
function pathTo(f,k){
  var out=[];
  for(;k>=0&&k!==f.start;k=f.from[k]){var n=nav.nodes[k];out.push([n.x,n.y,n.z,f.kind[k]]);}
  return out.reverse();
}
/* ---- walking a path ---- */
function follow(p,b,dt){
  var q=b.path[0],i;
  while(q&&Math.hypot(q[0]-p.x,q[2]-p.z)<(q[3]===WALK?.5:.42)&&Math.abs(p.y-q[1])<.8&&(q[3]===WALK||p.grounded)){b.path.shift();q=b.path[0];b.still=0;}
  if(!q)return null;
  /* cut corners: straight for the furthest of the next points that can be walked to */
  b.cutT-=dt;
  if(b.cutT<=0&&p.grounded){
    b.cutT=.12;
    for(i=0;i<Math.min(b.path.length,9)&&b.path[i][3]===WALK;i++);
    for(i--;i>0;i--)if(walkLine(p.x,p.y,p.z,b.path[i][0],b.path[i][1],b.path[i][2])){b.path.splice(0,i);q=b.path[0];break;}
  }
  var dx=q[0]-p.x,dz=q[2]-p.z,l=Math.max(.01,Math.hypot(dx,dz)),ux=dx/l,uz=dz/l,jump=false,f=1;
  if(q[3]===JUMPS){jump=p.grounded&&l<1.7&&q[1]>p.y+.3;f=p.grounded?1:Math.min(1,l*2);}
  else if(q[3]===GAP){
    jump=p.grounded&&l>1.2&&(tagGround(p.x+ux*.3,p.y,p.z+uz*.3)||0)<p.y-.4;
    if(!p.grounded)f=Math.min(1,l*2);
  }
  /* pushed off the path or stuck behind someone: hop, then think again */
  b.still=p.speed<.8?b.still+dt:0;
  if(b.still>.45){b.still=0;b.think=0;b.path=[];jump=p.grounded;}
  return [ux*f,uz*f,jump];
}
/* the holder's distance to everything, shared by all bots */
function field(h){
  if(nav.who!==h.id||now()-nav.t>.16){nav.who=h.id;nav.t=now();search(nav.far,nodeOf(h),1e9);}
  return nav.far;
}
export function potatoBot(p,dt,d){
  potatoNav();
  var b=p.pb;
  if(!b)b=p.pb={path:[],think:rnd(0,.3),cutT:0,still:0,goal:-1,idle:0,aim:0,hop:0};
  var h=G.holder?players.get(G.holder):null;
  if(h&&!h.alive)h=null;
  b.think-=dt;
  throwAt(p,b,h,dt,d);
  if(h===p){giveBot(p,b,dt,d.give);return chase(p,b,dt,d);}
  return flee(p,b,h,dt,d);
}
/* in the middle of a jump: stick to it. The nearest spot is then the ground below, and a new
   way from there would turn the bot around in the air */
function leaping(p,b){return !p.grounded&&b.path.length>0&&(b.path[0][3]===JUMPS||b.path[0][3]===GAP);}
function preyOf(p){
  var f=field(p),prey=null,bw=1e9;
  /* until the potato can be passed on, leave the giver for last: two bots glued together
     would both go out in the blast */
  aliveList().forEach(function(q){
    if(q===p)return;
    var k=nodeOf(q),w=Math.min(f.cost[k],99)+(q.id===G.giver&&G.passCd>0?200:0)-(q.id===p.pb.prey?1.5:0)-(q.stunT>0?3:0);
    if(w<bw){bw=w;prey=q;}
  });
  return prey;
}
function chase(p,b,dt,d){
  var prey=b.prey&&players.get(b.prey);
  if((b.think<=0&&!leaping(p,b))||!prey||!prey.alive){
    b.think=d.br*rnd(.4,.8);
    prey=preyOf(p);if(!prey)return [0,0,false];
    b.prey=prey.id;b.path=[];
  }
  var dx=prey.x-p.x,dz=prey.z-p.z,l=Math.max(.01,Math.hypot(dx,dz)),dy=prey.y-p.y;
  /* in the open: straight at where it is going, no path needed */
  if(l<9&&Math.abs(dy)<1&&walkLine(p.x,p.y,p.z,prey.x,prey.grounded?prey.y:p.y,prey.z)){
    b.path=[];
    var lead=Math.min(.45,l/9),x=dx+prey.vx*lead,z=dz+prey.vz*lead,m=Math.max(.01,Math.hypot(x,z));
    if(l<2.6)return [dx/l,dz/l,p.grounded&&dy>.5];
    return [x/m,z/m,false];
  }
  if(l<1.7&&dy>.4&&dy<1.7)return [dx/l,dz/l,p.grounded];     /* up on a wall or a crate */
  if(!b.path.length){
    /* the first point may lie behind: we have moved on since the search */
    b.path=pathTo(field(p),nodeOf(prey));
    if(!b.path.length)return [dx/l,dz/l,false];
  }
  return follow(p,b,dt)||[dx/l,dz/l,false];
}
function flee(p,b,h,dt,d){
  if((b.think<=0&&!leaping(p,b))||(!b.path.length&&b.idle<=0)){
    b.think=d.br*rnd(.6,1.2);
    var me=nodeOf(p),f=h?field(h):null,away=f?f.cost[me]:1e9;
    var late=h&&G.fuse<3.5,scared=h&&(away<13||(late&&tagUnder(h.y)===tagUnder(p.y)&&Math.hypot(h.x-p.x,h.z-p.z)<BLAST+3));
    if(!scared){
      b.scared=false;
      if(!b.path.length)stroll(p,b,me,f);
    }else{
      b.scared=true;b.idle=0;
      var slow=1.18*holdBoost(),best=me,bs=-1e9;           /* how much faster the holder is */
      if(!h.bot)slow=HOLDSPD*holdBoost()/d.bs;
      var g=search(nav.near,me,11,function(k,c){return f.cost[k]>c*slow+.6;});
      g.seen.forEach(function(k){
        var n=nav.nodes[k],e=Math.hypot(n.x-h.x,n.z-h.z,n.y-h.y);
        if(tagUnder(n.y)!==tagUnder(h.y))e=99;                /* the blast stays on its side of the ground */
        var v=Math.min(f.cost[k],26)-g.cost[k]*.35+n.room*3.5+rnd(0,d.br*5);
        if(late)v-=Math.max(0,BLAST+1.5-e)*4;
        if(b.goal>=0&&Math.hypot(n.x-nav.nodes[b.goal].x,n.z-nav.nodes[b.goal].z)<1.6)v+=2;   /* no dithering */
        if(v>bs){bs=v;best=k;}
      });
      b.goal=best;b.path=pathTo(g,best);
      if(!b.path.length){                                 /* cornered: dodge past */
        var a=Math.atan2(p.x-h.x,p.z-h.z)+(Math.random()<.5?1:-1)*rnd(.6,1.5);
        b.path=[[clamp(p.x+Math.sin(a)*2.5,1-nav.h,nav.h-1),p.y,clamp(p.z+Math.cos(a)*2.5,1-nav.h,nav.h-1),WALK]];
        b.hop=Math.random()<.35?1:0;
      }
    }
  }
  if(b.idle>0){b.idle-=dt;return [0,0,false];}
  if(!b.path.length)return [0,0,false];
  var w=follow(p,b,dt);if(!w)return [0,0,false];
  if(b.hop&&p.grounded){b.hop=0;w[2]=true;}
  if(!b.scared){w[0]*=.6;w[1]*=.6;}
  return w;
}
/* safe for now: fetch a rock, or wander about */
function stroll(p,b,me,f){
  var g=search(nav.near,me,p.rock?9:16,f&&function(k,c){return f.cost[k]>8+c*.5;}),best=-1,bc=1e9;
  if(!p.rock)rockSpots().forEach(function(r){
    var k=nodeOf(r);if(k>=0&&g.cost[k]<bc){bc=g.cost[k];best=k;}
  });
  if(best<0){
    var far=g.seen.filter(function(k){return g.cost[k]>3;});
    if(!far.length){b.idle=.4;return;}
    best=pick(far);
    if(Math.random()<.3)b.idle=rnd(.3,1);
  }
  b.goal=best;b.path=pathTo(g,best);
}
/* ---- rocks: the holder throws at its prey, the others at a holder who comes close ---- */
function throwAt(p,b,h,dt,d){
  var t=p.rock&&h?(h===p?players.get(b.prey):h):null;
  if(!t||!t.alive||t.stunSafe>0){b.aim=0;return;}
  var dx=t.x-p.x,dy=t.y-p.y,dz=t.z-p.z,l=Math.hypot(dx,dz);
  if(l<2||l>(h===p?10:8)||!tagClear(p.x,p.y+1.5,p.z,t.x,t.y+1.1,t.z)){b.aim=0;return;}
  /* seen for long enough to react and take aim */
  b.aim+=dt;if(b.aim<d.rock.wait)return;
  b.aim=-rnd(.5,1.5);
  var s=Math.hypot(l,dy)/ROCK_V,off=d.rock.off*Math.PI/180;
  dx+=t.vx*s;dz+=t.vz*s;
  l=Math.hypot(dx,dz);
  var yaw=Math.atan2(dx,dz)+rnd(-off,off),pit=Math.atan2(dy-.55+GRAV*.5*.5*s*s,l)+rnd(-off,off)*.5;
  rockThrow(p,yaw,pit);
}
