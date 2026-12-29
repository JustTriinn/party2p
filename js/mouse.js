/* party2p — mouse look while the mouse is caught, without false jumps.
   Chrome and its relatives (Edge, Opera) sometimes report one movement of about half the
   window that the hand never made, which spins the view. A hand speeds up and slows down
   over several reports, so a big jump out of nowhere waits for the next ones: if they go
   on the same way for SURE seconds all of it counts, otherwise it is thrown away.
   Raw mouse input avoids the false jumps altogether, see mouseLock. */
import {IN,S} from './state.js';
import {canvas} from './renderer.js';

var BIG=250,         /* smaller reports always count at once */
    FRAME=.017,      /* s: after a slow frame one report holds more movement */
    SURE=.012,       /* s: false jumps can come a few in a row, but not for this long */
    STALE=.1;        /* s: a report older than this says nothing about the next */
var at=-9,parts=null,px=0,py=0,pt=-9,held=[];   /* the last report that counted, and the ones waiting */
export var dropped={n:0,last:null,raw:false};    /* for the console: __p2p.mouse */

export function mouseReset(){IN.lastMX=IN.lastMY=px=py=0;held=[];at=pt=-9;parts=null;}
function count(x,y,t){IN.lastMX+=x;IN.lastMY+=y;px=x;py=y;pt=t;}
/* x, y in pixels, t in seconds */
export function mouseMoved(x,y,t){
  var gap=Math.min(t-at,t-IN.frameAt);at=t;
  if(!x&&!y)return;
  var l=Math.hypot(x,y);
  if(held.length){
    var q=held[held.length-1],h=Math.hypot(q[0],q[1]);
    if(t-q[2]<STALE&&x*q[0]+y*q[1]>.5*l*h&&l>h*.2){
      held.push([x,y,t]);
      if(t-held[0][2]>=SURE){held.forEach(function(o){count(o[0],o[1],o[2]);});held=[];}
      return;
    }
    dropped.n+=held.length;dropped.last=[q[0],q[1]];held=[];
    /* this browser and mouse do it: from now on without them, unless raw input is off */
    if(dropped.n>1&&S.raw===2)mouseLock();
  }
  if(l>BIG*Math.max(1,gap/FRAME)){
    var p=t-pt<STALE?Math.hypot(px,py):0;
    if(l>p*3||x*px+y*py<0){held=[[x,y,t]];return;}
  }
  count(x,y,t);
}
/* The browser joins all reports of a frame into one, 130 of them with an 8000 Hz mouse.
   The pointermove just before each mousemove still has them one by one, which makes a
   false one easy to see. Only used when they add up to the same movement. */
export function mouseParts(e){parts=e.getCoalescedEvents?e.getCoalescedEvents():null;}
export function mouseEvent(e){
  var l=parts,x=e.movementX||0,y=e.movementY||0,sx=0,sy=0;parts=null;
  if(l&&l.length>1){
    l.forEach(function(q){sx+=q.movementX;sy+=q.movementY;});
    if(Math.abs(sx-x)<2&&Math.abs(sy-y)<2){l.forEach(function(q){mouseMoved(q.movementX,q.movementY,q.timeStamp/1000);});return;}
  }
  mouseMoved(x,y,e.timeStamp/1000);
}
/* Catch the mouse. Raw input takes the movement straight from the mouse, without the
   Windows pointer speed and acceleration. S.raw: 0 never, 1 always, 2 only once false jumps
   were seen. Asking again while the mouse is caught switches over without letting go of it. */
export function mouseLock(){
  if(!canvas.requestPointerLock)return;
  var raw=dropped.raw!=='unsupported'&&(S.raw===1||(S.raw===2&&dropped.n>1)),caught=document.pointerLockElement===canvas;
  if(caught&&raw===(dropped.raw===true))return;
  function plain(){if(dropped.raw===true)dropped.raw=false;try{var q=canvas.requestPointerLock();if(q&&q.catch)q.catch(function(){});}catch(e){}}
  if(!raw){plain();return;}
  try{
    var p=canvas.requestPointerLock({unadjustedMovement:true});
    dropped.raw=true;
    if(p&&p.catch)p.catch(function(e){
      dropped.raw=e.name==='NotSupportedError'?'unsupported':false;
      if(e.name==='NotSupportedError'&&document.pointerLockElement!==canvas)plain();
    });
  }catch(e){plain();}
}
