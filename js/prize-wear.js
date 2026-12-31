/* party2p — the clothes that can't be bought, see prizes.js for how each is earned.
   Modelled with the tools and in the measures of wear.js. */
import {lerp,clamp} from './utils.js';
import {solid,cloth,join,torso,hood,tube,sewn,sew,sleeve,seat,sole,SHAPES} from './wear.js';

var GOLD='#ffb93b',PALE='#ffd98a',DARKGOLD='#c98412',CREAM='#f3ead9',GREEN='#1f6249',DEEP='#17483a',INK='#1c1830',CORAL='#f0603f',YELLOW='#ffc62e',LAGOON='#1f9d9b',RED='#d8404a';

/* ---------------- for the first match ---------------- */
export function partyhat(){
  var H=.40,tilt=function(p){var h=p[1]-1.8;return [p[0]+h*.2,p[1],p[2]-h*.1];}; /* worn a little askew */
  var rows=[],j;for(j=0;j<=16;j++)rows.push([1.8+H*j/16,.248*(1-j/16)+.004,j*.19]); /* a little wider than the head at 1.8, so the head stays inside */
  var C=[CORAL,CREAM,YELLOW,LAGOON];
  var parts=[cloth(rows,function(r,a){return tilt(tube([r[0],r[1]],a+r[2]));},
    /* each ring is turned a little further, so the stripes wind up the cone */
    function(j,a){return C[Math.floor((a/(Math.PI*2)+.5)*8)%4];},{n:48})];
  /* crinkled paper frill around the edge: it lies on the head (row = [height, off, crinkle]),
     never under it, so the head can't poke through */
  parts.push(cloth([[1.768,.008,1],[1.79,.024,.4],[1.814,.022,0]],function(r,a){return hood([r[0]+Math.sin(a*18)*.012*r[2],r[1]],a);},CREAM,{n:108}));
  /* tuft */
  for(j=0;j<11;j++){
    var a=j*2.4,u=1-j/11*1.7,k=Math.sqrt(1-u*u),t=tilt([0,2.215,0]);
    parts.push(solid(SHAPES.BEAD,j%2?YELLOW:CORAL,t[0]+Math.sin(a)*k*.034,t[1]+u*.034,t[2]+Math.cos(a)*k*.034,.03,.03,.03));
  }
  return [{at:'neck',geo:join(parts)}];
}

/* ---------------- for winning ---------------- */
export function laurel(){
  var parts=[],at=function(a,up,off){var p=hood([1.655+up-.05*Math.cos(a),.03+off],a);return p;}; /* lower in front */
  /* two twigs from the back, open above the forehead */
  [-1,1].forEach(function(m){
    parts.push(cloth([[-1],[0],[1]],function(r,t){return at(m*lerp(.3,3.1,t),r[0]*.008,r[0]?0:.008);},DARKGOLD,{from:m>0?0:1,to:m>0?1:0,n:22}));
    for(var i=0;i<9;i++){
      var a=m*(.42+i*.305),size=i===0?.8:1;
      [-1,1].forEach(function(s){
        /* a leaf lies along the twig, points forward and stands off to its side */
        var p=at(a,s*.034,.012),L=.082*size,yaw=a-m*.35,dir=m*(-1);
        parts.push(solid(SHAPES.BALL,s>0?GOLD:PALE,p[0],p[1],p[2],L,.032*size,.013,0,yaw,-dir*s*.62*-1));
      });
    }
    [1.0,1.9,2.7].forEach(function(b){var p=at(m*b,.002,.03);parts.push(solid(SHAPES.BEAD,RED,p[0],p[1],p[2],.02,.02,.02));});
  });
  return [{at:'neck',geo:join(parts)}];
}
export function champjacket(){
  var rows=[[.632,.014],[.628,.036],[.642,.042],[.656,.042],[.67,.042],[.684,.042],[.70,.040]],y;
  for(y=.74;y<1.0;y+=.04)rows.push([y,.040]);
  rows.push([1.03,.038],[1.07,.036]);
  var gap=function(h){return .2+Math.pow(clamp((h-.80)/.27,0,1),1.3)*.42;}; /* worn open */
  var parts=[cloth(rows,function(r,a){var g=gap(r[0]);return torso(r,g+(a+Math.PI)/(2*Math.PI)*(2*Math.PI-2*g));},
    function(j){return j<2||j===3?GOLD:j<6?DEEP:GREEN;},{from:-Math.PI,to:Math.PI-1e-6,n:56})];
  [-1,1].forEach(function(m){
    /* gold edge down the opening, and snaps */
    parts.push(cloth([[0],[1]],function(r,t){var h=lerp(.632,1.06,t);return torso([h,.044],m*(gap(h)+r[0]*.055));},GOLD,{from:m>0?0:1,to:m>0?1:0,n:14}));
    [.72,.81].forEach(function(h){parts.push(sew(SHAPES.BEAD,CREAM,sewn(h,.043,m*(gap(h)+.12)),0,0,.013,.013,.008));});
  });
  /* striped knitted collar */
  parts.push(cloth([[1.015,.036],[1.03,.056],[1.05,.064],[1.07,.062],[1.09,.045]],function(r,a){var g=.5;return torso(r,g+(a+Math.PI)/(2*Math.PI)*(2*Math.PI-2*g));},function(j){return j===1?GOLD:DEEP;},{from:-Math.PI,to:Math.PI-1e-6,n:40}));
  /* the 1 on the back, cream with a gold edge: pieces lie on the cloth, seen from behind */
  var plate=function(x0,x1,y0,y1,off,hex,slant){return cloth([[0],[1]],function(r,t){var h=lerp(y0,y1,r[0])+(slant||0)*t;return torso([h,off],Math.PI+lerp(x0,x1,t)/.35);},hex,{from:0,to:1,n:4});};
  [[.012,.044,GOLD],[0,.048,CREAM]].forEach(function(q){var e=q[0],o=q[1],c=q[2];
    parts.push(plate(-.024-e,.024+e,.745-e,.975+e,o,c),plate(-.065-e,.065+e,.745-e,.775+e,o+.001,c),plate(-.07-e,-.01+e,.905-e,.937+e,o+.001,c,.036));});
  /* a star on the chest */
  var s=sewn(.88,.046,.8);
  for(var k=0;k<5;k++){var a=k*Math.PI*2/5;parts.push(sew(SHAPES.CONE,GOLD,s,-Math.sin(a)*.022,Math.cos(a)*.022,.016,.036,.006,a));}
  /* cream sleeves with a striped cuff */
  var arm=sleeve([[-.2,.09],[-.205,.11],[-.19,.116],[-.175,.116],[-.16,.116],[-.145,.118],[-.1,.117],[-.05,.111],[0,.093],[.022,.06],[.032,.001]],function(j){return j<2||j===3?GOLD:j<5?DEEP:CREAM;});
  return [{at:'up',geo:join(parts)},{at:'arm',geo:join([arm])}];
}
export function titlebelt(){
  var parts=[seat(.60,.02,INK)],strap='#3a2230',B=SHAPES;
  /* gold stripe down both sides of the trunks */
  [Math.PI/2,-Math.PI/2].forEach(function(a){parts.push(cloth([[.27],[.33],[.40],[.46],[.5]],function(r,t){return torso([r[0],.024],a+t*.11);},GOLD,{from:-1,to:1,n:4}));});
  /* the belt: leather with gold edges, and a big plate in front */
  parts.push(cloth([[.492,.02],[.49,.046],[.503,.052],[.516,.05],[.60,.05],[.613,.052],[.626,.046],[.624,.02]],torso,function(j){return j===3?strap:GOLD;},{n:44}));
  var z=.385,y=.557;
  parts.push(solid(B.BALL,DARKGOLD,0,y,z-.012,.135,.112,.03),solid(B.BALL,GOLD,0,y,z,.122,.1,.03),solid(B.RING,PALE,0,y,z+.02,.078,.064,.05));
  for(var k=0;k<5;k++){var a=k*Math.PI*2/5;parts.push(solid(B.CONE,CREAM,-Math.sin(a)*.026,y+Math.cos(a)*.024,z+.03,.017,.046,.008,0,0,a));}
  parts.push(solid(B.BEAD,RED,0,y,z+.034,.019,.019,.012));
  /* smaller plates beside it */
  [-1,1].forEach(function(m){[.72,1.25].forEach(function(a,i){
    var s=sewn(y,.054,m*a),w=i?.036:.046;s.rx=0;
    parts.push(sew(B.BALL,GOLD,s,0,0,w,w*1.05,.016),sew(B.BEAD,i?RED:LAGOON,s,0,0,.015,.015,.022));});});
  var leg=join([cloth([[-.078,.12],[-.085,.140],[-.075,.147],[-.055,.145],[0,.138],[.06,.13],[.1,.08]],tube,function(j){return j<3?GOLD:INK;},{n:24}),solid(B.ROD,INK,0,-.055,0,.132,.01,.132)]);
  return [{at:'up',geo:join(parts)},{at:'leg',geo:leg}];
}
export function wingshoes(){
  var parts=[
    cloth([[-.102,.001],[-.102,.9],[-.096,1],[-.07,1.03],[-.05,1.02],[-.042,.95]],sole,CREAM,{n:32}),
    cloth([[-.05,.97],[-.015,.98],[.02,.9],[.05,.76],[.07,.55],[.078,.3],[.08,.001]],sole,GOLD,{n:32}),
    cloth([[-.02,.12,-.055],[.03,.11,-.058],[.06,.106,-.06],[.075,.116,-.06],[.09,.116,-.06],[.1,.1,-.06],[.085,.09,-.06]],tube,function(j){return j>=2?DARKGOLD:GOLD;},{n:24})];
  /* straps over the instep */
  for(var i=0;i<2;i++)parts.push(solid(SHAPES.ROD,DARKGOLD,0,.062+i*.026,.1-i*.034,.012,.094-i*.008,.012,0,0,Math.PI/2));
  /* wings: three feathers on each ankle, swept back and up */
  [-1,1].forEach(function(m){
    [[.15,.62,0],[.125,.28,-.026],[.095,-.05,-.048]].forEach(function(f,i){
      var L=f[0],up=f[1],out=.28;
      var dy=Math.sin(up),dz=-Math.cos(up);
      parts.push(solid(SHAPES.BALL,i===1?'#dfe6f2':'#ffffff',m*(.112+L*.5*out),.055+f[2]+dy*L*.75,-.06+dz*L*.75,.012,.034,L*.85,up,-m*out*.9,0));
    });
    parts.push(solid(SHAPES.BALL,PALE,m*.112,.04,-.055,.02,.032,.032));
  });
  return [{at:'foot',geo:join(parts)}];
}

/* ---------------- sunglasses, for a flawless win ---------------- */
/* o: shape(angle) = [x, y] of the outer edge of the right lens around its middle, angle 0 up
   and turning to the outside; rim, glass and glint colours; inner = where the glass starts;
   x = middle of a lens; arm = thickness of the arms */
var EYE=1.462;
function face(x,y,z){return [x,y,.488-.75*x*x+(z||0)];} /* bent around the face, clear of the eyes */
function glasses(o){
  var parts=[],n=o.n||40,X=o.x||.142;
  [-1,1].forEach(function(m){
    var at=function(k,z){return function(a){var s=o.shape(a*m);return face(m*(X+s[0]*k),EYE+s[1]*k,z);};};
    var ring=function(rows,hex){parts.push(cloth(rows,function(r,a){return at(r[0],r[1])(a);},hex,{n:n}));};
    ring([[.001,0],[.5,.002],[o.inner+.02,0]],function(j,a){return typeof o.glass==='string'?o.glass:o.glass(j,a);});
    ring([[o.inner,-.006],[o.inner,.012],[(1+o.inner)/2,.018],[1,.012],[1,-.012]],o.rim);
    /* light on the glass: two slanted strokes */
    [[-.022,.013],[.012,.006]].forEach(function(g){
      parts.push(cloth([[-1],[1]],function(r,t){var y=t*.036*(o.shine||1);return face(m*X+g[0]+y*.55+r[0]*g[1]*.6,EYE+.006+y,.0045);},o.glint,{from:-1,to:1,n:3}));});
    /* arm, along the hood to where an ear would be */
    var y0=EYE+(o.armY||.03),e=o.shape(Math.PI/2),from=face(m*(X+e[0]*.95),y0,-.004);
    parts.push(cloth([[-1,0],[-1,1],[1,1],[1,0],[-1,0]],function(r,t){
      var h=hood([y0,.012+r[1]*.014],m*lerp(.72,1.62,t)),k=clamp(t*5,0,1);
      return [lerp(from[0],h[0],k),y0+r[0]*(o.arm||.012),lerp(from[2]+r[1]*.01,h[2],k)];
    },o.rim,{from:m>0?0:1,to:m>0?1:0,n:20}));
  });
  /* bridge over the nose */
  var bx=X+o.shape(-Math.PI/2)[0]*.94;
  parts.push(cloth([[-1,.004],[-1,.014],[1,.014],[1,.004]],function(r,t){return face(t*bx,EYE+(o.bridge||.02)+.012*(1-t*t)+r[0]*(o.arm||.012),r[1]);},o.rim,{from:-1,to:1,n:8}));
  return [{at:'neck',geo:join(parts)}];
}
/* thin gold wire around pink glass */
export function roundshades(){
  return glasses({shape:function(a){return [Math.sin(a)*.108,Math.cos(a)*.108];},inner:.86,rim:GOLD,glass:function(j){return j?'#c2557f':'#d5698f';},glint:'#ffd0de',arm:.008,bridge:.03});
}
/* thick black frames, wide at the top */
export function blackshades(){
  return glasses({shape:function(a){
    var s=Math.sin(a),c=Math.cos(a),k=Math.pow(Math.pow(Math.abs(s),4)+Math.pow(Math.abs(c),4),-.25);
    s*=k;c*=k;return [s*(.112+.018*c)+(s>0&&c>0?.012*s*c:0),c*.094+(s>0&&c>0?.016*s*c:0)];
  },inner:.8,rim:'#17151f',glass:'#2b3a55',glint:'#9fb6dc',arm:.018,bridge:.035,armY:.045,shine:.8});
}
/* flames lick up from the frames */
export function flameshades(){
  var F=[[-1.35,.03],[-.75,.075],[-.1,.115],[.55,.10],[1.1,.07]];
  return glasses({n:96,shape:function(a){
    a=Math.atan2(Math.sin(a),Math.cos(a));
    var r=.098;F.forEach(function(f){var d=Math.abs(a-f[0])/.3;if(d<1)r+=f[1]*Math.pow(1-d,1.5);});
    /* tongues lean outwards, as if blown back */
    return [Math.sin(a)*r+(r-.098)*.35,Math.cos(a)*r];
  },inner:.72,rim:function(j,a){return j===3?'#c92a1e':j===2?'#ff8a1f':'#ffc62e';},glass:'#3a1420',glint:'#ff9d6b',arm:.013,bridge:.02,shine:.75});
}
/* golden stars */
export function starshades(){
  return glasses({n:60,x:.15,shape:function(a){
    var t=((a/(Math.PI*2/5))%1+1)%1,k=Math.abs(t-.5)*2; /* 1 on a point, 0 between two */
    var R=.16,r=.094,h=Math.PI/5,b=(1-k)*h; /* a straight edge from point to notch */
    var q=R*r*Math.sin(h)/(R*Math.sin(b)+r*Math.sin(h-b));
    return [Math.sin(a)*q,Math.cos(a)*q];
  },inner:.76,rim:GOLD,glass:'#3b2a6e',glint:'#b7a2ff',arm:.012,bridge:0,armY:.012,shine:.62});
}
