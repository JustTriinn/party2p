/* party2p — sky module: sunset dome, the sea below the arenas and drifting time */
import {MAP} from './constants.js';
import {lin} from './utils.js';
import {noiseTex} from './surfaces.js';

/* shared by every animated surface; loop.js advances it once a frame */
export const uTime={value:0};
/* direction to the sun: the light, the disc in the sky and its glint on the sea
   all use this one */
export const SUN=new THREE.Vector3(26,16,16).normalize();
var haze=lin(MAP.haze);

export function addSky(scene){
  var mat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,
    uniforms:{uTime:uTime,uNoise:{value:noiseTex()},uSun:{value:SUN},cHaze:{value:haze},
      cLow:{value:lin('#e98f8d')},cMid:{value:lin('#7f79b4')},cHigh:{value:lin('#3567a6')},cTop:{value:lin('#14365f')}},
    vertexShader:'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader:[
      'uniform float uTime; uniform sampler2D uNoise; uniform vec3 uSun,cHaze,cLow,cMid,cHigh,cTop; varying vec3 vD;',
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
      '  gl_FragColor=vec4(c,1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <encodings_fragment>',
      '}'].join('\n')});
  var dome=new THREE.Mesh(new THREE.SphereGeometry(420,32,20),mat);
  dome.renderOrder=-2;scene.add(dome);
}
export function addSea(scene){
  var mat=new THREE.ShaderMaterial({fog:false,
    uniforms:{uTime:uTime,uNoise:{value:noiseTex()},uSun:{value:SUN},cHaze:{value:haze},
      cDeep:{value:lin('#0c4a5e')},cLit:{value:lin('#2f98a0')}},
    vertexShader:'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader:[
      'uniform float uTime; uniform sampler2D uNoise; uniform vec3 uSun,cHaze,cDeep,cLit; varying vec3 vW;',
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
      '  c=mix(c,cHaze,clamp(f*.75,0.0,1.0));',
      '  vec3 n=normalize(vec3((a-.5)*.5+(w-.4)*.18,1.0,(w2-.4)*.24));',
      '  float sp=pow(max(dot(reflect(-v,n),uSun),0.0),90.0);',
      '  c+=vec3(1.6,.75,.30)*sp;',
      '  c=mix(c,cHaze,smoothstep(120.0,380.0,dist));',
      '  gl_FragColor=vec4(c,1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <encodings_fragment>',
      '}'].join('\n')});
  var sea=new THREE.Mesh(new THREE.CircleGeometry(415,48),mat);
  sea.rotation.x=-Math.PI/2;sea.position.y=-12;scene.add(sea);return sea;
}
