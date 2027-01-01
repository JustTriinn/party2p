/* party2p — match module (split from the original single-file build) */
import {PAL,MODES,MKEYS,DIFFS,PTS,BOTNAMES,PCOLS,MAXP,NT,GRID,setGrid,gridFor,LAVA_START,CHAOS_FUSE} from './constants.js';
import {rnd,clamp,shuffled} from './utils.js';
import {S,G,CAM,players,me,aliveList,partList,mkPlayer,setPos,realPlayers,isChaos,waitingPlayers,winners,mustFinish,standUp,touch} from './state.js';
import {buildArena,tileXZ} from './world.js';
import {SPAWN_Z} from './course.js';
import {buildAvatar,destroyAvatar,destroyAllAvatars} from './avatars.js';
import {NET,netEvent,rosterRows,broadcastRoster} from './net.js';
import {lavaNav} from './sim.js';
import {loadMap,heightAt,islandSeed} from './royale-map.js';
import {START,raceOrder,loadRace} from './race.js';
import {raceTwistReset} from './race-twist.js';
import {startRoyale} from './royale.js';
import {tagSeed,loadTag,tagSpawn} from './potato-map.js';
import {potatoNav} from './potato-nav.js';
import {hillSeed,loadHill,hillSpawn} from './hill-map.js';
import {hillReset,hillOrder,hillOver} from './hill.js';
import {rocksReset} from './rocks.js';
import {prepareBots} from './royale-bots.js';
import {crazeGrid,crazeSide,crazeFirst,crazeStart} from './craze.js';
import {bumpReset} from './bump.js';
import {pickTwist,setTwist,giftRock,twistPoints} from './twist.js';
import {voting,firstVote,resultsVote} from './vote.js';
import {leaders,setBounty,bountyWon,EXTRA} from './bounty.js';
import {dealTeams,setTeams,sidesLeft,teamOrder} from './teams.js';
import {showScreen,roundTitle,toast} from './ui.js';
import {spare} from './first.js';

export function resetRound(mode){
  var d=DIFFS[S.diff];
  G.mode=mode;G.timer=MODES[mode].time;
  /* more potatoes to get through, on a bigger map */
  if(mode==='tag'){
    var n=partList().length;
    /* a burst often takes more than one, so not every bean needs a potato's worth of time */
    if(n>8||isChaos())G.timer+=8+2.5*Math.max(0,n-8)+CHAOS_FUSE*.8*(n-1);
  }
  G.tiles=new Array(NT).fill(true);G.tileW={};
  G.sudden=false;G.sudT=0;G.ph=0;G.phT=rnd(d.gr[0],d.gr[1]);G.graceT=d.grace;
  G.cz=null;G.holder=null;G.passCd=0;G.tt=d.tt;G.fuse=d.tt;G.reholder=0;G.finishN=0;G.raceT=-3.4;G.raceErr=0;G.ending=0;G.countN=99;rocksReset();hillReset();
  G.lavaH=LAVA_START;G.lavaTarget=LAVA_START;G.lavaT=0;G.padT={};G.fake=false;G.fakes=0;G.lavaRise=d.rise;G.deadCause='';G.spectateId=null;
  /* fresh random layout every round (seed is shared via the round event) */
  if(mode==='lava'||mode==='freeze'||mode==='race'||mode==='royale')G.lavaSeed=(Math.random()*4294967295)>>>0;
}
export function spawnsFor(mode,pl){
  var out=new Map(),n=pl.length;
  /* place k on a start line of this width; more than eight stand in two rows,
     shifted so that people can see past each other */
  function line(k,width){
    var rows=n>8?2:1,per=Math.ceil(n/rows),row=(k/per)|0,c=Math.min(per,n-row*per);
    return [c>1?width*((k-row*per)/(c-1)-.5)+(rows>1?width/per*(row-.5)*.5:0):0,((rows-1)/2-row)*1.5];
  }
  pl.forEach(function(p,k){
    if(mode==='craze'){
      var ca=k/Math.max(1,n)*Math.PI*2,cs=crazeSide()*1.4;out.set(p.id,[Math.sin(ca)*cs,.1,Math.cos(ca)*cs]);
    }else if(mode==='tile'){
      var a=k/Math.max(1,n)*Math.PI*2;
      var i=clamp(Math.round(GRID/2+Math.sin(a)*GRID/3),0,GRID-1),j=clamp(Math.round(GRID/2+Math.cos(a)*GRID/3),0,GRID-1);
      var c=tileXZ(i,j);out.set(p.id,[c[0],.1,c[1]]);
    }else if(mode==='freeze'){var f=line(k,9);out.set(p.id,[f[0],.1,SPAWN_Z+f[1]]);}
    else if(mode==='tag'){loadTag(G.lavaSeed);var b=tagSpawn(k,n);out.set(p.id,[b[0],.1,b[1]]);}
    /* on the island at the foot of the tower, which is 11 m wide */
    else if(mode==='lava'){var c2=k/Math.max(1,n)*Math.PI*2,lr=n>8?4.4:2.2;out.set(p.id,[Math.sin(c2)*lr,.6,Math.cos(c2)*lr]);}
    else if(mode==='race'){var g=line(k,8);out.set(p.id,[START.x-g[0],START.y+.1,START.z+g[1]]);}
    else if(mode==='hill'){loadHill(G.lavaSeed);out.set(p.id,hillSpawn(k,n));}
    else if(mode==='royale'){
      /* spread over the starting places */
      var ps=loadMap(G.lavaSeed).spawns,s=ps[Math.round(k*Math.max(1,ps.length/n))%ps.length],o=Math.floor(k/ps.length)*1.4;
      out.set(p.id,[s[0]+o,heightAt(s[0]+o,s[1]),s[1]]);
    }
    else out.set(p.id,[-6+k*2,.1,5]);
  });
  return out;
}
export function applyRound(d){
  if(d.grid)setGrid(d.grid);
  G.ridx=d.idx;G.order=d.order;G.ballot=null;setTwist(d.twist);resetRound(d.mode);
  setTeams(d.tm);setBounty(d.bt);
  if(d.seed!==undefined)G.lavaSeed=d.seed; /* host's seed keeps every client on the same course */
  if(d.cz)crazeStart(d.cz);
  buildArena(d.mode,G.lavaSeed);
  var spec=new Map((d.roster||[]).map(function(r){return [r.id,r.spec];})),sp=new Map(d.spawns);
  players.forEach(function(p){
    p.spec=spec.get(p.id)||false;p.alive=!p.spec;p.finished=false;p.place=0;p.vx=p.vz=p.vy=p.speed=0;
    var s=sp.get(p.id)||[0,.1,0];setPos(p,s[0],s[1],s[2]);
    /* freeze: face +z (yaw 0) — the statue and goal are down the track,
       not behind the start line */
    p.yaw=p.ryaw=d.mode==='freeze'||d.mode==='race'?0:Math.atan2(-p.x,-p.z)*180/Math.PI;
    p.aiT=0;p.aiFail=0;p.ak=-1;p.ak2=-1;p.cpZ=SPAWN_Z;p.rsec=-2;p.ride=null;p.rb=null;p.pb=null;p.tum=0;p.falls=0;p.time=0;bumpReset(p);raceTwistReset(p);standUp(p);buildAvatar(p);
    p.rock=giftRock()&&!p.spec;
  });
  G.starters=partList().length;touch.crouch=false;
  CAM.yaw=0;CAM.pitch=0;CAM.syaw=CAM.yaw;CAM.spitch=0;
  if(d.mode==='craze'&&me())CAM.yaw=CAM.syaw=me().yaw;   /* look at the floor, not out to sea */
  var m=me();if(m){CAM.fx=CAM.sfx=m.x;CAM.fy=CAM.sfy=m.y+1.62;CAM.fz=CAM.sfz=m.z;}
  if(m&&d.mode==='hill')CAM.yaw=CAM.syaw=m.yaw;   /* facing the hill */
  /* plan the bots' routes now, not in the first frame of play: it takes a few ms */
  if(d.mode==='lava'&&NET.role==='host')lavaNav();
  if(d.mode==='tag'&&NET.role==='host')potatoNav();
  if(d.mode==='royale'){startRoyale(G.lavaSeed);if(NET.role==='host')prepareBots();}
  G.phase='countdown';G.cd=3.4;G.paused=false;showScreen('hud');
  roundTitle();
}
export function beginRound(){
  /* someone who joined during the last round takes a bot's place now */
  if(syncBots(true))broadcastRoster();
  players.forEach(function(p){p.spec=false;});
  var pl=partList(),mode=G.order[G.ridx];
  if(mode==='tile')setGrid(gridFor(pl.length));   /* before the spawns, which depend on it */
  if(mode==='craze')setGrid(crazeGrid(pl.length));
  /* this island decides where people start, so its seed is needed first */
  if(mode==='royale'){
    G.lavaSeed=islandSeed(((Math.random()*4294967295)>>>0)||1,pl.length,isChaos());
    pl=shuffled(pl);
  }
  /* so does this arena, which is bigger in a Chaos lobby or a crowd, and has
     tunnels below with more than UNDER_MIN players and bots (Josh, 2026-12-28) */
  if(mode==='tag')G.lavaSeed=tagSeed((Math.random()*4294967295)>>>0,isChaos()||pl.length>8,pl.length);
  if(mode==='hill'){G.lavaSeed=hillSeed((Math.random()*4294967295)>>>0,pl.length>8);pl=shuffled(pl);}
  /* nobody always starts in the corner, or in the second row */
  if(mode==='race'||(mode==='freeze'&&pl.length>8))pl=shuffled(pl);
  var twist=pickTwist(mode),tm=twist==='teams'?dealTeams(pl):undefined;
  /* teammates start next to each other */
  if(tm){var side=new Map(tm);pl.sort(function(a,b){return side.get(a.id)-side.get(b.id);});}
  /* and this course, which starts somewhere else every time */
  if(mode==='race'){G.lavaSeed=((Math.random()*4294967295)>>>0)||1;loadRace(G.lavaSeed,twist==='mirror');}
  var sp=spawnsFor(mode,pl);
  /* The host must choose the course seed BEFORE broadcasting it. applyRound()
     runs resetRound() (which rolls a seed) and then overwrites it with the seed
     from this event — so sending the stale value left every client on seed 0,
     which lavaPlatforms() treats as "no seed" and answers with its own
     Math.random(). Result: each player climbed a different tower. Never 0. */
  if(mode==='lava'||mode==='freeze')G.lavaSeed=((Math.random()*4294967295)>>>0)||1;
  netEvent('round',{mode:mode,twist:twist,tm:tm,bt:twist==='bounty'?leaders():undefined,idx:G.ridx,order:G.order,roster:rosterRows(),spawns:Array.from(sp.entries()),seed:G.lavaSeed,grid:GRID,cz:mode==='craze'?crazeFirst():undefined});
}
export function startMatch(force){
  if(NET.role!=='host')return;
  /* The party waits for every human guest to be READY; the host can kick one who
     never is. QUICK PLAY, PLAY AGAIN and RESTART pass force and do not wait. */
  var waiting=waitingPlayers();
  if(waiting.length&&!force){
    toast('Waiting for '+waiting.map(function(p){return p.name;}).join(', ')+' to ready up',PAL.amber);
    return;
  }
  if(syncBots())broadcastRoster();
  players.forEach(function(p){p.score=0;});
  var base=S.vote?shuffled(S.order):S.order;
  G.order=[];for(var i=0;i<S.rounds;i++)G.order.push(base[i%base.length]);
  G.ridx=0;netEvent('start',{order:G.order});
  if(voting())firstVote();else beginRound();   /* loop.js starts the round when the time is up */
}
/* as: ids of those who helped, in last man standing */
export function eliminate(p,cause,by,as){
  if(!p.alive||p.spec||(G.first&&spare(p,cause)))return;
  p.place=aliveList().length;p.alive=false;
  if(G.mode==='tag'&&G.holder===p.id){G.holder=null;G.reholder=.9;}
  if(G.spectateId===p.id)G.spectateId=null;
  netEvent('elim',{id:p.id,cause:cause,place:p.place,by:by||null,as:as&&as.length?as:undefined});checkEnd();
}
export function checkEnd(){
  if(G.ending>0||G.phase!=='play')return;
  var a=aliveList();
  if(G.mode==='freeze'||mustFinish()){if(a.every(function(p){return p.finished;})||G.timer<=0)G.ending=1.1;}
  else if(G.mode==='hill'){if(hillOver())G.ending=1.1;}
  /* last bean standing, unless there was only ever one: solo with 0 bots */
  else if(sidesLeft()<=(G.starters>1?1:0)||G.timer<=0)G.ending=1.1;
}
export function endRound(){
  var pl=partList(),ranked;
  if(G.mode==='race')ranked=raceOrder();
  else if(G.mode==='hill')ranked=hillOrder();
  else if(G.twist==='teams')ranked=teamOrder();
  else if(G.mode==='freeze'){
    ranked=pl.filter(function(p){return p.finished;}).sort(function(a,b){return a.place-b.place;})
      .concat(pl.filter(function(p){return !p.finished&&p.alive;}).sort(function(a,b){return b.z-a.z;}))
      .concat(pl.filter(function(p){return !p.alive;}).sort(function(a,b){return a.place-b.place;}));
  }else{
    ranked=aliveList().sort(function(a,b){return b.finished-a.finished||(a.finished?a.place-b.place:b.y-a.y);})
      .concat(pl.filter(function(p){return !p.alive;}).sort(function(a,b){return a.place-b.place;}));
  }
  ranked.forEach(function(p,i){if(!p.place)p.place=i+1;});
  var rows=ranked.map(function(p){
    /* MAD DASH and Floor is Lava: no finish, no points */
    var dnf=mustFinish()&&!p.finished,won=bountyWon(p),pts=dnf?0:(PTS[p.place]||1)*twistPoints()+(won?EXTRA:0);p.score+=pts;
    return [p.id,p.place,pts,p.score,mustFinish()?(dnf?-1:+p.time.toFixed(1)):G.mode==='hill'?+(p.held||0).toFixed(1):null,won?EXTRA:0];   /* the last one: how many of the points are for a bounty */
  }).sort(function(a,b){return a[1]-b[1];});
  netEvent('roundend',{rows:rows,nxt:G.ridx+1<G.order.length});
  resultsVote();
}
export function podiumScene(rows){
  G.mode='podium';buildArena('podium');destroyAllAvatars();players.forEach(standUp);
  var hh=[2.3,1.5,1.0],xx=[0,-3.2,3.2];
  /* a shared win puts everyone who won side by side on the top step */
  var top=winners(rows).length;
  rows.slice(0,Math.max(3,top)).forEach(function(r,k){
    var p=players.get(r[0]);if(!p)return;
    if(k<top&&top>1)setPos(p,(k/(top-1)-.5)*Math.min(1.8,top*.65),hh[0],top>2?(k%2?-.45:.35):0);
    else setPos(p,xx[k],hh[k],0);p.alive=true;p.spec=false;p.yaw=p.ryaw=180;p.speed=0;buildAvatar(p);
  });
  /* the rest stand on either side, where they can be seen past the winners */
  var side=[];
  [[5.4,1],[6.9,2.4],[5.3,3.6],[8.2,1.2],[7.6,4.2],[6,5.4],[3.9,5],[4.3,6.7]].forEach(function(q){side.push(q,[-q[0],q[1]]);});
  rows.slice(Math.max(3,top)).forEach(function(r,k){
    var p=players.get(r[0]);if(!p)return;
    var q=side[k%side.length];
    setPos(p,q[0],0,q[1]);p.alive=true;p.spec=false;p.yaw=p.ryaw=180;p.speed=0;buildAvatar(p);
  });
}
/* How many bots play: as many as the host asked for (S.bots), as long as everyone fits. */
export function botRoom(){
  return Math.max(0,MAXP-realPlayers());
}
/* Add or remove bots until the number is right; the lowest scores leave first. With
   trim, only remove: nobody new comes in halfway through a match. A bot in the colour
   of a real player, or of another bot, gets a free one. True if anything changed. */
export function syncBots(trim){
  var want=Math.min(S.bots,botRoom()),changed=false;
  if(G.fill)want=Math.min(want,Math.max(0,G.fill-realPlayers()));   /* quick play: a player takes the place of a bot */
  var bots=Array.from(players.values()).filter(function(p){return p.bot;}).sort(function(a,b){return b.score-a.score;});
  bots.splice(want).forEach(function(b){destroyAvatar(b);players.delete(b.id);changed=true;});
  if(trim)return changed;
  /* cols: every colour in use. seen: those of real players, and of the bots gone through */
  var used=new Set(),cols=new Set(),seen=new Set();
  players.forEach(function(p){used.add(p.name);cols.add(p.col);if(!p.bot)seen.add(p.col);});
  /* there are as many colours as places, so one is always free */
  function freeCol(){return PCOLS.slice(2).concat(PCOLS).find(function(c){return !cols.has(c);})||PCOLS[0];}
  bots.forEach(function(b){
    if(seen.has(b.col)){b.col=freeCol();cols.add(b.col);changed=true;}
    seen.add(b.col);
  });
  var names=shuffled(BOTNAMES.filter(function(n){return !used.has(n);}));
  for(var i=bots.length,k=1;i<want;i++){
    while(players.has('B'+k))k++;
    var b=mkPlayer('B'+k,names.pop()||'Bot '+k,freeCol(),true);
    cols.add(b.col);players.set(b.id,b);changed=true;
  }
  return changed;
}
