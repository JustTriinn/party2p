/* party2p — course module: the RED LIGHT track.
   Six challenge sections drawn from a pool and shuffled by the round's seed, so
   every client builds the same course. Layout only: world.js draws it, sim.js
   collides with it and walks bots along its routes.
     floors  walkable tops at y=0; the gaps between them are open water
     blocks  solid boxes standing on the floors
     sections[i].routes  waypoints [x,z] that get a bot through that section
   The track is centred on the origin so it stays clear of the distant islands. */
import {GOAL_Z} from './constants.js';
import {mulberry32,clamp} from './utils.js';

export const HALF_W=6.2,START_Z=-68,SPAWN_Z=-70,TRACK_Z0=-73,TRACK_Z1=GOAL_Z+8;
export const SEC_LEN=20,SEC_N=6,SEC_Z0=GOAL_Z-8-SEC_LEN*SEC_N;
/* each section opens with this much solid ground, which is also its checkpoint */
const REST=5,RUN=SEC_LEN-REST;

/* Every builder gets s, the z where its RUN metres begin. */
const KINDS={
  /* full-width walls, each with one doorway */
  gates:function(c,s,rng,sec){
    c.floor(0,s+RUN/2,12.4,RUN);
    var x=(rng()<.5?-1:1)*(2+rng()*2),route=[];
    [2.6,7.2,11.8].forEach(function(o,i){
      if(i)x=-Math.sign(x)*(.8+rng()*3.2);
      var L=x-1.5+HALF_W,R=HALF_W-x-1.5;
      c.block(-HALF_W+L/2,s+o,L,.8,2.5,'wall');c.block(HALF_W-R/2,s+o,R,.8,2.5,'wall');
      route.push([x,s+o-1.1],[x,s+o+1.1]);
    });
    sec.routes.push(route);
  },
  /* a forest of stone pillars */
  pillars:function(c,s,rng,sec){
    c.floor(0,s+RUN/2,12.4,RUN);
    for(var r=0;r<5;r++)(r%2?[-3,0,3]:[-4.5,-1.5,1.5,4.5]).forEach(function(x){
      c.block(x,s+1.6+r*2.9,1.25,1.25,1.7+rng()*1.5,'pillar');});
    [-3,0,3].forEach(function(x){
      var a=[],b=[];
      for(var r=0;r<5;r++){a.push([x+(r%2?1.5:0),s+1.6+r*2.9]);b.push([x-(r%2?1.5:0),s+1.6+r*2.9]);}
      sec.routes.push(a,b);
    });
  },
  /* low walls to jump */
  hurdles:function(c,s,rng,sec){
    c.floor(0,s+RUN/2,12.4,RUN);
    [2.4,6.1,9.8,13.5].forEach(function(o,i){c.block(0,s+o,12.4,.7,i%2?1.05:.75,'bar');});
    [-4,-1.4,1.4,4].forEach(function(x){sec.routes.push([[x,s]]);});
  },
  /* up two terraces and down again */
  steps:function(c,s,rng,sec){
    c.floor(0,s+RUN/2,12.4,RUN);
    c.block(0,s+3.4,12.4,3.2,1,'terrace');c.block(0,s+7,12.4,4,2,'terrace');c.block(0,s+10.6,12.4,3.2,1,'terrace');
    [-4,-1.4,1.4,4].forEach(function(x){sec.routes.push([[x,s]]);});
  },
  /* three channels of open water */
  gaps:function(c,s,rng,sec){
    c.floor(0,s+3.9,12.4,2.6);c.floor(0,s+9.1,12.4,2.6);c.floor(0,s+14,12.4,2);
    [-4,-1.4,1.4,4].forEach(function(x){sec.routes.push([[x,s-.7],[x,s+3.9],[x,s+9.1],[x,s+14]]);});
  },
  /* stepping stones */
  stones:function(c,s,rng,sec){
    var j=function(){return (rng()-.5)*.8;},z=[s+3.2,s+7.5,s+11.8];
    var A=[-4+j(),j(),4+j()],B=[-2.1+j(),2.1+j()],C=[-4+j(),j(),4+j()];
    [A,B,C].forEach(function(row,i){row.forEach(function(x){c.floor(x,z[i],2.6,2.6,'stone');});});
    [[0,0,0],[1,0,1],[1,1,1],[2,1,2],[1,0,0],[1,1,2]].forEach(function(k){
      sec.routes.push([[A[k[0]],s-.7],[A[k[0]],z[0]],[B[k[1]],z[1]],[C[k[2]],z[2]],[C[k[2]],s+RUN+1]]);});
  },
  /* narrow planks to a middle island and on to the other side */
  bridges:function(c,s,rng,sec){
    var a=[-3.4,3.4],b=rng()<.5?[0]:[-4.4,4.4],m=s+7.5;
    c.floor(0,m,10.4,3.4,'stone');
    a.forEach(function(x){c.floor(x,s+2.9,1.5,5.8,'plank');});
    b.forEach(function(x){c.floor(x,s+12.1,1.5,5.8,'plank');});
    a.forEach(function(x){b.forEach(function(y){
      if(x*y<0)return;
      sec.routes.push([[x,s-.8],[x,s+6.4],[y,s+8.7],[y,s+RUN+.6]]);});});
  }
};
export function redCourse(seed){
  var rng=mulberry32((seed>>>0)||1),c={floors:[],blocks:[],sections:[]};
  c.floor=function(x,z,w,d,kind){c.floors.push({x:x,z:z,w:w,d:d,h:0,floor:true,kind:kind||'land'});};
  c.block=function(x,z,w,d,h,kind){c.blocks.push({x:x,z:z,w:w,d:d,h:h,kind:kind});};
  var pool=Object.keys(KINDS),i,j,t;
  for(i=pool.length-1;i>0;i--){j=(rng()*(i+1))|0;t=pool[i];pool[i]=pool[j];pool[j]=t;}
  c.floor(0,(TRACK_Z0+SEC_Z0)/2,12.4,SEC_Z0-TRACK_Z0);
  for(i=0;i<SEC_N;i++){
    var z=SEC_Z0+i*SEC_LEN,sec={kind:pool[i],z:z,routes:[]};
    c.floor(0,z+REST/2,12.4,REST);
    KINDS[pool[i]](c,z+REST,rng,sec);
    c.sections.push(sec);
  }
  c.floor(0,(GOAL_Z-8+TRACK_Z1)/2,12.4,TRACK_Z1-GOAL_Z+8);
  return c;
}
/* index of the section z lies in: -1 before the first, SEC_N on the home straight */
export function sectionAt(z){return clamp(Math.floor((z-SEC_Z0)/SEC_LEN),-1,SEC_N);}
/* where a player who falls in the water comes back */
export function checkpointZ(z){
  var i=sectionAt(z);
  return i<0?SPAWN_Z:SEC_Z0+i*SEC_LEN+1.8;
}
