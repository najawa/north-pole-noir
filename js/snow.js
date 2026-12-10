// Layered snowfall: far dust, mid flakes and a few out-of-focus foreground "bokeh" flakes,
// with gentle pointer parallax and a "blizzard" burst for dramatic moments.
// Every flake is a pre-rendered sprite blitted with drawImage, so there are no per-frame
// blur filters or gradient builds and the field stays at 60fps.
const LAYERS = [
  { share: 0.55, r: [0.7, 1.5], speed: [0.25, 0.5], alpha: [0.22, 0.45], parallax: 6, soft: false },
  { share: 0.45, r: [1.6, 3.4], speed: [0.6, 1.2], alpha: [0.5, 0.85], parallax: 14, soft: false },
];
const BOKEH = { r: [9, 26], speed: [1.3, 2.1], alpha: [0.07, 0.16], parallax: 34, soft: true };

const rand = ([a, b]) => a + Math.random() * (b - a);

function sprite(rgb, soft) {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  if (soft) {
    grad.addColorStop(0, `rgba(${rgb},1)`);
    grad.addColorStop(0.55, `rgba(${rgb},.7)`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
  } else {
    grad.addColorStop(0, `rgba(${rgb},1)`);
    grad.addColorStop(0.45, `rgba(${rgb},.95)`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

export function startSnow(canvas) {
  const ctx = canvas.getContext('2d');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let dpr = 1;
  let w = 0;
  let h = 0;
  let intensity = 1;
  let target = 1;
  let tint = '255,255,255';
  let sprites = { hard: sprite(tint, false), soft: sprite(tint, true) };
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let field = [];
  let bokeh = [];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.width = innerWidth * dpr;
    h = canvas.height = innerHeight * dpr;
  }

  function make(layer, top = false) {
    const r = rand(layer.r) * dpr;
    return {
      layer,
      x: Math.random() * w,
      y: top ? -r * 2 : Math.random() * h,
      r,
      speed: rand(layer.speed) * dpr,
      phase: Math.random() * Math.PI * 2,
      sway: 0.3 + Math.random() * 0.9,
      alpha: rand(layer.alpha),
    };
  }

  function pickLayer() {
    return Math.random() < LAYERS[0].share ? LAYERS[0] : LAYERS[1];
  }

  const baseCount = () => Math.min(260, Math.floor(innerWidth / 5));
  const bokehCount = () => Math.max(4, Math.min(10, Math.floor(innerWidth / 150)));

  function sync() {
    const want = Math.floor(baseCount() * Math.min(intensity, 4));
    while (field.length < want) field.push(make(pickLayer(), true));
    if (field.length > want + 20) field = field.slice(0, want);
    const wantBokeh = Math.floor(bokehCount() * Math.min(1 + (intensity - 1) * 0.25, 2));
    while (bokeh.length < wantBokeh) bokeh.push(make(BOKEH, true));
    if (bokeh.length > wantBokeh + 2) bokeh = bokeh.slice(0, wantBokeh);
  }

  function draw(list, img, t, wind, move) {
    for (const f of list) {
      if (move) {
        f.y += f.speed * (0.6 + intensity * 0.5);
        f.x += Math.sin(t / 1400 + f.phase) * f.sway * dpr * 0.5 + wind * (f.r / (3 * dpr) + 0.4);
        if (f.y > h + f.r * 2) Object.assign(f, make(f.layer, true));
        else if (f.x > w + f.r * 2) f.x = -f.r * 2;
        else if (f.x < -f.r * 2) f.x = w + f.r * 2;
      }
      const px = pointer.x * f.layer.parallax * dpr;
      const py = pointer.y * f.layer.parallax * 0.5 * dpr;
      const d = f.r * 2;
      ctx.globalAlpha = f.alpha;
      ctx.drawImage(img, f.x + px - f.r, f.y + py - f.r, d, d);
    }
  }

  function frame(t, move = true) {
    intensity += (target - intensity) * 0.05;
    pointer.x += (pointer.tx - pointer.x) * 0.04;
    pointer.y += (pointer.ty - pointer.y) * 0.04;
    if (move) sync();
    ctx.clearRect(0, 0, w, h);
    const wind = (intensity - 1) * 1.6 * dpr;
    draw(field, sprites.hard, t, wind, move);
    draw(bokeh, sprites.soft, t, wind, move);
    ctx.globalAlpha = 1;
  }

  function tick(t) {
    frame(t);
    requestAnimationFrame(tick);
  }

  resize();
  field = Array.from({ length: reduceMotion ? 50 : baseCount() }, () => make(pickLayer()));
  bokeh = Array.from({ length: reduceMotion ? 3 : bokehCount() }, () => make(BOKEH));

  if (reduceMotion) {
    // One still frame: the scene keeps its snow without anything moving.
    const still = () => { resize(); frame(0, false); };
    addEventListener('resize', still);
    still();
  } else {
    addEventListener('resize', resize);
    addEventListener('pointermove', (e) => {
      pointer.tx = e.clientX / innerWidth - 0.5;
      pointer.ty = e.clientY / innerHeight - 0.5;
    }, { passive: true });
    requestAnimationFrame(tick);
  }

  return {
    blizzard(ms = 1600, level = 5) {
      target = level;
      setTimeout(() => { target = 1; }, ms);
    },
    setTint(rgb) {
      tint = rgb;
      sprites = { hard: sprite(tint, false), soft: sprite(tint, true) };
      if (reduceMotion) frame(0, false);
    },
  };
}
