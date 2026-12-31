/* party2p — LAST MAN STANDING gun attachments: what there is, and what is on a gun.
   A gun (an entry of p.r.slots) has `at`: for each kind of attachment the key of the one on
   it, '' = taken off by hand, not set = never had one. p.r.sc = the keys p has found; a
   found one is yours for the round, but sits on one gun at a time: putting it on the other
   gun takes it off the first.

   To add an attachment: a row in ATTACH, a shape under the same key in attachShapes()
   (royale-look.js), an ICONS path in royale-bag.js, and loot in royale-map.js. For a new
   kind also a row in KINDS, its place on the guns in MOUNT (royale-look.js). How many
   lie on the island: GEAR in royale-map.js. What it changes: a number in its row, which
   royale.js reads with times(s,'field'), the product over everything on the gun. The
   inventory, picking up, dropping and multiplayer go by these tables.
   At most 31, see maskOf. New rows go last. */
export const KINDS={
  scope:{name:'SCOPE'},
  grip:{name:'GRIP'},
  laser:{name:'LASER'},
  muzzle:{name:'MUZZLE'},
  mag:{name:'MAG'},
  power:{name:'POWER'}
};
/* zoom = field of view when aiming (the red dot instead takes a share, `near`, of the gun's own);
   aim = times the spread standing still (not for the shotgun, whose pellets spread as before);
   mva = times what moving adds; full = you look through the tube, like the sniper's own 4x;
   kick = times how far a shot throws the view up; sway = times how far it goes sideways;
   hip = times the spread from the hip, moving or not (never better than aimed and standing still);
   mag = times the bullets in a magazine, see magOf in royale.js;
   quiet = a silenced gun, see QUIET in royale.js; on = the guns it fits; info = its line in the inventory */
/* Powerups (kind power) give one thing and take another: dmg = times the damage, rate = times
   the seconds between shots, push = m/s each bullet knocks back with, in place of the gun's
   own, per = other numbers on that one gun (heavy: two headshots with the battle rifle; rapid: twice as fast on the submachine gun; knock: each of its bullets throws like a full shotgun blast), leech = share of the damage dealt that heals whoever shot; col = its colour, also of the shots. They count for bots too. */
const ALL=['pistol','shotgun','rifle','sniper','battle','smg'];
export const ATTACH={
  dot:{kind:'scope',name:'RED DOT', tag:'DOT',near:.84,aim:.8,mva:.6, full:false,on:['pistol','shotgun','rifle','battle','smg'],info:'Small zoom, steady on the move'},
  x3: {kind:'scope',name:'3x SCOPE',tag:'3x', zoom:29, aim:.6,mva:1.2,full:true, on:['pistol','rifle','sniper','battle','smg'],info:'Medium zoom, stand still to aim'},
  x6: {kind:'scope',name:'6x SCOPE',tag:'6x', zoom:14.6,aim:.4,mva:1.5,full:true, on:['rifle','sniper','battle'],info:'Long zoom, stand still to aim'},
  vgrip:{kind:'grip',name:'VERTICAL GRIP',tag:'VERT',kick:.6,on:['shotgun','rifle','sniper','battle','smg'],info:'Much less upward kick'},
  agrip:{kind:'grip',name:'ANGLED GRIP',tag:'ANGL',sway:.4,mva:.65,on:['shotgun','rifle','sniper','battle','smg'],info:'Steady on the move, less side kick'},
  laser:{kind:'laser',name:'LASER',tag:'LASER',hip:.6,on:ALL,info:'Accurate without aiming'},
  sil:{kind:'muzzle',name:'SILENCER',tag:'SIL',quiet:true,dmg:.86,on:ALL,info:'Quiet, no flash, a bit less damage'},
  heavy:{kind:'power',name:'HEAVY SHOT',tag:'HEAVY',col:'#ff3030',dmg:1.3,rate:1.4,per:{battle:{dmg:1.75,rate:1.8}},on:ALL,info:'More damage, fires slower'},
  knock:{kind:'power',name:'KNOCKBACK',tag:'KNOCK',col:'#ff7a00',dmg:.75,per:{battle:{dmg:.6,rate:1.5}},push:{pistol:9,shotgun:9,rifle:3.2,sniper:26,battle:35.2,smg:1.5},on:ALL,info:'Throws people back, less damage'},
  rapid:{kind:'power',name:'RAPID FIRE',tag:'RAPID',col:'#3f6bff',dmg:.8,rate:.7,per:{smg:{rate:.5}},on:ALL,info:'Fires faster, less damage'},
  leech:{kind:'power',name:'LEECH',tag:'LEECH',col:'#ff4fd8',dmg:.8,leech:.35,on:ALL,info:'Hits heal you, less damage'},
  bigmag:{kind:'mag',name:'BIG MAGAZINE',tag:'MAG',mag:1.5,on:ALL,info:'Half again as many bullets'}
};
export const AKEYS=Object.keys(ATTACH);
/* what goes on a gun by itself when found: of each kind, the first one you have */
const SUITS={pistol:['dot','x3','laser','sil','bigmag','rapid','heavy','knock','leech'],shotgun:['dot','vgrip','agrip','laser','sil','bigmag','rapid','knock','leech','heavy'],rifle:['x3','dot','x6','vgrip','agrip','laser','sil','bigmag','heavy','leech','rapid','knock'],sniper:['x6','vgrip','agrip','laser','sil','bigmag','heavy','rapid','knock','leech'],
  battle:['x3','dot','x6','vgrip','agrip','laser','sil','bigmag','heavy','leech','rapid','knock'],
  smg:['dot','x3','agrip','vgrip','laser','sil','bigmag','leech','heavy','rapid','knock']};

function own(o,k){return typeof k==='string'&&Object.prototype.hasOwnProperty.call(o,k);}
export function known(k){return own(ATTACH,k);}
export function fits(k,gun){return ATTACH[k].on.indexOf(gun)>=0;}
/* the key of what gun s has on, '' for nothing */
export function onGun(s,kind){return s&&s.at&&s.at[kind]||'';}
/* the rows of ATTACH for everything on gun s */
export function allOn(s){
  var l=[];for(var kind in KINDS){var k=onGun(s,kind);if(k)l.push(ATTACH[k]);}
  return l;
}
/* the product of a number over everything on gun s; 1 when nothing changes it */
export function times(s,field){return allOn(s).reduce(function(m,c){var o=c.per&&c.per[s.g];return m*(o&&o[field]||c[field]||1);},1);}
/* gun s has a silencer on */
export function silenced(s){return allOn(s).some(function(c){return c.quiet;});}
/* the row of the powerup on gun s, null for none */
export function powerOf(s){return ATTACH[onGun(s,'power')]||null;}
export function fitFound(r){
  /* the gun in hand first */
  [r.cur,1-r.cur].forEach(function(i){
    var s=r.slots[i],o=r.slots[1-i];
    if(!s)return;
    if(!s.at)s.at={};
    for(var kind in KINDS)if(s.at[kind]==null){
      var k=SUITS[s.g].find(function(k){return r.sc[k]&&ATTACH[k].kind===kind&&onGun(o,kind)!==k;});
      if(k)s.at[kind]=k;
    }
  });
}
/* put k ('' = nothing) on the gun in slot i. Also the host's check of what a guest asks for */
export function putOn(r,i,kind,k){
  var s=i===0||i===1?r.slots[i]:null;
  if(!s||!own(KINDS,kind)||onGun(s,kind)===k)return false;
  if(k!==''&&!(known(k)&&r.sc[k]&&ATTACH[k].kind===kind&&fits(k,s.g)))return false;
  if(!s.at)s.at={};
  if(k!==''&&onGun(r.slots[1-i],kind)===k)r.slots[1-i].at[kind]='';
  s.at[kind]=k;return true;
}
/* Nothing on both guns, for what comes in over the net. The gun that had it in `mine` (slots
   from before) keeps it, otherwise the one in hand. */
export function oneEach(r,mine){
  if(!r.slots[0]||!r.slots[1])return;
  for(var kind in KINDS){
    var k=onGun(r.slots[0],kind);
    if(!k||onGun(r.slots[1],kind)!==k)continue;
    var a=!!mine&&onGun(mine[0],kind)===k,b=!!mine&&onGun(mine[1],kind)===k;
    r.slots[a===b?1-r.cur:a?1:0].at[kind]='';
  }
}
/* `at` as another machine sent it: only what makes sense */
export function cleanAt(at,gun){
  var o={};
  if(at)for(var kind in KINDS){
    var k=at[kind];
    if(k===''||(known(k)&&ATTACH[k].kind===kind&&fits(k,gun)))o[kind]=k;
  }
  return o;
}
/* what others see on the gun in p's hands, as one number: a bit for each key */
export function maskOf(s){
  var m=0;for(var kind in KINDS){var k=onGun(s,kind);if(k)m|=1<<AKEYS.indexOf(k);}
  return m;
}
export function maskAt(m){
  var at={};AKEYS.forEach(function(k,i){if(m>>i&1)at[ATTACH[k].kind]=k;});
  return at;
}
