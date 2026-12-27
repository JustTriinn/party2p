/* party2p — camera module (split from the original single-file build) */
import {SPD} from './constants.js';
import {clamp,lerp,angLerp,rnd,now} from './utils.js';
import {CAM,G,S,players,keys,IN,isOut} from './state.js';
import {camera} from './renderer.js';
import {burst,drizzle} from './confetti.js';
import {typing} from './sim.js';

function orbitCam(){
  var sx=0,sy=0,sz=0;
  if(CAM.shake>0){var a=CAM.shake*.22;sx=rnd(-1,1)*a;sy=rnd(-1,1)*a;sz=rnd(-1,1)*a;CAM.shake=Math.max(0,CAM.shake-IN.dtGlobal*2.6);}
  var yr=CAM.syaw*Math.PI/180,pr=CAM.spitch*Math.PI/180,d=CAM.sdist;
  camera.position.set(CAM.sfx-Math.sin(yr)*Math.cos(pr)*d+sx,CAM.sfy+Math.sin(pr)*d+sy,CAM.sfz-Math.cos(yr)*Math.cos(pr)*d+sz);
  camera.lookAt(CAM.sfx,CAM.sfy,CAM.sfz);
}
export function cameraUpdate(dt){
  var playing=G.screen==='hud'&&['countdown','play'].indexOf(G.phase)>=0;
  if(playing){
    if(!typing()&&!G.paused){
      var dx=0,dy=0;
      if(IN.locked){dx=IN.lastMX;dy=IN.lastMY;IN.lastMX=0;IN.lastMY=0;}
      else if(IN.dragging){dx=IN.dragDX;dy=IN.dragDY;IN.dragDX=0;IN.dragDY=0;}
      CAM.yaw-=dx*.16*S.sens;
      CAM.pitch=clamp(CAM.pitch-dy*.13*S.sens*(S.invert?-1:1),-85,85);
    }
    var target=players.get(G.camTarget)||null;
    if(target){
      var bob=Math.sin(now()*10)*.035*clamp(target.speed/SPD,0,1);
      var ex=target.rx,ey=target.ry+1.62+bob,ez=target.rz;
      var yr=CAM.yaw*Math.PI/180,pr=CAM.pitch*Math.PI/180;
      var vx=Math.sin(yr)*Math.cos(pr),vy=Math.sin(pr),vz=Math.cos(yr)*Math.cos(pr);
      var sx=0,sy=0,sz=0;
      if(CAM.shake>0){var a=CAM.shake*.18;sx=rnd(-1,1)*a;sy=rnd(-1,1)*a;sz=rnd(-1,1)*a;CAM.shake=Math.max(0,CAM.shake-dt*2.6);}
      camera.position.set(ex+sx,ey+sy,ez+sz);
      camera.lookAt(ex+vx,ey+vy,ez+vz);
      var sprint=(keys['shift']&&target.speed>4&&!isOut())?1:0;
      CAM.fov=lerp(CAM.fov,S.fov+sprint*5,clamp(dt*6,0,1));
    }else{
      CAM.yaw+=dt*10;
      var yr2=CAM.yaw*Math.PI/180;
      camera.position.set(-Math.sin(yr2)*16,9,-Math.cos(yr2)*16);
      camera.lookAt(0,3,0);
      CAM.fov=lerp(CAM.fov,72,clamp(dt*4,0,1));
    }
  }else if(G.phase==='podium'){
    CAM.yaw+=dt*9;var k=clamp(dt*4,0,1);
    CAM.sfx=lerp(CAM.sfx,0,k);CAM.sfy=lerp(CAM.sfy,2.4,k);CAM.sfz=lerp(CAM.sfz,0,k);
    CAM.syaw=angLerp(CAM.syaw,CAM.yaw,clamp(dt*6,0,1));
    CAM.spitch=lerp(CAM.spitch,13,k);CAM.sdist=lerp(CAM.sdist,11.5,k);CAM.fov=lerp(CAM.fov,68,k);
    orbitCam();
    if(Math.random()<dt*6)burst(rnd(-5,5),.5,rnd(-2,2),8,null,3,8);
  }else{
    CAM.yaw+=dt*6;var k2=clamp(dt*3.2,0,1);
    CAM.sfx=lerp(CAM.sfx,0,k2);CAM.sfy=lerp(CAM.sfy,2.2,k2);CAM.sfz=lerp(CAM.sfz,0,k2);
    CAM.syaw=angLerp(CAM.syaw,CAM.yaw,clamp(dt*5,0,1));
    CAM.spitch=lerp(CAM.spitch,21,k2);CAM.sdist=lerp(CAM.sdist,19,k2);CAM.fov=lerp(CAM.fov,72,k2);
    orbitCam();drizzle(dt);
  }
  if(Math.abs(camera.fov-CAM.fov)>.01){camera.fov=CAM.fov;camera.updateProjectionMatrix();}
}
