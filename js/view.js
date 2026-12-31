/* party2p — third person view
   S.view 1 = the camera hangs behind your own bean, in every mode (settings.js, key V).
   CAM.back is how far back it is right now, in metres; 0 = through your own eyes, which it
   falls back to when a wall is right behind you. CAM.third says which of the two is drawn.
   Shots and rocks still leave from the bean: aimFrom() turns what the crosshair points at
   into the direction from there, so whatever stands in front of the bean stops them. */
import {clamp,lerp} from './utils.js';
import {S,G,CAM,players} from './state.js';
import {obstacles} from './world.js';
import {rayWorld} from './royale-map.js';
import {hillRay} from './hill-map.js';
import {tagRay} from './potato-map.js';
import {WATER} from './race.js';
import {bigTargets} from './twist.js';
import {scopeView,aimZoom,rayBean,posOf} from './royale.js';

/* metres back, up and to the right of the eyes. Not 4.4 back: in Floor is Lava you start 4.4
   from the middle, and a camera exactly over the middle of the lava sees lava drawn over
   everything. Over the shoulder where you aim guns */
const BEHIND={back:4.6,up:.75,side:0},SHOULDER={back:3.1,up:.2,side:.62},SIGHTS={back:1.9,up:.1,side:.52},
      BIG=.45,                             /* metres further aside past your own BIG HEADS head, or it covers what you aim at */
      GAP=.3,SHUT=.75,OPEN=1.15,AIM_FAR=60;    /* GAP = kept clear of walls; below SHUT it goes back into the eyes, above OPEN out again */

/* How far a ray from o along the unit vector d gets before a block stops it, at most max.
   A block it starts in does not count: the player is touching it. */
export function obstacleRay(ox,oy,oz,dx,dy,dz,max,pad){
  var best=max;
  for(var i=0;i<obstacles.length;i++){
    var o=obstacles[i],bottom=G.mode==='lava'?o.h-1:G.mode==='race'?o.h-o.t:-1,t0=0,t1=best;
    for(var a=0;a<3&&t0<=t1;a++){
      var p=a===0?ox:a===1?oy:oz,d=a===0?dx:a===1?dy:dz;
      var lo=(a===0?o.x-o.w/2:a===1?bottom:o.z-o.d/2)-pad,hi=(a===0?o.x+o.w/2:a===1?o.h:o.z+o.d/2)+pad;
      if(Math.abs(d)<1e-6){if(p<lo||p>hi)t1=-1;continue;}
      var u=(lo-p)/d,v=(hi-p)/d;
      t0=Math.max(t0,Math.min(u,v));t1=Math.min(t1,Math.max(u,v));
    }
    if(t0<=t1&&t0>0&&t0<best)best=t0;
  }
  return best;
}
function cast(ox,oy,oz,dx,dy,dz,max){
  return G.mode==='hill'?hillRay(ox,oy,oz,dx,dy,dz,max):G.mode==='royale'?rayWorld(ox,oy,oz,dx,dy,dz,max):G.mode==='tag'?tagRay(ox,oy,oz,dx,dy,dz,max):obstacleRay(ox,oy,oz,dx,dy,dz,max,.02);
}
/* the share of the way from a to a+v that is free */
function free(a,x,y,z){var l=Math.hypot(x,y,z);return l<.01?1:cast(a[0],a[1],a[2],x/l,y/l,z/l,l)/l;}
/* the camera stays above the floor of TNT Run, the lava and the sea */
function lowest(p){return G.mode==='tile'||G.mode==='craze'?(p.ry>-.3?.3:-1e3):G.mode==='lava'?G.lavaH+.4:G.mode==='race'?WATER+.6:-1e3;}

/* Where the camera goes for player p, whose eyes are at e, looking along v (a unit vector,
   yr = its yaw in radians). Moves CAM.back and answers with the offset from the eyes. */
export function viewOffset(p,e,v,yr,dt){
  var zoom=aimZoom(),want=S.view&&!scopeView();      /* the scope is for the eye */
  if(!want&&CAM.back<.01){CAM.back=0;CAM.third=false;return null;}
  var o=G.mode!=='royale'?BEHIND:zoom?SIGHTS:SHOULDER,rx=-Math.cos(yr),rz=Math.sin(yr);
  var k=clamp(dt*12,0,1);CAM.up=lerp(CAM.up,o.up,k);CAM.side=lerp(CAM.side,o.side+(bigTargets()?BIG:0),k);
  /* first up and aside, then straight back, with room for the corners of the picture */
  var sx=rx*CAM.side,sy=CAM.up,sz=rz*CAM.side,l=Math.hypot(sx,sy,sz)||1;
  var f=clamp((cast(e[0],e[1],e[2],sx/l,sy/l,sz/l,l+GAP)-GAP)/l,0,1),a=[e[0]+sx*f,e[1]+sy*f,e[2]+sz*f];
  var bx=-v[0]*o.back,by=-v[1]*o.back,bz=-v[2]*o.back,room=free(a,bx,by,bz);
  [[.28,.18],[-.28,.18],[.28,-.18],[-.28,-.18]].forEach(function(c){room=Math.min(room,free(a,bx+rx*c[0],by+c[1],bz+rz*c[0]));});
  if(room<1)room=Math.max(0,room-.15/o.back);
  room*=o.back;
  var low=lowest(p);if(v[1]>.01)room=Math.min(room,Math.max(0,(a[1]-low)/v[1]));
  if(!want||room<(CAM.third?SHUT:OPEN))room=0;
  CAM.back=room===0?lerp(Math.min(CAM.back,o.back),0,clamp(dt*18,0,1)):room<CAM.back?room:lerp(CAM.back,room,clamp(dt*7,0,1));
  if(CAM.back<.01)CAM.back=0;
  CAM.third=CAM.back>=SHUT;
  var s=f*clamp(CAM.back/SHUT,0,1);
  return [sx*s-v[0]*CAM.back,sy*s-v[1]*CAM.back,sz*s-v[2]*CAM.back];
}
/* From where p shoots or throws (ex,ey,ez), the direction to whatever is under the crosshair.
   Angles in degrees. clear is false when something nearer to p is in the way. */
export function aimFrom(p,ex,ey,ez,yaw,pitch){
  if(!CAM.back)return {yaw:yaw,pitch:pitch,clear:true};
  var y=yaw*Math.PI/180,q=pitch*Math.PI/180,d=[Math.sin(y)*Math.cos(q),Math.sin(q),Math.cos(y)*Math.cos(q)],c=CAM.at;
  /* only from beside p onwards: what is between the camera and p does not count */
  var s=Math.max(0,(ex-c[0])*d[0]+(ey-c[1])*d[1]+(ez-c[2])*d[2]),b=[c[0]+d[0]*s,c[1]+d[1]*s,c[2]+d[2]*s];
  var t=Math.max(1.2,cast(b[0],b[1],b[2],d[0],d[1],d[2],AIM_FAR)),who=false;
  players.forEach(function(o){
    if(o===p||!o.alive||o.spec)return;
    var g=posOf(o),h=rayBean(b[0],b[1],b[2],d[0],d[1],d[2],o,g[0],g[1],g[2]);
    if(h&&h.t<t){t=h.t+.05;who=true;}
  });
  var x=b[0]+d[0]*t-ex,h=b[1]+d[1]*t-ey,z=b[2]+d[2]*t-ez,l=Math.hypot(x,h,z)||1;
  return {yaw:Math.atan2(x,z)*180/Math.PI,pitch:Math.asin(clamp(h/l,-1,1))*180/Math.PI,
    clear:cast(ex,ey,ez,x/l,h/l,z/l,l)>l-(who?.4:.35)};
}
