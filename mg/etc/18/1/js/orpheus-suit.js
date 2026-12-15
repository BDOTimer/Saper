import * as T from 'three';

// D-09. Deterministic, wrap-safe finish for skinned parts. Surface differences
// survive closeups without a screen-space shader or an external texture.
function finish(cloth = false){
    const n = cloth ? 512 : 1024, mask=n-1;
    let seed=cloth? 31987 : 41;
    const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    const bytes=()=>new Uint8Array(n*n*4), diffuse=bytes(), normal=bytes(), rm=bytes();
    const rough=new Float32Array(n*n),cavity=new Float32Array(n*n),strikes=new Float32Array(n*n);
    const idx=(x,y)=>(x&mask)+(y&mask)*n;
    // Multiscale oxide/grime field.
    for(let g=4;g<=n;g*=2){
        const step=n/g, weight=Math.pow(4/g,.29);
        const a=Float32Array.from({length:g*g},()=>rnd()-.5);
        const at=(x,y)=>a[(x&(g-1))+g*(y&(g-1))];
        for(let y=0,i=0;y<n;++y){
            const v=y/step,j=v|0,t=v-j;
            for(let x=0;x<n;x++,i++){
                const u=x/step,k=u|0,s=u-k;
                rough[i]+=weight*((at(k,j)*(1-s)+at(k+1,j)*s)*(1-t)+(at(k,j+1)*(1-s)+at(k+1,j+1)*s)*t);
            }
        }
    }
    if(!cloth) for(let i=0;i<8250;i++){
        let x=rnd()*n,y=rnd()*n,theta=rnd()*Math.PI*2;
        const len=2+Math.pow(rnd(),6)*85,amount=Math.pow(rnd(),2)*.79+.12;
        for(let j=0;j<len;j++){
            const k=idx(x|0,y|0);
            strikes[k]=Math.max(strikes[k],(.4+.6*rnd())*amount*Math.sin(Math.PI*j/len));
            theta+=(rnd()-.5)*.095;
            x+=Math.cos(theta);y+=Math.sin(theta);
        }
    }
    // Micropitting distributed in islands. On cloth the same channels carry
    // a staggered twill pattern with different crest heights in each direction.
    if(!cloth) for(let i=0;i<930;i++){
        const x=rnd()*n,y=rnd()*n,rad=1+18*rnd()**3, count=1+rad*rnd()*1.8;
        for(let j=0;j<count;j++){
            const u=x+(rnd()-.5)*rad*2,v=y+(rnd()-.5)*rad*2;
            const k=idx(u|0,v|0),a=rnd()*.77;
            strikes[k]=max(strikes[k],a);
            if(a>.63)strikes[idx((u+1)|0,v|0)]=a*.7;
        }
    }
    for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++,i++){
        const patina=rough[i],scuff=strikes[i];
        const grain=rnd()-.5;
        const twill=cloth ? Math.sin(x*Math.PI/2+((y>>2)%2)*Math.PI)*.84+Math.cos((x+y)*Math.PI*.5)*.66+Math.sin((x-y)*Math.PI*.25)*.26 : 0;
        const oxide=rough[idx(x*3+42,y+138)];
        const dirt=clamp(.29+patina*.81+.23*oxide,0,.93);
        const etch=clamp(.42+.47*patina+.57*scuff+.54*grain+.24*oxide,0,1);
        const value=clamp(261-92*dirt+grain*37-126*scuff+twill*28,51,255);
        const j=i<<2;
        diffuse[j]=value;diffuse[j+1]=max(0,value-13*dirt);
        diffuse[j+2]=max(0,value-21*dirt);diffuse[j+3]=255;
        cavity[i]=grain*.21+patina*.69+oxide*.14-scuff*.92+twill*.39;
        rm[j]=255*etch;
        rm[j+1]=clamp(191+patina*84+oxide*29+grain*29-93*scuff,70,255);
        rm[j+2]=clamp(249-75*dirt+scuff*66,100,255);rm[j+3]=255;
    }

    for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++,i++){
        const dx=cavity[idx(x-1,y)]-cavity[idx(x+1,y)],dy=cavity[idx(x,y-1)]-cavity[idx(x,y+1)],f=127/Math.hypot(dx,dy,1);
        const j=i<<2;normal[j]=128+dx*f;normal[j+1]=128+dy*f;normal[j+2]=128+f;normal[j+3]=255;
    }
    function map(bytes,srgb=false){
        const tex=new T.DataTexture(bytes,n,n,T.RGBAFormat);
        if(srgb)tex.colorSpace=T.SRGBColorSpace;
        tex.wrapS=tex.wrapT=T.RepeatWrapping;
        tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
        tex.anisotropy=4;tex.generateMipmaps=true;tex.needsUpdate=true;
        if(cloth)tex.repeat.set(2.7,2.7);
        return tex;
    }
    return {color:map(diffuse,true),normal:map(normal),rm:map(rm)};
}

const V=T.Vector3,Q=T.Quaternion,E=T.Euler;
const {sin,cos,PI,abs,max,min}=Math;
const {lerp,clamp}=T.MathUtils;
const down=new V(0,-1,0),up=new V(0,1,0);
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);

// The five contact windows share the optical material. Their secondary UV
// encodes a fixed circuit number, keeping the gauge to the original draw call.
function cellWindow(mesh,m,charge){
    const geo=mesh.geometry;
    if(!geo.attributes.uv1)return;
    geo.setAttribute('suitCircuit',geo.attributes.uv1);
    m.customProgramCacheKey=()=> 'orpheus-window-v1';
    m.onBeforeCompile=shader=>{
        shader.uniforms.uCells=charge;
        shader.vertexShader='attribute vec2 suitCircuit; varying float vCircuit;\n'+shader.vertexShader
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCircuit=suitCircuit.x*8.;');
        shader.fragmentShader='varying float vCircuit; uniform vec2 uCells;\n'+shader.fragmentShader
            .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
                if(vCircuit>.5){
                    float cell=floor(vCircuit+.5)-1.;
                    float level=clamp(.5*uCells.x-cell,0.,1.);
                    float progress=uCells.y;
                    float sweep=7.*progress-cell-1.;
                    float power=smoothstep(0.,.06,progress)*(1.-smoothstep(.91,1.,progress));
                    float lit=mix(.012+level*level*.988,.046+.37*smoothstep(.1,.7,sweep)+1.2*exp(-2.5*sweep*sweep),power);
                    diffuseColor.rgb*=.055+.64*lit;
                    totalEmissiveRadiance*=lit;
                }`);
    };
}

// Pigment, thin-film thickness and flow direction in one tile. The large
// stains are pressure splashes with irregular crowns and satellite beads.
// Gravity draws narrow lines below a subset of the heavier droplets.
function stainTexture(){
    const n=512,mask=n-1,tau=2*Math.PI;
    let seed=92731;
    const rng=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
    const layer=new Float32Array(n*n);
    const at=(x,y)=>(x&mask)+((y&mask)<<9);
    function dab(x,y,r,load,shear=0){
        const a=rng()*tau,b=rng()*tau,rad=Math.ceil(1.34*r);
        for(let j=-rad;j<=rad;j++){
            const u=j/r;
            for(let i=-rad;i<=rad;i++){
                const v=i/r;
                let d=u*u+v*v;
                if(d>1.8)continue;
                if(r>4&&d>.27){
                    const theta=Math.atan2(u,v);
                    d*=1+.175*sin(theta*7+a)+.086*cos(theta*16+b)+.136*(rng()-.5);
                }
                if(d>=1)continue;
                const k=at(Math.round(x+i+j*shear),Math.round(y+j));
                layer[k]=max(layer[k],load*(.48+.52*Math.sqrt(1-d))*min(1,(1-d)*r));
            }
        }
    }
    for(let i=0;i<27;i++){
        const x=rng()*n,y=rng()*n,r=1+rng()**2*15,skew=(rng()-.5)*.8;
        dab(x,y,r,.92,skew);
        const count=Math.ceil(9+r*3);
        for(let j=0;j<count;j++){
            const theta=tau*rng(),u=sin(theta),v=cos(theta);
            const dist=(.49+rng()**2*4.13)*r;
            dab(x+u*dist,y+v*dist,.7+r*.34*rng()**3,.59+.39*rng(),skew+.17*u);
        }
        if(r<6)continue;
        const run=r*(2+5*rng()),g=1.2+1.32*rng(),start=x+skew*r*.31;
        let ox=start;
        for(let j=0;j<run;j+=1){
            ox+=.34*(rng()-.5)+.07*sin(j*.16);
            dab(ox,y-j,g*(1-.17*sin(j*.27)),.79-.31*j/run);
        }
        dab(ox,y-run,g*1.81,.95);
    }
    for(let i=0;i<631;i++)dab(rng()*n,rng()*n,.73+rng()**3*2.1,.58+.42*rng(),(rng()-.5)*.68);
    const pixels=new Uint8Array(n*n*4);
    for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++,i++){
        const j=i<<2;
        const dx=layer[at(x-1,y)]-layer[at(x+1,y)];
        const dy=layer[at(x,y-1)]-layer[at(x,y+1)];
        pixels[j]=255*layer[i];pixels[j+1]=127+dx*125;pixels[j+2]=127+dy*125;pixels[j+3]=255;
    }
    const stains=new T.DataTexture(pixels,n,n,T.RGBAFormat);
    stains.wrapS=stains.wrapT=T.RepeatWrapping;
    stains.generateMipmaps=true;stains.minFilter=T.LinearMipmapLinearFilter;
    stains.magFilter=T.LinearFilter;stains.anisotropy=4;stains.needsUpdate=true;
    return stains;
}

// Convexity is measured from the high-density bind mesh during export. A
// second, incommensurate pass through the packed finish mask breaks up chips
// at curved seams without moving the grime across deforming armor.
function enamelWear(mesh, material, stain, amount) {
    const geo=mesh.geometry;
    if(!geo.attributes.uv1)return;
    geo.setAttribute('suitEdge',geo.attributes.uv1);
    material.customProgramCacheKey=()=> 'orpheus-gasket-v3';
    material.onBeforeCompile=shader=>{
        shader.uniforms.suitStain=stain;
        shader.uniforms.suitFluid=amount;
        shader.vertexShader='attribute vec2 suitEdge; varying vec2 vSuitEdge;\n'+shader.vertexShader
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSuitEdge=suitEdge;');
        shader.fragmentShader='uniform sampler2D suitStain; uniform float suitFluid; varying vec2 vSuitEdge;\n'+shader.fragmentShader
            .replace('#include <map_fragment>',`#include <map_fragment>
                vec3 seal = texture2D(roughnessMap,vRoughnessMapUv).rgb;
                vec3 film = texture2D(roughnessMap,vRoughnessMapUv*vec2(2.15,0.82) + vec2(.137,.197)).rgb;
                float abrasion = clamp(1.1*vSuitEdge.x+.43*vSuitEdge.y+.22*film.r+.49*seal.r,0.,2.);
                float exposed = smoothstep(1.31,1.55,abrasion);
                float impact = smoothstep(0.73,0.91,seal.r)*.57;
                float dull = (1.-smoothstep(.14,.49,film.r)) * (1.-smoothstep(.42,.76,vSuitEdge.y));
                vec3 primer=vec3(.13,.086,.058);
                diffuseColor.rgb=mix(diffuseColor.rgb, primer, smoothstep(1.16,1.38,abrasion)*.61);
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.35,.29)*(.62+.55*film.r),max(impact,exposed)*.83);
                diffuseColor.rgb*=vec3(1.)-dull*vec3(.18,.28,.35);
                float fluidMask=0.;
                vec2 fluidSlope=vec2(0.);
                if (suitFluid>.001) {
                    vec2 bind=vRoughnessMapUv;
                    vec3 stainA=texture2D(suitStain,bind*.721+vec2(.41,.87)).rgb;
                    vec3 stainB=texture2D(suitStain,bind*vec2(1.34,1.16)+vec2(.91,.53)).rgb;
                    vec3 fluid=stainA.r>=stainB.r ? stainA : stainB;
                    float thickness=clamp(fluid.r*1.14 + (seal.r-.56)*.16,0.,1.);
                    float limit=.41-.376*suitFluid;
                    fluidMask=smoothstep(limit,limit+.31,thickness)*smoothstep(0.,.31,suitFluid);
                    vec3 hemoglobin=mix(vec3(.205,.022,.011),vec3(.045,.0022,.0015),thickness);
                    diffuseColor.rgb=mix(diffuseColor.rgb,hemoglobin,fluidMask*.94);
                    fluidSlope=(fluid.gb-vec2(.498))*fluidMask;
                }
            `)
            .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
                 roughnessFactor=clamp(roughnessFactor+.13*dull+.065*(film.g-.71)-.13*exposed,.225,.9);
                 roughnessFactor=mix(roughnessFactor, .34-.188*suitFluid, fluidMask);`)
            .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
                 #ifdef USE_NORMALMAP_TANGENTSPACE
                    normal=normalize(normal+tbn*vec3(fluidSlope*.32,0.));
                 #endif`)
            .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
                 metalnessFactor = mix(metalnessFactor*.88, .84,max(impact,exposed))*(1.-fluidMask*.96);`);
    };
}


// Stable spring integration across frame-rate changes. Subdivide only on stalls.
const mass=()=>({x:0,v:0});
function spring(body,goal,omega,zeta,dt){
    const steps=Math.ceil(min(.095,dt)*omega*3);
    if(!steps)return body.x;
    const h=min(.095,dt)/steps;
    for(let i=0;i<steps;i++){
        body.v+=(omega*omega*(goal-body.x)-2*omega*zeta*body.v)*h;
        body.x+=h*body.v;
    }
    return body.x;
}

export function createSuit(gltf){
    const root=gltf.scene,bones={},leds=[],cold=[],metal=finish(),fabric=finish(true);
    let lens,lowHold=0;
    const charge={value:new T.Vector2(10,0)};
    const wet={value:0},stain={value:stainTexture()};
    root.traverse(o=>{
        if(o.isBone)bones[o.name]=o;
        if(!o.isMesh)return;
        o.castShadow=o.receiveShadow=true;
        o.frustumCulled=false;
        const m=o.material,name=m.name;
        if(name.startsWith('Vital')){
            leds[Number(name.slice(5))]=m;
            m.vertexColors=false;m.color.setHex(0x182324);
        }else if(name==='Lamp'){
            lens=m;m.vertexColors=false;m.color.setHex(0x142426);
        }else if(name==='Ice'){
            cellWindow(o,m,charge);cold.push(m);m.emissiveIntensity=2.6;
        }else if(name==='Amber'){
            m.emissiveIntensity=3.5;
        }else if(name!=='Glass'){
            const tex=name==='Weave'?fabric:metal;
            m.map=tex.color;m.normalMap=tex.normal;m.metalnessMap=m.roughnessMap=tex.rm;
            m.normalScale.setScalar(name==='Weave'?.71:name==='Seal'?.24:.59);
            m.roughness=Math.min(1,m.roughness*1.23);
            m.envMapIntensity=1.19;
            if(name==='Ceramic'||name==='Metal')enamelWear(o,m,stain,wet);
        }
        m.needsUpdate=true;
    });
    const {Pelvis:hip,Lumbar:lumbar,Chest:chest,Neck:neck,Helmet:head,Inductor:tool}=bones;
    const lamp=new T.Object3D();
    lamp.name='Right brow beam';
    lamp.position.set(.1331,.157,-.226);
    head.add(lamp);
    const tip=new T.Object3D();
    tip.name='Field terminus';
    tip.position.set(-.029,.098,-.448);
    tool.add(tip);
    const mounts=[['L',-1],['R',1]].map(([id,s])=>({
        s,arm:bones['Arm'+id],fore:bones['Fore'+id],hand:bones['Hand'+id],
        yoke:bones['Yoke'+id],ankle:new V(),toe:bones['Toe'+id],footYaw:0,lift:0,flex:0,planted:false,
        hose:bones['Return'+id],pull:Array.from({length:3},(_,i)=>({b:bones['Pull'+id+i],x:mass(),z:mass()})),
        thumb:[bones['Thumb'+id+'0'],bones['Thumb'+id+'1']],
        fingers:Array.from({length:12},(_,i)=>bones['Digit'+id+Math.floor(i/3)+(i%3)]),
        thigh:bones['Thigh'+id],shin:bones['Shin'+id],boot:bones['Boot'+id]
    }));
    let phase=.5,motion=0,sprint=0,lateral=0,heading=0,twist=0;
    const frame=new Map();
    for(const b of Object.values(bones))frame.set(b,{p:new V(),q:new Q()});
    // Keep solver coordinates local to the character. No dependence on camera
    // matrices or the render loop's world transform ordering.
    const tmpQ=new Q(),tmpE=new E();
    function place(b){
        const f=frame.get(b),u=frame.get(b.parent);
        if(u){
            f.q.multiplyQuaternions(u.q,b.quaternion);
            f.p.copy(b.position).applyQuaternion(u.q).add(u.p);
        }else{
            f.q.copy(b.quaternion);f.p.copy(b.position);
        }
        return f;
    }
    function orient(b,q){
        b.quaternion.copy(frame.get(b.parent).q).invert().multiply(q);
        return place(b);
    }
    function pose(b,x,y,z){
        b.quaternion.setFromEuler(tmpE.set(x,y,z,'YXZ'));
        return place(b);
    }
    const end=new V(),pole=new V(),dir=new V(),offset=new V(),elbow=new V(),twistQ=new Q();
    function solve(a,b,target,pole,la,lb,yaw=0){
        const pivot=place(a).p;
        dir.subVectors(target,pivot);
        const len=clamp(dir.length(),abs(la-lb)+.0005,la+lb-.0001);
        dir.normalize();
        // Law of cosines, then project pole onto normal plane through bend.
        const axial=(len*len+la*la-lb*lb)/(2*len);
        offset.copy(pole).addScaledVector(dir,-pole.dot(dir)).normalize();
        elbow.copy(dir).multiplyScalar(axial).addScaledVector(offset,Math.sqrt(max(0,la*la-axial*axial)));
        twistQ.setFromAxisAngle(up,yaw);
        orient(a,tmpQ.setFromUnitVectors(down,elbow.normalize()).multiply(twistQ));
        offset.copy(elbow).multiplyScalar(-la).addScaledVector(dir,len);
        orient(b,tmpQ.setFromUnitVectors(down,offset.normalize()).multiply(twistQ));
    }
    const toolQ=new Q(),toolPos=new V(),wrist=new V(),targetQ=new Q();
    let oldX=0,oldZ=0,oldYaw=0,oldSpeed=0,oldValid=false,strideLength=0,settle=0;
    const sway=mass(),lunge=mass(),compress=mass(),jolt=mass(),gimbal=mass(),drag=mass();
    const api={root,tip,head,lamp,bones,update,lastStep:false,stepSide:1};
    function update(p){
        const {t=0,dt=0,speed=0,forward=1,strafe=0,aim=0,pitch=0,fire=0,hit=0,reload=0,dead=0,hp=1,heal=0,evade=0,pulse:shock=0}=p;
        // Slide-free stance from measured character displacement. In the
        // inspection scene the root is static, so integrate the desired pace.
        const prev=phase,alive=1-dead;
        const yawNow=root.rotation.y,dx=root.position.x-oldX,dz=root.position.z-oldZ;
        const spin=Math.atan2(sin(yawNow-oldYaw),cos(yawNow-oldYaw));
        const observed=oldValid&&dx*dx+dz*dz<.64&&abs(spin)<.75;
        const yawRate=clamp(p.turn??(observed&&dt>0?spin/dt:0),-9,9);
        const inertia=clamp((p.accel??(dt>0?(speed-oldSpeed)/dt:0))/12,-1,1);
        const pivot=smooth((abs(yawRate)-.5)/3.9)*(1-smooth(speed/.38));
        const gaitSpeed=max(speed,.59*pivot),moving=gaitSpeed>.1;
        const cadence=min(4.02,1.42+.615*gaitSpeed);
        oldX=root.position.x;oldZ=root.position.z;oldYaw=yawNow;oldSpeed=speed;oldValid=true;
        if(moving)phase+=dt*cadence;
        else if(motion<.003)phase=.51;
        api.lastStep=moving&&Math.floor(phase)>Math.floor(prev)&&dead<.12;
        if(api.lastStep)api.stepSide=(Math.floor(phase)&1)?-1:1;
        const run=smooth((speed-1.6)/2.11)*(1-aim*.79);
        sprint=lerp(sprint,run,1-Math.exp(-dt*9));
        motion=lerp(motion,smooth(gaitSpeed/.64),1-Math.exp(-dt*(moving?13:10)));
        const w=phase*PI,walk=motion*alive;
        const breath=sin(t*(2.19+.37*(1-hp)))+.24*sin(t*3.37+.4);
        const follow=1-Math.exp(-dt*15);
        if(moving||motion<.05){
            heading=lerp(heading,clamp(forward,-1,1),follow);
            lateral=lerp(lateral,clamp(strafe,-1,1),follow);
            twist=lerp(twist,clamp(strafe,-1,1)*(forward<-.1?-1:1),follow);
        }
        strideLength=lerp(strideLength,min(.396,(.545-.187*sprint)*speed/cadence),1-Math.exp(-dt*18));
        const fwd=heading,lat=lateral,rot=twist*walk;
        const side=sin(w-.22)*walk,cycle=cos(w)*walk;
        const pulse=cos(2*w-.27)*walk,load=sin(reload*PI),hurt=hit*alive;
        const dodge=sin(clamp(evade/.39,0,1)*PI)*alive;
        const wave=sin(clamp(shock,0,1)*PI)*alive;
        const repair=sin(heal*PI)*alive*(1-aim)*(1-load);
        const kneel=smooth(dead*1.94),slump=smooth((dead-.29)*1.42);
        const kick=fire*fire, impact=max(p.land||0,api.lastStep?walk:0);
        const steer=spring(sway,yawRate*.128,15,.83,dt);
        const push=spring(lunge,inertia,12,.79,dt);
        const sink=spring(compress,impact,29,.64,dt);
        const recoil=spring(jolt,kick+.86*hurt+.21*wave,28,.54,dt);
        const carrier=spring(gimbal,steer-.39*side,16,.71,dt);
        const lag=spring(drag,push+.64*recoil,12,.64,dt);
        const bob=(.020+.018*sprint)*pulse+.026*sink+.003*breath;
        hip.position.set(.033*side+.19*slump+.009*steer,.958-.028*sprint-.017*aim-.015*walk-bob-.028*hurt-.033*load-.425*kneel-.314*slump-.17*dodge-.087*wave,.012*sprint+.026*aim+.065*kneel-.11*slump+.014*push);
        pose(hip,-.021-.028*sprint-.039*hurt-.18*kneel-.016*push,.134*fwd*cycle-.075*aim-.97*rot-.14*steer,.044*side-.033*lat*walk-.91*slump);
        const hipF=frame.get(hip);
        let adjust=0;
        for(const m of mounts){
            const {s,thigh,ankle}=m;
            const u=((phase+(s<0?1:0))*.5)%1;
            const contact=.545-.187*sprint,onGround=u<contact;
            const q=onGround?u/contact:(u-contact)/(1-contact);
            const spread=onGround?1-2*q:-1+2*smooth(q);
            const lift=onGround?0:sin(q*PI)**1.67;
            const toe=walk*(onGround?-.147*(1-smooth(q/.24))+.305*smooth((q-.61)/.39):.305+.335*sin(q*PI)-.452*smooth(q));
            const flex=toe+1.11*kneel;
            let x=s*(.134+.018*aim+.029*lift*walk+.095*slump-.055*abs(rot))+strideLength*walk*spread*lat;
            let z=-.075*s*(1-walk)+.173*s*rot-strideLength*walk*spread*fwd+.505*kneel-.12*slump;
            const lock=observed&&moving&&onGround&&m.planted&&dead<.02;
            if(lock&&(dx*dx+dz*dz>1e-9||abs(spin)>1e-5)){
                const px=ankle.x*cos(spin)-ankle.z*sin(spin)-dx*cos(yawNow)+dz*sin(yawNow);
                const pz=ankle.x*sin(spin)+ankle.z*cos(spin)-dx*sin(yawNow)-dz*cos(yawNow);
                const weight=(1-smooth((q-.68)/.32))*.995;
                x+=clamp(px-x,-.073,.073)*weight;
                z+=clamp(pz-z,-.076,.076)*weight;
            }
            m.planted=moving&&onGround;
            m.lift=lift;m.flex=flex;
            const footYaw=-s*.095-rot*.93;
            m.footYaw=lock?footYaw+clamp(m.footYaw-spin-footYaw,-.53,.53)*(1-smooth((q-.67)/.33)):footYaw;
            const bend=m.toe?max(0,toe)*.85*(onGround?1:1-smooth(q/.36))*alive:0;
            if(m.toe)m.toe.rotation.x=bend;
            const heel=.111*cos(flex)-.09191*sin(flex);
            const sole=.078*cos(flex)+.12779*sin(flex)+.033*cos(flex-bend)+.08407*sin(flex-bend);
            ankle.set(x,max(heel,sole)+walk*lift*(.074+.092*sprint)+.013*kneel,z);
            // Lower the centre of mass before IK when either leg would overextend.
            const hipJoint=place(thigh).p;
            const lateral2=(ankle.x-hipJoint.x)**2+(ankle.z-hipJoint.z)**2;
            const reach=Math.sqrt(max(.21,.845**2-lateral2));
            adjust=max(adjust,hipJoint.y-ankle.y-reach);
        }
        settle=lerp(max(settle,adjust),adjust,1-Math.exp(-dt*22));
        hip.position.y-=min(.115,settle)*alive;
        place(hip);
        pose(lumbar,-.061-.081*sprint-.046*load-.037*hurt-.16*slump-.13*dodge*fwd-.034*push,-.13*cycle*fwd-.16*aim+.53*rot+.095*steer,-.033*side+.04*hurt-.23*dodge*lat+.027*steer);
        pose(chest,-.061+.012*breath-.071*sprint+.137*hurt+.063*kick+.055*recoil-.075*load-.25*slump+pitch*(.15+.2*aim)-.12*wave-.038*lag,-.115*cycle*fwd-.18*aim+.039*load+.09*hurt+.32*rot+.12*repair+.07*steer,.028*side+.06*aim-.081*lat*walk+.064*load-.1*hurt-.14*dodge*lat+.049*steer);
        pose(neck,.043+.014*breath-.12*load-.17*kneel+.16*pitch+.027*push-.015*sink,.055*aim+.035*sin(t*.84)+.08*steer,-.023*side);
        pose(head,.055+.119*sprint+.009*breath-.11*load-.18*slump+.008*cycle+.48*pitch+.086*aim*pitch-.17*repair-.036*recoil+.032*lag,.25*aim+.056*sin(t*1.12)*(1-aim)+.065*cycle*fwd+.12*rot+.12*repair-.066*carrier,.08*hurt-.056*aim-.038*lat*walk-.052*carrier);
        // Sliding spine pivots counteract the rib cage. Flex hoses have
        // their own limited travel to keep both ends near the clamps.
        if(bones.Thoracic){
            pose(bones.Thoracic,.019*push-.018*breath+.017*recoil,.025*cycle,-.042*side);
            pose(bones.Sacral,.04*lag-.041*recoil,.053*cycle,-.06*side-.041*steer);
        }
        for(const m of mounts){
            const {s,thigh,shin,boot,ankle,flex,lift}=m;
            pole.set((.18+(s>0?.28:.10)*kneel)*s+sin(rot),.12*kneel,-cos(rot));
            solve(thigh,shin,ankle,pole,.423,.426,-.97*rot);
            orient(boot,tmpQ.setFromEuler(tmpE.set(-flex,m.footYaw,.019*s*lift*walk-.32*slump,'YXZ')));
            if(m.hose)pose(m.hose,.064*lag-.028*sink,.025*carrier,-.064*carrier+.043*cycle*s);
            let vx=.49*push+.15*abs(steer)+.35*cycle*s-.26*sink;
            let vz=-.37*steer+.25*side+.16*rot;
            for(let i=0;i<m.pull.length;i++){
                const link=m.pull[i];
                if(!link.b)continue;
                vx=spring(link.x,vx,18-i*2,.52,dt);
                vz=spring(link.z,vz,19-i*2,.59,dt);
                pose(link.b,clamp(-.11-.41*vx,-.57,.066),vz*.19,vz*.48);
            }
        }


        // The guide and two grips move as a single object. Wrist tracking
        // follows the solved tool in both forward and low-ready poses.
        const rack=smooth((reload-.08)/.23)*(1-smooth((reload-.67)/.23));
        const seat=smooth((reload-.42)/.15)*(1-smooth((reload-.56)/.19));
        const seal=smooth((heal-.23)/.22)*(1-smooth((heal-.52)/.25))*(1-aim);
        const guideX=-.139-.096*rack+.064*seat-.078*repair-.034*seal,
            guideY=-.111*rack-.091*seat+.097*repair+.024*seal,
            guideZ=-.163+.137*rack+.065*seat+.244*repair+.053*seal;
        const toolPitch=-.34+.34*aim-.27*sprint+pitch*(.37+.63*aim)+.087*kick+.066*recoil+.38*load-.04*seat-.53*slump-.086*hurt;
        const yaw=.51*(1-aim)+.058*cycle+.22*sprint+.56*load+.17*hurt-.077*carrier*(1-aim);
        toolQ.setFromEuler(tmpE.set(toolPitch,yaw,-.11*(1-aim)-.74*load-.12*seat-.051*side+.046*steer+.11*hurt-.85*slump,'YXZ'));
        const lean=frame.get(chest).p;
        toolPos.set(.226+.036*(1-aim)+.014*side+.04*load,lean.y+.023+.209*aim+.005*breath+.014*cycle+.017*lag+.04*load-.06*hurt-.025*sprint+.02*slump,
            lean.z-.336-.108*aim-.014*sprint+.054*kick+.031*recoil+.029*cycle+.032*load-.142*slump);
        toolPos.y+=sin(pitch)*(.097+.262*aim);
        toolPos.z+=(1-cos(pitch))*(.098+.248*aim);
        lowHold=lerp(lowHold,clamp(p.close||0,0,1),1-Math.exp(-dt*13));
        toolPos.y-=.124*lowHold;
        toolPos.z+=.064*lowHold;
        // Constrain the two grips to the intersection of the arm reach
        // spheres before solving either elbow. This preserves both contacts
        // even when aim pitch, stride and recoil all peak at once.
        for(let pass=0;pass<2;pass++)for(const {s,arm} of mounts){
            if(s>0) wrist.set(0,0,0);
            else wrist.set(guideX,guideY,guideZ);
            wrist.applyQuaternion(toolQ).add(toolPos).sub(place(arm).p);
            const len=wrist.length();
            if(len>.611)toolPos.addScaledVector(wrist,.611/len-1);
        }
        tool.position.copy(toolPos).sub(hipF.p).applyQuaternion(tmpQ.copy(hipF.q).invert());
        orient(tool,toolQ);
        for(const {s,arm,fore,hand,yoke,thumb,fingers} of mounts){
            if(s>0) wrist.set(0,0,0);
            else wrist.set(guideX,guideY,guideZ);
            wrist.applyQuaternion(toolQ).add(toolPos);
            pole.set(s*(1.12+.26*aim),-.77+.3*sprint,.32+.13*cycle);
            solve(arm,fore,wrist,pole,.322,.297);
            targetQ.copy(toolQ);
            if(s<0)targetQ.multiply(tmpQ.setFromEuler(tmpE.set(-.32*rack-.24*seal,-.32*rack+.35*repair,.25*rack+.17*seal)));
            orient(hand,targetQ);
            if(yoke){
                // The shell rides the harness while the gimbal follows the humerus.
                yoke.quaternion.identity().slerp(arm.quaternion,.415);
                yoke.rotateX(.041*lag-.022*sink);yoke.rotateZ(s*(.039*sink-.013*breath));
                const open=s<0?rack*.89-.31*seat+slump*.4+.81*repair-.18*seal:slump*.49;
                for(let i=0;i<12;i++){
                    const curl=(open*(1-.08*Math.floor(i/3))-(i<3?.034*fire:0));
                    fingers[i].rotation.set(.017*(1-Math.floor(i/3))*open,
                        -s*curl*(i%3===0?.59:i%3===1?.95:.69),0);
                }
                thumb[0].rotation.set(.37*open,.36*s*open,0);
                thumb[1].rotation.set(.12*open,.35*s*open,0);
            }
        }
        for(let i=0;i<leds.length;i++){
            const m=leds[i],amount=clamp((hp*alive*8-i)*3,0,1);
            const danger=hp<.27;
            if(danger)m.emissive.setRGB(1,.047,.011);
            else m.emissive.setRGB(.011,.65,.87);
            m.emissiveIntensity=amount*(danger?2.41+1.37*sin(t*8):2.43+.14*sin(t*3.2-i*.22)+heal*1.62);
        }
        charge.value.set(clamp(p.ammo??10,0,10),reload);
        wet.value=clamp(p.spatter||0,0,1);
        if(lens)lens.emissiveIntensity=(p.flash??1)*(3.15+.05*sin(t*44))*alive;
        for(const m of cold)m.emissiveIntensity=2.3*alive;
    }
    update({t:0,dt:1/60});
    return api;
}
