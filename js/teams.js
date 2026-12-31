/* party2p — TEAMS, a twist round of LAST MAN STANDING (Josh, 2026-12-31), see twist.js.
   The host shares everyone out (dealTeams) and sends it with the round event as tm, [[id, team], ...];
   it is in currentRoundState too, for whoever joins halfway or comes back. p.team only means
   something while the twist is on, so always ask teamOf, mates or bodyCol.
   Teammates wear the team's colour, have a glowing edge and a name that show through walls, and
   can't hurt each other: shots go through them. The last team with someone alive wins, and its
   whole team shares first place, also those who went out early. */
import {PAL} from './constants.js';
import {G,players,me,aliveList,partList} from './state.js';
import {shuffled} from './utils.js';

/* clearly apart from each other, and from the red of someone who gave themselves away */
export const TEAMS=[{name:'BLUE',col:'#2f9bff'},{name:'ORANGE',col:PAL.orange},{name:'GREEN',col:'#5fe04a'},{name:'PURPLE',col:'#a24dff'}];
export const TEAMS_MIN=4;                   /* fewer players than this: no team round */
/* two teams up to eight players, then three, and four from twelve on: two to four in each */
function howMany(n){return n<=8?2:n<12?3:4;}

export function teamOf(p){return G.twist==='teams'&&p&&!p.spec&&p.team>=0?p.team:-1;}
export function mates(a,b){return !!a&&!!b&&a!==b&&teamOf(a)>=0&&teamOf(a)===teamOf(b);}
export function bodyCol(p){var t=teamOf(p);return t<0?p.col:TEAMS[t].col;}

/* host: real players spread evenly first, then bots to the smallest team, and of those to the one
   with the fewest real players */
export function dealTeams(pl){
  var all=shuffled(TEAMS.map(function(t,i){return i;})).slice(0,howMany(pl.length)).map(function(i){return {i:i,n:0,real:0};});
  function key(t){return t.n*100+t.real;}
  return shuffled(pl).sort(function(a,b){return a.bot-b.bot;}).map(function(p){
    var t=all.reduce(function(a,b){return key(b)<key(a)?b:a;});
    t.n++;if(!p.bot)t.real++;
    return [p.id,t.i];
  });
}
/* everywhere: rows as sent, or nothing when it is not a team round */
export function setTeams(rows){
  players.forEach(function(p){p.team=-1;});
  (Array.isArray(rows)?rows:[]).forEach(function(r){var p=players.get(r[0]);if(p&&TEAMS[r[1]])p.team=r[1];});
}
export function teamRows(){return G.twist==='teams'?partList().map(function(p){return [p.id,p.team];}):undefined;}

function living(){return new Set(aliveList().map(teamOf));}
/* how many sides are left in the fight: teams, or players in any other round */
export function sidesLeft(){return G.twist==='teams'?living().size:aliveList().length;}
/* the end of the round: best team first, each player's place set to that of their team. Teams share
   a place, and the next one comes after all of them, so with 3 against 3 it is 1 1 1 4 4 4 */
export function teamOrder(){
  var by=new Map();
  partList().forEach(function(p){
    var t=by.get(p.team)||{l:[],up:0,last:99};by.set(p.team,t);
    t.l.push(p);if(p.alive)t.up++;else t.last=Math.min(t.last,p.place);   /* place = how many were left when they went out */
  });
  var out=[];
  Array.from(by.values()).sort(function(a,b){return b.up-a.up||a.last-b.last;}).forEach(function(t){
    var place=out.length+1;
    t.l.sort(function(a,b){return b.alive-a.alive||a.place-b.place;}).forEach(function(p){out.push(p);});
    t.l.forEach(function(p){p.place=place;});
  });
  return out;
}

/* Whose eyes I look through: my own, or once I am out those of the teammate I watch, so that nobody
   can spy for their team. null = I see everything */
export function viewer(){
  var m=me();
  if(!m)return null;
  if(m.alive&&!m.spec)return m;
  var w=players.get(G.camTarget);
  if(mates(m,w)&&w.alive)return w;
  return matesAlive()[0]||null;
}
export function matesAlive(){var m=me();return aliveList().filter(function(p){return mates(m,p);});}

/* ---- words on screen ---- */
export function teamName(p){var t=teamOf(p);return t<0?'':TEAMS[t].name;}
export function teamSay(){
  var m=me(),l=partList().filter(function(p){return mates(m,p);}).map(function(p){return p.name;});
  if(G.phase==='results')return 'The '+teamName(partList().find(function(p){return p.place===1;}))+' team wins';
  if(!teamName(m))return 'The last team standing wins';
  return 'You are '+teamName(m)+' with '+(l.length>1?l.slice(0,-1).join(', ')+' and ':'')+l[l.length-1];
}
/* in the place of the clock; '' in any other round */
export function teamScore(){
  if(G.twist!=='teams')return '';
  var all=Array.from(new Set(partList().map(teamOf))),mine=teamOf(me());
  if(all.length!==2){var n=living().size;return n+(n===1?' TEAM':' TEAMS');}
  if(mine>=0)all.sort(function(a,b){return (b===mine)-(a===mine);});
  return all.map(function(t){return aliveList().filter(function(p){return teamOf(p)===t;}).length;}).join(' VS ');
}
