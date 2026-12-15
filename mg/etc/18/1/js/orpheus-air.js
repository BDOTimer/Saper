import * as T from 'three';

// Periodic volumetric flow. The same density field is seen from both sides of
// a jet and from the mirror camera. All lengths and velocities are metric.
function makeFlow(random) {
    const n=64, voxels=n*n*n, packed=new Uint8Array(voxels*4);
    const sum=new Float32Array(voxels), spline=new Float32Array(n);
    for(let channel=0;channel<3;channel++) {
        sum.fill(0);
        let a=1;
        for(let m=4;m<=n;m*=2) {
            const lut=Float32Array.from({length:m*m*m},()=>random()*2-1);
            const mask=m-1, m2=m*m, scale=m/n;
            for(let x=0;x<n;x++){const f=x*scale%1;spline[x]=f*f*(3-2*f)}
            for(let z=0,index=0;z<n;z++){
                const iz=z*scale|0,za=iz*m2,zb=((iz+1)&mask)*m2,fz=spline[z];
                for(let y=0;y<n;y++){
                    const iy=y*scale|0,ya=iy*m,yb=((iy+1)&mask)*m,fy=spline[y];
                    const A=za+ya,B=za+yb,C=zb+ya,D=zb+yb;
                    for(let x=0;x<n;x++,index++){
                        const j=x*scale|0,k=(j+1)&mask,fx=spline[x];
                        const v0=lut[A+j]+(lut[A+k]-lut[A+j])*fx;
                        const v1=lut[B+j]+(lut[B+k]-lut[B+j])*fx;
                        const v2=lut[C+j]+(lut[C+k]-lut[C+j])*fx;
                        const v3=lut[D+j]+(lut[D+k]-lut[D+j])*fx;
                        sum[index]+=((v0+(v1-v0)*fy)*(1-fz)+(v2+(v3-v2)*fy)*fz)*a;
                    }
                }
            }
            a*=channel===0?.68:.55;
        }
        for(let i=0;i<voxels;i++){
            packed[i*4+channel]=Math.min(255,Math.max(0,127.5+sum[i]*91));
            if(channel===0)packed[i*4+3]=Math.min(255,Math.max(0,128+(sum[i]-sum[(i&~4032)|((i+128)&4032)])*140));
        }
    }
    const tex=new T.Data3DTexture(packed,n,n,n);
    tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping;
    tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
    tex.generateMipmaps=true;tex.needsUpdate=true;
    return tex;
}

const shared=`
uniform float clock,screenH; uniform highp sampler3D field3D;
uniform vec4 torch,aim,wearer,impulse,discharge,draft;
uniform vec4 lights[6],flux[6];

float sq(float v){return v*v;}
float beam(vec3 w) {
    vec3 ray=w-torch.xyz;
    float d2=dot(ray,ray);
    float mu=dot(ray,aim.xyz)*inversesqrt(max(d2,.0001));
    float lobe=smoothstep(aim.w,1.,mu);
    return (lobe+.12*smoothstep(aim.w-.057,1.,mu))*torch.w/(.82+d2);
}
vec3 incident(vec3 p) {
    vec3 c=vec3(.015,.021,.022);
    for(int i=0;i<6;i++){
        vec3 to=lights[i].xyz-p;
        float d2=dot(to,to);
        float edge=max(0.,1.-d2*lights[i].w);
        float occlusion=mix(.21,1.,smoothstep(-.24,.7,to.y));
        c+=flux[i].rgb*(edge*edge*occlusion)/(.84+d2);
    }
    vec3 q=discharge.xyz-p;
    c+=vec3(.29,.52,.72)*discharge.w/(.17+dot(q,q));
    c+=vec3(.27,.58,.83)*(impulse.y*.39+impulse.z*.61)/(.37+dot(wearer.xyz-p,wearer.xyz-p));
    return c;
}
`;

export function createAir(scene) {
    let seed=0xe67ab3;
    const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const interval=(lo,hi)=>lo+(hi-lo)*rnd();
    const flow=makeFlow(rnd);
    const time={value:0},height={value:900};
    const pack=()=>new T.Vector4(0,0,0,0);
    const lights=Array.from({length:6},pack), flux=Array.from({length:6},pack);
    const torch=pack(),aim=pack(),wearer=pack(),impulse=pack(),discharge=pack(),draft=pack();
    const uniforms={clock:time,screenH:height,torch:{value:torch},aim:{value:aim},
        wearer:{value:wearer},draft:{value:draft},impulse:{value:impulse},discharge:{value:discharge},lights:{value:lights},flux:{value:flux}};
    const air=new T.Group();
    air.name='Orpheus / suspended matter';
    scene.add(air);
    function quads(count) {
        const g=new T.InstancedBufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
        g.setIndex([0,1,2,0,2,3]); g.instanceCount=count;
        return g;
    }
    function layer(name,geo,vs,fs,additional={},points=false,blend=T.AdditiveBlending,order=6) {
        const mat=new T.ShaderMaterial({
          uniforms:{...uniforms,...additional},vertexShader:shared+vs,fragmentShader:shared+fs,
          transparent:true,depthWrite:false,depthTest:true,blending:blend,toneMapped:false
        });
        const mesh=points?new T.Points(geo,mat):new T.Mesh(geo,mat);
        mesh.name=name;mesh.frustumCulled=false;mesh.renderOrder=order;
        mesh.onBeforeRender=r=>{height.value=r.getRenderTarget()?.height||r.domElement.height};
        air.add(mesh);
        return mesh;
    }
    const motes=[],specks=[],volumes=[],arcs=[],leaks=[],spans=[];
    function volume(kind,x,y,z,a,b,c,intensity,wind=1,slices=18) {
        volumes.push({kind,x,y,z,a,b,c,intensity,wind,slices,seed:rnd()*28});
    }
    function leak(x,y,z,flow=1) {
        leaks.push({x,y,z,flow,next:rnd()*.75,repeat:0});
        volume(2,x,y-.69,z,.61,.95,.58,1.09*flow,1,16);
        volume(3,x,.28,z,.4,.33,.38,.86*flow,1,11);
    }
    for(let i=0;i<7;i++) {
        const hall=(i&1)>0,z=-24*i,w=hall?6.8:2.29,h=hall?8:3.6,s=i%3===2?-1:1;
        spans.push(motes.length/3);
        for(let j=0;j<(hall?4190:1870);j++){
            motes.push(interval(-w,w),interval(.07,h),z-24*rnd());
            specks.push(rnd(),rnd(),rnd(),rnd());
        }
        const bay=i>>1;
        // Full-length duct discharge, cold runoff, suspended drips and
        // rolling eddies at the deck. Each source has a fixed ship-space site.
        const stream=(side,edge,y,d,length,width,rate,wind)=>{
            volume(0,side*(edge-length*.5),y,z-d,length*.5,width,width*.79,rate,-side*wind,24);
        };
        if(!hall){
            // Pipe outlets line up with the inner face of each variant's bay.
            stream(s,i===4?2.35:2.73,.49,7.34,3.12,.72,1.56,1.1);
            stream(-s,[3.09,2.56,2.58,2.51][bay],1.47+(i===2?.25:0),14.10,2.97,.75,1.28,1.51);
            stream(-s,i%4?2.84:2.92,.72,20.15,2.38,.53,1.08,1.34);
            volume(1,s*.42,.222,z-7.72,2.37,.31,2.2,.83,-s,13);
            volume(1,-s*.32,.29,z-16.82,2.36,.395,2.86,i===2?1.14:.68,s,14);
            leak(-s*.84,3.97,z-5.12,.73);
            leak(s*1.03,3.62,z-11.52,1.32);
            leak(-s*.84,3.64,z-17.77,1.07);
            // Conductor exposed under the drooping service line.
            arcs.push({x:s*1.763,y:[2.895,2.818,3.076,2.925][bay],z:z-10.05,next:i===0?1.1:rnd()*3,repeat:0});
            arcs.push({x:-s*(i===2?2.41:2.51),y:2.57,z:z-19.14,next:interval(2.1,6.4),repeat:0});
        }else{
            stream(s,5.55,.49,6.05,4.18,1.13,1.27,1.23);
            stream(-s,5.63,1.03,14.71,4.31,1.34,1.19,1.56);
            stream(s,5.44,.49,19.93,3.35,1.,1.61,1.4);
            volume(1,s*2.3,.38,z-9.38,3.49,.46,3.87,.67,-s,15);
            volume(1,-s*2.42,.35,z-16.38,3.74,.49,3.2,.67,s,15);
            volume(1,0,.27,z-4,2.26,.32,1.67,.47,s,14);
            leak(s*2.7,4.77,z-3.43,.94);
            leak(-s*(i===5?4.68:2.64),5.14,z-11.6,1.18);
            leak(-s*2.7,i===3?4.2:4.77,z-20.08,1.4);
            // The damaged lamp bank in each hall hangs from one bent bracket.
            const bank=[1,2,0][bay],h=bank===1?5.28:4.91;
            arcs.push({x:(i===3?-2.7:2.7)+.383,y:h-1.153,z:z-3.06-8.69*bank+1.488,
                next:interval(.18,4.3),repeat:0});
            arcs.push({x:-s*5.55,y:1.027,z:z-17.95,next:interval(2.2,5),repeat:0});
        }
    }
    spans.push(motes.length/3);
    const dust=new T.BufferGeometry();
    dust.setAttribute('position',new T.Float32BufferAttribute(motes,3));
    dust.setAttribute('grain',new T.Float32BufferAttribute(specks,4));
    layer('Fibres / suspended silicates',dust,`
        attribute vec4 grain;
        varying vec4 fleck;
        varying vec3 tint;
        void main(){
            float p=grain.w*67.+clock*(.27+.26*grain.y);
            vec3 q=position+.12*vec3(2.1*sin(p),cos(p*1.6),sin(p*1.37));
            vec3 curl=textureLod(field3D,position*.23+vec3(.016,-.021,.036)*clock,0.).grb-.5;
            q+=curl*.31;
            q+=vec3(.097*sin(q.z*1.6+.28*clock),.083*sin(p*.65),.27*cos(p*.73));
            vec3 back=q-wearer.xyz;
            float gap=length(back);
            float displaced=impulse.x*.075*exp(-gap*1.27);
            vec2 trail=q.xz-draft.xy;
            float spin=dot(trail,trail);
            q.xz+=(draft.zw*.058+vec2(trail.y,-trail.x)*displaced)*exp(-1.4*spin-abs(back.y));
            float front=gap-4.82*(1.-impulse.y);
            displaced+=impulse.y*.48*exp(-front*front*1.83);
            q+=back*displaced/max(gap,.01);
            vec3 eye=(modelViewMatrix*vec4(q,1.)).xyz;
            float d=-eye.z;
            if(d<.12||d>19.){gl_Position=vec4(2.);gl_PointSize=1.;fleck=vec4(0.);tint=vec3(0.);return;}
            float radius=.00049+.0028*grain.x*grain.x;
            float size=screenH*projectionMatrix[1][1]*radius/max(.2,d);
            float halo=1.-smoothstep(.16,1.73,d);
            float px=max(1.63,size+halo*(.004+.01*grain.z)*screenH);
            float flicker=.36+.64*pow(abs(cos(p*1.71+6.*grain.z)),8.);
            vec3 incidentLight=incident(q)*1.3+vec3(.43,.46,.49)*min(3.2,beam(q));
            float fade=smoothstep(.19,.56,d)*(1.-smoothstep(10.,18.,d));
            gl_Position=projectionMatrix*vec4(eye,1.);
            gl_PointSize=min(48.,px);
            fleck=vec4(fade*flicker*min(1.,(size+.61)/px),halo,grain.z,p);
            tint=mix(vec3(.85,.91,.93),vec3(1.,.89,.71),grain.z*grain.z)*min(incidentLight,vec3(1.06));
        }`,`
        varying vec4 fleck;
        varying vec3 tint;
        void main(){
            vec2 p=gl_PointCoord*2.-1.;
            vec2 r=vec2(cos(fleck.w),sin(fleck.w));
            float d=dot(p,p);
            float core=exp(-d*3.21)*(.5+.51*exp(-11.*sq(dot(p,r))));
            float co=1.-smoothstep(.67,1.,d);
            float a=mix(core,co*(.105+.107*d),fleck.y);
            gl_FragColor=vec4(tint,a*fleck.x);
        }`,{field3D:{value:flow}},true);

    // A stack of hardware depth-tested sections through a true 3D advecting
    // density field. Choose the dominant eye-space axis of each anisotropic
    // domain and integrate Beer-Lambert attenuation from back to front.
    const count=volumes.reduce((sum,v)=>sum+v.slices,0);
    const planes=quads(count);
    const bounds=[],sizes=[],slices=[];
    for(const v of volumes) for(let j=0;j<v.slices;j++) {
        bounds.push(v.x,v.y,v.z,v.kind);
        sizes.push(v.a,v.b,v.c,v.intensity);
        slices.push((j+.5)/v.slices*2-1,2/v.slices,v.seed,v.wind);
    }
    const instance=(geo,id,values)=>geo.setAttribute(id,new T.InstancedBufferAttribute(new Float32Array(values),4));
    instance(planes,'domain',bounds);instance(planes,'extent',sizes);instance(planes,'sampleLayer',slices);
    const fog=layer('Steam / volumetric density integration',planes,`
        attribute vec4 domain,extent,sampleLayer;
        varying vec3 uvw,shipP;
        varying vec4 info,medium;
        varying vec3 wallLight;
        void main(){
            vec3 v=cameraPosition-domain.xyz;
            if(abs(v.z)>27.||abs(v.x)>12.){gl_Position=vec4(2.);return;}
            vec3 l=v/extent.xyz;
            vec3 a=abs(l);
            vec3 axis;
            // The dominant normalized distance minimizes projected area.
            if(a.x>max(a.y,a.z))axis=vec3(sign(l.x),0.,0.);
            else if(a.z>a.y)axis=vec3(0.,0.,sign(l.z));
            else axis=vec3(0.,sign(l.y),0.);
            uvw=sampleLayer.x*axis+position.x*abs(axis.zxy)+position.y*abs(axis.yzx);
            vec3 p=domain.xyz+uvw*extent.xyz;
            shipP=p;
            vec3 halfStep=sampleLayer.y*extent.xyz*axis;
            info=vec4(domain.w,sampleLayer.z,sampleLayer.w,extent.w);
            medium=vec4(axis,length(halfStep));
            wallLight=incident(mix(p,domain.xyz,.31));
            gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,`
        varying vec3 uvw,shipP;
        varying vec4 info,medium;
        varying vec3 wallLight;
        void main(){
            vec3 eye=cameraPosition-shipP;
            float dist=length(eye);
            if(dist>24.||dist<.34||shipP.y<.006)discard;
            vec3 ray=eye/max(dist,.0001);
            float mu=abs(dot(medium.xyz,ray));
            float stepSize=medium.w/max(mu,.23);
            vec3 uv=uvw;
            float t=clock,seed=info.y;
            float tide=sin(t*.69+seed*.89);
            vec3 drift=shipP-wearer.xyz;
            float pace=impulse.x;
            float range=length(drift.xz);
            float front=range-4.83*(1.-impulse.y);
            vec2 trail=shipP.xz-draft.xy;
            float wake=pace*exp(-range*1.63)+length(draft.zw)*.36*exp(-1.72*dot(trail,trail));
            float shock=exp(-front*front*3.)*impulse.y;
            vec3 noiseP=shipP*.387+vec3(seed*.571,seed*.059,seed*.31);
            float mask=1.;
            float ext=info.x;
            if(ext<.5) {
                float dir=sign(info.z), advance=.5+.5*uv.x*dir;
                float wobble=2.7*t+seed-advance*4.6;
                float puff=smoothstep(-.66,.41,sin(seed+t*.84-advance*.87)+.37*sin(1.37*t+seed));
                float taper=.151+advance*.945;
                vec2 offset=uv.yz;
                offset.x-=advance*(.16+.32*advance+.098*sin(wobble));
                offset.y-=advance*(.195*sin(wobble*.74)+.098*tide);
                offset+=wake*.048*vec2(.62,cos(t*3.));
                float radial=dot(offset,offset)/(taper*taper);
                mask=exp(-radial*2.64)*(1.-smoothstep(.4,1.,advance));
                mask*=mix(2.36,.65,advance)*(.229+.87*puff);
                noiseP.x-=info.z*t*.49;
                noiseP.y-=t*.105+.34*advance;
                noiseP.z+=t*.037;
            }else if(ext<1.5) {
                mask=exp(-1.82*dot(uv.xz,uv.xz)-sq(uv.y+.11)*2.31);
                mask*=.61+.25*tide;
                mask*=max(.08,1.-wake*.84-shock*.92);
                noiseP.x-=t*info.z*.082;
                noiseP.z+=t*.089;
                noiseP.y=noiseP.y*1.46+.06*t+shock*.31+wake*.11;
                noiseP.xz+=vec2(trail.y,-trail.x)*wake*.138;
            }else if(ext<2.5) {
                float offset=.5-.5*uv.y;
                uv.xz-=offset*vec2(.36*tide,.19*sin(t*.89+seed));
                mask=exp(-dot(uv.xz,uv.xz)*3.8);
                mask*=smoothstep(-1.,.59,uv.y)*.92;
                noiseP.y+=t*.231;
                noiseP.z-=t*.043;
            }else {
                mask=exp(-dot(uv.xz,uv.xz)*3.1-3.*sq(uv.y+.71));
                mask*=.83+.14*tide;
                noiseP.x+=t*.031;
                noiseP.z-=t*.091;
                noiseP.y-=t*.186;
            }
            float edge=1.-smoothstep(.67,1.,max(max(abs(uvw.y),abs(uvw.z)),ext<.5?uvw.x*sign(info.z):abs(uvw.x)));
            float fade=(1.-smoothstep(13.,23.,dist))*smoothstep(.4,1.29,dist);
            mask*=edge*fade*smoothstep(.006,.082,shipP.y);
            if(mask<.0014)discard;
            vec3 curl=texture(field3D,noiseP*.67+vec3(.017*t,-.031*t,.046*t)).gbr-.5;
            vec4 n=texture(field3D,noiseP+curl*.326);
            float thread=texture(field3D,noiseP*3.71+curl*.23+vec3(.027,.018,-.037)*t).b;
            float noise=.64*n.r+.25*n.b+.38*thread-.13;
            float density=smoothstep(.34,.82,noise)*info.w*mask;
            float attenuation=1.-exp(-density*stepSize*1.39);
            float forward=max(0.,dot(ray,normalize(aim.xyz+vec3(.0001))));
            float contribution=beam(shipP)*(.081+.143*sq(forward));
            vec3 color=mix(wallLight,incident(shipP),.24);
            color=color*mix(.83,1.16,n.a)+vec3(.86,.97,1.)*contribution;
            color=vec3(.026,.034,.035)+color/(1.2+color)*vec3(.86,.94,.95);
            if(ext>.5&&ext<1.5)color*=.72;
            gl_FragColor=vec4(color,attenuation);
        }`,{field3D:{value:flow}},false,T.NormalBlending,4);
    fog.material.side=T.DoubleSide;fog.material.forceSinglePass=true;

    // Energy release at insulation faults. The transient is a single light so
    // roughness, puddles and moving geometry all receive the same illumination.
    const fault=new T.PointLight(0x99dfff,0,3.7,2);
    fault.name='Electrical arc / reflected flash';air.add(fault);
    const CAP=1024,waves=80;
    const trails=quads(CAP),rings=quads(waves);
    function dynamic(geom,key,count) {
        const attr=new T.InstancedBufferAttribute(new Float32Array(count*4),4);
        attr.setUsage(T.DynamicDrawUsage);geom.setAttribute(key,attr);return attr;
    }
    const origins=dynamic(trails,'origin',CAP),velocities=dynamic(trails,'velocity',CAP);
    const colors=dynamic(trails,'energy',CAP),hits=dynamic(rings,'drop',waves);
    let cursor=0,wcursor=0;
    function emit(x,y,z,vx,vy,vz,lifetime,r,g,b,kind,born) {
        const i=cursor++%CAP;
        origins.setXYZW(i,x,y,z,born);
        velocities.setXYZW(i,vx,vy,vz,lifetime);
        colors.setXYZW(i,r,g,b,kind);
        colors.needsUpdate=origins.needsUpdate=velocities.needsUpdate=true;
    }
    layer('Arc debris and condensation',trails,`
        attribute vec4 origin,velocity,energy;
        varying vec4 plume;
        varying vec3 shape;
        void main(){
            float age=clock-origin.w,ttl=velocity.w;
            if(age<0.||age>=ttl){gl_Position=vec4(2.);return;}
            vec3 v=velocity.xyz;
            bool water=energy.w>1.5;
            float impact=(v.y+sqrt(max(.0,v.y*v.y+19.62*max(0.,origin.y-.016))))/9.81;
            vec3 q=origin.xyz+age*v;
            q.y-=4.905*age*age;
            v.y-=9.81*age;
            float life=1.-age/ttl;
            if(age>impact) {
                float t=age-impact;
                q.xz-=v.xz*t*.392;
                v.xz*=.608;
                float rebound=(9.81*impact-velocity.y)*(water?.11:.247);
                q.y=.019+t*(rebound-4.905*t);
                v.y=rebound-9.81*t;
                life*=.37;
            }
            vec3 eye=(modelViewMatrix*vec4(q,1.)).xyz;
            float d=-eye.z;
            if(d<.23||q.y<.002||d>27.){gl_Position=vec4(2.);return;}
            vec3 dv=mat3(modelViewMatrix)*v;
            vec2 pen=dv.xy+dv.z*eye.xy/d;
            float speed=length(pen);
            vec2 dir=speed>.0001?pen/speed:vec2(0.,1.);
            float radius=water?(energy.w>2.5?.0011:.0019):.0028;
            float wide=max(radius,d*.89/(screenH*projectionMatrix[1][1]));
            float trail=wide+min(.104,speed*(water?.0053:.0104));
            eye.xy+=pen*(-.004)+dir*(trail*position.x)+vec2(-dir.y,dir.x)*wide*position.y*2.24;
            gl_Position=projectionMatrix*vec4(eye,1.);
            vec3 c;
            if(water){
                vec3 scatter=incident(q)*2.4+beam(q)*vec3(.11,.16,.22);
                float caustic=pow(abs(sin(5.3*age+q.y*3.+origin.w)),6.);
                c=energy.rgb*min(vec3(2.3),scatter+vec3(.12))*(.53+caustic*1.83);
            }else{
                c=mix(energy.rgb*vec3(1.,.21+.86*life,.13+.91*life*life),vec3(1.),.3*life*life*life);
                c*=mix(1.13,7.,life);
            }
            plume=vec4(c,min(1.,radius/wide)*smoothstep(0.,.18,life)*(1.-smoothstep(12.,26.,d)));
            shape=vec3(position.xy,water?1.:0.);
        }`,`
        varying vec4 plume;
        varying vec3 shape;
        void main(){
            float cut=1.-smoothstep(.65,1.,abs(shape.x));
            float a=exp(-sq(shape.y)*5.)*cut*mix(.09,.94,.5+.5*shape.x);
            a+=exp(-24.*sq(shape.x-.57)-7.*sq(shape.y))*.57;
            gl_FragColor=vec4(plume.rgb,a*plume.a);
        }`);
    layer('Condensate / capillary waves',rings,`
        attribute vec4 drop;
        varying vec4 ring;
        varying vec3 reflected,look;
        void main(){
            if(drop.w<.001){gl_Position=vec4(2.);return;}
            float t=(clock-drop.z)/drop.w;
            if(t<0.||t>=1.){gl_Position=vec4(2.);return;}
            vec3 q=vec3(drop.x,.009,drop.y);
            q.xz+=position.xy*vec2(.219,-.219);
            vec4 v=modelViewMatrix*vec4(q,1.);
            gl_Position=projectionMatrix*v;
            ring=vec4(position.xy,t,1.-smoothstep(5.,13.,-v.z));
            reflected=incident(q)*2.1+vec3(.15,.19,.23)*min(2.4,beam(q));
            look=normalize(cameraPosition-q)*vec3(1.,1.,-1.);
        }`,`
        varying vec4 ring;
        varying vec3 reflected,look;
        void main(){
            float r=length(ring.xy),t=ring.z;
            float width=max(.012,fwidth(r)*.5);
            float delta=r-.914*pow(t,.67);
            float front=1.-smoothstep(.0,width*1.72,abs(delta));
            float echo=1.-smoothstep(.0,width*1.53,abs(delta+.132));
            float shape=(front+.51*echo)*sq(1.-t)*(1.-smoothstep(.87,1.,r));
            float spec=.19+.96*sq(dot(look.xz,ring.xy/max(.01,r)));
            gl_FragColor=vec4(min(vec3(1.8),reflected+vec3(.12,.145,.154)),spec*shape*ring.w*min(1.,.056/width));
        }`);
    // Jagged arc core and coronal glare are timelocked to the incandescent
    // fragments. Near-instantaneous pulses use one shared procedural ribbon.
    const leads=quads(36),endsA=dynamic(leads,'a',36),endsB=dynamic(leads,'b',36);
    const cable=layer('Fault / ionized channel',leads,`
        attribute vec4 a,b;
        varying vec3 f;
        void main(){
            vec3 p=(modelViewMatrix*vec4(a.xyz,1.)).xyz;
            vec3 q=(modelViewMatrix*vec4(b.xyz,1.)).xyz;
            vec2 v=normalize(q.xy-p.xy+vec2(.000001)); 
            vec3 x=mix(p,q,position.x*.5+.5);
            x.xy+=vec2(-v.y,v.x)*position.y*a.w;
            gl_Position=projectionMatrix*vec4(x,1.);
            f=vec3(position.y,b.w,discharge.w);
        }`,`
        varying vec3 f;
        void main(){
            float u=f.x*f.x;
            gl_FragColor=vec4(vec3(.32,.77,1.25)*(9.*exp(-u*42.)+.27*exp(-u*3.)),f.y*min(1.,f.z));
        }`);
    const glare=layer('Fault / air bloom',quads(1),`
        varying vec2 uvw;
        void main(){
            vec4 q=modelViewMatrix*vec4(discharge.xyz,1.);
            q.xy+=position.xy*vec2(.47,.22);
            gl_Position=projectionMatrix*q;
            uvw=position.xy;
        }`,`
        varying vec2 uvw;
        void main(){
            float u=dot(uvw*vec2(2.1,1.),uvw*vec2(2.1,1.));
            float shape=2.6*exp(-u*237.)+.143*exp(-u*8.)+.036*exp(-u*2.)+.133*exp(-uvw.y*uvw.y*700.-uvw.x*uvw.x*5.);
            gl_FragColor=vec4(vec3(.48,.81,1.3)*shape,min(2.,discharge.w));
        }`);
    cable.visible=glare.visible=false;
    function strike(origin,t) {
        let n=0;
        const sign=Math.sign(origin.x);
        function jag(x,y,z,dx,dy,dz,width,count,power) {
            const x0=x,y0=y,z0=z;
            let rx=x,ry=y,rz=z;
            for(let i=1;i<=count;i++){
                const u=i/count;
                const spread=.0124*Math.sin(Math.PI*u)*power;
                x=x0+dx*u+interval(-spread,spread);
                y=y0+dy*u+interval(-spread,spread)-.021*power*Math.sin(Math.PI*u);
                z=z0+dz*u+interval(-spread,spread);
                endsA.setXYZW(n,rx,ry,rz,width); endsB.setXYZW(n,x,y,z,power);
                n++;rx=x;ry=y;rz=z;
            }
        }
        jag(origin.x,origin.y,origin.z,sign*.123,.154,.09,.0138,18,1.12);
        jag(origin.x+.06*sign,origin.y+.061,origin.z+.035,-sign*.13,.08,.02,.007,11,.61);
        jag(origin.x,origin.y,origin.z,-sign*.051,.066,-.067,.006,7,.46);
        endsA.needsUpdate=endsB.needsUpdate=true;
        discharge.set(origin.x,origin.y,origin.z,interval(5.7,9.4));
        const amount=12+Math.floor(rnd()*17);
        for(let j=0;j<amount;j++){
            const cool=rnd()<.09,temp=rnd();
            const x=-sign*interval(.17,2.38),y=interval(-2.4,.93),z=interval(-1.12,1.23);
            const delay=.047*rnd();
            emit(origin.x,origin.y,origin.z,x,y,z,interval(.32,1.23),cool?.54:1,cool?.85:.123+temp*.394,
                cool?1:.009+temp*.086,1,t+delay);
        }
    }
    const color=new T.Color();
    function burst(pos,col,count=20,force=4) {
        color.set(col);
        for(let j=0;j<Math.min(count,180);j++){
            const a=rnd()*Math.PI*2,y=interval(-.68,1);
            const speed=force*interval(.31,1.06),side=Math.sqrt(1-y*y)*speed;
            const hot=interval(.38,1.32);
            emit(pos.x,pos.y,pos.z,Math.cos(a)*side,y*speed,Math.sin(a)*side,
                interval(.15,.64),color.r*hot,color.g*hot,color.b*hot,0,time.value+rnd()*.019);
        }
    }
    let lastZone=-1;
    const dir=new T.Vector3();
    function update(t,dt,camera,zone,flash=1,params=null) {
        const reset=t<time.value;
        if(reset){
            colors.array.fill(0);velocities.array.fill(0);hits.array.fill(0);
            colors.needsUpdate=velocities.needsUpdate=hits.needsUpdate=true;
            for(const s of [...arcs,...leaks]){s.next=t+rnd()*3;s.repeat=0;s.contact=0}
            discharge.w=0;
        }
        time.value=t;
        const beam=params?.lamp,player=params?.player;
        if(beam){
            dir.subVectors(beam.target.position,beam.position).normalize();
            torch.set(beam.position.x,beam.position.y,beam.position.z,Math.min(40,beam.intensity));
            aim.set(dir.x,dir.y,dir.z,Math.cos(beam.angle));
        }else{
            camera.getWorldDirection(dir);
            torch.set(camera.position.x,camera.position.y,camera.position.z,flash*19);
            aim.set(dir.x,dir.y,dir.z,.84);
        }
        if(player){
            // A short, damped wake trails actual movement, including side steps.
            const dx=player.x-wearer.x,dz=player.z-wearer.z;
            if(reset||zone!==lastZone||dx*dx+dz*dz>1){
                draft.set(player.x,player.z,0,0);
            }else if(dt>0){
                const k=1-Math.exp(-3.27*dt);
                draft.x+=(player.x-draft.x)*k;
                draft.y+=(player.z-draft.y)*k;
                draft.z+=(Math.min(6,Math.max(-6,dx/dt))-draft.z)*k;
                draft.w+=(Math.min(6,Math.max(-6,dz/dt))-draft.w)*k;
            }
            wearer.set(player.x,.94,player.z,0);
            impulse.set(player.speed||0,player.pulse||0,player.fire||0,0);
        }
        for(let j=0;j<6;j++){
            const l=params?.lights?.[j];
            if(!l){flux[j].set(0,0,0,0);continue}
            lights[j].set(l.position.x,l.position.y,l.position.z,1/(l.distance*l.distance+.01));
            let load=l.intensity;
            if(beam?.userData?.pools)for(const pool of beam.userData.pools){
                if(pool.position.distanceToSquared(l.position)<.001)load+=.56*pool.intensity;
            }
            const e=Math.min(67,load)*.071;
            flux[j].set(l.color.r*e,l.color.g*e,l.color.b*e,1);
        }
        if(zone!==lastZone) {
            const start=spans[Math.max(0,zone-1)],end=spans[Math.min(7,zone+2)];
            dust.setDrawRange(start,end-start);lastZone=zone;
        }
        const z=camera.position.z;
        discharge.w*=Math.exp(-dt*36);
        for(const a of arcs) {
            if(t<a.next)continue;
            if(!a.repeat)a.repeat=2+Math.floor(rnd()*3);
            if(Math.abs(z-a.z)<19&&Math.floor(-a.z/24)===zone){
                strike(a,t);params?.onArc?.(a.x,a.y,a.z);
            }
            a.next=t+(--a.repeat>0?interval(.075,.181):interval(4.7,9.8));
        }
        glare.visible=discharge.w>.033;cable.visible=discharge.w>.32;
        fault.position.set(discharge.x-Math.sign(discharge.x)*.16,discharge.y-.083,discharge.z);
        fault.intensity=glare.visible?discharge.w*.77:0;
        for(const l of leaks) {
            if(l.contact&&t>=l.contact){
                if(Math.floor(-l.z/24)===zone&&Math.abs(l.z-z)<15)params?.onDrip?.(l.hx,.02,l.hz);
                l.contact=0;
            }
            if(t<l.next)continue;
            const first=!l.repeat;
            if(first)l.repeat=2+Math.floor(7*rnd());
            if(Math.abs(z-l.z)<17){
                const x=l.x+interval(-.017,.017),zz=l.z+interval(-.021,.021);
                const down=interval(.27,.94),fall=(Math.sqrt(down*down+19.62*(l.y-.015))-down)/9.81;
                const vx=interval(-.068,.068),vz=interval(-.049,.049),hx=x+vx*fall,hz=zz+vz*fall;
                if(first&&!l.contact){l.contact=t+fall;l.hx=hx;l.hz=hz}
                emit(x,l.y,zz,vx,-down,vz,fall,.62,.82,.89,2,t);
                hits.setXYZW(wcursor++%waves,hx,hz,t+fall,interval(.43,.76));hits.needsUpdate=true;
                for(let k=0;k<5;k++)emit(hx,.018,hz,interval(-.52,.52),interval(.47,1.14),interval(-.52,.52),interval(.13,.26),.63,.82,.95,3,t+fall);
            }
            l.next=t+(--l.repeat>0?interval(.032,.106):interval(.18,.94))/l.flow;
        }
    }
    return {update,burst};
}

