/* party2p — what a gunshot sounds like, worked out sample by sample.
   A shot is a crack (bright, over in a blink), a blast (noise that turns dull as it dies),
   a thump (a falling low note), the clack of the gun itself, and a tail that rolls over the
   island. The crack and blast are overdriven, which is what makes it harsh. A silencer takes
   the crack, the overdrive and nearly all of the tail away and leaves a puff and the clack.
   audio.js keeps what this returns, so each sound is made once. */
/* seconds and shares: len; crack [level, time]; blast [level, time, start Hz, end Hz];
   thump [level, time, from Hz, to Hz]; clack [level, at, Hz]; tail [level, time, Hz];
   drive = how hard it is overdriven; out = how loud it ends up */
const LOUD={
  pistol: {len:.55,crack:[1.6,.011],blast:[1.5,.03,9500,1300],thump:[.6,.045,230,75],clack:[.1,.055,2900],tail:[.13,.13,2000],drive:3.4,out:.85},
  shotgun:{len:1.1,crack:[1.6,.018],blast:[1.9,.07,7500,600],thump:[.85,.08,150,42],clack:[.09,.36,1700], tail:[.24,.24,1200], drive:4.4,out:1.1},
  rifle:  {len:.6, crack:[2.0,.01],blast:[1.5,.026,11000,1500],thump:[.6,.04,190,66],clack:[.1,.045,3400],tail:[.14,.14,2200],drive:4,out:.85},
  sniper: {len:1.6,crack:[2.4,.02],blast:[1.9,.06,10500,800],thump:[.8,.09,140,38],clack:[.07,.5,2100],  tail:[.28,.38,1500], drive:5,out:1.2}
};
const QUIET={
  pistol: {len:.22,crack:[0,.01],blast:[.6,.022,3000,700],thump:[.4,.025,170,80],clack:[.3,.04,2900],tail:[.02,.05,900],drive:0,out:.2},
  shotgun:{len:.45,crack:[0,.01],blast:[.9,.045,2400,400],thump:[.7,.05,120,48],clack:[.15,.36,1700],tail:[.05,.1,700],drive:0,out:.32},
  rifle:  {len:.22,crack:[0,.01],blast:[.6,.02,3400,800], thump:[.4,.022,160,75],clack:[.3,.035,3400],tail:[.02,.05,900],drive:0,out:.2},
  sniper: {len:.4, crack:[0,.01],blast:[.8,.04,2800,450],thump:[.7,.045,130,50],clack:[.15,.2,2100],tail:[.05,.1,700],drive:0,out:.3}
};
/* the samples of one shot, at `rate` samples a second */
export function gunshot(g,quiet,rate){
  var s=quiet&&QUIET[g]||LOUD[g],n=Math.floor(s.len*rate),o=new Float32Array(n);
  var a=0,b=0,hp=0,tl=0,ph=0,top=0,dt=1/rate,i;
  function low(hz){return 1-Math.exp(-6.283*hz/rate);}
  var kt=low(s.tail[2]),kh=low(2200);
  for(i=0;i<n;i++){
    var t=i*dt,w=Math.random()*2-1,v,e=Math.exp(-t/s.blast[1]);
    hp+=kh*(w-hp);v=s.crack[0]*(w-hp)*Math.exp(-t/s.crack[1]);
    var k=low(s.blast[3]+(s.blast[2]-s.blast[3])*e);a+=k*(w-a);b+=k*(a-b);v+=s.blast[0]*1.9*b*e;
    if(s.drive)v=Math.tanh(v*s.drive);     /* before the thump, which would smother the crackle */
    ph+=6.283*dt*(s.thump[3]+(s.thump[2]-s.thump[3])*Math.exp(-t/(s.thump[1]*.5)));
    v+=s.thump[0]*Math.sin(ph)*Math.exp(-t/s.thump[1]);
    var c=t-s.clack[1];if(c>0)v+=s.clack[0]*(Math.sin(6.283*s.clack[2]*c)+.6*Math.sin(9.613*s.clack[2]*c)+.5*w)*Math.exp(-c/.007);
    /* the tail comes up just behind the blast */
    tl+=kt*(Math.random()*2-1-tl);v+=s.tail[0]*3*tl*(1-Math.exp(-t/.02))*Math.exp(-t/s.tail[1]);
    v*=Math.min(1,t/.0004,(n-1-i)*dt/.02);
    o[i]=v;top=Math.max(top,Math.abs(v));
  }
  for(i=0;i<n;i++)o[i]*=s.out/top;
  return o;
}
