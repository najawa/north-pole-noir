// Sound module check in Chromium: unlock, every effect, ambient on/off, mute persistence,
// typewriter rate limiting, node cleanup, output peak level, and no-Web-Audio safety.
// Usage: PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/sound.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const PORT = Number(process.env.SOUND_PORT) || 8778;
const BASE = `http://localhost:${PORT}`;
const EFFECTS = ['slam', 'iris', 'type', 'sweat', 'accuse', 'win', 'lose', 'click'];

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
};

// Wrap AudioContext so everything sent to `destination` also feeds an analyser we can read.
const TAP = () => {
  const Base = window.AudioContext;
  if (!Base) return;
  window.__peak = 0;
  window.AudioContext = class Tapped extends Base {
    constructor(...a) {
      super(...a);
      const real = super.destination;
      this.__tap = this.createGain();
      this.__an = this.createAnalyser();
      this.__an.fftSize = 2048;
      this.__tap.connect(real);
      this.__tap.connect(this.__an);
      const buf = new Float32Array(2048);
      setInterval(() => {
        this.__an.getFloatTimeDomainData(buf);
        for (const v of buf) window.__peak = Math.max(window.__peak, Math.abs(v));
      }, 20);
      window.__ctx = this;
    }
    get destination() { return this.__tap || super.destination; }
  };
};

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 900));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.addInitScript(TAP);
  await page.goto(`${BASE}/index.html`);
  await page.evaluate(async () => { window.snd = (await import('/js/sound.js')).sound; });

  const before = await page.evaluate(() => window.snd._debug());
  check('no AudioContext before any gesture', before.state === 'none', JSON.stringify(before));
  check('default unmuted', (await page.evaluate(() => window.snd.isMuted())) === false);

  await page.mouse.click(5, 300); // a real user gesture
  await page.evaluate(() => window.snd.unlock());
  await page.waitForFunction(() => window.snd._debug().state === 'running', null, { timeout: 3000 }).catch(() => {});
  const st = await page.evaluate(() => window.snd._debug().state);
  check('AudioContext running after click + unlock', st === 'running', st);

  // Every effect, one at a time, measuring the output peak of each.
  for (const name of EFFECTS) {
    const peak = await page.evaluate(async (n) => {
      window.__peak = 0;
      window.snd.sfx(n);
      await new Promise((r) => setTimeout(r, n === 'accuse' || n === 'lose' || n === 'win' ? 3200 : 1700));
      return window.__peak;
    }, name);
    check(`sfx('${name}') plays below full scale`, peak > 0.001 && peak < 1, `peak ${peak.toFixed(3)}`);
  }

  // Cleanup: after effects finish, live node count returns to its pre-effect baseline.
  const live = await page.evaluate(async () => {
    const base = window.snd._debug().live;
    ['slam', 'iris', 'sweat', 'accuse', 'win', 'lose', 'click'].forEach((n) => window.snd.sfx(n));
    const mid = window.snd._debug().live;
    await new Promise((r) => setTimeout(r, 4500));
    return { base, mid, after: window.snd._debug().live };
  });
  check('voices disconnect after use', live.mid > live.base && live.after === live.base, JSON.stringify(live));

  // Rate limiting: 200 rapid 'type' calls make a bounded number of nodes (3 per tick).
  const typing = await page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 100));
    const a = window.snd._debug().created;
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) window.snd.sfx('type');
    const ms = performance.now() - t0;
    const burst = window.snd._debug().created - a;
    const b = window.snd._debug().created;
    for (let i = 0; i < 20; i++) { window.snd.sfx('type'); await new Promise((r) => setTimeout(r, 10)); }
    return { burst, ms, paced: window.snd._debug().created - b };
  });
  check('200 rapid type() calls create <= 6 nodes', typing.burst > 0 && typing.burst <= 6, `${typing.burst} nodes in ${typing.ms.toFixed(1)} ms`);
  check('typewriter at 10 ms/char is thinned to ~1 tick per 45 ms', typing.paced > 0 && typing.paced <= 18, `${typing.paced} nodes for 20 calls (~200 ms)`);

  // Ambient on, audible but quiet; then off, fully torn down.
  const amb = await page.evaluate(async () => {
    window.snd.ambient(true);
    await new Promise((r) => setTimeout(r, 2500));
    window.__peak = 0;
    await new Promise((r) => setTimeout(r, 2500));
    const on = { ...window.snd._debug(), peak: window.__peak };
    window.snd.ambient(false);
    await new Promise((r) => setTimeout(r, 4500));
    return { on, off: window.snd._debug() };
  });
  check('ambient on: running and quiet', amb.on.ambient && amb.on.peak > 0.001 && amb.on.peak < 0.15, `peak ${amb.on.peak.toFixed(4)}`);
  check('ambient off: stopped and nodes released', !amb.off.ambient && amb.off.live === live.base, JSON.stringify(amb.off));

  // Mute: persisted, suspends the context, effects become no-ops; unmute resumes.
  const mute = await page.evaluate(async () => {
    window.snd.setMuted(true);
    await new Promise((r) => setTimeout(r, 400));
    const created = window.snd._debug().created;
    window.snd.sfx('slam');
    const r = { stored: localStorage.getItem('npn.muted'), isMuted: window.snd.isMuted(), state: window.snd._debug().state, noNodes: window.snd._debug().created === created };
    window.snd.setMuted(false);
    await new Promise((res) => setTimeout(res, 300));
    return { ...r, after: window.snd._debug().state, stored2: localStorage.getItem('npn.muted') };
  });
  check('setMuted(true) persists and suspends', mute.stored === '1' && mute.isMuted && mute.state === 'suspended' && mute.noNodes, JSON.stringify(mute));
  check('setMuted(false) resumes', mute.after === 'running' && mute.stored2 === '0');

  await page.reload();
  const persisted = await page.evaluate(async () => {
    localStorage.setItem('npn.muted', '1');
    return 0;
  });
  await page.reload();
  const muteOnLoad = await page.evaluate(async () => (await import('/js/sound.js')).sound.isMuted());
  check('muted state restored on reload', persisted === 0 && muteOnLoad === true);
  await page.evaluate(() => localStorage.removeItem('npn.muted'));

  check('no page errors', errors.length === 0, errors.join(' | '));

  // No Web Audio at all: every call is a silent no-op.
  const bare = await browser.newPage();
  const bareErrors = [];
  bare.on('pageerror', (e) => bareErrors.push(e.message));
  await bare.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
  await bare.goto(`${BASE}/index.html`);
  await bare.mouse.click(5, 300);
  const bareRes = await bare.evaluate(async () => {
    const { sound } = await import('/js/sound.js');
    try {
      sound.unlock();
      sound.ambient(true);
      for (const n of ['slam', 'iris', 'type', 'sweat', 'accuse', 'win', 'lose', 'click', 'nope']) sound.sfx(n);
      sound.setMuted(true);
      sound.setMuted(false);
      sound.ambient(false);
      return { threw: false, state: sound._debug().state };
    } catch (e) {
      return { threw: true, msg: String(e) };
    }
  });
  check('no Web Audio: nothing throws', !bareRes.threw && bareErrors.length === 0, JSON.stringify(bareRes));
} finally {
  await browser.close();
  server.kill();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
