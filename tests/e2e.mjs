// End-to-end run with mocked AI providers (no real key, no spend).
// Usage: PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node tests/e2e.mjs
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
// Multiplies every wait limit (not the checks) for slow or heavily loaded machines: E2E_SLOW=3
const SLOW = Number(process.env.E2E_SLOW) || 1;
const PORT = Number(process.env.E2E_PORT) || 8765;
const BASE = `http://localhost:${PORT}`;
const SHOTS = join(root, 'tests', 'screenshots');
mkdirSync(SHOTS, { recursive: true });

const CASE = {
  caseTitle: 'The Cold Case of the Cocoa',
  crime: "Mrs. Claus's secret cocoa recipe was stolen from the Kitchen Vault.",
  location: 'Kitchen Vault',
  timeOfCrime: '11:47 PM',
  openingNarration: 'The snow fell like bad alibis. Somebody took the cocoa recipe, and the North Pole had gone colder than my coffee. Five elves, one vault, zero marshmallows.',
  initialClues: ['A mitten print on the vault door, size XS.', 'Glitter trail leading to the reindeer stables.', 'The sepia camera shows a blurry hat with a bell.'],
  suspects: [
    { id: 's1', name: 'Jingle McTwist', role: 'Head of Wrapping', emoji: '🎁', look: 'Tape on every finger', personality: 'Fast-talking and dramatic', alibi: 'Wrapping in Hall B', secret: 'Cannot tie a bow', observation: 'Saw Pepper near the vault at 11:40', tell: 'says "honestly"' },
    { id: 's2', name: 'Pepper Frostwhistle', role: 'Cocoa Taster', emoji: '☕', look: 'Marshmallow in her pocket', personality: 'Overly calm, too calm', alibi: 'Asleep in the dorm', secret: 'Prefers tea', observation: 'Heard bells in the hall', tell: 'hums' },
    { id: 's3', name: 'Blitzen', role: 'Reindeer, retired', emoji: '🦌', look: 'Sunglasses at night', personality: 'Speaks in riddles', alibi: 'Stables all night', secret: 'Afraid of heights', observation: 'Saw a glittery elf at 11:45', tell: 'snorts' },
    { id: 's4', name: 'Holly Sprockets', role: 'Toy Engineer', emoji: '🔧', look: 'Goggles, grease', personality: 'Nerdy and literal', alibi: 'Fixing the conveyor', secret: 'Broke the conveyor', observation: 'Camera went sepia at 11:30', tell: 'adjusts goggles' },
    { id: 's5', name: 'Nutmeg Snow', role: 'Mailroom Clerk', emoji: '✉️', look: 'Covered in stamps', personality: 'Gossipy', alibi: 'Sorting letters', secret: 'Reads the letters', observation: 'Pepper was not in the dorm at 11:30', tell: 'licks a stamp' },
  ],
  culpritId: 's2',
  motive: 'She wanted to replace cocoa with tea.',
  method: 'Used her taster badge to open the vault.',
  contradiction: 'Nutmeg saw that the dorm was empty at 11:30.',
};

function anthropicReply(text) {
  return { id: 'msg_mock', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text }], usage: { input_tokens: 1200, output_tokens: 600 } };
}

function mockText(system) {
  if (system.includes('game master')) return JSON.stringify(CASE);
  if (system.includes('Santa Claus delivering')) return 'Ho ho HOLD IT! Gather round, elves.\n\nOur detective saw through the marshmallows. Pepper Frostwhistle, you swapped the cocoa for TEA!\n\nChristmas is saved.';
  if (system.startsWith('You are Pepper')) return '*hums nervously* I was ASLEEP. In the dorm. The whole time. *hums louder*\n[NERVES:9]';
  return '*shrugs* I saw nothing, detective. Ask Pepper.\n[NERVES:3]';
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
};

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 900));

const browser = await chromium.launch();
const newCtx = async (opts) => { const c = await browser.newContext(opts); c.setDefaultTimeout(30000 * SLOW); c.setDefaultNavigationTimeout(30000 * SLOW); return c; };
try {
  // ---------------- desktop, Anthropic ----------------
  const ctx = await newCtx({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('fonts.g')) errors.push(m.text()); });

  const anthropicRequests = [];
  await page.route('https://api.anthropic.com/v1/messages', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    const body = req.postDataJSON();
    anthropicRequests.push({ headers: req.headers(), body });
    await new Promise((r) => setTimeout(r, 400));
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(anthropicReply(mockText(body.system))) });
  });

  await page.goto(BASE);
  await page.waitForSelector('.title-screen');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(SHOTS, '01-title.png') });
  check('title renders', await page.isVisible('text=Heist'));
  check('settings button asks for key', (await page.textContent('#providerLabel')).includes('Add API key'));

  await page.click('text=Open a new case');
  check('no key -> settings dialog opens', await page.isVisible('#settings[open]'));
  await page.fill('#apiKey', 'sk-ant-test-123');
  await page.screenshot({ path: join(SHOTS, '02-settings.png') });
  await page.click('#saveSettings');
  const cookies = await ctx.cookies();
  check('key stored in cookie', cookies.some((c) => c.name === 'npn_anthropic_key' && c.value.includes('sk-ant-test-123') && c.sameSite === 'Strict'));
  check('HUD shows provider + model', (await page.textContent('#providerLabel')).includes('claude-opus-5-5'));

  await page.click('text=Open a new case');
  await page.waitForSelector('.loading');
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, '03-loading.png') });
  await page.waitForSelector('.slam');
  await page.waitForTimeout(450);
  await page.screenshot({ path: join(SHOTS, '04-case-slam.png') });
  await page.waitForSelector('.board', { timeout: 10000 * SLOW });
  await page.waitForTimeout(3500);
  await page.screenshot({ path: join(SHOTS, '05-board.png'), fullPage: true });
  check('board shows 5 suspects', (await page.locator('.suspect-card').count()) === 5);
  check('case title shown', await page.isVisible('text=The Cold Case of the Cocoa'));
  check('prefetch: exactly one case-file call for save + open', anthropicRequests.filter((r) => r.body.system.includes('game master')).length === 1);

  const first = anthropicRequests[0];
  check('anthropic headers', first.headers['anthropic-version'] === '2026-10-21' && first.headers['anthropic-dangerous-direct-browser-access'] === 'true' && first.headers['x-api-key'] === 'sk-ant-test-123', JSON.stringify({ v: first.headers['anthropic-version'] }));
  check('anthropic body uses claude-opus-5-5 + effort + fallbacks', first.body.model === 'claude-opus-5-5' && first.body.output_config?.effort === 'low' && first.body.fallbacks === 'default');
  // 1200 in * $4/M + 600 out * $20/M = 0.0048 + 0.012 = 0.0168
  check('spend HUD = $0.017 after case call', (await page.textContent('#spendTotal')) === '$0.017', await page.textContent('#spendTotal'));

  // interrogate the culprit
  await page.locator('.suspect-card', { hasText: 'Pepper Frostwhistle' }).click();
  await page.waitForSelector('.interrogation');
  await page.waitForTimeout(500);
  await page.fill('.composer textarea', 'Where were you at 11:47?');
  await page.click('.composer .primary');
  await page.waitForSelector('.slam, .bubble.assistant:not(.typing-dots)', { timeout: 8000 * SLOW });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(SHOTS, '06-interrogation.png') });
  check('suspect replied without NERVES tag', !(await page.textContent('.chat-log')).includes('[NERVES'));
  check('nerves meter shows SWEATING', await page.isVisible('.profile >> text=SWEATING'));
  check('question counter decremented', (await page.textContent('.profile .q-chip')).includes('14/15'));

  // follow-up: history replays raw assistant content (thinking block preserved)
  await page.click('.quick .chip >> nth=1');
  await page.waitForTimeout(2500);
  const followUp = anthropicRequests.at(-1).body.messages;
  check('follow-up replays raw assistant blocks', followUp.length === 3 && Array.isArray(followUp[1].content) && followUp[1].content[0].type === 'thinking');

  // spend dropdown
  await page.click('#spendBtn');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, '07-spend-hud.png') });
  check('spend panel lists 3 calls', (await page.locator('.recent li').count()) === 3);
  await page.click('.profile h2'); // close panel

  // accuse
  await page.click('text=Back to the board');
  await page.waitForSelector('.board');
  await page.waitForTimeout(800);
  await page.click('.accuse-btn');
  await page.waitForSelector('.accuse');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(SHOTS, '08-lineup.png') });
  await page.locator('.lineup-card', { hasText: 'Pepper' }).click();
  await page.waitForSelector('.slam-red');
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, '09-jaccuse.png') });
  await page.waitForSelector('.result', { timeout: 15000 * SLOW });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: join(SHOTS, '10-result.png'), fullPage: true });
  check('correct accusation wins', await page.isVisible('text=Christmas is saved!'));
  check('truth panel names culprit', (await page.textContent('.truth')).includes('Pepper Frostwhistle'));
  check('no page/console errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  // ---------------- OpenAI path + wrong accusation ----------------
  const ctx2 = await newCtx({ viewport: { width: 1280, height: 800 } });
  const p2 = await ctx2.newPage();
  const errors2 = [];
  p2.on('pageerror', (e) => errors2.push(e.message));
  const openaiReqs = [];
  await p2.route('https://api.openai.com/v1/chat/completions', async (route) => {
    const body = route.request().postDataJSON();
    openaiReqs.push({ headers: route.request().headers(), body });
    const text = mockText(body.messages[0].content);
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ model: 'gpt-6.2-astra', choices: [{ message: { role: 'assistant', content: text } }], usage: { prompt_tokens: 1000, completion_tokens: 500 } }) });
  });
  await p2.goto(BASE);
  await p2.click('#settingsBtn');
  await p2.selectOption('#provider', 'openai');
  await p2.fill('#apiKey', 'sk-openai-test');
  await p2.click('#saveSettings');
  await p2.click('text=Open a new case');
  await p2.waitForSelector('.board', { timeout: 10000 * SLOW });
  check('openai: bearer auth + model', openaiReqs[0].headers.authorization === 'Bearer sk-openai-test' && openaiReqs[0].body.model === 'gpt-6.2-astra');
  // 1000*$8/M + 500*$40/M = 0.008 + 0.02 = 0.028
  check('openai: spend = $0.028', (await p2.textContent('#spendTotal')) === '$0.028', await p2.textContent('#spendTotal'));
  await p2.click('.accuse-btn');
  await p2.waitForSelector('.accuse');
  await p2.locator('.lineup-card', { hasText: 'Blitzen' }).click();
  await p2.waitForSelector('.result', { timeout: 15000 * SLOW });
  await p2.waitForTimeout(1500);
  check('wrong accusation loses', await p2.isVisible('text=The thief escaped'));
  check('openai: no page errors', errors2.length === 0, errors2.join(' | '));
  await ctx2.close();

  // ---------------- API error surfaces with evidence ----------------
  const ctx3 = await newCtx({ viewport: { width: 1280, height: 800 } });
  const p3 = await ctx3.newPage();
  await p3.route('https://api.anthropic.com/v1/messages', (route) => route.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }) }));
  await p3.goto(BASE);
  await p3.click('#settingsBtn');
  await p3.fill('#apiKey', 'sk-bad');
  await p3.click('#saveSettings');
  await p3.click('text=Open a new case');
  await p3.waitForSelector('.error', { timeout: 8000 * SLOW });
  await p3.screenshot({ path: join(SHOTS, '11-error.png') });
  check('401 shows a clear error', (await p3.textContent('.error-msg')).includes('rejected the API key (401)'));
  await ctx3.close();

  // ---------------- offline demo mode ----------------
  const ctxD = await newCtx({ viewport: { width: 1280, height: 800 } });
  const pD = await ctxD.newPage();
  await pD.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort()); // no screenshots here: keep these checks off the network
  const errorsD = [];
  let demoNetworkCalls = 0;
  pD.on('pageerror', (e) => errorsD.push(e.message));
  await pD.route(/api\.(anthropic|openai)\.com/, (route) => { demoNetworkCalls++; return route.abort(); });
  await pD.goto(`${BASE}/?demo`);
  await pD.click('text=Open a new case');
  await pD.waitForSelector('.board', { timeout: 15000 * SLOW });
  check('demo: board opens with no key', (await pD.locator('.suspect-card').count()) === 5);
  await pD.locator('.suspect-card').first().click();
  await pD.waitForSelector('.interrogation');
  await pD.click('.quick .chip >> nth=1');
  await pD.waitForSelector('.bubble.assistant:not(.typing-dots)', { timeout: 8000 * SLOW });
  await pD.waitForTimeout(2500);
  check('demo: suspect replies without NERVES tag leaking', !(await pD.textContent('.chat-log')).includes('NERVES'));
  await pD.click('text=Back to the board');
  await pD.waitForSelector('.board');
  await pD.click('.accuse-btn');
  await pD.waitForSelector('.accuse');
  await pD.locator('.lineup-card').nth(2).click();
  await pD.waitForSelector('.result', { timeout: 15000 * SLOW });
  check('demo: zero AI network calls', demoNetworkCalls === 0, String(demoNetworkCalls));
  check('demo: no page errors', errorsD.length === 0, errorsD.join(' | '));
  await ctxD.close();

  // ---------------- late reply lands on the right suspect ----------------
  const ctxL = await newCtx({ viewport: { width: 1280, height: 800 } });
  const pL = await ctxL.newPage();
  await pL.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort()); // no screenshots here: keep these checks off the network
  const errorsL = [];
  pL.on('pageerror', (e) => errorsL.push(e.message));
  await pL.route('https://api.anthropic.com/v1/messages', async (route) => {
    const body = route.request().postDataJSON();
    if (!body.system.includes('game master')) await new Promise((r) => setTimeout(r, 2500));
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(anthropicReply(mockText(body.system))) });
  });
  await pL.goto(BASE);
  await pL.click('#settingsBtn');
  await pL.fill('#apiKey', 'sk-ant-test');
  await pL.click('#saveSettings');
  await pL.click('text=Open a new case');
  await pL.waitForSelector('.board', { timeout: 10000 * SLOW });
  await pL.waitForTimeout(800);
  await pL.locator('.suspect-card', { hasText: 'Pepper' }).click();
  await pL.waitForSelector('.interrogation');
  await pL.fill('.composer textarea', 'Where were you?');
  await pL.click('.composer .primary');
  await pL.waitForTimeout(300);
  await pL.click('text=Back to the board');
  await pL.waitForSelector('.board');
  await pL.waitForTimeout(700);
  await pL.locator('.suspect-card', { hasText: 'Jingle' }).click();
  await pL.waitForSelector('.interrogation');
  await pL.waitForTimeout(3000);
  check('late reply: other suspect profile untouched', (await pL.textContent('.profile .nerves-label')).includes('0/10'), await pL.textContent('.profile .nerves-label'));
  await pL.click('text=Back to the board');
  await pL.waitForSelector('.board');
  await pL.waitForTimeout(700);
  check('late reply: recorded on the right suspect card', (await pL.locator('.suspect-card', { hasText: 'Pepper' }).textContent()).includes('9/10'));
  await pL.locator('.suspect-card', { hasText: 'Pepper' }).click();
  await pL.waitForSelector('.interrogation');
  await pL.waitForTimeout(800);
  check('late reply: shown when the suspect is re-opened', (await pL.textContent('.chat-log')).includes('ASLEEP'));
  check('late reply: no page errors', errorsL.length === 0, errorsL.join(' | '));
  await ctxL.close();

  // ---------------- streamed suspect reply (real SSE body) ----------------
  const ctxS = await newCtx({ viewport: { width: 1280, height: 800 } });
  const pS = await ctxS.newPage();
  await pS.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort()); // no screenshots here: keep these checks off the network
  const errorsS = [];
  pS.on('pageerror', (e) => errorsS.push(e.message));
  const sse = (text) => {
    const ev = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const parts = text.match(/.{1,7}/gs);
    return ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], usage: { input_tokens: 900, output_tokens: 1 } } })
      + ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
      + parts.map((t) => ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: t } })).join('')
      + ev('content_block_stop', { index: 0 })
      + ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 60 } })
      + ev('message_stop', {});
  };
  let streamReqs = 0;
  await pS.route('https://api.anthropic.com/v1/messages', (route) => {
    const body = route.request().postDataJSON();
    if (body.stream) {
      streamReqs++;
      return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'text/event-stream', body: sse('Streamed alibi: I was polishing bells all night, ask anyone. [NERVES:6]') });
    }
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(anthropicReply(mockText(body.system))) });
  });
  await pS.goto(BASE);
  await pS.click('#settingsBtn');
  await pS.fill('#apiKey', 'sk-ant-test');
  await pS.click('#saveSettings');
  await pS.click('text=Open a new case');
  await pS.waitForSelector('.board', { timeout: 10000 * SLOW });
  await pS.waitForTimeout(800);
  await pS.locator('.suspect-card').first().click();
  await pS.waitForSelector('.interrogation');
  await pS.fill('.composer textarea', 'Where were you?');
  await pS.click('.composer .primary');
  await pS.waitForFunction(() => document.querySelector('.chat-log').textContent.includes('ask anyone.'), null, { timeout: 8000 * SLOW });
  const logText = await pS.textContent('.chat-log');
  check('stream: suspect call sent with stream:true', streamReqs === 1, String(streamReqs));
  check('stream: reply rendered, tag hidden', logText.includes('polishing bells') && !logText.includes('NERVES'));
  check('stream: nerves updated from streamed tag', (await pS.textContent('.profile .nerves-label')).includes('6/10'));
  check('stream: spend recorded', (await pS.textContent('#spendTotal')) !== '$0.0000');
  check('stream: no page errors', errorsS.length === 0, errorsS.join(' | '));
  await ctxS.close();

  // ---------------- model switch invalidates the prepared case ----------------
  const ctxM = await newCtx({ viewport: { width: 1280, height: 800 } });
  const pM = await ctxM.newPage();
  await pM.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort()); // no screenshots here: keep these checks off the network
  const caseModels = [];
  await pM.route('https://api.anthropic.com/v1/messages', (route) => {
    const body = route.request().postDataJSON();
    if (body.system.includes('game master')) caseModels.push(body.model);
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(anthropicReply(mockText(body.system))) });
  });
  await pM.goto(BASE);
  await pM.click('#settingsBtn');
  await pM.fill('#apiKey', 'sk-ant-test');
  await pM.click('#saveSettings');
  await pM.waitForTimeout(600);
  await pM.click('#settingsBtn');
  await pM.selectOption('#model', 'claude-haiku-5-5');
  await pM.click('#saveSettings');
  await pM.waitForTimeout(600);
  await pM.click('text=Open a new case');
  await pM.waitForSelector('.board', { timeout: 10000 * SLOW });
  check('model switch: next case uses the new model', caseModels.at(-1) === 'claude-haiku-5-5' && caseModels.length === 2, caseModels.join(','));
  await ctxM.close();

  // ---------------- mobile ----------------
  const ctx4 = await newCtx({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p4 = await ctx4.newPage();
  await p4.route('https://api.anthropic.com/v1/messages', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(anthropicReply(mockText(route.request().postDataJSON().system))) }));
  await p4.goto(BASE);
  await p4.waitForTimeout(1000);
  await p4.screenshot({ path: join(SHOTS, '12-mobile-title.png') });
  const overflow = () => p4.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('mobile title: no horizontal scroll', (await overflow()) <= 0, String(await overflow()));
  await p4.click('#settingsBtn');
  await p4.fill('#apiKey', 'sk-ant-test');
  await p4.click('#saveSettings');
  await p4.click('text=Open a new case');
  await p4.waitForSelector('.board', { timeout: 10000 * SLOW });
  await p4.waitForTimeout(3000);
  await p4.screenshot({ path: join(SHOTS, '13-mobile-board.png'), fullPage: true });
  check('mobile board: no horizontal scroll', (await overflow()) <= 0, String(await overflow()));
  await p4.locator('.suspect-card').first().click();
  await p4.waitForSelector('.interrogation');
  await p4.fill('.composer textarea', 'What did you see?');
  await p4.click('.composer .primary');
  await p4.waitForTimeout(2500);
  await p4.screenshot({ path: join(SHOTS, '14-mobile-interrogation.png') });
  check('mobile interrogation: no horizontal scroll', (await overflow()) <= 0, String(await overflow()));
  await ctx4.close();
} finally {
  await browser.close();
  server.kill();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
