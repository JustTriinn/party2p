/* party2p — constants module (split from the original single-file build) */

export const PAL={deep:'#0b0620',bg:'#140b2e',surface:'#1d1240',panel:'#261a52',line:'#3b2a78',ink:'#f4efff',dim:'#9a8fc4',
  magenta:'#ff2fa0',cyan:'#22e0ff',acid:'#a8ff3e',amber:'#ffb020',violet:'#7b4dff',red:'#ff3b4d',blue:'#3d7bff',orange:'#ff8a3d'};
export const PCOLS=[PAL.magenta,PAL.cyan,PAL.acid,PAL.amber,PAL.violet,PAL.blue,PAL.orange,'#f4efff'];
/* 3D arena palette — separate from the UI/player palette so only the map changes */
export const MAP={
  deep:'#05161a',bg:'#0a262a',surface:'#123a3c',panel:'#1b4b4a',line:'#2c6b63',
  teal:'#2ec4a6',mint:'#6ff2c8',sky:'#63cfe6',gold:'#ffc15e',coral:'#ff8a5c',
  slate:'#3a6b8a',ember:'#b8422e',basalt:'#4a3f4c',ash:'#a08a7a',
  haze:'#f3b193',cliff:'#5b4c55',cliffLit:'#a98a78',cliffWet:'#2b3b45',paving:'#b39a80',wall:'#3f7f8c'
};
export const MODES={
  tile:{name:'TNT RUN',col:PAL.amber,time:75,tag:'Every tile you touch falls a moment later — keep moving'},
  freeze:{name:'RED LIGHT',col:PAL.red,time:100,tag:'Run on green — freeze on red'},
  tag:{name:'HOT POTATO',col:PAL.magenta,time:95,tag:'Pass the potato before it bursts — it keeps cooking through every pass'},
  lava:{name:'FLOOR IS LAVA',col:PAL.orange,time:85,tag:'Random parkour tower each round — hop the winding pads up, beacon marks the summit'}
};
export const MKEYS=['tile','freeze','tag','lava'];
/* fail = chance per second of red that a RED LIGHT bot twitches and is caught
   slip = chance a Floor is Lava bot falls short on any one jump; rest = longest
   pause (s) it takes on a pad before the next jump */
/* tnt = TNT Run bots: slip = chance a jump over a hole falls short, sloppy = how
   badly they misjudge where to go, stall = chance to use up a tile when floor is scarce */
export const DIFFS={
  chill:{bs:4.6,br:.55,tt:26,gr:[2.2,4.0],rr:[1.6,2.6],grace:.45,sud:14,fail:.04,rise:.125,slip:.14,rest:1.4,tnt:{slip:.26,sloppy:.7,stall:.1}},
  classic:{bs:5.6,br:.30,tt:20,gr:[1.6,3.4],rr:[1.8,3.0],grace:.40,sud:12,fail:.02,rise:.175,slip:.10,rest:1.0,tnt:{slip:.14,sloppy:.4,stall:.25}},
  chaos:{bs:6.4,br:.15,tt:15,gr:[1.1,2.8],rr:[2.0,3.4],grace:.35,sud:10,fail:.01,rise:.24,slip:.06,rest:.6,tnt:{slip:.05,sloppy:.12,stall:.7}}
};
export const BOTNAMES=['Ziggy','Nova','Momo','Pixel','Biscuit','Turbo','Waffle','Kiwi','Boop','Sunny','Trix','Gizmo'];
export const PTS={1:5,2:3,3:2};
/* TNT Run floor: GRID x GRID tiles. It changes per round, so import it live and
   don't keep a copy. The host sends the size with the round. */
export let GRID=12,NT=GRID*GRID;
export function setGrid(n){GRID=n;NT=n*n;}
/* big enough that the floor lasts about as long as the round clock (75s) */
export function gridFor(players){return Math.min(30,Math.round(22.3+players*.85));}
export const TILE=2,GOAL_Z=66,GRAV=24,JUMP=8.8,SPD=6.2,HOLDSPD=7.7;
export const TILE_FALL=1.5;   /* seconds from the first step on a TNT Run tile until it falls */
export const PASS_CD=2.8,BACK_BLOCK=4.0,LAVA_LIMIT=20,LAVA_START=-1.5;
export const QUICK=['GG!','LOL','RUN!!'];
export const CAUSE_TEXT={fell:'Fell into the void',moved:'Moved on red light',boom:'Held the potato too long',lava:'Sank into the lava'};
