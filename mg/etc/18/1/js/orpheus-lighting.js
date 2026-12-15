import * as T from 'three';
const {exp,cos,sin,abs,sqrt,atan2,min,max,pow}=Math, V=T.Vector3;
const sat=x=>min(max(0,x),1);
const mix=(a,b,x)=>a+(b-a)*x;
const smooth=(a,b,v)=>{let x=sat((v-a)/(b-a));return x*x*(3-2*x)};
// The angular output of the headlight. A central collimator and its broader
// reflector share the same pupil. Faint machining errors catch the edge of the beam.
function pupil(){
 const n=512, bytes=new Uint8Array(4*n*n);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=(x+.5)/n*2-1,v=(y+.5)/n*2-1;
    const a=atan2(v,u),r=sqrt(u*u+v*v*.953);
    const w=r*(1+.012*cos(5*a+.374)+.004*sin(11*a+1.36)+.002*sin(23*a));
    const bull=.574*exp(-w*w*15.8)+.258*exp(-pow(w*2.84,4));
    const spill=.145*exp(-w*w*1.9)+.042*exp(-pow((w-.61)*20,2))+.025*exp(-pow((w-.47)*33,2));
    const ridge=1.+.024*cos(a*10.8+w*1.7)*w+.024*cos(a*26+w*.91)*w+.016*cos(w*84+sin(a*6))*smooth(.13,.33,w);
    const I=(bull+spill)*ridge*(1-smooth(.75,.99,w));
    const j=4*(y*n+x);
    bytes[j]=sat(I*(.977+.26*exp(-((w-.64)**2)*410)))*255;
    bytes[j+1]=sat(I)*255;
    bytes[j+2]=sat(I*(.933+.29*smooth(.08,.39,w)))*255;bytes[j+3]=255;
 }
 const lens=new T.DataTexture(bytes,n,n,T.RGBAFormat);
 lens.minFilter=T.LinearMipmapLinearFilter;lens.magFilter=T.LinearFilter;lens.generateMipmaps=true;lens.needsUpdate=true;
 return lens;
}
export function makeLights(scene,cam,fixtures,m){
 // Finite emitter aperture. In the near field of the optics, the projected
 // iris does not fill the cone yet. Keep the beam off the suit itself.
 const key='directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;';
 T.ShaderChunk.lights_fragment_begin=T.ShaderChunk.lights_fragment_begin.replace(key,`
   float pupilDistance=length(spotLight.position-geometryPosition);
   float coverage=smoothstep(.54,1.64,pupilDistance);
   directLight.color*=inSpotLightMap?spotColor.rgb*coverage:vec3(0.);
 `);
 const hemi=new T.HemisphereLight(0xc5dde2,0x3b4446,.063);
 const lamp=new T.SpotLight(0xf4fbff,126,32,.583,.36,2);
 lamp.map=pupil();lamp.name='D09 / Fresnel head unit';
 const pools=[0,1].map(i=>new T.SpotLight(0xd8f7ff,0,11,1.15,.83,2));
 const aura=new T.PointLight(0x59deff,.08,1.03),arc=new T.PointLight(0xa1f5ff,0,6.74),danger=new T.PointLight(0xff3411,0,9.4);
 const bounce=new T.PointLight(0xcdf4f6,0,5.7);
 scene.add(hemi,aura,arc,danger,bounce);
 for(let l of [lamp,...pools]){
    scene.add(l,l.target);l.castShadow=true;
    l.shadow.mapSize.setScalar(l===lamp?1536:1024);
    l.shadow.normalBias=l===lamp?.007:.014;
    l.shadow.bias=l===lamp?-.000064:-.00018;
    l.shadow.camera.near=l===lamp?.23:.14;l.shadow.camera.updateProjectionMatrix();
 }
 lamp.userData.pools=pools;
 const lights=Array.from({length:11},()=>{let l=new T.PointLight(0xffffff,0,7.7,2);scene.add(l);return l});
 const forward=new V(),right=new V(),ahead=new V(),dist=new V(),loc=new V(),proj=new V(),want=new V(),source=new V(),soft=new V();
 const selected=[],over=[];
 let previous=-10,prevZone=-1,surge=0,beamPower=1;
 // Shipboard faults. Changing only the electrical load avoids sudden camera exposure changes.
 function update(p,zone,dt,tip,nearZones,anchor){
   const t=p.t,x=p.x,z=p.z,hall=zone%2,alarm=p.alarm||0;
   const cut=prevZone!==zone||abs(z-previous)>.8||!dt;
   previous=z;prevZone=zone;
   const eclipse=smooth(1.85,2.68,Math.abs(sin(t*.73+zone*9)+sin(t*.39+.4)+sin(t*.62-.84)));
   const fault=zone===2?.61:zone===4?.77:zone===6?.69:.33;
   const outage=smooth(0,.32,p.blackout||0);
   surge=mix(surge,(1-fault*eclipse)*(1-.978*outage),cut?1:1-exp(-dt*(outage>.8?49:12)));
   if(m.lamp?.color?.setHex)m.lamp.color.setHex(0xe7fff9).multiplyScalar(5.*surge*surge);
   if(m.warning?.color?.setHex)m.warning.color.setHex(0xff3219).multiplyScalar(4.+alarm*1.46+outage*1.75);
   cam.getWorldDirection(forward);
   right.set(cos(p.yaw),0,-sin(p.yaw));
   ahead.set(-sin(p.yaw),0,-cos(p.yaw));
   if(anchor?.getWorldPosition){
     anchor.getWorldPosition(source);
     source.addScaledVector(right,.044).addScaledVector(forward,.066)
   }else source.set(x,1.655,z).addScaledVector(right,.218).addScaledVector(ahead,.252);
   lamp.position.copy(source);
   want.copy(cam.position).addScaledVector(forward,7.2-1.6*p.aim).sub(source).normalize();
   want.y+=.008*sin(t*2.46)+.013*(p.land||0)-.067*(1-p.aim)-.18*sin(p.reload*Math.PI);
   want.addScaledVector(right,.005*sin(t*2.32)+.058*p.hit+.006*p.strafe);
   soft.lerp(want,cut?1:1-exp(-dt*(18+31*p.aim))).normalize();
   lamp.target.position.copy(source).addScaledVector(soft,8);
   beamPower=mix(beamPower,p.flash,cut?1:1-exp(-dt*(p.flash?48:79)));
   lamp.angle=.612-.144*p.aim;
   lamp.intensity=(112+52*p.aim)*beamPower*(1-.79*p.dead)*(1-.034*sin(t*1.74));
   // The lit patch scatters light back onto nearby trim. Approximate the first
   // bounce by intersecting the beam with the main pressure envelope.
   let far=9;
   const width=hall?5.58:2.42;
   if(abs(soft.x)>.001)far=min(far,(Math.sign(soft.x)*width-source.x)/soft.x);
   if(soft.y<-.01)far=min(far,-source.y/soft.y);
   if(soft.y>.01)far=min(far,((hall?8.5:3.75)-source.y)/soft.y);
   if(abs(soft.z)>.001){
     const front=soft.z<0,deckEdge=-24*(zone+(front?1:0))+(front?.28:-.28);
     if(!nearZones.includes(front?zone+1:zone-1))far=min(far,(deckEdge-source.z)/soft.z);
   }
   far=max(.45,far);
   bounce.position.copy(source).addScaledVector(soft,far*.77);
   bounce.intensity=.016*lamp.intensity/(.6+.091*far*far);
   selected.length=over.length=0;
   loc.set(x,1.37,z).addScaledVector(ahead,hall?3.2:3.83);
   for(let f of fixtures){
      if(!nearZones.includes(f.i))continue;
      dist.subVectors(f.pos,loc);
      f.d=dist.lengthSq()*(f.kind==='overhead'?.66:1);
      const u=f.phase+t;
      let mod=1;
      if(f.faulty&&sin(u*1.49)>.22){
         mod=.76+.24*sin(37*u)*cos(14*u)+.064*sin(u*76.3);
         mod*=1-.89*smooth(.69,.84,sin(5.14*u)*sin(16.1*u))
      }
      const failsafe=f.col.r>f.col.g*1.6?.36:0;
      f.elec=mod*max(surge,failsafe)*(1-.41*alarm);
      f.shadow=0;
      if(f.kind==='overhead')over.push(f);
      selected.push(f)
   }
   over.sort((a,b)=>a.d-b.d);
   selected.sort((a,b)=>a.d-b.d);
   // Reserve shadow slots for the two working fixtures carrying the highest
   // load in the visible span. An overlap zone keeps the swap out of the beam.
   for(let i=0;i<pools.length;i++){
      const l=pools[i];
      let f=over[i];
      if(!f){l.intensity=0;continue}
      l.position.copy(f.pos);
      l.target.position.set(f.pos.x*.79,.1,f.pos.z-.032);
      l.distance=f.range*1.17;
      l.angle=hall?1.03:1.166;
      l.color.copy(f.col);
      f.shadow=over.length>2?smooth(0,11,over[2].d-f.d):1;
      l.intensity=f.e*(hall?.81:.72)*f.elec*f.shadow;
   }
   for(let j=0;j<lights.length;j++){
     const f=selected[j],l=lights[j];if(!f){l.intensity=0;continue}
     const ceiling=f.kind==='overhead';
     const scale=ceiling?mix(.398,.073,f.shadow):hall?.56:.62;
     l.color.copy(f.col);l.position.copy(f.pos);
     const boundary=selected[lights.length];
     const attenuation=boundary?mix(.28,1,smooth(0,13,boundary.d-f.d)):1;
     l.intensity=f.e*scale*f.elec*sat(1.24-f.d*.003)*(f.shadow>0?1:attenuation);
     l.distance=f.range
   }
   // Low-color ambient response from the environment, kept subordinate to direct light.
   const emissive=hall?.139:.115;
   scene.environmentIntensity=emissive*(.77+.23*surge)*(1-.72*outage);
   hemi.intensity=(hall?.088:.065)*(.64+.36*surge)*(1-.78*outage);
   aura.position.set(x,1.461,z).addScaledVector(ahead,-.388);
   aura.color.setHex(p.hp<.27?0xff3914:0x51e2f1);
   aura.intensity=.085*p.hp+.019+p.heal*.45;
   arc.position.copy(tip);
   arc.intensity=pow(p.fire,2.3)*17+p.pulse*p.pulse*25;
   danger.position.set(1.76,2.12,z-2.43);danger.intensity=(.5+.5*sin(t*5.85))**3*alarm*19+p.hit*4;
   scene.fog.color.setHex(zone===3?0x22130f:hall?0x0a1216:0x0f1818);
   scene.fog.density=hall?.027:.038;
   scene.background.copy(scene.fog.color);
 }
 return {lights,lamp,update}
}
