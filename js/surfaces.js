/* party2p — surfaces module
   Shared procedural look for the arenas: one noise texture plus the materials
   built on it. Everything is drawn in the shader from the mesh's own size, so
   blocks of any scale get evenly sized paving and no image files are needed. */
import {MAP} from './constants.js';
import {lin,mulberry32} from './utils.js';

/* Tileable 256px lookup: R = soft cloud noise, G = distance to the nearest crack
   between plates. A texture instead of in-shader noise keeps it cheap on
   phones, and its mipmaps stop far surfaces from shimmering. */
function buildNoise(){
  var N=256,CELLS=9,rng=mulberry32(77),data=new Uint8Array(N*N*4),pts=[],i,x,y;
  for(i=0;i<CELLS*CELLS;i++)pts.push([.15+rng()*.7,.15+rng()*.7]);
  var lat=[4,8,16,32].map(function(n){var a=[];for(i=0;i<n*n;i++)a.push(rng());return {n:n,a:a};});
  function cloud(u,v){
    var s=0,amp=.5;
    lat.forEach(function(l){
      var fx=u*l.n,fy=v*l.n,ix=Math.floor(fx),iy=Math.floor(fy),tx=fx-ix,ty=fy-iy;
      tx=tx*tx*(3-2*tx);ty=ty*ty*(3-2*ty);
      function at(a,b){return l.a[(b%l.n)*l.n+a%l.n];}
      s+=amp*((at(ix,iy)*(1-tx)+at(ix+1,iy)*tx)*(1-ty)+(at(ix,iy+1)*(1-tx)+at(ix+1,iy+1)*tx)*ty);
      amp*=.5;
    });
    return s/.9375;
  }
  function crack(u,v){
    var fx=u*CELLS,fy=v*CELLS,ix=Math.floor(fx),iy=Math.floor(fy),d1=9,d2=9;
    for(var a=-1;a<=1;a++)for(var b=-1;b<=1;b++){
      var q=pts[((iy+b+CELLS)%CELLS)*CELLS+(ix+a+CELLS)%CELLS],d=Math.hypot(ix+a+q[0]-fx,iy+b+q[1]-fy);
      if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;
    }
    return d2-d1;
  }
  for(y=0;y<N;y++)for(x=0;x<N;x++){
    i=(y*N+x)*4;
    data[i]=cloud(x/N,y/N)*255;data[i+1]=Math.min(1,crack(x/N,y/N))*255;data[i+2]=0;data[i+3]=255;
  }
  var t=new THREE.DataTexture(data,N,N,THREE.RGBAFormat);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;
  t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t;
}
var noise=null;
export function noiseTex(){return noise||(noise=buildNoise());}

/* Object-space position in metres, whatever the mesh's scale. */
var VERT_HEAD='#include <common>\nvarying vec3 vSp; varying vec3 vSn; varying vec3 vSs; varying vec3 vSw;';
var VERT_BODY=['#include <begin_vertex>',
  'mat4 sm=modelMatrix;',
  '#ifdef USE_INSTANCING','sm=modelMatrix*instanceMatrix;','#endif',
  'vSs=vec3(length(sm[0].xyz),length(sm[1].xyz),length(sm[2].xyz));',
  'vSp=position*vSs; vSn=normal; vSw=(sm*vec4(position,1.0)).xyz;'].join('\n');
var FRAG_HEAD='#include <common>\nuniform sampler2D uNoise; varying vec3 vSp; varying vec3 vSn; varying vec3 vSs; varying vec3 vSw;';

function stoneCompile(sh){
  var o=this.userData.stone;
  sh.uniforms.uNoise={value:noiseTex()};
  sh.uniforms.uTile={value:o.tile};sh.uniforms.uTrim={value:lin(o.trim||'#000000')};
  sh.uniforms.uTrimOn={value:o.trim?1:0};sh.uniforms.uGlow={value:o.glow};
  sh.vertexShader=sh.vertexShader.replace('#include <common>',VERT_HEAD).replace('#include <begin_vertex>',VERT_BODY);
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>',
      FRAG_HEAD+'\nuniform float uTile; uniform vec3 uTrim; uniform float uTrimOn; uniform float uGlow;')
    .replace('#include <color_fragment>',['#include <color_fragment>',
      'vec3 an=abs(vSn); bool isTop=an.y>.7;',
      'vec2 suv=isTop?vSp.xz:(an.x>an.z?vSp.zy:vSp.xy);',
      'vec2 ssz=isTop?vSs.xz:(an.x>an.z?vSs.zy:vSs.xy);',
      'vec2 wuv=isTop?vSw.xz:(an.x>an.z?vSw.zy:vSw.xy);',
      'vec2 ed=ssz*.5-abs(suv); float e=min(ed.x,ed.y);',
      'float grain=texture2D(uNoise,wuv*.13).r, fine=texture2D(uNoise,wuv*.61).r;',
      /* whole paving slabs, about uTile metres each */
      'vec2 cnt=max(vec2(1.0),floor(ssz/uTile+.5)),cell=ssz/cnt,cuv=(suv+ssz*.5)/cell;',
      'vec2 id=floor(cuv),g=(.5-abs(fract(cuv)-.5))*cell;',
      'float px=max(fwidth(suv.x),fwidth(suv.y)),gd=min(g.x,g.y);',
      'float line=(1.0-smoothstep(.018,.045+px,gd))*(1.0-smoothstep(.05,.30,px));',
      'float vary=fract(sin(dot(id,vec2(12.99,78.23)))*43758.5);',
      'vec3 st=diffuseColor.rgb*(.66+.36*grain+.16*fine)*(.90+.20*vary);',
      'st*=1.0-.42*line; st*=1.0+.12*smoothstep(.10,.045,gd)*(1.0-line);',
      'if(!isTop) st*=mix(.52,1.0,smoothstep(0.0,1.0,vSp.y/vSs.y+.5));',
      'float trim=uTrimOn*smoothstep(.07,.07+px+.02,e)*(1.0-smoothstep(.17,.19+px,e))*step(1.0,min(ssz.x,ssz.y)*1.4);',
      'diffuseColor.rgb=mix(st,uTrim,trim);'].join('\n'))
    .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=uTrim*trim*uGlow;');
}
/* Paved stone for floors, walls and blocks.
   tile = slab size in metres; trim = colour of the inlaid edge line; glow = how
   much of its own light that line gives off. */
var stoneCache={};
export function stone(hex,opt){
  opt=opt||{};
  var o={tile:opt.tile||1.4,trim:opt.trim||null,glow:opt.glow==null?.4:opt.glow},k=[hex,o.tile,o.trim,o.glow].join();
  if(!stoneCache[k]){
    var m=new THREE.MeshStandardMaterial({color:lin(hex),roughness:.84,metalness:.02});
    m.userData.stone=o;m.onBeforeCompile=stoneCompile;stoneCache[k]=m;
  }
  return stoneCache[k];
}
/* TNT Run tiles: a dressed slab whose cracks open and heat up with the
   per-instance attribute aWear (0 fresh, 1 about to fall). */
export function crackMaterial(){
  var m=new THREE.MeshStandardMaterial({roughness:.8,metalness:.02});
  m.onBeforeCompile=function(sh){
    sh.uniforms.uNoise={value:noiseTex()};
    sh.vertexShader=sh.vertexShader.replace('#include <common>',VERT_HEAD+'\nattribute float aWear; varying float vWear;')
      .replace('#include <begin_vertex>',VERT_BODY+'\nvWear=aWear;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>',FRAG_HEAD+'\nvarying float vWear;')
      .replace('#include <color_fragment>',['#include <color_fragment>',
        'float topF=smoothstep(.55,.85,vSn.y);',
        'float grain=texture2D(uNoise,vSw.xz*.17).r, fine=texture2D(uNoise,vSw.xz*.7).r;',
        'vec2 ed=vSs.xz*.5-abs(vSp.xz); float e=min(ed.x,ed.y);',
        'float inset=smoothstep(.20,.23,e)*(1.0-smoothstep(.26,.30,e));',
        'float ck=texture2D(uNoise,vSw.xz*.105+.03*(fine-.5)).g;',
        'float crack=(1.0-smoothstep(.02,.05+.09*vWear,ck))*smoothstep(.0,.30,vWear)*topF;',
        'float side=texture2D(uNoise,vec2((vSw.x+vSw.z)*.09,vSw.y*.6)).r;',
        'vec3 topC=diffuseColor.rgb*(.62+.42*grain+.18*fine)*(1.0-.30*inset);',
        'diffuseColor.rgb=mix(diffuseColor.rgb*(.30+.45*side),topC,topF)*(1.0-.75*crack);'].join('\n'))
      .replace('#include <emissivemap_fragment>',['#include <emissivemap_fragment>',
        'totalEmissiveRadiance+=mix(vec3(1.1,.16,.01),vec3(1.9,.55,.06),vWear)*crack*(.25+vWear);',
        /* lit from the lava below */
        'totalEmissiveRadiance+=vec3(.75,.13,.015)*(1.0-topF)*(1.0-clamp(vSp.y/vSs.y+.5,0.0,1.0));'].join('\n'));
  };
  return m;
}

/* ---- rock shapes ---------------------------------------------------------- */
/* Craggy flat-shaded rock with baked colours. profile(t) gives the radius at
   height t (0 bottom, 1 top); colour(t,shade) returns a THREE.Color. `square`
   bends the outline from a circle to a rounded square. */
export function rockGeo(seed,seg,rows,profile,rough,colour,square){
  var rng=mulberry32(seed),ring=[],pos=[],col=[],i,j;
  for(j=0;j<=rows;j++){
    ring.push([]);
    for(i=0;i<seg;i++){
      var t=j/rows,a=(i+(j%2)*.5)/seg*Math.PI*2,c=Math.cos(a),s=Math.sin(a);
      var sq=square?1/Math.max(Math.abs(c),Math.abs(s)):1;
      var r=profile(t)*(1+(rng()-.5)*rough)*sq;
      ring[j].push([c*r,t+(j>0&&j<rows?(rng()-.5)*.5/rows:0),s*r]);
    }
  }
  function tri(a,b,c){
    var t=(a[1]+b[1]+c[1])/3,k=colour(t,rng());
    [a,b,c].forEach(function(p){pos.push(p[0],p[1],p[2]);col.push(k.r,k.g,k.b);});
  }
  for(j=0;j<rows;j++)for(i=0;i<seg;i++){
    var n=(i+1)%seg,A=ring[j][i],B=ring[j][n],C=ring[j+1][i],D=ring[j+1][n];
    if(j%2){tri(A,C,D);tri(A,D,B);}else{tri(A,C,B);tri(B,C,D);}
  }
  for(i=0;i<seg;i++)tri(ring[rows][i],[0,1,0],ring[rows][(i+1)%seg]);
  var g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.computeVertexNormals();return g;
}
export const rockMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95,metalness:0,flatShading:true});
var cA=lin(MAP.cliff),cB=lin(MAP.cliffLit),cW=lin(MAP.cliffWet);
/* The island an arena stands on: unit footprint, top at y=1, foot at y=0. */
export const cliffGeo=rockGeo(11,30,5,function(t){return .5+.09*Math.pow(1-t,1.6);},.05,function(t,s){
  return (t<.16?cW.clone():cA.clone().lerp(cB,t*.7+s*.3)).multiplyScalar(.85+s*.3);
},true);
/* Basalt column for the lava field. */
var bA=lin('#2a2029'),bB=lin('#5b4a50');
export const columnGeo=rockGeo(5,6,3,function(t){return .5-.05*t;},.05,function(t,s){return bA.clone().lerp(bB,t*.8+s*.2);});
