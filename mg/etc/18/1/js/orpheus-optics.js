import {integrate} from 'orpheus-scattering.js';
import {temporal} from 'orpheus-temporal.js';
import * as T from 'three';
import {film} from 'orpheus-film.js';
const fragment=`
varying vec2 q;
uniform sampler2D colorBuf,zBuf,shaftBuf,bloomBuf;
uniform float interior,sequence;
uniform vec2 fogPixel;
uniform mat4 invProj,world;
uniform vec3 sources[6],radiance[6];
uniform vec3 eye,waveCenter;
uniform vec2 lens;
uniform vec3 overhead;
uniform mat4 projection;
uniform vec2 pixel;
uniform float time,flash,injury,exposure,health,plasma,quality;
float depth(vec2 uv){
 float z=texture2D(zBuf,uv).r;
 return 0.058*84./(84.-z*(84.-.058));
}
vec3 unproject(vec2 uv,float d){
 vec4 p=invProj*vec4(uv*2.-1.,1.,1.);
 return p.xyz*(-d/p.z);
}
float hash(vec2 p){
 vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
 a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
}
float fogNoise(vec2 p){
 vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
vec3 radianceField(vec3 ray,float dist, float rand){
 vec3 r=vec3(0.);
 for(int i=0;i<6;i++){
   vec3 d=sources[i]-eye;
   float k=dot(ray,d);
   if(k<-.8||k>dist+3.) continue;
   vec3 a=d-ray*k;
   float t=clamp(k,0.,dist);
   float radial=length(a);
   float integral=(atan((dist-k)/(radial+.22))+atan(k/(radial+.22)))/(radial+.22);
   float diff=length(d-ray*t);
   float gate=1.-smoothstep(.0,3.6,diff);
   float cone=smoothstep(-.1,.91,-a.y/(radial+.01));
   float haze=integral*gate*(.33+.72*cone);
   r+=radiance[i]*(haze*.015+exp(-diff*3.8)*.28+exp(-diff*.94)*.044);
 }
 // Bilateral reconstruction of the optical integral at geometry silhouettes.
 vec3 fog=vec3(0.);float fw=0.;
 if(interior>.5){
  for(int j=0;j<9;j++){
    vec2 of=vec2(float(j%3)-1.,float(j/3)-1.);
    vec4 s=texture2D(shaftBuf,q+of*fogPixel*.74);
    float zd=abs(s.a-dist)/max(1.,dist);
    float weight=exp(-.68*dot(of,of)-17.*zd);
    fw+=weight;fog+=weight*s.rgb;
  }
  fog/=max(fw,.0001);
 }
 r*=.48;
 r+=fog;
 vec3 s=ray*min(dist*.60,11.)+eye;
 float g=fogNoise(s.xz*1.05+s.yy*.77+vec2(time*.14,time*.06));
 return r*(.73+g*.56);
}
void main(){
 vec3 color=texture2D(colorBuf,q).rgb;
 float z=depth(q);
 float noise=fract(hash(gl_FragCoord.xy)+sequence);
 vec3 v=unproject(q,z);
 float dist=length(v);
 vec3 ray=normalize(mat3(world)*v);
 // Thin-lens blur in linear light. Reject samples nearer than the current
 // silhouette so a shoulder cannot bleed a bright rim into the background.
 if(lens.x>.0&&quality>1.5&&interior>.5){
   float coc=abs(1./max(.35,z)-1./lens.y)*lens.x;
   float rad=min(z<1.6?1.61:4.2,coc);
   if(rad>.54){
     vec3 b=color;float sum=1.;
     for(int i=0;i<12;i++){
       float fi=float(i)+.5;
       vec2 delta=vec2(cos(fi*2.4),sin(fi*2.4))*sqrt(fi/12.)*rad;
       vec2 at=q+delta*pixel;
       float zz=depth(at);
       float w=1.-smoothstep(.016,.23,abs(zz-z)/max(.2,z));
       b+=texture2D(colorBuf,at).rgb*w;
       sum+=w;
     }
     color=mix(color,b/sum,smoothstep(.54,1.34,rad)*.84);
   }
 }
 if(plasma>.001){
   // The pulse expands through the visible hull. Refraction is local to the
   // wavefront and fades on grazing, occluded or out-of-range fragments.
   vec3 ws=eye+ray*dist;
   vec3 radial=ws-waveCenter;
   float radius=.34+(1.-plasma)*5.13;
   float sdf=length(radial)-radius;
   float jitter=fogNoise(ws.xz*8.+ws.yy*3.-time*4.)-.5;
   float a=sdf+jitter*.18;
   float sheet=exp(-a*a*48.)*plasma;
   float wake=exp(-abs(a)*3.96)*plasma;
   vec2 offset=(q-.5)*(.047*sheet+.024*wake*jitter);
   vec3 bend=texture2D(colorBuf,q-offset).rgb;
   color=mix(color,bend,smoothstep(.05,.66,sheet+wake));
   color+=vec3(.113,.58,.71)*(.37*sheet+wake*.089)*(.96+.61*jitter);
 }
 if(z<31.&&quality>.5){
   vec3 dx=dFdx(v),dy=dFdy(v);
   vec3 n=normalize(cross(dx,dy)+vec3(1e-9));
   float occ=0.;
   float a=noise*6.283185;
   vec2 s=vec2(cos(a),sin(a));
   for(int i=0;i<16;i++){
     float f=(float(i)+noise+.4)/16.;
     vec2 uv=q+s*vec2(pixel.x/pixel.y,1.)*((.005+f*f*.39)/max(.47,z));
     vec3 diff=unproject(uv,depth(uv))-v;
     float d=length(diff);
     occ+=max(0.,dot(diff,n)/(d+.0001)-.092)*max(0.,1.-d*1.72);
     s=mat2(-.737,.675,-.675,-.737)*s;
   }
   color*=max(.18,exp(-occ*.229));
   // Short screen-space shadow rays toward a working overhead. These keep
   // trim, feet, and moving parts seated within the shadow-map bias range.
   if(quality>1.5&&interior>.5&&z<12.&&overhead.y>0.){
     vec3 source=transpose(mat3(world))*(overhead-eye)-v;
     float reach=length(source);
     vec3 L=source/max(.001,reach);
     float hit=0.;
     if(reach<6.9&&dot(n,L)>.04)for(int j=0;j<9;j++){
        float f=(float(j)+.57+.25*noise)/9.;
        vec3 probe=v+n*(.004+.0012*z)+L*(.011+.255*f*f);
        vec4 projected=projection*vec4(probe,1.);
        vec2 uv=.5+.5*projected.xy/projected.w;
        if(max(abs(uv.x-.5),abs(uv.y-.5))>.499)break;
        float e=-probe.z-depth(uv);
        hit=max(hit,(1.-f*f)*smoothstep(.002,.016,e)*(1.-smoothstep(.036,.089,e)));
     }
     color*=1.-.33*hit*(1.-smoothstep(3.75,6.9,reach));
   }
 }
 if(interior>.5)color+=radianceField(ray,dist,noise);
 #ifdef OUTPUT_LOG
    gl_FragColor=vec4(log2(1.+max(color,vec3(0.))*4.)*.20,1.);
 #else
    vec3 bloom=textureLod(bloomBuf,q,0.).rgb*.11+textureLod(bloomBuf,q,1.3).rgb*.084+textureLod(bloomBuf,q,2.6).rgb*.076+textureLod(bloomBuf,q,3.9).rgb*.061;
    float d=dot(q-.5,q-.5);
    color=(color+bloom)*exposure*(1.-d);
    float br=dot(color,vec3(.22,.69,.09));
    float dusk=1.-smoothstep(.011,.45,br);
    color=mix(vec3(br),color,.825-.13*dusk+.09*smoothstep(.5,2.2,br));
    color*=mix(vec3(1.043,.993,.973),vec3(.826,1.031,.964),dusk);
    color=max(vec3(0.),color-.0024);
    color=clamp(color*(2.51*color+.03)/(color*(2.43*color+.59)+.14),0.,1.);
    float ed=smoothstep(.055,.42,d);
    float web=smoothstep(.62,.81,.37*ed+.52*fogNoise(q*vec2(19,11))+.48*fogNoise(q*vec2(57,33))-.05);
    float spill=clamp((.68*injury+max(0.,.33-health)*.64)*ed*(.37+web*1.37),0.,.95);
    color*=1.-spill*vec3(.16,.91,.88);
    color+=spill*vec3(.21,.005,.001)+vec3(.011,.093,.123)*plasma*smoothstep(.1,.45,d);
    gl_FragColor=vec4(pow(color,vec3(.46))+.024*(noise-.5),1.);
 #endif
}`;
export async function createOptics(){
 const source=document.createElement('canvas'),output=document.createElement('canvas');
 const r=new T.WebGLRenderer({canvas:source,antialias:false,alpha:false,powerPreference:'high-performance',stencil:false,preserveDrawingBuffer:false});
 let gpu=null;
 if(!location.search.includes('gl=1'))try{gpu=await film(source,output)}catch(e){console.warn('WebGPU initialization',e.message)}
 const screen=gpu?output:source;
 screen.id='screen';document.body.prepend(screen);
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(58,1,.058,84);
 const bg=new T.Color(.010,.018,.019);
 scene.fog=new T.FogExp2(bg,.052);
 scene.background=bg;
 r.shadowMap.enabled=true;r.shadowMap.autoUpdate=false;r.shadowMap.type=T.PCFSoftShadowMap;
 r.info.autoReset=false;
 const depthTexture=new T.DepthTexture(4,4,T.UnsignedIntType);
 const raw=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,depthTexture});
 const refl=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true});
 const rc=new T.PerspectiveCamera(), plane=new T.Plane(new T.Vector3(0,1,0),-.025);
 const p=new T.Vector3(), q=new T.Vector4(), cp=new T.Vector4();
 function reflection(mirror){
   cam.updateMatrixWorld();
   rc.position.copy(cam.position);rc.position.y*=-1;
   cam.getWorldDirection(p);p.y*=-1;p.add(rc.position);
   rc.up.set(0,-1,0);rc.lookAt(p);rc.updateMatrixWorld();
   rc.projectionMatrix.copy(cam.projectionMatrix);
   plane.normal.set(0,1,0);plane.constant=-.022;
   plane.applyMatrix4(rc.matrixWorldInverse);
   cp.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
   const a=rc.projectionMatrix.elements;
   q.set((Math.sign(cp.x)+a[8])/a[0],(Math.sign(cp.y)+a[9])/a[5],-1,(1+a[10])/a[14]);
   cp.multiplyScalar(2/cp.dot(q));a[2]=cp.x;a[6]=cp.y;a[10]=cp.z+1;a[14]=cp.w;
   rc.projectionMatrixInverse.copy(rc.projectionMatrix).invert();
   mirror.mat.value.multiplyMatrices(rc.projectionMatrix,rc.matrixWorldInverse).multiply(cam.matrixWorld);
   mirror.on.value=0;mirror.tex.value=null;
   r.setRenderTarget(refl);r.render(scene,rc);
   mirror.tex.value=refl.texture;mirror.on.value=1;
 }
 const mk=()=>Array.from({length:6},()=>new T.Vector3());
 const vals={overhead:new T.Vector3(),projection:cam.projectionMatrix,lens:new T.Vector2(),sequence:0,shaftBuf:null,interior:0,fogPixel:new T.Vector2(),colorBuf:raw.texture,zBuf:depthTexture,invProj:cam.projectionMatrixInverse,world:cam.matrixWorld,sources:mk(),radiance:mk(),eye:cam.position,waveCenter:new T.Vector3(),pixel:new T.Vector2(),time:0,flash:1,injury:0,exposure:1,health:1,plasma:0,quality:1};
 const uniforms=Object.fromEntries(Object.entries(vals).map(([k,value])=>[k,{value}]));
 const post=new T.Scene(),orth=new T.OrthographicCamera(-1,1,1,-1,0,1);
 post.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms,defines:gpu?{OUTPUT_LOG:1}:{},vertexShader:'varying vec2 q; void main(){ q=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:fragment,depthWrite:false,depthTest:false})));
 // The GL fallback also integrates highlights in linear HDR. Prefilter
 // before reducing to avoid the crawling points of sparse radius samples.
 const glow=gpu?null:new T.WebGLRenderTarget(2,2,{type:T.HalfFloatType,depthBuffer:false,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true});
 const luminous=new T.Scene();
 if(glow){
   uniforms.bloomBuf={value:glow.texture};
   luminous.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
     uniforms,depthWrite:false,depthTest:false,vertexShader:'varying vec2 q; void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}',
     fragmentShader:`varying vec2 q;uniform sampler2D colorBuf;uniform vec2 pixel;void main(){
        vec3 c=vec3(0.);
        for(int i=0;i<13;i++){
          float a=float(i)*2.39996;
          vec3 b=texture2D(colorBuf,q+vec2(cos(a),sin(a))*sqrt(float(i))*.81*pixel).rgb;
          c+=b*(smoothstep(.19,1.25,dot(b,vec3(.22,.69,.09)))+.026);
        }
        gl_FragColor=vec4(c/13.,1.);
     }`
   })));
 }
 const volume=integrate(depthTexture,orth),taa=temporal(orth,depthTexture,raw);
 uniforms.shaftBuf.value=volume.texture;
 uniforms.fogPixel.value=volume.pixel;
 let quality=2,frame=0;
 function resize(setting=quality){
   quality=setting;
   const scale=Math.min(devicePixelRatio,Math.sqrt([1.04e6,2.1e6,4.25e6,8.3e6][quality]/(innerWidth*innerHeight)));
   const w=Math.round(innerWidth*scale),h=Math.round(innerHeight*scale);
   r.setSize(w,h,false);gpu?.resize(w,h);
   cam.aspect=w/h;cam.updateProjectionMatrix();
   glow?.setSize(Math.ceil(w/2),Math.ceil(h/2));
   volume.resize(w,h,quality);taa.resize(w,h,quality);raw.setSize(w,h);refl.setSize(Math.round(w*[.25,.34,.5,.6][quality]),Math.round(h*[.25,.34,.5,.6][quality]));
   vals.pixel.set(1/w,1/h);uniforms.quality.value=quality;
 }
 window.addEventListener('resize',()=>resize());resize();
 function draw(state,mirror,lights,lamp,external=null){
   r.info.reset();r.shadowMap.needsUpdate=true;mirror.time.value=state.t;
   if(!external)taa.shift(cam);
   if(quality>0&&!external)reflection(mirror);else mirror.on.value=0;
   const view=external?.cam||cam;
   uniforms.invProj.value=view.projectionMatrixInverse;
   uniforms.projection.value=view.projectionMatrix;
   const grid=lamp.userData.pools?.[0];
   if(grid?.intensity>1)vals.overhead.copy(grid.position);else vals.overhead.set(0,-1,0);
   const power=external?0:state.photoFocus?6.74:state.ammo===undefined?3.37:5.72*state.aim;
   vals.lens.set(power*Math.min(1.75,1./(vals.pixel.y*1080)),state.photoFocus||state.focus||5.8);
   uniforms.world.value=view.matrixWorld;
   uniforms.eye.value=view.position;
   r.setRenderTarget(raw);r.render(external?.scene||scene,view);
   const inside=!external&&lamp.userData.pools;
   uniforms.interior.value=inside?1:0;
   if(inside)volume.render(r,view,lamp,state);
   uniforms.colorBuf.value=taa.draw(r,view,state,!!external);
   uniforms.sequence.value=(frame++%8)*.618;
   for(let i=0;i<6;i++){
     const l=lights[i];if(!l){vals.radiance[i].setScalar(0);continue}
     vals.sources[i].copy(l.position);
     vals.radiance[i].set(l.color.r,l.color.g,l.color.b).multiplyScalar(Math.min(2.,l.intensity/35));
   }
   vals.waveCenter.set(state.pulseX||0,1.04,state.pulseZ||0);
   uniforms.flash.value=state.flash;uniforms.time.value=state.t;uniforms.injury.value=state.hit;uniforms.health.value=state.hp;uniforms.exposure.value=state.exposure;uniforms.plasma.value=state.pulse;
   if(glow){r.setRenderTarget(glow);r.render(luminous,orth)}
   r.setRenderTarget(null);r.render(post,orth);gpu?.draw(state);
   if(!external)taa.finish(cam);
 }
 return {r,cam,scene,draw,resize,screen,gpu:!!gpu}
}
