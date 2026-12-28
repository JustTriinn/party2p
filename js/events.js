/* party2p — events module (split from the original single-file build) */
import {PAL,CAUSE_TEXT,PASS_CD,BACK_BLOCK} from './constants.js';
import {G,S,players,me,CAM,ME} from './state.js';
import {crumble,statuePhase,buildArena} from './world.js';
import {lobbyAvatars} from './avatars.js';
import {burst} from './confetti.js';
import {potatoTo,potatoBoom} from './potato.js';
import {NET,netBroadcast,netSend,mergeRoster,takeSettings} from './net.js';
import {applyRound,podiumScene} from './match.js';
import {UI,announce,toast,chatLine,showScreen,refreshLobby,leaveToMenu,exitLock} from './ui.js';
import {A} from './audio.js';

export function handleEvent(d){
  var p;
  switch(d.k){
    case 'round':applyRound(d);break;
    case 'start':G.order=d.order;players.forEach(function(q){q.score=0;});break;
    case 'count':announce(String(d.n),PAL.amber,'count');break;
    case 'go':G.phase='play';announce('GO!',PAL.acid,'go');break;
    case 'tile':crumble(d.i);break;
    case 'phase':
      G.ph=d.v;statuePhase(G.ph);
      if(d.v===1)announce('TURNING…',PAL.amber,'warn');
      else if(d.v===2)announce('RED LIGHT!',PAL.red,'freeze');
      else announce('GREEN LIGHT!',PAL.acid,'go');
      break;
    case 'tag':
      G.holder=d.id;
      potatoTo(d.id,d.fresh);
      if(d.fresh){G.tt=d.tt||G.tt;G.fuse=G.tt;G.prevHolder=null;G.backT=0;G.passCd=1.0;announce('FRESH POTATO!',PAL.orange,'tag');}
      else{G.prevHolder=d.from||G.prevHolder;G.backT=BACK_BLOCK;G.passCd=PASS_CD;A.sfx('tag');}
      p=players.get(d.id);
      if(d.id===ME)announce('YOU HAVE THE POTATO!',PAL.orange);
      else if(p&&d.from===ME)announce('PASSED TO '+p.name.toUpperCase()+'!',PAL.acid);
      else if(p)toast(p.name+(d.fresh?' has a fresh potato!':' caught the potato!'),PAL.orange);
      break;
    case 'boom':
      potatoBoom(d.pos[0],d.pos[1],d.pos[2]);
      CAM.shake=1;A.sfx('boom');break;
    case 'elim':
      p=players.get(d.id);if(!p)break;
      p.alive=false;p.place=d.place||0;
      burst(p.rx,p.ry+1,p.rz,26,d.cause==='lava'?PAL.orange:p.col,5,7);
      if(G.spectateId===d.id)G.spectateId=null;
      if(d.id===ME){
        G.deadCause=CAUSE_TEXT[d.cause]||'Eliminated';
        announce('ELIMINATED!',PAL.red,'dead');CAM.shake=Math.max(CAM.shake,.7);
        toast('You are out — Q / E switches who you watch',PAL.dim);
        exitLock();
      }else{
        toast(p.name+' '+(CAUSE_TEXT[d.cause]||'is out').toLowerCase(),PAL.dim);
        A.sfx(d.cause==='lava'?'splash':'pop');
      }
      break;
    case 'finish':
      p=players.get(d.id);if(!p)break;
      p.finished=true;p.place=d.place;burst(p.rx,p.ry+1,p.rz,20,PAL.cyan,4,6);
      if(G.mode==='lava'){
        announce(d.id===ME?'FIRST TO THE TOP!':p.name.toUpperCase()+' REACHED THE TOP!',d.id===ME?PAL.acid:PAL.orange,'finish');break;
      }
      if(d.id===ME)announce('SAFE! #'+d.place,PAL.cyan,'finish');
      else{toast(p.name+' reached the goal #'+d.place,PAL.cyan);A.sfx('finish');}
      break;
    case 'roundend':
      G.phase='results';G.reT=6.5;
      d.rows.forEach(function(r){var q=players.get(r[0]);if(q){q.score=r[3];q.place=r[1];}});
      UI.resRows=d.rows;UI.resNext=d.nxt;showScreen('results');
      if(d.rows.length){p=players.get(d.rows[0][0]);if(p)announce(p.name+' takes the round!',PAL.amber,'win');}
      break;
    case 'podium':
      G.phase='podium';
      d.rows.forEach(function(r){var q=players.get(r[0]);if(q)q.score=r[1];});
      podiumScene(d.rows);UI.podRows=d.rows;showScreen('podium');A.sfx('win');
      if(d.rows.length){p=players.get(d.rows[0][0]);if(p)announce('CHAMPION · '+p.name,PAL.amber);}
      break;
    case 'lobby':
      G.phase='lobby';G.mode='tag';G.holder=null;G.spectateId=null;
      buildArena('tag');lobbyAvatars();showScreen('lobby');refreshLobby();break;
    case 'roster':mergeRoster(d.roster);refreshLobby();if(G.phase==='lobby')lobbyAvatars();break;
    case 'set':takeSettings(d.settings);refreshLobby();break;
    case 'chat':chatLine(d.n,d.m);A.sfx('click');break;
    case 'sys':toast(d.msg,d.col||PAL.ink);if(d.ann)announce(d.msg,d.col||PAL.red,'warn');break;
    case 'kicked':
      /* Distinct from 'closed': the host removed this player specifically. Say
         so plainly, and leave before the channel close lands so the generic
         "host closed the party" text cannot overwrite it. */
      toast('The host removed you from the party',PAL.red);
      leaveToMenu();break;
    case 'closed':toast('Host closed the party',PAL.red);leaveToMenu();break;
  }
}
export function sendChat(m){
  m=(m||'').trim().slice(0,90);if(!m)return;
  var p=me();if(!p)return;
  if(NET.role==='host'){netBroadcast({t:'ev',k:'chat',n:p.name,m:m});handleEvent({k:'chat',n:p.name,m:m});}
  else if(NET.role==='guest'&&NET.hostConn)netSend(NET.hostConn,{t:'ev',k:'chat',m:m});
  else chatLine(p.name,m);
}
