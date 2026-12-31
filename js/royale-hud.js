/* party2p — LAST MAN STANDING on-screen display: health, gun, medkits, minimap */
import {PAL} from './constants.js';
import {$,el,clamp,now,isTouch,setText,setStyle} from './utils.js';
import {G,CAM,players,me,aliveList,partList,isOut,inRound} from './state.js';
import {map,zoneAt,HALF,CELL,VN} from './royale-map.js';
import {GUNS,heldGun,scopeView,swapFor,aimZoom,spreadOf,eyeY} from './royale.js';
import {aimFrom} from './view.js';
import {ATTACH,onGun,powerOf} from './attach.js';
import {setBag,drawBag} from './royale-bag.js';
import {camera} from './renderer.js';
import {mates,bodyCol,viewer,teamScore,matesAlive} from './teams.js';

var hitT=0,hurtT=0,hurtFrom=null,mapFor=null,back=null,mapT=0,shown=false,seenMax=0;
export function flashHit(head){hitT=.18;$('hitMark').classList.toggle('head',!!head);}
/* I put someone out: their name under the crosshair. Quick ones stack, the newest at the bottom */
export function showKill(name,punch){
  var box=$('royKills'),e=el('div','',punch?'KNOCKED OUT ':'KILLED ');
  e.appendChild(el('b','',name));box.appendChild(e);
  while(box.children.length>3)box.firstChild.remove();
  setTimeout(function(){e.remove();},2600);
}
/* someone hit me: redden the edges and point at them */
export function flashHurt(by,dmg){hurtT=clamp(.35+dmg/80,.4,1);hurtFrom=by?[by.x,by.z]:null;}

/* my damage, popping out of whoever I hit. Quick hits on the same one add up in one
   number that jumps and grows; left alone it floats up and fades. */
var pops=[],popN=0,popV=new THREE.Vector3(),POP_T=1.15,POP_JOIN=.75;
export function showDamage(id,n,head,at){
  var o=pops.find(function(q){return q.id===id&&q.age<POP_JOIN;});
  if(!o){
    var box=$('royHits'),i=popN++%8,e=box.children[i];
    if(!e){e=document.createElement('b');box.appendChild(e);}
    o=pops[i]={id:id,e:e,n:0};
  }
  o.n+=n;o.age=0;o.at=at;
  setText(o.e,String(o.n));o.e.classList.toggle('head',!!head);
}
function moveDamage(dt){
  pops.forEach(function(o){
    if(o.age>=POP_T)return;
    o.age+=dt;popV.set(o.at[0],o.at[1],o.at[2]).project(camera);
    var on=o.age<POP_T&&popV.z<1,up=Math.max(0,o.age-.3)/(POP_T-.3);
    setStyle(o.e,'opacity',on?Math.min(1,(POP_T-o.age)/.4).toFixed(2):'0');
    if(!on)return;
    var size=(1+Math.min(o.n,160)/320)*(1+.7*Math.max(0,1-o.age/.16));
    setStyle(o.e,'transform','translate('+Math.round((popV.x+1)/2*innerWidth+30+up*14)+'px,'+Math.round((1-popV.y)/2*innerHeight-30-up*60)+'px) translate(-50%,-50%) scale('+size.toFixed(2)+')');
  });
}
function sizeCross(size,ring){
  var c=$('crosshair'),i=c.firstElementChild;
  setStyle(c,'width',size);setStyle(c,'height',size);setStyle(i,'width',ring);setStyle(i,'height',ring);
}
/* the hotbar: side views of the guns, 64 x 24, muzzle to the right */
export var ICON={
  pistol:'M15.4,2 39.9,2 39.9,6.8 15.4,6.8zM38.1,6.8 38.1,9.7 16.1,10.4 11.9,6.8zM15.7,9.6 21.6,9.6 18.1,22.4 11.2,21zM36.8,1 38.5,1 38.5,2.7 36.8,2.7zM16.1,0.8 18.1,0.8 18.1,2.7 16.1,2.7zM19.5,13.9 29.9,13.9 29.9,15.1 19.5,15.1zM28.1,10.3 29.9,10.3 29.9,14.4 28.1,14.4zM14,6.1 12.6,3 13.6,2 16.1,3.7 16.1,6.1z',
  shotgun:'M16.6,12.8 16.6,8.8 17.9,7 34.2,7 34.2,12.3 31.1,13zM34.2,7.5 61,7.5 61,9.7 34.2,9.7zM34.2,10.1 56.2,10.1 56.2,12 34.2,12zM35.5,13 35.5,9.7 46.5,9.7 46.5,13zM52.2,7.3 54,7.3 54,12.3 52.2,12.3zM59.3,6.6 60.4,6.6 60.4,7.9 59.3,7.9zM18.8,12.8 17.5,15.4 15,15.8 13.5,14.7 5.1,16.7 2.5,16.7 2.9,10.1 16.6,9.5 17,12.8zM20.1,14.6 26,14.6 26,15.4 20.1,15.4zM25.3,12.3 26,12.3 26,15 25.3,15z',
  rifle:'M15,5.1 34.8,5.1 34.8,11.4 15,11.4zM34.8,6.5 60.4,6.5 60.4,8.4 34.8,8.4zM36.1,10.7 36.1,4.2 48.4,4.2 48.4,10 42.2,11zM48.4,4.4 51.6,4.4 51.6,5.8 48.4,5.8zM54.9,7.5 55.4,2.3 57,2.3 57.5,7.5zM31.4,10.9 31.7,13.6 32.4,16.2 33.5,18.6 35,20.9 31,23.9 29.2,21 27.8,17.8 26.9,14.5 26.5,11zM18.3,11.2 21.6,11.2 19.7,18.3 16.4,17.8zM12.6,11.5 4.6,15.2 2.8,15.2 2.8,8.4 15.4,7.2 15.4,11.2z',
  sniper:'M2.6,14.9 2.6,8.7 6.3,8.7 7,7.2 12.5,7.2 13.2,8.7 39.5,9.2 40.2,11.2 32.9,12.3 26,12.3 26,14.9 21.6,14.5 21.6,12.4 17.2,12.7 16.1,17.1 13.6,16.7 13.6,14.6zM14.7,7.4 58.5,7.4 58.5,9.2 14.7,9.2zM57.7,7 62.1,7 62.1,9.6 57.7,9.6zM40.2,10.1 51.5,10.1 51.5,11 40.2,11zM14.3,3.9 31.8,3.9 31.8,5.8 14.3,5.8zM27.4,3.4 31.8,3.4 31.8,6.2 27.4,6.2zM14.3,3.6 17.6,3.6 17.6,6.1 14.3,6.1zM19.8,5.4 21.2,5.4 21.2,7.6 19.8,7.6zM24.9,5.4 26.3,5.4 26.3,7.6 24.9,7.6zM22,3 24.1,3 24.1,4.3 22,4.3z',
  battle:'M2 7h8v2h6V6h3V4h3v2h22V4h2v2h2v3h8V8h6v4h-6v-1h-8v2H33v2l2 8h-7l-2-8h-3l-3 7h-5l2-7h-3l-2-2h-3l-4 5H2z',
  smg:'M47.3,5.6 47.3,2.8 46.5,1.5 22.7,1.5 22,2.7 22,6.1zM36.3,9.6 37.7,13.5 42.6,14.1 43.4,10.7 47.2,10.3 48.2,9.6 48.2,6 46.7,5.1 36.2,5.6zM22.4,8.1 37.9,8.6 37.9,5.6 22.4,5.6zM22.3,14.9 26,15.5 28.3,7.7 23.9,7.7zM39.7,24.1 43.6,23.5 41.9,13.5 38.2,13zM47.7,8.7 55.8,8.7 55.8,6.7 47.7,6.7zM26.6,11.8 37.9,13.1 37.9,12 26.6,10.8zM22.2,2.7 8.5,2.7 8.5,12.5 9.9,12.5 12.9,8.6 22.2,6.2zM23.7,1.7 25.6,1.7 25.6,0.2 23.7,0.2zM44.5,1.7 45.7,1.7 45.7,0.2 44.5,0.2zM20.7,5 12.5,7.3 10.4,9.1 10.4,4.1 20.7,3.9z'
};
function hotbar(k){
  var box=$('royKit').children;
  for(var i=0;i<2;i++){
    var e=box[i],s=k.slots[i],sel=i===k.cur,g=s?s.g:'',c=e.children;
    if(e.gun!==g){e.gun=g;c[1].firstChild.setAttribute('d',ICON[g]||'');e.classList.toggle('none',!g);}
    e.classList.toggle('sel',sel);
    setText(c[2],s?GUNS[g].name:sel?'FISTS':'EMPTY');
    setText(c[3],s?sel&&k.relT>0?'reload':s.m+' / '+s.s:'');
    setStyle(c[1],'color',powerOf(s)?powerOf(s).col:'');   /* the gun in the colour of its powerup */
    setText(c[4],onGun(s,'scope')?ATTACH[onGun(s,'scope')].tag:'');
    c[3].classList.toggle('low',!!s&&s.m+s.s===0);
  }
  setText(box[2].lastChild,String(k.kits));
  box[2].classList.toggle('none',!k.kits);
}
/* my own shot gave me away in a bush: a red sign for as long as it lasts, its bar runs
   out when I am hidden again. t = seconds left, 0 = not revealed */
function showSeen(t){
  var e=$('royShown');
  if(t>seenMax||t<=0)seenMax=t;
  e.classList.toggle('on',t>0);
  if(t>0)setStyle(e.lastElementChild,'transform','scaleX('+(t/seenMax).toFixed(3)+')');
}
/* called every frame by updateHUD; returns what the shared parts of the HUD show */
export function royaleHud(dt){
  var on=G.mode==='royale';
  drawBag();
  if(on!==shown){shown=on;setBag(false,false);$('ui').classList.toggle('royale',on);if(!on)sizeCross('','');}
  if(!on)return null;
  var p=me(),out=isOut(),w=out?players.get(G.camTarget):p,r=w&&w.r,z=zoneAt(G.zt),left=aliveList().length;
  $('roy').classList.toggle('on',!!r);
  moveDamage(dt);
  $('royDmg').classList.toggle('on',!!(p&&p.r));
  if(p&&p.r)setText($('royDmg').lastChild,String(p.r.dealt));
  hitT-=dt;hurtT=Math.max(0,hurtT-dt*1.6);
  setStyle($('hitMark'),'opacity',hitT>0?1:0);
  var sub='The zone is closing in',far=w?Math.hypot(w.x-z.x,w.z-z.z)-z.r:0,bad=far>0&&G.phase==='play';
  if(G.zt<6)sub='The zone starts closing soon';
  if(bad)sub='OUTSIDE THE ZONE — follow the arrow back in';
  else if(!out&&p&&p.hid)sub=p.r&&p.r.reveal>0?'You shot from the bush — wait to be hidden again':'Hidden in the bush — shooting gives you away';
  showSeen(!out&&p&&p.hid&&p.r&&inRound()?p.r.reveal:0);
  if(r){
    setStyle($('royHp').firstChild,'transform','scaleX('+clamp(r.hp/100,0,1).toFixed(3)+')');
    setStyle($('royHp').firstChild,'background',r.hp>55?PAL.acid:r.hp>25?PAL.amber:PAL.red);
    setText($('royHpN'),String(Math.max(0,Math.ceil(r.hp))));
  }
  var mine=!out&&p&&p.r;
  $('royKit').classList.toggle('on',!!mine);
  var swap=mine?swapFor(p):null;
  if(mine){
    var k=p.r,s=heldGun(p),o=k.slots[1-k.cur];
    hotbar(k);
    var bar=k.healT>0?1-k.healT/2:k.relT>0&&s?1-k.relT/GUNS[s.g].rel:0;
    setStyle($('royBusy'),'opacity',bar?1:0);setStyle($('royBusy').firstChild,'transform','scaleX('+bar.toFixed(3)+')');
    var T=isTouch();
    setText($('royTip'),k.healT>0?'Healing…':swap?(T?'TAKE: ':'E — swap for ')+GUNS[swap.t].name:k.kits&&k.hp<60?(T?'HEAL to use a medkit':'F — use a medkit'):'');
    if(T){
      $('duckBtn').classList.add('on');$('duckBtn').classList.toggle('held',p.cr>0);
      $('healBtn').classList.toggle('on',k.kits>0&&k.hp<100);
      $('gunBtn').classList.toggle('on',!!o||!!swap);
      setText($('gunBtn'),swap?'TAKE':'SWAP');
      $('aimBtn').classList.toggle('on',!!s);$('stockBtn').classList.toggle('on',!!s);
      $('bagBtn').classList.toggle('on',Object.keys(k.sc).length>0);
    }
  }else setText($('royTip'),'');
  var sv=mine?scopeView():'',scoped=!!sv,held=mine&&heldGun(p);
  $('scope').classList.toggle('on',scoped);
  if(scoped&&$('scope').dataset.x!==sv){
    $('scope').dataset.x=$('crosshair').dataset.x=sv;setText($('scope').firstChild,sv==='own'?'4x':ATTACH[sv].tag);
  }
  /* the red dot sits in its frame on the gun, or alone in third person */
  $('crosshair').classList.toggle('dot',!!held&&onGun(held,'scope')==='dot'&&aimZoom()>0);
  $('crosshair').classList.toggle('scoped',scoped);
  /* third person: something between your bean and what you aim at would catch the shot */
  $('crosshair').classList.toggle('blocked',!!mine&&CAM.third&&!aimFrom(p,p.x,eyeY(p),p.z,CAM.yaw,CAM.pitch).clear);
  $('ui').classList.toggle('scoping',scoped);
  /* the crosshair (in the scope, its ring) is as wide as the shots can go */
  var px=mine?Math.tan(spreadOf(p,aimZoom()>0)*Math.PI/180)/Math.tan(camera.fov*Math.PI/360)*innerHeight:0;
  if(scoped)sizeCross('',Math.round(Math.max(6,px))+'px');else sizeCross(Math.round(px+18)+'px','');
  /* where the shot came from, or the way back into the zone */
  var to=hurtT>0&&hurtFrom?hurtFrom:bad&&!out?[z.x,z.z]:null,ar=$('royArrow');
  setStyle(ar,'opacity',to&&w?(hurtT>0&&hurtFrom?hurtT:1):0);
  if(to&&w){
    var a=CAM.yaw-Math.atan2(to[0]-w.x,to[1]-w.z)*180/Math.PI;
    setStyle(ar,'transform','rotate('+Math.round(a)+'deg)');setStyle(ar,'color',hurtT>0&&hurtFrom?PAL.red:PAL.acid);
  }
  mapT-=dt;if(mapT<=0){mapT=.08;drawMap(w,z,out);}
  if(out&&matesAlive().length)sub='Your team is still in it — watching';
  return {left:teamScore()||left+' / '+partList().length+' LEFT',sub:sub,fists:!!mine&&!held,bad:bad,vig:Math.max(hurtT*.9,bad?.45+.2*Math.sin(now()*6):0,r&&r.hp<30&&!out?.35:0)};
}
/* +z is up and so +x is to the left, matching what you see when you face +z */
function paintBack(){
  mapFor=map;back=back||document.createElement('canvas');back.width=back.height=VN;
  var g=back.getContext('2d'),im=g.createImageData(VN,VN),d=im.data;
  for(var j=0;j<VN;j++)for(var i=0;i<VN;i++){
    var h=map.H[j*VN+i],k=((VN-1-j)*VN+VN-1-i)*4,c=h<-1.2?null:h<.4?[214,190,140]:[74+h*9,124+h*8,70+h*4];
    if(c){d[k]=c[0];d[k+1]=c[1];d[k+2]=c[2];d[k+3]=255;}
  }
  g.putImageData(im,0,0);
  function X(x){return (HALF-x)/CELL;}function Z(z){return (HALF-z)/CELL;}
  g.fillStyle='#2f5f33';map.bushes.forEach(function(b){g.beginPath();g.arc(X(b.x),Z(b.z),1.4,0,7);g.fill();});
  g.fillStyle='#f3e4cb';map.houses.forEach(function(h){g.fillRect(X(h.x)-h.w/2/CELL,Z(h.z)-h.d/2/CELL,h.w/CELL,h.d/CELL);});
}
function drawMap(w,z,out){
  var cv=$('royMap'),n=cv.width,g=cv.getContext('2d');if(!map)return;
  if(mapFor!==map)paintBack();
  var S=n/(HALF*2-16);function X(x){return n/2-x*S;}function Z(q){return n/2-q*S;}
  g.clearRect(0,0,n,n);
  g.fillStyle='#17456a';g.fillRect(0,0,n,n);
  g.drawImage(back,n/2-HALF*S,n/2-HALF*S,HALF*2*S,HALF*2*S);
  /* everything outside the zone is shaded */
  g.fillStyle='rgba(255,47,160,.38)';g.beginPath();g.rect(0,0,n,n);g.moveTo(X(z.x)+Math.max(0,z.r*S),Z(z.z));g.arc(X(z.x),Z(z.z),Math.max(0,z.r*S),0,7,true);g.fill('evenodd');
  g.lineWidth=n/90;g.strokeStyle=PAL.magenta;g.beginPath();g.arc(X(z.x),Z(z.z),Math.max(0,z.r*S),0,7);g.stroke();
  /* where it will be in 20 seconds */
  var f=zoneAt(G.zt+12);g.lineWidth=n/130;g.strokeStyle='#ffffff';g.setLineDash([n/40,n/40]);g.beginPath();g.arc(X(f.x),Z(f.z),Math.max(1,f.r*S),0,7);g.stroke();g.setLineDash([]);
  var eye=viewer();
  players.forEach(function(q){
    if(!q.r||!q.alive||q===w)return;
    var pal=mates(q,me());
    /* teammates always, others only once you are out, or while their own shot gives them away */
    if(eye&&!pal&&!(q.r.reveal>0&&q.hid))return;
    g.fillStyle=eye&&!pal?PAL.red:bodyCol(q);g.beginPath();g.arc(X(q.x),Z(q.z),n/(pal?32:42),0,7);g.fill();
    if(pal){g.lineWidth=n/110;g.strokeStyle='#ffffff';g.stroke();}
  });
  if(!w)return;
  var a=(out?w.yaw:CAM.yaw)*Math.PI/180;
  g.save();g.translate(X(w.x),Z(w.z));g.rotate(-a);
  g.fillStyle='#ffffff';g.strokeStyle='#0b0620';g.lineWidth=n/110;
  g.beginPath();g.moveTo(0,-n/20);g.lineTo(n/30,n/28);g.lineTo(0,n/60);g.lineTo(-n/30,n/28);g.closePath();g.fill();g.stroke();g.restore();
}
