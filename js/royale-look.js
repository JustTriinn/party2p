/* party2p — LAST MAN STANDING look
   Draws the island from royale-map.js, the loot, the guns, tracers, the zone wall
   and the outline of whoever fired from a bush. Shapes and materials are made on
   first use and kept; only the ground is rebuilt for each island. */
import {PAL,MAP,SPD} from './constants.js';
import {clamp,lerp,lin,now,mulberry32} from './utils.js';
import {G,CAM,ME,me,inRound,firstPerson} from './state.js';
import {scene,camera} from './renderer.js';
import {GEO,glow} from './assets.js';
import {stone,noiseTex,rockGeo,rockMat} from './surfaces.js';
import {uTime} from './sky.js';
import {stdA,soft} from './avatars.js';
import {outline} from './outline.js';
import {mates,bodyCol,viewer} from './teams.js';
import {beanSize} from './twist.js';
import {loadMap,rayWorld,heightAt,solidAt,houseAt,bushAt,zoneAt,HALF,CELL,VN,WALL,ROOM_H} from './royale-map.js';
import {GUNS,heldGun,hiddenFrom,aimZoom,scopeView} from './royale.js';
import {KINDS,ATTACH,onGun,maskAt,powerOf} from './attach.js';

var _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_p=new THREE.Vector3(),_s=new THREE.Vector3(),_a=new THREE.Vector3(),_b=new THREE.Vector3(),UP=new THREE.Vector3(0,1,0),FWD=new THREE.Vector3(0,0,1);
var K=null;                                 /* shapes and materials, see kit() */

/* many small shapes as one, each with its own colour.
   part: [geometry, colour, x,y,z, sx,sy,sz, rx,ry,rz] */
function fuse(parts){
  var pos=[],nor=[],col=[];
  parts.forEach(function(p){
    var g=(p[0].index?p[0].toNonIndexed():p[0].clone()),c=lin(p[1]);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(p[2],p[3],p[4]),new THREE.Quaternion().setFromEuler(new THREE.Euler(p[8]||0,p[9]||0,p[10]||0)),new THREE.Vector3(p[5],p[6],p[7])));
    var a=g.attributes.position,n=g.attributes.normal;
    for(var i=0;i<a.count;i++){pos.push(a.getX(i),a.getY(i),a.getZ(i));nor.push(n.getX(i),n.getY(i),n.getZ(i));col.push(c.r,c.g,c.b);}
    g.dispose();
  });
  var o=new THREE.BufferGeometry();
  o.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  o.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  o.setAttribute('color',new THREE.Float32BufferAttribute(col,3));return o;
}
/* a bush or tree crown: a dark ball wrapped in leaves; base colour in the instances */
function leafBall(seed,n){
  var rng=mulberry32(seed),pos=[],nor=[],col=[],i,ball=new THREE.IcosahedronGeometry(.8,1),a=ball.attributes.position;
  for(i=0;i<a.count;i++){pos.push(a.getX(i),a.getY(i),a.getZ(i));_p.fromBufferAttribute(a,i).normalize();nor.push(_p.x,_p.y,_p.z);col.push(.34,.34,.34);}
  for(i=0;i<n;i++){
    var y=1-2*(i+.5)/n,r=Math.sqrt(1-y*y),t=i*2.39996;
    _p.set(Math.cos(t)*r,y,Math.sin(t)*r);
    var up=_a.set(rng()-.5,rng()*.9+.2,rng()-.5).normalize().clone(),side=new THREE.Vector3().crossVectors(_p,up).normalize(),tip=up.addScaledVector(_p,.7).normalize();
    var c=_p.clone().multiplyScalar(.74+rng()*.14),w=.15+rng()*.1,l=.36+rng()*.2,k=.72+rng()*.5*(.6+.4*y);
    var v=[c.clone().addScaledVector(side,-w).addScaledVector(tip,l*.42),c.clone(),c.clone().addScaledVector(side,w).addScaledVector(tip,l*.42),c.clone().addScaledVector(tip,l)];
    [0,1,2,0,2,3].forEach(function(j){pos.push(v[j].x,v[j].y,v[j].z);nor.push(_p.x,_p.y,_p.z);col.push(k,k,k*.9);});
  }
  var g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  return g;
}
var uClear={value:2};                       /* metres; more while you sit in a bush */
/* leaves thin out right in front of the camera, so you can see out of a bush */
function leafMat(){
  var m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,side:THREE.DoubleSide});
  m.onBeforeCompile=function(sh){
    sh.uniforms.uClear=uClear;
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying float vNear;').replace('#include <project_vertex>','#include <project_vertex>\nvNear=length(mvPosition.xyz);');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform float uClear; varying float vNear;').replace('#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\nif(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>smoothstep(uClear*.55,uClear,vNear)*1.02) discard;')
      /* light both sides of a leaf alike */
      .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
  };
  return m;
}
function groundMat(){
  var m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95,metalness:0});
  m.onBeforeCompile=function(sh){
    sh.uniforms.uNoise={value:noiseTex()};
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>','#include <begin_vertex>\nvG=position;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D uNoise; varying vec3 vG;')
      .replace('#include <color_fragment>','#include <color_fragment>\nfloat n1=texture2D(uNoise,vG.xz*.031).r,n2=texture2D(uNoise,vG.xz*.19).r,n3=texture2D(uNoise,vG.xz*.83).r;\ndiffuseColor.rgb*=.52+.34*n1+.34*n2+.30*n3;');
  };
  return m;
}
function zoneMat(){
  return new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,fog:false,uniforms:{uTime:uTime,uNoise:{value:noiseTex()},uCol:{value:lin(PAL.magenta)}},
    vertexShader:'varying vec3 vW; varying float vH; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vH=position.y; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader:['uniform float uTime; uniform sampler2D uNoise; uniform vec3 uCol; varying vec3 vW; varying float vH;','void main(){',
      ' float a=atan(vW.x,vW.z)*6.0,n=texture2D(uNoise,vec2(a*.35,vW.y*.02-uTime*.05)).r,c=texture2D(uNoise,vec2(a*.8,vW.y*.045+uTime*.02)).g;',
      ' float line=smoothstep(.93,1.0,sin(vW.y*1.1-uTime*1.6)*.5+.5);',
      ' float o=(.10+.26*smoothstep(.45,.75,n)+.35*(1.0-smoothstep(0.0,.08,c))+.16*line)*pow(1.0-vH,1.3);',
      ' o+=.35*(1.0-smoothstep(0.0,.03,vH));',
      ' gl_FragColor=vec4(uCol*1.25,clamp(o,0.0,.8));',' #include <tonemapping_fragment>',' #include <encodings_fragment>','}'].join('\n')});
}
/* a flat part cut out along its side: pts = its outline as [forward, up], w wide, edges
   chamfered by b, and maybe a hole through it. For fuse(), in the middle of the gun */
function sideCut(pts,w,b,hole){
  function path(P,l){l.forEach(function(q,i){if(i)P.lineTo(q[0],q[1]);else P.moveTo(q[0],q[1]);});P.closePath();return P;}
  var s=path(new THREE.Shape(),pts);
  if(hole)s.holes.push(path(new THREE.Path(),hole));
  return new THREE.ExtrudeGeometry(s,{depth:w-2*b,bevelEnabled:b>0,bevelThickness:b,bevelSize:b,bevelOffset:-b,bevelSegments:1,curveSegments:1}).translate(0,0,b-w/2).rotateY(-Math.PI/2);
}
/* The pistol, the shotgun, the AK and the sniper. Along +z, grip near the origin, in metres; the
   shooter's right hand side is -x. The barrel's height goes with MOUNT.muzzle. */
var STEEL='#343740',BLUED='#24262d',BLACK='#121318',SHINE='#6d7382',WALNUT='#8c4722',WALNUT2='#6b3217',OLIVE='#5c6a3a',OLIVE2='#47522d';
function cut(col,pts,w,b,x,hole){return [sideCut(pts,w,b,hole),col,x||0,0,0,1,1,1];}
function pistolShape(){
  var B=GEO.box,C=new THREE.CylinderGeometry(.5,.5,1,12),X=Math.PI/2,Z=Math.PI/2,i,p=[
    /* slide, barrel, frame */
    cut(SHINE,[[-.062,.022],[-.056,.092],[.288,.092],[.296,.084],[.296,.022]],.054,.009),
    [C,BLUED,0,.056,.297,.034,.012,.034,X],[C,'#07080a',0,.056,.3015,.02,.006,.02,X],
    cut(BLUED,[[-.1,.022],[-.098,.008],[-.05,-.022],[.13,-.022],[.15,-.008],[.268,-.004],[.274,.024],[-.06,.024]],.046,.006),
    cut(BLUED,[[.015,-.015],[.152,-.015],[.146,-.064],[.118,-.086],[.03,-.086],[.0,-.06]],.022,.004,0,[[.034,-.022],[.134,-.022],[.13,-.056],[.11,-.073],[.04,-.073],[.022,-.056]]),
    cut(SHINE,[[.062,-.018],[.082,-.018],[.074,-.04],[.08,-.062],[.066,-.062],[.058,-.04]],.012,.002),
    /* grip: steel with walnut on both sides */
    cut(BLUED,[[-.058,-.012],[.028,-.012],[-.02,-.182],[-.112,-.17]],.042,.006),
    cut(WALNUT,[[-.053,-.03],[.012,-.03],[-.029,-.168],[-.1,-.158]],.058,.007),
    cut(BLACK,[[-.114,-.166],[-.016,-.179],[-.02,-.194],[-.118,-.18]],.05,.004),
    /* hammer, sights */
    cut(STEEL,[[-.062,.03],[-.058,.07],[-.082,.094],[-.094,.086],[-.08,.064],[-.084,.03]],.014,.003),
    [B,BLACK,.0145,.102,-.036,.013,.02,.022],[B,BLACK,-.0145,.102,-.036,.013,.02,.022],[B,BLACK,0,.095,-.036,.042,.01,.024],
    [B,BLACK,0,.096,.268,.012,.012,.03],[B,MAP.gold,0,.105,.262,.01,.012,.014],
    /* the opening the empty cases fly out of, and the slide stop */
    [B,BLACK,-.0225,.077,.115,.013,.026,.085],[B,MAP.gold,-.0215,.076,.115,.013,.014,.075],
    [B,STEEL,.025,.012,.045,.008,.012,.06],[C,STEEL,0,.004,.1,.014,.056,.014,0,0,Z]
  ];
  for(i=0;i<6;i++)p.push([B,STEEL,0,.057,-.043+i*.0135,.0565,.05,.005,-.12]);
  for(i=0;i<4;i++)p.push([B,STEEL,0,.057,.215+i*.0135,.0565,.05,.005,-.12]);
  [[-.022,-.048],[-.062,-.148]].forEach(function(s){p.push([C,MAP.gold,0,s[1],s[0],.013,.061,.013,0,0,Z]);});
  return fuse(p);
}
function shotgunShape(){
  var B=GEO.box,C=new THREE.CylinderGeometry(.5,.5,1,12),X=Math.PI/2,Z=Math.PI/2,i,p=[
    /* receiver, opening for the empty shells on the right */
    cut(STEEL,[[-.13,-.036],[-.14,.03],[-.12,.074],[-.09,.086],[.262,.086],[.27,.076],[.27,-.026],[.2,-.044],[-.1,-.044]],.06,.009),
    [B,BLACK,-.0255,.046,.13,.012,.034,.12],[C,SHINE,-.023,.044,.13,.022,.1,.022,X],
    [B,BLUED,0,.088,.07,.026,.01,.34],
    /* barrel over the shell tube, clamp, end cap, muzzle, bead */
    [C,STEEL,0,.05,.57,.042,.62,.042,X],[C,BLUED,0,.05,.85,.05,.05,.05,X],[C,'#07080a',0,.05,.8765,.034,.004,.034,X],
    [C,BLUED,0,.0,.5,.038,.5,.038,X],[C,SHINE,0,.0,.755,.044,.03,.044,X],
    cut(BLUED,[[.685,-.024],[.685,.076],[.715,.076],[.715,-.024]],.054,.008),
    [B,BLACK,0,.08,.85,.012,.014,.03],[B,MAP.gold,0,.09,.85,.012,.012,.012],
    /* vented heat guard on the barrel */
    cut(BLUED,[[.275,.05],[.275,.084],[.66,.084],[.672,.074],[.672,.05]],.054,.01),
    /* the pump */
    cut(WALNUT,[[.3,-.03],[.3,.026],[.32,.034],[.53,.034],[.55,.022],[.55,-.026],[.53,-.036],[.32,-.04]],.076,.014),
    /* trigger guard and trigger */
    cut(BLUED,[[-.05,-.04],[.085,-.04],[.085,-.08],[.068,-.096],[-.03,-.096],[-.05,-.078]],.022,.003,0,[[-.038,-.044],[.074,-.044],[.074,-.075],[.062,-.086],[-.026,-.086],[-.038,-.073]]),
    cut(SHINE,[[.016,-.04],[.031,-.04],[.024,-.058],[.03,-.076],[.019,-.076],[.011,-.058]],.01,.002),
    /* stock with a half pistol grip, rubber end with a red line */
    cut(WALNUT,[[-.12,-.036],[-.128,.034],[-.19,.03],[-.24,.036],[-.41,.02],[-.42,-.122],[-.39,-.126],[-.2,-.082],[-.165,-.108],[-.115,-.1],[-.09,-.04]],.054,.013),
    cut(PAL.red,[[-.408,.021],[-.416,.02],[-.426,-.124],[-.418,-.125]],.054,.005),
    cut(BLACK,[[-.414,.021],[-.438,.017],[-.448,-.128],[-.424,-.126]],.056,.007),
    /* carrier with spare shells, on the left */
    [B,BLACK,.032,.018,-.025,.008,.04,.15]
  ];
  for(i=0;i<5;i++)p.push([C,PAL.red,.044,.03,-.081+i*.028,.022,.07,.022],[C,MAP.gold,.044,-.014,-.081+i*.028,.0235,.02,.0235]);
  for(i=0;i<6;i++)p.push([B,WALNUT2,0,-.003,.335+i*.036,.078,.05,.012]);
  for(i=0;i<7;i++)p.push([B,'#07080a',0,.066,.31+i*.053,.0555,.012,.032],[B,'#07080a',0,.083,.31+i*.053,.02,.004,.032]);
  [[-.1,.0],[.23,-.014]].forEach(function(s){p.push([C,SHINE,0,s[1],s[0],.012,.0625,.012,0,0,Z]);});
  return fuse(p);
}
function akShape(){
  var B=GEO.box,C=new THREE.CylinderGeometry(.5,.5,1,12),X=Math.PI/2,Z=Math.PI/2,i,mag=[],back=[],a,p;
  /* the bent magazine: an arc round a point in front of the gun */
  function arc(r,k){a=.03+k*.62;return [.56-Math.cos(a)*r,-.012-Math.sin(a)*r];}
  for(i=0;i<=6;i++){mag.push(arc(.375,i/6));back.unshift(arc(.468,i/6));}
  p=[
    /* receiver, its ribbed cover, magazine well */
    cut(STEEL,[[-.16,-.03],[-.16,.062],[.262,.062],[.262,-.02],[.2,-.034],[-.1,-.034]],.058,.005),
    [C,BLUED,0,.064,.04,.054,.38,.084,X],[B,BLUED,0,.066,-.152,.05,.07,.016],
    /* gas tube over the barrel, block that joins them, front sight */
    [C,STEEL,0,.05,.55,.03,.5,.03,X],[C,BLUED,0,.1,.46,.03,.3,.03,X],
    cut(BLUED,[[.6,.026],[.6,.116],[.622,.116],[.66,.062],[.66,.026]],.036,.005),
    cut(BLUED,[[.695,.026],[.695,.076],[.708,.128],[.728,.128],[.742,.076],[.742,.026]],.032,.005),
    [B,BLUED,.0125,.142,.718,.006,.034,.018],[B,BLUED,-.0125,.142,.718,.006,.034,.018],[B,MAP.gold,0,.138,.718,.006,.026,.007],
    /* slanted muzzle, cleaning rod */
    cut(BLACK,[[.75,.03],[.75,.07],[.782,.07],[.806,.03]],.04,.008),[C,SHINE,0,.018,.63,.009,.2,.009,X],
    /* rear sight */
    cut(BLUED,[[.255,-.018],[.255,.112],[.285,.122],[.345,.106],[.345,-.01]],.05,.006),[B,BLACK,0,.119,.31,.022,.008,.07,.14],[B,BLACK,.008,.129,.277,.008,.012,.01],[B,BLACK,-.008,.129,.277,.008,.012,.01],
    /* wooden handguard, lower and upper, held by steel bands */
    cut(WALNUT,[[.335,-.012],[.335,.068],[.55,.068],[.55,-.004],[.5,-.018],[.4,-.024]],.07,.014),
    cut(WALNUT,[[.345,.056],[.345,.114],[.36,.122],[.53,.12],[.545,.11],[.545,.056]],.052,.013),
    [B,BLUED,0,.03,.336,.074,.082,.016],[B,BLUED,0,.032,.555,.07,.08,.018],
    /* magazine with its ribs */
    cut('#3d414c',mag.concat(back),.044,.007),
    /* trigger guard, trigger, magazine catch */
    cut(BLUED,[[-.03,-.03],[.1,-.03],[.1,-.075],[.085,-.09],[-.015,-.09],[-.03,-.07]],.02,.003,0,[[-.02,-.034],[.09,-.034],[.09,-.07],[.08,-.081],[-.01,-.081],[-.02,-.066]]),
    cut(SHINE,[[.03,-.03],[.045,-.03],[.038,-.05],[.045,-.07],[.034,-.07],[.026,-.05]],.01,.002),
    /* grip and stock */
    cut(WALNUT2,[[-.088,-.03],[-.026,-.03],[-.05,-.1],[-.07,-.178],[-.126,-.17],[-.106,-.1]],.046,.01),
    cut(WALNUT,[[-.15,-.028],[-.15,.05],[-.2,.056],[-.4,.03],[-.408,-.112],[-.38,-.114],[-.21,-.036]],.05,.012),
    cut(BLUED,[[-.398,.032],[-.412,.03],[-.421,-.115],[-.406,-.117]],.05,.004),[B,BLUED,0,.012,-.158,.056,.076,.018],
    /* right side: opening, bolt with its handle, safety lever */
    [B,BLACK,-.024,.062,.135,.014,.03,.11],[C,SHINE,-.022,.064,.12,.02,.09,.02,X],[C,SHINE,-.045,.064,.165,.013,.05,.013,0,0,Z],[C,SHINE,-.07,.064,.165,.018,.016,.018,0,0,Z],
    [B,BLACK,-.031,.03,.03,.006,.016,.17,.09],[C,SHINE,-.031,.022,-.055,.022,.008,.022,0,0,Z],
    /* sling loop */
    [B,SHINE,.03,-.006,-.33,.012,.012,.034]
  ];
  for(i=0;i<5;i++)p.push([C,STEEL,0,.0645,-.09+i*.055,.0565,.008,.087,X]);
  for(i=0;i<4;i++){a=.03+(.32+i*.18)*.62;p.push([B,BLUED,0,-.012-Math.sin(a)*.4215,.56-Math.cos(a)*.4215,.048,.007,.084,-a]);}
  [[.23,-.004],[.21,.045],[-.12,.0]].forEach(function(s){p.push([C,SHINE,0,s[1],s[0],.011,.0605,.011,0,0,Z]);});
  return fuse(p);
}
/* own = with the scope it comes with, which goes when a found one is on it */
function sniperShape(own){
  var B=GEO.box,C=new THREE.CylinderGeometry(.5,.5,1,14),X=Math.PI/2,Z=Math.PI/2,i,p=[
    /* stock with a thumbhole, cheek rest, rubber end */
    cut(OLIVE,[[-.4,-.12],[-.4,.05],[-.13,.05],[-.09,.034],[.57,.034],[.6,.012],[.585,-.026],[.4,-.05],[.0,-.052],[-.03,-.066],[-.062,-.176],[-.122,-.17],[-.122,-.112],[-.2,-.094]],.068,.014,0,[[-.1,.012],[-.2,.012],[-.215,-.05],[-.14,-.075],[-.108,-.055]]),
    cut(OLIVE2,[[-.33,.044],[-.33,.078],[-.31,.086],[-.17,.086],[-.15,.074],[-.15,.044]],.054,.012),
    cut(BLACK,[[-.398,.048],[-.424,.044],[-.43,-.122],[-.398,-.118]],.064,.008),
    /* action, barrel with flutes, big brake at the end */
    [C,STEEL,0,.058,.12,.062,.42,.066,X],[C,BLUED,0,.06,.37,.056,.12,.056,X],[C,STEEL,0,.06,.76,.036,.72,.036,X],
    [B,BLACK,0,.06,1.14,.062,.05,.1],[C,BLUED,0,.06,1.082,.05,.02,.05,X],[B,BLUED,0,.06,1.193,.05,.042,.012],[C,'#07080a',0,.06,1.2,.024,.004,.024,X],
    [B,'#07080a',0,.06,1.125,.064,.026,.018],[B,'#07080a',0,.06,1.16,.064,.026,.018],
    /* rail, magazine, trigger */
    [B,BLACK,0,.095,.13,.03,.014,.36],
    cut(BLACK,[[.09,-.045],[.215,-.045],[.21,-.112],[.09,-.104]],.046,.006),
    cut(BLACK,[[-.025,-.046],[.085,-.046],[.085,-.085],[.07,-.097],[-.02,-.097],[-.034,-.08]],.02,.003,0,[[-.014,-.05],[.076,-.05],[.076,-.08],[.066,-.088],[-.012,-.088],[-.022,-.076]]),
    cut(SHINE,[[.028,-.046],[.042,-.046],[.034,-.064],[.04,-.08],[.03,-.08],[.022,-.064]],.01,.002),
    /* bolt with its handle turned down, on the right */
    [B,BLACK,-.026,.066,.15,.016,.03,.12],[C,SHINE,0,.058,-.1,.044,.03,.044,X],[C,SHINE,-.05,.04,-.02,.013,.066,.013,0,0,-1.05],[C,BLACK,-.081,.022,-.02,.026,.026,.026,0,0,-1.05],
    /* two-legged stand, folded forward under the barrel */
    [B,BLACK,0,-.012,.6,.05,.034,.034],[C,STEEL,.026,.0,.755,.015,.29,.015,X],[C,STEEL,-.026,.0,.755,.015,.29,.015,X],[C,BLACK,.026,.0,.905,.022,.03,.022,X],[C,BLACK,-.026,.0,.905,.022,.03,.022,X]
  ];
  for(i=0;i<6;i++)p.push([B,BLACK,0,.06,.62,.038*Math.abs(Math.cos(i*Math.PI/6))+.0005,.004,.32,0,0,i*Math.PI/6]);
  for(i=0;i<8;i++)p.push([B,STEEL,0,.104,-.03+i*.045,.03,.007,.022]);
  for(i=0;i<4;i++)p.push([B,OLIVE2,0,-.004,.42+i*.04,.0705,.026,.014]);
  if(own)[[BLUED,.13,.036,.4],[BLUED,.315,.064,.1],[BLUED,.245,.05,.05],[BLUED,-.06,.052,.1],[STEEL,.36,.068,.014],[STEEL,-.106,.056,.012],[STEEL,.06,.045,.026],[STEEL,.2,.045,.026],[PAL.cyan,.3685,.054,.004],[PAL.cyan,-.1135,.044,.004]].forEach(function(t){
    p.push([C,t[0],0,.158,t[1],t[2],t[3],t[2],X]);
  });
  if(own)p.push([C,STEEL,0,.186,.13,.03,.032,.03],[C,STEEL,-.026,.158,.13,.03,.032,.03,0,0,Z],[B,BLACK,0,.12,.06,.034,.05,.026],[B,BLACK,0,.12,.2,.034,.05,.026]);
  return fuse(p);
}
/* The Vortex: short and tall, with the barrel low in the front, right above the magazine */
function vortexShape(){
  var B=GEO.box,C=new THREE.CylinderGeometry(.5,.5,1,12),X=Math.PI/2,Z=Math.PI/2,GREY='#3b404c',i,p=[
    /* upper half, rail, and the block in front that drops down to the magazine */
    cut(GREY,[[-.125,.02],[-.125,.09],[-.11,.102],[.375,.102],[.392,.088],[.392,.03],[.2,.012],[-.05,.012]],.064,.008),
    cut(STEEL,[[.165,.03],[.38,.04],[.41,.022],[.41,-.05],[.39,-.066],[.312,-.074],[.296,-.142],[.196,-.13],[.168,-.05]],.07,.009),
    [B,BLACK,0,.106,.135,.034,.014,.48],
    /* lower half, trigger guard all the way to the magazine, trigger */
    cut(STEEL,[[-.115,.026],[.2,.026],[.2,-.02],[-.07,-.026],[-.115,-.004]],.058,.007),
    cut(BLACK,[[-.005,-.015],[.2,-.015],[.2,-.112],[.18,-.122],[.0,-.096],[-.03,-.07]],.024,.004,0,[[.012,-.022],[.172,-.022],[.172,-.106],[.01,-.084],[-.008,-.066]]),
    cut(SHINE,[[.052,-.018],[.068,-.018],[.06,-.04],[.068,-.064],[.055,-.064],[.046,-.04]],.012,.002),
    /* grip, long magazine and its floor */
    cut(BLACK,[[-.085,-.012],[.004,-.012],[-.014,-.075],[-.042,-.172],[-.118,-.16],[-.096,-.08]],.048,.01),
    cut('#4a505e',[[.206,-.12],[.282,-.13],[.312,-.32],[.238,-.332]],.04,.007),cut(BLACK,[[.234,-.322],[.316,-.31],[.32,-.334],[.238,-.346]],.05,.005),
    /* barrel */
    [C,BLACK,0,-.012,.412,.056,.02,.056,X],[C,STEEL,0,-.012,.47,.034,.12,.034,X],[C,BLUED,0,-.012,.54,.046,.044,.046,X],[C,'#07080a',0,-.012,.563,.022,.004,.022,X],
    /* folding stock with a gap in the middle, rubber end */
    [B,BLACK,0,.05,-.132,.05,.09,.026],
    cut(BLUED,[[-.13,.088],[-.375,.084],[-.385,-.1],[-.35,-.104],[-.31,-.03],[-.13,.018]],.03,.006,0,[[-.16,.066],[-.35,.062],[-.352,-.04],[-.318,-.008],[-.16,.038]]),
    cut(BLACK,[[-.372,.092],[-.392,.088],[-.402,-.108],[-.376,-.112]],.046,.005),
    /* right side: opening, bolt behind it. Left side: charging handle, folded forward */
    [B,BLACK,-.0285,.062,.17,.012,.032,.1],[B,SHINE,-.0275,.064,.15,.012,.02,.05],
    [B,BLACK,.0305,.072,.24,.008,.014,.2],[B,SHINE,.037,.072,.315,.012,.018,.05],
    /* panels, safety lever, a dot of colour */
    [B,BLUED,0,-.018,.335,.0735,.03,.09],[B,BLACK,0,.028,.04,.0665,.006,.3],[C,SHINE,0,-.002,-.03,.02,.066,.02,0,0,Z],[B,SHINE,.034,-.002,-.012,.004,.01,.036],
    [C,PAL.amber,0,.058,-.075,.016,.067,.016,0,0,Z],
    /* sights */
    [B,BLACK,.013,.128,-.07,.009,.032,.02],[B,BLACK,-.013,.128,-.07,.009,.032,.02],[B,BLACK,0,.118,-.07,.034,.014,.028],
    [B,BLACK,0,.118,.35,.03,.014,.028],[B,MAP.gold,0,.131,.35,.007,.024,.009]
  ];
  for(i=0;i<13;i++)p.push([B,BLUED,0,.115,-.085+i*.036,.034,.008,.018]);
  for(i=0;i<4;i++)p.push([B,BLUED,0,-.17-i*.036,.252+i*.0057,.043,.006,.07,-.15]);
  for(i=0;i<4;i++)p.push([B,BLUED,0,-.06-i*.026,-.05-i*.0075,.0505,.007,.07,.1]);
  [[.37,.02],[.2,-.09],[.28,-.1],[-.1,.05]].forEach(function(s){p.push([C,SHINE,0,s[1],s[0],.011,s[0]>.15?.0725:.0665,.011,0,0,Z]);});
  return fuse(p);
}
function gunShapes(){
  var B=GEO.box,C=new THREE.CylinderGeometry(.5,.5,1,10),X=Math.PI/2,dark='#2b2d38',mid='#4d5263',wood='#9a5f35',gold=MAP.gold,black='#1b1d24',slots=[],i;
  /* the battle rifle's rail along the top and the slots in its handguard */
  for(i=0;i<17;i++)slots.push([B,black,0,.112,-.04+i*.045,.034,.012,.024]);
  for(i=0;i<4;i++)slots.push([B,'#0b0c10',0,.05,.34+i*.1,.068,.022,.066],[B,'#0b0c10',0,.05,.34+i*.1,.03,.082,.066]);
  /* along +z, grip near the origin, in metres */
  return {
    pistol:pistolShape(),
    shotgun:shotgunShape(),
    rifle:akShape(),
    sniper:sniperShape(true),
    battle:fuse([[B,black,0,-.005,.08,.056,.09,.3],[B,dark,0,.062,.1,.06,.066,.36],[B,dark,0,.05,.49,.064,.078,.44],[B,black,0,.1,.32,.03,.014,.78],[B,mid,.031,.062,.12,.004,.026,.08],
      [C,black,0,.05,.78,.03,.2,.03,X],[C,mid,0,.05,.92,.046,.1,.046,X],[C,black,0,.05,.965,.034,.02,.034,X],
      [B,mid,0,-.1,.17,.042,.15,.1,-.08],[B,mid,0,-.205,.188,.042,.09,.1,-.22],[B,black,0,-.25,.198,.048,.014,.108,-.22],
      [B,black,0,-.1,-.05,.045,.15,.065,.35],[C,mid,0,.05,-.15,.038,.2,.038,X],[B,dark,0,.03,-.27,.05,.1,.17],[B,dark,0,-.03,-.31,.046,.08,.09,.35],[B,black,0,-.005,-.362,.052,.17,.022],
      [B,mid,0,.13,-.02,.03,.035,.02],[B,mid,0,.13,.68,.012,.035,.02]].concat(slots)),
    smg:vortexShape()
  };
}
/* attachments (attach.js) by key. Scopes: round their own middle, along +z; the foot goes
   down into the gun */
function attachShapes(){
  var B=GEO.box,C=new THREE.CylinderGeometry(.5,.5,1,14),X=Math.PI/2,dark='#23252f',mid='#4d5263';
  function tube(r,l,ring){
    return fuse([[C,dark,0,0,0,r,l,r,X],[C,mid,0,0,l*.42,r*1.35,l*.22,r*1.35,X],[C,ring,0,0,l*.535,r*1.15,.01,r*1.15,X],[C,mid,0,0,-l*.42,r*1.2,l*.16,r*1.2,X],[C,ring,0,0,-l*.505,r,.01,r,X],
      [C,mid,0,r*.6,0,.03,.035,.03],[B,dark,0,-.055,l*.2,.03,.1,.035],[B,dark,0,-.055,-l*.2,.03,.1,.035]]);
  }
  /* powerups: a glowing cell between two caps */
  function cell(col){return fuse([[C,col,0,0,0,.036,.08,.036,X],[B,dark,0,0,.045,.044,.05,.022],[B,dark,0,0,-.045,.044,.05,.022],[B,mid,0,-.022,0,.03,.008,.09],[B,col,0,.027,.045,.02,.006,.014],[B,col,0,.027,-.045,.02,.006,.014]]);}
  return {
    heavy:cell(ATTACH.heavy.col),knock:cell(ATTACH.knock.col),rapid:cell(ATTACH.rapid.col),leech:cell(ATTACH.leech.col),
    dot:fuse([[B,dark,0,-.056,0,.124,.014,.09],[B,dark,0,.056,0,.124,.012,.05],[B,dark,-.056,0,0,.012,.112,.05],[B,dark,.056,0,0,.012,.112,.05],[B,PAL.red,0,.064,0,.03,.006,.03],[B,mid,0,-.09,0,.04,.07,.08]]),
    x3:tube(.066,.22,PAL.amber),x6:tube(.078,.4,PAL.cyan),
    /* silencer: round the barrel, its middle in the middle */
    sil:fuse([[C,dark,0,0,0,.078,.26,.078,X],[C,mid,0,0,-.115,.086,.03,.086,X],[C,mid,0,0,.05,.081,.012,.081,X],[C,mid,0,0,.085,.081,.012,.081,X],[C,'#0d0e13',0,0,.131,.04,.004,.04,X]]),
    /* magazine: what sticks out under the gun's own, hanging from its top */
    bigmag:fuse([[B,mid,0,-.04,0,.042,.08,.09],[B,PAL.amber,0,-.012,0,.048,.012,.096],[B,dark,0,-.085,0,.052,.016,.104]]),
    /* grips hang from their top, the laser sits round its middle */
    vgrip:fuse([[B,mid,0,-.012,0,.05,.03,.13],[C,dark,0,-.1,0,.05,.16,.05],[C,mid,0,-.175,0,.058,.02,.058],[C,PAL.amber,0,-.05,0,.054,.012,.054]]),
    agrip:fuse([[B,mid,0,-.012,0,.05,.03,.2],[B,dark,0,-.06,.02,.044,.05,.2,.5],[B,PAL.cyan,0,-.022,.095,.052,.012,.012]]),
    laser:fuse([[B,dark,0,0,0,.042,.05,.13],[C,mid,0,0,.07,.026,.02,.026,X],[C,PAL.red,0,0,.081,.018,.006,.018,X],[B,PAL.red,0,.027,-.03,.016,.006,.03]])
  };
}
/* where each kind sits on each gun: height, how far forward and (if any) how far to the side, how far it
   leans and how thick it is. A scope's height is the line of sight when aiming, see viewGun() */
var MOUNT={power:{pistol:[.055,.07,.04],shotgun:[.024,.175,.043],rifle:[.012,.12,.042],sniper:[-.006,.13,.046],battle:[.0,.08,.045],smg:[.03,.12,.046]},
  scope:{pistol:[.19,.02],shotgun:[.19,.06],rifle:[.19,.1],sniper:[.17,.12],battle:[.2,.1],smg:[.195,.1]},
  grip:{shotgun:[-.035,.42],rifle:[-.012,.46],sniper:[-.046,.4],battle:[.012,.5],smg:[-.06,.375]},
  laser:{pistol:[-.045,.2],shotgun:[.03,.62,.046],rifle:[.045,.5,.058],sniper:[.01,.36,.055],battle:[.05,.6,.054],smg:[.03,.33,.055]},
  muzzle:{pistol:[.05,.4],shotgun:[.05,.96],rifle:[.05,.88],sniper:[.06,1.24],battle:[.05,1.05],smg:[-.01,.63]},
  /* the shotgun's is its tube made longer, so it points forward */
  mag:{pistol:[-.188,-.068,0,.3],shotgun:[0,.77,0,-1.57,.45],rifle:[-.262,.222,0,-.65],sniper:[-.106,.152],battle:[-.254,.2,0,-.22],smg:[-.334,.278,0,-.15]}};
/* puts attachments (s.at, see attach.js) on a gun mesh and takes the others off */
function mountParts(gun,g,s){
  if(g==='sniper'&&onGun(s,'scope'))gun.geometry=kit().bare;   /* a found scope takes the place of its own */
  for(var kind in KINDS){
    var x=g?onGun(s,kind):'',m=gun.userData[kind];
    if(!m){if(!x)continue;m=gun.userData[kind]=new THREE.Mesh(kit().attach[x],kit().std);gun.add(m);}
    m.visible=!!x;if(!x)continue;
    var at=MOUNT[kind][g];m.geometry=kit().attach[x];m.castShadow=gun.castShadow;m.position.set(at[2]||0,at[0],at[1]);m.rotation.x=at[3]||0;m.scale.z=at[4]||1;
  }
}
/* the laser on a gun mesh, if it has one, shows a beam this long (0 = none) */
function beamOn(gun,long,thick){
  var m=gun.userData.laser;if(!m)return null;
  var b=m.userData.beam;
  if(!b){b=m.userData.beam=new THREE.Mesh(kit().beam,kit().beamMat);b.position.z=.085;b.renderOrder=5;m.add(b);}
  b.visible=long>0;b.scale.set(thick,thick,Math.max(.01,long));
  return m.visible&&b.visible?b:null;
}
/* my own laser, from the hip: the beam ends in a dot on whatever the crosshair is on */
function myBeam(){
  if(!K.vgun.userData.laser||!K.vgun.userData.laser.visible){if(K.dot)K.dot.visible=false;return;}
  camera.getWorldDirection(_a);
  var c=camera.position,l=rayWorld(c.x,c.y,c.z,_a.x,_a.y,_a.z,90),b=aimT>.3?null:beamOn(K.vgun,1,.009);
  if(!b)beamOn(K.vgun,0,0);
  if(!K.dot){K.dot=new THREE.Mesh(GEO.sphere,K.beamMat);K.dot.renderOrder=5;K.view.add(K.dot);}
  K.dot.visible=!!b&&l<90;
  if(!b)return;
  _a.multiplyScalar(l-.03).add(c);K.dot.position.set(0,0,.03-l);K.dot.scale.setScalar(.03+l*.007);
  b.lookAt(_a);b.getWorldPosition(_b);b.scale.z=_b.distanceTo(_a)/.6;     /* .6 = the size of the gun in view */
}
function kit(){
  if(K)return K;
  var B=GEO.box,S=GEO.sphere,cone=new THREE.ConeGeometry(.5,1,8),cyl=new THREE.CylinderGeometry(.5,.5,1,8);
  K={cells:{},wall:new THREE.CylinderGeometry(1,1,1,96,1,true).translate(0,.5,0),zone:zoneMat()};
  K.std=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.62,metalness:.08});
  K.wood=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:0,flatShading:true});
  K.leaf=leafMat();K.ground=groundMat();
  K.guns=gunShapes();K.bare=sniperShape(false);K.attach=attachShapes();
  K.items=Object.assign({
    med:fuse([[GEO.rbox,'#f4efe6',0,.16,0,.46,.32,.3],[B,PAL.red,0,.16,.151,.2,.065,.01],[B,PAL.red,0,.16,.151,.065,.2,.01],[B,PAL.red,0,.16,-.151,.2,.065,.01],[B,PAL.red,0,.16,-.151,.065,.2,.01],[B,'#c9c2b6',0,.35,0,.18,.05,.06]]),
    ammo:fuse([[GEO.rbox,'#4f6b3f',0,.14,0,.42,.28,.28],[B,MAP.gold,0,.2,0,.43,.05,.29],[cyl,MAP.gold,-.1,.33,0,.06,.16,.06],[cyl,MAP.gold,0,.33,0,.06,.16,.06],[cyl,MAP.gold,.1,.33,0,.06,.16,.06]])
  },K.guns,K.attach);
  /* a laser's beam: along +z from its middle, 1 long */
  K.beam=new THREE.BoxGeometry(1,1,1).translate(0,0,.5);
  K.beamMat=new THREE.MeshBasicMaterial({color:lin('#ff2a3c').multiplyScalar(1.6),transparent:true,opacity:.6,depthWrite:false,fog:false});
  K.pine=fuse([[cyl,'#6d4a33',0,1.2,0,.42,2.6,.42],[cone,'#2c5f49',0,3.1,0,2.9,2.2,2.9],[cone,'#357256',0,4.2,0,2.3,1.9,2.3,0,.4],[cone,'#418663',0,5.2,0,1.6,1.7,1.6,0,.8]]);
  K.trunk=fuse([[cyl,'#7a5238',0,1.4,0,.4,3.2,.4],[cyl,'#7a5238',.35,2.7,0,.18,1.3,.18,0,0,-.7],[cyl,'#7a5238',-.3,2.8,.1,.16,1.2,.16,0,0,.6]]);
  K.crown=leafBall(3,150);K.bush=leafBall(8,130);
  K.rock=[7,19].map(function(s){return rockGeo(s,8,4,function(t){return .5*Math.sqrt(Math.max(.02,1-Math.pow(t,2.2)))*(1-.12*t)+.03;},.22,function(t,sh){return lin(MAP.cliff).lerp(lin('#c0a596'),t*.7+sh*.3).multiplyScalar(.85+sh*.3);});});
  var tuft=[];for(var i=0;i<5;i++){var a=i*1.3,x=Math.cos(a)*.1,z=Math.sin(a)*.1;tuft.push([x-.035,0,z,x+.035,0,z,x*2.6,.3+.08*(i%3),z*2.6]);}
  K.grass=new THREE.BufferGeometry();
  K.grass.setAttribute('position',new THREE.Float32BufferAttribute([].concat.apply([],tuft),3));
  K.grass.setAttribute('normal',new THREE.Float32BufferAttribute([].concat.apply([],tuft.map(function(){return [0,1,0,0,1,0,0,1,0];})),3));
  K.grass.setAttribute('color',new THREE.Float32BufferAttribute([].concat.apply([],tuft.map(function(){return [.55,.55,.55,.55,.55,.55,1.25,1.25,1.1];})),3));
  K.roof=(function(){ /* gable: 1 x 1 footprint, ridge along x */
    var v=[[-.5,0,-.5],[.5,0,-.5],[.5,0,.5],[-.5,0,.5],[-.5,1,0],[.5,1,0]],f=[[0,4,5],[0,5,1],[2,5,4],[2,4,3],[0,3,4],[1,5,2],[0,1,2],[0,2,3]],p=[];
    f.forEach(function(t){t.forEach(function(k){p.push(v[k][0],v[k][1],v[k][2]);});});
    var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.computeVertexNormals();return g;
  })();
  K.ring=new THREE.RingGeometry(.40,.5,28);K.ring.rotateX(-Math.PI/2);
  K.shaft=(function(){var g=new THREE.CylinderGeometry(.5,.5,1,12,1,true),c=[],p=g.attributes.position;g.translate(0,.5,0);
    for(var i=0;i<p.count;i++){var v=p.getY(i)>.5?0:1;c.push(v,v,v);}g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));return g;})();
  K.add=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.42,blending:THREE.AdditiveBlending,depthWrite:false,fog:false,side:THREE.DoubleSide});
  K.ringMat=new THREE.MeshBasicMaterial({transparent:true,opacity:.75,depthWrite:false,fog:false});
  /* tracers */
  K.tr=new THREE.InstancedMesh(B,new THREE.MeshBasicMaterial({transparent:true,opacity:.75,blending:THREE.AdditiveBlending,depthWrite:false,fog:false}),TR);
  K.tr.frustumCulled=false;K.tr.visible=false;scene.add(K.tr);
  /* what I hold, in front of the camera */
  K.view=new THREE.Group();K.view.visible=false;scene.add(K.view);
  K.vgun=new THREE.Mesh(K.guns.pistol,K.std);K.view.add(K.vgun);
  K.vhands=[new THREE.Mesh(S,stdA(PAL.dim,.42)),new THREE.Mesh(S,stdA(PAL.dim,.42))];K.vhands.forEach(function(h){K.view.add(h);});
  K.flash=new THREE.Mesh(GEO.sphere,glow('#ffd27a',.85));K.flash.visible=false;K.view.add(K.flash);
  return K;
}
/* ---- the island ---- */
var ground=null,zoneWall=null,itemMeshes=null,ringMesh=null,shaftMesh=null,shown=[],home=null;
export function clearRoyale(){
  if(ground)ground.geometry.dispose();
  ground=zoneWall=itemMeshes=ringMesh=shaftMesh=home=null;shown=[];
  if(K){K.view.visible=K.tr.visible=false;}
}
function instances(geo,mat,list,shadow,place){
  if(!list.length)return;
  var im=new THREE.InstancedMesh(geo,mat,list.length);
  list.forEach(function(o,i){
    var c=place(o,i);_q.setFromAxisAngle(UP,c[6]||0);
    im.setMatrixAt(i,_m.compose(_p.set(c[0],c[1],c[2]),_q,_s.set(c[3],c[4],c[5])));
    if(c[7])im.setColorAt(i,c[7]);
  });
  im.castShadow=!!(shadow&1);im.receiveShadow=!!(shadow&2);im.frustumCulled=false;im.userData.shared=true;home.add(im);return im;
}
/* The leaves are most of the triangles there are, twice over with their shadows. So they are
   split into squares of the island, and three.js skips each square that is out of view.
   A square needs a shape with its own bounds: these share all the data of the real one, and
   are kept for the next island. */
const SQUARE=36;
function squares(name,mat,list,shadow){
  var parts={},n=0,geo=K[name],own=K.cells[name]||(K.cells[name]=[]);
  if(!geo.boundingSphere)geo.computeBoundingSphere();
  var ball=geo.boundingSphere,reach=ball.center.length()+ball.radius;
  list.forEach(function(o){var k=Math.floor(o[0]/SQUARE)+','+Math.floor(o[2]/SQUARE);(parts[k]||(parts[k]=[])).push(o);});
  for(var k in parts){
    var g=own[n];
    if(!g){g=own[n]=new THREE.BufferGeometry();g.attributes=geo.attributes;g.index=geo.index;g.boundingBox=new THREE.Box3();g.boundingSphere=new THREE.Sphere();}
    n++;g.boundingBox.makeEmpty();
    parts[k].forEach(function(o){
      var r=reach*Math.max(o[3],o[4],o[5]);
      g.boundingBox.expandByPoint(_p.set(o[0]-r,o[1]-r,o[2]-r)).expandByPoint(_p.set(o[0]+r,o[1]+r,o[2]+r));
    });
    g.boundingBox.getBoundingSphere(g.boundingSphere);
    instances(g,mat,parts[k],shadow,function(o){return o;}).frustumCulled=true;
  }
}
export function buildRoyale(seed,group,b){
  var M=loadMap(seed),k=kit(),i,j,rng=mulberry32((seed>>>0)^0x9e37),n;
  home=group;
  /* ground: coloured by height, slope and a little chance */
  var pos=new Float32Array(VN*VN*3),col=new Float32Array(VN*VN*3),idx=[];
  var grassA=lin('#5d9150'),grassB=lin('#93b058'),sand=lin('#e6cb98'),wet=lin('#a98f6c'),cliff=lin('#9a8474'),dirt=lin('#b08d62'),c=new THREE.Color();
  for(j=0;j<VN;j++)for(i=0;i<VN;i++){
    n=j*VN+i;var x=i*CELL-HALF,z=j*CELL-HALF,y=M.H[n];
    pos[n*3]=x;pos[n*3+1]=y;pos[n*3+2]=z;
    var ex=M.H[j*VN+Math.min(VN-1,i+1)]-M.H[j*VN+Math.max(0,i-1)],ez=M.H[Math.min(VN-1,j+1)*VN+i]-M.H[Math.max(0,j-1)*VN+i],slope=Math.hypot(ex,ez)/(2*CELL);
    c.copy(grassA).lerp(grassB,clamp(.25+y*.09+(rng()-.5)*.3,0,1));
    c.lerp(cliff,clamp((slope-.62)*3,0,1));
    c.lerp(sand,1-clamp((y-.1)/.8,0,1));c.lerp(wet,1-clamp((y+1.5)/.9,0,1));
    M.houses.forEach(function(h){var e=Math.max(Math.abs(x-h.x)-h.w/2,Math.abs(z-h.z)-h.d/2);if(e<3)c.lerp(dirt,.85*clamp(1-e/3,0,1));});
    col[n*3]=c.r;col[n*3+1]=c.g;col[n*3+2]=c.b;
    if(i<VN-1&&j<VN-1&&Math.max(y,M.H[n+1],M.H[n+VN],M.H[n+VN+1])>-4.6)idx.push(n,n+VN,n+1,n+1,n+VN,n+VN+1);
  }
  var g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('color',new THREE.BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();
  ground=new THREE.Mesh(g,k.ground);ground.receiveShadow=true;ground.castShadow=true;group.add(ground);
  /* houses */
  var walls=[stone('#e3d2b4',{tile:1.5}),stone('#c9d3cf',{tile:1.5}),stone('#e0b79a',{tile:1.5})],beam=stone('#7a4f33',{tile:3}),plank=stone('#a8703f',{tile:1}),
    roofs=[stone('#a8483a',{tile:.8}),stone('#3f6f86',{tile:.8}),stone('#6f7a4a',{tile:.8})];
  M.houses.forEach(function(h){
    var y=h.y;
    h.parts.forEach(function(p){b.add(GEO.box,walls[h.hue],p.x,(p.y0+p.y1)/2,p.z,p.w,p.y1-p.y0,p.d,2);});
    b.add(GEO.box,plank,h.x,y-.24,h.z,h.w,.6,h.d,1);
    [-1,1].forEach(function(s){[-1,1].forEach(function(t){b.add(GEO.box,beam,h.x+s*h.w/2,y+ROOM_H/2-.4,h.z+t*h.d/2,.38,ROOM_H+.8,.38,2);});});
    b.add(GEO.box,beam,h.x,y+ROOM_H+.1,h.z,h.w+.7,.2,h.d+.7,2);
    /* frames: doors in one pair of walls, windows in the other */
    [-1,1].forEach(function(s){
      [[true,!h.turned],[false,h.turned]].forEach(function(e){
        var along=e[0],door=e[1],w=door?1:.9,cx=h.x+(along?0:s*h.w/2),cz=h.z+(along?s*h.d/2:0),t=WALL+.12;
        function put(off,py,l,hh){b.add(GEO.box,beam,cx+(along?off:0),y+py,cz+(along?0:off),along?l:t,hh,along?t:l,2);}
        [-1,1].forEach(function(q){put(q*(w+.04),door?1.1:1.58,.12,door?2.3:1.1);});
        put(0,door?2.3:2.12,w*2+.2,.12);if(!door)put(0,1.04,w*2+.3,.12);
      });
    });
    var long=h.w>=h.d;
    instances(k.roof,roofs[h.hue],[0],3,function(){return [h.x,y+ROOM_H+.18,h.z,(long?h.w:h.d)+1.1,1.5+Math.min(h.w,h.d)*.14,(long?h.d:h.w)+1.1,long?0:Math.PI/2];});
  });
  var box=stone('#a8703f',{tile:.62,trim:'#6d4528',glow:0});
  M.crates.forEach(function(o){b.add(GEO.rbox,box,o.x,o.y+.45,o.z,o.s,1.4,o.s,2);});
  b.flush();
  [0,1].forEach(function(v){instances(k.rock[v],rockMat,M.rocks.filter(function(o,i){return i%2===v;}),3,function(o){return [o.x,o.y-.35,o.z,o.s,o.h+.35,o.s,o.a];});});
  /* trees */
  var pines=M.trees.filter(function(t){return t.k<.6;}),round=M.trees.filter(function(t){return t.k>=.6;});
  instances(k.pine,k.wood,pines,3,function(t){return [t.x,t.y-.1,t.z,t.s,t.s,t.s,t.a];});
  instances(k.trunk,k.wood,round,3,function(t){return [t.x,t.y-.1,t.z,t.s,t.s,t.s,t.a];});
  var balls=[];
  round.forEach(function(t){[[0,3.9,0,1.75],[.95,3.4,.3,1.2],[-.8,3.5,-.4,1.25]].forEach(function(o){var s=Math.sin(t.a),q=Math.cos(t.a);
    balls.push([t.x+(o[0]*q+o[2]*s)*t.s,t.y+o[1]*t.s,t.z+(o[2]*q-o[0]*s)*t.s,o[3]*t.s,o[3]*t.s*.85,o[3]*t.s,t.a,new THREE.Color().copy(lin('#7ea64a')).lerp(lin('#c98f3f'),rng()*.5)]);});});
  squares('crown',k.leaf,balls,3);
  /* bushes: a ring of leafy balls round a tall middle, big enough to hide a bean */
  balls=[];
  M.bushes.forEach(function(u){
    var tint=new THREE.Color().copy(lin('#3f7d3c')).lerp(lin('#6f9c3c'),u.k),m=5+((u.r>2.1)?1:0);
    balls.push([u.x,u.y+1.15,u.z,u.r*.72,1.45,u.r*.72,u.k*6,tint]);
    for(var i=0;i<m;i++){var a=i/m*6.283+u.k*6,l=u.r*.62,x=u.x+Math.sin(a)*l,z=u.z+Math.cos(a)*l;
      balls.push([x,heightAt(x,z)+.75+rng()*.2,z,u.r*.52,1.1+rng()*.3,u.r*.52,a,tint.clone().multiplyScalar(.88+rng()*.24)]);}
  });
  squares('bush',k.leaf,balls,3);
  /* grass */
  var tufts=[];
  for(i=0;i<5200*M.size&&tufts.length<3400*M.size;i++){
    var a=rng()*6.283,r=Math.sqrt(rng())*74*M.size,gx=Math.sin(a)*r,gz=Math.cos(a)*r,gy=heightAt(gx,gz);
    if(gy<.7||houseAt(gx,gz)||solidAt(gx,gz,.1))continue;
    var gs=.8+rng()*.9;
    tufts.push([gx,gy-.03,gz,gs*1.5,gs,gs*1.5,a*7,new THREE.Color().copy(grassA).lerp(grassB,rng()).multiplyScalar(.95)]);
  }
  instances(k.grass,k.leaf,tufts,2,function(o){return o;});
  /* the zone */
  zoneWall=new THREE.Mesh(k.wall,k.zone);
  zoneWall.renderOrder=6;zoneWall.position.y=-1.5;zoneWall.frustumCulled=false;group.add(zoneWall);
  /* loot */
  itemMeshes={};
  Object.keys(k.items).forEach(function(t){
    var im=new THREE.InstancedMesh(k.items[t],k.std,60);im.count=0;im.castShadow=true;im.frustumCulled=false;im.userData.shared=true;group.add(im);itemMeshes[t]=im;
  });
  ringMesh=new THREE.InstancedMesh(k.ring,k.ringMat,160);shaftMesh=new THREE.InstancedMesh(k.shaft,k.add,160);
  [ringMesh,shaftMesh].forEach(function(im){im.count=0;im.frustumCulled=false;im.userData.shared=true;im.setColorAt(0,c);group.add(im);});
  shaftMesh.renderOrder=5;
  showItems([]);
}
var TINT={med:PAL.acid,ammo:PAL.cyan};
/* the loot on the ground changed */
export function showItems(list){
  if(!itemMeshes)return;
  shown=list.slice(0,160);
  shown.forEach(function(o,i){
    var c=lin(TINT[o.t]||(ATTACH[o.t]?ATTACH[o.t].col||PAL.violet:PAL.amber));
    ringMesh.setMatrixAt(i,_m.makeScale(1.1,1,1.1).setPosition(o.x,o.y+.07,o.z));ringMesh.setColorAt(i,c);
    shaftMesh.setMatrixAt(i,_m.makeScale(.5,1.9,.5).setPosition(o.x,o.y+.05,o.z));shaftMesh.setColorAt(i,c);
  });
  [ringMesh,shaftMesh].forEach(function(m){m.count=shown.length;m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;});
}
/* ---- tracers ---- */
var TR=48,trail=[],trN=0;
export function tracer(p,shot){
  kit();
  var a=_a.set(shot.o[0],shot.o[1],shot.o[2]);
  if(p&&p.id===G.camTarget&&p.id===ME&&K.view.visible)K.vgun.localToWorld(a.set(0,shot.g==='smg'?-.01:.05,MUZZLE[shot.g]+(shot.q?.2:0)));
  else if(p){var y=p.yaw*Math.PI/180;var n=beanSize();a.set(shot.o[0]+(Math.sin(y)*.8-Math.cos(y)*.25)*n,shot.o[1]-.45*n,shot.o[2]+(Math.cos(y)*.8+Math.sin(y)*.25)*n);}
  var pow=p&&p.r&&powerOf({at:maskAt(p.r.x)}),col=pow?lin(pow.col).multiplyScalar(1.6):null;
  shot.e.forEach(function(e){
    trail[trN]={c:col,a:a.clone(),b:new THREE.Vector3(e[0],e[1],e[2]),t:shot.g==='sniper'?.28:.11,m:shot.g==='sniper'?.28:.11,w:(shot.g==='sniper'?.045:shot.g==='shotgun'?.014:shot.g==='battle'?.032:shot.g==='smg'?.015:.022)*(shot.q?.45:1)};
    trN=(trN+1)%TR;
  });
  if(p&&p.id===ME){kickT=1;flashT=shot.q?0:.05;}
}
/* how hard each gun jumps in the hands */
var JUMP={pistol:1.4,shotgun:2.4,rifle:1,sniper:2.6,battle:1.8,smg:.55};
var MUZZLE={pistol:.3,shotgun:.88,rifle:.8,sniper:1.2,battle:.98,smg:.56},kickT=0,flashT=0,punchT=0,punchSide=0,drawn=null,drawT=0,aimT=0;
export function punchSwing(p){if(p&&p.id===ME){punchT=1;punchSide=1-punchSide;}}
/* a hit with the stock: the gun turns round and goes forward, quickly out and slower back */
var SWING_T=.5;
export function stockSwing(p){if(p)p.swingAt=now();}
function swingOf(p){var k=(now()-(p.swingAt||-9))/SWING_T;return k>=0&&k<1?Math.sin(Math.PI*Math.pow(k,.6)):0;}

/* ---- people ----
   Called for every avatar, every frame: hides who sits in a bush, puts the gun in
   their hands, and outlines whoever gave themselves away. */
export function royaleAvatar(p){
  var w=viewer(),mine=p.id===ME,playing=inRound(),pal=playing&&p.alive&&mates(p,me());
  var watching=!w;                           /* those who are out see everybody */
  var out=playing&&p.alive&&p.r.reveal>0&&p.hid&&!mine;
  var hide=playing&&!mine&&!watching&&hiddenFrom(p,w);
  var noName=playing&&!watching&&!pal;             /* a name over a wall would give anyone away */
  if(!p.parts)return {hide:hide,noName:noName,armed:false};
  var a=p.parts;
  outline(p,out||pal,pal?bodyCol(p):PAL.red);
  var g=p.r.g,sk=g+' '+p.r.x;
  if(sk!==a.gunKey){
    a.gunKey=sk;
    if(!a.gun){a.gun=new THREE.Mesh(kit().guns.pistol,kit().std);a.gun.castShadow=true;a.gun.position.set(.2,.84,.42);a.gun.scale.setScalar(1.15);a.up.in.add(a.gun);}
    a.gun.visible=!!g;if(g)a.gun.geometry=kit().guns[g];
    mountParts(a.gun,g,{at:maskAt(p.r.x)});beamOn(a.gun,3.5,.012);
  }
  if(a.gun&&g){var o=swingOf(p);a.gun.position.set(.2-.15*o,.84+.12*o,.42+.3*o);a.gun.rotation.set(0,-2.6*o,0);}
  return {hide:hide,noName:noName,armed:!!g};
}
/* ---- every frame, after the camera ---- */
export function royaleFx(dt){
  if(G.mode!=='royale'||!K||!zoneWall)return;
  var i,t=now(),z=zoneAt(G.zt);
  zoneWall.scale.set(Math.max(.01,z.r),34,Math.max(.01,z.r));zoneWall.position.x=z.x;zoneWall.position.z=z.z;
  /* loot turns and bobs */
  var count={};
  for(var key in itemMeshes)count[key]=0;
  camera.updateMatrixWorld();
  _view.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  _q.setFromAxisAngle(UP,t*1.3);
  shown.forEach(function(o){
    var im=itemMeshes[o.t],gun=!!GUNS[o.t],s=gun?1.45:ATTACH[o.t]?ATTACH[o.t].col?3.4:2.6:1.25;if(count[o.t]>=60)return;
    /* out of view, and too far out for its shadow to fall into it */
    _ball.center.set(o.x,o.y,o.z);if(!_view.intersectsSphere(_ball))return;
    im.setMatrixAt(count[o.t]++,_m.compose(_p.set(o.x,o.y+(gun||ATTACH[o.t]?.62:.42)+Math.sin(t*2+o.i)*.07,o.z),_q,_s.set(s,s,s)));
  });
  for(key in itemMeshes){
    var im=itemMeshes[key],mx=im.instanceMatrix;
    im.count=count[key];im.visible=im.count>0;
    if(im.visible){mx.updateRange.count=im.count*16;mx.needsUpdate=true;}   /* sends only what is in use */
  }
  /* tracers */
  var live=0;
  for(i=0;i<trail.length;i++){
    var r=trail[i];if(!r||r.t<=0)continue;
    r.t-=dt;if(r.t<=0)continue;
    var l=_b.copy(r.b).sub(r.a).length(),k=r.t/r.m;
    _q.setFromUnitVectors(FWD,_b.divideScalar(Math.max(.01,l)));
    K.tr.setMatrixAt(live,_m.compose(_p.copy(r.a).lerp(r.b,.5),_q,_s.set(r.w*k,r.w*k,l)));
    K.tr.setColorAt(live++,r.c?_c.copy(r.c).multiplyScalar(k):_c.setRGB(1.6*k,1.1*k,.45*k));
  }
  K.tr.count=live;K.tr.visible=live>0;
  if(live){K.tr.instanceMatrix.needsUpdate=true;K.tr.instanceColor.needsUpdate=true;}
  var self=CAM.third&&me();
  uClear.value=lerp(uClear.value,bushAt(camera.position.x,camera.position.z)||(self&&bushAt(self.rx,self.rz))?5.2:2,clamp(dt*8,0,1));
  viewGun(dt);
}
var _c=new THREE.Color(),_view=new THREE.Frustum(),_ball=new THREE.Sphere(new THREE.Vector3(),7);
function viewGun(dt){
  var p=me(),v=K.view;
  v.visible=!!(p&&p.r&&p.alive&&!p.spec&&G.screen==='hud'&&firstPerson(p));
  if(!v.visible)return;
  var s=heldGun(p),g=s?s.g:null,zoom=aimZoom();
  if(g!==drawn){drawn=g;drawT=1;}
  drawT=Math.max(0,drawT-dt*4);kickT=Math.max(0,kickT-dt*(g==='smg'?18:g==='rifle'?11:5));flashT-=dt;punchT=Math.max(0,punchT-dt*4.5);
  aimT=lerp(aimT,zoom?1:0,clamp(dt*16,0,1));
  var w=clamp(p.speed/SPD,0,1.2)*(p.grounded?1:0)*(1-aimT*.8),bx=Math.sin(t2()*5)*.012*w,by=Math.abs(Math.cos(t2()*5))*.014*w,busy=p.r.relT>0||p.r.healT>0?1:0;
  low=lerp(low,busy,clamp(dt*10,0,1));
  v.position.copy(camera.position);v.quaternion.copy(camera.quaternion);
  if(scopeView()&&aimT>.8){v.visible=false;return;}
  var hm=stdA(soft(bodyCol(p)),.42);K.vhands.forEach(function(h){h.material=hm;});
  K.vgun.visible=!!g;
  if(g){
    K.vgun.geometry=K.guns[g];mountParts(K.vgun,g,s);
    K.vgun.position.set(lerp(.2,0,aimT)+bx,lerp(-.21,-.115,aimT)+by-drawT*.3-low*.16,lerp(-.3,-.28,aimT)+kickT*.05*JUMP[g]);
    K.vgun.rotation.set(-(kickT*.09*JUMP[g])+drawT*.7+low*.55,Math.PI,low*.4);K.vgun.scale.setScalar(.6);
    var o=swingOf(p),sw=2.3*o,sc=Math.cos(sw),ss=Math.sin(sw);
    K.vgun.position.x-=.12*o;K.vgun.position.y+=.09*o;K.vgun.position.z-=.24*o;K.vgun.rotation.y+=sw;
    myBeam();
    var len=g==='pistol'?.05:g==='smg'?.2:.3;
    /* the hands stay on the gun while it turns */
    [[.01,-.075,.03],[-.02,-.045,-len]].forEach(function(h,i){
      K.vhands[i].position.set(K.vgun.position.x+h[0]*sc+h[2]*ss,K.vgun.position.y+h[1],K.vgun.position.z-h[0]*ss+h[2]*sc);
    });
    K.vhands.forEach(function(h){h.scale.set(.085,.08,.1);});
  }else{
    if(K.dot)K.dot.visible=false;
    /* bare fists, one going out with each punch */
    var out=Math.sin(Math.PI*clamp(punchT,0,1));
    [1,-1].forEach(function(side,i){
      var f=i===punchSide?out:0;
      K.vhands[i].position.set(side*(.27-.17*f)+bx,-.25+by+.12*f-low*.2,-.5-.34*f);K.vhands[i].scale.set(.11,.1,.13);
    });
  }
  K.flash.visible=flashT>0&&!!g;
  if(K.flash.visible){K.flash.position.set(K.vgun.position.x,K.vgun.position.y+(g==='smg'?-.006:.04),K.vgun.position.z-MUZZLE[g]*.6-.04);K.flash.scale.setScalar(.07+Math.random()*.06);}
}
var low=0;
function t2(){return now()*1.7;}
