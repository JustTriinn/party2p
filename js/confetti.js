/* party2p — confetti module (split from the original single-file build) */
import {PCOLS} from './constants.js';
import {rnd,pick,lin} from './utils.js';
import {scene} from './renderer.js';
import {GEO} from './assets.js';

var CN=460,CONF=[],confMesh;
var _m4=new THREE.Matrix4(),_q=new THREE.Quaternion(),_e=new THREE.Euler(),_v=new THREE.Vector3(),_s=new THREE.Vector3(),_c=new THREE.Color();
(function(){
  confMesh=new THREE.InstancedMesh(GEO.plane,new THREE.MeshBasicMaterial({side:THREE.DoubleSide,fog:false,transparent:true,opacity:.96}),CN);
  confMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);confMesh.frustumCulled=false;scene.add(confMesh);
  for(var i=0;i<CN;i++){
    CONF.push({life:0,x:0,y:-999,z:0,vx:0,vy:0,vz:0,rx:0,ry:0,rz:0,sx:0,sy:0,sz:0,s:.14});
    _m4.makeScale(0,0,0);confMesh.setMatrixAt(i,_m4);confMesh.setColorAt(i,_c.setRGB(1,1,1));
  }
  confMesh.instanceMatrix.needsUpdate=true;if(confMesh.instanceColor)confMesh.instanceColor.needsUpdate=true;
})();
export function burst(x,y,z,n,col,spread,up){
  n=n||20;spread=spread||5;up=up||6;var made=0;
  for(var i=0;i<CN;i++){var c=CONF[i];if(c.life>0)continue;
    c.life=rnd(.8,1.6);c.x=x+rnd(-.3,.3);c.y=y+rnd(0,.5);c.z=z+rnd(-.3,.3);
    c.vx=rnd(-spread,spread);c.vy=rnd(up*.4,up);c.vz=rnd(-spread,spread);
    c.sx=rnd(-7,7);c.sy=rnd(-7,7);c.sz=rnd(-7,7);
    c.rx=rnd(0,6.3);c.ry=rnd(0,6.3);c.rz=rnd(0,6.3);c.s=rnd(.09,.2);
    confMesh.setColorAt(i,_c.copy(lin(col||pick(PCOLS))));
    if(++made>=n)break;
  }
  if(confMesh.instanceColor)confMesh.instanceColor.needsUpdate=true;
}
export function confettiUpdate(dt){
  var dirty=false;
  for(var i=0;i<CN;i++){var c=CONF[i];if(c.life<=0)continue;
    c.life-=dt;dirty=true;
    if(c.life<=0){_m4.makeScale(0,0,0);confMesh.setMatrixAt(i,_m4);continue;}
    c.vy-=7*dt;c.x+=c.vx*dt;c.y+=c.vy*dt;c.z+=c.vz*dt;
    c.rx+=c.sx*dt;c.ry+=c.sy*dt;c.rz+=c.sz*dt;
    if(c.life<.4)c.s=Math.max(.02,c.s-dt*.3);
    _e.set(c.rx,c.ry,c.rz);_q.setFromEuler(_e);_v.set(c.x,c.y,c.z);_s.set(c.s,c.s,c.s);
    _m4.compose(_v,_q,_s);confMesh.setMatrixAt(i,_m4);
  }
  confMesh.visible=dirty;
  if(dirty)confMesh.instanceMatrix.needsUpdate=true;
}
export function drizzle(dt){
  if(Math.random()<dt*9){
    for(var i=0;i<CN;i++){var c=CONF[i];if(c.life>0)continue;
      c.life=rnd(3,5.5);c.x=rnd(-22,22);c.y=rnd(15,23);c.z=rnd(-22,22);
      c.vx=rnd(-.5,.5);c.vy=rnd(-2.2,-1);c.vz=rnd(-.5,.5);
      c.sx=rnd(-3,3);c.sy=rnd(-3,3);c.sz=rnd(-3,3);c.s=.12;
      confMesh.setColorAt(i,_c.copy(lin(pick(PCOLS))));
      if(confMesh.instanceColor)confMesh.instanceColor.needsUpdate=true;
      break;
    }
  }
}
