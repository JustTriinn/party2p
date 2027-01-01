/* party2p — sim module (split from the original single-file build) */
import {PAL,MODES,DIFFS,GRID,NT,GOAL_Z,CHAOS_FUSE,PASS_CD,PASS_CD_FEW,GRAV,JUMP,SPD,HOLDSPD,LAVA_LIMIT,LAVA_START,LAVA_GRIP,TILE_FALL} from './constants.js';
import {clamp,rnd,pick,$} from './utils.js';
import {G,S,CAM,players,me,aliveList,setPos,keys,touch,sprinting,ME,inRound,holdBoost,lastPace} from './state.js';
import {tileIJ,tileXZ,tileStay,groundAt,padsNear,obstacles,course} from './world.js';
import {NET,netEvent,netSend} from './net.js';
import {TRACK_Z0,TRACK_Z1,SEC_N,sectionAt,checkpointZ} from './course.js';
import {raceStep,raceHost} from './race.js';
import {hillStep} from './hill-map.js';
import {hillHost} from './hill.js';
import {hillBot} from './hill-bots.js';
import {dashBot} from './race-bots.js';
import {crazeHost} from './craze.js';
import {crazeBot} from './craze-bots.js';
import {bumpMove,bumpReset} from './bump.js';
import {burst} from './confetti.js';
import {eliminate,checkEnd,endRound} from './match.js';
import {A} from './audio.js';
import {swimFx} from './feel.js';
import {royaleHost,royaleStep,royalePace} from './royale.js';
import {royaleBot,botsTick} from './royale-bots.js';
import {potatoBot} from './potato-nav.js';
import {giveNow,touching} from './give.js';
import {crouchStep,tired} from './slide.js';
import {fakeTurn,twistGrace,isIce,iceStep} from './twist.js';
import {crumbling,canCrumble,padLit,padGone,padLife,lavaLevel,lavaSoon} from './lava-twist.js';
import {tagStep,tagMap,blastHits} from './potato-map.js';

export function issuePotato(id){
  /* share the clock between the potatoes still to come, so that a round ends
     with one bean left instead of running out of time */
  var left=aliveList().length,more=tagMap.seed&1?CHAOS_FUSE:0;   /* the big map: further to run */
  /* the last few only get as long as the clock allows, so that they finish in time */
  G.tt=clamp((G.timer-2)/Math.max(1,left-1)-1,left>4?8+more:8,DIFFS[S.diff].tt+more);
  G.holder=id;G.giver=null;G.fuse=G.tt;G.passCd=1.0;
  netEvent('tag',{id:id,fresh:true,tt:+G.tt.toFixed(1)});
}
/* The burst takes the holder and everyone within BLAST, but
   not through the ground. The holder places last of
   them, then nearest to farthest. Somebody has to win, so if it would take the
   whole field, whoever stood farthest away survives. */
function potatoBlast(h){
  function dist(q){return Math.hypot(q.x-h.x,q.y-h.y,q.z-h.z);}
  var rest=aliveList().filter(function(q){return q!==h;});
  var hit=rest.filter(function(q){return blastHits(h,q);}).sort(function(a,b){return dist(a)-dist(b);});
  var spared=hit.length&&hit.length===rest.length?hit.pop():null;
  netEvent('boom',{pos:[h.x,h.y,h.z],spared:spared&&spared.id});
  eliminate(h,'boom');hit.forEach(function(q){eliminate(q,'blast');});
}
function lavaSummit(){return obstacles.find(function(o){return o.kind==='summit';});}
/* Someone who keeps jump held lands and takes off within one step, so hostModes()
   never sees them on the ground. The tile they push off from is lit here instead;
   a guest tells the host which one it was. */
function tileHop(p){
  var k=tileStay(p.x,p.z);
  if(k<0||tileLit(k))return;
  if(NET.role==='host')netEvent('tile',{i:k});
  else if(p.id===ME)netSend(NET.hostConn,{t:'ev',k:'step',i:k});
}
/* the same on the summit of Floor is Lava, where touching down is finishing */
function overSummit(p,su,side,up){
  return Math.abs(p.y-su.h)<=up&&Math.abs(p.x-su.x)<=su.w/2+side&&Math.abs(p.z-su.z)<=su.d/2+side;
}
function summitDone(p){
  if(p.finished||G.ending>0)return;
  p.finished=true;p.place=++G.finishN;
  p.time=G.lavaT; /* not G.timer, which gets cut short */
  netEvent('finish',{id:p.id,place:p.place,time:+p.time.toFixed(1)});
  if(G.finishN===1)G.timer=Math.min(G.timer,MODES.lava.last);
}
/* the same for CRUMBLING ROCKS: the pad they push off from starts to go */
function padHop(p){
  if(!crumbling()||G.phase!=='play'||players.get(p.id)!==p)return;
  var k=lavaPadUnder(p);
  if(k<0||padLit(k)||!canCrumble(obstacles[k]))return;
  if(NET.role==='host')netEvent('pad',{i:k});
  else if(p.id===ME)netSend(NET.hostConn,{t:'ev',k:'step',i:k});
}
function summitHop(p){
  if(p.finished||G.phase!=='play'||players.get(p.id)!==p)return;   /* bots rehearse hops with a ghost */
  var su=lavaSummit();
  if(!su||!overSummit(p,su,.3,.1))return;
  if(NET.role==='host')summitDone(p);
  else if(p.id===ME)netSend(NET.hostConn,{t:'ev',k:'step'});
}
export function hopFromGuest(p,d){
  if(G.mode==='lava'){
    if(d.i!==undefined){
      var n=d.i|0,o=obstacles[n];
      if(crumbling()&&G.phase==='play'&&p.alive&&!p.spec&&canCrumble(o)&&!padLit(n)&&Math.hypot(o.x-p.x,o.z-p.z)<8&&Math.abs(o.h-p.y)<4)netEvent('pad',{i:n});
      return;
    }
    var su=lavaSummit();
    if(su&&G.phase==='play'&&p.alive&&!p.spec&&overSummit(p,su,2,2))summitDone(p);
    return;
  }
  var k=d.i|0;
  if(G.mode!=='tile'||G.phase!=='play'||!p.alive||p.spec||!G.tiles[k]||tileLit(k))return;
  var c=tileXZ((k/GRID)|0,k%GRID);
  if(Math.hypot(c[0]-p.x,c[1]-p.z)<6)netEvent('tile',{i:k});   /* their position arrives a little late */
}
export function hostModes(dt){
  var d=DIFFS[S.diff],i;
  if(G.mode==='tile'){
    /* The first step on a tile lights its fuse, and it falls TILE_FALL seconds
       later whether anyone is still on it or not. Only the tile that carries a
       player is lit, so standing on a seam does not drop both sides at once. */
    aliveList().forEach(function(p){
      if(!p.grounded)return;
      var k=tileStay(p.x,p.z);
      if(k>=0&&!tileLit(k))netEvent('tile',{i:k});
    });
    if(!G.sudden&&G.timer<d.sud){G.sudden=true;netEvent('sys',{msg:'SUDDEN DEATH!',ann:true,col:PAL.red});}
    if(G.sudden){
      G.sudT-=dt;
      if(G.sudT<=0){
        var at=[];for(i=0;i<NT;i++)if(G.tiles[i]&&!tileLit(i))at.push(i);
        /* fast enough that the last tile falls as the clock runs out */
        var gap=clamp((G.timer-TILE_FALL)/Math.max(1,at.length),.01,.35);
        for(;G.sudT<=0&&at.length;G.sudT+=gap)netEvent('tile',{i:at.splice((Math.random()*at.length)|0,1)[0]});
      }
    }
    aliveList().forEach(function(p){if(p.y<-11)eliminate(p,'fell');});
  }else if(G.mode==='freeze'){
    G.phT-=dt;
    if(G.phT<=0){
      if(G.ph===0){G.fake=fakeTurn();G.phT=G.fake?rnd(.3,.65):.7;netEvent('phase',{v:1});}
      else if(G.ph===1&&G.fake){G.fake=false;G.phT=rnd(.8,2);netEvent('phase',{v:0,f:1});}
      else if(G.ph===1){G.phT=rnd(d.rr[0],d.rr[1]);G.graceT=d.grace+twistGrace();netEvent('phase',{v:2});}
      else{G.phT=rnd(d.gr[0],d.gr[1]);netEvent('phase',{v:0});}
    }
    if(G.ph===2){
      G.graceT-=dt;
      if(G.graceT<=0)aliveList().forEach(function(p){if(!p.finished&&p.speed>.9)eliminate(p,'moved');});
    }
    aliveList().forEach(function(p){
      if(!p.finished&&p.z>=GOAL_Z){G.finishN++;p.finished=true;p.place=G.finishN;netEvent('finish',{id:p.id,place:p.place});}
    });
  }else if(G.mode==='tag'){
    G.passCd-=dt;
    if(!G.holder){
      G.reholder-=dt;
      if(G.reholder<=0){var a=aliveList();if(a.length>1)issuePotato(pick(a).id);}
    }else{
      var h=players.get(G.holder);
      if(h&&h.alive){
        if(G.passCd<=0){
          var all=aliveList(),to=null;
          for(i=0;i<all.length&&!to;i++)if(touching(h,all[i]))to=all[i];
          to=to||giveNow(h);      /* or handed over with the button, from a little further */
          if(to){
            G.holder=to.id;G.giver=h.id;G.passCd=all.length>3?PASS_CD:PASS_CD_FEW;h.give=to.give=null;
            netEvent('tag',{id:to.id,from:h.id,fresh:false,cd:G.passCd});
            h=to; /* passed on the very last tick: it goes off with the new holder */
          }
        }
        G.fuse-=dt;
        if(G.fuse<=0)potatoBlast(h);
      }else{G.holder=null;G.reholder=.6;}
    }
    aliveList().forEach(function(p){if(p.y<-11)eliminate(p,'fell');});
  }else if(G.mode==='lava'){
    G.lavaT+=dt;G.lavaH=G.lavaTarget=lavaLevel(G.lavaT);
    if(crumbling())aliveList().forEach(function(p){if(p.grounded)padHop(p);});
    /* standing on the summit is finishing. The first one wins and starts the same
       countdown as in MAD DASH */
    var su=lavaSummit();
    if(su)aliveList().forEach(function(p){if(p.grounded&&overSummit(p,su,.3,.1))summitDone(p);});
    aliveList().forEach(function(p){
      if(p.finished)return;
      if(p.y<G.lavaH+.15)eliminate(p,'lava');
      else if(p.y<-14)eliminate(p,'fell');
    });
  }
  else if(G.mode==='craze')crazeHost();
  else if(G.mode==='royale')royaleHost(dt);
  else if(G.mode==='hill')hillHost(dt);
  else if(G.mode==='race')raceHost(function(p){netEvent('finish',{id:p.id,place:p.place,time:+p.time.toFixed(1)});});
  checkEnd();
  if(G.ending>0){G.ending-=dt;if(G.ending<=0)endRound();}
}
/* ---- TNT Run bot movement -----------------------------------------------
   A bot moves from tile to tile: a walk to one of the 8 tiles around it, or a
   jump over a hole (or over a good tile, which leaves that tile for later). On
   every landing it scores each move by how much standing floor it leads to and
   how crowded that floor is, and keeps its heading when moves are about equal.
   It may linger a moment on a tile, and good bots use up the whole life of a
   tile when little floor is left. Difficulty is DIFFS[..].tnt:
     slip  = chance that a jump over a hole falls short
     sloppy = how badly it misjudges moves (0 = always the best one)
     stall = chance to use up a tile when floor is scarce
   Per-bot state is p.tb, made anew each round. */
/* has someone stepped on tile k, so that it is about to fall? */
function tileLit(k){return k in G.tileW;}
/* seconds before tile k falls under someone who stays on it */
function tileLife(k){return k<0||!G.tiles[k]?0:tileLit(k)?G.tileW[k]:TILE_FALL;}
/* 1 for a tile nobody has touched, 0 for a hole or a tile about to fall */
function tileFresh(k){return G.tiles[k]&&!tileLit(k)?1:0;}
function tileAt(x,z){
  var ij=tileIJ(x,z);
  return ij?ij[0]*GRID+ij[1]:-1;
}
function tileOff(k,di,dj){
  var i=((k/GRID)|0)+di,j=k%GRID+dj;
  return (i>=0&&i<GRID&&j>=0&&j<GRID)?i*GRID+j:-1;
}
var TILE_STEPS=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]],
    TILE_JUMPS=[[2,0],[-2,0],[0,2],[0,-2],[2,1],[2,-1],[-2,1],[-2,-1],[1,2],[1,-2],[-1,2],[-1,-2],
                [2,2],[2,-2],[-2,2],[-2,-2],[3,0],[-3,0],[0,3],[0,-3]];
/* a diagonal step needs one of the two tiles beside it, or it is a jump */
function tileStepOk(k,s){
  return !s[0]||!s[1]||!!G.tiles[tileOff(k,s[0],0)]||!!G.tiles[tileOff(k,0,s[1])];
}
/* is there a hole on the straight line between two tile centres? */
function tileGap(k,s){
  var n=8,c=tileXZ((k/GRID)|0,k%GRID);
  for(var a=1;a<n;a++)
    if(groundAt('tile',c[0]+s[0]*2*a/n,0,c[1]+s[1]*2*a/n)===null)return true;
  return false;
}
/* floor worth having for each tile: untouched, less where others stand */
function tileWorth(p){
  if(worth.length!==NT)tileTables();
  var w=worth,others=aliveList().filter(function(q){return q!==p;});
  for(var k=0;k<NT;k++){
    w[k]=tileFresh(k);
    if(!w[k])continue;
    var c=tileXZ((k/GRID)|0,k%GRID),crowd=0;
    for(var n=0;n<others.length;n++)crowd+=Math.max(0,1-Math.hypot(others[n].x-c[0],others[n].z-c[1])/6);
    w[k]/=1+crowd;
  }
  return w;
}
/* A bot weighs up to 28 moves on every landing and each one looks at the whole
   floor, so these are kept between calls and only remade for a new floor size.
   fade[n] is what floor n tiles away counts for; fadeFar has it by row and column. */
var worth=[],dist=null,queue=null,fade=[],fadeFar=null;
function tileTables(){
  var i,j;
  worth=new Float64Array(NT);dist=new Int8Array(NT);queue=new Int16Array(NT);fadeFar=new Float64Array(NT);
  for(i=0;i<=8;i++)fade[i]=Math.pow(.72,i);
  for(i=0;i<GRID;i++)for(j=0;j<GRID;j++)fadeFar[i*GRID+j]=Math.pow(.72,Math.hypot(i,j));
}
/* how good is it to be on tile k, leaving `from`? Floor within walking reach
   counts most, fading with distance; floor across a gap counts a little. */
function tileValue(k,from,w){
  var head=0,tail=1,v=0,i,j,s;
  dist.fill(-2);           /* -2 = not reached */
  queue[0]=k;dist[k]=0;dist[from]=-1;
  while(head<tail){
    var a=queue[head++],da=dist[a];
    for(i=0;i<8;i++){
      s=TILE_STEPS[i];var b=tileOff(a,s[0],s[1]);
      if(b<0||dist[b]>-2||!w[b]||!tileStepOk(a,s))continue;
      dist[b]=da+1;v+=w[b]*fade[da+1];
      if(da<6)queue[tail++]=b;
    }
  }
  var ki=(k/GRID)|0,kj=k%GRID;
  for(i=0;i<GRID;i++)for(j=0;j<GRID;j++){
    var t=i*GRID+j;
    if(w[t]&&dist[t]===-2)v+=w[t]*.3*fadeFar[Math.abs(i-ki)*GRID+Math.abs(j-kj)];
  }
  return v;
}
function tileClaimed(p,k){
  var taken=false;
  players.forEach(function(q){
    if(q!==p&&q.alive&&!q.spec&&(tileAt(q.x,q.z)===k||(q.tb&&q.tb.k===k)))taken=true;
  });
  return taken;
}
/* choose the next move from tile cur; false when there is none */
function tilePlan(p,b,cur,d){
  var w=tileWorth(p),best=null,bs=-1e9,sp=Math.hypot(p.vx,p.vz);
  var wild=Math.random()<b.hoppy;
  function weigh(s,jump){
    var k=tileOff(cur,s[0],s[1]);
    if(k<0||!G.tiles[k])return;
    var len=Math.hypot(s[0],s[1]),gap=false;
    if(jump){
      gap=tileGap(cur,s);
      if(!gap&&(!wild||len>2))return;
    }else if(!tileStepOk(cur,s))return;
    /* it must still stand when we get there, with time to leave again */
    if(tileLit(k)&&tileLife(k)<len*2/d.bs+(jump?.75:.45))return;
    var v=tileValue(k,cur,w)+w[k]*.8;
    if(gap)v=v*.62-(len>2.9?.75:0);   /* only jump for clearly better floor */
    if(tileClaimed(p,k))v*=.55;
    if(sp>1)v*=1+.10*(p.vx*s[0]+p.vz*s[1])/(sp*len);
    v*=1+rnd(-d.tnt.sloppy,d.tnt.sloppy);
    if(v>bs){bs=v;best={k:k,jump:jump,gap:gap};}
  }
  TILE_STEPS.forEach(function(s){weigh(s,false);});
  TILE_JUMPS.forEach(function(s){weigh(s,true);});
  if(!best)return false;
  tileGo(b,best.k,best.jump);
  b.hop=best.jump&&!best.gap;
  b.short=best.gap&&Math.random()<d.tnt.slip;
  b.ox=p.x;b.oz=p.z;
  return true;
}
function tileGo(b,k,jump){
  var c=tileXZ((k/GRID)|0,k%GRID),o=jump?.15:.4;
  /* not dead centre every time: the path looks less like a grid */
  b.k=k;b.jump=jump;b.hop=b.short=false;b.t=0;
  b.ax=c[0]+rnd(-o,o);b.az=c[1]+rnd(-o,o);
}
/* the closest standing tile the bot could still reach in the air */
function tileSave(p,b,reach){
  var best=-1,bd=reach;
  for(var k=0;k<NT;k++)if(G.tiles[k]){
    var c=tileXZ((k/GRID)|0,k%GRID),l=Math.hypot(c[0]-p.x,c[1]-p.z);
    if(l<bd){bd=l;best=k;}
  }
  if(best>=0)tileGo(b,best,true);
}
/* on landing: how long to stay before moving on */
function tileLinger(cur,d){
  var near=0;
  for(var i=0;i<8;i++){var k=tileOff(cur,TILE_STEPS[i][0],TILE_STEPS[i][1]);if(k>=0)near+=tileFresh(k);}
  if(near<=3&&Math.random()<d.tnt.stall)return 9;   /* cut short by b.margin */
  return Math.random()<.22?rnd(.1,.55):0;
}
function tileBotWish(p,dt){
  var d=DIFFS[S.diff],b=p.tb;
  if(!b||b.tiles!==G.tiles)
    b=p.tb={tiles:G.tiles,k:-1,wait:rnd(.05,.45),margin:.7,pace:rnd(.9,1),hoppy:rnd(0,.16),
      ax:p.x,az:p.z,ox:p.x,oz:p.z,jump:false,hop:false,short:false,t:0};
  var cur=tileAt(p.x,p.z),dx,dz,l,f;
  if(!p.grounded){
    if(p.y<-.05)return [0,0,false];                 /* already falling */
    var air=(p.vy+Math.sqrt(p.vy*p.vy+2*GRAV*Math.max(0,p.y)))/GRAV;
    if(b.k>=0&&!G.tiles[b.k]&&!b.short)tileSave(p,b,air*d.bs+1.2);
    dx=b.ax-p.x;dz=b.az-p.z;l=Math.max(.01,Math.hypot(dx,dz));
    f=Math.min(1,l/Math.max(.05,air)/d.bs);          /* arrive as we come down */
    return [dx/l*f,dz/l*f,false];
  }
  b.t+=dt;
  if(b.k>=0){
    var there=cur===b.k&&Math.hypot(b.ax-p.x,b.az-p.z)<.7;
    if(there){b.k=-1;b.wait=tileLinger(cur,d);b.margin=rnd(.6,.85);}
    else if(!G.tiles[b.k]||b.t>2.5){b.k=-1;b.wait=0;}
  }
  if(b.k<0){
    /* over a hole's edge the centre has no tile: plan from the one underfoot */
    var at=cur>=0&&G.tiles[cur]?cur:tileStay(p.x,p.z),life=tileLife(at);
    b.wait-=dt;
    if(at<0)return [0,0,false];
    if((b.wait>0&&life>b.margin)||!tilePlan(p,b,at,d)){
      if(life<.5&&life<=b.margin){                   /* no way out: leap anyway */
        tileSaveFrom(p,b,at);
        if(b.k>=0)return [0,0,false];
      }
      /* shuffle on the spot instead of standing like a post */
      if(b.t>.5){var c=tileXZ((at/GRID)|0,at%GRID);b.t=rnd(-.4,.2);b.ax=c[0]+rnd(-.45,.45);b.az=c[1]+rnd(-.45,.45);}
      dx=b.ax-p.x;dz=b.az-p.z;l=Math.max(.01,Math.hypot(dx,dz));f=Math.min(.45,l*1.5);
      return [dx/l*f,dz/l*f,false];
    }
  }
  dx=b.ax-p.x;dz=b.az-p.z;l=Math.max(.01,Math.hypot(dx,dz));dx/=l;dz/=l;
  /* jump at the edge, or right away for a hop over good floor. This also saves
     a walking bot when a hole opens in front of it. */
  var look=.06+p.speed*dt*2.1;
  var under=cur>=0&&G.tiles[cur]?cur:tileStay(p.x,p.z);
  if((p.speed>d.bs*.6&&(b.hop||groundAt('tile',p.x+dx*look,0,p.z+dz*look)===null))||
     (b.jump&&p.speed>d.bs*.3&&tileLife(under)<.05+dt)){   /* or as the floor gives way */
    if(b.short){
      /* misjudged: aim for a point just shy of the far edge */
      var fx=b.ax,fz=b.az;
      for(var a=.05;a<=1;a+=.05){
        fx=p.x+(b.ax-p.x)*a;fz=p.z+(b.az-p.z)*a;
        if(a*l>.9&&groundAt('tile',fx,0,fz)!==null)break;
      }
      b.ax=fx-dx*.3;b.az=fz-dz*.3;
    }
    b.hop=false;
    return [dx,dz,true];
  }
  return [dx*b.pace,dz*b.pace,false];
}
/* cornered: run for the nearest other standing tile, even one out of reach */
function tileSaveFrom(p,b,at){
  var best=-1,bd=1e9;
  for(var k=0;k<NT;k++)if(k!==at&&G.tiles[k]&&tileLife(k)>.8){
    var c=tileXZ((k/GRID)|0,k%GRID),l=Math.hypot(c[0]-p.x,c[1]-p.z);
    if(l<bd){bd=l;best=k;}
  }
  if(best>=0)tileGo(b,best,true);
}
/* ---- Floor is Lava bot movement ----------------------------------------
   The pads form a graph: pad i links to pad j when a real JUMP/GRAV arc can
   cover the edge-to-edge gap. A shortest-path pass from the summit gives every
   pad its cheapest way up. A bot reads the pad under its feet, walks to the
   edge facing the next pad, and jumps once the arc reaches it.
   Pads overhead can clip an arc that looks fine on paper, so every hop is
   first rehearsed by a ghost running this same steering and the real
   stepPlayer(). A bot only commits to a hop its ghost landed. */
var LAVA_RUN=SPD*1.18,     /* same top speed a sprinting human has */
    LAVA_RISE=1.3,         /* highest step a bot tries (jump apex is 1.61) */
    LAVA_DROP=3,           /* furthest it will hop down to rejoin the route */
    LAVA_STEP=1/60,        /* fixed bot timestep, see simBots() */
    LAVA_INSET=.45;        /* how far inside a pad's edge it aims to land */
var lavaNavFor=null,lavaNavMap=null;
/* seconds until a jump comes back down to a surface dh above the takeoff */
function lavaAir(dh){
  var disc=JUMP*JUMP-2*GRAV*dh;
  return disc<=0?0:(JUMP+Math.sqrt(disc))/GRAV;
}
/* closest point to (x,z) on pad o, kept `inset` inside its edge */
function lavaNear(o,x,z,inset){
  var hw=Math.max(0,o.w/2-inset),hd=Math.max(0,o.d/2-inset);
  return [clamp(x,o.x-hw,o.x+hw),clamp(z,o.z-hd,o.z+hd)];
}
/* the island and the plazas, wide enough that the walk across counts */
function lavaWide(o){return o.w>5.5;}
function lavaHopCost(a,b){
  var dh=b.h-a.h;
  if(dh>LAVA_RISE||dh<-LAVA_DROP)return Infinity;
  var gx=Math.max(0,Math.abs(a.x-b.x)-(a.w+b.w)/2),gz=Math.max(0,Math.abs(a.z-b.z)-(a.d+b.d)/2);
  var gap=Math.hypot(gx,gz),air=lavaAir(dh);
  if(gap>LAVA_RUN*air-.5)return Infinity;
  /* one hop, plus the ground to cover, plus a penalty for full-stretch leaps
     and for giving up height */
  return 1+Math.hypot(a.x-b.x,a.z-b.z)*(lavaWide(a)?0:.15)+(gap>SPD*air-.4?1.5:0)+(dh<0?1:0);
}
/* {links,cost}: links[i] lists [j,hop cost]; cost[i] is the total from i to the goal.
   Rebuilt whenever a new arena replaces the obstacles array. */
export function lavaNav(){
  if(lavaNavFor===obstacles)return lavaNavMap;
  var n=obstacles.length,links=[],cost=[],seen=[],i,j,away=G.padT;
  G.padT={};             /* pads that have crumbled come back: plan with all of them */
  for(i=0;i<n;i++){
    links.push([]);cost.push(Infinity);
    for(j=0;j<n;j++){
      var c=i===j?Infinity:lavaHopCost(obstacles[i],obstacles[j]);
      if(c<Infinity)links[i].push([j,c]);
    }
  }
  /* a hop that fails from the middle of the pad may still work from elsewhere,
     so it is made expensive instead of being dropped */
  for(i=1;i<n;i++)links[i].forEach(function(l){
    var a=obstacles[i];
    if(!lavaRehearse(a.x,a.h,a.z,i,l[0],lavaNear(obstacles[l[0]],a.x,a.z,LAVA_INSET)))l[1]+=4;
  });
  /* goal: the highest pad that can actually be reached from the floor */
  var stack=n?[0]:[],goal=0;
  if(n)seen[0]=true;
  while(stack.length){
    i=stack.pop();
    if(obstacles[i].h>obstacles[goal].h)goal=i;
    links[i].forEach(function(l){if(!seen[l[0]]){seen[l[0]]=true;stack.push(l[0]);}});
  }
  if(n)cost[goal]=0;
  for(var changed=true;changed;){
    changed=false;
    for(i=0;i<n;i++)links[i].forEach(function(l){
      if(cost[l[0]]+l[1]<cost[i]-1e-9){cost[i]=cost[l[0]]+l[1];changed=true;}
    });
  }
  lavaNavFor=obstacles;G.padT=away;
  return lavaNavMap={links:links,cost:cost};
}
/* index of the pad holding the bot up, using groundAt()'s footprint */
function lavaPadUnder(p){
  var best=-1;
  obstacles.forEach(function(o,i){
    if(!padGone(o)&&Math.abs(p.x-o.x)<o.w/2+.28&&Math.abs(p.z-o.z)<o.d/2+.28&&Math.abs(p.y-o.h)<.05&&
       (best<0||o.h>obstacles[best].h))best=i;
  });
  return best;
}
/* would a hop from (x,y,z) on pad cur to the point aim on pad next land? */
function lavaRehearse(x,y,z,cur,next,aim){
  var d=DIFFS[S.diff],dt=LAVA_STEP;
  var q={id:null,x:x,y:y,z:z,vx:0,vy:0,vz:0,grounded:true,ak:next,ax:aim[0],az:aim[1],aiFail:0},jumped=false;
  for(var t=0;t<3.5;t+=dt){
    var w=q.grounded?lavaHopWish(q,cur,d):lavaAirWish(q,d);
    stepPlayer(q,dt,w[0],w[1],w[2],d.bs);
    if(q.grounded){if(jumped)return lavaPadUnder(q)===next;}
    else{jumped=true;if(q.vy<0&&q.y<obstacles[next].h-.3)return false;}
  }
  return false;
}
/* choose the next pad from pad cur and the spot on it to land (p.ax/p.az), or
   return -1 if no hop works from here. The nearest edge is tried first, then
   other spots, which curve the arc around whatever is in the way. Off the wide floor
   the walk to each candidate counts too, so bots start from whichever pad is
   nearest. */
function lavaBotPick(p,cur){
  var nav=lavaNav(),opts=[];
  /* normally only hops that make progress; now and then any hop at all, so a
     bot cannot stay stuck on a dead end */
  var any=Math.random()<.2||padLife(obstacles[cur])<.7;   /* or when this pad is about to go */
  nav.links[cur].forEach(function(l){
    var o=obstacles[l[0]];
    if(o.h<G.lavaH+.6||nav.cost[l[0]]===Infinity||padLife(o)<1.4)return;
    if(!any&&nav.cost[l[0]]>=nav.cost[cur])return;
    var s=nav.cost[l[0]]+l[1]+rnd(0,.4);
    if(lavaWide(obstacles[cur])){
      var n=lavaNear(o,p.x,p.z,0);
      s+=Math.hypot(n[0]-p.x,n[1]-p.z)*.3;
    }
    opts.push([s,l[0]]);
  });
  /* rather a pad with nobody on it, or on the way to it */
  if(p.id)players.forEach(function(q){
    if(q===p||!q.alive||q.spec)return;
    var on=q.grounded?lavaPadUnder(q):-1;
    opts.forEach(function(o){if(on===o[1]||(q.bot&&q.ak===o[1]))o[0]+=1;});
  });
  opts.sort(function(a,b){return a[0]-b[0];});
  for(var i=0;i<opts.length&&i<5;i++){
    var t=obstacles[opts[i][1]],hw=t.w/2-LAVA_INSET,hd=t.d/2-LAVA_INSET;
    for(var k=0;k<4;k++){
      var aim=k?[t.x+rnd(-hw,hw),t.z+rnd(-hd,hd)]:lavaNear(t,p.x,p.z,LAVA_INSET);
      if(lavaRehearse(p.x,p.y,p.z,cur,opts[i][1],aim)){p.ax=aim[0];p.az=aim[1];return opts[i][1];}
    }
  }
  return -1;
}
/* missed or knocked off: steer for the closest dry pad still below the feet */
function lavaBotCatch(p){
  var best=-1,bd=Infinity;
  obstacles.forEach(function(o,i){
    if(o.h>p.y-.05||o.h<G.lavaH+.3||padLife(o)<.6)return;
    var n=lavaNear(o,p.x,p.z,LAVA_INSET),dd=Math.hypot(n[0]-p.x,n[1]-p.z)-o.h*.3;
    if(dd<bd){bd=dd;best=i;}
  });
  return best;
}
function lavaSteer(p,x,z,spd,run){
  var dx=x-p.x,dz=z-p.z,l=Math.hypot(dx,dz);
  if(l<.02)return [0,0,false];
  /* wish is a multiple of the bot's own speed; ease off just before the mark */
  var f=Math.min(run,l*10)/spd;
  return [dx/l*f,dz/l*f,false];
}
/* in the air: hold course for the target pad */
function lavaAirWish(p,d){
  return lavaSteer(p,p.ax,p.az,d.bs,p.aiFail?d.bs*.45:LAVA_RUN);
}
/* on the ground: run at the target pad and jump when the arc reaches it */
function lavaHopWish(p,cur,d){
  var from=obstacles[cur],o=obstacles[p.ak];
  /* walk at the bot's own pace, and speed up only for a gap that needs it */
  var air=lavaAir(o.h-from.h),e=lavaNear(from,o.x,o.z,0);
  var run=clamp(Math.hypot(p.ax-e[0],p.az-e[1])/air*1.12,d.bs,LAVA_RUN);
  var w=lavaSteer(p,p.ax,p.az,d.bs,run);
  /* the second test is the last step before running off the edge */
  w[2]=Math.hypot(p.ax-p.x,p.az-p.z)<=run*air*.9||
       Math.abs(p.x+p.vx*.05-from.x)>from.w/2+.2||Math.abs(p.z+p.vz*.05-from.z)>from.d/2+.2;
  return w;
}
/* p.ak = pad being jumped to, p.ak2 = pad last stood on, p.aiT = pause left,
   p.aiFail = 1 when this hop will be fumbled, p.ax/p.az = landing spot, or
   where to stand while pausing */
function lavaBotWish(p,d){
  if(!p.grounded){
    if(p.ak>=0&&(p.vy<0&&p.y<obstacles[p.ak].h-.3||padGone(obstacles[p.ak]))){p.ak=-1;p.aiFail=0;}
    p.ak2=-1; /* so that landing always counts as a new pad */
    if(p.ak<0&&(p.ak=lavaBotCatch(p))>=0){
      var c=lavaNear(obstacles[p.ak],p.x,p.z,LAVA_INSET);p.ax=c[0];p.az=c[1];
    }
    return p.ak<0?[0,0,false]:lavaAirWish(p,d);
  }
  var cur=lavaPadUnder(p);
  if(cur<0)return [0,0,false];
  var o=obstacles[cur];
  if(cur!==p.ak2){
    /* just landed: catch a breath, unless the lava is close. Step in from the edge
       to make room for the next one */
    var room=lavaNear(o,p.x,p.z,1);
    p.ak2=cur;p.ak=-1;p.aiFail=0;p.ax=room[0];p.az=room[1];
    p.aiT=o.h-lavaSoon()<1.5?0:Math.min(rnd(.3,1)*d.rest,Math.max(0,padLife(o)-1.7));
  }
  if(p.ak<0){
    if(p.aiT>0)return lavaSteer(p,p.ax,p.az,d.bs,d.bs);
    var top=lavaNav().cost[cur]===0;
    p.ak=top?-1:lavaBotPick(p,cur);
    if(p.ak<0){
      /* nowhere to go from this spot: shift along the pad. At the top of the
         route this is just milling about. */
      p.aiT=top?rnd(.8,2):crumbling()?.12:.35;
      var n=lavaNear(o,p.x+rnd(-3,3),p.z+rnd(-3,3),.4);
      p.ax=n[0];p.az=n[1];
      return [0,0,false];
    }
    /* no misses on the first few pads, so nobody is out in seconds */
    /* fewer on crumbling rocks, where there is less left below to land on */
    p.aiFail=o.h>3&&Math.random()<d.slip*(crumbling()?.55:1)?1:0;
  }
  return lavaHopWish(p,cur,d);
}
/* ---- RED LIGHT bots: follow one of the section's routes, jumping whatever the
   ground just ahead calls for ---- */
function redBotRun(p,mayJump){
  var sec=sectionAt(p.z),i;
  if(sec!==p.rsec){
    p.rsec=sec;p.ri=0;p.route=null;p.ax=clamp(p.x+rnd(-1.5,1.5),-4.6,4.6);
    if(sec>=0&&sec<SEC_N&&course){
      var rs=course.sections[sec].routes.slice().sort(function(a,b){return Math.abs(a[0][0]-p.x)-Math.abs(b[0][0]-p.x);});
      p.route=rs[Math.min(rs.length-1,(Math.random()*3)|0)];p.az=rnd(-.3,.3);
    }
  }
  var r=p.route;
  if(r&&p.grounded)while(p.ri<r.length&&p.z>r[p.ri][1]-.35)p.ri++;
  var n=r&&r[p.ri],dx,dz;
  if(n){
    dx=n[0]+p.az-p.x;dz=n[1]-p.z;
    if(!p.grounded&&dz<.05)dz=0; /* over the landing spot: come straight down */
  }else{dx=r?0:(p.ax-p.x)*.35;dz=4;}
  var l=Math.hypot(dx,dz);
  if(l<.05)return [0,0,false];
  var k=Math.min(1,l*3);dx*=k/l;dz*=k/l;
  var jump=false;
  if(mayJump&&p.grounded){
    jump=groundAt('freeze',p.x+dx*.72,p.y,p.z+dz*.72)===null;
    for(i=0;i<obstacles.length&&!jump;i++){
      var o=obstacles[i];
      jump=!o.floor&&o.h>p.y+.25&&o.h<p.y+1.4&&o.z>p.z&&Math.abs(p.x+dx-o.x)<o.w/2+.32&&Math.abs(p.z+dz-o.z)<o.d/2+.32;
    }
  }
  return [dx,dz,jump];
}
export function botWish(p,dt){
  var d=DIFFS[S.diff];p.aiT-=dt;
  if(G.mode==='tile')return tileBotWish(p,dt);
  if(G.mode==='freeze'){
    if(p.finished)return [0,0,false];
    if(G.ph===0){
      /* aiT, rolled while standing still, is the reaction time to the green */
      if(p.aiT>0&&p.grounded)return [0,0,false];
      return redBotRun(p,true);
    }
    /* finish a jump already in the air: stopping over a gap means a swim */
    if(!p.grounded&&!(p.aiFail>0)){
      /* on ice: once over the other side, brake in the air, or it slides on after landing */
      if(isIce()&&p.vy<0&&groundAt('freeze',p.x,p.y,p.z)!==null)return [0,0,false];
      return redBotRun(p,false);
    }
    /* about to skid off an edge: there is still time to jump and land. On ice only just after the
       turn began, because the slide comes after the landing; later a swim is safer */
    if(G.ph===1&&p.speed>2&&(!isIce()||G.phT>.5)&&groundAt('freeze',p.x+p.vx*.14,p.y,p.z+p.vz*.14)===null)return redBotRun(p,true);
    if(p.aiT<=0)p.aiT=rnd(.05,.5);
    if(G.ph===1)return [0,0,false];
    if(p.aiFail<=0&&Math.random()<dt*d.fail)p.aiFail=.35;
    if(p.aiFail>0){p.aiFail-=dt;return [0,1,false];}
    return [0,0,false];
  }
  if(G.mode==='tag')return potatoBot(p,dt,d);
  if(G.mode==='lava')return lavaBotWish(p,d);
  if(G.mode==='craze')return crazeBot(p,dt);
  if(G.mode==='hill')return hillBot(p,dt,d);
  return [0,0,false];
}
export function stepPlayer(p,dt,wx,wz,jump,speed){
  if(G.mode==='race'){raceStep(p,dt,wx,wz,jump,speed);return;}
  if(G.mode==='hill'){hillStep(p,dt,wx,wz,jump,speed);return;}
  var k=clamp(dt*12,0,1),i,o,px,pz,near;
  /* on a lava pad you stop where you land: let go or turn back and your feet grip.
     Only for real players; bots plan their hops around the longer stop */
  if(G.mode==='lava'&&p.id===ME&&!p.bot&&p.grounded&&wx*p.vx+wz*p.vz<=0)k=1-Math.exp(-LAVA_GRIP*dt);
  var vx0=p.vx,vz0=p.vz;
  p.vx+=(wx*speed-p.vx)*k;p.vz+=(wz*speed-p.vz)*k;
  if(isIce())iceStep(p,vx0,vz0,dt);
  var ox=p.x,oz=p.z;
  p.x+=p.vx*dt;p.z+=p.vz*dt;bumpMove(p,dt);
  if(G.mode==='royale'){
    royaleStep(p,dt,jump,ox,oz);p.speed=Math.hypot(p.vx,p.vz);return;
  }
  if(G.mode==='lava'){
    p.x=clamp(p.x,-LAVA_LIMIT,LAVA_LIMIT);p.z=clamp(p.z,-LAVA_LIMIT,LAVA_LIMIT);
    /* finished: nobody falls off the summit again while the others climb */
    var su=p.finished&&lavaSummit();
    if(su){
      p.x=clamp(p.x,su.x-su.w/2,su.x+su.w/2);p.z=clamp(p.z,su.z-su.d/2,su.z+su.d/2);
      if(p.y<su.h){p.y=su.h;p.vy=0;}
    }
    /* pads are one-way platforms from below (you can jump up through them),
       but solid at the sides: push out when the body overlaps a slab while
       standing or falling, so you can't walk/clip through pad edges */
    if(p.vy<=0){
      for(i=0,near=padsNear(p.x,p.z);i<near.length;i++){
        o=near[i];
        if(padGone(o))continue;
        var hw=o.w/2+.3,hd=o.d/2+.3,dx=p.x-o.x,dz=p.z-o.z;
        if(Math.abs(dx)<hw&&Math.abs(dz)<hd&&p.y<o.h-.25&&p.y+1.6>o.h-.6){
          px=hw-Math.abs(dx);pz=hd-Math.abs(dz);
          if(px<pz)p.x=o.x+(dx>=0?1:-1)*hw;
          else p.z=o.z+(dz>=0?1:-1)*hd;
        }
      }
    }
  }else if(G.mode==='freeze'){
    for(i=0,near=padsNear(p.x,p.z);i<near.length;i++){
      o=near[i];
      if(p.y>=o.h-.25||Math.abs(p.x-o.x)>=o.w/2+.32||Math.abs(p.z-o.z)>=o.d/2+.32)continue;
      px=o.w/2+.32-Math.abs(p.x-o.x);pz=o.d/2+.32-Math.abs(p.z-o.z);
      /* nothing gets past the side of a full-width piece, so never push that way */
      if(px<pz&&o.w<12)p.x=o.x+(p.x-o.x>=0?1:-1)*(o.w/2+.32);
      else p.z=o.z+(p.z-o.z>=0?1:-1)*(o.d/2+.32);
    }
    p.x=clamp(p.x,-5.6,5.6);p.z=clamp(p.z,TRACK_Z0+.6,TRACK_Z1-.6);
  }
  if(G.mode==='tag')tagStep(p,dt,GRAV);
  else fall(p,dt);
  if(G.mode==='freeze'){
    if(p.grounded)p.cpZ=Math.max(p.cpZ,checkpointZ(p.z));
    else if(p.y<-9){ /* in the water: back to the last checkpoint */
      burst(p.x,-9,p.z,22,PAL.cyan,4,7);swimFx(p,-9,'SPLASH! BACK TO THE CHECKPOINT');
      setPos(p,clamp(p.x,-4,4),.1,p.cpZ);p.vx=p.vz=p.vy=0;p.rsec=-2;bumpReset(p);
    }
  }
  if(jump&&p.grounded){if(G.mode==='tile')tileHop(p);else if(G.mode==='lava'){summitHop(p);padHop(p);}p.vy=JUMP;p.grounded=false;if(p.id===ME)A.sfx('jump');}
  if(p.id===ME&&p.grounded&&!p.wasGround)A.sfx('land');
  p.speed=Math.hypot(p.vx,p.vz);
  if(p.speed>.3)p.yaw=Math.atan2(p.vx,p.vz)*180/Math.PI;
}
function fall(p,dt){
  var prevY=p.y;
  p.vy-=GRAV*dt;p.y+=p.vy*dt;
  var g=groundAt(G.mode,p.x,p.y,p.z,prevY);
  p.wasGround=p.grounded;p.grounded=false;
  /* only land on a surface we were above last frame — otherwise a player who is
     already below a platform (falling through a crumbled tile / under a pad)
     gets snapped back up onto it instead of continuing to fall */
  if(g!==null&&p.y<=g+.001&&p.vy<=0&&prevY>=g-.05){p.y=g;p.vy=0;p.grounded=true;}
}
export function typing(){
  var a=document.activeElement;
  return a===$('chatin')||a===$('playName')||a===$('joinCode')||a===$('joinName')||a===$('betVal')||a===$('friendIn');
}
export function simMe(dt){
  var p=me();
  if(!p||!inRound()||!p.alive||p.spec)return;
  var wx=0,wz=0,jump=false,crouch=false;
  if(G.phase==='play'&&!typing()&&!G.paused){
    var yr=CAM.yaw*Math.PI/180,fx=Math.sin(yr),fz=Math.cos(yr),rx=-fz,rz=fx;
    if(keys['w']){wx+=fx;wz+=fz;} if(keys['s']){wx-=fx;wz-=fz;}
    if(keys['d']){wx+=rx;wz+=rz;} if(keys['a']){wx-=rx;wz-=rz;}
    if(touch.active){wx+=fx*(-touch.my)+rx*touch.mx;wz+=fz*(-touch.my)+rz*touch.mx;}
    var l=Math.hypot(wx,wz);if(l>0){wx/=l;wz/=l;}
    jump=!!keys[' ']||touch.jumpHeld||touch.jumpT>0;
    crouch=!!keys['c']||touch.crouch;
  }
  touch.jumpT=Math.max(0,touch.jumpT-dt);
  if(p.stunT>0){wx=wz=0;jump=false;}
  var spd=(G.mode==='tag'&&G.holder===p.id)?HOLDSPD*holdBoost():SPD;
  spd*=lastPace();
  if(G.mode==='freeze'&&p.finished)spd*=.7;
  var slid=p.cr===2,c=crouchStep(p,dt,crouch,sprinting()&&p.speed>SPD*.9,wx,wz,jump);
  if(p.cr===2){spd*=c;wx=p.slx;wz=p.slz;}      /* whoever runs faster, with the potato, slides faster */
  else if(c)spd=SPD*c;
  else if(sprinting()&&!tired(p))spd*=1.18;
  /* on a phone it is a tap, not a hold: up again after a slide or with a jump */
  if(touch.crouch&&((slid&&p.cr!==2)||(jump&&p.grounded)))touch.crouch=false;
  if(G.mode==='royale')spd*=royalePace(p);
  stepPlayer(p,dt,wx,wz,jump,spd);
  if(!G.paused)p.yaw=CAM.yaw; /* the body faces where you look, standing still or not */
}
var lavaAcc=0;
export function simBots(dt){
  if(G.mode==='race'){dashBots(dt);return;}
  if(G.mode!=='lava'){stepBots(dt);return;}
  /* The height and length of a jump shift with the timestep, so a hop rehearsed
     at one frame rate can miss at another. Lava bots always move in LAVA_STEP
     ticks, exactly like their rehearsals. */
  lavaAcc=Math.min(lavaAcc+dt,.25);
  while(lavaAcc>=LAVA_STEP-1e-9){lavaAcc-=LAVA_STEP;stepBots(LAVA_STEP);}
}
/* short steps, like raceStep's own, so the bots are as sure-footed at any frame rate */
function dashBots(dt){
  var n=Math.max(1,Math.ceil(dt*60-.01)),h=dt/n;
  players.forEach(function(p){
    if(!p.bot||p.spec)return;
    for(var i=1;i<=n;i++){
      var t=G.raceT-dt+h*i,w=dashBot(p,h,t);
      raceStep(p,h,w[0],w[1],w[2],DIFFS[S.diff].dash.speed,t);
    }
  });
}
function stepBots(dt){
  var d=DIFFS[S.diff],hold=1.18*holdBoost(),pace=d.bs*lastPace();
  botsTick();
  players.forEach(function(p){
    if(!p.bot||!p.alive||p.spec||G.phase!=='play')return;
    if(G.mode==='royale'){royaleBot(p,dt);return;}
    var w=p.stunT>0?[0,0,false]:botWish(p,dt);
    stepPlayer(p,dt,w[0],w[1],w[2],pace*(G.holder===p.id?hold:1));
  });
}
