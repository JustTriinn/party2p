/* party2p — vote.js: the players choose the next gamemode (Josh, 2026-12-31).
   The host turns it on in the lobby (S.vote), next to PICKED and SHUFFLE. The gamemodes the host
   picked are the ones that can come up; without picks that is all of them (S.order, as always).
   - The host draws the choices and counts, and sends the whole ballot after every vote. Everyone
     keeps it in G.ballot {c: gamemodes to choose from, v: player id > gamemode}, null when there
     is nothing to vote on, so a new host can go on where the old one stopped.
   - The first round is voted on after START and PLAY AGAIN, on a screen of its own (G.phase 'vote',
     G.ridx -1); the next ones on the results, next to the standings (Josh). Both show a timer.
   - G.order is always a full plan for the match, and a vote only changes the round that comes next.
     So coins, music and the party list need to know nothing about voting. */
import {MODES} from './constants.js';
import {$,el,pick,shuffled,setText,setStyle} from './utils.js';
import {S,G,ME,players} from './state.js';
import {NET,netSend,netBroadcast} from './net.js';
import {A} from './audio.js';
import {showScreen,fitScreen} from './ui.js';

const CHOICES=3,
      TIME=10,        /* seconds to vote */
      DONE=2;         /* seconds left once everyone has voted: enough to see it, or to change your mind */
const BOXES=['voteFirst','voteRes'];

/* with one gamemode there is nothing to choose */
export function voting(){return S.vote&&S.order.length>1;}

/* ---- the host ---- */
/* never the gamemode just played, unless there are only two; those played least go first */
function draw(played){
  var last=played[played.length-1],pool=S.order.filter(function(m){return m!==last||S.order.length<3;});
  function times(m){return played.filter(function(q){return q===m;}).length;}
  return shuffled(pool).sort(function(a,b){return times(a)-times(b);}).slice(0,CHOICES);
}
/* the ballot as it is sent; s = seconds left, i = the round it is for */
export function ballotState(){
  var b=G.ballot;
  return b?{c:b.c,v:Array.from(b.v),s:+G.reT.toFixed(1),i:G.ridx+1}:{c:[],v:[]};
}
/* someone who is away while the host changes may still have to vote, so they count too */
function share(){
  var real=Array.from(players.values()).filter(function(p){return !p.bot;});
  if(real.every(function(p){return G.ballot.v.has(p.id);}))G.reT=Math.min(G.reT,DONE);
  netBroadcast(Object.assign({t:'ev',k:'vote'},ballotState()));
  showVote(true);
}
/* before the first round, after the 'start' event */
export function firstVote(){
  G.ballot={c:draw([]),v:new Map()};G.reT=TIME;
  openVote();share();
}
/* after a round, with another one to come */
export function resultsVote(){
  if(!voting()||G.ridx+1>=G.order.length)return;
  G.ballot={c:draw(G.order.slice(0,G.ridx+1)),v:new Map()};G.reT=TIME;
  share();
}
/* The vote is over: put the winner in the plan as round i. A tie, and no votes at all, is settled at
   random. If the winner was planned for later, the two rounds swap, which keeps the match varied. */
export function countVotes(i){
  var b=G.ballot;if(!b)return;
  G.ballot=null;
  var n=b.c.map(function(m){return voters(b,m).length;}),most=Math.max.apply(null,n);
  var won=pick(b.c.filter(function(m,k){return n[k]===most;})),j=G.order.indexOf(won,i);
  if(j>=0)G.order[j]=G.order[i];
  G.order[i]=won;
}
function take(id,m){
  var b=G.ballot;
  if(!b||b.c.indexOf(m)<0||b.v.get(id)===m)return;
  b.v.set(id,m);share();
}
export function voteFromGuest(p,d){take(p.id,d.m);}
/* someone left: the others may all have voted now */
export function voterLeft(id){if(G.ballot){G.ballot.v.delete(id);share();}}

/* ---- everyone ---- */
export function castVote(m){
  if(NET.role==='host'){take(ME,m);return;}
  if(!G.ballot||G.ballot.v.get(ME)===m)return;
  G.ballot.v.set(ME,m);showVote(true);   /* at once; the host's answer follows */
  netSend(NET.hostConn,{t:'ev',k:'vote',m:m});
}
/* the screen for the first round. G.ridx -1: no round yet, so whoever joins now plays along from the first */
function openVote(){
  G.ridx=-1;G.paused=false;
  if(G.phase==='vote')return;
  G.phase='vote';showScreen('vote');
}
/* the ballot from the host, taken only as far as it makes sense */
export function takeBallot(d){
  var c=(d&&Array.isArray(d.c)?d.c:[]).filter(function(m){return Object.prototype.hasOwnProperty.call(MODES,m);}).slice(0,CHOICES);
  G.ballot=c.length?{c:c,v:new Map((Array.isArray(d.v)?d.v:[]).filter(function(r){return Array.isArray(r)&&c.indexOf(r[1])>=0;}))}:null;
  if(G.ballot){
    if(d.s>=0)G.reT=Math.min(TIME,+d.s);
    if(d.i===0)openVote();
  }
  showVote(true);
}
function voters(b,m){return Array.from(players.values()).filter(function(p){return b.v.get(p.id)===m;});}

/* ---- on screen ---- */
/* The buttons stay while the choices are the same, so that a vote coming in cannot swallow a click.
   fit: the caller does not fit the screen itself */
export function showVote(fit){
  var b=G.ballot,key=b?b.c.join():'',grew=false;
  BOXES.forEach(function(id){
    var box=$(id),list=box.lastElementChild;
    if(box.dataset.key!==key){
      grew=true;box.dataset.key=key;box.hidden=!b;list.textContent='';
      if(b)b.c.forEach(function(m){
        var e=el('button');e.dataset.mode=m;
        e.append(el('span',null,MODES[m].name),el('small',null,MODES[m].tag),el('span','votes'));
        e.onclick=function(){A.init();A.resume();A.sfx('click');castVote(m);};
        list.appendChild(e);
      });
    }
    if(b)Array.from(list.children).forEach(function(e){
      var who=voters(b,e.dataset.mode),row=e.lastElementChild;
      e.classList.toggle('on',b.v.get(ME)===e.dataset.mode);
      e.title=who.map(function(p){return p.name;}).join(', ');
      row.textContent='';
      row.appendChild(el('b',null,who.length));
      who.forEach(function(p){var i=el('i');i.style.background=p.col;row.appendChild(i);});
    });
  });
  voteClock();
  if(b)setText($('voteSub'),'Round 1 of '+G.order.length+' · most votes wins');
  if(fit&&grew&&(G.screen==='vote'||G.screen==='results'))fitScreen();
}
/* the time left, every frame while there is a vote */
export function voteClock(){
  if(!G.ballot)return;
  var n=Math.max(0,Math.ceil(G.reT));
  BOXES.forEach(function(id){
    var t=$(id).querySelector('.votetime');
    setText(t,String(n));t.classList.toggle('low',n<=3);
    setStyle($(id).querySelector('.votebar i'),'transform','scaleX('+Math.min(1,Math.max(0,G.reT/TIME)).toFixed(3)+')');
  });
}
