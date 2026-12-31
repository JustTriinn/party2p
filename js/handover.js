/* party2p — handover.js: the party goes on when the host leaves, and the host can make
   somebody else the host.
   The host is whoever runs the rules, so a new host needs three things: the rules (every
   guest already has nearly all of the state, takeRules() fills in the rest), the other
   players, and the party code.
   - Everyone keeps their player id. The roster holds each guest's peer id (pi), so guests
     can find each other without the old host, and prove who they are when they come back.
   - Who is next: heirs(), the same order on every machine. Phones and players on the relay
     come last, because they drop out more easily.
   - The code is the old host's peer id. The new host claims it as soon as it is free (NET.peer,
     "the door", for newcomers); the others come in through the peer it had as a guest (NET.link).
   - Left on purpose, or promoted: the old host sends 'newhost'. Gone without a word: each guest
     finds out by itself. Nobody can claim the code while the old host is still there, so a guest
     whose own connection failed does not start a second party.
   Nothing moves while the host changes (moving()), for at most HOLD seconds. */
import {PAL,DIFFS,NETV} from './constants.js';
import {now,rnd,isTouch} from './utils.js';
import {S,G,ME,CID,players,me,partList,inRound} from './state.js';
import {NET,netSend,netShutdown,netBroadcast,netRelease,newPeer,newDoor,hostId,createHostPeer,openHostRelay,dropPlayer,
  mergeRoster,takeSettings,guestData,broadcastRoster,updateNetChip,joinParty,joinStatus} from './net.js';
import {relayBase,relayGuestSide,dropSession,h36} from './relay.js';
import {delistParty} from './lobby.js';
import {handleEvent} from './events.js';
import {setTotals} from './coins.js';
import {lobbyAvatars} from './avatars.js';
import {statuePhase} from './world.js';
import {syncBots,checkEnd} from './match.js';
import {takeBallot,castVote} from './vote.js';
import {lavaNav} from './sim.js';
import {potatoNav} from './potato-nav.js';
import {crazeTakeOver} from './craze.js';
import {royaleTakeOver,myKit} from './royale.js';
import {twistGrace} from './twist.js';
import {toast,announce,refreshLobby,refreshPause,hostButtons,leaveToMenu,goMenu,showScreen} from './ui.js';

const HOLD=7,          /* seconds the game waits for everyone to be back */
      AWAY=25,         /* seconds before someone who does not come back has left */
      DIRECT=7000,     /* ms before a guest also tries the relay */
      ASK=16000;       /* ms before the next in line is asked */
var M={on:false,list:[],i:0,again:0,sure:false,back:null,hold:0,run:0,stop:null,target:'',miss:null};

/* true while the host is changing: the game stands still */
export function moving(){return M.on||(NET.role==='host'&&M.hold>now());}
export function endMove(){M.run++;if(M.stop)M.stop();M.on=false;M.hold=0;M.back=null;}
/* what a guest says when it knocks; re = the player it already is */
export function hello(){
  var h={t:'hello',n:S.name,c:S.col,w:S.wear,cid:CID,ph:isTouch()?1:0,v:NETV};
  if(M.on){h.re=ME;h.kit=myKit();}
  return h;
}
function heirs(){
  return Array.from(players.values()).filter(function(p){return !p.bot&&!p.host;})
    .sort(function(a,b){return a.wk-b.wk;}).map(function(p){return {id:p.id,pi:p.pi};});
}

/* ---- the old host ---- */
/* leave the party to someone else; false if there is nobody */
export function handOff(){
  if(NET.role!=='host'||!NET.conns.size)return false;
  var h=heirs().find(function(p){return NET.conns.has(p.id);});
  if(!h)return false;
  netBroadcast({t:'ev',k:'newhost',id:h.id});
  try{delistParty();}catch(e){}
  netRelease();
  return true;
}
export function promote(id){
  var p=players.get(id),m=me();
  if(NET.role!=='host'||!p||p.bot||p.host||!NET.conns.has(id))return;
  var seed='p2p-'+Math.random().toString(36).slice(2,12)+Date.now().toString(36);
  var d={t:'ev',k:'newhost',id:id,back:{id:ME,pi:seed}};
  netBroadcast(d);
  try{delistParty();}catch(e){}
  netRelease();
  NET.role='guest';NET.welcomed=true;NET.seed=seed;NET.keep=false;
  m.ready=true;NET.peer=newPeer(seed);
  hostGone(d);
}

/* ---- the guests ---- */
/* d = the old host's goodbye, or nothing when it just went silent */
export function hostGone(d){
  if(NET.role!=='guest'||!NET.welcomed||M.on)return;
  var c=NET.hostConn;NET.hostConn=null;
  M.relay=!!NET.relay.guest;NET.relay.guest=null;
  if(c){try{if(c._relay)c.detach();else setTimeout(function(){c.close();},800);}catch(e){}}
  M.on=true;M.run++;M.i=-1;M.again=0;M.sure=!!d;M.back=null;
  M.list=heirs();
  if(d){
    M.list.sort(function(a,b){return (b.id===d.id)-(a.id===d.id);});
    if(d.back){
      M.back=d.back.id;M.list.push(d.back);
      var o=players.get(d.back.id);if(o)o.pi=d.back.pi;
    }
  }
  var h=d&&players.get(d.id);
  if(inRound())announce('NEW HOST · ONE MOMENT…',PAL.amber);
  toast(d&&d.back?(d.id===ME?'You are':h?h.name+' is':'Someone else is')+' becoming the host…':d?'The host left. The party goes on…':'Lost the host. Looking for a new one…',PAL.amber);
  next();
}
function next(){
  if(!M.on)return;
  if(++M.i>=M.list.length){
    if(M.again++){toast('Lost the host',PAL.red);leaveToMenu();return;}
    M.i=0;
  }
  var h=M.list[M.i];
  if(h.id===ME){claim();return;}
  if(!h.pi){next();return;}
  ask(h.pi,ASK,next);
}
/* My turn. Told to: at once. Otherwise the code decides: if it is still taken, the old host
   may be fine and only my line to it broke, or another guest was quicker. */
function claim(){
  if(M.sure&&!M.i){takeOver(null);return;}
  var run=M.run,done=false,peer=newDoor();
  function end(f){return function(e){
    if(done||run!==M.run||!M.on)return;
    done=true;clearTimeout(to);f(e);
  };}
  var to=setTimeout(end(function(){try{peer.destroy();}catch(e){}takeOver(null);}),5000);
  peer.on('open',end(function(){takeOver(peer);}));
  peer.on('error',end(function(e){
    try{peer.destroy();}catch(x){}
    if(e&&e.type==='unavailable-id')ask(hostId(NET.code),6000,function(){takeOver(null);});
    else takeOver(null);
  }));
}
/* my own peer, awake again if it had lost the server */
function awake(cb){
  var p=NET.peer,n=0;
  if(p&&!p.destroyed&&p.disconnected){try{p.reconnect();}catch(e){}}
  else if(!p||p.destroyed)p=NET.peer=newPeer(NET.seed);
  if(p.open){cb(p);return;}
  var iv=setInterval(function(){
    if(p.open||++n>80||p.destroyed){clearInterval(iv);if(p.open)cb(p);}
  },100);
}
/* knock on a peer until it says welcome; fail() if it does not within ms */
function ask(pi,ms,fail){
  if(M.stop)M.stop();
  var over=false,conns=[],timers=[];
  function stop(but){
    if(over)return;
    over=true;timers.forEach(clearTimeout);clearInterval(iv);M.stop=null;M.miss=null;M.target='';
    conns.forEach(function(c){if(c!==but)try{if(c._relay)c.detach();else c.close();}catch(e){}});
  }
  function lost(){if(over)return;stop();if(M.on)fail();}
  function use(c){
    conns.push(c);
    c.on('open',function(){if(!over)netSend(c,hello());});
    c.on('data',function(d){
      if(NET.hostConn===c){guestData(d);return;}
      if(over||!d)return;
      if(d.t==='welcome'){stop(c);welcomeBack(c,d);}
      else if(d.t==='alive'){                    /* its host is fine, so mine is too */
        if(pi===hostId(NET.code))return;
        stop();ask(hostId(NET.code),6000,function(){fail();});
      }else if(d.t==='ev'&&(d.k==='kicked'||d.k==='full')){stop();handleEvent(d);}
    });
    c.on('close',function(){
      if(NET.hostConn===c){if(!NET.closing)hostGone();}
      else if(!c._relay&&ms<=DIRECT)lost();
    });
    c.on('error',function(){});
  }
  function relay(){
    if(over||!NET.seed)return;
    try{var rc=relayGuestSide(relayBase(NET.code,NET.seed),h36(NET.seed).slice(0,7));rc._relay=1;use(rc);}catch(e){}
  }
  M.stop=stop;M.target=pi;M.miss=lost;
  var iv=setInterval(function(){conns.forEach(function(c){netSend(c,hello());});},600);
  timers.push(setTimeout(lost,ms));
  if(ms>DIRECT)timers.push(setTimeout(relay,M.relay?0:DIRECT));
  if(!M.relay||ms<=DIRECT)awake(function(p){
    if(over)return;
    try{use(p.connect(pi,{reliable:true,serialization:'json',metadata:hello()}));}catch(e){}
  });
}
/* the new host (or the old one, after a hiccup) let me back in */
function welcomeBack(c,d){
  M.on=false;M.back=null;
  NET.hostConn=c;NET.relay.guest=c._relay?c:null;
  if(!c._relay)dropSession(relayBase(NET.code,NET.seed));
  G.lastHost=now();
  var here=d.phase===G.phase||(inRound()&&(d.phase==='play'||d.phase==='countdown'));
  if(d.round)here=here&&d.round.idx===G.ridx&&d.round.mode===G.mode&&d.round.seed===G.lavaSeed;
  /* no seat for me any more, or a round further: come in like a newcomer */
  if(!d.re||(d.round&&!here)){NET.welcomed=false;guestData(d);}
  else{
    mergeRoster(d.roster);takeSettings(d.settings);
    if(d.round){
      var r=d.round;
      G.phase=d.phase;if(d.phase==='countdown')G.cd=r.cd;
      players.forEach(function(p){if(!p.spec){p.alive=r.alive.indexOf(p.id)>=0;p.finished=r.fin.indexOf(p.id)>=0;}});
      G.lavaT=r.lt||0;G.padT=r.pt||{};
      G.holder=r.holder;G.passCd=r.passCd||0;G.fuse=r.fuse;G.timer=r.timer;
      if(r.ph!==G.ph){G.ph=r.ph;statuePhase(G.ph);}
    }else if(d.phase==='vote'){if(!here)handleEvent({k:'start',order:d.order});}   /* I missed the start; takeBallot() below opens the vote */
    else if(!here||(d.idx!==G.ridx&&d.phase!=='lobby')){handleEvent(d.phase!=='lobby'&&d.last||{k:'lobby'});setTotals(d.roster);}
    refreshLobby();if(G.phase==='lobby')lobbyAvatars();
  }
  if(d.re){
    /* a vote the old host did not pass on in time */
    var mine=G.ballot&&G.ballot.v.get(ME);
    takeBallot(d.vote);if(mine)castVote(mine);
  }
  updateNetChip();
  var h=Array.from(players.values()).find(function(p){return p.host;});
  if(h)toast(h.name+' is the host now',PAL.acid);
}

/* ---- the new host ---- */
function takeOver(door){
  if(M.stop)M.stop();
  var run=++M.run,back=M.back,old=null,m=me();
  M.on=false;M.back=null;
  players.forEach(function(p){if(p.host)old=p;p.host=false;p.last=now();p.away=!p.bot&&p.id!==ME;});
  NET.role='host';NET.welcomed=false;NET.hostConn=null;NET.diag='';
  NET.conns.clear();NET.relay.guest=null;NET.relay.hosts.clear();NET.relay.seen.clear();
  if(NET.seed)dropSession(relayBase(NET.code,NET.seed));
  NET.blocked=new Set(NET.bl);S.listed=NET.listed;
  G.solo=false;
  m.host=true;m.ready=true;
  if(old&&old.id!==back&&old.id!==ME)dropPlayer(old.id);
  takeRules();
  NET.link=NET.peer;NET.keep=true;NET.tries=0;NET.crowd=awayList().length>0;
  M.hold=NET.crowd?now()+HOLD:0;
  createHostPeer(NET.code,door);
  /* whoever cannot reach me directly comes over the relay */
  function relays(all){awayList().forEach(function(p){if(p.pi&&(all||p.wk>1))openHostRelay(p.pi,true);});}
  relays(false);
  setTimeout(function(){if(run===M.run&&NET.role==='host')relays(true);},DIRECT-1500);
  setTimeout(function(){
    if(run===M.run&&NET.role==='host')awayList().forEach(function(p){dropPlayer(p.id);});
  },AWAY*1000);
  if(G.phase==='lobby'&&syncBots())lobbyAvatars();
  broadcastRoster();updateNetChip();hostButtons();
  if(G.screen==='pause')refreshPause();
  announce('YOU ARE THE HOST NOW',PAL.acid,'go');
}
function awayList(){return Array.from(players.values()).filter(function(p){return p.away;});}
/* called for each one who is back in their seat */
export function isBack(p){p.away=false;if(!awayList().length)M.hold=0;}
/* what only a host knows about the round: made up again as well as possible */
function takeRules(){
  if(!inRound())return;
  var d=DIFFS[S.diff];
  G.finishN=partList().filter(function(p){return p.finished;}).length;G.ending=0;G.snapT=0;
  players.forEach(function(p){
    if(p.bot){p.x=p.tx;p.y=p.ty;p.z=p.tz;p.vx=p.vz=p.vy=0;p.grounded=true;p.sec=-1;p.rb=p.pb=null;p.ak=p.ak2=-1;}
  });
  if(G.mode==='freeze'){G.phT=G.ph===1?.7:G.ph===2?rnd(d.rr[0],d.rr[1]):rnd(d.gr[0],d.gr[1]);G.graceT=d.grace+twistGrace();}
  else if(G.mode==='tag'){
    potatoNav();
    /* the snapshots only said which rocks were gone, not for how long */
    G.rockT=G.rockT.map(function(t){return t>0?rnd(2,9):0;});
    if(!G.holder)G.reholder=.6;
  }
  else if(G.mode==='lava')lavaNav();
  else if(G.mode==='craze')crazeTakeOver();
  else if(G.mode==='royale')royaleTakeOver();
  if(G.phase==='play')checkEnd();
}

/* ---- the peer I had as a guest: others may knock on it ---- */
export function listen(peer){
  peer.on('disconnected',function(){
    setTimeout(function(){
      var mine=NET.link===peer||(NET.peer===peer&&NET.role==='guest'&&NET.welcomed);
      if(mine&&!peer.destroyed&&peer.disconnected)try{peer.reconnect();}catch(e){}
    },2000);
  });
  peer.on('error',function(e){
    /* late answers about someone asked before do not count */
    if(e&&e.type==='peer-unavailable'&&M.miss&&String(e.message).indexOf(M.target)>=0)M.miss();
  });
}
/* someone knocks while I am a guest myself: they lost the host, I did not */
export function knock(conn){
  if(NET.role==='guest'&&NET.welcomed&&!M.on&&now()-G.lastHost<3)netSend(conn,{t:'alive'});
}

/* ---- the door: the party code ---- */
/* The code is taken. Mostly the server has not noticed yet that the old host is gone (up to
   a minute), so keep trying. An old host that comes back alone is told to join us instead. */
export function doorTaken(peer){
  try{peer.destroy();}catch(e){}
  if(!NET.conns.size&&(peer._was||++NET.tries>(NET.crowd?8:25))){goBack();return;}
  if(NET.link&&NET.link.open&&NET.conns.size)try{
    var c=NET.link.connect(hostId(NET.code),{metadata:{moved:1}});
    setTimeout(function(){try{c.close();}catch(e){}},2500);
  }catch(e){}
  setTimeout(function(){if(NET.role==='host'&&NET.peer===peer)createHostPeer(NET.code);},3000);
}
/* my party went on under someone else while I was away: join it again */
export function goBack(){
  if(NET.role!=='host'||NET.conns.size)return;
  var code=NET.code;
  netShutdown();goMenu();showScreen('join');
  joinStatus('Your party went on with a new host. Taking you back to '+code+'…');
  setTimeout(function(){if(G.screen==='join'&&NET.role==='off')joinParty(code);},6000);
}
/* closing the tab or reloading */
addEventListener('pagehide',function(){if(handOff())netShutdown();});
addEventListener('pageshow',function(e){if(e.persisted&&NET.role==='off'&&G.phase!=='menu')goMenu();});
