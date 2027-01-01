/* party2p — what a bump in TNT Run, COLOR CRAZE and Floor is Lava looks, sounds and feels
   like. How hard it is: their lines of BUMP, constants.js.
   Only main.js imports this. Modules that bump.js itself loads can't set onBump. */
import {PAL} from './constants.js';
import {ME} from './state.js';
import {onBump} from './bump.js';
import {burst} from './confetti.js';
import {hitFx} from './feel.js';

onBump.tile=function(p,nx,nz,speed,q){
  hitFx(p,nx,nz,.5,q);
  if(q.parts)q.parts.sqV-=1.6;
  /* bits where the two touched, but not in your own face */
  if(p.id!==ME&&q.id!==ME)burst(p.x-nx*.4,p.y+.9,p.z-nz*.4,5,PAL.ink,2,2);
};
onBump.craze=onBump.tile;
/* a lighter version of it in Floor is Lava. Bots only nudge each other, or they would
   clear the tower by themselves */
onBump.lava=function(p,nx,nz,speed,q){
  if(p.bot&&q.bot){p.kx*=.5;p.kz*=.5;}
  hitFx(p,nx,nz,.3,q);
  if(p.id!==ME&&q.id!==ME)burst(p.x-nx*.4,p.y+.9,p.z-nz*.4,4,PAL.ink,2,2);
};
