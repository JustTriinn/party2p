/* party2p — goals: something to do this hour, today, this week and this month, for coins.
   Everybody in the same time zone gets the same goals, because they are picked by the calendar
   and not at random. All of them can be done against bots. Coins are paid the moment a goal is
   done; one you miss is simply replaced by the next, nothing is taken away.
   Counted at the end of each round you played, from the same event that pays the coins, so
   every browser counts only its own player and nothing is sent. Small and Chill rounds do not count, see why(). */
import {PAL,MODES,MKEYS} from './constants.js';
import {S,G,ME} from './state.js';
import {$,el,setText,isTouch,pick} from './utils.js';
import {earnGoal,coins,spend} from './coins.js';
import {A} from './audio.js';
import {roundRun} from './bests.js';
import {toast} from './ui.js';

/* a round counts with this many in it at the start, players and bots together: winning against one
   or two was too easy (Josh, 2026-12-31). Those who leave during the round do not spoil it.
   And nothing counts on Chill (Josh, the same day). why: what is wrong with n playing, or '' */
const LEAST=6;
function why(n){
  return [S.diff==='chill'?'Goals do not count on Chill.':'',n<LEAST?'Goals need '+LEAST+' or more playing, bots included.':''].filter(Boolean).join(' ');
}

/* What can be counted: what the goal says for n of it, and what one round adds. mine: your row
   in the roundend event, rows: all of them, run: your round as bests.js followed it, bag: what is
   kept for this period. best: it has to happen in one round, so the best round counts, not the sum */
function named(m){return MODES[m].name;}
function times(n){return n===1?'':' '+n+' times';}
function home(m){return function(mine,rows,run){return run.mode===m&&run.time!==null?1:0;};}
function lasted(m){return function(mine,rows,run){return run.mode===m?run.t:0;};}
function placed(r){return r[4]!==-1;}   /* -1 is a DNF */
function won(r){return placed(r)&&r[1]===1;}
const COUNT={
  rounds:{say:function(n){return 'Play '+n+' rounds to the end';},add:function(){return 1;}},
  wins:{say:function(n){return n===1?'Win a round':'Win '+n+' rounds';},add:function(mine){return won(mine)?1:0;}},
  beat:{say:function(n){return 'Finish ahead of '+n+' players or bots';},add:function(mine,rows){
    return placed(mine)?rows.filter(function(r){return !placed(r)||r[1]>mine[1];}).length:0;}},
  ko:{say:function(n){return 'Knock out '+n+' in '+named('royale');},add:function(mine,rows,run){return run.mode==='royale'?run.kills:0;}},
  crown:{say:function(n){return 'Hold the crown for '+n+' seconds in '+named('hill');},add:function(mine,rows,run){return run.mode==='hill'?run.held:0;}},
  floors:{say:function(n){return 'Survive '+n+' floors in '+named('craze');},add:function(mine,rows,run){return run.mode==='craze'?Math.max(0,run.floor-1):0;}},
  tile:{say:function(n){return 'Survive '+n+' seconds in '+named('tile');},add:lasted('tile')},
  tag:{say:function(n){return 'Survive '+n+' seconds in '+named('tag');},add:lasted('tag')},
  race:{say:function(n){return 'Finish '+named('race')+times(n);},add:home('race')},
  lava:{say:function(n){return 'Reach the top in '+named('lava')+times(n);},add:home('lava')},
  freeze:{say:function(n){return 'Reach the goal in '+named('freeze')+times(n);},add:home('freeze')},
  top:{say:function(n){return 'Finish '+n+' rounds in the top 3';},add:function(mine,rows){
    return placed(mine)&&mine[1]<=3?1:0;}},
  modes:{say:function(n){return 'Play '+n+' different gamemodes';},add:function(mine,rows,run,bag){
    var bit=1<<MKEYS.indexOf(run.mode),seen=bag.seen||0;   /* one bit for each gamemode */
    bag.seen=seen|bit;return seen&bit?0:1;}},
  twist:{say:function(n){return 'Play '+n+' twist rounds to the end';},add:function(){return G.twist?1:0;}},
  chaos:{say:function(n){return 'Play '+n+' rounds on Chaos difficulty';},add:function(){return S.diff==='chaos'?1:0;}},
  chaoswin:{say:function(n){return 'Win '+(n===1?'a round':n+' rounds')+' on Chaos difficulty';},add:function(mine){return S.diff==='chaos'&&won(mine)?1:0;}},
  onetile:{best:true,say:function(n){return 'Survive '+n+' seconds in one round of '+named('tile');},add:lasted('tile')},
  onetag:{best:true,say:function(n){return 'Survive '+n+' seconds in one round of '+named('tag');},add:lasted('tag')},
  oneko:{best:true,say:function(n){return 'Knock out '+n+' in one round of '+named('royale');},add:function(mine,rows,run){return run.mode==='royale'?run.kills:0;}},
  onecrown:{best:true,say:function(n){return 'Hold the crown for '+n+' seconds in one round of '+named('hill');},add:function(mine,rows,run){return run.mode==='hill'?run.held:0;}},
  onefloor:{best:true,say:function(n){return 'Get to floor '+n+' in '+named('craze');},add:function(mine,rows,run){return run.mode==='craze'?run.floor:0;}}
};
/* and for every gamemode: play:tile, win:tile and so on */
MKEYS.forEach(function(m){
  function some(n){return (n===1?'a round':n+' rounds')+' of '+named(m);}
  COUNT['play:'+m]={say:function(n){return 'Play '+some(n);},add:function(mine,rows,run){return run.mode===m?1:0;}};
  COUNT['win:'+m]={say:function(n){return 'Win '+some(n);},add:function(mine,rows,run){return run.mode===m&&won(mine)?1:0;}};
});

/* pays: coins for each. show: how many at once. pool: [what, how many], taken in this order and
   then from the start again, `show` at a time. The length of a pool should not divide by show, nor
   the one for the hours by 2 or 3: then the combinations, and the goal at your usual hour, keep
   changing. There are 12 for the months, one for each. No kind twice within `show` in a row. */
const PERIODS={
  hour:{name:'This hour',pays:15,show:1,pool:[
    ['rounds',3],['ko',3],['race',1],['beat',10],['win:tile',1],['play:hill',2],['top',2],['tag',45],['onefloor',8],
    ['wins',1],['lava',1],['modes',3],['crown',20],['play:freeze',2],['chaos',2],['win:tag',1],['beat',15],['play:royale',2],
    ['tile',60],['win:craze',1],['play:race',2],['rounds',4],['freeze',1],['oneko',2],['win:hill',1]]},
  day:{name:'Today',pays:20,show:3,pool:[
    ['rounds',8],['ko',6],['lava',2],['wins',3],['crown',40],['race',2],['beat',30],['floors',20],['freeze',3],['top',5],
    ['tile',120],['win:royale',1],['modes',5],['tag',150],['win:race',1],['twist',2],['onecrown',15],['play:lava',3],
    ['chaos',4],['onetile',40],['win:freeze',2],['rounds',10],['oneko',4],['play:tag',3],['chaoswin',1],['onefloor',12],
    ['win:lava',1],['beat',40],['play:hill',3],['onetag',60],['modes',6],['win:craze',2],['play:royale',3],['wins',4]]},
  week:{name:'This week',pays:100,show:2,pool:[
    ['rounds',40],['ko',25],['beat',120],['crown',150],['wins',10],['floors',100],['top',20],['race',8],['win:tag',4],
    ['tile',600],['twist',10],['lava',8],['chaoswin',4],['tag',600],['freeze',10],['win:royale',3],['chaos',20]]},
  month:{name:'This month',pays:400,show:1,pool:[
    ['rounds',150],['ko',100],['wins',40],['race',25],['beat',500],['crown',600],['top',80],['floors',300],['chaoswin',15],
    ['lava',25],['twist',40],['freeze',30]]}
};
const ALL=Object.keys(PERIODS);
/* which hour, day, week (from Monday) or month it is, counted from 1970 in local time */
function number(per,d){
  var day=Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5;
  return per==='hour'?day*24+d.getHours():per==='day'?day:per==='week'?Math.floor((day+3)/7):d.getFullYear()*12+d.getMonth();
}
function ends(per,d){
  var y=d.getFullYear(),m=d.getMonth(),a=d.getDate();
  return per==='hour'?new Date(y,m,a,d.getHours()+1):per==='day'?new Date(y,m,a+1):
    per==='week'?new Date(y,m,a+7-(d.getDay()+6)%7):new Date(y,m+1,1);
}
function left(ms){
  var min=Math.max(1,Math.ceil(ms/6e4)),h=Math.floor(min/60),days=Math.floor(h/24);
  function and(n,unit){return n?' '+n+unit:'';}
  return days>1?days+' days':days?'1 day'+and(h%24,' h'):h?h+' h'+and(min%60,' min'):min+' min';
}

/* The only code that knows where they are kept: {hour: {k: its number, n: {what: how far},
   g: [[what, how many], ...] after a respin, otherwise it follows the calendar}, ...} */
var KEY='party2p.goals',mem={};   /* mem: for this visit only, when the browser blocks storage */
function load(){
  try{
    var s=localStorage.getItem(KEY);
    if(s===null)return mem;
    var g=JSON.parse(s);return g&&typeof g==='object'?g:{};
  }catch(e){return mem;}
}
function save(g){mem=g;try{localStorage.setItem(KEY,JSON.stringify(g));}catch(e){}}

/* a respun list, if it is whole and from this very hour, day, week or month */
function respun(s,k,show){
  return s&&s.k===k&&Array.isArray(s.g)&&s.g.length===show&&s.g.every(function(g){
    return Array.isArray(g)&&Object.prototype.hasOwnProperty.call(COUNT,g[0])&&g[1]>0;})?s.g:null;
}
/* every goal there is right now: {per, what, need, have, done} */
function current(saved,d){
  var list=[];
  ALL.forEach(function(per){
    var P=PERIODS[per],k=number(per,d),s=saved[per],n=s&&s.k===k&&s.n||{},mine=respun(s,k,P.show);
    for(var i=0;i<P.show;i++){
      var g=mine?mine[i]:P.pool[(k*P.show+i)%P.pool.length],have=Math.min(g[1],Math.max(0,+n[g[0]]||0));
      list.push({per:per,what:g[0],need:g[1],have:have,done:have>=g[1]});
    }
  });
  return list;
}
function say(g){return COUNT[g.what].say(g.need);}

var news='',big=false;   /* the line on the results screen, and whether a goal was done */
/* rows as in the roundend event */
export function goalsRound(rows){
  var run=roundRun(),mine=rows.find(function(r){return r[0]===ME;});
  /* counted: a player who comes back between two rounds gets the same event again */
  if(run&&run.counted)return;
  news='';big=false;
  if(!run||!mine)return;
  run.counted=true;
  if(G.first)return;
  if(why(G.starters)){news='This round did not count. '+why(G.starters);return;}
  var d=new Date(),was=load(),now={},moved=[],done=[],paid=0;   /* read again: another tab may have saved too */
  ALL.forEach(function(per){
    var k=number(per,d),old=was[per];now[per]={k:k,n:{}};
    if(old&&old.k===k&&old.n&&old.n.seen)now[per].n.seen=old.n.seen;
    if(respun(old,k,PERIODS[per].show))now[per].g=old.g;
  });
  current(was,d).forEach(function(g){
    var C=COUNT[g.what],add=g.done?0:C.add(mine,rows,run,now[g.per].n);
    if(C.best)add=Math.max(0,add-g.have);
    g.have=Math.min(g.need,+(g.have+add).toFixed(1));
    now[g.per].n[g.what]=g.have;
    if(!add)return;
    if(g.have>=g.need){done.push(g);paid+=PERIODS[g.per].pays;}else moved.push(g);
  });
  save(now);
  if(done.length){
    earnGoal(paid);big=true;
    done.forEach(function(g){toast('Goal done: '+say(g)+' · +'+PERIODS[g.per].pays+' coins',PAL.amber);});
    news=(done.length>1?done.length+' GOALS DONE':'GOAL DONE · '+say(done[0]))+' · +'+paid+' coins';
  }else if(moved.length){
    /* the one you are closest to */
    var g=moved.sort(function(a,b){return b.have/b.need-a.have/a.need;})[0];
    news='Goal: '+say(g)+' · '+Math.floor(g.have)+'/'+g.need;
  }
  showGoals();
}
export function showRoundGoal(){
  var line=$('resGoal');line.hidden=!news;line.classList.toggle('new',big);line.textContent=news;
}

var drawn='';
/* ---- respin: new goals for coins (Josh, 2026-12-31) ---- */
/* Every goal you have not finished is swapped for another from the same list, and starts at 0.
   Finished ones stay, so a goal that was paid cannot come back. */
const SPIN=500,SURE=5000,WAIT=600;   /* coins; ms to press again; ms before that counts, for a double click */
var ask=null;   /* pressed once: {at: when, list: the goals it was about} */
function open(){return current(load(),new Date()).filter(function(g){return !g.done;});}
function names(list){return JSON.stringify(list.map(function(g){return [g.per,g.what,g.need];}));}
export function spinGoals(){
  var now=Date.now(),list=open();
  if(!list.length||coins()<SPIN)return;
  /* not when a new hour changed the goals between the two presses */
  if(!ask||now-ask.at>SURE||ask.list!==names(list)){ask={at:now,list:names(list)};showGoals();return;}
  if(now-ask.at<WAIT)return;
  ask=null;
  if(!spend(SPIN))return;
  var d=new Date(),was=load(),next={};
  ALL.forEach(function(per){
    var mine=current(was,d).filter(function(g){return g.per===per;}),used=mine.map(function(g){return g.what;}),
      k=number(per,d),old=was[per]&&was[per].k===k&&was[per].n||{},s=next[per]={k:k,n:{}};
    s.g=mine.map(function(g){
      var get=[g.what,g.need];
      if(g.done)s.n[g.what]=g.have;
      else{get=pick(PERIODS[per].pool.filter(function(q){return used.indexOf(q[0])<0;}));used.push(get[0]);}
      if(get[0]==='modes'&&g.done)s.n.seen=old.seen;
      return get;
    });
  });
  save(next);A.sfx('win');toast(list.length===1?'1 new goal':list.length+' new goals',PAL.amber);showGoals();
}
export function spinOff(){ask=null;}
function spinButton(list){
  var b=$('btnSpin'),n=list.filter(function(g){return !g.done;}).length,short=SPIN-coins();
  if(ask&&(Date.now()-ask.at>SURE||!n||short>0))ask=null;
  b.disabled=!n||short>0;b.classList.toggle('sure',!!ask);
  setText($('spinTxt'),!n?'ALL GOALS DONE':ask?'PRESS AGAIN TO PAY '+SPIN:short>0?'RESPIN · NEED '+short+' MORE':'RESPIN · '+SPIN+' COINS');
  $('goalRule').classList.toggle('sure',!!ask);
  setText($('goalRule'),ask?'You get '+(n===1?'1 new goal':n+' new goals')+' for the '+(n===1?'one':'ones')+' you have not finished. Their progress is lost.':
    'Rounds count on Classic and Chaos with '+LEAST+' or more playing, bots included.');
}

/* in the lobby, before a match that does not count */
export function goalNote(n){
  $('goalNote').hidden=!why(n);$('goalNote').textContent=why(n);
}
/* the chip at the top, and the page itself while it is open */
export function showGoals(){
  var d=new Date(),list=current(load(),d),shown=G.screen==='goals';
  setText($('goalVal'),list.filter(function(g){return g.done;}).length+'/'+list.length);
  if(!shown)return;
  spinButton(list);
  var state=JSON.stringify(list);
  if(state!==drawn||!$('goalList').firstChild){
    drawn=state;$('goalList').textContent='';
    ALL.forEach(function(per){
      var s=el('section'),head=el('h3',null,PERIODS[per].name);
      head.appendChild(el('span','left'));s.dataset.per=per;s.appendChild(head);
      list.filter(function(g){return g.per===per;}).forEach(function(g){s.appendChild(row(g));});
      $('goalList').appendChild(s);
    });
  }
  Array.from($('goalList').children).forEach(function(s){
    setText(s.querySelector('.left'),'new in '+left(ends(s.dataset.per,d)-d));
  });
}
function row(g){
  var r=el('div','goal'+(g.done?' done':'')),bar=el('div','bar'),fill=el('i'),pay=el('span','coins','+'+PERIODS[g.per].pays);
  r.appendChild(el('span','what',say(g)));
  pay.prepend(el('i','coin'));r.appendChild(pay);
  fill.style.width=100*g.have/g.need+'%';bar.appendChild(fill);r.appendChild(bar);
  r.appendChild(el('span','far',g.done?'DONE':Math.floor(g.have)+'/'+g.need));
  return r;
}
/* ---- during a round: the goals on the right of the screen ---- */
/* the gamemode a goal needs. These also move while you play; the rest are known when the round ends */
const MODE={ko:'royale',crown:'hill',floors:'craze',tile:'tile',tag:'tag',race:'race',lava:'lava',freeze:'freeze',
  onetile:'tile',onetag:'tag',oneko:'royale',onecrown:'hill',onefloor:'craze'};
/* can this round bring it closer? */
function useful(g,bag){
  var m=MODE[g.what]||g.what.split(':')[1];
  return m?m===G.mode:g.what==='twist'?!!G.twist:/^chaos/.test(g.what)?S.diff==='chaos':
    g.what!=='modes'||!((bag.seen||0)>>MKEYS.indexOf(G.mode)&1);
}
/* the free height on the right: under what hangs at the top, above what stands at the bottom */
const ABOVE=['#topbar','.hudtop','#royMap','#royDmg','#fpsChip'],BELOW=['#help','#jumpBtn','#fireBtn','#giveBtn','#rocketBtn','#duckBtn','#aimBtn','#bagBtn','#gunBtn','#healBtn','#stockBtn','#deadBanner'];
function room(box){
  var r=box.getBoundingClientRect(),top=0,end=innerHeight-8;
  function side(q){var b=document.querySelector(q).getBoundingClientRect();return b.width&&b.right>r.left&&b.left<r.right?b:null;}
  ABOVE.concat(G.mode==='craze'?'#crazeCall':[]).forEach(function(q){var b=side(q);if(b)top=Math.max(top,b.bottom);});
  BELOW.forEach(function(q){var b=side(q);if(b)end=Math.min(end,b.top);});
  return [Math.ceil(top)+6,Math.floor(end)-6];
}
var wait=0,last='';
/* every frame; looks four times a second, and touches the page only when something changed */
export function goalsHud(dt){
  wait-=dt;if(wait>0)return;
  wait=.25;
  var d=new Date(),saved=load(),run=roundRun(),box=$('goalHud');
  var list=current(saved,d).filter(function(g){return !g.done;});
  list.forEach(function(g){
    var s=saved[g.per],bag=s&&s.k===number(g.per,d)&&s.n||{};
    /* 2: needs this very gamemode, 1: any round helps, 0: not this one */
    g.now=!useful(g,bag)?0:MODE[g.what]||g.what.indexOf(':')>0?2:1;
    if(!MODE[g.what]||!run||run.counted||why(G.starters))return;
    var C=COUNT[g.what],add=C.add(null,null,run,bag);
    g.have=Math.min(g.need,C.best?Math.max(g.have,add):g.have+add);
  });
  /* what you can work on now comes first: a small screen shows only the first few,
     and a phone at most two, to keep the view free */
  list.sort(function(a,b){return b.now-a.now;});
  if(isTouch())list=list.slice(0,2);
  var no=G.first?'':why(G.starters);if(no||G.first)list=[];   /* the first match has enough to read */
  var fit=room(box),state=no+fit+' '+innerWidth+' '+G.mode+JSON.stringify(list.map(function(g){return [g.per,g.what,Math.floor(g.have),g.now];}));
  if(state===last)return;
  last=state;
  box.replaceChildren(el('h5',null,'GOALS'),...list.map(function(g){
    var r=el('div','hgoal'+(g.now?'':' later')+(g.have>=g.need?' done':'')),bar=el('div','bar'),fill=el('i');
    r.appendChild(el('span','what',say(g)));
    r.appendChild(el('span','far',g.have>=g.need?'DONE':Math.floor(g.have)+'/'+g.need));
    fill.style.width=100*g.have/g.need+'%';bar.appendChild(fill);r.appendChild(bar);return r;
  }));
  if(no)box.appendChild(el('p',null,no));
  box.style.top=fit[0]+'px';
  while(box.children.length>1&&box.getBoundingClientRect().bottom>fit[1])box.lastChild.remove();
  box.classList.toggle('on',box.children.length>1);
}

/* a new hour can start while you are looking */
setInterval(function(){if(G.phase==='menu'||G.phase==='lobby')showGoals();},1000);
addEventListener('storage',function(e){if(e.key===KEY||e.key===null)showGoals();});
