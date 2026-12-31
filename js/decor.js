/* party2p — decor module: distant islands, clouds and the sea */
import {lin,rnd} from './utils.js';
import {scene} from './renderer.js';
import {GEO} from './assets.js';
import {rockGeo,rockMat} from './surfaces.js';
import {addSky,addSea,addEmbers,uDay} from './sky.js';

/* moving pieces only: loop.js spins and bobs these */
export const DECOR=[];
export let sea=null,embers=null;
/* the distant islands; world.js moves them outwards for a big last man standing island */
export const isles=new THREE.Group();
(function(){
  scene.add(isles);addSky(scene);sea=addSea(scene);embers=addEmbers(scene);
  var m4=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),v=new THREE.Vector3(),s=new THREE.Vector3();
  /* Snow-capped islands ringing the arenas: three shapes, one draw call each. */
  var foot=lin('#27514f'),low=lin('#2f6468'),mid=lin('#4b6a8c'),snow=lin('#d9d3e6');
  [21,34,58].forEach(function(seed,k){
    var line=.62+k*.05;
    var geo=rockGeo(seed,9,6,function(t){return Math.pow(1-t,.82+k*.12)+.02;},.34,function(t,sh){
      var c=t<.12?foot.clone():low.clone().lerp(mid,Math.min(1,t*1.5));
      return (t+sh*.12>line+.05?snow.clone():c).multiplyScalar(.84+sh*.3);
    });
    var n=14,inst=new THREE.InstancedMesh(geo,rockMat,n);
    for(var i=0;i<n;i++){
      var near=i%14>=9,a=rnd(0,Math.PI*2),d=near?rnd(108,135):rnd(145,200);
      var w=near?rnd(10,18):rnd(18,36),h=near?rnd(12,26):rnd(34,70);
      q.setFromAxisAngle(up,rnd(0,Math.PI*2));
      inst.setMatrixAt(i,m4.compose(v.set(Math.sin(a)*d,-13,Math.cos(a)*d),q,s.set(w,h,w)));
    }
    inst.frustumCulled=false;isles.add(inst);
  });
  /* Puffy clouds: every puff in one draw call, the whole layer drifting round. */
  var puffs=[];
  for(var c=0;c<11;c++){
    var a=rnd(0,Math.PI*2),d=rnd(85,170),y=rnd(34,62),z=rnd(6,11),n=5+((Math.random()*3)|0),dir=a+Math.PI/2;
    for(var k=0;k<n;k++){
      var f=(k/(n-1)-.5)*2,big=1-.55*f*f;
      puffs.push([Math.sin(a)*d+Math.sin(dir)*f*z*1.7,y+big*z*.22,Math.cos(a)*d+Math.cos(dir)*f*z*1.7,
        z*rnd(1.2,1.6)*big,z*rnd(.62,.85)*big,z*rnd(1,1.3)*big]);
    }
  }
  var cm=new THREE.ShaderMaterial({fog:false,
    uniforms:{uDay:uDay,lit:{value:lin('#ffe0cf')},shade:{value:lin('#9d86b4')},sun:{value:new THREE.Vector3(26,22,16).normalize()}},
    vertexShader:'varying vec3 vN; varying float vY; void main(){ mat4 m=modelMatrix*instanceMatrix; vN=normalize(mat3(m)*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])))); vY=position.y; gl_Position=projectionMatrix*viewMatrix*m*vec4(position,1.0); }',
    fragmentShader:['uniform float uDay; uniform vec3 lit,shade,sun; varying vec3 vN; varying float vY;',
      'void main(){ float k=smoothstep(-.35,.85,dot(normalize(vN),sun))*.75+smoothstep(-.4,.4,vY)*.25;',
      ' gl_FragColor=vec4(mix(shade,lit,k)*.86*uDay,1.0);',
      ' #include <tonemapping_fragment>',' #include <encodings_fragment>','}'].join('\n')});
  var cl=new THREE.InstancedMesh(GEO.sphere,cm,puffs.length);q.identity();
  puffs.forEach(function(p,i){cl.setMatrixAt(i,m4.compose(v.set(p[0],p[1],p[2]),q,s.set(p[3],p[4],p[5])));});
  cl.frustumCulled=false;scene.add(cl);
  DECOR.push({m:cl,y:0,ang:0,spin:.0035,bob:0,amp:.6});
})();
