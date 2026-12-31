import {bindUI,onResize} from './wiring.js';
import {buildArena,groundAt,obstacles} from './world.js';
import {makeBeans} from './avatars.js';
import {showScreen,toast} from './ui.js';
import {S,G,CAM,players} from './state.js';
import {PAL} from './constants.js';
import {NET,updateNetChip} from './net.js';
import {startOnline} from './online.js';
import {lavaPlatforms} from './lava-map.js';
import {stepPlayer} from './sim.js';
import './tile-bump.js';
import {map} from './royale-map.js';
import {startMatch} from './match.js';
import {$} from './utils.js';
import {A} from './audio.js';
import {startLoop} from './loop.js';
import {showCoins} from './coins.js';
import {openInvite} from './invite.js';
import {showSpot} from './spot.js';
import './input.js';
import {dropped} from './mouse.js';

bindUI();
buildArena('tag');makeBeans();
$('myName').value=S.name;$('joinName').value=S.name;
showCoins();showScreen('menu');onResize();
startLoop();
setTimeout(function(){var l=$('loader');l.classList.add('gone');setTimeout(function(){l.remove();},600);},260);
if(window.__noPeer||typeof Peer==='undefined')toast('PeerJS unavailable — solo practice still works',PAL.amber);
addEventListener('pointerdown',function(){A.init();A.resume();},{once:true});
openInvite();showSpot();
if(!window.__noPeer)startOnline(updateNetChip,function(){return !!NET.code;});

/* debug/testing handle (harmless in production) */
window.__p2p={G,S,CAM,NET,players,groundAt,get obstacles(){return obstacles;},lavaPlatforms,stepPlayer,startMatch,mouse:dropped,get island(){return map;}};
