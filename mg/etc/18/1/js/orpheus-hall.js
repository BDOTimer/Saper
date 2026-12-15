import * as T from 'three';

// Metric fabrication for the three transverse plant galleries. Build subassemblies
// in local work planes, then retain just one indexed buffer per material and joint.
const P = Math.PI, Q = P/2, TAU=P*2, sign=[-1,1], {sin,cos,hypot}=Math;
const v=(...p)=>new T.Vector3(...p);
class Mill {
  constructor() {
    this.buffers = new Map();
    this.plane = new T.Matrix4(); this.s=0;this.t=0;this.uvX=.5;this.uvY=0;
  }
  batch(mat) {
    let b=this.buffers.get(mat);
    if(!b) this.buffers.set(mat,b={a:[],i:[]});
    return b;
  }
  vertex(b,x,y,z,nx,ny,nz,u,t) {
    const m=this.plane.elements;
    b.a.push(m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14],
             m[0]*nx+m[4]*ny+m[8]*nz,m[1]*nx+m[5]*ny+m[9]*nz,m[2]*nx+m[6]*ny+m[10]*nz,u*this.uvX-t*this.uvY+this.s,u*this.uvY+t*this.uvX+this.t);
  }
  flush(dst,name) {
    for(const [mat,b] of this.buffers) {
      if(!mat) throw new Error("Unassigned plant material: "+name);
      const g=new T.BufferGeometry(), a=new T.InterleavedBuffer(Float32Array.from(b.a),8);
      g.setAttribute("position", new T.InterleavedBufferAttribute(a,3,0));
      g.setAttribute("normal",new T.InterleavedBufferAttribute(a,3,3));
      g.setAttribute("uv",new T.InterleavedBufferAttribute(a,2,6));
      g.setIndex(b.i);
      g.computeBoundingSphere();
      const mesh=new T.Mesh(g,mat);
      mesh.name=name;
      mesh.receiveShadow=!!mat.isMeshStandardMaterial;
      mesh.castShadow=mesh.receiveShadow;
      dst.add(mesh);
    }
    this.buffers.clear();
  }
}
export function buildHall(ctx,zNear,variant=0) {
  const {m,scene,animate}=ctx, root=new T.Group();
  root.position.z=zNear;
  root.name=['Intake / axial compressors','Metabolic furnace','Suspended containment'][variant];
  scene.add(root);
  let mill=new Mill(), seed=124599+variant, parent=root;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const light=(x,y,z,c,I,r,kind='side')=>ctx.light(x,y,z+zNear,c,I,r,kind);
  const accent=[m.cyan,m.amber,m.cyan][variant], glow=[0xa3eaff,0xff6328,0x54d6ff][variant];
  const enamel=[m.paint,m.rust,m.white][variant];
  function at(x,y,z,rx,ry,rz,fn) {
    const old=mill.plane;
    mill.plane=old.clone().multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz,'YXZ')).setPosition(x,y,z));
    fn();
    mill.plane=old;
  }
  function joint(name,x,y,z,rx,ry,rz,fn) {
    const prev=mill,old=parent,j=new T.Group();
    j.name=name;
    const mat=prev.plane.clone().multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz,'YXZ')).setPosition(x,y,z));
    mat.decompose(j.position,j.quaternion,j.scale);
    parent.add(j);parent=j;mill=new Mill();
    fn(j);mill.flush(j,name);
    parent=old;mill=prev;
    return j;
  }
  function face(b,pts) {
    const [a,c,d]=pts, ux=c[0]-a[0],uy=c[1]-a[1],uz=c[2]-a[2], vx=d[0]-a[0],vy=d[1]-a[1],vz=d[2]-a[2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,l=hypot(nx,ny,nz);
    if(l<1e-10)return;
    const start=b.a.length/8, ax=Math.abs(nx), ay=Math.abs(ny), az=Math.abs(nz);
    for(const [x,y,z] of pts)
      mill.vertex(b,x,y,z,nx/l,ny/l,nz/l,ax>ay&&ax>az?z:x,ay>ax&&ay>az?-z:y);
    for(let i=1;i<pts.length-1;i++)b.i.push(start,start+i,start+i+1);
  }
  function bridge(b,lo,hi) {
    for(let i=0;i<lo.length;i++){
      const j=(i+1)%lo.length;
      face(b,[lo[i],lo[j],hi[j],hi[i]]);
    }
  }
  // Convex plate with cut corners and rolled leading and trailing lips.
  function plate(mat,x,y,z,w,h,d,c=0,e=0) {
    const b=mill.batch(mat);
    e=Math.min(w*.3,h*.3,d*.45,e);
    const rect=(dz,inset)=>{
      const a=w*.5-inset,f=h*.5-inset,hc=Math.min(c,a*.98,f*.98);
      const pairs=c? [[-a+hc,-f],[a-hc,-f],[a,-f+hc],[a,f-hc],[a-hc,f],[-a+hc,f],[-a,f-hc],[-a,-f+hc]]
                    : [[-a,-f],[a,-f],[a,f],[-a,f]];
      return pairs.map(([u,t])=>[u+x,t+y,z+dz]);
    };
    const high=rect(d*.5-e,0),low=rect(-d*.5+e,0);
    bridge(b,low,high);
    if(e){
      const top=rect(d*.5,e),bottom=rect(-d*.5,e);
      bridge(b,high,top);bridge(b,bottom,low);
      face(b,top);face(b,bottom.reverse());
    } else {
      face(b,high);face(b,low.reverse());
    }
  }
  function along(a,b,fn) {
    const d=v(...b).sub(v(...a)), len=d.length();
    at((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5, -Math.asin(d.y/len),Math.atan2(d.x,d.z),0,()=>fn(len));
  }
  function beam(mat,a,b,w,h=w,e=0){along(a,b,d=>plate(mat,0,0,0,w,h,d,e,e*.5))}
  // Lathed bushing, annulus, sector cover, or axle. UVs unwrap at the back.
  function ring(mat,x,y,z,ri,ro,d,n=16,start=0,span=TAU) {
    const b=mill.batch(mat),z0=z-d*.5,z1=z+d*.5;
    for(let f=0;f<(ri>0?4:3);f++){
      const off=b.a.length/8;
      for(let j=0;j<=n;j++){
        const a=start+j*span/n,c=cos(a),s=sin(a),r=f===3?ri:ro,t=j*r*span/n;
        if(f===0 || f===3){
          const k=f===0?1:-1;
          mill.vertex(b,x+c*r,y+s*r,f===0?z0:z1,c*k,s*k,0,t,0);
          mill.vertex(b,x+c*r,y+s*r,f===0?z1:z0,c*k,s*k,0,t,d);
        } else {
          const k=f===1?1:-1;
          for(let p=0;p<2;p++){
            const u=(p===0)===(f===1)?ro:ri;
            mill.vertex(b,x+c*u,y+s*u,f===1?z1:z0,0,0,k,x+c*u,y+s*u);
          }
        }
        if(j>0){
          const i=off+j*2-2;
          if(ri || f!==2)b.i.push(i,i+2,i+1);
          if(ri || f!==1)b.i.push(i+1,i+2,i+3);
        }
      }
    }
    if(span<TAU-1e-6)for(const j of [0,1]){
      const a=start+span*j,c=cos(a),s=sin(a),pts=[[x+ri*c,y+ri*s,z0],[x+ro*c,y+ro*s,z0],[x+ro*c,y+ro*s,z1],[x+ri*c,y+ri*s,z1]];
      face(b,j?pts.reverse():pts);
    }
  }
  function pipe(mat,a,b,r,n=10){along(a,b,d=>ring(mat,0,0,0,0,r,d,n))}
  // Hose, tendon or conduit. Parallel transport avoids twists at the apex.
  function hose(mat,pts,r,nseg=12,sides=6) {
    const curve=new T.CatmullRomCurve3(pts.map(p=>v(...p))), nodes=curve.getPoints(nseg), b=mill.batch(mat),start=b.a.length/8;
    let normal,arc=0;
    for(let i=0;i<=nseg;i++) {
      const p=nodes[i],dir=nodes[Math.min(i+1,nseg)].clone().sub(nodes[Math.max(0,i-1)]).normalize();
      if(!normal)normal=Math.abs(dir.y)<.97?v(0,1,0):v(1,0,0);
      const binormal=dir.clone().cross(normal).normalize();
      normal=binormal.clone().cross(dir).normalize();
      const R=typeof r==='function'?r(i/nseg):r;
      if(i)arc+=p.distanceTo(nodes[i-1]);
      for(let j=0;j<=sides;j++){
        const a=TAU*j/sides,N=normal.clone().multiplyScalar(cos(a)).addScaledVector(binormal,sin(a));
        mill.vertex(b,p.x+R*N.x,p.y+R*N.y,p.z+R*N.z,N.x,N.y,N.z,a*R,arc);
        if(i&&j) {
          const k=start+i*(sides+1)+j;
          b.i.push(k-sides-2,k-sides-1,k-1,k-1,k-sides-1,k);
        }
      }
    }
  }
  const dark=m.dark,silver=m.lightMetal,steel=m.steel;
  function bolts(x,y,z,r,n,size,mat=silver){
    for(let i=0;i<n;i++){
      const a=(i+.5)*TAU/n;
      ring(mat,x+cos(a)*r,y+sin(a)*r,z,0,size,size*.68,6);
    }
  }
  function fixture(x,y,z,w,h,mat) {
    plate(m.black,x,y,z,w+.19,h+.12,.14,.04,.02);
    plate(silver,x,y,z+.072,w+.04,h+.045,.04,.02);
    plate(mat,x,y,z+.098,w,h,.036,.016);
    for(const s of sign)plate(steel,x+s*w*.39,y,z+.121,.023,h+.06,.043);
  }
  // The maintenance marks are punched through a single scuffed stencil.
  // All locations are in their fabrication plane, including the warning apron.
  let patina=914503+variant*5161;
  const pat=()=>((patina=Math.imul(1664525,patina)+1013904223>>>0)/4294967296);
  function marks(){
    if(typeof document==='undefined')return;
    const c=document.createElement('canvas');c.width=1024;c.height=1024;
    const g=c.getContext('2d');
    function print(row,text,x,y,w,h,colour){
      g.fillStyle=colour;g.font='900 '+h+'px Arial, sans-serif';
      g.fillText(text,x,row*256+y,w);
    }
    const bone='#c5c1ae',oxide='#d0944b';
    const labels=['AXIAL COMPRESSOR','CAUTION   /   940 K','SUPPLY COUPLER'];
    print(0,'D0'+(variant*2+2),12,209,329,212,bone);
    print(0,labels[variant],361,141,639,92,oxide);
    print(0,'ORPHEUS   /   MACHINERY DIVISION',367,206,629,43,bone);
    print(1,'STAND CLEAR',41,181,947,143,bone);
    print(2,'01',91,224,306,278,bone);
    print(2,'02',607,224,306,278,bone);
    print(3,'HOIST',8,177,562,149,oxide);
    print(3,'RL   8.0 t',604,131,361,91,bone);
    print(3,'INSPECTION   2391 - 07',608,184,356,34,bone);
    g.fillStyle=oxide;
    for(let i=0;i<16;i++){
      g.fillRect(i*63+12,286,48,14);g.fillRect(i*63+12,468,48,14);
      g.fillRect(i*63+12,979,48,14);
    }
    g.globalCompositeOperation='destination-out';
    for(let i=0;i<15400;i++){
      g.globalAlpha=.19+.79*pat();
      g.fillRect(1024*pat(),1024*pat(),1+18*pat()**3,.6+4.17*pat());
    }
    for(let i=0;i<178;i++){
      const x=1024*pat(),y=1024*pat();
      for(let j=0;j<118;j++){
        // Boots wear the painted apron more heavily than the raised plates.
        const apron=y>251&&y<767;
        g.globalAlpha=(apron?1:.64)*(.34+.65*pat());
        g.fillRect(x+(pat()-.5)*pat()*103,y+(pat()-.5)*pat()*68,
          (apron?4:2)+8*pat(),.7+(apron?6:3)*pat());
      }
    }
    const map=new T.CanvasTexture(c);map.anisotropy=8;map.colorSpace=T.SRGBColorSpace;
    return new T.MeshStandardMaterial({name:'Orpheus / service lettering',map,alphaTest:.46,roughness:.84,metalness:.15});
  }
  const stencil=marks();
  function signplate(row,x,y,z,w,h,offset=0){
    if(!stencil)return;
    const b=mill.batch(stencil),k=b.a.length/8;
    for(const [s,t] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      const u=(.5+s*.491)*(row===2?.5:1)+offset*.5;
      mill.vertex(b,x+s*.5*w,y+t*.5*h,z,0,0,1,u*2,2-(row+.5-.491*t)*.5);
    }
    b.i.push(k,k+1,k+2,k,k+2,k+3);
  }
  function deck() {
    function drainSheet(mat,x,y,z,w,h,d,c,e) {
      // Keep the albedo, water mask and normal alignment at the drain edges.
      const a=random()*TAU,r=.29+random()*.173;
      mill.s=a/TAU;mill.t=r*5.34;mill.uvX=r*cos(a);mill.uvY=r*sin(a);
      plate(mat,x,y,z,w,h,d,c,e);
      mill.s=0;mill.t=0;mill.uvX=.5;mill.uvY=0;
    }
    at(0,0,0,-Q,0,0,()=>{
      // The trench drains and the outboard grilles actually open into the pit.
      for(const s of sign) {
        const transfer=s===1?17.1:7.1;
        signplate(2,s*2.51,transfer,.001,.88,.522,s===1?1:0);
        signplate(1,s*2.51,transfer-.41,.001,1.065,.253);
        for(const r of sign)for(let k=0;k<5;k++)
          at(s*2.517+.582*r,transfer-.31+k*.135,.004,0,0,r*.43,()=>plate(m.yellow,0,0,0,.082,.036,.003));
        for(const x of [1.03,1.53,3.47,4.22,5.38]){
          plate(dark,s*x,12,-.24,.16,24,.46);
          plate(m.metal,s*x,12,-.027,.127,24,.054,.032,.012);
          plate(m.black,s*(x+.024),12,.001,.017,24,.004);
        }
        for(const x of [1.28,4.81]){
          const w=x>3?1.05:.39;
          for(let i=0;i<12;i++){
            const y=i*2+1;
            plate(m.grate,x*s,y,-.095,w,1.98,.045);
            for(let j=-9;j<=9;j++)plate(m.metal,s*x,y+j*.101,-.033,w,.027,.062);
            for(const t of [-.28,0,.28])plate(steel,s*x+t*w,y,-.029,.025,1.978,.054);
            for(const t of sign)plate(dark,x*s,y+t*.97,-.059,w,.06,.113);
            if(i%2===0 && x>3)plate(accent,x*s,y,-.059,.045,.82,.02);
          }
        }
        for(let i=0;i<12;i++){
          const y=i*2+1;
          drainSheet(i%4===2?steel:m.deck,s*2.5,y,-.098,1.75,1.986,.195,.21,.019);
          plate(dark,s*3.85,y,-.074,.593,1.984,.145,.077,.016);
          plate(i%3?enamel:m.metal,s*3.85,y,-.005,.54,1.86,.013,.061,.005);
          for(const q of sign)for(const h of sign) {
            plate(m.black,s*2.5+q*.66,y+h*.77,.002,.16,.115,.009,.036);
            ring(m.metal,s*2.5+q*.66,y+h*.77,.007,0,.043,.009,6);
          }
          for(const t of sign){
            plate(m.black,2.5*s,y+t*.934,.003,.83,.031,.009,.011);
            for(let j=0;j<4;j++)plate(steel,s*3.85,y+t*(.68+j*.06),.004,.29,.031,.015,.012);
          }
          plate(i%4===2?m.white:m.yellow,s*3.656,y,.004,.06,1.72,.007);
          if(i%3===1){
            plate(m.black,s*3.87,y,.006,.21,1.1,.024,.04);
            for(const h of sign)plate(i===10?accent:m.lamp,s*3.87,y+h*.245,.021,.07,.44,.009,.015);
          }
          if(i%3===2)for(let j=-2;j<=2;j++)at(s*3.884,y+j*.151,.006,0,0,-s*.42,()=>plate(m.yellow,0,0,0,.32,.061,.006));
        }
        plate(m.black,5.6*s,12,-.304,.35,24,.575);
        plate(m.metal,5.6*s,12,-.056,.31,24,.102,.04,.02);
      }
      for(let i=0;i<12;i++){
        const y=i*2+1;
        drainSheet(m.deck,0,y,-.101,1.92,1.989,.201,.16,.018);
        for(const t of sign) {
          plate(steel,.907*t,y,.003,.021,1.49,.007);
          for(const h of sign){
            plate(dark,.717*t,y+h*.928,.003,.16,.07,.009,.025);
            plate(m.metal,.717*t,y+h*.928,.009,.082,.033,.007);
          }
          if(i%4===1)at(t*.162,y,.003,0,0,-t*.47,()=>plate(m.white,0,0,0,.35,.075,.005));
        }
        if(i%4===1)plate(m.white,0,y-.2,.003,.034,.204,.005);
      }
    });
    for(const s of sign){
      at(s*5.65,0,-12,0,-s*Q,0,()=>{
        plate(m.metal,0,.083,0,24,.178,.146,.025,.012);
        const damaged=variant===0&&s>0||variant===1||variant===2&&s<0;
        const bay=s>0?3:2, origin=(bay-6)*1.983;
        for(const h of [.49,1.023]){
          const mat=h>.6?m.brass:m.metal,r=h>.6?.044:.029;
          const terminal=3.966,end=5.949;
          pipe(mat,[end,h,0],[12,h,0],r,10);
          for(const t of sign){
            const u=t===1?end:terminal;
            pipe(m.metal,[u,h,0],[u-.34*t,h,-.375],r,8);
          }
          if(damaged){
            const a=origin,b=origin+1.983;
            pipe(mat,[-12,h,0],[a,h,0],r,10);
            pipe(mat,[b,h,0],[terminal,h,0],r,10);
            hose(mat,[[a,h,0],[a+.218,h-.007,-.011],[a+.479,h-.09,-.13],[a+.808,h*.61,-.44]],r,8);
            hose(mat,[[b,h,0],[b-.234,h-.002,.006],[b-.493,h-.059,.035],[b-.925,h*.21,.127]],r,8);
            if(h>.6)hose(m.cable,[[a,h-.087,.016],[a+.2,.587,-.168],[a+.78,.135,-.262],[b-.42,.247,-.085],[b,h-.079,-.058]],.021,11);
          }else pipe(mat,[-12,h,0],[terminal,h,0],r,10);
        }
        for(let j=0;j<=12;j++) {
          const x=(j-6)*1.983;
          plate(dark,x,.49,-.009,.132,1.09,.117,.038,.013);
          plate(steel,x,.176,.01,.259,.35,.23,.05,.024);
          plate(m.yellow,x,.805,.063,.091,.164,.025);
          for(const h of [.49,1.023]){
            pipe(m.metal,[x-.105,h,0],[x+.105,h,0],.068,10);
            ring(dark,x,h,.063,0,.035,.018,6);
          }
          if(j%3===0){
            plate(enamel,x,.5,.033,.33,.782,.184,.051,.022);
            plate(m.black,x,.676,.134,.236,.245,.046,.032);
            for(let i=0;i<3;i++)plate(j===0||j===12?m.amber:accent,x,.611+i*.065,.16,.17,.032,.012);
          }
          if(j>=12||j===8||damaged&&j===bay)continue;
          if(j%3===1){
            const X=x+.99;
            plate(dark,X,.411,-.046,1.74,.58,.092,.095,.013);
            plate(enamel,X,.416,.011,1.64,.472,.033,.066,.009);
            plate(m.black,X,.415,.034,1.27,.197,.02,.03);
            for(let i=-6;i<=6;i++)plate(m.metal,X+i*.091,.415,.049,.029,.196,.026);
          } else {
            hose(m.cable,[[x,.35,-.049],[x+.4,.232,-.08],[x+1,.174,-.09],[x+1.98,.37,-.06]],.024,8,5);
          }
        }
      });
      // Supporting I-beams extend past the bridge into the transverse plant galleries.
      for(let i=0;i<5;i++){
        const z=-i*5.91-.18;
        plate(steel,7.6*s,-.572,z,15,.75,.195);
        for(const h of [-.93,-.24])plate(m.metal,7.6*s,h,z,15,.113,.71);
        beam(m.paint,[6*s,-.7,z],[14*s,-6.8,z],.73,.52,.09);
        beam(dark,[7*s,-1.48,z],[13*s,-1.48,z],.3,.32);
        for(const t of sign)pipe(m.pipe,[5.7*s,-.631,z+t*.46],[14*s,-.631,z+t*.46],.128,8);
      }
      for(let i=0;i<2;i++){
        const z=i?-23.94:-.06;
        for(const h of [.54,1.025])pipe(m.metal,[2.574*s,h,z],[5.68*s,h,z],.043);
        for(const x of [2.57,3.96,5.45])plate(steel,x*s,.514,z,.112,1.092,.128,.024);
      }
    }
  }
  function shell() {
    plate(m.black,0,20,-12,37,.62,25);
    plate(m.black,0,-20,-12,37,.62,25);
    for(const s of sign){
      plate(dark,s*17.97,0,-12,.5,40,24);
      // Light leaks behind the soot-black depth structure. Repeating bays give scale.
      at(s*17.67,0,-12,0,-s*Q,0,()=>{
        for(let k=-2;k<=2;k++){
          const X=k*4.82;
          plate(steel,X,0,.23,.55,40,.63,.12,.038);
          for(const y of [-13,-7,-1,5,11,17]){
            plate(m.black,X+1.15,y,.07,1.39,4.96,.125,.24);
            plate(k%2?enamel:m.metal,X-1.16,y,.15,1.43,5.76,.24,.21);
            plate((k+y)%3?m.amber:m.glass,X+1.16,y+.36,.145,.088,2.5,.02);
            for(let j=-4;j<=4;j++)plate(m.metal,X+1.14,y+.435*j,.225,1.4,.118,.205);
            plate(dark,X,y,.617,4.83,.23,.391);
          }
          for(const t of sign)pipe(t>0?m.pipe:m.rust,[X+t*.36,-20,.783],[X+t*.36,20,.783],.239,9);
        }
        for(const y of [-8.7,-2.6,4.3,11.7]) {
          plate(dark,0,y,1.29,24,.324,2);
          plate(m.metal,0,y+.095,2.23,24,.2,.23);
          for(const Y of [y+.59,y+1])plate(m.metal,0,Y,2.2,24,.048,.046);
          for(let j=-6;j<=6;j++){
            plate(steel,1.95*j,y+.6,2.19,.07,1,.082);
            if(!(j%2))plate(y<0?accent:m.lamp,j*1.95,y-.126,2.304,.55,.056,.02);
          }
        }
      });
      // End bulkheads. A clear 4.70 x 3.50 m doorway remains at both ends.
      at(0,0,s===1?-24:0,0,s===1?0:P,0,()=>{
        plate(dark,0,11.8,-.21,36,16.5,.4);
        plate(m.black,0,-10.04,-.215,36,20,.39);
        for(const t of sign){
          plate(dark,10.2*t,1.75,-.208,15.5,3.69,.4);
          for(let k=0;k<4;k++){
            const X=t*(3.32+k*3.91);
            const y0=k? -16:3.55;
            pipe(m.pipe,[X-1.3*t,y0,.434],[X-1.3*t,18,.434],.336,9);
            pipe(m.rust,[X-1.9*t,y0,.293],[X-1.9*t,18,.293],.148,8);
            plate(steel,X,(20+y0)*.5,.465,.93,20-y0,.64,.137,.041);
            plate(m.metal,X,(20+y0)*.5,.79,.455,20-y0,.095);
            for(const y of [5.3,11.33,17.36]){
              plate(steel,X,y,.842,1.24,.57,1.053,.115);
              plate(m.black,X,y,1.397,.84,.23,.08);
              plate(k===0?m.lamp:m.amber,X,y,1.454,.53,.047,.03);
            }
            if(k>0){
              for(const y of [-10.9,-5.4,.2,6.12,12.2]){
                const B=X-t*2;
                plate(m.black,B,y+.751,.12,2.46,3.95,.23,.16);
                for(let p=0;p<7;p++)plate(steel,B,y-.93+p*.543,.321,2.34,.175,.205);
                plate(k%2?m.amber:m.lamp,B,y+2.01,.27,1.34,.072,.075);
                beam(m.metal,[X,y-1.87,.991],[X-t*3.84,y+1.58,.991],.183,.208);
              }
            }
          }
          for(let j=0;j<4;j++){
            const x=3.1+j*.46;
            pipe(j===2?m.rust:m.pipe,[t*x,.13,.21],[t*x,4.8,.21],.143);
            for(const y of [.35,1.45,3.06])pipe(m.metal,[x*t,y,.21],[x*t,y+.09,.21],.167);
          }
          plate(m.metal,2.63*t,1.81,.292,.42,3.69,.431,.086,.036);
          plate(steel,2.62*t,1.92,.524,.31,3.43,.109,.058);
          plate(m.black,2.61*t,2.092,.584,.133,1.641,.074,.04);
          plate(m.lamp,2.61*t,2.157,.628,.077,1.36,.024,.025);
          for(const y of [.423,1.059,3.23])plate(enamel,2.63*t,y,.545,.48,.247,.251,.045,.02);
          beam(m.metal,[2.7*t,3.69,.684],[4.65*t,4.91,.702],.328,.36,.067);
          fixture(t*4.933,3.71,.657,.749,.063,m.amber);
        }
        for(const t of sign){
          plate(steel,4.168*t,2.464,.571,2.129,.684,.204,.082,.032);
          plate(m.black,4.168*t,2.464,.673,2.014,.599,.056,.062,.012);
          signplate(0,4.168*t,2.463,.706,1.958,.498);
          for(const k of sign)pipe(m.metal,[4.17*t+k*.69,1.543,.487],[4.17*t+k*.69,2.797,.487],.068);
        }
        plate(steel,0,3.93,.48,11.03,.711,1.093,.131,.032);
        plate(m.black,0,3.865,1.043,5,.331,.064,.081);
        for(let i=-6;i<=6;i++)plate(i%3?accent:m.metal,i*.346,3.861,1.089,.249,.061,.031);
        for(const h of [-6.3,9.8,15.4]){
          plate(steel,0,h,1.01,35,.43,1.33);
          for(let i=-4;i<=4;i++)plate(h>10?m.amber:m.lamp,i*3.89,h-.105,1.688,1.23,.07,.03);
        }
      });
    }
    // Cable trunks, suspension rails and long, asymmetrically strung cooling hoses.
    for(const s of sign) {
      for(let j=0;j<5;j++){
        const X=(5.9+j*.853)*s,Y=13.8+j*.67;
        pipe(j%3?steel:m.rust,[X,Y,0],[X,Y,-24],.34,10);
        for(let i=0;i<5;i++)pipe(m.metal,[X,Y,-i*5-.76],[X,Y,-i*5-1.02],.405,10);
      }
      for(let j=0;j<11;j++){
        const X=(5.82+random()*3.5)*s,Y=5.42+random()*5.7,Z=-1.1-random()*3;
        hose(j===4?m.pipe:m.cable,[[s*4.21,10.92,Z+.605],[X,Y+.68,Z-3.1],[X+.5*s,Y,Z-6],
              [X+.31*s,Y+.76,-14.21],[s*5.98,11.5,-21.1]],.032+random()*.059,17,6);
      }
      for(const z of [-1.66,-12.36,-22.08]){
        plate(steel,10.86*s,0,z,1.14,38,1.03,.14,.058);
        at(s*10.087,0,z,0,-s*Q,0,()=>{
          plate(dark,0,0,.03,1.18,37.94,.116);
          for(const t of sign)pipe(m.pipe,[t*.433,-18,.193],[t*.433,18,.193],.089,8);
          for(let k=-3;k<=3;k++){
            const y=k*4.98;
            plate(steel,0,y+2.53,.17,.615,3.536,.14,.132,.025);
            plate(dark,0,y+2.53,.241,.285,3.075,.071,.081);
            for(let i=0;i<8;i++)plate(k===0&&i===6?m.amber:m.metal,0,y+1.284+i*.372,.286,.199,.119,.045,.023);
            for(const t of sign)plate(m.metal,0,y+2.51+t*1.536,.286,1.249,.137,.159,.031);
          }
        });
        for(const a of sign)plate(m.metal,(10.86+.648*a)*s,0,z,.263,38,1.48);
        beam(m.metal,[10.62*s,6,z],[4.23*s,15,z],1.12,.73,.13);
        for(let i=-3;i<=3;i++){
          const y=i*4.98;
          plate(steel,s*10.86,y,z,1.84,.923,1.947,.17);
          at(s*9.891,y,z,0,-s*Q,0,()=>fixture(0,0,0,.87,.128,i%2?m.amber:m.lamp));
        }
      }
    }
    for(let i=0;i<5;i++){
      const z=-i*5.7-.6;
      plate(dark,0,17.49,z,35,1.53,.68);
      for(const y of [16.79,18.21])plate(m.metal,0,y,z,35,.251,1.495);
    }
  }
  function banks() {
    for(const s of sign) {
      // Load chains and outriggers, arranged in two rows above the walkway.
      plate(dark,s*5.87,5.267,-12,.192,.234,21.791);
      for(const q of sign)plate(m.metal,s*5.87,5.267+q*.12,-12,.319,.061,21.793);
      for(const z of [-1.659,-12.361,-22.079]){
        beam(steel,[s*5.871,5.269,z],[s*10.12,5.269,z],.217,.324,.045);
        beam(m.metal,[s*5.871,5.269,z],[s*10.124,7.613,z],.179,.131);
      }
      for(let i=0;i<3;i++){
        const x=s*(i===1&&variant===2?4.68:2.7),z=-3.06-8.69*i,y=4.91+(i===1?.37:0);
        const fault=i===[1,2,0][variant]&&s===(variant===1?-1:1);
        const dz=fault?-.462:0, pitch=fault?.287:0;
        at(x,y+dz,z,Q+pitch,0,0,()=>{
          plate(dark,0,0,-.116,.875,3.59,.361,.158,.054);
          plate(m.metal,0,0,.051,.791,3.237,.112,.118,.023);
          plate(m.black,0,0,.114,.663,2.982,.069,.091);
          for(const t of sign){
            for(let j=-1;j<=1;j++){
              const broken=fault&&(t===1||j!==1);
              const tube=broken?m.glass:m.lamp;
              pipe(tube,[.138*t,.932*j-.422,.168],[.138*t,.932*j+.422,.168],.053,9);
              for(const k of sign)plate(silver,.138*t,.932*j+.437*k,.179,.136,.061,.123,.011);
            }
            plate(m.paint,0,1.519*t,.165,.712,.239,.105,.046,.023);
            for(const k of sign)ring(silver,.261*k,t*1.52,.227,0,.046,.035,6);
          }
          for(let j=-3;j<=3;j++){
            if(fault&&j<0)continue;
            plate(steel,0,j*.394,.231,.689,.025,.064);
          }
          for(const k of sign){
            plate(m.metal,.318*k,0,.224,.031,2.566,.063);
            for(let a=-4;a<=4;a++)plate(dark,.368*k,.313*a,.014,.137,.091,.313);
          }
        });
        for(const t of sign) {
          const Z=z+t*1.31,base=y+.187+dz-1.31*t*sin(pitch);
          pipe(m.cable,[x,base,Z],[x,17.5,Z],.046);
          pipe(m.metal,[s*5.87,5.285,Z],[s*5.87,y+1.903,Z],.087);
          plate(steel,s*5.87,y+.35,Z,.313,.216,.235,.041);
          pipe(m.metal,[x,base,Z],[x,base+.316,Z],.106);
          if(fault&&t>0){
            for(let i=0;i<4;i++){
              const r=i*.042;
              hose(i===0?m.rust:m.cable,[[x+.276,y+dz-.357,Z],[x+.384+r,y-1.148,Z+.179],
                [x+.34+r,y-1.396-r,Z-.364],[x+.13+r,y-1.024-r,Z-.83],[x,y+dz,Z-1.113]],.017+r*.04,13);
            }
          }
          beam(dark,[x,y+.35,Z],[s*5.87,y+1.85,Z],.123,.115);
          pipe(m.metal,[x,y+.35,Z],[s*5.87,y+.35,Z],.05);
        }
        hose(m.cable,[[x,y+dz+.241,z],[x-.32*s,y+.611,z+.623],[x-.33*s,y+.79,z+1.183],[x,y+2.03,z+1.31]],.045);
        light(x,y+dz-.29,z,variant===1&&s===1?0xffbe96:0xe6fffa,fault?13:59,10,'overhead');
      }
      for(let j=0;j<2;j++){
        const z=-7.02-j*10.14;
        at(s*5.72,-1.36,z,0,-s*Q,0,()=>fixture(0,0,0,1.82,.111,accent));
        light(s*5.37,-.238,z-.42*s,glow,11.4,5.7);
      }
    }
  }
  function gantry(s,z,phase) {
    let shoulder,elbow,wrist,cylinder,ram;
    const jaws=[],roll=new T.Quaternion(),pin=v(0,1,0);
    const painted=variant===0?m.yellow:variant===1?m.red:enamel;
    // The load moves in a vertical plane on a hydraulic slewing carriage.
    const low=s===1;
    const trolley=joint('Hoist / carriage',s*(low?12.439:10.45),low?4.325:8.45,z,0,s===1?P:0,0,()=>{
      plate(steel,-.44,0,0,1.56,22,1.88,.19,.073);
      for(const t of sign){
        plate(m.metal,.172,0,1.08*t,.227,22,.339);
        pipe(m.pipe,[.32,-11,.797*t],[.32,11,.797*t],.11);
        for(let i=-8;i<=8;i++)plate(dark,.272,i*.991,.92*t,.282,.194,.552,.03);
        plate(dark,.45,-.29,.699*t,2,3.38,.417,.439,.051);
        plate(painted,.54,.097,.919*t,1.66,2.63,.141,.29,.027);
      }
      plate(steel,.066,.223,0,1.31,2.79,2.81,.217,.061);
      ring(m.black,1.05,0,0,0,.86,2.232,24);
      for(const t of sign) {
        ring(m.metal,1.05,0,t*1.146,.55,.783,.194,24);
        ring(painted,1.05,0,t*1.219,0,.56,.186,24);
        bolts(1.05,0,t*1.254,.671,12,.065);
        ring(dark,1.05,0,t*1.32,0,.369,.143,12);
        ring(m.amber,1.05,0,t*1.396,.258,.289,.019,16);
      }
      const hull=(length,w)=>{
        plate(m.black,length*.484,0,0,length,.77*w,.89*w,.23,.049);
        for(const t of sign) {
          plate(m.metal,length*.501,.339*w*t,0,length-.48,.165*w,.962*w,.045,.026);
          plate(painted,length*.52,.05*w,.498*w*t,length-.78,.648*w,.093,.19*w,.022);
          // Recessed bleed line and fittings on the elbow castings.
          pipe(m.metal,[length*.304,.249*w,t*(.498*w+.052)],[length*.61,.249*w,t*(.498*w+.052)],.043,8);
          for(const x of [length*.304,length*.61]){
            ring(dark,x,.249*w,t*(.498*w+.063),0,.071,.112,8);
            ring(silver,x,.249*w,t*(.498*w+.119),0,.048,.035,6);
          }
          plate(dark,length*.52,-.06*w,.553*w*t,length-.99,.225*w,.069,.058,.014);
          for(let j=0;j<7;j++)plate(m.metal,length*.46+j*.142*w,-.064*w,.594*w*t,.054,.193*w,.044);
          for(let j=0;j<2;j++)ring(silver,(j?.773:.257)*length,.221*w,t*.569*w,0,.052*w,.059,6);
          for(let j=0;j<3;j++){
            const x=length*.29+j*.144;
            at(x,-.059*w,.594*w*t,0,0,-.4,()=>plate(painted,0,0,0,.061,.204*w,.023));
          }
          hose(dark,[[.41,.28*w,.36*w*t],[length*.21,.653*w,.35*w*t],[length*.71,.693*w,.3*w*t],[length-.31,.241*w,.304*w*t]],.068*w,12,7);
          pipe(silver,[length*.192,-.51*w,.331*w*t],[length-.51,-.51*w,.331*w*t],.083*w);
          for(let j=0;j<2;j++) {
            const x=(j?.67:.19)*length;
            plate(dark,x,-.431*w,.342*w*t,.165*w,.389*w,.286*w,.056*w,.021);
            pipe(m.metal,[x,-.513*w,.331*w*t],[x+.12,-.513*w,.331*w*t],.118*w);
          }
        }
        ring(dark,length,0,0,0,.494*w,1.23*w,20);
        for(const t of sign) {
          ring(silver,length,0,t*.633*w,.37*w,.426*w,.124*w,20);
          ring(painted,length,0,t*.648*w,0,.362*w,.142*w,20);
          ring(dark,length,0,t*.728*w,0,.23*w,.081*w,10);
          ring(m.amber,length,0,t*.772*w,0,.11*w,.021*w,12);
          bolts(length,0,t*.727*w,.29*w,8,.036*w);
        }
      };
      shoulder=joint('Hoist / rocker',1.05,0,0,0,0,0,()=>{
        hull(4.12,1.34);
        for(const t of sign){
          plate(dark,2.27,.724,t*.33,.422,.517,.304,.11);
          ring(silver,2.29,.903,t*.33,0,.145,.373,12);
        }
        cylinder=joint('Jack / sleeve',2.29,.903,0,0,0,0,()=>{
          for(const t of sign){
            ring(m.metal,t*.328,0,.81,0,.139,1.62,12);
            for(const Z of [.15,1.43,1.57])ring(dark,t*.328,0,Z,0,.167,.104,12);
          }
        });
        ram=joint('Jack / plunger',2.29,.903,0,0,0,0,()=>{
          for(const t of sign)ring(silver,t*.328,0,.5,0,.095,1,12);
        });
        elbow=joint('Hoist / forearm',4.12,0,0,0,0,0,()=>{
          hull(3.12,.964);
          plate(dark,.93,.58,0,.3,.596,.796,.084);
          ring(silver,.933,.786,0,0,.125,.927,12);
          wrist=joint('Hoist / magnetic handling head',3.12,0,0,0,0,0,()=>{
            for(const t of sign){
              plate(dark,.274,0,.334*t,.863,.766,.175,.161,.035);
              ring(m.metal,.08,0,.428*t,0,.259,.101,14);
              ring(painted,.08,0,.491*t,0,.179,.061,12);
            }
            at(.726,0,0,0,Q,0,()=>{
              ring(m.metal,0,0,0,0,.462,.354,20);
              ring(dark,0,0,.182,0,.503,.131,20);
              ring(m.amber,0,0,.247,.403,.462,.046,20);
              ring(painted,0,0,.311,0,.414,.124,20);
              ring(dark,0,0,.433,0,.293,.192,16);
              ring(m.lamp,0,0,.529,0,.171,.031,16);
              ring(silver,0,0,.563,.169,.215,.035,20);
              for(let i=0;i<3;i++)at(0,0,0,0,0,i*TAU/3,()=>{
                // Each pad rotates about its own radial clevis pin.
                beam(dark,[.32,0,.221],[.569,0,.613],.164,.179,.029);
                for(const s of sign)beam(painted,[.392,s*.114,.239],[.576,s*.114,.601],.144,.066,.025);
                pipe(silver,[.559,-.16,.584],[.559,.16,.584],.074,12);
                const clamp=joint('Hoist / head jaw',.559,0,.584,0,0,0,()=>{
                  beam(m.metal,[0,0,-.047],[.074,0,.367],.141,.152,.028);
                  beam(m.metal,[.066,0,.311],[-.177,0,.669],.119,.161,.023);
                  beam(m.metal,[-.192,0,.599],[-.248,0,.733],.125,.172,.021);
                  pipe(m.metal,[.063,-.106,.331],[.063,.106,.331],.096,10);
                  for(let k=0;k<4;k++){
                    const d=k*.036;
                    beam(m.metal,[-.253-.361*d,0,.595+d],[-.299-.361*d,0,.615+d],.022,.153);
                  }
                });
                jaws.push([clamp,clamp.quaternion.clone()]);
                hose(dark,[[.39,.131,.217],[.53,.194,.301],[.651,.178,.436],[.572,.157,.564]],.027,8,6);
              });
            });
          });
        });
      });
    });
    if(low){
      trolley.scale.setScalar(.675);
      for(const h of [-2.86,9.55]){
        beam(steel,[s*12.47,h,z],[s*11.67,h+3.54,z+2.46],.34,.277);
        beam(dark,[s*12.47,h,z],[s*12.47,h+1.81,z-3.02],.36,.284);
      }
      light(7.83*s,3.83,z+2.09,0xffce8a,31,7.5);
    }
    // A slow failed pick cycle. Ramp actuator speeds to rest before clamping.
    // The sleeve and the ram use the distance between the two anchor pins.
    const ramp=(x,a,b)=>{
      const k=Math.min(1,Math.max(0,(x-a)/(b-a)));
      return k*k*k*(10+k*(-15+6*k));
    };
    const move=t=>{
      const cycle=(t*(low?.074:.063)+phase*.16+.39)%1;
      const reach=ramp(cycle,.08,.336)-ramp(cycle,.614,.893);
      const lower=ramp(cycle,.242,.433)-ramp(cycle,.59,.788);
      const grab=ramp(cycle,.443,.512)-ramp(cycle,.853,.966);
      const a=.089-.171*reach+.019*sin(phase+.471*t);
      const b=-.524-.468*lower+.034*sin(.421*t+phase);
      shoulder.rotation.z=a;elbow.rotation.z=b;
      wrist.rotation.set(.161*sin(t*.67+phase),.058*cos(t*.362),-1.178+.354*reach-.36*lower-a-b,'ZYX');
      const angle=.476-.772*grab+.029*sin(phase+t*11.06)*grab;
      roll.setFromAxisAngle(pin,angle);
      for(const [jaw,rest] of jaws)jaw.quaternion.copy(rest).multiply(roll);
      const u=4.12+.933*cos(b)-.786*sin(b)-2.29,w=.933*sin(b)+.786*cos(b)-.903;
      const theta=Math.atan2(w,u);
      for(const rod of [cylinder,ram])rod.rotation.set(0,Q,theta,'ZXY');
      ram.scale.z=hypot(u,w);
    };
    animate(move);move(0);
  }
  // Each impeller has cambered blades with progressive sweep and pitch,
  // rather than coplanar cutouts. The return side of the blade is closed.
  function compressor(radius,speed) {
    const R=radius, fan=(mat,ri,ro,d,z,n=84)=>ring(mat,0,0,z*R,ri*R,ro*R,d*R,n);
    fan(m.black,0,.991,.16,-.136);
    fan(m.metal,.184,.813,.028,-.05);
    // A bank of broken lights on the fixed stator casts alternating shafts
    // through the rotor. No rings of light span the entire aperture.
    for(let i=0;i<4;i++){
      const a=i*.019+.264;
      for(let k=0;k<8;k++){
        const rad=(.242+i*.161)*R;
        const material=((i*5+k*7)%11)<3?m.metal:i===2?m.lamp:m.cyan;
        ring(material,0,0,-.031*R,rad,rad+.032*R,.012*R,7,k*P/4+a,.658);
      }
    }
    fan(steel,.799,.993,.299,.014);
    fan(silver,.791,.807,.065,.139);
    fan(dark,.831,.929,.061,.181);
    fan(m.metal,.944,1,.078,.181);
    fan(m.amber,.828,.838,.012,.211);
    for(let i=0;i<24;i++){
      const a=i*TAU/24,d=TAU/24;
      ring(i%3?enamel:m.metal,0,0,.228*R,.854*R,.969*R,.068*R,6,a+.009,d-.018);
      ring(m.black,0,0,.264*R,.879*R,.941*R,.012*R,5,a+d*.172,d*.644);
      if(!(i%3))ring(m.lamp,0,0,.272*R,.891*R,.911*R,.012*R,5,a+d*.23,d*.54);
      at(0,0,0,0,0,a+d*.5,()=>{
        for(const t of sign) {
          ring(silver,.913*R,t*.092*R,.268*R,0,.014*R,.018*R,6);
          ring(dark,.913*R,t*.092*R,.279*R,0,.008*R,.008*R,6);
        }
        if(i%3)for(let p=-3;p<=3;p++)plate(m.metal,.91*R,p*.018*R,.274*R,.056*R,.005*R,.011*R);
      });
    }
    for(let j=0;j<8;j++)at(0,0,0,0,0,j*TAU/8,()=>{
      plate(dark,R*.998,0,.069*R,.132*R,.167*R,.382*R,.036*R,.006*R);
      plate(m.metal,1.008*R,0,.278*R,.11*R,.134*R,.055*R,.023*R,.007*R);
      plate(m.yellow,1.014*R,0,.309*R,.044*R,.106*R,.012*R,.009*R);
      for(const t of sign)pipe(m.pipe,[R*1.063,.042*R*t,-.234*R],[R*1.063,.042*R*t,.211*R],R*.03);
    });
    const rotor=joint('Axial compressor / impeller',0,0,0,0,0,0,()=>{
      const count=21;
      for(let i=0;i<count;i++){
        const a=i*TAU/count,section=(u,t,k)=>{
          const clipped=i===8&&speed<0?.62:1;
          const rr=R*(.185+.601*u*clipped),ph=a+u*u*.493+.179*t+.042*(t-.5)*u;
          const f=R*(.099+.043*sin(u*P)+.117*(t-.5)*(1.41-u)+.012*k+.039*t*(1-t));
          return [rr*cos(ph),rr*sin(ph),f];
        };
        // Evaluate the cross derivatives on the swept profile. Smooth normals
        // keep the travelling highlight continuous across the internal seams.
        const steps=12,chord=3;
        for(const k of [0,-1]){
          const batch=mill.batch(k<0?dark:i%4?m.pipe:silver);
          for(let j=0;j<=steps;j++){
            const u=j/steps;
            for(let h=0;h<=chord;h++){
              const t=h/chord,pt=section(u,t,k);
              const du=v(...section(u+.001,t,k)).sub(v(...section(u-.001,t,k)));
              const dv=v(...section(u,t+.001,k)).sub(v(...section(u,t-.001,k)));
              const N=du.cross(dv).normalize();
              if(k<0)N.negate();
              mill.vertex(batch,...pt,N.x,N.y,N.z,R*.621*u,R*.151*t);
              if(!j||!h)continue;
              const i3=batch.a.length/8-1,i2=i3-1,i1=i3-chord-1,i0=i1-1;
              if(k<0)batch.i.push(i0,i1,i2,i1,i3,i2);
              else batch.i.push(i0,i2,i1,i1,i2,i3);
            }
          }
        }
        for(let j=0;j<steps;j++){
          const lo=j/steps,hi=(j+1)/steps;
          face(mill.batch(silver),[section(lo,0,-1),section(hi,0,-1),section(hi,0,0),section(lo,0,0)]);
          face(mill.batch(m.metal),[section(lo,1,0),section(hi,1,0),section(hi,1,-1),section(lo,1,-1)]);
        }
        face(mill.batch(m.metal),[section(1,0,0),section(1,0,-1),section(1,1,-1),section(1,1,0)]);
      }
      fan(dark,0,.234,.193,.103,44);
      fan(silver,.194,.225,.111,.163,44);
      fan(m.metal,0,.194,.087,.221,44);
      fan(dark,.111,.176,.058,.264,44);
      fan(m.brass,0,.114,.086,.269,36);
      bolts(0,0,.294*R,.148*R,12,.014*R);
      fan(m.black,0,.092,.062,.296,24);
      fan(m.cyan,.058,.069,.012,.331,28);
      fan(silver,0,.052,.057,.33,12);
      ring(m.yellow,0,0,.334*R,.079*R,.089*R,.014*R,10,0,1.45);
    });
    // Momentum carries the rotor through intermittent load on the bearings.
    animate(t=>{rotor.rotation.z=speed*t+sin(t*.48+speed*7)*.273+.051*sin(t*.88)});
  }
  function intake(){
    at(0,9.31,-21.838,0,0,0,()=>compressor(4.648,.413));
    light(0,7.41,-18.23,0xc2efff,68,11);
    for(const s of sign){
      at(s*14.716,1.411,-12,0,-s*Q,0,()=>compressor(8.962,s*.296));
      light(s*10.702,3.32,-11.22,0x9fd4ed,92,13);
      for(let i=0;i<4;i++) {
        const X=(5.678+.78*i)*s;
        hose(i%2?m.pipe:m.rust,[[X,-14,-20.21],[X,2,-20.21],[X,10.2,-20.21],[X-.42*s,13.7,-20.81],[1.2*s,14.8+i*.78,-21.93]],.319,24,12);
        for(const y of [-5.6,1.73,3.23,6.3,11.3])pipe(m.metal,[X,y,-20.21],[X,y+.224,-20.21],.392,16);
      }
      for(let i=0;i<6;i++) {
        const z=-2.59-i*3.823;
        pipe(m.metal,[8.96*s,-18,z],[8.96*s,-4.18,z],.631,12);
        for(let j=0;j<9;j++)pipe(j%4===0?m.amber:dark,[8.96*s,-5.49-j*1.374,z],[8.96*s,-5.31-j*1.374,z],.793,12);
      }
    }
  }
  function spindle(mat,x,y,z,rx,ry,rz,wrinkle=0,n=24) {
    const b=mill.batch(mat),start=b.a.length/8;
    const point=(u,a)=>{
      const f=1+wrinkle*(.41*sin(4*a+u*3)+.17*sin(7*a-u*6)+.13*sin(a*11+u*7))*sin(u);
      return v(x+rx*f*cos(a)*sin(u),y+ry*cos(u),z+rz*f*sin(a)*sin(u));
    };
    for(let j=0;j<=n/2;j++){
      const u=TAU*j/n;
      for(let i=0;i<=n;i++){
        const a=TAU*i/n,p=point(u,a),U=Math.max(.01,Math.min(P-.01,u));
        const normal=point(U,a+.01).sub(point(U,a-.01)).cross(point(U+.01,a).sub(point(U-.01,a))).normalize();
        mill.vertex(b,p.x,p.y,p.z,normal.x,normal.y,normal.z,a*rx,u*ry);
        if(i&&j) {
          const k=start+j*(n+1)+i;
          b.i.push(k-n-2,k-n-1,k-1,k-1,k-n-1,k);
        }
      }
    }
  }
  function furnace() {
    // The vent bank is still partly lit through the colony.
    for(const t of sign)for(let i=0;i<3;i++){
      const x=(1.11+2.25*i)*t;
      plate(m.black,x,10,-21.873,2.2,11.72,.991,.34,.075);
      plate(m.rust,x,10,-21.354,2.14,11.34,.231,.28,.063);
      plate(dark,x,10,-21.219,1.683,10.93,.143,.194,.039);
      plate(i===0?m.warning:m.amber,x,10,-21.132,1.35,10.451,.091,.135);
      for(let j=0;j<23;j++){
        const y=5.123+j*.429;
        at(x,y,-20.923,.283,0,0,()=>plate(steel,0,0,0,1.851,.281,.477,.043));
      }
      for(const s of sign)pipe(m.rust,[x+.616*s,4.829,-20.539],[x+.616*s,15.157,-20.539],.065);
    }
    for(const s of sign) {
      for(let i=0;i<3;i++){
        const x=(11.26+i%2*1.4)*s,z=-4.13-i*7.84;
        at(x,0,z,-Q,0,0,()=>{
          ring(m.rust,0,0,0,0,2.273,37,28);
          for(let j=0;j<7;j++){
            const h=(j-3)*5.011;
            ring(m.black,0,0,h,0,2.53,3.81,32);
            ring(j%3?m.amber:m.warning,0,0,h,2.522,2.589,1.8,32);
            for(const t of sign){
              ring(steel,0,0,h+t*1.165,2.42,2.951,.651,32);
              ring(m.brass,0,0,h+t*1.399,2.93,3.01,.063,32);
            }
            ring(dark,0,0,h,2.55,2.64,.25,32);
            for(let k=0;k<24;k++){
              const a=k*TAU/24;
              if(s*cos(a)>.51)continue;
              ring((k+3*j)%11===0?m.rust:m.metal,0,0,h,2.572,2.767,1.84,2,a,.173);
            }
          }
          for(let j=0;j<14;j++){
            const a=j*TAU/14;
            ring(j%2?m.rust:m.pipe,3.16*cos(a),3.16*sin(a),0,0,.154,36,8);
          }
        });
        // Parasitic coils hold on to the vertical smelters.
        for(let j=0;j<4;j++){
          const route=[];
          for(let k=0;k<=23;k++){
            const a=k*.563+.376*j+.39*sin(k*.83+j);
            route.push([x+(3.28+j*.071)*cos(a),k*.821-8.31+.27*j,z+(3.28+j*.071)*sin(a)]);
          }
          hose(j%2?m.flesh:m.rust,route,u=>(.146+.173*(j===0))*(1+.232*sin(u*43)),43,8);
        }
        light(7.24*s,2.777,z,0xff4b17,38,9);
      }
      for(let j=0;j<19;j++){
        const a=random(),X=4.31+a*7.2,Y=5.241+11.1*random(),Z=-18.968+random()*12.72;
        const startY=6.98+2.71*random();
        const pts=[[.34*s,startY,-19.941],[s*(1.38+a),startY+.471,-18.784],
            [s*3.29,Y*.41+3.13,-18.963+random()*2],[s*X*.89,Y*.69,-14.817],[s*X,Y,Z]];
        hose(j%5===0?m.rust:m.flesh,pts,u=>(.419-.23*u)*(.352+1.78*a%1)*(1+.109*sin(u*41)),27,9);
        if(j%4===1){
          const [x,y,z]=pts[3];
          for(let p=0;p<4;p++){
            const L=random()*Math.min(y-3.3,3),q=x+s*p*.185;
            hose(m.flesh,[[q,y,z],[q-.117,y-.176*L,z],[q,y-.61*L,z+.092],[q+.03,y-L,z+.092]],u=>.09*(1-u)+.008,11,6);
          }
        }
      }
      // Fine cilia on the outer rails never occupy the walking surface.
      for(let i=0;i<5;i++){
        const z=-1.98-i*4.04-random()*1.17;
        for(let j=0;j<6;j++) {
          const d=-4+random()*7.81;
          hose(m.flesh,[[s*9.63,-6.6,z+d],[s*7.33,-1.69,z+.52*d],[s*6.013,.671,z+.194*d],[s*5.709,1.034,z+.57*d],[s*5.704,.52,z+.7*d]],
            u=>(1.01-u)*(.08+.29*(j===0)),15,7);
        }
        spindle(m.flesh,s*5.938,.514,z,.358,.742,.582,.281,16);
      }
    }
    // Two membranes close over the respiratory cavity on a delayed second
    // beat. Ligaments anchored at their outer ends split into finer tendrils.
    const mucosa=m.flesh.clone(),cartilage=m.flesh.clone();
    mucosa.color.set(0x63232b);mucosa.roughness=.284;mucosa.metalness=.076;
    cartilage.color.set(0xc2a57c);cartilage.roughness=.48;cartilage.metalness=.06;
    const lips=[];
    const heart=joint('Colony / respiratory sac',0,8.82,-19.991,0,0,-.146,()=>{
      spindle(m.flesh,0,0,0,2.862,3.471,1.993,.414,56);
      for(let j=0;j<58;j++){
        const a=random()*TAU,r=1.06+random()*1.5,q=.147+.495*random();
        spindle(j%7?j%5?m.flesh:mucosa:m.rust,r*cos(a),r*1.16*sin(a),1.98*(1-r*.231),q,q*(1.07+random()),q,.51,14);
      }
      for(let j=0;j<23;j++){
        const t=-2.21+j*.198,h=hypot(t,1);
        const thick=.075+.127*random();
        hose(j%3?j%4?m.flesh:mucosa:m.rust,[[t*.8,3.3,.14],[t+.28,2.23,1.45],[t,1.22,1.88-h*.111],[t-.325,-.786,1.98-h*.185],[t*.58,-2.397,1.45],[t*.35,-3.16,.214]],
          u=>thick*(.77+.183*sin(u*30+j)+.109*cos(51*u)),18,7);
      }
      spindle(mucosa,.091,-.163,1.872,1.024,2.479,.462,.574,36);
      spindle(m.black,.051,-.147,2.083,.777,2.063,.415,.561,34);
      for(const s of sign){
        const lip=joint('Colony / valve',0,0,0,0,0,0,()=>{
          for(let j=0;j<13;j++){
            const y=-2.231+j*.348+.147*(random()-.5)+s*.116;
            const rad=1-.077*y*y;
            const offset=.186*sin(y*3.4)+.11*sin(y*1.3);
            const bone=j%5!==2&&j!==(s>0?4:7);
            const l=bone?.124+.259*random():.494+.283*random();
            const width=.118+.153*random(),height=y-.23-.224*random();
            // A submerged root, knuckle, spur, then a ragged free end.
            hose(bone?cartilage:mucosa,[[2.37*s*rad,y+.643,.96],[1.89*s*rad,y+.561,1.634],
              [1.074*s*rad+offset,y+.22,2.164],[.656*s*rad+offset,y-.079,2.537],
              [l*s*rad+offset,height,2.449+random()*.21]],
              u=>width*(1+.077*sin(u*43)+.054*sin(u*17))*Math.pow(Math.max(0,1-u*u),.79)+.013,16,8);
            const x=offset+s*(1.06+.21*random())*rad;
            spindle(j%3?m.flesh:mucosa,x,y+.39,2.037,width*1.89,width*1.49,width*1.318,.46,12);
            if(j%3!==1){
              hose(mucosa,[[x+.623*s,y+.474,1.481],[x,y+.217,2.336],[.647*s*rad+offset,y+.131,2.524],
                [offset+.375*s,y-.03,2.583],[offset-.018*s,height,2.467]],u=>.086*(1-u)+.014,11,6);
            }
            if(j%2===1){
              const tip=.437*s*rad+offset;
              hose(mucosa,[[x,y+.493,2.208],[tip+.317*s,y+.03,2.482],[tip,y-.173,2.692],
                [tip+.026,y-.327,2.747],[tip-.055,y-.635-random()*.293,2.663]],u=>.071*(1-u)+.012,10,6);
            }
          }
        });
        lips.push([lip,s]);
        for(let j=0;j<11;j++){
          const y=random()*4.117-2.04,x=s*(.537+1.421*random());
          const z=2.177-.112*x*x;
          hose(j%3?mucosa:m.rust,[[x*.56,y*.46,z-.55],[x,y,z],[x+s*.11,y-.446,z+.162],
            [x+s*.24,y-.8,z-.215],[x+s*.75,y-.11,z-.671]],u=>.064*(1.08-u),9,5);
        }
        for(let j=0;j<6;j++){
          const x=s*(.792+1.544*random()),len=.874+1.455*random(),z=1.613-.174*x*x;
          hose(j%3?mucosa:m.flesh,[[x*.117,-.622,1.634],[x*.683,-1.731,z+.127],[x,-2.317,z+.061],
            [x+.093,-2.331-.431*len,z-.025],[x-.022,-2.317-len,z+.065]],u=>.117*(1-u)+.009,13,6);
        }
      }
      for(let j=0;j<17;j++){
        const y=-1.783+random()*3.57,x=.147*sin(y*3.4)+.22*(random()-.5),r=.026+.058*random();
        spindle(j%3?mucosa:m.warning,x,y,2.493-.053*y*y,r,r*(1.34+random()),r,.36,10);
      }
    });
    animate(t=>{
      const q=.023*sin(2.27*t)+.009*sin(4.54*t)+.007*sin(8.31*t);
      heart.scale.set(1+q,1-q*.71,1+q*2.63);
      for(const [lip,s] of lips){
        const u=sin(2.27*t+s*.165);
        lip.position.x=s*(.077*u+.052*sin(4.54*t));
        lip.rotation.z=-s*(.027*u+.015*sin(7.74*t));
      }
    });
    light(0,7,-15.66,0xff6733,105,12);
  }
  function containment() {
    const coreTime={value:0},fusion=new T.ShaderMaterial({
      uniforms:{uTime:coreTime},
      vertexShader:`
        varying vec3 dir;
        varying vec3 N;
        varying vec3 eye;
        void main(){
          vec4 v=modelViewMatrix*vec4(position,1.);
          dir=normalize(position); N=normalMatrix*normal; eye=-v.xyz;
          gl_Position=projectionMatrix*v;
        }`,
      fragmentShader:`
        varying vec3 dir;
        varying vec3 N;
        varying vec3 eye;
        uniform float uTime;
        float h(vec3 x) {
          x=fract(x*.1031); x+=dot(x,x.yzx+33.33);
          return fract((x.x+x.y)*x.z);
        }
        float n(vec3 x) {
          vec3 s=floor(x),f=fract(x); f=f*f*(3.-2.*f);
          return mix(mix(mix(h(s),h(s+vec3(1,0,0)),f.x),
              mix(h(s+vec3(0,1,0)),h(s+vec3(1,1,0)),f.x),f.y),
            mix(mix(h(s+vec3(0,0,1)),h(s+vec3(1,0,1)),f.x),
              mix(h(s+vec3(0,1,1)),h(s+vec3(1,1,1)),f.x),f.y),f.z);
        }
        void main(){
          vec3 p=normalize(dir);
          vec3 q=p*3.45+vec3(0.,-.36*uTime,.12*uTime);
          q+=.42*vec3(n(q.zxy*2.11+.46*uTime),n(q*2.93),n(q.yzx*2.1-.39*uTime));
          float f=n(q)+.47*n(q*2.41)+.27*n(q*5.12)+.133*n(q*11.3);
          float arcs=pow(max(0.,1.-abs(f-.9)),24.);
          float fres=pow(max(0.,1.-dot(normalize(N),normalize(eye))),2.);
          vec3 col=vec3(.003,.049,.132)*f*f+vec3(.15,1.41,2.49)*(arcs+.47*fres);
          col+=vec3(1.56,1.97,2.11)*pow(arcs,3.);
          gl_FragColor=vec4(col,1.);
        }`
    });
    animate(t=>{coreTime.value=t});
    const y=7.824,z=-13.184;
    at(0,y,z,0,0,0,()=>{
      spindle(fusion,0,0,0,1.411,1.411,1.411,.034,64);
      for(let j=0;j<3;j++){
        const R=2.184+j*.814;
        const g=joint('Containment / superconducting cradle '+j,0,0,0,0,0,0,()=>{
          ring(dark,0,0,0,R-.188,R+.126,.489,84);
          ring(m.cyan,0,0,0,R-.225,R-.18,.156,84);
          for(const t of sign){
            ring(silver,0,0,.24*t,R-.134,R+.134,.075,84);
            ring(m.brass,0,0,.286*t,R-.041,R+.04,.037,84);
          }
          const k=14+j*5;
          for(let i=0;i<k;i++) {
            const a=i*TAU/k,d=TAU/k;
            ring(i%3===1?m.white:steel,0,0,0,R+.111,R+.295,.671,5,a+.014,d-.028);
            ring(dark,0,0,0,R+.276,R+.335,.561,5,a+.037,d-.074);
            ring((i+3*j)%7===0?m.glass:m.cyan,0,0,0,R+.33,R+.341,.083,5,a+.05,d-.1);
            at(0,0,0,0,0,a+d*.5,()=>{
              for(const t of sign){
                plate(dark,R+.203,0,t*.357,.119,.649,.064,.04);
                for(const s of sign)ring(silver,R+.206,s*.239,t*.399,0,.038,.033,6);
                plate(i%4?m.cyan:m.lamp,R+.199,0,t*.397,.042,.317,.023);
              }
              if(i%2===0) {
                plate(m.metal,R-.117,0,0,.234,.183,.656,.047,.012);
                for(const t of sign)plate(m.brass,R-.144,0,.341*t,.132,.128,.049,.032);
              }
            });
          }
        });
        animate(t=>g.rotation.set(.53+j*.724+t*(.11+.071*j),j*1.27+t*(j===1?-.422:.193),j*.732+.23*t,'ZXY'));
      }
      const corona=joint('Discharge / ion loops',0,0,0,0,0,0,()=>{
        for(let j=0;j<26;j++){
          const route=[],a=j*2.39,H=-1.09+2.18*(j/26),L=.22+.28*random();
          for(let i=0;i<=16;i++){
            const u=i/16,A=a+u*1.02,R=1.32+L*sin(P*u)+.115*random(),w=H+.175*sin(4*u);
            route.push([R*cos(w)*cos(A),R*sin(w),R*cos(w)*sin(A)]);
          }
          hose(j%3?m.cyan:m.lamp,route,u=>.004+.014*sin(u*P),24,5);
        }
      });
      animate(t=>corona.rotation.set(.12*t,-.53*t,0));
    });
    light(0,y-2.72,z,0x97dfff,102,13,'overhead');
    for(const s of sign){
      at(0,y,z,0,s*Q,0,()=>{
        for(let i=0;i<3;i++){
          const Z=4.84+i*.511;
          ring(i===1?m.cyan:m.metal,0,0,Z,1.13+i*.36,1.71+i*.32,i===1?.121:.364,48);
          bolts(0,0,Z-.173,1.47+i*.317,18,.071);
        }
        ring(m.black,0,0,8.02,0,2.486,4.264,48);
        for(let i=0;i<15;i++) {
          const a=TAU*i/15;
          ring(enamel,0,0,7.69,2.39,2.721,3.59,4,a,.376);
          ring(m.cyan,0,0,7.36,2.71,2.74,1.673,3,a+.147,.072);
          at(0,0,0,0,0,a,()=>{
            pipe(m.pipe,[2.934,0,6.211],[2.934,0,11.241],.162,10);
            pipe(m.metal,[2.934,0,6.046],[2.934,0,6.503],.235,10);
          });
        }
        for(const Z of [6.093,9.273]){
          ring(steel,0,0,Z,2.35,3.13,.425,48);
          ring(m.cyan,0,0,Z-.05,3.12,3.167,.092,48);
        }
      });
      for(let j=0;j<4;j++){
        const X=s*(j%2?10.331:11.873),Z=-3.12-5.832*j;
        at(X,0,Z,-Q,0,0,()=>{
          ring(m.black,0,0,-6.319,0,1.753,17.2,32);
          for(let i=0;i<9;i++){
            const h=3.121-i*1.92;
            ring(steel,0,0,h,0,2.074,.688,32);
            ring(silver,0,0,h-.451,0,1.936,.268,32);
            ring((i+j*2)%5===1?m.glass:m.cyan,0,0,h+.734,0,1.786,.107,32);
            for(let k=0;k<14;k++){
              const a=k*TAU/14;
              if(s*cos(a+.155)>.52)continue;
              ring((k+j)%4?m.metal:enamel,0,0,h+.19,1.98,2.19,.521,3,a,.31);
              if(i<5)at(0,0,h+.19,0,0,a+.155,()=>{
                plate(dark,2.206,0,0,.063,.511,.38,.02);
                for(const q of sign)plate(m.metal,2.246,q*.232,0,.079,.06,.412,.018);
                plate((k+j)%4===0?m.yellow:m.black,2.248,0,.043,.034,.302,.063);
                plate(silver,2.248,0,-.093,.034,.302,.053);
              });
              pipe(m.pipe,[1.92*cos(a),1.92*sin(a),h+.338],[1.92*cos(a),1.92*sin(a),h+1.692],.083,8);
            }
          }
          ring(m.metal,0,0,3.931,0,1.68,.981,32);
          ring(steel,0,0,4.731,1.047,2.176,.217,36);
          ring(m.brass,0,0,4.73,2.167,2.207,.081,36);
          for(let i=0;i<14;i++){
            const a=i*TAU/14;
            ring(m.black,1.92*cos(a),1.92*sin(a),4.509,0,.178,.272,10);
            ring(silver,1.92*cos(a),1.92*sin(a),4.887,0,.141,.123,6);
            ring(m.brass,1.92*cos(a),1.92*sin(a),4.31,0,.151,.139,10);
          }
          ring(enamel,0,0,4.56,0,1.193,.447,32);
          for(let k=0;k<9;k++){
            const a=k*TAU/9;
            hose(k===4?m.brass:m.pipe,[[.832*cos(a),.832*sin(a),4.703],[.832*cos(a),.832*sin(a),5.43],[1.423*cos(a),1.423*sin(a),6.631],[2.16*cos(a),1.76*sin(a),9.61],[1.44*cos(a),1.69*sin(a),17.68]],.173,19,8);
          }
        });
        if(j%2===0)light(7.815*s,.91,Z,0x58d0ff,42,9);
      }
      for(let j=0;j<6;j++){
        const x=s*(.601+j*.794);
        plate(m.metal,x,9.139,-21.786,.713,9.581,.986,.171,.047);
        plate(dark,x,9.139,-21.241,.484,9.258,.148,.114,.027);
        plate(j%2?m.cyan:m.lamp,x,9.423,-21.139,.107,7.153,.074,.044);
        for(let i=0;i<15;i++)plate(steel,x,5.303+i*.576,-21.068,.554,.122,.117,.023);
      }
      for(let k=0;k<9;k++) {
        const z0=-2.04-k*2.26;
        hose(k%3?m.pipe:m.cable,[[s*13.231,1.33,z0],[s*12.24,9.81,z0],[s*8.17,14.571,z0],[s*4.1,15.632,z0],[0,15.947,z0]],.202,22,8);
      }
    }
  }
  function fittings() {
    // Emergency power umbilicals loop down from the broken cable race.
    for(const s of sign){
      for(let i=0;i<4;i++){
        const z=-2.02-6.182*i, x=s*(5.713+.17*random());
        const zh=z-1.07*random(), h=2.032+random()*2.47;
        for(let j=0;j<4;j++){
          const X=x+s*(.23*j+.08*random());
          hose(j===2?m.rust:m.cable,[[s*7.03,10,z],[X,5.726,z],[X+s*.14,h+.12*j,zh-1.16],[X+s*.334,h+.31*j,zh-2.641],[s*7.034,7.913,z-3.448]],.029+.013*j,19,7);
        }
        if(i%2===0)for(let j=0;j<3;j++){
          const q=x+s*(.17+j*.136),H=.3+random()*2.3;
          hose(m.cable,[[q+s*1.761,8.2,z-.11],[q,5.22,z],[q+.02,2.71,z+.163],[q+s*.19,H,z+.27]],.038,14,7);
          pipe(m.metal,[q+s*.19,H,z+.27],[q+s*.19,H-.16,z+.27],.051);
          pipe(m.brass,[q+s*.19,H-.16,z+.27],[q+s*.19,H-.203,z+.27],.043);
        }
      }
      for(const z of [-2.843,-11.718,-20.53]){
        const x=s*5.968;
        at(x,0,z,0,-s*Q,0,()=>{
          plate(dark,0,-.861,0,1.511,4.42,.474,.163,.041);
          plate(steel,0,.622,.113,1.41,1.754,.486,.134,.036);
          plate(enamel,0,.728,.396,1.216,1.394,.123,.126,.019);
          plate(dark,0,1.228,.474,1.035,.281,.088,.041);
          for(let k=-4;k<=4;k++)plate(k===-3?m.amber:m.metal,k*.099,1.23,.521,.037,.153,.031);
          plate(m.metal,0,.523,.467,.861,.74,.091,.096,.023);
          plate(m.black,0,.523,.522,.708,.599,.053,.078);
          for(let k=-2;k<=2;k++)plate(steel,0,.529+k*.103,.559,.618,.063,.061);
          for(const t of sign){
            pipe(m.pipe,[t*.578,.116,.508],[t*.578,1.027,.508],.052,10);
            ring(m.brass,t*.578,.983,.539,0,.082,.099,8);
            plate(m.black,t*.48,.132,.491,.202,.181,.091,.023);
            plate(m.yellow,t*.48,.132,.544,.136,.103,.03);
          }
          hose(m.cable,[[-.412,.094,.523],[-.274,-.119,.568],[.274,-.127,.564],[.431,.086,.518]],.032,11,6);
        });
      }
      // Grille guards, service trunks and scorched louvered grating below the gallery.
      for(const y of [-2.259,-4.635]) {
        pipe(m.pipe,[s*6.817,y,-.53],[s*6.817,y,-23.51],.206,12);
        for(let i=0;i<7;i++) {
          const z=-1.104-i*3.545;
          pipe(m.metal,[s*6.817,y,z],[s*6.817,y,z-.235],.264,12);
          plate(dark,s*6.817,y-.38,z-.11,.197,.53,.353,.039);
        }
      }
    }
    if(variant===1) {
      // A mat of capillaries spread flush along the edge grating.
      for(const s of sign)for(let i=0;i<4;i++){
        const z=-2.459-5.912*i+.663*random();
        for(let j=0;j<14;j++){
          const dz=(random()-.5)*3.797,d=.23+.767*random();
          hose(j%5?m.flesh:m.rust,[[5.729*s,.435,z],[5.417*s,.086,z+dz*.116],[5.179*s,.019,z+dz*.33],[(5.201-d*.683)*s,.012,z+dz*.71],[(5.138-d)*s,.006,z+dz]],
            u=>.069*(1-u)*(1+.23*sin(33*u+j))+.003,13,6);
        }
      }
    }
  }
  function serviceDeck(){
    // Manual hose stations. The reels sit behind the rail, with the tail of the
    // unspooled line snagged on the deck drain. Their feed runs into the pit.
    for(const s of sign){
      const station=-12+s*4.9575;
      at(6.114*s,0,station,0,-s*Q,0,()=>{
        plate(steel,0,-.392,-.074,1.761,2.559,.534,.107,.041);
        for(const t of sign){
          plate(m.metal,t*.681,.571,-.102,.177,2.496,.346,.043,.026);
          beam(dark,[t*.69,-.462,.196],[t*.94,-1.239,1.659],.148,.136);
          pipe(m.pipe,[.559*t,-3.78,.169],[.559*t,.984,.169],.071,8);
        }
        plate(m.metal,0,1.761,-.093,1.531,.154,.296,.063,.029);
        plate(enamel,0,1.52,.091,1.284,.438,.224,.087,.02);
        plate(m.black,0,1.52,.21,1.106,.34,.066,.053,.013);
        signplate(3,0,1.517,.246,.998,.252);
        ring(m.metal,0,.833,.136,0,.573,.167,28);
        ring(dark,0,.833,.312,0,.448,.329,24);
        // A short helix runs continuously into the loose hose below.
        const winding=[];
        for(let i=0;i<=127;i++){
          const a=i*TAU/21;
          winding.push([.453*cos(a),.833+.453*sin(a),.197+.00238*i]);
        }
        hose(m.cable,winding,.029,132,6);
        ring(m.metal,0,.833,.534,.455,.551,.067,36);
        ring(enamel,0,.833,.569,.504,.545,.024,36);
        ring(dark,0,.833,.535,0,.178,.148,16);
        ring(silver,0,.833,.62,0,.118,.059,10);
        ring(m.brass,0,.833,.676,0,.064,.082,6);
        bolts(0,.833,.594,.517,12,.021);
        for(const t of sign){
          ring(m.metal,t*.608,1.551,.193,0,.043,.058,6);
          ring(m.metal,t*.617,.449,.229,0,.049,.071,6);
        }
        for(let j=0;j<6;j++){
          const a=j*P/3;
          at(0,.833,0,0,0,a,()=>plate(steel,.307,0,.533,.391,.067,.043,.014));
        }
        hose(m.cable,[winding[127],[.442,.547,.551],[.464,.184,.617],[.869,.031,.999],
             [1.275,.031,1.128],[1.581,.033,.862],[1.42,.084,.482],[1.183,.077,.374]],.027,18,7);
        pipe(m.metal,[1.218,.082,.388],[1.061,.086,.312],.041,8);
        pipe(m.brass,[1.061,.086,.312],[.997,.086,.284],.032,8);
      });
      // Discarded clips, spiral wire and worn screening sit flush to the grate.
      for(let j=0;j<83;j++){
        const z=-(.651+22.61*pat()), x=s*(4.382+.928*pat());
        const r=.031+.167*pat();
        at(x,.012,z,-Q+.122*pat(),pat()*TAU,0,()=>{
          if(j%6===0)ring(m.metal,0,0,0,.019,.029,.011,8);
          else if(j%5===0)plate(m.rust,0,0,0,.071,r,.012,.011);
          else {
            const p=mill.batch([m.metal,m.rust,m.paint,dark][j%4]);
            const a=.013+.041*pat();
            face(p,[[-a,0,0],[a,-r*.421,0],[.007,r*.471,.012]]);
          }
        });
      }
      // Damaged stays at the end of the high cable race. The broken end floats
      // on its remaining safety line and visibly flexes, clear of the handrail.
      const outboard=s===1?-13.823:-4.417;
      at(5.886*s,5.09,outboard,0,-s*Q,0,()=>{
        plate(dark,0,0,0,.897,.477,.717,.051,.029);
        for(const t of sign){
          plate(steel,.291*t,-.121,.081,.114,.629,.533,.035,.021);
          ring(m.metal,.291*t,-.242,.326,0,.084,.076,8);
          ring(m.brass,.291*t,-.242,.379,0,.049,.052,6);
        }
        const drop=joint('Service hoist / rope fall',0,-.185,0,0,0,0,()=>{
          const length=s===1?2.028:1.348;
          for(const t of sign){
            pipe(m.metal,[.286*t,0,0],[.232*t,-length,0],.022,6);
            pipe(dark,[.236*t,-length+.341,0],[.235*t,-length,0],.038,8);
            plate(dark,t*.222,-length+.087,0,.171,.263,.161,.046);
          }
          ring(m.metal,0,-length,0,0,.248,.233,18);
          plate(enamel,0,-length-.017,.136,.631,.463,.162,.101,.032);
          plate(dark,0,-length-.042,.219,.451,.164,.018,.043);
          for(let j=-2;j<=2;j++)at(.084*j,-length-.03,.23,0,0,-.453,()=>{
            plate(m.yellow,0,0,0,.056,.139,.021);
          });
          pipe(m.metal,[0,-length-.198,0],[0,-length-.406,0],.066,10);
          ring(m.metal,.022,-length-.557,0,.111,.213,.138,19,1.177,4.889);
          ring(m.metal,.029,-length-.557,.013,.136,.179,.159,17,1.177,4.343);
          beam(m.metal,[.161,-length-.611,0],[.148,-length-.431,0],.053,.092,.009);
          pipe(m.metal,[.151,-length-.471,0],[.011,-length-.366,0],.012,6);
        });
        // Rotation about the local top pin, preserving the parent orientation.
        const rest=drop.quaternion.clone(),swing=new T.Quaternion(),axis=v(0,0,1);
        animate(t=>{
          swing.setFromAxisAngle(axis,.049*sin(t*1.987+s)+.023*sin(t*2.014+s));
          drop.quaternion.copy(rest).multiply(swing);
        });
      });
    }
  }
  deck();
  shell();
  fittings();
  banks();
  serviceDeck();
  gantry(-1,variant===2?-6.412:-7.35,.12);
  gantry(1,variant===2?-17.362:-16.64,3.31);
  if(variant===0)intake();
  else if(variant===1)furnace();
  else containment();
  mill.flush(root,root.name);
  return root;
}



