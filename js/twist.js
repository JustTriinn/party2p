/* party2p — twist rounds: now and then a round has one rule changed for everyone.
   The host draws the twist (pickTwist) and sends its key with the round event; it is also in
   currentRoundState, for whoever joins halfway. Every machine then keeps it in G.twist, '' for
   a plain round, and the code it changes asks the small functions below.
   A new twist: a line in TWISTS, and a function here for the place where it does its work.
     modes = the gamemodes it fits, play = it changes how well you can do, so the round
     does not count for personal bests (bests.js), min = players and bots it needs */
import {MKEYS,setGrav} from './constants.js';
import {pick} from './utils.js';
import {S,G,me} from './state.js';
import {scene} from './renderer.js';
import {partList} from './state.js';
import {TEAMS_MIN,teamName,teamSay} from './teams.js';

const CHANCE=.35,          /* for each round after the first one of a match */
      PLAIN_FOG=scene.fog.density,FOG=.07,
      GUNS=['pistol','shotgun','rifle','battle','smg'];
/* Not everywhere: with low gravity you would jump over half of MAD DASH, and in COLOR CRAZE you
   would hang in the air until the floor is back. In fog you could not see its colors. */
export const TWISTS={
  moon:{name:'LOW GRAVITY',say:'Everyone jumps twice as high',modes:['tile','tag','hill'],play:true},
  turbo:{name:'TURBO',say:'The whole round runs faster',modes:MKEYS,play:true},
  fog:{name:'THICK FOG',say:'You only see what is close',modes:['tile','tag','lava','race','hill','royale'],play:true},
  bumper:{name:'BUMPER BEANS',say:'Run into people to send them flying',modes:['tile','craze','hill'],play:true},
  gift:{name:'STARTER ITEM',say:'',modes:['tag','royale'],play:true},
  teams:{name:'TEAMS',say:'',modes:['royale'],play:true,min:TEAMS_MIN},   /* teams.js */
  heads:{name:'BIG HEADS',say:'Everyone has a huge head. Just for fun',modes:['tile','freeze','tag','lava','race','craze','hill']},
  points:{name:'DOUBLE POINTS',say:'Every place is worth twice as much',modes:MKEYS}
};

var had=0;                 /* twists so far this match, on the host */
/* host: the twist for the round in G.ridx, or ''. The first round is always plain, never the same
   twist twice in a row, and a match of three rounds or more has at least one */
export function pickTwist(mode){
  if(!G.ridx)had=0;
  if(!S.twists||!G.ridx)return '';
  var must=!had&&G.order.length>2&&G.ridx===G.order.length-1;
  if(!must&&Math.random()>=CHANCE)return '';
  had++;
  return pick(Object.keys(TWISTS).filter(function(k){return k!==G.twist&&TWISTS[k].modes.indexOf(mode)>=0&&partList().length>=(TWISTS[k].min||0);}));
}
/* everywhere: at the start of a round, and with '' when the match is over */
export function setTwist(k){
  G.twist=Object.prototype.hasOwnProperty.call(TWISTS,k)?k:'';
  setGrav(G.twist==='moon'?.5:1);
  scene.fog.density=G.twist==='fog'?FOG:PLAIN_FOG;
}

/* ---- what they do ---- */
export function twistPace(){return G.twist==='turbo'?1.25:1;}
export function twistBump(){return G.twist==='bumper'?3:1;}
export function twistPoints(){return G.twist==='points'?2:1;}
/* how far bots see in last man standing */
export function twistSight(){return G.twist==='fog'?.55:1;}
export function bigHeads(){return G.twist==='heads';}
/* what everyone starts with: a rock in Hot Potato, or the same gun in last man standing */
export function giftRock(){return G.twist==='gift'&&G.mode==='tag';}
export function giftGun(){return G.twist==='gift'&&G.mode==='royale'?GUNS[(G.lavaSeed>>>8)%GUNS.length]:'';}
export function twistCounts(){return !G.twist||!TWISTS[G.twist].play;}

/* ---- on screen ---- */
export function twistName(){return G.twist?TWISTS[G.twist].name:'';}
/* during the round */
export function twistTag(){return !G.twist?'':'TWIST: '+twistName()+(G.twist==='teams'&&teamName(me())?' · YOU ARE '+teamName(me()):'');}
export function twistText(){
  if(G.twist==='teams')return teamSay();
  if(G.twist==='gift')return 'Everyone starts with a '+({battle:'battle rifle',smg:'Vortex submachine gun'}[giftGun()]||giftGun()||'rock');
  return G.twist?TWISTS[G.twist].say:'';
}
