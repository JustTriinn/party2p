/* party2p — the tunnels under the Hot Potato map
   Only for rounds with more than UNDER_MIN players and bots (Josh, 2026-12-28). Stairwells
   in open ground lead DEEP metres down to corridors, which all meet in one chamber with a
   pillar in the middle to run around. Like the rest of the layout it grows from the seeded
   rng alone. dig() fills in:
     m.floor  -DEEP       the lowest floor; 0 on a map without tunnels
     m.open   per 1 m cell: 0 earth, 1 dug out, 2 stairwell (no ground above it)
     m.holes  {x,z,w,d,s} stairwells, s = side the stairs lead down to
     m.rooms  lamps, and boxes of kind 'earth' (walls down there) and 'slab' (the ground,
              which is their ceiling) in m.boxes, stairs in m.ramps */
export const DEEP=3,CRUST=.4;                   /* depth of the floor; how thick the ground is above */
const LEN=5,WIDE=3;                             /* a stairwell, and the width of a corridor */
export const SIDES=[[1,0],[0,1],[-1,0],[0,-1]];  /* +x, +z, -x, -z */

/* no ground at (x,z), or closer than gap to such a place? */
export function nearHole(m,x,z,gap){
  return m.holes.some(function(o){return Math.abs(x-o.x)<o.w/2+gap&&Math.abs(z-o.z)<o.d/2+gap;});
}
/* free(rect) = nothing stands on this ground; take(rect) = keep it free from now on */
export function dig(m,int,free,take,want,room){
  var h=m.half,N=2*h,lim=h-2,open=new Uint8Array(N*N),i,j,k,t,s;
  var holes=[];
  for(t=0;t<500&&holes.length<want;t++){
    s=int(0,3);
    var u=SIDES[s],w=u[0]?LEN:WIDE,d=u[0]?WIDE:LEN,x=int(-lim,lim-w),z=int(-lim,lim-d),r=[x,z,x+w,z+d];
    var o={x:x+w/2,z:z+d/2,w:w,d:d,s:s},far=h*(t<250?1:.75);
    if(holes.some(function(q){return Math.hypot(q.x-o.x,q.z-o.z)<far;})||!free(r))continue;
    holes.push(o);
  }
  if(holes.length<want)return false;
  holes.forEach(function(o){
    take([o.x-o.w/2,o.z-o.d/2,o.x+o.w/2,o.z+o.d/2]);
    for(j=o.z-o.d/2;j<o.z+o.d/2;j++)for(i=o.x-o.w/2;i<o.x+o.w/2;i++)open[(j+h)*N+i+h]=2;
  });
  /* where the middle of a corridor cannot go: earth must stay between it and a stairwell */
  var shut=new Uint8Array(N*N);
  for(j=0;j<N;j++)for(i=0;i<N;i++){
    var bad=i<2||j<2||i>N-3||j>N-3;
    for(var a=-2;a<=2&&!bad;a++)for(var b=-2;b<=2;b++)if(open[(j+b)*N+i+a]===2){bad=true;break;}
    shut[j*N+i]=bad?1:0;
  }
  /* ---- the chamber, somewhere near the middle ---- */
  var c=null,span=Math.floor(h*.35),half=(room-1)/2;
  for(t=0;t<60&&!c;t++){
    i=h+int(-span,span);j=h+int(-span,span);
    if(holes.every(function(o){return Math.abs(i+.5-h-o.x)>o.w/2+half+2.5||Math.abs(j+.5-h-o.z)>o.d/2+half+2.5;}))c=[i,j];
  }
  if(!c)return false;
  function carve(i,j,r){for(var b=-r;b<=r;b++)for(var a=-r;a<=r;a++)if(!open[(j+b)*N+i+a])open[(j+b)*N+i+a]=1;}
  carve(c[0],c[1],half);
  /* ---- a corridor from the foot of every stair to the chamber, with few turns ---- */
  m.lamps=[];
  for(k=0;k<holes.length;k++){
    var e=holes[k],v=SIDES[e.s],path=route(Math.floor(e.x+v[0]*(LEN/2+1.5)+h),Math.floor(e.z+v[1]*(LEN/2+1.5)+h),e.s);
    if(!path)return false;
    path.forEach(function(q,n){carve(q[0],q[1],1);if(n%5===1)m.lamps.push({x:q[0]+.5-h,z:q[1]+.5-h});});
  }
  function route(i,j,dir){
    var cost=new Int32Array(N*N*4).fill(1e9),from=new Int32Array(N*N*4).fill(-1),line=[],s=(j*N+i)*4+dir;
    if(i<2||j<2||i>N-3||j>N-3)return null;                    /* the stairs end at the edge of the arena */
    cost[s]=0;line[0]=[s];
    for(var n=0;n<line.length;n++)for(var q=0;line[n]&&q<line[n].length;q++){
      var at=line[n][q],x=(at>>2)%N,z=Math.floor((at>>2)/N),d=at&3;
      if(cost[at]<n)continue;
      if(Math.abs(x-c[0])<half&&Math.abs(z-c[1])<half){
        for(var out=[];at>=0;at=from[at])out.push([(at>>2)%N,Math.floor((at>>2)/N)]);
        return out.reverse();
      }
      for(var g=0;g<4;g++){
        if((g+2)%4===d||(n===0&&g!==d))continue;
        var a=x+SIDES[g][0],b=z+SIDES[g][1],to=(b*N+a)*4+g,w=n+(g===d?1:5);
        if(shut[b*N+a]||w>=cost[to])continue;
        cost[to]=w;from[to]=at;(line[w]=line[w]||[]).push(to);
      }
    }
    return null;
  }
  for(j=-1;j<=1;j++)for(i=-1;i<=1;i++)open[(c[1]+j)*N+c[0]+i]=0;                /* the pillar */
  var cx=c[0]+.5-h,cz=c[1]+.5-h,q=half-.5;
  [[-q,-q],[q,q],[q,-q],[-q,q]].forEach(function(o){m.lamps.push({x:cx+o[0],z:cz+o[1]});});
  m.chamber={x:cx,z:cz,half:half+.5};
  m.floor=-DEEP;m.open=open;m.holes=holes;
  holes.forEach(function(o){
    var u=SIDES[o.s];
    m.ramps.push({x:o.x,z:o.z,w:o.w,d:o.d,ax:u[0]?'x':'z',s:-(u[0]+u[1]),y0:-DEEP,y1:0,l:LEN,n:10,down:true});
  });
  /* ---- walls: a box of earth a metre thick along every straight edge of what is open. One
     box each, up to the surface: a body sliding along would catch on seams ---- */
  function wall(x,z,w,d){m.boxes.push({x:x-h+w/2,z:z-h+d/2,w:w,d:d,y0:-DEEP,y1:0,kind:'earth'});}
  function is(i,j){return i>=0&&j>=0&&i<N&&j<N&&open[j*N+i]>0;}
  [-1,1].forEach(function(s){
    for(var j=0;j<N;j++)for(var x=0,z=0,i=0;i<=N;i++){
      if(i<N&&is(i,j)&&!is(i,j+s))x++;else{if(x)wall(i-x,j+s,x,1);x=0;}
      if(i<N&&is(j,i)&&!is(j+s,i))z++;else{if(z)wall(j+s,i-z,1,z);z=0;}
    }
  });
  /* ---- the ground, in as few pieces as go around the stairwells ---- */
  var done=new Uint8Array(N*N);
  function bare(i,j){return i<N&&j<N&&open[j*N+i]!==2&&!done[j*N+i];}
  for(j=0;j<N;j++)for(i=0;i<N;i++){
    if(!bare(i,j))continue;
    for(var l=1;bare(i+l,j);l++);
    for(var f=1,ok=true;ok;){for(k=0;k<l&&ok;k++)ok=bare(i+k,j+f);if(ok)f++;}
    for(k=0;k<l*f;k++)done[(j+Math.floor(k/l))*N+i+k%l]=1;
    m.boxes.push({x:i-h+l/2,z:j-h+f/2,w:l,d:f,y0:-CRUST,y1:0,kind:'slab'});
  }
  return true;
}
