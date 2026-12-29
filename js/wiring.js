/* party2p — wiring module (split from the original single-file build) */
import {PAL,PCOLS,MKEYS,CHAOS_BOTS,MANY_BOTS} from './constants.js';
import {$,clamp,el} from './utils.js';
import {S,G,me,inRound,isChaos} from './state.js';
import {A} from './audio.js';
import {NET,netSend,netShutdown,netEvent,broadcastRoster,broadcastSettings,hostParty,joinParty,joinStatus} from './net.js';
import {cycleSpectate} from './spectate.js';
import {syncBots,botRoom,startMatch} from './match.js';
import {lobbyAvatars,refreshName} from './avatars.js';
import {UI,showScreen,fitScreen,isTouch,refreshLobby,refreshSound,refreshSettings,refreshGraphics,toast,leaveToMenu,goMenu,renderRandom} from './ui.js';
import {watchParties,pickRandom,refreshListing} from './lobby.js';
import {renderer,camera,Post,applyPixelRatio} from './renderer.js';
import {setPreset,setOption} from './graphics.js';
import {setVolume,keepVolume,setMusicVol,setSfxVol,setMuted,setFov,setSens,setInvert,setView,setRaw} from './settings.js';
import {openShop,closeShop} from './shop.js';

export function applyName(){
  var v=$('myName').value.trim().slice(0,14);if(!v)return;
  S.name=v;var p=me();if(!p)return;
  p.name=v;refreshName(p);
  if(NET.role==='host'){broadcastRoster();if(G.phase==='lobby')lobbyAvatars();}
  else if(NET.role==='guest')netSend(NET.hostConn,{t:'ev',k:'setname',n:v});
}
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
  var nm=$('joinName').value.trim().slice(0,14);if(nm)S.name=nm;
  joinParty(code);
}
export function bindUI(){
  var sw=$('swatches');
  PCOLS.forEach(function(c,i){
    var b=el('button','sw');b.style.background=c;b.title='Colour '+(i+1);
    b.onclick=function(){A.sfx('click');setColor(i);};sw.appendChild(b);
  });
  function click(id,fn){var e=$(id);if(e)e.onclick=function(){A.init();A.resume();A.sfx('click');fn();};}
  click('btnSolo',function(){hostParty(true);});
  click('btnHost',function(){hostParty(false);});
  click('btnJoin',function(){
    $('joinName').value=S.name;$('joinCode').value='';
    joinStatus('Peer-to-peer over WebRTC. Both players need internet for the handshake; after that game data flows directly between you.');
    showScreen('join');setTimeout(function(){$('joinCode').focus();},80);
  });
  var stopRandom=null;
  function closeRandom(){if(stopRandom){stopRandom();stopRandom=null;}}
  function joinFromRandom(code){
    var nm=$('randName').value.trim().slice(0,14);if(nm)S.name=nm;
    closeRandom();
    $('joinCode').value=code;$('joinName').value=S.name;
    showScreen('join');
    joinParty(code);
  }
  click('btnRandom',function(){
    $('randName').value=S.name;
    showScreen('random');
    closeRandom();
    stopRandom=watchParties(function(list){renderRandom(list,joinFromRandom);});
  });
  click('btnRandomBack',function(){closeRandom();goMenu();});
  click('btnRandomGo',function(){
    var p=pickRandom();
    if(!p){toast('No open parties right now — try again in a moment',PAL.amber);return;}
    joinFromRandom(p.code);
  });
  click('btnPrivacy',function(){
    S.listed=!S.listed;refreshListing();refreshLobby();
    toast(S.listed?'Party is PUBLIC — it can appear in JOIN RANDOM':'Party is CODE ONLY — share the code to invite',PAL.cyan);
  });
  click('btnHow',function(){UI.howBack='menu';showScreen('howto');});
  click('btnHowBack',function(){showScreen(UI.howBack);});
  click('btnJoinBack',function(){netShutdown();goMenu();});
  click('btnJoinGo',doJoin);
  click('btnStart',function(){startMatch();});
  click('btnStartAny',function(){startMatch(true);});
  click('btnLeave',leaveToMenu);
  click('btnCopy',function(){
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(NET.code).then(function(){toast('Code copied: '+NET.code,PAL.acid);},function(){toast('Select the code and copy it manually',PAL.amber);});
    }else toast('Select the code and copy it manually',PAL.amber);
  });
  /* counted from the number there is now, so that a press always shows */
  function moreBots(by){
    S.bots=clamp(Math.min(S.bots,botRoom())+by,0,botRoom());
    syncBots();broadcastRoster();lobbyAvatars();broadcastSettings();
  }
  click('botsMinus',function(){moreBots(-1);});
  click('botsPlus',function(){moreBots(1);});
  /* what makes a Chaos lobby is its number of bots, so the switch only sets that */
  var before=5;
  Array.prototype.forEach.call($('lobbySeg').children,function(b){b.onclick=function(){
    var on=b.dataset.l==='chaos';A.sfx('click');if(on===isChaos())return;
    if(on)before=S.bots;
    S.bots=on?CHAOS_BOTS:Math.min(before,MANY_BOTS-1);moreBots(0);refreshListing();
  };});
  click('roundsMinus',function(){S.rounds=clamp(S.rounds-1,1,MKEYS.length);broadcastSettings();});
  click('roundsPlus',function(){S.rounds=clamp(S.rounds+1,1,MKEYS.length);broadcastSettings();});
  click('btnShuffle',function(){S.order=MKEYS.slice().sort(function(){return Math.random()-.5;});broadcastSettings();});
  Array.prototype.forEach.call($('diffSeg').children,function(b){b.onclick=function(){A.sfx('click');S.diff=b.dataset.d;broadcastSettings();};});
  click('btnReady',function(){var p=me();if(!p)return;p.ready=!p.ready;netSend(NET.hostConn,{t:'ev',k:'ready',v:p.ready});refreshLobby();});
  $('myName').addEventListener('change',applyName);
  $('myName').addEventListener('blur',applyName);
  click('btnAgain',function(){startMatch(true);});
  click('btnToLobby',function(){if(NET.role==='host'){syncBots();netEvent('lobby');broadcastRoster();}});
  click('btnPodLeave',leaveToMenu);
  click('btnResume',resume);
  click('btnRestart',function(){if(NET.role==='host'){G.paused=false;startMatch(true);}});
  click('btnPauseHow',function(){UI.howBack='pause';showScreen('howto');});
  click('btnPauseLeave',leaveToMenu);
  click('btnShop',openShop);click('coinChip',openShop);click('btnShopBack',closeShop);
  click('btnSettings',function(){UI.setBack='menu';showScreen('settings');});
  click('btnPauseSettings',function(){UI.setBack='pause';showScreen('settings');});
  click('btnSetBack',function(){showScreen(UI.setBack);});
  Array.prototype.forEach.call($('setTabs').children,function(b){
    b.onclick=function(){A.sfx('click');UI.setPane=b.dataset.pane;refreshSettings();$('scr-settings').scrollTop=0;fitScreen();};
  });
  Array.prototype.forEach.call($('gfxPreset').children,function(b){b.onclick=function(){A.sfx('click');setPreset(b.dataset.p);refreshGraphics();};});
  Array.prototype.forEach.call(document.querySelectorAll('#scr-settings [data-gfx] button'),function(b){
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
  });
  $('sensRange').oninput=function(e){setSens(+e.target.value);$('sensVal').textContent=S.sens.toFixed(2);};
  $('fovRange').oninput=function(e){setFov(+e.target.value);$('fovVal').textContent=Math.round(S.fov);};
  Array.prototype.forEach.call($('invSeg').children,function(b){b.onclick=function(){A.sfx('click');setInvert(+b.dataset.i);refreshSettings();};});
  Array.prototype.forEach.call($('rawSeg').children,function(b){b.onclick=function(){A.sfx('click');setRaw(+b.dataset.r);refreshSettings();};});
  Array.prototype.forEach.call($('viewSeg').children,function(b){b.onclick=function(){A.sfx('click');setView(+b.dataset.w);refreshSettings();};});
  /* phones only, and not on an iPhone that lacks it; hides the browser's bars */
  if(isTouch()&&document.fullscreenEnabled){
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
