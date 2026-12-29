/* party2p — the Floor is Lava tower, generated from the round's seed
   The climb is cut into two to four floors. Each floor ends on a plaza straight above
   the island, where everyone meets again; the last plaza is the summit. Between two
   plazas run two or four routes of floating pads. One route is generated and the others
   are the same one turned around the middle, so all are equally long and equally hard.
   Every floor rolls its own number of routes and its own shape, see SHAPES.
   What a pad must meet:
     * headroom: it may only hang above another pad, or above the path of a jump, if it
       is at least HEAD higher. HEAD is the jump apex plus the body plus the slab, so a
       full jump never touches anything overhead;
     * reach: the gap to it, edge to edge, is capped by reachFor(rise), the distance the
       real JUMP/GRAV arc covers at walking speed, minus a margin: SAFE, or for a hard hop
       HARD, which wants a run-up and a jump from the edge;
     * no cutting: pads two hops apart are too far from each other to skip the one between.
   A route that gets stuck backs up and tries again. Everything comes from the seeded rng
   and positions are rounded, so every client builds the same tower. */
import {DIFFS,MODES,LAVA_START,LAVA_LIMIT,JUMP,GRAV,SPD} from './constants.js';
import {mulberry32,clamp} from './utils.js';

const ISLAND=11,SUMMIT=7,PLAZA=[6,7.4],     /* widths in metres */
      PAD=[2.4,3.5],REST=[4.2,4.8],         /* REST: one wide pad halfway up a long floor */
      RISE=.74,                             /* metres up per hop, about */
      FLOOR=6,                              /* fewest hops from one plaza to the next */
      SAFE=.55,HARD=.25,HARD_CHANCE=.3,
      SKIP=3.4,                             /* gap that can't be jumped when it is two hops up */
      BODY=.5,HEAD=JUMP*JUMP/(2*GRAV)+1.6+.6+.1;
/* near/far = metres from the middle the route likes to be; turn = after how many hops it
   doubles back, 0 for never; loose = how much it strays, in radians */
const SHAPES=[
  {name:'spiral',near:8.5,far:12,turn:0,loose:.35},
  {name:'wide',near:12,far:16.5,turn:0,loose:.45},
  {name:'zigzag',near:8,far:16,turn:3,loose:.5},
  {name:'wander',near:7.5,far:16.5,turn:0,loose:1.3}
];

/* Horizontal distance covered while rising dh, at walking speed, with the .28 landing
   tolerance groundAt() grants */
function reachFor(dh){
  var disc=JUMP*JUMP-2*GRAV*dh;
  return disc<=0?0:SPD*(JUMP+Math.sqrt(disc))/GRAV+.28;
}
/* edge to edge */
function gapOf(a,b){
  return Math.hypot(Math.max(0,Math.abs(a.x-b.x)-(a.w+b.w)/2),Math.max(0,Math.abs(a.z-b.z)-(a.d+b.d)/2));
}
/* o turned a quarter circle n times around the middle */
function turned(o,n){
  var c=Object.assign({},o),x;
  for(;n>0;n--){x=c.x;c.x=-c.z;c.z=x;x=c.w;c.w=c.d;c.d=x;}
  return c;
}
function over(o,x,z,w,d,room){return Math.abs(o.x-x)<(o.w+w)/2+room&&Math.abs(o.z-z)<(o.d+d)/2+room;}
/* does pad o hang in the way of a jump from a to b? */
function blocks(o,a,b){
  if(o===a||o===b||o.h<=a.h+.05||o.h>=a.h+HEAD)return false;
  var w=Math.min(a.w,b.w),d=Math.min(a.d,b.d);
  for(var i=0;i<=8;i++)if(over(o,a.x+(b.x-a.x)*i/8,a.z+(b.z-a.z)*i/8,w,d,BODY))return true;
  return false;
}
function round(v){return Math.round(v*100)/100;}

/* the pads of the tower: {x,z,w,d,h,t,kind}; t = 0 at the island to 1 at the summit;
   kind = base, ramp, rest, plaza or summit */
export function lavaPlatforms(seed){
  var rng=mulberry32((seed>>>0)||((Math.random()*4294967295)>>>0)),best=null;
  for(var n=0;n<60;n++){
    var c=tower(rng);
    if(!best||c.done||c.pads.length>best.pads.length)best=c;
    if(c.done)break;
  }
  var top=best.pads.reduce(function(a,b){return b.h>a.h?b:a;});
  top.kind='summit';
  best.pads.forEach(function(o){o.t=o.h/top.h;});
  return best.pads;
}
/* one attempt: {pads, done: it reached the summit} */
function tower(rng){
  function between(a,b){return a+rng()*(b-a);}
  /* above the highest lava line of any difficulty, so the summit stays dry all round */
  var rise=0;
  for(var k in DIFFS)rise=Math.max(rise,DIFFS[k].rise);
  var top=LAVA_START+rise*MODES.lava.time+1.2+rng()*.6;
  var base={x:0,z:0,w:ISLAND,d:ISLAND,h:.5,kind:'base'},P=[base],jumps=[];
  var hops=Math.round((top-base.h)/RISE),floors=2+Math.floor(rng()*3),left=hops,last=-1;
  for(var f=0;f<floors;f++){
    /* fewer hops than FLOOR would hang a plaza too low over the last one */
    var many=f===floors-1?left:clamp(Math.round(left/(floors-f)+between(-1.4,1.4)),FLOOR,left-FLOOR*(floors-1-f));
    left-=many;
    var w=round(f===floors-1?SUMMIT:between(PLAZA[0],PLAZA[1]));
    var plaza={x:0,z:0,w:w,d:w,h:f===floors-1?top:base.h+many*(top-.5)/hops,kind:f===floors-1?'summit':'plaza'};
    P.push(plaza);
    for(var tries=0,ok=false;tries<12&&!ok;tries++){
      var s;do s=Math.floor(rng()*SHAPES.length);while(s===last);     /* never the same shape twice in a row */
      ok=route(rng,P,jumps,base,plaza,many,SHAPES[s],rng()<.5?4:2);
    }
    if(!ok){P.pop();return {pads:P,done:false};}
    last=s;base=plaza;
  }
  return {pads:P,done:true};
}
/* Fill in one floor: `ways` routes of many-1 pads each from plaza `from` to plaza `to`.
   Adds to P and jumps, or leaves them as they were and answers false. */
function route(rng,P,jumps,from,to,many,shape,ways){
  function between(a,b){return a+rng()*(b-a);}
  var P0=P.length,J0=jumps.length,quarter=4/ways,budget=260,i;
  /* uneven steps that add up to exactly the height of the floor */
  var up=[],sum=0;
  for(i=0;i<many;i++){up.push(between(.62,.86));sum+=up[i];}
  up=up.map(function(u){return u*(to.h-from.h)/sum;});
  if(Math.max.apply(null,up)>.92)return false;
  var restAt=many>=10?Math.round(many/2):-1,spin=rng()<.5?1:-1,start=between(0,Math.PI*2);

  /* set = the same pad on every route, prev = the pads they are jumped to from. All are
     checked: the floor below may repeat itself fewer times around than this one */
  function fits(set,prev,isLast){
    var all=P.concat(set);
    return set.every(function(c,q){
      if(Math.max(Math.abs(c.x)+c.w/2,Math.abs(c.z)+c.d/2)>LAVA_LIMIT-.5)return false;
      for(var i=0;i<all.length;i++){
        var o=all[i],dh=Math.abs(c.h-o.h);
        if(o===c)continue;
        if(dh<HEAD&&over(o,c.x,c.z,c.w,c.d,o===prev[q]?.1:BODY))return false;
        if(o!==prev[q]&&!(isLast&&o===to)&&dh>.95&&dh<1.61&&gapOf(o,c)<SKIP)return false;
        if(blocks(o,prev[q],c)||(isLast&&blocks(o,c,to)))return false;
      }
      for(i=0;i<jumps.length;i++)if(blocks(c,jumps[i][0],jumps[i][1]))return false;
      return true;
    });
  }
  /* place pad k, then the rest of the route; prev = one per way */
  function step(k,prev){
    if(k===many)return true;
    var a=prev[0],rise=up[k-1],isLast=k===many-1,tail=many-k;     /* tail = jumps left after this pad */
    var side=shape.turn&&Math.floor((k-1)/shape.turn)%2?-spin:spin;
    for(var t=0;t<14;t++){
      if(--budget<0)return false;
      var wide=k===restAt,w=round(wide?between(REST[0],REST[1]):between(PAD[0],PAD[1])),d=wide?w:round(between(PAD[0],PAD[1]));
      var hard=t<8&&rng()<HARD_CHANCE,most=reachFor(rise)-(hard?HARD:SAFE);
      var gap=k===1?between(1.4,2.6):Math.min(hard?between(3.1,4):between(1.6,2.9),most),head;
      if(k===1)head=start+between(-.5,.5);
      else{
        /* along the ring, leaning in or out when it is too far from where it wants to be */
        var r=Math.hypot(a.x,a.z),mid=(shape.near+shape.far)/2,room=(shape.far-shape.near)/2;
        var lean=clamp((r-mid)/room,-1.2,1.2)*.8+between(-shape.loose,shape.loose);
        if(tail<=2)lean=Math.max(lean,between(0,1.3));
        head=Math.atan2(a.x,a.z)+side*(Math.PI/2+lean);
      }
      var sx=Math.sin(head),sz=Math.cos(head),c={x:0,z:0,w:w,d:d,h:a.h+rise,kind:wide?'rest':'ramp'};
      /* slide it out along the heading until the gap is right */
      for(var lo=0,hi=20,n=0;n<16;n++){
        var m=(lo+hi)/2;c.x=a.x+sx*m;c.z=a.z+sz*m;
        if(gapOf(a,c)<gap)lo=m;else hi=m;
      }
      c.x=round(c.x);c.z=round(c.z);
      var home=gapOf(c,to);
      if(isLast?home>reachFor(up[k])-SAFE||home<1.5:home>reachFor(.7)-SAFE+(tail-1)*5)continue;
      var keepP=P.length,keepJ=jumps.length,set=[c];
      for(var q=1;q<ways;q++)set.push(turned(c,q*quarter));
      if(!fits(set,prev,isLast))continue;
      set.forEach(function(o,q){P.push(o);jumps.push([prev[q],o]);if(isLast)jumps.push([o,to]);});
      if(step(k+1,set))return true;
      P.length=keepP;jumps.length=keepJ;
    }
    return false;
  }
  var bases=[];
  for(i=0;i<ways;i++)bases.push(from);
  if(step(1,bases))return true;
  P.length=P0;jumps.length=J0;
  return false;
}
