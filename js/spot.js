/* party2p — spot.js
   One picture with a link beside the main menu. Off until there is something to show.

   To switch it on: put the picture in a folder called spot next to index.html, fill in the
   three lines below and set on to true. 300 x 250 fits best, 600 x 500 is sharper.
   To take it away again: on:false.

   The picture lives with the game and nothing of anyone else's is loaded, so it tracks nobody.
   It only shows on our own site and never inside another page: CrazyGames allows ads through
   their SDK only, so a copy there stays without it even when this is on.
   The word "ad" is kept out of file names on purpose: an ad blocker that stops this file
   would stop the whole game from loading. */
import {$} from './utils.js';

var SPOT={
  on:false,
  picture:'spot/menu.png',
  link:'',                      /* the whole address, with https:// */
  text:''                       /* what the picture says, for people who can't see it */
};
var OURS=['party2p.hypax.net','localhost','127.0.0.1'];

export function showSpot(s){
  s=s||SPOT;
  if(!s.on||!s.picture||!/^https?:\/\//.test(s.link))return;
  if(OURS.indexOf(location.hostname)<0||window.top!==window.self)return;
  var a=document.createElement('a'),tag=document.createElement('span'),img=new Image();
  a.id='menuSpot';a.className='pe';a.href=s.link;a.target='_blank';a.rel='noopener noreferrer sponsored';
  tag.textContent='AD';img.alt=s.text||'Advertisement';
  a.append(tag,img);
  /* a picture that is missing leaves no empty frame */
  img.onload=function(){$('scr-menu').appendChild(a);};
  img.src=s.picture;
}
