/* party2p — audio module (split from the original single-file build) */

export const A={ctx:null,master:null,music:null,sfxBus:null,muted:false,step:0,nextT:0,timer:null,
  init:function(){
    if(this.ctx)return;
    var AC=window.AudioContext||window.webkitAudioContext; if(!AC)return;
    this.ctx=new AC();
    this.master=this.ctx.createGain(); this.master.gain.value=this.muted?0:1; this.master.connect(this.ctx.destination);
    this.music=this.ctx.createGain(); this.music.gain.value=.17; this.music.connect(this.master);
    this.sfxBus=this.ctx.createGain(); this.sfxBus.gain.value=.5; this.sfxBus.connect(this.master);
    this.nextT=this.ctx.currentTime+.08;
    var self=this; this.timer=setInterval(function(){self.schedule();},60);
  },
  resume:function(){ if(this.ctx&&this.ctx.state==='suspended')this.ctx.resume(); },
  toggle:function(){ this.muted=!this.muted; if(this.master)this.master.gain.setTargetAtTime(this.muted?0:1,this.ctx.currentTime,.02); return this.muted; },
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
  at:function(when,f,d,type,gain){
    var o=this.ctx.createOscillator(),g=this.ctx.createGain();
    o.type=type;o.frequency.setValueAtTime(f,when);
    g.gain.setValueAtTime(0,when);g.gain.linearRampToValueAtTime(gain,when+.008);
    g.gain.exponentialRampToValueAtTime(.0008,when+d);
    o.connect(g);g.connect(this.music);o.start(when);o.stop(when+d+.02);
  },
  hat:function(when,gain){
    var n=Math.floor(this.ctx.sampleRate*.035),buf=this.ctx.createBuffer(1,n,this.ctx.sampleRate),ch=buf.getChannelData(0);
    for(var i=0;i<n;i++)ch[i]=(Math.random()*2-1)*Math.exp(-40*i/n);
    var s=this.ctx.createBufferSource();s.buffer=buf;
    var f=this.ctx.createBiquadFilter();f.type='highpass';f.frequency.value=6000;
    var g=this.ctx.createGain();g.gain.value=gain;
    s.connect(f);f.connect(g);g.connect(this.music);s.start(when);
  },
  schedule:function(){
    if(!this.ctx)return;
    if(this.muted){this.nextT=Math.max(this.nextT,this.ctx.currentTime+.05);return;}
    var LEAD=[523,0,659,784,0,659,523,0,440,0,523,659,0,587,523,0];
    var BASS=[131,0,131,0,165,0,165,0,110,0,110,0,147,0,147,0];
    while(this.nextT<this.ctx.currentTime+.18){
      var i=this.step%16,bar=(this.step/16)|0;
      if(LEAD[i])this.at(this.nextT,LEAD[i]*(bar%4===3?1.5:1),.21,'square',.10);
      if(BASS[i])this.at(this.nextT,BASS[i],.23,'triangle',.16);
      if(i%2===0)this.hat(this.nextT,i%4===0?.09:.05);
      this.nextT+=.25;this.step++;
    }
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
      case 'land':this.noise(.08,20,600,.18);break;
      case 'splash':this.noise(.3,8,700,.6);this.tone(160,.3,'sine',-60,6,.4);break;
      case 'dead':this.tone(300,.5,'square',-160,4,.45);this.noise(.4,7,500,.4);break;
      case 'switch':this.tone(1200,.07,'sine',-200,18,.3);break;
    }
  }
};
