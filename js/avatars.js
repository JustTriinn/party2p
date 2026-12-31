/* party2p — avatars module (split from the original single-file build) */
import {PAL,PCOLS,BOTNAMES,SPD} from './constants.js';
import {clamp,lerp,angLerp,turnTo,now,pick,lin} from './utils.js';
import {scene} from './renderer.js';
import {GEO,mesh} from './assets.js';
import {G,CAM,ME,players,beans,mkPlayer,setPos,inRound,firstPerson,standUp,lastSeen,nameHidden} from './state.js';
import {groundAt} from './world.js';
import {royaleAvatar} from './royale-look.js';
import {outline} from './outline.js';
import {giveTo} from './give.js';
import {dress,poseWear} from './wear.js';
import {bigHeads,beanSize} from './twist.js';
import {crowned} from './bounty.js';
import {noHat,putCrown} from './bounty-look.js';
import {bodyCol} from './teams.js';
import {CROWD,joinCrowd,leaveCrowd} from './crowd.js';

export const AGEO={
  capsule:CROWD?new THREE.CapsuleGeometry(.5,.5,7,20):new THREE.CapsuleGeometry(.5,.5,10,22),
  cyl:new THREE.CylinderGeometry(.5,.5,1,18),
  smile:new THREE.TorusGeometry(1,.16,10,28,2.1),
  ring:new THREE.TorusGeometry(.5,.12,12,30)
};
var CREAM='#d9cfc4';
/* The hood and the face plate cut into each other at a flat angle, so the edge of the face
   follows their facets. Finer balls with the poles facing front keep that edge smooth. */
var HEAD=new THREE.SphereGeometry(.5,48,32).rotateX(Math.PI/2);
/* On a phone (crowd.js): the half of the face that is inside the hood is left out, and the
   smallest balls are simpler. */
var FACE=CROWD?new THREE.SphereGeometry(.5,48,18,0,Math.PI*2,0,Math.PI*.56).rotateX(Math.PI/2):HEAD,
  SMALL=CROWD?new THREE.SphereGeometry(.5,14,10):GEO.sphere;
export const SHOP_ID='SHOP';   /* the bean that tries on clothes, see shop.js */
/* Pull player colours toward a softer, less saturated tone for avatar bodies. */
var softened={};
export function soft(hex){return softened[hex]||(softened[hex]=soften(hex,.82));}
function soften(hex,s){
  var n=parseInt(hex.slice(1),16),r=(n>>16&255)/255,g=(n>>8&255)/255,b=(n&255)/255;
  var mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,h=0,sa=0;
  if(mx!==mn){var d=mx-mn;sa=l>.5?d/(2-mx-mn):d/(mx+mn);
    h=mx===r?((g-b)/d+(g<b?6:0)):mx===g?((b-r)/d+2):((r-g)/d+4);h/=6;}
  sa*=s;
  function hue(p,q,t){if(t<0)t+=1;if(t>1)t-=1;if(t<1/6)return p+(q-p)*6*t;if(t<.5)return q;if(t<2/3)return p+(q-p)*(2/3-t)*6;return p;}
  var q2=l<.5?l*(1+sa):l+sa-l*sa,p2=2*l-q2;
  function c2(x){var v=Math.round(x*255).toString(16);return v.length<2?'0'+v:v;}
  return '#'+c2(hue(p2,q2,h+1/3))+c2(hue(p2,q2,h))+c2(hue(p2,q2,h-1/3));
}
/* Avatar-only materials: bright output is rolled off below the bloom threshold
   so characters keep their colour and shading without picking up a neon halo.
   Lit ones also get a soft sky-coloured rim that lifts them off the scenery. */
var matCache={};
var RIM='  gl_FragColor.rgb+=diffuseColor.rgb*vec3(.75,.85,1.0)*pow(1.0-abs(dot(normalize(vViewPosition),normal)),3.0)*.55;\n',
  ROLL='  float pk=max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b));\n'+
    '  if(pk>.42) gl_FragColor.rgb*=(.42+.36*(1.0-exp((.42-pk)/.36)))/pk;';
export function noBloom(m,rim){
  m.onBeforeCompile=function(sh){
    sh.fragmentShader=sh.fragmentShader.replace('#include <output_fragment>','#include <output_fragment>\n'+(rim?RIM:'')+ROLL);
  };
  m.customProgramCacheKey=function(){return rim?'bean-rim':'bean';};
  return m;
}
export function stdA(hex,rough){
  var k='s'+hex+(rough||.62);
  if(!matCache[k])matCache[k]=noBloom(new THREE.MeshStandardMaterial({color:lin(hex),roughness:rough||.62,metalness:.05}),true);
  return matCache[k];
}
/* body of the bean holding the hot potato: flushes red as the potato cooks.
   Only one bean can hold it, so one material is enough. */
var hotMat=null;
function flushed(col,t){
  if(!hotMat)hotMat=noBloom(new THREE.MeshStandardMaterial({roughness:.42,metalness:.05}),true);
  hotMat.color.copy(lin(col)).lerp(lin(PAL.red),t);return hotMat;
}
function glowA(hex){
  var k='g'+hex;
  if(!matCache[k])matCache[k]=noBloom(new THREE.MeshBasicMaterial({color:lin(hex),fog:false}));
  return matCache[k];
}

function nameTexture(text,col){
  var cv=document.createElement('canvas');cv.width=256;cv.height=64;
  var g=cv.getContext('2d');
  g.font='700 34px "Space Grotesk", sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.lineWidth=7;g.strokeStyle='rgba(8,4,24,.92)';g.strokeText(text,128,34);
  g.fillStyle=col;g.fillText(text,128,34);
  var t=new THREE.CanvasTexture(cv);t.encoding=THREE.sRGBEncoding;t.anisotropy=2;return t;
}
/* joint heights on the bean, in metres */
var HIP=.35,NECK=1.12,CROWN=1.83;
/* A group that turns around height y. Parts go into .in and keep the plain
   whole-bean coordinates. */
function pivot(parent,y){
  var g=new THREE.Group(),inner=new THREE.Group();
  g.position.y=y;inner.position.y=-y;g.add(inner);parent.add(g);
  g.in=inner;return g;
}
/* soft round shadow right under a bean: marks where it will land */
var blob=null;
function blobTex(){
  if(blob)return blob;
  var cv=document.createElement('canvas');cv.width=cv.height=64;
  var g=cv.getContext('2d'),gr=g.createRadialGradient(32,32,0,32,32,32);
  gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.45,'rgba(255,255,255,.75)');gr.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=gr;g.fillRect(0,0,64,64);
  return blob=new THREE.CanvasTexture(cv);
}
export function buildAvatar(p){
  destroyAvatar(p);
  var r=new THREE.Group();r.position.set(p.rx,p.ry,p.rz);scene.add(r);
  var col=soft(bodyCol(p));
  /* The torso leans from the hips, the head nods from the neck and the antenna
     whips from its root, so each hangs in its own pivot; feet stay on the root. */
  var up=pivot(r,HIP),hd=pivot(up.in,NECK),an=pivot(hd.in,CROWN);
  /* rounded bean body with cream belly + stubby arms */
  var body=mesh(AGEO.capsule,stdA(col,.42),0,.72,0,.66,.64,.62,up.in);body.castShadow=true;
  mesh(GEO.sphere,stdA(CREAM,.55),0,.68,.21,.42,.52,.24,up.in).castShadow=true;
  /* arms swing from the shoulder, not from their middle */
  var arms=[-1,1].map(function(sx){
    var sh=new THREE.Group();sh.position.set(sx*.27,.93,.02);up.in.add(sh);
    mesh(AGEO.capsule,stdA(col,.42),0,-.17,0,.17,.25,.17,sh).castShadow=true;return sh;
  });
  /* belt with a buckle, so the body reads as a suit */
  var belt=mesh(AGEO.ring,stdA(PAL.deep,.5),0,.60,0,.57,.55,.5,up.in);belt.rotation.x=Math.PI/2;
  mesh(GEO.rbox,stdA('#ffc15e',.35),0,.60,.325,.13,.11,.05,up.in);
  /* hood in the player's colour around a cream face, with eyes, catchlights,
     cheeks and a little smile */
  var head=mesh(HEAD,stdA(col,.42),0,1.44,0,.88,.86,.86,hd.in);head.castShadow=true;
  mesh(FACE,stdA(CREAM,.45),0,1.42,.115,.70,.64,.66,hd.in);
  var eyes=[];
  [-1,1].forEach(function(sx){
    eyes.push(mesh(SMALL,stdA(PAL.deep,.25),sx*.135,1.46,.415,.12,.18,.07,hd.in));
    eyes.push(mesh(SMALL,glowA('#ffffff'),sx*.135-.024,1.505,.448,.042,.05,.02,hd.in));
    mesh(SMALL,stdA('#ff8fb8',.8),sx*.235,1.32,.355,.11,.06,.04,hd.in);
  });
  var smile=mesh(AGEO.smile,glowA(PAL.deep),0,1.345,.436,.06,.06,.06,hd.in);
  smile.rotation.z=-Math.PI/2-1.05;
  /* antenna: stem + glowing bobble */
  mesh(AGEO.cyl,stdA(PAL.deep,.5),0,1.93,0,.04,.18,.04,an.in);
  var bobble=mesh(GEO.sphere,glowA(soft(pick(PCOLS))),0,2.05,0,.19,.19,.19,an.in);
  /* round feet */
  var f1=mesh(GEO.sphere,stdA(PAL.deep,.55),-.19,.15,.05,.26,.18,.36,r);f1.castShadow=true;
  var f2=mesh(GEO.sphere,stdA(PAL.deep,.55),.19,.15,.05,.26,.18,.36,r);f2.castShadow=true;
  var spr=new THREE.Sprite(new THREE.SpriteMaterial({map:nameTexture(p.name,col),transparent:true,depthTest:false,fog:false}));
  spr.scale.set(2.2,.55,1);spr.position.set(0,2.45,0);spr.renderOrder=10;r.add(spr);
  var sh=mesh(GEO.plane,new THREE.MeshBasicMaterial({map:blobTex(),color:0x000000,transparent:true,opacity:.6,depthWrite:false,fog:false}),0,.03,0,1.25,1.25,1);
  sh.rotation.x=-Math.PI/2;
  p.root=r;p.parts={body:body,head:head,f1:f1,f2:f2,arms:arms,eyes:eyes,blink:Math.random()*4,
    up:up,neck:hd,ant:an,
    /* animation state, see pose() */
    phase:Math.random()*6.28,seed:Math.random()*6.28,slide:0,v:0,dir:1,vy:0,air:0,fall:0,sq:0,sqV:0,ax:0,az:0,avx:0,avz:0};p.shadow=sh;p.tagSprite=spr;
  if(CROWD)thin(p,bobble);
  dress(p.parts,r,crowned(p)?noHat(p.wear):p.wear);
  if(crowned(p))putCrown(p.parts);
}
/* on a phone crowd.js draws the plain bean: hand it the shapes, and keep only what moves */
function thin(p,bobble){
  var a=p.parts,shapes=function(g){return g.children.filter(function(m){return m.isMesh;});};
  [a.body,a.head,bobble,a.arms[0].children[0]].forEach(function(m){m.userData.own=true;});   /* in the bean's own colour */
  joinCrowd(p,{up:shapes(a.up.in),neck:shapes(a.neck.in),ant:shapes(a.ant.in),arm:shapes(a.arms[0]),
    foot:[new THREE.Mesh(a.f1.geometry,a.f1.material)]},{rim:RIM,roll:ROLL,blob:blobTex()});   /* the size of a foot is that of f1 */
  a.arms[1].clear();
  ['f1','f2'].forEach(function(k){var o=new THREE.Object3D();o.position.copy(a[k].position);o.scale.copy(a[k].scale);a[k].removeFromParent();p.root.add(o);a[k]=o;});
  a.bobble=bobble;a.stub=new THREE.Object3D();a.ant.in.add(a.stub);   /* hidden by a hat, as the antenna is */
}
/* new clothes on the podium, where nobody is built again by itself */
export function redress(p){if(p&&p.root&&G.phase==='podium')buildAvatar(p);}
export function destroyAvatar(p){
  if(p.root){scene.remove(p.root);p.root.traverse(function(o){if(o.isSprite){o.material.map.dispose();o.material.dispose();}});p.root=null;}
  if(p.shadow){scene.remove(p.shadow);p.shadow.material.dispose();p.shadow=null;}
  p.parts=null;p.tagSprite=null;leaveCrowd(p);
}
export function refreshName(p){
  if(!p.tagSprite)return;
  p.tagSprite.material.map.dispose();
  p.tagSprite.material.map=nameTexture(p.name,soft(bodyCol(p)));
  p.tagSprite.material.needsUpdate=true;
}
/* Walk, sprint, jump, land and idle in one blended pose. The step cycle is driven
   by the ground the bean really covers on screen, so the feet keep pace at any
   speed, online players included, and stop when it stops. */
function pose(p,dt,vx,vy,vz,turn,airborne,carry){
  var a=p.parts,i,yr=p.ryaw*Math.PI/180;
  /* walking backwards: the steps and the lean run the other way */
  a.dir+=((vx*Math.sin(yr)+vz*Math.cos(yr)<-.4*Math.hypot(vx,vz)-.05?-1:1)-a.dir)*(1-Math.exp(-dt*12));
  a.v+=(Math.min(Math.hypot(vx,vz),10)-a.v)*(1-Math.exp(-dt*14));
  a.vy+=(clamp(vy,-14,14)-a.vy)*(1-Math.exp(-dt*20));
  if(airborne)a.fall=Math.min(a.fall,a.vy);
  else if(a.fall<0){a.sqV+=Math.max(a.fall,-10)*.42;a.fall=0;} /* landing thump */
  a.air+=((airborne?1:0)-a.air)*(1-Math.exp(-dt*16));
  /* squash and stretch on a spring, so a landing wobbles out */
  a.sqV+=(-190*a.sq-15*a.sqV)*dt;a.sq=clamp(a.sq+a.sqV*dt,-.28,.2);

  var w=clamp(a.v/SPD,0,1.35),run=clamp((a.v-SPD)/1.4,0,1),gait=clamp(w*1.7,0,1)*(1-a.air),air=a.air;
  a.phase=(a.phase+dt*a.dir*(a.v>.15?(5+a.v*1.35)/beanSize():0)+Math.PI*2)%(Math.PI*2);
  var ph=a.phase,s=Math.sin(ph),c=Math.cos(ph),hop=Math.abs(s),rest=1-clamp(w*3,0,1);
  var breath=Math.sin(now()*2.3+a.seed)*rest*(1-air);

  /* feet: push off the toe, swing through high, land on the heel */
  for(i=0;i<2;i++){
    var foot=i?a.f2:a.f1,fp=i?ph+Math.PI:ph,side=i?-1:1;
    var fs=Math.sin(fp),fc=Math.cos(fp),roll=fc*Math.abs(fc)*.75*gait;
    foot.position.y=.12+Math.max(0,fs)*(.17+.08*run)*gait+Math.abs(roll)*.07+air*.12;
    foot.position.z=.05-fc*(.23+.09*run)*gait+air*side*.13;
    foot.rotation.x=roll+air*(.35+side*.25);
  }

  /* torso: bounce off each step, waddle over the standing foot, twist against
     the legs, lean into speed and turns */
  var bank=clamp(turn/50,-1,1)*.16*clamp(w,0,1);
  /* crouched the body sinks between the feet; sliding, it leans back behind them */
  var low=p.low||0;a.slide+=((p.cr===2?1:0)-a.slide)*(1-Math.exp(-dt*14));
  for(i=0;i<2;i++){foot=i?a.f2:a.f1;foot.position.z+=low*(i?-.1:.12)+a.slide*(i?.42:.5);foot.rotation.x-=a.slide*.6;}
  a.up.position.set(s*.045*gait,HIP-low*.12+hop*(.085+.035*run)*gait*(1-low*.6)+air*.03,-a.slide*.1);
  a.up.rotation.set(low*.22-a.slide*.75+(.09*w+.13*run)*a.dir*(1-air)+clamp(-a.vy*.018,-.16,.14)*air,c*.2*gait,-s*.13*gait-bank);
  var st=1+a.sq+(hop-.55)*.09*gait+breath*.014+clamp(Math.abs(a.vy)*.014,0,.1)*air,wide=1/Math.sqrt(st);
  st*=1-low*.3;wide*=1+low*.08;
  a.up.scale.set(wide,st,wide);

  /* head stays level while the body works, with a small nod per step */
  a.neck.rotation.set(-a.up.rotation.x*.6+Math.cos(ph*2)*.05*gait+breath*.02,-c*.16*gait+Math.sin(now()*.7+a.seed)*.16*rest,s*.10*gait+bank*.5);

  a.neck.scale.setScalar(bigHeads()?1.75:1);

  /* antenna: a light spring dragged about by all of the above */
  var kick=w*(1-air);
  a.avx+=(-150*(a.ax+.22*w)-7*a.avx+Math.sin(ph*2)*34*kick-a.vy*4*air)*dt;a.ax=clamp(a.ax+a.avx*dt,-.9,.9);
  a.avz+=(-150*a.az-7*a.avz+s*30*kick+turn*.5*kick)*dt;a.az=clamp(a.az+a.avz*dt,-.7,.7);
  a.ant.rotation.set(a.ax,0,a.az);

  /* arms pump against the legs, fly up in a jump, and hug the potato when carrying */
  for(i=0;i<2;i++){
    var arm=a.arms[i],sx=i?1:-1,swing=sx*c*(.75+.45*run)*gait-.12*w;
    var flap=Math.sin(now()*17+i)*.14*air;
    arm.rotation.x=carry?-1.3+hop*.12*gait:swing;
    arm.rotation.z=sx*(carry?-.22:.42+.16*gait+air*1.75+flap+breath*.05);
  }
  poseWear(a,dt);
}
export function avatarUpdate(p,dt){
  if(!p.root)return;
  /* tighter in the race, where what you ride and dodge is drawn without any delay */
  var race=G.mode==='race'&&inRound();
  if((race||G.mode==='hill')&&Math.hypot(p.x-p.rx,p.z-p.rz)>7){p.rx=p.x;p.ry=p.y;p.rz=p.z;}
  var k=clamp(dt*(race?40:14),0,1),ox=p.rx,oy=p.ry,oz=p.rz,turn=turnTo(p.ryaw,p.yaw);
  p.rx=lerp(p.rx,p.x,k);p.ry=lerp(p.ry,p.y,k);p.rz=lerp(p.rz,p.z,k);
  p.ryaw=angLerp(p.ryaw,p.yaw,k);
  var fpHide=firstPerson(p);
  var roy=G.mode==='royale'&&p.r?royaleAvatar(p):null;
  /* third person: whoever stands right at the camera would fill the picture */
  var close=CAM.third&&p.id!==ME&&players.get(p.id)===p&&inRound()&&G.camTarget===ME&&Math.hypot(p.rx-CAM.at[0],p.rz-CAM.at[2])<1.5&&Math.abs(p.ry+1-CAM.at[1])<2.2;
  var hidden=fpHide||close||(G.screen==='shop'&&p.id!==SHOP_ID)||(roy&&roy.hide)||p.spec||(!p.alive&&['countdown','play','results','vote'].indexOf(G.phase)>=0);
  if(hidden){p.root.visible=false;p.shadow.visible=false;return;}
  p.root.visible=true;
  /* no name across the view when you see yourself, where royaleAvatar says it gives someone away, or crouched in Hot Potato */
  p.tagSprite.visible=!(p.id===ME&&p.id===G.camTarget&&inRound())&&!(roy&&roy.noName)&&!nameHidden(p);
  /* the whole bean, with all it wears and holds; its name stays readable */
  var size=beanSize();
  p.root.scale.setScalar(size);p.tagSprite.scale.set(2.2/size,.55/size,1);
  p.tagSprite.position.y=bigHeads()?3.05:2.1+.35/size;
  p.root.position.set(p.rx,p.ry,p.rz);p.root.rotation.y=p.ryaw*Math.PI/180;
  /* knocked over by a bar: a full somersault */
  p.spin=p.tum>0?(p.spin||0)+dt*11:0;
  p.root.rotation.x=lerp(p.root.rotation.x,p.spin,p.spin?1:clamp(dt*14,0,1));
  if(p.spin)p.root.position.y+=.8*(1-Math.cos(p.spin));
  /* hit by a rock: reels about on its feet */
  p.root.rotation.z=p.stunT>0?Math.sin(now()*19)*.26:lerp(p.root.rotation.z,0,clamp(dt*14,0,1));
  var ground=G.phase==='podium'?p.ry:groundAt(G.mode,p.rx,p.ry,p.rz);
  var hot=(G.mode==='tag'&&G.holder===p.id&&G.phase==='play');
  /* the last few in a Chaos lobby can't hide; the holder's outline is orange */
  /* and whoever your button would give the potato to is green */
  if(G.mode==='tag'){var mine=giveTo()===p;outline(p,mine||(p.id!==ME&&p.alive&&lastSeen()),mine?PAL.acid:hot?PAL.orange:PAL.cyan,!mine);}
  /* RED LIGHT, on red: a bean that stopped holds its pose, mid-step */
  var statue=G.mode==='freeze'&&G.phase==='play'&&G.ph===2&&p.speed<.9;
  if(!statue)pose(p,dt,(p.rx-ox)/Math.max(dt,.001),(p.ry-oy)/Math.max(dt,.001),(p.rz-oz)/Math.max(dt,.001),turn,
    ground===null||p.ry-ground>.3,hot||!!(roy&&roy.armed)||(G.mode==='hill'&&p.shA>0));
  /* blink every few seconds: eyes and catchlights squash shut for a moment */
  if(!statue)p.parts.blink-=dt;
  if(p.parts.blink<0)p.parts.blink=2.4+Math.random()*3;
  var shut=p.parts.blink<.12?.12:1;
  for(var i=0;i<4;i++)p.parts.eyes[i].scale.y=(i%2?.05:.18)*shut;
  p.parts.body.material=hot?flushed(soft(p.col),(.25+.45*clamp(1-G.fuse/Math.max(1,G.tt),0,1))*(.6+.4*Math.sin(now()*7))):stdA(soft(bodyCol(p)),.42);
  var g=ground;
  if(g===null||G.phase==='podium'){p.shadow.visible=false;return;}
  var h=clamp(p.ry-g,0,8),s=lerp(1.25,.5,h/8)*size;
  p.shadow.visible=true;p.shadow.position.set(p.rx,g+.03,p.rz);p.shadow.scale.set(s,s,1);
  p.shadow.material.opacity=lerp(.6,.16,h/8);
}
export function destroyAllAvatars(){Array.from(players.values()).concat(beans).forEach(destroyAvatar);}
export function makeBeans(){
  beans.forEach(destroyAvatar);beans.length=0;
  for(var i=0;i<5;i++){var b=mkPlayer('M'+i,BOTNAMES[i],PCOLS[i%PCOLS.length],true);beans.push(b);buildAvatar(b);}
}
/* again: only if someone came, left or changed their looks, and not for every READY */
var lobbyKey='';
export function lobbyAvatars(again){
  var pl=Array.from(players.values()),n=Math.max(1,pl.length);
  var key=JSON.stringify(pl.map(function(p){return [p.id,p.name,p.col,p.wear];}));
  if(again&&key===lobbyKey&&pl.every(function(p){return p.root;}))return;
  lobbyKey=key;
  destroyAllAvatars();
  pl.forEach(function(p,k){
    var a=k/n*Math.PI*2;
    setPos(p,Math.sin(a)*6,0,Math.cos(a)*6);
    p.yaw=p.ryaw=Math.atan2(-p.x,-p.z)*180/Math.PI;
    p.alive=true;p.spec=false;p.speed=0;standUp(p);buildAvatar(p);
  });
}
