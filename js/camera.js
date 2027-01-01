/* party2p — camera module (split from the original single-file build) */
import {SPD} from './constants.js';
import {clamp,lerp,angLerp,rnd,now} from './utils.js';
import {LOW,CAM,G,S,ME,players,sprinting,IN,inRound} from './state.js';
import {camera} from './renderer.js';
import {burst,drizzle} from './confetti.js';
import {typing} from './sim.js';
import {rayWorld} from './royale-map.js';
import {aimZoom,tilt} from './royale.js';
import {stunView} from './rocks.js';
import {hillRay} from './hill-map.js';
import {tagRay} from './potato-map.js';
import {shopCam} from './shop.js';
import {obstacleRay,viewOffset} from './view.js';
import {beanSize} from './twist.js';

/* The field of view is measured top to bottom, so an upright phone would see only a
   narrow slit. Open it up until the sides show enough; wider screens are unaffected. */
function screenFov(f){
  var side=Math.tan(f*.83*Math.PI/360)/camera.aspect;
  return Math.max(f,Math.min(104,Math.atan(side)*360/Math.PI));
}
function orbitCam(){
  var sx=0,sy=0,sz=0;
  if(CAM.shake>0){var a=CAM.shake*.22;sx=rnd(-1,1)*a;sy=rnd(-1,1)*a;sz=rnd(-1,1)*a;CAM.shake=Math.max(0,CAM.shake-IN.dtGlobal*2.6);}
  var yr=CAM.syaw*Math.PI/180,pr=CAM.spitch*Math.PI/180,d=CAM.sdist;
  camera.position.set(CAM.sfx-Math.sin(yr)*Math.cos(pr)*d+sx,CAM.sfy+Math.sin(pr)*d+sy,CAM.sfz-Math.cos(yr)*Math.cos(pr)*d+sz);
  camera.lookAt(CAM.sfx,CAM.sfy,CAM.sfz);
}
/* ---------------- watching another player ----------------
   A chase camera: it stays behind the player and turns with them. Dragging looks
   around, and a moment after letting go it swings back behind. */
var CHASE_DIST=5.2,CHASE_PITCH=-17,watched=null,lookT=0;
/* how far back the camera can go before a block or a pad gets in the way */
function chaseRoom(yaw,pitch,dist){
  var dx=-Math.sin(yaw)*Math.cos(pitch)*dist,dy=-Math.sin(pitch)*dist,dz=-Math.cos(yaw)*Math.cos(pitch)*dist;
  if(G.mode==='royale')return Math.max(.8,rayWorld(CAM.sfx,CAM.sfy,CAM.sfz,dx/dist,dy/dist,dz/dist,dist+.3)-.3);
  if(G.mode==='hill')return Math.max(1.2,hillRay(CAM.sfx,CAM.sfy,CAM.sfz,dx/dist,dy/dist,dz/dist,dist+.3)-.3);
  if(G.mode==='tag')return Math.max(1.2,tagRay(CAM.sfx,CAM.sfy,CAM.sfz,dx/dist,dy/dist,dz/dist,dist+.3)-.3);
  return Math.max(1.5,obstacleRay(CAM.sfx,CAM.sfy,CAM.sfz,dx/dist,dy/dist,dz/dist,dist,.25));
}
function chaseCam(target,dt){
  var y=target.ry+(1.5-LOW*.7*target.low)*beanSize();
  if(watched!==target.id){
    watched=target.id;lookT=0;
    CAM.yaw=target.ryaw;CAM.pitch=CHASE_PITCH;CAM.sfy=y;CAM.sdist=CHASE_DIST;
  }
  lookT=IN.dragging?1.5:lookT-dt;
  if(lookT<=0){
    CAM.yaw=angLerp(CAM.yaw,target.ryaw,clamp(dt*3,0,1));
    CAM.pitch=lerp(CAM.pitch,CHASE_PITCH,clamp(dt*2,0,1));
  }
  CAM.pitch=clamp(CAM.pitch,-75,8);
  CAM.sfx=target.rx;CAM.sfz=target.rz;
  CAM.sfy=Math.abs(y-CAM.sfy)>4?y:lerp(CAM.sfy,y,clamp(dt*9,0,1)); /* softens their jumps */
  CAM.syaw=CAM.yaw;CAM.spitch=-CAM.pitch;
  var room=chaseRoom(CAM.yaw*Math.PI/180,CAM.pitch*Math.PI/180,CHASE_DIST);
  CAM.sdist=room<CAM.sdist?room:lerp(CAM.sdist,room,clamp(dt*4,0,1));
  orbitCam();
  CAM.fov=lerp(CAM.fov,S.fov,clamp(dt*6,0,1));
}
export function cameraUpdate(dt){
  var playing=G.screen==='hud'&&inRound();
  IN.frameAt=now();
  if(playing){
    if(!typing()&&!G.paused){
      var dx=0,dy=0;
      if(IN.locked){dx=IN.lastMX;dy=IN.lastMY;IN.lastMX=0;IN.lastMY=0;}
      else if(IN.dragging){dx=IN.dragDX;dy=IN.dragDY;IN.dragDX=0;IN.dragDY=0;}
      var fine=S.sens*(aimZoom()?CAM.fov/S.fov:1); /* the same hand movement covers the same bit of screen */
      CAM.yaw-=dx*.16*fine;
      CAM.pitch=clamp(CAM.pitch-dy*.13*fine*(S.invert?-1:1),-85,85);
    }else IN.lastMX=IN.lastMY=0; /* moved while typing: not a turn to make up for later */
    var target=players.get(G.camTarget)||null;
    if(!target||target.id===ME)watched=null;
    if(target&&target.id!==ME)chaseCam(target,dt);
    else if(target){
      var bob=target.cr===2?0:Math.sin(now()*10)*.035*clamp(target.speed/SPD,0,1)*(CAM.third?0:1);
      var ex=target.rx,ey=target.ry+(1.62-LOW*target.low)*beanSize()+bob,ez=target.rz;
      var yr=CAM.yaw*Math.PI/180,pr=CAM.pitch*Math.PI/180;
      var vx=Math.sin(yr)*Math.cos(pr),vy=Math.sin(pr),vz=Math.cos(yr)*Math.cos(pr);
      var sx=0,sy=0,sz=0;
      if(CAM.shake>0){var a=CAM.shake*.18;sx=rnd(-1,1)*a;sy=rnd(-1,1)*a;sz=rnd(-1,1)*a;CAM.shake=Math.max(0,CAM.shake-dt*2.6);}
      var out=stunView(dt),off=viewOffset(target,[ex,ey,ez],[vx,vy,vz],yr,dt);
      if(off){ex+=off[0];ey+=off[1];ez+=off[2];}
      else if(out>0){
        /* stunned: pull back behind your own bean, as far as the walls allow */
        var p2=lerp(pr,clamp(pr,-.7,-.12),out);
        vx=Math.sin(yr)*Math.cos(p2);vy=Math.sin(p2);vz=Math.cos(yr)*Math.cos(p2);
        var bx=-vx*4.4*out,by=-vy*4.4*out+.35*out,bz=-vz*4.4*out,bl=Math.hypot(bx,by,bz);
        if(bl>.01){var far=Math.max(0,tagRay(ex,ey,ez,bx/bl,by/bl,bz/bl,bl+.25)-.25)/bl;ex+=bx*far;ey+=by*far;ez+=bz*far;}
      }
      CAM.at=[ex,ey,ez];
      camera.position.set(ex+sx,ey+sy,ez+sz);
      camera.lookAt(ex+vx,ey+vy,ez+vz);
      if(CAM.roll)camera.rotateZ(CAM.roll*Math.PI/180);           /* knocked, see feel.js */
      if(tilt&&G.mode==='royale')camera.rotateZ(tilt*Math.PI/180);   /* hit by a shotgun */
      var sprint=target.cr===2?2:(sprinting()&&target.speed>4&&!target.cr)?1:0;
      var zoom=aimZoom();
      CAM.fov=lerp(CAM.fov,zoom||S.fov+sprint*5,clamp(dt*(zoom?16:6),0,1));
    }else{
      CAM.yaw+=dt*10;
      var yr2=CAM.yaw*Math.PI/180;
      camera.position.set(-Math.sin(yr2)*16,9,-Math.cos(yr2)*16);
      camera.lookAt(0,3,0);
      CAM.fov=lerp(CAM.fov,72,clamp(dt*4,0,1));
    }
  }else if(G.screen==='shop'){watched=null;shopCam();
  }else if(G.phase==='podium'){
    /* sway in front of the winners; from behind, the others would stand in the way */
    watched=null;CAM.yaw=Math.sin(now()*.22)*50;var k=clamp(dt*4,0,1);
    /* aim below the winners, which lifts them into the part above the standings */
    var low=CAM.cover*CAM.sdist*Math.tan(camera.fov*Math.PI/360);
    CAM.sfx=lerp(CAM.sfx,0,k);CAM.sfy=lerp(CAM.sfy,2.4-low,k);CAM.sfz=lerp(CAM.sfz,0,k);
    CAM.syaw=angLerp(CAM.syaw,CAM.yaw,clamp(dt*6,0,1));
    CAM.spitch=lerp(CAM.spitch,13,k);CAM.sdist=lerp(CAM.sdist,11.5,k);CAM.fov=lerp(CAM.fov,68,k);
    orbitCam();
    if(Math.random()<dt*6)burst(rnd(-5,5),.5,rnd(-2,2),8,null,3,8);
  }else{
    /* paused in a round: circle the arena, but come back looking the same way */
    var pausedView=inRound();
    watched=null;if(!pausedView)CAM.yaw+=dt*6;
    var k2=clamp(dt*3.2,0,1);
    CAM.sfx=lerp(CAM.sfx,0,k2);CAM.sfy=lerp(CAM.sfy,2.2,k2);CAM.sfz=lerp(CAM.sfz,0,k2);
    CAM.syaw=pausedView?CAM.syaw+dt*6:angLerp(CAM.syaw,CAM.yaw,clamp(dt*5,0,1));
    CAM.spitch=lerp(CAM.spitch,21,k2);CAM.sdist=lerp(CAM.sdist,19,k2);CAM.fov=lerp(CAM.fov,72,k2);
    orbitCam();drizzle(dt);
  }
  var fov=screenFov(CAM.fov);
  if(Math.abs(camera.fov-fov)>.01){camera.fov=fov;camera.updateProjectionMatrix();}
}
