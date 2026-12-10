// Snowflake particle field with a "blizzard" burst for dramatic moments.
export function startSnow(canvas) {
  const ctx = canvas.getContext('2d');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let dpr = 1;
  let w = 0;
  let h = 0;
  let flakes = [];
  let intensity = 1;
  let target = 1;
  let tint = '255,255,255';

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.width = innerWidth * dpr;
    h = canvas.height = innerHeight * dpr;
  }

  function makeFlake(top = false) {
    const depth = Math.random();
    return {
      x: Math.random() * w,
      y: top ? -10 : Math.random() * h,
      r: (0.6 + depth * 2.6) * dpr,
      speed: (0.3 + depth * 1.1) * dpr,
      phase: Math.random() * Math.PI * 2,
      sway: 0.3 + Math.random() * 0.9,
      alpha: 0.35 + depth * 0.6,
    };
  }

  function baseCount() {
    return Math.min(260, Math.floor(innerWidth / 5));
  }

  function tick(t) {
    intensity += (target - intensity) * 0.05;
    const want = Math.floor(baseCount() * Math.min(intensity, 4));
    while (flakes.length < want) flakes.push(makeFlake(true));
    if (flakes.length > want + 20) flakes = flakes.slice(0, want);

    ctx.clearRect(0, 0, w, h);
    const wind = (intensity - 1) * 1.6 * dpr;
    for (const f of flakes) {
      f.y += f.speed * (0.6 + intensity * 0.5);
      f.x += Math.sin(t / 1400 + f.phase) * f.sway * dpr * 0.5 + wind;
      if (f.y > h + 10 || f.x > w + 20 || f.x < -20) Object.assign(f, makeFlake(true));
      ctx.beginPath();
      ctx.fillStyle = `rgba(${tint},${f.alpha})`;
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(tick);
  }

  resize();
  addEventListener('resize', resize);
  flakes = Array.from({ length: reduceMotion ? 40 : baseCount() }, () => makeFlake());
  if (!reduceMotion) requestAnimationFrame(tick);

  return {
    blizzard(ms = 1600, level = 5) {
      target = level;
      setTimeout(() => { target = 1; }, ms);
    },
    setTint(rgb) {
      tint = rgb;
    },
  };
}
