/* party2p — rocks in Hot Potato
   They lie about the arena. Walk over one to pick it up, throw it, and whoever it hits
   stands stunned for STUN seconds, seeing themselves from behind (camera.js). A rock comes
   back to its place after ROCK_BACK seconds. The host decides who picks up and who is hit:
     grab {i,id}      player id took rock i
     toss {id,p,v}    thrown from p with speed v; every machine flies its own copy
     stun {id,by,k}   player id was hit by a rock from player by, knocked towards k
   A guest only asks: 'throw' with its yaw and pitch. */
import {PAL,GRAV} from './constants.js';
import {clamp,rnd,lin,now} from './utils.js';
import {G,CAM,IN,ME,players,me,aliveList,touch,keys,inRound,firstPerson,LOW} from './state.js';
import {num} from './guard.js';
import {NET,netEvent,netSend} from './net.js';
import {scene,camera} from './renderer.js';
import {tagMap,tagRay} from './potato-map.js';
import {burst} from './confetti.js';
import {announce,toast} from './ui.js';
import {A} from './audio.js';
import {soundAt,soundBy} from './ears.js';
import {aimFrom} from './view.js';
import {beanSize} from './twist.js';
import {jolt} from './feel.js';

export const ROCK_V=19,STUN=.5;
const ROCK_BACK=11,SAFE=1.6,                    /* SAFE = seconds after a stun before the next one can hit */
      FAT=.62,ROCK_R=.21,KNOCK=2.6;               /* FAT = how near its middle a rock hits a bean, the rock's own ROCK_R included */
/* the hand comes down with a crouch, and so does the head: some rocks fly over */
function handY(p){return p.y+(1.55-LOW*p.low)*beanSize();}
var flying=[],held=false;                       /* held: the button is still down from the last throw */

/* ---- looks: rocks on the ground, in hands and in the air share one pool ---- */
var rockGeo=(function(){
  var g=new THREE.IcosahedronGeometry(.5,1),a=g.attributes.position;
  for(var i=0;i<a.count;i++){
    var x=a.getX(i),y=a.getY(i),z=a.getZ(i),r=1+.2*Math.sin(x*7+y*5)*Math.cos(z*6-y*3)+.08*Math.sin(z*13+x*9);
    a.setXYZ(i,x*r*1.12,y*r*.82,z*r);
  }
  g.computeVertexNormals();return g;
})();
var rockM=new THREE.MeshStandardMaterial({color:lin('#8c8f96'),roughness:.9,metalness:0,flatShading:true});
var ringM=new THREE.MeshBasicMaterial({color:lin(PAL.cyan),transparent:true,opacity:.6,depthWrite:false,fog:false});
var ringG=new THREE.RingGeometry(.44,.54,32),starM=new THREE.MeshBasicMaterial({color:lin(PAL.amber),fog:false});
var starG=(function(){
  var s=new THREE.Shape();
  for(var i=0;i<10;i++){var a=i*Math.PI/5,r=i%2?.42:1;s[i?'lineTo':'moveTo'](Math.sin(a)*r,Math.cos(a)*r);}
  return new THREE.ExtrudeGeometry(s,{depth:.3,bevelEnabled:false});
})();
var pools={rock:[],ring:[],star:[]},used={};
function take(kind,geo,mat){
  var i=used[kind]++,m=pools[kind][i];
  if(!m){m=pools[kind][i]=new THREE.Mesh(geo,mat);scene.add(m);}
  m.visible=true;return m;
}
function rockAt(x,y,z,s){var m=take('rock',rockGeo,rockM);m.position.set(x,y,z);m.scale.setScalar(s);m.castShadow=true;return m;}

/* ---- rules ---- */
export function rocksReset(){flying.length=0;G.rockT=[];players.forEach(function(p){p.rock=false;p.stunT=p.stunSafe=0;});CAM.out=0;}
function there(i){return !(G.rockT[i]>0);}
/* rocks waiting to be picked up */
export function rockSpots(){return tagMap.rocks.filter(function(r,i){return there(i);});}
/* for the snapshot: one bit for each rock that is there */
export function rockMask(){return tagMap.rocks.reduce(function(m,r,i){return there(i)?m|1<<i:m;},0);}
export function takeRockMask(m){for(var i=0;i<tagMap.rocks.length;i++)G.rockT[i]=m>>i&1?0:1;}
export function hasRock(){var p=me();return G.mode==='tag'&&G.phase==='play'&&!!p&&p.alive&&!p.spec&&!!p.rock;}
/* host: p throws. yaw and pitch in radians */
export function rockThrow(p,yaw,pitch){
  if(!p.rock||!p.alive||G.mode!=='tag'||G.phase!=='play')return;
  var c=Math.cos(pitch);
  netEvent('toss',{id:p.id,p:[+p.x.toFixed(2),+handY(p).toFixed(2),+p.z.toFixed(2)],
    v:[+(Math.sin(yaw)*c*ROCK_V).toFixed(2),+(Math.sin(pitch)*ROCK_V).toFixed(2),+(Math.cos(yaw)*c*ROCK_V).toFixed(2)]});
}
/* host: a guest wants to throw */
export function rockFromGuest(p,d){
  var y=num(d.y,NaN),q=num(d.p,NaN);
  if(isFinite(y)&&isFinite(q))rockThrow(p,y,clamp(q,-1.5,1.5));
}
function myThrow(){
  var want=IN.fire||touch.fire||!!keys['f'];
  if(!want)held=false;
  if(!want||held||!hasRock()||G.paused||G.screen!=='hud'||me().stunT>0)return;
  held=true;
  /* a touch upwards, so that it lands where the crosshair is at a middling distance */
  var m=me(),at=aimFrom(m,m.x,handY(m),m.z,CAM.yaw,CAM.pitch),y=at.yaw*Math.PI/180,q=Math.min(1.5,at.pitch*Math.PI/180+.09);
  if(NET.role==='guest'){me().rock=false;netSend(NET.hostConn,{t:'ev',k:'throw',y:+y.toFixed(3),p:+q.toFixed(3)});}
  else rockThrow(me(),y,q);
}
export function rockEvent(d){
  var p=players.get(d.id),q;
  if(!p||G.mode!=='tag')return;
  if(d.k==='grab'){
    p.rock=true;G.rockT[d.i]=ROCK_BACK;
    if(p.id===ME)A.sfx('pickup');
  }else if(d.k==='toss'){
    p.rock=false;
    flying.push({by:p.id,x:d.p[0],y:d.p[1],z:d.p[2],vx:d.v[0],vy:d.v[1],vz:d.v[2],t:0,a:rnd(0,6)});
    soundBy(p,34,function(){A.noise(.14,9,1100,.4);});
  }else if(d.k==='stun'){
    q=players.get(d.by);
    p.stunT=STUN;p.stunSafe=STUN+SAFE;
    if(p.id===ME||(p.bot&&NET.role==='host')){p.kx=d.v[0]*KNOCK;p.kz=d.v[1]*KNOCK;}
    flying=flying.filter(function(r){
      if(r.by!==d.by||Math.hypot(r.x-p.x,r.z-p.z)>4)return true;
      return false;
    });
    burst(p.rx,p.ry+1.3,p.rz,10,'#a9adb5',3,4);burst(p.rx,p.ry+1.6,p.rz,6,PAL.amber,2,4);
    if(p.parts)p.parts.sqV-=3;
    if(p.id===ME){announce('STUNNED!',PAL.amber,'bonk');jolt(.6,d.v[0],d.v[1]);if(q)toast(q.name+' hit you with a rock',PAL.amber);}
    else if(d.by===ME){toast('You stunned '+p.name+'!',PAL.acid);A.sfx('hit');}
    else{toast(q?q.name+' stunned '+p.name:p.name+' is stunned',PAL.amber);soundBy(p,38,function(){A.tone(210,.16,'triangle',-120,6,.75);});}
  }
}
/* every machine, each step of play, on game time */
export function rocksTick(dt){
  if(G.mode!=='tag')return;
  var host=NET.role==='host',i,alive=aliveList(),size=beanSize(),fat=ROCK_R+(FAT-ROCK_R)*size;
  players.forEach(function(p){p.stunT=Math.max(0,p.stunT-dt);p.stunSafe=Math.max(0,p.stunSafe-dt);});
  myThrow();
  if(host)for(i=0;i<tagMap.rocks.length;i++){
    if(G.rockT[i]>0){G.rockT[i]-=dt;continue;}
    var r=tagMap.rocks[i],w=alive.find(function(p){return !p.rock&&Math.abs(p.y-r.y)<1&&Math.hypot(p.x-r.x,p.z-r.z)<.95;});
    if(w)netEvent('grab',{i:i,id:w.id});
  }
  flying.slice().forEach(function(f){
    /* short steps, or a fast one would skip past a bean */
    var n=Math.max(1,Math.ceil(dt*90)),h=dt/n;
    for(var s=0;s<n;s++){
      f.t+=h;f.vy-=GRAV*.5*h;
      var v=Math.hypot(f.vx,f.vy,f.vz),l=v*h;
      if(tagRay(f.x,f.y,f.z,f.vx/v,f.vy/v,f.vz/v,l+.12)<l+.12||f.t>4||f.y<-6){
        flying.splice(flying.indexOf(f),1);
        burst(f.x,f.y,f.z,7,'#a9adb5',2.2,3);soundAt(f.x,f.y,f.z,34,function(){A.noise(.09,16,700,.65);});
        return;
      }
      f.x+=f.vx*h;f.y+=f.vy*h;f.z+=f.vz*h;
      if(!host)continue;
      var q=alive.find(function(p){
        return p.id!==f.by&&p.alive&&!(p.stunSafe>0)&&f.y>p.y-.1&&f.y<p.y+(2.05-LOW*p.low)*size&&Math.hypot(p.x-f.x,p.z-f.z)<fat;});
      if(q){
        var o=Math.hypot(f.vx,f.vz)||1;
        flying.splice(flying.indexOf(f),1);
        netEvent('stun',{id:q.id,by:f.by,v:[+(f.vx/o).toFixed(2),+(f.vz/o).toFixed(2)]});
        return;
      }
    }
  });
}
/* draws them all; after the camera has moved, so the rock in your own hand keeps up */
var _v=new THREE.Vector3();
export function rocksDraw(){
  var k,t=now();for(k in pools)used[k]=0;
  if(G.mode==='tag'&&inRound()){
    tagMap.rocks.forEach(function(r,i){
      if(!there(i))return;
      rockAt(r.x,r.y+.42+Math.sin(t*2.2+i)*.07,r.z,.62).rotation.set(.3,t*.9+i,.2);
      var o=take('ring',ringG,ringM);o.position.set(r.x,r.y+.03,r.z);o.rotation.set(-Math.PI/2,0,0);o.scale.setScalar(1.25+Math.sin(t*3+i)*.08);
    });
    flying.forEach(function(f){rockAt(f.x,f.y,f.z,.42).rotation.set(f.t*13+f.a,f.t*9,f.a);});
    players.forEach(function(p){
      if(!p.alive||p.spec||!p.parts)return;
      if(p.stunT>0&&!firstPerson(p))for(var i=0;i<4;i++){
        var a=t*7+i*Math.PI/2,s=take('star',starG,starM);
        s.position.set(p.rx+Math.sin(a)*.62,p.ry+(2.12-LOW*p.low)*beanSize()+Math.sin(a*2)*.06,p.rz+Math.cos(a)*.62);s.rotation.set(0,a,0);s.scale.setScalar(.13);
      }
      if(!p.rock)return;
      if(firstPerson(p)){
        camera.updateMatrixWorld();
        _v.set(.42,-.36+Math.sin(t*10)*.012*clamp(p.speed/6,0,1),-.72);camera.localToWorld(_v);
        var m=rockAt(_v.x,_v.y,_v.z,.18);m.quaternion.copy(camera.quaternion);m.castShadow=false;return;
      }
      var arm=p.parts.arms[1];arm.updateWorldMatrix(true,false);_v.set(0,-.42,.1);arm.localToWorld(_v);
      rockAt(_v.x,_v.y,_v.z,.34);
    });
  }
  for(k in pools)for(var j=used[k];j<pools[k].length;j++)pools[k][j].visible=false;
}
/* the view while stunned: 0 = through your own eyes, 1 = from behind */
export function stunView(dt){
  var p=me(),on=G.mode==='tag'&&p&&p.stunT>0&&p.alive;
  CAM.out=on?Math.min(1,CAM.out+dt/.13):Math.max(0,CAM.out-dt/.16);
  return CAM.out*CAM.out*(3-2*CAM.out);
}
