/* party2p — sim module (split from the original single-file build) */
import {DIFFS,GRID,NT,GOAL_Z,PASS_CD,BACK_BLOCK,GRAV,JUMP,SPD,HOLDSPD,LAVA_LIMIT} from './constants.js';
import {PAL} from './constants.js';
import {clamp,rnd,pick,$} from './utils.js';
import {G,S,CAM,players,me,aliveList,keys,touch,ME} from './state.js';
import {tileIJ,tileXZ,groundAt,obstacles} from './world.js';
import {netEvent} from './net.js';
import {eliminate,checkEnd,endRound} from './match.js';
import {A} from './audio.js';

export function issueBomb(id){
  G.holder=id;G.fuse=G.tt;G.prevHolder=null;G.backT=0;G.passCd=1.0;
  netEvent('tag',{id:id,fresh:true});
}
export function hostModes(dt){
  var d=DIFFS[S.diff],i;
  if(G.mode==='tile'){
    aliveList().forEach(function(p){
      if(p.y<.6){var ij=tileIJ(p.x,p.z);
        if(ij){var k=ij[0]*GRID+ij[1];
          if(G.tiles[k]&&!(k in G.tileT)){G.tileT[k]=G.td;netEvent('tw',{i:k,d:G.td});}}}
    });
    Object.keys(G.tileT).forEach(function(key){
      var k=+key;G.tileT[k]-=dt;
      if(G.tileT[k]<=0){delete G.tileT[k];netEvent('tile',{i:k});}
    });
    if(!G.sudden&&G.timer<d.sud){G.sudden=true;netEvent('sys',{msg:'SUDDEN DEATH!',ann:true,col:PAL.red});}
    if(G.sudden){
      G.sudT-=dt;
      if(G.sudT<=0){G.sudT=.35;
        var at=[];for(i=0;i<NT;i++)if(G.tiles[i])at.push(i);
        if(at.length){var k2=pick(at);delete G.tileT[k2];netEvent('tile',{i:k2});}}
    }
    aliveList().forEach(function(p){if(p.y<-11)eliminate(p,'fell');});
  }else if(G.mode==='freeze'){
    G.phT-=dt;
    if(G.phT<=0){
      if(G.ph===0){G.phT=.7;netEvent('phase',{v:1});}
      else if(G.ph===1){G.phT=rnd(d.rr[0],d.rr[1]);G.graceT=d.grace;netEvent('phase',{v:2});}
      else{G.phT=rnd(d.gr[0],d.gr[1]);netEvent('phase',{v:0});}
    }
    if(G.ph===2){
      G.graceT-=dt;
      if(G.graceT<=0)aliveList().forEach(function(p){if(!p.finished&&p.speed>.9)eliminate(p,'moved');});
    }
    aliveList().forEach(function(p){
      if(!p.finished&&p.z>=GOAL_Z){G.finishN++;p.finished=true;p.place=G.finishN;netEvent('finish',{id:p.id,place:p.place});}
      if(p.y<-11)eliminate(p,'fell');
    });
  }else if(G.mode==='tag'){
    G.passCd-=dt;G.backT-=dt;
    if(!G.holder){
      G.reholder-=dt;
      if(G.reholder<=0){var a=aliveList();if(a.length>1)issueBomb(pick(a).id);}
    }else{
      var h=players.get(G.holder);
      if(h&&h.alive){
        if(G.passCd<=0){
          var all=aliveList();
          for(i=0;i<all.length;i++){var p=all[i];
            if(p.id===h.id)continue;
            if(G.backT>0&&p.id===G.prevHolder)continue;
            if(Math.hypot(p.x-h.x,p.y-h.y,p.z-h.z)<1.35){
              var old=h.id;
              G.holder=p.id;G.prevHolder=old;G.passCd=PASS_CD;G.backT=BACK_BLOCK;
              netEvent('tag',{id:p.id,from:old,fresh:false});
              break;
            }}
        }
        G.fuse-=dt;
        if(G.fuse<=0){netEvent('boom',{pos:[h.x,h.y,h.z]});eliminate(h,'boom');}
      }else{G.holder=null;G.reholder=.6;}
    }
    aliveList().forEach(function(p){if(p.y<-11)eliminate(p,'fell');});
  }else if(G.mode==='lava'){
    G.lavaH+=G.lavaRise*dt;G.lavaTarget=G.lavaH;
    aliveList().forEach(function(p){
      if(p.y<G.lavaH+.15)eliminate(p,'lava');
      else if(p.y<-14)eliminate(p,'fell');
    });
  }
  checkEnd();
  if(G.ending>0){G.ending-=dt;if(G.ending<=0)endRound();}
}
export function botWish(p,dt){
  var d=DIFFS[S.diff];p.aiT-=dt;
  if(G.mode==='tile'){
    var ij=tileIJ(p.x,p.z),cur=ij?ij[0]*GRID+ij[1]:-1;
    if(p.aiT<=0||cur<0||cur in G.tileT||!G.tiles[cur]){
      p.aiT=rnd(.2,.5)+d.br;var best=null,bs=-1e9;
      for(var i=0;i<GRID;i++)for(var j=0;j<GRID;j++){
        var k=i*GRID+j;if(!G.tiles[k]||k in G.tileT)continue;
        var c=tileXZ(i,j),s=-Math.hypot(c[0]-p.x,c[1]-p.z)*.5;
        [[1,0],[-1,0],[0,1],[0,-1]].forEach(function(o){
          var ni=i+o[0],nj=j+o[1];
          if(ni>=0&&ni<GRID&&nj>=0&&nj<GRID&&G.tiles[ni*GRID+nj])s++;
        });
        s-=(Math.abs(i-GRID/2)+Math.abs(j-GRID/2))*.15;s+=rnd(0,1.5);
        if(s>bs){bs=s;best=c;}
      }
      p.ax=best?best[0]:0;p.az=best?best[1]:0;
    }
    var dx=p.ax-p.x,dz=p.az-p.z,l=Math.hypot(dx,dz);
    if(l<.4)return [0,0,false];
    return [dx/l,dz/l,Math.random()<dt*.4];
  }
  if(G.mode==='freeze'){
    if(p.finished)return [0,0,false];
    if(G.ph===0){
      if(p.aiT<=0){p.aiT=rnd(.4,1);p.ax=clamp(p.x+rnd(-2,2),-5,5);p.az=GOAL_Z+2;}
      var dx2=p.ax-p.x,dz2=p.az-p.z,l2=Math.max(.01,Math.hypot(dx2,dz2));
      return [dx2/l2,dz2/l2,false];
    }
    if(G.ph===1)return [0,0,false];
    if(p.aiFail<=0&&Math.random()<dt*d.fail)p.aiFail=.35;
    if(p.aiFail>0){p.aiFail-=dt;return [0,1,false];}
    return [0,0,false];
  }
  if(G.mode==='tag'){
    if(p.id===G.holder){
      var prey=null,bd=1e9;
      aliveList().forEach(function(q){
        if(q.id===p.id)return;
        if(G.backT>0&&q.id===G.prevHolder)return;
        var dd=Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z);if(dd<bd){bd=dd;prey=q;}
      });
      if(prey){
        var tx=prey.x+prey.vx*.3,tz=prey.z+prey.vz*.3,dx3=tx-p.x,dz3=tz-p.z,l3=Math.max(.01,Math.hypot(dx3,dz3));
        return [dx3/l3,dz3/l3,Math.random()<dt*.8];
      }
      return [0,0,false];
    }
    var h=G.holder?players.get(G.holder):null;
    if(h&&Math.hypot(h.x-p.x,h.y-p.y,h.z-p.z)<9){
      var dx4=p.x-h.x,dz4=p.z-h.z,l4=Math.max(.01,Math.hypot(dx4,dz4));dx4/=l4;dz4/=l4;
      if(Math.abs(p.x)>11)dx4=-Math.sign(p.x)*.8;
      if(Math.abs(p.z)>11)dz4=-Math.sign(p.z)*.8;
      var l5=Math.max(.01,Math.hypot(dx4,dz4));
      return [dx4/l5,dz4/l5,Math.random()<dt*1.2];
    }
    if(p.aiT<=0){p.aiT=rnd(.8,2);p.ax=rnd(-11,11);p.az=rnd(-11,11);}
    var dx5=p.ax-p.x,dz5=p.az-p.z,l6=Math.max(.01,Math.hypot(dx5,dz5));
    if(l6<.6)return [0,0,false];
    return [dx5/l6,dz5/l6,false];
  }
  if(G.mode==='lava'){
    var curTop=groundAt('lava',p.x,p.y,p.z);
    if(curTop===null)curTop=-99;
    if(p.aiT<=0||curTop<G.lavaH+1.2){
      p.aiT=rnd(.25,.5);
      var best2=null,bs2=-1e9;
      obstacles.forEach(function(o){
        if(o.h<=curTop+.2||o.h<G.lavaH+.5)return;
        var dd=Math.hypot(o.x-p.x,o.z-p.z);
        if(dd>7.5)return;
        var s=o.h*1.5-dd*1.2+rnd(0,1.2);
        if(G.lavaH>curTop-2)s+=o.h*1.8;
        if(s>bs2){bs2=s;best2=o;}
      });
      if(!best2){
        var bd2=1e9;
        obstacles.forEach(function(o){
          if(o.h<G.lavaH+.8)return;
          var dd=Math.hypot(o.x-p.x,o.z-p.z);
          if(dd<bd2){bd2=dd;best2=o;}
        });
      }
      if(best2){p.ax=best2.x;p.az=best2.z;}
    }
    var dx6=p.ax-p.x,dz6=p.az-p.z,l7=Math.max(.01,Math.hypot(dx6,dz6));
    var jump=l7<3.2&&p.grounded;
    if(l7<.6)return [0,0,jump];
    return [dx6/l7,dz6/l7,jump];
  }
  return [0,0,false];
}
export function stepPlayer(p,dt,wx,wz,jump,speed){
  var k=clamp(dt*12,0,1);
  p.vx+=(wx*speed-p.vx)*k;p.vz+=(wz*speed-p.vz)*k;
  p.x+=p.vx*dt;p.z+=p.vz*dt;
  if(G.mode==='tag'){
    obstacles.forEach(function(o){
      if(p.y<o.h-.25&&Math.abs(p.x-o.x)<o.w/2+.32&&Math.abs(p.z-o.z)<o.d/2+.32){
        var px=o.w/2+.32-Math.abs(p.x-o.x),pz=o.d/2+.32-Math.abs(p.z-o.z);
        if(px<pz)p.x=o.x+(p.x-o.x>=0?1:-1)*(o.w/2+.32);
        else p.z=o.z+(p.z-o.z>=0?1:-1)*(o.d/2+.32);
      }
    });
    p.x=clamp(p.x,-13.2,13.2);p.z=clamp(p.z,-13.2,13.2);
  }else if(G.mode==='lava'){
    p.x=clamp(p.x,-LAVA_LIMIT,LAVA_LIMIT);p.z=clamp(p.z,-LAVA_LIMIT,LAVA_LIMIT);
    /* pads are one-way platforms from below (you can jump up through them),
       but solid at the sides: push out when the body overlaps a slab while
       standing or falling, so you can't walk/clip through pad edges */
    if(p.vy<=0){
      obstacles.forEach(function(o){
        var hw=o.w/2+.3,hd=o.d/2+.3,dx=p.x-o.x,dz=p.z-o.z;
        if(Math.abs(dx)<hw&&Math.abs(dz)<hd&&p.y<o.h-.25&&p.y+1.6>o.h-.6){
          var px=hw-Math.abs(dx),pz=hd-Math.abs(dz);
          if(px<pz)p.x=o.x+(dx>=0?1:-1)*hw;
          else p.z=o.z+(dz>=0?1:-1)*hd;
        }
      });
    }
  }else if(G.mode==='freeze'){p.x=clamp(p.x,-5.6,5.6);p.z=clamp(p.z,-1.5,57.5);}
  var prevY=p.y;
  p.vy-=GRAV*dt;p.y+=p.vy*dt;
  var g=groundAt(G.mode,p.x,p.y,p.z,prevY);
  p.wasGround=p.grounded;p.grounded=false;
  /* only land on a surface we were above last frame — otherwise a player who is
     already below a platform (falling through a crumbled tile / under a pad)
     gets snapped back up onto it instead of continuing to fall */
  if(g!==null&&p.y<=g+.001&&p.vy<=0&&prevY>=g-.05){p.y=g;p.vy=0;p.grounded=true;}
  if(jump&&p.grounded){p.vy=JUMP;p.grounded=false;if(p.id===ME)A.sfx('jump');}
  if(p.id===ME&&p.grounded&&!p.wasGround)A.sfx('land');
  p.speed=Math.hypot(p.vx,p.vz);
  if(p.speed>.3)p.yaw=Math.atan2(p.vx,p.vz)*180/Math.PI;
}
export function typing(){
  var a=document.activeElement;
  return a===$('chatin')||a===$('myName')||a===$('joinCode')||a===$('joinName');
}
export function simMe(dt){
  var p=me();
  if(!p||['countdown','play'].indexOf(G.phase)<0||!p.alive||p.spec)return;
  var wx=0,wz=0,jump=false;
  if(G.phase==='play'&&!typing()&&!G.paused){
    var yr=CAM.yaw*Math.PI/180,fx=Math.sin(yr),fz=Math.cos(yr),rx=-fz,rz=fx;
    if(keys['w']){wx+=fx;wz+=fz;} if(keys['s']){wx-=fx;wz-=fz;}
    if(keys['d']){wx+=rx;wz+=rz;} if(keys['a']){wx-=rx;wz-=rz;}
    if(touch.active){wx+=fx*(-touch.my)+rx*touch.mx;wz+=fz*(-touch.my)+rz*touch.mx;}
    var l=Math.hypot(wx,wz);if(l>0){wx/=l;wz/=l;}
    jump=!!keys[' ']||touch.jump;touch.jump=false;
  }
  var spd=(G.mode==='tag'&&G.holder===p.id)?HOLDSPD:SPD;
  if(keys['shift'])spd*=1.18;
  if(G.mode==='freeze'&&p.finished)spd*=.7;
  stepPlayer(p,dt,wx,wz,jump,spd);
}
export function simBots(dt){
  var d=DIFFS[S.diff];
  players.forEach(function(p){
    if(!p.bot||!p.alive||p.spec||G.phase!=='play')return;
    var w=botWish(p,dt);
    stepPlayer(p,dt,w[0],w[1],w[2],d.bs*(G.holder===p.id?1.18:1));
  });
}
