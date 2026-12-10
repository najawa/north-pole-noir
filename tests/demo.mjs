// Offline test for demo mode: no network, no key, no browser.
// Run: node tests/demo.mjs
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.location = { search: '' };
globalThis.fetch = () => { throw new Error('demo mode must not touch the network'); };

const { DEMO_CASE, demoChat, isDemoMode } = await import('../js/demo.js');
const { CASE_SYSTEM, REVEAL_SYSTEM, caseRequest, parseCase, revealRequest, splitNerves, suspectSystem } = await import('../js/prompts.js');

let passed = 0;
const check = (name, fn) => Promise.resolve(fn()).then(() => { passed++; console.log(`  ok  ${name}`); });
const words = (t) => t.trim().split(/\s+/).length;
const FAST = { delayMs: 0 };

// --- isDemoMode ---
await check('isDemoMode false by default', () => assert.equal(isDemoMode(), false));
await check('isDemoMode true with ?demo', () => { location.search = '?demo'; assert.equal(isDemoMode(), true); location.search = ''; });
await check('isDemoMode true with localStorage npn.demo=1', () => { localStorage.setItem('npn.demo', '1'); assert.equal(isDemoMode(), true); localStorage.removeItem('npn.demo'); });
await check('isDemoMode survives throwing storage', () => {
  const saved = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => { throw new Error('blocked'); } };
  assert.equal(isDemoMode(), false);
  globalThis.localStorage = saved;
});

// --- case file ---
let c;
await check('case request returns DEMO_CASE JSON that parseCase accepts (default delay 600-1400ms)', async () => {
  const t0 = Date.now();
  const res = await demoChat({ system: CASE_SYSTEM, messages: [{ role: 'user', text: caseRequest() }], maxTokens: 12000, effort: 'medium', purpose: 'case file' });
  const dt = Date.now() - t0;
  assert.ok(dt >= 590 && dt <= 1500, `delay ${dt}ms`);
  assert.deepEqual(
    { raw: res.raw, model: res.model, provider: res.provider, cost: res.cost, inTokens: res.inTokens, outTokens: res.outTokens, cacheRead: res.cacheRead },
    { raw: null, model: 'demo', provider: 'demo', cost: 0, inTokens: 0, outTokens: 0, cacheRead: 0 });
  c = parseCase(res.text);
  assert.equal(c.suspects.length, 5);
  assert.deepEqual(c.suspects.map((s) => s.id), ['s1', 's2', 's3', 's4', 's5']);
  assert.equal(c.initialClues.length, 3);
  assert.equal(c.culpritId, 's3');
  for (const k of ['caseTitle', 'crime', 'location', 'timeOfCrime', 'openingNarration', 'motive', 'method', 'contradiction']) assert.ok(c[k], k);
  for (const s of c.suspects) for (const k of ['name', 'role', 'emoji', 'look', 'personality', 'alibi', 'secret', 'observation', 'tell']) assert.ok(s[k], `${s.id}.${k}`);
});
await check('no em or en dashes in demo text', () => assert.ok(!/[–—]/.test(JSON.stringify(DEMO_CASE))));

// --- interrogations ---
const SCRIPT = [
  `Where exactly were you at ${DEMO_CASE.timeOfCrime}?`,
  'What did you see tonight?',
  'Who do you think did it?',
  "I know you're hiding something.",
  "I know you're hiding something.",
  'What were you doing at karaoke?',
  'Where were you when the lights went out?',
  'Do you like reindeer?',
  'Tell me a joke.',
];
async function interrogate(s, questions) {
  const history = [];
  const log = [];
  for (const q of questions) {
    history.push({ role: 'user', text: q });
    const res = await demoChat({ system: suspectSystem(c, s), messages: history, maxTokens: 4000, effort: 'low', purpose: `interrogate ${s.name}`, ...FAST });
    assert.match(res.text, /\n\[NERVES:\d+\]$/, `${s.name}: tag on final line`);
    const { reply, nerves } = splitNerves(res.text);
    assert.ok(Number.isInteger(nerves) && nerves >= 0 && nerves <= 10, `${s.name}: nerves ${nerves}`);
    assert.ok(reply.length > 10 && words(reply) <= 70, `${s.name}: reply length ${words(reply)} words`);
    assert.ok(!/[–—]/.test(reply), `${s.name}: dash in reply`);
    history.push({ role: 'assistant', text: res.text, raw: res.raw, provider: res.provider });
    log.push({ q, reply, nerves });
  }
  return log;
}

for (const s of DEMO_CASE.suspects) {
  await check(`interrogate ${s.name} (${SCRIPT.length} questions)`, async () => {
    const log = await interrogate(c.suspects.find((x) => x.id === s.id), SCRIPT);
    const replies = log.map((l) => l.reply);
    assert.notEqual(replies[3], replies[4], 'second secret push should differ (escalation)');
    assert.notEqual(replies[7], replies[8], 'fallback pool should vary');
    console.log(`      nerves: ${log.map((l) => l.nerves).join(' ')}`);
  });
}

await check('culprit climbs to 9-10 when confronted with the contradiction', async () => {
  const sprocket = c.suspects.find((s) => s.id === c.culpritId);
  const log = await interrogate(sprocket, [
    `Where exactly were you at ${DEMO_CASE.timeOfCrime}?`,
    'The power was out at 11:44. How were you singing?',
    'DJ Jingles says the stage was empty and your slot was skipped.',
    'Pip saw you going down to the basement breaker at 11:43.',
    'Then explain the cocoa on your boots and the red flashlight.',
  ]);
  const n = log.map((l) => l.nerves);
  console.log(`      nerves: ${n.join(' ')}`);
  assert.ok(n[0] <= 4, 'calm on the alibi');
  assert.deepEqual(n.slice(2), [8, 9, 10]);
  assert.ok(log.every((l) => !/\bI (did it|stole)\b/i.test(l.reply)), 'never fully confesses');
});

await check('innocents stay below 8 on the evidence questions', async () => {
  for (const s of c.suspects.filter((x) => x.id !== c.culpritId)) {
    const log = await interrogate(s, ['Was the stage empty when the lights went out?', 'Tell me about the basement breaker.']);
    assert.ok(log.every((l) => l.nerves < 8), `${s.name}: ${log.map((l) => l.nerves)}`);
  }
});

// --- reveals ---
for (const id of ['s3', 's1', 's2', 's4', 's5']) {
  await check(`reveal when accusing ${id}`, async () => {
    const accused = c.suspects.find((s) => s.id === id);
    const res = await demoChat({ system: REVEAL_SYSTEM, messages: [{ role: 'user', text: revealRequest(c, id, 7) }], maxTokens: 4000, effort: 'low', purpose: 'final reveal', ...FAST });
    const w = words(res.text);
    assert.ok(w >= 120 && w <= 160, `${w} words`);
    assert.ok(res.text.includes('7 questions'), 'question count used');
    assert.ok(!/[–—]/.test(res.text), 'no dashes');
    if (id === c.culpritId) assert.match(res.text, /Christmas is saved/);
    else assert.ok(res.text.includes(accused.name) && res.text.includes('Sergeant Sprocket'), 'names accused and real culprit');
    console.log(`      ${w} words`);
  });
}

await check('unknown system prompt rejects', () => assert.rejects(demoChat({ system: 'hello', messages: [], ...FAST })));

console.log(`\n${passed} checks passed`);
