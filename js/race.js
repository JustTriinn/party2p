/* party2p — MAD DASH: the obstacle race. Course, rules and physics.
   The round's seed picks one of the LAYOUTS (the way the course winds), whether it climbs or goes
   down, and the sections on it: some with spinning bars, some with moving platforms and some that
   stand still. Every client builds the same course from the same seed.
   Bars and platforms are pure functions of the race clock G.raceT. Each client
   works out where they are from the clock alone; the host only sends the time.
   Fall in the water and you start again from the beginning.
   race-look.js draws all this, race-bots.js runs the bots, race-twist.js has its twists. */
import {GRAV,JUMP,PAL,MODES} from './constants.js';
import {clamp,mulberry32,nearby,shuffled} from './utils.js';
import {G,CAM,ME,setPos,partList} from './state.js';
import {bumpMove,bumpReset,onBump} from './bump.js';
import {burst} from './confetti.js';
import {A} from './audio.js';
import {racePace} from './race-twist.js';
import {hitFx,swimFx} from './feel.js';

const SEC=20,REST=4,RUN=SEC-REST,DECK=10,STEP=4,RISE=.9;
export const WATER=-9;
const BODY=.32,FOOT=.28,TALL=1.6;
/* where everybody starts, facing +z; loadRace moves it along with the course */
export const START={x:22,y:0,z:-35.5};
/* The ways a course can wind. S = a section, R and L = a corner with a bar on it, r and l = one
   without, / = stairs. They must not run over themselves, and fit in about 90 by 90 metres. */
const LAYOUTS={
  snake:'SSSR/rSSSL/lSSS',        /* up and down, three long lanes */
  lanes:'SSR/rSSL/lSSR/rSS',      /* four short lanes */
  meander:'SSSRSR/SSLSL/SS',      /* the lanes are joined by a section */
  ring:'SSSR/SSR/SSSRS',          /* all the way round, home beside the start */
  snail:'SSSR/SSRSSR/SRS'         /* winds inwards, home in the middle */
};
/* which way the stairs go */
const SLOPES=[[1,1,1],[1,1,1],[-1,-1,-1],[1,-1,1],[-1,1,-1]];

/* The section builders. u runs across the track (-5 to 5), v along it (0 to RUN);
   the s object turns them into world coordinates and adds pieces:
     floor / round / block  something to stand on / the same, round / something in the way, h above the leg
     bar            a spinning bar, r = half its length, w = radians a second, h as above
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
    },
    /* two gates of two bars each, turning towards each other: straight through the middle */
    gates:function(s,rng){
      s.floor(0,RUN/2,8,RUN);
      [4,12].forEach(function(v){
        var w=(rng()<.5?-1:1)*(3.1+rng()*.7),a=rng()*6.28;
        s.bar(-2.5,v,2.35,w,a);s.bar(2.5,v,2.35,-w,-a);
        s.way([0],v-1.6);s.way([0],v+1.7);
      });
    },
    /* a round clock face with a long slow hand and a short quick one */
    clock:function(s,rng){
      var d=rng()<.5?-1:1;
      s.round(0,RUN/2,5);
      s.bar(0,RUN/2,4.9,d*(1.2+rng()*.3),rng()*6.28);
      s.bar(0,RUN/2,2.7,-d*(2.4+rng()*.6),rng()*6.28);
      s.way([-1.2,1.2],4.2);s.way([-3.6,3.6],RUN/2);s.way([-1.2,1.2],11.8);
    },
    /* a narrow bridge, swept by bars that stand beside it */
    gauntlet:function(s,rng){
      var e=rng()<.5?-1:1;
      s.floor(0,RUN/2,2.2,RUN);
      [4.4,11.6].forEach(function(v,i){
        var side=i?-e:e;
        s.round(side*3.3,v,1);
        s.bar(side*3.3,v,4.4,(rng()<.5?-1:1)*(2.3+rng()*.6),rng()*6.28);
        s.way([-side*.5],v-2.4);s.way([-side*.5],v+2.4);
      });
    },
    /* two terraces up and a jump down, a bar on each */
    terraces:function(s,rng){
      s.floor(0,1.2,7,2.4);s.floor(0,4.9,7,5,.9);s.floor(0,9.9,7,5,1.8);s.floor(0,14.2,7,3.6);
      [4.9,9.9].forEach(function(v,i){
        s.bar(0,v,3.4,(rng()<.5?-1:1)*(2.8+rng()*.7),rng()*6.28,i*.9+.9);
        s.way([-2.2,2.2],v,null,i*.9+.9);
      });
      s.way([-2,2],14.2);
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
    },
    /* rows of two that slide apart and together: take either */
    twins:function(s,rng){
      var w=1.9+rng()*.4,p=rng()*6.28;
      [3.1,8,12.9].forEach(function(v,i){
        s.way([],v,[-1,1].map(function(e){return s.ride(e*2.8,v,1.6,1.7,e*1.8,0,0,w,p+i*2.1);}));
      });
    },
    /* platforms that climb to one side and sink to the other */
    slants:function(s,rng){
      var e=rng()<.5?-1:1,w=1.6+rng()*.35,p=rng()*6.28;
      [3.1,8,12.9].forEach(function(v,i){
        s.way([],v,s.ride(0,v,2.3,2.2,(i%2?-e:e)*2.3,1,0,w,p+i*.9,.2));
      });
    },
    /* two platforms that cross the gap at an angle */
    drifters:function(s,rng){
      var e=rng()<.5?-1:1,w=1.45+rng()*.3,p=rng()*6.28;
      [4.2,11.8].forEach(function(v,i){
        s.way([],v,s.ride(0,v,2.8,2.7,(i?-e:e)*2,0,1.4,w,p+(i?Math.PI:0)));
      });
    },
    /* a platform, a post to stand on, and a platform the other way */
    relay:function(s,rng){
      var e=rng()<.5?-1:1,w=1.7+rng()*.35,p=rng()*6.28;
      s.way([],3.4,s.ride(0,3.4,2.2,2.3,e*2.4,0,0,w,p));
      s.round(e*.6,8,.95,.5,'post');s.way([e*.6],8,null,.5);
      s.way([],12.6,s.ride(0,12.6,2.2,2.3,0,0,1.5,w,p+2));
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
    },
    /* a winding path of planks, with a bar in the middle of the bend */
    bend:function(s,rng){
      var e=rng()<.5?-1:1;
      s.floor(-e*3,2.4,1.5,4.8);s.floor(0,4.05,7.5,1.5);s.floor(e*3,8,1.5,9.4);
      s.floor(0,11.95,7.5,1.5);s.floor(-e*3,13.6,1.5,4.8);
      s.round(-e*.6,8,.9);s.bar(-e*.6,8,4.2,(rng()<.5?-1:1)*(1.7+rng()*.5),rng()*6.28);
      s.way([-e*3],.4);s.way([-e*3],4.05);s.way([e*3],4.05);s.way([e*3],11.95);s.way([-e*3],11.95);s.way([-e*3],RUN-.4);
    },
    /* small islands left and right in turn */
    islets:function(s,rng){
      var e=rng()<.5?-1:1;
      [2.6,6.2,9.8,13.4].forEach(function(v,i){
        var u=(i%2?-e:e)*(1.3+rng()*.6);
        s.floor(u,v,2.6,1.5,i%2?.5:0);s.way([u],v,null,i%2?.5:0);
      });
    },
    /* three thick pillars, the middle one the highest, with wide gaps */
    pillars:function(s,rng){
      var e=rng()<.5?-1:1;
      [[2.9,1,.8],[7.6,1.9,-1.2],[12.6,.8,.6]].forEach(function(q){
        var u=e*q[2]*(.7+rng()*.6);
        s.round(u,q[0],1.05,q[1],'post');s.way([u],q[0],null,q[1]);
      });
    },
    /* a chessboard with the dark squares missing: cross at the corners or jump */
    chess:function(s,rng){
      [1.6,4.8,8,11.2,14.4].forEach(function(v,i){
        var us=i%2?[0]:[-3.2,3.2];
        us.forEach(function(u){s.floor(u,v,2.3,2.3);});
        s.way(us,v);
      });
      s.bar(0,8,4.2,(rng()<.5?-1:1)*(2+rng()*.6),rng()*6.28);s.round(0,8,.75);
    }
  }
};
/* {solid: things that stand still, bars, rides, ways: the bots' route, kinds, layout, path: the
   middle of the track as [x,z] points, start and finish, turns and runs: corners and straight
   parts, for race-look.js}. Everything has sec, its place along the course. mirror: swap left and right */
export let course=null;
export function raceCourse(seed,mirror){
  var rng=mulberry32((seed>>>0)||1),c={solid:[],bars:[],rides:[],ways:[],kinds:[],path:[],turns:[],runs:[]},
      leg=0,sec=0,y=0,x=0,z=0,fx=0,fz=1,        /* the middle of the front edge of what stands so far, and which way it goes */
      sorts=Object.keys(KINDS),names=Object.keys(LAYOUTS),stairs=0,run=null,i,k;
  c.layout=names[(rng()*names.length)|0];
  var plan=LAYOUTS[c.layout],slope=SLOPES[(rng()*SLOPES.length)|0];
  /* u to the side and v ahead, in the world */
  function at(u,v){return [x+fz*u+fx*v,z-fx*u+fz*v];}
  function solid(u,v,w,d,h,t,kind,round){
    var q=at(u,v),o={x:q[0],z:q[1],w:fx?d:w,d:fx?w:d,h:h,t:t,kind:kind,leg:leg,sec:sec,r:round||0};c.solid.push(o);return o;
  }
  function way(us,v,ride,reach,h){
    var pts=us.map(function(u){return at(u,v);});
    if(ride){ride=[].concat(ride);pts=ride.map(function(o){return [o.x,o.z];});}
    c.ways.push({pts:pts,ux:fz,uz:-fx,y:y+(h||0),rides:ride||null,reach:reach||.8});
  }
  function bar(u,v,r,w,a,h){var q=at(u,v);c.bars.push({x:q[0],z:q[1],y:y+(h||0),r:r,w:w,a:a,leg:leg});}
  var tools={
    floor:function(u,v,w,d,h,k){solid(u,REST+v,w,d,y+(h||0),.6,k||'deck');},
    round:function(u,v,r,h,k){solid(u,REST+v,2*r,2*r,y+(h||0),.6,k||'island',r);},
    block:function(u,v,w,d,h,k){solid(u,REST+v,w,d,y+h,h,k);},
    bar:function(u,v,r,w,a,h){bar(u,REST+v,r,w,a,h);},
    ride:function(u,v,w,d,au,ay,av,sp,ph,up){
      var q=at(u,REST+v),o={x:q[0],z:q[1],y:y+(up||0),w:fx?d:w,d:fx?w:d,t:.6,ax:fz*au+fx*av,ay:ay,az:-fx*au+fz*av,sp:sp,ph:ph,leg:leg,sec:sec};
      c.rides.push(o);return o;
    },
    way:function(us,v,ride,h){way(us,REST+v,ride,0,h);}
  };
  function go(v){var q=at(0,v);x=q[0];z=q[1];}
  function section(kind,build){
    if(!run)c.runs.push(run={x:x,z:z,y:y,fx:fx,fz:fz,ux:fz,uz:-fx,n:0,leg:leg});
    run.n++;
    solid(0,REST/2,DECK,REST,y,.6,'deck');
    way([-3,-1,1,3],REST*.45,null,1.6);
    build(tools,rng);c.kinds.push(kind);go(SEC);
  }
  /* a fence on the edge of a deck whose middle is DECK/2 ahead: 0 ahead, 1 at +u, -1 at -u, 2 behind */
  function fence(side,len){
    len=len||DECK;
    if(side===0)solid(0,len-.15,DECK,.3,y+1.1,1.1,'fence');
    else if(side===2)solid(0,.15,DECK,.3,y+1.1,1.1,'fence');
    else solid(side*4.85,len/2,.3,len,y+1.1,1.1,'fence');
  }
  function corner(right,hot){
    var side=right?-1:1,q;                       /* facing +z, right is -x */
    solid(0,DECK/2,DECK,DECK,y,.6,'deck');fence(0);fence(-side);
    if(hot){
      bar(0,DECK/2,3.8,(rng()<.5?-1:1)*(2.5+rng()*.6),rng()*6.28);
      way([-2,2],DECK/2-2,null,1.6);
    }else way([0],DECK/2-3,null,1.6);
    go(DECK/2);c.path.push([x,z]);
    q=fx;fx=side*fz;fz=-side*q;
    c.turns.push({x:x,z:z,y:y,fx:fx,fz:fz,leg:leg});
    way([0],4,null,1.4);
    go(DECK/2);run=null;
  }
  /* three steps of STEP metres, up or down */
  function flight(up){
    for(var n=0;n<3;n++)solid(0,STEP*(n+.5),7,STEP,y+RISE*(up>0?n+1:-n),2,'stair');
    go(3*STEP);y+=up*3*RISE;run=null;
  }
  /* as many of each sort as fit, and never two of a sort in a row; no kind twice */
  var picks={},order,n=plan.split('S').length-1;
  sorts.forEach(function(s){picks[s]=shuffled(Object.keys(KINDS[s]),rng);});
  do order=shuffled(sorts.concat(sorts,sorts),rng).slice(0,n);
  while(order.some(function(s,j){return j&&s===order[j-1];}));
  solid(0,-DECK/2,DECK,DECK,y,.6,'deck');
  solid(0,-DECK+.15,DECK,.3,y+1.1,1.1,'fence');
  c.path.push([0,-DECK/2]);c.start={x:0,y:0,z:-5.5};
  for(i=0;i<plan.length;i++){
    k=plan[i];sec++;
    if(k==='S'){var s=order.shift(),kind=picks[s].pop();section(kind,KINDS[s][kind]);}
    else if(k==='/'){flight(slope[stairs++%3]);leg++;}
    else{corner(k==='R'||k==='r',k<'a');if(plan[i+1]!=='/'&&plan[i-1]!=='/')leg++;}
  }
  /* home: the line is 2.5 m onto the last deck */
  sec++;
  solid(0,6.5,DECK,13,y,.6,'deck');fence(1,13);fence(-1,13);
  solid(0,12.85,DECK,.3,y+1.1,1.1,'fence');
  way([-3,-1,1,3],4.5,null,1.8);
  go(2.5);c.path.push([x,z]);c.finish={x:x,y:y,z:z,fx:fx,fz:fz,ux:fz,uz:-fx,leg:leg};
  c.legs=leg+1;c.last=sec;
  settle(c,mirror?-1:1);
  c.ways.forEach(function(w,n){w.i=n;});
  /* metres left from each waypoint, for the bots */
  for(i=c.ways.length-1;i>=0;i--){
    var a=mid(c.ways[i]),b=c.ways[i+1],m=b&&mid(b);
    c.ways[i].left=b?b.left+Math.hypot(a[0]-m[0],a[1]-m[1]):0;
  }
  return c;
}
/* put the course round the middle of the map, its lowest part at 0, and mirror it if asked to */
function settle(c,m){
  var lo=[1e9,1e9,1e9],hi=[-1e9,-1e9],mx,mz;
  c.solid.forEach(function(o){
    lo[0]=Math.min(lo[0],o.x-o.w/2);hi[0]=Math.max(hi[0],o.x+o.w/2);lo[1]=Math.min(lo[1],o.z-o.d/2);hi[1]=Math.max(hi[1],o.z+o.d/2);
    if(o.kind==='deck')lo[2]=Math.min(lo[2],o.h);
  });
  mx=(lo[0]+hi[0])/2;mz=(lo[1]+hi[1])/2;c.half=[(hi[0]-lo[0])/2,(hi[1]-lo[1])/2];c.mirror=m<0;
  function put(o){
    o.x=m*(o.x-mx);o.z-=mz;
    if(o.h!==undefined)o.h-=lo[2];else o.y-=lo[2];
    if(o.fx!==undefined)o.fx*=m;
    if(o.ax!==undefined)o.ax*=m;
    if(o.ux!==undefined)o.ux*=m;
    if(o.a!==undefined){o.a*=m;o.w*=m;}
  }
  [c.solid,c.bars,c.rides,c.turns,c.runs,[c.start,c.finish]].forEach(function(l){l.forEach(put);});
  c.path=c.path.map(function(q){return [m*(q[0]-mx),q[1]-mz];});
  c.ways.forEach(function(w){w.y-=lo[2];w.ux*=m;w.pts=w.pts.map(function(q){return [m*(q[0]-mx),q[1]-mz];});});
}
function mid(w){return w.pts.reduce(function(a,q){return [a[0]+q[0]/w.pts.length,a[1]+q[1]/w.pts.length];},[0,0]);}
/* the course for this round; returns what stands still, for the camera and shadows */
export function loadRace(seed,mirror){
  course=raceCourse(seed,mirror);course.near=nearby({solid:course.solid},3);Object.assign(START,course.start);
  return course.solid;
}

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
   fell = height a step ago, foot = how far over an edge you can stand; under.sec = its place along the course */
var under={ride:null,sec:0};
function support(x,y,z,t,fell,foot){
  foot=foot||FOOT;
  var best=null,i,o,h,still=course.near(x,z).solid;under.ride=null;
  for(i=0;i<still.length;i++){
    o=still[i];h=o.h;
    if((best===null||h>best)&&(y>=h-.34||(fell!=null&&fell>=h))&&over(o,x,z,o.x,o.z,foot)){best=h;under.sec=o.sec;}
  }
  for(i=0;i<course.rides.length;i++){
    o=course.rides[i];
    if(Math.abs(z-o.z)>8||Math.abs(x-o.x)>8)continue;
    h=rideAt(o,t,'y');
    if((best===null||h>best)&&(y>=h-.34||(fell!=null&&fell>=h))&&over(o,x,z,rideAt(o,t,'x'),rideAt(o,t,'z'),foot)){best=h;under.ride=o;under.sec=o.sec;}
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
  hitFx(p,c*e,-s*e,1);if(p.id===ME)CAM.shake=Math.max(CAM.shake,1);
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
  speed=racePace(p,speed,t);
  /* sent flying: hardly any control for a moment */
  p.tum=Math.max(0,(p.tum||0)-h);
  var k=clamp(h*(p.tum>0?1.6:12),0,1);
  p.vx+=(wx*speed-p.vx)*k;p.vz+=(wz*speed-p.vz)*k;
  p.x+=p.vx*h;p.z+=p.vz*h;bumpMove(p,h);
  var still=course.near(p.x,p.z).solid;
  for(i=0;i<still.length;i++){o=still[i];pushOut(p,o,o.x,o.z,o.h);}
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
  if(p.grounded){
    /* Some lanes are close enough for a very long jump. That is no way to win: cutting a corner is
       fine, landing further on than that is not. sec -1 = not known, for a new host's bots */
    if(p.sec>=0&&under.sec>p.sec+CUT){burst(p.x,p.y+.5,p.z,24,PAL.red,4,7);toStart(p,true);return;}
    p.sec=under.sec;
  }
  if(p.y<WATER){
    burst(p.x,WATER,p.z,24,PAL.cyan,4,7);swimFx(p,WATER);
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
  hitFx(p,nx,nz,.55,q);
};
/* fell in, or took a shortcut: all the way back */
const CUT=2;
function toStart(p,cut){
  p.falls=(p.falls||0)+1;
  setPos(p,START.x+(Math.random()-.5)*7,START.y+.1,START.z);p.sec=0;
  p.vx=p.vz=p.vy=p.tum=0;p.ri=0;bumpReset(p);p.yaw=p.ryaw=0;p.bot&&(p.rb=null);
  if(p.id===ME){CAM.yaw=0;CAM.pitch=0;if(cut)A.sfx('lose');splashed=cut?'NO SHORTCUTS!':'SPLASH!';}
}
var splashed='';
/* what to say, once, after you were put back at the start; else '' */
export function tookSwim(){var s=splashed;splashed='';return s;}

/* metres to the finish along the middle of the track */
export function raceLeft(p){
  if(!course)return 0;
  var best=1e9,left=0,out=0,i,PATH=course.path;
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
  var f=course.finish;
  partList().forEach(function(p){
    var dx=p.x-f.x,dz=p.z-f.z,on=dx*f.fx+dz*f.fz;
    if(p.finished||p.y<f.y-1||on<0||on>12||Math.abs(dx*f.ux+dz*f.uz)>DECK/2+1)return;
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
