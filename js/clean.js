/* party2p — clean.js
   cleanName does the same for player names, wherever a name comes in: mkPlayer, net.js, lobby.js.
   The bad word filter of the chat: every player's own game stars the words out just before
   the line is shown (chatLine in ui.js), so it works whoever sent it and whatever version
   they have. Mild words (damn, crap, fan, jävla) stay.

   ANY is matched anywhere in a word, so only put a word there that no ordinary word contains.
   WHOLE must be the whole word, with or without -s or -es. Left out on purpose, as they are
   ordinary Swedish words: slut (end), sex (six), fan, hor. */
const ANY=('fuck fuk shit bitch nigger nigga faggot asshole arsehole dumbass jackass porn dildo hitler blowjob handjob jerkoff '+
  'knulla horunge rövhål hurensohn arschloch wichser fotze scheiss encule kurwa cyka blyat '+
  'пизд хуй хуе бляд блят ебат ебан').split(' ');
const WHOLE=('ass cunt cock dick cum jizz pussy pussie penis vagina tits titties boob anal rape raped rapist raping whore slutty fag '+
  'retard retarded kike chink spic gook paki tranny wank wanker twat nazi kys fck fuq stfu wtf milf hentai '+
  'fitta fittan fittor kuk kuken kukar hora horan horor neger negrer bög bögar bögjävel slyna '+
  'puta puto putain pute salope connard mierda coño pendejo cabron fica cazzo сука бля').split(' ');

/* a letter held down (fuuuck) is still that letter */
function held(w){return w.split('').map(function(c){return c+'+';}).join('');}
const BAD=new RegExp('(?:'+ANY.map(held).join('|')+')|^(?:'+WHOLE.map(held).join('|')+')(?:e?s)?$');
const LOOKS={'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','8':'b','@':'a','$':'s','!':'i','|':'i','€':'e'};

/* lower case, without accents, except the letters that are their own in Swedish and Spanish */
function plain(s){return s.toLowerCase().normalize('NFC').replace(/[^\u0000-\u007fåäöñ\u0400-\u04ff]/g,function(c){return c.normalize('NFKD').replace(/[\u0300-\u036f]/g,'');});}
function letters(s){return s.replace(/[^\p{L}]/gu,'');}
function isBad(word){
  var w=plain(word);if(!/\p{L}/u.test(w))return false;   /* a number is only a number */
  var said=w.replace(/[!|.,?]+$/,'');
  return BAD.test(letters(w))||BAD.test(letters(said.replace(/[0134578@$!|€]/g,function(c){return LOOKS[c];})));
}
function stars(s){return s.replace(/\S/g,'*');}
/* a name is often written as one word: BigWord69 is looked at piece by piece too */
export function cleanName(name){
  return clean(name).replace(/[A-ZÅÄÖ]?[a-zåäö]+|[A-ZÅÄÖ]+/g,function(p){return isBad(p)?stars(p):p;});
}
export function clean(text){
  return String(text)
    .replace(/kill\s+(?:yourself|urself|ur\s*self)/gi,stars)
    .replace(/(^|\s)(\S(?:\s+\S){2,})(?=\s|$)/g,function(all,gap,run){return isBad(run.replace(/\s+/g,''))?gap+stars(run):all;})   /* f u c k */
    .replace(/\S+/g,function(w){
      if(isBad(w)&&!/[-/_]/.test(w))return stars(w);
      /* only the bad half of one-two; the whole of f-u-c-k */
      var parts=w.split(/([-/_]+)/),hit=false,out=parts.map(function(p){if(!isBad(p))return p;hit=true;return stars(p);}).join('');
      return hit?out:isBad(w)?stars(w):w;
    });
}
