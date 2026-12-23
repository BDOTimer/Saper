import * as THREE from 'three';
import { uTime, uScale } from './uniforms.js';

export const GLSL_NOISE = `
  float hash21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    float a=hash21(i),b=hash21(i+vec2(1,0)),c=hash21(i+vec2(0,1)),d=hash21(i+vec2(1,1));
    return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
  float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*vnoise(p);p*=2.03;a*=.5;}return v;}
`;

export function createDomeMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: true,
    fog: false,
    uniforms: { uTime },
    vertexShader: `
      varying vec3 vDir;
      void main(){
        vDir=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float uTime; varying vec3 vDir; ${GLSL_NOISE}
      float hash31(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      void main(){
        vec3 d=normalize(vDir); float h=d.y*.5+.5;
        vec3 col=mix(vec3(.012,.05,.085),vec3(.03,.11,.16),smoothstep(.0,.4,h));
        col=mix(col,vec3(.004,.012,.03),smoothstep(.42,1.,h));
        col+=vec3(.05,.22,.26)*exp(-abs(d.y+.02)*7.)*.8;
        float au=fbm(vec2(atan(d.x,d.z)*2.,d.y*4.)+uTime*.03);
        col+=vec3(.06,.3,.28)*au*smoothstep(.05,.35,h)*smoothstep(.75,.35,h)*.5;
        col+=vec3(.25,.1,.35)*fbm(vec2(d.x*3.+uTime*.02,d.z*3.))*smoothstep(.3,.7,h)*.25;
        float st=hash31(floor(d*220.));
        float tw=.5+.5*sin(uTime*2.+st*40.);
        col+=vec3(.9,.95,1.)*step(.9975,st)*tw*smoothstep(.15,.5,h);

        col.r*=0.25;
        col.g*=0.15;
        col.b*=0.15;

        gl_FragColor=vec4(col,1.);
      }`
  });
}

export function createCausticMaterial(tiling, intensity, color) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      uTime,
      uTiling: { value: tiling },
      uIntensity: { value: intensity },
      uColor: { value: new THREE.Color(color) }
    },
    vertexShader: `
      varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      uniform float uTime,uTiling,uIntensity; uniform vec3 uColor; varying vec2 vUv;
      ${GLSL_NOISE}
      float causticLayer(vec2 uv,float t){
        vec2 p=mod(uv*6.28318,6.28318)-250.; vec2 i=p; float c=1.; float inten=.005;
        for(int n=0;n<5;n++){
          float tt=t*(1.-(3.5/float(n+1)));
          i=p+vec2(cos(tt-i.x)+sin(tt+i.y),sin(tt-i.y)+cos(tt+i.x));
          c+=1./length(vec2(p.x/(sin(i.x+tt)/inten),p.y/(cos(i.y+tt)/inten)));
        }
        c/=5.; c=1.17-pow(c,1.4); return pow(abs(c),8.);
      }
      void main(){
        vec2 uv=vUv*uTiling;
        float t=uTime*.5+23.;
        vec2 w=vec2(fbm(uv*1.6+t*.06),fbm(uv*1.6-t*.05+5.7))-.5;
        vec2 uvw=uv+w*.3;
        float c1=causticLayer(uvw,t);
        float c2=causticLayer(uvw*1.43+vec2(3.1,7.4),t*.77+9.);
        float v=c1*.72+c2*.42+c1*c2*1.5;
        v+=v*v*.3;
        float e=smoothstep(0.,.12,vUv.x)*(1.-smoothstep(.88,1.,vUv.x))
               *smoothstep(0.,.12,vUv.y)*(1.-smoothstep(.88,1.,vUv.y));
        vec3 col=uColor*v+vec3(.85,.98,1.)*pow(v,3.)*.12;
        gl_FragColor=vec4(col*uIntensity*e,1.);
      }`
  });
}

export function createTableWaterMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      uTime,
      uDetail: { value: 2 },
      uIntensity: { value: 0.98 },
      uOpacity: { value: 0.57 },
      uColor: { value: new THREE.Color(0x4f75cf) },
      uColorDeep: { value: new THREE.Color(0x03302b) },
      uScale: { value: 0.43 },
      uWarp: { value: 1.15 },
      uRipple: { value: 0.09 },
      uSparkle: { value: 0.14 },
      uDeepMix: { value: 2.0 },
      uHighlight: { value: 2.0 },
      uPool: { value: 16.9 },
      uEdge: { value: 40.5 },
      uSpeed: { value: 0.35 }
    },
    vertexShader: `
      varying vec2 vW;
      void main(){
        vec4 wp=modelMatrix*vec4(position,1.);
        vW=wp.xz;
        gl_Position=projectionMatrix*viewMatrix*wp;
      }`,
    fragmentShader: `
      uniform float uTime,uIntensity,uDetail,uOpacity;
      uniform float uScale,uWarp,uRipple,uSparkle,uDeepMix,uHighlight,uPool,uEdge,uSpeed;
      uniform vec3 uColor,uColorDeep;
      varying vec2 vW;
      ${GLSL_NOISE}
      float causticW(vec2 uv,float t){
        vec2 p=mod(uv*6.28318,6.28318)-250.; vec2 i=p; float c=1.; float inten=.005;
        for(int n=0;n<4;n++){
          float tt=t*(1.-(3.5/float(n+1)));
          i=p+vec2(cos(tt-i.x)+sin(tt+i.y),sin(tt-i.y)+cos(tt+i.x));
          c+=1./length(vec2(p.x/(sin(i.x+tt)/inten),p.y/(cos(i.y+tt)/inten)));
        }
        c/=4.; c=1.17-pow(c,1.4); return pow(abs(c),8.);
      }
      void main(){
        vec2 xz=vW;
        float r=length(vec2(xz.x*.86,xz.y*1.1));
        float pool=1.-smoothstep(5.,uPool,r);
        float edge=1.-smoothstep(max(uEdge-9.,uPool+1.),uEdge,r);
        float mask=pool*edge;
        if(mask<.002) discard;
        float t=uTime*.5*uSpeed;
        vec2 w=vec2(vnoise(xz*.32+vec2(t*.10,0.))-.5,vnoise(xz*.32+vec2(0.,-t*.08)+11.7)-.5);
        vec2 uv=xz*uScale+w*uWarp;
        float c1=causticW(uv,t+23.);
        float c=c1;
        if(uDetail>1.){
          float c2=causticW(uv*1.33+vec2(3.7,1.9),t*.74+11.);
          c=c1*.72+c2*.46+c1*c2*1.3;
        }
        vec3 col=uColor*c*1.15;
        col+=vec3(.85,.98,1.)*pow(max(c-.5,0.),3.)*uHighlight;
        float sh1=vnoise(xz*.42+vec2(t*.22,-t*.15));
        float sh2=vnoise(xz*1.1-vec2(t*.18,t*.25)+3.1);
        float rip=smoothstep(.55,.8,sh1*.62+sh2*.38);
        col+=vec3(.22,.62,.74)*rip*uRipple;
        vec2 cell=floor(xz*3.6);
        float h=hash21(cell);
        float tw=.5+.5*sin(uTime*uSpeed*(1.1+h*2.6)+h*40.);
        col+=vec3(.85,.98,1.)*step(.988,h)*pow(tw,6.)*uSparkle;
        float tint=vnoise(xz*.16+vec2(t*.04,0.));
        col+=uColorDeep*(.45+.55*tint)*uDeepMix;
        col*=mask;
        gl_FragColor=vec4(col*uIntensity,uOpacity);
      }`
  });
}

export function createBubbleMaterial(height) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: { uTime, uScale, uH: { value: height }, uOpacity: { value: 0.5 } },
    vertexShader: `
      uniform float uTime,uScale,uH; varying float vF;
      void main(){
        float h=position.y;
        float y=mod(h*uH+uTime*(.25+.35*fract(h*7.31)),uH);
        vec3 p=vec3(position.x+sin(uTime*.8+h*40.)*.12, y+.15,
                    position.z+cos(uTime*.7+h*31.)*.12);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_PointSize=(.05+.07*fract(h*3.7))*uScale/(-mv.z);
        gl_Position=projectionMatrix*mv;
        vF=smoothstep(uH,uH-1.,y)*smoothstep(0.,.5,y);
      }`,
    fragmentShader: `
      uniform float uOpacity; varying float vF;
      void main(){
        vec2 q=gl_PointCoord-.5; float d=length(q)*2.;
        float ring=smoothstep(.95,.72,d)*smoothstep(.5,.72,d);
        float hi=smoothstep(.28,.0,length(gl_PointCoord-vec2(.34,.34)));
        float a=(ring*.55+hi*.7)*vF*uOpacity;
        gl_FragColor=vec4(vec3(.65,.9,1.)*a,1.);
      }`
  });
}

export function createParticleMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: { uTime, uScale },
    vertexShader: `
      attribute vec3 aVel,aColor; attribute float aBirth,aLife,aSize;
      uniform float uTime,uScale; varying vec3 vC; varying float vF;
      void main(){
        float t=uTime-aBirth; float f=1.-t/aLife;
        if(t<0.||f<=0.){gl_Position=vec4(0.,0.,-2.,1.);gl_PointSize=0.;vF=0.;vC=vec3(0.);return;}
        vec3 p=position+aVel*t+vec3(0.,-3.5,0.)*t*t*.5;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_PointSize=aSize*(.4+.6*f)*uScale/(-mv.z);
        gl_Position=projectionMatrix*mv; vC=aColor; vF=f;
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vF;
      void main(){
        vec2 q=gl_PointCoord-.5; float d=length(q)*2.;
        float a=smoothstep(1.,.15,d); float core=smoothstep(.45,.0,d);
        vec3 col=vC*(.5+2.2*core)*(.4+1.6*vF);
        gl_FragColor=vec4(col*a*vF,1.);
      }`
  });
}

export function createMagicMaterial() {
  return new THREE.ShaderMaterial({
    fog: false,
    uniforms: { uTime, uBoost: { value: 0 }, uGray: { value: 0 } },
    vertexShader: `
      varying vec3 vW; varying vec3 vN;
      void main(){
        vec4 wp=modelMatrix*vec4(position,1.);
        vW=wp.xyz;
        vN=normalize(mat3(modelMatrix)*normal);
        gl_Position=projectionMatrix*viewMatrix*wp;
      }`,
    fragmentShader: `
      uniform float uTime,uBoost,uGray; varying vec3 vW; varying vec3 vN;
      vec3 hue(float h){vec3 p=abs(fract(h+vec3(0.,.666,.333))*6.-3.);return clamp(p-1.,0.,1.);}
      float hash31(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      void main(){
        vec3 N=normalize(vN);
        vec3 V=normalize(cameraPosition-vW);
        float fres=pow(1.-abs(dot(N,V)),2.2);
        float swirl=vW.y*.55+sin(vW.x*2.6+vW.z*1.9+uTime*.9)*.35+dot(N,vec3(.5,.35,.25))*.8;
        float h=fract(uTime*.11+swirl*.35);
        vec3 col=hue(h)*(.32+.95*fres);
        float band=pow(.5+.5*sin(h*40.+uTime*1.6+N.y*4.2),10.);
        col+=hue(fract(h+.35))*band*.22*(.4+fres);
        float spec=pow(max(dot(reflect(-V,N),normalize(vec3(.35,.8,.45))),0.),28.);
        col+=vec3(1.,.98,.92)*spec*1.1;
        col+=vec3(1.)*pow(fres,3.)*.9;
        col+=vec3(1.5)*step(.93,hash31(floor(vW*14.)+floor(uTime*8.)));
        col*=1.15+uBoost*3.;
        col=mix(col,vec3(dot(col,vec3(.333)))*.4,uGray);
        gl_FragColor=vec4(col,1.);
      }`
  });
}
