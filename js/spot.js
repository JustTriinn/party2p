/* party2p — spot.js
   A picture with a link on each side of the main menu. Off until there is something to show.

   To switch it on: put the picture in a folder called spot next to index.html, fill in the
   three lines of that side below and set on to true. Each side works without the other.
   300 x 250 fits best, 600 x 500 is sharper.
   To take it away again: on:false.

   The picture lives with the game and nothing of anyone else's is loaded, so it tracks nobody.
   It only shows on our own site and never inside another page: CrazyGames allows ads through
   their SDK only, so a copy there stays without it even when this is on.
   The word "ad" is kept out of file names on purpose: an ad blocker that stops this file
   would stop the whole game from loading. */
import {$} from './utils.js';

var SPOTS={
  right:{
    on:false,
    picture:'spot/right.png',
    link:'',                    /* the whole address, with https:// */
    text:''                     /* what the picture says, for people who can't see it */
  },
  left:{
    on:false,
    picture:'spot/left.png',
    link:'',
    text:''
  }
};
var OURS=['party2p.hypax.net','localhost','127.0.0.1'];

export function showSpot(){for(var side in SPOTS)build(SPOTS[side],side);}
function build(s,side){
  if(!s.on||!s.picture||!/^https?:\/\//.test(s.link))return;
  if(OURS.indexOf(location.hostname)<0||window.top!==window.self)return;
  var a=document.createElement('a'),tag=document.createElement('span'),img=new Image();
  a.className='pe menuspot '+side;a.href=s.link;a.target='_blank';a.rel='noopener noreferrer sponsored';
  tag.textContent='AD';img.alt=s.text||'Advertisement';
  a.append(tag,img);
  /* a picture that is missing leaves no empty frame */
  img.onload=function(){$('scr-menu').appendChild(a);};
  img.src=s.picture;
}
