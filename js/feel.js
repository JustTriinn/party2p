/* party2p — the feel of every gamemode: taking a hit, going out and winning.
   One place for all eight, so that none of them feels flatter than the others. Only looks,
   sounds and camera: nothing here changes who is hit, who is out or who wins, and nothing is
   sent. Every machine works it out from the events it gets anyway.
     hitFx     somebody took a knock        outFx    somebody is out
     swimFx    somebody fell in the water   winFx    somebody won the round
   The rings and beams are made once and hidden while not in use. */
import {PAL} from './constants.js';
import {lin,now,clamp} from './utils.js';
import {G,CAM,ME,players,me,aliveList,mustFinish,firstPerson} from './state.js';
import {TRACK_Z1} from './course.js';
import {scene} from './renderer.js';
import {burst} from './confetti.js';
import {announce} from './ui.js';
import {A} from './audio.js';
import {soundBy} from './ears.js';
import {sidesLeft,mates,bodyCol,teamName} from './teams.js';

const calm=matchMedia('(prefers-reduced-motion:reduce)');
/* ---- rings on the ground, racing outwards, and the red beam of RED LIGHT ---- */
function pool(n,geo){
  return Array.from({length:n},function(){
    var m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,fog:false,side:THREE.DoubleSide}));
    m.visible=false;scene.add(m);return {m:m,t:0,T:1,size:1,op:1};
  });
}
const rings=pool(6,new THREE.RingGeometry(.86,1,40).rotateX(-Math.PI/2)),
      beams=pool(5,new THREE.CylinderGeometry(.5,.5,1,6,1,true).rotateX(Math.PI/2));
/* a free one, or else the one that is nearly done */
function take(list,col,T,op){
  var o=list.reduce(function(a,b){return b.t<a.t?b:a;});
  o.t=o.T=T;o.op=op;o.m.material.color.copy(lin(col));o.m.material.opacity=op;o.m.visible=true;
  return o;
}
export function ring(x,y,z,size,col,T){
  var o=take(rings,col,T||.45,.85);
  o.size=size;o.m.position.set(x,y+.07,z);o.m.scale.setScalar(.3);
}
function beam(p){
  var o=take(beams,PAL.red,.4,.9),s=p.rx<0?-1:1,x=s*1.5,y=15,z=TRACK_Z1+7.8,l=Math.hypot(p.rx-x,p.ry+1-y,p.rz-z);
  o.size=0;o.m.position.set((x+p.rx)/2,(y+p.ry+1)/2,(z+p.rz)/2);o.m.scale.set(.16,.16,l);o.m.lookAt(p.rx,p.ry+1,p.rz);
}

/* ---- my own view ---- */
/* hard = 0 to 1; (nx,nz) = where it throws me. The view tips over that way, and comes back */
export function jolt(hard,nx,nz){
  if(CAM.red<.3)CAM.red=.5+.5*hard;
  CAM.shake=Math.max(CAM.shake,.25+.45*hard);
  if(calm.matches||!nx&&!nz)return;
  var y=CAM.yaw*Math.PI/180;
  CAM.roll=clamp((nz*Math.sin(y)-nx*Math.cos(y))*(2+5*hard),-7,7);
}

/* ---- hits ---- */
var heard={},swept=0;
/* p was knocked towards (nx,nz) by q. Each machine only sees knocks of those it moves, and a
   knock between two of them comes twice: it is heard once. */
export function hitFx(p,nx,nz,hard,q){
  if(p.parts)p.parts.sqV-=1.4+2.2*hard;                /* squashed, then wobbles out */
  if(p.id===ME){jolt(hard,nx,nz);A.sfx('bonk');return;}
  if(q&&q.id===ME)return;                              /* I hear my own side of it */
  var t=now(),k=q?[p.id,q.id].sort().join():p.id;
  if(t-swept>5){heard={};swept=t;}
  if(t-(heard[k]||-9)<.3)return;
  heard[k]=t;soundBy(p,24,function(){A.sfx('thud');});
}
/* into the sea, and back to a start or checkpoint. at = height of the water, say = what I read */
export function swimFx(p,at,say){
  ring(p.x,at,p.z,3.4,PAL.cyan,.6);
  if(p.id===ME){CAM.shake=Math.max(CAM.shake,.45);if(say)announce(say,PAL.cyan);}
  soundBy(p,38,function(){A.sfx('splash');});
}

/* ---- going out ---- */
/* before the camera leaves for somebody else */
export function outFx(p,cause,by){
  var x=p.rx,y=p.ry,z=p.rz,col=bodyCol(p),lava=G.mode==='lava'||G.mode==='tile';
  if(cause==='lava'||(cause==='fell'&&lava)){
    if(cause==='lava')y=G.lavaH;
    burst(x,y+.3,z,24,PAL.orange,4,10);burst(x,y+.3,z,10,PAL.amber,2.5,12);ring(x,y+.1,z,4,PAL.orange,.6);
  }else if(cause==='moved'){
    beam(p);burst(x,y+1,z,18,PAL.red,4,6);ring(x,y,z,2.6,PAL.red);
  }else if(cause!=='boom'&&cause!=='blast')ring(x,y,z,2.8,col);   /* the potato has its own wave */
  burst(x,y+1,z,22,col,5,7);
  if(p.id===ME){CAM.red=1;CAM.shake=Math.max(CAM.shake,.8);A.sfx('ko');return;}
  soundBy(p,60,function(){A.sfx(cause==='moved'?'caught':cause==='lava'||cause==='fell'?'splash':cause==='color'?'drop':'pop');},.25);
  if(by===ME)A.sfx('kill');
}

/* ---- winning ---- */
var won=null,party=[];
export function feelRound(){won=null;party=[];}
export function wonBy(id){return !!won&&won.indexOf(id)>=0;}
/* confetti over somebody for a while, wherever they go */
export function cheer(p,sec){
  ring(p.rx,p.ry,p.rz,4.5,PAL.amber,.7);
  party.push({p:p,t:sec,next:0});
}
/* they won, before the results come up. Nothing to do for who is not the winner: they are
   watching, and the results say it */
export function winFx(list){
  if(won||!list.length)return;
  won=list.map(function(p){return p.id;});
  list.forEach(function(p){cheer(p,1.8);});
  var m=me(),mate=list.some(function(p){return mates(p,m);});
  if(wonBy(ME)||mate){announce(mate||teamName(m)?'YOUR TEAM WINS!':'YOU WIN THE ROUND!',PAL.amber,'win');won.push(ME);}
}
/* after every elimination: is there only one left? Not where you win by getting somewhere */
export function lastOne(){
  if(G.phase!=='play'||G.mode==='freeze'||G.mode==='hill'||mustFinish()||G.starters<2||sidesLeft()!==1)return;
  winFx(aliveList());
}
/* the results are in: true if I already had my fanfare */
export function resultFx(rows){
  var had=wonBy(ME);
  if(!won&&rows.length&&rows[0][4]!==-1)rows.forEach(function(r){var p=players.get(r[0]);if(r[1]===1&&p&&p.alive)cheer(p,1.8);});
  return had;
}

/* every frame */
export function feelTick(dt){
  rings.forEach(function(o){
    if(o.t<=0)return;
    o.t-=dt;if(o.t<=0){o.m.visible=false;return;}
    var k=o.t/o.T;o.m.scale.setScalar(.3+(o.size-.3)*(1-k*k));o.m.material.opacity=o.op*k;
  });
  beams.forEach(function(o){
    if(o.t<=0)return;
    o.t-=dt;if(o.t<=0){o.m.visible=false;return;}
    o.m.material.opacity=o.op*o.t/o.T;
  });
  CAM.roll=Math.abs(CAM.roll)<.05?0:CAM.roll*Math.exp(-7*dt);
  if(party.length)party=party.filter(function(o){
    o.t-=dt;o.next-=dt;
    if(o.next<=0){
      o.next=.16;
      /* through your own eyes: in front of you, not in your face */
      var y=CAM.yaw*Math.PI/180,far=firstPerson(o.p)?3:0;
      burst(o.p.rx+Math.sin(y)*far,o.p.ry+1.2,o.p.rz+Math.cos(y)*far,12,null,2.6,8);
    }
    return o.t>0;
  });
}
