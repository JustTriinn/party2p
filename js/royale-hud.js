/* party2p — LAST MAN STANDING on-screen display: health, gun, medkits, minimap */
import {PAL} from './constants.js';
import {$,clamp,now,isTouch,setText,setStyle} from './utils.js';
import {G,CAM,players,me,aliveList,isOut} from './state.js';
import {map,zoneAt,HALF,CELL,VN} from './royale-map.js';
import {GUNS,heldGun,scopeView,swapFor,aimZoom,spreadOf,eyeY} from './royale.js';
import {aimFrom} from './view.js';
import {ATTACH,onGun,powerOf} from './attach.js';
import {setBag,drawBag} from './royale-bag.js';
import {camera} from './renderer.js';

var hitT=0,hurtT=0,hurtFrom=null,mapFor=null,back=null,mapT=0,shown=false;
export function flashHit(head){hitT=.18;$('hitMark').classList.toggle('head',!!head);}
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
  pistol:'M19 4h27v6H33l-1 4h-5l-2 8h-8l3-12h-1z',
  shotgun:'M2 10l13-4h47v3H47v4H30v-1h-6l-3 3h-5L4 20H2z',
  rifle:'M2 8h10l3-2h6V3h12v3h13v2h16v2H46v3H35l3 8h-6l-3-8h-4l-3 7h-5l2-7h-5L2 16z',
  sniper:'M2 9l14-2h6V5h-3V1h17v4h-3v2h11v1h18v2H44v2H28l-4 3h-3l-2 5h-5l2-6-12 5H2z'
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
  else if(!out&&p&&p.hid)sub=p.r&&p.r.reveal>0?'You shot from the bush — everyone can see you':'Hidden in the bush — shooting gives you away';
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
      $('aimBtn').classList.toggle('on',!!s);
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
  return {left:left,sub:sub,fists:!!mine&&!held,bad:bad,vig:Math.max(hurtT*.9,bad?.45+.2*Math.sin(now()*6):0,r&&r.hp<30&&!out?.35:0)};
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
  var S=n/176;function X(x){return n/2-x*S;}function Z(q){return n/2-q*S;}
  g.clearRect(0,0,n,n);
  g.fillStyle='#17456a';g.fillRect(0,0,n,n);
  g.drawImage(back,n/2-HALF*S,n/2-HALF*S,HALF*2*S,HALF*2*S);
  /* everything outside the zone is shaded */
  g.fillStyle='rgba(255,47,160,.38)';g.beginPath();g.rect(0,0,n,n);g.moveTo(X(z.x)+Math.max(0,z.r*S),Z(z.z));g.arc(X(z.x),Z(z.z),Math.max(0,z.r*S),0,7,true);g.fill('evenodd');
  g.lineWidth=n/90;g.strokeStyle=PAL.magenta;g.beginPath();g.arc(X(z.x),Z(z.z),Math.max(0,z.r*S),0,7);g.stroke();
  /* where it will be in 20 seconds */
  var f=zoneAt(G.zt+12);g.lineWidth=n/130;g.strokeStyle='#ffffff';g.setLineDash([n/40,n/40]);g.beginPath();g.arc(X(f.x),Z(f.z),Math.max(1,f.r*S),0,7);g.stroke();g.setLineDash([]);
  players.forEach(function(q){
    if(!q.r||!q.alive||q===w)return;
    /* others only once you are out, or while their own shot gives them away */
    if(!out&&!(q.r.reveal>0&&q.hid))return;
    g.fillStyle=out?q.col:PAL.red;g.beginPath();g.arc(X(q.x),Z(q.z),n/42,0,7);g.fill();
  });
  if(!w)return;
  var a=(out?w.yaw:CAM.yaw)*Math.PI/180;
  g.save();g.translate(X(w.x),Z(w.z));g.rotate(-a);
  g.fillStyle='#ffffff';g.strokeStyle='#0b0620';g.lineWidth=n/110;
  g.beginPath();g.moveTo(0,-n/20);g.lineTo(n/30,n/28);g.lineTo(0,n/60);g.lineTo(-n/30,n/28);g.closePath();g.fill();g.stroke();g.restore();
}
