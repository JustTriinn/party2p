/* party2p — COLOR CRAZE bots. Tuning is DIFFS[..].craze:
     see  = seconds, about, before they have found the colour
     slip = chance per floor to be a good deal slower than that
     leap = chance to jump for the square when it is just out of reach as time runs out
   State is p.cb, made anew each round. */
import {DIFFS,GRID,TILE,JUMP,GRAV} from './constants.js';
import {rnd,clamp} from './utils.js';
import {S,G} from './state.js';
import {CRAZE_BLOCK} from './craze.js';

const HOP=2*JUMP/GRAV;     /* seconds in the air */
/* how far p still is from the called square (0 = on it), and which corner that is */
function square(){var q=G.cz.f.indexOf(String(G.cz.c));return [q>1?1:-1,q%2?1:-1];}
function off(p){var s=square();return Math.hypot(Math.max(0,-p.x*s[0]),Math.max(0,-p.z*s[1]));}
/* a spot inside the square, not far from its edge, so that the next run is short */
function choose(p,b){
  var s=square(),h=GRID*TILE/2-1;
  b.k=1;
  b.ax=s[0]*clamp(Math.max(p.x*s[0],0)+rnd(.7,b.deep),.9,h);
  b.az=s[1]*clamp(Math.max(p.z*s[1],0)+rnd(.7,b.deep),.9,h);
  clear(b);
}
/* nobody can stand in the block in the middle */
function clear(b){
  var r=CRAZE_BLOCK+.6;
  if(Math.abs(b.ax)<r&&Math.abs(b.az)<r)b.ax=b.ax<0?-r:r;
}
/* does the block stand in the way of a straight line? */
function blocked(x,z,u,v){
  var r=CRAZE_BLOCK+.36;
  for(var i=1;i<16;i++)if(Math.abs(x+(u-x)*i/16)<r&&Math.abs(z+(v-z)*i/16)<r)return true;
  return false;
}
/* the way to the spot, round a corner of the block if that stands in between */
function way(p,b){
  var best=null,bd=1e9,c=CRAZE_BLOCK+.6;
  if(blocked(p.x,p.z,b.ax,b.az))[[c,c],[c,-c],[-c,c],[-c,-c]].forEach(function(q){
    var a=Math.hypot(q[0]-p.x,q[1]-p.z);
    if(a<.25||blocked(p.x,p.z,q[0],q[1]))return;
    var d=a+Math.hypot(q[0]-b.ax,q[1]-b.az)+(blocked(q[0],q[1],b.ax,b.az)?2:0);if(d<bd){bd=d;best=q;}
  });
  return best?[best[0]-p.x,best[1]-p.z]:[b.ax-p.x,b.az-p.z];
}
export function crazeBot(p,dt){
  var d=DIFFS[S.diff].craze,z=G.cz,b=p.cb,h=GRID*TILE/2-1.2;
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
    b.ax=clamp(p.x*.8+rnd(-3.5,3.5),-h,h);b.az=clamp(p.z*.8+rnd(-3.5,3.5),-h,h);clear(b);
  }
  var w=way(p,b),dx=w[0],dz=w[1],l=Math.hypot(dx,dz),f=z.ph===0?.55:b.pace,jump=false;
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
