// Performance audit with mocked AI providers (no real key, no spend).
// Usage:
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/perf.mjs [suite] [variants]
//   suite:    flow | checks | memory | load | all   (default: all)
//   variants: comma list applied to the served files only, never on disk:
//             snowopt (batched draw), asyncfonts, modulepreload (index.html), dpr1 (canvas DPR cap 1), dpr15 (cap 1.5),
//             noslamblur, notopblur (drop backdrop-filter), pause (visibility + reduced-motion handling)
// Env: PERF_PORT (default 8779), PERF_THROTTLE (default 4), MEM_MS (default 120000),
//      PERF_GPU=0 for SwiftShader instead of the real GPU, PERF_HEADED=1 for a visible window (hidden-tab check).
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const PORT = Number(process.env.PERF_PORT) || 8779;
const BASE = `http://localhost:${PORT}`;
const THROTTLE = Number(process.env.PERF_THROTTLE ?? 4);
const MEM_MS = Number(process.env.MEM_MS) || 120000;
const SUITE = process.argv[2] || 'all';
const VARIANTS = (process.argv[3] || '').split(',').filter(Boolean);

const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};

const CASE = {
  caseTitle: 'The Cold Case of the Cocoa',
  crime: "Mrs. Claus's secret cocoa recipe was stolen from the Kitchen Vault.",
  location: 'Kitchen Vault',
  timeOfCrime: '11:47 PM',
  openingNarration: 'The snow fell like bad alibis. Somebody took the cocoa recipe, and the North Pole had gone colder than my coffee. Five elves, one vault, zero marshmallows.',
  initialClues: ['A mitten print on the vault door, size XS.', 'Glitter trail leading to the reindeer stables.', 'The sepia camera shows a blurry hat with a bell.'],
  suspects: [
    { id: 's1', name: 'Jingle McTwist', role: 'Head of Wrapping', emoji: '🎁', look: 'Tape on every finger', personality: 'Fast-talking', alibi: 'Hall B', secret: 'Cannot tie a bow', observation: 'Saw Pepper near the vault at 11:40', tell: 'says "honestly"' },
    { id: 's2', name: 'Pepper Frostwhistle', role: 'Cocoa Taster', emoji: '☕', look: 'Marshmallow in her pocket', personality: 'Too calm', alibi: 'Asleep in the dorm', secret: 'Prefers tea', observation: 'Heard bells', tell: 'hums' },
    { id: 's3', name: 'Blitzen', role: 'Reindeer, retired', emoji: '🦌', look: 'Sunglasses at night', personality: 'Riddles', alibi: 'Stables', secret: 'Afraid of heights', observation: 'Glittery elf at 11:45', tell: 'snorts' },
    { id: 's4', name: 'Holly Sprockets', role: 'Toy Engineer', emoji: '🔧', look: 'Goggles, grease', personality: 'Literal', alibi: 'Conveyor', secret: 'Broke the conveyor', observation: 'Camera sepia at 11:30', tell: 'adjusts goggles' },
    { id: 's5', name: 'Nutmeg Snow', role: 'Mailroom Clerk', emoji: '✉️', look: 'Covered in stamps', personality: 'Gossipy', alibi: 'Sorting letters', secret: 'Reads the letters', observation: 'Dorm empty at 11:30', tell: 'licks a stamp' },
  ],
  culpritId: 's2',
  motive: 'She wanted to replace cocoa with tea.',
  method: 'Used her taster badge to open the vault.',
  contradiction: 'Nutmeg saw that the dorm was empty at 11:30.',
};
const REVEAL = 'Ho ho HOLD IT! Gather round, elves.\n\nOur detective saw through the marshmallows. Pepper Frostwhistle, you swapped the cocoa for TEA! Every alibi melted like snow on a stove, and the dorm was empty at half past eleven.\n\nChristmas is saved, and the cocoa recipe is back in the vault where it belongs.';
function mockText(system) {
  if (system.includes('game master')) return JSON.stringify(CASE);
  if (system.includes('Santa Claus delivering')) return REVEAL;
  if (system.startsWith('You are Pepper')) return '*hums nervously* I was ASLEEP. In the dorm. The whole time. *hums louder*\n[NERVES:9]';
  return '*shrugs* I saw nothing, detective. Ask Pepper.\n[NERVES:3]';
}
const anthropicReply = (text) => ({ id: 'msg_mock', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 1200, output_tokens: 600 } });

// ---------- served-file variants (in-memory only) ----------
const SNOW_LOOP_OLD = `    ctx.clearRect(0, 0, w, h);
    const wind = (intensity - 1) * 1.6 * dpr;
    for (const f of flakes) {
      f.y += f.speed * (0.6 + intensity * 0.5);
      f.x += Math.sin(t / 1400 + f.phase) * f.sway * dpr * 0.5 + wind;
      if (f.y > h + 10 || f.x > w + 20 || f.x < -20) Object.assign(f, makeFlake(true));
      ctx.beginPath();
      ctx.fillStyle = \`rgba(\${tint},\${f.alpha})\`;
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }`;
const SNOW_LOOP_NEW = `    ctx.clearRect(0, 0, w, h);
    const wind = (intensity - 1) * 1.6 * dpr;
    for (const b of bands) b.length = 0;
    for (const f of flakes) {
      f.y += f.speed * (0.6 + intensity * 0.5);
      f.x += Math.sin(t / 1400 + f.phase) * f.sway * dpr * 0.5 + wind;
      if (f.y > h + 10 || f.x > w + 20 || f.x < -20) Object.assign(f, makeFlake(true));
      bands[Math.min(3, ((f.alpha - 0.35) / 0.15) | 0)].push(f);
    }
    ctx.fillStyle = \`rgb(\${tint})\`;
    for (let b = 0; b < 4; b++) {
      ctx.globalAlpha = 0.425 + b * 0.15;
      ctx.beginPath();
      for (const f of bands[b]) { ctx.moveTo(f.x + f.r, f.y); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); }
      ctx.fill();
    }
    ctx.globalAlpha = 1;`;
function patch(src, old, neu, tag) {
  if (!src.includes(old)) throw new Error(`variant ${tag}: anchor not found`);
  return src.replace(old, neu);
}
function servedSnow() {
  let s = readFileSync(join(root, 'js/snow.js'), 'utf8');
  if (VARIANTS.includes('snowopt')) {
    s = patch(s, SNOW_LOOP_OLD, SNOW_LOOP_NEW, 'snowopt');
    s = patch(s, "  let tint = '255,255,255';", "  let tint = '255,255,255';\n  const bands = [[], [], [], []];", 'snowopt');
  }
  if (VARIANTS.includes('dpr1')) s = patch(s, 'Math.min(window.devicePixelRatio || 1, 2)', '1', 'dpr1');
  if (VARIANTS.includes('dpr15')) s = patch(s, 'Math.min(window.devicePixelRatio || 1, 2)', 'Math.min(window.devicePixelRatio || 1, 1.5)', 'dpr15');
  if (VARIANTS.includes('pause')) {
    s = patch(s, '    requestAnimationFrame(tick);\n  }', '    raf = document.hidden ? 0 : requestAnimationFrame(tick);\n  }', 'pause');
    s = patch(s, "  let tint = '255,255,255';", "  let tint = '255,255,255';\n  let raf = 0;", 'pause');
    s = patch(s, '  if (!reduceMotion) requestAnimationFrame(tick);',
      "  if (!reduceMotion) raf = requestAnimationFrame(tick);\n  document.addEventListener('visibilitychange', () => {\n    if (!document.hidden && !raf && !reduceMotion) raf = requestAnimationFrame(tick);\n  });", 'pause');
  }
  return s;
}
const FONT_LINK = '<link href="https://fonts.googleapis.com/css2?family=Mountains+of+Christmas:wght@700&family=Special+Elite&family=Inter:wght@400;600;800&display=swap" rel="stylesheet">';
const MODULES = ['main', 'game', 'ai', 'store', 'dom', 'fx', 'prompts', 'snow'];
function servedHtml() {
  let s = readFileSync(join(root, 'index.html'), 'utf8');
  if (VARIANTS.includes('asyncfonts')) s = patch(s, FONT_LINK, FONT_LINK.replace('rel="stylesheet">', 'rel="stylesheet" media="print" onload="this.media=\'all\'">'), 'asyncfonts');
  if (VARIANTS.includes('modulepreload')) s = patch(s, '  <link rel="stylesheet" href="css/styles.css">', `  <link rel="stylesheet" href="css/styles.css">\n${MODULES.map((m) => `  <link rel="modulepreload" href="js/${m}.js">`).join('\n')}`, 'modulepreload');
  return s;
}
function servedCss() {
  let s = readFileSync(join(root, 'css/styles.css'), 'utf8');
  if (VARIANTS.includes('notopblur')) s = patch(s, 'padding: 12px 16px; backdrop-filter: blur(10px);', 'padding: 12px 16px;', 'notopblur');
  if (VARIANTS.includes('noslamblur')) s = patch(s, '  backdrop-filter: blur(10px);\n  animation: fadeIn .2s ease both;', '  animation: fadeIn .2s ease both;', 'noslamblur');
  return s;
}

// ---------- in-page instrumentation ----------
const INIT = () => {
  const orig = window.requestAnimationFrame.bind(window);
  window.__origRaf = orig;
  window.__snow = { ticks: 0, ms: 0, max: 0 };
  window.requestAnimationFrame = (cb) => orig((t) => {
    const s = performance.now();
    cb(t);
    const d = performance.now() - s;
    window.__snow.ticks++; window.__snow.ms += d; if (d > window.__snow.max) window.__snow.max = d;
  });
  window.__lt = [];
  window.__lcp = [];
  try { new PerformanceObserver((l) => window.__lt.push(...l.getEntries().map((e) => ({ start: e.startTime, dur: e.duration })))).observe({ type: 'longtask', buffered: true }); } catch {}
  try { new PerformanceObserver((l) => window.__lcp.push(...l.getEntries().map((e) => ({ t: e.startTime, size: e.size, el: e.element ? `${e.element.tagName}.${e.element.className}` : '?' })))).observe({ type: 'largest-contentful-paint', buffered: true }); } catch {}
  window.__measure = (ms) => new Promise((resolve) => {
    const t0 = performance.now();
    const ltStart = window.__lt.length;
    const snow0 = { ...window.__snow };
    const stamps = [];
    const events = [];
    const mo = new MutationObserver((list) => {
      for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1 && n.className) events.push(`${Math.round(performance.now() - t0)}ms +${n.className}`);
    });
    mo.observe(document.getElementById('fx'), { childList: true });
    mo.observe(document.getElementById('app'), { childList: true });
    const loop = (t) => {
      stamps.push(t);
      if (performance.now() - t0 < ms) orig(loop);
      else {
        const d = stamps.slice(1).map((v, i) => v - stamps[i]).sort((a, b) => a - b);
        const q = (p) => +(d[Math.min(d.length - 1, Math.floor(p * d.length))] || 0).toFixed(1);
        mo.disconnect();
        const gaps = stamps.slice(1).map((v, i) => [Math.round(stamps[i] - t0), Math.round(v - stamps[i])]).filter(([, g]) => g > 50).map(([at, g]) => `${at}ms gap ${g}ms`);
        const lts = window.__lt.slice(ltStart);
        const ticks = window.__snow.ticks - snow0.ticks;
        resolve({
          fps: +((stamps.length - 1) / ((stamps.at(-1) - stamps[0]) / 1000)).toFixed(1),
          p50: q(0.5), p95: q(0.95), max: q(1),
          over33: d.filter((x) => x > 33.4).length,
          over50: d.filter((x) => x > 50).length,
          longTasks: lts.length,
          longTaskMs: Math.round(lts.reduce((a, e) => a + e.dur, 0)),
          longTaskMax: Math.round(Math.max(0, ...lts.map((e) => e.dur))),
          gaps, events, longTaskAt: lts.map((e) => `${Math.round(e.start - t0)}ms ${Math.round(e.dur)}ms`),
          snowTickAvg: ticks ? +((window.__snow.ms - snow0.ms) / ticks).toFixed(2) : 0,
        });
      }
    };
    orig(loop);
  });
};

async function cdpMetrics(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
}
async function measured(page, cdp, ms, during) {
  const a = await cdpMetrics(cdp);
  const p = page.evaluate((x) => window.__measure(x), ms);
  if (during) await during();
  const r = await p;
  const b = await cdpMetrics(cdp);
  const per = (k) => Math.round(((b[k] - a[k]) * 1000) / (ms / 1000)); // ms of work per wall second
  return { ...r, scriptMsPerS: per('ScriptDuration'), styleMsPerS: per('RecalcStyleDuration'), layoutMsPerS: per('LayoutDuration'), taskMsPerS: per('TaskDuration') };
}

async function newPage(browser, vp, { reducedMotion = 'no-preference' } = {}) {
  const ctx = await browser.newContext({ ...VIEWPORTS[vp], reducedMotion });
  const page = await ctx.newPage();
  await page.addInitScript(INIT);
  // Only intercept files a variant changes: fulfilled routes skip network emulation, which would skew the load suite.
  const has = (...v) => v.some((x) => VARIANTS.includes(x));
  if (has('snowopt', 'dpr1', 'dpr15', 'pause')) await page.route(`${BASE}/js/snow.js`, (r) => r.fulfill({ contentType: 'text/javascript', body: servedSnow() }));
  if (has('asyncfonts', 'modulepreload')) await page.route(`${BASE}/`, (r) => r.fulfill({ contentType: 'text/html', body: servedHtml() }));
  if (has('notopblur', 'noslamblur')) await page.route(`${BASE}/css/styles.css`, (r) => r.fulfill({ contentType: 'text/css', body: servedCss() }));
  await page.route('https://api.anthropic.com/v1/messages', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    await new Promise((r) => setTimeout(r, 400));
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(anthropicReply(mockText(req.postDataJSON().system))) });
  });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  return { ctx, page, cdp };
}

async function addKey(page) {
  await page.click('#settingsBtn');
  await page.fill('#apiKey', 'sk-ant-test-123');
  await page.click('#saveSettings');
  await page.waitForTimeout(1200); // let the prefetch land
}

// ---------- suites ----------
async function flow(browser, vp) {
  const { ctx, page, cdp } = await newPage(browser, vp);
  if (THROTTLE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  const out = {};
  await page.goto(BASE);
  await page.waitForSelector('.title-screen');
  await page.waitForTimeout(2000);
  out.title = await measured(page, cdp, 5000);
  await addKey(page);
  out.seqOpenCase = await measured(page, cdp, 6000, () => page.click('text=Open a new case'));
  await page.waitForSelector('.board', { timeout: 20000 });
  await page.waitForTimeout(5000);
  out.board = await measured(page, cdp, 5000);
  await page.locator('.suspect-card', { hasText: 'Pepper' }).click();
  await page.waitForSelector('.interrogation');
  await page.waitForTimeout(1500);
  await page.fill('.composer textarea', 'Where were you at 11:47?');
  await page.click('.composer .primary');
  await page.waitForSelector('.nerves-fill.hot', { timeout: 15000 });
  await page.waitForTimeout(1500);
  out.interrogation = await measured(page, cdp, 5000);
  await page.click('text=Back to the board');
  await page.waitForSelector('.board');
  await page.waitForTimeout(1500);
  await page.click('.accuse-btn');
  await page.waitForSelector('.accuse');
  await page.waitForTimeout(1500);
  out.seqAccuse = await measured(page, cdp, 10000, () => page.locator('.lineup-card', { hasText: 'Pepper' }).click());
  await page.waitForSelector('.result', { timeout: 20000 });
  await page.waitForTimeout(6000);
  out.result = await measured(page, cdp, 5000);
  out.snowFlakesNow = await page.evaluate(() => ({ canvas: [document.getElementById('snow').width, document.getElementById('snow').height] }));
  await ctx.close();
  return out;
}

async function checks(browser) {
  const out = {};
  // canvas size + DPR cap + resize
  for (const vp of ['desktop', 'mobile']) {
    const { ctx, page } = await newPage(browser, vp);
    await page.goto(BASE);
    await page.waitForTimeout(800);
    const read = () => page.evaluate(() => ({ css: [innerWidth, innerHeight], dpr: devicePixelRatio, canvas: [document.getElementById('snow').width, document.getElementById('snow').height] }));
    const before = await read();
    await page.setViewportSize(vp === 'desktop' ? { width: 1280, height: 720 } : { width: 844, height: 390 });
    await page.waitForTimeout(400);
    out[`canvas_${vp}`] = { before, afterResize: await read() };
    await ctx.close();
  }
  // hidden tab: does the snow rAF keep ticking?
  {
    const { ctx, page, cdp } = await newPage(browser, 'desktop');
    await page.goto(BASE);
    await page.waitForTimeout(1000);
    const t0 = await page.evaluate(() => window.__snow.ticks);
    await page.waitForTimeout(2000);
    const visibleTicks = (await page.evaluate(() => window.__snow.ticks)) - t0;
    // Hide via a second tab in front, then fall back to CDP lifecycle emulation.
    const other = await ctx.newPage();
    await other.bringToFront();
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false }).catch(() => {});
    let state = await page.evaluate(() => document.visibilityState);
    let method = 'second tab in front';
    if (state !== 'hidden') {
      const { windowId } = await cdp.send('Browser.getWindowForTarget').catch(() => ({}));
      if (windowId) await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } }).catch(() => {});
      await page.waitForTimeout(300);
      state = await page.evaluate(() => document.visibilityState);
      method = 'window minimized';
    }
    const h0 = await page.evaluate(() => window.__snow.ticks);
    await page.waitForTimeout(2000);
    const hiddenTicks = (await page.evaluate(() => window.__snow.ticks)) - h0;
    out.hidden = { visibleTicksPer2s: visibleTicks, visibilityState: state, method, hiddenTicksPer2s: hiddenTicks };
    await ctx.close();
  }
  // reduced motion: rAF + whether anything is drawn
  for (const vp of ['desktop', 'mobile']) {
    const { ctx, page, cdp } = await newPage(browser, vp, { reducedMotion: 'reduce' });
    await page.goto(BASE);
    await page.waitForTimeout(1000);
    const t0 = await page.evaluate(() => window.__snow.ticks);
    await page.waitForTimeout(2000);
    const ticks = (await page.evaluate(() => window.__snow.ticks)) - t0;
    const drawn = await page.evaluate(() => {
      const c = document.getElementById('snow');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
      return n;
    });
    const m = await measured(page, cdp, 3000);
    out[`reducedMotion_${vp}`] = { snowTicksPer2s: ticks, paintedPixels: drawn, fps: m.fps, taskMsPerS: m.taskMsPerS };
    await ctx.close();
  }
  return out;
}

async function memory(browser) {
  const { ctx, page, cdp } = await newPage(browser, 'desktop');
  await cdp.send('HeapProfiler.enable');
  await page.goto(BASE);
  await page.waitForSelector('.title-screen');
  await page.waitForTimeout(3000);
  const sample = async () => {
    const m = await cdpMetrics(cdp);
    const pm = await page.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize : null));
    return { heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(2), perfMemMB: pm && +(pm / 1048576).toFixed(2), nodes: m.Nodes, listeners: m.JSEventListeners };
  };
  await cdp.send('HeapProfiler.collectGarbage');
  const start = await sample();
  const series = [];
  const t0 = Date.now();
  while (Date.now() - t0 < MEM_MS) {
    await page.waitForTimeout(10000);
    series.push((await sample()).heapMB);
  }
  await cdp.send('HeapProfiler.collectGarbage');
  const end = await sample();
  await ctx.close();
  return { durationS: MEM_MS / 1000, startAfterGC: start, endAfterGC: end, sawtoothMB: series, minMB: Math.min(...series), maxMB: Math.max(...series) };
}

async function load(browser) {
  const out = {};
  const cases = [
    ['desktop', 'none', false], ['mobile', 'none', false], ['mobile', 'slow4g', false], ['mobile', 'slow4g', true],
  ];
  for (const [vp, net, blockFonts] of cases) {
    const { ctx, page, cdp } = await newPage(browser, vp);
    if (net === 'slow4g') {
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    }
    if (blockFonts) await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    const fontReqs = [];
    page.on('requestfinished', (r) => { if (/fonts\.g/.test(r.url())) fontReqs.push(r.url().split('/')[2]); });
    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    await page.mouse.click(5, 880 > 844 ? 800 : 800); // ends LCP observation
    const r = await page.evaluate(async () => {
      const nav = performance.getEntriesByType('navigation')[0];
      const paint = Object.fromEntries(performance.getEntriesByType('paint').map((e) => [e.name, Math.round(e.startTime)]));
      const fontRes = performance.getEntriesByType('resource').filter((e) => /fonts\.g/.test(e.name)).map((e) => ({ host: new URL(e.name).host, end: Math.round(e.responseEnd), kb: Math.round((e.transferSize || 0) / 1024) }));
      return {
        fp: paint['first-paint'], fcp: paint['first-contentful-paint'],
        lcp: window.__lcp.length ? Math.round(window.__lcp.at(-1).t) : null,
        lcpEl: window.__lcp.at(-1)?.el, lcpCandidates: window.__lcp.map((e) => `${Math.round(e.t)}ms ${e.el}`),
        domContentLoaded: Math.round(nav.domContentLoadedEventEnd), loadEvent: Math.round(nav.loadEventEnd),
        fontsLoaded: document.fonts.status, fontFiles: fontRes.length, fontLastByteMs: Math.max(0, ...fontRes.map((f) => f.end)),
      };
    });
    out[`${vp}_${net}${blockFonts ? '_fontsBlocked' : ''}`] = r;
    await ctx.close();
  }
  return out;
}

// ---------- run ----------
// PERF_ROOT serves a patched copy of the site from disk so load-suite variants pay real (emulated) network cost.
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: process.env.PERF_ROOT || root, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 900));
const GPU = process.env.PERF_GPU !== '0'; // real GPU (ANGLE Metal on macOS) unless PERF_GPU=0 (SwiftShader)
const browser = await chromium.launch({
  headless: process.env.PERF_HEADED !== '1',
  args: ['--enable-precise-memory-info', ...(GPU ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [])],
});
const report = { variants: VARIANTS, throttle: THROTTLE };
try {
  report.gpu = await (async () => {
    const p = await browser.newPage();
    const g = await p.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl');
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'n/a';
    });
    await p.close();
    return g;
  })();
  if (SUITE === 'flow' || SUITE === 'all') {
    report.flow = {};
    for (const vp of ['desktop', 'mobile']) report.flow[vp] = await flow(browser, vp);
  }
  if (SUITE === 'checks' || SUITE === 'all') report.checks = await checks(browser);
  if (SUITE === 'load' || SUITE === 'all') report.load = await load(browser);
  if (SUITE === 'memory' || SUITE === 'all') report.memory = await memory(browser);
} finally {
  await browser.close();
  server.kill();
}
console.log(JSON.stringify(report, null, 1));
