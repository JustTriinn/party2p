/* party2p — the two twist rounds of Floor is Lava, see twist.js.
   LAVA RUSH: the lava waits and then jumps up. Every jump ends exactly where the lava of a normal
   round would be at that moment, so it is never higher than normal, only sometimes lower. The
   moments come from the round's seed, so everyone who knows how long the lava has been going
   (G.lavaT, in every snapshot) knows them.
   CRUMBLING ROCKS: a small pad falls a moment after somebody first stands on it, and comes back
   later. The island, the wide pads and the summit always hold. The host says which pad was
   touched ('pad' event); every machine counts down by itself in G.padT:
   seconds until it falls, and below 0 it is gone. world.js draws both. */
import {LAVA_START,PAL} from './constants.js';
import {mulberry32} from './utils.js';
import {G,CAM} from './state.js';
import {announce} from './ui.js';
import {A} from './audio.js';

/* ---- LAVA RUSH ---- */
const EVERY=11,LOOSE=2,       /* seconds from jump to jump, and how much earlier or later */
      JUMP=1.1,WARN=3;        /* seconds a jump takes, and how long before it the warning comes */
export function rushing(){return G.twist==='rush'&&G.mode==='lava';}
/* when jump k is over */
function endOf(k){return k<1?0:k*EVERY+(mulberry32((G.lavaSeed^k*7919)>>>0)()*2-1)*LOOSE;}
/* how many jumps are over at t */
function done(t){var k=0;while(endOf(k+1)<=t)k++;return k;}
/* how high the lava stands after t seconds */
export function lavaLevel(t){
  if(!rushing())return LAVA_START+G.lavaRise*t;
  var k=done(t),a=endOf(k),b=endOf(k+1),s=Math.max(0,1-(b-t)/JUMP);
  return LAVA_START+G.lavaRise*(a+(b-a)*s*s);
}
/* seconds until the next jump starts; below 0 while it is going on */
export function rushIn(){var t=G.lavaT;return endOf(done(t)+1)-JUMP-t;}
/* the height to be above soon: where the jump that is announced or going on will end */
export function lavaSoon(){
  return rushing()&&rushIn()<WARN?LAVA_START+G.lavaRise*endOf(done(G.lavaT)+1):G.lavaH;
}
export function rushText(){
  var s=rushIn();
  return s>=WARN?'':s>0?'LAVA JUMPS IN '+Math.ceil(s)+' · ':'LAVA RUSH! · ';
}
/* 0 to 1: how angry the lava looks */
export function rushHeat(){var s=rushing()&&G.phase==='play'?rushIn():WARN;return s>=WARN?0:s>0?.35+.65*(1-s/WARN):1;}
var said=0;
/* every machine, every frame */
export function rushTick(){
  if(!rushing()||G.phase!=='play'){said=0;return;}
  var s=rushIn(),now=s>=WARN?0:s>0?1:2;
  if(now===said)return;
  said=now;
  if(now===1)announce('CLIMB! LAVA IS COMING',PAL.amber,'warn');
  else if(now===2){announce('LAVA RUSH!',PAL.red);A.sfx('boom');CAM.shake=Math.max(CAM.shake,.5);}
}

/* ---- CRUMBLING ROCKS ---- */
export const PAD_FALL=2,PAD_BACK=2;     /* seconds until it falls, and until it is back */
export function crumbling(){return G.twist==='crumble'&&G.mode==='lava';}
/* o = a pad of the tower, k = its number */
export function canCrumble(o){return !!o&&o.kind==='ramp';}
export function padLit(k){return k in G.padT;}
export function padGone(o){return G.padT[o.idx]<=0;}
/* how long it still holds whoever gets on it now */
export function padLife(o){
  if(!crumbling()||!canCrumble(o))return Infinity;
  return padLit(o.idx)?Math.max(0,G.padT[o.idx]):PAD_FALL;
}
export function lightPad(k){if(crumbling()&&!padLit(k))G.padT[k]=PAD_FALL;}
