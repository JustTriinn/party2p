/* party2p — sky module: sunset dome, the sea below the arenas and drifting time */
import {MAP} from './constants.js';
import {lin} from './utils.js';
import {noiseTex} from './surfaces.js';

/* shared by every animated surface; loop.js advances it once a frame */
export const uTime={value:0};
/* how bright the sky, the clouds and the sea are: less in a LIGHTS OUT round, see lighting.js */
export const uDay={value:1};
/* direction to the sun: the light, the disc in the sky and its glint on the sea
   all use this one */
export const SUN=new THREE.Vector3(26,16,16).normalize();
var haze=lin(MAP.haze);

export function addSky(scene){
  var mat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,
    uniforms:{uTime:uTime,uDay:uDay,uNoise:{value:noiseTex()},uSun:{value:SUN},cHaze:{value:haze},
      cLow:{value:lin('#e98f8d')},cMid:{value:lin('#7f79b4')},cHigh:{value:lin('#3567a6')},cTop:{value:lin('#14365f')}},
    vertexShader:'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader:[
      'uniform float uTime,uDay; uniform sampler2D uNoise; uniform vec3 uSun,cHaze,cLow,cMid,cHigh,cTop; varying vec3 vD;',
      'void main(){',
      '  vec3 d=normalize(vD); float h=max(d.y,0.0);',
      '  vec3 c=mix(cHaze,cLow,smoothstep(0.0,.10,h));',
      '  c=mix(c,cMid,smoothstep(.07,.27,h)); c=mix(c,cHigh,smoothstep(.22,.52,h)); c=mix(c,cTop,smoothstep(.48,1.0,h));',
      '  float s=max(dot(d,uSun),0.0);',
      '  c+=vec3(1.0,.42,.16)*(pow(s,6.0)*.16+pow(s,60.0)*.35);',
      /* high streaky cloud, lit pink from the sun side */
      '  vec2 p=d.xz/(d.y+.22);',
      '  float n=texture2D(uNoise,p*vec2(.10,.16)+uTime*.0009).r*.65+texture2D(uNoise,p*vec2(.27,.41)-uTime*.0006).r*.35;',
      '  float cl=smoothstep(.50,.74,n)*smoothstep(.05,.22,d.y);',
      '  c=mix(c,mix(vec3(.62,.42,.55),vec3(1.0,.62,.42),pow(s,2.0)),cl*.5);',
      '  c+=vec3(3.2,2.1,1.1)*smoothstep(.9982,.9989,s);',
      '  gl_FragColor=vec4(c*uDay,1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <encodings_fragment>',
      '}'].join('\n')});
  var dome=new THREE.Mesh(new THREE.SphereGeometry(420,32,20),mat);
  dome.renderOrder=2; /* last, so only the sky still showing is shaded */
  scene.add(dome);
}
var refU=null;
export function addSea(scene){
  var mat=new THREE.ShaderMaterial({fog:false,
    uniforms:{uTime:uTime,uDay:uDay,uNoise:{value:noiseTex()},uSun:{value:SUN},cHaze:{value:haze},
      tRef:{value:null},uRef:{value:0},uRefM:{value:new THREE.Matrix4()},
      cDeep:{value:lin('#0c4a5e')},cLit:{value:lin('#2f98a0')}},
    vertexShader:'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader:[
      'uniform float uTime,uDay; uniform sampler2D uNoise; uniform vec3 uSun,cHaze,cDeep,cLit; uniform sampler2D tRef; uniform float uRef; uniform mat4 uRefM; varying vec3 vW;',
      'void main(){',
      '  vec2 p=vW.xz; float t=uTime;',
      '  float a=texture2D(uNoise,p*.012+vec2(t*.004,t*.002)).r;',
      '  vec2 q=p+(a-.5)*9.0;',
      '  float w=texture2D(uNoise,q*.022+vec2(t*.006,-t*.004)).g;',
      '  float w2=texture2D(uNoise,q*.047-vec2(t*.007,t*.003)).g;',
      '  vec3 toC=cameraPosition-vW; float dist=length(toC); vec3 v=toC/dist;',
      '  vec3 c=mix(cDeep,cLit,smoothstep(.25,.75,a)*.6);',
      /* thin bright ripples where two wave patterns meet */
      '  float rip=(1.0-smoothstep(.0,.10,w))*.55+(1.0-smoothstep(.0,.09,w2))*.35;',
      '  c+=vec3(.16,.27,.27)*rip*(1.0-smoothstep(30.0,170.0,dist));',
      '  float f=pow(1.0-max(v.y,0.0),4.0);',
      '  vec3 n=normalize(vec3((a-.5)*.5+(w-.4)*.18,1.0,(w2-.4)*.24));',
      '  vec3 mir=cHaze;',
      '  if(uRef>0.5){ vec4 r=uRefM*vec4(vW,1.0); vec2 u=r.xy/r.w+n.xz*vec2(.05,.12); mir=texture2D(tRef,clamp(u,.002,.998)).rgb; f=min(1.0,f*1.25+.10); }',
      '  c=mix(c,mir,clamp(f*.75,0.0,1.0));',
      '  float sp=pow(max(dot(reflect(-v,n),uSun),0.0),90.0);',
      '  c+=vec3(1.6,.75,.30)*sp;',
      '  c=mix(c,cHaze,smoothstep(120.0,380.0,dist));',
      '  gl_FragColor=vec4(c*uDay,1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <encodings_fragment>',
      '}'].join('\n')});
  refU=mat.uniforms;
  var sea=new THREE.Mesh(new THREE.CircleGeometry(415,48),mat);
  sea.rotation.x=-Math.PI/2;sea.position.y=-12;sea.renderOrder=1;scene.add(sea);return sea;
}
/* ---- mirror image in the sea ------------------------------------------------
   The scene seen from a camera flipped below the water line, at half size. */
var mirror=null,mirCam=null,_a=new THREE.Vector3(),_b=new THREE.Vector3(),_u=new THREE.Vector3(),_sz=new THREE.Vector2();
export function seaReflections(on){
  refU.uRef.value=0;
  if(!on&&mirror){mirror.dispose();mirror=null;refU.tRef.value=null;}
}
export function seaReflect(renderer,scene,camera,sea){
  renderer.getDrawingBufferSize(_sz);
  var w=Math.max(2,_sz.x>>1),h=Math.max(2,_sz.y>>1),y=sea.position.y;
  if(!mirror){mirror=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType});mirCam=new THREE.PerspectiveCamera();}
  else if(mirror.width!==w||mirror.height!==h)mirror.setSize(w,h);
  camera.updateMatrixWorld();
  _a.setFromMatrixPosition(camera.matrixWorld);
  _b.set(0,0,-1).transformDirection(camera.matrixWorld);_u.set(0,1,0).transformDirection(camera.matrixWorld);
  mirCam.position.set(_a.x,2*y-_a.y,_a.z);
  mirCam.up.set(_u.x,-_u.y,_u.z).negate();
  mirCam.lookAt(_a.x+_b.x,2*y-_a.y-_b.y,_a.z+_b.z);
  mirCam.projectionMatrix.copy(camera.projectionMatrix);mirCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  mirCam.updateMatrixWorld();
  refU.uRefM.value.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1)
    .multiply(mirCam.projectionMatrix).multiply(mirCam.matrixWorldInverse);
  /* last frame's shadows are good enough down there */
  var sh=renderer.shadowMap.autoUpdate;renderer.shadowMap.autoUpdate=false;sea.visible=false;
  renderer.setRenderTarget(mirror);renderer.clear();renderer.render(scene,mirCam);
  renderer.shadowMap.autoUpdate=sh;sea.visible=true;
  refU.tRef.value=mirror.texture;refU.uRef.value=1;
}
/* ---- embers ------------------------------------------------------------------
   Glowing flecks rising off the lava: one draw call, moved entirely in the shader. */
export function addEmbers(scene){
  var N=420,p=[],k=[],i;
  for(i=0;i<N;i++){
    var a=Math.random()*Math.PI*2,r=4+Math.sqrt(Math.random())*40;
    p.push(Math.sin(a)*r,Math.random(),Math.cos(a)*r);k.push(Math.random());
  }
  var g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('aK',new THREE.Float32BufferAttribute(k,1));
  var m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false,
    uniforms:{uTime:uTime,uBase:{value:0},uPx:{value:600}},
    vertexShader:['uniform float uTime,uBase,uPx; attribute float aK; varying float vA;','void main(){',
      ' float t=fract(position.y+uTime*(.035+.05*aK)); vec3 p=vec3(position.x+sin(uTime*.7+aK*40.0)*(.4+t*1.6),uBase+t*(7.0+9.0*aK),position.z+cos(uTime*.6+aK*70.0)*(.4+t*1.6));',
      ' vA=smoothstep(0.0,.06,t)*(1.0-t)*(.65+.35*sin(uTime*9.0+aK*90.0));',
      ' vec4 v=viewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*v; gl_PointSize=clamp(uPx*(.05+.07*aK)/-v.z,1.0,14.0);','}'].join('\n'),
    fragmentShader:'varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.0; gl_FragColor=vec4(vec3(2.2,.75,.16)*vA*(1.0-smoothstep(.2,1.0,d)),1.0);\n #include <tonemapping_fragment>\n #include <encodings_fragment>\n }'});
  var o=new THREE.Points(g,m);o.frustumCulled=false;o.visible=false;scene.add(o);return o;
}
