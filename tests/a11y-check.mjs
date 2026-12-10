// Keyboard and screen-reader checks for the HUD and settings dialog, with mocked providers (no key, no spend).
// Usage: PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/a11y-check.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const PORT = Number(process.env.E2E_PORT) || 8766;
const BASE = `http://localhost:${PORT}`;

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
};
const focused = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a?.id || a?.textContent?.trim().slice(0, 30) || a?.tagName;
});
const mockAnthropic = (page) => page.route('https://api.anthropic.com/v1/messages', (route) => route.fulfill({
  status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json',
  body: JSON.stringify({ type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'not a case' }], usage: { input_tokens: 1200, output_tokens: 600 } }),
}));

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 900));
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let nativeDialogs = 0;
  page.on('dialog', (d) => { nativeDialogs += 1; d.dismiss(); });
  await mockAnthropic(page);
  await page.goto(BASE);
  await page.waitForSelector('.title-screen');

  // ---- head ----
  const head = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    viewport: document.querySelector('meta[name=viewport]')?.content,
    desc: !!document.querySelector('meta[name=description]')?.content,
    theme: document.querySelector('meta[name=theme-color]')?.content,
    icon: document.querySelector('link[rel=icon]')?.href.startsWith('data:image/svg+xml'),
    landmarks: ['header', 'main'].every((t) => document.querySelector(t)),
  }));
  check('head: lang, viewport-fit=cover, description, theme-color, svg favicon, landmarks',
    head.lang === 'en' && head.viewport.includes('viewport-fit=cover') && head.desc && head.theme && head.icon && head.landmarks, JSON.stringify(head));

  // ---- spend HUD by keyboard ----
  await page.keyboard.press('Tab');
  check('first Tab lands on spend button', (await focused(page)) === 'spendBtn', await focused(page));
  check('spend button has a spoken name with the total', (await page.getAttribute('#spendBtn', 'aria-label')) === 'AI spend $0.0000');
  await page.keyboard.press('Enter');
  check('Enter opens spend panel + aria-expanded=true',
    (await page.isVisible('#spendPanel')) && (await page.getAttribute('#spendBtn', 'aria-expanded')) === 'true');
  await page.keyboard.press('Tab');
  check('Tab moves into the panel (Reset meter)', (await focused(page)) === 'resetSpend', await focused(page));
  await page.keyboard.press('Escape');
  check('Escape closes panel and returns focus to spend button',
    !(await page.isVisible('#spendPanel')) && (await focused(page)) === 'spendBtn' && (await page.getAttribute('#spendBtn', 'aria-expanded')) === 'false', await focused(page));
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  check('Tabbing past the panel closes it and lands on the sound toggle',
    !(await page.isVisible('#spendPanel')) && (await focused(page)) === 'soundBtn' && (await page.getAttribute('#spendBtn', 'aria-expanded')) === 'false', await focused(page));
  check('sound toggle is a labelled toggle button',
    (await page.getAttribute('#soundBtn', 'aria-pressed')) === 'false' && !!(await page.getAttribute('#soundBtn', 'aria-label')));
  await page.keyboard.press('Tab');
  check('next Tab lands on settings', (await focused(page)) === 'settingsBtn', await focused(page));

  // ---- settings dialog by keyboard ----
  await page.keyboard.press('Enter');
  await page.waitForSelector('#settings[open]');
  check('settings opens with focus on the API key field', (await focused(page)) === 'apiKey', await focused(page));
  check('API key field is labelled "API key"', (await page.getByLabel('API key', { exact: true }).getAttribute('id')) === 'apiKey');
  check('dialog is labelled by its heading', (await page.getByRole('dialog', { name: 'Detective Credentials' }).count()) === 1);
  check('key field autocomplete=off', (await page.getAttribute('#apiKey', 'autocomplete')) === 'off');
  await page.keyboard.press('Tab');
  check('Tab from key field reaches Show toggle', (await focused(page)) === 'toggleKey', await focused(page));
  await page.keyboard.press('Space');
  check('Show toggle: aria-pressed=true and key visible',
    (await page.getAttribute('#toggleKey', 'aria-pressed')) === 'true' && (await page.getAttribute('#apiKey', 'type')) === 'text');
  await page.keyboard.press('Space');
  check('Show toggle: aria-pressed=false and key hidden again',
    (await page.getAttribute('#toggleKey', 'aria-pressed')) === 'false' && (await page.getAttribute('#apiKey', 'type')) === 'password');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  check('Escape closes settings and returns focus to settings button',
    !(await page.isVisible('#settings[open]')) && (await focused(page)) === 'settingsBtn', await focused(page));

  // ---- title CTA -> settings -> Enter saves ----
  await page.keyboard.press('Tab');
  check('next Tab reaches "Open a new case"', (await focused(page)).includes('Open a new case'), await focused(page));
  await page.keyboard.press('Enter');
  await page.waitForSelector('#settings[open]');
  check('no key: CTA opens settings with focus on key', (await focused(page)) === 'apiKey', await focused(page));
  await page.keyboard.type('sk-ant-a11y');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const cookies = await ctx.cookies();
  check('Enter in key field saves and closes',
    !(await page.isVisible('#settings[open]')) && cookies.some((c) => c.name === 'npn_anthropic_key' && c.value.includes('sk-ant-a11y')));
  check('HUD label updated after save', (await page.textContent('#providerLabel')).includes('claude-opus-5-5'));
  check('focus returns to the CTA after save', (await focused(page)).includes('Open a new case'), await focused(page));
  await page.waitForTimeout(2200); // background prefetch is billed; announcement is debounced 1.5s
  check('spend change announced once in polite live region',
    (await page.textContent('#spendAnnounce')) === 'AI spend now $0.017', await page.textContent('#spendAnnounce'));
  check('no native alert(), no page errors', nativeDialogs === 0 && errors.length === 0, errors.join(' | '));
  await ctx.close();

  // ---- cookies blocked: inline message instead of alert() ----
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx2.addInitScript(() => {
    Object.defineProperty(Document.prototype, 'cookie', { configurable: true, get: () => '', set: () => {} });
  });
  const p2 = await ctx2.newPage();
  let alerts2 = 0;
  p2.on('dialog', (d) => { alerts2 += 1; d.dismiss(); });
  await p2.goto(BASE);
  await p2.click('#settingsBtn');
  await p2.fill('#apiKey', 'sk-blocked');
  await p2.keyboard.press('Enter');
  await p2.waitForTimeout(200);
  const msg = (await p2.isVisible('#settingsMsg')) ? await p2.textContent('#settingsMsg') : '';
  check('cookies blocked: dialog stays open with inline alert, no alert()',
    (await p2.isVisible('#settings[open]')) && msg.includes('Cookies are blocked') && (await p2.getAttribute('#settingsMsg', 'role')) === 'alert' && alerts2 === 0, msg);
  await p2.fill('#apiKey', 'sk-blocked2');
  check('typing clears the inline message', !(await p2.isVisible('#settingsMsg')));
  await ctx2.close();
} finally {
  await browser.close();
  server.kill();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} a11y checks passed`);
process.exit(failed.length ? 1 : 0);
