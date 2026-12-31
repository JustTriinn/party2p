/* party2p — players are solid to each other
   Every machine moves only the players it simulates: yourself, and the bots on the
   host. bumpMove runs inside their physics step, before walls are resolved, so nobody
   is pushed into one. Two players who touch lose the speed they press with and drift
   apart. What a mode adds on top, a knock when two of them run into each other, is set
   by its line in BUMP, constants.js. onBump[mode] is called for each player knocked
   on this machine, for sound, particles or a pose. */
import {BUMP} from './constants.js';
import {now} from './utils.js';
import {num} from './guard.js';
import {G,CAM,ME,players} from './state.js';
import {NET,netSend} from './net.js';
import {twistBump,beanSize} from './twist.js';

const WIDE=.8,          /* how close two players can stand, centre to centre */
      HIGH=1.3,         /* a jump this much above someone's feet goes over them */
      AGAIN=.8;         /* seconds before the same two can knock each other again */

/* mode key: function(p, nx, nz, speed, q). p was knocked towards (nx,nz) by q;
   speed is how fast the two met */
export const onBump={};

/* how close, centre to centre, two players knock each other. Normally when they touch */
export function bumpReach(){
  var b=BUMP[G.mode],w=WIDE*beanSize();
  return b.grow&&G.cz?Math.min(b.most,w+b.grow*G.cz.n):w;
}
function mine(p){return p.id===ME||(p.bot&&NET.role==='host');}
/* a guest hears where the others are, not how fast they go: use how it draws them */
function velX(q){return NET.role==='guest'&&q.id!==ME?(q.tx-q.x)*12:q.vx;}
function velZ(q){return NET.role==='guest'&&q.id!==ME?(q.tz-q.z)*12:q.vz;}

/* move p by its knock, and out of anyone it touches. Bots' rehearsals pass a ghost,
   which is not a player and touches nobody. */
export function bumpMove(p,dt){
  if(players.get(p.id)!==p||!p.alive)return;
  if(p.kx||p.kz){
    var fade=BUMP[G.mode].fade,left=Math.exp(-fade*dt),s=(1-left)/fade;
    p.x+=p.kx*s;p.z+=p.kz*s;p.kx*=left;p.kz*=left;
    if(Math.abs(p.kx)+Math.abs(p.kz)<.05)p.kx=p.kz=0;
  }
  var reach=bumpReach(),wide=WIDE*beanSize(),high=HIGH*beanSize();
  players.forEach(function(q){
    /* those who are done must not stand in the way of those still going */
    if(q===p||!q.alive||q.spec||q.finished!==p.finished)return;
    var dx=p.x-q.x,dz=p.z-q.z,dy=Math.abs(p.y-q.y),l=Math.hypot(dx,dz);
    if(l>=reach||dy>=high)return;
    if(l<.01){dx=p.id<q.id?.01:-.01;dz=0;l=.01;}
    var nx=dx/l,nz=dz/l,speed=(velX(q)-p.vx)*nx+(velZ(q)-p.vz)*nz;
    if(dy<1)knock(p,q,nx,nz,speed);
    if(l>=wide)return;
    var into=-(p.vx*nx+p.vz*nz);
    if(into>0){into*=1-Math.exp(-45*dt);p.vx+=nx*into;p.vz+=nz*into;}
    /* landed on someone's head: slide off instead of jumping aside */
    var out=Math.min((wide-l)*(1-Math.exp(-25*dt)),(dy<1?10:4)*dt);
    p.x+=nx*out;p.z+=nz*out;
  });
}
/* Both are knocked at once. If the other one is simulated elsewhere, that machine is
   told: with the delay between them it may never see the two touch. */
function knock(p,q,nx,nz,speed){
  if(!(BUMP[G.mode].hit>0)||speed<BUMP[G.mode].min||now()-(p.bumpAt[q.id]||-9)<AGAIN)return;
  take(p,q,nx,nz,speed);
  if(mine(q))take(q,p,-nx,-nz,speed);
  else sendBump(q.id,{t:'ev',k:'bump',id:q.id,by:p.id,x:+(-nx).toFixed(2),z:+(-nz).toFixed(2),v:+speed.toFixed(1)});
}
function take(p,q,nx,nz,speed){
  var b=BUMP[G.mode],v=(b.hit+b.run*speed)*twistBump();
  p.bumpAt[q.id]=now();
  p.kx=nx*v;p.kz=nz*v;
  if(b.up&&p.grounded){p.vy=b.up;p.grounded=false;p.ride=null;p.off=1;}
  /* flash my screen red, drawn by updateHUD. Not again until it has mostly faded, so a
     crowd can't make it strobe. */
  if(p.id===ME&&CAM.red<.3)CAM.red=1;
  if(onBump[G.mode])onBump[G.mode](p,nx,nz,speed,q);
}
function sendBump(id,d){
  if(NET.role==='guest')netSend(NET.hostConn,d);
  else if(NET.conns.has(id))netSend(NET.conns.get(id),d);
}
/* a knock seen by another machine: for a player simulated here, or to pass on */
export function takeBump(d){
  var p=players.get(d.id),q=players.get(d.by),l=Math.hypot(d.x,d.z);
  if(G.phase!=='play'||!p||!q||p===q||!p.alive||p.spec||!(BUMP[G.mode].hit>0)||!(l>.5&&l<2))return;
  if(!mine(p)){if(NET.role==='host')sendBump(p.id,d);return;}
  if(now()-(p.bumpAt[q.id]||-9)>=AGAIN)take(p,q,d.x/l,d.z/l,Math.max(BUMP[G.mode].min,Math.min(20,+d.v||0)));
}
/* host: a guest ran into somebody. The two must have been near each other; LATE = metres more than
   touching, because each saw the other where it was a moment ago */
const LATE=9;
export function bumpFromGuest(p,d){
  var q=typeof d.id==='string'&&players.get(d.id),x=num(d.x,0),z=num(d.z,0);
  if(!q||!p.alive||p.spec||Math.hypot(p.x-q.x,p.z-q.z)>bumpReach()+LATE||Math.abs(p.y-q.y)>5)return;
  takeBump({t:'ev',k:'bump',id:q.id,by:p.id,x:x,z:z,v:num(d.v,0)});
}
export function bumpReset(p){p.kx=p.kz=0;p.bumpAt={};}
