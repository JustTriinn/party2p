/* party2p — coins: what a player earns, and where it is kept.
   Every mode ends in the same roundend and podium events, so a new mode pays out by itself.
   Each browser adds only its own player's coins to its wallet. What the others earn is worked out
   the same way, just to show it (Josh, 2026-12-31); a bot shows what a player in its place would get. */
import {MANY_BOTS,MKEYS} from './constants.js';
import {S,G,players,winners} from './state.js';
import {$} from './utils.js';

export const COIN_PLACE={1:25,2:15,3:10},COIN_REST=5,COIN_WIN=50,COIN_TIE=25;
/* Those amounts are for the baseline (Josh, 2026-12-28): Classic with four real players, here
   with every mode in it. Harder pays more: Chill takes off half, Chaos adds half (both Josh's). One mode over and over pays .5
   of it. Each other real player adds .15. The first seven bots add .08
   each and every bot after them takes off BOT_CUT (Josh, 2026-12-28: lower after 7 bots, and
   steeply): 1.6 with seven friends.
   With bots and no other real player a match has a lower base, SOLO.base of those amounts, and
   the bots add a bonus to that: SOLO.up each for the first seven, then SOLO.down less for each
   one after. It must stay a bonus with fourteen, because a minus looked like losing coins (Josh). */
var DIFF_PAY={chill:-.5,classic:0,chaos:.5},BOT_CUT=.1,LEAST=.1,
  SOLO={base:.4,up:.18,down:.175};
/* order: the modes of the match. ids: everyone who plays, you included.
   all: times the amounts above. bonus: the same counted from the base for this kind of match */
function rates(order,ids){
  if(ids.length<2)return {all:0,bonus:0,solo:true};
  var modes=new Set(order).size||1;
  var bots=ids.filter(function(id){var p=players.get(id);return p&&p.bot;}).length;
  var real=Math.max(0,ids.length-bots-1);
  var few=Math.min(bots,MANY_BOTS),more=bots-few;
  var match=(1+(DIFF_PAY[S.diff]||0))*(.5+.5*(modes-1)/(MKEYS.length-1));
  if(!real){match*=1+SOLO.up*few-SOLO.down*more;return {all:match*SOLO.base,bonus:match,solo:true};}
  match*=Math.max(LEAST,.55+.15*real+.08*few-BOT_CUT*more);
  return {all:match,bonus:match,solo:false};
}
export function coinRate(order,ids){return rates(order,ids).all;}
/* the same as words for the lobby */
export function rateText(order,ids){
  var r=rates(order,ids),n=Math.round(r.bonus*100)-100,what=r.solo?'bot rewards':'rewards';
  return n===-100?'No rewards alone':n?(n>0?'+':'−')+Math.abs(n)+'% '+what:'No extra rewards';
}
function amount(n,rows){return n&&Math.max(1,Math.round(n*coinRate(G.order,rows.map(function(q){return q[0];}))));}

/* The only code that knows where the wallet is kept: with accounts, replace load and save.
   It holds coins, owned (item names, see wear.js) and wear (the outfit). */
var KEY='party2p.wallet',held=0,mem={};   /* mem: for this visit only, when the browser blocks storage */
function load(){
  try{
    var s=localStorage.getItem(KEY);
    if(s===null)return mem;
    var w=JSON.parse(s);return w&&typeof w==='object'?w:{};
  }catch(e){return mem;}
}
function save(w){mem=w;try{localStorage.setItem(KEY,JSON.stringify(w));}catch(e){}}

export function coins(){var n=Math.floor(load().coins);return n>0?n:0;}
export function earn(n){
  var w=load();w.coins=coins()+n;save(w);   /* read again each time: another tab may have earned too */
  showCoins();
  var c=$('coinChip');c.classList.remove('got');void c.offsetWidth;c.classList.add('got');
}
/* player id: coins from the last round, and from this match. The match totals are in the roster too,
   for whoever joins halfway. */
var lastRound=new Map(),total=new Map(),bonus=new Map();
export function roundCoins(id){return lastRound.get(id)||0;}
export function matchCoins(id){return total.get(id)||0;}
/* the part of matchCoins that came for winning, at the podium */
export function bonusCoins(id){return bonus.get(id)||0;}
export function setMatchCoins(id,n){if(n>=0)total.set(id,Math.floor(n));}
/* the totals the host sent: after an old round event was played again, these count */
export function setTotals(roster){roster.forEach(function(r){setMatchCoins(r.id,r.cn);});}
export function newMatch(){lastRound.clear();total.clear();bonus.clear();goalSum=0;}
/* what goals (goals.js) paid you during this match: in your wallet, but not in the match total,
   which everyone sees */
var goalSum=0;
export function goalCoins(){return goalSum;}
export function earnGoal(n){goalSum+=n;earn(n);}
/* who -> the seat (id) their total is under. Someone who drops out and comes back gets a new seat,
   and the coins of this match go with them (the host, in net.js). The others only note who sat where,
   in case they become the host. */
var seats=new Map();
export function noteSeat(who,id){if(who)seats.set(who,id);}
export function claimSeat(who,id){
  var old=seats.get(who);
  if(old&&old!==id&&!players.has(old)&&total.has(old)){total.set(id,total.get(old));total.delete(old);}
  noteSeat(who,id);
}
/* rows as in the event, best first, with the player id first in each; [4] is -1 for a DNF. Playing alone pays nothing. */
export function payRound(rows,id){
  lastRound.clear();
  if(rows.length>1)rows.forEach(function(r){
    var n=amount((r[4]!==-1&&COIN_PLACE[r[1]])||COIN_REST,rows);
    lastRound.set(r[0],n);total.set(r[0],matchCoins(r[0])+n);
    if(r[0]===id)earn(n);
  });
}
/* For winning the match, before the rate. Nothing against bots only (Josh, 2026-12-28), and
   half when someone else has the same points, a bot or another real player. */
export function winBonus(rows,id){
  var others=rows.filter(function(q){return q[0]!==id;});
  var friends=rows.filter(function(q){var p=players.get(q[0]);return p&&!p.bot;}).length>1;
  if(!friends||winners(rows).indexOf(id)<0)return 0;
  return others.some(function(q){return q[1]===rows[0][1];})?COIN_TIE:COIN_WIN;
}
/* the host adds everyone's match total to the podium rows, as [2] */
export function addTotals(rows){
  rows.forEach(function(r){r[2]=matchCoins(r[0])+amount(winBonus(rows,r[0]),rows);});
  return rows;
}
export function payMatch(rows,id){
  bonus.clear();
  rows.forEach(function(r){setMatchCoins(r[0],r[2]);bonus.set(r[0],amount(winBonus(rows,r[0]),rows));});
  var n=bonusCoins(id);if(n)earn(n);
}
export function showCoins(){
  var n=coins()-held;$('coinVal').textContent=n.toLocaleString('en-US');
  $('coinChip').title=n+(n===1?' coin':' coins');
}
/* false when there is not enough; nothing is taken then */
export function buy(id,price){
  var w=load(),n=coins(),have=owned();
  if(have.indexOf(id)>=0)return true;
  if(n<price)return false;
  w.coins=n-price;w.owned=have.concat(id);save(w);return true;
}
/* the same for something that is used up at once */
export function spend(n){
  var w=load(),c=coins();if(c<n)return false;
  w.coins=c-n;save(w);showCoins();return true;
}
/* A case (case.js): the price goes and what was in it comes, back = coins, id = clothes or
   nothing, all in one save. The number on screen waits for showLoot, or it would give it away. */
export function openCase(price,back,id){
  var w=load(),c=coins(),have=owned();if(c<price)return false;
  w.coins=c-price+back;if(id&&have.indexOf(id)<0)w.owned=have.concat(id);
  save(w);held=back;showCoins();return true;
}
export function showLoot(){var n=held;held=0;if(n)earn(0);}
/* A bet (bet.js) is out of your coins but stays in the wallet until it is decided, so a crash
   cannot lose it. key: one per bet, because two tabs share a wallet. */
export function stake(key,n,who){
  var w=load(),c=coins();if(c<n)return false;
  w.coins=c-n;w.bets=Object.assign({},w.bets);w.bets[key]={n:n,at:Date.now(),who:who||'',day:today()};
  if(who){var d=betDay(w);d.by[who]=(d.by[who]||0)+1;w.betDay=d;}
  save(w);showCoins();return true;
}
/* decided: pay goes to your coins. again: the bet never counted, so it is not one of today's
   either. False if it was decided before */
export function unstake(key,pay,again){
  var w=load(),b=w.bets&&w.bets[key];if(!b)return false;
  if(again&&b.who&&b.day===today()){var d=betDay(w);d.by[b.who]=Math.max(0,(d.by[b.who]||0)-1);w.betDay=d;}
  delete w.bets[key];save(w);if(pay>0)earn(pay);return true;
}
/* how many bets on whom today, on this browser; a new day (as for the goals) starts empty */
function today(){var d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5;}
function betDay(w){var b=w.betDay;return b&&b.d===today()&&b.by?{d:b.d,by:Object.assign({},b.by)}:{d:today(),by:{}};}
export function betsToday(who){return betDay(load()).by[who]||0;}
export function keepStake(key){var w=load();if(w.bets&&w.bets[key]){w.bets[key].at=Date.now();save(w);}}
/* give back what no tab has looked after for ms */
export function lostStakes(ms){
  var b=load().bets||{},n=0;
  Object.keys(b).forEach(function(k){var v=Math.floor(b[k].n)||0;if(!(Date.now()-b[k].at<ms)&&unstake(k,v,true))n+=v;});
  return n;
}
/* a prize: yours without paying */
export function gain(id){var w=load();w.owned=owned().filter(function(k){return k!==id;}).concat(id);save(w);}
export function owned(){var o=load().owned;return Array.isArray(o)?o:[];}
export function worn(){return String(load().wear||'');}
export function wearNow(s){var w=load();w.wear=s;save(w);}
/* earned in another tab */
addEventListener('storage',function(e){if(e.key===KEY||e.key===null)showCoins();});
