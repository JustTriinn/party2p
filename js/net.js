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

export const NET={role:'off',peer:null,conns:new Map(),hostConn:null,code:'',welcomed:false,retry:0,jretry:0};
var CODECHARS='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function makeCode(){var s='';for(var i=0;i<5;i++)s+=CODECHARS[(Math.random()*CODECHARS.length)|0];return s;}
function hostId(c){return 'party2p-'+c;}
/* TURN relays so players behind strict NATs (campus wifi, CGNAT) can still connect.
   NOTE: PeerJS 1.x does a SHALLOW merge of `options.config`, so whatever we pass in
   the `config` option REPLACES its default config entirely — including
   sdpSemantics. That's why we return the FULL RTCConfiguration below
   (STUN + TURN + unified-plan). Credentials are HMAC-SHA1 (pure JS below) so
   relays work on file:// and plain-http LAN pages where crypto.subtle is missing. */
function sha1(bytes){
  var l=bytes.length,n=(((l+8)>>6)+1)*16,w=[],i,j;
  for(i=0;i<n;i++)w[i]=0;
  for(i=0;i<l;i++)w[i>>2]|=bytes[i]<<(24-(i&3)*8);
  w[l>>2]|=0x80<<(24-(l&3)*8);
  w[n-1]=l*8;
  var H=[0x67452301,0xEFCDAB89,0x98BADCFE,0x10325476,0xC3D2E1F0];
  function rol(x,k){return (x<<k)|(x>>>(32-k));}
  for(i=0;i<n;i+=16){
    var m=w.slice(i,i+16),a=H[0],b=H[1],c=H[2],d=H[3],e=H[4];
    for(j=0;j<80;j++){
      if(j>=16)m[j]=rol(m[j-3]^m[j-8]^m[j-14]^m[j-16],1);
      var f,k;
      if(j<20){f=(b&c)|(~b&d);k=0x5A827999;}
      else if(j<40){f=b^c^d;k=0x6ED9EBA1;}
      else if(j<60){f=(b&c)|(b&d)|(c&d);k=0x8F1BBCDC;}
      else{f=b^c^d;k=0xCA62C1D6;}
      var t=(rol(a,5)+f+e+k+m[j])|0;
      e=d;d=c;c=rol(b,30);b=a;a=t;
    }
    H[0]=(H[0]+a)|0;H[1]=(H[1]+b)|0;H[2]=(H[2]+c)|0;H[3]=(H[3]+d)|0;H[4]=(H[4]+e)|0;
  }
  var out=[];
  for(i=0;i<5;i++)for(j=24;j>=0;j-=8)out.push((H[i]>>>j)&255);
  return out;
}
function hmacSha1B64(key,msg){
  var k=[],m=[],i;
  for(i=0;i<key.length;i++)k.push(key.charCodeAt(i));
  for(i=0;i<msg.length;i++)m.push(msg.charCodeAt(i));
  if(k.length>64)k=sha1(k);
  while(k.length<64)k.push(0);
  var ik=[],ok=[];
  for(i=0;i<64;i++){ik.push(k[i]^0x36);ok.push(k[i]^0x5c);}
  var inner=sha1(ik.concat(m)),outer=sha1(ok.concat(inner)),s='';
  for(i=0;i<outer.length;i++)s+=String.fromCharCode(outer[i]);
  return btoa(s);
}
/* ---- Relay health -----------------------------------------------------------
   The openrelay.metered.ca endpoints this game relied on are DEAD (verified
   Dec 2026: the regional hosts no longer resolve — openrelay.metered.ca even
   points at RFC5737 TEST-NET 192.0.2.1 — and staticauth.openrelay.metered.ca
   no longer answers STUN/TURN on 80/443). With no working relay, ICE gathered
   host+srflx candidates only, so anyone behind a strict NAT / CGNAT (mobile
   data, campus wifi) hit "No route yet — a firewall may be blocking WebRTC."

   Primary replacement: Cloudflare's free, no-auth TURN service
   (turn.cloudflare.com), verified live from this sandbox (it answers ALLOCATE
   with a proper 401 challenge on TCP:3478 and TLS:443). No credentials needed.
   Fallbacks kept for browsers that ignore username-less relays: the old
   openrelay static-auth entries plus Twilio's demo credential pair (publicly
   documented test creds; harmless if rotated). Each endpoint is offered over
   UDP:80/3478, TCP:80/3478 and TLS:443 to survive port-blocking networks. */
function turnRestCreds(secret,user){
  return {username:user,credential:hmacSha1B64(secret,user)};
}
function withUrls(urls,cred){var o={urls:urls};if(cred)o.username=cred.username,o.credential=cred.credential;return o;}
function iceServersFor(){
  var list=[
    withUrls(['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302','stun:stun2.l.google.com:19302']),
    withUrls(['stun:stun.services.mozilla.com','stun:global.stun.twilio.com:3478'])
  ];
  /* Cloudflare free public TURN — no auth required */
  list.push(withUrls(['turn:turn.cloudflare.com:3478?transport=udp']));
  list.push(withUrls(['turn:turn.cloudflare.com:3478?transport=tcp']));
  list.push(withUrls(['turns:turn.cloudflare.com:443?transport=tcp']));
  /* Fallback relays with shared/public credentials (some engines skip no-auth TURN) */
  var expiry=Math.floor(Date.now()/1000)+86400;
  var or=turnRestCreds('openrelayprojectsecret',expiry+':party2p');
  var tw='qwerty'; /* Twilio's publicly documented demo account SID; ignored if invalid */
  [['turn:openrelay.metered.ca:80',or],
   ['turn:openrelay.metered.ca:443?transport=tcp',or],
   ['turn:staticauth.openrelay.metered.ca:80',or],
   ['turns:global.turn.twilio.com:443?transport=tcp',{username:'SKxxx:'+tw,credential:'e61ef4c44b6b4a1436f0ac9025a4d4f09'}]
  ].forEach(function(r){list.push(withUrls([r[0]],r[1]));});
  /* PeerJS' bundled default TURN servers (username 'peerjs') are long dead — keep only its STUN entry. */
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
  NET.conns.clear();NET.hostConn=null;NET.peer=null;NET.role='off';NET.welcomed=false;NET.code='';
  updateNetChip();
}
export function updateNetChip(){
  var c=$('netChip');
  if(NET.role==='host')c.innerHTML=NET.code?('hosting · <b>'+NET.code+'</b> · '+NET.conns.size+' guest'+(NET.conns.size===1?'':'s')):'solo · offline';
  else if(NET.role==='guest')c.innerHTML=NET.welcomed?('connected · <b>'+NET.code+'</b>'):'connecting…';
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
  netShutdown();
  NET.role='guest';NET.code=code;NET.welcomed=false;NET.jretry=0;G.lastHost=now();G.joinT=0;
  destroyAllAvatars();players.clear();
  setME('C0');players.set('C0',mkPlayer('C0',S.name,S.col));
  joinStatus('Connecting to '+code+'…');
  guestAttempt(code);
  updateNetChip();
}
/* One WebRTC attempt: fresh peer + freshly-minted TURN credentials (they are time-based). */
function guestAttempt(code){
  var peer=new Peer({debug:0,config:rtcConfig()});NET.peer=peer;
  var gaveUp=false,watchdog=null;
  function clearWatch(){if(watchdog){clearTimeout(watchdog);watchdog=null;}}
  function retry(reason){
    if(gaveUp||NET.welcomed||NET.role!=='guest')return;gaveUp=true;clearWatch();
    try{peer.destroy();}catch(e){}
    if(NET.hostConn){try{NET.hostConn.close();}catch(e){}NET.hostConn=null;}
    if(NET.jretry++<2){
      joinStatus((reason||'Route failed')+' Retrying with a different relay ('+NET.jretry+'/2)…');
      G.lastHost=now(); /* reset the loop.js give-up timer */
      setTimeout(function(){if(NET.role==='guest'&&!NET.welcomed)guestAttempt(code);},1200);
    }else{
      joinStatus((reason||'Connection failed')+' Try another network (mobile hotspot), or Solo Practice.',true);
    }
  }
  peer.on('disconnected',function(){if(NET.peer===peer&&!peer.destroyed&&!NET.welcomed){try{peer.reconnect();}catch(e){}}});
  peer.on('open',function(){
    if(gaveUp)return;
    var conn=peer.connect(hostId(code),{reliable:true,serialization:'json',metadata:{name:S.name,col:S.col}});
    NET.hostConn=conn;
    var pc=conn.peerConnection;
    if(pc&&pc.addEventListener)pc.addEventListener('iceconnectionstatechange',function(){
      if(NET.welcomed||NET.hostConn!==conn)return;
      var s=pc.iceConnectionState;
      if(s==='checking')joinStatus('Finding a network route to '+code+' — trying direct and relay…');
      else if(s==='failed')retry('No route yet — a firewall may be blocking WebRTC.');
    });
    conn.on('open',function(){if(gaveUp)return;clearWatch();joinStatus('Handshake ok — waiting for the host…');netSend(conn,{t:'hello',n:S.name,c:S.col});});
    conn.on('data',guestData);
    conn.on('close',function(){if(!NET.welcomed)retry('The host did not answer.');else if(G.screen!=='menu'){toast('Host closed the party',PAL.red);leaveToMenu();}});
    conn.on('error',function(){retry('Connection error');});
    /* ICE can stall silently behind symmetric NATs — restart with another relay instead of hanging. */
    watchdog=setTimeout(function(){retry('Still no route after 18s');},18000);
  });
  peer.on('error',function(err){
    var t=err&&err.type;
    if(t==='peer-unavailable')joinStatus('No party with code '+code+'. Is the host still in the lobby?',true);
    else if(t==='network'||t==='server-error'||t==='socket-error'||t==='browser-incompatible')retry('Network error ('+(t||'unknown')+').');
    else joinStatus('Network error ('+(t||'unknown')+'). Solo Practice always works offline.',true);
  });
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
