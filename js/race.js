/* party2p — MAD DASH: the obstacle race. Course, rules and physics.
   Three legs side by side, joined by stairs, each leg higher than the last:
     leg 1 runs along +z, leg 2 back along -z, leg 3 along +z to the finish.
   Every leg has three sections. The round's seed picks and shuffles them: three of
   four with spinning bars, three of four with moving platforms and three of four
   that stand still, so every client builds the same course.
   Bars and platforms are pure functions of the race clock G.raceT. Each client
   works out where they are from the clock alone; the host only sends the time.
   Fall in the water and you start again from the beginning.
   race-look.js draws all this, race-bots.js runs the bots. */
import {GRAV,JUMP,PAL,MODES} from './constants.js';
import {clamp,mulberry32} from './utils.js';
import {G,CAM,ME,players,setPos,partList} from './state.js';
import {bumpMove,bumpReset,onBump} from './bump.js';
import {burst} from './confetti.js';
import {A} from './audio.js';

export const HALF=5,LEG_X=[22,0,-22],LEG_Y=[0,2.7,5.4],SEC=20,REST=4,RUN=SEC-REST;
export const START={x:22,z:-35.5},FINISH_Z=32.5,END=30,WATER=-9;
const BODY=.32,FOOT=.28,TALL=1.6,PATH=[[22,-35],[22,35],[0,35],[0,-35],[-22,-35],[-22,FINISH_Z]];

/* The section builders. u runs across the track (-5 to 5), v along it (0 to RUN);
   the s object turns them into world coordinates and adds pieces:
     floor / block  something to stand on / something in the way, h above the leg
     bar            a spinning bar, r = half its length, w = radians a second
     ride           a moving platform, swinging by (au,ay,av) round its middle
     way            where bots go next: a choice of u values, or of platforms */
const KINDS={
  bars:{
    /* two long fast bars that reach the edges, and no rails */
    sweepers:function(s,rng){
      s.floor(0,RUN/2,10,RUN);
      var d=rng()<.5?-1:1;
      [4.2,11.8].forEach(function(v,i){
        s.bar(0,v,4.9,(i?-d:d)*(2.7+rng()*.7),rng()*6.28);
        s.way([-3,-2,2,3],v-1.4);s.way([-3,-2,2,3],v+1.8);
      });
    },
    /* two round islands with a bar each */
    islands:function(s,rng){
      var d=rng()<.5?-1:1;
      [4,12].forEach(function(v,i){
        s.round(0,v,2.8);
        s.bar(0,v,2.9,(i?-d:d)*(2.2+rng()*.6),rng()*6.28);
        s.way([-1.7,1.7],v);
      });
    },
    /* three quick bars, left and right in turn: weave past the ends or hop */
    weave:function(s,rng){
      s.floor(0,RUN/2,8.4,RUN);
      var e=rng()<.5?-1:1;
      [2.9,8,13.1].forEach(function(v,i){
        var side=i%2?-e:e;
        s.bar(side*1.5,v,3.5,(rng()<.5?-1:1)*(3+rng()*.8),rng()*6.28);
        s.way([-side*2.9],v);
      });
    },
    /* one big cross; its ends pass over the edge */
    cross:function(s,rng){
      var w=(rng()<.5?-1:1)*(1.25+rng()*.3),a=rng()*6.28;
      s.floor(0,RUN/2,8.4,RUN);
      s.bar(0,RUN/2,5.6,w,a);s.bar(0,RUN/2,5.6,w,a+Math.PI/2);
      s.way([-2.8,2.8],2);s.way([-2.8,2.8],RUN/2);s.way([-2.8,2.8],14);
    }
  },
  rides:{
    /* small platforms sliding from side to side */
    ferries:function(s,rng){
      var d=rng()<.5?0:Math.PI,w=1.6+rng()*.4;
      [3.1,8,12.9].forEach(function(v,i){
        s.way([],v,s.ride(0,v,2.3,2.2,3,0,0,w,d+(i%2?Math.PI*.75:0)+rng()*.5));
      });
    },
    /* platforms going back and forth over a wide gap */
    shuttles:function(s,rng){
      var w=1.4+rng()*.3,p=rng()*6.28;
      [4.2,11.8].forEach(function(v,i){
        s.way([],v,s.ride(0,v,2.9,2.8,0,0,1.55,w,p+(i?Math.PI:0)));
      });
    },
    /* platforms rising and sinking */
    lifts:function(s,rng){
      var w=1.7+rng()*.4,p=rng()*6.28;
      [3.1,8,12.9].forEach(function(v,i){
        s.way([],v,s.ride((i%2?1:-1)*(.4+rng()*1.2),v,2.3,2.2,0,1.4,0,w,p+i*2.1,.25));
      });
    },
    /* two boats crossing a wide gap, one each way: catch the one that comes */
    boats:function(s,rng){
      var w=1.15+rng()*.25,p=rng()*6.28;
      s.way([],RUN/2,[-1,1].map(function(e){return s.ride(e*2,RUN/2,2.5,2.8,0,0,5,w,p+(e>0?Math.PI:0));}));
    }
  },
  still:{
    /* walls with a narrow way past, and a quick little bar in each yard between */
    zigzag:function(s,rng){
      s.floor(0,RUN/2,10,RUN);
      var e=rng()<.5?-1:1;
      [2.4,8,13.6].forEach(function(v,i){
        var side=i%2?-e:e;
        s.block(side*.85,v,8.3,.8,2.4,'wall');
        s.way([-side*4.1],v-1);s.way([-side*4.1],v+1);
        if(i)s.bar(0,v-2.8,2.2,(rng()<.5?-1:1)*(2.6+rng()*.8),rng()*6.28);
      });
    },
    /* a line of thin posts to hop along, up and down again */
    posts:function(s,rng){
      var e=rng()<.5?-1:1;
      [2.2,5.1,8,10.9,13.8].forEach(function(v,i){
        var u=i%2?-e*(.6+rng()*.5):e*(.5+rng()*.5);
        s.round(u,v,.72,[.4,1.1,1.7,1,.3][i],'post');s.way([u],v);
      });
    },
    /* thin planks standing in the sea, each one higher, then a long way down */
    boxes:function(s,rng){
      var e=rng()<.5?-1:1;
      [[2.5,.9,1.3],[5.6,1.8,-1],[8.7,2.7,1],[12.9,1.2,-1]].forEach(function(q){
        s.floor(e*q[2],q[0],3.2,1.2,q[1],'beam');s.way([e*q[2]],q[0]);
      });
    },
    /* two tightropes, with a bar on the island in the middle */
    beams:function(s,rng){
      var a=rng()<.5?-1:1;
      s.floor(a*2.6,2.75,.7,5.5,0,'beam');
      s.floor(0,8,7.4,5);
      s.bar(0,8,3.4,(rng()<.5?-1:1)*(2.4+rng()*.6),rng()*6.28);
      s.floor(-a*2.6,13.25,.7,5.5,0,'beam');
      s.way([a*2.6],.3);s.way([a*2.6],5.8);s.way([-a*2.6],10);s.way([-a*2.6],RUN-.3);
    }
  }
};
function shuffled(a,rng){
  a=a.slice();
  for(var i=a.length-1;i>0;i--){var j=(rng()*(i+1))|0,t=a[i];a[i]=a[j];a[j]=t;}
  return a;
}
/* {solid: things that stand still, bars, rides, ways: the bots' route, kinds} */
export let course=null;
export function raceCourse(seed){
  var rng=mulberry32((seed>>>0)||1),c={solid:[],bars:[],rides:[],ways:[],kinds:[]},leg=0;
  function solid(x,z,w,d,h,t,kind,round){
    var o={x:x,z:z,w:w,d:d,h:h,t:t,kind:kind,leg:leg,r:round||0};c.solid.push(o);return o;
  }
  function way(xs,z,ride,reach){c.ways.push({xs:xs,z:z,y:LEG_Y[leg],rides:ride?[].concat(ride):null,reach:reach||.8});}
  function section(kind,build,x0,z0,f){
    var y=LEG_Y[leg],Z=function(v){return z0+f*(REST+v);};
    solid(x0,z0+f*REST/2,10,REST,y,.6,'deck');
    way([-3+x0,-1+x0,1+x0,3+x0],z0+f*REST*.45,null,1.6);
    build({
      floor:function(u,v,w,d,h,k){solid(x0+f*u,Z(v),w,d,y+(h||0),.6,k||'deck');},
      round:function(u,v,r,h,k){solid(x0+f*u,Z(v),2*r,2*r,y+(h||0),.6,k||'island',r);},
      block:function(u,v,w,d,h,k){solid(x0+f*u,Z(v),w,d,y+h,h,k);},
      bar:function(u,v,r,w,a){c.bars.push({x:x0+f*u,z:Z(v),y:y,r:r,w:w,a:a,leg:leg});},
      ride:function(u,v,w,d,au,ay,av,sp,ph,up){
        var o={x:x0+f*u,z:Z(v),y:y+(up||0),w:w,d:d,t:.6,ax:f*au,ay:ay,az:f*av,sp:sp,ph:ph,leg:leg};
        c.rides.push(o);return o;
      },
      way:function(us,v,ride){way(us.map(function(u){return x0+f*u;}),Z(v),ride);}
    },rng);
    c.kinds.push(kind);
  }
  /* three of each sort, and never two of a sort in a row */
  var picks={},order,sorts=Object.keys(KINDS),i;
  sorts.forEach(function(k){picks[k]=shuffled(Object.keys(KINDS[k]),rng);});
  do order=shuffled(sorts.concat(sorts,sorts),rng);
  while(order.some(function(k,n){return n&&k===order[n-1];}));
  solid(START.x,-35,10,10,0,.6,'deck');
  for(i=0;i<9;i++){
    leg=(i/3)|0;
    var f=leg===1?-1:1,kind=picks[order[i]].pop(),x=LEG_X[leg];
    section(kind,KINDS[order[i]][kind],x,f*(i%3*SEC-END),f);
    if(i%3<2)continue;
    var z=f*35;
    if(leg===2){solid(x,36.5,10,13,LEG_Y[2],.6,'deck');way([x-3,x-1,x+1,x+3],FINISH_Z+2,null,1.8);break;}
    solid(x,z,10,10,LEG_Y[leg],.6,'deck');
    c.bars.push({x:x,z:z,y:LEG_Y[leg],r:3.8,w:f*(2.5+rng()*.6),a:rng()*6.28,leg:leg}); /* one on the corner */
    way([x-2,x+2],z-f*2,null,1.6);
    /* stairs across to the next leg: three steps up */
    for(var k=0;k<3;k++)solid(x-7-k*4,z,4,7,LEG_Y[leg]+.9*(k+1),2,'stair');
    way([x-4],z,null,1.4);
    leg++;
    solid(LEG_X[leg],z,10,10,LEG_Y[leg],.6,'deck');
    way([LEG_X[leg]+3],z,null,1.6);
  }
  /* fences round the corners and behind the start and the finish */
  function fence(l,x,z,w,d){leg=l;solid(x,z,w,d,LEG_Y[l]+1.1,1.1,'fence');}
  fence(0,22,-39.85,10,.3);fence(0,22,39.85,10,.3);fence(0,26.85,35,.3,10);
  fence(1,0,39.85,10,.3);fence(1,-4.85,35,.3,10);fence(1,0,-39.85,10,.3);fence(1,4.85,-35,.3,10);
  fence(2,-22,-39.85,10,.3);fence(2,-26.85,-35,.3,10);
  fence(2,-22,42.85,10,.3);fence(2,-26.85,37.7,.3,10);fence(2,-17.15,37.7,.3,10);
  c.ways.forEach(function(w,n){w.i=n;});
  /* metres left from each waypoint, for the bots */
  for(i=c.ways.length-1;i>=0;i--){
    var a=c.ways[i],b=c.ways[i+1];
    a.left=b?b.left+Math.hypot(mid(a)-mid(b),a.z-b.z):0;
  }
  return c;
}
function mid(w){return w.rides?w.rides[0].x:w.xs.reduce(function(a,b){return a+b;},0)/w.xs.length;}
/* the course for this round; returns what stands still, for the camera and shadows */
export function loadRace(seed){course=raceCourse(seed);return course.solid;}

/* ---- where things are at race time t ---- */
export function rideAt(o,t,axis){
  return (axis==='x'?o.x:axis==='y'?o.y:o.z)+(axis==='x'?o.ax:axis==='y'?o.ay:o.az)*Math.sin(o.sp*t+o.ph);
}
export function barAngle(b,t){return b.a+b.w*t;}
export const BAR_LOW=.32,BAR_HIGH=.78,BAR_THICK=.2,POST=.5;
const FLING=7,FLING_MAX=17;

function over(o,x,z,ox,oz,room){
  return o.r?Math.hypot(x-ox,z-oz)<o.r+room:Math.abs(x-ox)<o.w/2+room&&Math.abs(z-oz)<o.d/2+room;
}
/* height of the highest thing under (x,y,z), or null; if it moves, it is in under.ride.
   fell = height a step ago, foot = how far over an edge you can stand */
var under={ride:null};
function support(x,y,z,t,fell,foot){
  foot=foot||FOOT;
  var best=null,i,o,h;under.ride=null;
  for(i=0;i<course.solid.length;i++){
    o=course.solid[i];h=o.h;
    if((best===null||h>best)&&(y>=h-.34||(fell!=null&&fell>=h))&&over(o,x,z,o.x,o.z,foot))best=h;
  }
  for(i=0;i<course.rides.length;i++){
    o=course.rides[i];
    if(Math.abs(z-o.z)>8||Math.abs(x-o.x)>8)continue;
    h=rideAt(o,t,'y');
    if((best===null||h>best)&&(y>=h-.34||(fell!=null&&fell>=h))&&over(o,x,z,rideAt(o,t,'x'),rideAt(o,t,'z'),foot)){best=h;under.ride=o;}
  }
  return best;
}
export function raceGround(x,y,z,prevY,t){return course?support(x,y,z,t==null?G.raceT:t,prevY):null;}
/* keep a body out of the side of a box or a round post */
function pushOut(p,o,ox,oz,h){
  if(p.y>=h-.3||p.y+TALL<=h-o.t||!over(o,p.x,p.z,ox,oz,BODY))return;
  var dx=p.x-ox,dz=p.z-oz;
  if(o.r){
    var l=Math.hypot(dx,dz)||1,k=(o.r+BODY)/l;p.x=ox+dx*k;p.z=oz+dz*k;return;
  }
  var px=o.w/2+BODY-Math.abs(dx),pz=o.d/2+BODY-Math.abs(dz);
  if(px<pz)p.x=ox+(dx>=0?1:-1)*(o.w/2+BODY);
  else p.z=oz+(dz>=0?1:-1)*(o.d/2+BODY);
}
function hitBar(p,b,t){
  var dx=p.x-b.x,dz=p.z-b.z,far=Math.hypot(dx,dz);
  if(far>b.r+.5||p.y>b.y+1.6||p.y+TALL<b.y)return;
  if(far<POST+BODY){                                  /* the post it turns on */
    var k=(POST+BODY)/(far||1);p.x=b.x+dx*k;p.z=b.z+(far?dz*k:POST+BODY);return;
  }
  if(p.y>b.y+BAR_HIGH-.06)return;
  var a=barAngle(b,t),s=Math.sin(a),c=Math.cos(a),along=dx*s+dz*c,side=dx*c-dz*s,room=BAR_THICK+BODY;
  if(Math.abs(side)>=room||Math.abs(along)>b.r+.15)return;
  var e=side>=0?1:-1,sweep=b.w*along*e;               /* how fast the bar comes at you */
  p.x+=c*(e*room-side);p.z-=s*(e*room-side);
  if(p.tum>.3)return;
  /* flung: up and away, the harder the nearer the end of the bar */
  var v=e*Math.min(FLING_MAX,FLING+Math.max(0,sweep)*.7);
  p.vx=c*v;p.vz=-s*v;p.vy=9.5;p.off=1;p.grounded=false;p.ride=null;p.tum=.95;p.hits=(p.hits||0)+1;
  if(p.ghost)return;
  burst(p.x,p.y+.8,p.z,18,PAL.magenta,4,7);
  if(p.id===ME){CAM.shake=Math.max(CAM.shake,1);A.sfx('bonk');}
}
/* move one player by dt; t is the race time at the end of the step. Short steps, so
   a slow phone and a fast PC jump equally far and nothing passes through a bar. */
export function raceStep(p,dt,wx,wz,jump,speed,t){
  var n=Math.max(1,Math.ceil(dt*60-.01)),h=dt/n,i;
  if(t==null)t=G.raceT;
  /* a jump still counts just after running off an edge */
  if(jump&&(p.grounded||p.off<.08)&&!(p.tum>0)){
    p.vy=JUMP;p.grounded=false;p.ride=null;p.off=1;
    if(p.id===ME&&!p.ghost)A.sfx('jump');
  }
  for(i=1;i<=n;i++)step(p,h,wx,wz,speed,t-dt+h*i);
  p.speed=Math.hypot(p.vx,p.vz);
  if(p.speed>.3)p.yaw=Math.atan2(p.vx,p.vz)*180/Math.PI;
}
function step(p,h,wx,wz,speed,t){
  var i,o;
  if(p.grounded&&p.ride){                             /* carried along */
    o=p.ride;
    p.x+=rideAt(o,t,'x')-rideAt(o,t-h,'x');p.z+=rideAt(o,t,'z')-rideAt(o,t-h,'z');p.y=rideAt(o,t,'y');
  }
  /* sent flying: hardly any control for a moment */
  p.tum=Math.max(0,(p.tum||0)-h);
  var k=clamp(h*(p.tum>0?1.6:12),0,1);
  p.vx+=(wx*speed-p.vx)*k;p.vz+=(wz*speed-p.vz)*k;
  p.x+=p.vx*h;p.z+=p.vz*h;bumpMove(p,h);
  for(i=0;i<course.solid.length;i++){o=course.solid[i];pushOut(p,o,o.x,o.z,o.h);}
  for(i=0;i<course.rides.length;i++){
    o=course.rides[i];
    if(Math.abs(p.z-o.z)<8&&Math.abs(p.x-o.x)<8)pushOut(p,o,rideAt(o,t,'x'),rideAt(o,t,'z'),rideAt(o,t,'y'));
  }
  for(i=0;i<course.bars.length;i++)hitBar(p,course.bars[i],t);
  var fell=p.y;
  p.vy-=GRAV*h;p.y+=p.vy*h;
  /* a bot's rehearsal only counts a landing well inside the edge */
  var g=support(p.x,p.y,p.z,t,fell,p.ghost?.08:FOOT);
  p.wasGround=p.grounded;p.grounded=false;p.ride=null;
  if(g!==null&&p.y<=g+.001&&p.vy<=0&&fell>=g-.1){
    p.y=g;p.vy=0;p.grounded=true;p.ride=under.ride;
    if(!p.wasGround&&p.id===ME)A.sfx('land');
  }
  p.off=p.grounded?0:(p.off||0)+h;
  if(p.ghost)return;
  if(p.y<WATER){
    burst(p.x,WATER,p.z,24,PAL.cyan,4,7);
    toStart(p);
  }
}
/* Bumped into somebody (BUMP.race). The one who ran into the other keeps most of their
   footing, the one who was hit flies furthest; head-on, both go about as far. Bots
   only nudge each other, or they would shove half the field into the sea. */
onBump.race=function(p,nx,nz,speed,q){
  var mine=clamp(-(p.vx*nx+p.vz*nz)/Math.max(speed,.1),0,1),k=1.2-.75*mine;
  if(p.bot&&q.bot){k*=speed<1.5?0:.3;p.vy*=speed<1.5?0:.3;}
  p.kx*=k;p.kz*=k;
  if(!k)return;
  burst(p.x-nx*.4,p.y+.9,p.z-nz*.4,8,PAL.amber,3,4);
  if(p.id===ME){CAM.shake=Math.max(CAM.shake,.5);A.sfx('bonk');}
};
/* fell in: all the way back */
function toStart(p){
  p.falls=(p.falls||0)+1;
  setPos(p,START.x+(Math.random()-.5)*7,.1,START.z);
  p.vx=p.vz=p.vy=p.tum=0;p.ri=0;bumpReset(p);p.yaw=p.ryaw=0;p.bot&&(p.rb=null);
  if(p.id===ME){CAM.yaw=0;CAM.pitch=0;A.sfx('splash');splashed=true;}
}
var splashed=false;
/* true once after you fell in, for the message */
export function tookSwim(){var s=splashed;splashed=false;return s;}

/* metres to the finish along the middle of the track */
export function raceLeft(p){
  var best=1e9,left=0,out=0,i;
  for(i=PATH.length-2;i>=0;i--){
    var a=PATH[i],b=PATH[i+1],L=Math.hypot(b[0]-a[0],b[1]-a[1]);
    var u=clamp(((p.x-a[0])*(b[0]-a[0])+(p.z-a[1])*(b[1]-a[1]))/L,0,L);
    var d=Math.hypot(p.x-a[0]-(b[0]-a[0])*u/L,p.z-a[1]-(b[1]-a[1])*u/L);
    if(d<best-.01){best=d;out=left+L-u;}
    left+=L;
  }
  return out;
}
/* who is where in the race: finished first, then by distance */
export function raceOrder(){
  return partList().map(function(p){return {p:p,k:p.finished?p.place-1e4:raceLeft(p)};})
    .sort(function(a,b){return a.k-b.k;}).map(function(r){return r.p;});
}
/* the host's rules, every frame. finish(p) tells everyone. */
export function raceHost(finish){
  partList().forEach(function(p){
    if(p.finished||p.y<LEG_Y[2]-1||p.x>LEG_X[2]+HALF+1||p.z<FINISH_Z)return;
    p.finished=true;p.place=++G.finishN;p.time=Math.max(0,G.raceT);
    finish(p);
    if(G.finishN===1)G.timer=MODES.race.last;   /* the full time, also when the clock had less left */
  });
}
/* guests: keep the race clock level with the host's without visible jumps */
export function raceClock(dt){
  if(G.raceErr){
    if(Math.abs(G.raceErr)>.6){G.raceT+=G.raceErr;G.raceErr=0;}
    else{var c=clamp(G.raceErr*.8,-.12,.12)*dt;G.raceT+=c;G.raceErr-=c;}
  }
  G.raceT+=dt;
}
export function raceSnap(t){G.raceErr=(G.raceErr||0)*.8+(t-G.raceT)*.2;if(Math.abs(t-G.raceT)>.6)G.raceErr=t-G.raceT;}
export function timeText(s){return Math.floor(s/60)+':'+(s%60<10?'0':'')+(s%60).toFixed(1);}
