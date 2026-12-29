/* party2p — audio module: sound effects and the output they share with music.js */

export const A={ctx:null,master:null,music:null,sfxBus:null,muted:false,volume:.4,musicVol:1,sfxVol:1,
  init:function(){
    if(this.ctx)return;
    var AC=window.AudioContext||window.webkitAudioContext; if(!AC)return;
    this.ctx=new AC();
    this.master=this.ctx.createGain(); this.master.gain.value=this.level(); this.master.connect(this.ctx.destination);
    this.music=this.ctx.createGain(); this.music.gain.value=this.musicVol*this.musicVol; this.music.connect(this.master);
    this.sfxBus=this.ctx.createGain(); this.sfxBus.gain.value=.5*this.sfxVol*this.sfxVol; this.sfxBus.connect(this.master);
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
    o.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t+d+.02);
  },
  noise:function(d,decay,lp,gain){
    if(!this.ctx||this.muted)return;
    var n=Math.floor(this.ctx.sampleRate*d),buf=this.ctx.createBuffer(1,n,this.ctx.sampleRate),ch=buf.getChannelData(0),last=0;
    for(var i=0;i<n;i++){last=last*.7+(Math.random()*2-1)*.3;ch[i]=last*Math.exp(-decay*i/n);}
    var s=this.ctx.createBufferSource();s.buffer=buf;
    var f=this.ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=lp;
    var g=this.ctx.createGain();g.gain.value=gain;
    s.connect(f);f.connect(g);g.connect(this.sfxBus);s.start(this.ctx.currentTime);
  },
  /* a gunshot, or a swing for no gun; vol falls with distance */
  gun:function(g,vol){
    if(!this.ctx||this.muted)return;
    if(!g){this.noise(.12,9,900,.3*vol);return;}
    var s={pistol:[.16,9,2600,.75,210],shotgun:[.42,6,1700,1.1,95],rifle:[.14,9,3200,.7,170],sniper:[.6,5,2300,1.15,75]}[g];
    this.noise(s[0],s[1],s[2]*(.35+.65*vol),s[3]*vol);
    this.tone(s[4],s[0]*.7,'triangle',-s[4]*.6,0,.45*vol);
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
      case 'hit':this.tone(1500,.05,'square',0,0,.28);break;
      case 'headshot':this.tone(1900,.06,'square',0,0,.32);this.tone(2500,.1,'sine',0,0,.3);break;
      case 'hurt':this.noise(.14,9,500,.6);this.tone(150,.12,'sine',-50,0,.4);break;
      case 'empty':this.tone(300,.04,'square',0,0,.25);break;
      case 'reload':this.noise(.06,12,2200,.35);setTimeout(function(){self.noise(.07,12,1500,.4);},260);break;
      case 'pickup':this.tone(620,.07,'sine',200,0,.35);setTimeout(function(){self.tone(930,.1,'sine',0,0,.3);},70);break;
      case 'switch':this.tone(1200,.07,'sine',-200,18,.3);break;
    }
  }
};
