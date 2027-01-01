/* party2p — LAST MAN STANDING rules
   Guns, ammo, healing, loot and the zone. Every player in the round has a kit,
   p.r. The host owns health, the loot on the ground and everyone's kit; a guest
   keeps its own copy of its kit going so that shooting feels instant, and the host
   corrects it (event 'inv') whenever loot changes hands.
   Hits are judged on the shooter's own screen, like movement is: what you aimed at
   is what you hit, whatever the connection. */
import {PAL,DIFFS,SPD} from './constants.js';
import {clamp,lerp,rnd,turnTo,isTouch} from './utils.js';
import {S,G,CAM,players,me,ME,aliveList,IN,touch,inRound,LOW,standUp} from './state.js';
import {NET,netSend,netEvent} from './net.js';
import {eliminate} from './match.js';
import {typing} from './sim.js';
import {toast} from './ui.js';
import {burst} from './confetti.js';
import {A} from './audio.js';
import {soundAt,soundBy} from './ears.js';
import {map,loadMap,heightAt,surfaceAt,pushOut,bushAt,rayWorld,clearLine,zoneAt,zoneBite,WADE} from './royale-map.js';
import {tracer,showItems,punchSwing,stockSwing} from './royale-look.js';
import {flashHurt,flashHit,showDamage} from './royale-hud.js';
import {botsHelp,botHurt,botPunch,botsHear,prepareBots} from './royale-bots.js';
import {aimFrom} from './view.js';
import {giftGun,beanSize,bigTargets} from './twist.js';
import {mates} from './teams.js';
import {addDamage} from './stats.js';
import {spot} from './guard.js';
import {ATTACH,AKEYS,silenced,known,fits,onGun,times,fitFound,putOn,oneEach,cleanAt,maskOf,maskAt,powerOf} from './attach.js';

/* dmg per bullet (pel bullets a shot), rate = seconds between shots.
   Damage by distance, see power(): `close` times dmg within pb metres, back to plain
   dmg at pe, then from near to far it drops to `fall` of it.
   Spread in degrees, see spreadOf(): spr/aim = from the hip and aimed, standing still;
   mv/mva = added to those at walking pace; heat = added per shot, wears off.
   kick = how many degrees a shot throws the view up; push = m/s that each pellet knocks
   whoever it hits back with (they slide about push/6 metres, see bump.js), which also
   throws off their aim, see aimPunch(); zoom = field of view */
export const GUNS={
  pistol: {name:'PISTOL', dmg:19,head:1.6,rate:.24,mag:12,res:24,rel:1.2,spr:1.0,aim:.35,mv:1.5,mva:.9,heat:.35,pel:1,close:1.15,pb:4,pe:9,near:14,far:42,fall:.4,zoom:58,kick:1.5,auto:false},
  shotgun:{name:'SHOTGUN',dmg:8, head:1.3,rate:.85,mag:5, res:10,rel:2.0,spr:4.2,aim:3.0,mv:1.4,mva:1.0,heat:0,  pel:8,close:1.1, pb:3,pe:7,near:7, far:20,fall:.15,zoom:60,kick:4.6,push:4.4,auto:false},
  rifle:  {name:'RIFLE',  dmg:14,head:1.5,rate:.12,mag:30,res:60,rel:1.8,spr:1.7,aim:.5, mv:2.4,mva:1.4,heat:.22,pel:1,close:1.15,pb:5,pe:11,near:22,far:65,fall:.5,zoom:50,kick:.8,auto:true},
  sniper: {name:'SNIPER', dmg:40,head:1.875,rate:1.25,mag:4,res:8, rel:2.4,spr:3.0,aim:.03,mv:4.0,mva:2.6,heat:0, pel:1,close:2.55,pb:4,pe:8,near:45,far:110,fall:.75,zoom:20,kick:6,auto:false},
  battle: {name:'BATTLE RIFLE',dmg:24,head:1.23,rate:.3,mag:15,res:30,rel:2.2,spr:2.3,aim:.3,mv:2.8,mva:1.8,heat:.45,pel:1,close:1.1,pb:5,pe:11,near:32,far:85,fall:.6,zoom:42,kick:2.5,auto:true},
  smg:    {name:'VORTEX', dmg:5, head:1.4,rate:.055,mag:45,res:135,rel:1.7,spr:1.1,aim:.7,mv:.9,mva:.7,heat:.05,pel:1,close:1.1,pb:4,pe:9,near:12,far:40,fall:.35,zoom:56,kick:.32,auto:true}
};
export const GKEYS=Object.keys(GUNS),FIST={dmg:22,rate:.3,reach:2.3};
/* a hit with the stock of the gun in hand: three of them for a player with full health. push as in GUNS */
export const STOCK={dmg:35,rate:.9,reach:2.2,push:6};
export const KITS_MAX=3,HEAL=50,HEAL_T=2,REVEAL_T=3,RANGE=150;
const ASSIST_T=15;                          /* whoever hit them this many seconds before they went out gets an assist */
/* how far each gun can be heard by players, in metres; it fades fast, see falloff() in ears.js */
const EAR={pistol:75,shotgun:85,rifle:90,sniper:130,battle:125,smg:75},FIST_EAR=18;
/* how far a shot carries, in metres: to players (0 = as in EAR) and to bots, who may come and look; and
   how long firing from a bush gives you away, in seconds. QUIET is with a silencer */
const NOISE={ear:0,bots:45,reveal:REVEAL_T},QUIET={ear:60,bots:12,reveal:.8};
var REACH=1.35,SWAP_REACH=2.1,
    GRAB=1.1,GRAB_T=.4,LAG=2.5;             /* E counts this much further than the tip shows, and this long before you get there; LAG = metres more for a guest, whose place the host hears late */
export var items=[];                       /* loot on the ground: {i,t,x,y,z,m,s} */
var nextItem=1,nextNet=0;
var hitAt={};                               /* where my last shot met each player, for the damage numbers */

export function newKit(){
  return {hp:100,slots:[null,null],cur:0,kits:0,shotT:0,swT:0,relT:0,healT:0,reveal:0,kills:0,helps:0,hitBy:{},dealt:0,g:null,x:0,sc:{},shots:0,hurtT:9,zoneT:0,mv:0,heat:0};
}
export function heldGun(p){return p&&p.r?p.r.slots[p.r.cur]:null;}
/* ---- attachments, see attach.js ---- */
/* bullets in a full magazine of gun s */
export function magOf(s){return Math.round(GUNS[s.g].mag*times(s,'mag'));}
/* a big magazine came off: what no longer fits goes back to the reserve */
function spill(s){var x=s?s.m-magOf(s):0;if(x>0){s.m-=x;s.s+=x;}}
/* [loaded, reserve] of gun s for the ground, where it has nothing on it */
function bare(s){var x=Math.max(0,s.m-GUNS[s.g].mag);return [s.m-x,s.s+x];}
function setPart(p,v){
  if(!Array.isArray(v)||!putOn(p.r,v[0],v[1],v[2]))return;
  p.r.slots.forEach(spill);
  if(p.id===ME)A.sfx('switch');
}
/* what others see p holding */
function showHeld(p){var s=heldGun(p);p.r.g=s?s.g:null;p.r.x=maskOf(s);}
/* on every client, at the start of a round. n = players in it */
export function startRoyale(seed){
  loadMap(seed);A.loadGuns();G.zt=0;items=[];hitAt={};nextItem=1;nextNet=0;aiming=false;
  map.loot.forEach(function(l){items.push(makeItem(l.t,l.x,l.y,l.z));});
  var gift=giftGun();                       /* a twist round: everyone has this one from the start */
  players.forEach(function(p){p.r=p.spec?null:newKit();if(gift&&p.r)p.r.slots[0]={g:gift,m:GUNS[gift].mag,s:GUNS[gift].res};p.rb=null;p.hid=false;standUp(p);});touch.crouch=false;
  showItems(items);
}
function makeItem(t,x,y,z,m,s){
  var g=GUNS[t];
  return {i:nextItem++,t:t,x:x,y:y,z:z,m:m==null?(g?g.mag:0):m,s:s==null?(g?g.res:0):s};
}
/* everything a guest who joins mid-round has to know */
export function royaleState(){
  return {zt:G.zt,items:items,kits:Array.from(players.values()).filter(function(p){return p.r;}).map(function(p){return [p.id,Math.ceil(p.r.hp),p.r.g,p.r.x,p.r.kills,p.r.helps];})};
}
export function restoreRoyale(s){
  startRoyale(G.lavaSeed);
  if(!s)return;
  G.zt=+s.zt||0;items=(s.items||[]).filter(goodItem);showItems(items);
  items.forEach(function(o){nextItem=Math.max(nextItem,o.i+1);});   /* in case I become the host */
  (s.kits||[]).forEach(function(k){var p=players.get(k[0]);if(p){p.r=newKit();p.r.hp=k[1];p.r.g=k[2];p.r.x=k[3]|0;p.r.kills=k[4]|0;p.r.helps=k[5]|0;}});
}
/* ---- the host changed: nobody but the old one knew what everyone carries. Players say it
   themselves when they come back (kit in 'hello'), a bot gets a fresh gun of the kind it held ---- */
export function myKit(){
  var p=me(),r=p&&p.r;if(!r||G.mode!=='royale')return null;
  return {s:r.slots,c:r.cur,n:r.kits,x:r.sc,sh:r.shots};
}
export function takeKit(p,k){
  var r=p.r;if(!r||!k||!Array.isArray(k.s))return;
  function count(v,max){return clamp(Math.floor(+v||0),0,max);}
  r.slots=[0,1].map(function(i){
    var s=k.s[i];if(!s||!Object.prototype.hasOwnProperty.call(GUNS,s.g))return null;
    var w={g:s.g,at:cleanAt(s.at,s.g)};
    w.m=count(s.m,magOf(w));w.s=count(s.s,GUNS[s.g].res*2+GUNS[s.g].mag);return w;
  });
  r.cur=k.c?1:0;r.kits=count(k.n,KITS_MAX);r.shots=count(k.sh,1e6);oneEach(r);r.slots.forEach(spill);
  r.sc={};AKEYS.forEach(function(s){if(k.x&&k.x[s])r.sc[s]=1;});
}
export function royaleTakeOver(){
  prepareBots();
  players.forEach(function(p){
    var r=p.r;if(!r||p.id===ME||!r.g)return;
    r.slots=[{g:r.g,m:GUNS[r.g].mag,s:GUNS[r.g].res,at:cleanAt(maskAt(r.x),r.g)},null];r.cur=0;allKeys(r.slots[0]).forEach(function(k){r.sc[k]=1;});
  });
}
function allKeys(s){return AKEYS.filter(function(k){return onGun(s,ATTACH[k].kind)===k;});}
function goodItem(o){return o&&(GUNS[o.t]||known(o.t)||o.t==='ammo'||o.t==='med')&&isFinite(o.x+o.y+o.z);}
/* the part of a snapshot this mode adds */
export function royaleSnap(){
  return {zt:+G.zt.toFixed(2),k:aliveList().filter(function(p){return p.r;}).map(function(p){return [p.id,Math.ceil(p.r.hp),p.r.g?GKEYS.indexOf(p.r.g):-1,p.r.x];})};
}
export function takeSnap(s){
  G.zt=s.zt;
  s.k.forEach(function(k){
    var p=players.get(k[0]);if(!p||!p.r)return;
    p.r.hp=k[1];if(p.id!==ME){p.r.g=GKEYS[k[2]]||null;p.r.x=k[3]|0;}
  });
}

/* ---- movement: hills, walls, crates ---- */
const WADE_TINY=-1.2;                       /* WADE for TINY BEANS; bots stay out of water deeper than 1.1 */
/* stepPlayer has already moved it, from (ox,oz) */
export function royaleStep(p,dt,jump,ox,oz){
  if(!map)return;
  /* a hard knock at a low frame rate could skip over a wall: take it in short steps */
  var mx=p.x-ox,mz=p.z-oz,n=Math.max(1,Math.ceil(Math.hypot(mx,mz)/.3));
  p.x=ox;p.z=oz;
  for(var i=0;i<n;i++){p.x+=mx/n;p.z+=mz/n;pushOut(p);}
  var deep=beanSize()<1?WADE_TINY:WADE;
  if(heightAt(p.x,p.z)<deep){              /* too deep: slide along the shore */
    if(heightAt(p.x,oz)>=deep)p.z=oz;
    else if(heightAt(ox,p.z)>=deep)p.x=ox;
    else{p.x=ox;p.z=oz;}
  }
  var prevY=p.y,was=p.grounded;
  p.vy-=24*dt;p.y+=p.vy*dt;
  var g=surfaceAt(p.x,p.y,p.z,prevY);
  p.wasGround=was;p.grounded=false;
  /* walking downhill: stay on the ground instead of hopping off every bump */
  if(p.y<=g||(was&&p.vy<=0&&p.y-g<.32)){p.y=g;p.vy=0;p.grounded=true;}
  if(jump&&p.grounded){p.vy=8.8;p.grounded=false;if(p.id===ME)A.sfx('jump');}
  if(p.id===ME&&p.grounded&&!was)A.sfx('land');
}
/* using a medkit slows you down */
export function royalePace(p){return p.r&&p.r.healT>0?.5:1;}

/* ---- shooting ---- */
export function rayBean(ox,oy,oz,dx,dy,dz,q,qx,qy,qz){
  var size=beanSize(),big=bigTargets(),k=(1-.3*q.low)*size;   /* crouched: the whole target is that much lower */
  /* head: a ball; body: an upright capsule, close enough as three balls */
  var hit=big?headBall(ox,oy,oz,dx,dy,dz,q,qx,qy,qz):null;
  [[1.44,.43,true],[1.0,.36],[.68,.38],[.36,.34]].forEach(function(b){
    if(big&&b[2])return;
    var ex=qx-ox,ey=qy+b[0]*k-oy,ez=qz-oz,m=ex*dx+ey*dy+ez*dz;
    if(m<0)return;
    var d2=ex*ex+ey*ey+ez*ez-m*m,r2=b[1]*b[1]*size*size;
    if(d2>r2)return;
    var t=m-Math.sqrt(r2-d2);
    if(!hit||t<hit.t)hit={t:t,head:!!b[2]};
  });
  return hit;
}
/* BIG HEADS: a head that size leans and ducks a long way with the body, so it counts where avatars.js
   draws it (pose), flattened when crouched. Same numbers as there: hip .35, neck 1.12, the middle
   of the head .32 above that */
var BIG=1.75,_h=new THREE.Vector3(),_up=new THREE.Vector3();
function headAt(q){
  var a=q.parts;
  if(!a)return {x:0,y:(1.12+.32*BIG)*(1-.3*q.low),z:0,w:.435*BIG,h:.43*BIG*(1-.3*q.low)};
  _h.set(0,.32*BIG,0).applyEuler(a.neck.rotation);_h.y+=1.12-.35;
  _h.multiply(a.up.scale).applyEuler(a.up.rotation).add(a.up.position).applyAxisAngle(_up.set(0,1,0),q.ryaw*Math.PI/180);
  return {x:_h.x,y:_h.y,z:_h.z,w:.435*BIG*a.up.scale.x,h:.43*BIG*a.up.scale.y};
}
function headBall(ox,oy,oz,dx,dy,dz,q,qx,qy,qz){
  /* stretched until the head is a ball of 1 */
  var h=headAt(q),ex=(qx+h.x-ox)/h.w,ey=(qy+h.y-oy)/h.h,ez=(qz+h.z-oz)/h.w,ux=dx/h.w,uy=dy/h.h,uz=dz/h.w;
  var uu=ux*ux+uy*uy+uz*uz,m=(ex*ux+ey*uy+ez*uz)/uu,off=ex*ex+ey*ey+ez*ez-m*m*uu;
  return m<0||off>1?null:{t:Math.max(0,m-Math.sqrt((1-off)/uu)),head:true};
}
/* a hit on a big head is easy, so it adds only a part of what a headshot normally does */
const EASY=.3;
function headTimes(g){return bigTargets()?1+(g.head-1)*EASY:g.head;}
/* how much nearer someone's outside is than usual, for fists and the stock */
function nearer(){return bigTargets()?.3:-.25*(1-beanSize());}
export function stockReach(){return STOCK.reach+nearer();}
/* where shots leave from */
export function eyeY(p){return p.y+(1.55-LOW*p.low)*beanSize();}
/* where others stand: what this screen shows, which for the host's bots is the truth */
export function posOf(q){return q.rx==null||(!q.bot&&q.id===ME)?[q.x,q.y,q.z]:[q.rx,q.ry,q.rz];}
function spreadDir(yaw,pitch,deg){
  var a=rnd(0,6.283),r=Math.sqrt(Math.random())*deg*Math.PI/180;
  var y=yaw*Math.PI/180,p=pitch*Math.PI/180,sy=Math.sin(y),cy=Math.cos(y),sp=Math.sin(p),cp=Math.cos(p);
  var u=Math.cos(a)*r,v=Math.sin(a)*r;
  var d=[sy*cp-cy*u-sy*sp*v,sp+cp*v,cy*cp+sy*u-cy*sp*v],l=Math.hypot(d[0],d[1],d[2]);
  return [d[0]/l,d[1]/l,d[2]/l];
}
/* damage at a distance, as a share of the gun's plain damage */
export function power(g,dist){
  if(dist<g.near)return lerp(g.close,1,clamp((dist-g.pb)/(g.pe-g.pb),0,1));
  return lerp(1,g.fall,clamp((dist-g.near)/(g.far-g.near),0,1));
}
/* how far off, in degrees, p's next shot can go: worse on the move and in the air,
   worse with every quick shot, steadier crouched */
export function spreadOf(p,aimed){
  var s=heldGun(p),g=s&&GUNS[s.g],r=p.r;if(!g)return 0;
  /* what is on the gun steadies the aim; bots only wear theirs, they are tuned without */
  function t(field){return p.bot?1:times(s,field);}
  var low=p.cr===1?.6:1;
  if(aimed)return (g.aim*(g.pel===1?t('aim'):1)+g.mva*t('mva')*r.mv+r.heat*.6)*low;
  return Math.max(g.aim,(g.spr+g.mv*r.mv)*t('hip')+r.heat)*low;
}
/* seconds between shots of gun s */
function rateOf(s){return GUNS[s.g].rate*times(s,'rate');}
/* Fire what p holds. yaw/pitch = aim; aimed = looking down the sights; for bots,
   miss = extra spread in degrees. False when it could not. */
export function shoot(p,yaw,pitch,aimed,miss){
  var r=p.r;if(!r||!p.alive||r.shotT>0||r.relT>0)return false;
  var s=heldGun(p),g=s?GUNS[s.g]:null;
  if(g&&s.m<=0){startReload(p);return false;}
  /* the submachine gun fires faster than most screens draw: what a frame was late counts for the next shot */
  r.shotT=g?rateOf(s)+(g.rate<.1?Math.max(r.shotT,-.04):0):FIST.rate;r.healT=0;
  var ox=p.x,oy=eyeY(p),oz=p.z,hits={},ends=[],i;
  var spr=spreadOf(p,aimed);
  for(i=0;i<(g?g.pel:1);i++){
    var d=spreadDir(yaw,pitch,spr+(miss||0)),max=g?RANGE:FIST.reach;
    var t=rayWorld(ox,oy,oz,d[0],d[1],d[2],max),who=null,head=false;
    players.forEach(function(q){
      if(q===p||!q.alive||q.spec||!q.r||mates(p,q))return;   /* shots go through teammates */
      var c=posOf(q),h=rayBean(ox,oy,oz,d[0],d[1],d[2],q,c[0],c[1],c[2]);
      if(!g&&!h){ /* a punch does not have to be aimed well */
        var fx=c[0]-ox,fz=c[2]-oz,fl=Math.hypot(fx,fz);
        if(fl<FIST.reach-.3+nearer()&&Math.abs(c[1]-p.y)<1.4&&(fx*d[0]+fz*d[2])>fl*.75)h={t:fl,head:false};
      }
      if(h&&h.t<t){t=h.t;who=q;head=h.head;}
    });
    ends.push([+(ox+d[0]*t).toFixed(2),+(oy+d[1]*t).toFixed(2),+(oz+d[2]*t).toFixed(2),who?1:0]);
    if(who){var k=hits[who.id]||(hits[who.id]=[0,0]);k[head&&g?1:0]++;if(p.id===ME)hitAt[who.id]=ends[i];}
  }
  if(g){s.m--;r.shots++;r.heat+=g.heat;}
  var shot={id:p.id,g:s?s.g:null,o:[+ox.toFixed(2),+oy.toFixed(2),+oz.toFixed(2)],e:ends};
  if(silenced(s))shot.q=1;
  shotFx(shot);
  if(NET.role==='host')landShot(p,shot,hits);
  else netSend(NET.hostConn,{t:'ev',k:'shot',s:shot,h:hits});
  if(p.id===ME&&Object.keys(hits).length)flashHit(Object.keys(hits).some(function(id){return hits[id][1];}));
  if(g&&s.m<=0)startReload(p);
  return true;
}
/* Hit with the stock of the gun p holds: whoever is nearest in front, no need to aim well.
   Works with an empty gun and stops a reload; no shot until the swing is over. */
export function stockHit(p,yaw){
  var r=p.r,s=heldGun(p);if(!s||!p.alive||r.shotT>0||r.swT>0)return false;
  r.shotT=r.swT=STOCK.rate;r.relT=r.healT=0;
  var ox=p.x,oy=eyeY(p),oz=p.z,a=yaw*Math.PI/180,sx=Math.sin(a),sz=Math.cos(a),who=null,l=stockReach(),to=null,hits={};
  players.forEach(function(q){
    if(q===p||!q.alive||q.spec||!q.r||mates(p,q))return;
    var c=posOf(q),dx=c[0]-ox,dz=c[2]-oz,d=Math.hypot(dx,dz),y=c[1]+(1-.3*q.low)*beanSize();
    if(d>=l||Math.abs(c[1]-p.y)>1.4||dx*sx+dz*sz<d*.75)return;
    if(!clearLine(ox,oy,oz,c[0],y,c[2])){
      /* only the big head sticks out */
      if(!bigTargets())return;
      y=c[1]+headAt(q).y;if(!clearLine(ox,oy,oz,c[0],y,c[2]))return;
    }
    l=d;who=q;to=[c[0],y,c[2]];
  });
  if(!to)to=[ox+sx,oy-.3,oz+sz];
  var end=to.map(function(v){return +v.toFixed(2);});end.push(who?1:0);
  if(who){hits[who.id]=[1,0];if(p.id===ME)hitAt[who.id]=end;}
  var shot={id:p.id,g:null,b:1,o:[+ox.toFixed(2),+oy.toFixed(2),+oz.toFixed(2)],e:[end]};
  shotFx(shot);
  if(NET.role==='host')landShot(p,shot,hits);
  else netSend(NET.hostConn,{t:'ev',k:'shot',s:shot,h:hits});
  if(p.id===ME&&who)flashHit(false);
  return true;
}
/* host: tell everyone, then hand out the damage */
function landShot(p,shot,hits){
  netEvent('shot',{s:shot});
  var noise=shot.q?QUIET:NOISE;
  if(bushAt(p.x,p.z))p.r.reveal=Math.max(p.r.reveal,noise.reveal);
  if(shot.g)botsHear(p,noise.bots);
  var g=GUNS[shot.g]||null,s=g?heldGun(p):null,pow=powerOf(s),push=g?pow&&pow.push?pow.push[shot.g]:g.push||0:shot.b?STOCK.push:0;
  Object.keys(hits).forEach(function(id){
    var q=players.get(id),h=hits[id];if(!q||!q.alive||!q.r||q===p||mates(p,q))return;
    var body=clamp(h[0]|0,0,g?g.pel:1),head=clamp(h[1]|0,0,(g?g.pel:1)-body);
    var dist=Math.hypot(q.x-p.x,q.z-p.z),dmg=shot.b?STOCK.dmg:FIST.dmg;
    if(g){
      dmg=(body+head*headTimes(g))*g.dmg*power(g,dist)*times(s,'dmg');
      if(g.pel>1)dmg=Math.min(dmg,99);      /* a blast never kills from full health */
    }else if(dist>FIST.reach+2)return;
    /* bots go easier on each other, so that there is someone left to meet */
    if(p.bot)dmg*=DIFFS[S.diff].roy.dmg*(q.bot?.25:1);
    var was=q.r.hp;
    hurt(q,dmg,p,head>0,shot.g?'shot':shot.b?'stock':'punch',push*(body+head),g&&g.auto&&push>10);
    if(pow&&pow.leech&&p.alive)p.r.hp=Math.min(100,p.r.hp+pow.leech*(was-Math.max(0,q.r.hp)));
  });
}
/* sound, tracers and the giveaway: whoever fires from a bush shows for a while */
function shotFx(shot){
  var p=players.get(shot.id),g=GUNS[shot.g]||null,noise=shot.q?QUIET:NOISE;
  if(p&&p.r){p.r.fired=1;if(bushAt(p.rx,p.rz))p.r.reveal=Math.max(p.r.reveal,noise.reveal);}
  function bang(){if(shot.b)A.sfx(shot.e[0][3]?'stock':'swing');else A.gun(shot.g,shot.q);}
  if(shot.id===(players.get(G.camTarget)||me()||{}).id)bang();
  else soundAt(shot.o[0],shot.o[1],shot.o[2],g?noise.ear||EAR[shot.g]:FIST_EAR,bang,0,g&&(shot.q?'hiss':'gun'));
  if(g)tracer(p,shot);else if(shot.b)stockSwing(p);else punchSwing(p);
  shot.e.forEach(function(e,i){
    if(e[3])burst(e[0],e[1]-.2,e[2],5,PAL.red,1.6,2.4);
    else if(g&&i<4)burst(e[0],e[1]-.2,e[2],2,'#cdbfa6',1.2,2);
  });
}
/* host only. push = m/s to knock q back with, away from by; quick = from a gun that keeps firing: a hard throw is the
   same, but with a lower hop and less of a jolt, or a few in a row would leave q helpless */
export function hurt(q,dmg,by,head,cause,push,quick){
  if(G.ending>0||!q.alive||!q.r||G.phase!=='play')return;
  q.r.hp-=dmg;q.r.hurtT=0;
  if(cause!=='zone'){
    var d={id:q.id,by:by?by.id:null,a:Math.round(dmg),hp:Math.max(0,Math.ceil(q.r.hp)),hd:head?1:0};
    if(push&&by){
      var dx=q.x-by.x,dz=q.z-by.z,l=Math.hypot(dx,dz);
      if(l>.01){d.push=[+(dx/l*push).toFixed(2),+(dz/l*push).toFixed(2)];if(quick)d.quick=1;}
    }
    netEvent('hurt',d);
  }
  if(by&&q.bot)botHurt(q,by);
  if(by)botsHelp(q,by);
  if(q.r.hp>0)return;
  dropAll(q);eliminate(q,cause,by&&by.id,helpers(q,by));
}
/* who else hurt q lately; also when the zone finished it */
function helpers(q,by){
  return Object.keys(q.r.hitBy).filter(function(id){
    return players.has(id)&&id!==q.id&&!(by&&by.id===id)&&G.zt-q.r.hitBy[id]<=ASSIST_T;});
}
/* ---- loot ---- */
function dropAll(p){
  var r=p.r,out=[];
  r.slots.forEach(function(s){if(s)out.push([s.g].concat(bare(s)));});
  for(var i=0;i<r.kits;i++)out.push(['med']);
  AKEYS.forEach(function(k){if(r.sc[k])out.push([k]);});
  /* never leave nothing: an ammo box for whoever wins the fight */
  out.push(['ammo']);
  var n=out.length;
  putDown(out.map(function(o,k){
    var a=k/n*Math.PI*2,l=n>1?Math.min(1.5,.95+Math.max(0,n-7)*.07):0,x=p.x+Math.sin(a)*l,z=p.z+Math.cos(a)*l;
    if(!clearLine(p.x,p.y+.8,p.z,x,p.y+.8,z)){x=p.x;z=p.z;}
    return makeItem(o[0],+x.toFixed(2),+surfaceAt(x,p.y,z).toFixed(2),+z.toFixed(2),o[1],o[2]);
  }));
  r.slots=[null,null];r.kits=0;r.sc={};
}
/* host: someone leaves the party in the middle of a round; what they carried stays */
export function royaleLeft(p){if(G.mode==='royale'&&G.phase==='play'&&p.alive&&p.r)dropAll(p);}
function putDown(list){netEvent('drop',{l:list});}
export function tellKit(p){
  if(p.bot||p.id===ME)return;
  var r=p.r;netSend(NET.conns.get(p.id),{t:'ev',k:'inv',s:r.slots,c:r.cur,n:r.kits,x:r.sc,sh:r.shots,hp:Math.ceil(r.hp)});
}
/* what would p get out of this item just by walking over it? false for nothing */
export function wants(p,o){
  var r=p.r;
  if(o.t==='med')return r.kits<KITS_MAX;
  if(known(o.t))return !r.sc[o.t];
  if(o.t==='ammo')return r.slots.some(function(s){return s&&s.s<GUNS[s.g].res*2;});
  var same=r.slots.find(function(s){return s&&s.g===o.t;});
  return same?same.s<GUNS[o.t].res*2&&o.m+o.s>0:!r.slots[0]||!r.slots[1];
}
function takeItem(p,o){
  var r=p.r;
  if(o.t==='med')r.kits++;
  else if(known(o.t))r.sc[o.t]=1;
  else if(o.t==='ammo')r.slots.forEach(function(s){if(s)s.s=Math.max(s.s,Math.min(GUNS[s.g].res*2,s.s+Math.ceil(GUNS[s.g].res*.5)));});
  else{
    var same=r.slots.find(function(s){return s&&s.g===o.t;});
    if(same)same.s=Math.min(GUNS[o.t].res*2,same.s+o.m+o.s);
    else{
      var k=r.slots[r.cur]?r.slots[0]?1:0:r.cur;
      r.slots[k]={g:o.t,m:o.m,s:o.s};
    }
  }
  fitFound(r);
  netEvent('take',{i:o.i,id:p.id});tellKit(p);
}
/* the gun on the ground that E would swap for the one in hand; id = only that one */
export function swapFor(p,reach,id){
  var best=null,bd=reach||SWAP_REACH,r=p&&p.r;
  if(!r||!r.slots[0]||!r.slots[1])return null;
  items.forEach(function(o){
    if(!GUNS[o.t]||(id&&o.i!==id)||r.slots.some(function(s){return s.g===o.t;}))return;
    var d=Math.hypot(o.x-p.x,o.z-p.z);if(d<bd&&Math.abs(o.y-p.y)<1.5){bd=d;best=o;}
  });
  return best;
}
function swapGun(p,id){
  var o=swapFor(p,SWAP_REACH+GRAB+(p.id===ME?0:LAG),id),r=p.r;if(!o)return;
  var s=r.slots[r.cur];
  r.slots[r.cur]={g:o.t,m:o.m,s:o.s};r.relT=0;r.shotT=Math.max(.35,r.swT);fitFound(r);
  netEvent('take',{i:o.i,id:p.id});
  var b=bare(s);
  putDown([makeItem(s.g,o.x,o.y,o.z,b[0],b[1])]);tellKit(p);
}
/* ---- things a player does besides shooting ---- */
export function startReload(p){
  var r=p.r,s=heldGun(p);
  if(!s||r.relT>0||s.s<=0||s.m>=magOf(s))return;
  r.relT=GUNS[s.g].rel;r.healT=0;if(p.id===ME)A.sfx('reload');
}
function setSlot(p,k){
  var r=p.r;if(k===r.cur||!r.slots[k])return;
  r.cur=k;r.relT=0;r.shotT=Math.max(.3,r.swT);   /* another gun does not cut a swing short */
  if(p.id===ME)A.sfx('switch');
}
export function startHeal(p){
  var r=p.r;if(r.healT>0||r.kits<=0||r.hp>=100)return;
  r.healT=HEAL_T;r.relT=0;if(p.id===ME)A.sfx('reload');
}
/* act on this screen at once, and let the host do the same */
export function royaleAct(a,v){
  var p=me();if(!p||!p.r||!p.alive||p.spec||G.phase!=='play'||G.mode!=='royale')return;
  if(a==='next'){a='slot';v=1-p.r.cur;}
  if(a==='swap'){
    var o=swapFor(p,SWAP_REACH+GRAB);grabT=o?0:GRAB_T;
    if(!o)return;
    v=o.i;if(NET.role==='host')swapGun(p,v);
  }
  else doAct(p,a,v);
  if(NET.role==='guest')netSend(NET.hostConn,{t:'ev',k:'act',a:a,v:v});
}
function doAct(p,a,v){
  if(a==='reload')startReload(p);
  else if(a==='slot')setSlot(p,v?1:0);
  else if(a==='heal')startHeal(p);
  else if(a==='fit')setPart(p,v);
}
/* host: a guest did something */
export function royaleFromGuest(p,d){
  if(G.mode!=='royale'||G.phase!=='play'||!p.alive||p.spec||!p.r)return;
  if(d.k==='act'){if(d.a==='swap')swapGun(p,d.v);else doAct(p,d.a,d.v);return;}
  var sh=d.s,r=p.r;
  if(!sh||!Array.isArray(sh.e)||!sh.e.length||sh.e.length>8)return;
  /* only what a shot consists of, because everybody gets it. From where I see them, if they say
     they stood somewhere else: positions and shots come over the same line, one after the other */
  var from=spot(sh.o),eye=[p.x,eyeY(p),p.z],ends=sh.e.map(function(e){var a=spot(e);if(a)a.push(e[3]?1:0);return a;});
  if(ends.indexOf(null)>=0)return;
  if(!from||Math.hypot(from[0]-eye[0],from[1]-eye[1],from[2]-eye[2])>6)from=eye;
  sh={id:p.id,g:sh.g,b:sh.b,o:from,e:ends};
  if(sh.b){
    if(!heldGun(p)||r.shotT>.2||r.swT>.2||!sh.e.length)return;
    sh.b=1;sh.g=null;sh.e.length=1;
    if(r.relT>0&&r.relT<.5)finishReload(r);   /* done there already, as below */
    r.shotT=r.swT=STOCK.rate;r.relT=0;
  }else if(sh.g){
    delete sh.b;
    if(typeof sh.g!=='string'||!Object.prototype.hasOwnProperty.call(GUNS,sh.g))return;
    r.shots++;
    var k=r.slots.findIndex(function(s){return s&&s.g===sh.g;});if(k<0)return;
    r.cur=k;var s=r.slots[k];if(silenced(s))sh.q=1;
    /* its reload may be done there and still be running here */
    if(s.m<=0&&r.relT>0&&r.relT<.5)finishReload(r);
    /* quick shots can arrive two at a time: some may come early, but not more than fit in the time */
    if(s.m<=0||r.shotT>Math.max(rateOf(s)*.5,.2))return;
    s.m--;r.shotT=Math.max(0,r.shotT)+rateOf(s);
    if(s.m<=0)startReload(p);
    sh.e.length=Math.min(sh.e.length,GUNS[s.g].pel);
  }else{if(r.shotT>.2)return;r.shotT=Math.max(0,r.shotT)+FIST.rate;sh.g=null;delete sh.b;sh.e.length=1;}
  r.healT=0;
  landShot(p,sh,goodHits(p,sh,d.h));
}
/* The hits a guest claims, as far as they can be true: no more than the bullets of this shot, all
   targets together, and nobody it cannot have seen. */
function goodHits(p,sh,h){
  var out={},left=sh.g?GUNS[sh.g].pel:1;
  if(h&&typeof h==='object')players.forEach(function(q){
    var n=left>0&&q!==p&&q.alive&&q.r&&Object.prototype.hasOwnProperty.call(h,q.id)?h[q.id]:null;
    if(!Array.isArray(n)||!inSight(sh.o,q))return;
    var body=clamp(n[0]|0,0,left),head=clamp(n[1]|0,0,left-body);
    if(body+head){out[q.id]=[body,head];left-=body+head;}
  });
  return out;
}
/* Was q in range of a shot from o and not behind something, now or in the last TRAIL steps of .1 s?
   The shooter saw q a moment ago, and how long ago depends on the connection. A little to each side
   counts too. */
const TRAIL=20;
function inSight(o,q){
  function seen(a){
    var dx=a[0]-o[0],dz=a[2]-o[2],l=Math.hypot(dx,dz);if(l>RANGE+10)return false;
    if(l<1.2)return true;
    var sx=-dz/l*.45,sz=dx/l*.45,n=beanSize();
    /* a big head sticks out over, beside and even through what the rest is behind */
    if(bigTargets()&&[[1.7,0,.7],[1.7,1.5,0],[1.7,-1.5,0],[2.25,0,0],[1.2,1.5,0],[1.2,-1.5,0]].some(function(b){
      return clearLine(o[0],o[1],o[2],a[0]+sx*b[1]-dx/l*b[2],a[1]+b[0],a[2]+sz*b[1]-dz/l*b[2]);}))return true;
    return [1.5*n,.95*n,.4*n].some(function(y){return [0,1,-1].some(function(k){return clearLine(o[0],o[1],o[2],a[0]+sx*k,a[1]+y,a[2]+sz*k);});});
  }
  return seen([q.x,q.y,q.z])||(q.r.trail||[]).some(seen);
}
function finishReload(r){
  var s=r.slots[r.cur];r.relT=0;if(!s)return;
  var n=Math.min(magOf(s)-s.m,s.s);s.m+=n;s.s-=n;
}
function kitTime(p,dt){
  var r=p.r;
  r.shotT-=dt;r.swT=Math.max(0,r.swT-dt);r.hurtT+=dt;
  /* unsteady at once when moving, steady again about a third of a second after stopping */
  var mv=p.grounded?clamp((p.speed-.6)/SPD,0,1.2):1.9;
  r.mv=lerp(r.mv,mv,clamp(dt*(mv>r.mv?18:9),0,1));if(r.mv<.01)r.mv=0;
  r.heat*=Math.exp(-3*dt);
  if(r.relT>0){r.relT-=dt;if(r.relT<=0)finishReload(r);}
  if(r.healT>0){
    r.healT-=dt;
    if(r.healT<=0){
      r.healT=0;
      if(NET.role==='host'){r.kits--;r.hp=Math.min(100,r.hp+HEAL);tellKit(p);}
      if(p.id===ME)A.sfx('finish');
    }
  }
}
/* ---- every frame ---- */
export var aiming=false;
export function setAim(v){aiming=v;}
export function aimZoom(){
  var p=me();if(!aiming||G.mode!=='royale'||!p||!p.alive||p.spec||!p.r||p.r.relT>0||p.r.swT>0||G.camTarget!==ME)return 0;
  var s=heldGun(p),c=ATTACH[onGun(s,'scope')];return !s?0:!c?GUNS[s.g].zoom:c.zoom||GUNS[s.g].zoom*c.near;
}
/* looking through a tube: 'own' for the one every sniper has, else the key of the scope */
export function scopeView(){
  if(!aimZoom())return '';
  var s=heldGun(me()),k=onGun(s,'scope'),c=ATTACH[k];
  return c?c.full?k:'':s.g==='sniper'?'own':'';
}
/* ---- recoil: a shot throws the view up over a few frames, and most of that comes back
   down by itself. Pulling the mouse down against it counts towards that. ---- */
var rec={up:0,side:0,owe:0,wait:0,last:null};
function recoil(p,g,aim){
  var k=g.kick*(aim?.7:1)*(p.cr===1?.75:1)*(1+.5*p.r.heat)*(isTouch()?.6:1),s=heldGun(p);
  rec.up+=k*times(s,'kick');rec.wait=Math.min(g.rate,.16)+.05;
  /* the rifles wander from side to side, the others jump either way */
  rec.side+=k*times(s,'sway')*(g.auto?.35*Math.sin(p.r.shots*.55)+rnd(-.2,.2):rnd(-.35,.35));
  if(g.kick>4)CAM.shake=Math.max(CAM.shake,.3*times(s,'kick'));
}
function recoilStep(dt){
  if(rec.last!==null&&CAM.pitch<rec.last)rec.owe=Math.max(0,rec.owe+CAM.pitch-rec.last);
  var k=clamp(dt*28,0,1),was=CAM.pitch;
  CAM.pitch=clamp(was+rec.up*k,-85,85);CAM.yaw+=rec.side*k;
  rec.owe+=(CAM.pitch-was)*.65;rec.up*=1-k;rec.side*=1-k;rec.wait-=dt;
  if(rec.wait<=0&&rec.owe>0){var b=Math.min(rec.owe,(rec.owe*7+.5)*dt);CAM.pitch-=b;rec.owe-=b;}
  rec.last=CAM.pitch;
}
/* Hit by a shotgun: my view is thrown up, to a side and askew. Like recoil, the upward
   part mostly comes back by itself. hard = 32 for a full blast, less for fewer pellets. */
export var tilt=0;
function aimPunch(hard){
  var side=Math.random()<.5?-1:1;
  rec.up+=hard*.45;rec.side+=side*hard*rnd(.25,.4);rec.wait=.22;
  /* several at once must not spin the view around */
  rec.up=Math.min(rec.up,20);rec.side=clamp(rec.side,-16,16);
  tilt=side*hard*.4;CAM.shake=Math.max(CAM.shake,hard*.03);
}
var trigger=false,grabT=0,stockT=0;
/* X, or HIT on a phone. Pressed a moment too early it still counts */
export function stockKey(){stockT=.3;}
/* my own gun, on any client */
export function royaleMe(dt){
  var p=me();if(!p||!p.r||!p.alive||p.spec){rec.up=rec.side=rec.owe=tilt=stockT=0;rec.last=null;return;}
  tilt=Math.abs(tilt)<.05?0:tilt*Math.exp(-5*dt);
  recoilStep(dt);
  /* E was pressed a moment too early, running up to a gun */
  if(grabT>0){var left=grabT-dt;grabT=0;if(swapFor(p,SWAP_REACH+GRAB))royaleAct('swap');else grabT=left;}
  if(NET.role!=='host')kitTime(p,dt);
  showHeld(p);
  if(stockT>0){
    stockT-=dt;
    if(!typing()&&!G.paused&&G.phase==='play'&&stockHit(p,aimFrom(p,p.x,eyeY(p),p.z,CAM.yaw,CAM.pitch).yaw))stockT=0;
  }
  var down=(IN.fire||touch.fire)&&!typing()&&!G.paused&&G.phase==='play',s=heldGun(p);
  /* the two rifles and the submachine gun keep firing while held; on touch, and with fists, everything does */
  if(down&&(!trigger||isTouch()||!s||GUNS[s.g].auto)){
    var aim=aimZoom()>0,at=aimFrom(p,p.x,eyeY(p),p.z,CAM.yaw,CAM.pitch),yaw=at.yaw,pitch=at.pitch;
    if(isTouch()){var h=thumbHelp(p,yaw,pitch);yaw=h[0];pitch=h[1];}
    if(shoot(p,yaw,pitch,aim)){
      trigger=true;
      if(s)recoil(p,GUNS[s.g],aim);
      /* at a low frame rate a very fast gun owes a second bullet in the same frame */
      if(s&&GUNS[s.g].rate<.1&&s.m>0&&shoot(p,yaw,pitch,aim))recoil(p,GUNS[s.g],aim);
    }else if(s&&s.m<=0&&s.s<=0&&!trigger){A.sfx('empty');trigger=true;}
  }
  if(!down)trigger=false;
}
/* a thumb cannot aim like a mouse: shots that pass close to someone in sight go to them */
function thumbHelp(p,yaw,pitch){
  var best=[yaw,pitch],bd=4;
  players.forEach(function(q){
    if(q===p||!q.alive||q.spec||!q.r||mates(p,q)||hiddenFrom(q,p))return;
    var c=posOf(q),dx=c[0]-p.x,aimY=c[1]+(.95-.28*q.low)*beanSize(),dy=aimY-eyeY(p),dz=c[2]-p.z,l=Math.hypot(dx,dz);
    var y=Math.atan2(dx,dz)*180/Math.PI,t=Math.atan2(dy,l)*180/Math.PI;
    var a=turnTo(yaw,y),off=Math.hypot(a,t-pitch);
    if(off<bd&&l<60&&clearLine(p.x,eyeY(p),p.z,c[0],aimY,c[2])){bd=off;best=[y,t];}
  });
  return best;
}
/* q sits in a bush and has not given itself away to p */
export function hiddenFrom(q,p){
  return !!q.hid&&!mates(q,p)&&!(q.r&&q.r.reveal>0)&&Math.hypot(q.x-p.x,q.z-p.z)>1.6;
}
/* host: the zone, the loot, everyone's timers. Bots are in royale-bots.js */
export function royaleHost(dt){
  if(!map)return;
  var alive=aliveList();
  /* nobody left playing but bots: get on with it */
  var fast=alive.some(function(p){return !p.bot;})?1:2.5;
  G.zt+=dt*fast;
  var z=zoneAt(G.zt),bite=zoneBite(G.zt);
  nextNet-=dt;var look=nextNet<=0;if(look)nextNet=.1;
  alive.forEach(function(p){
    if(!p.r)return;
    kitTime(p,dt);
    showHeld(p);
    if(look){var tr=p.r.trail||(p.r.trail=[]);tr.unshift([p.x,p.y,p.z]);if(tr.length>TRAIL)tr.pop();}
    if(Math.hypot(p.x-z.x,p.z-z.z)>z.r)hurt(p,bite*dt*fast,null,false,'zone');
    if(!look||!p.alive)return;
    for(var i=items.length-1;i>=0;i--){
      var o=items[i];
      if(o&&Math.hypot(o.x-p.x,o.z-p.z)<REACH&&Math.abs(o.y-p.y)<1.4&&wants(p,o))takeItem(p,o);
    }
  });
}
/* every client: who is hidden, how long they stay outlined */
export function royaleTick(dt){
  players.forEach(function(p){
    if(!p.r)return;
    p.hid=p.alive&&inRound()&&!!bushAt(p.x,p.z)&&p.y-heightAt(p.x,p.z)<.5;
    p.r.reveal=Math.max(0,p.r.reveal-dt);
  });
  if(NET.role!=='host')G.zt+=dt;            /* the next snapshot puts it right */
}
/* ---- events ---- */
function partNews(t){
  var c=ATTACH[t],r=me().r,armed=r.slots.some(function(s){return s;}),use=r.slots.some(function(s){return s&&fits(t,s.g);});
  if(c.kind==='power'){
    /* every gun already has another one on */
    var spare=armed&&r.slots.every(function(s){return !s||(s.at&&s.at.power!=null&&s.at.power!==t);});
    return c.name+': '+c.info.toLowerCase()+(spare?isTouch()?' (BAG to use it)':' (T to use it)':'');
  }
  return 'Picked up: '+c.name.toLowerCase()+(use?isTouch()?', tap BAG to change':', T for inventory':armed?', does not fit your gun':', fits: '+c.on.map(function(g){return GUNS[g].name.toLowerCase();}).join(', '));
}
export function royaleEvent(d){
  var p=players.get(d.id),i;
  switch(d.k){
    case 'shot':if(d.s.id!==ME&&!(players.get(d.s.id)||{}).bot||NET.role!=='host'&&d.s.id!==ME)shotFx(d.s);break;
    case 'hurt':
      if(!p||!p.r)return;
      p.r.hp=d.hp;
      if(d.by)p.r.hitBy[d.by]=G.zt;   /* kept by everyone: whoever is host next needs it */
      /* knocked back, on the machine that moves this player */
      if(d.push&&(p.id===ME||(p.bot&&NET.role==='host'))){
        p.kx=clamp(p.kx+(+d.push[0]||0),-40,40);p.kz=clamp(p.kz+(+d.push[1]||0),-40,40);
        var hard=Math.min(40,Math.hypot(+d.push[0]||0,+d.push[1]||0));
        if(hard>10&&p.grounded){p.vy=hard*(d.quick?.07:.14);p.grounded=false;}   /* off their feet for a moment */
        var share=hard/(GUNS.shotgun.push*GUNS.shotgun.pel);       /* 1 for a full blast */
        if(d.quick)share*=.35;
        if(p.id===ME)aimPunch(32*share);else botPunch(p,share);
      }
      if(p.parts&&d.id!==ME)p.parts.sqV-=d.hd?2.4:1.2;   /* they flinch */
      if(d.id===ME){flashHurt(players.get(d.by),d.a);CAM.shake=Math.max(CAM.shake,Math.min(.35,d.a/120));A.sfx('hurt');}
      else if(d.by===ME){
        A.sfx(d.hd?'headshot':'gunhit');
        var my=me();if(my&&my.r)my.r.dealt+=d.a;
        addDamage(d.a);
        /* at the spot I hit, not where they are now: that could be behind a wall */
        if(hitAt[d.id])showDamage(d.id,d.a,d.hd,hitAt[d.id]);
      }
      break;
    case 'drop':
      d.l.filter(goodItem).forEach(function(o){items.push(o);nextItem=Math.max(nextItem,o.i+1);});showItems(items);break;
    case 'take':
      i=items.findIndex(function(o){return o.i===d.i;});if(i<0)return;
      if(d.id===ME){var t=items[i].t;toast(t==='med'?'Picked up a medkit':t==='ammo'?'Picked up ammo':known(t)?partNews(t):'Picked up: '+GUNS[t].name.toLowerCase(),t==='med'?PAL.acid:known(t)?PAL.cyan:PAL.amber);A.sfx('pickup');}
      items.splice(i,1);showItems(items);break;
    case 'inv':
      p=me();if(!p||!p.r)return;
      var had=heldGun(p);
      /* shots of mine the host had not seen yet when it wrote this */
      var late=Math.max(0,p.r.shots-d.sh);
      var mine=p.r.slots;
      p.r.slots=[0,1].map(function(k){
        var s=d.s[k],w=mine[k];if(!s||!GUNS[s.g])return null;
        /* what I put on myself counts, the host may not have heard yet */
        return {g:s.g,m:s.m,s:s.s,at:Object.assign(cleanAt(s.at,s.g),w&&w.g===s.g?w.at:null)};
      });
      p.r.sc={};AKEYS.forEach(function(k){if(d.x&&d.x[k])p.r.sc[k]=1;});
      p.r.cur=d.c?1:0;p.r.kits=d.n;p.r.hp=d.hp;oneEach(p.r,mine);
      var s=heldGun(p);
      if(s&&had&&had.g===s.g)s.m=Math.max(0,s.m-late);else p.r.relT=0;
      p.r.slots.forEach(spill);
      if(s&&p.r.relT<=0&&s.m<=0)startReload(p);
      break;
  }
}
