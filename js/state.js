/* party2p — state module (split from the original single-file build) */
import {PCOLS,MKEYS,NT,LAVA_START} from './constants.js';
import {now} from './utils.js';

export const S={name:'Player'+((Math.random()*90+10)|0),col:PCOLS[0],bots:5,rounds:4,diff:'classic',tempo:1,
  order:MKEYS.slice(),sens:1,fov:75,invert:0,listed:true};
export const G={phase:'menu',screen:'menu',mode:'tag',order:[],ridx:0,timer:0,cd:0,countN:99,reT:0,ending:0,
  paused:false,solo:true,tiles:new Array(NT).fill(true),tileW:{},sudden:false,sudT:0,
  ph:0,phT:0,graceT:0,holder:null,prevHolder:null,passCd:0,backT:0,tt:20,fuse:20,reholder:0,finishN:0,
  lavaH:LAVA_START,lavaTarget:LAVA_START,lavaRise:.14,deadCause:'',camTarget:null,spectateId:null,lavaSeed:0,
  starters:0,snapT:0,psT:0,lastHost:0,joinT:0};
export const CAM={yaw:0,pitch:0,syaw:0,spitch:18,sdist:19,fx:0,fy:2.2,fz:0,sfx:0,sfy:2.2,sfz:0,shake:0,fov:75};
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
export const IN={dragging:false,lastPX:0,lastPY:0,dragDX:0,dragDY:0,locked:false,lockAt:0,lastMX:0,lastMY:0,dtGlobal:0};
export const touch={active:false,mx:0,my:0,jump:false,lookId:null};

export function mkPlayer(id,name,col,bot,host){
  return {id:id,name:name,col:col,bot:!!bot,host:!!host,ready:!!bot,score:0,spec:false,alive:true,finished:false,place:0,
    x:0,y:0,z:0,rx:0,ry:0,rz:0,yaw:0,ryaw:0,vx:0,vz:0,vy:0,speed:0,grounded:true,wasGround:true,
    tx:0,ty:0,tz:0,tyaw:0,last:now(),aiT:0,ax:0,az:0,aiFail:0,ak:-1,ak2:-1,cpZ:0,rsec:-2,route:null,ri:0,root:null,parts:null,shadow:null,tagSprite:null};
}
export function me(){return players.get(ME);}
export function aliveList(){return Array.from(players.values()).filter(function(p){return p.alive&&!p.spec;});}
export function partList(){return Array.from(players.values()).filter(function(p){return !p.spec;});}
/* Human guests who have not pressed READY. Bots are ready on creation and the
   host is implicitly ready, so neither can hold up the start. */
export function waitingPlayers(){
  return Array.from(players.values()).filter(function(p){return !p.host&&!p.bot&&!p.ready;});
}
export function setPos(p,x,y,z){p.x=p.rx=p.tx=x;p.y=p.ry=p.ty=y;p.z=p.rz=p.tz=z;}
/* counting down or playing */
export function inRound(){return G.phase==='countdown'||G.phase==='play';}
export function isOut(){var p=me();return !!p&&(!p.alive||p.spec)&&inRound();}
