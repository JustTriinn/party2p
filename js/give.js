/* party2p — giving the potato away: by touching someone, or with a button (E, GIVE on a phone)
   Touching passes it by itself. The button reaches further, GIVE metres, under the same rules: not before the wait is over, not through walls or the ground.
   The host decides. A guest asks with 'give', naming who it touched or saw in reach: the host
   hears late where a guest is, so by its own count a guest chasing someone never gets there. */
import {GIVE,HURRY_HELD,HURRY_LEFT} from './constants.js';
import {now} from './utils.js';
import {G,CAM,ME,players,me,aliveList} from './state.js';
import {NET,netSend} from './net.js';
import {tagClear} from './potato-map.js';
import {beanReach} from './twist.js';

const EARLY=.3,           /* seconds a press is remembered, so one just before the wait ends counts */
      LAG=.8;             /* metres more for a guest: it saw everyone a moment ago */
var target=null,held=0,askAt=-9;

/* is q close enough to p, with nothing in between? A low wall does not stop it */
export function canReach(p,q,reach){
  return q!==p&&q.alive&&!q.spec&&Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z)<reach&&
    tagClear(p.x,p.y+1.25,p.z,q.x,q.y+1.25,q.z);
}
/* Do they touch? Measured sideways, because someone who jumps or stands on a crate is just as
   close; TALL = how much higher one of them may be. Solid players stop .8 apart, and nothing
   fits between two who are nearer than SKIN, so only beyond that a wall can be in the way. */
const TOUCH=1.35,SKIN=1.1,TALL=1.7;
export function touching(p,q){
  if(q===p||!q.alive||q.spec||Math.abs(q.y-p.y)>=TALL)return false;
  var l=Math.hypot(q.x-p.x,q.z-p.z),far=TOUCH*beanReach();
  return l<Math.min(SKIN,far)||(l<far&&tagClear(p.x,p.y+1.25,p.z,q.x,q.y+1.25,q.z));
}
/* Who p would give it to: the nearest, or with a yaw (radians) rather someone p looks at */
function inReach(p,reach,yaw){
  var best=null,least=1e9;
  aliveList().forEach(function(q){
    var dx=q.x-p.x,dz=q.z-p.z,l=Math.hypot(dx,dz),v=l;
    if(yaw!=null)v+=1.2*(1-(dx*Math.sin(yaw)+dz*Math.cos(yaw))/Math.max(.01,l));
    if(v<least&&canReach(p,q,reach)){least=v;best=q;}
  });
  return best;
}
/* ---- your own button ---- */
function holding(){var p=me();return G.mode==='tag'&&G.phase==='play'&&G.holder===ME&&!!p&&p.alive&&!p.spec;}
/* every machine, each step of play: who you could give it to right now */
export function giveTick(dt){
  held=holding()?held+dt:0;
  target=holding()&&G.passCd<=0&&!(me().stunT>0)?inReach(me(),GIVE,CAM.yaw*Math.PI/180):null;
  /* a guest who touches someone on its own screen tells the host, until the host agrees */
  if(NET.role==='guest'&&holding()&&G.passCd<=0&&now()-askAt>.12){
    var q=aliveList().find(function(q){return touching(me(),q);});
    if(q){askAt=now();netSend(NET.hostConn,{t:'ev',k:'give',id:q.id,touch:1});}
  }
}
/* 0 = no hurry yet; from then on 1 and up, by how many seconds it has lasted */
export function hurry(){
  if(!holding())return 0;
  var a=HURRY_HELD?held-HURRY_HELD:-1,b=HURRY_LEFT?HURRY_LEFT-G.fuse:-1;
  return Math.max(a,b)>=0?1+Math.max(a,b):0;
}
export function giveTo(){return target&&holding()&&target.alive?target:null;}
export function givePress(){
  if(!holding()||G.paused||G.passCd>EARLY)return;
  if(NET.role==='guest')netSend(NET.hostConn,{t:'ev',k:'give',id:target?target.id:''});
  else ask(me(),target?target.id:'',0);
}
/* ---- host ---- */
function ask(p,id,lag,touch){p.give={at:now(),id:id,lag:lag,touch:touch};}
export function giveFromGuest(p,d){if(G.holder===p.id)ask(p,typeof d.id==='string'?d.id:'',LAG,!!d.touch);}
/* the holder h may pass and touches nobody: did it ask to give? Answers with who gets it */
export function giveNow(h){
  var g=h.give;if(!g)return null;
  if(now()-g.at>EARLY){h.give=null;return null;}
  if(h.stunT>0&&!g.touch)return null;       /* touching works while stunned, the button does not */
  var q=players.get(g.id),reach=GIVE+g.lag;
  return q&&canReach(h,q,reach)?q:g.touch?null:inReach(h,reach,h.yaw*Math.PI/180);
}
/* a bot that holds it: gives once someone has been in reach for `wait` seconds */
export function giveBot(p,b,dt,wait){
  var q=G.passCd<=0&&!(p.stunT>0)?inReach(p,GIVE):null;
  b.reach=q?(b.reach||0)+dt:0;
  if(b.reach>wait){b.reach=0;ask(p,q.id,0);}
}
