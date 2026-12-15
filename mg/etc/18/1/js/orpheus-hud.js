import * as T from 'three';
import {sectors} from 'orpheus-props.js';
const {cos,sin,PI,min,max,atan2,hypot,round}=Math,clamp=T.MathUtils.clamp;
export function headsUp(el,cam,run){
 const c=el.getContext('2d'),v=new T.Vector3(),p=run.p;
 const white='#e0ebe4',amber='#ffbd78',cold='#90f5f6',mute='#92aeac',red='#fc714b';
 let w,h,mx,my,text='',until=0;
 function resize(){
   const factor=min(devicePixelRatio,2);
   el.width=innerWidth*factor;el.height=innerHeight*factor;
   const scale=clamp(innerHeight/900,.78,1.75);
   c.setTransform(factor*scale,0,0,factor*scale,0,0);
   w=innerWidth/scale;h=innerHeight/scale;mx=w/2;my=h/2
 }
 resize();addEventListener('resize',resize);
 function ink(x,y,str,color=white,size=14,space=1,align='left',font='Consolas',bold=500){
   c.font=bold+' '+size+'px '+font+',monospace';c.textAlign=align;c.textBaseline='middle';c.letterSpacing=space+'px';
   c.fillStyle=color;c.shadowColor='#010304';c.shadowBlur=4;c.fillText(str,x,y);c.shadowBlur=0
 }
 function path(pts,col,width=1,close=false,fill=false){
   c.beginPath();for(let i=0;i<pts.length;i+=2)i?c.lineTo(pts[i],pts[i+1]):c.moveTo(pts[i],pts[i+1]);
   if(close)c.closePath();c.lineWidth=width;c.strokeStyle=col;
   if(fill){c.fillStyle=col;c.fill()}else c.stroke()
 }
 function line(x,y,x1,y1,col,width=1){path([x,y,x1,y1],col,width)}
 function meter(x,y,width,percent,col,weight=2){line(x,y,x+width,y,'#6581837a',weight);line(x,y,x+width*percent,y,col,weight)}
 function badge(x,y,key,col=white){
   c.fillStyle='#051216bb';c.fillRect(x-11,y-11,22,22);c.strokeStyle=col;c.lineWidth=1;c.strokeRect(x-11,y-11,22,22);
   ink(x+1,y+1,key,col,15,.3,'center','Consolas',600)
 }
 function locator(obj,mark,hot=false){
    const {x,z,type}=obj,y=obj.y||(!type?1.56:type==='relay'?1.74:.54);
    v.set(x,y,z);let d=hypot(x-p.x,z-p.z);
    const a=atan2(p.x-x,p.z-z)-p.yaw;
    v.project(cam);
    let X=mx+v.x*mx,Y=my-v.y*my;
    const off=v.z>1||X<38||X>w-38||Y<42||Y>h-80;
    if(off){
      if(!mark)return;
      X=mx-clamp(sin(a)*1.68,-1,1)*(mx-56);Y=cos(a)<0?h-102:clamp(Y,70,h-130);
    }
    const col=hot?red:amber;
    c.globalAlpha=mark?.95:.64;
    if(!off){
      const f=mark?7:4;
      path([X,Y-f,X+f,Y,X,Y+f,X-f,Y],col,1.4,true);
      line(X,Y+f+3,X,Y+f+11,col);
    }else{
      c.save();c.translate(X,Y);c.rotate(-a);path([-7,4,0,-6,7,4],col,2.2);c.restore()
    }
    if(mark)ink(X,Y-22,Math.ceil(d)+' M',col,13,1,'center');
    c.globalAlpha=1
 }
 function notify(msg,n=2.6){until=p.t+n;text=msg}
 function clear(){c.clearRect(0,0,w,h)}
 function draw(tab,quiet,profiler){
   clear();if(quiet||p.dead)return;
   const ui=run.hud(),{goal,prompt,marked,clock,boss}=ui;
   let ty=h-58,ax=w-61;
   if(p.hitConfirm>0||p.aim>.06||marked){
     let gap=6+9*(1-p.aim)+p.fire*13;
     c.globalAlpha=p.aim*.46+.53;
     for(let k=0;k<4;k++){
       let a=k*PI/2+(p.hitConfirm>0?.785:0),x=cos(a),y=sin(a);
       line(mx+x*gap,my+y*gap,mx+x*(gap+6),my+y*(gap+6),p.hitConfirm>0?amber:marked?red:cold,1.7)
     }
     c.globalAlpha=1
   }
   c.fillStyle=marked?amber:'#d7ece7c7';c.beginPath();c.arc(mx,my,marked?2.2:1.38,0,PI*2);c.fill();
   if(ui.incoming>0){
     c.beginPath();c.arc(mx,my,85,-ui.hitAngle-PI/2-.52,-ui.hitAngle-PI/2+.52);
     c.lineWidth=2.3;c.strokeStyle='rgba(255,88,41,'+min(1,ui.incoming*2)+')';c.stroke();
   }
   if(boss){
      ink(mx,50,'O V I G E R',white,15,2,'center');meter(mx-158,70,316,boss.hp/boss.maxHP,red,3)
   }
   const tip=tab||p.memo>0||p.sectorTitle>0;
   if(tip||clock>0){
     const x=53,y=56;
     ink(x,y,'D0'+(p.zone+1)+'   /   '+sectors[p.zone],amber,13,1.87);
     ink(x,y+27,goal,white,19,.44,'left','"Segoe UI"',500);
     if(clock>0)ink(x,y+63,String(Math.floor(Math.ceil(clock)/60)).padStart(2,'0')+':'+String(Math.ceil(clock)%60).padStart(2,'0'),clock<10?red:amber,24,2)
   }
   if(tip&&ui.target&&(!prompt||tab))locator(ui.target,true,!!ui.target.hp);
   if(prompt){
     const txt=prompt.toUpperCase(),w0=txt.length*9.35+26,x=mx-w0/2;
     badge(x,h*.727,'E',amber);ink(x+24,h*.727+1,txt,white,15,1.27)
   }else if(text&&p.t<until){
     c.globalAlpha=clamp((until-p.t)*3,0,1);
     ink(mx,h*.816,text.toUpperCase(),white,14,1.27,'center');c.globalAlpha=1
   }
   if(p.zone===0&&p.time<7&&!prompt&&p.t>=until){
     ink(mx,h*.84,'WASD   MOVE      SHIFT   RUN      TAB   LOCATE      ESC   CONTROLS',white,13,1.03,'center')
   }
   const visible=tab||p.aim>.06||p.reload>0||p.threat>.1||p.power<1||p.memo>0||p.hp<.51;
   c.globalAlpha=visible?1:.61;
   ink(ax-51,ty-23,String(p.ammo).padStart(2,'0'),p.ammo<3?amber:white,visible?37:26,-1,'right','"Segoe UI"',500);
   ink(ax,ty-17,'/ '+String(p.reserve).padStart(2,'0'),mute,15,.2,'right');
   for(let i=0;i<10;i++)line(ax-101+10.2*i,ty+5,ax-94+10.2*i,ty+5,i<p.ammo?cold:'#34474c',3);
   if(p.reload)meter(ax-101,ty+12,100,p.reload,amber);
   if(visible){
     badge(ax-211,ty-19,'Q',p.power>.99?cold:mute);
     meter(ax-222,ty+5,40,p.power,cold,2);
     badge(ax-149,ty-19,'H',p.meds?white:mute);
     ink(ax-132,ty-18,''+p.meds,p.meds?white:mute,15,0);
   }
   if(p.stamina<.99)meter(mx-76,h-34,152,p.stamina,p.stamina<.25?amber:mute);
   if(p.hp<.31||tab)ink(53,ty,'SEAL   '+Math.ceil(p.hp*100)+'%',p.hp<.31?red:cold,15,1);
   c.globalAlpha=1;
   if(profiler)ink(w-38,33,profiler,white,13,.5,'right');
 }
 return {draw,notify,clear}
}
