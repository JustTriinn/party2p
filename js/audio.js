/* party2p — audio module: sound effects and the output they share with music.js */
import {gunshot} from './gunshot.js';

export const A={ctx:null,master:null,music:null,sfxBus:null,gunBus:null,to:null,shots:{},muted:false,volume:.4,musicVol:1,sfxVol:1,
  init:function(){
    if(this.ctx)return;
    var AC=window.AudioContext||window.webkitAudioContext; if(!AC)return;
    this.ctx=new AC();
    this.master=this.ctx.createGain(); this.master.gain.value=this.level(); this.master.connect(this.ctx.destination);
    this.music=this.ctx.createGain(); this.music.gain.value=this.musicVol*this.musicVol; this.music.connect(this.master);
    this.sfxBus=this.ctx.createGain(); this.sfxBus.gain.value=.5*this.sfxVol*this.sfxVol; this.sfxBus.connect(this.master);
    /* guns are the loudest thing there is. All of them go through one soft limit, so that a
       firefight gets rougher instead of clipping: 1/4 because the curve covers -4 to 4 */
    var c=new Float32Array(1025),sh=this.ctx.createWaveShaper(),out=this.ctx.createGain();
    for(var i=0;i<1025;i++)c[i]=Math.tanh((i/512-1)*4);
    this.gunBus=this.ctx.createGain();this.gunBus.gain.value=.25;sh.curve=c;out.gain.value=1.7;
    this.gunBus.connect(sh);sh.connect(out);out.connect(this.sfxBus);
    /* the browser fetches its data for sound from all sides on first use */
    this.ctx.createPanner().panningModel='HRTF';
  },
  /* everything play() makes comes from one side: h = what hear() in ears.js says of the spot */
  at:function(h,play,guns){
    var f=this.ctx.createBiquadFilter(),g=this.ctx.createGain(),p=this.ctx.createPanner();
    f.type='lowpass';f.Q.value=.5;f.frequency.value=Math.min(h.cut,this.ctx.sampleRate*.45);g.gain.value=h.vol;
    p.panningModel=h.hrtf?'HRTF':'equalpower';p.rolloffFactor=0;   /* the distance is in vol already */
    p.setPosition(h.x,h.y,h.z);
    var out=guns?this.gunBus:this.sfxBus;f.connect(g);g.connect(p);
    /* a little more to the side than in real life, so that it is clear on speakers too */
    if(this.ctx.createStereoPanner){var s=this.ctx.createStereoPanner();s.pan.value=h.x*.5;p.connect(s);p=s;}
    p.connect(out);
    var was=this.to;this.to=f;
    try{play();}finally{this.to=was;}
  },
  /* the second half of a sound, from the same side as the first */
  later:function(f,ms){
    var self=this,to=this.to;
    setTimeout(function(){var was=self.to;self.to=to;try{f();}finally{self.to=was;}},ms);
  },
  resume:function(){ if(this.ctx&&this.ctx.state==='suspended')this.ctx.resume(); },
  /* squared, so half way along the slider also sounds like half */
  level:function(){ return this.muted?0:this.volume*this.volume; },
  apply:function(){
    if(!this.master)return;
    var t=this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.level(),t,.02);
    this.music.gain.setTargetAtTime(this.musicVol*this.musicVol,t,.02);
    this.sfxBus.gain.setTargetAtTime(.5*this.sfxVol*this.sfxVol,t,.02);
  },
  tone:function(f,d,type,slide,decay,gain){
    if(!this.ctx||this.muted)return;
    var t=this.ctx.currentTime,o=this.ctx.createOscillator(),g=this.ctx.createGain();
    o.type=type||'square'; o.frequency.setValueAtTime(f,t);
    if(slide)o.frequency.linearRampToValueAtTime(Math.max(30,f+slide),t+d);
    g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(gain||.4,t+.006);
    g.gain.exponentialRampToValueAtTime(.0008,t+d);
    o.connect(g); g.connect(this.to||this.sfxBus); o.start(t); o.stop(t+d+.02);
  },
  noise:function(d,decay,lp,gain){
    if(!this.ctx||this.muted)return;
    var n=Math.floor(this.ctx.sampleRate*d),buf=this.ctx.createBuffer(1,n,this.ctx.sampleRate),ch=buf.getChannelData(0),last=0;
    for(var i=0;i<n;i++){last=last*.7+(Math.random()*2-1)*.3;ch[i]=last*Math.exp(-decay*i/n);}
    var s=this.ctx.createBufferSource();s.buffer=buf;
    var f=this.ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=lp;
    var g=this.ctx.createGain();g.gain.value=gain;
    s.connect(f);f.connect(g);g.connect(this.to||this.sfxBus);s.start(this.ctx.currentTime);
  },
  /* the sound of a gun, made the first time it is asked for (js/gunshot.js) */
  shot:function(g,quiet){
    var k=g+(quiet?'-q':'');
    if(!this.shots[k]){
      var d=gunshot(g,quiet,this.ctx.sampleRate);
      this.shots[k]=this.ctx.createBuffer(1,d.length,this.ctx.sampleRate);
      this.shots[k].getChannelData(0).set(d);
    }
    return this.shots[k];
  },
  /* make them all before the first one is fired, one at a time so no frame is late */
  loadGuns:function(){
    var self=this;
    ['pistol','shotgun','rifle','sniper','battle','smg','pistol-q','shotgun-q','rifle-q','sniper-q','battle-q','smg-q'].forEach(function(k,i){
      setTimeout(function(){if(self.ctx)self.shot(k.replace('-q',''),k.endsWith('-q'));},300+i*150);
    });
  },
  /* a gunshot, or a swing for no gun; quiet = through a silencer */
  gun:function(g,quiet){
    if(!this.ctx||this.muted)return;
    if(!g){this.noise(.12,9,900,.3);return;}
    var s=this.ctx.createBufferSource();
    s.buffer=this.shot(g,quiet);s.playbackRate.value=.95+Math.random()*.1;
    s.connect(this.to||this.gunBus);s.start();
  },
  sfx:function(k){
    if(!this.ctx||this.muted)return;
    var self=this;
    switch(k){
      case 'click':this.tone(880,.06,'square',0,30,.35);break;
      case 'count':this.tone(660,.11,'square',0,14,.5);break;
      case 'go':this.tone(880,.24,'square',620,6,.5);this.tone(1320,.24,'sine',0,8,.35);break;
      case 'crumble':this.noise(.2,11,900,.55);break;
      case 'pop':this.tone(420,.15,'sine',900,12,.5);break;
      case 'tag':this.tone(990,.09,'square',0,18,.45);this.tone(1480,.13,'square',0,10,.35);break;
      case 'boom':this.noise(.55,5,1600,.9);this.tone(90,.5,'sine',0,5,.7);break;
      case 'warn':this.tone(520,.1,'square',0,12,.4);setTimeout(function(){self.tone(520,.1,'square',0,12,.4);},130);break;
      case 'freeze':this.tone(300,.28,'square',-90,7,.45);break;
      case 'finish':this.tone(1040,.13,'sine',0,8,.45);this.tone(1560,.22,'sine',0,6,.32);break;
      case 'join':this.tone(700,.1,'sine',320,14,.4);break;
      case 'lose':this.tone(440,.36,'square',-210,5,.4);break;
      case 'win':[523,659,784,1046].forEach(function(f,i){setTimeout(function(){self.tone(f,i===3?.34:.14,'square',0,5,.45);},i*130);});break;
      case 'jump':this.tone(520,.09,'sine',260,16,.22);break;
      case 'slide':this.noise(.45,4,1100,.32);break;
      case 'land':this.noise(.08,20,600,.18);break;
      case 'splash':this.noise(.3,8,700,.6);this.tone(160,.3,'sine',-60,6,.4);break;
      case 'dead':this.tone(300,.5,'square',-160,4,.45);this.noise(.4,7,500,.4);break;
      case 'bonk':this.tone(210,.2,'triangle',-120,6,.8);this.tone(640,.1,'sine',-300,10,.4);break;
      case 'thud':this.tone(165,.13,'triangle',-80,0,.5);this.noise(.06,14,900,.3);break;   /* two others bumping */
      case 'ko':this.noise(.22,7,900,.7);this.tone(120,.3,'sine',-70,0,.7);break;            /* under 'dead', for who is out */
      case 'kill':this.later(function(){self.tone(880,.08,'triangle',0,0,.4);},90);this.later(function(){self.tone(1320,.16,'triangle',0,0,.4);},165);break;
      case 'caught':this.tone(1500,.22,'sawtooth',-1250,0,.24);this.noise(.16,9,2400,.35);break;
      case 'drop':this.tone(520,.34,'sine',-400,0,.45);break;
      case 'safe':this.tone(784,.09,'sine',0,0,.28);this.later(function(){self.tone(1175,.14,'sine',0,0,.26);},80);break;
      case 'round':this.tone(523,.13,'triangle',0,0,.45);this.later(function(){self.tone(784,.28,'triangle',0,0,.45);},140);break;   /* somebody else won */
      case 'hit':this.tone(1500,.05,'square',0,0,.28);break;
      /* these two come right after my own shot: a moment later and louder, or it drowns them */
      case 'gunhit':setTimeout(function(){self.tone(1500,.06,'square',0,0,.6);},45);break;
      case 'headshot':setTimeout(function(){self.tone(1900,.07,'square',0,0,.65);self.tone(2500,.12,'sine',0,0,.6);},45);break;
      case 'hurt':this.noise(.14,9,500,.6);this.tone(150,.12,'sine',-50,0,.4);break;
      case 'swing':this.noise(.16,7,1300,.4);break;   /* the stock of a gun through the air, and against someone */
      case 'stock':this.noise(.1,12,1500,.7);this.tone(170,.14,'triangle',-90,0,.7);break;
      case 'empty':this.tone(300,.04,'square',0,0,.25);break;
      case 'reload':this.noise(.06,12,2200,.35);this.later(function(){self.noise(.07,12,1500,.4);},260);break;
      case 'pickup':this.tone(620,.07,'sine',200,0,.35);this.later(function(){self.tone(930,.1,'sine',0,0,.3);},70);break;
      case 'switch':this.tone(1200,.07,'sine',-200,18,.3);break;
    }
  }
};
