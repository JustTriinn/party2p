/* party2p — lifetime stats of each gamemode, on the page behind its icon on the main menu, and
   the assists and K / D / A of LAST MAN STANDING.
   Lifetime stats are only of this browser's own player and are never sent. A round counts when it
   ends, with anyone else in it, bots too, on any difficulty; knockouts and damage count at once.
   Assists: the host names the helpers in the 'elim' event (as), so everyone counts the same.
   p.kda = [knockouts, deaths, assists] of each player in this match; those of one round are in
   the kit (p.r.kills, p.r.helps). */
import {MODES} from './constants.js';
import {G,ME,players} from './state.js';
import {$,el,setText} from './utils.js';
import {roundRun,bestText} from './bests.js';
import {timeText} from './race.js';

/* The only code that knows where they are kept: {mode: {name: total}}. Names: n rounds, w wins,
   t seconds lasted, fin finishes, ft their seconds, floor, held (hill), k, d, a, dmg (royale) */
var KEY='party2p.stats',mem={};   /* mem: for this visit only, when the browser blocks storage */
function load(){
  try{
    var s=localStorage.getItem(KEY);
    if(s===null)return mem;
    s=JSON.parse(s);return s&&typeof s==='object'?s:{};
  }catch(e){return mem;}
}
function add(mode,what){
  var s=load(),m=s[mode]=s[mode]||{};mem=s;   /* read again each time: another tab may have saved too */
  Object.keys(what).forEach(function(k){m[k]=+((+m[k]||0)+what[k]).toFixed(1);});
  try{localStorage.setItem(KEY,JSON.stringify(s));}catch(e){}
}
export function addDamage(n){if(n>0&&isFinite(n))add('royale',{dmg:Math.round(n)});}
/* rows as in the roundend event */
export function statsRound(rows){
  var run=roundRun(),mine=rows.find(function(r){return r[0]===ME;});
  /* tallied: a player who comes back between two rounds gets the same event again */
  if(!run||run.tallied||!mine||rows.length<2)return;
  run.tallied=true;
  var m=run.mode,v={n:1,w:mine[1]===1&&mine[4]!==-1?1:0};
  if(m==='tile'||m==='tag')v.t=run.t;
  else if(m==='craze')v.floor=run.floor;
  else if(m==='hill')v.held=run.held;
  else if(m!=='royale'&&run.time!==null){v.fin=1;v.ft=run.time;}
  add(m,v);
}

/* someone is out, on every client. True when I helped */
export function tallyElim(d){
  var p=players.get(d.id),k=d.by&&d.by!==d.id&&players.get(d.by),helped=false;
  if(G.mode!=='royale'||!p)return false;
  p.kda[1]++;
  if(k){k.kda[0]++;if(k.r)k.r.kills++;}
  (Array.isArray(d.as)?d.as:[]).forEach(function(id){
    var q=players.get(id);if(!q||q===k||q===p)return;
    q.kda[2]++;if(q.r)q.r.helps++;
    if(id===ME)helped=true;
  });
  /* alone without bots there is nobody to lose to */
  if(d.id===ME&&G.starters>1)add('royale',{d:1});
  if(k&&k.id===ME)add('royale',{k:1});
  if(helped)add('royale',{a:1});
  return helped;
}
/* from a roster: only three whole numbers, they end up on screen */
export function goodKda(v,old){
  return Array.isArray(v)&&v.length===3&&v.every(function(n){return Number.isInteger(n)&&n>=0;})?v.slice():old;
}
/* the scoreboard has these from the first last man standing round of the match on */
export function hasKda(){return G.order.slice(0,G.ridx+1).indexOf('royale')>=0;}

/* 75 -> 1:15, and hours when there are any */
function long(sec){
  var h=Math.floor(sec/3600),m=Math.floor(sec/60)%60,r=Math.floor(sec%60);
  return h?h+'h '+m+'m':m+':'+String(r).padStart(2,'0');
}
var open='royale';
export function openStats(mode){open=mode;}
/* the page of one gamemode; showScreen calls it */
export function showStats(){
  var m=open,s=load()[m]||{},n=function(k){return Math.max(0,+s[k]||0);},all=function(k){return Math.floor(n(k)).toLocaleString('en-US');};
  function avg(k,by,f){return n(by)?f(n(k)/n(by)):'–';}
  function one(v){return v.toFixed(1);}
  var list=[['Rounds',all('n')],['Wins',all('w')],['Win rate',avg('w','n',function(v){return Math.round(v*100)+'%';})]].concat(
    m==='royale'?[['Damage',all('dmg')],['Knockouts',all('k')],['Deaths',all('d')],['Assists',all('a')],['K/D',(n('k')/Math.max(1,n('d'))).toFixed(2)]]:
    m==='tile'||m==='tag'?[['Time survived',long(n('t'))],['Average',avg('t','n',long)]]:
    m==='craze'?[['Floors reached',all('floor')],['Average floor',avg('floor','n',one)]]:
    m==='hill'?[['Crown time',long(n('held'))],['Average',avg('held','n',long)]]:
    [['Finished',all('fin')],['Average time',avg('ft','fin',timeText)]]);
  var page=$('scr-stats'),icon=document.querySelector('.mchip[data-mode='+m+'] svg'),best=bestText(m);
  page.dataset.mode=m;$('statIcon').replaceChildren(icon.cloneNode(true));
  setText($('statName'),MODES[m].name);
  $('statList').dataset.n=list.length;
  $('statList').replaceChildren(...list.map(function(r){
    var c=el('div','stat');c.append(el('b',null,r[1]),el('span',null,r[0]));return c;}));
  $('statBest').hidden=!best;setText($('statBest'),'Personal best: '+best);
  setText($('statNote'),Object.keys(s).length?'Your lifetime stats in this browser, with players and bots.':'Nothing counted yet. Play a round and it shows up here.');
}
addEventListener('storage',function(e){if((e.key===KEY||e.key===null)&&G.screen==='stats')showStats();});
