import {induction} from 'orpheus-induction.js';
import * as T from 'three';
import {createAlien} from 'orpheus-alien.js';
import {sectors} from 'orpheus-props.js';
const {PI,sin,cos,exp,min,max,hypot,abs,atan2}=Math, V=T.Vector3,clamp=T.MathUtils.clamp;
const mix=(a,b,n)=>a+(b-a)*n;
const ease=(a,b,rate,dt)=>mix(a,b,1-exp(-dt*rate));
const ang=(a,b)=>atan2(sin(b-a),cos(b-a));
export const logs=[
 ['A borrowed voice','M. Tan   /   EVA foreman','The survey team is still outside. I can see their helmet lamps moving over the ice. Someone just called from the intake using my voice. I told everyone to turn off their radios.'],
 ['Heat signature','J. Avila   /   Turbines','We thought we had a bearing fault. It was keeping time with the pump. Then I killed the pump. The knock went on for another hour.'],
 ['Isolation order','Dr. N. Soh   /   Cryonics','Specimen 12 made a jaw out of the calcium in the cooling fluid. It learned to breathe by watching us through the glass. Whatever happens, leave this ship in orbit.'],
 ['Last shift','M. Tan   /   Process deck','The chief went into the heart with a dead induction coil and half a charge. The discharge knocked the smaller ones flat. The big one barely moved. Aim for the mouth.'],
 ['Six seats','Flight recorder   /   Lifeboat 06','Crew count before boarding, zero. Crew count after boarding, zero. Cabin noise at departure, six distinct human voices. The recorder has been reset.']
];
const verbs={log:'Read recording',ammo:'Take arc cells',med:'Take sealant',relay:'Engage breaker',data:'Take access seal',core:'Balance pressure',cell:'Retrieve coolant cell'};
const hints=['Recover the access seal','Restore both breakers','Find the coolant cell','Start the thermal purge','Balance the pressure grid','Sever the brood link','Release the lifeboat'];
export function createRun({scene,cam,ship,blood,suit,alien,sound,air,notify,panel,save}){
 const p={t:0,x:0,z:-4.2,zone:0,yaw:0,pitch:-.08,hp:1,speed:0,strafe:0,forward:0,turn:0,land:0,accel:0,spatter:0,close:0,blackout:0,focus:5.8,aim:0,fire:0,hit:0,dead:0,reload:0,heal:0,pulse:0,alarm:0,exposure:.89,flash:1};
 const aV=new V(),tip=new V(),look=new V(),right=new V(),char=new V(),dir=new V(),tmp=new V();
 let vx=0,vz=0,body=0,bob=0,side=.54,charge=0,lockTime=0,near=null,delay=0,order=0;
 let flags={},zoneTime=0,objective=false,unsealed=false,clock=0,disturb=0,deadTimer=0,incoming=0,heading=0,checkpoint;
 let actions=[],keys=new Set(),firing=false,aiming=false,actors=[];
 let boom=1,lean=0,collide=0,recoilVel=0;
 let showTitle=true,backlash=0,hitAngle=0,marked=false,transition=0;
 const airData={lamp:ship.lamp,lights:ship.lights,player:p,onArc:(x,y,z)=>sound.play('spark',x,y,z,.58),onDrip:(x,y,z)=>sound.play('drip',x,y,z,.42)};
 const sil=ship.decals.shadow(0,0);
 const dischargePath=induction(scene),mouth=new V();
 let pointBlank=0;
 function start(zone=0,stats=null){
   for(let a of actors){a.s.dispose();a.shadow.removeFromParent();a.shadow.material.dispose()}
   blood?.clear();
   actors=[];flags={};order=0;zoneTime=0;clock=0;deadTimer=0;
   objective=unsealed=false;showTitle=false;
   side=.54;boom=1;pointBlank=collide=lean=recoilVel=bob=heading=body=delay=charge=lockTime=transition=disturb=backlash=incoming=vx=vz=0;
   near=null;marked=false;resetKeys();notify("",0);
   Object.assign(p,{zone,x:0,z:-24*zone-(zone?2.56:3.62),hp:1,yaw:0,pitch:-.088,turn:0,land:0,accel:0,spatter:0,close:0,blackout:0,focus:5.8,aim:0,speed:0,forward:0,strafe:0,hit:0,dead:0,fire:0,heal:0,pulse:0,reload:0,alarm:0,flash:1,
     ammo:10,reserve:24,meds:1,kills:0,shots:0,hits:0,archives:[],time:0,power:1,stamina:1,combo:0,hitConfirm:0,evade:0,invuln:0,drift:0,sectorTitle:4,memo:0,threat:0,story:false},stats||{});
   p.critical=false;p.zone=zone;
   for(let g of ship.gates){g.unlocked=false;g.amount=0}
   for(let a of ship.drops){
      a.used=a.i<zone||a.type==='log'&&p.archives.includes(a.which);
      if(a.type==='relay')a.root.userData.toggle(a.used)
   }
   remember();pose(0);return p
 }
 function remember(){
   let {zone,ammo,reserve,meds,kills,shots,hits,time,hp,archives,story}=p;
   checkpoint={zone,stats:{ammo:10,reserve:max(12,reserve+ammo-10),meds:max(1,meds),hp:max(.72,hp),kills,shots,hits,time,archives:archives.slice(),story}};
   save(checkpoint);
 }
 function resetKeys(){keys.clear();actions=[];aiming=firing=false}
 function spawn(x,offset,boss=false,swift=false){
    const s=createAlien(alien,boss,swift);
    const z=-24*p.zone-offset;
    s.root.position.set(x,0,z);scene.add(s.root);
    const hp=(boss?33:swift?3:4)*(p.story?.78:1);
    const a={s,x,z,hp,maxHP:hp,boss,swift,seed:order++*4.91+.4,yaw:atan2(x-p.x,z-p.z),speed:0,hit:0,attack:0,death:0,emerge:0,
      stun:0,ix:0,iz:0,landed:false,fall:boss?3.84:p.zone%2?3.35:1.87,wait:.6,shadow:ship.decals.shadow(x,z,boss?1.42:1.07)};
    s.root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});
    actors.push(a);
    sound.play(boss?'boss':swift?'scream':'snarl',x,1.37,z);
    return a;
 }
 function trigger(id,yes,fn){if(!flags[id]&&yes){flags[id]=true;fn()}}
 function program(dt){
   const z=-p.z-p.zone*24,clear=()=>!actors.some(a=>a.hp>0);
   zoneTime+=dt;
   p.blackout=max(0,p.blackout-dt);
   // A failing circuit leaves only the local lamp and deep emergency strips.
   // Every blackout corresponds to a physical event, never a random flash.
   function brownout(seconds,x,z){
      p.blackout=seconds;
      sound.play('spark',x,2.83,z,.92);sound.play('body',x,2.9,z,.55);
      air.burst(tmp.set(x,2.73,z),0xffae68,23,1.53);
   }
   p.alarm=ease(p.alarm,clock>0||p.zone===5?.91:0,3,dt);
   switch(p.zone){
     case 0:
       trigger('knock',z>6.94,()=>{sound.play('stinger',1.4,2.15,-13);p.memo=4;notify('Arc tool   /   Aim with RMB, fire with LMB',4)});
       trigger('break',z>9.33,()=>brownout(.86,-1.12,-17.8));
       trigger('a',z>9.8||flags.data,()=>spawn(.16,20.7));
       objective=flags.data&&clear();break;
     case 1:
       trigger('a',z>5.8,()=>spawn(3.44,16.75));
       trigger('b',flags.r0||flags.r1,()=>{spawn(-.41,21.3,false,true);notify('Q   /   Discharge a close-range pulse',4)});
       trigger('c',flags.r0&&flags.r1,()=>{spawn(-3.7,9.8);spawn(1,21.8,false,true)});
       objective=flags.c&&clear();break;
     case 2:
       trigger('a',z>6.9,()=>spawn(-1.24,17.34,false,true));
       trigger('b',flags.cell,()=>{brownout(4.4,1.17,-66);spawn(.84,21.4);spawn(-.3,4.21,false,true);notify('Contact behind   /   Turn with X',3.5)});
       objective=flags.cell&&clear();break;
     case 3:
       trigger('a',z>4.97,()=>{spawn(-3,13);spawn(2.9,20.47,false,true)});
       trigger('start',flags.r2,()=>{clock=26;sound.play('alarm');spawn(-3.6,4.8);spawn(.3,21.5,false,true)});
       if(clock>0){
         clock=max(0,clock-dt);
         trigger('b',clock<17.3,()=>{spawn(-3.84,17.43,false,true);spawn(3.1,5.4)});
         trigger('c',clock<8.2,()=>{spawn(-1.53,21.3);spawn(.46,4.52,false,true)});
       }
       objective=flags.start&&clock===0&&clear();break;
     case 4:
       trigger('a',z>4.91,()=>spawn(.26,16.4));
       trigger('b',flags.core,()=>{brownout(1.8,-1.35,-115);spawn(-.62,20.7,false,true);spawn(.71,5.32);sound.play('alarm')});
       objective=flags.core&&clear();break;
     case 5:{
       trigger('queen',z>4.18,()=>{spawn(0,17.2,true);notify('Oviger   /   Strike the open mouth',4)});
       let queen=actors.find(a=>a.boss);
       if(queen){
         trigger('brood',queen.hp<queen.maxHP*.62,()=>{spawn(p.x>0?-4:4,z>12?4:20,false,true);sound.play('scream')});
         trigger('enraged',queen.hp<queen.maxHP*.29,()=>{spawn(p.x>0?-3.6:3.6,z>12?5:19);sound.play('stinger')});
       }
       objective=flags.queen&&clear();break;
     }
     case 6:
       trigger('vent',zoneTime>.35,()=>{clock=p.story?85:50;sound.play('alarm');notify('Hull breach   /   Run to the lifeboat',4)});
       if(clock>0){clock=max(0,clock-dt);if(!clock)hurt(2,0,true)}
       trigger('a',z>5.52,()=>spawn(-.66,17.7,false,true));
       trigger('b',flags.r3,()=>{brownout(2.4,.91,-158.5);spawn(.28,4.15,false,true);spawn(-1.1,6.4,false,true)});
       objective=flags.r3;break;
   }
   if(objective&&!flags.ready){sound.play('unlock');flags.ready=true;notify(p.zone===6?'Lifeboat ready   /   Board now':'Pressure lock released',2.4)}
   if(unsealed&&p.z<-(p.zone+1)*24-.65&&p.zone<6){
      const prev=ship.gates[p.zone+1];
      for(let a of actors){a.s.dispose();a.shadow.removeFromParent();a.shadow.material.dispose()}
      actors=[];flags={};objective=unsealed=false;p.zone++;zoneTime=0;clock=0;order=0;
      p.sectorTitle=4.5;near=null;transition=1;
      p.hp=min(1,p.hp+.13);p.reserve=max(10,p.reserve);remember();sound.play('power',0,1.7,prev.root.position.z);notify('Checkpoint   /   '+sectors[p.zone],2.8);
   }
   if(transition&&p.z<-p.zone*24-2.66){transition=0;ship.gates[p.zone].unlocked=false;sound.play('gate',0,1.5,-p.zone*24,.58)}
 }
 function objectiveText(){
   if(objective)return p.zone===6?'Board lifeboat 06':unsealed?'Cross the pressure lock':'Open the pressure lock';
   const n=p.zone;
   if(n===5)return flags.queen&&!(actors.find(a=>a.boss)?.hp>0)?'Purge the brood':hints[n];
   if(n===1&&!(flags.r0&&flags.r1))return hints[n]+'   '+((+!!flags.r0)+(+!!flags.r1))+'/2';
   if(n===3&&clock>0)return 'Survive the purge';
   if([flags.data,flags.r0&&flags.r1,flags.cell,flags.r2,flags.core,false,flags.r3][n])return 'Eliminate the remaining hosts';
   return hints[n]
 }
 function target(){
   const g=ship.gates[p.zone+1];
   if(objective)return {x:0,y:1.45,z:g.root.position.z};
   const list=ship.drops.filter(o=>o.i===p.zone&&!o.used&&['data','cell','core','relay'].includes(o.type));
   return list.sort((a,b)=>distance(a)-distance(b))[0]||actors.filter(a=>a.hp>0).sort((a,b)=>distance(a)-distance(b))[0]||{x:0,z:-24*p.zone-16};
 }
 function distance(o){return hypot(o.x-p.x,o.z-p.z)}
 function interaction(){
   let best=1.92;near=null;
   for(let item of ship.drops){
     if(item.used||item.i!==p.zone)continue;
     let d=distance(item);
     if(d<best){best=d;near=item}
   }
   let d=hypot(p.x,-24*(p.zone+1)-p.z);
   if(!near&&d<2.36&&!unsealed)near={type:'gate',x:0,z:-24*(p.zone+1)}
   return near?near.type==='gate'?(objective?p.zone===6?'Board lifeboat':'Open pressure lock':'Locked   /   '+objectiveText()):verbs[near.type]:''
 }
 function use(){
   interaction();
   if(!near){p.memo=4;return}
   const {type,which,x,z}=near;
   if(type==='gate'){
     if(!objective){sound.play('denied');p.memo=4;return}
     if(p.zone===6){sound.play('win');panel('win');return}
     unsealed=true;ship.gates[p.zone+1].unlocked=true;sound.play('gate',0,1.45,z);return
   }
   if(type==='core'){panel('grid');return}
   if(type==='relay'){near.root.userData.toggle(true);flags['r'+which]=true;sound.play('power',x,1.3,z);notify('Breaker engaged',2.2)}
   if(type==='data'||type==='cell'){flags[type]=true;notify(type==='data'?'Access seal recovered':'Coolant cell recovered',2.4);sound.play('unlock')}
   if(type==='med'){p.meds++;notify('Sealant   +1     /     H   to repair',2.6)}
   if(type==='ammo'){p.reserve+=p.story?22:14;notify('Arc cells   +'+(p.story?22:14),2.4)}
   if(type==='log'){p.archives.push(which);sound.play('log');panel('log',which)}
   if(type!=='log')sound.play('pickup',x,.73,z);
   near.used=true;near=null
 }
 function finishGrid(){
   const core=ship.drops.find(a=>a.type==='core');core.used=true;flags.core=true;
   notify('Pressure balanced',2.8);sound.play('unlock')
 }
 function hurt(n,angle,force=false){
   if(p.dead||(!force&&p.invuln>0))return;
   p.hp=max(0,p.hp-n*(p.story&&!force?.48:1));p.hit=1;disturb=.062;hitAngle=angle;incoming=1.1;p.invuln=.64;
   if(!force){
     p.spatter=min(1,p.spatter+.57);
     blood?.impact(tmp.set(p.x,1.35,p.z),new V(sin(angle),.05,cos(angle)),.68,'hurt');
     vx+=sin(angle)*1.9;vz+=cos(angle)*1.9;
   }
   if(p.hp<=0){p.dead=.001;resetKeys();sound.play('death');return}
   sound.play('hurt');
   if(p.hp<.4&&p.meds)notify('Suit compromised   /   H   to repair',2.9);
 }
 function damage(a,n,push){
   if(a.hp<=0)return;
   a.hit=1;a.hp=max(0,a.hp-n);
   p.spatter=min(1,p.spatter+max(0,1-distance(a)/4.25)*(a.hp?.29:.73));
   const k=push/(a.boss?3.7:1)/max(.025,distance(a));
   a.ix+=(a.x-p.x)*k;a.iz+=(a.z-p.z)*k;
   if(!a.hp){
     p.kills++;a.death=.001;a.attack=0;sound.play('kill',a.x,1,a.z);
     blood?.impact(tmp.set(a.x,1.23,a.z),new V(a.x-p.x,.06,a.z-p.z).normalize(),a.boss?2.3:1.5,'fatal')
   }else if(push>2){a.attack=0;a.stun=a.boss?.42:1.3}
   else if(!a.boss&&a.attack===0)a.stun=.083
 }
 function discharge(){
   if(p.power<.998){sound.play('denied');return}
   p.power=0;p.pulse=1;disturb=.045;p.pulseX=p.x;p.pulseZ=p.z;
   sound.play('pulse',p.x,1.35,p.z);
   air.burst(tmp.set(p.x,1,p.z),0x74ebff,44,5.5);
   for(let a of actors)if(distance(a)<5.14)damage(a,2,6.5)
 }
 function reload(){
   if(p.reload||p.ammo===10||p.reserve<=0)return;
   p.reload=.001;sound.play('charge')
 }
 function findTarget(){
   let candidate=null,best=44;
   cam.getWorldDirection(dir);
   const ox=cam.position.x,oy=cam.position.y,oz=cam.position.z;
   for(let a of actors){
     if(!a.hp)continue;
     // Track the deforming jaw in world space independently of the rib cage.
     a.s.headBone.localToWorld(mouth.set(0,-.133,-.396));
     const mh=mouth.y;
     let x=mouth.x-ox,z=mouth.z-oz;
     const h=x*dir.x+(mh-oy)*dir.y+z*dir.z;
     const margin=min(.115,.012*max(0,h))+(p.story?.09:0);
     if(h>.05&&h<best&&hypot(x-dir.x*h,z-dir.z*h)<(a.boss?.41:.276)+margin&&abs(oy+dir.y*h-mh)<(a.boss?.33:.235)+margin){
        best=h;candidate={a,critical:true,d:h};continue
     }
     x=a.x-.18*sin(a.yaw)-ox;z=a.z-.18*cos(a.yaw)-oz;
     const y=a.s.root.position.y;
     const d=x*dir.x+(mh*.74+y*.26-oy)*dir.y+z*dir.z;
     if(d<.1||d>=best)continue;
     const dy=oy+dir.y*d;
     const broad=dy>y+.77&&dy<mh+.17;
     const allowance=((a.boss?.826:.542)*(broad?1.14:.84))+min(.22,d*.014)+(p.story?.18:0);
     if(dy>y+.04&&dy<mh+(a.boss?.76:.49)&&hypot(x-dir.x*d,z-dir.z*d)<allowance){
       best=d;candidate={a,critical:false,d};
     }
   }
   return candidate
 }
 function emit(){
   delay=.237;
   if(!p.ammo){if(p.reserve)reload();else {sound.play('dry');notify('Coil rebuilding   /   Use Q to repel',1.5)}return}
   const hit=findTarget();p.ammo--;p.shots++;p.fire=1;recoilVel+=1.27;disturb=.008;
   sound.play('arc',tip.x,tip.y,tip.z);
   let dist=hit?hit.d:32;
   if(!hit){
     const half=p.zone%2?5.58:2.39;
     if(abs(dir.x)>.001)dist=min(dist,max(.1,(Math.sign(dir.x)*half-cam.position.x)/dir.x));
     if(abs(dir.z)>.001)dist=min(dist,max(.1,(-p.zone*24-(dir.z<0?23.73:.27)-cam.position.z)/dir.z));
     if(dir.y<-.01)dist=min(dist,-cam.position.y/dir.y);
     if(dir.y>.01)dist=min(dist,((p.zone%2?8.25:3.72)-cam.position.y)/dir.y);
   }
   const end=aV.copy(cam.position).addScaledVector(dir,dist);
   if(hit){
     p.hits++;p.hitConfirm=.145;p.critical=hit.critical;
     hit.a.critical=hit.critical;damage(hit.a,hit.critical?2.34:1,hit.critical?1.9:.74);
     if(hit.a.hp>0)blood?.impact(end,dir,hit.critical?1.35:1,'blood');
   }else {
     blood?.impact(end,dir,1,'steel');

   }
   sound.play(hit?'impact':'ricochet',end.x,end.y,end.z,.74);
   dischargePath.flash(tip,end,p.shots);
   if(!p.ammo&&!p.reserve)charge=2.78;
 }
 function enemies(dt){
   let danger=0;
   for(let a of actors){
     if(a.death>=1)continue;
     const d=distance(a),dx=p.x-a.x,dz=p.z-a.z;
     const bearing=atan2(-dx,-dz);
     const scale=a.boss?1.25:1;
     a.hit=max(0,a.hit-dt*4.5);a.wait-=dt;a.stun-=dt;
     const prevDrop=a.emerge;
     a.emerge=min(1,a.emerge+dt*1.46);
     const h=a.fall*max(0,1-(a.emerge/.60)**2);
     if(prevDrop<.6&&a.emerge>=.6){
        a.landed=true;
        const weight=a.boss?1.55:a.swift?.59:.88;
        sound.play('body',a.x,.17,a.z,weight);
        air.burst(tmp.set(a.x,.033,a.z),0x727d74,Math.ceil(11*weight),1.1);
        disturb+=.014*weight*max(0,1-d/10);
     }
     if(a.death){
       const prev=a.death;
       a.death=min(1,a.death+dt*1.17);
       if(prev<.54&&a.death>=.54){
         sound.play('body',a.x,.23,a.z,a.boss?1.27:.62);
         disturb+=.015*max(0,1-d/7);
       }
       a.speed=0;
     }else if(!p.dead){
       danger=max(danger,clamp(1.36-d*.067,.22,1));
       if(!a.attack)a.yaw+=ang(a.yaw,bearing)*(1-exp(-dt*8));
       let speed=0;
       if(a.attack){
         const prev=a.attack;
         a.attack+=dt/(a.boss?1.22:a.swift?.82:1.04);
         if(prev<.55&&a.attack>=.55){
           sound.play('slash',a.x,1.43,a.z);
           if(d<2.05*scale&&abs(ang(a.yaw,bearing))<1.33)hurt(a.boss?.35:a.swift?.181:.237,bearing+PI)
         }
         if(a.attack>=1){a.attack=0;a.wait=a.boss?.44:.61}
       }else if(a.stun<=0&&a.emerge>.76){
         if(d<1.51*scale&&a.wait<0){a.attack=.0001;sound.play('snarl',a.x,1.4,a.z,.5)}
         else if(d>1.24*scale){
           const pace=a.boss?(a.hp<a.maxHP*.4?3.42:2.18):a.swift?3.48:1.97;
           speed=pace*(.95+.15*sin(p.t*3+a.seed))*(p.story?.78:1);
         }
       }
       a.speed=ease(a.speed,speed,10,dt);
       const steer=a.yaw+(p.zone%2&&d>3?.37*sin(zoneTime*1.91+a.seed):.09*sin(zoneTime*3+a.seed));
       const lunge=a.attack>0?1.96*exp(-(((a.attack-.436)*12)**2))-.59*exp(-(((a.attack-.186)*10)**2)):0;
       const stride=dt*(a.speed+scale*lunge);
       a.x-=sin(steer)*stride;a.z-=cos(steer)*stride;
     }
     const damp=a.death?4.3+8*a.death:5.3;
     const slide=(1-exp(-dt*damp))/damp;
     a.x+=a.ix*slide;a.z+=a.iz*slide;
     a.ix*=exp(-dt*damp);a.iz*=exp(-dt*damp);
     // Mass-weighted separation in the deck plane. A fallen host can still
     // slide on a wet plate but doesn't pin the player into a corner.
     if(!a.death&&a.landed){
       for(const b of actors)if(a!==b&&b.hp>0&&b.landed){
          const gap=max(.001,hypot(a.x-b.x,a.z-b.z));
          const radius=(a.boss||b.boss)?1.36:.99;
          if(gap<radius){
            const repel=(radius-gap)*(a.boss?.21:b.boss?.79:.5)*(1-exp(-dt*41))/gap;
            a.x+=(a.x-b.x)*repel;a.z+=(a.z-b.z)*repel;
          }
       }
       const gap=max(.001,distance(a)),contact=.94*scale;
       if(gap<contact){const f=(contact-gap)/gap;a.x+=(a.x-p.x)*f;a.z+=(a.z-p.z)*f}
     }
     if(a.landed&&!a.death)posts(a,a.boss?.59:.38);
     const w=p.zone%2?4.95:1.83;
     let nextX=clamp(a.x,-w,w),nextZ=clamp(a.z,-p.zone*24-23.03,-p.zone*24-.97);
     if(a.x!==nextX||a.z!==nextZ){
       if(hypot(a.ix,a.iz)>2.5)sound.play('body',nextX,.6,nextZ,.64);
       if(a.x!==nextX)a.ix*=-.13;
       if(a.z!==nextZ)a.iz*=-.13;
       a.x=nextX;a.z=nextZ;
     }
     a.s.root.position.set(a.x,h,a.z);a.s.root.rotation.y=a.yaw;
     a.shadow.position.set(a.x,.008,a.z);a.shadow.material.opacity=.81/(1+2*h);
     a.s.update({t:p.t,dt,seed:a.seed,hp:a.hp/a.maxHP,swift:a.swift,critical:!!a.critical,speed:a.speed,attack:a.attack,hit:a.hit,emerge:a.emerge,death:a.death});
   }
   p.threat=ease(p.threat,danger,2,dt);
 }
 function pushOut(o,x,z,radius){
   const x0=o.x-x,z0=o.z-z,dist2=x0*x0+z0*z0;
   if(dist2>=radius*radius)return;
   if(dist2<1e-9){o.z=z+radius;return}
   const rate=radius/Math.sqrt(dist2);
   o.x=x+x0*rate;o.z=z+z0*rate
 }
 function posts(o,radius){
   for(const item of ship.drops)if(item.i===p.zone&&item.type==='relay')pushOut(o,item.x,item.z,radius+.32);
 }
 function controls(dt){
   let f=Number(keys.has('KeyW'))-Number(keys.has('KeyS')),r=Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
   const norm=max(1,hypot(f,r));f/=norm;r/=norm;
   if(keys.has('ArrowLeft'))p.yaw+=dt*2.11;if(keys.has('ArrowRight'))p.yaw-=dt*2.11;
   p.pitch=clamp(p.pitch+dt*(Number(keys.has('ArrowUp'))-Number(keys.has('ArrowDown'))),-1.01,.98);
   for(let code of actions){
      if(code==='KeyE')use();if(code==='KeyR')reload();if(code==='KeyF'){p.flash=1-p.flash;sound.play('click')}
      if(code==='KeyQ')discharge();if(code==='KeyX')heading=PI;
      if(code==='KeyH'&&p.hp<1&&p.meds){p.heal=1;p.hp=min(1,p.hp+.56);p.meds--;sound.play('heal')}
      if(code==='Space'&&p.evade<=0&&p.stamina>=.29){
        p.evade=.39;p.invuln=.34;p.stamina-=.29;
        p.evX=r;p.evZ=(r||f)?f:-1;sound.play('evade')
      }
   }
   actions=[];
   if(heading>0){const k=min(heading,dt*12);p.yaw+=k;heading-=k}
   const aim=(aiming||firing||p.fire>.09)&&!p.reload&&!p.evade;
   p.aim=ease(p.aim,aim?1:0,14,dt);
   const sprint=(keys.has('ShiftLeft')||keys.has('ShiftRight'))&&f>0&&!aim&&!p.reload&&p.stamina>.02;
   p.stamina=clamp(p.stamina+dt*(sprint?-.139:.182),0,1);
   let speed=sprint?4.33:aim?1.38:2.26;
   if(p.evade>0){
     f=p.evZ;r=p.evX;
     speed=4.43+2.47*sin(PI*(1-p.evade/.39));
     if(p.evade<=dt)p.land=1;
   }
   const sn=sin(p.yaw),cs=cos(p.yaw);
   const oldX=p.x,oldZ=p.z,oldVZ=-vx*sn-vz*cs;
   const tx=(r*cs-f*sn)*speed,tz=(-r*sn-f*cs)*speed;
   const change=hypot(tx-vx,tz-vz),brake=tx*vx+tz*vz<=0;
   const grip=p.evade>0?69:brake?34:sprint?23:28;
   const flow=min(1-exp(-dt*(brake?21:17)),grip*dt/max(.001,change));
   vx+=flow*(tx-vx);vz+=flow*(tz-vz);
   p.x+=vx*dt;p.z+=vz*dt;
   posts(p,.294);
   if(!p.evade)for(const a of actors)if(a.hp>0&&a.landed)pushOut(p,a.x,a.z,a.boss?1:.742);
   const local=-p.z-24*p.zone,prior=-oldZ-24*p.zone;
   const w=p.zone%2?5.04:1.94;
   p.x=clamp(p.x,-w,w);
   if(local<.82)p.z=-24*p.zone-.82;
   const open=unsealed&&ship.gates[p.zone+1].amount>.86;
   if(local>23.08){
      if(!open||abs(p.x)>1.11&&prior<=23.08)p.z=-24*p.zone-23.08;
      else p.x=clamp(p.x,-1.11,1.11);
   }
   if(local<.94&&transition)p.x=clamp(p.x,-1.11,1.11);
   if(dt>0){
     const dx=(p.x-oldX)/dt,dz=(p.z-oldZ)/dt;
     const impact=hypot(vx-dx,vz-dz);
     if(impact>2.53&&collide<=0){
        collide=.45;sound.play('body',p.x,1,p.z,.38);
        disturb+=.022;p.land=.54
     }
     collide=max(0,collide-dt);
     vx=dx;vz=dz;p.speed=hypot(vx,vz);
     p.accel=ease(p.accel,clamp((-vx*sn-vz*cs-oldVZ)/dt,-26,26),11,dt);
     p.strafe=(vx*cs-vz*sn)/max(.22,p.speed);p.forward=(-vx*sn-vz*cs)/max(.22,p.speed);
     const turn=(p.speed>.14||aim||!keys.has('AltLeft'))?ang(body,p.yaw)*(1-exp(-dt*(aim?28:12))):0;
     body+=turn;p.turn=ease(p.turn,clamp(turn/dt,-10,10),19,dt);
     lean=ease(lean,p.strafe*p.drift+clamp(p.turn*.12,-.75,.75),8,dt);
     p.land*=exp(-dt*12);
   }
 }
 function pose(dt){
   const dead=p.dead,aim=p.aim;
   let proximity=0,subject=6.4;
   for(let a of actors)if(a.hp>0&&cos(p.yaw-atan2(p.x-a.x,p.z-a.z))>.28){
      proximity=max(proximity,clamp((3.32-distance(a))*.59,0,1));
      const lateral=(a.x-p.x)*cos(p.yaw)-(a.z-p.z)*sin(p.yaw)-.49;
      if(abs(lateral)<.79+.068*distance(a))subject=min(subject,max(1.34,distance(a)+.46));
   }
   pointBlank=ease(pointBlank,proximity*aim,8,dt);p.close=pointBlank;
   p.focus=showTitle?1.05:ease(p.focus,subject,8,dt);
   suit.root.position.set(p.x,0,p.z);suit.root.rotation.y=body;
   suit.update({...p,dt});suit.tip.getWorldPosition(tip);
   sil.position.set(p.x,.009,p.z);
   if(showTitle){
      
      cam.position.set(-.538+.047*sin(p.t*.207),1.41+.027*sin(p.t*.29),p.z+1.03);
      cam.rotation.set(.046+.013*sin(p.t*.18),-.021+.025*sin(p.t*.145),-.031,'YXZ');
      cam.fov=cam.aspect<1.56?54:48;cam.updateProjectionMatrix();return;
   }
   bob+=dt*p.speed*3.26;
   p.drift=ease(p.drift,min(p.speed/3.1,1),7,dt);
   side=ease(side,.527-.036*aim+.051*pointBlank,12,dt);
   const yaw=p.yaw,pitch=p.pitch-.046*pointBlank;
   const y=1.605+.048*aim+.105*pointBlank+.008*sin(bob*2)*p.drift-.59*dead-.048*p.land+.0023*sin(p.t*1.81)-.00065*p.accel;
   const shake=disturb;
   cam.rotation.set(pitch+backlash+shake*(.72*sin(p.t*49)+.24*cos(p.t*71))+.0018*p.drift*sin(bob*2)-.21*dead,yaw+shake*.52*cos(p.t*53),.11*dead-.011*lean+.21*shake*sin(p.t*34),'YXZ');
   cam.fov=58.4-12*aim+2.3*p.drift+3.7*pointBlank;cam.updateProjectionMatrix();
   char.set(p.x,y,p.z);
   right.set(cos(yaw),0,-sin(yaw));
   look.set(-sin(yaw)*cos(pitch),sin(pitch),-cos(yaw)*cos(pitch));
   dir.copy(look).multiplyScalar(-(1.64-.67*aim+.36*dead)).addScaledVector(right,side+.009*sin(bob)*p.drift);
   let bound=1;
   const margin=p.zone%2?5.36:2.185;
   function restrict(c,d,lo,hi){if(d>.0001)bound=min(bound,(hi-c)/d);if(d<-.0001)bound=min(bound,(lo-c)/d)}
   restrict(p.x,dir.x,-margin,margin);
   restrict(y,dir.y,.23,p.zone%2?6:3.16);
   const rear=-24*p.zone;
   restrict(p.z,dir.z,rear-24+(unsealed?-2.5:.59),rear+(transition?2.55:-.57));
   bound=clamp(bound,.01,1);
   if((transition||unsealed)&&abs(p.x+dir.x*bound)>1.24){
     if(transition&&p.z+dir.z*bound>rear-.6)restrict(p.z,dir.z,rear-25,rear-.6);
     if(unsealed&&p.z+dir.z*bound<rear-23.4)restrict(p.z,dir.z,rear-23.4,rear+1);
   }
   boom=dt?min(bound,ease(boom,bound,9,dt)):bound;
   cam.position.copy(char).addScaledVector(dir,max(.025,boom));
   suit.root.visible=boom>(aim>.45?.48:.32);
   cam.updateMatrixWorld();
 }
 function tick(dt){
   p.t+=dt;
   if(!showTitle){
     if(!p.dead){
       p.time+=dt;controls(dt);program(dt);
       p.power=min(1,p.power+dt/6.24);
       for(let k of ['evade','hitConfirm','memo','sectorTitle','invuln'])p[k]=max(0,p[k]-dt);
       if(p.reload){p.reload+=dt/1.39;if(p.reload>=1){let n=min(10-p.ammo,p.reserve);p.ammo+=n;p.reserve-=n;p.reload=0;sound.play('click')}}
       delay-=dt;
       if(charge>0&&(charge-=dt)<=0&&!p.ammo&&!p.reserve){p.ammo=3;sound.play('charge');notify('Coil restored   +3',1.7)}
       if(firing&&!p.reload&&delay<=0&&!p.evade)emit();
     }else{
       p.dead=min(1,p.dead+.72*dt);deadTimer+=dt;p.speed=ease(p.speed,0,8,dt);
       if(deadTimer>2.23)panel('death')
     }
     p.spatter=max(0,p.spatter-dt*.0086);
     p.hit=max(0,p.hit-dt*2.26);p.pulse=max(0,p.pulse-dt*1.93);p.heal=max(0,p.heal-dt*.97);p.fire=max(0,p.fire-dt*6.12);
     disturb*=exp(-dt*12);
     const decay=exp(-dt*21),c=recoilVel+backlash*21;
     recoilVel=(recoilVel-21*c*dt)*decay;backlash=(backlash+c*dt)*decay;
     incoming=max(0,incoming-dt);
     enemies(dt);
   }
   pose(dt);
   dischargePath.update(p.fire);
   ship.update(p,p.zone,dt,tip,suit.lamp);
   blood?.update(p.t,dt,p.zone);
   if(suit.lastStep)blood?.track?.(p.x,p.z,p.yaw,suit);
   air.update(p.t,dt,cam,p.zone,p.flash,airData);
   if(!showTitle)sound.update({...p,actors,frontOpen:ship.gates[p.zone+1].amount,rearOpen:ship.gates[p.zone].amount,stepSide:suit.stepSide,step:suit.lastStep,health:p.hp,tension:min(1,p.threat+p.alarm*.27)});
 }
 return {p,tick,start,resetKeys,finishGrid,retry:()=>start(checkpoint.zone,checkpoint.stats),
  input(key,on){if(on){if(!keys.has(key))actions.push(key);keys.add(key)}else keys.delete(key)},
  mouse(b,on){if(b===0)firing=on;if(b===2)aiming=on},
  look(dx,dy){if(p.dead)return;const s=.00213*(1-.35*p.aim);p.yaw-=dx*s;p.pitch=clamp(p.pitch-dy*s,-1.01,.98)},
  hud(){let prompt=interaction();return {prompt,goal:objectiveText(),target:target(),near,clock,incoming,hitAngle:hitAngle-p.yaw,marked:findTarget(),boss:actors.find(a=>a.boss&&a.hp>0),sealed:!objective,counts:actors.filter(a=>a.hp>0).length}},
  get actors(){return actors},get flags(){return flags},get objective(){return objective}
 }
}
