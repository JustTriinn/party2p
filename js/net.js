/* party2p — net module (split from the original single-file build) */
import {setTeams,teamRows} from './teams.js';
import {goodKda} from './stats.js';
import {setTwist} from './twist.js';
import {bountyIds,setBounty} from './bounty.js';
import {PAL,PCOLS,MAXP,MODES,MKEYS,DIFFS,LAVA_START,NETV,netVer,setGrid} from './constants.js';
import {cleanName} from './clean.js';
import {bumpFromGuest} from './bump.js';
import {raceSnap} from './race.js';
import {rocketFor,rocketsGone,takeRockets} from './race-twist.js';
import {shoveFromGuest,hillSnap,takeHill} from './hill.js';
import {royaleState,restoreRoyale,royaleFromGuest,royaleLeft,takeSnap,takeKit,tellKit} from './royale.js';
import {rockFromGuest,takeRockMask} from './rocks.js';
import {giveFromGuest} from './give.js';
import {hopFromGuest} from './sim.js';
import {$,now,clamp} from './utils.js';
import {S,G,players,me,ME,setME,mkPlayer,aliveList,partList,setPos,CID,inRound,realPlayers,isChaos} from './state.js';
import {A} from './audio.js';
import {buildArena,setTileVisual,statuePhase,updatePadColors} from './world.js';
import {redress,buildAvatar,destroyAvatar,destroyAllAvatars,lobbyAvatars,refreshName} from './avatars.js';
import {resetRound,checkEnd,eliminate,syncBots} from './match.js';
import {voting,ballotState,takeBallot,voteFromGuest,voterLeft} from './vote.js';
import {goodWear} from './wear.js';
import {toast,refreshLobby,showScreen,announce,leaveToMenu} from './ui.js';
import {handleEvent} from './events.js';
import {dropSession,relayBase,relayGuestSide,relayHostSide,h36} from './relay.js';
import {letIn,flooding,num,spot,text,goodTag} from './guard.js';
import {onlineCount} from './online.js';
import {joinTry,joinOk,joinFail,hostTry,hostOk,hostFail} from './count.js';
import {listParty,delistParty} from './lobby.js';
import {hostGone,endMove,hello,listen,knock,isBack,doorTaken,goBack} from './handover.js';
import {matchCoins,setMatchCoins,setTotals,noteSeat,claimSeat} from './coins.js';

export const NET={role:'off',peer:null,conns:new Map(),hostConn:null,code:'',welcomed:false,retry:0,jretry:0,diag:'',lastError:'',
  seed:'',relay:{hosts:new Map(),guest:null,seen:new Set()},blocked:new Set(),closing:false,
  /* for when the host changes, see handover.js. link: the peer a new host had as a guest; keep: hold on to
     this code; bl, listed: the host's kicked list and PUBLIC setting; last: the last results */
  link:null,keep:false,tries:0,crowd:false,bl:[],listed:true,last:null};
var CODECHARS='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/* Self-hosted PeerJS signaling (removes the free 0.peerjs.com cloud single point
   of failure). Served by Caddy reverse-proxy at /peerjs on the same host as the
   game. Override at runtime with window.__peerHost / window.__peerPath if you
   relocate it; set window.__peerCloud=true to fall back to the PeerJS cloud. */
var PEER_CLOUD=(typeof window!=='undefined'&&window.__peerCloud===true);
var PEER_OPTS=PEER_CLOUD?{}:{host:(typeof window!=='undefined'&&window.__peerHost)||'party2p.hypax.net',port:443,path:(typeof window!=='undefined'&&window.__peerPath)||'/peerjs',secure:true};
function makeCode(){var s='';for(var i=0;i<5;i++)s+=CODECHARS[(Math.random()*CODECHARS.length)|0];return s;}
/* The party code IS the peer id, and PeerJS ids are case-sensitive.
   Typing "abcdE" instead of "ABCDE" used to look exactly like a firewall problem —
   so normalise both sides (and strip anything that isn't a code character). */
function normCode(c){return String(c||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);}
export function hostId(c){return 'party2p-'+normCode(c);}
/* TURN relays so players behind strict NATs (campus wifi, CGNAT) can still connect.
   NOTE: PeerJS 1.x does a SHALLOW merge of `options.config`, so whatever we pass in
   the `config` option REPLACES its default config entirely — including
   sdpSemantics. That's why rtcConfig() returns the FULL RTCConfiguration. */
/* ---- When there is no direct way ------------------------------------------------
   Two players behind strict networks (mobile data, campus wifi) find no direct route. Then, in order:
     1. Josh's own TURN server, which passes their traffic on. Its login is not in the game: the web
        server hands out one that works for a few hours (TURN_API), to copies on other sites too.
     2. relay.js: the same messages over a public broker, when TURN is out of reach as well.
   Without a login the game just goes without TURN. Free public TURN servers no longer exist (all
   tried 2026-12-27). window.__turnApi points at another issuer:
   {ttl: seconds, iceServers:[{urls,username,credential}]} */
var TURN_API=(typeof window!=='undefined'&&window.__turnApi)||'https://party2p.hypax.net/api/turn-login';
/* not /api/turn-creds: 0.9.21 and older ask for that one, and hosting breaks there when it answers */
var TURN={creds:null,until:0,renew:0,bad:false,pending:false,fails:0,next:0};
function withUrls(urls,cred){var o={urls:urls};if(cred)o.username=cred.username,o.credential=cred.credential;return o;}
function pickTurnCreds(json){
  var srv=json&&Array.isArray(json.iceServers)?json.iceServers:[];
  for(var i=0;i<srv.length;i++){
    var s=srv[i];if(!s||typeof s.username!=='string'||typeof s.credential!=='string')continue;
    var urls=[].concat(s.urls||[]).filter(function(u){return /^turns?:/.test(u);});
    if(urls.length)return {urls:urls,username:s.username,credential:s.credential};
  }
  return null;
}
function hasTurn(){return !!TURN.creds&&Date.now()<TURN.until;}
export function turnStatus(){
  return hasTurn()?'relay creds ready':TURN.pending?'getting relay creds…':TURN.bad?'relay creds unreachable':'no relay creds yet';
}
/* Get a login when there is none, or when half the time of this one is over. A connection that is
   open already does not need the new one; PeerJS reads the settings again for every new one. */
function refreshTurn(){
  var t=Date.now();
  if(typeof fetch!=='function'||TURN.pending||(hasTurn()&&t<TURN.renew)||t<TURN.next)return;
  TURN.pending=true;
  var stop=typeof AbortController==='function'?new AbortController():null,to=setTimeout(function(){if(stop)stop.abort();},8000);
  fetch(TURN_API,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:stop?stop.signal:undefined}).then(function(r){
    if(!r.ok)throw new Error('HTTP '+r.status);return r.json();
  }).then(function(j){
    var c=pickTurnCreds(j),ttl=Math.min(86400,Math.max(60,+j.ttl||3600))*1000;
    if(!c)throw new Error('no login in the answer');
    TURN.creds=c;TURN.bad=false;TURN.fails=TURN.next=0;TURN.until=Date.now()+ttl;TURN.renew=Date.now()+ttl/2;
    [NET.peer,NET.link].forEach(function(p){if(p&&p.options)p.options.config=rtcConfig();});
  }).catch(function(){
    /* no reason to bother anyone: there are other ways. Ask again after 1, 2, 4 ... minutes */
    TURN.bad=true;TURN.next=Date.now()+Math.min(60,Math.pow(2,TURN.fails++))*60000;
  }).then(function(){clearTimeout(to);TURN.pending=false;updateNetChip();});
}
if(typeof window!=='undefined'){
  refreshTurn();
  setInterval(refreshTurn,60000);
  if(typeof document!=='undefined')document.addEventListener('visibilitychange',function(){
    if(!document.hidden)refreshTurn();
  });
}
function iceServersFor(){
  /* Every hostname below was probed from a plain internet host on 2026-12-27.
     stun.services.mozilla.com and stun.stunprotocol.org fail DNS outright now,
     so they are replaced by voipstunt / pjsip / nextcloud-on-443. */
  var list=[
    withUrls(['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302','stun:stun2.l.google.com:19302',
              'stun:stun3.l.google.com:19302','stun:stun4.l.google.com:19302']),
    withUrls(['stun:stun.cloudflare.com:3478','stun:stun.voipstunt.com:3478','stun:stun.pjsip.org:3478']),
    withUrls(['stun:global.stun.twilio.com:3478','stun:stun.voipbuster.com:3478','stun:stun.nextcloud.com:443'])
  ];
  if(hasTurn())list.push(withUrls(TURN.creds.urls,TURN.creds));
  /* Keep any credential-free relay PeerJS ships with; its TURN pair is dead. */
  try{
    var d=Peer.util&&Peer.util.defaultConfig;
    if(d&&d.iceServers)list=list.concat(d.iceServers.filter(function(s){return !s.username;}));
  }catch(e){}
  return list;
}
function rtcConfig(){
  /* sdpSemantics must be included: PeerJS REPLACES its default config wholesale (shallow merge). */
  return {iceServers:iceServersFor(),iceCandidatePoolSize:4,sdpSemantics:'unified-plan'};
}
export function netSend(c,o){try{if(c&&c.open)c.send(o);}catch(e){}}
export function netBroadcast(o){NET.conns.forEach(function(c){netSend(c,o);});}
export function newPeer(id){
  var p=new Peer(id,Object.assign({debug:0,config:rtcConfig()},PEER_OPTS));
  listen(p);p.on('connection',onGuestConn);return p;
}
export function newDoor(){return new Peer(hostId(NET.code),Object.assign({debug:0,config:rtcConfig()},PEER_OPTS));}
/* The host stops being the host: its code is free at once, and what it still had to say
   gets half a second to arrive before the lines close. */
export function netRelease(){
  var peers=[NET.peer,NET.link],conns=Array.from(NET.conns.values()),hosts=Array.from(NET.relay.hosts.values());
  NET.peer=NET.link=null;NET.conns.clear();NET.relay.hosts.clear();NET.relay.seen.clear();
  peers.forEach(function(p){try{if(p)p.disconnect();}catch(e){}});
  setTimeout(function(){
    conns.forEach(function(c){try{if(c._relay)c.detach();else c.close();}catch(e){}});
    hosts.forEach(function(h){try{h.close();dropSession(h.base);}catch(e){}});
    peers.forEach(function(p){try{if(p)p.destroy();}catch(e){}});
  },600);
}
export function netEvent(k,data){var d=Object.assign({t:'ev',k:k},data||{});netBroadcast(d);handleEvent(d);}
export function netShutdown(){
  /* Closing our own channel below fires the peer's close handler while role and
     welcomed still say "connected", which used to report a phantom "host closed
     the party" on top of whatever really happened (e.g. a kick). */
  NET.closing=true;endMove();NET.keep=false;NET.last=null;
  /* Delist first, while the directory socket is still up, so the retained
     announcement is actually removed rather than left to expire. */
  try{delistParty();}catch(e){}
  /* Detach relay conns first: their close() would emit removeGuest and fire
     toasts across a party that is already coming down. */
  try{NET.conns.forEach(function(c){if(c._relay)c.detach();else c.close();});}catch(e){}
  try{if(NET.hostConn&&!NET.hostConn._relay)NET.hostConn.close();}catch(e){}
  try{if(NET.hostConn&&NET.hostConn.detach)NET.hostConn.detach();}catch(e){}
  try{
    NET.relay.hosts.forEach(function(h){try{h.close();dropSession(h.base);}catch(e){}});
  }catch(e){}
  NET.relay.hosts.clear();
  try{
    if(NET.relay.guest){NET.relay.guest.detach();if(NET.seed)dropSession(relayBase(NET.code,NET.seed));}
  }catch(e){}
  NET.relay.guest=null;NET.relay.seen.clear();NET.seed='';
  try{if(NET.peer)NET.peer.destroy();}catch(e){}
  try{if(NET.link)NET.link.destroy();}catch(e){}
  NET.link=null;
  NET.conns.clear();NET.hostConn=null;NET.peer=null;NET.role='off';NET.welcomed=false;NET.code='';NET.diag='';
  NET.closing=false;
  updateNetChip();
}
export function updateNetChip(){
  var c=$('netChip');
  if(NET.role==='host')c.innerHTML=NET.code?('hosting · <b>'+NET.code+'</b> · '+NET.conns.size+' guest'+(NET.conns.size===1?'':'s')):'solo · offline';
  else if(NET.role==='guest')c.innerHTML=NET.welcomed?('connected · <b>'+NET.code+'</b>'):(NET.diag?('connecting · '+NET.diag+(hasTurn()?' · relay ready':'')):'connecting…');
  else{
    var n=onlineCount();
    if(n)c.innerHTML='<i></i><b>'+n+'</b><span> player'+(n===1?'':'s')+'</span> online';else c.textContent='offline';
  }
  c.classList.toggle('live',NET.role==='off'&&!!onlineCount());
  c.classList.toggle('solo',NET.role==='host'&&!NET.code);   /* not shown during a round */
}
export function rosterRows(){return Array.from(players.values()).map(function(p){
  return {id:p.id,n:p.name,c:p.col,w:p.wear,bot:p.bot,host:p.host,ready:p.ready,score:p.score,kd:p.kda,cn:matchCoins(p.id),spec:p.spec,pi:p.pi,wk:p.wk,u:p.bot?'':p.id===ME?h36(CID):p.who,f:p.f||undefined};});}
export function settingsObj(){return {diff:S.diff,rounds:S.rounds,bots:S.bots,order:S.order,li:S.listed?1:0,tw:S.twists?1:0,vt:S.vote?1:0};}
/* the host's settings, taken only if they make sense: they end up on screen */
export function takeSettings(s){
  if(!s)return;
  NET.listed=s.li!==0;S.twists=s.tw!==0;S.vote=!!s.vt;
  if(Object.prototype.hasOwnProperty.call(DIFFS,s.diff))S.diff=s.diff;
  if(s.rounds>=1&&s.rounds<=MKEYS.length)S.rounds=s.rounds|0;
  if(s.bots>=0&&s.bots<=MAXP)S.bots=s.bots|0;
  var o=Array.isArray(s.order)?s.order.filter(function(m){return Object.prototype.hasOwnProperty.call(MODES,m);}):[];
  if(o.length)S.order=o;
}
function goodColour(c,other){return typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)?c:other;}
export function currentRoundState(){
  /* tw = tiles about to fall (index: seconds left), so a guest joining
     mid-round sees them go too */
  return {mode:G.mode,twist:G.twist,tm:teamRows(),bt:bountyIds(),idx:G.ridx,order:G.order,tiles:G.tiles.map(function(v){return v?1:0;}),tw:Object.assign({},G.tileW),pt:Object.assign({},G.padT),lt:G.lavaT,ph:G.ph,holder:G.holder,
    passCd:G.passCd,fuse:G.fuse,lavaH:G.lavaH,seed:G.lavaSeed,raceT:G.raceT,rk:rocketsGone(),cz:G.cz,
    timer:G.timer,tt:G.tt,cd:G.cd,alive:aliveList().map(function(p){return p.id;}),
    fin:partList().filter(function(p){return p.finished;}).map(function(p){return p.id;}),
    sudden:G.sudden,roy:G.mode==='royale'?royaleState():null,hl:G.mode==='hill'?hillSnap():null,
    spawns:partList().map(function(p){return [p.id,[p.x,p.y,p.z]];})};
}
export function broadcastRoster(){netBroadcast({t:'ev',k:'roster',roster:rosterRows(),bl:Array.from(NET.blocked)});refreshLobby();}
export function broadcastSettings(){netBroadcast({t:'ev',k:'set',settings:settingsObj()});refreshLobby();}
export function mergeRoster(rows){
  var seen=new Set();
  rows.forEach(function(r){
    seen.add(r.id);
    var p=players.get(r.id);
    var w=goodWear(r.w);
    if(!p){p=mkPlayer(r.id,r.n,r.c,r.bot,r.host);p.wear=w;players.set(p.id,p);if(G.phase!=='lobby')buildAvatar(p);}
    var rn=r.bot?r.n:cleanName(r.n);if(p.name!==rn){p.name=rn;refreshName(p);}
    if(p.wear!==w){p.wear=w;redress(p);}
    p.col=r.c;p.ready=r.ready;p.spec=r.spec;p.score=r.score;p.kda=goodKda(r.kd,p.kda);setMatchCoins(r.id,r.cn);p.host=r.host;p.bot=r.bot;p.pi=r.pi||'';p.who=String(r.u||'').slice(0,16);p.f=goodTag(r.f);p.wk=r.wk|0;noteSeat(p.who,r.id);
  });
  Array.from(players.keys()).forEach(function(id){
    if(!seen.has(id)){destroyAvatar(players.get(id));players.delete(id);}
  });
}
export function hostParty(solo,quiet){
  netShutdown();destroyAllAvatars();players.clear();
  NET.blocked.clear();   /* a fresh party forgets previous kicks */
  setME('H');
  var p=mkPlayer('H',S.name,S.col,false,true);p.wear=S.wear;p.ready=true;players.set('H',p);
  G.solo=solo;S.bots=solo?5:3;NET.role='host';
  if(!solo){
    hostTry();
    if(window.__noPeer||typeof Peer==='undefined'){hostFail();toast('PeerJS unavailable — playing offline',PAL.amber);G.solo=true;}
    else{NET.retry=0;NET.neterrs=0;NET.code=makeCode();createHostPeer(NET.code);}
  }
  syncBots();
  G.phase='lobby';G.mode='tag';G.holder=G.ballot=null;
  buildArena('tag');lobbyAvatars();showScreen('lobby');
  if(!quiet)toast(G.solo?'Solo practice — bots ready!':'Party hosted! Share the code.',PAL.acid);
  refreshTurn();
}
/* Add a guest to the roster. Shared by the WebRTC path and the broker relay so
   both routes produce exactly the same player state. */
function greetGuest(conn,md,viaRelay){
  if(conn._pid||conn._no)return;            /* hellos repeat until welcomed */
  if(!md||typeof md!=='object')md={};
  var cid=text(md.cid,64);
  var pi=conn._seed||conn.peer,back=md.re&&players.get(md.re);
  conn._no=1;
  if(cid&&NET.blocked.has(cid)){
    /* kicked earlier in this party — refuse the rejoin and say why, rather than
       letting them straight back in through the SERVER SELECTOR or the code */
    netSend(conn,{t:'ev',k:'kicked'});
    setTimeout(function(){try{conn.close();}catch(e){}},350);
    return;
  }
  /* another version of the game, see NETV. As 'full', which copies from before NETV know too */
  if(netVer(md.v)!==NETV){
    netSend(conn,{t:'ev',k:'full',v:NETV});
    setTimeout(function(){try{conn.close();}catch(e){}},350);
    return;
  }
  /* only real players count: a bot makes room for this one */
  if(realPlayers()>=MAXP&&!back){
    netSend(conn,{t:'ev',k:'full'});
    setTimeout(function(){try{conn.close();}catch(e){}},350);
    return;
  }
  conn._no=0;
  /* somebody in this party who lost the host (or me), back in their own seat */
  if(back&&!back.bot&&!back.host&&back.pi&&back.pi===pi){seat(conn,back,md,viaRelay);return;}
  var id;
  do id='C'+(NET.conns.size+1)+'_'+((Math.random()*90+10)|0);while(players.has(id)); /* never take over a seat in use */
  NET.conns.set(id,conn);conn._pid=id;
  var name=cleanName(text(md.name||md.n,14)||'Player');
  if(Array.from(players.values()).some(function(p){return p.name===name;}))name+=((Math.random()*9)|0);
  var p=mkPlayer(id,name,goodColour(md.col||md.c,PCOLS[players.size%PCOLS.length]));
  p.cid=cid;p.who=cid?h36(cid):'';p.wear=goodWear(text(md.w,80));p.pi=pi;p.wk=(viaRelay?2:0)+(md.ph?1:0);
  /* a match is on: watch until the next round, and count as ready for the next match */
  p.spec=p.ready=G.phase!=='lobby';p.last=now();players.set(id,p);
  claimSeat(p.who,id);   /* dropped out and back again: the coins of this match are still theirs */
  if(G.phase==='lobby')syncBots();
  var wel={t:'welcome',v:NETV,id:id,roster:rosterRows(),phase:G.phase,settings:settingsObj(),vote:ballotState()};
  if(inRound()||G.phase==='results')wel.round=currentRoundState();
  if(p.spec){wel.idx=G.ridx;wel.order=G.order;wel.last=NET.last;}
  netSend(conn,wel);
  A.sfx('join');toast(name+' joined the party'+(viaRelay?' over the relay':'')+'!',viaRelay?PAL.cyan:PAL.acid);
  broadcastRoster();
  if(G.phase==='lobby')lobbyAvatars();else buildAvatar(p);
  updateNetChip();
}
function seat(conn,p,md,viaRelay){
  var old=NET.conns.get(p.id);
  NET.conns.set(p.id,conn);conn._pid=p.id;
  if(old&&old!==conn){old._pid=null;try{if(old._relay)old.detach();else old.close();}catch(e){}}
  p.last=now();p.cid=text(md.cid,64);p.wk=(viaRelay?2:0)+(md.ph?1:0);
  /* only a new host has to be told what they carry; otherwise I know, and they hear it from me */
  var kit=G.mode==='royale'&&inRound()&&!!p.r,told=kit&&p.away;
  if(told)takeKit(p,md.kit);
  netSend(conn,{t:'welcome',v:NETV,re:1,id:p.id,roster:rosterRows(),phase:G.phase,settings:settingsObj(),idx:G.ridx,order:G.order,last:NET.last,vote:ballotState(),
    round:inRound()?currentRoundState():undefined});
  if(kit&&!told)tellKit(p);
  isBack(p);broadcastRoster();updateNetChip();
}
/* A guest whose ICE handshake is doomed (carrier NAT, no TURN reachable) never
   fires 'open'. Detect that per guest and open the broker channel for it, so a
   phone on 5G can still play against a PC instead of being told to give up. */
function watchGuestRoute(conn){
  if(conn._rwatch)return;conn._rwatch=1;
  var seed=conn.peer;
  if(!seed)return;
  var done=false;
  function go(){if(done)return;done=true;if(!conn._pid&&!conn.open)openHostRelay(seed);}
  var pc=conn.peerConnection;
  if(pc&&pc.addEventListener){
    try{pc.addEventListener('iceconnectionstatechange',function(){
      if(pc.iceConnectionState==='failed')go();
    });}catch(e){}
  }
  setTimeout(go,16000);   /* ICE can stall silently instead of reporting 'failed' */
}
export function openHostRelay(gseed,quiet){
  if(NET.role!=='host'||!NET.code)return;
  if(NET.relay.hosts.has(gseed)||NET.relay.seen.has(gseed)||NET.relay.hosts.size>=MAXP*2)return;   /* each one is a line to a broker */
  NET.relay.seen.add(gseed);
  var hs;
  /* the guest has left: give the line back, once a last message had time to go out */
  function over(){setTimeout(function(){
    if(NET.relay.hosts.get(gseed)!==hs)return;
    NET.relay.hosts.delete(gseed);NET.relay.seen.delete(gseed);
    try{hs.close();dropSession(hs.base);}catch(e){}
  },1000);}
  try{hs=relayHostSide(relayBase(NET.code,gseed),function(short,rc,first){
    rc._relay=1;rc._seed=gseed;
    rc.on('data',function(d){
      if(!rc._pid){if(d&&d.t==='hello')greetGuest(rc,d,true);return;}
      hostData(rc,d);
    });
    rc.on('close',function(){if(!NET.closing){removeGuest(rc);over();}});
    if(first&&first.t==='hello'&&!rc._pid)greetGuest(rc,first,true);
  });}catch(e){return;}
  NET.relay.hosts.set(gseed,hs);
  /* Every failed direct attempt carries a different peer id, so one guest can
     leave several unused channels open. Reap any that never produced a guest. */
  setTimeout(function(){
    var h=NET.relay.hosts.get(gseed);
    if(h&&!h.shorts().length){
      try{h.close();dropSession(h.base);}catch(e){}
      NET.relay.hosts.delete(gseed);
    }
  },45000);
  if(!quiet)toast('A guest looks stuck behind strict NAT — opening relay route…',PAL.amber);
}
/* Guest half of the fallback: same JSON, carried by an MQTT broker over WSS.
   Both sides derive the topic from the party code plus this peer's random id,
   which the host already sees on the signalling 'connection' event. */
function startGuestRelay(code){
  if(NET.relay.guest||NET.welcomed)return false;
  var seed=NET.seed;
  if(!seed)return false;                    /* never got a peer id, so no shared salt */
  var rc;
  try{rc=relayGuestSide(relayBase(code,seed),h36(seed).slice(0,7));}catch(e){return false;}
  rc._relay=1;
  NET.relay.guest=rc;NET.hostConn=rc;
  G.lastHost=now();                         /* don't let the 20s stall watchdog cut us off */
  setDiag('relay route');
  joinStatus('Peer-to-peer was blocked by your networks, so both sides are routing through a public relay server. Expect a little extra lag.');
  rc.on('data',function(d){if(NET.hostConn===rc)guestData(d);});
  rc.on('error',function(){if(!NET.welcomed)joinStatus('Relay route dropped. Ask the host to reload and host again, then rejoin.',true);});
  rc.send(hello());    /* loop.js keeps re-sending until welcomed */
  setTimeout(function(){
    if(NET.role==='guest'&&!NET.welcomed&&NET.relay.guest===rc){
      joinFail('route');setDiag('relay failed');
      joinStatus('The relay route found no host either. The host tab has to stay open on the party screen — reload it, host again, and rejoin.',true);
      netShutdown();showScreen('join');
    }
  },30000);
  return true;
}
/* Public listing is opt-out, and goes on during a match (Josh, 2026-12-31): whoever joins
   then plays from the next round. The getter is re-evaluated on every beat, so flipping to
   CODE ONLY, filling up or leaving delists the party without any extra bookkeeping. */
function startDirectory(){
  listParty(NET.code,function(){
    if(!S.listed||G.solo||NET.role!=='host'||!NET.code)return null;
    var live=G.phase!=='lobby';
    var n=realPlayers();   /* bots give way */
    if(n>=MAXP)return null;
    return {n:n,name:S.name,mode:(live?G.order[G.ridx]:voting()?'':S.order[0])||'',chaos:isChaos(),
      diff:S.diff,rounds:live?G.order.length:S.rounds,bots:players.size-n,round:live?G.ridx+1:0,vote:voting(),quick:G.quick};   /* quick: about to start, see quick.js */
  });
}
/* a guest comes in, by the code or (after the host changed) by the peer I had as a guest */
export function onGuestConn(conn){
  if(conn.metadata&&conn.metadata.moved){if(NET.peer&&!G.solo)goBack();return;}
  if(NET.role==='host')watchGuestRoute(conn);
  conn.on('open',function(){if(NET.role==='host')greetGuest(conn,conn.metadata||{});});
  conn.on('data',function(d){
    if(conn._pid)hostData(conn,d);
    else if(d&&d.t==='hello'){if(NET.role==='host')greetGuest(conn,d);else knock(conn);}
  });
  conn.on('close',function(){if(!NET.closing)removeGuest(conn);});
  conn.on('error',function(){if(!NET.closing)removeGuest(conn);});
}
/* ready: a peer that has the code already */
export function createHostPeer(code,ready){
  var peer=ready||newDoor();NET.peer=peer;
  function opened(){hostOk();peer._was=NET.keep=true;NET.tries=NET.neterrs=0;startDirectory();updateNetChip();refreshLobby();}
  if(ready)opened();
  peer.on('open',opened);
  peer.on('disconnected',function(){if(NET.peer===peer&&!peer.destroyed){try{peer.reconnect();}catch(e){}}});
  peer.on('connection',onGuestConn);
  peer.on('error',function(err){
    var t=err&&err.type;
    if(NET.peer!==peer)return;
    if(t==='unavailable-id'&&NET.keep)doorTaken(peer);
    else if(t==='unavailable-id'&&NET.retry<2){NET.retry++;try{peer.destroy();}catch(e){}NET.code=makeCode();createHostPeer(NET.code);}
    else if(t==='unavailable-id'){hostFail();toast('Could not reserve a party code — offline mode',PAL.amber);NET.code='';G.solo=true;updateNetChip();refreshLobby();}
    else if(t==='network'||t==='server-error'||t==='socket-error'){
      /* The signalling socket dropped or the PeerServer blipped. Destroying the
         peer here would KILL a working party: every guest already linked over
         WebRTC keeps running fine without the broker, and any guest still
         mid-handshake gets another chance below. Only after repeated failures
         do we give the code up entirely. */
      NET.neterrs=(NET.neterrs||0)+1;
      if(NET.neterrs>=4){
        hostFail();toast('Signalling unreachable — offline mode',PAL.amber);NET.code='';G.solo=true;updateNetChip();refreshLobby();
      }else{
        toast('Signalling hiccup ('+NET.neterrs+'/4) — reconnecting… guests stay connected',PAL.amber);
        setTimeout(function(){
          if(NET.role!=='host'||NET.peer!==peer)return;
          try{if(!peer.destroyed)peer.reconnect();}catch(e){}
          /* If it is still not open shortly, rebuild with the SAME code so the
             shared party code never changes out from under waiting guests. */
          setTimeout(function(){
            if(NET.role!=='host'||NET.peer!==peer||peer.destroyed)return;
            if(!peer.open){try{peer.destroy();}catch(e){}if(NET.role==='host')createHostPeer(NET.code);}
          },4000);
        },1500);
      }
    }
  });
}
/* Host removes a guest and refuses its rejoin for the rest of this party. */
export function kickGuest(pid){
  if(NET.role!=='host')return;
  var conn=NET.conns.get(pid),p=players.get(pid);
  if(!conn||!p||p.host||p.bot)return;
  if(p.cid)NET.blocked.add(p.cid);
  toast(p.name+' was kicked',PAL.amber);
  netSend(conn,{t:'ev',k:'kicked'});
  /* Let the notice land before the channel goes away: if the close arrives
     first the guest sees the generic "host closed the party" text instead. */
  setTimeout(function(){
    try{conn.close();}catch(e){}
    removeGuest(conn);
  },350);
}
export function removeGuest(conn){
  var id=conn._pid;if(!id||NET.conns.get(id)!==conn)return;
  NET.conns.delete(id);
  dropPlayer(id);
}
export function dropPlayer(id){
  var p=players.get(id);
  if(p){royaleLeft(p);toast(p.name+' left',PAL.dim);destroyAvatar(p);players.delete(id);}
  if(G.holder===id){G.holder=null;G.reholder=.6;}
  if(G.spectateId===id)G.spectateId=null;
  voterLeft(id);
  if(G.phase==='lobby')syncBots();   /* a bot may come back in this place */
  broadcastRoster();updateNetChip();
  if(G.phase==='lobby')lobbyAvatars();else if(G.phase==='play')checkEnd();
}
export function joinParty(code){
  if(window.__noPeer||typeof Peer==='undefined'){joinStatus('PeerJS failed to load. Reconnect and reload, or play Solo Practice.',true);return;}
  code=normCode(code);
  if(code.length!==5){joinStatus('Codes are exactly 5 characters, e.g. K7QMX.',true);return;}
  netShutdown();
  NET.role='guest';NET.code=code;NET.welcomed=false;NET.jretry=0;NET.diag='';G.lastHost=now();G.joinT=0;
  destroyAllAvatars();players.clear();
  setME('C0');players.set('C0',mkPlayer('C0',S.name,S.col));
  joinStatus('Connecting to '+code+'…');
  joinTry();guestAttempt(code);
  updateNetChip();
}
/* What kind of addresses the browser managed to gather for this attempt —
   '' when the engine does not expose them. 'local addresses only' means every
   STUN server was unreachable (corporate/school firewall), which is exactly the
   case where a relay would have saved the connection. */
function candidateSummary(pc){
  try{
    var cs=pc&&typeof pc.getLocalCandidates==='function'?pc.getLocalCandidates():null;
    if(!cs||!cs.length)return '';
    var relay=0,srflx=0;
    for(var i=0;i<cs.length;i++){
      var t=cs[i]&&(cs[i].type||(/typ\s+(\w+)/.exec(cs[i].candidate||'')||[])[1]);
      if(t==='relay')relay++;else if(t==='srflx')srflx++;
    }
    if(relay)return 'relay ready';
    if(srflx)return 'public address found';
    return 'no public address (STUN blocked)';
  }catch(e){return '';}
}
function setDiag(d){NET.diag=d||'';updateNetChip();}
/* An ICE restart can only help if a relay might appear (a login that came late) or a
   relay candidate already exists. With neither, re-gathering produces the same
   host/srflx candidates that just failed, so it only burns the player's time. */
function relayPossible(pc){return lateTurn(pc)||candidateSummary(pc)==='relay ready';}
/* a login came in after this attempt had begun without one */
function lateTurn(pc){return hasTurn()&&!!pc&&pc._turn===false;}
/* One WebRTC attempt: fresh peer, live ICE diagnostics, one ICE restart before falling back. */
function guestAttempt(code){
  var peer=new Peer(Object.assign({debug:0,config:rtcConfig()},PEER_OPTS));NET.peer=peer;
  listen(peer);peer.on('connection',onGuestConn);   /* in case I become the host, or someone looks for one */
  var gaveUp=false,restarted=false,watchdog=null,signalled=false,opened=false;
  function clearWatch(){if(watchdog){clearTimeout(watchdog);watchdog=null;}}
  function retry(reason){
    if(gaveUp||NET.welcomed||NET.role!=='guest'||NET.peer!==peer)return;gaveUp=true;clearWatch();   /* not once another join has begun */
    var lastPc=NET.hostConn&&NET.hostConn.peerConnection;
    try{peer.destroy();}catch(e){}
    if(NET.hostConn){try{NET.hostConn.close();}catch(e){}NET.hostConn=null;}
    /* From-scratch attempts with growing backoff: each re-fetches TURN creds and
       re-gathers ICE, which does fix transient failures. But when no relay is
       reachable at all, further direct attempts cannot succeed — spend one retry
       on transients, then move to the broker rather than ~80s of futile ICE. */
    var budget=relayPossible(lastPc)?3:2;
    if(NET.jretry++<budget){
      refreshTurn();
      setDiag('retry '+NET.jretry+'/'+budget);
      joinStatus((reason||'Route failed')+' Trying again from scratch ('+NET.jretry+'/'+budget+')…');
      G.lastHost=now(); /* reset the give-up timer in loop.js */
      setTimeout(function(){if(NET.role==='guest'&&!NET.welcomed&&NET.peer===peer)guestAttempt(code);},1200+NET.jretry*800);
    }else{
      /* Every direct route failed. Before telling the player it is hopeless,
         fall back to the broker relay — that is the path that survives CGNAT. */
      if(startGuestRelay(code)){
        joinStatus('No direct route after '+NET.jretry+' tries ('+(reason||'ICE failed')+'). Routing through a relay server now…');
        return;
      }
      joinFail('route');setDiag('failed');
      var nat='The game reached the internet fine but found no peer-to-peer route between your two networks, and the relay fallback could not start either (it needs the host page still registered with the signalling server). That is carrier NAT / a strict firewall, not a broken code or a broken app. Same-Wi-Fi works because peers never leave the LAN.';
      joinStatus((reason||'Connection failed')+' '+nat+' Fixes that DO work: keep the host tab open on the party screen and reload it, host on a mobile hotspot while the guest stays on Wi-Fi, or play Solo Practice.',true);
    }
  }
  peer.on('disconnected',function(){if(NET.peer===peer&&!peer.destroyed&&!NET.welcomed){try{peer.reconnect();}catch(e){}}});
  peer.on('open',function(){
    if(gaveUp||NET.welcomed||NET.peer!==peer)return;   /* 'open' comes again after a lost server connection */
    NET.seed=peer.id||NET.seed;   /* the relay topic salt both sides need */
    signalled=true;setDiag('route…');
    var conn=peer.connect(hostId(code),{reliable:true,serialization:'json',metadata:hello()});
    NET.hostConn=conn;
    var pc=conn.peerConnection;if(pc)pc._turn=hasTurn();
    if(pc&&pc.addEventListener){
      pc.addEventListener('icecandidate',function(ev){
        if(gaveUp||NET.welcomed)return;
        if(!ev.candidate){setDiag('addresses gathered');return;}
        var t=ev.candidate.candidate?((/typ\s+(\w+)/.exec(ev.candidate.candidate)||[])[1]||ev.candidate.type):ev.candidate.type;
        if(t==='relay')setDiag('relay ready');
        else if(t==='srflx'&&!NET.diag)setDiag('public address');
      });
      pc.addEventListener('iceconnectionstatechange',function(){
        if(NET.welcomed||NET.hostConn!==conn)return;
        var s=pc.iceConnectionState,cs=candidateSummary(pc);
        if(cs)setDiag(cs);
        if(s==='checking')joinStatus('Finding a network route to '+code+' — trying direct first, relays second…');
        else if(s==='connected'||s==='completed')joinStatus('Route found — finishing the handshake…');
        else if(s==='failed'){
          /* A silent ICE failure is usually a symmetric NAT: ask the engine to
             re-gather candidates once before throwing the attempt away. If TURN
             creds landed after this peer was built, restart with a fresh peer so
             the new config (with relay servers) is actually used. */
          if(!restarted&&relayPossible(pc)){
            restarted=true;
            if(lateTurn(pc)){retry('Rebuilding with relay credentials…');return;}
            try{pc.restartIce();joinStatus('First route failed — re-checking for a working path…');return;}catch(e){}
          }
          retry('No route to '+code+' was found ('+(cs||turnStatus())+').');
        }
      });
    }
    conn.on('open',function(){
      if(gaveUp)return;
      opened=true;clearWatch();setDiag('linked');
      joinStatus('Connected to the host — waiting for the lobby…');
      netSend(conn,hello());
    });
    conn.on('data',function(d){if(NET.hostConn===conn)guestData(d);});
    conn.on('close',function(){
      if(NET.closing)return;   /* our own teardown, not the host disappearing */
      if(opened&&!NET.welcomed)retry('The host tab closed before it answered. Ask them to reload and host again.');
      else if(!NET.welcomed)retry('The host did not answer.');
      else if(NET.hostConn===conn)hostGone();
    });
    conn.on('error',function(){if(!NET.closing)retry('Connection error');});
    /* ICE can stall silently behind symmetric NATs. With a relay in play, allow
       time plus one restart; with no relay reachable, fail fast so the broker
       fallback is reached while the player is still waiting. */
    var firstWait=relayPossible(pc)?18000:9000;
    watchdog=setTimeout(function(){
      if(gaveUp||NET.welcomed)return;
      if(!restarted&&relayPossible(pc)){
        restarted=true;
        if(lateTurn(pc)){retry('Rebuilding with relay credentials…');return;}
        try{pc.restartIce();}catch(e){}
        joinStatus('Slow route — restarting discovery ('+(candidateSummary(pc)||'gathering')+')…');
        watchdog=setTimeout(function(){retry('Still no route after 27s.');},9000);return;
      }
      retry('No route after '+Math.round(firstWait/1000)+'s ('+(candidateSummary(pc)||turnStatus())+').');
    },firstWait);
  });
  peer.on('error',function(err){
    var t=err&&err.type;
    if(NET.welcomed||NET.peer!==peer)return;   /* in the party already: listen() has these */
    NET.lastError=t||String(err&&err.message||err);
    if(t==='peer-unavailable'){
      joinFail('code');setDiag('code not found');
      joinStatus('No live party with code '+code+'. The host must have HOST A PARTY open in another tab/app right now — codes expire as soon as their page closes or reloads. Double-check the letters with them.',true);
      try{peer.destroy();}catch(e){}
    }
    else if(t==='network'||t==='server-error'||t==='socket-error'){
      retry(signalled?'Could not reach the matchmaking server.':'Signalling server unreachable — check your internet connection.');
    }
    else if(t==='browser-incompatible'){
      joinFail('route');setDiag('unsupported browser');
      joinStatus('This browser cannot do WebRTC data channels. Use Chrome, Edge, Firefox or Safari — or play Solo Practice.',true);
    }
    else if(t==='webrtc'){
      retry('WebRTC refused the connection ('+(candidateSummary(pcSafe())||'no relay')+')');
    }
    else{
      joinFail('route');setDiag('error '+(t||'unknown'));
      joinStatus('Network error ('+(t||'unknown')+'). Solo Practice always works offline.',true);
    }
  });
  function pcSafe(){return NET.hostConn?NET.hostConn.peerConnection:null;}
}
export function joinStatus(msg,err){var e=$('joinStatus');e.textContent=msg;e.className='notice'+(err?' err':'');}
/* Name, colour, clothes and READY of a guest take effect at once, but the others hear of it at most
   a few times a second: every change goes to everybody. */
var tellT=0,toldAt=-9,looks=new Set();
function tellAll(p,look){
  if(look)looks.add(p.id);
  if(tellT)return;
  tellT=setTimeout(function(){
    tellT=0;toldAt=now();
    var ids=Array.from(looks);looks.clear();
    if(NET.role!=='host')return;
    if(G.phase==='lobby')syncBots();
    ids.forEach(function(id){var q=players.get(id);if(q){refreshName(q);if(G.phase!=='lobby')redress(q);}});
    broadcastRoster();
    if(G.phase==='lobby')lobbyAvatars(true);
  },Math.max(0,250-(now()-toldAt)*1000));
}
/* everything a guest sends. See guard.js */
function hostData(conn,d){
  var id=conn._pid,p=players.get(id);if(!p||!d||typeof d!=='object'||NET.conns.get(id)!==conn)return;
  p.last=now();
  if(!letIn(conn,d)){
    if(flooding(conn)){try{conn.close();}catch(e){}removeGuest(conn);}
    return;
  }
  try{fromGuest(conn,p,d);}
  catch(e){if(!conn._bad){conn._bad=1;console.warn('[party2p] a message from '+p.name+' made no sense:',e&&e.message);}}
}
function fromGuest(conn,p,d){
  if(d.t==='ps'){
    var a=spot(d.p);
    if(!a||!inRound())return;
    p.x=p.tx=a[0];p.y=p.ty=a[1];p.z=p.tz=a[2];
    p.speed=clamp(num(d.s,0),0,60);p.yaw=p.tyaw=num(d.y,0)%360;p.grounded=!!d.g;p.tum=d.k?.1:0;p.cr=clamp(num(d.c,0)|0,0,2);
    /* m: heading of the movement, which is not where the player looks */
    var yr=num(d.m,p.yaw)*Math.PI/180;p.vx=Math.sin(yr)*p.speed;p.vz=Math.cos(yr)*p.speed;
    if(p.y<-14&&G.mode!=='craze'&&p.alive&&G.phase==='play')eliminate(p,'fell');
  }else if(d.t==='ev'){
    if(d.k==='chat'){var m=text(d.m,90).trim();if(m){netBroadcast({t:'ev',k:'chat',n:p.name,m:m});handleEvent({k:'chat',n:p.name,m:m});}}
    else if(d.k==='ready'){if(p.ready!==!!d.v){p.ready=!!d.v;tellAll(p);}}
    else if(d.k==='setname'){p.name=cleanName(text(d.n,14))||p.name;tellAll(p,true);}
    else if(d.k==='setcolor'){p.col=goodColour(d.c,p.col);tellAll(p,true);}
    else if(d.k==='setwear'){p.wear=goodWear(text(d.w,80));tellAll(p,true);}
    else if(d.k==='friend'){var f=goodTag(d.f);if(f&&f!==p.f){p.f=f;tellAll(p);}}
    else if(d.k==='vote')voteFromGuest(p,d);
    else if(d.k==='shot'||d.k==='act')royaleFromGuest(p,d);
    else if(d.k==='throw')rockFromGuest(p,d);
    else if(d.k==='shove')shoveFromGuest(p,d);
    else if(d.k==='give')giveFromGuest(p,d);
    else if(d.k==='step')hopFromGuest(p,d);
    else if(d.k==='bump')bumpFromGuest(p,d);
    else if(d.k==='rocket')rocketFor(p);
  }else if(d.t==='bye'){removeGuest(conn);if(conn._relay)conn.close();}
}
export function guestData(d){
  if(!d)return;
  G.lastHost=now();
  if(d.t==='welcome'){
    /* On the relay path the guest repeats 'hello' until welcomed, so a second
       welcome can arrive. Re-applying it would re-seat our player id mid-game. */
    if(NET.welcomed)return;
    if(netVer(d.v)!==NETV){handleEvent({k:'full',v:netVer(d.v)});return;}   /* a host from before NETV lets anyone in */
    joinOk();
    NET.welcomed=true;NET.last=null;setME(d.id);mergeRoster(d.roster);takeSettings(d.settings);
    if(d.order){G.order=d.order;G.ridx=d.idx;}
    if(['countdown','play','results'].indexOf(d.phase)>=0&&d.round){
      var r=d.round;setGrid(Math.round(Math.sqrt(r.tiles.length)));setTwist(r.twist);setTeams(r.tm);setBounty(r.bt);resetRound(r.mode);G.ridx=r.idx;G.order=r.order;
      if(r.seed!==undefined)G.lavaSeed=r.seed; /* join mid-round: rebuild the host's exact course */
      G.tiles=r.tiles.map(function(v){return !!v;});G.ph=r.ph;G.sudden=!!r.sudden;G.holder=r.holder;
      /* tiles already about to fall keep falling here too */
      if(r.tw)Object.keys(r.tw).forEach(function(key){var k=+key;if(G.tiles[k])G.tileW[k]=r.tw[key];});
      G.padT=r.pt||{};G.lavaT=r.lt||0;
      G.passCd=r.passCd||0;
      G.fuse=r.fuse!=null?r.fuse:G.tt;G.lavaH=G.lavaTarget=(r.lavaH!=null?r.lavaH:LAVA_START);
      G.timer=r.timer;G.tt=r.tt;if(r.raceT!=null)G.raceT=r.raceT;takeRockets(r.rk);if(r.cz)G.cz=r.cz;
      buildArena(r.mode,G.lavaSeed);
      G.tiles.forEach(function(v,k){
        if(!v)setTileVisual(k,false,0);
      });
      statuePhase(G.ph);updatePadColors();
      var sp=new Map(r.spawns);
      players.forEach(function(p){
        var s=sp.get(p.id)||[0,3,0];setPos(p,s[0],s[1],s[2]);
        p.alive=r.alive.indexOf(p.id)>=0;p.finished=r.fin.indexOf(p.id)>=0;buildAvatar(p);
      });
      var m=me();if(m&&!d.re){m.spec=true;m.alive=false;}
      if(r.hl)takeHill(r.hl);
      if(r.mode==='royale')restoreRoyale(r.roy);
      G.phase='play';G.spectateId=null;showScreen('hud');if(!m||m.spec)announce('SPECTATING · you play next round',PAL.cyan);
      if(d.phase==='countdown'){G.phase='countdown';G.cd=r.cd;}
      else if(d.phase==='results'&&d.last){handleEvent(d.last);setTotals(d.roster);}   /* between two rounds */
    }else if(d.phase==='podium'&&d.last)handleEvent(d.last);
    else{
      G.phase='lobby';G.mode='tag';buildArena('tag');lobbyAvatars();showScreen('lobby');
      toast('Connected!',PAL.acid);A.sfx('join');
    }
    takeBallot(d.vote);refreshLobby();updateNetChip();
  }else if(d.t==='ev')handleEvent(d);
  else if(d.t==='bye')hostGone();   /* the relay's way to say the line is closed */
  else if(d.t==='snap'){
    d.ps.forEach(function(row){
      var id=row[0];if(id===ME)return;
      var p=players.get(id);if(!p)return;
      p.tx=row[1];p.ty=row[2];p.tz=row[3];p.tyaw=row[4];
      var fl=row[5];p.alive=!!(fl&1);p.finished=!!(fl&2);p.speed=fl>>3&31;p.tum=fl&256?.1:0;p.cr=(fl>>9)&3;p.rock=!!(fl&2048);
    });
    G.timer=d.tm;
    if(d.st){
      if(d.st.ph!==undefined&&d.st.ph!==G.ph){G.ph=d.st.ph;statuePhase(G.ph);}
      if(d.st.h!==undefined)G.holder=d.st.h;
      if(d.st.et!==undefined)G.fuse=d.st.et;
      if(d.st.pc!==undefined)G.passCd=d.st.pc;
      if(d.st.rk!==undefined&&G.mode==='tag')takeRockMask(d.st.rk);
      if(d.st.sd!==undefined)G.sudden=d.st.sd;
      if(d.st.lh!==undefined)G.lavaTarget=d.st.lh;
      if(d.st.lt!==undefined)G.lavaT=d.st.lt;
      if(d.st.hl)takeHill(d.st.hl);
      if(d.st.rt!==undefined)raceSnap(d.st.rt);
      if(d.st.ry&&G.mode==='royale')takeSnap(d.st.ry);
    }
  }
}
