/* party2p — help module: the controls panel in the corner of the screen
   Key H or a click on it opens and closes it; it stays the way you left it (settings.js).
   A new key in a gamemode goes in KEYS below: [key, what it does]. Not on phones, which
   have buttons. Whoever is out sees the keys for watching.
   In LAST MAN STANDING the panel goes under the map. A low window has no room there for every
   key, so the CSS leaves out the ones of every gamemode: first .rest, then .move. */
import {$,el} from './utils.js';
import {G,S,isOut} from './state.js';
import {A} from './audio.js';
import {setHelp} from './settings.js';
import {rocketRound} from './race-twist.js';

const MOVE=[['W A S D','move'],['SPACE','jump'],['SHIFT','sprint'],['C','crouch or slide']],
      REST=[['V','camera'],['ENTER','chat'],['TAB','scores'],['P','pause']],
      KEYS={
  out:[['Q / E','switch player'],['← →','switch player'],['DRAG','look around'],['ENTER','chat'],['TAB','scores'],['P','pause']],
  all:MOVE.concat([['MOUSE','look'],['WHEEL','field of view']],REST),
  tag:MOVE.slice(0,3).concat([['C','crouch (hides name), slide'],['E','give the potato'],['CLICK / F','throw your rock']],REST),
  rocket:MOVE.concat([['E','use your rocket']],REST),
  hill:MOVE.concat([['CLICK / F','shove']],REST),
  royale:MOVE.concat([['CLICK','shoot'],['RIGHT CLICK','aim'],['X','hit with your gun'],['R','reload'],['Q / WHEEL','switch gun'],
    ['E','pick up gun'],['T','inventory'],['F','heal']],REST)
};
var shown='';
/* every frame, so it only touches the page when the gamemode or the panel changes */
export function helpHud(){
  var list=isOut()?'out':rocketRound()?'rocket':KEYS[G.mode]?G.mode:'all',now=list+S.help;
  if(now===shown)return;
  shown=now;
  $('help').classList.toggle('open',!!S.help);
  $('helpTab').setAttribute('aria-expanded',!!S.help);
  $('helpDo').textContent=S.help?'hide':'show';
  $('helpKeys').replaceChildren(...KEYS[list].flatMap(function(k){
    var c=list!=='royale'?'':MOVE.indexOf(k)>=0?'move':REST.indexOf(k)>=0?'rest':'';
    return [el('b',c,k[0]),el('span',c,k[1])];}));
}
export function toggleHelp(){setHelp(!S.help);A.sfx('switch');}
/* the button must not take the focus: SPACE would press it again */
$('helpTab').addEventListener('mousedown',function(e){e.preventDefault();});
$('helpTab').addEventListener('click',toggleHelp);
/* --help: how much of the right side the panel takes, so that pop-up messages stay beside it */
function place(){
  var r=$('help').getBoundingClientRect();
  $('ui').style.setProperty('--helpH',Math.round(r.height)+'px');
  $('ui').style.setProperty('--help',(r.width?Math.round($('ui').getBoundingClientRect().right-r.left):0)+'px');
}
new ResizeObserver(place).observe($('help'));
addEventListener('resize',place);
