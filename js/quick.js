/* party2p — quick.js
   QUICK PLAY: one press and you are in a game. Joins an open public party if there
   is one that answers quickly, and otherwise starts a short match with bots. That match is a
   public party too, so people who press QUICK PLAY find each other (Josh, 2026-12-31). */
import {MKEYS,NETV} from './constants.js';
import {$,shuffled} from './utils.js';
import {S,G,me} from './state.js';
import {NET,netSend,netShutdown,hostParty,joinParty} from './net.js';
import {startMatch,syncBots} from './match.js';
import {watchParties,refreshListing} from './lobby.js';
import {showScreen,goMenu,refreshLobby} from './ui.js';
import {firstDue,startFirst} from './first.js';

var ROUNDS=3;
var BOTS=5;
var OPEN=1200;     /* ms to look for a party before opening our own, which others can then find */
var LOOK=4000;     /* and before the match starts with bots; looking goes on until then */
var MORE=700;      /* ms for the rest of the list, once the first party is in */
var ARRIVE=5000;   /* ms to wait for someone who pressed at the same moment */
var SETTLE=700;    /* ms between somebody coming in and the start */
var ANSWER=12000;  /* ms a party gets to let us in */
var TRIES=2;       /* parties to try before playing with bots */

var timer=0,unwatch=null,list=[],skip=[],tries=0,since=0,asked=0,seen=0,inAt=0,waitTo=0,joining=false,kept=null,mine=false;   /* mine: we are in this party through QUICK PLAY */

function status(t){$('quickStatus').textContent=t;}
function stop(){
  clearInterval(timer);timer=0;
  if(unwatch){unwatch();unwatch=null;}
}
/* the list has lobbies first, then parties in a match, and the fullest of each on top: more
   people is more fun. Not one in its last round, where there is nothing left to play. */
function best(){
  return list.find(function(p){return p.v===NETV&&skip.indexOf(p.code)<0&&p.code!==NET.code&&(!p.round||p.round<p.rounds);});
}
export function quickOn(){return mine;}
export function quickPlay(){
  stop();
  if(G.first){netShutdown();goMenu();}   /* from the podium of a first match */
  if(firstDue()){mine=true;startFirst();return;}
  list=[];skip=[];tries=seen=inAt=waitTo=0;joining=G.quick=false;since=asked=Date.now();
  showScreen('quick');
  if(!canHost()){quickBots();return;}
  status('Looking for an open party…');
  unwatch=watchParties(function(l){list=l;if(l.length&&!seen)seen=Date.now();});
  timer=setInterval(step,150);
}
function canHost(){return !window.__noPeer&&typeof Peer!=='undefined'&&navigator.onLine!==false;}
function step(){
  var t=Date.now();
  if(joining){
    if(NET.role==='guest'&&NET.welcomed){
      stop();
      /* whoever wants to play at once should not keep the party waiting */
      var p=me();if(p&&G.phase==='lobby'){p.ready=true;netSend(NET.hostConn,{t:'ev',k:'ready',v:true});refreshLobby();}
      return;
    }
    /* still being let in? A full party puts us back at the menu, with the role off */
    if(NET.role==='guest'&&NET.diag!=='code not found'&&t-asked<ANSWER)return;
    netShutdown();joining=false;
    if(tries>=TRIES||!best()){quickBots();return;}
  }else if(seen&&t-seen<MORE&&!G.quick)return;
  if(NET.conns.size){if(!inAt)inAt=t;if(t-inAt>SETTLE)quickBots();return;}   /* somebody is in: play */
  var q=tries<TRIES&&best();
  if(q&&G.quick&&q.quick&&!q.round&&q.code>NET.code){
    /* two people pressed at the same moment: the higher code moves, and the other waits for it */
    if(!waitTo)waitTo=t+ARRIVE;
    q=null;
  }
  if(q){join(q,t);return;}
  if(!G.quick){if(t-since>=OPEN)open();}
  else if(t-since>=LOOK&&t>=waitTo)quickBots();
}
function join(q,t){
  if(G.quick){skip.push(NET.code);G.quick=false;netShutdown();goMenu();}
  skip.push(q.code);tries++;joining=true;asked=t;
  if(G.screen!=='quick')showScreen('quick');
  mine=true;
  status('Joining '+q.name+"'s party…");
  joinParty(q.code);
}
/* our own party: public, short and with bots, so that the next one who presses QUICK PLAY finds it */
function open(){
  if(!kept)kept={rounds:S.rounds,order:S.order,listed:S.listed,vote:S.vote};
  S.rounds=ROUNDS;S.order=shuffled(MKEYS);S.listed=S.vote=true;
  waitTo=inAt=0;G.quick=true;G.fill=BOTS+1;
  hostParty(!canHost(),true);S.bots=BOTS;syncBots();
  showScreen('quick');
}
/* start it. Whoever comes later takes the place of a bot from the next round */
export function quickBots(){
  stop();
  if(!G.quick||NET.role!=='host')open();
  G.quick=false;mine=true;
  startMatch(true);refreshListing();
}
export function quickCancel(){stop();G.quick=false;netShutdown();goMenu();}
/* back at the menu: the next party gets its usual number of rounds again */
export function quickDone(){
  G.fill=0;mine=false;
  if(!kept)return;
  S.rounds=kept.rounds;S.order=kept.order;S.listed=kept.listed;S.vote=kept.vote;kept=null;
}
