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
      void main(){
        vec2 uv=vUv*uTiling; float t=uTime*.5+23.;
        vec2 p=mod(uv*6.28318,6.28318)-250.; vec2 i=p; float c=1.; float inten=.005;
        for(int n=0;n<5;n++){
          float tt=t*(1.-(3.5/float(n+1)));
          i=p+vec2(cos(tt-i.x)+sin(tt+i.y),sin(tt-i.y)+cos(tt+i.x));
          c+=1./length(vec2(p.x/(sin(i.x+tt)/inten),p.y/(cos(i.y+tt)/inten)));
        }
        c/=5.; c=1.17-pow(c,1.4); float v=pow(abs(c),8.);
        float e=smoothstep(0.,.12,vUv.x)*smoothstep(1.,.88,vUv.x)
               *smoothstep(0.,.12,vUv.y)*smoothstep(1.,.88,vUv.y);
        gl_FragColor=vec4(uColor*v*uIntensity*e,1.);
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
      varying vec3 vW;
      void main(){vec4 wp=modelMatrix*vec4(position,1.); vW=wp.xyz;
        gl_Position=projectionMatrix*viewMatrix*wp;}`,
    fragmentShader: `
      uniform float uTime,uBoost,uGray; varying vec3 vW;
      vec3 hue(float h){vec3 p=abs(fract(h+vec3(0.,.666,.333))*6.-3.);return clamp(p-1.,0.,1.);}
      float hash31(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      void main(){
        vec3 N=normalize(cross(dFdx(vW),dFdy(vW)));
        vec3 V=normalize(cameraPosition-vW);
        float fres=pow(1.-abs(dot(N,V)),2.);
        float h=fract(uTime*.12+vW.y*.15+dot(N,vec3(.3)));
        vec3 col=hue(h)*(.25+.9*fres)+vec3(1.)*pow(fres,3.)*.8;
        col+=vec3(1.5)*step(.93,hash31(floor(vW*14.)+floor(uTime*8.)));
        col*=1.2+uBoost*3.;
        col=mix(col,vec3(dot(col,vec3(.333)))*.4,uGray);
        gl_FragColor=vec4(col,1.);
      }`
  });
}
