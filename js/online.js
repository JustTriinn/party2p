/* party2p — online.js
   How many people have the game open right now, for the corner of the menu.

   There is no server that knows, so everyone says so themselves on one shared topic of the
   public brokers relay.js already uses: 'hi' when they arrive (the others answer 'on'), 'on'
   again every BEAT, 'by' when they leave. Nothing is stored at the broker, and whoever goes
   quiet is dropped after TTL. Only a made-up id goes out, a new one every day: no name, no
   party code. Two tabs in one browser share that id and count once. Bots never count.

   Like the party list it is public and unchecked, so it is a friendly number, not a
   statistic. The brokers do not know each other either: everyone has to be on the same one,
   which is why this goes back to the first one whenever it ended up elsewhere. */
import {session,dropSession,h36,BROKERS} from './relay.js';
import {CID} from './state.js';

var TOPIC='party2p/on/v1';
var BEAT=25000;      /* also keeps the broker from hanging up on a hidden tab */
var TTL=80000;       /* three beats missed */
var SETTLE=2000;     /* time for the others to answer before a number is shown */
var ANSWER=1200;     /* answers are spread over this, so they do not come all at once */
var AWAY=60000;      /* a tab hidden this long without a party no longer counts */
var HOLD=30000;      /* keep showing the number this long without a connection */
var HOME=180000;     /* how often to look whether the first broker is back */
var MOST=5000;       /* more ids than this is somebody playing tricks */

var id=h36(CID+new Date().toISOString().slice(0,10));
var sess=null,seen=new Map(),shown=0,changed=null,inParty=null;
var upAt=0,lostAt=0,said=0,hidAt=0,homeAt=0,known=false,answerT=0,settleT=0;

function say(k){if(sess&&sess.pub(TOPIC,{k:k,i:id})!==false)said=Date.now();}
/* 0 = not known */
export function onlineCount(){return shown;}
function count(){
  var t=Date.now(),n=0;
  seen.forEach(function(at,i){if(t-at>TTL)seen.delete(i);});
  if(known&&(upAt||t-lostAt<HOLD))n=seen.size+1;
  if(n!==shown){shown=n;changed();}
}
function answer(){
  if(answerT)return;
  answerT=setTimeout(function(){answerT=0;say('on');},Math.random()*ANSWER);
}
function heard(kind,topic,payload){
  if(kind==='online'){
    upAt=Date.now();say('hi');
    clearTimeout(settleT);settleT=setTimeout(function(){known=true;count();},SETTLE);
  }else if(kind==='offline'){
    /* relay.js moves on to the next broker; after a good connection the same one comes first */
    if(upAt&&Date.now()-upAt>60000)sess.bi=0;
    if(upAt){upAt=0;lostAt=Date.now();}
    clearTimeout(settleT);
  }else if(kind==='msg'&&topic===TOPIC){
    var d;try{d=JSON.parse(payload);}catch(e){return;}
    if(!d||!/^[a-z0-9]{1,8}$/.test(d.i))return;
    if(d.i===id){if(d.k==='by')answer();return;}   /* another tab of ours closed, we are still here */
    if(d.k==='by')seen.delete(d.i);
    else if(seen.has(d.i)||seen.size<MOST)seen.set(d.i,Date.now());
    if(d.k==='hi')answer();
    count();
  }
}
function join(){
  if(sess)return;
  homeAt=Date.now();
  sess=session(TOPIC);sess.on(heard);sess.sub(TOPIC);
}
function drop(){
  if(!sess)return;
  dropSession(TOPIC);sess=null;clearTimeout(settleT);
  if(upAt){upAt=0;lostAt=Date.now();}
}
function leave(){
  if(!sess)return;
  say('by');drop();
  clearTimeout(answerT);answerT=0;
  seen.clear();known=false;count();
}
/* Called every few seconds, and by loop.js from its worker while the page is hidden, because
   browsers slow a hidden page's own timers down to one a minute. */
export function onlineTick(){
  if(!sess)return;
  var t=Date.now();
  if(document.hidden&&hidAt&&t-hidAt>AWAY&&!inParty()){leave();return;}
  if(upAt&&t-said>BEAT)say('on');
  if(upAt&&sess.bi%BROKERS.length&&t-homeAt>HOME){drop();join();}
}
/* onChange: the number changed. party(): are we in a party, so do we count while hidden? */
export function startOnline(onChange,party){
  changed=onChange;inParty=party;
  if(document.hidden)hidAt=Date.now();
  join();
  setInterval(function(){onlineTick();count();},5000);
  document.addEventListener('visibilitychange',function(){
    hidAt=document.hidden?Date.now():0;
    if(!document.hidden)join();
  });
  addEventListener('pagehide',leave);
  addEventListener('pageshow',function(e){if(e.persisted)join();});
}
