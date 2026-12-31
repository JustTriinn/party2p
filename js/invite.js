/* party2p — invite links: <game address>?join=CODE opens straight into that lobby */
import {$,isTouch} from './utils.js';
import {G,savedName} from './state.js';
import {PAL} from './constants.js';
import {NET,joinParty,joinStatus} from './net.js';
import {showScreen,toast} from './ui.js';
import {ON,ready,portalLink,invitedTo} from './portal.js';

/* on CrazyGames the address of the game itself is no use to a friend: they make the link */
export function inviteLink(){return ON?portalLink(NET.code):location.origin+location.pathname+'?join='+NET.code;}

/* the clipboard needs https; the hidden text box also works without it */
export function copyText(text,done,failed){
  function old(){
    var t=document.createElement('textarea');t.value=text;t.style.cssText='position:fixed;opacity:0';
    document.body.appendChild(t);t.select();
    var ok=false;try{ok=document.execCommand('copy');}catch(e){}
    t.remove();
    toast(ok?done:failed||'Could not copy. Tell your friend the code: '+NET.code,ok?PAL.acid:PAL.amber);
  }
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(function(){toast(done,PAL.acid);},old);
  else old();
}
/* a phone opens its share menu, a computer copies the link */
export function invite(){
  var url=inviteLink();
  if(!url){copyText(NET.code,'Code copied: '+NET.code+'. Your friend presses JOIN WITH CODE.');return;}
  function copy(){copyText(url,'Invite link copied. Send it to a friend!');}
  if(!isTouch()||!navigator.share){copy();return;}
  navigator.share({title:'Party2p',text:'Join my Party2p lobby!',url:url}).catch(function(e){
    if(e.name!=='AbortError')copy();   /* AbortError: closed the menu without sharing */
  });
}
/* Once at start. The code leaves the address bar, so a reload later on does not
   pull the player back into a party they have left. */
export function openInvite(){
  if(ON){ready.then(function(){var c=invitedTo();if(c&&G.screen==='menu')joinInvite(c);});return;}
  var q=new URLSearchParams(location.search),code=q.get('join');
  if(code===null)return;
  q.delete('join');var rest=q.toString();
  history.replaceState(null,'',location.pathname+(rest?'?'+rest:'')+location.hash);
  joinInvite(code);
}
function joinInvite(code){
  code=String(code).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);
  /* the link skips the menu, so without a name we ask here first. Not on CrazyGames,
     where an invited player goes straight in */
  var ask=!ON&&!savedName();
  $('joinCode').value=code;$('joinName').value='';$('joinNameField').hidden=!ask;
  showScreen('join');
  if(ask)joinStatus('Pick a name if you like, then press CONNECT.');else joinParty(code);
}
