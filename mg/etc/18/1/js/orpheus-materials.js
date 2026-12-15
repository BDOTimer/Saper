import * as T from 'three';
export function makeMaterials(renderer,scene,tex){
  const W=512,H=256,px=new Float32Array(W*H*4);
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    const u=i/W,v=j/H, phi=u*Math.PI*2, p=v*Math.PI, c=Math.cos(p),d=Math.sin(p);
    let x=d*Math.sin(phi),z=d*Math.cos(phi);
    let rim=(c>0?.072:.011)+.015*Math.cos(phi*9)+.014*Math.sin(v*72);
    let light=(Math.abs(x)<.10&&c>.73?2.5:0)+((Math.abs(c-.22)<.013 && Math.abs(z)<.7)?2:0)
        +(Math.abs(z)<.17&&c>.08&&Math.abs(x)<.52?3.5:0)
        +(Math.abs(x)<.02&&c>-.12&&c<.7&&z>0?.82:0);
    let warm=(x<-.8&&Math.abs(c-.1)<.12&&Math.abs(z)<.18?1.8:0);
    let l=rim+light;
    px.set([l*.79+warm,l*.97+.39*warm,l+.095*warm,1],((H-1-j)*W+i)*4)
  }
  const env=new T.DataTexture(px,W,H,T.RGBAFormat,T.FloatType);
  env.mapping=T.EquirectangularReflectionMapping;env.needsUpdate=true;
  const gen=new T.PMREMGenerator(renderer);
  scene.environment=gen.fromEquirectangular(env).texture;
  scene.environmentIntensity=.51;
  gen.dispose();env.dispose();
  const m={}, mirror={mat:{value:new T.Matrix4()},tex:{value:null},on:{value:0},time:{value:0}};
  function mat(name,color,metalness,roughness,fam='alloy',strength=.6){
    const std=new T.MeshStandardMaterial({color,roughness,metalness,name});
    if(fam){
      std.map=tex[fam+'C'];std.normalMap=tex[fam+'N'];std.normalScale.setScalar(strength);
      std.roughnessMap=std.metalnessMap=tex[fam+'R'];
    }
    m[name]=std;return std;
  }
  mat('steel',0x798380,.53,.68,'enamel');
  mat('metal',0x939b9b,.84,.59);
  mat('lightMetal',0xe2e0d5,.79,.52);
  mat('dark',0x464e50,.68,.68);
  mat('black',0x222a2c,.52,.68);
  mat('rubber',0x222421,.06,.88,'enamel',.34);
  mat('paint',0x717563,.39,.71,'enamel');
  mat('white',0xd8d5be,.42,.64,'enamel');
  mat('rust',0x855039,.52,.84,'enamel',1.23);
  mat('brass',0xc88e51,.82,.53);
  mat('yellow',0xd49937,.39,.64,'enamel');
  mat('red',0xac422b,.44,.73,'enamel');
  mat('pipe',0x97988e,.72,.48);
  mat('cable',0x252728,.2,.53,'alloy',.34);
  mat('grate',0x737877,.68,.68);
  mat('deck',0x787e7a,.72,.78,'deck',.7);
  mat('glass',0x1f3d3f,.64,.17,null);
  mat('flesh',0x873b32,.14,.53,'enamel',1.17);
  for(let [key,col,lum] of [['lamp',0xe7fff9,5],['amber',0xff883f,3.4],['cyan',0x68edff,3.5],['warning',0xff3219,4]]){
    m[key]=new T.MeshBasicMaterial({name:key,color:new T.Color(col).multiplyScalar(lum)});
  }
  // Keep runoff vertical across UV seams. The surface basis is ship-local
  // for static batches and leaf-local on doors, mechanisms and pickups.
  for(let k of ['steel','metal','dark','black','white','lightMetal','red','yellow','paint','pipe','brass','grate','rust','deck']){
    const o=m[k],deck=k==='deck';
    o.customProgramCacheKey=()=>deck?'liquid_02':'hull_02';
    o.onBeforeCompile=s=>{
     Object.assign(s.uniforms,{etchMap:{value:tex.patina},globalTime:mirror.time});
     s.vertexShader='varying vec3 hullP,hullN;\n'+s.vertexShader.replace('#include <project_vertex>',`
        hullP=transformed;
        hullN=objectNormal;
        #include <project_vertex>`);
     s.fragmentShader='uniform sampler2D etchMap; uniform float globalTime; varying vec3 hullP,hullN;\n'+s.fragmentShader
       .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec3 axes=pow(abs(normalize(hullN)),vec3(5.));axes/=max(.001,dot(axes,vec3(1.)));
        vec3 mx=hullP*vec3(.291,.256,.259);
        vec3 etch=texture2D(etchMap,mx.zy).rgb*axes.x+
          texture2D(etchMap,mx.xz+vec2(.134,.755)).rgb*axes.y+texture2D(etchMap,mx.xy+.346).rgb*axes.z;
        vec3 layer=texture2D(etchMap,(hullP.xz+hullP.yy*vec2(.2,.56))*.083).rgb;
        float trapped=1.-smoothstep(.018,.52,abs(hullP.y));
        float tarnish=smoothstep(.665,.91,.77*etch.r+.31*layer.b+.095*trapped);
        float damp=smoothstep(.45,.85,etch.g+.18*layer.b-.075*etch.r);
        float pool=0.;
        diffuseColor.rgb*=mix(vec3(.87+.29*layer.b),vec3(.53,.244,.147)*(.67+.52*layer.r),tarnish);
        diffuseColor.rgb*=1.-damp*.19;
        roughnessFactor=clamp(roughnessFactor*(1.-.59*damp)+.3*tarnish,.061,.952);
        ${deck?`
          float oldWater=texture2D(roughnessMap,vRoughnessMapUv).r;
          float wDepth=etch.b*.81+layer.b*.32+.145*oldWater-.062*etch.r;
          pool=smoothstep(.54,.633,wDepth)*axes.y;
          float crust=1.-smoothstep(.005,.034,abs(wDepth-.545));
          diffuseColor.rgb*=1.-.31*pool+.14*crust;
          roughnessFactor=mix(max(roughnessFactor,.325-.11*damp),.047+.065*layer.b,pool);
        `:''}`)
       .replace('#include <metalnessmap_fragment>',`
         #include <metalnessmap_fragment>
         metalnessFactor*=1.-max(.58*pool,.74*tarnish);
       `);
     if(!deck)return;
     Object.assign(s.uniforms,{reflectMap:mirror.tex,reflectView:mirror.mat,reflectActive:mirror.on});
     s.fragmentShader='uniform sampler2D reflectMap; uniform mat4 reflectView; uniform float reflectActive;\n'+s.fragmentShader.replace('#include <normal_fragment_maps>',`
       #include <normal_fragment_maps>
       vec3 waterN=mat3(viewMatrix)*vec3(0.,1.,0.);
       vec2 ripple=texture2D(etchMap,hullP.xz*.26+vec2(globalTime*.0041,globalTime*.0018)).rb-.5;
       vec3 rippleN=waterN+mat3(viewMatrix)*vec3(ripple.x,0.,ripple.y)*.031;
       normal=normalize(mix(normal,rippleN,pool*.928));
     `).replace('#include <opaque_fragment>',`
       if(reflectActive>.5 && gl_FrontFacing){
        vec4 mirrorUV=reflectView*vec4(-vViewPosition,1.);
        vec2 rp=mirrorUV.xy/mirrorUV.w*.5+.5;
        float cosN=clamp(dot(normalize(vViewPosition),waterN),0.,1.);
        float fresnel=pow(1.-cosN,5.);
        vec2 uv=rp+clamp(normal.xy-waterN.xy,vec2(-.2),vec2(.2))*vec2(.096,.22);
        float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
        vec3 reflected=texture2DLodEXT(reflectMap,clamp(uv,.001,.999),.24+roughnessFactor*6.8).rgb;
        float reflectance=mix(.065+.091*damp+.15*fresnel,.059+.88*fresnel,pool);
        float base=smoothstep(.01,.13,cosN)*smoothstep(0.,.026,edge)*max(0.,dot(normal,waterN));
        outgoingLight=mix(outgoingLight,reflected*vec3(.89,.967,.955),reflectance*base);
       }
       #include <opaque_fragment>`);
    }
  }
  return {m,mirror}
}
export function canvasMap(w,h,fn){
  const c=document.createElement('canvas'); c.width=w;c.height=h;
  fn(c.getContext('2d'),w,h);
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;
  return t;
}
export async function loadMaps(bytes){
  const result={};
  await Promise.all(['deck','alloy','enamel'].flatMap(k=>['C','N','R'].map(async suff=>{
    const key=k+suff, img=await createImageBitmap(new Blob([await bytes(key+'.jpg')],{type:'image/jpeg'}),{imageOrientation:'flipY',colorSpaceConversion:'none'});
    const t=result[key]=new T.Texture(img);
    if(suff==='C')t.colorSpace=T.SRGBColorSpace;
    t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;t.needsUpdate=true;
  })));
  const patina=await createImageBitmap(new Blob([await bytes('patina.jpg')],{type:'image/jpeg'}),{imageOrientation:'flipY',colorSpaceConversion:'none'});
  const t=result.patina=new T.Texture(patina);
  t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;t.needsUpdate=true;
  return result;
}
