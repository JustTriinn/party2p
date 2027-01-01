/* party2p — loop module (split from the original single-file build) */
import {PAL,DIFFS} from './constants.js';
import {now,clamp,lerp,angLerp,rnd,pick,$,setText,setStyle} from './utils.js';
import {onlineTick} from './online.js';
import {friendsTick} from './friends.js';
import {S,G,CAM,players,me,aliveList,partList,beans,IN,ME,inRound} from './state.js';
import {NET,netSend,netBroadcast,netEvent,netShutdown,joinStatus,removeGuest} from './net.js';
import {beginRound} from './match.js';
import {countVotes,voteClock} from './vote.js';
import {joinFail} from './count.js';
import {simMe,simBots,hostModes,issuePotato} from './sim.js';
import {tileFx,padFx,trackFx,updatePadColors,lavaPlane,lavaU,beacon,beaconRing} from './world.js';
import {avatarUpdate} from './avatars.js';
import {potatoUpdate} from './potato.js';
import {confettiUpdate,burst} from './confetti.js';
import {DECOR} from './decor.js';
import {Post,lavaLight,canvas} from './renderer.js';
import {cameraUpdate} from './camera.js';
import {updateLighting} from './lighting.js';
import {watchQuality,settled,GFX} from './graphics.js';
import {CROWD,crowdDraw} from './crowd.js';
import {UI,updateHUD,updateFps,showScreen,exitLock} from './ui.js';
import {resolveSpectate} from './spectate.js';
import {addTotals} from './coins.js';
import {shopTick} from './shop.js';
import {royaleMe,royaleTick,royaleSnap} from './royale.js';
import {raceClock} from './race.js';
import {raceTwistTick} from './race-twist.js';
import {firstTick} from './first.js';
import {hillTick,hillSnap} from './hill.js';
import {hillFx} from './hill-look.js';
import {giveTick} from './give.js';
import {rocksTick,rocksDraw,rockMask} from './rocks.js';
import {raceFx} from './race-look.js';
import {crazeTick} from './craze.js';
import {bestTick} from './bests.js';
import {twistPace} from './twist.js';
import {rushTick,rushing,rushHeat} from './lava-twist.js';
import {crazeFx} from './craze-look.js';
import {feelTick} from './feel.js';
import {royaleFx} from './royale-look.js';
import {musicUpdate} from './music.js';
import {stepsTick} from './ears.js';
import {slideTick} from './slide.js';
import {moving,hostGone,hello} from './handover.js';
import {playing} from './portal.js';

var prevT=performance.now();
export function frame(){
  requestAnimationFrame(frame);
  var t=performance.now(),raw=(t-prevT)/1000,dt=Math.min(raw,.05);prevT=t;IN.dtGlobal=dt;
  /* The arena behind the menus is dimmed and hardly moves. On a phone every other frame is enough
     there, which keeps it cooler; the buttons and lists don't wait for it. */
  var easy=CROWD&&FULL.indexOf(G.screen)<0&&settled();
  if(!easy)watchQuality(raw);
  updateFps(raw);
  try{tick(dt);}catch(err){console.error(err);}
  if(easy&&(skip=!skip))return;
  if(CROWD)crowdDraw(GFX.o.refl);
  Post.render();
}
var FULL=['hud','podium','shop'],skip=false;
function tick(dt){
  var soloPause=moving()||(G.paused&&NET.role==='host'&&NET.conns.size===0),gdt=dt*DIFFS[S.diff].tempo*twistPace();
  if(NET.role==='guest'){
    /* netShutdown() flips role to 'off', so this branch only runs while a peer id is
       reserved and an attempt is really in flight — never after a handled failure. */
    if(!NET.welcomed){
      G.joinT-=dt;
      if(G.joinT<=0){G.joinT=.7;netSend(NET.hostConn,hello());}
      /* Backstop only. net.js owns the give-up decision: it runs up to three
         direct attempts (each with its own ICE watchdog) and then the relay
         fallback. A 20s timer here used to fire mid-attempt and kill the join
         before the relay was ever tried. */
      if(now()-G.lastHost>90){
        joinFail('route');
        /* Prefer the attempt-level diagnosis written by net.js (it knows whether a
           route was found, the code was wrong, or retries were exhausted). This
           watchdog only fires when that flow stalled silently. */
        var why=NET.diag==='code not found'?'the party code is wrong or that party already closed':
                NET.diag==='unsupported browser'?'this browser cannot do WebRTC data channels':
                NET.diag==='relay route'?'the host has not opened the relay route yet (reload it and host again)':
                NET.diag==='relay failed'?'neither a direct route nor the relay route reached the host — the host tab must stay open on the party screen':
                NET.diag==='failed'?NET.lastError||'every connection route failed':
                (NET.diag==='relay ready'||NET.diag==='public address found'||NET.diag==='linked')?'the host tab stopped responding (reload it and host again)':
                'a firewall or carrier NAT is blocking peer-to-peer — same-Wi-Fi works because peers never leave the LAN, and across the internet a relay is needed';
        joinStatus('No answer from the host — most likely '+why+'. Re-check the 5-letter code, keep both tabs open, then try again (or switch to a mobile hotspot). Solo Practice always works.',true);
        netShutdown();showScreen('join');
      }
    }else if(!moving()&&now()-G.lastHost>(NET.relay&&NET.relay.guest?22:8))hostGone();
  }
  if(NET.role==='host'){
    NET.conns.forEach(function(conn,id){
      var p=players.get(id);
      /* A relay guest can legitimately go quiet for ~10s while its broker socket
         reconnects, so that path needs more room than a direct link. */
      var idle=conn._relay?22:9;
      if(p&&now()-p.last>idle){try{conn.close();}catch(err){}removeGuest(conn);}
    });
  }
  if(G.phase==='countdown'&&!soloPause){
    G.cd-=gdt;if(G.mode==='race')raceClock(gdt);
    var n=Math.max(0,Math.ceil(G.cd));
    if(n!==G.countN&&n>0){G.countN=n;if(NET.role==='host')netEvent('count',{n:n});}
    simMe(gdt);
    if(NET.role==='host'&&G.cd<=0){
      netEvent('go');
      if(G.mode==='tag'){var a=aliveList();if(a.length)issuePotato(pick(a).id);}
    }else if(NET.role==='guest'&&G.cd<-.6)G.phase='play';
  }else if(G.phase==='play'&&!soloPause){
    if(G.mode==='race')raceClock(gdt);
    simMe(gdt);players.forEach(function(p){p.low=lerp(p.low,p.cr?1:0,clamp(gdt*13,0,1));});
    slideTick();stepsTick(gdt);rocksTick(gdt);giveTick(gdt);crazeTick(gdt);bestTick(gdt);raceTwistTick(gdt);firstTick(gdt);
    if(G.mode==='hill')hillTick(gdt);
    if(G.mode==='royale'){royaleTick(gdt);royaleMe(gdt);}
    if(NET.role==='host'){
      G.timer-=gdt;simBots(gdt);hostModes(gdt);
      G.snapT-=dt;
      if(G.snapT<=0&&NET.conns.size){
        G.snapT=1/15;
        var ps=partList().map(function(p){
          var fl=(p.alive?1:0)|(p.finished?2:0)|(G.holder===p.id?4:0)|(clamp(Math.round(p.speed),0,31)<<3)|(p.tum>0?256:0)|(p.cr<<9)|(p.rock?2048:0);
          return [p.id,+p.x.toFixed(2),+p.y.toFixed(2),+p.z.toFixed(2),+p.yaw.toFixed(1),fl];
        });
        var st={};
        if(G.mode==='freeze')st.ph=G.ph;
        if(G.mode==='tag'){st.h=G.holder;st.et=+G.fuse.toFixed(1);st.pc=+G.passCd.toFixed(2);st.rk=rockMask();}
        if(G.mode==='tile')st.sd=G.sudden;
        if(G.mode==='race')st.rt=+G.raceT.toFixed(3);
        if(G.mode==='hill')st.hl=hillSnap();
        if(G.mode==='royale')st.ry=royaleSnap();
        if(G.mode==='lava'){st.lh=+G.lavaH.toFixed(2);st.lt=+G.lavaT.toFixed(2);}
        netBroadcast({t:'snap',ps:ps,st:st,tm:+G.timer.toFixed(1)});
      }
    }else{
      G.timer-=gdt;G.psT-=dt;
      var p=me();
      if(G.psT<=0&&NET.hostConn&&p){
        G.psT=1/20;
        netSend(NET.hostConn,{t:'ps',p:[+p.x.toFixed(2),+p.y.toFixed(2),+p.z.toFixed(2)],y:+p.yaw.toFixed(1),m:+(Math.atan2(p.vx,p.vz)*180/Math.PI).toFixed(1),g:p.grounded?1:0,k:p.tum>0?1:0,s:+p.speed.toFixed(1),c:p.cr});
      }
      var k=clamp(dt*12,0,1);
      players.forEach(function(q){
        if(q.id===ME)return;
        if((G.mode==='race'||G.mode==='hill')&&Math.hypot(q.tx-q.x,q.tz-q.z)>(G.mode==='hill'?14:7)){q.x=q.tx;q.y=q.ty;q.z=q.tz;} /* back at the start */
        q.x=lerp(q.x,q.tx,k);q.y=lerp(q.y,q.ty,k);q.z=lerp(q.z,q.tz,k);
        q.yaw=angLerp(q.yaw,q.tyaw,k);
      });
      if(G.mode==='tag')G.passCd-=gdt;
    }
  }else if(G.phase==='results'||G.phase==='vote'){
    if(!soloPause)G.reT-=dt;
    voteClock();
    var host=NET.role==='host';
    setText($('resNext'),host?(UI.resNext?'Next round':'Final results')+' in '+Math.max(0,Math.ceil(G.reT))+'…':'Waiting for the host…');
    if(host){
      if(G.reT<=0){
        if(G.ridx+1<G.order.length){countVotes(++G.ridx);beginRound();}
        else{
          /* on equal points a real player goes before a bot; winners() in state.js says who shares the win */
          var rows=partList().sort(function(a,b){return b.score-a.score||a.bot-b.bot||a.id.localeCompare(b.id);})
            .map(function(p){return [p.id,p.score];});
          netEvent('podium',{rows:addTotals(rows)});
        }
      }
    }
  }
  if(inRound()){
    var mp=me();
    if(mp&&mp.alive&&!mp.spec){G.camTarget=mp.id;G.spectateId=null;}
    else{
      var w=resolveSpectate();
      G.camTarget=w?w.id:null;
      if(document.pointerLockElement===canvas)exitLock();
    }
  }else{G.camTarget=null;}
  if(G.phase==='menu'){
    var nb=Math.max(1,beans.length);
    beans.forEach(function(b,i){
      var a=now()*.35+i*Math.PI*2/nb,r=6+Math.sin(now()*.7+i)*1.5;
      var nx=Math.sin(a)*r,nz=Math.cos(a)*r;
      b.speed=3;b.yaw=Math.atan2(nx-b.x,nz-b.z)*180/Math.PI;
      b.x=nx;b.z=nz;
      avatarUpdate(b,dt);
    });
  }
  players.forEach(function(p){avatarUpdate(p,dt);});shopTick(dt);
  tileFx(soloPause?0:gdt);   /* tiles must not fall while the game is paused */
  padFx(soloPause?0:gdt);rushTick();
  trackFx(gdt);feelTick(dt);confettiUpdate(dt);
  DECOR.forEach(function(d){d.ang+=d.spin*dt;d.m.rotation.y=d.ang;d.m.position.y=d.y+Math.sin(now()*.5+d.bob)*(d.amp==null?.3:d.amp);});
  lavaU.uTime.value=now()%3600;
  if(G.mode==='lava'&&lavaPlane){
    /* a LAVA RUSH goes too fast to run behind on */
    G.lavaH=lerp(G.lavaH,G.lavaTarget,clamp(dt*(rushing()?20:6),0,1));lavaU.uHot.value=rushHeat();
    lavaPlane.position.y=lavaU.uLava.value=G.lavaH;
    lavaLight.position.set(0,G.lavaH+3,0);lavaLight.intensity=2.6+4*rushHeat();
    updatePadColors();
    if(beacon){beacon.material.opacity=.22+Math.sin(now()*2.4)*.12;beacon.rotation.y+=dt*.6;}
    if(beaconRing){beaconRing.material.opacity=.26+Math.sin(now()*2.4+1)*.14;beaconRing.rotation.z+=dt*.5;}
    if(Math.random()<dt*(10+40*rushHeat()))burst(rnd(-15,15),G.lavaH+.1,rnd(-15,15),3,PAL.orange,1.6,3.2);
  }else lavaLight.intensity=0;
  cameraUpdate(dt);potatoUpdate(dt);rocksDraw();royaleFx(soloPause?0:gdt);raceFx();crazeFx(soloPause?0:gdt);hillFx(dt);updateLighting();
  if(G.screen==='hud')updateHUD();
  else{setStyle($('vig'),'opacity',0);CAM.red=0;setStyle($('bumpRed'),'opacity',0);$('deadBanner').classList.remove('on');}
  musicUpdate();playing(G.screen==='hud'&&inRound());
}
/* The watchdogs in tick() are driven purely by incoming traffic, and ps/snap only
   flow during a round, so an idle party needs this to stay connected. It runs on
   its own timer because a browser stops drawing frames while the tab is hidden:
   from tick(), switching tabs to share the code dropped everyone within 9s. */
function keepAlive(){
  if(NET.role==='guest'){if(NET.welcomed&&NET.hostConn)netSend(NET.hostConn,{t:'hb'});}
  else if(NET.role==='host')netBroadcast({t:'hb'});
}
/* A hidden tab draws no frames, so in a party the round would stand still for
   everyone while the host looks at another tab, and a hidden guest's bean would
   hang in the air where its floor fell away. Until the tab is back, a worker keeps
   time instead, because browsers slow a hidden page's own timers to one a second.
   Nothing is drawn. Phones suspend the whole page, which no timer survives. */
var ticker=null;
function hiddenTick(){
  if(!document.hidden)return;
  onlineTick();friendsTick();
  var t=performance.now(),left=Math.min((t-prevT)/1000,1);prevT=t;
  /* solo play is paused; and the last guest may leave while we are away */
  if(!(NET.role==='guest'?NET.welcomed:NET.conns.size))return;
  for(;left>.001;left-=.05){
    IN.dtGlobal=Math.min(left,.05);
    try{tick(IN.dtGlobal);}catch(err){console.error(err);}
  }
}
function onVisibility(){
  if(!document.hidden){if(ticker){ticker.terminate();ticker=null;}return;}
  if(ticker||NET.role==='off')return;
  try{
    var url=URL.createObjectURL(new Blob(['setInterval(function(){postMessage(0);},33);'],{type:'text/javascript'}));
    ticker=new Worker(url);URL.revokeObjectURL(url);ticker.onmessage=hiddenTick;
  }catch(e){ /* no workers here: once a second is still better than nothing */
    var id=setInterval(hiddenTick,250);ticker={terminate:function(){clearInterval(id);}};
  }
}
export function startLoop(){
  prevT=performance.now();requestAnimationFrame(frame);setInterval(keepAlive,2000);
  document.addEventListener('visibilitychange',onVisibility);
}
