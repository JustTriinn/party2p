/* party2p — COLOR CRAZE (mode key craze)
   The floor is 4 big squares, each in its own colour. A colour is called, everyone runs to
   that square, and the other three drop. Then all four come back with the colours swapped
   around and less time to run, until one bean is left. A block in the middle keeps anyone
   from waiting where all four meet.
   It uses the TNT Run grid (GRID, G.tiles): false = no floor there right now.
   G.cz = {n: floors so far, ph: 0 look, 1 run, 2 dropped, t: seconds left of ph,
   T: how long ph is, f: one digit per square, its colour in CRAZE, c: called colour or -1}.
   Only the host draws floors and keeps the beat; every change goes out as a craze event,
   with the seconds as s: t is the message type. */
import {DIFFS,GRID,NT} from './constants.js';
import {pick,clamp,$,setText,setStyle} from './utils.js';
import {S,G,CAM,me,aliveList} from './state.js';
import {netEvent} from './net.js';
import {eliminate} from './match.js';
import {tileXZ} from './world.js';
import {A} from './audio.js';

/* ink = readable text on it */
export const CRAZE=[
  {name:'RED',col:'#e0262f',ink:'#ffffff'},{name:'BLUE',col:'#1c49dc',ink:'#ffffff'},
  {name:'YELLOW',col:'#ffdc1f',ink:'#20130a'},{name:'GREEN',col:'#1f9d3f',ink:'#ffffff'}];
export const CRAZE_BLOCK=1.5;    /* half the width of the block in the middle */
export const CRAZE_DEEP=-9;      /* fallen this far: out */
const DOWN=1.9;                  /* seconds the other squares are gone; a fall to CRAZE_DEEP takes .9 */

/* tiles along one side */
export function crazeGrid(players){return players>8?18:14;}
/* seconds to run on floor n (0 = the first). It never stops shrinking, so a round always ends */
export function crazeTime(n){var c=DIFFS[S.diff].craze;return Math.max(.45,c.run-c.less*n);}
function lookTime(n){return Math.max(.6,1.5-.09*n);}

/* which of the four squares tile k belongs to */
export function crazeSquare(k){var h=GRID/2;return (((k/GRID)|0)>=h?2:0)+(k%GRID>=h?1:0);}
/* solid sides of the block in the middle */
export function crazeWall(p){
  var r=CRAZE_BLOCK+.35,x=Math.abs(p.x),z=Math.abs(p.z);
  if(x>=r||z>=r)return;
  if(x>z)p.x=p.x<0?-r:r;else p.z=p.z<0?-r:r;
}
var plan=-1;      /* the colour this floor will call: known to the host only until then */
function drawFloor(){
  var a=[0,1,2,3];
  for(var i=3;i>0;i--){var j=(Math.random()*(i+1))|0,v=a[i];a[i]=a[j];a[j]=v;}
  plan=pick(a);
  return a.join('');
}
/* goes out with the round event, so that the first floor is there during the countdown */
export function crazeFirst(){return drawFloor();}
export function crazeStart(f){
  G.cz={n:0,ph:0,t:1.2,T:1.2,f:f,c:-1};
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
  else if(z.ph===1)netEvent('craze',{ph:2,s:DOWN});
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
    var p=me();if(p&&p.alive&&!p.spec)CAM.shake=Math.max(CAM.shake,.35);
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
  return 'Floor '+(z.n+1)+' · '+(z.ph===0?'Get ready…':z.ph===1?'Run to '+CRAZE[z.c].name+'!':'Stay on '+CRAZE[z.c].name+'!');
}
