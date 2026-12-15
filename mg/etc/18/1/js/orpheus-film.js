// WebGPU film pipeline. The floating point scene arrives as log2 RGB.
const prelude=`
struct Params { size:vec2f, time:f32, damage:f32, hp:f32, flash:f32, expo:f32, pulse:f32 };
@group(0) @binding(0) var s:sampler;
@group(0) @binding(1) var img:texture_2d<f32>;
@group(0) @binding(2) var<uniform> u:Params;
struct IO { @builtin(position) pos:vec4f, @location(0) uv:vec2f };
@vertex fn vs(@builtin(vertex_index) i:u32)->IO{
  let uv = vec2f(f32((i<<1u)&2u),f32(i&2u));
  var out:IO;out.uv=uv;out.pos=vec4f(uv.x*2.-1.,1.-uv.y*2.,0.,1.);return out;
}
fn col(p:vec2f)->vec3f{return (exp2(textureSampleLevel(img,s,p,0.).rgb*5.)-1.)*.25;}
fn lum(c:vec3f)->f32{return dot(c,vec3f(.22,.69,.09));}
`;
const blurSrc=prelude+`
@fragment fn fs(inp:IO)->@location(0) vec4f{
  let uv=inp.uv;
  let px=1./vec2f(textureDimensions(img));
  var c=vec3f(0.);
  for(var i=0;i<13;i++){
    let a=f32(i)*2.39996;
    let v=vec2f(cos(a),sin(a))*sqrt(f32(i))*.83;
    let q=uv+px*v;
    if(FIRST){
      let r=col(q);
      c+=r*smoothstep(.19,1.25,lum(r))+.026*r;
    }else{
      c+=textureSampleLevel(img,s,q,0.).rgb;
    }
  }
  return vec4f(c/13.,1.);
}`;
const finish=prelude+`
@group(0) @binding(3) var small:texture_2d<f32>;
@group(0) @binding(4) var medium:texture_2d<f32>;
@group(0) @binding(5) var large:texture_2d<f32>;
@group(0) @binding(6) var veil:texture_2d<f32>;
fn noise(p:vec2f)->f32{
  var h=vec3f(p.xyx)*vec3f(.1031,.1030,.0973);
  h=fract(h);
  h+=dot(h,h.yzx+33.33);return fract((h.x+h.y)*h.z);
}
fn cloud(p:vec2f)->f32{
  let i=floor(p);
  let f=smoothstep(vec2f(0.),vec2f(1.),fract(p));
  return mix(mix(noise(i),noise(i+vec2f(1.,0.)),f.x),mix(noise(i+vec2f(0.,1.)),noise(i+1.),f.x),f.y);
}
fn filmic(c:vec3f)->vec3f{
  return clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),vec3f(0.),vec3f(1.));
}
@fragment fn fs(inp:IO)->@location(0) vec4f{
  let px=1./u.size;
  let d=inp.uv-.5;
  let v=dot(d,d);
  let p=inp.uv;
  let ca=d*(.00194*v+.006*u.damage+.003*u.pulse);
  let base=col(p);
  let left=col(p-vec2f(px.x,0.));let right=col(p+vec2f(px.x,0.));
  let top=col(p-vec2f(0.,px.y));let bottom=col(p+vec2f(0.,px.y));
  let avg=(left+right+top+bottom)*.25;
  let delta=vec2f(lum(top-bottom),lum(right-left));
  let slope=length(delta);
  let off=delta/(slope+.0001)*.48*px;
  let aa=(col(p-off)+col(p+off))*.5;
  let blend=smoothstep(.04,.21,slope/(.35+lum(base)));
  var c=mix(base,max(vec3f(0.),base*1.16-avg*.16),.7);
  c=mix(c,aa,.62*blend);
  c=max(vec3f(0.),c+vec3f(col(p+ca).r-base.r,0.,col(p-ca).b-base.b)*.68);
  let a=textureSampleLevel(small,s,p,0.).rgb;
  let b=textureSampleLevel(medium,s,p,0.).rgb;
  let g=textureSampleLevel(large,s,p,0.).rgb;
  let k=textureSampleLevel(veil,s,p,0.).rgb;
  var flare=vec3f(0.);
  for(var i=1;i<=6;i++){
    let offx=vec2f(.011*f32(i),0.);
    flare+=(textureSampleLevel(medium,s,p+offx,0.).rgb+textureSampleLevel(medium,s,p-offx,0.).rgb)*(1.-f32(i)*.145);
  }
  // Narrow scatter, warmer halation at mid radii and blue-green grazing reflections.
  let radius=length(d);
  let axis=d/(radius+.001);
  let ghost=textureSampleLevel(veil,s,.5-d*.66+axis*.043,0.).rgb;
  let skirt=textureSampleLevel(large,s,p+axis*vec2f(.004,.007),0.).rgb;
  let glow=a*.112+b*.075+g*.057+k*.042;
  let halation=max(vec3f(0.),skirt-.4*a)*vec3f(.044,.016,.009);
  c+=glow+halation+flare*vec3f(.0016,.0035,.0044);
  c+=ghost*vec3f(.0024,.004,.0042)*smoothstep(.12,.48,radius);
  c*=1.-.22*u.flash;
  c*=u.expo*(1.-.78*v-.7*v*v);
  let br=lum(c);
  let dusk=1.-smoothstep(.011,.45,br);
  let sat=.825-.13*dusk+.09*smoothstep(.5,2.2,br);
  c=mix(vec3f(br),c,sat);
  c*=mix(vec3f(1.043,.993,.973),vec3f(.826,1.031,.964),dusk);
  let hi=smoothstep(.53,5.8,br);
  let bright=filmic(max(c-.0024,vec3f(0.)));
  let rolloff=filmic(max(vec3f(0.),c*.63+.1*br));
  c=mix(bright,rolloff,hi*.39);
  // Irregular transparent fluid at the edge of the optic. Interpolated noise
  // stays fixed on the camera while only the runout advances with gravity.
  let ed=smoothstep(.055,.42,v);
  let injury=u.damage*.68+max(0.,.33-u.hp)*(.57+.29*sin(u.time*5.3));
  if(injury>.001){
    let m=p*vec2f(19.,11.)+vec2f(.0,.68*u.damage);
    let fog=cloud(m)*.42+cloud(2.2*m)*.31+cloud(m*5.)*.16+cloud(m*13.)*.11;
    let web=smoothstep(.62,.81,ed*.37+fog-.05)*(1.-smoothstep(.977,1.,fog));
    let spill=clamp(injury*ed*(.37+web*1.37),0.,.95);
    c*=1.-spill*vec3f(.16,.91,.88);
    c+=spill*vec3f(.21,.005,.001);
  }
  c+=u.pulse*vec3f(.011,.093,.123)*smoothstep(.1,.45,v);
  c+=u.flash*vec3f(.002,.004,.006);
  c=pow(max(vec3f(0.),c),vec3f(.462));
  let grain=noise(inp.pos.xy+fract(floor(u.time*43.)*.618)*197.);
  c+=vec3f(.002,.005,.005)+(.017+.013*smoothstep(0.,.13,br))*(grain-.5);
  return vec4f(c,1.);
}`;

export async function film(src,out){
  if(!navigator.gpu)return null;
  const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
  if(!adapter)return null;
  const device=await adapter.requestDevice(), ctx=out.getContext('webgpu');
  const fmt=navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({device,format:fmt,alphaMode:'opaque'});
  device.addEventListener('uncapturederror',e=>console.error('GPU',e.error.message));
  const sampler=device.createSampler({magFilter:'linear',minFilter:'linear'});
  const uniform=device.createBuffer({size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const makePipeline=async (code,format)=>{
    const module=device.createShaderModule({code});
    const info=await module.getCompilationInfo();
    for(let m of info.messages)if(m.type==='error')throw Error(m.lineNum+' '+m.message);
    return device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format}]}});
  };
  const [hi,lo,final]=await Promise.all([makePipeline(blurSrc.replace('FIRST','true'),'rgba16float'),makePipeline(blurSrc.replace('FIRST','false'),'rgba16float'),makePipeline(finish,fmt)]);
  let levels=[],passes=[];
  function resize(w,h){
    out.width=w;out.height=h;
    levels.forEach(a=>a.destroy());
    levels=[1,2,4,8,16].map(n=>device.createTexture({size:[Math.ceil(w/n),Math.ceil(h/n)],format:n===1?'rgba8unorm':'rgba16float',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT}));
    passes=[hi,lo,lo,lo,final].map((pipe,i)=>{
      let res=i===4?[sampler,levels[0].createView(),{buffer:uniform},...levels.slice(1).map(v=>v.createView())]:[sampler,levels[i].createView()];
      let group=device.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:res.map((resource,binding)=>({binding,resource}))});
      return {pipe,group,view:levels[i+1]?.createView()};
    })
  }
  const arr=new Float32Array(8);
  function draw(p){
    const w=out.width,h=out.height;
    arr.set([w,h,p.t,p.hit,p.hp,p.fire,p.exposure,p.pulse]);
    device.queue.writeBuffer(uniform,0,arr);
    device.queue.copyExternalImageToTexture({source:src},{texture:levels[0]},[w,h]);
    const cmd=device.createCommandEncoder();
    for(let {pipe,group,view} of passes){
      const pass=cmd.beginRenderPass({colorAttachments:[{view:view||ctx.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1]}]});
      pass.setPipeline(pipe);pass.setBindGroup(0,group);pass.draw(3);pass.end();
    }
    device.queue.submit([cmd.finish()]);
  }
  return {draw,resize,device}
}
