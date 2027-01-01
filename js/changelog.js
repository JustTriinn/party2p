/* party2p — what's new: the changelog behind the WHAT'S NEW button on the main menu
   Everything on the page is built from NEWS, newest version first. Only the newest is open;
   the others open when you click them.

   Version numbers (Josh, 2026-12-31): something new to play with raises the middle number
   (0.8.1 > 0.9.0), and the entry gets a title. Small fixes and small changes only raise the
   last one (0.8.0 > 0.8.1), and the entry has no title, just `small`. Very small updates,
   such as a text, add a digit to the last number (0.8.3 > 0.8.31 > 0.8.32, then 0.8.4), also just `small`. The menu shows the
   newest number, with the title of the last big one. This list is the only place to change.
   No new titles until Josh says so: the name stays The Risktaker (Josh, 2026-12-31).
   index.html also loads the game's files under that number, so give every live update a new one.
   An update that is not live yet: add to the newest entry (and make its number a big one if
   that fits now). Already live: a new entry at the TOP.

   0.0.x are the test versions from before the game was online for everyone.

   new: [where, line, line, ...]. where = a gamemode key (tile, freeze, tag, lava, royale, race,
   craze, hill), which gives its name and colour, or a word of your own such as 'Lobby'. One
   group per place. small: the small fixes, one sentence each, folded away in a big update.
   Write for players and keep it SHORT: one line is one thing, about 12 words. */
import {MODES} from './constants.js';
import {$,el} from './utils.js';

const NEWS=[
  {version:'0.9.44 BETA',date:'1 January',small:[
    'A new logo: the bean, in the main menu, the browser tab and on your phone.',
    'Links to the game show a picture and a short text when you share them.',
    'Tips also show for everyone, in gamemodes you have not played yet.',
    'The question about counting players no longer covers GOALS and the coins on a computer.',
    'LAST MAN STANDING: in a small window, the controls no longer cover the middle.',
    'Hits, knockouts and wins now look and sound just as good in every gamemode.',
    'Winning a round: confetti, a fanfare and YOU WIN THE ROUND! the moment it happens.',
    'RED LIGHT: the statue zaps whoever moves on red.',
    'Falling in the lava or the sea makes a proper splash.',
    'COLOR CRAZE: a short sound tells you that you stand on the right color.'
  ]},
  {version:'0.9.43 BETA',date:'1 January',small:[
    'New players start with a short, easy match: three rounds, slower bots and a second chance.',
    'Short tips on screen the first time a new player plays a gamemode.',
    'Phones: every long page should scroll now, and SOUND and SHOP work on all of them.',
    'Phones held upright: the scores no longer hide behind other panels.',
    'Phones: the YES or NO question in the main menu no longer covers the logo.',
    'Escape now goes back from every menu page.',
    'Typing M in a friend code no longer turns the sound off.',
    'Joining a party that has been open for hours works for everyone.',
    'Guns on the ground stay right after the host leaves the party.'
  ]},
  {version:'0.9.42 BETA',date:'1 January',small:[
    'Phones: the lobby scrolls when held sideways, players and settings each.',
    'START PARTY stays in place, and MORE shows there is more below.'
  ]},
  {version:'0.9.41 BETA',date:'1 January',small:[
    'Shop: two watches to buy, a Gold watch and a Digital watch.',
    'Your bean wears it on its left wrist, and other players see it.'
  ]},
  {version:'0.9.4 BETA',date:'1 January',new:[
    ['Leaderboards','New: a SOLO board for rounds you play alone against bots.',
      'A win gives 1 point per bot beaten, twice that on Classic, three times on Chaos.',
      'Everyone can see your name there.']
  ],small:[
    'New question in the main menu: may we count how you play? Only totals, never your name.',
    'You choose YES or NO, and can change it under SETTINGS, then PRIVACY.'
  ]},
  {version:'0.9.3 BETA',date:'1 January',new:[
    ['Friends','New: FRIENDS in the main menu. See which friends are online.',
      'Send your friend code, or add someone you just played with.',
      'They have to accept first.',
      'Press JOIN to play in their party, or INVITE to get them in yours.',
      'You can remove or block a player at any time.',
      'Your list is kept in the browser you play in.'],
    ['race','New courses. They wind in different ways now, up, down or in a circle.',
      'Many new obstacles, such as a clock, a chessboard, terraces and a narrow bridge.',
      'Skipping a big part of the course with a jump puts you back at the start.'],
    ['Twist rounds',
      'MIRROR TRACK: the whole Mad Dash course is flipped, so left is right.',
      'ROCKET START: everyone gets one big boost in Mad Dash. Press E or ROCKET to use it.',
      'RUBBER BAND: the further behind you are in Mad Dash, the faster you run.',
      'LAVA RUSH: the lava waits, then suddenly jumps up. Climb when you get the warning.',
      'CRUMBLING ROCKS: small rocks fall soon after you land on them, then come back.',
      'FAKE OUT: the statue may start to turn and then change its mind.',
      'LIGHTS OUT: Red Light in the dark. Watch for the red beam.',
      'ICE: in Red Light you slide when you stop, so brake early.',
      'TINY BEANS: everyone is small, so you are harder to hit and push.',
      'BOUNTY: the leader wears a crown. Finish ahead of them for an extra point.',
      'BIG HEADS is now in Last Man Standing too. Heads are easier to hit there, but headshots hurt less.']
  ]},
  {version:'0.9.23 BETA',date:'31 December',small:[
    'Leaderboards: an empty board now says that rounds with only bots do not count.'
  ]},
  {version:'0.9.22 BETA',date:'31 December',small:[
    'Online: a player with a changed game can no longer shoot through hills.',
    'Online: the game now stops players who flood the chat or the party.',
    'Phones: the game runs lighter, so it should stay smoother and cooler.',
    'Phones: bigger letters in the main menu, the goals and the settings.',
    'Phones: the winner of a round no longer covers the results.',
    'Phones: the gift box no longer covers the final standings.',
    'Small phones: buttons and texts no longer sit on top of each other.'
  ]},
  {version:'0.9.21 BETA',date:'31 December',small:[
    'Betting: a match now needs 5 players or more, and bots count.'
  ]},
  {version:'0.9.2 BETA',date:'31 December',new:[
    ['Leaderboards','Press a gamemode in the main menu to see who won the most rounds this week.',
      'OVERALL counts all gamemodes together.',
      'You see the top 50, and your own place at the bottom.',
      'Rounds with at least one other real player count. Everyone can see your name there.',
      'A new week starts on Monday. Your own stats are behind YOUR STATS.']
  ],small:[
    'Last Man Standing: bots no longer stand still face to face. They fight, step back or walk on.',
    'Betting: bet any amount from 1 to 200 coins, 0 is none.',
    'Betting: bet on several players in one match, 200 coins in total. With three players, only one.',
    'Betting: every player shows how many times your bet a win pays.'
  ]},
  {version:'0.9.1 BETA',date:'31 December',new:[
    ['royale','Hit someone close by with your gun: press X, or tap HIT on a phone.',
      'It does 35 damage and pushes them back a little.',
      'It works with an empty gun too, but it stops your reload.',
      'Bots can do it as well.']
  ],small:[
    'Color Craze: squares that share a side never have the same colour.',
    'In a round, the player count is in the top middle box and the top right corner is one tidy row.',
    'Final standings: round coins, winning bonus and goal coins shown apart.',
    'Drop out and come back: your coins of the match still show.',
    'TNT Run shows how many players are left instead of a timer.',
    'Hot Potato: the big number is now the potato\'s own countdown, red at the end.',
    'The party hat no longer cuts into your head, and faces have smooth edges.',
    'Pick your name in the main menu. It is remembered for next time.'
  ]},
  {version:'0.9.02 BETA',date:'31 December',small:[
    'Voting for the first round has its own screen after START, and every vote shows a big timer.',
    'Betting: type your own amount, from 100 to 200 coins.',
    'New versions now show up by themselves on phones.',
    'START ANYWAY is gone: the match starts when everyone is ready.'
  ]},
  {version:'0.9.01 BETA',date:'31 December',small:[
    'WHAT\'S NEW scrolls on phones now.'
  ]},
  {version:'0.9.0 BETA',title:'The Risktaker',date:'31 December',new:[
    ['Voting','Vote for the next gamemode. The host turns it on in the lobby.',
      'After each round you choose from three. Most votes wins.',
      'The host can pick which gamemodes come up. QUICK PLAY always votes.'],
    ['Betting','Bet 100 to 200 coins on another player in the lobby.',
      'You can bet on the same player 5 times a day.',
      'Your player wins the match? You get up to 2.2 times your bet, or 2.5 on a bot.',
      'A harder difficulty and more rounds pay more.',
      'Lower places pay less. With 5 bots or more you can bet on them too, as often as you like.'],
    ['royale','New twist round: TEAMS. The last team standing wins together.',
      'Teammates share a color, glow through walls and can\'t hurt each other.',
      'Out early? Watch your team. You still win if they do.']
    ,['Shop','New: a case with random loot. Find it under CASE.',
      'You get coins or clothes, and the page shows every chance.']
  ],small:[
    'The results of LAST MAN STANDING show all names again on a sideways phone.'
  ]},
  {version:'0.8.5 BETA',date:'31 December',small:[
    'A twist round now says TWIST ROUND big, with what it changes.'
  ]},
  {version:'0.8.4 BETA',date:'31 December',new:[
    ['Every gamemode','Crouch and slide everywhere. Hold C, or tap CROUCH on a phone.',
      'Press it while you sprint to slide: a quick burst forward.',
      'After a slide you need a moment before you can sprint again.',
      'The slide in LAST MAN STANDING is the same as before.'],
    ['freeze','Careful: a slide on red still gets you caught.'],
    ['tag','Now you can slide too. Only crouching hides your name, sliding does not.'],
    ['royale','KILLED and the name now show big on your screen.',
      'Find a BIG MAGAZINE: more bullets before you need to reload.']
  ]},
  {version:'0.8.31 BETA',date:'31 December',small:[
    'WHAT’S NEW tells more about the very first day online.',
    'Very small updates now get one extra digit, like the 1 in 0.8.31.'
  ]},
  {version:'0.8.3 BETA',date:'31 December',small:[
    'LAST MAN STANDING runs smoother on slow computers, most of all in Chaos lobbies.',
    'Bad words in the chat and in names turn into stars.',
    'The smallest texts are bigger, on phones and on PC.',
    'The full screen button on PC did nothing, so it is gone. Phones keep it.',
    'The SERVER SELECTOR shows which parties have another version of the game.'
  ]},
  {version:'0.8.2 BETA',date:'31 December',small:[
    'QUICK PLAY puts you together with other people who press it. Alone, you still play with bots.'
  ]},
  {version:'0.8.01 BETA',date:'31 December',small:[
    'WHAT’S NEW is easier to read: bigger text, shorter lines.',
    'Every update has its own version number, back to the very first test version.'
  ]},
  {version:'0.8.0 BETA',date:'31 December',title:'Locked & Loaded',new:[
    ['royale','New gun: the battle rifle. Slow, but every bullet hurts.',
      'New gun: the Vortex. Very fast, best up close.',
      'All the other guns have a new look.',
      'Bigger island in Chaos lobbies.',
      'You get an ASSIST for helping to take someone down.',
      'A REVEALED sign shows when people can see you in a bush.'],
    ['Goals','New goals every hour, day, week and month. They give extra coins.',
      'Don’t like them? RESPIN swaps them for 500 coins.'],
    ['Twist rounds','Some rounds have a twist, like low gravity, fog or big heads.',
      'The host can turn them off.'],
    ['Shop','Special clothes you can only win. Look under PRIZES.',
      'Finish your first match and get a free party hat.'],
    ['Menu','See how many players are online.',
      'Click a gamemode to see your stats in it.',
      'Join a party in the middle of a match.']
  ],small:[
    'You punch faster in last man standing.',
    'Silenced guns are easier to hear.',
    'An attachment sits on one gun at a time.',
    'TAB shows knockouts, deaths and assists in last man standing.',
    'HOW TO PLAY is shorter, with bigger text.'
  ]},
  {version:'0.7.0',date:'31 December',title:'Quick Play',new:[
    ['Menu','QUICK PLAY gets you into a game with one click.',
      'SERVER SELECTOR shows all open lobbies.',
      'See your personal best in every gamemode.'],
    ['Lobby','The host can pick the gamemodes.',
      'INVITE LINK takes a friend straight to your lobby.',
      'If the host leaves, someone else takes over.'],
    ['royale','Silencer, laser and grips for your guns.',
      'Powerups: more damage, faster fire, knockback or healing.',
      'An inventory for your guns. Press T, or BAG on a phone.',
      'Louder guns.'],
    ['craze','16 smaller squares, and less and less time.'],
    ['hill','Shoves throw people much further.'],
    ['Sound','Hear where sounds come from, footsteps too.']
  ],small:[
    'The scoreboard on TAB was empty. Now you can read it.',
    'The results show how many coins everyone got.',
    'Press H to show or hide the controls.',
    'FLOOR IS LAVA has more platforms side by side.',
    'Bots in FLOOR IS LAVA go for empty platforms.',
    'COLOR CRAZE shows how long you get to run.',
    'E picks up guns from further away.',
    'Shift no longer blocks the keys 1, 2 and 3.',
    'Quick shots online are no longer lost.',
    'When someone leaves, their loot stays on the ground.',
    'The button on phones says PUNCH until you have a gun.',
    'Lost your connection? You get your place and score back.',
    'Pausing alone also stops the countdown between rounds.',
    'Many bots use less of your computer.'
  ]},
  {version:'0.6.0',date:'29 December',title:'Two New Gamemodes',new:[
    ['craze','New gamemode! Run to the right color before the floor drops.',
      'Suggested by Tiss.'],
    ['hill','New gamemode! Take the hilltop and shove the others off.'],
    ['lava','The tower now has several ways up.',
      'You can push each other.'],
    ['royale','Find scopes for your guns: red dot, 3x and 6x.'],
    ['tag','Crouch to hide your name.',
      'Stair platforms to jump up.']
  ],small:[
    'Separate volume for music and effects, also in the lobby.',
    'New players start at 40% volume.'
  ]},
  {version:'0.5.1',date:'29 December',small:[
    'The view no longer spins by itself with some mice.',
    'A raw mouse setting.',
    'Holding jump no longer keeps the tiles in TNT RUN from falling.',
    'Reaching the top in FLOOR IS LAVA while holding jump now counts.',
    'Touching someone in HOT POTATO always passes the potato.',
    'The screen flashes when you hold the potato too long.',
    'You see how much damage you do in LAST MAN STANDING.',
    'A full minute to finish in MAD DASH after the first one.',
    'Difficulty also sets the speed of the game.',
    'Moving the mouse while you chat no longer turns your view.'
  ]},
  {version:'0.5.0',date:'29 December',title:'Potato Tunnels',new:[
    ['tag','A new map every round.',
      'Tunnels under the ground with 6 or more playing.',
      'Pick up rocks and throw them to stun people.',
      'Press E to give the potato away.'],
    ['Camera','Play in third person. Press V, or choose it in SETTINGS.'],
    ['royale','A weapon bar for your guns.',
      'The shotgun knocks people back.']
  ],small:[
    'In Chaos lobbies the potato takes longer to explode, and the holder is faster.',
    'The last four in a Chaos lobby run faster, and the last three are outlined.',
    'Everyone sees who stunned who.',
    'Your screen flashes red when someone bumps into you.',
    'The next gamemode is shown big between rounds.',
    'You slide less when you land in FLOOR IS LAVA.',
    'You no longer stay crouched after a round.',
    'You can slide again sooner in LAST MAN STANDING.',
    'Name tags are hidden in LAST MAN STANDING.',
    'Colors on the gamemode icons.'
  ]},
  {version:'0.4.1',date:'28 December',small:[
    'More guns in LAST MAN STANDING with more than 8 players.',
    'Extra bots no longer turn your coins into a minus.'
  ]},
  {version:'0.4.0',date:'28 December',title:'Full House',new:[
    ['Lobby','Up to 15 players.',
      'Chaos lobbies for really big matches.'],
    ['Players','You bump into each other now.'],
    ['royale','Guns kick more, and you aim worse while moving.',
      'The sniper is deadly up close.']
  ],small:[
    'You can pass the potato straight back.',
    'MAD DASH rounds are longer.',
    'New platform colors in FLOOR IS LAVA.'
  ]},
  {version:'0.3.0',date:'28 December',title:'Guns, Races and a Shop',new:[
    ['royale','New gamemode! Find a gun and be the last one alive.'],
    ['race','New gamemode! An obstacle race to the finish.'],
    ['Shop','Earn coins and buy hats, shirts, pants and shoes.'],
    ['Sound','Music in the menu and in every gamemode.'],
    ['Phone','Everything fits the screen of your phone.']
  ],small:[
    'The potato takes everyone close by with it.',
    'In FLOOR IS LAVA the rest get 15 seconds after the first one is up.',
    'When you are out, the camera follows the player you watch.',
    'New menus with brighter text.'
  ]},
  {version:'0.2.1',date:'28 December',small:[
    'Fixed a low frame rate on big screens.',
    'The round keeps going when the host switches tabs.',
    'The first one to the top wins in FLOOR IS LAVA, and the jumps are wider.'
  ]},
  {version:'0.2.0',date:'28 December',title:'A New Look',new:[
    ['Look','New graphics, with settings for what your device can handle.'],
    ['freeze','A new name, and a new course every round.'],
    ['tile','A new name, and tiles fall after one step.',
      'A bigger floor with more players.'],
    ['tag','The bomb is now a real potato.']
  ],small:[
    'Falling in the water in RED LIGHT takes you back to the last gate.',
    'Bots in TNT RUN can jump over holes.',
    'You no longer bump your head on the platforms in FLOOR IS LAVA.'
  ]},
  {version:'0.1.1',date:'27 December',small:[
    'Joining works on more networks, also on mobile data.',
    '“its working now between phone and pc omg”',
    'One clear message when a party ends, not two.',
    'You no longer pop back up after falling through a tile.',
    'Join in the middle of a round and you see which tiles are about to fall.'
  ]},
  {version:'0.1.0',date:'27 December',title:'The First Party',new:[
    ['Party2p','The first version that friends could join from anywhere.'],
    ['Lobby','Make your party public or code only.',
      'JOIN RANDOM PARTY takes you to an open party, no code needed.',
      'The match waits until everyone is READY.',
      'The host can kick players.'],
    ['lava','A new random tower every round.',
      'Wider gaps, so the climb is harder.']
  ],small:[
    'START ANYWAY lets the host start when someone is not ready.',
    'A kicked player can’t come back to the same party.',
    'Joining tries again by itself if the first try fails.',
    'If you can’t join, the game tells you why.',
    'Guests are no longer dropped from the lobby.',
    'Platforms in FLOOR IS LAVA no longer melt together.'
  ]},
  {version:'0.0.6',date:'27 December',small:[
    'You no longer fall or walk through platforms in FLOOR IS LAVA.',
    'You no longer start a round facing the wrong way.',
    'Bots no longer get the same name.',
    'Looking around works while you move on a phone.'
  ]},
  {version:'0.0.5',date:'26 December',title:'Dead but Watching',new:[
    ['Camera','When you are out, switch between the players you watch.',
      'A big text tells you that you are out.'],
    ['lava','A much bigger map with lower platforms.']
  ]},
  {version:'0.0.4',date:'26 December',title:'First Person',new:[
    ['Camera','You now see the game through your own eyes.'],
    ['lava','New gamemode! Climb before the lava gets you.']
  ],small:[
    'The potato timer no longer starts over with every pass.',
    'A short wait before you can pass the potato on.',
    'A and D no longer go the wrong way.'
  ]},
  {version:'0.0.3',date:'26 December',title:'Into the Browser',new:[
    ['Party2p','Made again from scratch. No download, just open the page.'],
    ['Lobby','Join a friend with a 5-letter code.']
  ],small:[
    'Works in Safari too.'
  ]},
  {version:'0.0.2',date:'16 December',small:[
    'Fixed the crashes when the game started.',
    'Fixed the camera.'
  ]},
  {version:'0.0.1',date:'15 December',title:'The Python Days',new:[
    ['Party2p','The very first test, written in Python.',
      'Three gamemodes: Hot Potato, Tile Tremor (now TNT RUN) and Freeze Frame (now RED LIGHT).',
      'Play against bots, or with friends on the same network.']
  ]}
];

/* the version on the main menu */
$('version').textContent='v'+NEWS[0].version+' · '+NEWS.find(function(n){return n.title;}).title;

function list(lines){
  var ul=el('ul');
  lines.forEach(function(t){ul.appendChild(el('li',null,t));});
  return ul;
}
function group(g){
  var d=el('div','newsgroup'),m=Object.prototype.hasOwnProperty.call(MODES,g[0]),h=el('h4',null,m?MODES[g[0]].name:g[0]);
  if(m)h.dataset.mode=g[0];
  d.appendChild(h);d.appendChild(list(g.slice(1)));
  return d;
}
function entry(n){
  var d=el('details','news'),s=el('summary');
  s.appendChild(el('b','ver','v'+n.version));
  s.appendChild(el('span','name',n.title||(n.new?'New features':'Small fixes')));
  s.appendChild(el('span','when',n.date));
  d.appendChild(s);
  if(n.new){
    var g=el('div','newsgroups');n.new.forEach(function(x){g.appendChild(group(x));});
    d.appendChild(g);
    if(n.small){
      var f=el('details','small');
      f.appendChild(el('summary',null,n.small.length+(n.small.length===1?' small fix':' small fixes')));f.appendChild(list(n.small));
      d.appendChild(f);
    }
  }else{
    d.classList.add('fix');d.appendChild(list(n.small));
  }
  return d;
}
export function buildNews(){
  var box=$('newsList');
  if(!box.firstChild)NEWS.forEach(function(n){box.appendChild(entry(n));});
  /* as it was the first time: only the newest open */
  box.querySelectorAll('details').forEach(function(d,i){d.open=i===0;});
  box.scrollTop=$('scr-news').scrollTop=0;
}
