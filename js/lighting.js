/* party2p — lighting module
   One low sun, light from the sky itself, and shadows fitted to the arena.
   The sky is captured into small environment maps once at start-up, so every
   surface is lit by the colours really around it (pink-gold towards the sun,
   blue overhead, orange from below in the lava modes) instead of a flat fill. */
import {MAP,GRID,TILE,PAL} from './constants.js';
import {lin,clamp} from './utils.js';
import {renderer,scene,camera,key,hemi,potatoLight,Post} from './renderer.js';
import {TRACK_Z0} from './course.js';
import {addSky,SUN,uDay} from './sky.js';
import {embers,isles} from './decor.js';
import {G,IN,players} from './state.js';
import {isDark} from './twist.js';
import {tagMap} from './potato-map.js';

function capture(floor,strength,day){
  var s=new THREE.Scene(),gen=new THREE.PMREMGenerator(renderer),was=uDay.value;
  uDay.value=day||1;addSky(s);
  var g=new THREE.Mesh(new THREE.CircleGeometry(400,32),new THREE.MeshBasicMaterial({color:lin(floor).multiplyScalar(strength),fog:false}));
  g.rotation.x=-Math.PI/2;g.position.y=-3;s.add(g);
  var tex=gen.fromScene(s,.03,.1,900).texture;
  gen.dispose();uDay.value=was;return tex;
}
var env={};
/* follow = the arena is longer than the shadow map, so it slides along with the view */
var follow='',tx=0,tz=0,volcano='';
export function setLighting(mode){
  var lava=mode==='lava'||mode==='tile',night=isDark()&&mode==='freeze',k=lava?'lava':night?'night':'day';
  if(!env[k])env[k]=night?capture('#5a6a9a',.02,.045):lava?capture('#ff7a2e',.75):capture('#c7a88e',.62);
  scene.environment=env[k];
  volcano=lava?mode:'';
  hemi.color.copy(lin('#a9c4f2'));hemi.groundColor.copy(lin(lava?'#c4502a':'#6b5548'));
  hemi.intensity=lava?.34:.28;
  key.color.copy(lin(lava?'#ffc18a':'#ffd09a'));key.intensity=lava?2.3:2.75;
  scene.fog.color.copy(lin(lava?'#d98a6a':MAP.haze));
  lightsOut(night);
  var r=mode==='race'?54:mode==='hill'?30:mode==='royale'?40:mode==='lava'||mode==='freeze'?34:mode==='tile'||mode==='craze'?GRID*TILE*.75+3:mode==='tag'?tagMap.half*1.5+.5:21,c=key.shadow.camera;
  c.left=-r;c.right=r;c.top=r;c.bottom=-r;c.near=1;c.far=150;c.updateProjectionMatrix();
  follow=mode==='freeze'||mode==='royale'?mode:'';tx=0;tz=mode==='freeze'?TRACK_Z0+10:0;
  aim(mode==='lava'?8:0);
}
/* LIGHTS OUT, a twist round of RED LIGHT: night, with the signal lamps, the glowing edges and a
   lamp over whoever you play or watch, enough to see where to put your feet. On red the whole
   track is washed in red. */
var NIGHT=[lin('#5f7fd0'),lin(PAL.amber),lin(PAL.red)],WASH=[.10,.22,.75],dark=false,lampWas=null;
function lightsOut(on){
  if(!lampWas)lampWas={c:potatoLight.color.clone(),d:potatoLight.distance};
  if(dark&&!on)potatoLight.intensity=0;
  dark=on;Post.dark=on;uDay.value=on?.045:1;isles.visible=!on;
  potatoLight.color.copy(on?lin('#ffe2b8'):lampWas.c);potatoLight.distance=on?17:lampWas.d;
  if(!on)return;
  key.color.copy(lin('#8fa8ff'));key.intensity=.16;
  scene.fog.color.copy(lin('#0a0d1c'));
  hemi.color.copy(NIGHT[0]);hemi.groundColor.copy(lin('#141a33'));hemi.intensity=WASH[0];
}
function nightTick(){
  var k=clamp(IN.dtGlobal*9,0,1),p=players.get(G.camTarget);
  hemi.color.lerp(NIGHT[G.ph],k);hemi.intensity+=(WASH[G.ph]-hemi.intensity)*k;
  potatoLight.intensity=p?2.1:0;
  if(p)potatoLight.position.set(p.rx,p.ry+4.2,p.rz+1.5);
}
function aim(y){
  key.target.position.set(tx,y,tz);
  key.position.copy(SUN).multiplyScalar(70).add(key.target.position);
}
export function updateLighting(){
  if(dark)nightTick();
  embers.visible=!!(volcano&&embers.userData.on);
  if(embers.visible){embers.material.uniforms.uBase.value=volcano==='lava'?G.lavaH:-7;embers.material.uniforms.uPx.value=renderer.domElement.height;}
  if(!follow)return;
  if(follow==='royale'){
    /* centred a little ahead of where you look; coarse steps for the same reason as below */
    var e=camera.matrixWorld.elements,x=Math.round((camera.position.x-e[8]*22)/4)*4,q=Math.round((camera.position.z-e[10]*22)/4)*4;
    if(x!==tx||q!==tz){tx=x;tz=q;aim(2);}
    return;
  }
  /* whole-metre steps keep shadow edges from crawling as the view moves */
  var z=Math.max(TRACK_Z0+10,Math.round(camera.position.z/4)*4+10);
  if(z!==tz){tz=z;aim(0);}
}
