/* party2p — twist rounds: now and then a round has one rule changed for everyone.
   The host draws the twist (pickTwist) and sends its key with the round event; it is also in
   currentRoundState, for whoever joins halfway. Every machine then keeps it in G.twist, '' for
   a plain round, and the code it changes asks the small functions below.
   A new twist: a line in TWISTS, and a function here for the place where it does its work.
     modes = the gamemodes it fits, play = it changes how well you can do, so the round
     does not count for personal bests (bests.js); a list of gamemodes = only there. min = players and
     bots it needs, can = a function that says no when it makes no sense right now */
import {MKEYS,setGrav} from './constants.js';
import {pick} from './utils.js';
import {S,G,me} from './state.js';
import {scene} from './renderer.js';
import {partList} from './state.js';
import {TEAMS_MIN,teamName,teamSay} from './teams.js';
import {leaders,bountySay,bountyTag} from './bounty.js';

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
  heads:{name:'BIG HEADS',say:'Everyone has a huge head. Just for fun',modes:MKEYS,play:['royale']},
  rush:{name:'LAVA RUSH',say:'The lava waits, then suddenly jumps up',modes:['lava'],play:true},          /* lava-twist.js */
  crumble:{name:'CRUMBLING ROCKS',say:'Small rocks fall soon after you land. Wide ones hold',modes:['lava'],play:true},
  fake:{name:'FAKE OUT',say:'The statue may start to turn, then change its mind',modes:['freeze'],play:true},
  dark:{name:'LIGHTS OUT',say:'It is dark. Watch for the red light',modes:['freeze'],play:true},          /* lighting.js */
  ice:{name:'ICE',say:'You slide when you stop, so brake early',modes:['freeze'],play:true},
  /* Not in FLOOR IS LAVA, MAD DASH and RED LIGHT: from down there you can't see over the next block to jump on */
  tiny:{name:'TINY BEANS',say:'Everyone is small, so harder to hit and push',modes:['tile','tag','craze','hill','royale'],play:true},
  mirror:{name:'MIRROR TRACK',say:'The whole course is flipped: left is right',modes:['race']},                         /* race-twist.js */
  rocket:{name:'ROCKET START',say:'One big boost each. You choose when',modes:['race'],play:true},
  rubber:{name:'RUBBER BAND',say:'The further behind you are, the faster you run',modes:['race'],play:true},
  bounty:{name:'BOUNTY',say:'',modes:MKEYS,can:function(){return leaders().length>0;}},   /* bounty.js */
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
  return pick(Object.keys(TWISTS).filter(function(k){return k!==G.twist&&TWISTS[k].modes.indexOf(mode)>=0&&partList().length>=(TWISTS[k].min||0)&&(!TWISTS[k].can||TWISTS[k].can());}));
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
/* in last man standing a big head is also a bigger target, see headBall in royale.js */
export function bigTargets(){return G.twist==='heads'&&G.mode==='royale';}
/* times the size of a bean, its eyes included. How fast it runs and how high it jumps stay the same */
export function beanSize(){return G.twist==='tiny'?.6:1;}
/* times how far a bean can touch or shove someone: short arms, but not as short as the bean */
export function beanReach(){return (1+beanSize())/2;}
/* what everyone starts with: a rock in Hot Potato, or the same gun in last man standing */
export function giftRock(){return G.twist==='gift'&&G.mode==='tag';}
export function giftGun(){return G.twist==='gift'&&G.mode==='royale'?GUNS[(G.lavaSeed>>>8)%GUNS.length]:'';}
/* MAD DASH: is the course built the other way round? The rest is in race-twist.js */
export function isMirror(){return G.twist==='mirror'&&G.mode==='race';}
/* RED LIGHT. Lights out? */
export function isDark(){return G.twist==='dark'&&G.mode==='freeze';}
/* host: is this turn of the statue a fake one? Never more than two in a row */
export function fakeTurn(){
  if(G.twist!=='fake'||G.fakes>1||Math.random()<.5){G.fakes=0;return false;}
  G.fakes++;return true;
}
/* On ice nobody loses speed faster than this, per second: about 0.8 s and 2.5 m to stop from a
   sprint. It stops at the speed that counts as standing still. Speeding up and steering stay as
   they are. ox, oz = the speed before this step */
const GLIDE=2.6,STILL=.9;
export function isIce(){return G.twist==='ice'&&G.mode==='freeze';}
export function iceStep(p,ox,oz,dt){
  var was=Math.hypot(ox,oz),v=Math.hypot(p.vx,p.vz),least=was*Math.exp(-GLIDE*dt);
  if(!p.grounded||was<=STILL||v>=least)return;
  if(v>.01){p.vx*=least/v;p.vz*=least/v;}
  else{p.vx=ox*least/was;p.vz=oz*least/was;}
}
/* extra seconds before the statue sees you, for the slide */
export function twistGrace(){return isIce()?.5:0;}
export function twistCounts(){
  var v=G.twist?TWISTS[G.twist].play:false;
  return !(Array.isArray(v)?v.indexOf(G.mode)>=0:v);
}

/* ---- on screen ---- */
export function twistName(){return G.twist?TWISTS[G.twist].name:'';}
/* during the round */
export function twistTag(){return !G.twist?'':'TWIST: '+twistName()+(G.twist==='teams'&&teamName(me())?' · YOU ARE '+teamName(me()):'')+(G.twist==='bounty'?bountyTag():'');}
export function twistText(){
  if(G.twist==='teams')return teamSay();
  if(G.twist==='bounty')return bountySay();
  if(bigTargets())return 'Huge heads are easier to hit, but headshots hurt less';
  if(G.twist==='gift')return 'Everyone starts with a '+({battle:'battle rifle',smg:'Vortex submachine gun'}[giftGun()]||giftGun()||'rock');
  return G.twist?TWISTS[G.twist].say:'';
}
