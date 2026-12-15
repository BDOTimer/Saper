import * as T from 'three';
// Depth-aware, sub-resolution optical integration. Three's WebGL shadow sampler
// stores a packed 32-bit comparison depth. Project each sample through the
// actual emitter transform, including the aspherical lamp intensity profile.
const shader=`
  varying vec2 q;
  uniform sampler2D opaqueDepth,helmetDepth,gridA,gridB,pupil,cloud;
  uniform mat4 inv,viewToWorld,helmetClip,gridClipA,gridClipB;
  uniform vec3 eye,helmet,watt0,fixtureA,fixtureB,wattA,wattB;
  uniform vec2 cell;
  uniform float time,jitter,steps,volumeScale;
  #include <packing>
  float testShadow(sampler2D tex,vec3 v,float bias){
    return step(v.z-bias,unpackRGBAToDepth(texture2D(tex,v.xy)));
  }
  vec3 gridLight(mat4 projector, sampler2D depth, vec3 fixture, vec3 watt, vec3 p, vec3 ray){
    vec3 delta=fixture-p;
    float d2=dot(delta,delta);
    if(d2>105.||delta.y<.045||watt.g<.005)return vec3(0.);
    vec4 coords=projector*vec4(p,1.);
    vec3 uv=coords.xyz/coords.w;
    if(max(abs(uv.x-.5),abs(uv.y-.5))>.497||uv.z>1.||uv.z<.0)return vec3(0.);
    float cosAngle=delta.y*inversesqrt(d2);
    float gain=smoothstep(.405,.97,cosAngle);
    float c=dot(normalize(delta),ray);
    float phase=.073*inversesqrt(pow(max(.15,1.12-.69*c),3.));
    return watt*(gain*phase*testShadow(depth,uv,.00016)*clamp(1.-d2*.009,0.,1.)/(.54+d2));
  }
  vec3 lampLight(vec3 p,vec3 ray){
    vec4 coords=helmetClip*vec4(p,1.);
    if(coords.w<.28)return vec3(0.);
    vec3 uv=coords.xyz/coords.w;
    if(max(abs(uv.x-.5),abs(uv.y-.5))>.499||uv.z>1.||uv.z<0.)return vec3(0.);
    vec3 source=texture2D(pupil,uv.xy).rgb;
    vec3 delta=p-helmet;
    float d2=dot(delta,delta);
    float angle=dot(normalize(delta),-ray);
    float phase=.058*inversesqrt(pow(max(.13,1.24-.92*angle),3.));
    return source*watt0*(testShadow(helmetDepth,uv,.00008)*phase/(2.14+d2));
  }
  float atmosphere(vec3 p){
    vec2 uv=p.xz*vec2(.099,.071)+p.y*vec2(.059,.081)-vec2(time*.009,-.014*time);
    vec2 n=texture2D(cloud,uv).rg;
    float eddy=texture2D(cloud,uv*2.9+n*.023+time*.003).b;
    float mist=.5+.49*n.x+.48*n.y+.33*eddy;
    float boundary=.53*exp(-abs(p.y-.29)*2.5)+.57*smoothstep(2.05,3.99,p.y);
    return (.64+boundary)*mist;
  }
  void main(){
    float d=texture2D(opaqueDepth,q).x;
    vec4 p=inv*vec4(q*2.-1.,d*2.-1.,1.);
    vec3 eyeTo=mat3(viewToWorld)*(p.xyz/p.w);
    float distanceHit=length(eyeTo);
    vec3 ray=eyeTo/distanceHit;
    float len=min(23.,distanceHit);
    float offset=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+jitter);
    vec3 lightSum=vec3(0.);
    float tau=0.;
    float stepSize=1./steps;
    for(int i=0;i<48;i++){
       if(float(i)>=steps)break;
       float u=(float(i)+offset)*stepSize;
       float s=len*u*(.31+.69*u);
       float delta=len*(.31+1.38*u)*stepSize;
       vec3 samplePoint=eye+s*ray;
       float density=.019*volumeScale*atmosphere(samplePoint);
       vec3 scatter=gridLight(gridClipA,gridA,fixtureA,wattA,samplePoint,ray);
       scatter+=gridLight(gridClipB,gridB,fixtureB,wattB,samplePoint,ray);
       scatter+=lampLight(samplePoint,ray);
       float thickness=density*delta;
       lightSum+=scatter*exp(-tau)*thickness;
       tau+=thickness;
    }
    gl_FragColor=vec4(lightSum, distanceHit);
  }`;
function field(){
 let state=9374;const ran=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
 const size=256,F=new Float32Array(size*size*4),img=new Uint8Array(F.length);
 for(let c=0;c<3;c++){
  for(let n=4<<c;n<=size;n*=2){
    const samples=Float32Array.from({length:n*n},()=>ran()-.5);
    const scale=n/size,power=Math.pow((4<<c)/n,.71);
    for(let y=0;y<size;y++){
     const Y=y*scale,b=(Y|0)*n,d=((Y+1|0)%n)*n;
     let w=Y-Math.floor(Y);w=w*w*(3-2*w);
     for(let x=0;x<size;x++){
       const X=x*scale,i=X|0,j=(i+1)%n;
       let t=X-i;t=t*t*(3-2*t);
       F[(x+y*size)*4+c]+=power*((1-w)*((1-t)*samples[b+i]+t*samples[b+j])+w*((1-t)*samples[d+i]+t*samples[d+j]));
     }
    }
  }
 }
 for(let j=0;j<F.length;j++)img[j]=Math.min(255,Math.max(0,128+F[j]*193));
 const tex=new T.DataTexture(img,size,size,T.RGBAFormat);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;return tex
}
export function integrate(depth,orth){
 const v=()=>new T.Vector3(),m=()=>new T.Matrix4();
 const u={opaqueDepth:depth,helmetDepth:null,gridA:null,gridB:null,pupil:null,cloud:field(),
   inv:m(),viewToWorld:m(),helmetClip:m(),gridClipA:m(),gridClipB:m(),
   eye:v(),helmet:v(),watt0:v(),fixtureA:v(),fixtureB:v(),wattA:v(),wattB:v(),
   time:0,jitter:0,steps:30,volumeScale:1,cell:new T.Vector2()};
 const uniforms=Object.fromEntries(Object.entries(u).map(([k,value])=>[k,{value}]));
 const scene=new T.Scene();
 const rt=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,depthBuffer:false});
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms,vertexShader:'varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:shader,depthWrite:false,depthTest:false}));
 scene.add(mesh);
 const resize=(w,h,k)=>{
    const w1=Math.ceil(w*[.25,.375,.5,.57][k]),h1=Math.ceil(h*[.25,.375,.5,.57][k]);
    rt.setSize(w1,h1);u.cell.set(1/w1,1/h1);uniforms.steps.value=[12,21,34,44][k]
 };
 let seq=0;
 function render(r,cam,lamp,p){
   const [a,b]=lamp.userData.pools;
   u.eye.copy(cam.position);u.inv.copy(cam.projectionMatrixInverse);u.viewToWorld.copy(cam.matrixWorld);
   for(const [light,pos,power,proj,sampler] of [[lamp,u.helmet,u.watt0,u.helmetClip,'helmetDepth'],[a,u.fixtureA,u.wattA,u.gridClipA,'gridA'],[b,u.fixtureB,u.wattB,u.gridClipB,'gridB']]){
     pos.copy(light.position);
     power.set(light.color.r,light.color.g,light.color.b).multiplyScalar(light.intensity);
     proj.copy(light.shadow.matrix);
     uniforms[sampler].value=light.shadow.map?.texture??null;
   }
   uniforms.pupil.value=lamp.map;uniforms.time.value=p.t;
   uniforms.jitter.value=((seq++%16)*.61803398875)%1;
   uniforms.volumeScale.value=[1.19,.927,1.62,1.23,1.42,.96,1.35][p.zone]||1;
   r.setRenderTarget(rt);r.render(scene,orth);
 }
 return {render,resize,texture:rt.texture,pixel:u.cell}
}
