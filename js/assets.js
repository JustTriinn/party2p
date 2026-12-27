/* party2p — assets module (split from the original single-file build) */
import {lin} from './utils.js';
import {scene} from './renderer.js';

export const GEO={box:new THREE.BoxGeometry(1,1,1),sphere:new THREE.SphereGeometry(.5,18,14),
  plane:new THREE.PlaneGeometry(1,1),circle:new THREE.CircleGeometry(.5,20)};
var matCache={};
export function std(hex,rough){
  var k='s'+hex+(rough||.62);
  if(!matCache[k])matCache[k]=new THREE.MeshStandardMaterial({color:lin(hex),roughness:rough||.62,metalness:.05});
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
