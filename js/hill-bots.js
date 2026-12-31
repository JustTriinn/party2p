/* party2p — KING OF THE HILL bots.
   Up the hill by the slope or a launch pad, round the boulders; on top, get between the
   middle and somebody, the king for choice, and shove them outwards. The king itself keeps
   to the middle. Tuning is DIFFS[..].hill:
     react = seconds someone is in reach before the bot shoves
     off   = degrees the shove may be off
     push  = how hard, compared with a real player's shove
     pace  = how fast it runs, times DIFFS[..].bs
     pads  = chance that it takes a launch pad when one is near */
import {rnd,clamp} from './utils.js';
import {G,players,aliveList} from './state.js';
import {hill} from './hill-map.js';
import {shoveReach,onTop,hillShove} from './hill.js';

const SLIDE=19;                             /* metres a shove moves somebody, roughly */

export function hillBot(p,dt,d){
  var t=d.hill,b=p.hb,r=Math.hypot(p.x,p.z);
  if(!b)b=p.hb={think:rnd(.1,.7),wait:0,x:0,z:0,pad:null,late:1,stuck:0,side:Math.random()<.5?1:-1};
  if(p.fly>0||p.daze>0)return [0,0,false];
  b.think-=dt;
  if(b.think<=0){b.think=rnd(.25,.6);plan(p,b,r,t);}
  /* shove: the king whoever comes, the others preferably outwards */
  var q=inReach(p);
  if(q){
    b.wait+=dt;
    if(b.wait>t.react*b.late&&!(p.shT>0)){
      b.wait=0;b.late=rnd(.6,1.5);
      var yaw=Math.atan2(q.x-p.x,q.z-p.z)*180/Math.PI+rnd(-t.off,t.off);
      p.yaw=yaw;hillShove(p,yaw);
    }
  }else b.wait=Math.max(0,b.wait-dt*.5);
  /* follow whoever it is after, between two thoughts */
  if(b.after){
    var v=players.get(b.after);
    if(v&&v.alive&&onTop(v))behind(b,v);else b.after=null;
  }
  var dx=b.x-p.x,dz=b.z-p.z,l=Math.hypot(dx,dz);
  if(l<.25)return [0,0,false];
  var jump=false;
  dx/=l;dz/=l;
  /* walk round a boulder in the way */
  for(var i=0;i<hill.rocks.length;i++){
    var o=hill.rocks[i],ox=o.x-p.x,oz=o.z-p.z,on=ox*dx+oz*dz,side=ox*dz-oz*dx,room=o.r+.55;
    if(on<0||on>room+1.6||on>l||Math.abs(side)>room||p.y>o.h-.3)continue;
    var e=side>0?-1:1,x=dx+dz*e*1.4,z=dz-dx*e*1.4,m=Math.hypot(x,z);
    dx=x/m;dz=z/m;break;
  }
  /* going nowhere: hop and try another line */
  b.stuck=p.speed<1?b.stuck+dt:0;
  if(b.stuck>.8){b.stuck=0;jump=true;b.think=0;}
  var pace=Math.min(1,l*2)*t.pace;
  return [dx*pace,dz*pace,jump];
}
function inReach(p){
  var best=null,bs=0;
  aliveList().forEach(function(q){
    if(q===p||q.shSafe>0||Math.abs(q.y-p.y)>1.2)return;
    var dx=q.x-p.x,dz=q.z-p.z,l=Math.hypot(dx,dz);
    if(l>shoveReach()*.86)return;
    /* where they would end up: off the top is what counts, up on it helps them */
    var land=Math.hypot(q.x+dx/(l||1)*SLIDE,q.z+dz/(l||1)*SLIDE),up=onTop(q);
    if(land<hill.crown+.3&&(!up||p.id!==G.king))return;
    var s=2-l*.3+(land-hill.crown)*.12+(q.id===G.king?1:0)+(up?.6:0);
    if(s>bs){bs=s;best=q;}
  });
  return best;
}
/* stand on the middle's side of v, close enough to shove */
function behind(b,v){
  var r=Math.hypot(v.x,v.z)||1,k=Math.max(0,r-1.25)/r;
  if(r<.8){b.x=v.x+b.side*.9;b.z=v.z;}else{b.x=v.x*k;b.z=v.z*k;}
}
function plan(p,b,r,t){
  b.after=null;
  if(onTop(p)){
    if(p.id===G.king){var a=rnd(0,6.28),m=rnd(0,.9);b.x=Math.sin(a)*m;b.z=Math.cos(a)*m;return;}
    var k=players.get(G.king);
    if(!k||Math.hypot(k.x-p.x,k.z-p.z)>3||Math.random()>.75){
      k=aliveList().filter(function(q){return q!==p&&onTop(q);}).sort(function(x,y){return Math.hypot(x.x-p.x,x.z-p.z)-Math.hypot(y.x-p.x,y.z-p.z);})[0];
    }
    /* hold the middle, unless somebody is close enough to go for */
    if(k&&Math.hypot(k.x-p.x,k.z-p.z)<3){b.after=k.id;behind(b,k);}else{b.x=rnd(-.6,.6);b.z=rnd(-.6,.6);}
    b.pad=null;return;
  }
  /* on the way up. A pad only when it is about as near as the slope */
  if(r>hill.foot-1.5&&!b.pad&&b.padded!==Math.floor(G.timer/6)){
    b.padded=Math.floor(G.timer/6);
    var near=hill.pads.slice().sort(function(x,y){return Math.hypot(x.x-p.x,x.z-p.z)-Math.hypot(y.x-p.x,y.z-p.z);})[0];
    if(near&&Math.hypot(near.x-p.x,near.z-p.z)<8&&Math.random()<t.pads)b.pad=near;
  }
  if(b.pad&&r>hill.foot-2){b.x=b.pad.x;b.z=b.pad.z;return;}
  b.pad=null;
  var g=Math.atan2(p.x,p.z)+rnd(-.5,.5),in_=clamp(hill.crown*.4,0,2);
  b.x=Math.sin(g)*in_;b.z=Math.cos(g)*in_;
}
