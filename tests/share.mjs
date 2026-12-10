// Renders the share card in Chromium and saves PNGs for visual review. No AI calls.
// Usage: PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/share.mjs
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const PORT = Number(process.env.SHARE_PORT) || 8777;
const BASE = `http://localhost:${PORT}`;
const SHOTS = join(root, 'tests', 'screenshots');
mkdirSync(SHOTS, { recursive: true });

const CASES = {
  'share-won': {
    caseNo: 4821, caseTitle: 'The Cold Case of the Cocoa', won: true, questionsUsed: 6, maxQuestions: 15,
    culprit: { name: 'Pepper Frostwhistle', role: 'Cocoa Taster', emoji: '☕' },
    accused: { name: 'Pepper Frostwhistle', emoji: '☕' },
    quip: 'Ho ho HOLD IT! Our detective saw straight through the marshmallows.',
  },
  'share-lost': {
    caseNo: 77, caseTitle: 'The Mitten Mystery', won: false, questionsUsed: 15, maxQuestions: 15,
    culprit: { name: 'Blitzen', role: 'Reindeer, retired', emoji: '🦌' },
    accused: { name: 'Jingle McTwist', emoji: '🎁' },
    quip: 'Oh, detective. You accused the one elf who cannot even tie a bow.',
  },
  'share-long': {
    caseNo: 1234567, caseTitle: 'The Extraordinarily Suspicious Vanishing of the Golden Sleigh', won: false, questionsUsed: 14, maxQuestions: 15,
    culprit: { name: 'Bartholomew Snickerdoodle-Frostbottom III', role: 'Senior Vice President of Ribbon Logistics and Bow Quality', emoji: '🎀' },
    accused: { name: 'Wilhelmina Peppermint-Sugarplum the Younger', emoji: '🍬' },
    quip: 'Ho ho HOLD IT right there, because what you just witnessed was the single most magnificent misreading of a glitter trail in the entire four-hundred-year history of this workshop, and I have seen elves accuse a snowman.',
  },
};

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
};

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 900));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE);
  await page.evaluate(() => document.fonts.ready);

  for (const [name, input] of Object.entries(CASES)) {
    const t0 = Date.now();
    const out = await page.evaluate(async (args) => {
      const blob = await (await import('/js/share.js')).renderShareCard(args);
      const dataUrl = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
      const img = await createImageBitmap(blob);
      return { type: blob.type, size: blob.size, w: img.width, h: img.height, dataUrl };
    }, input);
    const file = join(SHOTS, `${name}.png`);
    writeFileSync(file, Buffer.from(out.dataUrl.split(',')[1], 'base64'));
    check(`${name} is a 1200x630 PNG`, out.type === 'image/png' && out.w === 1200 && out.h === 630, `${out.w}x${out.h} ${out.type} ${out.size}B in ${Date.now() - t0}ms -> ${file}`);
  }

  // shareOrDownload: no Web Share with files in headless Chromium, so it must download.
  const dl = page.waitForEvent('download', { timeout: 5000 });
  const how = await page.evaluate(async () => {
    const m = await import('/js/share.js');
    return m.shareOrDownload(new Blob(['x'], { type: 'image/png' }), 'case.png', 'I cracked it');
  });
  const download = await dl.catch(() => null);
  check('shareOrDownload falls back to download', how === 'downloaded' && download?.suggestedFilename() === 'case.png', `${how} ${download?.suggestedFilename()}`);

  const shared = await page.evaluate(async () => {
    navigator.canShare = () => true;
    let got = null;
    navigator.share = async (d) => { got = d; };
    const r = await (await import('/js/share.js')).shareOrDownload(new Blob(['x'], { type: 'image/png' }), 'c.png', 'hi');
    return { r, files: got?.files?.length, text: got?.text };
  });
  check('shareOrDownload uses navigator.share when files are shareable', shared.r === 'shared' && shared.files === 1 && shared.text === 'hi', JSON.stringify(shared));

  const failures = await page.evaluate(async () => {
    const m = await import('/js/share.js');
    navigator.share = async () => { throw new DOMException('cancel', 'AbortError'); };
    const cancelled = await m.shareOrDownload(new Blob(['x']), 'c.png', '');
    const notBlob = await m.shareOrDownload(null, 'c.png', '');
    return { cancelled, notBlob };
  });
  check('shareOrDownload never throws', failures.cancelled === 'failed' && failures.notBlob === 'failed', JSON.stringify(failures));

  // Fonts unavailable: render must still finish within ~1.5s fallback.
  const slow = await page.evaluate(async () => {
    const orig = document.fonts.load.bind(document.fonts);
    document.fonts.load = () => new Promise(() => {});
    const t0 = performance.now();
    const b = await (await import('/js/share.js')).renderShareCard({ caseNo: 1, caseTitle: 'x', won: true, questionsUsed: 1, maxQuestions: 15, culprit: {}, accused: {} });
    document.fonts.load = orig;
    return { ms: Math.round(performance.now() - t0), size: b.size };
  });
  check('font load hang falls back after ~1.5s', slow.ms >= 1400 && slow.ms < 3000 && slow.size > 0, `${slow.ms}ms`);

  check('no page errors', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  server.kill();
}
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
