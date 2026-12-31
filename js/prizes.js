/* party2p — prizes: clothes that can't be bought (Josh, 2026-12-31). A gift for the first
   match, four pieces for winning and four sunglasses for a flawless win: first place in every
   round of a match. The clothes themselves: prize-wear.js. What you own: coins.js.
   Every browser counts its own player's wins from the roundend and podium events. */
import {G,S,ME,winners} from './state.js';
import {PAL,MKEYS} from './constants.js';
import {$,el} from './utils.js';
import {ITEMS} from './wear.js';
import {matchCoins,owned,gain} from './coins.js';
import {picture,wearItem} from './shop.js';
import {toast} from './ui.js';

/* so that a win means something (Josh, 2026-12-31: stricter, and nothing to win on Chill):
   this many playing, bots too, and rounds in the match */
export const CROWD=8,LONG=5;
function counts(rows){return S.diff!=='chill'&&rows.length>=CROWD;}
/* how: as shown in the shop. count: what is counted, need: how many of it */
export const PRIZES=[
  {id:'partyhat',how:'Finish your first match',count:'played',need:1},
  {id:'laurel',how:'Win 3 matches',count:'match',need:3},
  {id:'champjacket',how:'Win 15 matches',count:'match',need:15},
  {id:'titlebelt',how:'Win 10 rounds of LAST MAN STANDING',count:'royale',need:10},
  {id:'wingshoes',how:'Win 10 rounds of MAD DASH',count:'race',need:10},
  {id:'roundshades',how:'Flawless win',count:'flawless',need:1},
  {id:'blackshades',how:'3 flawless wins',count:'flawless',need:3},
  {id:'flameshades',how:'Flawless win on Chaos',count:'flawless2',need:1},
  {id:'starshades',how:'Flawless win with all '+MKEYS.length+' gamemodes',count:'flawlessAll',need:1}
];

/* The only code that knows where the counts are kept: {what: how many} */
var KEY='party2p.wins',mem={};   /* mem: for this visit only, when the browser blocks storage */
function load(){
  try{
    var s=localStorage.getItem(KEY);
    if(s===null)return mem;
    var w=JSON.parse(s);return w&&typeof w==='object'?w:{};
  }catch(e){return mem;}
}
function save(w){mem=w;try{localStorage.setItem(KEY,JSON.stringify(w));}catch(e){}}
export function progress(z){return Math.min(z.need,Math.floor(load()[z.count])||0);}

var fresh=[],run=0;   /* earned and not looked at yet; rounds won in a row since the first of this match */
export function prizeReset(){run=0;fresh=[];}
function add(what){
  var w=load();w[what]=(Math.floor(w[what])||0)+1;save(w);
  PRIZES.forEach(function(z){
    if(z.count!==what||owned().indexOf(z.id)>=0)return;
    if(w[what]>=z.need){gain(z.id);fresh.push(z);if(G.phase!=='podium')toast('New prize: '+ITEMS[z.id].name+'! It is in the shop, under PRIZES.',PAL.amber);}
    else toast(ITEMS[z.id].name+': '+w[what]+' of '+z.need+' wins',PAL.dim);
  });
}
/* rows as in the roundend event: [id, place, points, score, time or -1 for a DNF] */
export function prizeRound(rows){
  var r=rows.find(function(q){return q[0]===ME;}),won=!!r&&r[1]===1&&r[4]!==-1&&counts(rows);
  if(G.ridx===0)run=0;
  run=won&&run===G.ridx?run+1:-1;   /* -1: one was lost or missed, so not this match */
  if(won&&PRIZES.some(function(z){return z.count===G.mode;}))add(G.mode);
}
/* rows as in the podium event */
export function prizeMatch(rows){
  if(matchCoins(ME)>0)add('played');   /* nobody else there, or only watched: that was no match */
  if(counts(rows)&&G.order.length>=LONG&&winners(rows).indexOf(ME)>=0){
    add('match');
    if(run===G.order.length){
      toast('FLAWLESS! You won every round.',PAL.amber);
      add('flawless');
      if(S.diff==='chaos')add('flawless2');
      if(new Set(G.order).size>=MKEYS.length)add('flawlessAll');
    }
  }
  run=0;showPrize();
}
/* the card on the podium, one prize at a time */
function showPrize(){
  var z=fresh[0],c=$('prize');c.classList.toggle('on',!!z);c.textContent='';
  if(!z)return;
  var im=el('img'),t=el('div','what'),b=el('div','go'),wear=el('button','btn sm','WEAR IT'),no=el('button','btn sm ghost',fresh.length>1?'NEXT':'LATER');
  im.src=picture(z.id);im.alt='';
  t.append(el('small',null,z.count==='played'?'FIRST MATCH GIFT':'NEW PRIZE'),el('b',null,ITEMS[z.id].name),el('span',null,z.count==='played'?'Thanks for playing!':z.how));
  wear.id='btnWearPrize';
  wear.onclick=function(){wearItem(z.id);fresh.shift();showPrize();};
  no.onclick=function(){fresh.shift();showPrize();};
  b.append(wear,no);c.append(im,t,b);
}
