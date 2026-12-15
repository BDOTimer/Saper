import * as T from 'three';
// Reconstruct static geometry from depth, reproject the prior HDR scene,
// constrain history in YCoCg, and reject it on disocclusion or a lighting cut.
const resolve=`
varying vec2 q;
uniform sampler2D current,previous,zBuf;
uniform mat4 backProject,previousVP;
uniform float retention;
uniform vec2 px;
vec3 components(vec3 c){return vec3(.25*(c.r+2.*c.g+c.b),.5*(c.r-c.b),.25*(2.*c.g-c.r-c.b));}
vec3 rgb(vec3 s){return vec3(s.x+s.y-s.z,s.x+s.z,s.x-s.y-s.z);}
void main(){
 float d=texture2D(zBuf,q).r;
 vec4 p=backProject*vec4(q*2.-1.,2.*d-1.,1.);
 vec4 oldPos=previousVP*(p/p.w);
 vec2 uv=.5*oldPos.xy/max(.01,oldPos.w)+.5;
 float z=1./p.w;
 vec3 src=texture2D(current,q).rgb;
 vec4 ref=texture2D(previous,uv);
 float keep=retention;
 if(max(abs(uv.x-.5),abs(uv.y-.5))>.499||oldPos.w<=.05||abs(ref.w-oldPos.w)>max(.03,.012*oldPos.w))keep=0.;
 vec3 base=components(src),lo=base,hi=base;
 vec3 avg=base,ms=base*base;
 for(int i=0;i<8;i++){
    vec2 off=vec2(float(i%3)-1.,float(i/3)-1.);
    if(i==4)off=vec2(1.);
    vec3 b=components(texture2D(current,q+off*px).rgb);
    lo=min(lo,b);hi=max(hi,b);
    avg+=b;ms+=b*b;
 }
 avg/=9.;
 vec3 sig=sqrt(max(vec3(0.),ms/9.-avg*avg));
 lo=max(lo,avg-1.37*sig)-.0008;
 hi=min(hi,avg+1.37*sig)+.0008;
 vec3 saved=components(ref.rgb);
 vec3 mid=(lo+hi)*.5;
 vec3 dist=abs((saved-mid)/(.5*(hi-lo)+.0001));
 saved=mid+(saved-mid)/max(1.,max(max(dist.x,dist.y),dist.z));
 float err=abs(saved.x-base.x)/(.021+base.x);
 float motion=min(1.,length((uv-q)/px)*.024);
 float reduction=smoothstep(.11,.65,err);
 keep*=mix(1.,.53,motion)*mix(1.,.32,reduction);
 if(z<2.5)keep*=.79;
 gl_FragColor=vec4(max(vec3(0.),rgb(mix(base,saved,keep))),z);
}`;
export function temporal(orth,zBuf,raw){
 const mk=()=>new T.WebGLRenderTarget(2,2,{type:T.HalfFloatType,depthBuffer:false});
 let write=mk(),read=mk(),last=-10,lastZone=-1,seq=0,quality=2;
 const scene=new T.Scene();
 const value=v=>({value:v});
 const u={current:value(raw.texture),previous:value(null),zBuf:value(zBuf),px:value(new T.Vector2()),retention:value(0),backProject:value(new T.Matrix4()),previousVP:value(new T.Matrix4())};
 scene.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms:u,depthWrite:false,depthTest:false,vertexShader:'varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:resolve})));
 const prev=new T.Matrix4();
 function resize(w,h,setting){
   u.px.value.set(1/w,1/h);read.setSize(w,h);write.setSize(w,h);quality=setting;last=-10;
 }
 const pattern=[[.5,.333],[.25,.667],[.75,.111],[.125,.444],[.625,.778],[.375,.222],[.875,.556],[.0625,.889]];
 function shift(cam){
   prev.copy(cam.projectionMatrix);
   if(quality<1)return;
   const [x,y]=pattern[seq++%8];
   cam.projectionMatrix.elements[8]+=(x-.445)*1.63*u.px.value.x;
   cam.projectionMatrix.elements[9]+=(y-.5)*1.63*u.px.value.y;
   cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
 }
 function finish(cam){cam.projectionMatrix.copy(prev);cam.projectionMatrixInverse.copy(prev).invert()}
 function draw(r,cam,state,skip){
   if(quality<1||skip){last=-10;return raw.texture}
   const dt=state.t-last;
   const k=(dt<0||dt>.12||lastZone!==state.zone)?0:Math.min(.86,Math.exp(-dt*12))*(1-.8*(state.fire||0))*(1-.59*(state.hit||0));
   u.retention.value=k;u.previous.value=read.texture;
   u.backProject.value.multiplyMatrices(cam.matrixWorld,cam.projectionMatrixInverse);
   r.setRenderTarget(write);r.render(scene,orth);
   u.previousVP.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
   last=state.t;lastZone=state.zone;[read,write]=[write,read];return read.texture;
 }
 return {resize,draw,shift,finish}
}
