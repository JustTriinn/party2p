/* party2p — state module (split from the original single-file build) */
import {PCOLS,MKEYS,MANY_BOTS,CHAOS_HOLD,LAST_FAST,LAST_SEEN,LAST_PACE,NT,LAVA_START} from './constants.js';
import {now} from './utils.js';
import {cleanName} from './clean.js';

/* the name picked in the main menu, remembered in this browser; without one, a random PlayerNN */
const NAME_KEY='party2p.name',NO_NAME='Player'+((Math.random()*90+10)|0);
function tidyName(v){return cleanName(String(v||'').trim().slice(0,14)).trim();}
export function savedName(){try{return tidyName(localStorage.getItem(NAME_KEY));}catch(e){return '';}}
/* gives back the name as it was taken; an empty one forgets it */
export function setName(v){
  v=tidyName(v);S.name=v||NO_NAME;
  try{if(v)localStorage.setItem(NAME_KEY,v);else localStorage.removeItem(NAME_KEY);}catch(e){}
  return v;
}
export const S={name:savedName()||NO_NAME,col:PCOLS[0],bots:5,rounds:MKEYS.length,diff:'classic',
  order:MKEYS.slice(),wear:'',sens:1,fov:75,invert:0,view:0,raw:2,help:1,listed:true,twists:true,vote:false};
export const G={phase:'menu',screen:'menu',mode:'tag',order:[],ridx:0,timer:0,cd:0,countN:99,reT:0,ending:0,
  paused:false,solo:true,quick:false,first:false,fill:0,tiles:new Array(NT).fill(true),tileW:{},sudden:false,sudT:0,
  ph:0,phT:0,graceT:0,holder:null,giver:null,passCd:0,tt:20,fuse:20,reholder:0,finishN:0,
  lavaH:LAVA_START,lavaTarget:LAVA_START,lavaT:0,padT:{},fake:false,fakes:0,lavaRise:.14,deadCause:'',camTarget:null,spectateId:null,lavaSeed:0,twist:'',bounty:[],cz:null,raceT:0,raceErr:0,rockT:[],
  ballot:null,starters:0,zt:0,snapT:0,psT:0,lastHost:0,joinT:0};
export const CAM={yaw:0,pitch:0,syaw:0,spitch:18,sdist:19,fx:0,fy:2.2,fz:0,sfx:0,sfy:2.2,sfz:0,shake:0,red:0,roll:0,fov:75,cover:0,out:0,
  back:0,up:0,side:0,third:false,at:[0,0,0]};   /* third person, see view.js */
/* every gamemode is in the rotation: SHUFFLE, and not a choice of the host's own */
export function allModes(){return new Set(S.order).size===MKEYS.length;}
export let ME='H';
export function setME(v){ME=v;}
export const players=new Map(),beans=[],keys=Object.create(null);
/* Stable per-browser id, sent with every join so a host can refuse a player it
   has kicked. Client-side and therefore spoofable — it stops a casual rejoin,
   it is not a security boundary. Falls back to a per-session id if storage is
   unavailable (private mode, blocked cookies). */
export const CID=(function(){
  var v=null;
  try{v=localStorage.getItem('party2p.cid');}catch(e){}
  if(!v){v=Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-6);
    try{localStorage.setItem('party2p.cid',v);}catch(e){}}
  return v;
})();
export const IN={dragging:false,lastPX:0,lastPY:0,dragDX:0,dragDY:0,locked:false,lockAt:0,lastMX:0,lastMY:0,frameAt:0,dtGlobal:0,fire:false};
/* sprint: stick pushed to its rim; jumpT: seconds a tap still counts, so one just
   before landing is not lost; jumpHeld: finger still on the button */
export const touch={active:false,mx:0,my:0,sprint:false,jumpT:0,jumpHeld:false,fire:false,crouch:false,moveId:null,lookId:null};
export function sprinting(){return !!keys['shift']||touch.sprint;}

export function mkPlayer(id,name,col,bot,host){
  if(!bot)name=cleanName(name);
  return {id:id,name:name,col:col,wear:'',bot:!!bot,host:!!host,ready:!!bot,score:0,kda:[0,0,0],team:-1,spec:false,alive:true,finished:false,place:0,
    x:0,y:0,z:0,rx:0,ry:0,rz:0,yaw:0,ryaw:0,vx:0,vz:0,vy:0,speed:0,grounded:true,wasGround:true,
    tx:0,ty:0,tz:0,tyaw:0,last:now(),aiT:0,ax:0,az:0,aiFail:0,ak:-1,ak2:-1,cpZ:0,rsec:-2,route:null,ri:0,r:null,rb:null,hid:false,cr:0,low:0,slT:0,slCd:0,slArm:false,slx:0,slz:0,kx:0,kz:0,rock:false,stunT:0,stunSafe:0,pb:null,bumpAt:{},root:null,parts:null,shadow:null,tagSprite:null,
    who:'',f:'',pi:'',wk:0,away:false};   /* online: f = see friends.js; who = the same person in every party, for bets; peer id, how likely to drop out, not back yet after the host changed */
}
/* crouching: p.cr is 0 standing, 1 crouched, 2 sliding; p.low follows it smoothly
   from 0 to 1, and is how far eyes and head have come down (times LOW metres). See slide.js */
export const LOW=.6;
/* crouched in Hot Potato: nobody sees your name (Josh, 2026-12-29). Not while sliding, or you
   could hide it at full speed */
export function nameHidden(p){return G.mode==='tag'&&p.cr===1&&inRound();}
export function standUp(p){p.cr=p.low=p.slT=p.slCd=0;p.slArm=false;}
export function me(){return players.get(ME);}
export function aliveList(){return Array.from(players.values()).filter(function(p){return p.alive&&!p.spec;});}
export function partList(){return Array.from(players.values()).filter(function(p){return !p.spec;});}
/* Who won the match, from the final rows ([id, score], best first): every real player on the
   top score shares the win (Josh, 2026-12-28). A bot wins only with no real player beside it. */
export function winners(rows){
  var ids=rows.filter(function(r){var p=players.get(r[0]);return p&&!p.bot&&r[1]===rows[0][1];}).map(function(r){return r[0];});
  return ids.length||!rows.length?ids:[rows[0][0]];
}
export function realPlayers(){return Array.from(players.values()).filter(function(p){return !p.bot;}).length;}
/* a Chaos lobby: a lot of bots (Josh, 2026-12-28) */
export function isChaos(){return players.size-realPlayers()>=MANY_BOTS;}
/* extra pace for whoever holds the potato, on top of the usual boost */
export function holdBoost(){return isChaos()?CHAOS_HOLD:1;}
/* the end of a Hot Potato round in a Chaos lobby: with n beans or fewer left */
function lastFew(n){return G.mode==='tag'&&G.phase==='play'&&isChaos()&&aliveList().length<=n;}
/* everyone runs a little faster, the holder too */
export function lastPace(){return lastFew(LAST_FAST)?LAST_PACE:1;}
/* everyone is outlined, through walls and the ground */
export function lastSeen(){return lastFew(LAST_SEEN);}
/* Human guests who have not pressed READY. Bots are ready on creation and the
   host is implicitly ready, so neither can hold up the start. */
export function waitingPlayers(){
  return Array.from(players.values()).filter(function(p){return !p.host&&!p.bot&&!p.ready;});
}
export function setPos(p,x,y,z){p.x=p.rx=p.tx=x;p.y=p.ry=p.ty=y;p.z=p.rz=p.tz=z;}
/* modes you have to finish: the first one home starts the MODES[..].last countdown, and
   whoever has not finished when it runs out gets DNF and no points */
export function mustFinish(){return G.mode==='race'||G.mode==='lava';}
/* seen through their own eyes? Not while stunned, see stunView in rocks.js, or in third person */
export function firstPerson(p){return p.id===ME&&p.id===G.camTarget&&inRound()&&CAM.out<.3&&!CAM.third;}
/* counting down or playing */
export function inRound(){return G.phase==='countdown'||G.phase==='play';}
export function isOut(){var p=me();return !!p&&(!p.alive||p.spec)&&inRound();}
