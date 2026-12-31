/* party2p — constants module (split from the original single-file build) */

export const PAL={deep:'#0b0620',bg:'#140b2e',surface:'#1d1240',panel:'#261a52',line:'#3b2a78',ink:'#f4efff',dim:'#9a8fc4',
  magenta:'#ff2fa0',cyan:'#22e0ff',acid:'#a8ff3e',amber:'#ffb020',violet:'#7b4dff',red:'#ff3b4d',blue:'#3d7bff',orange:'#ff8a3d'};
/* the most that can play at once, real players and bots together (Josh, 2026-12-28).
   Real players go first: each one who joins takes a bot's place. See syncBots in match.js. */
export const MAXP=15;
/* Who can play together. The game runs in more than one place (Josh's site, an uploaded copy),
   and those copies are not always equally new. Only the same NETV can be in one party, so raise
   it by 1 when an update makes an older copy show or do something else in a party: a new gamemode,
   gun or message, another map from the same seed, other movement. Leave it alone for everything
   else (looks, menus, sounds, clothes, numbers only the host uses), or it splits the players for
   nothing. */
export const NETV=5;
/* copies from before this number was sent count as 1 */
export function netVer(v){return v===undefined?1:v|0;}
/* A lobby with this many bots is a Chaos lobby (not the Chaos difficulty), and every bot after
   them costs coins. Picking Chaos in the lobby asks for CHAOS_BOTS of them. */
export const MANY_BOTS=7,CHAOS_BOTS=10;
/* one for each player */
export const PCOLS=[PAL.magenta,PAL.cyan,PAL.acid,PAL.amber,PAL.violet,PAL.blue,PAL.orange,'#f4efff',
  '#e02b3c','#1c9a55','#ffa9d6','#8f5a38','#27408f','#8b93a7','#7d1f4c'];
/* 3D arena palette — separate from the UI/player palette so only the map changes */
export const MAP={
  deep:'#05161a',bg:'#0a262a',surface:'#123a3c',panel:'#1b4b4a',line:'#2c6b63',
  teal:'#2ec4a6',mint:'#6ff2c8',sky:'#63cfe6',gold:'#ffc15e',coral:'#ff8a5c',
  slate:'#3a6b8a',ember:'#b8422e',basalt:'#4a3f4c',ash:'#a08a7a',
  haze:'#f3b193',cliff:'#5b4c55',cliffLit:'#a98a78',cliffWet:'#2b3b45',paving:'#b39a80',wall:'#3f7f8c'
};
/* time = seconds on the round clock. last = what the others still get once somebody has
   finished, in the modes you have to finish */
export const MODES={
  tile:{name:'TNT RUN',col:PAL.amber,time:75,tag:'Every tile you touch falls a moment later — keep moving'},
  freeze:{name:'RED LIGHT',col:PAL.red,time:100,tag:'Run on green — freeze on red'},
  tag:{name:'HOT POTATO',col:PAL.magenta,time:95,tag:'Pass the potato before it bursts — throw rocks to stun, stay out of its blast ring'},
  lava:{name:'FLOOR IS LAVA',col:PAL.orange,time:85,last:15,tag:'A new parkour tower each round — reach the summit, first one up wins'},
  race:{name:'MAD DASH',col:PAL.cyan,time:150,last:60,tag:'Race to the finish — fall in and you start over'},
  craze:{name:'COLOR CRAZE',col:PAL.violet,time:180,by:'Tiss',tag:'A color is called — get to one of its squares before the rest drop'},
  hill:{name:'KING OF THE HILL',col:'#ffc83c',time:120,tag:'Take the hilltop and keep it — first to hold the crown for 25 seconds wins'},
  /* no clock: the zone closes completely after about two and a half minutes. time is only a backstop */
  royale:{name:'LAST MAN STANDING',col:PAL.acid,time:900,tag:'Find a gun, stay inside the zone — last one alive wins'}
};
export const MKEYS=['tile','freeze','tag','lava','race','craze','hill','royale'];
/* fail = chance per second of red that a RED LIGHT bot twitches and is caught
   slip = chance a Floor is Lava bot falls short on any one jump; rest = longest
   pause (s) it takes on a pad before the next jump */
/* tnt = TNT Run bots: slip = chance a jump over a hole falls short, sloppy = how
   badly they misjudge where to go, stall = chance to use up a tile when floor is scarce */
/* roy = LAST MAN STANDING bots, see royale-bots.js */
/* rock = rocks thrown by Hot Potato bots: wait = seconds they take to aim, off = degrees they miss by */
/* give = seconds someone must be in reach before a Hot Potato bot hands it over from a distance */
/* dash = MAD DASH bots, see race-bots.js */
/* craze = COLOR CRAZE: run = seconds to reach the first called color, less = the share of it
   that goes on each floor after it; the rest is for its bots, see craze-bots.js */
/* hill = KING OF THE HILL bots, see hill-bots.js */
/* tempo = how fast the whole game runs, for everyone in it (it used to be its own setting) */
export const DIFFS={
  chill:{tempo:.85,bs:4.6,br:.55,tt:26,gr:[2.2,4.0],rr:[1.6,2.6],grace:.45,sud:14,fail:.04,rock:{wait:1.1,off:9},give:.9,rise:.125,slip:.1,rest:1.4,tnt:{slip:.26,sloppy:.7,stall:.1},dash:{speed:5.8,rash:.2,dither:2,pace:.84},craze:{run:4.2,less:.10,see:.8,slip:.1,leap:.3},hill:{react:1.6,off:26,push:.55,pace:1.1,pads:.2},roy:{dmg:.35,aim:4.7,react:1.0,sight:32,push:.25}},
  classic:{tempo:1,bs:5.6,br:.30,tt:20,gr:[1.6,3.4],rr:[1.8,3.0],grace:.40,sud:12,fail:.02,rock:{wait:.7,off:5.5},give:.55,rise:.175,slip:.055,rest:1.0,tnt:{slip:.14,sloppy:.4,stall:.25},dash:{speed:6.4,rash:.1,dither:1.2,pace:.88},craze:{run:3.6,less:.12,see:.55,slip:.06,leap:.6},hill:{react:1.1,off:14,push:.68,pace:1.2,pads:.4},roy:{dmg:.53,aim:3.7,react:.7,sight:38,push:.45}},
  chaos:{tempo:1.18,bs:6.4,br:.15,tt:15,gr:[1.1,2.8],rr:[2.0,3.4],grace:.35,sud:10,fail:.01,rock:{wait:.4,off:3},give:.3,rise:.24,slip:.028,rest:.6,tnt:{slip:.05,sloppy:.12,stall:.7},dash:{speed:7,rash:.04,dither:.6,pace:.92},craze:{run:3,less:.12,see:.4,slip:.03,leap:.9},hill:{react:.6,off:7,push:.85,pace:1.16,pads:.6},roy:{dmg:.62,aim:3.0,react:.45,sight:44,push:.7}}
};
/* What happens when two players run into each other, see bump.js. They are solid in
   every mode; hit 0 means nothing more than that.
     hit  = m/s both are knocked apart with; they slide hit/fade metres
     run  = added to hit for each m/s they met at
     min  = m/s they must close at for a knock (running up behind someone is 0.3 to 2)
     fade = how fast the knock dies out, per second
     up   = m/s they are thrown up as well (a jump is 8.8)
     grow = COLOR CRAZE: metres further apart they knock each other for every floor so far,
     most = up to this far, centre to centre */
export const BUMP={
  tile:{hit:5,run:0,min:2,fade:6,up:0},
  freeze:{hit:0,run:0,min:2,fade:6,up:0},
  tag:{hit:0,run:0,min:2,fade:6,up:0},
  lava:{hit:3.2,run:0,min:2,fade:6,up:0},   /* TNT Run's, gentler (Josh, 2026-12-29) */
  race:{hit:9,run:.5,min:.5,fade:4.5,up:3.6},
  craze:{hit:3,run:0,min:2.5,fade:6,up:0,grow:.14,most:2.6},
  hill:{hit:2.5,run:.5,min:3.2,fade:3.2,up:0},
  royale:{hit:0,run:0,min:2,fade:6,up:0}
};
export const BOTNAMES=['Ziggy','Nova','Momo','Pixel','Biscuit','Turbo','Waffle','Kiwi','Boop','Sunny','Trix','Gizmo',
  'Pepper','Noodle','Bubbles','Taco','Rocket','Mango','Pickle','Zippy'];
export const PTS={1:5,2:3,3:2};
/* TNT Run floor: GRID x GRID tiles. It changes per round, so import it live and
   don't keep a copy. The host sends the size with the round. */
export let GRID=12,NT=GRID*GRID;
export function setGrid(n){GRID=n;NT=n*n;}
/* big enough that the floor lasts about as long as the round clock (75s) */
export function gridFor(players){return Math.min(35,Math.round(22.3+players*.85));}
export const TILE=2,GOAL_Z=66,JUMP=8.8,SPD=6.2,HOLDSPD=7.7;
/* less in a LOW GRAVITY round, see twist.js: import it live, don't keep a copy */
export let GRAV=24;
export function setGrav(k){GRAV=24*k;}
export const TILE_FALL=1.5;   /* seconds from the first step on a TNT Run tile until it falls */
/* how hard you brake on a Floor is Lava pad: you slide speed/LAVA_GRIP metres. 12 is what most
   other modes do and what bots do here (Josh, 2026-12-29: it felt like gliding off) */
export const LAVA_GRIP=35;
/* ---- Hot Potato ---- */
/* seconds before the new holder can pass the potato on; _FEW with three beans or fewer left */
export const PASS_CD=2.8,PASS_CD_FEW=1.4;
/* metres within which the holder can give the potato away with a button (Josh, 2026-12-29);
   touching passes it by itself, see give.js */
export const GIVE=3;
/* The holder's screen flashes, with big text, once they have held the potato for HURRY_HELD
   seconds (Josh, 2026-12-29), or once it bursts within HURRY_LEFT. 0 turns either one off */
export const HURRY_HELD=5,HURRY_LEFT=0;
/* metres around the holder that go out with them when the potato bursts */
export const BLAST=3.2;
/* there are tunnels under the ground with more players and bots than this (Josh, 2026-12-28) */
export const UNDER_MIN=5;
/* In a Chaos lobby: seconds longer that each potato cooks on the big map (Josh, 2026-12-29), and
   how much faster still whoever holds it runs, bots too (Josh, 2026-12-28) */
export const CHAOS_FUSE=3,CHAOS_HOLD=1.1;
/* The end of a round in a Chaos lobby (Josh, 2026-12-29): with LAST_FAST beans or
   fewer left all run LAST_PACE times as fast, with LAST_SEEN or fewer all are outlined */
export const LAST_FAST=4,LAST_PACE=1.1,LAST_SEEN=3;
/* ---- Floor is Lava: how far out the tower goes, and where the lava starts ---- */
export const LAVA_LIMIT=20,LAVA_START=-1.5;
/* what keys 1 to 3 say */
export const QUICK=['GG!','LOL','RUN!!'];
export const CAUSE_TEXT={fell:'Fell into the void',moved:'Moved on red light',color:'Stood on the wrong color',boom:'Held the potato too long',blast:'Caught in the potato blast',lava:'Sank into the lava',
  zone:'Caught outside the zone',shot:'Shot',punch:'Knocked out',stock:'Hit with a gun'};
