/* party2p — the twists of MAD DASH, see twist.js
     mirror  MIRROR TRACK: the whole course the other way round, built like that by raceCourse
     rocket  ROCKET START: everyone has one rocket and picks the moment (E, or ROCKET on a phone).
             Every machine moves its own player, so it lights the rocket there at once; the host
             checks a guest's and tells the others, for the flame and the sound
     rubber  RUBBER BAND: the further behind the leader, the faster you run
   racePace() is how much faster someone runs because of these, at race time t. The rocket goes by
   the race clock, so a bot's rehearsal burns it exactly like the real thing. */
import {PAL} from './constants.js';
import {clamp,isTouch} from './utils.js';
import {G,CAM,ME,players,me,partList} from './state.js';
import {NET,netEvent,netSend} from './net.js';
import {raceLeft} from './race.js';
import {burst} from './confetti.js';
import {soundBy} from './ears.js';
import {A} from './audio.js';

/* BURN = seconds a rocket lasts, of which it fades out in FADE; ROCKET = times as fast;
   FASTEST = m/s, also in a slide */
export const BURN=1.5;
const FADE=.4,ROCKET=2,FASTEST=15.5;
/* BAND = how much faster at most, reached at FAR metres behind the leader. Someone who has to start
   over runs at most a fifth faster, so a good leader stays ahead */
const BAND=.2,FAR=100;

export function rocketRound(){return G.twist==='rocket'&&G.mode==='race';}
export function rubberRound(){return G.twist==='rubber'&&G.mode==='race';}

/* 1 = just lit, 0 = not burning */
export function burning(p,t){
  var age=p.rkAt===null||p.rkAt===undefined?-1:(t===undefined?G.raceT:t)-p.rkAt;
  return age<0||age>=BURN?0:Math.min(1,(BURN-age)/FADE);
}
export function racePace(p,speed,t){
  var k=p.band||1,b=burning(p,t);
  return b?Math.max(speed*k,Math.min(FASTEST,speed*k*(1+(ROCKET-1)*b))):speed*k;
}
/* everywhere, at the start of a round */
export function raceTwistReset(p){p.rkAt=null;p.rkUsed=false;p.band=1;p.sec=0;}

/* ---- the rocket ---- */
function canFire(p){return rocketRound()&&G.phase==='play'&&!!p&&p.alive&&!p.spec&&!p.finished&&!p.rkUsed;}
export function rocketReady(){return canFire(me());}
function light(p){
  p.rkUsed=true;p.rkAt=G.raceT;
  burst(p.rx,p.ry+.5,p.rz,14,PAL.orange,4,4);
  if(p.id===ME)CAM.shake=Math.max(CAM.shake,.7);
  soundBy(p,45,function(){A.noise(1.3,3,1500,.55);A.tone(170,.9,'sawtooth',330,3,.16);});
}
/* my button */
export function rocketPress(){
  var p=me();
  if(G.paused||!canFire(p))return;
  if(NET.role==='guest'){light(p);netSend(NET.hostConn,{t:'ev',k:'rocket'});}
  else netEvent('rocket',{id:ME});
}
/* host: a bot, or a guest who asked */
export function rocketFor(p){if(canFire(p))netEvent('rocket',{id:p.id});}
export function rocketEvent(d){var p=players.get(d.id);if(p&&rocketRound()&&!p.rkUsed)light(p);}
/* who has no rocket left, for whoever joins halfway */
export function rocketsGone(){return rocketRound()?partList().filter(function(p){return p.rkUsed;}).map(function(p){return p.id;}):undefined;}
export function takeRockets(ids){
  /* sec -1: whoever comes back, also after the host changed, may be anywhere on the course */
  players.forEach(function(p){raceTwistReset(p);p.sec=-1;p.rkUsed=Array.isArray(ids)&&ids.indexOf(p.id)>=0;});
}

/* ---- every step of play, on every machine ---- */
var puff=0;
export function raceTwistTick(dt){
  if(G.mode!=='race')return;
  if(rubberRound()){
    var all=partList(),lead=1e9,left=all.map(function(p){var l=p.finished?0:raceLeft(p);lead=Math.min(lead,l);return l;});
    /* it comes and goes in about a second, also when the leader falls in */
    all.forEach(function(p,i){p.band+=(1+BAND*clamp((left[i]-lead)/FAR,0,1)-p.band)*clamp(dt*2.5,0,1);});
  }
  if(rocketRound()&&(puff-=dt)<=0){
    puff=.07;
    players.forEach(function(p){if(burning(p))burst(p.rx-Math.sin(p.ryaw*Math.PI/180)*.6,p.ry+.4,p.rz-Math.cos(p.ryaw*Math.PI/180)*.6,1,Math.random()<.5?PAL.amber:PAL.orange,.8,1);});
  }
}

/* ---- on screen ---- */
/* after the line with your place */
export function raceTwistHud(p){
  if(!p||p.finished)return '';
  if(rubberRound()){var k=Math.round((p.band-1)*100);return k>0?' · +'+k+'% speed':' · normal speed';}
  return '';
}
/* under the crosshair */
export function rocketTip(){return rocketReady()?(isTouch()?'':'E — use your rocket'):'';}
