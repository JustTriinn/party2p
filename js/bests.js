/* party2p — personal bests: the best you have done in each gamemode, kept in this browser.
   What counts as best (all times are game time, so difficulty speed does not change them):
     tile, tag           how long you lasted
     freeze, lava, race  how fast you finished
     craze               the floor you got to
     hill                seconds with the crown; once you have won, how fast you won
     royale              players and bots you knocked out
   Every browser works out its own player's result from the events it sees; nothing is sent.
   Alone, without bots, only the three finishing modes count: the others cannot be lost. */
import {MODES,PAL} from './constants.js';
import {S,G,ME,me,aliveList} from './state.js';
import {$,el} from './utils.js';
import {HOLD} from './hill.js';
import {timeText} from './race.js';
import {toast} from './ui.js';
import {twistCounts} from './twist.js';

const FINISH={freeze:1,lava:1,race:1};
/* The only code that knows where they are kept: {mode: {v: the number, win: 1 for a hill that
   was won, d: difficulty}} */
var KEY='party2p.bests',mem={};   /* mem: for this visit only, when the browser blocks storage */
function load(){
  try{
    var s=localStorage.getItem(KEY);
    if(s===null)return mem;
    var b=JSON.parse(s);return b&&typeof b==='object'?b:{};
  }catch(e){return mem;}
}
function save(b){mem=b;try{localStorage.setItem(KEY,JSON.stringify(b));}catch(e){}}
function best(mode){var b=load()[mode];return b&&isFinite(b.v)&&b.v!==null?b:null;}

/* r: a result as it is kept */
function text(mode,r){
  if(mode==='craze')return 'Floor '+r.v;
  if(mode==='royale')return r.v+(r.v===1?' knockout':' knockouts');
  if(mode==='hill')return r.win?'Won in '+timeText(r.v):'Crown for '+r.v.toFixed(1)+'s';
  return (FINISH[mode]?'Finished in ':'Lasted ')+timeText(r.v);
}
function beats(mode,a,b){
  if(!b)return true;
  if(!!a.win!==!!b.win)return !!a.win;
  return a.win||FINISH[mode]?a.v<b.v:a.v>b.v;
}

/* this round: t seconds played, floor, held and won (hill), kills, time (of your finish),
   now: your result, was: the best before it, fresh: now is a new best */
var run=null;
export function bestStart(){
  run={mode:G.mode,t:0,floor:0,held:0,won:0,kills:0,time:null,now:null,was:best(G.mode),fresh:false,
    skip:!twistCounts()};   /* easier or harder than usual: does not count as a best, but does for goals */
}
/* every step of play */
export function bestTick(dt){
  var p=me();
  if(!run||run.mode!==G.mode||!p||!p.alive||p.spec||p.finished)return;
  /* the last one standing has nothing left to outlast */
  if(FINISH[G.mode]||G.mode==='hill'||aliveList().length>1)run.t+=dt;
  /* not while falling: that floor is already lost, even if the next one comes back in time */
  if(G.mode==='craze'&&G.cz&&p.y>-1)run.floor=G.cz.n+1;
  if(G.mode==='hill'){
    run.held=Math.max(run.held,p.held||0);
    if(run.held>=HOLD&&!run.won)run.won=run.t;
  }
}
/* this round as followed here, or null when you were not in it from the start; also for goals.js */
export function roundRun(){return run&&run.mode===G.mode?run:null;}
export function bestKill(){if(run)run.kills++;}
export function bestFinish(time){if(run){run.time=time===undefined?run.t:time;settle();}}
function result(){
  if(FINISH[run.mode])return run.time===null?null:{v:run.time};
  if(G.starters<2)return null;
  if(run.mode==='hill')return run.won?{v:run.won,win:1}:{v:run.held};
  return {v:run.mode==='craze'?run.floor:run.mode==='royale'?run.kills:run.t};
}
/* you are out, home, or the round is over. Safe to call more than once a round */
export function settle(){
  var p=me();
  if(!run||run.skip||run.mode!==G.mode||!p||p.spec)return;
  var r=result();if(!r)return;
  r.v=+r.v.toFixed(1);r.d=S.diff;
  run.now=r;
  if(!(r.v>0)||!beats(run.mode,r,best(run.mode)))return;
  var b=load();b[run.mode]=r;save(b);   /* read again: another tab may have saved too */
  if(!run.fresh&&G.phase==='play')toast('New personal best: '+text(run.mode,r),PAL.amber);
  run.fresh=true;showBests();
}
/* for the page with lifetime stats; '' when there is none yet */
export function bestText(mode){var b=best(mode);return b?text(mode,b):'';}
/* the line on the results screen; rows as in the roundend event */
export function showRoundBest(rows){
  var line=$('resBest'),mine=run&&!run.skip&&run.mode===G.mode&&rows.some(function(r){return r[0]===ME;}),b=mine&&best(run.mode);
  line.hidden=!b;line.classList.toggle('new',!!b&&run.fresh);
  if(!b)return;
  line.textContent=run.fresh?'NEW PERSONAL BEST · '+text(run.mode,b)+(run.was?' · before: '+text(run.mode,run.was):'')
    :'Your best: '+text(run.mode,b)+(run.now?' · this round: '+text(run.mode,run.now):'');
}
/* under the names of the gamemodes on the main menu */
export function showBests(){
  document.querySelectorAll('.mchip').forEach(function(c){
    var m=c.dataset.mode,b=best(m),lab=c.querySelector('.mlab');
    if(!b||!MODES[m])return;
    if(!lab){lab=el('span','mlab',c.textContent);lab.appendChild(el('small'));c.lastChild.replaceWith(lab);}
    lab.lastChild.textContent=text(m,b);
    c.title='Your personal best, set on '+b.d;
  });
}
addEventListener('storage',function(e){if(e.key===KEY)showBests();});
