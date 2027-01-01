/* party2p — events module (split from the original single-file build) */
import {isTouch} from './utils.js';
import {PAL,MODES,CAUSE_TEXT,PASS_CD,LAST_FAST,LAST_SEEN,NETV} from './constants.js';
import {G,players,me,winners,mustFinish,CAM,ME,standUp,aliveList,isChaos} from './state.js';
import {crumble,statuePhase,buildArena} from './world.js';
import {lobbyAvatars} from './avatars.js';
import {burst} from './confetti.js';
import {potatoTo,potatoBoom} from './potato.js';
import {NET,netBroadcast,netSend,mergeRoster,takeSettings,joinStatus} from './net.js';
import {applyRound,podiumScene} from './match.js';
import {UI,announce,toast,chatLine,showScreen,refreshLobby,leaveToMenu,exitLock} from './ui.js';
import {A} from './audio.js';
import {soundAt,soundBy} from './ears.js';
import {timeText} from './race.js';
import {rocketEvent} from './race-twist.js';
import {newMatch,payRound,payMatch} from './coins.js';
import {betStart,betEnd} from './bet.js';
import {prizeRound,prizeMatch} from './prizes.js';
import {bestStart,bestKill,bestFinish,settle} from './bests.js';
import {goalsRound} from './goals.js';
import {tallyElim,statsRound} from './stats.js';
import {boardRound} from './board.js';
import {countEvent,joinFail} from './count.js';
import {takeBump} from './bump.js';
import {showKill} from './royale-hud.js';
import {royaleEvent} from './royale.js';
import {crazeEvent} from './craze.js';
import {hillEvent} from './hill.js';
import {rockEvent} from './rocks.js';
import {hostGone} from './handover.js';
import {setTwist} from './twist.js';
import {lightPad} from './lava-twist.js';
import {takeBallot} from './vote.js';
import {matesAlive,teamName} from './teams.js';
import {firstRound,firstDone,firstEnd} from './first.js';
import {hitFx,outFx,lastOne,wonBy,feelRound,resultFx,cheer} from './feel.js';

export function handleEvent(d){
  var p;
  if(d.k==='roundend'||d.k==='podium')NET.last=d;
  switch(d.k){
    case 'round':feelRound();applyRound(d);bestStart();firstRound();break;
    case 'start':newMatch();G.order=d.order;players.forEach(function(q){q.score=0;q.kda=[0,0,0];});betStart();break;
    case 'count':announce(String(d.n),PAL.amber,'count');break;
    case 'go':G.phase='play';announce('GO!',PAL.acid,'go');break;
    case 'tile':crumble(d.i);break;
    case 'pad':lightPad(d.i);break;
    case 'phase':
      G.ph=d.v;statuePhase(G.ph);
      if(d.f){announce('FAKE OUT!',PAL.acid,'go');break;}
      if(d.v===1)announce('TURNING…',PAL.amber,'warn');
      else if(d.v===2)announce('RED LIGHT!',PAL.red,'freeze');
      else announce('GREEN LIGHT!',PAL.acid,'go');
      break;
    case 'tag':
      G.holder=d.id;
      potatoTo(d.id,d.fresh);
      if(d.fresh){G.tt=d.tt||G.tt;G.fuse=G.tt;G.passCd=1.0;announce('FRESH POTATO!',PAL.orange,'tag');}
      else{G.passCd=d.cd||PASS_CD;}
      p=players.get(d.id);
      if(p&&!d.fresh){if(d.from===ME)A.sfx('tag');else soundBy(p,50,function(){A.sfx('tag');},.3);}
      var giver=!d.fresh&&players.get(d.from);
      if(p&&giver){
        var gx=p.rx-giver.rx,gz=p.rz-giver.rz,gl=Math.hypot(gx,gz)||1;
        if(giver.parts)giver.parts.sqV-=1.6;
        hitFx(p,gx/gl,gz/gl,.5,giver);
      }
      if(d.id===ME)announce('YOU HAVE THE POTATO!',PAL.orange);
      else if(p&&d.from===ME)announce('PASSED TO '+p.name.toUpperCase()+'!',PAL.acid);
      else if(p)toast(p.name+(d.fresh?' has a fresh potato!':' caught the potato!'),PAL.orange);
      break;
    case 'boom':
      potatoBoom(d.pos[0],d.pos[1],d.pos[2]);
      p=d.spared&&players.get(d.spared);
      if(p)toast((d.spared===ME?'You were':p.name+' was')+' farthest from the blast and made it!',PAL.acid);
      CAM.shake=1;soundAt(d.pos[0],d.pos[1],d.pos[2],90,function(){A.sfx('boom');},.6);break;
    case 'elim':
      p=players.get(d.id);if(!p)break;
      p.alive=false;p.place=d.place||0;standUp(p);
      var champ=wonBy(d.id);   /* fell after the round was won */
      if(!champ)outFx(p,d.cause,d.by);
      if(G.spectateId===d.id)G.spectateId=null;
      if(d.by===ME&&d.id!==ME)bestKill();
      var helped=tallyElim(d);
      if(d.id===ME){
        settle();
        var by=d.by&&players.get(d.by);
        G.deadCause=(CAUSE_TEXT[d.cause]||'Eliminated')+(by?' by '+by.name:'');
        if(!champ)announce('ELIMINATED!',PAL.red,'dead');
        if(champ);                 /* no sad words for a winner who fell afterwards */
        else if(matesAlive().length)toast('You are out, but your team can still win!',PAL.acid);
        else if(!isTouch())toast('You are out — Q / E switches who you watch',PAL.dim);
        exitLock();
      }else{
        var k=d.by&&players.get(d.by);
        if(helped)toast('ASSIST! You helped '+(k?k.name+' ':'')+'take down '+p.name,PAL.acid,'big');
        else if(d.by===ME&&G.mode==='royale')showKill(p.name,d.cause==='punch');
        else if(k)toast((d.by===ME?'You':k.name)+(d.cause==='punch'?' knocked out ':d.cause==='stock'?' took down ':' shot ')+p.name,d.by===ME?PAL.acid:PAL.dim);
        else toast(p.name+' '+(CAUSE_TEXT[d.cause]||'is out').toLowerCase(),PAL.dim);
      }
      if(G.mode==='tag'&&isChaos()){
        var left=aliveList().length;
        if(left===LAST_FAST)toast(left+' left: everyone runs faster!',PAL.amber);
        if(left===LAST_SEEN)toast(left+' left: nobody can hide now!',PAL.cyan);
      }
      lastOne();
      break;
    case 'finish':
      p=players.get(d.id);if(!p)break;
      p.finished=true;p.place=d.place;if(d.time!=null)p.time=d.time;burst(p.rx,p.ry+1,p.rz,20,PAL.cyan,4,6);
      if(d.place===1)cheer(p,1.2);
      if(d.id===ME)bestFinish(d.time);
      if(mustFinish()){
        var top=G.mode==='lava';
        if(d.id===ME){announce((top?(d.place===1?'FIRST TO THE TOP':'AT THE TOP #'+d.place):'FINISHED #'+d.place)+' · '+timeText(d.time),PAL.acid,'finish');if(!top)CAM.pitch=0;}
        else{toast(p.name+(top?' reached the top #':' finished #')+d.place+' · '+timeText(d.time),PAL.cyan);A.sfx('finish');}
        /* the clock drops when the first one is home; in the race the others always get
           the full time, even if the round clock had less left */
        if(d.place===1){
          G.timer=top?Math.min(G.timer,MODES.lava.last):MODES.race.last;
          if(d.id!==ME)announce(p.name.toUpperCase()+(top?' IS AT THE TOP · ':' IS HOME · ')+MODES[G.mode].last+' SECONDS LEFT!',PAL.red,'warn');
        }
        break;
      }
      if(d.id===ME)announce('SAFE! #'+d.place,PAL.cyan,'finish');
      else{toast(p.name+' reached the goal #'+d.place,PAL.cyan);A.sfx('finish');}
      break;
    case 'roundend':
      G.phase='results';G.reT=6.5;
      d.rows.forEach(function(r){var q=players.get(r[0]);if(q){q.score=r[3];q.place=r[1];}});
      payRound(d.rows,ME);prizeRound(d.rows);settle();goalsRound(d.rows);statsRound(d.rows);boardRound(d.rows);
      UI.resRows=d.rows;UI.resNext=d.nxt;showScreen('results');
      if(d.rows.length){p=players.get(d.rows[0][0]);
        var row=d.rows.find(function(r){return r[0]===ME;});
        var had=resultFx(d.rows),mine=!!row&&row[1]===1;
        if(had)break;                            /* said and played when the last other one went out */
        if(row&&row[4]===-1)announce('DNF · DID NOT FINISH',PAL.red,'lose');
        else if(teamName(p))announce(mine?'YOUR TEAM WINS!':teamName(p)+' TEAM takes the round!',PAL.amber,mine?'win':'round');
        else if(p)announce(mine?'YOU WIN THE ROUND!':p.name+' takes the round!',PAL.amber,mine?'win':'round');}
      break;
    case 'podium':
      G.phase='podium';setTwist('');
      d.rows.forEach(function(r){var q=players.get(r[0]);if(q)q.score=r[1];});
      payMatch(d.rows,ME);betEnd(d.rows);firstDone();
      podiumScene(d.rows);UI.podRows=d.rows;showScreen('podium');prizeMatch(d.rows);A.sfx('win');
      var won=winners(d.rows);p=players.get(won[0]);
      won.forEach(function(id){var q=players.get(id);if(q)cheer(q,3);});
      if(won.length>1)announce('SHARED WIN · '+won.length+' CHAMPIONS',PAL.amber);
      else if(p)announce('CHAMPION · '+p.name,PAL.amber);
      break;
    case 'lobby':
      setTwist('');firstEnd();G.phase='lobby';G.mode='tag';G.ballot=null;G.holder=null;G.spectateId=null;
      buildArena('tag');lobbyAvatars();showScreen('lobby');break;
    case 'roster':mergeRoster(d.roster);NET.bl=Array.isArray(d.bl)?d.bl:[];refreshLobby();if(G.phase==='lobby')lobbyAvatars(true);break;
    case 'vote':takeBallot(d);break;
    case 'set':takeSettings(d.settings);refreshLobby();break;
    case 'shot':case 'hurt':case 'drop':case 'take':case 'inv':if(G.mode==='royale')royaleEvent(d);break;
    case 'grab':case 'toss':case 'stun':rockEvent(d);break;
    case 'craze':if(G.mode==='craze')crazeEvent(d);break;
    case 'king':case 'shove':hillEvent(d);break;
    case 'bump':takeBump(d);break;
    case 'rocket':rocketEvent(d);break;
    case 'chat':chatLine(d.n,d.m);A.sfx('click');break;
    case 'sys':toast(d.msg,d.col||PAL.ink);if(d.ann)announce(d.msg,d.col||PAL.red,'warn');break;
    case 'kicked':
      /* Distinct from 'closed': the host removed this player specifically. Say
         so plainly, and leave before the channel close lands so the generic
         "host closed the party" text cannot overwrite it. */
      toast('The host removed you from the party',PAL.red);
      leaveToMenu();break;
    case 'full':
      joinFail(d.v===undefined?'full':'version');leaveToMenu();
      if(d.v===undefined){toast('That party is full',PAL.red);break;}
      /* v: the party runs another version of the game */
      showScreen('join');
      joinStatus(d.v>NETV?'That party has a newer version of the game. Reload this page to update, then join again. Still not working? Play on the same website as your friend.':
        'That party has an older version of the game. Ask the host to reload the page and host again. Still not working? Play on the same website as your friend.',true);
      break;
    case 'newhost':hostGone(d);break;
    case 'closed':toast('Host closed the party',PAL.red);leaveToMenu();break;
  }
  countEvent(d.k);
}
export function sendChat(m){
  m=(m||'').trim().slice(0,90);if(!m)return;
  var p=me();if(!p)return;
  if(NET.role==='host'){netBroadcast({t:'ev',k:'chat',n:p.name,m:m});handleEvent({k:'chat',n:p.name,m:m});}
  else if(NET.role==='guest'&&NET.hostConn)netSend(NET.hostConn,{t:'ev',k:'chat',m:m});
  else chatLine(p.name,m);
}
