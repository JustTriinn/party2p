/* party2p — first.js
   The first match of a new player, and the tips on screen while they learn (Josh, 2027-01-01:
   "easy first short match").

   FIRST MATCH: QUICK PLAY or SOLO PRACTICE, for somebody who never finished a match in this
   browser. Alone with bots: three short rounds of gamemodes that are easy to understand, on
   Chill with even slower bots, and one more chance in each round. Who is out or has finished
   does not have to wait for the bots. G.first is true from its start until the menu or the
   lobby. It pays coins like any match on Chill, and does not count for goals, prizes for
   winning or the SOLO leaderboard.
   Who quits it gets it again with QUICK PLAY, TRIES times in all; SOLO PRACTICE only offers it once.

   TIPS: one short line at a time, the first time somebody plays a gamemode, also in a friend's
   party, and only on their own screen. Who played before this was added gets them too (Josh,
   2027-01-01), but not for a gamemode with stats or a best in this browser, nor how to move. */
import {PAL,DIFFS,GRID,SPD} from './constants.js';
import {$,el,isTouch} from './utils.js';
import {S,G,IN,me,setPos} from './state.js';
import {tileXZ} from './world.js';
import {hostParty} from './net.js';
import {startMatch} from './match.js';
import {announce} from './ui.js';

const ORDER=['freeze','tile','hill'],BOTS=5,TRIES=2;
const CLOCK={freeze:85,tile:45,hill:60};   /* seconds a round lasts at most */
const READ=5.6;                            /* seconds of countdown: time to read the first tip */
const WAIT=2.5;                            /* seconds from being out or home until the results */
/* on top of Chill, see DIFFS in constants.js */
const EASY={bs:4.1,fail:.07,grace:.8,gr:[2.6,4.4],rr:[1.4,2.2],sud:9,tnt:{slip:.42,sloppy:.95,stall:.03},
  hill:{react:2.4,off:34,push:.4,pace:.95,pads:.1}};

/* [BRACKETS] are keys or buttons. Two texts: with a keyboard, and on a touch screen */
const MOVE=['[W] [A] [S] [D] to run, [MOUSE] to look around','Left thumb to run, right thumb to look around'],
      UNLOCKED='[CLICK] the game, then look around with the [MOUSE]. Run with [W] [A] [S] [D]',
      JUMP=['[SPACE] to jump. Hold [SHIFT] to run faster','Tap [JUMP] to jump. Push the stick all the way to run faster'];
const TIPS={
  freeze:['Run to the goal on GREEN. Stand still on RED!','TURNING means red comes next: let go and stop'],
  tile:['Every tile you step on falls. Be the last one standing!','Keep moving, and jump over the holes'],
  tag:['Do not hold the potato when it bursts!','Got it? Run into somebody to pass it on','No potato? Stay away from whoever has it'],
  lava:['Climb! The lava below you keeps rising','First one on the top wins'],
  race:['Run to the finish. If you fall in, you start over','Watch how an obstacle moves before you go'],
  craze:['A color is called at the top of the screen','Run to a square in that color before the others fall'],
  hill:['Stand on top of the hill to wear the crown',['[CLICK] close to somebody to shove them off','Tap [SHOVE] close to somebody to shove them off'],'Hold the crown for 25 seconds and you win'],
  royale:['Find a gun on the ground and run over it',['[CLICK] to shoot, [RIGHT CLICK] to aim','Hold [FIRE] to shoot, tap [AIM] to zoom in'],'Stay inside the zone. The last one alive wins']
};

/* The only code that knows where it is kept: {n: first matches started, done: 1 after a whole
   match, seen: gamemodes whose tips were shown}. Who played before this was added gets one with
   done 1 at their first tip, so never a first match; old: only until that is saved. */
const KEY='party2p.first',OLD=['stats','bests','wins','wallet','goals'];
/* null: storage is blocked and we cannot know */
function load(){
  try{
    var s=JSON.parse(localStorage.getItem(KEY));
    if(s&&typeof s==='object')return {n:s.n|0,done:s.done?1:0,seen:Array.isArray(s.seen)?s.seen:[]};
    var old=OLD.some(function(k){return localStorage.getItem('party2p.'+k)!==null;});
    return {n:0,done:old?1:0,seen:[],old:old};
  }catch(e){return null;}
}
/* stats and bests are both kept by gamemode */
function played(m){
  return ['stats','bests'].some(function(k){
    try{return !!JSON.parse(localStorage.getItem('party2p.'+k))[m];}catch(e){return false;}
  });
}
function save(s){delete s.old;try{localStorage.setItem(KEY,JSON.stringify(s));}catch(e){}}

/* ---- the first match ---- */
var kept=null,chances=0,held=false;   /* held: caught on this red light already, and let off */
export function firstDue(solo){var s=load();return !!s&&!s.done&&s.n<(solo?1:TRIES);}
export function startFirst(){
  var s=load();s.n++;save(s);
  kept={rounds:S.rounds,order:S.order,vote:S.vote,twists:S.twists,diff:S.diff,chill:DIFFS.chill};
  S.rounds=ORDER.length;S.order=ORDER.slice();S.vote=S.twists=false;S.diff='chill';
  DIFFS.chill=Object.assign({},DIFFS.chill,EASY);
  hostParty(true,true);S.bots=BOTS;
  G.first=true;startMatch(true);
}
/* back at the menu or in the lobby: everything as it was */
export function firstEnd(){
  G.first=false;hide();
  if(!kept)return;
  S.rounds=kept.rounds;S.order=kept.order;S.vote=kept.vote;S.twists=kept.twists;S.diff=kept.diff;DIFFS.chill=kept.chill;kept=null;
}
/* match.js, just before somebody goes out: true lets them off, once a round */
export function spare(p,cause){
  if(p.bot)return false;
  if(cause==='moved'&&held)return true;
  if(chances<1)return false;
  chances--;
  if(cause==='moved')held=true;
  else{
    /* back on a tile nobody has touched, as close to the middle as there is */
    var at=null,best=Infinity;
    G.tiles.forEach(function(on,k){
      if(!on||k in G.tileW)return;
      var c=tileXZ((k/GRID)|0,k%GRID),d=Math.hypot(c[0],c[1]);
      if(d<best){best=d;at=c;}
    });
    if(!at)return false;
    setPos(p,at[0],.1,at[1]);p.vx=p.vz=p.vy=p.kx=p.kz=0;
  }
  announce('ONE MORE CHANCE!',PAL.amber,'warn');
  say(cause==='moved'?'You moved on red. Stand still until it is green':'You fell, but you are back up. Keep running!',4.5);
  return true;
}

/* ---- tips ---- */
var list=[],left=0,ran=0;
function hide(){left=0;$('tip').classList.remove('on');$('ui').classList.remove('tipped');}
function say(t,sec){
  var b=$('tip');b.replaceChildren();
  t.split(/\[(.+?)\]/).forEach(function(part,i){if(part)b.appendChild(i%2?el('b',null,part):document.createTextNode(part));});
  b.classList.remove('on');void b.offsetWidth;b.classList.add('on');$('ui').classList.add('tipped');left=sec;
}
function next(){
  var t=list.shift();
  if(!t){hide();return;}
  ran=0;
  say(t===MOVE&&!isTouch()&&!IN.locked?UNLOCKED:Array.isArray(t)?t[isTouch()?1:0]:t,t===MOVE?9:4.6);
  list.now=t;
}
/* events.js, at the start of every round, on every machine */
export function firstRound(){
  var p=me(),s=load(),m=G.mode;
  hide();list=[];chances=1;held=false;
  if(G.first){G.timer=CLOCK[m];G.cd=READ;}
  if(!s||!p||p.spec||!TIPS[m]||(!G.first&&(s.seen.indexOf(m)>=0||played(m))))return;
  list=TIPS[m].slice();
  /* how to move comes with the very first one, or again when the first match starts over */
  if((!s.seen.length&&!s.old)||(G.first&&!G.ridx))list.splice(1,0,MOVE,JUMP);
  if(s.seen.indexOf(m)<0)s.seen.push(m);
  save(s);
  next();
}
/* loop.js, every step of play */
export function firstTick(dt){
  var p=me();if(!p)return;
  if(G.first){
    if(G.ph!==2)held=false;
    if((!p.alive||p.finished)&&!(G.ending>0))G.ending=WAIT;
  }
  if(!(left>0))return;
  if(!p.alive||p.finished){list=[];hide();return;}
  ran+=p.speed*dt;left-=dt;
  /* whoever runs already needs no more help with that */
  if(list.now===MOVE&&ran>SPD*1.5)left=Math.min(left,.3);
  if(left<=0)next();
}
/* events.js, after the last round */
export function firstDone(){
  var s=load();hide();
  if(s&&!s.done){s.done=1;save(s);}
}
