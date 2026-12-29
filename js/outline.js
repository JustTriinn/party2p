/* party2p — outline module: a glowing edge around a bean that shows through everything.
   Last man standing puts one on whoever fires from a bush, Hot Potato on the last few of a
   Chaos lobby. */
import {lin} from './utils.js';

/* glow round the edge of a bean, drawn over everything in the way */
function rimMat(hex,bold){
  return new THREE.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,fog:false,uniforms:{uCol:{value:lin(hex)},uA:{value:1},uB:{value:bold?1:0}},
    vertexShader:'varying vec3 vN,vV; void main(){ vec4 v=modelViewMatrix*vec4(position,1.0); vV=-v.xyz; vN=normalMatrix*normal; gl_Position=projectionMatrix*v; }',
    fragmentShader:'uniform vec3 uCol; uniform float uA,uB; varying vec3 vN,vV; void main(){ float r=1.0-abs(dot(normalize(vN),normalize(vV))); gl_FragColor=vec4(uCol*(1.6+uB),uA*(.16+.2*uB+smoothstep(.45-.15*uB,.72-.15*uB,r)));\n #include <tonemapping_fragment>\n #include <encodings_fragment>\n }'});
}
/* a bean, a little larger than life, turned on a lathe */
var shape=null,mats={};
/* Call every frame for a bean that may have one. bold = easier to spot from far away; a
   colour is either always bold or never. */
export function outline(p,on,hex,bold){
  var a=p.parts;if(!a||(!on&&!a.rim))return;
  if(!a.rim){
    if(!shape)shape=new THREE.LatheGeometry([[0,0],[.3,.03],[.41,.2],[.44,.5],[.42,.8],[.4,1.0],[.43,1.15],[.5,1.38],[.48,1.6],[.36,1.82],[.18,1.95],[0,1.98]].map(function(q){return new THREE.Vector2(q[0],q[1]);}),28);
    a.rim=new THREE.Mesh(shape,null);a.rim.renderOrder=8;p.root.add(a.rim);
  }
  a.rim.visible=on;a.rim.scale.y=1-.3*p.low;
  if(on)a.rim.material=mats[hex]||(mats[hex]=rimMat(hex,bold));
}
