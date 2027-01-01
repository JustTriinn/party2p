/* party2p — wiring module (split from the original single-file build) */
import {PAL,PCOLS,MKEYS,MODES,CHAOS_BOTS,MANY_BOTS} from './constants.js';
import {$,clamp,el,isTouch,shuffled} from './utils.js';
import {S,G,players,realPlayers,me,inRound,isChaos,allModes,setName} from './state.js';
import {A} from './audio.js';
import {NET,netSend,netShutdown,netEvent,broadcastRoster,broadcastSettings,hostParty,joinParty,joinStatus} from './net.js';
import {cycleSpectate} from './spectate.js';
import {syncBots,botRoom,startMatch} from './match.js';
import {lobbyAvatars,refreshName} from './avatars.js';
import {UI,showScreen,fitScreen,refreshLobby,refreshSound,refreshSettings,refreshGraphics,toast,leaveToMenu,goMenu,renderServers} from './ui.js';
import {watchParties,refreshListing,listOnline} from './lobby.js';
import {renderer,camera,Post,applyPixelRatio} from './renderer.js';
import {setPreset,setOption} from './graphics.js';
import {setVolume,keepVolume,setMusicVol,setSfxVol,setMuted,setFov,setSens,setInvert,setView,setRaw} from './settings.js';
import {openStats} from './stats.js';
import {openBoard,boardMode,boardSolo,pickBoard,pickKind,retryBoard} from './board.js';
import {startFriends} from './friends.js';
import {startCount} from './count.js';
import {openShop,closeShop} from './shop.js';
import {openBet,betLeft} from './bet.js';
import {spinGoals,spinOff} from './goals.js';
import {quickPlay,quickBots,quickCancel} from './quick.js';
import {firstDue,startFirst} from './first.js';
import {invite,copyText} from './invite.js';
import {ON} from './portal.js';

export function applyName(){$('playName').value=setName($('playName').value);}
export function setColor(i){
  S.col=PCOLS[i];var p=me();if(!p)return;
  p.col=PCOLS[i];refreshName(p);
  if(NET.role==='host'){if(G.phase==='lobby')syncBots();broadcastRoster();if(G.phase==='lobby')lobbyAvatars();}
  else if(NET.role==='guest')netSend(NET.hostConn,{t:'ev',k:'setcolor',c:PCOLS[i]});
  refreshLobby();
}
export function toggleMute(){
  A.init();setMuted(!A.muted);refreshSound();
}
export function resume(){G.paused=false;showScreen('hud');}
export function doJoin(){
  var code=$('joinCode').value.trim().toUpperCase();
  if(code.length!==5){joinStatus('Codes are exactly 5 characters, e.g. K7QMX.',true);return;}
  /* only there for someone who came by an invite link and has no name yet */
  if(!$('joinNameField').hidden)$('playName').value=setName($('joinName').value);
  joinParty(code);
}
/* a row of buttons to choose from: pick gets the data-<key> of the one clicked */
function choices(id,key,pick){
  Array.from($(id).children).forEach(function(b){b.onclick=function(){A.sfx('click');pick(b.dataset[key]);};});
}
export function bindUI(){
  var sw=$('swatches');
  PCOLS.forEach(function(c,i){
    var b=el('button','sw');b.style.background=c;b.title='Colour '+(i+1);
    b.onclick=function(){A.sfx('click');setColor(i);};sw.appendChild(b);
  });
  function click(id,fn){var e=$(id);if(e)e.onclick=function(){A.init();A.resume();A.sfx('click');fn();};}
  click('btnQuick',quickPlay);click('btnQuickBots',quickBots);click('btnQuickBack',quickCancel);
  function solo(){if(firstDue(true))startFirst();else hostParty(true);}
  click('btnSolo',solo);
  click('btnHost',function(){hostParty(false);});
  click('btnJoin',function(){
    $('joinNameField').hidden=true;$('joinCode').value='';
    joinStatus('Peer-to-peer over WebRTC. Both players need internet for the handshake; after that game data flows directly between you.');
    showScreen('join');setTimeout(function(){$('joinCode').focus();},80);
  });
  /* the server selector: stopServers is set while the list is being watched */
  var stopServers=null;
  function leaveServers(){
    if(stopServers){stopServers();stopServers=null;}
  }
  function joinServer(code){
    A.init();A.resume();A.sfx('click');
    leaveServers();
    $('joinCode').value=code;$('joinNameField').hidden=true;
    showScreen('join');
    joinParty(code);
  }
  startFriends(joinServer);
  function openFriends(){UI.friendBack=G.phase==='lobby'?'lobby':'menu';showScreen('friends');}
  click('btnFriends',openFriends);click('friendChip',openFriends);
  click('btnFriendsBack',function(){showScreen(UI.friendBack);});
  click('btnServers',function(){
    if(stopServers)stopServers();
    var since=Date.now();
    showScreen('servers');
    stopServers=watchParties(function(list){
      renderServers(list,joinServer,Date.now()-since<3500?'looking':listOnline()?'':'offline');
    });
  });
  click('btnServersBack',function(){leaveServers();goMenu();});
  click('btnServersHost',function(){leaveServers();hostParty(false);});
  click('btnPrivacy',function(){
    S.listed=!S.listed;refreshListing();broadcastSettings();
    toast(S.listed?'Party is PUBLIC — it shows in the SERVER SELECTOR':'Party is CODE ONLY — share the code to invite',PAL.cyan);
  });
  document.querySelectorAll('.mchip').forEach(function(c){
    c.onclick=function(){A.init();A.resume();A.sfx('click');openBoard(c.dataset.mode);showScreen('board');};
  });
  choices('boardTabs','b',pickBoard);choices('boardKind','k',pickKind);
  click('btnBoardRetry',retryBoard);click('btnBoardPlay',function(){if(boardSolo())solo();else quickPlay();});
  click('btnBoardStats',function(){openStats(boardMode());showScreen('stats');});
  click('btnBoardBack',function(){showScreen('menu');});
  click('btnStatsBack',function(){showScreen('board');});
  startCount();
  click('btnAskMore',function(){UI.countBack='menu';showScreen('count');});
  click('btnCount',function(){UI.countBack='settings';showScreen('count');});
  click('btnCountBack',function(){showScreen(UI.countBack);});
  click('btnNews',function(){showScreen('news');});
  click('btnNewsBack',function(){showScreen('menu');});
  function openGoals(){UI.goalBack=G.phase==='lobby'?'lobby':'menu';spinOff();showScreen('goals');}
  $('btnSpin').onclick=function(){A.init();A.resume();A.sfx('click');spinGoals();};
  click('btnGoals',openGoals);click('goalChip',openGoals);
  click('btnGoalsBack',function(){showScreen(UI.goalBack);});
  click('btnHow',function(){UI.howBack='menu';showScreen('howto');});
  click('btnHowBack',function(){showScreen(UI.howBack);});
  click('btnJoinBack',function(){netShutdown();goMenu();});
  click('btnJoinGo',doJoin);
  click('btnStart',function(){startMatch();});
  click('btnLeave',leaveToMenu);
  click('btnInvite',invite);
  click('btnCopy',function(){copyText(NET.code,'Code copied: '+NET.code);});
  /* counted from the number there is now, so that a press always shows */
  function moreBots(by){
    if(G.fill&&by)S.bots=players.size-realPlayers();
    G.fill=0;
    S.bots=clamp(Math.min(S.bots,botRoom())+by,0,botRoom());
    syncBots();broadcastRoster();lobbyAvatars();broadcastSettings();
  }
  click('botsMinus',function(){moreBots(-1);});
  click('botsPlus',function(){moreBots(1);});
  /* what makes a Chaos lobby is its number of bots, so the switch only sets that */
  var before=5;
  choices('lobbySeg','l',function(v){
    var on=v==='chaos';if(on===isChaos())return;
    if(on)before=S.bots;
    S.bots=on?CHAOS_BOTS:Math.min(before,MANY_BOTS-1);moreBots(0);refreshListing();
  });
  click('roundsMinus',function(){S.rounds=clamp(S.rounds-1,1,MKEYS.length);broadcastSettings();});
  click('roundsPlus',function(){S.rounds=clamp(S.rounds+1,1,MKEYS.length);broadcastSettings();});
  /* the first pick replaces the shuffle, more picks join it in that order, and without any it is
     the shuffle again. Every pick gets a round. With VOTE they are what players can vote on. */
  MKEYS.forEach(function(m){
    var b=el('button','',MODES[m].name);b.dataset.mode=m;
    b.onclick=function(){
      A.sfx('click');
      var o=allModes()?[]:S.order.filter(function(q){return q!==m;});
      if(allModes()||S.order.indexOf(m)<0)o.push(m);
      S.order=o.length?o:shuffled(MKEYS);
      if(!S.vote)S.rounds=Math.max(S.rounds,o.length);
      broadcastSettings();
    };
    $('modePicks').appendChild(b);
  });
  /* how the gamemodes come: in the order picked, all of them at random, or by vote (vote.js) */
  choices('orderSeg','o',function(v){
    if(v==='shuffle')S.order=shuffled(MKEYS);
    else if(v==='picked'){
      if(allModes()){toast('Press the gamemodes you want to play',PAL.cyan);return;}
      S.rounds=Math.max(S.rounds,S.order.length);
    }
    S.vote=v==='vote';broadcastSettings();
  });
  choices('twistSeg','t',function(v){S.twists=v==='1';broadcastSettings();});
  click('btnBet',openBet);click('btnBetBack',function(){showScreen('lobby');});
  choices('diffSeg','d',function(v){S.diff=v;broadcastSettings();});
  click('btnReady',function(){var p=me();if(!p)return;p.ready=!p.ready;netSend(NET.hostConn,{t:'ev',k:'ready',v:p.ready});refreshLobby();});
  $('playName').addEventListener('change',applyName);
  click('btnAgain',function(){if(G.first)quickPlay();else startMatch(true);});
  click('btnToLobby',function(){if(NET.role==='host'){syncBots();netEvent('lobby');broadcastRoster();}});
  click('btnPodLeave',leaveToMenu);
  click('btnResume',resume);
  click('btnRestart',function(){if(NET.role==='host'){G.paused=false;startMatch(true);}});
  click('btnPauseHow',function(){UI.howBack='pause';showScreen('howto');});
  click('btnPauseLeave',function(){betLeft();leaveToMenu();});
  click('btnShop',openShop);click('coinChip',openShop);click('btnShopBack',closeShop);
  click('btnSettings',function(){UI.setBack='menu';showScreen('settings');});
  click('btnPauseSettings',function(){UI.setBack='pause';showScreen('settings');});
  click('btnSetBack',function(){showScreen(UI.setBack);});
  choices('setTabs','pane',function(v){UI.setPane=v;refreshSettings();$('scr-settings').scrollTop=0;fitScreen();});
  choices('gfxPreset','p',function(v){setPreset(v);refreshGraphics();});
  document.querySelectorAll('#scr-settings [data-gfx] button').forEach(function(b){
    b.onclick=function(){A.sfx('click');setOption(b.parentNode.dataset.gfx,+b.dataset.v);refreshGraphics();};
  });
  $('resRange').oninput=function(e){$('resVal').textContent=e.target.value;};
  $('resRange').onchange=function(e){setOption('res',+e.target.value/100);refreshGraphics();};
  $('brightRange').oninput=function(e){setOption('bright',+e.target.value);refreshGraphics();};
  $('specPrev').onclick=function(e){e.stopPropagation();A.init();A.resume();cycleSpectate(-1);};
  $('specNext').onclick=function(e){e.stopPropagation();A.init();A.resume();cycleSpectate(1);};
  /* the same three sliders in the settings and in the lobby */
  [['vol',setVolume],['mus',setMusicVol],['sfx',setSfxVol],['lobVol',setVolume],['lobMus',setMusicVol],['lobSfx',setSfxVol]].forEach(function(r){
    var s=$(r[0]+'Range');
    s.oninput=function(){A.init();A.resume();r[1](s.value/100);refreshSound();};
    s.onchange=function(){keepVolume();if(r[1]!==setMusicVol)A.sfx('click');};
    /* a swipe that starts on a lobby slider scrolls the page: put back what the touch moved */
    if(r[0].indexOf('lob')===0){var was;
      s.addEventListener('pointerdown',function(){was=s.value;});
      s.addEventListener('pointercancel',function(){s.value=was;s.oninput();keepVolume();});
    }
  });
  $('sensRange').oninput=function(e){setSens(+e.target.value);$('sensVal').textContent=S.sens.toFixed(2);};
  $('fovRange').oninput=function(e){setFov(+e.target.value);$('fovVal').textContent=Math.round(S.fov);};
  choices('invSeg','i',function(v){setInvert(+v);refreshSettings();});
  choices('rawSeg','r',function(v){setRaw(+v);refreshSettings();});
  choices('viewSeg','w',function(v){setView(+v);refreshSettings();});
  /* phones only, and not on an iPhone that lacks it; hides the browser's bars. CrazyGames has
     its own button and allows no other */
  if(!ON&&isTouch()&&document.fullscreenEnabled){
    $('fsBtn').hidden=false;
    $('fsBtn').onclick=function(){
      var p=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen({navigationUI:'hide'});
      if(p)p.catch(function(){});
    };
  }
  $('muteBtn').onclick=function(){A.init();A.resume();toggleMute();};
  refreshSound();
  $('joinCode').addEventListener('input',function(e){e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);});
  $('chatin').addEventListener('blur',function(){$('chatin').classList.remove('on');});
  addEventListener('resize',onResize);
  addEventListener('orientationchange',function(){setTimeout(onResize,250);});
  document.addEventListener('visibilitychange',function(){
    if(document.hidden&&G.screen==='hud'&&inRound()&&NET.role==='host'&&NET.conns.size===0){G.paused=true;showScreen('pause');}
  });
}
export function onResize(){
  applyPixelRatio();
  renderer.setSize(innerWidth,innerHeight);
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  Post.resize();
  fitScreen();
}
