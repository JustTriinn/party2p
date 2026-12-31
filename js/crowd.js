/* party2p — crowd module: on a phone, all beans are drawn together.
   A bean is some twenty little shapes, and each shape of each bean used to be a separate
   order to the graphics card, twice with its shadow: hundreds a frame with 15 beans, which a
   phone feels as heat and stutter. Here the shapes that always move together (torso, head,
   antenna, arm, foot) are joined once, from the first bean avatars.js builds, and every bean
   is a copy with its own place and colour: a handful of orders for the lot. Clothes, guns and
   names hang on the bean as before. PCs don't use this. */
import {isTouch,lin} from './utils.js';
import {scene,camera} from './renderer.js';
import {PAL} from './constants.js';

export const CROWD=isTouch();
const MOST=24;             /* 15 players, the five of the menu and the one in the shop */
var kinds=null,blobs=null,all=new Set();
var _m=new THREE.Matrix4(),_n=new THREE.Matrix3(),_v=new THREE.Vector3(),_f=new THREE.Frustum(),_b=new THREE.Sphere(new THREE.Vector3(),2.3);

/* the shapes in a group as one: look = roughness, lit or giving its own light, takes the
   bean's colour, height of the eye it belongs to (for blinking) */
function join(list,eyes){
  var pos=[],nor=[],col=[],look=[],ix=[];
  list.forEach(function(m){
    var g=m.geometry,p=g.attributes.position,n=g.attributes.normal,at=pos.length/3,c=m.material.color,lit=!m.material.isMeshBasicMaterial;
    m.updateMatrix();_n.getNormalMatrix(m.matrix);
    for(var i=0;i<p.count;i++){
      _v.fromBufferAttribute(p,i).applyMatrix4(m.matrix);pos.push(_v.x,_v.y,_v.z);
      _v.fromBufferAttribute(n,i).applyMatrix3(_n).normalize();nor.push(_v.x,_v.y,_v.z);
      col.push(c.r,c.g,c.b);look.push(lit?m.material.roughness:1,lit?1:0,m.userData.own?1:0,eyes.indexOf(m)>=0?m.position.y:0);
    }
    for(i=0;i<(g.index||p).count;i++)ix.push(at+(g.index?g.index.getX(i):i));
  });
  var o=new THREE.BufferGeometry();
  o.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));o.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  o.setAttribute('color',new THREE.Float32BufferAttribute(col,3));o.setAttribute('aLook',new THREE.Float32BufferAttribute(look,4));
  o.setIndex(ix);return o;
}
/* the same look as stdA() and glowA() in avatars.js, chosen per corner instead of per shape */
function material(rim,roll){
  var m=new THREE.MeshStandardMaterial({vertexColors:true,metalness:.05});
  m.onBeforeCompile=function(sh){
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 aLook; attribute vec4 iTint; varying vec2 vLook;')
      .replace('#include <color_vertex>','#include <color_vertex>\nvColor=mix(color,iTint.rgb,aLook.z); vLook=aLook.xy;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nif(aLook.w>0.0) transformed.y=aLook.w+(transformed.y-aLook.w)*iTint.w;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vLook;')
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=vLook.x;')
      .replace('#include <output_fragment>','#include <output_fragment>\n'+rim+' gl_FragColor.rgb=mix(diffuseColor.rgb,gl_FragColor.rgb,vLook.y);\n'+roll);
  };
  m.customProgramCacheKey=function(){return 'crowd';};
  return m;
}
function copies(geo,mat,n){
  var o=new THREE.InstancedMesh(geo,mat,n);
  o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);o.frustumCulled=false;o.count=0;
  scene.add(o);return o;
}
/* The shadows: rougher shapes in the same places. They are drawn before the picture, and of
   everyone, also of those behind you; in the picture itself this draws nothing. */
var SHADE={up:[[new THREE.CapsuleGeometry(.5,.5,4,12),0,.72,0,.66,.64,.62],[new THREE.SphereGeometry(.5,12,8),0,.68,.21,.42,.52,.24]],
  neck:[[new THREE.SphereGeometry(.5,18,12),0,1.44,0,.88,.86,.86]],arm:[[new THREE.CapsuleGeometry(.5,.5,3,8),0,-.17,0,.17,.25,.17]],
  foot:[[new THREE.SphereGeometry(.5,10,7),0,0,0,1,1,1]]},unseen=new THREE.MeshBasicMaterial();
function shade(kind,n,k){
  var o=copies(join(SHADE[k].map(function(s){var m=new THREE.Mesh(s[0],unseen);m.position.set(s[1],s[2],s[3]);m.scale.set(s[4],s[5],s[6]);return m;}),[]),unseen,n);
  o.instanceMatrix=kind.instanceMatrix;o.castShadow=true;
  o.onBeforeRender=function(){o.every=o.count;o.count=0;};
  o.onAfterRender=function(){o.count=o.every;};
  return o;
}
/* A new bean, before it is dressed: takes the plain shapes off it. What avatars.js animates
   (the pivots, body.material, the size of the eyes) stays, and is read every frame. */
export function joinCrowd(p,groups,look){
  if(!kinds){
    var mat=material(look.rim,look.roll);kinds={};
    Object.keys(groups).forEach(function(k){
      var g=join(groups[k],p.parts.eyes),n=k==='arm'||k==='foot'?MOST*2:MOST;
      g.setAttribute('iTint',new THREE.InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(THREE.DynamicDrawUsage));
      kinds[k]=copies(g,mat,n);if(SHADE[k])kinds[k].shade=shade(kinds[k],n,k);
    });
    var q=new THREE.PlaneGeometry(1,1);
    q.setAttribute('iTint',new THREE.InstancedBufferAttribute(new Float32Array(MOST*4),4).setUsage(THREE.DynamicDrawUsage));
    blobs=copies(q,new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{map:{value:look.blob}},
      vertexShader:'attribute vec4 iTint; varying vec2 vUv; varying float vA; void main(){ vUv=uv; vA=iTint.w; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.0); }',
      fragmentShader:'uniform sampler2D map; varying vec2 vUv; varying float vA; void main(){ gl_FragColor=vec4(0.0,0.0,0.0,texture2D(map,vUv).a*vA); }'}),MOST);
  }
  Object.keys(groups).forEach(function(k){groups[k].forEach(function(m){m.removeFromParent();});});
  p.shadow.removeFromParent();
  all.add(p);
}
export function leaveCrowd(p){all.delete(p);}

function put(kind,matrix,c,w){
  var i=kind.count++,t=kind.geometry.attributes.iTint;
  kind.setMatrixAt(i,matrix);t.setXYZW(i,c.r,c.g,c.b,w);
}
var DARK=lin(PAL.deep);
function add(p){
  var a=p.parts,c=a.body.material.color,own=a.head.material.color;
  put(kinds.up,a.up.in.matrixWorld,c,1);
  put(kinds.neck,a.neck.in.matrixWorld,own,a.eyes[0].scale.y/.18);
  if(a.stub.visible)put(kinds.ant,a.ant.in.matrixWorld,a.bobble.material.color,1);
  a.arms.forEach(function(s){put(kinds.arm,s.matrixWorld,own,1);});
  [a.f1,a.f2].forEach(function(f){if(!f.material)put(kinds.foot,f.matrixWorld,DARK,1);});   /* dress() gives a foot in a shoe a material */
}
var far=[];
/* every frame, right before the picture is drawn. mirror = the sea shows them too */
export function crowdDraw(mirror){
  if(!kinds)return;
  /* done here, so that the renderer need not do it again */
  scene.matrixWorldAutoUpdate=false;scene.updateMatrixWorld();camera.updateMatrixWorld();
  _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  var k;for(k in kinds)kinds[k].count=0;blobs.count=0;far.length=0;
  all.forEach(function(p){
    if(!p.root||!p.root.visible)return;
    if(p.shadow.visible){p.shadow.updateMatrix();put(blobs,p.shadow.matrix,DARK,p.shadow.material.opacity);}
    _b.center.copy(p.root.position);_b.center.y+=1.2;
    if(mirror||_f.intersectsSphere(_b))add(p);else far.push(p);
  });
  /* the ones out of view come last, for their shadows only */
  for(k in kinds)kinds[k].seen=kinds[k].count;
  far.forEach(add);
  for(k in kinds){
    var o=kinds[k],s=o.shade;
    if(s){s.count=o.count;s.visible=o.count>0;}
    send(o);o.count=o.seen;o.visible=o.count>0;
  }
  send(blobs);blobs.visible=blobs.count>0;
}
function send(o){
  if(o.count)o.instanceMatrix.needsUpdate=o.geometry.attributes.iTint.needsUpdate=true;
}
