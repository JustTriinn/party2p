/* party2p — relay.js
   Broker-backed fallback transport for the case WebRTC cannot solve on its own:
   two peers whose ICE handshake fails because they sit behind carrier-grade /
   symmetric NAT and no TURN relay is reachable (measured Dec 2026: every free
   public TURN endpoint this game used is offline — openrelay.metered.ca is
   sinkholed to 192.0.2.1, staticauth.openrelay.metered.ca answers nothing on
   UDP 3478/443; since then the game has a TURN server of its own, see net.js,
   which can be out of reach too). Both peers DO still have outbound HTTPS, so this module mirrors the
   exact same JSON messages over MQTT 3.1.1 inside a browser WebSocket.

   Deliberately dependency-free (no build step here, modules load raw).

   Trust model, stated plainly: messages on the relay path are NOT end-to-end
   encrypted the way a DTLS data channel is. They are confined to per-party
   topics whose names are salted with a hash of the joining peer's random
   PeerJS id, so a stranger cannot guess the topic from the 5-letter code
   alone — that keeps out casual eavesdropping and griefing, but the broker
   operator can still see the traffic. It carries names, colors and game state
   only, never credentials. WebRTC stays the preferred route whenever it works.
*/

/* Verified reachable from a plain internet host on 2026-12-27 with an
   anonymous CONNECT + SUBSCRIBE + PUBLISH round trip (all TLS, wss://): */
var BROKERS=[
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt'
];
var RELAY_HZ=8;       /* coalesced position/snapshot rate; direct links use 20/15 */
var KEEPALIVE=30;     /* advertised to the broker */
var PING_MS=20000;    /* actually sent a little earlier than the advertised limit */
var TE=(typeof TextEncoder==='function')?new TextEncoder():null;
var TD=(typeof TextDecoder==='function')?new TextDecoder():null;

function u8(s){return TE?Array.prototype.slice.call(TE.encode(s)):utf8Fallback(s);}
function utf8Fallback(s){
  var out=[],c;
  for(var i=0;i<s.length;i++){c=s.charCodeAt(i);
    if(c<128)out.push(c);
    else if(c<2048){out.push(192|(c>>6),128|(c&63));}
    else{out.push(224|(c>>12),128|((c>>6)&63),128|(c&63));}}
  return out;
}
function rem(n){var a=[];do{var d=n&127;n=Math.floor(n/128);if(n)d|=128;a.push(d);}while(n>0);return a;}
function pkt(type,flags,body){return Uint8Array.from([((type<<4)|(flags&15))].concat(rem(body.length),body));}
function sf(arr,s){var b=u8(s);return arr.concat([(b.length>>8)&255,b.length&255],b);}
function connectPkt(cid){
  var body=sf([],'MQTT').concat([0x04,0x02,(KEEPALIVE>>8)&255,KEEPALIVE&255]);
  return pkt(1,0,sf(body,cid));
}
function subscribePkt(pid,topic){
  return pkt(8,2,[((pid>>8)&255),pid&255].concat(sf([],topic),[0]));
}
function publishPkt(topic,str,retain){
  var b=u8(str);return pkt(3,retain?1:0,sf([],topic).concat(b));
}
/* FNV-1a — not secret, just enough to make a topic unguessable from the code. */
function h36(s){
  var h=0x811c9dc5>>>0;s=String(s||'');
  for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}
  return h.toString(36);
}
function relayBase(code,seed){return 'party2p/r1/'+String(code||'').toUpperCase()+'-'+h36(seed).slice(0,7);}
function tC2S(base,short){return base+'/u/'+short+'/c2s';}
function tS2C(base,short){return base+'/u/'+short+'/s2c';}

/* ---- one MQTT session per party (shared by every participant in it) -------- */
function mkSession(base){
  var S={base:base,sock:null,bi:0,state:'idle',dead:false,subs:{},pending:{},pid:0,
         timers:{},out:{},flushT:0,listeners:[]};
  function ws(){return (typeof WebSocket==='function')?WebSocket:null;}
  function emit(){
    var a=Array.prototype.slice.call(arguments);
    /* Snapshot: a handler may attach a new listener (the host creates a conn on
       the first hello), and that newcomer must not see the message in flight. */
    S.listeners.slice().forEach(function(f){
      try{f.apply(null,a);}
      catch(e){console.warn('[party2p] relay listener error (message may be dropped):',e&&e.message);}
    });
  }
  function feed(bytes){
    var prev=S.acc||new Uint8Array(0);
    var buf=new Uint8Array(prev.length+bytes.length);
    buf.set(prev,0);buf.set(bytes,prev.length);
    var i=0;
    for(;;){
      if(buf.length-i<2)break;
      var mult=1,ln=0,j=i+1,b;
      do{
        if(j>=buf.length){S.acc=buf.subarray(i);return;}
        b=buf[j];j++;ln+=(b&127)*mult;mult*=128;
      }while(b&128);
      if(buf.length-j<ln){S.acc=buf.subarray(i);return;}
      var type=buf[i]>>4, body=buf.subarray(j,j+ln);
      i=j+ln;
      try{handle(type,body);}catch(e){console.warn('[party2p] relay packet',e&&e.message);}
    }
    S.acc=buf.subarray(i);
  }
  function handle(type,body){
    if(type===2){                        /* CONNACK */
      var rc=body.length>1?body[1]:1;
      if(rc!==0){S.state='rejected';emit('connack',rc);return;}
      S.state='online';
      Object.keys(S.subs).forEach(function(t){S.pid++;S.pending[S.pid]=1;S.sock.send(subscribePkt(S.pid,t));});
      S.timers.ping=setInterval(function(){try{S.sock.send(pkt(12,0,[]));}catch(e){}},PING_MS);
      emit('online');
    }else if(type===3){                  /* PUBLISH (QoS 0) */
      var tl=(body[0]<<8)|body[1], topic=TD?TD.decode(body.subarray(2,2+tl)):String(body.subarray(2,2+tl));
      var payload=TD?TD.decode(body.subarray(2+tl)):'';
      emit('msg',topic,payload);
    }
  }
  function open(){
    var W=ws();
    if(!W){S.state='nowebsocket';return;}
    if(S.dead)return;
    clearTimeout(S.timers.c);clearInterval(S.timers.ping);clearTimeout(S.timers.r);
    /* Retire any previous socket first: two live sockets on one session would
       double every subscription and duplicate all traffic. */
    var old=S.sock;S.sock=null;
    if(old){old.onclose=null;old.onmessage=null;old.onerror=null;try{old.close();}catch(e){}}
    var url=BROKERS[S.bi%BROKERS.length];
    S.state='connecting';
    var sock;
    try{sock=new WebSocket(url,['mqtt']);}catch(e){S.state='error';schedule();return;}
    if(sock.binaryType!==undefined)sock.binaryType='arraybuffer';
    S.sock=sock;S.acc=new Uint8Array(0);
    var cid='party2p'+h36(base)+Math.random().toString(36).slice(2,7);
    sock.onopen=function(){try{sock.send(connectPkt(cid));}catch(e){}};
    sock.onmessage=function(ev){
      var d=ev.data;
      if(S.sock!==sock)return;
      if(d instanceof ArrayBuffer)feed(new Uint8Array(d));
      else if(typeof d==='string')feed(Uint8Array.from(u8(d)));
    };
    sock.onclose=function(){if(S.sock===sock)schedule();};
    sock.onerror=function(){try{sock.close();}catch(e){}};
    /* Treat a broker that never answers as down and move on to the next. */
    S.timers.c=setTimeout(function(){if(S.sock===sock&&S.state!=='online'){try{sock.close();}catch(e){}}},7000);
  }
  function schedule(){
    if(S.dead)return;
    clearInterval(S.timers.ping);
    if(S.state!=='online'&&S.state!=='down')S.state='down';
    S.bi++;
    clearTimeout(S.timers.r);
    S.timers.r=setTimeout(open,Math.min(10000,1200+S.bi*900));
    emit('offline');
  }
  S.on=function(f){
    S.listeners.push(f);
    return function(){var i=S.listeners.indexOf(f);if(i>=0)S.listeners.splice(i,1);};
  };
  S.sub=function(topic){
    if(!S.subs[topic]){
      S.subs[topic]=1;
      if(S.state==='online'){S.pid++;S.pending[S.pid]=1;try{S.sock.send(subscribePkt(S.pid,topic));}catch(e){}}
    }
  };
  /* Immediate for control messages; position/stream chatter is coalesced so a
     shared public broker sees 8 msg/s per player instead of 20. */
  S.pub=function(topic,obj,retain){
    if(obj&&(obj.t==='ps'||obj.t==='snap')){S.pending_out=S.pending_out||{};S.pending_out[topic]=S.pending_out[topic]||{};S.pending_out[topic][obj.t]=obj;startFlush();return;}
    if(obj&&obj.t==='bye'){delete (S.pending_out||{})[topic];}
    return send(topic,obj,retain);
  };
  /* obj===null publishes an empty payload, which with retain=true is how MQTT
     deletes a retained entry (used to delist a party). */
  function send(topic,obj,retain){
    if(S.state!=='online'||!S.sock)return false;
    try{S.sock.send(publishPkt(topic,obj==null?'':JSON.stringify(obj),retain));return true;}catch(e){return false;}
  }
  function startFlush(){
    if(S.flushT||S.dead)return;
    S.flushT=setInterval(function(){
      var po=S.pending_out;
      if(!po){clearInterval(S.flushT);S.flushT=0;return;}
      Object.keys(po).forEach(function(t){
        Object.keys(po[t]).forEach(function(k){
          var o=po[t][k];delete po[t][k];send(t,o);
        });
      });
    },Math.round(1000/RELAY_HZ));
  }
  S.stop=function(){
    S.dead=true;S.subs={};
    clearInterval(S.timers.ping);clearTimeout(S.timers.c);clearTimeout(S.timers.r);clearInterval(S.flushT);S.flushT=0;
    try{if(S.sock&&S.sock.readyState<=1)S.sock.send(pkt(14,0,[]));}catch(e){}
    try{if(S.sock)S.sock.close();}catch(e){}
    S.sock=null;S.state='closed';
  };
  open();
  return S;
}

var SESS={};
function session(base){
  if(!SESS[base]){SESS[base]=mkSession(base);}
  return SESS[base];
}
function dropSession(base){
  var s=SESS[base];if(!s)return;
  try{s.stop();}catch(e){}
  delete SESS[base];
}

/* ---- DataConnection-shaped wrapper so net.js barely changes ---------------- */
function RelayConn(sess,out,inTopic,pid,first,skipSub){
  this.sess=sess;this.out=out;this.in=inTopic;this.open=true;this._pid=pid||null;
  this.metadata=null;this.peer='relay';this.h={data:[],close:[],open:[],error:[]};
  var self=this;
  this._dispatch=function(obj){
    if(!self.open||!obj||typeof obj!=='object')return;
    self.h.data.slice().forEach(function(f){
      try{f(obj);}catch(e){console.warn('[party2p] relay data handler:',e&&e.message);}
    });
  };
  this._off=sess.on(function(kind,a,b){
    if(kind==='msg'&&a===self.in){
      var d;try{d=JSON.parse(b);}catch(e){return;}
      self._dispatch(d);
    }else if(kind==='offline'){self.h.error.slice().forEach(function(f){try{f();}catch(e){}});}
  });
  /* Host-side conns are covered by the wildcard subscribe; asking for the exact
     topic as well makes the broker deliver every message twice. */
  if(!skipSub)sess.sub(inTopic);
  /* The message that created this conn was emitted before it existed, so replay
     it exactly once here rather than losing the guest's opening 'hello'. */
  if(first){var o;try{o=JSON.parse(first);}catch(e){o=null;}if(o)this._dispatch(o);}
}
RelayConn.prototype.on=function(ev,cb){if(this.h[ev])this.h[ev].push(cb);};
RelayConn.prototype.send=function(o){
  if(!this.open||!o)return;
  try{this.sess.pub(this.out,o);}catch(e){}
};
RelayConn.prototype.close=function(){
  if(!this.open)return;this.open=false;
  try{this.sess.pub(this.out,{t:'bye'});}catch(e){}
  if(this._off)this._off();
  this.h.close.forEach(function(f){try{f();}catch(e){}});
};
/* Remove the per-session listener without emitting a parting 'bye'. */
RelayConn.prototype.detach=function(){if(this._off)this._off();this.open=false;};

/* Guest side: one private pair-channel, named from the guest's random PeerJS id
   so the host (which sees that id on the signalling 'connection' event) can
   derive the same topic without anything extra being exchanged. */
function relayGuestSide(base,short){
  var sess=session(base);
  return new RelayConn(sess,tC2S(base,short),tS2C(base,short),null);
}
/* Host side: watch every joining guest's channel and hand back a conn per guest. */
function relayHostSide(base,onGuest){
  var sess=session(base),conns={};
  var wild=base+'/u/+/c2s';
  sess.sub(wild);
  var off=sess.on(function(kind,topic,payload){
    if(kind!=='msg'||topic.lastIndexOf(base+'/u/',0)!==0||!/\/c2s$/.test(topic))return;
    var short=topic.slice(base.length+3,-4);   /* strip '<base>/u/' and '/c2s' */
    if(!short)return;
    var c=conns[short];
    if(!c){
      if(Object.keys(conns).length>3)return;   /* a guest uses one */
      var obj=null;try{obj=JSON.parse(payload);}catch(e){}
      c=new RelayConn(sess,tS2C(base,short),tC2S(base,short),null,payload,1);
      conns[short]=c;
      /* The message that created this conn was emitted before its own handlers
         existed, so hand it to the caller to avoid losing the opening 'hello'. */
      if(onGuest)onGuest(short,c,obj);
      return;
    }
    /* Already known: the conn's own listener handles it, nothing to replay. */
  });
  return {base:base,sess:sess,conns:conns,shorts:function(){return Object.keys(conns);},close:function(){
    off();
    Object.keys(conns).forEach(function(k){try{conns[k].detach();}catch(e){}});
    conns={};
  }};
}

export {session,dropSession,RelayConn,relayBase,relayGuestSide,relayHostSide,tC2S,tS2C,h36,BROKERS,RELAY_HZ};
