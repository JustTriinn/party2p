/* party2p — constants module (split from the original single-file build) */

export const PAL={deep:'#0b0620',bg:'#140b2e',surface:'#1d1240',panel:'#261a52',line:'#3b2a78',ink:'#f4efff',dim:'#9a8fc4',
  magenta:'#ff2fa0',cyan:'#22e0ff',acid:'#a8ff3e',amber:'#ffb020',violet:'#7b4dff',red:'#ff3b4d',blue:'#3d7bff',orange:'#ff8a3d'};
export const PCOLS=[PAL.magenta,PAL.cyan,PAL.acid,PAL.amber,PAL.violet,PAL.blue,PAL.orange,'#f4efff'];
export const MODES={
  tile:{name:'TILE TREMOR',col:PAL.amber,time:75,tag:'Tiles crumble underfoot — last bean standing'},
  freeze:{name:'FREEZE FRAME',col:PAL.cyan,time:65,tag:'Run on green — freeze on red'},
  tag:{name:'HOT POTATO',col:PAL.magenta,time:95,tag:'Pass the TNT — the fuse keeps burning through every pass'},
  lava:{name:'FLOOR IS LAVA',col:PAL.orange,time:85,tag:'Random parkour tower each round — hop the winding pads up, beacon marks the summit'}
};
export const MKEYS=['tile','freeze','tag','lava'];
export const DIFFS={
  chill:{td:1.25,bs:4.6,br:.55,tt:26,gr:[2.4,4.2],rr:[1.6,2.6],grace:.45,sud:14,fail:.5,rise:.10},
  classic:{td:.95,bs:5.6,br:.30,tt:20,gr:[2.0,3.6],rr:[1.8,3.0],grace:.40,sud:12,fail:.12,rise:.14},
  chaos:{td:.65,bs:6.4,br:.15,tt:15,gr:[1.6,3.0],rr:[2.0,3.4],grace:.35,sud:10,fail:.03,rise:.19}
};
export const BOTNAMES=['Ziggy','Nova','Momo','Pixel','Biscuit','Turbo','Waffle','Kiwi','Boop','Sunny','Trix','Gizmo'];
export const PTS={1:5,2:3,3:2};
export const GRID=12,TILE=2,NT=GRID*GRID,GOAL_Z=52,GRAV=24,JUMP=8.8,SPD=6.2,HOLDSPD=7.7;
export const PASS_CD=2.8,BACK_BLOCK=4.0,LAVA_LIMIT=20,LAVA_START=-1.5;
export const QUICK=['GG!','LOL','RUN!!'];
export const CAUSE_TEXT={fell:'Fell into the void',moved:'Moved on red light',boom:'Caught the explosion',lava:'Sank into the lava'};
