/* party2p — world module (split from the original single-file build) */
import {PAL,GRID,TILE,NT} from './constants.js';
import {lin,clamp,rnd} from './utils.js';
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
/* guaranteed-connected spiral "stairs": consecutive steps rise by DH=.5 (well under
   the ~1.6m jump apex from JUMP=8.8/GRAV=24) and their footprints overlap, so every
   step is reachable from the previous one. Slabs are .6 thick (top h, bottom h-.6):
   - ramp starts at h=1.1 so its bottom sits flush on the .5-topped base slab;
   - step pitch DA=.30 keeps centre spacing (~3m) inside the pad width (4.2), giving
     a continuous stair with a visible riser at each overlap band;
   - inner ring decorates the column core without touching the stair footprint;
   - balconies/ledges are raised +.6 and pushed to clear radial ground so they never
     interpenetrate the main stair slabs;
   - the summit clears the last step and stays above max lava height for every
     difficulty (LAVA_START + rise*modeTime). */
export function lavaPlatforms(){
  var P=[],k,a;
  P.push({x:0,z:0,w:19,d:19,h:.5,c:PAL.violet,kind:'base'});
  var R=10,TILE_R=4.2,DA=.30,DH=.5,H0=1.1,N=76; /* ~3.6 turns, ~39m of climb */
  for(k=0;k<N;k++){
    a=k*DA;
    P.push({x:Math.sin(a)*R,z:Math.cos(a)*R,w:TILE_R,d:TILE_R,h:H0+k*DH,c:(k%6===5)?PAL.amber:PAL.cyan,kind:'ramp'});
  }
  for(k=0;k<18;k++){
    a=k*(Math.PI*2/18);
    P.push({x:Math.sin(a)*4.2,z:Math.cos(a)*4.2,w:2.8,d:2.8,h:1.1+k*.15,c:PAL.blue,kind:'inner'});
  }
  for(k=5;k<N-1;k+=6){
    a=k*DA;
    P.push({x:Math.sin(a)*(R+5.3),z:Math.cos(a)*(R+5.3),w:4.8,d:4.8,h:H0+k*DH+.6,c:PAL.amber,kind:'balcony'});
  }
  for(k=2;k<N-2;k+=8){
    a=k*DA;
    P.push({x:Math.sin(a)*(R-5.2),z:Math.cos(a)*(R-5.2),w:3.4,d:3.4,h:H0+k*DH+.6,c:PAL.violet,kind:'ledge'});
  }
  a=N*DA;
  P.push({x:Math.sin(a)*R,z:Math.cos(a)*R,w:9,d:9,h:H0+N*DH+.5,c:PAL.acid,kind:'summit'});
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
export function buildArena(mode){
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
    var plats=lavaPlatforms();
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
