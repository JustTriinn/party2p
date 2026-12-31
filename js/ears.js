/* party2p — hearing: where a sound comes from, and how much of it gets here.
   soundAt() plays anything of audio.js at a spot in the world: from the left or right of
   where the camera looks, softer and duller with distance, duller still from behind or when
   something is in the way. With a headset you also hear behind and above (HRTF).
   Your own sounds, menus and round signals don't go through here. */
import {clamp,isTouch} from './utils.js';
import {G,players,me,ME,LOW} from './state.js';
import {camera} from './renderer.js';
import {A} from './audio.js';
import {rayWorld} from './royale-map.js';
import {tagRay} from './potato-map.js';
import {hillRay} from './hill-map.js';

var q=new THREE.Quaternion(),v=new THREE.Vector3(),live=0;
/* half as loud at about 10 m, nothing at all from `range` on */
export function falloff(d,range){
  var k=clamp(1-d/range,0,1);return k*k/(1+d/25);
}
/* what is heard here of something at (x,y,z): vol 0 to 1, cut = the highest tone left in Hz,
   x y z = its direction as the camera sees it (right, up, back). null = nothing.
   floor = the least of it that is always heard, for news about the round */
export function hear(x,y,z,range,floor){
  var w=players.get(G.camTarget)||me(),e=camera.position;
  if(w)e={x:w.rx,y:w.ry+1.5-LOW*w.low,z:w.rz};
  var dx=x-e.x,dy=y-e.y,dz=z-e.z,d=Math.hypot(dx,dy,dz);
  var vol=falloff(d,range);
  if(vol<.004&&!floor)return null;
  if(d<.6)return {vol:1,cut:20000,x:0,y:0,z:-1};
  var ray=G.mode==='royale'?rayWorld:G.mode==='tag'?tagRay:G.mode==='hill'?hillRay:null;
  var cut=900+17000*Math.pow(clamp(1-d/range,0,1),2);
  if(ray&&ray(e.x,e.y,e.z,dx/d,dy/d,dz/d,d)<d-.4){vol*=.6;cut*=.35;}
  v.set(dx/d,dy/d,dz/d).applyQuaternion(q.copy(camera.quaternion).conjugate());
  var back=Math.max(0,v.z);
  return {vol:Math.max(vol*(1-.2*back),floor||0),cut:Math.max(450,cut*(1-.45*back)),x:v.x,y:v.y,z:v.z};
}
/* play = function that calls A.sfx, A.tone, A.noise or A.gun; guns = 'gun' for a gunshot,
   'hiss' for a silenced one, which stays sharp far away: dulled, nothing of it would be left */
export function soundAt(x,y,z,range,play,floor,guns){
  if(!A.ctx||A.muted)return;
  var h=hear(x,y,z,range,floor);
  /* in a big firefight the faintest go first */
  if(!h||live>24&&h.vol<.06||live>60)return;
  live++;setTimeout(function(){live--;},700);
  if(guns==='hiss')h.cut=Math.max(h.cut,7000);
  /* a lot of work for the machine: some phones, and in a big firefight whatever comes after the
     first dozen, get plain left and right */
  h.hrtf=!isTouch()&&live<=12;
  A.at(h,play,guns);
}
/* the same for something a player does; for who I play or watch it is simply here */
export function soundBy(p,range,play,floor){
  if(p.id===ME||p.id===G.camTarget)play();
  else soundAt(p.rx,p.ry+1,p.rz,range,play,floor);
}

/* ---- footsteps ----
   Only where it matters who is near. Worked out from how everyone moves on this screen, so
   nothing is sent. The faster, the further they carry; crouched makes none. */
const STEPS={royale:1,tag:1},STRIDE=2.1;
var gait=new Map();
export function stepsTick(dt){
  if(!STEPS[G.mode]||dt<=0){gait.clear();return;}
  players.forEach(function(p){
    var g=gait.get(p.id);
    if(!p.alive||p.spec){gait.delete(p.id);return;}
    if(!g){gait.set(p.id,{x:p.x,y:p.y,z:p.z,d:0,air:0});return;}
    var l=Math.hypot(p.x-g.x,p.z-g.z),s=l/dt,up=Math.abs(p.y-g.y)/dt;
    g.x=p.x;g.y=p.y;g.z=p.z;
    if(s>25)return;                        /* put somewhere else, not walked */
    /* a guest is not told who is in the air, but no hill is this steep */
    if(up>s*.9+1.2){g.air+=dt;return;}
    var fell=g.air>.25;g.air=0;
    if(p.cr||s<1.5&&!fell)return;
    g.d+=l;if(g.d<STRIDE&&!fell)return;
    g.d=0;footstep(p,s,fell);
  });
}
function footstep(p,s,fell){
  var own=p.id===ME||p.id===G.camTarget;
  if(own&&fell)return;                     /* has its own landing sound */
  soundBy(p,fell?20:Math.min(22,s*2.8),function(){
    var k=own?.12:fell?1.1:.8;
    A.noise(.07,8,750+Math.random()*350,k);A.tone(95,.07,'sine',-35,0,k*.45);
  });
}
