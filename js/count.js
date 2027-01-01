/* party2p — count.js
   Anonymous totals for Josh, to see where players stop: how many open the game, start and finish
   a match, quit a round, or cannot connect. A small program on the web server (C:\Servers\web\stats
   there) adds 1 to today's total and keeps nothing else: no name, no id, no address.

   Nothing is sent, and nothing about it is read or stored, before the player presses YES in the main
   menu. That is what Swedish law asks for statistics (LEK 9:28), also without cookies. NO is as easy
   as YES, and both can be changed under SETTINGS > PRIVACY.
   The game never waits for an answer and says nothing when there is none. A name that is not in the
   server's list is refused: add new ones, and new gamemodes, in server.mjs there first. */
import {G,players} from './state.js';
import {$,isTouch,setText} from './utils.js';
import {quickOn} from './quick.js';
import {A} from './audio.js';
import {fitScreen} from './ui.js';

/* the full address, as the game also runs on other sites. A test server never reaches the real totals */
const HOST=location.hostname,TEST=/^(localhost|127\.0\.0\.1)$/.test(HOST);
const URL_=(TEST?'http://'+HOST+':9103':'https://party2p.hypax.net')+'/api/stats/add';
const YEAR=365*864e5;   /* then the question comes again */

/* The only code that knows where it is kept: {y: 1 yes 0 no, t: when, d: last day here, f: first match:
   0 not yet, 1 started, 2 no longer the first}. Without storage nobody is asked and nothing counted. */
const KEY='party2p.count';
function load(){
  try{
    var s=JSON.parse(localStorage.getItem(KEY));
    if(!s||(s.y!==0&&s.y!==1))return null;
    if(Date.now()-s.t<YEAR)return s;
    localStorage.removeItem(KEY);return null;
  }catch(e){return null;}
}
function save(s){try{localStorage.setItem(KEY,JSON.stringify(s));return localStorage.getItem(KEY)!==null;}catch(e){return false;}}

export function count(k){
  try{
    var s=load();if(!s||!s.y)return;
    fetch(URL_,{method:'POST',body:JSON.stringify({k:k}),keepalive:true,credentials:'omit',referrerPolicy:'no-referrer'}).catch(function(){});
  }catch(e){}
}
/* once a day, on opening the game or starting a match */
function here(){
  var s=load(),t=new Date(),d=t.getFullYear()+'-'+(t.getMonth()+1)+'-'+t.getDate();
  if(!s||!s.y||s.d===d)return;
  var was=s.d;s.d=d;save(s);
  count(isTouch()?'open.phone':'open.pc');if(was)count('open.back');
}
function played(){try{return !!localStorage.getItem('party2p.stats');}catch(e){return true;}}
function answer(y){
  var s=load();
  if(s&&s.y===y){showCount();return;}
  if(!y)save({y:0,t:Date.now()});   /* and forgets the rest */
  else{
    var old=played();
    if(save({y:1,t:Date.now(),f:old?2:0})){if(!old)count('new');here();}
  }
  showCount();
}

/* ---- a match ---- */
var on=false,round='';
function begin(){
  if(on)return;
  on=true;here();
  var real=0,s=load();players.forEach(function(p){if(!p.bot)real++;});
  count('match.'+(quickOn()?'quick':real>1?'party':'solo'));
  if(s&&s.y&&s.f<2){if(!s.f)count('first.start');s.f++;save(s);}
}
/* events.js calls it for every event, after the game has dealt with it */
export function countEvent(k){
  if(k==='start')begin();
  else if(k==='round'){
    begin();   /* joined halfway: no 'start' */
    if(round)count('round.'+round+'.redo');   /* RESTART is not quitting */
    round=G.mode;count('round.'+round+'.start');
  }else if(k==='roundend'){if(round)count('round.'+round+'.end');round='';}
  else if(k==='podium'){
    var s=load();
    if(on&&s&&s.y&&s.f===1){count('first.finish');s.f=2;save(s);}
    on=false;round='';
  }else if(k==='lobby'){on=false;round='';}
}
/* back at the menu: a round that is still open was quit, which the server sees as a start without an end */
export function countMenu(){on=false;round='';}

/* ---- connections: each try ends once, or not at all when the player stops waiting ---- */
var joining=false,hosting=false;
export function joinTry(){joining=true;count('join.try');}
export function joinOk(){if(joining)count('join.ok');joining=false;}
export function joinFail(why){if(joining)count('fail.'+why);joining=false;}
export function hostTry(){hosting=true;count('host.try');}
export function hostOk(){if(hosting)count('host.ok');hosting=false;}
export function hostFail(){if(hosting)count('fail.host');hosting=false;}

/* ---- the question, and the page behind it ---- */
/* only in the main menu, and never on top of an invite from a friend */
export function askCount(){
  var can=false;
  try{can=!!window.localStorage;}catch(e){}
  var box=$('countAsk'),off=!(can&&G.screen==='menu'&&$('friendCall').hidden&&!load());
  if(box.hidden===off)return;
  box.hidden=off;place();
  if(G.screen==='menu')fitScreen();   /* on a phone it takes room from the menu */
}
/* on a PC it stands in the top bar, in the middle or beside it, as long as there is room between the
   name and the buttons. Otherwise (.low) above the menu, which moves down, as on a phone */
function place(){
  var box=$('countAsk');if(box.hidden||isTouch())return;
  var g=document.querySelector('#topbar .spacer').getBoundingClientRect(),w=box.offsetWidth;
  box.classList.toggle('low',g.width<w);
  box.style.left=Math.max(g.left,Math.min(g.right-w,(innerWidth-w)/2))+'px';
}
export function showCount(){
  var s=load();
  setText($('countNow'),!s?'You have not chosen yet. Nothing is counted.':s.y?'You are counted. Thank you!':'You are not counted.');
  $('btnCountYes').setAttribute('aria-pressed',!!s&&!!s.y);$('btnCountNo').setAttribute('aria-pressed',!!s&&!s.y);
  askCount();
}
export function startCount(){
  [['btnAskYes',1],['btnAskNo',0],['btnCountYes',1],['btnCountNo',0]].forEach(function(b){
    $(b[0]).onclick=function(){A.init();A.resume();A.sfx('click');answer(b[1]);};
  });
  here();askCount();
  var see=new ResizeObserver(place);see.observe($('countAsk'));see.observe(document.querySelector('#topbar .spacer'));
  addEventListener('resize',place);
}
