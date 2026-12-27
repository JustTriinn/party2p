/* party2p — avatars module (split from the original single-file build) */
import {PAL,PCOLS,BOTNAMES,SPD} from './constants.js';
import {clamp,lerp,angLerp,now,pick,lin} from './utils.js';
import {scene,tntLight} from './renderer.js';
import {GEO,std,glow,mesh} from './assets.js';
import {G,players,beans,mkPlayer,setPos} from './state.js';
import {groundAt} from './world.js';

function nameTexture(text,col){
  var cv=document.createElement('canvas');cv.width=256;cv.height=64;
  var g=cv.getContext('2d');
  g.font='700 34px "Space Grotesk", sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.lineWidth=7;g.strokeStyle='rgba(8,4,24,.92)';g.strokeText(text,128,34);
  g.fillStyle=col;g.fillText(text,128,34);
  var t=new THREE.CanvasTexture(cv);t.encoding=THREE.sRGBEncoding;t.anisotropy=2;return t;
}
export function buildAvatar(p){
  destroyAvatar(p);
  var r=new THREE.Group();r.position.set(p.rx,p.ry,p.rz);scene.add(r);
  var body=mesh(GEO.box,std(p.col,.5),0,.78,0,.62,.78,.42,r);body.castShadow=true;
  var head=mesh(GEO.sphere,std('#ffffff',.45),0,1.42,0,.52,.52,.52,r);head.castShadow=true;
  mesh(GEO.plane,glow(PAL.deep),-.11,1.48,.265,.07,.09,1,r);
  mesh(GEO.plane,glow(PAL.deep),.11,1.48,.265,.07,.09,1,r);
  var f1=mesh(GEO.box,std(PAL.deep),-.16,.12,0,.18,.24,.26,r);
  var f2=mesh(GEO.box,std(PAL.deep),.16,.12,0,.18,.24,.26,r);
  mesh(GEO.sphere,glow(pick(PCOLS)),0,1.74,0,.18,.18,.18,r);
  var tnt=mesh(GEO.box,glow(PAL.red),0,1.95,0,.34,.34,.34,r);tnt.visible=false;
  var spr=new THREE.Sprite(new THREE.SpriteMaterial({map:nameTexture(p.name,p.col),transparent:true,depthTest:false,fog:false}));
  spr.scale.set(2.2,.55,1);spr.position.set(0,2.35,0);spr.renderOrder=10;r.add(spr);
  var sh=mesh(GEO.circle,new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.42,depthWrite:false,fog:false}),0,.03,0,.95,.95,1);
  sh.rotation.x=-Math.PI/2;
  p.root=r;p.parts={body:body,head:head,f1:f1,f2:f2,tnt:tnt};p.shadow=sh;p.tagSprite=spr;
}
export function destroyAvatar(p){
  if(p.root){scene.remove(p.root);p.root.traverse(function(o){if(o.isSprite){o.material.map.dispose();o.material.dispose();}});p.root=null;}
  if(p.shadow){scene.remove(p.shadow);p.shadow.material.dispose();p.shadow=null;}
  p.parts=null;p.tagSprite=null;
}
export function refreshName(p){
  if(!p.tagSprite)return;
  p.tagSprite.material.map.dispose();
  p.tagSprite.material.map=nameTexture(p.name,p.col);
  p.tagSprite.material.needsUpdate=true;
}
export function avatarUpdate(p,dt){
  if(!p.root)return;
  var k=clamp(dt*14,0,1);
  p.rx=lerp(p.rx,p.x,k);p.ry=lerp(p.ry,p.y,k);p.rz=lerp(p.rz,p.z,k);
  p.ryaw=angLerp(p.ryaw,p.yaw,k);
  var fpHide=(p.id===G.camTarget&&['countdown','play'].indexOf(G.phase)>=0);
  var hidden=fpHide||p.spec||(!p.alive&&['countdown','play','results'].indexOf(G.phase)>=0);
  if(hidden){p.root.visible=false;p.shadow.visible=false;return;}
  p.root.visible=true;
  p.root.position.set(p.rx,p.ry,p.rz);p.root.rotation.y=p.ryaw*Math.PI/180;
  var sp=clamp(p.speed/SPD,0,1.3),t=now()*10,sw=Math.sin(t)*.16*sp;
  p.parts.f1.position.z=sw;p.parts.f2.position.z=-sw;
  p.parts.body.position.y=.78+Math.abs(Math.sin(t))*.05*sp;
  p.parts.body.rotation.x=sp*.1;
  var hot=(G.mode==='tag'&&G.holder===p.id&&G.phase==='play');
  p.parts.tnt.visible=hot;
  if(hot){
    var f=(Math.sin(now()*18)+1)/2*.6;
    p.parts.body.material=std(f>.3?'#ffffff':PAL.red,.5);
    p.parts.tnt.rotation.y+=dt*4;
    tntLight.position.set(p.rx,p.ry+2,p.rz);tntLight.intensity=2.4;
  }else p.parts.body.material=std(p.col,.5);
  if(G.phase==='podium'){p.shadow.visible=false;return;}
  var g=groundAt(G.mode,p.rx,p.ry,p.rz);
  if(g===null){p.shadow.visible=false;return;}
  var h=clamp(p.ry-g,0,8),s=lerp(.95,.32,h/8);
  p.shadow.visible=true;p.shadow.position.set(p.rx,g+.03,p.rz);p.shadow.scale.set(s,s,1);
  p.shadow.material.opacity=lerp(.42,.08,h/8);
}
export function destroyAllAvatars(){Array.from(players.values()).concat(beans).forEach(destroyAvatar);}
export function makeBeans(){
  beans.forEach(destroyAvatar);beans.length=0;
  for(var i=0;i<5;i++){var b=mkPlayer('M'+i,BOTNAMES[i],PCOLS[i%PCOLS.length],true);beans.push(b);buildAvatar(b);}
}
export function lobbyAvatars(){
  destroyAllAvatars();
  var pl=Array.from(players.values()),n=Math.max(1,pl.length);
  pl.forEach(function(p,k){
    var a=k/n*Math.PI*2;
    setPos(p,Math.sin(a)*6,0,Math.cos(a)*6);
    p.yaw=p.ryaw=Math.atan2(-p.x,-p.z)*180/Math.PI;
    p.alive=true;p.spec=false;p.speed=0;buildAvatar(p);
  });
}
