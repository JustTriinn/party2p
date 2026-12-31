/* party2p — spectate module (split from the original single-file build) */
import {PAL} from './constants.js';
import {G,me,aliveList} from './state.js';
import {A} from './audio.js';
import {toast,updateDeadBanner} from './ui.js';
import {matesAlive} from './teams.js';

export function spectateList(){
  /* your own team, as long as it has someone left */
  var team=matesAlive();
  return (team.length?team:aliveList()).sort(function(a,b){return a.name.localeCompare(b.name);});
}
export function resolveSpectate(){
  var list=spectateList();
  if(!list.length){G.spectateId=null;return null;}
  var cur=null;
  for(var i=0;i<list.length;i++) if(list[i].id===G.spectateId) cur=list[i];
  if(!cur){cur=list[0];G.spectateId=cur.id;}
  return cur;
}
export function cycleSpectate(dir){
  var list=spectateList();
  if(!list.length){G.spectateId=null;toast('Nobody left to watch',PAL.dim);return;}
  var idx=-1;
  for(var i=0;i<list.length;i++) if(list[i].id===G.spectateId) idx=i;
  if(idx<0) idx=(dir>0?-1:0);
  var next=list[(idx+dir+list.length*2)%list.length];
  G.spectateId=next.id;
  A.sfx('switch');
  toast('Watching '+next.name,PAL.cyan);
  updateDeadBanner(me());
}
