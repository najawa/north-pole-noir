// LIVE run against the real provider API. Spends real money (estimated $0.10-$0.40 per run on Opus).
// Usage: ANTHROPIC_API_KEY=... PLAYWRIGHT_CORE=/path/to/playwright-core node tests/live.mjs
// Optional: LIVE_MODEL=claude-haiku-5-5 (cheaper)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const KEY = process.env.ANTHROPIC_API_KEY;
if (!KEY) {
  console.error('ANTHROPIC_API_KEY is not set.');
  process.exit(2);
}
const MODEL = process.env.LIVE_MODEL || 'claude-opus-5-5';
const PORT = 8766;
const BASE = `http://localhost:${PORT}`;
const SHOTS = join(root, 'tests', 'screenshots', 'live');
mkdirSync(SHOTS, { recursive: true });

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 900));
const browser = await chromium.launch();
const transcript = [];
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'npn_anthropic_key', value: encodeURIComponent(KEY), url: BASE, sameSite: 'Strict' }]);
  await ctx.addInitScript((model) => {
    localStorage.setItem('npn.settings', JSON.stringify({ provider: 'anthropic', model: { anthropic: model, openai: 'gpt-6.2-astra' } }));
  }, MODEL);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', async (res) => {
    if (res.url().includes('api.anthropic.com') && res.request().method() === 'POST') {
      const status = res.status();
      const body = await res.json().catch(() => ({}));
      transcript.push({ status, model: body.model, stop: body.stop_reason, usage: body.usage, error: body.error });
      console.log(`API ${status} model=${body.model} stop=${body.stop_reason} usage=${JSON.stringify(body.usage)}${body.error ? ' ERROR ' + JSON.stringify(body.error) : ''}`);
    }
  });

  await page.goto(BASE);
  // A player reads the title screen while the case is prepared in the background.
  const tPrep = Date.now();
  await page.waitForFunction(() => document.getElementById('spendTotal').textContent !== '$0.0000', null, { timeout: 240000 });
  console.log(`background case ready after ${((Date.now() - tPrep) / 1000).toFixed(1)}s on the title screen`);
  await page.click('text=Open a new case');
  const t0 = Date.now();
  await page.waitForSelector('.board, .error', { timeout: 240000 });
  if (await page.isVisible('.error')) throw new Error(`Case failed: ${await page.textContent('.error-msg')}`);
  console.log(`click -> case board in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  await page.waitForTimeout(6000);
  await page.screenshot({ path: join(SHOTS, 'board.png'), fullPage: true });
  const caseTitle = await page.textContent('.case-title');
  const clues = await page.locator('.clues li').allTextContents();
  const names = await page.locator('.suspect-card strong').allTextContents();
  console.log(`CASE: ${caseTitle}\nCLUES:\n - ${clues.join('\n - ')}\nSUSPECTS: ${names.join(', ')}`);

  // Ask two suspects two questions each.
  const log = [];
  for (const idx of [0, 2]) {
    await page.locator('.suspect-card').nth(idx).click();
    await page.waitForSelector('.interrogation');
    for (const q of ['Where were you at the time of the crime, exactly?', 'What did you see tonight, and who do you suspect?', 'A witness says your story does not add up. Someone saw you near the scene. Explain that.']) {
      const before = await page.locator('.bubble.assistant:not(.typing-dots)').count();
      await page.fill('.composer textarea', q);
      await page.click('.composer .primary');
      await page.waitForFunction((n) => document.querySelectorAll('.bubble.assistant:not(.typing-dots)').length > n || document.querySelector('.stage.error-msg'), before, { timeout: 120000 });
      await page.waitForTimeout(6000);
      const reply = (await page.locator('.bubble.assistant:not(.typing-dots) p').last().textContent()) || '';
      const nerves = await page.textContent('.profile .nerves-label');
      log.push({ suspect: names[idx], q, reply, nerves });
      console.log(`\n[${names[idx]}] Q: ${q}\nA: ${reply}\n(${nerves})`);
    }
    await page.screenshot({ path: join(SHOTS, `interrogation-${idx}.png`) });
    await page.click('text=Back to the board');
    await page.waitForSelector('.board');
  }

  // Accuse the suspect who looked most nervous (a player's guess).
  await page.click('.accuse-btn');
  await page.waitForSelector('.accuse');
  await page.locator('.lineup-card').nth(0).click();
  await page.waitForSelector('.result, .error', { timeout: 180000 });
  await page.waitForTimeout(12000);
  await page.screenshot({ path: join(SHOTS, 'result.png'), fullPage: true });
  const verdict = await page.textContent('.result h1');
  const speech = await page.textContent('.speech');
  const truth = await page.textContent('.truth');
  console.log(`\nVERDICT: ${verdict}\nSPEECH: ${speech}\nTRUTH: ${truth}`);
  console.log(`\nSPEND HUD: ${await page.textContent('#spendTotal')}`);
  writeFileSync(join(SHOTS, 'transcript.json'), JSON.stringify({ model: MODEL, caseTitle, clues, names, log, verdict, speech, truth, api: transcript, errors }, null, 2));
  console.log(`page errors: ${errors.length ? errors.join(' | ') : 'none'}`);
} finally {
  await browser.close();
  server.kill();
}
