/* party2p — input module (split from the original single-file build) */
import {QUICK} from './constants.js';
import {$,now,isTouch} from './utils.js';
import {keys,IN,touch,G,S,isOut,inRound} from './state.js';
import {A} from './audio.js';
import {setFov,setView} from './settings.js';
import {canvas} from './renderer.js';
import {typing} from './sim.js';
import {sendChat} from './events.js';
import {cycleSpectate} from './spectate.js';
import {UI,showScreen} from './ui.js';
import {hasRock} from './rocks.js';
import {toggleHelp} from './help.js';
import {hillOn} from './hill.js';
import {givePress} from './give.js';
import {rocketPress,rocketReady} from './race-twist.js';
import {royaleAct,stockKey,setAim,aiming} from './royale.js';
import {bagOpen,setBag,toggleBag,bagFreed} from './royale-bag.js';
import {mouseEvent,mouseParts,mouseReset,mouseLock} from './mouse.js';
import {toggleMute,applyName,doJoin,resume} from './wiring.js';

/* screens where Escape does what their own button does */
const BACK={friends:'btnFriendsBack',count:'btnCountBack',bet:'btnBetBack',servers:'btnServersBack',join:'btnJoinBack',quick:'btnQuickBack'};
addEventListener('keydown',function(e){
  A.init();A.resume();
  var k=e.key.toLowerCase();
  if(e.shiftKey&&/^Digit[1-3]$/.test(e.code)&&!typing())k=e.code.slice(5);   /* sprinting: Shift turns 1 into ! */
  /* ignore OS key-repeat for discrete actions (mute, pause, chat, spectate…) */
  if(e.repeat&&['m','p','v','h','escape','enter','q','e','t','[',']','1','2','3','tab'].indexOf(k)>=0)return;
  if(typing()){
    if(k==='escape'){document.activeElement.blur();e.preventDefault();}
    if(k==='enter'&&document.activeElement===$('chatin')){sendChat($('chatin').value);$('chatin').value='';$('chatin').classList.remove('on');$('chatin').blur();e.preventDefault();}
    if(k==='enter'&&document.activeElement===$('playName')){applyName();$('playName').blur();}
    if(k==='enter'&&document.activeElement===$('joinCode')){if($('joinNameField').hidden)doJoin();else $('joinName').focus();}
    if(k==='enter'&&document.activeElement===$('joinName'))doJoin();
    return;
  }
  if([' ','tab','arrowup','arrowdown','arrowleft','arrowright'].indexOf(k)>=0&&document.activeElement.type!=='range')e.preventDefault();
  keys[k]=true;
  if(isOut()&&['q','e','arrowleft','arrowright','[',']'].indexOf(k)>=0){
    cycleSpectate((k==='q'||k==='arrowleft'||k==='[')?-1:1);return;
  }
  if(k==='m'){toggleMute();return;}
  if(k==='v'&&G.screen==='hud'&&!isOut()){setView(!S.view);A.sfx('switch');return;}
  if(k==='h'&&G.screen==='hud'&&!isTouch()){toggleHelp();return;}
  if(k==='escape'&&bagOpen){setBag(false,true);return;}
  if(k==='p'||k==='escape'){
    setBag(false,false);
    if(G.screen==='howto'){showScreen(UI.howBack);return;}
    if(G.screen==='stats'){showScreen('board');return;}
    if(G.screen==='board'){showScreen('menu');return;}
    if(G.screen==='news'){showScreen('menu');return;}
    if(G.screen==='goals'){showScreen(UI.goalBack);return;}
    if(G.screen==='settings'){showScreen(UI.setBack);return;}
    if(G.screen==='shop'){showScreen(UI.shopBack);return;}
    if(G.screen==='pause'){resume();return;}
    var back=k==='escape'&&BACK[G.screen];if(back){$(back).click();return;}
    if(G.screen==='hud'&&inRound()){G.paused=true;showScreen('pause');return;}
    return;
  }
  if(k==='enter'&&['hud','lobby','vote','results','podium'].indexOf(G.screen)>=0){
    var ci=$('chatin');ci.classList.add('on');ci.focus();e.preventDefault();return;
  }
  if(k==='e'&&G.mode==='tag'&&G.screen==='hud'){if(!e.repeat)givePress();return;}
  if(k==='e'&&rocketReady()&&G.screen==='hud'){rocketPress();return;}
  if(k==='t'&&armed()){if(!e.repeat)toggleBag();return;}
  if(k==='x'&&armed()){if(!e.repeat)stockKey();return;}
  if(armed()){
    var act={r:'reload',q:'next',e:'swap',f:'heal','1':'slot','2':'slot'}[k];
    if(act){if(!e.repeat)royaleAct(act,k==='2'?1:0);return;}
  }
  if(G.screen==='hud'&&G.phase==='play'&&!isOut()&&['1','2','3'].indexOf(k)>=0)sendChat(QUICK[+k-1]);
  if(k==='tab'&&G.screen==='hud')$('scoreboard').classList.add('on');
});
addEventListener('keyup',function(e){
  var k=e.key.toLowerCase();keys[k]=false;
  if(k==='tab')$('scoreboard').classList.remove('on');
});
/* playing LAST MAN STANDING, and not out */
function armed(){return G.mode==='royale'&&G.screen==='hud'&&G.phase==='play'&&!isOut();}
addEventListener('blur',function(){$('scoreboard').classList.remove('on');IN.fire=false;setAim(false);for(var k in keys)keys[k]=false;IN.dragging=false;touchEnd();});
canvas.addEventListener('pointerdown',function(e){
  A.init();A.resume();
  if(G.screen!=='hud')return;
  if(e.pointerType==='touch'){
    if(!isOut()&&e.clientX<innerWidth*.45){if(touch.moveId===null)stickStart(e);}
    else lookStart(e);
    return;
  }
  if(bagOpen&&e.pointerType!=='touch')setBag(false,false);     /* a click beside it closes it */
  if(!IN.locked&&e.button===0&&!isTouch()&&!isOut())mouseLock();
  IN.dragging=true;IN.lastPX=e.clientX;IN.lastPY=e.clientY;
  if(canvas.setPointerCapture){try{canvas.setPointerCapture(e.pointerId);}catch(err){}}
});
canvas.addEventListener('pointermove',function(e){
  if(IN.locked){mouseParts(e);return;}
  if(e.pointerType==='touch'){
    if(e.pointerId===touch.moveId)stickMove(e);else lookMove(e);
    return;
  }
  if(!IN.dragging)return;
  IN.dragDX+=e.clientX-IN.lastPX;IN.dragDY+=e.clientY-IN.lastPY;
  IN.lastPX=e.clientX;IN.lastPY=e.clientY;
});
/* only the look-finger (or a mouse) may end a look-drag — lifting the
   joystick/jump finger must not cancel an active touch look */
function pointerEnd(e){
  if(e.pointerType==='touch'){
    if(e.pointerId===touch.lookId){touch.lookId=null;IN.dragging=false;}
    if(e.pointerId===touch.moveId)stickEnd();
  }
  else IN.dragging=false;
}
addEventListener('pointerup',pointerEnd);
addEventListener('pointercancel',pointerEnd);
document.addEventListener('pointerlockchange',function(){
  var was=IN.locked;IN.locked=document.pointerLockElement===canvas;
  mouseReset();
  if(IN.locked)IN.lockAt=now();
  else if(bagFreed())return;
  else if(was&&now()-IN.lockAt>.5&&G.screen==='hud'&&inRound()&&!G.paused&&!isTouch()&&!isOut()){
    G.paused=true;showScreen('pause');
  }
});
document.addEventListener('mousemove',function(e){if(IN.locked)mouseEvent(e);});
/* mouse buttons only count once the mouse is caught, so the click that catches it
   does not fire a shot */
document.addEventListener('mousedown',function(e){
  if(!IN.locked||!(armed()||hasRock()||hillOn()))return;
  if(e.button===0)IN.fire=true;
  if(e.button===2&&armed())setAim(true);
});
document.addEventListener('mouseup',function(e){if(e.button===0)IN.fire=false;if(e.button===2)setAim(false);});
var wheelAt=0;
canvas.addEventListener('wheel',function(e){
  e.preventDefault();
  if(armed()){if(now()-wheelAt>.25){wheelAt=now();royaleAct('next');}return;}
  setFov(S.fov+Math.sign(e.deltaY)*3);
},{passive:false});
canvas.addEventListener('contextmenu',function(e){e.preventDefault();});
/* ---------------- touch ----------------
   The stick is wherever the left thumb lands and trails it when it slides too far;
   the rest of the screen looks around, the jump button included. */
var STICK_R=48,STICK_DEAD=9,TOUCH_LOOK=1.9; /* a phone swipe is short, so it turns further than a mouse */
var stick=$('stick'),nub=$('nub'),stickX=0,stickY=0;
function stickStart(e){touch.moveId=e.pointerId;stickX=e.clientX;stickY=e.clientY;stickMove(e);}
function stickMove(e){
  var dx=e.clientX-stickX,dy=e.clientY-stickY,l=Math.hypot(dx,dy),far=l-STICK_R*1.35;
  if(far>0){stickX+=dx/l*far;stickY+=dy/l*far;dx-=dx/l*far;dy-=dy/l*far;l-=far;}
  var k=l>STICK_R?STICK_R/l:1,box=$('touch').getBoundingClientRect();
  stick.style.left=(stickX-box.left-stick.offsetWidth/2)+'px';stick.style.top=(stickY-box.top-stick.offsetHeight/2)+'px';stick.style.bottom='auto';
  nub.style.transform='translate('+dx*k+'px,'+dy*k+'px)';
  touch.active=l>STICK_DEAD;touch.sprint=l>=STICK_R*.92;
  touch.mx=dx*k/STICK_R;touch.my=dy*k/STICK_R;
  stick.classList.toggle('run',touch.sprint);
}
function stickEnd(){
  touch.moveId=null;touch.mx=touch.my=0;touch.active=touch.sprint=false;
  stick.style.left=stick.style.top=stick.style.bottom=nub.style.transform='';stick.classList.remove('run');
}
function lookStart(e){if(touch.lookId!==null)return;touch.lookId=e.pointerId;IN.lastPX=e.clientX;IN.lastPY=e.clientY;}
function lookMove(e){
  if(e.pointerId!==touch.lookId)return;
  IN.dragDX+=(e.clientX-IN.lastPX)*TOUCH_LOOK;IN.dragDY+=(e.clientY-IN.lastPY)*TOUCH_LOOK;
  IN.lastPX=e.clientX;IN.lastPY=e.clientY;IN.dragging=true;
}
/* the browser does not always report a lifted finger after an app switch */
function touchEnd(){stickEnd();touch.lookId=null;touch.jumpHeld=false;touch.fire=touch.crouch=false;setAim(false);}
(function(){
  var j=$('jumpBtn');
  j.addEventListener('pointerdown',function(e){
    e.preventDefault();A.init();A.resume();
    touch.jumpT=.15;touch.jumpHeld=true;
    if(e.pointerType==='touch')lookStart(e);
  });
  j.addEventListener('pointermove',lookMove);
  ['pointerup','pointercancel','lostpointercapture'].forEach(function(t){j.addEventListener(t,function(){touch.jumpHeld=false;});});
  /* fire works like jump: hold it, and drag the same thumb to aim */
  var f=$('fireBtn');
  f.addEventListener('pointerdown',function(e){
    e.preventDefault();A.init();A.resume();touch.fire=true;
    if(e.pointerType==='touch')lookStart(e);
  });
  f.addEventListener('pointermove',lookMove);
  ['pointerup','pointercancel','lostpointercapture'].forEach(function(t){f.addEventListener(t,function(){touch.fire=false;});});
  [['giveBtn',givePress],['rocketBtn',rocketPress],['aimBtn',function(){setAim(!aiming);}],['duckBtn',function(){touch.crouch=!touch.crouch;}],['healBtn',function(){royaleAct('heal');}],['bagBtn',toggleBag],['stockBtn',stockKey],
    ['gunBtn',function(){royaleAct($('gunBtn').textContent==='TAKE'?'swap':'next');}]].forEach(function(b){
    $(b[0]).addEventListener('pointerdown',function(e){e.preventDefault();A.init();A.resume();b[1]();});
  });
  $('pauseTouch').addEventListener('click',function(){G.paused=true;showScreen('pause');});
  /* no magnifier, text selection or page gestures while playing */
  [canvas,j,f,$('giveBtn'),$('rocketBtn'),$('duckBtn'),$('aimBtn'),$('bagBtn'),$('healBtn'),$('gunBtn'),$('stockBtn')].forEach(function(n){n.addEventListener('touchstart',function(e){if(G.screen==='hud')e.preventDefault();},{passive:false});});
  document.addEventListener('visibilitychange',function(){if(document.hidden)touchEnd();});
})();
/* Keep a phone's screen on: watching or waiting in the lobby involves no touching,
   and a host whose screen turns off drops the whole party. */
(function(){
  if(!isTouch()||!navigator.wakeLock)return;
  var lock=null,busy=false;
  function hold(){
    if(document.hidden||busy||(lock&&!lock.released))return;
    busy=true;
    navigator.wakeLock.request('screen').then(function(l){lock=l;busy=false;},function(){busy=false;});
  }
  addEventListener('pointerdown',hold);document.addEventListener('visibilitychange',hold);
})();
