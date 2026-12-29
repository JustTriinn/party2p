/* party2p — giving the potato away with a button (E, or GIVE on a phone)
   Touching someone passes it by itself, see hostModes in sim.js. This reaches further, GIVE
   metres, under the same rules: not before the wait is over, not through walls or the ground.
   The host decides. A guest asks with 'give', naming who it saw in reach. */
import {GIVE} from './constants.js';
import {now} from './utils.js';
import {G,CAM,ME,players,me,aliveList} from './state.js';
import {NET,netSend} from './net.js';
import {tagClear} from './potato-map.js';

const EARLY=.3,           /* seconds a press is remembered, so one just before the wait ends counts */
      LAG=.8;             /* metres more for a guest: it saw everyone a moment ago */
var target=null;

/* is q close enough to p, with nothing in between? A low wall does not stop it */
export function canReach(p,q,reach){
  return q!==p&&q.alive&&!q.spec&&Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z)<reach&&
    tagClear(p.x,p.y+1.25,p.z,q.x,q.y+1.25,q.z);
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
export function giveTick(){
  target=holding()&&G.passCd<=0&&!(me().stunT>0)?inReach(me(),GIVE,CAM.yaw*Math.PI/180):null;
}
export function giveTo(){return target&&holding()&&target.alive?target:null;}
export function givePress(){
  if(!holding()||G.paused||G.passCd>EARLY)return;
  if(NET.role==='guest')netSend(NET.hostConn,{t:'ev',k:'give',id:target?target.id:''});
  else ask(me(),target?target.id:'',0);
}
/* ---- host ---- */
function ask(p,id,lag){p.give={at:now(),id:id,lag:lag};}
export function giveFromGuest(p,d){if(G.holder===p.id)ask(p,String(d.id||''),LAG);}
/* the holder h may pass and touches nobody: did it ask to give? Answers with who gets it */
export function giveNow(h){
  var g=h.give;if(!g)return null;
  if(now()-g.at>EARLY){h.give=null;return null;}
  if(h.stunT>0)return null;
  var q=players.get(g.id),reach=GIVE+g.lag;
  return q&&canReach(h,q,reach)?q:inReach(h,reach,h.yaw*Math.PI/180);
}
/* a bot that holds it: gives once someone has been in reach for `wait` seconds */
export function giveBot(p,b,dt,wait){
  var q=G.passCd<=0&&!(p.stunT>0)?inReach(p,GIVE):null;
  b.reach=q?(b.reach||0)+dt:0;
  if(b.reach>wait){b.reach=0;ask(p,q.id,0);}
}
