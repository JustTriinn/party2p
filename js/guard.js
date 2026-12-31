/* party2p — guard.js: what the host lets in from a guest.
   The host runs the match, so a guest with a broken or changed copy of the game must not be able to
   stop it, flood it or do what no player can. Who may do what is decided where it happens (royale.js,
   bump.js, give.js, ...); here are the checks they share, and how much a guest may send.
   All of it is generous on purpose: messages come late and in bunches on a bad connection, and an
   honest player must never notice any of this (Josh, 2026-12-31). What it cannot see: every machine
   moves its own player, so running too fast is still possible for someone who changes the game. */
import {now,clamp} from './utils.js';

/* messages: [a second, at once]. A normal player sends 20 positions and at most some 40 shots a
   second; after a hiccup of a few seconds all of those arrive together. */
const ALL=[160,1000],
      KIND={chat:[.8,6],friend:[.2,5],vote:[2,12],act:[12,40],step:[8,30],bump:[8,24],throw:[4,10],shove:[4,10],give:[12,40],rocket:[1,4]},
      GONE=4000;            /* messages too many, without a pause, before the line is closed */
const FAR=400;              /* no map reaches this far from its middle, in metres */

function room(c,k,r){
  var b=c._room||(c._room={}),t=now(),h=b[k]||(b[k]={n:r[1],at:t});
  h.n=Math.min(r[1],h.n+(t-h.at)*r[0]);h.at=t;
  if(h.n===r[1])h.over=0;
  if(h.n>=1){h.n--;return true;}
  h.over=(h.over||0)+1;return false;
}
/* may this message in? Connection c, message d */
export function letIn(c,d){
  if(!room(c,'all',ALL))return false;
  return !(d.t==='ev'&&typeof d.k==='string'&&Object.prototype.hasOwnProperty.call(KIND,d.k))||room(c,d.k,KIND[d.k]);
}
export function flooding(c){return !!c._room&&c._room.all.over>GONE;}

/* a number that can be used, else `other`. JSON turns 1e999 into Infinity */
export function num(v,other){return typeof v==='number'&&isFinite(v)?v:other;}
/* [x,y,z] on or near a map, else null */
export function spot(a){
  if(!Array.isArray(a)||a.length<3||a.length>4)return null;
  for(var i=0;i<3;i++)if(num(a[i],null)===null)return null;
  return [clamp(a[0],-FAR,FAR),clamp(a[1],-FAR,FAR),clamp(a[2],-FAR,FAR)];
}
/* what friends.js shows of a player to the others in the party */
export function goodTag(v){return typeof v==='string'&&/^[a-z0-9]{12}$/.test(v)?v:'';}
export function text(v,most){return typeof v==='string'?v.slice(0,most):'';}
