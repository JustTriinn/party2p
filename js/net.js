/* party2p — net module (split from the original single-file build) */
import {PAL,PCOLS,LAVA_START} from './constants.js';
import {$,now} from './utils.js';
import {S,G,players,me,ME,setME,mkPlayer,aliveList,partList,setPos} from './state.js';
import {A} from './audio.js';
import {buildArena,setTileVisual,statuePhase,updatePadColors} from './world.js';
import {buildAvatar,destroyAvatar,destroyAllAvatars,lobbyAvatars,refreshName} from './avatars.js';
import {resetRound,checkEnd,eliminate,syncBots} from './match.js';
import {toast,refreshLobby,showScreen,announce,leaveToMenu} from './ui.js';
import {handleEvent} from './events.js';

export const NET={role:'off',peer:null,conns:new Map(),hostConn:null,code:'',welcomed:false,retry:0,jretry:0,diag:'',lastError:''};
var CODECHARS='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function makeCode(){var s='';for(var i=0;i<5;i++)s+=CODECHARS[(Math.random()*CODECHARS.length)|0];return s;}
/* The party code IS the peer id, and PeerJS ids are case-sensitive.
   Typing "abcdE" instead of "ABCDE" used to look exactly like a firewall problem —
   so normalise both sides (and strip anything that isn't a code character). */
function normCode(c){return String(c||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);}
function hostId(c){return 'party2p-'+normCode(c);}
/* TURN relays so players behind strict NATs (campus wifi, CGNAT) can still connect.
   NOTE: PeerJS 1.x does a SHALLOW merge of `options.config`, so whatever we pass in
   the `config` option REPLACES its default config entirely — including
   sdpSemantics. That's why rtcConfig() returns the FULL RTCConfiguration. */
/* ---- Relay health -----------------------------------------------------------
   Every "free public TURN" endpoint historically shipped with this game is DEAD
   as of Dec 2026 (probed from a plain internet host):
     * openrelay.metered.ca        -> resolves to 192.0.2.1 (RFC5737 TEST-NET), unreachable
     * staticauth.openrelay.metered.ca -> TCP 80/443/3478 all time out
     * turn.cloudflare.com         -> DNS ok, but 3478/443 never answer a STUN request
     * eu-0/us-0.turn.peerjs.com   -> no longer resolve (PeerJS' bundled defaults, creds 'peerjs')
     * global.turn.twilio.com      -> silent, and the 'qwerty'/SKxxx demo pair is not valid
   A browser cannot tell you which relay died: it just stops gathering relay
   candidates, so peers behind symmetric NAT / CGNAT (mobile data, campus wifi)
   end up with host+srflx only and see "No route yet — a firewall may be
   blocking WebRTC" followed by "No answer from the host".

   What actually works without any infrastructure of your own:
     1. Direct host + server-reflexive candidates via plenty of redundant STUN.
     2. If ICE fails, restart ICE once per attempt (plus a fresh peer) — the
        re-gather often finds a route the first pass missed.
     3. Surface WHICH stage failed (signalling / code / ICE / host silent) so the
        player learns whether it is the network, the host, or the typed code.
   Add your own coturn/PionTURN-style credentials to RELAYS below and both sides
   will start using them automatically — nothing else needs changing. */
var RELAYS=[]; /* e.g. {urls:['turn:turn.example.org:3478'],username:'u',credential:'p'} */
function withUrls(urls,cred){var o={urls:urls};if(cred)o.username=cred.username,o.credential=cred.credential;return o;}
function iceServersFor(){
  var list=[
    withUrls(['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302','stun:stun2.l.google.com:19302',
              'stun:stun3.l.google.com:19302','stun:stun4.l.google.com:19302']),
    withUrls(['stun:stun.services.mozilla.com:3478','stun:global.stun.twilio.com:3478']),
    withUrls(['stun:stun.cloudflare.com:3478','stun:stun.voipbuster.com','stun:stun.stunprotocol.org:3478'])
  ];
  RELAYS.forEach(function(r){list.push(r);});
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
export function netEvent(k,data){var d=Object.assign({t:'ev',k:k},data||{});netBroadcast(d);handleEvent(d);}
export function netShutdown(){
  try{NET.conns.forEach(function(c){c.close();});}catch(e){}
  try{if(NET.hostConn)NET.hostConn.close();}catch(e){}
  try{if(NET.peer)NET.peer.destroy();}catch(e){}
  NET.conns.clear();NET.hostConn=null;NET.peer=null;NET.role='off';NET.welcomed=false;NET.code='';NET.diag='';
  updateNetChip();
}
export function updateNetChip(){
  var c=$('netChip');
  if(NET.role==='host')c.innerHTML=NET.code?('hosting · <b>'+NET.code+'</b> · '+NET.conns.size+' guest'+(NET.conns.size===1?'':'s')):'solo · offline';
  else if(NET.role==='guest')c.innerHTML=NET.welcomed?('connected · <b>'+NET.code+'</b>'):(NET.diag?'connecting · '+NET.diag:'connecting…');
  else c.textContent='offline';
}
export function rosterRows(){return Array.from(players.values()).map(function(p){
  return {id:p.id,n:p.name,c:p.col,bot:p.bot,host:p.host,ready:p.ready,score:p.score,spec:p.spec};});}
export function settingsObj(){return {diff:S.diff,rounds:S.rounds,bots:S.bots,order:S.order,tempo:S.tempo};}
export function currentRoundState(){
  return {mode:G.mode,idx:G.ridx,order:G.order,tiles:G.tiles.map(function(v){return v?1:0;}),ph:G.ph,holder:G.holder,
    prevHolder:G.prevHolder,passCd:G.passCd,backT:G.backT,fuse:G.fuse,lavaH:G.lavaH,
    timer:G.timer,td:G.td,tt:G.tt,alive:aliveList().map(function(p){return p.id;}),
    fin:partList().filter(function(p){return p.finished;}).map(function(p){return p.id;}),
    sudden:G.sudden,
    spawns:partList().map(function(p){return [p.id,[p.x,p.y,p.z]];})};
}
export function broadcastRoster(){netBroadcast({t:'ev',k:'roster',roster:rosterRows()});refreshLobby();}
export function broadcastSettings(){netBroadcast({t:'ev',k:'set',settings:settingsObj()});refreshLobby();}
export function mergeRoster(rows){
  var seen=new Set();
  rows.forEach(function(r){
    seen.add(r.id);
    var p=players.get(r.id);
    if(!p){p=mkPlayer(r.id,r.n,r.c,r.bot,r.host);players.set(p.id,p);if(G.phase!=='lobby')buildAvatar(p);}
    if(p.name!==r.n){p.name=r.n;refreshName(p);}
    p.col=r.c;p.ready=r.ready;p.spec=r.spec;p.score=r.score;p.host=r.host;p.bot=r.bot;
  });
  Array.from(players.keys()).forEach(function(id){
    if(!seen.has(id)){destroyAvatar(players.get(id));players.delete(id);}
  });
}
export function hostParty(solo){
  netShutdown();destroyAllAvatars();players.clear();
  setME('H');
  var p=mkPlayer('H',S.name,S.col,false,true);p.ready=true;players.set('H',p);
  G.solo=solo;S.bots=solo?5:3;NET.role='host';
  if(!solo){
    if(window.__noPeer||typeof Peer==='undefined'){toast('PeerJS unavailable — playing offline',PAL.amber);G.solo=true;}
    else{NET.retry=0;NET.code=makeCode();createHostPeer(NET.code);}
  }
  syncBots();
  G.phase='lobby';G.mode='tag';G.holder=null;
  buildArena('tag');lobbyAvatars();showScreen('lobby');refreshLobby();updateNetChip();
  toast(G.solo?'Solo practice — bots ready!':'Party hosted! Share the code.',PAL.acid);
}
function createHostPeer(code){
  var peer=new Peer(hostId(code),{debug:0,config:rtcConfig()});NET.peer=peer;
  peer.on('open',function(){updateNetChip();refreshLobby();});
  peer.on('disconnected',function(){if(NET.peer===peer&&!peer.destroyed){try{peer.reconnect();}catch(e){}}});
  peer.on('connection',function(conn){
    conn.on('open',function(){
      var id='C'+(NET.conns.size+1)+'_'+((Math.random()*90+10)|0);
      NET.conns.set(id,conn);conn._pid=id;
      var md=conn.metadata||{},name=String(md.name||'Player').slice(0,14);
      if(Array.from(players.values()).some(function(p){return p.name===name;}))name+=((Math.random()*9)|0);
      var p=mkPlayer(id,name,md.col||PCOLS[players.size%PCOLS.length]);
      p.spec=['countdown','play'].indexOf(G.phase)>=0;p.last=now();players.set(id,p);
      var wel={t:'welcome',id:id,roster:rosterRows(),phase:G.phase,settings:settingsObj()};
      if(p.spec)wel.round=currentRoundState();
      netSend(conn,wel);
      A.sfx('join');toast(name+' joined the party!',PAL.acid);broadcastRoster();
      if(G.phase==='lobby')lobbyAvatars();else buildAvatar(p);
      updateNetChip();
    });
    conn.on('data',function(d){hostData(conn,d);});
    conn.on('close',function(){removeGuest(conn);});
    conn.on('error',function(){removeGuest(conn);});
  });
  peer.on('error',function(err){
    var t=err&&err.type;
    if(t==='unavailable-id'&&NET.retry<2){NET.retry++;try{peer.destroy();}catch(e){}NET.code=makeCode();createHostPeer(NET.code);}
    else if(t==='unavailable-id'){toast('Could not reserve a party code — offline mode',PAL.amber);NET.code='';G.solo=true;updateNetChip();refreshLobby();}
    else if(t==='network'||t==='server-error'||t==='socket-error'){
      toast('Signalling unreachable — offline mode',PAL.amber);NET.code='';G.solo=true;updateNetChip();refreshLobby();
    }
  });
}
export function removeGuest(conn){
  var id=conn._pid;if(!id)return;
  NET.conns.delete(id);
  var p=players.get(id);
  if(p){toast(p.name+' left',PAL.dim);destroyAvatar(p);players.delete(id);}
  if(G.holder===id){G.holder=null;G.reholder=.6;}
  if(G.spectateId===id)G.spectateId=null;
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
  guestAttempt(code);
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
/* One WebRTC attempt: fresh peer, live ICE diagnostics, one ICE restart before falling back. */
function guestAttempt(code){
  var peer=new Peer({debug:0,config:rtcConfig()});NET.peer=peer;
  var gaveUp=false,restarted=false,watchdog=null,signalled=false,opened=false;
  function clearWatch(){if(watchdog){clearTimeout(watchdog);watchdog=null;}}
  function retry(reason){
    if(gaveUp||NET.welcomed||NET.role!=='guest')return;gaveUp=true;clearWatch();
    try{peer.destroy();}catch(e){}
    if(NET.hostConn){try{NET.hostConn.close();}catch(e){}NET.hostConn=null;}
    if(NET.jretry++<2){
      setDiag('retry '+NET.jretry+'/2');
      joinStatus((reason||'Route failed')+' Trying again from scratch ('+NET.jretry+'/2)…');
      G.lastHost=now(); /* reset the give-up timer in loop.js */
      setTimeout(function(){if(NET.role==='guest'&&!NET.welcomed)guestAttempt(code);},1200);
    }else{
      setDiag('failed');
      joinStatus((reason||'Connection failed')+' Ask the host to re-check the code (codes expire when their page reloads), keep both tabs open, and try a mobile hotspot — campus/carrier NAT blocks peer-to-peer. Solo Practice always works.',true);
    }
  }
  peer.on('disconnected',function(){if(NET.peer===peer&&!peer.destroyed&&!NET.welcomed){try{peer.reconnect();}catch(e){}}});
  peer.on('open',function(){
    if(gaveUp)return;
    signalled=true;setDiag('route…');
    var conn=peer.connect(hostId(code),{reliable:true,serialization:'json',metadata:{name:S.name,col:S.col}});
    NET.hostConn=conn;
    var pc=conn.peerConnection;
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
             re-gather candidates once before throwing the attempt away. */
          if(!restarted&&typeof pc.restartIce==='function'){
            restarted=true;try{pc.restartIce();joinStatus('First route failed — re-checking for a working path…');return;}catch(e){}
          }
          retry('No route to '+code+' was found ('+(cs||'no relay available')+').');
        }
      });
    }
    conn.on('open',function(){
      if(gaveUp)return;
      opened=true;clearWatch();setDiag('linked');
      joinStatus('Connected to the host — waiting for the lobby…');
      netSend(conn,{t:'hello',n:S.name,c:S.col});
    });
    conn.on('data',guestData);
    conn.on('close',function(){
      if(opened&&!NET.welcomed)retry('The host tab closed before it answered. Ask them to reload and host again.');
      else if(!NET.welcomed)retry('The host did not answer.');
      else if(G.screen!=='menu'){toast('Host closed the party',PAL.red);leaveToMenu();}
    });
    conn.on('error',function(){retry('Connection error');});
    /* ICE can stall silently behind symmetric NATs — restart, then move on instead of hanging. */
    watchdog=setTimeout(function(){
      if(gaveUp||NET.welcomed)return;
      if(!restarted&&pc&&typeof pc.restartIce==='function'){restarted=true;try{pc.restartIce();}catch(e){}
        joinStatus('Slow route — restarting discovery ('+(candidateSummary(pc)||'gathering')+')…');
        watchdog=setTimeout(function(){retry('Still no route after 24s.');},9000);return;}
      retry('Still no route after 18s.');
    },18000);
  });
  peer.on('error',function(err){
    var t=err&&err.type;
    NET.lastError=t||String(err&&err.message||err);
    if(t==='peer-unavailable'){
      setDiag('code not found');
      joinStatus('No live party with code '+code+'. The host must have HOST A PARTY open in another tab/app right now — codes expire as soon as their page closes or reloads. Double-check the letters with them.',true);
      try{peer.destroy();}catch(e){}
    }
    else if(t==='network'||t==='server-error'||t==='socket-error'){
      retry(signalled?'Could not reach the matchmaking server.':'Signalling server unreachable — check your internet connection.');
    }
    else if(t==='browser-incompatible'){
      setDiag('unsupported browser');
      joinStatus('This browser cannot do WebRTC data channels. Use Chrome, Edge, Firefox or Safari — or play Solo Practice.',true);
    }
    else if(t==='webrtc'){
      retry('WebRTC refused the connection ('+(candidateSummary(pcSafe())||'no relay')+')');
    }
    else{
      setDiag('error '+(t||'unknown'));
      joinStatus('Network error ('+(t||'unknown')+'). Solo Practice always works offline.',true);
    }
  });
  function pcSafe(){return NET.hostConn?NET.hostConn.peerConnection:null;}
}
export function joinStatus(msg,err){var e=$('joinStatus');e.textContent=msg;e.className='notice'+(err?' err':'');}
function hostData(conn,d){
  var id=conn._pid,p=players.get(id);if(!p||!d)return;
  p.last=now();
  if(d.t==='ps'){
    p.x=d.p[0];p.y=d.p[1];p.z=d.p[2];p.tx=p.x;p.ty=p.y;p.tz=p.z;
    p.speed=d.s||0;p.yaw=p.tyaw=d.y||0;p.grounded=!!d.g;
    var yr=p.yaw*Math.PI/180;p.vx=Math.sin(yr)*p.speed;p.vz=Math.cos(yr)*p.speed;
    if(p.y<-14&&p.alive&&G.phase==='play')eliminate(p,'fell');
  }else if(d.t==='ev'){
    if(d.k==='chat'){var m=String(d.m||'').slice(0,90);if(m){netBroadcast({t:'ev',k:'chat',n:p.name,m:m});handleEvent({k:'chat',n:p.name,m:m});}}
    else if(d.k==='ready'){p.ready=!!d.v;broadcastRoster();}
    else if(d.k==='setname'){p.name=String(d.n||p.name).slice(0,14)||p.name;refreshName(p);broadcastRoster();if(G.phase==='lobby')lobbyAvatars();}
    else if(d.k==='setcolor'){p.col=d.c||p.col;refreshName(p);broadcastRoster();if(G.phase==='lobby')lobbyAvatars();}
  }else if(d.t==='bye')removeGuest(conn);
}
function guestData(d){
  if(!d)return;
  G.lastHost=now();
  if(d.t==='welcome'){
    NET.welcomed=true;setME(d.id);mergeRoster(d.roster);Object.assign(S,d.settings);
    if(['countdown','play'].indexOf(d.phase)>=0&&d.round){
      var r=d.round;resetRound(r.mode);G.ridx=r.idx;G.order=r.order;
      G.tiles=r.tiles.map(function(v){return !!v;});G.ph=r.ph;G.sudden=!!r.sudden;G.holder=r.holder;
      G.prevHolder=r.prevHolder||null;G.passCd=r.passCd||0;G.backT=r.backT||0;
      G.fuse=r.fuse!=null?r.fuse:G.tt;G.lavaH=G.lavaTarget=(r.lavaH!=null?r.lavaH:LAVA_START);
      G.timer=r.timer;G.td=r.td;G.tt=r.tt;
      buildArena(r.mode);
      G.tiles.forEach(function(v,k){if(!v)setTileVisual(k,false,0);});
      statuePhase(G.ph);updatePadColors();
      var sp=new Map(r.spawns);
      players.forEach(function(p){
        var s=sp.get(p.id)||[0,3,0];setPos(p,s[0],s[1],s[2]);
        p.alive=r.alive.indexOf(p.id)>=0;p.finished=r.fin.indexOf(p.id)>=0;buildAvatar(p);
      });
      var m=me();if(m){m.spec=true;m.alive=false;}
      G.phase='play';G.spectateId=null;showScreen('hud');announce('SPECTATING · you play next round',PAL.cyan);
    }else{
      G.phase='lobby';G.mode='tag';buildArena('tag');lobbyAvatars();showScreen('lobby');
      toast('Connected!',PAL.acid);A.sfx('join');
    }
    refreshLobby();updateNetChip();
  }else if(d.t==='ev')handleEvent(d);
  else if(d.t==='snap'){
    d.ps.forEach(function(row){
      var id=row[0];if(id===ME)return;
      var p=players.get(id);if(!p)return;
      p.tx=row[1];p.ty=row[2];p.tz=row[3];p.tyaw=row[4];
      var fl=row[5];p.alive=!!(fl&1);p.finished=!!(fl&2);p.speed=fl>>3;
    });
    G.timer=d.tm;
    if(d.st){
      if(d.st.ph!==undefined&&d.st.ph!==G.ph){G.ph=d.st.ph;statuePhase(G.ph);}
      if(d.st.h!==undefined)G.holder=d.st.h;
      if(d.st.et!==undefined)G.fuse=d.st.et;
      if(d.st.pc!==undefined)G.passCd=d.st.pc;
      if(d.st.bt!==undefined)G.backT=d.st.bt;
      if(d.st.ph2!==undefined)G.prevHolder=d.st.ph2;
      if(d.st.sd!==undefined)G.sudden=d.st.sd;
      if(d.st.lh!==undefined)G.lavaTarget=d.st.lh;
    }
  }
}
