/* party2p — what's new: the changelog behind the WHAT'S NEW button on the main menu
   To add something: a line in the newest entry of NEWS, or a new entry at the TOP when it
   goes live on a later day. Everything on the page is built from this list.
   A line is [where, what]. where = a gamemode key (tile, freeze, tag, lava, royale, race,
   craze, hill), which gives its name and colour, or a word of your own such as 'Lobby'.
   `small` holds the small fixes in the same form; they come under their own heading.
   version = shown above the entry; the newest one that has it is also the version on the main
   menu, so this is the only place to raise it. For a release its name is the title.
   Write for players: what they can do or notice now, one or two short sentences. */
import {MODES} from './constants.js';
import {$,el} from './utils.js';

const NEWS=[
  {version:'0.8.0 BETA',date:'31 December 2026',title:'Locked & Loaded',lines:[
    ['Goals','Don’t like your goals? RESPIN on the GOALS page swaps the ones you have not finished for new ones, for 500 coins.'],
    ['Menu','The top of the main menu shows how many players are online right now. Bots do not count.'],
    ['Menu','HOW TO PLAY is much shorter and easier to read, with bigger text.']
  ]},
  {date:'31 December 2026',title:'Twist rounds, goals and prizes',lines:[
    ['Goals','New goals every hour, day, week and month, 88 different ones. Do them for extra coins, with friends or against bots. Look under GOALS on the main menu or at the top of the screen.'],
    ['Goals','Your goals are on the right of the screen while you play, and the results show how far you got.'],
    ['Goals','Rounds count for goals on Classic and Chaos with 6 or more playing, bots included.'],
    ['royale','Help take someone down and you get an ASSIST. It counts if you hurt them in the last 15 seconds before they went out.'],
    ['Scores','In last man standing, TAB shows knockouts, deaths and assists for everyone. The round results show knockouts and assists.'],
    ['Menu','Click a gamemode on the main menu to see your lifetime stats in it: rounds, wins and more. In last man standing also knockouts, deaths, assists, K/D and damage.'],
    ['Shop','Clothes you can only win: a laurel wreath, a champion jacket, a title belt and winged shoes. Wins count on Classic and Chaos, with 8 or more playing. See how under PRIZES in the shop.'],
    ['Shop','Win every round of a match and you get sunglasses. There are four to collect, and the last ones are hard.'],
    ['Shop','Finish your first match and you get a party hat for free.'],
    ['Menu','Join a party in the middle of a match. The SERVER SELECTOR and QUICK PLAY find those too: you watch the round that is on and play from the next one.'],
    ['Rounds','Twist rounds: about every third round has one rule changed, such as low gravity, thick fog, bumper beans, big heads or double points. The host can turn them off in the lobby.'],
    ['Rounds','In some twist rounds everyone starts with an item: a gun in last man standing, a rock in Hot Potato.'],
    ['royale','In Chaos lobbies the island is almost a third wider, with more houses, trees and hills. The zone closes faster to make up for it, so a round takes about as long.'],
    ['royale','Shoot from a bush and a red REVEALED sign shows that everyone can see you. When its bar runs out, you are hidden again.'],
    ['royale','The rifle, the sniper, the pistol and the shotgun have a whole new look. The rifle is now a proper AK, and the shotgun is a pump-action with spare shells on its side.'],
    ['royale','New gun: the battle rifle. Fully automatic but slow, and every bullet hurts: four headshots and someone is out, or two with HEAVY SHOT on it. With KNOCKBACK each bullet throws people as far as a shotgun. Look for it in the houses.'],
    ['royale','New gun: the Vortex, a submachine gun. It fires faster than anything else, holds 45 bullets and is accurate without aiming, but each bullet does little damage. Best up close. With RAPID FIRE on it, it shoots twice as fast.'],
    ['royale','You punch much faster now, so having no gun yet is less of a problem. Bots do too.'],
    ['royale','Silenced guns are easier to hear, both your own and the ones around you. They now go ts, ts, ts instead of a dull thud.'],
    ['royale','Each attachment sits on one gun at a time. Put it on your other gun in the inventory and it moves over.']
  ]},
  {date:'31 December 2026',title:'Silencers, powerups and quick play',lines:[
    ['Menu','QUICK PLAY puts you in an open party, or in a short match with bots if there is none.'],
    ['Menu','The SERVER SELECTOR shows every open lobby, so you can pick the one you like.'],
    ['Menu','Your personal best in each gamemode is on the main menu.'],
    ['Lobby','The host can pick which gamemodes to play. SHUFFLE is still there.'],
    ['Lobby','INVITE LINK takes a friend straight into your lobby.'],
    ['Lobby','If the host leaves, someone else takes over and the party goes on. The host can also hand it over with MAKE HOST.'],
    ['royale','New for your guns: silencer, laser, two grips, and powerups that do more damage, fire faster, knock people back or heal you.'],
    ['royale','An inventory to choose what goes on each gun. Press T, or BAG on a phone.'],
    ['royale','Guns sound louder and harsher, and picking up a gun with E works from further away.'],
    ['craze','Now 16 smaller squares, four of each color, and less time to run on every floor.'],
    ['hill','Shoves throw people much, much further.'],
    ['lava','More platforms side by side, so you share them with fewer people.'],
    ['Sound','You can hear which way sounds come from and how far off they are, footsteps too in last man standing and Hot Potato.'],
    ['Rounds','The results and the podium show how many coins everyone got.'],
    ['Controls','A panel with all the keys during a round. H hides it and brings it back.']
  ],small:[
    ['Scores','The scoreboard on TAB was empty. Now you can read it.'],
    ['Scores','Your place is readable on every player color, also on the dark ones.'],
    ['royale','Shift no longer blocks the keys 1, 2 and 3.'],
    ['royale','Quick shots from guests are no longer lost on the way to the host.'],
    ['royale','When someone leaves in the middle of a round, their loot stays on the ground.'],
    ['royale','The button on phones says PUNCH until you have a gun.'],
    ['craze','The panel shows how long you get to run before the color is called.'],
    ['hill','Bots shove less hard than you do.'],
    ['lava','Bots go for platforms with nobody on them.'],
    ['Bots','Same difficulty everywhere, but they use less of your computer when there are many.'],
    ['Online','Lost your connection for a moment? You get your own place back, score included.'],
    ['Rounds','Pausing when you play alone also stops the countdown to the next round.']
  ]},
  {date:'29 December 2026',title:'Two new gamemodes',lines:[
    ['craze','New gamemode! A color is called: get to it before the rest of the floor drops. Suggested by Tiss.'],
    ['hill','New gamemode! Hold the hilltop and shove everyone else off it.'],
    ['lava','A new tower every round, with two to four floors and several ways up. You can push each other too.'],
    ['tag','Tunnels under the ground with 6 or more players and bots, and stair platforms to jump up.'],
    ['tag','Give the potato away with E, and crouch with C to hide your name.'],
    ['royale','Scopes to find on the island: red dot, 3x and 6x.'],
    ['royale','A weapon bar, and numbers that show the damage you do.'],
    ['race','A full minute to finish after the first one is home.'],
    ['Camera','Play in third person: press V, or choose it in SETTINGS.'],
    ['Settings','Separate volume for music and effects. Difficulty now also sets the speed of the game.'],
    ['Fixed','The view no longer spins around by itself with some mice.']
  ],small:[
    ['tile','Holding jump no longer keeps the tiles from falling.'],
    ['lava','Reaching the top while holding jump now counts.'],
    ['lava','You slide less when you land on a platform.'],
    ['tag','Touching someone passes the potato again, also when they jump or stand on something.'],
    ['tag','Your screen flashes when you have held the potato for 5 seconds.'],
    ['tag','Everyone sees who stunned who.'],
    ['tag','In Chaos lobbies the holder is faster, the last four run faster and the last three are outlined.'],
    ['royale','Whoever died crouching no longer stays crouched in the next round.'],
    ['royale','Scopes are harder to find.'],
    ['Players','The screen flashes red when someone bumps into you in TNT RUN and MAD DASH.'],
    ['Rounds','The name of the next gamemode is shown big between rounds.'],
    ['Sound','Volume bars in the lobby, and new players start at 40% volume.'],
    ['Controls','Moving the mouse while you type in the chat no longer turns your view.'],
    ['Settings','A raw mouse setting.']
  ]},
  {date:'28 December 2026',title:'Guns, races and a shop',lines:[
    ['royale','New gamemode! Find guns on an island that keeps getting smaller. The last one alive wins.'],
    ['race','New gamemode! Race through an obstacle course to the finish.'],
    ['Shop','Earn coins in every round and spend them on hats, shirts, pants and shoes.'],
    ['Lobby','Up to 15 players, and Chaos lobbies for really big matches.'],
    ['tag','A new map every round, and rocks that stun whoever you hit.'],
    ['tile','Tiles fall after you have crossed them once.'],
    ['freeze','A new name, and a new course every round.'],
    ['lava','The first one to the top wins.'],
    ['Players','You can bump into each other now.'],
    ['Look','New graphics, new menus, and settings to choose what your device can handle.'],
    ['Sound','Music for the menu and for every gamemode.'],
    ['Phone','Menus and buttons that fit the screen of your phone.']
  ],small:[
    ['Speed','Fixed a low frame rate on big screens.'],
    ['Online','The round keeps running when the host switches to another tab.'],
    ['tile','The floor is bigger with more players, and bots can jump over holes.'],
    ['freeze','Falling in the water takes you back to the last gate.'],
    ['tag','The potato takes everyone inside the red ring with it.'],
    ['tag','You can pass the potato straight back.'],
    ['tag','The potato cooks longer in Chaos lobbies.'],
    ['lava','Everyone else gets 15 seconds after the first one is up.'],
    ['lava','No more bumping your head on the platform above, and new platform colors.'],
    ['race','Rounds are 2 minutes and 30 seconds.'],
    ['royale','The sniper does less damage, unless you are really close.'],
    ['royale','The shotgun does less damage but knocks people back and shakes their aim.'],
    ['royale','More recoil, and you aim worse while moving.'],
    ['royale','The zone shrinks faster, you can slide again sooner, and name tags are hidden.'],
    ['royale','More guns when there are more than 8 players.'],
    ['Coins','Extra bots no longer turn the reward into a minus.'],
    ['Look','Beans walk, run, jump and land with more life.'],
    ['Look','Hats no longer have an antenna sticking through them.'],
    ['Menu','Brighter text, and colors on the gamemode icons.'],
    ['Camera','When you are out, the camera follows the player you watch.']
  ]},
  {date:'27 December 2026',title:'Better parties',lines:[
    ['Lobby','The host can make the party public or code only, and kick players.'],
    ['Lobby','The match waits until everyone has pressed READY, unless the host starts it anyway.']
  ],small:[
    ['Online','Joining works on more networks, also from a phone on mobile data.'],
    ['Lobby','Someone who was kicked can’t come straight back in.'],
    ['Lobby','You get one clear message when a party ends, not two different ones.'],
    ['lava','Platforms no longer melt together, and the jumps are wider.']
  ]}
];

/* the version on the main menu */
var now=NEWS.find(function(n){return n.version;});
$('version').textContent='v'+now.version+' · '+now.title;

/* adds one line to the list it is called on */
function line(l){
  var li=el('li'),m=Object.prototype.hasOwnProperty.call(MODES,l[0]),b=el('b',null,m?MODES[l[0]].name:l[0]);
  if(m)b.dataset.mode=l[0];
  li.appendChild(b);li.appendChild(el('span',null,l[1]));this.appendChild(li);
}
export function buildNews(){
  var list=$('newsList');
  if(!list.firstChild)NEWS.forEach(function(n){
    var s=el('section','news'),ul=el('ul');
    s.appendChild(el('p','when',(n.version?'v'+n.version+' · ':'')+n.date));s.appendChild(el('h3',null,n.title));
    n.lines.forEach(line,ul);s.appendChild(ul);
    if(n.small){
      ul=el('ul');n.small.forEach(line,ul);
      s.appendChild(el('h4',null,'Small fixes'));s.appendChild(ul);
    }
    list.appendChild(s);
  });
  list.scrollTop=$('scr-news').scrollTop=0;
}
