import * as T from 'three';
// Three branching, view-facing filaments. The faint secondary paths wander
// along a correlated field and disappear before the primary channel cools.
export function induction(scene){
 const N=88,g=new T.BufferGeometry(),v=[],inds=[],bands=[];
 for(let strand=0;strand<3;strand++){
   const base=v.length/3;
   for(let j=0;j<=N;j++){
     for(const side of [-1,1]){
       v.push(0,0,0);bands.push(j/N,side,strand);
     }
     const k=base+j*2;
     if(j<N)inds.push(k,k+1,k+2,k+1,k+3,k+2);
   }
 }
 g.setAttribute('position',new T.Float32BufferAttribute(v,3));
 g.setAttribute('band',new T.Float32BufferAttribute(bands,3));g.setIndex(inds);
 const u={origin:{value:new T.Vector3()},contact:{value:new T.Vector3()},power:{value:0},seed:{value:0}};
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,uniforms:u,
 vertexShader:`
 uniform vec3 origin,contact;
 uniform float power,seed;
 attribute vec3 band;
 varying vec3 flux;
 float field(float v){
    float id=floor(v),w=smoothstep(0.,1.,fract(v));
    return mix(fract(sin(id)*4375.1),fract(sin(id+1.)*4375.1),w)-.5;
 }
 void main(){
   vec3 travel=contact-origin;
   float span=length(travel),s=band.x;
   float relay=band.z;
   float n=seed+32.7*relay+power*1.24;
   vec3 warp=vec3(field(s*12.+n),field(s*14.-n),field(s*8.+n));
   warp+=.42*vec3(field(s*41.+n),field(s*71.+n),field(s*68.-n));
   float curve=sin(3.141593*s)*min(.22,.044*span);
   vec3 path=origin+travel*s+warp*curve*(.32+.93*relay);
   vec3 tangent=normalize(cross(travel,cameraPosition-path)+vec3(.00001));
   float radius=(.051-.011*relay)*(.7+.3*power)*(1.+s*.52);
   gl_Position=projectionMatrix*viewMatrix*vec4(path+tangent*band.y*radius,1.);
   flux=band;
 }`,
 fragmentShader:`
 uniform float power,seed;
 varying vec3 flux;
 void main(){
   float x=flux.x,y=abs(flux.y),branch=flux.z;
   float f=max(0.,power-.17*branch);
   float light=f*f*(1.-.36*branch)*(.84+.16*sin(x*66.+seed+power*30.));
   float a=exp(-y*y*64.), b=exp(-y*y*5.4);
   vec3 col=vec3(3.3,6.73,7.4)*a+vec3(.024,.27,.72)*b;
   gl_FragColor=vec4(col*light,1.);
 }`
 });
 mat.forceSinglePass=true;
 const stroke=new T.Mesh(g,mat);stroke.frustumCulled=false;stroke.visible=false;stroke.renderOrder=5;scene.add(stroke);
 const light=new T.PointLight(0x65cfff,0,2.75);scene.add(light);
 return {
   flash(start,end,id){
     u.origin.value.copy(start);u.contact.value.copy(end);
     u.seed.value=id*13.712;
     light.position.copy(end).lerp(start,.057);
   },
   update(fire){
     const f=Math.max(0,(fire-.35)/.65);
     u.power.value=f;stroke.visible=f>0;
     light.intensity=10.1*fire**3;
   }
 }
}
