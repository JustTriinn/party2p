/* party2p — ui module (split from the original single-file build) */
import {PAL,PCOLS,MAXP,NETV,MODES,DIFFS,GOAL_Z} from './constants.js';
import {$,el,clamp,isTouch,setText,setStyle} from './utils.js';
import {CAM,S,G,players,me,aliveList,partList,ME,isOut,waitingPlayers,winners,IN,isChaos,allModes} from './state.js';
import {A} from './audio.js';
import {canvas} from './renderer.js';
import {buildArena} from './world.js';
import {destroyAllAvatars,makeBeans} from './avatars.js';
import {NET,netSend,netShutdown,updateNetChip,kickGuest} from './net.js';
import {GFX} from './graphics.js';
import {resolveSpectate,spectateList} from './spectate.js';
import {raceOrder,raceLeft,timeText,tookSwim} from './race.js';
import {raceTwistHud,rocketReady,rocketTip} from './race-twist.js';
import {roundCoins,matchCoins,bonusCoins,goalCoins,newMatch,rateText,winBonus,COIN_TIE} from './coins.js';
import {betCheck,drawBet,betReset,betResult,betWarning} from './bet.js';
import {shopLeft} from './shop.js';
import {prizeReset} from './prizes.js';
import {quickDone} from './quick.js';
import {firstEnd} from './first.js';
import {hasRock} from './rocks.js';
import {helpHud} from './help.js';
import {hillHud,hillOrder,secs,shoveTip} from './hill.js';
import {giveTo,hurry} from './give.js';
import {tagUnder,blastHits} from './potato-map.js';
import {crazeHud} from './craze.js';
import {showBests,showRoundBest} from './bests.js';
import {buildNews} from './changelog.js';
import {showGoals,showRoundGoal,goalsHud,goalNote} from './goals.js';
import {showStats,hasKda} from './stats.js';
import {showBoard} from './board.js';
import {showFriends,friendCall} from './friends.js';
import {askCount,showCount,countMenu} from './count.js';
import {royaleHud} from './royale-hud.js';
import {promote,handOff} from './handover.js';
import {rushing,rushText} from './lava-twist.js';
import {crowned} from './bounty.js';
import {setTwist,twistName,twistText,twistTag} from './twist.js';
import {bodyCol,teamOf,teamName,matesAlive} from './teams.js';
import {voting,showVote} from './vote.js';
import {ON} from './portal.js';
import {clean} from './clean.js';

export const UI={resRows:[],resNext:false,podRows:[],howBack:'menu',setBack:'menu',setPane:'paneGame',shopBack:'menu',goalBack:'menu',friendBack:'menu',countBack:'menu'};
var SCREENS=['menu','news','board','stats','goals','quick','howto','join','servers','lobby','vote','results','podium','pause','settings','shop','bet','friends','count'];
/* A PAL colour as its CSS variable, so the menus show their muted version of it */
export function tone(col){for(var k in PAL)if(PAL[k]===col)return 'var(--'+k+')';return col;}
export function showScreen(name){
  G.screen=name;$('ui').dataset.screen=name;
  SCREENS.forEach(function(s){$('scr-'+s).classList.toggle('on',s===name);});
  var hudOn=name==='hud';
  $('hud').classList.toggle('on',hudOn);
  if(name!=='shop')shopLeft();
  $('coinChip').disabled=['menu','lobby'].indexOf(name)<0;
  $('goalChip').hidden=$('coinChip').disabled;$('friendChip').hidden=name!=='lobby';
  $('chatwrap').classList.toggle('on',hudOn||['lobby','vote','results','podium'].indexOf(name)>=0);
  $('scoreboard').classList.remove('on');
  if(!hudOn)$('deadBanner').classList.remove('on');
  if(name==='menu')showBests();
  if(name==='news')buildNews();
  if(name==='stats')showStats();
  if(name==='board')showBoard();
  if(name==='friends')showFriends();
  if(name==='count')showCount();
  friendCall();
  if(['menu','lobby','goals'].indexOf(name)>=0)showGoals();
  if(name==='results')buildResults();
  if(name==='podium')buildPodium();
  if(name==='lobby')refreshLobby();
  if(name==='bet')drawBet();
  if(name==='pause')refreshPause();
  if(name==='settings')refreshSettings();
  if(name!=='hud')exitLock();
  $('touch').classList.toggle('on',hudOn&&isTouch());
  if(name!=='lobby')fitScreen();   /* refreshLobby did it already */
  $('ui').classList.toggle('touchplay',hudOn&&isTouch());
  if(!hudOn)$('ui').classList.remove('out');
}
/* On a touch screen the open menu grows or shrinks to fill the height it has. A page too
   long to stay readable that way (how to play, usually) keeps its size and scrolls. On
   CrazyGames nothing shrinks: they want no text under 11 px. */
export function fitScreen(){
  var s=$('scr-'+G.screen),card=s&&s.querySelector('.card');
  if(G.screen==='podium'){
    /* never enlarged: tell the camera how much of the screen the standings cover */
    CAM.cover=clamp(1-card.getBoundingClientRect().top/innerHeight,0,.6);return;
  }
  if(!isTouch())return;
  $('ui').style.setProperty('--hud',clamp(Math.min(innerWidth,innerHeight)/370,1,1.6).toFixed(2));
  /* the on-screen keyboard shrinks the page too; leave the menu alone while typing */
  if(!card||/^text$/.test(document.activeElement.type||''))return;
  /* a lobby too long for a sideways phone scrolls column by column (.tall): keep the place in each */
  var kept=G.screen==='lobby'&&Array.from(s.querySelectorAll('.pane,.roster'),function(b){return [b,b.scrollTop];});
  s.classList.remove('tall','tight');
  if(kept)$('roster').style.height='';
  card.style.zoom='';
  if(['news','board','friends'].indexOf(G.screen)>=0)return;   /* long lists: keep the text at its size */
  if(G.screen==='shop'&&innerHeight>innerWidth)return;   /* leave room for the bean above it */
  var c=getComputedStyle(s),room=s.clientHeight-parseFloat(c.paddingTop)-parseFloat(c.paddingBottom);
  if(!(room>0))return;
  /* text wraps differently at each size, so home in on the largest that fits */
  var lo=ON?1:innerHeight>innerWidth?.88:.72,hi=1.35,fits=function(z){card.style.zoom=z;return s.scrollHeight<=s.clientHeight&&card.scrollWidth<=card.clientWidth+1;};
  if(fits(lo)){
    for(var i=0;i<6;i++){var z=(lo+hi)/2;if(fits(z))lo=z;else hi=z;}
    card.style.zoom=lo.toFixed(3);
  }else{
    /* the question from count.js takes some height: keep the menu small, so that little has to scroll */
    card.style.zoom=G.screen==='menu'&&!$('countAsk').hidden&&innerWidth>innerHeight?lo:'';
    if(kept){
      s.classList.add('tall');
      var left=s.querySelector('.pane');
      s.classList.toggle('tight',$('btnStart').getBoundingClientRect().bottom>left.getBoundingClientRect().bottom);
      /* the list ends where the screen does, however long the column beside it is */
      var ro=$('roster'),sideways=getComputedStyle(ro).overflowY==='auto';
      if(sideways)ro.style.height=Math.max(90,left.getBoundingClientRect().bottom-ro.getBoundingClientRect().top-10)+'px';
    }
  }
  if(kept){kept.forEach(function(k){k[0].scrollTop=k[1];});moreBelow();}
}
/* the MORE marks at the foot of the lobby's columns, while there is something further down */
var marks=[];
function moreBelow(){
  var s=$('scr-lobby'),card=s.querySelector('.card');
  if(!marks.length){
    marks=[s.querySelector('.pane'),$('roster'),s.querySelector('.pane:last-child')].map(function(box){
      var m=el('div','morebelow');m.appendChild(el('span',null,'▼ MORE'));card.appendChild(m);
      return [box,m];
    });
    s.addEventListener('scroll',moreBelow,true);   /* a scroll does not bubble */
  }
  var c=card.getBoundingClientRect();
  marks.forEach(function(k){
    var box=k[0],m=k[1],r=box.getBoundingClientRect(),across=r;
    m.hidden=!s.classList.contains('tall')||box.scrollHeight-box.scrollTop-box.clientHeight<6;
    if(m.hidden)return;
    /* the left column also holds the list: its mark sits under the code and the buttons only */
    if(box===marks[0][0])across=$('btnLeave').parentNode.getBoundingClientRect();
    m.style.left=(across.left-c.left)+'px';m.style.width=across.width+'px';m.style.top=(r.bottom-c.top-m.offsetHeight)+'px';
  });
}
export function announce(text,col,sfx){
  var a=$('announce');a.textContent=text;a.style.color=tone(col||PAL.ink);
  a.classList.remove('show');void a.offsetWidth;a.classList.add('show');
  if(sfx)A.sfx(sfx);
}
/* the minigame's name, big, for as long as the countdown runs: updateHUD shows and hides it */
export function roundTitle(){
  $('modeTitle').dataset.mode=G.mode;
  $('mtRound').textContent=(G.first?'YOUR FIRST MATCH · ':'')+'ROUND '+(G.ridx+1)+'/'+G.order.length;$('mtName').textContent=MODES[G.mode].name;
  $('mtBy').textContent=MODES[G.mode].by?'Suggested by '+MODES[G.mode].by:'';
  $('mtTwist').textContent=twistName();$('mtSay').textContent=twistText();
}
export function toast(msg,col,cls){
  var t=el('div','toast'+(cls?' '+cls:''),msg);t.style.color=tone(col||PAL.ink);
  $('toasts').appendChild(t);
  setTimeout(function(){t.classList.add('out');setTimeout(function(){t.remove();},320);},4200);
  var l=$('toasts');while(l.children.length>5)l.firstChild.remove();
}
export function chatLine(n,m){
  var d=el('div',null,n+': '+clean(m));$('chatlog').appendChild(d);
  setTimeout(function(){d.style.transition='opacity .4s';d.style.opacity='0';setTimeout(function(){d.remove();},420);},12000);
  var l=$('chatlog');while(l.children.length>6)l.firstChild.remove();
}
/* The lobby is built only while it is on screen; showScreen does it again when it opens */
export function refreshLobby(){
  if(G.screen!=='lobby'){updateNetChip();betCheck();return;}
  var isHost=NET.role==='host';
  $('lobbyTitle').textContent=isHost?'Your party':'Party lobby';
  $('codeWrap').style.display=(isHost&&NET.code)?'flex':'none';
  $('roomCode').textContent=NET.code||'-----';
  $('privacyWrap').style.display=(isHost&&NET.code&&!G.solo)?'':'none';
  $('btnPrivacy').textContent=S.listed?'PUBLIC · anyone can join':'CODE ONLY · invite only';
  $('btnPrivacy').className='btn sm wide '+(S.listed?'v':'ghost');
  $('lobbyHint').innerHTML=isHost
    ?(NET.code?'Send a friend the <b>INVITE LINK</b>: it opens the game right here in your lobby. They can also press <b>JOIN WITH CODE</b> and type the code.':'Offline solo session — bots only. Leave and pick <b>HOST A PARTY</b> for a shareable code.')
    :'The host starts the match. Ready up so they know you are set.';
  $('hostSettings').style.display=isHost?'':'none';
  $('guestSettings').style.display=isHost?'none':'';
  $('btnStart').style.display=isHost?'':'none';
  /* READY gates the start: show the host who is still outstanding. */
  var waiting=waitingPlayers();
  $('btnStart').disabled=waiting.length>0;
  $('startWait').style.display=(isHost&&waiting.length)?'':'none';
  $('startHint').textContent=waiting.length
    ?'Waiting for '+waiting.map(function(q){return q.name;}).join(', ')+' to ready up.'
    :'';
  $('pcount').textContent='· '+players.size+'/'+MAXP;
  $('chaosTag').hidden=!isChaos();
  goalNote(players.size);
  $('fpsNote').hidden=players.size<8;   /* every Chaos lobby, and a big one of real players */
  light($('lobbySeg'),'l',isChaos()?'chaos':'normal');
  var r=$('roster');r.innerHTML='';
  Array.from(players.values()).sort(function(a,b){return (b.host-a.host)||(a.bot-b.bot)||a.name.localeCompare(b.name);}).forEach(function(p){
    var row=el('div','row'+(p.id===ME?' me':''));
    var dot=el('span','dot');dot.style.background=p.col;dot.style.color=p.col;
    row.appendChild(dot);row.appendChild(el('span','nm',p.name+(p.id===ME?' (you)':'')));
    if(p.host)row.appendChild(el('span','tag host','HOST'));
    else if(p.bot)row.appendChild(el('span','tag bot','BOT'));
    else row.appendChild(el('span','tag '+(p.ready?'rdy':'wait'),p.ready?'READY':'WAITING'));
    if(p.spec)row.appendChild(el('span','tag wait','NEXT ROUND'));
    if(isHost&&!p.host&&!p.bot){
      var mk=el('button','btn sm ghost mk','MAKE HOST');
      mk.title='Make '+p.name+' the host';
      mk.onclick=function(){promote(p.id);};
      row.appendChild(mk);
      var kb=el('button','btn sm ghost','KICK');
      kb.title='Remove '+p.name+' from the party';
      kb.onclick=function(){kickGuest(p.id);};
      row.appendChild(kb);
    }
    r.appendChild(row);
  });
  var bots=Array.from(players.values()).filter(function(q){return q.bot;}).length;
  $('botsVal').textContent=bots;$('roundsVal').textContent=S.rounds;
  light($('diffSeg'),'d',S.diff);light($('twistSeg'),'t',S.twists?1:0);
  var all=allModes();
  var vote=voting();
  Array.from($('modePicks').children).forEach(function(b){
    b.classList.toggle('on',!all&&S.order.indexOf(b.dataset.mode)>=0);});
  light($('orderSeg'),'o',S.vote?'vote':all?'shuffle':'picked');
  var order=[];for(var i=0;i<S.rounds;i++)order.push(S.order[i%S.order.length]);
  /* one mode over and over is one name with the number of rounds */
  var names=order.map(function(m){return MODES[m].name;});
  if(new Set(order).size===1&&S.rounds>1)names=[names[0]+' × '+S.rounds];
  var rot=$('rotation');rot.innerHTML='';
  names.forEach(function(n,i){
    if(i)rot.appendChild(el('span','arrow','→'));
    rot.appendChild(el('span','rotpill',n));
  });
  if(vote)rot.textContent='Everyone votes before each round';
  else if(S.vote)rot.appendChild(el('span','arrow','One gamemode, so no vote'));
  var rate=rateText(order,Array.from(players.keys()));
  $('coinRate').textContent=rate;
  var p=me();
  if(p){$('btnReady').textContent=p.ready?'READY ✓':'READY UP';
    $('btnReady').className='btn wide '+(p.ready?'a':'v');}
  Array.from($('swatches').children).forEach(function(b,i){b.classList.toggle('on',PCOLS[i]===S.col);});
  $('guestSummary').innerHTML='Difficulty <b style="color:var(--magenta)">'+S.diff+'</b> · Rounds <b style="color:var(--cyan)">'+S.rounds+
    '</b> · Bots <b style="color:var(--violet)">'+bots+'</b> · Lobby <b style="color:var(--red)">'+(isChaos()?'chaos':'normal')+'</b> · Twists <b style="color:var(--cyan)">'+(S.twists?'on':'off')+'</b> · <b style="color:var(--amber)">'+rate+'</b><br>'+
    (vote?'Players vote before each round, on: '+(all?'all gamemodes':S.order.map(function(m){return MODES[m].name;}).join(', ')):'Rotation: '+names.join(' → '));
  updateNetChip();betCheck();fitScreen();
}
/* SERVER SELECTOR list, from the live directory: a party that fills up or goes code-only
   disappears on the next update. Rows are kept and updated in place, never
   rebuilt, so an update between press and release cannot swallow a click on JOIN.
   Names come from strangers: only ever as text. state: '', 'looking' or 'offline'. */
var srvRows=new Map();
function serverRow(code,onJoin){
  var r=el('div','row srv'),who=r.appendChild(el('div','who')),b=el('button','btn sm c','JOIN');
  r.nm=who.appendChild(el('div','nm'));
  var line=who.appendChild(el('div','info'));
  r.live=line.appendChild(el('span','tag live','IN A MATCH'));
  r.diff=line.appendChild(el('span','tag host'));r.diff.title='Difficulty';
  r.info=line.appendChild(el('span'));
  r.n=r.appendChild(el('span','num'));
  b.onclick=function(){onJoin(code);};r.join=r.appendChild(b);
  return r;
}
/* a listing can say anything, 'constructor' included */
function has(o,k){return Object.prototype.hasOwnProperty.call(o,k);}
function count(n,what){return n+' '+what+(n===1?'':'s');}
export function renderServers(list,onJoin,state){
  var box=$('srvList'),was=srvRows.size,seen=new Set(),open=0;
  list.forEach(function(p,i){
    var r=srvRows.get(p.code);
    if(!r)srvRows.set(p.code,r=serverRow(p.code,onJoin));
    seen.add(p.code);
    r.nm.textContent=p.name+"'s party";
    var other=p.v!==NETV;if(!other)open++;
    r.join.disabled=other;r.classList.toggle('other',other);
    var on=p.round>0,mode=has(MODES,p.mode)?MODES[p.mode].name:'';
    r.live.hidden=!on;r.live.title=p.round<p.rounds?'You play from the next round':'You play in the next match';
    r.info.textContent=other?(p.v>NETV?'Newer':'Older')+' version of the game':[on?mode:p.vote?'Players vote':mode&&'Starts with '+mode,
      on?(p.round<p.rounds?'Round '+p.round+' of '+p.rounds:'Last round'):p.rounds?count(p.rounds,'round'):'',
      p.rounds?count(p.bots,'bot'):'',p.chaos?'Chaos lobby':''].filter(Boolean).join(' · ');   /* older hosts send no rounds or bots */
    r.diff.hidden=!has(DIFFS,p.diff);r.diff.textContent=p.diff.toUpperCase();
    r.n.textContent=p.n+'/'+MAXP;r.n.title=count(p.n,'player')+', room for '+(MAXP-p.n)+' more';
    if(box.children[i]!==r)box.insertBefore(r,box.children[i]||null);
  });
  srvRows.forEach(function(r,code){if(!seen.has(code)){r.remove();srvRows.delete(code);}});
  $('srvStatus').textContent=open?count(open,'server')+' open. The list updates by itself.':
    list.length?'These parties have another version of the game. Reload the page to get the newest one, or host a party yourself.':
    state==='looking'?'Looking for servers…':
    state==='offline'?"Can't reach the server list right now. Trying again…":
    'No open servers right now. A party shows here while it is PUBLIC and has room. Host one yourself and others can find you.';
  if(was!==srvRows.size&&G.screen==='servers')fitScreen();
}
function coinTag(n){var c=el('span','coins','+'+n);c.prepend(el('i','coin'));c.title=n+' coins earned';return c;}
/* the whole match on the podium; for a winner the rounds and the bonus apart: 84 + 50 */
function matchTag(id){
  var all=matchCoins(id),win=bonusCoins(id),c=coinTag(all);
  if(win){c.lastChild.textContent=(all-win)+' + '+win;c.title=all+' coins earned: '+(all-win)+' in the rounds, '+win+' for winning';}
  return c;
}
function medalColor(pl){return pl===1?PAL.amber:pl===2?PAL.cyan:pl===3?PAL.magenta:PAL.line;}
/* dark digits on a light square, light digits on a dark one */
function digits(hex){
  var n=parseInt(hex.slice(1),16);
  return (n>>16)*.3+(n>>8&255)*.59+(n&255)*.11>105?'#0b0620':'#ffffff';
}
/* K 3  D 1  A 2; null leaves one out */
function kda(v){
  var c=el('div','kda');
  v.forEach(function(n,i){if(n===null)return;var s=el('span',null,'KDA'[i]+' ');s.title=['Knockouts','Deaths','Assists'][i];s.appendChild(el('b',null,n));c.appendChild(s);});
  return c;
}
export function buildResults(){
  showVote();
  $('resTitle').textContent='Round '+(G.ridx+1)+' results · '+MODES[G.mode].name;
  $('resSub').textContent=G.twist?'Twist round: '+twistName().toLowerCase()+'. '+twistText()+'.':MODES[G.mode].tag;showRoundBest(UI.resRows);showRoundGoal();
  var box=$('resRows');box.innerHTML='';
  box.classList.toggle('many',UI.resRows.length>10);
  UI.resRows.forEach(function(r,i){
    var p=players.get(r[0]),row=el('div','resrow'+(r[0]===ME?' me':''));
    row.style.animationDelay=(i*.06)+'s';
    var dnf=r[4]===-1,md=el('div','medal',dnf?'DNF':'#'+r[1]);md.style.background=tone(dnf?PAL.red:medalColor(r[1]));
    if(!dnf&&r[1]>3)md.style.color='var(--ink)';
    row.appendChild(md);
    row.appendChild(el('div','nm',(p?p.name:r[0])+(r[0]===ME?' (you)':'')));
    if(crowned(p)){var cr=el('span','tag host','♛');cr.title='Led the match and wore the crown';row.appendChild(cr);}
    if(r[5]>0){var bt=el('span','tag host','BOUNTY +'+r[5]);bt.title='Finished ahead of the crown';row.appendChild(bt);}
    if(teamOf(p)>=0){row.style.boxShadow='inset 6px 0 '+bodyCol(p);row.title=teamName(p)+' team';}
    if(r[4]>=0&&r[4]!=null)row.appendChild(el('div','tot time',timeText(r[4])));
    if(G.mode==='royale'&&p&&p.r)row.appendChild(kda([p.r.kills,null,p.r.helps]));
    if(roundCoins(r[0]))row.appendChild(coinTag(roundCoins(r[0])));
    row.appendChild(el('div','pts','+'+r[2]));
    row.appendChild(el('div','tot',r[3]+' pts'));
    box.appendChild(row);
  });
}
export function buildPodium(){
  var rows=UI.podRows,won=winners(rows),champs=won.map(function(id){return players.get(id);}).filter(Boolean);
  var line=$('champLine');line.textContent=champs.length?'':'Match complete.';
  /* names come from other players: only ever as text, never as HTML */
  champs.forEach(function(p,i){
    if(i)line.append(i===champs.length-1?' and ':', ');
    var nm=el('b',null,p.name);nm.style.color=tone(PAL.acid);line.append(nm);
  });
  if(champs.length)line.append((champs.length>1?' share the win with ':' wins the party with ')+rows[0][1]+' points.');
  if(winBonus(rows,ME)===COIN_TIE)line.append(champs.length>1?' Half the win bonus each.':' You tied with a bot, so half the win bonus.');
  /* your own: everything your wallet got from the match but the bet, so goals too (only you know
     yours). In one piece, so that it moves to the next line as a whole */
  var win=bonusCoins(ME),goals=goalCoins(),all=matchCoins(ME)+goals;
  if(all){
    var own=el('span');own.style.display='inline-block';
    own.append('You earned ',coinTag(all));
    if(win||goals){
      var parts=[(all-win-goals)+' in rounds'];
      if(win)parts.push(win+' for winning');
      if(goals)parts.push(goals+' from goals');
      own.append(' ('+parts.join(' + ')+')');
    }
    own.append('.');
    line.append(' ',own);
  }
  if(betResult())line.append(el('span','betres',betResult().trim()));
  var g=$('podGrid');g.innerHTML='';g.classList.toggle('many',rows.length>10);
  rows.forEach(function(r,i){
    var p=players.get(r[0]),c=el('div','podcell');
    c.appendChild(el('b',null,'#'+(won.indexOf(r[0])>=0?1:i+1)));
    c.appendChild(el('span','pts',r[1]));
    c.appendChild(el('span','nm',p?p.name:r[0]));
    if(matchCoins(r[0]))c.appendChild(matchTag(r[0]));
    if(won.indexOf(r[0])>=0)c.style.borderColor=tone(PAL.amber);
    if(r[0]===ME)c.style.background='var(--me)';
    g.appendChild(c);
  });
  hostButtons();
}
export function hostButtons(){
  var isHost=NET.role==='host';
  $('btnAgain').style.display=isHost?'':'none';$('btnAgain').textContent=G.first?'QUICK PLAY':'PLAY AGAIN';
  $('btnToLobby').style.display=isHost?'':'none';
}
export function refreshPause(){
  var soloFreeze=NET.role==='host'&&NET.conns.size===0;
  $('pauseNote').textContent=soloFreeze?'Solo session — the world is frozen while you are here.':'Online party keeps playing while this menu is open.';
  $('pauseNote').textContent+=betWarning();
  $('btnRestart').style.display=NET.role==='host'?'':'none';
}
/* the SOUND button and the volume sliders (settings, lobby) show the same thing: muted is 0 */
export function refreshSound(){
  var b=$('muteBtn'),v=A.muted?0:Math.round(A.volume*100);
  b.textContent=b.title=A.muted?'SOUND: OFF':'SOUND: ON';   /* in a round only an icon shows */b.classList.toggle('off',A.muted);
  [['vol',v],['mus',Math.round(A.musicVol*100)],['sfx',Math.round(A.sfxVol*100)]].forEach(function(r){
    [r[0],'lob'+r[0][0].toUpperCase()+r[0].slice(1)].forEach(function(id){$(id+'Range').value=r[1];$(id+'Val').textContent=r[1];});
  });
}
/* a row of buttons, one of them lit: the one whose data-<key> is v */
function light(row,key,v){Array.from(row.children).forEach(function(b){b.classList.toggle('on',b.dataset[key]===String(v));});}
export function refreshSettings(){
  refreshSound();
  $('sensVal').textContent=S.sens.toFixed(2);$('fovVal').textContent=Math.round(S.fov);
  $('sensRange').value=S.sens;$('fovRange').value=S.fov;
  light($('invSeg'),'i',S.invert);
  light($('rawSeg'),'r',S.raw);
  light($('viewSeg'),'w',S.view);
  Array.from($('setTabs').children).forEach(function(b){
    var on=b.dataset.pane===UI.setPane;b.classList.toggle('on',on);$(b.dataset.pane).classList.toggle('on',on);
  });
  refreshGraphics();
}
export function refreshGraphics(){
  light($('gfxPreset'),'p',GFX.preset);
  document.querySelectorAll('#scr-settings [data-gfx]').forEach(function(seg){
    var k=seg.dataset.gfx,v=k==='fps'?GFX.fps:GFX.o[k];
    light(seg,'v',v);
  });
  $('gfxNote').textContent={auto:'Picks a level for you and lowers it if the game runs slowly.',low:'For older laptops and phones.',medium:'A good balance for most phones.',
    high:'For computers with a graphics card.',ultra:'Everything on. Needs a strong graphics card.',custom:'Your own mix of the options below.'}[GFX.preset];
  $('resRange').value=Math.round(GFX.o.res*100);$('resVal').textContent=Math.round(GFX.o.res*100);
  $('brightRange').value=GFX.bright;$('brightVal').textContent=Math.round(GFX.bright*100);
}
var fpsT=0,fpsN=0;
export function updateFps(dt){
  var c=$('fpsChip');
  if(c.hidden!==!GFX.fps)c.hidden=!GFX.fps;
  if(!GFX.fps){fpsT=fpsN=0;return;}
  fpsT+=dt;fpsN++;
  if(fpsT>=.5){c.textContent=Math.round(fpsN/fpsT)+' fps';fpsT=fpsN=0;}
}
export function updateDeadBanner(p){
  var banner=$('deadBanner'),out=isOut();
  $('ui').classList.toggle('out',out);
  if(!out){
    banner.classList.remove('on');
    /* in third person only where there is something to aim */
    setStyle($('crosshair'),'opacity',p&&p.alive&&(!CAM.third||G.mode==='royale'||G.mode==='tag'||G.mode==='hill')?.9:0);
    return;
  }
  var dead=p&&!p.alive&&!p.spec;
  var watched=resolveSpectate();
  banner.classList.add('on');
  banner.classList.toggle('spec',!dead);
  setText($('deadTitle'),dead?"YOU'RE DEAD":'SPECTATING');
  setText($('deadCause'),dead?(G.deadCause||'Eliminated'):'You joined mid-round');
  var list=spectateList();
  if(watched){
    var idx=0;for(var i=0;i<list.length;i++) if(list[i].id===watched.id) idx=i;
    setText($('specName'),watched.name+'  ('+(idx+1)+'/'+list.length+')');
  }else setText($('specName'),'nobody left');
  $('specPrev').disabled=list.length<2;
  $('specNext').disabled=list.length<2;
  setText($('deadSub'),(isTouch()?'':'Q / E or ← → to switch · ')+(list.length>1?'drag to look around':'waiting for the round to end')+' · you play next round');
  setStyle($('crosshair'),'opacity',0);
}
function ordinal(n){return n+(n%10===1&&n!==11?'st':n%10===2&&n!==12?'nd':n%10===3&&n!==13?'rd':'th');}
var calm=matchMedia('(prefers-reduced-motion:reduce)');
export function updateHUD(){
  var m=MODES[G.mode],roy=royaleHud(IN.dtGlobal);
  helpHud();goalsHud(IN.dtGlobal);
  var rock=hasRock();
  $('ui').classList.toggle('rocky',rock);setText($('fireBtn'),rock?'THROW':G.mode==='hill'?'SHOVE':roy&&roy.fists?'PUNCH':'FIRE');
  $('ui').classList.toggle('koth',G.mode==='hill');$('fireBtn').classList.toggle('wait',G.mode==='hill'&&!!me()&&me().shT>0);
  setText($('hMode'),'ROUND '+(G.ridx+1)+'/'+Math.max(1,G.order.length)+' · '+m.name);
  setStyle($('hMode'),'color',m.col);
  setText($('hTwist'),twistTag());
  $('ui').classList.toggle('titled',G.phase==='countdown');
  var t=Math.max(0,G.timer),tEl=$('hTimer');
  /* TNT Run shows who is left where the clock would be; its rounds end long before it runs out.
     Hot Potato shows the potato's own countdown there, red for the last 3 seconds */
  var left=roy?roy.left:G.mode==='tile'?aliveList().length+' / '+partList().length+' LEFT':'';
  var potato=G.mode==='tag',fuse=potato&&G.holder&&players.get(G.holder)?Math.max(0,Math.ceil(G.fuse)):null;
  setText(tEl,potato?(fuse===null?'–':fuse+'s'):left||Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0'));
  tEl.classList.toggle('low',potato?fuse!==null&&fuse<=3:!left&&t<10);
  $('ui').classList.toggle('potato',potato);
  var sub=m.tag,p=me(),out=isOut();
  if(G.mode==='freeze')sub=['GREEN — RUN!','TURNING…','RED — FREEZE!'][G.ph];
  if(G.mode==='freeze'&&!out&&p)sub+=p.finished?' · SAFE':' · '+Math.max(0,Math.ceil(GOAL_Z-p.z))+'m to go';
  if(G.mode==='lava'){
    var wp=players.get(G.camTarget)||p,height=wp?wp.y:0;
    sub=(rushing()&&G.phase==='play'?rushText():'')+'Lava '+G.lavaH.toFixed(1)+'m · '+(out?'watching':'you')+' '+height.toFixed(1)+'m · '+Math.max(0,height-G.lavaH).toFixed(1)+'m clearance';
  }
  sub=crazeHud()||sub;
  if(roy)sub=roy.sub;
  var alive=aliveList().length+' / '+partList().length+' alive';
  if(G.mode==='lava'){
    var home=partList().filter(function(q){return q.finished;}).length;
    if(home)alive=home+' at the top · '+alive;
    if(p&&p.finished)sub='At the top #'+p.place+' · '+(G.timer>0?'the others have '+Math.ceil(G.timer)+'s':'');
  }
  if(G.mode==='race'){
    var who=players.get(G.camTarget)||p,order=raceOrder();
    alive=order.filter(function(q){return q.finished;}).length+' / '+order.length+' finished';
    if(who)sub=who.finished?'Finished #'+who.place+' · '+(G.timer>0?'the others have '+Math.ceil(G.timer)+'s':''):
      ordinal(order.indexOf(who)+1)+' of '+order.length+' · '+Math.ceil(raceLeft(who))+'m to go'+raceTwistHud(who);
    var swam=tookSwim();if(swam)announce(swam+' BACK TO THE START',PAL.red);
  }
  var top=G.mode==='hill'?hillHud(p,out):null;
  if(top){sub=top.sub;alive=top.top+' · '+partList().length+' players';}   /* nobody goes out here */
  if(out&&!(roy&&matesAlive().length))sub=(p&&!p.alive&&!p.spec)?'Eliminated · spectating':'Spectating · you join next round';
  var h=G.holder?players.get(G.holder):null;
  if(G.mode==='tag'&&h){
    var mine=h.id===ME,low=tagUnder(h.ry),eye=players.get(G.camTarget),mylow=!!eye&&tagUnder(eye.ry);
    setText($('hHolder'),(mine?'You have':h.name+' has')+' the potato'+
      (mine||low===mylow?'':low?' · UNDERGROUND':' · ABOVE GROUND'));
    if(!out){
      sub=!mine?(p&&blastHits(h,p)?'IN THE BLAST RING — get away from ':'Keep away from ')+h.name:G.passCd>0?'You can pass in '+G.passCd.toFixed(1)+'s':
        'Touch someone, or '+(isTouch()?'tap GIVE':'press E')+' close to them';
      if(p&&p.cr===1)sub='Name hidden · '+sub;
      if(mylow)sub='Underground · '+sub;
      if(p&&p.stunT>0)sub='Stunned!';
      else if(rock)sub+=' · '+(isTouch()?'THROW':'CLICK')+' to throw your rock';
    }
    setStyle($('hFuse').firstChild,'transform','scaleX('+clamp(G.fuse/Math.max(1,G.tt),0,1).toFixed(3)+')');
  }else{
    /* between two potatoes the line and the bar stay, so that the box keeps its size */
    setText($('hHolder'),top?top.holder:G.mode==='tag'?'\u00a0':'');
    if(G.mode==='tag')setStyle($('hFuse').firstChild,'transform','scaleX(0)');
  }
  if(top)setStyle($('hFuse').firstChild,'transform','scaleX('+top.bar.toFixed(3)+')');
  $('hFuse').classList.toggle('on',!!top||G.mode==='tag');
  /* the button that hands it over: there while you hold it, lit when someone is in reach */
  var got=giveTo(),hold=G.mode==='tag'&&G.phase==='play'&&!!h&&h.id===ME&&!out;
  setText($('giveTip'),got?(isTouch()?'GIVE to ':'E — give to ')+got.name:rocketTip()||shoveTip());
  /* held too long: the screen pulses twice a second, never fast enough to strobe, and the text
     grows. Steady for those who asked their device for less motion */
  var rush=out?0:hurry(),beat=calm.matches?.6:.5-.5*Math.cos((rush-1)*Math.PI*4);
  setStyle($('rush'),'opacity',rush?(.15+.7*beat).toFixed(2):0);
  setText($('rushTxt'),rush?'GET RID OF IT!':'');
  setStyle($('rushTxt'),'transform','translate(-50%,-50%) scale('+(1+.09*Math.min(5,Math.max(0,rush-1))+(calm.matches?0:.06*beat)).toFixed(3)+')');
  $('ui').classList.toggle('duck',G.mode!=='royale'&&!out);   /* last man standing places its own buttons */
  if(G.mode!=='royale'&&p)$('duckBtn').classList.toggle('held',p.cr>0);
  $('ui').classList.toggle('rocketed',rocketReady());
  $('ui').classList.toggle('hot',hold);$('giveBtn').classList.toggle('ready',!!got);
  setText($('hSub'),sub);
  setText($('hAlive'),left?'':alive);   /* last man standing and TNT Run say it in the big number */
  var ranked=partList().sort(function(a,b){return b.score-a.score||a.bot-b.bot;}),box=$('sbRows');
  /* the corner list has room for the best ones, you, and whoever you watch; TAB shows all */
  var room=isTouch()?8:15,list=top?hillOrder():ranked;
  if(list.length>room){
    var keep=list.filter(function(q){return q.id===ME||(out&&q.id===G.camTarget);}),n=room-keep.length;
    list=list.filter(function(q){return keep.indexOf(q)>=0||n-->0;});
  }
  if(box.childElementCount!==list.length){
    box.innerHTML='';
    list.forEach(function(){var r=el('div','sbrow');r.appendChild(el('span','d'));r.appendChild(el('span','n'));r.appendChild(el('span','s'));box.appendChild(r);});
  }
  list.forEach(function(q,i){
    var r=box.children[i];if(!r)return;
    r.classList.toggle('dead',!q.alive);
    r.classList.toggle('watched',out&&q.id===G.camTarget);
    setStyle(r.children[0],'background',q.alive?bodyCol(q):PAL.line);
    setText(r.children[1],(crowned(q)?'♛ ':'')+q.name+(q.id===ME?' •':''));
    setText(r.children[2],top?secs(q):q.score);
  });
  if($('scoreboard').classList.contains('on')){
    /* rows are kept between frames: a new row fades in, so new ones every frame stay invisible */
    var fs=$('fsRows');fs.classList.toggle('many',ranked.length>10);
    var kd=hasKda();
    if($('scoreboard').classList.toggle('kd',kd)!==fs.kd||fs.childElementCount!==ranked.length){
      fs.kd=kd;
      fs.innerHTML='';
      ranked.forEach(function(){var r=el('div','resrow');r.append(el('div','medal'),el('div','nm'),el('div','tot'));if(kd)r.insertBefore(kda([0,0,0]),r.lastChild);fs.appendChild(r);});
    }
    ranked.forEach(function(q,i){
      var r=fs.children[i];
      r.classList.toggle('me',q.id===ME);
      setStyle(r.children[0],'background',bodyCol(q));setStyle(r.children[0],'color',digits(bodyCol(q)));
      setText(r.children[0],'#'+(i+1));
      setText(r.children[1],(crowned(q)?'♛ ':'')+q.name+(q.id===ME?' (you)':''));
      setText(r.lastChild,q.score+' pts');
      if(kd)q.kda.forEach(function(n,j){setText(r.children[2].children[j].lastChild,String(n));});
    });
  }
  updateDeadBanner(p);
  var o=0;
  if(G.mode==='freeze'&&p&&p.alive&&!p.finished){if(G.ph===2)o=.85;else if(G.ph===1)o=.35;}
  if(G.mode==='lava'&&p&&p.alive)o=clamp(1-(p.y-G.lavaH)/3.5,0,1)*.55;
  if(G.mode==='tag'&&h&&p&&p.alive&&!p.spec)
    o=h===p?.3+.45*clamp(1-G.fuse/Math.max(1,G.tt),0,1):clamp(1-Math.hypot(h.x-p.x,(h.y-p.y)*1.8,h.z-p.z)/6,0,1)*(G.fuse<4?.9:.4);
  if(roy&&!out)o=clamp(roy.vig,0,1);
  if(out)o=Math.max(o,.4);
  setStyle($('vig'),'opacity',o);
  CAM.red=Math.max(0,CAM.red-IN.dtGlobal*2);   /* bumped: gone in half a second */
  setStyle($('bumpRed'),'opacity',CAM.red);
}
export function leaveToMenu(){
  if(NET.role==='guest'&&NET.hostConn)netSend(NET.hostConn,{t:'bye'});
  handOff();   /* someone else becomes the host */
  netShutdown();goMenu();
}
export function goMenu(){
  setTwist('');
  quickDone();firstEnd();betReset();countMenu();
  prizeReset();newMatch();   /* the next match may be one we join halfway, without a start event */
  G.phase='menu';G.mode='tag';G.paused=false;G.holder=null;G.camTarget=null;G.deadCause='';G.spectateId=null;
  destroyAllAvatars();players.clear();
  buildArena('tag');makeBeans();showScreen('menu');
}
export function exitLock(){try{if(document.pointerLockElement===canvas)document.exitPointerLock();}catch(e){}}
