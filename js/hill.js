/* party2p — KING OF THE HILL: the rules.
   One player at a time wears the crown: whoever has stood on the flat top of the hill the
   longest without a break. While they stand there their seconds count up. First to HOLD
   seconds wins; otherwise whoever has the most when the clock runs out. Anybody can be
   shoved away (click, F or the button), and whoever is thrown off the top loses the crown.
   The host decides who is king and who a shove hits:
     king  {id}          the crown changes hands (id null: nobody up there)
     shove {id,hits}     player id shoved; hits = [player, x, z, m/s] for each one hit
   A guest only asks: 'shove' with its yaw. Seconds go out with the snapshot. */
import {PAL,DIFFS} from './constants.js';
import {clamp,now,isTouch} from './utils.js';
import {S,G,CAM,IN,ME,players,me,aliveList,partList,touch,keys,isOut} from './state.js';
import {NET,netEvent,netSend} from './net.js';
import {onBump} from './bump.js';
import {num} from './guard.js';
import {burst} from './confetti.js';
import {announce} from './ui.js';
import {A} from './audio.js';
import {soundBy} from './ears.js';
import {hitFx,jolt,ring,winFx} from './feel.js';
import {hill} from './hill-map.js';
import {beanReach} from './twist.js';
import {bountyIds} from './bounty.js';     /* in a BOUNTY round the crown is somebody else's */

export const HOLD=25;                      /* seconds with the crown that win the round */
const REACH=2.2;                           /* metres a shove reaches */
export function shoveReach(){return REACH*beanReach();}
const AGAIN=1,                             /* seconds between two shoves */
      SAFE=.9,                             /* seconds after being shoved before the next one counts */
      PUSH=64,UP=12,                       /* m/s away and up; it slides PUSH/BUMP.hill.fade metres */
      DAZE=1.2,                            /* seconds before they have their feet under them again */
      GRACE=.35,                           /* seconds off the top before the crown is lost: a hop does not cost it */
      SOON=5;                              /* seconds left at which everybody is warned */
var warned={},told=-9;

export function hillReset(){
  G.king=null;warned={};told=-9;
  players.forEach(function(p){p.held=0;p.upT=0;p.offT=0;p.fly=p.daze=0;p.shT=0;p.shA=0;p.shSafe=0;p.hb=null;});
  onBump.hill=hillBump;
}
/* is p on the crown (or jumping on it)? */
export function onTop(p){
  return !!hill&&p.alive&&!p.spec&&Math.hypot(p.x,p.z)<=hill.crown+.35&&p.y>hill.top-.6&&p.y<hill.top+2.6;
}
/* best first; level players keep a fixed order */
export function hillOrder(){
  return partList().sort(function(a,b){return (b.held||0)-(a.held||0)||a.id.localeCompare(b.id);});
}
export function hillOver(){return G.timer<=0||partList().some(function(p){return p.held>=HOLD;});}

/* the host, every step */
export function hillHost(dt){
  if(G.ending>0)return;
  var king=G.king&&players.get(G.king),best=null;
  aliveList().forEach(function(p){
    if(onTop(p)){p.upT=(p.upT||0)+dt;p.offT=0;}
    else{p.offT=(p.offT||0)+dt;if(p.offT>GRACE)p.upT=0;}
    if(p.upT>0&&!p.offT&&(!best||p.upT>best.upT))best=p;
  });
  if(!king||!king.alive||king.spec||!(king.upT>0)){
    king=best;
    if((king?king.id:null)!==G.king)netEvent('king',{id:king?king.id:null});
  }
  if(king&&!king.offT)king.held=Math.min(HOLD,(king.held||0)+dt);
}
/* p shoves towards yaw (degrees) */
export function hillShove(p,yaw){
  if(G.mode!=='hill'||G.phase!=='play'||G.ending>0||!p.alive||p.spec||p.shT>.12)return;
  p.shT=AGAIN;
  var y=yaw*Math.PI/180,fx=Math.sin(y),fz=Math.cos(y),hits=[];
  /* a guest is a little further on than its last message says */
  var reach=shoveReach()+(p.id!==ME&&!p.bot?.4:0),v=PUSH*(p.bot?DIFFS[S.diff].hill.push:1);
  aliveList().forEach(function(q){
    if(q===p||q.shSafe>0||Math.abs(q.y-p.y)>1.5)return;
    var dx=q.x-p.x,dz=q.z-p.z,l=Math.hypot(dx,dz)||.01;dx/=l;dz/=l;
    if(l>reach||(l>.6&&dx*fx+dz*fz<.6))return;
    var x=dx+fx,z=dz+fz,m=Math.hypot(x,z)||1;
    q.shSafe=SAFE;hits.push([q.id,+(x/m).toFixed(2),+(z/m).toFixed(2),+v.toFixed(1)]);
  });
  netEvent('shove',{id:p.id,hits:hits});
}
export function shoveFromGuest(p,d){var y=num(d.y,NaN);if(isFinite(y))hillShove(p,y);}
/* in this mode, playing, and able to shove: decides what a click does */
export function hillOn(){return G.mode==='hill'&&G.phase==='play'&&!isOut();}
/* every machine, each step of play */
export function hillTick(dt){
  var full=partList().filter(function(p){return p.held>=HOLD;});
  if(full.length)winFx(full.slice(0,1));
  players.forEach(function(p){
    p.shT=Math.max(0,(p.shT||0)-dt);p.shA=Math.max(0,(p.shA||0)-dt);p.shSafe=Math.max(0,(p.shSafe||0)-dt);
    if(p.held>=HOLD-SOON&&p.held<HOLD&&!warned[p.id]){
      warned[p.id]=1;
      announce(p.id===ME?SOON+' MORE SECONDS AND YOU WIN!':p.name.toUpperCase()+' NEEDS '+SOON+' MORE SECONDS!',p.id===ME?PAL.acid:PAL.red,'warn');
    }
  });
  var p=me();
  if(!(IN.fire||touch.fire||keys['f'])||!hillOn()||G.paused||G.screen!=='hud'||!p||p.shT>0)return;
  if(NET.role==='guest'){p.shT=AGAIN;p.shA=.28;netSend(NET.hostConn,{t:'ev',k:'shove',y:+CAM.yaw.toFixed(1)});}
  else hillShove(p,CAM.yaw);
}
export function hillEvent(d){
  if(G.mode!=='hill')return;
  var p=players.get(d.id);
  if(d.k==='king'){
    var was=G.king;G.king=d.id;
    if(!p)return;
    burst(p.rx,p.ry+2,p.rz,16,PAL.amber,3,5);
    /* the crown moves often: say it in big letters now and then, the rest is a sound */
    if(p.id!==ME&&was!==ME)return;
    var won=p.id===ME,big=now()-told>6;
    if(big){told=now();announce(won?'YOU ARE THE KING!':p.name.toUpperCase()+(bountyIds()?' TOOK THE HILL':' TOOK YOUR CROWN'),won?PAL.amber:PAL.red);}
    if(won){A.tone(784,.1,'sine',0,0,.35);A.tone(1175,.2,'sine',0,0,.3);}else A.tone(392,.22,'triangle',-130,0,.45);
    return;
  }
  if(!p||!Array.isArray(d.hits))return;
  p.shA=.28;
  soundBy(p,34,function(){A.noise(.13,9,1000,.4);});
  d.hits.forEach(function(h){
    var q=players.get(h[0]);if(!q)return;
    if(q.id===ME||(q.bot&&NET.role==='host')){
      q.kx=h[1]*h[3];q.kz=h[2]*h[3];q.vx=q.vz=0;q.vy=UP;q.grounded=false;q.daze=DAZE;
    }
    if(q.parts)q.parts.sqV-=3;
    if(q.id===ME){jolt(.9,h[1],h[2]);A.sfx('bonk');}
    else{burst(q.rx,q.ry+.9,q.rz,8,PAL.ink,3,3);ring(q.rx,q.ry,q.rz,2.2,PAL.ink,.35);if(p.id===ME){A.sfx('hit');CAM.shake=Math.max(CAM.shake,.2);}soundBy(q,34,function(){A.tone(190,.14,'triangle',-90,0,.65);});}
  });
}
/* ran into each other: whoever was hit flies further, and bots only nudge one another */
function hillBump(p,nx,nz,speed,q){
  var mine=clamp(-(p.vx*nx+p.vz*nz)/Math.max(speed,.1),0,1),k=1.15-.8*mine;
  if(p.bot&&q.bot)k*=.5;
  p.kx*=k;p.kz*=k;
  hitFx(p,nx,nz,.4,q);
}

/* ---- what guests need: king and seconds ---- */
export function hillSnap(){return [G.king||null,partList().map(function(p){return [p.id,+(p.held||0).toFixed(1)];})];}
export function takeHill(s){
  if(G.mode!=='hill'||!Array.isArray(s)||!Array.isArray(s[1]))return;
  G.king=s[0];s[1].forEach(function(r){var p=players.get(r[0]);if(p)p.held=+r[1]||0;});
}

/* ---- HUD ---- */
export function secs(p){return Math.floor(p.held||0)+'s';}
/* the lines at the top: what to do, who is king, and how far the bar has filled */
export function hillHud(p,out){
  var k=G.king?players.get(G.king):null,up=!!p&&onTop(p),r={};
  r.sub=out?'':k&&p&&k.id===p.id?'Stay on top! Shove off anyone who comes near':up?(k?'Shove '+k.name+' off the top':'Hold the top'):'Get to the top of the hill';
  r.holder=k?(k.id===ME?'You are':k.name+' is')+' the king · '+Math.floor(k.held||0)+' of '+HOLD+'s':bountyIds()?'Nobody is king of the hill':'Nobody wears the crown';
  r.bar=k?clamp((k.held||0)/HOLD,0,1):0;
  r.top=aliveList().filter(onTop).length+' on top';
  return r;
}
/* under the crosshair: whoever a shove would hit now */
export function shoveTip(){
  var p=me();if(!p||!hillOn()||p.shT>0)return '';
  var y=CAM.yaw*Math.PI/180,q=aliveList().find(function(o){
    var dx=o.x-p.x,dz=o.z-p.z,l=Math.hypot(dx,dz);
    return o!==p&&l<shoveReach()&&Math.abs(o.y-p.y)<1.5&&(dx*Math.sin(y)+dz*Math.cos(y))/Math.max(l,.01)>.6;});
  return q?(isTouch()?'SHOVE ':'CLICK — shove ')+q.name:'';
}
