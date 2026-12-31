/* party2p — portal.js
   The game on CrazyGames: the same files, uploaded there. ON is true only there, or with
   ?useLocalSdk=true behind the address on this computer (their own test mode). Everywhere else nothing of
   theirs is loaded.

   Their rules, as far as the game follows them here: no full screen button of our own
   (wiring.js), no text under 11 px (fitScreen in ui.js), invite links made by them
   (invite.js), and a sign when somebody starts and stops playing (loop.js). Not in yet, for
   when they pick the game: ads, player names from their accounts, rooms, an off switch for
   the chat. */
const HOST=location.hostname;
export const ON=/(^|\.)crazygames\.com$/.test(HOST)||
  (/^(localhost|127\.0\.0\.1)$/.test(HOST)&&new URLSearchParams(location.search).get('useLocalSdk')==='true');

let game=null,busy=false;
/* resolves once their code is ready, or could not be loaded; the game never waits for it */
export const ready=!ON?Promise.resolve():new Promise(function(done){
  var s=document.createElement('script');
  s.src='https://sdk.crazygames.com/crazygames-sdk-v3.js';
  s.onerror=done;
  s.onload=function(){
    Promise.resolve().then(function(){return window.CrazyGames.SDK.init();}).then(function(){
      var k=window.CrazyGames.SDK;
      if(k.environment==='crazygames'||k.environment==='local')game=k.game;
    }).catch(function(e){console.warn('CrazyGames SDK',e);}).then(done);
  };
  document.head.appendChild(s);
});

function ask(f){try{return game?f(game):null;}catch(e){console.warn('CrazyGames SDK',e);return null;}}
/* a link to our page on CrazyGames that carries the party code, or '' without their code */
export function portalLink(code){
  var l=ask(function(g){return g.inviteLink({join:code});});
  return typeof l==='string'?l:'';
}
export function invitedTo(){return ask(function(g){return g.getInviteParam('join');});}
/* called every frame, told to them only when it changes */
export function playing(on){
  if(!game||on===busy)return;
  busy=on;ask(function(g){if(on)g.gameplayStart();else g.gameplayStop();});
}
