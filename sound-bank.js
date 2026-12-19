/* Original stereo sound palette. Render once in a worker after the listener opts in.
   The same generator also makes the downloadable WAV previews in Node. */
(function () {
  'use strict';
  const rate = 24000, tau = 2 * Math.PI, sin = Math.sin;
  const frames = seconds => Math.round(seconds * rate);
  const clamp = x => Math.max(0, Math.min(1, x));
  const lengths = { stream: 11.8, day: 23.7, night: 17.2, cabin: 12, step: .24, leaves: .98,
    glow: 6.4, wings: 9.9, warp: 6.6, prize: 3.6, plate: .62, toss: .4, splat: .56 };
  const beds = ['stream', 'day', 'night', 'cabin'];

  function render(name) {
    if (!Object.hasOwn(lengths, name)) throw new Error('Unknown sound');
    const duration = lengths[name], splice = beds.includes(name) ? frames(.65) : 0;
    const size = frames(duration), length = size + splice;
    const left = new Float32Array(length), right = new Float32Array(length);
    let seed = 81273 + Object.keys(lengths).indexOf(name);
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const range = (a,b) => a + (b-a)*random();

    // Each voice occupies its own position between the two channels.
    function voice(start, seconds, pan, level, wave) {
      const l = level * Math.sqrt((1-pan)/2), r = level * Math.sqrt((1+pan)/2);
      const offset = frames(start), n = Math.min(length-offset, frames(seconds));
      for (let j=0; j<n; j++) {
        const x = wave(j/rate, j/n);
        left[offset+j] += x*l;
        right[offset+j] += x*r;
      }
    }
    // Cascaded one-pole filters separate the low air, leaf hiss and close splashes.
    function noise(low, high) {
      const a = 1-Math.exp(-tau*low/rate), b = 1-Math.exp(-tau*high/rate);
      let base=0, top=0, smooth=0;
      return () => {
        top += b*(random()*2-1-top);
        smooth += b*(top-smooth);
        base += a*(smooth-base);
        return smooth-base;
      };
    }
    function rustle(at, seconds, pan, level, low, high) {
      const hiss = noise(low,high);
      voice(at, seconds, pan, level, (t,u) => hiss()*sin(Math.PI*u)**2);
    }
    function air(strength) {
      for (const side of [-.8,.8]) {
        const wind = noise(75,510), treetops = noise(700,3550), offset=range(0,5);
        voice(0,length/rate,side,strength,(t) => {
          const gust = .54 + .21*sin(t*.84+offset) + .16*sin(t*1.56+1) + .08*sin(t*3.19);
          return wind()*(.45+gust) + treetops()*.13*gust*gust;
        });
      }
      for(let i=0;i<22;i++){
        const at = range(0,duration-1.6), pan = range(-.96,.96);
        for(let j=0;j<21;j++) rustle(at+random()*1.3,range(.04,.23),pan,strength*.025,1100,5700);
      }
    }
    function stream() {
      for (const pan of [-.94,-.45,.57]) {
        const rush = noise(150,1350), splash = noise(1300,5400), shift = range(0,6);
        voice(0,length/rate,pan,pan>0 ? .11 : .16,(t) =>
          (.9+.06*sin(t*2.1+shift)+.04*sin(t*5.5))*rush() + splash()*(.155+.032*sin(t*3.4+shift)));
      }
      // Short resonances rise in pitch as small air bubbles break at the surface.
      for(let i=0;i<3000;i++){
        const at=range(0,duration+.6), pitch=250+random()**1.8*1560;
        const decay=range(.007,.021), pan=range(-1,.38);
        const amplitude=(.012+.066*random()**4)*(.78+.34*sin(at*3)+.25*sin(at*7.8));
        voice(at,decay*6,pan,amplitude,(t,u) =>
          sin(tau*pitch*t*(1+.18*u))*Math.exp(-t/decay)*clamp(t*1500));
      }
    }
    function song(at,pan,pitch) {
      // Small song phrases and quiet reflections, with continuous pitch bends.
      for(const [delay,len,base,bend] of [[0,.18,1,.32],[.23,.11,1.15,-.24],[.39,.22,.9,.18],[.72,.12,1.1,-.29]]){
        for (const echo of [false,true]) {
          let phase=0;
          voice(at+delay+(echo ? .112 : 0),len,echo?-pan:pan,echo ? .005 : .024,(t,u)=>{
            phase+=tau*pitch*(base+bend*u+.04*sin(u*6.2)+.017*sin(t*152))/rate;
            return (sin(phase)+.12*sin(2*phase))*sin(Math.PI*u)**1.4;
          });
        }
      }
    }
    function crickets() {
      for(const [pitch,pan,level,spacing] of [[3650,-.66,.018,.86],[4110,.58,.013,.53],[2940,.84,.011,1.22]]){
        for(let at=random();at<duration;at+=spacing*range(.85,1.28)){
          const n=Math.floor(range(3,6)), gain=range(.45,1), speed=range(.048,.062);
          for(let k=0;k<n;k++){
            const f=pitch*range(.994,1.006);
            voice(at+k*speed,.037,pan,level*gain,(t,u)=>sin(tau*f*t*(1-.009*u))*sin(Math.PI*u)**2);
          }
        }
      }
    }
    function bell(at, f, level, pan, decay) {
      for (const [delay,gain] of [[0,1],[.094,.19],[.228,.1],[.365,.05]]) {
        voice(at+delay,decay*5,delay?-pan:pan,level*gain,(t,u)=>{
          const p=tau*f*t;
          const harmonics=.23*sin(2.002*p)*Math.exp(-4*t)+.13*sin(3.01*p)*Math.exp(-9*t);
          return (sin(p)+harmonics)*Math.exp(-t/decay)*clamp(t/.009)*clamp(15*(1-u));
        });
      }
    }

    switch (name) {
      case 'stream': stream(); break;
      case 'day':
        air(.44);
        song(2.5,.58,1810); song(4.32,-.4,2220); song(16.4,.23,1650);
        break;
      case 'night': air(.25); crickets(); break;
      case 'cabin': {
        const engine=noise(45,250);
        voice(0,length/rate,0,.46,t=>engine()+.047*sin(tau*73*t)+.032*sin(tau*110*t+.4*sin(t*1.2)));
        for(const pan of [-.8,.8]) rustle(2+pan,8,pan,.06,110,830);
        break;
      }
      case 'step':
        rustle(0,.069,0,1.45,72,320);
        rustle(.012,.082,0,.22,420,3200);
        rustle(.049,.1,0,.077,1700,5700);
        break;
      case 'leaves':
        for(let i=0;i<105;i++){
          const t=random()**1.7*.81;
          rustle(t,range(.013,.107),range(-.86,.86),.088*(1-t)*(.84+.3*sin(t*37)),630,5900);
        }
        rustle(0,.5,0,.47,105,680);
        break;
      case 'glow':
        [587.33,880,1174.66,1318.51,1760,1174.66,1567.98].forEach((f,i)=>
          bell([0,.56,1.26,2.1,3.53,4.11,4.71][i],f,.044,range(-.77,.77),.53));
        break;
      case 'wings':
        for (const [at,span,dir,level] of [[0,3.7,1,.44],[2.3,3.8,-1,.6],[5.85,3.8,1,.9],[7.15,2.6,-1,.72]]) {
          for(let flock=0;flock<5;flock++) {
            const period=range(.115,.195);
            for(let t=random()*.35;t<span;t+=period*range(.89,1.1)){
              const pan=dir*(t/span*1.7-.85), strength=level*range(.55,1)*sin(Math.PI*t/span)**2;
              rustle(at+t,.111,pan,strength*.55,115,760);
              rustle(at+t+.031,.082,pan,strength*.19,550,3300);
            }
          }
        }
        break;
      case 'warp':
        for(const pan of [-.7,.7]){
          rustle(.1,6.45,pan,.77,60,720);
          rustle(3.1,3.5,pan,.15,520,4800);
          voice(0,6.55,pan,.053,(t,u)=>sin(tau*(73*t+2.3*t*t*t+pan*t*.2))*sin(Math.PI*u)**2);
        }
        break;
      case 'plate':
        rustle(0,.058,0,.87,120,660);
        bell(.012,1210,.11,-.13,.072);
        bell(.03,1880,.059,.14,.055);
        break;
      case 'toss':
        rustle(0,.34,0,.53,120,950);
        voice(.01,.31,0,.058,(t,u)=>sin(tau*(225*t+480*t*t))*sin(Math.PI*u)**2);
        break;
      case 'splat':
        rustle(0,.1,0,1.35,90,980);
        rustle(.017,.24,0,.24,640,4700);
        for (let i=0;i<17;i++) {
          const f=range(140,570);
          voice(.008+.29*random()**2,.115,range(-.7,.7),.077,(t,u)=>
            sin(tau*f*t*(1+.55*u))*sin(Math.PI*u)*(1-u));
        }
        break;
      case 'prize':
        // D major add9, with the high note landing as the first card opens.
        [[0,293.66,.17],[.16,440,.145],[.34,587.33,.145],[.55,739.99,.12],
          [.76,880,.105],[1.04,1174.66,.108],[1.04,293.66,.13],[1.04,659.26,.072],[1.04,440,.104]]
          .forEach(([at,f,g],i)=>bell(at,f,g,i%2?.3:-.3,.65));
        break;
    }
    // Overlap the extended tail with the head, keeping equal power at loop seams.
    for(const channel of [left,right]) {
      for(let i=0;i<splice;i++) {
        const angle=i/splice*Math.PI/2;
        channel[i]=channel[i]*sin(angle)+channel[size+i]*Math.cos(angle);
      }
      if(!splice) for(let i=0;i<240;i++) channel[size-1-i]*=i/240;
    }
    return [left.slice(0,size),right.slice(0,size)];
  }

  if (typeof module==='object' && module.exports) module.exports={ rate, lengths, beds, render };
  else if (typeof document==='undefined') {
    self.onmessage = ({data:names}) => {
      for (const name of names) {
        const channels = render(name);
        self.postMessage({name,rate,channels}, channels.map(channel=>channel.buffer));
      }
    };
  } else window.WishSoundBank = { rate, lengths, beds, render };
})();
