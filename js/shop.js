/* party2p — the shop: spend coins on clothes, try them on, wear what you own.
   Opens from the main menu and the lobby. Your bean stands beside the list, and can be
   turned by dragging. What there is to buy: wear.js. The wallet: coins.js. */
import {G,S,CAM,me,mkPlayer,setPos} from './state.js';
import {$,el} from './utils.js';
import {canvas,camera,renderer} from './renderer.js';
import {buildAvatar,destroyAvatar,avatarUpdate,lobbyAvatars,redress,SHOP_ID} from './avatars.js';
import {ITEMS,goodWear,pieces,clothMat,WRIST} from './wear.js';
import {PRIZES,CROWD,LONG,progress} from './prizes.js';
import {coins,buy,owned,worn,wearNow,showCoins} from './coins.js';
import {NET,netSend,broadcastRoster} from './net.js';
import {UI,showScreen,fitScreen} from './ui.js';
import {burst} from './confetti.js';
import {A} from './audio.js';
import {caseShow,caseLeft,caseTick,caseButton,casePress} from './case.js';

var SLOT_NAMES={hat:'HATS',shirt:'SHIRTS',pants:'PANTS',shoes:'SHOES',watch:'WATCHES'},FRONT=38; /* the bean faces the sun, more or less */
var bean=null,trying=null,yaw=FRONT+10,drag=null,tiles={},pics={},onCase=false;   /* onCase: the CASE page, with the case where the bean stands */

/* only what this browser owns can be worn */
export function myWear(){var o=owned();return goodWear(worn().split(' ').filter(function(k){return o.indexOf(k)>=0;}).join(' '));}
S.wear=myWear();

export function canShop(){return G.phase==='menu'||G.phase==='lobby';}
export function openShop(){
  if(!canShop()||G.screen==='shop')return;
  if(!$('shopGrid').firstChild)buildTiles();
  UI.shopBack=G.phase==='lobby'?'lobby':'menu';trying=null;yaw=FRONT+10;
  showScreen('shop');stand();refresh();
}
export function closeShop(){showScreen(UI.shopBack);}
/* called for every change of screen: a round may start while you are in here */
export function shopLeft(){if(onCase)caseLeft();if(bean){destroyAvatar(bean);bean=null;}drag=null;}

function buildTiles(){
  var slots=Object.keys(SLOT_NAMES),sold=Object.keys(ITEMS).filter(function(k){return !ITEMS[k].prize;});
  slots.forEach(function(s){$('shopGrid').appendChild(el('h3',null,SLOT_NAMES[s]));});
  /* by row, so each kind has its own column */
  [0,1].forEach(function(n){slots.forEach(function(s){
    var id=sold.filter(function(k){return ITEMS[k].slot===s;})[n],b=el('button','shopitem'),im=el('img');
    im.src=picture(id);im.alt='';b.appendChild(im);
    b.appendChild(el('span','nm',ITEMS[id].name));b.appendChild(el('span','st'));
    b.onclick=function(){A.init();A.resume();pick(id);};
    tiles[id]=b;$('shopGrid').appendChild(b);
  });});
  PRIZES.forEach(function(z){
    var b=el('button','shopitem prize'),im=el('img'),t=el('span','txt');
    im.src=picture(z.id);im.alt='';
    t.append(el('span','nm',ITEMS[z.id].name),el('span','how',z.how),el('span','st'));b.append(im,t);
    b.onclick=function(){A.init();A.resume();pick(z.id);};
    tiles[z.id]=b;$('prizeGrid').appendChild(b);
  });
  $('prizeNote').textContent='Wins count on Classic and Chaos with '+CROWD+' or more playing, bots too. A match needs '+LONG+' rounds or more. Flawless: 1st place in every round.';
  Array.from($('shopTabs').children).forEach(function(b){b.onclick=function(){A.init();A.resume();A.sfx('click');trying=null;page(b.dataset.page);stand();refresh();};});
  page('shopGrid');
  $('btnShopBuy').onclick=function(){A.init();A.resume();if(onCase)casePress();else if(trying)purchase(trying);};
}
/* the shop itself, or the prizes */
function page(id){
  Array.from($('shopTabs').children).forEach(function(b){var on=b.dataset.page===id;b.classList.toggle('on',on);$(b.dataset.page).hidden=!on;});
  $('prizeNote').hidden=id!=='prizeGrid';
  if(onCase&&id!=='casePane')caseLeft();
  onCase=id==='casePane';
}
/* who stands beside the list */
function stand(){
  if(!onCase){dressBean();return;}
  if(bean){destroyAvatar(bean);bean=null;}
  caseShow();
}
/* swap one item into an outfit, or take it off */
function swap(wear,id,on){
  var rest=wear.split(' ').filter(function(k){return k&&ITEMS[k].slot!==ITEMS[id].slot;});
  return goodWear(rest.concat(on?id:[]).join(' '));
}
function pick(id){
  if(ITEMS[id].slot==='watch')yaw=FRONT-45;   /* turn its wrist this way */
  if(owned().indexOf(id)>=0){
    A.sfx('switch');trying=null;setWear(swap(S.wear,id,S.wear.split(' ').indexOf(id)<0));
  }else{A.sfx('click');trying=trying===id?null:id;}
  dressBean();refresh();
}
function purchase(id){
  if(ITEMS[id].prize||!buy(id,ITEMS[id].price)){refresh();return;}
  trying=null;setWear(swap(S.wear,id,true));A.sfx('win');showCoins();dressBean();refresh();
  if(bean)burst(0,2.2,0,40,null,4,6);
}
function setWear(w){
  S.wear=w;wearNow(w);
  var p=me();if(!p||(G.phase!=='lobby'&&G.phase!=='podium'))return;
  p.wear=w;redress(p);
  if(NET.role==='host'){broadcastRoster();if(G.phase==='lobby')lobbyAvatars();}
  else if(NET.role==='guest')netSend(NET.hostConn,{t:'ev',k:'setwear',w:w});
}
/* put on something you own, from outside the shop */
export function wearItem(id){A.sfx('switch');setWear(swap(S.wear,id,true));}
function dressBean(){
  if(!bean){bean=mkPlayer(SHOP_ID,'',S.col,true);setPos(bean,0,0,0);bean.yaw=bean.ryaw=yaw;}
  bean.wear=trying?swap(S.wear,trying,true):S.wear;
  buildAvatar(bean);bean.tagSprite.visible=false;
}
function refresh(){
  var have=owned(),on=S.wear.split(' '),n=coins();
  Object.keys(tiles).forEach(function(id){
    var b=tiles[id],st=b.querySelector('.st'),mine=have.indexOf(id)>=0,w=on.indexOf(id)>=0;
    b.classList.toggle('on',mine&&w);b.classList.toggle('try',trying===id);
    b.setAttribute('aria-pressed',mine?w:trying===id);
    if(ITEMS[id].prize&&!mine){
      var z=PRIZES.find(function(q){return q.id===id;});
      st.className='st far';st.textContent=z.need>1?progress(z)+' / '+z.need:'';return;
    }
    st.className='st'+(mine?w?' worn':' mine':n<ITEMS[id].price?' far':'');
    st.textContent=mine?(w?'WEARING':'OWNED'):ITEMS[id].price.toLocaleString('en-US');
    if(!mine)st.prepend(el('i','coin'));
  });
  if(onCase){caseButton($('btnShopBuy'));fitScreen();return;}
  var b=$('btnShopBuy'),it=trying&&ITEMS[trying],short=it?it.price-n:0;
  if(it&&it.prize){b.disabled=true;b.textContent='A PRIZE, NOT FOR SALE';fitScreen();return;}
  b.disabled=!it||short>0;
  b.textContent=!it?'TAP TO TRY ON':short>0?short.toLocaleString('en-US')+' MORE COIN'+(short===1?'':'S')+' NEEDED':'BUY FOR '+it.price.toLocaleString('en-US');
  if(it&&short<=0)b.prepend(el('i','coin'));
  fitScreen();
}

/* ---- every frame ---- */
export function shopTick(dt){
  if(G.screen!=='shop')return;
  if(onCase)caseTick(dt,yaw);
  if(!bean)return;
  bean.yaw=yaw;avatarUpdate(bean,dt);
}
/* The bean fills the part of the screen that the list leaves free. */
export function shopCam(){
  var c=document.querySelector('#scr-shop .card').getBoundingClientRect(),w=innerWidth,h=innerHeight;
  var beside=c.left>w*.25,top=$('topbar').offsetHeight*.8;
  var fw=beside?c.left/w:1,fh=(beside?h-top:Math.max(60,c.top-top))/h;
  var x=beside?fw-1:0,y=beside?-top/h:1-2*(top/h+fh/2);
  CAM.fov=34;
  var t=Math.tan(camera.fov*Math.PI/360),a=t*camera.aspect;
  var d=Math.max(2.5/(2*t*fh),1.75/(2*a*fw),3),yr=FRONT*Math.PI/180,side=x*d*a,up=y*d*t;
  /* sliding the camera sideways moves the bean out of the middle without turning it */
  var ox=-Math.cos(yr)*side,oz=Math.sin(yr)*side,ty=1.13-up;
  camera.position.set(Math.sin(yr)*d+ox,ty+d*.1,Math.cos(yr)*d+oz);
  camera.lookAt(ox,ty,oz);
}
canvas.addEventListener('pointerdown',function(e){if(G.screen==='shop'&&!drag)drag={id:e.pointerId,x:e.clientX};});
addEventListener('pointermove',function(e){if(drag&&e.pointerId===drag.id){yaw+=(e.clientX-drag.x)*.6;drag.x=e.clientX;}});
['pointerup','pointercancel'].forEach(function(k){addEventListener(k,function(e){if(drag&&e.pointerId===drag.id)drag=null;});});

/* ---- pictures for the list, taken once from the real shapes ---- */
export function picture(id){return pics[id]||(pics[id]=portraits([id])[id]);}
/* one piece of clothing by itself, laid out as if a bean wore it */
export function model(id){
  var grp=new THREE.Group();
  var add=function(geo,x,y,z,rz,ry){var m=new THREE.Mesh(geo,clothMat());m.position.set(x,y,z);m.rotation.set(0,ry||0,rz||0);grp.add(m);};
  pieces(id).forEach(function(pc){
    if(pc.at==='arm'){add(pc.geo,-.27,.93,.02,-.5);add(pc.geo,.27,.93,.02,.5);}
    else if(pc.at==='leg'){add(pc.geo,-.165,.36,0);add(pc.geo,.165,.36,0);}
    else if(pc.at==='wrist')add(pc.geo,0,0,0,0,-WRIST);
    else if(pc.at==='foot'){add(pc.geo,-.17,.12,-.03,0,-.25);add(pc.geo,.17,.12,.06,0,-.25);}
    else add(pc.geo,0,0,0,0,pc.at==='spin'?.5:0);
  });
  return grp;
}
function portraits(ids){
  var N=192,sc=new THREE.Scene(),cam=new THREE.PerspectiveCamera(24,1,.1,20),out={};
  sc.add(new THREE.HemisphereLight(0xdfe6ff,0x8a7a90,.75));
  var sun=new THREE.DirectionalLight(0xfff0dc,1.15);sun.position.set(-2,3,4);sc.add(sun);
  var rt=new THREE.WebGLRenderTarget(N,N,{samples:4}),px=new Uint8Array(N*N*4),cv=document.createElement('canvas'),g=cv.getContext('2d');
  cv.width=cv.height=N;
  var old=renderer.getClearColor(new THREE.Color()),oldA=renderer.getClearAlpha(),shadows=renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate=false;
  ids.forEach(function(id){
    var grp=model(id);
    var face=ITEMS[id].slot==='face';
    grp.rotation.y=face?-.14:ITEMS[id].slot==='shoes'?-.75:-.42;sc.add(grp);grp.updateMatrixWorld(true);
    var box=new THREE.Box3().setFromObject(grp),c=box.getCenter(new THREE.Vector3()),r=box.getSize(new THREE.Vector3());
    var d=Math.max(r.x,r.y*1.05)*.5/Math.tan(12*Math.PI/180)+r.z*.12;
    if(face){d*=.72;c.x-=.05;}   /* the glasses, not the arms */
    cam.position.set(c.x,c.y+d*.26,c.z+d*.97);cam.lookAt(c);
    renderer.setClearColor(0x000000,0);renderer.setRenderTarget(rt);renderer.clear();renderer.render(sc,cam);
    renderer.readRenderTargetPixels(rt,0,0,N,N,px);
    var im=g.createImageData(N,N);
    for(var y=0;y<N;y++)for(var x=0;x<N;x++){
      var s=((N-1-y)*N+x)*4,q=(y*N+x)*4,al=px[s+3];im.data[q+3]=al;
      /* linear to screen colours, and undo the darkening of half-covered edges */
      for(var k=0;k<3;k++){var v=al?Math.min(1,px[s+k]/al*1.25):0;im.data[q+k]=255*(v<=.0031308?v*12.92:1.055*Math.pow(v,1/2.4)-.055);}
    }
    g.putImageData(im,0,0);out[id]=cv.toDataURL();sc.remove(grp);
  });
  renderer.setRenderTarget(null);renderer.setClearColor(old,oldA);renderer.shadowMap.autoUpdate=shadows;rt.dispose();
  return out;
}
