/* party2p — what COLOR CRAZE looks like: 4 big squares floating over the sea, with
   a screen on the block in the middle and one on each corner tower, all showing the called colour. Rules are in craze.js */
import {GRID,TILE} from './constants.js';
import {lin,rnd,clamp} from './utils.js';
import {G} from './state.js';
import {GEO,mesh} from './assets.js';
import {stone,columnGeo,rockMat} from './surfaces.js';
import {CRAZE,CRAZE_BLOCK} from './craze.js';
import {burst} from './confetti.js';

var _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_v=new THREE.Vector3(),_s=new THREE.Vector3();
var COLS=CRAZE.map(function(c){return lin(c.col);}),IDLE=lin('#2b2438');
var floor=null,shown='',phase=-1,age=0,still=false,spin=[],uLit={value:0},uSize={value:14};
/* lives as long as the page: the screens and the light rails */
var screenMat=new THREE.MeshBasicMaterial({color:IDLE.clone(),fog:false});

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
  var w=GRID*TILE/2;
  _v.set((q>1?.5:-.5)*w,y-.35,(q%2?.5:-.5)*w);_s.set((w-.12)*s,.7*Math.max(.01,s),(w-.12)*s);
  floor.setMatrixAt(q,_m.compose(_v,_q,_s));
}
function paintFloor(){
  shown=G.cz.f;
  for(var k=0;k<4;k++)floor.setColorAt(k,COLS[+shown[k]]);
  floor.instanceColor.needsUpdate=true;
}
export function buildCraze(group,b){
  floor=new THREE.InstancedMesh(GEO.box.clone(),panelMaterial(),4);
  floor.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  floor.receiveShadow=true;floor.castShadow=false;floor.frustumCulled=false;
  group.add(floor);
  if(!G.cz)return;
  phase=-1;age=9;spin=[];
  uSize.value=GRID*TILE/2;
  for(var k=0;k<4;k++)spin.push(rnd(0,1));
  paintFloor();
  var h=GRID*TILE/2,at=h+3.4,dark=stone('#3a3550',{tile:1.2}),pale=stone('#d8c7ad',{tile:1.4});
  [[-1,-1],[1,-1],[1,1],[-1,1]].forEach(function(c){
    var x=c[0]*at,z=c[1]*at,turn=Math.atan2(-c[0],-c[1]);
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
  /* the block in the middle: a screen on every side */
  var c2=CRAZE_BLOCK*2;
  b.add(GEO.box,dark,0,-1.2,0,c2-.2,2.6,c2-.2,1);
  b.add(GEO.box,pale,0,.25,0,c2,.5,c2,2);
  b.add(GEO.box,dark,0,2.1,0,c2-.3,3.4,c2-.3,2);
  b.add(GEO.box,pale,0,3.9,0,c2,.3,c2,2);
  [[1,0],[-1,0],[0,1],[0,-1]].forEach(function(s){
    var o=c2/2-.13;
    b.add(GEO.box,screenMat,s[0]*o,2.15,s[1]*o,s[0]?.08:c2-.7,2.7,s[0]?c2-.7:.08);
  });
  /* rails of light beside the floor, too low and too far out to stand on */
  for(var i=0;i<4;i++){
    var s=i<2?0:1,o=(i%2?1:-1)*(h+1.5);
    b.add(GEO.rbox,dark,s?o:0,-1.5,s?0:o,s?.4:2*h+1,.4,s?2*h+1:.4,1);
    b.add(GEO.rbox,screenMat,s?o:0,-1.25,s?0:o,s?.18:2*h+.6,.12,s?2*h+.6:.18);
  }
  crazeFx(0);
}
export function clearCraze(){floor=null;shown='';}
/* per frame: panels shake just before they go, drop away, and rise again as the next floor */
export function crazeFx(dt){
  var z=G.cz,k;if(!floor||!z||G.mode!=='craze')return;
  if(z.f!==shown)paintFloor();
  if(z.ph!==phase){
    if(z.ph===2&&phase===1)for(k=0;k<4;k++)if(+z.f[k]!==z.c){
      var w=GRID*TILE/4;for(var i=0;i<6;i++)burst((k>1?w:-w)+rnd(-w,w)*.9,-.6,(k%2?w:-w)+rnd(-w,w)*.9,3,CRAZE[+z.f[k]].col,3,1.5);
    }
    phase=z.ph;age=phase===0&&z.n===0?9:0;
    screenMat.color.copy(z.c<0?IDLE:COLS[z.c]);
  }
  age+=dt;
  uLit.value=phase===2?.3+.12*Math.sin(age*9):0;
  var warn=phase===1?clamp(1-z.t/.55,0,1):0;
  /* nothing moves: leave the floor as it is */
  if(dt&&!warn&&age>(phase===2?1.6:.8)){if(still)return;still=true;}else still=false;
  for(k=0;k<4;k++){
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
