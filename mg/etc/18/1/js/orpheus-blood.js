import * as T from 'three';

// All dimensions are metres. The masks, skin and dry metal response are generated here.
const {abs,PI,sin,cos,hypot,min,max,exp,sqrt,floor,ceil,atan2,pow}=Math;
const tau=2*PI, V=T.Vector3, sat=n=>n<0?0:n>1?1:n;
function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
const resolution=384, row=resolution*4;
function artwork(){
  const N=resolution, rand=random(8319647), sample=(a,b)=>a+(b-a)*rand();
  const masks=new Uint8Array(row*row*4),skin=new Uint8Array(row*row*4);
  const field=new Float32Array(N*N),height=new Float32Array(N*N);
  const grit=Float32Array.from(field,()=>rand()-.5);
  const soil=new Float32Array(N*N);
  for(let size=6,weight=.55;size<=N;size*=2,weight*=.67){
    const blocks=Float32Array.from({length:(size+1)**2},()=>rand()-.5);
    for(let k=0;k<size;k++)blocks[k*(size+1)+size]=blocks[k*(size+1)];
    blocks.set(blocks.subarray(0,size+1),size*(size+1));
    for(let y=0,t=0;y<N;y++){
      let v=y*size/N, iy=floor(v), fy=v-iy;fy*=fy*(3-2*fy);
      for(let x=0;x<N;x++,t++){
        let u=x*size/N, ix=floor(u), fx=u-ix;fx*=fx*(3-2*fx);
        const i=iy*(size+1)+ix,j=i+size+1;
        soil[t]+=(blocks[i]*(1-fx)*(1-fy)+blocks[i+1]*fx*(1-fy)+blocks[j]*(1-fx)*fy+blocks[j+1]*fx*fy)*weight;
      }
    }
  }
  // Construct liquid islands from pooled volumes, capillaries and spray filaments.
  function drop(x,y,a,b,phi=0,load=1){
    let c=cos(phi),s=sin(phi);
    let wx=abs(a*c)+abs(b*s),wy=abs(a*s)+abs(b*c);
    const x0=max(3,floor(x-wx)),x1=min(N-3,ceil(x+wx));
    const y0=max(3,floor(y-wy)),y1=min(N-3,ceil(y+wy));
    c/=a;s/=a;
    for(let j=y0;j<=y1;j++){
      const yy=j-y;
      for(let i=x0;i<=x1;i++){
        const xx=i-x,u=xx*c+yy*s,v=(yy*c-xx*s)*a/b;
        const d=1-u*u-v*v;
        if(d>0)field[j*N+i]+=d*load;
      }
    }
  }
  function fan(x,y,n,size,reach,dir,spread){
    for(let i=0;i<n;i++){
      const ang=dir+sample(-1,1)*spread, d=reach*(.055+.945*rand()**2);
      const radius=sample(.54,.97)+size*rand()**3*(1-d/(reach*1.4));
      const stretch=.81+rand()**4*4.4;
      const u=x+d*cos(ang),v=y+d*sin(ang);
      drop(u,v,radius*stretch,radius,ang,sample(.32,1.35));
      if(stretch>2.44&&radius>1.17){
        for(let j=1;j<=5;j++){
          let o=j*radius*stretch*.44;
          drop(u+o*cos(ang),v+o*sin(ang),radius*stretch*.61,radius*(.91-.15*j),ang,.86);
        }
      }
    }
  }
  function pool(){
    const x=N*.5,y=N*.5;
    // A sheet spreads downhill, breaking at seams and coalescing at low spots.
    // A tiny leading bead keeps the edge from forming a radial silhouette.
    const bend=sample(-.7,.7),slope=sample(-.31,.31),phase=rand()*tau;
    drop(x,y,65,42,slope,3.22);
    for(let i=0;i<205;i++){
      const u=sample(-1,1),v=sample(-1,1);
      const a=102*u,b=(61+sin(u*5.8+phase)*22-abs(u)*21)*v;
      const r=sample(6,33)*(.99-.45*abs(v));
      drop(x+a,y+b+a*slope+a*u*bend,r*1.18,r,slope+u*bend,.83);
    }
    for(let i=0;i<7;i++){
      let u=x+sample(-94,94),v=y+sample(-32,32)+(u-x)*slope;
      let a=phase+sample(-2,2),reach=sample(38,102);
      const w=sample(5,24);
      for(let j=0;j<reach;j+=1.64){
        const t=j/reach,r=w*(.9-.29*t+.31*cos(t*9.7));
        if(u<18||u>N-18||v<18||v>N-18)break;
        drop(u,v,r*1.24,r,a,.55);
        u+=cos(a)*2.14;v+=sin(a)*2.14;
        a+=sample(-.31,.34);
      }
      drop(u,v,w*.71,w*.58,a,.92);
      fan(u,v,44,2.24,66,a,1.44);
    }
    fan(x,y,575,3.72,178,phase,PI);
    fan(x,y,277,2.21,192,slope,.49);
    for(let i=0;i<35;i++){
      const u=x+sample(-121,121),v=y+sample(-86,82);
      drop(u,v,sample(1.3,8),sample(1.4,4.2),sample(-1,1),-sample(.85,5))
    }
  }
  function streak(){
    const cy=N*.5,cx=N*.31;
    const bend=sample(-36,37);
    for(let j=0;j<115;j++){
      const offset=sample(-61,61),reach=sample(96,273)-abs(offset)*sample(-.2,.45);
      let y=cy+offset,x=cx+sample(-29,17),wide=sample(.46,3.7);
      for(let m=0;m<reach;m+=2){
        const t=m/reach,r=wide*(1-.77*t);
        if(rand()<1-.36*t)drop(x+m,y+bend*t*t,6,r,t*.1,sample(.12,.53));
        y+=sample(-.52,.53);
      }
    }
    for(let i=0;i<39;i++)drop(cx+sample(-50,29),cy+sample(-61,56),sample(16,41),sample(5,19),sample(-.48,.41),.74);
    fan(cx,cy,470,4.4,172,0,PI);
  }
  function palm(){
    // An interrupted transfer on a pressure door, leaving gaps at the joints.
    const ridge=(x,y,rx,ry,a)=>{
      const c=cos(a),s=sin(a);
      for(let i=0;i<93;i++){
        const t=sample(-PI,PI),r=sqrt(rand()),u=rx*r*cos(t),v=ry*r*sin(t);
        drop(x+u*c-v*s,y+v*c+u*s,sample(1,6),sample(2,9),a,sample(.21,.67));
      }
      drop(x,y,rx*.91,ry*.96,a,.46);
    };
    const fingers=[[126,230,-.29,83,12],[160,247,-.108,104,14],[197,250,.089,115,14],[234,242,.22,106,15]];
    for(const [x,y,ang,len,r] of fingers){
      for(const [s,h] of [[.17,.16],[.52,.141],[.846,.16]])ridge(x+sin(ang)*s*len,y+cos(ang)*s*len,r,len*h,-ang);
    }
    ridge(296,204,17,24,-.68);ridge(267,179,16,19,-.91);
    ridge(224,152,32,49,-.58);ridge(201,124,21,21,-.41);
    ridge(144,154,19,49,.24);ridge(153,133,17,24,-.27);
    ridge(154,204,34,24,.31);ridge(192,218,42,17,.13);ridge(227,211,29,13,.19);
    drop(184,177,57,61,.14,.74);drop(188,128,45,27,.1,.68);
    for(let i=0;i<112;i++){
      const x=sample(133,232),reach=sample(8,91);
      for(let j=0;j<reach;j+=2.3)drop(x+sin(.073*j)*1.5+j*.21,137-j,.93,5,-.24,sample(.13,.31)*(1-j/reach));
    }
    for(let j=0;j<17;j++){
      const x=sample(132,237),len=sample(21,86),w=sample(.74,3.48);
      for(let i=0;i<len;i+=1.7){
        drop(x+sin(i*.056)*1.41,125-i,w*(1-i/len*.91),2.7,0,sample(.22,.47));
      }
      drop(x+sin(len*.056)*1.41,125-len,w*.89,w*1.33,0,.74);
    }
    for(let j=0;j<7;j++){
      let x=sample(119,148),y=sample(134,212),dir=sample(-.46,.47);
      for(let i=0;i<44;i++){
        drop(x,y,2.2,.86,dir,-sample(.48,1.85));x+=1.97;y+=sin(dir);dir+=sample(-.08,.08);
      }
    }
    for(let i=0;i<field.length;i++){
      field[i]=max(0,field[i]*.68+min(0,grit[i]-.02)*1.25+min(0,soil[i])*.93);
    }
  }
  function wall(){
    const x=N*.49,y=N*.68;
    fan(x,y,417,5.1,175,sample(-1.3,1.3),PI);
    for(let i=0;i<100;i++)drop(x+sample(-79,79),y+sample(-33,34),sample(2,27),sample(1.8,12),sample(-.28,.38),.73);
    for(let j=0;j<27;j++){
      let xx=x+sample(-100,100),top=y+sample(-32,32),len=14+rand()**2*221;
      const r=sample(.67,2.6);
      for(let i=0;i<len;i+=1.45){
        const w=r*(.74+.19*sin(.27*i)+.33*rand());
        drop(xx,top-i,w,2.5,.001,sample(.51,.86));
        xx+=sample(-.32,.32)
      }
      drop(xx,top-len,r*1.48,r*2.24,.03,1.11);
    }
  }
  function stamp(){
    const x=N*.5;
    // Seven 39 mm lugs at the same pitch as the pressure boot.
    for(let i=0;i<7;i++){
      let y=69+41*i,r=.84+.14*sin(PI*(i+.5)/7);
      for(let side of [-1,1]){
        for(let j=0;j<22;j++){
          drop(x+side*r*sample(9,74),y+sample(-11,11),sample(4,16)*r,sample(3,8),side*(-.16+.12*rand()),sample(.21,.72));
        }
        drop(x+side*r*72,y,9*r,17,.12*side,.57);
        drop(x+side*r*39,y,42*r,16,.06*side,.33);
      }
    }
    fan(x,189,339,2.3,157,0,PI);
  }
  function steel(){
    for(let i=0;i<88;i++){
      const q=rand()*tau, d=sample(41,137);
      drop(192+d*.62*cos(q),192+d*.62*sin(q),d*.62,sample(.51,5.7),q,sample(.16,1.02));
    }
    drop(192,192,157,151,0,.44);drop(192,192,72,68,0,.85);drop(192,192,34,30,0,1.57);
    for(let j=0;j<21;j++){
      const a=j*tau/21;
      drop(192+cos(a)*39,192+sin(a)*38,sample(6,18),sample(3,11),a,1.2)
    }
  }
  for(let tile=0;tile<16;tile++){
    height.fill(0);field.fill(0);
    if(tile<4)pool();
    else if(tile<6)streak();
    else if(tile===6)palm();
    else if(tile<10)wall();
    else if(tile<14){
      let x=151+rand()*58,y=N*.49;
      fan(x,y,249,5.15,166,sample(-1,1),PI);fan(x,y,195,3.22,174,0,.72);
      for(let i=0;i<54;i++){
        const u=sample(-.98,1);
        drop(x+u*112,y+sample(-87,77),sample(1,13),sample(.72,7),sample(-.29,.29),sample(.45,1.27));
      }
      if(tile%2===0)for(let i=0;i<24;i++)drop(x+sample(-27,34),y+sample(-26,24),sample(8,24),sample(4,14),rand()*PI,sample(.43,1.31));
    }
    else if(tile===14)stamp();
    else steel();
    const sx=(tile%4)*N,sy=floor(tile/4)*N;
    for(let y=0;y<N;y++){
      let i=y*N,px=((sy+y)*row+sx)*4;
      for(let x=0;x<N;x++,i++,px+=4){
        const g=soil[(i+tile*19789)%soil.length], h=grit[i];
        const warp=tile<4?1.96:1;
        const sampleIndex=i+Math.round(g*8*warp)+Math.round(soil[(i+31673)%soil.length]*7*warp)*N;
        const f=field[sampleIndex]||0;
        const opacity=sat(min(x-3,y-3,N-x-4,N-y-4)*.25);
        const isSteel=tile===15;
        if(isSteel){
          const dx=x-192,dy=y-192,q=atan2(dy,dx);
          const r=sqrt(dx*dx+dy*dy)+g*39+h*9+4*sin(q*9+2.3)+sin(q*15)*3.2;
          const rim=exp(-((r-39)**2)*.012),center=r<33?1:0;
          const chip=sat(.39+g*2.77+.35*sin(q*7.3)+.54*h);
          const l=sat(rim*chip*sample(.12,.79)+.033+.13*max(0,g)+.11*(1-sat(f*1.12)));
          masks[px]=l*254;masks[px+1]=l*239;masks[px+2]=l*222;
          masks[px+3]=sat((f-.076-h*.19-g*.35)*1.64)*opacity*255;
          height[i]=sat((f-.31)*.66)*(-center*.84+rim*chip+h*.83+g*.68);
          skin[px+3]=sat(.72+g*.26-rim*.38)*255;
        }else{
          const load=sat(f*.71);
          const thin=sat((f-.065-.12*h-.28*g)*2.35);
          const ring=exp(-((f-.64)**2)*8);
          const tone=sample(.94,1.04)*(.34-.103*load+.014*ring+g*.138);
          masks[px]=255*sat(tone*1.27);masks[px+1]=255*sat(tone*.112+.009);
          masks[px+2]=255*sat(tone*.079+.004);
          masks[px+3]=sat((.63*thin+.37*load)*1.18)*opacity*255;
          height[i]=(load*.57+.31*ring+.013*h+.21*g)*thin;
          skin[px+3]=sat(.35-.23*load+g*.158+h*.053)*255;
        }
      }
    }
    for(let y=0;y<N;y++){
      let i=y*N,px=((sy+y)*row+sx)*4;
      for(let x=0;x<N;x++,i++,px+=4){
        const xn=((height[i-1]||0)-(height[i+1]||0))*.71;
        const yn=((height[i-N]||0)-(height[i+N]||0))*.71;
        let norm=127/sqrt(1+xn*xn+yn*yn);
        skin[px]=128+xn*norm;skin[px+1]=128+yn*norm;skin[px+2]=128+norm
      }
    }
  }
  const tex=(a,isColor=false)=>{
    const t=new T.DataTexture(a,row,row);
    if(isColor)t.colorSpace=T.SRGBColorSpace;
    t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
    t.anisotropy=6;t.generateMipmaps=true;t.needsUpdate=true;return t;
  };
  return [tex(masks,true),tex(skin)]
}


// The deposits are clipped to actual pressure plates, grilles, drain channels,
// door leaves and recessed panels. A receiver is a spatial index
// over projected triangles. It also supplies the height at particle contact.
function receiver(axis,sign){
  const grids=new Map();
  const cell=.34;
  const code=(i,j)=>i*8192+j;
  let token=0;
  function add(ax,ay,az,bx,by,bz,cx,cy,cz,nx,ny,nz,leaf){
    const ax0=axis===0?ax:axis===1?az*sign:ax*sign;
    const ay0=axis===0?-az:ay;
    const ax1=axis===0?bx:axis===1?bz*sign:bx*sign;
    const ay1=axis===0?-bz:by;
    const ax2=axis===0?cx:axis===1?cz*sign:cx*sign;
    const ay2=axis===0?-cz:cy;
    const du1=ax1-ax0,dv1=ay1-ay0,du2=ax2-ax0,dv2=ay2-ay0;
    const det=du1*dv2-du2*dv1;
    if(det<.000016)return;
    const lowX=floor(min(ax0,ax1,ax2)/cell), hiX=floor(max(ax0,ax1,ax2)/cell);
    const lowY=floor(min(ay0,ay1,ay2)/cell), hiY=floor(max(ay0,ay1,ay2)/cell);
    const ref=[ax0,ay0,ax,ay,az,ax1,ay1,bx,by,bz,ax2,ay2,cx,cy,cz,nx,ny,nz,leaf,0];
    for(let x=lowX;x<=hiX;x++)for(let y=lowY;y<=hiY;y++){
      let key=code(x,y), arr=grids.get(key);
      if(!arr){arr=[];grids.set(key,arr)}
      arr.push(ref)
    }
  }
  function depth(u,v){
    const list=grids.get(code(floor(u/cell),floor(v/cell)));
    let top=-Infinity;
    if(list)for(let t of list){
      const dx=u-t[0],dy=v-t[1],x1=t[5]-t[0],x2=t[10]-t[0],y1=t[6]-t[1],y2=t[11]-t[1];
      const l=x1*dy-y1*dx,r=dx*y2-dy*x2;
      const det=x1*y2-y1*x2;
      if(l>=0&&r>=0&&l+r<=det){
        const a=axis===0?3:axis===1?2:4;
        const p=t[a]+((t[a+5]-t[a])*r+(t[a+10]-t[a])*l)/det;
        top=max(top,axis===0?p:axis===1?-sign*p:sign*p)
      }
    }
    return top
  }
  function stamp(batch,u,v,w,h,angle,birth,tile,alpha){
    let tokenId=++token;
    let c=cos(angle),s=sin(angle);
    let ex=(abs(c*w)+abs(s*h))*.5,ey=(abs(c*h)+abs(s*w))*.5;
    const hiX=floor((u+ex)/cell),hiY=floor((v+ey)/cell);
    for(let i=floor((u-ex)/cell);i<=hiX;i++)for(let j=floor((v-ey)/cell);j<=hiY;j++){
      const list=grids.get(code(i,j));if(!list)continue;
      for(let f of list){
        if(f[19]===tokenId)continue;
        f[19]=tokenId;
        if(u+ex<min(f[0],f[5],f[10])||u-ex>max(f[0],f[5],f[10])||
           v+ey<min(f[1],f[6],f[11])||v-ey>max(f[1],f[6],f[11]))continue;
        let pp=[];
        for(let k=0;k<15;k+=5){
          let x=f[k]-u,y=f[k+1]-v;
          pp.push([.5+(x*c+y*s)/w,.5+(-x*s+y*c)/h,f[k+2],f[k+3],f[k+4]]);
        }
        // Sutherland–Hodgman clipping carries world coordinates alongside UVs.
        for(let n=0;n<4&&pp.length>2;n++){
          const l=n%2,b=n<2?0:1;
          const next=[];
          let prev=pp[pp.length-1],inside=b===0?prev[l]>=0:prev[l]<=1;
          for(const vertex of pp){
            const state=b===0?vertex[l]>=0:vertex[l]<=1;
            if(inside!==state){
              const t=(b-prev[l])/(vertex[l]-prev[l]),point=[];
              for(let d=0;d<5;d++)point.push((1-t)*prev[d]+t*vertex[d]);
              next.push(point);
            }
            if(state)next.push(vertex);
            prev=vertex;inside=state;
          }
          pp=next;
        }
        for(let k=2;k<pp.length;k++)batch.triangle(pp[0],pp[k-1],pp[k],f,birth,tile,alpha)
      }
    }
  }
  return {add,stamp,depth}
}
// Keep moving panels in their own local space. Lookup and projection both
// track the aperture while previously deposited marks slide with the leaves.
function gateReceiver(sign,leaves,index){
  const frame=receiver(2,sign),lhs=receiver(2,sign),rhs=receiver(2,sign);
  function shift(){return sign*abs(leaves[index]?.position.x||0)}
  return {
    add(...args){
      const leaf=args[12];
      (leaf===0?frame:leaf<0?lhs:rhs).add(...args);
    },
    depth(u,v){
      const dx=shift();
      return max(frame.depth(u,v),lhs.depth(u+dx,v),rhs.depth(u-dx,v))
    },
    stamp(batch,u,v,...params){
      const dx=shift();
      frame.stamp(batch,u,v,...params);
      lhs.stamp(batch,u+dx,v,...params);
      rhs.stamp(batch,u-dx,v,...params);
    }
  }
}
function indexSector(scene,zone){
  const leaves=[];
  const floorPlate=receiver(0,1),right=receiver(1,1),left=receiver(1,-1);
  const near=gateReceiver(-1,leaves,0),far=gateReceiver(1,leaves,1);
  const side=zone%2===0?2.01:5.03, cut=zone%2===0?3.47:5.95;
  function extract(group,lock){
    if(!group)return;
    group.updateWorldMatrix(true,true);
    group.traverse(o=>{
      if(!o.isMesh||!o.material?.isMeshStandardMaterial||o.isSkinnedMesh||o.name.startsWith('Ventilation / impeller'))return;
      const a=o.geometry.attributes.position;if(!a)return;
      const attr=a.isInterleavedBufferAttribute?a.data:a;
      const stride=a.isInterleavedBufferAttribute?attr.stride:3,off=a.offset||0;
      const arr=attr.array,idx=o.geometry.index?.array;
      const m=o.matrixWorld.elements;
      // Stationary structure is authored in metre space with translation-only roots.
      if(abs(m[0]-1)+abs(m[5]-1)+abs(m[10]-1)>.00001)return;
      let ox=m[12],oy=m[13],oz=m[14],leaf=0;
      if(lock&&o.parent!==group){
        const item=group.children.filter(k=>k.isGroup).indexOf(o.parent);
        if(item>=0){
          leaf=(item?1:-1)*(lock===near?1:2);ox-=o.parent.position.x;
          leaves[abs(leaf)-1]=o.parent;
        }
      }
      const size=idx?.length||a.count;
      for(let i=0;i<size;i+=3){
        const p=(idx?idx[i]:i)*stride+off,q=(idx?idx[i+1]:i+1)*stride+off,r=(idx?idx[i+2]:i+2)*stride+off;
        const ax=arr[p]+ox,ay=arr[p+1]+oy,az=arr[p+2]+oz;
        if(ay>3.81||ay<-.53||abs(ax)>cut)continue;
        const bx=arr[q]+ox,by=arr[q+1]+oy,bz=arr[q+2]+oz;
        const cx=arr[r]+ox,cy=arr[r+1]+oy,cz=arr[r+2]+oz;
        const dx=bx-ax,dy=by-ay,dz=bz-az,ex=cx-ax,ey=cy-ay,ez=cz-az;
        const nx=dy*ez-dz*ey,ny=dz*ex-dx*ez,nz=dx*ey-dy*ex;
        let put=lock;
        if(!put){
          if(ny>.000016&&min(ay,by,cy)<.064&&max(ay,by,cy)>-.034)put=floorPlate;
          else if(ax>side&&nx<-.000016)put=right;
          else if(ax<-side&&nx>.000016)put=left;
          else continue
        }
        const d=1/sqrt(nx*nx+ny*ny+nz*nz);
        if(put===floorPlate&&ny*d<.39)continue;
        if((put===right||put===left)&&abs(nx*d)<.28)continue;
        put.add(ax,ay,az,bx,by,bz,cx,cy,cz,nx*d,ny*d,nz*d,leaf);
      }
    })
  }
  extract(scene.getObjectByName('Orpheus / deck '+zone),null);
  extract(scene.getObjectByName('Pressure lock '+zone),near);
  extract(scene.getObjectByName('Pressure lock '+(zone+1)),far);
  return {floorPlate,right,left,near,far,leaves}
}
function deposits(scene,clock,mirror){
  const [map,normalMap]=artwork(),slide={value:new T.Vector2()};
  const mat=new T.MeshStandardMaterial({name:'Serum and oxide',map,normalMap,metalness:.014,roughness:.28,alphaTest:.062,
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-1,polygonOffsetFactor:-.38});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.bloodClock=clock;shader.uniforms.leafSlide=slide;
    if(mirror){
      shader.uniforms.deckTexture=mirror.tex;shader.uniforms.deckView=mirror.mat;shader.uniforms.deckActive=mirror.on;
      shader.fragmentShader='#define WET_DECK\nuniform sampler2D deckTexture;uniform mat4 deckView;uniform float deckActive;\n'+shader.fragmentShader;
    }
    shader.vertexShader='attribute vec4 deposition;uniform float bloodClock;uniform vec2 leafSlide;varying vec4 wet;varying vec2 spot;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      wet=vec4(max(0.,bloodClock-deposition.x),deposition.yzw);
      float age=wet.x;
      float expansion=wet.y<3.5?1.:wet.y<14.5?.57+.43*(1.-exp(-age*28.)):1.;
      spot=(uv-.5)/expansion+.5;
      vMapUv=(vec2(mod(wet.y,4.),floor(wet.y/4.))+spot)*.25;
      vNormalMapUv=vMapUv;
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.x+=sign(wet.w)*(abs(wet.w)<1.5?leafSlide.x:leafSlide.y);
    `);
    shader.fragmentShader='varying vec4 wet;varying vec2 spot;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      if(min(spot.x,spot.y)<0.||max(spot.x,spot.y)>1.)discard;
      #include <map_fragment>
      float stainAge=smoothstep(8.,95.,wet.x);
      float oxide=step(14.5,wet.y);
      float wall=step(6.5,wet.y)*(1.-step(9.5,wet.y));
      float track=max(0.,.65-spot.y);
      float runout=1.-wall*smoothstep(.11+wet.x*.19,.18+wet.x*.19,track);
      diffuseColor.a*=wet.z*runout;
      // Hold the interior still as the front advances into the floor grain.
      if(wet.y<3.5&&wet.x<4.){
        vec2 d=spot-.5;
        float pressure=.071+.74*(1.-exp(-wet.x*.93));
        float travel=length(d)+.023*sin(d.x*44.+cos(d.y*8.))+.041*cos(d.y*21.+3.*d.x);
        diffuseColor.a*=smoothstep(-.027,.014,pressure-travel);
      }
      diffuseColor.rgb*=mix(vec3(1.17,.72,.67),vec3(.55,1.35,.68),stainAge*(1.-oxide));
      if(wet.y>5.5&&wet.y<6.5)diffuseColor.rgb*=.65;
    `).replace('#include <roughnessmap_fragment>',`
      float roughnessFactor=min(.92,texture2D(normalMap,vNormalMapUv).a+stainAge*(1.-oxide)*.31);
    `).replace('#include <metalnessmap_fragment>',`
      float metalnessFactor=mix(.012,.57,oxide);
    `).replace('#include <opaque_fragment>',`
      float burn=exp(-length(spot-.5)*14.)*oxide*exp(-4.7*wet.x);
      outgoingLight+=vec3(17.6,4.74,.38)*burn;
      #ifdef WET_DECK
        if(deckActive>.5&&stainAge<.99&&oxide<.5){
          vec3 up=mat3(viewMatrix)*vec3(0.,1.,0.);
          float level=dot(normal,up);
          if(level>.86){
            vec3 eye=normalize(vViewPosition);
            vec4 clip=deckView*vec4(-vViewPosition,1.);
            vec2 coord=clip.xy/clip.w*.5+.5+(normal-up).xy*vec2(.052,.091);
            float incidence=max(.0,dot(eye,normal));
            float fresnel=.067+.93*pow(1.-min(1.,incidence),5.);
            float gloss=smoothstep(.85,.989,level)*(.98-stainAge)*smoothstep(.02,.17,dot(up,eye));
            vec3 reflection=texture2D(deckTexture,coord,.63+3.1*roughnessFactor).rgb;
            outgoingLight=mix(outgoingLight,reflection,clamp(fresnel*gloss,0.,.92));
          }
        }
      #endif
      #include <opaque_fragment>
    `);
  };
  const n=114000,stride=12;
  const data=new Float32Array(n*stride),ib=new T.InterleavedBuffer(data,stride).setUsage(T.DynamicDrawUsage);
  const geom=new T.BufferGeometry();
  for(let [key,s,k] of [['position',3,0],['normal',3,3],['uv',2,6],['deposition',4,8]])geom.setAttribute(key,new T.InterleavedBufferAttribute(ib,s,k));
  geom.setDrawRange(0,0);
  const mesh=new T.Mesh(geom,mat);mesh.name='Surface deposits';mesh.renderOrder=1;mesh.frustumCulled=false;mesh.receiveShadow=true;
  scene.add(mesh);
  let count=0,cursor=0,baseline=0,dirty=n,high=0;
  function triangle(a,b,c,f,birth,tile,alpha){
    if(cursor+3>n)cursor=baseline;
    dirty=min(dirty,cursor);high=max(high,cursor+3);
    for(const point of [a,b,c]){
      let i=cursor++*stride;
      data[i++]=point[2]+f[15]*.00048;data[i++]=point[3]+f[16]*.00048;data[i++]=point[4]+f[17]*.00048;
      data[i++]=f[15];data[i++]=f[16];data[i++]=f[17];
      data[i++]=point[0];data[i++]=point[1];data[i++]=birth;data[i++]=tile;data[i++]=alpha;data[i]=f[18]
    }
    count=max(count,cursor);
  }
  function flush(leaves){
    slide.value.set(abs(leaves[0]?.position.x||0),abs(leaves[1]?.position.x||0));
    if(dirty<high){
      // Multiple physics substeps may run before the next render. Coalesce their ranges.
      const prev=ib.updateRanges[0];
      if(prev){
        dirty=min(dirty,prev.start/stride);high=max(high,(prev.start+prev.count)/stride);
        ib.clearUpdateRanges()
      }
      ib.addUpdateRange(dirty*stride,(high-dirty)*stride);ib.needsUpdate=true;
      dirty=n;high=0;geom.setDrawRange(0,count)
    }
  }
  return {triangle,flush,reset(){count=cursor=baseline=high=0;dirty=n;geom.setDrawRange(0,0)},seal(){baseline=min(cursor,n/2)},get count(){return count}};
}


// A wet drop stretches along velocity, then rounds under surface tension.
function droplets(scene,count){
  const geom=new T.BufferGeometry(),positions=[],normal=[],index=[];
  const shape=[[.015,-1],[.38,-.72],[.75,-.27],[1,.29],[.77,.79],[.029,1]];
  for(let j=0;j<shape.length;j++){
    const [r,y]=shape[j],a=shape[max(0,j-1)],b=shape[min(j+1,shape.length-1)];
    const ny=-(b[0]-a[0])/(b[1]-a[1]),d=1/sqrt(1+ny*ny);
    for(let i=0;i<7;i++){
      const s=tau*i/7,u=cos(s),v=sin(s),n=j*7+i,m=j*7+(i+1)%7;
      positions.push(r*u,y,r*v);normal.push(u*d,ny*d,v*d);
      if(j)index.push(n-7,n,m-7,m-7,n,m)
    }
  }
  geom.setAttribute('position',new T.Float32BufferAttribute(positions,3));geom.setAttribute('normal',new T.Float32BufferAttribute(normal,3));geom.setIndex(index);
  const mat=new T.MeshStandardMaterial({roughness:.155,metalness:.011});
  const mesh=new T.InstancedMesh(geom,mat,count*3);
  mesh.count=0;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.name='Surface tension / liquid ligaments';mesh.frustumCulled=false;scene.add(mesh);
  const up=new V(0,1,0),direction=new V(),scale=new V(),rotation=new T.Quaternion(),matrix=new T.Matrix4();
  const tint=new T.Color();
  const position=new V();
  return {
    begin(){mesh.count=0},
    put(a){
      direction.set(a.vx,a.vy,a.vz);const speed=direction.length();
      direction.multiplyScalar(1/max(speed,.00001));rotation.setFromUnitVectors(up,direction);
      position.set(a.x,a.y,a.z);
      const ratio=1+min(6.3,speed*.0138/a.r)*(.32+.68*exp(-a.age*5.5));
      scale.set(a.r*.82,a.r*ratio,a.r*.88);
      matrix.compose(position,rotation,scale);
      const n=mesh.count++;
      mesh.setMatrixAt(n,matrix);
      tint.setRGB(.087+a.shade*.165,.0018+.003*a.shade,.0017+.003*a.shade);
      mesh.setColorAt(n,tint);
      if(a.r>.009&&ratio>2.46){
        for(let j=0;j<2;j++){
          const r=a.r*(j?.178:.37);
          position.addScaledVector(direction,-a.r*ratio*(j?.8:1.41));
          position.x+=r*sin(a.spin);position.z+=r*cos(a.spin);
          scale.set(r,r*ratio*.45,r);matrix.compose(position,rotation,scale);
          mesh.setMatrixAt(mesh.count,matrix);mesh.setColorAt(mesh.count++,tint)
        }
      }
    },
    flush(){
      mesh.visible=mesh.count>0;
      if(!mesh.visible)return;
      mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(0,mesh.count*16);mesh.instanceMatrix.needsUpdate=true;
      mesh.instanceColor.clearUpdateRanges();mesh.instanceColor.addUpdateRange(0,mesh.count*3);mesh.instanceColor.needsUpdate=true
    }
  }
}
function sprites(scene,count,flame){
  const geom=new T.InstancedBufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));geom.setIndex([0,1,2,0,2,3]);geom.instanceCount=0;
  const state=new Float32Array(count*12);const buf=new T.InstancedInterleavedBuffer(state,12,1).setUsage(T.DynamicDrawUsage);
  for(const [n,k] of [['loc',0],['vel',4],['mode',8]])geom.setAttribute(n,new T.InterleavedBufferAttribute(buf,4,k));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    blending:flame?T.AdditiveBlending:T.NormalBlending,
    uniforms:{incident:{value:new T.Vector4()},beam:{value:new V()}},
    defines:flame?{HOT_PARTICLES:1}:{},
    vertexShader:`
      attribute vec4 loc,vel,mode;
      uniform vec4 incident;
      uniform vec3 beam;
      varying vec2 q;varying vec4 pulse;varying float light;
      void main(){
        vec4 center=viewMatrix*vec4(loc.xyz,1.);
        q=position.xy;pulse=mode;
        #ifdef HOT_PARTICLES
          vec3 dv=mat3(viewMatrix)*vel.xyz;
          vec2 dir=normalize(dv.xy+vec2(.0001));
          float w=max(loc.w,-center.z*.00064);
          float len=min(.24,length(dv.xy)*.013);
          center.xy+=dir*(w*q.y-min(1.,1.-q.y)*len*.71)+vec2(dir.y,-dir.x)*(2.84*w*q.x);
        #else
          vec3 offset=loc.xyz-incident.xyz;
          float distanceSq=max(.43,dot(offset,offset));
          float x=dot(offset,beam)*inversesqrt(distanceSq);
          light=.116+min(1.25,incident.w*smoothstep(.875,1.,x)/distanceSq);
          float a=mode.z+.37*mode.x;
          center.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*q*loc.w*(.25+.92*pow(mode.x,.57));
        #endif
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:`
      varying vec2 q;varying vec4 pulse;varying float light;
      float hash(vec2 p){
        vec3 h=fract(vec3(p.xyx)*vec3(.113,.121,.373));h+=dot(h,h.yzx+37.123);
        return fract((h.x+h.y)*h.z);
      }
      float noise(vec2 p){
        vec2 a=floor(p),u=fract(p);u=u*u*(3.-2.*u);
        return mix(mix(hash(a),hash(a+vec2(1.,0.)),u.x),mix(hash(a+vec2(0.,1.)),hash(a+1.),u.x),u.y);
      }
      void main(){
        float life=1.-pulse.x;
        #ifdef HOT_PARTICLES
          float tail=smoothstep(-1.,.85,q.y);
          float x=abs(q.x);
          float intensity=(.63*exp(-x*5.1)+3.27*exp(-x*13.))*(.15+.85*tail)*smoothstep(0.,.35,1.-q.y);
          float heat=life*pulse.w;
          vec3 thermal=mix(vec3(1.79,.061,.009),vec3(5.93,2.11,.41),heat);
          thermal+=vec3(2.7,4.1,5.1)*smoothstep(.78,1.09,heat)*tail;
          gl_FragColor=vec4(thermal,intensity*life*life);
        #else
          float d=length(q);if(d>1.)discard;
          vec2 p=q*3.87+vec2(pulse.z*12.,pulse.y*9.);
          float f=noise(p)+.48*noise(p*2.92+pulse.x*1.42)+.24*noise(p*6.73+2.*pulse.x);
          float alpha=smoothstep(.13,.93,(1.-d)*1.13+.73*(f-.73))*(1.-d*d)*life*life;
          vec3 cold=vec3(.181,.006,.003)*(.25+.47*f)*light;
          vec3 hot=vec3(.121,.137,.145)*(.57+f*.61)*light+vec3(1.27,.47,.113)*pow(life,7.);
          vec3 tone=mix(cold,hot,pulse.y);
          gl_FragColor=vec4(tone,alpha*pulse.w);
        #endif
      }`
  });
  const mesh=new T.Mesh(geom,material);
  mesh.name=flame?'Cooling arc spall':'Atomized moisture';mesh.frustumCulled=false;mesh.renderOrder=flame?8:4;mesh.visible=false;scene.add(mesh);
  const lamp=!flame&&scene.children.find(o=>o.isSpotLight&&o.map);
  function put(a){
    let n=12*geom.instanceCount++;
    state[n++]=a.x;state[n++]=a.y;state[n++]=a.z;state[n++]=a.r;
    state[n++]=a.vx;state[n++]=a.vy;state[n++]=a.vz;state[n++]=0;
    state[n++]=sat(a.age/a.life);state[n++]=a.steel?1:0;state[n++]=a.spin;state[n]=a.shade;
  }
  return {begin(){geom.instanceCount=0},put,flush(){
    mesh.visible=geom.instanceCount>0;
    if(lamp&&mesh.visible){
      const p=lamp.position;
      material.uniforms.incident.value.set(p.x,p.y,p.z,lamp.intensity*.21);
      material.uniforms.beam.value.subVectors(lamp.target.position,p).normalize();
    }
    if(mesh.visible){buf.clearUpdateRanges();buf.addUpdateRange(0,12*geom.instanceCount);buf.needsUpdate=true}
  }}
}
function story(planes,batch,pools,z,startTime){
  const {floorPlate:g,right,left,far}=planes;
  const rand=random(43288+z*712),r=(a,b)=>a+(b-a)*rand();
  const offset=z*24;
  function dried(x,d,width,length,angle,tile,opacity=.87,age=105){
    g.stamp(batch,x,offset+d,width,length,angle,startTime-age,tile,opacity)
  }
  function spill(x,d,w,age){
    const a=r(-1.34,1.34),tile=floor(r(0,4));
    dried(x,d,w,w*.91,a,tile,.94,age);
    if(age<30)pools.push({x,z:-offset-d,r:w*.28,tile,at:startTime-age});
    for(let i=0;i<5;i++){
      let a=r(0,tau),dist=r(.24,.49)*w;
      dried(x+cos(a)*dist,d+sin(a)*dist,r(.1,.43)*w,r(.12,.46)*w,r(0,tau),10+i%4,r(.49,.93),age)
    }
  }
  function trail(x,d,angle,span){
    const c=cos(angle),s=sin(angle);
    for(let i=0;i<2;i++){
      const k=i?-.144:.153;
      dried(x-s*k,d+c*k,span*1.21,.48,angle,4+floor(rand()*2),.72)
    }
    for(let j=0;j<17;j++){
      const t=r(-.49,.73)*span,w=r(.13,.59);
      dried(x+t*c+r(-.25,.25),d+t*s+r(-.25,.25),w,w*.78,angle,10+j%4,r(.58,.96))
    }
  }
  function stride(x,d,angle,n){
    for(let j=0;j<n;j++){
      let k=j%2?.133:-.133,step=.51*j;
      dried(x+step*cos(angle)-k*sin(angle),d+step*sin(angle)+k*cos(angle),.35,.453,angle-PI*.5+k*.75,14,.92-.087*j);
    }
  }
  function spat(side,d,y,w,h,age=22){
    const surf=side>0?right:left;
    surf.stamp(batch,-side*(offset+d),y,w,h,0,startTime-age,7+floor(rand()*3),.88);
    for(let j=0;j<10;j++){
      const s=r(.15,.59);
      surf.stamp(batch,-side*(offset+d)+r(-.72,.72),y+r(.07,.66),s,s*.87,rand()*tau,startTime-age,10+j%4,r(.62,.94))
    }
  }
  if(z===0){
    trail(-.71,9.67,1.225,3.38);spill(-.28,11.02,1.67,12);stride(-.03,11.19,1.806,5);
    spat(1,13.84,1.17,1.76,2.06);spill(1.29,14.42,1.49,45);
    spill(.45,18.63,1.85,6);trail(.61,19.71,1.14,1.91);
    far.stamp(batch,-.79,1.51,.336,.344,.23,startTime-15,6,.96);
  }else if(z===1){
    stride(.91,5.1,.75,5);spill(3.21,7.14,2.44,93);trail(3.39,8.33,1.18,3.44);
    spill(-2.49,14.53,2.01,12);trail(-1.14,15.03,.42,3.61)
  }else if(z===2){
    spat(-1,4.07,1.16,2.01,2.21);spill(-1.09,4.69,1.44,35);stride(-.92,4.97,1.46,7);
    trail(.64,12.77,1.83,3.81);spill(.21,13.93,1.7,7);
    far.stamp(batch,.26,1.31,1.46,2.62,0,startTime-97,8,.78);
  }else if(z===3){
    spill(.09,6.78,2.73,8);trail(-1.76,7.73,2.66,4.58);spill(-3.46,8.59,2.27,80);
    spill(2.04,13.61,2.97,2.1);trail(1.64,15.15,1.81,4.87);spill(.18,20.32,2.35,78)
  }else if(z===4){
    spill(1.03,6.41,1.72,92);spat(1,6.42,.81,1.74,1.67);
    stride(.69,6.49,1.89,6);spill(-.93,11.51,2.31,71);spat(-1,11.84,.94,1.73,2.23);
    trail(.41,18.81,1.36,3.53);spill(.91,20.63,1.95,8)
  }else if(z===5){
    trail(-2.86,6.27,1.12,4.81);spill(-1.87,8.33,2.6,8);
    stride(-1.39,8.57,.74,6);spill(1.52,11.77,2.09,20);trail(2.42,12.97,1.17,3.01);spill(3.77,15.04,3.1,4)
  }else{
    stride(1.28,3.42,1.92,8);trail(-.51,10.61,1.34,2.72);spill(-.27,10.49,1.37,4);
    spat(1,18.73,1.27,1.83,2.5);spill(.99,18.32,1.72,10);stride(.92,18.75,1.72,7);
    far.stamp(batch,-.21,1.14,1.37,1.71,0,startTime-68,9,.86);
    far.stamp(batch,.534,1.17,-.351,.362,-.48,startTime-47,6,.92)
  }
}


// Semi-implicit ballistic integration. Large drops transfer to the indexed hull,
// fine droplets turn to mist, hot metal can skip and rebound before cooling.
export function createBlood(scene,mirror){
  if(typeof window==='undefined')return {update(){},impact(){},clear(){},track(){}};
  const clock={value:0},batch=deposits(scene,clock,mirror),rng=random(140167);
  const sample=(a,b)=>a+(b-a)*rng();
  const budget=464;
  const active=Array.from({length:budget},()=>({live:false}));
  const drops=droplets(scene,budget),smoke=sprites(scene,budget,false),sparks=sprites(scene,budget,true);
  const planeCache=new Map(),pools=[],pending=[],boot=[0,0];
  let zone=-1,planes,head=0,side=0,handle;
  function build(z){
    if(!planeCache.has(z))planeCache.set(z,indexSector(scene,z));
    return planeCache.get(z)
  }
  function clear(){
    for(const p of active)p.live=false;
    for(const mesh of [drops,smoke,sparks]){mesh.begin();mesh.flush()}
    pending.length=0;pools.length=0;
    boot[0]=boot[1]=0;batch.reset();zone=-1;head=0;side=0;
  }
  function change(z){
    clear();zone=z;planes=build(z);
    for(const k of planeCache.keys())if(abs(k-z)>1)planeCache.delete(k);
    story(planes,batch,pools,z,clock.value);batch.seal();
    if(z<6&&!planeCache.has(z+1)&&typeof requestIdleCallback==='function'){
      if(handle)cancelIdleCallback(handle);
      handle=requestIdleCallback(()=>{if(zone===z)build(z+1)},{timeout:4000})
    }
  }
  function emit(x,y,z,vx,vy,vz,r,life,steel=false,plume=false,shade=1){
    const a=active[head++%budget];
    a.x=x;a.y=y;a.z=z;a.vx=vx;a.vy=vy;a.vz=vz;a.r=r;a.steel=steel;a.shade=shade;
    a.plume=plume;a.life=life;a.age=0;a.skips=0;a.spin=sample(-3.1,3.1);a.live=true;
    a.drag=plume?1.87:steel?.42:sample(.04,.08)/(r+.009);
    return a
  }
  function residue(x,z,size){
    let tile=floor(rng()*4);
    const a=rng()*tau;
    for(let i=0;i<3&&pools.some(p=>p.tile===tile&&hypot(p.x-x,p.z-z)<3.2);i++)tile=(tile+1)%4;
    planes.floorPlate.stamp(batch,x,-z,size,size*sample(.71,1.06),a,clock.value,tile,.97);
    pools.push({x,z,r:size*.267,tile,at:clock.value});
    if(pools.length>48)pools.shift()
  }
  function track(x,z,yaw,suit){
    if(!planes||zone<0)return;
    side=suit?.stepSide?suit.stepSide>0?1:0:1-side;
    const joint=suit?.bones?.[side?'BootR':'BootL'];
    if(joint){
      joint.updateWorldMatrix(true,false);
      const m=joint.matrixWorld.elements;
      // Sole centre in Boot local space, including the planted foot's toe pitch.
      x=m[12]-.111*m[4]-.061*m[8];z=m[14]-.111*m[6]-.061*m[10];
      yaw=atan2(-m[2],m[0]);
    }else{
      const k=side?.13:-.13;
      x+=k*cos(yaw);z-=k*sin(yaw);yaw-=k*.68;
    }
    if(pools.some(p=>clock.value-p.at<92&&(x-p.x)**2+(z-p.z)**2<p.r**2))boot[side]=.93;
    else if(boot[side]>.085){
      planes.floorPlate.stamp(batch,x,-z,.341,.421,yaw,clock.value,14,boot[side]);
      boot[side]*=.58;
    }
  }
  function contact(x,y,z){
    const near=-zone*24,far=near-24;
    const span=zone%2?5.58:2.34;
    const side=x>0?1:-1;
    if(y<.05)return {surface:planes.floorPlate,u:x,v:-z,x,y:.018,z,nx:0,ny:1,nz:0};
    if(y>(zone%2?8.25:3.72))return {x,y:zone%2?8.25:3.72,z,nx:0,ny:-1,nz:0};
    if(abs(x)>span-.051){
      const s=side>0?planes.right:planes.left;
      const w=s.depth(side*z,y);
      return {surface:s,u:side*z,v:y,x:side*(isFinite(w)?-w-.042:span-.03),y,z,nx:-side,ny:0,nz:0}
    }
    const n=abs(z-near)>abs(z-far)?1:-1;
    const s=n>0?planes.far:planes.near;
    const w=s.depth(n*x,y);
    if(!isFinite(w)&&abs(x)<1.48&&y<2.77)return null;
    return {surface:s,u:x*n,v:y,x,y,z:isFinite(w)?n*(w+.043):n>0?far+.33:near-.33,nx:0,ny:0,nz:n}
  }
  function impact(pos,dir,power=1,kind='blood'){
    if(zone<0)change(max(0,min(6,floor(-pos.z/24))));
    const t=clock.value,steel=kind==='steel',hurt=kind==='hurt',fatal=kind==='fatal';
    const strength=max(.53,min(3,power)),mass=strength**.52;
    let {x,y,z}=pos;
    const len=max(.01,hypot(dir.x,dir.y,dir.z));
    let dx=dir.x/len,dy=dir.y/len,dz=dir.z/len;
    if(steel){
      const c=contact(x,y,z);
      if(!c)return;
      x=c.x;y=c.y;z=c.z;
      const dot=c.nx*dx+c.ny*dy+c.nz*dz;
      dx-=2*dot*c.nx;dy-=2*dot*c.ny;dz-=2*dot*c.nz;
      const scale=sample(.154,.252)*mass;
      if(c.surface)c.surface.stamp(batch,c.u,c.v,scale*(1+.45*(1-abs(dot))),scale,atan2(dz,dx),t,15,.96);
      for(let j=0;j<23;j++){
        const speed=sample(2.23,8.72)*mass,noise=sample(.61,1.39);
        const vx=speed*(dx*.52+c.nx*.38+sample(-noise,noise));
        const vy=speed*(dy*.52+c.ny*.38+sample(-.52,1.07));
        const vz=speed*(dz*.52+c.nz*.38+sample(-noise,noise));
        emit(x,y,z,vx,vy,vz,sample(.00121,.0039),sample(.17,.64),true,false,sample(.56,1.27))
      }
      for(let j=0;j<5;j++){
        emit(x,y,z,dx*.63+sample(-.73,.73),sample(.24,1.83),dz*.63+sample(-.73,.73),sample(.13,.39),sample(.37,.92),true,true,sample(.25,.56))
      }
      return
    }
    if(fatal)pending.push({x:x+dx*.28,z:z+dz*.28,size:1.68*mass,time:t+.34});
    const push=hurt?.21:fatal?.52:.19;
    x-=dx*push;y-=dy*push;z-=dz*push;
    // Back-spray throws a handful of visible threads towards the camera,
    // followed by a wider cone of finer beads and the forward jet.
    const count=ceil((hurt?19:fatal?98:52)*mass);
    for(let j=0;j<count;j++){
      const q=rng()*tau,angle=sample(-.72,.91),s=cos(q),r=sin(q);
      const forward=j%3===0?-1:1;
      const force=sample(1.52,5.16)*mass*(hurt?.77:1);
      const spread=sample(.24,1.22),lift=(fatal?.48:.32)+angle*1.2;
      const bias=forward*sample(.13,1.03);
      const vx=force*(dx*bias+spread*r),vy=force*(dy*bias+lift),vz=force*(dz*bias+spread*s);
      const radius=(.00192+.0178*rng()**2.3)*mass;
      emit(x+sample(-.095,.095),y+sample(-.11,.11),z+sample(-.084,.084),vx,vy,vz,radius,sample(.86,1.48),false,false,rng());
    }
    for(let j=0;j<(hurt?4:fatal?12:8);j++){
      const f=sample(-2.34,.31);
      emit(x+sample(-.16,.16),y+sample(-.15,.15),z,dx*f+sample(-1.55,1.58),sample(-1.18,1.59),dz*f+sample(-1.43,1.22),sample(.207,.39)*mass,sample(.27,.57),false,true,sample(.71,.99));
    }
  }
  function wet(a,surface,u,v,wall){
    if(a.steel||a.r<.0069)return;
    const w=min(.42,a.r*sample(9.7,21.02));
    if(wall)surface.stamp(batch,u,v-w*.27,w,w*1.42,0,clock.value,7+floor(rng()*3),.97);
    else{
      const theta=atan2(-a.vz,a.vx),stretch=min(2.67,1+hypot(a.vx,a.vz)*.35);
      surface.stamp(batch,u,v,w*stretch,w,theta,clock.value,10+floor(rng()*4),sample(.7,1));
    }
  }
  function bounce(a,x,y,z){
    if(!a.steel||a.skips++>=2){a.live=false;return}
    const dot=(a.vx*x+a.vy*y+a.vz*z)*1.46;
    a.vx=(a.vx-x*dot)*.69;a.vy=(a.vy-y*dot)*.69;a.vz=(a.vz-z*dot)*.69;
    a.shade*=.8;
  }
  function update(t,dt,z){
    clock.value=t;
    if(zone!==z)change(z);
    const near=-zone*24,far=near-24,span=zone%2?5.13:2.078;
    for(let i=pending.length-1;i>=0;i--){
      const b=pending[i];
      if(b.time<=t){
        residue(b.x,b.z,b.size);pending.splice(i,1)
      }
    }
    drops.begin();sparks.begin();smoke.begin();
    for(const a of active){
      if(!a.live)continue;
      a.age+=dt;
      if(a.age>=a.life){a.live=false;continue}
      const k=1/(1+dt*a.drag);
      a.vx*=k;a.vz*=k;
      a.vy=(a.vy+(a.plume?.44:-9.81)*dt)*k;
      a.x+=a.vx*dt;a.y+=a.vy*dt;a.z+=a.vz*dt;
      if(a.plume){smoke.put(a);continue}
      if(a.y<.045&&a.vy<0){
        const w=planes.floorPlate.depth(a.x,-a.z);
        if(a.y-a.r<w){
          wet(a,planes.floorPlate,a.x,-a.z,false);a.y=w+a.r;bounce(a,0,1,0)
        }else if(a.y<-.061)a.live=false;
      }
      if(!a.live)continue;
      if(abs(a.x)>span){
        const s=a.x>0?1:-1,wall=s>0?planes.right:planes.left;
        const w=wall.depth(s*a.z,a.y);
        if(-abs(a.x)<=w&&a.vx*s>0){
          wet(a,wall,s*a.z,a.y,true);a.x=-s*(w+.007);bounce(a,-s,0,0)
        }
      }
      if(!a.live)continue;
      if(a.z>near-.53||a.z<far+.53){
        const n=a.z>near-.53?-1:1;
        const wall=n>0?planes.far:planes.near,w=wall.depth(n*a.x,a.y);
        if(n*a.z<w&&a.vz*n<0){
          wet(a,wall,n*a.x,a.y,true);a.z=n*(w+.012);bounce(a,0,0,n)
        }
      }
      if(a.z<far-.05||a.z>near+.05||a.y>(zone%2?8.84:3.82)||abs(a.x)>span+1.16)a.live=false;
      if(a.live)(a.steel?sparks:drops).put(a)
    }
    drops.flush();sparks.flush();smoke.flush();batch.flush(planes.leaves);
  }
  return {update,clear,impact,track}
}

