/* party2p — COLOR CRAZE bots. Tuning is DIFFS[..].craze:
     see  = seconds, about, before they have found the colour
     slip = chance per floor to be a good deal slower than that
     leap = chance to jump for the square when it is just out of reach as time runs out
   State is p.cb, made anew each round. */
import {DIFFS,GRID,TILE,JUMP,GRAV} from './constants.js';
import {rnd,clamp} from './utils.js';
import {S,G} from './state.js';
import {crazeMid,crazeSide,SQUARES} from './craze.js';

const HOP=2*JUMP/GRAV;     /* seconds in the air */
/* the middle of the closest square in the called colour */
function goal(p){
  var best=null,d=1e9;
  for(var q=0;q<SQUARES;q++)if(+G.cz.f[q]===G.cz.c){
    var m=crazeMid(q),l=Math.max(Math.abs(p.x-m[0]),Math.abs(p.z-m[1]));
    if(l<d){d=l;best=m;}
  }
  return best;
}
/* how far p still is from it (0 = on it) */
function off(p){
  var m=goal(p),h=crazeSide()/2;
  return Math.hypot(Math.max(0,Math.abs(p.x-m[0])-h),Math.max(0,Math.abs(p.z-m[1])-h));
}
/* a spot inside the square, on the near side, so that the next run is short too */
function choose(p,b){
  var m=goal(p),h=crazeSide()/2-rnd(.7,Math.min(b.deep,crazeSide()*.42));
  b.k=1;
  b.ax=clamp(p.x+rnd(-.8,.8),m[0]-h,m[0]+h);
  b.az=clamp(p.z+rnd(-.8,.8),m[1]-h,m[1]+h);
}
export function crazeBot(p,dt){
  var d=DIFFS[S.diff].craze,z=G.cz,b=p.cb,w=GRID*TILE/2-1.2;
  if(!b||b.z!==z)b=p.cb={z:z,step:'',k:-1,ax:p.x,az:p.z,wait:rnd(0,.8),deep:rnd(1.6,5),pace:rnd(.93,1)};
  var step=z.n+'_'+z.ph;
  if(b.step!==step){
    b.step=step;
    if(z.ph===0){b.k=-1;b.wait=rnd(0,.7);b.ax=p.x;b.az=p.z;}
    if(z.ph===1){
      b.k=-1;b.leap=Math.random()<d.leap;
      b.wait=d.see*rnd(.6,1.4)+(Math.random()<d.slip?rnd(.8,2.6):0);
    }
  }
  b.wait-=dt;
  if(z.ph===1&&b.k<0&&b.wait<=0)choose(p,b);
  if(z.ph===0&&b.wait<=0){
    /* stroll towards the middle, where every colour is close */
    b.wait=rnd(.5,1.4);
    b.ax=clamp(p.x*.7+rnd(-3.5,3.5),-w,w);b.az=clamp(p.z*.7+rnd(-3.5,3.5),-w,w);
  }
  var dx=b.ax-p.x,dz=b.az-p.z,l=Math.hypot(dx,dz),f=z.ph===0?.55:b.pace,jump=false;
  if(!p.grounded){
    if(p.y<-.05)return [0,0,false];
    if(l<.05)return [0,0,false];
    var air=(p.vy+Math.sqrt(p.vy*p.vy+2*GRAV*Math.max(0,p.y)))/GRAV;
    f=Math.min(1,l/Math.max(.05,air)/DIFFS[S.diff].bs);       /* come down on the spot */
    return [dx/l*f,dz/l*f,false];
  }
  if(z.ph===2&&b.k<0){ /* never saw it */ return [0,0,false]; }
  if(l<.12)return [0,0,false];
  /* not there yet and the floor is about to go: jump for it, if that is far enough */
  if(z.ph===1&&b.k>=0&&b.leap&&z.t<.12&&off(p)>0&&off(p)<DIFFS[S.diff].bs*HOP){jump=true;}
  /* now and then a hop out of joy */
  if(z.ph===0&&Math.random()<dt*.25)jump=true;
  f=Math.min(f,l*3);
  return [dx/l*f,dz/l*f,jump];
}
