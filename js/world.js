/* party2p — world module (split from the original single-file build) */
import {GOAL_Z,PAL,MAP,GRID,TILE,NT,DIFFS,MODES,LAVA_START,LAVA_LIMIT,JUMP,GRAV,SPD,TILE_FALL} from './constants.js';
import {lin,clamp,lerp,rnd,mulberry32,now} from './utils.js';
import {scene} from './renderer.js';
import {setLighting} from './lighting.js';
import {GEO,glow,mesh} from './assets.js';
import {noiseTex,stone,crackMaterial,cliffGeo,columnGeo,rockMat} from './surfaces.js';
import {uTime} from './sky.js';
import {redCourse,sectionAt,START_Z,TRACK_Z0,TRACK_Z1} from './course.js';
import {sea} from './decor.js';
import {burst} from './confetti.js';
import {A} from './audio.js';
import {G} from './state.js';
import {surfaceAt,SEA} from './royale-map.js';
import {raceGround,loadRace} from './race.js';
import {buildRace,clearRace} from './race-look.js';
import {buildRoyale,clearRoyale} from './royale-look.js';

/* scratch objects local to this module */
var _m4=new THREE.Matrix4(),_q=new THREE.Quaternion(),_v=new THREE.Vector3(),_s=new THREE.Vector3(),_c=new THREE.Color();
let worldGroup=new THREE.Group();scene.add(worldGroup);
export let tileMesh=null,obstacles=[],lavaPlane=null,beacon=null,beaconRing=null;
export let course=null; /* the RED LIGHT layout, for bot routes */
let tileBase=[],statueHead=null,statueBeam=null,lavaSlabs=null,tileWear=null;
function radialGlowTex(inner,mid){
  var cv=document.createElement('canvas');cv.width=cv.height=128;
  var g=cv.getContext('2d'),gr=g.createRadialGradient(64,64,0,64,64,64);
  gr.addColorStop(0,inner);gr.addColorStop(.5,mid);gr.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=gr;g.fillRect(0,0,128,128);
  var t=new THREE.CanvasTexture(cv);t.encoding=THREE.sRGBEncoding;return t;
}
/* ---- Floor is Lava look ------------------------------------------------- */
/* shared by the lava surface and the pads, which light up as it approaches */
export const lavaU={uTime:uTime,uLava:{value:LAVA_START},uNoise:{value:noiseTex()}};
/* molten surface: dark crust plates drifting on glowing, slowly churning lava */
function lavaMaterial(){
  return new THREE.ShaderMaterial({uniforms:lavaU,fog:false,
    vertexShader:'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader:[
      'uniform float uTime; uniform sampler2D uNoise; varying vec3 vW;',
      'void main(){',
      '  vec2 p=vW.xz; float t=uTime;',
      '  vec2 wob=vec2(texture2D(uNoise,p*.017+vec2(t*.006,0.0)).r,texture2D(uNoise,p*.017+vec2(.37,.61-t*.005)).r)-.5;',
      '  vec2 q=p+wob*9.0;',
      '  float big=texture2D(uNoise,q*.021+vec2(t*.0035,t*.002)).g;',
      '  float small=texture2D(uNoise,q*.058-vec2(t*.004,-t*.003)).g;',
      '  float churn=texture2D(uNoise,p*.03-wob*.25+vec2(-t*.008,t*.011)).r;',
      '  float crust=smoothstep(.015,.34,big)*(.72+.28*smoothstep(.02,.20,small));',
      '  crust*=.45+.55*smoothstep(.30,.52,churn);',
      '  float heat=clamp(1.0-crust+(churn-.5)*.35+.05*sin(t*1.3+churn*14.0),0.0,1.0);',
      '  vec3 c=mix(vec3(.085,.012,.010),vec3(.50,.035,.008),smoothstep(.08,.46,heat));',
      '  c=mix(c,vec3(1.05,.17,.012),smoothstep(.42,.80,heat));',
      '  c=mix(c,vec3(1.7,.62,.07),smoothstep(.84,1.04,heat));',
      /* melt into the warm haze so the disc has no visible rim */
      '  float d=distance(vW,cameraPosition);',
      '  c=mix(c,vec3(.72,.17,.06),smoothstep(22.0,150.0,d)*.9);',
      '  gl_FragColor=vec4(c,1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <encodings_fragment>',
      '}'].join('\n')});
}
/* Pad colours, taken from the dusk sky so they stand clear of the orange lava. The climb
   runs from dusky blue through mauve and rose to peach, so a colour also tells how
   high a pad is. Pale cream means a safe wide pad (rest pads and the summit). */
var PADS={base:'#57527c',ramp:['#6c70ae','#a07cc0','#dc8fb0','#f7bd98'],rest:'#fff0d2',sunk:'#5a0f18'};
/* t: 0 at the island, 1 at the summit */
function rampColor(t){
  var r=PADS.ramp,x=clamp(t,0,1)*(r.length-1),i=Math.min(r.length-2,Math.floor(x));
  return '#'+new THREE.Color(r[i]).lerp(new THREE.Color(r[i+1]),x-i).getHexString();
}
/* Carved stone pad drawn on the plain slab: tinted paving with grooves and a
   glowing trim on top, layered rock on the sides, and an orange underglow that
   grows as the lava closes in. */
function padMaterial(){
  var m=new THREE.MeshStandardMaterial({roughness:.82,metalness:.02});
  m.onBeforeCompile=function(sh){
    sh.uniforms.uLava=lavaU.uLava;sh.uniforms.uNoise=lavaU.uNoise;
    sh.vertexShader=sh.vertexShader.replace('#include <common>',
        '#include <common>\nvarying vec3 vPad; varying vec3 vPadN; varying vec3 vPadW; varying vec2 vPadS;')
      .replace('#include <begin_vertex>',['#include <begin_vertex>',
        'vPadS=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));',
        'vPad=vec3(position.x*vPadS.x,position.y,position.z*vPadS.y); vPadN=normal;',
        'vPadW=(modelMatrix*instanceMatrix*vec4(position,1.0)).xyz;'].join('\n'));
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>',
        '#include <common>\nuniform float uLava; uniform sampler2D uNoise; varying vec3 vPad; varying vec3 vPadN; varying vec3 vPadW; varying vec2 vPadS;')
      .replace('#include <color_fragment>',['#include <color_fragment>',
        'vec3 tint=diffuseColor.rgb;',
        'float topF=smoothstep(.55,.85,normalize(vPadN).y);',
        /* e = metres in from the rounded outline; the bevel takes the first 7% */
        'float rad=vPadS.x*.14; vec2 cq=abs(vPad.xz)-(vPadS*.5-rad);',
        'float e=rad-length(max(cq,0.0))-min(max(cq.x,cq.y),0.0)-vPadS.x*.07;',
        'float grain=texture2D(uNoise,vPadW.xz*.16).r;',
        'float trim=smoothstep(.05,.09,e)*(1.0-smoothstep(.17,.21,e))*topF;',
        /* paving: whole tiles, about 1m each */
        'vec2 n=max(vec2(1.0),floor((vPadS*.86-.5)/1.05+.5)),cell=(vPadS*.86-.5)/n;',
        'vec2 g=abs(fract(vPad.xz/cell+n*.5)-.5)*cell;',
        'float line=1.0-smoothstep(.02,.055,min(cell.x*.5-g.x,cell.y*.5-g.y));',
        'float inside=smoothstep(.22,.27,e);',
        'vec3 topC=tint*(.42+.42*grain); topC*=1.0-.42*line*inside;',
        'topC*=1.0-.35*smoothstep(.20,.24,e)*(1.0-smoothstep(.25,.30,e));',
        'float strata=texture2D(uNoise,vec2((vPadW.x+vPadW.z)*.07,vPadW.y*.55)).r;',
        'float hgt=clamp(vPad.y+.5,0.0,1.0);',
        'vec3 rock=mix(vec3(.085,.062,.075),tint*.55,.22+.5*smoothstep(.55,1.0,hgt))*(.55+.9*strata);',
        'diffuseColor.rgb=mix(rock,mix(topC,tint,trim),topF);'].join('\n'))
      .replace('#include <emissivemap_fragment>',['#include <emissivemap_fragment>',
        'totalEmissiveRadiance+=tint*trim*.55;',
        'float near=1.0-smoothstep(0.0,2.6,vPadW.y-uLava);',
        'totalEmissiveRadiance+=vec3(1.0,.20,.02)*near*near*(1.0-topF)*(.35+.6*strata);'].join('\n'));
  };
  return m;
}
/* summit light shaft: fades out with height */
var shaftGeo=(function(){
  var g=new THREE.CylinderGeometry(.5,.5,1,28,1,true),c=[],p=g.attributes.position;
  for(var i=0;i<p.count;i++){var v=p.getY(i)<0?1:0;c.push(v,v,v);}
  g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));return g;
})();
var drumGeo=new THREE.CylinderGeometry(.5,.5,1,56);
var ringGeo=new THREE.RingGeometry(.42,.5,56),lavaDiscGeo=new THREE.CircleGeometry(.5,72);
export function destroyWorld(){
  clearRace();
  clearRoyale();
  scene.remove(worldGroup);
  worldGroup.traverse(function(o){
    if(o.isInstancedMesh){
      o.dispose(); /* its own matrices and colours */
      if(o.userData.shared)return;
      if(o.geometry!==GEO.box&&o.geometry!==GEO.rbox&&o.geometry!==columnGeo)o.geometry.dispose();
      if(o.material!==rockMat)o.material.dispose();
    }
    else if(o.isMesh&&o.userData.own){if(o.material&&o.material.dispose)o.material.dispose();}
  });
  worldGroup=new THREE.Group();scene.add(worldGroup);
  tileMesh=null;tileBase=[];statueHead=statueBeam=course=null;obstacles=[];lavaPlane=null;tileWear=null;
  lavaSlabs=null;beacon=null;beaconRing=null;
}
export function tileXZ(i,j){return [-GRID*TILE/2+TILE*(i+.5),-GRID*TILE/2+TILE*(j+.5)];}
export function tileIJ(x,z){
  var i=Math.floor((x+GRID*TILE/2)/TILE),j=Math.floor((z+GRID*TILE/2)/TILE);
  return (i>=0&&i<GRID&&j>=0&&j<GRID)?[i,j]:null;
}
/* Half-width of the player's foot support box. A player standing on a seam
   overlaps both tiles; the centre tile alone dropped them when the other one
   broke even though they were visibly still on solid ground. Sized to cover the
   bean's whole base (body + arm reach) so edge-standing feels solid too. */
const TILE_FOOT=.55;
/* The one alive tile that carries a player this tick, or -1 when there is none.
   Straddling a seam overlaps several tiles, but lighting all of them at once
   would drop them on the same frame. Prefer the tile under the player's
   centre; if that tile is gone (centre hanging over a hole), fall back to the
   nearest alive tile still under the footprint so edge-standing over a hole
   still lights the tile that holds the player. */
export function tileStay(x,z){
  var ij=tileIJ(x,z),k=ij?ij[0]*GRID+ij[1]:-1;
  if(k>=0&&G.tiles[k])return k;
  var h=GRID*TILE/2,best=-1,bd=Infinity;
  var i0=Math.max(0,Math.floor((x-TILE_FOOT+h)/TILE)),i1=Math.min(GRID-1,Math.floor((x+TILE_FOOT+h)/TILE));
  var j0=Math.max(0,Math.floor((z-TILE_FOOT+h)/TILE)),j1=Math.min(GRID-1,Math.floor((z+TILE_FOOT+h)/TILE));
  for(var i=i0;i<=i1;i++)for(var j=j0;j<=j1;j++){
    if(!G.tiles[i*GRID+j])continue;
    var c=tileXZ(i,j),d=(c[0]-x)*(c[0]-x)+(c[1]-z)*(c[1]-z);
    if(d<bd){bd=d;best=i*GRID+j;}
  }
  return best;
}
export function groundAt(mode,x,y,z,prevY){
  var i,o,best;
  if(mode==='tile'){
    /* One-way support: a tile only catches a player coming down onto it. Guests
       learn G.tiles from snapshots, which can lag the host's crumble event by a
       tick — without the prevY gate a player who is already falling through the
       hole gets snapped back up to y=0 the moment the stale 'alive' flag lands. */
    if(prevY!=null&&prevY<-.001)return null;
    /* footprint support: straddling two tiles keeps you up if EITHER is alive */
    return tileStay(x,z)<0?null:0;
  }
  if(mode==='royale')return surfaceAt(x,y,z,prevY);
  if(mode==='race')return raceGround(x,y,z,prevY);
  if(mode==='tag'||mode==='lava'||mode==='freeze'){
    best=null;
    for(i=0;i<obstacles.length;i++){o=obstacles[i];
      /* swept landing: prevY>=top && y<=top catches fast falls that would
         otherwise tunnel straight through the pad in a single frame */
      if(Math.abs(x-o.x)<o.w/2+.28&&Math.abs(z-o.z)<o.d/2+.28&&
         (y>=o.h-.34||(prevY!=null&&prevY>=o.h&&y<=o.h))){if(best===null||o.h>best)best=o.h;}}
    if(best!==null)return best;
    if(mode==='tag')return (Math.abs(x)<=13.6&&Math.abs(z)<=13.6)?0:null;
    return null;
  }
  return 0;
}
/* Randomly generated parkour tower: a small starting island, two staircases of
   floating pads winding up around it on opposite sides, and one summit that both
   reach, straight above the island.

   One staircase is generated and the other is the same one turned half a circle,
   so both routes are equally long and equally hard. The rules a pad must meet:
     * headroom: it may only hang above another pad, or above the path of a jump,
       if it is at least HEAD higher. HEAD is the jump apex plus the body plus the
       slab, so a full jump never touches anything overhead. The check covers both
       staircases;
     * reach: the gap to it is capped by reachFor(rise) - the distance the real
       JUMP/GRAV arc covers at walking speed - minus a margin. Most hops leave
       .55m of slack. About one in three is a "hard" hop with only .25m, which wants
       a run-up and a jump from the edge (sprinting restores the slack).
   Every REST_EVERY hops the pad is a wide one to catch your breath on.
   A layout that gets stuck is thrown away and the next one is rolled from the
   same seeded stream, so every client still builds the same tower. The summit is
   above the highest lava line of ANY difficulty, so it stays dry all round. The
   first player to stand on it wins (hostModes). */
export function lavaPlatforms(seed){
  var rng=mulberry32((seed>>>0)||((Math.random()*4294967295)>>>0)),best=null;
  for(var n=0;n<80;n++){
    var c=lavaLayout(rng);
    if(!best||c.done||c.pads.length>best.pads.length)best=c;
    if(c.done)break;
  }
  return best.pads;
}
/* one attempt: {pads, done: the staircases reached the summit} */
function lavaLayout(rng){
  var ISLAND=11,SUMMIT=7,REST_EVERY=7,RMIN=8.6,RMAX=12.6,MAX_HOPS=60;
  var SAFE=.55,HARD=.25,HARD_CHANCE=.35;
  /* jump apex + 1.6m body + .6m slab, and a little air */
  var HEAD=JUMP*JUMP/(2*GRAV)+1.6+.6+.1,BODY=.5;
  function between(a,b){return a+rng()*(b-a);}
  /* Horizontal distance coverable while rising dh, at walking speed, including
     the .28 landing tolerance groundAt() grants. */
  function reachFor(dh){
    var disc=JUMP*JUMP-2*GRAV*dh;
    return disc<=0?0:SPD*(JUMP+Math.sqrt(disc))/GRAV+.28;
  }
  function gapOf(a,b){return Math.hypot(b.x-a.x,b.z-a.z)-(a.w+b.w)/2;}
  function twin(o){return {x:-o.x,z:-o.z,w:o.w,d:o.d,h:o.h,c:o.c,kind:o.kind};}
  function over(o,x,z,w,room){return Math.abs(o.x-x)<(o.w+w)/2+room&&Math.abs(o.z-z)<(o.d+w)/2+room;}
  var maxRise=0;
  for(var dk in DIFFS)if(DIFFS[dk].rise>maxRise)maxRise=DIFFS[dk].rise;
  var top=LAVA_START+maxRise*MODES.lava.time+1.2+rng()*.6;
  var island={x:0,z:0,w:ISLAND,d:ISLAND,h:.5,c:PADS.base,kind:'base'};
  var summit={x:0,z:0,w:SUMMIT,d:SUMMIT,h:top,c:PADS.rest,kind:'summit'};
  var P=[island],jumps=[];
  /* does pad o hang in the way of a jump from a to b? */
  function blocks(o,a,b){
    if(o===a||o===b||o.h<=a.h+.05||o.h>=a.h+HEAD)return false;
    for(var i=0;i<=8;i++)
      if(over(o,a.x+(b.x-a.x)*i/8,a.z+(b.z-a.z)*i/8,Math.min(a.w,b.w),BODY))return true;
    return false;
  }
  function fits(c,from){
    if(Math.max(Math.abs(c.x),Math.abs(c.z))+c.w/2>LAVA_LIMIT-.5)return false;
    var i,o;
    for(i=0;i<P.length;i++){
      o=P[i];
      if(over(o,c.x,c.z,c.w,o===from?.1:BODY)&&Math.abs(c.h-o.h)<HEAD)return false;
      if(blocks(o,from,c))return false;
    }
    for(i=0;i<jumps.length;i++)if(blocks(c,jumps[i][0],jumps[i][1]))return false;
    return true;
  }
  /* add a pad and its twin on the other staircase */
  function add(c,from,from2){
    var t=twin(c);
    P.push(c,t);jumps.push([from,c],[from2,t]);
    return t;
  }
  var dir=rng()<.5?1:-1,a=rng()*Math.PI*2,r=between(9.4,11),prev=island,prev2=island,placed,t;
  for(var k=1;k<=MAX_HOPS;k++){
    var left=top-prev.h;
    /* close enough: the last hop goes inward to the summit */
    if(left<=1&&gapOf(prev,summit)<=reachFor(left)-.5){
      P.push(summit);
      return {pads:P,done:true};
    }
    /* near the top the staircase closes in on the summit */
    var closing=left<4,rest=k%REST_EVERY===0;
    placed=null;
    for(t=0;t<30&&!placed;t++){
      var w=rest?between(4.2,4.8):between(2.3,3.4);
      /* the last pads share out what is left, so the climb ends a step below */
      var rise=between(.6,.88);
      if(left-rise<.55)rise=Math.max(.05,left-between(.6,.9));
      var hard=t<12&&rng()<HARD_CHANCE;
      var gap=Math.min(hard?4.1:between(2,3.5),reachFor(rise)-(hard?HARD:SAFE));
      var aa,rr;
      if(prev===island){
        /* step off the island's square edge, whatever the heading */
        aa=a+between(-.3,.3);
        rr=(ISLAND/2+w/2+between(.9,1.9))/Math.max(Math.abs(Math.sin(aa)),Math.abs(Math.cos(aa)));
      }else{
        rr=closing?Math.max(8,r-between(.6,1.6)):clamp(r+between(-1.4,1.4),RMIN,RMAX);
        /* angle that puts the pad exactly `gap` past the last one */
        var len=(prev.w+w)/2+gap,cos=(r*r+rr*rr-len*len)/(2*r*rr);
        if(Math.abs(cos)>=1)continue;
        aa=a+dir*Math.acos(cos);
      }
      var c={x:Math.sin(aa)*rr,z:Math.cos(aa)*rr,w:w,d:w,h:prev.h+rise,c:rest?PADS.rest:rampColor((prev.h+rise)/top),kind:rest?'rest':'ramp'};
      if(fits(c,prev)){placed=c;a=aa;r=rr;}
    }
    if(!placed)break;
    var from=prev,from2=prev2;
    prev=placed;prev2=add(placed,from,from2);
  }
  /* stuck: only used if every attempt gets stuck, with the last pad as summit */
  prev.kind='summit';
  return {pads:P,done:false};
}
function buildLavaPads(plats){
  var n=plats.length;
  lavaU.uLava.value=G.lavaH;
  lavaSlabs=new THREE.InstancedMesh(GEO.rbox,padMaterial(),n);
  lavaSlabs.castShadow=true;lavaSlabs.receiveShadow=true;lavaSlabs.frustumCulled=false;
  plats.forEach(function(o,i){
    o.sub=false;o.idx=i;
    _v.set(o.x,o.h-.3,o.z);_q.identity();_s.set(o.w,.6,o.d);
    _m4.compose(_v,_q,_s);lavaSlabs.setMatrixAt(i,_m4);
    lavaSlabs.setColorAt(i,_c.copy(lin(o.c)));
    obstacles.push(o);
  });
  lavaSlabs.instanceMatrix.needsUpdate=true;lavaSlabs.instanceColor.needsUpdate=true;
  worldGroup.add(lavaSlabs);
}
export function updatePadColors(){
  if(!lavaSlabs)return;
  var dirty=false;
  obstacles.forEach(function(o){
    var sub=o.h<G.lavaH+.15; /* matches the lava kill plane in hostModes */
    if(sub===o.sub)return;
    o.sub=sub;dirty=true;
    lavaSlabs.setColorAt(o.idx,_c.copy(lin(sub?PADS.sunk:o.c)));
  });
  if(dirty)lavaSlabs.instanceColor.needsUpdate=true;
}
/* wide enough to run past the mountains, so the horizon is lava, not an edge */
function lavaFloor(y){
  var m=mesh(lavaDiscGeo,lavaMaterial(),0,y,0,560,560,1,worldGroup);
  m.rotation.x=-Math.PI/2;m.userData.own=true;return m;
}
/* ---- arena pieces ------------------------------------------------------- */
var UP=new THREE.Vector3(0,1,0);
/* flat painted marking on a floor */
function decal(geo,mat,x,z,sx,sz,rot,y){
  var m=mesh(geo,mat,x,y||.02,z,sx,sz,1,worldGroup);
  m.rotation.set(-Math.PI/2,0,rot||0);m.receiveShadow=true;return m;
}
/* matte paint that still takes light and shadow, unlike glow() */
var paints={};
function paint(hex,op){
  var k=hex+op;
  if(!paints[k])paints[k]=new THREE.MeshStandardMaterial({color:lin(hex),roughness:.9,metalness:0,transparent:op<1,opacity:op,depthWrite:false});
  return paints[k];
}
/* the rock an arena stands on, running down into the sea */
function island(z,w,d){
  mesh(cliffGeo,rockMat,0,-12.6,z,w,12.12,d,worldGroup);
}
var haloTex=null;
function halo(x,y,z,s,mat,parent){
  var m=mesh(GEO.plane,mat,x,y,z,s,s,1,parent);m.rotation.y=Math.PI;return m;
}
function haloMat(hex,op){
  if(!haloTex)haloTex=radialGlowTex('rgba(255,255,255,.9)','rgba(255,255,255,.18)');
  return new THREE.MeshBasicMaterial({map:haloTex,color:lin(hex),transparent:true,opacity:op,
    blending:THREE.AdditiveBlending,depthWrite:false,fog:false});
}
/* soft darkening where something stands on the floor and blocks the sky */
var contactMat=null;
function contact(x,z,w,d){
  if(!contactMat){
    var N=64,data=new Uint8Array(N*N*4);
    for(var i=0;i<N*N;i++){
      var u=Math.abs((i%N+.5)/N-.5)*2,v=Math.abs(((i/N|0)+.5)/N-.5)*2;
      var q=Math.hypot(Math.max(0,u-.55),Math.max(0,v-.55))/.45,f=Math.max(0,1-q);
      data[i*4+3]=150*f*f;
    }
    var t=new THREE.DataTexture(data,N,N,THREE.RGBAFormat);t.magFilter=t.minFilter=THREE.LinearFilter;t.needsUpdate=true;
    contactMat=new THREE.MeshBasicMaterial({map:t,color:lin('#1a0f1c'),transparent:true,depthWrite:false});
  }
  var m=mesh(GEO.plane,contactMat,x,.028,z,w*1.55,d*1.55,1,worldGroup);m.rotation.x=-Math.PI/2;m.renderOrder=1;
}
/* stone post with a lit cap */
function lantern(x,z,h,hex,mat){
  mesh(GEO.rbox,stone(MAP.slate,{tile:.8}),x,h/2,z,.8,h,.8,worldGroup).castShadow=true;
  mesh(GEO.rbox,mat||glow(hex),x,h+.2,z,.5,.42,.5,worldGroup);
  mesh(GEO.rbox,stone(MAP.slate,{tile:.8}),x,h+.48,z,.86,.16,.86,worldGroup);
}
var bandGeo=new THREE.RingGeometry(.455,.5,64),discRing=new THREE.RingGeometry(.40,.5,64);
var chevronGeo=(function(){
  var s=new THREE.Shape();
  [[-.5,-.5],[0,0],[.5,-.5],[.5,-.05],[0,.45],[-.5,-.05]].forEach(function(p,i){s[i?'lineTo':'moveTo'](p[0],p[1]);});
  return new THREE.ShapeGeometry(s);
})();
/* black and white finish strip, one draw call */
function checker(z,w,rows){
  var n=Math.round(w/.6),c=w/n,im=new THREE.InstancedMesh(GEO.box,new THREE.MeshStandardMaterial({roughness:.8}),n*rows);
  for(var r=0;r<rows;r++)for(var i=0;i<n;i++){
    im.setMatrixAt(r*n+i,_m4.compose(_v.set(-w/2+c*(i+.5),.012,z+c*(r+.5)),_q.identity(),_s.set(c,.02,c)));
    im.setColorAt(r*n+i,_c.copy(lin((r+i)%2?'#f2ece0':'#23262f')));
  }
  im.frustumCulled=false;im.receiveShadow=true;worldGroup.add(im);
}
/* ---- RED LIGHT ----------------------------------------------------------- */
/* Collects boxes and emits one instanced mesh per shape and material: a track
   is a few hundred pieces, far too many to draw one by one. */
function batcher(){
  var all=new Map();
  return {
    add:function(geo,mat,x,y,z,sx,sy,sz,shadow){
      var k=geo.id+'_'+mat.id+'_'+(shadow||0),b=all.get(k);
      if(!b)all.set(k,b={geo:geo,mat:mat,sh:shadow,m:[]});
      b.m.push(new THREE.Matrix4().compose(_v.set(x,y,z),_q.identity(),_s.set(sx,sy,sz)));
    },
    flush:function(){
      all.forEach(function(b){
        var im=new THREE.InstancedMesh(b.geo,b.mat,b.m.length);
        b.m.forEach(function(m,i){im.setMatrixAt(i,m);});
        im.castShadow=b.sh===2;im.receiveShadow=!!b.sh;im.frustumCulled=false;
        im.userData.shared=true; /* geometry and material outlive the arena */
        worldGroup.add(im);
      });
    }
  };
}
/* signal colours, shared by every lamp and light rail on the track */
var SIGNAL=[PAL.acid,PAL.amber,PAL.red];
var phaseMat=new THREE.MeshBasicMaterial({color:lin(PAL.acid),fog:false});
var lampMats=SIGNAL.map(function(c){return new THREE.MeshBasicMaterial({color:lin(c),fog:false});});
/* the watcher's searchlight: point at the origin, fading out along +z */
var beamGeo=(function(){
  var g=new THREE.CylinderGeometry(1,.02,1,24,10,true),p=g.attributes.position,c=[];
  g.translate(0,.5,0);g.rotateX(Math.PI/2);
  for(var i=0;i<p.count;i++){var v=Math.pow(1-p.getZ(i),1.5);c.push(v,v,v);}
  g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));return g;
})();
var pineGeo=new THREE.ConeGeometry(.5,1,7),floorNums=[];
function buildRedLight(seed){
  course=redCourse(seed);
  var b=batcher(),rng=mulberry32(((seed>>>0)||1)^0x5ed),i;
  var paving=stone(MAP.paving,{tile:1.55}),sand=stone('#d8c7ad',{tile:1.4}),wallM=stone(MAP.wall,{tile:1.3}),dark=stone('#48565f',{tile:1});
  var hues=[MAP.gold,MAP.sky,MAP.teal];
  /* join touching full-width floors, so each stretch of land is one island */
  var runs=[];
  course.floors.filter(function(o){return o.kind==='land';}).sort(function(a,c){return a.z-c.z;}).forEach(function(o){
    var z0=o.z-o.d/2,z1=o.z+o.d/2,r=runs[runs.length-1];
    if(r&&z0-r[1]<.01)r[1]=z1;else runs.push([z0,z1]);
  });
  runs.forEach(function(r){
    var z=(r[0]+r[1])/2,d=r[1]-r[0];
    b.add(cliffGeo,rockMat,0,-12.6,z,13.4,12.12,d+.5,1);
    b.add(GEO.box,paving,0,-.25,z,12.4,.5,d,1);
    /* low side walls with a light rail that shows the signal from anywhere */
    [-6.45,6.45].forEach(function(x){
      b.add(GEO.box,wallM,x,.3,z,.6,1.5,d,2);
      b.add(GEO.box,sand,x,1.11,z,.8,.14,d+.1,2);
      b.add(GEO.box,phaseMat,x*.951,.78,z,.06,.12,d-.2);
    });
    /* a gold lip wherever the ground stops at the water */
    [[r[0]+.14,r[0]>TRACK_Z0+1],[r[1]-.14,r[1]<TRACK_Z1-1]].forEach(function(e){
      if(e[1])b.add(GEO.box,glow(MAP.gold),0,.012,e[0],12,.02,.2);});
  });
  course.floors.forEach(function(o){
    obstacles.push(o);
    if(o.kind==='stone'){
      b.add(GEO.rbox,stone(BLOCK[MAP.teal],{tile:1.2,trim:MAP.teal,glow:.5}),o.x,-.25,o.z,o.w,.5,o.d,2);
      b.add(cliffGeo,rockMat,o.x,-12.6,o.z,o.w*.86,12.12,o.d*.86,1);
    }else if(o.kind==='plank'){
      for(var z=o.z-o.d/2+.29;z<o.z+o.d/2;z+=.58)b.add(GEO.rbox,stone('#a8703f',{tile:2}),o.x,-.1,z,o.w,.2,.52,2);
      [-1,1].forEach(function(s){
        b.add(GEO.box,stone('#6d4528',{tile:2}),o.x+s*(o.w/2-.12),-.28,o.z,.16,.2,o.d,1);
        [-1,1].forEach(function(e){b.add(GEO.rbox,stone('#6d4528',{tile:2}),o.x+s*(o.w/2+.08),.2,o.z+e*(o.d/2-.3),.16,1.1,.16,2);});
      });
    }
  });
  course.blocks.forEach(function(o){
    obstacles.push(o);
    var hue=hues[Math.max(0,sectionAt(o.z))%3];
    if(o.kind==='wall'){
      b.add(GEO.box,stone(BLOCK[hue],{tile:1.2,trim:hue,glow:.35}),o.x,o.h/2,o.z,o.w,o.h,o.d,2);
      b.add(GEO.box,sand,o.x,o.h+.06,o.z,o.w+.1,.14,o.d+.16,2);
    }else if(o.kind==='pillar'){
      b.add(GEO.rbox,stone(BLOCK[hue],{tile:1.1}),o.x,o.h/2,o.z,o.w*.86,o.h,o.d*.86,2);
      b.add(GEO.rbox,sand,o.x,.16,o.z,o.w,.34,o.d,2);
      b.add(GEO.rbox,sand,o.x,o.h-.08,o.z,o.w,.3,o.d,2);
    }else if(o.kind==='bar')b.add(GEO.rbox,stone('#c8503f',{tile:1.55,trim:'#f2ece0',glow:.15}),o.x,o.h/2,o.z,o.w,o.h,o.d,2);
    else b.add(GEO.box,stone(BLOCK[hue],{tile:1.55,trim:hue,glow:.4}),o.x,o.h/2,o.z,o.w,o.h,o.d,2);
  });
  /* a signal gate opens every section and marks its checkpoint */
  function gate(z){
    [-5.95,5.95].forEach(function(x){
      b.add(GEO.rbox,wallM,x,2.4,z,.7,4.8,.7,2);b.add(GEO.rbox,sand,x,.25,z,.95,.5,.95,2);
    });
    b.add(GEO.rbox,wallM,0,4.95,z,13,.55,.8,2);b.add(GEO.rbox,sand,0,5.3,z,13.4,.2,1,2);
    b.add(GEO.rbox,dark,0,4.95,z-.1,3.9,1.3,.9,2);
    lampMats.forEach(function(m,k){b.add(GEO.sphere,m,(k-1)*-1.15,4.95,z-.56,.86,.86,.3);});
  }
  course.sections.forEach(function(sec,k){
    gate(sec.z+.9);
    if(!floorNums[k])floorNums[k]=new THREE.MeshBasicMaterial({map:numberTex(k+1),transparent:true,opacity:.75,depthWrite:false});
    decal(GEO.plane,floorNums[k],0,sec.z+3.1,2.4,2.4,Math.PI,.025);
  });
  /* start and home straight */
  for(i=-1;i<=1;i++){
    decal(chevronGeo,paint('#2f6f78',i?.45:.85),i*3.6,START_Z+3,1.5,-1.5,0);
    decal(chevronGeo,paint('#2f6f78',i?.45:.85),i*3.6,GOAL_Z-4,1.5,-1.5,0);
  }
  decal(GEO.plane,paint('#f2ece0',.8),0,START_Z,11.6,.3,0);
  checker(GOAL_Z-.6,12,2);
  b.add(GEO.box,stone('#8fce3f',{tile:1.55,trim:PAL.acid,glow:.5}),0,-.235,(GOAL_Z+TRACK_Z1)/2+.4,12.3,.5,TRACK_Z1-GOAL_Z-.8,1);
  [-6.45,6.45].forEach(function(x){lantern(x,TRACK_Z0+.5,2.9,PAL.acid,phaseMat);lantern(x,GOAL_Z,3.6,PAL.acid,phaseMat);});
  /* sea stacks with pines and lamps on both sides, so the route has scenery */
  var green=[stone('#2f6b52',{tile:9}),stone('#3f8560',{tile:9})];
  for(i=0;i<22;i++){
    var s=i%2?1:-1,x=s*(13+rng()*13),z=TRACK_Z0+4+i*6.9+rng()*3,w=3.4+rng()*4.5,h=7+rng()*9,top=-13+h;
    b.add(columnGeo,rockMat,x,-13,z,w*1.15,h,w,1);
    for(var n=0;n<3;n++){
      var px=x+(rng()-.5)*w*.55,pz=z+(rng()-.5)*w*.55,ph=1.5+rng()*1.7;
      b.add(pineGeo,green[n%2],px,top+ph*.45,pz,ph*.8,ph,ph*.8,1);
      b.add(pineGeo,green[n%2],px,top+ph*.95,pz,ph*.55,ph*.8,ph*.55,1);
    }
    if(i%3===0)b.add(GEO.rbox,phaseMat,x-s*w*.3,top+.5,z-w*.2,.4,1,.4);
  }
  b.flush();
  /* the watcher: looks away on green and turns round for the red */
  var g=new THREE.Group();g.position.set(0,0,TRACK_Z1+11);g.scale.setScalar(2.6);worldGroup.add(g);
  island(TRACK_Z1+11,23,14);
  var body=stone('#7d8c93',{tile:1.6}),gold=stone(MAP.gold,{tile:3});
  statueHead=new THREE.Group();g.add(statueHead);
  function part(m,x,y,z2,sx,sy,sz,par){var p=mesh(GEO.rbox,m,x,y,z2,sx,sy,sz,par||g);p.castShadow=true;return p;}
  part(dark,0,.3,0,7,1.6,3.4);
  part(body,0,2.6,0,3.6,3.4,1.9);
  part(dark,0,3.0,-.98,2.0,1.5,.2);
  part(phaseMat,0,3.0,-1.1,.8,.8,.16).rotation.z=Math.PI/4;
  [-1,1].forEach(function(s){
    part(dark,s*2.35,3.7,0,1.5,1.3,1.7);
    part(body,s*2.45,2.2,-.05,1.05,2.2,1.2);
    part(gold,s*2.45,1.35,-.05,1.2,.3,1.35);
    part(dark,s*1.42,6.2,0,.36,1.2,1.1,statueHead);
  });
  part(body,0,5.75,0,2.7,2.5,2.2,statueHead);
  part(dark,0,5.75,-1.02,2.3,.95,.2,statueHead);
  part(gold,0,6.72,-.1,2.9,.34,2.4,statueHead);
  [-.9,0,.9].forEach(function(x){part(gold,x,7.2+(x?0:.2),-.1,.42,x?.8:1.2,.42,statueHead);});
  part(dark,0,4.95,-1.08,1.3,.16,.12,statueHead);
  [-.5,0,.5].forEach(function(y){part(dark,0,5.75+y,1.1,1.6,.16,.12,statueHead);}); /* vents on the back */
  var hm=haloMat(PAL.acid,.5);hm.color=phaseMat.color;
  [-1,1].forEach(function(s){
    mesh(GEO.rbox,phaseMat,s*.58,5.78,-1.14,.62,.46,.1,statueHead);
    halo(s*.58,5.78,-1.26,2.6,hm,statueHead).userData.own=true;
  });
  statueBeam=mesh(beamGeo,new THREE.MeshBasicMaterial({color:lin(PAL.red),vertexColors:true,transparent:true,opacity:0,
    blending:THREE.AdditiveBlending,depthWrite:false,fog:false,side:THREE.DoubleSide}),0,15,TRACK_Z1+7.8,6,6,155,worldGroup);
  statueBeam.userData.own=true;statueBeam.rotation.order='YXZ';
  statuePhase(G.ph);statueHead.rotation.y=G.ph===0?Math.PI:0;
}
/* per frame: turn the head and sweep the searchlight */
export function trackFx(dt){
  if(!statueHead)return;
  var want=G.ph===0&&G.phase!=='countdown'?Math.PI:0,d=want-statueHead.rotation.y,step=dt*Math.PI/.5;
  statueHead.rotation.y+=clamp(d,-step,step);
  statueBeam.material.opacity=lerp(statueBeam.material.opacity,G.ph===2?.2:0,clamp(dt*9,0,1));
  statueBeam.visible=statueBeam.material.opacity>.004;
  statueBeam.rotation.set(.1,Math.PI+Math.sin(uTime.value*1.5)*.05,0);
}
function buildTag(){
  island(0,29,29);
  mesh(GEO.box,stone(MAP.paving,{tile:1.75}),0,-.25,0,28,.5,28,worldGroup).receiveShadow=true;
  /* centre court */
  decal(GEO.circle,paint('#234f57',.75),0,0,7,7,0,.012);
  decal(discRing,paint(MAP.gold,.95),0,0,7.4,7.4,0,.02);
  decal(bandGeo,paint('#f2ece0',.7),0,0,4.4,4.4,0,.02);
  decal(bandGeo,paint('#2f6f78',.6),0,0,18,18,0,.016);
  for(var k=0;k<4;k++){
    var a=k*Math.PI/2;
    decal(chevronGeo,paint(MAP.gold,.9),Math.sin(a)*1.35,Math.cos(a)*1.35,1.1,1.1,a+Math.PI,.022);
  }
  [[-7,-5,2.4,2.4,1.6,MAP.gold],[7,-6,2.4,2.4,1.6,MAP.sky],[-6,7,2.4,2.4,1.6,MAP.sky],
    [6,6,2.4,2.4,1.6,MAP.gold],[0,-9,3.4,1.6,1.2,MAP.teal],[0,9,3.4,1.6,1.2,MAP.teal]].forEach(function(o){
    var m=mesh(GEO.rbox,stone(BLOCK[o[5]],{tile:1.2,trim:o[5],glow:.45}),o[0],o[4]/2,o[1],o[2],o[4],o[3],worldGroup);
    m.castShadow=true;m.receiveShadow=true;obstacles.push({x:o[0],z:o[1],w:o[2],d:o[3],h:o[4]});
    contact(o[0],o[1],o[2],o[3]);
  });
  [[0,-14,28.6,.6],[0,14,28.6,.6],[-14,0,.6,28.6],[14,0,.6,28.6]].forEach(function(w){
    var m=mesh(GEO.box,stone(MAP.wall,{tile:1.6}),w[0],.8,w[1],w[2],1.6,w[3],worldGroup);
    m.castShadow=true;m.receiveShadow=true;
    mesh(GEO.box,stone('#d8c7ad',{tile:1.6}),w[0],1.66,w[1],w[2]+.2,.16,w[3]+.2,worldGroup);
  });
  [-14,14].forEach(function(x){[-14,14].forEach(function(z){lantern(x,z,2.7,MAP.gold);});});
}
/* darker body colours behind each block's bright trim */
var BLOCK={};BLOCK[MAP.gold]='#c98a3c';BLOCK[MAP.sky]='#3f8fb0';BLOCK[MAP.teal]='#23917f';
function numberTex(n){
  var cv=document.createElement('canvas');cv.width=cv.height=128;var g=cv.getContext('2d');
  g.font='700 104px "Space Grotesk", sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.fillStyle='#fff6e4';g.fillText(n,64,70);
  var t=new THREE.CanvasTexture(cv);t.encoding=THREE.sRGBEncoding;t.anisotropy=4;return t;
}
var numMats=null;
function buildPodiumStage(){
  island(0,20,20);
  mesh(drumGeo,stone('#4c7f80',{tile:1.6}),0,-.3,0,19.4,.6,19.4,worldGroup).receiveShadow=true;
  mesh(drumGeo,stone('#d8c7ad',{tile:1.6}),0,-.42,0,20.2,.5,20.2,worldGroup).receiveShadow=true;
  decal(discRing,paint(MAP.gold,.9),0,0,17.6,17.6,0,.02).scale.set(17.6,17.6,1);
  decal(GEO.circle,paint('#234f57',.6),0,0,13.6,13.6,0,.012);
  if(!numMats)numMats=[1,2,3].map(function(n){return new THREE.MeshBasicMaterial({map:numberTex(n),transparent:true,depthWrite:false});});
  [[-3.2,1.5,MAP.sky,2],[0,2.3,MAP.gold,1],[3.2,1.0,MAP.teal,3]].forEach(function(b){
    var m=mesh(GEO.rbox,stone(BLOCK[b[2]],{tile:3,trim:b[2],glow:.5}),b[0],b[1]/2,0,2.6,b[1],2.6,worldGroup);
    contact(b[0],0,2.6,2.6);
    m.castShadow=true;m.receiveShadow=true;
    [-1,1].forEach(function(s){
      var p=mesh(GEO.plane,numMats[b[3]-1],b[0],b[1]/2,s*1.312,.86,.86,1,worldGroup);if(s<0)p.rotation.y=Math.PI;
    });
    var sh=mesh(shaftGeo,new THREE.MeshBasicMaterial({color:lin(b[2]),vertexColors:true,transparent:true,opacity:.11,
      blending:THREE.AdditiveBlending,depthWrite:false,fog:false,side:THREE.DoubleSide}),b[0],b[1]+4.5,0,2.2,9,2.2,worldGroup);
    sh.userData.own=true;
  });
  /* no lanterns on the camera's side: they would pass in front of the winners */
  for(var i=0;i<10;i++){var a=(i+.5)/10*Math.PI*2;if(Math.cos(a)<-.5)continue;lantern(Math.sin(a)*9.1,Math.cos(a)*9.1,.9,i%2?MAP.gold:MAP.coral);}
}
export function buildArena(mode,seed){
  destroyWorld();
  var i,j,m;
  if(mode==='tile'){
    tileMesh=new THREE.InstancedMesh(GEO.rbox.clone(),crackMaterial(),NT);
    tileMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    tileWear=new THREE.InstancedBufferAttribute(new Float32Array(NT),1);tileMesh.geometry.setAttribute('aWear',tileWear);
    tileMesh.receiveShadow=true;tileMesh.frustumCulled=false;tileBase=[];
    for(i=0;i<GRID;i++)for(j=0;j<GRID;j++){
      var k=i*GRID+j,p=tileXZ(i,j);
      tileBase.push(lin((i+j)%2?MAP.ash:MAP.basalt));
      _v.set(p[0],-.25,p[1]);_q.identity();_s.set(TILE*.96,.5,TILE*.96);
      _m4.compose(_v,_q,_s);tileMesh.setMatrixAt(k,_m4);tileMesh.setColorAt(k,tileBase[k]);
    }
    tileMesh.instanceMatrix.needsUpdate=true;tileMesh.instanceColor.needsUpdate=true;
    worldGroup.add(tileMesh);
    lavaFloor(-7);
    /* basalt columns standing in the lava around the arena */
    var cols=new THREE.InstancedMesh(columnGeo,rockMat,34);
    for(i=0;i<34;i++){
      var ca=i/34*Math.PI*2+rnd(-.08,.08),cd=GRID*TILE*.71+rnd(5,28),cw=rnd(2,4.6);
      _v.set(Math.sin(ca)*cd,-8,Math.cos(ca)*cd);_q.setFromAxisAngle(UP,rnd(0,6));_s.set(cw,rnd(2.5,5)+cd*.09,cw);
      cols.setMatrixAt(i,_m4.compose(_v,_q,_s));
    }
    cols.frustumCulled=false;worldGroup.add(cols);
  }else if(mode==='freeze'){
    buildRedLight(seed);
  }else if(mode==='tag'){
    buildTag();
  }else if(mode==='lava'){
    var plats=lavaPlatforms(seed);
    buildLavaPads(plats);
    /* beacon the actual summit — not whatever happens to be last in the array */
    var summit=plats.filter(function(o){return o.kind==='summit';})[0]||plats[plats.length-1];
    beacon=mesh(shaftGeo,new THREE.MeshBasicMaterial({color:lin(PADS.rest),vertexColors:true,transparent:true,opacity:.3,
      blending:THREE.AdditiveBlending,depthWrite:false,fog:false,side:THREE.DoubleSide}),
      summit.x,summit.h+8,summit.z,summit.w*.3,16,summit.w*.3,worldGroup);
    beacon.userData.own=true;
    beaconRing=mesh(ringGeo,new THREE.MeshBasicMaterial({color:lin(PADS.rest),transparent:true,opacity:.35,
      blending:THREE.AdditiveBlending,depthWrite:false,fog:false}),
      summit.x,summit.h+.03,summit.z,summit.w*.55,summit.w*.55,1,worldGroup);
    beaconRing.rotation.x=-Math.PI/2;beaconRing.userData.own=true;
    lavaPlane=lavaFloor(G.lavaH);
    for(var q=0;q<20;q++){
      var a3=q/20*Math.PI*2;
      mesh(GEO.rbox,stone(MAP.basalt,{tile:.9}),Math.sin(a3)*28,-1,Math.cos(a3)*28,.9,7,.9,worldGroup);
      mesh(GEO.rbox,glow(MAP.coral,.5),Math.sin(a3)*28,2.6,Math.cos(a3)*28,1.5,.14,1.5,worldGroup);
    }
    updatePadColors();
  }else if(mode==='podium'){
    buildPodiumStage();
  }else if(mode==='race'){
    loadRace(seed).forEach(function(o){obstacles.push(o);});
    buildRace(worldGroup,batcher());
  }else if(mode==='royale')buildRoyale(seed,worldGroup,batcher());
  /* the lava field replaces the sea in the two volcano modes */
  sea.visible=mode!=='lava'&&mode!=='tile';
  sea.position.y=mode==='royale'?SEA:-12;
  setLighting(mode);
}
var HOT=lin(PAL.red);
export function setTileVisual(k,alive,warnT){
  if(!tileMesh)return;
  var i=(k/GRID)|0,j=k%GRID,p=tileXZ(i,j);
  if(!alive){_v.set(p[0],-40,p[1]);_s.set(0,0,0);_q.identity();}
  else{
    /* a touched tile cracks at once, then glows up to full red until it falls */
    var prog=warnT!=null?clamp(1-warnT/TILE_FALL,0,1):0,t=warnT!=null?.35+.65*prog:0;
    _v.set(p[0]+rnd(-.05,.05)*prog,-.25,p[1]+rnd(-.05,.05)*prog);_q.identity();_s.set(TILE*.96,.5,TILE*.96);
    tileWear.array[k]=t;tileWear.needsUpdate=true;
    _c.copy(tileBase[k]).lerp(HOT,t*.85);tileMesh.setColorAt(k,_c);
    if(tileMesh.instanceColor)tileMesh.instanceColor.needsUpdate=true;
  }
  _m4.compose(_v,_q,_s);tileMesh.setMatrixAt(k,_m4);tileMesh.instanceMatrix.needsUpdate=true;
}
/* light the fuse of tile k: tileFx() counts G.tileW[k] down and drops it at 0 */
export function crumble(k){
  if(G.tiles[k]&&!(k in G.tileW))G.tileW[k]=TILE_FALL;
}
var dropAt=0;
function dropTile(k){
  G.tiles[k]=false;delete G.tileW[k];
  var p=tileXZ((k/GRID)|0,k%GRID);
  burst(p[0],.3,p[1],7,MAP.gold,2.5,3);setTileVisual(k,false,0);
  /* many tiles can drop at once in sudden death: don't stack the sound */
  if(now()-dropAt>.07){dropAt=now();A.sfx('crumble');}
}
export function tileFx(dt){
  if(!tileMesh)return;
  for(var key in G.tileW){
    var k=+key;
    G.tileW[k]-=dt;
    if(G.tileW[k]<=0)dropTile(k);else setTileVisual(k,true,G.tileW[k]);
  }
}
export function statuePhase(ph){
  phaseMat.color.copy(lin(SIGNAL[ph]));
  lampMats.forEach(function(m,k){m.color.copy(lin(SIGNAL[k])).multiplyScalar(k===ph?1.25:.07);});
}
