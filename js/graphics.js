/* party2p — graphics module: the player's graphics options
   Holds the options, remembers them in this browser and applies them live. AUTO
   starts high and steps down by itself on a slow device; picking a preset or
   touching any single option turns that off. */
import {isTouch} from './utils.js';
import {renderer,scene,camera,key,Post,setResolution} from './renderer.js';
import {sea,embers} from './decor.js';
import {seaReflect,seaReflections} from './sky.js';

/* res = share of full sharpness; aa = edge samples; shadow = map size, 0 for none;
   ao = contact shading; rays = sun shafts; refl = islands mirrored in the sea */
export const PRESETS={
  low:   {res:.6, aa:0,shadow:0,   ao:0,bloom:0,rays:0,refl:0,embers:0},
  medium:{res:.8, aa:2,shadow:1024,ao:0,bloom:1,rays:0,refl:0,embers:1},
  high:  {res:1,  aa:4,shadow:2048,ao:1,bloom:1,rays:1,refl:0,embers:1},
  ultra: {res:1,  aa:4,shadow:4096,ao:1,bloom:1,rays:1,refl:1,embers:1}
};
/* the steps AUTO walks down, best first; phones start at the second */
const COARSE=isTouch(),KEY='party2p.gfx';
const AUTO=[PRESETS.high,PRESETS.medium].concat(COARSE?Object.assign({},PRESETS.medium,{res:.65}):[],PRESETS.low,Object.assign({},PRESETS.low,{res:.45}));
const SOFTER=COARSE?2:-1;   /* phones first give up only some sharpness, and keep shadows and smooth edges */

export const GFX={preset:'auto',bright:1,fps:0,o:null};
var level=COARSE?1:0,applied={};

function valid(o){
  var out={},base=PRESETS.high;
  if(!o||typeof o!=='object')return null;
  var ok={aa:[0,2,4],shadow:[0,1024,2048,4096]};
  for(var k in base){
    var v=+o[k];
    if(k==='res'){if(!(v>=.4&&v<=1))v=base.res;}
    else if((ok[k]||[0,1]).indexOf(v)<0)v=base[k];
    out[k]=v;
  }
  return out;
}
function save(){try{localStorage.setItem(KEY,JSON.stringify({preset:GFX.preset,bright:GFX.bright,fps:GFX.fps,o:GFX.o}));}catch(e){}}
(function(){
  var d=null;
  try{d=JSON.parse(localStorage.getItem(KEY)||'null');}catch(e){}
  if(d&&(PRESETS[d.preset]||d.preset==='custom'))GFX.preset=d.preset;
  if(d){GFX.fps=d.fps?1:0;if(d.bright>=.6&&d.bright<=1.5)GFX.bright=+d.bright;}
  GFX.o=GFX.preset==='custom'?valid(d.o)||Object.assign({},PRESETS.high):Object.assign({},PRESETS[GFX.preset]||AUTO[level]);
  apply();
})();

function apply(){
  var o=GFX.o;
  Post.gain=GFX.bright;Post.fx={ao:!!o.ao,rays:!!o.rays,bloom:!!o.bloom};
  if(applied.res!==o.res)setResolution(o.res);
  if(applied.aa!==o.aa)Post.setSamples(o.aa);
  if(applied.shadow!==o.shadow){
    key.castShadow=o.shadow>0;
    if(o.shadow){
      var n=Math.min(o.shadow,renderer.capabilities.maxTextureSize);
      key.shadow.mapSize.set(n,n);
      if(key.shadow.map){key.shadow.map.dispose();key.shadow.map=null;}
    }
  }
  if(applied.refl!==o.refl)seaReflections(!!o.refl);
  embers.userData.on=!!o.embers;
  applied=Object.assign({},o);
}
Post.before=function(){if(GFX.o.refl&&sea.visible)seaReflect(renderer,scene,camera,sea);};

export function setPreset(p){
  GFX.preset=p;
  if(p==='auto'){level=COARSE?1:0;restart();}
  GFX.o=Object.assign({},p==='auto'?AUTO[level]:PRESETS[p]);
  apply();save();
}
export function setOption(k,v){
  if(k==='bright'||k==='fps')GFX[k]=v;
  else{GFX.o[k]=v;GFX.preset='custom';}
  apply();save();
}

/* ---------------- AUTO ----------------
   If the last couple of seconds averaged under 50 fps, go one step down. A step
   that does not help (a phone capped at 30 fps, say) is undone and the search
   stops, so nobody loses looks for nothing. */
var sum=0,n=0,before=0,from=0,done=false;
function restart(){sum=n=before=0;done=false;}
/* nothing left to find out for now: the menus may draw fewer frames */
export function settled(){return GFX.preset!=='auto'||done||calm;}
var calm=false;
function step(l){level=l;GFX.o=Object.assign({},AUTO[l]);apply();}
export function watchQuality(dt){
  if(GFX.preset!=='auto'||done||document.hidden)return;
  if(dt>.25){sum=n=0;return;} /* loading hitch or a tab switch, not a slow device */
  sum+=dt;n++;
  if(sum<2.5)return;
  var avg=sum/n;sum=n=0;
  if(before){
    if(avg>before*.92){
      if(level===SOFTER){step(level+1);return;}   /* perhaps it is not the pixels: try without shadows too */
      step(from);done=true;return;
    }
    before=0;
  }
  calm=avg<=1/50;
  if(!calm){
    if(level>=AUTO.length-1){done=true;return;}
    before=avg;from=level;step(level+1);
  }
}
