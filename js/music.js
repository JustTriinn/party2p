/* party2p — music: one looping track per mode, and how it follows the game.
   The files in audio/ hold a quarter second extra on either side of the loop, so
   the loop points stay seamless whatever silence a browser's MP3 decoder adds. */
import {G,S,aliveList,mustFinish} from './state.js';
import {clamp} from './utils.js';
import {A} from './audio.js';
import {potatoHeat} from './potato.js';
import {hillOrder,HOLD} from './hill.js';
import {MODES} from './constants.js';

/* secs = length of the loop, exactly (beats*60/bpm); vol = loudness in the game */
const TRACKS={
  menu:{files:['menu'],secs:128*60/84,vol:.55},
  tile:{files:['tile'],secs:128*60/134,vol:.36},
  freeze:{files:['freeze'],secs:96*60/118,vol:.42},
  tag:{files:['tag'],secs:128*60/160,vol:.38},
  lava:{files:['lava'],secs:128*60/150,vol:.38},
  race:{files:['race'],secs:128*60/168,vol:.38},
  craze:{files:['craze'],secs:128*60/124,vol:.4},
  hill:{files:['hill'],secs:128*60/138,vol:.38},
  /* the second file is the full battle, laid over the first as the round heats up */
  royale:{files:['royale','royale-peak'],secs:128*60/144,vol:.4},
  podium:{files:['podium'],secs:64*60/108,vol:.45}
};
const EDGE=.1,FIRST=.24;   /* loop start in the file; where the first beat is */
const bufs=new Map();      /* track -> {list: decoded files, or null while loading; retry} */
var cur=null,filter=null,level=null,last={};

function load(key){
  var b=bufs.get(key);
  if(b&&(b.list||!b.retry||performance.now()<b.retry))return b.list;
  b={list:null,retry:0};bufs.set(key,b);
  Promise.all(TRACKS[key].files.map(function(f){
    return fetch(new URL('../audio/'+f+'.mp3',import.meta.url)).then(function(r){
      if(!r.ok)throw new Error(f+'.mp3: '+r.status);
      return r.arrayBuffer();
    }).then(function(d){
      /* callbacks, because older Safari returns no promise */
      return new Promise(function(ok,no){A.ctx.decodeAudioData(d,ok,no);});
    });
  })).then(function(l){b.list=l;},function(e){b.retry=performance.now()+8000;console.info('music: '+e.message);});
  return null;
}
/* a decoded track is about 20 MB: keep only what plays now and what comes next */
function forget(a,b){bufs.forEach(function(v,k){if(k!==a&&k!==b&&(v.list||v.retry))bufs.delete(k);});}

function wanted(){
  if(G.phase==='menu'||G.phase==='lobby')return 'menu';
  if(G.phase==='vote')return cur?cur.key:'menu';   /* what was on already */
  return TRACKS[G.mode]?G.mode:'menu';   /* the podium is a mode of its own */
}
function upNext(){
  if(G.phase==='lobby')return S.order[0];
  if(G.phase==='results')return G.order[G.ridx+1]||'podium';
  return null;
}
function glide(name,param,v,time){
  if(last[name]!==undefined&&Math.abs(last[name]-v)<.004*Math.max(1,v))return;
  last[name]=v;param.setTargetAtTime(v,A.ctx.currentTime,time);
}
function stop(){
  if(!cur)return;
  var t=A.ctx.currentTime;
  cur.out.gain.setTargetAtTime(0,t,.16);
  cur.src.forEach(function(s){s.stop(t+1);});
  cur=null;
}
function start(key,list){
  var c=A.ctx,t=c.currentTime+.03,tr=TRACKS[key],out=c.createGain();
  out.gain.setValueAtTime(0,t);out.gain.linearRampToValueAtTime(tr.vol,t+(key==='menu'?.8:.04));
  out.connect(filter);
  cur={key:key,out:out,src:[],parts:[]};
  list.forEach(function(buf,i){
    var s=c.createBufferSource(),g=c.createGain();
    s.buffer=buf;s.loop=true;s.loopStart=EDGE;s.loopEnd=EDGE+tr.secs;
    g.gain.value=i?0:1;s.connect(g);g.connect(out);s.start(t,FIRST);
    cur.src.push(s);cur.parts.push(g);
  });
  last.rate=1;last.peak=0;
}
/* 1 = normal speed. Hurry is heard as well as seen. */
function rate(){
  if(G.phase!=='play')return 1;
  if(G.mode==='tag')return G.holder?1+Math.round(potatoHeat()*8)/8*.14:1;
  if(mustFinish())return G.finishN>0||G.timer<Math.min(30,MODES[G.mode].last)?1.1:1;
  if(G.mode==='hill')return G.timer<20||hillOrder()[0]&&hillOrder()[0].held>=HOLD-5?1.1:1;
  if(G.mode==='tile')return G.sudden?1.08:1;
  if(G.mode==='craze'&&G.cz)return 1+Math.min(12,G.cz.n)*.012;
  return 1;
}
/* how much of the battle layer is heard: never calm, all of it by the last three or the closing zone */
function peak(){
  if(G.phase==='countdown')return 0;
  return aliveList().length<=3?1:.5+.5*clamp(G.zt/46,0,1);
}
export function musicUpdate(){
  if(!A.ctx||A.ctx.state!=='running')return;
  if(!filter){
    filter=A.ctx.createBiquadFilter();filter.type='lowpass';filter.Q.value=.5;filter.frequency.value=20000;
    level=A.ctx.createGain();filter.connect(level);level.connect(A.music);
  }
  if(A.muted&&!cur)return;               /* nothing is downloaded for someone who plays without sound */
  var key=wanted(),next=upNext();
  if(!cur||cur.key!==key){
    stop();
    var list=load(key);
    if(list)start(key,list);
    forget(key,next);
  }
  if(next&&!A.muted)load(next);
  if(!cur)return;
  /* RED LIGHT: the music all but stops on red, and in COLOR CRAZE while the tiles are gone. Between rounds and in the pause menu it steps back. */
  var red=G.phase==='play'&&(G.mode==='freeze'?G.ph===2:G.mode==='craze'&&!!G.cz&&G.cz.ph===2),back=G.phase==='results'||G.paused;
  glide('cut',filter.frequency,red?260:back?700:20000,red?.02:.12);
  glide('level',level.gain,red?.3:back?.7:1,red?.02:.12);
  var r=rate();if(last.rate!==r)cur.src.forEach(function(s){s.playbackRate.setTargetAtTime(r,A.ctx.currentTime,.25);});last.rate=r;
  if(cur.parts[1])glide('peak',cur.parts[1].gain,peak(),.8);
}
/* for tests */
export function musicState(){return {key:cur&&cur.key,last:last,loaded:Array.from(bufs.keys())};}
