import * as T from 'three';

// Metric fabrication for the orbital salvage cruiser. Build subassemblies
// in local work planes, then retain just one indexed buffer per material and joint.
const P = Math.PI, Q = P/2, TAU=P*2, sign=[-1,1], {sin,cos,hypot}=Math;
const v=(...p)=>new T.Vector3(...p);
class Mill {
  constructor() {
    this.buffers = new Map();
    this.plane = new T.Matrix4(); this.s=0;this.t=0;
  }
  batch(mat) {
    let b=this.buffers.get(mat);
    if(!b) this.buffers.set(mat,b={a:[],i:[]});
    return b;
  }
  vertex(b,x,y,z,nx,ny,nz,u,t) {
    const m=this.plane.elements;
    b.a.push(m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14],
             m[0]*nx+m[4]*ny+m[8]*nz,m[1]*nx+m[5]*ny+m[9]*nz,m[2]*nx+m[6]*ny+m[10]*nz,u*.5+this.s,t*.5+this.t);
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
export function createExterior(m) {
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(49,1,.058,84);
  scene.background=new T.Color(0x000103);
  scene.environmentIntensity=.165;
  const root=new T.Group();
  root.name='ORPHEUS / interstellar salvage carrier';
  scene.add(root);
  const mill=new Mill();
  let seed=90211;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  function at(x,y,z,rx,ry,rz,fn) {
    const old=mill.plane;
    mill.plane=old.clone().multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz,'YXZ')).setPosition(x,y,z));
    fn();
    mill.plane=old;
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
  const blink=new T.MeshBasicMaterial({color:0xff2409});
  const lamp=new T.MeshBasicMaterial({color:new T.Color(1.61,1.76,1.64)});
  const shades=[m.white,steel,m.metal,m.paint,m.rust,dark];
  const pick=()=>shades[Math.floor(random()*shades.length)];
  // Keel stations are [longitudinal, waterline, beam radius, depth radius].
  function hull(mat,stations) {
    const b=mill.batch(mat);
    let last=null;
    for(const [x,y,w,h] of stations){
      const points=[[-1,-.46],[-1,.47],[-.59,.91],[-.33,1],[.33,1],[.59,.91],[1,.47],[1,-.46],[.55,-.91],[.31,-1],[-.31,-1],[-.55,-.91]].map(([a,b])=>[x,y+b*h,a*w]);
      if(last)bridge(b,last,points);else face(b,points.slice().reverse());
      last=points;
    }
    face(b,last);
  }
  function skin(x,y,z,w,h,rows,cols,light=true) {
    for(let i=0;i<rows;i++)for(let j=0;j<cols;j++) {
      const W=w/cols,H=h/rows;
      const X=x+(j-(cols-1)*.5)*W,Y=y+(i-(rows-1)*.5)*H;
      const th=.024+random()*.081;
      plate(pick(),X,Y,z+th*.5,W-.026,H-.026,th,Math.min(.044,W*.15),.004);
      if(random()<.31) {
        plate(m.black,X,Y+.091*H,z+th+.021,W*.68,H*.32,.05,.015);
        for(let k=-1;k<=1;k++)plate(m.metal,X+k*W*.21,Y+.09*H,z+th+.046,W*.041,H*.27,.021);
      } else if(light&&random()<.57){
        for(let k=0;k<3;k++)plate(random()>.25?lamp:m.black,X+(k-1)*W*.19,Y-.13*H,z+th+.012,.053,.028,.009);
      }
    }
  }
  function conduit(x0,x1,y,z,r,mat=m.pipe) {
    pipe(mat,[x0,y,z],[x1,y,z],r,10);
    const n=Math.ceil((x1-x0)/1.16);
    for(let i=0;i<=n;i++) {
      const x=x0+(x1-x0)*i/n;
      pipe(i%2?dark:m.metal,[x-.058,y,z],[x+.058,y,z],r*1.23,8);
    }
  }
  function mast(x,y,z,h,r=.051) {
    pipe(m.pipe,[x,y,z],[x,y+h,z],r,7);
    pipe(steel,[x,y,z],[x,y+.28*h,z],r*2.45,8);
    plate(silver,x,y+h*.671,z,r*2.67,.176,r*2.67,.023);
    plate(blink,x,y+h,z,.063,.067,.063);
    for(const t of sign)beam(m.metal,[x,y+.672*h,z],[x+t*.186,y,z+t*.12],.021);
  }
  function stripe(x,y,z,width,number){
    for(let i=0;i<number;i++) {
      const X=x+width*(i/(number-1)-.5);
      plate(i%6===1?m.amber:random()>.31?lamp:m.black,X,y,z,.047,.021,.011);
    }
  }
  // Command spine, ore holds, ballast and lateral trusses.
  hull(dark,[[-14.01,.298,.584,.791],[-13.02,.174,1.438,1.252],[-10.92,.225,1.896,1.631],[-8.286,.142,1.717,1.356],[-6.4,0,1.62,1.501],[-3.617,0,1.69,1.521],[-2.701,0,1.193,.997],[6.45,0,1.191,1.024],[8.69,0,2.014,1.631],[10.64,0,1.747,1.71]]);
  hull(m.white,[[-14.42,.667,.661,.327],[-13.224,.852,1.151,.583],[-11.18,1.037,1.737,.764],[-9.62,1.023,1.84,.739],[-8.31,1.09,1.58,.389]]);
  hull(m.paint,[[-13.107,-.676,1.215,.39],[-11.19,-.681,1.533,.791],[-9.44,-.744,1.546,.681],[-8.41,-.553,1.22,.461]]);
  hull(steel,[[-11.271,1.43,1.33,.39],[-9.91,1.981,1.175,.71],[-8.632,2.209,.826,.725],[-7.83,1.71,.63,.51]]);
  hull(silver,[[-10.78,2.68,.717,.184],[-9.674,2.706,1.326,.325],[-8.461,2.738,1.186,.292],[-7.917,2.731,.819,.114]]);
  for(let i=0;i<8;i++)mast(-9.743+i*.203,2.84,-.36+random()*.731,.502+random()*1.876,.035);
  for(let i=0;i<3;i++) {
    const z=(i-1)*.41;
    pipe(m.metal,[-14,.51,z],[-14.68-i*.397,.51,z],.052);
    pipe(m.pipe,[-14,1.057,z],[-15.59+i*.329,1.057,z],.032);
  }
  for(const s of sign)at(0,0,0,0,s===1?0:P,0,()=>{
    plate(steel,-10.757*s,.174,1.781,3.76,1.716,.477,.36,.061);
    plate(m.black,-10.69*s,.294,2.041,3.35,.226,.154,.041);
    stripe(-10.69*s,.303,2.123,3.127,27);
    skin(-10.692*s,.731,2.018,3.25,.479,1,6);
    skin(-10.692*s,-.298,2.018,3.363,.839,2,9);
    plate(m.red,-12.383*s,-.011,1.928,.398,1.027,.292,.086,.029);
    plate(steel,-9.631*s,2.311,1.051,2.44,.604,.277,.142,.027);
    plate(m.glass,-9.512*s,2.473,1.228,2.091,.207,.136,.064);
    stripe(-9.566*s,2.494,1.314,1.936,21);
    plate(m.white,-9.412*s,2.638,1.15,2.166,.116,.443,.031);
    for(let i=0;i<6;i++){
      const X=(-12.13+i*.569)*s;
      beam(m.metal,[X,-.46,2.095],[X+s*.33,-1.784,1.217],.158,.129,.033);
      plate(m.black,X+.19*s,-1.612,1.261,.317,.827,.387,.076);
      plate(pick(),X+.19*s,-1.627,1.44,.27,.692,.127,.055);
    }
    for(let i=0;i<5;i++) {
      const X=(-6.211+i*.936)*s;
      beam(m.metal,[X,-1.173,1.153],[X,-1.798,.329],.207,.231,.035);
      plate(steel,X,-1.678,.337,.811,.506,.924,.092,.032);
    }
    for(const t of sign){
      const y=t*1.235;
      conduit(-3.75,3.75,y,1.045,.149,m.rust);
      conduit(-3.66,3.66,y+t*.149,.763,.068,silver);
      for(let i=0;i<9;i++){
        const x=-3.471+i*.781;
        beam(m.metal,[x,y,1.044],[x+.807,.084*t,1.296],.071,.093,.012);
        beam(steel,[x+.78,y,1.044],[x,.084*t,1.296],.051,.041);
        plate(m.dark,x,y,1.057,.103,.43,.454,.039);
      }
    }
    conduit(-3.662,3.662,.073,1.312,.117,m.pipe);
    for(let i=0;i<5;i++){
      const X=(-1.734+i*.928)*s;
      plate(steel,X,.02,1.103,.839,1.607,.367,.145,.039);
      for(let j=0;j<3;j++)plate(pick(),X,.231+j*.215,1.31,.687,.181,.064,.031);
      plate(m.black,X,-.422,1.381,.672,.425,.054,.069);
      stripe(X,-.423,1.427,.514,5);
    }
    for(let i=0;i<6;i++){
      const X=(4.207+i*.847)*s;
      plate(dark,X,.021,1.558,.802,2.374,.788,.145,.073);
      plate(i%3?m.white:m.rust,X,.327,1.97,.701,1.341,.279,.166,.038);
      plate(steel,X,-.72,1.913,.711,.774,.257,.123,.044);
      plate(m.black,X,.486,2.138,.501,.644,.143,.074);
      for(let j=0;j<4;j++)plate(m.metal,X,.273+j*.134,2.221,.441,.067,.039);
      plate(i%2?m.warning:lamp,X,-.848,2.076,.337,.038,.036);
    }
    for(let j=0;j<3;j++) {
      const X=6.621*s;
      pipe(j===1?m.rust:m.pipe,[X-2.837,-1.41,.758+j*.372],[X+2.837,-1.41,.758+j*.372],.146,10);
    }
    for(let i=0;i<7;i++) {
      const X=(3.727+i*.923)*s;
      plate(steel,X,1.279,1.262,.684,.693,.931,.098,.023);
      plate(i%3?m.white:m.red,X,1.616,1.252,.593,.164,.676,.048);
    }
  });
  // Docking collar, retraction jaws and staggered pressure hatches.
  for(const s of sign)at(-5.843,0,s*1.667,0,s===1?0:P,0,()=>{
    plate(steel,0,0,-.116,4.894,2.752,.698,.293,.077);
    plate(dark,0,.23,.251,4.54,2.274,.261,.184,.039);
    plate(m.white,0,1.048,.427,4.006,.687,.187,.093,.039);
    plate(dark,0,1.032,.521,3.731,.502,.027,.03);
    const runes=[
      [[0,1],[0,5],[1,6],[3,6],[4,5],[4,1],[3,0],[1,0],[0,1]],
      [[0,0],[0,6],[3,6],[4,5],[4,4],[3,3],[0,3],[1.71,3],[4,0]],
      [[0,0],[0,6],[3,6],[4,5],[4,4],[3,3],[0,3]],
      [[0,0],[0,6],null,[0,3],[4,3],null,[4,6],[4,0]],
      [[4,6],[0,6],[0,0],[4,0],null,[0,3],[3,3]],
      [[0,6],[0,1],[1,0],[3,0],[4,1],[4,6]],
      [[4,6],[1,6],[0,5],[0,4],[1,3],[3,3],[4,2],[4,1],[3,0],[0,0]]
    ];
    runes.forEach((r,j)=>{
      const point=p=>[(j-3)*.478+(p[0]-2)*.061,.854+p[1]*.061,.549];
      for(let k=1;k<r.length;k++)if(r[k]&&r[k-1])beam(m.white,point(r[k-1]),point(r[k]),.047,.047);
    });
    for(const t of sign){
      skin(t*1.625,-.167,.371,1.114,1.478,3,3);
      stripe(1.5*t,.677,.429,1.17,11);
      plate(m.red,t*2.167,.623,.385,.242,1.05,.176,.027);
      plate(dark,t*.957,-.205,.413,.169,1.298,.133,.043);
      plate(lamp,t*.957,-.201,.486,.043,.906,.019,.02);
      pipe(m.pipe,[t*.768,-.963,.274],[t*2.158,-.963,.274],.099);
      for(let j=0;j<4;j++)plate(m.metal,t*(.864+j*.349),-.96,.292,.071,.256,.267,.03);
    }
    at(0,-.216,.457,0,0,0,()=>{
      ring(m.black,0,0,0,0,.727,.292,24);
      ring(silver,0,0,.126,.593,.747,.227,36);
      ring(m.brass,0,0,.242,.595,.645,.074,36);
      ring(m.black,0,0,.237,.545,.597,.063,36);
      ring(m.glass,0,0,.148,0,.541,.02,36);
      bolts(0,0,.246,.686,24,.029,dark);
      for(let i=0;i<8;i++)at(0,0,0,0,0,i*P/4,()=>{
        plate(steel,0,.701,.279,.26,.15,.089,.026,.011);
        plate(i%3?m.amber:m.warning,0,.712,.333,.144,.038,.029);
        beam(dark,[.083,.031,.198],[.276,.456,.198],.062,.055);
      });
      ring(m.red,0,0,.208,0,.149,.072,8);
      ring(dark,0,0,.246,0,.122,.034,8);
      ring(m.warning,0,0,.264,.059,.074,.011,12);
    });
  });
  function dock(x,R,num) {
    at(x,0,0,0,Q,0,()=>{
      ring(steel,0,0,0,1.03,1.915,.887,24);
      ring(m.black,0,0,0,R-.367,R,.701,56);
      for(const t of sign){
        ring(m.metal,0,0,.314*t,R-.399,R+.096,.196,56);
        ring(m.black,0,0,.421*t,R-.238,R-.049,.05,56);
      }
      const n=28;
      for(let j=0;j<n;j++){
        const a=TAU*j/n;
        ring(j%5?m.white:m.red,0,0,0,R-.011,R+.162,.759,3,a,.209);
        at(0,0,0,0,0,a+.105,()=>{
          plate(m.black,R+.175,0,0,.046,.539,.626);
          plate(steel,R+.208,0,.119,.04,.484,.233);
          if(j%4===1)plate(m.amber,R+.216,0,-.131,.05,.298,.041);
          for(const t of sign)plate(lamp,R-.149,0,.453*t,.044,.308,.027);
          if(j%4===0) {
            plate(steel,(R+1.3)*.5,0,0,R-1.362,.371,.606,.092,.037);
            for(const t of sign) {
              beam(m.metal,[1.601,.079*t,.322],[R-.291,.762*t,.277],.092,.101);
              plate(m.red,R-.673,.13*t,.291,.555,.088,.084);
            }
            plate(dark,R+.184,0,0,.441,.471,.905,.092,.039);
            plate(num?steel:m.rust,R+.463,0,0,.192,.362,.764,.042);
            plate(blink,R+.578,0,0,.082,.112,.097);
          }
        });
      }
    });
  }
  dock(-2.427,3.286,0);dock(2.831,3.977,1);
  // Folded black-body radiators and load-bearing cooling ribs.
  for(const s of sign)for(let i=0;i<3;i++){
    const X=4.353+i*.932,H=4.327+i*.746;
    at(X,0,.52*s,.32*s,0,-.213,()=>{
      plate(dark,0,H*.589,0,.861,H*.817,.17,.111,.019);
      for(const t of sign){
        plate(m.pipe,t*.376,H*.59,0,.063,H*.857,.22,.017);
        for(let j=0;j<12;j++)plate(j%4?m.glass:m.paint,0,H*(.231+j*.064),.104*t,.638,H*.055,.053,.019);
      }
      for(let j=0;j<3;j++)plate(m.metal,0,H*(.36+j*.257),0,.97,.106,.291,.024);
      plate(m.white,0,H,0,.86,.227,.24,.039);
      plate(blink,0,H+.131,0,.127,.072,.081);
      plate(dark,0,-H*.44,0,.838,H*.493,.207,.136);
      for(let j=0;j<9;j++)plate(j%3?m.glass:m.rust,0,-H*(.27+j*.049),.117*s,.677,H*.039,.051);
    });
  }
  for(const t of sign)for(const s of sign){
    const y=t*1.159,z=s*1.473;
    beam(steel,[7.153,.557*t,1.093*s],[10.687,y,z],.635,.727,.126);
    at(10.142,y,z,0,Q,0,()=>{
      ring(dark,0,0,0,0,1.123,3.926,32);
      ring(m.metal,0,0,.182,0,1.217,1.921,32);
      for(let j=0;j<13;j++){
        const a=j*TAU/13;
        ring(j%4?m.white:m.rust,0,0,.011,1.189,1.329,1.673,4,a,.423);
        ring(dark,0,0,.023,1.31,1.348,.841,4,a+.092,.237);
        at(0,0,0,0,0,a+.211,()=>{
          pipe(m.pipe,[1.304,0,-.941],[1.304,0,-1.682],.075,8);
          beam(steel,[1.287,0,1.071],[.966,0,1.907],.098,.129);
        });
      }
      for(const t of sign)ring(steel,0,0,t*.916,1.056,1.372,.146,32);
      ring(m.red,0,0,-1.259,.936,1.236,.397,28);
      ring(m.black,0,0,1.864,0,1.03,.573,36);
      ring(m.brass,0,0,2.078,.837,1.14,.164,36);
      ring(silver,0,0,2.221,.823,1.062,.302,36);
      ring(m.black,0,0,2.349,.827,.998,.206,36);
      ring(m.cyan,0,0,2.153,0,.818,.051,36);
      ring(m.glass,0,0,2.237,0,.746,.069,36);
      ring(m.cyan,0,0,2.303,0,.461,.104,32);
      ring(lamp,0,0,2.383,0,.36,.114,24);
      for(let j=0;j<18;j++) {
        const a=j*TAU/18;
        ring(j%3?m.metal:m.paint,0,0,2.494,.876,1.088,.347,2,a,.291);
      }
      for(let i=0;i<3;i++)ring(m.metal,0,0,1.353+i*.136,.984,1.172,.047,32);
    });
  }
  for(const s of sign) {
    plate(dark,10.331,0,s*2.821,4.109,.841,.306,.194,.041);
    plate(m.red,10.428,0,s*2.975,3.654,.452,.216,.096,.036);
    for(let i=0;i<7;i++)plate(i%4?m.black:m.amber,9.441+i*.321,0,s*3.097,.156,.343,.085);
    for(let k=0;k<5;k++)mast(8.01+k*.369,1.68,.829*s,.641+random()*1.843,.033);
    for(const t of sign){
      const z=1.183*s;
      beam(steel,[3.943,.982*t,z],[8.796,2.627*t,z],.216,.181,.024);
      pipe(m.brass,[6.682,1.697*t,z],[8.785,2.792*t,z],.053,8);
    }
  }
  // Service decks, ribbed retention straps, drain manifolds and exposed conduits.
  // Their size relative to the airlock is a distance cue in the final shot.
  for(const s of sign)at(0,0,0,0,s===1?0:P,0,()=>{
    // Break up the hull with several lengths of retrofitted insulation.
    for(let j=0;j<4;j++) {
      const x=(-12.871+j*1.162)*s;
      const z=[1.242,1.711,1.92,1.75][j];
      for(let i=0;i<5;i++) {
        const X=x+(.224*i-.447)*s;
        const H=.071+.152*random();
        plate(pick(),X,1.116,z-.42,.201,H+.21,.601,.03);
        plate(steel,X,1.237+H*.5,z-.173,.168,H*.56,.249,.024);
        if(random()>.46)plate(m.black,X,1.262+H*.53,z-.029,.083,.041,.051,.009);
      }
    }
    for(let i=0;i<6;i++){
      const X=(-12.211+i*.609)*s;
      at(X,-.803,1.932,-.477,0,0,()=>{
        plate(dark,0,0,0,.564,.53,.16,.074,.012);
        for(let j=0;j<6;j++)plate(m.metal,0,j*.071-.177,.091,.408,.026,.07);
        plate(i%3?m.paint:m.yellow,0,-.267,.052,.507,.052,.061);
      });
    }
    plate(m.black,-10.621*s,.097,2.094,3.414,.091,.069);
    pipe(m.brass,[s*-12.389,.104,2.113],[s*-8.927,.104,2.113],.027,7);
    for(let j=0;j<24;j++) {
      const X=(-12.41+j*.157)*s;
      plate(m.metal,X,.097,2.123,.021,.113,.048);
      plate(m.metal,X,.419,2.132,.032,.071,.032);
      if(j%4!==0)plate(j%3?m.glass:lamp,X,-.711,2.091,.043,.021,.038);
    }
    for(let j=0;j<2;j++) {
      const X=(-12.844+4.742*j)*s;
      ring(steel,X,.018,1.809,.176,.287,.203,12);
      ring(dark,X,.018,1.862,0,.183,.151,12);
      ring(m.black,X,.018,1.962,.032,.113,.063,12);
      bolts(X,.018,1.924,.221,8,.024);
    }
    for(const t of sign){
      for(let i=0;i<12;i++) {
        const X=(-7.872+i*.365)*s, H=.127+random()*.234;
        plate(pick(),X,t*1.283,1.525,.333,H,.687,.042,.019);
        plate(steel,X,t*(1.299+H*.51),1.491,.217,.064,.402,.02);
        if(i%3===2)plate(m.yellow,X,t*1.34,1.88,.174,.092,.026);
      }
      const Z=t===1?.019:.36;
      for(let i=0;i<5;i++){
        const x=-7.87+.873*i;
        const H=.36*random()+.23;
        plate(steel,x*s,t*1.408,Z+.36,.824,H,.63,.096,.034);
        plate(pick(),x*s,t*(1.477+H*.462),Z+.36,.733,.136,.454,.033);
        for(let k=0;k<4;k++)plate(dark,(x-.238+.156*k)*s,t*(1.563+H*.462),Z+.36,.053,.079,.41);
      }
    }
    for(const x of [-8.274,-3.52])for(let k=0;k<4;k++){
      const Z=.665+.239*k;
      hose(k%2?m.rust:m.metal,[[x*s,1.219,Z],[x*s+.346,1.551,Z],[x*s+.911,1.607,Z],[x*s+1.511,1.34,Z]],.051,9,7);
    }
    // Opaque thermal shields and cable runs on the upper and lower spine.
    for(const t of sign){
      for(let i=0;i<6;i++){
        const x=(-1.719+i*.71)*s;
        plate(pick(),x,t*1.107,.479,.689,.464,.993,.054,.022);
        plate(dark,x,t*1.393,.466,.62,.153,.79,.031);
        for(let k=0;k<4;k++)plate(pick(),x,t*1.482,k*.192+.184,.556,.073,.126,.027);
      }
      pipe(m.pipe,[-2.23,t*1.086,1.337],[2.816,t*1.086,1.337],.041,7);
      pipe(m.pipe,[-2.23,t*.986,1.361],[2.816,t*.986,1.361],.034,7);
      for(let i=0;i<19;i++)plate(steel,-2.183+i*.274,t*1.051,1.362,.052,.261,.138,.017);
    }
    for(let i=0;i<6;i++){
      const x=(4.206+i*.847)*s;
      plate(dark,x,-.413,2.097,.601,.441,.143,.057);
      for(let k=0;k<3;k++){
        plate(k===0?m.rust:steel,x+(k-1)*.15,-.423,2.186,.126,.287,.05,.031);
        plate(silver,x+(k-1)*.15,-.473,2.209,.086,.046,.031);
      }
      for(const t of sign){
        pipe(m.brass,[x+.351*t,-.981,2.116],[x+.351*t,1.03,2.116],.026,6);
        plate(m.black,x+t*.272,.035,2.148,.077,.198,.099);
      }
      stripe(x,-1.036,2.095,.426,5);
    }
    for(let i=0;i<16;i++){
      plate(m.black,(8.568+i*.221)*s,.283,3.061,.193,.16,.147,.023);
      plate(i%3?steel:m.white,(8.568+i*.221)*s,.28,3.137,.142,.108,.047,.02);
      if(i%3!==1)plate(lamp,(8.568+i*.221)*s,-.291,3.109,.054,.022,.041);
    }
  });
  for(const [X,R] of [[-2.427,3.286],[2.831,3.977]])at(X,0,0,0,Q,0,()=>{
    for(let i=0;i<28;i++)at(0,0,0,0,0,i*TAU/28+.106,()=>{
      for(const t of sign){
        plate(i%3?m.metal:m.brass,R+.156,t*.261,0,.151,.044,.853,.011);
        plate(m.black,R-.22,t*.181,.418,.348,.047,.053);
        plate(m.black,R-.22,t*.181,-.418,.348,.047,.053);
      }
      for(let j=0;j<5;j++){
        plate(i%4?steel:dark,R+.232,(j-2)*.081,.133,.049,.046,.151);
      }
      if(i%4===1)plate(m.yellow,R+.213,.03,.286,.029,.364,.056);
      if(i%7===2)plate(lamp,R+.258,-.109,-.106,.036,.18,.051);
    });
  });
  for(const s of sign)for(const t of sign)at(10.142,t*1.159,s*1.473,0,Q,0,()=>{
    for(let j=0;j<13;j++)at(0,0,0,0,0,j*TAU/13+.211,()=>{
      for(let p=0;p<4;p++)plate(m.metal,1.358,0,p*.173-.244,.051,.377,.068);
      for(const h of sign){
        plate(h===1?m.white:m.rust,1.335,h*.227,0,.061,.043,1.533);
        plate(m.brass,1.134,h*.168,1.762,.066,.133,.277);
      }
      if(j%3===1)plate(m.amber,1.387,0,-.608,.041,.109,.072);
    });
  });
  mill.flush(root,'ORPHEUS / pressure hull');
  // Space is evaluated per ray, independent of the ship's physical scale.
  // A shallow illuminated limb sits above layers of sheared, turbulent cloud.
  const destination=v(18.71,8.82,21.76);
  const F=destination.clone().normalize().negate(),R=F.clone().cross(v(0,1,0)).normalize(),U=R.clone().cross(F).normalize();
  const center=F.clone().addScaledVector(R,.347).addScaledVector(U,-1.013).normalize();
  const sunDir=F.clone().multiplyScalar(.831).addScaledVector(U,.396).addScaledVector(R,-.671).normalize();
  const skyMat=new T.ShaderMaterial({
    depthWrite:false,uniforms:{camWorld:{value:cam.matrixWorld},projectionInv:{value:cam.projectionMatrixInverse},planet:{value:center},sunDir:{value:sunDir}},
    vertexShader:`varying vec3 ray; uniform mat4 camWorld,projectionInv;
    void main(){
      ray=mat3(camWorld)*(projectionInv*vec4(position.xy,1.,1.)).xyz;
      gl_Position=vec4(position.xy,1.,1.);
    }`,
    fragmentShader:`
    varying vec3 ray;uniform vec3 planet,sunDir;
    float hash(vec2 x){
      vec3 v=fract(x.xyx*vec3(.1031,.103,.0973));
      v+=dot(v,v.yzx+33.33);
      return fract((v.x+v.y)*v.z);
    }
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                 mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
    }
    float fbm(vec2 p){
      float l=0.,k=.512;
      for(int i=0;i<6;i++){
        l+=k*noise(p);
        p=mat2(1.615,-1.243,1.243,1.615)*p+vec2(.43,54.11);k*=.493;
      }
      return l;
    }
    float stars(vec2 uv,float cutoff){
      vec2 grid=floor(uv);
      float q=hash(grid);
      vec2 delta=fract(uv)-(.19+.62*vec2(hash(grid+1.36),hash(grid+7.812)));
      float r=length(delta);
      float width=max(fwidth(uv.x),fwidth(uv.y));
      float size=clamp(.57*width,.044,.168);
      return smoothstep(cutoff,1.,q)*(1.-smoothstep(0.,size,r));
    }
    void main(){
      vec3 d=normalize(ray);
      vec2 uv=d.xy/(1.-d.z);
      vec3 col=vec3(.00037,.00049,.00065);
      float milky=pow(max(0.,1.-abs(dot(d,normalize(vec3(-.47,1.,.11))))),6.);
      col+=vec3(.0037,.005,.0077)*milky*pow(fbm(uv*7.712),2.);
      float star=stars(uv*115.7,.918)+.33*stars(uv*237.81,.877)+3.2*stars(uv*58.89,.969);
      col+=star*vec3(.94,1.,1.061);
      float rad=.788,ct=dot(planet,d);
      float disc=ct*ct+rad*rad-1.;
      float sep=ct-sqrt(1.-rad*rad);
      float phase=clamp(.54+dot(d,sunDir)*.65,0.,1.);
      vec3 glow=vec3(.237,.591,.998)*phase;
      col+=glow*(.069*exp(-abs(sep)*36.)+.216*exp(-abs(sep)*188.));
      if(disc>0.&&ct>0.){
        vec3 N=normalize(d*(ct-sqrt(disc))-planet);
        float mu=max(0.,dot(N,-d));
        float sun=dot(N,sunDir);
        vec2 q=vec2(atan(N.x,N.y),asin(clamp(N.z,-1.,1.)));
        q.y+=.034*sin(q.x*6.+q.y*9.)+.019*sin(q.x*11.-q.y*17.);
        vec2 axis=vec2(.932,-.36);
        q=mat2(axis.x,axis.y,-axis.y,axis.x)*q;
        vec2 wind=q*vec2(5.9,14.63);
        float storm=fbm(q*21.);
        vec2 flow=vec2(fbm(wind),fbm(wind+47.71))-.5;
        vec2 u=wind+1.6*flow+.347*storm;
        float bands=fbm(u*vec2(3.1,8.82)+.18*flow);
        float cloudA=fbm(u*4.47+bands*.521);
        float cloudB=fbm(u*4.47+bands*.521+vec2(.018,-.084));
        float clouds=smoothstep(.34,.702,.54*cloudA+.32*bands+.14*fbm(q*287.));
        vec3 surface=mix(vec3(.027,.089,.157),vec3(.619,.746,.801),clouds);
        surface+=vec3(.319,.292,.221)*max(.0,storm-.44);
        surface*=clamp(1.+2.3*(cloudA-cloudB),.61,1.21);
        vec3 day=surface*(.013+1.19*pow(max(0.,sun),.773));
        float lit=smoothstep(-.29,.41,sun);
        day+=vec3(.013,.084,.193)*lit*(1.-mu);
        day+=glow*exp(-mu*4.31)*(.215+.88*lit);
        col=day;
      }
      col+=vec3(.66,.908,1.)*exp(-abs(sep)*833.)*phase;
      gl_FragColor=vec4(col+(.0007*hash(gl_FragCoord.xy)-.00035),1.);
    }`
  });
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),skyMat);
  sky.frustumCulled=false;sky.renderOrder=99;scene.add(sky);
  const key=new T.DirectionalLight(0xffe9d4,4.67);
  key.position.copy(sunDir).multiplyScalar(24);
  key.castShadow=true;
  Object.assign(key.shadow.camera,{near:.17,far:53,left:-16,right:16,top:11,bottom:-11});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(2048,2048);
  key.shadow.normalBias=.016;key.shadow.bias=-.00019;
  key.shadow.autoUpdate=false;key.shadow.needsUpdate=true;
  scene.add(key,key.target);
  const bounce=new T.DirectionalLight(0x9fcefb,.724);
  bounce.position.set(-.23,-.76,1);scene.add(bounce);
  const glow=new T.PointLight(0x81c8de,2.16,4);
  glow.position.set(-6.96,1.76,3.392);scene.add(glow);
  const aft=new T.PointLight(0x59bdff,7.91,6.1);
  aft.position.set(13.47,.11,0);scene.add(aft);
  // Ghost image of the ion exhaust. The luminous disk attenuates when the
  // camera passes the side of the nozzle. Housings still occlude the source.
  const engineTime={value:0};
  const driveMat=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{burn:engineTime},
    vertexShader:`varying vec2 p;varying float facing;
      void main(){
        vec3 c=(modelMatrix*vec4(0.,0.,0.,1.)).xyz;
        facing=smoothstep(-.083,.49,normalize(cameraPosition-c).x);
        vec4 eye=viewMatrix*vec4(c,1.);
        p=position.xy;
        eye.xy+=p;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`varying vec2 p;varying float facing;uniform float burn;
      void main(){
        float d=length(p);
        float a=(.824*exp(-d*d*6.13)+.159*exp(-d*d*1.82))*(1.-smoothstep(1.1,1.84,d));
        float streak=.055*exp(-abs(p.y)*32.-abs(p.x)*2.1);
        gl_FragColor=vec4(.13,.74,1.,(a+streak)*burn*facing);
      }`
  });
  const flareGeo=new T.PlaneGeometry(3.77,3.77);
  for(const s of sign)for(const t of sign) {
    const flare=new T.Mesh(flareGeo,driveMat);
    flare.position.set(12.946,t*1.159,s*1.473);
    scene.add(flare);
  }
  // Frozen shrapnel around the damaged port. Irregular silhouettes assembled
  // from the same alloys as the ship, all instanced in a single draw.
  const shards=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),m.metal,186);
  const data=[],dummy=new T.Object3D();
  for(let i=0;i<shards.count;i++){
    const a=random()*TAU,r=4.73+random()*5.75,k=.013+.098*random()**3;
    data.push([(random()-.62)*31,cos(a)*r,sin(a)*r,k,random()*.3,random()*6.28]);
  }
  shards.frustumCulled=false;
  scene.add(shards);
  function debris(t){
    engineTime.value=1.24+.081*sin(t*5.63)+.046*sin(t*8.193);
    for(let i=0;i<data.length;i++){
      const [x,y,z,k,s,a]=data[i];
      dummy.position.set(x+t*.02,y+sin(t*.116+a)*.263,z+cos(t*.143+a)*.361);
      dummy.scale.set(k*(1+.318*sin(a)),k*.413,k*.25);
      dummy.rotation.set(a+s*t,a*.34-s*t,a+.134*t);
      dummy.updateMatrix();shards.setMatrixAt(i,dummy.matrix);
    }
    shards.instanceMatrix.needsUpdate=true;
  }
  const aim=v();
  function update(t) {
    t=Math.max(0,t);debris(t);
    const a=Math.min(1,t/15),q=1-Math.pow(1-a,3.087),u=Math.min(t/8,1);
    const reveal=u*u*(3-2*u), drift=Math.max(0,t-15);
    const aspect=window.innerWidth/window.innerHeight;
    const d=1+Math.max(0,1.749/aspect-1)*.823;
    cam.position.set(-5.842+24.552*Math.pow(q,1.617),-.157+8.977*q*q+.549*sin(P*q),3.85+17.91*q);
    cam.position.multiplyScalar(1+(d-1)*reveal);
    cam.position.x+=.168*sin(drift*.086);
    cam.position.y+=.212*sin(drift*.056);
    aim.set(-5.842*(1-reveal),-.127+.877*sin(q*P),2.21*(1-reveal));
    cam.lookAt(aim);cam.rotateZ(.153*reveal-.114*sin(q*P)+.007*sin(t*.31));
    cam.fov=47.52+7.38*(1-reveal)+.98*sin(q*P);
    cam.aspect=aspect;cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[8]-=.232*reveal*Math.min(1,aspect);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();cam.updateMatrixWorld();
    blink.color.setRGB(.286+8.44*Math.pow(.5+.5*sin(3.71*t),12),.039,.006);
  }
  update(0);
  return {scene,cam,update};
}


