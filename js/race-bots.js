/* party2p — MAD DASH bots
   A bot runs from waypoint to waypoint and jumps gaps and steps by itself. A few
   times a second it plays the next moment ahead with a ghost of itself, using the
   real physics and the real clock: if just running on would end in the water or in
   a bar, it looks for something better (jump now, stop at the edge, hop, stay).
   Difficulty is DIFFS[..].dash:
     rash  = chance, each time it sees trouble ahead, that it runs into it anyway
     dither = longest pause (s) before it goes for the next obstacle
     pace  = slowest speed of a bot, as a share of the full bot speed */
import {DIFFS} from './constants.js';
import {rnd} from './utils.js';
import {G,S} from './state.js';
import {course,raceStep,raceGround,rideAt,barAngle} from './race.js';
import {BURN,rocketRound,rocketFor} from './race-twist.js';

const AHEAD=1.5,STEP=1/30,LOOK=.5;
/* is a bar about to sweep through here? Then it is time to hop. */
function barNear(p,t){
  for(var i=0;i<course.bars.length;i++){
    var b=course.bars[i];
    if(Math.abs(p.y-b.y)>.3||Math.hypot(p.x-b.x,p.z-b.z)>b.r+1)continue;
    var s0=barSide(b,p.x,p.z,t),s1=barSide(b,p.x+p.vx*.17,p.z+p.vz*.17,t+.17);
    if(s1!==null&&(Math.abs(s1)<.62||(s0!==null&&s0*s1<0)))return true;
  }
  return false;
}
function barSide(b,x,z,t){
  var a=barAngle(b,t),s=Math.sin(a),c=Math.cos(a),dx=x-b.x,dz=z-b.z;
  return Math.abs(dx*s+dz*c)>b.r+.2?null:dx*c-dz*s;
}
/* aim at the waypoint; how: go, creep (never leave solid ground), hold, hop */
function steer(p,b,how,t,out){
  out[0]=out[1]=0;out[2]=false;
  var w=course.ways[b.i];
  if(!w)return out;
  var x=b.ride?rideAt(b.ride,t,'x')+w.ux*b.off*.5:b.x,z=b.ride?rideAt(b.ride,t,'z')+w.uz*b.off*.5:b.z;
  if(how==='hop'){out[2]=p.grounded;how='hold';}
  if(p.grounded&&!b.blunder&&barNear(p,t))out[2]=true;
  if(how==='hold'){
    if(!p.ride)return out;
    x=rideAt(p.ride,t,'x');z=rideAt(p.ride,t,'z');
  }
  var dx=x-p.x,dz=z-p.z,l=Math.hypot(dx,dz);
  if(l<.05)return out;
  var f=Math.min(1,l*3)*b.pace;dx/=l;dz/=l;
  if(p.grounded){
    var gap=raceGround(p.x+dx*LOOK,p.y,p.z+dz*LOOK,null,t);
    if(how==='creep'){if(gap===null||raceGround(p.x+dx*.9,p.y,p.z+dz*.9,null,t)===null)return out;}
    else if(how==='go'){
      if(gap===null&&l>LOOK)out[2]=true;
      else for(var i=0;i<course.solid.length&&!out[2];i++){
        var o=course.solid[i];
        out[2]=o.h>p.y+.25&&o.h<p.y+1.4&&Math.abs(p.x+dx*.6-o.x)<o.w/2+.3&&Math.abs(p.z+dz*.6-o.z)<o.d/2+.3;
      }
    }
  }
  out[0]=dx*f;out[1]=dz*f;return out;
}
function reached(p,b){
  var w=course.ways[b.i];
  if(!w||!p.grounded||p.tum>0)return false;
  if(b.ride)return p.ride===b.ride;
  return Math.hypot(b.x-p.x,b.z-p.z)<w.reach&&p.y>w.y-.4;
}
function next(p,b,i){
  b.i=i;
  var w=course.ways[i];
  b.ride=null;
  if(!w)return;
  if(w.rides){b.ride=w.rides[b.off>0?w.rides.length-1:0];return;}
  function aside(q){return Math.abs((q[0]-p.x)*w.ux+(q[1]-p.z)*w.uz);}
  var near=w.pts.slice().sort(function(a,c){return aside(a)-aside(c);});
  var q=near.length>2&&b.off>0?near[1]:near[0],o=near.length>1?b.off*.35:b.off*.15;
  b.x=q[0]+w.ux*o;b.z=q[1]+w.uz*o;
}
var ghost={ghost:true,id:null},gb={},gw=[0,0,false];
/* what comes of doing `how` for a moment: metres gained, less for a bar, far less for a swim.
   rocket: with a rocket lit now, until it has burnt out */
function rehearse(p,b,how,jump,bs,rocket){
  var g=ghost,t=G.botT,left0=left(p,b),k;
  ['x','y','z','vx','vy','vz','grounded','ride','tum','off','rkAt','band'].forEach(function(f){g[f]=p[f];});
  if(rocket)g.rkAt=t;
  var ahead=rocket?BURN+.4:AHEAD;
  g.hits=0;gb.i=b.i;gb.x=b.x;gb.z=b.z;gb.ride=b.ride;gb.off=b.off;gb.pace=b.pace;gb.blunder=b.blind>0;
  for(k=0;k<ahead||(!g.grounded&&k<ahead+1);k+=STEP){
    t+=STEP;
    if(gb.i<course.ways.length-1&&reached(g,gb)){next(g,gb,gb.i+1);if(k>.25&&!rocket)return 5;} /* safe there: think again then */
    steer(g,gb,k>.75&&how==='hop'?'hold':how,t,gw);
    if(jump&&!k)gw[2]=true;
    raceStep(g,STEP,gw[0],gw[1],gw[2],bs,t);
    if(g.hits)return -6+3*k;
    if(g.y<p.y-3.4)return -20+k;
  }
  if(!g.grounded&&raceGround(g.x,g.y,g.z,null,t)===null)return -14;
  return Math.max(0,left0-left(g,gb));
}
function left(p,b){
  var w=course.ways[b.i];if(!w)return 0;
  return w.left+Math.hypot((b.ride?b.ride.x:b.x)-p.x,(b.ride?b.ride.z:b.z)-p.z);
}
const PLANS=[['go',true],['creep',false],['hold',false],['hop',false]];
/* returns [x,z,jump] in multiples of the bot's speed */
export function dashBot(p,dt,t){
  var d=DIFFS[S.diff],b=p.rb,out=p.rw||(p.rw=[0,0,false]);
  G.botT=t;
  if(!b){
    b=p.rb={i:0,x:p.x,z:p.z,fire:rnd(0,40),off:rnd(-1,1),pace:rnd(d.dash.pace,1),how:'go',think:rnd(0,.15),wait:rnd(.05,.2)+d.br*rnd(0,1.2),blind:0,stuck:0,best:1e9};
    next(p,b,0);
  }
  if(p.finished){                                     /* clear the line and cheer */
    b.think-=dt;
    if(b.think<0){b.think=rnd(.6,2.2);var h=course.finish,u=rnd(-3.5,3.5),v=rnd(3,9);b.x=h.x+h.ux*u+h.fx*v;b.z=h.z+h.uz*u+h.fz*v;b.jig=Math.random()<.5;}
    var fx=b.x-p.x,fz=b.z-p.z,l=Math.hypot(fx,fz),f=l<.3?0:.5/l;
    out[0]=fx*f;out[1]=fz*f;out[2]=b.jig&&p.grounded&&l<1;return out;
  }
  if(reached(p,b)&&b.i<course.ways.length-1){
    next(p,b,b.i+1);b.think=0;b.stuck=0;b.best=1e9;
    if(Math.random()<.35)b.wait=rnd(0,d.dash.dither);
  }
  /* flung somewhere else: carry on from the nearest waypoint there */
  if(p.tum>0)b.flung=true;
  else if(b.flung&&p.grounded){
    b.flung=false;var bi=b.i,bd=1e9;
    course.ways.forEach(function(w,n){
      var q=Math.abs(w.y-p.y)>1.2?1e9:Math.hypot(w.pts[0][0]-p.x,w.pts[0][1]-p.z);
      if(q<bd){bd=q;bi=n;}
    });
    if(Math.abs(bi-b.i)>2){next(p,b,bi);b.stuck=0;b.best=1e9;}
  }
  /* knocked back behind something: after a while, head for the waypoint before */
  var lf=left(p,b);
  if(lf<b.best-.2){b.best=lf;b.stuck=0;}
  else if((b.stuck+=dt)>6){next(p,b,Math.max(0,b.i-1));b.stuck=0;b.best=1e9;b.wait=0;}
  if(b.stuck>2.5)b.saw=false;                         /* out of patience: chance it */
  b.wait-=dt;b.blind-=dt;b.think-=dt;b.blunder=b.blind>0;
  if(!p.grounded||p.tum>0)return steer(p,b,b.how==='go'?'go':'hold',t,out);
  var jump=false;
  if(b.think<=0){
    /* below zero: it ends badly */
    b.think=rnd(.08,.14);
    b.how='go';
    if(b.blind<=0){
      var v=rehearse(p,b,'go',false,d.dash.speed);
      if(b.wait>0||v<0){
        if(v<0&&!b.saw&&Math.random()<d.dash.rash*(v<-10?.25:1)){b.blind=.9;b.saw=true;}
        else{
          var best=b.wait>0||v<0?-1e9:v;
          PLANS.forEach(function(q){
            if((b.wait>0&&q[0]==='go')||(p.ride&&q[0]==='hop'))return;
            var s=rehearse(p,b,q[0],q[1],d.dash.speed)-(q[0]==='go'?.3:0);
            if(s>best){best=s;b.how=q[0];jump=q[1];}
          });
          if(v>best&&b.wait<=0){b.how='go';jump=false;}
          b.saw=true;
        }
      }else b.saw=false;
    }
    /* a stretch where the rocket gains enough, and ends well. A careless bot does not look that far */
    if(rocketRound()&&!p.rkUsed&&b.how==='go'&&!jump&&b.blind<=0&&b.wait<=0&&(b.fire-=.11)<0){
      b.fire=.4;
      if(rehearse(p,b,'go',false,d.dash.speed,true)>d.dash.speed*(BURN+.4)*1.25||Math.random()<d.dash.rash*.15)rocketFor(p);
    }
  }
  steer(p,b,b.how,t,out);
  if(b.how==='hop')b.how='hold';
  if(jump)out[2]=true;
  return out;
}
