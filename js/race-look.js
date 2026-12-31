/* party2p — MAD DASH look: a painted funfair pier standing in the sea.
   One colour code throughout: pink and white stripes knock you over, yellow and
   white carries you, blue is in the way, and everything pale is floor.
   Bars and platforms are redrawn every frame from the race clock (raceFx). */
import {MAXP} from './constants.js';
import {lin,mulberry32} from './utils.js';
import {G,players,firstPerson} from './state.js';
import {GEO,glow} from './assets.js';
import {stone} from './surfaces.js';
import {course,rideAt,barAngle,BAR_LOW,BAR_HIGH,BAR_THICK,POST} from './race.js';
import {rocketRound,burning} from './race-twist.js';

var _m=new THREE.Matrix4(),_r=new THREE.Matrix4(),_q=new THREE.Quaternion(),_p=new THREE.Vector3(),_s=new THREE.Vector3(1,1,1),_o=new THREE.Vector3(1,1,1),UP=new THREE.Vector3(0,1,0);
/* top and side of the floors of each leg */
var DECK=[['#ecdcc2','#e2795f'],['#cfe5da','#3f9e95'],['#dcd2ee','#7d63c4'],['#e3e8c6','#8a9a3a'],['#f0d3dc','#b0567f'],['#d3e2ee','#5d7f9e']];
var PINK='#f0287f',WHITE='#f4eee6',YELLOW='#ffc02e',BLUE='#3b78c9';

/* smooth painted surface with a pattern in metres, whatever the size of the piece.
   stripe: slanted bands of width `size`; check: squares on top, plain sides */
var paints={};
function paint(kind,a,b,size,light){
  var k=[kind,a,b,size,light].join();
  if(paints[k])return paints[k];
  var m=paints[k]=new THREE.MeshStandardMaterial({color:lin(a),roughness:.55,metalness:0});
  m.customProgramCacheKey=function(){return 'race-'+kind;};
  m.onBeforeCompile=function(sh){
    sh.uniforms.uB={value:lin(b)};sh.uniforms.uSize={value:size};sh.uniforms.uLit={value:light||0};
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vRp; varying vec3 vRn; varying vec3 vRs;')
      .replace('#include <begin_vertex>',['#include <begin_vertex>','mat4 rm=modelMatrix;',
        '#ifdef USE_INSTANCING','rm=modelMatrix*instanceMatrix;','#endif',
        'vRs=vec3(length(rm[0].xyz),length(rm[1].xyz),length(rm[2].xyz)); vRp=position*vRs; vRn=normal;'].join('\n'));
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform vec3 uB; uniform float uSize; uniform float uLit; varying vec3 vRp; varying vec3 vRn; varying vec3 vRs;')
      .replace('#include <color_fragment>',['#include <color_fragment>',
        kind==='check'?[
          'float top=smoothstep(.6,.8,vRn.y);',
          'vec2 n=max(vec2(1.0),floor(vRs.xz/uSize+.5)),c=(vRp.xz/vRs.xz+.5)*n,w=fwidth(c)+.0001;',
          'vec2 tri=abs(fract(c*.5)-.5)*2.0,sq=clamp((tri-.5)/w,-1.0,1.0);',
          'float far=1.0-smoothstep(.25,.9,max(w.x,w.y)),chk=.5+.5*sq.x*sq.y*far;',
          'vec2 ed=vRs.xz*.5-abs(vRp.xz); float rim=1.0-smoothstep(.16,.16+fwidth(ed.x)+fwidth(ed.y)+.01,min(ed.x,ed.y));',
          'vec3 floorC=diffuseColor.rgb*mix(.80,.97,chk);',
          'diffuseColor.rgb=mix(uB,mix(floorC,uB,rim*.85),top);'].join('\n')
        :[
          'float q=(vRp.x+vRp.y+vRp.z)/uSize,fw=fwidth(q)+.0001;',
          'float band=clamp((abs(fract(q*.5)-.5)*2.0-.5)/(fw*.9)+.5,0.0,1.0);',
          'diffuseColor.rgb=mix(diffuseColor.rgb,uB,mix(band,.5,smoothstep(.5,1.4,fw)));'].join('\n')].join('\n'))
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*uLit;');
  };
  return m;
}
/* shapes, made on first use and kept */
var K=null;
function kit(){
  if(K)return K;
  K={cyl:new THREE.CylinderGeometry(.5,.5,1,28),pole:new THREE.CylinderGeometry(.5,.5,1,10),
    tube:new THREE.CylinderGeometry(.5,.5,1,18),ring:new THREE.TorusGeometry(.5,.13,10,28),
    flag:null,arrow:null,cone:new THREE.ConeGeometry(.5,1,18)};
  K.tube.rotateX(Math.PI/2);                          /* lies along z */
  K.ring.rotateX(Math.PI/2);
  var s=new THREE.Shape();s.moveTo(-.5,0);s.lineTo(.5,0);s.lineTo(0,-1);
  K.flag=new THREE.ExtrudeGeometry(s,{depth:.03,bevelEnabled:false});
  var a=new THREE.Shape();
  [[-.5,-.5],[0,0],[.5,-.5],[.5,-.05],[0,.45],[-.5,-.05]].forEach(function(p,i){a[i?'lineTo':'moveTo'](p[0],-p[1]);});
  K.arrow=new THREE.ShapeGeometry(a);K.arrow.rotateX(-Math.PI/2); /* flat, pointing along +z */
  return K;
}
/* word on a banner */
var signs={};
function sign(text,bg,fg){
  var flip=course.mirror,key=text+(flip?'<':'');     /* back to front on a mirrored track */
  if(signs[key])return signs[key];
  var cv=document.createElement('canvas');cv.width=512;cv.height=96;
  var g=cv.getContext('2d');g.fillStyle=bg;g.fillRect(0,0,512,96);if(flip){g.translate(512,0);g.scale(-1,1);}
  g.font='700 74px "Space Grotesk", sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.fillStyle=fg;g.fillText(text,256,52);
  var t=new THREE.CanvasTexture(cv);t.encoding=THREE.sRGBEncoding;t.anisotropy=4;
  return signs[key]=new THREE.MeshStandardMaterial({map:t,roughness:.7});
}
/* pieces that turn: the batcher only places upright ones */
function turned(list,geo,mat,x,y,z,sx,sy,sz,ry,rx,rz){
  var k=geo.id+'_'+mat.id,b=list[k]||(list[k]={geo:geo,mat:mat,m:[]});
  b.m.push(new THREE.Matrix4().compose(_p.set(x,y,z),_q.setFromEuler(new THREE.Euler(rx||0,ry||0,rz||0,'YXZ')),_s.set(sx,sy,sz)));
}
function instances(b,group,cast){
  var im=new THREE.InstancedMesh(b.geo,b.mat,b.m.length);
  b.m.forEach(function(m,i){im.setMatrixAt(i,m);});
  im.castShadow=cast;im.receiveShadow=true;im.frustumCulled=false;im.userData.shared=true;
  group.add(im);return im;
}

var movers=[];                                        /* {im, m: local matrices, of: bar or platform for each} */
export function clearRace(){movers=[];rockets=null;}
export function buildRace(group,b){
  var k=kit(),odd={},rng=mulberry32((G.lavaSeed>>>0)||1),i;
  var cream=paint('stripe',WHITE,WHITE,1),steel=stone('#8c97a6',{tile:3}),wood=stone('#8a5a3a',{tile:2});
  course.solid.forEach(function(o){
    var d=DECK[o.leg],y=o.h-o.t/2;
    if(o.r){
      b.add(k.cyl,paint('check',o.kind==='post'?YELLOW:d[0],d[1],1.1),o.x,y,o.z,o.w,o.t,o.d,2);
      b.add(k.cyl,steel,o.x,(o.h-o.t-13)/2,o.z,o.w*.42,o.h-o.t+13,o.w*.42,1);
      b.add(k.ring,paint('stripe',PINK,WHITE,.7),o.x,-11.7,o.z,o.w*.62,o.w*.62,o.w*.62);
    }else if(o.kind==='rail'){
      b.add(GEO.rbox,paint('stripe',BLUE,WHITE,.9),o.x,o.h-.1,o.z,o.w,.22,o.d,2);
      for(var z=o.z-o.d/2+.4;z<o.z+o.d/2;z+=2.53)b.add(GEO.box,steel,o.x,o.h-.45,z,.16,.7,.16,2);
    }else if(o.kind==='wall'||o.kind==='box'){
      b.add(GEO.rbox,paint('stripe',BLUE,o.kind==='box'?'#5b95dd':'#2f66b3',1.3),o.x,y,o.z,o.w,o.t,o.d,2);
      b.add(GEO.rbox,cream,o.x,o.h-.07,o.z,o.w+.08,.18,o.d+.08,2);
    }else{
      b.add(GEO.box,paint('check',d[0],d[1],o.kind==='beam'?.75:1.25),o.x,y,o.z,o.w,o.t,o.d,2);
      if(o.kind==='stair')return;
      /* the pier's legs, with a brace between each pair */
      var nz=Math.max(1,Math.round(o.d/7)),wx=Math.max(0,o.w/2-.7);
      for(i=0;i<=nz;i++){
        var pz=o.z-o.d/2+.6+(o.d-1.2)*i/nz,len=o.h-o.t+13;
        (wx>1?[-wx,wx]:[0]).forEach(function(px){b.add(k.pole,wood,o.x+px,o.h-o.t-len/2,pz,.5,len,.5,1);});
        if(wx>1)b.add(GEO.box,wood,o.x,o.h-o.t-.5,pz,wx*2,.3,.3,1);
      }
    }
  });
  /* the stairs are solid down to the beam that carries them */
  course.solid.filter(function(o){return o.kind==='stair';}).forEach(function(o){
    b.add(GEO.box,paint('stripe',DECK[o.leg][1],DECK[Math.min(DECK.length-1,o.leg+1)][1],1),o.x,o.h-o.t-.2,o.z,o.w>o.d?o.w*.96:o.w,.4,o.w>o.d?o.d:o.d*.96,1);
    [-1,1].forEach(function(s){var q=o.w>o.d?[s*2.6,0]:[0,s*2.6];b.add(k.pole,wood,o.x+q[0],(o.h-o.t-13)/2,o.z+q[1],.45,o.h-o.t+13,.45,1);});
  });
  /* start and finish. f = {x,y,z on the middle of the track, fx,fz the way it goes, ux,uz to its side} */
  function arch(f,text,col){
    var ry=Math.atan2(f.fx,f.fz),x=f.x,y=f.y,z=f.z;
    [-1,1].forEach(function(s){
      b.add(k.cyl,paint('stripe',col,WHITE,1),x+f.ux*s*5.35,y+1.9,z+f.uz*s*5.35,.6,6.2,.6,2);
      b.add(GEO.sphere,glow(YELLOW),x+f.ux*s*5.35,y+5.3,z+f.uz*s*5.35,.8,.8,.8);
    });
    b.add(GEO.box,paint('stripe',col,WHITE,1),x,y+4.45,z,f.fx?.3:10.8,1.5,f.fx?10.8:.3,2);
    [-1,1].forEach(function(s){
      turned(odd,GEO.plane,sign(text,'#1d1240','#fff6e4'),x+f.fx*s*.17,y+4.45,z+f.fz*s*.17,6.4,1.2,1,s>0?ry:ry+Math.PI);});
  }
  var S=course.start,F=course.finish;
  arch({x:S.x,y:S.y,z:S.z+4.1,fx:0,fz:1,ux:1,uz:0},'MAD DASH',PINK);
  arch(F,'FINISH',BLUE);
  for(i=0;i<32;i++){
    var cu=-4.69+(i%16)*.625,cv=.1+(i>>4)*.625;
    b.add(GEO.box,(i+(i>>4))%2?cream:paint('stripe','#23262f','#23262f',1),F.x+F.ux*cu+F.fx*cv,F.y+.012,F.z+F.uz*cu+F.fz*cv,.625,.024,.625,1);
  }
  /* arrows on the floor where the way turns */
  function arrow(x,y,z,leg,ry){
    for(var n=0;n<2;n++)turned(odd,k.arrow,paint('stripe',DECK[leg][1],DECK[leg][1],1),x+Math.sin(ry)*n*1.3,y+.02,z+Math.cos(ry)*n*1.3,2.2,1,2,ry);
  }
  arrow(S.x,S.y,S.z+1.3,0,0);
  course.turns.forEach(function(q){arrow(q.x+q.fx*1.9,q.y,q.z+q.fz*1.9,q.leg,Math.atan2(q.fx,q.fz));});
  /* fences on the corners, so nobody runs straight on into the sea */
  function fence(x,y,z,w,d){
    b.add(GEO.rbox,paint('stripe',YELLOW,WHITE,.9),x,y+.95,z,w,.24,d,2);
    var n=Math.round(Math.max(w,d)/2);
    for(var j=0;j<=n;j++)b.add(GEO.box,steel,x+(w>d?(j/n-.5)*(w-.3):0),y+.45,z+(d>w?(j/n-.5)*(d-.3):0),.16,.9,.16,2);
  }
  course.solid.filter(function(o){return o.kind==='fence';}).forEach(function(o){fence(o.x,o.h-1.1,o.z,o.w,o.d);});
  /* strings of flags along both sides of every straight part */
  var cols=[PINK,YELLOW,BLUE,'#35b59a'].map(function(c){return paint('stripe',c,c,1);});
  course.runs.forEach(function(r){
    var ry=Math.atan2(r.fx,r.fz),end=r.n*2,y=r.y;
    [-1,1].forEach(function(s){
      function X(v){return r.x+r.ux*s*5.5+r.fx*v;}
      function Z(v){return r.z+r.uz*s*5.5+r.fz*v;}
      for(var p=0;p<=end;p++){
        var v=p*10;
        b.add(k.pole,cream,X(v),y+1.4,Z(v),.16,6.4,.16,2);
        b.add(GEO.sphere,glow(YELLOW),X(v),y+4.7,Z(v),.36,.36,.36);
        if(p<end)for(var n=1;n<8;n++){
          var t=n/8,sag=4.4-Math.sin(t*Math.PI)*.8;
          turned(odd,k.flag,cols[(n+p)%4],X(v+t*10),y+sag,Z(v+t*10),.62,.72,1,ry+Math.PI/2);
        }
        /* the string they hang on */
        if(p<end)for(n=0;n<10;n++){
          var a0=4.41-Math.sin(n/10*Math.PI)*.8,a1=4.41-Math.sin((n+1)/10*Math.PI)*.8;
          turned(odd,GEO.box,cream,X(v+n+.5),y+(a0+a1)/2,Z(v+n+.5),.03,.03,1.04,ry,Math.atan(a0-a1));
        }
      }
    });
  });
  /* buoys in the water */
  for(i=0;i<16;i++){
    var a=i/16*Math.PI*2+rng()*.3,r=Math.max(54,Math.hypot(course.half[0],course.half[1])+4)+rng()*20;
    b.add(k.cone,paint('stripe',i%2?PINK:YELLOW,WHITE,.8),Math.sin(a)*r,-10.9,Math.cos(a)*r,1.8,2.6,1.8,1);
    b.add(k.ring,cols[i%4],Math.sin(a)*r,-11.8,Math.cos(a)*r,2.6,2.6,2.6);
  }
  b.flush();
  Object.keys(odd).forEach(function(key){instances(odd[key],group,odd[key].geo===k.flag);});

  /* moving pieces */
  var parts={};
  function part(of,geo,mat,x,y,z,sx,sy,sz,ry){
    var key=geo.id+'_'+mat.id,q=parts[key]||(parts[key]={geo:geo,mat:mat,m:[],of:[]});
    q.m.push(new THREE.Matrix4().compose(_p.set(x,y,z),_q.setFromAxisAngle(UP,ry||0),_s.set(sx,sy,sz)));q.of.push(of);
  }
  var hot=paint('stripe',PINK,WHITE,.8,.12),ride=paint('stripe',YELLOW,WHITE,.8,.05),deck=paint('check',YELLOW,'#e07b1c',1.05);
  course.bars.forEach(function(o){
    var h=BAR_HIGH-BAR_LOW,y=(BAR_HIGH+BAR_LOW)/2;
    part(o,k.tube,hot,0,y,0,BAR_THICK*2,h,o.r*2);
    [-1,1].forEach(function(s){part(o,GEO.sphere,glow(PINK),0,y,s*o.r,h*1.15,h*1.15,h*1.15);});
    part(o,k.cyl,paint('stripe',BLUE,WHITE,.6),0,.75,0,POST*2,1.5,POST*2);
    part(o,GEO.sphere,glow(YELLOW),0,1.65,0,.7,.7,.7);
  });
  course.rides.forEach(function(o){
    part(o,GEO.rbox,deck,0,-.2,0,o.w,.4,o.d);
    part(o,GEO.rbox,ride,0,-.42,0,o.w+.12,.3,o.d+.12);
    /* arrows show which way it goes */
    var ry=o.ax?Math.PI/2:0;
    if(!o.ay)[-1,1].forEach(function(s){
      part(o,k.arrow,cream,Math.sin(ry)*s*.75,.02,Math.cos(ry)*s*.75,1.1,1,1,ry+(s<0?Math.PI:0));});
    else part(o,k.cyl,cream,0,-.19,0,1.2,.4,1.2);
    if(o.ay)part(o,k.cyl,steel,0,-7.5,0,.8,14,.8);
  });
  movers=Object.keys(parts).map(function(key){
    var q=parts[key],im=instances(q,group,q.geo!==k.arrow);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    return {im:im,m:q.m,of:q.of};
  });
  if(rocketRound())makeRockets(group);
  raceFx();
}
/* ROCKET START: everyone carries theirs on their back until it has burnt out */
var rockets=null;
function makeRockets(group){
  var k=kit(),red=paint('stripe',PINK,PINK,1),white=paint('stripe',WHITE,PINK,.3),hot=glow('#ff9a2e');
  rockets=[[k.tube,white,0,0,.2,.2,.62],[k.cone,red,0,.42,.21,.24,.21],[k.cone,hot,0,-.62,.2,.7,.2]].map(function(q,i){
    var im=new THREE.InstancedMesh(q[0],q[1],MAXP);
    im.frustumCulled=false;im.castShadow=i<2;im.userData.shared=true;im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);group.add(im);
    /* the tube lies along z and the cones point up: all of them stand upright, nose up; the flame hangs down */
    return {im:im,flame:i===2,m:new THREE.Matrix4().compose(new THREE.Vector3(q[2],q[3],0),
      _q.setFromEuler(new THREE.Euler(i===0?Math.PI/2:i===2?Math.PI:0,0,0)).clone(),new THREE.Vector3(q[4],q[5],q[6]))};
  });
}
function drawRockets(){
  var n=0;
  players.forEach(function(p){
    var b=burning(p);
    if(n>=MAXP||p.spec||!p.alive||(p.rkUsed&&!b)||firstPerson(p)||!p.root||!p.root.visible)return;
    var ry=p.root.rotation.y;
    _p.set(0,.95,-.5).applyMatrix4(p.root.matrixWorld);
    _m.compose(_p,_q.setFromEuler(new THREE.Euler(b?.9:.15,ry,0,'YXZ')),_o);
    rockets.forEach(function(r){
      _r.copy(_m).multiply(r.m);
      if(r.flame)_r.scale(_s.set(1,b?.7+.6*Math.random():0,1));
      r.im.setMatrixAt(n,_r);
    });
    n++;
  });
  rockets.forEach(function(r){r.im.count=n;r.im.instanceMatrix.needsUpdate=true;});
}
export function raceFx(){
  if(!movers.length||G.mode!=='race')return;
  if(rockets)drawRockets();
  var t=G.raceT;
  movers.forEach(function(v){
    v.of.forEach(function(o,i){
      if(o.r)_p.set(o.x,o.y,o.z);else _p.set(rideAt(o,t,'x'),rideAt(o,t,'y'),rideAt(o,t,'z'));
      _m.compose(_p,_q.setFromAxisAngle(UP,o.r?barAngle(o,t):0),_o).multiply(v.m[i]);
      v.im.setMatrixAt(i,_m);
    });
    v.im.instanceMatrix.needsUpdate=true;
  });
}
