// Fast unit tests for the pure logic (no browser, no network, no npm).
// Usage: node --test tests/unit.mjs
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { installBrowserStubs, stubFetch } from './helpers/browser-stubs.mjs';

installBrowserStubs();
const prompts = await import('../js/prompts.js');
const ai = await import('../js/ai.js');
const store = await import('../js/store.js');
const { money } = await import('../js/dom.js');

const { parseCase, splitNerves, caseRequest, suspectSystem, revealRequest } = prompts;
const { chat, activeModel, AIError, PROVIDERS } = ai;

// ---------- fixtures ----------
const suspect = (id, name, extra = {}) => ({
  id, name, role: `${name}'s job`, emoji: '🎅', look: 'look', personality: 'quirky',
  alibi: `${name} alibi`, secret: `${name} secret`, observation: `${name} saw`, tell: `${name} tell`, ...extra,
});
const baseCase = (over = {}) => ({
  caseTitle: 'The Cold Cocoa',
  crime: 'The cocoa recipe was stolen.',
  location: 'Kitchen Vault',
  timeOfCrime: '11:47 PM',
  openingNarration: 'Snow fell.',
  initialClues: ['a', 'b', 'c'],
  suspects: [suspect('a1', 'Jingle'), suspect('a2', 'Tinsel'), suspect('a3', 'Sprocket'), suspect('a4', 'Holly'), suspect('a5', 'Pip')],
  culpritId: 'a3',
  motive: 'MOTIVE-X',
  method: 'METHOD-Y',
  contradiction: 'CONTRADICTION-Z',
  ...over,
});
const json = (o) => JSON.stringify(o);

// =====================================================================
describe('prompts.parseCase', () => {
  test('plain JSON', () => {
    const c = parseCase(json(baseCase()));
    assert.equal(c.caseTitle, 'The Cold Cocoa');
    assert.equal(c.suspects.length, 5);
  });

  test('JSON inside ```json fences', () => {
    const c = parseCase('```json\n' + json(baseCase()) + '\n```');
    assert.equal(c.suspects.length, 5);
  });

  test('leading and trailing prose', () => {
    const c = parseCase('Here is your case!\n' + json(baseCase()) + '\nEnjoy, detective.');
    assert.equal(c.location, 'Kitchen Vault');
  });

  test('ids are renumbered s1.. and origId is kept', () => {
    const c = parseCase(json(baseCase()));
    assert.deepEqual(c.suspects.map((s) => s.id), ['s1', 's2', 's3', 's4', 's5']);
    assert.deepEqual(c.suspects.map((s) => s.origId), ['a1', 'a2', 'a3', 'a4', 'a5']);
  });

  test('culpritId referencing the original id is remapped', () => {
    const c = parseCase(json(baseCase({ culpritId: 'a3' })));
    assert.equal(c.culpritId, 's3');
    assert.equal(c.suspects.find((s) => s.id === c.culpritId).name, 'Sprocket');
  });

  test('culpritId given as a name', () => {
    const c = parseCase(json(baseCase({ culpritId: 'Holly' })));
    assert.equal(c.culpritId, 's4');
  });

  test('fewer than 3 suspects throws', () => {
    const c = baseCase({ suspects: [suspect('a1', 'A'), suspect('a2', 'B')], culpritId: 'a1' });
    assert.throws(() => parseCase(json(c)), /missing suspects/);
  });

  test('suspects not an array throws', () => {
    assert.throws(() => parseCase(json(baseCase({ suspects: 'nope' }))), /missing suspects/);
  });

  test('missing culprit throws', () => {
    assert.throws(() => parseCase(json(baseCase({ culpritId: 'nobody' }))), /forgot who did it/);
    const noField = baseCase();
    delete noField.culpritId;
    assert.throws(() => parseCase(json(noField)), /forgot who did it/);
  });

  test('more than 6 suspects is truncated to 6', () => {
    const many = Array.from({ length: 8 }, (_, i) => suspect(`x${i}`, `Elf${i}`));
    const c = parseCase(json(baseCase({ suspects: many, culpritId: 'x1' })));
    assert.equal(c.suspects.length, 6);
    assert.equal(c.suspects.at(-1).id, 's6');
    assert.equal(c.culpritId, 's2');
  });

  test('no braces at all throws the friendly error', () => {
    assert.throws(() => parseCase('Sorry, I cannot do that.'), /unreadable/);
  });

  test('missing initialClues defaults to []', () => {
    const c = baseCase();
    delete c.initialClues;
    assert.deepEqual(parseCase(json(c)).initialClues, []);
  });

  test('malformed JSON throws the friendly "unreadable" error (game.js shows err.message to the player)',
    { todo: 'bug: prompts.js:103 JSON.parse SyntaxError escapes raw, e.g. "Unexpected token ..."' },
    () => {
      assert.throws(() => parseCase('{"caseTitle": "x", oops}'), /unreadable/);
    });

  test('truncating to 6 suspects never drops the culprit',
    { todo: 'bug: prompts.js:105 slice(0, 6) can cut the culprit, then line 107 throws "forgot who did it"' },
    () => {
      const many = Array.from({ length: 8 }, (_, i) => suspect(`x${i}`, `Elf${i}`));
      const c = parseCase(json(baseCase({ suspects: many, culpritId: 'x7' })));
      assert.equal(c.suspects.length, 6);
      assert.equal(c.suspects.find((s) => s.id === c.culpritId).name, 'Elf7');
    });
});

// =====================================================================
describe('prompts.splitNerves', () => {
  test('[NERVES:7]', () => {
    assert.deepEqual(splitNerves('I was at karaoke!\n[NERVES:7]'), { reply: 'I was at karaoke!', nerves: 7 });
  });
  test('[NERVES: 7 ] with spaces', () => {
    assert.deepEqual(splitNerves('Hmm. [NERVES: 7 ]'), { reply: 'Hmm.', nerves: 7 });
  });
  test('lowercase tag', () => {
    assert.deepEqual(splitNerves('ok [nerves:3]'), { reply: 'ok', nerves: 3 });
  });
  test('missing tag gives null nerves and untouched reply', () => {
    assert.deepEqual(splitNerves('  just words  '), { reply: 'just words', nerves: null });
  });
  test('out of range clamps to 10', () => {
    assert.equal(splitNerves('eek [NERVES:12]').nerves, 10);
  });
  test('0 stays 0', () => {
    assert.equal(splitNerves('calm [NERVES:0]').nerves, 0);
  });
  test('tag mid-text is removed and parsed', () => {
    const r = splitNerves('I was *sweats* [NERVES:8] at the workshop.');
    assert.equal(r.nerves, 8);
    assert.ok(!r.reply.includes('NERVES'));
    assert.match(r.reply, /^I was \*sweats\*\s+at the workshop\.$/);
  });
  test('unparseable tag is still stripped from the reply', () => {
    assert.deepEqual(splitNerves('hi [NERVES:n]'), { reply: 'hi', nerves: null });
  });
  test('several tags: the final one wins (prompt says "End EVERY reply with a final line")',
    { todo: 'bug: prompts.js:117 String.match returns the FIRST tag, not the final one' },
    () => {
      assert.equal(splitNerves('Earlier I was [NERVES:2] calm.\n[NERVES:9]').nerves, 9);
    });
});

// =====================================================================
describe('prompts request builders', () => {
  test('caseRequest asks for JSON with 5 suspects and a culpritId', () => {
    const r = caseRequest();
    assert.match(r, /Exactly 5 suspects/);
    assert.match(r, /"culpritId"/);
    assert.match(r, /"suspects"/);
    assert.match(r, /Stolen item: .+/);
  });

  test('suspectSystem for the culprit includes guilt, tell and contradiction', () => {
    const c = parseCase(json(baseCase()));
    const culprit = c.suspects.find((s) => s.id === c.culpritId);
    const p = suspectSystem(c, culprit);
    assert.match(p, /You ARE the thief/);
    assert.ok(p.includes('MOTIVE-X') && p.includes('METHOD-Y') && p.includes('CONTRADICTION-Z'));
    assert.ok(p.includes(`"${culprit.tell}"`));
    assert.ok(!p.includes('INNOCENT'));
  });

  test('suspectSystem for an innocent omits guilt facts', () => {
    const c = parseCase(json(baseCase()));
    const inn = c.suspects[0];
    const p = suspectSystem(c, inn);
    assert.match(p, /You are INNOCENT/);
    for (const secret of ['You ARE the thief', 'MOTIVE-X', 'METHOD-Y', 'CONTRADICTION-Z']) assert.ok(!p.includes(secret), secret);
  });

  test('suspectSystem lists other suspects but not self, plus key facts', () => {
    const c = parseCase(json(baseCase()));
    const s = c.suspects[1];
    const p = suspectSystem(c, s);
    const others = p.match(/Other suspects: (.*)\./)[1];
    assert.ok(!others.includes(s.name));
    for (const o of c.suspects.filter((x) => x !== s)) assert.ok(others.includes(`${o.name} (${o.role})`));
    assert.ok(p.startsWith(`You are ${s.name}, ${s.role}`));
    for (const f of [c.crime, c.location, c.timeOfCrime, s.alibi, s.secret, s.observation]) assert.ok(p.includes(f), f);
    assert.match(p, /NERVES/);
  });

  test('revealRequest RIGHT wording', () => {
    const c = parseCase(json(baseCase()));
    const r = revealRequest(c, c.culpritId, 7);
    assert.match(r, /The detective was RIGHT\./);
    assert.match(r, /after 7 questions/);
    assert.ok(r.includes('True culprit: Sprocket'));
  });

  test('revealRequest WRONG wording clears the accused with their secret', () => {
    const c = parseCase(json(baseCase()));
    const r = revealRequest(c, 's1', 15);
    assert.match(r, /The detective was WRONG\./);
    assert.match(r, /accused Jingle/);
    assert.ok(r.includes('Jingle secret'));
    assert.ok(r.includes('True culprit: Sprocket'));
  });
});

// =====================================================================
const settingsKey = 'npn.settings';
const setSettings = (s) => localStorage.setItem(settingsKey, JSON.stringify(s));
const ledger = () => store.loadSpend().calls;

describe('ai.activeModel', () => {
  beforeEach(installBrowserStubs);

  test('defaults to Anthropic Opus', () => {
    assert.equal(activeModel().id, 'claude-opus-5-5');
  });
  test('each listed model of each provider resolves to itself', () => {
    for (const [provider, { models }] of Object.entries(PROVIDERS)) {
      for (const m of models) {
        const s = { ...store.DEFAULT_SETTINGS, provider, model: { ...store.DEFAULT_SETTINGS.model, [provider]: m.id } };
        assert.deepEqual(activeModel(s), m);
      }
    }
  });
  test('OpenAI default', () => {
    setSettings({ provider: 'openai' });
    assert.equal(activeModel().id, 'gpt-6.2-astra');
  });
  test('unknown model id falls back to the provider\'s first model', () => {
    setSettings({ provider: 'openai', model: { openai: 'gpt-retired' } });
    assert.equal(activeModel().id, 'gpt-6.2-astra');
  });
  test('custom model coerces prices to numbers', () => {
    setSettings({ provider: 'anthropic', model: { anthropic: 'custom' }, custom: { id: 'my-model', inPrice: '3', outPrice: 'abc' } });
    assert.deepEqual(activeModel(), { id: 'my-model', inPrice: 3, outPrice: 0 });
  });
});

// ---------- chat() ----------
const anthropicOK = (usage, extra = {}) => ({
  status: 200,
  body: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Hello detective.' }], stop_reason: 'end_turn', usage, ...extra },
});
const openaiOK = (usage, extra = {}) => ({
  status: 200,
  body: { model: 'gpt-6.2-astra', choices: [{ message: { content: 'Hi.' } }], usage, ...extra },
});
const opts = { system: 'SYS', messages: [{ role: 'user', text: 'Where were you?' }], maxTokens: 300, purpose: 'question' };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} != ${b}`);

describe('ai.chat (Anthropic)', () => {
  beforeEach(() => {
    installBrowserStubs();
    store.setKey('anthropic', 'sk-ant-test');
  });

  test('cost = (input+cache_creation)*in + cache_read*in*0.1 + output*out per 1M', async () => {
    const calls = stubFetch(anthropicOK({ input_tokens: 1000, cache_creation_input_tokens: 2000, cache_read_input_tokens: 10000, output_tokens: 500 }));
    const out = await chat(opts);
    close(out.cost, ((1000 + 2000) * 4 + 10000 * 4 * 0.1 + 500 * 20) / 1e6); // Opus: 4 / 20
    assert.equal(out.text, 'Hello detective.');
    assert.equal(out.provider, 'anthropic');
    assert.equal(calls[0].url, 'https://api.anthropic.com/v1/messages');
    assert.equal(calls[0].headers['x-api-key'], 'sk-ant-test');
    assert.equal(calls[0].body.fallbacks, 'default');
    assert.equal(calls[0].headers['anthropic-beta'], 'server-side-fallback-2026-07-01');
    const [entry] = ledger();
    assert.equal(entry.inTokens, 13000); // input + cache_creation + cache_read
    assert.equal(entry.outTokens, 500);
    assert.equal(entry.purpose, 'question');
    close(entry.cost, out.cost);
  });

  test('records spend and dispatches a "spend" event on window', async () => {
    stubFetch(anthropicOK({ input_tokens: 1, output_tokens: 1 }));
    let detail = null;
    window.addEventListener('spend', (e) => { detail = e.detail; });
    await chat(opts);
    assert.equal(detail.calls.length, 1);
  });

  test('uses fallback model pricing when the response model differs', async () => {
    stubFetch(anthropicOK({ input_tokens: 1_000_000, output_tokens: 1_000_000 }, { model: 'claude-sonnet-5-5' }));
    const out = await chat(opts);
    close(out.cost, 2 + 10); // Sonnet prices, not Opus (4 + 20)
    assert.equal(out.model, 'claude-sonnet-5-5');
    assert.equal(ledger()[0].model, 'claude-sonnet-5-5');
  });

  test('unknown response model falls back to the chosen model price', async () => {
    stubFetch(anthropicOK({ input_tokens: 1_000_000, output_tokens: 0 }, { model: 'claude-opus-5-5-20261101' }));
    close((await chat(opts)).cost, 4);
  });

  test('Haiku is not sent the fallback beta', async () => {
    setSettings({ model: { anthropic: 'claude-haiku-5-5' } });
    const calls = stubFetch(anthropicOK({ input_tokens: 1, output_tokens: 1 }, { model: 'claude-haiku-5-5' }));
    await chat(opts);
    assert.equal(calls[0].body.fallbacks, undefined);
    assert.equal(calls[0].headers['anthropic-beta'], undefined);
  });

  test('custom model pricing', async () => {
    setSettings({ model: { anthropic: 'custom' }, custom: { id: 'claude-x', inPrice: 1, outPrice: 5 } });
    const calls = stubFetch(anthropicOK({ input_tokens: 2_000_000, output_tokens: 1_000_000 }, { model: 'claude-x' }));
    close((await chat(opts)).cost, 2 + 5);
    assert.equal(calls[0].body.model, 'claude-x');
  });

  test('refusal throws AIError', async () => {
    stubFetch(anthropicOK({ input_tokens: 10, output_tokens: 2 }, { stop_reason: 'refusal', content: [] }));
    await assert.rejects(chat(opts), (e) => e instanceof AIError && /declined/.test(e.message));
  });

  test('refusal is still billed, so it is recorded in the spend ledger',
    { todo: 'bug: ai.js:89 refusal throws before chat() reaches recordSpend (ai.js:142), so billed tokens are not counted' },
    async () => {
      stubFetch(anthropicOK({ input_tokens: 10, output_tokens: 2 }, { stop_reason: 'refusal', content: [] }));
      await chat(opts).catch(() => {});
      assert.equal(ledger().length, 1);
    });

  test('401 message', async () => {
    stubFetch({ status: 401, body: { error: { message: 'invalid x-api-key' } } });
    await assert.rejects(chat(opts), (e) => e instanceof AIError && /Anthropic rejected the API key \(401\)/.test(e.message));
    assert.equal(ledger().length, 0);
  });

  test('429 message includes provider detail', async () => {
    stubFetch({ status: 429, body: { error: { message: 'slow down' } } });
    await assert.rejects(chat(opts), /Rate limited \(429\).*slow down/);
  });

  test('404 and generic errors', async () => {
    stubFetch({ status: 404, body: { error: { message: 'model: nope' } } });
    await assert.rejects(chat(opts), /Model not found \(404\): model: nope/);
    stubFetch({ status: 500, body: {} });
    await assert.rejects(chat(opts), /Anthropic error 500: unknown error/);
  });

  test('network failure becomes a friendly AIError', async () => {
    stubFetch(new TypeError('Failed to fetch'));
    await assert.rejects(chat(opts), (e) => e instanceof AIError && /Couldn't reach.*Failed to fetch/.test(e.message));
  });

  test('400 mentioning fallback retries once without fallbacks', async () => {
    const calls = stubFetch(
      { status: 400, body: { error: { message: 'fallbacks: unknown field' } } },
      anthropicOK({ input_tokens: 1, output_tokens: 1 }),
    );
    const out = await chat(opts);
    assert.equal(out.text, 'Hello detective.');
    assert.equal(calls.length, 2);
    assert.equal(calls[0].body.fallbacks, 'default');
    assert.equal(calls[1].body.fallbacks, undefined);
    assert.equal(calls[1].headers['anthropic-beta'], undefined);
  });

  test('400 not about fallback does not retry', async () => {
    const calls = stubFetch({ status: 400, body: { error: { message: 'max_tokens too large' } } });
    await assert.rejects(chat(opts), /Anthropic error 400: max_tokens too large/);
    assert.equal(calls.length, 1);
  });

  test('replays raw content blocks for prior Anthropic assistant turns', async () => {
    const raw = [{ type: 'thinking', thinking: '...' }, { type: 'text', text: 'prev' }];
    const calls = stubFetch(anthropicOK({ input_tokens: 1, output_tokens: 1 }));
    await chat({ ...opts, messages: [{ role: 'user', text: 'q' }, { role: 'assistant', text: 'prev', raw, provider: 'anthropic' }, { role: 'user', text: 'q2' }] });
    assert.deepEqual(calls[0].body.messages[1].content, raw);
    assert.equal(calls[0].body.messages[0].content, 'q');
  });

  test('empty text throws after recording spend', async () => {
    stubFetch(anthropicOK({ input_tokens: 5, output_tokens: 0 }, { content: [{ type: 'text', text: '   ' }] }));
    await assert.rejects(chat(opts), (e) => e instanceof AIError && /empty reply/.test(e.message));
    assert.equal(ledger().length, 1);
  });

  test('no key throws before any fetch', async () => {
    store.forgetKey('anthropic');
    const calls = stubFetch();
    await assert.rejects(chat(opts), /No API key yet/);
    assert.equal(calls.length, 0);
  });

  test('custom model with no id throws', async () => {
    setSettings({ model: { anthropic: 'custom' }, custom: { id: '' } });
    await assert.rejects(chat(opts), /No model selected/);
  });
});

describe('ai.chat (OpenAI)', () => {
  beforeEach(() => {
    installBrowserStubs();
    setSettings({ provider: 'openai' });
    store.setKey('openai', 'sk-oai-test');
  });

  test('cached_tokens are split out of prompt_tokens and billed at 10%', async () => {
    const calls = stubFetch(openaiOK({ prompt_tokens: 10000, completion_tokens: 500, prompt_tokens_details: { cached_tokens: 4000 } }));
    const out = await chat(opts);
    close(out.cost, (6000 * 8 + 4000 * 8 * 0.1 + 500 * 40) / 1e6); // Astra: 8 / 40
    assert.equal(out.inTokens, 6000);
    assert.equal(out.cacheRead, 4000);
    assert.equal(ledger()[0].inTokens, 10000);
    assert.equal(calls[0].url, 'https://api.openai.com/v1/chat/completions');
    assert.equal(calls[0].headers.authorization, 'Bearer sk-oai-test');
    assert.deepEqual(calls[0].body.messages[0], { role: 'system', content: 'SYS' });
    assert.equal(calls[0].body.max_completion_tokens, 300);
  });

  test('missing prompt_tokens_details means no cache', async () => {
    stubFetch(openaiOK({ prompt_tokens: 1_000_000, completion_tokens: 0 }));
    const out = await chat(opts);
    assert.equal(out.cacheRead, 0);
    close(out.cost, 8);
  });

  test('401 message names OpenAI', async () => {
    stubFetch({ status: 401, body: { error: { message: 'Incorrect API key' } } });
    await assert.rejects(chat(opts), /OpenAI rejected the API key \(401\)/);
  });

  test('empty content throws', async () => {
    stubFetch(openaiOK({ prompt_tokens: 1, completion_tokens: 0 }, { choices: [{ message: { content: null } }] }));
    await assert.rejects(chat(opts), /empty reply/);
  });
});

// =====================================================================
describe('store', () => {
  beforeEach(installBrowserStubs);

  test('loadSettings returns defaults when nothing saved', () => {
    assert.deepEqual(store.loadSettings(), {
      provider: 'anthropic',
      model: { anthropic: 'claude-opus-5-5', openai: 'gpt-6.2-astra' },
      custom: { id: '', inPrice: 1, outPrice: 5 },
    });
  });

  test('loadSettings deep-merges partial saved settings', () => {
    setSettings({ provider: 'openai', model: { openai: 'gpt-5-nano' }, custom: { id: 'm' } });
    assert.deepEqual(store.loadSettings(), {
      provider: 'openai',
      model: { anthropic: 'claude-opus-5-5', openai: 'gpt-5-nano' },
      custom: { id: 'm', inPrice: 1, outPrice: 5 },
    });
  });

  test('corrupt settings JSON falls back to defaults', () => {
    localStorage.setItem(settingsKey, '{not json');
    assert.equal(store.loadSettings().provider, 'anthropic');
  });

  test('saveSettings round-trips and does not mutate DEFAULT_SETTINGS', () => {
    const s = store.loadSettings();
    s.model.anthropic = 'claude-haiku-5-5';
    store.saveSettings(s);
    assert.equal(store.loadSettings().model.anthropic, 'claude-haiku-5-5');
    assert.equal(store.DEFAULT_SETTINGS.model.anthropic, 'claude-opus-5-5');
  });

  test('spend ledger keeps only the last 500 entries', () => {
    for (let i = 0; i < 505; i++) store.recordSpend({ cost: i });
    const calls = ledger();
    assert.equal(calls.length, 500);
    assert.equal(calls[0].cost, 5);
    assert.equal(calls.at(-1).cost, 504);
    assert.equal(typeof calls[0].at, 'number');
  });

  test('resetSpend empties the ledger and dispatches spend', () => {
    store.recordSpend({ cost: 1 });
    let detail = null;
    window.addEventListener('spend', (e) => { detail = e.detail; });
    assert.deepEqual(store.resetSpend(), { calls: [] });
    assert.deepEqual(ledger(), []);
    assert.deepEqual(detail, { calls: [] });
  });

  test('loadSpend tolerates a malformed ledger', () => {
    localStorage.setItem('npn.spend', JSON.stringify({ calls: 'x' }));
    assert.deepEqual(store.loadSpend(), { calls: [] });
  });

  test('key cookie set/get/forget per provider, with URL encoding', () => {
    assert.equal(store.setKey('anthropic', 'sk; =x'), true);
    assert.equal(store.getKey('anthropic'), 'sk; =x');
    assert.equal(store.getKey('openai'), '');
    store.forgetKey('anthropic');
    assert.equal(store.getKey('anthropic'), '');
  });
});

describe('dom.money', () => {
  test('4 decimals under a cent, 3 otherwise', () => {
    assert.equal(money(0.00123), '$0.0012');
    assert.equal(money(0.5), '$0.500');
  });
});
