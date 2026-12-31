/* party2p — bet.js: bet coins on who wins the match (Josh, 2026-12-31).
   In the lobby everyone can bet on one or more others (Josh), for the next match: 1 to 200 coins,
   which is for all bets of a match together, split as you like. A bet starts at 0, which is no
   bet; there is no switch for the host (Josh). At most 200, so that friends who lose on purpose
   for each other do not make much (Josh, was 1000): in a small match, bets on everybody pay back
   more than they cost. For the
   same reason 5 bets a day on the same real player (Josh). Bets on bots have no limit: they can't agree to lose (Josh). A player is known by
   p.who, which stays the same with another name or in another party.
   A bet stays on this machine: each browser takes its own coins at 'start' and pays itself from
   the final standings in 'podium', so nobody else sees it and no messages are needed.

   What happens to it:
   - until the match starts it is only a choice, no coins are gone and it can be changed
   - the match is started over: the bet stays on
   - whoever you bet on is gone: only that bet back, the others stay on
   - the match stops for you without you leaving: all of it back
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
      SUMS=[0,50,100,125,150,175,200],  /* the buttons; you can also type any number from MIN to MAX. 0 is no bet */
      MAX=200,                      /* for all bets of one match together */
      ONE_BET=3,                    /* up to this many in the match: one bet only, or bets on both others always win when you come last (Josh) */
      DAY_MAX=5,MIN=1,BEAT=20000,GONE=150000;   /* ms: sign of life, and when a bet without one is refunded */

var picks=new Map(),  /* id: {id,name,bot,n}, the bets chosen in the lobby; n = coins, 0 is no bet yet */
    cur='',           /* the id whose bet is on screen */
    live=[],          /* the bets of this match: a pick, and size = players at the start, win, key */
    result='',        /* how they ended, for the podium */
    drawn='',shown=null;     /* shown: difficulty and rounds, as last seen in the lobby */

function nth(n){return n+(n===1?'st':n===2?'nd':n===3?'rd':'th');}
function coinsWord(n){return n===1?' coin':' coins';}
function money(n){return n.toLocaleString('en-US')+coinsWord(n);}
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
function sum(list){return list.reduce(function(a,b){return a+b.n;},0);}
function placed(){return Array.from(picks.values()).filter(function(b){return b.n>0;});}
/* what all bets together can be, and what is left of it for the player with this id */
function most(){return Math.min(MAX,coins());}
/* the bet that is in the way of one on id, in a match this small */
function oneOnly(){return players.size<=ONE_BET;}
function inWay(id){return oneOnly()?placed().find(function(b){return b.id!==id;}):null;}
function oneText(b){return 'With '+players.size+' players you can bet on only one, because two bets would always win. Set '+b.name+' to 0 first.';}
/* the highest bet stays, the first one if they are equal */
function keepOne(list){return oneOnly()&&list.length>1?[list.reduce(function(a,b){return b.n>a.n?b:a;})]:list;}
function room(id){return inWay(id)?0:Math.max(0,most()-sum(placed().filter(function(b){return b.id!==id;})));}
/* n as a bet on id: whole coins, at most what is left; under MIN is no bet */
function allowed(n,id){var v=Math.floor(Math.min(n,room(id)))||0;return v>=MIN?v:0;}
/* 'Bob' or '3 players' */
function onWhom(list){return list.length===1?list[0].name:list.length+' players';}
function yourBet(list){return list.length===1?'your bet':'your bets';}
/* what 1st pays; d = difficulty, r = rounds in the match */
export function betWin(d,r,bot){return (bot&&d==='chaos'?BOT_CHAOS:WIN[d]||WIN.classic)[r<3?0:r<6?1:2];}
function times(place,win){return place===1?win:PAYS[place-2]||0;}
/* what a bet of n gives back; size = how many play, win = betWin. Whole coins, rounded down, but
   a bet that should win something always wins at least 1 coin, or a bet of 1 would win nothing */
export function betPays(n,place,size,win){
  var x=times(place,win),v=Math.floor(n*x+1e-6);
  return place===size?0:n&&x>1?Math.max(v,n+1):v;
}
/* rows as in the podium event: [id, points]. Equal points share a place, a real player before a bot */
export function betPlace(rows,id){
  var r=rows.find(function(q){return q[0]===id;});if(!r)return 0;
  function bot(k){var p=players.get(k);return !!p&&p.bot;}
  return 1+rows.filter(function(q){return q[1]>r[1]||(q[1]===r[1]&&bot(id)&&!bot(q[0]));}).length;
}

/* ---- the match ---- */
/* these bets never counted */
function back(list,why){
  var got=list.filter(function(b){return unstake(b.key,b.n,true);});
  live=live.filter(function(b){return list.indexOf(b)<0;});
  if(got.length)toast(why+' You got '+yourBet(got)+' of '+money(sum(got))+' back.',PAL.amber);
}
function names(list){return list.map(function(b){return b.name;}).join(', ');}
function backGone(gone){if(gone.length)back(gone,names(gone)+' left.');}
export function betStart(){
  $('betVal').blur();               /* still typing: the keyboard goes */
  result='';
  var want=keepOne(placed());picks.clear();cur='';
  if(live.length){backGone(live.filter(function(b){return !players.has(b.id);}));return;}   /* started over */
  if(!BETTING)return;
  var left=MAX,t=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  want.forEach(function(b,i){
    var q=players.get(b.id),key=t+'-'+i;
    if(!q||self(q)||used(q)>=DAY_MAX||b.n>left||!stake(key,b.n,q.bot?'':whoOf(q)))return;
    left-=b.n;
    live.push({id:q.id,name:q.name,bot:q.bot,n:b.n,size:players.size,win:betWin(S.diff,G.order.length,q.bot),key:key});
  });
  if(live.length<want.length)toast(want.length-live.length+' of your bets could not be placed.',PAL.red);
  if(live.length)toast((live.length===1?'Your bet is on: ':'Your bets are on: ')+money(sum(live))+' on '+onWhom(live),PAL.amber);
}
export function betEnd(rows){
  if(!live.length)return;
  var gone=[],done=[];
  live.forEach(function(b){
    b.place=betPlace(rows,b.id);
    if(!b.place){gone.push(b);return;}
    b.pay=betPays(b.n,b.place,Math.max(b.size,rows.length),b.win);
    var q=players.get(b.id);if(q)b.name=q.name;
    if(unstake(b.key,b.pay))done.push(b);
  });
  backGone(gone);live=[];
  result=ending(done,gone);
}
/* One bet is a sentence of its own. More are listed best first, with what each gave back, those that
   gave nothing as a number, and then what it all came to: short enough for a phone */
function ending(done,gone){
  var left=gone.length?' '+names(gone)+' left, so you got '+money(sum(gone))+' back.':'';
  if(!done.length)return left;
  var put=sum(done),got=done.reduce(function(a,b){return a+b.pay;},0),b=done[0];
  if(done.length===1)return ' Your bet: '+b.name+' came '+nth(b.place)+', '+
    (got>put?'you won '+money(got-put)+'!':got===put?'you got your '+money(got)+' back.':got?'you got '+got+' of your '+money(put)+' back.':'you lost '+money(put)+'.')+left;
  done.sort(function(a,c){return a.place-c.place;});
  var paid=done.filter(function(q){return q.pay;}),none=done.length-paid.length;
  var parts=paid.map(function(q){return q.name+' '+nth(q.place)+', '+q.pay+' back';});
  if(none)parts.push(paid.length?(none===1?'1 other':none+' others')+' nothing':'nothing back');
  return ' Your '+done.length+' bets of '+money(put)+': '+parts.join(' · ')+'. In total you '+
    (got>put?'won '+money(got-put)+'!':got===put?'got the same back.':'lost '+money(put-got)+'.')+left;
}
export function betResult(){return result;}
/* LEAVE in the middle of a match, or the page closes */
export function betLeft(){live.forEach(function(b){unstake(b.key,0);});live=[];}
export function betWarning(){return live.length?' You bet '+money(sum(live))+' on '+onWhom(live)+'. If you leave now, you lose them.':'';}
/* back at the main menu, for whatever other reason */
export function betReset(){
  back(live,'The match stopped.');
  picks.clear();cur='';result='';
}
addEventListener('pagehide',betLeft);
/* Another tab may still be playing, so only a bet that showed no life for a while is given back. */
function sweep(){
  live.forEach(function(b){keepStake(b.key);});
  var n=lostStakes(GONE);
  if(n)toast('Your last match was cut off. You got '+money(n)+' of bets back.',PAL.amber);
}
setInterval(sweep,BEAT);setTimeout(sweep,1500);

/* ---- the lobby ---- */
/* after every change in the lobby, from refreshLobby */
export function betCheck(){
  var gone=[],few=[];
  picks.forEach(function(b,id){
    var p=players.get(id);
    /* a new bot can get the id of one that left */
    if(!p||(b.bot&&p.name!==b.name)){if(b.n)gone.push(b);picks.delete(id);}
    else if(b.bot&&!botsOk()){if(b.n)few.push(b);picks.delete(id);}
    else if(self(p)||used(p)>=DAY_MAX)picks.delete(id);
    else b.name=p.name;
  });
  if(gone.length)toast(names(gone)+(gone.length===1?' is gone. That bet is off.':' are gone. Those bets are off.'),PAL.amber);
  if(few.length)toast('Bets on bots need '+BOTS_MIN+' bots or more. '+(few.length===1?'Your bet on '+few[0].name+' is off.':'Your bets on bots are off.'),PAL.amber);
  var had=placed(),kept=keepOne(had);
  if(kept.length<had.length){
    had.forEach(function(b){if(b!==kept[0])picks.delete(b.id);});
    toast('With '+players.size+' players you can bet on only one. Your bet on '+kept[0].name+' stays, the rest is off.',PAL.amber);
  }
  if(!picks.has(cur))cur='';
  /* the coins may be spent on something else by now */
  var left=most();
  picks.forEach(function(b){b.n=Math.min(b.n,left);left-=b.n;});
  var mine=placed(),bet=sum(mine);
  if(shown){
    var pays=[];
    mine.forEach(function(b){
      var win=betWin(S.diff,S.rounds,b.bot);
      if(win!==betWin(shown[0],shown[1],b.bot)&&pays.indexOf(win)<0)pays.push(win);
    });
    if(pays.length)toast('The match changed: if '+(mine.length===1?mine[0].name+' wins':'your player wins')+', you now get '+pays.join('x or ')+'x your bet',PAL.amber);
  }
  shown=[S.diff,S.rounds];
  $('btnBet').hidden=!BETTING;
  $('btnBet').textContent=!bet?'BET ON PLAYERS':(mine.length===1?'BET: ':'BETS: ')+bet+' ON '+onWhom(mine);
  if(G.screen==='bet')drawBet();
}
export function openBet(){drawn='';showScreen('bet');}
function betSum(n){var b=picks.get(cur);if(b)b.n=allowed(n,cur);betCheck();}
function curSum(){var b=picks.get(cur);return b?b.n:0;}
/* your own number. The box keeps what you type until you leave it, then shows what counts */
function typedBet(){
  var f=$('betVal');
  f.onfocus=function(){f.value='';};
  f.oninput=function(){f.value=f.value.replace(/\D/g,'');betSum(+f.value);};
  f.onkeydown=function(e){if(e.key==='Enter')f.blur();};
  f.onblur=function(){
    if(f.value!==''&&+f.value!==curSum())toast(range(),PAL.amber);
    f.value=curSum();drawBet();
  };
}
function range(){var b=inWay(cur);return b?oneText(b):'All your bets together: '+MAX+' coins at most'+(coins()<MAX?', and you have '+coins():'')+'.';}
export function drawBet(){
  var list=others(),ok=botsOk(),poor=coins()<MIN,box=$('betWho'),pick=picks.get(cur),n1=curSum(),all=sum(placed());
  /* only made again when something changed, or a click could miss its button */
  var now=JSON.stringify([ok,poor,list.map(function(p){return [p.id,p.name,p.col,p.bot,used(p),self(p)];})]);
  if(now!==drawn){
    drawn=now;box.innerHTML='';
    list.forEach(function(p){
      var b=el('button','row'),dot=el('span','dot');dot.style.background=p.col;
      b.dataset.id=p.id;b.append(dot,el('span','nm',p.name));
      if(p.bot)b.append(el('span','tag bot','BOT'));
      if(used(p)){var c=el('span','tag wait',used(p)+'/'+DAY_MAX);c.title='Bets on '+p.name+' today';b.append(c);}
      b.append(el('span','betn'),el('span','betx'));
      b.disabled=poor||(p.bot&&!ok)||self(p)||used(p)>=DAY_MAX;
      b.onclick=function(){
        if(!picks.has(p.id))picks.set(p.id,{id:p.id,name:p.name,bot:p.bot,n:0});
        cur=p.id;betCheck();
      };
      box.appendChild(b);
    });
  }
  Array.from(box.children).forEach(function(b){
    var q=picks.get(b.dataset.id);
    b.classList.toggle('on',b.dataset.id===cur);setText(b.querySelector('.betn'),q&&q.n?String(q.n):'');
    /* what winning pays, always up to date: the host may change the match */
    var p=players.get(b.dataset.id);if(p)setText(b.querySelector('.betx'),betWin(S.diff,S.rounds,p.bot)+'x');
  });
  var seg=$('betSums');
  var f=$('betVal'),typing=document.activeElement===f;
  if(!seg.children.length){
    typedBet();
    SUMS.forEach(function(v){
      var b=el('button','',v);b.dataset.n=v;b.onclick=function(){f.blur();betSum(v);};seg.appendChild(b);
    });
  }
  Array.from(seg.children).forEach(function(b){var v=+b.dataset.n;b.classList.toggle('on',!!pick&&v===n1);b.disabled=!pick||v>room(cur);});
  if(!typing)f.value=n1;
  f.disabled=poor||!pick;
  setText($('betOn'),pick?'Your bet on '+pick.name:'Your bet');
  setText($('betAll'),'All bets: '+all+' of '+most()+' coins');
  setText($('betNote'),!list.length?'Nobody to bet on yet.':poor?'You need at least '+MIN+coinsWord(MIN)+' to bet.':
    typing&&+f.value&&+f.value!==n1?range():
    pick&&!n1?(inWay(cur)?oneText(inWay(cur)):room(cur)?'Choose how much.':'Nothing left. Lower another bet first.'):
    !ok&&list.some(function(p){return p.bot;})?'Bets on bots need '+BOTS_MIN+' bots or more.':
    !pick?(oneOnly()?'Choose a player. With '+players.size+' players you can bet on only one.':'Choose a player. You can bet on more than one.'):
    list.some(function(p){return used(p)>=DAY_MAX;})?'You can bet on the same player '+DAY_MAX+' times a day. More tomorrow!':'');
  setText($('betIf'),pick?'If '+pick.name+' finishes':'If your player finishes');
  var t=$('betPay'),n=players.size,win=betWin(S.diff,S.rounds,pick?pick.bot:list.every(function(p){return p.bot;})),rows=[];t.innerHTML='';
  for(var k=1;k<=Math.min(PAYS.length+1,n-1);k++)rows.push([nth(k),betPays(n1,k,n,win),times(k,win)]);
  rows.push([n>PAYS.length+2?nth(PAYS.length+2)+' or lower':'Last',0,0]);
  if(n>1)rows.forEach(function(q){
    var d=el('div'),c=el('b',null,!q[2]?'nothing':q[2]+'x'+(n1?' = '+q[1]:' your bet'));
    c.style.color=tone(q[2]>1?PAL.acid:q[2]===1?PAL.ink:PAL.dim);
    d.append(el('span',null,q[0]),c);t.appendChild(d);
  });
}
