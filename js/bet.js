/* party2p — bet.js: bet coins on who wins the match (Josh, 2026-12-31).
   In the lobby everyone can bet 100 to 200 coins on somebody else, for the next match. The bet
   starts at 0, which is no bet; there is no switch for the host (Josh). At most 200, so that
   friends who lose on purpose for each other do not make much (Josh, was 1000), and for the
   same reason 5 bets a day on the same real player (Josh). Bets on bots have no limit: they can't agree to lose (Josh). A player is known by
   p.who, which stays the same with another name or in another party.
   A bet stays on this machine: each browser takes its own coins at 'start' and pays itself from
   the final standings in 'podium', so nobody else sees it and no messages are needed.

   What happens to it:
   - until the match starts it is only a choice, no coins are gone and it can be changed
   - the match is started over: the bet stays on
   - whoever you bet on is gone, or the match stops for you without you leaving: all of it back
   - you leave, or close the page: lost. Otherwise a losing bet would never cost anything
   - the browser crashed: the coins wait in the wallet (stake in coins.js), back at the next visit */
import {PAL} from './constants.js';
import {$,el,setText} from './utils.js';
import {S,G,ME,CID,players} from './state.js';
import {h36} from './relay.js';
import {betsToday,coins,stake,unstake,keepStake,lostStakes} from './coins.js';
import {showScreen,toast,tone} from './ui.js';

export const BETTING=true;          /* false takes betting out of the game everywhere */
/* times the bet. 1st goes up with the difficulty and the number of rounds, as they are when the
   match starts: 1 to 2 rounds, 3 to 5, and 6 or more. At most 2.2x, but 2.5x for a bot on Chaos,
   else bots pay the same (all Josh). Then PAYS for 2nd, 3rd and 4th in the final standings; lower,
   or last, is nothing. With 5 bots, coming last on purpose still loses coins on average. */
const WIN={chill:[1.25,1.4,1.5],classic:[1.5,1.75,2],chaos:[1.6,1.9,2.2]},BOT_CHAOS=[1.75,2.1,2.5],
      PAYS=[1,.5,.25],
      BOTS_MIN=5,                   /* with fewer you could come last on purpose and earn on any bot (Josh said yes) */
      SUMS=[0,100,125,150,175,200],  /* the buttons; you can also type any number from MIN to MAX. 0 is no bet */
      DAY_MAX=5,MIN=SUMS[1],MAX=SUMS[SUMS.length-1],BEAT=20000,GONE=150000;   /* ms: sign of life, and when a bet without one is refunded */

var pick=null,        /* {id,name,bot}: chosen in the lobby */
    sum=0,
    live=null,        /* the bet of this match: pick, and n = coins, size = players at the start, key */
    result='',        /* how it ended, for the podium */
    drawn='',shown=null;     /* shown: difficulty and rounds, as last seen in the lobby */

function nth(n){return n+(n===1?'st':n===2?'nd':n===3?'rd':'th');}
function money(n){return n.toLocaleString('en-US')+' coins';}
function others(){
  return Array.from(players.values()).filter(function(p){return p.id!==ME;})
    .sort(function(a,b){return a.bot-b.bot||a.name.localeCompare(b.name);});
}
/* today's bets on this player */
function used(p){return p.bot?0:betsToday(whoOf(p));}
function whoOf(p){return p.who||'n:'+p.name;}
/* your own second window: a bet on yourself after all */
function self(p){return !p.bot&&p.who===h36(CID);}
function botsOk(){return others().filter(function(p){return p.bot;}).length>=BOTS_MIN;}
/* n as a bet: whole coins, at most MAX and what you have; under MIN is no bet */
function allowed(n){var v=Math.floor(Math.min(n,MAX,coins()))||0;return v>=MIN?v:0;}
/* what 1st pays; d = difficulty, r = rounds in the match */
export function betWin(d,r,bot){return (bot&&d==='chaos'?BOT_CHAOS:WIN[d]||WIN.classic)[r<3?0:r<6?1:2];}
function times(place,win){return place===1?win:PAYS[place-2]||0;}
/* what a bet of n gives back; size = how many play, win = betWin */
export function betPays(n,place,size,win){
  return place===size?0:Math.floor(n*times(place,win)+1e-6);
}
/* rows as in the podium event: [id, points]. Equal points share a place, a real player before a bot */
export function betPlace(rows,id){
  var r=rows.find(function(q){return q[0]===id;});if(!r)return 0;
  function bot(k){var p=players.get(k);return !!p&&p.bot;}
  return 1+rows.filter(function(q){return q[1]>r[1]||(q[1]===r[1]&&bot(id)&&!bot(q[0]));}).length;
}

/* ---- the match ---- */
function back(why){
  if(!live)return;
  var b=live;live=null;
  if(unstake(b.key,b.n,true))toast(why+' You got your bet of '+money(b.n)+' back.',PAL.amber);
}
export function betStart(){
  $('betVal').blur();               /* still typing: the keyboard goes */
  result='';
  if(live){if(!players.has(live.id))back(live.name+' is gone.');return;}   /* started over */
  var q=pick&&players.get(pick.id),n=allowed(sum);pick=null;sum=0;
  if(!BETTING||!q||!n||self(q)||used(q)>=DAY_MAX)return;
  var key=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  if(!stake(key,n,q.bot?'':whoOf(q))){toast('Not enough coins for your bet.',PAL.red);return;}
  live={id:q.id,name:q.name,bot:q.bot,n:n,size:players.size,win:betWin(S.diff,G.order.length,q.bot),key:key};
  toast('Your bet is on: '+money(n)+' on '+q.name,PAL.amber);
}
export function betEnd(rows){
  if(!live)return;
  var b=live,place=betPlace(rows,b.id),q=players.get(b.id);
  if(!place){result=' '+b.name+' left, so you got your bet of '+money(b.n)+' back.';back(b.name+' left.');return;}
  live=null;
  var n=betPays(b.n,place,Math.max(b.size,rows.length),b.win);
  if(!unstake(b.key,n))return;
  result=' Your bet: '+(q?q.name:b.name)+' came '+nth(place)+', '+
    (n>b.n?'you won '+money(n-b.n)+'!':n===b.n?'you got your '+money(n)+' back.':n?'you got '+n+' of your '+money(b.n)+' back.':'you lost '+money(b.n)+'.');
}
export function betResult(){return result;}
/* LEAVE in the middle of a match, or the page closes */
export function betLeft(){if(live){unstake(live.key,0);live=null;}}
export function betWarning(){return live?' You bet '+money(live.n)+' on '+live.name+'. If you leave now, you lose them.':'';}
/* back at the main menu, for whatever other reason */
export function betReset(){
  back('The match stopped.');
  pick=null;sum=0;result='';
}
addEventListener('pagehide',betLeft);
/* Another tab may still be playing, so only a bet that showed no life for a while is given back. */
function sweep(){
  if(live)keepStake(live.key);
  var n=lostStakes(GONE);
  if(n)toast('Your last match was cut off. You got your bet of '+money(n)+' back.',PAL.amber);
}
setInterval(sweep,BEAT);setTimeout(sweep,1500);

/* ---- the lobby ---- */
/* after every change in the lobby, from refreshLobby */
export function betCheck(){
  if(pick){
    var p=players.get(pick.id),same=p&&p.name===pick.name;
    /* a new bot can get the id of one that left */
    if(!p||(pick.bot&&(!same||!botsOk()))){
      if(sum)toast(pick.name+(same?': bets on bots need '+BOTS_MIN+' bots or more.':' is gone.')+' Your bet is off.',PAL.amber);
      pick=null;
    }else if(self(p)||used(p)>=DAY_MAX)pick=null;
    else pick.name=p.name;
  }
  sum=allowed(sum);
  if(shown&&pick&&sum){
    var win=betWin(S.diff,S.rounds,pick.bot);
    if(win!==betWin(shown[0],shown[1],pick.bot))toast('The match changed: if '+pick.name+' wins, you now get '+win+'x your bet',PAL.amber);
  }
  shown=[S.diff,S.rounds];
  $('btnBet').hidden=!BETTING;
  $('btnBet').textContent=pick&&sum?'BET: '+sum+' ON '+pick.name:'BET ON A PLAYER';
  if(G.screen==='bet')drawBet();
}
export function openBet(){drawn='';showScreen('bet');}
function betSum(n){sum=n;betCheck();}
/* your own number. The box keeps what you type until you leave it, then shows what counts */
function typedBet(){
  var f=$('betVal');
  f.onfocus=function(){f.value='';};
  f.oninput=function(){f.value=f.value.replace(/\D/g,'');betSum(allowed(+f.value));};
  f.onkeydown=function(e){if(e.key==='Enter')f.blur();};
  f.onblur=function(){
    if(f.value!==''&&+f.value!==sum)toast(range(),PAL.amber);
    f.value=sum;drawBet();
  };
}
function range(){return 'Bets are '+MIN+' to '+MAX+' coins'+(coins()<MAX?', and you have '+coins():'')+'.';}
export function drawBet(){
  var list=others(),ok=botsOk(),poor=coins()<MIN,box=$('betWho');
  /* only made again when something changed, or a click could miss its button */
  var now=JSON.stringify([ok,poor,list.map(function(p){return [p.id,p.name,p.col,p.bot,used(p),self(p)];})]);
  if(now!==drawn){
    drawn=now;box.innerHTML='';
    list.forEach(function(p){
      var b=el('button','row'),dot=el('span','dot');dot.style.background=p.col;
      b.dataset.id=p.id;b.append(dot,el('span','nm',p.name));
      if(p.bot)b.append(el('span','tag bot','BOT'));
      if(used(p)){var c=el('span','tag wait',used(p)+'/'+DAY_MAX);c.title='Bets on '+p.name+' today';b.append(c);}
      b.disabled=poor||(p.bot&&!ok)||self(p)||used(p)>=DAY_MAX;
      b.onclick=function(){pick={id:p.id,name:p.name,bot:p.bot};betCheck();};
      box.appendChild(b);
    });
  }
  Array.from(box.children).forEach(function(b){b.classList.toggle('on',!!pick&&b.dataset.id===pick.id);});
  var seg=$('betSums');
  var f=$('betVal'),typing=document.activeElement===f;
  if(!seg.children.length){
    typedBet();
    SUMS.forEach(function(v){
      var b=el('button','',v);b.dataset.n=v;b.onclick=function(){f.blur();betSum(v);};seg.appendChild(b);
    });
  }
  Array.from(seg.children).forEach(function(b){var v=+b.dataset.n;b.classList.toggle('on',v===sum);b.disabled=v>coins();});
  if(!typing)f.value=sum;
  f.disabled=poor;
  setText($('betNote'),!list.length?'Nobody to bet on yet.':poor?'You need at least '+MIN+' coins to bet.':
    typing&&+f.value&&+f.value!==sum?range():
    pick&&!sum?'Choose how much.':
    list.some(function(p){return used(p)>=DAY_MAX;})?'You can bet on the same player '+DAY_MAX+' times a day. More tomorrow!':
    !ok&&list.some(function(p){return p.bot;})?'Bets on bots need '+BOTS_MIN+' bots or more.':
    sum&&!pick?'Choose a player.':'');
  setText($('betIf'),pick?'If '+pick.name+' finishes':'If your player finishes');
  var t=$('betPay'),n=players.size,win=betWin(S.diff,S.rounds,pick?pick.bot:list.every(function(p){return p.bot;})),rows=[];t.innerHTML='';
  for(var k=1;k<=Math.min(PAYS.length+1,n-1);k++)rows.push([nth(k),betPays(sum,k,n,win),times(k,win)]);
  rows.push([n>PAYS.length+2?nth(PAYS.length+2)+' or lower':'Last',0,0]);
  if(n>1)rows.forEach(function(q){
    var d=el('div'),c=el('b',null,!q[2]?'nothing':sum?'you get '+q[1]:q[2]+'x your bet');
    c.style.color=tone(q[2]>1?PAL.acid:q[2]===1?PAL.ink:PAL.dim);
    d.append(el('span',null,q[0]),c);t.appendChild(d);
  });
}
