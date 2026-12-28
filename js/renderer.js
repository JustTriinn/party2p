/* party2p — renderer module (split from the original single-file build) */
import {PAL,MAP} from './constants.js';
import {$,lin,clamp} from './utils.js';

if(window.__noThree || typeof THREE==='undefined'){
  document.getElementById('loader').innerHTML='<div class="card" style="max-width:560px;padding:26px;text-align:center"><h2 style="color:var(--red)">Three.js did not load</h2><p class="notice">This page needs internet on first load to fetch Three.js from the CDN. Reconnect and reload, or save the page while online.</p></div>';
  throw new Error('Three.js failed to load');
}

export const canvas=$('gl');
export const renderer=new THREE.WebGLRenderer({canvas:canvas,antialias:true,powerPreference:'high-performance'});
const PR_STEPS=[1.75,1.75,1.25,1,.75];
let qLevel=0;
export function applyPixelRatio(){renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,PR_STEPS[qLevel]));}
applyPixelRatio();
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.setClearColor(lin(MAP.deep),1);

export const scene=new THREE.Scene();
scene.fog=new THREE.FogExp2(lin(MAP.haze),.0032);
export const camera=new THREE.PerspectiveCamera(75,innerWidth/innerHeight,.08,900);

/* Haze glows warm towards the sun and stays cool away from it. Patched into the
   shared fog code before any material compiles, so every lit surface gets it. */
(function(){
  var C=THREE.ShaderChunk;
  C.fog_pars_vertex=C.fog_pars_vertex.replace('varying float vFogDepth;','varying float vFogDepth; varying vec3 vFogRay;');
  C.fog_vertex=C.fog_vertex.replace('vFogDepth = - mvPosition.z;','vFogDepth = - mvPosition.z; vFogRay = mvPosition.xyz * mat3( viewMatrix );');
  C.fog_pars_fragment=C.fog_pars_fragment.replace('varying float vFogDepth;','varying float vFogDepth; varying vec3 vFogRay;');
  C.fog_fragment=C.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',
    'float fogSun = pow( max( dot( normalize( vFogRay ), vec3( .754, .464, .464 ) ), 0.0 ), 5.0 );\n'+
    'gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( fogColor * vec3( .80, .84, 1.02 ), vec3( 1.15, .66, .36 ), fogSun ), fogFactor );');
})();

/* the sun, and a trace of fill; lighting.js aims and colours them per arena and
   adds the light of the sky */
export const hemi=new THREE.HemisphereLight(0xffffff,0x888888,.3);scene.add(hemi);
export const key=new THREE.DirectionalLight(0xffffff,2.6);
key.castShadow=true;
(function(){var n=matchMedia('(pointer:coarse)').matches?1024:2048;key.shadow.mapSize.set(n,n);})();
key.shadow.bias=-.0005;key.shadow.normalBias=.035;
scene.add(key);scene.add(key.target);
export const tntLight=new THREE.PointLight(lin(PAL.red),0,16,2);scene.add(tntLight);
export const lavaLight=new THREE.PointLight(lin(PAL.orange),0,46,2);scene.add(lavaLight);

/* ---------------- bloom ---------------- */
export const Post={ok:false,rtS:null,rtA:null,rtB:null,qs:null,qc:null,quad:null,bright:null,blur:null,comp:null,w:1,h:1,bw:1,bh:1,
  init:function(){
    try{
      var pr=renderer.getPixelRatio();
      this.w=Math.max(2,Math.floor(innerWidth*pr));this.h=Math.max(2,Math.floor(innerHeight*pr));
      this.bw=Math.max(2,this.w>>1);this.bh=Math.max(2,this.h>>1);
      var type=(renderer.capabilities.isWebGL2||renderer.extensions.get('OES_texture_half_float'))?THREE.HalfFloatType:THREE.UnsignedByteType;
      var o={minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,format:THREE.RGBAFormat,type:type,depthBuffer:false,stencilBuffer:false};
      /* The scene draws here, not to the canvas, so the canvas's own antialias
         never applies: smooth edges need samples on this target. The stencil
         buffer is unused, but asking for it is what gets 24-bit depth instead of
         16, without which thin floor markings flicker a few metres away. */
      this.samples=matchMedia('(pointer:coarse)').matches?2:4;
      this.rtS=new THREE.WebGLRenderTarget(this.w,this.h,Object.assign({},o,{depthBuffer:true,stencilBuffer:true,samples:this.samples}));
      this.rtA=new THREE.WebGLRenderTarget(this.bw,this.bh,o);
      this.rtB=new THREE.WebGLRenderTarget(this.bw,this.bh,o);
      var VS='varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
      this.bright=new THREE.ShaderMaterial({uniforms:{tD:{value:null},thr:{value:.9}},vertexShader:VS,fragmentShader:
        'uniform sampler2D tD; uniform float thr; varying vec2 vUv;'+
        'void main(){ vec3 c=texture2D(tD,vUv).rgb; float l=dot(c,vec3(0.2126,0.7152,0.0722));'+
        ' float w=smoothstep(thr,thr+0.45,l); gl_FragColor=vec4(c*w,1.0); }',depthTest:false,depthWrite:false});
      this.blur=new THREE.ShaderMaterial({uniforms:{tD:{value:null},dir:{value:new THREE.Vector2(1,0)}},vertexShader:VS,fragmentShader:
        'uniform sampler2D tD; uniform vec2 dir; varying vec2 vUv;'+
        'void main(){ vec3 s=texture2D(tD,vUv).rgb*0.227027;'+
        ' s+=texture2D(tD,vUv+dir*1.3846).rgb*0.316216; s+=texture2D(tD,vUv-dir*1.3846).rgb*0.316216;'+
        ' s+=texture2D(tD,vUv+dir*3.2307).rgb*0.070270; s+=texture2D(tD,vUv-dir*3.2307).rgb*0.070270;'+
        ' gl_FragColor=vec4(s,1.0); }',depthTest:false,depthWrite:false});
      this.comp=new THREE.ShaderMaterial({uniforms:{tS:{value:null},tB:{value:null},amt:{value:.22}},vertexShader:VS,fragmentShader:
        'uniform sampler2D tS; uniform sampler2D tB; uniform float amt; varying vec2 vUv;'+
        'vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }'+
        'vec3 srgb(vec3 c){ return mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(0.41666))-0.055,step(vec3(0.0031308),c)); }'+
        'void main(){ vec3 c=texture2D(tS,vUv).rgb+texture2D(tB,vUv).rgb*amt;'+
        ' float d=distance(vUv,vec2(0.5)); c*=smoothstep(1.05,0.32,d)*0.22+0.82;'+
        ' c=srgb(aces(c));'+
        /* a hair of noise hides colour banding in the sky */
        ' c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.0;'+
        ' gl_FragColor=vec4(c,1.0); }',depthTest:false,depthWrite:false});
      this.qc=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
      this.qs=new THREE.Scene();
      this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.bright);
      this.quad.frustumCulled=false;this.qs.add(this.quad);
      this.ok=true;
      renderer.toneMapping=THREE.NoToneMapping;renderer.outputEncoding=THREE.LinearEncoding;
    }catch(e){ this.ok=false; }
    if(!this.ok){ renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;renderer.outputEncoding=THREE.sRGBEncoding; }
  },
  resize:function(){
    if(!this.ok)return;
    var pr=renderer.getPixelRatio();
    this.w=Math.max(2,Math.floor(innerWidth*pr));this.h=Math.max(2,Math.floor(innerHeight*pr));
    this.bw=Math.max(2,this.w>>1);this.bh=Math.max(2,this.h>>1);
    this.rtS.setSize(this.w,this.h);this.rtA.setSize(this.bw,this.bh);this.rtB.setSize(this.bw,this.bh);
  },
  pass:function(mat,target){ this.quad.material=mat; renderer.setRenderTarget(target); renderer.render(this.qs,this.qc); },
  render:function(){
    if(!this.ok){ renderer.setRenderTarget(null); renderer.render(scene,camera); return; }
    try{
      renderer.setRenderTarget(this.rtS);renderer.clear();renderer.render(scene,camera);
      this.bright.uniforms.tD.value=this.rtS.texture;this.pass(this.bright,this.rtA);
      this.blur.uniforms.tD.value=this.rtA.texture;this.blur.uniforms.dir.value.set(1/this.bw,0);this.pass(this.blur,this.rtB);
      this.blur.uniforms.tD.value=this.rtB.texture;this.blur.uniforms.dir.value.set(0,1/this.bh);this.pass(this.blur,this.rtA);
      this.blur.uniforms.tD.value=this.rtA.texture;this.blur.uniforms.dir.value.set(2.4/this.bw,0);this.pass(this.blur,this.rtB);
      this.blur.uniforms.tD.value=this.rtB.texture;this.blur.uniforms.dir.value.set(0,2.4/this.bh);this.pass(this.blur,this.rtA);
      this.comp.uniforms.tS.value=this.rtS.texture;this.comp.uniforms.tB.value=this.rtA.texture;
      this.quad.material=this.comp;renderer.setRenderTarget(null);renderer.render(this.qs,this.qc);
    }catch(e){ this.ok=false; renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.outputEncoding=THREE.sRGBEncoding;
      renderer.setRenderTarget(null);renderer.render(scene,camera); }
  }
};
Post.init();
/* ---------------- automatic quality ----------------
   Slow devices trade sharpness for speed: if the last couple of seconds
   averaged under 40 fps, first drop the edge smoothing, then the resolution.
   A step that does not help (a phone capped at 30 fps, say) is undone and the
   search stops, so nobody loses sharpness for nothing. */
var qSum=0,qN=0,qBefore=0,qDone=false;
function setQuality(l){
  qLevel=l;applyPixelRatio();renderer.setSize(innerWidth,innerHeight);
  if(Post.ok){Post.rtS.samples=l>0?0:Post.samples;Post.rtS.dispose();Post.resize();}
}
export function watchQuality(dt){
  if(qDone||document.hidden)return;
  if(dt>.25){qSum=qN=0;return;} /* loading hitch or a tab switch, not a slow device */
  qSum+=dt;qN++;
  if(qSum<2.5)return;
  var avg=qSum/qN;qSum=qN=0;
  if(qBefore){
    if(avg>qBefore*.92){setQuality(qLevel-1);qDone=true;return;}
    qBefore=0;
  }
  if(avg>1/40){
    if(qLevel>=PR_STEPS.length-1){qDone=true;return;}
    qBefore=avg;setQuality(qLevel+1);
  }
}
