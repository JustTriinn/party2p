/* party2p — the case: pay coins, get something random. The CASE page of the shop (shop.js).
   There is one kind of case (Josh, 2026-12-31). What is in it, and how often, is LOOT below:
   the page shows those chances, the draw uses them, and so does everything that rolls past,
   so nothing on the way looks better than it really is.
   The numbers must keep two promises (they are Claude's, check both after a change):
   - what comes out is worth less than PRICE on average, or players could make coins with it.
     Now 460 of 500 when all clothes are new, and 288 when you own them all.
   - clothes from the case cost about as much as in the shop, so the shop keeps its use.
   Clothes you can only win (prize:true) never belong in here. Coins cannot be bought with real
   money; if that ever changes, a case like this falls under the rules for loot boxes. */
import {S,G} from './state.js';
import {$,el,rnd,clamp} from './utils.js';
import {scene} from './renderer.js';
import {ITEMS,clothMat,solid,join,SHAPES} from './wear.js';
import {coins,owned,openCase,showLoot} from './coins.js';
import {picture,model,wearItem} from './shop.js';
import {toast,fitScreen} from './ui.js';
import {burst} from './confetti.js';
import {A} from './audio.js';

export const PRICE=500;
/* chance in percent, together 100 */
export const LOOT=[
  {coins:100,chance:40},{coins:200,chance:25},{coins:400,chance:12},{coins:1000,chance:7},
  {id:'boots',chance:3},{id:'hightops',chance:3},{id:'jeans',chance:3},{id:'shorts',chance:3},
  {id:'sailor',chance:1},{id:'island',chance:1},{id:'captain',chance:1},{id:'propeller',chance:1}
];
function draw(){
  var r=Math.random()*100;
  for(var i=0;i<LOOT.length;i++){r-=LOOT[i].chance;if(r<0)return LOOT[i];}
  return LOOT[0];
}
function name(l){return l.id?ITEMS[l.id].name:l.coins.toLocaleString('en-US')+' coins';}
function icon(l){
  if(!l.id)return el('i','coin');
  var im=el('img');im.src=picture(l.id);im.alt='';return im;
}

/* ---- the page ---- */
var STOP=38,TAIL=8,LONG=5.2,SHORT=.5,calm=matchMedia('(prefers-reduced-motion:reduce)');
var run=null;   /* the opening that is going on: loot, twice (owned already), t, at (where it stops), last */
var strip=null,rows=[];
function build(){
  strip=el('div','strip');$('caseReel').append(strip,el('i','mark'));fill();
  LOOT.forEach(function(l){
    var r=el('div','row'),n=el('span','nm',l.id?name(l):l.coins.toLocaleString('en-US'));
    if(!l.id)n.appendChild(el('span','unit',' coins'));
    r.append(icon(l),n,el('b',null,l.chance+'%'));r.title=name(l);if(l.id)r.classList.add('wear');
    rows.push(r);$('caseList').appendChild(r);
  });
}
function fill(win){
  strip.textContent='';
  for(var i=0;i<=STOP+TAIL;i++){
    var l=win&&i===STOP?win:draw(),t=el('div','tile');
    t.append(icon(l),el('span',null,l.id?name(l):l.coins.toLocaleString('en-US')));strip.appendChild(t);
  }
  slide(2.5);
}
/* at: which tile stands under the mark, 2.5 = the middle of the third */
function slide(at){
  var w=strip.firstChild.offsetWidth;
  strip.style.transform='translateX('+($('caseReel').clientWidth/2-at*w).toFixed(1)+'px)';
}
function say(text,col){var s=$('caseSay');s.textContent=text;s.style.color=col||'';}
export function caseShow(){
  if(!strip)build();
  if(!run){fill();say('Every case has something in it. Own it already? You get your '+PRICE+' coins back.');}
  chest();lid=0;loot(null);marks();
}
function marks(){
  var have=owned();
  LOOT.forEach(function(l,i){rows[i].classList.toggle('have',!!l.id&&have.indexOf(l.id)>=0);});
}
/* what the big button says; shop.js asks after every change */
export function caseButton(b){
  var short=PRICE-coins();
  if(run){b.disabled=run.t<.6;b.textContent='SKIP';return;}
  b.disabled=short>0;
  b.textContent=short>0?short.toLocaleString('en-US')+' MORE COIN'+(short===1?'':'S')+' NEEDED':'OPEN FOR '+PRICE;
  if(short<=0)b.prepend(el('i','coin'));
}
export function casePress(){
  if(run){if(run.t>=.6)run.t=run.len;return;}
  var l=draw(),twice=!!l.id&&owned().indexOf(l.id)>=0;
  /* paid and received in one go, before anything moves: closing the page loses nothing */
  if(!openCase(PRICE,l.id?twice?PRICE:0:l.coins,l.id))return caseButton($('btnShopBuy'));
  loot(null);lid=0;fill(l);
  run={loot:l,twice:twice,t:0,len:calm.matches?SHORT:LONG,at:STOP+rnd(.12,.88),last:2};
  say('Opening…');$('caseWear').hidden=true;caseButton($('btnShopBuy'));A.sfx('reload');
}
function text(r){return r.twice?'You own '+name(r.loot)+' already: '+PRICE+' coins back.':r.loot.id?'New: '+name(r.loot)+'!':name(r.loot)+'!';}
function done(){
  var r=run,l=r.loot;run=null;
  slide(r.at);strip.children[STOP].classList.add('hit');
  say(text(r),'var(--amber)');showLoot();
  var fresh=l.id&&!r.twice,big=fresh||l.coins>=1000;
  $('caseWear').hidden=!fresh;
  $('caseWear').onclick=function(){wearItem(l.id);$('caseWear').hidden=true;say('You are wearing it.');};
  A.sfx(big?'win':'finish');loot(l);lift=0;burst(0,1.2,0,big?60:18,big?null:0xffb93b,big?4:2.4,big?6:4.5);
  marks();caseButton($('btnShopBuy'));fitScreen();
}
/* another page, another screen, or a round that starts */
export function caseLeft(){
  if(run){var r=run;run=null;showLoot();toast('From your case: '+text(r));}
  if(box){scene.remove(box);loot(null);}
  $('caseWear').hidden=true;
}
export function caseTick(dt,yaw){
  if(!box||!box.parent)return;
  var f=38*Math.PI/180;   /* the camera's side, FRONT in shop.js: a step back, so all of it is in view */
  box.position.set(-Math.sin(f)*.6,0,-Math.cos(f)*.6);box.rotation.y=yaw*Math.PI/180;
  var shake=0;
  if(run){
    var was=run.t;run.t+=dt;
    var k=clamp(run.t/run.len,0,1),at=2.5+(run.at-2.5)*(1-Math.pow(1-k,3.6));
    slide(at);shake=.25+.75*k;
    if(Math.floor(at)!==run.last){run.last=Math.floor(at);A.tone(760,.03,'square',0,0,.14);}
    if(was<.6&&run.t>=.6)caseButton($('btnShopBuy'));
    if(k>=1)done();
  }
  var open=prize?1:0;lid+=(open-lid)*Math.min(1,dt*9);top.rotation.x=-lid*1.9;glow.visible=lid>.05;
  clock+=dt;
  body.rotation.z=shake*Math.sin(clock*31)*.028;body.position.y=shake*Math.abs(Math.sin(clock*17))*.05;
  if(prize){lift=Math.min(1,lift+dt*1.6);prize.position.y=.45+(1-Math.pow(1-lift,3))*1.15+Math.sin(clock*2)*.03;
    prize.scale.setScalar(.35+.65*lift);prize.rotation.y=Math.sin(clock*.9)*.7;}
}

/* ---- the case itself, where your bean stands on the other pages ---- */
var box=null,body=null,top=null,glow=null,prize=null,lid=0,lift=0,clock=0;
function chest(){
  if(!box){
    var B=new THREE.BoxGeometry(1,1,1),SKIN='#5a3fc0',DARK='#3b2a86',TRIM='#ffb93b',IN='#1c1830',W=1.55,D=1.05,H=.72;
    var mesh=function(parts){var m=new THREE.Mesh(join(parts),clothMat());m.castShadow=true;return m;};
    var b=function(c,x,y,z,w,h,d){return solid(B,c,x,y,z,w,h,d);};
    var low=[b(DARK,0,.05,0,W,.1,D),b(IN,0,.12,0,W-.1,.04,D-.1)],up=[];
    [-1,1].forEach(function(s){
      low.push(b(SKIN,0,H/2,s*(D/2-.04),W,H,.08),b(SKIN,s*(W/2-.04),H/2,0,.08,H,D),
        b(TRIM,0,H-.04,s*(D/2+.005),W+.03,.08,.03),b(TRIM,s*(W/2+.005),H-.04,0,.03,.08,D+.03),
        b(TRIM,s*.48,H/2,D/2+.01,.13,H,.04));
      /* measured from the hinge, at the top of the back */
      up.push(b(TRIM,s*.48,.15,D/2,.13,.32,D+.05));
      [-1,1].forEach(function(z){low.push(b(TRIM,s*(W/2-.05),.07,z*(D/2-.05),.16,.14,.16));});
    });
    up.push(b(SKIN,0,.14,D/2,W,.28,D),b(DARK,0,.29,D/2,W-.16,.05,D-.16),
      solid(SHAPES.ROD,TRIM,0,.02,D+.03,.15,.07,.15,Math.PI/2,0,0),solid(SHAPES.ROD,IN,0,.02,D+.07,.045,.04,.045,Math.PI/2,0,0));
    box=new THREE.Group();body=new THREE.Group();top=new THREE.Group();
    top.position.set(0,H,-D/2);top.add(mesh(up));
    glow=new THREE.Mesh(new THREE.PlaneGeometry(W-.18,D-.18),new THREE.MeshBasicMaterial({color:0xe8a23a}));
    glow.rotation.x=-Math.PI/2;glow.position.y=H-.16;
    body.add(mesh(low),top,glow);box.add(body);box.scale.setScalar(.85);
  }
  scene.add(box);
}
/* what floats out of it, or nothing */
var pile={};
function loot(l){
  if(prize)box.remove(prize);
  prize=null;if(!l)return;
  var g=l.id?model(l.id):new THREE.Group();
  if(!l.id){
    var n=l.coins>=1000?7:l.coins>=400?4:l.coins>=200?2:1;
    if(!pile[n]){
      var p=[];
      for(var i=0;i<n;i++){
        var a=i*2.4,r=n>1?.13+.045*i:0,x=Math.cos(a)*r,y=Math.sin(a)*r,z=i*.05;
        p.push(solid(SHAPES.ROD,'#c97f00',x,y,z,.2,.05,.2,Math.PI/2,0,0),solid(SHAPES.ROD,'#ffc94d',x,y,z,.15,.062,.15,Math.PI/2,0,0));
      }
      pile[n]=join(p);
    }
    g.add(new THREE.Mesh(pile[n],clothMat()));
  }
  /* centred, and everything about as large */
  g.updateMatrixWorld(true);
  var b=new THREE.Box3().setFromObject(g),c=b.getCenter(new THREE.Vector3()),s=b.getSize(new THREE.Vector3());
  var k=l.id?.95/Math.max(s.x,s.y,s.z):1.15;
  g.scale.setScalar(k);g.position.copy(c.multiplyScalar(-k));
  prize=new THREE.Group();prize.add(g);box.add(prize);
}
