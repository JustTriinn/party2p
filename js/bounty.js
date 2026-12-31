/* party2p — BOUNTY, a twist round (Josh, 2026-12-31), see twist.js.
   Whoever leads the match when the round starts wears a crown. Finish the round ahead of someone
   with a crown and you get EXTRA points on top of those for your place: once, however many crowns
   you beat, and not if you wear one yourself. No finish, no extra points, and coins stay the same.
   Several on the same top score all wear one. There is no such round while nobody has points yet,
   or when more than MOST would share the lead.
   The host picks them (leaders) and sends their ids with the round event as bt; it is in
   currentRoundState too, for whoever joins halfway. Only the host adds the points, in endRound. */
import {G,ME,players,partList,mustFinish} from './state.js';

export const EXTRA=1;
const MOST=3;

/* host: who would wear a crown now; empty when a bounty round makes no sense */
export function leaders(){
  var pl=partList(),top=Math.max.apply(null,pl.map(function(p){return p.score;}).concat(0));
  var l=top>0?pl.filter(function(p){return p.score===top;}):[];
  return l.length<=MOST&&l.length<pl.length?l.map(function(p){return p.id;}):[];
}
/* everywhere: ids as sent, or nothing when it is not a bounty round */
export function setBounty(ids){G.bounty=Array.isArray(ids)?ids.filter(function(id){return typeof id==='string';}).slice(0,MOST):[];}
export function bountyIds(){return G.twist==='bounty'?G.bounty:undefined;}
export function crowned(p){return G.twist==='bounty'&&!!p&&!p.spec&&G.bounty.indexOf(p.id)>=0;}
function wearers(){return partList().filter(crowned);}
/* at the end of the round, once everybody has a place: does p get the extra points? */
export function bountyWon(p){
  return G.twist==='bounty'&&!p.spec&&!crowned(p)&&!(mustFinish()&&!p.finished)&&wearers().some(function(q){return p.place<q.place;});
}

/* ---- words on screen ---- */
function names(){return wearers().map(function(p){return p.name;}).join(' or ');}
export function bountySay(){
  var who=names(),p=players.get(ME);
  if(!who)return 'The crown is gone, so there is nobody to beat';
  if(G.phase==='results')return partList().some(bountyWon)?'Everyone who finished ahead of '+who+' got '+EXTRA+' extra point':'Nobody finished ahead of '+who+', so no extra points';
  if(crowned(p))return 'You lead, so you wear a crown. Do not let them beat you';
  return 'Finish ahead of '+who+' for '+EXTRA+' extra point';
}
/* behind the name of the twist, during the round */
export function bountyTag(){
  var who=names();
  return !who?'':crowned(players.get(ME))?' · YOU WEAR THE CROWN':' · BEAT '+who.toUpperCase();
}
