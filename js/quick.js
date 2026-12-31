/* party2p — quick.js
   QUICK PLAY: one press and you are in a game. Joins an open public party if there
   is one that answers quickly, and otherwise starts a short match with bots. */
import {MKEYS} from './constants.js';
import {$,shuffled} from './utils.js';
import {S,G,me} from './state.js';
import {NET,netSend,netShutdown,hostParty,joinParty} from './net.js';
import {startMatch} from './match.js';
import {watchParties} from './lobby.js';
import {showScreen,goMenu,refreshLobby} from './ui.js';

var ROUNDS=3;
var LOOK=3500;     /* ms to wait for the list of parties */
var MORE=700;      /* and for the rest of it, once the first one is in */
var ANSWER=12000;  /* ms a party gets to let us in */
var TRIES=2;       /* parties to try before playing with bots */

var timer=0,unwatch=null,list=[],tried=[],since=0,seen=0,joining=false,kept=null;

function status(t){$('quickStatus').textContent=t;}
function stop(){
  clearInterval(timer);timer=0;
  if(unwatch){unwatch();unwatch=null;}
}
/* the list has lobbies first, then parties in a match, and the fullest of each on top: more
   people is more fun. Not one in its last round, where there is nothing left to play. */
function best(){
  return list.find(function(p){return tried.indexOf(p.code)<0&&(!p.round||p.round<p.rounds);});
}
export function quickPlay(){
  stop();
  list=[];tried=[];seen=0;joining=false;since=Date.now();
  showScreen('quick');
  if(window.__noPeer||typeof Peer==='undefined'){quickBots();return;}
  status('Looking for an open party…');
  unwatch=watchParties(function(l){list=l;if(l.length&&!seen)seen=Date.now();});
  timer=setInterval(step,150);
}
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
    if(NET.role==='guest'&&NET.diag!=='code not found'&&t-since<ANSWER)return;
    netShutdown();joining=false;
  }else if(!seen?t-since<LOOK:t-seen<MORE)return;
  var q=tried.length<TRIES&&best();
  if(!q){quickBots();return;}
  tried.push(q.code);joining=true;since=t;
  if(G.screen!=='quick')showScreen('quick');
  status('Joining '+q.name+"'s party…");
  joinParty(q.code);
}
/* a short match with bots, in a random pick of minigames */
export function quickBots(){
  stop();
  if(!kept)kept={rounds:S.rounds,order:S.order};
  S.rounds=ROUNDS;S.order=shuffled(MKEYS);
  hostParty(true);startMatch(true);
}
export function quickCancel(){stop();netShutdown();goMenu();}
/* back at the menu: the next party gets its usual number of rounds again */
export function quickDone(){
  if(!kept)return;
  S.rounds=kept.rounds;S.order=kept.order;kept=null;
}
