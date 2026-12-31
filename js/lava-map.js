/* party2p — the Floor is Lava tower, generated from the round's seed
   The climb is cut into two to four floors. Each floor ends on a plaza straight above
   the island, where everyone meets again; the last plaza is the summit. Between two
   plazas run two or four routes of floating pads. One route is generated and the others are the
   same one turned around the middle, so all are equally long and equally hard. Every floor
   rolls its own shape, see SHAPES. When the tower stands, extra pads go in beside the ones
   of the routes, at the same height, wherever there is room (Josh, 2026-12-29: too many
   people ended up on the same platform), see widen.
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

const BESIDE={2:4,4:2},CROWD=6,             /* most extra pads beside each pad of a route, with 2 or 4
                                             routes; CROWD on the first two steps, where everybody
                                             is still together */
      ISLAND=11,SUMMIT=7,PLAZA=[6,7.4],     /* widths in metres */
      PAD=[2.4,3.5],REST=[4.2,4.8],         /* REST: one wide pad halfway up a long floor */
      RISE=.74,                             /* metres up per hop, about */
      FLOOR=6,                              /* fewest hops from one plaza to the next */
      SAFE=.55,HARD=.25,HARD_CHANCE=.3,
      SKIP=3.4,                             /* gap that can't be jumped when it is two hops up */
      BODY=.5,HEAD=JUMP*JUMP/(2*GRAV)+1.6+.6+.1;
/* ways = routes. Four only fit if each keeps to its own quarter; a spiral takes two.
   near/far = metres from the middle the route likes to be; turn = after how many hops it
   doubles back, 0 for never; loose = how much it strays, in radians */
const SHAPES=[
  {name:'spiral',ways:2,near:8.5,far:12,turn:0,loose:.35},
  {name:'wide',ways:2,near:12,far:16.5,turn:0,loose:.45},
  {name:'zigzag',ways:4,near:8,far:16,turn:2,loose:.8},
  {name:'wander',ways:4,near:7.5,far:16.5,turn:0,loose:1.3}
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
/* Does pad o hang in the way of a jump from a to b? The jump starts or ends at the near side
   of a plaza. A pad no higher than b only has to be beside the path, not clear of it. */
function blocks(o,a,b){
  if(o===a||o===b||o.h<=a.h+.05||o.h>=a.h+HEAD)return false;
  var w=Math.min(a.w,b.w),d=Math.min(a.d,b.d),room=o.h<=b.h+.05?.1:BODY,p=side(a,b,w,d),q=side(b,a,w,d);
  for(var i=0;i<=8;i++)if(over(o,p[0]+(q[0]-p[0])*i/8,p[1]+(q[1]-p[1])*i/8,w,d,room))return true;
  return false;
}
/* where on pad a something w by d is nearest to b */
function side(a,b,w,d){
  var x=(a.w-w)/2,z=(a.d-d)/2;
  return [clamp(b.x,a.x-x,a.x+x),clamp(b.z,a.z-z,a.z+z)];
}
function round(v){return Math.round(v*100)/100;}

/* Is there room for this pad? set = the same pad on every route, prev = the pads they are
   jumped to from, next = the pads they jump on to, if those are there already */
function fits(P,jumps,set,prev,next){
  var all=P.concat(set);
  return set.every(function(c,q){
    if(Math.max(Math.abs(c.x)+c.w/2,Math.abs(c.z)+c.d/2)>LAVA_LIMIT-.5)return false;
    var a=prev[q],b=next&&next[q],i;
    for(i=0;i<all.length;i++){
      var o=all[i],dh=Math.abs(c.h-o.h);
      if(o===c)continue;
      if(dh<HEAD&&over(o,c.x,c.z,c.w,c.d,o===a?.1:BODY))return false;
      if(o!==a&&o!==b&&dh>.95&&dh<1.61&&gapOf(o,c)<SKIP)return false;
      if(blocks(o,a,c)||(b&&blocks(o,c,b)))return false;
    }
    for(i=0;i<jumps.length;i++)if(blocks(c,jumps[i][0],jumps[i][1]))return false;
    return true;
  });
}
/* slide c out from a along a heading until the gap between them is right */
function slide(c,a,head,gap){
  var sx=Math.sin(head),sz=Math.cos(head);
  for(var lo=0,hi=20,n=0;n<16;n++){
    var m=(lo+hi)/2;c.x=a.x+sx*m;c.z=a.z+sz*m;
    if(gapOf(a,c)<gap)lo=m;else hi=m;
  }
  c.x=round(c.x);c.z=round(c.z);
}
function allWays(c,ways){
  var set=[c];
  for(var q=1;q<ways;q++)set.push(turned(c,q*4/ways));
  return set;
}
/* Put pads beside those of the routes. rows = every step of a floor, from plaza to plaza;
   a step is a list of sets, the route's own pad first. An extra pad can be reached from the
   step below, and leads on to the step above or, failing that, sideways to its neighbour. */
function widen(rng,P,jumps,floors){
  function between(a,b){return a+rng()*(b-a);}
  function near(sets,c,up){          /* the closest pad of a step that a jump over `up` metres reaches */
    var best=null,least=reachFor(up)-SAFE;
    sets.forEach(function(s){s.forEach(function(o){var g=gapOf(o,c);if(g>=1&&g<=least){least=g;best=o;}});});
    return best;
  }
  /* around the island first, then everywhere, one more per step at a time */
  for(var pass=-CROWD;pass<CROWD;pass++)floors.forEach(function(rows,f){
    var end=pass<0?(f?0:2):pass<BESIDE[rows.ways]?rows.length-1:f?0:3;
    for(var k=1;k<end;k++){
      for(var t=0;t<80;t++){
        /* beside the route's pad, or beside another extra one */
        var own=rows[k][Math.floor(rng()*rows[k].length)][0];
        var c={x:0,z:0,w:round(between(PAD[0],PAD[1])),d:round(between(PAD[0],PAD[1])),h:own.h,kind:'ramp'};
        slide(c,own,rng()*Math.PI*2,between(.8,1.7));
        var a=near(rows[k-1],c,c.h-rows[k-1][0][0].h),b=near(rows[k+1],c,rows[k+1][0][0].h-c.h);
        if(!a||(!b&&t<40))continue;
        /* the pads its copies are jumped to from: a and b turned along with it */
        var set=allWays(c,rows.ways),prev=mates(rows[k-1],a),next=b&&mates(rows[k+1],b);
        if(!fits(P,jumps,set,prev,next))continue;
        set.forEach(function(o,q){P.push(o);jumps.push([prev[q],o]);if(next)jumps.push([o,next[q]]);});
        rows[k].push(set);
        break;
      }
    }
  });
}
/* pad o and its copies, in the order that turning it gives them */
function mates(sets,o){
  var s=sets.find(function(s){return s.indexOf(o)>=0;}),i=s.indexOf(o);
  return s.map(function(_,q){return s[(i+q)%s.length];});
}
/* the pads of the tower: {x,z,w,d,h,t,kind}; t = 0 at the island to 1 at the summit;
   kind = base, ramp, rest, plaza or summit */
export function lavaPlatforms(seed){
  var rng=mulberry32((seed>>>0)||((Math.random()*4294967295)>>>0)),best=null;
  for(var n=0;n<200;n++){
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
  var base={x:0,z:0,w:ISLAND,d:ISLAND,h:.5,kind:'base'},P=[base],jumps=[],rows=[];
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
      ok=route(rng,P,jumps,base,plaza,many,SHAPES[s],rows);
    }
    if(!ok){P.pop();return {pads:P,done:false};}
    last=s;base=plaza;
  }
  widen(rng,P,jumps,rows);
  return {pads:P,done:true};
}
/* Fill in one floor: the routes of many-1 pads each from plaza `from` to plaza `to`.
   Adds to P, jumps and rows, or leaves them as they were and answers false. */
function route(rng,P,jumps,from,to,many,shape,rows){
  function between(a,b){return a+rng()*(b-a);}
  var P0=P.length,J0=jumps.length,ways=shape.ways,mine=[],budget=260,i;
  /* uneven steps that add up to exactly the height of the floor */
  var up=[],sum=0;
  for(i=0;i<many;i++){up.push(between(.62,.86));sum+=up[i];}
  up=up.map(function(u){return u*(to.h-from.h)/sum;});
  if(Math.max.apply(null,up)>.92)return false;
  var restAt=many>=10?Math.round(many/2):-1,spin=rng()<.5?1:-1,start=between(0,Math.PI*2);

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
      var c={x:0,z:0,w:w,d:d,h:a.h+rise,kind:wide?'rest':'ramp'};
      slide(c,a,head,gap);
      var home=gapOf(c,to);
      if(isLast?home>reachFor(up[k])-SAFE||home<1.5:home>reachFor(.7)-SAFE+(tail-1)*5)continue;
      var keepP=P.length,keepJ=jumps.length,set=allWays(c,ways);
      if(!fits(P,jumps,set,prev,isLast?ends:null))continue;
      set.forEach(function(o,q){P.push(o);jumps.push([prev[q],o]);if(isLast)jumps.push([o,to]);});
      mine[k]=[set];
      if(step(k+1,set))return true;
      P.length=keepP;jumps.length=keepJ;
    }
    return false;
  }
  var bases=[],ends=[];
  for(i=0;i<ways;i++){bases.push(from);ends.push(to);}
  if(step(1,bases)){mine.ways=ways;mine[0]=[bases];mine[many]=[ends];rows.push(mine);return true;}
  P.length=P0;jumps.length=J0;
  return false;
}
