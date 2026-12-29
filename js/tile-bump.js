/* party2p — what a bump in TNT Run, COLOR CRAZE and Floor is Lava looks, sounds and feels
   like. How hard it is: their lines of BUMP, constants.js.
   Only main.js imports this. Modules that bump.js itself loads can't set onBump. */
/* COLOR CRAZE feels the same */
import {PAL} from './constants.js';
import {CAM,ME} from './state.js';
import {onBump} from './bump.js';
import {burst} from './confetti.js';
import {A} from './audio.js';

onBump.tile=function(p,nx,nz,speed,q){
  if(p.parts)p.parts.sqV-=3.2;                       /* squashed, then wobbles out */
  if(q.parts)q.parts.sqV-=1.6;
  /* bits where the two touched, but not in your own face */
  if(p.id!==ME&&q.id!==ME)burst(p.x-nx*.4,p.y+.9,p.z-nz*.4,5,PAL.ink,2,2);
  if(p.id===ME){A.sfx('bonk');CAM.shake=Math.max(CAM.shake,.35);}
};
onBump.craze=onBump.tile;
/* and a lighter version of it in Floor is Lava. Bots only nudge each other, or they would
   clear the tower by themselves */
onBump.lava=function(p,nx,nz,speed,q){
  if(p.bot&&q.bot){p.kx*=.5;p.kz*=.5;}
  if(p.parts)p.parts.sqV-=2;
  if(p.id===ME){A.sfx('bonk');CAM.shake=Math.max(CAM.shake,.2);}
};
