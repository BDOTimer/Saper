import * as T from 'three';
import {cloneRig} from 'orpheus-loader.js';

// ORPHEUS. Joint axes are in game space at bind time.
// Articulated poses are solved on the weighted rig; no transform is shared
// between live specimens. +X pitch raises the head and brings the knee forward.
const {PI,sin,cos,exp,sqrt,acos,atan2}=Math;
const cap=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mix=(a,b,w)=>a+(b-a)*w;
function curve(a,b,x){
    const w=cap((x-a)/(b-a));
    return w*w*(3-2*w);
}
const bell=(a,b,c,x)=>curve(a,b,x)*(1-curve(b,c,x));
const L1=Math.hypot(.351,.218),L2=Math.hypot(.286,.249);
const hipZero=atan2(.218,.351),kneeZero=-atan2(.249,.286);
// Resting pose fit to extrema of the skinned hull against a flat deck.
// The secondary joints settle later than the central mass.
const settled={
    RootKeel:[1.435,.14,.109],Thorax:[.096,-.121,.153],
    Calvarium:[-.19,1.19,-.198],Mandible:[-.174,.016,-.019],
    HumerusPort:[-.389,.025,-.54],UlnaPort:[-.248,-.114,-.133],
    CarpusPort:[-.311,-.033,.051],TalonsPort:[.178,-.021,.014],
    HumerusStar:[-.426,-.154,.493],UlnaStar:[-.284,.116,.136],
    CarpusStar:[-.284,.031,-.028],TalonsStar:[.254,0,0],
    DorsalPort:[-.413,.163,.667],HookPort:[-.354,-.409,.221],
    DorsalStar:[-.435,-.235,-.73],HookStar:[-.353,.444,-.209],
    FemurPort:[.172,.046,-.321],CrusPort:[-.14,.057,-.025],TarsusPort:[-.228,-.009,-.195],
    FemurStar:[-.286,.158,.159],CrusStar:[-.211,.031,.082],TarsusStar:[-.226,.009,.194]
};
// Closed form of an underdamped oscillator, integrated over each game step.
// Impact energy travels along chains instead of posing every joint at once.
function tendon(frequency,loss) {
    let x=0, velocity=0;
    const natural=2*PI*frequency, drag=loss*natural, rate=natural*sqrt(1-loss*loss);
    return (target,dt,kick=0)=>{
        velocity+=kick;
        const a=x-target, b=(velocity+drag*a)/rate;
        const q=exp(-drag*dt), c=q*cos(rate*dt), s=q*sin(rate*dt);
        x=target+a*c+b*s;
        velocity=velocity*c-(drag*b+rate*a)*s;
        return x;
    };
}

// The shader receives positions BEFORE skinning. Local stains stay attached
// through fulcrum changes and can cross UV islands and adjacent muscle groups.
// The four entries cover fresh tissue loss. Older trauma becomes global pallor.
function mucosa(material,cuts,tissue) {
    material.normalScale.setScalar(.87);
    material.customProgramCacheKey=()=>'ORPHEUS.mucosa.4';
    material.onBeforeCompile=program=>{
        program.uniforms.lesions={value:cuts};
        program.uniforms.tissue={value:tissue};
        const scatter=T.ShaderChunk.lights_physical_pars_fragment.replace(
            'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
            `// Local approximation for diffusion in thin sheets. Only the actual
             // incident radiance transmits, including light falloff and shadows.
             float cosine = dot(geometryNormal,directLight.direction);
             float wrap = saturate((cosine + .39)*.71942);
             float through = saturate(dot(-directLight.direction,geometryViewDir));
             float transmitted = through*through*(1.0-dotNL);
             vec3 flux = directLight.color * ((wrap - dotNL)*vec3(.69,.19,.14) +
                          transmitted*vec3(.28,.071,.034));
             reflectedLight.directDiffuse += (irradiance + flux*perfused) * BRDF_Lambert(material.diffuseColor);`);
        program.vertexShader='varying vec3 bindSite;\n'+program.vertexShader.replace(
            '#include <begin_vertex>','#include <begin_vertex>\nbindSite=position;');
        program.fragmentShader=`
            varying vec3 bindSite;
            uniform vec4 lesions[4];
            uniform vec4 tissue;
            float perfused;
            float cavity;
        `+program.fragmentShader.replace('#include <lights_physical_pars_fragment>',scatter)
            .replace('#include <metalnessmap_fragment>',`
                #include <metalnessmap_fragment>
                // Texture rows split mineral plates and soft fascia.
                float soft = step(.5,vMapUv.y);
                // Deep recesses are wet but receive only a fraction of the
                // environment probe. Suppress the false mirror inside the maw.
                vec3 glottis = (bindSite-vec3(0.,1.531,-.481))*vec3(10.3,7.06,8.11);
                cavity = 1.0-smoothstep(.51,1.04,length(glottis));
                vec3 cranium = (bindSite-vec3(0.,1.792,-.555))*vec3(4.31,3.56,4.23);
                float mask = 1.0-smoothstep(.59,1.08,length(cranium));
                float mottled = clamp(sampledDiffuseColor.g*.8+sampledDiffuseColor.b*.64-.26,.0,1.);
                diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.503,.311,.286),vec3(.872,.807,.719),mottled),mask*(1.-.43*soft));
                perfused = mix(.13,.92,soft) * (1.0 - .69*tissue.x);
                float thin = saturate(soft * (.5 + .68*sampledDiffuseColor.r));
                float pulseTint = 1.0 + .029*tissue.z*thin;
                vec3 dense = mix(vec3(.46,.65,.61),vec3(.79,.62,.59),soft);
                diffuseColor.rgb *= pulseTint * mix(vec3(1.0),dense,tissue.w);
                float dry = tissue.x*(.14 + .42 * soft);
                diffuseColor.rgb = mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.24,.48,.22))),dry);
                float trauma = 0., bloodfilm = 0.;
                if(tissue.x>0.0001){
                    // Lacerations are wider over compliant tissue. Seeping blood
                    // follows the dorsal/ventral crease from each torn site.
                    float tear = sampledDiffuseColor.g - sampledDiffuseColor.r*.55;
                    float groove = saturate(.47 + 1.43*tear + .25*thin);
                    vec3 p=bindSite;
                    for (int i=0; i<4; ++i){
                        vec4 lesion=lesions[i];
                        vec3 delta=p-lesion.xyz;
                        float width=lesion.w;
                        float drag=max(0.0,-delta.y);
                        delta.x+=drag*.064*sin(delta.y*41.0+delta.z*12.0);
                        float runnel=sin((delta.x+.014*tear)*208.0)*.5+.5;
                        float spread=width*(.944+.51*tear+.245*thin);
                        float r=length(delta*vec3(1.02,.89,.72));
                        trauma = max(trauma,1.0-smoothstep(spread*.18,spread+.001,r));
                        delta.y+=drag*.57*runnel;
                        float rim=1.0-smoothstep(.25*spread,1.43*spread+.001,length(delta*vec3(1.,.72,.68)));
                        bloodfilm=max(bloodfilm,rim*groove);
                    }
                    float injury = saturate(trauma*(1.56-groove*.49));
                    float blood = saturate(injury+1.02*bloodfilm);
                    vec3 lesionRGB = mix(vec3(.076,.0031,.0029),vec3(.011,.0009,.0011),injury*injury);
                    diffuseColor.rgb=mix(diffuseColor.rgb,lesionRGB*(.15+sampledDiffuseColor.r),blood);
                    roughnessFactor=mix(roughnessFactor,.134+.085*groove,blood);
                    metalnessFactor*=1.0-blood;
                    perfused *= 1.0-.67*injury;
                }
                roughnessFactor=clamp(roughnessFactor-.038*tissue.y*soft+.413*cavity,.113,.82);
            `).replace('#include <aomap_fragment>',`
                #include <aomap_fragment>
                reflectedLight.directSpecular*=1.0-.919*cavity;
                reflectedLight.indirectSpecular*=1.0-.882*cavity;
                reflectedLight.directDiffuse*=1.0-.32*cavity;
            `);
    };
}

export function createAlien(gltf,boss=false,crested=false) {
    const actor=cloneRig(gltf.scene);
    const root=new T.Group();
    root.name=boss?'Oviger':'Keel hunter';
    root.add(actor);
    const scale=boss?1.205:1;
    actor.scale.setScalar(scale);
    actor.getObjectByName('Oviger').visible=boss;
    const frill=actor.getObjectByName('Crested');
    frill.visible=crested && !boss;
    const tissue=new T.Vector4();
    const cuts=Array.from({length:4},()=>new T.Vector4(0,0,0,0));
    const centre=new T.Vector3(), contact=new T.Euler(), target=new T.Quaternion();
    const bones=Object.create(null);
    let flesh, light;
    actor.traverse(o=>{
        if(o.isBone)bones[o.name]=o;
        if(!o.isMesh)return;
        if(o.material.name==='Photophores'){
            if(!light) {
                light=o.material.clone();
                if(boss)light.emissive.setRGB(.607,.097,.011);
            }
            o.material=light;
            o.castShadow=false;
        }else{
            if(!flesh){
                flesh=o.material.clone();
                flesh.color.setRGB(.884,.886,.841);
                if(boss)flesh.color.setRGB(.919,.741,.628);
                mucosa(flesh,cuts,tissue);
            }
            o.material=flesh;
        }
    });
    const {RootKeel:hip,Thorax:chest,Calvarium:head,Mandible:jaw}=bones;
    const {Lingua:tongue,Papilla:tip,Crop:throat,Caul:caul}=bones;
    const rest=Object.entries(settled).map(([key,target])=>[bones[key],target,/Talons|Carpus|Hook/.test(key)]);
    const sides=['Port','Star'].map((name,i)=>({
        side:i*2-1,
        thigh:bones['Femur'+name],
        calf:bones['Crus'+name],
        ankle:bones['Tarsus'+name],
        arm:bones['Humerus'+name],
        elbow:bones['Ulna'+name],
        wrist:bones['Carpus'+name],
        digits:bones['Talons'+name],
        dorsal:bones['Dorsal'+name],
        hook:bones['Hook'+name],
        lung:bones['Lung'+name],
        mantle:bones['Mantle'+name],
        flexor:bones['Flexor'+name],
        thumb:bones['Pollex'+name],
        claws:[0,1,2,3].map(n=>bones['Phalanx'+n+name]),
        cheek:bones['Masseter'+name],
        orbital:bones['Globe'+name],
        lip:bones['Ramus'+name],
        gill:bones['Gill'+name],
        tassel:bones['Sensor'+name],
        whisker:bones['SensorTip'+name],
        crest:bones['Crest'+name],
        vane:bones['Vane'+name],
        brood:bones['Sac'+name],
        gillLoad:tendon(3.61+i*.56,.47),
        laxity:tendon(3.14+i*.67,.42),
        feeler:tendon(2.69+i*.121,.399),
        drag:tendon(2.15+i*.37,.361),
        inertia:tendon(2.18+i*.21,.54),
        grasp:tendon(4.16+i*.31,.54),
        plant:new T.Vector3(),
        locked:false
    }));
    let walk=.25,velocity=0,priorHP=1,damageCycle=0,priorWake=1,impactSign=1;
    const skinBase=light.emissiveIntensity;
    const cervical=tendon(3.44,.541), mandible=tendon(4.92,.45);
    const lingual=tendon(3.648,.45),terminal=tendon(5.51,.29);
    const stride=tendon(4.61,.67), sac=tendon(2.37,.51);
    let recent=0;
    function update({t=0,dt=0,speed=0,attack=0,hit=0,death=0,emerge=1,seed=0,hp=1,swift=crested,critical=false}={}){
        frill.visible=swift && !boss;
        dt=cap(dt,0,.108);
        hp=cap(hp);
        const changed=hp<priorHP-.0001;
        if(changed) {
            // Alternate the point of entry, retaining earlier tears. Impacts
            // against the skull rupture the socket instead of the costal arch.
            const a=seed*7.54+damageCycle*4.17;
            impactSign=sin(a+.31)>0 ? 1:-1;
            const k=cos(3*a);
            if(critical)centre.set(.121*impactSign,1.707+.07*k,-.561+.031*sin(2*a));
            else centre.set(.191*impactSign,1.269+.21*k,-.134-.047*k);
            const area=(critical?.077:.094)+sqrt(priorHP-hp)*.082;
            cuts[damageCycle%4].set(centre.x,centre.y,centre.z,area);
            damageCycle++;
            recent=1;
        }
        priorHP=hp;
        const landed=emerge>=.6&&priorWake<.6;
        priorWake=emerge;
        recent*=exp(-dt*7.1);
        const impact=changed?(critical?1.48:.91)*(boss?.64:1):0;
        const time=t+seed*.89134;
        const dying=curve(.035,.845,death);
        const fall=curve(.19,.86,death);
        const thud=bell(.791,.884,1,death);
        const alive=1-dying;
        const twitch=sin(42*time+sin(18*time))*curve(.61,.95,sin(2.73*time))*.036;
        const recoil=hit*hit*alive*(boss?.68:1);
        const fatigue=(1-hp)*alive;
        const wound=bell(0,.133,.39,death);
        const stunned=1-curve(.12,.37,death);
        const rear=bell(0,.27,.485,attack)*stunned;
        const slash=bell(.277,.548,.922,attack)*stunned;
        const follow=bell(.414,.679,1,attack)*alive;
        const roar=bell(.04,.35,.79,attack)*stunned;
        const airborne=(1-curve(.43,.605,emerge))*alive;
        const wake=bell(.494,.684,1,emerge)*alive;
        const snap=bell(.737,.89,1,emerge)*alive;
        const rebound=bell(.59,.709,.805,emerge)*alive;
        const breath=sin(time*(swift?4.71:boss?2.77:3.44)+sin(time*1.09)*.5)*alive;
        const pulse=bell(.08,.28,.62,(time%1.34)/1.34)*alive;
        const gurgle=sin(time*8.6)*alive;
        tissue.set(1-hp,recent,pulse,swift&&!boss?1:0);
        velocity=mix(velocity,Math.abs(speed)/scale,1-exp(-dt*19));
        const moving=curve(.01,.83,velocity)*alive*(1-wake)*(1-airborne);
        const run=curve(.66,3.7,velocity);
        const crouch=(swift?.121:0)*alive*(1-airborne)*(1-wake);
        const stance=.56-.137*run;
        const reach=.172+.184*run;
        // Advance by commanded distance, retaining a fixed stance span. The
        // physical stance and the sound callback use this same clock.
        walk=(walk+dt*Math.abs(speed)/scale*stance/(2*reach))%1;
        const phase=(walk-.5*stance)*2*PI;
        const sway=sin(phase)*moving;
        const bob=cos(phase*2)*moving;
        const recoilSide=damageCycle?-impactSign:(sin(seed*19)>.18?1:-1);
        const limp=fatigue*(.5+.5*cos(phase*recoilSide))*moving;
        const load=stride(.019*limp+.021*run*moving+.022*fatigue,dt,landed?.97:0);
        const neckLag=cervical(-.068*bob-.224*wake+.112*follow+.095*snap-.052*limp,dt,3.97*impact-(landed?4.3:0));
        const lean=sin(time*1.776)*.033*alive;
        // Root translation includes heel lift, attack momentum and a delayed
        // rebound on impact with the deck.
        const height=.903+.009*breath-.032*moving-.038*bob-.277*wake+.029*snap-.058*slash-.043*rear-.021*recoil-.102*airborne-load-crouch*.52;
        const drop=mix(height,.54,curve(.06,.48,death));
        const hy=mix(drop,.272,fall)+.009*bell(.26,.53,.79,death)+.046*thud+.052*bell(.16,.393,.583,death)-.051*bell(.49,.612,.77,death);
        const hz=mix(.105+.051*rear-.209*slash+.024*recoil,.454,dying);
        hip.position.set((.033*sway+.013*breath+.027*recoilSide*limp)*alive+recoilSide*.04*fall,hy,hz);
        hip.rotation.set(1.486*fall-.082*thud,.14*fall,.105*fall,'XYZ');
        const counter=(.111+.045*run)*sway;
        const pitching=.17*airborne-.257*wake-.038*limp-crouch*1.3;
        const weave=alive*(sin(time*.94+sin(time*2.67)*.47)*.033+cos(phase-.7)*.028*moving);
        const toss=.36*recoil+.414*wound;
        const lunge=.379*slash+.087*follow;
        const chestPitch=.019*breath-.09*moving-.091*run*alive+.214*rear-lunge+toss+pitching+.105*snap;
        chest.rotation.set(
            mix(chestPitch,-.081,fall),counter-.356*rear+.335*follow+.11*recoil*recoilSide,
            lean+weave-.041*sway+.119*rear-.127*follow+.214*recoil*recoilSide+.144*fall*recoilSide,'YXZ');
        // Respiratory motion distends the intercostal strips first.
        chest.scale.set(1+.011*breath+.012*pulse,1+.005*breath,1+.015*breath+.01*pulse);
        // The glottis visibly contracts before a roar. Skull volume is
        // scaled around the atlas so the palate always follows its parent.
        head.scale.set(swift?.803:.873,swift?.872:.912,swift?.95:.914);
        head.rotation.set(
            -.751*chestPitch+neckLag*alive+.081*roar-.125*slash+.025*gurgle+twitch+.269*recoil+.177*wound-.15*wake+.051*snap-.105*fall,
            -.74*counter+.081*sin(time*1.7)*alive-.131*recoil*recoilSide+.116*rear-.14*follow+.821*fall*recoilSide,
            -.064+.092*sin(time*1.137)*alive-weave*.74+.324*twitch+.22*recoil*recoilSide-.204*roar+.099*fall,'YXZ');
        const gape=mandible(.038+.057*breath-.041*gurgle-.374*roar-.166*snap+.112*follow-.17*wound-.121*dying+.082*airborne+.031*bob,dt,-4.192*impact+(landed?2.13:0));
        const lick=lingual(-gape*.65+.106*gurgle-.381*slash+.125*wound,dt,-2.055*impact);
        const flick=terminal(lick+.225*gurgle+.091*breath,dt,2.36*impact);
        throat.scale.set(1+.081*pulse,1-.054*gurgle,1+.126*pulse+.11*roar);
        tongue.rotation.set(lick*alive,.093*breath+.171*roar,.09*gurgle);
        tip.rotation.set(flick*alive,.137*gurgle,.211*breath);
        if(boss) {
            const weight=sac(.057*breath+.05*bob+.124*slash-.21*wake,dt,1.91*impact);
            caul.rotation.set(weight*alive,.04*breath,-.056*pulse);
            caul.scale.set(1+.048*pulse,1+.032*pulse,1+.064*pulse);
        }
        jaw.rotation.set(cap(gape,-.56,.18),
            twitch*.25,.021*gurgle+.041*roar);
        jaw.position.y=-.162-.019*roar-.015*death;
        const si=sin(root.rotation.y),co=cos(root.rotation.y);
        for(const limb of sides){
            const {side,thigh,calf,ankle,arm,elbow,wrist,digits,dorsal,hook}=limb;
            const step=(walk+(side>0?.5:0))%1;
            const swing=cap((step-stance)/(1-stance));
            const lift=sin(PI*swing);
            const legReach=step<stance?mix(-reach,reach,step/stance):cos(PI*swing)*reach;
            const toePitch=(-.361*sin(2*PI*swing)*lift+.091*lift)*moving;
            // Stance locks the talus in world space as the body translates
            // or pivots. Release progressively during the first part of swing.
            let footX=side*(.299+.061*wake+.048*rear+.031*airborne);
            let footZ=.119+legReach*moving-.114*slash*(side>0?1:0)-.101*airborne*side;
            if(step<stance&&moving>.31&&!death&&!attack){
                if(!limb.locked){
                    limb.plant.set(root.position.x+scale*(co*footX+si*footZ),0,
                        root.position.z+scale*(co*footZ-si*footX));
                    limb.locked=true;
                }
            } else if(swing>.22||moving<.18||death||attack)limb.locked=false;
            if(limb.locked){
                const px=(limb.plant.x-root.position.x)/scale;
                const pz=(limb.plant.z-root.position.z)/scale;
                const lock=(1-curve(.02,.22,swing))*curve(.18,.42,moving);
                footX+=cap(px*co-pz*si-footX,-.107,.107)*lock;
                footZ+=cap(px*si+pz*co-footZ,-.124,.124)*lock;
            }
            // Resolve the lateral abduction angle first. The two links are
            // then solved in that rotated plane. Cancel all three rotations
            // at the ankle so the distal contact stays level on the deck.
            const targetY=.237+(.139+.125*run)*lift*moving+airborne*(side>0?.093:.184)+
                (side>0?.091:.058)*bell(.094,.31,.55,death);
            const dx=footX-hip.position.x-.143*side;
            const z=footZ-hz+.017;
            const y=targetY-hy+.023;
            const foldWeight=curve(.085,.41,death);
            const vertical=sqrt(Math.max(.004,y*y+dx*dx-.156*.156));
            const roll=cap(atan2(dx,-y)-atan2(.156*side,vertical),-.53,.53)*(1-foldWeight);
            const d=cap(Math.hypot(z,vertical),.124,L1+L2-.001);
            const upper=atan2(-z,vertical)+acos(cap((L1*L1+d*d-L2*L2)/(2*L1*d),-1,1));
            const lower=upper-acos(cap((d*d-L1*L1-L2*L2)/(2*L1*L2),-1,1));
            const fold=curve(.074,.734,death);
            thigh.rotation.set(mix(upper-hipZero,side>0?.041:.28,fold),
                side*.19*dying,mix(roll,side*.278,dying),'ZXY');
            calf.rotation.set(mix(lower-kneeZero-(upper-hipZero),-.225,fold),0,side*.055*fold);
            contact.set(toePitch-.165*airborne,side*.009,0);
            ankle.quaternion.copy(thigh.quaternion).multiply(calf.quaternion).invert()
                .multiply(target.setFromEuler(contact));
            if(fold>0)ankle.quaternion.slerp(target.setFromEuler(contact.set(-.226,side*.009,side*.194)),fold);
            const big=side<0;
            const legDrive=(legReach/reach)*moving;
            const shake=sin(6.1*time+side*.88)*alive;
            const swingOut=(big?.593:.309)*rear;
            const whip=(big?1.59:1.106)*bell(big?.273:.331,big?.531:.61,big?.864:.902,attack)*stunned;
            // Oppose the feet, lift the driving shoulder and then unfold
            // elbow, wrist and tendons with a delay through the strike.
            const swingArm=legDrive*(.256+.206*run);
            arm.rotation.set(
                mix(.049+.026*shake+swingArm-.534*rear+whip-.258*follow+.314*wound+(big?.122:.081)*wake-.337*airborne+.042*rebound+.124*run*alive+1.12*crouch,-.198,fall),
                side*(.066*breath+.124*moving-.323*rear+.469*follow+.212*dying),
                side*(.031+.027*breath+.071*moving+swingOut+.09*slash+.396*wake+.527*airborne+.68*wound+.183*run*alive+.594*dying),'YXZ');
            elbow.rotation.set(mix(.056+.053*breath+.205*moving-.118*legDrive+.317*rear-.149*slash+.46*follow+.177*recoil+(big?.496:.304)*wake+.236*airborne+.413*crouch,-.057,fall),
                side*(.109+.045*shake+.215*follow-.23*rear),side*(.073+.036*shake-.329*follow+.114*dying));
            wrist.rotation.set(mix(-.038+.086*shake-.057*legDrive+.621*crouch-.237*wake+.19*rear-.234*slash+.45*follow,-.208,fall),
                side*(.114*shake+.108*rear+.29*follow),side*(-.034+.05*breath-.157*follow));
            digits.rotation.set(.038+.079*shake+.099*breath+.278*rear-.241*slash+.456*follow+.216*fall,side*.046*gurgle,.047*shake);
            // Two overlapping waves of contraction. The first is driven by
            // the radius, the other follows the thumb and travelling grip.
            const {thumb,claws,flexor,lung,mantle,cheek,lip,orbital,gill,tassel,whisker}=limb;
            const torque=cap(.45*elbow.rotation.x+.24*rear+.35*follow+.39*wake-.07,.0,.82)*alive;
            const curl=limb.grasp(.084*gurgle+.299*rear-.387*slash+.532*follow+.161*recoil+.24*wake,dt,.52*impact);
            thumb.rotation.set(.15*breath-.23*curl,side*(.249*curl-.083*shake),side*(.3*curl+.074*shake));
            for(let j=0;j<4;j++){
                const a=sin(time*4.91+1.341*j+side*1.309+.69*shake);
                const twitch=(.061+.041*j)*a*alive;
                const collect=(.69+.27*sin(j+side))*curl*alive;
                claws[j].rotation.set(twitch+collect+.042*(j-1.51),side*(.047*shake-.132*collect),
                    side*((j-1.5)*(.051-.163*collect)+.039*twitch));
            }
            flexor.scale.set(1+.241*torque,1-.106*torque,1+.223*torque);
            const liftBlade=limb.inertia(.051*sway*side+.107*rear+.162*whip-.079*follow-.132*wake+.075*recoil,dt,
                (landed?-2.926:0)+impact*recoilSide*side*1.336);
            mantle.rotation.set(liftBlade*.57*alive,side*(.078*rear-.072*follow),side*(liftBlade+.031*breath)*alive);
            const heave=.041*breath+.033*pulse+.077*roar+.016*liftBlade*alive;
            lung.scale.set(1+heave,1-.36*heave,1+heave*.91);
            lung.rotation.set(.043*breath+.049*wake,.052*liftBlade*alive,side*heave*.42);
            // Separate jaw rami, lids and hyoid strands react to sudden head
            // acceleration. The outer fringe trails after the proximal gill.
            const pull=limb.laxity(-gape*.417-.053*shake+.044*breath+.054*slash,dt,side*impact*1.74);
            const gills=limb.gillLoad(-.391*gape-.131*breath+.071*gurgle+.023*bob,dt,1.41*impact);
            const sense=limb.feeler(.276*gape+.122*lick-.082*bob+.271*wake-.423*slash-.131*neckLag,dt,
                -2.875*impact+(landed?4.77:0));
            const trail=limb.drag(sense*.85+.079*shake-.113*legDrive,dt,1.618*impact);
            cheek.rotation.set(.027*gurgle,side*(-.32*pull-.027*breath)*alive,side*(.31*pull+.021*shake)*alive);
            lip.rotation.set(pull*.19*alive,side*(-.64*pull-.046*shake)*alive,side*.21*pull*alive);
            gill.rotation.set(.043*breath+.093*gurgle,side*gills*alive,side*.031*shake);
            const sight=curve(.635,.812,sin(time*2.562+sin(time*.818)))-.5;
            orbital.rotation.set(.097*recoil+.048*sight*alive,.037*breath+.095*sight*alive+side*.068,.007*shake);
            tassel.rotation.set(cap(sense-gape*.65,-.654,.652)*alive,.076*shake,side*.071*shake+.115*sway);
            whisker.rotation.set((trail-.37*sense)*alive,side*.045*breath,side*(.151*trail+.084*gurgle)*alive);
            if(frill.visible){
                limb.crest.rotation.set(.34*liftBlade*alive,side*(.096*breath+.163*run-.242*roar+.122*recoil)*alive+.535*fall,side*.137*shake);
                limb.vane.rotation.set(1.17*trail*alive,side*(.247*legDrive+.139*gills-.386*roar)*alive+.183*fall,side*(.129*breath+.121*trail)*alive);
            }
            if(boss){
                const wave=sin(time*4.725+side*.932+.849*breath)*alive;
                limb.brood.rotation.set(.105*liftBlade*alive,side*.058*wave,side*(.119*liftBlade+.034*gurgle)*alive);
                limb.brood.scale.set(1+.049*wave+.047*pulse,1+.031*pulse,1+.041*breath+.073*wave);
                const clasp=bell(.344+(big?0:.044),.551+(big?0:.077),.947,attack)*alive;
                dorsal.rotation.set(.021*breath+.111*rear+.103*wake,
                    side*(.136*breath-.311*rear+(big?1.084:.923)*clasp+.061*moving+.259*fall),
                    side*(.062*shake+.19*rear-.311*clasp-.219*wake-.565*fall),'YXZ');
                hook.rotation.set(.141+shake*.083+.346*rear+(big?.527:.336)*clasp,
                    side*(.087*shake+.116*breath+.271*rear-.837*clasp+.49*fall),
                    side*(.191*rear-.14*clasp-.219*fall));
            }
        }
        chest.position.z=-.01-.025*curve(.662,.801,death);
        if(death>.42){
            const w=curve(.42,.826,death);
            const distal=curve(.511,.948,death);
            for(const [bone,target,late] of rest){
                const q=late?distal:w;
                const r=bone.rotation;
                r.set(mix(r.x,target[0],q),mix(r.y,target[1],q),mix(r.z,target[2],q));
            }
        }

        light.emissiveIntensity=skinBase*(1+.16*pulse+.45*roar+.18*breath+.051*gurgle)*(1-curve(.24,.916,death));
    }
    function dispose(){
        flesh.dispose();
        light.dispose();
        actor.getObjectByName('Keel').children[0]?.skeleton?.dispose();
        root.removeFromParent();
    }
    return {root,update,dispose,headBone:head,get gaitPhase(){return walk;}};
}

