/* Procedural spacecraft viewport. No network, image assets, or activity data. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CosmicSpace = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  function create(canvas, options = {}) {
    const env = options.environment || root, ctx = canvas?.getContext('2d');
    const inert = { available: false, start() {}, pause() {}, destroy() {}, paint() {}, setSpeed() {}, getStats: () => ({ running: false }) };
    if (!ctx) return inert;
    const random = options.random || Math.random;
    const rand = (a, b) => a + random() * (b - a);
    const media = env.matchMedia?.('(prefers-reduced-motion: reduce)');
    let reduced = !!media?.matches, running = false, disposed = false, frameId = 0, lastTime = null, requested = options.autoStart !== false;
    let width = 1, height = 1, focal = 1, time = 0, distance = 0, speed = 1;
    let aimX = 0, aimY = 0, lookX = 0, lookY = 0, sky;
    const far = 3600, stars = [], rocks = [], planets = [], sprites = [];
    const palette = ['#dcecff', '#a5ccff', '#d5c6ff', '#ffe6c4', '#82d5e9'];

    function surface(w, h) {
      const image = env.document.createElement('canvas'); image.width = w; image.height = h;
      return { image, brush: image.getContext('2d') };
    }
    function planetSprite(type) {
      const { image, brush: b } = surface(300, 300);
      if (!b) return image;
      const center = 150, radius = 128;
      const colors = type === 0 ? ['#f2dcbb', '#b38b68', '#473b49'] : type === 1 ? ['#94dce8', '#237f9c', '#162f52'] : type === 2 ? ['#dce4ec', '#7d8798', '#343e50'] : type === 3 ? ['#ffb469', '#a34334', '#351e38'] : ['#d4dfff', '#768dc9', '#303f73'];
      const atmosphere = b.createRadialGradient(center, center, radius * .94, center, center, radius * 1.13);
      atmosphere.addColorStop(0, colors[0] + '50'); atmosphere.addColorStop(1, colors[0] + '00');
      b.fillStyle = atmosphere; b.fillRect(0, 0, 300, 300);
      b.save(); b.beginPath(); b.arc(center, center, radius, 0, TAU); b.clip();
      const sphere = b.createRadialGradient(100, 89, 3, 178, 175, 190);
      sphere.addColorStop(0, colors[0]); sphere.addColorStop(.55, colors[1]); sphere.addColorStop(1, colors[2]);
      b.fillStyle = sphere; b.fillRect(0, 0, 300, 300);
      if (type === 0 || type === 4) {
        b.save(); b.translate(center, center); b.rotate(-.18);
        for (let i = -120; i < 130; i += 9) {
          b.beginPath(); b.moveTo(-150, i); b.bezierCurveTo(-40, i + 9, 65, i - 4, 150, i + 6);
          b.strokeStyle = i % 3 ? '#fff0cf25' : '#34233732'; b.lineWidth = rand(3, 9); b.stroke();
        }
        b.restore();
      } else if (type === 1) {
        for (let i = 0; i < 17; i++) {
          const x = rand(45, 240), y = rand(45, 250), r = rand(9, 32);
          b.beginPath();
          for (let j = 0; j < 10; j++) { const a = j / 10 * TAU, length = r * rand(.5, 1.3); if (!j) b.moveTo(x + Math.cos(a) * length, y + Math.sin(a) * length); else b.lineTo(x + Math.cos(a) * length, y + Math.sin(a) * length); }
          b.closePath(); b.fillStyle = i % 2 ? '#8eb6a277' : '#d4ead075'; b.fill();
        }
        for (let i = 0; i < 13; i++) { b.beginPath(); b.ellipse(rand(40, 260), rand(40, 260), rand(15, 65), rand(2, 5), -.2, 0, TAU); b.strokeStyle = '#efffff55'; b.lineWidth = rand(1, 3); b.stroke(); }
      } else {
        for (let i = 0; i < 65; i++) {
          const x = rand(25, 275), y = rand(25, 275), r = rand(2, 14);
          b.beginPath(); b.arc(x, y, r, 0, TAU); b.fillStyle = type === 3 ? '#501d2f66' : '#24324835'; b.fill();
          b.beginPath(); b.arc(x - 1, y - 1, r, Math.PI, TAU); b.strokeStyle = colors[0] + '50'; b.lineWidth = 1; b.stroke();
        }
        if (type === 3) {
          for (let i = 0; i < 9; i++) { let x = rand(60, 230), y = rand(40, 240); b.beginPath(); b.moveTo(x, y); for (let j = 0; j < 5; j++) { x += rand(-20, 20); y += rand(-14, 20); b.lineTo(x, y); } b.strokeStyle = '#ffc06a88'; b.lineWidth = 1.5; b.stroke(); }
        }
      }
      const shadow = b.createLinearGradient(30, 20, 280, 230);
      shadow.addColorStop(0, '#00000000'); shadow.addColorStop(.4, '#00000008'); shadow.addColorStop(1, '#03091fdc');
      b.fillStyle = shadow; b.fillRect(0, 0, 300, 300); b.restore();
      return image;
    }
    for (let i = 0; i < 5; i++) sprites.push(planetSprite(i));
    function makeSky() {
      const { image, brush: b } = surface(Math.min(width, 1600), Math.min(height, 1000));
      if (!b) return image;
      const w = image.width, h = image.height;
      const base = b.createLinearGradient(0, 0, w, h); base.addColorStop(0, '#061126'); base.addColorStop(.45, '#0b1633'); base.addColorStop(1, '#090f25');
      b.fillStyle = base; b.fillRect(0, 0, w, h);
      for (let i = 0; i < 28; i++) {
        const x = w * (.1 + i / 35) + rand(-w * .14, w * .14), y = h * (.78 - i / 48) + rand(-h * .12, h * .12), r = rand(w * .1, w * .3);
        const glow = b.createRadialGradient(x, y, 0, x, y, r);
        const c = i % 3 ? '89,69,155' : '32,126,151';
        glow.addColorStop(0, `rgba(${c},.075)`); glow.addColorStop(1, `rgba(${c},0)`);
        b.fillStyle = glow; b.fillRect(x - r, y - r, r * 2, r * 2);
      }
      return image;
    }
    function resetStar(star, initial = false) {
      star.x = rand(-width * 1.8, width * 1.8); star.y = rand(-height * 1.8, height * 1.8);
      star.z = initial ? rand(70, far) : far; star.size = rand(.6, 2.2); star.color = palette[Math.floor(random() * palette.length)];
    }
    function resetRock(rock, initial = false) {
      rock.x = rand(-width * 1.4, width * 1.4); rock.y = rand(-height, height);
      rock.z = initial ? rand(500, far) : far; rock.radius = rand(4, 25); rock.angle = rand(0, TAU); rock.spin = rand(-.2, .2);
      rock.vertices = Array.from({ length: 7 }, () => rand(.65, 1.2));
    }
    function placePlanet(type, sx, sy, z, radius) {
      return { type, x: (sx - .5) * width * z / focal, y: (sy - .4) * height * z / focal, z, radius: radius * z / focal, rotation: rand(-.2, .2) };
    }
    function resetPlanet(p) {
      const sx = random() > .5 ? rand(.74, .98) : rand(.03, .25), sy = rand(.1, .9), z = far;
      const next = placePlanet(p.type, sx, sy, z, Math.min(width, height) * (p.type === 0 ? .07 : .045)); Object.assign(p, next);
    }
    function resize() {
      width = Math.max(1, env.innerWidth || canvas.clientWidth || 1280); height = Math.max(1, env.innerHeight || canvas.clientHeight || 720); focal = Math.min(width, height) * .85;
      const dpr = Math.min(env.devicePixelRatio || 1, width < 700 ? 1.5 : 2);
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars.length = 0; for (let i = 0; i < Math.min(1000, Math.max(350, width * .65)); i++) { const s = {}; resetStar(s, true); stars.push(s); }
      rocks.length = 0; for (let i = 0; i < (width < 700 ? 18 : 34); i++) { const r = {}; resetRock(r, true); rocks.push(r); }
      planets.length = 0;
      const unit = Math.min(width, height);
      planets.push(placePlanet(0, .81, .25, 1800, unit * .11), placePlanet(1, .18, .38, 1550, unit * .12), placePlanet(2, .24, .18, 2300, unit * .027), placePlanet(3, .75, .83, 2300, unit * .052), placePlanet(4, .54, .12, 2900, unit * .027));
      sky = makeSky();
      if (!running && options.autoStart !== false) paint(0);
    }
    function ring(x, y, radius, rotation, front) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rotation - .32);
      for (let i = 0; i < 6; i++) { const r = radius * (1.5 + i * .065); ctx.beginPath(); ctx.ellipse(0, 0, r, r * .29, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); ctx.strokeStyle = ['#e5cfaa65', '#9f9bba45', '#fff2ce70'][i % 3]; ctx.lineWidth = Math.max(1, radius * .025); ctx.stroke(); }
      ctx.restore();
    }
    function cockpit() {
      ctx.save();
      const metal = ctx.createLinearGradient(0, height * .88, 0, height); metal.addColorStop(0, '#1d354b'); metal.addColorStop(.15, '#0b1829'); metal.addColorStop(1, '#030915');
      ctx.beginPath(); ctx.moveTo(0, height); ctx.lineTo(0, height * .85); ctx.bezierCurveTo(width * .14, height * .91, width * .19, height * .98, width * .35, height * .97); ctx.lineTo(width * .65, height * .97); ctx.bezierCurveTo(width * .81, height * .98, width * .86, height * .91, width, height * .85); ctx.lineTo(width, height); ctx.closePath(); ctx.fillStyle = metal; ctx.fill();
      ctx.strokeStyle = '#65cfea35'; ctx.lineWidth = 1; ctx.stroke();
      for (const flip of [false, true]) {
        ctx.save(); if (flip) { ctx.translate(width, 0); ctx.scale(-1, 1); }
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(width * .035, 0); ctx.lineTo(width * .11, height * .13); ctx.lineTo(width * .09, height * .15); ctx.lineTo(0, height * .055); ctx.closePath(); ctx.fillStyle = '#081222e8'; ctx.fill();
        ctx.beginPath(); ctx.moveTo(0, height * .055); ctx.lineTo(width * .09, height * .15); ctx.strokeStyle = '#82d4ec35'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, height * .22); ctx.lineTo(width * .022, height * .28); ctx.lineTo(width * .022, height * .76); ctx.lineTo(0, height * .85); ctx.fillStyle = '#071222b0'; ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#6de3f55c'; ctx.fillRect(width * .42, height - 3, width * .16, 1);
      ctx.restore();
    }
    function paint(delta = 0, settings = {}) {
      if (disposed) return;
      const dt = reduced ? 0 : Math.min(.05, Math.max(0, delta));
      const warp = Math.min(1, Math.max(0, settings.warp || 0));
      const velocity = 95 * Math.max(0, settings.speed ?? speed) * (1 + warp * 20);
      time += dt; distance += dt * velocity;
      lookX += (aimX - lookX) * Math.min(1, dt * 2); lookY += (aimY - lookY) * Math.min(1, dt * 2);
      const cx = width * .5 + lookX + Math.sin(time * .09) * 5, cy = height * .4 + lookY + Math.sin(time * .12) * 4;
      ctx.globalAlpha = 1; ctx.drawImage(sky, 0, 0, width, height);
      stars.forEach(s => {
        s.z -= dt * velocity; if (s.z < 20) resetStar(s);
        const scale = focal / s.z, x = cx + s.x * scale, y = cy + s.y * scale;
        if (x < -60 || x > width + 60 || y < -60 || y > height + 60) { if (s.z < far * .8) resetStar(s); return; }
        const near = 1 - s.z / far, r = Math.max(.35, s.size * (.4 + near * .8));
        ctx.globalAlpha = Math.max(.12, Math.min(1, near * 1.3)) * (.78 + .22 * Math.sin(time + s.x));
        ctx.fillStyle = s.color;
        if (warp > .04) { const trail = 1 + warp * near * .45; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(cx + (x - cx) * trail, cy + (y - cy) * trail); ctx.strokeStyle = s.color; ctx.lineWidth = r; ctx.stroke(); }
        else { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
        if (r > 1.7 && near > .5 && warp < .3) { ctx.globalAlpha *= .3; ctx.fillRect(x - r * 3, y - .4, r * 6, .8); ctx.fillRect(x - .4, y - r * 3, .8, r * 6); }
      });
      ctx.globalAlpha = 1;
      planets.sort((a, b) => b.z - a.z).forEach(p => {
        p.z -= dt * velocity * .2;
        const scale = focal / Math.max(1, p.z), x = cx + p.x * scale, y = cy + p.y * scale, r = p.radius * scale;
        if (p.z < 200 || x < -r * 2.2 || x > width + r * 2.2 || y < -r * 2 || y > height + r * 2) { resetPlanet(p); return; }
        ctx.globalAlpha = Math.min(1, (far - p.z) / 350) * (1 - warp * .8);
        if (p.type === 0) ring(x, y, r, p.rotation, false);
        ctx.drawImage(sprites[p.type], x - r * 1.17, y - r * 1.17, r * 2.34, r * 2.34);
        if (p.type === 0) ring(x, y, r, p.rotation, true);
      });
      rocks.forEach(r => {
        r.z -= dt * velocity * 1.25; r.angle += dt * r.spin;
        const scale = focal / Math.max(1, r.z), x = cx + r.x * scale, y = cy + r.y * scale, size = r.radius * scale;
        if (r.z < 90 || x < -size * 3 || x > width + size * 3 || y < -size * 3 || y > height + size * 3) { resetRock(r); return; }
        ctx.globalAlpha = Math.min(.85, (far - r.z) / 900) * (1 - warp * .6);
        ctx.save(); ctx.translate(x, y); ctx.rotate(r.angle); ctx.beginPath();
        r.vertices.forEach((v, i) => { const a = i / r.vertices.length * TAU; if (!i) ctx.moveTo(Math.cos(a) * size * v, Math.sin(a) * size * v); else ctx.lineTo(Math.cos(a) * size * v, Math.sin(a) * size * v); });
        ctx.closePath(); const shade = ctx.createLinearGradient(-size, -size, size, size); shade.addColorStop(0, '#8793a7'); shade.addColorStop(.4, '#455065'); shade.addColorStop(1, '#172136'); ctx.fillStyle = shade; ctx.fill();
        ctx.strokeStyle = '#a1bed747'; ctx.lineWidth = .6; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-size * .4, -size * .4); ctx.lineTo(size * .35, -size * .15); ctx.lineTo(size * .15, size * .4); ctx.closePath(); ctx.fillStyle = '#1523344d'; ctx.fill(); ctx.restore();
      });
      ctx.globalAlpha = 1;
      const cometPhase = (time + 4) % 16;
      if (cometPhase < 3.2 && warp < .3) {
        const x = width * (.05 + cometPhase * .3), y = height * (.08 + cometPhase * .13), length = Math.min(200, width * .18);
        const tail = ctx.createLinearGradient(x - length, y - length * .45, x, y); tail.addColorStop(0, '#8cdbff00'); tail.addColorStop(1, '#a6eaffb0');
        ctx.beginPath(); ctx.moveTo(x - length, y - length * .45); ctx.lineTo(x, y); ctx.strokeStyle = tail; ctx.lineWidth = 1.8; ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, 2, 0, TAU); ctx.fillStyle = '#d2f5ff'; ctx.fill();
      }
      if (warp > .1) { const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(width, height) * .45); glow.addColorStop(0, `rgba(100,185,255,${warp * .18})`); glow.addColorStop(1, 'rgba(100,185,255,0)'); ctx.fillStyle = glow; ctx.fillRect(0, 0, width, height); }
      if (options.cockpit !== false) cockpit();
    }
    function tick(now) {
      if (!running || disposed) return;
      if (lastTime === null) lastTime = now;
      const dt = (now - lastTime) / 1000;
      if (dt >= 1 / 30) { paint(dt); lastTime = now; }
      frameId = env.requestAnimationFrame(tick);
    }
    function halt() { running = false; lastTime = null; env.cancelAnimationFrame(frameId); }
    function pause() { requested = false; halt(); }
    function start() {
      requested = true;
      if (disposed || running || reduced || env.document.hidden) { if (!disposed && !running) paint(0); return; }
      running = true; lastTime = null; frameId = env.requestAnimationFrame(tick);
    }
    function pointer(event) { if (!reduced) { aimX = (event.clientX / width - .5) * 18; aimY = (event.clientY / height - .5) * 12; } }
    function motion(event) { reduced = event.matches; if (reduced) { halt(); paint(0); } else if (requested) start(); }
    env.addEventListener('resize', resize); env.addEventListener('pointermove', pointer, { passive: true }); media?.addEventListener?.('change', motion);
    resize(); if (options.autoStart !== false) start();
    return {
      available: true, start, pause, paint,
      setSpeed(value) { speed = Math.min(3, Math.max(.1, Number(value) || 1)); },
      getStats: () => ({ running, reduced, stars: stars.length, asteroids: rocks.length, planets: planets.length, distance }),
      destroy() { if (disposed) return; pause(); disposed = true; env.removeEventListener('resize', resize); env.removeEventListener('pointermove', pointer); media?.removeEventListener?.('change', motion); ctx.clearRect(0, 0, width, height); }
    };
  }
  return { create };
});
