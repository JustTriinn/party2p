/* party2p — renderer module (split from the original single-file build) */
import {PAL} from './constants.js';
import {$,lin,clamp} from './utils.js';

if(window.__noThree || typeof THREE==='undefined'){
  document.getElementById('loader').innerHTML='<div class="card" style="max-width:560px;padding:26px;text-align:center"><h2 style="color:var(--red)">Three.js did not load</h2><p class="notice">This page needs internet on first load to fetch Three.js from the CDN. Reconnect and reload, or save the page while online.</p></div>';
  throw new Error('Three.js failed to load');
}

export const canvas=$('gl');
export const renderer=new THREE.WebGLRenderer({canvas:canvas,antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.75));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.setClearColor(lin(PAL.deep),1);

export const scene=new THREE.Scene();
scene.fog=new THREE.FogExp2(lin(PAL.bg),.0100);
export const camera=new THREE.PerspectiveCamera(75,innerWidth/innerHeight,.08,900);

(function(){
  var g=new THREE.SphereGeometry(420,32,24);
  var pos=g.attributes.position,arr=[],stops=[[0,'#ff2fa0'],[.14,'#a1277f'],[.34,'#3a1a6e'],[.62,'#160b34'],[1,'#0a0520']];
  var cA=new THREE.Color(),cB=new THREE.Color(),c=new THREE.Color();
  for(var i=0;i<pos.count;i++){
    var t=clamp(pos.getY(i)/420*.5+.5,0,1),k=0;
    while(k<stops.length-2&&t>stops[k+1][0])k++;
    var a=stops[k],b=stops[k+1],u=(t-a[0])/Math.max(.0001,b[0]-a[0]);
    cA.set(a[1]);cB.set(b[1]);c.copy(cA).lerp(cB,clamp(u,0,1)).convertSRGBToLinear();
    arr.push(c.r,c.g,c.b);
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(arr,3));
  scene.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide,fog:false,depthWrite:false})));
})();

scene.add(new THREE.HemisphereLight(lin('#8f79ff'),lin('#20123f'),1.05));
export const key=new THREE.DirectionalLight(lin('#ffd9f2'),2.0);
key.position.set(24,42,18);key.castShadow=true;
key.shadow.mapSize.set(1024,1024);key.shadow.bias=-.0012;key.shadow.normalBias=.03;
var kc=key.shadow.camera;kc.left=-34;kc.right=34;kc.top=40;kc.bottom=-34;kc.near=1;kc.far=180;kc.updateProjectionMatrix();
scene.add(key);scene.add(key.target);
var fill=new THREE.DirectionalLight(lin('#7fe8ff'),.8);fill.position.set(-20,16,-18);scene.add(fill);
var rim=new THREE.DirectionalLight(lin('#ffb020'),.55);rim.position.set(-6,12,28);scene.add(rim);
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
      this.rtS=new THREE.WebGLRenderTarget(this.w,this.h,Object.assign({},o,{depthBuffer:true}));
      this.rtA=new THREE.WebGLRenderTarget(this.bw,this.bh,o);
      this.rtB=new THREE.WebGLRenderTarget(this.bw,this.bh,o);
      var VS='varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
      this.bright=new THREE.ShaderMaterial({uniforms:{tD:{value:null},thr:{value:.72}},vertexShader:VS,fragmentShader:
        'uniform sampler2D tD; uniform float thr; varying vec2 vUv;'+
        'void main(){ vec3 c=texture2D(tD,vUv).rgb; float l=dot(c,vec3(0.2126,0.7152,0.0722));'+
        ' float w=smoothstep(thr,thr+0.45,l); gl_FragColor=vec4(c*w,1.0); }',depthTest:false,depthWrite:false});
      this.blur=new THREE.ShaderMaterial({uniforms:{tD:{value:null},dir:{value:new THREE.Vector2(1,0)}},vertexShader:VS,fragmentShader:
        'uniform sampler2D tD; uniform vec2 dir; varying vec2 vUv;'+
        'void main(){ vec3 s=texture2D(tD,vUv).rgb*0.227027;'+
        ' s+=texture2D(tD,vUv+dir*1.3846).rgb*0.316216; s+=texture2D(tD,vUv-dir*1.3846).rgb*0.316216;'+
        ' s+=texture2D(tD,vUv+dir*3.2307).rgb*0.070270; s+=texture2D(tD,vUv-dir*3.2307).rgb*0.070270;'+
        ' gl_FragColor=vec4(s,1.0); }',depthTest:false,depthWrite:false});
      this.comp=new THREE.ShaderMaterial({uniforms:{tS:{value:null},tB:{value:null},amt:{value:.72}},vertexShader:VS,fragmentShader:
        'uniform sampler2D tS; uniform sampler2D tB; uniform float amt; varying vec2 vUv;'+
        'vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }'+
        'vec3 srgb(vec3 c){ return mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(0.41666))-0.055,step(vec3(0.0031308),c)); }'+
        'void main(){ vec3 c=texture2D(tS,vUv).rgb+texture2D(tB,vUv).rgb*amt;'+
        ' float d=distance(vUv,vec2(0.5)); c*=smoothstep(1.05,0.32,d)*0.22+0.82;'+
        ' gl_FragColor=vec4(srgb(aces(c*1.06)),1.0); }',depthTest:false,depthWrite:false});
      this.qc=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
      this.qs=new THREE.Scene();
      this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.bright);
      this.quad.frustumCulled=false;this.qs.add(this.quad);
      this.ok=true;
      renderer.toneMapping=THREE.NoToneMapping;renderer.outputEncoding=THREE.LinearEncoding;
    }catch(e){ this.ok=false; }
    if(!this.ok){ renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.06;renderer.outputEncoding=THREE.sRGBEncoding; }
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
