// Dramatic transitions: title slams, iris wipes, flashes, shakes, typewriter text, stingers.
const layer = () => document.getElementById('fx');
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Remember where the player last clicked so the iris closes in on (and opens from) that spot.
let lastPoint = { x: 50, y: 50, at: 0 };
addEventListener('pointerdown', (e) => {
  lastPoint = { x: (e.clientX / innerWidth) * 100, y: (e.clientY / innerHeight) * 100, at: performance.now() };
}, { passive: true, capture: true });

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function shake(strength = 'hard') {
  if (reduceMotion()) return;
  document.body.classList.remove('shake', 'shake-soft');
  void document.body.offsetWidth; // restart animation
  document.body.classList.add(strength === 'soft' ? 'shake-soft' : 'shake');
  setTimeout(() => document.body.classList.remove('shake', 'shake-soft'), 650);
}

export function flash(color = '#fff') {
  const f = document.createElement('div');
  f.className = 'flash';
  f.setAttribute('aria-hidden', 'true');
  f.style.background = color;
  layer().append(f);
  setTimeout(() => f.remove(), 700);
}

export async function slam(title, sub = '', { hold = 1300, tone = 'gold' } = {}) {
  const o = document.createElement('div');
  o.className = `slam slam-${tone}`;
  const h = document.createElement('h1');
  // Screen readers get the whole title once; the animated letters are decoration.
  const label = document.createElement('span');
  label.className = 'sr-only';
  label.textContent = title;
  h.append(label);
  // Letters drop in one after another. Each word is an unbreakable group so lines only wrap at spaces.
  let i = 0;
  title.split(' ').forEach((word, w) => {
    if (w) h.append(' ');
    const group = document.createElement('span');
    group.className = 'slam-word';
    group.setAttribute('aria-hidden', 'true');
    for (const ch of word) {
      const span = document.createElement('span');
      span.className = 'slam-ch';
      span.style.setProperty('--d', `${i++ * 38}ms`);
      span.textContent = ch;
      group.append(span);
    }
    h.append(group);
  });
  const p = document.createElement('p');
  p.textContent = sub;
  o.append(h, p);
  layer().append(o);
  await wait(180);
  shake();
  await wait(hold);
  o.classList.add('out');
  await wait(450);
  o.remove();
}

export async function iris(swap) {
  const o = document.createElement('div');
  o.className = 'iris';
  o.setAttribute('aria-hidden', 'true');
  const recent = performance.now() - lastPoint.at < 2000;
  o.style.setProperty('--ix', `${recent ? lastPoint.x : 50}%`);
  o.style.setProperty('--iy', `${recent ? lastPoint.y : 50}%`);
  layer().append(o);
  await wait(20);
  o.classList.add('closed');
  await wait(560);
  try {
    await swap();
  } catch (err) {
    // Never leave the screen frozen black: log, then reopen the iris below.
    console.warn('iris swap failed', err);
  } finally {
    o.classList.remove('closed');
    await wait(560);
    o.remove();
  }
}

export function typewriter(node, text, speed = 16) {
  return new Promise((resolve) => {
    let i = 0;
    let done = false;
    node.textContent = '';
    node.classList.add('typing');
    const finish = () => {
      if (done) return;
      done = true;
      node.textContent = text;
      node.classList.remove('typing');
      node.removeEventListener('click', finish);
      resolve();
    };
    node.addEventListener('click', finish);
    const step = () => {
      if (done) return;
      i += text[i] === ' ' ? 2 : 1;
      node.textContent = text.slice(0, i);
      if (i >= text.length) finish();
      else setTimeout(step, speed);
    };
    step();
  });
}

let audio;
export function stinger(kind = 'dun') {
  try {
    audio = audio || new AudioContext();
    const notes = kind === 'win' ? [523, 659, 784, 1047] : kind === 'lose' ? [330, 311, 294, 262] : [196, 185, 147];
    const gap = kind === 'dun' ? 0.32 : 0.16;
    notes.forEach((freq, i) => {
      const t = audio.currentTime + i * gap;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = kind === 'win' ? 'triangle' : 'sawtooth';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (i === notes.length - 1 ? 1.1 : gap));
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + 1.2);
    });
  } catch {
    /* audio unavailable: silent drama */
  }
}
