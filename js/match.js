/* party2p — match module (split from the original single-file build) */
import {PAL,MODES,MKEYS,DIFFS,PTS,BOTNAMES,PCOLS,NT,GRID,setGrid,gridFor,LAVA_START} from './constants.js';
import {rnd,clamp} from './utils.js';
import {S,G,CAM,players,me,aliveList,partList,mkPlayer,setPos,waitingPlayers,winners,mustFinish} from './state.js';
import {buildArena,tileXZ} from './world.js';
import {SPAWN_Z} from './course.js';
import {buildAvatar,destroyAvatar,destroyAllAvatars} from './avatars.js';
import {NET,netEvent,rosterRows} from './net.js';
import {lavaNav} from './sim.js';
import {loadMap,heightAt} from './royale-map.js';
import {START,raceOrder} from './race.js';
import {startRoyale} from './royale.js';
import {prepareBots} from './royale-bots.js';
import {showScreen,announce,toast} from './ui.js';

export function resetRound(mode){
  var d=DIFFS[S.diff];
  G.mode=mode;G.timer=MODES[mode].time;
  G.tiles=new Array(NT).fill(true);G.tileW={};
  G.sudden=false;G.sudT=0;G.ph=0;G.phT=rnd(d.gr[0],d.gr[1]);G.graceT=d.grace;
  G.holder=null;G.prevHolder=null;G.passCd=0;G.backT=0;G.tt=d.tt;G.fuse=d.tt;G.reholder=0;G.finishN=0;G.raceT=-3.4;G.raceErr=0;G.ending=0;G.countN=99;
  G.lavaH=LAVA_START;G.lavaTarget=LAVA_START;G.lavaRise=d.rise;G.deadCause='';G.spectateId=null;
  /* fresh random layout every round (seed is shared via the round event) */
  if(mode==='lava'||mode==='freeze'||mode==='race'||mode==='royale')G.lavaSeed=(Math.random()*4294967295)>>>0;
}
export function spawnsFor(mode,pl){
  var out=new Map(),n=pl.length;
  pl.forEach(function(p,k){
    if(mode==='tile'){
      var a=k/Math.max(1,n)*Math.PI*2;
      var i=clamp(Math.round(GRID/2+Math.sin(a)*GRID/3),0,GRID-1),j=clamp(Math.round(GRID/2+Math.cos(a)*GRID/3),0,GRID-1);
      var c=tileXZ(i,j);out.set(p.id,[c[0],.1,c[1]]);
    }else if(mode==='freeze')out.set(p.id,[n>1?-4.5+9*(k/(n-1)):0,.1,SPAWN_Z]);
    else if(mode==='tag'){var b=k/Math.max(1,n)*Math.PI*2;out.set(p.id,[Math.sin(b)*8,.1,Math.cos(b)*8]);}
    /* radius 2.2 keeps spawns in the clear base courtyard: inner-ring pads
       start at radius 2.8, so nobody spawns clipped inside a slab */
    else if(mode==='lava'){var c2=k/Math.max(1,n)*Math.PI*2;out.set(p.id,[Math.sin(c2)*2.2,.6,Math.cos(c2)*2.2]);}
    else if(mode==='race')out.set(p.id,[START.x+(n>1?4-8*(k/(n-1)):0),.1,START.z]);
    else if(mode==='royale'){
      /* spread over the starting places; a ninth player shares one */
      var ps=loadMap(G.lavaSeed).spawns,s=ps[Math.round(k*Math.max(1,ps.length/n))%ps.length],o=Math.floor(k/ps.length)*1.4;
      out.set(p.id,[s[0]+o,heightAt(s[0]+o,s[1]),s[1]]);
    }
    else out.set(p.id,[-6+k*2,.1,5]);
  });
  return out;
}
export function applyRound(d){
  if(d.grid)setGrid(d.grid);
  G.ridx=d.idx;G.order=d.order;resetRound(d.mode);
  if(d.seed!==undefined)G.lavaSeed=d.seed; /* host's seed keeps every client on the same course */
  buildArena(d.mode,G.lavaSeed);
  var spec=new Map((d.roster||[]).map(function(r){return [r.id,r.spec];})),sp=new Map(d.spawns);
  players.forEach(function(p){
    p.spec=spec.get(p.id)||false;p.alive=!p.spec;p.finished=false;p.place=0;p.vx=p.vz=p.vy=p.speed=0;
    var s=sp.get(p.id)||[0,.1,0];setPos(p,s[0],s[1],s[2]);
    /* freeze: face +z (yaw 0) — the statue and goal are down the track,
       not behind the start line */
    p.yaw=p.ryaw=d.mode==='freeze'||d.mode==='race'?0:Math.atan2(-p.x,-p.z)*180/Math.PI;
    p.aiT=0;p.aiFail=0;p.ak=-1;p.ak2=-1;p.cpZ=SPAWN_Z;p.rsec=-2;p.ride=null;p.rb=null;p.tum=0;p.falls=0;p.time=0;buildAvatar(p);
  });
  G.starters=partList().length;
  CAM.yaw=0;CAM.pitch=0;CAM.syaw=CAM.yaw;CAM.spitch=0;
  var m=me();if(m){CAM.fx=CAM.sfx=m.x;CAM.fy=CAM.sfy=m.y+1.62;CAM.fz=CAM.sfz=m.z;}
  /* plan the bots' routes now, not in the first frame of play: it takes a few ms */
  if(d.mode==='lava'&&NET.role==='host')lavaNav();
  if(d.mode==='royale'){startRoyale(G.lavaSeed);if(NET.role==='host')prepareBots();}
  G.phase='countdown';G.cd=3.4;G.paused=false;showScreen('hud');
  announce('ROUND '+(d.idx+1)+'/'+d.order.length+' · '+MODES[d.mode].name,MODES[d.mode].col);
}
export function beginRound(){
  players.forEach(function(p){p.spec=false;});
  var pl=partList(),mode=G.order[G.ridx];
  if(mode==='tile')setGrid(gridFor(pl.length));   /* before the spawns, which depend on it */
  /* this island decides where people start, so its seed is needed first */
  if(mode==='royale'){G.lavaSeed=((Math.random()*4294967295)>>>0)||1;pl.sort(function(){return Math.random()-.5;});}
  if(mode==='race')pl.sort(function(){return Math.random()-.5;});   /* nobody always starts in the corner */
  var sp=spawnsFor(mode,pl);
  /* The host must choose the course seed BEFORE broadcasting it. applyRound()
     runs resetRound() (which rolls a seed) and then overwrites it with the seed
     from this event — so sending the stale value left every client on seed 0,
     which lavaPlatforms() treats as "no seed" and answers with its own
     Math.random(). Result: each player climbed a different tower. Never 0. */
  if(mode==='lava'||mode==='freeze'||mode==='race')G.lavaSeed=((Math.random()*4294967295)>>>0)||1;
  netEvent('round',{mode:mode,idx:G.ridx,order:G.order,roster:rosterRows(),spawns:Array.from(sp.entries()),seed:G.lavaSeed,grid:GRID});
}
export function startMatch(force){
  if(NET.role!=='host')return;
  /* READY now means something: the party waits for every human guest. "Start
     anyway" passes force so one idle player cannot hold the whole party up. */
  var waiting=waitingPlayers();
  if(waiting.length&&!force){
    toast('Waiting for '+waiting.map(function(p){return p.name;}).join(', ')+' to ready up',PAL.amber);
    return;
  }
  players.forEach(function(p){p.score=0;});
  var base=S.order.length?S.order.slice():MKEYS.slice();
  G.order=[];for(var i=0;i<S.rounds;i++)G.order.push(base[i%base.length]);
  G.ridx=0;netEvent('start',{order:G.order});beginRound();
}
export function eliminate(p,cause,by){
  if(!p.alive||p.spec)return;
  p.place=aliveList().length;p.alive=false;
  if(G.mode==='tag'&&G.holder===p.id){G.holder=null;G.reholder=.9;}
  if(G.spectateId===p.id)G.spectateId=null;
  netEvent('elim',{id:p.id,cause:cause,place:p.place,by:by||null});checkEnd();
}
export function checkEnd(){
  if(G.ending>0||G.phase!=='play')return;
  var a=aliveList();
  if(G.mode==='freeze'||mustFinish()){if(a.every(function(p){return p.finished;})||G.timer<=0)G.ending=1.1;}
  /* last bean standing, unless there was only ever one: solo with 0 bots */
  else if(a.length<=(G.starters>1?1:0)||G.timer<=0)G.ending=1.1;
}
export function endRound(){
  var pl=partList(),ranked;
  if(G.mode==='race')ranked=raceOrder();
  else if(G.mode==='freeze'){
    ranked=pl.filter(function(p){return p.finished;}).sort(function(a,b){return a.place-b.place;})
      .concat(pl.filter(function(p){return !p.finished&&p.alive;}).sort(function(a,b){return b.z-a.z;}))
      .concat(pl.filter(function(p){return !p.alive;}).sort(function(a,b){return a.place-b.place;}));
  }else{
    ranked=aliveList().sort(function(a,b){return b.finished-a.finished||(a.finished?a.place-b.place:b.y-a.y);})
      .concat(pl.filter(function(p){return !p.alive;}).sort(function(a,b){return a.place-b.place;}));
  }
  var rows=ranked.map(function(p,i){
    if(!p.place)p.place=i+1;
    /* MAD DASH and Floor is Lava: no finish, no points */
    var dnf=mustFinish()&&!p.finished,pts=dnf?0:PTS[p.place]||1;p.score+=pts;
    return [p.id,p.place,pts,p.score,mustFinish()?(dnf?-1:+p.time.toFixed(1)):null];
  }).sort(function(a,b){return a[1]-b[1];});
  netEvent('roundend',{rows:rows,nxt:G.ridx+1<G.order.length});
}
export function podiumScene(rows){
  G.mode='podium';buildArena('podium');destroyAllAvatars();
  var hh=[2.3,1.5,1.0],xx=[0,-3.2,3.2];
  /* a shared win puts everyone who won side by side on the top step */
  var top=winners(rows).length;
  rows.slice(0,Math.max(3,top)).forEach(function(r,k){
    var p=players.get(r[0]);if(!p)return;
    if(k<top&&top>1)setPos(p,(k/(top-1)-.5)*Math.min(1.8,top*.65),hh[0],top>2?(k%2?-.45:.35):0);
    else setPos(p,xx[k],hh[k],0);p.alive=true;p.spec=false;p.yaw=p.ryaw=180;p.speed=0;buildAvatar(p);
  });
  /* the rest stand on either side, where they can be seen past the winners */
  var side=[[5.4,1],[-5.4,1],[6.9,2.4],[-6.9,2.4],[5.3,3.6]];
  rows.slice(Math.max(3,top)).forEach(function(r,k){
    var p=players.get(r[0]);if(!p)return;
    var q=side[k%side.length];
    setPos(p,q[0],0,q[1]);p.alive=true;p.spec=false;p.yaw=p.ryaw=180;p.speed=0;buildAvatar(p);
  });
}
export function syncBots(){
  Array.from(players.entries()).forEach(function(e){if(e[1].bot){destroyAvatar(e[1]);players.delete(e[0]);}});
  var used=new Set(Array.from(players.values()).map(function(p){return p.name;}));
  var names=BOTNAMES.filter(function(n){return !used.has(n);});
  if(!names.length)names=BOTNAMES.slice();
  names.sort(function(){return Math.random()-.5;});
  for(var i=0;i<S.bots;i++){
    var nm=names[i%names.length]+(i>=names.length?String(((i/names.length)|0)+1):'');
    var b=mkPlayer('B'+(i+1),nm,PCOLS[(i+2)%PCOLS.length],true);
    b.ready=true;players.set(b.id,b);
  }
}
