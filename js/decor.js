/* party2p — decor module (split from the original single-file build) */
import {PAL,PCOLS} from './constants.js';
import {rnd,pick} from './utils.js';
import {GEO,std,glow,mesh} from './assets.js';

export const DECOR=[];
(function(){
  for(var i=0;i<18;i++){
    var a=i/18*Math.PI*2,r=rnd(38,60);
    var m=mesh(GEO.box,std(pick([PAL.violet,PAL.panel,PAL.surface])),Math.sin(a)*r,rnd(-5,18),Math.cos(a)*r,rnd(2,6),rnd(1,3),rnd(2,6));
    m.rotation.y=rnd(0,Math.PI);
    DECOR.push({m:m,x:m.position.x,y:m.position.y,z:m.position.z,ang:m.rotation.y,spin:rnd(-.1,.1),bob:rnd(0,6)});
  }
  for(var j=0;j<14;j++){
    var b=j/14*Math.PI*2,x=Math.sin(b)*32,z=Math.cos(b)*32;
    mesh(GEO.box,std(PAL.line),x,-2,z,.6,10,.6);
    var cap=mesh(GEO.box,glow(PCOLS[j%PCOLS.length]),x,3.2,z,1.7,.16,1.7);
    DECOR.push({m:cap,x:x,y:3.2,z:z,ang:0,spin:0,bob:j*.5});
  }
})();
