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
function gunShapes(){
  var B=GEO.box,C=new THREE.CylinderGeometry(.5,.5,1,10),X=Math.PI/2,dark='#2b2d38',mid='#4d5263',wood='#9a5f35',gold=MAP.gold;
  /* along +z, grip near the origin, in metres */
  return {
    pistol:fuse([[B,mid,0,.05,.12,.055,.075,.32],[B,dark,0,.0,.1,.05,.05,.26],[B,wood,0,-.08,.0,.05,.16,.08,.22],[B,gold,0,.095,.26,.014,.02,.02]]),
    shotgun:fuse([[C,dark,0,.05,.5,.05,.72,.05,X],[C,mid,0,.0,.46,.045,.6,.045,X],[B,wood,0,.0,.42,.075,.07,.24],[B,mid,0,.02,.06,.07,.12,.3],[B,wood,0,-.05,-.22,.06,.13,.32,.16],[B,gold,0,.085,.84,.016,.02,.02]]),
    rifle:fuse([[B,mid,0,.03,.1,.07,.13,.46],[C,dark,0,.05,.56,.04,.46,.04,X],[B,'#3f7f8c',0,.04,.42,.065,.09,.26],[B,dark,0,-.13,.16,.05,.2,.09,-.25],[B,wood,0,-.1,-.05,.05,.15,.07,.3],[B,'#3f7f8c',0,.01,-.24,.055,.13,.24],[B,dark,0,.13,.1,.03,.04,.16]]),
    sniper:fuse([[B,wood,0,.0,.1,.065,.11,.6],[C,dark,0,.055,.72,.042,.78,.042,X],[C,mid,0,.06,1.13,.065,.1,.065,X],[B,wood,0,-.04,-.28,.06,.14,.32,.12],[C,dark,0,.15,.12,.07,.32,.07,X],[C,PAL.cyan,0,.15,.285,.06,.01,.06,X],[B,dark,0,-.1,.12,.045,.1,.1]])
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
    /* grips hang from their top, the laser sits round its middle */
    vgrip:fuse([[B,mid,0,-.012,0,.05,.03,.13],[C,dark,0,-.1,0,.05,.16,.05],[C,mid,0,-.175,0,.058,.02,.058],[C,PAL.amber,0,-.05,0,.054,.012,.054]]),
    agrip:fuse([[B,mid,0,-.012,0,.05,.03,.2],[B,dark,0,-.06,.02,.044,.05,.2,.5],[B,PAL.cyan,0,-.022,.095,.052,.012,.012]]),
    laser:fuse([[B,dark,0,0,0,.042,.05,.13],[C,mid,0,0,.07,.026,.02,.026,X],[C,PAL.red,0,0,.081,.018,.006,.018,X],[B,PAL.red,0,.027,-.03,.016,.006,.03]])
  };
}
/* where each kind sits on each gun: height, how far forward and (if any) how far to the side. A scope's height is the
   line of sight when aiming, see viewGun() */
var MOUNT={power:{pistol:[.055,.07,.04],shotgun:[.03,.08,.05],rifle:[.04,.12,.05],sniper:[0,.08,.05]},
  scope:{pistol:[.19,.02],shotgun:[.19,.06],rifle:[.19,.1],sniper:[.17,.12]},
  grip:{shotgun:[-.035,.42],rifle:[0,.46],sniper:[-.05,.3]},
  laser:{pistol:[-.045,.2],shotgun:[.03,.62,.05],rifle:[.045,.5,.058],sniper:[.01,.36,.055]},
  muzzle:{pistol:[.05,.4],shotgun:[.05,.96],rifle:[.05,.88],sniper:[.06,1.24]}};
/* puts attachments (s.at, see attach.js) on a gun mesh and takes the others off */
function mountParts(gun,g,s){
  for(var kind in KINDS){
    var x=g?onGun(s,kind):'',m=gun.userData[kind];
    if(!m){if(!x)continue;m=gun.userData[kind]=new THREE.Mesh(kit().attach[x],kit().std);gun.add(m);}
    m.visible=!!x;if(!x)continue;
    var at=MOUNT[kind][g];m.geometry=kit().attach[x];m.castShadow=gun.castShadow;m.position.set(at[2]||0,at[0],at[1]);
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
  K={wall:new THREE.CylinderGeometry(1,1,1,96,1,true).translate(0,.5,0),zone:zoneMat()};
  K.std=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.62,metalness:.08});
  K.wood=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:0,flatShading:true});
  K.leaf=leafMat();K.ground=groundMat();
  K.guns=gunShapes();K.attach=attachShapes();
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
  instances(k.crown,k.leaf,balls,3,function(o){return o;});
  /* bushes: a ring of leafy balls round a tall middle, big enough to hide a bean */
  balls=[];
  M.bushes.forEach(function(u){
    var tint=new THREE.Color().copy(lin('#3f7d3c')).lerp(lin('#6f9c3c'),u.k),m=5+((u.r>2.1)?1:0);
    balls.push([u.x,u.y+1.15,u.z,u.r*.72,1.45,u.r*.72,u.k*6,tint]);
    for(var i=0;i<m;i++){var a=i/m*6.283+u.k*6,l=u.r*.62,x=u.x+Math.sin(a)*l,z=u.z+Math.cos(a)*l;
      balls.push([x,heightAt(x,z)+.75+rng()*.2,z,u.r*.52,1.1+rng()*.3,u.r*.52,a,tint.clone().multiplyScalar(.88+rng()*.24)]);}
  });
  instances(k.bush,k.leaf,balls,3,function(o){return o;});
  /* grass */
  var tufts=[];
  for(i=0;i<5200&&tufts.length<3400;i++){
    var a=rng()*6.283,r=Math.sqrt(rng())*74,gx=Math.sin(a)*r,gz=Math.cos(a)*r,gy=heightAt(gx,gz);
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
  if(p&&p.id===G.camTarget&&p.id===ME&&K.view.visible)K.vgun.localToWorld(a.set(0,.05,MUZZLE[shot.g]+(shot.q?.2:0)));
  else if(p){var y=p.yaw*Math.PI/180;a.set(shot.o[0]+Math.sin(y)*.8-Math.cos(y)*.25,shot.o[1]-.45,shot.o[2]+Math.cos(y)*.8+Math.sin(y)*.25);}
  var pow=p&&p.r&&powerOf({at:maskAt(p.r.x)}),col=pow?lin(pow.col).multiplyScalar(1.6):null;
  shot.e.forEach(function(e){
    trail[trN]={c:col,a:a.clone(),b:new THREE.Vector3(e[0],e[1],e[2]),t:shot.g==='sniper'?.28:.11,m:shot.g==='sniper'?.28:.11,w:(shot.g==='sniper'?.045:shot.g==='shotgun'?.014:.022)*(shot.q?.45:1)};
    trN=(trN+1)%TR;
  });
  if(p&&p.id===ME){kickT=1;flashT=shot.q?0:.05;}
}
/* how hard each gun jumps in the hands */
var JUMP={pistol:1.4,shotgun:2.4,rifle:1,sniper:2.6};
var MUZZLE={pistol:.3,shotgun:.88,rifle:.8,sniper:1.2},kickT=0,flashT=0,punchT=0,punchSide=0,drawn=null,drawT=0,aimT=0;
export function punchSwing(p){if(p&&p.id===ME){punchT=1;punchSide=1-punchSide;}}

/* ---- people ----
   Called for every avatar, every frame: hides who sits in a bush, puts the gun in
   their hands, and outlines whoever gave themselves away. */
export function royaleAvatar(p){
  var w=me(),mine=p.id===ME,playing=inRound();
  var watching=!w||!w.alive||w.spec;         /* those who are out see everybody */
  var out=playing&&p.alive&&p.r.reveal>0&&p.hid&&!mine;
  var hide=playing&&!mine&&!watching&&hiddenFrom(p,w);
  var noName=playing&&!watching;             /* a name over a wall would give anyone away */
  if(!p.parts)return {hide:hide,noName:noName,armed:false};
  var a=p.parts;
  outline(p,out,PAL.red);
  var g=p.r.g,sk=g+' '+p.r.x;
  if(sk!==a.gunKey){
    a.gunKey=sk;
    if(!a.gun){a.gun=new THREE.Mesh(kit().guns.pistol,kit().std);a.gun.castShadow=true;a.gun.position.set(.2,.84,.42);a.gun.scale.setScalar(1.15);a.up.in.add(a.gun);}
    a.gun.visible=!!g;if(g)a.gun.geometry=kit().guns[g];
    mountParts(a.gun,g,{at:maskAt(p.r.x)});beamOn(a.gun,3.5,.012);
  }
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
  _q.setFromAxisAngle(UP,t*1.3);
  shown.forEach(function(o){
    var im=itemMeshes[o.t],gun=!!GUNS[o.t],s=gun?1.45:ATTACH[o.t]?ATTACH[o.t].col?3.4:2.6:1.25;if(count[o.t]>=60)return;
    im.setMatrixAt(count[o.t]++,_m.compose(_p.set(o.x,o.y+(gun||ATTACH[o.t]?.62:.42)+Math.sin(t*2+o.i)*.07,o.z),_q,_s.set(s,s,s)));
  });
  for(key in itemMeshes){itemMeshes[key].count=count[key];itemMeshes[key].instanceMatrix.needsUpdate=true;}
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
var _c=new THREE.Color();
function viewGun(dt){
  var p=me(),v=K.view;
  v.visible=!!(p&&p.r&&p.alive&&!p.spec&&G.screen==='hud'&&firstPerson(p));
  if(!v.visible)return;
  var s=heldGun(p),g=s?s.g:null,zoom=aimZoom();
  if(g!==drawn){drawn=g;drawT=1;}
  drawT=Math.max(0,drawT-dt*4);kickT=Math.max(0,kickT-dt*(g==='rifle'?11:5));flashT-=dt;punchT=Math.max(0,punchT-dt*3.6);
  aimT=lerp(aimT,zoom?1:0,clamp(dt*16,0,1));
  var w=clamp(p.speed/SPD,0,1.2)*(p.grounded?1:0)*(1-aimT*.8),bx=Math.sin(t2()*5)*.012*w,by=Math.abs(Math.cos(t2()*5))*.014*w,busy=p.r.relT>0||p.r.healT>0?1:0;
  low=lerp(low,busy,clamp(dt*10,0,1));
  v.position.copy(camera.position);v.quaternion.copy(camera.quaternion);
  if(scopeView()&&aimT>.8){v.visible=false;return;}
  var hm=stdA(soft(p.col),.42);K.vhands.forEach(function(h){h.material=hm;});
  K.vgun.visible=!!g;
  if(g){
    K.vgun.geometry=K.guns[g];mountParts(K.vgun,g,s);
    K.vgun.position.set(lerp(.2,0,aimT)+bx,lerp(-.21,-.115,aimT)+by-drawT*.3-low*.16,lerp(-.3,-.28,aimT)+kickT*.05*JUMP[g]);
    K.vgun.rotation.set(-(kickT*.09*JUMP[g])+drawT*.7+low*.55,Math.PI,low*.4);K.vgun.scale.setScalar(.6);
    myBeam();
    var len=g==='pistol'?.05:.3;
    K.vhands[0].position.set(K.vgun.position.x+.01,K.vgun.position.y-.075,K.vgun.position.z+.03);
    K.vhands[1].position.set(K.vgun.position.x-.02,K.vgun.position.y-.045,K.vgun.position.z-len);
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
  if(K.flash.visible){K.flash.position.set(K.vgun.position.x,K.vgun.position.y+.04,K.vgun.position.z-MUZZLE[g]*.6-.04);K.flash.scale.setScalar(.07+Math.random()*.06);}
}
var low=0;
function t2(){return now()*1.7;}
