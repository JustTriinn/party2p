/* party2p — what COLOR CRAZE looks like: 16 squares, 4 by 4, floating over the sea, with
   a screen on each corner tower that shows the called colour. Rules are in craze.js */
import {lin,rnd,clamp} from './utils.js';
import {GRID,TILE} from './constants.js';
import {G,players} from './state.js';
import {bumpReach} from './bump.js';
import {GEO,mesh} from './assets.js';
import {stone,columnGeo,rockMat} from './surfaces.js';
import {CRAZE,SQUARES,crazeMid,crazeSide} from './craze.js';
import {burst} from './confetti.js';

var _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_v=new THREE.Vector3(),_s=new THREE.Vector3();
var COLS=CRAZE.map(function(c){return lin(c.col);}),IDLE=lin('#2b2438');
var floor=null,shown='',phase=-1,age=0,still=false,spin=[],uLit={value:0},uSize={value:14};
/* lives as long as the page: the screens and the light rails */
var screenMat=new THREE.MeshBasicMaterial({color:IDLE.clone(),fog:false});

/* a ring round everyone's feet shows how far the bump reaches: rings that meet knock.
   A white band with a dark edge, so that it reads on all six colours */
const RINGS=24;
var rings=null;
function buildRings(group){
  var geo=new THREE.RingGeometry(.86,1,40,2);geo.rotateX(-Math.PI/2);
  var c=[],at=geo.attributes.position;
  for(var i=0;i<at.count;i++){var v=Math.hypot(at.getX(i),at.getZ(i))<.9?.05:1;c.push(v,v,v);}
  geo.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
  rings=new THREE.InstancedMesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.75,depthWrite:false}),RINGS);
  rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);rings.frustumCulled=false;rings.count=0;
  group.add(rings);
}
function drawRings(){
  var r=bumpReach()/2,n=0;
  /* on the first floors it would be hidden under the feet */
  if(r>.45)players.forEach(function(p){
    if(!p.alive||p.spec||p.ry<-.3||n>=RINGS)return;
    _v.set(p.rx,.04,p.rz);_s.set(r,1,r);rings.setMatrixAt(n++,_m.compose(_v,_q,_s));
  });
  rings.count=n;rings.instanceMatrix.needsUpdate=true;
}
/* a lacquered panel in its own colour with a dark joint around it. It gives off some light
   of its own, so that the colours stay true in the low, warm sun */
function panelMaterial(){
  var m=new THREE.MeshStandardMaterial({roughness:.55,metalness:0});
  m.onBeforeCompile=function(sh){
    sh.uniforms.uLit=uLit;sh.uniforms.uSize=uSize;
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vCp; varying vec3 vCn;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvCp=position; vCn=normal;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform float uLit; uniform float uSize; varying vec3 vCp; varying vec3 vCn;')
      .replace('#include <color_fragment>',['#include <color_fragment>',
        'vec2 cq=abs(vCp.xz); float ce=(.5-max(cq.x,cq.y))*uSize,ctop=smoothstep(.55,.85,vCn.y);',
        'float cin=smoothstep(.35,.4,ce)*(1.0-smoothstep(.55,.6,ce))*ctop;',
        'vec3 own=diffuseColor.rgb;',
        'diffuseColor.rgb=own*mix(.4,.72,ctop)*(1.0-.3*cin);'].join('\n'))
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=own*(.26+uLit)*ctop*(1.0-.3*cin);');
  };
  return m;
}
/* q: which square, as in crazeSquare */
function place(q,y,s){
  var w=crazeSide(),m=crazeMid(q);
  _v.set(m[0],y-.35,m[1]);_s.set((w-.12)*s,.7*Math.max(.01,s),(w-.12)*s);
  floor.setMatrixAt(q,_m.compose(_v,_q,_s));
}
function paintFloor(){
  shown=G.cz.f;
  for(var k=0;k<SQUARES;k++)floor.setColorAt(k,COLS[+shown[k]]);
  floor.instanceColor.needsUpdate=true;
}
export function buildCraze(group,b){
  floor=new THREE.InstancedMesh(GEO.box.clone(),panelMaterial(),SQUARES);
  floor.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  floor.receiveShadow=true;floor.castShadow=false;floor.frustumCulled=false;
  group.add(floor);
  buildRings(group);
  if(!G.cz)return;
  phase=-1;age=9;spin=[];
  uSize.value=crazeSide();
  for(var k=0;k<SQUARES;k++)spin.push(rnd(0,1));
  paintFloor();
  var h=GRID*TILE/2,dark=stone('#3a3550',{tile:1.2}),pale=stone('#d8c7ad',{tile:1.4});
  [[-1,-1],[1,-1],[1,1],[-1,1]].forEach(function(c){
    var x=c[0]*(h+3.4),z=c[1]*(h+3.4),turn=Math.atan2(-x,-z);
    b.add(columnGeo,rockMat,x,-13,z,5.2,12.4,5.2,1);
    b.add(GEO.rbox,pale,x,-.45,z,3.6,.5,3.6,2);
    b.add(GEO.rbox,dark,x,2.2,z,1.1,5,1.1,2);
    b.add(GEO.rbox,pale,x,.05,z,1.7,.5,1.7,2);
    /* the screen faces the middle of the floor */
    var g=new THREE.Group();g.position.set(x,5.6,z);g.rotation.y=turn;group.add(g);
    mesh(GEO.rbox,dark,0,0,0,5,3.2,.6,g).castShadow=true;
    mesh(GEO.rbox,screenMat,0,0,.3,4.5,2.7,.12,g);
    mesh(GEO.rbox,pale,0,1.72,0,5.3,.24,.8,g);
  });
  /* rails of light beside the floor, too low and too far out to stand on */
  for(var i=0;i<4;i++){
    var s=i<2?0:1,o=(i%2?1:-1)*(h+1.5),l=2*h;
    b.add(GEO.rbox,dark,s?o:0,-1.5,s?0:o,s?.4:l+1,.4,s?l+1:.4,1);
    b.add(GEO.rbox,screenMat,s?o:0,-1.25,s?0:o,s?.18:l+.6,.12,s?l+.6:.18);
  }
  crazeFx(0);
}
export function clearCraze(){floor=rings=null;shown='';}
/* per frame: panels shake just before they go, drop away, and rise again as the next floor */
export function crazeFx(dt){
  var z=G.cz,k;if(!floor||!z||G.mode!=='craze')return;
  drawRings();
  if(z.f!==shown)paintFloor();
  if(z.ph!==phase){
    if(z.ph===2&&phase===1)for(k=0;k<SQUARES;k++)if(+z.f[k]!==z.c){
      var w=crazeSide()/2,m=crazeMid(k);for(var i=0;i<3;i++)burst(m[0]+rnd(-w,w)*.9,-.6,m[1]+rnd(-w,w)*.9,3,CRAZE[+z.f[k]].col,3,1.5);
    }
    phase=z.ph;age=phase===0&&z.n===0?9:0;
    screenMat.color.copy(z.c<0?IDLE:COLS[z.c]);
  }
  age+=dt;
  uLit.value=phase===2?.3+.12*Math.sin(age*9):0;
  var warn=phase===1?clamp(1-z.t/.55,0,1):0;
  /* nothing moves: leave the floor as it is */
  if(dt&&!warn&&age>(phase===2?1.6:.8)){if(still)return;still=true;}else still=false;
  for(k=0;k<SQUARES;k++){
    var r=spin[k],safe=+z.f[k]===z.c;
    if(phase===2&&!safe){
      var a=Math.max(0,age-r*.07);
      place(k,-13*a*a,clamp(1.7-a*1.1,0,1));
    }else if(phase===0){
      /* solid from the first moment, so it must not look lower than it is for long */
      var u=clamp(age/.22-r*.4,0,1);
      place(k,-.5*(1-u)*(1-u),.9+.1*u);
    }else place(k,warn&&!safe?-.09*warn*Math.abs(Math.sin(age*46+r*20)):0,1);
  }
  floor.instanceMatrix.needsUpdate=true;
}
