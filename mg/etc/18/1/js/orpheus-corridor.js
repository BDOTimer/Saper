import * as T from 'three';

// Pressure hull fabrication. These helpers append directly to material-specific
// index buffers. Distances, profile offsets and texture coordinates are metric.
const V = (x,y,z) => new T.Vector3(x,y,z);
const PI=Math.PI, TAU=2*PI, both=[-1,1];
const axes=[V(1,0,0),V(0,1,0),V(0,0,1)];
const Z=[axes[0],axes[1],axes[2]], X=[axes[2],axes[1],V(-1,0,0)],
      Y=[axes[0],V(0,0,-1),axes[1]], D=[axes[0],axes[2],V(0,-1,0)];
function outline(w,h,c) {
  w*=.5;h*=.5;
  if(!c)return [[-w,-h],[w,-h],[w,h],[-w,h]];
  c=Math.min(w*.965,h*.965,c);
  return [[-w+c,-h],[w-c,-h],[w,-h+c],[w,h-c],[w-c,h],[-w+c,h],[-w,h-c],[-w,-h+c]];
}
function fabricator(animate) {
 let book=new Map(), sx=1, z0=0,shiftU=0,shiftV=0,cosU=.5,sinU=0;
 const moving=[];
 function batch(mat) {
   let b=book.get(mat);
   if(!b){b={p:[],n:[],uv:[],i:[],motions:[]};book.set(mat,b);}
   return b;
 }
 function put(b,p,n,u,v) {
   const j=b.p.length/3;
   b.p.push(p.x*sx,p.y,p.z+z0);
   b.n.push(n.x*sx,n.y,n.z);
   b.uv.push(cosU*u-sinU*v+shiftU,sinU*u+cosU*v+shiftV);
   return j;
 }
 function tri(b,i,j,k) {
   if(sx===1)b.i.push(i,j,k);
   else b.i.push(i,k,j);
 }
 function quad(b,i,j,k,l) {tri(b,i,j,k);tri(b,i,k,l);}
 function face(b,pts) {
   const a=pts[0], q=pts[1].clone().sub(a), v=pts[2].clone().sub(a);
   const n=q.cross(v).normalize(), nx=Math.abs(n.x),ny=Math.abs(n.y),nz=Math.abs(n.z);
   const f=b.p.length/3;
   for(const p of pts) {
     if(ny>nx&&ny>nz)put(b,p,n,p.x*sx,-p.z-z0);
     else if(nz>nx)put(b,p,n,p.x*sx,p.y);
     else put(b,p,n,p.z+z0,p.y);
   }
   for(let j=1;j<pts.length-1;j++)tri(b,f,f+j,f+j+1);
 }
 function place(o,axes,p,t){
   return o.clone().addScaledVector(axes[0],p[0]).addScaledVector(axes[1],p[1]).addScaledVector(axes[2],t);
 }
 function wrap(b,P,Q) {
   for(let j=0;j<P.length;j++) {
     let k=(j+1)%P.length;
     face(b,[P[j],P[k],Q[k],Q[j]]);
   }
 }
 function plate(mat,axes,x,y,z,w,h,d,c=0,bevel=0,closed=true){
   const o=V(x,y,z), b=batch(mat), p=outline(w,h,c);
   const zback=-d*.5,zfront=d*.5;
   const e=Math.min(bevel,d*.48,w*.2,h*.2);
   let Q=p.map(q=>place(o,axes,q,zfront-e));
   if(d>0){
     const P=p.map(q=>place(o,axes,q,zback));
     wrap(b,P,Q);
     if(closed)face(b,P.reverse());
   }
   if(e>0){
     const R=outline(w-2*e,h-2*e,c?Math.max(.0001,c-e*.586):0).map(q=>place(o,axes,q,zfront));
     wrap(b,Q,R);Q=R;
   }
   face(b,Q);
 }
 function box(mat,x,y,z,w,h,d) { plate(mat,Z,x,y,z,w,h,d); }
 function frame(mat,axes,x,y,z,w,h,d,c,edge,bevel=.012) {
   const o=V(x,y,z), b=batch(mat), zz=d*.5;
   const profile=(inset,t)=>outline(w-2*inset,h-2*inset,c?Math.max(c-.586*inset,.001):0).map(q=>place(o,axes,q,t));
   const e=Math.min(bevel,.4*edge,.45*d);
   const a=profile(0,-zz), f=profile(0,zz-e), q=profile(edge,zz-e), r=profile(edge,-zz);
   wrap(b,a,f);
   if(e>0){
     const g=profile(e,zz), i=profile(edge-e,zz);wrap(b,f,g);wrap(b,g,i);wrap(b,i,q);
   }else wrap(b,f,q);
   wrap(b,q,r);
 }
 function beam(mat,a,b,w,h,preferred=axes[2],bevel=0) {
   const t=b.clone().sub(a), len=t.length(); t.normalize();
   let u=t.clone().cross(preferred).normalize();
   if(!u.lengthSq())u=t.clone().cross(axes[1]).normalize();
   const v=t.clone().cross(u);
   const o=a.clone().lerp(b,.5);
   plate(mat,[u,v,t],o.x,o.y,o.z,w,h,len,bevel);
 }
 function pipe(mat,points,r,n=10,cap=false,profile=null) {
   const b=batch(mat);
   let U,prev,dist=0;
   for(let j=0;j<points.length;j++){
     const p=points[j], t=points[Math.min(points.length-1,j+1)].clone().sub(points[Math.max(0,j-1)]).normalize();
     if(!U)U=t.clone().cross(Math.abs(t.x)>.8?axes[2]:axes[0]).normalize();
     else U.addScaledVector(t,-t.dot(U)).normalize();
     const W=t.clone().cross(U);
     const base=b.p.length/3,ring=[];
     if(j)dist+=p.distanceTo(points[j-1]);
     for(let i=0;i<=n;i++){
       let a=i/n*TAU;
       const radius=profile?r*profile(j/(points.length-1),a):r;
       const N=U.clone().multiplyScalar(Math.cos(a)).addScaledVector(W,Math.sin(a)), q=p.clone().addScaledVector(N,radius);
       put(b,q,N,r*a,dist);
       if(j&&i)quad(b,prev+i-1,prev+i,base+i,base+i-1);
       if(cap&&i<n)ring.push(q);
     }
     if(cap&&(j===0||j===points.length-1))face(b,j?ring:ring.reverse());
     prev=base;
   }
 }
 function rod(mat,a,b,r,n=10,cap=false) {pipe(mat,[a,b],r,n,cap);}
 function curve(mat,points,r,segments=18,n=6) {
   pipe(mat,new T.CatmullRomCurve3(points).getPoints(segments),r,n);
 }
 function ring(mat,plane,x,y,z,r,bore,n=24,sides=6) {
   const p=[], o=V(x,y,z);
   for(let j=0;j<=n;j++)p.push(place(o,plane,[r*Math.cos(TAU*j/n),r*Math.sin(TAU*j/n)],0));
   pipe(mat,p,bore,sides);
 }
 function rotorSurface(mat,sample,dx) {
   const b=batch(mat),length=6,pitch=2;
   for(let i=0;i<=length;i++)for(let j=0;j<=pitch;j++) {
     const u=i/length,v=j/pitch;
     const a=sample(u+.001,v,dx).sub(sample(u-.001,v,dx));
     const d=sample(u,v+.001,dx).sub(sample(u,v-.001,dx));
     const N=d.cross(a).normalize();
     if(dx)N.negate();
     const k=put(b,sample(u,v,dx),N,.594*u,.17*v);
     if(!i||!j)continue;
     if(dx)quad(b,k-pitch-2,k-1,k,k-pitch-1);
     else quad(b,k-pitch-2,k-pitch-1,k,k-1);
   }
 }
 function label(mat,x,y,z,w,h,row,column,plane=X) {
    const b=batch(mat),count=[2,4,8,4,4,4][row],base=b.p.length/3;
    const depth=row>3?.25:.125, center=row>3?.625+(row-4)*.25:(row+.5)*.125;
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
      const pt=place(V(x,y,z),plane,[u*w*.5,v*h*.5],0);
      put(b,pt,plane[2],2*(column+.5+u*sx*.495)/count,2*(1-center+.495*v*depth));
    }
    quad(b,base,base+1,base+2,base+3);
 }
 // Capture only the live subranges of a material batch. Wires swing from
 // their sockets, while the colony's extremities stay rooted to the wall.
 function animateSpan(kind,y,z,build) {
   if(!animate){build();return;}
   const initial=new Map();
   for(const b of book.values())initial.set(b,b.p.length);
   build();
   const phase=z0*.674+sx*4.29;
   for(const b of book.values()){
     const start=initial.get(b)||0, end=b.p.length;
     if(start===end)continue;
     const motion=new Float32Array(end-start);
     for(let i=start,j=0;i<end;i+=3,j+=3){
       const x=b.p[i]*sx,dy=b.p[i+1]-y,dz=b.p[i+2]-z0-z;
       if(kind==='wire'){
         const h=Math.max(0,-dy);
         motion[j]=h*sx*.033;motion[j+1]=h*.0012;motion[j+2]=h*.059;
       }else{
         const k=Math.exp(-dy*dy*2.6-dz*dz*4.2)*Math.max(0,Math.min(1,(2.56-x)*4.8));
         // Pull back the free ends that project furthest toward the player.
         // The rooted filaments stay flush with the grating.
         if(b.p[i+1]>.14)b.p[i]+=sx*.066*Math.min(1,Math.max(0,(2.324-x)*6));
         motion[j]=-sx*.036*k;motion[j+1]=dy*.071*k;motion[j+2]=dz*.145*k;
       }
     }
     b.motions.push({start,base:new Float32Array(b.p.slice(start,end)),motion,phase,kind});
   }
 }
 function bindMotion(a,spans) {
   if(!spans.length)return;
   a.setUsage(T.DynamicDrawUsage);
   animate(t=>{
     a.clearUpdateRanges();
     for(const {start,base,motion,phase,kind} of spans){
       const wire=kind==='wire';
       const wave=wire?Math.sin(t*2.55+phase)*.56+Math.sin(t*1.88-phase)*.36:
          .68*Math.sin(t*2.36+phase)+.31*Math.sin(t*4.72+phase*2);
       const sway=wire?Math.sin(t*2.65+phase*.87)*.51+Math.sin(1.792*t)*.26:wave;
       const rise=wire?wave*wave:wave;
       for(let j=0;j<base.length;j+=3){
          a.array[start+j]=base[j]+motion[j]*sway;
          a.array[start+j+1]=base[j+1]+motion[j+1]*rise;
          a.array[start+j+2]=base[j+2]+motion[j+2]*wave;
       }
       a.addUpdateRange(start,base.length);
     }
     a.needsUpdate=true;
   });
 }
 function end(scene,name) {
   let group=new T.Group(); group.name=name;
   for(const [mat,b] of book) {
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));
      bindMotion(g.attributes.position,b.motions);
      g.setAttribute('normal',new T.Float32BufferAttribute(b.n,3));
      g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));
      g.setIndex(b.i);g.computeBoundingSphere();
      const mesh=new T.Mesh(g,mat);mesh.name=name+' / '+mat.name;
      mesh.receiveShadow=true;mesh.castShadow=!mat.isMeshBasicMaterial;
      group.add(mesh);
   }
   for(const mesh of moving)group.add(mesh);
   moving.length=0;book.clear();scene.add(group);return group;
 }
 return {mirror:(x)=>sx=x,offset:(z)=>z0=z,jitter:(u,v,a=0,r=.5)=>{
   shiftU=u;shiftV=v;cosU=r*Math.cos(a);sinU=r*Math.sin(a);
 }, skin:(mat,pts)=>face(batch(mat),pts),rotorSurface,moving,box,beam,plate,frame,rod,curve,pipe,ring,label,animateSpan,end};
}


// In-world text stays on a single die-cut stencil sheet per deck.
function foundryStencils(section) {
 const c=document.createElement('canvas');
 c.width=1536;c.height=1536;
 const g=c.getContext('2d');g.scale(.75,.75);
 const ivory='#e1deca', signal='#f2aa52', red='#eb6844';
 function print(s,x,y,size,color=ivory,width=1800) {
   g.fillStyle=color;g.font='900 '+size+'px "Arial Black", Arial, sans-serif';
   g.fillText(s,x,y,width);
 }
 function bar(x,y,w,h,col=ivory) {g.fillStyle=col;g.fillRect(x,y,w,h);}
 for(let i=0;i<2;i++){
   g.save();g.translate(i*1024,0);
   print('D0'+(section*2+1),6,165,181,signal,244);
   print(['INTAKE','CRYONICS','THERMAL SHAFT','TRANSIT'][section],282,163,134,ivory,575);
   print('ORPHEUS    /    INDUSTRIAL CARRIER      •      DECK     0'+(section*2+1),286,219,31,ivory,667);
   g.save();g.translate(940,115);g.scale(i?-1:1,1);g.beginPath();
   g.moveTo(-60,18);g.lineTo(4,18);g.lineTo(4,53);g.lineTo(55,0);g.lineTo(4,-53);g.lineTo(4,-18);g.lineTo(-60,-18);g.closePath();g.fill();g.restore();
   g.restore();
 }
 for(let i=0;i<4;i++) {
   g.save();g.translate(i*512,256);
   const colour=i===1?red:signal;
   bar(8,18,490,11,colour);
   print(['PRESSURE SEAL','DANGER','SERVICE','ISOLATION'][i],6,114,90,colour,482);
   print(['KEEP CLEAR','HIGH VOLTAGE','MANIFOLD 03','NO ENTRY'][i],10,196,70,ivory,482);
   for(let j=0;j<16;j++)bar(8+j*31,217,17,13,colour);
   g.restore();
 }
 for(let i=0;i<8;i++){
   g.save();g.translate(i*256,512);
   print(String(i+1).padStart(2,'0'),6,193,222,ivory,236);bar(6,210,230,9,signal);
   g.restore();
 }
 for(let i=0;i<4;i++) {
   g.save();g.translate(i*512,768);
   print(['V - 03','LC 75','H₂O','N₂'][i],10,170,165,ivory,480);
   for(let j=0;j<48;j++)bar(10+j*10,190,(j*j+3*j+5)%8+1,28,ivory);
   g.restore();
 }
 let noise=17483;
 const rng=()=>((noise=Math.imul(1664525,noise)+1013904223>>>0)/4294967296);
 g.globalCompositeOperation='destination-out';
 for(let j=0;j<53000;j++){
   g.globalAlpha=.22+rng()*.77;
   g.fillRect(rng()*2048,rng()*1024,1+Math.pow(rng(),7)*17,rng()*2.8);
 }
 for(let j=0;j<330;j++){
   g.globalAlpha=.3+rng()*.68;
   const x=rng()*2048,y=rng()*1024;
   g.beginPath();g.moveTo(x,y);g.lineTo(x+20+rng()*41,y+1+rng()*72);g.lineWidth=rng()*3;g.stroke();
 }
 // The lower atlas contains baked-on deposits. Several layers of distinct
 // oil runs, salt and abraded fragments share the existing stencil batch.
 g.globalCompositeOperation='source-over';
 for(let k=0;k<4;k++){
   g.save();g.translate(k*512,1024);
   const c=k===1?'#847557':k===2?'#76848a':k===3?'#573126':'#141516';
   const dark=k===2?'#465250':'#181719';
   for(let j=0;j<92;j++){
     let x=rng()*487+12,y=9+39*rng(),w=.44+rng()**3*14;
     const len=k===2?23+251*rng()**3:16+441*rng()**2;
     g.fillStyle=j%4===0?dark:c;
     const a=.25+rng()*.66;
     for(let i=0;i<len;i+=3.3){
       x+=(rng()-.5)*2;w*=.967+rng()*.054;
       g.globalAlpha=a*(.82+.3*rng());
       g.fillRect(x-w*.5,y+i,w,4.83);
       if(rng()>.62)g.fillRect(x+(rng()-.5)*w*4,y+i,1.56,2.8);
     }
   }
   if(k===2)for(let j=0;j<13154;j++){
     // Salt and moisture collect near the rim of the observation panes.
     const q=rng()**2,side=rng()<.5;
     const x=side?9+237*q:501-237*q;
     const y=13+rng()*486;
     const r=.5+(1-q)*rng()**2*4;
     g.globalAlpha=.23+rng()*.574;
     g.fillStyle=rng()<.073?'#b6bab5':'#566162';
     g.fillRect(x,y,r*.734,r);
   }
   g.translate(0,512);
   for(let i=0;i<27;i++){
     const X=85+346*rng(),Y=126+260*rng(),L=Math.min(490-X,27+184*rng());
     g.fillStyle=i%5===0?c:k===2?'#525b59':'#343632';
     const tilt=1.34*rng()-.67;
     let y=0;
     for(let j=0;j<L;j++){
       y+=tilt+rng()-.5;
       for(let a=0;a<6;a++){
         g.globalAlpha=.27+.62*rng();
         g.fillRect(X+j+(rng()-.5)*3,Y+y+(rng()-.5)*rng()**2*47,2.67*rng()+.38,1+4*rng());
       }
     }
   }
   g.restore();
 }
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
 const mat=new T.MeshStandardMaterial({map,roughness:.7,metalness:.25,alphaTest:.33});
 mat.name='Orpheus / Stencilled wayfinding';return mat;
}

// A pressure section is laid out in a local frame ranging from -3 to 3 m.
// Services route continuously past the arch and terminate behind the bulkheads.
export function buildCorridor(ctx,zNear,zFar,variant=0) {
 const {scene,m}=ctx, section=variant&3, count=Math.round((zNear-zFar)/6);
 const jig=fabricator(ctx.animate), {mirror,offset,box,plate,frame,rod,curve,pipe,ring,beam,label}=jig;
 const {steel,metal,lightMetal:alloy,dark,black,rubber,paint,white,rust,brass,yellow,red,
   pipe:plumbing,cable,grate,deck,glass,lamp,cyan,amber,warning,flesh}=m;
 const stencil=foundryStencils(section);
 const livery=[paint,white,steel,metal][section], stripe=[yellow,paint,rust,yellow][section];
 const signal=[amber,cyan,warning,amber][section];
 const hue=[0xff9950,0x86e8ff,0xff4228,0xffaa5e][section];
 const body=[steel,paint,dark,steel][section];
 const results=[];
 let idx=0, zMid, side=1, seed=837019+677*section, brownout=false;
 let weatherSeed=97319+section*7711;
 const scatter=()=>((weatherSeed=Math.imul(1664525,weatherSeed)+1013904223>>>0)/4294967296);
 const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 const eachSide=fn=>{for(const s of both){side=s;mirror(s);fn(s);}mirror(1);side=1;};
 const accent=(y,z,color,energy=7)=>ctx.light(side*2.24,y,zMid+z,color,energy,4.7,'side');
 const wall=(mat,x,y,z,w,h,d,c=0,e=0)=>plate(mat,X,x,y,z,w,h,d,c,e,false);
 const bolt=(x,y,z,r=.025,mat=alloy)=>rod(mat,V(x,y,z),V(x-.023,y,z),r,6,true);
 const line=(mat,x,y,z,r,len,n=12)=>rod(mat,V(x,y,z-len*.5),V(x,y,z+len*.5),r,n);
 function floor() {
   box(black,0,-.26,0,6.8,.12,6);
   box(dark,0,-.085,0,2.75,.074,6);
   for(let j=0;j<4;j++){
     const z=-2.25+1.5*j;
     // Rotate all projected channels together, across the plate and its chamfer.
     const u=random(),v=random();
     jig.jitter(u,v,u*TAU,.302+.16*v);
     plate(deck,Y,0,-.032,z,2.567,1.485,.064,.127,.012,false);
     jig.jitter(0,0);
     for(const s of both){
       for(const t of both){
         plate(dark,Y,s*1.15,.001,z+.584*t,.121,.205,0,.022);
         rod(metal,V(s*1.15,.001,z+.58*t),V(s*1.15,.006,z+.58*t),.033,6,true);
       }
       for(let k=-1;k<=1;k++)
         plate(dark,Y,s*1.204,.001,z+k*.157,.043,.11,0,.007);
     }
   }
   eachSide(()=>{
     // Outer channels and longitudinal expansion joints.
     box(black,1.361,-.05,0,.151,.086,6);
     box(alloy,1.32,-.025,0,.039,.052,6);
     box(metal,1.423,-.038,0,.07,.072,6);
     box(metal,2.087,-.036,0,.076,.073,6);
     box(dark,2.742,-.064,0,1.226,.069,6);
     for(const x of [1.52,1.71,1.9,2.016])box(grate,x,-.044,0,.022,.055,6);
     for(let k=0;k<80;k++) {
       const zz=-2.9625+k*.075;
       box(k%20===0?metal:grate,1.754,-.026,zz,.598,.052,k%20===0?.058:.022);
     }
     for(const x of [1.56,1.75,1.932])line(x===1.75?brass:plumbing,x,-.139,0,.056,6,8);
     for(let j=0;j<4;j++){
       const zz=-2.25+j*1.5;
       plate(body,Y,2.595,-.031,zz,.922,1.48,.064,.067,.01,false);
       box(stripe,1.363,-.003,zz,.044,.009,1.31);
       if(j===1||j===3){
         plate(black,Y,2.257,.005,zz,.155,.54,.016,.041,.005,false);
         for(let k=0;k<3;k++)plate(j===1?signal:metal,Y,2.254,.016,zz-.135+.135*k,.076,.103,.008,.016);
       }
     }
   });
 }
 function pressureArch(z) {
   eachSide(()=>{
      // Heel blocks transfer the loads into the side stringers.
      plate(dark,Z,2.908,1.39,z,.865,2.78,.44,.074,.02);
      plate(metal,Z,2.633,1.43,z+.012,.414,2.63,.489,.098,.023);
      plate(livery,Z,2.752,1.472,z+.13,.367,2.26,.281,.052,.027);
      plate(dark,Z,2.745,1.536,z+.263,.252,1.917,.043,.053,.01);
      for(const off of [-.057,.043])
         rod(off<0?alloy:plumbing,V(2.743+off,.645,z+.30),V(2.743+off,2.44,z+.30),.032,9);
      for(const y of [.675,1.09,2.18,2.36])
         plate(metal,Z,2.745,y,z+.321,.233,.059,.06,.014,.008);
      plate(steel,Z,2.61,.331,z,.492,.662,.574,.089,.027);
      plate(stripe,Z,2.6,.469,z+.292,.36,.116,.025,.022,.01);
      plate(black,Z,2.6,.29,z+.291,.297,.179,.022,.02,.008);
      for(let k=-1;k<=1;k++)box(metal,2.6,.287+k*.048,z+.309,.25,.016,.025);
      wall(dark,2.439,1.618,z,.389,1.876,.102,.061,.02);
      wall(metal,2.394,1.641,z,.319,1.73,.048,.064,.012);
      wall(black,2.37,1.643,z,.233,1.193,.036,.04,.008);
      for(let k=0;k<8;k++)wall(k<5?dark:metal,2.35,1.196+k*.089,z,.164,.033,.03);
      wall(brownout?dark:signal,2.344,2.096,z,.14,.044,.024,.009);
      for(const y of [.889,2.392])bolt(2.372,y,z,.042);
      // Web, tension band, nested inner edge and striated corner shield.
      const a=V(2.632,2.628,z),b=V(1.382,3.875,z);
      beam(body,a,b,.434,.498,axes[2],.045);
      beam(dark,V(2.409,2.536,z),V(1.272,3.673,z),.102,.542,axes[2],.021);
      beam(metal,V(2.365,2.501,z+.237),V(1.223,3.643,z+.237),.047,.106,axes[2],.012);
      beam(livery,V(2.585,2.651,z+.245),V(1.392,3.844,z+.245),.346,.081,axes[2],.022);
      beam(black,V(2.509,2.726,z+.284),V(1.49,3.745,z+.284),.213,.046,axes[2],.01);
      for(let k=0;k<6;k++){
        const x=2.421-.166*k,y=2.819+.166*k;
        beam(k===2?stripe:metal,V(x-.07,y-.07,z+.311),V(x+.07,y+.07,z+.311),.067,.042);
      }
      plate(livery,Z,2.696,2.634,z+.01,.735,.387,.554,.091,.026);
      plate(metal,Z,2.68,2.634,z+.278,.572,.268,.066,.053,.015);
      plate(black,Z,2.658,2.634,z+.319,.387,.134,.034,.034,.005);
      for(const p of [-1,0,1])box(p<0?signal:dark,2.66+p*.104,2.633,z+.339,.065,.083,.015);
   });
   plate(dark,Z,0,3.889,z,2.965,.405,.541,.109,.024);
   plate(steel,Z,0,3.813,z,2.765,.311,.603,.07,.023);
   plate(metal,Z,0,3.805,z+.301,2.46,.191,.037,.033,.009);
   plate(black,Z,0,3.805,z+.324,2.261,.109,.035,.037,.008);
   for(let k=-9;k<=9;k++)box(k%8?dark:stripe,k*.115,3.806,z+.343,.058,.095,.021);
   plate(metal,D,0,3.657,z,2.338,.423,.053,.102,.016);
   plate(black,D,0,3.63,z,2.164,.266,.036,.067,.008);
   for(let k=-8;k<=8;k++)box(k%3?steel:metal,.119*k,3.608,z,.069,.052,.182);
 }


 function airlock(z) {
   wall(dark,2.99,1.433,z,2.255,2.29,.32,.183,.025);
   frame(livery,X,2.816,1.436,z,2.147,2.227,.186,.285,.15,.027);
   frame(alloy,X,2.823,1.436,z,1.828,1.923,.088,.185,.046,.011);
   wall(black,2.814,1.434,z,1.747,1.84,.077,.172,.015);
   for(const p of both){
     const zz=z+p*.428;
     wall(body,2.774,1.434,zz,.837,1.791,.064,.122,.016);
     wall(livery,2.738,1.45,zz,.678,1.542,.068,.102,.02);
     label(stencil,2.701,1.399,zz,.626,1.543,4,section===1?2:idx%2?0:3);
     wall(black,2.707,1.744,zz,.518,.29,.065,.065,.01);
     wall(glass,2.67,1.744,zz,.462,.23,.021,.052,.006);
     for(let k=-1;k<=1;k++)box(metal,2.646,1.744,zz+.125*k,.028,.226,.018);
     wall(metal,2.694,1.048,zz,.49,.508,.05,.068,.014);
     for(let k=0;k<4;k++)wall(dark,2.664,.914+k*.084,zz,.35,.037,.019,.007);
     for(const h of [.88,1.93]){
       wall(dark,2.68,h,z+p*.955,.29,.243,.12,.051,.014);
       rod(alloy,V(2.61,h-.125,z+p*.943),V(2.61,h+.125,z+p*.943),.047,10,true);
     }
   }
   wall(stripe,2.656,1.319,z,.71,.235,.077,.051,.007);
   wall(black,2.616,1.319,z,.575,.154,.026,.033,.007);
   label(stencil,2.6,1.319,z,.385,.143,1,0);
   wall(dark,2.682,2.142,z,.934,.22,.11,.04,.011);
   wall(warning,2.621,2.142,z,.572,.053,.019,.011);
 }
 function wheel(x,y,z,r) {
   const rot=(idx*1.53+z*.731)*side;
   const jacket=idx===0&&z>0?rust:red;
   rod(black,V(x+.135,y,z),V(x-.012,y,z),r*.309,14,true);
   rod(brass,V(x-.01,y,z),V(x-.043,y,z),r*.188,6,true);
   rod(metal,V(x-.043,y,z),V(x-.048,y,z),r*.083,6,true);
   ring(jacket,X,x,y,z,r,.019,28,7);
   for(let j=0;j<4;j++) {
     const a=rot+j*PI*.5;
     const point=(r,dx)=>V(x+dx,y+r*Math.cos(a),z+r*Math.sin(a));
     rod(jacket,point(.041,.042),point(r,0),.018,8);
     rod(rust,point(r*.854,.006),point(r*.984,.001),.025,7,true);
     if(j===0){
       rod(brass,point(r,0),point(r,-.073),.017,8,true);
       rod(dark,point(r,-.038),point(r,-.109),.024,8,true);
       rod(metal,point(r,-.109),point(r,-.112),.013,6,true);
     }
   }
   const tag=V(x-.041,y-r*.748,z+r*.144);
   curve(cable,[V(x-.008,y+.03,z),V(x-.062,y-.033,z+.009),tag,V(x-.011,y-.112,z-.035),V(x+.056,y+.061,z-.038)],.0034,8,4);
   wall(idx%2?alloy:yellow,tag.x,tag.y-.048,tag.z,.062,.102,.007,.011);
   bolt(tag.x-.006,tag.y-.014,tag.z,.007,dark);
 }
 function manifold(z) {
   wall(black,3.248,1.526,z,2.308,1.805,.17,.099,.014);
   for(const k of [-.76,-.38,0,.38,.76])
     wall(metal,3.108,1.501,z+k,.05,1.814,.075);
   for(const y of [.877,1.68,2.199])wall(dark,3.03,y,z,2.285,.102,.203,.016);
   for(let j=0;j<5;j++) {
     const p=z-.862+j*.427, x=2.899-(j%2)*.116, r=[.115,.168,.089,.153,.074][j];
     const mat=j===1?livery:j===3?plumbing:j===4?brass:metal;
     const bottom=.573+(j%3)*.083,top=2.31+(j%2)*.071;
     pipe(mat,[V(3.287,bottom,p),V(x+.204,bottom,p),V(x+.096,bottom+.024,p),
       V(x+.029,bottom+.091,p),V(x,bottom+.185,p),V(x,top-.19,p),V(x+.029,top-.092,p),
       V(x+.093,top-.024,p),V(x+.19,top,p),V(3.274,top,p)],r,r>.12?14:10);
     for(const y of [bottom+.207,top-.218]) {
       rod(alloy,V(x,y-.05,p),V(x,y+.05,p),r+.021,12,true);
       rod(dark,V(x,y-.024,p),V(x,y+.023,p),r+.031,12,true);
     }
     if(j===1||j===3){
       const y=j===1?1.401:1.726;
       rod(steel,V(x,y-.181,p),V(x,y+.181,p),r+.036,12,true);
       rod(brass,V(x-.254,y,p),V(x,y,p),r*.673,12,true);
       wheel(x-.311,y,p,r*1.42);
     }
   }
   wall(livery,2.615,1.086,z+.45,1.071,.25,.11,.04,.012);
   label(stencil,2.552,1.085,z+.45,.733,.227,3,section);
   for(let j=0;j<4;j++) {
     const q=j*.04;
     curve(j===0?rust:cable,[V(2.888,2.438,z-.88+q),V(2.602,2.019,z-.853+q),V(2.58,1.87,z-.467+q),
      V(2.674,2.315,z+.158+q),V(2.876,2.42,z+.719+q)],.017,13,5);
   }
 }
 function turbine(z) {
   const y=1.494;
   wall(metal,3.091,y,z,2.335,1.934,.324,.154,.03);
   frame(livery,X,2.947,y,z,2.262,1.849,.162,.21,.117,.027);
   wall(dark,2.932,y,z,2.075,1.645,.112,.182,.02);
   rod(black,V(2.951,y,z),V(2.831,y,z),.802,32,true);
   ring(metal,X,2.752,y,z,.778,.067,30,8);
   ring(brass,X,2.697,y,z,.71,.024,30,6);
   // A single indexed mesh per impeller, with pitched and swept trailing
   // edges. A fixed light behind each fan breaks into moving crescents.
   const spin=fabricator(),stuck=section===2&&side===-1&&idx===0;
   spin.mirror(side);
   for(let j=0;j<12;j++){
     const a=j*TAU/12, b=a+.316;
     bolt(2.828,y+.866*Math.cos(b),z+.866*Math.sin(b),.031);
     if((j+idx*3)%4===0){
       // Short, curved inspection strips behind the stator.
       const pts=[];
       for(let k=0;k<=9;k++){
         const p=a-.304+.067*k;
         pts.push(V(2.819,y+.584*Math.cos(p),z+.584*Math.sin(p)));
       }
       pipe(stuck?rust:brownout?signal:lamp,pts,.019,6,true);
     }
     if(stuck&&j===4)continue;
     const sample=(t,v,dx)=>{
       const p=a+.251*t*t+v*(.494-.113*t),r=.174+t*.539;
       return V(.084*(v-.5)+.054*v*(1-v)+dx,r*Math.cos(p),r*Math.sin(p));
     };
     spin.rotorSurface(plumbing,sample,0);
     spin.rotorSurface(plumbing,sample,.013);
     for(let k=0;k<6;k++){
       const t=k/6,u=(k+1)/6;
       spin.skin(plumbing,[sample(t,0,0),sample(u,0,0),sample(u,0,.013),sample(t,0,.013)]);
       spin.skin(plumbing,[sample(t,1,0),sample(t,1,.013),sample(u,1,.013),sample(u,1,0)]);
     }
   }
   const rotor=spin.end(new T.Group(),'Ventilation / impeller').children[0];
   rotor.position.set(2.748*side,y,zMid+z);jig.moving.push(rotor);
   const rate=(.737+1.143*scatter())*side;
   if(!stuck&&ctx.animate)ctx.animate(t=>rotor.rotation.x=rate*t+.317*Math.sin(.874*t+z));
   rod(dark,V(2.851,y,z),V(2.645,y,z),.25,20,true);
   rod(body,V(2.656,y,z),V(2.621,y,z),.178,16,true);
   rod(stripe,V(2.634,y,z),V(2.595,y,z),.093,8,true);
   ring(dark,X,2.625,y,z,.756,.067,40,8);
   ring(metal,X,2.579,y,z,.722,.028,40,6);
   for(let j=-6;j<=6;j++){
     const off=.115*j, length=Math.sqrt(.735*.735-off*off);
     if(stuck&&j<4&&j>-3){
       for(const s of both){
         const start=V(2.56,y+off,z+s*length),torn=V(2.293+scatter()*.11,y+off+.157*scatter(),z+s*(.19+scatter()*.124));
         const hinge=V(2.554,y+off,z+s*.426);
         beam(steel,start,hinge,.021,.032,axes[0]);beam(metal,hinge,torn,.021,.032,axes[0]);
       }
     }else beam(steel,V(2.56,y+off,z-length),V(2.56,y+off,z+length),.021,.032,axes[0]);
   }
   for(const s of both){
      box(metal,2.546,y,z+s*.405,.041,1.296,.026);
      for(const p of both) {
        wall(body,2.548,y+p*.625,z+s*.404,.14,.128,.086,.026,.013);
        bolt(2.504,y+p*.625,z+s*.404,.032);
      }
      wall(black,2.844,y,z+s*.937,.136,1.306,.141,.025,.01);
      for(let j=-3;j<=3;j++)
         wall(j===2?signal:metal,2.765,y+j*.148,z+s*.937,.085,.057,.031);
   }
 }
 function switchgear(z) {
   wall(dark,3.101,1.549,z,2.325,1.919,.411,.118,.02);
   for(const q of [-.659,0,.659]){
     const p=z+q;
     wall(metal,2.879,1.744,p,.629,1.209,.218,.065,.019);
     wall(q===0?livery:body,2.753,1.748,p,.591,1.124,.079,.063,.014);
     label(stencil,2.712,1.731,p,.538,1.052,4,(idx+1+Math.round(q))%4);
     wall(black,2.71,1.612,p,.457,.674,.076,.052,.014);
     for(let j=0;j<5;j++){
       const y=1.36+j*.132;
       wall(j===2?steel:metal,2.642,y,p,.401,.108,.113,.021,.007);
       wall(black,2.575,y,p-.041,.192,.061,.024,.012);
       const flicker=scatter()>.41;
       wall(flicker&&j===1?amber:j===2?red:flicker&&j===3&&q===0?cyan:dark,2.574,y,p+.105,.048,.045,.03);
       for(let k=0;k<3;k++)box(k===j&&flicker?alloy:metal,2.558,y,p-.105+k*.027,.014,.032,.011);
     }
     for(let j=0;j<3;j++){
        const s=p+(j-1)*.128;
        rod(dark,V(2.789,1.224,s),V(2.789,1.022,s),.052,8,true);
        curve(j===1?rust:cable,[V(2.788,1.043,s),V(2.699,.87,s+.004),V(2.717,.612,s-.055),
         V(2.949,.489,s+.108),V(3.042,.243,s+.119)],.031,8,6);
     }
     for(const j of both)bolt(2.704,2.225,p+j*.184,.022);
     label(stencil,2.707,2.084,p,.437,.195,1,q===0?1:2);
   }
 }


 // Twin cold-storage coffers, inset smoked inspection windows, individual
 // lock bars and short off-axis fill lines. One of the jackets is venting.
 function cryobank(z){
   wall(dark,3.121,1.485,z,2.296,2,.276,.119,.026);
   for(const s of both){
     const q=z+.514*s,cold=(idx+side+s)%3!==0;
     wall(black,2.933,1.47,q,1.021,1.972,.246,.208,.029);
     wall(steel,2.824,1.483,q,.93,1.925,.291,.161,.031);
     frame(white,X,2.638,1.463,q,.878,1.825,.195,.131,.112,.021);
     frame(metal,X,2.602,1.461,q,.691,1.652,.142,.099,.041,.012);
     wall(glass,2.587,1.512,q,.632,1.493,.084,.124,.02);
     label(stencil,2.542,1.571,q,.592,1.255,4,cold?2:0);
     for(const t of both){
       const at=q+.29*t;
       wall(black,2.522,1.71,at,.041,.732,.075,.019);
       wall(cold?cyan:metal,2.478,1.744,at,.015,.611,.018,.006);
       for(const y of [.856,1.287,2.081]){
         wall(steel,2.513,y,q+.376*t,.128,.115,.128,.03,.015);
         bolt(2.445,y,q+.376*t,.035);
       }
       const x=2.492,r=q+.373*t;
       rod(plumbing,V(x,.797,r),V(x,2.207,r),.023,9);
     }
     wall(livery,2.496,1.151,q,.722,.626,.105,.105,.017);
     wall(metal,2.442,1.21,q,.601,.256,.051,.053,.012);
     wall(black,2.409,1.205,q,.467,.187,.038,.043,.009);
     label(stencil,2.385,1.215,q,.244,.132,2,(idx*2+(s>0?1:0))%8);
     for(let k=-3;k<=3;k++)wall(dark,2.433,.978,q+k*.068,.032,.091,.041,.009);
     label(stencil,2.438,1.001,q,.597,.301,4,cold?2:3);
     wall(steel,2.577,2.306,q,.515,.159,.171,.047,.011);
     for(let j=0;j<3;j++){
       const a=q-.128+j*.129;
       rod(alloy,V(2.604,2.311,a),V(2.444,2.311,a),.044,8,true);
       curve(j===1?plumbing:cable,[V(2.51,2.311,a),V(2.351,2.312,a),V(2.246,2.529,a+.06*s),
         V(2.297,2.884,a+.137*s),V(2.595,3.12,a+.129*s)],.025,11,6);
     }
     if(!cold){
       const pt=V(2.471,1.524,q+.147);
       for(let i=0;i<9;i++){
         const a=i*TAU/9, l=.07+scatter()*.39;
         const n=pt.clone().add(V(.065,l*Math.cos(a),l*Math.sin(a)*.443));
         const r=pt.clone().lerp(n,.493).add(V(.031,-.04,.038));
         beam(alloy,V(2.538,pt.y,pt.z),r,.005,.005,axes[0]);beam(alloy,r,n,.003,.005,axes[0]);
       }
     }
   }
 }
 function breach(z){
   // Buckle the cut edge outwards around a torn cavity. A doubly wound
   // return surface keeps the lip intact when seen along the corridor.
   const y=1.521;
   wall(black,3.258,y,z,2.393,2.013,.062);
   for(let i=-3;i<=3;i++)wall(dark,3.174,y,z+.321*i,.104,1.982,.215,.031);
   frame(metal,X,2.919,y,z,2.274,1.986,.414,.181,.123,.013);
   frame(steel,X,2.732,y,z,2.193,1.887,.18,.147,.062,.016);
   for(let i=0;i<4;i++){
     const q=z-.682+i*.431;
     if(i===1||i===2){
       const x=2.939-.231*scatter();
       const upper=1.768+scatter()*.285;
       const lower=.986+scatter()*.262;
       for(const t of both){
         const end=t===1?upper:lower,start=t===1?2.329:.716;
         const point=V(x-.183,end,q-.127*t);
         const axis=V(-.51,-.801*t,-.306*t).normalize();
         pipe(i===2?rust:plumbing,[V(3.046,start,q),V(x,start*.66+end*.34,q),
             V(x-.102,end+.133*t,q-.053*t),point],.123,14);
         rod(metal,point.clone().addScaledVector(axis,-.054),point,.143,14,true);
         rod(black,point,point.clone().addScaledVector(axis,.003),.111,14,true);
       }
     }else{
       rod(rust,V(2.971,.562,q),V(2.971,2.322,q),.149,13);
       for(const h of [.879,1.507,2.101])rod(metal,V(2.971,h,q),V(2.971,h+.091,q),.176,13,true);
     }
   }
   for(let i=0;i<3;i++){
     const q=z-.37+.37*i;
     wall(black,3.042,1.498,q,.127,1.652,.132,.037);
     wall(i===1?signal:dark,2.955,1.498,q,.043,1.469,.04,.018);
   }
   for(let i=-6;i<=6;i++)
     wall(dark,2.922,1.531+.126*i,z,.929,.034,.034,.008);
   const count=46;
   const torn=Array.from({length:count},(_,k)=>{
     const a=k*TAU/count,v=Math.sin(a),u=Math.cos(a);
     const border=.921/Math.max(Math.abs(v),Math.abs(u));
     const split=Math.sin(3*a+z+idx)+.466*Math.cos(5*a+z);
     const inner=.527+scatter()*.211+.086*split;
     const fold=.784+.056*scatter()+.036*split;
     const catchPoint=.243-.139*Math.sin(a*2+z)-.127*Math.cos(a*3+idx);
     return [V(2.693,y+v*border,z+u*border*1.165),
       V(2.668-.143*scatter(),y+v*fold,z+u*fold*1.118),
       V(Math.max(2.258,2.584-.466*catchPoint-.124*scatter()),y+v*inner,z+u*inner*1.078)];
   });
   for(let k=0;k<count;k++){
     const p=torn[k],q=torn[(k+1)%count],mat=k%11===3||k%17===0?rust:body;
     function skin(mat,a,b,c){
       jig.skin(mat,[a,b,c]);jig.skin(dark,[a,c,b]);
     }
     for(let i=0;i<2;i++){
       if(i===1&&k%6===1)continue;
       skin(mat,p[i],q[i],p[i+1]);skin(mat,q[i],q[i+1],p[i+1]);
     }
     if(k%6!==1)beam(k%3?metal:rust,p[2],q[2],.011,.014,axes[0]);
     if(k%6===1){
       beam(rust,p[1],p[2],.018,.023,axes[0]);
       const a=p[1].clone().lerp(p[2],.43),b=p[2].clone().add(V(-.068,-.146,.075));
       const c=b.clone().add(V(.107,-.085,.033));
       curve(k%2?steel:rust,[p[0],a,p[2],b,c],.017,10,5);
     }
   }
   jig.animateSpan('wire',2.303,z,()=>{
     for(let j=0;j<8;j++){
       const u=scatter()-.5,h=.623+1.083*scatter(),q=z+.814*u;
       const tip=V(2.328+.273*scatter(),h,q+.292*u);
       curve(j===2?red:j===5?plumbing:cable,[V(2.883,2.304,q),V(2.601,2.045,q+.116*u),
         V(2.398,1.914,q+.092),V(2.37,h+.143,q+.286*u),tip],.009+.016*scatter(),14,6);
       rod(brass,tip,tip.clone().add(V(.001,-.057,.005)),.009,6,true);
     }
   });
   for(const t of both)for(const v of both)bolt(2.627,1.529+t*.769,z+.935*v,.039);
 }
 function bulkhead() {
    // Per-side schedules avoid mirror repeats at the pressure frames.
    const style=[
      [[1,2,3,0,2,1,4,3],[2,3,4,1,3,2,0,1]],
      [[5,0,4,5,5,2,3,5],[0,5,2,5,4,5,5,1]],
      [[2,1,3,4,1,2,4,3],[4,3,2,1,3,4,1,2]],
      [[4,0,3,2,0,4,3,1],[3,4,0,2,4,3,2,0]]
    ][section][side===1?1:0];
    const module=[airlock,manifold,turbine,switchgear,breach,cryobank];
    box(dark,3.396,2.15,0,.217,4.5,6);
    for(const y of [.232,2.634,3.542])box(black,3.193,y,0,.451,.369,6);
    for(const z of [-2.143,.409,2.904]){
      wall(metal,3.079,1.793,z,.192,3.467,.539,.062,.021);
      wall(body,2.819,1.811,z,.163,3.204,.238,.043,.012);
    }
    const off=idx*2;
    for(let j=0;j<2;j++)module[style[(off+j)%8]](j?1.64:-.831);
    for(let k=0;k<3;k++) {
       line([rust,plumbing,metal][k],2.781,.119+.177*k,.421,.071,5.22,9);
       for(const z of [-1.571,.429,2.102])
          rod(alloy,V(2.781,.119+.177*k,z-.03),V(2.781,.119+.177*k,z+.03),.084,9,true);
    }
    // Kick guards sit outside the clear travel envelope.
    wall(dark,2.524,.123,.364,5.258,.238,.18,.039,.018);
    wall(steel,2.437,.124,.363,5.238,.102,.037,.018,.008);
    line(metal,2.519,.392,.408,.053,5.246);
    for(const z of [-1.944,-.146,1.055,2.866]){
       wall(metal,2.514,.299,z,.129,.413,.128,.035,.015);
       bolt(2.461,.339,z);
    }
    for(const z of [-1.648,.833]){
       wall(black,2.428,.128,z,.555,.101,.046,.017,.009);
       wall(brownout&&z<0?dark:signal,2.395,.128,z,.385,.027,.022,.006);
    }
    // Raceway header, louvres and a painted navigation blade.
    wall(metal,2.896,2.663,.407,5.141,.384,.481,.046,.018);
    wall(dark,2.648,2.679,.401,5.059,.288,.094,.047,.012);
    for(const s of both){
       const z=.412+s*1.724;
       wall(black,2.582,2.664,z,1.587,.263,.093,.039,.012);
       for(let k=-6;k<=6;k++)
          wall(k===s*4?stripe:steel,2.523,2.664,z+.112*k,.061,.184,.054,.009,.006);
    }
    wall(black,2.609,2.575,.383,1.812,.537,.123,.094,.018);
    wall(body,2.526,2.577,.383,1.748,.475,.084,.062,.012);
    if(side===(idx%2?-1:1)){
       label(stencil,2.48,2.577,.383,1.514,.4,0,side===1?1:0);
    }else{
       label(stencil,2.48,2.577,-.05,.419,.41,2,idx%8);
       label(stencil,2.48,2.577,.655,.701,.353,1,3);
    }
    for(const z of [-.403,1.154])bolt(2.479,2.57,z);
    // Tall protected bay lamps and alternate instrument lights.
    wall(black,2.684,1.501,.402,.304,1.761,.246,.062,.015);
    wall(metal,2.568,1.502,.405,.26,1.646,.13,.06,.012);
    wall(black,2.5,1.499,.404,.196,1.426,.08,.067,.01);
    const live=side===((idx+section)%2?1:-1), lampMat=live?(brownout?signal:lamp):dark;
    const damaged=!live&&(idx===2||section===3);
    for(let j=0;j<3;j++){
       const y=1.097+j*.401;
       const failed=j===2&&brownout||damaged&&j===1;
       wall(failed?dark:metal,2.462,y,.404,.125,.387,.03,.023,.006);
       if(!failed)for(const k of both)
          rod(live?lampMat:glass,V(2.444,y-.176,.404+k*.027),V(2.444,y+.176,.404+k*.027),.022,8);
       if(damaged&&j===1){
         curve(rust,[V(2.478,1.694,.408),V(2.322,1.559,.413),V(2.298,1.413,.429),V(2.381,1.218,.421)],.012,9,6);
         rod(plumbing,V(2.449,1.28,.388),V(2.415,1.411,.388),.023,7,true);
       }
    }
    for(const s of both){
       const q=.405+s*.072;
       if(damaged){
         pipe(rust,[V(2.422,.847,q),V(2.422,1.139,q),V(2.393,1.22,q),V(2.314,1.288,q+s*.039)],.014,6,true);
         pipe(metal,[V(2.422,2.146,q),V(2.422,1.814,q),V(2.383,1.693,q+s*.026),V(2.304,1.557,q+s*.098)],.014,6,true);
       }else rod(alloy,V(2.414,.847,q),V(2.414,2.146,q),.011,7);
       wall(steel,2.476,1.482,.405+s*.119,.033,1.479,.132,.012);
    }
    for(let j=0;j<4;j++){
      wall(dark,2.422,.899+j*.401,.405,.256,.035,.086);
      for(const s of both)bolt(2.381,.899+j*.401,.405+s*.087,.012,metal);
    }
    for(const q of both){
      const y=1.498+.684*q;
      wall(steel,2.462,y,.405,.277,.142,.161,.029,.012);
      wall(dark,2.374,y,.405,.151,.081,.038,.021,.009);
      bolt(2.342,y,.405,.024);
    }
    curve(cable,[V(2.496,.821,.404),V(2.441,.669,.443),V(2.475,.587,.537),V(2.712,.539,.527)],.026,10,6);
    if(live)accent(brownout?1.32:1.549,.41,brownout?hue:0xc8ebeb,brownout?3.9:6.2);
 }
 function overhead() {
   box(black,0,4.371,0,6.78,.175,6);
   for(const z of [-1.925,.36,2.588])box(steel,0,4.2,z,6.607,.163,.137);
   box(dark,0,4.094,0,1.358,.119,6);
   for(let j=-2;j<=2;j++)line(j%2?plumbing:metal,j*.173,4.013,0,.069,6,9);
   eachSide(()=>{
     // Four large supply trunks ride above the haunches. The smaller service
     // lines bridge discrete saddle supports under the crossbeams.
     for(const [x,y,r,mat] of [[2.918,3.208,.242,livery],[2.487,3.54,.249,plumbing],
        [2.068,3.869,.21,metal],[2.379,3.133,.139,metal],[1.663,3.97,.119,rust],
        [1.419,4.068,.11,steel],[1.165,4.035,.084,brass],[.872,4.112,.155,plumbing]]) {
        line(mat,x,y,0,r,6,14);
        for(const z of [-1.318,1.632]) {
          rod(x===2.487?stripe:metal,V(x,y,z-.072),V(x,y,z+.072),r+.034,12,true);
          line(dark,x,y,z,r+.042,.069,12);
        }
     }
     for(const z of [-.984,1.966]){
        beam(dark,V(2.927,2.516,z),V(1.431,4.04,z),.137,.15,axes[2],.026);
        beam(alloy,V(2.872,2.464,z+.058),V(1.361,3.983,z+.058),.031,.078);
        beam(steel,V(1.547,3.897,z),V(.562,3.897,z),.132,.112);
     }
     for(let k=0;k<4;k++) {
       const q=k*.063, radius=[.032,.022,.016,.036][k];
       for(const [a,b] of [[-2.488,.051],[.051,2.943]]) {
          const mid=(a+b)*.5, sag=.12+random()*.458;
          curve(k===2?rust:cable,[V(1.68+q,3.61-q,a),V(1.824+q,3.425-q-sag*.72,a+.716),
            V(1.763+q,3.349-q-sag,mid+.165),V(1.635+q,3.488-q-sag*.618,b-.558),
            V(1.717+q,3.667-q,b)],radius,13,6);
       }
     }
     if((idx+section+(side>0?1:0))%3===0) {
       for(let k=0;k<3;k++){
         const v=k*.037;
         curve(k===2?rust:cable,[V(2.76,3.583,1.88+v),V(2.406,2.957,1.792+v),
            V(2.191+v,2.616,1.959),V(2.352+v,2.292+v,2.316),V(2.759+v,2.757,2.626),
            V(2.86,3.316,2.767+v)],.017,21,6);
       }
     }
   });
   const z=.35, low=brownout, shell=section===1?white:steel;
   for(const s of both){
      box(dark,s*.869,3.909,z,.124,.466,.761);
      for(const p of both)rod(metal,V(s*.773,4.139,z+p*.623),V(s*.773,3.775,z+p*.546),.044,8);
   }
   plate(dark,D,0,3.818,z,2.242,1.314,.256,.182,.031);
   plate(shell,D,0,3.709,z,2.141,1.213,.135,.148,.028);
   plate(black,D,0,3.638,z,1.994,1.048,.109,.101,.018);
   // Recessed frosted tubes and return flanges are visible in a blackout.
   for(let j=-1;j<=1;j++) {
      const p=z+j*.29;
      plate(metal,D,0,3.59,p,1.785,.263,.074,.055,.014,false);
      const out=low||((idx+2*section)%3===1&&j===-1);
      plate(black,D,0,3.555,p,1.686,.178,.022,.027,.009,false);
      for(const q of both){
        const mat=out?j<0?glass:alloy:lamp;
        rod(mat,V(-.777,3.529,p+q*.043),V(.777,3.529,p+q*.043),.028,8);
        box(metal,q*.766,3.533,p,.079,.103,.166);
        box(rubber,q*.762,3.505,p,.027,.065,.176);
      }
   }
   for(const s of both){
      for(const x of [.278,.533,.87])box(dark,x*s,3.478,z,.025,.041,.963);
      box(alloy,s*.941,3.563,z,.043,.044,.787);
      for(const q of both){
         box(stripe,s*.943,3.551,z+q*.329,.067,.076,.071);
         rod(metal,V(s*.855,3.581,z+q*.443),V(s*.855,3.454,z+q*.443),.031,8,true);
      }
      rod(metal,V(-.861,3.464,z+s*.447),V(.861,3.464,z+s*.447),.021,8);
      for(let j=-4;j<=4;j++)box(j===2&&low?rust:steel,s*.97,3.698,z+.107*j,.132,.333,.042);
      curve(cable,[V(s*.764,3.825,z+.558),V(s*.985,3.697,z+.784),V(s*1.339,3.631,z+.699),V(s*1.367,3.975,z+.492)],.032,10,7);
   }
   // Losing a ceiling mount lets a raceway tip sideways, still tethered by its
   // cable loom. Sections break at different joints along the passage.
   if(idx===[1,2,1,2][section]){
     const start=V(-1.741,3.449,-1.114),end=V(.633,2.688,-1.641);
     const tangent=end.clone().sub(start).normalize(),cross=tangent.clone().cross(axes[1]).normalize();
     const local=(t,u,h=0)=>start.clone().lerp(end,t).addScaledVector(cross,u).add(V(0,h,0));
     for(const p of both){
       beam(metal,local(0,p*.247),local(1,p*.247),.114,.037,cross,.014);
       beam(dark,local(0,p*.223,.052),local(1,p*.223,.052),.014,.082,cross);
       beam(stripe,local(.889,p*.273),local(.949,p*.273),.084,.025,cross);
       rod(alloy,local(.018,p*.253),local(.018,p*.253,.607),.024,8);
       beam(metal,local(1,p*.233),local(1.076,p*.279,.157*p),.083,.024,cross);
     }
     for(let k=0;k<=13;k++)beam(k%6===0?rust:steel,local(k/13,-.252),local(k/13,.252),.043,.084,tangent);
     for(let k=0;k<7;k++){
       const u=k*.058-.183,r=k===3?.035:k%3?.019:.025;
       const shift=.069*scatter()+.034, x=.78+.059*k;
       const slack=2.473+.289*scatter();
       curve(k===1?plumbing:k===4?rust:cable,[V(-2.546,3.239,-.919+u),local(.03,u,.107),local(.559,u,.094),
           local(.921,u,.107),V(x,slack+.078,-1.538+u),V(x+.239,slack,-1.155+u),
           V(x+.403,slack+.161,-.682+u),V(1.779+shift,3.414,.021+u)],r,26,6);
     }
     jig.animateSpan('wire',2.776,-1.495,()=>{
       for(let j=0;j<3;j++){
         const tip=V(.487+j*.052,2.453+scatter()*.154,-1.795-.063*j);
         curve(j===1?rust:cable,[local(.699,-.183,.094),local(.837,-.314),V(.526+j*.049,2.594,-1.931),tip],.016,11,6);
         rod(brass,tip,tip.clone().add(V(.013,-.081,.017)),.009,7,true);
       }
     });
   }
   const intensity=[33,28,29,27][section]*(idx%3===2?.72:1);
   if(!low)ctx.light(0,3.418,zMid+z,[0xe9ffff,0xd1f5ff,0xffeed9,0xe3fff9][section],intensity,7.5,'overhead');
 }
 function damage() {
   // Loose scrape clusters are locked to the individual plates.
   const scrape=idx*2+(side>0?1:0);
   for(const j of [0,1,2,3]){
     if(scatter()<.674)continue;
     const x=.42+scatter()*.41, q=-2.25+1.5*j;
     const a=TAU*scatter(), u=V(Math.cos(a),0,Math.sin(a)),v=V(u.z,0,-u.x);
     label(stencil,x,.002,q,.624*scatter()+.41,1.049,5,(j+scrape)%4,[u,v,Y[2]]);
   }
   const n=idx*2+section*5+(side>0?1:0), z=(n%2===0?-.823:1.631);
   // Torn instrument covers, burst conduit, curled service hose and the
   // occasional broken strut. Fragments never enter the clear central lane.
   if((n+section)%3!==0) {
     const a=(random()-.5)*.85, pitch=.019+.037*random(),s=Math.sin(a),c=Math.cos(a);
     const forward=V(c,0,-s),cross=V(-s*Math.cos(pitch),Math.sin(pitch),-c*Math.cos(pitch));
     const up=forward.clone().cross(cross),rot=[forward,cross,up];
     const p=V(1.822+random()*.079,.025+.44*Math.sin(pitch),z+.264);
     if(n%4===0||n%4===1){
       plate(dark,rot,p.x,p.y,p.z,.593,.916,.041,.075,.012);
       const f=p.clone().addScaledVector(up,.023);
       frame(livery,rot,f.x,f.y,f.z,.566,.891,.038,.057,.061,.014);
       for(let j=-4;j<=4;j++){
         const q=p.clone().addScaledVector(cross,j*.077).addScaledVector(up,.026);
         plate(j===-3?stripe:metal,rot,q.x,q.y,q.z,.391,.042,.038,.011,.006);
       }
       for(let j=0;j<2;j++){
          const q=p.clone().addScaledVector(cross,.32-j*.153).addScaledVector(forward,-.188+j*.158);
          rod(black,V(q.x,.004,q.z),q,.027,8,true);
       }
     } else {
       const p=V(1.774,.071,z-.209),a=.125+random()*.454,b=V(Math.sin(a),.007,Math.cos(a));
       const q=p.clone().addScaledVector(b,1.1);
       rod(plumbing,p,q,.058,14,true);
       for(const k of [.09,.88]){
          const s=p.clone().addScaledVector(b,k);
          rod(dark,s,s.clone().addScaledVector(b,.075),.069,14,true);
          rod(metal,s,s.clone().addScaledVector(b,.027),.073,14,true);
       }
       rod(black,p,p.clone().addScaledVector(b,-.003),.053,14,true);
       rod(black,q,q.clone().addScaledVector(b,.003),.053,14,true);
     }
   }
   const scraps=8+Math.floor(random()*9);
   for(let j=0;j<scraps;j++){
      const x=1.347+random()*.93,q=z+.08+(random()-.5)*2.18;
      const a=random()*TAU, b=.04+random()*.26, c=Math.cos(a),s=Math.sin(a);
      const u=V(c,0,s),v=V(s*Math.cos(b),Math.sin(b),-c*Math.cos(b)),w=u.clone().cross(v);
      const thin=.026+.046*random(), len=.056+.199*random();
      if(j%4!==0)plate([dark,black,metal,livery,rust][j%5],[u,v,w],x,.011+len*.5*Math.sin(b),q,thin,len,.006+random()*.013,.01,.002);
      else {
         const v=V(x,.018,q),t=v.clone().addScaledVector(u,.069);
         rod(metal,v,t,.01,6,true);rod(dark,v,v.clone().addScaledVector(u,.026),.019,6,true);
      }
   }
   if(n%3===1){
     const x=1.732+random()*.06;
     for(let j=0;j<2;j++){
        const o=j*.046;
        curve(j?cable:rubber,[
          V(2.723,.784,z-.654),V(2.351,.314,z-.439),V(2.173,.071,z-.697),
          V(x,.025+o,z-.887),V(1.385+o,.024,z-.534),V(1.417+o,.029,z+.018),
          V(x+.125+o,.024,z+.089),V(x+.33,.022,z-.175),V(x+.193,.026,z-.436),
          V(x-.123,.046+o,z-.321),V(x-.179+o,.071+o,z-.03),
          V(x+.008,.042+o,z+.441),V(2.251,.026,z+.616),V(2.625,.59,z+.995)
        ],j?.014:.026,48,7);
     }
   }
 }
 function hangers(){
   // Cable tray cross-ties, failed crimp joints and ripped-back insulation.
   for(const z of [.051,2.943]){
     beam(dark,V(1.508,3.527,z),V(1.944,3.322,z),.071,.146,axes[2],.012);
     for(const j of both){
       const x=1.728+.22*j,y=3.449-.102*j;
       rod(metal,V(x,y-.036,z),V(x,4.167,z),.031,8);
       rod(black,V(x,y-.034,z),V(x,y+.12,z),.055,8,true);
     }
   }
   const n=(idx*3+section+(side>0?0:1))%4;
   if(n===0||n===2){
     const a=1.136+random()*.21;
     jig.animateSpan('wire',3.77,a,()=>{
     for(let j=0;j<(n===0?6:3);j++){
       const h=2.431+.423*random(),q=.064*j;
       const origin=V(1.403+q,3.863,a+.035*j);
       const tip=V(1.24+q+random()*.09,h,a+.334+random()*.185);
       const spine=[origin,V(1.256+q,3.456,a+.076*j),V(1.329+q,3.083,a+.097*j),V(1.478+q,h+.164,a+.477),tip];
       curve(j===2?rust:j===0?rubber:cable,spine,j===0?.027:.017,19,6);
       const tangent=tip.clone().sub(spine[3]).normalize();
         rod(rubber,tip.clone().addScaledVector(tangent,-.041),tip.clone().addScaledVector(tangent,.017),j===0?.029:.019,8,true);
         rod(j===2?alloy:brass,tip,tip.clone().addScaledVector(tangent,.092),.0095,6,true);
         if(j<3)for(let s of both){
           const q=tip.clone().addScaledVector(tangent,.091);
           rod(brass,q,q.clone().addScaledVector(tangent,.04+.011*j).add(V(s*.017,.004,s*.006)),.0032,5,true);
         }
     }
     });
     plate(black,D,1.612,3.881,a+.093,.774,.464,.156,.074,.019);
     plate(metal,D,1.607,3.82,a+.093,.625,.312,.088,.066,.015);
     for(let j=0;j<6;j++)rod(dark,V(1.4+j*.064,3.899,a+.035*j),V(1.4+j*.064,3.753,a+.035*j),.044,8,true);
   }
   if(brownout&&side===1){
     const x=1.418;
     for(let j=0;j<4;j++){
        const d=.038*j;
        curve(j===0?rust:cable,[V(x+d,3.812,-2.13),V(x-.426+d,3.145,-1.493),
          V(x-.816+d,2.933,-.331),V(x-.62+d,3.304,.279),V(x-.376+d,3.718,.716)],.019,22,6);
     }
   }
 }
 function colony(z) {
   // Tapered ridged growths wrap around the conduit and infiltrate the deck.
   const cord=(mat,points,r,number=14,profile=0)=>{
      const path=new T.CatmullRomCurve3(points).getPoints(number);
      pipe(mat,path,r,r>.123?13:r>.038?8:5,false,(t,a)=>{
         const skin=1+.089*Math.sin(7*a+t*17)+.075*Math.cos(3*a-t*9)+.046*Math.sin(47*t);
         return skin*(profile===1?.055+Math.pow(Math.sin(t*PI),.54):profile===2?1.037-t:.47+.51*Math.cos(t*3.5-.59)**2);
      });
   };
   const y=1.311+random()*.462;
   jig.animateSpan('colony',y,z,()=>{
   for(let j=0;j<16;j++){
     const off=j/16*TAU+random()*.132,dy=Math.sin(off),dz=Math.cos(off);
     const ext=.733+random()*.614, r=.041+random()*.056;
     const pts=[V(2.447,y,z),V(2.428,y+dy*.28,z+dz*.344),
       V(2.405+random()*.069,y+dy*.554+(random()-.5)*.218,z+dz*.693+(random()-.5)*.147),
       V(2.545,y+dy*ext,z+dz*ext),V(2.885,y+dy*ext+.106,z+dz*ext-.117)];
     cord(j%3===0?rubber:flesh,pts,r,15,2);
     if(j%2===0)cord(j%4?rust:flesh,[pts[1],pts[2].clone().add(V(-.061,.039,.032)),
        pts[3].clone().add(V(-.085,dy*.139,dz*.225)),V(2.739,pts[3].y+.228,pts[3].z-.122)],r*.53,13,2);
   }
   for(let k=-2;k<=2;k++){
     const zz=z+k*.159,x=2.467+Math.abs(k)*.035;
     const h=.328+random()*.315;
     const p=[V(2.651,y-h,zz-.106),V(x,y-h*.528,zz-.057),V(x-.008,y,zz),V(x,y+h*.614,zz+.084),V(2.709,y+h,zz+.065)];
     cord(k%2===0?flesh:rubber,p,k===0?.214:.164,22,1);
     for(let j=0;j<4;j++) {
       const yy=y-h*.32+j*h*.207+random()*.085;
       cord(j===1?rust:flesh,[V(x-.104,yy-.046,zz-.024),V(x-.171,yy,zz+.015),V(x-.094,yy+.089,zz+.055)],.045+random()*.031,8,1);
     }
   }
   for(let j=0;j<13;j++) {
      const oz=(random()-.5)*.614, h=.406+random()*.675;
      const x=2.331+random()*.092;
      cord(j%4?flesh:rubber,[V(x,y,z+oz),V(x-.046,y-.31,z+oz-.046),
        V(x-.036,y-.523,z+oz+.043),V(x-.047,y-.633-h*.52,z+oz+.005)],.013+random()*.019,11,2);
   }
   for(let j=0;j<5;j++){
     const q=z+.114*j-.15, drift=(random()-.5)*.71;
     cord(j%2?rubber:flesh,[V(2.621,y+.112,q),V(2.446,y-.453,q+drift*.49),
       V(2.361,.46,q+.113+drift),V(2.282,.132,q+.192+drift*1.4),V(2.106,.067,q+.175+drift*1.56),
       V(1.745,.033,q+.267+drift*2),V(1.328+random()*.235,.023,q+(random()-.5)*.899+drift*2.5)],.045+random()*.044,26,2);
   }
   // Shingled chitin grows around the open cleft in the central mycelium.
   cord(rubber,[V(2.492,y-.536,z-.135),V(2.254,y-.215,z-.065),V(2.233,y+.069,z),
     V(2.28,y+.288,z+.02),V(2.466,y+.415,z+.035)],.107,17,1);
   for(const s of both){
      for(let j=0;j<8;j++){
         const a=j/7, yy=y-.307+.592*a+.016*s;
         const off=s*(.074+Math.sin(a*PI)*.101),blend=.039*(random()-.5);
         const zz=z-.081+.106*a;
         cord(j%3===1?rust:flesh,[V(2.369,yy-.08,zz+1.42*off),V(2.242,yy+.026,zz+off),
           V(2.179+blend,yy+.038,zz+.639*off),V(2.15+blend,yy-.016,zz+.47*off)],.06,8,2);
         cord(white,[V(2.236,yy+.015,zz+.853*off),V(2.158+blend,yy+.009,zz+.522*off),
           V(2.119+blend,yy-.028,zz+.137*off)],.016+random()*.015,7,2);
      }
   }
   });
 }


 for(idx=0;idx<count;idx++) {
   zMid=zNear-3-idx*6;offset(zMid);brownout=(idx+section)%2===1;
   floor();pressureArch(-2.592);eachSide(bulkhead);overhead();
   eachSide(()=>{
      hangers();damage();
      const infected=(idx+section+(side>0?1:0))%3===1;
      if((section>=2&&infected)||(idx===count-1&&side===(section%2?1:-1)))colony(side<0?-.785:1.489);
   });
   if(idx%2===1||idx===count-1)results.push(jig.end(scene,'Orpheus / trunk '+section+' / span '+(idx>>1)));
 }
 return results;
}

