/* party2p — the crown of a BOUNTY round (bounty.js), on the head of whoever leads the match.
   Gold with a red cap, so it is not mistaken for the king's crown that floats in KING OF THE HILL.
   It takes the place of a hat and of the antenna for that round. */
import {cloth,solid,join,SHAPES,ITEMS,goodWear,clothMat} from './wear.js';

var GOLD='#ffc83c',DARK='#d99a1e',RED='#d8283c',GEMS=['#35c7e8','#f4efff'],shape=null;
function crown(){
  var N=5;
  /* row = [height, radius, how much of it goes up into the points] */
  function at(r,a){var k=Math.abs((a/(Math.PI*2)*N%1+1)%1-.5)*2;return [r[1]*Math.sin(a),r[0]+r[2]*k,r[1]*.985*Math.cos(a)];}
  var parts=[
    cloth([[1.66,.37,0],[1.648,.4,0],[1.655,.425,0],[1.72,.43,0],[1.73,.412,0],[1.8,.425,.02],[1.84,.455,.24],[1.84,.435,.24],[1.79,.4,.02],[1.7,.385,0]],at,
      function(j){return j===2||j===1?DARK:GOLD;},{n:60}),
    cloth([[1.72,.395,0],[1.84,.37,0],[1.91,.28,0],[1.945,.15,0],[1.95,.001,0]],at,RED,{n:30})];
  for(var i=0;i<N;i++){
    var a=i/N*Math.PI*2,b=(i+.5)/N*Math.PI*2;
    parts.push(solid(SHAPES.BALL,GOLD,.448*Math.sin(a),2.1,.442*Math.cos(a),.045,.045,.045),
      solid(SHAPES.BALL,GEMS[i%2],.428*Math.sin(b),1.69,.422*Math.cos(b),.034,.028,.034));
  }
  return join(parts);
}
/* the outfit without its hat */
export function noHat(wear){return goodWear(wear).split(' ').filter(function(k){return k&&ITEMS[k].slot!=='hat';}).join(' ');}
/* a = p.parts of a bean that was just dressed */
export function putCrown(a){
  var m=new THREE.Mesh(shape||(shape=crown()),clothMat());m.castShadow=true;
  a.ant.in.children.forEach(function(o){o.visible=false;});
  a.neck.in.add(m);
}
