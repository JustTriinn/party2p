/* party2p — KING OF THE HILL: the island, and how you move on it.
   A round island with one hill in the middle and a flat stone top, the crown. The ground is
   a formula, hillHeight(), so every client has the same one. Boulders on the slope and the
   launch pads at its foot are placed from the round's seed, in the same pattern on every
   side, so no starting place is better than another. */
import {PAL,GRAV,JUMP} from './constants.js';
import {clamp,mulberry32} from './utils.js';
import {G,CAM,ME,setPos} from './state.js';
import {bumpMove,bumpReset} from './bump.js';
import {burst} from './confetti.js';
import {A} from './audio.js';
import {swimFx} from './feel.js';

/* crown = radius of the flat top, foot = where the slope ends, edge = where the sea begins,
   top = height of the hill. The bigger one is for more than eight. */
const SIZES=[{crown:3.5,foot:13.5,edge:18.5,top:4.5,sides:3},{crown:4.5,foot:16.5,edge:22.5,top:5.2,sides:4}];
const HEAVY=.85;   /* the crown slows whoever wears it, so nobody keeps it for free */
const BODY=.32,WET=-9,PAD_R=1.15,PAD_UP=16.5;
export {PAD_R};
/* {crown,foot,edge,top,sides, turn, rocks:[{x,z,r,h,y}], pads:[{x,z,a}]} */
export let hill=null;

/* the size is in the lowest bit of the seed; never 0 */
export function hillSeed(rnd,big){return ((rnd&~1)|(big?1:0))>>>0||2;}
export function loadHill(seed){
  if(hill&&hill.seed===seed)return hill;
  var rng=mulberry32(seed>>>0),s=SIZES[seed&1],i,k;
  hill=Object.assign({seed:seed,turn:rng()*Math.PI*2,rocks:[],pads:[]},s);
  var part=Math.PI*2/s.sides,spots=[],n=2+(rng()<.5?1:0);
  /* one side's boulders, clear of the path that runs up from the pad (at angle 0) */
  for(i=0;i<60&&spots.length<n;i++){
    var a=part*(.2+.6*rng()),r=s.crown+2.4+rng()*(s.foot-s.crown-2),R=.75+rng()*.6;
    if(spots.every(function(q){return Math.hypot(q.r*Math.cos(q.a)-r*Math.cos(a),q.r*Math.sin(q.a)-r*Math.sin(a))>q.R+R+1.6;}))
      spots.push({a:a,r:r,R:R,h:1.1+rng()*1.1});
  }
  for(k=0;k<s.sides;k++){
    var t=hill.turn+k*part;
    spots.forEach(function(q){
      var x=Math.sin(t+q.a)*q.r,z=Math.cos(t+q.a)*q.r;
      hill.rocks.push({x:x,z:z,r:q.R,h:hillHeight(x,z)+q.h,y:hillHeight(x,z)});
    });
    var d=s.foot+2;
    hill.pads.push({x:Math.sin(t)*d,z:Math.cos(t)*d,a:t});
  }
  return hill;
}
/* height of the ground itself, or null over the sea */
export function hillHeight(x,z){
  if(!hill)return 0;
  var r=Math.hypot(x,z);
  if(r>hill.edge+.25)return null;
  var t=clamp((hill.foot-r)/(hill.foot-hill.crown),0,1);
  return hill.top*t*t*(3-2*t);
}
/* what carries someone at (x,y,z): the ground, or a boulder they are above */
export function hillGround(x,y,z,prevY){
  var g=hillHeight(x,z);
  if(!hill)return g;
  hill.rocks.forEach(function(o){
    if((y>=o.h-.34||(prevY!=null&&prevY>=o.h))&&(g===null||o.h>g)&&Math.hypot(x-o.x,z-o.z)<o.r+.2)g=o.h;
  });
  return g;
}
/* how far a ray gets before the ground or a boulder stops it, at most max; for the cameras */
export function hillRay(ox,oy,oz,dx,dy,dz,max){
  if(!hill)return max;
  for(var t=.2;t<max;t+=.2){
    var x=ox+dx*t,y=oy+dy*t,z=oz+dz*t,g=hillHeight(x,z);
    if(g!==null&&y<g+.12&&y>-3)return t;
    for(var i=0;i<hill.rocks.length;i++){
      var o=hill.rocks[i];
      if(y<o.h+.1&&Math.hypot(x-o.x,z-o.z)<o.r+.1)return t;
    }
  }
  return max;
}
/* starting places: a ring at the water's edge */
export function hillSpawn(k,n){
  var a=hill.turn+.35+k/Math.max(1,n)*Math.PI*2,r=hill.edge-1.4;
  return [Math.sin(a)*r,.05,Math.cos(a)*r];
}
/* Short steps, so a slow phone and a fast PC move alike. p.fly = seconds during which someone
   thrown by a pad can hardly steer, until they land; p.daze the same after a shove, landed or not. */
export function hillStep(p,dt,wx,wz,jump,speed){
  var n=Math.max(1,Math.ceil(dt*60-.01)),h=dt/n,i;
  if(G.king===p.id)speed*=HEAVY;
  if(jump&&p.grounded&&!(p.daze>0)){p.vy=JUMP;p.grounded=false;if(p.id===ME)A.sfx('jump');}
  for(i=0;i<n;i++)step(p,h,wx*speed,wz*speed);
  p.speed=Math.hypot(p.vx,p.vz);
  if(p.speed>.3)p.yaw=Math.atan2(p.vx,p.vz)*180/Math.PI;
}
function step(p,h,wx,wz){
  p.fly=Math.max(0,(p.fly||0)-h);p.daze=Math.max(0,(p.daze||0)-h);
  var k=clamp(h*(p.daze>0?.5:p.fly>0?1.2:12),0,1),i,o,l,was=p.grounded;
  p.vx+=(wx-p.vx)*k;p.vz+=(wz-p.vz)*k;
  p.x+=p.vx*h;p.z+=p.vz*h;bumpMove(p,h);
  for(i=0;i<hill.rocks.length;i++){
    o=hill.rocks[i];
    if(p.y>=o.h-.3)continue;
    l=Math.hypot(p.x-o.x,p.z-o.z);
    if(l<o.r+BODY){l=l||.01;p.x=o.x+(p.x-o.x)*(o.r+BODY)/l;p.z=o.z+(p.z-o.z)*(o.r+BODY)/l;}
  }
  /* below the edge: the cliff is solid */
  l=Math.hypot(p.x,p.z);
  if(p.y<-.4&&l<hill.edge+.6&&l>0){p.x*=(hill.edge+.6)/l;p.z*=(hill.edge+.6)/l;}
  var prev=p.y;
  p.vy-=GRAV*h;p.y+=p.vy*h;
  var g=p.y<-.4?null:hillGround(p.x,p.y,p.z,prev);
  p.wasGround=was;p.grounded=false;
  /* running downhill keeps your feet on the ground */
  if(g!==null&&(p.y<=g||(was&&p.vy<=0&&p.y-g<.25))){
    p.y=g;
    if(p.vy<=0){
      p.vy=0;p.grounded=true;if(!was)p.fly=0;
      if(!was&&p.id===ME)A.sfx('land');
    }
  }
  if(p.grounded)for(i=0;i<hill.pads.length;i++){
    o=hill.pads[i];
    if(Math.hypot(p.x-o.x,p.z-o.z)<PAD_R)launch(p);
  }
  if(p.y<WET)swim(p);
}
/* thrown in an arc that comes down on the near half of the crown */
function launch(p){
  var r=Math.hypot(p.x,p.z)||1,air=(PAD_UP+Math.sqrt(Math.max(0,PAD_UP*PAD_UP-2*GRAV*hill.top)))/GRAV,v=(r-hill.crown*.45)/air;
  p.vx=-p.x/r*v;p.vz=-p.z/r*v;p.vy=PAD_UP;p.kx=p.kz=0;p.grounded=false;p.fly=air+.1;
  burst(p.x,.4,p.z,12,PAL.amber,3,6);
  if(p.id===ME){A.tone(260,.32,'sine',620,0,.5);CAM.shake=Math.max(CAM.shake,.25);}
}
/* in the sea: back to the water's edge, facing the hill */
function swim(p){
  burst(p.x,WET,p.z,22,PAL.cyan,4,7);swimFx(p,WET);
  var a=Math.random()*Math.PI*2,r=hill.edge-1.4;
  setPos(p,Math.sin(a)*r,.05,Math.cos(a)*r);
  p.vx=p.vz=p.vy=p.fly=p.daze=0;bumpReset(p);p.yaw=p.ryaw=Math.atan2(-p.x,-p.z)*180/Math.PI;p.hb=null;
  if(p.id===ME){CAM.yaw=p.yaw;CAM.pitch=0;}
}
