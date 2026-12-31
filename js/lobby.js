/* party2p — lobby.js
   Public party directory with no backend.

   Hosts announce themselves as RETAINED MQTT messages on a well-known topic;
   a guest opening the SERVER SELECTOR subscribes to that topic and the broker instantly
   replays every retained announcement. It rides the same public brokers the
   relay fallback already uses, so it works from a phone on mobile data too.

   Trust model: the directory is public and unauthenticated, so a listing is
   only a suggestion. Joining still runs the normal PeerJS handshake against
   that party code, so a bogus or stale entry simply fails to connect. Entries
   carry a wall-clock timestamp and expire, so a host that disappears without
   delisting drops out of the list on its own.

   Privacy: a party is only ever announced when the host has PUBLIC selected.
   Code-only parties publish nothing at all.
*/
import {session,dropSession} from './relay.js';
import {MAXP,NETV,netVer} from './constants.js';
import {cleanName} from './clean.js';

var DIR='party2p/dir/v1';
var BEAT=5000;      /* re-announce cadence */
var TTL=20000;      /* a listing older than this is ignored */

var sess=null,beat=0,tick=0,listed=false;
var hostCode='',hostGet=null;
var entries=new Map(),watchers=[];

function emit(){
  var list=openParties();
  watchers.slice().forEach(function(f){try{f(list);}catch(e){}});
}
function ensure(){
  if(sess)return sess;
  sess=session(DIR);
  sess.on(function(kind,topic,payload){
    if(kind==='online'){
      /* retained presence must be re-asserted after a broker reconnect, and the
         wildcard re-subscribed (session.sub already replays its own list) */
      if(hostCode)publish();
      return;
    }
    if(kind!=='msg'||topic.indexOf(DIR+'/')!==0)return;
    var code=topic.slice(DIR.length+1);
    if(!code)return;
    if(!payload){entries.delete(code);emit();return;}   /* retained delete */
    var d;try{d=JSON.parse(payload);}catch(e){return;}
    if(!d||!d.code)return;
    /* A new timestamp means the host is alive right now, so from then on our own clock
       counts: a host whose clock is wrong still shows up, and still expires. */
    var old=entries.get(code),sent=+d.t||0;
    entries.set(code,{code:String(d.code).toUpperCase().slice(0,5),n:d.n|0,
      name:cleanName(String(d.name||'Host').slice(0,14)),mode:String(d.mode||''),chaos:!!d.chaos,
      diff:String(d.diff||''),rounds:d.rounds|0,bots:d.bots|0,round:Math.max(0,d.round|0),vote:!!d.vote,quick:!!d.quick,v:netVer(d.v),sent:sent,
      t:!old?Math.min(sent,Date.now()):old.sent===sent?old.t:Date.now()});
    emit();
  });
  return sess;
}
/* Removing a listing takes two publishes. A zero-byte RETAINED publish clears
   the broker's stored entry (so future subscribers never see it), but brokers
   do not reliably forward that to clients already subscribed — measured here:
   a live watcher kept showing the row until its TTL expired. So send a live
   empty notice first, then the retained delete. */
function delist(code){
  if(!sess||!code)return;
  try{sess.pub(DIR+'/'+code,null,false);}catch(e){}
  try{sess.pub(DIR+'/'+code,null,true);}catch(e){}
}
function publish(){
  if(!sess||!hostCode)return;
  var info=hostGet?hostGet():null;
  if(!info){
    if(listed){delist(hostCode);listed=false;}
    return;
  }
  /* only mark as listed if the publish actually went out, so a socket that is
     mid-reconnect gets retried on the next beat instead of silently skipping */
  listed=sess.pub(DIR+'/'+hostCode,{code:hostCode,n:info.n,name:info.name,mode:info.mode,chaos:info.chaos?1:0,
    diff:info.diff,rounds:info.rounds,bots:info.bots,round:info.round,vote:info.vote?1:0,quick:info.quick?1:0,v:NETV,t:Date.now()},true)!==false;
}
/* Host side. get() returns {n,name,mode,chaos,diff,rounds,bots,round,vote} while the party should be
   listed, or null while it should not (code-only, full, solo). round is the round being played,
   0 in the lobby; mode is the gamemode of that round, or the first one. The beat keeps calling
   it, so flipping the toggle or filling up delists without any extra bookkeeping. */
export function listParty(code,get){
  var next=String(code||'').toUpperCase();
  /* the host peer can be rebuilt under a new code (id collision) — delist the
     old retained entry or it would advertise a party nobody can join */
  if(sess&&hostCode&&hostCode!==next&&listed)delist(hostCode);
  hostCode=next;hostGet=get;listed=false;
  if(!hostCode)return;
  ensure();publish();
  if(!beat)beat=setInterval(publish,BEAT);
}
/* Apply a visibility toggle immediately rather than waiting for the next beat. */
export function refreshListing(){publish();}
export function delistParty(){
  if(hostCode&&listed)delist(hostCode);
  listed=false;hostCode='';hostGet=null;
  if(beat){clearInterval(beat);beat=0;}
  maybeClose();
}
/* Guest side. Lobbies before parties in a match, then fullest first; the code settles ties,
   so rows never swap by themselves. Parties of another version (v) come last: they show, but
   nobody here can join them. */
export function openParties(){
  var cut=Date.now()-TTL,out=[];
  entries.forEach(function(e){if(e.t>cut&&e.n<MAXP)out.push(e);});
  return out.sort(function(a,b){return ((a.v!==NETV)-(b.v!==NETV))||(!!a.round-!!b.round)||(b.n-a.n)||(a.code<b.code?-1:1);});
}
export function watchParties(cb){
  watchers.push(cb);
  var s=ensure();
  s.sub(DIR+'/+');
  if(!tick)tick=setInterval(emit,4000);   /* expire stale rows even if silent */
  cb(openParties());
  return function(){
    var i=watchers.indexOf(cb);if(i>=0)watchers.splice(i,1);
    if(!watchers.length&&tick){clearInterval(tick);tick=0;}
    maybeClose();
  };
}
/* false while the list itself cannot be reached */
export function listOnline(){return !!sess&&sess.state==='online';}
export function pickRandom(){
  var l=openParties();
  return l.length?l[(Math.random()*l.length)|0]:null;
}
function maybeClose(){
  if(!sess||watchers.length||hostCode)return;
  try{dropSession(DIR);}catch(e){}
  sess=null;entries.clear();
}
