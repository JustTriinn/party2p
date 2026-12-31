/* party2p — LAST MAN STANDING map
   A whole island grown from the round's seed: hills, houses, rocks, trees, bushes
   and where the loot lies. Pure layout and geometry sums, nothing is drawn here
   (royale-look.js does that), so every client gets the same island from the same
   seed. Use only the seeded rng, never Math.random. */
import {clamp,mulberry32,nearby,rayBoxes} from './utils.js';

/* The kinds of island. starts = starting places, pistols = one lies close to each of those,
   extra = loot lying outside, scopes = scopes lying outside, on top of one in every fourth house (few: Josh wants them rare), guns = more guns further in, on top of a second one in every
   house. In order: normal, a Chaos lobby, a crowd (over 8 players), a Chaos lobby with a crowd.
   The last three have more weapons in all but none waiting at the start, so it is a scramble
   and some die without one (Josh, 2026-12-28).
   size = how much wider than the normal island, only in a Chaos lobby (Josh, 2026-12-31): the
   coast, cover and zone grow with it. gear = which of the three numbers in GEAR counts.
   Everyone builds the island from its seed alone, so the seed says which kind it is. */
const KINDS=[
  {size:1,houses:9,starts:8,pistols:true,extra:24,scopes:1,guns:0,gear:0},
  {size:1.3,houses:12,starts:8,pistols:false,extra:28,scopes:1,guns:1,gear:1},
  {size:1,houses:9,starts:15,pistols:false,extra:34,scopes:3,guns:14,gear:2},
  {size:1.3,houses:13,starts:15,pistols:false,extra:38,scopes:3,guns:7,gear:2}
];
/* gun attachments other than scopes (attach.js): how many of each lie outside on a normal
   island, in a small Chaos lobby and in a crowd. New lines go last, so that the others stay where they are */
const GEAR={
  vgrip:[2,2,3],agrip:[2,2,3],laser:[2,2,3],
  sil:[2,2,3],bigmag:[2,2,3],
  heavy:[1,1,2],knock:[1,1,2],rapid:[1,1,2],leech:[1,1,2]
};
export function islandSeed(seed,n,chaos){
  var k=(n>8?2:0)+(chaos?1:0);
  return Math.floor(seed/8)*KINDS.length+k||KINDS.length+k;
}

export const SEA=-1.2;                          /* water level in this mode */
export const CELL=1.5;
export let HALF=96,VN=129;                      /* height grid: VN x VN points, CELL metres apart; set by the island's size */
export const WADE=-1.75;                        /* ground lower than this is too deep to walk */
export let map=null;                            /* the island in play; replaced each round */

function smooth(a,b,v){var t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);}
/* soft random hills: smoothly blended random values on a wrapping 32 x 32 lattice */
function noise2(rng){
  var N=32,a=[];for(var i=0;i<N*N;i++)a.push(rng());
  return function(x,z){
    var ix=Math.floor(x),iz=Math.floor(z),tx=x-ix,tz=z-iz;
    tx=tx*tx*(3-2*tx);tz=tz*tz*(3-2*tz);
    function at(i,j){return a[((j%N+N)%N)*N+(i%N+N)%N];}
    return (at(ix,iz)*(1-tx)+at(ix+1,iz)*tx)*(1-tz)+(at(ix,iz+1)*(1-tx)+at(ix+1,iz+1)*tx)*tz;
  };
}
export function loadMap(seed){
  if(!map||map.seed!==seed){
    var big=KINDS[seed%KINDS.length].size;
    HALF=Math.ceil(64*big)*CELL;VN=HALF*2/CELL+1;
    map=makeMap(seed);
    map.near=nearby({boxes:map.boxes,cyls:map.cyls,bushes:map.bushes},3);
  }
  return map;
}
function makeMap(seed){
  var rng=mulberry32((seed>>>0)||1),noise=noise2(rng),i,j,k;
  function between(a,b){return a+rng()*(b-a);}
  var kind=KINDS[seed%KINDS.length],size=kind.size;
  function many(n){return Math.round(n*size*size);}   /* as close together as on the normal island */
  var p1=rng()*6.28,p2=rng()*6.28;
  var M={seed:seed,size:size,H:new Float32Array(VN*VN),houses:[],boxes:[],cyls:[],bushes:[],trees:[],rocks:[],crates:[],loot:[],spawns:[],final:{x:0,z:0}};
  /* the coast is not a perfect circle */
  function raw(x,z){
    var r=Math.hypot(x,z),a=Math.atan2(x,z),R=(77+5*Math.sin(2*a+p1)+3.5*Math.sin(3*a+p2))*size;
    var land=1-smooth(R-17,R+11,r);
    var hill=Math.pow(noise(x/34+9,z/34+5),1.5)*11+noise(x/13+20,z/13+3)*1.7;
    return -5+(5.4+hill)*land;
  }
  /* ---- houses: flat ground first, then walls ---- */
  var taken=[];
  function free(x,z,r){return taken.every(function(o){return Math.hypot(o.x-x,o.z-z)>o.r+r;});}
  function spot(rMin,rMax,room,test){
    rMax*=size;
    for(var t=0;t<60;t++){
      var a=rng()*Math.PI*2,r=Math.sqrt(between(rMin*rMin,rMax*rMax)),x=Math.sin(a)*r,z=Math.cos(a)*r;
      if(free(x,z,room)&&(!test||test(x,z)))return {x:x,z:z};
    }
    return null;
  }
  var SIZES=[[8,6],[10,6],[8,8],[6,6]];
  for(i=0;i<kind.houses;i++){
    var s=SIZES[i%4],turned=rng()<.5,w=turned?s[1]:s[0],d=turned?s[0]:s[1];
    var h=spot(i<2?4:12,60,12,function(x,z){
      var a=raw(x-5,z-5),b=raw(x+5,z-5),c=raw(x-5,z+5),e=raw(x+5,z+5);
      return Math.min(a,b,c,e)>.5&&Math.max(a,b,c,e)-Math.min(a,b,c,e)<2.6;
    });
    if(!h)continue;
    /* half metres put the walls through the middle of cells of the bots' path grid,
       which would miss a thin wall running between two of them */
    h.x=Math.floor(h.x)+.5;h.z=Math.floor(h.z)+.5;h.w=w;h.d=d;h.y=raw(h.x,h.z);h.turned=turned;h.hue=(rng()*3)|0;
    M.houses.push(h);taken.push({x:h.x,z:h.z,r:Math.hypot(w,d)/2+1.4});
  }
  for(j=0;j<VN;j++)for(i=0;i<VN;i++){
    var x=i*CELL-HALF,z=j*CELL-HALF,y=raw(x,z);
    M.houses.forEach(function(h){
      var e=Math.max(Math.abs(x-h.x)-h.w/2,Math.abs(z-h.z)-h.d/2);
      if(e<8)y+=(h.y-y)*(1-smooth(2.2,8,e));
    });
    M.H[j*VN+i]=y;
  }
  M.houses.forEach(function(h){buildHouse(M,h);});
  function onLand(x,z){return heightOf(M,x,z)>-.2;}
  var starts=kind.starts;
  /* a starting place for everyone round the island */
  var a0=rng()*Math.PI*2;
  for(k=0;k<starts;k++){
    for(var t=0;t<40;t++){
      var a=a0+k*Math.PI*2/starts+between(-.12,.12)*(1+t/12),r=between(50,58)*size-t*.4,sx=Math.sin(a)*r,sz=Math.cos(a)*r;
      if(t<39&&!(free(sx,sz,1.5)&&onLand(sx,sz)))continue;
      M.spawns.push([sx,sz]);taken.push({x:sx,z:sz,r:1.8});break;
    }
  }
  /* ---- cover ---- */
  function solid(o,r,h){var y=heightOf(M,o.x,o.z);M.cyls.push({x:o.x,z:o.z,r:r,y0:y-2,y1:y+h});return y;}
  for(i=0;i<many(30);i++){
    var rk=spot(5,72,2.6,onLand);if(!rk)continue;
    rk.s=between(1.5,3.4);rk.h=rk.s*between(.62,.95);rk.a=rng()*6.28;rk.y=solid(rk,rk.s*.46,rk.h*.86);
    M.rocks.push(rk);taken.push({x:rk.x,z:rk.z,r:rk.s*.6});
  }
  for(i=0;i<many(20);i++){
    var c=spot(4,62,1.6,onLand);if(!c)continue;
    c.x=Math.round(c.x);c.z=Math.round(c.z);c.y=heightOf(M,c.x,c.z);c.s=1.3;
    M.crates.push(c);M.boxes.push({x:c.x,z:c.z,w:c.s,d:c.s,y0:c.y-1.2,y1:c.y+1.15});taken.push({x:c.x,z:c.z,r:1.1});
  }
  for(i=0;i<many(46);i++){
    var bu=spot(6,70,2.4,onLand);if(!bu)continue;
    bu.r=between(1.7,2.5);bu.y=heightOf(M,bu.x,bu.z);bu.k=rng();
    M.bushes.push(bu);taken.push({x:bu.x,z:bu.z,r:bu.r});
  }
  for(i=0;i<many(95);i++){
    var tr=spot(8,74,1.5,onLand);if(!tr)continue;
    tr.s=between(.85,1.35);tr.k=rng();tr.a=rng()*6.28;tr.y=solid(tr,.3*tr.s,5);
    M.trees.push(tr);taken.push({x:tr.x,z:tr.z,r:.9});
  }
  /* ---- loot ---- */
  function loot(t,x,z){M.loot.push({t:t,x:x,z:z,y:heightOf(M,x,z)});}
  if(kind.pistols)M.spawns.forEach(function(s){ /* a short run inland */
    var a=Math.atan2(-s[0],-s[1])+between(-.7,.7),l=between(6,11),x=s[0]+Math.sin(a)*l,z=s[1]+Math.cos(a)*l;
    for(var t=0;t<30&&insideSolid(M,x,z,.6);t++){x+=between(-1.2,1.2);z+=between(-1.2,1.2);}
    loot('pistol',x,z);
  });
  var GOOD=['rifle','shotgun','battle','sniper','smg','rifle','sniper','smg','battle'];
  M.houses.forEach(function(h,n){
    /* the doors are on the long axis; keep the way through clear */
    var u=h.turned?0:h.w/2-1.5,v=h.turned?h.d/2-1.5:0;
    loot(GOOD[n%GOOD.length],h.x+u,h.z+v);
    loot(n%3===2?'ammo':'med',h.x-u,h.z-v);
  });
  var EXTRA=['med','ammo','shotgun','med','ammo','rifle','med','pistol','ammo','med'];
  for(i=0;i<kind.extra;i++){
    var o=spot(4,66,.9,onLand);if(!o)continue;
    loot(EXTRA[i%EXTRA.length],o.x,o.z);taken.push({x:o.x,z:o.z,r:1.5});
  }
  if(kind.guns){
    M.houses.forEach(function(h,n){
      if(n>8)return;                      /* the extra houses of a big island hold one gun */
      var u=h.turned?1.6:h.w/2-1.5,v=h.turned?h.d/2-1.5:1.6;
      loot(GOOD[n+1]||'sniper',h.x+u,h.z+v);
    });
    var MORE=['rifle','shotgun','sniper','smg','battle','pistol'];
    for(i=0;i<kind.guns;i++){
      var e=spot(4,36,.9,onLand);if(!e)continue;
      loot(MORE[i%MORE.length],e.x,e.z);taken.push({x:e.x,z:e.z,r:1.5});
    }
  }
  /* where the zone ends: open ground, not too far out */
  M.final=spot(0,34,2.5,onLand)||{x:0,z:0};
  /* scopes, last so that the rest of the island stays as it was */
  var SC=['x3','dot','x6','dot','x3'];
  M.houses.forEach(function(h,n){if(n%4===0)loot(SC[(n/4)%SC.length],h.x,h.z);});
  for(i=0;i<kind.scopes;i++){
    var q=spot(4,60,.9,onLand);if(!q)continue;
    loot(SC[(i+3)%SC.length],q.x,q.z);taken.push({x:q.x,z:q.z,r:1.5});
  }
  for(var key in GEAR)for(i=0;i<GEAR[key][kind.gear];i++){
    var ge=spot(4,60,.9,onLand);if(!ge)continue;
    loot(key,ge.x,ge.z);taken.push({x:ge.x,z:ge.z,r:1.5});
  }
  return M;
}
/* Walls are boxes. Doors sit in the middle of the two walls that face each other
   across the short side, windows in the other two. */
export const WALL=.24,ROOM_H=2.95;
function buildHouse(M,h){
  var y=h.y,parts=h.parts=[];
  function wall(cx,cz,len,alongX,kind){
    var gap=kind==='door'?1:.9;          /* half the opening */
    function put(off,l,y0,y1){
      var b={x:cx+(alongX?off:0),z:cz+(alongX?0:off),w:alongX?l:WALL,d:alongX?WALL:l,y0:y+y0,y1:y+y1};
      M.boxes.push(b);parts.push(b);
    }
    var side=(len+(alongX?WALL:-WALL))/2-gap;
    put(-(gap+side/2),side,-1.2,ROOM_H);put(gap+side/2,side,-1.2,ROOM_H);
    if(kind==='door')put(0,gap*2,2.25,ROOM_H);
    else{put(0,gap*2,-1.2,1.05);put(0,gap*2,2.1,ROOM_H);}
  }
  var doorsX=!h.turned;                   /* doors in the walls that run along x */
  wall(h.x,h.z-h.d/2,h.w,true,doorsX?'door':'win');wall(h.x,h.z+h.d/2,h.w,true,doorsX?'door':'win');
  wall(h.x-h.w/2,h.z,h.d,false,doorsX?'win':'door');wall(h.x+h.w/2,h.z,h.d,false,doorsX?'win':'door');
  M.boxes.push({x:h.x,z:h.z,w:h.w+.8,d:h.d+.8,y0:y+ROOM_H,y1:y+ROOM_H+.4,roof:true});
}
/* ground height, exactly on the triangles that are drawn */
function heightOf(M,x,z){
  var fx=clamp((x+HALF)/CELL,0,VN-1.001),fz=clamp((z+HALF)/CELL,0,VN-1.001),i=fx|0,j=fz|0,tx=fx-i,tz=fz-j,H=M.H,k=j*VN+i;
  var b=H[k+1],c=H[k+VN];
  if(tx+tz<=1){var a=H[k];return a+(b-a)*tx+(c-a)*tz;}
  var d=H[k+VN+1];return d+(c-d)*(1-tx)+(b-d)*(1-tz);
}
export function heightAt(x,z){return map?heightOf(map,x,z):0;}
/* is a body of radius r at (x,z) in something it cannot walk through? */
function insideSolid(M,x,z,r){
  var i,o,y=heightOf(M,x,z);
  if(M.near)M=M.near(x,z);            /* not while the island is still being made */
  for(i=0;i<M.boxes.length;i++){
    o=M.boxes[i];
    if(o.y0<y+1.6&&o.y1>y+.4&&Math.abs(x-o.x)<o.w/2+r&&Math.abs(z-o.z)<o.d/2+r)return true;
  }
  for(i=0;i<M.cyls.length;i++){o=M.cyls[i];if(Math.hypot(x-o.x,z-o.z)<o.r+r)return true;}
  return false;
}
export function solidAt(x,z,r){return insideSolid(map,x,z,r);}
/* the bush that covers this spot, or null */
export function bushAt(x,z){
  if(!map)return null;
  for(var i=0,l=map.near(x,z).bushes;i<l.length;i++){
    var b=l[i];if(Math.hypot(x-b.x,z-b.z)<b.r*.82)return b;
  }
  return null;
}
export function houseAt(x,z){
  if(map)for(var i=0;i<map.houses.length;i++){
    var h=map.houses[i];if(Math.abs(x-h.x)<h.w/2&&Math.abs(z-h.z)<h.d/2)return h;
  }
  return null;
}
/* surface under someone whose feet are at y: the ground or the top of a crate or rock */
export function surfaceAt(x,y,z,prevY){
  if(!map)return 0;
  var best=heightAt(x,z),i,o,from=Math.max(y,prevY==null?y:prevY)+.36,m=map.near(x,z);
  for(i=0;i<m.boxes.length;i++){
    o=m.boxes[i];
    if(o.y1>best&&o.y1<=from&&Math.abs(x-o.x)<o.w/2+.22&&Math.abs(z-o.z)<o.d/2+.22)best=o.y1;
  }
  for(i=0;i<m.cyls.length;i++){
    o=m.cyls[i];
    if(o.y1>best&&o.y1<=from&&Math.hypot(x-o.x,z-o.z)<o.r+.2)best=o.y1;
  }
  return best;
}
/* push a body out of everything solid it overlaps */
export function pushOut(p){
  var R=.32,i,o,dx,dz,m=map.near(p.x,p.z);
  for(i=0;i<m.boxes.length;i++){
    o=m.boxes[i];dx=p.x-o.x;dz=p.z-o.z;
    var hw=o.w/2+R,hd=o.d/2+R;
    if(p.y>=o.y1-.36||p.y+1.65<=o.y0||Math.abs(dx)>=hw||Math.abs(dz)>=hd)continue;
    if(p.y<o.y0-.9){p.y=o.y0-1.65;if(p.vy>0)p.vy=0;continue;}   /* overhead: bump the head */
    if(hw-Math.abs(dx)<hd-Math.abs(dz))p.x=o.x+(dx>=0?hw:-hw);
    else p.z=o.z+(dz>=0?hd:-hd);
  }
  for(i=0;i<m.cyls.length;i++){
    o=m.cyls[i];
    if(p.y>=o.y1-.36||p.y+1.65<=o.y0)continue;
    dx=p.x-o.x;dz=p.z-o.z;var l=Math.hypot(dx,dz),far=o.r+R;
    if(l<far){if(l<.001){dx=1;l=1;}p.x=o.x+dx/l*far;p.z=o.z+dz/l*far;}
  }
}
/* how far a ray gets, at most `max`, before it meets the ground or something solid */
export function rayWorld(ox,oy,oz,dx,dy,dz,max){
  if(!map)return max;
  var best=rayBoxes(map.boxes,ox,oy,oz,dx,dy,dz,max),i,o,a,b;
  var flat=dx*dx+dz*dz;
  if(flat>1e-9)for(i=0;i<map.cyls.length;i++){
    o=map.cyls[i];
    var ex=o.x-ox,ez=o.z-oz,m=(ex*dx+ez*dz)/flat,q=o.r*o.r-(ex*ex+ez*ez-m*m*flat);
    if(q<=0)continue;
    a=m-Math.sqrt(q/flat);if(a<0||a>=best)continue;
    b=oy+dy*a;if(b>o.y0&&b<o.y1)best=a;
  }
  for(a=.5,b=0;b<best;a=Math.min(a+1,best)){
    if(oy+dy*a<heightAt(ox+dx*a,oz+dz*a)){
      for(i=0;i<6;i++){var c=(a+b)/2;if(oy+dy*c<heightAt(ox+dx*c,oz+dz*c))a=c;else b=c;}
      return a;
    }
    if(a>=best)break;
    b=a;
  }
  return best;
}
/* nothing solid between two points (bushes do not count) */
export function clearLine(ax,ay,az,bx,by,bz){
  var dx=bx-ax,dy=by-ay,dz=bz-az,l=Math.hypot(dx,dy,dz);
  return l<.01||rayWorld(ax,ay,az,dx/l,dy/l,dz/l,l)>=l-.02;
}
/* ---- the zone ------------------------------------------------------------
   One circle that never stops closing in on map.final. It is a plain function of
   the zone clock (G.zt, seconds), so only the clock has to be sent. On a bigger island it
   starts wider and closes faster, so a round takes just as long. */
const ZONE=[[0,92],[6,85],[46,32],[70,11],[88,0]];
export function zoneAt(t){
  var r=0,i;
  for(i=1;i<ZONE.length;i++)if(t<ZONE[i][0]){
    r=ZONE[i-1][1]+(ZONE[i][1]-ZONE[i-1][1])*Math.max(0,t-ZONE[i-1][0])/(ZONE[i][0]-ZONE[i-1][0]);break;
  }
  var k=1-r/ZONE[0][1],f=map?map.final:{x:0,z:0};
  return {x:f.x*k,z:f.z*k,r:r*(map?map.size:1)};
}
/* health lost per second outside it */
export function zoneBite(t){return t<ZONE[2][0]?5:t<ZONE[3][0]?9:14;}
