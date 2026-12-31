/* party2p — what a gunshot sounds like, worked out sample by sample.
   A shot is a crack (bright, over in a blink), a blast (noise that turns dull as it dies),
   a thump (a falling low note), the clack of the gun itself, and a tail that rolls over the
   island. The crack and blast are overdriven, which is what makes it harsh. With a
   silencer it is something else: a short sharp hiss, "ts", see QUIET.
   audio.js keeps what this returns, so each sound is made once. */
/* seconds and shares: len; crack [level, time]; blast [level, time, start Hz, end Hz];
   thump [level, time, from Hz, to Hz]; clack [level, at, Hz]; tail [level, time, Hz];
   drive = how hard it is overdriven; out = how loud it ends up */
const LOUD={
  pistol: {len:.55,crack:[1.6,.011],blast:[1.5,.03,9500,1300],thump:[.6,.045,230,75],clack:[.1,.055,2900],tail:[.13,.13,2000],drive:3.4,out:.85},
  shotgun:{len:1.1,crack:[1.6,.018],blast:[1.9,.07,7500,600],thump:[.85,.08,150,42],clack:[.09,.36,1700], tail:[.24,.24,1200], drive:4.4,out:1.1},
  rifle:  {len:.6, crack:[2.0,.01],blast:[1.5,.026,11000,1500],thump:[.6,.04,190,66],clack:[.1,.045,3400],tail:[.14,.14,2200],drive:4,out:.85},
  sniper: {len:1.6,crack:[2.4,.02],blast:[1.9,.06,10500,800],thump:[.8,.09,140,38],clack:[.07,.5,2100],  tail:[.28,.38,1500], drive:5,out:1.2},
  battle: {len:1.2, crack:[2.4,.018],blast:[2.1,.06,10000,900],thump:[.9,.075,155,45],clack:[.09,.1,2500],tail:[.27,.27,1700],drive:5.2,out:1.45},
  smg:    {len:.36,crack:[1.7,.007],blast:[1.3,.017,10500,1900],thump:[.5,.026,235,95],clack:[.12,.028,3900],tail:[.08,.08,2500],drive:3.6,out:.72}
};
/* Silenced: "ts ts ts" (Josh), sharp and bright, not muffled, and never close to silent.
   hiss [time it takes to die, lowest Hz, highest Hz]; body = a touch of low note under it, or
   it sounds like a spray can; clack [level, at, Hz]; out = how loud */
const QUIET={
  pistol: {len:.16,hiss:[.026,2500,8000],body:.10,clack:[.10,.05,4200],out:1.16},
  shotgun:{len:.45,hiss:[.05,2000,7000], body:.20,clack:[.07,.36,2400],out:1.16},
  rifle:  {len:.14,hiss:[.022,2900,9000],body:.08,clack:[.10,.042,4800],out:1.23},
  sniper: {len:.4, hiss:[.055,2200,7500],  body:.18,clack:[.07,.25,3000],out:1.23},
  battle: {len:.2, hiss:[.032,2300,7800],body:.13,clack:[.10,.06,3800],out:1.28},
  smg:    {len:.12,hiss:[.017,3100,9500],body:.07,clack:[.09,.032,4800],out:1.04}
};
/* Everything that dies away is multiplied by the same bit less each sample: that is Math.exp of
   the time, without working it out anew 48000 times a second. t = seconds it takes to die */
function fade(t,rate){return Math.exp(-1/(t*rate));}
function silencedShot(s,rate){
  var n=Math.floor(s.len*rate),o=new Float32Array(n),a=0,b=0,c=0,top=0,i;
  function low(hz){return 1-Math.exp(-6.283*hz/rate);}
  var kl=low(s.hiss[1]),kh=low(s.hiss[2]);
  for(i=0;i<n;i++){
    var t=i/rate,w=Math.random()*2-1,v;
    /* noise without its low half, twice over, and without the very top; the "t" is its first
       two milliseconds, much harder than the "s" after it */
    a+=kl*(w-a);v=w-a;b+=kl*(v-b);v-=b;c+=kh*(v-c);
    v=Math.tanh(c*(1.6*Math.exp(-t/s.hiss[0])+2.2*Math.exp(-t/.002)));
    v+=s.body*Math.sin(6.283*170*t)*Math.exp(-t/.018);
    var d=t-s.clack[1];if(d>0)v+=s.clack[0]*(Math.sin(6.283*s.clack[2]*d)+w)*Math.exp(-d/.005);
    v*=Math.min(1,t/.0003,(n-1-i)/rate/.01);
    o[i]=v;top=Math.max(top,Math.abs(v));
  }
  for(i=0;i<n;i++)o[i]*=s.out/top;
  return o;
}
/* the samples of one shot, at `rate` samples a second */
export function gunshot(g,quiet,rate){
  if(quiet&&QUIET[g])return silencedShot(QUIET[g],rate);
  var s=LOUD[g],n=Math.floor(s.len*rate),o=new Float32Array(n);
  var a=0,b=0,hp=0,tl=0,ph=0,top=0,dt=1/rate,i;
  function low(hz){return 1-Math.exp(-6.283*hz/rate);}
  var kt=low(s.tail[2]),kh=low(2200),e=1,cr=1,pt=1,th=1,up=1,tr=1,ck=0;
  var eF=fade(s.blast[1],rate),crF=fade(s.crack[1],rate),ptF=fade(s.thump[1]*.5,rate),thF=fade(s.thump[1],rate),upF=fade(.02,rate),trF=fade(s.tail[1],rate),ckF=fade(.007,rate);
  for(i=0;i<n;i++){
    var t=i*dt,w=Math.random()*2-1,v=0;
    if(e>1e-6){                            /* after that there is nothing left to hear of these two */
      hp+=kh*(w-hp);v=s.crack[0]*(w-hp)*cr;
      var k=low(s.blast[3]+(s.blast[2]-s.blast[3])*e);a+=k*(w-a);b+=k*(a-b);v+=s.blast[0]*1.9*b*e;
      if(s.drive)v=Math.tanh(v*s.drive);   /* before the thump, which would smother the crackle */
    }
    ph+=6.283*dt*(s.thump[3]+(s.thump[2]-s.thump[3])*pt);
    v+=s.thump[0]*Math.sin(ph)*th;
    var c=t-s.clack[1];if(c>0){ck=ck?ck*ckF:Math.exp(-c/.007);if(ck>1e-7)v+=s.clack[0]*(Math.sin(6.283*s.clack[2]*c)+.6*Math.sin(9.613*s.clack[2]*c)+.5*w)*ck;}
    /* the tail comes up just behind the blast */
    tl+=kt*(Math.random()*2-1-tl);v+=s.tail[0]*3*tl*(1-up)*tr;
    e*=eF;cr*=crF;pt*=ptF;th*=thF;up*=upF;tr*=trF;
    v*=Math.min(1,t/.0004,(n-1-i)*dt/.02);
    o[i]=v;top=Math.max(top,Math.abs(v));
  }
  for(i=0;i<n;i++)o[i]*=s.out/top;
  return o;
}
