/* party2p — renderer module (split from the original single-file build) */
import {PAL,MAP} from './constants.js';
import {$,lin,clamp,isTouch} from './utils.js';
import {SUN} from './sky.js';

if(window.__noThree || typeof THREE==='undefined'){
  document.getElementById('loader').innerHTML='<div class="card" style="max-width:560px;padding:26px;text-align:center"><h2 style="color:var(--red)">Three.js did not load</h2><p class="notice">This page needs internet on first load to fetch Three.js from the CDN. Reconnect and reload, or save the page while online.</p></div>';
  throw new Error('Three.js failed to load');
}

/* phones save work where it does not show */
const PHONE=isTouch();
export const canvas=$('gl');
export const renderer=new THREE.WebGLRenderer({canvas:canvas,antialias:false,powerPreference:'high-performance'});
if(PHONE)renderer.debug.checkShaderErrors=false;   /* asking for them makes the phone wait on every new material */
let resScale=1;
/* 1.75 pixels per point is plenty on a large screen, but looks coarse on a phone, which
   packs in three. Small screens may go sharper, up to about 2.4 million pixels in all. */
export function applyPixelRatio(){
  var most=Math.max(1.75,Math.sqrt(2.4e6/Math.max(1,innerWidth*innerHeight)));
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,most)*resScale);
}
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
  /* Phones: a lamp that is off (the potato's and the lava's, in most gamemodes) and a sun behind the
     surface add nothing, so don't work them out for every pixel. The picture stays the same. */
  if(PHONE){
    C.lights_fragment_begin=C.lights_fragment_begin.replace(/\bRE_Direct\(/g,'if ( directLight.visible ) RE_Direct(');
    C.lights_pars_begin=C.lights_pars_begin.replace(/(void getDirectionalLightInfo[^}]*light\.visible = )true;/,'$1dot( geometry.normal, directionalLight.direction ) > 0.0;');
  }
})();

/* the sun, and a trace of fill; lighting.js aims and colours them per arena and
   adds the light of the sky */
export const hemi=new THREE.HemisphereLight(0xffffff,0x888888,.3);scene.add(hemi);
export const key=new THREE.DirectionalLight(0xffffff,2.6);
key.castShadow=true;
key.shadow.bias=-.0005;key.shadow.normalBias=.035;
scene.add(key);scene.add(key.target);
export const potatoLight=new THREE.PointLight(lin(PAL.orange),0,12,2);scene.add(potatoLight);
export const lavaLight=new THREE.PointLight(lin(PAL.orange),0,46,2);scene.add(lavaLight);

/* ---------------- bloom ---------------- */
/* The scene is drawn off-screen, then: contact shading (ao) from its depth, glow
   (bloom), sun shafts (rays), and one last pass that adds them up and tone maps.
   graphics.js switches the parts on and off through fx. */
export const Post={ok:false,gw:1,gh:1,   /* gw, gh: size of the glow */
  fx:{ao:false,rays:false,bloom:true},gain:1,dark:false,before:null,rtO:null,rtO2:null,rtR:null,ao:null,aoBlur:null,rays:null,rtS:null,rtA:null,rtB:null,qs:null,qc:null,quad:null,bright:null,blur:null,comp:null,w:1,h:1,bw:1,bh:1,
  init:function(){
    try{
      var pr=renderer.getPixelRatio();
      this.w=Math.max(2,Math.floor(innerWidth*pr));this.h=Math.max(2,Math.floor(innerHeight*pr));
      this.bw=Math.max(2,this.w>>1);this.bh=Math.max(2,this.h>>1);this.glowSize();
      var type=(renderer.capabilities.isWebGL2||renderer.extensions.get('OES_texture_half_float'))?THREE.HalfFloatType:THREE.UnsignedByteType;
      var o={minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,format:THREE.RGBAFormat,type:type,depthBuffer:false,stencilBuffer:false};
      /* The scene draws here, not to the canvas, so the canvas's own antialias
         never applies: smooth edges need samples on this target. 24-bit depth
         comes from the depth texture; with 16, thin floor markings flicker a few
         metres away. Never give this target a stencil buffer when it has samples:
         three.js then copies the stencil every frame, which on Windows (Direct3D)
         goes through the CPU. At 5120x1440 on an RTX 5080 that cost 78 ms a frame. */
      /* reading depth back needs WebGL2; without it ao and rays stay off */
      this.depth=renderer.capabilities.isWebGL2&&type===THREE.HalfFloatType;
      var dt=null;
      if(this.depth){dt=new THREE.DepthTexture(this.w,this.h,THREE.UnsignedIntType);}
      this.rtS=new THREE.WebGLRenderTarget(this.w,this.h,Object.assign({},o,{depthBuffer:true,stencilBuffer:!this.depth,depthTexture:dt}));
      if(this.depth){
        this.rtO=new THREE.WebGLRenderTarget(this.bw,this.bh,o);this.rtO2=new THREE.WebGLRenderTarget(this.bw,this.bh,o);
        this.rtR=new THREE.WebGLRenderTarget(this.bw>>1,this.bh>>1,o);
      }
      this.rtA=new THREE.WebGLRenderTarget(this.gw,this.gh,o);
      this.rtB=new THREE.WebGLRenderTarget(this.gw,this.gh,o);
      var VS='varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
      this.bright=new THREE.ShaderMaterial({uniforms:{tD:{value:null},thr:{value:.9},px:{value:new THREE.Vector2()}},vertexShader:VS,fragmentShader:
        PHONE?'uniform sampler2D tD; uniform float thr; uniform vec2 px; varying vec2 vUv;'+
        'vec3 b(vec2 o){ vec3 c=texture2D(tD,vUv+o*px).rgb; return c*smoothstep(thr,thr+0.45,dot(c,vec3(0.2126,0.7152,0.0722))); }'+
        'void main(){ gl_FragColor=vec4((b(vec2(1.0,1.0))+b(vec2(-1.0,1.0))+b(vec2(1.0,-1.0))+b(vec2(-1.0,-1.0)))*.25,1.0); }':
        'uniform sampler2D tD; uniform float thr; varying vec2 vUv;'+
        'void main(){ vec3 c=texture2D(tD,vUv).rgb; float l=dot(c,vec3(0.2126,0.7152,0.0722));'+
        ' float w=smoothstep(thr,thr+0.45,l); gl_FragColor=vec4(c*w,1.0); }',depthTest:false,depthWrite:false});
      this.blur=new THREE.ShaderMaterial({uniforms:{tD:{value:null},dir:{value:new THREE.Vector2(1,0)}},vertexShader:VS,fragmentShader:
        'uniform sampler2D tD; uniform vec2 dir; varying vec2 vUv;'+
        'void main(){ vec3 s=texture2D(tD,vUv).rgb*0.227027;'+
        ' s+=texture2D(tD,vUv+dir*1.3846).rgb*0.316216; s+=texture2D(tD,vUv-dir*1.3846).rgb*0.316216;'+
        ' s+=texture2D(tD,vUv+dir*3.2307).rgb*0.070270; s+=texture2D(tD,vUv-dir*3.2307).rgb*0.070270;'+
        ' gl_FragColor=vec4(s,1.0); }',depthTest:false,depthWrite:false});
      if(this.depth)this.initDepthPasses(VS);
      this.comp=new THREE.ShaderMaterial({uniforms:{tS:{value:null},tB:{value:null},tO:{value:null},tR:{value:null},amt:{value:.22},aoOn:{value:0},rayOn:{value:0},rpx:{value:new THREE.Vector2()},gain:{value:1}},vertexShader:VS,fragmentShader:
        'uniform sampler2D tS; uniform sampler2D tB; uniform sampler2D tO; uniform sampler2D tR; uniform float amt,aoOn,rayOn,gain; uniform vec2 rpx; varying vec2 vUv;'+
        'vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }'+
        'vec3 srgb(vec3 c){ return mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(0.41666))-0.055,step(vec3(0.0031308),c)); }'+
        'void main(){ vec3 c=texture2D(tS,vUv).rgb;'+
        /* contact shading spares what gives off its own light */
        ' if(aoOn>0.5){ float a=texture2D(tO,vUv).r; c*=mix(mix(vec3(a),vec3(1.0),vec3(.16,.08,.12)),vec3(1.0),smoothstep(.75,1.6,max(c.r,max(c.g,c.b)))); }'+
        ' c+=texture2D(tB,vUv).rgb*amt; if(rayOn>0.0) c+=(texture2D(tR,vUv+rpx).rgb+texture2D(tR,vUv-rpx).rgb+texture2D(tR,vUv+vec2(rpx.x,-rpx.y)).rgb+texture2D(tR,vUv+vec2(-rpx.x,rpx.y)).rgb)*.25*rayOn; c*=gain;'+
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
    this.bw=Math.max(2,this.w>>1);this.bh=Math.max(2,this.h>>1);this.glowSize();
    this.rtS.setSize(this.w,this.h);this.rtA.setSize(this.gw,this.gh);this.rtB.setSize(this.gw,this.gh);
    if(this.depth){this.rtO.setSize(this.bw,this.bh);this.rtO2.setSize(this.bw,this.bh);this.rtR.setSize(Math.max(2,this.bw>>1),Math.max(2,this.bh>>1));}
  },
  /* the glow is a blur: on a phone a quarter of the size gives the same one for a quarter of the work */
  glowSize:function(){var k=PHONE?2:1;this.gw=Math.max(2,this.w>>k);this.gh=Math.max(2,this.h>>k);},
  setSamples:function(n){if(this.ok&&this.rtS.samples!==n){this.rtS.samples=n;this.rtS.dispose();}},
  initDepthPasses:function(VS){
    var pos='uniform sampler2D tD; uniform vec2 px; uniform vec4 pj; varying vec2 vUv;'+
      'float dz(vec2 u){ float d=texture2D(tD,u).x*2.0-1.0; return pj.w/(d-pj.z); }'+ /* metres in front of the camera */
      'vec3 at(vec2 u){ float z=dz(u); return vec3((u*2.0-1.0)*pj.xy*z,-z); }';
    this.pj=new THREE.Vector4();this.px=new THREE.Vector2();
    var U={tD:{value:this.rtS.depthTexture},px:{value:this.px},pj:{value:this.pj}};
    this.ao=new THREE.ShaderMaterial({uniforms:U,vertexShader:VS,fragmentShader:pos+
      'void main(){ vec3 p=at(vUv); if(-p.z>70.0){ gl_FragColor=vec4(1.0,-p.z,0.0,1.0); return; }'+
      /* surface direction from whichever neighbour lies on the same surface */
      ' vec3 l=p-at(vUv-vec2(px.x,0.0)),r=at(vUv+vec2(px.x,0.0))-p,d=p-at(vUv-vec2(0.0,px.y)),u=at(vUv+vec2(0.0,px.y))-p;'+
      ' vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(d.z)<abs(u.z)?d:u));'+
      ' float R=.75,rs=min(R/(-p.z*pj.y*2.0),.18),sum=0.0;'+
      ' float a0=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));'+
      ' for(int i=0;i<12;i++){ float t=(float(i)+.5)/12.0,a=a0+float(i)*2.39996; vec2 o=vec2(cos(a)*px.x/px.y,sin(a))*rs*sqrt(t);'+
      '  vec3 v=at(vUv+o)-p; float vv=dot(v,v),vn=dot(v,n)-.012-.0016*-p.z; float f=max(1.0-vv/(R*R),0.0); sum+=f*f*max(vn,0.0)/sqrt(vv+.0004); }'+
      ' float ao=clamp(1.0-sum/12.0*2.6,0.0,1.0); gl_FragColor=vec4(mix(ao,1.0,smoothstep(35.0,70.0,-p.z)),-p.z,0.0,1.0); }',depthTest:false,depthWrite:false});
    this.aoBlur=new THREE.ShaderMaterial({uniforms:{tA:{value:null},dir:{value:new THREE.Vector2()}},vertexShader:VS,fragmentShader:
      'uniform sampler2D tA; uniform vec2 dir; varying vec2 vUv;'+
      'void main(){ vec2 c=texture2D(tA,vUv).rg; float s=c.r,w=1.0; for(int i=-3;i<=3;i++){ if(i==0) continue;'+
      ' vec2 q=texture2D(tA,vUv+dir*float(i)).rg; float k=max(0.0,1.0-abs(q.g-c.g)/(.08+.03*c.g)); s+=q.r*k; w+=k; } gl_FragColor=vec4(s/w,c.g,0.0,1.0); }',depthTest:false,depthWrite:false});
    /* open sky around the sun, smeared away from it: islands and platforms cut the shafts */
    this.rays=new THREE.ShaderMaterial({uniforms:{tD:U.tD,sun:{value:new THREE.Vector2()},asp:{value:1}},vertexShader:VS,fragmentShader:
      'uniform sampler2D tD; uniform vec2 sun; uniform float asp; varying vec2 vUv;'+
      'void main(){ vec2 st=(sun-vUv)/28.0; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),s=0.0,w=1.0; vec2 u=vUv+st*j;'+
      ' for(int i=0;i<28;i++){ vec2 e=(u-sun)*vec2(asp,1.0); s+=step(.99999,texture2D(tD,clamp(u,.001,.999)).x)*exp(-dot(e,e)*9.0)*w; w*=.965; u+=st; }'+
      ' gl_FragColor=vec4(vec3(1.0,.58,.27)*s/28.0,1.0); }',depthTest:false,depthWrite:false});
  },
  /* where the sun sits on screen, and how strongly its shafts show (0 = not at all) */
  sunOnScreen:function(){
    if(this.dark)return 0;
    var v=this.v||(this.v=new THREE.Vector3());
    camera.getWorldDirection(v);var f=v.dot(SUN);if(f<.25)return 0;
    v.copy(SUN).multiplyScalar(400).add(camera.position).project(camera);
    this.rays.uniforms.sun.value.set(v.x*.5+.5,v.y*.5+.5);this.rays.uniforms.asp.value=this.w/this.h;
    return clamp((f-.25)/.4,0,1)*clamp(1.9-Math.max(Math.abs(v.x),Math.abs(v.y)),0,1);
  },
  pass:function(mat,target){ this.quad.material=mat; renderer.setRenderTarget(target); renderer.render(this.qs,this.qc); },
  blurPass:function(from,to,x,y){this.blur.uniforms.tD.value=from.texture;this.blur.uniforms.dir.value.set(x,y);this.pass(this.blur,to);},
  render:function(){
    if(!this.ok){ renderer.setRenderTarget(null); renderer.render(scene,camera); return; }
    try{
      if(this.before)this.before();
      /* Smooth edges are worked out after the scene is drawn, for the depth as well, which only contact
         shading and sun rays read. three.js skips it if the target says it has none, but it must have
         one when it is made. */
      if(PHONE)this.rtS.depthBuffer=!this.rtS.samples||this.fx.ao||this.fx.rays||!renderer.properties.get(this.rtS).__webglFramebuffer;
      renderer.setRenderTarget(this.rtS);renderer.clear();renderer.render(scene,camera);
      var C=this.comp.uniforms,sun=0;
      if(this.depth&&this.fx.ao){
        var e=camera.projectionMatrix.elements;
        /* undo the projection: x and y scale, then the two depth terms */
        this.pj.set(1/e[0],1/e[5],-e[10],e[14]);this.px.set(1/this.bw,1/this.bh);
        this.pass(this.ao,this.rtO);
        this.aoBlur.uniforms.tA.value=this.rtO.texture;this.aoBlur.uniforms.dir.value.set(1/this.bw,0);this.pass(this.aoBlur,this.rtO2);
        this.aoBlur.uniforms.tA.value=this.rtO2.texture;this.aoBlur.uniforms.dir.value.set(0,1/this.bh);this.pass(this.aoBlur,this.rtO);
        C.tO.value=this.rtO.texture;
      }
      if(this.depth&&this.fx.rays&&(sun=this.sunOnScreen())>0){this.pass(this.rays,this.rtR);C.tR.value=this.rtR.texture;C.rpx.value.set(1/this.rtR.width,1/this.rtR.height);}
      if(this.fx.bloom){
        this.bright.uniforms.tD.value=this.rtS.texture;this.bright.uniforms.px.value.set(1/this.w,1/this.h);this.pass(this.bright,this.rtA);
        this.blurPass(this.rtA,this.rtB,1/this.bw,0);this.blurPass(this.rtB,this.rtA,0,1/this.bh);
        this.blurPass(this.rtA,this.rtB,2.4/this.bw,0);this.blurPass(this.rtB,this.rtA,0,2.4/this.bh);
      }
      C.tS.value=this.rtS.texture;C.tB.value=this.rtA.texture;
      C.amt.value=this.fx.bloom?.22:0;C.aoOn.value=this.depth&&this.fx.ao?1:0;C.rayOn.value=sun*.24;C.gain.value=this.gain;
      this.quad.material=this.comp;renderer.setRenderTarget(null);renderer.render(this.qs,this.qc);
    }catch(e){ this.ok=false; renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.outputEncoding=THREE.sRGBEncoding;
      renderer.setRenderTarget(null);renderer.render(scene,camera); }
  }
};
Post.init();
/* share of full resolution the scene is drawn at; the menus stay sharp */
export function setResolution(k){
  resScale=k;applyPixelRatio();renderer.setSize(innerWidth,innerHeight);Post.resize();
}
