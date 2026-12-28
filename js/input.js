/* party2p — input module (split from the original single-file build) */
import {QUICK} from './constants.js';
import {$,now,clamp} from './utils.js';
import {keys,IN,touch,G,CAM,S,isOut} from './state.js';
import {A} from './audio.js';
import {canvas} from './renderer.js';
import {typing} from './sim.js';
import {sendChat} from './events.js';
import {cycleSpectate} from './spectate.js';
import {UI,showScreen,isTouch} from './ui.js';
import {toggleMute,applyName,doJoin,resume} from './wiring.js';

addEventListener('keydown',function(e){
  A.init();A.resume();
  var k=e.key.toLowerCase();
  /* ignore OS key-repeat for discrete actions (mute, pause, chat, spectate…) */
  if(e.repeat&&['m','c','p','escape','enter','q','e','[',']','1','2','3','tab'].indexOf(k)>=0)return;
  if(typing()){
    if(k==='escape'){document.activeElement.blur();e.preventDefault();}
    if(k==='enter'&&document.activeElement===$('chatin')){sendChat($('chatin').value);$('chatin').value='';$('chatin').classList.remove('on');$('chatin').blur();e.preventDefault();}
    if(k==='enter'&&document.activeElement===$('myName')){applyName();$('myName').blur();}
    if(k==='enter'&&document.activeElement===$('joinCode'))$('joinName').focus();
    if(k==='enter'&&document.activeElement===$('joinName'))doJoin();
    return;
  }
  if([' ','tab','arrowup','arrowdown','arrowleft','arrowright'].indexOf(k)>=0)e.preventDefault();
  keys[k]=true;
  if(isOut()&&['q','e','arrowleft','arrowright','[',']'].indexOf(k)>=0){
    cycleSpectate((k==='q'||k==='arrowleft'||k==='[')?-1:1);return;
  }
  if(k==='m'){toggleMute();return;}
  if(k==='c'){CAM.pitch=0;return;}
  if(k==='p'||k==='escape'){
    if(G.screen==='howto'){showScreen(UI.howBack);return;}
    if(G.screen==='graphics'){showScreen(UI.gfxBack);return;}
    if(G.screen==='pause'){resume();return;}
    if(G.screen==='hud'&&['countdown','play'].indexOf(G.phase)>=0){G.paused=true;showScreen('pause');return;}
    return;
  }
  if(k==='enter'&&['hud','lobby','results','podium'].indexOf(G.screen)>=0){
    var ci=$('chatin');ci.classList.add('on');ci.focus();e.preventDefault();return;
  }
  if(G.screen==='hud'&&G.phase==='play'&&!isOut()&&['1','2','3'].indexOf(k)>=0)sendChat(QUICK[+k-1]);
  if(k==='tab')$('scoreboard').classList.add('on');
});
addEventListener('keyup',function(e){
  var k=e.key.toLowerCase();keys[k]=false;
  if(k==='tab')$('scoreboard').classList.remove('on');
});
addEventListener('blur',function(){for(var k in keys)keys[k]=false;IN.dragging=false;});
canvas.addEventListener('pointerdown',function(e){
  A.init();A.resume();
  if(G.screen!=='hud')return;
  if(e.pointerType==='touch'){
    if(e.clientX>innerWidth*.42){touch.lookId=e.pointerId;IN.lastPX=e.clientX;IN.lastPY=e.clientY;}
    return;
  }
  if(!IN.locked&&e.button===0&&!isTouch()&&!isOut()&&canvas.requestPointerLock){try{canvas.requestPointerLock();}catch(err){}}
  IN.dragging=true;IN.lastPX=e.clientX;IN.lastPY=e.clientY;
  if(canvas.setPointerCapture){try{canvas.setPointerCapture(e.pointerId);}catch(err){}}
});
canvas.addEventListener('pointermove',function(e){
  if(IN.locked)return;
  if(e.pointerType==='touch'){
    if(e.pointerId===touch.lookId){
      IN.dragDX+=e.clientX-IN.lastPX;IN.dragDY+=e.clientY-IN.lastPY;
      IN.lastPX=e.clientX;IN.lastPY=e.clientY;IN.dragging=true;
    }
    return;
  }
  if(!IN.dragging)return;
  IN.dragDX+=e.clientX-IN.lastPX;IN.dragDY+=e.clientY-IN.lastPY;
  IN.lastPX=e.clientX;IN.lastPY=e.clientY;
});
/* only the look-finger (or a mouse) may end a look-drag — lifting the
   joystick/jump finger must not cancel an active touch look */
function pointerEnd(e){
  if(e.pointerType==='touch'){if(e.pointerId===touch.lookId){touch.lookId=null;IN.dragging=false;}}
  else IN.dragging=false;
}
addEventListener('pointerup',pointerEnd);
addEventListener('pointercancel',pointerEnd);
document.addEventListener('pointerlockchange',function(){
  var was=IN.locked;IN.locked=document.pointerLockElement===canvas;
  if(IN.locked)IN.lockAt=now();
  else if(was&&now()-IN.lockAt>.5&&G.screen==='hud'&&['countdown','play'].indexOf(G.phase)>=0&&!G.paused&&!isTouch()&&!isOut()){
    G.paused=true;showScreen('pause');
  }
});
document.addEventListener('mousemove',function(e){if(IN.locked){IN.lastMX+=e.movementX||0;IN.lastMY+=e.movementY||0;}});
canvas.addEventListener('wheel',function(e){
  e.preventDefault();
  S.fov=clamp(S.fov+Math.sign(e.deltaY)*3,55,95);
  $('fovRange').value=S.fov;$('fovVal').textContent=Math.round(S.fov);
},{passive:false});
canvas.addEventListener('contextmenu',function(e){e.preventDefault();});
(function(){
  var st=$('stick'),nub=$('nub'),id=null;
  function set(dx,dy){
    var R=44,l=Math.hypot(dx,dy),k=l>R?R/l:1,x=dx*k,y=dy*k;
    nub.style.transform='translate('+x+'px,'+y+'px)';
    touch.mx=x/R;touch.my=y/R;touch.active=true;
  }
  st.addEventListener('pointerdown',function(e){
    id=e.pointerId;try{st.setPointerCapture(e.pointerId);}catch(err){}
    A.init();A.resume();
    var r=st.getBoundingClientRect();set(e.clientX-r.left-66,e.clientY-r.top-66);e.preventDefault();
  });
  st.addEventListener('pointermove',function(e){
    if(e.pointerId!==id)return;
    var r=st.getBoundingClientRect();set(e.clientX-r.left-66,e.clientY-r.top-66);e.preventDefault();
  });
  function end(e){if(e.pointerId!==id)return;id=null;nub.style.transform='';touch.mx=touch.my=0;touch.active=false;}
  st.addEventListener('pointerup',end);st.addEventListener('pointercancel',end);
  $('jumpBtn').addEventListener('pointerdown',function(e){e.preventDefault();touch.jump=true;A.init();A.resume();});
  $('pauseTouch').addEventListener('pointerdown',function(e){e.preventDefault();G.paused=true;showScreen('pause');});
  $('specTouch').addEventListener('pointerdown',function(e){e.preventDefault();cycleSpectate(1);});
})();
