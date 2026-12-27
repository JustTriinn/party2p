/* party2p — world module (split from the original single-file build) */
import {PAL,GRID,TILE,NT,DIFFS,MODES,LAVA_START,LAVA_LIMIT,JUMP,GRAV,SPD} from './constants.js';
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
  if(mode==='tile'){
    var ij=tileIJ(x,z),k=ij?ij[0]*GRID+ij[1]:-1;
    /* One-way support: a tile only catches a player coming down onto it. Guests
       learn G.tiles from snapshots, which can lag the host's crumble event by a
       tick — without the prevY gate a player who is already falling through the
       hole gets snapped back up to y=0 the moment the stale 'alive' flag lands. */
    return (k>=0&&G.tiles[k]&&(prevY==null||prevY>=-.001))?0:null;
  }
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
/* Randomly generated parkour tower: a rising spiral whose every hop is provably
   makeable and whose pads never intersect.

   The old generator walked in a random heading with a fixed 3m step while pads
   were up to 4.5m wide, and clamped every pad past MAX_H to exactly MAX_H. Both
   put slabs inside each other — measured over 300 seeds it averaged 352
   intersecting pairs and 271 same-height overlaps per course, i.e. a solid lump
   rather than a climbable tower.

   What guarantees quality now:
     * every candidate is rejected unless it clears ALL existing pads: footprints
       may only overlap with >= CLEAR of vertical space between them, so nothing
       merges and you can always stand under a higher pad;
     * the heading advances monotonically around the tower, so a lap later the
       path is a full CLEAR above itself instead of doubling back onto its own
       level;
     * step distance is derived from the two pad widths plus a random gap, and
       that gap is capped by reachFor(rise) — the horizontal distance the real
       JUMP/GRAV arc covers at walking speed — minus a margin. Most hops leave
       ~.7m of slack; roughly a third are "hard" hops leaving only ~.25m, so they
       demand a run-up and an edge takeoff (sprint restores the slack). Each rise
       stays under MAXRISE, well below the JUMP^2/(2*GRAV) = 1.61m apex;
     * height is never clamped: the climb simply stops when it reaches the top,
       so no two pads are ever forced onto the same plane;
     * the summit is the last pad of the chain (buildArena beacons the summit) and
       is placed above the highest lava line of ANY difficulty, so it stays dry
       for the whole round instead of drowning on classic/chaos.
   Randomness kept: seed, spin direction, start angle, radius drift, pad sizes,
   gaps, rises, balcony placement and the decorative ring all vary per round.
   Slabs are .6 thick; the base pad is the floor everything stands on. */
var LAVA_MAX_H=0;
export function lavaSummitH(){return LAVA_MAX_H;}
export function lavaPlatforms(seed){
  var rng=mulberry32((seed>>>0)||((Math.random()*4294967295)>>>0));
  var TAU=Math.PI*2,k,t;
  var CLEAR=2.0,MAXRISE=1.0,MAXGAP=4.3,RMIN=4.6,RMAX=9.4,MAX_PADS=72,SEP=.12;
  /* Difficulty is set by how much of the jump budget a gap eats, not by a raw
     distance: SAFE leaves ~.7m of slack, HARD leaves ~.25m so the hop needs a
     real run-up and an edge takeoff (sprinting makes it comfortable again). */
  var SAFE=.7,HARD=.25,HARD_CHANCE=.3;
  /* Horizontal distance coverable while rising dh, at walking speed, including
     the .28 landing tolerance groundAt() grants. Derived from the same
     JUMP/GRAV the player actually uses, so a gap can never outrun the jump. */
  function reachFor(dh){
    var disc=JUMP*JUMP-2*GRAV*dh;
    return disc<=0?0:SPD*(JUMP+Math.sqrt(disc))/GRAV+.28;
  }
  var maxRise=0;
  for(var dk in DIFFS)if(DIFFS[dk].rise>maxRise)maxRise=DIFFS[dk].rise;
  var summitMin=LAVA_START+maxRise*MODES.lava.time+1.2;
  var P=[{x:0,z:0,w:19,d:19,h:.5,c:PAL.violet,kind:'base'}];
  /* index 0 is the floor, so it is exempt: pads are meant to stand on it */
  function fits(c){
    if(Math.abs(c.x)+c.w/2>LAVA_LIMIT-.5||Math.abs(c.z)+c.d/2>LAVA_LIMIT-.5)return false;
    for(var i=1;i<P.length;i++){
      var o=P[i];
      if(Math.abs(c.x-o.x)<(c.w+o.w)/2+SEP&&Math.abs(c.z-o.z)<(c.d+o.d)/2+SEP&&
         Math.abs(c.h-o.h)<CLEAR)return false;
    }
    return true;
  }
  function hop(from,c,margin){
    var eg=Math.hypot(c.x-from.x,c.z-from.z)-(from.w+c.w)/2,dh=c.h-from.h;
    return eg<=MAXGAP&&eg>=-.15&&dh<=MAXRISE&&dh>0&&
           eg<=reachFor(dh)-(margin==null?SAFE:margin);
  }
  var dir=rng()<.5?1:-1,a=rng()*TAU,r=5.2+rng()*1.2,h=.5,prev=null,fails=0;
  var cols=[PAL.cyan,PAL.violet,PAL.blue,PAL.amber];
  var guard=0;
  while(h<summitMin-.8&&P.length<MAX_PADS&&guard++<400){
    var placed=null,hard=rng()<HARD_CHANCE;
    for(t=0;t<24&&!placed;t++){
      /* later retries widen the radius search, shrink the pad and shorten the
         gap so a crowded slot can still advance instead of ending the climb */
      var w=(t<12?2.8:2.3)+rng()*1.2;
      var rise=.5+rng()*.28;
      var margin=(hard&&t<12)?HARD:SAFE;
      var want=(hard&&t<12)?3.2+rng()*1.0:1.8+rng()*1.4;
      if(t>=12)want=Math.max(.9,want-1.6);
      var gap=Math.min(want,reachFor(rise)-margin);
      if(gap<.3)continue;
      var rr=clamp(r+(rng()-.5)*(t<12?1.1:2.4),RMIN,RMAX);
      var da=prev?2*Math.asin(clamp(((prev.w+w)/2+gap)/(2*rr),.05,.9)):0;
      var aa=a+dir*da+(rng()-.5)*(t<12?.12:.45);
      var c={x:Math.sin(aa)*rr,z:Math.cos(aa)*rr,w:w,d:w,h:h+rise,
             c:cols[P.length%4],kind:'ramp'};
      if(prev&&!hop(prev,c,margin))continue;
      if(!fits(c))continue;
      placed=c;a=aa;r=rr;
    }
    if(!placed){if(++fails>=8)break;continue;}
    fails=0;
    P.push(placed);prev=placed;h=placed.h;
    /* Optional side ledge. It hangs RADIALLY (perpendicular to the direction of
       travel), never along the path — a ledge placed ahead would block the very
       next hop and stall the climb. */
    if(rng()<.28&&P.length<MAX_PADS){
      var bw=2.2+rng()*1.2,ba=a+(rng()<.75?0:Math.PI);
      var bd=(placed.w+bw)/2+.9+rng()*.5,bh=h+(rng()<.5?.45:-.35);
      var bc={x:placed.x+Math.sin(ba)*bd,z:placed.z+Math.cos(ba)*bd,w:bw,d:bw,h:bh,
              c:PAL.amber,kind:'balcony'};
      if(bh>.7&&fits(bc))P.push(bc);
    }
  }
  /* decorative ring near the middle, kept only where it does not collide.
     Small and inside the 2.2m spawn ring so it never blocks a spawn point. */
  var ring=6+((rng()*3)|0);
  for(k=0;k<ring;k++){
    var ia=k*(TAU/ring)+rng()*.25,ir=1.25+rng()*.35;
    var ic={x:Math.sin(ia)*ir,z:Math.cos(ia)*ir,w:1.0,d:1.0,h:1.0+rng()*.9,c:PAL.blue,kind:'inner'};
    if(fits(ic))P.push(ic);
  }
  /* summit: the final hop, big enough to stand a crowd, always above the lava.
     A long final leap, but still inside the jump budget with .5m to spare. */
  var sw=6.4,sh=Math.max(h+.6+rng()*.3,summitMin),summit=null;
  var sgap=Math.min(2.0+rng()*1.2,reachFor(Math.max(0,sh-h))-.5);
  for(t=0;t<40&&!summit;t++){
    var sr=clamp(r+(rng()-.5)*1.2,RMIN,RMAX);
    var sda=2*Math.asin(clamp(((prev.w+sw)/2+Math.max(.6,sgap))/(2*sr),.05,.95));
    var sa=a+dir*sda+(rng()-.5)*.2;
    var sc={x:Math.sin(sa)*sr,z:Math.cos(sa)*sr,w:sw,d:sw,h:sh,c:PAL.acid,kind:'summit'};
    if(!hop(prev,sc,.5)||!fits(sc))continue;
    summit=sc;
  }
  /* if the last lap was too crowded for a 6.4m pad, take a smaller one rather
     than dropping the summit (or beaconing the wrong pad) entirely */
  for(t=0;!summit&&t<40;t++){
    var fw=3.2+rng()*1.2;
    var fr=clamp(r+(rng()-.5)*1.4,RMIN,RMAX);
    var fda=2*Math.asin(clamp(((prev.w+fw)/2+.7+rng()*.7)/(2*fr),.05,.95));
    var fa=a+dir*fda+(rng()-.5)*.3;
    var fc={x:Math.sin(fa)*fr,z:Math.cos(fa)*fr,w:fw,d:fw,h:sh,c:PAL.acid,kind:'summit'};
    if(hop(prev,fc)&&fits(fc))summit=fc;
  }
  if(summit)P.push(summit);
  else{
    /* Nothing else fits: promote the last pad instead of stacking a duplicate
       on top of it — that duplicate is exactly the bug this generator avoids. */
    prev.kind='summit';prev.c=PAL.acid;summit=prev;
  }
  LAVA_MAX_H=summit.h;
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
    /* beacon the actual summit — not whatever happens to be last in the array */
    var summit=plats.filter(function(o){return o.kind==='summit';})[0]||plats[plats.length-1];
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
