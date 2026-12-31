/* party2p — LAST MAN STANDING bots (host only)
   A bot looks around a few times a second, picks one thing to do (get inside the
   zone, fight, heal, fetch loot, roam) and walks there along a path over a grid of
   1 m cells, so it finds doorways and goes round rocks. It only knows what it could
   see or hear: someone in a bush is invisible to it until they shoot.
   Tuning is DIFFS[..].roy:
     dmg   = share of normal damage its bullets do
     aim   = how far off its shots go, in degrees
     react = seconds from seeing someone to the first shot
     sight = metres it notices people at
     push  = how eagerly it goes after fights and noise, 0 to 1
   State is p.rb, made anew each round. */
import {twistSight,beanSize} from './twist.js';
import {DIFFS} from './constants.js';
import {clamp,rnd,pick,turnTo} from './utils.js';
import {heapPush,heapPop} from './heap.js';
import {S,G,players,aliveList,LOW} from './state.js';
import {stepPlayer} from './sim.js';
import {crouchStep} from './slide.js';
import {map,heightAt,solidAt,clearLine,zoneAt,HALF} from './royale-map.js';
import {GUNS,STOCK,stockReach,items,heldGun,eyeY,shoot,stockHit,startHeal,startReload,wants,hiddenFrom} from './royale.js';
import {ATTACH} from './attach.js';
import {mates} from './teams.js';

/* ---- path grid ---- */
var N=0,H=0,grid=null,gridFor=null;         /* N cells across, H = half of that; follows the size of the island */
var cost,from,stamp,run=0,heap=[],planned=false;
function nav(){
  if(gridFor===map)return grid;
  var n=HALF*2-16;
  if(n!==N){N=n;H=N/2;cost=new Float32Array(N*N);from=new Int32Array(N*N);stamp=new Uint32Array(N*N);}
  grid=new Uint8Array(N*N);                /* 1 = blocked */
  for(var j=0;j<N;j++)for(var i=0;i<N;i++){
    var x=i-H+.5,z=j-H+.5;
    grid[j*N+i]=heightAt(x,z)<-1.1||solidAt(x,z,.34)?1:0;
  }
  gridFor=map;return grid;
}
/* plan ahead: building the grid takes a moment, better during the countdown */
export function prepareBots(){nav();}
function cell(x,z){
  var i=Math.floor(x+H),j=Math.floor(z+H);
  return i<0||j<0||i>=N||j>=N?-1:j*N+i;
}
function open(x,z){nav();var k=cell(x,z);return k>=0&&!grid[k];}
/* the free cell nearest to a point */
function near(x,z){
  var k=cell(x,z);if(k>=0&&!grid[k])return k;
  var best=-1,bd=1e9;
  for(var a=-3;a<=3;a++)for(var b=-3;b<=3;b++){
    k=cell(x+a,z+b);if(k<0||grid[k])continue;
    var d=a*a+b*b;if(d<bd){bd=d;best=k;}
  }
  return best;
}
function straight(ax,az,bx,bz){
  var l=Math.hypot(bx-ax,bz-az),n=Math.ceil(l/.35);
  for(var i=1;i<=n;i++)if(!open(ax+(bx-ax)*i/n,az+(bz-az)*i/n))return false;
  return true;
}
var DI=[1,-1,0,0,1,1,-1,-1],DJ=[0,0,1,-1,1,-1,1,-1];
function findPath(ax,az,bx,bz){
  nav();
  var a=near(ax,az),b=near(bx,bz),k,c;if(a<0||b<0)return null;
  var ti=b%N,tj=(b/N)|0;
  function far(k){var x=Math.abs(k%N-ti),y=Math.abs(((k/N)|0)-tj);return Math.max(x,y)+.414*Math.min(x,y);}
  run++;heap.length=0;stamp[a]=run;cost[a]=0;from[a]=-1;heapPush(heap,far(a),a);
  for(var seen=0;heap.length&&seen<N*N*.45;seen++){
    k=heapPop(heap)[1];if(k===b)break;
    var i=k%N,j=(k/N)|0;
    for(var n=0;n<8;n++){
      var x=i+DI[n],y=j+DJ[n];if(x<0||y<0||x>=N||y>=N)continue;
      var q=y*N+x;if(grid[q])continue;
      if(n>3&&(grid[j*N+x]||grid[y*N+i]))continue;   /* no squeezing past corners */
      c=cost[k]+(n>3?1.414:1);
      if(stamp[q]===run&&cost[q]<=c)continue;
      stamp[q]=run;cost[q]=c;from[q]=k;heapPush(heap,c+far(q),q);
    }
  }
  if(stamp[b]!==run)return null;
  var out=[[bx,bz]];
  if(!open(bx,bz))out=[];
  for(k=b;k>=0&&k!==a;k=from[k])out.push([k%N-H+.5,((k/N)|0)-H+.5]);
  return out.reverse();
}
/* direction to walk to get to (x,z); [0,0] once there */
function walk(p,b,x,z,dt){
  var l=Math.hypot(x-p.x,z-p.z);
  if(l<.5){b.path=null;return [0,0];}
  if(!b.path||Math.hypot(b.tx-x,b.tz-z)>2||b.pathT<=0){
    if(l<14&&straight(p.x,p.z,x,z))b.path=[[x,z]];
    else if(!planned){planned=true;b.path=findPath(p.x,p.z,x,z)||null;if(!b.path){b.goalT=0;b.bad=(b.bad||0)+1;}}
    if(b.path){b.tx=x;b.tz=z;b.pathT=5;}
  }
  b.pathT-=dt;
  if(!b.path||!b.path.length)return [0,0];
  /* cut corners: head for the furthest of the next few points in a straight line */
  b.cutT-=dt;
  if(b.cutT<=0){
    b.cutT=.12;
    for(var n=Math.min(b.path.length-1,9);n>0;n--)if(straight(p.x,p.z,b.path[n][0],b.path[n][1])){b.path.splice(0,n);break;}
  }
  var q=b.path[0],dx=q[0]-p.x,dz=q[1]-p.z,d=Math.hypot(dx,dz);
  if(d<.35&&b.path.length>1){b.path.shift();return walk(p,b,x,z,0);}
  return d<.01?[0,0]:[dx/d,dz/d];
}
/* the free way closest to (dx,dz) for a step of about a metre: not into a wall, nor into anyone.
   [0,0] when boxed in */
var FAN=[0,.5,1,1.6,2.2,2.8];
function freeWay(p,b,dx,dz){
  var l=Math.hypot(dx,dz);if(l<.01)return [0,0];
  dx/=l;dz/=l;
  var by=aliveList().filter(function(q){return q!==p&&Math.hypot(q.x-p.x,q.z-p.z)<2;});
  for(var i=0;i<FAN.length;i++)for(var k=b.side;;k=-k){
    var c=Math.cos(FAN[i]),n=Math.sin(FAN[i])*k,x=dx*c-dz*n,z=dz*c+dx*n;
    if(open(p.x+x*1.1,p.z+z*1.1)&&!by.some(function(q){
      var ex=q.x-p.x,ez=q.z-p.z,m=ex*x+ez*z;
      return m>0&&Math.hypot(ex,ez)<1.3&&m>.6*Math.hypot(ex,ez);
    }))return [x,z];
    if(k!==b.side||!i)break;
  }
  return [0,0];
}
/* whoever stands against p, or nearly */
function touching(p){
  var best=null,bd=1.25;
  aliveList().forEach(function(q){
    var l=Math.hypot(q.x-p.x,q.z-p.z);
    if(q!==p&&l<bd&&Math.abs(q.y-p.y)<1.3){bd=l;best=q;}
  });
  return best;
}
/* back into the zone. At the very end everyone wants the same spot: circle it instead of
   standing against each other */
function toZone(p,b,z,dt){
  var l=Math.hypot(z.x-p.x,z.z-p.z);
  if(l>2.5||!touching(p))return walk(p,b,z.x,z.z,dt);
  var ux=(z.x-p.x)/Math.max(.1,l),uz=(z.z-p.z)/Math.max(.1,l),go=clamp(l-.9,-1,1);
  b.path=null;
  return freeWay(p,b,ux*go-uz*b.side*.8,uz*go+ux*b.side*.8);
}
/* fists, or a gun without a single bullet, and someone close. A gun or ammo on the ground comes first;
   else circle them, a step in and a step back, close enough to hit. Two bots do each other
   little harm like that, so after a few seconds they leave it and walk on */
function brawl(p,b,t,tl,dt){
  b.stand=false;b.brawlT+=dt;
  if(t.bot&&b.brawlT>b.brawlMax){
    b.brawlT=0;b.brawlMax=rnd(2.5,5);b.shun=t;b.shunT=rnd(4,7);b.tgt=null;b.seen=0;b.goal=null;b.path=null;
    return freeWay(p,b,p.x-t.x,p.z-t.z);
  }
  var gun=null,gd=5;
  items.forEach(function(o){
    var l=Math.hypot(o.x-p.x,o.z-p.z);
    if((o.t==='ammo'||GUNS[o.t]&&o.m+o.s>0)&&l<gd&&wants(p,o)){gd=l;gun=o;}
  });
  if(gun)return walk(p,b,gun.x,gun.z,dt);
  if(tl>2.2)return walk(p,b,t.x,t.z,dt);
  if(b.sideT<=0){b.sideT=rnd(.4,.9);b.ring=b.ring>1.6?1.35:1.85;if(Math.random()<.4)b.side*=-1;}
  var ux=(t.x-p.x)/Math.max(.1,tl),uz=(t.z-p.z)/Math.max(.1,tl),go=clamp((tl-b.ring)*3,-1,1);
  b.path=null;
  return freeWay(p,b,ux*go-uz*b.side*.7,uz*go+ux*b.side*.7);
}
/* ---- senses ---- */
function sees(p,q,d,b){
  /* busy finding a gun at first, so nobody is hunted down in the opening seconds */
  var l=Math.hypot(q.x-p.x,q.z-p.z),far=d.sight*clamp(.3+G.zt/45,0,1)*twistSight()*(q.cr===1&&b.tgt!==q?.7:1),ey=eyeY(p),k=beanSize();   /* crouched is harder to notice */
  if(l>(q.r.reveal>0?far*1.3:far)||hiddenFrom(q,p))return false;
  if(l>7&&b.tgt!==q){                      /* not behind its back */
    var a=Math.atan2(q.x-p.x,q.z-p.z)*180/Math.PI,o=Math.abs(turnTo(b.yaw,a));
    if(o>75)return false;
  }
  return clearLine(p.x,ey,p.z,q.x,q.y+(1-.3*q.low)*k,q.z)||clearLine(p.x,ey,p.z,q.x,q.y+(1.6-LOW*q.low)*k,q.z);
}
export function botHurt(p,by){
  var b=p.rb;if(!b)return;
  b.lostT=0;b.last=[by.x,by.z];b.turnT=.8;   /* turns to where it came from */
  if(!b.tgt)b.seen=-.15;
}
/* hit by a shotgun: its aim is thrown off for about a second. k = 1 for a full blast */
export function botPunch(p,k){
  var b=p.rb;if(!b)return;
  b.punch=Math.min(1.2,b.punch+k);b.yaw+=(Math.random()<.5?-1:1)*rnd(12,24)*k;b.restT=Math.max(b.restT,.35*k);
}
/* a team round: someone hurt q, so the armed bots near q on the same team go after them */
export function botsHelp(q,by){
  players.forEach(function(p){
    var b=p.rb;if(!p.bot||!p.alive||!b||b.tgt||!mates(p,q)||!heldGun(p)||(b.kind==='help'&&b.goalT>5))return;
    if(Math.hypot(q.x-p.x,q.z-p.z)>35)return;
    b.goal=[by.x+rnd(-3,3),by.z+rnd(-3,3)];b.goalT=8;b.kind='help';b.wait=0;b.last=[by.x,by.z];b.turnT=.8;
  });
}
/* who p stays close to in a team round: the nearest real player on its team, else the first bot of it */
function leader(p){
  var pals=aliveList().filter(function(q){return mates(p,q);}),real=pals.filter(function(q){return !q.bot;});
  function far(q){return Math.hypot(q.x-p.x,q.z-p.z);}
  if(real.length)return real.sort(function(a,b){return far(a)-far(b);})[0];
  var first=pals.reduce(function(a,q){return q.id<a.id?q:a;},p);
  return first===p?null:first;
}
/* a gunshot carries: some come to look. far = metres it can be heard */
export function botsHear(who,far){
  players.forEach(function(p){
    var b=p.rb;if(!p.bot||!p.alive||!b||p===who||b.tgt)return;
    var l=Math.hypot(who.x-p.x,who.z-p.z);
    if(mates(p,who))return;                 /* no need to look who that was, see botsHelp */
    if(l<far&&Math.random()<DIFFS[S.diff].roy.push*.12){b.goal=[who.x+rnd(-5,5),who.z+rnd(-5,5)];b.goalT=9;b.kind='noise';}
  });
}
function pickGoal(p,b,d){
  var r=p.r,z=zoneAt(G.zt+9),best=null,bs=0,armed=r.slots[0]||r.slots[1],lead=armed?leader(p):null;
  items.forEach(function(o){
    if(ATTACH[o.t]||!wants(p,o))return;     /* attachments only if it happens to walk over one */
    var l=Math.hypot(o.x-p.x,o.z-p.z);
    if(lead&&l>8&&Math.hypot(o.x-lead.x,o.z-lead.z)>14)return;   /* stay with the team */
    if(l>(armed?38:90)||Math.hypot(o.x-z.x,o.z-z.z)>z.r-1)return;
    var s=heldGun(p),v=GUNS[o.t]?(armed?(o.t==='pistol'?12:30):100):o.t==='med'?(r.hp<60?90:26):(s&&s.s<GUNS[s.g].mag?50:8);
    v=v/(6+l)*rnd(.8,1.2);
    if(v>bs){bs=v;best=o;}
  });
  b.wait=0;
  if(best){b.goal=[best.x,best.z];b.kind='loot';b.item=best.i;b.goalT=16;return;}
  /* roam: now and then to a bush, and lie low there */
  if(!lead&&Math.random()<.3){
    var bu=map.bushes.filter(function(o){return Math.hypot(o.x-z.x,o.z-z.z)<z.r-2&&Math.hypot(o.x-p.x,o.z-p.z)<30;});
    if(bu.length){bu=pick(bu);b.goal=[bu.x,bu.z];b.kind='hide';b.goalT=14;b.wait=rnd(2,6)*(1.4-d.push);return;}
  }
  for(var t=0;t<12;t++){
    var a=rnd(0,6.283),c=lead||p,l=lead?rnd(2.5,9):rnd(8,30),x=c.x+Math.sin(a)*l,q=c.z+Math.cos(a)*l;
    if(Math.hypot(x-z.x,q-z.z)<Math.max(1,z.r*.85)&&open(x,q)){b.goal=[x,q];break;}
    b.goal=[z.x,z.z];
  }
  b.kind='roam';b.goalT=lead?3.5:12;b.wait=rnd(0,1.2);
}
function look(p,b,d){
  var best=null,bs=1e9;
  aliveList().forEach(function(q){
    if(q===p||!q.r||mates(p,q)||(q===b.shun&&b.shunT>0)||!sees(p,q,d,b))return;
    var l=Math.hypot(q.x-p.x,q.z-p.z)-(q===b.tgt?8:0);
    if(l<bs){bs=l;best=q;}
  });
  if(best){
    if(best!==b.tgt){b.tgt=best;b.seen=Math.min(0,b.seen);}
    b.last=[best.x,best.z];b.lostT=0;b.sees=true;
  }else{
    b.sees=false;
    if(b.tgt&&(!b.tgt.alive||b.lostT>1.6)){
      if(b.tgt.alive&&Math.random()<d.push){b.goal=b.last.slice();b.goalT=7;b.kind='chase';b.wait=0;}
      b.tgt=null;b.seen=0;
    }
  }
}
export function botsTick(){planned=false;}
/* one bot, one step of dt */
export function royaleBot(p,dt){
  var r=p.r,D=DIFFS[S.diff],d=D.roy,b=p.rb;if(!r||!map)return;
  if(!b)b=p.rb={yaw:p.yaw,pitch:0,tgt:null,seen:0,lostT:9,last:null,sees:false,lookT:rnd(0,.3),goal:null,goalT:0,wait:0,
    path:null,pathT:0,cutT:0,tx:0,tz:0,side:Math.random()<.5?-1:1,sideT:0,burst:0,restT:0,turnT:0,punch:0,stockT:0,stuckT:0,sx:p.x,sz:p.z,hop:false,kind:'',duck:false,slideT:rnd(2,6),
    brawlT:0,brawlMax:rnd(2.5,5),ring:1.35,shun:null,shunT:0,asideT:0,aside:null};
  b.lookT-=dt;b.lostT+=dt;b.goalT-=dt;b.restT-=dt;b.turnT-=dt;b.sideT-=dt;b.stockT-=dt;b.shunT-=dt;b.asideT-=dt;b.punch=Math.max(0,b.punch-dt);
  if(b.lookT<=0){b.lookT=rnd(.14,.26);look(p,b,d);}
  if(b.sees)b.seen+=dt;
  var t=b.tgt,s=heldGun(p),z=zoneAt(G.zt+3.5*map.size),out=Math.hypot(p.x-z.x,p.z-z.z)>Math.max(.5,z.r-1.5),dir=[0,0],pace=1,want=null,pitch=0;
  /* the better gun for the distance */
  if(r.slots[0]&&r.slots[1]&&r.relT<=0&&r.shotT<=0){
    var dist=t?Math.hypot(t.x-p.x,t.z-p.z):18,o=r.slots[1-r.cur];
    if(o&&fit(o,dist)>fit(s,dist)+.25){r.cur=1-r.cur;r.shotT=.35;s=o;}
  }
  var loaded=s&&(s.m>0||s.s>0);
  if(loaded){b.brawlT=0;b.shunT=0;}         /* found a gun: nobody to walk away from any more */
  if(t){
    var tl=Math.hypot(t.x-p.x,t.z-p.z);
    if(b.sees||b.lostT<.6){
      want=Math.atan2(t.x-p.x,t.z-p.z)*180/Math.PI;
      pitch=Math.atan2(t.y+(.95-.28*t.low)*beanSize()-eyeY(p),Math.max(.3,tl))*180/Math.PI;
    }
    if(out)dir=toZone(p,b,z,dt);
    else if(!loaded){
      /* no gun: grab one, or swing if there is no getting away */
      if(tl<4){dir=brawl(p,b,t,tl,dt);if(!b.tgt)t=want=null;}
      else{if(!b.goal||b.goalT<=0||b.kind!=='loot')pickGoal(p,b,d);dir=walk(p,b,b.goal[0],b.goal[1],dt);want=null;}
    }else{
      /* sidestep, and keep the distance the gun likes */
      if(b.sideT<=0){b.sideT=rnd(.5,1.5);b.side=Math.random()<.5?-1:1;b.stand=Math.random()<.35*(1.2-d.push);b.duck=b.stand&&Math.random()<.6;}
      var ux=(t.x-p.x)/Math.max(.1,tl),uz=(t.z-p.z)/Math.max(.1,tl),like=s.g==='shotgun'?6:s.g==='sniper'?32:s.g==='rifle'?18:s.g==='battle'?24:s.g==='smg'?8:12;
      if(!b.sees&&b.last)dir=walk(p,b,b.last[0],b.last[1],dt);
      else{
        var go=clamp((tl-like)/6,-1,1)*(r.relT>0?-.6:1),dx=ux*go-uz*b.side*.8,dz=uz*go+ux*b.side*.8,l=Math.hypot(dx,dz)||1;
        dx/=l;dz/=l;b.path=null;
        /* right in its face: any way out will do, also past them */
        if(tl<2.5){b.stand=false;var f=freeWay(p,b,dx,dz);dx=f[0];dz=f[1];}
        else if(!open(p.x+dx*1.1,p.z+dz*1.1)){b.side*=-1;b.sideT=.8;dx=-ux*.3;dz=-uz*.3;if(!open(p.x+dx,p.z+dz))dx=dz=0;}
        /* a sniper stops for the shot: on the move it would miss */
        dir=[dx,dz];pace=b.stand||(s.g==='sniper'&&tl>2.5&&r.shotT<.45&&r.relT<=0)?0:.72;
      }
    }
    if(t&&b.sees&&b.seen>d.react&&b.turnT<=.5){
      var off=Math.abs(turnTo(b.yaw,want));
      /* someone right in front of it: now and then a hit with its gun. Not at once, and it often doesn't think of it */
      if(!s||tl>stockReach()-.3)b.stockT=Math.max(b.stockT,rnd(.25,.5));
      else if(b.stockT<=0&&off<35&&r.shotT<=0){
        b.stockT=rnd(.7,1.5)*(1.5-d.push);
        if(Math.random()<.3+.4*d.push&&stockHit(p,want))b.restT=Math.max(b.restT,STOCK.rate);
      }
      if(loaded&&off<14&&b.restT<=0){
        var err=d.aim*(1+t.speed/9)*(1+1.4*Math.exp(-(b.seen-d.react)*1.4))*(tl<6?1.5:1)+9*b.punch;
        if(shoot(p,want,pitch,tl>10,err)){
          if(--b.burst<=0){b.burst=s.g==='rifle'?(rnd(4,8)|0):s.g==='battle'?(rnd(2,4)|0):s.g==='smg'?(rnd(9,18)|0):s.g==='pistol'?(rnd(2,5)|0):1;b.restT=s.g==='rifle'||s.g==='battle'||s.g==='smg'?rnd(.35,.8):s.g==='pistol'?rnd(.25,.6):rnd(.1,.4);}
          else b.restT=s.g==='pistol'?rnd(.05,.18):0;
        }
      }else if(!loaded&&tl<2.1&&off<40&&b.restT<=0&&shoot(p,want,pitch,false,0))b.restT=rnd(.15,.42);
    }
  }else{
    if(s&&s.m<GUNS[s.g].mag*.6)startReload(p);
    if(r.hp<65&&r.kits>0&&b.lostT>2&&r.healT<=0&&r.hurtT>1.5)startHeal(p);
    if(b.turnT>0&&b.last)want=Math.atan2(b.last[0]-p.x,b.last[1]-p.z)*180/Math.PI;
    if(out){dir=toZone(p,b,z,dt);b.goal=null;}
    else if(r.healT>0)dir=[0,0];
    else{
      if(b.goal&&b.kind==='loot'&&!items.some(function(o){return o.i===b.item;}))b.goal=null;
      if(b.goal&&b.kind!=='loot'&&Math.hypot(b.goal[0]-p.x,b.goal[1]-p.z)<1){
        b.wait-=dt;if(b.wait<=0)b.goal=null;
      }
      if(!b.goal||b.goalT<=0)pickGoal(p,b,d);
      dir=walk(p,b,b.goal[0],b.goal[1],dt);
      pace=b.kind==='roam'?.8:1;
    }
  }
  if(want===null&&(dir[0]||dir[1]))want=Math.atan2(dir[0],dir[1])*180/Math.PI;
  /* not getting anywhere: hop, then think again. Against someone, both in each other's way or
     both waiting: a few steps aside first */
  var hop=false;b.stuckT+=dt;
  if(b.stuckT>.7){
    var moved=Math.hypot(p.x-b.sx,p.z-b.sz),who=moved<.35?touching(p):null;
    if(who){
      var a=rnd(-1,1),ax=p.x-who.x,az=p.z-who.z;
      b.aside=freeWay(p,b,ax*Math.cos(a)-az*Math.sin(a),az*Math.cos(a)+ax*Math.sin(a));
      b.asideT=rnd(.4,.9);b.path=null;b.side*=-1;b.hop=false;
    }else if(moved<.35&&(dir[0]||dir[1])&&pace>.3){hop=true;b.path=null;if(b.hop){b.goal=null;b.side*=-1;}b.hop=true;}else b.hop=false;
    b.stuckT=0;b.sx=p.x;b.sz=p.z;
  }
  if(b.asideT>0&&b.aside){dir=b.aside;pace=.72;if(!open(p.x+dir[0]*.8,p.z+dir[1]*.8))b.asideT=0;}
  if(r.healT>0)pace*=.5;
  /* down for a steadier shot, to use a medkit or to lie low; now and then a slide
     to dodge while in a fight, or to get back into the zone */
  b.slideT-=dt;
  var moving=(dir[0]||dir[1])&&pace>.6,slide=p.slT>0||(b.slideT<=0&&moving&&(out||(t&&b.sees&&loaded)));
  if(slide&&p.slT<=0){p.slArm=true;b.slideT=rnd(3,8)*(1.5-d.push);}
  var down=slide||(t?b.duck&&b.stand&&b.sees&&!out:!out&&(r.healT>0||(b.kind==='hide'&&p.hid&&!moving))),bs=D.bs;
  var c=crouchStep(p,dt,down,slide,dir[0],dir[1],hop);
  if(p.cr===2){dir=[p.slx,p.slz];pace=1;}
  if(c)bs*=c;
  stepPlayer(p,dt,dir[0]*pace,dir[1]*pace,hop,bs);
  if(want!==null){
    var turn=turnTo(b.yaw,want),max=(t?300:420)*dt;
    b.yaw+=clamp(turn,-max,max);
  }
  p.yaw=b.yaw;
}
/* how well a gun suits a distance */
function fit(s,l){
  if(!s||s.m+s.s<=0)return 0;
  return s.g==='shotgun'?(l<9?1.2:.2):s.g==='sniper'?(l>24?1.2:.45):s.g==='rifle'?1:s.g==='battle'?(l>9?1.1:.75):s.g==='smg'?(l<14?1.15:.5):.6;
}
