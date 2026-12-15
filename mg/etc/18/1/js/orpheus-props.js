import * as T from 'three';
import {canvasMap} from 'orpheus-materials.js';
const sides=[-1,1],plane=new T.PlaneGeometry(1,1);
const clamp=T.MathUtils.clamp;
export const sectors=['INTAKE','TURBINE HALL','CRYONICS','THE FOUNDRY','THERMAL SHAFT','THE HEART','TRANSIT','LIFEBOAT 06'];
export function factory(m){
 const caches=new Map();
 // Chamfered billet with a rolled rim, planar texture coordinates.
 function billet(w,h,d,c,b){
   let key=[w,h,d,c,b].join();if(caches.has(key))return caches.get(key);
   const path=new T.Shape(),x=w*.5-b,y=h*.5-b;
   c=Math.min(c,x*.8,y*.8);
   const a=[[-x+c,-y],[x-c,-y],[x,-y+c],[x,y-c],[x-c,y],[-x+c,y],[-x,y-c],[-x,-y+c]];
   a.forEach(([px,py],i)=>i?path.lineTo(px,py):path.moveTo(px,py));path.closePath();
   let g=new T.ExtrudeGeometry(path,{depth:d-2*b,bevelEnabled:b>0,bevelSize:b,bevelThickness:b,bevelSegments:1,curveSegments:1,steps:1});
   g.translate(0,0,b-d*.5);caches.set(key,g);return g;
 }
 function assemble(parent){
   const list=new Map();
   function add(g,mat,x,y,z,rot=0,rx=0,ry=0){
     let batch=list.get(mat);if(!batch){batch={p:[],n:[],uv:[]};list.set(mat,batch)}
     const a=g.attributes,tm=new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rot)),v=new T.Vector3();
     for(let i=0;i<a.position.count;i++){
        v.fromBufferAttribute(a.position,i).applyMatrix4(tm);batch.p.push(v.x+x,v.y+y,v.z+z);
        v.fromBufferAttribute(a.normal,i).applyMatrix4(tm);batch.n.push(v.x,v.y,v.z);batch.uv.push(.5*(a.uv.getX(i)+x),.5*(a.uv.getY(i)+y));
     }
   }
   function B(mat,x,y,z,w,h,d,c=.012,b=.005,ang=0){
     add(billet(w,h,d,c,Math.min(w*.2,h*.2,d*.22,b)),mat,x,y,z,ang)
   }
   function end(){
     for(let [mat,{p,n,uv}] of list){
       const g=new T.BufferGeometry();
       for(let [name,a,size] of [['position',p,3],['normal',n,3],['uv',uv,2]])g.setAttribute(name,new T.Float32BufferAttribute(a,size));
       const o=new T.Mesh(g,mat);o.castShadow=o.receiveShadow=mat.isMeshStandardMaterial;parent.add(o)
     }
     list.clear()
   }
   return {B,add,end}
 }
 function label(parent,x,y,z,w,h,map,brightness=1,side=1){
   let pane=new T.Mesh(plane,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,color:new T.Color().setScalar(brightness)}));
   pane.position.set(x,y,z);pane.scale.set(w,h,1);pane.rotation.y=side<0?Math.PI:0;
   parent.add(pane);return pane;
 }
 function bulkhead(i){
    const root=new T.Group(),panels=[],bars=[],{B,end}=assemble(root);
    root.name='Pressure lock '+i;
    root.position.z=-24*i;
    B(m.dark,0,3.42,0,5.72,1.2,.68,.16,.021);
    B(m.steel,0,3.075,0,3.65,.56,.75,.115,.03);
    const title=canvasMap(1024,128,(c,w,h)=>{
      c.fillStyle='#dbdbbf';c.textAlign='left';c.font='900 92px Arial';c.fillText('0'+(i+1),17,98);
      c.fillStyle='#f29948';c.fillRect(173,22,7,84);
      c.fillStyle='#ced7cf';c.font='bold 56px Arial';c.fillText(sectors[i],225,87);
      for(let j=0;j<6;j++){c.fillRect(865+j*17,40,6,46)}
    });
    for(let s of sides){
      label(root,0,3.07,.383*s,2.64,.33,title,.62,s);
      B(m.dark,s*2.28,1.48,0,1.43,3.12,.62,.09,.024);
      B(m.black,s*1.68,1.47,0,.31,3.0,.72,.047,.012);
      B(m.metal,s*1.53,1.44,0,.13,2.93,.75,.047,.012);
      B(m.steel,s*1.87,1.45,0,.37,2.96,.91,.07,.023);
      B(m.dark,s*1.49,2.71,0,.89,.32,.83,.031,.019,-s*.79);
      B(m.yellow,s*1.51,2.67,0,.67,.13,.858,.02,.008,-s*.79);
      B(m.black,s*1.86,1.65,0,.268,1.33,.94,.065,.014);
      for(let j=0;j<6;j++) B(m.metal,s*1.8,.235+j*.098,0,.31,.06,.94,.015,.003);
      for(let j=0;j<13;j++) B(m.black,s*2.23,.24+j*.19,0,.24,.119,.66,.013);
      for(let k of sides){
        B(m.lightMetal,s*1.86,1.92,.47*k,.075,.525,.013,.022);
        B(m.lamp,s*1.86,1.92,.482*k,.052,.468,.016,.02);
        B(m.yellow,s*1.86,.916,.481*k,.176,.034,.025,.001);
      }
      let leaf=new T.Group();root.add(leaf);panels.push(leaf);
      const {B:b,end:finish}=assemble(leaf);
      b(m.dark,s*.807,1.39,0,1.615,2.85,.226,.05,.009);
      b(m.steel,s*.827,1.408,0,1.479,2.7,.289,.19,.021);
      b(m.black,s*.81,1.405,0,1.28,2.41,.319,.19,.012);
      for(let k of sides){
        b(m.paint,s*.796,1.404+k*.63,0,1.15,1.118,.348,.17,.025);
        b(m.steel,s*.86,1.422+k*.612,0,.844,.838,.367,.121,.016);
        b(m.dark,s*.80,1.428+k*.62,0,.59,.52,.39,.081,.01);
        for(let u=-1;u<=1;u++)b(m.metal,s*(.79+u*.119),1.428+k*.62,0,.055,.42,.402,.018);
        for(let j=0;j<5;j++)b(m.yellow,s*(.24+j*.137),1.43+k*.984,0,.064,.14,.391,.002,.002,-.41);
        b(m.black,s*.063,1.38+k*.813,0,.102,.74,.347,.026,.005);
        for(let u=0;u<5;u++)b(m.brass,s*.065,1.194+u*.112+k*.8,0,.08,.059,.37,.005);
      }
      b(m.metal,s*.74,1.41,0,1.45,.22,.38,.05,.018);
      b(m.black,s*.318,1.406,0,.609,.73,.428,.092,.019);
      b(m.lightMetal,s*.278,1.41,0,.487,.565,.449,.068,.011);
      b(m.black,s*.278,1.406,0,.438,.474,.47,.074,.011);
      for(let j=0;j<3;j++) b(m.warning,s*.266,1.324+j*.085,0,.22,.031,.488,.008,.002);
      finish();
      leaf.traverse(o=>{if(o.material===m.warning)bars.push(o)});
    }
    end();
    return {root,i,panels,bars,amount:0,unlocked:false,update(dt){
      this.amount=clamp(this.amount+dt*(this.unlocked?1.12:-1),0,1);
      const h=this.amount,pressure=clamp((h-.047)/.89,0,1);
      const pin=clamp(h*7,0,1),seal=pin*pin*(3-2*pin);
      const a=pressure*pressure*(3-2*pressure);
      const settle=(1-clamp((h-.831)/.169,0,1))*clamp((h-.831)/.169,0,1);
      panels.forEach((o,j)=>{
        const d=j?1:-1;
        o.position.x=d*(a*1.59+.025*settle*Math.sin((h-.84)*44));
        o.position.z=-d*.038*seal;
      });
      for(let o of bars)o.material=this.unlocked?m.cyan:m.warning;
    }}
 }
 const decals=new Map();
 function tag(type){
    if(decals.has(type))return decals.get(type);
    const tags={med:'SEALANT',data:'ACCESS',cell:'COOLANT',ammo:'ARC  / 10',core:'THERMAL',log:'RCD 4',relay:'LATCH'};
    const mark=canvasMap(512,144,(c,w,h)=>{
      c.fillStyle='#d6c5a3';c.fillRect(0,0,w,h);
      c.fillStyle='#211f19';c.font='900 74px Arial';
      c.fillText(tags[type],15,88,376);
      for(let i=0;i<16;i++){
         c.fillRect(397+i*6,23,1.4+Math.sin(i*167)**2*3,77);
      }
      c.fillRect(17,112,474,4);
      for(let i=0;i<1846;i++){
         const x=w*(.5+.5*Math.sin(i*421.14)),y=h*(.5+.5*Math.sin(i*123.81));
         c.clearRect(x,y,.67+i%5,.88+i%3);
      }
    });
    decals.set(type,mark);return mark;
 }
 function prop(type){
    const root=new T.Group(),{B,add,end}=assemble(root);
    root.name='Equipment / '+type;
    function bolt(mat,x,y,z,r=.006){
      const key='cap'+r;
      if(!caches.has(key))caches.set(key,new T.CylinderGeometry(r*.94,r,r*.54,6).toNonIndexed());
      add(caches.get(key),mat,x,y,z,.16,Math.PI*.5,0);
    }
    function cable(mat,path,d){
       const curve=new T.CatmullRomCurve3(path.map(pos=>new T.Vector3(...pos)));
       add(new T.TubeGeometry(curve,18,d,7,false).toNonIndexed(),mat,0,0,0);
    }
    const power=type==='relay',flag=type==='cell'||type==='data'||power||type==='core';
    const light=flag?m.amber:type==='med'?m.cyan:type==='log'?m.lamp:m.cyan;
    if(power){
      B(m.dark,0,.087,0,.69,.174,.49,.032,.013);
      B(m.metal,0,.496,0,.39,.815,.297,.058,.017);
      B(m.black,0,.564,.135,.278,.619,.071,.041);
      for(let j=0;j<12;j++)B(m.steel,0,.29+.041*j,.173,.231,.026,.024,.005);
      B(m.steel,0,1.112,0,.738,.645,.396,.099,.02);
      B(m.yellow,0,1.114,.192,.666,.57,.075,.083,.009);
      B(m.dark,0,1.12,.231,.613,.495,.05,.05);
      B(m.black,0,1.124,.259,.529,.42,.046,.038);
      for(let j=0;j<2;j++){
        const s=j?1:-1;
        B(m.black,s*.283,.755,0,.087,.665,.166,.032);
        B(m.brass,s*.291,.623,.087,.046,.479,.042,.014);
        B(m.metal,s*.34,1.1,.081,.119,.39,.24,.025);
        B(light,s*.338,1.111,.212,.026,.294,.02);
      }
      for(const sign of sides){
        cable(m.rubber,[[.21*sign,.19,.14],[.31*sign,.246,.188],[.359*sign,.583,.123],[.301*sign,.812,.074]],.023);
        cable(m.red,[[.16*sign,.17,.19],[.324*sign,.24,.213],[.33*sign,.54,.17],[.28*sign,.787,.128]],.009);
        for(const step of [.305,.607]){
          B(m.metal,sign*.347,step,.176,.105,.032,.102,.007,.004);
          bolt(m.black,sign*.331,step,.231,.011);
        }
        B(m.black,sign*.33,1.213,.22,.051,.46,.07,.012);
        for(let i=-1;i<=1;i+=2){
           bolt(m.lightMetal,sign*.327,1.121+.256*i,.256,.016);
           bolt(m.dark,sign*.273,1.121+.199*i,.287,.009);
        }
      }
      B(m.rubber,0,1.438,.079,.592,.038,.335);
      for(let i=-4;i<=4;i++)B(m.metal,i*.06,1.458,.083,.025,.024,.318,.004);
      label(root,0,.794,.217,.256,.072,tag(type),.33);
      let screen=canvasMap(512,386,(c,w,h)=>{
        c.fillStyle='#0e1514';c.fillRect(0,0,w,h);
        c.fillStyle='#efad4d';c.font='700 39px monospace';c.fillText('POWER  //  06',42,74);
        c.strokeStyle='#ffd887';c.lineWidth=6;c.beginPath();c.arc(256,202,74,.4,Math.PI*2-.4);c.stroke();
        c.fillStyle='#ffe7ae';c.textAlign='center';c.font='bold 72px Arial';c.fillText('E',256,228);
        for(let i=0;i<32;i++)c.fillRect(36+i*14,321,8,12);
      });
      const display=label(root,0,1.127,.286,.498,.38,screen,1.5);
      const standby=canvasMap(512,386,(c,w,h)=>{
        c.fillStyle='#071316';c.fillRect(0,0,w,h);c.fillStyle='#6fedf2';c.font='bold 42px monospace';
        c.fillText('CIRCUIT LIVE',62,114);c.fillRect(62,156,373,8);
        c.beginPath();c.strokeStyle='#a9fff4';c.lineWidth=8;
        c.moveTo(72,263);c.lineTo(178,263);c.lineTo(195,235);c.lineTo(246,296);c.lineTo(270,210);c.lineTo(290,263);c.lineTo(434,263);c.stroke()
      });
      root.userData.toggle=on=>{
        display.material.map=on?standby:screen;
        for(let o of root.children)if(o.material===m.amber||o.material===m.cyan)o.material=on?m.cyan:m.amber;
      };
    }else if(type==='log'){
      for(const d of sides){
        B(m.dark,d*.147,.128,.034,.044,.211,.062,.011);
        for(const e of sides)bolt(m.metal,d*.148,.128+e*.077,.069,.009);
      }
      cable(m.cable,[[-.13,.04,.02],[-.188,.108,.015],[-.21,.09,.009],[-.202,.004,-.012]],.005);
      B(m.metal,0,.229,0,.21,.025,.065,.006);
      B(m.rubber,0,.237,0,.16,.026,.054,.006);
      label(root,-.017,.197,.058,.095,.025,tag(type),.45);
      B(m.rubber,0,.116,0,.335,.229,.068,.036);
      B(m.metal,0,.122,.03,.31,.196,.024,.016);
      B(m.black,0,.126,.045,.282,.163,.018,.011);
      for(let i=0;i<17;i++)B(m.lamp,-.113+i*.014,.13,.059,.006,.015+.074*Math.sin(i*54)**4,.012,.001,.001)
      for(let i of sides) B(m.amber,i*.126,.034,.051,.031,.009,.009,.001);
    }else{
      const med=type==='med',paint=med?m.white:flag?m.yellow:m.steel;
      B(m.rubber,0,.101,0,.462,.21,.298,.041,.012);
      B(paint,0,.132,.003,.418,.235,.256,.027,.013);
      B(m.black,0,.141,.131,.308,.132,.024,.014);
      B(m.dark,0,.233,0,.31,.057,.246,.029);
      for(let s of sides){
        B(m.black,s*.186,.14,0,.043,.257,.285,.012);
        B(light,s*.186,.257,0,.029,.029,.151,.005);
        B(m.lightMetal,s*.156,.28,0,.03,.069,.061,.006);
      }
      B(m.metal,0,.305,0,.327,.026,.063,.007);
      B(m.rubber,0,.305,0,.214,.041,.079,.009);
      for(let i=-4;i<=4;i++)B(m.dark,i*.018,.305,0,.008,.044,.083,.003,.001);
      for(const d of sides){
        B(m.black,0,.071,d*.143,.431,.009,.012,.002,.001);
        B(m.dark,d*.197,.126,.145,.044,.104,.026,.005,.002);
        for(const e of sides){
          bolt(m.lightMetal,d*.194,.126+.035*e,.161);
          B(m.metal,d*.128,.227,.15*e,.042,.072,.024,.005);
        }
        B(m.rubber,d*.233,.135,0,.022,.112,.227,.009,.002);
        for(let i=-2;i<=2;i++)B(paint,d*.242,.134,.041*i,.014,.097,.014,.003);
      }
      label(root,0,.226,.16,.127,.035,tag(type),.57);
      const plate=label(root,0,.264,.089,.164,.045,tag(type),.47);plate.rotation.x=-Math.PI*.5;
      if(med){
        B(light,0,.145,.152,.034,.111,.01,.002);
        B(light,0,.145,.152,.107,.034,.01,.002);
      }else for(let j=0;j<6;j++)B(light,-.105+j*.042,.14,.151,.021,.086,.016,.003);
    }
    end();return root
 }
 return {bulkhead,prop}
}
export function makeDecals(scene,rand){
 const shadow=canvasMap(128,128,c=>{let f=c.createRadialGradient(64,64,0,64,64,64);f.addColorStop(0,'rgba(0,0,0,.95)');f.addColorStop(.42,'rgba(0,0,0,.6)');f.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=f;c.fillRect(0,0,128,128)});
 function add(map,x,z,w,h,opacity=1){
   const o=new T.Mesh(plane,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,opacity,polygonOffset:true,polygonOffsetFactor:-1}));
   o.rotation.x=-Math.PI/2;o.position.set(x,.009,z);o.scale.set(w,h,1);scene.add(o);return o
 }
 const stencil=canvasMap(512,512,(c,w,h)=>{
   c.textAlign='center';c.fillStyle='#bdbaa3';c.font='900 69px Arial';c.fillText('LOCK',256,324);
   c.strokeStyle='#d1b67a';c.lineWidth=22;c.beginPath();c.moveTo(112,218);c.lineTo(256,134);c.lineTo(400,218);c.stroke();
   for(let i=0;i<18000;i++)c.clearRect(rand()*w,rand()*h,rand()*6,rand()*3);
 });
 for(let i=1;i<=7;i++)add(stencil,0,-i*24+3,2,2,.23);
 return {shadow:(x,z,w=.88)=>add(shadow,x,z,w,w*1.25,.87)};
}
