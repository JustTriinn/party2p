/* party2p — settings module: volume, field of view and look controls
   Remembered in this browser. The graphics options keep their own store, see graphics.js. */
import {S} from './state.js';
import {A} from './audio.js';
import {clamp} from './utils.js';
import {ON} from './portal.js';

const KEY='party2p.settings';
var kept=A.volume;   /* 40% for new players (Josh, 2026-12-29); the volume that comes back when the sound is switched on again */

function save(){
  try{localStorage.setItem(KEY,JSON.stringify({volume:kept,muted:A.muted,music:A.musicVol,sfx:A.sfxVol,fov:S.fov,sens:S.sens,invert:S.invert,view:S.view,raw:S.raw,help:S.help}));}catch(e){}
}
/* the small window on the page of CrazyGames: the controls panel would cover the middle, so
   it starts closed, until the player opens it */
if(ON&&(innerWidth<1000||innerHeight<560))S.help=0;
(function(){
  var d=null;
  try{d=JSON.parse(localStorage.getItem(KEY)||'null');}catch(e){}
  if(!d||typeof d!=='object')return;
  if(d.volume>0&&d.volume<=1)A.volume=kept=+d.volume;
  A.muted=d.muted===true;
  if(d.music>=0&&d.music<=1&&d.music!==null)A.musicVol=+d.music;
  if(d.sfx>=0&&d.sfx<=1&&d.sfx!==null)A.sfxVol=+d.sfx;
  if(d.fov>=55&&d.fov<=95)S.fov=+d.fov;
  if(d.sens>=.1&&d.sens<=3)S.sens=+d.sens;
  S.invert=d.invert?1:0;
  S.view=d.view===1?1:0;
  if(d.raw===0||d.raw===1)S.raw=d.raw;
  if(d.help===0||d.help===1)S.help=d.help;
})();

/* while the slider moves; all the way down is the same as muted */
export function setVolume(v){A.muted=v<=0;if(v>0)A.volume=Math.min(v,1);A.apply();}
/* once it is let go: passing 1% on the way to 0 must not become the volume to return to */
export function keepVolume(){if(A.muted)A.volume=kept;else kept=A.volume;save();}
/* music and effects on their own, under the main volume; keepVolume saves them */
export function setMusicVol(v){A.musicVol=clamp(v,0,1);A.apply();}
export function setSfxVol(v){A.sfxVol=clamp(v,0,1);A.apply();}
export function setMuted(m){A.muted=m;A.apply();save();}
export function setFov(v){S.fov=clamp(v,55,95);save();}
export function setSens(v){S.sens=v;save();}
export function setInvert(v){S.invert=v;save();}
/* raw mouse input: 0 off, 1 on, 2 automatic, see mouse.js */
export function setRaw(v){S.raw=v;save();}
/* 0 first person, 1 third person */
export function setView(v){S.view=v?1:0;save();}
/* the controls panel during a round: 0 closed, 1 open, see help.js */
export function setHelp(v){S.help=v?1:0;save();}
