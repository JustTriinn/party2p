/* party2p — utils module (split from the original single-file build) */

export function clamp(v,a,b){return v<a?a:(v>b?b:v);}
export function lerp(a,b,t){return a+(b-a)*t;}
/* degrees to turn from a to b, the short way round: -180 to 180 */
export function turnTo(a,b){return ((b-a+540)%360+360)%360-180;}
export function angLerp(a,b,t){return a+turnTo(a,b)*t;}
export function rnd(a,b){return a+Math.random()*(b-a);}
export function pick(a){return a[(Math.random()*a.length)|0];}
/* a copy in random order, every order equally likely (sorting by chance is not) */
export function shuffled(a,rng){
  a=a.slice();rng=rng||Math.random;
  for(var i=a.length-1;i>0;i--){var j=(rng()*(i+1))|0,t=a[i];a[i]=a[j];a[j]=t;}
  return a;
}
export function $(id){return document.getElementById(id);}
export function now(){return performance.now()/1000;}
var coarse=matchMedia('(pointer:coarse)');
/* a phone or tablet: thumbs instead of mouse and keys */
export function isTouch(){return coarse.matches;}
/* For text and styles set every frame: writing the same value again still costs the
   browser a layout, so only changes go through. Every write to that text or style
   must then use these. */
export function setText(e,v){if(e.shownText!==v)e.textContent=e.shownText=v;}
export function setStyle(e,prop,v){
  var c=e.shownStyle||(e.shownStyle={});
  if(c[prop]!==v)e.style[prop]=c[prop]=v;
}
export function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;}
export function lin(hex){return new THREE.Color(hex).convertSRGBToLinear();}
/* deterministic PRNG (mulberry32) — used for seeded procedural level generation */
export function mulberry32(a){
  return function(){
    a|=0;a=a+0x6D2B79F5|0;
    var t=Math.imul(a^a>>>15,1|a);
    t=t+Math.imul(t^t>>>7,61|t)^t;
    return((t^t>>>14)>>>0)/4294967296;
  };
}
/* ---- what stands on a map ---- */
/* Which things are close to a spot, so that a step looks at a few and not at all of them.
   lists = {name: things}, each thing with x, z and its size: w and d, or r. The answer is a
   function (x,z) that gives the same names with only the things within `pad` metres, in the
   same order. */
export function nearby(lists,pad){
  var S=4,names=Object.keys(lists),half=0,none={},cells=[],n;
  function rx(o){return (o.r||o.w/2)+pad;}
  function rz(o){return (o.r||o.d/2)+pad;}
  names.forEach(function(k){
    none[k]=[];
    lists[k].forEach(function(o){half=Math.max(half,Math.abs(o.x)+rx(o),Math.abs(o.z)+rz(o));});
  });
  n=2*Math.ceil(half/S+1);
  function at(v){return Math.floor(v/S)+n/2;}
  names.forEach(function(k){
    lists[k].forEach(function(o){
      for(var j=at(o.z-rz(o));j<=at(o.z+rz(o));j++)for(var i=at(o.x-rx(o));i<=at(o.x+rx(o));i++){
        var c=cells[j*n+i];
        if(!c){c=cells[j*n+i]={};names.forEach(function(q){c[q]=[];});}
        c[k].push(o);
      }
    });
  });
  return function(x,z){
    var i=at(x),j=at(z);
    return i>=0&&j>=0&&i<n&&j<n&&cells[j*n+i]||none;
  };
}
/* how far a ray gets, at most max, before it meets one of the boxes {x,z,w,d,y0,y1} */
export function rayBoxes(boxes,ox,oy,oz,dx,dy,dz,max){
  var best=max,i,o,t0,t1,a,b;
  for(i=0;i<boxes.length;i++){
    o=boxes[i];t0=0;t1=best;
    if(Math.abs(dx)>1e-7){a=(o.x-o.w/2-ox)/dx;b=(o.x+o.w/2-ox)/dx;t0=Math.max(t0,Math.min(a,b));t1=Math.min(t1,Math.max(a,b));}
    else if(Math.abs(ox-o.x)>o.w/2)continue;
    if(t0>t1)continue;
    if(Math.abs(dz)>1e-7){a=(o.z-o.d/2-oz)/dz;b=(o.z+o.d/2-oz)/dz;t0=Math.max(t0,Math.min(a,b));t1=Math.min(t1,Math.max(a,b));}
    else if(Math.abs(oz-o.z)>o.d/2)continue;
    if(t0>t1)continue;
    if(Math.abs(dy)>1e-7){a=(o.y0-oy)/dy;b=(o.y1-oy)/dy;t0=Math.max(t0,Math.min(a,b));t1=Math.min(t1,Math.max(a,b));}
    else if(oy<o.y0||oy>o.y1)continue;
    if(t0<=t1&&t0<best)best=t0;
  }
  return best;
}
