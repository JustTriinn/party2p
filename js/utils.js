/* party2p — utils module (split from the original single-file build) */

export function clamp(v,a,b){return v<a?a:(v>b?b:v);}
export function lerp(a,b,t){return a+(b-a)*t;}
export function angLerp(a,b,t){return a+(((b-a+540)%360)-180)*t;}
export function rnd(a,b){return a+Math.random()*(b-a);}
export function pick(a){return a[(Math.random()*a.length)|0];}
export function $(id){return document.getElementById(id);}
export function now(){return performance.now()/1000;}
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
