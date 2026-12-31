/* party2p — LAST MAN STANDING inventory: which attachment goes on which gun.
   T (BAG on phones) opens it. The round goes on: you can still walk, but the mouse is free
   to click with, so no looking or shooting. Pick a gun, click what you found to put it on,
   click it again (or its slot on the gun) to take it off. It sits on one gun at a time. Everything shown comes from the
   tables in attach.js. */
import {$,isTouch,setText} from './utils.js';
import {G,IN,touch,me,isOut} from './state.js';
import {GUNS,royaleAct,setAim} from './royale.js';
import {KINDS,ATTACH,AKEYS,onGun,fits} from './attach.js';
import {ICON} from './royale-hud.js';
import {exitLock} from './ui.js';
import {mouseLock} from './mouse.js';
import {canvas} from './renderer.js';
import {A} from './audio.js';

/* 24 x 24 */
var ICONS={
  dot:'M3 3h18v14h-5v4H8v-4H3zM6 6v8h12V6zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  x3:'M4 7h4v2h7V6h6v10h-6v-3H8v2H4zM9 14h2v4H9zM13 14h2v4h-2z',
  x6:'M1 7h4v2h11V5h7v12h-7v-4H5v2H1zM7 14h2v4H7zM13 14h2v4h-2zM9 5h3v3H9z',
  vgrip:'M4 4h16v4h-5v11a3 3 0 0 1-6 0V8H4z',
  agrip:'M2 5h20v4h-5L8 19H3l6-10H2z',
  laser:'M2 8h9v8H2zM11 10h3v4h-3zM15 11h8v2h-8z',
  sil:'M1 10h5v4H1zM7 7h15a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H7zM10 9v6h1.5V9zM14 9v6h1.5V9zM18 9v6h1.5V9z',
  heavy:'M12 1c4 3 5 6 5 10H7c0-4 1-7 5-10zM7 13h10v6H7zM6 21h12v2H6z',
  knock:'M2 7h7v10H2zM11 4l3 0 4 8-4 8h-3l4-8zM17 4h3l4 8-4 8h-3l4-8z',
  rapid:'M14 1L4 14h6l-2 9 12-14h-7z',
  leech:'M12 1c4 6 7 9 7 14a7 7 0 0 1-14 0c0-5 3-8 7-14zM11 11v3H8v2h3v3h2v-3h3v-2h-3v-3z',
  bigmag:'M6 2h10v3H6zM7 6h9c0 5 1 9 3 13l-8 2C8 17 7 12 7 6zM11 22l9-2 1 2-9 2z'
};
export var bagOpen=false;
/* tiles in the order of KINDS */
var ORDER=Object.keys(KINDS),SHOW=AKEYS.slice().sort(function(a,b){return ORDER.indexOf(ATTACH[a].kind)-ORDER.indexOf(ATTACH[b].kind);}),WIDE=4;
var gun=0,cur=0,drawn='',freed=false,had=false;

function canOpen(){
  var p=me();return G.mode==='royale'&&G.phase==='play'&&G.screen==='hud'&&!G.paused&&!isOut()&&!!(p&&p.r&&p.alive);
}
/* back = catch the mouse again when closing */
export function setBag(open,back){
  if(open===bagOpen||(open&&!canOpen()))return;
  bagOpen=open;$('bag').classList.toggle('on',open);
  if(open){
    setAim(false);IN.fire=touch.fire=false;IN.dragging=false;
    gun=cur=me().r.cur;drawn='';drawBag();
    had=document.pointerLockElement===canvas;
    if(had){freed=true;exitLock();}
  }else if(back&&had&&!isTouch()&&!freed)mouseLock();
  if(open||back)A.sfx('switch');
}
export function toggleBag(){setBag(!bagOpen,true);}
/* The mouse came loose. True when that was the inventory and not the player, who gets the
   pause menu. The browser reports it a little late: closed again by then, catch it back. */
export function bagFreed(){
  if(!freed)return false;
  freed=false;if(!bagOpen&&canOpen())mouseLock();
  return true;
}
function icon(k){return '<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="'+ICONS[k]+'"/></svg>';}
function gunCard(s,i){
  if(!s)return '<div class="bagGun none"><b>EMPTY</b></div>';
  /* only the kinds that have something for this gun */
  var slots=ORDER.filter(function(kind){return AKEYS.some(function(k){return ATTACH[k].kind===kind&&fits(k,s.g);});}).map(function(kind){
    var k=onGun(s,kind);
    return '<button class="bagSlot'+(k?' full':'')+'" data-off="'+kind+'" data-gun="'+i+'">'+(k?icon(k):'<u>+</u>')+'<span>'+(k?ATTACH[k].tag:KINDS[kind].name)+'</span></button>';
  }).join('');
  return '<div class="bagGun'+(i===gun?' sel':'')+'" data-gun="'+i+'"><b>'+GUNS[s.g].name+(i===cur?' <i>IN HAND</i>':'')+'</b><svg viewBox="0 0 64 24" fill="currentColor" aria-hidden="true"><path d="'+ICON[s.g]+'"/></svg><div class="bagSlots">'+slots+'</div></div>';
}
function tile(k,s,o){
  var a=ATTACH[k],on=onGun(s,a.kind)===k,ok=!!s&&fits(k,s.g);
  /* on the other gun: a click moves it over */
  var there=onGun(o,a.kind)===k?'On your '+GUNS[o.g].name.toLowerCase():'';
  return '<button class="bagTile'+(on?' on':ok?'':' no')+'" data-put="'+k+'">'+icon(k)+'<b>'+a.name+'</b><span>'+
    (on?'ON THIS GUN':there?there+(ok?', '+(isTouch()?'tap':'click')+' to move it here':''):ok?a.info:'Fits: '+a.on.map(function(g){return GUNS[g].name.toLowerCase();}).join(', '))+'</span></button>';
}
/* every frame while it is open; the page is only touched when something changed */
export function drawBag(){
  if(!bagOpen)return;
  if(!canOpen()){setBag(false,false);return;}
  var r=me().r;
  if(r.cur!==cur){cur=r.cur;gun=cur;}
  if(!r.slots[gun]&&r.slots[1-gun])gun=1-gun;
  var found=SHOW.filter(function(k){return r.sc[k];});
  var key=JSON.stringify([gun,cur,r.slots.map(function(s){return s&&[s.g,s.at];}),found]);
  if(key===drawn)return;
  drawn=key;
  $('bagGuns').innerHTML=r.slots.map(gunCard).join('');
  var tiles=found.map(function(k){return tile(k,r.slots[gun],r.slots[1-gun]);});
  while(tiles.length<WIDE||tiles.length%WIDE)tiles.push('<div class="bagTile none"></div>');
  $('bagGrid').innerHTML=tiles.join('');
  var T=isTouch()?'Tap':'Click',s=r.slots[gun];
  setText($('bagTip'),!found.length?'Nothing found yet. Scopes, grips, lasers, silencers and magazines lie around the island.':!s?'Pick up a gun first to put these on.':
    T+' an attachment to put it on the '+GUNS[s.g].name.toLowerCase()+', again to take it off.');
}
/* the mouse on press, like the other buttons in a round: a redraw between press and release
   would swallow a click. A finger only when it lifts, because it may be there to scroll */
$('bag').addEventListener('pointerdown',function(e){if(e.pointerType!=='touch'&&!e.button)press(e);});
$('bag').addEventListener('click',function(e){if(isTouch()&&e.pointerType!=='mouse')press(e);});
function press(e){
  e.preventDefault();A.init();A.resume();
  var t=e.target.closest('[data-put],[data-off],[data-gun],#bagX'),p=me();
  if(!t||!p||!p.r)return;
  if(t.id==='bagX'){setBag(false,true);return;}
  if(t.dataset.gun)gun=+t.dataset.gun;
  if(t.dataset.off)royaleAct('fit',[gun,t.dataset.off,'']);
  if(t.dataset.put){
    var k=t.dataset.put,kind=ATTACH[k].kind;
    royaleAct('fit',[gun,kind,onGun(p.r.slots[gun],kind)===k?'':k]);
  }
  drawBag();
}
$('bag').addEventListener('contextmenu',function(e){e.preventDefault();});
