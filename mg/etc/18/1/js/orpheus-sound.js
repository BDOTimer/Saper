// Pressure hull / procedural audio. All PCM is synthesized here, including the
// room impulse. Mono spot effects have a dry, directional path and an indirect
// path. UI, suit conduction and the score are heard inside the pressure helmet.
const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
// Self contained for Blob workers, including file:// and bundled installations.
function bankRenderer() {
const SR = 32000, TAU = Math.PI * 2;
function generator(seed) {
  let s = seed | 0;
  return () => {
    s = Math.imul(s, 1664525) + 1013904223 | 0;
    return (s >>> 0) / 4294967296;
  };
}

// Constant-peak bandpass. Used for pressure resonances, formants and panel rattle.
function resonator(hz, q) {
  const w = TAU * hz / SR, k = Math.sin(w) / (2 * q);
  const a = k / (1 + k), b = 2 * Math.cos(w) / (1 + k), c = (k - 1) / (1 + k);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => {
    const y = a * (x - x2) + b * y1 + c * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

// Amplitudes are calibrated to the loudest 50ms of each gesture. Keep the
// leading edge of metal transients even when they have a very high crest factor.
function fit(data, rms, ceiling = .94) {
  let sum = 0, peak = .00001, most = .00001;
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    peak = Math.max(peak, Math.abs(v));
    sum += v * v;
    if (i >= 1600) sum -= data[i - 1600] ** 2;
    if (sum > most) most = sum;
  }
  const g = Math.min(ceiling / peak, rms / Math.sqrt(most / 1600));
  for (let i = 0; i < data.length; i++) data[i] *= g;
  return data;
}

function gesture(name, seed) {
  const r = generator(seed), noise = () => r() * 2 - 1;
  const takes = [];
  let end = 0;
  // Schedule layers in sample time. A finite release on every layer prevents
  // clicks when a stalled frame eventually submits several events together.
  function layer(at, length, level, attack, decay, oscillator) {
    end = Math.max(end, at + length);
    takes.push(data => {
      const from = Math.floor(at * SR), n = Math.floor(length * SR);
      const a = Math.max(1, attack * SR), tail = Math.min(.034 * SR, n * .28);
      const fall = Math.exp(-decay / n);
      let env = 1;
      for (let j = 0; j < n; j++) {
        const e = Math.min(1, j / a, (n - j) / tail);
        data[from + j] += level * e * env * oscillator(j / SR, j / n);
        if (j > a) env *= fall;
      }
    });
  }
  // A downward pitch bend with controllable curvature, plus optional FM.
  function tone(at, len, f0, f1, level, attack = .002, decay = 6, bend = 1, fm = 0) {
    let phase = r() * TAU;
    layer(at, len, level, attack, decay, (t, u) => {
      phase += TAU / SR * (f1 + (f0 - f1) * (1 - u) ** bend);
      return Math.sin(phase + fm * (1 - u) * Math.sin(phase * 2.037));
    });
  }
  function air(at, len, freq, q, level, attack = .002, decay = 5) {
    const f = resonator(freq, q);
    layer(at, len, level * Math.sqrt(2 * SR * q / freq), attack, decay, () => f(noise()));
  }
  // Inharmonic steel modes. The lower modes outlast the surface tick.
  function metal(at, len, f, level, attack = .001) {
    const ratio = [1, 1.628, 2.412, 3.965, 5.73, 8.13, 10.95];
    for (let i = 0; i < ratio.length; i++) {
      const hz = f * ratio[i] * (1 + .006 * noise());
      if (hz > 9400) break;
      tone(at, len / (1 + i * .23), hz * 1.003, hz, level / (1 + i * .55), attack, 6, 5);
    }
  }
  function boot(at, scale, vol) {
    tone(at, .16, 162 / scale, 54 / scale, .75 * vol, .001, 6, 9);
    air(at, .18, 119 / scale, 1.7, .53 * vol);
    air(at + .004, .09, 615 / scale, 1, .27 * vol);
    metal(at + .006, .37, 337 / scale, .10 * vol);
    air(at + .014, .05, 2400, 1.1, .13 * vol);
  }
  // Thin plate modes scale with (m/a)^2+(n/b)^2. A different contact
  // position changes which modes a hit excites. Stiff corners outlast the edge.
  function plate(at, f0, vol, sustain=.85, roots=15) {
    const S=.49+r()*.8, u=.11+r()*.77, v=.17+r()*.44, h=.94+.12*r();
    for(let i=0;i<roots;i++){
      const a=1+i%4,b=1+Math.floor(i/4),mode=(a*a+b*b*S)/(1+S);
      const weight=Math.sin(Math.PI*a*u)*Math.sin(Math.PI*b*v);
      const f=f0*mode*h*(1+.009*noise());
      const l=sustain*(1.3-.034*mode)*(.7+r()*.48);
      if(Math.abs(weight)<.12||f>13500)continue;
      tone(at+r()*.0024,l,f*(1.012+.004*r()),f,vol*weight/(mode**.53),.0007,6.5,22);
    }
    air(at,.031,1740+1270*r(),.83,vol*.61,.00036,7);
  }
  // A cluster of small, resonating bubbles. Bubble size is distributed on a
  // logarithmic scale. The pressure sweep is only a fraction of a semitone.
  function liquid(at,dur,level,f0=670,amount=30){
    air(at,dur*.56,513,.96,level*.69,.005,4);
    air(at+.005,dur*.88,2320,.8,level*.56,.017,6);
    for(let j=0;j<amount;j++){
      const f=f0*2**(r()*3.1),g=.13+.87*r(), x=r()**1.77;
      const delay=at+dur*x,life=(.017+r()*.039)/Math.sqrt(f/f0);
      const weight=(1-.87*x)*g*level;
      tone(delay,life,f,f*(1.02+r()*.06),.58*weight,.0006,5,3);
      air(delay+.00035,life*1.6,f*1.27,.95,weight*.24,.001,6);
    }
  }
  // Layered fabric and strap slip. The pressure profile follows the load on
  // the bearings. Individual stitching passes are below the frame interval.
  function tension(at,len,gain,pull=1){
    const cloth=resonator(749*pull,.97), seam=resonator(3116*pull,1.22);
    const rasp=resonator(271*pull,3.1), seam2=resonator(7140,.65);
    let slip=0,jitter=0;
    layer(at,len,gain,.022,.58,(t,u)=>{
      let loud=Math.sin(Math.PI*u)**1.3;
      jitter+=.033*(noise()-jitter);
      slip+=TAU/SR*(111+pull*loud*173+42*Math.sin(t*28)+jitter*370);
      const pressure=(.81+.14*Math.cos(2.4*slip)+.21*Math.sin(slip))*(.86+.14*Math.sin(t*93));
      const x=noise()*pressure;
      return loud*(2.37*cloth(x)+.94*seam(x)+2.63*rasp(x)+.27*seam2(x));
    });
  }
  // Friction excites a lightly coupled bank of bending modes in guards,
  // hinges and rails. The slip rate is not locked to a fixed oscillator.
  function hinge(at,len,gain,hz=595){
    const lo=resonator(hz,7),hi=resonator(hz*2.53,9),ext=resonator(hz*4.12,11);
    let d=0, drift=0, energy=0, p=0;
    layer(at,len,gain,.024,.9,(t,u)=>{
      drift+=.011*(noise()-drift);
      const speed=Math.sin(Math.PI*u)**.56;
      d+=(speed*(235+229*drift)+43)/SR;
      if(d>1){d-=.71+r()*.56;energy=.35+.65*r()}
      energy*=.956;
      const x=noise()*energy;p=.63*p+.37*x;
      return speed*(7*lo(p)+3.55*hi(x)+.88*ext(x));
    });
  }
  function sole(at,g,grate){
    const f=.864+r()*.238;
    tension(at,.107,.124*g,.68);
    air(at+.012,.176,120,.92,.47*g,.007,7);
    air(at+.016,.091,218/f,1.17,.39*g,.006,5);
    tone(at+.013,.23,122/f,55/f,.36*g,.004,6.7,17);
    plate(at+.019,grate?136:108,g*.245,grate?.87:.64);
    if(grate)plate(at+.026,387,g*.14,.54);
    const toe=at+.058+.067*r();
    air(toe,.075,505/f,1.5,g*.29,.003,6);
    air(toe,.12,1025/f,1.18,g*.136,.014,5);
    plate(toe+.007,grate?297:206,.116*g,.52);
    for(let i=0;i<5;i++){
      const c=toe+.125*r()**1.74;
      air(c,.036,1160+2400*r(),.75,.17*g*r(),.0004,7);
    }
    tension(toe+.034,.174,g*.053,1.31);
    hinge(toe+.016,.18,g*.18,272*f);
    if(grate||r()>.45) {
      const d=toe+.026+r()*.134;
      plate(d,602*r()+490,.036*g,.24);
      plate(d+.027,1341*r()+427,.021*g,.18,7);
    }
  }
  // Time-varying resonant band via the topology-preserving SVF. A changing
  // vocal tract needs continuous filter states between successive articulations.
  function formant(q){
    let z1=0,z2=0,g=.05,k=1/q,a=1,b=0;
    return (x,f,reset)=>{
      if(reset){
        g=Math.tan(Math.PI/SR*f);a=1/(1+g*(g+k));b=g*a;
      }
      const v=x-z2, bp=a*z1+b*v, lp=z2+g*bp;
      z1=2*bp-z1; z2=2*lp-z2;
      return k*bp;
    };
  }
  function throat(at,len,base,rise,level,rasp,bite) {
    const size=.83+.21*r(), tract=[formant(4.5),formant(6.5),formant(7.2),formant(5.2)];
    const chest=resonator(125*size,2),fric=resonator(2610,.54);
    const pressure=resonator(64,.85),spit=resonator(4640,1.21);
    const release=.69+.18*r(), h=2.9+r()*4.3, pattern=TAU*r(), split=1.45+r()*.26;
    let phase=.71,second=.33,jitter=0,opening=.54,period=0,cycle=.86;
    let turbul=0,variance=.02,low=0;
    layer(at,len,level,Math.min(.052,len*.14),.53,(t,u)=>{
      const env=Math.sin(Math.PI*u**release)**.64;
      const motion=Math.sin(h*t+pattern)+.26*Math.cos(26*t)+.33*Math.sin(49*t+pattern);
      const gape=Math.max(.042,Math.min(1,.041+.77*env+.154*motion+.043*Math.cos(77*t)));
      const pitch=base*(.49+rise*.61*gape+.24*env+.125*motion);
      phase+=pitch*(1+jitter)/SR;
      second+=split*pitch*(1+.12*Math.sin(51.34*t)-.4*jitter)/SR;
      if(second>=1)second--;
      if(phase>1){
        phase--;period++;
        jitter=.17*jitter+.235*noise();
        opening=.34+.36*r();
        cycle=(.55+.45*r())*(period%2?.68+.24*noise():1);
        variance=.026+.075*r();
      }
      const q=phase/opening;
      const pulse=q<1?(1-Math.cos(q*TAU))*.5:0;
      const closure=Math.exp(-Math.abs(q-.68)/variance);
      const other=Math.exp(-Math.abs(second-.12)*9);
      const folds=cycle*(pulse-.64*closure)+.36*other-.28;
      const n=noise();
      const bubbles=.73+.42*Math.sin(47*t)+.24*Math.sin(163*t+1.34*Math.sin(74*t))+.19*pressure(n);
      const flux=Math.max(0,bubbles)*(.235+cycle*pulse+.36*other+.22*closure);
      turbul=.64*turbul+n*.36;
      const x=folds+rasp*(.94*turbul+.114*n)*flux;
      const reset=((t*SR+.5|0)&15)===0, unit=size*(1+.063*motion);
      const body=tract[0](x,unit*(224+gape*409),reset);
      const cry=tract[1](x,unit*(710+gape*438+154*Math.sin(9*t+pattern)),reset);
      const tongue=tract[2](x,unit*(1377+gape*554+157*motion),reset);
      const teeth=tract[3](x,unit*(3260-704*gape+400*Math.cos(21*t)),reset);
      const voiced=.91*body+1.4*cry+.79*tongue+.4*teeth;
      const sibilant=fric(n)*gape*flux*(.044+.052*bite);
      const wet=spit(n)*closure*(.103+.211*gape);
      const chestCavity=chest(x)*.72;
      const raw=1.3*voiced+chestCavity+.095*x+wet+sibilant;
      low+=.555*(raw-low);
      return env*Math.tanh(1.32*low)*(.81+.12*motion);
    });
  }
  // Close respirator. Air is drawn through the nose, the mouth opens under
  // stress, then a flexible exhaust valve chatters as its differential falls.
  function exhale(at,len,gain,inward){
    const f1=formant(2.8),f2=formant(3.1),f3=formant(2.55),airflow=resonator(5412,1.15);
    const f0=resonator(134,3.12),size=.92+.16*r();
    let micro=0;
    layer(at,len,gain,.03,.13,(t,u)=>{
      const flow=Math.sin(Math.PI*u**(inward?1.19:.61))**1.21;
      const a=flow*.84+.097*Math.sin(17*t)+.048*Math.cos(24*t),n=noise();
      const v=((t*SR+.5|0)&31)===0;
      micro+=.004*(n-micro);
      const throat=f1(n,((inward?428:289)+a*159)*size,v);
      const palate=f2(n,((inward?909:681)+a*353)*size,v);
      const mouth=f3(n,((inward?2057:1679)+a*374)*size,v);
      return (.94+micro*2.24+.045*Math.sin(39*t))*flow*(throat*3.4+palate*1.54+mouth*(inward?.79:.32)+airflow(n)*.17+(inward?.49:1.83)*f0(n));
    });
  }
  function crack(at,vol,scale=1){
    const f=.86+r()*.27;
    air(at,.031,2151*f,.73,.68*vol,.00022,9);
    air(at+.001,.039,6380*f,.78,.52*vol,.00016,7);
    air(at+.004,.085,875*scale,1.46,.76*vol,.0013,6);
    plate(at+.001,436*scale,.37*vol,.15,9);
  }
  function motor(at, len, hz, level) {
    let ph = 0;
    layer(at, len, level, .05, .7, (t, u) => {
      const torque = Math.min(1, u * 5, (1 - u) * 5);
      ph += TAU * hz / SR * (.42 + .62 * torque + .035 * Math.cos(t * 21));
      return (Math.sin(ph + 1.16 * Math.sin(ph * 6.83)) + .27 * Math.sin(ph * 1.97)) * torque;
    });
  }
  function contact(at, v) {
    air(at, .077, 1920, .87, v);
    metal(at, .137, 644, v * .67);
    tone(at, .06, 650, 178, v, .001);
  }
  switch (name) {
    case 'cloth':
      tension(0,.219,.73);hinge(.027,.24,.37,346);
      for(let i=0;i<5;i++) {
        let p=.048+r()**1.68*.18;
        plate(p,458+r()*370,.18+.23*r(),.16,7);
      }
      break;
    case 'step':
    case 'grate':
      sole(0,1,name==='grate');break;
    case 'slick':
      liquid(.004,.32,.89,752,67);
      liquid(.106,.29,.55,1230,23);
      tension(.065,.193,.21,.78);
      break;
    case 'body':
      air(0,.24,93,.91,.91,.008,6);
      air(.013,.43,268,1.12,.58,.004,6);
      plate(.005,73,.57,1.41);
      plate(.022,196,.29,1.29);
      plate(.092,294,.21,.54);
      tension(.031,.193,.23,.71);
      hinge(.096,.28,.31,242);
      contact(.18,.104);
      break;
    case 'evade':
      tension(0,.35,.46,.63);
      air(.004,.36,260,.7,.4,.088,5.75);
      air(.043,.21,1020,1.27,.226,.031,4);
      exhale(.061,.45,.31,false);
      hinge(.071,.25,.57,497);
      sole(.213,.76,false);
      break;
    case 'claw':
      air(0,.14,173,1.69,.58,.001,5);
      liquid(.001,.107,.37,773,14);
      air(.007,.16,349,.8,.32);
      plate(.01,168,.22,.81);
      for(let k=0;k<4;k++) {
        let d=.013+.126*r()**2;
        const f=577+r()*1032;
        air(d,.043,f,3,.28*r());
        plate(d,f,.17,.152,6);
      }
      hinge(.066,.127,.45,784); break;
    case 'inhale':
      exhale(.001,.77,.63,false);
      throat(.05,.43,74,-.14,.26,1.92,.85);
      liquid(.12,.47,.21,1130,22);
      break;
    case 'arc':
      // The coil resonates in the chassis as a plasma bloom tears open the air.
      crack(.0005,1.31);
      tone(.002,.248,138,44,.87,.0014,5,15,.037);
      tone(.009,.358,88,39,.72,.005,4,6);
      air(.003,.176,163,.94,.86,.004,7);
      air(.006,.149,451,.88,.92,.003,5);
      air(.019,.42,1280,1.18,.41,.003,7);
      // Chassis resonances with a fast dispersion sweep and a slower
      // pressure wave. Retain midrange information on small speakers.
      air(.013,.49,311,2.21,.62,.013,6.3);
      air(.018,.65,723,1.02,.29,.007,5.41);
      tone(.003,.44,204,41,.63,.002,4,6,.37);
      for(let k=0;k<7;k++){
        const d=.001+.00063*k, f=335+234*k+r()*42;
        tone(d,.169+k*.017,f*3.43,f,.39/(1+.127*k),.002,4.5,10,.361);
      }
      const plasma=resonator(4175,.91);
      let fm=.34;
      layer(.003,.126,.45,.002,5,(t,u)=>{
        fm+=TAU*(7116*(1-u)**2.1+274)/SR;
        return Math.sin(fm+1.67*Math.sin(fm*.612+noise()*.31))+.8*plasma(noise());
      });
      air(.052,.373,3769,.71,.123,.009,7);
      plate(.044,272,.203,.54);
      plate(.131,451,.139,.26);
      for(let j=0;j<23;j++) {
        const t=.016+.34*r()**2;
        air(t,.008+r()*.039,1401+3600*r(),.71,.142*r(),.00025,7);
      }
      hinge(.124,.139,.27,1207);
      contact(.203,.104);
      break;
    case 'dry':
      contact(0,.54); plate(.037,563,.24,.16);
      hinge(.021,.097,.47); contact(.069,.2);
      tone(0,.106,214,81,.51,.003,7,7);
      break;
    case 'charge':
      contact(0,.46);hinge(.006,.19,.77,519);
      tension(.019,.41,.19);
      plate(.147,216,.32,.29);
      air(.148,.19,980,.81,.49,.004,7);
      motor(.227,.59,142,.121);
      air(.192,.552,2709,1.34,.13,.079,4);
      tone(.238,.55,76,196,.117,.161,1.4,1.7,.34);
      tension(.43,.46,.16);
      contact(.592,.28);
      plate(.642,659,.17,.32);
      hinge(.719,.259,.51,309);
      plate(.972,168,.44,.45);contact(.974,.45);
      air(.98,.17,221,.73,.72);
      air(.991,.36,2130,1.02,.115,.017,5);
      plate(1.049,363,.25,.43);contact(1.091,.24);
      break;
    case 'impact':
      crack(0,.59,.71);
      air(.002,.186,176,.74,.74,.003,7);
      air(.009,.16,429,1.41,.71,.005,7);
      air(.014,.247,894,.93,.37,.003,4);
      liquid(.012,.259,.79,569,64);
      liquid(.058,.409,.57,924,56);
      for(let j=0;j<6;j++){
        const d=.01+.15*r();
        air(d,.07,130+r()*430,.68,.52*r());
        tone(d,.057,103+r()*381,62+r()*81,.21,.001,4,3,.74);
      }
      break;
    case 'ricochet':
      crack(0,1.19);
      plate(.002,167,.48,1.04);
      plate(.005,407,.41,.87);
      for(let j=0;j<8;j++){
        const d=.025+.58*r()**1.65;
        plate(d,403+r()*1320,.154*r(),.067+r()*.37,7)
      }
      air(.054,.401,1890,.67,.23,.013,6);break;
    case 'scream':
      exhale(.001,.31,.43,true);
      throat(.067,1.13,216,1.61,1.26,.91,2.5);
      throat(.21,.96,133,.81,.68,1.51,1.8);
      throat(.92,.64,85,-.21,.41,1.8,.35);
      liquid(.039,.29,.27,727,38);air(.34,.87,2915,1,.079,.14,5);
      break;
    case 'snarl':
      throat(.001,.72,83,.43,1.15,1.71,1.3);
      throat(.13,.647,118,.47,.59,2.12,1.94);
      exhale(.137,.811,.33,false);
      liquid(.01,.18,.18,831,21);
      liquid(.311,.41,.21,552,33);
      break;
    case 'slash':
      tension(0,.15,.34,.67);
      air(.014,.266,314,.82,.85,.094,8);
      air(.038,.224,1686,.75,.64,.067,8);
      air(.069,.198,4329,.73,.27,.044,7);
      hinge(.09,.23,.36,1461);
      liquid(.12,.241,.36,840,24);
      break;
    case 'hurt':
      air(.007,.27,136,.87,.79,.003,5);
      air(.009,.207,417,.91,.54,.004,7);
      plate(.018,134,.38,.56);
      plate(.04,381,.24,.31);
      hinge(.049,.27,.31,402);
      throat(.047,.34,146,.32,.69,.76,.41);
      exhale(.04,.639,.47,false);
      liquid(.07,.265,.25);
      tone(.013,.72,71,39,.47,.024,6,7);
      break;
    case 'kill':
      liquid(0,.51,.72,659,52);
      air(.017,.163,206,.781,.83);
      throat(.03,.67,169,.43,.98,1.24,1.6);
      throat(.24,.695,104,-.32,.75,1.61,.61);
      exhale(.31,.88,.31,false);
      liquid(.47,.63,.33,1304,32);
      sole(.476,.81,false);
      air(.652,.53,84,1.72,.87,.01,7);
      air(.662,.24,387,.99,.57);plate(.68,95,.18,1.32);
      liquid(.675,.54,.44,550,42);
      break;
    case 'boss':
      air(0,2.58,59,1.98,.33,.27,4.37);
      throat(.033,2.19,44,.58,1.06,1.36,1.08);
      throat(.213,1.942,92,.94,.92,1.06,1.64);
      throat(.444,1.437,204,1.28,.68,.86,2.34);
      throat(1.782,1.13,72,-.12,.41,1.88,.56);
      exhale(.05,1.564,.34,true);exhale(1.31,1.537,.33,false);
      air(.37,1.66,121,1.76,.29,.262,4);
      liquid(.3,.47,.25,639,42);liquid(1.73,.71,.23,723,33);
      break;
    case 'gate':
      plate(.001,107,.71,.96);plate(.024,297,.37,.55);
      boot(.01,1.32,1.03);
      air(.039,.56,1670,.82,.31,.033,4.1);
      motor(.049,.79,76,.194);hinge(.09,.814,.42,250);
      air(.064,.88,237,1.14,.59,.138,2.7);
      air(.21,.71,670,1.39,.21,.13,1.98);
      for(let j=0;j<16;j++){
        const d=.12+.666*j/16+r()*.013;
        plate(d,137+j*2,.09+.09*r(),.28,8);
        air(d,.064,312,1.4,.127,.003,7);
      }
      boot(.887,1.34,1.37);plate(.884,106,.54,1.36);plate(.916,267,.33,.73);
      air(.901,.87,1053,.67,.23,.026,6);
      break;
    case 'unlock':
      contact(0, .22); motor(.036, .25, 156, .4); boot(.269, .62, .89);
      tone(.015, .23, 371, 370, .13, .006); tone(.132, .54, 557, 554, .14, .01);
      break;
    case 'denied':
      for (const d of [0, .158]) {
        contact(d, .17); tone(d, .122, 133, 122, .55, .008, 1.7, 1, .75);
      }
      break;
    case 'heal':
      contact(0, .59); boot(.069, .57, .73); air(.09, .89, 1511, .8, .23, .024, 4);
      tone(.111, .77, 95, 171, .26, .11, 2, 2.1);
      tone(.18, 1.43, 306, 330, .115, .28, 4, 2);
      tone(.39, 1.35, 471, 494, .081, .27, 4, 2);
      contact(.632, .15);
      break;
    case 'pickup':
      contact(0, .44); boot(.047, .52, .73); contact(.12, .31);
      metal(.1, .38, 744, .14);
      break;
    case 'power':
      boot(0, 1.25, 1.67); metal(.02, .65, 117, .45);
      for (let i = 0; i < 4; i++) {
        tone(.1 + i * .14, 2.84, 26 * (i + 1), 55 * (i + 1), .42 / (1 + i * .44), .63, 2, 3, .26);
      }
      air(.28, 2.36, 224, 1, .36, .74, 2); air(.65, 1.94, 1750, 1, .13, .78, 3);
      boot(1.97, 1.23, 1.46); metal(1.98, 1.33, 136, .34);
      break;
    case 'alarm':
      for (const d of [0, 1.1]) {
        tone(d, .86, 254, 325, .57, .135, .8, 4, .45);
        tone(d, .83, 256, 322, .57, .14, .8, 4);
        tone(d, .79, 512, 650, .15, .14, .8, 4);
        air(d, .91, 782, 1, .075, .12, 1);
      }
      break;
    case 'drip': {
      const f=1120+892*r();
      air(0,.028,1670,.75,.283,.001,6);
      tone(.001,.035,f,f*1.052,.231,.0006,5,1.7);
      liquid(.002,.096,.17,971,9);
      plate(.006,794,.08,.19,5);
      break;
    }
    case 'steam':
      air(0, 1.95, 2250, .77, .29, .03, 4);
      air(.025, 1.89, 4580, .86, .16, .077, 3.7);
      air(.025, 2.1, 581, 1.08, .26, .069, 4.43);
      motor(.024, .33, 103, .32); contact(0, .39);
      break;
    case 'spark':
      for (let i = 0; i < 18; i++) {
        const d = r() ** 2 * .39;
        air(d, .008 + .021 * r(), 2200 + 2810 * r(), .7, 1 - d, .0003, 5);
        tone(d, .029, 170 + r() * 580, 88, .71, .0009, 5, 1, 1.4);
      }
      break;
    case 'stinger':
      tone(.004, 1.91, 119, 32, .83, .004, 4, 14);
      air(.021, .99, 260, 1, .55); metal(.003, 1.66, 133, .4);
      for (let i = 0; i < 7; i++) {
        const f = [147, 151, 219, 313, 444, 623, 883][i];
        tone(.021 * i, 1.91, f * .98, f * (1 + noise() * .049), .24 / (1 + .34 * i), .088, 4, .6, .54);
      }
      break;
    case 'win':
    case 'death': {
      const win = name === 'win';
      const tones = win ? [55, 82.41, 110, 164.81, 246.94, 329.63, 415.3] : [73.42, 74.52, 110, 116.54, 148, 220, 311];
      tone(0, 3.57, 87, win ? 55 : 29, .83, .028, 4, 7);
      air(.007, 3.91, 174, .8, .25, .29, 4);
      for (let i = 0; i < tones.length; i++) {
        const f = tones[i];
        tone(.17 * i, 5.2, f, win ? f : f * .731, .34 / (1 + i * .19), .5, 3.4, .62, .14);
        tone(.23 * i, 4.9, f * 1.008, win ? f * .999 : f * .742, .23 / (1 + i * .18), .73, 4, .62);
      }
      if (win) metal(1.63, 4.49, 659.25, .069, .024);
      else { boot(.011, 1.23, 1.16); metal(.027, 2.11, 98, .48); }
      break;
    }
    case 'pulse':
      tone(.003, 1.09, 174, 37, .87, .006, 5, 11, .51);
      for (let i = 0; i < 5; i++) tone(i * .041, .81, 251 + 64 * i, 1250 + i * 149, .16, .024, 4, 3, .31);
      air(0, 1.18, 860, .84, .31, .12, 4);
      metal(.042, 1.77, 217, .17);
      break;
    case 'click': contact(0, .69); boot(.003, .39, .72); break;
    case 'log':
      contact(0, .41); air(.021, .41, 2020, 1.27, .09, .034, 4);
      tone(.019, .32, 441, 440, .23, .002); tone(.127, .42, 552, 550, .25, .004);
      break;
    case 'heart':
      for(const d of [0,.183]){
        const g=d?.72:1;
        tone(d,.225,78,42,.71*g,.013,6,5);
        air(d,.162,111,1.02,.52*g,.012,7);
        air(d+.025,.136,248,1.65,.19*g,.024,7);
        air(d+.036,.202,68,2.37,.21*g,.031,6);
      }
      break;
    case 'breath':{
      const len=.79+r()*.47;
      hinge(.008,.156,.078,380);
      exhale(.017,len,.56,true);
      const ex=len+.083+r()*.17;
      air(ex,.078,1580,1.31,.054,.003,7);
      exhale(ex+.018,1.14+r()*.422,.78,false);
      hinge(ex+.017,.42,.105,189);
      air(ex+.16,.85,2179,.75,.035,.17,4.2);
      break;
    }
    case 'knock':{
      const pitch=.73+r()*.55;
      for(const d of [0,.113+r()*.19,.47+r()*.29]){
        const g=.72+r()*.28;
        air(d,.249,83*pitch,.99,g*.96,.007,6);
        air(d+.01,.33,311*pitch,1.14,g*.44,.013,6);
        plate(d+.004,96*pitch,.53*g,1.36);
        plate(d+.04,244*pitch,.12*g,.79);
      }
      break;
    }
    case 'strain': {
      const rate=.97+r()*.16;
      for(let i=0;i<8;i++){
        const f=rate*(73.41+72.9*i+(i>1?9:1)*noise()),res=formant(63+r()*107);
        layer(.03*i,2.9,.52/(1+.26*i),.289,1.34,(t,u)=>{
          const stress=Math.sin(Math.PI*u**(.74+i*.04));
          const pressure=f*(1+.14*stress-.33*u+.021*Math.sin(14*t));
          return res(noise(),pressure,(t*SR+.5&31)===0)*78*stress;
        });
      }
      hinge(.39,1.43,.43,419);hinge(1.7,.78,.35,229);
      air(.25,2.84,164,2.39,.24,.51,4);
      plate(1.44,91,.177,1.87);
      break;
    }
    case 'shudder':
      air(0,2.71,49,2.47,.89,.27,3.5);air(.16,1.97,77,2.63,.49,.11,4);
      for(let j=0;j<18;j++){
        const d=.27+r()*1.36;
        plate(d,84+r()*170,.137*r(),.19+r()*.43,8);
      }
      hinge(.06,.9,.31,189);
      break;
    case 'drain':
      for(let j=0;j<11;j++){
        liquid(r()*1.31,.175+r()*.089,.23+r()*.42,922+r()*642,13)
      }
      air(.21,1.69,1464,.59,.14,.15,3.24);
      break;
    case 'vents': {
      // A second pair of lungs in the maintenance ducts.
      air(.04,1.43,320,.95,.18,.19,4);
      for(let j=0;j<5;j++){
        const d=.033+j*.21+r()*.083;
        plate(d,146,.23,.41);hinge(d+.066,.13,.83,629-j*74);
        air(d,.09,121,1.44,.38);
      }
      exhale(.22,.69,.51,true);
      throat(.91,.83,64,.29,.46,1.2,.24);
      break;
    }
    case 'score':
      tone(0,.741,81,38,.72,.008,5,8,.13);
      air(.002,.382,104,1.76,.31,.007,6);
      air(.013,.36,356,.87,.221,.004,7);
      plate(.021,109,.118,.95);
      break;
    case 'bow': {
      const roots=[110,116.54,146.83,220,311.12,329.62,349.22,466.16];
      const base=roots[Math.floor(r()*roots.length)];
      for(let i=0;i<6;i++){
        const f=base*(1+.019*noise())*(i<2?1:i<4?2:4);
        const band=resonator(f,66);
        layer(.013*i,2.42,.41/(1+i*.18),.61,2.19,(t,u)=>band(noise())*44*Math.sin(Math.PI*u)**.62);
        tone(.033*i,2.587,f*1.023,f,.168/(1+.33*i),.68,2.06,2,.023)
      }
      break;
    }
    default: return;
  }
  const out = new Float32Array(Math.ceil(end * SR) + 1);
  for (const take of takes) take(out);
  return fit(out, .204);
}

function texture(name, side, seed) {
  const r = generator(seed + side * 88939), noise = () => r() * 2 - 1;
  if(name==='room'||name==='gallery'){
    // Directional early paths are rendered separately. This stereo impulse
    // models the many higher-order returns through a choice of two enclosures.
    const hall=name==='gallery',len=hall?3.61:1.69;
    const ret=new Float32Array(Math.round(len*SR));
    const predelay=hall?.061:.023;
    const delayTime=hall?[.079,.106,.147,.211,.264,.357]:[.031,.046,.057,.074,.119,.166];
    for(let j=0;j<delayTime.length;j++){
      const start=Math.round(SR*(delayTime[j]+r()*(hall?.017:.006)));
      const amp=(.63+r()*.34)*(.93**j);
      const ring=resonator(412+1060*r(),.8);
      for(let k=0;k<190;k++)ret[start+k]+=amp*Math.exp(-k/34)*(noise()*.38+ring(noise())*.78);
    }
    let h=0,m=0,l=0,d=0;
    const modes=[97.3,148.1,279.2,501.6,579.2,1052].map(f=>resonator(f*(.99+r()*.02),39+r()*27));
    let energy=0;
    const bassDecay=hall?2.07:4.42, midDecay=hall?2.67:5.97, trebleDecay=hall?5.68:10.7;
    for(let i=0;i<ret.length;i++){
      const t=i/SR,n=noise();
      h+=.56*(n-h);m+=.267*(n-m);l+=.079*(m-l);d+=.0086*(l-d);
      const late=Math.max(0,Math.min(1,(t-predelay)*(hall?14:31)));
      const resonance=modes[0](l)+modes[1](l)+modes[2](m)+.67*modes[3](m)+.47*modes[4](h)+.31*modes[5](h);
      const wave=.148*(h-m)*Math.exp(-trebleDecay*t)+.152*(m-l)*Math.exp(-midDecay*t)+(.21*(l-d)+.303*resonance)*Math.exp(-bassDecay*t);
      ret[i]+=late*wave;
      energy+=ret[i]*ret[i];
    }
    const norm=.77/Math.sqrt(energy);
    for(let i=0;i<ret.length;i++)ret[i]*=norm;
    return ret;
  }
  const n = ({hull: 8.76, draft: 11.02, strings: 18.9, choir: 14.7,
    impeller: TAU * 8 / (.296 * 23), furnace: TAU * 3 / 2.27, reactor: 8.61})[name] * SR | 0;
  const seam = SR * 1.25 | 0, data = new Float32Array(n + seam);
  const bands = (list) => {
    for (const [hz, q, level, rate] of list) {
      const band = resonator(hz, q), offset = r() * TAU;
      for (let i = 0; i < data.length; i++)
        data[i] += band(noise()) * level * (1 + .38 * Math.sin(i * rate / SR + offset));
    }
  };
  if (name === 'impeller') {
    // Eight blade passes at the impeller's actual angular velocity.
    bands([[105,3.2,2.3,1.9],[251,4.6,1.8,1.8],[802,4,.93,.87],[2420,.92,.11,2.9]]);
    for (let i = 0; i < data.length; i++) {
      const t = i / SR, pass = t * .296 * 23;
      const vane = .5 + .5 * Math.cos(pass);
      data[i] *= .63 + .71 * vane ** 4;
      data[i] += (.09 + .056 * vane) * Math.sin(TAU * 82.34 * t + .25 * Math.sin(pass));
      data[i] += .043 * Math.sin(TAU * 247.95 * t + .55 * Math.sin(2 * pass));
    }
  } else if (name === 'furnace') {
    // Match the breathing sac's primary expansion and secondary contraction.
    bands([[85,3.8,4.2,1.17],[321,4.2,3.13,.8],[937,2.7,.94,.45],[1460,2.1,.36,2.7]]);
    for (let i = 0; i < data.length; i++) {
      const t = i / SR, beat = t * 2.27, draw = .5 + .5 * Math.sin(beat);
      const pulse = draw ** 17 + .61 * (.5 + .5 * Math.sin(beat - .61)) ** 27;
      data[i] *= .36 + .92 * draw ** 3 + .37 * pulse;
      data[i] += .28 * pulse * Math.sin(TAU * 54.5 * t + 1.35 * Math.sin(TAU * 26.9 * t));
    }
  } else if (name === 'reactor') {
    bands([[145,5.7,1.36,.63],[624,11.31,.41,1.86],[3430,.91,.063,3.7]]);
    for (let i = 0; i < data.length; i++) {
      const t = i / SR, surge = .5 + .5 * Math.sin(1.36 * t + .71 * Math.sin(4.02 * t));
      const phase = TAU * 55 * t + .48 * Math.sin(2.97 * t);
      data[i] *= .61 + 1.13 * surge ** 6;
      data[i] += .117 * Math.sin(phase + .17 * Math.sin(4 * phase))
        + .061 * Math.sin(phase * 2.004) + .029 * Math.sin(phase * 5.996)
        + .022 * surge * Math.sin(phase * 8.013 + 1.24 * Math.sin(phase * 1.5));
    }
  } else if (name === 'hull') {
    bands([[65,2.7,4.3,1.8],[126,6,2.2,2.9],[315,1.4,.41,4.2],[1090,5,.13,12.8]]);
    for (let i = 0; i < data.length; i++) {
      const t = i / SR, wobble = Math.sin(2.1 * t);
      const drive = TAU * 36.71 * t + .22 * wobble;
      data[i] += .082 * Math.sin(drive) + .06 * Math.sin(2 * drive + side * .2)
        + .043 * Math.sin(3.004 * drive + .15 * wobble)
        + .018 * Math.sin(5.96 * drive + .31 * Math.sin(11 * t + side));
    }
  } else if (name === 'draft') {
    bands([[182,2.7,1,.77],[491,3,.61,.87],[936,1.3,.28,.47],[2960,1,.124,1.16],[5780,2,.035,1.34],[781,49,.25,.83]]);
  } else {
    const choir = name === 'choir';
    // D, suspended fourths and microtonal beating. Each string has independently
    // drifting bow pressure, vibrato phase, pitch and inharmonic overtones.
    const notes = choir ? [73.42,110,116.54,146.83,151.34,220,233.08,311.13,441.13,467.6]
                        : [54.92,73.42,110,111.1,146.83,219.89,293.67,439.6];
    for (let j = 0; j < notes.length; j++) {
      let p = r() * TAU, shift = r() * TAU;
      const f = notes[j] * TAU / SR * (1 + .00186 * noise());
      const drift = .47 + r() * .94, slow = .24 + .17 * r(), amp = 1 / (1 + .32 * j);
      for (let i = 0; i < data.length; i++) {
        const t = i / SR;
        const env = .54 + .41 * Math.sin(shift + t * slow) + .05 * Math.sin(61 * t + p * .003);
        p += f * (1 + (choir ? .004 : .002) * Math.sin(t * drift + shift) + .0009 * Math.sin(29.7 * t + shift));
        data[i] += amp * env * (Math.sin(p) + .29 * Math.sin(2.003 * p) + .12 * Math.sin(3.011 * p + .81 * noise()));
      }
    }
    bands([[409,1.2,.63,.67],[1448,2,.21,1.1]]);
  }
  for (let i = 0; i < seam; i++) {
    const theta = Math.PI * .5 * (i / seam);
    data[i] = data[n + i] * Math.cos(theta) + data[i] * Math.sin(theta);
  }
  return fit(data.slice(0, n), .166);
}
return id => {
  const [name, variant] = id.split('/');
  let seed = 42831 + 2909 * (+variant || 0);
  for(let j=0;j<name.length;j++)seed=Math.imul(31,seed)+name.charCodeAt(j)|0;
  if (['room','gallery', 'hull', 'draft', 'strings', 'choir'].includes(name))
    return [texture(name, 0, seed), texture(name, 1, seed)];
  if (['impeller','furnace','reactor'].includes(name)) return [texture(name, 0, seed)];
  const mono = gesture(name, seed);
  return mono && [mono];
};
}

// Dry amplitude, indirect send, pitch variation and minimum retrigger interval.
const mix = {
  step:[.226,.31,.091,.114],grate:[.244,.34,.092,.114],slick:[.085,.24,.14,.116],cloth:[.077,.043,.135,.101],
  claw:[.227,.39,.121,.062],inhale:[.243,.3,.14,.27],body:[.563,.37,.096,.17],evade:[.449,.23,.086,.17],
  ricochet:[.71,.52,.17,.013],shudder:[.512,.67,.141,.51],drain:[.21,.53,.148,.32],vents:[.462,.53,.084,.53],bow:[.34,.21,.027,.32], arc: [1.19,.46,.057,.036], dry: [.36,.15,.06,.12],
  charge: [.55,.23,.043,.24], impact: [.71,.27,.152,.023],
  scream: [.73,.37,.18,.28], snarl: [.71,.3,.16,.19], slash: [.91,.29,.11,.07],
  hurt: [.89,.21,.098,.12], kill: [.74,.34,.14,.077], boss: [.92,.46,.03,.3],
  gate: [.91,.48,.04,.42], unlock: [.49,.24,.029,.18], denied: [.33,.14,.02,.24],
  heal: [.54,.13,.026,.29], pickup: [.44,.16,.05,.089], power: [.683,.47,.022,.34],
  alarm: [.5,.46,.014,.83], drip: [.17,.53,.27,.155], steam: [.263,.41,.17,.32],
  spark: [.46,.31,.21,.089], stinger: [1,.46,.049,.44],
  win: [.54,.31,0,.44], death: [.61,.36,0,.44], pulse: [.82,.43,.044,.13],
  click: [.26,.09,.027,.029], log: [.37,.17,.015,.14],
  heart: [.43,.01,.033,.32], breath: [.229,.02,.108,1.05], knock: [.61,.61,.27,.45],
  strain: [.75,.75,.23,.66], score: [.439,.39,.012,.11]
};
const beds = ['hull','draft','strings','choir'];
// World-space acoustic anchors shared with the industrial hall designs. The
// opposite rotors are offset in phase to avoid a mono sweet spot at midspan.
const machinery = [
  ['impeller', -14.716, 1.411, -36, .18, 0],
  ['impeller',  14.716, 1.411, -36, .18, 2.39],
  ['furnace', 0, 8.82, -91.991, .31, 0],
  ['reactor', 0, 7.824, -133.184, .225, 0]
];
const variants = {
  step:6, grate:5, slick:5, cloth:5, drip:4, scream:3, snarl:5, claw:5, inhale:4, slash:3, impact:5, spark:3, arc:4, strain:3, knock:3,
  body:3, ricochet:3, breath:4, bow:6, vents:3, evade:2, kill:3, drain:2
};

export function createSound() {
  let ac, master, dry, send, wet, tone, worker, muted = false, paused = false;
  let current = {x:0, y:1.6, z:0,yaw:0}, lastZone = 0, stepPhase = .5, left = false;
  let nextHeart = 0, nextBreath = 0, nextEvent = 0, nextBeat = 0, beat = 0;
  let danger = 0, fatigue = 0, lastMix = -1, transition = 0, lastFrame = 0;
  const pcm = new Map(), buffers = new Map(), channels = {}, last = {}, active = new Set();
  const radiators = new Map();
  const synth = bankRenderer();
  const rand = Math.random;
  const queue = [...new Set(['room','gallery','hull','draft','step','cloth','slick','arc','impact','snarl',
    'click','gate','steam','scream','stinger','strings','choir', ...machinery.map(m=>m[0]), ...Object.keys(mix)])];
  for (const [id,n] of Object.entries(variants)) for (let i=1;i<n;i++)queue.push(id+'/'+i);
  // Load balance an on-demand bank across cores. Work is shared in event
  // order rather than slices because an IR and a single switch differ by orders of magnitude.
  try {
    const size=Math.max(1,Math.min(3,Math.floor((navigator.hardwareConcurrency||4)/3)));
    const code='const render=('+bankRenderer.toString()+')();onmessage=({data:id})=>{const a=render(id);postMessage([id,a],a.map(v=>v.buffer))}';
    const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
    const pool=new Set();
    worker={terminate(){for(const w of pool)w.terminate();pool.clear()}};
    const next=w=>{
      const id=queue.shift();
      if(id)w.postMessage(id);
      else {
        w.terminate();pool.delete(w);
        if(!pool.size){worker.terminate(); worker = null; return;}
      }
    };
    try{
      for(let j=0;j<size;j++){
        const w=new Worker(url);
        pool.add(w);
        w.onmessage=({data:[id,raw]})=>{
          if(!pool.has(w))return;
          if(!buffers.has(id))pcm.set(id,raw);
          if(ac&&beds.includes(id))layer(id);
          next(w);
        };
        w.onerror=e=>{
          e.preventDefault();worker?.terminate();worker=null;
          if(ac)beds.forEach(layer)
        };
        next(w);
      }
    }finally{URL.revokeObjectURL(url)}
  }catch{worker?.terminate();worker=null}
  function buffer(id) {
    if (buffers.has(id)) return buffers.get(id);
    const samples = pcm.get(id) || synth(id);
    if (!samples) return null;
    const buf = ac.createBuffer(samples.length, samples[0].length, 32000);
    samples.forEach((v, i) => buf.copyToChannel(v, i));
    buffers.set(id, buf); pcm.delete(id);
    return buf;
  }
  function amp(value, into) {
    const n = ac.createGain();
    n.gain.value = value;
    if (into) n.connect(into);
    return n;
  }
  function response(id, hz, q = .67) {
    const node = ac.createBiquadFilter();
    node.type = id; node.frequency.value = hz; node.Q.value = q;
    return node;
  }
  function smooth(param, target, speed = .1) {
    param.setTargetAtTime(target, ac.currentTime, speed);
  }
  function layer(id) {
    if (channels[id]) return;
    const source = ac.createBufferSource();
    source.buffer = buffer(id); source.loop = true;
    const gain = amp(0, bedMix);
    source.connect(gain); source.start();
    channels[id] = { source, gain: gain.gain };
    smooth(gain.gain, id === 'hull' ? .132 : id === 'draft' ? .057 : .027, .72);
  }
  function volume() {
    if (!ac) return;
    smooth(master.gain, muted || paused ? 0 : .9, .023);
  }
  function stopMachine(machine, voice) {
    smooth(voice.gain, 0, .065);
    voice.source.stop(ac.currentTime + .38);
    radiators.delete(machine);
  }
  function industrial(t, scale) {
    for (const machine of machinery) {
      const [name, x, y, z, level, phase] = machine;
      const dz = Math.abs(current.z - z), range = name === 'furnace' ? 27 : 21;
      let voice = radiators.get(machine);
      if (dz > range) {
        if (voice) stopMachine(machine, voice);
        continue;
      }
      if (!voice) {
        if (!pcm.has(name) && !buffers.has(name) && worker) continue;
        const source = ac.createBufferSource(), point = ac.createPanner(), wall=response('lowpass',11200);
        point.positionX.value = x; point.positionY.value = y; point.positionZ.value = z;
        point.refDistance = name === 'impeller' ? 9.2 : 6.5;
        point.rolloffFactor = .91;
        source.buffer = buffer(name); source.loop = true;
        const radiance = amp(0, point), returns = amp(.36, send);
        source.connect(wall);wall.connect(radiance); point.connect(dry); point.connect(returns);
        source.onended = () => {
          source.disconnect(); wall.disconnect(); radiance.disconnect(); point.disconnect(); returns.disconnect();
        };
        source.start(ac.currentTime, Math.max(0,t + phase) % source.buffer.duration);
        voice = {source, gain:radiance.gain,wall};
        radiators.set(machine, voice);
      }
      const portal = clamp((range - dz) / 10);
      const seal=obstruction(z);
      smooth(voice.gain,level*portal*scale*(1-.68*seal),.29);
      smooth(voice.wall.frequency,12400*(1-seal)+366*seal,.24);
    }
  }
  const vocal=new Set(['scream','snarl','boss','inhale','slash','kill','impact','claw']);
  const trackHead=new Set(['scream','snarl','boss','inhale','slash']);
  const hard=new Set(['arc','gate','pulse','boss','hurt','stinger','body','kill']);
  const gear=new Set(['heart','breath','step','grate','cloth','charge','dry','heal','evade','click','pickup']);
  const follow=new Set(), tracks=new Map(), takes=new Map();
  let front=0,rear=0,late,early,helmet,bedMix,inner,duck=0,pressure=0,lastTurns=0,lastYaw=0,nextBow=0,phase=0;
  // Each lock rolls off treble and transmits hull vibration even at zero aperture.
  function obstruction(z){
    const a=-lastZone*24;
    const amount=z>a+.18?1-rear:z<a-24.18?1-front:0;
    return clamp(amount)*clamp(.38+Math.max(0,z-a,a-24-z)/1.8);
  }
  function sourcePosition(source,actor,head){
    const root=actor.s?.root,bone=actor.s?.headBone;
    if(head&&bone?.matrixWorld&&root){
      bone.updateWorldMatrix(true,false);
      const m=bone.matrixWorld.elements;
      source.x=m[12]-.118*Math.sin(actor.yaw||0);
      source.y=m[13]-.072;
      source.z=m[14]-.118*Math.cos(actor.yaw||0)
    }else{
      source.x=actor.x;source.z=actor.z;
      source.y=head?(actor.boss?1.91:1.48):.074;
    }
  }
  function moveVoice(v,dt,begin){
    if(v.actor) {
      if(v.actor.hp<=0){
        // Fall and death vocalization take over at the death point. Don't
        // keep animating a previous intake through a despawned head.
        v.actor=null;
        v.interrupted=true;
      }else sourcePosition(v,v.actor,true)
    }
    const d=Math.hypot(v.x-current.x,v.y-current.y,v.z-current.z),block=obstruction(v.z);
    const closing=begin?0:clamp((v.range-d)/Math.max(.001,dt),-8,8);
    const cutoff=clamp(15800/(1+Math.max(0,d-1.65)*.117)*(1-block*.937),415,15300);
    const damp=(v.interrupted?.025:1)*(1-.68*block)*(1-.36*clamp((d-15)/12));
    if(begin){
      v.point.positionX.value=v.x;v.point.positionY.value=v.y;v.point.positionZ.value=v.z;
      v.low.frequency.value=cutoff;v.path.gain.value=damp;
    }else{
      if(v.actor){
        smooth(v.point.positionX,v.x,.023);smooth(v.point.positionY,v.y,.023);smooth(v.point.positionZ,v.z,.023);
        smooth(v.voice.playbackRate,v.rate*(1+closing/343),.061);
      }
      smooth(v.low.frequency,cutoff,.037);smooth(v.path.gain,damp,.054)
    }
    v.range=d;
  }
  // Image-source reflections from opposing sidewalls, deck and overhead rib.
  // The image azimuth changes with listener heading. Only the indirect paths
  // receive extra propagation delay, leaving direct transients sample-accurate.
  function images(input,x,y,z,d,gain,nodes,hall){
    const W=hall?7.2:2.61,H=hall?8.54:3.71;
    const side=Math.sin(current.yaw),front=Math.cos(current.yaw);
    const dl=1450/(1+.039*d);
    const attenuation=response('lowpass',dl*(hall?2.4:3.31));
    input.connect(attenuation);nodes.push(attenuation);
    for(let i=0;i<4;i++){
      const dx=(i<2?(i===0?-2:2)*W-x:x)-current.x;
      const dy=(i<2?y:i===2?-y:2*H-y)-current.y;
      const dz=z-current.z;
      const D=Math.hypot(dx,dy,dz);
      if(D<d+.09||D>34)continue;
      const delay=ac.createDelay(.163),pan=ac.createStereoPanner();
      const level=(i<2?.37:i===2?.28:.21)*gain/(1+.22*Math.max(0,D-1));
      const path=amp(level,pan);
      delay.delayTime.value=(D-d)/343+.00032*(i+1);
      pan.pan.value=clamp((front*dx-side*dz)/Math.max(.1,D)*1.12,-.985,.985);
      attenuation.connect(delay);delay.connect(path);pan.connect(dry);
      nodes.push(delay,path,pan)
    }
  }
  function impulse(name){
    const ir=buffer(name),k=ir.sampleRate/ac.sampleRate;
    const kernel=ac.createBuffer(2,Math.floor(ir.length/k),ac.sampleRate);
    for(let c=0;c<2;c++){
      const data=ir.getChannelData(c),dst=kernel.getChannelData(c);
      for(let i=0;i<dst.length;i++){
        const u=i*k,j=Math.floor(u),d=u-j;
        dst[i]=(data[j]*(1-d)+(data[j+1]||0)*d)*Math.sqrt(k)
      }
    }
    const processor=ac.createConvolver();processor.normalize=false;processor.buffer=kernel;
    send.connect(processor);
    const path=amp(name==='room'?.84:0,wet);processor.connect(path);
    return path.gain;
  }
  function start(){
    if(ac){if(ac.state==='suspended')ac.resume().catch(()=>{});return}
    const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
    if(!Audio)return;
    try{ac = new Audio({latencyHint:'interactive'})}catch{return}
    if(ac.state==='suspended')ac.resume().catch(()=>{});
    master = amp(0, ac.destination);
    const limiter=ac.createDynamicsCompressor();
    limiter.threshold.value=-10.6;limiter.knee.value=9;limiter.ratio.value=5.8;
    limiter.attack.value=.0028;limiter.release.value=.197;
    const guard=ac.createWaveShaper();
    const shape=new Float32Array(3073);
    for(let i=0;i<shape.length;i++){
      const x=i*2/(shape.length-1)-1;
      shape[i]=Math.abs(x)<.67?x:Math.sign(x)*(.67+.29*Math.tanh((Math.abs(x)-.67)/.29));
    }
    guard.curve=shape;guard.oversample='2x';
    limiter.connect(guard);guard.connect(master);
    const cut=response('highpass',26,.61),presence=response('peaking',1920,.74);
    presence.gain.value=1.48;
    tone=response('lowpass',15500);
    dry=amp(1,cut);cut.connect(presence);presence.connect(tone);tone.connect(limiter);
    // Low-amplitude body conduction couples boots, glove latches, the coil
    // and the valve to the helmet. Keep this dry path close and centered.
    helmet=response('lowpass',896,.67);
    const shell=response('peaking',232,1.68);shell.gain.value=2.24;
    helmet.connect(shell);shell.connect(cut);
    inner=response('highshelf', 3670);
    inner.gain.value=-1.66;
    inner.connect(cut);
    wet=amp(.78,dry);send=response('highpass',112);
    early=impulse('room');late=impulse('gallery');
    bedMix=amp(1,dry);
    for(const id of beds)if(pcm.has(id)||!worker)layer(id);
    volume();nextEvent=ac.currentTime+1.57;
  }
  function play(name,x,y,z,gain=1,pan=0,pitch=1,owner=null){
    if(!ac||paused||muted||!mix[name]||!(gain>0))return;
    const now=ac.currentTime;
    const [level,reflection,variation,minInterval]=mix[name];
    if(now<(last[name]??-1)+minInterval)return;
    const spatial=Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z);
    const distance=spatial?Math.hypot(x-current.x,y-current.y,z-current.z):0;
    if(distance>51||(active.size>(hard.has(name)?48:35)))return;
    last[name]=now;
    if(name==='win'||name==='death'){
      transition=now+5.5;
      for(const channel of Object.values(channels))smooth(channel.gain,0,.73);
      for(const [machine,voice] of radiators)stopMachine(machine,voice)
    }
    if(hard.has(name))duck=Math.max(duck,name==='arc'?.69:1);
    if(name==='hurt'||name==='pulse')pressure=name==='hurt'?.93:.64;
    const choices=variants[name]||1;
    let take=Math.floor(rand()*choices);
    if(choices>1&&takes.get(name)===take)take=(take+1+Math.floor(rand()*(choices-1)))%choices;
    takes.set(name,take);
    const id=take?name+'/'+take:name;
    const source=ac.createBufferSource();
    source.buffer=buffer(buffers.has(id)||pcm.has(id)?id:name);
    source.playbackRate.value=pitch*(1+variation*(rand()*2-1));
    const vol=amp(level*clamp(gain,0,2.5));source.connect(vol);
    const nodes=[source,vol];
    let tail=vol,placement;
    if(spatial){
      const low=response('lowpass',14900,.67);
      const point=ac.createPanner(),path=amp(1,point);
      point.panningModel=vocal.has(name)||['strain','knock','vents','drip','spark','gate'].includes(name)?'HRTF':'equalpower';
      point.distanceModel='inverse';
      point.refDistance=vocal.has(name)?2.93:2.29;point.rolloffFactor=vocal.has(name)?.53:.72;point.maxDistance=51;
      vol.connect(low);low.connect(path);
      nodes.push(low,path,point);tail=point;
      if(!owner&&trackHead.has(name)){
        let closest=2;
        for(let [a] of tracks) {
          const d=Math.hypot(a.x-x,a.z-z);
          if(d<closest&&a.hp>0){closest=d;owner=a}
        }
      }
      placement={low,point,path,voice:source,x,y,z,rate:source.playbackRate.value,created:now,followSpawn:trackHead.has(name),actor:trackHead.has(name)?owner:null};
      moveVoice(placement,0,true);follow.add(placement);
      if((vocal.has(name)&&name!=='claw'||hard.has(name)||name==='ricochet'||name==='knock')&&distance<18)
        images(path,x,y,z,distance,.83,nodes,lastZone&1);
    }else if(pan!==0){
      const stereo=ac.createStereoPanner();stereo.pan.value=clamp(pan,-1,1);
      vol.connect(stereo);nodes.push(stereo);tail=stereo;
    }
    tail.connect(gear.has(name)?inner:dry);
    if(gear.has(name)||name==='arc'||name==='hurt'){
      const weight=name==='arc'?.24:name==='hurt'?.27:name==='step'||name==='grate'?.19:.086;
      const body=amp(weight,helmet);vol.connect(body);nodes.push(body)
    }
    // Reverberant energy is less directional than the direct wave. Feeding
    // the mono wavefront into the stereo IR preserves the opposite ear's tail.
    const decay=spatial?1/(1+.101*Math.max(0,distance-1.6)):1;
    const echo=amp(reflection*decay,send);(placement?.path||tail).connect(echo);nodes.push(echo);
    active.add(source);
    source.onended=()=>{
      active.delete(source);if(placement)follow.delete(placement);
      for(const node of nodes)node.disconnect()
    };
    source.start(now+Math.min(.137,distance/343));
  }
  function monitor(actors,now,dt){
    const touched=++phase;
    for(const a of actors){
      if(!(a.hp>0)||a.death>0)continue;
      const range=Math.hypot(a.x-current.x,a.z-current.z);
      if(range>23)continue;
      let record=tracks.get(a);
      if(!record){
        record={cycle:a.s?.gaitPhase??0,breath:now+(a.boss?2.42:.84)+rand()*.77};
        tracks.set(a,record);
        for(const voice of follow){
          if(!voice.actor&&voice.followSpawn&&now-voice.created<.135&&Math.hypot(voice.x-a.x,voice.z-a.z)<1.38){
            voice.actor=a;voice.followSpawn=false;break
          }
        }
      }
      record.touched=touched;
      const speed=Math.abs(a.speed||0);
      const step=a.s?.gaitPhase??((record.cycle+dt*speed*(a.boss?.536:.704))%1);
      if(speed>.28&&Math.floor(step*2)!==Math.floor(record.cycle*2)){
        const side=step<.5?-.18:.18;
        const pitch=a.boss?.68:a.swift?1.21:.97;
        play('claw',a.x+Math.cos(a.yaw||0)*side,.097,a.z-Math.sin(a.yaw||0)*side,(a.boss?1.46:.79)*(.64+speed*.135),0,pitch,a);
      }
      record.cycle=step;
      if(now>=record.breath&&range<13&&!(a.attack>0)){
        play('inhale',a.x,a.boss?1.84:1.46,a.z,a.boss?1.37:.87,0,a.boss?.71:a.swift?1.24:.94,a);
        record.breath=now+.93+rand()*1.52+(range>7?.66:0)
      }
    }
    for(const [a,r] of tracks)if(r.touched!==touched)tracks.delete(a);
  }
  function update(p){
    if(!ac||paused)return;
    const now=ac.currentTime,dt=clamp(p.dt||now-lastFrame,0,.125);
    lastFrame=now;
    const zone=p.zone|0,hall=zone&1;
    const h=clamp(p.health??p.hp??1),strength=clamp(p.tension||0);
    const speed=Math.abs(p.speed||0);
    const yaw=p.yaw||0,pitch=p.pitch||0;
    const sn=Math.sin(yaw),cs=Math.cos(yaw),tilt=Math.sin(pitch),flat=Math.cos(pitch);
    current.x=p.x||0;current.y=p.y??(1.606-.46*(p.dead||0)-.107*(p.evade||0));current.z=p.z||0;
    current.yaw=yaw;front=p.frontOpen||0;rear=p.rearOpen||0;
    const listener=ac.listener;
    listener.positionX.value=current.x;listener.positionY.value=current.y;listener.positionZ.value=current.z;
    listener.forwardX.value=-sn*flat;listener.forwardY.value=tilt;listener.forwardZ.value=-cs*flat;
    listener.upX.value=sn*tilt;listener.upY.value=flat;listener.upZ.value=cs*tilt;
    const stress=clamp(1-h*2.52),moving=speed>=.12&&h>0;
    danger+=(strength-danger)*(1-Math.exp(-dt*(strength>danger?3.24:.56)));
    fatigue+=(clamp((speed-1.64)/2.6)-fatigue)*(1-Math.exp(-dt*.76));
    duck*=Math.exp(-dt*4.56);pressure*=Math.exp(-dt*3.17);
    const ending=now<transition;
    if(!ending&&h>0)monitor(p.actors||[],now,dt);
    if(now-lastTurns>=.024||zone!==lastZone){
      const delta=now-lastTurns;lastTurns=now;
      for(const v of follow)moveVoice(v,delta,false);
    }
    if(now-lastMix>=.053||zone!==lastZone){
      lastZone=zone;lastMix=now;
      // Convolution fields overlap through open pressure locks. The return
      // changes continuously as the listener passes between two spaces.
      const fromFront=clamp((current.z+24*(zone+1))/6);
      const fromRear=clamp((-zone*24-current.z)/6);
      const cross=.5*Math.max((1-fromFront)*front,(1-fromRear)*rear);
      const mix=hall?1-cross:cross;
      smooth(early,.88*(1-mix)+.096*mix,.173);
      smooth(late,1.088*mix,.23);
      smooth(wet.gain,.79+.03*danger,.23);
      smooth(tone.frequency,ending?11600:Math.max(1540,15500*(1-.78*stress)*(1-.84*pressure)),.097);
      smooth(bedMix.gain,1-.42*duck,.068);
      const fade=ending?.121:1;
      industrial(p.t||now,fade*(1-.54*danger));
      const waver=Math.sin(now*.201+zone*.52);
      const targets={
        hull:(.125+.028*hall+.023*waver-.043*danger)*fade,
        draft:(.057-.015*hall-.009*waver-.024*danger)*fade,
        strings:(.051+.032*Math.sin(now*.31)+.096*danger+zone*.0042)*fade,
        choir:(.019*(1+waver)+.177*danger**1.68+stress*.046)*fade
      };
      for(const [id,channel] of Object.entries(channels)){
        smooth(channel.gain,targets[id],ending?.17:.49);
        smooth(channel.source.playbackRate,id==='hull'?.91+.023*zone:id==='draft'?1.06-.14*hall:1,.89);
      }
    }
    if(ending||h<=0)return;
    if(moving){
      stepPhase+=dt*Math.min(3.85,1.22+speed*.57);
      const contact=p.step??(stepPhase>=1);
      stepPhase%=1;
      if(contact){
        left=typeof p.stepSide==='number'?p.stepSide<0:!left;
        const side=left?-.164:.164,pan=left?-.165:.165;
        const footX=current.x+cs*side-sn*.15,footZ=current.z-sn*side-cs*.15;
        const trip=Math.abs(footX);
        const grate=hall?(trip>1.1&&trip<1.46||trip>3.38):trip>1.33;
        const level=.76+.094*speed;
        const wetness=clamp(.47+.38*Math.cos(2.53*footZ+.83*footX)+.21*Math.sin(3.87*footX+footZ));
        play(grate?'grate':'step',undefined,undefined,undefined,level,pan,(hall?1.03:.94)+.019*speed);
        play('cloth',undefined,undefined,undefined,.6+.114*speed,-pan,.92+.048*speed);
        if(!grate&&wetness>.18)play('slick',footX,.05,footZ,level*wetness,0,.89+speed*.037)
      }
    }else{
      stepPhase=.5;left=false;
      const turn=clamp(Math.abs(yaw-lastYaw)/Math.max(dt,.004)*.19);
      if(turn>.47&&now-(last.cloth??-1)>.43)play('cloth',undefined,undefined,undefined,.46*turn,Math.sign(yaw-lastYaw)*.13)
    }
    lastYaw=yaw;
    if(stress>.04&&now>=nextHeart){
      play('heart',undefined,undefined,undefined,stress,-.017,.91+.16*stress);
      nextHeart=now+.86-.34*stress-.053*danger;
    }
    if(now>=nextBreath){
      play('breath',undefined,undefined,undefined,.277+.64*fatigue+.48*stress+.37*danger,-.049,.891+.235*fatigue+.147*danger);
      nextBreath=now+4.33-1.33*fatigue-.57*Math.max(stress,danger)+rand()*.35;
    }
    if(danger>.21&&now>=nextBeat){
      const pattern=[1,0,.41,.59,0,.8,0,.34,1,0,0,.49,0,.68,.39,0];
      const weight=pattern[beat++%pattern.length];
      if(weight)play('score',undefined,undefined,undefined,.91*weight*danger,(rand()-.5)*.24,1);
      nextBeat=now+.344-.137*danger;
    }
    if(now>=nextBow){
      if(now>1.6&&danger>.11)play('bow',undefined,undefined,undefined,.28+.53*danger,(rand()-.5)*.91);
      nextBow=now+4.7+rand()*5.61-danger*3;
    }
    if(now>=nextEvent){
      const options=hall?['strain','knock','steam','shudder','shudder','drain','vents']:['drain','knock','strain','drip','vents','steam','shudder'];
      const name=options[Math.floor(rand()*options.length)];
      const side=(rand()<.5?-1:1)*(hall?5.6:2.43);
      const dz=(rand()*2-1)*(name==='knock'||name==='strain'||name==='shudder'?16:6);
      const y=name==='drain'||name==='drip'?.11:1.79+rand()*(hall?5.6:1.5);
      play(name,side,y,current.z+dz,(.49+rand()*.54)*(1-.58*danger));
      nextEvent=now+2.42+rand()*5.6+danger;
    }
  }
  return {
    start, update, play,
    get ready(){return !worker},
    mute(v) { muted = !!v; volume(); },
    pause(v) {
      paused = !!v; volume();
      if (paused) for (const [machine, voice] of radiators) stopMachine(machine, voice);
    }
  };
}
