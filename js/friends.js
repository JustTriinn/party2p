/* party2p — friends.js
   FRIENDS in the main menu: who of your friends is online, JOIN their party or INVITE them to yours.

   There are no accounts. A random key that only this browser has says who you are, to a small program
   on the web server (C:\Servers\web\friends there), and nobody else ever gets it. To be found you have
   a friend code, made by the server; it only says where a request goes, and nothing happens until the
   other one accepts. People in your party can ask you without the code: your game shows them a tag
   (p.f in the roster) that is another one every day.

   Every few seconds the game says "I am here, in this party" and gets the whole list back, so there is
   nothing to keep in step. The code of a party is only told to friends, and only when the party is
   PUBLIC; for one that is CODE ONLY they need an invite. The rest of the game never waits for any of
   this: without an answer only this page says so. */
import {MAXP,NETV,PAL} from './constants.js';
import {S,G,ME,me,players,realPlayers} from './state.js';
import {$,el,setText} from './utils.js';
import {A} from './audio.js';
import {NET,netSend,hostParty,broadcastRoster} from './net.js';
import {cleanName} from './clean.js';
import {goodTag} from './guard.js';
import {copyText} from './invite.js';
import {askCount} from './count.js';
import {toast,leaveToMenu} from './ui.js';

/* the full address, as the game also runs on other sites. A test server never reaches the real one */
const HOST=location.hostname,TEST=/^(localhost|127\.0\.0\.1)$/.test(HOST);
const URL_=(TEST?'http://'+HOST+':9102':'https://party2p.hypax.net')+'/api/friends/sync';
/* ms between two calls: this page open, the menu with friends, the menu without, in a party */
const PAGE=5000,MENU=10000,QUIET=30000,PARTY=30000;
const AWAY=60000;       /* a tab hidden this long without a party counts as offline */
const AGAIN=20000;      /* before a friend can be invited once more; the server has the same */
const MET=12,DAY=864e5; /* people you played with: how many, and how long */

/* ---- what this browser keeps ---- */
const KEY='party2p.friendkey',METKEY='party2p.met';
var mine='',met=null;
function saved(){try{return localStorage.getItem(KEY)||mine;}catch(e){return mine;}}
function myKey(){
  mine=saved();
  if(!/^[0-9a-f]{32}$/.test(mine)){
    mine=Array.from(crypto.getRandomValues(new Uint8Array(16)),function(b){return b.toString(16).padStart(2,'0');}).join('');
    try{localStorage.setItem(KEY,mine);}catch(e){}
  }
  return mine;
}
/* [{f: tag, n: name, t: when}], newest first */
function metList(){
  if(!met){
    try{met=JSON.parse(localStorage.getItem(METKEY));}catch(e){}
    met=(Array.isArray(met)?met:[]).filter(function(m){return m&&goodTag(m.f)&&typeof m.n==='string'&&m.t>0;});
  }
  return met=met.filter(function(m){return Date.now()-m.t<DAY;}).slice(0,MET);
}
function keepMet(){try{localStorage.setItem(METKEY,JSON.stringify(metList()));}catch(e){}}

/* ---- talking to the server ---- */
const TAB=Math.random().toString(36).slice(2,10)||'t';
var st=null,known={},down=false,fails=0,next=0,sentAt=0,sentParty='',turn=0,got=0,hidAt=0,gone=false;
var joinCode=null;      /* joins a party by its code, from wiring.js */

/* the party I am in, as the server gets it. NET.keep: the host's code is really ours */
function party(){
  if(!NET.code||!(NET.role==='host'?NET.keep&&!G.solo:NET.role==='guest'&&NET.welcomed))return null;
  var n=Math.min(MAXP,Math.max(1,realPlayers()));
  return {c:NET.code,n:n,o:(NET.role==='host'?S.listed:NET.listed)&&n<MAXP?1:0,v:NETV};
}
function post(body,last){
  var stop=new AbortController(),t=setTimeout(function(){stop.abort();},7000);
  /* as plain text, so that a browser on another site need not ask first */
  return fetch(URL_,{method:'POST',body:JSON.stringify(body),signal:stop.signal,keepalive:!!last,credentials:'omit',referrerPolicy:'no-referrer'}).then(function(r){
    if(!r.ok)throw r.status;
    return r.json();
  }).finally(function(){clearTimeout(t);});
}
function lists(d){return ['friends','asks','asked','calls','blocked'].every(function(k){return Array.isArray(d[k]);});}
/* what: something to do on the way, see DOES in server.mjs. Gives the server's answer, or null */
function sync(what,x){
  var p=party(),my=++turn,open=G.screen==='friends';
  sentAt=Date.now();next=sentAt+1e9;sentParty=JSON.stringify(p);gone=false;
  return post({v:1,k:myKey(),s:TAB,n:S.name,p:p,do:what,x:x,t:open?metList().map(function(m){return m.f;}):undefined}).then(function(d){
    if(!d||!/^[A-Z0-9]{6}$/.test(d.code)||!goodTag(d.tag)||!lists(d))throw 0;
    down=false;fails=0;
    if(my>got){got=my;take(d);}   /* not when a later one was quicker */
    return d;
  }).catch(function(e){
    if(!down&&typeof e!=='number')console.warn('friends',e);
    down=true;fails++;return null;
  }).then(function(d){
    if(my===turn)next=Date.now()+pause();
    draw();return d;
  });
}
function pause(){
  if(down)return Math.min(G.screen==='friends'?20000:300000,5000*Math.pow(2,fails));
  if(G.screen==='friends')return PAGE;
  if(party())return PARTY;
  return st&&(st.friends.length||st.asked.length)?MENU:QUIET;
}
/* a visitor who plays alone and never opened this page is not known to the server */
function wanted(){return G.screen==='friends'||!!party()||!!saved();}

/* called every second, and by loop.js while the page is hidden */
var ticked=0;
export function friendsTick(){
  var t=Date.now();
  if(t-ticked<900||!joinCode)return;
  ticked=t;
  var p=party();
  if(document.hidden&&!p&&hidAt&&t-hidAt>AWAY){bye();return;}
  if(!wanted())return;
  if(p)inParty(t);
  /* another party, or somebody came or left: friends see it soon, but not with a call for each */
  if(!down&&JSON.stringify(p)!==sentParty&&t-sentAt>2000)next=0;
  if(t>=next)sync();
}
function bye(){
  if(gone||!st)return;
  gone=true;post({v:1,k:myKey(),s:TAB,n:S.name,p:null,do:'bye'},true).catch(function(){});
}

/* ---- in a party: show my tag, and remember who was there ---- */
var told=null,toldAt=0,tries=0;
function inParty(t){
  var m=me();if(!m||!st)return;
  if(m.f!==st.tag){
    if(NET.role==='host'){m.f=st.tag;broadcastRoster();}
    else{
      /* the host puts it in the roster. One from before 0.9.3 does not, so not for ever */
      if(told!==NET.hostConn){told=NET.hostConn;toldAt=tries=0;}
      if(t-toldAt>15000&&tries<4){toldAt=t;tries++;netSend(NET.hostConn,{t:'ev',k:'friend',f:st.tag});}
    }
  }
  var list=metList(),news=false;
  players.forEach(function(q){
    if(q.id===ME||q.bot||!q.f||q.f===st.tag)return;
    var old=list.find(function(e){return e.f===q.f;});
    if(old&&old.n===q.name&&t-old.t<60000)return;
    list=[{f:q.f,n:q.name,t:t}].concat(list.filter(function(e){return e!==old;}));news=true;
  });
  if(news){met=list;keepMet();}
}

/* ---- a new list has come in ---- */
var seenAsk=new Set(),seenCall=new Set();
function text(v){return cleanName(String(v).slice(0,14));}
function callKey(c){return c.i+c.c;}
function take(d){
  var was=st;st=d;
  if(d.met&&typeof d.met==='object'){
    known=d.met;
    var n=metList().length;
    met=metList().filter(function(m){return known[m.f]!=='gone';});
    if(met.length!==n)keepMet();
  }
  d.asks.forEach(function(a){
    if(seenAsk.has(a.i))return;
    seenAsk.add(a.i);if(G.screen!=='friends')toast(text(a.name)+' wants to be your friend. See FRIENDS.',PAL.cyan);
  });
  if(was)d.friends.forEach(function(f){
    if(was.asked.some(function(a){return a.i===f.i;}))toast(text(f.name)+' is now your friend!',PAL.acid);
  });
  d.calls.forEach(function(c){
    if(seenCall.has(callKey(c)))return;
    seenCall.add(callKey(c));A.sfx('join');
    if(!canCall())toast(text(c.name)+' invites you to play. See FRIENDS.',PAL.amber);
  });
}

/* ---- the buttons ---- */
const ERR={nobody:'Nobody has that code. Check the letters with your friend.',you:'That is your own code. Send it to a friend.',
  already:'You are friends already.',blocked:'You blocked this player. Unblock them first, at the end of the list.',
  many:'Too many open requests. Take one back first.',full:'The friends list is full.',theirs:'This player has too many requests right now.',
  often:'Too many tries. Wait a while and try again.',gone:'That is no longer there.',noparty:'The invite was not sent. Try again.'};
var note='',noteBad=false,opened=0,invited={};
function say(t,bad){note=t;noteBad=!!bad;draw();}
function act(what,x,done){
  var had=st?st.friends.length:0;
  opened=0;
  return sync(what,x).then(function(d){
    if(!d)say('No answer. Check your internet and try again.',true);
    else if(d.err)say(ERR[d.err]||'That did not work.',true);
    else say((what==='add'||what==='meet')&&d.friends.length>had?'You are friends now!':done||'');   /* they had asked you already */
    return d&&!d.err;
  });
}
function addCode(){
  var box=$('friendIn'),code=box.value.toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(code.length===5){say('That looks like a party code. For those, use JOIN WITH CODE.',true);return;}
  if(code.length!==6){say('A friend code has 6 letters and numbers.',true);return;}
  act('add',code,'Request sent. Your friend has to accept it.').then(function(ok){if(ok)box.value='';});
}
/* without a party, INVITE starts one first */
function inviteFriend(f){
  function send(){
    invited[f.i]=Date.now();
    act('invite',f.i).then(function(ok){
      if(ok)toast('Invite sent to '+text(f.name),PAL.acid);
      else{delete invited[f.i];toast('The invite to '+text(f.name)+' was not sent',PAL.amber);}
      draw();
    });
  }
  if(party()){send();return;}
  hostParty(false,true);
  var since=Date.now(),code=NET.code,iv=setInterval(function(){
    var p=party();
    if(p){clearInterval(iv);send();}
    else if(NET.role!=='host'||!NET.code||Date.now()-since>10000){
      clearInterval(iv);if(code)toast('The invite to '+text(f.name)+' was not sent',PAL.amber);
    }
  },200);
}
function join(code){
  if(!/^[A-Z0-9]{5}$/.test(code))return;
  if(NET.role!=='off')leaveToMenu();
  joinCode(code);
}
function answerCall(c){sync('skip',c.i);if(st)st.calls=st.calls.filter(function(o){return o!==c;});}

/* ---- the invite on the menu ---- */
function canCall(){return G.phase==='menu'&&NET.role==='off'&&['quick','join','friends','hud'].indexOf(G.screen)<0;}
/* showScreen calls it too */
export function friendCall(){
  var c=st&&!down&&canCall()&&st.calls[0],box=$('friendCall');
  box.hidden=!c;askCount();if(!c)return;
  setText($('callName'),text(c.name));
  $('btnCallJoin').onclick=function(){A.init();A.resume();A.sfx('click');answerCall(c);join(c.c);};
  $('btnCallNo').onclick=function(){A.sfx('click');answerCall(c);friendCall();};
}

/* ---- the page ---- */
var drawn='',held=false,late=false;
function btn(t,cls,fn,label){
  var b=el('button','btn sm'+(cls?' '+cls:''),t);
  if(label){b.setAttribute('aria-label',label);b.title=label;}
  b.onclick=function(){A.init();A.resume();A.sfx('click');fn();};return b;
}
/* more: what is behind the ··· button, [text, what, message] */
function row(name,line,on,btns,id,more){
  var r=el('div','row'+(on?' here':'')),w=el('div','who');
  r.appendChild(el('i','dot'));w.appendChild(el('div','nm',name));
  if(line)w.appendChild(el('div','info',line));
  r.appendChild(w);
  if(more&&opened===id){
    more.forEach(function(m){r.appendChild(btn(m[0],'',function(){act(m[1],id,m[2]);}));});
    r.appendChild(btn('✕','ghost dots',function(){opened=0;draw();},'Close'));
  }else{
    btns.forEach(function(b){r.appendChild(b);});
    if(more)r.appendChild(btn('···','ghost dots',function(){opened=id;draw();},'More for '+name));
  }
  return r;
}
function friendRow(f){
  var name=text(f.name),p=f.p,on=!!f.on&&!down,line=down?'':'Offline',b=[],my=party();
  if(on){
    var free=p&&p.c&&p.v===NETV&&p.n<MAXP;
    line=f.here?'In your party':!p?'Online':p.v!==NETV?'In a party with another version of the game':p.c?'In a party · '+p.n+'/'+MAXP:'In a private party';
    if(my){
      if(!f.here){
        var wait=Date.now()-(invited[f.i]||0)<AGAIN,i=btn(wait?'INVITED':'INVITE','go',function(){inviteFriend(f);});
        i.disabled=wait;b.push(i);
      }
    }else if(free)b.push(btn('JOIN','go',function(){join(p.c);}));
    else if(!p)b.push(btn('INVITE','go',function(){inviteFriend(f);}));
  }
  return row(name,line,on,b,f.i,[['REMOVE','remove',name+' is no longer in your list.'],['BLOCK','block',name+' is blocked.']]);
}
function build(){
  var out=[],on=0;
  function head(t){out.push(el('h3',null,t));}
  st.calls.forEach(function(c,i){
    if(!i)head('Invites');
    out.push(row(text(c.name),'Invites you to play',true,[btn('JOIN','go',function(){answerCall(c);join(c.c);}),btn('NO','',function(){answerCall(c);draw();})]));
  });
  st.asks.forEach(function(a,i){
    if(!i)head('Friend requests');
    var name=text(a.name),twin=st.friends.some(function(f){return text(f.name).toLowerCase()===name.toLowerCase();});
    out.push(row(name,twin?'Same name as a friend of yours. Is it really them?':'Wants to be your friend',false,
      [btn('ACCEPT','go',function(){act('yes',a.i,name+' is now your friend!');}),btn('NO','',function(){act('no',a.i);})],a.i,[['BLOCK','block',name+' is blocked.']]));
  });
  var fr=st.friends.slice().sort(function(a,b){return (!!b.on-!!a.on)||(!!b.p-!!a.p)||text(a.name).localeCompare(text(b.name))||a.i-b.i;});
  on=down?0:fr.filter(function(f){return f.on;}).length;
  if(fr.length)head('Friends · '+on+' online');
  fr.forEach(function(f){out.push(friendRow(f));});
  var now=metList().filter(function(m){return known[m.f]==='';});
  now.forEach(function(m,i){
    if(!i)head('Played with you');
    var here=Array.from(players.values()).some(function(q){return q.f===m.f&&q.id!==ME;}),name=text(m.n);
    out.push(row(name,here?'In your party now':'',false,[btn('ADD','go',function(){act('meet',m.f,'Request sent. '+name+' has to accept it.');},'Add '+name)]));
  });
  if(!fr.length&&!now.length&&!st.asks.length&&!st.calls.length)
    out.push(el('p','empty','No friends here yet. Send your friend code to a friend, or play a party: everyone you played with shows up here.'));
  st.asked.forEach(function(a,i){
    if(!i)head('Waiting for an answer');
    out.push(row(text(a.name),'Has not accepted yet',false,[],a.i,[['TAKE BACK','remove','Request taken back.']]));
  });
  st.blocked.forEach(function(b,i){
    if(!i)head('Blocked');
    out.push(row(text(b.name),'',false,[btn('UNBLOCK','',function(){act('unblock',b.i,text(b.name)+' is no longer blocked.');})]));
  });
  return out;
}
/* what is on the page now; while it stays the same nothing is rebuilt, and not under a finger either */
function draw(){
  badge();friendCall();
  if(G.screen!=='friends')return;
  if(held){late=true;return;}
  late=false;
  setText($('friendCode'),st?st.code.slice(0,3)+' '+st.code.slice(3):'··· ···');
  $('btnFriendCopy').disabled=!st;$('btnFriendAdd').disabled=down;
  setText($('friendSay'),down&&st?'No answer from the friends list. Trying again…':note||'Your friends are kept in this browser.');
  $('friendSay').classList.toggle('bad',down?!!st:!!note&&noteBad);
  var p=party(),mark=JSON.stringify([st&&[st.friends,st.asks,st.asked,st.calls,st.blocked],down,opened,p&&p.c,metList().map(function(m){return [m.f,m.n,known[m.f]];}),
    Object.keys(invited).filter(function(i){return Date.now()-invited[i]<AGAIN;}),Array.from(players.values()).map(function(q){return q.f;})]);
  if(mark===drawn)return;
  drawn=mark;
  var box=$('friendList'),top=box.scrollTop;
  if(!st){
    box.replaceChildren(el('p','empty',down?'No answer from the friends list. You can still play as usual, and join with a code.':'Loading…'));
    if(down)box.appendChild(btn('TRY AGAIN','',function(){drawn='';sync();}));
  }else box.replaceChildren(...build());
  box.scrollTop=top;
}
/* on the FRIENDS button of the menu and the one above the lobby: what waits for you, or who is online */
function badge(){
  var wait=st&&!down?st.asks.length+st.calls.length:0,on=st&&!down?st.friends.filter(function(f){return f.on;}).length:0;
  [$('btnFriends'),$('friendChip')].forEach(function(b){
    var n=b.querySelector('b');
    setText(n,wait?String(wait):on?String(on):'');n.className=wait?'wait':on?'on':'';
    b.title=wait?wait+' waiting for you':on?on+(on===1?' friend online':' friends online'):'';
  });
}
/* showScreen calls it */
export function showFriends(){
  note='';opened=0;drawn='';held=false;$('friendIn').value='';$('friendList').scrollTop=0;
  draw();sync();
}
/* join: joins a party by its code */
export function startFriends(join){
  joinCode=join;
  if(document.hidden)hidAt=Date.now();
  $('btnFriendAdd').onclick=function(){A.sfx('click');addCode();};
  $('friendIn').addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();addCode();}});
  $('btnFriendCopy').onclick=function(){A.sfx('click');if(st)copyText(st.code,'Friend code copied. Send it to a friend!','Could not copy. Your code is '+st.code);};
  $('friendList').addEventListener('pointerdown',function(){held=true;});
  ['pointerup','pointercancel'].forEach(function(k){addEventListener(k,function(){
    if(held)setTimeout(function(){held=false;if(late)draw();},60);   /* after the click itself */
  });});
  setInterval(friendsTick,1000);
  document.addEventListener('visibilitychange',function(){
    hidAt=document.hidden?Date.now():0;
    if(!document.hidden)next=0;
  });
  addEventListener('pagehide',bye);
  addEventListener('pageshow',function(e){if(e.persisted)next=0;});
}
