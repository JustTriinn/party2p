/* party2p — potato module: the hot potato itself.
   There is only ever one, so a single object sits in the holder's arms, in your
   own hands in first person, or flies between two beans when it is passed. */
import {PAL,BLAST} from './constants.js';
import {clamp,lerp,rnd,lin,now} from './utils.js';
import {scene,camera,potatoLight} from './renderer.js';
import {GEO,mesh} from './assets.js';
import {G,ME,players,firstPerson} from './state.js';
import {groundAt} from './world.js';
import {tagUnder} from './potato-map.js';
import {AGEO,stdA,soft} from './avatars.js';
import {burst} from './confetti.js';
import {A} from './audio.js';

/* 0 = just out of the oven, 1 = about to burst */
export function potatoHeat(){return clamp(1-G.fuse/Math.max(1,G.tt),0,1);}

/* a lumpy, slightly bent oval; the bumps depend only on direction, so the seam closes */
function potatoGeo(){
  var g=new THREE.SphereGeometry(.5,48,32),a=g.attributes.position;
  for(var i=0;i<a.count;i++){
    var x=a.getX(i)*2,y=a.getY(i)*2,z=a.getZ(i)*2;
    var r=1+.05*Math.sin(x*3.1+1)*Math.cos(y*4.3)+.045*Math.sin(z*4.7+x*2.2+2)+.03*Math.cos(y*7.1-z*3);
    [[.5,.55,.67],[-.7,.2,.69],[.1,-.6,.79],[.75,-.1,-.65],[-.4,.6,-.69],[-.25,-.35,-.9]].forEach(function(e){
      var d=1-(x*e[0]+y*e[1]+z*e[2]);r-=.09*Math.exp(-d*70);
    });
    a.setXYZ(i,x*.5*r+y*y*.05,y*.5*r,z*.5*r);
  }
  g.computeVertexNormals();
  var n=g.attributes.normal; /* same normal on both sides of the seam */
  for(var k=0;k<=32;k++){
    var s=k*49,e=s+48,v=new THREE.Vector3(n.getX(s)+n.getX(e),n.getY(s)+n.getY(e),n.getZ(s)+n.getZ(e)).normalize();
    n.setXYZ(s,v.x,v.y,v.z);n.setXYZ(e,v.x,v.y,v.z);
  }
  return g;
}
var uHeat={value:0};
/* earthy skin with freckles; cracks open and glow as it cooks */
var skin=new THREE.MeshStandardMaterial({color:lin('#c08a4e'),roughness:.8,metalness:0});
skin.onBeforeCompile=function(sh){
  sh.uniforms.uHeat=uHeat;
  sh.vertexShader='varying vec3 vPot;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPot=position;');
  sh.fragmentShader=[
    'uniform float uHeat; varying vec3 vPot;',
    'float ph(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}',
    'float pn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);',
    ' return mix(mix(mix(ph(i),ph(i+vec3(1,0,0)),f.x),mix(ph(i+vec3(0,1,0)),ph(i+vec3(1,1,0)),f.x),f.y),',
    '  mix(mix(ph(i+vec3(0,0,1)),ph(i+vec3(1,0,1)),f.x),mix(ph(i+vec3(0,1,1)),ph(i+vec3(1,1,1)),f.x),f.y),f.z);}',
    'float crackLine(){float w=pn(vPot*9.0)*.5;return 1.0-abs(pn(vPot*vec3(5.0,6.5,5.0)+w)*2.0-1.0);}'
  ].join('\n')+'\n'+sh.fragmentShader
    .replace('#include <color_fragment>','#include <color_fragment>\n'+
      'float blot=pn(vPot*6.0),freck=smoothstep(.74,.86,pn(vPot*26.0));\n'+
      'float crk=smoothstep(.985-.13*uHeat,1.0,crackLine());\n'+
      'diffuseColor.rgb*=(.78+.42*blot)*(1.0-.5*freck);\n'+
      'diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.42,.27,.20),uHeat*(.35+.5*blot));\n'+
      'diffuseColor.rgb*=1.0-.8*crk;')
    .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+
      'totalEmissiveRadiance+=vec3(1.0,.30,.05)*crk*(.25+2.6*uHeat)+vec3(.85,.10,.02)*uHeat*uHeat*.28;');
};
var pot=new THREE.Group();pot.visible=false;scene.add(pot);
var body=mesh(potatoGeo(),skin,0,0,0,.66,.5,.5,pot);body.castShadow=true;

/* your own hands around it, in first person */
var hands=new THREE.Group();hands.visible=false;scene.add(hands);
var mitts=[-1,1].map(function(s){
  var g=new THREE.Group();g.position.set(s*.225,-.03,.03);g.rotation.set(-1.05,0,s*.42);hands.add(g);
  return [mesh(AGEO.capsule,stdA(PAL.violet,.42),0,-.18,0,.15,.3,.15,g),mesh(GEO.sphere,stdA(PAL.violet,.42),0,.02,0,.165,.18,.165,g)];
});

/* marker above the holder, drawn over everything so it can be found behind a block */
function dotTex(){
  var cv=document.createElement('canvas');cv.width=cv.height=64;
  var g=cv.getContext('2d'),r=g.createRadialGradient(32,32,2,32,32,32);
  r.addColorStop(0,'rgba(255,255,255,.9)');r.addColorStop(.5,'rgba(255,255,255,.4)');r.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=r;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(cv);
}
function arrowTex(){
  var cv=document.createElement('canvas');cv.width=cv.height=64;var g=cv.getContext('2d');
  g.beginPath();g.moveTo(10,16);g.lineTo(54,16);g.lineTo(32,52);g.closePath();
  g.lineJoin='round';g.lineWidth=9;g.strokeStyle='rgba(8,4,24,.92)';g.stroke();
  g.fillStyle='#fff';g.fill();return new THREE.CanvasTexture(cv);
}
var markHere=lin(PAL.orange),markOther=lin(PAL.cyan);
var mark=new THREE.Sprite(new THREE.SpriteMaterial({map:arrowTex(),color:lin(PAL.orange),transparent:true,depthTest:false,fog:false}));
mark.scale.set(.55,.55,1);mark.renderOrder=11;mark.visible=false;scene.add(mark);

/* how far the burst reaches, drawn on the floor around the holder; after the burst
   the same ring races outwards as the shock wave */
var zone=new THREE.Group();zone.visible=false;zone.rotation.x=-Math.PI/2;scene.add(zone);
function zoneMat(){return new THREE.MeshBasicMaterial({color:lin(PAL.orange),transparent:true,depthWrite:false,fog:false,side:THREE.DoubleSide});}
var fill=mesh(GEO.circle,zoneMat(),0,0,0,2,2,1,zone),rim=mesh(new THREE.RingGeometry(.955,1,72),zoneMat(),0,0,.004,1,1,1,zone);
var _col=new THREE.Color(),wave=0,hotRed=lin(PAL.red),cool=lin(PAL.orange).lerp(hotRed,.55);
function drawZone(x,y,z,size,line,tint,col){
  zone.visible=true;zone.position.set(x,y,z);zone.scale.set(size,size,1);
  rim.material.opacity=line;fill.material.opacity=tint;
  fill.material.color.copy(col);rim.material.color.copy(col);
}

/* steam */
var puffs=[],puffT=0,sTex=dotTex();
for(var i=0;i<16;i++){
  var s=new THREE.Sprite(new THREE.SpriteMaterial({map:sTex,color:0xffffff,transparent:true,opacity:0,depthWrite:false}));
  s.visible=false;scene.add(s);puffs.push({m:s,life:0,max:1,size:.2,vx:0,vz:0});
}
function puff(size){
  for(var i=0;i<puffs.length;i++){var p=puffs[i];if(p.life>0)continue;
    p.life=p.max=rnd(.6,1.1);p.size=size;p.vx=rnd(-.15,.15);p.vz=rnd(-.15,.15);
    p.m.position.set(pot.position.x+rnd(-.12,.12)*size*3,pot.position.y+.1,pot.position.z+rnd(-.12,.12)*size*3);
    p.m.visible=true;return;}
}

var from=new THREE.Vector3(),to=new THREE.Vector3(),fly=0,flyFor=.26,lift=0,spin=0,jolt=0,tickT=0,flash=0;
/* it changed hands (or a fresh one dropped in): start the throw */
export function potatoTo(id,fresh){
  var p=players.get(id);if(!p)return;
  if(fresh||!pot.visible){from.set(p.rx,p.ry+9,p.rz);flyFor=.5;lift=0;}
  else{from.copy(pot.position);flyFor=.26;lift=.9;}
  fly=flyFor;tickT=0;
}
export function potatoBoom(x,y,z){
  burst(x,y+1,z,34,'#f3d48a',8,10); /* mash */
  burst(x,y+1,z,22,'#9a6232',7,9);  /* skin */
  burst(x,y+1,z,18,PAL.orange,6,8);
  pot.position.set(x,y+1,z);for(var i=0;i<8;i++)puff(.9);
  potatoLight.position.set(x,y+1.6,z);flash=1;pot.visible=false;wave=1;zone.position.set(x,y+.05,z);
}
/* runs after the camera has moved, so the first-person potato never lags behind */
export function potatoUpdate(dt){
  puffs.forEach(function(p){
    if(p.life<=0)return;
    p.life-=dt;if(p.life<=0){p.m.visible=false;return;}
    var k=1-p.life/p.max;
    p.m.position.x+=p.vx*dt;p.m.position.z+=p.vz*dt;p.m.position.y+=dt*(.5+p.size);
    p.m.scale.setScalar(p.size*(.6+1.5*k));p.m.material.opacity=.34*Math.sin(Math.PI*Math.min(1,k*1.15+.05));
  });
  flash=Math.max(0,flash-dt*2.5);
  var p=G.mode==='tag'&&G.phase==='play'&&G.holder?players.get(G.holder):null;
  if(!p||!p.alive||!p.parts){
    pot.visible=hands.visible=mark.visible=false;fly=0;potatoLight.intensity=flash*9;
    wave=G.mode==='tag'?Math.max(0,wave-dt*2.2):0;
    if(wave>0)drawZone(zone.position.x,zone.position.y,zone.position.z,BLAST*(1-wave*wave*.8),wave,wave*.5,cool);
    else zone.visible=false;
    return;
  }
  var heat=potatoHeat(),mine=firstPerson(p);
  uHeat.value=heat;
  var shiver=heat*heat*.022,jx=rnd(-shiver,shiver),jy=rnd(-shiver,shiver);
  if(mine){
    camera.updateMatrixWorld();
    jolt=lerp(jolt,p.grounded?0:clamp(-p.vy*.006,-.05,.05),clamp(dt*10,0,1));
    var bob=Math.sin(now()*10)*.012*clamp(p.speed/6,0,1);
    to.set(jx*.5,-.35+bob+jolt+jy*.5,-.62);
    camera.localToWorld(to);
  }else{
    p.parts.up.in.updateWorldMatrix(true,false);
    to.set(jx,.88+jy,.44);p.parts.up.in.localToWorld(to);
  }
  if(fly>0){
    fly=Math.max(0,fly-dt);
    var k=1-fly/flyFor;
    pot.position.lerpVectors(from,to,lift?k:k*k);pot.position.y+=Math.sin(Math.PI*k)*lift;
    pot.rotation.x+=dt*13;spin=pot.rotation.y;
    if(!fly&&!lift)burst(to.x,to.y,to.z,8,PAL.orange,2,3);
  }else{
    pot.position.copy(to);
    if(mine){pot.quaternion.copy(camera.quaternion);pot.rotateZ(.12);pot.rotateX(.25);}
    else pot.rotation.set(0,p.ryaw*Math.PI/180,.12);
  }
  pot.visible=true;
  var swell=1+heat*heat*.10*(1+Math.sin(now()*(6+heat*8)));
  pot.scale.setScalar((mine?.52:1)*swell);body.castShadow=!mine;
  hands.visible=mine&&!fly;
  if(hands.visible){
    hands.position.copy(to);hands.quaternion.copy(camera.quaternion);hands.scale.setScalar(.72);
    var hm=stdA(soft(p.col),.42);mitts.forEach(function(m){m[0].material=m[1].material=hm;});
  }
  mark.visible=p.id!==ME;
  /* blue-green when the ground is between you and the holder */
  mark.material.color.copy(tagUnder(p.ry)===tagUnder((players.get(G.camTarget)||p).ry)?markHere:markOther);
  mark.position.set(p.rx,p.ry+2.95+Math.sin(now()*4)*.09,p.rz);
  potatoLight.position.set(pot.position.x,pot.position.y+.5,pot.position.z);
  potatoLight.intensity=Math.max(flash*9,(mine?.35:.8)+heat*(mine?.8:2));
  /* the ring reddens as the potato cooks and pulses through the last seconds */
  var beat=G.fuse<3.5?.5+.5*Math.sin(now()*13):0;
  var fl=groundAt('tag',p.rx,p.ry,p.rz);
  wave=0;drawZone(p.rx,(fl===null?p.ry:fl)+.05,p.rz,BLAST,.65+heat*.15+beat*.2,.07+heat*.12+beat*.14,_col.copy(cool).lerp(hotRed,heat));
  puffT-=dt;
  if(puffT<=0){puffT=lerp(.24,.07,heat);puff(mine?.07:.26);}
  /* ticks speed up as it cooks, and get louder the closer it is */
  tickT-=dt;
  if(tickT<=0){
    tickT=G.fuse<3?.16:lerp(1,.32,heat);
    var near=p.id===ME?1:clamp(1-Math.hypot(p.rx-camera.position.x,(p.ry+1.6-camera.position.y)*2,p.rz-camera.position.z)/16,.12,.8);
    A.tone(560+heat*420,.05,'triangle',-120,0,.34*near);
  }
}
