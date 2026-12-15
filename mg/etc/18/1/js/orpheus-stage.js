import {makeLights} from 'orpheus-lighting.js';
import * as T from 'three';
import {buildCorridor} from 'orpheus-corridor.js';
import {buildHall} from 'orpheus-hall.js';
import {factory,makeDecals} from 'orpheus-props.js';
const {min,max,cos,sin,abs,exp}=Math, V=T.Vector3;
export function buildShip(scene,cam,m){
  let seed=93168;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const sectors=[],fixtures=[],gates=[],drops=[];
  const fac=factory(m);
  for(let i=0;i<7;i++){
    const root=new T.Group(),moves=[];
    root.name='Orpheus / deck '+i;
    scene.add(root);
    const ctx={m,scene:root,rand,animate:fn=>moves.push(fn),light(x,y,z,color,intensity,range,kind){
      fixtures.push({pos:new V(x,y,z),col:new T.Color(color),e:intensity,range,kind,i,phase:rand()*42,faulty:rand()<.26});
    }};
    if(i%2===0)buildCorridor(ctx,-24*i,-24*(i+1),i>>1);
    else buildHall(ctx,-24*i,i>>1);
    sectors.push({root,moves});
  }
  for(let i=0;i<=7;i++){
    const g=fac.bulkhead(i);gates.push(g);scene.add(g.root);
  }
  const decals=makeDecals(scene,rand);
  const items=[
  ['log',-1.22,6.4,0],['data',1.13,12],['ammo',-1.42,20],
  ['relay',-4.28,34.15,0],['relay',4.28,41,1],['med',3.71,29.1],['ammo',-.71,44.5],['log',-3.84,42.7,1],
  ['med',1.49,53],['cell',-1.23,62],['ammo',1.7,68.5],['log',1.7,58,2],
  ['relay',3.99,84.37,2],['ammo',-3.55,81.7],['med',-3.82,89],['ammo',2.37,92.9],
  ['core',-1.44,107.4],['med',1.56,101.8],['log',1.42,113,3],['ammo',-.66,116.67],
  ['ammo',-3.83,127],['med',3.85,133.65],['ammo',-3.8,139.35],['med',1.2,141],
  ['log',-1.62,149,4],['ammo',1.7,153.6],['relay',-1.55,158.6,3]];
  for(let [type,x,d,which] of items){
    let root=fac.prop(type);scene.add(root);
    root.position.set(x,.018,-d);root.rotation.y=type==='relay'?(x>0?-.83:.83):.54-rand()*1.12;
    const shadow=decals.shadow(x,-d,type==='relay'?1.1:.78);
    drops.push({root,x,z:-d,type,which,i:Math.floor(d/24),shadow,used:false});
  }
  const lighting=makeLights(scene,cam,fixtures,m),{lights,lamp}=lighting;
  let nearZones=[0];
  function update(p,zone,dt,tip,anchor){
    const t=p.t,x=p.x,z=p.z;
    nearZones=[zone];
    for(let g of gates){
      g.update(dt);
      if(g.amount>.001&&g.i>0&&g.i<7){
        if(g.i===zone)nearZones.push(zone-1);if(g.i===zone+1)nearZones.push(zone+1)
      }
      g.root.visible=(g.i===zone||g.i===zone+1||g.i===zone-1&&gates[zone].amount>0||g.i===zone+2&&gates[zone+1].amount>0)
    }
    for(let i=0;i<7;i++){
      const sec=sectors[i];
      sec.root.visible=nearZones.includes(i);
      if(sec.root.visible)for(let f of sec.moves)f(t,dt)
    }
    for(const item of drops) item.root.visible=item.shadow.visible=nearZones.includes(item.i)&&(!item.used||item.type==='relay');
    lighting.update(p,zone,dt,tip,nearZones,anchor);
  }
  return {sectors,gates,drops,decals,lights,lamp,update}
}
