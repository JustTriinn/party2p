/* party2p — mouse look while the mouse is caught, without false jumps.
   Chrome and its relatives (Edge, Opera) sometimes report one movement of about half the
   window that the hand never made, which spins the view. A hand speeds up and slows down
   over several reports, so a big jump out of nowhere waits for the next report: if that
   goes on the same way both count, otherwise the jump is thrown away. */
import {IN} from './state.js';

var BIG=250,         /* smaller reports always count at once */
    FRAME=.017,      /* s: after a slow frame one report holds more movement */
    STALE=.1;        /* s: a report older than this says nothing about the next */
var at=-9,parts=null,px=0,py=0,pt=-9,hx=0,hy=0,ht=-9;   /* the last report that counted, and the one waiting */
export var dropped={n:0,last:null};    /* for the console: __p2p.mouse */

export function mouseReset(){IN.lastMX=IN.lastMY=px=py=hx=hy=0;at=pt=ht=-9;parts=null;}
function count(x,y,t){IN.lastMX+=x;IN.lastMY+=y;px=x;py=y;pt=t;}
/* x, y in pixels, t in seconds */
export function mouseMoved(x,y,t){
  var gap=Math.min(t-at,t-IN.frameAt);at=t;
  if(!x&&!y)return;
  var l=Math.hypot(x,y);
  if(hx||hy){
    var h=Math.hypot(hx,hy);
    if(t-ht<STALE&&x*hx+y*hy>.5*l*h&&l>h*.2)count(hx,hy,ht);
    else{dropped.n++;dropped.last=[hx,hy];}
    hx=hy=0;
  }
  if(l>BIG*Math.max(1,gap/FRAME)){
    var p=t-pt<STALE?Math.hypot(px,py):0;
    if(l>p*3||x*px+y*py<0){hx=x;hy=y;ht=t;return;}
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
