/* party2p — coins: what a player earns, and where it is kept.
   Every mode ends in the same roundend and podium events, so a new mode pays out by itself.
   Each browser counts only its own player's coins; nothing about them is sent to others. */
import {MANY_BOTS} from './constants.js';
import {S,G,players,winners} from './state.js';
import {$} from './utils.js';

export const COIN_PLACE={1:25,2:15,3:10},COIN_REST=5,COIN_WIN=50,COIN_TIE=25;
/* Those amounts are for the baseline (Josh, 2026-12-28): Classic with four real players, here at
   normal tempo with all six modes. Harder and faster pays more: Chill and Calm together take
   off half, Chaos and Frantic together add half (both Josh's). One mode over and over pays .5
   of it. Each other real player adds .15. The first seven bots add .08
   each and every bot after them takes off BOT_CUT (Josh, 2026-12-28: lower after 7 bots, and
   steeply): 1.6 with seven friends, .63 with one bot, 1.11 with seven, .41 with fourteen. */
var DIFF_PAY={chill:-.25,classic:0,chaos:.25},CALM_PAY=-.25,FRANTIC_PAY=.25,BOT_CUT=.1,LEAST=.1;
/* order: the modes of the match. ids: everyone who plays, you included. */
export function coinRate(order,ids){
  if(ids.length<2)return 0;
  var modes=new Set(order).size||1;
  var bots=ids.filter(function(id){var p=players.get(id);return p&&p.bot;}).length;
  var real=ids.length-bots-1;
  var extra=.08*Math.min(bots,MANY_BOTS)-BOT_CUT*Math.max(0,bots-MANY_BOTS);
  return (1+(DIFF_PAY[S.diff]||0)+(S.tempo>1?FRANTIC_PAY:S.tempo<1?CALM_PAY:0))*(.5+.1*(modes-1))*Math.max(LEAST,.55+.15*real+extra);
}
/* the same as words for the lobby */
export function rateText(order,ids){
  var n=Math.round(coinRate(order,ids)*100)-100;
  return n===-100?'No rewards alone':n?(n>0?'+':'−')+Math.abs(n)+'% rewards':'No extra rewards';
}
function pay(n,rows){
  var ids=rows.map(function(q){return q[0];});
  earn(Math.max(1,Math.round(n*coinRate(G.order,ids))));
}

/* The only code that knows where the wallet is kept: with accounts, replace load and save.
   It holds coins, owned (item names, see wear.js) and wear (the outfit). */
var KEY='party2p.wallet',mem={};   /* mem: for this visit only, when the browser blocks storage */
function load(){
  try{
    var s=localStorage.getItem(KEY);
    if(s===null)return mem;
    var w=JSON.parse(s);return w&&typeof w==='object'?w:{};
  }catch(e){return mem;}
}
function save(w){mem=w;try{localStorage.setItem(KEY,JSON.stringify(w));}catch(e){}}

export function coins(){var n=Math.floor(load().coins);return n>0?n:0;}
function earn(n){
  var w=load();w.coins=coins()+n;save(w);   /* read again each time: another tab may have earned too */
  got.round+=n;got.match+=n;showCoins();
  var c=$('coinChip');c.classList.remove('got');void c.offsetWidth;c.classList.add('got');
}
var got={round:0,match:0};   /* earned in the last round, and in this match */
export function roundCoins(){return got.round;}
export function matchCoins(){return got.match;}
export function newMatch(){got.round=got.match=0;}
/* rows as in the event, best first, with the player id first in each; [4] is -1 for a DNF. Playing alone pays nothing. */
export function payRound(rows,id){
  got.round=0;
  var r=rows.find(function(q){return q[0]===id;});
  if(r&&rows.length>1)pay((r[4]!==-1&&COIN_PLACE[r[1]])||COIN_REST,rows);
}
/* For winning the match, before the rate. Nothing against bots only (Josh, 2026-12-28), and
   half when someone else has the same points, a bot or another real player. */
export function winBonus(rows,id){
  var others=rows.filter(function(q){return q[0]!==id;});
  var friends=others.some(function(q){var p=players.get(q[0]);return p&&!p.bot;});
  if(!friends||winners(rows).indexOf(id)<0)return 0;
  return others.some(function(q){return q[1]===rows[0][1];})?COIN_TIE:COIN_WIN;
}
export function payMatch(rows,id){var n=winBonus(rows,id);if(n)pay(n,rows);}
export function showCoins(){
  var n=coins();$('coinVal').textContent=n.toLocaleString('en-US');
  $('coinChip').title=n+(n===1?' coin':' coins');
}
/* false when there is not enough; nothing is taken then */
export function buy(id,price){
  var w=load(),n=coins(),have=owned();
  if(have.indexOf(id)>=0)return true;
  if(n<price)return false;
  w.coins=n-price;w.owned=have.concat(id);save(w);return true;
}
export function owned(){var o=load().owned;return Array.isArray(o)?o:[];}
export function worn(){return String(load().wear||'');}
export function wearNow(s){var w=load();w.wear=s;save(w);}
/* earned in another tab */
addEventListener('storage',function(e){if(e.key===KEY||e.key===null)showCoins();});
