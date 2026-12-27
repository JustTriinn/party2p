/* party2p — world module (split from the original single-file build) */
import {PAL,GRID,TILE,NT} from './constants.js';
import {lin,clamp,rnd,mulberry32} from './utils.js';
import {scene,key} from './renderer.js';
import {GEO,std,glow,mesh} from './assets.js';
import {burst} from './confetti.js';
import {A} from './audio.js';
import {G} from './state.js';

/* scratch objects local to this module */
var _m4=new THREE.Matrix4(),_q=new THREE.Quaternion(),_v=new THREE.Vector3(),_s=new THREE.Vector3(),_c=new THREE.Color();
let worldGroup=new THREE.Group();scene.add(worldGroup);
export let tileMesh=null,obstacles=[],lavaMeshes=[],lavaPlane=null,lavaGlow=null,beacon=null,beaconRing=null;
let tileBase=[],statueEyes=[],lavaSlabs=null,lavaCaps=null;
export function destroyWorld(){
  scene.remove(worldGroup);
  worldGroup.traverse(function(o){
    if(o.isInstancedMesh){if(o.geometry!==GEO.box)o.geometry.dispose();o.material.dispose();}
    else if(o.isMesh&&o.userData.own){if(o.material&&o.material.dispose)o.material.dispose();}
  });
  worldGroup=new THREE.Group();scene.add(worldGroup);
  tileMesh=null;tileBase=[];statueEyes=[];obstacles=[];lavaMeshes=[];lavaPlane=null;lavaGlow=null;
  lavaSlabs=null;lavaCaps=null;beacon=null;beaconRing=null;
}
export function tileXZ(i,j){return [-GRID*TILE/2+TILE*(i+.5),-GRID*TILE/2+TILE*(j+.5)];}
export function tileIJ(x,z){
  var i=Math.floor((x+GRID*TILE/2)/TILE),j=Math.floor((z+GRID*TILE/2)/TILE);
  return (i>=0&&i<GRID&&j>=0&&j<GRID)?[i,j]:null;
}
export function groundAt(mode,x,y,z,prevY){
  var i,o,best;
  if(mode==='tile'){var ij=tileIJ(x,z);return (ij&&G.tiles[ij[0]*GRID+ij[1]])?0:null;}
  if(mode==='freeze')return (Math.abs(x)<=6.2&&z>=-2&&z<=58.5)?0:null;
  if(mode==='tag'||mode==='lava'){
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
/* Randomly generated parkour tower. Every round a fresh seed produces a rising
   chain of pads whose gaps and steps are guaranteed reachable. Centre-to-centre
   step is 3m while pads are 2.6-4.5m wide, so edge-to-edge gaps stay tiny; a
   higher next pad lets the jump arc shorten them further. Hard limits keep the
   course compact: MAX_H caps total climb height, LIM caps how far any path pad
   centre may stray from the arena middle, and MAX_PADS/N caps chain length so
   the course never sprawls across the map. Everything (including the summit's
   outward offset and half-width) stays well inside LAVA_LIMIT(20), the player
   clamp box, so no pad can ever generate off-map. Per-pad rise stays
   <= .5 — well under the ~1.6m jump apex from JUMP=8.8/GRAV=24. The
   chain spirals upward like a random walk, sometimes doubling back as
   an optional shortcut, and ends on a big summit pad that always stays above the
   maximum lava height (LAVA_START + rise*modeTime) for every difficulty.
   Decorative pillars sit between the path's loops; slabs are .6 thick (top h). */
var LAVA_MAX_H=0;
export function lavaSummitH(){return LAVA_MAX_H;}
export function lavaPlatforms(seed){
  var rng=mulberry32((seed>>>0)||((Math.random()*4294967295)>>>0));
  var LIM=10,MAX_H=10; /* path pad centres within LIM of origin, path top <= MAX_H; even with the +3.2 summit offset (+4.5 half-width) every edge stays inside LAVA_LIMIT(20) */
  var P=[{x:0,z:0,w:19,d:19,h:.5,c:PAL.violet,kind:'base'}];
  var x=0,z=0,h=.5,ang=rng()*Math.PI*2,k,t;
  var N=40+((rng()*10)|0),MAX_PADS=70; /* pad count + hard instance cap: never sprawls off-map */
  var cols=[PAL.cyan,PAL.violet,PAL.blue,PAL.amber];
  for(k=0;k<N;k++){
    /* random walk heading, steered back toward the middle when it drifts out */
    var cx,cz,ch;
    for(t=0;t<8;t++){
      ang+=(rng()-.5)*1.7;
      /* steer inward whenever the walk nears the radius cap OR the climb nears
         the height cap — steering only at the boundary lets a straight run of
         retries escape past LIM entirely (the old off-the-map bug) */
      if(Math.hypot(x,z)>LIM*.6||h>MAX_H*.6){
        var toC=Math.atan2(-x,-z)-ang;
        toC=((toC+Math.PI*3)%(Math.PI*2))-Math.PI; /* normalise to (-pi,pi] */
        ang+=clamp(toC,-.6,.6);
      }
      cx=x-Math.sin(ang)*3;cz=z-Math.cos(ang)*3;
      ch=h+.35+rng()*.15; /* half-metre-ish steps, always climbing */
      if(Math.hypot(cx,cz)<=LIM&&ch<=MAX_H)break;
    }
    /* last-resort clamp: even after 8 steered retries keep the pad inside both
       limits so nothing can ever generate off the map or above MAX_H */
    var d=Math.hypot(cx,cz);
    if(d>LIM){cx*=LIM/d;cz*=LIM/d;}
    if(ch>MAX_H)ch=MAX_H;
    var w=2.6+rng()*1.9;
    if(P.length<MAX_PADS)P.push({x:cx,z:cz,w:w,d:w,h:ch,c:cols[(k%5===4)?3:k%4],kind:'ramp'});
    x=cx;z=cz;h=ch;
    /* occasional side ledge / rest balcony branching off this pad — placed at a
       distance that keeps it reachable from the path pad it hangs off */
    if(rng()<.3){
      var ba=ang+(rng()<.5?1:-1)*(1.4+rng()),bw=2.2+rng()*1.6;
      var bd=1.2+(w+bw)/2,bx=x+Math.sin(ba)*bd,bz=z+Math.cos(ba)*bd,bh=h+(rng()<.5?.5:-.25);
      if(Math.hypot(bx,bz)<=LIM&&bh<=MAX_H&&P.length<MAX_PADS){
        P.push({x:bx,z:bz,w:bw,d:bw,h:bh,c:PAL.amber,kind:'balcony'});
      }
    }
  }
  /* final stretch: a tighter hop up onto the big summit pad (steered inward) */
  for(t=0;t<8;t++){
    ang=Math.atan2(-x,-z)+(rng()-.5)*2.4;
    cx=x-Math.sin(ang)*2.6;cz=z-Math.cos(ang)*2.6;
    if(Math.hypot(cx,cz)<=LIM-2.6)break;
  }
  /* keep the last ramp inward so the summit (offset a further 3.2m outward,
     9m wide) still fits entirely inside LAVA_LIMIT(20) */
  var dr=Math.hypot(cx,cz);
  if(dr>LIM-2.6){var sc=(LIM-2.6)/Math.max(.001,dr);cx*=sc;cz*=sc;}
  var sh=Math.min(h+.5,MAX_H);
  if(P.length<MAX_PADS)P.push({x:cx,z:cz,w:2.4,d:2.4,h:sh,c:PAL.cyan,kind:'ramp'});
  x=cx;z=cz;h=sh;
  var top=Math.min(h+.6+rng()*.4,MAX_H+1);
  P.push({x:x-Math.sin(ang)*3.2,z:z-Math.cos(ang)*3.2,w:9,d:9,h:top,c:PAL.acid,kind:'summit'});
  /* decorative inner-ring pillars (never part of the climbable path) */
  for(k=0;k<18;k++){
    var ia=k*(Math.PI*2/18)+rng()*.3;
    P.push({x:Math.sin(ia)*4.2,z:Math.cos(ia)*4.2,w:2.8,d:2.8,h:1.1+k*.15+rng()*.6,c:PAL.blue,kind:'inner'});
  }
  LAVA_MAX_H=top;
  return P;
}
function buildLavaPads(plats){
  var n=plats.length;
  lavaSlabs=new THREE.InstancedMesh(GEO.box,new THREE.MeshStandardMaterial({roughness:.5,metalness:.06}),n);
  lavaSlabs.castShadow=true;lavaSlabs.receiveShadow=true;lavaSlabs.frustumCulled=false;
  lavaCaps=new THREE.InstancedMesh(GEO.box,new THREE.MeshBasicMaterial({fog:false}),n);
  lavaCaps.frustumCulled=false;
  plats.forEach(function(o,i){
    o.sub=false;o.idx=i;
    _v.set(o.x,o.h-.3,o.z);_q.identity();_s.set(o.w,.6,o.d);
    _m4.compose(_v,_q,_s);lavaSlabs.setMatrixAt(i,_m4);
    lavaSlabs.setColorAt(i,_c.copy(lin(o.c)));
    _v.set(o.x,o.h+.03,o.z);_s.set(o.w*.94,.06,o.d*.94);
    _m4.compose(_v,_q,_s);lavaCaps.setMatrixAt(i,_m4);
    lavaCaps.setColorAt(i,_c.copy(lin(o.c)).multiplyScalar(1.75));
    obstacles.push(o);
  });
  lavaSlabs.instanceMatrix.needsUpdate=true;lavaSlabs.instanceColor.needsUpdate=true;
  lavaCaps.instanceMatrix.needsUpdate=true;lavaCaps.instanceColor.needsUpdate=true;
  worldGroup.add(lavaSlabs);worldGroup.add(lavaCaps);
}
export function updatePadColors(){
  if(!lavaSlabs)return;
  var dirty=false;
  obstacles.forEach(function(o){
    var sub=o.h<G.lavaH+.15; /* matches the lava kill plane in hostModes */
    if(sub===o.sub)return;
    o.sub=sub;dirty=true;
    if(sub){
      lavaSlabs.setColorAt(o.idx,_c.copy(lin('#3a1020')));
      lavaCaps.setColorAt(o.idx,_c.copy(lin(PAL.red)).multiplyScalar(.55));
    }else{
      lavaSlabs.setColorAt(o.idx,_c.copy(lin(o.c)));
      lavaCaps.setColorAt(o.idx,_c.copy(lin(o.c)).multiplyScalar(1.75));
    }
  });
  if(dirty){lavaSlabs.instanceColor.needsUpdate=true;lavaCaps.instanceColor.needsUpdate=true;}
}
export function buildArena(mode,seed){
  destroyWorld();
  var i,j,m;
  if(mode==='tile'){
    tileMesh=new THREE.InstancedMesh(GEO.box,new THREE.MeshStandardMaterial({roughness:.55,metalness:.08}),NT);
    tileMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    tileMesh.receiveShadow=true;tileMesh.frustumCulled=false;tileBase=[];
    for(i=0;i<GRID;i++)for(j=0;j<GRID;j++){
      var k=i*GRID+j,p=tileXZ(i,j);
      tileBase.push(lin((i+j)%2?PAL.violet:PAL.panel));
      _v.set(p[0],-.25,p[1]);_q.identity();_s.set(TILE*.96,.5,TILE*.96);
      _m4.compose(_v,_q,_s);tileMesh.setMatrixAt(k,_m4);tileMesh.setColorAt(k,tileBase[k]);
    }
    tileMesh.instanceMatrix.needsUpdate=true;tileMesh.instanceColor.needsUpdate=true;
    worldGroup.add(tileMesh);
    var l1=mesh(GEO.plane,glow(PAL.magenta,.9),0,-7,0,74,74,1,worldGroup);l1.rotation.x=-Math.PI/2;lavaMeshes.push(l1);
    var l2=mesh(GEO.plane,glow(PAL.orange,.55),0,-6.7,0,42,42,1,worldGroup);l2.rotation.x=-Math.PI/2;lavaMeshes.push(l2);
  }else if(mode==='freeze'){
    mesh(GEO.box,std(PAL.surface),0,-.25,28,12.4,.5,62,worldGroup).receiveShadow=true;
    for(var z=0;z<56;z+=8){var st=mesh(GEO.plane,glow(PAL.cyan,.28),0,.02,z+2,11,.35,1,worldGroup);st.rotation.x=-Math.PI/2;}
    mesh(GEO.box,std(PAL.acid,.4),0,-.2,55.5,12.4,.5,6,worldGroup).receiveShadow=true;
    [-6.5,6.5].forEach(function(sx){mesh(GEO.box,std(PAL.violet),sx,.8,28,.6,2.1,62,worldGroup);});
    var g=new THREE.Group();g.position.set(0,0,60.5);worldGroup.add(g);
    mesh(GEO.box,std(PAL.panel),0,2.2,0,3.4,4.4,1.6,g).castShadow=true;
    mesh(GEO.sphere,std(PAL.surface),0,5.1,0,2.2,2.2,2.2,g).castShadow=true;
    mesh(GEO.box,std(PAL.violet),-2.3,2.6,0,1,2.6,1,g);
    mesh(GEO.box,std(PAL.violet),2.3,2.6,0,1,2.6,1,g);
    statueEyes=[mesh(GEO.plane,glow(PAL.acid),-.5,5.2,-1.13,.44,.44,1,g),mesh(GEO.plane,glow(PAL.acid),.5,5.2,-1.13,.44,.44,1,g)];
  }else if(mode==='tag'){
    mesh(GEO.box,std(PAL.surface),0,-.25,0,28,.5,28,worldGroup).receiveShadow=true;
    var ring=mesh(GEO.circle,glow(PAL.magenta,.22),0,.02,0,7,7,1,worldGroup);ring.rotation.x=-Math.PI/2;
    [[-7,-5,2.4,2.4,1.6,PAL.amber],[7,-6,2.4,2.4,1.6,PAL.cyan],[-6,7,2.4,2.4,1.6,PAL.cyan],
      [6,6,2.4,2.4,1.6,PAL.amber],[0,-9,3.4,1.6,1.2,PAL.violet],[0,9,3.4,1.6,1.2,PAL.violet]].forEach(function(o){
      m=mesh(GEO.box,std(o[5],.5),o[0],o[4]/2,o[1],o[2],o[4],o[3],worldGroup);
      m.castShadow=true;m.receiveShadow=true;obstacles.push({x:o[0],z:o[1],w:o[2],d:o[3],h:o[4]});
      mesh(GEO.box,glow(o[5],.5),o[0],o[4]+.03,o[1],o[2]*.9,.05,o[3]*.9,worldGroup);
    });
    [[0,-14,28.6,.6],[0,14,28.6,.6],[-14,0,.6,28.6],[14,0,.6,28.6]].forEach(function(w){
      mesh(GEO.box,std(PAL.violet),w[0],.8,w[1],w[2],1.6,w[3],worldGroup);});
  }else if(mode==='lava'){
    var plats=lavaPlatforms(seed);
    buildLavaPads(plats);
    var summit=plats[plats.length-1];
    beacon=mesh(GEO.box,new THREE.MeshBasicMaterial({color:lin(PAL.acid),transparent:true,opacity:.3,fog:false}),
      summit.x,summit.h+7,summit.z,.5,14,.5,worldGroup);
    beacon.userData.own=true;
    beaconRing=mesh(GEO.circle,new THREE.MeshBasicMaterial({color:lin(PAL.acid),transparent:true,opacity:.35,fog:false,side:THREE.DoubleSide}),
      summit.x,summit.h+.12,summit.z,7,7,1,worldGroup);
    beaconRing.rotation.x=-Math.PI/2;beaconRing.userData.own=true;
    lavaPlane=mesh(GEO.plane,new THREE.MeshBasicMaterial({color:lin(PAL.orange),transparent:true,opacity:.93,fog:false,side:THREE.DoubleSide}),0,G.lavaH,0,110,110,1,worldGroup);
    lavaPlane.rotation.x=-Math.PI/2;lavaPlane.userData.own=true;
    lavaGlow=mesh(GEO.plane,new THREE.MeshBasicMaterial({color:lin(PAL.red),transparent:true,opacity:.4,fog:false,side:THREE.DoubleSide}),0,G.lavaH+.06,0,70,70,1,worldGroup);
    lavaGlow.rotation.x=-Math.PI/2;lavaGlow.userData.own=true;
    for(var q=0;q<20;q++){
      var a3=q/20*Math.PI*2;
      mesh(GEO.box,std(PAL.panel),Math.sin(a3)*28,-1,Math.cos(a3)*28,.9,7,.9,worldGroup);
      mesh(GEO.box,glow(PAL.orange,.5),Math.sin(a3)*28,2.6,Math.cos(a3)*28,1.5,.14,1.5,worldGroup);
    }
    updatePadColors();
  }else if(mode==='podium'){
    mesh(GEO.box,std(PAL.surface),0,-.25,0,22,.5,16,worldGroup).receiveShadow=true;
    [[-3.2,1.5,PAL.cyan],[0,2.3,PAL.amber],[3.2,1.0,PAL.magenta]].forEach(function(b){
      m=mesh(GEO.box,std(b[2],.45),b[0],b[1]/2,0,2.6,b[1],2.6,worldGroup);
      m.castShadow=true;m.receiveShadow=true;
      mesh(GEO.box,glow(b[2],.6),b[0],b[1]+.03,0,2.4,.06,2.4,worldGroup);
    });
    mesh(GEO.box,std(PAL.panel),0,3,-7.5,22,7,.6,worldGroup);
  }
  key.target.position.set(0,mode==='lava'?8:0,mode==='freeze'?26:0);
  key.position.set(24,44,18+(mode==='freeze'?26:0));
}
export function setTileVisual(k,alive,warnT){
  if(!tileMesh)return;
  var i=(k/GRID)|0,j=k%GRID,p=tileXZ(i,j);
  if(!alive){_v.set(p[0],-40,p[1]);_s.set(0,0,0);_q.identity();}
  else{
    var t=clamp(1-warnT/Math.max(.01,G.td),0,1);
    _v.set(p[0]+rnd(-.05,.05)*t,-.25,p[1]+rnd(-.05,.05)*t);_q.identity();_s.set(TILE*.96,.5,TILE*.96);
    _c.copy(tileBase[k]).lerp(lin(PAL.red),t);tileMesh.setColorAt(k,_c);
    if(tileMesh.instanceColor)tileMesh.instanceColor.needsUpdate=true;
  }
  _m4.compose(_v,_q,_s);tileMesh.setMatrixAt(k,_m4);tileMesh.instanceMatrix.needsUpdate=true;
}
export function crumble(k){
  if(k>=0&&k<NT)G.tiles[k]=false;
  delete G.tileW[k];delete G.tileT[k];
  if(tileMesh){var i=(k/GRID)|0,j=k%GRID,p=tileXZ(i,j);burst(p[0],.3,p[1],7,PAL.amber,2.5,3);setTileVisual(k,false,0);}
  A.sfx('crumble');
}
export function tileFx(dt){
  if(!tileMesh)return;
  Object.keys(G.tileW).forEach(function(key){
    var k=+key;
    if(!G.tiles[k]){delete G.tileW[k];return;}
    G.tileW[k]-=dt;setTileVisual(k,true,G.tileW[k]);
    if(G.tileW[k]<=0)delete G.tileW[k];
  });
}
export function statuePhase(ph){
  var c=ph===0?PAL.acid:(ph===1?PAL.amber:PAL.red);
  statueEyes.forEach(function(e){e.material=glow(c);});
}
