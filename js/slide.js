/* party2p — crouch and slide (C, or the CROUCH button), in every gamemode
   Crouching at a run turns into a slide: a burst of speed in a straight line that runs out
   into a crouch. A jump ends it. p.cr says which: 0 standing, 1 crouched, 2 sliding.
   Last man standing has the long, free slide. Everywhere else it is a quick lunge that you pay
   back, so that it is never the fastest way to travel, nor a way over a gap:
     - you cannot sprint for `cd` seconds after it, which costs a little more than it gave. They
       only count while you move, or waiting (for a green light, for a platform) would pay it off
     - it ends as soon as your feet leave the ground, so a jump out of it lands a little shorter
   Change the numbers and check that with crouch-slide/tests/fair.js (project files). */
import {SPD} from './constants.js';
import {G,ME,me,players} from './state.js';
import {burst} from './confetti.js';
import {soundBy} from './ears.js';
import {A} from './audio.js';
import {hiddenFrom} from './royale.js';

const TIME=.75,                             /* seconds a slide lasts */
      /* top, end = speed at the start and the end, as a share of the walking speed (a sprint is
         1.18); cd = seconds before the next one, from when the slide ends, however it ends */
      FREE={top:1.9,end:.75,cd:.35},
      FAIR={top:1.7,end:.7,cd:.7};
function kind(){return G.mode==='royale'?FREE:FAIR;}
/* stunned by a rock, flung by a bar, shoved, or thrown by a pad */
function helpless(p){return p.stunT>0||p.tum>0||p.daze>0||p.fly>0;}

/* want = crouch is held, run = at a sprint, wx/wz = where to. Returns the speed as a share of
   the walking speed, or 0 to leave it as it is; while sliding, the direction is p.slx, p.slz. */
export function crouchStep(p,dt,want,run,wx,wz,jump){
  var s=kind(),fair=s===FAIR;
  if(p.slT<=0)p.slCd-=fair?dt*Math.min(1,p.speed/SPD):dt;
  if(!want){p.cr=0;p.slT=0;p.slArm=true;return 0;}
  if(p.slT>0){
    p.slT-=dt;
    if(jump&&p.grounded||fair&&(jump||!p.grounded||helpless(p)))p.slT=0;
    if(p.slT>0)return s.end+(s.top-s.end)*p.slT/TIME;
  }else if(p.slArm&&p.grounded){       /* pressed in the air: slides on landing */
    p.slArm=false;
    if(run&&p.slCd<=0&&(wx||wz)&&!(fair&&(jump||helpless(p)))){
      var l=Math.hypot(wx,wz);p.slx=wx/l;p.slz=wz/l;p.slT=TIME;p.slCd=s.cd;p.cr=2;
      return s.top;
    }
  }
  p.cr=1;
  return p.grounded?.5:0;
}
/* just slid: no sprinting yet */
export function tired(p){return kind()===FAIR&&p.slT<=0&&p.slCd>0;}

/* every machine, each step of play: dust and a sound when somebody starts to slide */
export function slideTick(){
  players.forEach(function(p){
    if(p.cr===2&&!p.wasSlide&&p.alive&&!p.spec)slideFx(p);
    p.wasSlide=p.cr===2;
  });
}
function slideFx(p){
  if(G.mode==='royale'&&p.id!==ME&&hiddenFrom(p,me()||p))return;
  burst(p.x,p.y+.1,p.z,7,'#cdbfa6',1.8,1.6);
  soundBy(p,22,function(){A.sfx('slide');});
}
