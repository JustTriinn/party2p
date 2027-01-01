/* party2p — board.js
   The leaderboards: rounds won this week, per gamemode and OVERALL, behind the gamemodes on the
   main menu. They are kept by a small program on the web server (C:\Servers\web\board there).
   Everything else in the game is without a server, and this never holds it up: a round is
   reported once in the background, and when nobody answers only this page says so.

   WITH PLAYERS: a round counts when the games of two players report the same result, and each
   says that the other's row is theirs. So only rounds with another real player count, and nobody
   can add a win for somebody else. Sent: gamemode, result, your name, the hashed ids that party
   members see of each other (p.who), and a random key that proves an id is yours.
   SOLO, a board of its own: a round where all the others are bots. Nobody can confirm it, so a
   made-up one is possible; the server limits how many count. A win is worth one point for each
   bot beaten, x2 on Classic and x3 on Chaos (the server's SOLO_X). */
import {MODES} from './constants.js';
import {G,ME,S,CID,players} from './state.js';
import {$,el,setText} from './utils.js';
import {h36} from './relay.js';
import {cleanName} from './clean.js';
import {roundRun} from './bests.js';

/* the full address, as the game also runs on other sites. A test server never reaches the real boards */
const HOST=location.hostname,TEST=/^(localhost|127\.0\.0\.1)$/.test(HOST);
const BASE=(TEST?'http://'+HOST+':9100':'https://party2p.hypax.net')+'/api/board/';
const FRESH=15000;   /* ms a board is shown again without asking */

/* only this browser has it. Without storage: for this visit only, like CID */
var KEY='party2p.boardkey',mine='';
function myKey(){
  try{mine=localStorage.getItem(KEY)||mine;}catch(e){}
  if(!/^[0-9a-f]{32}$/.test(mine)){
    mine=Array.from(crypto.getRandomValues(new Uint8Array(16)),function(b){return b.toString(16).padStart(2,'0');}).join('');
    try{localStorage.setItem(KEY,mine);}catch(e){}
  }
  return mine;
}
/* as plain text, so that a browser on another site need not ask first */
function post(what,body){
  var stop=new AbortController(),t=setTimeout(function(){stop.abort();},7000);
  return fetch(BASE+what,{method:'POST',body:body,signal:stop.signal,credentials:'omit',referrerPolicy:'no-referrer'}).then(function(r){
    if(!r.ok)throw r.status;
    return r.json();
  }).finally(function(){clearTimeout(t);});
}

/* no answer gets one more try, within the two minutes the server waits; refused is refused */
function report(what,body){
  seen={};
  post(what,body).catch(function(e){
    if(typeof e==='number'&&e<500)return;
    setTimeout(function(){post(what,body).catch(function(){});},15000);
  });
}
/* rows as in the roundend event; the server takes only the first five values of each */
export function boardRound(rows){
  try{
    var run=roundRun(),me=h36(CID),real=[];
    /* sent: a player who comes back between two rounds gets the same event again */
    if(!run||run.sent||G.first||!rows.some(function(r){return r[0]===ME;}))return;
    rows.forEach(function(r){
      var p=players.get(r[0]),w=r[0]===ME?me:p&&!p.bot&&p.who;
      if(w&&(r[0]===ME||w!==me))real.push([r[0],w]);
    });
    var alone=rows.length>1&&rows.every(function(r){var p=players.get(r[0]);return r[0]===ME||!!(p&&p.bot);});
    if(real.length<2&&!alone)return;
    run.sent=true;
    var body={v:1,mode:G.mode,i:G.ridx,rows:rows.map(function(r){return r.slice(0,5);}),me:ME,w:me,k:myKey(),n:S.name};
    /* once: the second try of a report must not count again */
    if(alone){body.d=S.diff;body.once=Math.random().toString(36).slice(2,12)||'0';}
    else body.p=real;
    report(alone?'solo':'round',JSON.stringify(body));
  }catch(e){console.warn('leaderboard',e);}
}

var home='royale',open='royale',seen={},asked=0;   /* home: the gamemode pressed; open: that one, or 'all'; seen: {board: {t, d}} */
var KIND='party2p.boardsolo',solo=false;           /* the board looked at last, SOLO or not */
try{solo=localStorage.getItem(KIND)==='1';}catch(e){}
function shown(){return (solo?'solo ':'')+open;}
export function openBoard(mode){home=open=mode;}
export function boardMode(){return home;}
export function boardSolo(){return solo;}
export function pickBoard(v){open=v==='all'?'all':home;showBoard();}
export function pickKind(v){
  solo=v==='solo';
  try{localStorage.setItem(KIND,solo?'1':'0');}catch(e){}
  showBoard();
}
export function retryBoard(){delete seen[shown()];showBoard();}

function num(v){return Number.isFinite(v)&&v>0?Math.floor(v):0;}
function line(cls,cells){
  var r=el('div','brow'+(cls?' '+cls:''));
  cells.forEach(function(c){r.appendChild(el('span',null,c));});
  return r;
}
function player(r,me){
  var w=num(r.wins),n=num(r.rounds),at=num(r.place);
  return line((me?'me':'')+(at&&at<4?' p'+at:''),
    [at?String(at):'–',cleanName(String(r.name).slice(0,14))+(me?' (you)':''),
      (solo?num(r.points):w).toLocaleString('en-US'),solo?w.toLocaleString('en-US'):n?Math.round(w/n*100)+'%':'–']);
}
/* SOLO says how it is scored */
function note(){return solo?'A win gives 1 point per bot beaten, ×2 on Classic, ×3 on Chaos.':'Rounds won this week.';}
function left(ends){
  var h=(ends-Date.now())/3600e3;
  if(!(h>0&&h<=168))return '';
  return ' Starts over in '+(h>=48?Math.floor(h/24)+' days':h>=24?'1 day':h>=2?Math.floor(h)+' hours':'less than 2 hours')+'.';
}
/* in place of the rows: a heading, a line, and a button */
function say(head,text,btn){
  $('boardList').replaceChildren();$('boardMe').replaceChildren();$('boardMe').hidden=true;
  $('boardSay').hidden=false;setText($('boardHead'),head);setText($('boardText'),text);
  $('btnBoardPlay').hidden=btn!=='play';$('btnBoardRetry').hidden=btn!=='retry';
  setText($('btnBoardPlay'),solo?'PLAY SOLO':'QUICK PLAY');
}
function draw(d){
  var top=Array.isArray(d.top)?d.top.slice(0,50):[],me=d.me;
  var what=open==='all'?'a round':MODES[open].name;
  setText($('boardNote'),note()+left(d.ends));
  if(!top.length)say('First place is free',solo?'Nobody has won '+what+' against bots this week yet. Play SOLO, win a round, and your name is here.'
    :'Nobody has won '+what+' this week yet. Win a round with a friend or another real player in the match, and your name is here. Rounds with only bots count on SOLO.','play');
  else{
    $('boardSay').hidden=true;
    $('boardList').replaceChildren(line('bhead',['#','Player'].concat(solo?['Points','Wins']:['Won','Win rate'])),...top.map(function(r){return player(r,r.me===true);}));
    $('boardList').scrollTop=0;
  }
  $('boardMe').replaceChildren(me?player(me,true):el('p',null,'You are not on this board yet. '+(solo?'Win a round alone against bots.':'Rounds with at least one other real player count.')));
  $('boardMe').hidden=!top.length&&!me;
}
/* showScreen calls it */
export function showBoard(){
  var which=open,key=shown(),turn=++asked,all=which==='all',old=seen[key];
  $('scr-board').dataset.mode=home;
  $('boardIcon').replaceChildren(document.querySelector('.mchip[data-mode='+home+'] svg').cloneNode(true));
  $('boardIcon').hidden=all;$('boardAll').hidden=!all;
  setText($('boardName'),all?'OVERALL':MODES[home].name);
  Array.from($('boardTabs').children).forEach(function(b){
    var on=(b.dataset.b==='all')===all;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);
    if(b.dataset.b!=='all')setText(b,MODES[home].name);
  });
  Array.from($('boardKind').children).forEach(function(b){
    var on=(b.dataset.k==='solo')===solo;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);
  });
  if(old&&Date.now()-old.t<FRESH)return draw(old.d);
  setText($('boardNote'),note());
  say('','Loading…');
  post('top',JSON.stringify({mode:which,w:h36(CID),solo:solo||undefined})).then(function(d){
    /* a server without SOLO would answer with the other board */
    if(!d||typeof d!=='object'||(solo&&d.solo!==true))throw 0;
    seen[key]={t:Date.now(),d:d};
    if(turn===asked&&G.screen==='board')draw(d);
  }).catch(function(){
    if(turn===asked&&G.screen==='board')say('No answer from the leaderboard','You can still play as usual. Your own stats are here too.','retry');
  });
}
