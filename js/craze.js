/* party2p — COLOR CRAZE (mode key craze)
   The floor is 16 squares, 4 by 4 (SIDE), in four colours: four squares of each (SAME). A colour
   is called, everyone runs to one of its squares, and the rest drop. Then all of them come back
   with new colours in new places and less time to run, until one bean is left.
   It uses the TNT Run grid (GRID, G.tiles): false = no floor there right now.
   G.cz = {n: floors so far, ph: 0 look, 1 run, 2 dropped, t: seconds left of ph,
   T: how long ph is, f: one digit per square, its colour in CRAZE, c: called colour or -1}.
   Only the host draws floors and keeps the beat; every change goes out as a craze event,
   with the seconds as s: t is the message type. */
import {DIFFS,GRID,NT,TILE} from './constants.js';
import {pick,clamp,$,setText,setStyle} from './utils.js';
import {S,G,CAM,me,aliveList} from './state.js';
import {netEvent} from './net.js';
import {eliminate} from './match.js';
import {tileXZ} from './world.js';
import {A} from './audio.js';

/* ink = readable text on it */
export const CRAZE=[
  {name:'RED',col:'#e0262f',ink:'#ffffff'},{name:'BLUE',col:'#1c49dc',ink:'#ffffff'},
  {name:'YELLOW',col:'#ffdc1f',ink:'#20130a'},{name:'GREEN',col:'#1f9d3f',ink:'#ffffff'},
  {name:'PURPLE',col:'#7a26c9',ink:'#ffffff'},{name:'ORANGE',col:'#ff7a0c',ink:'#20130a'}];
export const CRAZE_DEEP=-9;      /* fallen this far: out */
/* squares along one side, and squares of each colour. SIDE*SIDE/SAME colours are in play at
   once, so that must be a whole number and CRAZE must have as many */
const SIDE=4,SAME=4;
export const SQUARES=SIDE*SIDE;

/* tiles along one side, a multiple of SIDE */
export function crazeGrid(players){return players>8?16:12;}
/* seconds to run on floor n (0 = the first): each floor takes its share off the one before.
   The pause to look and the time the squares are gone shrink along with it */
export function crazeTime(n){var c=DIFFS[S.diff].craze;return Math.max(.35,c.run*Math.pow(1-c.less,n));}
function downTime(n){return +Math.max(1.15,1.6-.05*n).toFixed(2);}
function lookTime(n){return Math.max(.4,1.4*Math.pow(.9,n));}

/* metres along one side of a square, and the middle of square q */
export function crazeSide(){return GRID*TILE/SIDE;}
export function crazeMid(q){var s=crazeSide();var o=(SIDE-1)/2;return [(((q/SIDE)|0)-o)*s,(q%SIDE-o)*s];}
/* which of the squares tile k belongs to */
export function crazeSquare(k){var n=GRID/SIDE;return Math.floor(((k/GRID)|0)/n)*SIDE+Math.floor(k%GRID/n);}
var plan=-1;      /* the colour this floor will call: known to the host only until then */
function shuffle(a){
  for(var i=a.length-1;i>0;i--){var j=(Math.random()*(i+1))|0,v=a[i];a[i]=a[j];a[j]=v;}
  return a;
}
/* I am the host from now on, and the old one had not said which colour comes next */
export function crazeTakeOver(){if(G.cz&&G.cz.ph===0)plan=+pick(G.cz.f.split(''));}
/* no two squares that share a side get the same colour (corners may touch). Filled one square
   at a time, stepping back out of dead ends, with a limit on the tries */
function drawFloor(){
  var a=shuffle(CRAZE.map(function(c,i){return i;})).slice(0,SQUARES/SAME),f=[];
  var left=a.map(function(){return SAME;}),tries=2000;
  function fill(q){
    if(q===SQUARES)return true;
    if(--tries<0)return false;
    /* each colour as often as it is still left, so the ones with most left go first more often */
    var pool=[],seen={};
    left.forEach(function(n,i){for(var j=0;j<n;j++)pool.push(i);});
    return shuffle(pool).some(function(i){
      var c=a[i];
      if(seen[i]||(q%SIDE&&f[q-1]===c)||(q>=SIDE&&f[q-SIDE]===c))return false;
      seen[i]=true;f[q]=c;left[i]--;
      if(fill(q+1))return true;
      left[i]++;f.length=q;
      return false;
    });
  }
  /* last resort: the colours in turn, over every other square first */
  if(!fill(0))for(var k=0,n=0;k<2;k++)for(var q=0;q<SQUARES;q++)
    if((((q/SIDE)|0)+q%SIDE)%2===k)f[q]=a[(n++/SAME)|0];
  plan=pick(a);
  return f.join('');
}
/* goes out with the round event, so that the first floor is there during the countdown */
export function crazeFirst(){return drawFloor();}
export function crazeStart(f){
  G.cz={n:0,ph:0,t:1.2,T:1.2,f:f,c:-1};G.tiles.fill(true);
}
/* metres from p to the closest standing tile */
function toFloor(p){
  var d=1e9;
  G.tiles.forEach(function(v,k){if(v){var q=tileXZ((k/GRID)|0,k%GRID);d=Math.min(d,Math.max(Math.abs(q[0]-p.x),Math.abs(q[1]-p.z)));}});
  return d;
}

/* ---- rules (host) ---- */
export function crazeHost(){
  var z=G.cz;if(!z)return;
  /* those who fall together: whoever was farthest from safety is out first. The last one
     standing has won, even if they are on their way down as well */
  var down=aliveList().filter(function(p){return p.y<CRAZE_DEEP;}).map(function(p){return [p,toFloor(p)];});
  down.sort(function(a,b){return b[1]-a[1];}).forEach(function(q){
    if(!(G.ending>0)&&(G.starters<2||aliveList().length>1))eliminate(q[0],'color');
  });
  if(z.t>0||G.ending>0)return;
  if(z.ph===0)netEvent('craze',{ph:1,c:plan,s:+crazeTime(z.n).toFixed(2)});
  else if(z.ph===1)netEvent('craze',{ph:2,s:downTime(z.n)});
  else netEvent('craze',{ph:0,n:z.n+1,s:+lookTime(z.n+1).toFixed(2),f:drawFloor()});
}
/* everywhere */
export function crazeEvent(d){
  var z=G.cz;if(!z)return;
  z.ph=d.ph;z.t=z.T=d.s;
  if(d.ph===0){
    z.n=d.n;z.f=d.f;z.c=-1;G.tiles.fill(true);A.sfx('switch');
  }else if(d.ph===1){z.c=d.c;beat=9;A.sfx('tag');}
  else{
    for(var k=0;k<NT;k++)G.tiles[k]=crazeSafe(k);
    A.sfx('crumble');A.sfx('hurt');
    var p=me();if(p&&p.alive&&!p.spec){
      CAM.shake=Math.max(CAM.shake,.35);
      /* standing on the right color: a short, happy sound, so you know before you look */
      if(p.y>-.5&&toFloor(p)<=TILE/2)A.later(function(){A.sfx('safe');},150);
    }
  }
}
/* every machine counts down by itself between the events */
var beat=9;
export function crazeTick(dt){
  var z=G.cz;if(!z||G.phase!=='play')return;
  z.t-=dt;
  if(z.ph!==1)return;
  /* three quick ticks at the end, so you can hear it coming */
  var b=Math.ceil(z.t/.3);
  if(b<beat&&b<=3&&b>0)A.sfx('count');
  beat=Math.min(beat,b);
}
export function crazeSafe(k){return !!G.cz&&+G.cz.f[crazeSquare(k)]===G.cz.c;}

/* ---- on screen ---- */
export function crazeHud(){
  var z=G.mode==='craze'&&G.cz,box=$('crazeCall'),on=!!z&&G.phase==='play'&&z.ph>0;
  box.classList.toggle('on',on);
  if(!z)return null;
  if(on){
    var c=CRAZE[z.c];
    setText(box.firstChild,c.name);
    setStyle(box,'background',c.col);setStyle(box,'color',c.ink);
    setStyle(box.lastChild,'transform','scaleX('+(z.ph===1?clamp(z.t/z.T,0,1):0).toFixed(3)+')');
    box.classList.toggle('held',z.ph===2);
  }
  return 'Floor '+(z.n+1)+' · '+(z.ph===0?crazeTime(z.n).toFixed(1)+' s to run':z.ph===1?'Run to '+CRAZE[z.c].name+'!':'Stay on '+CRAZE[z.c].name+'!');
}
