/* party2p — KING OF THE HILL: what it looks like.
   A green hill with a sandstone top, paths up from the launch pads, and one crown. The ring
   and the light round the top take the king's colour. */
import {PAL,MAP} from './constants.js';
import {lin,now,clamp,lerp,mulberry32} from './utils.js';
import {G,players,inRound,firstPerson,me,LOW} from './state.js';
import {camera} from './renderer.js';
import {GEO,glow,mesh} from './assets.js';
import {noiseTex,stone,rockGeo,rockMat,columnGeo} from './surfaces.js';
import {beanSize} from './twist.js';
import {hill,loadHill,hillHeight,PAD_R} from './hill-map.js';

var GOLD='#ffc83c',K=null,grounds={},ring=null,shaft=null,pads=[];
var _c=new THREE.Color(),_v=new THREE.Vector3(),_n=new THREE.Vector3(),_z=new THREE.Vector3(0,0,1);

/* grass, darker on the steep part, with noise so it is not one flat green */
function grassMat(){
  var m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95,metalness:0});
  m.onBeforeCompile=function(sh){
    sh.uniforms.uNoise={value:noiseTex()};
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vHw;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvHw=(modelMatrix*vec4(position,1.0)).xyz;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D uNoise; varying vec3 vHw;')
      .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=.62+.5*texture2D(uNoise,vHw.xz*.07).r+.26*texture2D(uNoise,vHw.xz*.55).r;');
  };
  return m;
}
/* the ground, once for each size: rings of points round the middle. Paths run up at the angles
   of the pads; the mesh is turned to match the round. */
function groundGeo(h){
  if(grounds[h.sides])return grounds[h.sides];
  var pos=[],col=[],idx=[],seg=120,rings=[0],r,i,j;
  for(r=h.crown;r<h.foot;r+=.55)rings.push(r);
  rings.push(h.foot,h.foot+1.6,h.edge-1.1,h.edge-.45,h.edge+.05);
  var low=lin('#6fae55'),high=lin('#8cc460'),steep=lin('#4b8f4c'),sand=lin('#e0c79a'),lip=lin('#d9c7a2');
  rings.forEach(function(q,k){
    for(i=0;i<=seg;i++){
      var a=i/seg*Math.PI*2,x=Math.sin(a)*q,z=Math.cos(a)*q,y=hillHeight(x,z);
      pos.push(x,k===rings.length-1?-.12:y,z);
      var part=Math.PI*2/h.sides,off=Math.abs(((a+part/2)%part)-part/2)*q,t=y/h.top;
      _c.copy(low).lerp(high,t).lerp(steep,.75*Math.sin(Math.PI*clamp(t,0,1)));
      if(q<h.foot+2.4)_c.lerp(sand,.85*clamp((1.35-off)/.35,0,1));
      if(k>=rings.length-2)_c.copy(lip);
      col.push(_c.r,_c.g,_c.b);
      if(k&&i<seg){j=k*(seg+1)+i;idx.push(j-seg-1,j,j+1,j-seg-1,j+1,j-seg);}
    }
  });
  var g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.setIndex(idx);g.computeVertexNormals();
  return grounds[h.sides]=g;
}
/* shapes and materials, made on first use and kept */
function kit(){
  if(K)return K;
  var rockA=lin('#6d6a72'),rockB=lin('#a59f9c'),cliffA=lin(MAP.cliffWet),cliffB=lin(MAP.cliff),cliffC=lin(MAP.cliffLit);
  K={grass:grassMat(),disc:new THREE.CylinderGeometry(.5,.5,1,72),pole:new THREE.CylinderGeometry(.5,.5,1,10),
    ring:new THREE.TorusGeometry(1,.022,8,96),tuft:new THREE.ConeGeometry(.5,1,4),pine:new THREE.ConeGeometry(.5,1,7),
    cliff:rockGeo(23,36,5,function(t){return .5+.05*Math.pow(1-t,1.6);},.05,function(t,s){
      return (t<.16?cliffA.clone():cliffB.clone().lerp(cliffC,t*.7+s*.3)).multiplyScalar(.85+s*.3);}),
    rock:rockGeo(41,9,4,function(t){return .53-.13*t*t;},.14,function(t,s){return rockA.clone().lerp(rockB,t*.7+s*.3);}),
    flag:null,arrow:null,crown:null,shaft:null,gold:new THREE.MeshStandardMaterial({color:lin(GOLD),roughness:.3,metalness:.55,emissive:lin(GOLD),emissiveIntensity:.35})};
  K.ring.rotateX(Math.PI/2);
  var s=new THREE.Shape();s.moveTo(0,0);s.lineTo(1.5,-.35);s.lineTo(0,-.75);
  K.flag=new THREE.ExtrudeGeometry(s,{depth:.03,bevelEnabled:false});
  var a=new THREE.Shape();
  [[-.5,-.5],[0,0],[.5,-.5],[.5,-.05],[0,.45],[-.5,-.05]].forEach(function(p,i){a[i?'lineTo':'moveTo'](p[0],-p[1]);});
  K.arrow=new THREE.ShapeGeometry(a);K.arrow.rotateX(-Math.PI/2);
  /* crown: a band with five points */
  var c=[],n=40,q=[],i;
  for(i=0;i<=n;i++){
    var an=i/n*Math.PI*2,w=Math.abs((i/n*5)%1-.5)*2,x=Math.sin(an),z=Math.cos(an);
    c.push(x*.42,0,z*.42,x*.5,.2+.32*w,z*.5);
    if(i<n){var j=i*2;q.push(j,j+2,j+1,j+1,j+2,j+3);}
  }
  K.crown=new THREE.BufferGeometry();K.crown.setAttribute('position',new THREE.Float32BufferAttribute(c,3));K.crown.setIndex(q);K.crown.computeVertexNormals();
  K.gold.side=THREE.DoubleSide;
  /* a soft wall of light, strong at the ground */
  K.shaft=new THREE.CylinderGeometry(1,1,1,64,1,true);
  var sp=K.shaft.attributes.position,sc=[];
  for(i=0;i<sp.count;i++){var v=sp.getY(i)<0?1:0;sc.push(v,v,v);}
  K.shaft.setAttribute('color',new THREE.Float32BufferAttribute(sc,3));
  return K;
}
export function clearHill(){ring=shaft=null;pads=[];if(crown)crown.visible=false;hands.forEach(function(m){m.visible=false;});}
export function buildHill(seed,group,b){
  loadHill(seed);
  var k=kit(),h=hill,i,rng=mulberry32(seed^0x51ed),sand=stone('#e2cda6',{tile:1.5}),wood=stone('#7a5236',{tile:2});
  var g=mesh(groundGeo(h),k.grass,0,0,0,1,1,1,group);g.rotation.y=h.turn;g.receiveShadow=true;g.castShadow=true;
  mesh(k.cliff,rockMat,0,-12.75,0,h.edge*2,12.7,h.edge*2,group);
  /* the top: paving, and a kerb to show exactly where it counts */
  mesh(k.disc,sand,0,h.top-.23,0,h.crown*2,.5,h.crown*2,group).receiveShadow=true;
  mesh(k.disc,stone('#b98f57',{tile:3}),0,h.top-.235,0,h.crown*2+.44,.49,h.crown*2+.44,group).receiveShadow=true;
  ring=mesh(k.ring,new THREE.MeshBasicMaterial({color:lin(GOLD),fog:false}),0,h.top+.03,0,h.crown+.1,1.6,h.crown+.1,group);ring.userData.own=true;
  shaft=mesh(k.shaft,new THREE.MeshBasicMaterial({color:lin(GOLD),vertexColors:true,transparent:true,opacity:.2,blending:THREE.AdditiveBlending,depthWrite:false,fog:false,side:THREE.DoubleSide}),
    0,h.top+1.1,0,h.crown+.1,2.2,h.crown+.1,group);shaft.userData.own=true;
  /* boulders */
  h.rocks.forEach(function(o,n){
    var foot=o.y-.9,m=mesh(k.rock,rockMat,o.x,foot,o.z,o.r*2.05,o.h-foot,o.r*2.05,group);
    m.rotation.y=n*1.9;m.castShadow=m.receiveShadow=true;
  });
  /* launch pads: a drum with arrows towards the hill */
  h.pads.forEach(function(o){
    var u=new THREE.Group();u.position.set(o.x,0,o.z);u.rotation.y=o.a+Math.PI;group.add(u);
    mesh(k.disc,stone('#4a5a66',{tile:1}),0,.03,0,PAD_R*2+.35,.12,PAD_R*2+.35,u).receiveShadow=true;
    mesh(k.disc,glow(PAL.orange),0,.06,0,PAD_R*2,.1,PAD_R*2,u);
    var ar=[-.55,.05].map(function(z){return mesh(k.arrow,glow('#fff3d0'),0,.125,z,1.25,1,1.1,u);});
    pads.push(ar);
  });
  /* flags round the shore, between the starting places */
  var n=h.sides*4,cols=[PAL.magenta,PAL.cyan,PAL.amber,PAL.violet];
  for(i=0;i<n;i++){
    var a=h.turn+(i+.5)/n*Math.PI*2,x=Math.sin(a)*(h.edge-.35),z=Math.cos(a)*(h.edge-.35);
    b.add(k.pole,wood,x,1.7,z,.14,3.4,.14,2);b.add(GEO.sphere,k.gold,x,3.45,z,.26,.26,.26);
    var f=mesh(k.flag,stone(cols[i%4],{tile:9}),x,3.3,z,1,1,1,group);f.rotation.y=.5;f.castShadow=true;
  }
  /* tufts of grass and small flowers, clear of paths, top and pads */
  var part=Math.PI*2/h.sides,greens=[stone('#5a9c4a',{tile:9}),stone('#79b657',{tile:9})],buds=[glow('#fff1d6'),glow('#ffb4d2'),glow('#ffd75e')];
  for(i=0;i<170;i++){
    var t=rng()*part*h.sides,r=h.crown+1+rng()*(h.edge-h.crown-2),off=Math.abs(((t+part/2)%part)-part/2)*r;
    if(off<1.8)continue;
    x=Math.sin(h.turn+t)*r;z=Math.cos(h.turn+t)*r;var y=hillHeight(x,z),s=.22+rng()*.25;
    if(i%4){b.add(k.tuft,greens[i%2],x,y+s*.35,z,s*.6,s,s*.6);b.add(k.tuft,greens[(i+1)%2],x+s*.4,y+s*.22,z+s*.2,s*.5,s*.75,s*.5);}
    else{b.add(k.pole,greens[0],x,y+s*.4,z,.03,s*.8,.03);b.add(GEO.sphere,buds[i%3],x,y+s*.85,z,.14,.1,.14);}
  }
  /* rocks with pines out in the sea */
  for(i=0;i<14;i++){
    a=i/14*Math.PI*2+rng()*.3;r=h.edge+12+rng()*22;x=Math.sin(a)*r;z=Math.cos(a)*r;
    var w=4+rng()*5,tall=7+rng()*8,top=-13+tall;
    b.add(columnGeo,rockMat,x,-13,z,w*1.15,tall,w,1);
    for(var q=0;q<3;q++){
      var px=x+(rng()-.5)*w*.5,pz=z+(rng()-.5)*w*.5,ph=1.8+rng()*1.8;
      b.add(k.pine,stone(q%2?'#2f6b52':'#3f8560',{tile:9}),px,top+ph*.45,pz,ph*.8,ph,ph*.8,1);
      b.add(k.pine,stone(q%2?'#2f6b52':'#3f8560',{tile:9}),px,top+ph*.95,pz,ph*.55,ph*.8,ph*.55,1);
    }
  }
  b.flush();
}
/* every frame, after the camera has moved */
var crown=null,hands=[],handMat=null;
export function hillFx(dt){
  if(G.mode!=='hill'||!ring){if(crown)crown.visible=false;hands.forEach(function(m){m.visible=false;});return;}
  var t=now(),k=G.king?players.get(G.king):null;
  _c.copy(lin(k?k.col:GOLD));ring.material.color.lerp(_c,clamp(dt*6,0,1));shaft.material.color.copy(ring.material.color);
  shaft.material.opacity=lerp(shaft.material.opacity,(Math.hypot(camera.position.x,camera.position.z)<hill.crown+.6?.07:k?.3:.18)+Math.sin(t*2.6)*.03,clamp(dt*5,0,1));
  pads.forEach(function(p){p.forEach(function(m,i){m.position.z=-.6+((t*.9+i*.5)%1)*1.05;});});
  /* the crown hangs over the king's name */
  if(!crown){crown=mesh(kit().crown,K.gold,0,0,0,1.05);crown.castShadow=true;}
  crown.visible=!!k&&inRound()&&k.alive&&!firstPerson(k);
  if(crown.visible){crown.position.set(k.rx,k.ry+(2.72-LOW*k.low)*beanSize()+Math.sin(t*2.4)*.06,k.rz);crown.rotation.y=t*1.1;}
  /* the round shadow under each bean lies along the slope */
  players.forEach(function(p){
    if(!p.shadow||!p.shadow.visible)return;
    var e=.3,x=p.rx,z=p.rz,y=function(a,c){var h=hillHeight(a,c);return h===null?0:h;};
    _n.set(y(x-e,z)-y(x+e,z),2*e,y(x,z-e)-y(x,z+e)).normalize();p.shadow.quaternion.setFromUnitVectors(_z,_n);
  });
  /* your own two hands, when you shove */
  var m=me(),on=m&&m.shA>0&&firstPerson(m);
  if(on&&!hands.length){
    handMat=new THREE.MeshStandardMaterial({roughness:.45});
    [-1,1].forEach(function(){var o=mesh(GEO.sphere,handMat,0,0,0,.17,.17,.24);hands.push(o);});
  }
  hands.forEach(function(o,i){
    o.visible=!!on;if(!on)return;
    handMat.color.copy(lin(m.col));
    var out=Math.sin(Math.min(1,(.28-m.shA)/.28)*Math.PI);
    camera.updateMatrixWorld();_v.set((i?1:-1)*.2,-.24+out*.06,-.42-out*.42);camera.localToWorld(_v);
    o.position.copy(_v);o.quaternion.copy(camera.quaternion);
  });
}
