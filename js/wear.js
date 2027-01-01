/* party2p — clothes: what there is to buy and how it looks on a bean.
   Each item is modelled around the bean in avatars.js, in the same metres, and joined
   into one shape per moving part (torso, head, arm, wrist, leg, foot), coloured per face.
   Hats sit on the crown and shirts have short sleeves, because hood and arms carry
   the player's colour, by which players tell each other apart. */
import {lin,lerp,clamp} from './utils.js';
import {noBloom} from './avatars.js';
import {partyhat,laurel,champjacket,titlebelt,wingshoes,roundshades,blackshades,flameshades,starshades} from './prize-wear.js';

export const SLOTS=['hat','face','shirt','pants','shoes','watch'];
export const ITEMS={
  captain:{slot:'hat',name:'Captain hat',price:2500,make:captain},
  propeller:{slot:'hat',name:'Propeller cap',price:3000,make:propeller},
  sailor:{slot:'shirt',name:'Sailor shirt',price:1800,make:sailor},
  island:{slot:'shirt',name:'Island shirt',price:2200,make:island},
  jeans:{slot:'pants',name:'Rolled jeans',price:1500,make:jeans},
  shorts:{slot:'pants',name:'Board shorts',price:1500,make:shorts},
  hightops:{slot:'shoes',name:'High-tops',price:1200,make:hightops},
  boots:{slot:'shoes',name:'Rain boots',price:1000,make:boots},
  goldwatch:{slot:'watch',name:'Gold watch',price:2800,make:goldwatch},
  digiwatch:{slot:'watch',name:'Digital watch',price:1600,make:digiwatch},
  /* never for sale: earned, see prizes.js */
  partyhat:{slot:'hat',name:'Party hat',prize:true,make:partyhat},
  laurel:{slot:'hat',name:'Laurel wreath',prize:true,make:laurel},
  champjacket:{slot:'shirt',name:'Champion jacket',prize:true,make:champjacket},
  titlebelt:{slot:'pants',name:'Title belt',prize:true,make:titlebelt},
  wingshoes:{slot:'shoes',name:'Winged shoes',prize:true,make:wingshoes},
  roundshades:{slot:'face',name:'Round shades',prize:true,make:roundshades},
  blackshades:{slot:'face',name:'Black shades',prize:true,make:blackshades},
  flameshades:{slot:'face',name:'Flame shades',prize:true,make:flameshades},
  starshades:{slot:'face',name:'Star shades',prize:true,make:starshades}
};
/* An outfit travels as item names in one string, "captain jeans". This keeps only real
   items, one per slot, so whatever another player sends is safe to use. */
export function goodWear(s){
  var got={};
  String(s||'').slice(0,80).split(' ').forEach(function(k){if(Object.prototype.hasOwnProperty.call(ITEMS,k))got[ITEMS[k].slot]=k;});
  return SLOTS.map(function(t){return got[t];}).filter(Boolean).join(' ');
}

/* ---------------- modelling ---------------- */
var NAVY='#24386e',WHITE='#f3ead9',RED='#d8404a',GOLD='#ffb93b',CORAL='#f0603f',LEAF='#3f9a5f',DENIM='#44679f',FADED='#a6bfe0',YELLOW='#ffc62e',LAGOON='#1f9d9b',INK='#1c1830';
var BALL=new THREE.SphereGeometry(1,14,10),BEAD=new THREE.SphereGeometry(1,8,5),BOX=new THREE.BoxGeometry(1,1,1),ROD=new THREE.CylinderGeometry(1,1,1,12),RING=new THREE.TorusGeometry(1,.2,8,20),CONE=new THREE.ConeGeometry(1,1,10);
/* for the clothes in prize-wear.js too */
export {solid,cloth,join,torso,hood,tube,sewn,sew,sleeve,seat,sole};
export const SHAPES={BALL:BALL,BEAD:BEAD,ROD:ROD,RING:RING,CONE:CONE};
/* a ready-made solid: colour, place, size, turn */
function solid(geo,hex,x,y,z,sx,sy,sz,rx,ry,rz){
  var g=geo.toNonIndexed(),c=lin(hex),n=g.attributes.position.count,col=new Float32Array(n*3);
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx||0,ry||0,rz||0)),new THREE.Vector3(sx,sy,sz)));
  for(var i=0;i<n;i++){col[i*3]=c.r;col[i*3+1]=c.g;col[i*3+2]=c.b;}
  return {pos:g.attributes.position.array,nor:g.attributes.normal.array,col:col};
}
/* Cloth: rings from bottom to top, each a row of numbers that at(row, angle) turns into a
   point. Angle 0 is the front. paint(ring, angle) gives the colour of each patch. */
function cloth(rows,at,paint,o){
  o=o||{};
  var nu=o.n||40,a0=o.from==null?-Math.PI:o.from,a1=o.to==null?Math.PI:o.to,nv=rows.length-1,P=[],N=[],i,j;
  var turn=function(i){return a0+(a1-a0)*i/nu;},pos=[],nor=[],col=[];
  for(j=0;j<=nv;j++){P.push([]);for(i=0;i<=nu;i++)P[j].push(new THREE.Vector3().fromArray(at(rows[j],turn(i))));}
  var closed=o.from==null,u=new THREE.Vector3(),v=new THREE.Vector3();
  for(j=0;j<=nv;j++){N.push([]);for(i=0;i<=nu;i++){
    u.subVectors(P[j][closed?(i+1)%nu:Math.min(i+1,nu)],P[j][closed?(i+nu-1)%nu:Math.max(i-1,0)]);
    v.subVectors(P[Math.min(j+1,nv)][i],P[Math.max(j-1,0)][i]);
    N[j].push(new THREE.Vector3().crossVectors(u,v));
  }}
  /* where a ring shrinks to a point there is no direction: borrow the next ring's */
  for(j=0;j<=nv;j++)for(i=0;i<=nu;i++){
    if(N[j][i].lengthSq()<1e-14)N[j][i].copy(N[j?j-1:1][i]);
    N[j][i].normalize();
  }
  for(j=0;j<nv;j++)for(i=0;i<nu;i++){
    var c=lin(typeof paint==='string'?paint:paint(j,(turn(i)+turn(i+1))/2));
    [[j,i],[j,i+1],[j+1,i+1],[j,i],[j+1,i+1],[j+1,i]].forEach(function(q){
      var p=P[q[0]][q[1]],n=N[q[0]][q[1]];pos.push(p.x,p.y,p.z);nor.push(n.x,n.y,n.z);col.push(c.r,c.g,c.b);});
  }
  return {pos:pos,nor:nor,col:col};
}
function join(parts){
  var g=new THREE.BufferGeometry();
  [['position','pos'],['normal','nor'],['color','col']].forEach(function(k){
    var n=0,at=0;parts.forEach(function(p){n+=p[k[1]].length;});
    var a=new Float32Array(n);parts.forEach(function(p){a.set(p[k[1]],at);at+=p[k[1]].length;});
    g.setAttribute(k[0],new THREE.BufferAttribute(a,3));
  });
  return g;
}
/* the bean's torso, off metres out from its skin: row = [height, off] */
function torso(r,a){
  var y=Math.abs(r[0]-.72)-.16,k=y<=0?1:Math.sqrt(Math.max(0,1-y*y/.1024));
  return [(.33*k+r[1])*Math.sin(a),r[0],(.31*k+r[1])*Math.cos(a)];
}
/* the hood, likewise; the hats lean back a little */
function hood(r,a){
  var y=clamp((r[0]-1.44)/.43,-1,1),k=Math.sqrt(1-y*y);
  return [(.44*k+r[1])*Math.sin(a),r[0],(.43*k+r[1])*Math.cos(a)];
}
/* a plain tube around the middle: row = [height, radius, forward] */
function tube(r,a){return [r[1]*Math.sin(a),r[0],r[1]*Math.cos(a)+(r[2]||0)];}
/* a spot on the shirt and the way it faces, for things sewn on */
function sewn(y,off,a){var p=torso([y,off],a),q=torso([y+.02,off],a);return {p:p,ry:a,rx:-Math.atan2(Math.hypot(p[0],p[2])-Math.hypot(q[0],q[2]),.02)};}
function sew(geo,hex,s,dx,dy,sx,sy,sz,rz){
  var o=new THREE.Vector3(dx,dy,0).applyEuler(new THREE.Euler(s.rx,s.ry,0,'YXZ')),q=new THREE.Quaternion().setFromEuler(new THREE.Euler(s.rx,s.ry,0,'YXZ'))
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,rz||0))),e=new THREE.Euler().setFromQuaternion(q);
  return solid(geo,hex,s.p[0]+o.x,s.p[1]+o.y,s.p[2]+o.z,sx,sy,sz,e.x,e.y,e.z);
}

/* ---------------- hats ---------------- */
function captain(){
  var parts=[
    cloth([[1.655,.0],[1.65,.018],[1.665,.028],[1.735,.034],[1.75,.02]],hood,NAVY),
    /* the crown swells out over the band and is highest in front */
    cloth([[1.735,.33],[1.752,.385],[1.785,.425],[1.822,.437],[1.852,.42],[1.872,.36],[1.882,.25],[1.886,.12],[1.886,.001]],
      function(r,a){var p=tube(r,a);p[1]+=(r[0]-1.735)*(.35+1.15*p[2]);return p;},function(j){return j===0?'#d9cfbd':WHITE;}),
    /* gold cord above the peak */
    cloth([[0,0],[1,.7],[2,1],[3,.7],[4,0]],function(r,a){return [(.352+.022*r[1])*Math.sin(a),1.664+r[0]*.009,(.347+.022*r[1])*Math.cos(a)];},GOLD,{from:-1.05,to:1.05,n:22}),
    solid(BALL,GOLD,.318,1.685,.187,.022,.022,.022),solid(BALL,GOLD,-.318,1.685,.187,.022,.022,.022)];
  /* glossy peak, curving down over the eyes */
  var peak=function(r,a){var k=Math.cos(a*Math.PI/2.3);return [(.35+.05*r[0]*k)*Math.sin(a)*1.0,1.662-r[0]*.055*k-r[1],(.34+.17*r[0]*k)*Math.cos(a)];};
  parts.push(cloth([[0,.014],[.5,.012],[1,.012],[1.04,.004],[1,-.006],[.5,-.006],[0,-.004]],peak,INK,{from:-1.1,to:1.1,n:24}));
  /* anchor badge */
  var z=.405,y=1.775;
  parts.push(solid(BALL,NAVY,0,y+.005,z-.012,.062,.066,.02,-.12),
    solid(RING,GOLD,0,y+.045,z+.008,.012,.012,.012),solid(BOX,GOLD,0,y,z+.01,.011,.08,.012,-.05),solid(BOX,GOLD,0,y+.022,z+.012,.046,.01,.012),
    cloth([[0],[1]],function(r,a){var t=a,R=.026+.012*r[0];return [Math.sin(t)*R*1.15,y-.012-Math.cos(t)*R,z+.013];},GOLD,{from:-1.35,to:1.35,n:12}));
  return [{at:'neck',geo:join(parts)}];
}
function propeller(){
  var P=[CORAL,YELLOW,'#35a7b8'],rows=[[1.655,.0],[1.65,.016],[1.665,.026]],y;
  for(y=1.70;y<1.866;y+=.022)rows.push([y,.026]);
  rows.push([1.868,.03],[1.88,-.03],[1.885,-.06]);
  var parts=[cloth(rows,function(r,a){var p=hood([Math.min(r[0],1.868),r[1]],a);p[1]=r[0]+.012;return p;},
    /* six panels, with a light band around the edge */
    function(j,a){return j<3?WHITE:P[Math.floor((a+Math.PI)/(Math.PI/3)+.5)%3];},{n:48})];
  for(var k=0;k<6;k++){ /* piping between the panels */
    var a=k*Math.PI/3+Math.PI/6;
    parts.push(cloth([[-1],[0],[1]],function(r,t){var q=hood([lerp(1.672,1.866,(t+1)/2),.03+(r[0]?-.006:.002)],a);return [q[0]-r[0]*.007*Math.cos(a),q[1]+.012,q[2]+r[0]*.007*Math.sin(a)];},WHITE,{from:-1,to:1,n:10}));
  }
  parts.push(cloth([[0,.014],[.55,.02],[1,.016],[1.05,.006],[1,-.004],[.55,.002],[0,-.002]],function(r,a){var c=Math.cos(a*Math.PI/2);
    return [(.35+.03*r[0]*c)*Math.sin(a),1.665-r[0]*.02*c+r[1]*.6,(.34+.13*r[0]*c)*Math.cos(a)];},CORAL,{from:-.95,to:.95,n:22}));
  parts.push(solid(ROD,WHITE,0,1.893,0,.045,.022,.045));
  /* the propeller turns on a pin of its own, and sways as the antenna does */
  var blade=function(s,hex){return cloth([[-1],[-.5],[0],[.5],[1]],function(r,t){
    var l=(t+1)/2,w=.045*Math.sin(Math.PI*Math.pow(l*.94+.03,.62));
    return [s*(.02+l*.235),1.955+r[0]*w*.55+.012*l,-s*r[0]*w];},hex,{from:-1,to:1,n:12});};
  return [{at:'neck',geo:join(parts)},{at:'spin',geo:join([blade(1,CORAL),blade(-1,YELLOW),solid(ROD,INK,0,1.925,0,.018,.07,.018),solid(BALL,WHITE,0,1.96,0,.04,.034,.04)])}];
}

/* ---------------- shirts ---------------- */
/* a short sleeve on an arm that hangs from the origin: row = [height, radius] */
function sleeve(rows,paint){return cloth(rows,tube,paint,{n:20});}
function sailor(){
  var rows=[[.632,.012],[.628,.032],[.65,.036]],y;
  for(y=.675;y<1.0;y+=.0275)rows.push([y,.036]);
  rows.push([1.03,.034],[1.09,.03]);
  var parts=[cloth(rows,torso,function(j){return j>=3&&j<13&&j%3===0?NAVY:WHITE;})];
  /* red neckerchief: rolled around the neck, knotted in front, a point at the back */
  parts.push(cloth([[.985,.036],[.975,.058],[1.0,.078],[1.035,.076],[1.06,.05]],function(r,a){var p=torso(r,a);p[1]-=.05*Math.pow(Math.max(0,Math.cos(a)),3);return p;},RED));
  parts.push(cloth([[0],[1]],function(r,t){var w=(1-r[0])*.21,q=torso([lerp(.80,1.0,1-r[0]),.056],Math.PI+t*w/.35);return q;},RED,{from:1,to:-1,n:10}));
  var s=sewn(.93,.075,0);
  parts.push(sew(BALL,'#b92f3c',s,0,0,.034,.028,.026),sew(CONE,RED,s,-.05,-.065,.034,.12,.012,-.6+Math.PI*0),sew(CONE,RED,s,.05,-.065,.034,.12,.012,.6));
  var arm=sleeve([[-.185,.09],[-.19,.108],[-.17,.113],[-.145,.113],[-.12,.112],[-.09,.11],[-.06,.108],[-.03,.103],[0,.088],[.022,.055],[.03,.001]],function(j){return j===3||j===5?NAVY:WHITE;});
  return [{at:'up',geo:join(parts)},{at:'arm',geo:join([arm])}];
}
function flower(s,hex,size,turn){
  var out=[];
  for(var k=0;k<5;k++){var a=turn+k*Math.PI*2/5;out.push(sew(BEAD,hex,s,Math.sin(a)*size*.62,Math.cos(a)*size*.62,size*.36,size*.52,.007,-a));}
  out.push(sew(BEAD,YELLOW,s,0,0,size*.24,size*.24,.014));return out;
}
function leaf(s,a,l){return sew(BEAD,LEAF,s,Math.sin(a)*l*.9,Math.cos(a)*l*.9,l*.26,l*.62,.005,-a);}
function island(){
  /* worn loose over the belt */
  var rows=[[.50,.03],[.492,.058],[.51,.066],[.56,.062],[.62,.056],[.68,.05],[.74,.046],[.80,.044],[.86,.042],[.92,.04],[.97,.038],[1.02,.036],[1.09,.032]];
  var gap=function(y){return .05+Math.pow(clamp((y-.84)/.2,0,1),1.2)*.62;}; /* open at the neck */
  var parts=[cloth(rows,function(r,a){var g=gap(r[0]);return torso(r,g+(a+Math.PI)/(2*Math.PI)*(2*Math.PI-2*g));},CORAL,{from:-Math.PI,to:Math.PI-1e-6,n:56})];
  /* button strip and buttons */
  parts.push(cloth([[.497],[.6],[.7],[.8],[.86]],function(r,t){var o=r[0]<.62?.064:.054;return torso([r[0],o],t*.085);},'#d94f30',{from:-1,to:1,n:4}));
  [.56,.66,.76].forEach(function(y){parts.push(sew(BEAD,WHITE,sewn(y,y<.6?.066:.058,0),0,0,.014,.014,.008));});
  /* folded collar on both sides of the opening */
  [-1,1].forEach(function(m){
    var y=[1.075,1.04,.99,.93,.88];
    parts.push(cloth([[0],[.5],[1]],function(r,t){var i=(t+1)/2*4,k=Math.min(3,Math.floor(i)),h=lerp(y[k],y[k+1],i-k),w=(.34*Math.sin(Math.PI*clamp(.25+(t+1)/2*.72,0,1)))*r[0];
      return torso([h-r[0]*.012,.05+.012*Math.sin(Math.PI*r[0])],m*(gap(h)+w));},'#ff8a63',{from:-m,to:m,n:14}));
  });
  /* the print: each flower set by hand, so none is cut off by a seam */
  [[.70,.62,.075,0],[.90,.98,.06,.5],[.60,1.35,.062,.3],[.78,1.75,.078,.9],[.96,2.2,.055,.1],[.62,2.35,.066,.6],[.82,2.95,.08,.2],[.60,3.35,.06,.8],[.95,3.75,.06,.4],
   [.72,4.05,.075,.1],[.90,4.65,.062,.7],[.61,4.75,.064,.2],[.74,5.45,.07,.5],[.585,5.75,.052,0]].forEach(function(f){
    var s=sewn(f[0],f[0]<.66?.062:f[0]<.8?.05:.044,f[1]),l=sewn(f[0],f[0]<.66?.059:f[0]<.8?.047:.042,f[1]);
    parts.push(leaf(l,f[3]+.6,f[2]),leaf(l,f[3]+3.4,f[2]));parts=parts.concat(flower(s,WHITE,f[2],f[3]));
  });
  var arm=[sleeve([[-.2,.095],[-.206,.122],[-.185,.128],[-.15,.125],[-.1,.12],[-.05,.112],[-.01,.095],[.022,.06],[.032,.001]],function(j){return j<2?'#d94f30':CORAL;})];
  [0,2.1,4.2].forEach(function(a,i){
    var y=-.12+(i%2)*.035,s={p:[.121*Math.sin(a),y,.121*Math.cos(a)],ry:a,rx:0};
    arm.push(leaf(s,1,.045));arm=arm.concat(flower(s,WHITE,.045,i));
  });
  return [{at:'up',geo:join(parts)},{at:'arm',geo:join(arm)}];
}

/* ---------------- pants ---------------- */
/* A bean has no legs, so trousers bring their own: short tubes that reach for the feet
   (see poseWear). Heights here are for a bean standing still. */
function seat(top,off,paint){return cloth([[.232,-.0],[.236,.02],[.26,off],[.31,off],[.37,off],[.43,off],[.49,off],[top-.05,off],[top-.036,off-.006],[top-.026,-.004]],torso,paint);}
function jeans(){
  var parts=[seat(.60,.02,DENIM)],seam='#e9a84a';
  [Math.PI/2,-Math.PI/2].forEach(function(a){parts.push(cloth([[.27],[.35],[.43],[.5],[.55]],function(r,t){return torso([r[0],.0235],a+t*.018);},seam,{from:-1,to:1,n:2}));});
  /* fly and front pockets: single lines of stitching */
  parts.push(cloth([[.40],[.47],[.51],[.55]],function(r,t){return torso([r[0],.024],.12+t*.016-Math.pow((.47-Math.min(r[0],.47))/.07,2)*.1);},seam,{from:-1,to:1,n:2}));
  [-1,1].forEach(function(m){
    parts.push(cloth([[-1],[1]],function(r,t){var k=(t+1)/2;return torso([.55-.09*Math.sin(k*Math.PI/2)+r[0]*.004,.024],m*(.62+k*.75));},seam,{from:-1,to:1,n:12}));
    /* back pockets */
    var back=function(y,w,off){return function(r,t){return torso([lerp(.385,.505,r[0])-(1-r[0])*(1-Math.abs(t))*.022,off],Math.PI+m*.46+t*w);};};
    parts.push(cloth([[0],[1]],back(0,.27,.0245),seam,{from:-1,to:1,n:8}));
    parts.push(cloth([[.07],[.93]],back(0,.24,.0275),'#3a5a8e',{from:-1,to:1,n:8}));
  });
  var leg=join([cloth([[-.13,.108],[-.06,.114],[0,.122],[.07,.125],[.1,.08]],tube,DENIM,{n:22}),
    cloth([[-.142,.1],[-.15,.122],[-.14,.134],[-.115,.136],[-.095,.13],[-.088,.112]],tube,FADED,{n:22}),solid(ROD,INK,0,-.118,0,.112,.01,.112)]); /* closed inside: a slide shows the ends */
  return [{at:'up',geo:join(parts)},{at:'leg',geo:leg}];
}
function shorts(){
  /* a white swell runs around them */
  var wave=function(c,h){return cloth([[0],[1]],function(r,a){return torso([c+Math.sin(a*6)*.016+(r[0]-.5)*h,.027],a);},WHITE,{n:72});};
  var parts=[seat(.60,.023,LAGOON),wave(.50,.026),wave(.452,.012)];
  var s=sewn(.565,.05,0);
  /* drawstring bow; the belt sits just above it */
  s.p[1]=.525;s.p[2]=.345;
  parts.push(sew(RING,WHITE,s,-.032,.004,.026,.015,.02,.35),sew(RING,WHITE,s,.032,.004,.026,.015,.02,-.35),sew(BALL,WHITE,s,0,0,.012,.012,.012),
    sew(ROD,WHITE,s,-.018,-.035,.005,.06,.005,-.3),sew(ROD,WHITE,s,.018,-.035,.005,.06,.005,.3));
  var leg=join([cloth([[-.075,.12],[-.082,.142],[-.07,.15],[-.045,.147],[0,.138],[.06,.13],[.1,.08]],tube,function(j){return j===2?WHITE:LAGOON;},{n:24}),solid(ROD,INK,0,-.05,0,.135,.01,.135)]);
  return [{at:'up',geo:join(parts)},{at:'leg',geo:leg}];
}

/* ---------------- shoes, around the middle of a foot ---------------- */
/* the outline of a sole: narrow heel, round toe. row = [height, size] */
function sole(r,a){var c=Math.cos(a),k=r[1];return [(.132+.012*c)*k*Math.sin(a)*(c<0?.94:1),r[0],(.188*c+.004)*k];}
function hightops(){
  var parts=[
    cloth([[-.102,.001],[-.102,.9],[-.096,1],[-.07,1.03],[-.044,1.02],[-.038,.95]],sole,function(j){return j===3?CORAL:WHITE;},{n:32}),
    /* canvas, rising from the toes to the ankle */
    cloth([[-.045,.97],[-.015,.97],[.02,.9],[.05,.76],[.07,.55],[.078,.3],[.08,.001]],sole,CORAL,{n:32}),
    cloth([[-.02,.118,-.055],[.04,.108,-.058],[.09,.1,-.06],[.125,.1,-.062],[.135,.092,-.062],[.12,.082,-.062]],tube,function(j){return j===3?WHITE:CORAL;},{n:24}),
    /* rubber toe cap */
    cloth([[-.046,1.0],[-.02,1.01],[.008,.95],[.03,.82],[.036,.7]],function(r,a){var p=sole(r,a);p[2]+=.004;return p;},WHITE,{from:-.72,to:.72,n:16}),
    solid(BALL,'#ff8a63',0,.095,.035,.05,.055,.022,-.55)];
  for(var i=0;i<3;i++)parts.push(solid(ROD,WHITE,0,.066+i*.027,.092-i*.026,.0085,.092-i*.008,.0085,0,0,Math.PI/2+(i%2?.16:-.16)));
  /* round patch on both ankles */
  [-1,1].forEach(function(m){parts.push(solid(BALL,WHITE,m*.1,.075,-.06,.01,.034,.034),solid(BALL,NAVY,m*.107,.075,-.06,.008,.02,.02));});
  return [{at:'foot',geo:join(parts)}];
}
function boots(){
  var DARK='#c98f12';
  var parts=[
    cloth([[-.102,.001],[-.102,.95],[-.098,1.03],[-.062,1.05],[-.054,1.0]],sole,'#5a4326',{n:32}),
    cloth([[-.06,.99],[-.03,1.02],[.01,.99],[.045,.86],[.068,.62],[.078,.3],[.08,.001]],sole,YELLOW,{n:32}),
    cloth([[-.03,.12,-.045],[.03,.122,-.05],[.08,.124,-.052],[.125,.132,-.052],[.13,.141,-.052],[.152,.143,-.052],[.158,.134,-.052],[.14,.122,-.052]],tube,function(j){return j>=3&&j<6?DARK:YELLOW;},{n:26}),
    /* seam over the toes, and a loop to pull them on */
    cloth([[0,.99],[.006,.985],[.012,.985],[.018,.97]],function(r,a){var p=sole(r,a);p[0]*=1.012;p[2]*=1.012;return p;},DARK,{from:-1.2,to:1.2,n:20}),
    solid(RING,DARK,0,.16,-.19,.024,.032,.03,0,Math.PI/2,0)];
  /* wet shine */
  parts.push(solid(BALL,'#fff3c4',.055,.052,.075,.012,.006,.03,.45,.25,0));
  return [{at:'foot',geo:join(parts)}];
}

/* ---------------- watches, on the left wrist (an arm that hangs from the origin) ---------------- */
/* the way the watch faces: out from the side of the arm, a little to the front */
export const WRIST=1.25;
var WY=-.262;   /* its height on the arm, below the sleeve of every shirt */
/* a strap lying on the arm, whose end is round: row = [height, off] */
function strap(r,a){
  var k=clamp((-.2325-r[0])/.125,0,1),R=.085*Math.sqrt(1-k*k)+r[1];
  return [R*Math.sin(a),r[0],R*Math.cos(a)];
}
function band(h,off,paint){return cloth([[WY-h,0],[WY-h,off],[WY,off+.001],[WY+h,off],[WY+h,0]],strap,paint,{n:24});}
/* a solid on the face of the watch: x to the right, y up, z out from the arm.
   turn lays a ROD flat as a disc */
function dial(geo,hex,x,y,z,sx,sy,sz,rz,disc){
  var s=Math.sin(WRIST),c=Math.cos(WRIST),d=.1+z;
  return solid(geo,hex,d*s+x*c,WY+y,d*c-x*s,sx,sy,sz,0,disc?WRIST-Math.PI/2:WRIST,disc?-Math.PI/2:rz);
}
/* round and golden, on brown leather */
function goldwatch(){
  var parts=[band(.024,.011,'#7a4426'),
    dial(ROD,GOLD,0,0,-.004,.05,.024,.05,0,true),
    dial(ROD,WHITE,0,0,.009,.039,.006,.039,0,true),
    dial(RING,GOLD,0,0,.012,.043,.043,.035),
    dial(BALL,GOLD,0,-.056,-.002,.011,.011,.011)];   /* the winder */
  /* marks at 12, 3, 6 and 9, and hands at ten past ten */
  for(var i=0;i<4;i++){var a=i*Math.PI/2;parts.push(dial(BOX,INK,Math.sin(a)*.029,Math.cos(a)*.029,.013,.005,.01,.003,-a));}
  [[-Math.PI/3,.022,.008],[Math.PI/3,.031,.006]].forEach(function(h){
    parts.push(dial(BOX,INK,Math.sin(h[0])*h[1]/2,Math.cos(h[0])*h[1]/2,.015,h[2],h[1],.003,-h[0]));});
  parts.push(dial(BALL,'#c98412',0,0,.017,.007,.007,.004));
  return [{at:'wrist',geo:join(parts)}];
}
/* square and chunky, black, with a green screen that shows midnight */
function digiwatch(){
  var parts=[band(.028,.012,INK),
    /* two boxes crossed, so the corners are cut */
    dial(BOX,'#2c2a3e',0,0,-.004,.104,.076,.028),dial(BOX,'#2c2a3e',0,0,-.004,.084,.092,.028),
    dial(BOX,'#35d0ff',0,0,.01,.09,.066,.002),
    dial(BOX,'#b8e87a',0,0,.012,.08,.056,.002)];
  /* two buttons on each side */
  [-1,1].forEach(function(m){[-1,1].forEach(function(n){parts.push(dial(BOX,CORAL,m*.055,n*.022,-.006,.012,.018,.014));});});
  /* 12:00 in the bars of a screen: top, upper right, lower right, bottom, lower left, upper left, middle */
  var BARS=[[0,1,1],[1,.5,0],[1,-.5,0],[0,-1,1],[-1,-.5,0],[-1,.5,0],[0,0,1]],W=.0055,H=.0135,T=.0034;
  var ONE=[1,2],TWO=[0,1,6,4,3],ZERO=[0,1,2,3,4,5];
  [[-.03,ONE],[-.013,TWO],[.013,ZERO],[.03,ZERO]].forEach(function(g){
    g[1].forEach(function(k){var b=BARS[k];parts.push(dial(BOX,INK,g[0]+b[0]*W,b[1]*H,.0135,b[2]?W*2:T,b[2]?T:H,.002));});
  });
  [-.006,.006].forEach(function(y){parts.push(dial(BOX,INK,0,y,.0135,.0038,.0038,.002));});
  return [{at:'wrist',geo:join(parts)}];
}

/* ---------------- on a bean ---------------- */
var made={},mat=null,bare=new THREE.MeshBasicMaterial({visible:false});
export function pieces(id){return made[id]||(made[id]=ITEMS[id].make());}
export function clothMat(){
  return mat||(mat=noBloom(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.66,metalness:.02,side:THREE.DoubleSide}),true));
}
var HIPY=.36,HIPX=.165;
/* a is p.parts, root the bean's own group; everything goes when the avatar does */
export function dress(a,root,wear){
  goodWear(wear).split(' ').forEach(function(id){
    /* a hat hides the antenna and its bobble */
    if(id&&ITEMS[id].slot==='hat')a.ant.in.children.forEach(function(m){m.visible=false;});
    if(id)pieces(id).forEach(function(pc){
      var put=function(parent,x,y,s){
        var m=new THREE.Mesh(pc.geo,clothMat());m.castShadow=true;m.position.set(x||0,y||0,0);if(s)m.scale.set(1/s.x,1/s.y,1/s.z);parent.add(m);return m;};
      if(pc.at==='up')put(a.up.in);
      else if(pc.at==='neck')put(a.neck.in);
      else if(pc.at==='spin')a.spin=put(a.ant.in);
      else if(pc.at==='arm')a.arms.forEach(function(s){put(s);});
      else if(pc.at==='wrist')put(a.arms[1]);   /* the bean's left */
      else if(pc.at==='leg')a.legs=[-1,1].map(function(m){return put(root,m*HIPX,HIPY);});
      else [a.f1,a.f2].forEach(function(f){f.material=bare;put(f,0,0,f.scale);}); /* in place of the foot, a stretched ball: undo that */
    });
  });
}
/* legs follow the feet, and the propeller spins up with speed */
var _d=new THREE.Vector3(),DOWN=new THREE.Vector3(0,-1,0);
export function poseWear(a,dt){
  if(a.spin)a.spin.rotation.y+=dt*(1.2+a.v*4+a.air*9);
  if(a.legs)for(var i=0;i<2;i++){
    var l=a.legs[i],f=i?a.f2:a.f1;
    l.position.set(a.legs[i].position.x,HIPY+a.up.position.y-.35,a.up.position.z);
    _d.subVectors(f.position,l.position);_d.z*=lerp(.8,.95,a.slide||0);_d.x*=.5;
    l.scale.y=clamp((_d.length()-.02)/lerp(.21,.17,a.slide||0),.75,1.5+1.8*(a.slide||0)); /* a slide kicks the feet far out */
    l.quaternion.setFromUnitVectors(DOWN,_d.normalize());
  }
}
