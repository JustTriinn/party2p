/* party2p — assets module (split from the original single-file build) */
import {lin} from './utils.js';
import {scene} from './renderer.js';

/* Rounded, beveled unit box (bounds -0.5..0.5 on every axis). */
function roundBoxGeo(r,seg){
  var s=new THREE.Shape(),h=.5;
  s.moveTo(-h+r,-h);
  s.lineTo(h-r,-h);s.quadraticCurveTo(h,-h,h,-h+r);
  s.lineTo(h,h-r);s.quadraticCurveTo(h,h,h-r,h);
  s.lineTo(-h+r,h);s.quadraticCurveTo(-h,h,-h,h-r);
  s.lineTo(-h,-h+r);s.quadraticCurveTo(-h,-h,-h+r,-h);
  var g=new THREE.ExtrudeGeometry(s,{depth:1-2*r,bevelEnabled:true,bevelSegments:seg,bevelSize:r,bevelThickness:r,curveSegments:seg});
  g.rotateX(-Math.PI/2);
  g.computeBoundingBox();
  var bb=g.boundingBox;
  g.translate(-(bb.min.x+bb.max.x)/2,-(bb.min.y+bb.max.y)/2,-(bb.min.z+bb.max.z)/2);
  g.scale(1/(bb.max.x-bb.min.x),1/(bb.max.y-bb.min.y),1/(bb.max.z-bb.min.z));
  return g;
}
export const GEO={box:new THREE.BoxGeometry(1,1,1),rbox:roundBoxGeo(.08,3),sphere:new THREE.SphereGeometry(.5,32,20),
  plane:new THREE.PlaneGeometry(1,1),circle:new THREE.CircleGeometry(.5,40)};
var matCache={};
export function std(hex,rough){
  var k='s'+hex+(rough||.62);
  if(!matCache[k])matCache[k]=new THREE.MeshStandardMaterial({color:lin(hex),roughness:Math.max(rough||.62,.72),metalness:.03});
  return matCache[k];
}
export function glow(hex,op){
  op=op==null?1:op; var k='g'+hex+op;
  if(!matCache[k])matCache[k]=new THREE.MeshBasicMaterial({color:lin(hex),transparent:op<1,opacity:op,depthWrite:op>=1,fog:false});
  return matCache[k];
}
export function mesh(geo,mat,x,y,z,sx,sy,sz,parent){
  var m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);
  m.scale.set(sx,sy==null?sx:sy,sz==null?sx:sz);(parent||scene).add(m);return m;
}
