
import {createBlood} from 'orpheus-blood.js';
import * as T from 'three';
import {loadGLB} from 'orpheus-loader.js';
import {createOptics} from 'orpheus-optics.js';
import {makeMaterials,loadMaps} from 'orpheus-materials.js';
import {buildShip} from 'orpheus-stage.js';
import {createAir} from 'orpheus-air.js';
import {createSuit} from 'orpheus-suit.js';
import {createSound} from 'orpheus-sound.js';
import {createRun,logs} from 'orpheus-run.js';
import {headsUp} from 'orpheus-hud.js';
import {sectors} from 'orpheus-props.js';
import {createExterior} from 'orpheus-exterior.js';

const $=id=>document.getElementById(id),menu=$('menu');
const progress=(n,s)=>{$('fill').style.width=n+'%';$('progress').textContent=s};
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const cache='hollow-wake-orph-1',configKey='hollow-settings-v1';
function read(key){try{return JSON.parse(localStorage.getItem(key))}catch{return null}}
function write(key,val){try{localStorage.setItem(key,JSON.stringify(val))}catch{}}
function clock(t){return Math.floor(t/60)+':'+('0'+Math.floor(t%60)).slice(-2)}
async function bytes(file){
  const res=await fetch('assets/'+file);
  if(!res.ok)throw new Error('Missing asset  /  '+file);
  return res.arrayBuffer();
}
async function boot(){
 progress(12,'ORPHEUS  /  AUXILIARY POWER');
 const sound=createSound();
 const load=[createOptics(),loadMaps(bytes),bytes('suit.glb').then(loadGLB),bytes('alien.glb').then(loadGLB)];
 const [optics,maps,hero,alien]=await Promise.all(load);
 const {cam,scene,r,screen,gpu}=optics;
 let cfg={quality:2,sound:true,sens:1,brightness:1,assist:false,...(read(configKey)||{})};
 let memory=read(cache);
 if(!Number.isInteger(memory?.zone)||memory.zone<0||memory.zone>6)memory=null;
 const rendererName=gpu?'WebGPU + WebGL2':'WebGL2';
 const levels=['Economy','Balanced','High','Ultra'];
 progress(46,'ORPHEUS  /  PRESSURIZING DECKS');await frame();
 optics.resize(cfg.quality);
 const {m,mirror}=makeMaterials(r,scene,maps);
 const ship=buildShip(scene,cam,m),blood=createBlood(scene,mirror),suit=createSuit(hero);
 scene.add(suit.root);
 const air=createAir(scene);
 const outside=createExterior(m);outside.scene.environment=scene.environment;
 let launch=0;
 function departure(){
   outside.update(launch);
   optics.draw({t:p.t+launch,flash:0,hit:0,fire:0,pulse:0,hp:1,exposure:cfg.brightness},mirror,[],ship.lamp,outside)
 }
 let mode='title',tab=false,quiet=false,stats=false,elapsed=0,frames=0,fps=0,drag=false,unlocked=false;
 let pageButtons=[],parent='title',hud,grid=[0,1,0,0,1],logId=0;
 const save=data=>{memory=data;write(cache,data)};
 function toast(msg,n){hud?.notify(msg,n)}
 const run=createRun({scene,cam,ship,blood,suit,alien,sound,air,notify:toast,panel,save}),p=run.p;
 hud=headsUp($('hud'),cam,run);
 let orbit=null;
 function enterPhoto(){
    orbit={yaw:p.yaw,pitch:-.11,length:2.42,focus:1.27,fov:49,opened:performance.now()};
    run.resetKeys();hud.clear();tab=false;mode='photo';sound.pause(true)
 }
 function leavePhoto(){
    p.photoFocus=0;orbit=null;mode='play';run.resetKeys();sound.pause(false);last=performance.now();run.tick(0)
 }
 function compose(){
    const o=orbit,clamp=T.MathUtils.clamp;
    const half=p.zone%2?5.18:2.09;
    const dx=Math.sin(o.yaw)*Math.cos(o.pitch),dz=Math.cos(o.yaw)*Math.cos(o.pitch),dy=-Math.sin(o.pitch);
    let d=o.length;
    function limit(q,v,a,b){
      if(v<-.001)d=Math.min(d,(a-q)/v);
      if(v>.001)d=Math.min(d,(b-q)/v)
    }
    limit(p.x,dx,-half,half);limit(o.focus,dy,.16,p.zone%2?6.6:3.11);
    const near=-24*p.zone;
    limit(p.z,dz,near-24+(ship.gates[p.zone+1].amount>.82?-2.26:.66),near+(ship.gates[p.zone].amount>.82?2.26:-.66));
    d=Math.max(.02,d);p.photoFocus=Math.max(.3,d-.11);suit.root.visible=d>.48;
    cam.position.set(p.x+d*dx,o.focus+d*dy,p.z+d*dz);
    cam.rotation.set(o.pitch,o.yaw,0,'YXZ');cam.fov=o.fov;cam.updateProjectionMatrix();cam.updateMatrixWorld();
    hud.clear();
    if(performance.now()-o.opened<3200){
      const el=$('hud'),c=el.getContext('2d');
      c.save();c.setTransform(1,0,0,1,0,0);c.textAlign='center';c.letterSpacing='1px';
      c.font='500 '+Math.max(12,el.height*.016)+'px Consolas';c.fillStyle='#ddede8';c.shadowColor='black';c.shadowBlur=6;
      c.fillText('MOUSE   ORBIT     WHEEL   DOLLY     Q / E   HEIGHT     W / S   LENS     B   EXIT',el.width*.5,el.height*.922);c.restore()
    }
 }
 screen.addEventListener('wheel',e=>{
   if(!orbit)return;
   orbit.length=T.MathUtils.clamp(orbit.length*Math.exp(e.deltaY*.0013),.66,8)
 });
 const html=(prefix,title,body)=>'<div class="kicker">'+prefix+'</div><h1>'+title+'</h1>'+body;
 const btn=(id,name,tag='')=>'<button data-do="'+id+'">'+name+(tag?'<small>'+tag+'</small>':'')+'</button>';
 const row=(name,value,id)=>'<button data-do="'+id+'">'+name+'<span>'+value+'</span></button>';
 function renderMenu(){
   let htmlStr='',footer='',className='sub',chart='';
   const nav=body=>'<nav>'+body+'</nav>';
   if(mode==='title'){
     className='main';
     htmlStr='<div class="kicker">Orpheus &nbsp; / &nbsp; Deep salvage</div>'+$('wordmark').innerHTML+nav(
       (memory?btn('continue','Continue','D0'+(memory.zone+1)):'')+btn('new','New game')+btn('guide','Field manual')+btn('settings','Settings'));
     footer='<div class="foot"><svg fill="none" stroke="currentColor" stroke-width="1.6" viewBox="0 0 24 24"><path d="M2 15v-3a10 10 0 0 1 20 0v3M2 13h5v8H4a2 2 0 0 1-2-2zM22 13h-5v8h3a2 2 0 0 0 2-2z"/></svg>Headphones recommended</div><div class="meta"><span>SYS. 06</span> &nbsp; '+rendererName+'</div>';
   }else if(mode==='pause'){
     htmlStr=html('D0'+(p.zone+1)+' &nbsp; / &nbsp; '+sectors[p.zone],'Suspended',
       '<p>'+run.hud().goal+'</p>'+nav(btn('resume','Resume')+btn('guide','Field manual')+btn('settings','Settings')+btn('retry','Restart checkpoint')+btn('return','Title screen')));
   }else if(mode==='return'||mode==='new'){
     const exit=mode==='return';
     htmlStr=html('Confirm &nbsp; / &nbsp; Orpheus',exit?'Leave shift?':'New descent?', '<p>'+(exit?'You can continue from the start of this sector.':'This replaces the saved checkpoint.')+'</p>'+nav(btn('back','Cancel')+btn(exit?'home':'begin',exit?'Return to title':'Start new game')));
   }else if(mode==='settings'){
     htmlStr=html('System &nbsp; / &nbsp; '+rendererName,'Settings','<nav class="settings">'+
      row('Graphics',levels[cfg.quality],'quality')+row('Exposure',Math.round(cfg.brightness*100)+'%','brightness')+row('Sensitivity',Math.round(cfg.sens*100)+'%','sens')+
      row('Audio',cfg.sound?'On':'Muted','mute')+row('Difficulty',(parent==='pause'?p.story:cfg.assist)?'Story':'Survival','assist')+row('Display',document.fullscreenElement?'Windowed':'Fullscreen','full')+
      '<span class="sm">Story reduces damage and slows the hosts.<br>High and Ultra enable high-resolution reflections.</span>'+btn('back','Back')+'</nav>');
   }else if(mode==='guide'){
     const controls=[['Move','W A S D'],['Look','MOUSE'],['Sprint','SHIFT'],['Aim / discharge','RMB / LMB'],['Evade','SPACE'],['Recharge','R'],['Interact','E'],['Pulse','Q'],['Seal suit','H'],['Headlamp','F'],['Locate target','TAB'],['Quick turn','X'],['Free look','ALT'],['Hide HUD','V'],['Photo mode','B'],['Display','F11'],['Performance','F3'],['Pause','ESC / P']];
     htmlStr=html('Orpheus &nbsp; / &nbsp; Systems','Field manual','<div class="guide">'+controls.map(([a,b])=>'<div>'+a+'<kbd>'+b+'</kbd></div>').join('')+'</div><p>Reach lifeboat 06. The spine shows suit integrity. Hold Tab to locate the next objective. Aim for the mouth and use the pulse to make room.</p>'+nav(btn('back','Back')));
   }else if(mode==='log'){
     let [title,who,words]=logs[logId];
     htmlStr=html('Record 0'+(logId+1)+' &nbsp; / &nbsp; '+who,title,'<p>“'+words+'”</p>'+nav(btn('resume','Close record','E')));
   }else if(mode==='grid'){
     chart=grid.map((on,i)=>'<button data-do="grid'+i+'" class="'+(on?'on':'')+'"><b></b>0'+(i+1)+'</button>').join('');
     htmlStr=html('Flow control &nbsp; / &nbsp; D05','Pressure grid','<p>Open all five valves. Each switch also flips the valves beside it. Use keys 1 to 5 or click a switch.</p><div class="grid">'+chart+'</div>'+nav(btn('reset','Reset grid')+btn('resume','Step away')));
   }else if(mode==='death'){
     htmlStr=html('Signal lost &nbsp; / &nbsp; '+sectors[p.zone],p.zone===6&&run.hud().clock<=0?'Hull breach':'Suit failure',
     '<p>'+p.kills+' hosts neutralized &nbsp; / &nbsp; '+clock(p.time)+'</p>'+nav(btn('retry','Retry checkpoint')+btn('home','Title screen')));
   }else if(mode==='win'){
     className='sub ending';
     htmlStr=html('Lifeboat 06 &nbsp; / &nbsp; '+clock(p.time),'Adrift',
      '<p>The clamps release. You watch the Orpheus fall away into the dark. '+(p.archives.length===5?'This time, you know to leave the radio off.':'From the empty seat behind you, a voice asks for your name.')+'</p><div class="sm">'+p.kills+' hosts &nbsp; / &nbsp; '+Math.round(100*p.hits/Math.max(1,p.shots))+'% accuracy &nbsp; / &nbsp; '+p.archives.length+' of 5 recordings</div>'+nav(btn('begin','New game')+btn('home','Title screen')));
   }
   menu.className=className;
   menu.innerHTML='<section>'+htmlStr+'</section>'+footer;
   pageButtons=[...menu.querySelectorAll('button')];
   pageButtons[0]?.classList.add('chosen');
   menu.hidden=false;
 }
 function panel(next,value){
   const last=mode;
   if(['settings','guide','return','new'].includes(next))parent=last;
   if(next==='log')logId=value;
   if(next==='win'){
     save(null);mode='escape';run.resetKeys();hud.clear();launch=0;
     if(document.pointerLockElement)document.exitPointerLock();
     return;
   }
   mode=next;run.resetKeys();tab=drag=false;hud?.clear();
   if(document.pointerLockElement)document.exitPointerLock();
   sound.pause(!['win','death','log','grid'].includes(mode));renderMenu();
 }
 function outcome(){
   launch=Math.max(launch,9);mode='win';renderMenu();
 }
 function resetGrid(){grid=[0,1,0,0,1]}
 function play(){
   sound.start();sound.mute(!cfg.sound);sound.pause(false);
   mode='play';menu.hidden=true;run.resetKeys();tab=false;last=performance.now();
   if(!document.pointerLockElement){
     try{screen.requestPointerLock()?.catch(()=>{unlocked=true;toast('Drag to look   /   Arrow keys to turn',4)})}catch{unlocked=true}
   }
 }
 function action(action){
    if(!action)return;
    if(mode!=='title')sound.play('click');
    if(action==='continue'){resetGrid();run.start(memory.zone,memory.stats);play()}
    else if(action==='new'&&!memory||action==='begin'){resetGrid();run.start(0,{story:cfg.assist});play()}
    else if(action==='retry'){resetGrid();run.retry();play()}
    else if(action==='resume')play();
    else if(action==='back')panel(parent);
    else if(action==='home'){location.reload()}
    else if(action==='full'){
      (document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).then(()=>renderMenu()).catch(()=>{});
    }
    else if(['quality','brightness','sens','mute','assist'].includes(action)){
      if(action==='quality'){cfg.quality=(cfg.quality+1)%4;optics.resize(cfg.quality)}
      if(action==='brightness'){cfg.brightness=cfg.brightness>=1.49?.7:Math.round((cfg.brightness+.1)*10)/10}
      if(action==='sens')cfg.sens=cfg.sens>=1.99?.4:Math.round((cfg.sens+.2)*10)/10;
      if(action==='mute'){cfg.sound=!cfg.sound;sound.mute(!cfg.sound)}
      if(action==='assist'){
         if(parent==='pause'){p.story=!p.story;cfg.assist=p.story;if(memory){memory.stats.story=p.story;save(memory)}}
         else cfg.assist=!cfg.assist;
      }
      write(configKey,cfg);renderMenu();
    }
    else if(action.startsWith('grid')){
      const i=+action.slice(4);
      for(let j=i-1;j<=i+1;j++)if(j>=0&&j<grid.length)grid[j]=1-grid[j];
      if(grid.every(Boolean)){run.finishGrid();resetGrid();play()}else renderMenu()
    }else if(action==='reset'){resetGrid();renderMenu()}
    else panel(action)
 }
 menu.addEventListener('click',e=>action(e.target.closest('button')?.dataset.do));
 menu.addEventListener('pointerover',e=>{let b=e.target.closest('button');if(b)pageButtons.forEach(a=>a.classList.toggle('chosen',a===b))});
 addEventListener('keydown',e=>{
   if(e.metaKey||e.ctrlKey||e.key==='F5'||e.key==='F11'||e.key==='F12')return;
   const k=e.code;
   if(k==='Tab'||k==='Space'||k==='F3'||k.startsWith('Arrow')||k==='AltLeft')e.preventDefault();
   if(mode==='photo'){
     if(k==='KeyB'&&!e.repeat){leavePhoto();return}
     if(k==='Escape'||k==='KeyP'){leavePhoto();panel('pause');return}
     if(['KeyQ','KeyE'].includes(k))orbit.focus=T.MathUtils.clamp(orbit.focus+(k==='KeyE'?.07:-.07),.24,2.39);
     if(['KeyW','KeyS'].includes(k))orbit.fov=T.MathUtils.clamp(orbit.fov+(k==='KeyW'?-2:2),24,84);
     return
   }
   if(mode!=='play'){
     if(e.repeat)return;
     if(mode==='escape'){
       if(['Space','Escape','Enter'].includes(k))outcome();
       return
     }
     if(mode==='grid'&&/^Digit[1-5]$/.test(k))action('grid'+(Number(k[5])-1));
     else if(k==='Escape'||(mode==='log'&&k==='KeyE')||(mode==='pause'&&k==='KeyP')){
       if(['pause','grid','log'].includes(mode))action('resume');
       else if(['guide','settings','new','return'].includes(mode))action('back')
     }else if(k==='Enter'||k==='Space'){e.preventDefault();action(pageButtons.find(b=>b.classList.contains('chosen'))?.dataset.do)}
     else if(k==='ArrowUp'||k==='ArrowDown'){
       let j=pageButtons.findIndex(b=>b.classList.contains('chosen'));
       pageButtons.forEach((b,i)=>b.classList.toggle('chosen',i===(j+(k==='ArrowUp'?-1:1)+pageButtons.length)%pageButtons.length))
     }
     return
   }
   if(k==='Escape'||k==='KeyP'){if(!p.dead)panel('pause');return}
   if(!e.repeat&&k==='KeyB'&&!p.dead){enterPhoto();return}
   if(!e.repeat&&k==='KeyV')quiet=!quiet;
   if(!e.repeat&&k==='F3')stats=!stats;
   if(k==='Tab')tab=true;
   run.input(k,true)
 });
 addEventListener('keyup',e=>{if(e.code==='Tab')tab=false;run.input(e.code,false)});
 document.addEventListener('pointerlockchange',()=>{
   let l=document.pointerLockElement===screen;
   if(l)unlocked=false;
   if(!l&&mode==='photo')leavePhoto();
   if(!l&&mode==='play'&&!p.dead&&!unlocked)panel('pause')
 });
 window.addEventListener('blur',()=>{if(mode==='photo')leavePhoto();if(mode==='play'&&!p.dead)panel('pause')});
 document.addEventListener('contextmenu',e=>e.preventDefault());
 screen.addEventListener('mousedown',e=>{
   if(mode!=='play')return;
   if(!document.pointerLockElement&&!unlocked){play();return}
   drag=true;run.mouse(e.button,true)
 });
 document.addEventListener('mouseup',e=>{run.mouse(e.button,false);drag=false});
 document.addEventListener('mousemove',e=>{
   if(orbit){
     orbit.yaw-=e.movementX*.0026*cfg.sens;
     orbit.pitch=T.MathUtils.clamp(orbit.pitch-e.movementY*.0026*cfg.sens,-1.2,1.13)
   }
   if(mode==='play'&&(document.pointerLockElement===screen||drag))run.look(e.movementX*cfg.sens,e.movementY*cfg.sens)
 });
 progress(82,'ORPHEUS  /  SYNCHRONIZING SUIT');await frame();
 let last=performance.now(),lastRender=0;
 function paint(){
   p.exposure=cfg.brightness*(mode==='title'?.93:.95);
   optics.draw(p,mirror,ship.lights,ship.lamp)
 }
 function loop(now){
   const span=Math.max(0,(now-last)*.001),dt=Math.min(.055,span);last=now;
   const sim=mode==='play',intro=mode==='title';
   if(sim||intro){
      const parts=Math.max(1,Math.ceil(dt/.017));
      for(let j=0;j<parts;j++){run.tick(dt/parts);if(mode!=='play'&&!intro)break}
   }
   if(mode==='photo'){compose();paint()}else if(mode==='escape'||mode==='win'){
     launch+=dt;
     if(launch>9&&mode==='escape')outcome();
     departure()
   }else if(sim||intro||now-lastRender>166){paint();lastRender=now}
   elapsed+=span;frames++;
   if(elapsed>.64){fps=Math.round(frames/elapsed);elapsed=0;frames=0}
   if(mode==='play')hud.draw(tab,quiet,stats?fps+' FPS   /   '+r.info.render.calls+' CALLS   /   '+Math.round(r.info.render.triangles/1000)+'K TRI   /   '+rendererName:'');
   requestAnimationFrame(loop);
 }
 departure();run.tick(.016);paint();renderMenu();
 progress(100,'ORPHEUS  /  ONLINE');await frame();await frame();
 $('init').hidden=true;

 window.ready=true;last=performance.now();requestAnimationFrame(loop)
}
boot().catch(e=>{console.error(e.stack||e);progress(0,'STARTUP ERROR   /   '+e.message)})


